import Constants from "expo-constants";

import { direccionBase } from "./direccionBase";

// API url for expo config
const API_URL = Constants.expoConfig?.extra?.apiUrl;
export const isDevelopment =
  Constants.expoConfig?.extra?.environment === "development";
const PRODUCCION =
  "https://sentinel-backend-app-bcbjhve6fcd6f4fz.mexicocentral-01.azurewebsites.net";

/**
 * Ambiente de pruebas local: el backend corriendo en la máquina de quien
 * desarrolla, visto desde el teléfono como `http://localhost:8000` por
 * `adb reverse`. Llega de la variable `SENTINEL_API_URL` al arrancar Metro
 * (`app.config.ts`).
 *
 * **Solo se obedece en un build de desarrollo.** Una APK que se reparte no
 * tiene `__DEV__`, así que aunque la variable se quedara puesta en la máquina
 * que la compila, la app de un usuario no puede salir apuntando a otro lado
 * que a producción.
 */
const baseURL = direccionBase({
  enDesarrollo: __DEV__,
  dePruebas: Constants.expoConfig?.extra?.apiUrlPruebas,
  produccion: PRODUCCION,
});

export const API_CONFIG = {
  baseURL,
  endpoints: {
    auth: "/auth",
    me: "/api/usuarios/me/",
    catalogs: "/api/catalogo/catalog/",
    partidas: "/api/catalogo/workitem/",
    concepts: "/api/catalogo/concept/",
    submitAdvance: "/api/avance/physical/",
    advances: {
      list: "/api/avance/physical/",
      base: "/api/avance/base/",
      // + `${constructionId}/summary/` (agregado global de obra, ADR-002)
      constructionSummary: "/api/avance/construction/",
    },
    photos: {
      confirmUpload: "/api/avance/photos/confirm-upload/",
      bulkUpload: "/api/avance/photos/bulk-upload/",
      upload: "/api/avance/photos/upload/",
      list: "/api/avance/photos/",
    },
    construction: {
      catalog: "/api/catalogo/catalog/",
    },
    obra: {
      constructions: {
        myConstructions: "/api/obra/constructions/my_constructions/",
      },
    },
    obraConstructions: "/api/obra/constructions/",
    incidencias: {
      incidents: "/api/incidencias/incidents/",
      incidentTypes: "/api/incidencias/incident-types/",
      incidentClassifications: "/api/incidencias/incident-classifications/",
    },
    // Catálogo de empresas participantes. Fuera de `reportes` a propósito: el
    // roster de una obra no es un hecho del formato UIN-RP-F-002, y cualquier
    // módulo que necesite saber quién ejecuta lee de aquí.
    proveedores: {
      lista: "/api/proveedores/",
    },
    // Firma del usuario. Módulo propio y no parte de `usuarios`: la firma
    // la adopta cualquier documento que la requiera, no solo el perfil.
    firma: {
      mia: "/api/firma/mia",
    },
    reportes: {
      physicalAdvance: "/api/reportes/physical-advance/",
      // Reporte de actividades diario (UIN-RP-F-002) — ADR-006
      actividades: "/api/reportes/actividades/",
      fotoUpload: "/api/reportes/fotos/upload/",
      fotoConfirmUpload: "/api/reportes/fotos/confirm-upload/",
      // Base de una foto por id. Hoy solo para DELETE: el descarte que
      // desbloquea el 409 cuando una foto ya nunca va a subir.
      fotos: "/api/reportes/fotos/",
    },
    // "Descargar datos" de Perfil: Excel sin formato de la obra.
    tablas: {
      // ADR-010: toda descarga pasa por la cola del servidor (ADR-008).
      descargas: "/api/tablas/descargas/",
      estimacion: "/api/tablas/descargas/estimacion/",
      descarga: (id: number) => `/api/tablas/descargas/${id}/`,
      reintentar: (id: number) => `/api/tablas/descargas/${id}/reintentar/`,
      descargada: (id: number) => `/api/tablas/descargas/${id}/descargada/`,
    },
    maquinaria: {
      hub: "/api/maquinaria/hub-diario/",
      tipos: "/api/maquinaria/tipos/",
      maquinarias: "/api/maquinaria/maquinarias/",
      estancias: "/api/maquinaria/estancias/",
      jornadas: "/api/maquinaria/jornadas/",
      capturas: "/api/maquinaria/capturas/",
      reconciliaciones: "/api/maquinaria/reconciliaciones/",
    },
  },
  azureBlobUrl: "https://sentinel.blob.core.windows.net",
};

// Log the configured URL
console.log("API URL from Expo config:", API_URL);
if (baseURL !== PRODUCCION) {
  console.warn(`[API] AMBIENTE DE PRUEBAS: las peticiones van a ${baseURL}`);
} else if (__DEV__) {
  // Un build de desarrollo sin `SENTINEL_API_URL` le habla a PRODUCCIÓN. Que
  // se vea: lo que se capture en esta sesión llega a los datos reales.
  console.warn(
    "[API] PRODUCCIÓN: este build de desarrollo arrancó sin SENTINEL_API_URL " +
      "y sus peticiones van al servidor real.",
  );
}
