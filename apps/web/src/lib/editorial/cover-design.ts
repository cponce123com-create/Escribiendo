import { z } from "zod";
export const titleDesign = z.object({
  family: z.enum(["serif", "sans-serif", "monospace"]),
  size: z.number().int().min(14).max(36),
  uppercase: z.boolean(),
  artTitle: z.string().trim().min(1).max(300).optional(),
  weight: z.enum(["original", "normal", "bold", "italic", "boldItalic"]),
});
export type TitleDesign = z.infer<typeof titleDesign>;
export const initialDesign: TitleDesign = {
  family: "serif",
  size: 20,
  uppercase: false,
  weight: "original",
};
export function coverStyle(content: unknown) {
  const parsed = z.object({ attrs: z.object({ coverDesign: titleDesign }) }).safeParse(content);
  return parsed.success ? parsed.data.attrs.coverDesign : initialDesign;
}
export function coverSize(text: string, size: number) {
  return Math.min(
    size,
    text.length > 120 ? 14 : text.length > 75 ? 18 : text.length > 44 ? 22 : 36,
  );
}
export function coverDefaults(raw: string | null | undefined) {
  try {
    return z
      .object({
        design: titleDesign,
        imprint: z.string(),
        logo: z.string().optional(),
        width: z.number().optional(),
      })
      .parse(JSON.parse(raw ?? "null"));
  } catch {
    return null;
  }
}
