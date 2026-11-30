const CACHE_NAME = 'jarvis-v14';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css?v=14',
  './js/core.js?v=14',
  './js/finance.js?v=14',
  './js/voice.js?v=14',
  './js/health.js?v=14',
  './js/council.js?v=14'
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
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;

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
    icon: new URL('./icon-512.jpg', self.location.href).href,
    badge: new URL('./icon-512.jpg', self.location.href).href,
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
