import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader";
import "./globals.css";

export const dynamic = "force-dynamic";

const THEME_SCRIPT = `
(function () {
  try {
    var stored = window.localStorage.getItem("escribiendo-theme");
    var dark = stored === "dark" || (stored !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  } catch (error) {
    document.documentElement.dataset.theme = "light";
  }
})();
`;

/**
 * La CSP de producción anula los atributos `style` del HTML del servidor, y al
 * hidratar React los da por puestos: barras llenas, sangrías perdidas, el
 * tablero de planificación sin columnas o el índice en blanco al recargar.
 * Se reaplican con CSSOM, que la política sí permite, según llega el HTML. La
 * política no se relaja: sigue sin admitir `unsafe-inline`.
 */
const SERVER_STYLES_SCRIPT = `
(function () {
  function apply(element) {
    var css = element.getAttribute("style");
    if (css && element.style && element.style.length === 0) element.style.cssText = css;
  }
  new MutationObserver(function (records) {
    records.forEach(function (record) {
      record.addedNodes.forEach(function (node) {
        if (node.nodeType !== 1) return;
        if (node.hasAttribute("style")) apply(node);
        node.querySelectorAll("[style]").forEach(apply);
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
`;

export const metadata: Metadata = {
  title: {
    default: "ESCRIBIENDO · Editorial No Para Todos",
    template: "%s · ESCRIBIENDO",
  },
  description:
    "Plataforma privada de escritura, edición y maquetación editorial de EDITORIAL NO PARA TODOS.",
  applicationName: "ESCRIBIENDO",
  authors: [{ name: "EDITORIAL NO PARA TODOS" }],
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f0e7" },
    { media: "(prefers-color-scheme: dark)", color: "#11100e" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headerStore = await headers();
  const nonce = headerStore.get("x-nonce") ?? undefined;

  return (
    <html lang="es" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SERVER_STYLES_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
