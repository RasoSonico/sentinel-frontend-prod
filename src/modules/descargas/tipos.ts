/**
 * La forma de una descarga como la entrega el servidor (ADR-008 B10,
 * `representar` en `tablas/views.py`). Archivo sin dependencias de React
 * Native para que la lógica pura se pruebe con el runner de Node.
 */

/** Las hojas que se pueden pedir, en el orden del libro. */
export type Hoja = "actividades" | "maquinaria" | "fotos";

export type EstadoServidor = "PENDIENTE" | "EN_PROCESO" | "LISTA" | "DETENIDA";

export interface Descarga {
  id: number;
  client_id: string;
  estado: EstadoServidor;
  /** Derivado en el servidor: `terminada_en` + 7 días (B5). */
  vencida: boolean;
  /** Fechas de calendario, `YYYY-MM-DD`, ambos extremos incluidos. */
  desde: string;
  hasta: string;
  tablas: Hoja[];
  fuentes_foto: string[];
  fotos: number;
  fotos_ilegibles: number;
  /** Tamaño exacto del archivo en Blob; contra él se verifica la bajada (D7). */
  bytes: number | null;
  mb: number | null;
  creada_en: string;
  terminada_en: string | null;
  expira_en: string | null;
  /** La escribe solo `POST /{id}/descargada/`: apaga el distintivo (D3). */
  descargada_en: string | null;
  motivo: string | null;
  reintentable: boolean;
  /** Solo en PENDIENTE y EN_PROCESO; ya incluye lo que va adelante (D1). */
  segundos_estimado?: number;
  /** Solo en `GET /{id}/`, LISTA y sin vencer. Vive una hora (B8). */
  url?: string;
}

export interface CambioDeHoja {
  /** `maquinaria` cuenta sus dos hojas juntas (ADR-008 B5). */
  hoja: Hoja;
  /** Neto del conteo: "4 más" es verdad aunque entraran 6 y salieran 2. */
  diferencia: number;
}

export type YaExiste =
  | { id: number; estado: EstadoServidor; en_vuelo: true }
  | {
      id: number;
      estado: EstadoServidor;
      en_vuelo: false;
      generada_hace_horas: number;
      sin_cambios: boolean;
      cambios: CambioDeHoja[];
    };

export interface Estimacion {
  fotos: number;
  mb_estimado: number;
  segundos_estimado: number;
  ya_existe: YaExiste | null;
}

export interface Pedido {
  obraId: number;
  desde: string;
  hasta: string;
  tablas: Hoja[];
}
