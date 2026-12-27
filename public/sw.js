/* Español B1 service worker — offline app shell + audio.
   Media range requests are answered from the cache with proper 206 slices,
   so seeking in cached track/TTS audio works offline. HTML fallbacks are
   never stored under audio/clip names. */
const CACHE = "espanol-b1-v3";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then(async (ks) => {
        const cache = await caches.open(CACHE);
        for (const k of ks) {
          if (k === CACHE) continue;
          // Keep previously saved voice clips; lesson tracks are dropped so the
          // enhanced repo tracks replace any older cached copies.
          const old = await caches.open(k);
          for (const req of await old.keys()) {
            if (new URL(req.url).pathname.includes("/tts/")) {
              const res = await old.match(req);
              if (res) await cache.put(req, res);
            }
          }
          await caches.delete(k);
        }
      })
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

function isMediaUrl(url) {
  return /\/(audio|tts)\//.test(url.pathname);
}
function isHtmlResponse(res) {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  return ct.indexOf("text/html") >= 0;
}
function cacheable(req, res) {
  if (!res || !res.ok) return false;
  if (isMediaUrl(new URL(req.url)) && isHtmlResponse(res)) return false;
  return true;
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
    if (cached && cacheable(req, cached)) return rangeSlice(req, cached);
    if (cached && !cacheable(req, cached)) await cache.delete(req.url);
    const net = await fetch(req.url); // plain GET (no Range) so we cache the full file
    if (cacheable(req, net)) cache.put(req.url, net.clone());
    return rangeSlice(req, net);
  })());
});
