"use client";
import { AUTOSAVE_MIN_INTERVAL_MS } from "@/lib/editor/autosave";
import { expectOwnVersion, forgetOwnVersion, isOwnVersion } from "@/lib/editor/own-versions";
import { draftRecoveryDecision } from "@/lib/editor/draft-recovery";
import { FOOTNOTE_EDIT_EVENT, parseFootnoteEdit } from "@/lib/editor/footnote-edit";

import { useCallback, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { tableNodes } from "../editor/book-elements";
import { WritingDesk } from "./writing-desk";
import { Extension, type Editor as StudioEditor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  countWordsInDocument,
  extractPlainText,
  parseTiptapDocument,
  LinguisticAnalysisEngine,
  MAX_FOOTNOTE_LENGTH,
  type TiptapDocument,
} from "@escribiendo/book-schema";
import { esEnlaceSeguro } from "@escribiendo/shared";
import { Dialog } from "@/components/forms/dialog";
import { saveSectionAction } from "@/lib/books/actions";
import { formatNumber } from "@/lib/ui/format";
import {
  applyWritingPreferences,
  useWritingPreferences,
  readWritingPreferences,
} from "@/components/writing/writing-preferences";
import {
  deleteDraftIfContentMatches,
  draftWriterKey,
  listSectionDrafts,
  saveDraft,
  type DraftRecord,
} from "@/lib/editor/drafts";
import {
  hasUnsavedWork,
  initialSyncMachine,
  reduceSync,
  shouldSync,
  statusMessage,
  type SectionConflict,
  type SyncMachine,
} from "@/lib/editor/sync";
import { SectionConflictPanel } from "@/components/books/section-conflict";
import { useManuscriptPosition } from "./use-manuscript-position";
import { PartOpening } from "./part-opening";
import { EditorToolbar } from "@/components/books/editor-toolbar";
import type { EditorialFindingStatus } from "@escribiendo/book-schema";
import { ContinuityPanel } from "./continuity-panel";
import { syncBookWords } from "@/lib/editor/dictionary-actions";
import type { ProofreadingIssue } from "@/lib/editor/local-proofreader";
import { analyzeLocalSection } from "@/lib/editor/linguistic-rules";
import { SectionImageControls } from "@/components/books/section-image-controls";
import { EditorialCrossReference } from "@/components/editor/editorial-cross-reference";
import { EditorialFootnote } from "@/components/editor/editorial-footnote";
import { EditorialGlossaryTerm } from "@/components/editor/editorial-glossary-term";
import { EditorialMarginNote } from "@/components/editor/editorial-margin-note";
import {
  ManuscriptSearchHighlights,
  manuscriptSearchPluginKey,
} from "@/components/editor/manuscript-search-highlights";
import { SpanishTypography } from "@/components/editor/spanish-typography";
import { EditorialImage } from "@/components/editor/editorial-image";
import {
  currentSearchHighlight,
  rememberSearchHighlight,
} from "@/components/editor/search-highlight-state";
import { SESSION_REQUIRED_MESSAGE } from "@/lib/security/body-guard";
import { StudioIcon } from "./studio-icon";

import { readingMinutes, textMatches } from "@/lib/books/studio";
import type { BookAssetSummary } from "@/lib/books/assets";

const counts = new WeakMap<object, { words: number; characters: number }>();
function localCounts(current: StudioEditor) {
  const doc = current.state.doc;
  let value = counts.get(doc);
  if (!value) {
    value = {
      words: countWordsInDocument(current.getJSON() as TiptapDocument),
      characters: current.getText().length,
    };
    counts.set(doc, value);
  }
  return value;
}
interface SectionEditorProps {
  sectionId: string;
  sectionTitle: string;
  isPart?: boolean;
  bookId: string;
  userId: string;
  content: TiptapDocument;
  version: number;
  wordCount: number;
  canEdit: boolean;
  bookAssets: BookAssetSummary[];
  /** Secciones del libro, para elegir el destino de una referencia cruzada. */
  sections?: readonly { id: string; title: string }[];
  findingRange?: { start: number; end: number; version: number } | null;
}

/**
 * Espera antes de escribir el borrador en el equipo, en milisegundos.
 *
 * Es corta: el objetivo es que el trabajo esté a salvo en cuanto se deja de
 * escribir, no esperar a que termine la frase.
 */
const LOCAL_SAVE_DEBOUNCE_MS = 700;

/**
 * Espera antes de enviar el texto al servidor, en milisegundos.
 *
 * El servidor vuelve a limitar la frecuencia de los guardados automáticos;
 * esta espera es solo para no enviar una petición por cada pulsación.
 */
const SERVER_SYNC_DEBOUNCE_MS = 3_000;

/**
 * Última versión que esta pestaña guardó de cada sección.
 *
 * La página remonta el editor cuando cambia la versión de la sección, para que
 * una revisión restaurada se vea al volver del historial. Sin esta marca, el
 * remontaje borraría la confirmación «Guardado en el servidor.» y parecería
 * que el guardado no ha terminado. Se descarta en cuanto se vuelve a escribir.
 */
const savedVersions = new Map<string, number>();

/** Sincroniza únicamente una selección visible dentro del editor. */
function sincronizarSeleccionVisible(view: EditorView): void {
  if (
    view.isDestroyed ||
    !view.hasFocus() ||
    view.composing ||
    !(view.state.selection instanceof TextSelection)
  )
    return;
  const selection = window.getSelection();
  if (
    !selection?.anchorNode ||
    !selection.focusNode ||
    !view.dom.contains(selection.anchorNode) ||
    !view.dom.contains(selection.focusNode)
  )
    return;
  try {
    const anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset);
    const head = view.posAtDOM(selection.focusNode, selection.focusOffset);
    const doc = view.state.doc;
    if (!doc.resolve(anchor).parent.inlineContent || !doc.resolve(head).parent.inlineContent)
      return;
    const next = TextSelection.create(doc, anchor, head);
    if (!view.state.selection.eq(next)) view.dispatch(view.state.tr.setSelection(next));
  } catch {
    // El documento puede haber cambiado mientras se obtenía el rango.
  }
}

function textoBorrador(record: DraftRecord): string {
  try {
    return extractPlainText(parseTiptapDocument(JSON.parse(record.content)));
  } catch {
    return "No se pudo mostrar este borrador; sigue conservado en el equipo.";
  }
}

/**
 * Mantiene vivo el editor entre guardados.
 *
 * Solo lo reconstruye cuando la versión nueva viene de fuera de esta pestaña.
 */
export function SectionEditor(props: SectionEditorProps) {
  const [mounted, setMounted] = useState({ version: props.version, generation: 0 });

  if (mounted.version !== props.version) {
    setMounted({
      version: props.version,
      generation: mounted.generation + (isOwnVersion(props.sectionId, props.version) ? 0 : 1),
    });
  }

  return <MountedSectionEditor key={mounted.generation} {...props} />;
}

function MountedSectionEditor({
  sectionId,
  sectionTitle,
  isPart,
  bookId,
  userId,
  content,
  version,
  wordCount,
  canEdit,
  bookAssets,
  sections = [],
  findingRange = null,
}: SectionEditorProps) {
  const [machine, setMachine] = useState<SyncMachine>(() => {
    const guardada = savedVersions.get(sectionId);

    return guardada === version
      ? { ...initialSyncMachine(version), state: "synced" }
      : initialSyncMachine(version);
  });
  const [conflict, setConflict] = useState<SectionConflict | null>(null);
  /**
   * Diálogo abierto: el enlace o la nota al pie que se está escribiendo.
   *
   * Antes se pedían con `window.prompt`, que bloquea la interfaz y no se
   * puede validar mientras se escribe.
   */
  const [dialogo, setDialogo] = useState<{
    tipo: "enlace" | "nota" | "margen" | "glosario" | "referencia";
    noteId?: string;
    valor: string;
    /** Selección en el momento de abrir el diálogo, para poder volver a ella. */
    desde: number;
    hasta: number;
  } | null>(null);
  /**
   * Contenido del borrador local cuando el servidor tiene otra versión.
   *
   * El comparador necesita las dos versiones: la del servidor y la del
   * equipo. Sin guardar la del equipo, el trabajo sin confirmar se perdía
   * en silencio.
   */
  const [borradorLocal, setBorradorLocal] = useState<string | null>(null);
  const [draftChoices, setDraftChoices] = useState<DraftRecord[]>([]);
  const draftChoiceResolver = useRef<((draft: DraftRecord | null) => void) | null>(null);
  const selectedDraftKeyRef = useRef<string | null>(null);
  const writerIdRef = useRef<string | null>(null);
  const draftIdentity = useCallback(() => {
    const writerId = (writerIdRef.current ??= crypto.randomUUID());
    return { writerId, key: draftWriterKey(userId, bookId, sectionId, writerId) };
  }, [userId, bookId, sectionId]);
  const [online, setOnline] = useState(true);
  const [recovered, setRecovered] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const draftReadyRef = useRef(false);
  const [assets, setAssets] = useState<BookAssetSummary[]>(() => bookAssets);

  const picker = useRef<HTMLInputElement>(null);
  const [imageToolsOpen, setImageToolsOpen] = useState(false);
  const preferences = useWritingPreferences();
  const [focusOverride, setFocused] = useState<boolean | null>(null);
  const focused = focusOverride ?? preferences.focusMode;
  const [proofreadingIssues, setProofreadingIssues] = useState<ProofreadingIssue[] | null>(null);
  const [proofreadingStale, setProofreadingStale] = useState(false);
  const [proofreadingApplied, setProofreadingApplied] = useState(0);
  const [proofreadingLoading, setProofreadingLoading] = useState(false);
  const [proofreadingError, setProofreadingError] = useState<string | null>(null);
  const [findingNavigationNotice, setFindingNavigationNotice] = useState<string | null>(null);
  const findingNavigationMessage =
    findingRange && findingRange.version !== version
      ? "Esta sección cambió desde el análisis. Vuelve a calcularlo para encontrar la observación actual."
      : findingNavigationNotice;
  const proofreadingIssuesRef = useRef<ProofreadingIssue[] | null>(null);
  const linguisticEngineRef = useRef<LinguisticAnalysisEngine | null>(null);
  if (linguisticEngineRef.current === null) {
    linguisticEngineRef.current = new LinguisticAnalysisEngine({ maxCachedSections: 50 });
  }
  const proofreadingRequestRef = useRef(0);
  const findingStatusesRef = useRef(new Map<string, EditorialFindingStatus>());
  const searchPosition = useRef({ query: "", from: -1 });

  const machineRef = useRef(machine);
  const versionRef = useRef(version);
  const initialContentRef = useRef(content);
  const sectionTitleRef = useRef(sectionTitle);
  useEffect(() => {
    sectionTitleRef.current = sectionTitle;
  }, [sectionTitle]);
  const latestContentRef = useRef(JSON.stringify(content));
  const flushPendingRef = useRef<() => void>(() => undefined);
  /**
   * Búsqueda de personajes pendiente.
   *
   * Relee el libro entero, así que no acompaña a cada guardado automático: se
   * lanza al guardar a mano, al cambiar de pestaña y al salir del capítulo.
   */
  const pendingScanRef = useRef<string | null>(null);
  const runPendingScan = useCallback(() => {
    const taskId = pendingScanRef.current;
    if (!taskId) return;
    pendingScanRef.current = null;
    void fetch("/api/story-analysis/process", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);
  const flushAfterRequestRef = useRef(false);
  const localVersionRef = useRef(0);
  /** Número de la petición en curso: descarta respuestas fuera de orden. */
  const requestRef = useRef(0);
  const requestInFlightRef = useRef(false);
  const localTimer = useRef<number | null>(null);
  const syncTimer = useRef<number | null>(null);
  const autosaveNotBeforeRef = useRef(0);
  const retryTimer = useRef<number | null>(null);

  const dispatch = useCallback((event: Parameters<typeof reduceSync>[1]) => {
    // Los callbacks de red y de salida deben ver el estado nuevo incluso
    // antes de que React procese el siguiente render.
    const next = reduceSync(machineRef.current, event);
    machineRef.current = next;
    setMachine(next);
  }, []);

  const editor = useEditor({
    extensions: [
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
              types: ["paragraph"],
              attributes: {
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
      ManuscriptSearchHighlights,
    ],
    content,
    // El editor se inicializa en el cliente: sin esta opción, Next.js
    // intentaría renderizarlo en el servidor y la hidratación no coincidiría.
    immediatelyRender: false,
    // No aceptar ediciones hasta terminar de leer el borrador local.
    editable: false,
    editorProps: {
      transformPastedHTML(html) {
        const doc = new DOMParser().parseFromString(html, "text/html");
        for (const item of doc.querySelectorAll("script,style,meta,link,iframe,object,embed"))
          item.remove();
        for (const el of doc.body.querySelectorAll("*")) {
          if (el.namespaceURI !== "http://www.w3.org/1999/xhtml") {
            el.remove();
            continue;
          }

          if (el.hasAttribute("style")) {
            const s = (el as HTMLElement).style;
            const keep = [
              "font-weight",
              "font-style",
              "text-decoration",
              "text-decoration-line",
            ].map((k) => [k, s.getPropertyValue(k)] as const);
            el.removeAttribute("style");
            for (const [key, value] of keep) if (value) s.setProperty(key, value);
          }
          el.removeAttribute("class");
        }
        return doc.body.innerHTML;
      },
      handleDOMEvents: {
        // ProseMirror restaura la selección 20 ms después de recibir foco.
        // Sincronizamos primero el rango visible si selectionchange aún no llegó.
        focus: (view) => {
          window.setTimeout(() => sincronizarSeleccionVisible(view), 20);
          return false;
        },
        keyup: (view, event) => {
          if (event.shiftKey && event.key.startsWith("Arrow")) {
            sincronizarSeleccionVisible(view);
          }
          return false;
        },
      },
      attributes: {
        // ProseMirror es un campo de texto editable: sin nombre accesible, un
        // lector de pantalla anuncia «grupo editable» y no dice qué es.
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": `Manuscrito de la sección «${sectionTitle}»`,
        spellcheck: "false",
        ...(canEdit ? {} : { "aria-readonly": "true" }),
      },
    },
    onUpdate: ({ editor: current }) => {
      latestContentRef.current = JSON.stringify(current.getJSON());
      if (proofreadingIssuesRef.current) setProofreadingStale(true);
      if (!canEdit) {
        return;
      }

      localVersionRef.current += 1;
      savedVersions.delete(sectionId);
      dispatch({ type: "edit" });
    },
  });

  useEffect(() => {
    if (!editor || !findingRange) return;

    if (findingRange.version !== version) return;

    const { start, end } = findingRange;
    const timer = window.setTimeout(() => {
      const documentSize = editor.state.doc.content.size;

      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 1 ||
        end <= start ||
        end > documentSize
      ) {
        setFindingNavigationNotice(
          "No se pudo seleccionar el fragmento porque su posición ya no coincide con el manuscrito.",
        );
        return;
      }

      editor.chain().focus().setTextSelection({ from: start, to: end }).scrollIntoView().run();
      setFindingNavigationNotice(null);
    }, 180);

    return () => window.clearTimeout(timer);
  }, [editor, findingRange, version]);

  useManuscriptPosition(editor, draftReady, userId, bookId, sectionId);
  const liveStats = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            imageSelected: current.isActive("image"),
            ...localCounts(current),
          }
        : null,
  });

  useEffect(() => {
    const search = (event: Event): void => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "string" || !editor) return;
      const query = event.detail;
      rememberSearchHighlight(window.location.pathname, query);
      editor.view.dispatch(editor.state.tr.setMeta(manuscriptSearchPluginKey, query));
      const matches: Array<{ from: number; to: number }> = [];
      editor.state.doc.descendants((node, position) => {
        if (node.isTextblock) {
          const text = node.textBetween(0, node.content.size, "\n", "\ufffc");
          for (const match of textMatches(text, query))
            matches.push({ from: position + 1 + match.from, to: position + 1 + match.to });
          return false;
        }
      });
      const previous = searchPosition.current;
      let index =
        previous.query === query ? matches.findIndex((match) => match.from > previous.from) : 0;
      if (index < 0) index = 0;
      const selected = matches[index];
      if (selected) {
        editor.chain().focus().setTextSelection(selected).scrollIntoView().run();
        searchPosition.current = { query, from: selected.from };
      }
      window.dispatchEvent(
        new CustomEvent("studio-search-result", {
          detail: selected
            ? `${index + 1} de ${matches.length} en este capítulo`
            : "Sin coincidencias en este capítulo",
        }),
      );
    };
    const highlight = (event: Event): void => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "string" || !editor) return;
      editor.view.dispatch(editor.state.tr.setMeta(manuscriptSearchPluginKey, event.detail));
    };
    const escape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || document.querySelector("dialog[open]"))
        return;
      if (event.key === "Escape") setFocused(false);
      if (
        event.key === "F8" &&
        !event.repeat &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        setFocused((current) => !(current ?? preferences.focusMode));
        editor?.commands.focus();
      }
    };
    window.addEventListener("studio-search", search);
    window.addEventListener("studio-search-highlight", highlight);
    window.addEventListener("keydown", escape);
    if (editor) {
      editor.view.dispatch(
        editor.state.tr.setMeta(
          manuscriptSearchPluginKey,
          currentSearchHighlight(window.location.pathname),
        ),
      );
    }
    return () => {
      window.removeEventListener("studio-search", search);
      window.removeEventListener("studio-search-highlight", highlight);
      window.removeEventListener("keydown", escape);
    };
  }, [editor, preferences.focusMode]);

  useEffect(() => {
    if (!editor || !canEdit) return;
    const openNote = (event: Event) => {
      const detail = parseFootnoteEdit((event as CustomEvent<unknown>).detail);
      if (!detail) return;
      const node = editor.state.doc.nodeAt(detail.pos);
      if (node?.type.name !== "footnote" || node.attrs.id !== detail.id) return;
      setDialogo({
        tipo: "nota",
        valor: detail.note,
        noteId: detail.id,
        desde: detail.pos,
        hasta: detail.pos + node.nodeSize,
      });
    };
    const dom = editor.view.dom;
    dom.addEventListener(FOOTNOTE_EDIT_EVENT, openNote);
    return () => dom.removeEventListener(FOOTNOTE_EDIT_EVENT, openNote);
  }, [canEdit, editor]);

  // --- Recuperación del borrador local -------------------------------------

  useEffect(() => {
    if (!editor) return;
    if (!canEdit) {
      editor.setEditable(false, false);
      return;
    }

    // Si el editor no entiende el texto guardado, abre una página en blanco.
    // Escribir en ella borraría el capítulo: se queda en solo lectura.
    if (
      localVersionRef.current === 0 &&
      editor.isEmpty &&
      extractPlainText(initialContentRef.current).length > 0
    ) {
      editor.setEditable(false, false);
      setUnreadable(true);
      return;
    }

    let vivo = true;
    draftReadyRef.current = false;
    // Debe ocultar los controles si cambia la sección o el permiso.
    setDraftReady(false);
    editor.setEditable(false, false);

    const recuperar = async (): Promise<void> => {
      setDraftChoices([]);
      const borradores = await listSectionDrafts(userId, bookId, sectionId);
      if (!vivo || !editor || borradores.length === 0) return;
      let borrador: DraftRecord | null = borradores[0] ?? null;
      if (borradores.length > 1) {
        borrador = await new Promise<DraftRecord | null>((resolve) => {
          draftChoiceResolver.current = resolve;
          setDraftChoices(borradores);
        });
      }
      if (!vivo || !borrador) return;
      selectedDraftKeyRef.current = borrador.key;

      const decision = draftRecoveryDecision(
        borrador,
        initialContentRef.current,
        versionRef.current,
      );
      if (decision === "synced") {
        // El remontaje posterior a un envío puede encontrar el respaldo de
        // ese mismo envío con la versión anterior. No es un conflicto.
        // Tampoco se confirma una edición nueva hecha durante loadDraft.
        if (localVersionRef.current === 0) {
          dispatch({ type: "sync-ok", version: versionRef.current });
          await deleteDraftIfContentMatches(
            userId,
            bookId,
            sectionId,
            borrador.content,
            borrador.key,
          );
          selectedDraftKeyRef.current = null;
        }
        return;
      }
      if (decision === "invalid") {
        dispatch({ type: "sync-error", message: "El borrador de este equipo está dañado." });
        return;
      }

      // El borrador solo se recupera si es más reciente que lo que hay en el
      // servidor. Si el servidor ya está en otra versión, no se descarta
      // ninguna de las dos: se abre el comparador para que la persona
      // decida. Antes el borrador se perdía en silencio y el siguiente
      // autoguardado lo sobrescribía.
      if (decision === "conflict") {
        setBorradorLocal(borrador.content);
        setConflict({
          serverVersion: versionRef.current,
          serverContent: JSON.stringify(editor.getJSON() as TiptapDocument),
          serverTitle: sectionTitleRef.current,
          serverAuthor: null,
        });
        dispatch({ type: "sync-conflict" });
        return;
      }

      // Un borrador corrupto no rompe la página: se avisa y se sigue con la
      // versión del servidor.
      try {
        editor.commands.setContent(JSON.parse(borrador.content) as TiptapDocument);
      } catch {
        setRecovered(false);
        dispatch({ type: "sync-error", message: "El borrador de este equipo está dañado." });
        return;
      }

      localVersionRef.current = Math.max(localVersionRef.current, borrador.localVersion);
      dispatch({ type: "recovered" });
      setRecovered(true);
    };

    void recuperar()
      .then(() => {
        if (!vivo) return;
        draftReadyRef.current = true;
        editor.setEditable(true, false);
        setDraftReady(true);
      })
      .catch(() => {
        if (!vivo) return;
        dispatch({
          type: "sync-error",
          message:
            "No se pudo leer el borrador de este equipo. Recarga la página para intentarlo de nuevo.",
        });
      });

    return () => {
      vivo = false;
      draftReadyRef.current = false;
      draftChoiceResolver.current?.(null);
      draftChoiceResolver.current = null;
    };
  }, [bookId, canEdit, dispatch, editor, sectionId, userId]);

  // --- Guardado local ------------------------------------------------------

  const guardarLocal = useCallback(async () => {
    const editorActual = editor;

    if (!editorActual) {
      return;
    }

    const contenido = JSON.stringify(editorActual.getJSON());
    const registro: DraftRecord = {
      ...draftIdentity(),
      userId,
      bookId,
      sectionId,
      baseVersion: versionRef.current,
      localVersion: localVersionRef.current,
      content: contenido,
      updatedAt: new Date().toISOString(),
      syncState: "local",
      serverVersion: versionRef.current,
    };

    const persisted = await saveDraft(registro);
    if (registro.localVersion === localVersionRef.current) {
      dispatch({ type: "local-saved", persisted });
    }
  }, [bookId, dispatch, draftIdentity, editor, sectionId, userId]);

  // --- Sincronización con el servidor --------------------------------------

  const sincronizar = useCallback(
    async (intent: "manual" | "autosave", forzar = false) => {
      const editorActual = editor;
      const estado = machineRef.current;

      if (!editorActual || !canEdit || !draftReadyRef.current) {
        return;
      }

      const remaining = autosaveNotBeforeRef.current - Date.now();
      if (intent === "autosave" && remaining > 0) {
        dispatch({ type: "sync-throttled", retryAfterMs: remaining });
        return;
      }

      // Escribir cambia el estado visual a «local» durante un envío. La
      // exclusión depende de la petición real, no de ese estado visual.
      if (requestInFlightRef.current) {
        if (intent === "manual") flushAfterRequestRef.current = true;
        return;
      }

      if (!forzar && estado.state === "conflict") {
        return;
      }

      if (!navigator.onLine) {
        dispatch({ type: "sync-offline" });
        return;
      }

      requestInFlightRef.current = true;
      const peticion = requestRef.current + 1;
      requestRef.current = peticion;

      const versionLocalAlEnviar = localVersionRef.current;
      const versionEsperada = versionRef.current + 1;
      let confirmada = false;
      expectOwnVersion(sectionId, versionEsperada);

      dispatch({ type: "sync-start" });

      const formData = new FormData();
      formData.set("sectionId", sectionId);
      formData.set("version", String(versionRef.current));
      const contenidoAlEnviar = latestContentRef.current;
      const ownDraftKey = draftIdentity().key;
      const selectedDraftKey = selectedDraftKeyRef.current;
      formData.set("content", contenidoAlEnviar);
      formData.set("intent", intent);

      if (forzar) {
        formData.set("force", "on");
      }

      try {
        const resultado = await saveSectionAction({ status: "idle" }, formData);

        // Una respuesta más antigua que otra ya aplicada se ignora: si no,
        // una versión vieja podría dejar el editor como «guardado» cuando ya
        // no lo está.
        if (peticion !== requestRef.current) {
          return;
        }

        if (resultado.conflict) {
          setConflict(resultado.conflict);
          dispatch({ type: "sync-conflict" });
          return;
        }

        if (resultado.status === "error") {
          dispatch({ type: "sync-error", message: resultado.message });
          return;
        }

        if (resultado.throttled) {
          // El servidor ha pospuesto el guardado: el texto sigue pendiente.
          const retryAfterMs = resultado.retryAfterMs ?? AUTOSAVE_MIN_INTERVAL_MS;
          autosaveNotBeforeRef.current = Date.now() + retryAfterMs;
          dispatch({ type: "sync-throttled", retryAfterMs });
          return;
        }

        if (resultado.analysisTaskId) {
          pendingScanRef.current = resultado.analysisTaskId;
          if (intent === "manual") runPendingScan();
        }

        autosaveNotBeforeRef.current = 0;
        const versionGuardada = resultado.savedVersion ?? versionRef.current;
        versionRef.current = versionGuardada;
        expectOwnVersion(sectionId, versionGuardada);
        confirmada = versionGuardada === versionEsperada;

        // Si se ha escrito mientras la petición estaba en curso, lo guardado
        // es una versión anterior: el texto nuevo sigue pendiente.
        if (localVersionRef.current !== versionLocalAlEnviar) {
          dispatch({ type: "edit" });
        } else {
          savedVersions.set(sectionId, versionGuardada);
          dispatch({ type: "sync-ok", version: versionGuardada });
          await deleteDraftIfContentMatches(
            userId,
            bookId,
            sectionId,
            contenidoAlEnviar,
            ownDraftKey,
            versionLocalAlEnviar,
          );
          if (selectedDraftKey && selectedDraftKey !== ownDraftKey) {
            await deleteDraftIfContentMatches(
              userId,
              bookId,
              sectionId,
              contenidoAlEnviar,
              selectedDraftKey,
            );
          }
          // No se refresca la ruta aquí: la acción ya la revalida. La versión
          // que llega con ese refresco está anotada como propia y no
          // reconstruye el editor.
        }
      } catch (error) {
        if (peticion !== requestRef.current) {
          return;
        }

        // El servidor respondió, pero la sesión ya no vale: reintentar no sirve.
        // El texto sigue en el borrador de este equipo.
        if (error instanceof Error && error.message === SESSION_REQUIRED_MESSAGE) {
          dispatch({ type: "sync-error", message: SESSION_REQUIRED_MESSAGE });
          return;
        }

        dispatch({ type: "sync-offline" });
      } finally {
        if (!confirmada) forgetOwnVersion(sectionId, versionEsperada);
        requestInFlightRef.current = false;
        if (flushAfterRequestRef.current && peticion === requestRef.current) {
          flushAfterRequestRef.current = false;
          flushPendingRef.current();
        }
      }
    },
    [bookId, canEdit, dispatch, draftIdentity, editor, runPendingScan, sectionId, userId],
  );

  // --- Programación de las tareas ------------------------------------------

  const programarSincronizacion = useCallback(
    (ms: number) => {
      if (syncTimer.current !== null) {
        window.clearTimeout(syncTimer.current);
      }

      syncTimer.current = window.setTimeout(
        () => {
          syncTimer.current = null;

          if (shouldSync(machineRef.current)) {
            void sincronizar("autosave");
          }
        },
        Math.max(ms, autosaveNotBeforeRef.current - Date.now()),
      );
    },
    [sincronizar],
  );

  const programarReintento = useCallback(() => {
    const espera = machineRef.current.retryInMs;

    if (espera === null) {
      return;
    }

    if (retryTimer.current !== null) {
      window.clearTimeout(retryTimer.current);
    }

    retryTimer.current = window.setTimeout(() => {
      retryTimer.current = null;

      if (shouldSync(machineRef.current)) {
        void sincronizar("autosave");
      }
    }, espera);
  }, [sincronizar]);

  // Cada cambio programa el guardado local y la sincronización.
  useEffect(() => {
    if (!canEdit || !hasUnsavedWork(machine)) {
      return;
    }

    if (localTimer.current !== null) {
      window.clearTimeout(localTimer.current);
    }

    localTimer.current = window.setTimeout(() => {
      localTimer.current = null;
      void guardarLocal();
    }, LOCAL_SAVE_DEBOUNCE_MS);

    programarSincronizacion(SERVER_SYNC_DEBOUNCE_MS);
  }, [canEdit, guardarLocal, machine, programarSincronizacion]);

  // Reintento con espera creciente cuando el servidor falla.
  useEffect(() => {
    if (machine.state === "error" || machine.state === "offline") {
      programarReintento();
    }
  }, [machine, programarReintento]);

  // Conexión: se detecta con los eventos del navegador.
  useEffect(() => {
    const actualizar = (): void => setOnline(navigator.onLine);

    actualizar();

    const alPerder = (): void => {
      setOnline(false);
      dispatch({ type: "sync-offline" });
    };

    const alRecuperar = (): void => {
      setOnline(true);

      if (shouldSync(machineRef.current)) {
        void sincronizar("autosave");
      }
    };

    window.addEventListener("online", alRecuperar);
    window.addEventListener("offline", alPerder);

    return () => {
      window.removeEventListener("online", alRecuperar);
      window.removeEventListener("offline", alPerder);
    };
  }, [dispatch, sincronizar]);

  // Conserva una instantánea antes de abandonar la página, incluso durante un envío.
  useEffect(() => {
    flushPendingRef.current = () => {
      if (!canEdit || !hasUnsavedWork(machineRef.current)) return;
      void saveDraft({
        ...draftIdentity(),
        userId,
        bookId,
        sectionId,
        baseVersion: versionRef.current,
        serverVersion: versionRef.current,
        localVersion: localVersionRef.current,
        content: latestContentRef.current,
        updatedAt: new Date().toISOString(),
        syncState: "local",
      });
      if (requestInFlightRef.current) {
        flushAfterRequestRef.current = true;
      } else if (machineRef.current.state !== "conflict") {
        void sincronizar("manual");
      }
    };
  }, [bookId, canEdit, draftIdentity, sectionId, sincronizar, userId]);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState !== "hidden") return;
      flushPendingRef.current();
      runPendingScan();
    };
    const onExit = () => {
      if (document.visibilityState !== "hidden") flushPendingRef.current();
    };
    window.addEventListener("pagehide", onExit);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", onExit);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [runPendingScan]);

  // Limpieza de los temporizadores al desmontar.
  useEffect(
    () => () => {
      flushPendingRef.current();
      runPendingScan();
      if (localTimer.current !== null) {
        window.clearTimeout(localTimer.current);
      }

      if (syncTimer.current !== null) {
        window.clearTimeout(syncTimer.current);
      }

      if (retryTimer.current !== null) {
        window.clearTimeout(retryTimer.current);
      }
    },
    [runPendingScan],
  );

  useEffect(() => {
    applyWritingPreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    let waiting = false;
    let disposed = false;
    async function beforeLink(e: MouseEvent) {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        !(e.target instanceof Element)
      )
        return;
      const link = e.target.closest("a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target ||
        link.download ||
        link.origin !== location.origin ||
        link.pathname === location.pathname ||
        !hasUnsavedWork(machineRef.current)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (waiting) return;
      waiting = true;
      try {
        await sincronizar("manual");
        if (!disposed && !hasUnsavedWork(machineRef.current) && link.isConnected) link.click();
      } finally {
        waiting = false;
      }
    }
    document.addEventListener("click", beforeLink, true);
    return () => {
      disposed = true;
      document.removeEventListener("click", beforeLink, true);
    };
  }, [sincronizar]);
  // Aviso al cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!hasUnsavedWork(machine)) {
      return;
    }

    const warn = (event: BeforeUnloadEvent) => {
      flushPendingRef.current();
      event.returnValue = true;
      event.preventDefault();
    };

    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);
  }, [machine]);

  // Atajos de teclado: guardar con Ctrl/Cmd+S, sin que el navegador abra
  // el diálogo de «guardar página».
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") {
        return;
      }

      event.preventDefault();
      void sincronizar("manual");
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sincronizar]);

  const dictionaryKey = "escribiendo:dictionary:" + userId + ":" + bookId;
  const [dictionary, setDictionary] = useState<string[]>([]);
  const [dictionaryNotice, setDictionaryNotice] = useState("");
  const readDictionary = () => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(dictionaryKey) ?? "[]");
      return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === "string") : [];
    } catch {
      return dictionary;
    }
  };
  const storeDictionary = (items: string[]) => {
    setDictionary(items);
    try {
      localStorage.setItem(dictionaryKey, JSON.stringify(items));
      setDictionaryNotice("");
    } catch {
      setDictionaryNotice("Solo se recordará en esta pestaña.");
    }
  };
  const [nameAlerts, setNameAlerts] = useState<string[]>([]);
  const queue = useRef(Promise.resolve());
  const pendingKey = dictionaryKey + ":pending";
  const syncWords = (items?: string[]) => {
    const before = readDictionary();
    const changes = (from: string[], to: string[]) => to.filter((s) => !from.includes(s));
    let add: string[] = [],
      remove: string[] = [];
    try {
      const pending = JSON.parse(localStorage.getItem(pendingKey) ?? "null");
      if (pending) {
        add = pending.add;
        remove = pending.remove;
      } else if (!localStorage.getItem(dictionaryKey + ":migrated")) add = before;
    } catch {
      add = before;
    }
    if (items) {
      add = [...new Set([...add, ...changes(before, items)])].filter((s) => items.includes(s));
      remove = [...new Set([...remove, ...changes(items, before)])].filter(
        (s) => !items.includes(s),
      );
      storeDictionary(items);
    }
    const request = JSON.stringify({ add, remove });
    try {
      localStorage.setItem(pendingKey, request);
    } catch {
      /* almacenamiento deshabilitado */
    }
    let names: string[] = [];
    queue.current = queue.current.then(async () => {
      try {
        const result = await syncBookWords(bookId, add, remove);
        names = result.names;
        if (localStorage.getItem(pendingKey) === request) {
          storeDictionary(result.dictionary);
          localStorage.setItem(dictionaryKey + ":migrated", "1");
          localStorage.removeItem(pendingKey);
        }
      } catch {
        setDictionaryNotice("Diccionario local. Se intentará sincronizar en la próxima revisión.");
      }
    });
    return queue.current.then(() => names);
  };
  const remember = (issue: ProofreadingIssue) => {
    const items = Array.from(new Set([...readDictionary(), issue.original]));
    void syncWords(items);
    const rest =
      proofreadingIssuesRef.current?.filter(
        (i) => i.rule !== "common-typo" || i.original !== issue.original,
      ) ?? [];
    proofreadingIssuesRef.current = rest;
    setProofreadingIssues(rest);
  };
  const currentWords = liveStats?.words ?? wordCount;

  const revisarTextoLocal = async (): Promise<void> => {
    if (!editor || !linguisticEngineRef.current) return;
    const requestId = ++proofreadingRequestRef.current;
    const documentAtStart = editor.state.doc;
    const documentSnapshot = documentAtStart.toJSON() as TiptapDocument;
    setProofreadingLoading(true);
    setProofreadingError(null);
    setProofreadingIssues([]);
    proofreadingIssuesRef.current = [];

    try {
      const namesRequest = syncWords();
      const results = await analyzeLocalSection(
        linguisticEngineRef.current,
        {
          bookId,
          sectionId,
          sectionTitle: sectionTitleRef.current,
          contentVersion: Math.max(1, versionRef.current),
          document: documentSnapshot,
        },
        {
          enabledByRuleId: readWritingPreferences().editorialRulesEnabled,
          previousFindings: Array.from(findingStatusesRef.current, ([id, status]) => ({
            id,
            status,
          })),
        },
      );

      const names = await Promise.race([
        namesRequest,
        new Promise<string[]>((resolve) => window.setTimeout(() => resolve([]), 1500)),
      ]);
      if (
        requestId !== proofreadingRequestRef.current ||
        editor.isDestroyed ||
        !editor.state.doc.eq(documentAtStart)
      ) {
        return;
      }

      const saved = readDictionary();
      setDictionary(saved);
      const known = new Set([...saved, ...names.flatMap((n) => n.split(/\s+/))]);
      const tokens = new Set(documentAtStart.textContent.match(/\p{Lu}[\p{L}\p{M}]+/gu) ?? []);
      const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      const indexed = new Map(names.filter((n) => !n.includes(" ")).map((n) => [normalize(n), n]));
      setNameAlerts(
        [...tokens]
          .filter((t) => !known.has(t) && indexed.has(normalize(t)))
          .slice(0, 10)
          .map((t) => t + " → " + indexed.get(normalize(t))),
      );
      const issues = results
        .filter((i) => i.rule !== "common-typo" || !known.has(i.original))
        .slice(0, 100);
      proofreadingIssuesRef.current = issues;
      setProofreadingIssues(issues);
      setProofreadingStale(false);
      setProofreadingApplied(0);
    } catch {
      if (requestId === proofreadingRequestRef.current) {
        setProofreadingError("No se pudo analizar este borrador localmente. Vuelve a intentarlo.");
      }
    } finally {
      if (requestId === proofreadingRequestRef.current) setProofreadingLoading(false);
    }
  };

  const descartarRevisionLocal = (): void => {
    proofreadingRequestRef.current += 1;
    proofreadingIssuesRef.current = null;
    setProofreadingIssues(null);
    setProofreadingStale(false);
    setProofreadingLoading(false);
    setProofreadingError(null);
  };

  const ignorarCorreccion = (issueId: string): void => {
    findingStatusesRef.current.set(issueId, "ignored");
    const next = proofreadingIssuesRef.current?.filter((issue) => issue.id !== issueId) ?? null;
    proofreadingIssuesRef.current = next;
    setProofreadingIssues(next);
  };

  const aplicarCorreccion = (issue: ProofreadingIssue): void => {
    if (!editor || proofreadingStale) return;
    const currentText = editor.state.doc.textBetween(issue.from, issue.to, "\n", "\ufffc");
    if (currentText !== issue.original) {
      void revisarTextoLocal();
      return;
    }

    const transaction = editor.state.tr.insertText(issue.suggestion, issue.from, issue.to);
    editor.view.dispatch(transaction);
    editor.commands.focus();
    const shift = issue.suggestion.length - issue.original.length;
    const next =
      proofreadingIssuesRef.current
        ?.filter((candidate) => candidate.id !== issue.id)
        .flatMap((candidate) => {
          if (candidate.from >= issue.to) {
            return [{ ...candidate, from: candidate.from + shift, to: candidate.to + shift }];
          }
          return candidate.to <= issue.from ? [candidate] : [];
        }) ?? [];
    proofreadingIssuesRef.current = next;
    setProofreadingIssues(next);
    setProofreadingApplied((count) => count + 1);
    setProofreadingStale(false);
  };

  const abrirEnlace = (): void => {
    if (!editor) {
      return;
    }

    let anterior: unknown = editor.getAttributes("link").href;
    const seleccion = window.getSelection();
    let desde = editor.state.selection.from;
    let hasta = editor.state.selection.to;

    // El evento selectionchange puede llegar después del clic en la barra.
    // Leer la selección visible evita guardar solo la marca del cursor cuando
    // ProseMirror todavía no ha sincronizado el rango seleccionado.
    if (
      seleccion &&
      !seleccion.isCollapsed &&
      seleccion.anchorNode &&
      seleccion.focusNode &&
      editor.view.dom.contains(seleccion.anchorNode) &&
      editor.view.dom.contains(seleccion.focusNode)
    ) {
      try {
        const ancla = editor.view.posAtDOM(seleccion.anchorNode, seleccion.anchorOffset);
        const foco = editor.view.posAtDOM(seleccion.focusNode, seleccion.focusOffset);
        desde = Math.min(ancla, foco);
        hasta = Math.max(ancla, foco);
      } catch {
        // Un nodo reemplazado durante la selección puede dejar de ser válido.
        // En ese caso se conserva la última selección conocida por el editor.
      }
    }

    // Si la selección visible cambió antes que el estado, no arrastrar
    // la dirección del enlace que estaba bajo el cursor anterior.
    if (desde < hasta) {
      const urls = new Set<string>();
      editor.state.doc.nodesBetween(desde, hasta, (node) => {
        if (!node.isText) return;
        const url = node.marks.find((mark) => mark.type.name === "link")?.attrs.href;
        urls.add(typeof url === "string" ? url : "");
      });
      anterior = urls.size === 1 ? urls.values().next().value : "";
    }
    setDialogo({
      tipo: "enlace",
      valor: typeof anterior === "string" ? anterior : "",
      desde,
      hasta,
    });
  };

  const abrirNota = (): void => {
    if (!editor) {
      return;
    }

    setDialogo({
      tipo: "nota",
      valor: "",
      desde: editor.state.selection.from,
      hasta: editor.state.selection.to,
    });
  };

  const abrirNotaMargen = (): void => {
    if (!editor) {
      return;
    }

    setDialogo({
      tipo: "margen",
      valor: "",
      desde: editor.state.selection.from,
      hasta: editor.state.selection.to,
    });
  };

  const abrirGlosario = (): void => {
    if (!editor) {
      return;
    }

    setDialogo({
      tipo: "glosario",
      valor: "",
      desde: editor.state.selection.from,
      hasta: editor.state.selection.to,
    });
  };

  const abrirReferencia = (): void => {
    if (!editor) {
      return;
    }

    setDialogo({
      tipo: "referencia",
      valor: "",
      desde: editor.state.selection.from,
      hasta: editor.state.selection.to,
    });
  };

  const mensaje = statusMessage(machine);
  const sincronizando = machine.state === "syncing";

  return (
    <div className={`studio-editor-body ${focused ? "is-focused" : ""}`}>
      {unreadable ? (
        <p className="alert alert-error" role="alert">
          No se ha podido mostrar el texto de esta sección. Sigue guardado y la edición está
          bloqueada para no borrarlo. Abre el historial y restaura una versión anterior.
        </p>
      ) : null}
      {findingNavigationMessage ? (
        <p className="alert" role="status">
          {findingNavigationMessage}
        </p>
      ) : null}
      {canEdit && draftReady && isPart && !unreadable && editor && (
        <PartOpening editor={editor} title={sectionTitle} />
      )}
      {canEdit && draftReady ? (
        <EditorToolbar
          editor={editor}
          onLink={abrirEnlace}
          onFootnote={abrirNota}
          onMarginNote={abrirNotaMargen}
          onGlossaryTerm={abrirGlosario}
          onCrossReference={abrirReferencia}
          onImage={() => {
            setImageToolsOpen(true);
            picker.current?.click();
          }}
          onLibrary={() => setImageToolsOpen((v) => !v)}
          onProofread={revisarTextoLocal}
        />
      ) : null}

      {canEdit && proofreadingIssues !== null ? (
        <section className="local-proofreader" aria-labelledby="local-proofreader-heading">
          <header className="local-proofreader__header">
            <div>
              <h2 id="local-proofreader-heading">Corrector local</h2>
              <p>Revisión en español · Tú decides qué aplicar.</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={descartarRevisionLocal}
              aria-label="Cerrar corrector local"
            >
              Cerrar
            </button>
          </header>
          {editor && <ContinuityPanel editor={editor} title={sectionTitle} sectionId={sectionId} />}
          {nameAlerts.length > 0 && (
            <details>
              <summary>Variantes de nombres de personajes ({nameAlerts.length})</summary>
              {nameAlerts.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </details>
          )}
          {dictionaryNotice && <p role="status">{dictionaryNotice}</p>}
          {dictionary.length > 0 && (
            <details>
              <summary>Diccionario de este libro ({dictionary.length})</summary>
              {dictionary.map((term) => (
                <button
                  key={term}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={"Quitar " + term}
                  onClick={() => {
                    void syncWords(dictionary.filter((t) => t !== term));
                    setProofreadingStale(true);
                  }}
                >
                  {term} ×
                </button>
              ))}
            </details>
          )}
          {proofreadingStale ? (
            <div className="local-proofreader__notice" role="status">
              El texto cambió después de la revisión. Vuelve a revisar antes de aplicar propuestas.
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={revisarTextoLocal}
              >
                Revisar de nuevo
              </button>
            </div>
          ) : null}
          {proofreadingLoading ? (
            <p className="local-proofreader__summary" role="status">
              Analizando este borrador en el navegador…
            </p>
          ) : null}
          {proofreadingError ? (
            <p className="local-proofreader__notice" role="alert">
              {proofreadingError}
            </p>
          ) : null}
          {!proofreadingLoading && !proofreadingError && proofreadingIssues.length ? (
            <>
              <p className="local-proofreader__summary" aria-live="polite">
                {proofreadingIssues.length} propuesta{proofreadingIssues.length === 1 ? "" : "s"}{" "}
                por revisar
                {proofreadingApplied
                  ? ` · ${proofreadingApplied} aplicada${proofreadingApplied === 1 ? "" : "s"}`
                  : ""}
                .
              </p>
              <ul className="local-proofreader__list">
                {proofreadingIssues.map((issue) => (
                  <li key={issue.id} className="local-proofreader__item">
                    <div className="local-proofreader__suggestion">
                      <del>{issue.original}</del>
                      <span aria-hidden="true">→</span>
                      <strong>{issue.suggestion}</strong>
                    </div>
                    <p>{issue.explanation}</p>
                    <div className="local-proofreader__actions">
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        disabled={proofreadingStale}
                        onClick={() =>
                          editor
                            ?.chain()
                            .focus()
                            .setTextSelection({ from: issue.from, to: issue.to })
                            .scrollIntoView()
                            .run()
                        }
                      >
                        Ver en texto
                      </button>
                      {issue.rule === "common-typo" && /^[\p{L}\p{M}]+$/u.test(issue.original) && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={proofreadingStale}
                          onClick={() => remember(issue)}
                        >
                          Recordar palabra
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={proofreadingStale}
                        onClick={() => aplicarCorreccion(issue)}
                      >
                        Aplicar
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={proofreadingStale}
                        onClick={() => ignorarCorreccion(issue.id)}
                      >
                        Ignorar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {!proofreadingLoading && !proofreadingError && !proofreadingIssues.length ? (
            <p className="local-proofreader__summary" role="status">
              No se encontraron problemas cubiertos por las reglas locales. Esto no garantiza que el
              texto esté libre de errores.
              {proofreadingApplied
                ? ` Has aplicado ${proofreadingApplied} corrección${proofreadingApplied === 1 ? "" : "es"}.`
                : ""}
            </p>
          ) : null}
        </section>
      ) : null}

      {canEdit ? (
        <SectionImageControls
          picker={picker}
          close={() => setImageToolsOpen(false)}
          open={imageToolsOpen || !!liveStats?.imageSelected}
          show={() => setImageToolsOpen(true)}
          editor={editor}
          bookId={bookId}
          assets={assets}
          onAssetRegistered={(asset) => {
            setAssets((current) =>
              current.some((item) => item.id === asset.id) ? current : [...current, asset],
            );
          }}
        />
      ) : null}

      {dialogo?.tipo === "enlace" ? (
        <Dialog
          abierto
          titulo="Enlace"
          descripcion="Se puede apuntar a una página web, a un correo o a un teléfono. Un esquema distinto no se guarda, porque el archivo exportado se abre en el equipo de quien lo recibe."
          onCerrar={() => setDialogo(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();

              if (!editor) {
                return;
              }

              const limpio = dialogo.valor.trim();

              if (limpio && !esEnlaceSeguro(limpio)) return;
              const selection = editor
                .chain()
                .focus()
                .setTextSelection({ from: dialogo.desde, to: dialogo.hasta });
              // Una selección explícita solo afecta al fragmento marcado.
              if (dialogo.desde === dialogo.hasta) selection.extendMarkRange("link");
              if (limpio) selection.setLink({ href: limpio }).run();
              else selection.unsetLink().run();
              setDialogo(null);
            }}
          >
            <div>
              <label className="field-label" htmlFor="campo-enlace">
                Dirección del enlace
              </label>
              <input
                id="campo-enlace"
                name="href"
                className="field-input"
                value={dialogo.valor}
                placeholder="https://ejemplo.test/libro"
                onChange={(evento) => setDialogo({ ...dialogo, valor: evento.target.value })}
              />
              {dialogo.valor.trim().length > 0 && !esEnlaceSeguro(dialogo.valor.trim()) ? (
                <p className="field-error" role="alert">
                  Ese esquema no se admite. Usa http, https, mailto, tel o una ruta interna.
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDialogo(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Guardar enlace
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}

      {dialogo?.tipo === "nota" ? (
        <Dialog
          abierto
          titulo="Nota al pie"
          descripcion="La nota aparece al pie de la página y se numera sola, en orden de lectura."
          onCerrar={() => setDialogo(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();

              if (!editor) {
                return;
              }

              const nota = dialogo.valor.trim();

              if (nota.length === 0 || nota.length > MAX_FOOTNOTE_LENGTH) {
                return;
              }

              if (dialogo.noteId) {
                const node = editor.state.doc.nodeAt(dialogo.desde);
                if (node?.type.name !== "footnote" || node.attrs.id !== dialogo.noteId) return;
                editor
                  .chain()
                  .focus()
                  .setNodeSelection(dialogo.desde)
                  .updateEditorialFootnote({ note: nota })
                  .run();
                setDialogo(null);
                return;
              }
              const id = globalThis.crypto.randomUUID();

              editor
                .chain()
                .focus()
                .setTextSelection({ from: dialogo.desde, to: dialogo.hasta })
                .insertContentAt(dialogo.hasta, {
                  type: "footnote",
                  attrs: { id, note: nota },
                })
                .run();
              setDialogo(null);
            }}
          >
            <div>
              <label className="field-label" htmlFor="campo-nota">
                Texto de la nota
              </label>
              <textarea
                id="campo-nota"
                name="note"
                className="field-input min-h-28"
                maxLength={MAX_FOOTNOTE_LENGTH}
                value={dialogo.valor}
                onChange={(evento) => setDialogo({ ...dialogo, valor: evento.target.value })}
              />
              <p className="field-hint">
                {dialogo.valor.length} de {MAX_FOOTNOTE_LENGTH} caracteres.
              </p>
              {dialogo.valor.trim().length > MAX_FOOTNOTE_LENGTH ? (
                <p className="field-error" role="alert">
                  La nota no puede superar los {MAX_FOOTNOTE_LENGTH} caracteres.
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDialogo(null)}
              >
                Cancelar
              </button>
              {dialogo.noteId ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    if (!editor) return;
                    const node = editor.state.doc.nodeAt(dialogo.desde);
                    if (node?.type.name !== "footnote" || node.attrs.id !== dialogo.noteId) return;
                    editor
                      .chain()
                      .focus()
                      .deleteRange({ from: dialogo.desde, to: dialogo.desde + node.nodeSize })
                      .run();
                    setDialogo(null);
                  }}
                >
                  Eliminar nota
                </button>
              ) : null}
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={
                  dialogo.valor.trim().length === 0 ||
                  dialogo.valor.trim().length > MAX_FOOTNOTE_LENGTH
                }
              >
                {dialogo.noteId ? "Guardar nota" : "Insertar nota"}
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}

      {dialogo?.tipo === "margen" ? (
        <Dialog
          abierto
          titulo="Nota al margen"
          descripcion="Se compone en la columna exterior, anclada al párrafo donde la insertas."
          onCerrar={() => setDialogo(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();

              if (!editor) {
                return;
              }

              const nota = dialogo.valor.trim();

              if (nota.length === 0 || nota.length > MAX_FOOTNOTE_LENGTH) {
                return;
              }

              const { $from } = editor.state.selection;
              const insertAt =
                $from.depth > 0 ? $from.after($from.depth) : editor.state.selection.to;

              editor
                .chain()
                .focus()
                .insertContentAt(insertAt, {
                  type: "marginNote",
                  content: [{ type: "text", text: nota }],
                })
                .run();
              setDialogo(null);
            }}
          >
            <div>
              <label className="field-label" htmlFor="campo-margen">
                Texto de la nota
              </label>
              <textarea
                id="campo-margen"
                name="margin-note"
                className="field-input min-h-28"
                maxLength={MAX_FOOTNOTE_LENGTH}
                value={dialogo.valor}
                onChange={(evento) => setDialogo({ ...dialogo, valor: evento.target.value })}
              />
              <p className="field-hint">
                {dialogo.valor.length} de {MAX_FOOTNOTE_LENGTH} caracteres.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDialogo(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={
                  dialogo.valor.trim().length === 0 ||
                  dialogo.valor.trim().length > MAX_FOOTNOTE_LENGTH
                }
              >
                Insertar nota
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}

      {dialogo?.tipo === "glosario" ? (
        <Dialog
          abierto
          titulo="Término de glosario"
          descripcion="Selecciona el texto y escribe el término al que corresponde. La definición vive en el glosario del libro."
          onCerrar={() => setDialogo(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();

              if (!editor) {
                return;
              }

              const term = dialogo.valor.trim();

              if (term.length === 0 || term.length > 160 || dialogo.desde === dialogo.hasta) {
                return;
              }

              editor
                .chain()
                .focus()
                .setTextSelection({ from: dialogo.desde, to: dialogo.hasta })
                .setMark("glossaryTerm", { term })
                .run();
              setDialogo(null);
            }}
          >
            <div>
              <label className="field-label" htmlFor="campo-glosario">
                Término
              </label>
              <input
                id="campo-glosario"
                name="term"
                className="field-input"
                maxLength={160}
                value={dialogo.valor}
                onChange={(evento) => setDialogo({ ...dialogo, valor: evento.target.value })}
              />
              <p className="field-hint">
                {dialogo.desde === dialogo.hasta
                  ? "Selecciona primero el texto que quieres marcar."
                  : `${dialogo.valor.length} de 160 caracteres.`}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDialogo(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={dialogo.valor.trim().length === 0 || dialogo.desde === dialogo.hasta}
              >
                Marcar término
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}

      {dialogo?.tipo === "referencia" ? (
        <Dialog
          abierto
          titulo="Referencia cruzada"
          descripcion="Elige la sección de destino y qué debe mostrarse. El folio se calcula al maquetar."
          onCerrar={() => setDialogo(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(evento) => {
              evento.preventDefault();

              if (!editor) {
                return;
              }

              const data = new FormData(evento.currentTarget);
              const targetId = String(data.get("targetId") ?? "");
              const format = data.get("format") === "title" ? "title" : "page";
              const target = sections.find((section) => section.id === targetId);

              if (!targetId) {
                return;
              }

              editor
                .chain()
                .focus()
                .insertCrossReference({
                  targetId,
                  label: target?.title ?? "sección",
                  format,
                })
                .run();
              setDialogo(null);
            }}
          >
            <div>
              <label className="field-label" htmlFor="campo-referencia">
                Sección
              </label>
              <select
                id="campo-referencia"
                name="targetId"
                className="field-input"
                required
                defaultValue=""
              >
                <option value="" disabled>
                  Elige una sección
                </option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="campo-referencia-formato">
                Mostrar
              </label>
              <select
                id="campo-referencia-formato"
                name="format"
                className="field-input"
                defaultValue="page"
              >
                <option value="page">Número de página</option>
                <option value="title">Título de la sección</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDialogo(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Insertar referencia
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}

      <div
        className={`panel manuscript-editor ${canEdit ? "" : "manuscript-editor--readonly"}`}
        data-dirty={hasUnsavedWork(machine) ? "true" : "false"}
        data-sync-state={machine.state}
        aria-busy={canEdit && !draftReady}
      >
        <EditorContent editor={editor} />
      </div>

      {canEdit && !draftReady && draftChoices.length === 0 ? (
        <p role="status">Comprobando el borrador guardado en este equipo…</p>
      ) : null}

      <div className="studio-editor-status">
        {editor && (
          <WritingDesk
            editor={editor}
            bookId={bookId}
            userId={userId}
            sectionId={sectionId}
            words={currentWords}
            focused={focused}
            focus={() => setFocused(!focused)}
          />
        )}
        <span className="studio-word-stats">
          {formatNumber(currentWords)} palabras <i />
          {formatNumber(liveStats?.characters ?? 0)} caracteres <i />
          {readingMinutes(currentWords)} min de lectura
        </span>
        <p className="text-xs text-ink-muted" role="status" aria-live="polite">
          <span className={`studio-save-dot ${machine.state === "synced" ? "is-saved" : ""}`}>
            <StudioIcon name="check" />
          </span>
          {mensaje}
        </p>

        {canEdit ? (
          <button
            type="button"
            className="studio-save-button"
            aria-label="Guardar manuscrito"
            title="Guardar manuscrito (Ctrl/⌘+S)"
            onClick={() => void sincronizar("manual")}
            disabled={sincronizando || !draftReady}
          >
            {sincronizando ? "Guardando…" : "Guardar"}
          </button>
        ) : null}
        <button
          type="button"
          className="studio-focus-button"
          onClick={() => setFocused(!focused)}
          aria-pressed={focused}
          aria-label={focused ? "Salir del modo concentración" : "Ampliar editor"}
          aria-keyshortcuts="F8"
          title="Modo concentración (F8) · Esc para salir"
        >
          <StudioIcon name="expand" />
          <span className="focus-key" aria-hidden="true">
            F8
          </span>
        </button>
      </div>

      {!online ? (
        <p className="alert alert-error" role="alert">
          No hay conexión con la red. Puedes seguir escribiendo: el texto se guarda en este equipo y
          se enviará solo al recuperar la conexión.
        </p>
      ) : null}

      {canEdit && !draftReady && draftChoices.length > 1 ? (
        <section className="panel p-5" aria-label="Borradores locales disponibles">
          <h3>Hay varias versiones guardadas en este equipo</h3>
          <p>
            Elige una para revisarla. Las demás permanecerán guardadas y podrás volver a abrirlas.
            La vista previa muestra texto; la versión conservada incluye su formato y elementos.
          </p>
          {draftChoices.map((draft, index) => (
            <div key={draft.key} className="mt-4">
              <label className="field-label" htmlFor={`local-draft-${index}`}>
                Versión local {index + 1}
              </label>
              <textarea
                id={`local-draft-${index}`}
                className="field-input"
                readOnly
                rows={4}
                value={textoBorrador(draft)}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const resolver = draftChoiceResolver.current;
                  draftChoiceResolver.current = null;
                  setDraftChoices([]);
                  resolver?.(draft);
                }}
              >
                Revisar versión local {index + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const resolver = draftChoiceResolver.current;
              draftChoiceResolver.current = null;
              setDraftChoices([]);
              resolver?.(null);
            }}
          >
            Continuar con el servidor
          </button>
        </section>
      ) : null}

      {recovered ? (
        <p className="alert alert-success" role="status">
          Se ha recuperado el texto que estaba guardado en este equipo.
        </p>
      ) : null}

      {conflict ? (
        <SectionConflictPanel
          conflict={conflict}
          localContent={
            borradorLocal !== null
              ? (JSON.parse(borradorLocal) as TiptapDocument)
              : editor
                ? (editor.getJSON() as TiptapDocument)
                : null
          }
          onKeepLocal={() => {
            // Si el conflicto viene del borrador local, se carga en el editor
            // antes de enviarlo: el servidor no puede recibir lo que el
            // editor todavía no tiene.
            if (borradorLocal !== null && editor) {
              editor.commands.setContent(JSON.parse(borradorLocal) as TiptapDocument);
              localVersionRef.current += 1;
            }

            setBorradorLocal(null);
            setConflict(null);
            void sincronizar("manual", true);
          }}
          onTakeServer={() => {
            const contenidoDescartado = borradorLocal ?? latestContentRef.current;
            const ownDraftKey = draftIdentity().key;
            const selectedDraftKey = selectedDraftKeyRef.current;
            if (!editor) return;
            try {
              editor.commands.setContent(JSON.parse(conflict.serverContent) as TiptapDocument);
            } catch {
              // Si el contenido del servidor está dañado, conservar el borrador.
              return;
            }

            versionRef.current = conflict.serverVersion;
            localVersionRef.current = 0;
            writerIdRef.current = null;
            selectedDraftKeyRef.current = null;
            setBorradorLocal(null);
            setConflict(null);
            dispatch({ type: "sync-ok", version: conflict.serverVersion });
            void deleteDraftIfContentMatches(
              userId,
              bookId,
              sectionId,
              contenidoDescartado,
              ownDraftKey,
            );
            if (selectedDraftKey && selectedDraftKey !== ownDraftKey) {
              void deleteDraftIfContentMatches(
                userId,
                bookId,
                sectionId,
                contenidoDescartado,
                selectedDraftKey,
              );
            }
          }}
        />
      ) : null}

      {canEdit ? (
        <p className="studio-save-help text-xs leading-relaxed text-ink-muted">
          «{sectionTitle}» se guarda de forma explícita. Además, cada cambio se guarda en este
          equipo al momento y se envía al servidor en cuanto dejas de escribir; el historial de
          versiones conserva cada guardado confirmado.
        </p>
      ) : null}
    </div>
  );
}
