import Link from "next/link";
import type { ReactNode } from "react";
import { StudioIcon } from "@/components/books/studio-icon";
import { ArrowRightIcon } from "@/components/icons";
import { PublicShell, StartLink } from "./public-shell";
import { RenameDemo } from "./rename-demo";
import { StudioDemo } from "./studio-demo";
import styles from "./home.module.css";

/** Capturas de la aplicación real; las genera `scripts/home-demo/record.ts`. */
function Shot({
  name,
  alt,
  width,
  height,
}: {
  name: string;
  alt: string;
  width: number;
  height: number;
}) {
  return (
    <picture>
      <img
        src={`/images/studio/${name}.webp`}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}

function Feature({
  id,
  title,
  children,
  visual,
  flip = false,
}: {
  id: string;
  title: string;
  children: ReactNode;
  visual: ReactNode;
  flip?: boolean;
}) {
  return (
    <section
      className={flip ? `${styles.feature} ${styles.flip}` : styles.feature}
      aria-labelledby={id}
    >
      <div className={styles.copy}>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
      <div className={styles.visual}>{visual}</div>
    </section>
  );
}

const more = [
  ["history", "Historial", "Cada guardado es una versión. Compáralas y recupera la que quieras."],
  ["note", "Notas", "Ideas y pendientes al lado del capítulo al que pertenecen."],
  ["people", "Lectores y equipo", "Un enlace para lectores de prueba, y comentarios y permisos."],
  ["chart", "Metas de escritura", "Tu avance por día y por libro, con el objetivo que tú pongas."],
  ["image", "Imágenes", "Ilustraciones centradas en su página, con aviso si les falta resolución."],
  ["book", "Lectura en voz alta", "Escucha un capítulo para cazar lo que el ojo se salta."],
  ["check", "Copia completa", "Un ZIP con capítulos, notas, personajes e imágenes. Es tuyo."],
] as const;

const questions = [
  [
    "¿Puedo traer un manuscrito que ya empecé?",
    "Sí. En tu biblioteca, elige «Importar libro» para cargar tu manuscrito y revisar cómo quedarán sus capítulos.",
  ],
  [
    "¿Quién puede leer mis borradores?",
    "Tu cuenta empieza con un estudio privado. Para colaborar puedes invitar a otras personas y asignarles permisos. Si solo quieres compartir una lectura, crea un enlace para ese libro.",
  ],
  [
    "¿En qué formatos puedo descargar mi libro?",
    "Puedes preparar un PDF digital o de imprenta, un EPUB 3 para lectores electrónicos o un DOCX para seguir editando. También puedes exportar en Markdown, HTML y texto plano.",
  ],
  [
    "¿La cubierta sirve para cualquier imprenta?",
    "Sirve para tapa blanda, con o sin solapas: eliges el papel, el número de páginas y el sangrado, y el lomo se calcula solo. Si tu imprenta te da su medida del lomo, puedes escribirla. La cubierta para tapa dura está en preparación.",
  ],
  [
    "¿Escribiendo me da el ISBN?",
    "No. Lo asigna la agencia de tu país; en Perú, la Biblioteca Nacional. Cuando lo tengas, Escribiendo dibuja el código de barras en la cubierta y lo pone en la página legal.",
  ],
  [
    "¿Funciona en el teléfono?",
    "Sí. Puedes escribir, corregir, maquetar y exportar desde el navegador del teléfono, sin instalar nada.",
  ],
  [
    "¿Qué hago si recibí una invitación?",
    "Abre el enlace que te enviaron para unirte a ese estudio. Si ya tienes cuenta, accede primero con el mismo correo al que se dirigió la invitación.",
  ],
];

export function PublicHome() {
  return (
    <PublicShell>
      <section className={styles.hero} aria-labelledby="titulo">
        <div className={styles.intro}>
          <h1 id="titulo">
            Del primer borrador <em>al libro terminado.</em>
          </h1>
          <p>Escribe, corrige, maqueta y lleva tu libro a la imprenta desde un solo lugar.</p>
          <StartLink />
        </div>
        <StudioDemo />
      </section>

      <div id="herramientas" className={styles.features}>
        <Feature
          id="planificar"
          title="Empieza por el esqueleto de tu historia"
          flip
          visual={
            <Shot
              name="plan"
              alt="Tablero de planificación con los cinco capítulos de Donde vuelve el agua"
              width={1200}
              height={700}
            />
          }
        >
          <p>
            Ordena partes y capítulos en un tablero, una lista o una línea de tiempo. Cuando el plan
            te convenza, lo conviertes en los capítulos de tu manuscrito.
          </p>
          <p>¿Ya tienes el texto? Impórtalo y Escribiendo separa los capítulos por ti.</p>
        </Feature>

        <Feature
          id="renombrar"
          title="Cámbiale el nombre a un personaje en todo el libro"
          visual={<RenameDemo />}
        >
          <p>
            Busca una palabra y verás cada frase donde aparece, capítulo por capítulo. La reemplazas
            una vez y cambia en todo el manuscrito.
          </p>
          <p>Si te arrepientes, cada capítulo guarda la versión anterior. Pruébalo aquí.</p>
        </Feature>

        <Feature
          id="personajes"
          title="Conoce a tu reparto y lo ordena en una biblia"
          flip
          visual={
            <div className={styles.cast}>
              <Shot
                name="reparto"
                alt="Personajes agrupados: Lucía como protagonista, y Tomás y Elvira entre los secundarios"
                width={1200}
                height={744}
              />
              <div className={styles.bible}>
                <p className={styles.bibleTitle}>Biblia de la historia</p>
                <p>
                  <strong>Lucía</strong> · Protagonista
                </p>
                <ul>
                  <li>15 menciones en 5 capítulos</li>
                  <li>Entra en «La casa junto al río»</li>
                  <li>Comparte capítulos con Tomás, Elvira y Julián</li>
                </ul>
                <p>
                  <strong>Elvira</strong> es hermana de <strong>Tomás</strong>
                </p>
              </div>
            </div>
          }
        >
          <p>
            Escribiendo lee el manuscrito y propone quién es protagonista, quién secundario y quién
            pasa de largo. También encuentra parentescos y te enseña la frase donde lo dijiste.
          </p>
          <p>
            Con todo eso arma la biblia de tu historia: personajes, vínculos y quién aparece en cada
            capítulo. Descárgala cuando quieras.
          </p>
        </Feature>

        <Feature
          id="correccion"
          title="Corrige sin que nadie toque tu voz"
          visual={
            <ul className={styles.fixes}>
              <li>
                <p>
                  <del>tambien</del> <span aria-hidden="true">→</span> <ins>también</ins>
                </p>
                <small>«También» lleva tilde.</small>
              </li>
              <li>
                <p>
                  <del>que que</del> <span aria-hidden="true">→</span> <ins>que</ins>
                </p>
                <small>Parece que esta palabra se repitió por accidente.</small>
              </li>
              <li>
                <p>
                  34 años <span aria-hidden="true">·</span> 37 años
                </p>
                <small>Dos edades distintas para el mismo personaje.</small>
              </li>
            </ul>
          }
        >
          <p>
            Revisa la ortografía mientras escribes y pasa el corrector para descubrir tildes que
            faltan, espacios de más y palabras repetidas.
          </p>
          <p>
            Antes de maquetar, busca frases que se repiten y datos que no coinciden entre capítulos.
            Cada cambio lo decides tú.
          </p>
        </Feature>

        <Feature
          id="maquetacion"
          title="Ve tu libro impreso antes de imprimirlo"
          flip
          visual={
            <div className={styles.spread}>
              <Shot
                name="pagina-1"
                alt="Página de inicio del capítulo La casa junto al río, ya maquetada"
                width={760}
                height={1176}
              />
              <Shot
                name="pagina-2"
                alt="Página siguiente, con el título del capítulo en el encabezado"
                width={760}
                height={1176}
              />
            </div>
          }
        >
          <p>
            Elige entre once estilos, de novela a poesía, infantil o manual, y el tamaño de página.
            El índice, los folios y los inicios de capítulo se componen solos.
          </p>
          <p>
            La vista previa enseña las mismas páginas que saldrán en el PDF, con sus preliminares y
            su página legal.
          </p>
        </Feature>
      </div>

      <section className={styles.cover} aria-labelledby="cubierta">
        <div className={styles.coverInner}>
          <div className={styles.coverCopy}>
            <h2 id="cubierta">Llega a la imprenta con la cubierta hecha</h2>
            <p>
              Contraportada, lomo y portada en una sola hoja, a la medida exacta de tu libro.
              Escribiendo te dice qué falta antes de enviarla.
            </p>
          </div>
          <Shot
            name="cubierta"
            alt="Cubierta desplegada de Donde vuelve el agua: contraportada con sinopsis y código de barras, lomo con el título y portada"
            width={1200}
            height={894}
          />
          <dl>
            <div>
              <dt>Lomo calculado</dt>
              <dd>Con tus páginas y el grosor del papel, o con la medida que te dé la imprenta.</dd>
            </div>
            <div>
              <dt>Solapas</dt>
              <dd>Opcionales, de 60 a 120 mm, con tu biografía y tu foto.</dd>
            </div>
            <div>
              <dt>Código de barras</dt>
              <dd>Se dibuja con tu ISBN, o queda el recuadro reservado.</dd>
            </div>
            <div>
              <dt>Tapa dura</dt>
              <dd>
                <span className={styles.soon}>En preparación</span> Hoy se genera para tapa blanda.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className={styles.formats} aria-labelledby="formatos">
        <h2 id="formatos">Un manuscrito, todos los formatos</h2>
        <ul>
          <li>
            <strong>PDF de imprenta</strong>
            <span>Con sangrado y marcas de corte si te las piden.</span>
          </li>
          <li>
            <strong>PDF digital</strong>
            <span>Para leer y compartir en pantalla.</span>
          </li>
          <li>
            <strong>EPUB 3</strong>
            <span>Para tiendas y lectores electrónicos.</span>
          </li>
          <li>
            <strong>DOCX</strong>
            <span>Para seguir trabajando en Word.</span>
          </li>
        </ul>
      </section>

      <section className={styles.more} aria-labelledby="ademas">
        <div className={styles.phone}>
          <Shot
            name="telefono"
            alt="El editor de Escribiendo en un teléfono"
            width={640}
            height={1313}
          />
        </div>
        <h2 id="ademas">Y todo lo demás, también en el teléfono</h2>
        <div className={styles.moreGrid}>
          {more.map(([icon, title, body]) => (
            <article key={title}>
              <StudioIcon name={icon} width={24} height={24} />
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.guide} aria-labelledby="guia">
        <div>
          <h2 id="guia">¿Y ahora cómo lo publico?</h2>
          <p>
            Una guía paso a paso para autores: el depósito legal, el ISBN, la imprenta y las
            tiendas, en el orden en que conviene hacerlo y con los enlaces oficiales.
          </p>
          <Link href="/guia/publicar" className={styles.action}>
            Leer la guía <ArrowRightIcon width={20} height={20} />
          </Link>
        </div>
        <ol>
          <li>Decide en qué formatos saldrá</li>
          <li>Tramita el depósito legal</li>
          <li>Pide el ISBN</li>
          <li>Cierra el interior y la cubierta</li>
          <li>Imprime, publica y entrega</li>
        </ol>
      </section>

      <section id="preguntas" className={styles.faq} aria-labelledby="preguntas-titulo">
        <h2 id="preguntas-titulo">Preguntas frecuentes</h2>
        <div>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <StudioIcon name="plus" width={20} height={20} />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className={styles.closing}>
        <h2>¿Qué historia vas a escribir?</h2>
        <StartLink />
      </section>
    </PublicShell>
  );
}
