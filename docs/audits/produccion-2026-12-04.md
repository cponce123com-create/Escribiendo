# Auditoría de producción del 4 de diciembre de 2026

Base de revisión: `735e8a7` de `main`. La web existente respondió HTTP 200 en `/api/health/ready` con aplicación, base y esquema disponibles. Esa sonda no identifica el commit servido. El inventario incluye 36 páginas del App Router, 6 controladores de ruta, 19 migraciones, el lector Android y los paquetes compartidos. La auditoría combina inspección de código, pruebas automáticas y mediciones sintéticas. No acredita revisión manual línea por línea.

| Área                                      | Evidencia, corrección o límite                                                                                                                                                                                                                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editor y manuscrito                       | La prueba autenticada anterior midió el comienzo del texto en y=922 px a 320 px de ancho, sobre su umbral de 820 px. La barra de formato ahora se despliega bajo demanda en móvil. Conserva sus controles en escritorio y expone su estado al lector de pantalla.                                               |
| Planificación                             | La prueba de cinco partes y treinta capítulos detectó contraste insuficiente durante el cambio de tema. Se eliminó la transición de colores de los botones del planificador. Se conserva la comprobación de contraste con axe en ambos temas.                                                                   |
| Biblioteca, escritura y trabajo en equipo | La suite E2E cubre creación de libros, secciones, notas, recuperación tras cortes, edición en dos pestañas, revisiones y roles. Revisar el resultado autenticado del PR. La suite de geometría usa datos aislados y sustituye algunos formularios.                                                              |
| Maquetación e importación                 | Hay pruebas de márgenes, folios, títulos, galerías, importación y persistencia. La compilación verificó el cableado de Next.js y TypeScript. El informe de E2E permite localizar el recorrido concreto ante una regresión.                                                                                      |
| Exportación y medios                      | PDF, EPUB y DOCX completaron los cuatro casos de estrés. Se corrigió la descarga de imágenes para verificar cada redirección antes de solicitarla y conservar las redirecciones válidas de la cuenta configurada. La integración real con las credenciales de Cloudinary queda fuera de las pruebas sintéticas. |
| Seguridad de dependencias                 | La auditoría inicial de producción devolvió 1 aviso alto, 8 moderados y 1 bajo. Tras actualizar Next.js, fast-xml-parser y effect, la misma consulta devolvió cero avisos conocidos.                                                                                                                            |
| Base y publicación                        | El Blueprint compila antes de migrar y comprueba la disponibilidad de base y esquema antes de aceptar la instancia. No se añadió una migración. La recuperación completa desde una copia reciente debe medirse en una base aislada de la cuenta de producción.                                                  |
| Lector Android                            | El puente Capacitor registra el lector nativo y la configuración apunta al servicio web. El workflow existente genera un APK debug. La distribución comercial requiere una compilación firmada por el titular y validación de lectura y audio en dispositivo.                                                   |

## Presupuesto y escala

El JavaScript de cliente ocupó 1660 KB de 1953 KB presupuestados. Los estáticos públicos ocuparon 4465 KB de 5859 KB. El escenario de 200 000 palabras, 80 imágenes y 500 notas produjo estos resultados en procesos aislados.

| Formato          | Tiempo | RSS pico |
| ---------------- | -----: | -------: |
| PDF, 799 páginas | 3,13 s | 373,3 MB |
| EPUB             | 3,17 s | 281,5 MB |
| DOCX             | 4,74 s | 261,1 MB |

El presupuesto del benchmark es 384 MB. El PDF dejó unos 11 MB de margen en ese presupuesto. La aplicación atiende la web y genera archivos en el mismo proceso de servicio. El límite de exportación permite un trabajo activo por proceso. La limitación de intentos también reside en memoria por proceso. Antes de ampliar a varias réplicas se necesita coordinación compartida y medir, con concurrencia realista, latencia de guardado, memoria total del servicio y tiempo de exportación. No se contrató infraestructura.

## Evidencia operativa y decisiones pendientes

La ejecución base de E2E registró 104 pruebas aprobadas directamente, un fallo y una prueba intermitente. Verificación, geometría aislada y compilación del APK debug estaban en verde en esa revisión. Los resultados de la revisión corregida están vinculados al PR. La salud de Render, la compilación local y el análisis de dependencias responden a preguntas distintas. Para atribuir el lanzamiento se requiere identificar la versión servida tras la integración. Las cuentas de proveedores, restauración real y firma Android requieren acceso del titular.

## Validación externa de archivos

EPUBCheck 5.4.0 abrió el EPUB de muestra sin errores ni advertencias. LibreOffice abrió el DOCX y conservó los 21 textos esperados en tres páginas. PDF.js confirmó que las once páginas de la vista previa coincidían con el PDF. Un segundo validador de PDF fallaba porque generaba únicamente la primera sección, que ahora contiene los créditos. Se corrigió la generación de su muestra para recorrer todas las secciones y se añadió esta comprobación al flujo de CI. PDF.js leyó las cinco páginas de la muestra corregida y encontró la frase esperada. La suite local finalizó con 1274 pruebas unitarias aprobadas.
