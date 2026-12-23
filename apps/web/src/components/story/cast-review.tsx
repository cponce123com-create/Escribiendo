"use client";

import { useState } from "react";
import {
  addCastRelations,
  applyCastRoles,
  mergeCharacters,
  reviewCast,
} from "@/lib/story/cast-actions";
import type { ActionState } from "@/lib/action-state";
import type { CastReading } from "@/lib/story/cast";
import { CHARACTER_ROLE_LABELS } from "@/lib/story/labels";
import { plural } from "@/lib/ui/format";

const relationKey = (item: CastReading["relations"][number]) =>
  `${item.fromId}|${item.toId}|${item.label}`;

/** Repaso del reparto: papeles, fichas repetidas y vínculos leídos en el manuscrito. */
export function CastReview({ bookId }: { bookId: string }) {
  const [cast, setCast] = useState<CastReading | null>(null);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const names = new Map(cast?.members.map((member) => [member.id, member.name]));
  const changes =
    cast?.members.filter(
      (member) => member.suggestedRole && member.suggestedRole !== member.role,
    ) ?? [];
  // Antagonista, mentor o interés romántico son decisiones de autor: contar menciones no las toca.
  const roles = changes.filter((member) =>
    ["PROTAGONIST", "MAIN", "SECONDARY", "INCIDENTAL", "OTHER"].includes(member.role),
  );
  const chosenRoles = roles.filter((member) => !skipped.has(`r:${member.id}`));
  const relations = cast?.relations ?? [];
  const chosenRelations = relations.filter((item) => !skipped.has(`v:${relationKey(item)}`));

  const load = async () => {
    const result = await reviewCast(bookId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCast(result.cast);
    // Lo que se dedujo de un «su» ambiguo se enseña, pero lo marca el autor.
    setSkipped(
      new Set(
        result.cast.relations
          .filter((item) => !item.certain)
          .map((item) => `v:${relationKey(item)}`),
      ),
    );
  };
  const run = async (task: () => Promise<ActionState | void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await task();
      if (result?.status === "error") setError(result.message ?? "No se pudo completar.");
      else if (result) {
        setNotice(result.message ?? "");
        await load();
      }
    } catch {
      setError("No se pudo completar. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  };
  const toggle = (key: string, checked: boolean) =>
    setSkipped((previous) => {
      const next = new Set(previous);
      if (checked) next.delete(key);
      else next.add(key);
      return next;
    });
  const clean = cast && !roles.length && !cast.duplicates.length && !relations.length;

  return (
    <section className="panel p-5" aria-labelledby="cast-review-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="cast-review-title" className="font-serif text-xl text-ink">
            Repasar el reparto
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">
            Propone quién es protagonista, principal, secundario o incidental según su presencia,
            detecta fichas repetidas y encuentra parentescos escritos en el texto.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void run(load)}
          disabled={busy}
        >
          {busy ? "Leyendo…" : cast ? "Volver a repasar" : "Repasar"}
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-3 text-sm text-ink-soft">
          {notice}
        </p>
      ) : null}
      {clean ? <p className="mt-4 text-sm text-ink-muted">El reparto está al día.</p> : null}
      {cast?.firstPerson ? (
        <p className="mt-4 text-sm text-amber-800">
          El libro parece narrado en primera persona. Quien narra se nombra poco: revisa su papel a
          mano.
        </p>
      ) : null}

      {cast?.duplicates.length ? (
        <div className="mt-6">
          <h3 className="font-serif text-lg text-ink">¿Son la misma persona?</h3>
          <ul className="mt-2 divide-y divide-line">
            {cast.duplicates.map((pair) => (
              <li
                key={`${pair.keepId}-${pair.joinId}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">
                    {names.get(pair.joinId)} → {names.get(pair.keepId)}
                  </p>
                  <p className="text-xs text-ink-muted">{pair.reason}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  aria-label={`Unir ${names.get(pair.joinId)} con ${names.get(pair.keepId)}`}
                  onClick={() => void run(() => mergeCharacters(pair.keepId, pair.joinId))}
                >
                  Unir fichas
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {roles.length ? (
        <div className="mt-6">
          <h3 className="font-serif text-lg text-ink">Papeles propuestos</h3>
          <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
            {roles.map((member) => (
              <li key={member.id} className="border-b border-line">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={!skipped.has(`r:${member.id}`)}
                    onChange={(event) => toggle(`r:${member.id}`, event.target.checked)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{member.name}</span>
                    <span className="block text-xs text-ink-muted">
                      {plural(member.mentions, "mención", "menciones")} en{" "}
                      {member.sectionIds.length} de {cast!.sections} capítulos
                    </span>
                  </span>
                  <span className="text-right text-xs">
                    {member.role !== "OTHER" ? (
                      <span className="block text-ink-muted line-through">
                        {CHARACTER_ROLE_LABELS[member.role]}
                      </span>
                    ) : null}
                    <span className="block font-semibold text-accent">
                      {CHARACTER_ROLE_LABELS[member.suggestedRole!]}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-sm mt-3"
            disabled={busy || !chosenRoles.length}
            onClick={() =>
              void run(() =>
                applyCastRoles(
                  bookId,
                  chosenRoles.map((member) => ({ id: member.id, role: member.suggestedRole! })),
                ),
              )
            }
          >
            {`Aplicar ${plural(chosenRoles.length, "papel", "papeles")}`}
          </button>
        </div>
      ) : null}

      {relations.length ? (
        <div className="mt-6">
          <h3 className="font-serif text-lg text-ink">Vínculos leídos en el texto</h3>
          <ul className="mt-2 divide-y divide-line">
            {relations.map((item) => {
              const key = `v:${relationKey(item)}`;
              return (
                <li key={key}>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0"
                      checked={!skipped.has(key)}
                      onChange={(event) => toggle(key, event.target.checked)}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm text-ink">
                        <strong>{names.get(item.fromId)}</strong> es {item.label} de{" "}
                        <strong>{names.get(item.toId)}</strong>
                        {item.certain ? "" : " · dudoso, compruébalo"}
                      </span>
                      <span className="mt-1 block text-xs text-ink-muted">
                        {item.sectionTitle}: «{item.excerpt}»
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-sm mt-3"
            disabled={busy || !chosenRelations.length}
            onClick={() =>
              void run(() =>
                addCastRelations(
                  bookId,
                  chosenRelations.map(({ fromId, toId, kind, label }) => ({
                    fromId,
                    toId,
                    kind,
                    label,
                  })),
                ),
              )
            }
          >
            {`Añadir ${plural(chosenRelations.length, "vínculo", "vínculos")}`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
