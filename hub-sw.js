/* Tasone Stay OSAKA ハブ（トップページ）用 Service Worker
   ・2回目以降はページ・写真・フォントを端末に保存した分から即表示
   ・ページ本体と施設データは「最新を取りに行き、3秒で返ってこなければ保存分を表示」
   ・推し活ハブ（/oshi/）は自分の Service Worker を使うので、ここでは扱わない
   ・内容を変えたら下の VERSION を書き換えると、古い保存分は自動で消えます */
const VERSION = "hub-top-v1";
const CORE = VERSION + "-core";
const DATA = VERSION + "-data";
const MEDIA = VERSION + "-media";
const MEDIA_MAX = 150;
const BASE = new URL("./", self.location).pathname;          // 例：/tasone-stay-hub/
const isTop = (u) => u.origin === location.origin && (u.pathname === BASE || u.pathname === BASE + "index.html");

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CORE).then(c => c.add(BASE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("hub-top-") && !k.startsWith(VERSION)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function networkFirst(req, cacheName, timeout, key){
  return new Promise((resolve) => {
    let done = false;
    const fromCache = () => caches.match(key || req, { ignoreVary: true, ignoreSearch: !!key });
    const net = fetch(req).then(res => {
      if(res && res.ok){ const copy = res.clone(); caches.open(cacheName).then(c => c.put(key || req, copy)); }
      return res;
    });
    const timer = setTimeout(async () => { const hit = await fromCache(); if(hit && !done){ done = true; resolve(hit); } }, timeout);
    net.then(res => { if(!done){ done = true; clearTimeout(timer); resolve(res); } })
       .catch(async () => { clearTimeout(timer); if(done) return; const hit = await fromCache(); done = true; resolve(hit || new Response("", { status: 504, statusText: "offline" })); });
  });
}
async function trim(cacheName, max){
  const c = await caches.open(cacheName); const keys = await c.keys();
  for(let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
async function cacheFirst(req, cacheName){
  const hit = await caches.match(req.url, { ignoreVary: true });
  if(hit) return hit;
  let res;
  try{ res = await fetch(req.url, { mode: "cors", credentials: "omit" }); }
  catch(e){ return fetch(req); }
  if(res && res.ok){ const copy = res.clone(); caches.open(cacheName).then(c => c.put(req.url, copy)).then(() => trim(cacheName, MEDIA_MAX)); }
  return res;
}
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if(req.method !== "GET") return;
  const url = new URL(req.url);
  if(/google-analytics\.com|googletagmanager\.com|script\.google\.com/.test(url.host)) return;   // 計測・流入記録は触らない
  if(req.mode === "navigate"){ if(isTop(url)) e.respondWith(networkFirst(req, CORE, 3000, BASE)); return; }
  if(url.host === "docs.google.com" && url.pathname.includes("/gviz/")){ e.respondWith(networkFirst(req, DATA, 3000)); return; }
  if(/(^|\.)muscache\.com$|bstatic\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(url.host)) e.respondWith(cacheFirst(req, MEDIA));
});
