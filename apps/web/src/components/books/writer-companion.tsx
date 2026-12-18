"use client";
import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { deskDocument, deskNotes } from "@/lib/editor/desk-actions";
import { chapterIndex } from "@/lib/editor/author-actions";
import { createNoteAction } from "@/lib/writing/actions";
import { initialActionState } from "@/lib/action-state";
import { chunks } from "@/lib/editor/review-blocks";

export type Companion = {
  instance?: string;
  title: string;
  text: string;
  href?: string;
  listen?: boolean;
};
type Props = {
  editor: Editor;
  bookId: string;
  sectionId: string;
  close: () => void;
  pin: (v: Companion) => void;
};
export function WriterTools({ editor, bookId, sectionId, close, pin }: Props) {
  const [notes, setNotes] = useState<Awaited<ReturnType<typeof deskNotes>>>([]);
  const [chapters, setChapters] = useState<Awaited<ReturnType<typeof chapterIndex>>>([]);
  const [status, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, search] = useState("");
  const { from, to } = editor.state.selection;
  const chosen = editor.state.doc.textBetween(from, to, "\n", " ");
  const [text, write] = useState(chosen);
  const [kind, select] = useState(chosen ? "Fragmento" : "Idea");
  const [title, name] = useState("");
  useEffect(() => {
    let active = true;
    void deskNotes(bookId, sectionId)
      .then((v) => {
        if (active) setNotes(v);
      })
      .catch(() => {
        if (active) say("Las notas privadas necesitan conexión.");
      });
    void chapterIndex(bookId)
      .then((v) => {
        if (active) setChapters(v);
      })
      .catch(() => {
        if (active) say("El índice necesita conexión.");
      });
    return () => {
      active = false;
    };
  }, [bookId, sectionId]);
  function view(item: Companion) {
    pin({ ...item, instance: crypto.randomUUID() });
    close();
  }
  async function consult(id: string) {
    const ch = chapters.find((c) => c.id === id);
    if (!ch) return;
    setBusy(true);
    try {
      const node = editor.schema.nodeFromJSON(await deskDocument(bookId, id));
      node.check();
      if (editor.isDestroyed) return;
      view({
        title: ch.title,
        text: node.textBetween(0, node.content.size, "\n\n", "[Elemento]"),
        href: "/books/" + bookId + "/sections/" + id,
      });
    } catch {
      say("No se pudo cargar ese capítulo.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const form = new FormData();
    form.set("bookId", bookId);
    form.set("sectionId", sectionId);
    form.set("title", kind + " · " + (title.trim() || text.trim().slice(0, 65)));
    form.set("content", text);
    setBusy(true);
    try {
      const r = await createNoteAction(initialActionState, form);
      say(r.message ?? "");
      if (r.status === "success") {
        write("");
        name("");
        try {
          setNotes(await deskNotes(bookId, sectionId));
        } catch {
          say("Nota guardada. Abre de nuevo para verla.");
        }
      }
    } catch {
      say("No se confirmó el guardado. Comprueba tus notas antes de repetirlo.");
    } finally {
      setBusy(false);
    }
  }
  const resume = notes.find((n) => n.sectionId === sectionId && n.title.startsWith("Retomar ·"));
  return (
    <fieldset disabled={busy}>
      {resume && (
        <article>
          <strong>Retomar esta sección</strong>
          <p>{resume.content}</p>
          <button
            type="button"
            onClick={() => {
              close();
              editor.commands.focus();
            }}
          >
            Continuar escribiendo
          </button>
        </article>
      )}
      <header>
        <strong>Continuar desde el cursor</strong>
        <button
          type="button"
          onClick={() => {
            const fragment = editor.state.doc.textBetween(
              from,
              from === to ? editor.state.doc.content.size : to,
              "\n",
            );
            if (fragment.trim())
              view({
                title: chosen ? "Selección" : "Desde el cursor",
                text: fragment,
                listen: true,
              });
            else say("Coloca el cursor antes del texto que quieres escuchar.");
          }}
        >
          Escuchar texto
        </button>
      </header>
      <label>
        Consultar otro capítulo mientras escribes
        <select value="" onChange={(e) => void consult(e.target.value)}>
          <option value="">Elegir capítulo…</option>
          {chapters
            .filter((c) => c.id !== sectionId && c.type === "CHAPTER")
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
        </select>
      </label>
      <header>
        <h3>Banco privado del libro</h3>
        <button type="button" onClick={() => search("Descarte ·")}>
          Mis descartes
        </button>
      </header>
      <p>
        Selecciona un pasaje antes de abrir el banco para conservar una copia de texto. El original
        permanece en el manuscrito.
      </p>
      <div className="desk-grid">
        <select aria-label="Tipo de nota" value={kind} onChange={(e) => select(e.target.value)}>
          {["Idea", "Fragmento", "Diálogo", "Investigación", "Retomar"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <input
          maxLength={160}
          aria-label="Título de nota"
          placeholder="Título opcional"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </div>
      <textarea
        rows={4}
        aria-label="Texto privado"
        value={text}
        maxLength={20000}
        onChange={(e) => write(e.target.value)}
      />
      <button
        type="button"
        disabled={!text.trim() || text.length > 20000}
        onClick={() => void save()}
      >
        Guardar en mis notas
      </button>
      {text.length > 20000 && <p>Elige hasta 20 000 caracteres.</p>}
      <p role="status">{busy ? "Procesando…" : status}</p>
      <input
        type="search"
        aria-label="Buscar en el banco"
        placeholder="Buscar en mis notas…"
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      {notes
        .filter((n) => (n.title + " " + n.content).toLowerCase().includes(filter.toLowerCase()))
        .slice(0, 50)
        .map((n) => (
          <article key={n.id}>
            <strong>{n.title}</strong>
            <p>{n.content.slice(0, 180)}</p>
            <button type="button" onClick={() => view({ text: n.content, title: n.title })}>
              Fijar al lado
            </button>
            <button
              type="button"
              disabled={from !== to}
              onClick={() => {
                if (!editor.isEditable || !editor.state.selection.empty) return;
                const content = n.content.split(/\r?\n/u).map((line) => ({
                  type: "paragraph",
                  content: line ? [{ type: "text", text: line }] : [],
                }));
                if (editor.chain().focus().insertContent(content).run()) close();
                else say("Elige un párrafo para insertar la nota.");
              }}
            >
              Insertar en el cursor
            </button>
          </article>
        ))}
    </fieldset>
  );
}

export function SideReference({ item, remove }: { item: Companion; remove: () => void }) {
  const [mini, minimize] = useState(false);
  const [index, setIndex] = useState(0);
  const [rate, speed] = useState(1);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [narrator, setNarrator] = useState("");
  const [speaker, setSpeaker] = useState("");
  useEffect(() => {
    const speech = window.speechSynthesis;
    if (!item.listen || !speech) return;
    const refresh = () =>
      setVoices(speech.getVoices().filter((v) => v.localService && v.lang.startsWith("es")));
    const timer = window.setTimeout(refresh, 0);
    speech.addEventListener("voiceschanged", refresh);
    return () => {
      window.clearTimeout(timer);
      speech.removeEventListener("voiceschanged", refresh);
    };
  }, [item.listen]);
  const [playing, play] = useState(false);
  const [status, say] = useState("");
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const [lines] = useState(() => (item.listen ? chunks(item.text) : []));
  useEffect(() => {
    if (!playing || !lines[index]) return;
    const speech = window.speechSynthesis;
    const id = /^\s*[—–«]/u.test(lines[index] ?? "") ? speaker : narrator;
    const voice = voices.find((v) => v.voiceURI === id) ?? voices[0];
    if (!voice) return;
    const utterance = new SpeechSynthesisUtterance(lines[index]);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    active.current = utterance;
    utterance.onend = () => {
      if (active.current !== utterance) return;
      active.current = null;
      if (index + 1 < lines.length) setIndex(index + 1);
      else play(false);
    };
    utterance.onerror = () => {
      if (active.current === utterance) {
        play(false);
        say("No se pudo reproducir esta voz.");
      }
    };
    speech.speak(utterance);
    return () => {
      if (active.current === utterance) {
        active.current = null;
        speech.cancel();
      }
    };
  }, [index, lines, playing, rate, voices, narrator, speaker]);
  function toggle() {
    if (!voices.length) {
      say("El navegador no ofrece una voz local en español. Puedes seguir leyendo aquí.");
      return;
    }
    say("");
    play(!playing);
  }
  return (
    <aside className="side-reference" aria-label="Consulta paralela">
      <header>
        <strong>{item.title}</strong>
        <button type="button" onClick={() => minimize(!mini)}>
          {mini ? "Mostrar" : "Minimizar"}
        </button>
        <button type="button" aria-label="Cerrar consulta" onClick={remove}>
          ✕
        </button>
      </header>
      {!mini && (
        <>
          {item.href && (
            <a target="_blank" rel="noreferrer" href={item.href}>
              Editar en otra pestaña ↗
            </a>
          )}
          {item.listen ? (
            <>
              {voices.length > 1 &&
                ["Narración", "Diálogo"].map((label, i) => (
                  <label key={label}>
                    {label}
                    <select
                      style={{ maxWidth: "100%" }}
                      value={i ? speaker : narrator}
                      onChange={(e) => (i ? setSpeaker : setNarrator)(e.target.value)}
                    >
                      <option value="">Voz local</option>
                      {voices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <p aria-live="polite">
                <mark>{lines[index]}</mark>
              </p>
              <p>
                {index + 1} de {lines.length}
              </p>
              <button type="button" disabled={!index} onClick={() => setIndex(index - 1)}>
                Anterior
              </button>
              <button type="button" onClick={toggle}>
                {playing ? "Detener" : "Reproducir"}
              </button>
              <button
                type="button"
                disabled={index + 1 >= lines.length}
                onClick={() => setIndex(index + 1)}
              >
                Siguiente
              </button>
              <select
                aria-label="Velocidad de lectura"
                value={rate}
                onChange={(e) => speed(Number(e.target.value))}
              >
                {[0.75, 1, 1.25, 1.5, 2].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
              <p role="status">{status}</p>
            </>
          ) : (
            <div className="proof-text">{item.text}</div>
          )}
        </>
      )}
    </aside>
  );
}
