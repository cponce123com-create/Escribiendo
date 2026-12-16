export const MAX_PASSAGE = 28000;

export function passageDocument(value: string) {
  if (!value.trim() || value.length > MAX_PASSAGE || value.includes("\0")) {
    throw new Error("Pasaje no válido");
  }

  const lines = value.trim().split(/\r\n?|\n/);
  if (lines.length > 1000) throw new Error("Demasiados párrafos");

  return {
    type: "doc",
    content: lines.map((text) =>
      text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" },
    ),
  };
}
