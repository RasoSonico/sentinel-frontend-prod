import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Checkbox } from "react-native-paper";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

import { DateRangeFilter, type DateFilter } from "src/components/ui/filters";
import {
  llaveDescargas,
  ponerEnLista,
  useDescargas,
} from "src/hooks/descargas/useDescargas";
import { useSnackbar } from "src/hooks/useSnackbar";
import { useNetworkStatus } from "src/hooks/utils/useNetworkStatus";
import { telemetry } from "src/services/telemetry";
import { DesignTokens } from "src/styles/designTokens";
import { DateUtils } from "src/utils/dateUtils";

import { recoger } from "./archivoDescarga";
import {
  consultar,
  estimar,
  motivoDe,
  pedir,
  reintentar,
} from "./descargasApi";
import {
  enVuelo,
  textoDeCambios,
  textoDeEstimacion,
  textoDeTiempo,
  textoHace,
} from "./estadoDescarga";
import { diasDe, MAX_DIAS, MAX_DIAS_FOTOS, periodoDe } from "./periodo";
import RenglonDescarga from "./RenglonDescarga";
import { useObraDeDescargas } from "./SondeoDescargas";
import type { Descarga, Hoja, Pedido } from "./tipos";

interface Props {
  visible: boolean;
  onCerrar: () => void;
}

const TABLAS: { id: Hoja; titulo: string; detalle: string }[] = [
  {
    id: "actividades",
    titulo: "Actividades de reportes",
    detalle:
      "Cada actividad de los reportes diarios, con folio, área y contratistas.",
  },
  {
    id: "maquinaria",
    titulo: "Maquinaria",
    detalle: "Horómetro por turno y actividades de cada máquina.",
  },
  {
    id: "fotos",
    titulo: "Reporte Fotográfico",
    detalle: `Las fotos de los reportes diarios, tres por fila. Hasta ${MAX_DIAS_FOTOS} días.`,
  },
];

/**
 * Lo que la app espera antes de soltar la pantalla (D1), espejo de
 * `DESCARGAS_SEGUNDOS_ESPERA_CLIENTE` del servidor. Se pregunta una vez por
 * segundo: aquí el usuario está mirando.
 */
const VENTANA_MS = 10_000;
const PASO_VENTANA_MS = 1_000;

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const horasDesde = (iso: string) =>
  Math.round(((Date.now() - Date.parse(iso)) / 3_600_000) * 10) / 10;

/** "Últimos 7 días" (D5): el caso que cabe en un correo. */
const ultimos7Dias = (): DateFilter =>
  DateUtils.getPresetDateRanges().last7Days;

/**
 * Perfil → "Descargar datos" (ADR-010).
 *
 * Un Excel SIN formato con lo capturado en la obra —toda la obra, no solo lo
 * propio— para que el contratista lo lleve a su propio formato. Se arma en la
 * cola del servidor: la pantalla espera hasta 10 s y, si no alcanza, avisa en
 * Perfil cuando esté listo. Pedir y recoger comparten pantalla (D4).
 *
 * Pantalla completa en `Modal`, igual que "Mi firma": Perfil no tiene pila de
 * navegación propia y una sola pantalla no la justifica.
 */
const PantallaDescargarDatos: React.FC<Props> = ({ visible, onCerrar }) => {
  const { obraId, obraNombre } = useObraDeDescargas();
  const enLinea = useNetworkStatus();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();
  const { descargas, refetch: refrescarLista } = useDescargas(obraId);

  const [filtro, setFiltro] = useState<DateFilter | null>(ultimos7Dias);
  const [elegidas, setElegidas] = useState<Hoja[]>([
    "actividades",
    "maquinaria",
  ]);
  /** Esperando dentro de la ventana de D1. */
  const [esperando, setEsperando] = useState<string | null>(null);
  /** "Te aviso en Perfil…": la ventana no alcanzó. */
  const [avisoPerfil, setAvisoPerfil] = useState(false);
  /** Id del renglón que se está bajando o reintentando. */
  const [ocupada, setOcupada] = useState<number | null>(null);

  // La ventana se corta si el usuario cierra la pantalla: nada de hojas de
  // compartir apareciendo después.
  const visibleRef = useRef(visible);
  useEffect(() => {
    visibleRef.current = visible;
    if (visible) {
      telemetry.trackScreen("DescargarDatos");
      setAvisoPerfil(false);
      if (obraId !== null) refrescarLista();
    }
  }, [visible, obraId, refrescarLista]);

  const periodo = periodoDe(filtro);
  const dias = periodo ? diasDe(periodo) : 0;
  const conFotos = elegidas.includes("fotos");
  // `null` es "todavía no se sabe", no "sin señal": no se bloquea por eso.
  const sinSenal = enLinea === false;

  const avisoLocal =
    obraId === null
      ? "No tienes una obra asignada."
      : sinSenal
        ? "Necesitas conexión para descargar."
        : !periodo
          ? "Elige el periodo."
          : dias > MAX_DIAS
            ? "El periodo no puede pasar de un año."
            : conFotos && dias > MAX_DIAS_FOTOS
              ? // D5: se apaga el botón; el rango NUNCA se recorta.
                `Con el Reporte Fotográfico, el periodo no puede pasar de ${MAX_DIAS_FOTOS} días.`
              : elegidas.length === 0
                ? "Elige al menos una tabla."
                : null;

  const desde = periodo?.desde;
  const hasta = periodo?.hasta;
  const pedido = useMemo<Pedido | null>(
    () =>
      obraId !== null && desde && hasta && elegidas.length
        ? {
            obraId,
            desde,
            hasta,
            // En el orden del libro, para que la llave no cambie por el orden de los toques.
            tablas: TABLAS.map((t) => t.id).filter((id) =>
              elegidas.includes(id),
            ),
          }
        : null,
    [obraId, desde, hasta, elegidas],
  );

  const estimacion = useQuery({
    queryKey: ["descargas.estimacion.v2", pedido],
    queryFn: async () => {
      const p = pedido as Pedido;
      // Cada respuesta dice de qué periodo y de qué casilla de fotos es, para
      // saber abajo si su tamaño sigue valiendo mientras llega la siguiente.
      return {
        ...(await estimar(p)),
        desde: p.desde,
        hasta: p.hasta,
        conFotos: p.tablas.includes("fotos"),
      };
    },
    enabled: visible && !!pedido && !avisoLocal,
    // Mientras llega la respuesta de la casilla recién tocada, se conserva la
    // anterior en vez de quedarse en blanco.
    placeholderData: keepPreviousData,
    // Dice si ya existe un archivo: vieja es mentira.
    refetchOnMount: "always",
    staleTime: 0,
    retry: false,
  });
  /**
   * El tamaño —fotos, MB, tiempo— depende solo del periodo y de la casilla
   * de fotos. Marcar o quitar Actividades o Maquinaria no lo cambia, así que
   * el texto se queda quieto (la respuesta anterior sigue valiendo). Cambiar
   * el periodo o las fotos sí: el texto se va y vuelve con la cifra nueva.
   */
  const est =
    estimacion.data &&
    estimacion.data.desde === periodo?.desde &&
    estimacion.data.hasta === periodo?.hasta &&
    estimacion.data.conFotos === conFotos
      ? estimacion.data
      : undefined;
  // "Ya existe" es de un pedido EXACTO —hojas incluidas—: la respuesta de
  // otra combinación de casillas no sirve, porque "Bajar el mismo" bajaría
  // un archivo que no es el que se está pidiendo.
  const ya = estimacion.isPlaceholderData ? null : (est?.ya_existe ?? null);

  const sinFotosEnRango =
    !!est && conFotos && elegidas.length === 1 && est.fotos === 0;
  // La estimación informa; no es requisito para pedir. Solo bloquea si el
  // servidor RECHAZÓ el pedido (4xx salvo 408 y 429): el alta valida lo mismo
  // y fallaría igual. Un fallo de red o un 5xx no bloquea: el alta repite las
  // dos protecciones que da la estimación —rango sin fotos y trabajo idéntico
  // en vuelo (ADR-008 B3)— así que pedir sin ella no duplica ni engaña.
  const estatusEstimacion = (
    estimacion.error as { response?: { status?: number } } | null
  )?.response?.status;
  const estimacionRechazada =
    estimacion.isError &&
    estatusEstimacion !== undefined &&
    estatusEstimacion >= 400 &&
    estatusEstimacion < 500 &&
    estatusEstimacion !== 408 &&
    estatusEstimacion !== 429;
  const aviso =
    avisoLocal ??
    (estimacionRechazada
      ? motivoDe(estimacion.error, "No se pudo calcular la descarga.")
      : sinFotosEnRango
        ? "No hay fotos en ese periodo."
        : null);
  const libre = !esperando && ocupada === null;
  const puede = !aviso && libre;

  const alternar = (id: Hoja) =>
    setElegidas((xs) =>
      xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id],
    );

  const refrescar = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: llaveDescargas(obraId) });
    queryClient.invalidateQueries({ queryKey: ["descargas.estimacion.v2"] });
  }, [queryClient, obraId]);

  /** Baja, verifica y comparte (D7). */
  const recogerYCompartir = useCallback(
    async (d: Descarga, reuso?: { horasDesde: number }) => {
      setOcupada(d.id);
      try {
        const r = await recoger(d, obraNombre);
        telemetry.trackEvent("descarga_recogida", {
          horas_desde_pedido: horasDesde(d.creada_en),
          reanudaciones: r.reanudaciones,
          ya_estaba: r.yaEstaba,
        });
        if (reuso) {
          telemetry.trackEvent("descarga_reuso_aceptado", {
            horas_desde: reuso.horasDesde,
          });
        }
      } catch (error) {
        showSnackbar(
          error instanceof Error
            ? error.message
            : "No se pudo bajar el archivo.",
          "error",
        );
      } finally {
        setOcupada(null);
        refrescar();
      }
    },
    [obraNombre, showSnackbar, refrescar],
  );

  /**
   * La ventana de D1: hasta 10 s preguntando una vez por segundo. Si queda
   * lista dentro, se baja y se comparte en el acto. Si no, "te aviso en
   * Perfil", y si termina después con el usuario aquí, el renglón cambia a
   * "Listo" y la hoja NO se abre sola.
   */
  const esperarEnVentana = useCallback(
    async (inicial: Descarga) => {
      setAvisoPerfil(false);
      setEsperando("Generando el archivo…");
      const inicio = Date.now();
      let d = inicial;
      try {
        while (
          enVuelo(d) &&
          Date.now() - inicio < VENTANA_MS &&
          visibleRef.current
        ) {
          const tiempo = textoDeTiempo(d.segundos_estimado);
          setEsperando(
            tiempo
              ? `Generando el archivo. ${tiempo}.`
              : "Generando el archivo…",
          );
          await espera(PASO_VENTANA_MS);
          d = await consultar(d.id);
        }
      } catch {
        // Sin respuesta dentro de la ventana: el trabajo sigue en el servidor.
      } finally {
        setEsperando(null);
      }

      if (obraId !== null) ponerEnLista(queryClient, obraId, d);
      if (!visibleRef.current) return;
      if (d.estado === "LISTA") {
        telemetry.trackEvent("descarga_resuelta_en_ventana", {
          segundos: Math.round((Date.now() - inicio) / 1000),
        });
        await recogerYCompartir(d);
      } else if (d.estado === "DETENIDA") {
        showSnackbar(d.motivo ?? "No se pudo generar el archivo.", "error");
        refrescar();
      } else {
        setAvisoPerfil(true);
        refrescar();
      }
    },
    [recogerYCompartir, showSnackbar, refrescar, obraId, queryClient],
  );

  /** Crea un trabajo nuevo y entra a la ventana. */
  const generar = useCallback(
    async (p: Pedido, tamano: { fotos: number; mb: number }) => {
      telemetry.trackEvent("descarga_pedida", {
        tablas: p.tablas.join(","),
        dias: diasDe(p),
        fotos: tamano.fotos,
        mb_estimado: tamano.mb,
      });
      setEsperando("Pidiendo el archivo…");
      let creada: Descarga;
      try {
        creada = await pedir(p);
        // A la lista en caché desde ya: si la señal se va durante la ventana,
        // el sondeo igual sabe que hay algo pendiente.
        ponerEnLista(queryClient, p.obraId, creada);
      } catch (error) {
        setEsperando(null);
        showSnackbar(
          error instanceof Error
            ? error.message
            : "No se pudo pedir el archivo.",
          "error",
        );
        return;
      }
      await esperarEnVentana(creada);
    },
    [esperarEnVentana, showSnackbar, queryClient],
  );

  const tamanoEstimado = useMemo(
    () => ({ fotos: est?.fotos ?? 0, mb: est?.mb_estimado ?? 0 }),
    [est],
  );

  /** La descarga por id: del caché de la lista o, si no está, del servidor. */
  const buscar = useCallback(
    async (id: number) => descargas.find((d) => d.id === id) ?? consultar(id),
    [descargas],
  );

  const descargar = useCallback(async () => {
    if (!pedido || !puede) return;
    // "Ya lo estás generando": se espera ESE trabajo, no se crea otro (D6).
    if (ya?.en_vuelo) {
      try {
        await esperarEnVentana(await buscar(ya.id));
      } catch (error) {
        showSnackbar(
          motivoDe(error, "No se pudo consultar el archivo."),
          "error",
        );
      }
      return;
    }
    await generar(pedido, tamanoEstimado);
  }, [
    pedido,
    puede,
    ya,
    buscar,
    esperarEnVentana,
    generar,
    showSnackbar,
    tamanoEstimado,
  ]);

  const bajarElQueHay = useCallback(async () => {
    if (!ya || ya.en_vuelo || !puede) return;
    try {
      await recogerYCompartir(await buscar(ya.id), {
        horasDesde: ya.generada_hace_horas,
      });
    } catch (error) {
      showSnackbar(
        motivoDe(error, "No se pudo consultar el archivo."),
        "error",
      );
    }
  }, [ya, puede, buscar, recogerYCompartir, showSnackbar]);

  const reintentarRenglon = useCallback(
    async (d: Descarga) => {
      setOcupada(d.id);
      try {
        await reintentar(d.id);
      } catch (error) {
        showSnackbar(
          error instanceof Error ? error.message : "No se pudo reintentar.",
          "error",
        );
      } finally {
        setOcupada(null);
        refrescar();
      }
    },
    [showSnackbar, refrescar],
  );

  const regenerarRenglon = useCallback(
    (d: Descarga) => {
      if (obraId === null) return;
      generar(
        { obraId, desde: d.desde, hasta: d.hasta, tablas: d.tablas },
        { fotos: d.fotos, mb: d.mb ?? 0 },
      );
    },
    [obraId, generar],
  );

  // ── Lo que dice la pantalla antes de pedir (D6) ──────────────────────────
  let explicacion: string | null = null;
  let acciones: "descargar" | "solo_bajar" | "bajar_o_generar" = "descargar";
  if (!aviso && est) {
    if (ya?.en_vuelo) {
      explicacion = "Ya lo estás generando.";
    } else if (ya && ya.sin_cambios) {
      explicacion = "Nada ha cambiado desde tu última descarga.";
      acciones = "solo_bajar";
    } else if (ya) {
      explicacion =
        `${textoDeCambios(ya.cambios)} desde que lo generaste ` +
        `${textoHace(ya.generada_hace_horas)}.`;
      acciones = "bajar_o_generar";
    } else {
      explicacion = textoDeEstimacion(est, conFotos);
    }
  } else if (!aviso && estimacion.isError) {
    explicacion = "No se pudo calcular el tamaño de la descarga.";
  }
  const mensaje =
    esperando ??
    (avisoPerfil ? "Podrás revisar en Perfil cuando esté listo." : null) ??
    aviso ??
    explicacion;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onCerrar}
    >
      {/* Raíz de gestos y proveedor de hojas PROPIOS, dentro del Modal.

          El selector de fechas es una hoja de @gorhom/bottom-sheet, que se
          dibuja en el proveedor más cercano. El de la app vive en `App.tsx`,
          y un `Modal` nativo se pinta en una capa por encima de toda la app:
          la hoja se abría DETRÁS de esta pantalla y el toque parecía no hacer
          nada. Con su proveedor aquí, se dibuja encima. La raíz de gestos es
          por lo mismo: el `Modal` es otra raíz nativa, y en Android sin ella
          la hoja no se puede arrastrar. */}
      <GestureHandlerRootView style={estilos.raiz}>
        <BottomSheetModalProvider>
          <SafeAreaView style={estilos.raiz}>
            <View style={estilos.barra}>
              <TouchableOpacity onPress={onCerrar} hitSlop={12}>
                <Ionicons
                  name="chevron-back"
                  size={26}
                  color={DesignTokens.colors.neutral[600]}
                />
              </TouchableOpacity>
              <Text style={estilos.titulo}>Descargar datos</Text>
              {/* Hueco del ancho del botón, para que el título quede centrado. */}
              <View style={estilos.hueco} />
            </View>

            <ScrollView contentContainerStyle={estilos.cuerpo}>
              <Text style={estilos.explicacion}>
                Un Excel sin formato con lo capturado en la obra, una hoja por
                tabla, para llevarlo a tu propio formato.
              </Text>

              <Text style={estilos.seccion}>Obra</Text>
              <Text style={estilos.obra}>{obraNombre || "—"}</Text>

              <Text style={estilos.seccion}>Periodo</Text>
              <DateRangeFilter value={filtro} onChange={setFiltro} />

              <Text style={estilos.seccion}>Qué incluir</Text>
              {TABLAS.map((tabla) => {
                const marcada = elegidas.includes(tabla.id);
                return (
                  <TouchableOpacity
                    key={tabla.id}
                    style={estilos.casilla}
                    onPress={() => alternar(tabla.id)}
                    activeOpacity={0.7}
                  >
                    <Checkbox
                      status={marcada ? "checked" : "unchecked"}
                      onPress={() => alternar(tabla.id)}
                      color={DesignTokens.colors.primary[600]}
                    />
                    <View style={estilos.casillaTextos}>
                      <Text style={estilos.casillaTitulo}>{tabla.titulo}</Text>
                      <Text style={estilos.casillaDetalle}>
                        {tabla.detalle}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}

              {/* El botón va antes de la lista: pedir y recoger comparten
                  pantalla, y lo que se pide va primero (D4). */}
              <View style={estilos.pedir}>
                {!!mensaje && <Text style={estilos.aviso}>{mensaje}</Text>}
                {acciones === "descargar" && (
                  <Boton
                    texto="Descargar"
                    activo={puede}
                    cargando={!!esperando}
                    onPress={descargar}
                  />
                )}
                {acciones === "solo_bajar" && (
                  <Boton
                    texto="Bajar el mismo"
                    activo={puede}
                    cargando={ocupada === ya?.id}
                    onPress={bajarElQueHay}
                  />
                )}
                {acciones === "bajar_o_generar" && (
                  <View style={estilos.dosBotones}>
                    <Boton
                      texto="Bajar el que hay"
                      secundario
                      enFila
                      activo={puede}
                      cargando={ocupada === ya?.id}
                      onPress={bajarElQueHay}
                    />
                    <Boton
                      texto="Generar de nuevo"
                      enFila
                      activo={puede}
                      cargando={!!esperando}
                      onPress={() => pedido && generar(pedido, tamanoEstimado)}
                    />
                  </View>
                )}
              </View>

              {descargas.length > 0 && (
                <>
                  <Text style={estilos.seccion}>Descargas recientes</Text>
                  {descargas.map((d) => (
                    <RenglonDescarga
                      key={d.id}
                      descarga={d}
                      ocupada={ocupada === d.id}
                      bloqueada={!libre}
                      onRecoger={recogerYCompartir}
                      onReintentar={reintentarRenglon}
                      onRegenerar={regenerarRenglon}
                    />
                  ))}
                </>
              )}
            </ScrollView>
          </SafeAreaView>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
    </Modal>
  );
};

const Boton: React.FC<{
  texto: string;
  activo: boolean;
  cargando: boolean;
  secundario?: boolean;
  enFila?: boolean;
  onPress: () => void;
}> = ({ texto, activo, cargando, secundario, enFila, onPress }) => (
  <TouchableOpacity
    style={[
      estilos.boton,
      enFila && estilos.botonEnFila,
      secundario && estilos.botonSecundario,
      !activo && estilos.botonInactivo,
    ]}
    onPress={onPress}
    disabled={!activo}
    activeOpacity={0.85}
  >
    {cargando ? (
      <ActivityIndicator
        color={secundario ? DesignTokens.colors.executive.primary : "#fff"}
      />
    ) : (
      <>
        <Ionicons
          name="download-outline"
          size={18}
          color={
            !activo
              ? DesignTokens.colors.neutral[500]
              : secundario
                ? DesignTokens.colors.executive.primary
                : "#fff"
          }
        />
        <Text
          style={[
            estilos.botonTexto,
            secundario && estilos.botonTextoSecundario,
            !activo && estilos.botonTextoInactivo,
          ]}
        >
          {texto}
        </Text>
      </>
    )}
  </TouchableOpacity>
);

const estilos = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: DesignTokens.colors.background.primary },
  barra: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DesignTokens.colors.neutral[200],
  },
  titulo: {
    fontSize: DesignTokens.typography.fontSize.lg,
    fontWeight: DesignTokens.typography.fontWeight.semibold,
    color: DesignTokens.colors.executive.primary,
  },
  hueco: { width: 26 },
  cuerpo: { padding: DesignTokens.spacing.xl },
  explicacion: {
    fontSize: DesignTokens.typography.fontSize.sm,
    color: DesignTokens.colors.neutral[600],
    lineHeight: 20,
  },
  seccion: {
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: "uppercase",
    fontWeight: DesignTokens.typography.fontWeight.bold,
    color: DesignTokens.colors.neutral[500],
    marginTop: DesignTokens.spacing.xl,
    marginBottom: DesignTokens.spacing.sm,
  },
  obra: {
    fontSize: DesignTokens.typography.fontSize.base,
    fontWeight: DesignTokens.typography.fontWeight.semibold,
    color: DesignTokens.colors.neutral[900],
  },
  casilla: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: DesignTokens.spacing.xs,
  },
  casillaTextos: { flex: 1, paddingTop: 7 },
  casillaTitulo: {
    fontSize: DesignTokens.typography.fontSize.base,
    color: DesignTokens.colors.neutral[900],
  },
  casillaDetalle: {
    fontSize: DesignTokens.typography.fontSize.sm,
    color: DesignTokens.colors.neutral[500],
    marginTop: 2,
  },
  pedir: { marginTop: DesignTokens.spacing.xl },
  aviso: {
    fontSize: DesignTokens.typography.fontSize.sm,
    color: DesignTokens.colors.neutral[600],
    textAlign: "center",
    marginBottom: DesignTokens.spacing.sm,
    lineHeight: 20,
  },
  dosBotones: { flexDirection: "row", gap: DesignTokens.spacing.sm },
  botonEnFila: { flex: 1 },
  boton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: DesignTokens.colors.executive.primary,
    borderRadius: DesignTokens.borderRadius.md,
    paddingVertical: 14,
  },
  botonSecundario: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: DesignTokens.colors.executive.primary,
  },
  botonInactivo: {
    backgroundColor: DesignTokens.colors.neutral[300],
    borderColor: DesignTokens.colors.neutral[300],
  },
  botonTexto: {
    fontSize: 15,
    fontWeight: DesignTokens.typography.fontWeight.semibold,
    color: "#fff",
  },
  botonTextoSecundario: { color: DesignTokens.colors.executive.primary },
  botonTextoInactivo: { color: DesignTokens.colors.neutral[500] },
});

export default PantallaDescargarDatos;
