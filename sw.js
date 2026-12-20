// Service worker de CaisseBoutique.
//
// Stratégie :
//  - Installation : pré-cache de toute l'application (liste générée par `npm run precache`).
//  - Pages (navigation) : cache d'abord (l'application est une page unique), repli sur hors-ligne.html.
//  - Fichiers statiques : cache d'abord, puis réseau (et mise en cache au passage).
//  - Mise à jour : le nouveau service worker attend ; l'application affiche « Nouvelle version
//    disponible » et ne le active que sur demande de l'utilisateur (message SKIP_WAITING).
//  - Les données (IndexedDB) ne passent jamais par le service worker.

const VERSION = 'e28726a629';
const PREFIXE = 'caisse-boutique-';
const CACHE = `${PREFIXE}${VERSION}`;

const FICHIERS = [
  /* PRECACHE:DEBUT */
  './',
  './index.html',
  './hors-ligne.html',
  './manifest.webmanifest',
  './donnees.json',
  './css/styles.css',
  './js/app.js',
  './js/calc.js',
  './js/composants.js',
  './js/config.js',
  './js/db.js',
  './js/demo.js',
  './js/fichiers.js',
  './js/icons-data.js',
  './js/pwa.js',
  './js/scanner.js',
  './js/store.js',
  './js/theme-init.js',
  './js/theme.js',
  './js/ui.js',
  './js/vues/approvisionnement.js',
  './js/vues/caisse.js',
  './js/vues/confirmation.js',
  './js/vues/encaissement.js',
  './js/vues/panier.js',
  './js/vues/reglages.js',
  './js/vues/stats.js',
  './js/vues/stock.js',
  './js/vues/ticket.js',
  './js/vues/ventes.js',
  './fonts/barlow-condensed-latin-700-normal.woff2',
  './fonts/barlow-condensed-latin-800-normal.woff2',
  './fonts/inter-latin-wght-normal.woff2',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon-maskable.svg',
  './icons/icon.svg',
  './img/produits/A01.svg',
  './img/produits/A02.svg',
  './img/produits/A03.svg',
  './img/produits/A04.svg',
  './img/produits/A05.svg',
  './img/produits/A06.svg',
  './img/produits/defaut.svg',
  /* PRECACHE:FIN */
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FICHIERS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const noms = await caches.keys();
      await Promise.all(noms.filter((n) => n.startsWith(PREFIXE) && n !== CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const requete = event.request;
  if (requete.method !== 'GET') return;
  const url = new URL(requete.url);
  if (url.origin !== self.location.origin) return;

  if (requete.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const coque = await cache.match('./index.html', { ignoreSearch: true });
        if (coque) return coque;
        try {
          return await fetch(requete);
        } catch {
          return (await cache.match('./hors-ligne.html')) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const enCache = await cache.match(requete, { ignoreSearch: true });
      if (enCache) return enCache;
      try {
        const reponse = await fetch(requete);
        if (reponse.ok && reponse.type === 'basic') cache.put(requete, reponse.clone());
        return reponse;
      } catch {
        return Response.error();
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const cible = new URL((event.notification.data && event.notification.data.url) || '#/stock', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      for (const f of fenetres) {
        if ('focus' in f) {
          f.navigate?.(cible);
          return f.focus();
        }
      }
      return self.clients.openWindow(cible);
    }),
  );
});
