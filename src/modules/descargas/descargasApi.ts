import * as Crypto from "expo-crypto";

import apiClient from "src/services/api/apiClient";
import { API_CONFIG } from "src/services/api/config";

import type { Descarga, Estimacion, Hoja, Pedido } from "./tipos";

/**
 * Los seis endpoints de descargas (ADR-008 B10). Sustituye al transporte de
 * `GET /api/tablas/excel/`, retirado con 410 (ADR-010 D9).
 *
 * Aquí solo se habla con la API. Bajar el archivo de Blob vive en
 * `archivoDescarga.ts`: va directo a disco, sin pasar por axios.
 */

const ep = API_CONFIG.endpoints.tablas;

export class DescargaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DescargaError";
  }
}

/**
 * El `detail` que manda el servidor, o la frase de quien llama. Todos los
 * rechazos de `tablas` traen `detail` redactado para el usuario.
 */
export function motivoDe(error: unknown, porOmision: string): string {
  const detalle = (error as { response?: { data?: { detail?: unknown } } })
    ?.response?.data?.detail;
  return typeof detalle === "string" && detalle ? detalle : porOmision;
}

/** Sin la hoja de fotos, las fuentes no significan nada para el servidor. */
const fuentesDe = (tablas: Hoja[]) =>
  tablas.includes("fotos") ? ["reportes"] : [];

/** `GET /estimacion/`: qué se va a pedir, sin crear nada (D6). */
export async function estimar(pedido: Pedido): Promise<Estimacion> {
  const { data } = await apiClient.get<Estimacion>(ep.estimacion, {
    params: {
      construction_id: pedido.obraId,
      desde: pedido.desde,
      hasta: pedido.hasta,
      tablas: pedido.tablas.join(","),
      fuentes_foto: fuentesDe(pedido.tablas).join(","),
    },
  });
  return data;
}

/**
 * `POST /`: crea el trabajo. Cada toque acuña su `client_id`, así que un
 * reintento de red del mismo toque no crea dos trabajos; pedir otra vez lo
 * mismo lo detiene la estimación (`ya_existe.en_vuelo`), no la idempotencia.
 */
export async function pedir(pedido: Pedido): Promise<Descarga> {
  try {
    const { data } = await apiClient.post<Descarga>(ep.descargas, {
      client_id: Crypto.randomUUID(),
      construction_id: pedido.obraId,
      desde: pedido.desde,
      hasta: pedido.hasta,
      tablas: pedido.tablas,
      fuentes_foto: fuentesDe(pedido.tablas),
    });
    return data;
  } catch (error) {
    throw new DescargaError(motivoDe(error, "No se pudo pedir el archivo."));
  }
}

/** `GET /`: las 20 más recientes del usuario en la obra (sin paginar). */
export async function listar(obraId: number): Promise<Descarga[]> {
  const { data } = await apiClient.get<Descarga[]>(ep.descargas, {
    params: { construction_id: obraId },
  });
  return data;
}

/** `GET /{id}/`: la única que trae liga, recién firmada en cada consulta. */
export async function consultar(id: number): Promise<Descarga> {
  try {
    const { data } = await apiClient.get<Descarga>(ep.descarga(id));
    return data;
  } catch (error) {
    throw new DescargaError(motivoDe(error, "No se pudo consultar el archivo."));
  }
}

export async function reintentar(id: number): Promise<Descarga> {
  try {
    const { data } = await apiClient.post<Descarga>(ep.reintentar(id));
    return data;
  } catch (error) {
    throw new DescargaError(motivoDe(error, "No se pudo reintentar."));
  }
}

/**
 * `POST /{id}/descargada/`: el archivo aterrizó y pasó la verificación de
 * tamaño (D7). Repetirlo no cambia la primera fecha.
 */
export async function marcarDescargada(id: number): Promise<Descarga> {
  const { data } = await apiClient.post<Descarga>(ep.descargada(id));
  return data;
}
