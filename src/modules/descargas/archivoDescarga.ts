import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { carpetaDeDescarga } from "./carpetaDescargas";
import { consultar, DescargaError, marcarDescargada } from "./descargasApi";
import { nombreDelArchivo } from "./estadoDescarga";
import type { Descarga } from "./tipos";

/**
 * La bajada del archivo, de Blob a disco y de disco a la hoja de compartir
 * (ADR-010 D7).
 *
 * Cada descarga tiene su carpeta, `cache/descargas/{id}/`:
 *   - `parcial`         lo bajado hasta ahora; sobrevive a que Android mate la app
 *   - `Datos_….xlsx`    el archivo verificado, con el nombre que se comparte
 *   - `reanudaciones`   cuántas veces se continuó, para la telemetría
 *
 * La carpeta por id es lo que deja que dos versiones del mismo rango —mismo
 * nombre al compartir— no se pisen en el caché.
 */

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const UTI_XLSX = "com.microsoft.excel.xlsx";

const carpetaDe = carpetaDeDescarga;

async function tamanoDe(uri: string): Promise<number | null> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists && !info.isDirectory ? info.size : null;
}

async function contarReanudacion(carpeta: string): Promise<number> {
  const uri = `${carpeta}reanudaciones`;
  let previas = 0;
  try {
    previas = Number(await FileSystem.readAsStringAsync(uri)) || 0;
  } catch {
    // Primera vez: no hay archivo.
  }
  await FileSystem.writeAsStringAsync(uri, String(previas + 1));
  return previas + 1;
}

async function reanudaciones(carpeta: string): Promise<number> {
  try {
    return Number(await FileSystem.readAsStringAsync(`${carpeta}reanudaciones`)) || 0;
  } catch {
    return 0;
  }
}

/**
 * Baja `url` a `parcial`, continuando desde lo que ya haya en disco.
 *
 * **Android** continúa con `Range: bytes={tamaño}-` y agrega al final del
 * archivo (`FileSystemModule.kt`): el punto de partida es solo un número, así
 * que una liga NUEVA sirve para continuar una bajada empezada con otra.
 * **iOS** guarda un token opaco atado a la petición original, que no
 * sobrevive a una liga nueva: ahí un parcial se descarta y se baja completo.
 * Se reinicia la bajada, nunca la generación.
 */
async function bajar(url: string, parcial: string, carpeta: string): Promise<void> {
  let desde = (await tamanoDe(parcial)) ?? 0;
  if (desde > 0 && Platform.OS !== "android") {
    await FileSystem.deleteAsync(parcial, { idempotent: true });
    desde = 0;
  }
  if (desde > 0) await contarReanudacion(carpeta);

  const tarea = FileSystem.createDownloadResumable(
    url,
    parcial,
    {},
    undefined,
    desde > 0 ? String(desde) : undefined,
  );
  let res: FileSystem.FileSystemDownloadResult | undefined;
  try {
    res = await tarea.downloadAsync();
  } catch {
    // Lo bajado se queda en `parcial`: el siguiente toque continúa de ahí.
    throw new DescargaError("La bajada se cortó. Tócalo otra vez para continuar.");
  }
  if (!res || res.status >= 400) {
    throw new DescargaError("No se pudo bajar el archivo. Vuelve a intentarlo.");
  }
  // Un servidor que ignora el rango contesta 200 con el archivo entero, y
  // Android lo agrega detrás de lo que ya había. La verificación de tamaño lo
  // atrapa; aquí solo se evita guardar ese archivo como punto de partida.
  if (desde > 0 && res.status === 200) {
    await FileSystem.deleteAsync(parcial, { idempotent: true });
    throw new DescargaError("No se pudo continuar la bajada. Vuelve a intentarlo.");
  }
}

export interface Recogida {
  descarga: Descarga;
  /** El archivo ya estaba en el caché con el tamaño correcto: no se bajó. */
  yaEstaba: boolean;
  reanudaciones: number;
}

/**
 * Deja el archivo verificado en disco, avisa al servidor y abre la hoja de
 * compartir.
 *
 * 1. Si el archivo final ya está con el tamaño que dio el servidor, se
 *    comparte sin bajar y sin red (D3).
 * 2. Si no, pide la descarga otra vez —liga recién firmada y `bytes`
 *    exactos— y baja (o continúa) a `parcial`.
 * 3. **Un archivo truncado no se comparte**: si el tamaño no coincide con el
 *    del servidor, se detiene aquí. Si quedó corto se conserva para
 *    continuar; si quedó largo está corrupto y se borra.
 * 4. Renombra y llama a `/descargada/` ANTES de compartir: si el usuario
 *    cancela la hoja, el archivo ya es suyo.
 */
export async function recoger(conocida: Descarga, obraNombre: string): Promise<Recogida> {
  const id = conocida.id;
  const carpeta = carpetaDe(id);
  const final = `${carpeta}${nombreDelArchivo(obraNombre, conocida.desde, conocida.hasta)}`;
  const parcial = `${carpeta}parcial`;

  // Ya en el caché con el tamaño que dio el servidor: se comparte sin red.
  // Vencido no: "Bajado" se comparte otra vez solo mientras no venza (D3).
  const yaEstaba =
    !conocida.vencida && !!conocida.bytes && (await tamanoDe(final)) === conocida.bytes;

  let descarga = conocida;
  if (!yaEstaba) {
    descarga = await consultar(id);
    const bytes = descarga.bytes;
    if (descarga.estado !== "LISTA" || descarga.vencida || !descarga.url || !bytes) {
      throw new DescargaError(
        descarga.vencida
          ? "Este archivo venció. Genéralo de nuevo."
          : "Este archivo todavía no está listo.",
      );
    }
    await FileSystem.makeDirectoryAsync(carpeta, { intermediates: true });
    if (((await tamanoDe(parcial)) ?? 0) < bytes) {
      await bajar(descarga.url, parcial, carpeta);
    }
    const llegado = (await tamanoDe(parcial)) ?? 0;
    if (llegado !== bytes) {
      if (llegado > bytes) await FileSystem.deleteAsync(parcial, { idempotent: true });
      throw new DescargaError(
        llegado < bytes
          ? "La bajada se cortó. Tócalo otra vez para continuar."
          : "El archivo llegó dañado. Vuelve a intentarlo.",
      );
    }
    await FileSystem.deleteAsync(final, { idempotent: true });
    await FileSystem.moveAsync({ from: parcial, to: final });
  }

  // Si falla por señal, el archivo ya está: se comparte igual, y el
  // distintivo se apaga la próxima vez que se toque.
  let vigente = descarga;
  if (!descarga.descargada_en) {
    try {
      vigente = await marcarDescargada(id);
    } catch {
      // Ver arriba.
    }
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new DescargaError("La función de compartir no está disponible en este dispositivo.");
  }
  await Sharing.shareAsync(final, {
    mimeType: XLSX,
    dialogTitle: "Datos de la obra",
    UTI: UTI_XLSX,
  });

  return { descarga: vigente, yaEstaba, reanudaciones: await reanudaciones(carpeta) };
}
