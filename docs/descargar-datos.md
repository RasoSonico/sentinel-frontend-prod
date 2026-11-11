# Descargar datos (Perfil)

**Fecha:** 2026-11-02 · **Reescrito:** 2026-11-10 (ADR-010) · **Backend:** `/api/tablas/descargas/` (repo backend, app `tablas`, ADR-008)

## Lo que ve y hace el usuario

1. En **Perfil**, el contratista ve la fila **"Descargar datos"**, debajo de "Mi firma". Los demás roles no la ven.
2. Al tocarla se abre una pantalla completa con:
   - **Obra**: la obra activa, solo lectura.
   - **Periodo**: el selector de fechas de la app, abierto en **"Últimos 7 días"**. Acepta los atajos o un rango libre.
   - **Qué incluir**: "Actividades de reportes" y "Maquinaria", marcadas; **"Reporte Fotográfico"**, sin marcar.
   - Un aviso con lo que se va a pedir: *"Vas a descargar 105 fotos (~2.0 MB). Esto puede tardar algunos segundos."* Es una llamada a `GET /estimacion/` que se repite al cambiar el periodo o cualquier casilla. El tamaño solo cambia con el periodo o las fotos: al tocar Actividades o Maquinaria el texto se queda como estaba mientras llega la respuesta, porque esa respuesta solo puede cambiar el aviso de "ya existe".
   - Botón **"Descargar"** y, debajo, **"Descargas recientes"**.
3. Al tocar "Descargar", la pantalla espera hasta 10 s:
   - **Si el archivo queda listo**, se baja y se abre la **hoja de compartir del sistema**, igual que antes.
   - **Si no**, dice *"Te aviso en Perfil cuando esté listo"* y el usuario puede salirse. Cuando termina, la pestaña Perfil y la fila "Descargar datos" muestran un **punto verde**. El renglón de la lista dice "Listo"; al tocarlo, se baja y se comparte, y el punto se apaga.
4. Si el usuario sigue en la pantalla cuando termina, el renglón cambia a "Listo" y **la hoja de compartir no se abre sola**.

**Antes de pedir, la pantalla ya sabe si existe el mismo archivo:**

| Lo que hay | Qué dice | Botones |
|---|---|---|
| Uno igual, sin cambios | "Nada ha cambiado desde tu última descarga." | Bajar el mismo |
| Uno igual, con cambios | "Ahora hay 4 fotos más · Cambió la hoja de Maquinaria desde que lo generaste hace 6 horas." | Bajar el que hay · Generar de nuevo |
| Uno igual, generándose | "Ya lo estás generando." | Descargar (espera ese, no crea otro) |

**Los renglones de "Descargas recientes"** (las 20 más recientes del usuario en la obra):

| Estado | Qué hace el usuario |
|---|---|
| Preparando | Nada. Arriba de 90 s dice el tiempo en minutos; nunca el lugar en la fila |
| Listo | Toca: baja y comparte |
| Bajado | Toca: comparte otra vez. Si el archivo sigue en el teléfono, sin bajarlo de nuevo y sin señal |
| Requiere atención, con "Reintentar" | El servidor se rindió y reintentar puede servir. **Enciende el punto rojo** |
| Requiere atención, sin botón | El servidor dijo que no; solo la explicación. No enciende el punto |
| Venció — genérala de nuevo | Pasaron 7 días. "Generar de nuevo" pide el mismo periodo y hojas |

**El botón se apaga, con la razón encima, cuando:**
- **No hay señal**: "Necesitas conexión para descargar." No se encola: el archivo se puede pedir después.
- Con el Reporte Fotográfico y más de 31 días: "Con el Reporte Fotográfico, el periodo no puede pasar de 31 días." **El rango no se recorta.**
- Solo el Reporte Fotográfico marcado y sin fotos en el periodo: "No hay fotos en ese periodo."
- No hay obra asignada, falta el periodo, el periodo pasa de un año, o no hay ninguna tabla marcada.

## Qué trae el Excel

Un archivo `Datos_{obra}_{desde}_al_{hasta}.xlsx`, **sin formato**: encabezados en la primera fila y datos debajo, con fechas como fechas y cifras como números, listo para filtrar, sumar o pegar en otro formato. Trae **toda la obra**, no solo lo que capturó el usuario.

| Hoja | Una fila por… | Columnas |
|---|---|---|
| Información | dato de la descarga | Obra, Desde, Hasta, Tablas incluidas, Solicitado por, Generado el, Nota |
| Actividades | actividad escrita en un reporte diario | ID, Fecha, Folio, Área, Actividad, Contratistas, Registró, Observaciones |
| Maquinaria por turno | turno de horómetro (o día sin turno) | ID, Fecha, Máquina, Marca, Modelo, Propiedad, Estado, Motivo, Horómetro inicial, Horómetro final, Total horas, Registró inicial, Registró final, Observaciones |
| Actividades de maquinaria | actividad de una máquina | ID, Fecha, Máquina, Marca, Modelo, Actividad, Clave WBS, Unidad, Horas estimadas, Registró |
| Reporte Fotográfico | foto de un reporte diario | Tres por fila; debajo de cada una, fecha, autor, `Reporte No: {folio}` y su pie |

**El diccionario de datos completo** —qué significa cada columna, de dónde sale, cuándo viene vacía y qué valores puede tener— está en el repo backend: `docs/tablas.md`. Es la referencia; esta tabla solo resume.

Lo que más se pregunta:
- **ID** es un contador de la hoja (1, 2, 3…), no un dato del sistema.
- **Sumar "Total horas"** en "Maquinaria por turno" da las horas del día sin duplicar nada: un día con dos turnos son dos filas.
- Un **turno nocturno** lleva la fecha del día en que empezó.
- **Estado "Sin reportar"**: se leyó el horómetro pero nadie dijo si la máquina trabajó.
- **Contratistas** no incluye a la supervisión.
- Las dos hojas de maquinaria se cruzan por **Fecha + Máquina + Marca + Modelo**.
- Una foto dice **de qué reporte es, no de qué actividad**: el modelo no la liga a una actividad (ADR-008 B7).

## Capa técnica

| Archivo | Qué hace |
|---|---|
| `src/modules/profiles/PerfilScreen.tsx` | La fila con su distintivo. Al enfocar Perfil, refresca la lista |
| `src/navigation/AppNavigator.tsx` | Monta `SondeoDescargas` y el ícono de Perfil con distintivo, solo para el contratista |
| `src/modules/descargas/PantallaDescargarDatos.tsx` | Periodo, casillas, estimación, ventana de 10 s, aviso de reuso, lista |
| `src/modules/descargas/RenglonDescarga.tsx` | Un renglón de la lista: los seis estados |
| `src/modules/descargas/PuntoDescargas.tsx` | El distintivo: verde o rojo con `alert-circle`, sin número |
| `src/modules/descargas/SondeoDescargas.tsx` | El sondeo sin interfaz y el ícono de la pestaña |
| `src/hooks/descargas/useDescargas.ts` | La lista (`descargas.v1`), compartida; el sondeo que crece y se detiene |
| `src/modules/descargas/descargasApi.ts` | Los endpoints: estimar, pedir, listar, consultar, reintentar, marcar descargada |
| `src/modules/descargas/archivoDescarga.ts` | La bajada: directo a disco, reanudable, verificada contra `bytes` |
| `src/modules/descargas/carpetaDescargas.ts` | Dónde viven los archivos; lo borra `cacheOwner` al cambiar de identidad |
| `src/modules/descargas/estadoDescarga.ts` | Lógica pura: estados, distintivo, intervalos, textos. Probado en `estadoDescarga.test.mjs` |
| `src/modules/descargas/periodo.ts` | Del selector a días de calendario; topes de 366 y 31 días. Probado en `periodo.test.mjs` |

**El sondeo.** Una sola instancia de `useDescargas` sondea. Pregunta cada 3 s, luego cada 10 s pasados 30 s y cada 30 s pasados 2 min, contados desde que el teléfono vio el trabajo. Corre solo mientras algo está en PENDIENTE o EN_PROCESO y la app está en primer plano. También pregunta al volver a primer plano, al entrar a Perfil y al abrir la pantalla.

**La bajada.** `createDownloadResumable` escribe directo a `cache/descargas/{id}/parcial`, sin pasar por la memoria de JavaScript. Antes de bajar se pide `GET /{id}/` por una liga recién firmada.
- **Android** continúa desde el tamaño del parcial con `Range`, aunque la app se haya cerrado y aunque la liga sea otra.
- **iOS** no puede continuar con una liga nueva: descarta el parcial y baja completo.

Al terminar se compara el tamaño contra `bytes`:
- Corto → se conserva para continuar.
- Largo → se borra.
- Exacto → se renombra a `Datos_….xlsx`, se llama a `/descargada/` y se comparte.

La carpeta por id evita que dos versiones del mismo periodo se pisen.

**Por qué existe `periodo.ts`.** `DateRangeFilter` se hizo para filtrar instantes: entrega el rango como el primer y el último segundo de los días elegidos, en UTC. La descarga pide **días de calendario**. Si se cortara la cadena ISO en la "T", el último día de octubre en el centro del país saldría como el 1 de noviembre, porque esa hora en UTC ya es el día siguiente. Por eso se lee el instante en la hora del teléfono y se toma su fecha local.

**Errores.** El servidor responde 400 (periodo, tablas o fuentes inválidos), 404 (obra ajena) y 409 (reintentar algo que no se puede) con `{"detail": "..."}`; ese texto es el que ve el usuario. Un APK anterior que llame a `GET /api/tablas/excel/` recibe 410 con "Actualiza la aplicación para descargar datos."

**Telemetría.** `trackScreen("DescargarDatos")` al abrir. Eventos `descarga_pedida`, `descarga_resuelta_en_ventana`, `descarga_recogida` y `descarga_reuso_aceptado`: dimensiones y consultas en `docs/telemetry.md`.

## Limitaciones conocidas

- Sin señal no se puede pedir; un archivo "Bajado" sí se comparte otra vez sin señal si sigue en el teléfono.
- La reanudación no está probada en obra: cortar señal de verdad a media bajada es prueba de dispositivo (ADR-010 deuda 4).
- Sin push: el punto se enciende solo con la app abierta o al volver a ella.
- La lista no se pagina: muestra las 20 más recientes.
- Dos máquinas idénticas (mismo tipo, marca y modelo) no se distinguen al cruzar las hojas de maquinaria.
