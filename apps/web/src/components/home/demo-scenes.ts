/**
 * Escenas del recorrido. Los segundos salen de `scripts/home-demo/compose.py`:
 * si se vuelve a grabar, se copian de los dos `scenes.json`.
 */
export const DEMO_SCENES = [
  {
    id: "escribir",
    name: "Escribir",
    caption: "Escribe por capítulos. El estudio guarda cada versión.",
    wide: 0,
    phone: 0,
  },
  {
    id: "reemplazar",
    name: "Buscar y reemplazar",
    caption: "Clara pasa a llamarse Lucía en todo el libro, con un solo cambio.",
    wide: 6.83,
    phone: 6.77,
  },
  {
    id: "corregir",
    name: "Corregir",
    caption: "El corrector señala tildes y palabras repetidas. Tú decides qué aplicar.",
    wide: 19.4,
    phone: 18.3,
  },
  {
    id: "personajes",
    name: "Personajes",
    caption: "Lee el manuscrito, reconoce al reparto y encuentra quién es familia de quién.",
    wide: 27.07,
    phone: 26.9,
  },
  {
    id: "maquetar",
    name: "Maquetar",
    caption: "Cambia de estilo y de tamaño, y mira tu propio texto en la página.",
    wide: 37.4,
    phone: 36.77,
  },
  {
    id: "vista-previa",
    name: "Vista previa",
    caption: "Recorre el libro página a página, como saldrá en el PDF.",
    wide: 47.27,
    phone: 47.57,
  },
  {
    id: "cubierta",
    name: "Cubierta",
    caption:
      "Contraportada, lomo y portada en una hoja. El lomo se calcula con las páginas y el papel.",
    wide: 54,
    phone: 52.47,
  },
  {
    id: "exportar",
    name: "Exportar",
    caption: "PDF de imprenta, PDF digital, EPUB 3 o DOCX, listos para descargar.",
    wide: 63.3,
    phone: 62.7,
  },
] as const;
