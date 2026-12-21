# Plan de remediación para producción — 11 de diciembre de 2026

Base de la auditoría: `7429b0a0b322d9bc3ae663003b61841e3021867b`. Este plan es una lista de trabajo, no una certificación de lanzamiento. La puesta en producción exige verificar cada condición y la versión desplegada.

## 1. Integridad y seguridad de datos

- [x] Limitar la edición, el borrado y la fijación de notas al usuario y al espacio activo en la lectura y la escritura; comprobar la condición de carrera en las pruebas unitarias.
- [x] Añadir control de versiones a los formularios de mundos, personajes e ideas generales. Las pruebas con dos pestañas comprueban guardado, eliminación obsoleta y conservación del texto en conflicto. La planificación vinculada a un libro usa su tablero modular y conserva sus propias verificaciones de versión.
- [x] Coordinar la aprobación con la creación y reapertura de comentarios mediante bloqueo por libro; las pruebas concurrentes usan PostgreSQL. Para comentar después de aprobar, primero hay que devolver el libro a escritura. Las transiciones de revisión rechazan estados obsoletos.
- [ ] Ensayar la migración de versiones sobre una copia representativa de los datos reales y verificar la recuperación ante conflictos con varios usuarios y redes intermitentes.
- [x] Impedir que el selector general marque un libro como completo sin pasar por la aprobación editorial; rechazar cambios de estado si el valor leído ya cambió.
- [ ] Definir para las acciones críticas la garantía de registro de auditoría, el mecanismo transaccional o de entrega y las alertas ante fallo.
- [ ] Definir la política de borradores en equipos compartidos; probar cuota llena, desconexión, cierre de pestaña y revocación de acceso sin eliminar cambios pendientes.

## 2. Fidelidad y conservación editorial

- [x] Conservar imágenes de la página legal en EPUB y DOCX, y referencias en formatos de texto; comprobar el archivo generado para cada formato cubierto.
- [x] Corregir el diagnóstico de imágenes de HTML, Markdown y TXT.
- [x] Detectar cuando un logotipo de una página legal automática activa no se puede recuperar en PDF, EPUB y DOCX; respetar las páginas desactivadas o manuales y las referencias de texto. Mantener el logo fijado en la instantánea al reproducir una exportación.
- [ ] Definir una solución de archivo inmutable para las ediciones finales, incluidos archivos, huellas, recursos externos y retención. Evaluar trabajos históricos y cambios de versión del generador.
- [x] Verificar la huella guardada antes de entregar una exportación regenerada y permitir solicitar una copia nueva sin alterar el trabajo anterior. Los trabajos antiguos sin huella verificable requieren una copia nueva; esto no conserva los archivos originales.
- [ ] Ejecutar pruebas externas de importación y exportación con libros representativos, imágenes, fuentes, idiomas, formatos y especificaciones de imprenta.

## 3. Despliegue y operación

- [x] Ejecutar la auditoría de dependencias de producción también en PR y cambios de `main`, con el umbral existente para avisos altos.
- [ ] Acordar tratamiento de avisos moderados, dependencias de desarrollo y lockfiles secundarios; volver a auditar el commit candidato antes de publicar.
- [ ] Verificar copias de PostgreSQL y Cloudinary mediante restauración aislada; documentar responsables, pérdida máxima y tiempo de recuperación.
- [ ] Verificar configuración y versión efectivamente desplegadas, migraciones, reversión y compatibilidad de esquemas.
- [ ] Validar la topología real; sustituir límites y reserva de exportación por coordinación compartida antes de usar varios procesos o réplicas.
- [ ] Probar carga representativa, memoria, reinicio, monitorización, alertas, límites y costos.
- [ ] Revisar MFA para cuentas privilegiadas, recuperación, bajas, permisos de proveedores e historial de secretos.
- [ ] Revisar la configuración real del workflow de retención y ejecutar primero una simulación. El cron y la ejecución manual usan simulación por defecto; solo la ejecución manual permite borrado explícito. La limpieza automática requiere una decisión posterior a verificar la configuración real. El comando rechaza opciones desconocidas para evitar borrados por errores al escribir `--dry-run`.
- [ ] Si se distribuye Android, validar firma, instalación y lectura de voz en dispositivos reales.

## 4. Criterio de cierre

La rama requiere pruebas unitarias, análisis, tipos y compilación; los recorridos E2E y las pruebas de concurrencia deben ejecutarse en una base desechable. Las tareas operativas requieren evidencia del entorno correspondiente. Los puntos pendientes siguen abiertos aunque CI pase. El lanzamiento necesita una decisión explícita sobre cualquier riesgo residual.
