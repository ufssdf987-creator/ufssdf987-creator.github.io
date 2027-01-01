/*!
 * sw.js — 공항 주차요금 계산기 & 장기주차 vs 택시·버스 비교 오프라인 앱 셸
 * 파일을 고치면 VERSION 을 올려 주세요(빌드가 자동으로 한 칸 올립니다).
 * 캐시 접두사(parkingfee-)가 이 앱에만 묶여 있어 다른 앱 캐시를 건드리지 않습니다.
 */
'use strict';

var VERSION = '1.0.1';
var CACHE_NAME = 'parkingfee-v' + VERSION;
var CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './calc.js',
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
        if (key !== CACHE_NAME && key.indexOf('parkingfee-') === 0) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(function () {
        return caches.match('./index.html');
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match('./index.html');
      });
    })
  );
});
