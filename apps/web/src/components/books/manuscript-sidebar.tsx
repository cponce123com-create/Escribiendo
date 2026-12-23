"use client";

import { sectionNavigationHref, manuscriptLabel } from "@/lib/editorial/navigation";
import { useStudioMode } from "@/components/app/studio-mode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { undoStructureAction, deleteSectionAction, moveSectionAction } from "@/lib/books/actions";
import type { ActionState } from "@/lib/action-state";
import { initialActionState } from "@/lib/action-state";
import { flattenSectionTree, type SectionNode } from "@/lib/books/section-tree";
import { StructurePanel } from "./structure-panel";
import styles from "./structure.module.css";
import {
  preliminaryKeys,
  preliminaryRank,
  partKeys,
  partLabels,
  partTypes,
} from "@/lib/editorial/simple-parts";
import { sectionGroup, groupSections } from "@/lib/books/studio";
import { Dialog } from "@/components/forms/dialog";
import { NextChapterButton } from "./next-chapter-button";
import { NewSectionForm } from "./new-section-form";
import { StudioIcon } from "./studio-icon";

function SectionMark({ kind }: { kind: string }) {
  const icon =
    kind === "TITLE_PAGE" || kind === "HALF_TITLE"
      ? "book"
      : kind === "TABLE_OF_CONTENTS"
        ? "list"
        : kind === "PART"
          ? "grid"
          : kind === "DEDICATION"
            ? "heart"
            : kind === "COPYRIGHT"
              ? "copyright"
              : kind === "EPIGRAPH"
                ? "quote"
                : "note";
  return (
    <span className="section-mark" aria-hidden="true">
      <StudioIcon name={icon} />
    </span>
  );
}
interface ManuscriptSidebarProps {
  bookId: string;
  nodes: SectionNode[];
  activeSectionId: string;
  canMove: boolean;
  canDelete: boolean;
  canCreate: boolean;
  collapsed: boolean;
  onToggle: () => void;
}

/** Índice compacto; los movimientos conservan los índices reales entre hermanos. */
export function ManuscriptSidebar({
  bookId,
  nodes,
  activeSectionId,
  canMove,
  canDelete,
  canCreate,
  collapsed,
  onToggle,
}: ManuscriptSidebarProps) {
  const router = useRouter();
  const reviewLabel = useStudioMode().advanced ? "Laboratorio editorial" : "Revisar mi libro";
  const [pending, startTransition] = useTransition();
  const [deletePending, startDelete] = useTransition();
  const [message, setMessage] = useState<ActionState>(initialActionState);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [panel, openPanel] = useState<SectionNode | null | undefined>();
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLocaleLowerCase("es");
  const [folded, fold] = useState<string[]>([]);
  const [slot, mark] = useState("");
  useEffect(() => {
    if (!draggedId) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        mark("");
        setDraggedId(null);
      }
    };
    document.addEventListener("keydown", cancel);
    const timer = setTimeout(() => {
      if (slot.endsWith("inside")) fold((list) => list.filter((id) => !slot.startsWith(id)));
    }, 550);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", cancel);
    };
  }, [slot, draggedId]);
  const foldKey = "studio-fold:" + bookId;
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(foldKey) ?? "[]");
      if (Array.isArray(stored)) {
        const frame = requestAnimationFrame(() =>
          fold(stored.filter((id) => typeof id === "string")),
        );
        return () => cancelAnimationFrame(frame);
      }
    } catch {}
  }, [foldKey]);
  const [adding, setAdding] = useState(false);
  const [deletingNode, setDeletingNode] = useState<SectionNode | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const openMenuRef = useRef<HTMLDivElement | null>(null);
  const treeRef = useRef<HTMLDivElement | null>(null);
  const flat = flattenSectionTree(nodes);
  const missing = preliminaryKeys.filter(
    (k) =>
      (canCreate || k === "legal") &&
      !flat.some((r) => r.type === partTypes[k]) &&
      !(k === "half" && flat.filter((r) => r.type === "TITLE_PAGE").length > 1),
  );
  const front = nodes.filter((n) => sectionGroup(n.type) === "Preliminares");
  function placeholders(before?: string) {
    return missing
      .filter(
        (k) =>
          front.find((n) => preliminaryRank(n.type) > preliminaryRank(partTypes[k]))?.id === before,
      )
      .map((k) => (
        <li key={k}>
          <Link
            data-kind={partTypes[k]}
            className="studio-matter-link block"
            aria-current={activeSectionId === partTypes[k] ? "page" : undefined}
            prefetch={false}
            href={`/books/${bookId}/partes?tipo=${k}`}
          >
            <SectionMark kind={partTypes[k]} />
            <span>{partLabels[k]}</span>
          </Link>
        </li>
      ));
  }
  const chapters = flat.filter((node) => node.type === "CHAPTER");
  /**
   * El índice tiene su propio scroll. Al abrir un capítulo hay que llevarlo a
   * la vista: en un libro largo el árbol se quedaba siempre al principio y
   * había que buscar a mano la sección que se estaba editando.
   */
  useEffect(() => {
    if (collapsed) return;

    const tree = treeRef.current;
    const activeRow = tree?.querySelector<HTMLElement>(".studio-section-row.is-current");

    if (!activeRow) return;

    // Un grupo cerrado por el usuario escondería la fila; se abre antes de
    // medir para que el desplazamiento apunte a la posición definitiva.
    let group = activeRow.closest("details");

    while (group) {
      group.open = true;
      group = group.parentElement?.closest("details") ?? null;
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = window.requestAnimationFrame(() => {
      activeRow.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeSectionId, collapsed]);
  useEffect(() => {
    if (!openMenuId) return;
    const closeOnOutsideTap = (event: PointerEvent): void => {
      if (!openMenuRef.current?.contains(event.target as Node)) setOpenMenuId(null);
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideTap, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideTap, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openMenuId]);
  const move = (
    node: SectionNode,
    position: number,
    parentId = node.parentId,
    extra: string[] = [],
  ): void => {
    if (!canMove || pending || deletePending) return;
    const data = new FormData();
    extra.forEach((id) => data.append("alsoMove", id));
    data.set("remember", "on");
    data.set("sectionId", node.id);
    data.set("parentId", parentId ?? "");
    data.set("position", String(position));
    startTransition(async () => {
      const result = await moveSectionAction(initialActionState, data);
      setMessage(result);
      if (result.status === "success") {
        openPanel(undefined);
        fold((s) => s.filter((x) => x !== parentId));
        router.refresh();
      }
    });
  };
  function history(redo: boolean) {
    if (pending || deletePending) return;
    startTransition(async () => {
      const preview = await undoStructureAction(bookId, redo);
      if (!preview.changeId) {
        setMessage(preview);
        return;
      }
      if (!window.confirm(preview.message + " ¿Continuar?")) return;
      const result = await undoStructureAction(bookId, redo, preview.changeId, activeSectionId);
      setMessage(result);
      if (result.status === "success") {
        fold([]);
        router.refresh();
      }
    });
  }
  const confirmDelete = (formData: FormData): void => {
    if (!deletingNode || deletePending) return;
    if (document.querySelector('.manuscript-editor[data-dirty="true"]')) {
      setMessage({
        status: "error",
        message: "Guarda los cambios del capítulo antes de eliminar.",
      });
      return;
    }
    formData.set("activeSectionId", activeSectionId);
    formData.set("remember", "on");
    formData.set("sectionId", deletingNode.id);
    // El servidor elige la sección de destino bajo el bloqueo del libro.
    formData.set("stayInEditor", "on");
    startDelete(async () => {
      const result = await deleteSectionAction(initialActionState, formData);
      setMessage(result);
      if (result.status !== "success") return;
      setDeletingNode(null);
      router.refresh();
    });
  };
  const renderNodes = (list: SectionNode[], depth: number): ReactNode => (
    <ul className="studio-section-list">
      {list.map((node, groupIndex) => {
        const containsActive = node.children.some((c) => c.id === activeSectionId);
        const hidden = !query && folded.includes(node.id);
        if (
          query &&
          !node.title.toLocaleLowerCase("es").includes(query) &&
          !node.children.some((c) => c.title.toLocaleLowerCase("es").includes(query))
        )
          return null;
        const siblings = depth === 0 ? nodes : list;
        const movable = canMove && node.type !== "TITLE_PAGE" && node.type !== "HALF_TITLE";
        const part = node.type === "PART";
        const chapter = node.type === "CHAPTER";
        const noun = part ? "parte" : chapter ? "capítulo" : "sección";
        const target = slot.startsWith(node.id) ? slot.slice(node.id.length) : "";

        const label = manuscriptLabel(node, flat);
        const chapterIndex = chapters.findIndex((item) => item.id === node.id);
        return (
          <Fragment key={node.id}>
            {depth === 0 && sectionGroup(node.type) === "Preliminares" && placeholders(node.id)}
            <li>
              <div
                data-kind={node.type}
                className={`${styles.row} studio-section-row ${node.id === activeSectionId ? "is-current" : ""}`}
                style={{ paddingLeft: depth * 12 }}
                data-slot={target}
                data-section={node.id}
                data-dragging={draggedId === node.id}
              >
                {movable ? (
                  <button
                    type="button"
                    className="studio-drag"
                    disabled={pending || deletePending}
                    aria-label={`Mover ${label}`}
                    title="Arrastrar para reordenar"
                    style={{ touchAction: "none" }}
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggedId(node.id);
                    }}
                    onPointerMove={(e) => {
                      if (draggedId !== node.id || !e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      const tree = treeRef.current;
                      if (!tree) return;
                      const bounds = tree.getBoundingClientRect();
                      if (e.clientY < bounds.top + 26) tree.scrollTop -= 9;
                      else if (e.clientY > bounds.bottom - 26) tree.scrollTop += 9;
                      const el = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLElement>("[data-section]");
                      const dest = flat.find((x) => x.id === el?.dataset.section);
                      if (
                        !el ||
                        !tree.contains(el) ||
                        !dest ||
                        dest.id === node.id ||
                        sectionGroup(dest.type) !== sectionGroup(node.type) ||
                        (node.parentId !== dest.parentId &&
                          (!chapter ||
                            (dest.parentId &&
                              !nodes.some((x) => x.id === dest.parentId && x.type === "PART"))))
                      ) {
                        mark("");
                        return;
                      }
                      const rect = el.getBoundingClientRect();
                      const r = (e.clientY - rect.top) / rect.height;
                      const inside =
                        chapter && dest.type === "PART" && !dest.parentId && r > 0.2 && r < 0.8;
                      mark(dest.id + (inside ? "inside" : r < 0.5 ? "before" : "after"));
                    }}
                    onLostPointerCapture={() => {
                      mark("");
                      setDraggedId(null);
                    }}
                    onPointerUp={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId) || draggedId !== node.id)
                        return;
                      const dest = flat.find((x) => slot.startsWith(x.id));
                      mark("");
                      setDraggedId(null);
                      if (
                        !dest ||
                        !treeRef.current?.contains(document.elementFromPoint(e.clientX, e.clientY))
                      )
                        return;
                      if (slot.endsWith("inside")) {
                        move(node, dest.children.length, dest.id);
                        return;
                      }
                      const group = dest.parentId
                        ? flat.find((x) => x.id === dest.parentId)?.children
                        : nodes;
                      const at = group
                        ?.filter((x) => x.id !== node.id)
                        .findIndex((x) => x.id === dest.id);
                      if (at !== undefined && at >= 0)
                        move(node, at + Number(slot.endsWith("after")), dest.parentId);
                    }}
                  >
                    ⠿
                  </button>
                ) : null}
                {part && (
                  <button
                    className={styles.fold}
                    aria-label={`Capítulos de ${label}`}
                    aria-expanded={!hidden}
                    disabled={!!query}
                    onClick={() =>
                      (() => {
                        const next = hidden
                          ? folded.filter((x) => x !== node.id)
                          : [...folded, node.id];
                        fold(next);
                        try {
                          localStorage.setItem(foldKey, JSON.stringify(next));
                        } catch {}
                      })()
                    }
                  >
                    {hidden ? "▸" : "▾"} {node.children.filter((c) => c.type === "CHAPTER").length}
                  </button>
                )}
                <Link
                  prefetch={
                    node.type === "COPYRIGHT" || node.type === "TABLE_OF_CONTENTS"
                      ? false
                      : undefined
                  }
                  href={sectionNavigationHref(bookId, node)}
                  aria-current={node.id === activeSectionId ? "page" : undefined}
                  title={label}
                >
                  {chapterIndex >= 0 ? (
                    <span className="studio-chapter-number" aria-hidden="true">
                      {chapterIndex + 1}
                    </span>
                  ) : (
                    <SectionMark kind={node.type} />
                  )}
                  <span>
                    {chapter
                      ? label.replace(
                          new RegExp("^capítulo\\s+" + (chapterIndex + 1) + "\\s*[:.–—-]\\s*", "i"),
                          "",
                        ) || label
                      : label}
                  </span>
                </Link>
                {chapter && !node.parentId && nodes.some((n) => n.type === "PART") && (
                  <small className={styles.free}>Libre</small>
                )}
                {movable || canDelete ? (
                  <div
                    className="studio-section-menu"
                    ref={openMenuId === node.id ? openMenuRef : null}
                  >
                    <button
                      type="button"
                      className="studio-section-menu-trigger"
                      aria-label={`Opciones de ${label}`}
                      title="Opciones de la sección"
                      aria-haspopup="true"
                      aria-expanded={openMenuId === node.id}
                      aria-controls={`studio-section-menu-${node.id}`}
                      onClick={() =>
                        setOpenMenuId((current) => (current === node.id ? null : node.id))
                      }
                    >
                      ⋮
                    </button>
                    {openMenuId === node.id ? (
                      <div
                        id={`studio-section-menu-${node.id}`}
                        role="group"
                        aria-label={`Opciones de ${label}`}
                      >
                        {movable ? (
                          <>
                            <button
                              type="button"
                              disabled={pending || deletePending || groupIndex === 0}
                              onClick={() => {
                                setOpenMenuId(null);
                                move(
                                  node,
                                  siblings.findIndex(
                                    (item) => item.id === list[groupIndex - 1]?.id,
                                  ),
                                );
                              }}
                              aria-label={`Subir ${label}`}
                            >
                              ↑ Subir
                            </button>
                            <button
                              type="button"
                              disabled={pending || deletePending || groupIndex === list.length - 1}
                              onClick={() => {
                                setOpenMenuId(null);
                                move(
                                  node,
                                  siblings.findIndex(
                                    (item) => item.id === list[groupIndex + 1]?.id,
                                  ),
                                );
                              }}
                              aria-label={`Bajar ${label}`}
                            >
                              ↓ Bajar
                            </button>
                          </>
                        ) : null}
                        {movable && (chapter || part) && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setMessage(initialActionState);
                              openPanel(node);
                            }}
                          >
                            {part ? "Editar parte y asignar" : "Mover a…"}
                          </button>
                        )}
                        {movable && chapter && node.parentId && (
                          <button
                            type="button"
                            disabled={pending || deletePending}
                            onClick={() => {
                              setOpenMenuId(null);
                              const parent = nodes.findIndex((n) => n.id === node.parentId);
                              const position =
                                parent < 0 ? nodes.length : parent + Number(groupIndex > 0);
                              if (
                                groupIndex > 0 &&
                                groupIndex < list.length - 1 &&
                                !window.confirm(
                                  "Este capítulo quedará después de los capítulos que siguen en la parte. ¿Continuar?",
                                )
                              )
                                return;
                              move(node, position, null);
                            }}
                          >
                            Desvincular
                          </button>
                        )}
                        <button
                          type="button"
                          className="studio-section-menu-danger"
                          aria-label={
                            canDelete
                              ? `Eliminar ${noun} «${label}»`
                              : `Eliminar «${label}»: solo propietarios o administradores`
                          }
                          disabled={!canDelete || deletePending}
                          onClick={() => {
                            setOpenMenuId(null);
                            setMessage(initialActionState);
                            setDeletingNode(node);
                          }}
                        >
                          <StudioIcon name="trash" />
                          Eliminar {noun}
                        </button>
                        {!canDelete ? (
                          <p className="studio-section-delete-help">
                            Eliminar secciones: solo propietarios o administradores.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {hidden && containsActive && (
                <button
                  type="button"
                  className="block truncate text-xs font-bold w-full text-left py-1"
                  onClick={() => fold(folded.filter((id) => id !== node.id))}
                >
                  ● En edición · {node.children.find((c) => c.id === activeSectionId)?.title}
                </button>
              )}
              {node.children.length && !hidden ? renderNodes(node.children, depth + 1) : null}
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
  return (
    <aside
      id="studio-manuscript-navigation"
      className="manuscript-navigation studio-manuscript-nav"
      aria-label="Navegación del manuscrito"
      data-collapsed={collapsed}
    >
      <header>
        {!collapsed ? <h2>Manuscrito</h2> : null}
        {!collapsed && canCreate ? (
          <button
            type="button"
            className="studio-add-section"
            title="Añadir sección"
            onClick={() => setAdding(true)}
          >
            <StudioIcon name="plus" /> <span className="sr-only">Añadir</span>
          </button>
        ) : null}
        <button
          type="button"
          className="studio-collapse"
          aria-label={
            collapsed ? "Mostrar navegación del manuscrito" : "Ocultar navegación del manuscrito"
          }
          title={collapsed ? "Mostrar capítulos" : "Ocultar capítulos"}
          aria-expanded={!collapsed}
          aria-controls="studio-chapter-tree"
          onClick={onToggle}
        >
          <StudioIcon name="chevrons" />
        </button>
      </header>
      {!collapsed ? (
        <>
          <nav className="studio-sidebar-shortcuts" aria-label="Herramientas del libro">
            <Link
              title="Personajes del libro"
              aria-label="Personajes del libro"
              href={`/characters?book=${bookId}`}
            >
              <StudioIcon name="people" /> Personajes del libro
            </Link>
            <Link
              title={reviewLabel}
              aria-label={reviewLabel}
              href={`/books/${bookId}/laboratorio`}
              prefetch={false}
            >
              <StudioIcon name="search" /> {reviewLabel}
            </Link>
            {canMove && (
              <button
                type="button"
                className={styles.organize}
                onClick={() => {
                  setMessage(initialActionState);
                  openPanel(null);
                }}
              >
                Organizar manuscrito
              </button>
            )}
            {(canMove || canDelete) && (
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  disabled={pending || deletePending}
                  onClick={() => history(false)}
                >
                  ↶ Deshacer
                </button>
                <button
                  type="button"
                  disabled={pending || deletePending}
                  onClick={() => history(true)}
                >
                  ↷ Rehacer
                </button>
              </div>
            )}
            <button
              className="desk-grip"
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const nav = e.currentTarget.closest<HTMLElement>(".studio-manuscript-nav");
                const input = nav?.querySelector<HTMLInputElement>(".index-width input");
                if (nav && input) {
                  const width = Math.min(
                    380,
                    Math.max(
                      220,
                      2 * Math.round((e.clientX - nav.getBoundingClientRect().left) / 2),
                    ),
                  );
                  input.value = String(width);
                  nav
                    .closest<HTMLElement>(".studio-workspace")
                    ?.style.setProperty("--index-width", width + "px");
                }
              }}
              onLostPointerCapture={(e) => {
                const input = e.currentTarget
                  .closest("nav,aside,.studio-sidebar-shortcuts")
                  ?.querySelector<HTMLInputElement>(".index-width input");
                if (input)
                  try {
                    localStorage.setItem("studio-index-width", input.value);
                  } catch {}
              }}
            />
            <label className="index-width text-xs">
              Ancho
              <input
                aria-label="Ancho del manuscrito"
                type="range"
                min="220"
                max="380"
                step="2"
                defaultValue="292"
                onChange={(e) => {
                  const width = e.currentTarget.value;
                  e.currentTarget
                    .closest<HTMLElement>(".studio-workspace")
                    ?.style.setProperty("--index-width", width + "px");
                  try {
                    localStorage.setItem("studio-index-width", width);
                  } catch {}
                }}
                ref={(el) => {
                  if (el)
                    try {
                      const width = Number(localStorage.getItem("studio-index-width"));
                      if (width >= 220 && width <= 380) {
                        el.value = String(width);
                        el.closest<HTMLElement>(".studio-workspace")?.style.setProperty(
                          "--index-width",
                          width + "px",
                        );
                      }
                    } catch {}
                }}
              />
            </label>
            <input
              type="search"
              aria-label="Filtrar secciones"
              className="field-input"
              value={filter}
              placeholder="Filtrar secciones…"
              onChange={(e) => setFilter(e.target.value)}
            />
          </nav>
          <div id="studio-chapter-tree" ref={treeRef} className="studio-chapter-tree">
            {groupSections(nodes).map((group) => (
              <details className="studio-section-group" key={group.label} open>
                <summary>
                  <span className="studio-group-chevron" aria-hidden="true">
                    ⌄
                  </span>
                  <strong>{group.label}</strong>
                  <span className="studio-group-count">
                    {flattenSectionTree(group.nodes).length +
                      (group.label === "Preliminares" ? missing.length : 0)}
                  </span>
                </summary>
                {group.nodes.length ? (
                  renderNodes(group.nodes, 0)
                ) : group.label === "Cuerpo de la obra" ? (
                  <p className="studio-group-empty">Sin secciones</p>
                ) : null}
                {group.label === "Cuerpo de la obra" && canCreate ? (
                  <NextChapterButton bookId={bookId} className="studio-next-chapter" />
                ) : null}
                {group.label === "Preliminares" && (
                  <ul className="studio-section-list">{placeholders()}</ul>
                )}{" "}
                {group.label !== "Cuerpo de la obra" && (
                  <div className="studio-matter-shortcuts">
                    {partKeys
                      .filter(
                        (k) =>
                          !preliminaryKeys.some((key) => key === k) &&
                          sectionGroup(partTypes[k]) === group.label &&
                          !flat.some((n) => n.type === partTypes[k]) &&
                          (canCreate || k === "toc" || k === "legal"),
                      )
                      .map((k) => (
                        <Link
                          key={k}
                          data-kind={partTypes[k]}
                          className="studio-matter-link"
                          aria-current={activeSectionId === partTypes[k] ? "page" : undefined}
                          prefetch={false}
                          href={`/books/${bookId}/partes?tipo=${k}`}
                        >
                          <SectionMark kind={partTypes[k]} />
                          <span>{partLabels[k]}</span>
                        </Link>
                      ))}
                  </div>
                )}
              </details>
            ))}
          </div>
        </>
      ) : null}
      {pending || message.message ? (
        <p
          className={`alert ${message.status === "error" ? "alert-error" : "alert-success"}`}
          role="status"
        >
          {pending ? "Guardando el orden…" : message.message}
        </p>
      ) : null}
      {panel !== undefined && (
        <StructurePanel
          error={message.status === "error" ? message.message : undefined}
          initial={panel}
          nodes={nodes}
          busy={pending || deletePending}
          close={() => openPanel(undefined)}
          move={move}
        />
      )}
      {adding ? (
        <Dialog
          abierto
          titulo="Añadir sección"
          descripcion="Elige el tipo y el nombre de la nueva sección del libro."
          onCerrar={() => setAdding(false)}
        >
          <NewSectionForm
            bookId={bookId}
            parents={nodes.filter((n) => n.type === "PART").map(({ id, title }) => ({ id, title }))}
          />
        </Dialog>
      ) : null}
      {deletingNode ? (
        <Dialog
          abierto
          titulo={`¿Eliminar «${deletingNode.title}»?`}
          descripcion={
            deletingNode.type === "PART"
              ? `Solo la parte irá a la papelera. Sus ${deletingNode.children.length} secciones quedarán libres en el mismo orden.`
              : `Se eliminará esta sección${deletingNode.children.length ? ` y sus ${flattenSectionTree(deletingNode.children).length} subsecciones` : ""}. Podrás recuperarla desde la papelera del libro.`
          }
          onCerrar={() => {
            if (!deletePending) setDeletingNode(null);
          }}
        >
          {message.status === "error" && <p role="alert">{message.message}</p>}
          <form action={confirmDelete} className="flex flex-wrap justify-end gap-2">
            <input type="hidden" name="sectionId" value={deletingNode.id} />
            <input type="hidden" name="stayInEditor" value="on" />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={deletePending}
              onClick={() => setDeletingNode(null)}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-danger btn-sm" disabled={deletePending}>
              {deletePending
                ? "Eliminando…"
                : deletingNode.type === "PART"
                  ? "Eliminar solo la parte"
                  : deletingNode.type === "CHAPTER"
                    ? "Eliminar capítulo"
                    : "Eliminar sección"}
            </button>
          </form>
          {message.status === "error" && message.message ? (
            <p className="alert alert-error" role="alert">
              {message.message}
            </p>
          ) : null}
        </Dialog>
      ) : null}
    </aside>
  );
}
