"use strict";

const scope = new URL(self.registration.scope);
const cachePrefix = scope.pathname + ":coffee-republic-shell-";
const stateCache = cachePrefix + "state";
const stateKey = new URL("./.offline-release", scope).href;
const legacyCache = scope.pathname + ":coffee-republic-coffee-republic-shell-v1";
const revisionKey = "__cr_release";
const revisionPattern = /^[a-f0-9]{64}$/;
const shell = [
  "./index.html", "./style.css", "./gate.js", "./panel.js", "./pwa.js", "./krispy.js",
  "./manifest.json", "./logo.svg", "./icons/icon-192.png", "./icons/icon-512.png",
  "./icons/maskable-512.png", "./icons/apple-touch-icon.png",
].map(file => new URL(file, scope).href);
const entry = new URL(shell[0]);
const assets = new Set(shell.slice(1));
const previousAssets = new Set(["language.js", "remote.js", "app.js", "install.js"]
  .map(file => new URL(file, scope).href));
let refreshInProgress;

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function savedRelease() {
  const state = await caches.match(stateKey, { cacheName: stateCache });
  return state ? state.text() : null;
}

async function downloadRelease() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  let files;
  try {
    files = await Promise.all(shell.map(async url => {
      const response = await fetch(url, { cache: "no-cache", signal: controller.signal, redirect: "error" });
      if (!response.ok) throw new Error("Missing app file: " + url);
      return { url, response, hash: await digest(await response.clone().arrayBuffer()) };
    }));
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
  const revision = await digest(new TextEncoder().encode(files.map(file => file.hash).join("")));
  if (revision === await savedRelease()) return revision;

  // Publish the revision only once every file is cached. A partial fetch leaves the last release intact.
  const cache = await caches.open(cachePrefix + revision);
  await Promise.all(files.map(file => cache.put(file.url, file.response)));
  const state = await caches.open(stateCache);
  await state.put(stateKey, new Response(revision));

  // Retain two previous revisions so in-flight pages can finish loading their own scripts and CSS.
  const previous = (await caches.keys()).filter(name => name.startsWith(cachePrefix) &&
    revisionPattern.test(name.slice(cachePrefix.length)) && name !== cachePrefix + revision);
  await Promise.all(previous.slice(0, -2).map(name => caches.delete(name)));
  return revision;
}

function refreshRelease() {
  refreshInProgress ??= downloadRelease().finally(() => { refreshInProgress = undefined; });
  return refreshInProgress;
}

async function cachedPage(revision) {
  if (!revision) return null;
  const page = await caches.match(entry.href, { cacheName: cachePrefix + revision });
  return page ? { revision, page } : null;
}

async function servePage(request, saved, refresh) {
  const snapshot = await saved ?? await cachedPage(await refresh);
  if (!snapshot) return fetch(request);
  const { revision, page } = snapshot;

  // Pin scripts and CSS to the same revision as this page, even if another tab downloads an update.
  const html = (await page.text())
    .replace("</head>", '<meta name="coffee-republic-release" content="' + revision + '"></head>')
    .replace(/\b(src|href)="([^"]+\.(?:css|js))"/g, (original, attribute, file) => {
      if (!assets.has(new URL(file, scope).href)) return original;
      return attribute + '="' + file + "?" + revisionKey + "=" + revision + '"';
    });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function serveAsset(request, url, pinned) {
  const revision = pinned || await savedRelease();
  if (revision) {
    const response = await caches.match(url.href, { cacheName: cachePrefix + revision });
    if (response) return response;
  }
  return fetch(request);
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    await refreshRelease();
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await caches.delete(legacyCache);
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type !== "CHECK_APP_RELEASE" || !event.source) return;
  event.waitUntil((async () => {
    const saved = await savedRelease();
    if (saved) event.source.postMessage({ type: "APP_RELEASE", revision: saved });
    const revision = await refreshRelease().catch(() => null);
    if (revision && revision !== saved) event.source.postMessage({ type: "APP_RELEASE", revision });
  })());
});

const publicReviewSources = new Map([
  ["yandex-maps", ["Яндекс Карты", "Yandex Maps", "https://yandex.ru/maps/org/kofe_repablik/1353015756/reviews/?ll=135.070022%2C48.478852&z=13"]],
  ["2gis", ["2ГИС", "2GIS", "https://2gis.ru/khabarovsk/firm/70000001017399078/tab/reviews"]],
  ["google-maps", ["Google Maps", "Google Maps", "https://www.google.com/maps/place/Coffee+Republic/@48.478781,135.067409,17z/data=!4m8!3m7!1s0x5efaea21b3c38837:0xaa7355dea957936f!8m2!3d48.478781!4d135.0699839!9m1!1b1!16s%2Fg%2F11b75hskpx?entry=ttu&g_ep=EgoyMDI2MTIxNC4wIKXMDSoASAFQAw%3D%3D"]],
]);

// A provider's 2xx only means it accepted the message. Acknowledge after display.
async function showPush(alert, title, options) {
  await self.registration.showNotification(title, options);
  if (!/^[a-f0-9-]{36}$/.test(alert.receipt ?? "") || scope.origin !== "https://cofrep.com") return;
  try {
    await fetch("https://kqhbfyhixrnfvsvgekme.supabase.co/functions/v1/review-push/displayed", {
      method: "POST", body: JSON.stringify({ receipt: alert.receipt }), credentials: "omit",
      redirect: "error", signal: AbortSignal.timeout(6000),
    });
  } catch { /* Missing acknowledgement is inconclusive when offline. */ }
}

self.addEventListener("push", event => {
  let alert;
  try { alert = event.data?.json(); } catch { return; }
  if (!/^[a-f0-9-]{36,64}$/.test(alert?.id ?? "")) return;
  const spanish = alert.lang === "es";
  const icon = new URL("./icons/icon-192.png", scope).href;
  if (alert.kind === "check") {
    const title = spanish ? "Avisos de Coffee Republic" : "Уведомления Coffee Republic";
    event.waitUntil(showPush(alert, title, { icon, tag: "coffee-check-" + alert.id, data: { kind: "check" } }));
    return;
  }
  const source = publicReviewSources.get(alert?.platform);
  if (!source || !["test", "review"].includes(alert.kind)) return;
  if (alert.kind === "test" && alert.platform === "google-maps") {
    event.waitUntil(showPush(alert, spanish ? "Prueba · Google Maps" : "Проверка · Google Maps", {
      icon, tag: "coffee-test-google-maps", data: { kind: "check" },
      body: spanish ? "No hay una reseña nueva. Es una prueba del timbre." :
        "Нового отзыва нет. Это проверка уведомлений.",
    }));
    return;
  }
  const title = alert.kind === "test" ? (spanish ? "Aviso de prueba" : "Проверочное уведомление")
    : (spanish ? "Nueva reseña" : "Новый отзыв");
  event.waitUntil(showPush(alert, title + " · " + source[spanish ? 1 : 0], {
    icon,
    tag: "coffee-review-" + alert.id,
    data: { platform: alert.platform },
  }).then(async () => {
    if (alert.kind !== "review") return;
    for (const client of await self.clients.matchAll({ type: "window" })) {
      client.postMessage({ type: "COFFEE_REVIEW_RECEIVED" });
    }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  if (event.notification.data?.kind === "check") {
    event.waitUntil(self.clients.openWindow(new URL("?avisos=1", scope).href));
    return;
  }
  // Aviso de reseña: abre la app en la tarjeta de esa plataforma (marcada en rojo). Si la app ya
  // está abierta, la trae al frente. La plataforma sale de la lista propia, no del contenido del aviso.
  const platform = event.notification.data?.platform;
  if (!publicReviewSources.has(platform)) return;
  const target = new URL("./?nueva=" + encodeURIComponent(platform), scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find(client => typeof client.url === "string" && client.url.startsWith(scope.href));
    if (open?.focus) {
      await open.focus();
      open.postMessage({ type: "COFFEE_OPEN_PLATFORM", platform });
      return;
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin) return;
  if (event.request.mode === "navigate" &&
      (url.pathname === scope.pathname || url.pathname === entry.pathname)) {
    // Choose the saved page before starting the refresh. Only an empty cache waits for the network.
    const saved = savedRelease().then(cachedPage).catch(() => null);
    const refresh = saved.then(() => refreshRelease()).catch(() => null);
    event.waitUntil(refresh);
    event.respondWith(servePage(event.request, saved, refresh));
    return;
  }
  const candidate = url.searchParams.get(revisionKey);
  const pinned = revisionPattern.test(candidate ?? "") ? candidate : null;
  if (pinned) url.searchParams.delete(revisionKey);
  if (assets.has(url.href) || (pinned && previousAssets.has(url.href))) {
    event.respondWith(serveAsset(event.request, url, pinned));
  }
});
