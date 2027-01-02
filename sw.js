/* ==========================================================================
   আয়াতের গভীরে — Service Worker (Network-First + Offline Lesson Cache)
   - Only handles same-origin GET requests (never intercepts Firebase / GitHub APIs).
   - Online: always fetches fresh content and updates cache in background.
   - Offline / poor network: serves cached shell, lessons, and JSON manifests.
   ========================================================================== */

const CACHE_NAME = "bdb-pwa-v30";
const CORE_SHELL = [
  "/",
  "/index.html",
  "/sample.html",
  "/privacy.html",
  "/404.html",
  "/tokens.css",
  "/fonts/noorehidayat%20Regular.ttf",
  "/lesson-theme.css",
  "/theme.js",
  "/lesson-nav.js",
  "/favicon.svg",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        CORE_SHELL.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // Only handle same-origin requests; leave Firebase/Google Fonts/GitHub API untouched.
  if (url.origin !== self.location.origin) return;

  // Never cache admin panel scripts/pages aggressively or bypass auth.
  if (url.pathname.endsWith("/admin.html") || url.pathname.endsWith("/admin-service.js")) {
    return;
  }

  const isFreshDoc = req.mode === "navigate" || /\.(html|json)$/i.test(url.pathname);
  const fetchPromise = isFreshDoc ? fetch(req, { cache: "no-cache" }) : fetch(req);

  event.respondWith(
    fetchPromise
      .then((res) => {
        if (res && res.ok && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === "navigate") {
          return (await caches.match("/index.html")) || (await caches.match("/404.html"));
        }
        return Response.error();
      })
  );
});
