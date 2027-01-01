/*!
 * app.js — 2027 배당소득세 · 금융소득종합과세 · 건보료 계산기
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

  var C = window.DivTaxCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'dvt.state.v1';
  var THEME_KEY = 'dvt.theme';
  var TABS = ['tax', 'health', 'saving'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 3억 5,000만원 · 2,400만원 · 85만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return sign + eok + '억원';
      return sign + eok + '억 ' + (man >= 10000
        ? nf.format(Math.round(man / 10000)) + '억 ' + nf.format(man % 10000) + '만원'
        : nf.format(man) + '만원');
    }
    if (n >= 10000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    return sign + nf.format(n) + '원';
  }

  function percent(v, digits) {
    var d = digits === undefined ? 1 : digits;
    var n = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    return (n % 1 === 0 ? n.toFixed(0) : n.toFixed(d)) + '%';
  }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'tax',
    fin: { domestic: 12000000, foreign: 5000000, interest: 5000000 },
    other: { type: 'earned', amount: 50000000, persons: 1 },
    mode: 'employee',
    isa: 'general',
    pension: 9000000,
    age: '55'
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.fin && typeof raw.fin === 'object') {
      ['domestic', 'foreign', 'interest'].forEach(function (k) {
        var v = parseFloat(raw.fin[k]);
        if (isFinite(v) && v >= 0) state.fin[k] = v;
      });
    }
    if (raw.other && typeof raw.other === 'object') {
      if (C.OTHER_TYPE_LABEL[raw.other.type]) state.other.type = raw.other.type;
      var a = parseFloat(raw.other.amount);
      if (isFinite(a) && a >= 0) state.other.amount = a;
      var p = parseInt(raw.other.persons, 10);
      if (isFinite(p) && p >= 1 && p <= 10) state.other.persons = p;
    }
    if (raw.mode === 'employee' || raw.mode === 'dependent') state.mode = raw.mode;
    if (raw.isa === 'general' || raw.isa === 'seomin') state.isa = raw.isa;
    var pen = parseFloat(raw.pension);
    if (isFinite(pen) && pen >= 0) state.pension = clamp(pen, 0, C.RATE.pensionCap);
    if (C.PENSION_DRAW[String(raw.age)]) state.age = String(raw.age);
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
      domestic: state.fin.domestic,
      foreign: state.fin.foreign,
      interest: state.fin.interest,
      otherType: state.other.type,
      otherAmount: state.other.amount,
      persons: state.other.persons,
      mode: state.mode,
      isa: state.isa,
      pensionPay: state.pension,
      ageBand: state.age
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
    }
    return base;
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabTax = $('#tabTax');
    el.tabHealth = $('#tabHealth');
    el.tabSaving = $('#tabSaving');
    el.panelTax = $('#panelTax');
    el.panelHealth = $('#panelHealth');
    el.panelSaving = $('#panelSaving');

    el.inDomestic = $('#inDomestic');
    el.inForeign = $('#inForeign');
    el.inInterest = $('#inInterest');
    el.domesticBadge = $('#domesticBadge');
    el.foreignBadge = $('#foreignBadge');
    el.interestBadge = $('#interestBadge');
    el.qsTotal = $('#qsTotal');
    el.qsTax = $('#qsTax');
    el.qsNet = $('#qsNet');

    el.otherAmountField = $('#otherAmountField');
    el.inOtherAmount = $('#inOtherAmount');
    el.otherAmountLabel = $('#otherAmountLabel');
    el.otherAmountBadge = $('#otherAmountBadge');
    el.otherAmountUnit = $('#otherAmountUnit');
    el.otherAmountChips = $('#otherAmountChips');
    el.otherAmountHelp = $('#otherAmountHelp');
    el.deductionBox = $('#deductionBox');
    el.personsHint = $('#personsHint');
    el.personsOutput = $('#personsOutput');
    el.personsMinus = $('#personsMinus');
    el.personsPlus = $('#personsPlus');

    el.taxAmount = $('#taxAmount');
    el.taxResultLabel = $('#taxResultLabel');
    el.taxSub = $('#taxSub');
    el.taxTier = $('#taxTier');
    el.taxRows = $('#taxRows');
    el.statFinancial = $('#statFinancial');
    el.statWithheld = $('#statWithheld');
    el.statExtra = $('#statExtra');
    el.statNet = $('#statNet');
    el.taxInsight = $('#taxInsight');
    el.taxTable = $('#taxTable');
    el.shareTax = $('#shareTax');

    el.healthFinReadout = $('#healthFinReadout');
    el.healthEdit = $('#healthEdit');
    el.modeHelp = $('#modeHelp');
    el.healthResultLabel = $('#healthResultLabel');
    el.healthAmount = $('#healthAmount');
    el.healthUnit = $('#healthUnit');
    el.healthSub = $('#healthSub');
    el.healthTier = $('#healthTier');
    el.healthRows = $('#healthRows');
    el.statOutside = $('#statOutside');
    el.statBase = $('#statBase');
    el.statMonthly = $('#statMonthly');
    el.statAnnual = $('#statAnnual');
    el.healthInsight = $('#healthInsight');
    el.dependentChecks = $('#dependentChecks');
    el.healthTable = $('#healthTable');
    el.shareHealth = $('#shareHealth');

    el.savingFinReadout = $('#savingFinReadout');
    el.savingEdit = $('#savingEdit');
    el.inPension = $('#inPension');
    el.pensionBadge = $('#pensionBadge');
    el.savingResultLabel = $('#savingResultLabel');
    el.savingAmount = $('#savingAmount');
    el.savingSub = $('#savingSub');
    el.savingTier = $('#savingTier');
    el.savingRows = $('#savingRows');
    el.statGeneralTax = $('#statGeneralTax');
    el.statGeneralHealth = $('#statGeneralHealth');
    el.statIsaTax = $('#statIsaTax');
    el.statPensionCredit = $('#statPensionCredit');
    el.savingInsight = $('#savingInsight');
    el.savingTable = $('#savingTable');
    el.shareSaving = $('#shareSaving');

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
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'tax';
    var map = {
      tax: [el.tabTax, el.panelTax],
      health: [el.tabHealth, el.panelHealth],
      saving: [el.tabSaving, el.panelSaving]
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
    el.tabTax.addEventListener('click', function () { setTab('tax'); });
    el.tabHealth.addEventListener('click', function () { setTab('health'); });
    el.tabSaving.addEventListener('click', function () { setTab('saving'); });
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
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'tax');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(segment, active) {
    $$('.segmented[data-segment="' + segment + '"] button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-value') === active);
    });
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-' + attr)) === Number(value));
    });
  }

  /* ── 탭 1: 배당소득세 ────────────────────────────────── */
  function syncTaxForm() {
    el.inDomestic.value = String(Math.round(state.fin.domestic));
    el.inForeign.value = String(Math.round(state.fin.foreign));
    el.inInterest.value = String(Math.round(state.fin.interest));
    el.domesticBadge.textContent = wonShort(state.fin.domestic);
    el.foreignBadge.textContent = wonShort(state.fin.foreign);
    el.interestBadge.textContent = wonShort(state.fin.interest);

    syncSegments('other', state.other.type);
    var earned = state.other.type === 'earned';
    var business = state.other.type === 'business';
    el.otherAmountField.hidden = state.other.type === 'none';
    if (earned) {
      el.otherAmountLabel.textContent = '연간 총급여';
      el.otherAmountUnit.textContent = '원 / 년';
      el.otherAmountHelp.innerHTML = '근로소득공제와 국민연금보험료만 뺀 <strong>간이 추정</strong>입니다. 실제 과세표준은 특별소득공제·세액공제에 따라 더 낮아집니다.';
    } else if (business) {
      el.otherAmountLabel.textContent = '연간 사업소득금액';
      el.otherAmountUnit.textContent = '원 / 년';
      el.otherAmountHelp.innerHTML = '매출이 아니라 <strong>필요경비를 뺀 소득금액</strong>입니다. 종합소득공제는 기본공제만 반영했습니다.';
    }
    el.inOtherAmount.value = String(Math.round(state.other.amount));
    el.otherAmountBadge.textContent = wonShort(state.other.amount);
    syncChips('other', state.other.amount);

    el.personsOutput.textContent = state.other.persons + '명';
    el.personsHint.textContent = state.other.persons + '명';
    el.personsMinus.disabled = state.other.persons <= 1;
    el.personsPlus.disabled = state.other.persons >= 10;
  }

  function renderTax() {
    var t = C.tax(opts());
    var fin = t.financial.total;

    el.qsTotal.textContent = wonShort(fin);
    el.qsTax.textContent = wonShort(t.burden);
    el.qsNet.textContent = wonShort(t.net);

    el.taxAmount.textContent = won(t.burden);
    el.taxResultLabel.textContent = '배당·이자에 붙는 세금 (연)';
    el.taxSub.textContent = '금융소득 ' + wonShort(fin) +
      (t.other.type === 'none' ? ' · 다른 소득 없음'
        : ' · ' + (t.other.type === 'earned' ? '근로 총급여 ' : '사업소득 ') + wonShort(t.other.gross));

    if (fin <= 0) {
      el.taxTier.textContent = '금액을 넣어 주세요';
      el.taxTier.setAttribute('data-tier', '2');
    } else if (t.comprehensive) {
      el.taxTier.textContent = '종합과세 대상';
      el.taxTier.setAttribute('data-tier', '3');
    } else {
      el.taxTier.textContent = '15.4%로 종결';
      el.taxTier.setAttribute('data-tier', '1');
    }

    var rows = '';
    if (t.financial.domestic > 0) {
      rows += row('국내 배당 ' + wonShort(t.financial.domestic), won(t.withheld.domestic) + '원', '15.4% 원천징수');
    }
    if (t.financial.foreign > 0) {
      rows += row('해외 배당 ' + wonShort(t.financial.foreign), won(t.withheld.foreignUs + t.withheld.foreignKr) + '원',
        '미국 15% + 국내 0.4%');
    }
    if (t.financial.interest > 0) {
      rows += row('예적금 이자 ' + wonShort(t.financial.interest), won(t.withheld.interest) + '원', '15.4% 원천징수');
    }
    rows += row('원천징수 합계', won(t.withheld.total) + '원', '이미 떼인 세금', 'is-dim');
    rows += row(t.comprehensive ? '종합소득세 추가 (5월)' : '종합소득세 추가', won(t.extra) + '원',
      t.comprehensive
        ? (t.assess.method === 'combined' ? '① 합산 방식 적용' : '② 분리 방식 적용')
        : '2,000만원 이하 · 추가 없음');
    rows += row('연간 총부담', won(t.burden) + '원', '실효세율 ' + percent(t.effectiveRate), 'total');
    el.taxRows.innerHTML = rows;

    el.statFinancial.textContent = wonShort(fin);
    el.statWithheld.textContent = won(t.withheld.total) + '원';
    el.statExtra.textContent = won(t.extra) + '원';
    el.statNet.textContent = won(t.net) + '원';

    var lines = [];
    if (fin <= 0) {
      lines.push('배당이나 이자를 넣으면 세금이 계산됩니다. 국내 배당 1,000만원이면 <strong>154만원</strong>을 떼고 846만원을 받습니다.');
    } else if (!t.comprehensive) {
      lines.push('금융소득 <strong>' + wonShort(fin) + '</strong>은 종합과세 기준(2,000만원) 이하라 15.4% 원천징수로 끝납니다. ' +
        '기준까지 <strong>' + wonShort(t.room) + '</strong> 남았습니다.');
    } else {
      lines.push('금융소득이 2,000만원을 넘어 종합과세 대상입니다. 2,000만원까지는 15.4%로 계산하고, 넘는 <strong>' +
        wonShort(t.over) + '</strong>에 다른 소득과 합친 누진세율이 붙습니다. 두 계산 방식 중 큰 금액(' +
        (t.assess.method === 'combined' ? '① 합산' : '② 분리') + ')을 적용한 결과 ' +
        (t.extra > 0
          ? '5월에 <strong>' + won(t.extra) + '원</strong>을 더 냅니다.'
          : '추가로 낼 세금은 없습니다. 이미 원천징수된 15.4%로 끝나고, 5월에는 신고만 하면 됩니다.')
      );
    }
    if (t.financial.foreign > 0) {
      lines.push('해외 배당은 국내에서 원천징수되지 않아 <strong>2,000만원 이하라도 5월에 신고</strong>해야 합니다. 외국납부세액공제를 반영하면 실제 부담은 15% 안팎이 될 수 있습니다.');
    }
    if (fin > 0) {
      lines.push('배당을 100만원 더 받으면 세금이 약 <strong>' + won(1000000 * t.marginalRate / 100) + '원(' +
        percent(t.marginalRate) + ')</strong> 늘어납니다.');
    }
    el.taxInsight.innerHTML = lines.join(' ');

    var table = C.taxTable(opts());
    el.taxTable.tBodies[0].innerHTML = table.map(function (r) {
      var near = Math.abs(r.level - fin) <= 1000000;
      return '<tr' + (near ? ' class="is-now"' : '') + '><th scope="row">' + wonShort(r.level) + '</th>' +
        '<td>' + won(r.burden) + '원</td>' +
        '<td>' + won(r.extra) + '원</td>' +
        '<td>' + percent(r.rate) + '</td></tr>';
    }).join('');
  }

  function taxShareText() {
    var t = C.tax(opts());
    var lines = [
      '2027 배당소득세 계산 (모의 계산)',
      '· 국내 배당 ' + won(t.financial.domestic) + '원 · 해외 배당 ' + won(t.financial.foreign) +
        '원 · 이자 ' + won(t.financial.interest) + '원',
      '· 금융소득 합계 ' + won(t.financial.total) + '원' + (t.comprehensive ? ' (종합과세 대상)' : ' (15.4% 종결)'),
      '· 원천징수 ' + won(t.withheld.total) + '원 + 5월 추가 ' + won(t.extra) + '원',
      '· 연간 세부담 ' + won(t.burden) + '원 · 세후 ' + won(t.net) + '원'
    ];
    var url = shareUrl();
    if (url) lines.push('', '배당소득세·건보료 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 탭 2: 건보료·피부양자 ───────────────────────────── */
  function syncHealthForm() {
    syncSegments('mode', state.mode);
    el.modeHelp.textContent = state.mode === 'dependent'
      ? '배우자·부모의 직장가입자에 얹혀 있는 경우입니다. 소득 합계가 연 2,000만원을 넘으면 자격이 사라집니다.'
      : '직장가입자는 월급(보수)과 별도로, 월급 외 소득이 연 2,000만원을 넘는 부분에 보험료가 매월 더 붙습니다.';
  }

  function renderHealth() {
    var h = C.health(opts());
    var fin = h.financial;

    el.healthFinReadout.textContent = wonShort(fin);

    if (state.mode === 'dependent') {
      var d = h.dependent;
      el.healthResultLabel.textContent = '피부양자 자격';
      el.healthAmount.classList.add('result-amount--text');
      el.healthAmount.textContent = d.eligible ? '유지' : '탈락';
      el.healthUnit.hidden = true;
      el.healthSub.textContent = '소득 합계 ' + wonShort(d.incomeSum) + ' · 기준 2,000만원';
      el.healthTier.textContent = d.eligible ? '자격 유지' : '자격 상실';
      el.healthTier.setAttribute('data-tier', d.eligible ? '1' : '3');

      var rows = '';
      rows += row('소득 합계', wonShort(d.incomeSum), '이자·배당은 전액 합산');
      if (h.business > 0) {
        rows += row('그중 사업소득', wonShort(h.business), '사업자등록 여부도 함께 봅니다');
      }
      rows += row('기준 2,000만원', wonShort(d.room >= 0 ? d.room : -d.over) + (d.room >= 0 ? ' 여유' : ' 초과'),
        d.room >= 0 ? '아직 자격이 남아 있습니다' : '2,000만원을 넘었습니다');
      rows += row('판정', d.eligible ? '피부양자 유지' : '지역가입자 전환',
        d.eligible ? '보험료 부담 없음' : '다음 달부터 지역가입자로 부과');
      if (!d.eligible) {
        rows += row('지역가입자 소득분 (월)', won(d.regional.health) + '원', '건강보험료 ' + C.RATE.health + '% · 재산 제외');
        rows += row('장기요양 포함 (월)', won(d.regional.monthly) + '원', '1년 ' + won(d.regional.annual) + '원', 'is-dim');
        rows += row('1년 부담', won(d.regional.annual) + '원', '재산분은 별도', 'total');
      } else {
        rows += row('자격을 잃는다면 (월)', won(d.regional.monthly) + '원', '지역가입자 소득분 · 재산 제외', 'is-dim');
        rows += row('넘으면 1년에', won(d.regional.annual) + '원', '보험료가 새로 생깁니다', 'total');
      }
      el.healthRows.innerHTML = rows;

      el.statOutside.textContent = wonShort(h.outside);
      el.statBase.textContent = d.eligible ? wonShort(d.room) + ' 여유' : wonShort(d.over) + ' 초과';
      el.statMonthly.textContent = d.eligible ? '0원' : won(d.regional.monthly) + '원';
      el.statAnnual.textContent = d.eligible ? '0원' : won(d.regional.annual) + '원';

      var checks = '';
      checks += '<div class="elig-item ' + (d.eligible ? 'is-pass' : 'is-fail') + '">' +
        '<span class="elig-mark" aria-hidden="true">' + (d.eligible ? '✓' : '!') + '</span>' +
        '<span class="elig-body"><span class="elig-name">소득 요건 — 연 2,000만원 이하</span>' +
        '<span class="elig-note">현재 ' + wonShort(d.incomeSum) + (d.eligible ? ' · 통과' : ' · ' + wonShort(d.over) + ' 초과') + '</span></span></div>';
      var bizOk = h.business <= 0;
      checks += '<div class="elig-item ' + (bizOk ? 'is-pass' : 'is-fail') + '">' +
        '<span class="elig-mark" aria-hidden="true">' + (bizOk ? '✓' : '!') + '</span>' +
        '<span class="elig-body"><span class="elig-name">사업소득 요건 — 사업자등록이면 사업소득 없음</span>' +
        '<span class="elig-note">' + (bizOk ? '입력한 사업소득 없음' : '사업소득 ' + wonShort(h.business) + ' · 등록 여부 확인 필요') + '</span></span></div>';
      checks += '<div class="elig-item">' +
        '<span class="elig-mark" aria-hidden="true">?</span>' +
        '<span class="elig-body"><span class="elig-name">재산 요건 — 재산세 과세표준 5.4억원 이하</span>' +
        '<span class="elig-note">이 계산기에서는 확인하지 않습니다 · 공단 안내로 확인</span></span></div>';
      el.dependentChecks.innerHTML = checks;
      el.dependentChecks.hidden = false;

      var lines = [];
      if (d.eligible) {
        lines.push('소득 합계 <strong>' + wonShort(d.incomeSum) + '</strong>으로 기준(2,000만원) 이하입니다. ' +
          '앞으로 <strong>' + wonShort(d.room) + '</strong>이 더 들어오면 자격이 사라집니다.');
        lines.push('자격을 잃으면 소득분 기준으로 월 약 <strong>' + won(d.regional.monthly) +
          '원</strong>(연 ' + won(d.regional.annual) + '원)이 새로 생깁니다. 재산분은 따로 붙습니다.');
      } else {
        lines.push('소득 합계 <strong>' + wonShort(d.incomeSum) + '</strong>으로 기준을 <strong>' +
          wonShort(d.over) + '</strong> 넘어 피부양자 자격이 사라집니다.');
        lines.push('지역가입자로 전환되면 소득분만 월 약 <strong>' + won(d.regional.monthly) +
          '원</strong>(연 ' + won(d.regional.annual) + '원)이고, 재산분 보험료가 더 붙습니다.');
        lines.push('재산세 과세표준이 5억 4,000만원을 넘으면 소득이 적어도 탈락할 수 있으니 공단에 확인하세요.');
      }
      el.healthInsight.innerHTML = lines.join(' ');
    } else {
      el.healthResultLabel.textContent = '월급 외 소득으로 더 내는 보험료';
      el.healthAmount.classList.remove('result-amount--text');
      el.healthUnit.hidden = false;
      el.healthUnit.textContent = '원 / 월';
      el.healthAmount.textContent = won(h.monthly);
      el.healthSub.textContent = '금융소득 ' + wonShort(fin) + ' · 보수 외 소득 ' + wonShort(h.outside);
      el.healthTier.textContent = h.charged ? '부과 대상' : '부과 없음';
      el.healthTier.setAttribute('data-tier', h.charged ? '3' : '1');

      var r2 = '';
      r2 += row('이자·배당 합계', wonShort(fin), h.finIncludedAll ? '1,000만원 초과 → 전액 합산' : '1,000만원 이하 → 합산 안 함');
      r2 += row('보수 외 소득', wonShort(h.outside), h.business > 0 ? '금융소득 + 사업소득' : '금융소득 전액');
      r2 += row('기준 2,000만원 초과분', wonShort(h.base), h.charged ? '이 금액에만 부과' : '2,000만원 이하 → 부과 없음');
      if (h.charged) {
        r2 += row('소득월액', won(h.monthlyIncome) + '원', '초과분 ÷ 12');
        r2 += row('건강보험료 ' + C.RATE.health + '%', won(h.health) + '원', h.capped ? '상한 적용' : '본인 전액 부담');
        r2 += row('장기요양 ' + C.RATE.ltcRatio + '%', won(h.ltc) + '원', '건강보험료의 ' + C.RATE.ltcRatio + '%');
        r2 += row('월 합계', won(h.monthly) + '원', '급여 보험료와 별도', 'total');
      } else {
        r2 += row('월 보험료', '0원', '추가 부과 없음', 'total');
      }
      el.healthRows.innerHTML = r2;

      el.statOutside.textContent = wonShort(h.outside);
      el.statBase.textContent = wonShort(h.base);
      el.statMonthly.textContent = won(h.monthly) + '원';
      el.statAnnual.textContent = won(h.annual) + '원';

      var lines2 = [];
      if (h.charged) {
        lines2.push('보수 외 소득 <strong>' + wonShort(h.outside) + '</strong> 중 2,000만원을 넘는 <strong>' +
          wonShort(h.base) + '</strong>에 보험료가 붙어 매월 <strong>' + won(h.monthly) +
          '원</strong>(연 ' + won(h.annual) + '원)을 냅니다.');
        lines2.push('급여 보험료와 달리 <strong>회사가 절반을 내지 않고 본인이 전액</strong> 부담합니다.');
        lines2.push('보험료에는 전년도 소득 자료가 반영되므로, 2027년에 받은 배당은 보통 2년 뒤 11월부터 고지에 나타납니다.');
      } else if (h.finIncludedAll) {
        lines2.push('금융소득이 1,000만원을 넘어 <strong>전액</strong>이 보수 외 소득에 합산되지만, ' +
          '2,000만원을 넘지 않아 추가 보험료는 없습니다. <strong>' + wonShort(C.RATE.extraThreshold - h.outside) +
          '</strong>이 더 들어오면 부과가 시작됩니다.');
      } else {
        lines2.push('금융소득이 1,000만원 이하라 보수 외 소득에 합산되지 않습니다. 추가 보험료가 없습니다.');
        lines2.push('금융소득이 1,000만원을 넘고 다른 보수 외 소득과 합쳐 2,000만원을 넘으면 그때부터 부과됩니다.');
      }
      if (h.business > 0) {
        lines2.push('사업소득은 1,000만원 기준 없이 <strong>100%</strong> 보수 외 소득에 들어갑니다.');
      }
      el.healthInsight.innerHTML = lines2.join(' ');

      el.dependentChecks.hidden = true;
      el.dependentChecks.innerHTML = '';
    }

    var table = C.healthTable(opts());
    el.healthTable.tBodies[0].innerHTML = table.map(function (r) {
      var near = Math.abs(r.level - fin) <= 1000000;
      return '<tr' + (near ? ' class="is-now"' : '') + '><th scope="row">' + wonShort(r.level) + '</th>' +
        '<td>' + wonShort(r.base) + '</td>' +
        '<td>' + won(r.monthly) + '원</td>' +
        '<td>' + won(r.annual) + '원</td></tr>';
    }).join('');
  }

  function healthShareText() {
    var h = C.health(opts());
    var lines = ['2027 건강보험료 영향 (모의 계산)'];
    if (state.mode === 'dependent') {
      var d = h.dependent;
      lines.push('· 소득 합계 ' + won(d.incomeSum) + '원 · ' + (d.eligible ? '피부양자 유지' : '피부양자 탈락'));
      lines.push(d.eligible
        ? '· 기준 2,000만원까지 ' + won(d.room) + '원 남음 · 자격 상실 시 월 ' + won(d.regional.monthly) + '원'
        : '· 지역가입자 전환 시 월 ' + won(d.regional.monthly) + '원 (연 ' + won(d.regional.annual) + '원, 재산 제외)');
    } else {
      lines.push('· 금융소득 ' + won(h.financial) + '원 · 보수 외 소득 ' + won(h.outside) + '원');
      lines.push('· 2,000만원 초과분 ' + won(h.base) + '원');
      lines.push('· 추가 보험료 월 ' + won(h.monthly) + '원 (연 ' + won(h.annual) + '원)');
    }
    var url = shareUrl();
    if (url) lines.push('', '배당소득세·건보료 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 탭 3: 절세 비교 ─────────────────────────────────── */
  function syncSavingForm() {
    syncSegments('isa', state.isa);
    syncSegments('age', state.age);
    el.inPension.value = String(Math.round(state.pension));
    el.pensionBadge.textContent = wonShort(state.pension);
    syncChips('pension', state.pension);
  }

  function renderSaving() {
    var s = C.saving(opts());
    var fin = s.input.total;
    var diff = s.general.total - s.isa.total;

    el.savingFinReadout.textContent = wonShort(fin);

    if (diff > 0) {
      el.savingResultLabel.textContent = 'ISA에 담으면 아끼는 세금 (연)';
      el.savingAmount.textContent = won(diff);
      el.savingTier.textContent = 'ISA 유리';
      el.savingTier.setAttribute('data-tier', '1');
    } else if (diff < 0) {
      el.savingResultLabel.textContent = '일반 계좌가 유리한 금액 (연)';
      el.savingAmount.textContent = won(-diff);
      el.savingTier.textContent = '일반 계좌 유리';
      el.savingTier.setAttribute('data-tier', '2');
    } else {
      el.savingResultLabel.textContent = '두 방법의 차이 (연)';
      el.savingAmount.textContent = '0';
      el.savingTier.textContent = '같음';
      el.savingTier.setAttribute('data-tier', '2');
    }
    el.savingSub.textContent = '금융소득 ' + wonShort(fin) + ' · ' + s.isaLabel + ' · 세금+건보료 비교';

    var rows = '';
    rows += row('일반 계좌 — 소득세', won(s.general.tax) + '원', '원천징수 + 종합과세');
    if (s.general.health > 0) {
      rows += row('일반 계좌 — 건보료', won(s.general.health) + '원', '1년 추가 부담');
    }
    rows += row('일반 계좌 합계', won(s.general.total) + '원', '세금 + 건보료', 'is-dim');
    rows += row(s.isaLabel + ' — 비과세 한도', wonShort(s.isa.limit), '순이익 기준');
    rows += row('그중 과세 대상', wonShort(s.isa.taxable), '초과분 9.9% 분리과세');
    rows += row(s.isaLabel + ' 합계', won(s.isa.total) + '원', '건보료 산정 제외', 'total');
    if (s.pensionApplies) {
      rows += row('연금계좌 — 올해 세금', '0원', '받을 때까지 과세이연', 'is-dim');
      rows += row('연금계좌 — 세액공제', '-' + won(s.pension.credit) + '원', '납입 ' + wonShort(s.input.pensionPay) + ' × ' + percent(s.pension.rate));
      rows += row('연금계좌 — 수령 시', won(s.pension.drawTax) + '원', s.pension.drawLabel + ' 연금소득세 ' + percent(s.pension.drawRate), 'is-dim');
    }
    el.savingRows.innerHTML = rows;

    el.statGeneralTax.textContent = won(s.general.tax) + '원';
    el.statGeneralHealth.textContent = won(s.general.health) + '원';
    el.statIsaTax.textContent = won(s.isa.tax) + '원';
    el.statPensionCredit.textContent = won(s.pension.credit) + '원';

    var lines = [];
    if (fin <= 0) {
      lines.push('1번 탭에서 배당·이자를 넣으면 세 계좌의 차이가 계산됩니다.');
    } else if (diff > 0) {
      lines.push(s.isaLabel + '에 담으면 1년에 <strong>' + won(diff) + '원</strong>을 아낍니다. ' +
        '비과세 ' + wonShort(s.isa.limit) + '를 넘는 <strong>' + wonShort(s.isa.taxable) + '</strong>에만 9.9%가 붙고, ' +
        '건보료 산정에서는 빠지기 때문입니다.');
    } else {
      lines.push('금융소득이 비과세 한도(' + wonShort(s.isa.limit) + ') 근처라 일반 계좌와 차이가 ' +
        won(Math.abs(diff)) + '원입니다. 배당이 커질수록 ISA가 유리해집니다.');
    }
    if (s.pensionApplies) {
      lines.push('연금계좌에 ' + wonShort(s.pension.credit === 0 ? 0 : s.input.pensionPay) + '을 넣으면 세액공제 <strong>' +
        won(s.pension.credit) + '원</strong>을 돌려받고, 그 안에서 받는 배당은 받을 때까지 과세되지 않습니다. ' +
        '55세 이후 연금으로 받으면 ' + percent(s.pension.drawRate) + '만 냅니다(연 1,500만원 초과 시 종합과세).');
    }
    if (fin > C.RATE.isaAnnualCap) {
      lines.push('ISA 연 납입한도는 2,000만원(총 1억원)이라 금융소득 전체를 한 해에 담을 수는 없습니다.');
    }
    el.savingInsight.innerHTML = lines.join(' ');

    var data = [
      { name: '일반 계좌', tax: s.general.tax, health: s.general.health, credit: 0, total: s.general.total },
      { name: s.isaLabel, tax: s.isa.tax, health: 0, credit: 0, total: s.isa.total },
      { name: '연금계좌',
        tax: 0,
        health: 0,
        credit: s.pensionApplies ? s.pension.credit : 0,
        total: s.pensionApplies ? -s.pension.credit : 0 }
    ];
    el.savingTable.tBodies[0].innerHTML = data.map(function (r, i) {
      var now = (i === 0 && s.best === 'general') || (i === 1 && s.best === 'isa');
      return '<tr' + (now ? ' class="is-now"' : '') + '><th scope="row">' + r.name + '</th>' +
        '<td>' + wonShort(r.tax) + '</td>' +
        '<td>' + wonShort(r.health) + '</td>' +
        '<td>' + (r.credit ? '-' + wonShort(r.credit) : '0원') + '</td>' +
        '<td>' + wonShort(r.total) + '</td></tr>';
    }).join('');
  }

  function savingShareText() {
    var s = C.saving(opts());
    var diff = s.general.total - s.isa.total;
    var lines = [
      '2027 배당 절세 비교 (모의 계산)',
      '· 금융소득 ' + won(s.input.total) + '원 · ' + s.isaLabel,
      '· 일반 계좌: 세금 ' + won(s.general.tax) + '원 + 건보료 ' + won(s.general.health) + '원',
      '· ISA: 세금 ' + won(s.isa.tax) + '원',
      '· 차이 ' + won(Math.abs(diff)) + '원 (' + (diff >= 0 ? 'ISA 유리' : '일반 계좌 유리') + ')'
    ];
    if (s.pensionApplies) {
      lines.push('· 연금계좌 납입 ' + won(s.input.pensionPay) + '원 → 세액공제 ' + won(s.pension.credit) + '원');
    }
    var url = shareUrl();
    if (url) lines.push('', '배당소득세·건보료 계산기 → ' + url);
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
    el.promoHeading.textContent = coupang.heading || '배당금 계산하는 밤, 커피와 생수';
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
  function setFin(key, value) {
    state.fin[key] = clamp(Number(value) || 0, 0, 100000000000);
    var input = key === 'domestic' ? el.inDomestic : (key === 'foreign' ? el.inForeign : el.inInterest);
    if (document.activeElement !== input) input.value = String(Math.round(state.fin[key]));
    refresh();
  }

  function bindTaxEvents() {
    ['domestic', 'foreign', 'interest'].forEach(function (key) {
      var input = key === 'domestic' ? el.inDomestic : (key === 'foreign' ? el.inForeign : el.inInterest);
      input.addEventListener('input', function () {
        state.fin[key] = readNum(input, 0, 0, 100000000000);
        refresh();
      });
    });
    $$('.chips [data-fin]').forEach(function (b) {
      b.addEventListener('click', function () {
        setFin(b.getAttribute('data-fin'), b.getAttribute('data-value'));
      });
    });
    $$('.segmented[data-segment="other"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.other.type = b.getAttribute('data-value');
        syncTaxForm();
        refresh();
      });
    });
    el.inOtherAmount.addEventListener('input', function () {
      state.other.amount = readNum(el.inOtherAmount, 0, 0, 100000000000);
      refresh();
    });
    $$('.chips [data-other]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.other.amount = Number(b.getAttribute('data-other'));
        el.inOtherAmount.value = String(state.other.amount);
        refresh();
      });
    });
    el.personsMinus.addEventListener('click', function () {
      state.other.persons = clamp(state.other.persons - 1, 1, 10);
      syncTaxForm();
      refresh();
    });
    el.personsPlus.addEventListener('click', function () {
      state.other.persons = clamp(state.other.persons + 1, 1, 10);
      syncTaxForm();
      refresh();
    });
    el.shareTax.addEventListener('click', function () { doShare(taxShareText()); });
  }

  function bindHealthEvents() {
    $$('.segmented[data-segment="mode"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.mode = b.getAttribute('data-value') === 'dependent' ? 'dependent' : 'employee';
        syncHealthForm();
        refresh();
      });
    });
    el.healthEdit.addEventListener('click', function () {
      setTab('tax');
      el.inDomestic.focus();
    });
    el.shareHealth.addEventListener('click', function () { doShare(healthShareText()); });
  }

  function bindSavingEvents() {
    $$('.segmented[data-segment="isa"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.isa = b.getAttribute('data-value') === 'seomin' ? 'seomin' : 'general';
        syncSavingForm();
        refresh();
      });
    });
    el.inPension.addEventListener('input', function () {
      state.pension = readNum(el.inPension, 0, 0, C.RATE.pensionCap);
      syncChips('pension', state.pension);
      refresh();
    });
    $$('.chips [data-pension]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.pension = Number(b.getAttribute('data-pension'));
        el.inPension.value = String(state.pension);
        refresh();
      });
    });
    $$('.segmented[data-segment="age"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.age = b.getAttribute('data-value');
        syncSavingForm();
        refresh();
      });
    });
    el.savingEdit.addEventListener('click', function () {
      setTab('tax');
      el.inDomestic.focus();
    });
    el.shareSaving.addEventListener('click', function () { doShare(savingShareText()); });
  }

  function refresh() {
    syncChips('pension', state.pension);
    renderTax();
    renderHealth();
    renderSaving();
    saveState();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    syncTaxForm();
    syncHealthForm();
    syncSavingForm();
    bindTaxEvents();
    bindHealthEvents();
    bindSavingEvents();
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
