/**
 * Candado de envío de una hoja de captura: **una apertura, un envío.**
 *
 * La hoja puede quedarse visible después de enviar, aunque la app ya la dé
 * por cerrada (ver `useHojaControlada`). Con los datos recién enviados a la
 * vista, el usuario cree que no se guardaron y vuelve a tocar el botón: el
 * registro se duplica. Este candado hace que ese segundo toque no haga nada.
 *
 * - Solo envía una hoja que la app tiene abierta.
 * - Cada apertura envía una vez. Abrirla de nuevo suelta el candado.
 * - Si el guardado local falla, el candado se suelta para poder reintentar
 *   sin cerrar y reabrir.
 */
export interface EstadoEnvio {
  /** La app tiene la hoja abierta (su `isVisible`). */
  abierta: boolean;
  /** Ya se envió algo en esta apertura. */
  enviada: boolean;
}

export function puedeEnviar({ abierta, enviada }: EstadoEnvio): boolean {
  return abierta && !enviada;
}
