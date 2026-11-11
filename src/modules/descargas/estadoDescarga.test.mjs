/**
 * Pruebas de la lógica pura de "Descargar datos" (ADR-010).
 * Se corren con `npm run test:logica`.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  distintivoDe,
  estadoDelRenglon,
  intervaloDeSondeo,
  nombreDelArchivo,
  periodoCorto,
  textoDeCambios,
  textoDeEstimacion,
  textoDeTiempo,
  textoHace,
} from "./estadoDescarga.ts";

const base = {
  id: 1,
  client_id: "x",
  estado: "LISTA",
  vencida: false,
  desde: "2026-11-03",
  hasta: "2026-11-09",
  tablas: ["actividades"],
  fuentes_foto: [],
  fotos: 0,
  fotos_ilegibles: 0,
  bytes: 1000,
  mb: 0,
  creada_en: "2026-11-10T00:00:00Z",
  terminada_en: "2026-11-10T00:00:05Z",
  expira_en: "2026-11-17T00:00:05Z",
  descargada_en: null,
  motivo: null,
  reintentable: true,
};
const con = (cambios) => ({ ...base, ...cambios });

describe("estadoDelRenglon: los seis estados (D3)", () => {
  test("PENDIENTE y EN_PROCESO → preparando", () => {
    assert.equal(estadoDelRenglon(con({ estado: "PENDIENTE" })), "preparando");
    assert.equal(estadoDelRenglon(con({ estado: "EN_PROCESO" })), "preparando");
  });
  test("LISTA sin bajar → listo", () => {
    assert.equal(estadoDelRenglon(base), "listo");
  });
  test("LISTA bajada → bajado", () => {
    assert.equal(estadoDelRenglon(con({ descargada_en: "2026-11-10T01:00:00Z" })), "bajado");
  });
  test("LISTA vencida → vencio, aunque se haya bajado", () => {
    assert.equal(
      estadoDelRenglon(con({ vencida: true, descargada_en: "2026-11-10T01:00:00Z" })),
      "vencio",
    );
  });
  test("DETENIDA reintentable → con botón; definitiva → sin botón", () => {
    assert.equal(estadoDelRenglon(con({ estado: "DETENIDA" })), "atencion_con_boton");
    assert.equal(
      estadoDelRenglon(con({ estado: "DETENIDA", reintentable: false })),
      "atencion_sin_boton",
    );
  });
});

describe("distintivoDe (D3, decisión del 10-nov)", () => {
  test("sin descargas, nada", () => {
    assert.equal(distintivoDe(undefined), null);
    assert.equal(distintivoDe([]), null);
  });
  test("un archivo listo sin bajar → verde", () => {
    assert.equal(distintivoDe([base]), "verde");
  });
  test("bajado, vencido o preparando no convocan", () => {
    assert.equal(
      distintivoDe([
        con({ descargada_en: "2026-11-10T01:00:00Z" }),
        con({ id: 2, vencida: true }),
        con({ id: 3, estado: "EN_PROCESO" }),
      ]),
      null,
    );
  });
  test("detenida definitiva NO enciende el rojo", () => {
    assert.equal(distintivoDe([con({ estado: "DETENIDA", reintentable: false })]), null);
  });
  test("detenida reintentable → rojo, y manda sobre el verde", () => {
    assert.equal(distintivoDe([base, con({ id: 2, estado: "DETENIDA" })]), "rojo");
  });
});

describe("intervaloDeSondeo (D2)", () => {
  test("arranca corto y se alarga", () => {
    assert.equal(intervaloDeSondeo(0), 3_000);
    assert.equal(intervaloDeSondeo(29), 3_000);
    assert.equal(intervaloDeSondeo(30), 10_000);
    assert.equal(intervaloDeSondeo(119), 10_000);
    assert.equal(intervaloDeSondeo(120), 30_000);
    assert.equal(intervaloDeSondeo(3600), 30_000);
  });
});

describe("textos de tiempo y estimación (D1, D6)", () => {
  test("hasta 90 s no se dice tiempo; arriba, minutos redondeados hacia arriba", () => {
    assert.equal(textoDeTiempo(undefined), null);
    assert.equal(textoDeTiempo(90), null);
    assert.equal(textoDeTiempo(91), "Tiempo estimado de generación: 2 minutos");
    assert.equal(textoDeTiempo(1865), "Tiempo estimado de generación: 32 minutos");
  });
  test("con fotos: cuántas y cuánto pesan", () => {
    assert.equal(
      textoDeEstimacion({ fotos: 105, mb_estimado: 1.1, segundos_estimado: 14 }, true),
      "Vas a descargar 105 fotos (~1.1 MB). Esto puede tardar algunos segundos.",
    );
  });
  test("con fotos y fila larga: el tiempo en minutos", () => {
    assert.equal(
      textoDeEstimacion({ fotos: 465, mb_estimado: 4.9, segundos_estimado: 600 }, true),
      "Vas a descargar 465 fotos (~4.9 MB). Tiempo estimado de generación: 10 minutos.",
    );
  });
  test("sin fotos marcadas y sin fila: nada que decir", () => {
    assert.equal(textoDeEstimacion({ fotos: 0, mb_estimado: 0, segundos_estimado: 3 }, false), null);
  });
  test("sin fotos marcadas pero con fila: solo el tiempo", () => {
    assert.equal(
      textoDeEstimacion({ fotos: 0, mb_estimado: 0, segundos_estimado: 200 }, false),
      "Tiempo estimado de generación: 4 minutos.",
    );
  });
  test("una foto en singular", () => {
    assert.match(
      textoDeEstimacion({ fotos: 1, mb_estimado: 0.01, segundos_estimado: 3 }, true),
      /^Vas a descargar 1 foto \(~<0.1 MB\)/,
    );
  });
});

describe("el aviso de reuso (D6)", () => {
  test("hace cuánto", () => {
    assert.equal(textoHace(0.4), "hace menos de una hora");
    assert.equal(textoHace(1.2), "hace una hora");
    assert.equal(textoHace(6.7), "hace 6 horas");
    assert.equal(textoHace(30), "hace un día");
    assert.equal(textoHace(80), "hace 3 días");
  });
  test("qué cambió: fotos con su neto, las demás por hoja", () => {
    assert.equal(
      textoDeCambios([
        { hoja: "fotos", diferencia: 4 },
        { hoja: "maquinaria", diferencia: 0 },
      ]),
      "Ahora hay 4 fotos más · Cambió la hoja de Maquinaria",
    );
    assert.equal(textoDeCambios([{ hoja: "fotos", diferencia: -1 }]), "Ahora hay 1 foto menos");
    // Mismo conteo, otro contenido (un pie editado): cambió, sin número.
    assert.equal(
      textoDeCambios([{ hoja: "fotos", diferencia: 0 }]),
      "Cambió la hoja de Reporte Fotográfico",
    );
  });
});

describe("periodo y nombre del archivo", () => {
  test("periodo corto", () => {
    assert.equal(periodoCorto("2026-11-03", "2026-11-09"), "03/11/26 – 09/11/26");
    assert.equal(periodoCorto("2026-11-09", "2026-11-09"), "09/11/26");
  });
  test("el nombre de siempre, sin acentos ni símbolos", () => {
    assert.equal(
      nombreDelArchivo("Autopista 75D – Matehuala", "2026-11-03", "2026-11-09"),
      "Datos_Autopista_75D_Matehuala_2026-11-03_al_2026-11-09.xlsx",
    );
  });
  test("un nombre de obra de 500 caracteres se corta a 60", () => {
    const nombre = nombreDelArchivo("a".repeat(500), "2026-11-03", "2026-11-09");
    assert.equal(nombre, `Datos_${"a".repeat(60)}_2026-11-03_al_2026-11-09.xlsx`);
  });
});
