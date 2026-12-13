# Auditoría de maquetación y flujo editorial

13 de diciembre de 2026 · Web · Base revisada `0229655`

## Resultado para el autor

En Maquetación elige un estilo y un tamaño. El esquema muestra la hoja y el espacio para el texto de una página derecha. Pulsa **Aplicar plantilla** y abre **Ver la vista previa paginada**. Revisa la composición antes de exportar. Para un libro digital adaptable puedes ir directamente a EPUB.

La opción **Según el estilo** conserva las medidas originales de la plantilla. Los demás tamaños sustituyen el ancho y el alto y mantienen los márgenes del estilo. Un perfil guardado aporta su propia geometría. La tipografía procede de la plantilla. Las páginas maestras pueden definir excepciones por sección.

## Hallazgos y correcciones

| Prioridad | Hallazgo                                                                                                                  | Cambio y comprobación                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alta      | El nombre de la plantilla identificaba un único perfil para todo el estudio. Volver a aplicarla podía cambiar otro libro. | La maqueta automática se vincula al libro. La escritura de perfil y edición es transaccional. Se comprueba que dos novelas mantengan A5 y Bolsillo tras recargar. |
| Alta      | Era posible crear perfiles sin poder seleccionarlos desde la maquetación principal.                                       | El selector incluye perfiles del estudio. El servidor verifica el espacio, la vigencia y el área útil. La prueba vuelve a abrir el perfil aplicado.               |
| Alta      | El salto de 0,5 mm invalidaba medidas del propio catálogo.                                                                | Los campos admiten centésimas de milímetro, como la base de datos. Se prueban las siete medidas con cada estilo del sistema.                                      |
| Media     | La derecha figuraba como página par.                                                                                      | Se corrigieron las etiquetas y la descripción de Novela. El folio impreso puede diferir del número físico del archivo.                                            |
| Media     | Las hojas a escala fija dificultaban la lectura en el teléfono.                                                           | Ajuste automático al ancho disponible y regreso al 100 %. La prueba móvil usa 360 píxeles de ancho. La prueba de escritorio comprueba escala y márgenes.          |
| Media     | La pantalla mostraba controles de índice y decoración antes de completar la decisión básica.                              | Dos selectores, un esquema y una acción principal. Las opciones especializadas se despliegan por separado.                                                        |
| Media     | Diez tarjetas de revisión y siete explicaciones de exportación competían por espacio.                                     | El laboratorio se divide en tres grupos. Cada formato conserva su acción, con detalles desplegables y descarga encima de la lista.                                |

## Geometría y exportación

| Formato  | Ancho × alto en mm |
| -------- | ------------------ |
| Trade    | 152,4 × 228,6      |
| Digest   | 139,7 × 215,9      |
| Estándar | 127 × 203,2        |
| Bolsillo | 107,95 × 174,5     |
| A5       | 148 × 210          |
| B5       | 176 × 250          |
| A4       | 210 × 297          |

El área útil descuenta ambos márgenes laterales y el medianil del ancho, y los márgenes superior e inferior del alto. El esquema orienta sobre las proporciones. La vista paginada permite evaluar la distribución real de capítulos, líneas e imágenes.

La prueba con Manual y Estándar verifica que el corte del PDF mida 360 × 576 puntos. Los 3 mm de sangrado de Manual se sitúan fuera del corte. La suite comprueba también los marcadores, el recuento de páginas, las marcas de imprenta y la estructura del EPUB. Las especificaciones finales de papel y encuadernación dependen de la imprenta.

## Siguientes mejoras recomendadas

1. **Proteger los cambios pendientes.** El formulario avisa antes de aplicar. Añadir una acción para guardar y abrir la vista previa en un solo paso, con recuperación ante errores. Verificar que navegar por las etapas nunca descarte una selección sin avisar.
2. **Facilitar la edición de perfiles compartidos.** Al editar manualmente un perfil existente se modifica para todas sus ediciones. Ofrecer «Duplicar para este libro» y listar los títulos afectados antes de guardar.
3. **Comprobar las excepciones por sección.** Avisar si una página maestra cambia el tamaño de corte del libro. Mostrar la primera página afectada y permitir revisar el cambio antes de imprimir.
4. **Medir manuscritos extensos.** Comparar tiempo hasta la primera hoja visible, memoria y desplazamiento en libros de 50, 250 y 500 páginas antes de decidir si conviene paginar la carga de la vista previa.
5. **Ampliar la comprobación móvil.** Probar Safari en iPhone y Chrome en Android físico, con títulos largos, teclado abierto, aumento de texto y lector de pantalla.

## Alcance

Revisión funcional de las rutas de laboratorio, maquetación, vista previa y exportación, con compilación y pruebas locales sobre PostgreSQL temporal y Chromium. No se modificaron datos de producción. No se midió una ganancia porcentual de velocidad ni se certificó el archivo para una imprenta concreta.

## Segunda revisión sobre la versión f533f5e

### Uso de la maqueta

1. Abre **Comparar plantillas**, selecciona una muestra y elige tamaño y estilo del título. El esquema reacciona al cambio de geometría. La muestra utiliza texto de ejemplo.
2. El navegador conserva automáticamente la selección de maquetación por usuario y libro. **Descartar cambios** recupera la edición aplicada. Los borradores locales no se sincronizan entre dispositivos. Los formularios de índice y decoración conservan su guardado independiente.
3. Si necesitas modificar un perfil compartido sin afectar a otros títulos, marca **Crear una copia para este libro** y aplica la plantilla. Al editar un perfil puedes consultar los libros afectados.
4. **Guardar y previsualizar** abre la composición del manuscrito. La doble página coloca la primera hoja a la derecha y enfrenta las páginas pares con las impares. El índice permite saltar al grupo de lectura correspondiente.
5. **Guardar y exportar** abre el selector de los siete formatos. El archivo se genera al pulsar **Generar**. Si el tamaño de alguna página maestra difiere del perfil, la maquetación muestra una advertencia.

### Verificación y límites

- Se probó en Chromium la recuperación de la selección tras recargar, el descarte, la copia de perfil y la navegación entre grupos. La prueba de enlaces comprueba que cambiar la dirección de una palabra conserva el enlace del resto de la frase.
- Se probó un manuscrito sintético de 192.025 palabras y 803 páginas en pantalla de 360 px. La primera vista presenta 39 hojas y la siguiente empieza en la 40. La carga de cada grupo se limita a 40 hojas para reducir el contenido enviado al navegador. El servidor sigue componiendo el libro entero para calcular folios, índice y referencias.
- En otra prueba, el banco de exportación de texto generó un PDF de 799 páginas con 200.000 palabras. Ambas pruebas usan datos sintéticos y no estiman la capacidad de un servidor en producción.
- Se probaron los recorridos de edición y exportación en temas claro y oscuro en 320, 390, 768 y 1366 px. Queda pendiente validar en dispositivos físicos y comprobar el servicio de producción vigente.
