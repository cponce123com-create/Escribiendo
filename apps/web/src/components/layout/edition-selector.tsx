"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { updateEditionAction } from "@/lib/layout/actions";
import { initialActionState } from "@/lib/action-state";
import type { LayoutProfileSummary, TemplateSummary } from "@/lib/layout/profiles";
import { trimLabels, trimPage } from "@/lib/layout/trim";

interface EditionSelectorProps {
  bookId: string;
  templates: Pick<TemplateSummary, "id" | "name" | "description" | "page">[];
  profiles: Omit<LayoutProfileSummary, "typography">[];
  selectedTemplateId: string | null;
  profileId?: string;
}

export function EditionSelector({
  bookId,
  templates,
  profiles,
  selectedTemplateId,
  profileId,
}: EditionSelectorProps) {
  const [state, formAction, pending] = useActionState(updateEditionAction, initialActionState);
  const [style, setStyle] = useState(selectedTemplateId);
  const [size, setSize] = useState(profileId ?? "template");
  const [changed, setChanged] = useState(false);
  const template = templates.find((t) => t.id === style) ?? templates[0];
  if (!template) return <p>No hay plantillas disponibles.</p>;
  const saved = profiles.find((p) => p.id === size);
  const page = saved ?? trimPage(template.page, size) ?? template.page;
  const {
    pageWidthMm: w,
    pageHeightMm: h,
    marginInnerMm: inner,
    marginOuterMm: outer,
    marginTopMm: top,
    marginBottomMm: bottom,
    gutterMm: gutter,
  } = page;
  const mm = (n: number) => n.toLocaleString("es-PE", { maximumFractionDigits: 2 });
  return (
    <form
      action={formAction}
      className="space-y-4"
      onChange={() => setChanged(true)}
      onSubmit={() => setChanged(false)}
    >
      <input type="hidden" name="bookId" value={bookId} />
      <fieldset disabled={pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="field-label min-w-0">
          Estilo editorial
          <select
            name="templateId"
            className="field-input mt-2 min-h-11 w-full min-w-0"
            value={template.id}
            onChange={(e) => setStyle(e.target.value)}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label min-w-0">
          Tamaño de página
          <select
            name="trim"
            className="field-input mt-2 min-h-11 w-full min-w-0"
            value={size}
            onChange={(e) => setSize(e.target.value)}
          >
            <option value="template">
              Según el estilo · {template.page.pageWidthMm} × {template.page.pageHeightMm} mm
            </option>
            {Object.entries(trimLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            {profiles.length > 0 && (
              <optgroup label="Perfiles guardados">
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === profileId ? "En uso" : p.name} · {p.pageWidthMm} × {p.pageHeightMm} mm
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      </fieldset>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-xl bg-accent/5 p-4">
        <svg
          aria-hidden="true"
          width="76"
          height="112"
          viewBox={`0 0 ${w} ${h}`}
          className="text-accent"
        >
          <rect
            width={w}
            height={h}
            fill="currentColor"
            fillOpacity=".08"
            stroke="currentColor"
            strokeWidth="4"
          />
          <rect
            x={inner + gutter}
            y={top}
            width={Math.max(0, w - inner - gutter - outer)}
            height={Math.max(0, h - top - bottom)}
            fill="none"
            stroke="currentColor"
            strokeDasharray="4 3"
          />
        </svg>
        <div className="space-y-1 text-sm text-ink-soft" aria-live="polite">
          <p className="font-semibold text-ink">
            {mm(w)} × {mm(h)} mm
          </p>
          <p>
            Área de texto de {mm(w - inner - gutter - outer)} × {mm(h - top - bottom)} mm
          </p>
          <p className="text-xs">
            {page.chapterStartsRecto
              ? "Los capítulos empiezan a la derecha."
              : "Los capítulos pueden empezar en ambos lados."}
          </p>
          {saved && saved.usedBy > 1 && <p>Perfil compartido por {saved.usedBy} ediciones.</p>}
        </div>
      </div>
      <p className="field-hint">{template.description}</p>
      <SubmitButton
        label="Aplicar plantilla"
        pendingLabel="Aplicando…"
        className="btn btn-primary min-h-11 w-full"
      />
      {changed ? (
        <p role="status" className="text-sm">
          Aplica los cambios antes de revisar o exportar el libro.
        </p>
      ) : (
        <FormMessage state={state} />
      )}
    </form>
  );
}
