"use client";
import Link from "next/link";

export type BookStage = "draft" | "edit" | "layout" | "preview" | "export";

const STAGES = [
  { id: "draft", label: "Borrador", short: "Borrador", suffix: "" },
  { id: "edit", label: "Editar y revisar", short: "Revisar", suffix: "/laboratorio" },
  { id: "layout", label: "Maquetación", short: "Diseño", suffix: "/layout" },
  { id: "preview", label: "Vista previa", short: "Vista", suffix: "/preview" },
  { id: "export", label: "Exportación", short: "Exportar", suffix: "/export" },
] as const;

/** Un mismo recorrido, desde la ficha del libro hasta el archivo final. */
export function BookFlowNav({ bookId, current }: { bookId: string; current: BookStage }) {
  return (
    <nav className="panel book-steps" aria-label="Etapas del libro">
      <ol className="grid grid-cols-5 gap-1">
        {STAGES.map((stage, index) => {
          const active = stage.id === current;
          return (
            <li key={stage.id} className="min-w-0">
              <Link
                href={`/books/${bookId}${stage.suffix}`}
                prefetch={stage.id === "preview" ? false : null}
                onNavigate={(event) => {
                  if (current !== "layout" || (stage.id !== "preview" && stage.id !== "export"))
                    return;
                  const submitter = document.querySelector<HTMLButtonElement>(
                    `#layout-edition button[name="next"][value="${stage.id}"]`,
                  );
                  if (!submitter) return;
                  event.preventDefault();
                  if (!submitter.matches(":disabled")) submitter.form?.requestSubmit(submitter);
                }}
                aria-current={active ? "step" : undefined}
                aria-label={
                  stage.label.includes(stage.short)
                    ? stage.label
                    : stage.label + " · " + stage.short
                }
              >
                <span className="step-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="step-label">{stage.label}</span>
                <span className="step-short">{stage.short}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
