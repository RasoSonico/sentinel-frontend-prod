/**
 * Pruebas de "sin token no hay petición".
 *
 * Se corren con `npm run test:logica`.
 *
 * Lo que protegen: que la app nunca le hable al servidor sin identificarse, y
 * que esa petición detenida no se confunda con un rechazo del servidor.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  autorizacionPara,
  esSinSesion,
  SinSesionError,
  CODIGO_SIN_SESION,
} from "./sinSesion.ts";
import { esRechazoPermanente } from "./rechazoPermanente.ts";

describe("con token", () => {
  test("la petición sale con el encabezado Bearer", () => {
    assert.equal(autorizacionPara("abc.def.ghi"), "Bearer abc.def.ghi");
  });
});

describe("sin token", () => {
  for (const [nombre, token] of [
    ["null", null],
    ["undefined", undefined],
    ["cadena vacía", ""],
  ]) {
    test(`${nombre}: la petición no sale`, () => {
      assert.throws(
        () => autorizacionPara(token, "/api/avance/base/"),
        (error) => {
          assert.ok(error instanceof SinSesionError);
          assert.equal(error.code, CODIGO_SIN_SESION);
          assert.equal(error.url, "/api/avance/base/");
          return true;
        },
      );
    });
  }
});

describe("cómo lo ve el resto de la app", () => {
  const error = new SinSesionError("/api/usuarios/me/");

  test("se reconoce como petición sin sesión", () => {
    assert.equal(esSinSesion(error), true);
    assert.equal(esSinSesion(new Error("otra cosa")), false);
    assert.equal(esSinSesion(null), false);
    assert.equal(esSinSesion({ response: { status: 401 } }), false);
  });

  test("no trae respuesta ni estatus: no es un 401", () => {
    assert.equal(error.response, undefined);
    assert.equal(error.response?.status, undefined);
  });

  test("para las colas no es un rechazo: el envío vuelve a intentarse", () => {
    assert.equal(esRechazoPermanente(error.response?.status), false);
  });
});
