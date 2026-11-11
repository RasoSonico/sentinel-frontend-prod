import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { listar } from "src/modules/descargas/descargasApi";
import {
  distintivoDe,
  enVuelo,
  intervaloDeSondeo,
} from "src/modules/descargas/estadoDescarga";
import type { Descarga } from "src/modules/descargas/tipos";
import { useNetworkStatus } from "src/hooks/utils/useNetworkStatus";

/**
 * Mete (o actualiza) una descarga en la lista en caché. La pantalla la llama
 * al crear un trabajo y al terminar la ventana: si la consulta de la lista
 * falla en ese momento —sin señal—, el sondeo igual sabe que hay algo
 * pendiente y sigue preguntando hasta que la señal vuelva.
 */
export function ponerEnLista(
  queryClient: QueryClient,
  obraId: number,
  descarga: Descarga,
): void {
  queryClient.setQueryData<Descarga[]>(llaveDescargas(obraId), (previa) => {
    const otras = (previa ?? []).filter((d) => d.id !== descarga.id);
    return [descarga, ...otras].sort((a, b) => b.creada_en.localeCompare(a.creada_en));
  });
}

/**
 * Versionada: cambiar la forma de una consulta bajo la misma llave rehidrata
 * la forma vieja de AsyncStorage (lección de `reportesPorObra.v2`).
 */
export const llaveDescargas = (obraId: number | null) =>
  ["descargas.v1", obraId] as const;

/**
 * Las descargas del usuario en la obra (ADR-010).
 *
 * Una sola consulta compartida: la pantalla, el renglón de Perfil y el ícono
 * de la pestaña leen lo mismo. **Solo una instancia sondea** —`SondeoDescargas`,
 * montado en el navegador de pestañas (D2)—; las demás leen el caché y piden
 * al montar o al enfocar.
 *
 * El sondeo:
 * - corre solo con algo en PENDIENTE o EN_PROCESO, y se detiene solo;
 * - solo con la app en primer plano;
 * - arranca cada 3 s y se alarga a 10 s y 30 s mientras espera, contado
 *   desde que ESTE teléfono vio el trabajo (el reloj del servidor y el del
 *   teléfono pueden no coincidir);
 * - pide de inmediato al volver a primer plano.
 */
export function useDescargas(obraId: number | null, opciones?: { sondear?: boolean }) {
  const sondear = opciones?.sondear ?? false;
  // Al arrancar, `currentState` puede llegar como "unknown" o null; tratarlo
  // como "en segundo plano" dejaba el sondeo apagado hasta que la app saliera
  // y volviera. Solo "background" e "inactive" son de verdad no estar al frente.
  const [activa, setActiva] = useState(
    AppState.currentState !== "background" && AppState.currentState !== "inactive",
  );
  const vistoDesde = useRef(new Map<number, number>());
  const enLinea = useNetworkStatus();

  const consulta = useQuery({
    queryKey: llaveDescargas(obraId),
    queryFn: () => listar(obraId as number),
    enabled: obraId !== null,
    retry: 1,
    refetchInterval: (q) => {
      if (!sondear || !activa) return false;
      const pendientes = ((q.state.data as Descarga[] | undefined) ?? []).filter(enVuelo);
      if (pendientes.length === 0) {
        vistoDesde.current.clear();
        return false;
      }
      const ahora = Date.now();
      for (const d of pendientes) {
        if (!vistoDesde.current.has(d.id)) vistoDesde.current.set(d.id, ahora);
      }
      // Lo más reciente manda: un trabajo recién pedido vuelve al ritmo corto.
      const masReciente = Math.max(...pendientes.map((d) => vistoDesde.current.get(d.id)!));
      return intervaloDeSondeo((ahora - masReciente) / 1000);
    },
  });

  const { refetch } = consulta;
  useEffect(() => {
    if (!sondear) return;
    const sub = AppState.addEventListener("change", (estado) => {
      const ahoraActiva = estado === "active";
      setActiva(ahoraActiva);
      if (ahoraActiva && obraId !== null) refetch();
    });
    return () => sub.remove();
  }, [sondear, obraId, refetch]);

  // Volvió la señal: se pregunta en el acto. `refetchOnReconnect` de React
  // Query no sirve aquí: en React Native nadie le avisa que hubo reconexión
  // (su `onlineManager` no está conectado a NetInfo).
  const enLineaAntes = useRef(enLinea);
  useEffect(() => {
    const volvio = enLineaAntes.current === false && enLinea === true;
    enLineaAntes.current = enLinea;
    if (sondear && volvio && obraId !== null) refetch();
  }, [sondear, enLinea, obraId, refetch]);

  return {
    ...consulta,
    descargas: consulta.data ?? [],
    distintivo: distintivoDe(consulta.data),
  };
}
