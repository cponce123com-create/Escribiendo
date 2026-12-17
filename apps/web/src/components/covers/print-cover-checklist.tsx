"use client";
import Link from "next/link";
import type { CoverItem } from "@/lib/covers/print-cover-checklist";

const STATES: Record<CoverItem["state"], { label: string; className: string }> = {
  missing: { label: "Falta", className: "text-danger" },
  warning: { label: "Revisar", className: "text-danger" },
  optional: { label: "Opcional", className: "text-ink-muted" },
  ok: { label: "Listo", className: "text-success" },
};

export const coverFieldId = (field: string): string => `cubierta-${field}`;

/** Lleva al campo aunque su grupo esté plegado. */
function goToField(field: string): void {
  const element = document.getElementById(coverFieldId(field));
  const group = element?.closest("details");
  if (group) group.open = true;
  element?.scrollIntoView({ block: "center" });
  element?.focus({ preventScroll: true });
}

function Row({ bookId, item }: { bookId: string; item: CoverItem }) {
  const { field, path, external } = item;

  return (
    <li className="border-b border-line py-2.5 text-sm last:border-b-0">
      <p className="text-ink">
        <span className="font-medium">{item.label}</span>{" "}
        <span className={`text-xs ${STATES[item.state].className}`}>
          {STATES[item.state].label}
        </span>
      </p>
      <p className="mt-0.5 leading-relaxed text-ink-soft">{item.detail}</p>
      {item.state !== "ok" && (field || path || external) ? (
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {field ? (
            <button type="button" className="underline" onClick={() => goToField(field)}>
              {item.state === "warning" ? "Revisar" : "Completar"}
              <span className="sr-only"> {item.label}</span>
            </button>
          ) : null}
          {path ? (
            <Link className="underline" href={`/books/${bookId}${path}`}>
              Ir a la portada
            </Link>
          ) : null}
          {external ? (
            <a className="underline" href={external.href} target="_blank" rel="noreferrer">
              {external.label}
            </a>
          ) : null}
        </p>
      ) : null}
    </li>
  );
}

/** Lo que falta arriba; lo opcional y lo ya listo, plegado. */
export function PrintCoverChecklist({
  bookId,
  items,
}: {
  bookId: string;
  items: readonly CoverItem[];
}) {
  const rows = (states: ReadonlyArray<CoverItem["state"]>) =>
    items
      .filter((item) => states.includes(item.state))
      .map((item) => <Row key={item.id} bookId={bookId} item={item} />);
  const pending = rows(["missing", "warning"]);
  const optional = rows(["optional"]);
  const done = rows(["ok"]);

  return (
    <section className="panel p-5" aria-label="Datos de la cubierta">
      <h2 className="font-serif text-xl text-ink">
        {pending.length === 0
          ? "Datos completos"
          : pending.length === 1
            ? "Queda 1 punto por revisar"
            : `Quedan ${pending.length} puntos por revisar`}
      </h2>
      {pending.length > 0 ? <ul className="mt-2">{pending}</ul> : null}
      {optional.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-ink-soft">
            Opcionales sin completar ({optional.length})
          </summary>
          <ul className="mt-1">{optional}</ul>
        </details>
      ) : null}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm text-ink-soft">Listos ({done.length})</summary>
        <ul className="mt-1">{done}</ul>
      </details>
    </section>
  );
}
