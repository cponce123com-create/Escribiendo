import Link from "next/link";

export type BookStage = "draft" | "edit" | "layout" | "preview" | "export";

const STAGES = [
  { id: "draft", label: "Borrador", suffix: "" },
  { id: "edit", label: "Editar y revisar", suffix: "/laboratorio" },
  { id: "layout", label: "Maquetación", suffix: "/layout" },
  { id: "preview", label: "Vista previa", suffix: "/preview" },
  { id: "export", label: "Exportación", suffix: "/export" },
] as const;

/** Un mismo recorrido, desde la ficha del libro hasta el archivo final. */
export function BookFlowNav({ bookId, current }: { bookId: string; current: BookStage }) {
  return (
    <nav className="panel p-2 sm:p-4" aria-label="Etapas del libro">
      <p className="meta-label mb-3 hidden sm:block">De la idea al libro</p>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {STAGES.map((stage, index) => {
          const active = stage.id === current;
          return (
            <li key={stage.id} className="min-w-0 last:col-span-2 sm:last:col-span-1">
              <Link
                href={`/books/${bookId}${stage.suffix}`}
                prefetch={stage.id === "preview" ? false : null}
                aria-current={active ? "step" : undefined}
                className={`flex h-full items-center min-h-11 gap-1.5 rounded-lg border px-2 py-2 text-xs sm:text-sm transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${active ? "border-accent bg-accent/10 font-semibold text-accent" : "border-line text-ink-soft"}`}
              >
                <span
                  aria-hidden="true"
                  className="shrink-0 whitespace-nowrap font-serif text-base tabular-nums"
                >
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
