// Service Worker — cho phép cài đặt ra màn hình chính và dùng lại khi mất mạng.
// Chỉ cache file tĩnh của ứng dụng; không có máy chủ, không xử lý dữ liệu người dùng.
const CACHE_VERSION = "pdf-tool-v2";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./utils.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
];
const CDN_ASSETS = [
  "https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      await cache.addAll(CORE_ASSETS);
      // Thư viện CDN: cache từng cái riêng, lỗi 1 cái (ví dụ offline khi cài lần đầu)
      // không làm hỏng cả service worker.
      await Promise.all(
        CDN_ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { mode: "cors" }).catch(() => fetch(url, { mode: "no-cors" }));
            await cache.put(url, res);
          } catch (_) { /* sẽ thử lại ở lần fetch tiếp theo */ }
        })
      );
      self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
      self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    (async () => {
      const cached = await caches.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const res = await fetch(event.request);
        if (res && (res.ok || res.type === "opaque")) {
          const cache = await caches.open(CACHE_VERSION);
          cache.put(event.request, res.clone());
        }
        return res;
      } catch (err) {
        // Offline và chưa có trong cache -> với trang điều hướng, trả về app shell
        if (event.request.mode === "navigate") {
          const shell = await caches.match("./index.html");
          if (shell) return shell;
        }
        throw err;
      }
    })()
  );
});
