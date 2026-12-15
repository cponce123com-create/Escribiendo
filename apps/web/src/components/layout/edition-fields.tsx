const months = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
export const editions = Array.from({ length: 100 }, (_, i) => `${i + 1}.ª edición`);
const year = new Date().getUTCFullYear();
export const years = Array.from({ length: year + 11 - 1800 }, (_, i) => String(year + 10 - i));
export function Options({
  items,
  value,
  onChange,
  label,
}: {
  items: string[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <select
      className="field-input"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Sin indicar</option>
      {value && !items.includes(value) && <option value={value}>{value}</option>}
      {items.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  );
}
export function splitEdition(value: string) {
  const match = value
    .trim()
    .match(
      /^(?:(\d{1,3})\s*\.?[ªaº]?\.?\s*edici[oó]n)?(?:\s*[-–—,]\s*)?(?:([a-z]+)\s*)?(?:de\s+)?(\d{4})?$/iu,
    );
  if (!match || (match[2] && !months.includes(match[2].toLowerCase()))) return null;
  return [
    match[1] ? match[1] + ".ª edición" : "",
    match[2]?.toLowerCase() ?? "",
    match[3] ?? "",
  ] as const;
}
export function EditionFields({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const parsed = splitEdition(value);
  const parts = parsed ?? ["", "", ""];
  return (
    <fieldset className="col-span-full grid gap-3 sm:grid-cols-3">
      {!parsed && (
        <p className="col-span-full text-sm">
          Se conserva «{value}» hasta que elijas una nueva edición o fecha.
        </p>
      )}
      {[editions, months, years].map((items, i) => (
        <label key={i} className="text-sm font-medium">
          {["Edición", "Mes", "Año"][i]}
          <Options
            items={items}
            value={parts[i] ?? ""}
            onChange={(v) => {
              const next = [...parts];
              next[i] = v;
              onChange(
                [next[0], next.slice(1).filter(Boolean).join(" ")].filter(Boolean).join(" – "),
              );
            }}
          />
        </label>
      ))}
    </fieldset>
  );
}
