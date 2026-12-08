/*!
 * app.js — Korea Tax Refund Calculator
 * Math lives in calc.js, settings in config.js.
 */
(function () {
  'use strict';

  var C = window.TaxRefundCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js failed to load.');
    return;
  }

  var STORE_KEY = 'ktrf.state.v1';
  var THEME_KEY = 'ktrf.theme';
  var TABS = ['calc', 'routes', 'steps'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function krw(n) {
    var v = Math.round(Math.abs(Number(n) || 0));
    return 'KRW ' + v.toLocaleString('en-US');
  }
  function krwShort(v) {
    var n = Math.abs(Number(v) || 0);
    if (n >= 1000000) return 'KRW ' + (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 10000) return 'KRW ' + Math.round(n / 1000) + 'K';
    return krw(n);
  }
  function sym(code) {
    var hit = C.CURRENCIES.filter(function (c) { return c.code === code; })[0];
    return hit ? hit.symbol : '';
  }
  function fxMoney(amount, code) {
    var n = Math.abs(Number(amount) || 0);
    if (code === 'KRW') return krw(n);
    var digits = n >= 100 ? 0 : (n >= 1 ? 1 : 2);
    return sym(code) + n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function pct(v, d) { return (Number(v) || 0).toFixed(d == null ? 1 : d) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  var state = {
    tab: 'calc',
    currency: 'USD',
    fxAuto: true,
    rate: C.RATES.USD,
    amount: 120000,
    receipts: 3,
    used: 0,
    nights: 3,
    nightly: 180000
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
    ['rate', 'amount', 'used', 'nightly'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    ['receipts', 'nights'].forEach(function (k) {
      var v = parseInt(raw[k], 10);
      if (isFinite(v) && v > 0) state[k] = v;
    });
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
    el.amount = $('#inAmount');
    el.receipts = $('#inReceipts');
    el.used = $('#inUsed');
    el.amountBadge = $('#amountBadge');
    el.receiptsBadge = $('#receiptsBadge');
    el.usedBadge = $('#usedBadge');
    el.nights = $('#inNights');
    el.nightly = $('#inNightly');
    el.qsPer = $('#qsPer');
    el.qsTotal = $('#qsTotal');
    el.qsPct = $('#qsPct');
    el.refundKRW = $('#refundKRW');
    el.refundFX = $('#refundFX');
    el.routeBadge = $('#routeBadge');
    el.breakRows = $('#breakRows');
    el.statPer = $('#statPer');
    el.statVat = $('#statVat');
    el.statNet = $('#statNet');
    el.statFx = $('#statFx');
    el.insight = $('#insight');
    el.routeRows = $('#routeRows');
    el.capValue = $('#capValue');
    el.capUsed = $('#capUsed');
    el.capLeft = $('#capLeft');
    el.capAfter = $('#capAfter');
    el.capBar = $('#capBar');
    el.bandRows = $('#bandRows');
    el.hotelRefund = $('#hotelRefund');
    el.hotelRange = $('#hotelRange');
    el.hotelBadge = $('#hotelBadge');
    el.hotelNote = $('#hotelNote');
    el.toast = $('#toast');
    el.footerDisclosure = $('#footerDisclosure');
  }

  /* ── rendering ───────────────────────────────────────── */
  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + (it.dim ? ' is-dim' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function bandLabel(band) {
    if (!band) return '—';
    if (band.big) return '₩6,000,000 and up';
    return krw(band.lower) + '–' + krw(band.upper);
  }

  function nextBand(amount) {
    var bands = C.BANDS;
    for (var i = 0; i < bands.length; i++) {
      if (amount < bands[i][0]) {
        return { lower: bands[i][0], refund: bands[i][1] };
      }
    }
    if (amount < C.BIG_RECEIPT) {
      return { lower: C.BIG_RECEIPT, refund: Math.floor((C.BIG_RECEIPT * 10 / 110) * 0.9 / 100) * 100 };
    }
    return null;
  }

  function otherCurrencies(krwAmount) {
    return ['USD', 'JPY', 'EUR'].filter(function (c) { return c !== state.currency; }).map(function (code) {
      return fxMoney(C.fromKRW(krwAmount, C.RATES[code]), code);
    }).join(' · ');
  }

  function renderCalc() {
    var s = C.summary(state.amount, state.receipts, state.used);
    var r = s.route;
    var band = C.bandOf(state.amount);

    el.qsPer.textContent = r.refund > 0 ? krw(r.refund) : '—';
    el.qsTotal.textContent = krw(s.refund);
    el.qsPct.textContent = s.shopping > 0 ? pct(s.rate * 100) : '—';

    el.refundKRW.textContent = krw(s.refund);
    el.refundFX.textContent = fxMoney(C.fromKRW(s.refund, state.rate), state.currency) + ' · ' +
      s.receipts + ' receipt' + (s.receipts > 1 ? 's' : '') + ' · ' + krw(s.shopping) + ' spent';

    el.routeBadge.textContent = r.underMin ? 'Below minimum' : r.instant ? 'Instant refund' : (r.overInstant ? 'Airport claim' : 'Cap reached');
    el.routeBadge.setAttribute('data-tier', r.underMin ? '3' : r.instant ? '1' : '2');

    el.breakRows.innerHTML = rows([
      { label: 'Receipt total', note: 'tax included', value: krw(r.amount) },
      { label: 'Refund band', note: band ? bandLabel(band) : 'below ₩15,000', value: r.refund > 0 ? krw(r.refund) : 'not eligible' },
      { label: 'Receipts', note: 'each of the same size', value: s.receipts + ' ×' },
      { label: 'Valued-added tax inside', note: '10/110 of the price', value: krw(s.vat) },
      { label: 'Operator fee', note: 'kept by the refund company', value: s.vat >= s.refund ? krw(s.vat - s.refund) : '—', dim: true },
      { label: 'Estimated refund', value: krw(s.refund), strong: true },
      { label: 'You effectively pay', note: 'after the refund', value: krw(s.shopping - s.refund) }
    ]);

    el.statPer.textContent = r.refund > 0 ? krw(r.refund) : '—';
    el.statVat.textContent = krw(s.vat);
    el.statNet.textContent = krw(s.shopping - s.refund);
    el.statFx.textContent = otherCurrencies(s.refund);

    var msg;
    if (r.underMin) {
      msg = 'This receipt is under the ₩15,000 minimum, so nothing can be refunded. Combine items at the same shop so one receipt clears the line.';
    } else if (r.instant && band && !band.big) {
      var nb = nextBand(state.amount);
      msg = 'Show your passport at the till and ' + krw(r.refund) + ' comes off per receipt — that is ' + pct(s.rate * 100) + ' back.';
      if (nb) {
        var gain = nb.refund - r.refund;
        if (gain > 0) {
          msg += ' The next band starts at ' + krw(nb.lower) + ' and pays ' + krw(nb.refund) + ' (+' + krw(gain) + ') — worth it only if you were buying more anyway.';
        }
      }
    } else if (r.overInstant) {
      var down = r.downtown ? ' A downtown counter can pay you up to ₩6,000,000 per receipt.' : '';
      msg = 'At ₩1,000,000 or more the till cannot refund it. Claim at the airport kiosk, where there is no upper limit.' + down;
    } else {
      msg = 'The ₩5,000,000 instant-refund allowance for this entry is used up, so pay in full and claim at the airport counter.';
    }
    el.insight.textContent = msg;

    var okTick = '<span class="route-ok">✓</span>';
    var noTick = '<span class="route-no">✗</span>';
    el.routeRows.innerHTML = [
      '<tr><th scope="row">Till (instant)</th><td>' + (r.refund > 0 ? krw(r.refund) : '—') + '</td><td>' +
        (r.instant ? okTick + ' refunded now' : noTick + ' not here') + '</td></tr>',
      '<tr><th scope="row">Downtown counter</th><td>' + (r.refund > 0 ? krw(r.refund) : '—') + '</td><td>' +
        (r.downtown ? okTick + ' up to ₩6M' : noTick + ' over ₩6M') + '</td></tr>',
      '<tr><th scope="row">Airport kiosk</th><td>' + (r.refund > 0 ? krw(r.refund) : '—') + '</td><td>' +
        (r.airport ? okTick + ' no limit' : noTick + ' below minimum') + '</td></tr>'
    ].join('');

    var usedPct = clamp((state.used + (r.instant ? r.amount : 0)) / C.TRIP_CAP * 100, 0, 100);
    el.capValue.textContent = krw(state.used + (r.instant ? r.amount : 0)) + ' / ' + krw(C.TRIP_CAP);
    el.capUsed.textContent = krw(state.used);
    el.capLeft.textContent = krw(r.capLeft);
    el.capAfter.textContent = r.instant ? krw(r.capAfter) : krw(r.capLeft);
    if (el.capBar) {
      el.capBar.style.width = usedPct + '%';
      el.capBar.parentNode.classList.toggle('is-full', usedPct >= 100);
    }

    var keys = [15000, 30000, 50000, 75000, 100000, 150000, 200000, 300000, 500000, 1000000, 2000000, 3000000, 5000000];
    var html = keys.map(function (lower) {
      var b = C.bandOf(lower);
      var isNow = b && !b.big && state.amount >= b.lower && state.amount <= b.upper;
      return '<tr' + (isNow ? ' class="band-now"' : '') + '><th scope="row">' + krw(lower) + '–' + krw(b.upper) + '</th><td>' +
        krw(b.refund) + '</td><td>' + pct(b.refund / lower * 100) + '</td></tr>';
    }).join('');
    var big = C.bandOf(6000000);
    var bigNow = state.amount >= C.BIG_RECEIPT;
    html += '<tr' + (bigNow ? ' class="band-now"' : '') + '><th scope="row">₩6,000,000 and up</th><td>90% of VAT</td><td>≈8.2%</td></tr>';
    el.bandRows.innerHTML = html;
  }

  function renderHotel() {
    var h = C.hotelRefund(state.nights * state.nightly);
    el.hotelRefund.textContent = krw(h.mid);
    el.hotelRange.textContent = 'Room bill ' + krw(h.total) + ' · VAT ' + krw(h.vat) + ' · range ' + krw(h.low) + '–' + krw(h.high);
    el.hotelBadge.textContent = state.nights > 30 ? 'Over 30 nights' : 'Designated hotels';
    el.hotelBadge.setAttribute('data-tier', state.nights > 30 ? '3' : '1');
    el.hotelNote.textContent = state.nights > 30
      ? 'The hotel refund covers up to 30 nights. A longer stay is not eligible, so claim only the first 30 nights on the form.'
      : 'Only the room charge (and breakfast inside the rate) counts. Minibar, room service, spa and parking are separate charges. The operator fee is not published, so expect something between ' + krw(h.low) + ' and ' + krw(h.high) + '.';
  }

  function update() {
    var p = per();
    el.rateBadge.textContent = state.currency === 'KRW'
      ? 'KRW 1 = 1'
      : Math.round(state.rate * p).toLocaleString('en-US') + ' KRW/' + (p > 1 ? '¥100' : sym(state.currency) + '1');
    el.rateUnit.textContent = state.currency === 'KRW' ? 'KRW' : p > 1 ? 'KRW / ¥100' : 'KRW';
    el.amountBadge.textContent = krwShort(state.amount);
    el.receiptsBadge.textContent = String(state.receipts);
    el.usedBadge.textContent = krwShort(state.used);
    renderCalc();
    renderHotel();
  }

  /* ── inputs ──────────────────────────────────────────── */
  function bindNumber(inputEl, key, min, max, isInt) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(inputEl.value);
      if (!isFinite(v)) v = min;
      v = clamp(v, min, max);
      state[key] = isInt ? Math.round(v) : v;
      update();
      saveState();
    });
  }

  function syncInputs() {
    el.currency.value = state.currency;
    el.rate.value = (state.rate * per()).toFixed(2);
    el.amount.value = state.amount;
    el.receipts.value = state.receipts;
    el.used.value = state.used;
    el.nights.value = state.nights;
    el.nightly.value = state.nightly;
  }

  function initCurrency() {
    if (!el.currency) return;
    el.currency.addEventListener('change', function () {
      var code = el.currency.value;
      if (!C.RATES[code]) return;
      state.currency = code;
      state.rate = (state.fxAuto && liveRate(code)) || C.RATES[code];
      syncInputs();
      update();
      saveState();
      toast('Refund shown in ' + (code === 'KRW' ? 'won' : code) + '.');
    });
    if (el.rate) el.rate.addEventListener('input', function () {
      var v = parseFloat(el.rate.value);
      if (!isFinite(v) || v <= 0) return;
      state.rate = v / per();
      state.fxAuto = false;
      update();
      saveState();
    });
  }

  function initExamples() {
    $$('[data-example]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.amount = parseInt(b.getAttribute('data-example'), 10) || 0;
        state.used = 0;
        syncInputs();
        update();
        saveState();
        toast(krw(state.amount) + ' receipt loaded.');
      });
    });
  }

  /* ── tabs, theme, share ──────────────────────────────── */
  function switchTab(name) {
    if (TABS.indexOf(name) < 0) name = 'calc';
    state.tab = name;
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    $$('.panel').forEach(function (p) {
      var key = p.id.replace('panel', '').toLowerCase();
      var on = key === name;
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
    el.toast.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 2400);
  }

  function shareText() {
    var s = C.summary(state.amount, state.receipts, state.used);
    return [
      'Korea tax refund: ' + krw(s.refund) + ' on ' + krw(s.shopping) + ' (' + pct(s.rate * 100) + ' back)',
      s.receipts + ' × ' + krw(s.perReceipt) + ' per receipt · ' + (s.route.instant ? 'instant refund at the till' : 'claim at the airport'),
      'Limits: ₩15,000 minimum per receipt, under ₩1,000,000 per transaction, ₩5,000,000 per entry',
      CFG.siteUrl || location.href
    ].join('\n');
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
      if (window.gtag) window.gtag('event', 'share_result', { app: 'en-korea-tax-refund' });
    });
    var n = $('#shareNative');
    if (n) n.addEventListener('click', function () {
      var text = shareText();
      if (navigator.share) {
        navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* cancelled */ });
        if (window.gtag) window.gtag('event', 'share_native', { app: 'en-korea-tax-refund' });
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
    var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if ('serviceWorker' in navigator && secure) {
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
    bindNumber(el.amount, 'amount', 0, 50000000, false);
    bindNumber(el.receipts, 'receipts', 1, 30, true);
    bindNumber(el.used, 'used', 0, 5000000, false);
    bindNumber(el.nights, 'nights', 1, 60, true);
    bindNumber(el.nightly, 'nightly', 0, 5000000, false);
    initCurrency();
    initFx();
    initExamples();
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
