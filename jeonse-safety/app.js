/*!
 * app.js — 전세보증보험·전세가율 계산기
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

  var H = window.JeonseCalc;
  var CFG = window.APP_CONFIG || {};
  if (!H) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'jsf.state.v1';
  var THEME_KEY = 'jsf.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function pctTxt(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return v.toFixed(digits === undefined ? 1 : digits) + '%';
  }
  function rateTxt(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return (v * 100).toFixed(3) + '%';
  }

  /** 3억 5,000만 · 2,400만 · 36만 8,000 (단위 없이) */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    function tail(rest) { return rest > 0 ? ' ' + nf.format(rest) : ''; }
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.floor((n % 100000000) / 10000);
      var wonRest = n % 10000;
      if (man === 0 && wonRest === 0) return sign + eok + '억';
      return sign + eok + '억' + (man > 0 ? ' ' + nf.format(man) + '만' : '') + tail(wonRest);
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      return sign + nf.format(m) + '만' + tail(n % 10000);
    }
    return sign + nf.format(n);
  }
  function wonWon(v) { return wonShort(v) + '원'; }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'check',
    house: {
      type: 'villa',
      priceMode: 'official',
      official: 200000000,
      market: 280000000,
      senior: 40000000,
      otherDeposit: 0,
      deposit: 200000000,
      region: 'capital'
    },
    extra: {
      years: 2,
      discount: 'none',
      econtract: false,
      hfLoan: false
    }
  };

  var TYPE_IDS = ['apt', 'villa', 'officetel', 'house'];
  var MODE_IDS = ['official', 'market'];
  var REGION_IDS = ['capital', 'local'];
  var DISCOUNT_IDS = ['none', 'income', 'family'];

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    var h = raw.house;
    if (h && typeof h === 'object') {
      if (TYPE_IDS.indexOf(h.type) >= 0) state.house.type = h.type;
      if (MODE_IDS.indexOf(h.priceMode) >= 0) state.house.priceMode = h.priceMode;
      if (REGION_IDS.indexOf(h.region) >= 0) state.house.region = h.region;
      ['official', 'market', 'senior', 'otherDeposit', 'deposit'].forEach(function (k) {
        var v = parseFloat(h[k]);
        if (isFinite(v) && v >= 0) state.house[k] = v;
      });
    }
    var e = raw.extra;
    if (e && typeof e === 'object') {
      var y = parseInt(e.years, 10);
      if ([1, 2, 3].indexOf(y) >= 0) state.extra.years = y;
      if (DISCOUNT_IDS.indexOf(e.discount) >= 0) state.extra.discount = e.discount;
      if (typeof e.econtract === 'boolean') state.extra.econtract = e.econtract;
      if (typeof e.hfLoan === 'boolean') state.extra.hfLoan = e.hfLoan;
    }
    if (['check', 'rate', 'fee'].indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 엘리먼트 ────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabCheck = $('#tabCheck');
    el.tabRate = $('#tabRate');
    el.tabFee = $('#tabFee');
    el.panelCheck = $('#panelCheck');
    el.panelRate = $('#panelRate');
    el.panelFee = $('#panelFee');

    el.typeHelp = $('#typeHelp');
    el.priceInput = $('#priceInput');
    el.priceLabel = $('#priceLabel');
    el.priceBadge = $('#priceBadge');
    el.priceHelp = $('#priceHelp');
    el.seniorInput = $('#seniorInput');
    el.seniorBadge = $('#seniorBadge');
    el.seniorHelp = $('#seniorHelp');
    el.otherDepositField = $('#otherDepositField');
    el.otherDeposit = $('#otherDeposit');
    el.depositInput = $('#depositInput');
    el.depositBadge = $('#depositBadge');
    el.depositHelp = $('#depositHelp');

    el.maxSafe = $('#maxSafe');
    el.checkSub = $('#checkSub');
    el.checkBadge = $('#checkBadge');
    el.checkList = $('#checkList');
    el.priceUsed = $('#priceUsed');
    el.houseValue = $('#houseValue');
    el.officialLimit = $('#officialLimit');
    el.feeAnnual1 = $('#feeAnnual1');
    el.checkRows = $('#checkRows');
    el.checkInsight = $('#checkInsight');
    el.shareCheck = $('#shareCheck');

    el.rtPrice = $('#rtPrice');
    el.rtPriceLabel = $('#rtPriceLabel');
    el.rtPriceHelp = $('#rtPriceHelp');
    el.rtSenior = $('#rtSenior');
    el.rtOtherField = $('#rtOtherField');
    el.rtOther = $('#rtOther');
    el.rtDeposit = $('#rtDeposit');
    el.rtDepositBadge = $('#rtDepositBadge');
    el.rateValue = $('#rateValue');
    el.rateSub = $('#rateSub');
    el.rateBadge = $('#rateBadge');
    el.rateNeedle = $('#rateNeedle');
    el.totalRatio = $('#totalRatio');
    el.rateMargin = $('#rateMargin');
    el.rateTotal = $('#rateTotal');
    el.ratePrice = $('#ratePrice');
    el.rateInsight = $('#rateInsight');
    el.scenarioTable = $('#scenarioTable');
    el.shareRate = $('#shareRate');

    el.feePrice = $('#feePrice');
    el.feePriceLabel = $('#feePriceLabel');
    el.feeSenior = $('#feeSenior');
    el.feeDeposit = $('#feeDeposit');
    el.feeYears = $('#feeYears');
    el.feeDiscount = $('#feeDiscount');
    el.feeEcontract = $('#feeEcontract');
    el.feeHfLoan = $('#feeHfLoan');
    el.feeResultLabel = $('#feeResultLabel');
    el.feeBest = $('#feeBest');
    el.feeSub = $('#feeSub');
    el.feeBadge = $('#feeBadge');
    el.feeRows = $('#feeRows');
    el.feeDetailRows = $('#feeDetailRows');
    el.feeInsight = $('#feeInsight');
    el.shareFee = $('#shareFee');

    el.miniSummary = $('#miniSummary');
    el.miniSafe = $('#miniSafe');
    el.miniBadge = $('#miniBadge');
    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.toast = $('#toast');
    el.appVersion = $('#appVersion');
    el.dataDate = $('#dataDate');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
  }

  /* ── 탭 ───────────────────────────────────────────────── */
  var TABS = ['check', 'rate', 'fee'];
  function setTab(tab, focus) {
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'check';
    var map = {
      check: [el.tabCheck, el.panelCheck],
      rate: [el.tabRate, el.panelRate],
      fee: [el.tabFee, el.panelFee]
    };
    TABS.forEach(function (key) {
      var pair = map[key];
      var on = key === state.tab;
      pair[0].classList.toggle('is-active', on);
      pair[0].setAttribute('aria-selected', String(on));
      pair[0].tabIndex = on ? 0 : -1;
      pair[1].hidden = !on;
      pair[1].classList.toggle('is-active', on);
    });
    if (focus) map[state.tab][0].focus();
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + state.tab);
    } catch (e) { /* file:// 등 */ }
    syncAllForms();
    refresh();
  }

  function initTabs() {
    el.tabCheck.addEventListener('click', function () { setTab('check'); });
    el.tabRate.addEventListener('click', function () { setTab('rate'); });
    el.tabFee.addEventListener('click', function () { setTab('fee'); });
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
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'check');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small) {
    return '<div class="bd-row">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(segment, active) {
    $$('.segmented[data-segment="' + segment + '"] button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-value') === active);
    });
  }

  function priceLabelFor(type, mode) {
    var t = H.typeInfo(type);
    if (mode === 'official') return t.officialLabel;
    return '매매시세 (KB시세·실거래가)';
  }

  function typeHelpFor(type, mode) {
    var t = H.typeInfo(type);
    if (mode === 'official') {
      if (t.id === 'apt') return '아파트도 공시가격 × 140%로 계산할 수 있지만, HUG는 KB시세를 먼저 봅니다. 시세가 있으면 ‘매매시세로’를 고르세요.';
      if (t.id === 'officetel') return '주거용 오피스텔은 계약서나 중개대상물 확인·설명서에 ‘주거용’ 표기가 있어야 합니다. HUG는 KB시세 하한가를 먼저 보고, 없으면 기준시가 140%를 씁니다.';
      if (t.id === 'house') return '단독·다가구는 개별주택 공시가격의 140%를 주택가격으로 봅니다. 다른 세입자 보증금도 선순위로 합산됩니다.';
      return '빌라·다세대는 공동주택 공시가격의 140%를 주택가격으로 봅니다. 140% × 90% = 126%, 이른바 ‘공시가 126%’ 한도입니다.';
    }
    if (t.id === 'apt') return '아파트는 KB시세나 한국부동산원 시세를 먼저 씁니다. 시세의 90%에서 근저당을 뺀 금액이 보증한도입니다.';
    if (t.id === 'house') return '시세를 넣으면 시세의 90%가 기준입니다. 다른 세입자 보증금도 함께 더해 심사합니다.';
    return '시세를 넣으면 시세의 90%가 기준입니다. HUG가 인정하는 시세와 다를 수 있어 계약 전 확인이 필요합니다.';
  }

  function otherVisible() {
    return H.typeInfo(state.house.type).multi;
  }

  function syncCheckForm() {
    var h = state.house;
    syncSegments('type', h.type);
    syncSegments('pricemode', h.priceMode);
    syncSegments('region', h.region);
    var priceValue = h.priceMode === 'official' ? h.official : h.market;
    if (document.activeElement !== el.priceInput) el.priceInput.value = String(Math.round(priceValue));
    el.priceLabel.textContent = priceLabelFor(h.type, h.priceMode);
    el.typeHelp.textContent = typeHelpFor(h.type, h.priceMode);
    if (document.activeElement !== el.seniorInput) el.seniorInput.value = String(Math.round(h.senior));
    if (document.activeElement !== el.depositInput) el.depositInput.value = String(Math.round(h.deposit));
    if (document.activeElement !== el.otherDeposit) el.otherDeposit.value = String(Math.round(h.otherDeposit));
    el.otherDepositField.hidden = !otherVisible();
    syncChips();
  }

  function syncRateForm() {
    var h = state.house;
    syncSegments('rtpricemode', h.priceMode);
    var priceValue = h.priceMode === 'official' ? h.official : h.market;
    if (document.activeElement !== el.rtPrice) el.rtPrice.value = String(Math.round(priceValue));
    el.rtPriceLabel.textContent = priceLabelFor(h.type, h.priceMode);
    el.rtPriceHelp.textContent = h.priceMode === 'official'
      ? '공시가격 기준이면 시세를 공시가격 × 140%로 환산해 전세가율을 계산합니다.'
      : '매매시세 기준으로 전세가율을 계산합니다. KB시세나 최근 실거래가를 넣으세요.';
    if (document.activeElement !== el.rtSenior) el.rtSenior.value = String(Math.round(h.senior));
    if (document.activeElement !== el.rtDeposit) el.rtDeposit.value = String(Math.round(h.deposit));
    if (document.activeElement !== el.rtOther) el.rtOther.value = String(Math.round(h.otherDeposit));
    el.rtOtherField.hidden = !otherVisible();
    syncChips();
  }

  function syncFeeForm() {
    var h = state.house;
    var e = state.extra;
    syncSegments('feepricemode', h.priceMode);
    var priceValue = h.priceMode === 'official' ? h.official : h.market;
    if (document.activeElement !== el.feePrice) el.feePrice.value = String(Math.round(priceValue));
    el.feePriceLabel.textContent = priceLabelFor(h.type, h.priceMode);
    if (document.activeElement !== el.feeSenior) el.feeSenior.value = String(Math.round(h.senior));
    if (document.activeElement !== el.feeDeposit) el.feeDeposit.value = String(Math.round(h.deposit));
    el.feeYears.value = String(e.years);
    el.feeDiscount.value = e.discount;
    el.feeEcontract.checked = e.econtract;
    el.feeHfLoan.checked = e.hfLoan;
    syncChips();
  }

  function syncAllForms() {
    syncCheckForm();
    syncRateForm();
    syncFeeForm();
  }

  function syncChips() {
    var h = state.house;
    var priceValue = h.priceMode === 'official' ? h.official : h.market;
    $$('.chips [data-price]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-price')) === priceValue);
    });
    $$('.chips [data-senior]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-senior')) === h.senior);
    });
    $$('.chips [data-deposit]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-deposit')) === h.deposit);
    });
    $$('.chips [data-rtdeposit]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-rtdeposit')) === h.deposit);
    });
  }

  /* ── 탭 1: 보증금 진단 ───────────────────────────────── */
  function renderCheck() {
    var h = H.hug(state.house);
    var r = H.risk(state.house);

    el.maxSafe.textContent = wonShort(h.maxSafe);
    if (el.miniSafe) {
      el.miniSafe.textContent = wonWon(h.maxSafe);
      var joinLabel = h.eligible ? '가입 가능' : (h.deposit > 0 && h.price > 0 ? '가입 불가' : '입력 필요');
      el.miniBadge.textContent = joinLabel + ' · ' + r.gradeLabel;
      el.miniBadge.setAttribute('data-tier', h.eligible ? (r.grade === 'danger' ? '3' : (r.grade === 'warn' ? '2' : '1')) : '3');
    }
    el.priceBadge.textContent = '주택가격 ' + wonWon(h.price);
    el.seniorBadge.textContent = h.senior > 0 ? wonWon(h.senior) : '없음';
    el.depositBadge.textContent = wonWon(h.deposit);

    if (h.eligible) {
      el.checkBadge.textContent = '가입 가능';
      el.checkBadge.setAttribute('data-tier', '1');
    } else if (h.deposit > 0 && h.price > 0) {
      el.checkBadge.textContent = '가입 불가';
      el.checkBadge.setAttribute('data-tier', '3');
    } else {
      el.checkBadge.textContent = '입력 필요';
      el.checkBadge.setAttribute('data-tier', '2');
    }

    el.checkSub.textContent = (h.priceInfo.mode === 'official'
      ? '공시 ' + wonShort(h.priceInfo.official) + ' × 140% × 90%'
      : '시세 ' + wonShort(h.priceInfo.market) + ' × 90%')
      + (h.senior > 0 ? ' − 근저당 ' + wonShort(h.senior) : '');

    el.checkList.innerHTML = h.checks.map(function (c) {
      return '<div class="elig-item ' + (c.ok ? 'is-pass' : 'is-fail') + '">' +
        '<span class="elig-mark" aria-hidden="true">' + (c.ok ? '✓' : '!') + '</span>' +
        '<span class="elig-body"><span class="elig-name">' + c.name + '</span>' +
        '<span class="elig-note">' + c.note + '</span></span></div>';
    }).join('');

    el.priceUsed.textContent = wonWon(h.price);
    el.houseValue.textContent = wonWon(h.houseValue);
    el.officialLimit.textContent = h.official126 > 0 ? wonWon(h.official126) : '시세 기준';
    el.officialLimit.title = h.official126 > 0 ? '공시가격 × 140% × 90%' : '공시가격을 입력하면 126% 한도가 나옵니다';
    el.feeAnnual1.textContent = won(h.feeAnnual) + '원' + (h.feeHiked ? ' (+10%)' : '');

    var rows = [];
    rows.push(row('인정 주택가격', wonWon(h.price), h.priceInfo.mode === 'official' ? '공시가격 × 140%' : '매매시세 그대로'));
    rows.push(row('주택가액', wonWon(h.houseValue), '주택가격 × 90%'));
    rows.push(row('선순위 근저당', wonWon(h.senior), h.senior > 0 ? '채권최고액 기준' : '선순위 없음'));
    if (h.priceInfo.isMulti) rows.push(row('다른 세입자 보증금', wonWon(h.otherSenior), '단독·다가구 선순위 합산'));
    rows.push(row('보증한도', wonWon(h.limit), '주택가액 − 선순위'));
    rows.push(row('전세 보증금', wonWon(h.deposit), h.deposit <= h.limit ? '한도 안' : '한도 초과'));
    rows.push(row('선순위 포함 비율', pctTxt(h.debtRatio * 100), '부채비율 · 요율 ' + rateTxt(h.feeRate)));
    if (h.shortfall > 0) {
      rows.push('<div class="bd-row total"><span class="bd-label">부족한 금액</span>' +
        '<span class="bd-value">' + wonWon(h.shortfall) + '</span></div>');
    } else {
      rows.push('<div class="bd-row total"><span class="bd-label">남는 여유</span>' +
        '<span class="bd-value">' + wonWon(h.spare) + '</span></div>');
    }
    el.checkRows.innerHTML = rows.join('');

    var notes = [];
    if (h.price <= 0) {
      notes.push('주택 가격을 입력하면 가입 가능 여부와 최대 보증금을 계산합니다.');
    } else if (h.eligible) {
      notes.push('<strong>보증금 ' + wonWon(h.deposit) + '은 보증한도 ' + wonWon(h.limit) +
        ' 안에 들어옵니다.</strong> 여유는 ' + wonWon(h.spare) + '입니다.');
      if (r.grade !== 'safe') {
        notes.push('다만 전세가율이 ' + pctTxt(r.jeonseRate) + '로 ' + r.gradeLabel +
          ' 구간이니, 2번 탭에서 집값 하락 시나리오를 확인하세요.');
      } else {
        notes.push('전세가율도 ' + pctTxt(r.jeonseRate) + '로 안정 구간입니다.');
      }
    } else {
      notes.push('<strong>지금 조건으로는 가입이 어렵습니다.</strong> ' + h.reasons.map(function (x) {
        return x.name + ' — ' + x.note + '.';
      }).join(' '));
      if (h.shortfall > 0) {
        notes.push('보증금을 ' + wonWon(h.shortfall) + ' 낮추거나(최대 ' + wonWon(h.maxSafe) +
          '), 근저당이 적은 집으로 옮겨야 합니다.');
      }
    }
    el.checkInsight.innerHTML = notes.join(' ');
    el.checkInsight.classList.toggle('is-warn', !h.eligible || r.grade === 'danger');
    el.checkInsight.classList.toggle('is-ok', h.eligible && r.grade === 'safe');
  }

  /* ── 탭 2: 전세가율 ─────────────────────────────────── */
  function renderRate() {
    var r = H.risk(state.house);
    var rate = isFinite(r.jeonseRate) ? r.jeonseRate : 0;

    el.rateValue.textContent = pctTxt(rate).replace('%', '');
    el.rateSub.textContent = '보증금 ' + wonWon(r.deposit) + ' ÷ 매매가 ' + wonWon(r.price);
    el.rateBadge.textContent = r.gradeLabel;
    el.rateBadge.setAttribute('data-tier', r.grade === 'safe' ? '1' : (r.grade === 'warn' ? '2' : '3'));
    el.rateNeedle.style.left = clamp(rate, 0, 100) + '%';

    el.totalRatio.textContent = pctTxt(r.totalRatio);
    el.totalRatio.style.color = r.totalRatio >= 90 ? 'var(--hot)' : (r.totalRatio >= 80 ? 'var(--gold)' : '');
    el.rateMargin.textContent = wonWon(r.margin);
    el.rateMargin.style.color = r.margin <= 0 ? 'var(--hot)' : '';
    el.rateTotal.textContent = wonWon(r.totalDeposit);
    el.ratePrice.textContent = wonWon(r.price);
    el.rtDepositBadge.textContent = '전세가율 ' + pctTxt(rate);

    var notes = r.signals.slice();
    if (r.price > 0) {
      if (r.margin > 0) {
        notes.push('보증금과 선순위를 합쳐도 매매가보다 ' + wonWon(r.margin) + ' 남습니다.');
      } else {
        notes.push('<strong>보증금과 선순위를 합치면 매매가를 ' + wonWon(-r.margin) + ' 넘습니다.</strong> 사실상 담보가 없는 상태입니다.');
      }
      var worst = r.scenarios[2];
      if (worst.shortfall > 0) {
        notes.push('집값이 20% 떨어지면 ' + wonWon(worst.shortfall) + '을 돌려받지 못할 수 있습니다.');
      }
    }
    el.rateInsight.innerHTML = notes.join(' ');
    el.rateInsight.classList.toggle('is-warn', r.grade === 'danger' || r.margin <= 0);
    el.rateInsight.classList.toggle('is-ok', r.grade === 'safe' && r.margin > 0);

    el.scenarioTable.tBodies[0].innerHTML = r.scenarios.map(function (s) {
      var label = s.drop === 0 ? '그대로' : '-' + s.drop + '%';
      return '<tr><th scope="row">' + label + '</th><td>' + won(s.value) + '</td><td>' +
        won(s.recover) + '</td><td>' + (s.shortfall > 0 ? '<strong style="color:var(--hot)">' + won(s.shortfall) + '</strong>' : '0') +
        '</td></tr>';
    }).join('');
  }

  /* ── 탭 3: 보증료 비교 ───────────────────────────────── */
  function feeInput() {
    var h = state.house;
    return {
      type: h.type,
      priceMode: h.priceMode,
      official: h.official,
      market: h.market,
      senior: h.senior,
      otherDeposit: h.otherDeposit,
      deposit: h.deposit,
      region: h.region,
      years: state.extra.years,
      discount: state.extra.discount,
      econtract: state.extra.econtract,
      hfLoan: state.extra.hfLoan
    };
  }

  function renderFee() {
    var cmp = H.compareFees(feeInput());
    var years = state.extra.years;
    var maxFee = 1;
    cmp.rows.forEach(function (r) {
      if (r.eligible && r.feeTotal) maxFee = Math.max(maxFee, r.feeTotal);
    });

    el.feeResultLabel.textContent = years + '년 보증료' + (cmp.cheapest ? ' (가장 저렴)' : '');
    if (cmp.cheapest) {
      var best = cmp.rows.filter(function (r) { return r.id === cmp.cheapest; })[0];
      el.feeBest.textContent = won(best.feeTotal);
      el.feeSub.textContent = best.name + ' · 보증금 ' + wonWon(state.house.deposit) + ' · 연 ' + rateTxt(best.rate);
      el.feeBadge.textContent = best.name;
      el.feeBadge.setAttribute('data-tier', '1');
    } else {
      el.feeBest.textContent = '—';
      el.feeSub.textContent = '보증금·근저당·가격을 바꾸면 다시 계산합니다.';
      el.feeBadge.textContent = '가입 불가';
      el.feeBadge.setAttribute('data-tier', '3');
    }

    el.feeRows.innerHTML = cmp.rows.map(function (r) {
      var fee = r.eligible && r.feeTotal !== null ? won(r.feeTotal) + '원' : '가입 불가';
      var width = r.eligible && r.feeTotal ? Math.max(4, r.feeTotal / maxFee * 100) : 4;
      var cls = 'compare-row' + (r.id === cmp.cheapest ? ' is-cheapest' : '') + (r.eligible ? '' : ' is-off');
      return '<div class="' + cls + '" data-who="' + r.id + '">' +
        '<div class="compare-top"><span class="compare-name">' + r.name + ' ' + r.full + '</span>' +
        '<strong>' + fee + '</strong></div>' +
        '<div class="compare-bar"><i style="width:' + width + '%"></i></div>' +
        '<p class="compare-note">' + (r.rate !== null && r.rate !== undefined ? '연 ' + rateTxt(r.rate) + ' · ' : '') + r.note + '</p>' +
        '</div>';
    }).join('');

    var hg = cmp.hug;
    var rows = [];
    rows.push(row('HUG 부채비율', pctTxt(hg.detail.debtRatio * 100), '요율 구간 ' + hg.detail.feeBandLabel));
    rows.push(row('HUG 연 보증료율', rateTxt(hg.rate) + (hg.hiked ? ' (10% 할증)' : ''), state.extra.discount === 'none' ? '할인 없음' : cmp.hug.discount.label));
    rows.push(row('HUG 할인 전', won(hg.base) + '원', years + '년'));
    if (state.extra.econtract) rows.push(row('전자계약 3%', '−' + wonWon(hg.base * 0.03), '중복 적용 여부는 결제 화면 확인'));
    rows.push('<div class="bd-row total"><span class="bd-label">HUG 납부 예상</span>' +
      '<span class="bd-value">' + (hg.eligible ? won(hg.payable) + '원' : '가입 불가') + '</span></div>');
    if (state.extra.hfLoan) {
      rows.push(row('HF 연 보증료율', rateTxt(cmp.hf.rate), 'LTV ' + pctTxt(cmp.hf.ltv * 100)));
    }
    rows.push(row('SGI 연 보증료율', rateTxt(cmp.sgi.rate),
      cmp.sgi.factor === null
        ? 'LTV 90% 초과로 가입 불가'
        : '기본 ' + rateTxt(cmp.sgi.baseRate) + ' × 할인·할증 ' + Math.round(cmp.sgi.factor * 100) + '%'));
    el.feeDetailRows.innerHTML = rows.join('');

    var notes = [];
    if (cmp.cheapest) {
      var bestRow = cmp.rows.filter(function (x) { return x.id === cmp.cheapest; })[0];
      var diff = 0;
      cmp.rows.forEach(function (x) {
        if (x.eligible && x.id !== cmp.cheapest && x.feeTotal) diff = Math.max(diff, x.feeTotal - bestRow.feeTotal);
      });
      notes.push('<strong>' + bestRow.name + ' ' + won(bestRow.feeTotal) + '원</strong>이 가장 저렴합니다.' +
        (diff > 0 ? ' 다음 기관보다 ' + wonWon(diff) + ' 적습니다.' : ''));
    } else {
      notes.push('지금 조건으로는 세 기관 모두 가입이 어렵습니다. 보증금을 낮추거나 근저당이 적은 집을 찾아보세요.');
    }
    if (hg.hiked) notes.push('HUG는 선순위채권이 주택가액의 50%를 넘어 보증료가 10% 할증됩니다.');
    if (state.extra.discount === 'none' && state.house.deposit <= 300000000) {
      notes.push('무주택이고 부부합산 연소득 5,000만원 이하면 60% 할인 대상입니다. 지자체 보증료 지원사업(최대 40만원)도 따로 확인하세요.');
    }
    el.feeInsight.innerHTML = notes.join(' ');
    el.feeInsight.classList.toggle('is-warn', !cmp.cheapest);
    el.feeInsight.classList.toggle('is-ok', !!cmp.cheapest);
  }

  function refresh() {
    renderCheck();
    renderRate();
    renderFee();
    saveState();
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
  function withUrl(lines) {
    var url = shareUrl();
    if (url) lines.push('', '전세보증보험·전세가율 계산기 → ' + url);
    return lines.join('\n');
  }

  function checkShareText() {
    var h = H.hug(state.house);
    var r = H.risk(state.house);
    var lines = [
      '🛡️ 전세보증보험 진단',
      '· ' + h.priceInfo.typeLabel + ' · 인정 주택가격 ' + wonWon(h.price),
      '· 보증금 ' + wonWon(h.deposit) + ' · 근저당 ' + wonWon(h.senior),
      '· 보증한도 ' + wonWon(h.limit) + ' → ' + (h.eligible ? '가입 가능' : '가입 불가'),
      '· 전세가율 ' + pctTxt(r.jeonseRate) + ' (' + r.gradeLabel + ')',
      '· 보증료 연 ' + wonWon(h.feeAnnual)
    ];
    return withUrl(lines);
  }

  function rateShareText() {
    var r = H.risk(state.house);
    var lines = [
      '📊 전세가율 위험도',
      '· 매매가 ' + wonWon(r.price) + ' · 보증금 ' + wonWon(r.deposit) + ' · 근저당 ' + wonWon(r.senior),
      '· 전세가율 ' + pctTxt(r.jeonseRate) + ' / 선순위 포함 ' + pctTxt(r.totalRatio),
      '· 판정 ' + r.gradeLabel,
      '· 집값 20% 하락 시 못 받는 금액 ' + wonWon(r.scenarios[2].shortfall)
    ];
    return withUrl(lines);
  }

  function feeShareText() {
    var cmp = H.compareFees(feeInput());
    var lines = ['🧾 전세보증보험 보증료 비교 (' + state.extra.years + '년)'];
    cmp.rows.forEach(function (r) {
      lines.push('· ' + r.name + ' ' + r.full + ' ' +
        (r.eligible && r.feeTotal !== null ? wonWon(r.feeTotal) + ' (연 ' + rateTxt(r.rate) + ')' : '가입 불가'));
    });
    if (cmp.cheapest) {
      var best = cmp.rows.filter(function (x) { return x.id === cmp.cheapest; })[0];
      lines.push('→ 가장 저렴: ' + best.name + ' ' + wonWon(best.feeTotal));
    }
    return withUrl(lines);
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
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070c16' : '#eef2f7');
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
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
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
    el.promoHeading.textContent = coupang.heading || '이사 전 집 상태 점검, 그다음 살림';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🧾') + '</span>' +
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
  function setType(type) {
    state.house.type = TYPE_IDS.indexOf(type) >= 0 ? type : 'villa';
    syncCheckForm();
    syncRateForm();
    refresh();
  }
  function setPriceMode(mode) {
    state.house.priceMode = mode === 'market' ? 'market' : 'official';
    syncAllForms();
    refresh();
  }
  function setPriceValue(v) {
    if (state.house.priceMode === 'official') state.house.official = v;
    else state.house.market = v;
    syncChips();
    refresh();
  }

  function bindHouseEvents() {
    $$('.segmented[data-segment="type"] button').forEach(function (b) {
      b.addEventListener('click', function () { setType(b.getAttribute('data-value')); });
    });
    $$('.segmented[data-segment="pricemode"] button, .segmented[data-segment="rtpricemode"] button, .segmented[data-segment="feepricemode"] button').forEach(function (b) {
      b.addEventListener('click', function () { setPriceMode(b.getAttribute('data-value')); });
    });
    $$('.segmented[data-segment="region"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.house.region = b.getAttribute('data-value') === 'local' ? 'local' : 'capital';
        syncSegments('region', state.house.region);
        refresh();
      });
    });

    [el.priceInput, el.rtPrice, el.feePrice].forEach(function (input) {
      input.addEventListener('input', function () {
        setPriceValue(readNum(input, 0, 0, 5000000000));
      });
    });
    $$('.chips [data-price]').forEach(function (b) {
      b.addEventListener('click', function () {
        setPriceValue(Number(b.getAttribute('data-price')));
        syncAllForms();
      });
    });

    [el.seniorInput, el.rtSenior, el.feeSenior].forEach(function (input) {
      input.addEventListener('input', function () {
        state.house.senior = readNum(input, 0, 0, 3000000000);
        syncChips();
        refresh();
      });
    });
    $$('.chips [data-senior]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.house.senior = Number(b.getAttribute('data-senior'));
        syncAllForms();
        refresh();
      });
    });

    [el.depositInput, el.rtDeposit, el.feeDeposit].forEach(function (input) {
      input.addEventListener('input', function () {
        state.house.deposit = readNum(input, 0, 0, 3000000000);
        syncChips();
        refresh();
      });
    });
    $$('.chips [data-deposit]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.house.deposit = Number(b.getAttribute('data-deposit'));
        syncAllForms();
        refresh();
      });
    });
    $$('.chips [data-rtdeposit]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.house.deposit = Number(b.getAttribute('data-rtdeposit'));
        syncAllForms();
        refresh();
      });
    });

    [el.otherDeposit, el.rtOther].forEach(function (input) {
      input.addEventListener('input', function () {
        state.house.otherDeposit = readNum(input, 0, 0, 3000000000);
        refresh();
      });
    });

    el.feeYears.addEventListener('change', function () {
      state.extra.years = parseInt(pkRawNum(el.feeYears.value), 10) || 2;
      refresh();
    });
    el.feeDiscount.addEventListener('change', function () {
      state.extra.discount = DISCOUNT_IDS.indexOf(el.feeDiscount.value) >= 0 ? el.feeDiscount.value : 'none';
      refresh();
    });
    el.feeEcontract.addEventListener('change', function () {
      state.extra.econtract = el.feeEcontract.checked;
      refresh();
    });
    el.feeHfLoan.addEventListener('change', function () {
      state.extra.hfLoan = el.feeHfLoan.checked;
      refresh();
    });

    el.shareCheck.addEventListener('click', function () { doShare(checkShareText()); });
    function goResult() {
      setTab('check');
      var card = $('#checkResult');
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (el.miniSummary) {
      el.miniSummary.addEventListener('click', goResult);
      el.miniSummary.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goResult(); }
      });
    }
    el.shareRate.addEventListener('click', function () { doShare(rateShareText()); });
    el.shareFee.addEventListener('click', function () { doShare(feeShareText()); });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = H.DATA_DATE;
    el.dataDate.setAttribute('datetime', H.DATA_DATE);

    bindHouseEvents();
    initTabs();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();
    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
