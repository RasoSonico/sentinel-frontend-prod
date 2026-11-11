/**
 * Lo que el servidor contestó cuando dijo que no, en palabras que le sirvan a
 * quien capturó el reporte.
 *
 * ## Qué estaba pasando
 *
 * El servidor **siempre** dice por qué rechaza — "Máximo 6 fotos por
 * reporte", "Firma el reporte o da de alta tu firma en el perfil" — y la app
 * tiraba esa frase a la basura: buscaba la llave `message`, que DRF no usa
 * nunca. Lo que el usuario leía era nuestra cadena por omisión, idéntica para
 * cualquier rechazo. Un reporte detenido con el motivo escrito y sin leer.
 *
 * ## La regla: solo se enseña lo que escribimos nosotros
 *
 * En el mismo cuerpo vienen mezcladas dos clases de frase: las nuestras,
 * redactadas pensando en quien está en la obra, y las que trae el framework
 * de fábrica, en inglés y en su propio vocabulario ("This field may not be
 * blank"). Las segundas aparecen cuando el payload va mal formado — un
 * defecto nuestro, no algo que el usuario pueda corregir — y enseñárselas
 * sería cambiar un mensaje inútil por otro inútil y encima en otro idioma.
 *
 * Se distinguen **por el idioma**, no por una lista de las frases del
 * framework: esa lista se queda vieja en cuanto el framework cambia una
 * palabra, y el idioma no cambia. Lo que no parece español se calla, y quien
 * llama pone su propia frase — que es lo honesto: "no dijo por qué" es cierto
 * desde el punto de vista del usuario, aunque el servidor haya dicho algo.
 */

/** Hasta dónde se baja por el cuerpo antes de asumir que no es un error de DRF. */
const PROFUNDIDAD_MAXIMA = 4;

/**
 * El largo que alguien lee de verdad en una franja roja. Más que esto no se
 * lee: se ignora, y una franja ignorada no sirve de nada.
 */
const MAXIMO_CARACTERES = 240;

/** Vocales acentuadas, eñe y los signos de apertura: no existen en inglés. */
const SENAS_DEL_ESPANOL = /[áéíóúüñ¡¿]/i;

/**
 * Palabras funcionales del español que **no son también palabras del inglés**.
 *
 * `a` y `me` quedan fuera a propósito — las dos son inglesas, y una sola de
 * ellas bastaría para colar un mensaje del framework. Por eso además se
 * exigen dos: "Ensure this field has no more than 60 characters" contiene
 * "no", y con una sola coincidencia pasaría.
 */
const PALABRAS_DEL_ESPANOL = new Set([
  "el", "la", "los", "las", "un", "una", "unos", "unas",
  "de", "del", "al", "y", "o", "que", "no", "se", "en", "con", "por", "para",
  "su", "sus", "lo", "es", "son", "ya", "hay", "este", "esta", "ese", "esa",
  "tu", "te", "le", "les", "mas", "más", "menos", "como", "pero", "si",
]);

/**
 * ¿Esta frase la escribimos para una persona?
 *
 * Dos señas bastan. Una sola la daría por casualidad cualquier texto en
 * inglés que mencione "no" o "con".
 */
const esParaElUsuario = (frase: string): boolean => {
  if (SENAS_DEL_ESPANOL.test(frase)) return true;

  const palabras = frase.toLowerCase().match(/[a-záéíóúüñ]+/g) ?? [];
  let señas = 0;
  for (const palabra of palabras) {
    if (PALABRAS_DEL_ESPANOL.has(palabra)) {
      señas += 1;
      if (señas >= 2) return true;
    }
  }
  return false;
};

/**
 * Quita la lista de identificadores con que algunos mensajes terminan.
 *
 * "...o no existen: [3, 7]." se queda en "...o no existen." El número interno
 * de un proveedor no le dice nada a quien captura y no le deja hacer nada
 * distinto; para nosotros sigue completo en `console.error`.
 */
const sinListaDeIds = (frase: string): string =>
  frase.replace(/:\s*\[[^\]]*\]\s*\.?\s*$/u, ".");

/** Corta en la última palabra entera, no a media sílaba. */
const recortar = (texto: string): string => {
  const corte = texto.slice(0, MAXIMO_CARACTERES);
  const ultimoEspacio = corte.lastIndexOf(" ");
  const limpio = ultimoEspacio > 0 ? corte.slice(0, ultimoEspacio) : corte;
  return `${limpio.trimEnd()}…`;
};

/**
 * Todas las frases sueltas del cuerpo, vengan donde vengan.
 *
 * DRF contesta `{"detail": "…"}`, `{"campo": ["…"]}` o, cuando el campo es
 * una lista de objetos, un arreglo con un hueco por cada elemento. Se recorre
 * todo y **se tiran las llaves**: "proveedor_ids" es el nombre de un campo de
 * nuestro modelo, vocabulario nuestro, no de quien captura.
 */
const frasesDe = (valor: unknown, profundidad = 0): string[] => {
  if (profundidad > PROFUNDIDAD_MAXIMA) return [];
  if (typeof valor === "string") return [valor];
  if (Array.isArray(valor)) {
    return valor.flatMap((v) => frasesDe(v, profundidad + 1));
  }
  if (valor !== null && typeof valor === "object") {
    return Object.values(valor as Record<string, unknown>).flatMap((v) =>
      frasesDe(v, profundidad + 1),
    );
  }
  return [];
};

/**
 * La razón presentable, o `undefined` si no hay ninguna que valga la pena
 * enseñar.
 *
 * `undefined` NO significa que el servidor se haya quedado callado: significa
 * que lo que dijo no le sirve a quien lo va a leer. Quien llama decide qué
 * poner en su lugar, y lo que ponga tiene que ser verdad.
 */
export const razonDelServidor = (cuerpo: unknown): string | undefined => {
  // Una página de error de Azure o un proxy devuelven HTML. No es un rechazo
  // del backend y no tiene nada que decirle a nadie.
  if (typeof cuerpo === "string" && cuerpo.trimStart().startsWith("<")) {
    return undefined;
  }

  const frases = frasesDe(cuerpo)
    .map((frase) => sinListaDeIds(frase.trim()))
    .filter((frase) => frase.length > 0 && esParaElUsuario(frase));

  if (frases.length === 0) return undefined;

  // Sin repetir: un mismo motivo puede venir por varios campos a la vez, y
  // leer dos veces la misma frase hace dudar de si son dos problemas.
  const texto = [...new Set(frases)].join(" ");

  return texto.length <= MAXIMO_CARACTERES ? texto : recortar(texto);
};
