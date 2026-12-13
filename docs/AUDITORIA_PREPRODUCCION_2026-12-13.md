# Auditoría web del 13 de diciembre de 2026

**Decisión provisional — aplazar el lanzamiento.** Base revisada `2425dbc`. El estado de la rama no demuestra qué versión atiende el dominio público.

## Hallazgos

- El 13 de diciembre a las 08:29:00 UTC, la [sonda pública](https://escribiendo-6ypc.onrender.com/api/health/ready) indicó que la base estaba inaccesible y el esquema desactualizado. A las 08:29:24 ambos respondían bien. Dos muestras no determinan la duración ni la causa. Antes de esta corrección, una consulta omitida o fallida también producía `outdated`. La nueva respuesta distingue `unchecked` y `unavailable`, mantiene el HTTP 503 y reserva `outdated` para columnas ausentes.
- La [prueba de capacidad](https://github.com/cponce123com-create/Escribiendo/actions/runs/49084834055) del PR anterior intentaba escribir durante la carga del editor. Se espera a que pueda editarse y se elige el formato antes de descargar. La [prueba de escritorio](https://github.com/cponce123com-create/Escribiendo/actions/runs/49084834176) dependía de que React ya escuchara cambios. Ahora provoca un cambio explícito en cada intento y comprueba la persistencia.
- La compilación de producción y la comprobación de migraciones pasaron localmente. Se probaron PostgreSQL y Chromium con datos sintéticos. En 320, 390, 768 y 1366 px se comprobó el recorrido de creación, edición, orden y exportación en ambos temas. Se verificaron 128 guardados y cinco capítulos adicionales. Tras restaurar una copia física local con PostgreSQL detenido, se abrió el libro y se descargó el texto. Esta prueba no acredita la recuperación de datos reales.

## Capacidad local

PDF digital de 100 capítulos y 200 000 palabras. Cuatro guardados por autor en cada escenario. Las mediciones de memoria corresponden al proceso Next.js en una misma ejecución y pueden incluir memoria retenida de escenarios previos.

| Autores | p95 sin PDF | p95 con PDF | Pico RSS sin PDF | Pico RSS con PDF |
| ------: | ----------: | ----------: | ---------------: | ---------------: |
|       1 |      135 ms |      836 ms |          241 MiB |          422 MiB |
|       5 |      199 ms |      857 ms |          431 MiB |          523 MiB |
|      10 |      512 ms |      925 ms |          561 MiB |          588 MiB |

Con diez autores el PDF tardó 1,60 s. Antes de admitir esa carga, repetir con el límite real de memoria y observar reinicios, latencia y errores. Si el margen es insuficiente, limitar las exportaciones simultáneas o aislar su ejecución.

## Validación para publicar

- [ ] Confirmar los resultados de GitHub Actions del commit candidato, incluida la comparación de datos con pg_dump y pg_restore.
- [ ] Identificar servicio, revisión activa, base asociada y límites de recursos. Consultar los registros de la incidencia y repetir la sonda después de inactividad.
- [ ] Verificar una copia reciente, restaurarla en una base aislada y registrar el tiempo y la integridad. Identificar la revisión anterior compatible para revertir.
- [ ] En el entorno candidato, con una cuenta de prueba, guardar y recargar un manuscrito, maquetarlo, descargar PDF y EPUB y comprobar el contenido. Repetir tras publicar y vigilar respuestas 503 y consumo de memoria.

Ver la [guía de despliegue](DEPLOYMENT.md).
