import Link from "next/link";
import type { ReactNode } from "react";
import type { ReviewItem } from "@/lib/export/final-review";

/** Lista única de comprobaciones. `children` recibe los avisos que ya existían. */
export function FinalReviewPanel({
  items,
  problems,
  children,
}: {
  items: readonly ReviewItem[];
  /** Imágenes que faltan; se detallan en `children`. */
  problems: number;
  children?: ReactNode;
}) {
  const pending = items.filter((item) => !item.ok);
  const done = items.filter((item) => item.ok);
  const total = pending.length + (problems > 0 ? 1 : 0);

  return (
    <section className="panel space-y-4 p-6" aria-labelledby="final-review-title">
      <div>
        <p className="meta-label">Antes de exportar</p>
        <h2 id="final-review-title" className="mt-1.5 font-serif text-2xl text-ink">
          Revisión final
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          {total === 0
            ? "Todo listo para exportar."
            : `${total === 1 ? "Hay un punto" : `Hay ${total} puntos`} por mirar. Puedes exportar igualmente.`}
        </p>
      </div>
      {children}
      {pending.length > 0 && (
        <ul className="space-y-4">
          {pending.map((item) => (
            <li key={item.id} className="border-t border-line pt-3 text-sm">
              <p className="font-semibold text-ink">
                <span aria-hidden="true">! </span>
                {item.title}
              </p>
              {item.help && <p className="mt-1 text-ink-soft">{item.help}</p>}
              {item.links && (
                <ul className="mt-1 flex max-h-40 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
                  {item.links.map((link, index) => (
                    <li key={`${link.href}-${index}`}>
                      <Link className="underline" href={link.href} prefetch={false}>
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <ul className="grid gap-1 border-t border-line pt-3 text-sm text-ink-soft sm:grid-cols-2">
          {done.map((item) => (
            <li key={item.id}>
              <span className="text-success" aria-hidden="true">
                ✓{" "}
              </span>
              {item.title}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
