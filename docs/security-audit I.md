# Security audit I — frontend: bitácora de hallazgos y correcciones

Periodo: 12 al 16 de noviembre de 2026. Rama `fix/seguridad`.

Los hallazgos de la auditoría y sus correcciones en el servidor están en el
repositorio `sentinel-backend`: `docs/security-audit I.md`.

**La app todavía no tiene auditoría propia.** Lo que se documenta aquí son
los cambios que hubo que hacer en la app para que el cierre del backend no
sacara al usuario ni le detuviera trabajo en cola.

## Ejes que mandaron sobre cada decisión

1. No afectar producción.
2. No hacerle perder confianza al usuario en la app.
3. No interrumpir su uso: la sesión nunca se cierra sola, la app aguanta al
   menos 8 horas sin señal, y "Descargar datos" no se interrumpe.
4. El APK se actualiza a mano: los usuarios siguen con el instalado hasta
   que decidan cambiarlo.

## Estado al 16-nov-2026

| Cosa | Estado |
|---|---|
| Correcciones de sesión | En commit, sin APK nuevo |
| Dirección de pruebas (`direccionBase`) | Hecha y probada, falta commit |
| Auditoría del frontend | Pendiente de correr |
| APK con todos los parches | Pendiente |

Verificación al cierre: 176 pruebas de lógica OK (`npm run test:logica`), y
flujos completos de avances, reportes y maquinaria probados en el emulador
contra el backend local.

## Correcciones

| Problema | Corrección | Commit |
|---|---|---|
| Un 401 detenía para siempre un elemento de la cola offline. Con el backend ya exigiendo sesión, un token vencido habría dejado avances, fotos o reportes atorados | `src/services/api/rechazoPermanente.ts`: solo un 4xx distinto de 401/408/429 detiene; 401 y "sin respuesta" vuelven a la cola. Lo usan los 4 workers de sincronización y Descargar datos | `b2316ab` |
| El código de inicio de sesión se canjeaba dos veces (AADSTS54005) | `useAzureAuth.ts`: se canjea solo en `login()` | `b2316ab` |
| Cerrar sesión y volver a entrar: "object that has been invalidated" | `useAdvancesByCatalog.ts`: los avances de la franja Hoy son copias planas (`toJSON()`), no objetos vivos de Realm | `f80a8e9` |
| Sin token, la app mandaba la petición sin identificarse | `src/services/api/sinSesion.ts`: sin token no hay petición (`SinSesionError`), y esa petición detenida no se confunde con un rechazo del servidor | `b4ffb16` |
| No había manera de probar contra un backend local | `SENTINEL_API_URL`, solo obedecida con `__DEV__` | `b2316ab` |
| Sin esa variable, Expo entregaba `{}` como dirección y toda petición fallaba (`baseURL.replace is not a function`) | `src/services/api/direccionBase.ts`: la dirección de pruebas solo vale si es un texto; aviso en consola cuando un build de desarrollo va a producción | Falta commit |

## Defecto conocido, sin corregir

El sheet de captura de avance puede reabrirse tras enviar, con el formulario
intacto, y permitir un segundo envío: avance duplicado sin fotos y contador
de fotos inflado. Es anterior a este trabajo.

- Dónde: `src/modules/avance/components/CapturaRapidaSheet.tsx`.
- Causa (por lectura de código, sin confirmar en emulador): `@gorhom/bottom-sheet`
  reabre el sheet si la altura de la pantalla cambia mientras se cierra
  (teclado y barra de pestañas), y la app sigue creyendo que está cerrado.
- Corrección propuesta: que un sheet cerrado no pueda enviar y que cada
  apertura envíe una sola vez (función pura con prueba); bajar el teclado
  antes de cerrar y usar `forceClose()`.

## Lineamientos para nuevos desarrollos

1. **Ninguna petición sale sin token.** Toda llamada a la API pasa por
   `apiClient`; no se usa `fetch` ni un axios aparte.
2. **Un 401 o una petición sin respuesta nunca detiene un elemento de la
   cola.** La regla está en `esRechazoPermanente`; no se duplica ni se
   reescribe en cada worker.
3. **Solo un build de desarrollo puede apuntar fuera de producción.** No se
   agregan otras maneras de cambiar la dirección del servidor.
4. **Nada de tokens en logs** de un build de reparto.
5. **La app no decide permisos.** Ocultar un botón no protege nada: lo que
   un usuario no debe poder hacer lo rechaza el servidor.
6. **Objetos de Realm en `useMemo` o estado:** copia plana con `toJSON()`.
7. **Una regla que aparece en más de un lugar** va en una función pura en su
   propio archivo, con su `*.test.mjs`.
8. **Todo cambio se prueba en el emulador contra el entorno de pruebas**
   antes del commit (`docs/Sentinel - Entorno de pruebas.md`).

## Lo que falta

1. Commit de `direccionBase`.
2. Auditoría del frontend con la skill `security-audit`, y corregir lo que
   reporte.
3. Corregir el sheet de captura que se reabre.
4. APK con todos los parches y una pasada final en teléfono físico.
5. Revisar en Entra que el registro de la app sea de tipo móvil/escritorio
   (duración del refresh token).
