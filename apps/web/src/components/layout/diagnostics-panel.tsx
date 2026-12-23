import type { LayoutDiagnostic } from "@escribiendo/editorial-engine";

/**
 * Diagnóstico de la composición.
 *
 * Recoge los problemas que la edición necesita ver antes de imprimir:
 * viudas, huérfanas, desbordes y palabras que no caben en la caja de texto.
 */

const TITULOS: Record<LayoutDiagnostic["code"], string> = {
  CHAPTER_REPEAT: "Contenido repetido entre capítulos",
  CHAPTER_ART: "Ilustraciones de cierre",
  PAGE_HYPHEN: "Palabra dividida entre páginas",
  LOW_IMAGE_RESOLUTION: "Resolución para impresión",
  WIDOW: "Viuda",
  ORPHAN: "Huérfana",
  OVERFLOW: "Desborde",
  LINE_TOO_LONG: "Línea demasiado larga",
  LONG_WORD: "Palabra más ancha que la caja",
  EMPTY_PAGE: "Página en blanco",
  CHAPTER_NOT_ON_RECTO: "Capítulo en página par",
  FOOTNOTE_OVERFLOW: "Nota al pie sin espacio",
  TOC_NOT_CONVERGED: "Índice inestable",
  TOC_FOLIO_MISMATCH: "Folio del índice descuadrado",
  MATTER_LOGO_OMITIDO: "Logotipo de materia omitido",
  LEGAL_PAGE_INVALID: "Página legal incompleta",
};

interface DiagnosticsPanelProps {
  diagnostics: LayoutDiagnostic[];
}

export function DiagnosticsPanel({ diagnostics }: DiagnosticsPanelProps) {
  const automatic = ["ORPHAN", "WIDOW", "CHAPTER_NOT_ON_RECTO"] as const;
  const groups = automatic.map((code) => ({
    code,
    items: diagnostics.filter((d) => d.code === code && d.severity !== "error"),
  }));
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  const review = diagnostics.filter(
    (d) => d.severity === "error" || !automatic.some((code) => code === d.code),
  );
  const errors = review.filter((d) => d.severity === "error");
  const rest = review.filter((d) => d.severity === "warning");
  const changes = review.filter((d) => d.code === "CHAPTER_REPEAT" && d.severity === "info");
  const notes = review.filter((d) => d.severity === "info" && d.code !== "CHAPTER_REPEAT");
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <h2 className="font-semibold">
        {errors.length
          ? `Errores de composición (${errors.length})`
          : rest.length
            ? "Revisar composición"
            : "Composición correcta"}
      </h2>
      {changes.length > 0 && (
        <ul className="w-full space-y-2">
          {changes.map((diagnostic, i) => (
            <DiagnosticRow key={i} diagnostic={diagnostic} />
          ))}
        </ul>
      )}
      {errors.length > 0 && (
        <ul className="w-full space-y-2">
          {errors.map((diagnostic, i) => (
            <DiagnosticRow key={i} diagnostic={diagnostic} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer">Avisos por revisar ({rest.length})</summary>
          <ul className="mt-2 space-y-2">
            {rest.map((diagnostic, i) => (
              <DiagnosticRow key={i} diagnostic={diagnostic} />
            ))}
          </ul>
        </details>
      )}
      {notes.length > 0 && (
        <details>
          <summary className="cursor-pointer text-ink-soft">Notas ({notes.length})</summary>
          <ul className="mt-2 space-y-2">
            {notes.map((diagnostic, i) => (
              <DiagnosticRow key={i} diagnostic={diagnostic} />
            ))}
          </ul>
        </details>
      )}
      {count > 0 && (
        <details>
          <summary className="cursor-pointer text-ink-soft">Ajustes automáticos ({count})</summary>
          {groups.map(
            ({ code, items }) =>
              items.length > 0 && (
                <p key={code} className="mt-2 leading-relaxed text-ink-soft">
                  <strong>
                    {code === "ORPHAN"
                      ? "Párrafos movidos"
                      : code === "WIDOW"
                        ? "Líneas redistribuidas"
                        : "Páginas en blanco para abrir a la derecha"}{" "}
                    ({items.length})
                  </strong>{" "}
                  · Págs. {pageRanges(items.map((d) => d.page))}
                </p>
              ),
          )}
        </details>
      )}
    </div>
  );
}

function DiagnosticRow({ diagnostic }: { diagnostic: LayoutDiagnostic }) {
  const tono =
    diagnostic.severity === "error"
      ? "border-danger/40 bg-danger/5"
      : diagnostic.severity === "warning"
        ? "border-amber-500/40 bg-amber-500/5"
        : "border-ink/15 bg-ink/[0.02]";

  return (
    <li className={`rounded-sm border px-4 py-3 ${tono}`}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium text-ink">{TITULOS[diagnostic.code] ?? diagnostic.code}</span>
        {diagnostic.page ? (
          <span className="text-xs text-ink-muted">página {diagnostic.page}</span>
        ) : null}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{diagnostic.message}</p>
    </li>
  );
}

function pageRanges(pages: (number | undefined)[]) {
  const sorted = [...new Set(pages.filter((n): n is number => typeof n === "number"))].sort(
    (a, b) => a - b,
  );
  const labels: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]!;
    while (i + 1 < sorted.length && sorted[i + 1] === sorted[i]! + 1) i++;
    labels.push(start === sorted[i] ? String(start) : start + "–" + sorted[i]);
  }
  return labels.join(", ") || "—";
}
