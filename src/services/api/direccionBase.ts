/**
 * A qué servidor le habla la app.
 *
 * Producción, salvo en un build de desarrollo al que se le dio una dirección
 * de pruebas (`SENTINEL_API_URL` al arrancar Metro).
 *
 * **La dirección de pruebas solo vale si es un texto.** `app.config.ts` manda
 * `null` cuando la variable no está puesta, y Expo entrega ese `null`
 * convertido en `{}`. Un objeto vacío cuenta como "hay valor", así que la app
 * lo tomaba por dirección: cada petición salía hacia `[object Object]/api/…`
 * y fallaba con "baseURL.replace is not a function". Pasaba en cualquier
 * build de desarrollo arrancado sin la variable.
 */
export function direccionBase({
  enDesarrollo,
  dePruebas,
  produccion,
}: {
  enDesarrollo: boolean;
  dePruebas: unknown;
  produccion: string;
}): string {
  if (!enDesarrollo) return produccion;
  if (typeof dePruebas !== "string") return produccion;
  const limpia = dePruebas.trim();
  return limpia ? limpia : produccion;
}
