# Maquetación e importación en la web

## Flujo para el autor

1. En **Importar**, revisa el título y el tipo de cada sección. Para un PDF con capa de texto, **Comparar con el PDF original** muestra hasta tres páginas de referencia junto a los fragmentos recuperados. Comprueba los encabezados, las cursivas y los títulos sin cuerpo. La caja de texto es una estimación del ancho habitual.
2. En **Maquetación**, elige un capítulo. En una pantalla estrecha se usa un selector. Cambiar la muestra solo trae el fragmento de ese capítulo. Prueba una plantilla y su tamaño de página, compara dos estilos y ajusta el zoom. Puedes deshacer y rehacer hasta 40 cambios de la sesión.
3. **Título de este capítulo** afecta solo al capítulo seleccionado. **Mis diseños** guarda hasta 20 combinaciones por usuario y espacio de trabajo. Reutilizar una combinación conserva los ajustes individuales del libro de destino.
4. **Justificación equilibrada** es opcional. Al activarla, la composición del cuerpo compara saltos de línea, penaliza los huecos amplios que se alinean en tres renglones, limita las divisiones consecutivas y permite una salida óptica pequeña de la puntuación. La división sigue reglas conservadoras para el español. Conviene revisar términos extranjeros y compuestos. Se vuelve al método habitual si se supera el presupuesto de cálculo del párrafo.
5. Aplica los cambios antes de revisar el resultado. La muestra rápida del estudio se calcula con CSS. Para comprobar cortes, folios y páginas completas, usa **Vista previa**, que comparte la composición del PDF. El EPUB se adapta a la pantalla.

## Despliegue

Aplica la migración aditiva `20261214140000_saved_designs` antes de iniciar la versión nueva. Las preferencias previas siguen siendo válidas. La migración admite una colección vacía.

El OCR se ofrece solo si el servidor tiene Tesseract en el PATH, los datos de idioma y `PDF_OCR_LANGUAGE=spa` (español) o `eng` (inglés). Sin la variable, queda desactivado. Prueba `tesseract --list-langs` en el entorno de ejecución. Si se usa un contenedor, instala el ejecutable y los datos también en la etapa final.

El autor debe marcar la opción al importar un PDF escaneado. Se procesa localmente en el servidor, solo si el documento entero carece de texto, con un límite de 12 páginas y 12 segundos por página. El resultado requiere revisión. Las páginas mixtas o ilustradas con texto legible siguen el flujo normal. La confirmación vuelve a leer el archivo para validar la estructura.

## Verificación

Ejecuta las pruebas de Vitest y las suites de Chromium de importación, estudio, maquetación y exportación sobre una base desechable, con las migraciones aplicadas. Comprueba además la igualdad de texto por página con `scripts/verify-preview-pdf.ts`. Para validar un manuscrito privado, conserva fuera del repositorio el archivo de entrada, los informes que incluyan fragmentos y las salidas.
