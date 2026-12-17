import { useState, useRef } from "react";
import { Dialog } from "@/components/forms/dialog";
import { flattenSectionTree, type SectionNode } from "@/lib/books/section-tree";
import { sectionGroup } from "@/lib/books/studio";
import { renameSectionAction } from "@/lib/books/actions";
import { useRouter } from "next/navigation";

export function StructurePanel({
  nodes,
  initial,
  error,
  close,
  move,
  busy,
}: {
  nodes: SectionNode[];
  error?: string | undefined;
  initial: SectionNode | null;
  close: () => void;
  move: (node: SectionNode, position: number, parentId: string | null, extra: string[]) => void;
  busy: boolean;
}) {
  const router = useRouter();
  const flat = flattenSectionTree(nodes);
  const parts = nodes.filter((n) => n.type === "PART");
  const chapters = flat.filter((n) => n.type === "CHAPTER");
  const [ids, select] = useState(initial?.type === "CHAPTER" ? [initial.id] : []);
  const [dest, setDest] = useState(initial?.type === "PART" ? initial.id : "");
  const [after, setAfter] = useState("end");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [saved, setSaved] = useState(initial?.title ?? "");
  const dirty = title !== saved;
  const anchor = useRef("");
  const [feedback, setFeedback] = useState("");
  const chosen = chapters.filter((n) => ids.includes(n.id));
  const siblings = (parts.find((n) => n.id === dest)?.children ?? nodes).filter(
    (n) => !ids.includes(n.id),
  );
  const body = siblings.filter((n) => sectionGroup(n.type) === "Cuerpo de la obra");
  const start = body.length
    ? siblings.indexOf(body[0]!)
    : siblings.filter((n) => sectionGroup(n.type) === "Preliminares").length;
  const position =
    after === "end"
      ? start + body.length
      : after === "start"
        ? start
        : siblings.findIndex((n) => n.id === after) + 1;
  const warnings = flat.flatMap((n) => {
    const issues = [];
    if (n.type === "PART" && !n.children.length) issues.push("Parte vacía");
    if (n.type === "CHAPTER" && n.parentId && !parts.some((p) => p.id === n.parentId))
      issues.push("Revisar ubicación");
    if (n.type === "CHAPTER" && !n.wordCount) issues.push("Sin palabras");
    if (
      flat.some(
        (x) =>
          x.id !== n.id &&
          x.type === n.type &&
          x.title.trim().toLowerCase() === n.title.trim().toLowerCase(),
      )
    )
      issues.push("Título repetido");
    return issues.map((issue) => issue + " · " + n.title);
  });
  return (
    <Dialog
      abierto
      fullscreen
      titulo={initial?.type === "PART" ? "Editar parte" : "Organizar manuscrito"}
      onCerrar={() => {
        if (!dirty || window.confirm("¿Descartar los cambios del título?")) close();
      }}
    >
      <div className="mx-auto max-w-5xl space-y-3">
        {initial && (
          <form
            className="space-y-2"
            action={async (data) => {
              const r = await renameSectionAction({ status: "idle" }, data);
              setFeedback(r.message ?? "");
              if (r.status === "success") {
                setSaved(String(data.get("title")));
                router.refresh();
              }
            }}
          >
            <input type="hidden" name="sectionId" value={initial.id} />
            <input type="hidden" name="titleOnly" value="on" />
            <label>
              Título
              <input
                className="field-input"
                name="title"
                required
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {initial.type === "PART" && (
              <div className="panel p-5 text-center font-serif text-xl">
                {title}
                <div className="mt-3 text-xs">{initial.children.length} secciones · Muestra</div>
              </div>
            )}
            <button className="btn btn-secondary btn-sm" disabled={!title.trim() || !dirty}>
              Guardar título
            </button>
            <p role="status">{feedback}</p>
          </form>
        )}
        {warnings.length > 0 && (
          <details>
            <summary>Revisar estructura ({warnings.length})</summary>
            {warnings.map((w, i) => (
              <p key={i} className="text-sm">
                {w}
              </p>
            ))}
          </details>
        )}
        <strong>
          {chosen.length} de {chapters.length} capítulos seleccionados
        </strong>
        <div className="overflow-y-auto rounded border p-2" style={{ maxHeight: "48dvh" }}>
          {flat.map((n) =>
            n.type === "PART" ? (
              <div
                key={n.id}
                className="sticky top-0 px-3 py-2 font-bold"
                style={{ background: "var(--surface-raised)" }}
              >
                {n.title}
              </div>
            ) : n.type === "CHAPTER" ? (
              <label key={n.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  checked={ids.includes(n.id)}
                  onChange={(e) => {
                    const a = chapters.findIndex((c) => c.id === anchor.current),
                      b = chapters.indexOf(n);
                    const range =
                      (e.nativeEvent as MouseEvent).shiftKey && a >= 0
                        ? chapters.slice(Math.min(a, b), Math.max(a, b) + 1).map((c) => c.id)
                        : [n.id];
                    anchor.current = n.id;
                    select(
                      e.target.checked
                        ? [...new Set([...ids, ...range])]
                        : ids.filter((id) => !range.includes(id)),
                    );
                    setAfter("end");
                  }}
                />
                {n.title}
                {!n.parentId && <small> · Libre</small>}
              </label>
            ) : null,
          )}
        </div>
        <label className="block">
          Mover a
          <select
            className="field-input"
            value={dest}
            onChange={(e) => {
              setDest(e.target.value);
              setAfter("end");
            }}
          >
            <option value="">Sin parte asignada</option>
            {parts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          Posición
          <select className="field-input" value={after} onChange={(e) => setAfter(e.target.value)}>
            <option value="start">Al inicio</option>
            {body.map((n) => (
              <option key={n.id} value={n.id}>
                Después de {n.title}
              </option>
            ))}
            <option value="end">Al final</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="alert alert-error">
            {error}
          </p>
        )}
        {dirty && <p role="status">Guarda el título antes de mover los capítulos.</p>}
        {!!chosen.length && (
          <p className="text-sm">
            {parts.find((n) => n.id === dest)?.title ?? "Sin parte"} ·{" "}
            {position > start ? "Después de " + siblings[position - 1]?.title : "Al inicio"}
          </p>
        )}
        <button
          className="btn btn-primary"
          disabled={
            busy ||
            dirty ||
            !chosen.length ||
            chosen.length !== ids.length ||
            (!!dest && !parts.some((n) => n.id === dest)) ||
            (after !== "start" && after !== "end" && !body.some((n) => n.id === after))
          }
          onClick={() =>
            move(
              chosen[0]!,
              position,
              dest || null,
              chosen.slice(1).map((n) => n.id),
            )
          }
        >
          Mover selección
        </button>
      </div>
    </Dialog>
  );
}
