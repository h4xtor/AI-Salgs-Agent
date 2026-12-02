const CACHE='aisalg-local-web-v5';
const ASSETS=['./','./index.html','./style.css','./manifest.webmanifest','./app.mjs','./engine.mjs','./draft.mjs','./ocr.js','./vision-evidence.mjs','./price-panel.mjs','./pricing.mjs','./marketplace-handoff.mjs'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('aisalg-local-web-')&&k!==CACHE).map(k=>caches.delete(k))))])));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});
