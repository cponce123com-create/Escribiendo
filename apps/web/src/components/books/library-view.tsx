"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { StudioIcon } from "./studio-icon";

const key = "escribiendo-library-view";
const changeEvent = "escribiendo-library-view-change";
let fallback = "list";

function readView() {
  try {
    return localStorage.getItem(key) === "grid" ? "grid" : "list";
  } catch {
    return fallback;
  }
}
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changeEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(changeEvent, notify);
  };
}

export function LibraryView({ children }: { children: ReactNode }) {
  const view = useSyncExternalStore(subscribe, readView, () => "list");
  return (
    <div className="library-results" data-view={view}>
      <div role="group" aria-label="Vista de biblioteca" className="library-switch">
        {(["list", "grid"] as const).map((option) => (
          <button
            type="button"
            key={option}
            aria-pressed={view === option}
            onClick={() => {
              fallback = option;
              try {
                localStorage.setItem(key, option);
              } catch {
                /* La preferencia se conserva durante esta sesión. */
              }
              window.dispatchEvent(new Event(changeEvent));
            }}
          >
            <StudioIcon name={option} className="size-4" />
            {option === "list" ? "Lista" : "Cuadrícula"}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
