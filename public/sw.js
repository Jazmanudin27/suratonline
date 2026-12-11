// Service Worker for Surat Ajuan PWA
const CACHE_NAME = "suratajuan-pwa-v2";

// Core assets to pre-cache
const PRECACHE_ASSETS = ["/", "/index.html", "/manifest.json", "/Logo.jpeg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(PRECACHE_ASSETS).catch(() => {
          // Tolerant if some assets fail on initial install
        });
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        );
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  // Only handle HTTP/HTTPS GET
  if (event.request.method !== "GET" || !event.request.url.startsWith("http")) {
    return;
  }

  // Bypass requests to external origins and API
  const url = event.request.url;
  if (
    !url.startsWith(self.location.origin) ||
    url.includes("/api/") ||
    url.includes("supabase.co") ||
    url.includes("chrome-extension") ||
    url.includes("cloudflareinsights")
  ) {
    return;
  }

  // Network first with cache fallback for navigation and static assets
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === "basic"
        ) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(event.request);
        if (cachedResponse) return cachedResponse;
        if (event.request.mode === "navigate") {
          const rootFallback = await caches.match("/");
          if (rootFallback) return rootFallback;
        }
        return new Response("Network error", {
          status: 408,
          statusText: "Request Timeout",
        });
      }),
  );
});
