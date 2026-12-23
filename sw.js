/* ============================================================================
   KUWAIT SMART HOME DASHBOARD — OFFLINE SERVICE WORKER (iOS 12.5.8 Compatible)
   Caches all core UI files locally inside the iPad so the dashboard still
   launches and runs even if Wi-Fi temporarily disconnects.
   ============================================================================ */

var CACHE_NAME = 'home-dashboard-v4';
var CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './data.js',
  './app.js',
  './manifest.json',
  './apple-touch-icon.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll(CORE_ASSETS);
    }).then(function() {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.map(function(k) {
          if (k !== CACHE_NAME) {
            return caches.delete(k);
          }
          return null;
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = req.url || '';
  // Always try network first for live weather/prayer/geo/HA APIs
  if (url.indexOf('api.open-meteo.com') !== -1 ||
      url.indexOf('api.aladhan.com') !== -1 ||
      url.indexOf('api.bigdatacloud.net') !== -1 ||
      url.indexOf('ipwho.is') !== -1 ||
      url.indexOf('/ha-proxy/') !== -1 ||
      url.indexOf('/api/') !== -1) {
    return;
  }

  // Network-first with offline cache fallback for core dashboard assets
  event.respondWith(
    fetch(req).then(function(resp) {
      if (resp && resp.status === 200 && resp.type === 'basic') {
        var copy = resp.clone();
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(req, copy);
        });
      }
      return resp;
    }).catch(function() {
      return caches.match(req).then(function(cached) {
        return cached || caches.match('./index.html');
      });
    })
  );
});
