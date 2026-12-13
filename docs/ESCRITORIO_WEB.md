# Escribiendo en el navegador

## Trabajar en el escritorio

En Biblioteca, usa **Lista** para comparar fechas y recuentos o **Cuadrícula** para recorrer las portadas. La elección se guarda en este navegador. Cuando el ancho disponible es inferior a 42 rem, los libros pasan a una sola columna.

| Acción                                          | Teclado          |
| ----------------------------------------------- | ---------------- |
| Buscar en la biblioteca o en el capítulo activo | Ctrl + K o ⌘ + K |
| Guardar el manuscrito                           | Ctrl + S o ⌘ + S |
| Ampliar el editor o volver a la vista normal    | F8               |
| Salir de concentración                          | Esc              |

En **Estadísticas → Cómo escribes** puedes cambiar la letra, el interlineado y la apertura en modo concentración. Estos ajustes solo afectan a la escritura. La tipografía de impresión se configura en Maquetación.

![Editor con capítulos y panel editorial a los lados](interfaz/web-editor.png)

## Preparar la edición

Elige estilo, tamaño y títulos de capítulo. La muestra sirve de referencia visual. Usa la vista previa paginada para comprobar la composición real. En Exportación aparecen juntos el formulario y los archivos recientes.

![Maquetación con muestra junto a los controles](interfaz/web-layout.png)

## Comprobación de la geometría

Comparación en Chromium con la versión 298f6ea. Se abrió un libro de prueba con un capítulo vacío de título corto, menús desplegados y la plantilla inicial. Medimos en píxeles CSS la distancia entre el borde superior de la ventana y el comienzo de la zona editable o del botón **Aplicar plantilla**. Una distancia menor deja más espacio para trabajar. Los títulos largos y las preferencias de escala pueden variar el resultado.

| Ventana     | Editor anterior | Editor actual | Aplicar antes | Aplicar ahora |
| ----------- | --------------: | ------------: | ------------: | ------------: |
| 1024 × 768  |             398 |           351 |           893 |           639 |
| 1280 × 768  |             469 |           269 |           894 |           552 |
| 1366 × 768  |             471 |           269 |           897 |           554 |
| 1920 × 1080 |             442 |           276 |           906 |           558 |

A 1024 px el panel editorial pasa de empezar a 763 px a empezar a 73 px. El usuario puede plegar los dos paneles para ganar ancho. A 1366 px, la zona editable del capítulo vacío pasó de 240 a 419 px de alto. Las pruebas de escritorio también comprueban la posición del menú de notas al pie y las preferencias guardadas.

## Carga de datos

La primera página de la biblioteca inicia el recuento y el listado en paralelo. Las páginas siguientes conservan el límite de paginación. El editor consulta las tres revisiones visibles en el panel y conserva el acceso al historial completo. La ficha de opciones recibe los cuatro indicadores de composición sin duplicar el contenido del manuscrito. Maquetación y exportación consultan el título y el identificador sin cargar la portada.

La medición corresponde a la interfaz en un entorno de prueba. El tiempo de respuesta en producción depende del servidor, la red y el volumen de datos.
