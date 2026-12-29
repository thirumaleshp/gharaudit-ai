const CACHE_NAME = "gharaudit-shell-v4";
const APP_SHELL_ASSETS = [
  "/",
  "/manifest.json",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept or cache mutating requests (POST, PUT, PATCH, DELETE).
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  // Never cache /api, /api/*, /api/v1/live/*, /walkthrough/*, or /worklets/* responses.
  if (
    url.pathname === "/api" ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/api/v1/live/") ||
    url.pathname.startsWith("/walkthrough/") ||
    url.pathname.startsWith("/worklets/")
  ) {
    return;
  }

  // Only handle same-origin requests.
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first strategy with app-shell cache fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const clone = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, clone))
            .catch(() => undefined);
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match("/"))
      )
  );
});
