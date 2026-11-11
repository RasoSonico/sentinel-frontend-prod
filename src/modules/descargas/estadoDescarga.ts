/**
 * Lógica pura de "Descargar datos" (ADR-010): de lo que contesta el servidor a
 * lo que ve el usuario. Sin React Native, para probarse con `npm run
 * test:logica`.
 */

import type { CambioDeHoja, Descarga, Estimacion, Hoja } from "./tipos";

// ── El renglón de la lista (D3) ─────────────────────────────────────────────

export type EstadoRenglon =
  | "preparando"
  | "listo"
  | "bajado"
  | "atencion_con_boton"
  | "atencion_sin_boton"
  | "vencio";

export function estadoDelRenglon(d: Descarga): EstadoRenglon {
  switch (d.estado) {
    case "PENDIENTE":
    case "EN_PROCESO":
      return "preparando";
    case "DETENIDA":
      // Sin botón cuando el servidor contestó un no definitivo (B4).
      return d.reintentable ? "atencion_con_boton" : "atencion_sin_boton";
    case "LISTA":
      if (d.vencida) return "vencio";
      return d.descargada_en ? "bajado" : "listo";
  }
}

export const enVuelo = (d: Descarga) =>
  d.estado === "PENDIENTE" || d.estado === "EN_PROCESO";

// ── El distintivo de Perfil (D3) ────────────────────────────────────────────

export type Distintivo = "verde" | "rojo" | null;

/**
 * Solo se enciende donde ir a Perfil cambia algo:
 * - **rojo**: una detenida que se puede reintentar. Una detenida definitiva
 *   sale en la lista con su explicación, pero no convoca: no hay nada que el
 *   usuario pueda hacer (decisión del 10-nov-2026).
 * - **verde**: un archivo listo, sin vencer y sin bajar.
 *
 * El rojo manda sobre el verde, como en `QueueHeaderButton`.
 */
export function distintivoDe(descargas: readonly Descarga[] | undefined): Distintivo {
  if (!descargas?.length) return null;
  if (descargas.some((d) => d.estado === "DETENIDA" && d.reintentable)) return "rojo";
  if (descargas.some((d) => estadoDelRenglon(d) === "listo")) return "verde";
  return null;
}

// ── El sondeo (D2) ──────────────────────────────────────────────────────────

/**
 * Cada cuánto se pregunta, según cuánto lleva esperando lo más reciente. Los
 * primeros segundos valen más que el minuto ocho: arranca corto y se alarga.
 */
export function intervaloDeSondeo(segundosEsperando: number): number {
  if (segundosEsperando < 30) return 3_000;
  if (segundosEsperando < 120) return 10_000;
  return 30_000;
}

// ── Textos ──────────────────────────────────────────────────────────────────

/** Arriba de 90 s, en minutos; abajo, nada que decir (D1, D6). */
export function textoDeTiempo(segundos: number | undefined): string | null {
  if (segundos === undefined || segundos <= 90) return null;
  return `Tiempo estimado de generación: ${Math.ceil(segundos / 60)} minutos`;
}

const mbTexto = (mb: number) => (mb < 0.1 ? "<0.1" : mb.toFixed(1));

/** El aviso de antes de pedir (D6). `null` si no hay nada que decir. */
export function textoDeEstimacion(
  est: Pick<Estimacion, "fotos" | "mb_estimado" | "segundos_estimado">,
  conFotos: boolean,
): string | null {
  const tiempo = textoDeTiempo(est.segundos_estimado);
  if (conFotos && est.fotos > 0) {
    const fotos = est.fotos === 1 ? "1 foto" : `${est.fotos} fotos`;
    return (
      `Vas a descargar ${fotos} (~${mbTexto(est.mb_estimado)} MB). ` +
      (tiempo ? `${tiempo}.` : "Esto puede tardar algunos segundos.")
    );
  }
  return tiempo ? `${tiempo}.` : null;
}

export function textoHace(horas: number): string {
  if (horas < 1) return "hace menos de una hora";
  if (horas < 24) {
    const h = Math.floor(horas);
    return h === 1 ? "hace una hora" : `hace ${h} horas`;
  }
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "hace un día" : `hace ${dias} días`;
}

const NOMBRE_DE_HOJA: Record<Hoja, string> = {
  actividades: "Actividades",
  maquinaria: "Maquinaria",
  fotos: "Reporte Fotográfico",
};

function textoDeCambio({ hoja, diferencia }: CambioDeHoja): string {
  if (hoja === "fotos" && diferencia !== 0) {
    const n = Math.abs(diferencia);
    const cuantas = n === 1 ? "1 foto" : `${n} fotos`;
    return `Ahora hay ${cuantas} ${diferencia > 0 ? "más" : "menos"}`;
  }
  return `Cambió la hoja de ${NOMBRE_DE_HOJA[hoja] ?? hoja}`;
}

/** "Ahora hay 4 fotos más · Cambió la hoja de Maquinaria" (D6). */
export const textoDeCambios = (cambios: readonly CambioDeHoja[]) =>
  cambios.map(textoDeCambio).join(" · ");

/** "Actividades · Maquinaria · Reporte Fotográfico". */
export const etiquetaDeHojas = (tablas: readonly Hoja[]) =>
  tablas.map((t) => NOMBRE_DE_HOJA[t] ?? t).join(" · ");

/** "2026-11-03" → "03/11/26". */
const fechaCorta = (iso: string) => {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a.slice(2)}`;
};

export const periodoCorto = (desde: string, hasta: string) =>
  desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`;

// ── El archivo (D7) ─────────────────────────────────────────────────────────

/**
 * "Autopista 75D – Matehuala" → "Autopista_75D_Matehuala". El nombre viaja a
 * otros teléfonos y computadoras: sin acentos ni símbolos que algún sistema
 * de archivos rechace.
 */
export const nombreSeguro = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    // El nombre de obra admite 500; el archivo no debe pasar de 255.
    .slice(0, 60)
    .replace(/^_+|_+$/g, "") || "obra";

/** El nombre con el que se comparte: el mismo de siempre. */
export const nombreDelArchivo = (obra: string, desde: string, hasta: string) =>
  `Datos_${nombreSeguro(obra)}_${desde}_al_${hasta}.xlsx`;
