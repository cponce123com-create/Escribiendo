"use client";

import { writePreference } from "@/lib/layout/preferences";
import { useActionState, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TypographyConfig } from "@escribiendo/editorial-engine";
import { FormMessage } from "@/components/forms/form-message";
import { updateEditionAction } from "@/lib/layout/actions";
import { initialActionState } from "@/lib/action-state";
import { ChapterOrnament } from "./ornament";
import type { LayoutProfileSummary, TemplateSummary } from "@/lib/layout/profiles";
import { trimLabels, trimPage } from "@/lib/layout/trim";
import {
  chapterHeading,
  sceneSchema,
  ornamentSchema,
  type Ornament,
  type SceneMark,
  chapterSchema,
  chapterLabels,
  type ChapterStyle,
} from "@/lib/layout/studio";

type Style = Pick<TemplateSummary, "id" | "name" | "description" | "page"> & {
  garamond?: boolean;
  body: TypographyConfig["body"];
  heading: TypographyConfig["heading1"];
};
interface Props {
  accountFavorite: string | null;
  ornament: Ornament;
  sample?: { title: string; text: string } | null;
  bookId: string;
  userId: string;
  templates: Style[];
  profiles: Omit<LayoutProfileSummary, "typography">[];
  appliedSize?: string;
  profileId?: string;
  selectedTemplateId: string | null;
  sceneMark: SceneMark;
  chapterStyle: ChapterStyle;
}
interface Choice {
  ornament: Ornament;
  style: string;
  size: string;
  scene: SceneMark;
  chapter: ChapterStyle;
  copy: boolean;
}
const mm = (n: number) => n.toLocaleString("es-PE", { maximumFractionDigits: 2 });

function subscribeDraft(notify: () => void) {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
}
function readDraft(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function restoreDraft(
  raw: string | null,
  templates: Style[],
  profiles: Props["profiles"],
): Choice | null {
  if (!raw) return null;
  try {
    const d: Choice = JSON.parse(raw);
    if (
      typeof d.size === "string" &&
      templates.some((t) => t.id === d.style) &&
      chapterSchema.safeParse(d.chapter).success &&
      (d.size === "template" ||
        Object.hasOwn(trimLabels, d.size) ||
        profiles.some((p) => p.id === d.size))
    ) {
      return {
        ornament: ornamentSchema.safeParse(d.ornament).data ?? "none",
        scene: sceneSchema.safeParse(d.scene).data ?? "* * *",
        style: d.style,
        size: d.size,
        chapter: d.chapter,
        copy: d.copy === true,
      };
    }
  } catch {
    return null;
  }
  return null;
}
export function EditionSelector({
  sample,
  bookId,
  userId,
  templates,
  profiles,
  profileId,
  appliedSize,
  selectedTemplateId,
  sceneMark,
  accountFavorite,
  ornament,
  chapterStyle,
}: Props) {
  const router = useRouter();
  const key = `layout:v1:${userId}:${bookId}`;
  const favoriteKey = "layout:favorite:v1:" + userId;
  const [favorite, setFavorite] = useState<string | null | undefined>(undefined);
  const storedFavorite = useSyncExternalStore(
    subscribeDraft,
    () => readDraft(favoriteKey),
    () => null,
  );
  const savedChoice = restoreDraft(
    favorite === undefined ? (accountFavorite ?? storedFavorite) : favorite,
    templates,
    profiles,
  );
  const [favoriteStatus, setFavoriteStatus] = useState("");
  const [syncing, setSyncing] = useState(false);
  async function remember(value: Choice | null) {
    setSyncing(true);
    try {
      const raw = await writePreference({ kind: "favorite", value });
      setFavorite(raw);
      setFavoriteStatus(raw ? "Favorita guardada en tu cuenta." : "Favorita eliminada.");
      try {
        localStorage.removeItem(favoriteKey);
      } catch {
        /* El servidor ya confirmó el cambio. */
      }
    } catch {
      setFavoriteStatus("No se pudo sincronizar la favorita. Vuelve a intentarlo.");
    } finally {
      setSyncing(false);
    }
  }
  const initial: Choice = {
    style: selectedTemplateId ?? templates[0]?.id ?? "",
    size: appliedSize ?? profileId ?? "template",
    scene: sceneMark,
    ornament,
    chapter: chapterStyle,
    copy: false,
  };
  const [edited, setDraft] = useState<Choice | null | undefined>(undefined);
  const [local, setLocal] = useState(true);
  const ready = useSyncExternalStore(
    subscribeDraft,
    () => true,
    () => false,
  );
  const raw = useSyncExternalStore(
    subscribeDraft,
    () => readDraft(key),
    () => null,
  );
  const draft = edited === undefined ? restoreDraft(raw, templates, profiles) : edited;
  const choice = draft ?? initial;
  const { style, size, chapter, copy } = choice;
  function change(patch: Partial<Choice>) {
    const next = { ...choice, ...patch };
    setDraft(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setLocal(true);
    } catch {
      setLocal(false);
    }
  }
  function chooseStyle(id: string) {
    // Al salir de una plantilla con perfil heredado, usar el tamaño del
    // nuevo estilo sin sobrescribir el perfil compartido de otros libros.
    change({
      style: id,
      copy: false,
      ...(!draft && size === profileId && id !== style ? { size: "template" } : {}),
    });
  }
  function clear() {
    setDraft(null);
    try {
      const current = restoreDraft(readDraft(key), templates, profiles);
      if (
        current &&
        draft &&
        current.style === draft.style &&
        current.size === draft.size &&
        current.chapter === draft.chapter &&
        current.scene === draft.scene &&
        current.ornament === draft.ornament &&
        current.copy === draft.copy
      )
        localStorage.removeItem(key);
    } catch {
      setLocal(false);
    }
  }
  const [state, action, pending] = useActionState(
    async (prev: typeof initialActionState, data: FormData) => {
      const result = await updateEditionAction(prev, data);
      if (result.status === "success") {
        clear();
        const next = data.get("next");
        if (next === "preview" || next === "export") router.push(`/books/${bookId}/${next}`);
      }
      return result;
    },
    initialActionState,
  );
  const template = templates.find((t) => t.id === style) ?? templates[0];
  if (!template) return <p>No hay plantillas disponibles.</p>;
  const saved = profiles.find((p) => p.id === size);
  const source =
    saved ??
    (size === appliedSize && style === selectedTemplateId
      ? profiles.find((p) => p.id === profileId)
      : undefined);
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
  const heading = chapterHeading(template.heading, chapter);
  const body = template.body;
  return (
    <form id="layout-edition" action={action} className="edition-controls space-y-4">
      <input type="hidden" name="bookId" value={bookId} />
      <fieldset disabled={!ready || pending || syncing} className="min-w-0 space-y-4">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <label className="field-label min-w-0">
            Estilo editorial
            <select
              className="field-input mt-2 min-h-11 w-full min-w-0"
              name="templateId"
              value={template.id}
              onChange={(e) => chooseStyle(e.target.value)}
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
              className="field-input mt-2 min-h-11 w-full min-w-0"
              name={copy && source ? undefined : "trim"}
              value={size}
              onChange={(e) => change({ size: e.target.value, copy: false })}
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
                      {p.id === profileId ? "En uso · " + p.name : p.name} · {p.pageWidthMm} ×{" "}
                      {p.pageHeightMm} mm
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        </div>
        {copy && source && <input type="hidden" name="trim" value={source.id} />}
        {source && (
          <label className="flex items-center gap-2 text-sm">
            <input
              name="copyProfile"
              value="yes"
              type="checkbox"
              checked={copy}
              onChange={(e) => change({ copy: e.target.checked })}
            />
            Crear una copia para este libro{" "}
            {source.usedBy > 1 && `(perfil compartido por ${source.usedBy} ediciones)`}
          </label>
        )}
        <div className="flex flex-wrap gap-3 text-sm">
          <button type="button" className="underline" onClick={() => remember(choice)}>
            Guardar favorita
          </button>
          {savedChoice && (
            <>
              <button
                type="button"
                className="underline"
                onClick={() => change({ ...savedChoice, copy: false })}
              >
                Usar favorita
              </button>
              <button type="button" className="underline" onClick={() => remember(null)}>
                Quitar favorita
              </button>
            </>
          )}
          <button
            type="button"
            className="underline"
            onClick={() =>
              change({
                size: "template",
                chapter: "template",
                ornament: "none",
                scene: "* * *",
                copy: false,
              })
            }
          >
            Restaurar estilo
          </button>
          {favoriteStatus && <span role="status">{favoriteStatus}</span>}
        </div>
        <details className="rounded-xl border border-line px-3">
          <summary className="cursor-pointer py-3 text-sm font-semibold">
            Comparar plantillas
          </summary>
          <div className="grid max-h-96 overflow-y-auto grid-cols-2 gap-2 pb-3 sm:grid-cols-3">
            {templates.map((t) => (
              <button
                type="button"
                key={t.id}
                aria-pressed={t.id === template.id}
                onClick={() => chooseStyle(t.id)}
                className={`min-w-0 rounded-lg border p-3 transition-colors motion-reduce:transition-none ${t.id === template.id ? "border-accent bg-accent/10" : "border-line hover:border-accent"}`}
              >
                <span
                  aria-hidden="true"
                  className="mx-auto mb-2 block max-w-28 h-36 overflow-hidden rounded-sm bg-white p-2 text-black shadow-sm"
                >
                  <span
                    className="block"
                    style={{
                      fontFamily: t.garamond ? "Cormorant Garamond" : t.heading.fontFamily,
                      textAlign: t.heading.alignment,
                      fontSize: t.heading.fontSizePt * 0.7,
                      fontWeight: t.heading.fontFamily === "sans-serif" ? 600 : 400,
                    }}
                  >
                    {sample?.title ?? "Capítulo I"}
                  </span>
                  <span
                    className="mt-1 block"
                    style={{
                      fontFamily: t.garamond ? "Cormorant Garamond" : t.body.fontFamily,
                      lineHeight: t.body.lineHeight,
                      textAlign: t.body.alignment,
                      fontSize: t.body.fontSizePt * 0.87,
                    }}
                  >
                    {sample?.text.slice(0, 175) ??
                      "La tarde caía sobre el valle. Las luces del pueblo se encendían."}
                  </span>
                </span>
                <span className="text-sm">{t.name}</span>
                <span aria-hidden="true" className="mt-1 block text-xs text-ink-muted">
                  {t.body.fontSizePt} pt · {t.body.lineHeight}
                </span>
              </button>
            ))}
          </div>
        </details>
        <div className="edition-sample grid items-center gap-4 rounded-xl bg-accent/5 p-4 sm:grid-cols-2 motion-safe:transition-colors focus-within:bg-accent/10">
          <div aria-hidden="true" className="mx-auto w-full max-w-52">
            <div
              className="w-full bg-[#fffdf7] text-[#25231e] shadow-md overflow-hidden [container-type:inline-size]"
              style={{ aspectRatio: w + "/" + h }}
            >
              <div
                style={{
                  paddingTop: (top / w) * 100 + "%",
                  paddingLeft: ((inner + gutter) / w) * 100 + "%",
                  paddingRight: (outer / w) * 100 + "%",
                }}
              >
                <div
                  className="overflow-hidden"
                  style={{ height: ((h - top - bottom) / w) * 100 + "cqw" }}
                >
                  <ChapterOrnament kind={choice.ornament} />
                  <div
                    style={{
                      fontFamily:
                        template.garamond && heading.fontFamily === "serif"
                          ? "Cormorant Garamond"
                          : heading.fontFamily,
                      fontSize: ((heading.fontSizePt * 25.4) / 72 / w) * 100 + "cqw",
                      textAlign: heading.alignment,
                      lineHeight: heading.lineHeight,
                      marginBlock: "7% 10%",
                      fontWeight: 700,
                    }}
                  >
                    {sample?.title ?? "Capítulo I"}
                  </div>
                  <div
                    style={{
                      fontFamily: template.garamond ? "Cormorant Garamond" : body.fontFamily,
                      fontSize: ((body.fontSizePt * 25.4) / 72 / w) * 100 + "cqw",
                      lineHeight: body.lineHeight,
                      textAlign: body.alignment,
                    }}
                  >
                    {sample?.text ??
                      "La tarde caía sobre el valle. Las luces del pueblo se encendían. Desde el puente se veía la última barca regresar a la orilla. Un niño la esperaba con una carta en la mano."}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            <label className="field-label">
              Títulos de capítulo
              <select
                name="chapterStyle"
                className="field-input mt-2 min-h-11 w-full min-w-0"
                value={chapter}
                onChange={(e) => change({ chapter: chapterSchema.parse(e.target.value) })}
              >
                {Object.entries(chapterLabels).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Adorno de capítulo
              <select
                name="ornament"
                className="field-input mt-2 min-h-11 w-full"
                value={choice.ornament}
                onChange={(e) => change({ ornament: ornamentSchema.parse(e.target.value) })}
              >
                <option value="none">Sin adorno</option>
                <option value="diamond">Rombos</option>
                <option value="star">Estrella</option>
                <option value="leaves">Rama de olivo</option>
              </select>
            </label>
            <label className="field-label">
              Separador de escenas
              <select
                className="field-input mt-2 min-h-11 w-full"
                name="sceneMark"
                value={choice.scene}
                onChange={(e) => change({ scene: sceneSchema.parse(e.target.value) })}
              >
                {sceneSchema.options.map((mark) => (
                  <option key={mark} value={mark}>
                    {mark}
                  </option>
                ))}
              </select>
            </label>
            <div aria-live="polite" className="space-y-1 text-sm text-ink-soft">
              <p className="font-semibold">
                {mm(w)} × {mm(h)} mm
              </p>
              <p>
                Área de texto de {mm(w - inner - gutter - outer)} × {mm(h - top - bottom)} mm
              </p>
              <p>
                {template.garamond && "Cormorant Garamond · "}Título de {heading.fontSizePt} pt ·
                Texto de {body.fontSizePt} pt
              </p>
              <p>
                {page.chapterStartsRecto
                  ? "Los capítulos empiezan a la derecha."
                  : "Los capítulos pueden empezar en ambos lados."}
              </p>
            </div>
            <p className="field-hint">
              {template.description} {sample ? "Muestra de tu manuscrito." : "Texto de ejemplo."}
            </p>
          </div>
        </div>
        {draft && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p role="status">
              {local
                ? "Borrador guardado en este dispositivo."
                : "No se pudo guardar el borrador local."}{" "}
              Aplica los cambios o continúa a Vista previa para guardarlos.
            </p>
            <button type="button" className="underline" onClick={clear}>
              Descartar cambios
            </button>
          </div>
        )}
        {(!draft || state.status === "error") && <FormMessage state={state} />}
        <button className="btn btn-primary min-h-11 w-full" type="submit">
          {pending ? "Guardando…" : "Aplicar plantilla"}
        </button>
        <div className="grid gap-2 sm:grid-cols-2">
          {draft ? (
            <>
              <button className="btn btn-secondary" name="next" value="preview">
                Guardar y previsualizar
              </button>
              <button className="btn btn-secondary" name="next" value="export">
                Guardar y exportar
              </button>
            </>
          ) : (
            <>
              {profileId && (
                <Link className="btn btn-secondary" href={`/books/${bookId}/preview`}>
                  Ver la vista previa paginada
                </Link>
              )}
              <Link className="btn btn-secondary" href={`/books/${bookId}/export`}>
                Siguiente: exportar →
              </Link>
            </>
          )}
        </div>
      </fieldset>
    </form>
  );
}
