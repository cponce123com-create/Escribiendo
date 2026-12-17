"use client";

import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from "react";

interface DialogProps {
  /** Si el diálogo está abierto. */
  abierto: boolean;
  fullscreen?: boolean;
  titulo: string;
  /** Explicación breve de lo que se pide. */
  descripcion?: string;
  /** Se llama al cerrar, con el botón o con la tecla Escape. */
  onCerrar: () => void;
  /** Contenido del diálogo. */
  children: ReactNode;
}

/**
 * Diálogo modal sencillo.
 *
 * Sustituye a las ventanas del navegador (`prompt` y `alert`), que bloquean la
 * interfaz, no se pueden validar mientras se escribe y no las anuncia bien un
 * lector de pantalla. Escape cierra y el foco entra en el diálogo.
 */
export function Dialog({
  abierto,
  titulo,
  descripcion,
  onCerrar,
  children,
  fullscreen,
}: DialogProps) {
  const tituloId = useId();
  const descripcionId = useId();
  const contenedor = useRef<HTMLDivElement | null>(null);
  const cerrarDesdeTeclado = useEffectEvent(() => onCerrar());

  useEffect(() => {
    if (!abierto) {
      return;
    }

    const previousFocus = document.activeElement as HTMLElement | null;
    const alPulsar = (evento: KeyboardEvent): void => {
      if (evento.key === "Tab") {
        const focusable = Array.from(
          contenedor.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]',
          ) ?? [],
        );
        const first = focusable[0],
          last = focusable.at(-1);
        if (evento.shiftKey && document.activeElement === first) {
          evento.preventDefault();
          last?.focus();
        } else if (!evento.shiftKey && document.activeElement === last) {
          evento.preventDefault();
          first?.focus();
        }
      }
      if (evento.key === "Escape") {
        cerrarDesdeTeclado();
      }
    };

    document.addEventListener("keydown", alPulsar);
    contenedor.current
      ?.querySelector<HTMLElement>('button, input:not([type="hidden"]), textarea, select, a[href]')
      ?.focus();

    return () => {
      document.removeEventListener("keydown", alPulsar);
      previousFocus?.focus();
    };
  }, [abierto]);

  if (!abierto) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      role="presentation"
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) {
          onCerrar();
        }
      }}
    >
      <div
        ref={contenedor}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-describedby={descripcion ? descripcionId : undefined}
        className={
          fullscreen
            ? "panel w-full h-full overflow-y-auto space-y-4 p-5 shadow-lg"
            : "panel w-full max-w-lg space-y-4 p-6 shadow-lg"
        }
      >
        <button
          type="button"
          className="button button-secondary float-right"
          onClick={onCerrar}
          aria-label="Cerrar diálogo"
        >
          Cerrar
        </button>
        <div className="space-y-1">
          <h2 id={tituloId} className="font-serif text-xl text-ink">
            {titulo}
          </h2>
          {descripcion ? (
            <p id={descripcionId} className="text-sm leading-relaxed text-ink-soft">
              {descripcion}
            </p>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}
