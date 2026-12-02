const CACHE_NAME = "moodbite-shell-v1";
const MAX_ASSET_CACHE_ENTRIES = 80;
const PRECACHE_URLS = ["/", "/manifest.json", "/favicon.ico", "/icon-192.png", "/icon-512.png"];

async function pruneAssetCache(cache) {
  try {
    const keys = await cache.keys();
    const assetKeys = keys.filter((req) => new URL(req.url).pathname.startsWith("/assets/"));
    if (assetKeys.length > MAX_ASSET_CACHE_ENTRIES) {
      const stale = assetKeys.slice(0, assetKeys.length - MAX_ASSET_CACHE_ENTRIES);
      await Promise.all(stale.map((req) => cache.delete(req)));
    }
  } catch {
    // Ignore cache pruning errors
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            fetch(url).then((res) => {
              if (res && res.ok) {
                return cache.put(url, res);
              }
              return undefined;
            }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("moodbite-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    const isStaticHtmlDoc = url.pathname !== "/" && /\.html?$/i.test(url.pathname);
    const cacheTarget = isStaticHtmlDoc ? request : "/";
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(cacheTarget, clone));
          }
          return res;
        })
        .catch(() => caches.match(cacheTarget).then((cached) => cached || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            void caches.open(CACHE_NAME).then(async (cache) => {
              await cache.put(request, clone);
              await pruneAssetCache(cache);
            });
          }
          return res;
        });
      }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    }),
  );
});
