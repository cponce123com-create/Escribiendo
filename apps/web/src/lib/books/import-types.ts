export const IMPORT_SECTION_TYPES = {
  CHAPTER: "Capítulo",
  PART: "Parte",
  PROLOGUE: "Prólogo",
  EPILOGUE: "Epílogo",
  INTRODUCTION: "Introducción",
  FOREWORD: "Prefacio",
  DEDICATION: "Dedicatoria",
  EPIGRAPH: "Epígrafe",
  ACKNOWLEDGMENTS: "Agradecimientos",
  ABOUT_AUTHOR: "Acerca de la autoría",
  BIBLIOGRAPHY: "Bibliografía",
  COPYRIGHT: "Página legal original",
  TABLE_OF_CONTENTS: "Índice original",
  TITLE_PAGE: "Portada interior",
  HALF_TITLE: "Portadilla editorial",
  CUSTOM: "Texto sin clasificar",
} as const;
export type ImportSectionType = keyof typeof IMPORT_SECTION_TYPES;
export interface ImportSectionChoice {
  index: number;
  title: string;
  type: ImportSectionType;
  include: boolean;
  showInToc?: boolean;
}
export interface PdfDialogue {
  id: string;
  page: number;
  before: string;
  after: string;
}
export interface PdfReview {
  dialogues?: PdfDialogue[];
  geometry: string;
  fonts: string[];
  samples: Array<{ page: number; src: string; section: number }>;
}
export interface ImportPreview {
  pdfReview?: PdfReview;
  coverUrl?: string;
  requestId: string;
  fingerprint: string;
  format: string;
  title: string;
  authorName: string;
  warnings: string[];
  sections: Array<{
    index: number;
    title: string;
    type: ImportSectionType;
    words: number;
    showInToc?: boolean;
    excerpt: string;
    detection?: { score: number; signals: string[]; confidence: "alta" | "media" | "baja" };
  }>;
}
export interface ImportAnalysisState {
  status: "idle" | "error" | "success";
  message?: string;
  preview?: ImportPreview;
}
