/**
 * Pruebas de la razón que el servidor dio para rechazar.
 *
 * ## Qué defiende esta prueba
 *
 * Que el usuario lea **el motivo** en vez de un número, y que no lea el
 * vocabulario del framework. Las dos mitades importan igual: enseñar de más
 * es tan malo como no enseñar nada, porque un mensaje en inglés sobre un
 * campo que el usuario no sabe que existe no es información, es ruido con
 * aspecto de información.
 *
 * Los casos de abajo son **literales**: los mensajes del backend están
 * copiados de `reportes/serializers.py` y los del framework, de las respuestas
 * de DRF con `LANGUAGE_CODE = 'en-us'`, que es el de producción. Si alguien
 * reescribe un mensaje del servidor en inglés, esta prueba lo caza.
 *
 * Se corre con `npm run test:logica`.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { razonDelServidor } from "./razonDelServidor.ts";

describe("la razón que dio el servidor", () => {
  describe("lo que sí se le enseña al usuario", () => {
    test("un error de campo sale sin el nombre del campo", () => {
      // "fotos" es el nombre de un campo de nuestro serializer. Quien captura
      // no sabe que existe ni tiene por qué.
      assert.equal(
        razonDelServidor({ fotos: ["Máximo 6 fotos por reporte."] }),
        "Máximo 6 fotos por reporte.",
      );
    });

    test("un `detail` suelto", () => {
      assert.equal(
        razonDelServidor({ detail: "Obra no encontrada o no asignada." }),
        "Obra no encontrada o no asignada.",
      );
    });

    test("la falta de firma, que el usuario sí puede resolver", () => {
      assert.equal(
        razonDelServidor({
          firma: ["Firma el reporte o da de alta tu firma en el perfil."],
        }),
        "Firma el reporte o da de alta tu firma en el perfil.",
      );
    });

    test("una frase sin un solo acento también pasa", () => {
      // Se reconoce por las palabras, no solo por las tildes: si hiciera falta
      // un acento, media docena de mensajes nuestros se perderían.
      assert.equal(
        razonDelServidor({ fotos: ["Hay fotos con el mismo orden."] }),
        "Hay fotos con el mismo orden.",
      );
    });

    test("dos motivos distintos se leen como dos frases", () => {
      assert.equal(
        razonDelServidor({
          proveedor_ids: ["El reporte necesita al menos un contratista."],
          fecha_reporte: ["La fecha del reporte no puede ser futura."],
        }),
        "El reporte necesita al menos un contratista. " +
          "La fecha del reporte no puede ser futura.",
      );
    });

    test("el mismo motivo repetido en varios campos se dice una vez", () => {
      // Leer dos veces la misma frase hace dudar de si son dos problemas.
      assert.equal(
        razonDelServidor({
          zona: ["El campo no puede estar en blanco."],
          frente: ["El campo no puede estar en blanco."],
        }),
        "El campo no puede estar en blanco.",
      );
    });

    test("un error dentro de una lista de actividades se alcanza", () => {
      // DRF contesta las listas con un hueco por elemento. El motivo vive al
      // fondo y hay que bajar por él.
      assert.equal(
        razonDelServidor({
          actividades: [{}, { texto: ["La actividad no puede ir vacía."] }],
        }),
        "La actividad no puede ir vacía.",
      );
    });

    test("la lista de identificadores no llega al usuario", () => {
      // El número interno de un proveedor no le dice nada a quien captura ni
      // le deja hacer nada distinto. Para nosotros sigue en `console.error`.
      assert.equal(
        razonDelServidor({
          proveedor_ids: [
            "Hay participantes que no pertenecen a la obra, están " +
              "inactivos o no existen: [3, 7].",
          ],
        }),
        "Hay participantes que no pertenecen a la obra, están " +
          "inactivos o no existen.",
      );
    });

    test("un motivo larguísimo se corta en una palabra entera", () => {
      const largo = `Esta obra no tiene ${"supervisión ".repeat(40)}activa.`;
      const salida = razonDelServidor({ detail: largo });

      assert.ok(salida.length <= 241, "no debe pasar del largo que se lee");
      assert.ok(salida.endsWith("…"), "debe avisar que viene recortado");
      assert.ok(!salida.includes("supervisi…"), "no corta a media palabra");
    });
  });

  describe("lo que NO se le enseña", () => {
    test("los mensajes de fábrica del framework, que vienen en inglés", () => {
      // Aparecen cuando el payload va mal formado: un defecto nuestro, no algo
      // que el usuario pueda corregir. Cambiar un mensaje inútil por otro
      // inútil y encima en otro idioma no es mejorar nada.
      for (const ingles of [
        "This field may not be blank.",
        "This field is required.",
        "A valid integer is required.",
        "Enter a valid UUID.",
        "Not found.",
        "Ensure this field has no more than 60 characters.",
        "Authentication credentials were not provided.",
        'Expected a dictionary of items but got type "str".',
      ]) {
        assert.equal(
          razonDelServidor({ campo: [ingles] }),
          undefined,
          `no debería enseñarse: ${ingles}`,
        );
      }
    });

    test("una página HTML de error de un proxy", () => {
      assert.equal(
        razonDelServidor("<!DOCTYPE html><html><body>502</body></html>"),
        undefined,
      );
    });

    test("un cuerpo vacío, nulo o que no trae texto", () => {
      assert.equal(razonDelServidor(undefined), undefined);
      assert.equal(razonDelServidor(null), undefined);
      assert.equal(razonDelServidor({}), undefined);
      assert.equal(razonDelServidor([]), undefined);
      assert.equal(razonDelServidor({ status: 400, ok: false }), undefined);
    });
  });
});
