/* Build replaces PRECACHE and VERSION. Private API/files are never cached here. */
const VERSION='mashina-dev';
const PRECACHE=['/','/index.html','/manifest.webmanifest','/volvo-demo.webp','/porsche-demo.webp','/icon-192.png','/icon-512.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(PRECACHE)));self.skipWaiting()});
const LANGUAGE_CACHE = 'mashina-language';
const LANGUAGE_KEY = '/.mashina-language';
const REMINDERS = /* LOCALIZED_REMINDERS */ {};
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==VERSION && key!==LANGUAGE_CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
event.respondWith(caches.open(VERSION).then(async cache=>{const hit=await cache.match(event.request);if(hit)return hit;try{const response=await fetch(event.request);if(response.ok)await cache.put(event.request,response.clone());return response}catch(error){if(event.request.mode==='navigate')return (await cache.match('/index.html'))||Response.error();throw error}}))});

/* Store just a locale code, separate from the versioned app shell. */
self.addEventListener('message', event => {
  const { type, locale } = event.data || {};
  if (type !== 'mashina-locale' || typeof locale !== 'string' || !Object.hasOwn(REMINDERS,locale)) return;
  event.waitUntil(caches.open(LANGUAGE_CACHE)
    .then(cache => cache.put(LANGUAGE_KEY,new Response(locale)))
    .catch(() => {}));
});

/* Deliberately ignore remote text/URLs: no vehicle data on the lock screen. */
self.addEventListener('push',event=>{event.waitUntil((async () => {
  let lang = 'ru';
  try {
    const cache = await caches.open(LANGUAGE_CACHE);
    const saved = await (await cache.match(LANGUAGE_KEY))?.text();
    if (saved && Object.hasOwn(REMINDERS,saved)) lang = saved;
  } catch { /* Storage is optional. */ }
  await self.registration.showNotification('MASHINA',{
    body: REMINDERS[lang] || 'Есть напоминание об обслуживании. Откройте свой гараж.',
    lang, dir: lang === 'ar' ? 'rtl' : 'ltr',
    icon:'/icon-192.png',badge:'/icon-192.png',tag:'mashina-reminders'
  });
})())});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{const same=clients.find(client=>new URL(client.url).origin===self.location.origin);if(same){await same.focus();await same.navigate('/')}else await self.clients.openWindow(new URL('/',self.location.origin).href)}))});
