"use client";

import { useState } from "react";
import type { ActionState } from "@/lib/action-state";

/** Conserva la versión original del formulario hasta que su propio guardado se confirme. */
export function StoryVersionInput({
  id,
  version,
  state,
}: {
  id: string;
  version: number;
  state: ActionState;
}) {
  const [snapshot, setSnapshot] = useState({ base: version, applied: 0 });
  const confirmed =
    state.status === "success" && state.entityVersion?.id === id
      ? state.entityVersion.version
      : null;
  if (confirmed !== null && confirmed !== snapshot.applied) {
    setSnapshot({ base: Math.max(snapshot.base, confirmed), applied: confirmed });
  }
  return (
    <input
      type="hidden"
      name="version"
      value={confirmed === null ? snapshot.base : Math.max(snapshot.base, confirmed)}
    />
  );
}
