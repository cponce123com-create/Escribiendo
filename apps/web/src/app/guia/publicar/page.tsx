import type { Metadata } from "next";
import type { ReactNode } from "react";
import styles from "@/components/home/home.module.css";
import { PublicShell, StartLink } from "@/components/home/public-shell";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Cómo publicar tu libro y obtener el ISBN en Perú",
  description:
    "Guía paso a paso para autores: depósito legal, ISBN en la Biblioteca Nacional del Perú, cubierta, imprenta, tiendas y registro en Indecopi.",
  robots: { index: true, follow: false },
};

const sections = [
  ["antes", "Antes de empezar"],
  ["formatos", "1. Decide los formatos"],
  ["cierre", "2. Cierra el texto"],
  ["deposito", "3. Depósito legal"],
  ["isbn", "4. ISBN"],
  ["cubierta", "5. Interior y cubierta"],
  ["imprenta", "6. Imprenta"],
  ["entrega", "7. Entrega de ejemplares"],
  ["venta", "8. Pon tu libro a la venta"],
  ["autoria", "Protege tu autoría"],
  ["otro-pais", "Si publicas en otro país"],
  ["fuentes", "Fuentes oficiales"],
] as const;

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Step({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className={styles.step} id={id} aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`}>{title}</h2>
      {children}
    </section>
  );
}

export default async function PublishGuidePage() {
  // La guía se lee sin cuenta: si la sesión no se puede consultar, se muestra igual.
  const session = await getSession().catch(() => null);

  return (
    <PublicShell signedIn={Boolean(session)}>
      <article className={styles.article}>
        <header className={styles.articleHead}>
          <h1>Cómo publicar tu libro y obtener el ISBN</h1>
          <p>
            Los pasos en el orden en que conviene hacerlos si publicas en Perú por tu cuenta. Datos
            comprobados en diciembre de 2026. Las tarifas y los formularios cambian, así que
            confirma cada trámite en su enlace oficial antes de pagar. Esta guía no es asesoría
            legal.
          </p>
        </header>

        <div className={styles.articleBody}>
          <nav className={styles.toc} aria-label="Contenido de la guía">
            {sections.map(([id, name]) => (
              <a key={id} href={`#${id}`}>
                {name}
              </a>
            ))}
          </nav>

          <div>
            <Step id="antes" title="Antes de empezar">
              <p>Hay tres trámites que suelen confundirse. Cada uno sirve para algo distinto.</p>
              <div
                className={styles.tableWrap}
                role="region"
                aria-label="Los tres trámites"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Trámite</th>
                      <th scope="col">Para qué sirve</th>
                      <th scope="col">Quién lo da</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">Depósito legal</th>
                      <td>Conserva tu obra en el patrimonio del país. Lo exige la ley.</td>
                      <td>Biblioteca Nacional del Perú</td>
                    </tr>
                    <tr>
                      <th scope="row">ISBN</th>
                      <td>Identifica cada edición para librerías, tiendas y distribuidores.</td>
                      <td>Biblioteca Nacional del Perú</td>
                    </tr>
                    <tr>
                      <th scope="row">Registro de obra</th>
                      <td>Deja constancia de tu autoría. Es opcional.</td>
                      <td>Indecopi</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Step>

            <Step id="formatos" title="1. Decide en qué formatos saldrá">
              <p>
                El ISBN identifica una edición en un formato. Si publicas en papel y en EPUB, son
                dos ISBN. También necesitas otro cuando haces una nueva edición con cambios
                importantes. Una reimpresión igual conserva el que ya tenía.
              </p>
              <p>Define ahora:</p>
              <ul>
                <li>Si habrá versión impresa, digital o ambas.</li>
                <li>El tamaño de página, el papel y si llevará solapas.</li>
                <li>Cuántos ejemplares vas a imprimir en la primera tirada.</li>
                <li>
                  Quién figura como editor. Si publicas por tu cuenta, eres autor-editor y puedes
                  tramitar como persona natural.
                </li>
              </ul>
            </Step>

            <Step id="cierre" title="2. Cierra el texto y los datos">
              <p>
                Los trámites piden datos que después aparecen impresos en el libro. Tenlos decididos
                para no corregirlos con el número ya asignado:
              </p>
              <ul>
                <li>Título y subtítulo definitivos.</li>
                <li>Nombre del autor tal como irá en la portada.</li>
                <li>Número de edición, mes y año.</li>
                <li>Nombre y domicilio del editor.</li>
                <li>Nombre y dirección de la imprenta, y tiraje, si es un libro impreso.</li>
                <li>Número de páginas y tamaño.</li>
              </ul>
              <p className={styles.inApp}>
                <strong>En Escribiendo:</strong> pasa el corrector y la revisión final. La vista
                previa te da el número real de páginas.
              </p>
            </Step>

            <Step id="deposito" title="3. Pide el número de depósito legal">
              <p>
                Se tramita antes de imprimir o de poner el libro en línea, porque el número va
                dentro del libro. Además, la plataforma del ISBN comprueba el depósito legal.
              </p>
              <ol>
                <li>
                  Entra en la página de{" "}
                  <Out href="https://www.gob.pe/27266-solicitar-la-constancia-de-deposito-legal-en-la-biblioteca-nacional-del-peru">
                    depósito legal en gob.pe
                  </Out>{" "}
                  y abre el servicio en línea.
                </li>
                <li>Registra los datos de la publicación.</li>
                <li>
                  Recibe el número y colócalo en la página legal. La entrega de ejemplares viene
                  después, en el paso 7.
                </li>
              </ol>
              <h3>Qué debe decir la página legal</h3>
              <p>
                Título, número de edición, mes y año, autor, nombre y domicilio del editor, imprenta
                y tiraje si es un libro impreso, y el número de depósito legal.
              </p>
              <p className={styles.inApp}>
                <strong>En Escribiendo:</strong> escribe el número en los datos editoriales del
                libro y aparecerá en la página legal.
              </p>
            </Step>

            <Step id="isbn" title="4. Solicita el ISBN">
              <p>
                Desde el 16 de julio de 2026 se pide en la{" "}
                <Out href="https://tramiteisbn.bnp.gob.pe/login">
                  plataforma de ISBN de la Biblioteca Nacional
                </Out>
                . Lo solicita la editorial o el autor-editor. La imprenta no lo pide por ti.
              </p>
              <ol>
                <li>Crea tu cuenta como persona natural o jurídica.</li>
                <li>Registra una solicitud por cada formato y sube los archivos que te pida.</li>
                <li>Paga en línea. Revisa allí la tarifa vigente.</li>
                <li>La plataforma verifica tu depósito legal.</li>
                <li>Sigue el estado hasta recibir el número y su código de barras.</li>
              </ol>
              <h3>Cuidado con estos errores</h3>
              <ul>
                <li>Usar el mismo ISBN para el libro impreso y el EPUB.</li>
                <li>Inventar un número o reutilizar el de otro libro.</li>
                <li>Comprarlo a un intermediario que lo registra a su nombre como editor.</li>
              </ul>
              <p className={styles.inApp}>
                <strong>En Escribiendo:</strong> escribe el ISBN en la cubierta o en los datos
                editoriales. Se comprueba que sea válido, pasa a la página legal y se dibuja el
                código de barras.
              </p>
            </Step>

            <Step id="cubierta" title="5. Prepara el interior y la cubierta">
              <p>Con los dos números en la mano, genera los archivos finales.</p>
              <ol>
                <li>Pregunta a la imprenta el sangrado, el papel y si calcula ella el lomo.</li>
                <li>Exporta el interior como PDF de imprenta y recórrelo página por página.</li>
                <li>
                  Genera la cubierta desplegada: contraportada, lomo y portada. Si cambian las
                  páginas o el papel, cambia el lomo y hay que volver a generarla.
                </li>
                <li>Comprueba que el código de barras se lea con la cámara del teléfono.</li>
              </ol>
              <p className={styles.inApp}>
                <strong>En Escribiendo:</strong> «Cubierta para imprenta» calcula el lomo, añade las
                solapas y te muestra lo que falta. Hoy es para tapa blanda; la tapa dura está en
                preparación.
              </p>
            </Step>

            <Step id="imprenta" title="6. Pide una prueba y luego imprime">
              <ol>
                <li>
                  Pide presupuesto a más de una imprenta con los mismos datos: tamaño, páginas,
                  papel, color, encuadernación y tiraje.
                </li>
                <li>Pide un ejemplar de prueba antes de aprobar la tirada.</li>
                <li>
                  Revisa el lomo, los márgenes interiores, las imágenes, los folios y la página
                  legal.
                </li>
                <li>Aprueba por escrito y guarda los PDF exactos que enviaste.</li>
              </ol>
            </Step>

            <Step id="entrega" title="7. Entrega los ejemplares del depósito legal">
              <p>Tener el número no termina el trámite: falta entregar la obra.</p>
              <div
                className={styles.tableWrap}
                role="region"
                aria-label="Qué se entrega"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Tu libro</th>
                      <th scope="col">Qué entregas</th>
                      <th scope="col">Plazo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">Impreso</th>
                      <td>4 ejemplares</td>
                      <td>90 días hábiles</td>
                    </tr>
                    <tr>
                      <th scope="row">Impresión bajo demanda, menos de 50 ejemplares</th>
                      <td>4 ejemplares o la versión digital final</td>
                      <td>Confírmalo al tramitar</td>
                    </tr>
                    <tr>
                      <th scope="row">Libro electrónico</th>
                      <td>La versión digital final</td>
                      <td>30 días hábiles</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>
                La Biblioteca Nacional emite la constancia en un máximo de 20 días hábiles. Su sede
                está en Av. De la Poesía 160, San Borja, Lima, y atiende de lunes a viernes de 8:30
                a 16:30. Si vives en otra región, pregunta antes cómo enviar los ejemplares.
              </p>
            </Step>

            <Step id="venta" title="8. Pon tu libro a la venta">
              <h3>Librerías y ferias</h3>
              <p>
                Acuerda por escrito el descuento, si es consignación, cada cuánto te liquidan y
                quién paga el envío. Lleva una ficha con sinopsis, ISBN, precio, páginas y tamaño.
              </p>
              <h3>Amazon KDP</h3>
              <p>
                KDP ofrece un ISBN gratuito para tapa blanda y tapa dura, pero solo vale dentro de
                KDP. Para el eBook el ISBN es opcional. Si quieres usar el tuyo, escríbelo tal como
                lo registraste.{" "}
                <Out href="https://kdp.amazon.com/es_ES/help/topic/G201834170">
                  Ver la ayuda de KDP
                </Out>
                .
              </p>
              <h3>Otras tiendas de libros electrónicos</h3>
              <p>
                Sube el EPUB y mira la muestra en el visor de la tienda antes de publicar. Escribe
                la descripción y las categorías con el mismo cuidado que la contraportada.
              </p>
              <p className={styles.inApp}>
                <strong>En Escribiendo:</strong> exporta el EPUB 3 para las tiendas y elige el papel
                de KDP en la cubierta si vas a imprimir con ellos.
              </p>
            </Step>

            <Step id="autoria" title="Protege tu autoría">
              <p>
                Tu derecho de autor nace al crear la obra. Registrarla en Indecopi es voluntario y
                te da una prueba con fecha si alguien la discute. Puedes hacerlo antes de mostrar el
                manuscrito.{" "}
                <Out href="https://www.gob.pe/83358-registrar-una-obra-en-el-indecopi">
                  Registrar una obra en Indecopi
                </Out>
                .
              </p>
              <p>
                Comprueba también que tienes permiso para usar las imágenes, las letras de canciones
                y las citas largas que no sean tuyas.
              </p>
            </Step>

            <Step id="otro-pais" title="Si publicas en otro país">
              <p>
                El ISBN se pide en la agencia del país donde está el editor, y el depósito legal
                tiene reglas propias en cada lugar. Encuentra la tuya en la{" "}
                <Out href="https://www.isbn-international.org/">
                  web de la Agencia Internacional del ISBN
                </Out>
                . Los demás pasos de esta guía te sirven igual.
              </p>
            </Step>

            <Step id="fuentes" title="Fuentes oficiales">
              <ul>
                <li>
                  <Out href="https://www.bnp.gob.pe/?p=40405">
                    Biblioteca Nacional: nueva plataforma del ISBN
                  </Out>
                </li>
                <li>
                  <Out href="https://www.gob.pe/23748-solicitar-asignacion-del-codigo-isbn-y-codigo-de-barras-a-una-publicacion">
                    Gob.pe: solicitar el ISBN y el código de barras
                  </Out>
                </li>
                <li>
                  <Out href="https://www.gob.pe/27266-solicitar-la-constancia-de-deposito-legal-en-la-biblioteca-nacional-del-peru">
                    Gob.pe: constancia de depósito legal (Ley 31253)
                  </Out>
                </li>
                <li>
                  <Out href="https://www.bnp.gob.pe/?p=23409">
                    Biblioteca Nacional: plazos y ejemplares del depósito legal
                  </Out>
                </li>
                <li>
                  <Out href="https://www.gob.pe/83358-registrar-una-obra-en-el-indecopi">
                    Gob.pe: registrar una obra en Indecopi
                  </Out>
                </li>
              </ul>
              {session ? null : (
                <>
                  <p>¿Todavía estás escribiendo el libro?</p>
                  <p className={styles.stepAction}>
                    <StartLink />
                  </p>
                </>
              )}
            </Step>
          </div>
        </div>
      </article>
    </PublicShell>
  );
}
