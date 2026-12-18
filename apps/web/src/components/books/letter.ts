export function letterBlocks({
  date,
  greeting,
  body,
  closing,
  signature,
}: Record<"date" | "greeting" | "body" | "closing" | "signature", string>) {
  const lines = (value: string, bookAlign: "left" | "right", italic = false, preserve = false) =>
    value
      .split(/\r?\n/)
      .filter((line) => line.trim() || preserve)
      .map((text) => ({
        type: "paragraph",
        attrs: { bookAlign, bookIndent: 0 },
        content: text.trim()
          ? [{ type: "text", text, ...(italic ? { marks: [{ type: "italic" }] } : {}) }]
          : [],
      }));
  return [
    ...lines(date, "right"),
    ...lines(greeting, "left", true),
    ...lines(body, "left", true, true),
    ...lines(closing, "right"),
    ...lines(signature, "right", true),
  ];
}
