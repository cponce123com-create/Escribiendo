import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { StudioIcon } from "@/components/books/studio-icon";
import { ArrowRightIcon } from "@/components/icons";
import { StudioTour } from "./studio-tour";
import styles from "./home.module.css";

const tools = [
  {
    icon: "timeline",
    title: "Organiza tu historia",
    body: "Ordena capítulos y escenas. Ten a mano las fichas de personajes y tus notas mientras construyes la trama.",
  },
  {
    icon: "history",
    title: "Revisa sin perder versiones",
    body: "Consulta el historial de cada capítulo, recupera un borrador anterior y resuelve los comentarios de tu equipo.",
  },
  {
    icon: "book",
    title: "Diseña cada página",
    body: "Elige una plantilla, ajusta el tamaño del libro y comprueba el índice y los saltos de página antes de exportar.",
  },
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
    "¿Qué hago si recibí una invitación?",
    "Abre el enlace que te enviaron para unirte a ese estudio. Si ya tienes cuenta, accede primero con el mismo correo al que se dirigió la invitación.",
  ],
];

function StartLink() {
  return (
    <Link href="/registro" className={styles.action}>
      Crear mi estudio <ArrowRightIcon width={20} height={20} />
    </Link>
  );
}

export function PublicHome() {
  return (
    <div className={styles.page}>
      <a className="skip-link" href="#inicio">
        Saltar al contenido
      </a>
      <header className={styles.header}>
        <Logo className={styles.logo} />
        <nav aria-label="Conoce Escribiendo" className={styles.menu}>
          <a href="#estudio">El estudio</a>
          <a href="#herramientas">Herramientas</a>
          <a href="#preguntas">Preguntas frecuentes</a>
        </nav>
        <div className={styles.actions}>
          <Link href="/login">Acceder</Link>
          <Link href="/registro" className={styles.action}>
            Registrarse
          </Link>
        </div>
      </header>
      <main id="inicio">
        <section className={styles.hero} aria-labelledby="titulo">
          <div className={styles.intro}>
            <h1 id="titulo">
              Del primer borrador <em>al libro terminado.</em>
            </h1>
            <p>Escribe, maqueta y exporta tu libro en un solo lugar.</p>
            <StartLink />
          </div>
          <StudioTour />
        </section>
        <section id="herramientas" className={styles.tools} aria-labelledby="herramientas-titulo">
          <p className={styles.label}>Herramientas para autores</p>
          <h2 id="herramientas-titulo">Tu libro, capítulo a capítulo</h2>
          <div className={styles.columns}>
            {tools.map(({ icon, title, body }) => (
              <article key={icon}>
                <StudioIcon name={icon} width={29} height={29} />
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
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
      </main>
      <footer className={styles.footer}>
        <Logo className={styles.logo} />
        <a href="#inicio">Volver arriba ↑</a>
      </footer>
    </div>
  );
}
