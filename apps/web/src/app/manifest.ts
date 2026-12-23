import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ESCRIBIENDO · Editorial No Para Todos",
    short_name: "ESCRIBIENDO",
    description: "Escritura, maquetación y exportación de libros en tu propio estudio.",
    start_url: "/",
    display: "standalone",
    background_color: "#11100e",
    theme_color: "#f5f0e7",
    lang: "es",
    icons: [
      {
        src: "/images/escribiendo-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon.png?v=2",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
