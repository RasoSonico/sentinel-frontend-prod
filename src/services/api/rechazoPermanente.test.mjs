/**
 * Pruebas de la regla que decide si un envío de la cola se detiene o vuelve.
 *
 * Se corren con `npm run test:logica`.
 *
 * Lo que protegen: que un problema de SESIÓN (401) o de RED nunca deje
 * detenido, pidiendo a una persona, un envío que solo necesitaba esperar.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { esRechazoPermanente } from "./rechazoPermanente.ts";

describe("vuelve a la cola", () => {
  test("sin respuesta del servidor (corte o plazo vencido)", () => {
    assert.equal(esRechazoPermanente(undefined), false);
  });

  test("401: la sesión venció o no se pudo refrescar", () => {
    assert.equal(esRechazoPermanente(401), false);
  });

  test("408 y 429: el servidor pide volver a intentar", () => {
    assert.equal(esRechazoPermanente(408), false);
    assert.equal(esRechazoPermanente(429), false);
  });

  test("5xx, incluido el 503 de 'no pude verificar tu sesión'", () => {
    for (const status of [500, 502, 503, 504]) {
      assert.equal(esRechazoPermanente(status), false, String(status));
    }
  });

  test("2xx y 3xx no son rechazos", () => {
    for (const status of [200, 201, 204, 301, 304]) {
      assert.equal(esRechazoPermanente(status), false, String(status));
    }
  });
});

describe("se detiene y necesita a una persona", () => {
  test("400: lo que se mandó está mal", () => {
    assert.equal(esRechazoPermanente(400), true);
  });

  test("403: el servidor sabe quién eres y no te deja", () => {
    assert.equal(esRechazoPermanente(403), true);
  });

  test("404, 409, 413, 422", () => {
    for (const status of [404, 409, 413, 422]) {
      assert.equal(esRechazoPermanente(status), true, String(status));
    }
  });
});

describe("los únicos 4xx que vuelven a la cola son 401, 408 y 429", () => {
  test("recorrido completo de 400 a 499", () => {
    const vuelven = [];
    for (let status = 400; status < 500; status++) {
      if (!esRechazoPermanente(status)) vuelven.push(status);
    }
    assert.deepEqual(vuelven, [401, 408, 429]);
  });
});
