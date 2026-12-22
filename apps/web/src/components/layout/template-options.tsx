"use client";

export interface TemplateOption {
  slug: string;
  name: string;
  description: string;
  /** Dato corto a la derecha del nombre, como «Recomendada». */
  tag?: string;
}

/**
 * Lista compacta de plantillas.
 *
 * Una fila por plantilla: caben todas a la vista junto a la hoja de muestra.
 * Las tarjetas con miniatura ocupaban varias pantallas y solo la elegida se
 * componía; las demás enseñaban un dibujo de relleno.
 */
export function TemplateOptions({
  legend,
  name,
  options,
  value,
  onChange,
  disabled = false,
}: {
  legend: string;
  name: string;
  options: readonly TemplateOption[];
  value: string;
  onChange: (slug: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="sr-only">{legend}</legend>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {options.map((option) => {
          const checked = option.slug === value;
          return (
            <label
              key={option.slug}
              title={option.description}
              className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-1.5 focus-within:ring-2 focus-within:ring-accent ${
                checked ? "border-accent bg-accent/10" : "border-line hover:border-accent"
              }`}
            >
              <input
                type="radio"
                name={name}
                className="shrink-0 accent-accent"
                value={option.slug}
                checked={checked}
                onChange={() => onChange(option.slug)}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <strong className="truncate text-sm">{option.name}</strong>
                  {option.tag ? (
                    <small className="shrink-0 text-xs text-accent">{option.tag}</small>
                  ) : null}
                </span>
                <span className="block truncate text-xs text-ink-muted">{option.description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
