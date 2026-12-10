# Remediación del 10 de diciembre de 2026

Este documento registra un **avance**, no certifica el cierre de la auditoría.
La fotografía de referencia para este informe es `9ec25cd`; el estado de los
PR y de CI puede haber cambiado después de esa revisión. Los cambios de los
PR #121, #122 y #123 se reúnen en una rama posterior, pendiente de validación.

| Hallazgo                    | Cambio y evidencia                                                                                          | Estado en la fotografía                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1.1 Enlaces del manuscrito  | PR #112; CI verde y tres pasadas locales completas de 106 pruebas con PostgreSQL 17 y Chromium 153.         | Fusionado; verificación completa pendiente                         |
| 1.2 Retención               | PR #113; comprobadas cuatro combinaciones de secretos presentes y ausentes.                                 | Fusionado; configuración de secretos y ejecución manual pendientes |
| 1.3 Dependencias            | PR #114; cross-spawn 7.1.1 y glob 14.0.6. Las versiones propuestas originalmente tienen avisos posteriores. | Fusionado; comprobar CI en main y compatibilidad completa          |
| 2.5 Auditoría de desarrollo | PR #118; añade el resultado al resumen de Actions y conserva el bloqueo de producción.                      | Fusionado; comprobar una ejecución del workflow                    |
| 3.1–3.2 Caché y permisos    | PR #115; pruebas de rutas nuevas y descarga con rol degradado, CI verde en el PR.                           | Fusionado; comprobar CI y despliegue de main                       |
| 3.3 Límite de memoria       | PR #119; prueba de saturación con 10.000 entradas.                                                          | Fusionado; CI y validación operativa pendientes                    |
| 3.4 Health check            | PR #116; `/api/health` en el blueprint, con `/api/health/ready` para diagnóstico.                           | Fusionado; ajustar el servicio existente y validar producción      |
| 3.6 Política de seguridad   | PR #120.                                                                                                    | Fusionado; confirmar canal privado, correo y plazos                |
| 4.1–4.3 Lector Android      | PR #117; CI compiló y comprobó el APK release sin firmar.                                                   | Fusionado; prueba manual de voz y cola pendiente                   |
| 2.2 PDF.js                  | PR #121; el lector externo validó un PDF generado y LibreOffice abrió el DOCX.                              | Pendiente CI y EPUBCheck                                           |
| 3.5 Tipos de yauzl          | PR #122; tipos y formato comprobados.                                                                       | Pendiente reconciliar lockfile y CI                                |
| 2.3 css-what                | PR #123; 16 pruebas de importación y auditoría de producción sin avisos en una rama de evaluación.          | Pendiente compatibilidad completa y reconciliar lockfile           |

## Riesgos y comprobaciones pendientes

- La ejecución E2E local usa Chromium 153 y PostgreSQL temporal, con una
  configuración adaptada al entorno; no es idéntica al comando con Docker ni
  al Chromium descargado por CI. Falta comprobar la ejecución del comando original con Docker y CI en main.
- Tras tres pasadas locales correctas, el caso del enlace volvió a fallar en
  otra ejecución. Se reprodujo una carrera compatible al abrir el diálogo
  inmediatamente después de cambiar la selección: la prueba falló antes de
  leer la selección visible y pasó con la corrección. La batería completa de
  la rama corregida y CI siguen pendientes de confirmación.
- La selección con Mayús+Inicio también podía quedar vacía al cambiar el
  ajuste visual de línea. La prueba selecciona ahora exactamente el texto
  escrito y comprueba que el navegador conserva esa selección.
- En CI apareció otra intermitencia en el resaltado de búsqueda de
  `estudio-editorial.spec.ts`; pasó en el reintento, pero sigue sin causa
  confirmada. Pasó 20 repeticiones locales con Chromium 153, que no descartan
  una carrera infrecuente. No se han relajado reintentos ni `failOnFlakyTests`.
- Al saturarse el limitador, se rechazan claves nuevas temporalmente en vez de
  expulsar ventanas activas; esto evita reiniciar límites de otros usuarios,
  pero reduce disponibilidad durante una saturación.
- La auditoría de producción del árbol anterior a la evaluación de css-what
  notificó tres avisos moderados: GHSA-4x64-245j-54h4,
  GHSA-2xp8-p559-r942 y GHSA-9j36-46c5-8qff.
- Los bancos de exportación finalizaron dentro de sus presupuestos. El caso
  de esfuerzo de 200.000 palabras y 80 imágenes alcanzó 363,5 MB de RSS por
  proceso; los tiempos superaron los históricos y no prueban ausencia de
  regresión sin comparar las mismas versiones y condiciones de ejecución.
- Siguen pendientes los bloques y criterios no relacionados arriba, incluidos
  los cambios mayores restantes, métricas y documentación, historial de
  secretos, rendimiento de exportación, limpieza de ramas y release. No se ha
  certificado la salud de producción ni ejecutado el flujo de retención real.
