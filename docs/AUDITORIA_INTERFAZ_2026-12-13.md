# Auditoría de interfaz del estudio

En un teléfono de 390 × 850 px, la biblioteca mostraba dos filas de navegación que quedaban cortadas y apenas dejaba ver el primer libro. Con el menú cerrado, la cabecera mide 68 px y se ven la ficha del libro de prueba y sus acciones. En el editor, la cabecera con búsqueda mide 72 px.

## Comparación visual

Capturas de Chromium con un estudio de prueba. En cada pareja se usan los mismos datos y tamaño de ventana.

| Biblioteca anterior                                                  | Biblioteca actual                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![Filtros apilados y libro fuera de vista](interfaz/books-antes.png) | ![Filtros agrupados y libro visible](interfaz/books-despues.png) |

| Maquetación anterior                               | Maquetación actual                                                   |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| ![Etapas en tres filas](interfaz/layout-antes.png) | ![Etapas compactas y muestra del papel](interfaz/layout-despues.png) |

## Cambios y comprobaciones

- El menú móvil reúne las rutas principales, las herramientas de historia, la guía, el cambio de estudio y la salida. Al cerrarlo con Escape devuelve el foco al botón. También se cierra al seguir un enlace o pasar a escritorio.
- La barra lateral elimina accesos repetidos y mantiene visible el estudio activo. El editor enlaza a Planificación desde el espacio que ocupaba una herramienta deshabilitada.
- En el panel, un libro sin capítulos tenía dos accesos al mismo lugar. La ficha vacía ahora dirige a crear la primera sección cuando el rol lo permite. Notas ofrece un camino directo a la biblioteca.
- Los filtros de biblioteca se pueden limpiar incluso si solo cambió el orden. La portada aparece junto al título. Las cinco etapas del libro conservan enlaces independientes, con la actual resaltada.
- Se acortaron las instrucciones de acceso, planificación, fichas, análisis, revisión, cuenta, equipo y ayuda. Se conservan los avisos de privacidad, permisos y limitaciones de impresión.

## Medición reproducible

Comparación con el commit f49616a. En una base vacía, crear un libro con título de cuatro palabras y un capítulo vacío, sin aplicar plantilla. Abrir cada ruta en Chromium a 390 × 850 y 1366 × 850, esperar el título y las fuentes, y medir el alto del documento y el texto visible de main dividido por espacios en blanco. El recuento incluye cifras y etiquetas de controles. No incluye el menú, el pie ni el contenido plegado. La tabla muestra los datos de móvil.

| Pantalla      | Texto antes | Texto después | Alto antes (px) | Alto después (px) |
| ------------- | ----------: | ------------: | --------------: | ----------------: |
| Panel         |         195 |           186 |            2474 |              2283 |
| Biblioteca    |          61 |            55 |            1319 |               850 |
| Ficha         |         204 |           159 |            2729 |              1936 |
| Editor        |          52 |            44 |            1095 |               914 |
| Maquetación   |         190 |           182 |            1872 |              1575 |
| Exportación   |         104 |            89 |            1418 |               963 |
| Notas         |          36 |            24 |             850 |               850 |
| Estadísticas  |         176 |           153 |            2473 |              1923 |
| Planificación |          65 |            28 |             972 |               850 |
| Personajes    |         132 |           110 |            2728 |              2345 |
| Mundos        |         124 |           107 |            2273 |              1834 |
| Análisis      |          69 |            39 |             982 |               850 |
| Equipo        |         170 |           110 |            1861 |              1263 |
| Cuenta        |         198 |           183 |            2263 |              1973 |
| Guía          |         216 |           108 |            2096 |              1451 |
| Laboratorio   |         190 |           168 |            2512 |              2147 |

En estas 16 vistas el texto visible bajó de 2182 a 1745 elementos (20 %). El alto mínimo es el de la ventana. La longitud real de cada página depende de los datos y los permisos del estudio. Estos resultados miden espacio en pantalla, sin inferir tiempos de carga ni facilidad de uso para cada persona.

## Seguimiento recomendado

Probar en un teléfono físico con teclado abierto y texto ampliado. Pedir a una persona que cree una sección, encuentre las notas y llegue a la exportación sin instrucciones. Observar si identifica el menú y los nombres cortos de las etapas. Revisar los formularios de Personajes y Mundos con catálogos extensos antes de plegar campos adicionales.
