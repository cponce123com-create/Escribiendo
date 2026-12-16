# Buscar y reemplazar

Herramienta por libro, en `/books/<bookId>/search-replace`, accesible desde la
ficha del libro. Sirve para renombrar personajes, corregir erratas repetidas o
cambiar una expresión en todo el manuscrito con revisión previa.

## Alcance

- El panel lateral del editor usa el mismo código (`lib/books/manuscript-search.ts`),
  así que encuentra y cambia exactamente lo mismo.
- Recorre **todas las secciones** del libro, en orden de lectura, y busca en el texto
  tal como se lee: una frase con una palabra en cursiva también se encuentra. Lo
  nuevo toma el formato de la primera letra sustituida. La estructura, las marcas (negrita, cursiva, enlaces) y los atributos
  (notas al pie, imágenes, notas al margen) quedan intactos.
- La búsqueda es **siempre literal**. Se retiró el modo regex (AUD-01) porque
  una expresión con retroceso catastrófico podía bloquear la única instancia.
  No se añade un motor nativo/worker ni dependencias; las solicitudes antiguas
  con `regex: true` se rechazan en búsqueda y reemplazo antes de leer el manuscrito.
  El reemplazo inserta `$1` literalmente.
- Opciones: distinguir mayúsculas y palabra completa (con límites Unicode, así
  que «Ana» no coincide dentro de «Anabel»).
- No hay límite de coincidencias: se cambian todas o ninguna.

## Seguridad

- Permiso `section:update`.
- El reemplazo se calcula en el servidor: no se confía en el recuento del
  cliente.
- Cada sección modificada guarda una **revisión manual** (`reason: MANUAL`) con
  su contenido y el nuevo recuento de palabras.
- El reemplazo bloquea el libro y lee el texto en ese momento, dentro de una sola
  transacción: nunca trabaja sobre una versión vieja ni deja el libro a medias.
- Un libro aprobado no se modifica: antes hay que devolverlo a escritura.
- Se registra en la auditoría como `BOOK_SEARCH_REPLACE` con consulta, reemplazo,
  opciones, secciones y número de cambios.

## Flujo

1. Escribir la búsqueda y pulsar «Buscar».
2. Revisar las coincidencias por sección, con extractos y enlace a cada sección.
3. Escribir el reemplazo, marcar la confirmación y pulsar «Reemplazar N
   coincidencias».
4. Si hace falta deshacer, restaurar la revisión desde el historial de cada
   sección.
