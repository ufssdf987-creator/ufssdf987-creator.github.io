/*!
 * app.js — 자동차 할부·총비용 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var C = window.CarFinCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'carfin.state.v1';
  var THEME_KEY = 'carfin.theme';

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

  /** 결과 카드의 큰 숫자: {main, unit} — 84 / 만 8,013원 */
  function monthlyParts(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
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

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    price: 35000000,
    kindId: 'passenger',
    downMode: 'percent',
    downValue: 20,
    months: 36,
    annualRate: 5.7,
    taxRate: 7,
    applyExemption: false,
    cc: 1598,
    extraCost: 0,
    rentOn: false,
    rentMonthly: 480000,
    rentDeposit: 0,
    insuranceMonthly: 0,
    residualPct: 55
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.kindId && C.KINDS.some(function (k) { return k.id === raw.kindId; })) state.kindId = raw.kindId;
    state.downMode = raw.downMode === 'percent' ? 'percent' : 'amount';

    ['price', 'downValue', 'months', 'annualRate', 'taxRate', 'cc', 'extraCost',
      'rentMonthly', 'rentDeposit', 'insuranceMonthly', 'residualPct'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    state.applyExemption = raw.applyExemption === true;
    state.rentOn = raw.rentOn === true;

    state.price = clamp(state.price, C.LIMITS.price.min, C.LIMITS.price.max);
    state.months = clamp(Math.round(state.months), C.LIMITS.months.min, C.LIMITS.months.max);
    state.annualRate = clamp(state.annualRate, 0, 25);
    state.taxRate = clamp(state.taxRate, 0, 20);
    state.cc = clamp(state.cc, 0, 10000);
    state.extraCost = clamp(state.extraCost, 0, C.LIMITS.extra.max);
    state.rentMonthly = clamp(state.rentMonthly, 0, C.LIMITS.rentMonthly.max);
    state.rentDeposit = clamp(state.rentDeposit, 0, C.LIMITS.rentDeposit.max);
    state.insuranceMonthly = clamp(state.insuranceMonthly, 0, C.LIMITS.insurance.max);
    state.residualPct = clamp(state.residualPct, 0, 100);
    if (state.downMode === 'percent') state.downValue = clamp(state.downValue, 0, 100);
    else state.downValue = clamp(state.downValue, 0, state.price);
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.price = $('#price');
    el.priceText = $('#priceText');
    el.taxBaseText = $('#taxBaseText');
    el.kindHelp = $('#kindHelp');
    el.down = $('#down');
    el.downUnit = $('#downUnit');
    el.downHelp = $('#downHelp');
    el.inMonths = $('#inMonths');
    el.rate = $('#rate');
    el.rateHelp = $('#rateHelp');
    el.taxBox = $('#taxBox');
    el.taxRate = $('#taxRate');
    el.taxHelp = $('#taxHelp');
    el.taxBadge = $('#taxBadge');
    el.exemptionChk = $('#exemptionChk');
    el.cc = $('#cc');
    el.ccHelp = $('#ccHelp');
    el.extra = $('#extra');
    el.extraHelp = $('#extraHelp');

    el.monthlyMain = $('#monthlyMain');
    el.monthlyUnit = $('#monthlyUnit');
    el.resultLabel = $('#resultLabel');
    el.resultSub = $('#resultSub');
    el.interestBadge = $('#interestBadge');
    el.statInitial = $('#statInitial');
    el.statPrincipal = $('#statPrincipal');
    el.statInterest = $('#statInterest');
    el.statTotal = $('#statTotal');
    el.cashSplit = $('#cashSplit');
    el.calcRows = $('#calcRows');
    el.calcNote = $('#calcNote');
    el.insight = $('#insight');
    el.termTable = $('#termTable');
    el.yearTable = $('#yearTable');
    el.rateTable = $('#rateTable');
    el.rateInsight = $('#rateInsight');
    el.compareTable = $('#compareTable');
    el.compareInsight = $('#compareInsight');
    el.rentColHead = $('#rentColHead');
    el.taxTable = $('#taxTable');
    el.taxNote = $('#taxNote');
    el.shareBtn = $('#shareBtn');
    el.rentBox = $('#rentBox');
    el.rentBadge = $('#rentBadge');
    el.rentChk = $('#rentChk');
    el.rentFields = $('#rentFields');
    el.rentMonthly = $('#rentMonthly');
    el.rentDeposit = $('#rentDeposit');
    el.insurance = $('#insurance');
    el.residual = $('#residual');
    el.sticky = $('#stickyResult');
    el.stickyMonthly = $('#stickyMonthly');
    el.stickyInterest = $('#stickyInterest');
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
      price: state.price,
      kindId: state.kindId,
      downMode: state.downMode,
      downValue: state.downValue,
      months: state.months,
      annualRate: state.annualRate,
      taxRate: state.taxRate,
      applyExemption: state.applyExemption,
      cc: state.cc,
      extraCost: state.extraCost,
      rentOn: state.rentOn,
      rentMonthly: state.rentMonthly,
      rentDeposit: state.rentDeposit,
      insuranceMonthly: state.insuranceMonthly,
      residualPct: state.residualPct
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
    var kind = C.kindOf(state.kindId);
    setSegment('kindId', state.kindId);
    setSegment('downMode', state.downMode);
    setSegment('months', state.months);

    if (document.activeElement !== el.price) el.price.value = moneyText(state.price);
    if (document.activeElement !== el.down) {
      el.down.value = state.downMode === 'percent' ? numNice(state.downValue, 1) : moneyText(state.downValue);
    }
    el.downUnit.textContent = state.downMode === 'percent' ? '%' : '원';
    el.down.setAttribute('inputmode', state.downMode === 'percent' ? 'decimal' : 'numeric');
    if (document.activeElement !== el.inMonths) el.inMonths.value = state.months;
    if (document.activeElement !== el.rate) el.rate.value = numNice(state.annualRate, 1);
    if (document.activeElement !== el.taxRate) el.taxRate.value = numNice(state.taxRate, 1);
    if (document.activeElement !== el.cc) el.cc.value = moneyText(state.cc);
    if (document.activeElement !== el.extra) el.extra.value = moneyText(state.extraCost);

    el.exemptionChk.checked = state.applyExemption;
    el.cc.disabled = kind.id === 'ev' || kind.id === 'hydrogen';

    el.rentChk.checked = state.rentOn;
    el.rentFields.hidden = !state.rentOn;
    if (document.activeElement !== el.rentMonthly) el.rentMonthly.value = moneyText(state.rentMonthly);
    if (document.activeElement !== el.rentDeposit) el.rentDeposit.value = moneyText(state.rentDeposit);
    if (document.activeElement !== el.insurance) el.insurance.value = moneyText(state.insuranceMonthly);
    if (document.activeElement !== el.residual) el.residual.value = numNice(state.residualPct, 0);

    syncChips('.chips [data-price]', 'data-price', state.price);
    syncChips('.chips [data-rate]', 'data-rate', state.annualRate, 0.01);
    syncChips('.chips [data-cc]', 'data-cc', state.cc);
    if (state.downMode === 'percent') syncChips('.chips [data-down-pct]', 'data-down-pct', state.downValue, 0.05);
    else $$('.chips [data-down-pct]').forEach(function (b) { b.classList.remove('is-active'); });

    el.priceText.textContent = wonKo(state.price);
    var acq = C.acquisitionTax({ price: state.price, kindId: state.kindId, ratePct: state.taxRate, applyExemption: state.applyExemption });
    el.taxBaseText.textContent = won(acq.base) + '원';

    var kindText = kind.examples;
    if (kind.id === 'passenger') kindText = '아반떼·쏘나타·그랜저 같은 일반 승용차 기준입니다. 취득세 7%, 자동차세는 배기량으로 계산합니다.';
    else if (kind.id === 'compact') kindText = '경차는 ' + kind.examples + '. 취득세 4%에 75만원 감면(2027-12-31까지)을 적용합니다.';
    else if (kind.id === 'ev') kindText = '전기차는 2027년 취득분 90만원(2028~2029년 70만원) 한도로 감면합니다. 자동차세는 배기량과 상관없이 연 13만원입니다.';
    else if (kind.id === 'hydrogen') kindText = '수소차는 140만원(2027-12-31까지) 한도로 감면합니다. 자동차세는 배기량과 상관없이 연 13만원입니다.';
    else kindText = '승합·화물차는 취득세 5%입니다. 감면은 없습니다.';
    el.kindHelp.textContent = kindText;

    var down = C.downAmount({ price: state.price, mode: state.downMode, value: state.downValue });
    var share = state.price > 0 ? down / state.price * 100 : 0;
    el.downHelp.innerHTML = '선수금 <strong>' + wonKo(down) + '</strong> (' + pct1(share) + ') · 할부 원금 <strong>' +
      wonKo(Math.max(0, state.price - down)) + '</strong>';

    var annual = C.annualAutoTax({ cc: state.cc, kindId: state.kindId, ageYears: 1 });
    if (kind.id === 'ev' || kind.id === 'hydrogen') {
      el.ccHelp.textContent = '전기·수소 승용차는 배기량과 상관없이 연 자동차세 130,000원(교육세 포함)입니다.';
    } else if (state.cc <= 0) {
      el.ccHelp.textContent = '배기량을 입력하면 연 자동차세(지방교육세 포함)가 계산됩니다.';
    } else {
      el.ccHelp.textContent = won(state.cc) + 'cc → 연 자동차세 ' + won(annual.total) + '원 (지방교육세 포함)';
    }

    el.rateHelp.textContent = state.annualRate === 0
      ? '무이자 할부입니다. 총 이자 없이 원금만 나눠 냅니다.'
      : '2026년 10월 여신금융협회 공시 최저금리 평균은 36개월 5.68%, 60개월 5.77%입니다. 실제 금리는 신용점수·선수금 비율에 따라 달라집니다.';

    var exNote = acq.exemption > 0
      ? '과세표준 ' + won(acq.base) + '원 × ' + numNice(acq.rate, 1) + '% = ' + won(acq.gross) +
        '원, 감면 ' + won(acq.exemption) + '원 적용 → ' + won(acq.payable) + '원'
      : '과세표준 ' + won(acq.base) + '원 × ' + numNice(acq.rate, 1) + '% = ' + won(acq.payable) + '원';
    el.taxHelp.textContent = exNote;
    el.taxBadge.textContent = '취득세 ' + manRounded(acq.payable);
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
    var loan = r.loan;

    var parts = monthlyParts(loan.monthly);
    el.monthlyMain.textContent = parts.main;
    el.monthlyUnit.textContent = parts.unit;

    if (r.flags.priceZero) {
      el.resultLabel.textContent = '차량 가격을 입력하세요';
    } else if (r.flags.downFull) {
      el.resultLabel.textContent = '할부 없음 (선수금 100%)';
    } else {
      el.resultLabel.textContent = '월 할부 원리금';
    }

    var downPct = r.price > 0 ? r.downPayment / r.price * 100 : 0;
    el.resultSub.textContent = [
      manRounded(r.price),
      '선수금 ' + pct1(downPct),
      r.months + '개월',
      '연 ' + numNice(r.annualRate, 1) + '%'
    ].join(' · ');

    el.interestBadge.textContent = loan.interest > 0 ? '총 이자 ' + manRounded(loan.interest) : '무이자';

    el.statInitial.textContent = manRounded(r.initialCash);
    el.statPrincipal.textContent = manRounded(r.principal);
    el.statInterest.textContent = manRounded(loan.interest);
    el.statTotal.textContent = manRounded(r.totalOutlay);

    var initialParts = ['선수금 ' + wonKo(r.downPayment)];
    if (r.acquisition.payable > 0) initialParts.push('취득세 ' + wonKo(r.acquisition.payable));
    if (r.extraCost > 0) initialParts.push('기타 등록비 ' + wonKo(r.extraCost));
    el.cashSplit.textContent = '초기 현금 ' + wonKo(r.initialCash) + ' = ' + initialParts.join(' + ');

    renderCalcRows(r);
    renderInsight(r);
    renderTermTable(r);
    renderYearTable(r);
    renderRate(r);
    renderCompare(r);
    renderTax(r);
    renderSticky(r);

    el.calcNote.textContent = r.flags.rateZero
      ? '무이자(0%) 조건이라 원금만 나눠 냅니다. 마지막 회차에서 원 단위 차액이 조정됩니다.'
      : '원리금균등분할상환 기준입니다. 마지막 회차에서 원 단위 차액이 조정됩니다.';
  }

  function renderCalcRows(r) {
    var loan = r.loan;
    var rows = [];
    rows.push(['차량 가격', manRounded(r.price)]);
    rows.push(['선수금', '−' + manRounded(r.downPayment)]);
    rows.push(['할부 원금', manRounded(r.principal)]);
    rows.push(['금리·기간', '연 ' + numNice(r.annualRate, 1) + '% · ' + r.months + '개월']);
    rows.push(['월 납입금', won(loan.monthly) + '원']);
    rows.push(['총 상환액', manRounded(loan.total)]);
    var html = rows.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('');
    html += '<div class="cap-row is-plus"><span>총 이자</span><b>' + (loan.interest > 0 ? signedWon(loan.interest) : '0원') + '</b></div>';
    el.calcRows.innerHTML = html;
  }

  function renderInsight(r) {
    var loan = r.loan;
    var t36 = r.terms[0];
    var t60 = r.terms[r.terms.length - 1];
    el.insight.classList.remove('is-warn', 'is-ok');

    if (r.flags.priceZero) {
      el.insight.classList.add('is-warn');
      el.insight.innerHTML = '차량 가격을 입력하면 월 납입금과 총 이자가 바로 계산됩니다.';
      return;
    }
    if (r.flags.downFull) {
      el.insight.classList.add('is-ok');
      el.insight.innerHTML = '선수금이 차량가와 같아 <strong>할부가 없습니다.</strong> 취득세 ' + wonKo(r.acquisition.payable) +
        '와 기타 등록비만 현금으로 준비하면 됩니다.';
      return;
    }
    if (r.flags.rateZero) {
      el.insight.classList.add('is-ok');
      el.insight.innerHTML = '무이자 조건입니다. 총 이자 없이 ' + manShort(loan.principal) + '을 ' + r.months + '개월로 나눠 냅니다.';
      return;
    }

    var interestText = wonKo(loan.interest);
    var gap = t60.interest - t36.interest;
    var monthGap = t36.monthly - t60.monthly;
    el.insight.innerHTML = r.months + '개월이면 매달 <strong>' + won(loan.monthly) + '원</strong>을 내고, 그중 총 이자가 <strong>' +
      interestText + '</strong>입니다. 36개월과 60개월을 비교하면 월 ' + won(monthGap) + '원이 줄지만, 총 이자는 ' +
      wonKo(gap) + ' 늘어납니다.';
  }

  function renderTermTable(r) {
    el.termTable.tBodies[0].innerHTML = r.terms.map(function (row) {
      var cls = row.months === r.months ? ' class="is-base"' : '';
      return '<tr' + cls + '><th scope="row">' + row.months + '개월</th>' +
        '<td>' + won(row.monthly) + '원</td>' +
        '<td>' + manRounded(row.interest) + '</td>' +
        '<td>' + manRounded(row.totalOutlay) + '</td></tr>';
    }).join('');
  }

  function renderYearTable(r) {
    var years = r.schedule.years;
    el.yearTable.tBodies[0].innerHTML = years.map(function (y) {
      return '<tr><th scope="row">' + y.year + '년차</th>' +
        '<td>' + manRounded(y.payment) + '</td>' +
        '<td>' + manRounded(y.interest) + '</td>' +
        '<td>' + manRounded(y.balance) + '</td></tr>';
    }).join('');
  }

  function renderRate(r) {
    var sim = r.rateSim;
    el.rateTable.tBodies[0].innerHTML = sim.rows.map(function (row) {
      var diffCls = row.monthlyDiff > 0 ? 'diff-up' : (row.monthlyDiff < 0 ? 'diff-down' : 'diff-flat');
      var diffText = row.isBase ? '기준' : (row.monthlyDiff > 0 ? '+' + won(row.monthlyDiff) : '−' + won(Math.abs(row.monthlyDiff)));
      return '<tr' + (row.isBase ? ' class="is-base"' : '') + '>' +
        '<th scope="row">연 ' + numNice(row.rate, 2) + '%</th>' +
        '<td>' + won(row.monthly) + '원</td>' +
        '<td>' + manRounded(row.interest) + '</td>' +
        '<td class="' + diffCls + '">' + diffText + '</td></tr>';
    }).join('');

    if (sim.base.principal <= 0) {
      el.rateInsight.textContent = '선수금이 차량가와 같아 금리를 바꿔도 납입금이 달라지지 않습니다.';
      return;
    }
    var up = null;
    var down = null;
    sim.rows.forEach(function (row) {
      if (row.delta === 1) up = row;
      if (row.delta === -1) down = row;
    });
    if (!up && !down) {
      el.rateInsight.textContent = '금리를 바꾸면 월 납입금과 총 이자 차이를 보여 줍니다.';
      return;
    }
    var bits = [];
    if (up) bits.push('1%p 오르면 월 <strong>+' + won(up.monthlyDiff) + '원</strong>, 총 이자 ' + wonKo(up.interestDiff) + ' 증가');
    if (down) bits.push('1%p 내리면 월 <strong>−' + won(Math.abs(down.monthlyDiff)) + '원</strong>, 총 이자 ' + wonKo(Math.abs(down.interestDiff)) + ' 감소');
    el.rateInsight.innerHTML = bits.join(' · ') + '입니다.';
  }

  function renderCompare(r) {
    var rent = r.rent;
    var enabled = !!(rent && rent.rentEnabled);
    var months = r.months;

    el.rentBadge.textContent = enabled ? '월 ' + won(rent.rent.monthly) + '원' : '렌트 미입력';
    el.rentColHead.textContent = '렌트';

    // 비교표는 렌트 입력 여부와 상관없이 일시불·할부를 항상 계산합니다.
    var cmp = rent || C.rentComparison({
      price: r.price,
      downPayment: r.downPayment,
      acquisitionTax: r.acquisition.payable,
      extraCost: r.extraCost,
      annualRate: r.annualRate,
      months: months,
      cc: state.cc,
      kindId: r.kindId,
      insuranceMonthly: state.insuranceMonthly,
      residualPct: state.residualPct,
      rentMonthly: 0,
      rentDeposit: 0,
      rentOn: false
    });

    var cash = cmp.cash;
    var inst = cmp.installment;
    var rentRow = cmp.rent;
    var best = Math.min(cash.net, inst.net, enabled ? rentRow.net : Infinity);

    function cell(v, cls, isBest) { return '<td class="' + (cls || '') + (isBest ? ' is-best' : '') + '">' + v + '</td>'; }
    function netText(v) { return '<b>' + manRounded(v) + '</b>'; }

    var blank = r.flags.priceZero;
    var rows = [
      ['초기 현금', blank ? '—' : manRounded(cash.initialCash), blank ? '—' : manRounded(inst.initialCash), enabled ? manRounded(rentRow.initialCash) : '—'],
      ['월 지출', blank ? '—' : '0원', blank ? '—' : won(inst.monthly) + '원', enabled ? won(rentRow.monthly) + '원' : '—'],
      ['기간 총 지출', blank ? '—' : manRounded(cash.total), blank ? '—' : manRounded(inst.total), enabled ? manRounded(rentRow.total) : '—'],
      ['기간 후 잔존가치', blank ? '—' : '−' + manRounded(cash.residual), blank ? '—' : '−' + manRounded(inst.residual), enabled ? '0원' : '—'],
      ['실부담', blank ? '—' : netText(cash.net), blank ? '—' : netText(inst.net), enabled ? netText(rentRow.net) : '—']
    ];

    el.compareTable.tBodies[0].innerHTML = rows.map(function (row) {
      var isNet = row[0] === '실부담';
      return '<tr' + (isNet ? ' class="is-net"' : '') + '><th scope="row">' + row[0] + '</th>' +
        cell(row[1], 'is-own', isNet && cash.net === best) +
        cell(row[2], 'is-own', isNet && inst.net === best) +
        cell(row[3], 'is-rent', isNet && enabled && rentRow.net === best) + '</tr>';
    }).join('');

    var extraNote = state.insuranceMonthly > 0 ? ' · 내 차 보험료 월 ' + won(state.insuranceMonthly) + '원 포함' : '';
    if (r.flags.priceZero) {
      el.compareInsight.classList.remove('is-ok');
      el.compareInsight.innerHTML = '차량 가격을 입력하면 일시불·할부·렌트를 같은 기간으로 비교합니다.';
      return;
    }
    if (r.flags.downFull) {
      el.compareInsight.classList.add('is-ok');
      el.compareInsight.innerHTML = '선수금이 100%라 <strong>일시불과 할부의 총액이 같습니다.</strong> 렌트 견적을 넣으면 렌트와도 비교할 수 있습니다.' + extraNote;
      return;
    }
    if (!enabled) {
      el.compareInsight.classList.remove('is-ok');
      el.compareInsight.innerHTML = '지금은 일시불과 할부만 비교했습니다. 할부는 일시불보다 <strong>' + manRounded(cmp.diff.installmentOverCash) +
        '</strong> 더 냅니다(이자). 렌트 견적을 넣으면 세 가지를 같은 기간으로 비교합니다.' + extraNote;
      return;
    }
    var diff = rentRow.net - inst.net;
    el.compareInsight.classList.toggle('is-ok', diff > 0);
    el.compareInsight.classList.toggle('is-warn', diff <= 0);
    if (diff > 0) {
      el.compareInsight.innerHTML = '잔존가치까지 반영하면 <strong>할부가 렌트보다 ' + wonKo(diff) + ' 적게</strong> 듭니다. 렌트료에 포함된 보험·정비 범위와 사고 시 면책금을 함께 확인하세요.' + extraNote;
    } else if (diff < 0) {
      el.compareInsight.innerHTML = '잔존가치까지 반영하면 <strong>렌트가 할부보다 ' + wonKo(Math.abs(diff)) + ' 적게</strong> 듭니다. 보험·자동차세·정비가 렌트료에 포함됐는지 확인하세요.' + extraNote;
    } else {
      el.compareInsight.innerHTML = '잔존가치까지 반영하면 할부와 렌트의 실부담이 비슷합니다. 보험·정비 포함 범위를 비교해 보세요.' + extraNote;
    }
  }

  function renderTax(r) {
    var acq = r.acquisition;
    var annual = r.annualTax;
    var kind = C.kindOf(r.kindId);
    var rows = [];

    rows.push(['취득세 과세표준', '출고가 ÷ 1.1, 부가세 제외', won(acq.base) + '원']);
    rows.push(['취득세율', kind.label + ' 기준', numNice(acq.rate, 1) + '%']);
    rows.push(['산출세액', won(acq.base) + ' × ' + numNice(acq.rate, 1) + '%', won(acq.gross) + '원']);
    if (acq.exemption > 0) rows.push(['취득세 감면', kind.id === 'compact' ? '경차 75만원 한도' : (kind.id === 'ev' ? '전기차 90만원 한도' : '수소차 140만원 한도'), '−' + won(acq.exemption) + '원']);
    rows.push(['납부 취득세', '등록할 때 현금 납부', manRounded(acq.payable)]);
    if (annual.isFlat) {
      rows.push(['자동차세 (연)', '전기·수소 승용 정액 10만원 + 교육세 30%', manRounded(annual.total)]);
    } else {
      rows.push(['자동차세 (연)', won(annual.cc) + 'cc × ' + annual.rate + '원 + 교육세 30%', manRounded(annual.total)]);
    }
    rows.push([r.months + '개월 자동차세', '차령 경감 반영, 3년차 5%부터', manRounded(r.termTax.total)]);

    el.taxTable.tBodies[0].innerHTML = rows.map(function (row) {
      return '<tr><th scope="row">' + row[0] + '<small>' + row[1] + '</small></th><td>' + row[2] + '</td></tr>';
    }).join('');

    var bits = [];
    if (acq.exemption > 0) bits.push(kind.id === 'compact' ? '경차 취득세 75만원 감면을 반영했습니다.' : (kind.id === 'ev' ? '전기차 취득세 90만원 감면을 반영했습니다.' : '수소차 취득세 140만원 감면을 반영했습니다.'));
    if (acq.rate !== kind.rate) bits.push('세율은 직접 입력한 ' + numNice(acq.rate, 1) + '%를 적용했습니다.');
    bits.push('자동차 취득세에는 지방교육세와 농어촌특별세가 붙지 않습니다.');
    bits.push('공채 매입 할인·번호판 비용은 지역과 차종에 따라 달라 ‘기타 등록비’로 직접 넣어 주세요.');
    el.taxNote.textContent = bits.join(' ');
  }

  function renderSticky(r) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyMonthly.textContent = r.flags.priceZero ? '—' : won(r.loan.monthly) + '원';
    el.stickyInterest.textContent = r.flags.priceZero ? '—' : manRounded(r.loan.interest);
  }

  function refresh() {
    syncForm();
    renderResult();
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

  function shareText() {
    var r = C.evaluate(inputs());
    var downPct = r.price > 0 ? Math.round(r.downPayment / r.price * 100) : 0;
    var lines = [
      '🚘 자동차 할부 계산',
      '· ' + manRounded(r.price) + ' ' + C.kindOf(r.kindId).label + ' · 선수금 ' +
        manRounded(r.downPayment) + '(' + downPct + '%) · ' + r.months + '개월 · 연 ' + numNice(r.annualRate, 1) + '%',
      '· 월 납입 ' + won(r.loan.monthly) + '원 · 총 이자 ' + wonKo(r.loan.interest),
      '· 초기 현금 ' + wonKo(r.initialCash) + ' (취득세 ' + wonKo(r.acquisition.payable) + ' 포함)',
      '· ' + r.months + '개월 총 지출 ' + manRounded(r.totalOutlay) + ' (자동차세 ' + wonKo(r.termTax.total) + ' 포함)'
    ];
    var t60 = r.terms[r.terms.length - 1];
    if (t60.months !== r.months) lines.push('· ' + t60.months + '개월이면 월 ' + won(t60.monthly) + '원 · 총 이자 ' + wonKo(t60.interest));
    var up = null;
    r.rateSim.rows.forEach(function (row) { if (row.delta === 1) up = row; });
    if (up) lines.push('· 금리 1%p 오르면 월 +' + won(up.monthlyDiff) + '원');
    var url = shareUrl();
    if (url) lines.push('', '자동차 할부 계산기 → ' + url);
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

    function pushAds() {
      $$('.ad-slot--live ins.adsbygoogle').forEach(function () {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 무시 */ }
      });
    }

    /* index.html 이 이미 adsbygoogle.js 를 불러오므로, 없을 때만 한 번 더 넣습니다. */
    if (window.adsbygoogle) {
      pushAds();
      return;
    }
    var existing = $('script[src*="adsbygoogle.js"]');
    if (existing) {
      existing.addEventListener('load', pushAds);
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ads.client;
    script.crossOrigin = 'anonymous';
    script.onload = pushAds;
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
  function setDownMode(mode) {
    if (mode === state.downMode) return;
    if (mode === 'percent') {
      state.downValue = state.price > 0 ? Math.round(state.downValue / state.price * 1000) / 10 : 0;
    } else {
      state.downValue = Math.round(state.price * clamp(state.downValue, 0, 100) / 100);
    }
    state.downMode = mode;
    refresh();
  }

  function bindEvents() {
    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-value]');
        if (!btn) return;
        var name = seg.getAttribute('data-segment');
        var value = btn.getAttribute('data-value');
        if (name === 'kindId') {
          state.kindId = value;
          state.taxRate = C.kindOf(value).rate;
        } else if (name === 'downMode') {
          setDownMode(value);
          return;
        } else if (name === 'months') {
          state.months = clamp(parseInt(value, 10) || 36, C.LIMITS.months.min, C.LIMITS.months.max);
        }
        refresh();
      });
    });

    el.inMonths.addEventListener('input', function () {
      var v = parseInt(el.inMonths.value, 10);
      if (!isFinite(v)) return;
      state.months = clamp(v, C.LIMITS.months.min, C.LIMITS.months.max);
      setSegment('months', state.months);
      renderResult();
      saveState();
    });
    el.inMonths.addEventListener('blur', function () {
      el.inMonths.value = state.months;
    });

    el.price.addEventListener('input', function () {
      state.price = clamp(moneyValue(el.price.value), 0, C.LIMITS.price.max);
      if (state.downMode === 'amount') state.downValue = Math.min(state.downValue, state.price);
      syncForm();
      renderResult();
      saveState();
    });
    bindMoneyField(el.price, function () { return state.price; });
    $$('.chips [data-price]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.price = parseInt(b.getAttribute('data-price'), 10) || 0;
        if (state.downMode === 'amount') state.downValue = Math.min(state.downValue, state.price);
        refresh();
      });
    });

    el.down.addEventListener('input', function () {
      if (state.downMode === 'percent') {
        var pv = parseFloat(el.down.value.replace(/[^0-9.]/g, '')) || 0;
        state.downValue = clamp(pv, 0, 100);
        if (pv > 100) el.down.value = '100';
      } else {
        state.downValue = clamp(moneyValue(el.down.value), 0, state.price);
      }
      syncForm();
      renderResult();
      saveState();
    });
    el.down.addEventListener('focus', function () {
      el.down.value = state.downMode === 'percent' ? numNice(state.downValue, 1) : digitsOf(state.downValue);
      try { el.down.select(); } catch (e) { /* 무시 */ }
    });
    el.down.addEventListener('blur', function () {
      el.down.value = state.downMode === 'percent' ? numNice(state.downValue, 1) : moneyText(state.downValue);
    });
    $$('.chips [data-down-pct]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.downMode = 'percent';
        state.downValue = parseFloat(b.getAttribute('data-down-pct')) || 0;
        refresh();
      });
    });

    el.rate.addEventListener('input', function () {
      var rv = parseFloat(el.rate.value) || 0;
      state.annualRate = clamp(rv, 0, 25);
      if (rv > 25) el.rate.value = '25';
      else if (rv < 0) el.rate.value = '0';
      var kindState = state.annualRate;
      el.rateHelp.textContent = kindState === 0
        ? '무이자 할부입니다. 총 이자 없이 원금만 나눠 냅니다.'
        : '2026년 10월 여신금융협회 공시 최저금리 평균은 36개월 5.68%, 60개월 5.77%입니다. 실제 금리는 신용점수·선수금 비율에 따라 달라집니다.';
      syncChips('.chips [data-rate]', 'data-rate', state.annualRate, 0.01);
      renderResult();
      saveState();
    });
    $$('.chips [data-rate]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.annualRate = parseFloat(b.getAttribute('data-rate')) || 0;
        refresh();
      });
    });

    el.taxRate.addEventListener('input', function () {
      var tv = parseFloat(el.taxRate.value) || 0;
      state.taxRate = clamp(tv, 0, 20);
      if (tv > 20) el.taxRate.value = '20';
      else if (tv < 0) el.taxRate.value = '0';
      syncForm();
      renderResult();
      saveState();
    });
    el.exemptionChk.addEventListener('change', function () {
      state.applyExemption = el.exemptionChk.checked;
      refresh();
    });
    el.cc.addEventListener('input', function () {
      state.cc = clamp(moneyValue(el.cc.value), 0, 10000);
      syncChips('.chips [data-cc]', 'data-cc', state.cc);
      syncForm();
      renderResult();
      saveState();
    });
    bindMoneyField(el.cc, function () { return state.cc; });
    $$('.chips [data-cc]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cc = parseInt(b.getAttribute('data-cc'), 10) || 0;
        refresh();
      });
    });
    el.extra.addEventListener('input', function () {
      state.extraCost = clamp(moneyValue(el.extra.value), 0, C.LIMITS.extra.max);
      renderResult();
      saveState();
    });
    bindMoneyField(el.extra, function () { return state.extraCost; });

    el.rentChk.addEventListener('change', function () {
      state.rentOn = el.rentChk.checked;
      if (state.rentOn) el.rentBox.open = true;
      refresh();
    });
    [['rentMonthly', 'rentMonthly'], ['rentDeposit', 'rentDeposit'], ['insurance', 'insuranceMonthly']].forEach(function (pair) {
      var input = el[pair[0]];
      input.addEventListener('input', function () {
        state[pair[1]] = clamp(moneyValue(input.value), 0, C.LIMITS[pair[1] === 'insuranceMonthly' ? 'insurance' : pair[1]].max);
        renderResult();
        saveState();
      });
      bindMoneyField(input, function () { return state[pair[1]]; });
    });
    el.residual.addEventListener('input', function () {
      state.residualPct = clamp(parseFloat(el.residual.value) || 0, 0, 100);
      renderResult();
      saveState();
    });

    el.shareBtn.addEventListener('click', doShare);
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    initTheme();
    bindEvents();
    initAds();
    initPromo();
    initInstall();
    initSW();
    if (el.dataDate) el.dataDate.textContent = C.DATA_DATE;
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    refresh();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
