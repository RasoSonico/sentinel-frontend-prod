import AsyncStorage from "@react-native-async-storage/async-storage";
import { telemetry } from "../telemetry";
import axios, {
  AxiosError,
  AxiosInstance,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import {
  getTokenResponse,
  forceLogout,
  forceRefreshToken,
  type RefreshResult,
} from "../../utils/auth";
import { TokenResponse } from "expo-auth-session";

interface RetryableAxiosRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}
import { API_CONFIG, isDevelopment } from "./config";
import { razonDelServidor } from "./razonDelServidor";
import { autorizacionPara, esSinSesion } from "./sinSesion";

// Interceptor to add token to requests - prioritizes SecureStore over AsyncStorage
const addTokenToRequestsInterceptor = (client: AxiosInstance) =>
  client.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
      if (isDevelopment) {
        console.log(`Making request to: ${config.baseURL}${config.url}`);
      }

      let token: string | null = null;

      try {
        // Priority 1: Try to get token from SecureStore (Azure AD)
        const tokenResponse = await getTokenResponse();
        if (tokenResponse?.accessToken) {
          token = tokenResponse.accessToken;
          console.log("Using token from SecureStore (Azure AD)");
          if (isDevelopment) console.log("[DEV]: Bearer token:", token);
        }
      } catch (error: unknown) {
        console.log("No token found in SecureStore, trying AsyncStorage...");
      }

      // Priority 2: Fallback to AsyncStorage (legacy auth)
      if (!token) {
        try {
          token = await AsyncStorage.getItem("token");
          if (token) {
            console.log("Using token from AsyncStorage (legacy)");
          }
        } catch (error: unknown) {
          console.error("Error getting token from AsyncStorage:", error);
        }
      }

      // Sin token no hay petición: `autorizacionPara` lanza `SinSesionError`
      // y axios no llega a abrir la conexión (ver `sinSesion.ts`).
      config.headers.Authorization = autorizacionPara(token, config.url);

      return config;
    },
    (error: unknown) => {
      console.error("Request interceptor error:", error);
      return Promise.reject(error);
    },
  );

// Interceptor to handle responses
const responseHandlerInterceptor = (client: AxiosInstance) =>
  client.interceptors.response.use(
    (response: AxiosResponse) => {
      if (isDevelopment) {
        console.log(`Successful response from: ${response.config.url}`);
      }
      return response;
    },
    async (error: AxiosError) => {
      // La petición no salió porque no hay sesión: no hay 401 que atender,
      // ni refresco que intentar, ni sesión que cerrar otra vez.
      if (esSinSesion(error)) return Promise.reject(error);

      if (error.response) {
        console.error("Response error:", {
          status: error.response.status,
          data: error.response.data,
          url: error.config?.url,
        });

        // Handle 401 Unauthorized - attempt silent refresh then retry
        if (error.response.status === 401) {
          const originalRequest = error.config as RetryableAxiosRequestConfig;
          if (originalRequest && !originalRequest._retry) {
            originalRequest._retry = true;
            console.log(
              "[Auth] 401 received - attempting silent token refresh",
            );
            const refreshResult: RefreshResult = await forceRefreshToken();
            if (
              refreshResult !== null &&
              refreshResult !== "network_error" &&
              (refreshResult as TokenResponse).accessToken
            ) {
              console.log(
                "[Auth] Refresh succeeded - retrying original request",
              );
              originalRequest.headers.Authorization = `Bearer ${(refreshResult as TokenResponse).accessToken}`;
              return client.request(originalRequest);
            } else if (refreshResult === "network_error") {
              // Transient network failure — preserve the session, just fail this request
              console.log(
                "[Auth] Token refresh failed due to network error - session preserved, request rejected",
              );
              return Promise.reject(error);
            } else {
              // null = Azure confirmed the tokens are invalid → safe to log out
              console.log("[Auth] Confirmed auth failure - forcing logout");
              telemetry.trackEvent("auth_session_expired", {
                endpoint: error.config?.url ?? "unknown",
                had_queued_advances: false,
              });
              await forceLogout();
            }
          } else {
            // The retried request also got 401 — token is genuinely invalid
            console.log("[Auth] Retried request also got 401 - forcing logout");
            telemetry.trackEvent("auth_session_expired", {
              endpoint: error.config?.url ?? "unknown",
              had_queued_advances: false,
            });
            await forceLogout();
          }
        }
      } else if (error.request) {
        console.error("Network error - No response:", {
          request: error.request._url || error.config?.url,
        });
      } else {
        console.error("Request configuration error:", error.message);
      }

      return Promise.reject(error);
    },
  );

/**
 * Plazo de TODA petición a la API.
 *
 * **Axios sin `timeout` usa 0, que significa "espera para siempre".** En una
 * red de obra con señal débil un socket se queda colgado hasta que el sistema
 * operativo lo corta, y eso en Android puede ser minutos: es lo que dejaba el
 * hub de maquinaria con el spinner eterno y lo que tenía a la cola creyendo
 * que estaba trabajando cuando no pasaba nada.
 *
 * Veinte segundos son holgados para cualquier respuesta JSON de este backend
 * incluso con señal mala, y cortos frente a lo que un usuario está dispuesto a
 * mirar sin saber si la app está viva. Lo que se corta no se pierde: vuelve a
 * la cola y se reintenta.
 */
export const PLAZO_API_MS = 20_000;

const createClientWithInterceptors = (baseUrl: string) => {
  const client = axios.create({
    baseURL: baseUrl,
    timeout: PLAZO_API_MS,
  });

  addTokenToRequestsInterceptor(client);
  responseHandlerInterceptor(client);

  return client;
};

const apiClient = createClientWithInterceptors(API_CONFIG.baseURL);

// Create a custom API error class
export class ApiError extends Error {
  status?: number;
  originalError: unknown;

  /**
   * El motivo que dio el servidor, ya en palabras presentables.
   *
   * Va aparte de `message` a propósito: `message` siempre trae algo —si no
   * hubo motivo, la cadena por omisión de quien llamó—, y desde fuera no se
   * puede distinguir una de otra. Quien necesite decirle al usuario "el
   * servidor no dijo por qué" tiene que poder saberlo, y `razon === undefined`
   * es ese dato.
   */
  razon?: string;

  constructor(
    message: string,
    originalError: unknown,
    status?: number,
    razon?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.originalError = originalError;
    this.status = status;
    this.razon = razon;
  }
}

export const handleGlobalApiError = (
  error: unknown,
  defaultMessage: string,
): never => {
  // Completo y sin filtrar: es lo único que queda para nosotros cuando la
  // frase que ve el usuario ya salió recortada y sin nombres de campo.
  // Sin sesión no es un error que investigar: es el cierre de sesión
  // alcanzando a las pantallas que seguían montadas.
  if (!esSinSesion(error)) console.error(defaultMessage, error);

  let statusCode: number | undefined;
  let razon: string | undefined;

  if (error instanceof AxiosError) {
    statusCode = error.response?.status;

    /**
     * **El cuerpo entero, no la llave `message`.**
     *
     * Esto buscaba `data.message`, que DRF no escribe nunca: contesta
     * `{"detail": …}` o `{"campo": ["…"]}`. La extracción nunca encontraba
     * nada, así que todos los rechazos del servidor —cada uno con su motivo
     * redactado— llegaban al usuario como la misma frase genérica.
     */
    razon = razonDelServidor(error.response?.data);
  }

  throw new ApiError(razon ?? defaultMessage, error, statusCode, razon);
};

const makeApiRequest = async <T>(
  client: AxiosInstance,
  method: "get" | "post" | "put" | "patch" | "delete",
  url: string,
  data?: unknown,
  options?: {
    headers?: Record<string, any>;
    excludeAuth?: boolean;
  },
): Promise<T> => {
  if (isDevelopment) {
    console.log(`🔧 [API] Making ${method.toUpperCase()} request to: ${url}`);
    if (data) {
      console.log(`🔧 [API] With data:`, data);
    }
  }

  let response: AxiosResponse<T>;

  // Prepare config object for requests that need it
  const config: any = {
    headers: {
      ...(options?.headers || {}),
    },
  };

  // Handle auth exclusion
  if (options?.excludeAuth) {
    config.headers.Authorization = undefined;
  }

  // Handle different HTTP methods correctly
  switch (method) {
    case "get":
    case "delete":
      // GET and DELETE methods: url first, config second
      response = await client[method]<T>(url, config);
      break;
    case "post":
    case "put":
    case "patch":
      // POST, PUT, PATCH methods: url first, data second, config third
      response = await client[method]<T>(url, data, config);
      break;
    default:
      throw new Error(`Unsupported HTTP method: ${method}`);
  }

  return response.data;
};

export const apiRequest = async <T>(
  method: "get" | "post" | "put" | "patch" | "delete",
  url: string,
  errorMessage?: string,
  data?: unknown,
  options?: {
    headers?: Record<string, any>;
    raw?: boolean; // If true, returns the raw Axios response
  },
): Promise<T> => {
  try {
    return await makeApiRequest(apiClient, method, url, data, options);
  } catch (error: unknown) {
    const defaultErrorMsg = `Failed to ${method} data`;
    const errorMsg = errorMessage || defaultErrorMsg;

    handleGlobalApiError(error, errorMsg);

    // TypeScript needs this line to satisfy the return type,
    // but it will never be reached because handleGlobalApiError throws
    throw error;
  }
};

export const apiRequestWithBaseUrl = async <T>(
  method: "get" | "post" | "put" | "patch" | "delete",
  baseUrl: string,
  data?: unknown,
  options?: {
    headers?: Record<string, any>;
  },
): Promise<T> => {
  const customClient = createClientWithInterceptors(baseUrl);
  return makeApiRequest(customClient, method, "", data, options);
};

export default apiClient;
