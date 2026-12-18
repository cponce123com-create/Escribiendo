import type { JSONContent } from "@tiptap/core";
import { letterBlocks } from "./letter";

export const formats = {
  letter: ["Carta", "Lugar y fecha", "Saludo", "Mensaje", "Despedida", "Firma"],
  diary: ["Diario", "Fecha", "Lugar", "Entrada"],
  chat: ["Conversación", "Nombre a la izquierda", "Nombre a la derecha", "Mensajes"],
  email: ["Correo electrónico", "De", "Para", "Mensaje", "Asunto", "Firma"],
  poem: ["Poema", "Título", "Autoría", "Versos"],
  press: ["Recorte de prensa", "Titular", "Medio y fecha", "Noticia", "Firma"],
  thought: ["Pensamiento", "Voz", "Momento", "Pensamiento"],
  song: ["Canción", "Título", "Autoría", "Letra"],
  note: ["Nota", "Destinatario", "Firma", "Nota"],
  document: ["Documento", "Título", "Referencia", "Contenido", "Firma"],
  memory: ["Recuerdo", "Momento", "Lugar", "Escena"],
} as const;
export type Format = keyof typeof formats;
export type Draft = Partial<Record<"date" | "greeting" | "body" | "closing" | "signature", string>>;
export function compose(kind: Format, draft: Draft): JSONContent[] {
  const { date = "", greeting = "", body = "", closing = "", signature = "" } = draft;
  if (kind === "letter") return letterBlocks({ date, greeting, body, closing, signature });
  const blocks: JSONContent[] = [];
  function add(text: string, bookAlign = "left", mark?: string) {
    if (!text.trim()) return;
    blocks.push({
      type: "paragraph",
      attrs: { bookAlign, bookIndent: 0 },
      content: [{ type: "text", text, ...(mark ? { marks: [{ type: mark }] } : {}) }],
    });
  }
  const lines = body.split(/\r?\n/);
  function bodyLines(align: string, mark?: string) {
    for (const line of lines) {
      if (line.trim()) add(line, align, mark);
      else blocks.push({ type: "paragraph", attrs: { bookIndent: 0, bookAlign: align } });
    }
  }
  switch (kind) {
    case "diary":
      add(date, "right", "bold");
      add(greeting, "right", "italic");
      bodyLines("left");
      break;
    case "chat": {
      let right = false;
      const people = new Map<string, boolean>();
      for (const line of lines) {
        if (!line.trim()) continue;
        const named = /^([^:\n]{1,48}):\s+\S/u.exec(line);
        if (named) {
          const name = named[1]!.trim();
          if (!people.has(name))
            people.set(
              name,
              name === greeting.trim() || (name !== date.trim() && people.size % 2 === 1),
            );
          right = people.get(name)!;
          add(line, right ? "right" : "left");
          right = !right;
          continue;
        }
        const speaker = right ? greeting : date;
        add(speaker.trim() ? speaker.trim() + ": " + line : line, right ? "right" : "left");
        right = !right;
      }
      break;
    }
    case "email":
      if (date.trim()) add("De: " + date);
      if (greeting.trim()) add("Para: " + greeting);
      if (closing.trim()) add("Asunto: " + closing, "left", "bold");
      bodyLines("left");
      add(signature, "right", "italic");
      break;
    case "song":
    case "poem":
      add(date, "center", "bold");
      bodyLines("center", "italic");
      add(greeting, "right");
      break;
    case "press":
      add(date, "center", "bold");
      add(greeting, "center", "italic");
      add(closing, "left", "bold");
      bodyLines("justify");
      break;
    case "document":
      add(date, "center", "bold");
      add(greeting, "left", "italic");
      bodyLines("justify");
      add(closing, "right");
      break;
    case "note":
      add(date, "left", "bold");
      bodyLines("left", "italic");
      add(greeting, "right");
      break;
    case "thought":
    case "memory":
      add([date, greeting].filter((s) => s.trim()).join(" · "), "center", "bold");
      bodyLines("left", "italic");
      break;
  }
  return blocks;
}
