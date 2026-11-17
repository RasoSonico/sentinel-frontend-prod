# Sentinel — Entorno de pruebas (app)

Cómo hacer que la app le hable a un backend en tu máquina en vez de al
servidor real, y qué build apunta a dónde.

Cómo levantar ese backend, su base y sus pruebas está en el repositorio
`sentinel-backend`: `docs/Sentinel - Entorno de pruebas.md`.

## Cada vez que vayas a desarrollar o probar

Con el backend local ya corriendo en el puerto 8000:

**1. Emulador** — ábrelo (`Medium_Phone_API_35_2`) y crea el puente:

```powershell
C:\AndroidSdk\platform-tools\adb.exe reverse tcp:8000 tcp:8000
```

El puente se pierde cada vez que el emulador o adb se reinician. Hay que
repetirlo.

**2. Metro** — en `sentinel`:

```powershell
$env:SENTINEL_API_URL = "http://localhost:8000"; bunx expo start
```

**3. Comprueba a dónde apunta.** En la consola de Expo debe aparecer:

```
[API] AMBIENTE DE PRUEBAS: las peticiones van a http://localhost:8000
```

Si aparece `[API] PRODUCCIÓN`, **detente**: faltó la variable y lo que
captures llega al servidor real.

La variable vive solo en la terminal donde se escribió. Terminal nueva,
variable otra vez.

## APKs: cuál apunta a dónde

La regla está en `src/services/api/direccionBase.ts`: **solo un build de
desarrollo puede apuntar fuera de producción.**

| Quiero | Comando | Apunta a |
|---|---|---|
| APK para los usuarios | `npx eas-cli build --profile preview --platform android` | Producción, siempre |
| Paquete para tiendas | `npx eas-cli build --profile production --platform android` | Producción, siempre |
| Probar contra mi máquina | Build de desarrollo + Metro con `SENTINEL_API_URL` | Backend local |

- Un APK de `preview` o `production` ignora `SENTINEL_API_URL` aunque esté
  puesta en la máquina que lo compila.
- No existe un APK "de pruebas" para repartir: el servidor de pruebas vive
  solo en tu máquina. Un teléfono físico lo alcanza únicamente conectado por
  USB, con el mismo `adb reverse` y un build de desarrollo.

## Cuándo recompilar la app de desarrollo

Solo al cambiar dependencias nativas o `app.config.ts`:

```powershell
$env:SENTINEL_API_URL = "http://localhost:8000"; bunx expo run:android
```

`android/local.properties` debe decir `sdk.dir=C:/AndroidSdk`. Es un enlace
al SDK real: la ruta original tiene un espacio y rompe la compilación nativa.

## Pruebas de lógica

```powershell
npm run test:logica
```

## Problemas conocidos

| Síntoma | Causa | Arreglo |
|---|---|---|
| "Network error - No response" en todas las llamadas; listas vacías | Se perdió el puente | Repetir `adb reverse` y recargar la app (`r`) |
| `[API] PRODUCCIÓN` en la consola | Metro arrancó sin `SENTINEL_API_URL` | Detener Metro y arrancarlo con la variable |
| `baseURL.replace is not a function` | Versión anterior a `direccionBase` | Actualizar la rama |
| Miniaturas vacías o fotos "ilegibles" en una descarga | Los archivos de fotos anteriores a la copia viven en los contenedores reales | Normal en pruebas |
| "No development build" al abrir | La app de desarrollo no está instalada en el emulador | `bunx expo run:android` |
