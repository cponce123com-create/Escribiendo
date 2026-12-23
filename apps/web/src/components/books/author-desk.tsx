"use client";
import "./author-desk.css";
import { ReviewDesk, CommentsDesk } from "./review-desk";
import { WriterTools, SideReference, type Companion } from "./writer-companion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { complete, move, norm, reviewStyle, scenes } from "@/lib/editor/author";
import { parseTiptapDocument } from "@escribiendo/book-schema";
import { authorNames, chapterIndex } from "@/lib/editor/author-actions";
import { formats, type Format } from "./narrative";
import { useStudioMode } from "@/components/app/studio-mode";

const tabs = [
  "Comandos",
  "Libro",
  "Escenas",
  "Cronología",
  "Hilos",
  "Estilo",
  "Cambios",
  "Comentarios",
  "Banco",
  "Atajos",
] as const;
type Tab = (typeof tabs)[number];
/** Pestañas de análisis: solo en modo avanzado. */
const advancedTabs: readonly Tab[] = ["Escenas", "Cronología", "Hilos", "Estilo"];
const initial = {
  macros: "",
  terms: "De pronto\nPor alguna razón\nSin embargo\nComo si\nEn ese momento\nDe alguna manera",
  level: 20,
  quotes: true,
  suggest: true,
};
const fields = {
  summary: "Sinopsis",
  who: "Protagonista",
  place: "Lugar",
  goal: "Objetivo",
  conflict: "Conflicto",
  date: "Fecha narrativa",
};
type Card = Partial<Record<keyof typeof fields | "state", string>>;
type Thread = { id: string; label: string; start: string; end: string };
type Notes = { cards: Record<string, Card> };
const empty: Notes = { cards: {} };
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function AuthorDesk({
  editor,
  image,
  format,
  userId,
  bookId,
  sectionId,
}: {
  editor: Editor;
  image: () => void;
  format: (kind: Format) => void;
  userId: string;
  bookId: string;
  sectionId: string;
}) {
  const [base, setBase] = useState(() => editor.state.doc);
  const [side, pin] = useState<Companion | null>(null);
  const scope = "escribiendo:autor:" + userId + ":" + bookId;
  const key = scope + ":" + sectionId;
  const [prefs, setPrefs] = useState(() => read(scope, initial));
  const [notes, setNotes] = useState(() => read(key, empty));
  const [threads, setThreads] = useState<Thread[]>(() => read(scope + ":threads", []));
  const [chapters, setChapters] = useState<Awaited<ReturnType<typeof chapterIndex>>>([]);
  const [clipboard, clip] = useState(() => {
    try {
      return !!sessionStorage.getItem(scope + ":scene");
    } catch {
      return false;
    }
  });
  const [notice, notify] = useState("");
  function copyScene(from: number, to: number) {
    try {
      const doc = editor.state.doc.cut(from, to);
      sessionStorage.setItem(scope + ":scene", JSON.stringify(doc.toJSON()));
      clip(true);
      notify("Copia temporal en esta pestaña. Abre el capítulo de destino y elige Añadir copia.");
    } catch {
      notify("No se pudo copiar la escena en este navegador.");
    }
  }
  function clearCopy() {
    try {
      sessionStorage.removeItem(scope + ":scene");
      clip(false);
    } catch {
      notify("No se pudo borrar la copia temporal.");
    }
  }
  function appendScene() {
    if (!editor.isEditable) return;
    try {
      const json = parseTiptapDocument(
        JSON.parse(sessionStorage.getItem(scope + ":scene") ?? "null"),
      );
      const doc = editor.schema.nodeFromJSON(json);
      doc.check();
      doc.descendants((n) => {
        if (
          n.type.name === "image" &&
          !/^https:\/\/res\.cloudinary\.com\//iu.test(String(n.attrs.src))
        )
          throw Error();
      });
      const current = editor.state.doc;
      const vacant =
        current.childCount === 1 &&
        current.firstChild?.type.name === "paragraph" &&
        !current.firstChild.content.size;
      const tr = closeHistory(editor.state.tr);
      if (vacant) tr.replaceWith(0, current.content.size, doc.content);
      else {
        const divider = editor.schema.nodes.horizontalRule?.create();
        if (!divider) throw Error();
        tr.insert(current.content.size, divider);
        tr.insert(tr.doc.content.size, doc.content);
      }
      tr.doc.check();
      editor.view.dispatch(tr);
      editor.view.dispatch(closeHistory(editor.state.tr));
      clearCopy();
      notify("Escena añadida al final. Se conserva la original.");
    } catch {
      notify("No se pudo insertar la copia. Comprueba su formato.");
    }
  }
  const [warning, warn] = useState("");
  const { advanced } = useStudioMode();
  const visibleTabs = tabs.filter((t) => advanced || !advancedTabs.includes(t));
  function persist<T>(id: string, v: T, set: (v: T) => void) {
    set(v);
    try {
      localStorage.setItem(id, JSON.stringify(v));
    } catch {
      warn("No se pudo guardar en este navegador. Conserva una copia antes de salir.");
    }
  }
  function settings(change: Partial<typeof initial>) {
    persist(scope, { ...prefs, ...change }, setPrefs);
  }
  function saveThreads(change: { threads: Thread[] }) {
    persist(scope + ":threads", change.threads, setThreads);
  }
  function save(change: Partial<Notes>) {
    persist(key, { ...notes, ...change }, setNotes);
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [tab, show] = useState<Tab | null>(null);
  const [query, search] = useState("");
  const [people, setPeople] = useState<{ name: string; aliases: string[] }[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [dialogue, setDialogue] = useState(false);
  const [suggest, setSuggest] = useState<{
    token: string;
    options: string[];
    x: number;
    y: number;
    pos: number;
  } | null>(null);
  const [report, setReport] = useState<ReturnType<typeof reviewStyle> | null>(null);
  const [list, setList] = useState<ReturnType<typeof scenes>>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [ignored, ignore] = useState<number[]>([]);
  function open(t: Tab) {
    search("");
    notify("");
    if (t === "Hilos") setThreads(read(scope + ":threads", threads));
    if (t === "Libro" || t === "Cronología")
      void chapterIndex(bookId)
        .then(setChapters)
        .catch(() => notify("El índice del libro necesita conexión."));
    show(t);
    setList(scenes(editor.state.doc));
    setReport(null);
    ignore([]);
    if (!dialog.current?.open) dialog.current?.showModal();
    if (t === "Comandos") requestAnimationFrame(() => input.current?.focus());
  }
  function close() {
    dialog.current?.close();
    show(null);
  }
  function jump(from: number, to = from) {
    close();
    editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
  }
  useEffect(() => {
    if (!prefs.suggest) return;
    let active = true;
    const load = () => {
      if (navigator.onLine)
        void authorNames(bookId)
          .then((n) => {
            if (active) {
              setNames(n.names);
              setPeople(n.people);
            }
          })
          .catch(() => {});
    };
    load();
    window.addEventListener("online", load);
    return () => {
      active = false;
      window.removeEventListener("online", load);
    };
  }, [bookId, prefs.suggest]);
  useEffect(() => {
    const root = editor.view.dom;
    function clear() {
      setSuggest(null);
    }
    function update() {
      clear();
      if (dialog.current?.open) {
        setList(scenes(editor.state.doc));
        setReport(null);
      }
      const { empty, $from, from } = editor.state.selection;
      if (
        !editor.isFocused ||
        !empty ||
        !editor.isEditable ||
        !$from.parent.isTextblock ||
        editor.view.composing
      )
        return;
      const before = $from.parent.textBetween(
        Math.max(0, $from.parentOffset - 100),
        $from.parentOffset,
        "",
        " ",
      );
      const match = complete(before, prefs.suggest ? names : [], prefs.macros);
      if (!match) return;
      const rect = editor.view.coordsAtPos(from);
      setSuggest({
        ...match,
        pos: from,
        x: Math.max(4, Math.min(rect.left, window.innerWidth - 255)),
        y: rect.bottom + 150 > window.innerHeight ? Math.max(0, rect.top - 155) : rect.bottom + 4,
      });
    }
    function down(e: KeyboardEvent) {
      if (e.isComposing || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || !editor.isEditable)
        return;
      const { $from, empty } = editor.state.selection;
      if (!empty || $from.parent.type.name !== "paragraph" || $from.depth !== 1) return;
      if (e.key === "Escape") {
        clear();
        return;
      }
      if (e.key === "Tab" && suggest) {
        e.preventDefault();
        e.stopPropagation();
        choose(suggest.options[0] ?? "");
        return;
      }
      if (
        e.key === "/" &&
        !$from.parentOffset &&
        !$from.parent.content.size &&
        !$from.parent.attrs.narrative
      ) {
        e.preventDefault();
        e.stopPropagation();
        open("Comandos");
        return;
      }
      if (
        dialogue &&
        e.key === "Enter" &&
        $from.parentOffset === $from.parent.content.size &&
        $from.parent.textContent.startsWith("—") &&
        !$from.parent.attrs.narrative
      ) {
        e.preventDefault();
        e.stopPropagation();
        if ($from.parent.textContent === "—") {
          editor.commands.deleteRange({ from: $from.pos - 1, to: $from.pos });
          setDialogue(false);
        } else editor.chain().splitBlock().insertContent("—").run();
      }
    }
    root.addEventListener("keydown", down, true);
    editor.on("update", update);
    editor.on("selectionUpdate", clear);
    editor.on("blur", clear);
    window.addEventListener("scroll", clear, true);
    return () => {
      root.removeEventListener("keydown", down, true);
      editor.off("update", update);
      editor.off("selectionUpdate", clear);
      editor.off("blur", clear);
      window.removeEventListener("scroll", clear, true);
    };
  });
  function choose(text: string) {
    if (!suggest || !text || !editor.isEditable) return;
    const { pos, token } = suggest;
    if (
      editor.state.selection.from !== pos ||
      !editor.state.selection.empty ||
      editor.state.doc.textBetween(pos - token.length, pos) !== token
    )
      return;
    editor.view.dispatch(editor.state.tr.insertText(text, pos - token.length, pos));
    setSuggest(null);
  }
  const commands: [string, () => void][] = [
    [
      "Escena",
      () => {
        editor.chain().focus().setHorizontalRule().run();
      },
    ],
    ["Imagen", image],
    [
      "Diálogo",
      () => {
        setDialogue(true);
        editor.chain().focus().insertContent("—").run();
      },
    ],
    [
      "Fecha",
      () => {
        editor
          .chain()
          .focus()
          .insertContent(new Date().toLocaleDateString("es-PE", { dateStyle: "long" }))
          .run();
      },
    ],
    ["Cambios", () => open("Cambios")],
    ["Comentarios", () => open("Comentarios")],
    ["Banco de ideas", () => open("Banco")],
    ...(advanced ? [["Pendiente", () => open("Hilos")] as [string, () => void]] : []),
    ["Personajes y lugares", () => open("Atajos")],
    ...Object.entries(formats).map(([id, labels]): [string, () => void] => [
      labels[0],
      () => format(id as Format),
    ]),
    [
      "Escribir /",
      () => {
        editor.chain().focus().insertContent("/").run();
      },
    ],
  ];
  const filtered = commands.filter(
    ([label]) =>
      (!!query.trim() || !["Cambios", "Comentarios", "Banco de ideas"].includes(label)) &&
      norm(label).includes(norm(query.trim().replace(/^\//u, ""))),
  );
  function run(action: () => void) {
    close();
    if (editor.isEditable && editor.state.selection.empty) action();
  }
  function reorder(i: number, j: number) {
    const change = move(editor.state.doc, i, j);
    if (!change || !editor.isEditable) return;
    const tr = closeHistory(editor.state.tr).replaceWith(change.from, change.to, change.content);
    editor.view.dispatch(tr);
    editor.view.dispatch(closeHistory(editor.state.tr));
  }
  const sorted = list.map((s, i) => ({ ...s, i, card: notes.cards[s.key] ?? {} }));
  if (tab === "Cronología")
    sorted.sort((a, b) => (a.card.date || "9999").localeCompare(b.card.date || "9999"));
  const longest = list.reduce((n, s) => Math.max(n, s.words), 1);
  const orphan = Object.keys(notes.cards).filter((k) => !list.some((s) => s.key === k));
  return (
    <>
      <button
        type="button"
        className="editor-toolbar__button"
        aria-label="Asistente de escritura"
        title="Asistente · / en un párrafo vacío"
        onClick={() => open("Comandos")}
      >
        /
      </button>
      {dialogue && (
        <button
          type="button"
          className="editor-toolbar__button is-active"
          onClick={() => setDialogue(false)}
        >
          Salir de diálogo
        </button>
      )}
      {suggest &&
        createPortal(
          <div className="author-hint" style={{ left: suggest.x, top: suggest.y }}>
            {suggest.options.map((n, i) => (
              <button
                type="button"
                key={n}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(n);
                }}
              >
                {n}
                {!i && " ↹"}
              </button>
            ))}
          </div>,
          document.body,
        )}
      {typeof document !== "undefined" &&
        createPortal(
          <div className="writing-tools">
            {side && <SideReference key={side.instance} item={side} remove={() => pin(null)} />}
            <dialog
              onClick={(e) => e.stopPropagation()}
              className="narrative-dialog author-desk"
              ref={dialog}
              aria-label="Asistente de escritura"
              onClose={() => {
                if (!dialog.current?.open) show(null);
              }}
            >
              <header>
                <strong>Escritura</strong>
                <button type="button" onClick={close} aria-label="Cerrar asistente">
                  ✕
                </button>
              </header>
              <nav>
                {visibleTabs.map((t) => (
                  <button type="button" key={t} aria-pressed={t === tab} onClick={() => open(t)}>
                    {t}
                  </button>
                ))}
              </nav>
              {tab === "Cambios" && (
                <ReviewDesk
                  editor={editor}
                  bookId={bookId}
                  sectionId={sectionId}
                  close={close}
                  base={base}
                  setBase={setBase}
                />
              )}
              {tab === "Comentarios" && (
                <CommentsDesk editor={editor} bookId={bookId} sectionId={sectionId} close={close} />
              )}
              {tab === "Banco" && (
                <WriterTools
                  editor={editor}
                  bookId={bookId}
                  sectionId={sectionId}
                  close={close}
                  pin={pin}
                />
              )}
              {notice && <p role="status">{notice}</p>}
              {tab === "Libro" && (
                <>
                  <p>
                    Capítulos y partes guardados. Abre una sección en otra pestaña para consultar su
                    texto.
                  </p>
                  <div className="desk-grid">
                    {chapters.map((ch) => (
                      <article key={ch.id}>
                        <small>
                          {ch.type === "PART"
                            ? "Parte"
                            : (chapters.find((part) => part.id === ch.parentId)?.title ??
                              "Capítulo libre")}
                        </small>
                        <br />
                        <a
                          className="underline"
                          href={"/books/" + bookId + "/sections/" + ch.id}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {ch.title}
                        </a>
                        <p>{ch.wordCount} palabras</p>
                      </article>
                    ))}
                  </div>
                </>
              )}
              {warning && <p role="alert">{warning}</p>}
              {tab === "Comandos" && (
                <>
                  <input
                    ref={input}
                    placeholder="Buscar comando…"
                    aria-label="Buscar comando"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        if (filtered[0]) run(filtered[0][1]);
                      }
                    }}
                  />
                  <p>Escribe / en una línea vacía. En diálogo, pulsa Intro dos veces para salir.</p>
                  {!editor.state.selection.empty ? (
                    <p>Coloca el cursor sin seleccionar texto para insertar.</p>
                  ) : (
                    <div className="desk-grid">
                      {filtered.map(([label, action]) => (
                        <button key={label} type="button" onClick={() => run(action)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
              {tab === "Atajos" && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={prefs.suggest}
                      onChange={(e) => settings({ suggest: e.target.checked })}
                    />{" "}
                    Sugerir personajes y lugares · Tab para completar
                  </label>
                  <p>
                    {prefs.suggest
                      ? names.slice(0, 30).join(" · ") || "Sin nombres disponibles"
                      : ""}
                  </p>
                  <label>
                    Abreviaturas del libro · una por línea
                    <textarea
                      rows={5}
                      maxLength={4000}
                      value={prefs.macros}
                      placeholder=";seb=Sebastián"
                      onChange={(e) => settings({ macros: e.target.value })}
                    />
                  </label>
                  <p>
                    Escribe ;seb y pulsa Tab. También puedes usar -- para la raya, ... para puntos
                    suspensivos y &lt;&lt; o &gt;&gt; para comillas.
                  </p>
                </>
              )}
              {(tab === "Escenas" || tab === "Cronología") && (
                <>
                  <p>
                    Por separadores de esta sección. Mover una tarjeta cambia el manuscrito. Deshaz
                    con Ctrl/⌘ + Z al volver al texto.
                  </p>
                  {tab === "Escenas" && clipboard && (
                    <div>
                      <button type="button" className="secondary-button" onClick={appendScene}>
                        Añadir copia al final
                      </button>
                      <button type="button" onClick={clearCopy}>
                        Descartar copia
                      </button>
                    </div>
                  )}
                  {tab === "Cronología" && (
                    <details>
                      <summary>Fechas anotadas en todo el libro</summary>
                      {chapters
                        .flatMap((ch) =>
                          Object.entries(
                            ch.id === sectionId
                              ? notes.cards
                              : read(key.slice(0, -sectionId.length) + ch.id, empty).cards,
                          )
                            .filter(([, v]) => v.date)
                            .map(([k, v]) => ({
                              id: ch.id + k,
                              date: v.date ?? "",
                              title: ch.title,
                              summary: v.summary || v.who || v.place,
                            })),
                        )
                        .sort((a, b) => a.date.localeCompare(b.date))
                        .map((r) => (
                          <p key={r.id}>
                            {r.date} · {r.title} · {r.summary}
                          </p>
                        ))}
                    </details>
                  )}
                  {list.some((s) => s.from === s.to) && (
                    <p>Completa los espacios vacíos entre separadores antes de mover.</p>
                  )}
                  <div className="desk-grid">
                    {sorted.map(({ i, key: id, title, card, words, dialogue: lines, from, to }) => {
                      function patch(change: Card) {
                        save({ cards: { ...notes.cards, [id]: { ...card, ...change } } });
                      }
                      const movable = tab === "Escenas" && list.every((s) => s.from !== s.to);
                      return (
                        <article
                          key={id}
                          data-over={over === i}
                          data-state={card.state}
                          onDragOver={(e) => {
                            if (drag !== null) {
                              e.preventDefault();
                              setOver(i);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (drag !== null) reorder(drag, i);
                            setDrag(null);
                            setOver(null);
                          }}
                        >
                          <header>
                            <strong
                              draggable={movable}
                              onDragStart={(e) => {
                                e.dataTransfer.setData("text/plain", String(i));
                                setDrag(i);
                              }}
                              onDragEnd={() => {
                                setDrag(null);
                                setOver(null);
                              }}
                            >
                              {movable ? "⠿ " : ""}Escena {i + 1}
                            </strong>
                            {movable && (
                              <span>
                                <button
                                  type="button"
                                  aria-label={"Subir escena " + (i + 1)}
                                  disabled={!i}
                                  onClick={() => reorder(i, i - 1)}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  aria-label={"Bajar escena " + (i + 1)}
                                  disabled={i === list.length - 1}
                                  onClick={() => reorder(i, i + 1)}
                                >
                                  ↓
                                </button>
                              </span>
                            )}
                          </header>
                          <button
                            type="button"
                            disabled={from === to}
                            onClick={() => jump(from + 1)}
                          >
                            {title}
                          </button>
                          <p>
                            {words} palabras · {lines} intervenciones
                          </p>
                          {tab === "Escenas" && (
                            <button
                              type="button"
                              disabled={from === to}
                              onClick={() => copyScene(from, to)}
                            >
                              Copiar a otro capítulo
                            </button>
                          )}
                          <label>
                            Fecha narrativa
                            <input
                              type="date"
                              value={card.date ?? ""}
                              onChange={(e) => patch({ date: e.target.value })}
                            />
                          </label>
                          <select
                            aria-label="Estado de escena"
                            value={card.state ?? "Borrador"}
                            onChange={(e) => patch({ state: e.target.value })}
                          >
                            {["Borrador", "Pendiente", "Revisada"].map((v) => (
                              <option key={v}>{v}</option>
                            ))}
                          </select>
                          <details>
                            <summary>Ficha privada</summary>
                            {(["summary", "who", "place", "goal", "conflict"] as const).map((k) => (
                              <label key={k}>
                                {fields[k]}
                                <textarea
                                  rows={2}
                                  maxLength={1200}
                                  value={card[k] ?? ""}
                                  onChange={(e) => patch({ [k]: e.target.value })}
                                />
                              </label>
                            ))}
                          </details>
                        </article>
                      );
                    })}
                  </div>
                  {orphan.map((id) => (
                    <details key={id}>
                      <summary>Ficha sin asignar · {JSON.parse(id)[0]}</summary>
                      <p>{Object.values(notes.cards[id] ?? {}).join(" · ")}</p>
                      {sorted
                        .filter((s) => !notes.cards[s.key])
                        .map((s) => (
                          <button
                            type="button"
                            key={s.key}
                            onClick={() => {
                              const cards = { ...notes.cards };
                              cards[s.key] = cards[id] ?? {};
                              delete cards[id];
                              save({ cards });
                            }}
                          >
                            Vincular a escena {s.i + 1}
                          </button>
                        ))}
                    </details>
                  ))}
                  <p>
                    Las fichas se identifican por el inicio de cada escena. Si cambia, vuelve a
                    vincular la ficha.
                  </p>
                </>
              )}
              {tab === "Hilos" && (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const label = String(
                        new FormData(e.currentTarget).get("thread") ?? "",
                      ).trim();
                      if (label) {
                        saveThreads({
                          threads: [
                            ...threads,
                            { label, id: crypto.randomUUID(), start: "", end: "" },
                          ],
                        });
                        e.currentTarget.reset();
                      }
                    }}
                  >
                    <input
                      required
                      name="thread"
                      maxLength={240}
                      placeholder="¿Qué falta resolver?"
                      aria-label="Hilo argumental"
                    />
                    <button type="submit">Añadir hilo</button>
                  </form>
                  <p>{threads.filter((t) => !t.end).length} pendientes en este libro</p>
                  {threads.map((t) => (
                    <article key={t.id}>
                      <strong>{t.label}</strong>
                      {(["start", "end"] as const).map((k) => (
                        <label key={k}>
                          {k === "start" ? "Inicio" : "Resolución"}
                          <input
                            value={t[k]}
                            placeholder={k === "start" ? "Capítulo o escena" : "Pendiente"}
                            onChange={(e) =>
                              saveThreads({
                                threads: threads.map((item) =>
                                  item === t ? { ...item, [k]: e.target.value } : item,
                                ),
                              })
                            }
                          />
                        </label>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm("¿Quitar este hilo?"))
                            saveThreads({ threads: threads.filter((item) => item !== t) });
                        }}
                      >
                        Quitar
                      </button>
                    </article>
                  ))}
                </>
              )}
              {tab === "Estilo" && (
                <>
                  <label>
                    Expresiones que quieres revisar · hasta 40
                    <textarea
                      rows={4}
                      maxLength={2000}
                      value={prefs.terms}
                      onChange={(e) => {
                        settings({ terms: e.target.value });
                        setReport(null);
                      }}
                    />
                  </label>
                  <label>
                    Repeticiones cercanas
                    <select
                      value={prefs.level}
                      onChange={(e) => {
                        settings({ level: Number(e.target.value) });
                        setReport(null);
                      }}
                    >
                      <option value={10}>Suave</option>
                      <option value={20}>Editorial</option>
                      <option value={40}>Estricta</option>
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={prefs.quotes}
                      onChange={(e) => {
                        settings({ quotes: e.target.checked });
                        setReport(null);
                      }}
                    />{" "}
                    Preferir comillas españolas
                  </label>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setReport(
                        reviewStyle(
                          editor.state.doc,
                          prefs.terms,
                          prefs.level,
                          prefs.quotes,
                          prefs.suggest ? people : [],
                        ),
                      );
                      ignore([]);
                    }}
                  >
                    Analizar estilo
                  </button>
                  {report && (
                    <>
                      <p role="status">
                        {report.word} palabras · {report.sentences} cierres de oración ·{" "}
                        {report.hits.length - ignored.length} sugerencias (máximo 100)
                      </p>
                      <details>
                        <summary>Ritmo por escena</summary>
                        {list.map((s, i) => (
                          <p key={s.key}>
                            Escena {i + 1} <meter min={0} max={longest} value={s.words} /> {s.words}{" "}
                            palabras · {s.dialogue} intervenciones
                          </p>
                        ))}
                      </details>
                      {report.voices.length > 0 && (
                        <details>
                          <summary>
                            Voces del diálogo · {report.voices.length} intervenciones (máximo 200)
                          </summary>
                          <p>
                            Solo se identifican atribuciones explícitas con un único personaje
                            registrado.
                          </p>
                          {report.voices.map((v) => (
                            <div key={v.from}>
                              <button type="button" onClick={() => jump(v.from, v.to)}>
                                <strong
                                  style={{
                                    borderLeft:
                                      "4px solid " +
                                      (v.speaker
                                        ? "hsl(" +
                                          ((Array.from(v.speaker).reduce(
                                            (n, c) => n + c.charCodeAt(0),
                                            0,
                                          ) *
                                            67) %
                                            360) +
                                          " 52% 48%)"
                                        : "#999"),
                                    paddingLeft: 6,
                                  }}
                                >
                                  {v.speaker ?? "Sin atribuir"}
                                </strong>{" "}
                                {v.repeat && "· Turno consecutivo"} · {v.line}
                              </button>
                            </div>
                          ))}
                        </details>
                      )}
                      {report.hits.map((h, i) =>
                        ignored.includes(i) ? null : (
                          <header key={i}>
                            <button type="button" onClick={() => jump(h.pos, h.end)}>
                              {h.reason} · {h.value}
                            </button>
                            <button type="button" onClick={() => ignore([...ignored, i])}>
                              Omitir
                            </button>
                          </header>
                        ),
                      )}
                    </>
                  )}
                </>
              )}
              {(tab === "Escenas" ||
                tab === "Cronología" ||
                tab === "Hilos" ||
                tab === "Atajos" ||
                tab === "Estilo") && (
                <p>Notas y preferencias locales de este navegador. No se exportan.</p>
              )}
            </dialog>
          </div>,
          document.body,
        )}
    </>
  );
}
