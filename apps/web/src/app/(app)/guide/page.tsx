import Link from "next/link";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Guía del estudio" };
export default function GuidePage() {
  const steps = [
    {
      title: "1. Dale un hogar a tu historia",
      text: "Crea tu libro y ordena los capítulos.",
      href: "/books",
      label: "Ir a la biblioteca",
    },
    {
      title: "2. Escribe con espacio para pensar",
      text: "El editor guarda versiones e imprime el título de cada capítulo automáticamente.",
      href: "/books",
      label: "Abrir un manuscrito",
    },
    {
      title: "3. No pierdas una idea",
      text: "Fija tus notas privadas por libro o capítulo.",
      href: "/notes",
      label: "Ver mis notas",
    },
    {
      title: "4. Avanza a tu ritmo",
      text: "Fija una meta y consulta tu progreso.",
      href: "/stats",
      label: "Definir objetivos",
    },
    {
      title: "5. Prepara tu edición",
      text: "Revisa la maqueta antes de exportar a PDF, EPUB o DOCX.",
      href: "/books",
      label: "Elegir un libro",
    },
    {
      title: "6. Trabaja con tu equipo",
      text: "Consulta los permisos de cada persona.",
      href: "/team",
      label: "Ver equipo",
    },
    {
      title: "7. Publica tu libro",
      text: "Depósito legal, ISBN, imprenta y tiendas, paso a paso.",
      href: "/guia/publicar",
      label: "Leer la guía",
    },
  ];
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header>
        <p className="eyebrow">Guía y recursos</p>
        <h1 className="mt-3 text-4xl">Todo empieza con una página.</h1>
      </header>
      <div className="grid gap-5 md:grid-cols-2">
        {steps.map((step) => (
          <section className="panel p-6" key={step.title}>
            <h2 className="text-2xl">{step.title}</h2>
            <p className="my-4 text-sm leading-relaxed text-ink-soft">{step.text}</p>
            <Link href={step.href} className="btn btn-secondary btn-sm">
              {step.label}
            </Link>
          </section>
        ))}
      </div>
    </div>
  );
}
