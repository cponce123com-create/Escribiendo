import { parseTiptapDocument, type TiptapNode } from "@escribiendo/book-schema";
import type { LayoutDiagnostic } from "@escribiendo/editorial-engine";
import type { BookMatter } from "@/lib/editorial/book-matter";
import { editorialSections } from "@/lib/editorial/title-page";
import type { PreviewSection } from "./blocks";
import { nodeText, normalizeSectionTitle } from "./section-title";

const numbered = /^(capítulo\s+\d+)([.:])\s+(.+)$/iu;

// Nunca comparar solo el título. Excluir imágenes, llamadas, referencias y otros
// nodos con identidad propia. Una diferencia de texto o de marcas conserva ambas versiones.
function narrative(nodes: TiptapNode[]) {
  const allowed = new Set([
    "paragraph",
    "text",
    "horizontalRule",
    "sceneBreak",
    "blockquote",
    "hardBreak",
  ]);
  const safe = (n: TiptapNode): boolean =>
    allowed.has(n.type) &&
    !n.marks?.some((m) => !["bold", "italic", "underline", "strike"].includes(m.type)) &&
    (n.content ?? []).every(safe);
  return (
    nodes.every(safe) &&
    nodes.length >= 3 &&
    nodes.map(nodeText).join(" ").trim().split(/\s+/u).length >= 120
  );
}

function chapterBody(section: PreviewSection) {
  try {
    const doc = parseTiptapDocument(section.content);
    let end = doc.content.length;
    // Las láminas finales pertenecen a su propio capítulo, aunque coincida el texto.
    while (end && doc.content[end - 1]?.type === "image") end--;
    return { doc, body: doc.content.slice(0, end), art: doc.content.slice(end) };
  } catch {
    // El flujo habitual de conversión se encarga de los documentos inválidos.
    return null;
  }
}

/** Cambios exclusivos de la maqueta. No mutar secciones, instantáneas ni preferencias. */
export function prepareBookLayout<T extends PreviewSection>(
  source: readonly T[],
  matter: BookMatter | null,
  omitRepeatedChapters = matter?.omitRepeatedChapters ?? true,
) {
  const sections = editorialSections(source);
  const diagnostics: LayoutDiagnostic[] = [];
  const chapters = sections.filter((s) => s.type === "CHAPTER" && s.includeInExport);
  const punct = chapters.map((s) => numbered.exec(s.title.trim())?.[2]);
  const useColon = punct.filter((p) => p === ":").length > punct.filter((p) => p === ".").length;
  const titles = new Map<string, string>();
  const removedHeadings = new Map<string, string>();
  const illustrated = new Set<string>();
  if (sections[0]?.type === "TITLE_PAGE") {
    const half = sections[1]?.type === "COPYRIGHT" ? 2 : 1;
    if (sections[half]?.type === "HALF_TITLE") {
      const [leaf] = sections.splice(half, 1);
      sections.unshift({ ...leaf!, startOnOddPage: true });
      sections[1] = { ...sections[1]!, startOnOddPage: true };
    }
  }

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i]!;
    if (section.type !== "CHAPTER" || !section.includeInExport) {
      continue;
    }
    // Evitar validar dos veces todos los nodos de una novela durante cada vista previa.
    const raw = (section.content as { content?: TiptapNode[] } | null)?.content;
    if (Array.isArray(raw) && raw.at(-1)?.type === "image") illustrated.add(section.id);
    const match = numbered.exec(section.title.trim());
    if (useColon && match?.[2] === ".") {
      const title = match[1] + ": " + match[3];
      sections[i] = { ...section, title };
      titles.set(section.id, title);
    }
    const prior = sections[i - 1];
    if (!prior?.includeInExport || prior.type !== "CHAPTER" || !match || !section.showTitle)
      continue;
    const candidates = (prior.content as { content?: TiptapNode[] } | null)?.content;
    if (
      !Array.isArray(candidates) ||
      !candidates.some(
        (n) =>
          n?.type === "heading" ||
          (n?.type === "paragraph" && /^\s*cap[ií]tulo/iu.test(n.content?.[0]?.text ?? "")),
      )
    )
      continue;
    const previous = chapterBody(prior);
    const current = chapterBody(section);
    if (previous && current) {
      const title = normalizeSectionTitle(section.title);
      // Algunos importadores representan un título como un párrafo suelto.
      const isHeading = (n: TiptapNode) =>
        (n.type === "heading" || n.type === "paragraph") &&
        normalizeSectionTitle(nodeText(n)) === title;
      let at = previous.body.length - 1;
      while (at > 0 && !isHeading(previous.body[at]!)) at--;
      if (at > 0) {
        const fragment = previous.body.slice(at + 1);
        const first = current.body[0];
        const body =
          first?.type === "heading" && normalizeSectionTitle(nodeText(first)) === title
            ? current.body.slice(1)
            : current.body;
        const heading = previous.body[at]!;
        const exact =
          heading.content?.every(
            (node) => node.type === "text" && !node.marks?.some((mark) => mark.type === "link"),
          ) &&
          narrative(fragment) &&
          JSON.stringify(fragment) === JSON.stringify(body);
        if (exact && omitRepeatedChapters) {
          sections[i - 1] = {
            ...prior,
            content: { ...previous.doc, content: [...previous.body.slice(0, at), ...previous.art] },
          };
          removedHeadings.set(prior.id, title);
        }
        diagnostics.push({
          code: "CHAPTER_REPEAT",
          severity: exact ? "info" : "warning",
          sectionId: prior.id,
          message:
            exact && !omitRepeatedChapters
              ? `Hay una copia completa de «${section.title}» en «${prior.title}». Esta edición conserva ambas.`
              : exact
                ? `Se omitió una copia de «${section.title}» al final de «${prior.title}». Se conservaron las ilustraciones y el manuscrito original. Puedes desactivar «Omitir capítulos duplicados» en Maquetación.`
                : `El título «${section.title}» también aparece en «${prior.title}». Revisa las dos versiones. Se conservaron ambas.`,
        });
      }
    }
  }
  if (
    illustrated.size >= 2 &&
    illustrated.size >= chapters.length * 0.75 &&
    illustrated.size < chapters.length
  ) {
    const missing = chapters.filter((s) => !illustrated.has(s.id));
    diagnostics.push({
      code: "CHAPTER_ART",
      severity: "info",
      sectionId: missing[0]!.id,
      message:
        "Comprueba si quieres cerrar con una ilustración " +
        missing
          .slice(0, 3)
          .map((s) => "«" + s.title + "»")
          .join(", ") +
        (missing.length > 3 ? " y " + String(missing.length - 3) + " capítulos más" : "") +
        ".",
    });
  }
  const revised =
    matter && (titles.size || removedHeadings.size)
      ? {
          ...matter,
          tocSources: matter.tocSources
            .filter((s) => {
              if (s.headingLevel === undefined) return true;
              const parent = s.id.replace(/-\d+$/u, "");
              return removedHeadings.get(parent) !== normalizeSectionTitle(s.title);
            })
            .map((s) => (titles.has(s.id) ? { ...s, title: titles.get(s.id)! } : s)),
        }
      : matter;
  return { sections, matter: revised, diagnostics };
}
