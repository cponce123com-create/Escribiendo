# Pruebas

Este documento explica cómo se verifica ESCRIBIENDO, qué cubre cada nivel de
pruebas y qué queda sin cubrir en la Fase 1.

## Resumen

| Nivel             | Herramienta          | Qué cubre                                                | Base de datos  |
| ----------------- | -------------------- | -------------------------------------------------------- | -------------- |
| Unitario          | Vitest               | Funciones puras: validaciones, tokens, políticas, firmas | No             |
| Esquema           | Prisma Migrate + SQL | Restricciones, índices y trigger de la base              | Sí, desechable |
| Extremo a extremo | Playwright           | Flujos reales en un navegador                            | Sí, desechable |

Los tres niveles se ejecutan contra código real. No hay mocks que oculten
fallos de integración ni datos de demostración.

---

## 1. Requisitos

- Node.js 24.20.0 y pnpm 12.14.0.
- Una base PostgreSQL 16 o superior para desarrollo y para las pruebas de
  extremo a extremo.
- Para las pruebas E2E, el navegador de Playwright:

  ```bash
  pnpm exec playwright install chromium
  ```

### `NODE_ENV` en el entorno local

`next build` fija `NODE_ENV=production` por su cuenta, pero **no sobrescribe** una
variable ya exportada. Si el shell tiene `NODE_ENV=development`, la compilación
falla al prerenderizar `/_global-error` con `Cannot read properties of null
(reading 'useContext')`: React resuelve su build de desarrollo en un chunk que
espera el de producción. La pista es el aviso «non-standard NODE_ENV value» al
inicio del build.

`pnpm build` fija `NODE_ENV=production` explícitamente, así que es seguro aunque
el shell lo exporte. La precaución solo aplica si se invoca `next build` a mano
o si el `.env` define `NODE_ENV` (el archivo de ejemplo ya no lo hace):

```bash
echo $NODE_ENV          # puede estar vacío o valer development
pnpm build              # correcto: el script fija production
env -u NODE_ENV pnpm --filter @escribiendo/web build
```

En CI no ocurre porque la variable no está definida en el runner.

---

## 2. Pruebas unitarias

```bash
pnpm test           # Vitest
pnpm test:coverage  # Vitest con cobertura v8 y umbrales (60% líneas/sentencias/funciones, 50% ramas)
```

Vitest recorre `apps/**/*.test.ts`, `packages/**/*.test.ts` y
`scripts/**/*.test.ts`. No necesita base de datos ni navegador.

Resultado vigente: **1.140 pruebas en 151 archivos** (29 de octubre de 2026).
Cobertura actual (Fases 1 a 3):

| Archivo                                                   | Qué verifica                                                                                                                                                                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/lib/env-schema.test.ts`                     | Validación del entorno: variables vacías tratadas como ausentes, `DATABASE_URL` obligatoria y de PostgreSQL, longitud mínima de `SETUP_TOKEN`, valores por defecto, y la regla «todo o nada» de Cloudinary.                   |
| `apps/web/src/lib/auth/database-state.test.ts`            | Clasificación de los fallos de base de datos: `P2021`/`P2022` como «faltan migraciones», `P1000`/`P1001` y los errores de inicialización como «no hay conexión», y lectura del código de error.                               |
| `apps/web/src/lib/auth/password.test.ts`                  | Formato Argon2id, verificación correcta e incorrecta, necesidad de rehash y longitud máxima de la contraseña.                                                                                                                 |
| `apps/web/src/lib/auth/tokens.test.ts`                    | Generación de tokens opacos, hash SHA-256 determinista y comparación en tiempo constante.                                                                                                                                     |
| `apps/web/src/lib/auth/identity.test.ts`                  | Detección de contraseñas que contienen la identidad y normalización de nombres para el espacio de trabajo.                                                                                                                    |
| `apps/web/src/lib/security/origin-policy.test.ts`         | Resolución del origen esperado y comparación de orígenes.                                                                                                                                                                     |
| `apps/web/src/lib/cloudinary/signature.test.ts`           | Serialización y firma SHA-1 con el orden y las exclusiones que exige Cloudinary.                                                                                                                                              |
| `apps/web/src/lib/books/permissions.test.ts`              | Quién puede crear, editar, eliminar, aprobar y comentar según el rol del espacio de trabajo.                                                                                                                                  |
| `apps/web/src/lib/books/status.test.ts`                   | Transiciones de estado permitidas del libro y rechazo de los saltos no contemplados.                                                                                                                                          |
| `apps/web/src/lib/books/progress.test.ts`                 | Recuento de palabras y progreso derivados del contenido.                                                                                                                                                                      |
| `apps/web/src/lib/books/section-tree.test.ts`             | Aplanado del árbol de secciones para la navegación y las exportaciones.                                                                                                                                                       |
| `apps/web/src/lib/writing/stats.test.ts`                  | Palabras escritas por día a partir del historial de revisiones, resumen del periodo y progreso de un objetivo.                                                                                                                |
| `packages/shared/src/validation.test.ts`                  | Esquemas compartidos: correo, nombre, política de contraseñas y token de instalación.                                                                                                                                         |
| `packages/shared/src/redaction.test.ts`                   | Limpieza de credenciales en los mensajes que van al log: URL con usuario y contraseña, tokens de GitHub y textos sin secretos.                                                                                                |
| `packages/book-schema/src/tiptap.test.ts`                 | Normalización y validación del documento Tiptap.                                                                                                                                                                              |
| `packages/book-schema/src/diff.test.ts`                   | Comparación de revisiones por palabras: texto idéntico, palabras añadidas y eliminadas, reconstrucción del original y del nuevo, y sustitución completa por encima del límite.                                                |
| `packages/editorial-engine/src/measure.test.ts`           | Medición del texto: anchos por tipo de carácter, reparto en líneas, palabras que desbordan la caja y guionado por guion.                                                                                                      |
| `packages/editorial-engine/src/pagination.test.ts`        | Composición en páginas: reparto del texto, medidor real, párrafos que ocupan más de una página, aperturas de capítulo en página par, viudas, huérfanas, folios, encabezados, títulos editoriales y un libro de 120 capítulos. |
| `packages/editorial-engine/src/layout-validation.test.ts` | Validación de la geometría de página y de los formatos.                                                                                                                                                                       |
| `packages/export-engine/src/pdf.test.ts`                  | Escritura de PDF: cabecera, objetos, fuentes estándar de reserva, escapado del texto, metadatos, cajas de recorte y sangre, marcas de corte, espaciado entre caracteres, marcadores de navegación y reproducibilidad.         |
| `packages/export-engine/src/pdf-fonts.test.ts`            | Fuentes TrueType: lectura de `cmap`/`hmtx`, signos del español, carácter ausente, objetos `Type0`/`FontFile2`/`ToUnicode`, caras usadas y determinismo.                                                                       |
| `packages/export-engine/src/zip.test.ts`                  | ZIP: firma, entradas sin comprimir, nombres, CRC-32 de referencia y la entrada `mimetype` colocada en primer lugar.                                                                                                           |
| `packages/export-engine/src/epub.test.ts`                 | EPUB 3: entradas del paquete, `mimetype` en primer lugar, manifiesto, spine, jerarquía de navegación, exclusión de secciones ocultas, estilos, XML escapado y reproducibilidad.                                               |
| `apps/web/src/lib/layout/blocks.test.ts`                  | Conversión de Tiptap a bloques: título editorial, deduplicación con encabezados equivalentes, etiqueta y número correlativo, visibilidad, notas, imágenes y saltos.                                                           |
| `apps/web/src/lib/export/pdf-pages.test.ts`               | Puente vista previa → PDF: cada línea conserva su texto y su línea base, encabezados, marcadores del índice y espaciado entre caracteres.                                                                                     |
| `apps/web/src/lib/editor/sync.test.ts`                    | Máquina de estados de la sincronización: transiciones, espera de reintento creciente, cuándo toca sincronizar y la invariante «no se dice «guardado» mientras no lo está».                                                    |
| `apps/web/src/lib/editor/drafts.test.ts`                  | Almacén de borradores locales: guardar, recuperar, borrar, listar, aislar por cuenta y funcionar sin IndexedDB.                                                                                                               |

---

## 3. Comprobación del esquema de la base de datos

Las restricciones no se pueden comprobar con pruebas unitarias: viven en
PostgreSQL. La migración inicial las crea y se verifican directamente.

```bash
# 1. Aplicar la migración sobre una base desechable
pnpm db:migrate

# 2. Comprobar que existen las restricciones y el trigger
psql "$DIRECT_URL" -c "\d+ section_revisions"
psql "$DIRECT_URL" -c "SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace;"
```

`pnpm db:status` es la comprobación de solo lectura que resume el estado de
la base: conexión, tablas, migraciones aplicadas y cuentas. Es el comando que
hay que ejecutar antes y después de migrar, y el que diagnostica un
despliegue con la base sin esquema.

Verificaciones realizadas en las Fases 1 a 3 contra PostgreSQL 17.7:

| Comprobación                                                                                                                                                                                                 | Resultado                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| 18 tablas de la aplicación + `_prisma_migrations`                                                                                                                                                            | Correcto                        |
| 14 restricciones `CHECK` (recuentos no negativos, progreso 0–100, geometría positiva, versión ≥ 1, objetivo de palabras positivo, periodo con sentido, comentario con texto, estado y resolución coherentes) | Correcto                        |
| 15 índices únicos, incluidos 3 parciales (`book_editions_one_default_per_book_key`, `layout_profiles_one_default_per_workspace_key`, `editorial_templates_system_slug_key`)                                  | Correcto                        |
| Trigger `section_revisions_immutable` que rechaza `UPDATE`                                                                                                                                                   | Correcto                        |
| `UPDATE` sobre una revisión de sección                                                                                                                                                                       | Rechazado por el trigger        |
| `wordCount` negativo, `writingProgress` 150, versión 0, dimensiones 0                                                                                                                                        | Rechazado por `CHECK`           |
| Objetivo de palabras negativo o cero                                                                                                                                                                         | Rechazado por `CHECK`           |
| Periodo de objetivo invertido (`periodEnd` anterior a `periodStart`)                                                                                                                                         | Rechazado por `CHECK`           |
| Comentario editorial con el cuerpo vacío                                                                                                                                                                     | Rechazado por `CHECK`           |
| Comentario marcado como resuelto sin fecha de resolución                                                                                                                                                     | Rechazado por `CHECK`           |
| Dos ediciones por defecto en el mismo libro                                                                                                                                                                  | Rechazado por el índice parcial |
| Correo duplicado                                                                                                                                                                                             | Rechazado por `UNIQUE`          |
| Una sola edición por defecto                                                                                                                                                                                 | Aceptado                        |
| Objetivo de palabras válido y comentario resuelto con fecha                                                                                                                                                  | Aceptado                        |

---

## 4. Pruebas de extremo a extremo

```bash
pnpm test:e2e
```

### 4.1 Cómo funciona

1. `pnpm test:e2e` levanta PostgreSQL 17 aislado con `compose.e2e.yaml` en el
   puerto local 55432. Requiere Docker Desktop o Docker Engine con Compose.
2. El comando genera un token de instalación temporal, aplica las migraciones,
   compila la aplicación y arranca el servidor de producción en el puerto 3100.
3. La preparación global (`tests/e2e/global-setup.ts`) **vacía todas las
   tablas** de esa base temporal, de modo que la instalación inicial vuelva a
   estar disponible y el flujo sea reproducible.
4. El proyecto de preparación (`tests/e2e/auth.setup.ts`) crea la cuenta de
   pruebas y guarda la sesión en disco; el resto de pruebas la reutiliza.
5. Se ejecutan las pruebas en serie y con un único worker: comparten una sola
   base de datos desechable.
6. Al terminar, incluso si falla una prueba, Docker Compose elimina el
   contenedor y sus datos. No hace falta editar `.env` ni configurar a mano el
   token E2E.

**Por qué la compilación de producción y no el servidor de desarrollo**: en
desarrollo, las herramientas de Next.js 16 aplican estilos en línea que la CSP
estricta bloquea, y el bloqueo provoca recargas continuas del navegador que
hacen fallar las pruebas de forma intermitente. Además, el «fast refresh»
vuelve a renderizar los componentes mientras una prueba los está usando. Con
la compilación de producción se comprueba además la política de seguridad
real.

Por la misma razón, la CSP permite `style-src 'unsafe-inline'` **solo en
desarrollo**; en producción se mantiene la política estricta, que es la que
verifican las pruebas.

### 4.2 Salvaguarda de la base de datos

La preparación global **borra datos**. Antes de tocar nada comprueba que el
nombre de la base contiene `test`:

```text
Se aborta: la base de datos «escribiendo» no parece de pruebas.
Las pruebas de extremo a extremo borran todas las tablas.
```

Si la base es realmente desechable pero no contiene «test» en el nombre,
puede anularse la comprobación con `E2E_ALLOW_NON_TEST_DATABASE=1`. No se
recomienda.

### 4.3 Variables de entorno

La ejecución local crea `DATABASE_URL`, `DIRECT_URL` y `E2E_SETUP_TOKEN` por
su cuenta. Para la ejecución en otro entorno, como CI, se mantienen estas
variables:

| Variable                     | Obligatoria | Descripción                                                                      |
| ---------------------------- | ----------- | -------------------------------------------------------------------------------- |
| `DATABASE_URL`               | Sí          | Base desechable de pruebas.                                                      |
| `E2E_SETUP_TOKEN`            | Sí          | Token de instalación de al menos 32 caracteres; CI lo configura automáticamente. |
| `E2E_USER_EMAIL`             | No          | Correo de la cuenta de pruebas. Por defecto `e2e@ejemplo.local`.                 |
| `E2E_USER_PASSWORD`          | No          | Contraseña de la cuenta de pruebas.                                              |
| `PLAYWRIGHT_BASE_URL`        | No          | Si se define, Playwright no arranca su propio servidor.                          |
| `PLAYWRIGHT_SKIP_WEB_SERVER` | No          | Igual que el anterior, para servidores ya levantados.                            |

### 4.4 Qué cubren

`tests/e2e/auth.setup.ts` (preparación): crea la cuenta de pruebas mediante la
ruta de instalación y guarda la sesión compartida.

`tests/e2e/auth.spec.ts` (flujo de acceso):

- La instalación inicial muestra el formulario y crea la primera cuenta.
- La cookie de sesión es `HttpOnly`, `SameSite=Lax` y `Path=/`, y el token de
  instalación no aparece en el HTML.
- El perfil se actualiza y el cambio persiste.
- La contraseña se cambia y la sesión sigue activa.
- El cambio de contraseña rechaza una contraseña que contiene la identidad de
  la cuenta.
- Cerrar sesión invalida el acceso al panel.
- El acceso con credenciales incorrectas no revela si la cuenta existe.
- El acceso con la contraseña nueva funciona.
- `/setup` queda deshabilitada cuando ya existe una cuenta.
- Con sesión, la firma de Cloudinary responde `503` porque no está
  configurada, y la respuesta no contiene el secreto.

`tests/e2e/biblioteca.spec.ts` (biblioteca y manuscritos):

- La biblioteca vacía ofrece crear el primer libro.
- Un libro se crea con sus metadatos y aparece en la biblioteca.
- El buscador filtra la biblioteca.
- Se añade una sección y se abre su editor.
- El manuscrito se guarda y crea una revisión.
- El libro refleja las palabras y el progreso.
- Una segunda versión se añade al historial.
- Restaurar una revisión crea una versión nueva sin alterar la anterior.
- El estado del libro cambia según las transiciones permitidas.
- El estado no puede saltar de borrador a completo.

`tests/e2e/security.spec.ts` (capa de seguridad):

- `/api/health` y `/api/health/ready` responden `200` y `database: "ok"`.
- La CSP incluye un nonce, `object-src 'none'`, `frame-ancestors 'none'`,
  `base-uri 'self'`, `form-action 'self'` y **no** usa `'unsafe-inline'`.
- Se envían `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` y
  `X-Request-ID`.
- El acceso declara `noindex, nofollow, nocache` y `robots.txt` bloquea el
  rastreo salvo en la portada pública y sus recursos.
- Una ruta privada sin sesión no entrega contenido privado y acaba en
  `/login`.
- La firma de Cloudinary exige sesión (`401`) y rechaza un origen ajeno
  (`403`).

`tests/e2e/writing.spec.ts` (escritura asistida). El archivo es autocontenido:
crea su propio libro y su propia sección, de modo que puede ejecutarse en
solitario:

- Se crea un libro y una sección para trabajar sobre ellos.
- Una nota se crea, aparece en el libro y se puede eliminar.
- Las notas se listan en la página propia.
- Se define un objetivo y aparece con su progreso.
- Las estadísticas muestran las palabras escritas.
- Las preferencias de escritura se ajustan y se recuerdan tras recargar.
- Un comentario se publica y aparece sin resolver.
- Un comentario se resuelve y pasa al historial.
- El libro se envía a revisión y se aprueba sin comentarios abiertos.
- El historial muestra dos revisiones y permite compararlas.

`tests/e2e/maquetacion.spec.ts` (maquetación). El archivo es autocontenido:
crea su propio libro y su propia sección, de modo que puede ejecutarse en
solitario:

- Se crea un libro y una sección para maquetar.
- La maquetación ofrece crear un perfil de página.
- Un perfil de página se crea con su geometría.
- Una geometría imposible se rechaza con un motivo claro.
- El perfil creado se puede editar.
- Se aplica la maqueta al libro.
- La vista previa paginada compone las páginas del manuscrito.
- La vista previa declara que usa las métricas reales de la fuente.
- La vista previa muestra el folio y el encabezado de página.
- La página se dibuja a escala real y respeta los márgenes.

`tests/e2e/exportacion.spec.ts` (exportación). El archivo es autocontenido:
crea su propio libro, su sección y su perfil de página:

- Se crea un libro con una sección para exportar.
- Sin maquetación, el PDF no se puede generar y se explica.
- Se crea un perfil de página para poder componer el PDF.
- El PDF digital se genera y se descarga.
- El PDF de imprenta lleva sangrado y marcas de corte.
- El EPUB se genera y se descarga.
- El archivo descargado es un EPUB válido.
- Pedir dos veces la misma exportación reutiliza el trabajo.
- El DOCX generado es un paquete de Word.
- El PDF conserva la tipografía española y su texto se extrae con `ToUnicode`.
- Una descarga sin firma se rechaza.

`tests/e2e/manuscrito.spec.ts` cubre la resiliencia del manuscrito, los
controles de imagen y la inserción, numeración, guardado y persistencia de una
nota al pie. `tests/e2e/equipo.spec.ts` cubre equipo y gobernanza. Los
escenarios están descritos en [RECOVERY_TESTS.md](RECOVERY_TESTS.md) y en el
ROADMAP.

### 4.5 Resultados obtenidos

```text
Running 80 tests using 1 worker
80 passed (4.6m)
```

Las 81 pruebas incluyen la preparación de la cuenta de pruebas. La suite se ha
ejecutado de forma repetida con resultado completo en todas las ejecuciones,
contra PostgreSQL 17.7 local y contra la **compilación de producción** (no el
servidor de desarrollo). En producción, el mismo flujo de instalación, acceso y
panel se verificó además en el despliegue real de Neon.

Los archivos se ejecutan por orden alfabético sobre la misma base de datos,
que se vacía una sola vez al principio de la ejecución. Por eso el archivo de
la biblioteca se llama `biblioteca.spec.ts` y va antes que los demás: la
biblioteca necesita empezar vacía. Los nombres siguen el orden de las fases,
para que añadir una fase nueva no rompa el orden por sorpresa.

### 4.6 Accesibilidad

`tests/e2e/accesibilidad.spec.ts` pasa axe-core por las páginas principales
(login, panel, biblioteca, alta de libro, notas, estadísticas, equipo y cuenta)
y `tests/e2e/manuscrito.spec.ts` y `tests/e2e/maquetacion.spec.ts` lo pasan por
el editor, la ficha del libro y la vista previa paginada. La suite **falla** si
aparece una infracción grave o crítica; los avisos se anotan en el informe sin
romper la ejecución.

La auditoría encontró tres fallos reales que ya están corregidos: el editor no
tenía nombre accesible, los campos de imagen ocultos no tenían etiqueta y el
encabezado de página de la vista previa no cumplía el contraste.

### 4.7 Recuperación de contraseña por CLI

`pnpm admin:password-reset` escribe en la base de datos, así que se verifica
por separado contra una base de pruebas:

```bash
pnpm admin:password-reset -- e2e@ejemplo.local --ttl-minutes=30 --revoke-sessions
```

Comprobaciones realizadas:

| Comprobación                                           | Resultado                          |
| ------------------------------------------------------ | ---------------------------------- |
| Enlace emitido con el token en claro, una sola vez     | Correcto                           |
| El token en claro **no** aparece en la base de datos   | 0 coincidencias                    |
| Lo que se almacena es el SHA-256 del token             | 64 caracteres hexadecimales        |
| Token vigente y sin usar                               | Correcto                           |
| Registro en `audit_logs` con la acción y los metadatos | `AUTH_PASSWORD_RESET_ISSUED_CLI`   |
| `--revoke-sessions` cierra las sesiones del usuario    | 8 de 8 revocadas                   |
| Cuenta inexistente                                     | Error explícito, sin escribir nada |

---

## 5. Comprobaciones manuales y de despliegue

Estas comprobaciones no se automatizan porque dependen del proveedor:

```bash
# Tras desplegar en Render
curl -i https://tu-servicio.onrender.com/api/health
curl -i https://tu-servicio.onrender.com/api/health/ready
curl -i https://tu-servicio.onrender.com/robots.txt
```

En el navegador, con la cuenta ya creada:

- `/login` carga con estilos y con el tema claro y oscuro.
- `/setup` redirige a `/login` si ya existe una cuenta.
- El formulario de login rechaza credenciales incorrectas sin filtrar si la
  cuenta existe.
- `/account` permite cambiar la contraseña y revocar las otras sesiones.
- La consola del navegador no muestra errores de CSP.

---

## 6. Cómo se ejecuta todo

```bash
pnpm format:check   # Prettier
pnpm lint           # ESLint
pnpm typecheck      # TypeScript en todos los paquetes, scripts y pruebas
pnpm test           # Vitest
pnpm test:coverage  # Vitest + cobertura v8 (umbrales en vitest.config.ts)
pnpm test:e2e       # Playwright (requiere base de datos desechable)
pnpm build          # Compilación de producción
pnpm bench:export   # Banco de composición y exportación
pnpm stress:export  # Banco de esfuerzo: 200 000 palabras, 80 imágenes y 500 notas
pnpm check:size      # Presupuesto de JavaScript del cliente y estáticos públicos
pnpm verify:preview-pdf # Vista previa y PDF: mismas páginas y mismo texto (necesita scripts/pdfjs)
pnpm validate:epub  # EPUB con EPUBCheck (necesita EPUBCHECK_JAR)
pnpm validate:docx  # DOCX con LibreOffice y pdf.js; DOCX_VALIDATOR permite otro lector
pnpm validate:pdf   # PDF con un lector externo (necesita PDF_VALIDATOR)
pnpm audit          # Escaneo de dependencias
```

### Validación externa de los archivos exportados

Las tres órdenes anteriores solo validan si se les indica la herramienta:

```bash
EPUBCHECK_JAR=ruta\epubcheck.jar JAVA=ruta\java.exe pnpm validate:epub
DOCX_VALIDATOR="pnpm dlx mammoth@1.11.0" pnpm validate:docx
pnpm --dir scripts/pdfjs install
PDF_VALIDATOR="node scripts/pdfjs/valida-pdf.mjs" pnpm validate:pdf
```

Todas devuelven el código 0 cuando la validación pasa, 1 cuando falla y 2
cuando la herramienta no está configurada (en ese caso no se ha validado
nada y el script lo dice). La prueba de extremo a extremo «el archivo
descargado es un EPUB válido» valida además el EPUB que descarga la
aplicación cuando `EPUBCHECK_JAR` está definido, y deja el PDF y el DOCX en
`test-results/` para abrirlos con las mismas herramientas.

El EPUB no depende de que alguien recuerde configurar la herramienta:
`.github/workflows/epub.yml` instala Java 17, descarga EPUBCheck 5.4.0 y
ejecuta `pnpm validate:epub` en cada cambio que toque el motor de
exportación. Cualquier error de EPUBCheck hace fallar la comprobación.

---

## 7. Limitaciones de la cobertura

Lo que **no** está verificado automáticamente en las Fases 1 a 3:

1. **Proveedores externos.** Neon, Cloudinary y Render no se prueban de forma
   automatizada: no hay credenciales en el repositorio ni en los sistemas de
   integración continua. La integración con Cloudinary se comprueba con
   pruebas unitarias de la firma y con la respuesta `503` cuando no está
   configurada.
2. **Correo electrónico.** No hay proveedor de correo. La recuperación se
   emite con `pnpm admin:password-reset`, que no se prueba de forma
   automatizada por escribir en la base de datos real.
3. **Comportamiento en producción.** Las pruebas E2E se ejecutan contra la
   **compilación de producción** en un puerto local, no contra el despliegue.
   En producción la cookie de sesión es `__Host-escribiendo_session` y lleva
   `Secure`, por lo que requiere HTTPS. El flujo de instalación, acceso y
   panel sí se verificó en el despliegue real de Neon.
4. **Pruebas de carga y de concurrencia.** No hay pruebas de rendimiento. El
   límite en memoria y el bloqueo por cuenta están pensados para una única
   instancia.
5. **Motores de navegador.** Solo se prueba Chromium. No se prueba Firefox ni
   WebKit.
6. **Accesibilidad.** No hay auditoría automática de accesibilidad. La
   interfaz se ha construido con etiquetas, roles y foco visible, pero no hay
   una prueba automatizada que lo acredite.
7. **Cobertura de líneas.** Se mide con `pnpm test:coverage` (v8) y umbrales
   del 60% en líneas, sentencias y funciones, y 50% en ramas. Las pruebas
   cubren los flujos críticos, no cada rama.
8. **Preferencias de escritura.** Se guardan en el `localStorage` del
   navegador, así que la prueba automatizada solo las exercise en Chromium. No
   se ha comprobado el comportamiento en modo privado, con el almacenamiento
   bloqueado ni entre navegadores distintos.
9. **Lectores de EPUB y de Word.** El EPUB se valida con EPUBCheck y el DOCX lo
   lee un lector OOXML independiente, pero no se ha abierto el DOCX en Word ni
   en LibreOffice, ni el EPUB en un lector comercial, porque esas aplicaciones
   no están instaladas en esta máquina.
10. **Carga real en Render.** El banco de esfuerzo mide la memoria del proceso
    de exportación (367 MB con 200 000 palabras, 80 imágenes y 500 notas), pero
    no mide la instancia de Render con tráfico real ni con la base de datos
    en la misma petición.

---

## 8. Añadir pruebas

- **Unidad**: crea el archivo junto al código, con el sufijo `.test.ts`, y
  comprueba que `vitest.config.ts` lo incluye.
- **Extremo a extremo**: añade el archivo en `tests/e2e/`. Si depende del
  estado de la base de datos, ten en cuenta que la preparación global la vacía
  al comienzo de cada ejecución.
- Si necesitas un icono de red o una espera, usa las utilidades de
  Playwright (`expect`, `waitForURL`) en lugar de esperas fijas.
- Ejecuta `pnpm format` antes de confirmar los cambios.

## Validación externa reforzada (29 de octubre de 2026)

`pnpm validate:docx` usa LibreOffice por defecto y comprueba con pdf.js todos los textos esperados del fixture; `DOCX_VALIDATOR` sigue admitiendo lectores alternativos. Instala el lector aislado con `pnpm --dir scripts/pdfjs install --ignore-workspace --frozen-lockfile`. Si falta LibreOffice o una dependencia se devuelve código 2, no una aprobación.

`EPUBCHECK_JAR=/ruta/epubcheck.jar pnpm validate:epub` comprueba EPUB con EPUBCheck 5.4.0. `EPUB_VALIDATION_DIR` conserva el archivo y su informe JSON; `DOCX_VALIDATION_DIR` conserva DOCX y PDF. Los workflows verifican también cambios de plantillas y motor editorial, fijan el hash de la descarga de EPUBCheck y conservan artefactos incluso al fallar.

El fixture incluye página legal creada por la plantilla mínima, índice semántico de tres niveles, estilos, enlace, dedicatoria, imagen y nota al pie. La lectura verifica contenido y estructura; no certifica igualdad visual entre EPUB, Word y PDF ni todos los libros reales. Las llamadas a nota se verifican separadas de sus frases para que el número intercalado por el lector no se confunda con texto perdido.

## Rendimiento y comparación PDF (29 de octubre de 2026)

El banco nuevo usa procesos separados por formato, cantidades exactas y semilla fija. `pnpm stress:export` comprueba una matriz de 10, 50 y 100 capítulos con hasta 200 000 palabras, 80 imágenes y 500 notas; `pnpm bench:export` ejecuta el perfil de texto. RSS pico, heap y memoria externa son métricas distintas. Con BENCHMARK_ENFORCE_BUDGET=1 se exige el presupuesto de 384 MB; el workflow export-performance es manual.

El procedimiento, límites y JSON antes/después están en [Validación externa y rendimiento](EXPORT_VALIDACION_RENDIMIENTO_2026-10-29.md). `scripts/generate-export-visual-fixture.ts` y `scripts/compare-pdf-renders.py` permiten reproducir la comparación de texto por página y rasterización con tolerancias fijas. Estas herramientas usan fixtures locales, no la base de producción.
