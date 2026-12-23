import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ESCRIBIENDO · Editorial No Para Todos",
    short_name: "ESCRIBIENDO",
    description: "Escritura, maquetación y exportación de libros en tu propio estudio.",
    start_url: "/",
    display: "standalone",
    background_color: "#fafcfb",
    theme_color: "#076b63",
    lang: "es",
    icons: [
      {
        src: "/images/escribiendo-192.png?v=3",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon.png?v=3",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/images/escribiendo-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
