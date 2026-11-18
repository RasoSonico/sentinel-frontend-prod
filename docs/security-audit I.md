# Security audit I — frontend: bitácora de hallazgos y correcciones

Periodo: 12 al 17 de noviembre de 2026. Rama `fix/seguridad`.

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

## Estado al 17-nov-2026

| Cosa | Estado |
|---|---|
| Correcciones de sesión y `direccionBase` | En commit, sin APK nuevo |
| Hojas de captura que se quedaban a la vista | Hecha y probada en emulador |
| Auditoría del frontend | Pendiente de correr |
| APK con todos los parches | Pendiente |

Verificación al cierre: 180 pruebas de lógica OK (`npm run test:logica`), y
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
| Sin esa variable, Expo entregaba `{}` como dirección y toda petición fallaba (`baseURL.replace is not a function`) | `src/services/api/direccionBase.ts`: la dirección de pruebas solo vale si es un texto; aviso en consola cuando un build de desarrollo va a producción | `0addd4c` |

## Hojas de captura que se quedaban a la vista tras enviar

No era un hallazgo de seguridad, pero rompía la confianza: es anterior a este
trabajo y está en el APK instalado.

- **Qué veía el usuario:** tras enviar un avance o una actividad de
  maquinaria, la hoja seguía (o volvía a quedar) a la vista con lo recién
  capturado. Parecía que no se había guardado; un segundo envío duplicaba el
  registro.
- **Causa, reproducida en emulador** (captura rápida de avance, enviando con
  el teclado arriba): con `adjustResize` Android encoge la pantalla y
  `@gorhom/bottom-sheet` calcula la posición "cerrada" sobre esa pantalla
  chica. Al bajar el teclado la pantalla recupera su altura y la hoja se
  queda a media pantalla, aunque la app la da por cerrada. En maquinaria no
  se reprodujo en emulador (cinco variantes); se reportó en teléfono físico.
- **Corrección:** `src/hooks/ui/useHojaControlada.ts`, usado por
  `CapturaRapidaSheet` y `JornadaSheet`:
  1. Si el teclado está arriba, se baja y la hoja se cierra cuando terminó de
     bajar (respaldo a 600 ms).
  2. `forceClose()` en vez de `close()`: ignora los recálculos de la librería
     a media animación.
  3. Autocorrección: si la hoja aparece abierta o el teclado baja con la hoja
     cerrada, se vuelve a cerrar.
  4. Candado "una apertura, un envío" (`envioPorApertura.ts`, con prueba).
     Si el guardado local falla, se suelta para poder reintentar.
- **Verificado en emulador:** la secuencia que lo reproducía ya cierra la
  hoja; tres toques seguidos en "Registrar" dejan un solo avance y una sola
  actividad; la hoja sigue cerrada al cambiar de pestaña y volver.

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
9. **Toda hoja con captura y botón de envío usa `useHojaControlada`**: se
   abre y se cierra con su `ref`, pasa su `onChange` a la hoja y envía solo
   si `tomarEnvio()` lo permite.

## Lo que falta

1. Auditoría del frontend con la skill `security-audit`, y corregir lo que
   reporte.
2. APK con todos los parches y una pasada final en teléfono físico.
3. Revisar en Entra que el registro de la app sea de tipo móvil/escritorio
   (duración del refresh token).
