"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PLAN_STATUS_LABELS, PLAN_STATUS_VALUES, type PlanStatus } from "@/lib/story/labels";
import type { PlanChapterProgress } from "@/lib/story/modular/presentation";
import type { ModularItem } from "@/lib/story/modular/queries";
import { formatNumber, plural } from "@/lib/ui/format";

type Filter = "all" | "open" | "brief" | "loose";

const FILTERS: Record<Filter, string> = {
  all: "Todos",
  open: "Sin terminar",
  brief: "Con ficha incompleta",
  loose: "Sin vincular",
};

/**
 * Avance del libro, una fila por capítulo.
 *
 * Reúne lo que estaba repartido entre el tablero y el manuscrito: cuánto hay
 * escrito, qué falta en la ficha y en qué estado está. El estado se cambia aquí
 * mismo, de uno en uno o en grupo.
 */
export function PlanningProgressTable({
  bookId,
  chapters,
  progress,
  visible,
  busy,
  canManage,
  edit,
  setStatus,
}: {
  bookId: string;
  chapters: readonly ModularItem[];
  progress: readonly PlanChapterProgress[];
  visible: (item: ModularItem) => boolean;
  busy: boolean;
  canManage: boolean;
  edit: (item: ModularItem) => void;
  setStatus: (ids: readonly string[], status: PlanStatus) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<PlanStatus>("DONE");
  const byId = useMemo(() => new Map(progress.map((row) => [row.id, row])), [progress]);

  const matches = (item: ModularItem, by: Filter): boolean => {
    const row = byId.get(item.id);
    if (by === "open") return item.status !== "DONE";
    if (by === "brief") return (row?.missing.length ?? 0) > 0;
    if (by === "loose") return row?.written === null;
    return true;
  };
  const rows = chapters
    .map((item, index) => ({ item, number: index + 1, row: byId.get(item.id) }))
    .filter(({ item }) => visible(item) && matches(item, filter));
  // Una fila que el filtro oculta no puede cambiar sin que se vea.
  const chosen = rows.filter(({ item }) => selected.has(item.id)).map(({ item }) => item.id);
  const allChosen = rows.length > 0 && chosen.length === rows.length;

  function toggle(id: string) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }

  return (
    <div className="plan-advance">
      <div className="plan-advance-tools">
        <label>
          Mostrar
          <select
            className="field-input"
            value={filter}
            onChange={(event) => setFilter(event.target.value as Filter)}
          >
            {(Object.keys(FILTERS) as Filter[]).map((id) => (
              <option key={id} value={id}>
                {FILTERS[id]} · {chapters.filter((item) => matches(item, id)).length}
              </option>
            ))}
          </select>
        </label>
        {canManage && chosen.length > 0 ? (
          <div className="plan-advance-bulk" role="group" aria-label="Cambiar varios capítulos">
            <span>{plural(chosen.length, "capítulo", "capítulos")} →</span>
            <select
              className="field-input"
              aria-label="Nuevo estado de los capítulos marcados"
              value={target}
              onChange={(event) => setTarget(event.target.value as PlanStatus)}
            >
              {PLAN_STATUS_VALUES.map((status) => (
                <option key={status} value={status}>
                  {PLAN_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => {
                setStatus(chosen, target);
                setSelected(new Set());
              }}
            >
              Aplicar
            </button>
          </div>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="plan-help">Ningún capítulo coincide con lo que buscas.</p>
      ) : (
        <div className="plan-advance-scroll">
          <table>
            <thead>
              <tr>
                {canManage ? (
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="Marcar todos los capítulos visibles"
                      checked={allChosen}
                      onChange={() =>
                        setSelected(new Set(allChosen ? [] : rows.map(({ item }) => item.id)))
                      }
                    />
                  </th>
                ) : null}
                <th scope="col">Capítulo</th>
                <th scope="col">Estado</th>
                <th scope="col">Palabras</th>
                <th scope="col">Ficha</th>
                <th scope="col">
                  <span className="sr-only">Abrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, number, row }) => (
                <tr key={item.id} data-plan-id={item.id}>
                  {canManage ? (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Marcar «${item.title}»`}
                        checked={selected.has(item.id)}
                        onChange={() => toggle(item.id)}
                      />
                    </td>
                  ) : null}
                  <th scope="row">
                    <button type="button" onClick={() => edit(item)}>
                      <span>{number}.</span> {item.title}
                    </button>
                  </th>
                  <td>
                    {canManage ? (
                      <select
                        className={`plan-state plan-state-${item.status.toLowerCase()}`}
                        aria-label={`Estado de «${item.title}»`}
                        disabled={busy}
                        value={item.status}
                        onChange={(event) => setStatus([item.id], event.target.value as PlanStatus)}
                      >
                        {PLAN_STATUS_VALUES.map((status) => (
                          <option key={status} value={status}>
                            {PLAN_STATUS_LABELS[status]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      PLAN_STATUS_LABELS[item.status]
                    )}
                  </td>
                  <td>
                    {row?.written === null || row === undefined ? (
                      <span className="plan-advance-muted">Sin vincular</span>
                    ) : (
                      <>
                        {formatNumber(row.written)}
                        {row.target ? (
                          <>
                            <span className="plan-advance-muted">
                              {" "}
                              / {formatNumber(row.target)}
                            </span>
                            <progress
                              max={row.target}
                              value={Math.min(row.written, row.target)}
                              aria-label={`Extensión de «${item.title}»`}
                            />
                          </>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td>
                    {row?.missing.length ? (
                      <span className="plan-advance-muted">Falta {row.missing.join(", ")}</span>
                    ) : (
                      "Completa"
                    )}
                  </td>
                  <td>
                    {item.sectionId ? (
                      <Link href={`/books/${bookId}/sections/${item.sectionId}`}>Abrir</Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
