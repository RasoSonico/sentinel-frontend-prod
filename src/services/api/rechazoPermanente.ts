/**
 * ¿Este estatus significa que el servidor rechazó ESTE envío para siempre?
 *
 * Es la pregunta que se hacen las cuatro colas (avances, fotos, maquinaria,
 * reportes) para decidir entre dos desenlaces: el elemento se detiene y
 * necesita a una persona, o vuelve a la cola y se reintenta solo.
 *
 * | Estatus            | ¿Permanente? | Por qué                                  |
 * |--------------------|--------------|------------------------------------------|
 * | sin estatus        | no           | corte, plazo vencido: no hubo respuesta  |
 * | 5xx                | no           | el servidor tropezó; puede recuperarse   |
 * | 408, 429           | no           | piden literalmente volver a intentar     |
 * | **401**            | **no**       | habla de la SESIÓN, no del envío         |
 * | cualquier otro 4xx | sí           | el servidor entendió y dijo que no       |
 *
 * **Por qué el 401 no es permanente.** Un 401 dice "no sé quién eres", no "lo
 * que mandas está mal". El mismo envío, con la sesión en orden, se acepta. Y
 * llega justo en el caso más común de obra: ocho horas sin señal, el token
 * vencido, y al volver una señal débil que alcanza al servidor (401) pero no
 * a Microsoft para refrescar. Tratarlo como rechazo dejaba detenido, pidiendo
 * a una persona, un envío que solo necesitaba esperar a que hubiera sesión.
 *
 * El 403 sí es permanente: ahí el servidor sabe quién eres y no te deja.
 */
export const esRechazoPermanente = (status: number | undefined): boolean =>
  status !== undefined &&
  status >= 400 &&
  status < 500 &&
  status !== 401 &&
  status !== 408 &&
  status !== 429;
