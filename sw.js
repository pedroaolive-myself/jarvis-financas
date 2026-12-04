const CACHE_NAME = 'jarvis-v33';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css?v=33',
  './js/core.js?v=33',
  './js/finance.js?v=33',
  './js/voice.js?v=33',
  './js/health.js?v=33',
  './js/council_ui_v3.js?v=33',
  './js/council.js?v=33'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(
        CORE_ASSETS.map((url) => cache.add(url).catch(() => null))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'GET_SW_VERSION' && e.ports?.[0]) {
    e.ports[0].postMessage({ version: CACHE_NAME });
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

  // === WEB SHARE TARGET (RECEBE COMPROVANTE COMPARTILHADO PELO ANDROID) ===
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const formData = await e.request.formData();
        const file = formData.get('comprovante');
        if (file && typeof file !== 'string') {
          const cache = await caches.open('jarvis-share-inbox');
          await cache.put(
            new URL('./__shared_file__', self.location.href).href,
            new Response(file, {
              headers: {
                'Content-Type': file.type || 'application/octet-stream',
                'X-File-Name': encodeURIComponent(file.name || 'comprovante.jpg')
              }
            })
          );
        }
      } catch {}
      return Response.redirect(new URL('./index.html?shared=1', self.location.href).href, 303);
    })());
    return;
  }

  if (e.request.method !== 'GET') return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});


// === RECEBIMENTO DE ALERTAS PROATIVOS (MESMO COM O APP FECHADO) ===
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch {}

  const title = data.title || 'Conselho OS';
  const maxAct = (typeof Notification !== 'undefined' && Notification.maxActions) ? Notification.maxActions : 2;
  const actions = Array.isArray(data.actions) ? data.actions.slice(0, maxAct) : [];

  const options = {
    body: data.body || 'Nova atualização do Conselho.',
   icon: data.icon || new URL('./icon-512.png', self.location.href).href,
badge: new URL('./icon-512.png', self.location.href).href,
    badge: new URL('./icon-512.png', self.location.href).href,
    tag: data.tag || 'council-pulse',
    renotify: true,
    vibrate: [150, 70, 150],
    actions,
    data: {
      action_token: data.action_token || null,
      pulse_url: data.pulse_url || null
    }
  };

  e.waitUntil(self.registration.showNotification(title, options));
});

// === RESPOSTA EM SEGUNDO PLANO (BOTÕES "JÁ BEBI", "+20 MIN") ===
self.addEventListener('notificationclick', (e) => {
  const notif = e.notification;
  const data = notif.data || {};
  const action = e.action;
  notif.close();

  if (action && data.action_token && data.pulse_url) {
    e.waitUntil(
      fetch(data.pulse_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'responder_notificacao',
          action_token: data.action_token,
          decisao: action
        })
      }).catch(() => {})
    );
    return;
  }

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      return self.clients.openWindow('./');
    })
  );
});
