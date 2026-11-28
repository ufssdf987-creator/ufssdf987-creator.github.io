/*!
 * app.js — 결혼 총비용·혼인공제 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var C = window.WeddingCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'weddingbudget.state.v2';
  var CHECK_KEY = 'weddingbudget.checklist.v1';
  var THEME_KEY = 'weddingbudget.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }

  /** 6,283만 2,000원처럼 단위를 살려 읽기 쉽게 */
  function wonKo(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var restEok = n - eok * 100000000;
      var manEok = Math.floor(restEok / 10000);
      var wonEok = restEok % 10000;
      return sign + eok + '억' +
        (manEok > 0 ? ' ' + nf.format(manEok) + '만' : '') +
        (wonEok > 0 ? ' ' + nf.format(wonEok) + '원' : '원');
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      return sign + nf.format(m) + '만' + (rest > 0 ? ' ' + nf.format(rest) + '원' : '원');
    }
    return sign + nf.format(n) + '원';
  }

  /** 1,628만원 · 375만원 (표·통계용 짧은 표기) */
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

  /** 253만원 · 4,061만원처럼 만원 단위로 반올림한 표기 */
  function manRounded(v) {
    var n = Math.round(Math.abs(v) / 10000) * 10000;
    return manShort(v < 0 ? -n : n);
  }

  /** 6,283만 (배지용, '원' 없이) */
  function manPlain(v) {
    var n = Math.round(Math.abs(v) / 10000) * 10000;
    return manShort(n).replace(/만원$/, '만').replace(/원$/, '원');
  }

  /** 결과 카드의 큰 숫자: {main, unit} — 4,283만 / 2,000원 */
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
  /* 0원은 빈칸으로 두고 placeholder 로 안내합니다(입력 전 상태를 분명히). */
  function fieldMoney(v) { return v > 0 ? moneyText(v) : ''; }
  function numNice(v, digits) {
    if (!isFinite(v)) return '0';
    var s = digits ? Number(v).toFixed(digits) : String(Math.round(v));
    return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
  }
  function pct1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (r % 1 === 0 ? String(Math.round(r)) : r.toFixed(1)) + '%';
  }

  /* ── 상태 ───────────────────────────────────────────────
     2026-11-29: 처음 열었을 때 임의의 평균값(예물 588만·예단 1,030만·보증금 3억 등)이
     자동으로 합산되지 않도록 **0원에서 시작**합니다. 사용자가 넣은 항목만 더합니다.
     평균값은 '평균 예시 채우기' 버튼을 눌렀을 때만 들어갑니다. */
  var state = {
    guests: 0,
    guaranteed: 0,
    guaranteeOn: true,
    mealPerGuest: 0,
    hallFee: 0,
    decor: 0,
    sdmMode: 'package',
    sdmPackage: 0,
    studio: 0,
    dress: 0,
    makeup: 0,
    snap: 0,
    jewelry: 0,
    yedan: 0,
    yibaji: 0,
    honeymoon: 0,
    appliance: 0,
    furniture: 0,
    living: 0,
    deposit: 0,
    loan: 0,
    rate: 3.5,
    etcCost: 0,
    reservePct: 5,
    giftPerGuest: 0,
    giftExtra: 0,
    groomSupport: 0,
    brideSupport: 0,
    groomPrior: 0,
    bridePrior: 0,
    groomShare: 50
  };

  /* '평균 예시 채우기' 버튼이 넣는 2026년 참고 평균값 (계산에 자동으로 들어가지 않음) */
  var AVERAGE = {
    guests: 200, guaranteed: 200, mealPerGuest: 60000, hallFee: 3500000, decor: 780000,
    sdmPackage: 3000000, studio: 1400000, dress: 1600000, makeup: 820000,
    snap: 750000, jewelry: 5880000, yedan: 10300000, yibaji: 1550000,
    honeymoon: 7630000, appliance: 8000000, furniture: 5000000, living: 1450000,
    deposit: 300000000, loan: 100000000, rate: 3.5, giftPerGuest: 100000,
    giftExtra: 0, groomSupport: 100000000, brideSupport: 100000000,
    groomPrior: 0, bridePrior: 0, etcCost: 0, reservePct: 5
  };

  /* 예식장 프리셋을 쓰는 동안에는 하객·식대 칩과 프리셋을 함께 표시합니다. */
  var venueAuto = false;

  function currentVenueId() {
    if (!venueAuto) return '';
    var hit = '';
    C.VENUE_PRESETS.forEach(function (p) {
      if (p.hall === state.hallFee && p.meal === state.mealPerGuest && p.decor === state.decor) hit = p.id;
    });
    return hit;
  }

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.sdmMode === 'detail' || raw.sdmMode === 'package') state.sdmMode = raw.sdmMode;

    ['guests', 'guaranteed', 'mealPerGuest', 'hallFee', 'decor', 'sdmPackage', 'studio', 'dress',
      'makeup', 'snap', 'jewelry', 'yedan', 'yibaji', 'honeymoon', 'appliance', 'furniture',
      'living', 'deposit', 'loan', 'etcCost', 'reservePct', 'giftPerGuest', 'giftExtra',
      'groomSupport', 'brideSupport', 'groomPrior', 'bridePrior', 'groomShare', 'rate'
    ].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });

    state.guaranteeOn = raw.guaranteeOn !== false;
    venueAuto = raw.venueAuto === true;

    state.guests = clamp(Math.round(state.guests), C.LIMITS.guests.min, C.LIMITS.guests.max);
    state.guaranteed = clamp(Math.round(state.guaranteed), C.LIMITS.guaranteed.min, C.LIMITS.guaranteed.max);
    state.mealPerGuest = clamp(Math.round(state.mealPerGuest), C.LIMITS.meal.min, C.LIMITS.meal.max);
    state.reservePct = clamp(state.reservePct, C.LIMITS.reservePct.min, C.LIMITS.reservePct.max);
    state.groomShare = clamp(Math.round(state.groomShare), C.LIMITS.share.min, C.LIMITS.share.max);
    state.rate = clamp(state.rate, 0, 30);
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        var saved = {};
        Object.keys(state).forEach(function (k) { saved[k] = state[k]; });
        saved.venueAuto = venueAuto;
        localStorage.setItem(STORE_KEY, JSON.stringify(saved));
      } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    ['guests', 'guestsHelp', 'mealPerGuest', 'mealHelp', 'venueHelp',
      'guaranteed', 'guaranteeOn', 'guaranteedHelp', 'hallFee', 'hallFeeTop', 'hallHelp', 'decor', 'decorHelp',
      'fillAverage', 'resetAll', 'benefitBox', 'benefitLabel', 'benefitAmount', 'benefitNote',
      'benefitSummaryLine', 'giftSplitNote',
      'venueBadge', 'sdmBadge', 'giftsBadge', 'honeymoonBadge', 'homeBadge', 'houseBadge',
      'miscBadge', 'giftBadge', 'supportBadge', 'splitBadge',
      'sdmPackage', 'sdmHelp', 'sdmPackageField', 'sdmDetailFields', 'studio', 'dress', 'makeup',
      'snap', 'snapHelp', 'jewelry', 'jewelryHelp', 'yedan', 'yedanHelp', 'yibaji', 'yibajiHelp',
      'honeymoon', 'honeymoonHelp', 'appliance', 'furniture', 'living', 'livingHelp',
      'deposit', 'depositHelp', 'loan', 'loanHelp', 'rate', 'rateHelp',
      'etcCost', 'etcCostHelp', 'reserve', 'reserveHelp',
      'giftPerGuest', 'giftPerHelp', 'giftExtra', 'giftExtraHelp',
      'groomSupport', 'brideSupport', 'groomPrior', 'bridePrior', 'groomShare', 'groomShareHelp'
    ].forEach(function (id) { el[id] = document.getElementById(id); });

    el.totalMain = $('#totalMain');
    el.totalUnit = $('#totalUnit');
    el.resultLabel = $('#resultLabel');
    el.resultSub = $('#resultSub');
    el.rangeBadge = $('#rangeBadge');
    el.statVenue = $('#statVenue');
    el.statSdm = $('#statSdm');
    el.statGifts = $('#statGifts');
    el.statHome = $('#statHome');
    el.costSplit = $('#costSplit');
    el.afterBox = $('#afterBox');
    el.afterLabel = $('#afterLabel');
    el.afterAmount = $('#afterAmount');
    el.afterNote = $('#afterNote');
    el.splitBarFill = $('#splitBarFill');
    el.splitGroom = $('#splitGroom');
    el.splitBride = $('#splitBride');
    el.splitNote = $('#splitNote');
    el.calcRows = $('#calcRows');
    el.calcNote = $('#calcNote');
    el.insight = $('#insight');
    el.costTable = $('#costTable');
    el.taxTable = $('#taxTable');
    el.taxNote = $('#taxNote');
    el.shareBtn = $('#shareBtn');

    el.checkBarFill = $('#checkBarFill');
    el.checkCount = $('#checkCount');
    el.checklist = $('#checklist');
    el.checkReset = $('#checkReset');

    el.sticky = $('#stickyResult');
    el.stickyTotal = $('#stickyTotal');
    el.stickyBurden = $('#stickyBurden');
    el.toast = $('#toast');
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
      guests: state.guests,
      guaranteed: state.guaranteed,
      guaranteeOn: state.guaranteeOn,
      mealPerGuest: state.mealPerGuest,
      hallFee: state.hallFee,
      decor: state.decor,
      sdmMode: state.sdmMode,
      sdmPackage: state.sdmPackage,
      studio: state.studio,
      dress: state.dress,
      makeup: state.makeup,
      snap: state.snap,
      jewelry: state.jewelry,
      yedan: state.yedan,
      yibaji: state.yibaji,
      honeymoon: state.honeymoon,
      appliance: state.appliance,
      furniture: state.furniture,
      living: state.living,
      deposit: state.deposit,
      loan: state.loan,
      rate: state.rate,
      etcCost: state.etcCost,
      reservePct: state.reservePct,
      giftPerGuest: state.giftPerGuest,
      giftExtra: state.giftExtra,
      groomSupport: state.groomSupport,
      brideSupport: state.brideSupport,
      groomPrior: state.groomPrior,
      bridePrior: state.bridePrior,
      groomShare: state.groomShare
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
    setSegment('sdmMode', state.sdmMode);
    var venueId = currentVenueId();
    setSegment('venueId', venueId || '__none__');

    var moneyFields = ['mealPerGuest', 'decor', 'sdmPackage', 'studio', 'dress', 'makeup',
      'snap', 'jewelry', 'yedan', 'yibaji', 'honeymoon', 'appliance', 'furniture', 'living',
      'deposit', 'loan', 'etcCost', 'giftPerGuest', 'giftExtra', 'groomSupport', 'brideSupport',
      'groomPrior', 'bridePrior'];
    moneyFields.forEach(function (k) {
      if (el[k] && document.activeElement !== el[k]) el[k].value = fieldMoney(state[k]);
    });
    /* 첫 화면 대관료와 예식장 상세 대관료는 같은 값입니다. */
    ['hallFee', 'hallFeeTop'].forEach(function (k) {
      if (el[k] && document.activeElement !== el[k]) el[k].value = fieldMoney(state.hallFee);
    });
    if (document.activeElement !== el.guests) el.guests.value = state.guests > 0 ? moneyText(state.guests) : '';
    if (document.activeElement !== el.guaranteed) el.guaranteed.value = state.guaranteed > 0 ? moneyText(state.guaranteed) : '';
    if (document.activeElement !== el.reserve) el.reserve.value = numNice(state.reservePct, 0);
    if (document.activeElement !== el.rate) el.rate.value = numNice(state.rate, 1);
    if (document.activeElement !== el.groomShare) el.groomShare.value = numNice(state.groomShare, 0);

    el.guaranteeOn.checked = state.guaranteeOn;
    el.guaranteed.disabled = !state.guaranteeOn;
    el.sdmPackageField.hidden = state.sdmMode !== 'package';
    el.sdmDetailFields.hidden = state.sdmMode !== 'detail';

    syncChips('.chips [data-guests]', 'data-guests', state.guests);
    syncChips('.chips [data-meal]', 'data-meal', state.mealPerGuest);
    syncChips('.chips [data-decor]', 'data-decor', state.decor);
    syncChips('.chips [data-sdm]', 'data-sdm', state.sdmPackage);
    syncChips('.chips [data-snap]', 'data-snap', state.snap);
    syncChips('.chips [data-yedan]', 'data-yedan', state.yedan);
    syncChips('.chips [data-honeymoon]', 'data-honeymoon', state.honeymoon);
    syncChips('.chips [data-deposit]', 'data-deposit', state.deposit);
    syncChips('.chips [data-etc]', 'data-etc', state.etcCost);
    syncChips('.chips [data-reserve]', 'data-reserve', state.reservePct, 0.01);
    syncChips('.chips [data-gift]', 'data-gift', state.giftPerGuest);
    syncChips('.chips [data-groom]', 'data-groom', state.groomSupport);
    syncChips('.chips [data-bride]', 'data-bride', state.brideSupport);
    syncChips('.chips [data-share]', 'data-share', state.groomShare);

    var venue = C.venueCost({
      guests: state.guests, guaranteed: state.guaranteed, guaranteeOn: state.guaranteeOn,
      mealPerGuest: state.mealPerGuest, hallFee: state.hallFee, decor: state.decor
    });

    el.venueHelp.textContent = C.VENUE_PRESETS.some(function (p) { return p.id === venueId; })
      ? C.venueOf(venueId).note
      : ((state.hallFee > 0 || state.mealPerGuest > 0 || state.decor > 0)
        ? '대관료·장식·식대를 직접 넣은 값으로 계산합니다. 위 프리셋을 누르면 중간값으로 돌아갑니다.'
        : '규모를 고르거나 대관료·식대를 직접 넣으면 예식장 비용이 계산됩니다.');

    if (state.guaranteeOn && venue.guaranteeExtra > 0) {
      el.guaranteedHelp.textContent = '하객 ' + venue.guests + '명이지만 보증인원 ' + venue.guaranteed +
        '명분 식대를 계산합니다. 빈자리 ' + venue.guaranteeExtra + '명분 ' +
        wonKo(venue.guaranteeExtra * venue.mealPerGuest) + '이 나갑니다.';
    } else if (state.guaranteeOn) {
      el.guaranteedHelp.textContent = '지금은 하객 ' + venue.guests + '명 중 ' + venue.paidGuests +
        '명분 식대를 계산합니다.';
    } else {
      el.guaranteedHelp.textContent = '보증인원을 적용하지 않고 실제 하객 수만큼만 식대를 계산합니다. 계약서 조건과 다를 수 있습니다.';
    }

    el.guestsHelp.textContent = '전국 최소보증인원 중간값이 200명입니다. 실제 참석률은 보통 70~80%입니다. 지금 식대는 ' +
      venue.paidGuests + '명분 ' + wonKo(venue.mealTotal) + '입니다.';

    el.sdmHelp.textContent = state.sdmMode === 'detail'
      ? '스튜디오·드레스·메이크업을 더해 ' + wonKo(C.sdmCost(inputs()).sdmTotal) + '입니다.'
      : '2026년 9월 참가격 패키지 중간값 300만원입니다. 추가옵션을 넣은 실지출은 520만원 선이라는 조사도 있습니다.';

    var deposit = state.deposit;
    el.houseBadge.textContent = deposit > 0
      ? '보증금 ' + manRounded(deposit)
      : '아직 없음';
    el.depositHelp.textContent = deposit > 0
      ? '보증금 ' + wonKo(deposit) + ' 중 대출을 뺀 ' +
        wonKo(Math.max(0, deposit - Math.min(state.loan, deposit))) + '이 내 돈으로 들어갑니다.'
      : '보증금은 돌려받는 돈이라 실질 부담금에는 대출을 뺀 자기자금만 들어갑니다. 빼고 보려면 0으로 두세요.';

    el.loanHelp.textContent = state.loan > deposit && deposit > 0
      ? '대출이 보증금보다 커서 보증금까지만 반영했습니다. 첫해 이자는 ' + wonKo(C.housingCost(inputs()).yearInterest) + '입니다.'
      : '보증금보다 큰 대출은 보증금까지만 반영합니다. 첫해 이자는 ' +
        wonKo(C.housingCost(inputs()).yearInterest) + ', 월평균 ' +
        wonKo(C.housingCost(inputs()).monthInterest) + '입니다.';

    var reserve = C.evaluate(inputs());
    el.miscBadge.textContent = state.reservePct > 0 && reserve.reserveBase > 0
      ? '예비비 ' + numNice(state.reservePct, 0) + '%'
      : '예비비 없음';
    el.etcCostHelp.textContent = state.etcCost > 0
      ? '기타 ' + wonKo(state.etcCost) + '을 예비비 대상에 더합니다.'
      : '청첩장·답례품·사회자·축가·한복·폐백처럼 따로 새는 돈을 모아 넣으세요.';

    var support = state.groomSupport + state.brideSupport;
    var tax = reserve.tax;
    el.supportBadge.textContent = support > 0
      ? '지원 ' + manRounded(support) + ' · 세금 ' + (tax.tax > 0 ? manRounded(tax.tax) : '0원')
      : '지원 없음';
    el.giftBadge.textContent = reserve.giftMoney.total > 0 ? manRounded(reserve.giftMoney.total) : '미입력';
    el.splitBadge.textContent = numNice(reserve.groomPct, 0) + ' : ' + numNice(reserve.bridePct, 0);
    el.groomShareHelp.textContent = reserve.netBurden !== 0
      ? '축의금을 뺀 ' + wonKo(reserve.netBurden) + ' 중 신랑 ' +
        wonKo(reserve.split.groom) + ', 신부 ' + wonKo(reserve.split.bride) + '입니다.'
      : '금액을 넣으면 신랑·신부 분담금이 계산됩니다.';
  }

  /* 금액 입력: 입력 중에는 숫자만, 포커스를 벗어나면 콤마를 붙입니다 */
  function bindMoneyField(input, getValue) {
    if (!input) return;
    input.addEventListener('focus', function () {
      var v = getValue();
      input.value = v > 0 ? digitsOf(v) : '';
      try { input.select(); } catch (e) { /* 선택 불가 시 무시 */ }
    });
    input.addEventListener('blur', function () {
      input.value = getValue() > 0 ? moneyText(getValue()) : '';
    });
  }

  /* ── 결과 렌더 ─────────────────────────────────────────── */
  function renderResult() {
    var r = C.evaluate(inputs());
    var parts = amountParts(r.netBurden);

    el.totalMain.textContent = parts.main;
    el.totalUnit.textContent = parts.unit;
    el.resultLabel.textContent = '축의금 차감 후 실질 본인 부담금';
    el.resultSub.textContent = r.venue.total > 0
      ? [
        '하객 ' + r.venue.guests + '명',
        '1인 식대 ' + wonKo(r.venue.mealPerGuest),
        '축의금 ' + wonKo(r.giftMoney.total)
      ].join(' · ')
      : (r.housing.deposit > 0
        ? '신혼집 보증금 ' + wonKo(r.housing.deposit) + '이 따로 있습니다. 견적 항목을 넣으면 함께 계산합니다.'
        : '하객 수와 식대를 넣으면 바로 계산됩니다');

    el.rangeBadge.textContent = '총 ' + manPlain(r.grandTotal);
    el.rangeBadge.title = '총 결혼 비용(예식·준비 + 신혼집 보증금) ' + wonKo(r.grandTotal);

    el.statVenue.textContent = r.venue.total > 0 ? manRounded(r.venue.total) : '—';
    el.statSdm.textContent = r.sdm.total > 0 ? manRounded(r.sdm.total) : '—';
    el.statGifts.textContent = r.gifts.total > 0 ? manRounded(r.gifts.total) : '—';
    el.statHome.textContent = r.home.total > 0 ? manRounded(r.home.total) : '—';

    /* 접이식 항목 머리의 금액 배지 — 넣지 않은 항목은 '미입력'으로 */
    el.venueBadge.textContent = r.venue.total > 0 ? manRounded(r.venue.total) : '미입력';
    el.sdmBadge.textContent = r.sdm.total > 0 ? manRounded(r.sdm.total) : '미입력';
    el.giftsBadge.textContent = r.gifts.total > 0 ? manRounded(r.gifts.total) : '미입력';
    el.honeymoonBadge.textContent = r.honeymoon > 0 ? manRounded(r.honeymoon) : '미입력';
    el.homeBadge.textContent = r.home.total > 0 ? manRounded(r.home.total) : '미입력';

    el.costSplit.textContent = '예식·준비 ' + wonKo(r.prepTotal) +
      (r.housing.ownFunds > 0 ? ' + 신혼집 자기자금 ' + wonKo(r.housing.ownFunds) : '') +
      ' − 축의금 ' + wonKo(r.giftMoney.total) + ' = ' + wonKo(r.netBurden);

    renderAfter(r);
    renderBenefit(r);
    renderGiftNote(r);
    renderSplit(r);
    renderCalcRows(r);
    renderInsight(r);
    renderCostTable(r);
    renderTaxTable(r);
    renderSticky(r);

    el.calcNote.textContent = r.reserveBase <= 0
      ? '금액을 넣으면 예비비 ' + numNice(r.reservePct, 0) + '%까지 함께 계산합니다. 신혼집 보증금은 예비비 대상이 아닙니다.'
      : (r.reserve > 0
        ? '예비비 ' + numNice(r.reservePct, 0) + '%는 예식·준비 비용(' + wonKo(r.reserveBase) + ')에 붙였습니다. 신혼집 보증금은 예비비 대상이 아닙니다.'
        : '예비비를 0%로 두었습니다. 현장 추가금을 대비하려면 5~10%를 권합니다.');

    el.splitNote.textContent = r.netBurden === 0
      ? '금액을 넣으면 신랑·신부 분담금이 계산됩니다.'
      : (r.supportNet > 0 && r.netAfterSupport < 0
        ? '양가 지원까지 반영하면 결혼 비용보다 들어오는 돈이 많습니다. 그래도 분담 비율은 그대로 보여 줍니다.'
        : '축의금을 뺀 부담금을 ' + numNice(r.groomPct, 0) + '% : ' + numNice(r.bridePct, 0) + '으로 나눈 금액입니다.');
  }

  function renderAfter(r) {
    var support = r.tax.support;
    var net = r.tax.netSupport;
    el.afterBox.classList.remove('is-zero');

    if (support <= 0) {
      el.afterBox.classList.add('is-zero');
      el.afterLabel.textContent = '양가 부모님 지원을 넣으면';
      el.afterAmount.textContent = '본인 부담 ' + wonKo(r.netBurden);
      el.afterNote.textContent = '부모님이 주시는 금액을 넣으면 지원 후 부담과 혼인 증여공제 절세액이 함께 계산됩니다.';
      return;
    }

    el.afterLabel.textContent = '양가 부모님 지원 ' + manRounded(support) + ' 반영 후' +
      (r.tax.tax > 0 ? ' (증여세 ' + manRounded(r.tax.tax) + ' 차감)' : '');

    if (r.netAfterSupport >= 0) {
      el.afterAmount.textContent = '본인 부담 ' + wonKo(r.netAfterSupport);
      el.afterNote.innerHTML = r.tax.saved > 0
        ? '축의금까지 반영한 부담금에서 지원금 실수령 ' + wonKo(net) +
          '을 뺀 금액입니다. 혼인공제로 아낀 증여세는 <strong>' + wonKo(r.tax.saved) + '</strong>입니다.'
        : '축의금까지 반영한 부담금에서 지원금 ' + wonKo(net) +
          '을 뺀 금액입니다. 지금 금액은 기본공제 5천만원 안이라 증여세가 0원입니다.';
    } else {
      el.afterAmount.textContent = '남는 금액 ' + wonKo(Math.abs(r.netAfterSupport));
      el.afterNote.innerHTML = r.tax.saved > 0
        ? '지원금과 축의금이 결혼 준비 비용을 넘어섭니다. 남는 금액은 신혼집·예비자금으로 볼 수 있습니다. 혼인공제로 아낀 증여세는 <strong>' +
          wonKo(r.tax.saved) + '</strong>입니다.'
        : '지원금과 축의금이 결혼 준비 비용을 넘어섭니다. 남는 금액은 신혼집·예비자금으로 볼 수 있습니다. 지금 금액은 기본공제 5천만원 안이라 증여세가 0원입니다.';
    }
  }

  /* 세금 혜택(결혼세액공제 + 혼인공제 절세)까지 반영한 부담금과, 혜택 카드 상단 요약 */
  function renderBenefit(r) {
    if (!el.benefitBox) return;
    var b = C.benefitSummary
      ? C.benefitSummary(r.tax.saved)
      : { credit: 1000000, saved: r.tax.saved, total: 1000000 + r.tax.saved };
    var show = r.prepTotal > 0 || r.housing.deposit > 0 || r.tax.support > 0;

    el.benefitBox.hidden = !show;
    if (el.benefitSummaryLine) {
      el.benefitSummaryLine.classList.toggle('is-empty', !show);
      el.benefitSummaryLine.innerHTML = show
        ? '지금 입력한 조건이면 결혼세액공제 <b>최대 ' + wonKo(b.credit) + '</b>(부부 각 50만)에 혼인공제 절세 <b>' +
          wonKo(b.saved) + '</b>을 더해 <b>' + wonKo(b.total) + '</b>만큼 세금을 덜 내는 셈입니다.'
        : '결혼 비용이나 부모님 지원금을 넣으면, 받을 수 있는 세금 혜택까지 합쳐 얼마가 줄어드는지 여기에 보여 줍니다.';
    }
    if (!show) return;

    var finalPay = r.netAfterSupport - b.total;
    el.benefitLabel.textContent = '결혼세액공제·혼인공제까지 챙기면';
    el.benefitAmount.textContent = finalPay >= 0
      ? '본인 부담 ' + wonKo(finalPay)
      : '남는 금액 ' + wonKo(-finalPay);
    el.benefitNote.innerHTML = '결혼세액공제 최대 ' + wonKo(b.credit) + '(부부 각 50만)과 혼인공제로 아낀 증여세 ' +
      wonKo(b.saved) + '을 합쳐 <strong>' + wonKo(b.total) + '</strong>만큼 세금을 덜 내는 셈입니다. ' +
      '둘 다 신청해야 받을 수 있으니 아래 <b>지원·세금 혜택</b>에서 조건과 기한을 확인하세요.';
  }

  /* 부모님 지인 축의금을 넣었을 때의 귀속·증여 안내 */
  function renderGiftNote(r) {
    if (!el.giftSplitNote) return;
    if (!(state.giftExtra > 0)) {
      el.giftSplitNote.hidden = true;
      el.giftSplitNote.innerHTML = '';
      return;
    }
    var free = Math.max(0, r.tax.groom.freeLimit - r.tax.groom.amount) +
      Math.max(0, r.tax.bride.freeLimit - r.tax.bride.amount);
    el.giftSplitNote.hidden = false;
    el.giftSplitNote.innerHTML = '부모님 지인 축의금 ' + wonKo(state.giftExtra) +
      '은 원칙적으로 부모님 몫입니다. 이 돈을 받아 신혼집·혼수에 보태면 증여로 볼 수 있어 혼인공제·기본공제 한도에 합산됩니다. ' +
      '지금 남은 비과세 한도는 ' + wonKo(free) + '입니다.';
  }

  function renderSplit(r) {
    el.splitGroom.textContent = wonKo(r.split.groom);
    el.splitBride.textContent = wonKo(r.split.bride);
    el.splitBarFill.style.width = clamp(r.groomPct, 0, 100) + '%';
  }

  function renderCalcRows(r) {
    var rows = [];
    /* 넣은 항목만 보이게: 0원인 줄은 계산 과정에서 숨깁니다. */
    if (r.venue.mealTotal > 0) rows.push(['식대 (' + r.venue.paidGuests + '명 × ' + won(r.venue.mealPerGuest) + '원)', manRounded(r.venue.mealTotal)]);
    if (r.venue.hallFee > 0) rows.push(['대관료', manRounded(r.venue.hallFee)]);
    if (r.venue.decor > 0) rows.push(['꽃장식·기본장식', manRounded(r.venue.decor)]);
    if (r.sdm.sdmTotal > 0) rows.push(['스드메' + (r.sdm.mode === 'detail' ? ' (개별 계약)' : ' (패키지)'), manRounded(r.sdm.sdmTotal)]);
    if (r.sdm.snap > 0) rows.push(['본식 스냅·촬영', manRounded(r.sdm.snap)]);
    if (r.gifts.jewelry > 0) rows.push(['예물', manRounded(r.gifts.jewelry)]);
    if (r.gifts.yedan > 0) rows.push(['예단', manRounded(r.gifts.yedan)]);
    if (r.gifts.yibaji > 0) rows.push(['이바지', manRounded(r.gifts.yibaji)]);
    if (r.honeymoon > 0) rows.push(['신혼여행', manRounded(r.honeymoon)]);
    if (r.home.total > 0) rows.push(['혼수 (가전·가구·생활)', manRounded(r.home.total)]);
    if (r.etcCost > 0) rows.push(['기타 비용', manRounded(r.etcCost)]);
    if (r.reserve > 0) rows.push(['예비비 (' + numNice(r.reservePct, 0) + '%)', manRounded(r.reserve)]);

    if (!rows.length && !(r.housing.deposit > 0)) {
      el.calcRows.innerHTML = '<div class="cap-row is-empty"><span>아직 넣은 항목이 없습니다. 위에서 견적을 넣어 보세요.</span><b>0원</b></div>';
      return;
    }

    var html = rows.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('');
    html += '<div class="cap-row is-plus"><span>예식·준비 총액</span><b>' + won(r.prepTotal) + '원</b></div>';
    if (r.housing.deposit > 0) {
      html += '<div class="cap-row"><span>신혼집 보증금</span><b>' + manRounded(r.housing.deposit) + '</b></div>';
      html += '<div class="cap-row"><span>총 결혼 비용 (보증금 포함)</span><b>' + won(r.grandTotal) + '원</b></div>';
      if (r.housing.usedLoan > 0) {
        html += '<div class="cap-row"><span>대출 차감</span><b>−' + manRounded(r.housing.usedLoan) + '</b></div>';
      }
      html += '<div class="cap-row"><span>내 돈이 나가는 금액</span><b>' + won(r.cashNeed) + '원</b></div>';
    }
    html += '<div class="cap-row"><span>예상 축의금 (' + r.giftMoney.guests + '명 × ' + won(r.giftMoney.perGuest) + '원)' +
      (r.giftMoney.extra > 0 ? ' + 추가' : '') + '</span><b>−' + manRounded(r.giftMoney.total) + '</b></div>';
    html += '<div class="cap-row is-plus"><span>실질 본인 부담금</span><b>' + won(r.netBurden) + '원</b></div>';
    el.calcRows.innerHTML = html;
  }

  function renderInsight(r) {
    el.insight.classList.remove('is-warn', 'is-ok');
    var bits = [];

    if (r.prepTotal <= 0) {
      el.insight.textContent = '하객 수와 식대를 넣으면 예상 비용이 바로 계산됩니다. 아직 넣지 않은 항목은 합계에서 빠집니다.';
      return;
    }

    var venueShare = r.prepTotal > 0 ? Math.round(r.venue.total / r.prepTotal * 100) : 0;
    bits.push('예식·준비 ' + wonKo(r.prepTotal) + ' 중 예식장이 ' + venueShare + '%(' + wonKo(r.venue.total) + ')입니다.');

    if (r.venue.guaranteeExtra > 0) {
      el.insight.classList.add('is-warn');
      bits.push('보증인원 ' + r.venue.guaranteed + '명보다 하객이 ' + r.venue.guaranteeExtra +
        '명 적어 빈자리 식대 ' + wonKo(r.venue.guaranteeExtra * r.venue.mealPerGuest) + '이 나갑니다.');
    }

    var cut = 20;
    var mealSaved = r.venue.guaranteeOn && r.venue.paidGuests > r.venue.guaranteed ? 0 : cut * r.venue.mealPerGuest;
    var giftLost = cut * r.giftMoney.perGuest;
    if (r.venue.guaranteed > 0 && r.venue.mealPerGuest > 0) {
      bits.push('하객을 ' + cut + '명 줄이면 식대 ' + wonKo(mealSaved) + '이 줄고 축의금은 ' +
        wonKo(giftLost) + '이 줄어, 실질 부담은 ' + wonKo(Math.max(0, giftLost - mealSaved)) + ' 늘어납니다.');
    }

    if (r.tax.overLimit) {
      el.insight.classList.add('is-warn');
      bits.push('부모님 지원이 1인 비과세 한도(기본 5천만+혼인 1억)를 넘었습니다. 넘은 금액은 증여세 신고 대상입니다.');
    } else if (r.tax.support > 0) {
      el.insight.classList.add('is-ok');
      bits.push('혼인공제 덕분에 증여세를 ' + wonKo(r.tax.saved) + ' 아꼈고, 앞으로 ' +
        wonKo(Math.max(0, r.tax.groom.freeLimit + r.tax.bride.freeLimit - r.tax.support)) + '까지 더 받아도 세금이 0원입니다.');
    } else {
      bits.push('부모님 지원금을 넣으면 혼인공제 1억으로 증여세가 얼마나 줄어드는지 바로 볼 수 있습니다.');
    }

    el.insight.innerHTML = bits.join(' ');
  }

  function shareOf(part, total) {
    return total > 0 ? pct1(part / total * 100) : '—';
  }

  function renderCostTable(r) {
    var rows = [];
    /* 0원 항목은 표에서도 숨깁니다. */
    if (r.venue.total > 0) rows.push(['예식장 (대관·식대·장식)', r.venue.total]);
    if (r.sdm.total > 0) rows.push(['스드메', r.sdm.sdmTotal]);
    if (r.sdm.snap > 0) rows.push(['본식 스냅·촬영', r.sdm.snap]);
    if (r.gifts.jewelry > 0) rows.push(['예물', r.gifts.jewelry]);
    if (r.gifts.yedan > 0) rows.push(['예단', r.gifts.yedan]);
    if (r.gifts.yibaji > 0) rows.push(['이바지', r.gifts.yibaji]);
    if (r.honeymoon > 0) rows.push(['신혼여행', r.honeymoon]);
    if (r.home.total > 0) rows.push(['혼수 (가전·가구·생활)', r.home.total]);
    if (r.etcCost > 0) rows.push(['기타 비용', r.etcCost]);
    if (r.reserve > 0) rows.push(['예비비 (' + numNice(r.reservePct, 0) + '%)', r.reserve]);

    var html = rows.map(function (row) {
      return '<tr><th scope="row">' + row[0] + '</th><td>' + manRounded(row[1]) + '</td><td>' +
        shareOf(row[1], r.prepTotal) + '</td></tr>';
    }).join('');
    html += '<tr class="is-base"><th scope="row">예식·준비 총액</th><td>' + won(r.prepTotal) + '원</td><td>' +
      (r.prepTotal > 0 ? '100%' : '—') + '</td></tr>';
    if (r.housing.deposit > 0) {
      html += '<tr><th scope="row">신혼집 보증금</th><td>' + manRounded(r.housing.deposit) + '</td><td>—</td></tr>';
    }
    el.costTable.tBodies[0].innerHTML = html;
  }

  function taxCell(v, options) {
    var o = options || {};
    if (o.rate) return v > 0 ? pct1(v) : '0%';
    if (o.dash && v <= 0) return '—';
    return manRounded(v);
  }

  function renderTaxTable(r) {
    var g = r.tax.groom;
    var b = r.tax.bride;
    var rows = [
      ['지원금', taxCell(g.amount, { dash: true }), taxCell(b.amount, { dash: true })],
      ['기본공제 잔여 (5천만)', taxCell(g.basicRemaining, { dash: true }), taxCell(b.basicRemaining, { dash: true })],
      ['혼인공제 적용', taxCell(g.marriageDeduction, { dash: true }), taxCell(b.marriageDeduction, { dash: true })],
      ['과세표준', taxCell(g.taxable, { dash: true }), taxCell(b.taxable, { dash: true })],
      ['세율', taxCell(g.rate, { rate: true }), taxCell(b.rate, { rate: true })],
      ['산출세액', taxCell(g.taxBeforeCredit, { dash: true }), taxCell(b.taxBeforeCredit, { dash: true })],
      ['신고세액공제 3%', g.filingCredit > 0 ? '−' + manRounded(g.filingCredit) : '—',
        b.filingCredit > 0 ? '−' + manRounded(b.filingCredit) : '—'],
      ['납부할 증여세', manRounded(g.tax), manRounded(b.tax)],
      ['혼인공제 없을 때', taxCell(g.taxNoMarriage, { dash: true }), taxCell(b.taxNoMarriage, { dash: true })],
      ['절세액', g.saved > 0 ? '+' + manRounded(g.saved) : '—', b.saved > 0 ? '+' + manRounded(b.saved) : '—'],
      ['앞으로 더 받아도 0원', manRounded(Math.max(0, g.freeLimit - g.amount)), manRounded(Math.max(0, b.freeLimit - b.amount))]
    ];

    el.taxTable.tBodies[0].innerHTML = rows.map(function (row, i) {
      var cls = (i === 7 || i === 9) ? ' class="is-base"' : '';
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td>' + row[1] + '</td><td>' + row[2] + '</td></tr>';
    }).join('');

    if (r.tax.overLimit) {
      el.taxNote.textContent = '비과세 한도를 넘은 금액이 있습니다. 넘은 부분은 증여일이 속한 달의 말일부터 3개월 안에 증여세를 신고해야 하고, 기한 내 신고하면 산출세액의 3%를 공제받습니다.';
    } else if (r.tax.support > 0) {
      el.taxNote.textContent = '혼인공제는 혼인신고일 전후 2년 이내 직계존속 증여에 1억원, 기본공제 5천만원과 별도로 적용됩니다. 부부가 각자 자기 부모에게 받으면 합계 3억원까지 증여세가 0원입니다.';
    } else {
      el.taxNote.textContent = '지원금을 넣으면 혼인공제 1억과 기본공제 5천만원을 반영해 증여세와 절세액을 계산합니다. 혼인신고일 전후 2년 이내 직계존속 증여가 대상입니다.';
    }
  }

  function renderSticky(r) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyTotal.textContent = r.netBurden > 0 ? manRounded(r.netBurden) : '—';
    el.stickyBurden.textContent = manRounded(r.grandTotal);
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

  function checkProgress() {
    var all = C.checklistItems();
    var done = all.filter(function (item) { return checkState.done[item.id] === true; }).length;
    el.checkCount.textContent = done + ' / ' + all.length + ' 완료';
    el.checkBarFill.style.width = all.length ? Math.round(done / all.length * 100) + '%' : '0%';
    return { done: done, total: all.length };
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
    checkProgress();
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
    var lines = [
      '💍 결혼 총비용 계산',
      '· 하객 ' + r.venue.guests + '명 · 1인 식대 ' + wonKo(r.venue.mealPerGuest) +
        ' · 식대 ' + wonKo(r.venue.mealTotal),
      '· 예식장 ' + wonKo(r.venue.total) + ' · 스드메·스냅 ' + wonKo(r.sdm.total) +
        ' · 예물·예단 ' + wonKo(r.gifts.total),
      '· 신혼여행 ' + wonKo(r.honeymoon) + ' · 혼수 ' + wonKo(r.home.total)
    ];
    if (r.reserve > 0) lines.push('· 예비비 ' + wonKo(r.reserve) + ' (' + numNice(r.reservePct, 0) + '%)');
    lines.push('· 예식·준비 총액 ' + wonKo(r.prepTotal));
    if (r.housing.deposit > 0) {
      lines.push('· 신혼집 보증금 ' + wonKo(r.housing.deposit) + ' (대출 ' + wonKo(r.housing.usedLoan) +
        ' 제외 자기자금 ' + wonKo(r.housing.ownFunds) + ')');
    }
    lines.push('· 예상 축의금 ' + wonKo(r.giftMoney.total) + ' 차감 → 실질 본인 부담 ' + wonKo(r.netBurden));
    lines.push('· 신랑 ' + wonKo(r.split.groom) + ' · 신부 ' + wonKo(r.split.bride) + ' (' +
      numNice(r.groomPct, 0) + ':' + numNice(r.bridePct, 0) + ')');
    if (r.tax.support > 0) {
      lines.push('· 양가 지원 ' + wonKo(r.tax.support) + ' → 혼인공제로 증여세 ' +
        wonKo(r.tax.saved) + ' 절약, 납부세액 ' + wonKo(r.tax.tax));
    }
    var url = shareUrl();
    if (url) lines.push('', '결혼 총비용 계산기 → ' + url);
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
  function bindMoney(id, key) {
    var input = el[id];
    if (!input) return;
    input.addEventListener('input', function () {
      state[key] = clamp(moneyValue(input.value), 0, C.LIMITS.amount.max);
      if (key === 'mealPerGuest') state.mealPerGuest = clamp(state.mealPerGuest, C.LIMITS.meal.min, C.LIMITS.meal.max);
      if (key === 'giftPerGuest') state.giftPerGuest = clamp(state.giftPerGuest, C.LIMITS.gift.min, C.LIMITS.gift.max);
      if (key === 'hallFee' || key === 'decor' || key === 'mealPerGuest') venueAuto = false;
      if (key === 'groomSupport' || key === 'brideSupport') state[key] = clamp(state[key], 0, C.LIMITS.support.max);
      refresh();
    });
    bindMoneyField(input, function () { return state[key]; });
  }

  function bindChip(selector, attr, apply) {
    $$(selector).forEach(function (b) {
      b.addEventListener('click', function () {
        apply(parseFloat(b.getAttribute(attr)), b);
        refresh();
      });
    });
  }

  function bindEvents() {
    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-value]');
        if (!btn) return;
        var name = seg.getAttribute('data-segment');
        var value = btn.getAttribute('data-value');
        if (name === 'venueId') {
          var preset = C.venueOf(value);
          if (preset && preset.id === value) {
            state.hallFee = preset.hall;
            state.mealPerGuest = preset.meal;
            state.decor = preset.decor;
            venueAuto = true;
          }
        } else if (name === 'sdmMode') {
          state.sdmMode = value;
          if (value === 'detail' && state.studio + state.dress + state.makeup === 0) {
            state.studio = 1400000;
            state.dress = 1600000;
            state.makeup = 820000;
          }
          if (value === 'package' && state.sdmPackage === 0) state.sdmPackage = 3000000;
        }
        refresh();
      });
    });

    el.guests.addEventListener('input', function () {
      var v = moneyValue(el.guests.value);
      state.guests = clamp(v, C.LIMITS.guests.min, C.LIMITS.guests.max);
      refresh();
    });
    bindMoneyField(el.guests, function () { return state.guests; });
    bindChip('.chips [data-guests]', 'data-guests', function (v) {
      state.guests = clamp(Math.round(v), C.LIMITS.guests.min, C.LIMITS.guests.max);
    });

    bindMoney('mealPerGuest', 'mealPerGuest');
    bindChip('.chips [data-meal]', 'data-meal', function (v) {
      state.mealPerGuest = v;
      venueAuto = false;
    });
    bindChip('.chips [data-decor]', 'data-decor', function (v) {
      state.decor = v;
      venueAuto = false;
    });

    bindMoney('hallFee', 'hallFee');
    bindMoney('hallFeeTop', 'hallFee');
    bindMoney('decor', 'decor');

    el.guaranteed.addEventListener('input', function () {
      state.guaranteed = clamp(moneyValue(el.guaranteed.value), C.LIMITS.guaranteed.min, C.LIMITS.guaranteed.max);
      refresh();
    });
    bindMoneyField(el.guaranteed, function () { return state.guaranteed; });
    el.guaranteeOn.addEventListener('change', function () {
      state.guaranteeOn = el.guaranteeOn.checked;
      refresh();
    });

    bindMoney('sdmPackage', 'sdmPackage');
    bindChip('.chips [data-sdm]', 'data-sdm', function (v) { state.sdmPackage = v; });
    bindMoney('studio', 'studio');
    bindMoney('dress', 'dress');
    bindMoney('makeup', 'makeup');
    bindMoney('snap', 'snap');
    bindChip('.chips [data-snap]', 'data-snap', function (v) { state.snap = v; });

    ['jewelry', 'yedan', 'yibaji', 'honeymoon', 'appliance', 'furniture', 'living',
      'deposit', 'loan', 'etcCost', 'giftPerGuest', 'giftExtra',
      'groomSupport', 'brideSupport', 'groomPrior', 'bridePrior'].forEach(function (key) {
      bindMoney(key, key);
    });
    bindChip('.chips [data-yedan]', 'data-yedan', function (v) { state.yedan = v; });
    bindChip('.chips [data-honeymoon]', 'data-honeymoon', function (v) { state.honeymoon = v; });
    bindChip('.chips [data-deposit]', 'data-deposit', function (v) {
      state.deposit = v;
      if (state.loan > v) state.loan = v;
    });
    bindChip('.chips [data-etc]', 'data-etc', function (v) { state.etcCost = v; });
    bindChip('.chips [data-gift]', 'data-gift', function (v) { state.giftPerGuest = v; });
    bindChip('.chips [data-groom]', 'data-groom', function (v) { state.groomSupport = v; });
    bindChip('.chips [data-bride]', 'data-bride', function (v) { state.brideSupport = v; });
    bindChip('.chips [data-share]', 'data-share', function (v) { state.groomShare = v; });

    el.reserve.addEventListener('input', function () {
      state.reservePct = clamp(parseFloat(el.reserve.value) || 0, C.LIMITS.reservePct.min, C.LIMITS.reservePct.max);
      refresh();
    });
    bindChip('.chips [data-reserve]', 'data-reserve', function (v) { state.reservePct = v; });

    el.rate.addEventListener('input', function () {
      state.rate = clamp(parseFloat(el.rate.value) || 0, 0, 30);
      refresh();
    });

    el.groomShare.addEventListener('input', function () {
      state.groomShare = clamp(parseFloat(el.groomShare.value) || 0, C.LIMITS.share.min, C.LIMITS.share.max);
      refresh();
    });

    el.shareBtn.addEventListener('click', doShare);

    /* 2026년 평균 예시를 한 번에 채우기 (원할 때만) */
    if (el.fillAverage) {
      el.fillAverage.addEventListener('click', function () {
        var A = C.AVERAGE_FILL || AVERAGE;
        Object.keys(A).forEach(function (k) { state[k] = A[k]; });
        state.sdmMode = 'package';
        state.guaranteeOn = true;
        venueAuto = true;
        refresh();
        toast('2026년 평균 예시를 채썼어요. 우리 견적에 맞게 고쳐 보세요.');
      });
    }

    /* 모든 입력을 0원으로 되돌리기 */
    if (el.resetAll) {
      el.resetAll.addEventListener('click', function () {
        Object.keys(state).forEach(function (k) { state[k] = 0; });
        state.sdmMode = 'package';
        state.guaranteeOn = true;
        state.rate = 3.5;
        state.reservePct = 5;
        state.groomShare = 50;
        venueAuto = false;
        refresh();
        toast('모든 입력을 0원으로 되돌렸어요.');
      });
    }

    el.checklist.addEventListener('change', function (e) {
      var box = e.target.closest('input[data-check]');
      if (!box) return;
      var id = box.getAttribute('data-check');
      if (box.checked) checkState.done[id] = true;
      else delete checkState.done[id];
      box.closest('.check-item').classList.toggle('is-done', box.checked);
      checkProgress();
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
