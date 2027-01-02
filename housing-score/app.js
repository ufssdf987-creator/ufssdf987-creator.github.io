/*!
 * app.js — 2027 주택청약 가점·분양자금 계산기 (51호)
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

  var C = window.HousingScoreCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'hsc.state.v1';
  var THEME_KEY = 'hsc.theme';
  var TABS = ['score', 'fund'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(Math.abs(n || 0))); }
  function pct(v, d) { return (v * 100).toFixed(d == null ? 1 : d) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function wonShort(v) {
    var n = Math.round(Math.abs(v || 0));
    var sign = (v || 0) < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man ? ' ' + nf.format(man) + '만' : '') + '원';
    }
    if (n >= 10000000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    if (n >= 100000) {
      var m = (n / 10000).toFixed(1);
      if (m.slice(-2) === '.0') m = m.slice(0, -2);
      return sign + m + '만원';
    }
    return sign + nf.format(n) + '원';
  }

  var state = {
    tab: 'score',
    houseYear: 0, houseMonth: 0,
    dependents: 0,
    accYear: 0, accMonth: 0,
    spouseYear: 0,
    ownsHome: false, under30: false,
    price: 0, contract: 10, mid: 60, balance: 30, months: 30,
    options: 0, areaOver85: false,
    cash: 0, income: 0, existing: 0,
    rate: 4.5, years: 30, stress: 0.75,
    midLoan: true, midRate: 5.0
  };

  var MAX = {
    houseYear: 50, houseMonth: 11, dependents: 6, accYear: 50, accMonth: 11, spouseYear: 50,
    price: 5000000000, contract: 100, mid: 100, balance: 100, months: 120,
    options: 300000000, cash: 5000000000, income: 500000000, existing: 300000000,
    rate: 20, years: 50, stress: 5, midRate: 20
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    Object.keys(MAX).forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = clamp(v, 0, MAX[k]);
    });
    ['houseYear', 'houseMonth', 'dependents', 'accYear', 'accMonth', 'spouseYear', 'months', 'years'].forEach(function (k) {
      state[k] = Math.round(state[k]);
    });
    ['ownsHome', 'under30', 'areaOver85', 'midLoan'].forEach(function (k) {
      if (typeof raw[k] === 'boolean') state[k] = raw[k];
    });
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  var el = {};

  function cacheEls() {
    el.houseYear = $('#inHouseYear');
    el.houseMonth = $('#inHouseMonth');
    el.famValue = $('#famValue');
    el.accYear = $('#inAccYear');
    el.accMonth = $('#inAccMonth');
    el.spouseYear = $('#inSpouseYear');
    el.ownsHome = $('#ownsHome');
    el.under30 = $('#under30');
    el.qsScore = $('#qsScore');
    el.qsNext = $('#qsNext');
    el.qsFamily = $('#qsFamily');
    el.scoreAmount = $('#scoreAmount');
    el.scoreSub = $('#scoreSub');
    el.scoreBadge = $('#scoreBadge');
    el.scorePercent = $('#scorePercent');
    el.scoreBar = $('#scoreBar');
    el.scoreBarFill = $('#scoreBarFill');
    el.scoreRows = $('#scoreRows');
    el.statHouse = $('#statHouse');
    el.statFamily = $('#statFamily');
    el.statAccount = $('#statAccount');
    el.statNext = $('#statNext');
    el.scoreInsight = $('#scoreInsight');
    el.scoreTips = $('#scoreTips');
    el.price = $('#inPrice');
    el.contract = $('#inContract');
    el.mid = $('#inMid');
    el.balance = $('#inBalance');
    el.months = $('#inMonths');
    el.options = $('#inOptions');
    el.areaOver85 = $('#areaOver85');
    el.cash = $('#inCash');
    el.income = $('#inIncome');
    el.existing = $('#inExisting');
    el.rate = $('#inRate');
    el.years = $('#inYears');
    el.stress = $('#inStress');
    el.midLoan = $('#midLoan');
    el.midRate = $('#inMidRate');
    el.fundAmount = $('#fundAmount');
    el.fundSub = $('#fundSub');
    el.fundBadge = $('#fundBadge');
    el.fundRows = $('#fundRows');
    el.statContract = $('#statContract');
    el.statMid = $('#statMid');
    el.statBalance = $('#statBalance');
    el.statTax = $('#statTax');
    el.fundInsight = $('#fundInsight');
    el.scheduleBody = $('#scheduleTable tbody');
    el.midInterestNote = $('#midInterestNote');
    el.dsrRows = $('#dsrRows');
    el.dsrInsight = $('#dsrInsight');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.toast = $('#toast');
  }

  function fillInputs() {
    el.houseYear.value = state.houseYear || '';
    el.houseMonth.value = state.houseMonth || '';
    el.famValue.textContent = state.dependents;
    el.accYear.value = state.accYear || '';
    el.accMonth.value = state.accMonth || '';
    el.spouseYear.value = state.spouseYear || '';
    el.ownsHome.checked = state.ownsHome;
    el.under30.checked = state.under30;
    el.price.value = state.price || '';
    el.contract.value = state.contract;
    el.mid.value = state.mid;
    el.balance.value = state.balance;
    el.months.value = state.months;
    el.options.value = state.options || '';
    el.areaOver85.checked = state.areaOver85;
    el.cash.value = state.cash || '';
    el.income.value = state.income || '';
    el.existing.value = state.existing || '';
    el.rate.value = state.rate;
    el.years.value = state.years;
    el.stress.value = state.stress;
    el.midLoan.checked = state.midLoan;
    el.midRate.value = state.midRate;
  }

  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function scoreInput() {
    return {
      houseYears: state.houseYear + state.houseMonth / 12,
      dependents: state.dependents,
      accountYears: state.accYear + state.accMonth / 12,
      spouseYears: state.spouseYear,
      ownsHome: state.ownsHome,
      under30Single: state.under30
    };
  }

  function renderScore() {
    var s = C.score(scoreInput());
    var next = C.nextYear(scoreInput());
    var famExtra = C.withExtraFamily(scoreInput(), 1);

    el.qsScore.textContent = s.total > 0 ? s.total + '점' : '0점';
    el.qsNext.textContent = next.total + '점';
    el.qsFamily.textContent = famExtra.total + '점';

    el.scoreAmount.textContent = s.total;
    el.scoreSub.textContent = '84점 만점 · 남은 ' + s.missing + '점 · 84점의 ' + s.percent.toFixed(1) + '%';
    el.scorePercent.textContent = s.percent.toFixed(1) + '%';
    el.scoreBar.setAttribute('aria-valuenow', String(Math.round(s.percent)));
    el.scoreBarFill.style.width = s.percent + '%';
    el.scoreBadge.textContent = s.total >= 60 ? '60점대' : s.total >= 40 ? '40점대' : s.total > 0 ? '가점 시작' : '84점 만점';
    el.scoreBadge.setAttribute('data-tier', s.total >= 60 ? '1' : s.total >= 40 ? '2' : '3');

    el.scoreRows.innerHTML = rows([
      { label: '무주택기간', note: yearLabel(state.houseYear, state.houseMonth), value: s.house + ' / 32점' },
      { label: '부양가족수', note: state.dependents + '명', value: s.family + ' / 35점' },
      { label: '청약통장 가입기간', note: yearLabel(state.accYear, state.accMonth), value: s.account + ' / 17점' },
      { label: '합계', value: s.total + ' / 84점', strong: true }
    ]);

    el.statHouse.textContent = s.house + '점';
    el.statFamily.textContent = s.family + '점';
    el.statAccount.textContent = s.account + '점';
    el.statNext.textContent = next.total + '점';

    el.scoreInsight.textContent = scoreInsight(s, next);

    var tips = [];
    if (s.house < 32) {
      tips.push({ icon: '⏳', title: '무주택기간 ' + s.house + '점 → 32점', body: '15년을 채우면 32점입니다. 지금 ' + yearLabel(state.houseYear, state.houseMonth) + '이라 ' + Math.max(0, 15 - (state.houseYear + state.houseMonth / 12)).toFixed(1) + '년 남았습니다. 매년 2점씩 오릅니다.', tag: '+' + (32 - s.house) + '점' });
    }
    if (s.family < 35) {
      tips.push({ icon: '👨‍👩‍👧', title: '부양가족 1명 추가하면', body: '같은 등본에 있는 배우자·자녀·만 65세 이상 부모님을 올리면 5점이 오릅니다. 3년 이상 등본이 유지돼야 인정됩니다.', tag: '+' + (C.withExtraFamily(scoreInput(), 1).family - s.family) + '점' });
    }
    if (s.account < 17 && state.spouseYear <= 0) {
      tips.push({ icon: '💳', title: '배우자 통장 합산', body: '배우자 통장 가입기간의 50%를 같은 표로 환산해 최대 3점까지 더할 수 있습니다. 요건은 청약홈에서 확인하세요.', tag: '최대 +3점' });
    }
    if (next.total > s.total) {
      tips.push({ icon: '📅', title: '1년 뒤 ' + next.total + '점', body: '무주택기간 2점·통장 1점이 오릅니다. 지금 넣을 수 있는 단지와 1년 뒤 노릴 단지를 나눠 보세요.', tag: '+' + (next.total - s.total) + '점' });
    }
    if (state.ownsHome || state.under30) {
      tips.push({ icon: '🏠', title: '무주택기간 점수가 0점입니다', body: state.ownsHome ? '유주택 세대는 무주택기간 점수를 받을 수 없습니다. 주택을 처분하면 처분일부터 다시 셉니다.' : '만 30세 미만 미혼은 무주택기간을 세지 않습니다. 30세가 되면 그때부터 점수가 붙습니다.', tag: '0점' });
    }
    if (!tips.length) {
      tips.push({ icon: '✅', title: '가점을 거의 다 채웠습니다', body: '남은 것은 당첨될 단지를 고르는 일입니다. 청약홈에서 단지별 경쟁률과 가점 통계를 확인하세요.', tag: '만점 근접' });
    }
    el.scoreTips.innerHTML = tips.map(function (t) {
      return '<div class="save-point"><span class="sp-icon" aria-hidden="true">' + t.icon + '</span>' +
        '<div class="sp-body"><p class="sp-title">' + t.title + '</p><p class="sp-text">' + t.body + '</p></div>' +
        '<span class="sp-tag">' + t.tag + '</span></div>';
    }).join('');
  }

  function yearLabel(y, m) {
    return (y || 0) + '년 ' + (m || 0) + '개월';
  }

  function scoreInsight(s, next) {
    if (s.total === 0) {
      return '아직 입력한 기간이 없습니다. 무주택기간과 통장 가입기간을 넣으면 점수가 나옵니다.';
    }
    if (s.house === 0) {
      return '무주택기간 점수가 0점이라 84점 중 ' + s.total + '점입니다. 유주택이거나 만 30세 미만이면 이 항목은 비어 있습니다.';
    }
    if (s.percent >= 80) {
      return '84점 중 ' + s.total + '점으로 상위권입니다. 단지별 커트라인은 다르지만, 가점제 물량이라면 충분히 노려볼 수 있습니다.';
    }
    if (next.total > s.total) {
      return '지금 ' + s.total + '점이고 1년 뒤에는 ' + next.total + '점이 됩니다. 무주택기간이 ' + s.house + '점이라 매년 2점씩 오르는 중입니다.';
    }
    return '84점 중 ' + s.total + '점입니다. 부양가족을 올리거나 배우자 통장을 합산하면 더 오를 수 있습니다.';
  }

  function fundInput() {
    return {
      price: state.price,
      contractRate: state.contract,
      midRate: state.mid,
      balanceRate: state.balance,
      months: state.months,
      ownCash: state.cash,
      income: state.income,
      existingAnnual: state.existing,
      rate: state.rate,
      years: state.years,
      stressRate: state.stress,
      midLoan: state.midLoan,
      midLoanRate: state.midRate,
      options: state.options,
      etc: 0,
      areaOver85: state.areaOver85
    };
  }

  var fundRes = null;

  function renderFund() {
    var p = C.plan(fundInput());
    fundRes = p;

    if (!(p.price > 0)) {
      el.fundAmount.textContent = '0';
      el.fundSub.textContent = '분양가와 보유 현금을 넣으면 계산됩니다.';
      el.fundBadge.textContent = '입력 대기';
      el.fundBadge.removeAttribute('data-tier');
      el.fundRows.innerHTML = rows([
        { label: '분양가', value: '0원' },
        { label: '취득세', value: '0원' },
        { label: '총 필요자금', value: '0원' }
      ]);
      el.statContract.textContent = '—';
      el.statMid.textContent = '—';
      el.statBalance.textContent = '—';
      el.statTax.textContent = '—';
      el.fundInsight.textContent = '분양가와 보유 현금을 넣으면 계약금·중도금·잔금과 대출 필요액이 나옵니다.';
      el.scheduleBody.innerHTML = '';
      el.midInterestNote.textContent = '';
      el.dsrRows.innerHTML = '';
      el.dsrInsight.textContent = '';
      return;
    }

    el.fundAmount.textContent = won(p.totalNeed);
    el.fundSub.textContent = '분양가 ' + wonShort(p.price) + ' + 부대비용 ' + wonShort(p.extraCost) + ' · 보유 현금 ' + wonShort(p.ownCash);
    el.fundBadge.textContent = p.loanNeeded > 0 ? '대출 ' + wonShort(p.loanNeeded) : '현금으로 가능';
    el.fundBadge.setAttribute('data-tier', p.loanNeeded <= 0 ? '1' : (p.ownCash >= p.totalNeed * 0.3 ? '2' : '3'));

    el.fundRows.innerHTML = rows([
      { label: '분양가', value: won(p.price) + '원' },
      { label: '계약금', note: Math.round(p.ratios.contract * 100) + '%', value: won(p.contract) + '원' },
      { label: '중도금', note: Math.round(p.ratios.mid * 100) + '%', value: won(p.mid) + '원' },
      { label: '잔금', note: Math.round(p.ratios.balance * 100) + '%' + (p.remainder > 0 ? ' + 잔여' : ''), value: won(p.balance + p.remainder) + '원' },
      { label: '취득세·지방교육세', note: p.tax.label, value: won(p.tax.tax + p.tax.edu) + '원' },
      { label: '농어촌특별세', note: state.areaOver85 ? '85㎡ 초과' : '85㎡ 이하 면제', value: won(p.tax.agri) + '원' },
      { label: '옵션·인테리어', value: won(p.options) + '원' },
      { label: '총 필요자금', value: won(p.totalNeed) + '원', strong: true },
      { label: '보유 현금', value: won(p.ownCash) + '원' },
      { label: '중도금 대출', note: state.midLoan ? '이자후불제' : '사용 안 함', value: won(p.midLoan) + '원' },
      { label: '잔금 대출(주담대)', note: '남은 금액', value: won(p.balanceLoan) + '원' },
      { label: '필요 대출 합계', value: won(p.midLoan + p.balanceLoan) + '원', strong: true }
    ]);

    el.statContract.textContent = wonShort(p.contract);
    el.statMid.textContent = wonShort(p.mid);
    el.statBalance.textContent = wonShort(p.balance + p.remainder);
    el.statTax.textContent = wonShort(p.extraCost);

    var earlyNeed = p.contract + p.midOwn;
    var earlyShort = Math.max(0, earlyNeed - p.ownCash);
    el.fundInsight.textContent = earlyShort > 0
      ? '계약금과 중도금 자기부담 ' + wonShort(earlyNeed) + ' 중 보유 현금이 ' + wonShort(p.ownCash) + '이라 ' + wonShort(earlyShort) + ' 부족합니다. 잔금 대출 전에 단기 자금을 마련해야 합니다.'
      : '계약금·중도금 자기부담 ' + wonShort(earlyNeed) + '은 보유 현금으로 커버됩니다. 잔금 때 ' + wonShort(p.balanceLoan) + ' 대출이 필요하고, 월 상환액은 약 ' + wonShort(p.pay.monthly) + '입니다.';

    el.scheduleBody.innerHTML = p.schedule.map(function (r) {
      return '<tr><th scope="row">' + r.when + '</th><td>' + r.label + '</td><td>' + won(r.amount) + '원</td></tr>';
    }).join('');

    el.midInterestNote.textContent = state.midLoan && p.midLoan > 0
      ? '중도금 대출 ' + wonShort(p.midLoan) + '의 이자 ' + wonShort(p.midInterest) + '은 ' + state.months + '개월·연 ' + state.midRate + '% 기준입니다. 이자후불제면 입주 때 잔금과 함께 나갑니다.'
      : '중도금 대출을 쓰지 않으면 중도금 ' + wonShort(p.mid) + '을 직접 마련해야 합니다.';

    renderDsr(p);
  }

  function renderDsr(p) {
    if (p.income <= 0) {
      el.dsrRows.innerHTML = rows([
        { label: '월 상환액', note: '스트레스 금리 ' + p.stressRate.toFixed(2) + '% · ' + p.years + '년', value: won(p.pay.monthly) + '원' },
        { label: '연 원리금', value: won(p.annualTotal) + '원' },
        { label: 'DSR', note: '연소득을 넣으면 계산', value: '—' }
      ]);
      el.dsrInsight.textContent = '연소득을 넣으면 DSR과 최대 대출 한도가 나옵니다. 지금 조건의 월 상환액은 ' + wonShort(p.pay.monthly) + '입니다.';
      return;
    }
    var dsrPct = p.dsr * 100;
    var ok = p.dsr <= p.dsrLimit;
    el.dsrRows.innerHTML = rows([
      { label: '월 상환액', note: '스트레스 금리 ' + p.stressRate.toFixed(2) + '% · ' + p.years + '년', value: won(p.pay.monthly) + '원' },
      { label: '연 원리금', note: '기존 ' + wonShort(p.existingAnnual) + ' 포함', value: won(p.annualTotal) + '원' },
      { label: '연소득', value: won(p.income) + '원' },
      { label: 'DSR', note: '기준 ' + (p.dsrLimit * 100) + '%', value: dsrPct.toFixed(1) + '%' },
      { label: 'DSR 한도 내 최대 대출', value: won(p.maxLoan) + '원', strong: true },
      { label: 'DSR 기준 최대 분양가', note: '보유 현금 포함', value: won(p.maxPrice) + '원', strong: true }
    ]);
    el.dsrInsight.textContent = ok
      ? 'DSR ' + dsrPct.toFixed(1) + '%로 기준(' + (p.dsrLimit * 100) + '%) 이내입니다. 같은 소득으로 최대 ' + wonShort(p.maxLoan) + '까지 빌릴 수 있습니다.'
      : 'DSR ' + dsrPct.toFixed(1) + '%로 기준(' + (p.dsrLimit * 100) + '%)을 넘습니다. 기존 대출을 줄이거나 기간을 늘리지 않으면 이 조건으로는 대출이 어렵습니다.';
    if (p.midLoan > 0) {
      el.dsrInsight.textContent += ' 중도금 대출 ' + wonShort(p.midLoan) + '은 잔금대출로 전환될 때 DSR에 합산됩니다.';
    }
  }

  function promoItem(it, rel) {
    return '<div class="promo-item">' +
      '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🛍️') + '</span>' +
      '<div class="promo-body"><p class="promo-name">' + it.name + '</p>' +
      '<p class="promo-meta">' + (it.tag || '') + '</p></div>' +
      '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="' + rel + '">' + (it.cta || '쿠팡에서 보기') + '</a></div>';
  }

  function initPromo() {
    var c = CFG.coupang || {};
    var items = (c.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
    } else {
      el.promoSection.hidden = false;
      el.promoHeading.textContent = c.heading || '당첨되면 바로 쓸 입주 준비물';
      el.promoSub.textContent = c.subheading || '';
      el.promoDisclosure.textContent = c.disclosure || '';
      el.promoList.innerHTML = items.map(function (it) { return promoItem(it, 'sponsored nofollow noopener'); }).join('');
    }
    var dis = $('#footerDisclosure');
    if (dis && items.length && c.disclosure) {
      dis.hidden = false;
      dis.textContent = c.disclosure;
    }
  }

  var toastTimer = null;
  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2400);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했습니다.'); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('결과를 복사했습니다.'); } catch (e) { toast('복사가 막혔습니다. 길게 눌러 복사해 주세요.'); }
    document.body.removeChild(ta);
  }

  function shareScore() {
    var s = C.score(scoreInput());
    return ['[청약 가점 84점 계산]',
      '무주택 ' + yearLabel(state.houseYear, state.houseMonth) + ' → ' + s.house + '점',
      '부양가족 ' + state.dependents + '명 → ' + s.family + '점',
      '통장 ' + yearLabel(state.accYear, state.accMonth) + ' → ' + s.account + '점',
      '합계 ' + s.total + ' / 84점',
      CFG.siteUrl || 'https://ufssdf987-creator.github.io/housing-score/'].join('\n');
  }

  function shareFund() {
    if (!fundRes || !(fundRes.price > 0)) return '분양가를 먼저 넣어 주세요.';
    var p = fundRes;
    return ['[분양 자금 계획]',
      '분양가 ' + won(p.price) + '원 (계약금 ' + won(p.contract) + ' / 중도금 ' + won(p.mid) + ' / 잔금 ' + won(p.balance + p.remainder) + ')',
      '취득세·부대비용 ' + won(p.extraCost) + '원',
      '총 필요자금 ' + won(p.totalNeed) + '원',
      '필요 대출 ' + won(p.midLoan + p.balanceLoan) + '원 (월 ' + won(p.pay.monthly) + '원)',
      p.dsr !== null ? 'DSR ' + (p.dsr * 100).toFixed(1) + '%' : '',
      CFG.siteUrl || 'https://ufssdf987-creator.github.io/housing-score/'].filter(Boolean).join('\n');
  }

  function bindNumber(inputEl, key) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(inputEl.value));
      state[key] = isFinite(v) ? clamp(v, 0, MAX[key] || 1e12) : 0;
      update();
    });
    inputEl.addEventListener('blur', function () {
      inputEl.value = state[key] ? (MAX[key] <= 100 ? state[key] : Math.round(state[key])) : '';
    });
  }

  function setField(field, value) {
    var map = {
      price: ['price', el.price], cash: ['cash', el.cash], stress: ['stress', el.stress],
      options: ['options', el.options]
    };
    var m = map[field];
    if (!m) return;
    state[m[0]] = clamp(value, 0, MAX[m[0]] || 1e12);
    if (m[1]) m[1].value = state[m[0]] || (m[0] === 'stress' ? 0 : '');
    update();
  }

  function updateBadges() {
    var map = [
      ['houseBadge', yearLabel(state.houseYear, state.houseMonth)],
      ['familyBadge', state.dependents + '명'],
      ['accountBadge', yearLabel(state.accYear, state.accMonth)],
      ['spouseHint', state.spouseYear > 0 ? state.spouseYear + '년 합산' : '없음'],
      ['priceBadge', state.price > 0 ? wonShort(state.price) : '0원'],
      ['cashBadge', state.cash > 0 ? wonShort(state.cash) : '0원'],
      ['stressBadge', state.stress + '%p'],
      ['midHint', state.midLoan ? '사용' : '사용 안 함']
    ];
    map.forEach(function (m) {
      var n = document.getElementById(m[0]);
      if (n) n.textContent = m[1];
    });
    var ratio = $('#ratioNote');
    if (ratio) {
      var sum = state.contract + state.mid + state.balance;
      ratio.textContent = '계약금 ' + state.contract + '% + 중도금 ' + state.mid + '% + 잔금 ' + state.balance + '% = ' + sum + '%'
        + (sum === 100 ? '. 남는 금액은 잔금에 더합니다.' : ' — 100%가 아니면 ' + (sum < 100 ? '남는 ' + (100 - sum) + '%를 잔금에 더합니다.' : '초과분은 잔금에서 뺍니다.'));
    }
  }

  function update() {
    renderScore();
    renderFund();
    updateBadges();
    saveState();
  }

  function initTabs() {
    var tabs = $$('.tab');
    var panels = { score: $('#panelScore'), fund: $('#panelFund') };
    function show(id) {
      state.tab = id;
      tabs.forEach(function (t) {
        var on = t.getAttribute('data-tab') === id;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      Object.keys(panels).forEach(function (k) {
        if (!panels[k]) return;
        var on = k === id;
        panels[k].classList.toggle('is-active', on);
        panels[k].hidden = !on;
      });
      if (window.gtag) window.gtag('event', 'tab_switch', { tab: id });
      saveState();
    }
    tabs.forEach(function (t) {
      t.addEventListener('click', function () { show(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var i = TABS.indexOf(t.getAttribute('data-tab'));
        var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        show(next);
        var nt = $('.tab[data-tab="' + next + '"]');
        if (nt) nt.focus();
      });
    });
    show(TABS.indexOf(state.tab) >= 0 ? state.tab : 'score');
  }

  function initTheme() {
    var btn = $('#themeBtn');
    var icon = $('#themeIcon');
    function apply(mode) {
      document.documentElement.setAttribute('data-theme', mode);
      if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
    }
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
    if (saved !== 'dark' && saved !== 'light') {
      saved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    apply(saved);
    if (btn) btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 무시 */ }
    });
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (!btn) return;
    var deferred = null;
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) { toast('브라우저 메뉴에서 "홈 화면에 추가"를 눌러 주세요.'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  function initToggles() {
    var binds = [
      ['ownsHome', 'ownsHome'], ['under30', 'under30'], ['areaOver85', 'areaOver85'], ['midLoan', 'midLoan']
    ];
    binds.forEach(function (b) {
      var node = document.getElementById(b[0]);
      if (!node) return;
      node.addEventListener('change', function () {
        state[b[1]] = node.checked;
        update();
      });
    });
  }

  function initSteppers() {
    var minus = $('#famMinus'), plus = $('#famPlus'), out = $('#famValue');
    function set(v) {
      state.dependents = clamp(v, 0, 6);
      if (out) out.textContent = state.dependents;
      update();
    }
    if (minus) minus.addEventListener('click', function () { set(state.dependents - 1); });
    if (plus) plus.addEventListener('click', function () { set(state.dependents + 1); });
  }

  function initChips() {
    $$('.chips button[data-field]').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-field');
        var v = parseFloat(b.getAttribute('data-value'));
        setField(f, isFinite(v) ? v : 0);
        var group = b.parentNode;
        if (group) $$('button', group).forEach(function (o) { o.classList.toggle('is-active', o === b); });
      });
    });
    $$('[data-house]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.houseYear = parseFloat(b.getAttribute('data-house')) || 0;
        state.houseMonth = 0;
        el.houseYear.value = state.houseYear || '';
        el.houseMonth.value = '';
        update();
      });
    });
    $$('[data-acc]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.accYear = parseFloat(b.getAttribute('data-acc')) || 0;
        state.accMonth = 0;
        el.accYear.value = state.accYear || '';
        el.accMonth.value = '';
        update();
      });
    });
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* 무시 */ });
      });
    }
  }

  function boot() {
    cacheEls();
    loadState();
    fillInputs();
    bindNumber(el.houseYear, 'houseYear');
    bindNumber(el.houseMonth, 'houseMonth');
    bindNumber(el.accYear, 'accYear');
    bindNumber(el.accMonth, 'accMonth');
    bindNumber(el.spouseYear, 'spouseYear');
    bindNumber(el.price, 'price');
    bindNumber(el.contract, 'contract');
    bindNumber(el.mid, 'mid');
    bindNumber(el.balance, 'balance');
    bindNumber(el.months, 'months');
    bindNumber(el.options, 'options');
    bindNumber(el.cash, 'cash');
    bindNumber(el.income, 'income');
    bindNumber(el.existing, 'existing');
    bindNumber(el.rate, 'rate');
    bindNumber(el.years, 'years');
    bindNumber(el.stress, 'stress');
    bindNumber(el.midRate, 'midRate');
    initToggles();
    initSteppers();
    initChips();
    initTabs();
    initTheme();
    initInstall();
    initPromo();
    initServiceWorker();
    update();

    var b1 = $('#shareScore');
    if (b1) b1.addEventListener('click', function () { copyText(shareScore()); });
    var b2 = $('#shareFund');
    if (b2) b2.addEventListener('click', function () { copyText(shareFund()); });

    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
    var date = $('#dataDate');
    if (date) date.textContent = '2027-01-02';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
