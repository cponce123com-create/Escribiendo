"use client";
import { OfflineButton } from "./offline-button";
import { createPortal } from "react-dom";
import { useState, useRef, useEffect } from "react";
import type { Editor } from "@tiptap/core";
import Link from "next/link";
import { StudioIcon } from "./studio-icon";

function dayKey() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
}
function storedCount(key: string) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
const defaults = {
  zoom: 100,
  paper: "Sistema",
  font: "Original",
  leading: "Sistema",
  measure: "72",
  dim: false,
  center: false,
  goal: 500,
};
function read(key: string) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "{}");
    const result = { ...defaults };
    for (const field of ["dim", "center"] as const) result[field] = parsed[field] === true;
    for (const field of ["zoom", "goal"] as const)
      if (
        Number.isInteger(parsed[field]) &&
        parsed[field] >= (field === "zoom" ? 80 : 1) &&
        parsed[field] <= (field === "zoom" ? 160 : 50000)
      )
        result[field] = parsed[field];
    for (const field of ["paper", "font", "leading", "measure"] as const)
      if (options[field].includes(parsed[field])) result[field] = parsed[field];
    return result;
  } catch {
    return defaults;
  }
}
const options = {
  paper: ["Sistema", "Blanco", "Marfil", "Sepia", "Oscuro"],
  font: ["Original", "Garamond", "Georgia", "Sans"],
  leading: ["Sistema", "1.5", "1.8", "2.1"],
  measure: ["58", "72", "86"],
};
const labels = {
  paper: "Papel",
  font: "Letra",
  leading: "Interlineado",
  measure: "Ancho en caracteres",
};
export function WritingDesk({
  editor,
  userId,
  bookId,
  sectionId,
  words,
  offline,
  focused,
  focus,
}: {
  editor: Editor;
  userId: string;
  bookId: string;
  sectionId: string;
  words: number;
  offline: { version: number; title: string } | null;
  focused: boolean;
  focus: () => void;
}) {
  const key = "escribiendo:desk:" + userId;
  const [prefs, set] = useState(defaults);
  const [day, setDay] = useState("");
  const [saved, record] = useState(0);
  const dailyKey = key + ":daily:" + bookId;
  useEffect(() => {
    function refresh() {
      const now = dayKey();
      setDay(now);
      try {
        if (localStorage.getItem(dailyKey + ":date") === now) record(storedCount(dailyKey));
        else record(0);
      } catch {}
    }
    const id = requestAnimationFrame(refresh);
    const timer = setInterval(refresh, 60000);
    window.addEventListener("storage", refresh);
    return () => {
      cancelAnimationFrame(id);
      clearInterval(timer);
      window.removeEventListener("storage", refresh);
    };
  }, [dailyKey]);
  const [session, start] = useState<{ time: number; words: number; day: string } | null>(null);
  const [minutes, tick] = useState(0);
  const [slot, mount] = useState<Element | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => mount(document.querySelector(".studio-search-slot")));
    return () => cancelAnimationFrame(id);
  }, []);
  const menu = useRef<HTMLDetailsElement>(null);
  const [position, move] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => set(read(key)));
    return () => cancelAnimationFrame(id);
  }, [key]);
  function change(delta: Partial<typeof defaults>) {
    const next = { ...prefs, ...delta };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  useEffect(() => {
    if (!session) return;
    const clock = setInterval(() => tick(Math.floor((Date.now() - session.time) / 60000)), 15000);
    return () => clearInterval(clock);
  }, [session]);
  useEffect(() => {
    const close = (e: Event) => {
      if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  useEffect(() => {
    if (editor.isDestroyed) return;
    const el = editor.view.dom,
      sheet = el.closest<HTMLElement>(".manuscript-editor");
    if (!sheet) return;
    sheet.dataset.paper = prefs.paper;
    sheet.dataset.face = prefs.font;
    sheet.style.setProperty(
      "--desk-size",
      "calc(var(--writing-font-size, 17px) * " + prefs.zoom / 100 + ")",
    );
    sheet.style.setProperty(
      "--desk-line",
      prefs.leading === "Sistema" ? "var(--writing-line-height, 1.85)" : prefs.leading,
    );
    sheet.style.setProperty("--desk-width", prefs.measure + "ch");
    let current: Element | null = null,
      frame = 0;
    const hide = () => move(null);
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        current?.classList.remove("desk-current");
        const { selection } = editor.state;
        const block = selection.$from.depth ? editor.view.nodeDOM(selection.$from.before(1)) : null;
        current = block instanceof Element ? block : null;
        if (prefs.dim && editor.isFocused) current?.classList.add("desk-current");
        if (!editor.isFocused || !selection.empty || editor.view.composing) {
          const sel = window.getSelection();
          if (
            editor.isFocused &&
            editor.isEditable &&
            !selection.empty &&
            sel?.rangeCount &&
            sel.toString().trim() &&
            innerWidth >= 768
          ) {
            const box = sel.getRangeAt(0).getBoundingClientRect();
            move({
              left: Math.min(innerWidth - 240, Math.max(8, box.left + box.width / 2 - 112)),
              top: Math.min(innerHeight - 52, box.top > 150 ? box.top - 46 : box.bottom + 6),
            });
          } else hide();
          return;
        }
        hide();
        if (prefs.center) {
          let scroller = el.parentElement;
          while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY))
            scroller = scroller.parentElement;
          if (scroller) {
            const box = scroller.getBoundingClientRect();
            const delta = editor.view.coordsAtPos(selection.head).top - box.top - box.height / 2;
            if (Math.abs(delta) > 20) scroller.scrollTop += delta;
          }
        }
      });
    }
    editor.on("selectionUpdate", update).on("focus", update).on("blur", update);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    update();
    return () => {
      cancelAnimationFrame(frame);
      current?.classList.remove("desk-current");
      editor.off("selectionUpdate", update).off("focus", update).off("blur", update);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [editor, prefs]);
  const gain = session && session.day === day ? Math.max(0, words - session.words) : 0;
  return (
    <>
      {slot &&
        createPortal(
          <div className="desk-top">
            <button type="button" onClick={focus} aria-pressed={focused}>
              <StudioIcon name="expand" /> Enfoque
            </button>
            <Link href={"/books/" + bookId + "/preview"}>Vista previa</Link>
          </div>,
          slot,
        )}
      {position && (
        <div className="desk-selection" style={position} onMouseDown={(e) => e.preventDefault()}>
          {(["toggleBold", "toggleItalic", "toggleUnderline"] as const).map((cmd, i) => (
            <button
              key={cmd}
              type="button"
              aria-label={["Aplicar negrita", "Aplicar cursiva", "Aplicar subrayado"][i]}
              onClick={() => editor.chain().focus()[cmd]().run()}
            >
              {["B", "I", "U"][i]}
            </button>
          ))}
          <button
            type="button"
            className="fragment-shortcut"
            onClick={() =>
              editor.view.dom
                .closest(".studio-editor-body")
                ?.querySelector<HTMLButtonElement>("[data-fragment-open]")
                ?.click()
            }
          >
            Convertir
          </button>
        </div>
      )}
      <details
        className="desk-menu"
        ref={menu}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.open = false;
            e.currentTarget.querySelector("summary")?.focus();
          }
        }}
      >
        <summary title="Vista de escritura" aria-label="Vista de escritura">
          <StudioIcon name="settings" />
          {prefs.zoom}%
        </summary>
        <div className="desk-options">
          <strong>Vista de escritura</strong>
          <OfflineButton
            editor={editor}
            userId={userId}
            bookId={bookId}
            sectionId={sectionId}
            offline={offline}
          />
          <div className="desk-actions">
            <button
              type="button"
              onClick={() => {
                focus();
                if (menu.current) menu.current.open = false;
              }}
            >
              {focused ? "Salir del enfoque" : "Enfoque"}
            </button>
            <Link href={"/books/" + bookId + "/reader?sectionId=" + sectionId}>Lectura</Link>
            <Link href={"/books/" + bookId + "/preview"}>Vista previa</Link>
          </div>
          <label>
            Zoom · {prefs.zoom}%
            <input
              type="range"
              min="80"
              max="160"
              step="5"
              value={prefs.zoom}
              onChange={(e) => change({ zoom: Number(e.target.value) })}
            />
          </label>
          {(Object.keys(options) as (keyof typeof options)[]).map((k) => (
            <label key={k}>
              {labels[k]}
              <select value={prefs[k]} onChange={(e) => change({ [k]: e.target.value })}>
                {options[k].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Resaltar párrafo
            <input
              type="checkbox"
              checked={prefs.dim}
              onChange={() => change({ dim: !prefs.dim })}
            />
          </label>
          <label>
            Máquina de escribir
            <input
              type="checkbox"
              checked={prefs.center}
              onChange={() => change({ center: !prefs.center })}
            />
          </label>
          <button type="button" onClick={() => change({ ...defaults, goal: prefs.goal })}>
            Restablecer vista
          </button>
          <hr />
          <small>
            Termina la sesión antes de cambiar de capítulo para sumar las palabras en este
            dispositivo.
          </small>
          <label>
            Meta diaria
            <select value={prefs.goal} onChange={(e) => change({ goal: Number(e.target.value) })}>
              {[250, 500, 1000, 2000].map((n) => (
                <option key={n} value={n}>
                  {n} palabras
                </option>
              ))}
            </select>
          </label>
          <progress aria-label="Meta diaria de escritura" max={prefs.goal} value={saved + gain} />
          <span>
            Hoy en este libro · {saved + gain} / {prefs.goal}
          </span>
          {session && (
            <>
              <span>
                {gain} palabras netas · {minutes} min
              </span>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              tick(0);
              if (session) {
                if (gain > 0 && day === dayKey()) {
                  let total = saved + gain;
                  try {
                    total =
                      (localStorage.getItem(dailyKey + ":date") === day
                        ? storedCount(dailyKey)
                        : 0) + gain;
                    localStorage.setItem(dailyKey, String(total));
                    localStorage.setItem(dailyKey + ":date", day);
                  } catch {}
                  record(total);
                }
                start(null);
              } else start({ time: Date.now(), words, day: dayKey() });
            }}
          >
            {session ? "Terminar sesión" : "Iniciar sesión de escritura"}
          </button>
        </div>
      </details>
    </>
  );
}
