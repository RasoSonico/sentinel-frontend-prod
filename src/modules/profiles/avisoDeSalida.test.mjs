/**
 * Pruebas del aviso al cerrar sesión. Se corren con `npm run test:logica`.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { avisoDeSalida } from "./avisoDeSalida.ts";

describe("avisoDeSalida", () => {
  test("sin nada pendiente no hay aviso", () => {
    assert.equal(avisoDeSalida(0, 0), null);
  });

  test("solo un borrador también avisa, y dice que se envíe", () => {
    const aviso = avisoDeSalida(0, 1);
    assert.equal(aviso.titulo, "Tienes un reporte en borrador");
    assert.match(aviso.texto, /se perderá con sus fotos/);
    assert.match(aviso.texto, /envía el reporte antes de salir/);
  });

  test("varios borradores van en plural", () => {
    const aviso = avisoDeSalida(0, 2);
    assert.equal(aviso.titulo, "Tienes 2 reportes en borrador");
    assert.match(aviso.texto, /se perderán con sus fotos/);
  });

  test("solo capturas conserva el aviso de siempre", () => {
    assert.deepEqual(avisoDeSalida(1, 0), {
      titulo: "Tienes capturas sin sincronizar",
      texto:
        "1 captura no ha llegado al servidor. Si otra persona inicia sesión en este dispositivo, se perderá.\n\nConéctate y espera a que sincronicen antes de salir.",
    });
    assert.match(avisoDeSalida(3, 0).texto, /^3 capturas no han llegado/);
  });

  test("capturas y borrador se nombran los dos", () => {
    const { texto } = avisoDeSalida(2, 1);
    assert.match(texto, /2 capturas no han llegado al servidor/);
    assert.match(texto, /un reporte en borrador/);
  });
});
