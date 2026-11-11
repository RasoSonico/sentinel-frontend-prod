import React from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { DesignTokens } from "src/styles/designTokens";

import type { Distintivo } from "./estadoDescarga";

/**
 * El distintivo de "Descargar datos" (ADR-010 D3): la forma de
 * `QueueHeaderButton` —un círculo chico sobre la esquina del ícono— pero
 * **sin número**, porque "tienes archivos listos" no cambia por ser uno o tres.
 *
 * - verde: un archivo listo sin bajar. Color nuevo en esta posición.
 * - rojo `#e74c3c` con `alert-circle`: algo que se puede reintentar. El mismo
 *   rojo que ya significa "requiere a una persona" en la cola de avances.
 *
 * Va dentro de un contenedor con `position: relative` (el de un ícono).
 */
const PuntoDescargas: React.FC<{ distintivo: Distintivo }> = ({ distintivo }) => {
  if (distintivo === "rojo") {
    return (
      <View style={[estilos.base, estilos.rojo]} pointerEvents="none">
        <Ionicons name="alert-circle" size={14} color={ROJO} />
      </View>
    );
  }
  if (distintivo === "verde") {
    return <View style={[estilos.base, estilos.verde]} pointerEvents="none" />;
  }
  return null;
};

const ROJO = "#e74c3c";

const estilos = StyleSheet.create({
  base: { position: "absolute", top: -2, right: -4 },
  verde: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: DesignTokens.colors.success[500],
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  rojo: { backgroundColor: "#fff", borderRadius: 7 },
});

export default PuntoDescargas;
