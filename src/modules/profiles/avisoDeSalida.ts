/**
 * Qué se avisa al cerrar sesión cuando hay trabajo que solo vive en el
 * teléfono.
 *
 * Cerrar sesión no borra nada; lo borra que entre OTRA persona. El borrador
 * de reporte se pierde igual que una captura en cola, pero no se resuelve
 * esperando señal: hay que enviarlo. Por eso se nombra aparte.
 *
 * Sin imports: `npm run test:logica` corre este archivo con Node.
 */

export interface AvisoDeSalida {
  titulo: string;
  texto: string;
}

export const avisoDeSalida = (
  sinSincronizar: number,
  borradores: number,
): AvisoDeSalida | null => {
  if (sinSincronizar <= 0 && borradores <= 0) return null;

  const enBorrador =
    borradores === 1
      ? "un reporte en borrador"
      : `${borradores} reportes en borrador`;
  const enviar = borradores === 1 ? "envía el reporte" : "envía los reportes";

  if (sinSincronizar <= 0) {
    return {
      titulo: `Tienes ${enBorrador}`,
      texto: `Si otra persona inicia sesión en este dispositivo, se ${
        borradores === 1 ? "perderá con sus fotos" : "perderán con sus fotos"
      }.\n\nTermina y ${enviar} antes de salir.`,
    };
  }

  const capturas =
    sinSincronizar === 1
      ? "1 captura no ha llegado al servidor"
      : `${sinSincronizar} capturas no han llegado al servidor`;

  if (borradores <= 0) {
    return {
      titulo: "Tienes capturas sin sincronizar",
      texto: `${capturas}. Si otra persona inicia sesión en este dispositivo, se ${
        sinSincronizar === 1 ? "perderá" : "perderán"
      }.\n\nConéctate y espera a que sincronicen antes de salir.`,
    };
  }

  return {
    titulo: "Tienes trabajo sin enviar",
    texto: `${capturas} y tienes ${enBorrador}. Si otra persona inicia sesión en este dispositivo, se perderá todo.\n\nConéctate, espera a que sincronicen y ${enviar} antes de salir.`,
  };
};
