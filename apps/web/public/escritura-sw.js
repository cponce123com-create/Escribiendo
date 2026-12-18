/* Only the anonymous editor shell and its immutable build assets. */
const shell = "/sin-conexion";
const cacheName = "escribiendo-shell-v1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const page = await fetch(shell, {
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      });
      if (!page.ok) throw Error("Editor no disponible");
      const html = await page.clone().text();
      const assets = new Set(
        Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g), (m) => m[1]),
      );
      if (!assets.size || !html.includes("offline-shell")) throw Error("Respuesta inesperada");
      const cache = await caches.open(cacheName);
      await cache.addAll(
        [...assets].map((url) => new Request(url, { credentials: "omit", redirect: "error" })),
      );
      await cache.put(shell, page);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const chapter = /^\/books\/[\da-f-]{36}\/sections\/[\da-f-]{36}\/?$/i.test(url.pathname);
  if (req.mode === "navigate" && (chapter || url.pathname === shell)) {
    event.respondWith(
      fetch(req).catch(
        async () => (await (await caches.open(cacheName)).match(shell)) || Response.error(),
      ),
    );
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => (await (await caches.open(cacheName)).match(req)) || fetch(req))(),
    );
  }
});
