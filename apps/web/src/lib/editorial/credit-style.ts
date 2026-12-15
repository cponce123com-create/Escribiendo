export function creditStyle(index: number, text: string, previous?: string, earlier?: string) {
  return {
    fontSizePt: index < 4 ? 9.4 : 8.45,
    lineHeight: index < 4 ? 1.15 : 10.4 / 8.45,
    firstLineIndentMm: 0,
    spaceBeforePt:
      index === 0
        ? 96
        : /^t[ií]tulo\s*:/iu.test(text)
          ? 48.5
          : /^(?:depósito legal|\d+.*edición)/iu.test(text)
            ? 20
            : index === 2 ||
                /^editado por/iu.test(previous ?? "") ||
                /^editado por/iu.test(earlier ?? "")
              ? 0
              : 10,
    spaceAfterPt: 0,
  };
}
