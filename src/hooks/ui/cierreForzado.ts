/**
 * Cuándo una hoja de captura se cierra a la fuerza (`forceClose`).
 *
 * **Solo si se ve algo de ella.** `@gorhom/bottom-sheet` 5 marca "cerrando a
 * la fuerza" antes de animar, y quita la marca cuando la animación termina.
 * Pero si la hoja ya está cerrada no hay nada que animar: la marca se queda
 * puesta para siempre, y la librería ignora todo `expand()` mientras la ve.
 * La hoja ya no vuelve a abrir hasta que se desmonta la pantalla.
 *
 * Pasaba con cualquier teclado que bajara en la app (la autocorrección de
 * `useHojaControlada` cerraba la hoja ya cerrada) y al cerrarla deslizando.
 * Síntoma en campo: "Registrar avance" en la ficha del concepto solo cerraba
 * la ficha.
 *
 * `indice` es el `animatedIndex` de la hoja: -1 es cerrada; entre -1 y 0 se
 * ve una parte (la hoja que el teclado dejó a media pantalla, que es lo que
 * la autocorrección sí debe cerrar).
 *
 * Sin imports: `npm run test:logica` corre este archivo con Node.
 */

/** Por debajo de esto la hoja cuenta como cerrada (redondeo de la interpolación). */
const MARGEN = 0.01;

export const debeForzarCierre = (e: { abierta: boolean; indice: number }): boolean =>
  !e.abierta && e.indice > -1 + MARGEN;
