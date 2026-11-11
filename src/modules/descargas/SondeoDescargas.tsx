import React from "react";
import { View } from "react-native";

import { useAssignedConstruction } from "src/hooks/data/query/useAvance";
import { useDescargas } from "src/hooks/descargas/useDescargas";

import PuntoDescargas from "./PuntoDescargas";

/** La obra del contratista como número, o `null` mientras no la haya. */
export function useObraDeDescargas(): { obraId: number | null; obraNombre: string } {
  const { data: obra } = useAssignedConstruction("CONTRATISTA");
  return {
    obraId: obra ? Number(obra.id) : null,
    obraNombre: obra?.name ?? "",
  };
}

/**
 * El sondeo de D2, sin interfaz. Se monta en el navegador de pestañas y
 * **solo para el contratista**: el punto vive en la pestaña Perfil y tiene que
 * encenderse estando el usuario en cualquier pantalla.
 */
export const SondeoDescargas: React.FC = () => {
  const { obraId } = useObraDeDescargas();
  useDescargas(obraId, { sondear: true });
  return null;
};

/** El ícono de la pestaña Perfil con su distintivo. Solo para el contratista. */
export const IconoPerfilConDistintivo: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { obraId } = useObraDeDescargas();
  const { distintivo } = useDescargas(obraId);
  return (
    <View>
      {children}
      <PuntoDescargas distintivo={distintivo} />
    </View>
  );
};
