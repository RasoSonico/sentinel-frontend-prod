/**
 * Pruebas del candado "una apertura, un envío" de las hojas de captura.
 *
 * Se corren con `npm run test:logica`.
 *
 * Lo que protegen: que una hoja que se quedó a la vista después de enviar no
 * pueda mandar el mismo registro otra vez.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { puedeEnviar } from "./envioPorApertura.ts";

describe("puedeEnviar", () => {
  test("hoja abierta sin envío: envía", () => {
    assert.equal(puedeEnviar({ abierta: true, enviada: false }), true);
  });

  test("hoja abierta que ya envió: el segundo toque no envía", () => {
    assert.equal(puedeEnviar({ abierta: true, enviada: true }), false);
  });

  test("hoja que la app da por cerrada pero sigue a la vista: no envía", () => {
    assert.equal(puedeEnviar({ abierta: false, enviada: false }), false);
  });

  test("hoja cerrada que ya envió: no envía", () => {
    assert.equal(puedeEnviar({ abierta: false, enviada: true }), false);
  });
});
