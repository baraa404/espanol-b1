/* Español B1 service worker — offline app shell + audio.
   Media range requests are answered from the cache with proper 206 slices,
   so seeking in cached track/TTS audio works offline. */
const CACHE = "espanol-b1-v1";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function rangeSlice(req, res) {
  const range = req.headers.get("range");
  if (!range) return res;
  const m = /bytes=(\d+)-(\d*)/.exec(range);
  if (!m) return res;
  const buf = await res.clone().arrayBuffer();
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : buf.byteLength - 1;
  const slice = buf.slice(start, end + 1);
  const headers = new Headers(res.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${buf.byteLength}`);
  headers.set("Content-Length", String(slice.byteLength));
  headers.set("Accept-Ranges", "bytes");
  return new Response(slice, { status: 206, statusText: "Partial Content", headers });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // CDN fallback audio etc: network only

  if (req.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const net = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put("./index.html", net.clone());
        return net;
      } catch (err) {
        return (await caches.match("./index.html")) || (await caches.match("./"));
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req.url, { ignoreSearch: true });
    if (cached) return rangeSlice(req, cached);
    const net = await fetch(req.url); // plain GET (no Range) so we cache the full file
    if (net.ok) cache.put(req.url, net.clone());
    return rangeSlice(req, net);
  })());
});
