import Link from "next/link";
import { SubmitButton } from "@/components/forms/submit-button";
import { setAdvancedModeAction } from "@/lib/studio-mode/actions";

/** Interruptor entre lo esencial para escribir y todas las herramientas. */
export function ToolsModeSection({ advanced }: { advanced: boolean }) {
  return (
    <section className="panel p-6" aria-labelledby="tools-mode-title">
      <p className="meta-label">Herramientas</p>
      <h2 id="tools-mode-title" className="mt-1.5 font-serif text-2xl text-ink">
        Modo avanzado: {advanced ? "activado" : "desactivado"}
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {advanced
          ? "Ves todas las herramientas. Al desactivarlo se ocultan las de análisis; tus datos se conservan."
          : "Ves lo necesario para escribir, corregir y publicar. Actívalo para añadir Mundos, Análisis narrativo, estilo, legibilidad, ritmo, escenas e hilos."}{" "}
        Se aplica solo en este navegador.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <form action={setAdvancedModeAction}>
          <input type="hidden" name="advanced" value={advanced ? "0" : "1"} />
          <SubmitButton
            className="btn btn-secondary"
            label={advanced ? "Desactivar modo avanzado" : "Activar modo avanzado"}
            pendingLabel="Cambiando…"
          />
        </form>
        <Link className="text-sm underline" href="/team">
          Trabajar con otras personas
        </Link>
      </div>
    </section>
  );
}
