/*!
 * app.js — 전세 vs 월세 총주거비 계산기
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

  var H = window.JVCalc;
  var CFG = window.APP_CONFIG || {};
  if (!H) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'jvw.state.v1';
  var THEME_KEY = 'jvw.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n)); }
  function wonWon(n) { return won(n) + '원'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 2억 7,000만 · 1,052,667 → 105만 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    function tail(rest) { return rest > 0 ? ' ' + nf.format(rest) : ''; }
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.floor((n % 100000000) / 10000);
      var rest = n % 10000;
      if (man === 0 && rest === 0) return sign + eok + '억';
      return sign + eok + '억' + (man > 0 ? ' ' + nf.format(man) + '만' : '') + tail(rest);
    }
    if (n >= 10000) return sign + nf.format(Math.floor(n / 10000)) + '만' + tail(n % 10000);
    return sign + nf.format(n);
  }
  function wonShortWon(v) { return wonShort(v) + '원'; }

  function pct(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return v.toFixed(digits === undefined ? 2 : digits) + '%';
  }
  /** 2.5 → 2.5% · 4.63 → 4.63% · 5 → 5.0% */
  function rateLabel(v) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    return (Math.abs(n - Math.round(n * 10) / 10) < 0.0001 ? n.toFixed(1) : n.toFixed(2)) + '%';
  }
  function signed(n) {
    var r = Math.round(n);
    if (r === 0) return '0원';
    return (r > 0 ? '+' : '−') + won(Math.abs(r)) + '원';
  }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'compare',
    j: { deposit: 300000000, cash: 100000000, rateMode: 'current', rate: 4.63, feeRate: 0.124 },
    w: { deposit: 30000000, rent: 950000, loan: 0, loanRate: 4.5 },
    me: { salary: 45000000, homeless: true, youth: false, taxYear: 2027, savingRate: 3, years: 2 }
  };

  var RATE_PRESETS = {
    current: { rate: 4.63, badge: '시중 평균', band: '은행권 전세자금대출 신규취급 평균 (2026.10)' },
    butimok: { rate: 3.20, badge: '버팀목', band: '소득·보증금 구간별 1.9~3.5% · 무주택 세대주' }
  };
  var RATE_MODES = ['current', 'butimok', 'custom'];
  var YEARS = [2, 4];

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    var j = raw.j;
    if (j && typeof j === 'object') {
      ['deposit', 'cash'].forEach(function (k) {
        var v = parseFloat(j[k]);
        if (isFinite(v) && v >= 0) state.j[k] = v;
      });
      var fr = parseFloat(j.feeRate);
      if (isFinite(fr) && fr >= 0 && fr <= 3) state.j.feeRate = fr;
      if (RATE_MODES.indexOf(j.rateMode) >= 0) state.j.rateMode = j.rateMode;
      var jr = parseFloat(j.rate);
      if (isFinite(jr) && jr >= 0 && jr <= 20) state.j.rate = jr;
    }

    var w = raw.w;
    if (w && typeof w === 'object') {
      ['deposit', 'rent', 'loan'].forEach(function (k) {
        var v = parseFloat(w[k]);
        if (isFinite(v) && v >= 0) state.w[k] = v;
      });
      var wr = parseFloat(w.loanRate);
      if (isFinite(wr) && wr >= 0 && wr <= 20) state.w.loanRate = wr;
      if (state.w.loan > state.w.deposit) state.w.loan = state.w.deposit;
    }

    var me = raw.me;
    if (me && typeof me === 'object') {
      var s = parseFloat(me.salary);
      if (isFinite(s) && s >= 0) state.me.salary = s;
      var sr = parseFloat(me.savingRate);
      if (isFinite(sr) && sr >= 0 && sr <= 20) state.me.savingRate = sr;
      if (typeof me.homeless === 'boolean') state.me.homeless = me.homeless;
      if (typeof me.youth === 'boolean') state.me.youth = me.youth;
      if (me.taxYear === 2026 || me.taxYear === 2027) state.me.taxYear = me.taxYear;
      var y = parseInt(me.years, 10);
      if (YEARS.indexOf(y) >= 0) state.me.years = y;
    }
    if (['compare', 'rate', 'even'].indexOf(raw.tab) >= 0) state.tab = raw.tab;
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
    el.tabCompare = $('#tabCompare');
    el.tabRate = $('#tabRate');
    el.tabEven = $('#tabEven');
    el.panelCompare = $('#panelCompare');
    el.panelRate = $('#panelRate');
    el.panelEven = $('#panelEven');

    el.jDeposit = $('#jDeposit');
    el.jCash = $('#jCash');
    el.jLoanOut = $('#jLoanOut');
    el.jRate = $('#jRate');
    el.jRateValue = $('#jRateValue');
    el.jRateBand = $('#jRateBand');
    el.jRateBadge = $('#jRateBadge');
    el.jRateInputWrap = $('#jRateInputWrap');
    el.jFeeRate = $('#jFeeRate');
    el.jFeeHelp = $('#jFeeHelp');
    el.fillHug = $('#fillHug');

    el.wDeposit = $('#wDeposit');
    el.wDepositDiff = $('#wDepositDiff');
    el.wRent = $('#wRent');
    el.wLoan = $('#wLoan');
    el.wLoanRate = $('#wLoanRate');

    el.salary = $('#salary');
    el.homeless = $('#homeless');
    el.youth = $('#youth');
    el.taxOut = $('#taxOut');
    el.taxBadge = $('#taxBadge');
    el.savingRate = $('#savingRate');

    el.cmpDiff = $('#cmpDiff');
    el.cmpDiffUnit = $('#cmpDiffUnit');
    el.cmpSub = $('#cmpSub');
    el.cmpBadge = $('#cmpBadge');
    el.cJeonseMonthly = $('#cJeonseMonthly');
    el.cBarJeonse = $('#cBarJeonse');
    el.cJeonseNote = $('#cJeonseNote');
    el.cRentMonthly = $('#cRentMonthly');
    el.cBarRent = $('#cBarRent');
    el.cRentNote = $('#cRentNote');
    el.cJeonseRow = $('#cJeonseRow');
    el.cRentRow = $('#cRentRow');
    el.cmpRows = $('#cmpRows');
    el.cmpPeriodLabel = $('#cmpPeriodLabel');
    el.cmpPeriodDiff = $('#cmpPeriodDiff');
    el.cmpCreditAnnual = $('#cmpCreditAnnual');
    el.cmpGuarantee = $('#cmpGuarantee');
    el.cmpBreakRent = $('#cmpBreakRent');
    el.cmpInsight = $('#cmpInsight');
    el.cmpPeriodTable = $('#cmpPeriodTable');
    el.shareCompare = $('#shareCompare');

    el.rtJeonse = $('#rtJeonse');
    el.rtDeposit = $('#rtDeposit');
    el.rtRent = $('#rtRent');
    el.rtGapHelp = $('#rtGapHelp');
    el.rtValue = $('#rtValue');
    el.rtSub = $('#rtSub');
    el.rtBadge = $('#rtBadge');
    el.rtNeedle = $('#rtNeedle');
    el.rtLegalMonthly = $('#rtLegalMonthly');
    el.rtDiff = $('#rtDiff');
    el.rtMarketMonthly = $('#rtMarketMonthly');
    el.rtGap = $('#rtGap');
    el.rtInsight = $('#rtInsight');
    el.rtTable = $('#rtTable');
    el.shareRate = $('#shareRate');

    el.beInputs = $('#beInputs');
    el.beHelp = $('#beHelp');
    el.beRate = $('#beRate');
    el.beSub = $('#beSub');
    el.beBadge = $('#beBadge');
    el.beNowRate = $('#beNowRate');
    el.beRateGap = $('#beRateGap');
    el.beRent = $('#beRent');
    el.beNowRent = $('#beNowRent');
    el.beInsight = $('#beInsight');
    el.beRateTable = $('#beRateTable');
    el.beRentTable = $('#beRentTable');
    el.beYearsTable = $('#beYearsTable');
    el.shareEven = $('#shareEven');

    el.miniSummary = $('#miniSummary');
    el.miniDiff = $('#miniDiff');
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

  /* ── 계산 입력 ───────────────────────────────────────── */
  function loanRate() {
    if (state.j.rateMode === 'custom') return state.j.rate;
    var preset = RATE_PRESETS[state.j.rateMode];
    return preset ? preset.rate : state.j.rate;
  }

  function input() {
    return {
      jeonse: state.j.deposit,
      cash: state.j.cash,
      jeonseRate: loanRate(),
      feeRate: state.j.feeRate,
      deposit: state.w.deposit,
      rent: state.w.rent,
      depositLoan: state.w.loan,
      depositLoanRate: state.w.loanRate,
      savingRate: state.me.savingRate,
      salary: state.me.salary,
      homeless: state.me.homeless,
      year: state.me.taxYear,
      youth: state.me.youth,
      years: state.me.years
    };
  }

  /* ── 탭 ───────────────────────────────────────────────── */
  var TABS = ['compare', 'rate', 'even'];
  function setTab(tab, focus) {
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'compare';
    var map = {
      compare: [el.tabCompare, el.panelCompare],
      rate: [el.tabRate, el.panelRate],
      even: [el.tabEven, el.panelEven]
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
    syncForms();
    renderAll();
  }

  function initTabs() {
    el.tabCompare.addEventListener('click', function () { setTab('compare'); });
    el.tabRate.addEventListener('click', function () { setTab('rate'); });
    el.tabEven.addEventListener('click', function () { setTab('even'); });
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
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'compare');

    /* 바로가기·주소 변경(#rate, #even)으로 들어와도 탭이 맞춰지도록 */
    window.addEventListener('hashchange', function () {
      var next = (location.hash || '').replace('#', '');
      if (TABS.indexOf(next) >= 0 && next !== state.tab) setTab(next);
    });
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, extraClass) {
    return '<div class="bd-row' + (extraClass ? ' ' + extraClass : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(segment, active) {
    $$('.segmented[data-segment="' + segment + '"] button').forEach(function (b) {
      var on = b.getAttribute('data-value') === String(active);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function syncChips() {
    function mark(attr, value) {
      $$('.chips [' + attr + ']').forEach(function (b) {
        b.classList.toggle('is-active', Number(b.getAttribute(attr)) === Number(value));
      });
    }
    mark('data-jdeposit', state.j.deposit);
    mark('data-jcash', state.j.cash);
    mark('data-wdeposit', state.w.deposit);
    mark('data-rent', state.w.rent);
    mark('data-salary', state.me.salary);
    $$('.chips [data-jfee]').forEach(function (b) {
      b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-jfee')) - state.j.feeRate) < 0.0005);
    });
    $$('.chips [data-wloan]').forEach(function (b) {
      var full = b.getAttribute('data-wloan') === 'full';
      var on = full
        ? (state.w.deposit > 0 && state.w.loan === state.w.deposit)
        : Number(b.getAttribute('data-wloan')) === state.w.loan;
      b.classList.toggle('is-active', on);
    });
  }

  function taxNote(credit) {
    if (!credit.eligible) {
      return state.me.homeless
        ? '총급여 8,000만원 초과 → 월세 세액공제 대상이 아닙니다.'
        : '무주택 세대주가 아니어서 세액공제를 반영하지 않았습니다.';
    }
    var cap = credit.capped ? ' 월세가 연 ' + wonShort(credit.cap) + '을 넘어 초과분은 공제되지 않습니다.' : '';
    return '총급여 ' + wonShortWon(credit.salary) + ' · ' + credit.rateLabel +
      ' → 연 ' + wonWon(credit.total) + '(지방세 포함)' + cap;
  }

  function syncForms() {
    var j = state.j;
    var w = state.w;
    var me = state.me;

    if (document.activeElement !== el.jDeposit) el.jDeposit.value = String(Math.round(j.deposit));
    if (document.activeElement !== el.jCash) el.jCash.value = String(Math.round(j.cash));
    if (document.activeElement !== el.wDeposit) el.wDeposit.value = String(Math.round(w.deposit));
    if (document.activeElement !== el.wRent) el.wRent.value = String(Math.round(w.rent));
    if (document.activeElement !== el.wLoan) el.wLoan.value = String(Math.round(w.loan));
    if (document.activeElement !== el.wLoanRate) el.wLoanRate.value = String(w.loanRate);
    if (document.activeElement !== el.salary) el.salary.value = String(Math.round(me.salary));
    if (document.activeElement !== el.savingRate) el.savingRate.value = String(me.savingRate);
    if (document.activeElement !== el.jFeeRate) el.jFeeRate.value = String(j.feeRate);
    if (document.activeElement !== el.rtJeonse) el.rtJeonse.value = String(Math.round(j.deposit));
    if (document.activeElement !== el.rtDeposit) el.rtDeposit.value = String(Math.round(w.deposit));
    if (document.activeElement !== el.rtRent) el.rtRent.value = String(Math.round(w.rent));

    syncSegments('loanrate', j.rateMode);
    syncSegments('years', me.years);
    syncSegments('taxyear', me.taxYear);
    el.homeless.checked = !!me.homeless;
    if (el.youth) el.youth.checked = !!me.youth;
    syncChips();

    var preset = RATE_PRESETS[j.rateMode];
    el.jRateInputWrap.hidden = j.rateMode !== 'custom';
    if (j.rateMode === 'custom') {
      if (document.activeElement !== el.jRate) el.jRate.value = String(j.rate);
      el.jRateValue.textContent = pct(j.rate, 2);
      el.jRateBand.textContent = '직접 입력한 금리';
      el.jRateBadge.textContent = '직접 입력';
    } else {
      el.jRateValue.textContent = pct(preset.rate, 2);
      el.jRateBand.textContent = preset.band;
      el.jRateBadge.textContent = preset.badge;
    }

    var loan = Math.max(0, j.deposit - j.cash);
    el.jLoanOut.textContent = loan > 0 ? '전세대출 ' + wonShortWon(loan) : '전세대출 없음';

    var gap = j.deposit - w.deposit;
    el.wDepositDiff.textContent = gap > 0
      ? '전세와 ' + wonShortWon(gap) + ' 차이'
      : (gap < 0 ? '월세보증금이 ' + wonShortWon(-gap) + ' 큼' : '보증금 같음');

    var credit = H.taxCredit({ salary: me.salary, homeless: me.homeless, monthlyRent: w.rent, year: me.taxYear, youth: me.youth });
    el.taxBadge.textContent = credit.eligible ? '세액공제 ' + credit.rateLabel : '세액공제 대상 아님';
    el.taxOut.textContent = taxNote(credit);

    var feeAnnual = j.deposit * j.feeRate / 100;
    el.jFeeHelp.textContent = j.feeRate > 0
      ? '지금 조건 보증료는 연 ' + wonWon(feeAnnual) + '(월 ' + wonWon(feeAnnual / 12) + ')입니다. HUG 2억 초과~5억원·부채비율 80% 이하 기준이며, 들지 않으면 0으로 두세요.'
      : '보증보험에 들지 않는 조건입니다. HUG 요율은 앱 32호(전세보증보험 계산기)에서 확인하세요.';
  }

  /* ── 탭 1: 월 부담 비교 ──────────────────────────────── */
  function directionLabel(cheaper) {
    return cheaper === 'jeonse' ? '전세 유리' : (cheaper === 'rent' ? '월세 유리' : '비슷');
  }
  function directionTone(cheaper) {
    return cheaper === 'jeonse' ? 'brand' : (cheaper === 'rent' ? 'mint' : 'gold');
  }

  function renderCompare() {
    var c = H.compare(input());
    var be = H.breakEven(input());

    el.cmpDiff.textContent = won(c.monthlyGap);
    el.cmpDiffUnit.textContent = '원 / 월';
    el.cmpSub.textContent = '전세 월 ' + wonWon(c.jeonseMonthly) + ' vs 월세 월 ' + wonWon(c.rentMonthly);
    el.cmpBadge.textContent = directionLabel(c.cheaper);
    el.cmpBadge.setAttribute('data-tone', directionTone(c.cheaper));

    el.cJeonseMonthly.textContent = wonWon(c.jeonseMonthly);
    el.cRentMonthly.textContent = wonWon(c.rentMonthly);
    var max = Math.max(c.jeonseMonthly, c.rentMonthly, 1);
    el.cBarJeonse.style.width = Math.max(3, c.jeonseMonthly / max * 100) + '%';
    el.cBarRent.style.width = Math.max(3, c.rentMonthly / max * 100) + '%';
    el.cJeonseRow.classList.toggle('is-cheaper', c.cheaper === 'jeonse');
    el.cRentRow.classList.toggle('is-cheaper', c.cheaper === 'rent');

    el.cJeonseNote.textContent = '대출이자 ' + won(c.jeonseInterest) + ' + 기회비용 ' + won(c.jeonseOpp) +
      ' + 보증료 ' + won(c.guaranteeMonthly);
    el.cRentNote.textContent = '월세 ' + won(c.rent) + ' + 보증금 비용 ' + won(c.depositCost) +
      ' − 세액공제 ' + won(c.credit.monthly);

    var rows = [];
    rows.push(row('전세대출 이자', wonWon(c.jeonseInterest),
      c.jeonseLoan > 0 ? wonShortWon(c.jeonseLoan) + ' × ' + pct(c.jeonseRate, 2) : '대출 없음'));
    rows.push(row('자기자본 기회비용', wonWon(c.jeonseOpp),
      wonShortWon(c.jeonseEquity) + ' × ' + pct(c.savingRate, 1)));
    rows.push(row('전세보증료', wonWon(c.guaranteeMonthly),
      c.feeRate > 0 ? '연 ' + wonWon(c.guaranteeAnnual) : '미가입'));
    rows.push(row('전세 월 부담', wonWon(c.jeonseMonthly), '원금은 돌려받는 돈', 'total'));

    rows.push(row('월세', wonWon(c.rent), '매달 나가는 돈'));
    if (c.depositLoan > 0) {
      rows.push(row('보증금 대출 이자', wonWon(c.depositInterest),
        wonShortWon(c.depositLoan) + ' × ' + pct(c.depositLoanRate, 2)));
    }
    if (c.deposit > 0) {
      rows.push(row('보증금 기회비용', wonWon(c.depositOpp),
        wonShortWon(c.depositEquity) + ' × ' + pct(c.savingRate, 1)));
    }
    rows.push(row('월세 세액공제', c.credit.total > 0 ? '−' + wonWon(c.credit.monthly) : '—',
      c.credit.eligible ? c.credit.rateLabel + ' · 연 ' + wonWon(c.credit.total) : c.credit.rateLabel));
    rows.push(row('월세 월 부담', wonWon(c.rentMonthly), '보증금은 돌려받는 돈', 'total'));

    rows.push(row('월 부담 차이', (c.diff > 0 ? '+' : (c.diff < 0 ? '−' : '')) + won(Math.abs(c.diff)) + '원',
      directionLabel(c.cheaper) + ' · ' + (c.diff > 0 ? '월세가 더 씁니다' : (c.diff < 0 ? '전세가 더 씁니다' : '거의 같습니다'))));
    el.cmpRows.innerHTML = rows.join('');

    el.cmpPeriodLabel.textContent = c.years + '년 누적 차이';
    el.cmpPeriodDiff.textContent = c.cheaper === 'same'
      ? wonWon(Math.abs(c.diffTotal))
      : (c.cheaper === 'jeonse' ? '전세 ' : '월세 ') + wonShortWon(Math.abs(c.diffTotal)) + ' 저렴';
    el.cmpCreditAnnual.textContent = wonWon(c.credit.total);
    el.cmpGuarantee.textContent = wonWon(c.guaranteeAnnual);
    el.cmpBreakRent.textContent = be.rentFloor ? '0원 미만' : wonShortWon(be.breakEvenRent);

    el.cmpPeriodTable.tBodies[0].innerHTML = H.periods(input()).map(function (p) {
      var diff = p.diffTotal;
      var mark = p.years === c.years ? ' style="font-weight:800"' : '';
      return '<tr><th scope="row">' + p.years + '년</th><td>' + won(p.jeonseTotal) + '</td><td>' +
        won(p.rentTotal) + '</td><td' + mark + '>' + (diff > 0 ? '+' : (diff < 0 ? '−' : '')) +
        won(Math.abs(diff)) + '</td></tr>';
    }).join('');

    var notes = [];
    if (c.empty) {
      notes.push('전세보증금과 월세를 입력하면 두 선택의 실질 월 부담을 비교합니다.');
    } else if (c.cheaper === 'same') {
      notes.push('<strong>두 선택의 월 부담이 거의 같습니다.</strong> 차이는 ' + wonWon(c.monthlyGap) + '입니다.');
    } else if (c.cheaper === 'rent') {
      notes.push('<strong>월세가 월 ' + wonWon(c.monthlyGap) + ' 저렴합니다.</strong> ' + c.years + '년이면 ' +
        wonWon(Math.abs(c.diffTotal)) + ' 차이입니다.');
      if (be.breakEvenLoanRate !== null && be.loanRateFeasible) {
        notes.push('전세대출 금리가 ' + pct(be.breakEvenLoanRate, 2) + ' 아래로 내려가면 전세가 유리해집니다(지금 ' +
          pct(c.jeonseRate, 2) + ').');
      }
    } else {
      notes.push('<strong>전세가 월 ' + wonWon(c.monthlyGap) + ' 저렴합니다.</strong> ' + c.years + '년이면 ' +
        wonWon(Math.abs(c.diffTotal)) + ' 차이입니다.');
      if (be.breakEvenRent !== null) {
        notes.push('월세가 ' + wonWon(be.breakEvenRent) + '을 넘으면 전세가 유리해집니다(지금 ' + wonWon(c.rent) + ').');
      }
    }
    if (c.credit.capped) {
      notes.push('월세가 연 ' + wonShort(c.credit.cap) + '을 넘어 세액공제는 연 ' + wonShort(c.credit.cap) + '까지만 적용했습니다.');
    }
    if (c.credit.youth && c.credit.rateLabel === '청년 17%') {
      notes.push('2027~2029년 청년(15~34세)은 소득과 무관하게 17%를 적용받습니다(최대 238만원).');
    }
    if (!c.credit.eligible) {
      notes.push(taxNote(c.credit));
    }
    if (c.feeRate <= 0) {
      notes.push('전세보증료를 0으로 두어 보증보험 비용이 빠져 있습니다.');
    }
    el.cmpInsight.innerHTML = notes.join(' ');
    el.cmpInsight.classList.toggle('is-ok', c.cheaper === 'rent' || c.cheaper === 'jeonse');
    el.cmpInsight.classList.toggle('is-warn', c.empty || !c.credit.eligible);

    el.miniDiff.textContent = wonWon(c.monthlyGap);
    el.miniBadge.textContent = directionLabel(c.cheaper);
    el.miniBadge.setAttribute('data-tone', directionTone(c.cheaper));
  }

  /* ── 탭 2: 적정 월세 ─────────────────────────────────── */
  function renderRate() {
    var v = H.conversion(input());

    el.rtValue.textContent = v.impliedRate === null ? '—' : v.impliedRate.toFixed(2);
    el.rtSub.textContent = v.impliedRate === null
      ? '보증금 차액이 없어 전환율을 계산할 수 없습니다'
      : '월세 ' + won(v.rent) + ' × 12 ÷ 차액 ' + wonShortWon(v.gap);
    el.rtBadge.textContent = v.label;
    el.rtBadge.setAttribute('data-tone',
      v.verdict === 'low' ? 'mint' : (v.verdict === 'proper' ? 'brand' : (v.verdict === 'high' ? 'gold' : 'gold')));

    var needle = v.impliedRate === null ? 0 : clamp(v.impliedRate / 8 * 100, 0, 100);
    el.rtNeedle.style.left = needle + '%';

    el.rtLegalMonthly.textContent = wonWon(v.legalMonthly);
    el.rtDiff.textContent = v.rent > 0 && v.gap > 0 ? signed(v.diffMonthly) : '—';
    el.rtDiff.style.color = v.diffMonthly > 0 ? 'var(--hot-ink)' : (v.diffMonthly < 0 ? 'var(--mint-ink)' : '');
    var seoul = v.rows.filter(function (r) { return r.id === 'seoul-apt'; })[0];
    el.rtMarketMonthly.textContent = seoul ? wonWon(seoul.monthly) : '—';
    el.rtGap.textContent = wonShortWon(v.gap);

    el.rtGapHelp.textContent = '보증금 차액 ' + wonShortWon(v.gap) + ' · 법정 ' + pct(v.legalRate, 2) +
      ' 환산 월세 ' + wonWon(v.legalMonthly);

    el.rtTable.tBodies[0].innerHTML = v.rows.map(function (r) {
      var isLegal = r.id === 'legal';
      return '<tr' + (isLegal ? ' style="background:var(--brand-soft)"' : '') + '>' +
        '<th scope="row">' + r.label + '<br><small>' + r.note + '</small></th>' +
        '<td>' + r.rate.toFixed(2) + '%</td>' +
        '<td>' + won(r.monthly) + '</td>' +
        '<td>' + (r.diff > 0 ? '+' : (r.diff < 0 ? '−' : '')) + won(Math.abs(r.diff)) + '</td></tr>';
    }).join('');

    var notes = [];
    if (v.verdict === 'none') {
      notes.push(v.gap <= 0
        ? '월세보증금이 전세보증금과 같거나 커서 전환율을 계산할 수 없습니다. 보증금을 조정해 보세요.'
        : '월세를 입력하면 법정 환산액과 비교해 드립니다.');
    } else if (v.verdict === 'low') {
      notes.push('<strong>계약 월세가 법정 ' + pct(v.legalRate, 2) + ' 환산액보다 ' + wonWon(-v.diffMonthly) +
        ' 낮습니다.</strong> 보증금 차액을 월세로 바꾸는 비율이 ' + pct(v.impliedRate, 2) + '로 상한보다 낮은 조건입니다.');
    } else if (v.verdict === 'high') {
      notes.push('<strong>계약 월세가 법정 환산액보다 ' + wonWon(v.diffMonthly) + ' 높습니다.</strong> 전세 조건이 같다면 전세 쪽이 유리할 수 있으니 1번 탭에서 실질 부담을 확인하세요.');
    } else {
      notes.push('<strong>법정 환산액과 비슷한 수준입니다.</strong> 전환율 ' + pct(v.impliedRate, 2) + '로, 서울 아파트 시장 전환율과 비교해 보세요.');
    }
    notes.push('법정 전환율은 살던 계약을 이어가며 보증금을 월세로 바꿀 때의 상한입니다. 새 계약의 월세는 시장에서 정해집니다.');
    el.rtInsight.innerHTML = notes.join(' ');
    el.rtInsight.classList.toggle('is-ok', v.verdict === 'low' || v.verdict === 'proper');
    el.rtInsight.classList.toggle('is-warn', v.verdict === 'high');
  }

  /* ── 탭 3: 손익분기 ──────────────────────────────────── */
  function renderEven() {
    var be = H.breakEven(input());
    var c = be.compare;
    var s = H.sensitivity(input());

    var rows = [];
    rows.push(row('전세보증금', wonWon(c.jeonse), '전세 월 ' + wonShortWon(c.jeonseMonthly)));
    rows.push(row('보유 현금', wonWon(c.cash), '전세대출 ' + wonShortWon(c.jeonseLoan)));
    rows.push(row('월세보증금', wonWon(c.deposit), '대출 ' + wonShortWon(c.depositLoan)));
    rows.push(row('월세', wonWon(c.rent), '세액공제 후 월 ' + wonShortWon(c.rentMonthly)));
    el.beInputs.innerHTML = rows.join('');
    el.beHelp.textContent = '1번 탭에서 조건을 바꾸면 바로 다시 계산됩니다.';

    if (be.breakEvenLoanRate === null) {
      el.beRate.textContent = '—';
      el.beSub.textContent = '전세대출이 없어 금리로는 유불리가 바뀌지 않습니다';
    } else if (!be.loanRateFeasible) {
      el.beRate.textContent = '0 미만';
      el.beSub.textContent = '금리를 0%로 낮춰도 전세 쪽 비용이 더 큽니다';
    } else {
      el.beRate.textContent = be.breakEvenLoanRate.toFixed(2);
      el.beSub.textContent = '이 금리보다 낮으면 전세, 높으면 월세가 유리합니다';
    }
    el.beBadge.textContent = directionLabel(c.cheaper);
    el.beBadge.setAttribute('data-tone', directionTone(c.cheaper));

    el.beNowRate.textContent = pct(c.jeonseRate, 2);
    el.beRateGap.textContent = be.loanRateGap === null ? '—' : (be.loanRateGap >= 0 ? '+' : '−') +
      Math.abs(be.loanRateGap).toFixed(2) + '%p';
    el.beRateGap.style.color = be.loanRateGap === null ? '' : (be.loanRateGap >= 0 ? 'var(--brand-ink)' : 'var(--hot-ink)');
    el.beRent.textContent = be.rentFloor ? '0원 미만' : wonShortWon(be.breakEvenRent);
    el.beNowRent.textContent = wonShortWon(c.rent);

    el.beRateTable.tBodies[0].innerHTML = s.rates.map(function (r) {
      var style = r.current ? ' style="background:var(--brand-soft);font-weight:800"' : '';
      return '<tr' + style + '><th scope="row">' + rateLabel(r.rate) + (r.current ? ' (지금)' : '') + '</th>' +
        '<td>' + won(r.jeonseMonthly) + '</td>' +
        '<td>' + (r.diff > 0 ? '+' : (r.diff < 0 ? '−' : '')) + won(Math.abs(r.diff)) + '</td></tr>';
    }).join('');

    el.beRentTable.tBodies[0].innerHTML = s.rents.map(function (r) {
      var label = r.ratio === 0 ? '지금 ' + won(r.rent) : (r.ratio > 0 ? '+' : '−') + Math.abs(Math.round(r.ratio * 100)) + '% ' + won(r.rent);
      var style = r.current ? ' style="background:var(--brand-soft);font-weight:800"' : '';
      return '<tr' + style + '><th scope="row">' + label + '</th><td>' + won(r.rentMonthly) + '</td>' +
        '<td>' + (r.diff > 0 ? '+' : (r.diff < 0 ? '−' : '')) + won(Math.abs(r.diff)) + '</td></tr>';
    }).join('');

    el.beYearsTable.tBodies[0].innerHTML = s.years.map(function (p) {
      var style = p.years === c.years ? ' style="font-weight:800"' : '';
      return '<tr><th scope="row">' + p.years + '년</th><td' + style + '>' + won(p.jeonseTotal) + '</td><td>' +
        won(p.rentTotal) + '</td><td>' + (p.diffTotal > 0 ? '+' : (p.diffTotal < 0 ? '−' : '')) +
        won(Math.abs(p.diffTotal)) + '</td></tr>';
    }).join('');

    var notes = [];
    if (be.breakEvenLoanRate === null) {
      notes.push('보유 현금이 전세보증금보다 많아 전세대출이 없습니다. 이때 전세 비용은 내 돈의 기회비용과 보증료뿐이라, 금리보다 <strong>예금 수익률</strong>이 판단을 바꿉니다.');
    } else if (!be.loanRateFeasible) {
      notes.push('<strong>전세대출 금리를 0%로 낮춰도 전세가 더 비쌉니다.</strong> 전세보증금을 낮추거나 월세 조건을 조정해야 뒤집힙니다.');
    } else if (be.loanRateGap >= 0) {
      notes.push('<strong>지금 금리 ' + pct(c.jeonseRate, 2) + '는 손익분기 ' + pct(be.breakEvenLoanRate, 2) +
        '보다 ' + be.loanRateGap.toFixed(2) + '%p 낮아 전세가 유리합니다.</strong> 금리가 ' + pct(be.breakEvenLoanRate, 2) +
        '를 넘으면 월세로 뒤집힙니다.');
    } else {
      notes.push('<strong>지금 금리 ' + pct(c.jeonseRate, 2) + '는 손익분기 ' + pct(be.breakEvenLoanRate, 2) +
        '보다 ' + Math.abs(be.loanRateGap).toFixed(2) + '%p 높아 월세가 유리합니다.</strong> 버팀목(3.20%)처럼 낮은 금리를 쓸 수 있으면 전세가 다시 유리해질 수 있습니다.');
    }
    if (!be.rentFloor) {
      notes.push('월세가 ' + wonWon(be.breakEvenRent) + '을 넘으면 전세가 유리해집니다(지금 ' + wonWon(c.rent) + ').');
    }
    if (be.rentCapBinding) {
      notes.push('월세가 연 ' + wonShort(c.credit.cap) + '을 넘는 구간이라, 세액공제가 더 늘지 않아 손익분기 월세가 한도에 걸려 계산됩니다.');
    }
    el.beInsight.innerHTML = notes.join(' ');
    el.beInsight.classList.toggle('is-ok', c.cheaper !== 'same');
    el.beInsight.classList.toggle('is-warn', be.breakEvenLoanRate === null || !be.loanRateFeasible);
  }

  function renderAll() {
    renderCompare();
    renderRate();
    renderEven();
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
    if (url) lines.push('', '전세 vs 월세 계산기 → ' + url);
    return lines.join('\n');
  }

  function compareShareText() {
    var c = H.compare(input());
    var be = H.breakEven(input());
    var lines = [
      '⚖️ 전세 vs 월세 실질 월 부담',
      '· 전세 ' + wonShortWon(c.jeonse) + ' (현금 ' + wonShortWon(c.cash) + ' · 대출 ' + wonShortWon(c.jeonseLoan) + ' ' + pct(c.jeonseRate, 2) + ')',
      '· 월세 ' + wonShortWon(c.rent) + ' / 보증금 ' + wonShortWon(c.deposit),
      '· 전세 월 ' + wonWon(c.jeonseMonthly) + ' vs 월세 월 ' + wonWon(c.rentMonthly),
      '· 차이 ' + wonWon(c.monthlyGap) + ' → ' + directionLabel(c.cheaper),
      '· ' + c.years + '년 누적 ' + wonWon(Math.abs(c.diffTotal)) + ' 차이'
    ];
    if (be.breakEvenLoanRate !== null && be.loanRateFeasible) {
      lines.push('· 손익분기 전세대출 금리 ' + pct(be.breakEvenLoanRate, 2));
    }
    return withUrl(lines);
  }

  function rateShareText() {
    var v = H.conversion(input());
    var lines = [
      '📐 적정 월세 판정 (법정 ' + pct(v.legalRate, 2) + ')',
      '· 전세 ' + wonShortWon(v.jeonse) + ' · 월세보증금 ' + wonShortWon(v.deposit),
      '· 월세 ' + wonWon(v.rent) + ' → 계약 전환율 ' + (v.impliedRate === null ? '—' : pct(v.impliedRate, 2)),
      '· 법정 환산 월세 ' + wonWon(v.legalMonthly) + ' (차이 ' + signed(v.diffMonthly) + ')',
      '· 판정 ' + v.label
    ];
    return withUrl(lines);
  }

  function evenShareText() {
    var be = H.breakEven(input());
    var c = be.compare;
    var lines = ['🎯 전세 vs 월세 손익분기'];
    if (be.breakEvenLoanRate === null) {
      lines.push('· 전세대출 없음 — 금리로는 뒤집히지 않음');
    } else {
      lines.push('· 손익분기 전세대출 금리 ' + pct(be.breakEvenLoanRate, 2) + ' (지금 ' + pct(c.jeonseRate, 2) + ')');
    }
    lines.push('· 손익분기 월세 ' + (be.rentFloor ? '0원 미만' : wonWon(be.breakEvenRent)) + ' (지금 ' + wonWon(c.rent) + ')');
    lines.push('· 현재 ' + directionLabel(c.cheaper) + ' · 월 차이 ' + wonWon(c.monthlyGap));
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
    el.promoHeading.textContent = coupang.heading || '전세·월세 비교 끝나면 빨래 준비';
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
  function bindEvents() {
    $$('.segmented[data-segment="loanrate"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.j.rateMode = b.getAttribute('data-value');
        syncForms();
        renderAll();
      });
    });
    $$('.segmented[data-segment="years"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var y = parseInt(b.getAttribute('data-value'), 10);
        state.me.years = YEARS.indexOf(y) >= 0 ? y : 2;
        syncForms();
        renderAll();
      });
    });
    $$('.segmented[data-segment="taxyear"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var y = parseInt(b.getAttribute('data-value'), 10);
        state.me.taxYear = y === 2026 ? 2026 : 2027;
        syncForms();
        renderAll();
      });
    });

    el.jDeposit.addEventListener('input', function () {
      state.j.deposit = readNum(el.jDeposit, 0, 0, 5000000000);
      syncForms();
      renderAll();
    });
    el.jCash.addEventListener('input', function () {
      state.j.cash = readNum(el.jCash, 0, 0, 5000000000);
      syncForms();
      renderAll();
    });
    el.jRate.addEventListener('input', function () {
      state.j.rate = readNum(el.jRate, 0, 0, 20);
      syncForms();
      renderAll();
    });
    el.jFeeRate.addEventListener('input', function () {
      state.j.feeRate = readNum(el.jFeeRate, 0, 0, 3);
      syncChips();
      renderAll();
    });
    el.wDeposit.addEventListener('input', function () {
      state.w.deposit = readNum(el.wDeposit, 0, 0, 5000000000);
      if (state.w.loan > state.w.deposit) state.w.loan = state.w.deposit;
      syncForms();
      renderAll();
    });
    el.wRent.addEventListener('input', function () {
      state.w.rent = readNum(el.wRent, 0, 0, 20000000);
      syncForms();
      renderAll();
    });
    el.wLoan.addEventListener('input', function () {
      state.w.loan = readNum(el.wLoan, 0, 0, 5000000000);
      syncForms();
      renderAll();
    });
    el.wLoanRate.addEventListener('input', function () {
      state.w.loanRate = readNum(el.wLoanRate, 0, 0, 20);
      syncForms();
      renderAll();
    });
    el.salary.addEventListener('input', function () {
      state.me.salary = readNum(el.salary, 0, 0, 300000000);
      syncForms();
      renderAll();
    });
    el.savingRate.addEventListener('input', function () {
      state.me.savingRate = readNum(el.savingRate, 0, 0, 20);
      syncForms();
      renderAll();
    });
    el.homeless.addEventListener('change', function () {
      state.me.homeless = el.homeless.checked;
      syncForms();
      renderAll();
    });
    if (el.youth) {
      el.youth.addEventListener('change', function () {
        state.me.youth = el.youth.checked;
        syncForms();
        renderAll();
      });
    }

    /* 탭 2 입력은 탭 1과 같은 값 */
    el.rtJeonse.addEventListener('input', function () {
      state.j.deposit = readNum(el.rtJeonse, 0, 0, 5000000000);
      syncForms();
      renderAll();
    });
    el.rtDeposit.addEventListener('input', function () {
      state.w.deposit = readNum(el.rtDeposit, 0, 0, 5000000000);
      if (state.w.loan > state.w.deposit) state.w.loan = state.w.deposit;
      syncForms();
      renderAll();
    });
    el.rtRent.addEventListener('input', function () {
      state.w.rent = readNum(el.rtRent, 0, 0, 20000000);
      syncForms();
      renderAll();
    });

    function bindChip(attr, apply) {
      $$('.chips [' + attr + ']').forEach(function (b) {
        b.addEventListener('click', function () {
          apply(b.getAttribute(attr));
          syncForms();
          renderAll();
        });
      });
    }
    bindChip('data-jdeposit', function (v) { state.j.deposit = Number(v); });
    bindChip('data-jcash', function (v) { state.j.cash = Number(v); });
    bindChip('data-wdeposit', function (v) {
      state.w.deposit = Number(v);
      if (state.w.loan > state.w.deposit) state.w.loan = state.w.deposit;
    });
    bindChip('data-rent', function (v) { state.w.rent = Number(v); });
    bindChip('data-salary', function (v) { state.me.salary = Number(v); });
    bindChip('data-jfee', function (v) { state.j.feeRate = Number(v); });
    bindChip('data-wloan', function (v) {
      state.w.loan = v === 'full' ? state.w.deposit : Number(v);
    });

    el.fillHug.addEventListener('click', function () {
      var g = H.guessHugRate({ deposit: state.j.deposit, apartment: false });
      state.j.feeRate = g.rate;
      syncForms();
      renderAll();
      toast('HUG ' + g.bandLabel + ' · ' + g.ratioLabel + ' 요율 ' + g.rate + '%를 넣었습니다. 아파트는 0.107% 칩을 쓰세요.');
    });

    el.shareCompare.addEventListener('click', function () { doShare(compareShareText()); });
    el.shareRate.addEventListener('click', function () { doShare(rateShareText()); });
    el.shareEven.addEventListener('click', function () { doShare(evenShareText()); });

    function goResult() {
      setTab('compare');
      if (el.cmpRows && el.cmpRows.scrollIntoView) {
        el.cmpRows.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    if (el.miniSummary) {
      el.miniSummary.addEventListener('click', goResult);
      el.miniSummary.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goResult(); }
      });
    }
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = H.DATA_DATE;
    el.dataDate.setAttribute('datetime', H.DATA_DATE);

    bindEvents();
    initTabs();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();
    syncForms();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
