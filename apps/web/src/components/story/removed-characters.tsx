"use client";

import { useActionState, useEffect } from "react";
import { initialActionState } from "@/lib/action-state";
import { restoreCharacterAction } from "@/lib/story/character-actions";
import { restoreCharacterSuggestion } from "@/lib/story/character-intelligence-actions";
import type { RemovedCharacter } from "@/lib/story/queries";

/** Lo eliminado no se ve ni se vuelve a proponer; aquí se puede deshacer. */
export function RemovedCharacters({ items }: { items: RemovedCharacter[] }) {
  const [restored, restore, restoring] = useActionState(restoreCharacterAction, initialActionState);
  const [reopened, reopen, reopening] = useActionState(
    restoreCharacterSuggestion,
    initialActionState,
  );
  useEffect(() => {
    if (reopened.status === "success") window.dispatchEvent(new Event("story-suggestions-refresh"));
  }, [reopened]);
  const messages = [restored.message, reopened.message].filter(Boolean);

  if (!items.length && !messages.length) return null;

  return (
    <details className="text-sm text-ink-muted">
      <summary className="cursor-pointer">
        Recuperar un personaje eliminado o descartado ({items.length})
      </summary>
      {messages.map((message) => (
        <p key={message} role="status" className="mt-2">
          {message}
        </p>
      ))}
      <ul className="mt-3 flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <form action={item.kind === "deleted" ? restore : reopen}>
              <input
                type="hidden"
                name={item.kind === "deleted" ? "characterId" : "suggestionId"}
                value={item.id}
              />
              <button
                type="submit"
                className="btn btn-ghost btn-sm"
                disabled={restoring || reopening}
                aria-label={`Recuperar ${item.name}`}
              >
                {item.name} ↺
              </button>
            </form>
          </li>
        ))}
      </ul>
    </details>
  );
}
