/*!
 * sw.js — 일용근로자 일당 실수령 앱 전용 오프라인 셸
 * 캐시 접두사(dwp-)가 이 앱에만 묶여 있어 다른 앱 캐시를 건드리지 않습니다.
 * 파일을 고치면 VERSION 을 올려 주세요(config.js 의 version 과 맞추면 편합니다).
 */
'use strict';

var VERSION = '1.0.2';
var CACHE_NAME = 'dwp-v' + VERSION;
var CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './calc.js',
  './config.js',
  './app.js',
  './manifest.json',
  './privacy.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(CORE_ASSETS);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME && key.indexOf('dwp-') === 0) return caches.delete(key);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 페이지 이동은 네트워크 우선(최신 세법 반영), 실패하면 캐시로 엽니다.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  // 정적 자산은 stale-while-revalidate: 캐시를 바로 주고 뒤에서 갱신합니다.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var fetching = fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || fetching;
    })
  );
});
