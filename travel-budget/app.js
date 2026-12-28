/*!
 * app.js — 해외여행 경비 · 환전 · 면세 계산기 (47호)
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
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

  var C = window.TravelBudgetCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'trv.state.v1';
  var THEME_KEY = 'trv.theme';
  var CHECK_KEY = 'trv.checks.v1';
  var TABS = ['trip', 'fx', 'prep'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 1억 2,345만원 · 660만원 · 90.2만원 · 8,400원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v || 0));
    var sign = (v || 0) < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return sign + eok + '억원';
      return sign + eok + '억 ' + nf.format(man) + '만원';
    }
    if (n >= 10000000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    if (n >= 100000) {
      var m = (n / 10000).toFixed(1);
      if (m.slice(-2) === '.0') m = m.slice(0, -2);
      return sign + m + '만원';
    }
    return sign + nf.format(n) + '원';
  }

  function usd(v) { return '$' + nf.format(Math.round(v || 0)); }

  function localFmt(v, cur) {
    var c = cur || C.currency(state.currency);
    return nf.format(Math.round(v || 0)) + (c.suffix || '');
  }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  function todayIso() {
    var d = new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function dateLabel(iso) {
    var d = C.parseDate(iso);
    if (!d) return '';
    return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일';
  }

  /* 출국일 기본값: 오늘부터 3주 뒤 (지나간 날짜가 남지 않게) */
  function defaultDeparture() { return C.addDays(todayIso(), 21); }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'trip',
    preset: 'tokyo',
    currency: 'JPY',
    adults: 2,
    children: 0,
    nights: 3,
    rooms: 1,
    flight: 450000,
    childRate: 80,
    hotelNight: 160000,
    food: 45000,
    transit: 12000,
    sight: 12000,
    shopping: 0,
    buffer: 0,
    fxUnit: 100,
    fxKrw: 940,
    fxAuto: true,
    dutyUsd: 600,
    usdKrw: 1450,
    cashShare: 70,
    airportRate: 50,
    bankRate: 70,
    privateRate: 85,
    departure: defaultDeparture()
  };

  var checks = {};

  var MAX = {
    flight: 100000000, hotelNight: 10000000, food: 1000000, transit: 1000000,
    sight: 1000000, shopping: 10000000, buffer: 10000000, dutyUsd: 100000, usdKrw: 3000
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (typeof raw.preset === 'string' && C.preset(raw.preset).id === raw.preset) state.preset = raw.preset;
    if (raw.currency && C.currency(raw.currency).code === raw.currency) state.currency = raw.currency;

    ['adults', 'children', 'nights', 'rooms', 'flight', 'childRate', 'hotelNight', 'food', 'transit',
      'sight', 'shopping', 'buffer', 'dutyUsd', 'usdKrw', 'cashShare', 'airportRate', 'bankRate',
      'privateRate'].forEach(function (k) {
        var v = parseFloat(raw[k]);
        if (isFinite(v) && v >= 0) state[k] = v;
      });
    ['fxUnit', 'fxKrw'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v > 0) state[k] = v;
    });
    if (C.parseDate(raw.departure) !== null) state.departure = raw.departure;
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;

    state.adults = Math.round(clamp(state.adults, 1, 12));
    state.children = Math.round(clamp(state.children, 0, 12));
    state.nights = Math.round(clamp(state.nights, 0, 60));
    state.rooms = Math.round(clamp(state.rooms, 1, 20));
  }

  function loadChecks() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(CHECK_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    C.CHECKLIST.forEach(function (it) {
      if (raw[it.id]) checks[it.id] = true;
    });
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  function saveChecks() {
    try { localStorage.setItem(CHECK_KEY, JSON.stringify(checks)); } catch (e) { /* 무시 */ }
  }

  function opts() {
    return {
      preset: state.preset,
      currency: state.currency,
      adults: state.adults,
      children: state.children,
      nights: state.nights,
      rooms: state.rooms,
      flight: state.flight,
      childRate: state.childRate,
      hotelNight: state.hotelNight,
      food: state.food,
      transit: state.transit,
      sight: state.sight,
      shopping: state.shopping,
      buffer: state.buffer,
      fxUnit: state.fxUnit,
      fxKrw: state.fxKrw,
      dutyUsd: state.dutyUsd,
      usdKrw: state.usdKrw,
      cashShare: state.cashShare,
      airportRate: state.airportRate,
      bankRate: state.bankRate,
      privateRate: state.privateRate,
      departure: state.departure
    };
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabTrip = $('#tabTrip');
    el.tabFx = $('#tabFx');
    el.tabPrep = $('#tabPrep');
    el.panelTrip = $('#panelTrip');
    el.panelFx = $('#panelFx');
    el.panelPrep = $('#panelPrep');

    el.qsTotal = $('#qsTotal');
    el.qsPer = $('#qsPer');
    el.qsDaily = $('#qsDaily');

    el.presetChips = $('#presetChips');
    el.presetTip = $('#presetTip');

    el.adultsValue = $('#adultsValue');
    el.childrenValue = $('#childrenValue');
    el.nightsValue = $('#nightsValue');
    el.roomsValue = $('#roomsValue');
    el.daysBadge = $('#daysBadge');
    el.adultsMinus = $('#adultsMinus');
    el.adultsPlus = $('#adultsPlus');
    el.childrenMinus = $('#childrenMinus');
    el.childrenPlus = $('#childrenPlus');
    el.nightsMinus = $('#nightsMinus');
    el.nightsPlus = $('#nightsPlus');
    el.roomsMinus = $('#roomsMinus');
    el.roomsPlus = $('#roomsPlus');

    el.inFlight = $('#inFlight');
    el.flightBadge = $('#flightBadge');
    el.inHotelNight = $('#inHotelNight');
    el.hotelBadge = $('#hotelBadge');
    el.inChildRate = $('#inChildRate');
    el.childRateHint = $('#childRateHint');

    el.inFx = $('#inFx');
    el.fxUnitLabel = $('#fxUnitLabel');
    el.fxBadge = $('#fxBadge');
    el.fxStatus = $('#fxStatus');
    el.fxRefresh = $('#fxRefresh');
    el.currencyChips = $('#currencyChips');

    el.inFood = $('#inFood');
    el.foodBadge = $('#foodBadge');
    el.inTransit = $('#inTransit');
    el.transitBadge = $('#transitBadge');
    el.inSight = $('#inSight');
    el.sightBadge = $('#sightBadge');
    el.inShopping = $('#inShopping');
    el.inBuffer = $('#inBuffer');

    el.totalAmount = $('#totalAmount');
    el.totalSub = $('#totalSub');
    el.tripBadge = $('#tripBadge');
    el.tripRows = $('#tripRows');
    el.statPerPerson = $('#statPerPerson');
    el.statDaily = $('#statDaily');
    el.statDailyLocal = $('#statDailyLocal');
    el.statLocalLocal = $('#statLocalLocal');
    el.calcInsight = $('#calcInsight');
    el.shareTrip = $('#shareTrip');
    el.presetTable = $('#presetTable');

    el.fxAmount = $('#fxAmount');
    el.fxAmountLocal = $('#fxAmountLocal');
    el.cashBadge = $('#cashBadge');
    el.inCashShare = $('#inCashShare');
    el.inAirportRate = $('#inAirportRate');
    el.inBankRate = $('#inBankRate');
    el.inPrivateRate = $('#inPrivateRate');
    el.privateHint = $('#privateHint');
    el.fxRows = $('#fxRows');
    el.fxInsight = $('#fxInsight');
    el.shareFx = $('#shareFx');

    el.inDutyUsd = $('#inDutyUsd');
    el.dutyBadge = $('#dutyBadge');
    el.inUsdKrw = $('#inUsdKrw');
    el.usdBadge = $('#usdBadge');
    el.dutyLimit = $('#dutyLimit');
    el.dutyExcess = $('#dutyExcess');
    el.dutyTax = $('#dutyTax');
    el.dutyPay = $('#dutyPay');
    el.dutyNote = $('#dutyNote');

    el.inDeparture = $('#inDeparture');
    el.ddayBadge = $('#ddayBadge');
    el.prepProgress = $('#prepProgress');
    el.prepBar = $('#prepBar');
    el.prepBarFill = $('#prepBarFill');
    el.checkList = $('#checkList');
    el.resetChecks = $('#resetChecks');
    el.sharePrep = $('#sharePrep');

    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.toast = $('#toast');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
    el.appVersion = $('#appVersion');
    el.dataDate = $('#dataDate');
  }

  /* ── 탭 ───────────────────────────────────────────────── */
  function setTab(name, focus) {
    var tab = TABS.indexOf(name) >= 0 ? name : 'trip';
    state.tab = tab;
    var map = {
      trip: [el.panelTrip, el.tabTrip],
      fx: [el.panelFx, el.tabFx],
      prep: [el.panelPrep, el.tabPrep]
    };
    TABS.forEach(function (k) {
      var panel = map[k][0], button = map[k][1];
      var on = k === tab;
      panel.hidden = !on;
      panel.classList.toggle('is-active', on);
      button.classList.toggle('is-active', on);
      button.setAttribute('aria-selected', on ? 'true' : 'false');
      button.setAttribute('tabindex', on ? '0' : '-1');
    });
    if (focus) map[tab][1].focus();
    if (location.hash !== '#' + tab) {
      try { history.replaceState(null, '', '#' + tab); } catch (e) { /* 무시 */ }
    }
    saveState();
  }

  function initTabs() {
    el.tabTrip.addEventListener('click', function () { setTab('trip'); });
    el.tabFx.addEventListener('click', function () { setTab('fx'); });
    el.tabPrep.addEventListener('click', function () { setTab('prep'); });
    $$('.tabs .tab').forEach(function (tab) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(state.tab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    var hash = (location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'trip');
    window.addEventListener('hashchange', function () {
      var next = (location.hash || '').replace('#', '');
      if (TABS.indexOf(next) >= 0 && next !== state.tab) setTab(next);
    });
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', String(b.getAttribute('data-' + attr)) === String(value));
    });
  }

  function syncFieldChips(field, value) {
    $$('.chips [data-field="' + field + '"]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-value')) === Number(value));
    });
  }

  function setInputValue(input, value) {
    if (document.activeElement !== input) input.value = String(value);
  }

  function syncForm() {
    setInputValue(el.inFlight, Math.round(state.flight));
    setInputValue(el.inHotelNight, Math.round(state.hotelNight));
    setInputValue(el.inChildRate, state.childRate);
    setInputValue(el.inFood, Math.round(state.food));
    setInputValue(el.inTransit, Math.round(state.transit));
    setInputValue(el.inSight, Math.round(state.sight));
    setInputValue(el.inShopping, Math.round(state.shopping));
    setInputValue(el.inBuffer, Math.round(state.buffer));
    setInputValue(el.inFx, state.fxKrw);
    setInputValue(el.inAirportRate, state.airportRate);
    setInputValue(el.inBankRate, state.bankRate);
    setInputValue(el.inPrivateRate, state.privateRate);
    setInputValue(el.inDutyUsd, Math.round(state.dutyUsd));
    setInputValue(el.inUsdKrw, Math.round(state.usdKrw));

    el.adultsValue.textContent = state.adults;
    el.childrenValue.textContent = state.children;
    el.nightsValue.textContent = state.nights + '박';
    el.roomsValue.textContent = state.rooms;
    el.daysBadge.textContent = state.nights + '박 ' + (state.nights + 1) + '일';

    el.flightBadge.textContent = wonShort(state.flight);
    el.hotelBadge.textContent = wonShort(state.hotelNight);
    el.childRateHint.textContent = state.childRate + '%';
    el.foodBadge.textContent = wonShort(state.food);
    el.transitBadge.textContent = wonShort(state.transit);
    el.sightBadge.textContent = wonShort(state.sight);
    el.cashBadge.textContent = state.cashShare + '%';
    setInputValue(el.inCashShare, state.cashShare);
    el.privateHint.textContent = state.privateRate + '%';
    el.dutyBadge.textContent = usd(state.dutyUsd);
    el.usdBadge.textContent = won(state.usdKrw) + '원';

    var cur = C.currency(state.currency);
    el.fxUnitLabel.textContent = nf.format(state.fxUnit) + (cur.suffix || '') + ' =';
    el.fxBadge.textContent = nf.format(state.fxUnit) + (cur.suffix || '') + ' = ' + won(state.fxKrw) + '원';
    if (window.FX && FX.status().data) paintFxStatus('done');

    if (C.parseDate(state.departure)) setInputValue(el.inDeparture, state.departure);

    $$('#presetChips [data-preset]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-preset') === state.preset);
    });
    $$('#currencyChips [data-currency]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-currency') === state.currency);
    });
    $$('#cashChips [data-cash]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-cash')) === state.cashShare);
    });

    ['flight', 'hotelNight', 'food', 'transit', 'sight', 'shopping', 'buffer'].forEach(function (f) {
      syncFieldChips(f, state[f]);
    });
    syncFieldChips('dutyUsd', state.dutyUsd);

    el.presetTip.textContent = C.preset(state.preset).tip || '';

    el.adultsMinus.disabled = state.adults <= 1;
    el.adultsPlus.disabled = state.adults >= 12;
    el.childrenMinus.disabled = state.children <= 0;
    el.childrenPlus.disabled = state.children >= 12;
    el.nightsMinus.disabled = state.nights <= 0;
    el.nightsPlus.disabled = state.nights >= 60;
    el.roomsMinus.disabled = state.rooms <= 1;
    el.roomsPlus.disabled = state.rooms >= 20;
  }

  /* ── 계산 렌더 ───────────────────────────────────────── */
  function renderTrip(t) {
    el.qsTotal.textContent = wonShort(t.total);
    el.qsPer.textContent = wonShort(t.perPerson);
    el.qsDaily.textContent = wonShort(t.dailyLocal);

    el.totalAmount.textContent = won(t.total);
    el.totalSub.textContent = t.people + '인 · ' + t.nights + '박 ' + t.days + '일 · 항공 ' +
      wonShort(t.flight.total) + ' + 숙박 ' + wonShort(t.hotel.total) + ' + 현지 ' + wonShort(t.local.total);
    el.tripBadge.textContent = t.people + '인';

    var rows = t.breakdown.map(function (b) {
      return row(b.label, won(b.amount) + '원', b.hint + ' · ' + Math.round(b.pct) + '%');
    });
    rows.push(row('총 여행 경비', won(t.total) + '원', t.tripLabel, 'total'));
    el.tripRows.innerHTML = rows.join('');

    el.statPerPerson.textContent = won(t.perPerson) + '원';
    el.statDaily.textContent = won(t.dailyLocal) + '원';
    el.statDailyLocal.textContent = localFmt(t.dailyLocalLocal);
    el.statLocalLocal.textContent = localFmt(t.localTotalLocal);

    var perDay = t.days > 0 ? t.perPerson / t.days : 0;
    var msg = '<strong>' + t.tripLabel + '</strong>이면 1인당 ' + won(t.perPerson) + '원, 하루 ' +
      won(perDay) + '원꼴이에요. 현지에서 쓰는 돈은 하루 ' + won(t.dailyLocal) + '원(' + t.people + '인 합계, ' +
      localFmt(t.dailyLocalLocal) + ')으로 1인 하루 ' + won(t.dailyLocalPerPerson) + '원이고, 그중 현금 ' +
      t.fx.cashShare + '%를 트래블카드로 바꾸면 공항 환전보다 ' + won(t.fx.saveAirport) + '원 절약해요.';
    if (t.duty.over) {
      msg += ' 면세 한도(' + usd(t.duty.limitUsd) + ')를 ' + usd(t.duty.excessUsd) + ' 넘어 예상 세금이 ' +
        won(t.duty.pay) + '원 나옵니다.';
      el.calcInsight.className = 'insight is-warn';
    } else {
      el.calcInsight.className = 'insight';
    }
    el.calcInsight.innerHTML = msg;
  }

  function renderFx(t) {
    var fx = t.fx;
    el.fxAmount.textContent = won(fx.amount) + '원';
    el.fxAmountLocal.textContent = '(' + localFmt(fx.amount / (t.currency.perUnit || 1)) + ')';

    var labels = {
      travel: ['트래블카드', '환전·해외결제 수수료 0%'],
      airport: ['공항 환전창구', '현찰 스프레드 ' + fx.spreadPct + '% × 우대 ' + state.airportRate + '%'],
      bank: ['은행·모바일 환전', '현찰 스프레드 ' + fx.spreadPct + '% × 우대 ' + state.bankRate + '%'],
      private: ['사설 환전소', '현찰 스프레드 ' + fx.spreadPct + '% × 우대 ' + state.privateRate + '%']
    };

    var rows = fx.methods.map(function (m) {
      var lab = labels[m.key] || [m.label, ''];
      var cost = m.cost === 0 ? '0원' : won(m.cost) + '원';
      var note;
      if (m.key === 'travel') note = '가장 싼 방법';
      else note = '트래블카드로 바꾸면 ' + won(m.cost) + '원 절약';
      return row(lab[0] + (m.isBest ? ' ✓' : ''), cost, lab[1] + ' · ' + note);
    });
    rows.push(row('환전 대상 금액', won(fx.amount) + '원', '현지 경비의 ' + fx.cashShare + '%', 'total'));
    el.fxRows.innerHTML = rows.join('');

    var best = fx.methods.filter(function (m) { return m.isBest; })[0] || fx.methods[0];
    var msg = '현금 <strong>' + won(fx.amount) + '원</strong>을 바꾸면 ' + best.label + '가 가장 싸요. ' +
      '공항 환전(' + won(fx.saveAirport) + '원)보다 <strong>' + won(fx.saveAirport) + '원</strong>, ' +
      '은행 환전(' + won(fx.saveBank) + '원)보다 ' + won(fx.saveBank) + '원 절약해요.';
    if (best.key !== 'travel') {
      msg += ' 트래블카드를 쓸 수 없다면 ' + best.label + '를 고르세요.';
    } else {
      msg += ' 다만 현지 ATM 운영사 수수료와 무료 인출 한도는 카드마다 다르니 앱에서 확인하세요.';
    }
    el.fxInsight.innerHTML = msg;
  }

  function renderDuty(t) {
    var d = t.duty;
    el.dutyLimit.textContent = usd(d.limitUsd);
    el.dutyExcess.textContent = usd(d.excessUsd);
    el.dutyTax.textContent = won(d.tax) + '원';
    el.dutyPay.textContent = won(d.pay) + '원';

    var msg;
    if (!d.over) {
      var left = d.limitUsd - d.spendUsd;
      msg = '이번 쇼핑은 ' + usd(d.spendUsd) + '으로 <strong>1인 한도 ' + usd(d.perPersonUsd) + ' × ' + t.people +
        '명 = ' + usd(d.limitUsd) + '</strong> 안에 들어와요. 남은 여유는 ' + usd(left) + '입니다.';
      if (d.spendUsd > 0 && d.spendUsd > d.limitUsd * 0.8) {
        msg += ' 한도에 가까우니 영수증을 모아 두세요.';
      }
      el.dutyNote.className = 'insight is-ok';
    } else {
      msg = '한도 ' + usd(d.limitUsd) + '을 <strong>' + usd(d.excessUsd) + '</strong> 넘었어요. 예상 세액은 ' +
        won(d.tax) + '원이고, 자진신고하면 ' + won(d.discount) + '원 깎여 <strong>' + won(d.pay) +
        '원</strong>입니다. 신고하지 않으면 납부세액의 40%(' + won(d.penalty) + '원)가 더 붙어요.';
      if (d.estimated) {
        msg += ' 구매액이 ' + usd(C.RATE.simpleDutyLimitUsd) + '을 넘어 품목별 세율(의류·신발 25%, 귀금속 55% 등)이 적용되므로 실제로는 더 나올 수 있습니다.';
      }
      el.dutyNote.className = 'insight is-warn';
    }
    el.dutyNote.innerHTML = msg;
  }

  function statusText(item, done) {
    if (done) return '완료';
    if (item.daysLeft === null) return '출국일 미정';
    if (item.daysLeft < 0) return Math.abs(item.daysLeft) + '일 지남';
    if (item.daysLeft === 0) return '오늘 마감';
    return 'D-' + item.daysLeft;
  }

  function renderPrep() {
    var day = C.dday(state.departure, todayIso());
    el.ddayBadge.textContent = day.label;
    el.ddayBadge.classList.toggle('is-on', day.tone !== 'none');

    var list = C.checklist(state.departure, todayIso());
    var done = 0;
    var html = list.items.map(function (it) {
      var isDone = !!checks[it.id];
      if (isDone) done += 1;
      var status = isDone ? 'done' : it.status;
      var meta = it.due
        ? '<span class="check-due" data-status="' + status + '">' + statusText(it, isDone) + '</span>' +
          '<span>' + dateLabel(it.due) + '까지</span>'
        : '<span class="check-due" data-status="' + status + '">' + statusText(it, isDone) + '</span>';
      return '<li class="check-item' + (isDone ? ' is-done' : '') + '">' +
        '<input class="check-box" type="checkbox" id="chk_' + it.id + '" data-check="' + it.id + '"' +
        (isDone ? ' checked' : '') + '>' +
        '<div class="check-body">' +
        '<label class="check-title" for="chk_' + it.id + '">' + it.title + '</label>' +
        '<p class="check-desc">' + it.desc + '</p>' +
        '<div class="check-meta">' + meta + '</div>' +
        '</div></li>';
    }).join('');
    el.checkList.innerHTML = html;

    el.prepProgress.textContent = done + ' / ' + list.total;
    var pct = list.total > 0 ? Math.round(done / list.total * 100) : 0;
    el.prepBarFill.style.width = pct + '%';
    el.prepBar.setAttribute('aria-valuenow', String(pct));
  }

  function renderPresetTable() {
    var body = el.presetTable.querySelector('tbody');
    if (!body) return;
    body.innerHTML = C.PRESETS.filter(function (p) { return p.id !== 'custom'; }).map(function (p) {
      var cur = C.currency(p.currency);
      var fx = nf.format(cur.unit) + (cur.suffix || '') + ' = ' + nf.format(cur.krw) + '원';
      return '<tr><th scope="row">' + p.label + '<small>' + fx + '</small></th>' +
        '<td>' + won(p.food) + '</td>' +
        '<td>' + won(p.transit) + '</td>' +
        '<td>' + won(p.sight) + '</td></tr>';
    }).join('');
  }

  function refresh() {
    var t = C.calc(opts());
    syncForm();
    renderTrip(t);
    renderFx(t);
    renderDuty(t);
    renderPrep();
    saveState();
  }

  /* ── 프리셋·통화 ─────────────────────────────────────── */
  function applyPreset(id, silent) {
    var p = C.preset(id);
    state.preset = p.id;
    if (p.id !== 'custom') {
      state.currency = p.currency;
      state.flight = p.flight;
      state.hotelNight = p.hotelNight;
      state.food = p.food;
      state.transit = p.transit;
      state.sight = p.sight;
      state.shopping = p.shopping;
      state.buffer = p.buffer;
      var cur = C.currency(p.currency);
      state.fxUnit = cur.unit;
      state.fxKrw = cur.krw;
    }
    refresh();
    if (!silent) toast(p.id === 'custom' ? '직접 입력으로 바꿨어요. 숫자를 그대로 두고 고쳐 보세요.' : p.label + ' 기본값을 넣었어요.');
  }

  function applyCurrency(code, silent) {
    var cur = C.currency(code);
    state.currency = cur.code;
    state.fxUnit = cur.unit;
    var live = window.FX ? FX.rate(cur.code) : null;
    state.fxKrw = (state.fxAuto && live) ? roundFx(live * cur.unit, cur) : cur.krw;
    refresh();
    if (!silent) toast(cur.name + ' 환율 ' + nf.format(cur.unit) + (cur.suffix || '') + ' = ' + nf.format(cur.krw) + '원을 넣었어요.');
  }

  /* ── 복사·공유 ───────────────────────────────────────── */
  function shareUrl() {
    return (CFG.siteUrl || '').replace(/\/$/, '') + '/';
  }

  function tripShareText(t) {
    var lines = [
      '해외여행 경비 계산 (참고용)',
      '· ' + (C.preset(state.preset).label || '여행') + ' · ' + t.tripLabel,
      '· 총 여행 경비 ' + won(t.total) + '원 (1인당 ' + won(t.perPerson) + '원)',
      '· 항공권 ' + won(t.flight.total) + '원 · 숙박 ' + won(t.hotel.total) + '원 · 현지 ' + won(t.local.total) + '원',
      '· 1일 현지 경비 ' + won(t.dailyLocal) + '원 (' + localFmt(t.dailyLocalLocal) + ')',
      '· 현금 ' + t.fx.cashShare + '%, 트래블카드로 바꾸면 공항 환전보다 ' + won(t.fx.saveAirport) + '원 절약',
      '· 면세 ' + usd(t.duty.spendUsd) + ' / 한도 ' + usd(t.duty.limitUsd) +
        (t.duty.over ? ' → 예상 세금 ' + won(t.duty.pay) + '원' : ' → 한도 이내')
    ];
    var url = shareUrl();
    if (url) lines.push('', '해외여행 경비 계산기 → ' + url);
    return lines.join('\n');
  }

  function fxShareText(t) {
    var fx = t.fx;
    var lines = [
      '환전 수단 비교 (참고용)',
      '· 현지 경비 ' + won(t.local.total) + '원 중 현금 ' + fx.cashShare + '% = ' + won(fx.amount) + '원',
      '· 트래블카드 수수료 0원 (환전·결제 수수료 0%)',
      '· 공항 환전(우대 ' + state.airportRate + '%) 수수료 ' + won(fx.saveAirport) + '원',
      '· 은행·모바일 환전(우대 ' + state.bankRate + '%) 수수료 ' + won(fx.saveBank) + '원',
      '· 사설 환전소(우대 ' + state.privateRate + '%) 수수료 ' + won(fx.savePrivate) + '원',
      '· 면세 한도 ' + usd(t.duty.limitUsd) + ' · 구매 ' + usd(t.duty.spendUsd) +
        (t.duty.over ? ' · 예상 세금 ' + won(t.duty.pay) + '원' : ' · 한도 이내')
    ];
    var url = shareUrl();
    if (url) lines.push('', '해외여행 경비 계산기 → ' + url);
    return lines.join('\n');
  }

  function prepShareText() {
    var list = C.checklist(state.departure, todayIso());
    var lines = ['출국 준비 체크리스트 (' + state.departure + ')'];
    list.items.forEach(function (it) {
      var mark = checks[it.id] ? '[x]' : '[ ]';
      lines.push(mark + ' ' + it.title + (it.due ? ' — ' + it.due + '까지' : ''));
    });
    var url = shareUrl();
    if (url) lines.push('', '해외여행 경비 계산기 → ' + url);
    return lines.join('\n');
  }

  function copyText(text) {
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }

  var toastTimer = null;
  function toast(message) {
    clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  function doShare(text) {
    copyText(text).then(function () {
      toast('결과를 복사했어요. 붙여넣기 해 보세요.');
    }).catch(function () {
      toast('복사가 막혔어요. 화면을 길게 눌러 복사해 주세요.');
    });
  }

  /* ── 테마 ─────────────────────────────────────────────── */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    el.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    el.themeBtn.setAttribute('aria-label', theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    var meta = $('meta[name="theme-color"]:not([media])');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070c16' : '#eef2f8');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'dark' : 'light');
    el.themeBtn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = $$('.ad-slot');
    var live = [];
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else if (ads.showPlaceholders) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<span>AD · 광고 영역</span>';
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
      encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      live.forEach(function (ins) {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (e) { /* 광고 차단 등 */ }
      });
    };
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '출발 전날 로켓배송으로도 늦지 않는 것';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🧳') + '</span>' +
        '<div class="promo-body">' +
        '<p class="promo-name">' + it.name + '</p>' +
        '<p class="promo-meta">' + (it.tag || '') + '</p>' +
        '</div>' +
        '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
        (it.cta || '쿠팡에서 보기') + '</a></div>';
    }).join('');
  }

  /* ── PWA ──────────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS && !standalone) {
      el.installBtn.hidden = false;
      el.installBtn.addEventListener('click', function () {
        toast('Safari 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 열려요.');
      });
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      el.installBtn.hidden = false;
    });
    el.installBtn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () {
        deferred = null;
        el.installBtn.hidden = true;
      });
    });
    window.addEventListener('appinstalled', function () {
      el.installBtn.hidden = true;
      toast('홈 화면에 추가했어요. 앱처럼 열 수 있습니다.');
    });
    if (standalone) el.installBtn.hidden = true;
  }

  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var hadController = !!navigator.serviceWorker.controller;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              toast('새 버전이 준비됐어요. 새로고침하면 적용됩니다.');
            }
          });
        });
      }).catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController) location.reload();
      });
    });
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  function setField(key, value) {
    state[key] = clamp(Number(value) || 0, 0, MAX[key] || 100000000);
    refresh();
  }

  function bindTripEvents() {
    $$('#presetChips [data-preset]').forEach(function (b) {
      b.addEventListener('click', function () { applyPreset(b.getAttribute('data-preset')); });
    });
    $$('#currencyChips [data-currency]').forEach(function (b) {
      b.addEventListener('click', function () { applyCurrency(b.getAttribute('data-currency')); });
    });

    function step(key, delta, min, max) {
      state[key] = clamp(Math.round(state[key]) + delta, min, max);
      refresh();
    }
    $('#adultsMinus').addEventListener('click', function () { step('adults', -1, 1, 12); });
    $('#adultsPlus').addEventListener('click', function () { step('adults', 1, 1, 12); });
    $('#childrenMinus').addEventListener('click', function () { step('children', -1, 0, 12); });
    $('#childrenPlus').addEventListener('click', function () { step('children', 1, 0, 12); });
    $('#nightsMinus').addEventListener('click', function () { step('nights', -1, 0, 60); });
    $('#nightsPlus').addEventListener('click', function () { step('nights', 1, 0, 60); });
    $('#roomsMinus').addEventListener('click', function () { step('rooms', -1, 1, 20); });
    $('#roomsPlus').addEventListener('click', function () { step('rooms', 1, 1, 20); });

    [['flight', el.inFlight], ['hotelNight', el.inHotelNight], ['childRate', el.inChildRate],
      ['food', el.inFood], ['transit', el.inTransit], ['sight', el.inSight],
      ['shopping', el.inShopping], ['buffer', el.inBuffer]].forEach(function (pair) {
      var key = pair[0], input = pair[1];
      input.addEventListener('input', function () {
        if (key === 'childRate') {
          state.childRate = clamp(parseFloat(pkRawNum(input.value)) || 0, 0, 200);
        } else {
          state[key] = readNum(input, 0, 0, MAX[key] || 100000000);
        }
        refresh();
      });
    });

    el.inFx.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.inFx.value));
      if (isFinite(v) && v > 0) { state.fxKrw = clamp(v, 0.0001, 100000); state.fxAuto = false; }
      refresh();
    });

    $$('.chips [data-field]').forEach(function (b) {
      b.addEventListener('click', function () {
        setField(b.getAttribute('data-field'), b.getAttribute('data-value'));
      });
    });

    el.shareTrip.addEventListener('click', function () { doShare(tripShareText(C.calc(opts()))); });
  }

  function bindFxEvents() {
    $$('#cashChips [data-cash]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cashShare = Number(b.getAttribute('data-cash'));
        refresh();
      });
    });
    el.inCashShare.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.inCashShare.value));
      if (!isFinite(v)) return;
      state.cashShare = clamp(Math.round(v), 0, 100);
      refresh();
    });
    [['airportRate', el.inAirportRate], ['bankRate', el.inBankRate], ['privateRate', el.inPrivateRate]].forEach(function (pair) {
      var key = pair[0], input = pair[1];
      input.addEventListener('input', function () {
        state[key] = clamp(parseFloat(pkRawNum(input.value)) || 0, 0, 100);
        refresh();
      });
    });
    el.inDutyUsd.addEventListener('input', function () {
      state.dutyUsd = readNum(el.inDutyUsd, 0, 0, MAX.dutyUsd);
      refresh();
    });
    el.inUsdKrw.addEventListener('input', function () {
      state.usdKrw = readNum(el.inUsdKrw, 1450, 500, MAX.usdKrw);
      refresh();
    });
    el.shareFx.addEventListener('click', function () { doShare(fxShareText(C.calc(opts()))); });
  }

  function bindPrepEvents() {
    el.inDeparture.addEventListener('change', function () {
      if (C.parseDate(el.inDeparture.value)) {
        state.departure = el.inDeparture.value;
        refresh();
      }
    });
    $$('[data-depart]').forEach(function (b) {
      b.addEventListener('click', function () {
        var offset = parseInt(b.getAttribute('data-depart'), 10) || 0;
        var next = C.addDays(todayIso(), offset);
        if (next) {
          state.departure = next;
          refresh();
          toast('출국일을 ' + dateLabel(next) + '(으)로 넣었어요.');
        }
      });
    });
    el.checkList.addEventListener('change', function (e) {
      var box = e.target;
      if (!box || box.type !== 'checkbox') return;
      var id = box.getAttribute('data-check');
      if (!id) return;
      if (box.checked) checks[id] = true;
      else delete checks[id];
      saveChecks();
      renderPrep();
    });
    el.resetChecks.addEventListener('click', function () {
      checks = {};
      saveChecks();
      renderPrep();
      toast('체크를 모두 지웠어요.');
    });
    el.sharePrep.addEventListener('click', function () { doShare(prepShareText()); });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function roundFx(v, cur) {
    if (!isFinite(v) || v <= 0) return 0;
    if (cur.unit >= 100) return Math.round(v);          // 100엔·1,000동 단위
    if (v >= 100) return Math.round(v * 10) / 10;        // 100원 이상은 0.1원
    return Math.round(v * 100) / 100;
  }

  function paintFxStatus(mode) {
    if (!el.fxStatus) return;
    var cur = C.currency(state.currency);
    var live = window.FX ? FX.rate(cur.code) : null;
    var shown = nf.format(state.fxUnit) + (cur.suffix || '') + ' = ' + won(state.fxKrw) + '원';
    var html;
    if (mode === 'loading') {
      html = '<span class="fx-dot is-loading" aria-hidden="true"></span>실시간 환율을 불러오는 중…';
    } else if (live && state.fxAuto) {
      html = '<span class="fx-dot is-live" aria-hidden="true"></span><strong>실시간 환율 자동 반영</strong> · ' +
        shown + ' · 기준 ' + FX.ageText() + ' · 출처 ' + (FX.status().data ? FX.status().data.source : '실시간 API') +
        '<br><span class="fx-sub">은행·카드사 환전 수수료(1~2%)는 별도입니다.</span>';
    } else if (live) {
      html = '<span class="fx-dot" aria-hidden="true"></span>직접 입력한 환율 <strong>' + shown + '</strong> · 실시간 값은 ' +
        nf.format(roundFx(live * cur.unit, cur)) + '원 · <button type="button" class="fx-inline" id="fxInlineApply">실시간 값 적용</button>';
    } else {
      html = '<span class="fx-dot is-off" aria-hidden="true"></span>실시간 환율을 불러오지 못해 <strong>기본 참고 환율(2026-12-08 기준)</strong>로 계산합니다. ' + shown;
    }
    el.fxStatus.innerHTML = html;
    var inline = document.getElementById('fxInlineApply');
    if (inline) inline.addEventListener('click', applyLiveRate);
  }

  function applyLiveRate() {
    var cur = C.currency(state.currency);
    var live = window.FX ? FX.rate(cur.code) : null;
    if (!live) return;
    state.fxAuto = true;
    state.fxKrw = roundFx(live * cur.unit, cur);
    refresh();
  }

  function initFx() {
    if (!window.FX || !el.fxRefresh) return;
    paintFxStatus('loading');
    FX.refresh().then(function (data) {
      if (data && state.fxAuto) applyLiveRate();
      else paintFxStatus('done');
    }).catch(function () { paintFxStatus('done'); });
    el.fxRefresh.addEventListener('click', function () {
      el.fxRefresh.disabled = true;
      paintFxStatus('loading');
      FX.refresh().then(function () {
        el.fxRefresh.disabled = false;
        applyLiveRate();
        paintFxStatus('done');
        toast('실시간 환율로 새로고침했어요.');
      }).catch(function () {
        el.fxRefresh.disabled = false;
        paintFxStatus('done');
      });
    });
  }

  function init() {
    cacheEls();
    loadState();
    loadChecks();

    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    bindTripEvents();
    bindFxEvents();
    bindPrepEvents();
    initTabs();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();
    renderPresetTable();
    refresh();
    initFx();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
