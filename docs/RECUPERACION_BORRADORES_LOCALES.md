# Respaldo de borradores locales y reversión

Esta guía es una medida de recuperación por sección, no una copia completa del
servicio ni una validación de lanzamiento. Los borradores están en el navegador
de cada persona y perfil; el servidor no puede hacer este respaldo por ellas.

## Antes de una reversión

1. Coordinar con quienes tengan trabajo pendiente. Guardar o respaldar en cada
   navegador y perfil utilizado. Cerrar las demás pestañas o esperar a que hayan
   guardado en el equipo antes de preparar una copia: los cambios que todavía
   estén solo en memoria de otra pestaña no aparecerán.
2. En cada sección, abrir **Respaldo de borradores de esta sección** y elegir
   **Descargar respaldo local**. El archivo incluye documentos completos, con
   formato y elementos; contiene texto privado y debe custodiarse como tal.
3. Si el aviso indica **respaldo parcial**, IndexedDB no pudo leerse: solo se
   incluyó lo disponible en esa pestaña y podrían faltar versiones. Mantener esa
   pestaña abierta y resolver el almacenamiento antes de considerarlo completo.
4. Verificar que se han protegido todas las secciones y perfiles pertinentes.
   Una sola descarga no cubre otros libros, cuentas, dispositivos o sesiones.

## Después de recuperar una versión compatible

En la **misma cuenta, libro y sección**, abrir el panel y elegir **Importar
respaldo local**. La importación valida el formato del archivo y agrega versiones
nuevas sin reemplazar las existentes; si la transacción falla, no agrega ninguna.
Los datos dañados o mayores al límite del editor se conservan en el respaldo,
pero se avisa que necesitan reparación y no se garantiza que puedan abrirse.
Guardar cualquier edición actual antes de volver a abrir la sección para revisar
las versiones importadas. Un respaldo parcial sigue siendo parcial al importarlo.

**Límite de reversión:** las versiones anteriores que solo buscan la clave
histórica no descubren automáticamente los borradores guardados por editor y
no incluyen este importador. No prometer que una reversión a ese código permitirá
recuperarlos. Antes de lanzar hay que preparar y ensayar una versión de recuperación
compatible, junto con la reversión de la base de datos y el despliegue. El límite
de cada archivo es de 50 MB y 1000 versiones; si se supera, no se crea una copia
que el importador no pueda abrir.

No se eliminan borradores ni marcas de orden automáticamente. La política de
cuota, retención y eliminación segura de versiones locales sigue pendiente.
