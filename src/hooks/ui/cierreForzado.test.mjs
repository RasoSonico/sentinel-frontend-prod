/**
 * Pruebas del cierre forzado de las hojas de captura.
 *
 * Se corren con `npm run test:logica`.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { debeForzarCierre } from "./cierreForzado.ts";

describe("debeForzarCierre", () => {
  test("ya cerrada: no se toca, o la hoja no vuelve a abrir", () => {
    assert.equal(debeForzarCierre({ abierta: false, indice: -1 }), false);
  });
  test("cerrada con un residuo de redondeo: tampoco", () => {
    assert.equal(debeForzarCierre({ abierta: false, indice: -0.995 }), false);
  });
  test("se ve una parte con la app dándola por cerrada: se cierra", () => {
    assert.equal(debeForzarCierre({ abierta: false, indice: -0.6 }), true);
  });
  test("abierta del todo y la app la cierra (después de enviar): se cierra", () => {
    assert.equal(debeForzarCierre({ abierta: false, indice: 0 }), true);
  });
  test("la app la tiene abierta: nunca", () => {
    assert.equal(debeForzarCierre({ abierta: true, indice: 0 }), false);
    assert.equal(debeForzarCierre({ abierta: true, indice: -0.5 }), false);
  });
});
