import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { DesignTokens } from "src/styles/designTokens";

import {
  estadoDelRenglon,
  etiquetaDeHojas,
  periodoCorto,
  textoDeTiempo,
  type EstadoRenglon,
} from "./estadoDescarga";
import type { Descarga } from "./tipos";

interface Props {
  descarga: Descarga;
  /** Este renglón se está bajando o reintentando. */
  ocupada: boolean;
  /** Otra acción está en curso: no se aceptan toques. */
  bloqueada: boolean;
  onRecoger: (d: Descarga) => void;
  onReintentar: (d: Descarga) => void;
  onRegenerar: (d: Descarga) => void;
}

const ROJO = "#e74c3c";

const PRESENTACION: Record<
  EstadoRenglon,
  { etiqueta: string; icono: keyof typeof Ionicons.glyphMap; color: string }
> = {
  preparando: {
    etiqueta: "Preparando",
    icono: "hourglass-outline",
    color: DesignTokens.colors.neutral[500],
  },
  listo: {
    etiqueta: "Listo",
    icono: "download-outline",
    color: DesignTokens.colors.success[600],
  },
  bajado: {
    etiqueta: "Bajado",
    icono: "checkmark-circle-outline",
    color: DesignTokens.colors.neutral[500],
  },
  atencion_con_boton: {
    etiqueta: "Requiere atención",
    icono: "alert-circle",
    color: ROJO,
  },
  atencion_sin_boton: {
    etiqueta: "Requiere atención",
    icono: "alert-circle",
    color: ROJO,
  },
  vencio: {
    etiqueta: "Venció — genérala de nuevo",
    icono: "time-outline",
    color: DesignTokens.colors.neutral[500],
  },
};

/**
 * Un renglón de "Descargas recientes" (ADR-010 D3, D4): periodo, hojas, peso
 * y estado. **Nunca el lugar en la fila**: preparando, arriba de 90 s, dice
 * minutos.
 *
 * Tocar "Listo" o "Bajado" baja (o toma del caché) y comparte. La hoja de
 * compartir solo se abre por un toque: un archivo que termina mientras el
 * usuario mira cambia el renglón, nada más (D1).
 */
const RenglonDescarga: React.FC<Props> = ({
  descarga: d,
  ocupada,
  bloqueada,
  onRecoger,
  onReintentar,
  onRegenerar,
}) => {
  const estado = estadoDelRenglon(d);
  const { etiqueta, icono, color } = PRESENTACION[estado];
  const tocable = estado === "listo" || estado === "bajado";

  const detalle = [etiquetaDeHojas(d.tablas), d.mb !== null ? `${d.mb} MB` : null]
    .filter(Boolean)
    .join(" · ");

  const nota =
    estado === "preparando"
      ? textoDeTiempo(d.segundos_estimado)
      : estado === "bajado"
        ? "Tócalo para compartirlo otra vez."
        : estado.startsWith("atencion")
          ? (d.motivo ?? "No se pudo generar el archivo.")
          : null;

  return (
    <TouchableOpacity
      style={estilos.renglon}
      onPress={() => onRecoger(d)}
      disabled={!tocable || bloqueada}
      activeOpacity={0.7}
    >
      <View style={estilos.icono}>
        {ocupada ? (
          <ActivityIndicator size="small" color={DesignTokens.colors.executive.primary} />
        ) : (
          <Ionicons name={icono} size={22} color={color} />
        )}
      </View>

      <View style={estilos.textos}>
        <View style={estilos.cabeza}>
          <Text style={estilos.periodo}>{periodoCorto(d.desde, d.hasta)}</Text>
          <Text style={[estilos.estado, { color }]}>{etiqueta}</Text>
        </View>
        <Text style={estilos.detalle}>{detalle}</Text>
        {!!nota && <Text style={estilos.nota}>{nota}</Text>}

        {estado === "atencion_con_boton" && (
          <BotonChico
            texto="Reintentar"
            icono="refresh"
            activo={!bloqueada}
            onPress={() => onReintentar(d)}
          />
        )}
        {estado === "vencio" && (
          <BotonChico
            texto="Generar de nuevo"
            icono="refresh"
            activo={!bloqueada}
            onPress={() => onRegenerar(d)}
          />
        )}
      </View>
    </TouchableOpacity>
  );
};

const BotonChico: React.FC<{
  texto: string;
  icono: keyof typeof Ionicons.glyphMap;
  activo: boolean;
  onPress: () => void;
}> = ({ texto, icono, activo, onPress }) => (
  <TouchableOpacity
    style={[estilos.botonChico, !activo && estilos.botonChicoInactivo]}
    onPress={onPress}
    disabled={!activo}
    hitSlop={8}
  >
    <Ionicons name={icono} size={14} color={DesignTokens.colors.executive.primary} />
    <Text style={estilos.botonChicoTexto}>{texto}</Text>
  </TouchableOpacity>
);

const estilos = StyleSheet.create({
  renglon: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: DesignTokens.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DesignTokens.colors.neutral[200],
  },
  icono: { width: 32, paddingTop: 1 },
  textos: { flex: 1 },
  cabeza: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 8,
  },
  periodo: {
    fontSize: DesignTokens.typography.fontSize.base,
    fontWeight: DesignTokens.typography.fontWeight.semibold,
    color: DesignTokens.colors.neutral[900],
  },
  estado: {
    fontSize: DesignTokens.typography.fontSize.sm,
    fontWeight: DesignTokens.typography.fontWeight.semibold,
    flexShrink: 1,
    textAlign: "right",
  },
  detalle: {
    fontSize: DesignTokens.typography.fontSize.sm,
    color: DesignTokens.colors.neutral[500],
    marginTop: 2,
  },
  nota: {
    fontSize: DesignTokens.typography.fontSize.sm,
    color: DesignTokens.colors.neutral[600],
    marginTop: 4,
    lineHeight: 18,
  },
  botonChico: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    marginTop: DesignTokens.spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    borderColor: DesignTokens.colors.executive.primary,
  },
  botonChicoInactivo: { opacity: 0.4 },
  botonChicoTexto: {
    fontSize: DesignTokens.typography.fontSize.sm,
    fontWeight: DesignTokens.typography.fontWeight.semibold,
    color: DesignTokens.colors.executive.primary,
  },
});

export default RenglonDescarga;
