import { sceneSchema } from "@/lib/layout/studio";
import { tableNodes } from "../editor/book-elements";
import StarterKit from "@tiptap/starter-kit";
import { EditorialCrossReference } from "@/components/editor/editorial-cross-reference";
import { EditorialFootnote } from "@/components/editor/editorial-footnote";
import { EditorialGlossaryTerm } from "@/components/editor/editorial-glossary-term";
import { EditorialMarginNote } from "@/components/editor/editorial-margin-note";
import { SpanishTypography } from "@/components/editor/spanish-typography";
import { EditorialImage } from "@/components/editor/editorial-image";
import { Extension } from "@tiptap/core";
export const manuscriptExtensions = [
  Extension.create({
    name: "pdfSpacing",
    addGlobalAttributes() {
      return [
        {
          types: ["paragraph"],
          attributes: { pdfLineHeight: { default: null, rendered: false } },
        },
      ];
    },
  }),
  StarterKit.configure({
    // El enlace se edita, no se navega: un clic dentro del manuscrito no
    // debe sacar al autor de la página.
    link: { openOnClick: false },
  }),
  Extension.create({
    name: "bookParagraph",
    addGlobalAttributes() {
      return [
        {
          types: ["horizontalRule"],
          attributes: {
            sceneMark: {
              default: null,
              parseHTML: (el) => sceneSchema.safeParse(el.getAttribute("data-scene")).data ?? null,
              renderHTML: (attrs) => ({
                "data-scene": sceneSchema.safeParse(attrs.sceneMark).data ?? "",
              }),
            },
          },
        },
        {
          types: ["paragraph"],
          attributes: {
            narrative: {
              default: null,
              keepOnSplit: false,
              renderHTML: (a) => (a.narrative ? { "data-narrative": a.narrative } : {}),
            },
            narrativeItalic: { default: false, rendered: false, keepOnSplit: false },
            fragmentId: { default: null, keepOnSplit: false, rendered: false },
            breakBefore: {
              default: false,
              keepOnSplit: false,
              parseHTML: (el) => el.hasAttribute("data-print-break"),
              renderHTML: (a) => (a.breakBefore ? { "data-print-break": "true" } : {}),
            },
            bookAlign: {
              default: null,
              parseHTML: (el) => el.getAttribute("data-book-align"),
              renderHTML: (attrs) =>
                ["left", "center", "right", "justify"].includes(attrs.bookAlign)
                  ? {
                      "data-book-align": attrs.bookAlign,
                      style: "text-align:" + attrs.bookAlign,
                    }
                  : {},
            },
            bookIndent: {
              default: null,
              parseHTML: (el) =>
                el.hasAttribute("data-book-indent")
                  ? Number(el.getAttribute("data-book-indent"))
                  : null,
              renderHTML: (attrs) =>
                [0, 4, 8].includes(attrs.bookIndent)
                  ? {
                      "data-book-indent": attrs.bookIndent,
                      style: "text-indent:" + attrs.bookIndent + "mm",
                    }
                  : {},
            },
          },
        },
      ];
    },
  }),
  ...tableNodes,
  SpanishTypography,
  EditorialImage,
  EditorialCrossReference,
  EditorialFootnote,
  EditorialGlossaryTerm,
  EditorialMarginNote,
];
