/*!
 * fx.js — 실시간 환율 (KRW 기준, API 키 없음)
 * ------------------------------------------------------------------
 *  · 1순위: https://open.er-api.com/v6/latest/KRW  (무료·HTTPS·CORS)
 *  · 2순위: https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json
 *  · 성공값은 6시간 캐시(localStorage)하고, 네트워크가 없으면 캐시 → 앱 기본값 순서로 물러섭니다.
 *  · 반환 단위: 1 단위 외화 = ? 원 (예: USD 1,450.2)
 *  · 실패해도 콘솔 오류를 내지 않습니다(모든 경로 catch).
 */
(function (root) {
  'use strict';

  var CACHE_KEY = 'fx.krw.v1';
  var TTL = 6 * 60 * 60 * 1000; // 6시간
  var TIMEOUT = 6000;

  function nowIso() {
    var d = new Date();
    var off = -d.getTimezoneOffset() / 60;
    var sign = off >= 0 ? '+' : '-';
    var abs = Math.abs(off);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) +
      ' (UTC' + sign + abs + ')';
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || !obj.rates) return null;
      return obj;
    } catch (e) { return null; }
  }
  function writeCache(obj) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(obj)); } catch (e) { /* 무시 */ }
  }

  function fetchJson(url) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; reject(new Error('timeout')); }
      }, TIMEOUT);
      try {
        fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
          .then(function (res) {
            if (!res.ok) throw new Error('http ' + res.status);
            return res.json();
          })
          .then(function (json) {
            if (done) return;
            done = true; clearTimeout(timer); resolve(json);
          })
          .catch(function (err) {
            if (done) return;
            done = true; clearTimeout(timer); reject(err);
          });
      } catch (e) {
        done = true; clearTimeout(timer); reject(e);
      }
    });
  }

  /* KRW→X 비율을 '1단위 외화 = ?원'으로 뒤집는다. */
  function invert(rates) {
    var out = {};
    Object.keys(rates || {}).forEach(function (code) {
      var v = Number(rates[code]);
      if (isFinite(v) && v > 0 && code !== 'KRW') out[code] = 1 / v;
    });
    return out;
  }

  function parseErApi(json) {
    if (!json || json.result !== 'success' || !json.rates) return null;
    return {
      rates: invert(json.rates),
      date: json.time_last_update_utc || '',
      ts: Date.now(),
      source: 'open.er-api.com'
    };
  }
  function parseJsdelivr(json) {
    if (!json || !json.krw) return null;
    return {
      rates: invert(json.krw),
      date: json.date || '',
      ts: Date.now(),
      source: 'currency-api (fawazahmed0)'
    };
  }

  var state = { data: readCache(), loading: false, error: false };
  function disabled() {
    try { return /(?:^|[?&])fx=off(?:&|$)/.test((root.location && root.location.search) || ''); }
    catch (e) { return false; }
  }

  function refresh() {
    if (disabled()) return Promise.resolve(null);
    if (state.loading) return Promise.resolve(state.data);
    state.loading = true;
    state.error = false;
    var urls = [
      'https://open.er-api.com/v6/latest/KRW',
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json'
    ];
    function attempt(i) {
      if (i >= urls.length) return Promise.reject(new Error('all failed'));
      return fetchJson(urls[i]).then(function (json) {
        var parsed = i === 0 ? parseErApi(json) : parseJsdelivr(json);
        if (!parsed || !Object.keys(parsed.rates).length) throw new Error('bad payload');
        return parsed;
      }).catch(function () { return attempt(i + 1); });
    }
    return attempt(0).then(function (data) {
      data.fetchedAt = nowIso();
      state.data = data;
      state.loading = false;
      writeCache(data);
      return data;
    }).catch(function () {
      state.loading = false;
      state.error = true;
      return state.data; // 캐시(있으면) 또는 null
    });
  }

  function rate(code) {
    if (!state.data || !state.data.rates) return null;
    var v = state.data.rates[String(code || '').toUpperCase()];
    return isFinite(v) && v > 0 ? v : null;
  }

  function ageText() {
    if (!state.data || !state.data.ts) return '';
    var mins = Math.round((Date.now() - state.data.ts) / 60000);
    if (mins < 2) return '방금';
    if (mins < 60) return mins + '분 전';
    var h = Math.round(mins / 60);
    if (h < 24) return h + '시간 전';
    return Math.round(h / 24) + '일 전';
  }

  function isFresh() {
    return !!(state.data && state.data.ts && (Date.now() - state.data.ts) < TTL);
  }

  root.FX = {
    refresh: refresh,
    rate: rate,
    isFresh: isFresh,
    ageText: ageText,
    status: function () { return state; },
    cached: readCache,
    disabled: disabled
  };
})(typeof window !== 'undefined' ? window : globalThis);
