/* FitnessBuddy service worker */
const CACHE = "fitnessbuddy-v6";
const PRECACHE = ['./', './sync.js', './v2-lib.js', './auth-client.js', './index.html', './app.js', './data.js', './guides-index.js', './icons/apple-touch-icon.png', './icons/favicon.png', './icons/icon-192.png', './icons/icon-512.png', './manifest.webmanifest', './ratgeber/aufwaermen-und-regeneration.html', './ratgeber/herzfrequenz-zonen-wearables.html', './ratgeber/index.html', './ratgeber/kraft-und-ausdauer-kombinieren.html', './ratgeber/progressiv-trainieren-mit-kurzhanteln.html', './ratgeber/ruhepuls-und-hrv.html', './ratgeber/schraegbank-vs-negativbank.html', './ratgeber/zone-2-training-fuer-anfaenger.html', './datenschutz.html', './impressum.html', './robots.txt', './sitemap.xml', './styles.css', './sw.js', './thumbs/-t7fuZ0KhDA.jpg', './thumbs/0326dy_-CzM.jpg', './thumbs/0OWEtuS7-pE.jpg', './thumbs/0bWRPC49-KI.jpg', './thumbs/25xdtjbFPtw.jpg', './thumbs/2EyH9MN7hYE.jpg', './thumbs/3VcKaXpzqRo.jpg', './thumbs/3syYvAMgVGs.jpg', './thumbs/6I6AlMABLL8.jpg', './thumbs/6SS6K3lAwZ8.jpg', './thumbs/6TSP1TRMUzs.jpg', './thumbs/7AtIjR-QqVA.jpg', './thumbs/86lDgzxpCOQ.jpg', './thumbs/8XLxfXROrTo.jpg', './thumbs/ASdvN_XEl_c.jpg', './thumbs/CITtSuda0Fg.jpg', './thumbs/D7KaRcUTQeE.jpg', './thumbs/DGavj41F_Cs.jpg', './thumbs/FIfOHr46_LE.jpg', './thumbs/FQKfr1YDhEk.jpg', './thumbs/GFblCmuEE18.jpg', './thumbs/GTX63djcDEo.jpg', './thumbs/Gkh7ZF_lcGw.jpg', './thumbs/HWX93vAoLvw.jpg', './thumbs/HyCiZVMMDW4.jpg', './thumbs/IMALXhhHRKM.jpg', './thumbs/ITSmgn_BQgY.jpg', './thumbs/IgSjoXbpy1M.jpg', './thumbs/IhZLB48kluc.jpg', './thumbs/J9zXkxUAfUA.jpg', './thumbs/JaZNYM3zAP0.jpg', './thumbs/Jvj2wV0vOYU.jpg', './thumbs/KRN38chlkds.jpg', './thumbs/MeIiIdhvXT4.jpg', './thumbs/Mk5dUWaZVGk.jpg', './thumbs/Mr-l0Kvowi4.jpg', './thumbs/MxfVDZrsdZ0.jpg', './thumbs/OlZswurXg_0.jpg', './thumbs/Pf1nDoqx_1A.jpg', './thumbs/PhTDzR0TpZs.jpg', './thumbs/QhGU5cmNZds.jpg', './thumbs/QxIkewXvv1k.jpg', './thumbs/R8jArZG2J6Q.jpg', './thumbs/SKPab2YC8BE.jpg', './thumbs/SSxB3m5qRas.jpg', './thumbs/SkNsa3eBwLA.jpg', './thumbs/T55MKVmc0G0.jpg', './thumbs/TUHL8dXFvTg.jpg', './thumbs/Tgi5SNDbBZQ.jpg', './thumbs/U3Y58Kyw7Xw.jpg', './thumbs/V-eGCkjMtWE.jpg', './thumbs/XHkI03S6Pls.jpg', './thumbs/XaegZzSbtr0.jpg', './thumbs/XckEEwa1BPI.jpg', './thumbs/XeN4pEZZJNI.jpg', './thumbs/Y_7aHqXeCfQ.jpg', './thumbs/ZhPOEQJRzBU.jpg', './thumbs/Zr-PtqcpeWM.jpg', './thumbs/ZrpRBgswtHs.jpg', './thumbs/_K_di6h2-Wg.jpg', './thumbs/_ZEIwijWYUA.jpg', './thumbs/_nIsSXWs5iU.jpg', './thumbs/bt5b9x9N0KU.jpg', './thumbs/bxn9FBrt4-A.jpg', './thumbs/cnyTQDSE884.jpg', './thumbs/d6Ba29xFBnw.jpg', './thumbs/e_f5oodNEcI.jpg', './thumbs/ejPpyLKZ1L4.jpg', './thumbs/f-zkPiAlpQw.jpg', './thumbs/fYqswDVbJDg.jpg', './thumbs/hChjZQhX1Ls.jpg', './thumbs/idAvu2HvqSQ.jpg', './thumbs/ir5PsbniVSc.jpg', './thumbs/j2OdaGOmHlM.jpg', './thumbs/jTQWYdWLvys.jpg', './thumbs/k4q6HkT99iA.jpg', './thumbs/kGhDnFwMY3E.jpg', './thumbs/kumcfSyxqL4.jpg', './thumbs/m-S9H2XVvYg.jpg', './thumbs/qLBImHhCXSw.jpg', './thumbs/qS-NxtfG4qw.jpg', './thumbs/sTvekaq6vOU.jpg', './thumbs/sjlsISvHyZs.jpg', './thumbs/soxrZlIl35U.jpg', './thumbs/tZUYS7X50so.jpg', './thumbs/ttvfGg9d76c.jpg', './thumbs/u5dkii8IJMo.jpg', './thumbs/uLVt6u15L98.jpg', './thumbs/uUGDRwge4F8.jpg', './thumbs/usZgF8TBWcA.jpg', './thumbs/v_c67Omje48.jpg', './thumbs/wUbsMNkkpLk.jpg', './thumbs/wkD8rjkodUI.jpg', './thumbs/wxwY7GXxL4k.jpg', './thumbs/x0XkmM34BPI.jpg', './thumbs/xDt6qbKgLkY.jpg', './thumbs/xEDnlOxeJH4.jpg', './thumbs/yAbg3_pJKvw.jpg', './thumbs/yH-oSzE5_g0.jpg', './thumbs/ykJmrZ5v0Oo.jpg', './videos/bench-angles.mp4', './videos/decline-press.mp4', './videos/home-gym.mp4', './videos/kb-swing.mp4', './videos/posters/bench-angles.jpg', './videos/posters/decline-press.jpg', './videos/posters/home-gym.jpg', './videos/posters/kb-swing.jpg', './zonen-rechner.js'];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Datei für Datei, Redirects auflösen — addAll scheitert sonst an 301/307.
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        const res = await fetch(url, { redirect: "follow", cache: "reload" });
        if (res && res.ok) await cache.put(url, res);
      } catch (err) { /* einzelne Datei darf die Installation nicht verhindern */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function cachedPage(url) {
  const candidates = [url.href, url.pathname];
  if (url.pathname.endsWith(".html")) candidates.push(url.pathname.replace(/\.html$/, ""));
  else if (!url.pathname.endsWith("/") && !/\.[a-z0-9]+$/i.test(url.pathname)) candidates.push(url.pathname + ".html");
  if (url.pathname.endsWith("/")) candidates.push(url.pathname + "index.html");
  for (const key of candidates) {
    const hit = await caches.match(key);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")
      || url.pathname === "/auth" || url.pathname.startsWith("/auth/")) {
    event.respondWith(fetch(req));
    return;
  }

  const accept = req.headers.get("accept") || "";
  const isPage = req.mode === "navigate" || accept.includes("text/html");

  // Wichtig: fetch(req.url) statt fetch(req). Navigationsrequests haben oft
  // redirect:"manual"; in Kombination mit 307 von Workers (*.html → ohne Endung)
  // bricht Safari/Chrome die Navigation ab ("Seite nicht erreichbar").
  const load = () => fetch(url.href, { redirect: "follow", credentials: "same-origin", cache: "no-cache" });

  if (isPage) {
    event.respondWith((async () => {
      try {
        const fresh = await load();
        if (fresh && fresh.ok) {
          const copy = fresh.clone();
          caches.open(CACHE).then((cache) => cache.put(url.pathname, copy));
        }
        return fresh;
      } catch {
        return (await cachedPage(url))
          || (url.pathname.includes("/ratgeber/") ? await caches.match("./ratgeber/index.html") : null)
          || (await caches.match("./index.html"));
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return load().then((res) => {
        if (res && res.ok && (res.type === "basic" || res.type === "default")) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req));
    })
  );
});
/* fb-v2-mime */
