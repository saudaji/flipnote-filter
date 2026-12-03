# Entrada y recorrido de primera sesión

Entrega local de la v146 beta en `astra/entrada-recorrido`, sobre `5500cd3`. La portada se abre tocando el logotipo animado. Al conceder la cámara por primera vez, el recorrido señala cinco mandos de la app.

## Entrada

- El botón conserva el identificador `btnSplashOriginal` y el nombre accesible «Toca a flip para entrar». Tab, Enter y Espacio funcionan con el teclado. La preferencia de movimiento reducido deja la ilustración quieta.
- Si la cámara está bloqueada, ausente u ocupada, aparece el motivo y se habilitan MÚSICA, FOTO O VIDEO y FLIP STAGE. Tocar a flip otra vez reintenta el permiso.
- La ruta interior de FOTO O VIDEO ya existía. La prueba abrió el selector de archivos desde Modos → Estudio → Capas → Fondo → Foto o video y comprobó que acepta video.
- Guía y Plantillas siguen en Modos. Privacidad y respaldo está en la parte superior de la Guía y sigue accesible desde el diagnóstico de arranque. Los enlaces directos conservan su ruta.

## Texto exacto de las paradas

| Parada | Texto en pantalla |
| --- | --- |
| 1 · Disparador | Toma fotos o graba video con el disparador. Encuentra tus tomas en el carrete. |
| 2 · Selector de cámaras | Elige una cámara y prueba más de 50 looks en vivo. |
| 3 · CLON y ESCÁNER | Clona fotos tuyas o de Pinterest. Escanea texturas. Comparte filtros por enlace o QR. |
| 4 · Modos | Abre Modos para hacer música, entrar a STAGE o editar fotos y videos. |
| 5 · Guía | Por si te pierdes, aquí está la Guía. También puedes repetir el recorrido. |

El catálogo de la copia contabilizó 66 variantes visibles al iniciar. La tercera parada abre el cajón CUSTOM. Tocar la ficha de CLON selecciona la cámara y avanza. «Probar ahora» deja a la persona en CLON con capturar, abrir, la lupa y looks a la vista. PASAR vive en la galería y requiere un look guardado.

«Saltar» y el final marcan `flip.primera.vista`. Si se recarga a mitad del recorrido, la próxima entrada por cámara permite retomarlo desde el principio. La Guía ofrece «Ver el recorrido» incluso en sesiones anteriores. La medición usa `flipTelemetria`, con el número de parada y si se saltó. La prueba con colectores interceptados comprueba el consentimiento y la prueba local comprueba que con destinos vacíos no se envían datos.

## Verificación

- **Imagen**. La guarda frente a `origin/main` devolvió `TODO IGUAL`. Coincidieron los 40 casos DSi, los 60 casos FILM y las 54 tablas físicas. La segunda medición de la copia también coincidió.
- **Portada**. Se comprobaron 360 × 640, 395 × 741, 395 × 821 y 1280 × 800 en ambas pieles, tanto en tema claro como oscuro, antes y después de denegar la cámara.
- **Recorrido**. Las pruebas tocaron los cinco mandos, comprobaron el carrete, el look seleccionado, la apertura de Modos y la Guía, y repitieron desde la Guía hasta «Probar ahora». La pasada automatizada de las capturas tardó menos de un segundo por recorrido. El tiempo de lectura con personas queda sin medir.
- **Sin conexión**. La página se recargó sin red desde el servicio instalado. El recorrido, las Plantillas, la primera foto, el carrete y la consulta de la Guía funcionaron. El servicio y el reporte de versión usan `flipnote-filter-v146-beta`. Los cambios de interfaz utilizan archivos que ya estaban en la precarga.
- **Evidencia visual**. Doce capturas locales de 395 × 741, una portada y cinco paradas por piel, en la carpeta de evidencia `v138/verif/entrada-recorrido/`.

## Batería y repeticiones

Se ejecutó `node tests/run-all.cjs` en Chromium con la copia servida por loopback en el puerto 8794. La primera pasada cerró con 95 guiones verdes y cuatro rojos. Se conservaron las aserciones de imagen, rendimiento y geometría.

| Guion en rojo | Primera pasada | Repetición individual |
| --- | --- | --- |
| `alpha-flows` | Esperaba la puerta anterior del visor al denegar el permiso. | Pasó tras adaptar la prueba a la portada y reintentar la cámara con flip. |
| `grain` | El recorte del grano conservaba las medidas de la portada anterior. | Pasó tras ajustar la capa al nuevo botón. La medición cubrió el 100 % del recorte de la marca. |
| `mudanza` | La prueba intentaba abrir el respaldo mientras la ventana recién abierta seguía cargando. | Pasó al esperar el control en la Guía. La prueba guardó y restauró 304 MiB. |
| `pixelart` | En un toque sobre el visor, la comprobación recibió otro elemento. | Pasó al repetir el guion completo. La causa del primer fallo quedó sin determinar. |

Los cuatro pasaron en su primera repetición individual. Los 99 guiones terminaron con salida correcta en la pasada inicial o en la repetición. Ningún fallo se reprodujo tres veces. En desarrollo también se comprobó `grain` por separado después de corregir la textura.

**Motor de Safari.** Pasaron `entrada`, `recorrido`, `primera-vez`, `alpha-smoke` y `carrete` con WebKit y cámara de escena. En la primera prueba de `entrada`, una tarjeta de Modos interceptaba el toque a Capas. Tras mover Privacidad a la Guía, pasó en la primera repetición y en la comprobación final. En una pasada de `primera-vez`, el carrete aún tenía cero tomas al consultarlo. Se esperó la escritura y la siguiente ejecución completa pasó.

**Otras incidencias durante el desarrollo.** `medir-guia` superó el límite de dos pantallas tras simular una actualización a 360 × 640. Se amplió el alto disponible y la siguiente ejecución pasó. En Chromium, `primera-vez` agotó una espera de la foto y pasó en la repetición. `telemetria` necesitó dos repeticiones para ajustar la prueba de enlace directo y el toque real que abre Privacidad. Los tres guiones pasaron dentro de la batería completa.

## Decisión del dueño

La revisión visual, la integración y la fecha para repartir el enlace quedan a decisión del dueño. La rama y las doce capturas están disponibles localmente.
