"use client";

import { useRef, useState } from "react";
import { StudioIcon } from "@/components/books/studio-icon";
import { BookIcon, DownloadIcon, LayoutIcon, PenIcon } from "@/components/icons";
import styles from "./home.module.css";

const views = [
  {
    id: "editor",
    name: "Escritura",
    Icon: PenIcon,
    alt: "Editor con la lista de capítulos de Donde vuelve el agua y el texto de La casa junto al río",
    caption: "Escribe por capítulos y consulta el resto del manuscrito sin salir del editor.",
  },
  {
    id: "layout",
    name: "Maquetación",
    Icon: LayoutIcon,
    alt: "Panel de maquetación con plantilla de novela y tamaño de página",
    caption: "Prueba plantillas y comprueba cómo queda tu texto en la página.",
  },
  {
    id: "preview",
    name: "Vista previa",
    Icon: BookIcon,
    alt: "Vista a doble página con el índice y el primer capítulo de la novela",
    caption: "Revisa el índice, la numeración y el inicio de cada capítulo a doble página.",
  },
  {
    id: "export",
    name: "Exportación",
    Icon: DownloadIcon,
    alt: "Revisión final del libro junto a la selección de formato para exportar",
    caption: "Revisa los avisos y elige PDF, EPUB o DOCX según cómo quieras compartir tu obra.",
  },
] as const;

export function StudioTour() {
  const [view, setView] = useState<(typeof views)[number]>(views[0]);
  const dialog = useRef<HTMLDialogElement>(null);
  const src = `/images/studio/${view.id}.webp`;
  // WebP local ya optimizado. La CSP del estudio bloquea los estilos en línea de next/image.
  const screenshot = (
    <picture>
      <img src={src} alt={view.alt} width={1320} height={810} decoding="async" />
    </picture>
  );
  return (
    <figure id="estudio" className={styles.tour} aria-label="Recorrido por el estudio">
      <div className={styles.controls} role="group" aria-label="Vistas del estudio">
        {views.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={view.id === item.id}
            onClick={() => setView(item)}
          >
            <item.Icon width={18} height={18} />
            {item.name}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-label={`Ampliar captura de ${view.name}`}
        className={styles.shot}
        onClick={() => dialog.current?.showModal()}
      >
        {screenshot}
        <span>
          <StudioIcon name="expand" width={18} height={18} />
          Ampliar
        </span>
      </button>
      <figcaption aria-live="polite">{view.caption}</figcaption>
      <dialog className={styles.dialog} ref={dialog} aria-label={view.name}>
        <form method="dialog">
          <strong>{view.name}</strong>
          <button type="submit">
            Cerrar <span aria-hidden="true">×</span>
          </button>
        </form>
        <div tabIndex={0} role="region" aria-label="Captura ampliada">
          {screenshot}
        </div>
      </dialog>
    </figure>
  );
}
