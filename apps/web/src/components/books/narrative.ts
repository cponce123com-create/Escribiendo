import type { JSONContent } from "@tiptap/core";
import { letterBlocks } from "./letter";

export const formats = {
  letter: ["Carta", "Lugar y fecha", "Saludo", "Mensaje", "Despedida", "Firma"],
  diary: ["Diario", "Fecha", "Lugar", "Entrada"],
  chat: ["Conversación", "Nombre a la izquierda", "Nombre a la derecha", "Mensajes"],
  email: ["Correo electrónico", "De", "Para", "Mensaje", "Asunto", "Firma"],
  poem: ["Poema", "Título", "Autoría", "Versos"],
  press: ["Recorte de prensa", "Titular", "Medio y fecha", "Noticia", "Firma"],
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
  switch (kind) {
    case "diary":
      add(date, "right", "bold");
      add(greeting, "right", "italic");
      lines.forEach((line) => add(line));
      break;
    case "chat": {
      let right = false;
      for (const line of lines) {
        if (!line.trim()) continue;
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
      lines.forEach((line) => add(line));
      add(signature, "right", "italic");
      break;
    case "poem":
      add(date, "center", "bold");
      lines.forEach((line) => add(line, "center", "italic"));
      add(greeting, "right");
      break;
    case "press":
      add(date, "center", "bold");
      add(greeting, "center", "italic");
      add(closing, "left", "bold");
      lines.forEach((line) => add(line, "justify"));
      break;
    case "memory":
      add([date, greeting].filter((s) => s.trim()).join(" · "), "center", "bold");
      lines.forEach((line) => add(line, "left", "italic"));
      break;
  }
  return blocks;
}
