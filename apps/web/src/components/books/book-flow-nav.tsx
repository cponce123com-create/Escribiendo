import Link from "next/link";

export type BookStage = "draft" | "edit" | "layout" | "export";

const STAGES = [
  { id: "draft", label: "Borrador", suffix: "" },
  { id: "edit", label: "Editar y revisar", suffix: "/laboratorio" },
  { id: "layout", label: "Maquetación", suffix: "/layout" },
  { id: "export", label: "Exportación", suffix: "/export" },
] as const;

/** Un mismo recorrido, desde la ficha del libro hasta el archivo final. */
export function BookFlowNav({ bookId, current }: { bookId: string; current: BookStage }) {
  return (
    <nav className="panel p-4 sm:p-5" aria-label="Etapas del libro">
      <p className="meta-label mb-3">De la idea al libro</p>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGES.map((stage, index) => {
          const active = stage.id === current;
          return (
            <li key={stage.id}>
              <Link
                href={`/books/${bookId}${stage.suffix}`}
                aria-current={active ? "step" : undefined}
                className={`flex h-full items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${active ? "border-accent bg-accent/10 font-semibold text-accent" : "border-line text-ink-soft"}`}
              >
                <span aria-hidden="true" className="font-serif text-lg tabular-nums">
                  {index + 1}.
                </span>
                <span>{stage.label}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
