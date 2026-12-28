/*!
 * app.js — ETF·적립식 복리 계산기 (계산은 calc.js, 수익화 설정은 config.js)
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

  var C = window.CompoundCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'cet.state.v1';
  var THEME_KEY = 'cet.theme';
  var TABS = ['plan', 'income', 'compare'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 3억 5,347만원 · 2,400만원 · 85만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return sign + eok + '억원';
      if (man >= 10000) return sign + eok + '억 ' + nf.format(Math.floor(man / 10000)) + '만 ' + nf.format(man % 10000) + '원';
      return sign + eok + '억 ' + nf.format(man) + '만원';
    }
    if (n >= 10000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    return sign + nf.format(n) + '원';
  }

  function percent(v, digits) {
    var d = digits === undefined ? 1 : digits;
    var n = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    return (n % 1 === 0 ? n.toFixed(0) : n.toFixed(d)) + '%';
  }

  function ratioText(v) {
    if (!isFinite(v) || v <= 0) return '0배';
    return (Math.round(v * 10) / 10).toFixed(1) + '배';
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'plan',
    initial: 1000000,
    monthly: 500000,
    years: 20,
    growth: 7,
    dividend: 3,
    inflation: 2,
    drip: true,
    account: 'general',
    generalMode: 'domestic',
    isaType: 'general',
    ageBand: '55',
    salary: 50000000,
    targetAsset: 500000000,
    targetMonthly: 2000000
  };

  var FIELDS = {
    initial: { min: 0, max: 10000000000, step: 1 },
    monthly: { min: 0, max: 100000000, step: 1 },
    years: { min: 1, max: 40, step: 1, int: true },
    growth: { min: -20, max: 30, step: 1 },
    dividend: { min: 0, max: 20, step: 1 },
    inflation: { min: 0, max: 10, step: 1 },
    salary: { min: 0, max: 1000000000, step: 1 },
    targetAsset: { min: 0, max: 1000000000000, step: 1 },
    targetMonthly: { min: 0, max: 1000000000, step: 1 }
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    Object.keys(FIELDS).forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v)) state[k] = v;
    });
    if (typeof raw.drip === 'boolean') state.drip = raw.drip;
    if (['general', 'isa', 'pension'].indexOf(raw.account) >= 0) state.account = raw.account;
    if (raw.generalMode === 'overseas' || raw.generalMode === 'domestic') state.generalMode = raw.generalMode;
    if (raw.isaType === 'seomin' || raw.isaType === 'general') state.isaType = raw.isaType;
    if (C.RATE.pensionTax[String(raw.ageBand)]) state.ageBand = String(raw.ageBand);
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  function opts(extra) {
    var base = {
      initial: state.initial,
      monthly: state.monthly,
      years: state.years,
      growth: state.growth,
      dividend: state.dividend,
      inflation: state.inflation,
      drip: state.drip,
      account: state.account,
      generalMode: state.generalMode,
      isaType: state.isaType,
      ageBand: state.ageBand,
      salary: state.salary,
      targetAsset: state.targetAsset,
      targetMonthly: state.targetMonthly
    };
    if (extra) Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
    return base;
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabPlan = $('#tabPlan');
    el.tabIncome = $('#tabIncome');
    el.tabCompare = $('#tabCompare');
    el.panelPlan = $('#panelPlan');
    el.panelIncome = $('#panelIncome');
    el.panelCompare = $('#panelCompare');

    el.inInitial = $('#inInitial');
    el.inMonthly = $('#inMonthly');
    el.inYears = $('#inYears');
    el.inGrowth = $('#inGrowth');
    el.inDividend = $('#inDividend');
    el.inInflation = $('#inInflation');
    el.inDrip = $('#inDrip');
    el.initialBadge = $('#initialBadge');
    el.monthlyBadge = $('#monthlyBadge');
    el.yearsBadge = $('#yearsBadge');
    el.growthBadge = $('#growthBadge');
    el.dividendBadge = $('#dividendBadge');
    el.inflationBadge = $('#inflationBadge');
    el.accountHelp = $('#accountHelp');
    el.taxOptionBox = $('#taxOptionBox');
    el.taxOptionHint = $('#taxOptionHint');
    el.taxOptionHelp = $('#taxOptionHelp');
    el.qsBalance = $('#qsBalance');
    el.qsPrincipal = $('#qsPrincipal');
    el.qsGain = $('#qsGain');

    el.planResultLabel = $('#planResultLabel');
    el.planBalance = $('#planBalance');
    el.planSub = $('#planSub');
    el.planTier = $('#planTier');
    el.splitPrincipal = $('#splitPrincipal');
    el.splitGain = $('#splitGain');
    el.splitPrincipalText = $('#splitPrincipalText');
    el.splitGainText = $('#splitGainText');
    el.planRows = $('#planRows');
    el.statPrincipalShare = $('#statPrincipalShare');
    el.statGain = $('#statGain');
    el.statMonthlyGross = $('#statMonthlyGross');
    el.statMonthlyNet = $('#statMonthlyNet');
    el.planInsight = $('#planInsight');
    el.goalAssetOut = $('#goalAssetOut');
    el.goalAssetNote = $('#goalAssetNote');
    el.goalDividendOut = $('#goalDividendOut');
    el.goalDividendNote = $('#goalDividendNote');
    el.growthTable = $('#growthTable');
    el.growthTableHint = $('#growthTableHint');
    el.growthRealNote = $('#growthRealNote');
    el.sharePlan = $('#sharePlan');
    el.horizonTable = $('#horizonTable');

    el.incomePlanReadout = $('#incomePlanReadout');
    el.incomeAccountReadout = $('#incomeAccountReadout');
    el.inTargetMonthly = $('#inTargetMonthly');
    el.targetMonthlyBadge = $('#targetMonthlyBadge');
    el.inTargetAsset = $('#inTargetAsset');
    el.targetAssetBadge = $('#targetAssetBadge');
    el.incomeEdit = $('#incomeEdit');
    el.divMonthlyLabel = $('#divMonthlyLabel');
    el.divMonthly = $('#divMonthly');
    el.divMonthlySub = $('#divMonthlySub');
    el.divTier = $('#divTier');
    el.divRows = $('#divRows');
    el.statTarget = $('#statTarget');
    el.statGap = $('#statGap');
    el.statAchieved = $('#statAchieved');
    el.statNeededCap = $('#statNeededCap');
    el.divInsight = $('#divInsight');
    el.targetTable = $('#targetTable');
    el.targetTableBox = $('#targetTableBox');
    el.shareIncome = $('#shareIncome');

    el.comparePlanReadout = $('#comparePlanReadout');
    el.compareRateReadout = $('#compareRateReadout');
    el.inSalary = $('#inSalary');
    el.salaryBadge = $('#salaryBadge');
    el.cmpResultLabel = $('#cmpResultLabel');
    el.cmpBest = $('#cmpBest');
    el.cmpSub = $('#cmpSub');
    el.cmpTier = $('#cmpTier');
    el.cmpRows = $('#cmpRows');
    el.statGenTax = $('#statGenTax');
    el.statIsaTax = $('#statIsaTax');
    el.statPenTax = $('#statPenTax');
    el.statCredit = $('#statCredit');
    el.cmpInsight = $('#cmpInsight');
    el.compareTable = $('#compareTable');
    el.creditNote = $('#creditNote');
    el.shareCompare = $('#shareCompare');
    el.capStatus = $('#capStatus');
    el.capRows = $('#capRows');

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
  function setTab(tab, focus) {
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'plan';
    var map = {
      plan: [el.tabPlan, el.panelPlan],
      income: [el.tabIncome, el.panelIncome],
      compare: [el.tabCompare, el.panelCompare]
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
    saveState();
  }

  function initTabs() {
    el.tabPlan.addEventListener('click', function () { setTab('plan'); });
    el.tabIncome.addEventListener('click', function () { setTab('income'); });
    el.tabCompare.addEventListener('click', function () { setTab('compare'); });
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
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'plan');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(name, active) {
    $$('.segmented[data-segment="' + name + '"] button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-value') === active);
    });
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-' + attr)) === Number(value));
    });
  }

  function tier(elBadge, value) {
    elBadge.setAttribute('data-tier', String(value));
  }

  /* ── 복리 시뮬레이션 ──────────────────────────────────── */
  function syncPlanForm(skipInputs) {
    if (!skipInputs) {
      el.inInitial.value = String(Math.round(state.initial));
      el.inMonthly.value = String(Math.round(state.monthly));
      el.inYears.value = String(Math.round(state.years));
      el.inGrowth.value = String(state.growth);
      el.inDividend.value = String(state.dividend);
      el.inInflation.value = String(state.inflation);
      el.inDrip.checked = !!state.drip;
    }

    el.initialBadge.textContent = state.initial === 0 ? '없음' : wonShort(state.initial);
    el.monthlyBadge.textContent = state.monthly === 0 ? '적립 없음' : wonShort(state.monthly);
    el.yearsBadge.textContent = state.years + '년';
    el.growthBadge.textContent = '연 ' + percent(state.growth);
    el.dividendBadge.textContent = '연 ' + percent(state.dividend);
    el.inflationBadge.textContent = '연 ' + percent(state.inflation);

    syncSegments('account', state.account);
    syncSegments('generalMode', state.generalMode);
    syncSegments('isaType', state.isaType);

    var help = {
      general: state.generalMode === 'overseas'
        ? '배당은 받을 때마다 15.4%, 매도 차익에는 양도소득세 22%(연 250만원 기본공제)를 뗍니다.'
        : '배당은 받을 때마다 15.4%를 떼고, 국내주식형 ETF 매매차익은 비과세입니다.',
      isa: '운용 중에는 배당·차익에 세금이 없고, 만기 때 순이익 ' +
        (state.isaType === 'seomin' ? '400만원' : '200만원') + ' 초과분에 9.9%만 냅니다.',
      pension: '운용 중 세금을 미루고, 수령할 때 운용수익에 연금소득세 ' +
        C.RATE.pensionTax[state.ageBand] + '%를 냅니다. 세액공제는 연 900만원 한도입니다.'
    };
    el.accountHelp.textContent = help[state.account];

    var isaSeg = $('#taxOptionBox .segmented[data-segment="isaType"]');
    var genSeg = $('#taxOptionBox .segmented[data-segment="generalMode"]');
    if (isaSeg) isaSeg.hidden = state.account !== 'isa';
    if (genSeg) genSeg.hidden = state.account !== 'general';
    el.taxOptionHint.textContent = state.account === 'isa'
      ? (state.isaType === 'seomin' ? 'ISA 서민형 · 비과세 400만' : 'ISA 일반형 · 비과세 200만')
      : state.account === 'pension'
        ? ('수령세 ' + C.RATE.pensionTax[state.ageBand] + '%')
        : (state.generalMode === 'overseas' ? '해외·채권형 · 양도세 22%' : '국내주식형 · 차익 비과세');
    el.taxOptionHelp.textContent = state.account === 'pension'
      ? '연금저축·IRP는 55세 이후 연금으로 받을 때 운용수익에만 세금이 붙습니다.'
      : state.account === 'isa'
        ? 'ISA는 만기(3년 이상) 유지가 조건입니다. 중간에 해지하면 비과세 혜택이 사라집니다.'
        : (state.generalMode === 'overseas'
          ? '해외·채권형 ETF는 매도 차익에 22% 양도소득세가 붙습니다(연 250만원 기본공제). 손익통산은 반영하지 않았습니다.'
          : '국내주식형 ETF는 매매차익이 비과세라 일반계좌에 담아도 매도 세금이 붙지 않습니다.');
  }

  function renderPlan() {
    var r = C.simulate(opts());

    el.qsBalance.textContent = wonShort(r.balance);
    el.qsPrincipal.textContent = wonShort(r.contributed);
    el.qsGain.textContent = wonShort(r.earnings);

    el.planResultLabel.textContent = state.years + '년 뒤 평가금액';
    el.planBalance.textContent = won(r.balance);
    el.planSub.textContent = '월 ' + wonShort(state.monthly) + ' × ' + state.years + '년 · 납입 원금 ' +
      wonShort(r.contributed) + (state.drip ? ' · 배당 재투자' : ' · 배당 현금 수령');
    el.planTier.textContent = '원금의 ' + ratioText(r.balanceMultiple);
    tier(el.planTier, r.balanceMultiple >= 3 ? 1 : r.balanceMultiple >= 2 ? 2 : 3);

    var share = r.balance > 0 ? (r.contributed / r.balance) * 100 : 100;
    el.splitPrincipal.style.width = clamp(share, 0, 100) + '%';
    el.splitGain.style.width = clamp(100 - share, 0, 100) + '%';
    el.splitPrincipalText.textContent = wonShort(r.contributed);
    el.splitGainText.textContent = wonShort(r.earnings);

    var rows = '';
    rows += row('납입 원금', won(r.contributed) + '원',
      '초기 ' + wonShort(state.initial) + ' + 월 ' + wonShort(state.monthly) + ' × ' + r.months + '개월');
    rows += row('가격 상승 수익', won(r.priceGain) + '원', '연 ' + percent(state.growth) + ' 복리');
    if (state.drip) {
      rows += row('배당 재투자 수익', won(r.reinvested) + '원',
        state.account === 'general' ? '15.4% 뗀 배당을 다시 매수' : '과세이연 상태로 재투자');
    } else {
      rows += row('받은 배당 현금', won(r.cash) + '원', '계좌 밖으로 수령 · 재투자 안 함');
    }
    if (state.account === 'general') {
      rows += row('배당소득세', '-' + won(r.dividendTax) + '원', '매년 15.4% 원천징수', 'is-dim');
    } else {
      rows += row('운용 중 세금', '0원', '과세이연 · 정산 때 한 번', 'is-dim');
    }
    if (r.settleTax > 0) {
      rows += row('정산 세금', '-' + won(r.settleTax) + '원', r.settleNote);
    }
    rows += row('세후 최종자산', won(r.finalNet) + '원', state.account === 'general' ? '평가금액 + 받은 배당' : '정산 세금 반영', 'total');
    rows += row('실질가치', won(r.realFinalNet) + '원', '물가 연 ' + percent(state.inflation) + ' 반영');
    el.planRows.innerHTML = rows;

    el.statPrincipalShare.textContent = percent(share, 0);
    el.statGain.textContent = wonShort(r.earnings);
    el.statMonthlyGross.textContent = wonShort(r.monthlyDividendGross);
    el.statMonthlyNet.textContent = wonShort(r.monthlyDividendNet);

    /* 목표 */
    var assetCell = el.goalAssetOut.parentNode;
    assetCell.classList.remove('is-done', 'is-miss');
    if (state.targetAsset <= 0) {
      el.goalAssetOut.textContent = '설정 안 함';
      el.goalAssetNote.textContent = '배당 현금흐름 탭에서 목표를 넣어 보세요';
    } else {
      el.goalAssetOut.textContent = wonShort(state.targetAsset);
      if (r.goalAssetYear !== null) {
        assetCell.classList.add('is-done');
        el.goalAssetNote.textContent = r.goalAssetYear === 0
          ? '이미 목표를 넘었습니다'
          : r.goalAssetYear + '년차에 달성 · ' + wonShort(r.rows[r.goalAssetYear - 1].balance);
      } else {
        assetCell.classList.add('is-miss');
        var needMonthly = C.requiredMonthly(opts(), state.targetAsset);
        el.goalAssetNote.textContent = state.years + '년 뒤 ' + wonShort(r.balance) + ' · ' +
          (needMonthly && needMonthly > state.monthly
            ? '월 ' + wonShort(needMonthly) + '이면 도달'
            : '목표에 못 미침');
      }
    }

    var divCell = el.goalDividendOut.parentNode;
    divCell.classList.remove('is-done', 'is-miss');
    if (state.targetMonthly <= 0) {
      el.goalDividendOut.textContent = '설정 안 함';
      el.goalDividendNote.textContent = '목표 월 배당을 넣어 보세요';
    } else {
      el.goalDividendOut.textContent = wonShort(state.targetMonthly);
      if (r.goalDividendYear !== null) {
        divCell.classList.add('is-done');
        el.goalDividendNote.textContent = r.goalDividendYear === 0
          ? '이미 목표를 넘었습니다'
          : r.goalDividendYear + '년차에 달성';
      } else {
        divCell.classList.add('is-miss');
        el.goalDividendNote.textContent = state.years + '년 뒤 ' + wonShort(r.monthlyDividendNet) +
          ' · 부족 ' + wonShort(Math.max(0, state.targetMonthly - r.monthlyDividendNet));
      }
    }

    /* 성장표 */
    el.growthTable.tBodies[0].innerHTML = r.rows.map(function (g) {
      return '<tr><th scope="row">' + g.year + '년</th>' +
        '<td>' + wonShort(g.contributed) + '</td>' +
        '<td>' + wonShort(g.balance) + '</td>' +
        '<td>' + wonShort(g.dividendGross) + '</td>' +
        '<td>' + wonShort(g.realBalance) + '</td></tr>';
    }).join('');
    el.growthTableHint.textContent = state.years + '년 · 매년 말 기준';
    el.growthRealNote.textContent = '연 ' + percent(state.inflation);

    /* 인사이트 */
    var lines = [];
    var gainShare = r.earnings / Math.max(1, r.balance) * 100;
    lines.push('납입 원금 <strong>' + wonShort(r.contributed) + '</strong>이 ' + state.years + '년 뒤 <strong>' +
      wonShort(r.balance) + '</strong>이 됩니다. 늘어난 ' + wonShort(r.earnings) + ' 중 ' +
      percent(gainShare, 0) + '가 복리 수익입니다.');
    if (state.drip && r.reinvested > 0) {
      lines.push('배당 재투자로 <strong>' + wonShort(r.reinvested) + '</strong>이 다시 굴러갔습니다. 재투자를 끄면 이만큼 줄어듭니다.');
    } else if (!state.drip && r.cash > 0) {
      lines.push('배당 <strong>' + wonShort(r.cash) + '</strong>을(를) 계좌 밖에서 받았습니다. 이 돈을 다시 넣으면 더 늘어납니다.');
    }
    if (state.account === 'general' && r.comprehensiveYear) {
      lines.push('<strong>' + r.comprehensiveYear + '년차</strong>에 연 배당이 2,000만원을 넘어 금융소득종합과세 대상이 됩니다. ISA·연금저축으로 옮기는 것을 검토해 보세요.');
    }
    if (state.targetAsset > 0 && r.goalAssetYear === null) {
      var needM = C.requiredMonthly(opts(), state.targetAsset);
      if (needM) lines.push('목표 ' + wonShort(state.targetAsset) + '에는 ' + state.years + '년으로 부족합니다. 월 적립을 <strong>' + wonShort(needM) + '</strong>으로 올리면 기간 안에 닿습니다.');
    }
    el.planInsight.innerHTML = lines.join(' ');
    el.planInsight.classList.toggle('is-warn', state.account === 'general' && !!r.comprehensiveYear);

    /* 기간별 표 */
    var horizon = C.horizonTable(opts());
    el.horizonTable.tBodies[0].innerHTML = horizon.map(function (h) {
      var now = h.years === state.years;
      return '<tr' + (now ? ' class="is-now"' : '') + '><th scope="row">' + h.years + '년</th>' +
        '<td>' + wonShort(h.contributed) + '</td>' +
        '<td>' + wonShort(h.balance) + '</td>' +
        '<td>' + ratioText(h.multiple) + '</td></tr>';
    }).join('');
  }

  function planShareText() {
    var r = C.simulate(opts());
    var lines = [
      'ETF 적립식 복리 계산 (모의 계산)',
      '· 초기 ' + won(r.initial) + '원 + 월 ' + won(state.monthly) + '원 × ' + state.years + '년',
      '· 주가 상승 연 ' + percent(state.growth) + ' · 배당 연 ' + percent(state.dividend) + ' · ' +
        (state.drip ? '배당 재투자' : '배당 현금') + ' · ' + C.ACCOUNT_LABEL[state.account],
      '· 납입 원금 ' + won(r.contributed) + '원',
      '· 평가금액 ' + won(r.balance) + '원 (원금의 ' + ratioText(r.balanceMultiple) + ')',
      '· 세후 최종자산 ' + won(r.finalNet) + '원',
      '· 예상 월 배당 ' + won(r.monthlyDividendNet) + '원 (세후)'
    ];
    var url = shareUrl();
    if (url) lines.push('', 'ETF 복리 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 배당 현금흐름 ────────────────────────────────────── */
  function syncIncomeForm(skipInputs) {
    if (!skipInputs) {
      el.inTargetMonthly.value = String(Math.round(state.targetMonthly));
      el.inTargetAsset.value = String(Math.round(state.targetAsset));
    }
    el.targetMonthlyBadge.textContent = state.targetMonthly === 0 ? '없음' : wonShort(state.targetMonthly);
    el.targetAssetBadge.textContent = state.targetAsset === 0 ? '없음' : wonShort(state.targetAsset);

    el.incomePlanReadout.textContent = '월 ' + wonShort(state.monthly) + ' · ' + state.years +
      '년 · 배당 ' + percent(state.dividend);
    el.incomeAccountReadout.textContent = C.ACCOUNT_LABEL[state.account] + (state.drip ? ' · 재투자' : ' · 현금 수령');
  }

  function renderIncome() {
    var plan = C.incomePlan(opts());
    var r = plan.result;

    el.divMonthlyLabel.textContent = state.years + '년 뒤 예상 월 배당 (세후)';
    el.divMonthly.textContent = won(r.monthlyDividendNet);
    el.divMonthlySub.textContent = '평가금액 ' + wonShort(r.balance) + ' · 배당 ' + percent(state.dividend) +
      ' · ' + C.ACCOUNT_LABEL[state.account] + (plan.taxPct > 0 ? ' ' + percent(plan.taxPct) + ' 차감' : ' 운용 중 비과세');
    var reachPct = state.targetMonthly > 0 ? (r.monthlyDividendNet / state.targetMonthly) * 100 : 100;
    el.divTier.textContent = '목표의 ' + percent(reachPct, 0);
    tier(el.divTier, reachPct >= 100 ? 1 : reachPct >= 50 ? 2 : 3);

    var rows = '';
    rows += row('월 배당 (세전)', won(r.monthlyDividendGross) + '원', '평가금액 × 배당률 ÷ 12');
    if (plan.taxPct > 0) {
      rows += row('배당소득세', '-' + won(r.monthlyDividendGross - r.monthlyDividendNet) + '원',
        percent(plan.taxPct) + ' 차감', 'is-dim');
    } else {
      rows += row('운용 중 세금', '0원', 'ISA 과세이연 · 만기 정산', 'is-dim');
    }
    rows += row('월 배당 (세후)', won(r.monthlyDividendNet) + '원', '통장에 들어오는 금액', 'total');
    rows += row('연 배당 (세후)', won(r.annualDividendNet) + '원', '월 배당 × 12');
    rows += row('인출률', percent(plan.withdrawalRate, 1), '세후 자산 대비 연 배당 비중');
    el.divRows.innerHTML = rows;

    el.statTarget.textContent = wonShort(state.targetMonthly);
    el.statGap.textContent = plan.gap > 0 ? wonShort(plan.gap) : '달성';
    el.statAchieved.textContent = plan.achievedYear !== null
      ? (plan.achievedYear === 0 ? '이미 달성' : plan.achievedYear + '년차')
      : state.years + '년 내 미달';
    el.statNeededCap.textContent = plan.needed === null ? '-' : wonShort(plan.needed);

    var lines = [];
    if (state.targetMonthly <= 0) {
      lines.push('목표 월 배당을 넣으면 필요한 자산과 달성 연차를 계산합니다.');
    } else if (plan.achievedYear !== null) {
      lines.push('지금 계획이면 <strong>' + (plan.achievedYear === 0 ? '이미' : plan.achievedYear + '년차에') +
        ' 목표 월 ' + wonShort(state.targetMonthly) + '</strong>을 넘습니다. 배당률 ' + percent(state.dividend) +
        ' 기준으로 <strong>' + wonShort(plan.needed) + '</strong>의 자산이 필요합니다.');
    } else {
      lines.push('지금 계획으로는 ' + state.years + '년 뒤 월 배당이 <strong>' + wonShort(r.monthlyDividendNet) +
        '</strong>으로, 목표보다 ' + wonShort(Math.max(0, plan.gap)) + ' 부족합니다.');
      lines.push('배당률 ' + percent(state.dividend) + ' 기준 목표에 필요한 자산은 <strong>' +
        wonShort(plan.needed) + '</strong>이고, 지금 조건에서 20년 안에 닿으려면 월 적립을 약 <strong>' +
        wonShort(plan.neededMonthly) + '</strong>으로 늘려야 합니다.');
    }
    if (plan.targetWithdrawalRate > 4 && state.targetMonthly > 0) {
      lines.push('목표액을 지금 자산에서 꺼내 쓰는 셈이면 인출률이 ' + percent(plan.targetWithdrawalRate, 1) +
        '로 4% 규칙을 넘습니다. 배당이 줄면 생활비가 흔들릴 수 있으니 자산을 더 키우거나 목표를 낮추는 편이 안전합니다.');
    }
    el.divInsight.innerHTML = lines.join(' ');
    el.divInsight.classList.toggle('is-warn', plan.targetWithdrawalRate > 4 && state.targetMonthly > 0);

    var table = C.targetTable(opts());
    el.targetTable.tBodies[0].innerHTML = table.map(function (t) {
      return '<tr' + (t.target === state.targetMonthly ? ' class="is-now"' : '') +
        '><th scope="row">' + wonShort(t.target) + '</th>' +
        '<td>' + (t.needed === null ? '-' : wonShort(t.needed)) + '</td>' +
        '<td>' + (t.reach ? (t.year === 0 ? '이미' : t.year + '년차') : '미달') + '</td></tr>';
    }).join('');
  }

  function incomeShareText() {
    var plan = C.incomePlan(opts());
    var r = plan.result;
    var lines = [
      'ETF 적립식 배당 현금흐름 (모의 계산)',
      '· 월 ' + won(state.monthly) + '원 × ' + state.years + '년 · ' + C.ACCOUNT_LABEL[state.account],
      '· ' + state.years + '년 뒤 월 배당 ' + won(r.monthlyDividendNet) + '원 (세후)',
      '· 목표 월 배당 ' + won(state.targetMonthly) + '원 → ' +
        (plan.achievedYear !== null ? (plan.achievedYear === 0 ? '이미 달성' : plan.achievedYear + '년차 달성') : '기간 내 미달'),
      '· 목표에 필요한 자산 ' + (plan.needed === null ? '-' : won(plan.needed) + '원')
    ];
    var url = shareUrl();
    if (url) lines.push('', 'ETF 복리 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 계좌 비교 ────────────────────────────────────────── */
  function syncCompareForm(skipInputs) {
    if (!skipInputs) el.inSalary.value = String(Math.round(state.salary));
    el.salaryBadge.textContent = wonShort(state.salary);
    syncSegments('generalMode', state.generalMode);
    syncSegments('isaType', state.isaType);
    syncSegments('age', state.ageBand);

    el.comparePlanReadout.textContent = '월 ' + wonShort(state.monthly) + ' · ' + state.years +
      '년 · 배당 ' + percent(state.dividend) + (state.drip ? ' · 재투자' : ' · 현금');
    el.compareRateReadout.textContent = '주가 ' + percent(state.growth) + ' · 물가 ' + percent(state.inflation);
  }

  function taxTotal(r) { return r.dividendTax + r.settleTax; }

  function renderCompare() {
    var c = C.compare(opts());
    var bestLabel = C.ACCOUNT_LABEL[c.best];
    var diff = c.list.filter(function (it) { return it.key === c.best; })[0].r.finalNet - c.general.finalNet;

    el.cmpResultLabel.textContent = '세후 최종자산이 가장 큰 계좌';
    el.cmpBest.textContent = bestLabel;
    el.cmpSub.textContent = c.best === 'general'
      ? '일반계좌가 ' + (c.iso.isa < 0 && c.iso.pension < 0 ? '가장 유리합니다' : '기준입니다')
      : C.ACCOUNT_LABEL.general + '보다 ' + wonShort(Math.abs(diff)) + ' 더 많습니다';
    el.cmpTier.textContent = bestLabel + ' 유리';
    tier(el.cmpTier, 1);

    var rows = '';
    c.list.forEach(function (it) {
      var r = it.r;
      var gap = r.finalNet - c.general.finalNet;
      rows += row(it.label, won(r.finalNet) + '원',
        it.key === 'general'
          ? '배당세 ' + wonShort(r.dividendTax) + (r.settleTax > 0 ? ' · 매도세 ' + wonShort(r.settleTax) : ' · 매도세 없음')
          : (gap >= 0 ? '일반계좌 +' + wonShort(gap) : '일반계좌 ' + wonShort(gap)),
        it.key === c.best ? 'total' : '');
    });
    rows += row('연금 세액공제 (참고)', won(c.credit) + '원/년',
      '총급여 ' + wonShort(state.salary) + ' · ' + percent(c.creditRate) + ' · ' + state.years + '년 누적 ' + wonShort(c.creditTotal));
    el.cmpRows.innerHTML = rows;

    el.statGenTax.textContent = wonShort(taxTotal(c.general));
    el.statIsaTax.textContent = wonShort(taxTotal(c.isa));
    el.statPenTax.textContent = wonShort(taxTotal(c.pension));
    el.statCredit.textContent = wonShort(c.credit);

    var lines = [];
    lines.push('같은 <strong>' + wonShort(c.general.contributed) + '</strong>을 넣었을 때 세후 자산은 ' +
      c.list.map(function (it) { return it.label + ' ' + wonShort(it.r.finalNet); }).join(', ') + '입니다.');
    if (c.best === 'isa') {
      lines.push('ISA는 순이익 ' + (state.isaType === 'seomin' ? '400만원' : '200만원') + '까지 비과세이고 초과분만 9.9%라, 배당·차익이 큰 해외·채권형 ETF에서 유리합니다.');
    } else if (c.best === 'general' && state.generalMode === 'domestic') {
      lines.push('국내주식형 ETF는 일반계좌에서도 매매차익이 비과세입니다. ISA는 순이익 ' +
        (state.isaType === 'seomin' ? '400만원' : '200만원') + '을 넘는 부분에 9.9%를 매기므로, 배당이 적고 차익이 큰 국내주식형이라면 일반계좌가 더 남을 수 있습니다.');
    } else if (c.best === 'pension') {
      lines.push('연금저축은 운용 중 세금 없이 굴리고 수령할 때 운용수익의 ' +
        C.RATE.pensionTax[state.ageBand] + '%만 냅니다. 여기에 세액공제 연 <strong>' + wonShort(c.credit) + '</strong>이 더해집니다.');
    }
    if (c.iso.isa < 0 && state.generalMode === 'domestic') {
      lines.push('이 조건에서는 ISA 세후 자산이 일반계좌보다 적습니다. 국내주식형 ETF는 일반계좌에서도 매매차익이 비과세라, ISA가 순이익 ' +
        (state.isaType === 'seomin' ? '400만원' : '200만원') + ' 초과분에 9.9%를 매기는 만큼 불리해질 수 있습니다.');
    }
    if (state.generalMode === 'overseas') {
      lines.push('일반계좌는 해외·채권형 ETF 매도차익에 22% 양도소득세(연 250만원 기본공제)가 붙습니다. 국내주식형이면 이 세금이 없어 일반계좌가 더 유리해질 수 있습니다.');
    }
    if (c.warnings.isaAnnual) lines.push('같은 금액을 ISA에 넣으려면 연 납입한도(2,000만원)를 넘습니다. 초과분은 ISA에 넣을 수 없습니다.');
    if (c.warnings.isaTotal) lines.push('같은 금액을 ISA에 넣으려면 총 납입한도(1억원)를 넘습니다. 초과분은 ISA 밖에 두어야 합니다.');
    if (c.warnings.pensionAnnual) lines.push('월 납입이 연금저축 연 납입한도(1,800만원)를 넘습니다. 초과분은 세액공제 대상이 아닙니다.');
    if (c.warnings.pensionPrivate) lines.push('은퇴 후 연금 수령액이 1,500만원을 넘으면 사적연금 종합과세 대상이 될 수 있습니다.');
    if (c.general.comprehensiveYear) lines.push('일반계좌는 <strong>' + c.general.comprehensiveYear + '년차</strong>에 배당이 2,000만원을 넘어 금융소득종합과세 대상이 됩니다.');
    el.cmpInsight.innerHTML = lines.join(' ');
    el.cmpInsight.classList.toggle('is-warn', !!c.general.comprehensiveYear);

    el.compareTable.tBodies[0].innerHTML = c.list.map(function (it) {
      var r = it.r;
      return '<tr' + (it.key === c.best ? ' class="is-now"' : '') + '><th scope="row">' + it.label + '</th>' +
        '<td>' + wonShort(r.balance) + '</td>' +
        '<td>' + wonShort(taxTotal(r)) + '</td>' +
        '<td>' + wonShort(r.finalNet) + '</td>' +
        '<td>' + wonShort(r.monthlyDividendNet) + '</td></tr>';
    }).join('');
    el.creditNote.textContent = wonShort(c.credit);

    /* 한도 박스 */
    var capRows = [];
    var isaAnnualNow = state.monthly * 12;
    capRows.push(['ISA 연 납입한도 2,000만원', isaAnnualNow, C.RATE.isaAnnualCap]);
    capRows.push(['ISA 총 납입한도 1억원', c.general.contributed, C.RATE.isaTotalCap]);
    capRows.push(['연금저축 연 납입한도 1,800만원', isaAnnualNow, C.RATE.pensionAnnualCap]);
    var isaOver = capRows[0][1] > capRows[0][2] || capRows[1][1] > capRows[1][2];
    var pensionOver = capRows[2][1] > capRows[2][2];
    var over = state.account === 'isa' ? isaOver : state.account === 'pension' ? pensionOver : isaOver;
    el.capStatus.textContent = state.account === 'general'
      ? (isaOver ? 'ISA로는 초과' : '한도 안')
      : (over ? '한도 초과' : '한도 안');
    el.capRows.innerHTML = capRows.map(function (row) {
      var isOver = row[1] > row[2];
      return '<div class="cap-row' + (isOver ? ' is-min' : '') + '"><span>' + row[0] + '</span><b>' +
        wonShort(row[1]) + ' / ' + wonShort(row[2]) + (isOver ? ' · 초과' : '') + '</b></div>';
    }).join('');

  }

  function compareShareText() {
    var c = C.compare(opts());
    var lines = [
      'ETF 계좌별 세후 자산 비교 (모의 계산)',
      '· 월 ' + won(state.monthly) + '원 × ' + state.years + '년 · 주가 ' + percent(state.growth) + ' · 배당 ' + percent(state.dividend),
      '· 일반계좌 ' + won(c.general.finalNet) + '원 (세금 ' + won(taxTotal(c.general)) + '원)',
      '· ISA ' + won(c.isa.finalNet) + '원 (세금 ' + won(taxTotal(c.isa)) + '원)',
      '· 연금저축 ' + won(c.pension.finalNet) + '원 (세금 ' + won(taxTotal(c.pension)) + '원)',
      '· 가장 유리: ' + C.ACCOUNT_LABEL[c.best] + ' · 연금 세액공제 ' + won(c.credit) + '원/년'
    ];
    var url = shareUrl();
    if (url) lines.push('', 'ETF 복리 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 복사·토스트 ─────────────────────────────────────── */
  function shareUrl() {
    return (CFG.siteUrl || '').replace(/\/$/, '') + '/';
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
    el.promoHeading.textContent = coupang.heading || '적립 전에 장보기부터';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '📈') + '</span>' +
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
    var f = FIELDS[key];
    if (!f) return;
    var v = parseFloat(value);
    if (!isFinite(v)) v = 0;
    v = clamp(v, f.min, f.max);
    if (f.int) v = Math.round(v);
    state[key] = v;
    refresh();
  }

  function bindNumberInputs() {
    var map = {
      initial: 'inInitial',
      monthly: 'inMonthly',
      years: 'inYears',
      growth: 'inGrowth',
      dividend: 'inDividend',
      inflation: 'inInflation',
      salary: 'inSalary',
      targetAsset: 'inTargetAsset',
      targetMonthly: 'inTargetMonthly'
    };
    Object.keys(map).forEach(function (key) {
      var input = el[map[key]];
      if (!input) return;
      var f = FIELDS[key];
      input.addEventListener('input', function () {
        var v = parseFloat(pkRawNum(input.value));
        if (!isFinite(v)) v = 0;
        state[key] = clamp(v, f.min, f.max);
        refresh();
      });
      input.addEventListener('change', function () {
        var v = parseFloat(pkRawNum(input.value));
        if (!isFinite(v)) v = f.min;
        state[key] = f.int ? Math.round(clamp(v, f.min, f.max)) : clamp(v, f.min, f.max);
        input.value = String(state[key]);
        refresh();
      });
    });
  }

  function bindChips() {
    var chips = {
      initial: 'initial',
      monthly: 'monthly',
      years: 'years',
      growth: 'growth',
      dividend: 'dividend',
      inflation: 'inflation',
      salary: 'salary',
      'target-monthly': 'targetMonthly',
      'target-asset': 'targetAsset'
    };
    Object.keys(chips).forEach(function (attr) {
      var key = chips[attr];
      $$('.chips [data-' + attr + ']').forEach(function (b) {
        b.addEventListener('click', function () {
          setField(key, b.getAttribute('data-' + attr));
          syncInputValue(key);
          syncChips(attr, state[key]);
        });
      });
    });
  }

  function syncInputValue(key) {
    var map = {
      initial: el.inInitial,
      monthly: el.inMonthly,
      years: el.inYears,
      growth: el.inGrowth,
      dividend: el.inDividend,
      inflation: el.inInflation,
      salary: el.inSalary,
      targetAsset: el.inTargetAsset,
      targetMonthly: el.inTargetMonthly
    };
    var input = map[key];
    if (input) input.value = String(state[key]);
  }

  function bindSegments() {
    $$('.segmented[data-segment="account"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.account = b.getAttribute('data-value');
        refresh();
      });
    });
    $$('.segmented[data-segment="generalMode"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.generalMode = b.getAttribute('data-value');
        refresh();
      });
    });
    $$('.segmented[data-segment="isaType"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.isaType = b.getAttribute('data-value');
        refresh();
      });
    });
    $$('.segmented[data-segment="age"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.ageBand = b.getAttribute('data-value');
        refresh();
      });
    });
    el.inDrip.addEventListener('change', function () {
      state.drip = !!el.inDrip.checked;
      refresh();
    });
  }

  function bindActions() {
    el.sharePlan.addEventListener('click', function () { doShare(planShareText()); });
    el.shareIncome.addEventListener('click', function () { doShare(incomeShareText()); });
    el.shareCompare.addEventListener('click', function () { doShare(compareShareText()); });
    el.incomeEdit.addEventListener('click', function () {
      setTab('plan');
      el.inMonthly.focus();
    });
  }

  function refresh() {
    syncChips('initial', state.initial);
    syncChips('monthly', state.monthly);
    syncChips('years', state.years);
    syncChips('growth', state.growth);
    syncChips('dividend', state.dividend);
    syncChips('inflation', state.inflation);
    syncChips('salary', state.salary);
    syncChips('target-monthly', state.targetMonthly);
    syncChips('target-asset', state.targetAsset);
    syncPlanForm(true);
    renderPlan();
    syncIncomeForm(true);
    renderIncome();
    syncCompareForm(true);
    renderCompare();
    saveState();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    syncPlanForm();
    syncIncomeForm();
    syncCompareForm();
    bindNumberInputs();
    bindChips();
    bindSegments();
    bindActions();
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
