import * as FileSystem from "expo-file-system";

/**
 * Dónde viven en el teléfono los archivos de "Descargar datos": una carpeta
 * por descarga dentro del caché (ADR-010 D7).
 *
 * Módulo aparte y sin dependencias de la API a propósito: lo importa
 * `cacheOwner`, que vive en el camino de autenticación.
 */
export const RAIZ_DESCARGAS = `${FileSystem.cacheDirectory}descargas/`;

export const carpetaDeDescarga = (id: number) => `${RAIZ_DESCARGAS}${id}/`;

/**
 * Al cambiar de identidad en el mismo teléfono, los archivos del usuario
 * anterior se van con su caché (D7): en obra los teléfonos se comparten.
 */
export async function borrarArchivosDescargados(): Promise<void> {
  await FileSystem.deleteAsync(RAIZ_DESCARGAS, { idempotent: true });
}
