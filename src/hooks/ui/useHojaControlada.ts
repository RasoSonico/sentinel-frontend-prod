import { useCallback, useEffect, useMemo, useRef } from "react";
import { Keyboard } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import type BottomSheet from "@gorhom/bottom-sheet";

import { debeForzarCierre } from "./cierreForzado";
import { puedeEnviar } from "./envioPorApertura";

/** Si Android no avisa que el teclado bajó, la hoja se cierra de todos modos. */
const RESPALDO_MS = 600;
/** Tiempo para que la pantalla recupere su altura después del teclado. */
const ASENTAR_MS = 150;

/**
 * Hoja de captura (`@gorhom/bottom-sheet`) que se abre y se cierra con
 * `isVisible`, y que no se queda a la vista con datos ya enviados.
 *
 * **El defecto que evita** (reproducido en emulador, captura rápida de
 * avance): con el teclado arriba, Android encoge la pantalla
 * (`adjustResize`) y la librería calcula la posición "cerrada" sobre esa
 * pantalla chica. Al bajar el teclado la pantalla recupera su altura y la
 * hoja se queda en la posición vieja, que ahora cae a media pantalla: visible,
 * con lo que se acaba de enviar, mientras la app la da por cerrada. El usuario
 * cree que no se guardó y vuelve a enviar.
 *
 * Tres defensas:
 * 1. **Cerrar con el teclado abajo.** Si está arriba, se baja y la hoja se
 *    cierra cuando terminó de bajar; así la posición cerrada se calcula sobre
 *    la pantalla completa. Sin teclado, se cierra de inmediato.
 * 2. **`forceClose()`, no `close()`:** un cierre forzado ignora los
 *    recálculos de posición que la librería hace por teclado o por cambio de
 *    tamaño a media animación.
 * 3. **Autocorrección:** si la hoja aparece abierta o el teclado baja
 *    mientras la app la da por cerrada, se vuelve a cerrar.
 *
 * El cierre forzado solo se pide si se ve algo de la hoja (`cierreForzado`):
 * pedirlo sobre una hoja ya cerrada la dejaba sin poder volver a abrir. Para
 * saberlo, la hoja recibe el mismo `indice` en su `animatedIndex`; se crea
 * en el componente (`useSharedValue(-1)`) para pasarlo a los dos.
 *
 * Además entrega el candado "una apertura, un envío" (`envioPorApertura`).
 */
export function useHojaControlada(
  isVisible: boolean,
  /** El `animatedIndex` de la hoja: -1 cerrada, 0 abierta. */
  indice: SharedValue<number>,
) {
  const ref = useRef<BottomSheet>(null);
  const abierta = useRef(isVisible);
  abierta.current = isVisible;
  const enviada = useRef(false);

  const asegurarCerrada = useCallback(() => {
    if (debeForzarCierre({ abierta: abierta.current, indice: indice.value })) {
      ref.current?.forceClose();
    }
  }, [indice]);

  useEffect(() => {
    if (isVisible) {
      enviada.current = false;
      ref.current?.expand();
      return;
    }
    if (!Keyboard.isVisible()) {
      asegurarCerrada();
      return;
    }
    const cerrar = () => {
      sub.remove();
      clearTimeout(respaldo);
      asegurarCerrada();
    };
    const sub = Keyboard.addListener("keyboardDidHide", cerrar);
    const respaldo = setTimeout(cerrar, RESPALDO_MS);
    Keyboard.dismiss();
    return () => {
      sub.remove();
      clearTimeout(respaldo);
    };
  }, [isVisible, asegurarCerrada]);

  // Autocorrección: el teclado bajó con la hoja cerrada (por ejemplo, el
  // teclado de otra pantalla). Se espera a que la pantalla recupere su altura
  // y se vuelve a cerrar contra ella. Con la hoja ya en su lugar no se mueve.
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | null = null;
    const sub = Keyboard.addListener("keyboardDidHide", () => {
      if (espera !== null) clearTimeout(espera);
      espera = setTimeout(asegurarCerrada, ASENTAR_MS);
    });
    return () => {
      sub.remove();
      if (espera !== null) clearTimeout(espera);
    };
  }, [asegurarCerrada]);

  /** Para el `onChange` de la hoja: si se abrió sola, se cierra. */
  const onChange = useCallback(
    (index: number) => {
      if (index >= 0) asegurarCerrada();
    },
    [asegurarCerrada],
  );

  /** `true` y cierra el candado si esta apertura todavía puede enviar. */
  const tomarEnvio = useCallback(() => {
    if (!puedeEnviar({ abierta: abierta.current, enviada: enviada.current })) {
      return false;
    }
    enviada.current = true;
    return true;
  }, []);

  /** Suelta el candado cuando el guardado local falló. */
  const soltarEnvio = useCallback(() => {
    enviada.current = false;
  }, []);

  return useMemo(
    () => ({ ref, onChange, tomarEnvio, soltarEnvio }),
    [onChange, tomarEnvio, soltarEnvio],
  );
}
