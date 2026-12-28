/*!
 * app.js — Korea Travel Budget & Tax Refund Calculator
 * Math lives in calc.js, settings in config.js.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1 (2026-12-28): 금액 입력칸 천 단위 콤마 ─────────────
     · HTML: input[data-pk-money="int|dec"] — int는 정수만, dec는 소수점 보존
     · 화면 표시만 콤마(1,234,567) · 상태·계산에는 콤마 없는 숫자만 넘긴다
     · .value 대입(초기·예시·복원·초기화)은 자동으로 콤마 표시
     · 캐럿은 '앞의 숫자(소수점 포함) 개수' 기준으로 유지한다 */
  function pkCommaFormat(v, allowDec) {
    var s = String(v == null ? '' : v);
    if (allowDec) {
      s = s.replace(/[^0-9.]/g, '');
      var dot = s.indexOf('.');
      var head = (dot < 0 ? s : s.slice(0, dot)).replace(/^0+(?=\d)/, '');
      var frac = dot < 0 ? null : s.slice(dot + 1).replace(/\./g, '');
      if (head) head = head.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (frac != null) return (head || '0') + '.' + frac;
      return head;
    }
    var d = s.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
    return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  }
  function pkRawNum(v) { return String(v == null ? '' : v).replace(/,/g, ''); }
  function pkFormatInput(el) {
    var mode = el && el.getAttribute ? el.getAttribute('data-pk-money') : null;
    if (!mode) return el ? String(el.value == null ? '' : el.value) : '';
    var allowDec = mode === 'dec';
    var oldVal = String(el.value == null ? '' : el.value);
    var caret = null;
    try { if (typeof el.selectionStart === 'number' && document.activeElement === el) caret = el.selectionStart; } catch (e) { /* ignore */ }
    var sigOf = function (t) { return allowDec ? String(t).replace(/[^0-9.]/g, '').length : String(t).replace(/[^0-9]/g, '').length; };
    var sigBefore = caret == null ? null : sigOf(oldVal.slice(0, caret));
    var formatted = pkCommaFormat(oldVal, allowDec);
    if (formatted !== oldVal) {
      el.value = formatted;
      if (caret != null) {
        var pos = 0, seen = 0;
        while (pos < formatted.length && seen < sigBefore) {
          var ch = formatted.charAt(pos);
          if (allowDec ? ((ch >= '0' && ch <= '9') || ch === '.') : (ch >= '0' && ch <= '9')) seen++;
          pos++;
        }
        try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      }
    }
    return pkRawNum(formatted);
  }
  (function pkInstallCommaInputs() {
    if (typeof HTMLInputElement === 'undefined' || typeof document === 'undefined') return;
    try {
      var desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (!desc || !desc.set || !desc.get || desc.set.__pkComma) return;
      var pkSetter = function (v) {
        var mode = this.getAttribute && this.getAttribute('data-pk-money');
        if (mode) v = pkCommaFormat(v, mode === 'dec');
        desc.set.call(this, v);
      };
      pkSetter.__pkComma = true;
      Object.defineProperty(HTMLInputElement.prototype, 'value', {
        configurable: true, enumerable: desc.enumerable, get: desc.get, set: pkSetter
      });
      document.addEventListener('input', function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute('data-pk-money')) pkFormatInput(t);
      }, true);
    } catch (e) { /* 구형 브라우저는 콤마 없이 동작 */ }
  })();

  var C = window.KoreaTripCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js failed to load.');
    return;
  }

  var STORE_KEY = 'ktr.state.v1';
  var THEME_KEY = 'ktr.theme';
  var TABS = ['budget', 'refund', 'guide'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function krw(n) { return 'KRW ' + Math.round(Math.abs(n || 0)).toLocaleString('en-US'); }
  function krwShort(v) {
    var n = Math.abs(v || 0);
    if (n >= 1000000) return 'KRW ' + (n / 1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return 'KRW ' + Math.round(n / 1000) + 'K';
    return krw(n);
  }
  function sym(code) {
    var hit = C.CURRENCIES.filter(function (c) { return c.code === code; })[0];
    return hit ? hit.symbol : '';
  }
  function fxMoney(amount, code) {
    var n = Math.abs(amount || 0);
    var digits = n >= 1000 ? 0 : (n >= 10 ? 0 : 2);
    return sym(code) + n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function pct(v, d) { return (Number(v) || 0).toFixed(d == null ? 1 : d) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  var state = {
    tab: 'budget',
    currency: 'USD',
    fxAuto: true,
    rate: C.RATES.USD,
    nights: 4,
    people: 2,
    hotel: 120,
    food: 45,
    transport: 8,
    activities: 20,
    shopping: 300,
    receipts: 3,
    transferKRW: 13000,
    roundTrip: true
  };

  function per() {
    var hit = C.CURRENCIES.filter(function (c) { return c.code === state.currency; })[0];
    return hit ? hit.per : 1;
  }

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    if (C.RATES[raw.currency]) state.currency = raw.currency;
    ['rate', 'hotel', 'food', 'transport', 'activities', 'shopping'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    ['nights', 'people', 'receipts'].forEach(function (k) {
      var v = parseInt(raw[k], 10);
      if (isFinite(v) && v > 0) state[k] = v;
    });
    if (raw.transferKRW != null) state.transferKRW = parseFloat(raw.transferKRW) || 0;
    if (typeof raw.roundTrip === 'boolean') state.roundTrip = raw.roundTrip;
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    }, 160);
  }

  var el = {};
  function cacheEls() {
    el.currency = $('#inCurrency');
    el.rate = $('#inRate');
    el.rateBadge = $('#rateBadge');
    el.rateUnit = $('#rateUnit');
    el.nights = $('#inNights');
    el.people = $('#inPeople');
    el.nightsBadge = $('#nightsBadge');
    el.peopleBadge = $('#peopleBadge');
    el.daysNote = $('#daysNote');
    el.hotel = $('#inHotel');
    el.food = $('#inFood');
    el.transport = $('#inTransport');
    el.activities = $('#inActivities');
    el.shopping = $('#inShopping');
    el.receipts = $('#inReceipts');
    el.transfer = $('#inTransfer');
    el.roundTrip = $('#inRoundTrip');
    el.receiptsBadge = $('#receiptsBadge');
    el.qsKRW = $('#qsKRW');
    el.qsFX = $('#qsFX');
    el.qsDay = $('#qsDay');
    el.totalKRW = $('#totalKRW');
    el.totalFX = $('#totalFX');
    el.totalBadge = $('#totalBadge');
    el.breakRows = $('#breakRows');
    el.statPerson = $('#statPerson');
    el.statDay = $('#statDay');
    el.statRefund = $('#statRefund');
    el.statNet = $('#statNet');
    el.insight = $('#insight');
    el.refundKRW = $('#refundKRW');
    el.refundFX = $('#refundFX');
    el.refundBadge = $('#refundBadge');
    el.refundRows = $('#refundRows');
    el.refundInsight = $('#refundInsight');
    el.refundTableRows = $('#refundTableRows');
    el.toast = $('#toast');
    el.footerDisclosure = $('#footerDisclosure');
  }

  function input() {
    return {
      rate: state.rate,
      nights: state.nights,
      people: state.people,
      hotel: state.hotel,
      food: state.food,
      transport: state.transport,
      activities: state.activities,
      shopping: state.shopping,
      receipts: state.receipts,
      transferKRW: state.transferKRW,
      roundTrip: state.roundTrip
    };
  }

  /* ── rendering ───────────────────────────────────────── */
  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function renderBudget(b) {
    el.qsKRW.textContent = krwShort(b.krw.total);
    el.qsFX.textContent = fxMoney(b.fx.total, state.currency);
    el.qsDay.textContent = krwShort(b.perPersonDay);

    el.totalKRW.textContent = krw(b.krw.total);
    el.totalFX.textContent = fxMoney(b.fx.total, state.currency) + ' · ' + b.days + ' days · ' + b.people + (b.people > 1 ? ' people' : ' person');
    el.totalBadge.textContent = b.days + ' days';

    el.breakRows.innerHTML = rows([
      { label: 'Hotel', note: state.nights + ' nights · per room', value: krw(b.krw.hotel) },
      { label: 'Food & drinks', note: state.people + ' × ' + b.days + ' days', value: krw(b.krw.food) },
      { label: 'Local transport', note: 'T-money, subway & bus', value: krw(b.krw.transport) },
      { label: 'Activities', note: 'Tickets & tours', value: krw(b.krw.activities) },
      { label: 'Shopping', note: 'Refund applies below', value: krw(b.krw.shopping) },
      { label: 'Airport transfer', note: state.roundTrip ? 'return included' : 'one way', value: krw(b.krw.transfer) },
      { label: 'Total', value: krw(b.krw.total), strong: true },
      { label: 'In ' + state.currency, value: fxMoney(b.fx.total, state.currency) }
    ]);

    el.statPerson.textContent = krw(b.perPerson);
    el.statDay.textContent = krw(b.perPersonDay);
    el.statRefund.textContent = b.refund.refund > 0 ? krw(b.refund.refund) : '—';
    el.statNet.textContent = krw(b.net);

    var cats = [
      ['hotel', 'Hotel'], ['shopping', 'Shopping'], ['food', 'Food'],
      ['activities', 'Activities'], ['transport', 'Local transport'], ['transfer', 'Airport transfer']
    ].map(function (c) { return { label: c[1], share: b.shares[c[0]] }; })
      .sort(function (x, y) { return y.share - x.share; });
    el.insight.textContent = b.krw.total > 0
      ? cats[0].label + ' is the biggest line at ' + pct(cats[0].share * 100, 0) + ' of the budget. Per person per day you are budgeting ' + krw(b.perPersonDay) + '.'
      : 'Add your costs to see the split.';
  }

  function renderRefund(b) {
    var r = b.refund;
    el.refundKRW.textContent = krw(r.refund);
    el.refundFX.textContent = fxMoney(C.fromKRW(r.refund, state.rate), state.currency) + ' · ' + pct(r.pct * 100, 1) + ' of shopping';
    el.refundBadge.textContent = !r.eligible ? 'Below minimum' : r.immediate ? 'Immediate refund' : 'Airport refund';
    el.refundRows.innerHTML = rows([
      { label: 'Shopping total', value: krw(b.krw.shopping) },
      { label: 'VAT inside (10/110)', value: krw(r.vat) },
      { label: 'Receipts', value: r.receipts + ' × ' + krw(r.perReceipt) },
      { label: 'Refund per receipt', value: r.perRefund > 0 ? krw(r.perRefund) : 'not eligible' },
      { label: 'Estimated refund', value: krw(r.refund), strong: true },
      { label: 'Net cost after refund', value: krw(b.net) }
    ]);
    el.refundInsight.textContent = r.note;

    var sizes = [15000, 30000, 50000, 100000, 300000, 500000, 1000000, 2000000, 5000000];
    el.refundTableRows.innerHTML = sizes.map(function (p) {
      var amount = C.refundOf(p);
      return '<tr><td>' + krw(p) + '</td><td>' + krw(C.vatInside(p)) + '</td><td>' + krw(amount) + '</td><td>' + pct(amount / p * 100, 1) + '</td></tr>';
    }).join('');
  }

  function update() {
    var p = per();
    el.rateBadge.textContent = state.currency === 'KRW' ? 'KRW 1 = 1' : 'KRW ' + (state.rate * p).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' / ' + (p > 1 ? '¥' + p : sym(state.currency) + '1');
    el.rateUnit.textContent = state.currency === 'KRW' ? 'KRW' : p > 1 ? 'KRW / ¥100' : 'KRW';
    ['hotel', 'food', 'transport', 'activities', 'shopping'].forEach(function (k) {
      var unit = document.getElementById(k + 'Unit');
      if (unit) unit.textContent = sym(state.currency);
    });
    el.nightsBadge.textContent = state.nights + ' nights';
    el.peopleBadge.textContent = String(state.people);
    el.receiptsBadge.textContent = String(state.receipts);
    el.daysNote.textContent = state.nights + ' nights counts as ' + (state.nights + 1) + ' food and transport days.';
    var b = C.budget(input());
    renderBudget(b);
    renderRefund(b);
  }

  /* ── inputs ──────────────────────────────────────────── */
  function bindNumber(inputEl, key, min, max, isInt) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(inputEl.value));
      if (!isFinite(v)) v = min;
      v = clamp(v, min, max);
      state[key] = isInt ? Math.round(v) : v;
      update();
      saveState();
    });
  }

  function syncInputs() {
    el.currency.value = state.currency;
    el.rate.value = (state.rate * per()).toFixed(per() > 1 ? 2 : 2);
    el.nights.value = state.nights;
    el.people.value = state.people;
    el.hotel.value = state.hotel;
    el.food.value = state.food;
    el.transport.value = state.transport;
    el.activities.value = state.activities;
    el.shopping.value = state.shopping;
    el.receipts.value = state.receipts;
    el.transfer.value = String(state.transferKRW);
    el.roundTrip.checked = state.roundTrip;
  }

  function initCurrency() {
    if (!el.currency) return;
    el.currency.addEventListener('change', function () {
      var code = el.currency.value;
      if (!C.RATES[code]) return;
      var oldRate = state.rate;
      var newRate = (state.fxAuto && liveRate(code)) || C.RATES[code];
      if (oldRate > 0 && newRate > 0) {
        ['hotel', 'food', 'transport', 'activities', 'shopping'].forEach(function (k) {
          var v = state[k] * oldRate / newRate;
          state[k] = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
        });
      }
      state.currency = code;
      state.rate = newRate;
      syncInputs();
      update();
      saveState();
      toast(code === 'KRW' ? 'Prices are now in KRW.' : 'Prices converted to ' + code + '.');
    });
    if (el.rate) el.rate.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.rate.value));
      if (!isFinite(v) || v <= 0) return;
      state.rate = v / per();
      state.fxAuto = false;
      update();
      saveState();
    });
  }

  function initPresets() {
    var ex = $('#fillExample');
    if (ex) ex.addEventListener('click', function () {
      state.nights = 5;
      state.people = 2;
      state.hotel = C.fromKRW(140000, state.rate);
      state.food = C.fromKRW(55000, state.rate);
      state.transport = C.fromKRW(9000, state.rate);
      state.activities = C.fromKRW(20000, state.rate);
      state.shopping = C.fromKRW(400000, state.rate);
      state.receipts = 3;
      state.transferKRW = 13000;
      state.roundTrip = true;
      syncInputs();
      update();
      saveState();
      toast('Mid-range example loaded: 5 nights, 2 people.');
    });
    var presets = {
      budget: [45000, 25000, 6000, 5000],
      mid: [140000, 55000, 9000, 20000],
      comfort: [280000, 110000, 18000, 45000]
    };
    $$('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = presets[b.getAttribute('data-preset')];
        if (!p) return;
        var round = function (krwAmount) { var v = C.fromKRW(krwAmount, state.rate); return v >= 100 ? Math.round(v) : Math.round(v * 10) / 10; };
        state.hotel = round(p[0]);
        state.food = round(p[1]);
        state.transport = round(p[2]);
        state.activities = round(p[3]);
        syncInputs();
        update();
        saveState();
        toast(b.textContent + ' daily rates loaded.');
      });
    });
    if (el.transfer) el.transfer.addEventListener('change', function () {
      state.transferKRW = parseFloat(pkRawNum(el.transfer.value)) || 0;
      update();
      saveState();
    });
    if (el.roundTrip) el.roundTrip.addEventListener('change', function () {
      state.roundTrip = el.roundTrip.checked;
      update();
      saveState();
    });
  }

  /* ── tabs, theme, share ──────────────────────────────── */
  function switchTab(name) {
    if (TABS.indexOf(name) < 0) name = 'budget';
    state.tab = name;
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    $$('.panel').forEach(function (p) {
      var on = p.id === 'panel' + name.charAt(0).toUpperCase() + name.slice(1);
      p.classList.toggle('is-active', on);
      p.hidden = !on;
    });
    saveState();
  }

  function initTabs() {
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { switchTab(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var i = TABS.indexOf(t.getAttribute('data-tab'));
        var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        switchTab(next);
        var btn = $('.tab[data-tab="' + next + '"]');
        if (btn) btn.focus();
      });
    });
    switchTab(state.tab);
  }

  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    var icon = $('#themeIcon');
    if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
  }

  function initTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    var btn = $('#themeBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
    });
  }

  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('is-on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2400);
  }

  function shareText() {
    var b = C.budget(input());
    return ['Korea trip budget: ' + krw(b.krw.total) + ' (' + fxMoney(b.fx.total, state.currency) + ')',
      b.nights + ' nights · ' + b.people + (b.people > 1 ? ' people' : ' person') + ' · ' + krw(b.perPersonDay) + ' per person per day',
      'Hotel ' + krw(b.krw.hotel) + ' · Food ' + krw(b.krw.food) + ' · Transport ' + krw(b.krw.transport) + ' · Shopping ' + krw(b.krw.shopping),
      'Estimated tax refund ' + krw(b.refund.refund) + ' → net ' + krw(b.net),
      CFG.siteUrl || location.href].join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Copied to clipboard.'); }, function () { legacyCopy(text); });
      return;
    }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('Copied to clipboard.');
    } catch (e) {
      toast('Press and hold the result to copy it.');
    }
  }

  function initShare() {
    var b = $('#shareResult');
    if (b) b.addEventListener('click', function () {
      copyText(shareText());
      if (window.gtag) window.gtag('event', 'share_result', { app: 'en-korea-trip' });
    });
    var n = $('#shareNative');
    if (n) n.addEventListener('click', function () {
      var text = shareText();
      if (navigator.share) {
        navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* cancelled */ });
        if (window.gtag) window.gtag('event', 'share_native', { app: 'en-korea-trip' });
        return;
      }
      copyText(text);
    });
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (!btn) return;
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return;
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) { toast('Use your browser menu: "Add to Home Screen".'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  function initAds() {
    var ads = CFG.adsense || {};
    var live = [];
    $$('.ad-slot').forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* blocked */ }
      });
    }
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* ignore */ });
      });
    }
  }


  /* ── 실시간 환율 (fx.js) ─────────────────────────────── */
  function liveRate(code) {
    try { var r = window.FX && FX.rate(code); return (r && r > 0) ? r : null; } catch (e) { return null; }
  }
  var FX_TXT = {
    loading: 'Loading live exchange rates…',
    live: 'Live rate applied (auto)',
    manual: 'Your rate',
    offline: 'Live rate unavailable — using the 2 Dec 2026 reference rate',
    spread: 'Bank and card spreads of 1–2% are extra.',
    useLive: 'Use live rate'
  };
  function fxAge() {
    try {
      var d = FX.status().data;
      if (!d || !d.ts) return '';
      var m = Math.round((Date.now() - d.ts) / 60000);
      if (m < 2) return 'just now';
      if (m < 60) return m + ' min ago';
      var h = Math.round(m / 60);
      if (h < 24) return h + ' h ago';
      return Math.round(h / 24) + ' d ago';
    } catch (e) { return ''; }
  }
  function paintFx(mode) {
    var node = document.getElementById('fxStatus');
    if (!node) return;
    var badge = document.getElementById('rateBadge');
    var shown = badge ? badge.textContent : '';
    if (mode === 'loading') { node.textContent = FX_TXT.loading; return; }
    var live = liveRate(state.currency);
    if (live && state.fxAuto) {
      node.innerHTML = '● <strong>' + FX_TXT.live + '</strong> · ' + shown + ' · ' +
        fxAge() + ' · ' + (FX.status().data ? FX.status().data.source : '') +
        '<br><span class="fx-sub">' + FX_TXT.spread + '</span>';
    } else if (live) {
      node.innerHTML = FX_TXT.manual + ' <strong>' + shown + '</strong> · <button type="button" class="fx-inline" id="fxInlineApply">' + FX_TXT.useLive + '</button>';
    } else {
      node.innerHTML = FX_TXT.offline + ' · ' + shown;
    }
    var b = document.getElementById('fxInlineApply');
    if (b) b.addEventListener('click', applyLiveRate);
  }
  function applyLiveRate() {
    var live = liveRate(state.currency);
    if (!live) return;
    state.fxAuto = true;
    state.rate = live;
    syncInputs();
    update();
    saveState();
  }
  function initFx() {
    if (!window.FX || !document.getElementById('fxRefresh')) return;
    var btn = document.getElementById('fxRefresh');
    paintFx('loading');
    FX.refresh().then(function () {
      if (state.fxAuto) { applyLiveRate(); }
      paintFx('done');
    }).catch(function () { paintFx('done'); });
    btn.addEventListener('click', function () {
      btn.disabled = true;
      paintFx('loading');
      FX.refresh().then(function () {
        btn.disabled = false;
        applyLiveRate();
        paintFx('done');
      }).catch(function () { btn.disabled = false; paintFx('done'); });
    });
  }

  function boot() {
    cacheEls();
    loadState();
    syncInputs();
    bindNumber(el.nights, 'nights', 1, 60, true);
    bindNumber(el.people, 'people', 1, 10, true);
    bindNumber(el.hotel, 'hotel', 0, 100000, false);
    bindNumber(el.food, 'food', 0, 10000, false);
    bindNumber(el.transport, 'transport', 0, 10000, false);
    bindNumber(el.activities, 'activities', 0, 10000, false);
    bindNumber(el.shopping, 'shopping', 0, 1000000, false);
    bindNumber(el.receipts, 'receipts', 1, 50, true);
    initCurrency();
    initFx();
    initPresets();
    initTabs();
    initTheme();
    initShare();
    initAds();
    initInstall();
    initServiceWorker();
    update();
    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
