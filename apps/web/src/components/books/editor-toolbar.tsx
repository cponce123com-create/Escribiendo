"use client";

import "./writing-tools.css";
import { NarrativeTools } from "./narrative-tools";
import { restoreBackup } from "@/lib/editor/restore";
import { newTable, styles, growTable } from "../editor/book-elements";
import { StudioIcon } from "./studio-icon";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { blockStyleValue, isApplePlatform, type BlockStyleValue } from "./editor-toolbar-state";

interface EditorToolbarProps {
  author?: { userId: string; bookId: string; sectionId: string };
  draftScope?: string;
  editor: Editor | null;
  onLink: () => void;
  onFootnote: () => void;
  onMarginNote: () => void;
  onGlossaryTerm: () => void;
  onCrossReference: () => void;
  onImage: () => void;
  onLibrary: () => void;
  onProofread: () => void;
}

interface EditorToolbarState {
  inTable: boolean;
  selected?: boolean;
  page: boolean;
  align: string;
  indent: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  link: boolean;
  bulletList: boolean;
  orderedList: boolean;
  blockquote: boolean;
  headingLevel: number | null;
  canUndo: boolean;
  canRedo: boolean;
}

const ESTADO_VACIO: EditorToolbarState = {
  inTable: false,
  page: false,
  align: "",
  indent: "",
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  link: false,
  bulletList: false,
  orderedList: false,
  blockquote: false,
  headingLevel: null,
  canUndo: false,
  canRedo: false,
};

function Icono({
  tipo,
}: {
  tipo: "bullet" | "ordered" | "quote" | "link" | "footnote" | "margin" | "rule";
}) {
  const paths: Record<typeof tipo, string> = {
    bullet: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
    ordered: "M10 6h10M10 12h10M10 18h10M4 5h1v3M3 8h3M3 12h2a1 1 0 0 1 0 2H3l2 2H3M4 18h2v3H3",
    quote:
      "M10 11H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5v7Zm11 0h-5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5v7ZM5 11v2a3 3 0 0 1-3 3m14-5v2a3 3 0 0 1-3 3",
    link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
    footnote: "M4 4h7v7H4zM15 4v7m-3.5-3.5h7M13 20l4-8 4 8m-6.5-2h5",
    margin: "M4 4h10v16H4zM17 7h3M17 12h3M17 17h3",
    rule: "M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4",
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[tipo]} />
    </svg>
  );
}

function plataformaActual(): string {
  return typeof navigator === "undefined" ? "" : navigator.platform;
}

function suscribirPlataforma(): () => void {
  return () => undefined;
}

function ToolbarButton({
  label,
  title,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  title: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`editor-toolbar__button${pressed ? " is-active" : ""}`}
    >
      {children}
    </button>
  );
}

export function EditorToolbar({
  draftScope,
  editor,
  onLink,
  onFootnote,
  onMarginNote,
  onGlossaryTerm,
  onCrossReference,
  onImage,
  author,
  onLibrary,
  onProofread,
}: EditorToolbarProps) {
  const [rows, setRows] = useState(3);
  const [columns, setColumns] = useState(2);
  const [restoreStatus, setRestoreStatus] = useState("");
  const toolbarId = useId();
  const [expanded, setExpanded] = useState(false);
  const estado = useEditorState({
    editor,
    selector: ({ editor: instancia }): EditorToolbarState => {
      if (!instancia) {
        return ESTADO_VACIO;
      }

      const headingLevel = instancia.isActive("heading")
        ? Number(instancia.getAttributes("heading").level)
        : null;

      return {
        inTable: instancia.isActive("table"),
        selected: !instancia.state.selection.empty,
        page: !!instancia.getAttributes("paragraph").breakBefore,
        align: instancia.getAttributes("paragraph").bookAlign ?? "",
        indent: String(instancia.getAttributes("paragraph").bookIndent ?? ""),
        bold: instancia.isActive("bold"),
        italic: instancia.isActive("italic"),
        underline: instancia.isActive("underline"),
        strike: instancia.isActive("strike"),
        link: instancia.isActive("link"),
        bulletList: instancia.isActive("bulletList"),
        orderedList: instancia.isActive("orderedList"),
        blockquote: instancia.isActive("blockquote"),
        headingLevel,
        canUndo: instancia.can().undo(),
        canRedo: instancia.can().redo(),
      };
    },
  });
  const esApple = isApplePlatform(
    useSyncExternalStore(suscribirPlataforma, plataformaActual, () => ""),
  );

  if (!editor) {
    return null;
  }

  const mod = esApple ? "⌘" : "Ctrl";
  const estilo = blockStyleValue(estado ?? ESTADO_VACIO);
  const elegirEstilo = (valor: BlockStyleValue): void => {
    if (valor === "paragraph") {
      editor.chain().focus().setParagraph().run();
    } else if (valor === "heading2") {
      editor.chain().focus().setHeading({ level: 2 }).run();
    } else if (valor === "heading3") {
      editor.chain().focus().setHeading({ level: 3 }).run();
    }
  };

  return (
    <div
      className="editor-toolbar-wrap writing-tools"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          const menu = e.currentTarget.querySelector("details[open]");
          menu?.removeAttribute("open");
          menu?.querySelector("summary")?.focus();
        }
      }}
      onClick={(event) => {
        if (event.target instanceof Element)
          event.target.closest("button")?.closest("details")?.removeAttribute("open");
      }}
    >
      <button
        type="button"
        className="mobile-format-toggle"
        aria-controls={toolbarId}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? "Ocultar formato" : "Mostrar formato"}
      </button>
      <div
        id={toolbarId}
        data-expanded={expanded}
        className="editor-toolbar"
        role="toolbar"
        aria-label="Formato del manuscrito"
      >
        <div className="editor-toolbar__group" role="group" aria-label="Estilo del bloque">
          <label className="sr-only" htmlFor="editor-block-style">
            Estilo del bloque
          </label>
          <select
            id="editor-block-style"
            value={estilo}
            onChange={(event) => elegirEstilo(event.target.value as BlockStyleValue)}
            className="editor-toolbar__select"
          >
            <option value="paragraph">Párrafo</option>
            {estilo === "heading1" ? (
              <option value="heading1" disabled>
                Título 1 (heredado)
              </option>
            ) : null}
            <option value="heading2">Título de sección (H2)</option>
            <option value="heading3">Subtítulo (H3)</option>
          </select>
        </div>

        <div className="editor-toolbar__group" role="group" aria-label="Formato de texto">
          <ToolbarButton
            label="Negrita"
            title={`Negrita (${mod}+B)`}
            pressed={estado?.bold ?? false}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <strong>B</strong>
          </ToolbarButton>
          <ToolbarButton
            label="Cursiva"
            title={`Cursiva (${mod}+I)`}
            pressed={estado?.italic ?? false}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <em>I</em>
          </ToolbarButton>
          <ToolbarButton
            label="Subrayado"
            title={`Subrayado (${mod}+U)`}
            pressed={estado?.underline ?? false}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <u>U</u>
          </ToolbarButton>
          <ToolbarButton
            label="Tachado"
            title={`Tachado (${mod}+Mayús+X)`}
            pressed={estado?.strike ?? false}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <s>S</s>
          </ToolbarButton>
        </div>

        <div className="editor-toolbar__group" role="group" aria-label="Listas y cita">
          <ToolbarButton
            label="Lista con viñetas"
            title={`Lista con viñetas (${mod}+Mayús+8)`}
            pressed={estado?.bulletList ?? false}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <Icono tipo="bullet" />
          </ToolbarButton>
          <ToolbarButton
            label="Lista numerada"
            title={`Lista numerada (${mod}+Mayús+7)`}
            pressed={estado?.orderedList ?? false}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <Icono tipo="ordered" />
          </ToolbarButton>
          <ToolbarButton
            label="Cita"
            title={`Cita (${mod}+Mayús+B)`}
            pressed={estado?.blockquote ?? false}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Icono tipo="quote" />
          </ToolbarButton>
        </div>

        <div className="editor-toolbar__group" role="group" aria-label="Formato del párrafo">
          <select
            aria-label="Alineación del párrafo"
            title="Alineación del párrafo"
            className="editor-toolbar__select paragraph-choice"
            disabled={!editor.isActive("paragraph")}
            value={estado?.align ?? ""}
            onChange={(e) =>
              editor
                .chain()
                .focus()
                .updateAttributes("paragraph", { bookAlign: e.target.value || null })
                .run()
            }
          >
            <option value="">Alineación</option>
            <option value="left">Izquierda</option>
            <option value="center">Centro</option>
            <option value="right">Derecha</option>
            <option value="justify">Justificar</option>
          </select>
        </div>
        <div className="editor-toolbar__group" role="group" aria-label="Insertar">
          <ToolbarButton
            label="Enlace"
            title="Enlace"
            pressed={estado?.link ?? false}
            onClick={onLink}
          >
            <Icono tipo="link" />
            <span>Enlace</span>
          </ToolbarButton>
          <ToolbarButton
            label="Cambio de escena"
            title="Cambio de escena: separa dos momentos dentro del capítulo"
            disabled={estado?.inTable || estado?.selected}
            onClick={() => {
              if (editor.state.selection.empty) editor.chain().focus().setHorizontalRule().run();
            }}
          >
            <span aria-hidden="true">∗∗∗</span>
          </ToolbarButton>

          <ToolbarButton
            label="Imagen"
            title="Insertar imagen · también puedes pegar o arrastrar"
            onClick={onImage}
          >
            <StudioIcon name="image" />
            <span className="image-label">Imagen</span>
          </ToolbarButton>
        </div>

        <div className="editor-toolbar__group" role="group" aria-label="Narrativa">
          <NarrativeTools
            author={author}
            image={onImage}
            key={draftScope}
            scope={draftScope}
            editor={editor}
          />
        </div>
        <div className="editor-toolbar__group" role="group" aria-label="Historial">
          <ToolbarButton
            label="Deshacer"
            title={`Deshacer (${mod}+Z)`}
            disabled={!estado?.canUndo}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <span aria-hidden="true">↶</span>
          </ToolbarButton>
          <ToolbarButton
            label="Rehacer"
            title={`Rehacer (${mod}+Mayús+Z)`}
            disabled={!estado?.canRedo}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <span aria-hidden="true">↷</span>
          </ToolbarButton>
        </div>
        <div className="editor-toolbar__group" role="group" aria-label="Revisión local">
          <ToolbarButton
            label="Corrector local"
            title="Buscar errores frecuentes en español sin enviar el texto fuera de esta página"
            onClick={onProofread}
          >
            <StudioIcon name="check" />
            <span>Revisar</span>
          </ToolbarButton>
        </div>
        <details
          className="studio-toolbar-more"
          onBlur={(e) => {
            if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget))
              e.currentTarget.open = false;
          }}
        >
          <summary>
            Más <span aria-hidden="true">⌄</span>
          </summary>
          <div>
            <label className="flex gap-2 p-2">
              Estilo
              <select
                aria-label="Estilo editorial"
                value=""
                disabled={!editor.isActive("paragraph") || estado?.inTable}
                onChange={(e) => {
                  const preset = styles[e.target.value as keyof typeof styles];
                  if (!preset) return;
                  const chain = editor
                    .chain()
                    .focus()
                    .updateAttributes("paragraph", { bookAlign: preset.bookAlign, bookIndent: 0 });
                  if (preset.italic) chain.setItalic();
                  if (e.target.value === "quote") chain.setBold();
                  chain.run();
                }}
              >
                <option value="">Elegir…</option>
                {Object.entries(styles).map(([v, p]) => (
                  <option key={v} value={v}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <ToolbarButton
              label="Salto de página"
              title="Iniciar este párrafo en página nueva"
              pressed={estado?.page}
              disabled={!editor.isActive("paragraph") || estado?.inTable}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .updateAttributes("paragraph", { breakBefore: !estado?.page })
                  .run()
              }
            >
              {estado?.page ? "Quitar salto de página" : "Salto de página antes"}
            </ToolbarButton>
            {estado?.inTable ? (
              <>
                <ToolbarButton
                  label="Agregar fila"
                  title="Agregar fila al final"
                  onClick={() => growTable(editor, false)}
                >
                  Agregar fila
                </ToolbarButton>
                <ToolbarButton
                  label="Agregar columna"
                  title="Agregar columna a la derecha"
                  onClick={() => growTable(editor, true)}
                >
                  Agregar columna
                </ToolbarButton>
              </>
            ) : (
              <>
                <div className="flex gap-2 p-2">
                  <label>
                    Filas{" "}
                    <select value={rows} onChange={(e) => setRows(Number(e.target.value))}>
                      {[2, 3, 4, 5, 6, 8, 10].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Columnas{" "}
                    <select value={columns} onChange={(e) => setColumns(Number(e.target.value))}>
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <ToolbarButton
                  label="Insertar tabla"
                  title="Crear tabla con encabezado"
                  disabled={
                    !editor.state.selection.empty || editor.state.selection.$from.depth !== 1
                  }
                  onClick={() =>
                    editor.chain().focus().insertContent(newTable(rows, columns)).run()
                  }
                >
                  Insertar tabla
                </ToolbarButton>
              </>
            )}
            <ToolbarButton
              label="Biblioteca de imágenes"
              title="Herramientas de imagen"
              onClick={onLibrary}
            >
              <span>Herramientas de imagen</span>
            </ToolbarButton>
            <label className="flex items-center gap-2 p-2 text-sm">
              Sangría
              <select
                disabled={!editor.isActive("paragraph")}
                value={estado?.indent ?? ""}
                onChange={(e) =>
                  editor
                    .chain()
                    .focus()
                    .updateAttributes("paragraph", {
                      bookIndent: e.target.value ? Number(e.target.value) : null,
                    })
                    .run()
                }
              >
                <option value="">Plantilla</option>
                <option value="0">Sin sangría</option>
                <option value="4">4 mm</option>
                <option value="8">8 mm</option>
              </select>
            </label>
            <ToolbarButton
              label="Limpiar formato"
              title="Quitar estilos del texto y del párrafo"
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .unsetBold()
                  .unsetItalic()
                  .unsetUnderline()
                  .unsetStrike()
                  .resetAttributes("paragraph", ["bookAlign", "bookIndent"])
                  .run()
              }
            >
              <span>Limpiar formato</span>
            </ToolbarButton>
            <ToolbarButton label="Nota al pie" title="Nota al pie" onClick={onFootnote}>
              <Icono tipo="footnote" />
              <span>Nota al pie</span>
            </ToolbarButton>
            <ToolbarButton
              label="Nota al margen"
              title="Nota en la columna exterior, junto al párrafo"
              onClick={onMarginNote}
            >
              <Icono tipo="margin" />
              <span>Nota al margen</span>
            </ToolbarButton>
            <ToolbarButton
              label="Término de glosario"
              title="Señala el texto seleccionado como término del glosario"
              onClick={onGlossaryTerm}
            >
              <Icono tipo="margin" />
              <span>Término de glosario</span>
            </ToolbarButton>
            <ToolbarButton
              label="Referencia cruzada"
              title="Inserta una referencia a otra sección"
              onClick={onCrossReference}
            >
              <Icono tipo="link" />
              <span>Referencia cruzada</span>
            </ToolbarButton>
            <ToolbarButton
              label="Descargar respaldo"
              title="Guardar una copia local con formato y referencias a imágenes"
              onClick={() => {
                const file = new Blob([JSON.stringify(editor.getJSON())], {
                  type: "application/json",
                });
                const url = URL.createObjectURL(file);
                const a = document.createElement("a");
                a.href = url;
                a.download = "manuscrito-" + Date.now() + ".json";
                a.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 30000);
              }}
            >
              Descargar respaldo (.json)
            </ToolbarButton>
            <label className="block p-2">
              Restaurar respaldo
              <input
                className="block w-full text-xs"
                type="file"
                accept=".json,application/json"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setRestoreStatus("Leyendo respaldo…");
                  try {
                    const restored = await restoreBackup(editor, file);
                    setRestoreStatus(
                      restored
                        ? "Sección restaurada. Comprueba el guardado."
                        : "Restauración cancelada.",
                    );
                  } catch {
                    setRestoreStatus(
                      "No se pudo validar el respaldo. Se conserva el texto actual.",
                    );
                  }
                }}
              />
            </label>
            <p className="editor-toolbar__help">
              El nombre del capítulo se imprime solo, con el estilo de título de la maqueta: no hace
              falta escribirlo en el texto.
            </p>
          </div>
        </details>
      </div>
      {restoreStatus && (
        <p role="status" className="text-sm">
          {restoreStatus}{" "}
          <button type="button" onClick={() => setRestoreStatus("")}>
            Cerrar
          </button>
        </p>
      )}{" "}
    </div>
  );
}
