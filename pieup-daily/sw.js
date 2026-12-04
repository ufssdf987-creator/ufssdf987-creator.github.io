/*!
 * sw.js — 오프라인에서도 열리는 정적 앱 셸
 * ------------------------------------------------------------------
 * 파일을 고치면 VERSION 을 올려 주세요(index.html 의 ?v=, config.js version 과 맞춥니다).
 *  · 문서(HTML)·CSS·JS : network-first → 새 배포가 있으면 즉시 새 파일
 *  · 아이콘·캡처 이미지 : cache-first + 백그라운드 갱신
 */
'use strict';

var VERSION = '1.1.0';
var CACHE_NAME = 'pd-v' + VERSION;

var CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './config.js',
  './manifest.json',
  './privacy.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/og-image.png'
];

var FRESH_RE = /\.(?:html?|css|js)$/i;

function isFreshRequest(req, url) {
  if (req.mode === 'navigate') return true;
  if (FRESH_RE.test(url.pathname)) return true;
  return url.pathname === '/' || url.pathname.slice(-1) === '/';
}

function networkFirst(req) {
  return fetch(req, { cache: 'no-store' }).then(function (res) {
    if (res && (res.ok || res.type === 'opaque')) {
      var copy = res.clone();
      caches.open(CACHE_NAME).then(function (cache) {
        cache.put(req, copy).catch(function () { });
      });
    }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate' || FRESH_RE.test(new URL(req.url).pathname)) {
        return caches.match('./index.html', { ignoreSearch: true }).then(function (shell) {
          return shell || Response.error();
        });
      }
      return Response.error();
    });
  });
}

function staleWhileRevalidate(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    var fresh = fetch(req).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(req, copy).catch(function () { });
        });
      }
      return res;
    }).catch(function () { return hit || Response.error(); });
    return hit || fresh;
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(CORE_ASSETS.map(function (asset) {
        return cache.add(new Request(asset, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (isFreshRequest(req, url)) { event.respondWith(networkFirst(req)); return; }
  event.respondWith(staleWhileRevalidate(req));
});
