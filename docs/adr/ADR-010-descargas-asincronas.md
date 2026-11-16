# ADR-010: Descargas asíncronas y Reporte Fotográfico

**Fecha:** 2026-11-09
**Estado:** Aprobado. **Implementado el 2026-11-10**, sin probar en dispositivo (ver §Enmiendas de implementación).
**Repositorio:** sentinel-frontend-prod. La contraparte de servidor es el **ADR-008 del repo backend** (`docs/ADR/ADR-008-descargas-asincronas.md`): la cola, el worker, la huella, la hoja de fotos y la entrega desde Blob. Aquí se citan sus decisiones como **B1–B11**.
**Enmienda a:** ADR-006 (el módulo de reporte de actividades gana un segundo consumidor de sus fotos). Ver §Enmiendas a ADR-006.
**Plan de implementación:** `sentinel-backend/docs/reporte-fotografico-plan.md`.

**Alcance.** Lo que ve y toca el usuario en "Descargar datos": la ventana de espera, la lista de descargas, el distintivo en Perfil, el sondeo que lo enciende, la bajada reanudable y el retiro del transporte actual.

---

## Contexto

"Descargar datos" (`PantallaDescargarDatos`, modal desde Perfil) entrega hoy un Excel en el acto. Al diseñar la inclusión de las fotos aparecieron cuatro hallazgos del lado del cliente:

| # | Hallazgo | Tipo |
|---|---|---|
| **H1** | **El transporte revienta en gama baja.** `descargaDatosService.ts` trae los bytes a memoria y arma una cadena **carácter por carácter** antes de escribirla. Con kilobytes da igual; con 15 MB en un Motorola G55 ese ciclo corre quince millones de veces y triplica la memoria antes de tocar el disco | Bug de escala |
| **H2** | **Una descarga cortada se pierde entera.** No hay reanudación: si la señal falla al 80 %, se vuelve a pedir y el servidor regenera desde cero | Fricción |
| **H3** | **La pantalla promete inmediatez que no va a poder cumplir.** Un libro con fotos no cabe en una petición (B1) | Flujo |
| **H4** | **Sin push, nada enciende un aviso.** El usuario tendría que adivinar cuándo volver | Infraestructura |

**Datos de producto (6 al 9-nov-2026):**

- **El no negociable:** el archivo aterriza en el teléfono y se comparte con la hoja del sistema. Todo lo demás es medio para eso.
- **Abrirlo en el teléfono no es requisito.** Se manda por WhatsApp o correo y se abre en una computadora.
- **El parque es gama baja**, entre un Motorola G55 y un G75. Se diseña para el peor caso.
- **El usuario pide una vez y vuelve a corroborar.** Acabando la jornada todavía tiene correos y minutas: lo último que necesita es quedarse esperando en la app o hacerse cargo de dar "Reintentar".
- **Hoy nadie usa "Descargar datos"**, y Sergio está en contacto con los dos usuarios.
- **Push queda fuera.** Es otro proyecto por la infraestructura que exige.

**Restricciones:**

- Se reutiliza la pantalla que existe: mismo modal, mismos `Checkbox`, mismo selector de periodo.
- Se reutiliza el patrón de distintivo de `QueueHeaderButton.tsx`, que es el que está vivo. **`PendingSyncBadge.tsx` no se usa en ningún lado**, aunque el nombre sugiera lo contrario.
- Se reutilizan los atajos del selector que ya existen (`dateUtils`): Hoy, Ayer, Últimos 7 días, Últimos 30 días, Este mes, Mes pasado.
- `expo-file-system` 18.1.11 sobre Expo 53.0.23 **ya trae `createDownloadResumable`**: la reanudación no exige cambiar de librería.

---

## Vocabulario

- **Trabajo**: una solicitud de descarga. Vive en el servidor, no en Realm.
- **La ventana**: los ~10 s que la app espera antes de soltar la pantalla (B1).
- **El distintivo**: el punto o ícono en Perfil que avisa que hay algo que recoger.
- **Hoja de compartir**: `Sharing.shareAsync`, el final del flujo desde que existe la función.

---

## Decisiones

### D1. La pantalla espera, y el reloj decide el final

**Decisión:** Al tocar "Descargar", la app crea el trabajo y espera `DESCARGAS_SEGUNDOS_ESPERA_CLIENTE` (10 s) consultando el estado. Si queda `LISTA` dentro de la ventana, baja y abre la hoja de compartir **en el acto, idéntico a hoy**. Si no, la pantalla dice *"Te aviso en Perfil cuando esté listo"* y el usuario puede salirse.

**Justificación:**
- Resuelve H3 sin castigar el caso rápido. El de solo datos, que hoy tarda segundos, sigue terminando en la hoja de compartir sin que el usuario sepa que hubo una cola.
- **No se decide por lo que se marcó sino por lo que tardó** (B1): tres fotos de un domingo son instantáneas y mandarlas a Descargas sería absurdo; un mes de maquinaria no lo es y prometerlo sería mentir.
- Un solo camino en el código del cliente: un servicio, un manejo de error, una pantalla.

**El ritmo dentro de la ventana es ~1 consulta por segundo durante los 10 s**, y es distinto del intervalo creciente de D2: aquí el usuario está mirando la pantalla y cada segundo cuenta; allá está en otra cosa.

**Mientras espera, la pantalla NO muestra el lugar en la fila.** Si el estimado pasa de 90 segundos muestra **"Tiempo estimado de generación: {n} minutos"**. Esto no es una compra de boletos: el usuario está pidiendo un informe y un número de lugar no se puede traducir a lo único que le interesa, que es cuánto falta. La fila existe en el servidor y la usa para calcular —el estimado suma el trabajo que va adelante— pero llega a la pantalla ya convertida a tiempo.

**Si el archivo queda listo DESPUÉS de los 10 s y el usuario sigue en la pantalla, la hoja de compartir NO se abre sola.** El renglón cambia a "Listo" y él lo toca. Ya le dijimos "te aviso en Perfil": una hoja del sistema que aparece de golpe —quizá mientras está escribiendo en otro campo— sorprende, y una acción que el usuario no inició es una que no puede anticipar. El cambio de estado es visible y basta.

**Alternativa rechazada:** *mantener el camino instantáneo para solo datos.* Obliga a elegir el comportamiento por lo marcado, que se equivoca en las dos direcciones, y duplica transporte, errores y pruebas.

---

### D2. Sin push, el sondeo es lo que enciende el distintivo

**Decisión:** La app consulta `GET /api/tablas/descargas/` en tres momentos:

1. **Al volver a primer plano** (`AppState` → `active`).
2. **Al entrar a Perfil.**
3. **Cada pocos segundos mientras haya algo pendiente y la app esté abierta.**

**El sondeo se monta en el navegador de pestañas, no en Perfil.** El punto vive en el `tabBarIcon`, así que tiene que encenderse estando el usuario en cualquier pantalla. Montarlo en Perfil solo funcionaría si el usuario ya estuviera ahí, que es justo lo que el punto existe para provocar.

**Solo corre para el rol contratista.** "Descargar datos" ya está limitado a ese rol en `PerfilScreen`; sondear para quien no puede descargar es tráfico y batería por nada.

**Dos condiciones de gama baja, y no son opcionales:**

- **El sondeo se detiene cuando no queda nada pendiente.** Un sondeo que sigue corriendo sin nada que esperar es batería que alguien paga, en teléfonos que ya van justos.
- **El intervalo crece mientras espera** —arranca corto y se alarga— porque la probabilidad de que esté listo no es uniforme: los primeros segundos valen más que el minuto ocho.

**Justificación:** H4. Sin push no hay nada que empuje, así que el cliente tiene que preguntar. Los tres momentos cubren el comportamiento real: el usuario sale de la app, vuelve, y entra a ver si ya está.

**Alternativa rechazada:** *sondeo de intervalo fijo mientras la app viva.* Es lo más simple de escribir y lo más caro de usar.

---

### D3. El distintivo: un punto que convoca y un estado que informa

**El patrón vivo es `QueueHeaderButton`, no `PendingSyncBadge`.** Este último **no se usa en ningún lado**: es código muerto. El que está en producción —en `AdvanceListScreen` y `SabanaScreen`— es un ícono con un círculo chico encima, rojo `#e74c3c` cuando hay fallas y naranja `#f39c12` cuando hay pendientes. **No tiene verde**, así que el verde es un color nuevo que este ADR introduce.

**Decisión:** Tres lugares, con papeles distintos:

| Dónde | Qué muestra |
|---|---|
| Ícono de la pestaña **Perfil** | Un punto **sin número**, con la forma de `QueueHeaderButton`, dibujado desde el `tabBarIcon` de `AppNavigator`. **Convoca**: sin él nadie entra a Perfil |
| Renglón "Descargar datos" | El mismo distintivo |
| Cada renglón de la lista | **El estado** (abajo) |

**Sin número.** `QueueHeaderButton` lo lleva porque "siete avances sin subir" es una cantidad que importa; aquí "tienes archivos listos" no cambia por ser uno o tres.

**Colores:**

- **Verde** (nuevo) — hay un archivo listo y sin bajar.
- **Rojo `#e74c3c`**, con `alert-circle` — algo requiere a una persona. Mismo código que ya significa eso en la app.
- **Nada** — ni trabajos pendientes ni archivos sin recoger.

**Los seis estados del renglón:**

| Estado | Qué hace el usuario |
|---|---|
| **Preparando** | Nada. Arriba de 90 s muestra el tiempo estimado (D1) |
| **Listo** | Toca: baja y comparte |
| **Bajado** | **Se puede volver a tocar** mientras no haya vencido: comparte otra vez. **Primero busca el archivo en el caché** — si sigue ahí y su tamaño coincide con el del servidor, se comparte directo; solo si Android ya lo purgó se vuelve a bajar. Al usuario no le cambia nada y se ahorra una bajada con señal de obra |
| **Requiere atención — con botón** | Reintentar, cuando puede servir |
| **Requiere atención — sin botón** | Solo la explicación: el servidor contestó un no definitivo (B4) |
| **Venció — genérala de nuevo** | Pasaron los 7 días (B5). Botón de generar |

**Justificación:** Un distintivo es una promesa: dice "aquí hay algo para ti". Si lo dice cuando no es cierto, la gente deja de mirarlo y entonces no sirve el día que importa. **Solo se enciende donde ir a Perfil cambia algo**: un trabajo corriendo no es uno de ellos, y uno ya bajado tampoco.

**Se apaga solo**, cuando el archivo aterriza en disco y la app confirma con `POST /{id}/descargada/`. Un distintivo que el usuario tiene que quitar a mano es uno que aprende a ignorar.

---

### D4. La lista vive dentro de la misma pantalla

**Decisión:** Las descargas recientes se listan **dentro de `PantallaDescargarDatos`**, debajo del botón. No hay pantalla nueva ni renglón nuevo en Perfil.

**Justificación:** Es el mismo lugar donde se piden, así que pedir y recoger comparten dirección. Un renglón nuevo en Perfil obligaría a explicar la diferencia entre "Descargar datos" y "Mis descargas", que es una distinción del sistema y no del usuario.

Cada renglón muestra el periodo, qué hojas trae, el peso, y su estado. Tocar uno listo baja y comparte.

---

### D5. El periodo abre en "Últimos 7 días", y el tope depende de lo marcado

**Decisión:** El selector abre en **"Últimos 7 días"** (hoy abre en "Este mes"). Con el Reporte Fotográfico marcado, el tope baja a **31 días**; sin él sigue el de un año (`MAX_DIAS = 366`).

**"Últimos 7 días" y no "Esta semana", por dos razones:**

1. **"Esta semana" no existe.** Los atajos de `dateUtils` son Hoy, Ayer, Últimos 7 días, Últimos 30 días, Este mes y Mes pasado. Agregarlo sería código nuevo.
2. **Y aunque existiera, no serviría:** un lunes valdría **un solo día**, mientras que la justificación —~105 fotos, ~1.1 MB, el caso que cabe en un correo y probablemente termine dentro de la ventana de D1— supone siete. Un default cuyo tamaño cambia según el día de la semana no se puede justificar con un número fijo.

**El tope NO lo impone el selector: apaga el botón, como ya hace el de un año.**

La pantalla no tiene forma de limitar el rango, y el orden puede venir al revés —el usuario elige "Mes pasado" y *después* marca el Reporte Fotográfico—. Así que se valida como lo que ya existe (`"El periodo no puede pasar de un año."`): el botón se apaga y la pantalla dice

> *"Con el Reporte Fotográfico, el periodo no puede pasar de 31 días."*

**Nunca se recorta el rango por cuenta propia.** Un periodo que el usuario eligió y la app cambió en silencio es un periodo que nadie decidió — el mismo criterio de los chips de zona y frente (F52).

**Todos los atajos del selector caben en 31 días**, incluido "Este mes" en un mes de 31. Así que el aviso solo puede aparecer con un rango elegido a mano, que es el caso raro.

---

### D6. Antes de pedir, la pantalla dice qué se está pidiendo

**Decisión:** Al cambiar el periodo o lo marcado, la app consulta `GET /api/tablas/descargas/estimacion/` y muestra:

> *"Vas a descargar 105 fotos (~1.1 MB). Esto puede tardar algunos segundos."*

El tiempo se calcula con `n`; **arriba de 90 segundos se expresa en minutos**, porque "1865 segundos" no le sirve a nadie.

**Dos casos que la estimación resuelve antes de que haya trabajo:**

- **Rango sin fotos.** Si el Reporte Fotográfico es lo único marcado, la pantalla lo dice y **no deja pedir**. Si está marcado junto con otras hojas, se pide igual y el libro sale con la hoja diciendo "Sin fotos en el periodo". Hacer esperar a alguien para decirle algo que ya se sabía sería un error de diseño disfrazado de caso de error.
- **Ya existe un archivo del mismo pedido**, según la huella por hoja (B5). Tres respuestas con **opciones distintas**:

| Lo que hay | Qué dice | Qué ofrece |
|---|---|---|
| `LISTA`, huellas iguales | *"Nada ha cambiado desde que lo generaste hace 6 horas."* | **Solo "Bajar el mismo".** Regenerar daría un archivo idéntico: ofrecerlo sería ofrecer trabajo por nada |
| `LISTA`, huellas distintas | *"Ahora hay 4 fotos más"* / *"Cambió la hoja de Maquinaria"* | Las dos: bajar el que hay, o generar de nuevo |
| `PENDIENTE` o `EN_PROCESO` idéntica | *"Ya lo estás generando"* | Ninguna: **la app espera ESE trabajo**, no crea otro |

El tercer renglón es el que evita que un usuario que pidió, cerró la app y volvió a pedir cree un segundo trabajo idéntico — el toque nuevo trae otro `client_id`, así que la idempotencia no lo atrapa (B5).

---

### D7. La bajada va directo a disco, y es reanudable

**Decisión:** `createDownloadResumable` desde la liga firmada que entrega el servidor, directo al `cacheDirectory`. **`descargaDatosService.descargarDatos` se retira**, con su conversión carácter por carácter.

**Justificación:**
- **Resuelve H1**: los bytes van del socket al archivo sin pasar por la memoria de JavaScript. El G55 deja de ser un riesgo, que era la preocupación de diseño declarada.
- **Resuelve H2**: con rangos HTTP, se corta la señal, vuelve y continúa donde iba. **No sale gratis de lo asíncrono** — el servidor consigue que el archivo *exista*; reanudar es trabajo de este lado.
- No exige cambiar de librería: `expo-file-system` 18.1.11 ya lo trae.

**Tres cosas que "reanudar" exige y que no son automáticas:**

**La liga pudo vencer.** Vive una hora (B8) y una bajada interrumpida puede retomarse mucho después. Antes de reanudar se pide **una liga nueva** a `GET /{id}/` y se continúa desde el desplazamiento en bytes que ya hay en disco. Donde reanudar es solo un offset, el cambio de liga es transparente. **Donde la plataforma guarda un token opaco atado a la petición original, una liga vencida puede obligar a reiniciar la bajada** — no la generación, que es lo caro. Hay que verificarlo en dispositivo antes de prometer comportamiento uniforme.

**"Al volver" incluye que el sistema haya cerrado la app.** No basta con reanudar dentro de la misma sesión: Android mata procesos en segundo plano en teléfonos con poca memoria, que es exactamente el parque de esta obra. El punto de partida es **el tamaño del archivo parcial en disco**, que sobrevive al cierre.

**Verificación y nombre.** Antes de llamar a `/descargada/` y abrir la hoja de compartir, **se compara el tamaño final con los `bytes` que reporta el servidor**: un archivo truncado que se comparte como bueno es peor que uno que falla. Mientras baja, el parcial lleva **el id de la descarga en el nombre**; al terminar se renombra a `Datos_{obra}_{desde}_al_{hasta}.xlsx`. Así dos versiones del mismo rango no se pisan en el caché.

**El final no cambia:** archivo en disco → `Sharing.shareAsync` → WhatsApp, correo, Archivos, lo que ofrezca el teléfono. Es el no negociable y es exactamente lo que ya hace el código de hoy.

**`POST /{id}/descargada/` se llama cuando el archivo aterriza en disco y pasa la verificación de tamaño**, no cuando se cierra la hoja de compartir: si el usuario cancela el compartir, el archivo ya es suyo.

**Los archivos bajados se borran al cambiar de identidad.** `cacheOwner` ya limpia Realm cuando entra otro usuario en el mismo teléfono, pero no toca el caché de archivos. En obra los dispositivos se comparten, y aunque fuera de la app esos archivos no se ven, borrarlos en el mismo punto son un par de líneas.

---

### D8. Pedir una descarga exige señal, y se dice antes de intentar

**Decisión:** Sin conexión, el botón explica que hace falta señal y no intenta. **La solicitud no entra a la cola offline de Realm.**

**Justificación:** Las cuatro colas offline existen porque lo capturado en obra **no se puede volver a capturar**: si no sale ahora, se pierde. Una descarga no es eso — el archivo vive en el servidor y se puede pedir mañana igual. Encolarla agregaría una quinta cola para proteger algo que no se pierde.

Mismo criterio que ya se aplicó a la evidencia detenida del reporte (commit `70d4313`): *"Exige señal y lo dice antes de intentarlo"*.

---

### D9. Un APK sin actualizar: el 410

**Decisión:** Cuando una versión vieja llame a `GET /api/tablas/excel/`, el servidor responde `410` con `detail: "Actualiza la aplicación para descargar datos."` (B10). **El cliente actual ya lee ese campo y lo muestra**, así que no hace falta ningún cambio para que funcione.

**Justificación:** El endpoint se retira sin convivencia porque hoy nadie usa la función (B10). Lo que sí se puede hacer gratis es que la falla diga qué hacer en vez de ser un error genérico. Esto es una nota, no trabajo: es la única parte de este ADR que **ya está implementada**, por `decodificarError` en el servicio actual.

---

## Flujos por caso

### C1. Solo datos, una semana
Marcar → la estimación dice el peso → "Descargar" → ~3 s → dentro de la ventana → baja → hoja de compartir. **El usuario no ve la lista ni el distintivo.** Idéntico a hoy.

### C2. Fotos, un mes
La estimación dice 465 fotos y ~4.9 MB → "Descargar" → a los 10 s sigue en proceso → *"Te aviso en Perfil"* → el usuario cierra la app → vuelve más tarde → punto verde en la pestaña → Perfil → Descargar datos → el renglón dice "Listo" → toca → baja → comparte → el punto se apaga.

### C3. Vuelve antes de que termine
Entra a Descargar datos y el renglón dice "Preparando". Si el estimado pasa de 90 s, muestra el tiempo. **Nunca un lugar en la fila.**

### C3b. Se queda en la pantalla y el archivo termina a los 40 s
El renglón pasa a "Listo". **La hoja de compartir no se abre sola** (D1); él la toca.

### C3c. Pide lo mismo que ya está generando
La estimación lo detecta → *"Ya lo estás generando"* → la app se engancha a ese trabajo. No se crea un segundo.

### C4. El mismo rango, sin cambios
La estimación lo detecta → *"Nada ha cambiado desde que lo generaste hace 6 horas. ¿Bajas el mismo archivo?"* → baja el que ya existe. Cero trabajo en el servidor.

### C5. Rango sin fotos
Con solo el Reporte Fotográfico marcado, el botón queda apagado y la pantalla lo explica. Con otras hojas marcadas, se pide igual.

### C6. Se corta la señal a media bajada
Lo bajado se conserva. Al volver —**aunque Android haya matado la app**— continúa desde el tamaño del parcial en disco, pidiendo **liga nueva** si la anterior venció. Al terminar se verifica el tamaño contra el que reporta el servidor y se renombra. El trabajo no se regenera: el archivo sigue en Blob sus 7 días (D7).

### C6b. Vuelve después de los 7 días
El renglón dice **"Venció — genérala de nuevo"**. El botón crea un trabajo nuevo.

### C7. Un trabajo se detiene y necesita a una persona
Ícono de advertencia. Adentro, el motivo. **Si reintentar puede servir, hay botón; si el servidor contestó un no definitivo, hay explicación y no botón** (B4) — un botón que no puede cambiar nada mentiría.

### C8. Sin señal al pedir
El botón lo dice y no intenta (D8).

### C9. APK sin actualizar
El 410 muestra "Actualiza la aplicación para descargar datos" (D9).

---

## Inventario

| Archivo | Qué pasa |
|---|---|
| `src/modules/descargas/PantallaDescargarDatos.tsx` | Gana la ventana de espera, la lista, la estimación y el tope de 31 días |
| `src/modules/descargas/descargaDatosService.ts` | **Se retira** el transporte actual; se sustituye por crear/consultar/bajar |
| `src/modules/descargas/periodo.ts` | Gana el tope condicional de 31 días. El default pasa a "Últimos 7 días", que ya existe en `dateUtils` |
| `src/modules/profiles/PerfilScreen.tsx` | El renglón "Descargar datos" gana distintivo |
| Pestaña Perfil | Gana el punto que convoca |
| `src/modules/avance/components/QueueHeaderButton.tsx` | **Referencia de patrón**, no se modifica |
| `src/navigation/AppNavigator` | El `tabBarIcon` de Perfil gana el punto |
| `src/services/auth/cacheOwner.ts` | Borra también los archivos bajados al cambiar de identidad |
| Hook nuevo | El sondeo de D2, montado en el navegador de pestañas, con su parada y su intervalo creciente |

> `PendingSyncBadge.tsx` **no se usa en ningún lado** y no es el patrón de la casa, aunque lo parezca por el nombre. Queda como está; limpiarlo es otra tarea.

---

## Criterios de aceptación

1. Una descarga de solo datos de una semana termina en la hoja de compartir **sin pasar por la lista**.
2. Una de fotos de un mes manda a Perfil, enciende el punto y, al bajarla, lo apaga.
3. **En ningún estado la pantalla muestra un lugar en la fila.** Arriba de 90 s muestra minutos.
4. Con el Reporte Fotográfico marcado y un rango de más de 31 días, **el botón queda apagado con su mensaje, y el rango NO se recorta**. Da igual el orden: elegir el rango y luego marcar las fotos tiene que dar el mismo resultado que al revés.
5. Con un rango sin fotos y solo el fotográfico marcado, **el botón no deja pedir**.
6. Cortar la señal a media bajada y restaurarla **continúa**, no reinicia.
7. Sin señal, el botón lo dice **antes** de intentar.
8. El sondeo **se detiene** cuando no queda nada pendiente, y **no corre para roles que no son contratista**.
9. Un trabajo detenido por un no definitivo **no muestra botón de reintentar**.
10. Si el archivo termina mientras el usuario sigue en la pantalla, **la hoja de compartir no se abre sola**.
11. Un renglón **"Bajado" se puede volver a tocar** y comparte otra vez, mientras no haya vencido. **Si el archivo sigue en el caché con el tamaño correcto, no se vuelve a bajar.**
12. Un archivo truncado **no se comparte**: la verificación de tamaño lo detiene antes de `/descargada/`.
13. Al cambiar de usuario en el mismo teléfono, **los archivos bajados desaparecen** del caché.

---

## Enmiendas a ADR-006

**F-E1. Las fotos del reporte ganan un segundo consumidor.** Hasta hoy `FotoReporte` solo se imprimía en el documento del reporte. Ahora también se exporta en el Reporte Fotográfico, lo que **restringe lo que se puede cambiar de ellas sin avisar**: el pie de 50 caracteres, el autor heredado del reporte y la fecha ahora se leen desde dos lugares.

**F-E2. El pie de foto tiene dos destinos con anchos distintos.** Los 50 caracteres de `FotoReporte.pie` se fijaron midiendo el bloque de 312 pt del documento (ADR-004). En el Reporte Fotográfico la caja es de 400 px. **El tope no cambia** —sigue mandando el documento, que es el más estrecho— pero queda dicho que ya no es el único que lo consume.

**F-E3. Una foto sigue sin poder ubicarse.** `FotoReporte` cuelga del reporte y no de una actividad, así que el Reporte Fotográfico imprime `Reporte No: {folio}` y **no** la zona ni el frente (B7). El día que la app permita vincular una foto a una actividad, entran sin discusión.

---

## Consecuencias

- **"Descargar datos" cambia de contrato:** deja de ser inmediata por diseño, aunque lo siga siendo de hecho casi siempre. A cambio, deja de perderse si la señal falla.
- **El teléfono gana una dependencia de Blob**: ya no basta con alcanzar la API.
- **Un APK sin actualizar pierde la función** hasta que se instale la nueva.
- **Entra un sondeo**, que es el primer ciclo recurrente de la app fuera de las colas offline. Su parada no es un detalle de pulido.

---

## Deuda técnica

1. **Sin push.** El distintivo lo sustituye; si el uso crece, es lo primero que se va a pedir.
2. **El sondeo no sabe de la pantalla apagada.** Se detiene al salir de primer plano, pero no hay recuperación "mientras no estabas" más allá de consultar al volver.
3. **La lista no se pagina.** Con unas cuantas descargas por semana alcanza; con volumen habrá que paginarla, como pasó con el listado de reportes.
4. **La reanudación no está probada en obra.** Funciona en papel y la librería la soporta; cortar señal de verdad a media bajada es prueba de dispositivo. **Lo primero a verificar ahí es si una liga nueva sirve para continuar una bajada empezada con otra** (D7): donde reanudar sea solo un desplazamiento en bytes, sí; donde haya un token opaco atado a la petición original, puede obligar a reiniciar la bajada.
5. **El verde es un color nuevo.** `QueueHeaderButton` solo tiene rojo y naranja; nadie ha visto verde en esa posición y conviene mirarlo en pantalla antes de darlo por bueno.
6. **`PendingSyncBadge.tsx` es código muerto** que este ADR no limpia.

7. **La versión que muestra Perfil está escrita a mano y no se puede creer.** `PerfilScreen` imprime `SENTINEL v1.0.0` como cadena literal, así que ha dicho lo mismo durante la 1.0.0 y la 1.1.0. **Importa para este ADR**: D9 retira un endpoint y le dice al usuario "actualiza la aplicación", y hoy no hay forma de verificar quién lo hizo — la pantalla contesta lo mismo en los dos casos.

   **No es tarea aparte: va con el trabajo de este ADR**, que de todos modos abre `PerfilScreen` para el distintivo. `expo-constants` ya está instalado (se usa en `services/api/config.ts`), así que es cambiar el literal por `Constants.expoConfig?.version`.

   La fuente de verdad es EAS —`eas.json` declara `appVersionSource: "remote"`, que es por qué las builds salieron bien aunque `package.json`, `app.json` y `app.config.ts` sigan los tres en `1.0.0`—. Esas tres también convienen alinearse, aunque no sean las que mandan, para que leer el repo no engañe.

---

## Pendientes de decisión

Ninguno.

---

## Métricas y telemetría

Con `telemetry.trackScreen` y los eventos de la app:

| Evento | Cuándo | Dimensiones |
|---|---|---|
| `descarga_pedida` | al tocar "Descargar" | `tablas`, `dias`, `fotos`, `mb_estimado` |
| `descarga_resuelta_en_ventana` | terminó dentro de los 10 s | `segundos` |
| `descarga_recogida` | bajada y compartida | `horas_desde_pedido`, `reanudaciones` |
| `descarga_reuso_aceptado` | aceptó el archivo existente | `horas_desde` |

**El nombre no es `descarga_reusada` a propósito.** El backend emite `descarga_reuso_ofrecido` al ofrecer el archivo (ADR-008 I3), y **los dos repos escriben en el mismo App Insights**: el cociente entre ofertas y aceptaciones es el dato, y dos nombres que confundan ofrecer con aceptar lo vuelven ilegible.

**`descarga_resuelta_en_ventana` es la que dice si la ventana de 10 s está bien calibrada.** Si casi nada cae dentro, la ventana sobra y solo hace esperar; si casi todo cae, se puede alargar. Es el dato que hoy no tenemos y por el que la ventana es una apuesta (B11, deuda 5).

---

## Enmiendas de implementación (2026-11-10)

### E1. El punto rojo solo para lo que se puede reintentar

Una detenida definitiva no cambia nunca de estado y sigue en la lista: con el rojo de D3 tal cual, quedaría encendido para siempre. **Decisión de Sergio:** el rojo se enciende solo con una detenida **reintentable**. La definitiva sale en la lista con su explicación, sin convocar.

### E2. "Reporte Fotográfico" abre sin marcar

Actividades y Maquinaria abren marcadas, como antes. Las fotos se piden a propósito. **Decisión de Sergio.**

### E3. Una carpeta por descarga

`cache/descargas/{id}/` guarda `parcial`, el `Datos_….xlsx` verificado y el conteo de reanudaciones. D7 ponía el id en el nombre del parcial y renombraba al final al nombre de compartir; con eso, dos versiones del mismo periodo terminaban con el mismo nombre. La carpeta mantiene el nombre de compartir sin que se pisen. `cacheOwner` borra `cache/descargas/` completa.

### E4. La reanudación, verificada en el código nativo

`expo-file-system` 18.1.11 (`FileSystemModule.kt`):
- **Android** continúa con `Range: bytes={n}-` y agrega al archivo: el punto de partida es solo el tamaño, así que **una liga nueva sí sirve**. Se resuelve la primera pregunta de la deuda 4 en papel.
- **iOS** usa `downloadTask(withResumeData:)`, atado a la petición original: con liga nueva, el parcial se descarta y se baja completo.

Un servidor que ignore el rango y conteste 200 agregaría el archivo entero detrás del parcial. Ese caso se detecta por el código y por la verificación de tamaño.

### E5. El sondeo: 3 s, 10 s, 30 s

Cada 3 s durante los primeros 30 s, cada 10 s hasta los 2 min, y cada 30 s después. Se cuenta desde que **el teléfono** vio el trabajo, no desde `creada_en`, porque los relojes del servidor y del teléfono pueden no coincidir. Un trabajo nuevo vuelve al ritmo corto. El sondeo corre solo en primer plano.

### E6. "Bajado" se comparte sin red

Si el archivo sigue en el caché con los `bytes` que ya conoce la lista, se comparte sin consultar al servidor. `/descargada/` se intenta igual; si falla por señal, el archivo se comparte y el distintivo se apaga en el siguiente toque.

### E7. El botón pasa al cuerpo de la pantalla

D4 pone la lista debajo del botón. Con el botón fijo al pie, la lista quedaba fuera del desplazamiento, así que botón y aviso van ahora dentro del cuerpo, antes de "Descargas recientes".

### E9. Una estimación fallida no bloquea el pedido

La estimación informa, no autoriza.
- **El servidor rechazó el pedido** (4xx salvo 408 y 429) → el botón se apaga con el `detail`, porque el alta validaría lo mismo.
- **Falla de red o 5xx** → el botón sigue activo y la pantalla dice *"No se pudo calcular el tamaño. Puedes descargar igual."*

Pedir sin estimación no duplica trabajos ni pide un rango vacío: el alta repite las dos protecciones de D6 (trabajo idéntico en vuelo, ADR-008 B3; rango sin fotos con solo el fotográfico → 400).

### E10. El punto se enciende sin abrir Perfil ni reiniciar

**Lo que se vio en dispositivo (10-nov):** se pidió una descarga y se cortó el WiFi durante la ventana. Al volver la señal, el punto no se encendió; apareció solo al tocar la pestaña Perfil o al reiniciar la app.

**Por qué:**
- **Nadie avisa la reconexión.** `refetchOnReconnect` de React Query depende de su `onlineManager`, que en React Native no está conectado a NetInfo: volver a tener señal no disparaba nada.
- **La lista nunca supo del trabajo.** Al cerrar la ventana se pedía la lista otra vez; sin señal esa consulta fallaba, la lista en caché se quedaba sin el trabajo nuevo, y el sondeo —que corre solo si hay algo pendiente en la lista— no arrancaba.
- **El primer plano al arrancar.** `AppState.currentState` puede llegar como `"unknown"` al abrir la app; tratarlo como segundo plano dejaba el sondeo apagado hasta salir y volver.

**Corrección:**
- El trabajo entra a la lista en caché en cuanto se crea y otra vez al terminar la ventana (`ponerEnLista`), sin depender de que la consulta salga.
- El sondeo pregunta en el acto cuando `useNetworkStatus` pasa de sin señal a con señal.
- Solo `"background"` e `"inactive"` cuentan como no estar al frente.

### E8. `descarga_recogida` lleva `ya_estaba`

Separa las veces que se compartió desde el caché de las que se bajó: sin ella, `reanudaciones` en cero no distingue una de otra.

---

## Ver también

- **ADR-008 del backend** — la cola, el worker, la huella, la hoja y la entrega desde Blob.
- `sentinel-backend/docs/reporte-fotografico-plan.md` — el plan paso por paso.
- ADR-006 — el módulo de reporte de actividades, enmendado arriba.
- `src/modules/avance/components/QueueHeaderButton.tsx` — el patrón de distintivo que está en uso.
- `src/utils/dateUtils.ts` — los atajos del selector de periodo.
