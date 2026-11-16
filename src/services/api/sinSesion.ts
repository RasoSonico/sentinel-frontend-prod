/**
 * La petición que no se mandó porque no hay sesión.
 *
 * Sin token, la app ya no le habla al servidor. Antes mandaba la petición
 * igual, sin encabezado de autorización, y pasaban tres cosas:
 *
 * - En las rutas que el servidor dejaba abiertas, contestaba datos a alguien
 *   que no había probado quién era.
 * - En las demás contestaba 401, y ese 401 disparaba el intento de refresco,
 *   un cierre de sesión que ya había ocurrido y un evento
 *   `auth_session_expired` por cada pantalla que seguía montada. Cada cierre
 *   de sesión voluntario se contaba como varias "sesiones vencidas".
 * - Y quedaba en el registro como "Error al obtener obra asignada", que no
 *   era un error de la obra.
 *
 * **No lleva estatus a propósito.** Para las colas, un error sin estatus es
 * "no hubo respuesta": el envío vuelve a la cola y se reintenta cuando haya
 * sesión (ver `rechazoPermanente.ts`). Si llevara 401 dispararía de nuevo el
 * refresco que aquí se está evitando.
 */
export const CODIGO_SIN_SESION = "ERR_SIN_SESION";

export class SinSesionError extends Error {
  readonly code = CODIGO_SIN_SESION;
  /** Nunca hubo respuesta: la petición no salió del teléfono. */
  readonly response = undefined;
  readonly url: string | undefined;

  constructor(url?: string) {
    super("No hay sesión: la petición no se envió.");
    this.name = "SinSesionError";
    this.url = url;
  }
}

export const esSinSesion = (error: unknown): error is SinSesionError =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: unknown }).code === CODIGO_SIN_SESION;

/**
 * El encabezado de autorización de una petición, o el error que la detiene.
 *
 * Es la decisión completa del interceptor, sacada aquí para poder probarla
 * sin teléfono: con token, `Bearer <token>`; sin token, no hay petición.
 */
export const autorizacionPara = (
  token: string | null | undefined,
  url?: string,
): string => {
  if (!token) throw new SinSesionError(url);
  return `Bearer ${token}`;
};
