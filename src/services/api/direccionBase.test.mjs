/**
 * Pruebas de "a qué servidor le habla la app".
 *
 * Se corren con `npm run test:logica`.
 *
 * Lo que protegen: que una APK repartida solo pueda hablarle a producción, y
 * que un build de desarrollo sin dirección de pruebas no se quede sin
 * servidor.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { direccionBase } from "./direccionBase.ts";

const PRODUCCION = "https://produccion.invalid";
const LOCAL = "http://localhost:8000";

const en = (enDesarrollo, dePruebas) =>
  direccionBase({ enDesarrollo, dePruebas, produccion: PRODUCCION });

describe("build de desarrollo", () => {
  test("con dirección de pruebas, va a esa", () => {
    assert.equal(en(true, LOCAL), LOCAL);
  });

  test("los espacios de alrededor no cuentan", () => {
    assert.equal(en(true, `  ${LOCAL} `), LOCAL);
  });

  // Lo que llega cuando la variable no está puesta. `{}` es el caso real:
  // Expo entrega así el `null` de app.config.ts.
  for (const [nombre, valor] of [
    ["objeto vacío (el null de Expo)", {}],
    ["null", null],
    ["undefined", undefined],
    ["cadena vacía", ""],
    ["solo espacios", "   "],
    ["un número", 8000],
  ]) {
    test(`sin dirección de pruebas (${nombre}), va a producción`, () => {
      assert.equal(en(true, valor), PRODUCCION);
    });
  }
});

describe("APK repartida", () => {
  test("va a producción aunque traiga dirección de pruebas", () => {
    assert.equal(en(false, LOCAL), PRODUCCION);
  });

  test("y sin ella también", () => {
    assert.equal(en(false, {}), PRODUCCION);
  });
});

describe("lo que devuelve siempre es un texto", () => {
  for (const valor of [{}, null, undefined, "", LOCAL, 0, []]) {
    for (const enDesarrollo of [true, false]) {
      test(`${JSON.stringify(valor)} / desarrollo=${enDesarrollo}`, () => {
        assert.equal(typeof en(enDesarrollo, valor), "string");
      });
    }
  }
});
