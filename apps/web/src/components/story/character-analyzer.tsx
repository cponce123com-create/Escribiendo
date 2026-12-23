"use client";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import {
  getCharacterSuggestions,
  reviewCharacterSuggestion,
  reviewCharacterSuggestions,
} from "@/lib/story/character-intelligence-actions";
import { analyzeBookCharacters } from "@/lib/story/character-analysis-actions";
import { readNameVerification } from "@/lib/story/personal-name";
import { plural } from "@/lib/ui/format";
import { initialActionState } from "@/lib/action-state";
import type { CharacterView } from "@/lib/story/queries";
type Snapshot = Extract<Awaited<ReturnType<typeof getCharacterSuggestions>>, { ok: true }>;
type Suggestion = Snapshot["suggestions"][number];
const ROLE_HINTS = {
  PROTAGONIST: "Parece protagonista",
  MAIN: "Parece principal",
  INCIDENTAL: "Aparece de paso",
  SECONDARY: "Parece secundario",
  OTHER: "Aparece poco",
} as const;

const key = (value: string) => value.normalize("NFC").toLocaleLowerCase("es").trim();

/** Ficha que ya nombra a esta persona: «Lucía» cuando se propone «Lucía Arnao». */
function matchingCharacter(item: Suggestion, characters: CharacterView[]) {
  const forms = new Set(
    [item.suggestedName, ...(readNameVerification(item.nameVerification)?.variants ?? [])].map(key),
  );
  const matches = characters.filter((character) =>
    [character.name, ...character.aliases].some((name) => forms.has(key(name))),
  );
  return matches.length === 1 ? matches[0]! : null;
}

function SuggestionCard({
  item,
  bookId,
  characters,
  selected,
  onSelect,
}: {
  item: Suggestion;
  bookId: string;
  characters: CharacterView[];
  selected: boolean;
  onSelect?: (id: string, checked: boolean) => void;
}) {
  const verification = readNameVerification(item.nameVerification);
  const [state, action, pending] = useActionState(reviewCharacterSuggestion, initialActionState);
  useEffect(() => {
    if (state.status === "success") window.dispatchEvent(new Event("story-suggestions-refresh"));
  }, [state]);
  const match = matchingCharacter(item, characters);
  const blocked = pending || item.stale || !verification;
  return (
    <article className="rounded-xl border border-line bg-white/70 p-4">
      <div className="flex items-start gap-3">
        {onSelect ? (
          <input
            type="checkbox"
            className="mt-1.5 size-5 shrink-0"
            aria-label={`Seleccionar ${item.suggestedName}`}
            checked={selected}
            onChange={(event) => onSelect(item.id, event.target.checked)}
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-lg leading-tight text-ink">{item.suggestedName}</h3>
          <p className="mt-1 text-xs text-ink-muted">
            {plural(item.mentions, "mención", "menciones")}
            {verification ? ` · ${ROLE_HINTS[verification.suggestedRole ?? "OTHER"]}` : ""}
            {verification?.variants?.length
              ? ` · También: ${verification.variants.join(", ")}`
              : ""}
          </p>
        </div>
        {item.stale ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs text-amber-900">
            Pendiente de releer
          </span>
        ) : null}
      </div>
      <blockquote className="mt-3 border-l-2 border-accent/40 pl-3 text-sm text-ink-soft">
        “{item.excerpt}”
      </blockquote>
      {match ? (
        <p className="mt-2 text-xs text-ink-soft">
          Ya tienes la ficha «{match.name}»: parece la misma persona.
        </p>
      ) : null}
      {verification?.possibleSameAs?.length ? (
        <p className="mt-2 text-xs text-amber-800">
          Podría ser la misma persona que {verification.possibleSameAs.join(" o ")}. Si lo es,
          acepta uno y une el otro a su ficha.
        </p>
      ) : null}
      {verification?.ambiguousVariants.length ? (
        <p className="mt-2 text-xs text-amber-800">
          «{verification.ambiguousVariants.join("», «")}» puede referirse a más de un personaje; no
          se ha asignado a ninguno.
        </p>
      ) : null}
      <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="suggestionId" value={item.id} />
        <button
          className={`btn btn-sm ${match ? "btn-secondary" : "btn-primary"}`}
          name="decision"
          value="accept"
          disabled={blocked}
        >
          Aceptar como ficha nueva
        </button>
        <button
          className="btn btn-ghost btn-sm text-danger"
          name="decision"
          value="discard"
          disabled={pending}
        >
          Descartar
        </button>
        {characters.length ? (
          <details className="w-full" open={match ? true : undefined}>
            <summary className="cursor-pointer text-xs font-semibold text-accent">
              Es alguien que ya tengo
            </summary>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="field-label min-w-48">
                Unir a la ficha
                <select
                  key={match?.id ?? ""}
                  className="field-input mt-1"
                  name="characterId"
                  defaultValue={match?.id ?? ""}
                >
                  <option value="" disabled>
                    Elegir personaje
                  </option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className={`btn btn-sm ${match ? "btn-primary" : "btn-secondary"}`}
                name="decision"
                value="merge"
                disabled={blocked}
              >
                Unir
              </button>
            </div>
          </details>
        ) : null}
      </form>
      <details className="mt-3 text-xs text-ink-soft">
        <summary className="cursor-pointer text-ink-muted">Por qué se propone</summary>
        <div className="mt-2 space-y-1">
          {verification ? (
            <>
              <p>
                Nombre: {verification.givenNames || "No determinado"} · Apellido probable:{" "}
                {verification.surnames || "No determinado"}
              </p>
              {verification.reasons.length ? <p>{verification.reasons.join(" · ")}</p> : null}
              {verification.secondaryEvidence?.map((evidence, index) => (
                <p key={`${evidence.sectionId}-${index}`}>
                  <a
                    className="underline"
                    href={`/books/${bookId}/sections/${evidence.sectionId}?find=${encodeURIComponent(evidence.nameUsed)}`}
                  >
                    {evidence.sectionTitle}
                  </a>
                  : «{evidence.excerpt}»
                </p>
              ))}
            </>
          ) : (
            <p>Propuesta de una versión anterior: vuelve a analizar el libro.</p>
          )}
          {item.suggestedAge ? <p>Edad que da el texto: {item.suggestedAge}</p> : null}
          <a
            className="inline-block text-accent underline"
            href={`/books/${bookId}/sections/${item.sectionId}?find=${encodeURIComponent(item.suggestedName)}`}
          >
            Ver en el manuscrito
          </a>
        </div>
      </details>
      {state.message ? (
        <p role="status" className="mt-2 text-sm text-ink-muted">
          {state.message}
        </p>
      ) : null}
    </article>
  );
}
/** Van de más a menos presentes: las primeras bastan para no enterrar el reparto. */
const FIRST_SUGGESTIONS = 12;

export function CharacterAnalyzer({
  bookId,
  characters,
}: {
  bookId: string;
  characters: CharacterView[];
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const launchedTasks = useRef(new Set<string>());
  const refresh = useCallback(async () => {
    const result = await getCharacterSuggestions(bookId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSnapshot(result);
  }, [bookId]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    const handler = () => void refresh();
    window.addEventListener("story-suggestions-refresh", handler);
    return () => window.removeEventListener("story-suggestions-refresh", handler);
  }, [refresh]);
  useEffect(() => {
    if (!snapshot) return;
    const pending = snapshot.pendingTaskIds.filter((id) => !launchedTasks.current.has(id));
    if (!pending.length) return;
    pending.forEach((id) => launchedTasks.current.add(id));
    void (async () => {
      for (let offset = 0; offset < pending.length; offset += 4) {
        await Promise.all(
          pending.slice(offset, offset + 4).map(async (taskId) => {
            try {
              await fetch("/api/story-analysis/process", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ taskId }),
                keepalive: true,
              });
            } catch {
              /* la tarea permanece en cola */
            }
          }),
        );
      }
      await refresh();
    })();
  }, [snapshot, refresh]);
  const reanalyze = async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await analyzeBookCharacters(bookId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await refresh();
      setNotice(result.notice);
    } catch {
      setError("No se pudo iniciar la revisión completa.");
    } finally {
      setLoading(false);
    }
  };
  const current = snapshot?.suggestions.filter((item) => !item.stale) ?? [];
  const outdated = snapshot?.suggestions.filter((item) => item.stale) ?? [];
  const visible = showAll ? current : current.slice(0, FIRST_SUGGESTIONS);
  const selection = current.filter((item) => chosen.has(item.id));
  // Los que ya tienen ficha se resuelven uno a uno: añadirlos en lote los duplicaría.
  const fresh = visible.filter((item) => !matchingCharacter(item, characters));
  const choose = (id: string, checked: boolean) =>
    setChosen((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  const review = async (decision: "accept" | "discard") => {
    setReviewing(true);
    setError("");
    setNotice("");
    try {
      const result = await reviewCharacterSuggestions(
        selection.map((item) => item.id),
        decision,
      );
      if (result.status === "error") setError(result.message ?? "No se pudo completar.");
      else setNotice(result.message ?? "");
      setChosen(new Set());
      await refresh();
    } catch {
      setError("No se pudo completar la revisión.");
    } finally {
      setReviewing(false);
    }
  };
  const taskCounts = snapshot?.tasks ?? {};
  const working = (taskCounts.PENDING ?? 0) + (taskCounts.PROCESSING ?? 0);
  return (
    <section className="panel p-5" aria-labelledby="character-analysis-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="character-analysis-title" className="font-serif text-xl text-ink">
            Sugerencias de personajes
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">
            Lee tu manuscrito y propone a quienes hablan y actúan en él. Nada se añade sin tu
            confirmación, y lo que descartes no vuelve a salir.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={reanalyze} disabled={loading}>
          {loading ? "Leyendo el libro…" : "Volver a analizar el libro"}
        </button>
      </div>
      {working ? (
        <p className="mt-3 text-xs text-ink-muted" role="status">
          Leyendo los últimos cambios del manuscrito…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-3 text-sm text-ink-muted">
          {notice}
        </p>
      ) : null}
      {snapshot ? (
        <div className="mt-4 space-y-3">
          {current.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  setChosen(selection.length ? new Set() : new Set(fresh.map((item) => item.id)))
                }
                disabled={reviewing || (!selection.length && !fresh.length)}
              >
                {selection.length ? "Quitar selección" : "Seleccionar todas"}
              </button>
              {selection.length ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void review("accept")}
                    disabled={reviewing}
                  >
                    {reviewing ? "Guardando…" : `Añadir ${selection.length}`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm text-danger"
                    onClick={() => void review("discard")}
                    disabled={reviewing}
                  >
                    {`Descartar ${selection.length}`}
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          {current.length ? (
            <div className="grid items-start gap-3 lg:grid-cols-2">
              {visible.map((item) => (
                <SuggestionCard
                  key={item.id}
                  item={item}
                  bookId={bookId}
                  characters={characters}
                  selected={chosen.has(item.id)}
                  onSelect={current.length > 1 ? choose : undefined}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-lg bg-surface-subtle p-4 text-sm text-ink-muted">
              No hay sugerencias por revisar. Si has escrito algo nuevo, vuelve a analizar el libro.
            </p>
          )}
          {current.length > visible.length ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAll(true)}>
              {`Ver ${current.length - visible.length} más, con menos presencia`}
            </button>
          ) : null}
          {outdated.length ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm text-ink-muted">
                Propuestas anteriores a los últimos cambios ({outdated.length})
              </summary>
              <p className="my-2 text-xs text-ink-muted">
                Al volver a analizar el libro se confirman o desaparecen.
              </p>
              {outdated.map((item) => (
                <SuggestionCard
                  key={item.id}
                  item={item}
                  bookId={bookId}
                  characters={characters}
                  selected={false}
                />
              ))}
            </details>
          ) : null}
        </div>
      ) : loading ? (
        <p className="mt-4 text-sm text-ink-muted">Cargando sugerencias…</p>
      ) : null}
    </section>
  );
}
