"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function MobileNavigation({ children }: { children: ReactNode }) {
  const menu = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const close = () => menu.current?.close();
    desktop.addEventListener("change", close);
    window.addEventListener("popstate", close);
    return () => {
      desktop.removeEventListener("change", close);
      window.removeEventListener("popstate", close);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="icon-button mobile-menu-trigger"
        aria-label="Abrir navegación"
        aria-haspopup="dialog"
        onClick={() => menu.current?.showModal()}
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
      </button>
      <dialog
        className="mobile-menu"
        aria-label="Navegación"
        ref={menu}
        onClick={(event) => {
          if (
            event.target === event.currentTarget ||
            (event.target instanceof Element && event.target.closest("a"))
          )
            menu.current?.close();
        }}
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <strong className="font-serif text-xl">Mi estudio</strong>
            <button
              type="button"
              aria-label="Cerrar navegación"
              className="icon-button"
              onClick={() => menu.current?.close()}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
