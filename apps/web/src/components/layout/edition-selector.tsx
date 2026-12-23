"use client";

import { saveDesign, selectSample, writePreference } from "@/lib/layout/preferences";
import { startTransition, useActionState, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TypographyConfig } from "@escribiendo/editorial-engine";
import { FormMessage } from "@/components/forms/form-message";
import { updateEditionAction } from "@/lib/layout/actions";
import { initialActionState } from "@/lib/action-state";
import { ChapterOrnament } from "./ornament";
import type { LayoutProfileSummary, TemplateSummary } from "@/lib/layout/profiles";
import {
  mergeDesign,
  designSchema,
  designLabels,
  describeValue,
  type Design,
} from "@/lib/layout/edition-merge";
import { groupProfiles, isAutomaticProfile, profileLabel } from "@/lib/layout/profile-names";
import { CompositionPicker } from "./composition-picker";
import {
  compositions,
  trimLabels,
  trimChoices,
  trimPage,
  trimKey,
  splitTrim,
} from "@/lib/layout/trim";
import {
  overridesSchema,
  chapterHeading,
  sceneSchema,
  ornamentSchema,
  controlSchema,
  controls,
  readingSchema,
  readingStyle,
  readingLabels,
  chapterSchema,
  chapterLabels,
  type ChapterStyle,
} from "@/lib/layout/studio";

type Style = Pick<TemplateSummary, "id" | "name" | "description" | "page"> & {
  slug?: string;
  garamond?: boolean;
  serifStrokeEm?: number;
  body: TypographyConfig["body"];
  heading: TypographyConfig["heading1"];
};
interface Props {
  accountFavorite: string | null;
  initial: Design;
  parts?: { id: string; title: string }[];
  chapters: { id: string; title: string }[];
  designs: Awaited<ReturnType<typeof saveDesign>>;
  sample?: { id: string; title: string; text: string } | null;
  bookId: string;
  userId: string;
  templates: Style[];
  profiles: Omit<LayoutProfileSummary, "typography">[];
  profileId?: string;
}
type Choice = Design & { copy: boolean };
type Draft = { choice: Choice; base: Design };
function readBase(raw: string | null) {
  try {
    return designSchema.safeParse(JSON.parse(raw ?? "null")?.base).data;
  } catch {
    return undefined;
  }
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
        Object.hasOwn(trimChoices, d.size) ||
        profiles.some((p) => p.id === d.size))
    ) {
      return {
        control: controlSchema.safeParse(d.control).data ?? "editorial",
        reading: readingSchema.safeParse(d.reading).data ?? "template",
        omitRepeatedChapters: d.omitRepeatedChapters !== false,
        balanced: d.balanced === true,
        overrides: overridesSchema.safeParse(d.overrides).data ?? {},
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
  sample: firstSample,
  chapters,
  parts = [],
  designs,
  initial,
  bookId,
  userId,
  templates,
  profiles,
  profileId,
  accountFavorite,
}: Props) {
  const router = useRouter();
  const [sample, setSample] = useState(firstSample);
  const [loading, setLoading] = useState(false);
  const [past, setPast] = useState<Choice[]>([]);
  const [future, setFuture] = useState<Choice[]>([]);
  const [allProfiles, setAllProfiles] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [mode, setMode] = useState<"page" | "spread" | "compare">("page");
  const [other, setOther] = useState("");
  const [catalog, setCatalog] = useState(designs);
  const [label, setLabel] = useState("");
  async function readChapter(id: string) {
    setLoading(true);
    try {
      const next = await selectSample(bookId, id);
      if (next) setSample(next);
      else setFavoriteStatus("No se encontró el capítulo.");
    } catch {
      setFavoriteStatus("No se pudo abrir la muestra.");
    } finally {
      setLoading(false);
    }
  }
  async function storeDesign(name: string, value: Choice | null) {
    setSyncing(true);
    try {
      setCatalog(await saveDesign(name, value));
      setLabel("");
      setFavoriteStatus(value ? "Diseño guardado en tu cuenta." : "Diseño eliminado.");
    } catch {
      setFavoriteStatus("No se pudo guardar la colección. Admite hasta 20 diseños.");
    } finally {
      setSyncing(false);
    }
  }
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
  const [edited, setDraft] = useState<Draft | null | undefined>(undefined);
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
  const draft = edited === undefined ? restoreDraft(raw, templates, profiles) : edited?.choice;
  const base = (draft && (edited === undefined ? readBase(raw) : edited?.base)) ?? initial;
  const { design, conflicts } = mergeDesign(base, draft ?? initial, initial);
  const choice: Choice = { ...design, copy: draft?.copy ?? false };
  const labels = new Map([...templates, ...profiles].map((item) => [item.id, item.name]));
  function resolve(prefer: "mine" | "current") {
    if (!draft) return;
    setPast([]);
    setFuture([]);
    const resolved = mergeDesign(base, draft, initial, prefer).design;
    commit({ ...resolved, copy: prefer === "mine" && draft.copy }, initial);
  }
  const { style, size, chapter, copy } = choice;
  function change(patch: Partial<Choice>) {
    setPast([...past.slice(-39), choice]);
    setFuture([]);
    commit({ ...choice, ...patch });
  }
  function commit(next: Choice, from = initial) {
    setDraft({ choice: next, base: from });
    try {
      localStorage.setItem(key, JSON.stringify({ ...next, base: from }));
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
      size: splitTrim(size).base,
      copy: false,
      ...(!draft && size === profileId && id !== style ? { size: "template" } : {}),
    });
  }
  function clear() {
    setPast([]);
    setFuture([]);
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
        current.control === draft.control &&
        current.reading === draft.reading &&
        current.omitRepeatedChapters === draft.omitRepeatedChapters &&
        current.balanced === draft.balanced &&
        JSON.stringify(current.overrides) === JSON.stringify(draft.overrides) &&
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
  const { base: paperSize, mode: composition } = splitTrim(size);
  const modern = template.slug === "novela-auvernia";
  const saved = profiles.find((p) => p.id === size);
  const source =
    saved ??
    (size === initial.size && style === initial.style
      ? profiles.find((p) => p.id === profileId)
      : undefined);
  const current = profiles.find((p) => p.id === profileId);
  const { shown, automatic } = groupProfiles(profiles, [profileId, size]);
  const ownProfiles = shown.filter((p) => p !== current);
  const profileOption = (p: Props["profiles"][number]) => (
    <option key={p.id} value={p.id}>
      {p === current
        ? `En uso${isAutomaticProfile(p.name) ? "" : ` · ${p.name}`}`
        : profileLabel(p.name)}{" "}
      · {mm(p.pageWidthMm)} × {mm(p.pageHeightMm)} mm
    </option>
  );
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
  const custom = sample ? choice.overrides[sample.id] : undefined;
  const activeChapter = custom ?? chapter;
  const heading = chapterHeading(template.heading, activeChapter, choice.reading);
  const compareModes =
    modern && !saved ? compositions.filter((item) => item.id !== composition) : [];
  const otherMode = compareModes.find((item) => other === "margin:" + item.id);
  const alternate = otherMode
    ? {
        ...template,
        id: other,
        name: otherMode.label,
        page: { ...template.page, marginOuterMm: otherMode.outer },
      }
    : (templates.find((t) => t.id === other && t.id !== style) ??
      templates.find((t) => t.id !== style));
  const pair = mode !== "page";
  const body = readingStyle(choice.reading) ?? template.body;
  return (
    <form
      id="layout-edition"
      className="edition-controls space-y-4"
      onSubmit={(event) => {
        // El reinicio automático de la acción devolvía los selectores a la primera opción
        // aunque la muestra y el servidor ya reflejaran el nuevo diseño.
        event.preventDefault();
        if (pending || !ready || syncing || conflicts.length) return;
        const data = new FormData(
          event.currentTarget,
          (event.nativeEvent as SubmitEvent).submitter,
        );
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="designBase" value={JSON.stringify(base)} />
      <input type="hidden" name="bookId" value={bookId} />
      <input type="hidden" name="chapterOverrides" value={JSON.stringify(choice.overrides)} />
      {conflicts.length > 0 && (
        <section role="alert" className="panel mb-3 space-y-2 p-4 text-sm">
          <strong>Otra sesión modificó el mismo ajuste</strong>
          <ul>
            {conflicts.map(({ field, id, mine, current }) => (
              <li key={id ?? field}>
                <b>{chapters.find((c) => c.id === id)?.title ?? designLabels[field]}</b>
                <div>Tu borrador · {describeValue(field, mine, labels)}</div>
                <div>Guardado · {describeValue(field, current, labels)}</div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-secondary" type="button" onClick={() => resolve("current")}>
              Usar lo guardado
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => resolve("mine")}>
              Mantener mis cambios
            </button>
          </div>
          <p>Revisa el resultado y aplica la plantilla para guardar.</p>
        </section>
      )}
      <fieldset
        disabled={!ready || pending || syncing || conflicts.length > 0}
        className="min-w-0 space-y-4"
      >
        <div className="edition-settings min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="eyebrow">Diseño</strong>
            <div className="flex gap-3 text-sm text-accent">
              <button
                type="button"
                className="disabled:opacity-40"
                disabled={!past.length}
                onClick={() => {
                  setFuture([choice, ...future]);
                  setPast(past.slice(0, -1));
                  commit(past.at(-1)!);
                }}
              >
                Deshacer
              </button>
              <button
                type="button"
                className="disabled:opacity-40"
                disabled={!future.length}
                onClick={() => {
                  setPast([...past, choice]);
                  setFuture(future.slice(1));
                  commit(future[0]!);
                }}
              >
                Rehacer
              </button>
            </div>
          </div>
          <div className="grid min-w-0 gap-3">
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
            <div className="relative min-w-0">
              <label className="field-label block min-w-0">
                Tamaño de página
                <select
                  className="field-input mt-2 min-h-11 w-full min-w-0"
                  value={paperSize}
                  onChange={(e) =>
                    change({
                      size:
                        modern && Object.hasOwn(trimChoices, e.target.value)
                          ? trimKey(e.target.value, composition)
                          : e.target.value,
                      copy: false,
                    })
                  }
                >
                  {/* Si el libro usa un tamaño de la lista, su perfil sería la misma opción repetida. */}
                  {current &&
                    ([size, initial.size].includes(current.id) ||
                      !isAutomaticProfile(current.name)) &&
                    profileOption(current)}
                  <option value="template">
                    Según el estilo · {template.page.pageWidthMm} × {template.page.pageHeightMm} mm
                  </option>
                  {Object.entries(trimLabels).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                  {ownProfiles.length > 0 && (
                    <optgroup label="Mis perfiles">{ownProfiles.map(profileOption)}</optgroup>
                  )}
                  {allProfiles && automatic.length > 0 && (
                    <optgroup label="De otros libros y plantillas">
                      {automatic.map(profileOption)}
                    </optgroup>
                  )}
                </select>
              </label>
              {/* En la línea del título: «Aplicar plantilla» debe seguir a la vista en un portátil. */}
              {automatic.length > 0 && (
                <button
                  type="button"
                  className="absolute right-0 top-0 whitespace-nowrap text-xs text-accent underline"
                  aria-expanded={allProfiles}
                  onClick={() => setAllProfiles(!allProfiles)}
                >
                  {allProfiles
                    ? "Ocultar otros libros"
                    : `Ver de otros libros (${automatic.length})`}
                </button>
              )}
            </div>
          </div>
          <input type="hidden" name="trim" value={copy && source ? source.id : size} />
          {!saved && (
            <CompositionPicker
              showMargins={modern}
              bookId={bookId}
              design={choice}
              page={page}
              disabled={pending || !!conflicts.length}
              choose={(id) => change({ size: trimKey(paperSize, id), copy: false })}
            />
          )}
          {modern && saved && (
            <p className="text-xs text-ink-muted">
              El perfil define los márgenes. Selecciona un tamaño estándar para comparar
              composiciones.
            </p>
          )}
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
          <button className="btn btn-primary min-h-11 w-full" type="submit">
            {pending ? "Guardando…" : "Aplicar plantilla"}
          </button>
          <div className={draft || profileId ? "grid gap-2 sm:grid-cols-2" : "grid"}>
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
          {(!draft || state.status === "error") && !state.fieldErrors?.designBase && (
            <FormMessage state={state} />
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
                  onClick={() =>
                    change({ ...savedChoice, overrides: choice.overrides, copy: false })
                  }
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
                  reading: "template",
                  control: "editorial",
                  omitRepeatedChapters: true,
                  balanced: true,
                  overrides: {},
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
          <label className="field-label">
            Cuerpo del texto
            <select
              name="reading"
              className="field-input mt-2"
              value={choice.reading ?? "template"}
              onChange={(e) => change({ reading: readingSchema.parse(e.target.value) })}
            >
              {Object.entries(readingLabels).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="min-w-0 space-y-2">
            <legend className="field-label">Control tipográfico</legend>
            <div className="grid grid-cols-3 gap-1">
              {Object.entries(controls).map(([id, option]) => (
                <label key={id} className="cursor-pointer text-center">
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="control"
                    value={id}
                    checked={(choice.control ?? "editorial") === id}
                    onChange={() => change({ control: controlSchema.parse(id), balanced: true })}
                  />
                  <span className="block rounded-lg border px-1 py-2 text-xs peer-checked:border-current peer-checked:bg-teal-500/10 peer-checked:font-bold peer-focus-visible:ring-2">
                    {option.label}
                    <span className="mt-1 block font-normal">{option.lines} líneas</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="text-xs text-ink-soft">
              Mínimo a cada lado del salto de página.{" "}
              {choice.control === "strict"
                ? "Puede dejar más espacio en blanco."
                : "Editorial es la opción predeterminada."}
            </p>
          </fieldset>
          <label className="flex gap-2 items-start text-sm">
            <input
              type="checkbox"
              className="mt-1"
              name="balance"
              value="yes"
              checked={choice.balanced}
              onChange={(e) => change({ balanced: e.target.checked })}
            />
            <span>
              Justificación equilibrada
              <span className="block text-xs text-ink-soft">
                {choice.control === "strict"
                  ? "Evita guiones consecutivos"
                  : "Hasta dos guiones consecutivos"}{" "}
                · Ajuste de espacios
              </span>
            </span>
          </label>
          <label className="flex gap-2 items-start text-sm">
            <input
              type="checkbox"
              className="mt-1"
              name="omitRepeatedChapters"
              value="yes"
              checked={choice.omitRepeatedChapters !== false}
              onChange={(e) => change({ omitRepeatedChapters: e.target.checked })}
            />
            <span>
              Omitir capítulos duplicados
              <span className="block text-xs text-ink-soft">
                Si un capítulo completo se repite al final del anterior, la vista previa y el PDF
                muestran una sola copia. El manuscrito y las ilustraciones se conservan.
              </span>
            </span>
          </label>
          {parts.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Títulos de parte · {parts.length}
              </summary>
              {parts.map((part) => (
                <label className="field-label mt-2 block" key={part.id}>
                  {part.title}
                  <select
                    className="field-input w-full"
                    value={choice.overrides[part.id] ?? "template"}
                    onChange={(e) => {
                      const overrides = { ...choice.overrides };
                      const next = chapterSchema.parse(e.target.value);
                      if (next === "template") delete overrides[part.id];
                      else overrides[part.id] = next;
                      change({ overrides });
                    }}
                  >
                    {chapterSchema.options.map((id) => (
                      <option key={id} value={id}>
                        {id === "template" ? "Heredar estilo general" : chapterLabels[id]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </details>
          )}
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
          <details className="rounded-xl border border-line px-3 text-sm">
            <summary className="cursor-pointer py-3 font-semibold">
              Mis diseños ({catalog.length})
            </summary>
            <div className="space-y-3 pb-3">
              {catalog.map((d) => {
                const candidate = restoreDraft(JSON.stringify(d.choice), templates, profiles);
                return (
                  <div key={d.name} className="flex justify-between gap-3">
                    <button
                      type="button"
                      className="text-left underline disabled:opacity-50"
                      disabled={!candidate}
                      onClick={() =>
                        candidate && change({ ...candidate, overrides: choice.overrides })
                      }
                    >
                      {d.name}
                      {!candidate && " · Perfil no disponible"}
                    </button>
                    <button
                      type="button"
                      aria-label={"Eliminar " + d.name}
                      onClick={() => storeDesign(d.name, null)}
                    >
                      Eliminar
                    </button>
                  </div>
                );
              })}
              <input
                className="field-input"
                maxLength={50}
                placeholder="Nombre del diseño"
                aria-label="Nombre del diseño"
                value={label}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) => setLabel(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => storeDesign(label, choice)}
                disabled={!label.trim()}
              >
                {catalog.some((d) => d.name === label.trim())
                  ? "Actualizar diseño"
                  : "Guardar diseño"}
              </button>
            </div>
          </details>
          <details className="rounded-xl border border-line px-3">
            <summary className="cursor-pointer py-3 text-sm font-semibold">
              Comparar plantillas
            </summary>
            <div className="grid max-h-80 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-1.5 overflow-y-auto pb-3">
              {templates.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  aria-pressed={t.id === template.id}
                  title={t.description ?? undefined}
                  onClick={() => chooseStyle(t.id)}
                  className={`flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg border px-2 py-1 text-left transition-colors motion-reduce:transition-none ${t.id === template.id ? "border-accent bg-accent/10" : "border-line hover:border-accent"}`}
                >
                  {ready && (
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-sm bg-white text-lg text-black shadow-sm"
                      style={{
                        fontFamily: t.garamond ? "Cormorant Garamond" : t.heading.fontFamily,
                        fontWeight: t.serifStrokeEm ? 700 : 400,
                      }}
                    >
                      Aa
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm">{t.name}</span>
                  <span aria-hidden="true" className="shrink-0 text-xs text-ink-muted">
                    {t.body.fontSizePt} pt · {t.page.pageWidthMm} × {t.page.pageHeightMm}
                  </span>
                </button>
              ))}
            </div>
          </details>
        </div>
        <div className="studio-chapters min-w-0 space-y-3">
          <p className="eyebrow">Capítulos · {chapters.length}</p>
          {chapters.length > 0 ? (
            <>
              <select
                className="field-input studio-chapter-select"
                disabled={loading}
                aria-label="Elegir capítulo de muestra"
                value={sample?.id ?? ""}
                onChange={(e) => readChapter(e.target.value)}
              >
                {!sample && (
                  <option value="" disabled>
                    Selecciona un capítulo
                  </option>
                )}
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <span hidden id="custom-title-description">
                Título personalizado
              </span>
              <div className="studio-list" role="group" aria-label="Capítulos de muestra">
                {chapters.map((c) => (
                  <button
                    className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-accent/5 aria-pressed:bg-accent/10 aria-pressed:font-semibold aria-pressed:text-accent"
                    type="button"
                    disabled={loading}
                    key={c.id}
                    aria-pressed={sample?.id === c.id}
                    aria-describedby={
                      choice.overrides[c.id] ? "custom-title-description" : undefined
                    }
                    onClick={() => readChapter(c.id)}
                  >
                    {c.title}
                    {choice.overrides[c.id] && (
                      <span aria-hidden="true" title="Título personalizado">
                        {" "}
                        · ✦
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {sample && (
                <label className="field-label">
                  Título de este capítulo
                  <select
                    className="field-input mt-2"
                    disabled={loading}
                    value={custom ?? ""}
                    onChange={(e) => {
                      const overrides = { ...choice.overrides };
                      if (e.target.value)
                        overrides[sample.id] = chapterSchema.parse(e.target.value);
                      else delete overrides[sample.id];
                      change({ overrides });
                    }}
                  >
                    <option value="">Usar el estilo general</option>
                    {chapterSchema.options
                      .filter((s) => s !== "template")
                      .map((s) => (
                        <option key={s} value={s}>
                          {chapterLabels[s]}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-soft">Agrega un capítulo para ver tu texto.</p>
          )}
        </div>
        <div
          className="edition-sample min-w-0 rounded-xl border border-line bg-accent/5 p-3"
          aria-busy={loading}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex rounded-lg border border-line bg-surface p-1">
              {(["page", "spread", "compare"] as const).map((m, i) => (
                <button
                  type="button"
                  className="min-h-9 rounded-md px-2 aria-pressed:bg-accent aria-pressed:text-white"
                  key={m}
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                >
                  {["Página", "Pliego", "Comparar"][i]}
                </button>
              ))}
            </div>
            <div className="flex items-center">
              <button
                className="p-2"
                type="button"
                aria-label="Reducir muestra"
                disabled={zoom <= 0.5}
                onClick={() => setZoom(zoom - 0.25)}
              >
                −
              </button>
              <button type="button" title="Ajustar muestra" onClick={() => setZoom(1)}>
                {zoom * 100} %
              </button>
              <button
                type="button"
                className="p-2"
                aria-label="Ampliar muestra"
                disabled={zoom >= 2}
                onClick={() => setZoom(zoom + 0.25)}
              >
                +
              </button>
            </div>
          </div>
          {mode === "compare" && (
            <select
              className="field-input mt-2"
              aria-label="Comparar con"
              value={alternate?.id}
              onChange={(e) => setOther(e.target.value)}
            >
              {compareModes.map((item) => (
                <option key={item.id} value={"margin:" + item.id}>
                  {item.label} · {mm(item.outer)} mm
                </option>
              ))}
              {templates
                .filter((t) => t.id !== style)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          )}
          <div
            tabIndex={0}
            role="region"
            aria-label="Vista de la maqueta"
            className="max-h-[67vh] overflow-auto py-5 focus-visible:outline-2 focus-visible:outline-accent"
          >
            {/* La política de producción bloquea los atributos de estilo del
                HTML inicial. Montar la geometría en el cliente, como en el lector. */}
            {ready ? (
              <div
                style={{ width: zoom * 100 + "%", maxWidth: (pair ? 870 : 430) * zoom + "px" }}
                className="mx-auto"
              >
                {mode === "compare" && alternate ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[template, alternate].map((t) => {
                      const sheet =
                        t === template
                          ? page
                          : otherMode
                            ? { ...page, marginOuterMm: otherMode.outer }
                            : !draft && size === profileId
                              ? t.page
                              : (saved ?? trimPage(t.page, paperSize) ?? t.page);
                      return (
                        <div key={t.id} className="min-w-0">
                          <p className="text-center text-xs font-semibold">{t.name}</p>
                          <p className="mb-2 text-center text-xs">
                            {mm(sheet.pageWidthMm)} × {mm(sheet.pageHeightMm)} mm ·{" "}
                            {(readingStyle(choice.reading) ?? t.body).fontSizePt} pt · Exterior{" "}
                            {mm(sheet.marginOuterMm)} mm
                          </p>
                          <SampleSheet
                            page={sheet}
                            template={t}
                            chapter={activeChapter}
                            choice={choice}
                            sample={sample}
                            spread={false}
                          />
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      className="btn btn-secondary sm:col-span-2"
                      onClick={() => {
                        if (otherMode) {
                          setOther("margin:" + composition);
                          change({ size: trimKey(paperSize, otherMode.id), copy: false });
                        } else {
                          setOther(style);
                          chooseStyle(alternate.id);
                        }
                      }}
                    >
                      Usar {alternate.name}
                    </button>
                  </div>
                ) : (
                  <SampleSheet
                    page={page}
                    template={template}
                    chapter={activeChapter}
                    choice={choice}
                    sample={sample}
                    spread={mode === "spread"}
                  />
                )}
              </div>
            ) : (
              <div
                aria-hidden="true"
                className="mx-auto aspect-[148/210] max-w-[430px] bg-surface"
              />
            )}
          </div>
          <p className="text-center text-xs text-ink-soft">
            {loading
              ? "Cargando capítulo…"
              : mode === "compare"
                ? "Comparación orientativa · " + (sample?.title ?? "Texto de ejemplo")
                : "Muestra orientativa · " + mm(w) + " × " + mm(h) + " mm"}
          </p>
        </div>
      </fieldset>
    </form>
  );
}

function SampleSheet({
  template,
  chapter,
  page,
  choice,
  sample,
  spread,
}: {
  template: Style;
  chapter: ChapterStyle;
  page: Style["page"] | Props["profiles"][number];
  choice: Choice;
  sample: Props["sample"];
  spread: boolean;
}) {
  const {
    pageWidthMm: w,
    pageHeightMm: h,
    marginInnerMm: inner,
    marginOuterMm: outer,
    marginTopMm: top,
    marginBottomMm: bottom,
    gutterMm: gutter,
  } = page;
  const reading = readingStyle(choice.reading);
  const stroke = reading?.serifStrokeEm ?? template.serifStrokeEm;
  const body = reading
      ? { ...template.body, ...reading, fontFamily: "serif" as const }
      : template.body,
    heading = chapterHeading(template.heading, chapter, choice.reading);
  const font = (family: string) =>
    (reading ? reading.serifFace === "garamond" : template.garamond) && family === "serif"
      ? "Cormorant Garamond"
      : family;
  const pt = (v: number) => ((v * 25.4) / 72 / w) * 100 + "cqw";
  const text =
    sample?.text ??
    "La tarde caía sobre el valle. Las luces del pueblo se encendían. Desde el puente se veía la última barca regresar a la orilla. Un niño la esperaba con una carta en la mano.";
  return (
    <div aria-hidden="true" className="flex shadow-md">
      {(spread ? [0, 1] : [0]).map((i) => (
        <div
          key={i}
          className="edition-sheet relative shrink-0 min-w-0 overflow-hidden bg-[#fffdf7] text-[#25231e] [container-type:inline-size]"
          style={{
            width: spread ? "50%" : "100%",
            color: reading || template.serifStrokeEm ? "#000" : undefined,
            backgroundColor: template.serifStrokeEm ? "#fff" : undefined,
            aspectRatio: w + "/" + h,
            boxShadow: spread ? "inset " + (i ? 1 : -1) + "px 0 8px #39251018" : undefined,
          }}
        >
          <div
            className="absolute overflow-hidden"
            style={{
              top: (top / h) * 100 + "%",
              bottom: (bottom / h) * 100 + "%",
              left: ((spread && !i ? outer : inner + gutter) / w) * 100 + "%",
              right: ((spread && !i ? inner + gutter : outer) / w) * 100 + "%",
            }}
          >
            <div
              style={{
                height: "100%",
                columnWidth: "100cqw",
                columnGap: 0,
                columnFill: "auto",
                transform: i ? "translateX(-100%)" : undefined,
              }}
            >
              <div
                style={{
                  paddingTop:
                    chapter === "book20" || chapter === "book16"
                      ? pt(heading.spaceBeforePt + (heading.chapterSinkPt ?? 36))
                      : "9%",
                  paddingBottom: pt(heading.spaceAfterPt),
                }}
              >
                <ChapterOrnament kind={choice.ornament} />
                <div
                  style={{
                    fontFamily: font(heading.fontFamily),
                    textAlign: heading.alignment,
                    textWrap: "balance",
                    fontSize: pt(heading.fontSizePt),
                    fontWeight: 700,
                    lineHeight: heading.lineHeight,
                    marginTop: "4%",
                  }}
                >
                  {sample?.title ?? "Capítulo I"}
                </div>
              </div>
              <div
                lang="es"
                style={{
                  fontFamily: font(body.fontFamily),
                  WebkitTextStrokeWidth:
                    stroke && body.fontFamily === "serif" ? stroke + "em" : undefined,
                  fontSize: pt(body.fontSizePt),
                  lineHeight: body.lineHeight,
                  textAlign: choice.balanced ? "justify" : body.alignment,
                  hyphens: choice.balanced ? "auto" : "manual",
                }}
              >
                {text.split("\n").map((paragraph, n) => (
                  <p
                    key={n}
                    style={{ textIndent: n ? (body.firstLineIndentMm / w) * 100 + "cqw" : 0 }}
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
