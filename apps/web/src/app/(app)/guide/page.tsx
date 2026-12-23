import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightIcon,
  BookIcon,
  ChartIcon,
  LayoutIcon,
  LibraryIcon,
  NoteIcon,
  PenIcon,
  UsersIcon,
} from "@/components/icons";
import { BookLandscape } from "./book-landscape";
import styles from "./guide.module.css";

export const metadata: Metadata = { title: "Guía del estudio" };

const steps = [
  {
    title: "Organiza tu libro",
    text: "Crea tu libro y ordena las partes y los capítulos de tu historia.",
    href: "/books",
    label: "Ir a la biblioteca",
    icon: LibraryIcon,
    color: styles.jade,
  },
  {
    title: "Escribe tu manuscrito",
    text: "El editor guarda versiones de tu texto y añade los títulos de cada capítulo.",
    href: "/books",
    label: "Abrir un manuscrito",
    icon: PenIcon,
    color: styles.amber,
  },
  {
    title: "Guarda tus ideas",
    text: "Fija notas privadas en tu libro o en un capítulo para tenerlas a mano.",
    href: "/notes",
    label: "Ver mis notas",
    icon: NoteIcon,
    color: styles.violet,
  },
  {
    title: "Sigue tu progreso",
    text: "Elige una meta de escritura y consulta cuánto has avanzado.",
    href: "/stats",
    label: "Definir objetivos",
    icon: ChartIcon,
    color: styles.blue,
  },
  {
    title: "Prepara tu edición",
    text: "Revisa la maqueta antes de exportar tu libro a PDF, EPUB o DOCX.",
    href: "/books",
    label: "Elegir un libro",
    icon: LayoutIcon,
    color: styles.clay,
  },
  {
    title: "Trabaja en equipo",
    text: "Consulta quién participa en tu estudio y qué permisos tiene cada persona.",
    href: "/team",
    label: "Ver equipo",
    icon: UsersIcon,
    color: styles.sage,
  },
  {
    title: "Publica tu libro",
    text: "Descubre cómo tramitar el depósito legal y el ISBN, elegir imprenta y llegar a las tiendas.",
    href: "/guia/publicar",
    label: "Leer la guía",
    icon: BookIcon,
    color: styles.jade,
  },
];

function ViewPicker() {
  return (
    <fieldset className={styles.picker}>
      <legend className="sr-only">Vista del recorrido</legend>
      <label title="Vista de tarjetas">
        <input
          type="radio"
          name="vista"
          value="tarjetas"
          className="sr-only"
          aria-label="Vista de tarjetas"
          defaultChecked
        />
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <rect x="2.5" y="2.5" width="6" height="6" rx="1.3" />
          <rect x="11.5" y="2.5" width="6" height="6" rx="1.3" />
          <rect x="2.5" y="11.5" width="6" height="6" rx="1.3" />
          <rect x="11.5" y="11.5" width="6" height="6" rx="1.3" />
        </svg>
      </label>
      <label title="Vista de lista">
        <input
          type="radio"
          name="vista"
          value="lista"
          className="sr-only"
          aria-label="Vista de lista"
        />
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <path d="M7 4h10M7 10h10M7 16h10M2.5 4h.7M2.5 10h.7M2.5 16h.7" />
        </svg>
      </label>
    </fieldset>
  );
}

export default function GuidePage() {
  return (
    <article className={styles.guide}>
      <header className={styles.hero}>
        <div className={styles.intro}>
          <p className={styles.kicker}>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            >
              <path d="M12 6Q7 2 2 4v14q5-2 10 2 5-4 10-2V4Q17 2 12 6v14" />
            </svg>
            Guía y recursos
          </p>
          <h1>
            Todo empieza con <em>una página.</em>
          </h1>
          <p className={styles.lead}>Del primer borrador a la publicación de tu libro.</p>
        </div>
        <BookLandscape />
      </header>

      <div className={styles.toolbar}>
        <h2>Tu recorrido</h2>
        <ViewPicker />
      </div>
      <ol className={styles.steps}>
        {steps.map(({ title, text, href, label, icon: Icon, color }, index) => (
          <li key={title} className={color}>
            <Link className={styles.card} href={href}>
              <span className={styles.icon}>
                <Icon />
              </span>
              <span aria-hidden="true" className={styles.number}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className={styles.copy}>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
              <span className={styles.action}>
                {label}
                <ArrowRightIcon />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </article>
  );
}
