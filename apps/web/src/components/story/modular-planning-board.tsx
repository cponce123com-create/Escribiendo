"use client";
import { formatNumber, plural } from "@/lib/ui/format";
import { PlanningProgressTable } from "./planning-progress-table";
import {
  useState,
  useTransition,
  useCallback,
  useMemo,
  useDeferredValue,
  useEffect,
  useRef,
  type DragEvent,
  type FormEvent,
  type CSSProperties,
} from "react";
import { useStudioMode } from "@/components/app/studio-mode";
import Link from "next/link";
import Image from "next/image";
import { StudioIcon } from "@/components/books/studio-icon";
import { planVisual, planProgress, planTone, planWriting } from "@/lib/story/modular/presentation";
import { Dialog } from "@/components/forms/dialog";
import { FormMessage } from "@/components/forms/form-message";
import type { ActionState } from "@/lib/action-state";
import {
  PLAN_KIND_LABELS,
  PLAN_STATUS_LABELS,
  PLAN_STATUS_VALUES,
  type PlanKind,
} from "@/lib/story/labels";
import { planSubtree } from "@/lib/story/modular/archive";
import { validParent, planDiagnostics } from "@/lib/story/modular/structure";
import { modularPlanAction } from "@/lib/story/modular/actions";
import { buildPlannedChapterPrompt } from "@/lib/story/modular/chapter-prompt";
import type { ModularPlanData, ModularItem } from "@/lib/story/modular/queries";

type Modal = {
  mode:
    | "edit"
    | "move"
    | "delete"
    | "apply"
    | "import"
    | "outline"
    | "template"
    | "inspect"
    | "manage"
    | "plan"
    | "trash"
    | "clear"
    | "status"
    | "guide";
  id?: string;
  kind?: PlanKind;
  parentId?: string;
  version: number;
  sourceKey: string;
  structural?: boolean;
};
const kindLabel = (kind: PlanKind) => (kind === "ACT" ? "Parte" : PLAN_KIND_LABELS[kind]);
function EditCard({
  data,
  modal,
  busy,
  submit,
  onDirty,
}: {
  data: ModularPlanData;
  modal: Modal;
  busy: boolean;
  submit: (fields: Record<string, string>) => void;
  onDirty?: () => void;
}) {
  const item = data.items.find((n) => n.id === modal.id);
  const [values, setValues] = useState({
    title: item?.title ?? "",
    labels: planVisual(item?.visual).labels.join(", "),
    imageAssetId: planVisual(item?.visual).imageAssetId ?? "",
    tone: planVisual(item?.visual).tone,
    kind: item?.kind ?? modal.kind ?? "CHAPTER",
    parentId: item?.parentId ?? modal.parentId ?? "",
    sectionId: item?.sectionId ?? "",
    summary: item?.summary ?? "",
    goal: item?.goal ?? "",
    conflict: item?.conflict ?? "",
    outcome: item?.outcome ?? "",
    targetWords: String(item?.targetWords ?? ""),
    status: item?.status ?? "IDEA",
  });
  const set = (key: keyof typeof values, value: string) =>
    setValues((old) => ({ ...old, [key]: value }));
  function save(event: FormEvent) {
    event.preventDefault();
    submit({ operation: "save", id: item?.id ?? "", ...values });
  }
  const parents = data.items.filter(
    (n) => n.id !== item?.id && validParent(values.kind as PlanKind, n.kind),
  );
  const links = data.sections.filter((s) =>
    values.kind === "ACT"
      ? s.type === "PART"
      : values.kind === "CHAPTER" && ["CHAPTER", "PROLOGUE", "EPILOGUE"].includes(s.type),
  );
  return (
    <form onSubmit={save} onChange={onDirty} className="space-y-4">
      <div className="plan-dialog-body space-y-4">
        <label className="field-label">
          Título
          <input
            className="field-input"
            value={values.title}
            maxLength={300}
            required
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field-label">
            Tipo
            <select
              className="field-input"
              value={values.kind}
              onChange={(e) =>
                setValues((old) => ({
                  ...old,
                  kind: e.target.value as PlanKind,
                  parentId: "",
                  sectionId: "",
                }))
              }
            >
              {(["ACT", "CHAPTER", "SCENE", "SEQUENCE", "OTHER"] as const).map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Contenedor
            <select
              className="field-input"
              value={values.parentId}
              onChange={(e) => set("parentId", e.target.value)}
            >
              <option value="">Sin ubicar · nivel principal</option>
              {parents.map((n) => (
                <option key={n.id} value={n.id}>
                  {kindLabel(n.kind)} · {n.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(() => {
          const section = data.sections.find((section) => section.id === values.sectionId);
          return section && section.title !== values.title ? (
            <div className="alert" role="status">
              <p>
                El título difiere del manuscrito. Para aplicar el plan, revisa el título de la
                sección vinculada.
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  set("title", section.title);
                  onDirty?.();
                }}
              >
                Usar título del manuscrito
              </button>
            </div>
          ) : null;
        })()}
        <label className="field-label">
          Resumen previsto
          <textarea
            className="field-input"
            rows={4}
            maxLength={20000}
            value={values.summary}
            onChange={(e) => set("summary", e.target.value)}
            placeholder="Qué sucede, qué cambia y por qué importa."
          />
        </label>
        <label className="field-label">
          Etiquetas (separadas por comas)
          <input
            className="field-input"
            value={values.labels}
            maxLength={300}
            placeholder="Duelo, Inicio, Memoria…"
            onChange={(e) => set("labels", e.target.value)}
          />
          <span className="text-xs text-ink-muted">
            Hasta 8 etiquetas de 24 caracteres; tú defines los temas.
          </span>
        </label>
        {values.kind === "ACT" ? (
          <details className="plan-visual-options">
            <summary>Apariencia de la parte</summary>
            <label className="field-label">
              Color de la parte
              <select
                className="field-input"
                aria-label="Color de la parte"
                value={values.tone}
                onChange={(e) => set("tone", e.target.value)}
              >
                {[
                  ["auto", "Automático"],
                  ["blue", "Azul"],
                  ["mint", "Verde"],
                  ["amber", "Ámbar"],
                  ["rose", "Rosa"],
                  ["violet", "Violeta"],
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Imagen de referencia
              <select
                className="field-input"
                aria-label="Imagen de referencia"
                value={values.imageAssetId}
                onChange={(e) => set("imageAssetId", e.target.value)}
              >
                <option value="">Paisaje decorativo del estudio</option>
                {values.imageAssetId &&
                !(data.assets ?? []).some((asset) => asset.assetId === values.imageAssetId) ? (
                  <option value={values.imageAssetId} disabled>
                    Imagen no disponible · Elige otra
                  </option>
                ) : null}
                {(data.assets ?? []).map((asset) => (
                  <option key={asset.assetId} value={asset.assetId}>
                    {asset.caption || asset.originalFilename || "Imagen de la biblioteca"}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs text-ink-muted">
              Elige una imagen ya subida a la biblioteca del libro desde el editor. Esta referencia
              visual no se añade al manuscrito ni se exporta.
            </p>
          </details>
        ) : null}
        <label className="field-label">
          Objetivo narrativo
          <textarea
            className="field-input"
            rows={2}
            maxLength={3000}
            value={values.goal}
            onChange={(e) => set("goal", e.target.value)}
            placeholder="Qué aporta esta parte, capítulo o escena."
          />
        </label>
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-ink">
            Arco, conflicto y desarrollo
          </summary>
          <div className="mt-3 space-y-3">
            <label className="field-label">
              Conflicto
              <textarea
                className="field-input"
                rows={2}
                maxLength={3000}
                value={values.conflict}
                onChange={(e) => set("conflict", e.target.value)}
              />
            </label>
            <label className="field-label">
              Cierre o cambio al finalizar
              <textarea
                className="field-input"
                rows={2}
                maxLength={3000}
                value={values.outcome}
                onChange={(e) => set("outcome", e.target.value)}
              />
            </label>
            <label className="field-label">
              Extensión orientativa (palabras)
              <input
                className="field-input"
                type="number"
                min={1}
                max={100000}
                value={values.targetWords}
                onChange={(e) => set("targetWords", e.target.value)}
              />
            </label>
          </div>
        </details>
        <label className="field-label">
          Estado de trabajo
          <select
            className="field-input"
            value={values.status}
            onChange={(e) => set("status", e.target.value)}
          >
            {PLAN_STATUS_VALUES.map((s) => (
              <option key={s} value={s}>
                {PLAN_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        {values.kind !== "SCENE" ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-ink">
              Vincular con el manuscrito existente
            </summary>
            <label className="field-label mt-3">
              Sección vinculada
              <select
                className="field-input"
                value={values.sectionId}
                onChange={(e) => set("sectionId", e.target.value)}
              >
                <option value="">Todavía no está en el manuscrito</option>
                {values.sectionId && !links.some((section) => section.id === values.sectionId) ? (
                  <option value={values.sectionId} disabled>
                    Vínculo no disponible · selecciona otra opción
                  </option>
                ) : null}
                {links
                  .filter((s) => !data.items.some((n) => n.id !== item?.id && n.sectionId === s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
              </select>
            </label>
            <p className="field-hint">Vincular no cambia el texto ni el título de la sección.</p>
          </details>
        ) : null}
      </div>
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? "Guardando…" : "Guardar tarjeta"}
      </button>
    </form>
  );
}
function MoveCard({
  data,
  modal,
  busy,
  submit,
  workflow = false,
}: {
  data: ModularPlanData;
  modal: Modal;
  busy: boolean;
  workflow?: boolean;
  submit: (fields: Record<string, string>) => void;
}) {
  const item = data.items.find((n) => n.id === modal.id)!;
  const [parentId, setParentId] = useState(item.parentId ?? "");
  const [beforeId, setBeforeId] = useState("");
  const [status, setStatus] = useState(item.status);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(
          workflow
            ? { operation: "status", id: item.id, status }
            : { operation: "move", id: item.id, parentId, beforeId },
        );
      }}
      className="space-y-4"
    >
      {workflow ? (
        <label className="field-label">
          Estado de destino
          <select
            className="field-input"
            aria-label="Estado de destino"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            {PLAN_STATUS_VALUES.map((state) => (
              <option key={state} value={state}>
                {PLAN_STATUS_LABELS[state]}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <label className="field-label">
            Destino
            <select
              className="field-input"
              aria-label="Destino"
              value={parentId}
              onChange={(e) => {
                setParentId(e.target.value);
                setBeforeId("");
              }}
            >
              <option value="">Sin ubicar · nivel principal</option>
              {data.items
                .filter((n) => n.id !== item.id && validParent(item.kind, n.kind))
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {kindLabel(n.kind)} · {n.title}
                  </option>
                ))}
            </select>
          </label>
          <label className="field-label">
            Posición
            <select
              className="field-input"
              aria-label="Posición"
              value={beforeId}
              onChange={(e) => setBeforeId(e.target.value)}
            >
              <option value="">Al final del destino</option>
              {data.items
                .filter((n) => n.id !== item.id && (n.parentId ?? "") === parentId)
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    Antes de «{n.title}»
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy
          ? workflow
            ? "Guardando…"
            : "Moviendo…"
          : workflow
            ? "Guardar estado"
            : "Mover tarjeta"}
      </button>
    </form>
  );
}
function TemplateForm({
  busy,
  submit,
}: {
  busy: boolean;
  submit: (fields: Record<string, string>) => void;
}) {
  const [template, setTemplate] = useState("THREE_ACTS");
  const [count, setCount] = useState("0");
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit({ operation: "template", template, chapterCount: count });
      }}
    >
      <p className="text-sm text-ink-soft">
        Crea contenedores y títulos provisionales. No se inventan personajes, escenas ni argumentos.
        Puedes renombrar y reorganizar todas las tarjetas.
      </p>
      <label className="field-label">
        Modelo inicial
        <select
          className="field-input"
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
        >
          <option value="THREE_ACTS">Tres actos · planteamiento, desarrollo y desenlace</option>
          <option value="FIVE_PARTS">Cinco partes libres</option>
        </select>
      </label>
      <label className="field-label">
        Capítulos iniciales
        <input
          className="field-input"
          type="number"
          min={0}
          max={100}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          required
        />
      </label>
      <p className="field-hint">
        Deja 0 para crear solo las partes. Si indicas capítulos, se reparten en orden entre las
        partes.
      </p>
      <button className="btn btn-primary" disabled={busy} type="submit">
        Crear esquema inicial
      </button>
    </form>
  );
}
function ClearPlanForm({
  count,
  busy,
  submit,
}: {
  count: number;
  busy: boolean;
  submit: (fields: Record<string, string>) => void;
}) {
  const [confirmation, setConfirmation] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit({ operation: "clear", confirmation });
      }}
    >
      <p>
        Se enviarán {count} tarjetas a la papelera del plan. Se conservarán los textos y la
        estructura del manuscrito.
      </p>
      <label className="field-label">
        Escribe ELIMINAR para confirmar
        <input
          className="field-input"
          value={confirmation}
          autoComplete="off"
          onChange={(event) => setConfirmation(event.target.value)}
        />
      </label>
      <button
        type="submit"
        className="btn btn-primary"
        disabled={busy || confirmation !== "ELIMINAR"}
      >
        {busy ? "Eliminando…" : "Sí, vaciar el plan"}
      </button>
    </form>
  );
}
export function ModularPlanningBoard({
  data,
  canManage,
  initialSearch = "",
  initialTrashOpen = false,
}: {
  data: ModularPlanData;
  canManage: boolean;
  initialSearch?: string;
  initialTrashOpen?: boolean;
}) {
  const { advanced } = useStudioMode();
  const [view, setView] = useState<"structure" | "flow" | "timeline" | "advance">("structure");
  const [density, setDensity] = useState<"map" | "cards">("map");
  const compact = view === "structure" && density === "map";
  const [expanded, setExpanded] = useState(false);
  const boardRef = useRef<HTMLElement>(null);
  const focusManagerAfterMutationRef = useRef(false);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        setExpanded(false);
        expandButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    boardRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [expanded]);
  const [query, setQuery] = useState(initialSearch);
  const [kind, setKind] = useState("ALL");
  const [modal, setModal] = useState<Modal | null>(
    initialTrashOpen
      ? { mode: "trash", version: data.book.narrativeVersion, sourceKey: data.manuscriptKey }
      : null,
  );
  const [message, setMessage] = useState<ActionState>({ status: "idle" });
  const [busy, startTransition] = useTransition();
  useEffect(() => {
    if (busy || modal || !focusManagerAfterMutationRef.current) return;
    focusManagerAfterMutationRef.current = false;
    boardRef.current?.querySelector<HTMLButtonElement>("[data-plan-manager]")?.focus();
  }, [busy, modal]);
  const [dragId, setDragId] = useState<string | null>(null);
  const outlineRef = useRef<HTMLTextAreaElement>(null);
  const guideRef = useRef<HTMLTextAreaElement>(null);
  const dirtyRef = useRef(false);
  const editingRef = useRef(false);
  const pendingRef = useRef(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const [discardPending, setDiscardPending] = useState(false);
  const close = useCallback(() => {
    if (pendingRef.current) return;
    if (editingRef.current && dirtyRef.current) setDiscardPending(true);
    else setModal(null);
  }, []);
  function open(mode: Modal["mode"], item?: ModularItem, newKind?: PlanKind, parentId?: string) {
    if (busy) return;
    setMessage({ status: "idle" });
    dirtyRef.current = false;
    editingRef.current = mode === "edit";
    setDiscardPending(false);
    setModal({
      mode,
      id: item?.id,
      kind: newKind,
      parentId,
      version: data.book.narrativeVersion,
      sourceKey: data.manuscriptKey,
    });
  }
  function run(fields: Record<string, string>, pinned = modal) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    startTransition(async () => {
      try {
        const form = new FormData();
        Object.entries({
          bookId: data.book.id,
          version: String(pinned?.version ?? data.book.narrativeVersion),
          sourceKey: pinned?.sourceKey ?? data.manuscriptKey,
          ...fields,
        }).forEach(([k, v]) => form.set(k, v));
        const result = await modularPlanAction({ status: "idle" }, form);
        setMessage(result);
        if (result.status === "success") {
          dirtyRef.current = false;
          editingRef.current = false;
          setModal(null);
          if (["delete", "clear", "restore"].includes(fields.operation ?? ""))
            focusManagerAfterMutationRef.current = true;
        }
      } catch {
        setMessage({
          status: "error",
          message: "No se pudo conectar. Conserva la edición y vuelve a intentarlo.",
        });
      } finally {
        pendingRef.current = false;
      }
    });
  }
  const groups = useMemo(() => {
    const map = new Map<string | null, ModularItem[]>();
    for (const item of data.items) {
      const group = map.get(item.parentId) ?? [];
      group.push(item);
      map.set(item.parentId, group);
    }
    return map;
  }, [data.items]);
  const children = useCallback((id: string | null) => groups.get(id) ?? [], [groups]);

  // Índice prenormalizado: evita volver a concatenar y convertir a minúsculas
  // cada tarjeta en cada pulsación de la búsqueda.
  const searchIndex = useMemo(
    () =>
      new Map(
        data.items.map((item) => [
          item.id,
          `${item.title} ${item.summary ?? ""} ${item.goal ?? ""}`.toLocaleLowerCase("es"),
        ]),
      ),
    [data.items],
  );

  const deferredQuery = useDeferredValue(query);
  const term = deferredQuery.toLocaleLowerCase("es").trim();

  const matched = useMemo(() => {
    const set = new Set<string>();
    for (const item of data.items) {
      if (kind !== "ALL" && item.kind !== kind) continue;
      if (term && !(searchIndex.get(item.id) ?? "").includes(term)) continue;
      set.add(item.id);
    }
    return set;
  }, [data.items, kind, term, searchIndex]);

  const visibleIds = useMemo(() => {
    const set = new Set(matched);
    for (const item of [...data.items].reverse())
      if (set.has(item.id) && item.parentId) set.add(item.parentId);
    return set;
  }, [matched, data.items]);

  const matches = useCallback((item: ModularItem) => matched.has(item.id), [matched]);
  const visible = useCallback((item: ModularItem) => visibleIds.has(item.id), [visibleIds]);
  function drag(event: DragEvent, id: string) {
    event.stopPropagation();
    event.dataTransfer.setData("text/plain", id);
    event.dataTransfer.effectAllowed = "move";
    setDragId(id);
  }
  function drop(event: DragEvent, parentId: string | null, beforeId: string | null = null) {
    event.preventDefault();
    event.stopPropagation();
    if (!canManage || busy) return;
    const id = event.dataTransfer.getData("text/plain");
    setDragId(null);
    if (!data.items.some((n) => n.id === id) || id === beforeId) return;
    run({ operation: "move", id, parentId: parentId ?? "", beforeId: beforeId ?? "" }, null);
  }
  function dropCard(event: DragEvent, target: ModularItem) {
    if (view === "flow") {
      event.preventDefault();
      event.stopPropagation();
      const id = event.dataTransfer.getData("text/plain");
      setDragId(null);
      if (canManage && !busy && data.items.some((n) => n.id === id))
        run({ operation: "status", id, status: target.status }, null);
      return;
    }
    const moving = data.items.find((n) => n.id === event.dataTransfer.getData("text/plain"));
    if (moving?.kind === "SCENE" && target.kind === "CHAPTER") drop(event, target.id);
    else drop(event, target.parentId, target.id);
  }
  const chapterNumbers = useMemo(
    () => new Map(data.items.filter((n) => n.kind === "CHAPTER").map((n, i) => [n.id, i + 1])),
    [data.items],
  );
  const writing = useMemo(
    () => planWriting(data.items, data.sections),
    [data.items, data.sections],
  );
  const writtenById = useMemo(
    () => new Map(writing.chapters.map((chapter) => [chapter.id, chapter.written])),
    [writing.chapters],
  );
  const sectionById = useMemo(
    () => new Map(data.sections.map((section) => [section.id, section])),
    [data.sections],
  );
  function navigateCard(
    item?: ModularItem,
    newKind?: PlanKind,
    parentId?: string,
    mode: Modal["mode"] = "edit",
  ) {
    if (dirtyRef.current) {
      setMessage({
        status: "error",
        message: "Guarda o descarta los cambios de esta tarjeta antes de abrir otra.",
      });
      return;
    }
    open(canManage ? mode : "inspect", item, newKind, parentId);
  }
  function manageButton(item: ModularItem, part = false) {
    return canManage ? (
      <button
        type="button"
        className="plan-node-menu"
        aria-label={`${part ? "Gestionar parte" : "Gestionar"} «${item.title}»`}
        title="Editar, mover o eliminar del plan"
        disabled={busy}
        onClick={() => open("manage", item)}
      >
        ⋮
      </button>
    ) : null;
  }
  function compactCard(item: ModularItem) {
    const visual = planVisual(item.visual);
    const count = children(item.id).length;
    return (
      <article
        className={`plan-map-card ${dragId === item.id ? "is-dragging" : ""}`}
        data-plan-id={item.id}
        draggable={canManage && !busy}
        onDragStart={(e) => drag(e, item.id)}
        onDragEnd={() => setDragId(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => dropCard(e, item)}
      >
        <button
          type="button"
          className="plan-map-open"
          aria-label={`${canManage ? "Editar" : "Ver"} «${item.title}»`}
          title={item.title}
          onClick={() => open(canManage ? "edit" : "inspect", item)}
        >
          <span className="plan-map-number">
            {item.kind === "CHAPTER" ? String(chapterNumbers.get(item.id)).padStart(2, "0") : "◇"}
          </span>
          <span className="plan-map-copy">
            <span className="plan-map-name">{item.title}</span>
            {item.summary ? <span className="plan-map-summary">{item.summary}</span> : null}
            {visual.labels.length ? (
              <span className="plan-map-labels">
                {visual.labels.slice(0, 2).map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </span>
            ) : null}
          </span>
          <span
            className={`plan-map-status plan-state-${item.status.toLowerCase()}`}
            role="img"
            aria-label={`Estado: ${PLAN_STATUS_LABELS[item.status]}`}
            title={PLAN_STATUS_LABELS[item.status]}
          >
            {item.status === "DONE" ? <StudioIcon name="check" width={12} height={12} /> : <span />}
          </span>
          {count ? (
            <span className="plan-map-children" aria-label={`${count} escenas o módulos`}>
              {count}
            </span>
          ) : null}
        </button>
        {manageButton(item)}
      </article>
    );
  }
  function card(item: ModularItem, nested = false) {
    if (compact) return compactCard(item);
    const scenes = children(item.id);
    const section = item.sectionId ? sectionById.get(item.sectionId) : undefined;
    const written = writtenById.get(item.id);
    return (
      <article
        className={`plan-card ${nested ? "plan-card-scene" : ""} ${dragId === item.id ? "is-dragging" : ""}`}
        data-plan-id={item.id}
        draggable={canManage && !busy}
        onDragStart={(e) => drag(e, item.id)}
        onDragEnd={() => setDragId(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => dropCard(e, item)}
      >
        <div className="plan-card-meta">
          <span>
            {item.kind === "CHAPTER"
              ? `Capítulo ${chapterNumbers.get(item.id)}`
              : kindLabel(item.kind)}
          </span>
          <span className={`plan-state plan-state-${item.status.toLowerCase()}`}>
            {PLAN_STATUS_LABELS[item.status]}
          </span>
        </div>
        <h4>
          {canManage ? (
            <button
              type="button"
              className="plan-title-button"
              aria-label={`Editar «${item.title}»`}
              onClick={() => open("edit", item)}
            >
              {item.title}
            </button>
          ) : (
            item.title
          )}
        </h4>
        {item.summary ? (
          <p className="plan-card-summary">{item.summary}</p>
        ) : (
          <p className="plan-card-empty">Todavía sin resumen previsto.</p>
        )}
        {item.goal && !nested ? (
          <p className="plan-card-goal">
            <strong>Propósito</strong> {item.goal}
          </p>
        ) : null}
        {item.sectionId && !section ? (
          <p className="plan-card-warning">
            La sección vinculada ya no está disponible. Revisa el vínculo desde Editar.
          </p>
        ) : null}
        {section && section.title !== item.title ? (
          <p className="plan-card-warning">
            El título difiere del manuscrito. Revisa el vínculo antes de aplicar.
          </p>
        ) : null}
        <div className="plan-card-footer">
          <span>
            {item.targetWords
              ? `${item.targetWords.toLocaleString("es-ES")} palabras`
              : item.kind === "CHAPTER"
                ? `${scenes.length} escenas`
                : ""}
            {written !== null && written !== undefined
              ? ` · ${formatNumber(written)} escritas`
              : ""}
          </span>
          {canManage ? (
            <button
              type="button"
              disabled={busy}
              aria-label={`Mover «${item.title}»`}
              onClick={() => open("move", item)}
            >
              Mover ↗
            </button>
          ) : null}
        </div>
        {manageButton(item)}
        {section ? (
          <div className="plan-card-links">
            <Link href={`/books/${data.book.id}/sections/${section.id}`}>Abrir editor</Link>
            {item.kind === "CHAPTER" ? (
              <Link href={`/planning?book=${data.book.id}&view=guides&section=${section.id}`}>
                Guía para IA →
              </Link>
            ) : null}
          </div>
        ) : null}
        {view === "structure" && !nested && scenes.length ? (
          <details className="plan-scenes">
            <summary>Escenas · {scenes.length}</summary>
            <ol>
              {scenes.filter(visible).map((s) => (
                <li key={s.id}>{card(s, true)}</li>
              ))}
            </ol>
          </details>
        ) : null}
        {canManage && view === "structure" && item.kind === "CHAPTER" ? (
          <button
            type="button"
            className="plan-add-scene"
            onClick={() => open("edit", undefined, "SCENE", item.id)}
          >
            + Añadir escena
          </button>
        ) : null}
      </article>
    );
  }
  const parts = useMemo(() => data.items.filter((n) => n.kind === "ACT"), [data.items]);
  const chapters = useMemo(() => data.items.filter((n) => n.kind === "CHAPTER"), [data.items]);
  const done = useMemo(() => chapters.filter((n) => n.status === "DONE").length, [chapters]);
  const progress = useMemo(() => planProgress(data.items), [data.items]);
  const notes = useMemo(() => planDiagnostics(data.items), [data.items]);
  const outline = useMemo(
    () =>
      data.items
        .map(
          (n) =>
            `${n.kind === "SCENE" ? "    " : n.parentId ? "  " : ""}${kindLabel(n.kind)}: ${n.title}\n${n.summary ?? ""}${n.goal ? `\nObjetivo: ${n.goal}` : ""}${n.conflict ? `\nConflicto: ${n.conflict}` : ""}${n.outcome ? `\nCierre: ${n.outcome}` : ""}`,
        )
        .join("\n\n"),
    [data.items],
  );
  const modalItem = data.items.find((n) => n.id === modal?.id);
  let chapterPrompt = "";
  let chapterPromptError = "";
  if (modal?.mode === "guide" && modal.id) {
    try {
      chapterPrompt = buildPlannedChapterPrompt({
        bookTitle: data.book.title,
        items: data.items,
        chapterId: modal.id,
        master: data.book.masterBrief,
      });
    } catch (error) {
      chapterPromptError =
        error instanceof Error ? error.message : "No se pudo preparar la guía del capítulo.";
    }
  }
  const deleting =
    modal?.mode === "delete" && modalItem ? planSubtree(data.items, modalItem.id) : [];
  const trash = data.trash ?? { items: [], total: 0, page: 1, pages: 1 };
  return (
    <section
      ref={boardRef}
      tabIndex={-1}
      className={`modular-planner reference-planner ${compact ? "is-map" : ""} ${view === "structure" && !compact ? "is-list" : ""} ${expanded ? "is-expanded" : ""}`}
      aria-labelledby="modular-plan-title"
      style={
        {
          "--plan-columns": Math.min(
            5,
            Math.max(
              1,
              parts.filter(visible).length +
                (!parts.length || children(null).some((n) => n.kind !== "ACT" && visible(n))
                  ? 1
                  : 0),
            ),
          ),
        } as CSSProperties
      }
    >
      <header className="plan-overview">
        <div className="plan-heading">
          <StudioIcon name="book" className="plan-heading-icon" />
          <div>
            <h2 id="modular-plan-title">El esqueleto de tu libro</h2>
            <p>
              {parts.length} partes · {chapters.length} capítulos · Planifica, organiza y desarrolla
              tu historia
            </p>
          </div>
        </div>
        <div className="plan-view-switch" role="group" aria-label="Vista del tablero">
          <button
            type="button"
            aria-pressed={compact}
            onClick={() => {
              setView("structure");
              setDensity("map");
            }}
          >
            <StudioIcon name="grid" width={16} height={16} />
            Tablero
          </button>
          <button
            type="button"
            aria-pressed={view === "structure" && !compact}
            onClick={() => {
              setView("structure");
              setDensity("cards");
            }}
          >
            <StudioIcon name="list" width={16} height={16} />
            Lista
          </button>
          <button
            type="button"
            aria-pressed={view === "timeline"}
            onClick={() => setView("timeline")}
          >
            <StudioIcon name="timeline" width={16} height={16} />
            Línea de tiempo
          </button>
          <button
            type="button"
            aria-pressed={view === "advance"}
            onClick={() => setView("advance")}
          >
            <StudioIcon name="check" width={16} height={16} />
            Avance
          </button>
        </div>
        <div className="plan-progress-summary" aria-label="Progreso del libro">
          <div>
            <strong>{progress.percent}%</strong>
            <span>
              {progress.done} / {progress.total} capítulos terminados
            </span>
          </div>
          <progress max={100} value={progress.percent} aria-label="Capítulos terminados" />
          {writing.written > 0 || writing.target > 0 ? (
            <span>
              {formatNumber(writing.written)}
              {writing.target > 0 ? ` de ${formatNumber(writing.target)}` : ""} palabras escritas
            </span>
          ) : null}
        </div>
      </header>
      <div className="plan-toolbar">
        <div className="plan-toolbar-navigation">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={view === "flow"}
            onClick={() => setView("flow")}
          >
            Flujo de trabajo
          </button>
          {canManage ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              data-plan-manager
              onClick={() => open("plan")}
            >
              Gestionar plan
            </button>
          ) : null}
          <button
            ref={expandButtonRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <StudioIcon name="expand" width={15} height={15} />
            {expanded ? "Salir del tablero ampliado" : "Ampliar tablero"}
          </button>
        </div>
        {canManage ? (
          <div className="plan-toolbar-actions">
            {!data.items.length ? (
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy}
                onClick={() => open("template")}
              >
                Crear esquema inicial
              </button>
            ) : null}
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={busy}
              onClick={() => open("edit", undefined, "ACT")}
            >
              + Parte
            </button>
            <button
              className="btn btn-primary btn-sm"
              type="button"
              disabled={busy}
              onClick={() => open("edit", undefined, "CHAPTER")}
            >
              + Capítulo
            </button>
          </div>
        ) : null}
      </div>
      <details
        className="plan-options"
        key={`${view}-${density}`}
        open={!compact && view !== "advance"}
      >
        <summary>
          Buscar y revisar el plan
          {notes.length ? ` · ${plural(notes.length, "aviso", "avisos")}` : ""}
        </summary>
        <div className="plan-filter-row">
          <label className="sr-only" htmlFor="modular-search">
            Buscar en la estructura
          </label>
          <input
            id="modular-search"
            className="field-input"
            type="search"
            placeholder="Buscar capítulos, escenas o ideas…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label className="sr-only" htmlFor="modular-kind">
            Tipo de tarjeta
          </label>
          <select
            id="modular-kind"
            className="field-input"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="ALL">Todos los tipos</option>
            <option value="CHAPTER">Capítulos</option>
            <option value="SCENE">Escenas</option>
            <option value="ACT">Partes</option>
          </select>
        </div>
        {notes.length ? (
          <details className="plan-diagnostics">
            <summary>
              Revisión del plan · {notes.length}{" "}
              {notes.length === 1 ? "observación" : "observaciones"}
            </summary>
            <ul>
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </details>
        ) : null}
        <p className="plan-help">
          {canManage
            ? "Arrastra las tarjetas o usa «Mover» con teclado o desde el móvil. "
            : "Vista de lectura. "}
          El tablero y el manuscrito se sincronizan solo cuando aplicas la estructura.
        </p>
      </details>
      {modal === null ? <FormMessage state={message} /> : null}
      {canManage && writing.unlinked > 0 ? (
        <div className="plan-sync-notice" role="status">
          <p>
            <strong>
              {data.items.length === 0
                ? `Tu manuscrito ya tiene ${plural(writing.unlinked, "parte o capítulo", "partes y capítulos")}.`
                : `${plural(writing.unlinked, "capítulo o parte del manuscrito no está", "capítulos o partes del manuscrito no están")} en el plan.`}
            </strong>{" "}
            Tráelos para ver su avance. El texto no cambia.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => run({ operation: "import" }, null)}
          >
            {data.items.length === 0 ? "Crear el plan desde mi manuscrito" : "Añadirlos al plan"}
          </button>
        </div>
      ) : null}
      <div
        className="plan-board-scroll"
        role="region"
        aria-label={
          view === "structure"
            ? "Partes y capítulos"
            : view === "timeline"
              ? "Recorrido del libro"
              : view === "advance"
                ? "Avance por capítulo"
                : "Estados de escritura"
        }
        tabIndex={0}
      >
        {view === "advance" ? (
          <PlanningProgressTable
            bookId={data.book.id}
            chapters={chapters}
            progress={writing.chapters}
            visible={matches}
            busy={busy}
            canManage={canManage}
            edit={(item) => open(canManage ? "edit" : "inspect", item)}
            setStatus={(ids, status) =>
              run({ operation: "bulkStatus", ids: ids.join(","), status }, null)
            }
          />
        ) : null}
        <div className="plan-board-columns" hidden={view === "advance"}>
          {view === "advance" ? null : view === "timeline" ? (
            <div className="plan-timeline">
              <p>Secuencia del libro por orden de lectura. No asigna fechas a la historia.</p>
              <ol>
                {data.items
                  .filter((n) => n.kind !== "SCENE" && visible(n))
                  .map((item) => (
                    <li
                      key={item.id}
                      className={`plan-tone-${planTone(
                        item.kind === "ACT"
                          ? item.visual
                          : data.items.find((p) => p.id === item.parentId)?.visual,
                        Math.max(
                          0,
                          parts.findIndex(
                            (p) => p.id === (item.kind === "ACT" ? item.id : item.parentId),
                          ),
                        ),
                      )}`}
                    >
                      <span className="plan-timeline-mark" />
                      {item.kind === "ACT" ? (
                        <button
                          type="button"
                          className="plan-timeline-part"
                          onClick={() => open(canManage ? "edit" : "inspect", item)}
                        >
                          {item.title}
                        </button>
                      ) : (
                        compactCard(item)
                      )}
                    </li>
                  ))}
              </ol>
            </div>
          ) : view === "structure" ? (
            <>
              {!parts.length || children(null).some((n) => n.kind !== "ACT" && visible(n)) ? (
                <section
                  className="plan-column plan-column-loose"
                  tabIndex={0}
                  aria-label="Sin parte"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => drop(e, null)}
                >
                  <header>
                    <div>
                      <span className="plan-column-kicker">Punto de partida</span>
                      <h3>Sin parte</h3>
                    </div>
                    <span className="plan-column-count">
                      {children(null).filter((n) => n.kind !== "ACT").length}
                    </span>
                  </header>
                  <p className="plan-column-description">
                    Ideas y capítulos por ubicar en el recorrido.
                  </p>
                  <ol className="plan-card-list">
                    {children(null)
                      .filter((n) => n.kind !== "ACT" && visible(n))
                      .map((n) => (
                        <li key={n.id}>{card(n)}</li>
                      ))}
                  </ol>
                  {!data.items.length ? (
                    <div className="plan-empty">
                      <strong>Todo libro empieza con una decisión.</strong>
                      <p>Añade una parte o tu primer capítulo. No se crea contenido de ejemplo.</p>
                    </div>
                  ) : null}
                  {canManage ? (
                    <button
                      type="button"
                      className="plan-add-card"
                      onClick={() => open("edit", undefined, "CHAPTER")}
                    >
                      + Capítulo sin parte
                    </button>
                  ) : null}
                </section>
              ) : null}
              {parts.filter(visible).map((part) => (
                <section
                  key={part.id}
                  className={`plan-column plan-tone-${planTone(part.visual, parts.indexOf(part))}`}
                  tabIndex={0}
                  aria-label={`Parte: ${part.title}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => drop(e, part.id)}
                >
                  <header
                    draggable={canManage && !busy}
                    onDragStart={(e) => drag(e, part.id)}
                    onDragEnd={() => setDragId(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const moving = data.items.find(
                        (n) => n.id === e.dataTransfer.getData("text/plain"),
                      );
                      if (moving?.kind === "ACT") drop(e, null, part.id);
                      else drop(e, part.id);
                    }}
                  >
                    <span className="plan-part-number">{parts.indexOf(part) + 1}</span>
                    <div className="plan-part-heading">
                      <span className="plan-column-kicker">
                        PARTE{" "}
                        {new Intl.NumberFormat("es", { maximumFractionDigits: 0 }).format(
                          parts.indexOf(part) + 1,
                        )}
                      </span>
                      <h3>{part.title}</h3>
                    </div>
                    {canManage ? (
                      <button
                        type="button"
                        className="plan-more"
                        aria-label={`Editar parte «${part.title}»`}
                        onClick={() => open("edit", part)}
                      >
                        <StudioIcon name="pen" width={14} height={14} />
                      </button>
                    ) : null}
                  </header>
                  {compact ? (
                    <div className="plan-part-image">
                      <Image
                        src={
                          (data.assets ?? []).find(
                            (asset) => asset.assetId === planVisual(part.visual).imageAssetId,
                          )?.url || "/images/studio/mountain-header.webp"
                        }
                        width={640}
                        height={140}
                        alt=""
                        unoptimized
                      />
                    </div>
                  ) : null}
                  {part.summary ? (
                    <p className="plan-column-description" title={part.summary}>
                      {part.summary}
                    </p>
                  ) : null}
                  <div className="plan-part-tools">
                    <span>
                      {planProgress(children(part.id)).done} /{" "}
                      {planProgress(children(part.id)).total} capítulos
                    </span>
                    <progress
                      max={100}
                      value={planProgress(children(part.id)).percent}
                      aria-label={`Progreso de ${part.title}`}
                    />
                    {canManage ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Añadir capítulo a «${part.title}»`}
                          onClick={() => open("edit", undefined, "CHAPTER", part.id)}
                          className="plan-part-add"
                        >
                          <StudioIcon name="plus" width={14} height={14} />
                        </button>
                        {manageButton(part, true)}
                      </>
                    ) : null}
                  </div>
                  <ol className="plan-card-list">
                    {children(part.id)
                      .filter(visible)
                      .map((n) => (
                        <li key={n.id}>{card(n)}</li>
                      ))}
                  </ol>
                  {canManage ? (
                    <button
                      type="button"
                      className="plan-add-card"
                      onClick={() => open("edit", undefined, "CHAPTER", part.id)}
                    >
                      + Añadir capítulo
                    </button>
                  ) : null}
                </section>
              ))}
            </>
          ) : (
            PLAN_STATUS_VALUES.map((status) => (
              <section
                key={status}
                className="plan-column"
                tabIndex={0}
                aria-label={`Estado: ${PLAN_STATUS_LABELS[status]}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const id = e.dataTransfer.getData("text/plain");
                  setDragId(null);
                  if (canManage && !busy && data.items.some((n) => n.id === id))
                    run({ operation: "status", id, status }, null);
                }}
              >
                <header>
                  <div>
                    <span className="plan-column-kicker">Flujo de trabajo</span>
                    <h3>{PLAN_STATUS_LABELS[status]}</h3>
                  </div>
                  <span className="plan-column-count">
                    {data.items.filter((n) => n.kind !== "ACT" && n.status === status).length}
                  </span>
                </header>
                <ol className="plan-card-list">
                  {data.items
                    .filter((n) => n.kind !== "ACT" && n.status === status && matches(n))
                    .map((n) => (
                      <li key={n.id}>
                        <div className="plan-breadcrumb">
                          {data.items.find((p) => p.id === n.parentId)?.title ?? "Sin contenedor"}
                        </div>
                        {card(n)}
                      </li>
                    ))}
                </ol>
              </section>
            ))
          )}
        </div>
      </div>
      <footer className="plan-bottom-actions">
        {canManage ? (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => open("import")}
            >
              Traer del manuscrito
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !chapters.length}
              onClick={() => open("apply")}
            >
              Aplicar estructura al manuscrito
            </button>
          </>
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => open("outline")}>
          Copiar estructura
        </button>
        <span className="text-xs text-ink-muted" role="status">
          {busy ? "Guardando cambios…" : `Revisión del plan ${data.book.narrativeVersion}`}
        </span>
      </footer>
      <div className="plan-bottom-panels">
        <section className="plan-quick-tools" aria-label="Herramientas rápidas">
          <h3>Herramientas rápidas</h3>
          <div>
            <Link href={`/books/${data.book.id}/notes`}>
              <StudioIcon name="note" />
              Notas del libro
            </Link>
            <Link href={`/characters?book=${data.book.id}`}>
              <StudioIcon name="people" />
              Personajes
            </Link>
            {advanced && (
              <>
                <Link href={`/worlds?book=${data.book.id}`}>
                  <StudioIcon name="pin" />
                  Lugares
                </Link>
                <Link href={`/narrative?book=${data.book.id}`}>
                  <StudioIcon name="timeline" />
                  Laboratorio
                </Link>
              </>
            )}
            <Link href={`/planning?book=${data.book.id}&view=guides`}>
              <StudioIcon name="bulb" />
              Guías para IA
            </Link>
          </div>
        </section>
        <section className="plan-book-overview" aria-label="Vista general del libro">
          <h3>Vista general del libro</h3>
          <div>
            <span>
              <StudioIcon name="book" />
              <strong>{parts.length}</strong>
              <small>partes</small>
            </span>
            <span>
              <StudioIcon name="note" />
              <strong>{chapters.length}</strong>
              <small>capítulos</small>
            </span>
            <span>
              <StudioIcon name="pen" />
              <strong>{done}</strong>
              <small>terminados</small>
            </span>
            <div className="plan-overall-progress">
              <strong>{progress.percent}%</strong>
              <progress max={100} value={progress.percent} aria-label="Progreso total" />
            </div>
          </div>
        </section>
      </div>
      <Dialog
        key={`${modal?.mode ?? "closed"}-${modal?.id ?? "plan"}`}
        abierto={modal !== null}
        titulo={
          modal?.mode === "manage"
            ? `Gestionar «${modalItem?.title ?? "tarjeta"}»`
            : modal?.mode === "plan"
              ? "Gestionar el plan"
              : modal?.mode === "trash"
                ? "Papelera del plan"
                : modal?.mode === "clear"
                  ? "Eliminar todo el plan"
                  : modal?.mode === "status"
                    ? "Cambiar estado"
                    : modal?.mode === "guide"
                      ? "Guía del capítulo para IA"
                      : modal?.mode === "edit"
                        ? modal.id
                          ? "Editar tarjeta"
                          : "Nueva tarjeta"
                        : modal?.mode === "move"
                          ? "Mover tarjeta"
                          : modal?.mode === "apply"
                            ? "Aplicar estructura al manuscrito"
                            : modal?.mode === "import"
                              ? "Traer estructura existente"
                              : modal?.mode === "template"
                                ? "Esquema inicial del libro"
                                : modal?.mode === "delete"
                                  ? "Eliminar del plan"
                                  : "Estructura literaria"
        }
        onCerrar={close}
      >
        {modal?.mode === "plan" ? (
          <div className="plan-management-actions">
            <button type="button" className="btn btn-secondary" onClick={() => open("trash")}>
              Papelera ({trash.total})
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => open("import")}>
              Traer del manuscrito
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!chapters.length}
              onClick={() => open("apply")}
            >
              Aplicar estructura al manuscrito
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => open("outline")}>
              Copiar estructura
            </button>
            <button
              type="button"
              className="btn btn-ghost text-danger"
              disabled={!data.items.length}
              onClick={() => open("clear")}
            >
              Eliminar todo el plan
            </button>
          </div>
        ) : null}
        {modal?.mode === "manage" && modalItem ? (
          <div className="plan-management-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => open("edit", modalItem)}
            >
              Editar tarjeta
            </button>
            {modalItem.kind === "ACT" ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => open("edit", undefined, "CHAPTER", modalItem.id)}
              >
                Añadir capítulo
              </button>
            ) : null}
            {modalItem.kind === "CHAPTER" ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => open("edit", undefined, "SCENE", modalItem.id)}
                >
                  Añadir escena
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => open("guide", modalItem)}
                >
                  Preparar guía para IA
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModal({ ...modal, mode: "move", structural: true })}
            >
              Mover
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => open("status", modalItem)}
            >
              Cambiar estado
            </button>
            <button
              type="button"
              className="btn btn-ghost text-danger"
              onClick={() => open("delete", modalItem)}
            >
              Eliminar del plan
            </button>
          </div>
        ) : null}
        {modal?.mode === "trash" ? (
          <div className="plan-trash">
            <p>
              Restaurar una parte o capítulo recupera los módulos eliminados en el mismo lote. El
              manuscrito no se modifica.
            </p>
            {trash.items.length ? (
              <ul>
                {trash.items.map((item) => (
                  <li key={item.id}>
                    <span>
                      {kindLabel(item.kind)} · {item.title}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label={`Restaurar «${item.title}»`}
                      disabled={busy}
                      onClick={() => run({ operation: "restore", id: item.id })}
                    >
                      Restaurar
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>La papelera está vacía.</p>
            )}
            <nav aria-label="Páginas de la papelera">
              {trash.page > 1 ? (
                <Link
                  className="btn btn-ghost btn-sm"
                  href={`/planning?book=${data.book.id}&panel=trash&trashPage=${trash.page - 1}`}
                >
                  Anterior
                </Link>
              ) : null}
              <span>
                Página {trash.page} de {trash.pages}
              </span>
              {trash.page < trash.pages ? (
                <Link
                  className="btn btn-ghost btn-sm"
                  href={`/planning?book=${data.book.id}&panel=trash&trashPage=${trash.page + 1}`}
                >
                  Siguiente
                </Link>
              ) : null}
            </nav>
          </div>
        ) : null}
        {modal?.mode === "clear" ? (
          <ClearPlanForm count={data.items.length} busy={busy} submit={(fields) => run(fields)} />
        ) : null}
        {modal?.mode === "edit" ? (
          <div ref={editorRef} className="plan-editor-detail" hidden={discardPending}>
            <EditCard
              key={`${modal.mode}-${modal.id ?? modal.kind}-${modal.parentId ?? ""}-${modal.version}`}
              data={data}
              modal={modal}
              busy={busy}
              submit={(fields) => run(fields)}
              onDirty={() => {
                dirtyRef.current = true;
              }}
            />
            {modal.id ? (
              <div className="plan-detail-navigation">
                <h3>Módulos de esta tarjeta</h3>
                {children(modal.id).length ? (
                  <ul>
                    {children(modal.id).map((child) => (
                      <li key={child.id}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => navigateCard(child)}
                        >
                          {kindLabel(child.kind)} · {child.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No tiene módulos todavía.</p>
                )}
                {data.items.find((n) => n.id === modal.id)?.kind === "CHAPTER" ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => navigateCard(undefined, "SCENE", modal.id)}
                  >
                    + Añadir escena
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    navigateCard(
                      data.items.find((n) => n.id === modal.id),
                      undefined,
                      undefined,
                      "move",
                    )
                  }
                >
                  Mover esta tarjeta
                </button>
                {(() => {
                  const item = data.items.find((n) => n.id === modal.id);
                  const section = data.sections.find((s) => s.id === item?.sectionId);
                  return section ? (
                    <div className="plan-card-links">
                      <Link href={`/books/${data.book.id}/sections/${section.id}`}>
                        Abrir editor
                      </Link>
                      {item?.kind === "CHAPTER" ? (
                        <Link
                          href={`/planning?book=${data.book.id}&view=guides&section=${section.id}`}
                        >
                          Guía para IA →
                        </Link>
                      ) : null}
                    </div>
                  ) : null;
                })()}
              </div>
            ) : null}
            {modal.id ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm text-danger"
                onClick={() => {
                  if (dirtyRef.current) {
                    setMessage({
                      status: "error",
                      message: "Guarda o descarta tus cambios antes de eliminar la tarjeta.",
                    });
                    return;
                  }
                  editingRef.current = false;
                  setModal({ ...modal, mode: "delete" });
                }}
              >
                Eliminar del plan
              </button>
            ) : null}
          </div>
        ) : null}
        {discardPending && modal?.mode === "edit" ? (
          <div className="space-y-4">
            <p>Hay cambios sin guardar en esta tarjeta.</p>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => {
                setDiscardPending(false);
                requestAnimationFrame(() => editorRef.current?.querySelector("input")?.focus());
              }}
            >
              Seguir editando
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                dirtyRef.current = false;
                editingRef.current = false;
                setDiscardPending(false);
                setModal(null);
              }}
            >
              Descartar cambios y cerrar
            </button>
          </div>
        ) : null}
        {modal?.mode === "inspect" && modalItem ? (
          <div className="plan-readonly-detail">
            <h3>{modalItem.title}</h3>
            <p>{PLAN_STATUS_LABELS[modalItem.status]}</p>
            <dl>
              {[
                ["Resumen", modalItem.summary],
                ["Objetivo narrativo", modalItem.goal],
                ["Conflicto", modalItem.conflict],
                ["Cierre", modalItem.outcome],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || "Sin completar"}</dd>
                </div>
              ))}
            </dl>
            <ul>
              {children(modalItem.id).map((child) => (
                <li key={child.id}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => navigateCard(child)}
                  >
                    {child.title}
                  </button>
                </li>
              ))}
            </ul>
            {modalItem.kind === "CHAPTER" ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => open("guide", modalItem)}
              >
                Preparar guía para IA
              </button>
            ) : null}
          </div>
        ) : null}
        {modal?.mode === "guide" && modalItem?.kind === "CHAPTER" ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-soft">
              La guía usa el título, el orden y los datos que ya guardaste en el esqueleto. No
              modifica el manuscrito.{" "}
              {data.book.masterBrief
                ? "Incluye la ficha maestra aprobada."
                : "La ficha maestra no está vigente y aprobada; se señalarán los datos que faltan."}
            </p>
            {chapterPromptError ? (
              <p className="alert alert-error" role="status">
                {chapterPromptError}
              </p>
            ) : null}
            {!chapterPromptError ? (
              <label className="field-label">
                Instrucciones listas para copiar
                <textarea
                  ref={guideRef}
                  className="field-input min-h-72 font-mono text-sm"
                  rows={18}
                  readOnly
                  value={chapterPrompt}
                />
              </label>
            ) : null}
            {!chapterPromptError ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(chapterPrompt);
                    setMessage({ status: "success", message: "Guía del capítulo copiada." });
                  } catch {
                    guideRef.current?.focus();
                    guideRef.current?.select();
                    setMessage({
                      status: "error",
                      message:
                        "Selecciona y copia la guía; el navegador no permitió acceder al portapapeles.",
                    });
                  }
                }}
              >
                Copiar guía
              </button>
            ) : null}
          </div>
        ) : null}
        {modal?.mode === "template" ? (
          <TemplateForm busy={busy} submit={(fields) => run(fields)} />
        ) : null}
        {modal?.mode === "move" || modal?.mode === "status" ? (
          <MoveCard
            workflow={(view === "flow" && !modal.structural) || modal.mode === "status"}
            key={modal.id}
            data={data}
            modal={modal}
            busy={busy}
            submit={(fields) => run(fields)}
          />
        ) : null}
        {modal?.mode === "delete" ? (
          <div className="space-y-4">
            <p>
              Se enviarán a la papelera {deleting.length}{" "}
              {deleting.length === 1 ? "tarjeta" : "tarjetas"}
              {deleting.length > 1
                ? `: esta tarjeta y ${deleting.length - 1} módulos descendientes`
                : ""}
              .
            </p>
            <p>
              Los textos y la estructura del manuscrito se conservarán. Puedes recuperar las
              tarjetas desde Gestionar plan → Papelera.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !deleting.length}
              onClick={() => run({ operation: "delete", id: modal.id!, deleteChildren: "yes" })}
            >
              {busy ? "Eliminando…" : "Sí, eliminar del plan"}
            </button>
          </div>
        ) : null}
        {modal?.mode === "apply" ? (
          <>
            <p className="text-sm text-ink-soft">
              Se crearán las partes y capítulos faltantes y se aplicarán sus dependencias y orden.
              Se conservarán los textos y títulos de las secciones ya vinculadas. Las escenas siguen
              en el plan.
            </p>
            <p className="alert" role="status">
              {
                data.items.filter((n) => (n.kind === "ACT" || n.kind === "CHAPTER") && !n.sectionId)
                  .length
              }{" "}
              secciones nuevas previstas. Los cambios pueden dejar desactualizada la ficha maestra
              para IA; tendrás que revisarla.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run({ operation: "apply" })}
            >
              {busy ? "Aplicando…" : "Confirmar y aplicar estructura"}
            </button>
          </>
        ) : null}
        {modal?.mode === "import" ? (
          <>
            <p className="text-sm text-ink-soft">
              Las partes, capítulos, prólogos y epílogos del libro aparecerán como tarjetas
              vinculadas. No se cambia el texto ni se duplican vínculos existentes. Las tarjetas con
              títulos ambiguos requieren revisión manual.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run({ operation: "import" })}
            >
              Vincular secciones existentes
            </button>
          </>
        ) : null}
        {modal?.mode === "outline" ? (
          <>
            <textarea
              className="field-input max-h-[45dvh]"
              rows={12}
              ref={outlineRef}
              aria-label="Estructura lista para copiar"
              value={`ESTRUCTURA LITERARIA · ${data.book.title}\n\n${outline || "Sin tarjetas todavía."}`}
              readOnly
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(outlineRef.current!.value);
                  setMessage({ status: "success", message: "Estructura copiada." });
                } catch {
                  outlineRef.current?.focus();
                  outlineRef.current?.select();
                  setMessage({
                    status: "error",
                    message:
                      "Selecciona y copia manualmente el texto; el navegador no permitió acceder al portapapeles.",
                  });
                }
              }}
            >
              Copiar al portapapeles
            </button>
          </>
        ) : null}
        <FormMessage state={message} />
      </Dialog>
    </section>
  );
}
