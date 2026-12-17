import { z } from "zod";
import { tieneControlesIlegales } from "@escribiendo/shared";
import { findPaperStock } from "./print-layout";

/**
 * Datos de la cubierta de imprenta.
 *
 * Se guardan en la edición y los leen la pantalla, la muestra y el PDF. Este
 * módulo es puro: no importa Prisma ni nada del servidor.
 */
const text = (max: number) =>
  z
    .string()
    .max(max, `Hay un texto demasiado largo (máximo ${max} caracteres).`)
    .refine((value) => !tieneControlesIlegales(value), "Hay un carácter que no se puede imprimir.");

export const BLEED_CHOICES = [3, 3.175, 5] as const;
export const MIN_FLAP_MM = 50;
export const MAX_FLAP_MM = 130;

export const printCoverSettingsSchema = z
  .object({
    spineTitle: text(300),
    spineAuthor: text(200),
    showSpineText: z.boolean(),
    headline: text(200),
    backText: text(4_000),
    quote: text(600),
    quoteSource: text(200),
    bio: text(2_000),
    flapText: text(2_500),
    publisher: text(200),
    collection: text(120),
    website: text(200),
    price: text(40),
    /** Solapas, en milímetros; 0 es una cubierta sin ellas. */
    flapMm: z
      .number()
      .refine(
        (value) => value === 0 || (value >= MIN_FLAP_MM && value <= MAX_FLAP_MM),
        `Una solapa mide entre ${MIN_FLAP_MM} y ${MAX_FLAP_MM} mm.`,
      ),
    background: z.string().regex(/^#[0-9a-f]{6}$/iu, "El color no es válido."),
    ink: z.enum(["auto", "dark", "light"]),
    family: z.enum(["serif", "sans-serif"]),
    barcode: z.enum(["isbn", "reserve", "none"]),
    paper: z.string().refine((id) => findPaperStock(id) !== undefined, "Elige un papel."),
    /** Páginas que confirmó la imprenta; `null` usa las del libro. */
    pages: z
      .number()
      .int()
      .min(24, "Un libro encolado necesita al menos 24 páginas.")
      .max(2_000)
      .nullable(),
    /** Lomo que dio la imprenta; `null` lo calcula con el papel. */
    spineMm: z
      .number()
      .min(1, "El lomo no es válido.")
      .max(120, "El lomo no es válido.")
      .nullable(),
    bleedMm: z.union([z.literal(3), z.literal(3.175), z.literal(5)]),
    marks: z.boolean(),
  })
  .strict();

export type PrintCoverSettings = z.infer<typeof printCoverSettingsSchema>;

export const PRINT_COVER_BASE: PrintCoverSettings = {
  spineTitle: "",
  spineAuthor: "",
  showSpineText: true,
  headline: "",
  backText: "",
  quote: "",
  quoteSource: "",
  bio: "",
  flapText: "",
  publisher: "",
  collection: "",
  website: "",
  price: "",
  flapMm: 0,
  background: "#ffffff",
  ink: "auto",
  family: "serif",
  barcode: "isbn",
  paper: "CREAM_80",
  pages: null,
  spineMm: null,
  bleedMm: 3.175,
  marks: false,
};

/**
 * Lo guardado sobre los datos del libro.
 *
 * Cada campo se valida por separado: uno dañado no puede borrar los demás.
 */
export function printCoverSettingsFrom(
  stored: unknown,
  defaults: PrintCoverSettings,
): PrintCoverSettings {
  const record =
    stored && typeof stored === "object" && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  const result: Record<string, unknown> = { ...defaults };

  for (const [key, schema] of Object.entries(printCoverSettingsSchema.shape)) {
    if (!(key in record)) continue;
    const parsed = schema.safeParse(record[key]);
    if (parsed.success) result[key] = parsed.data;
  }

  return result as PrintCoverSettings;
}

/**
 * Lo que hay que guardar: solo lo que se aparta de los datos del libro, para
 * que cambiar el título o la sinopsis siga llegando a la cubierta.
 */
export function printCoverChanges(
  settings: PrintCoverSettings,
  defaults: PrintCoverSettings,
): Partial<PrintCoverSettings> {
  return Object.fromEntries(
    Object.entries(settings).filter(
      ([key, value]) => value !== defaults[key as keyof PrintCoverSettings],
    ),
  );
}
