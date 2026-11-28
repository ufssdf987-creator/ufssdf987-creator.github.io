/*!
 * app.js — 이사·입주 총비용 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var C = window.MovingCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'movingbudget.state.v1';
  var CHECK_KEY = 'movingbudget.checklist.v1';
  var THEME_KEY = 'movingbudget.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }

  /** 162만 8,146원처럼 단위를 살려 읽기 쉽게 */
  function wonKo(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man > 0 ? ' ' + nf.format(man) + '만' : '') + '원';
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      return sign + nf.format(m) + '만' + (rest > 0 ? ' ' + nf.format(rest) + '원' : '원');
    }
    return sign + nf.format(n) + '원';
  }

  /** 162.8만원 · 741만원 (표·통계용 짧은 표기) */
  function manShort(v) {
    var n = Math.abs(v);
    var sign = v < 0 ? '−' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man > 0 ? ' ' + nf.format(man) + '만원' : '원');
    }
    if (n >= 10000) {
      var whole = Math.floor(n / 10000);
      var dec = Math.round((n - whole * 10000) / 1000);
      if (dec >= 10) { whole += 1; dec = 0; }
      return sign + nf.format(whole) + (dec > 0 ? '.' + dec : '') + '만원';
    }
    return sign + nf.format(Math.round(n)) + '원';
  }

  /** 253만원 · 4,061만원처럼 만원 단위로 반올림한 표기 (통계·표용) */
  function manRounded(v) {
    var n = Math.round(Math.abs(v) / 10000) * 10000;
    return manShort(v < 0 ? -n : n);
  }

  /** 265만 · 1억 250만 (범위 배지용, '원' 없이) */
  function manPlain(v) {
    var n = Math.round(Math.abs(v) / 10000) * 10000;
    var text = manShort(n);
    return text.replace(/만원$/, '만').replace(/원$/, '원');
  }

  /** 결과 카드의 큰 숫자: {main, unit} — 265 / 만 1,200원 */
  function amountParts(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var restEok = n - eok * 100000000;
      var man = Math.floor(restEok / 10000);
      var wonRest = restEok % 10000;
      var head = sign + nf.format(eok) + '억';
      if (restEok === 0) return { main: head, unit: '원' };
      if (wonRest === 0) return { main: head, unit: nf.format(man) + '만원' };
      return { main: head + ' ' + nf.format(man) + '만', unit: nf.format(wonRest) + '원' };
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      if (rest === 0) return { main: sign + nf.format(m) + '만', unit: '원' };
      return { main: sign + nf.format(m) + '만', unit: nf.format(rest) + '원' };
    }
    return { main: sign + nf.format(n), unit: '원' };
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function moneyValue(v) {
    var d = digitsOf(v);
    if (!d) return 0;
    return parseInt(d, 10) || 0;
  }
  function moneyText(n) { return nf.format(Math.round(n || 0)); }
  function numNice(v, digits) {
    if (!isFinite(v)) return '0';
    var s = digits ? v.toFixed(digits) : String(Math.round(v));
    return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
  }
  function pct1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (r % 1 === 0 ? String(Math.round(r)) : r.toFixed(1)) + '%';
  }
  function signedWon(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + wonKo(Math.abs(v));
  }

  /* ── 상태 ───────────────────────────────────────────────
     2026-11-29: 처음 열었을 때 사용자가 넣지 않은 가정값(입주청소·사다리차·복비 3억·예비비 10%)이
     저절로 합산되지 않도록 0원/미선택에서 시작합니다. 참고 평균값은 '평균 예시 채우기' 버튼을
     눌렀을 때만 들어가고, '전체 초기화 (0원)'는 이 처음 상태로 되돌립니다. */
  var DEFAULT_STATE = {
    pyeong: 24,
    tonId: '3.5t',
    typeId: 'full',
    distanceId: 'same',
    moveQuote: 0,
    peak: false,
    weekend: false,
    sonnal: false,
    storageDays: 30,
    fromFloor: 5,
    toFloor: 12,
    ladderUse: false,
    fromElev: false,
    toElev: false,
    cleaning: false,
    cleaningUnit: 13000,
    wallpaperId: 'none',
    wallAmount: 0,
    applianceId: 'none',
    applianceAmount: 0,
    extraCost: 0,
    reservePct: 0,
    dealType: 'none',
    dealAmount: 0,
    monthly: 0,
    brokerVat: false
  };

  var state = {};
  function resetState() {
    Object.keys(DEFAULT_STATE).forEach(function (k) { state[k] = DEFAULT_STATE[k]; });
  }
  resetState();

  function hasTon(id) {
    return C.TONS.some(function (t) { return t.id === id; });
  }

  /* 사용자가 톤수를 직접 고르면 평수를 바꿔도 그 선택을 유지합니다. */
  var tonAuto = true;

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (hasTon(raw.tonId)) state.tonId = raw.tonId;
    tonAuto = raw.tonAuto !== false;
    if (C.TYPES.some(function (t) { return t.id === raw.typeId; })) state.typeId = raw.typeId;
    if (C.DISTANCES.some(function (d) { return d.id === raw.distanceId; })) state.distanceId = raw.distanceId;
    if (C.BROKER.dealTypes.some(function (d) { return d.id === raw.dealType; })) state.dealType = raw.dealType;
    if (C.WALLPAPER.some(function (w) { return w.id === raw.wallpaperId; })) state.wallpaperId = raw.wallpaperId;
    if (C.APPLIANCE.some(function (a) { return a.id === raw.applianceId; })) state.applianceId = raw.applianceId;

    ['pyeong', 'fromFloor', 'toFloor', 'cleaningUnit', 'wallAmount', 'applianceAmount',
      'extraCost', 'reservePct', 'dealAmount', 'monthly', 'storageDays', 'moveQuote'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    state.peak = raw.peak === true;
    state.weekend = raw.weekend === true;
    state.sonnal = raw.sonnal === true;
    state.ladderUse = raw.ladderUse === true;
    state.fromElev = raw.fromElev === true;
    state.toElev = raw.toElev === true;
    state.cleaning = raw.cleaning === true;
    state.brokerVat = raw.brokerVat === true;

    state.pyeong = clamp(Math.round(state.pyeong), C.LIMITS.pyeong.min, C.LIMITS.pyeong.max);
    state.storageDays = clamp(Math.round(state.storageDays), C.LIMITS.days.min, C.LIMITS.days.max);
    state.fromFloor = clamp(Math.round(state.fromFloor), C.LIMITS.floor.min, C.LIMITS.floor.max);
    state.toFloor = clamp(Math.round(state.toFloor), C.LIMITS.floor.min, C.LIMITS.floor.max);
    state.cleaningUnit = clamp(Math.round(state.cleaningUnit), C.LIMITS.unit.min, C.LIMITS.unit.max);
    state.wallAmount = clamp(Math.round(state.wallAmount), 0, C.LIMITS.extra.max);
    state.applianceAmount = clamp(Math.round(state.applianceAmount), 0, C.LIMITS.extra.max);
    state.extraCost = clamp(Math.round(state.extraCost), 0, C.LIMITS.extra.max);
    state.reservePct = clamp(state.reservePct, C.LIMITS.reservePct.min, C.LIMITS.reservePct.max);
    state.moveQuote = clamp(Math.round(state.moveQuote), 0, C.LIMITS.amount.max);
    state.dealAmount = clamp(Math.round(state.dealAmount), 0, C.LIMITS.amount.max);
    state.monthly = clamp(Math.round(state.monthly), 0, C.LIMITS.monthly.max);
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
      var saved = {};
      Object.keys(state).forEach(function (k) { saved[k] = state[k]; });
      saved.tonAuto = tonAuto;
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.pyeong = $('#pyeong');
    el.pyeongHelp = $('#pyeongHelp');
    el.tonHelp = $('#tonHelp');
    el.moveQuote = $('#moveQuote');
    el.quoteHelp = $('#quoteHelp');
    el.typeHelp = $('#typeHelp');
    el.peakChk = $('#peakChk');
    el.weekendChk = $('#weekendChk');
    el.sonnalChk = $('#sonnalChk');
    el.dateHelp = $('#dateHelp');
    el.storageField = $('#storageField');
    el.storageDays = $('#storageDays');

    el.ladderBox = $('#ladderBox');
    el.ladderBadge = $('#ladderBadge');
    el.ladderUseChk = $('#ladderUseChk');
    el.ladderFields = $('#ladderFields');
    el.fromFloor = $('#fromFloor');
    el.toFloor = $('#toFloor');
    el.fromElevChk = $('#fromElevChk');
    el.toElevChk = $('#toElevChk');
    el.ladderHelp = $('#ladderHelp');

    el.cleanBox = $('#cleanBox');
    el.cleanBadge = $('#cleanBadge');
    el.cleanChk = $('#cleanChk');
    el.cleanUnit = $('#cleanUnit');
    el.cleanHelp = $('#cleanHelp');

    el.extraBox = $('#extraBox');
    el.extraBadge = $('#extraBadge');
    el.wallAmount = $('#wallAmount');
    el.wallHelp = $('#wallHelp');
    el.appliance = $('#appliance');
    el.applianceHelp = $('#applianceHelp');

    el.brokerBox = $('#brokerBox');
    el.brokerBadge = $('#brokerBadge');
    el.dealAmountLabel = $('#dealAmountLabel');
    el.dealAmount = $('#dealAmount');
    el.monthlyField = $('#monthlyField');
    el.monthly = $('#monthly');
    el.brokerVatChk = $('#brokerVatChk');
    el.brokerHelp = $('#brokerHelp');

    el.miscBox = $('#miscBox');
    el.miscBadge = $('#miscBadge');
    el.extraCost = $('#extraCost');
    el.extraCostHelp = $('#extraCostHelp');
    el.reserve = $('#reserve');
    el.reserveHelp = $('#reserveHelp');

    el.totalMain = $('#totalMain');
    el.totalUnit = $('#totalUnit');
    el.resultLabel = $('#resultLabel');
    el.resultSub = $('#resultSub');
    el.rangeBadge = $('#rangeBadge');
    el.statMoving = $('#statMoving');
    el.statLadder = $('#statLadder');
    el.statClean = $('#statClean');
    el.statBroker = $('#statBroker');
    el.costSplit = $('#costSplit');
    el.savingBox = $('#savingBox');
    el.savingAmount = $('#savingAmount');
    el.savingNote = $('#savingNote');
    el.calcRows = $('#calcRows');
    el.calcNote = $('#calcNote');
    el.insight = $('#insight');
    el.costTable = $('#costTable');
    el.brokerTable = $('#brokerTable');
    el.brokerNote = $('#brokerNote');
    el.ladderTable = $('#ladderTable');
    el.shareBtn = $('#shareBtn');

    el.checkBarFill = $('#checkBarFill');
    el.checkCount = $('#checkCount');
    el.checklist = $('#checklist');
    el.checkReset = $('#checkReset');

    el.sticky = $('#stickyResult');
    el.stickyTotal = $('#stickyTotal');
    el.stickyMoving = $('#stickyMoving');
    el.toast = $('#toast');
    el.fillExample = $('#fillExample');
    el.resetAll = $('#resetAll');
    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.dataDate = $('#dataDate');
    el.appVersion = $('#appVersion');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
  }

  /* ── 입력값 → 계산기 인자 ─────────────────────────────── */
  function inputs() {
    return {
      pyeong: state.pyeong,
      tonId: state.tonId,
      typeId: state.typeId,
      distanceId: state.distanceId,
      quote: state.moveQuote,
      peak: state.peak,
      weekend: state.weekend,
      sonnal: state.sonnal,
      storageDays: state.storageDays,
      fromFloor: state.fromFloor,
      toFloor: state.toFloor,
      ladderFrom: state.ladderUse && !state.fromElev,
      ladderTo: state.ladderUse && !state.toElev,
      cleaning: state.cleaning,
      cleaningUnit: state.cleaningUnit,
      wallpaperId: state.wallpaperId,
      wallpaperAmount: state.wallAmount,
      applianceId: state.applianceId,
      applianceAmount: state.applianceAmount,
      extraCost: state.extraCost,
      reservePct: state.reservePct,
      dealType: state.dealType,
      dealAmount: state.dealAmount,
      monthly: state.monthly,
      brokerVat: state.brokerVat
    };
  }

  /* ── 폼 동기화 ─────────────────────────────────────────── */
  function setSegment(name, value) {
    var seg = $('.segmented[data-segment="' + name + '"]');
    if (!seg) return;
    $$('button', seg).forEach(function (b) {
      var on = b.getAttribute('data-value') === String(value);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function syncChips(selector, attr, value, tol) {
    $$(selector).forEach(function (b) {
      var v = parseFloat(b.getAttribute(attr));
      b.classList.toggle('is-active', Math.abs(v - value) < (tol || 0.001));
    });
  }

  function syncForm() {
    var ton = C.tonOf(state.tonId);
    var type = C.typeOf(state.typeId);

    setSegment('typeId', state.typeId);
    setSegment('tonId', state.tonId);
    setSegment('distanceId', state.distanceId);
    setSegment('dealType', state.dealType);

    if (document.activeElement !== el.pyeong) el.pyeong.value = moneyText(state.pyeong);
    if (document.activeElement !== el.moveQuote) el.moveQuote.value = moneyText(state.moveQuote);
    if (document.activeElement !== el.storageDays) el.storageDays.value = moneyText(state.storageDays);
    if (document.activeElement !== el.fromFloor) el.fromFloor.value = moneyText(state.fromFloor);
    if (document.activeElement !== el.toFloor) el.toFloor.value = moneyText(state.toFloor);
    if (document.activeElement !== el.cleanUnit) el.cleanUnit.value = moneyText(state.cleaningUnit);
    if (document.activeElement !== el.wallAmount) el.wallAmount.value = moneyText(state.wallAmount);
    if (document.activeElement !== el.appliance) el.appliance.value = moneyText(state.applianceAmount);
    if (document.activeElement !== el.extraCost) el.extraCost.value = moneyText(state.extraCost);
    if (document.activeElement !== el.reserve) el.reserve.value = numNice(state.reservePct, 0);
    if (document.activeElement !== el.dealAmount) el.dealAmount.value = moneyText(state.dealAmount);
    if (document.activeElement !== el.monthly) el.monthly.value = moneyText(state.monthly);

    el.peakChk.checked = state.peak;
    el.weekendChk.checked = state.weekend;
    el.sonnalChk.checked = state.sonnal;
    el.ladderUseChk.checked = state.ladderUse;
    el.ladderFields.hidden = !state.ladderUse;
    el.fromElevChk.checked = state.fromElev;
    el.toElevChk.checked = state.toElev;
    el.cleanChk.checked = state.cleaning;
    el.cleanUnit.disabled = !state.cleaning;
    el.brokerVatChk.checked = state.brokerVat;

    el.storageField.hidden = state.typeId !== 'storage';
    el.monthlyField.hidden = state.dealType !== 'wolse';
    el.dealAmountLabel.textContent = state.dealType === 'sale' ? '매매가'
      : state.dealType === 'wolse' ? '월세 보증금'
      : state.dealType === 'jeonse' ? '전세 보증금'
      : '거래금액';

    syncChips('.chips [data-pyeong]', 'data-pyeong', state.pyeong);
    syncChips('.chips [data-storage]', 'data-storage', state.storageDays);
    syncChips('.chips [data-clean]', 'data-clean', state.cleaningUnit);
    syncChips('.chips [data-extra]', 'data-extra', state.extraCost);
    syncChips('.chips [data-reserve]', 'data-reserve', state.reservePct, 0.01);
    syncChips('.chips [data-deal]', 'data-deal', state.dealAmount);
    $$('.chips [data-wall]').forEach(function (b) {
      var preset = C.wallpaperOf(b.getAttribute('data-wall'));
      b.classList.toggle('is-active', preset.id === state.wallpaperId && preset.unit * state.pyeong === state.wallAmount);
    });
    $$('.chips [data-app]').forEach(function (b) {
      var preset = C.applianceOf(b.getAttribute('data-app'));
      b.classList.toggle('is-active', preset.id === state.applianceId && preset.amount === state.applianceAmount);
    });

    el.typeHelp.textContent = type.note;
    if (state.typeId === 'storage') {
      var st = C.storageCost({ tonId: state.tonId, typeId: state.typeId, days: state.storageDays });
      el.typeHelp.textContent = type.note + ' 지금은 ' + st.days + '일 보관으로 ' + wonKo(st.amount) + '을 더합니다.';
    }
    el.tonHelp.textContent = ton.label + ' 기준 ' + manRounded(ton.base) + ' (공개 시세 ' +
      manRounded(ton.low) + '~' + manRounded(ton.high) + ') · ' + ton.pyeongHint +
      (state.moveQuote > 0 ? ' — 받은 견적 ' + manRounded(state.moveQuote) + '을 이삿짐비로 씁니다.' : '');

    el.quoteHelp.textContent = state.moveQuote > 0
      ? '업체 견적 ' + wonKo(state.moveQuote) + '을 이삿짐비로 씁니다. 톤수 시세 대신 쓰고, 거리·날짜 할증은 고른 조건에 따라 이 금액 위에 더합니다.'
      : '0원이면 ' + ton.label + ' ' + type.label + ' 시세 ' + manRounded(ton.base) +
        '으로 계산합니다. 견적을 받았다면 그 금액을 넣으세요.';

    var sameAsRecommended = C.recommendedTon(state.pyeong) === state.tonId;
    el.pyeongHelp.innerHTML = state.pyeong + '평에는 <strong>' + C.tonOf(C.recommendedTon(state.pyeong)).label +
      '</strong>을 주로 씁니다.' + (sameAsRecommended
        ? ' 지금 선택과 같습니다.'
        : ' 짐이 많으면 한 단계 위 차량을 부르기도 합니다.');

    var s = C.surchargeInfo({ peak: state.peak, weekend: state.weekend, sonnal: state.sonnal });
    if (!s.parts.length) {
      el.dateHelp.textContent = '지금은 할증이 없는 평일 비수기 기준입니다. 할증 합계는 35%에서 멈춥니다.';
    } else {
      el.dateHelp.textContent = s.label + ' 할증 ' + Math.round(s.appliedPct * 100) + '%' +
        (s.capped ? ' (합계 35% 상한 적용)' : '') + ' 이 이사비에 붙습니다.';
    }

    var ladder = C.ladderCost({
      tonId: state.tonId, fromFloor: state.fromFloor, fromOn: state.ladderUse && !state.fromElev,
      toFloor: state.toFloor, toOn: state.ladderUse && !state.toElev
    });
    el.ladderBadge.textContent = !state.ladderUse ? '사용 안 함'
      : ladder.total > 0 ? ladder.count + '회 · ' + manRounded(ladder.total)
      : (state.fromElev && state.toElev ? '엘리베이터만' : '1층 · 없음');
    el.ladderHelp.textContent = !state.ladderUse
      ? '사다리차를 안 쓰면 0원입니다. 5층 이상이거나 엘리베이터를 못 쓰면 위 체크를 켜세요. 아파트 엘리베이터 사용료는 5만~20만원 별도입니다.'
      : ladder.negotiate
        ? '25층 이상은 업체와 협의해야 합니다. 지금은 24층 요금으로 계산했습니다. 아파트 엘리베이터 사용료는 5만~20만원 별도입니다.'
        : '5톤 기준 편도 2~5층 15만원, 10~11층 18만원, 20층 28만원입니다. 아파트 엘리베이터 사용료는 5만~20만원 별도입니다.';

    var clean = C.cleaningCost({ enabled: state.cleaning, pyeong: state.pyeong, unit: state.cleaningUnit });
    el.cleanBadge.textContent = clean.enabled ? manRounded(clean.amount) : '미포함';
    if (!clean.enabled) {
      el.cleanHelp.textContent = '입주청소를 빼고 계산합니다. 필요하면 위 체크를 켜거나 평당 단가를 고르세요.';
    } else if (clean.minApplied) {
      el.cleanHelp.textContent = state.pyeong + '평은 최소 출장비 ' + won(C.CLEANING.minCharge) +
        '원이 적용됩니다. 10평 이하는 평당 계산보다 최소요금이 큽니다.';
    } else {
      el.cleanHelp.textContent = state.pyeong + '평 × ' + won(clean.unit) + '원 = ' + won(clean.amount) + '원';
    }

    var extraTotal = state.wallAmount + state.applianceAmount;
    el.extraBadge.textContent = extraTotal > 0 ? manRounded(extraTotal) : '없음';
    el.wallHelp.textContent = state.wallAmount > 0
      ? '도배 ' + wonKo(state.wallAmount) + ' · ' + state.pyeong + '평 기준 평당 ' +
        won(Math.round(state.wallAmount / Math.max(1, state.pyeong))) + '원입니다. 철거·천장 포함 여부를 견적서에서 확인하세요.'
      : state.pyeong + '평 합지 63만~130만원, 실크 130만~180만원이 2026년 공개 범위입니다. 철거·천장 포함 여부를 확인하세요.';
    el.applianceHelp.textContent = state.applianceAmount > 0
      ? '가전 이전설치 ' + wonKo(state.applianceAmount) + '. 철거·운반·재설치 포함 여부를 업체에 확인하세요.'
      : '삼성 벽걸이 이전설치 193,000원, 스탠드 313,000원, 세탁기·건조기 140,000원(캐리어) 선입니다.';

    var broker = C.brokerageCost({
      dealType: state.dealType, deposit: state.dealAmount, monthly: state.monthly, vat: state.brokerVat
    });
    el.brokerBadge.textContent = broker.total > 0 ? manRounded(broker.total) : '미포함';

    if (state.dealType === 'none') {
      el.brokerHelp.textContent = '중개보수를 빼고 계산합니다. 이사만 하고 거래가 없으면 그대로 두세요.';
    } else if (broker.dealAmount <= 0) {
      el.brokerHelp.textContent = '거래금액을 넣으면 상한요율로 중개보수를 계산합니다.';
    } else if (state.dealType === 'wolse' && broker.converted) {
      el.brokerHelp.textContent = '보증금 ' + wonKo(state.dealAmount) + ' + 월세 ' + wonKo(state.monthly) +
        '×' + broker.multiplier + ' = 거래금액 ' + wonKo(broker.dealAmount) + ' → 상한요율 ' +
        numNice(broker.rate, 1) + '% · ' + wonKo(broker.total);
    } else {
      el.brokerHelp.textContent = (state.dealType === 'sale' ? '매매가 ' : '보증금 ') + wonKo(broker.dealAmount) +
        ' × ' + numNice(broker.rate, 1) + '% = ' + wonKo(broker.base) +
        (broker.capped ? ' (한도액 적용)' : '') + (broker.vat > 0 ? ' + 부가세 ' + wonKo(broker.vat) : '');
    }

    el.miscBadge.textContent = state.reservePct > 0 ? '예비비 ' + numNice(state.reservePct, 0) + '%' : '예비비 없음';
    el.extraCostHelp.textContent = state.extraCost > 0
      ? '기타 ' + wonKo(state.extraCost) + '을 예비비 대상에 더합니다.'
      : '아파트 엘리베이터 사용료, 대형폐기물 스티커, 주차비처럼 견적에 없는 비용을 넣습니다.';
  }

  /* 금액 입력: 입력 중에는 숫자만, 포커스를 벗어나면 콤마를 붙입니다 */
  function bindMoneyField(input, getValue) {
    input.addEventListener('focus', function () {
      input.value = digitsOf(getValue());
      try { input.select(); } catch (e) { /* 선택 불가 시 무시 */ }
    });
    input.addEventListener('blur', function () {
      input.value = moneyText(getValue());
    });
  }

  /* ── 결과 렌더 ─────────────────────────────────────────── */
  function renderResult() {
    var r = C.evaluate(inputs());
    var parts = amountParts(r.total);
    var type = C.typeOf(r.typeId);
    var ton = C.tonOf(r.tonId);

    el.totalMain.textContent = parts.main;
    el.totalUnit.textContent = parts.unit;

    el.resultLabel.textContent = r.total > 0 ? '예상 이사 총비용' : '이사 조건을 입력하세요';

    var dateBits = r.moving.surcharge.parts.length ? r.moving.surcharge.label : '평일 비수기';
    el.resultSub.textContent = [
      r.pyeong + '평',
      ton.label + ' ' + type.label,
      dateBits,
      C.distanceOf(r.moving.distanceId).label
    ].join(' · ');

    el.rangeBadge.textContent = r.moving.quoted
      ? '견적 ' + manPlain(r.moving.base)
      : manPlain(r.totalLow) + '~' + manPlain(r.totalHigh);

    el.statMoving.textContent = manRounded(r.moving.total);
    el.statLadder.textContent = r.ladder.total > 0 ? manRounded(r.ladder.total) : '없음';
    el.statClean.textContent = manRounded(r.cleaning.amount + r.wallpaper.amount);
    el.statBroker.textContent = r.broker.total > 0 ? manRounded(r.broker.total) : '없음';

    var splitBits = ['이삿짐 ' + wonKo(r.moving.total)];
    if (r.storage.enabled && r.storage.amount > 0) splitBits.push('보관료 ' + wonKo(r.storage.amount));
    if (r.ladder.total > 0) splitBits.push('사다리차 ' + wonKo(r.ladder.total));
    if (r.cleaning.amount > 0) splitBits.push('입주청소 ' + wonKo(r.cleaning.amount));
    if (r.wallpaper.amount > 0) splitBits.push('도배 ' + wonKo(r.wallpaper.amount));
    if (r.appliance.amount > 0) splitBits.push('가전 ' + wonKo(r.appliance.amount));
    if (r.extraCost > 0) splitBits.push('기타 ' + wonKo(r.extraCost));
    if (r.reserve > 0) splitBits.push('예비비 ' + wonKo(r.reserve));
    if (r.broker.total > 0) splitBits.push('중개보수 ' + wonKo(r.broker.total));
    el.costSplit.textContent = splitBits.join(' + ') + ' = ' + wonKo(r.total) +
      (splitBits.length === 1 ? ' (이삿짐비만)' : '');

    renderSaving(r);
    renderCalcRows(r);
    renderInsight(r);
    renderCostTable(r);
    renderBrokerTable(r);
    renderLadderTable(r);
    renderSticky(r);

    el.calcNote.textContent = r.typeId === 'storage'
      ? '보관이사는 운송을 두 번 하는 기준(포장이사 × 1.8)에 보관료를 더했습니다. 실제로는 사다리차가 두 번 들 수 있습니다.'
      : '이사비는 공개 시세의 가운데 값입니다. 실제 견적은 업체·현장 조건에 따라 달라집니다.';
  }

  function renderSaving(r) {
    var savings = r.savings;
    el.savingBox.classList.toggle('is-zero', savings <= 0);
    el.savingAmount.textContent = savings > 0 ? '약 ' + wonKo(savings) + ' 절약' : '0원';
    if (savings > 0) {
      el.savingNote.innerHTML = '지금 조건(' + r.moving.surcharge.label + ')은 이사비에 ' +
        Math.round(r.moving.surcharge.appliedPct * 100) + '% 할증이 붙었습니다. ' +
        '성수기·주말·손 없는 날을 피해 <strong>평일 비수기</strong>로 옮기면 이 금액이 그대로 남습니다.';
    } else {
      el.savingNote.textContent = '지금은 할증이 없는 평일 비수기 기준입니다. 날짜를 성수기·주말·손 없는 날로 바꾸면 아낄 수 있는 금액을 보여 줍니다.';
    }
  }

  function renderCalcRows(r) {
    var rows = [];
    rows.push([r.moving.quoted ? '업체 견적 (직접 입력)'
      : '이삿짐 기준가 (' + C.tonOf(r.tonId).label + ' ' + C.typeOf(r.typeId).label + ')',
      manRounded(r.moving.base)]);
    if (r.moving.distanceAdd > 0) {
      rows.push(['이동 거리 (' + C.distanceOf(r.moving.distanceId).label + ')', '+' + manRounded(r.moving.distanceAdd)]);
    }
    if (r.moving.surchargeAmount > 0) {
      rows.push(['날짜 할증 (' + Math.round(r.moving.surcharge.appliedPct * 100) + '%)', '+' + manRounded(r.moving.surchargeAmount)]);
    }
    if (r.storage.enabled) {
      rows.push(['보관료 (' + r.storage.days + '일)', '+' + manRounded(r.storage.amount)]);
    }
    rows.push(['사다리차' + (r.ladder.count > 0 ? ' (' + r.ladder.count + '회)' : ''), r.ladder.total > 0 ? '+' + manRounded(r.ladder.total) : '0원']);
    rows.push(['입주청소 (' + r.pyeong + '평)', r.cleaning.enabled ? '+' + manRounded(r.cleaning.amount) : '0원']);
    if (r.wallpaper.amount > 0) rows.push(['도배', '+' + manRounded(r.wallpaper.amount)]);
    if (r.appliance.amount > 0) rows.push(['가전 이전설치', '+' + manRounded(r.appliance.amount)]);
    if (r.extraCost > 0) rows.push(['기타 비용', '+' + manRounded(r.extraCost)]);
    rows.push(['예비비 (' + numNice(r.reservePct, 0) + '%)', r.reserve > 0 ? '+' + manRounded(r.reserve) : '0원']);
    if (r.broker.total > 0) {
      rows.push(['중개보수 (' + numNice(r.broker.rate, 1) + '%)', '+' + manRounded(r.broker.total)]);
    }

    var html = rows.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('');
    html += '<div class="cap-row is-plus"><span>예상 총비용</span><b>' + won(r.total) + '원</b></div>';
    el.calcRows.innerHTML = html;
  }

  function renderInsight(r) {
    el.insight.classList.remove('is-warn', 'is-ok');
    var bits = [];

    if (r.total <= 0) {
      el.insight.innerHTML = '이사 유형과 평수를 고르면 예상 총비용이 바로 계산됩니다.';
      return;
    }

    var optional = r.storage.amount + r.ladder.total + r.cleaning.amount + r.wallpaper.amount +
      r.appliance.amount + r.extraCost + r.reserve + r.broker.total;
    if (optional === 0) {
      el.insight.classList.add('is-ok');
      el.insight.innerHTML = '지금은 이삿짐비 ' + wonKo(r.moving.total) + '만 들어 있습니다. ' +
        '입주청소·사다리차·중개보수·예비비는 위에서 넣으면 총비용에 더해집니다.' +
        (r.moving.quoted ? ' 받은 견적 금액을 그대로 썼습니다.' : '');
      return;
    }

    if (r.cleaning.minApplied) {
      bits.push(r.pyeong + '평은 입주청소 최소 출장비 20만원이 적용되었습니다.');
    }
    if (r.broker.total > 0 && r.broker.capped) {
      bits.push('중개보수는 상한요율로 계산한 금액보다 한도액이 낮아 한도액(' + wonKo(r.broker.base) + ')이 적용되었습니다.');
    }
    if (r.broker.total > 0) {
      bits.push('중개보수 ' + wonKo(r.broker.total) + '은 상한요율 기준이라 중개사와 협의로 낮출 수 있습니다.');
    } else {
      bits.push('중개보수는 넣지 않았습니다. 매매·전세·월세 거래가 있으면 거래 종류를 골라 주세요.');
    }
    if (r.savings > 0) {
      el.insight.classList.add('is-warn');
      bits.unshift('날짜 할증 ' + wonKo(r.savings) + '이 붙어 있습니다.');
    } else {
      el.insight.classList.add('is-ok');
      bits.unshift(r.pyeong + '평 ' + C.tonOf(r.tonId).label + ' ' + C.typeOf(r.typeId).label + ' 기준 이삿짐 ' +
        manRounded(r.moving.total) + ', 사다리차 ' + manRounded(r.ladder.total) + ', 청소 ' +
        manRounded(r.cleaning.amount) + '입니다.');
    }
    el.insight.innerHTML = bits.join(' ');
  }

  function shareOf(part, total) {
    return total > 0 ? pct1(part / total * 100) : '—';
  }

  function renderCostTable(r) {
    var rows = [];
    rows.push(['이삿짐 (' + C.typeOf(r.typeId).label + ')', r.moving.total, true]);
    if (r.storage.enabled) rows.push(['보관료 (' + r.storage.days + '일)', r.storage.amount]);
    rows.push(['사다리차', r.ladder.total]);
    rows.push(['입주청소', r.cleaning.amount]);
    if (r.wallpaper.amount > 0) rows.push(['도배', r.wallpaper.amount]);
    if (r.appliance.amount > 0) rows.push(['가전 이전설치', r.appliance.amount]);
    if (r.extraCost > 0) rows.push(['기타 비용', r.extraCost]);
    rows.push(['예비비 (' + numNice(r.reservePct, 0) + '%)', r.reserve]);
    if (r.broker.total > 0) rows.push(['중개보수', r.broker.total]);

    var html = rows.map(function (row) {
      return '<tr><th scope="row">' + row[0] + '</th><td>' + manRounded(row[1]) + '</td><td>' +
        shareOf(row[1], r.total) + '</td></tr>';
    }).join('');
    html += '<tr class="is-base"><th scope="row">총비용</th><td>' + won(r.total) + '원</td><td>100%</td></tr>';
    el.costTable.tBodies[0].innerHTML = html;
  }

  function renderBrokerTable(r) {
    var b = r.broker;
    var rows = [];
    var typeLabel = '없음';
    C.BROKER.dealTypes.forEach(function (d) { if (d.id === b.dealType) typeLabel = d.label; });

    rows.push(['거래 종류', typeLabel, '']);
    if (b.dealAmount > 0) {
      rows.push(['거래금액' + (b.converted ? ' (월세 환산)' : ''),
        b.converted ? '보증금 + 월세×' + b.multiplier : '계약 금액', won(b.dealAmount) + '원']);
      rows.push(['상한요율', b.dealType === 'sale' ? '매매·교환' : '임대차', numNice(b.rate, 1) + '%']);
      rows.push(['산출액', won(b.dealAmount) + ' × ' + numNice(b.rate, 1) + '%', won(b.gross || b.base) + '원']);
      if (b.cap > 0) rows.push(['한도액', b.capped ? '산출액이 한도액을 넘어 적용' : '한도액 이하', won(b.cap) + '원']);
      rows.push(['중개보수', b.capped ? '한도액 적용' : '상한 기준', won(b.base) + '원']);
      if (b.vat > 0) rows.push(['부가세 10%', '일반과세자 기준', won(b.vat) + '원']);
      rows.push(['합계 (한쪽)', '매도·매수 또는 임대·임차 각각', won(b.total) + '원']);
    }

    el.brokerTable.tBodies[0].innerHTML = rows.map(function (row) {
      return '<tr><th scope="row">' + row[0] + '</th><td>' + (row[1] || '—') + '</td><td>' + (row[2] || '—') + '</td></tr>';
    }).join('');

    el.brokerNote.textContent = b.dealType === 'none'
      ? '중개보수를 빼고 계산했습니다. 거래 종류를 고르면 상한요율과 한도액으로 계산합니다.'
      : '요율은 상한이므로 그 안에서 협의할 수 있습니다. 부가세는 별도이며, 시·도 조례와 중개사무소 과세 유형에 따라 달라질 수 있습니다.';
  }

  function renderLadderTable(r) {
    var rows = [];
    function cell(label, side) {
      if (side.price > 0) return [label, side.floor + '층', won(side.price) + '원'];
      return [label, side.floor + '층', side.floor <= 1 ? '1층 · 없음' : '엘리베이터'];
    }
    rows.push(cell('출발지', r.ladder.from));
    rows.push(cell('도착지', r.ladder.to));
    rows.push(['합계', r.ladder.count + '회', won(r.ladder.total) + '원']);

    el.ladderTable.tBodies[0].innerHTML = rows.map(function (row, i) {
      var cls = i === rows.length - 1 ? ' class="is-base"' : '';
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td>' + row[1] + '</td><td>' + row[2] + '</td></tr>';
    }).join('');
  }

  function renderSticky(r) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyTotal.textContent = r.total > 0 ? manRounded(r.total) : '—';
    el.stickyMoving.textContent = r.moving.total > 0 ? manRounded(r.moving.total) : '—';
  }

  function refresh() {
    syncForm();
    renderResult();
    saveState();
  }

  /* ── 체크리스트 ───────────────────────────────────────── */
  var checkState = { done: {} };

  function loadChecks() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(CHECK_KEY) || 'null'); } catch (e) { raw = null; }
    if (raw && raw.done && typeof raw.done === 'object') checkState.done = raw.done;
  }

  function saveChecks() {
    try {
      localStorage.setItem(CHECK_KEY, JSON.stringify({ done: checkState.done, updatedAt: new Date().toISOString() }));
    } catch (e) { /* 무시 */ }
  }

  function renderChecklist() {
    el.checklist.innerHTML = C.CHECKLIST.map(function (phase) {
      var items = phase.items.map(function (item) {
        var on = checkState.done[item.id] === true;
        return '<label class="check-item' + (on ? ' is-done' : '') + '">' +
          '<input type="checkbox" data-check="' + item.id + '"' + (on ? ' checked' : '') + '>' +
          '<span class="check-body"><b>' + item.text + '</b><small>' + item.help + '</small></span>' +
          '</label>';
      }).join('');
      return '<div class="check-group" data-phase="' + phase.id + '">' +
        '<h3 class="check-group-title">' + phase.label + '<small>' + phase.hint + '</small></h3>' +
        items + '</div>';
    }).join('');

    var all = C.checklistItems();
    var done = all.filter(function (item) { return checkState.done[item.id] === true; }).length;
    el.checkCount.textContent = done + ' / ' + all.length + ' 완료';
    el.checkBarFill.style.width = all.length ? Math.round(done / all.length * 100) + '%' : '0%';
  }

  /* ── 공유 ─────────────────────────────────────────────── */
  function shareUrl() {
    var url = (CFG.siteUrl || '').trim();
    if (url && /^https?:\/\//.test(url)) return url.replace(/\/?$/, '/');
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return location.origin + location.pathname;
    }
    return '';
  }

  function shareText() {
    var r = C.evaluate(inputs());
    var type = C.typeOf(r.typeId);
    var lines = [
      '🚚 이사 총비용 계산',
      '· ' + r.pyeong + '평 · ' + C.tonOf(r.tonId).label + ' ' + type.label + ' · ' +
        (r.moving.surcharge.parts.length ? r.moving.surcharge.label : '평일 비수기') + ' · ' +
        C.distanceOf(r.moving.distanceId).label,
      '· 이삿짐 ' + wonKo(r.moving.total) + (r.moving.quoted ? ' (업체 견적 금액)' : '') +
        ' · 사다리차 ' + wonKo(r.ladder.total) + ' · 입주청소 ' + wonKo(r.cleaning.amount)
    ];
    if (r.wallpaper.amount > 0) lines.push('· 도배 ' + wonKo(r.wallpaper.amount));
    if (r.appliance.amount > 0) lines.push('· 가전 이전설치 ' + wonKo(r.appliance.amount));
    if (r.broker.total > 0) {
      lines.push('· 중개보수 ' + wonKo(r.broker.total) + ' (' + numNice(r.broker.rate, 1) + '% · 부가세 ' + (r.broker.vat > 0 ? '포함' : '별도') + ')');
    }
    if (r.reserve > 0) lines.push('· 예비비 ' + wonKo(r.reserve) + ' (' + numNice(r.reservePct, 0) + '%)');
    lines.push('· 예상 총비용 ' + wonKo(r.total) + ' (시세 범위 ' + manPlain(r.totalLow) + '~' + manPlain(r.totalHigh) + ')');
    lines.push(r.savings > 0
      ? '· 평일 비수기로 옮기면 ' + wonKo(r.savings) + ' 절약'
      : '· 지금은 할증 없는 평일 비수기 기준');
    var url = shareUrl();
    if (url) lines.push('', '이사 총비용 계산기 → ' + url);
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

  function doShare() {
    copyText(shareText()).then(function () {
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
    var now = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    applyTheme(now);
    el.themeBtn.addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = ads.slots || {};
    var hasAny = Object.keys(slots).some(function (k) { return !!slots[k]; });
    var boxes = $$('.ad-slot');
    if (!hasAny && !ads.showPlaceholders) {
      boxes.forEach(function (b) { b.hidden = true; });
      return;
    }
    boxes.forEach(function (box) {
      var key = box.getAttribute('data-ad-slot');
      var slot = slots[key];
      box.hidden = false;
      box.removeAttribute('aria-hidden');
      if (slot) {
        box.classList.add('ad-slot--live');
        box.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + slot + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      } else {
        box.textContent = '광고';
      }
    });
    if (!hasAny) return;
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ads.client;
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      $$('.ad-slot--live ins.adsbygoogle').forEach(function () {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 무시 */ }
      });
    };
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (el.promoHeading && coupang.heading) el.promoHeading.textContent = coupang.heading;
    if (el.promoSub) el.promoSub.textContent = coupang.subheading || '';
    if (!items.length) {
      if (el.promoSection) el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<a class="promo-item" href="' + it.url + '" target="_blank" rel="noopener sponsored">' +
        '<span class="promo-body"><span class="promo-name">' + (it.name || '상품') + '</span>' +
        '<span class="promo-meta">' + (it.meta || '') + '</span></span>' +
        '<span class="promo-cta">보기</span></a>';
    }).join('');
    el.promoDisclosure.textContent = coupang.disclosure || '';
    el.footerDisclosure.textContent = coupang.disclosure || '';
    el.footerDisclosure.hidden = false;
  }

  /* ── 앱 설치 ─────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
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
      toast('홈 화면에 추가했어요.');
    });
  }

  /* ── 서비스 워커 ─────────────────────────────────────── */
  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              toast('새 버전이 준비됐어요. 새로고침하면 반영됩니다.');
            }
          });
        });
      }).catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
    });
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  function bindEvents() {
    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-value]');
        if (!btn) return;
        var name = seg.getAttribute('data-segment');
        var value = btn.getAttribute('data-value');
        if (name === 'typeId') {
          state.typeId = value;
          if (tonAuto) state.tonId = value === 'yongdal' ? '1t' : C.recommendedTon(state.pyeong);
        }
        else if (name === 'tonId') { state.tonId = value; tonAuto = false; }
        else if (name === 'distanceId') state.distanceId = value;
        else if (name === 'dealType') state.dealType = value;
        refresh();
      });
    });

    function applyPyeong(p) {
      state.pyeong = clamp(Math.round(p), C.LIMITS.pyeong.min, C.LIMITS.pyeong.max);
      /* 사용자가 톤수를 직접 고르기 전까지만 권장 톤수로 따라갑니다. */
      if (tonAuto) state.tonId = C.typeOf(state.typeId).id === 'yongdal' ? '1t' : C.recommendedTon(state.pyeong);
      var preset = C.wallpaperOf(state.wallpaperId);
      if (preset.id !== 'none') state.wallAmount = preset.unit * state.pyeong;
      refresh();
    }

    el.pyeong.addEventListener('input', function () {
      var v = moneyValue(el.pyeong.value);
      if (!v) return;   /* 지우는 중에는 건드리지 않습니다 */
      applyPyeong(v);
    });
    bindMoneyField(el.pyeong, function () { return state.pyeong; });
    $$('.chips [data-pyeong]').forEach(function (b) {
      b.addEventListener('click', function () {
        applyPyeong(parseInt(b.getAttribute('data-pyeong'), 10) || 0);
      });
    });

    el.moveQuote.addEventListener('input', function () {
      state.moveQuote = clamp(moneyValue(el.moveQuote.value), 0, C.LIMITS.amount.max);
      refresh();
    });
    bindMoneyField(el.moveQuote, function () { return state.moveQuote; });

    el.ladderUseChk.addEventListener('change', function () {
      state.ladderUse = el.ladderUseChk.checked;
      refresh();
    });

    el.storageDays.addEventListener('input', function () {
      state.storageDays = clamp(moneyValue(el.storageDays.value), C.LIMITS.days.min, C.LIMITS.days.max);
      refresh();
    });
    bindMoneyField(el.storageDays, function () { return state.storageDays; });
    $$('.chips [data-storage]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.storageDays = parseInt(b.getAttribute('data-storage'), 10) || 30;
        refresh();
      });
    });

    [['peakChk', 'peak'], ['weekendChk', 'weekend'], ['sonnalChk', 'sonnal'],
      ['fromElevChk', 'fromElev'], ['toElevChk', 'toElev'], ['brokerVatChk', 'brokerVat']].forEach(function (pair) {
      el[pair[0]].addEventListener('change', function () {
        state[pair[1]] = el[pair[0]].checked;
        refresh();
      });
    });

    el.cleanChk.addEventListener('change', function () {
      state.cleaning = el.cleanChk.checked;
      refresh();
    });

    [['fromFloor', 'fromFloor'], ['toFloor', 'toFloor']].forEach(function (pair) {
      var input = el[pair[0]];
      input.addEventListener('input', function () {
        state[pair[1]] = clamp(moneyValue(input.value), C.LIMITS.floor.min, C.LIMITS.floor.max);
        refresh();
      });
      bindMoneyField(input, function () { return state[pair[1]]; });
    });

    el.cleanUnit.addEventListener('input', function () {
      state.cleaningUnit = clamp(moneyValue(el.cleanUnit.value), C.LIMITS.unit.min, C.LIMITS.unit.max);
      refresh();
    });
    bindMoneyField(el.cleanUnit, function () { return state.cleaningUnit; });
    $$('.chips [data-clean]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cleaningUnit = parseInt(b.getAttribute('data-clean'), 10) || 0;
        if (!state.cleaning) state.cleaning = true;
        refresh();
      });
    });

    el.wallAmount.addEventListener('input', function () {
      state.wallAmount = clamp(moneyValue(el.wallAmount.value), 0, C.LIMITS.extra.max);
      state.wallpaperId = 'none';
      $$('.chips [data-wall]').forEach(function (b) { b.classList.remove('is-active'); });
      refresh();
    });
    bindMoneyField(el.wallAmount, function () { return state.wallAmount; });
    $$('.chips [data-wall]').forEach(function (b) {
      b.addEventListener('click', function () {
        var preset = C.wallpaperOf(b.getAttribute('data-wall'));
        state.wallpaperId = preset.id;
        state.wallAmount = preset.unit * state.pyeong;
        refresh();
      });
    });

    el.appliance.addEventListener('input', function () {
      state.applianceAmount = clamp(moneyValue(el.appliance.value), 0, C.LIMITS.extra.max);
      state.applianceId = 'none';
      $$('.chips [data-app]').forEach(function (b) { b.classList.remove('is-active'); });
      refresh();
    });
    bindMoneyField(el.appliance, function () { return state.applianceAmount; });
    $$('.chips [data-app]').forEach(function (b) {
      b.addEventListener('click', function () {
        var preset = C.applianceOf(b.getAttribute('data-app'));
        state.applianceId = preset.id;
        state.applianceAmount = preset.amount;
        refresh();
      });
    });

    el.extraCost.addEventListener('input', function () {
      state.extraCost = clamp(moneyValue(el.extraCost.value), 0, C.LIMITS.extra.max);
      refresh();
    });
    bindMoneyField(el.extraCost, function () { return state.extraCost; });
    $$('.chips [data-extra]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.extraCost = parseInt(b.getAttribute('data-extra'), 10) || 0;
        refresh();
      });
    });

    el.reserve.addEventListener('input', function () {
      state.reservePct = clamp(parseFloat(el.reserve.value) || 0, C.LIMITS.reservePct.min, C.LIMITS.reservePct.max);
      refresh();
    });
    $$('.chips [data-reserve]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.reservePct = parseFloat(b.getAttribute('data-reserve')) || 0;
        refresh();
      });
    });

    [['dealAmount', 'dealAmount'], ['monthly', 'monthly']].forEach(function (pair) {
      var input = el[pair[0]];
      input.addEventListener('input', function () {
        state[pair[1]] = clamp(moneyValue(input.value), 0, C.LIMITS.amount.max);
        refresh();
      });
      bindMoneyField(input, function () { return state[pair[1]]; });
    });
    $$('.chips [data-deal]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.dealAmount = parseInt(b.getAttribute('data-deal'), 10) || 0;
        refresh();
      });
    });

    el.shareBtn.addEventListener('click', doShare);

    /* 2026년 참고 평균값을 한 번에 채우기 (원할 때만) */
    if (el.fillExample) {
      el.fillExample.addEventListener('click', function () {
        var E = C.EXAMPLE_FILL;
        Object.keys(E).forEach(function (k) { state[k] = E[k]; });
        tonAuto = true;
        refresh();
        toast('24평 기준 예시를 채썼어요. 우리 집 조건과 견적에 맞게 고쳐 보세요.');
      });
    }

    /* 청소·사다리차·복비·예비비를 모두 0원으로 되돌리기 */
    if (el.resetAll) {
      el.resetAll.addEventListener('click', function () {
        resetState();
        tonAuto = true;
        refresh();
        toast('선택 항목을 모두 0원으로 되돌렸어요. 이삿짐비는 톤수 시세로 계산합니다.');
      });
    }

    el.checklist.addEventListener('change', function (e) {
      var box = e.target.closest('input[data-check]');
      if (!box) return;
      var id = box.getAttribute('data-check');
      if (box.checked) checkState.done[id] = true;
      else delete checkState.done[id];
      box.closest('.check-item').classList.toggle('is-done', box.checked);
      var all = C.checklistItems();
      var done = all.filter(function (item) { return checkState.done[item.id] === true; }).length;
      el.checkCount.textContent = done + ' / ' + all.length + ' 완료';
      el.checkBarFill.style.width = all.length ? Math.round(done / all.length * 100) + '%' : '0%';
      saveChecks();
    });

    el.checkReset.addEventListener('click', function () {
      checkState.done = {};
      saveChecks();
      renderChecklist();
      toast('체크리스트를 초기화했어요.');
    });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    loadChecks();
    initTheme();
    bindEvents();
    initAds();
    initPromo();
    initInstall();
    initSW();
    if (el.dataDate) el.dataDate.textContent = C.DATA_DATE;
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    renderChecklist();
    refresh();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
