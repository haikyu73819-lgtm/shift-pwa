const cache='koyomi-shell-v1'
const files=['./','./index.html','./app.js','./style.css','./core.js','./holidays.js','./manifest.webmanifest','./icon180.png','./icon192.png','./icon512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('koyomi-shell-')&&k!==cache)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 e.respondWith(caches.open(cache).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))
})
