import { expect, it } from "vitest";
import { buildDocx } from "./docx";
import { buildEpub, type ExportDocumentModel } from "./epub";
import { zipEntries } from "./test-utils";
const doc: ExportDocumentModel = {
  title: "La tarde",
  author: "Ana",
  identifier: "urn:uuid:6f1c2b7a-0000-4000-8000-000000000000",
  language: "es",
  chapters: [
    {
      id: "c1",
      title: "Uno",
      blocks: [{ kind: "body", text: "Sol", alignment: "justify", bookIndent: 4 }],
    },
  ],
};
it("conserva la alineación y la sangría en ambos formatos", () => {
  const time = new Date("2026-01-01T00:00:00Z");
  const xml = (bytes: Uint8Array, path: string) =>
    new TextDecoder().decode(zipEntries(bytes).get(path)?.data);
  expect(xml(buildEpub(doc, time), "EPUB/text/chapter-001.xhtml")).toContain(
    "text-align:justify;text-indent:4mm",
  );
  const word = xml(buildDocx(doc, time), "word/document.xml");
  expect(word).toContain('w:val="both"');
  expect(word).toContain('w:firstLine="227"');
});
