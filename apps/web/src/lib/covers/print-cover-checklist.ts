import { validateIsbn } from "@escribiendo/templates";
import type { CoverProblem } from "./print-cover";
import type { PrintCoverSettings } from "./print-cover-settings";

/**
 * Lo que necesita una cubierta para ir a imprenta, y qué falta.
 *
 * Cada punto dice en qué estado está y dónde se completa, para no descubrir en
 * la imprenta que la portada no tenía resolución o que el código salió vacío.
 */
export type CoverItemState = "ok" | "missing" | "warning" | "optional";

export interface CoverItem {
  id: string;
  label: string;
  state: CoverItemState;
  detail: string;
  /** Campo de esta pantalla que lo completa. */
  field?: string;
  /** Otra pantalla del libro que lo completa. */
  path?: string;
  external?: { label: string; href: string };
}

export interface CoverChecklistInput {
  settings: PrintCoverSettings;
  hasCover: boolean;
  frontDpi: number | null;
  trim: { widthMm: number; heightMm: number };
  /** Páginas del interior tal como salen hoy en el PDF de imprenta. */
  bookPages: number | null;
  spineMm: number;
  spineHasText: boolean;
  isbn: string;
  hasLogo: boolean;
  hasPhoto: boolean;
  problems: readonly CoverProblem[];
}

/** Amazon rechaza la cubierta si lleva texto en el lomo con menos páginas. */
export const KDP_MIN_SPINE_PAGES = 79;

const number = (value: number): string =>
  value.toLocaleString("es-PE", { maximumFractionDigits: 1 });

export function coverChecklist(input: CoverChecklistInput): CoverItem[] {
  const { settings, problems } = input;
  const kdp = settings.paper.startsWith("KDP");
  const pages = settings.pages ?? input.bookPages;
  const problem = (code: CoverProblem["code"]): string | undefined =>
    problems.find((item) => item.code === code)?.message;
  const isbn = validateIsbn(input.isbn);
  const items: CoverItem[] = [];

  items.push(
    !input.hasCover
      ? {
          id: "cover",
          label: "Portada",
          state: "missing",
          detail: "Sin la imagen de portada no se puede generar la cubierta.",
          path: "/edit",
        }
      : input.frontDpi !== null && input.frontDpi < 300
        ? {
            id: "cover",
            label: "Portada",
            state: "warning",
            detail: `A este tamaño queda en ${input.frontDpi} puntos por pulgada; la imprenta pide 300. ${
              input.frontDpi < 200 ? "Se verá borrosa." : "Puede perder algo de nitidez."
            }`,
            path: "/edit",
          }
        : {
            id: "cover",
            label: "Portada",
            state: "ok",
            detail: `${input.frontDpi ?? 300} puntos por pulgada a tamaño real.`,
          },
    {
      id: "size",
      label: "Tamaño del libro",
      state: "ok",
      detail: `${number(input.trim.widthMm)} × ${number(input.trim.heightMm)} mm, el de Maquetación.`,
    },
  );

  items.push(
    pages === null
      ? {
          id: "pages",
          label: "Páginas",
          state: "missing",
          detail: "No se pudieron contar. Escribe el número que tendrá el interior.",
          field: "pages",
        }
      : settings.pages !== null && input.bookPages !== null && settings.pages !== input.bookPages
        ? {
            id: "pages",
            label: "Páginas",
            state: "warning",
            detail: `Pusiste ${settings.pages} y el libro tiene ahora ${input.bookPages}. El lomo depende de este número.`,
            field: "pages",
          }
        : pages < 24
          ? {
              id: "pages",
              label: "Páginas",
              state: "warning",
              detail: `${pages} páginas: con menos de 24 no se puede encolar un lomo.`,
              field: "pages",
            }
          : {
              id: "pages",
              label: "Páginas",
              state: "ok",
              detail: `${pages} en el interior de imprenta.`,
            },
  );

  const spineIssue =
    problem("SPINE_THIN") ??
    problem("SPINE_LONG") ??
    (kdp && input.spineHasText && pages !== null && pages < KDP_MIN_SPINE_PAGES
      ? `Amazon rechaza el texto en el lomo con menos de ${KDP_MIN_SPINE_PAGES} páginas. Quítalo.`
      : undefined);
  items.push({
    id: "spine",
    label: "Lomo",
    state: spineIssue ? "warning" : "ok",
    detail:
      spineIssue ??
      (settings.spineMm === null
        ? `${number(input.spineMm)} mm, calculados con el papel. Confírmalos con tu imprenta.`
        : `${number(input.spineMm)} mm, los que indicó la imprenta.`),
    ...(spineIssue ? { field: problem("SPINE_THIN") ? "showSpineText" : "spineTitle" } : {}),
  });

  items.push(
    settings.backText.trim()
      ? {
          id: "back",
          label: "Texto de contraportada",
          state: problem("BACK_OVERFLOW") ? "warning" : "ok",
          detail: problem("BACK_OVERFLOW") ?? "Cabe bien.",
          ...(problem("BACK_OVERFLOW") ? { field: "backText" } : {}),
        }
      : {
          id: "back",
          label: "Texto de contraportada",
          state: "missing",
          detail: "Es lo que convence a quien da la vuelta al libro. Escribe una sinopsis breve.",
          field: "backText",
        },
  );

  const agency = {
    label: "Solicitarlo en la Biblioteca Nacional del Perú",
    href: "https://www.bnp.gob.pe/servicios/isbn/",
  };
  items.push(
    input.isbn.trim() && !isbn.valid
      ? {
          id: "isbn",
          label: "ISBN",
          state: "missing",
          detail: `No es válido: ${isbn.reason ?? "revisa los dígitos"}. Sin corregirlo no hay código de barras.`,
          field: "isbn",
        }
      : isbn.valid
        ? {
            id: "isbn",
            label: "ISBN y código de barras",
            state: settings.barcode === "isbn" ? "ok" : "warning",
            detail:
              settings.barcode === "isbn"
                ? "El código de barras se dibuja solo."
                : "Tienes ISBN, pero elegiste no dibujar su código de barras.",
            ...(settings.barcode === "isbn" ? {} : { field: "barcode" }),
          }
        : {
            id: "isbn",
            label: "ISBN",
            state: settings.barcode === "none" ? "optional" : "warning",
            detail:
              settings.barcode === "none"
                ? "Sin ISBN ni código. Las librerías suelen exigirlo."
                : "Aún no hay: queda un recuadro blanco para el código. En Perú lo asigna la Biblioteca Nacional.",
            field: "isbn",
            external: agency,
          },
  );

  const optional = (
    id: string,
    label: string,
    present: boolean,
    detail: string,
    field: string,
  ): CoverItem => ({
    id,
    label,
    state: present ? "ok" : "optional",
    detail: present ? "Incluido." : detail,
    field,
  });
  const flapIssue = problem("FLAP_OVERFLOW");
  items.push(
    optional(
      "publisher",
      "Editorial o sello",
      settings.publisher.trim() !== "",
      "Sale al pie de la contraportada.",
      "publisher",
    ),
    optional("logo", "Logotipo", input.hasLogo, "El de tu editorial, al pie.", "logo"),
    flapIssue
      ? {
          id: "bio",
          label: "Solapas",
          state: "warning",
          detail: flapIssue,
          field: "bio",
        }
      : optional(
          "bio",
          "Biografía del autor",
          settings.bio.trim() !== "",
          settings.flapMm > 0 ? "Va en la solapa de la portada." : "Dos o tres frases bastan.",
          "bio",
        ),
    optional("photo", "Foto del autor", input.hasPhoto, "Acompaña a la biografía.", "photo"),
    optional(
      "price",
      "Precio",
      settings.price.trim() !== "",
      "Ponlo solo si no va a cambiar.",
      "price",
    ),
  );

  if (kdp && settings.marks)
    items.push({
      id: "marks",
      label: "Marcas de corte",
      state: "warning",
      detail: "Amazon no las admite. Quítalas para subir el archivo a KDP.",
      field: "marks",
    });
  if (kdp && settings.flapMm > 0)
    items.push({
      id: "flaps",
      label: "Solapas",
      state: "warning",
      detail: "Amazon no imprime solapas. Déjalas para una imprenta tradicional.",
      field: "flapMm",
    });

  return items;
}
