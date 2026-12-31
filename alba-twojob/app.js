/*!
 * app.js — 2026 알바·투잡 실수령 & N잡 세금 계산기 (50호)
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

  var C = window.AlbaTwoJobCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'atj.state.v1';
  var THEME_KEY = 'atj.theme';
  var TABS = ['alba', 'side'];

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
    tab: 'alba',
    hourly: 0,
    weekly: 0,
    days: 5,
    overtime: 0,
    night: 0,
    holidayWork: 0,
    payType: 'freelance',
    dependents: 0,
    children: 0,
    dayGross: 0,
    sideMonthly: 0,
    sideMonths: 12,
    expenseMode: 'zero',
    customUnit: 'won',
    expenseAmount: 0,
    expenseRate: 10,
    standardRatePct: 0,
    majorExpense: 0,
    dep: 0,
    kid: 0,
    dayWithheld: 0,
    year: 2027,
    withholdingException: false
  };

  var MAX = {
    hourly: 1000000, weekly: 80, days: 7, overtime: 200, night: 200, holidayWork: 100,
    dayGross: 200000000, sideMonthly: 20000000, sideMonths: 12, expenseRate: 100,
    expenseAmount: 2000000000, standardRatePct: 100, majorExpense: 2000000000,
    dep: 10, kid: 10, dayWithheld: 100000000
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    Object.keys(MAX).forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = clamp(v, 0, MAX[k]);
    });
    ['days', 'dependents', 'children', 'dep', 'kid', 'sideMonths'].forEach(function (k) {
      state[k] = Math.round(state[k]);
    });
    if (raw.payType === 'employee' || raw.payType === 'freelance') state.payType = raw.payType;
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
    state.year = Number(raw.year) === 2027 ? 2027 : 2026;
    state.withholdingException = !!raw.withholdingException;
    /* 경비 처리 방식 — 예전 저장값(expenseMode 없음)은 입력한 경비율(%)을 그대로 이어 씁니다 */
    var EXP_MODES = ['zero', 'custom', 'simple', 'standard'];
    if (EXP_MODES.indexOf(raw.expenseMode) >= 0) state.expenseMode = raw.expenseMode;
    else if (raw.expenseRate !== undefined && parseFloat(raw.expenseRate) > 0) { state.expenseMode = 'custom'; state.customUnit = 'pct'; }
    else state.expenseMode = 'zero';
    if (raw.customUnit === 'pct' || raw.customUnit === 'won') state.customUnit = raw.customUnit;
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
    el.hourly = $('#inHourly');
    el.weekly = $('#inWeekly');
    el.daysValue = $('#daysValue');
    el.overtime = $('#inOvertime');
    el.night = $('#inNight');
    el.holidayWork = $('#inHolidayWork');
    el.qsGross = $('#qsGross');
    el.qsHoliday = $('#qsHoliday');
    el.qsNet = $('#qsNet');
    el.qsNetLabel = $('#qsNetLabel');
    el.paytypeFreelanceLabel = $('#paytypeFreelanceLabel');
    el.cmpHeadFreelance = $('#cmpHeadFreelance');
    el.sideCardSub = $('#sideCardSub');
    el.sideWithholdingNote = $('#sideWithholdingNote');
    el.sideStatWithheldLabel = $('#sideStatWithheldLabel');
    el.excInput = $('#inWithholdingException');
    el.totalLabel = $('#totalLabel');
    el.totalAmount = $('#totalAmount');
    el.totalSub = $('#totalSub');
    el.netBadge = $('#netBadge');
    el.breakRows = $('#breakRows');
    el.statGross = $('#statGross');
    el.statDeduct = $('#statDeduct');
    el.statAnnual = $('#statAnnual');
    el.statEffective = $('#statEffective');
    el.insight = $('#calcInsight');
    el.payRows = $('#payRows');
    el.holidayNote = $('#holidayNote');
    el.compareInsight = $('#compareInsight');
    el.dayGross = $('#inDayGross');
    el.sideMonthly = $('#inSideMonthly');
    el.sideMonths = $('#inSideMonths');
    el.expenseRate = $('#inExpenseRate');
    el.expenseAmount = $('#inExpenseAmount');
    el.standardRate = $('#inStandardRate');
    el.majorExpense = $('#inMajorExpense');
    el.depValue = $('#depValue');
    el.kidValue = $('#kidValue');
    el.dayWithheld = $('#inDayWithheld');
    el.dayWithheldHint = $('#dayWithheldHint');
    el.qsSideRevenue = $('#qsSideRevenue');
    el.qsSettle = $('#qsSettle');
    el.qsHealth = $('#qsHealth');
    el.sideTotalLabel = $('#sideTotalLabel');
    el.sideTotalAmount = $('#sideTotalAmount');
    el.sideTotalSub = $('#sideTotalSub');
    el.sideBadge = $('#sideBadge');
    el.sideRows = $('#sideRows');
    el.sideStatTax = $('#sideStatTax');
    el.sideStatWithheld = $('#sideStatWithheld');
    el.sideStatRate = $('#sideStatRate');
    el.sideStatHealth = $('#sideStatHealth');
    el.sideInsight = $('#sideInsight');
    el.healthInsight = $('#healthInsight');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.toast = $('#toast');
  }

  function fillInputs() {
    el.hourly.value = state.hourly || '';
    el.weekly.value = state.weekly || '';
    el.daysValue.textContent = state.days;
    el.overtime.value = state.overtime || '';
    el.night.value = state.night || '';
    el.holidayWork.value = state.holidayWork || '';
    el.dayGross.value = state.dayGross || '';
    el.sideMonthly.value = state.sideMonthly || '';
    el.sideMonths.value = state.sideMonths || '';
    el.expenseRate.value = state.expenseRate;
    if (el.expenseAmount) el.expenseAmount.value = state.expenseAmount || '';
    if (el.standardRate) el.standardRate.value = state.standardRatePct || '';
    if (el.majorExpense) el.majorExpense.value = state.majorExpense || '';
    paintExpenseUi();
    el.depValue.textContent = state.dep;
    el.kidValue.textContent = state.kid;
    el.dayWithheld.value = state.dayWithheld || '';
    if (el.excInput) el.excInput.checked = !!state.withholdingException;
    $$('[data-paytype]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-paytype') === state.payType);
    });
  }

  function paintExpenseUi() {
    $$('#expenseModeChips button[data-exp-mode]').forEach(function (b) {
      var on = b.getAttribute('data-exp-mode') === state.expenseMode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#expUnitChips button[data-exp-unit]').forEach(function (b) {
      var on = b.getAttribute('data-exp-unit') === state.customUnit;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var pc = $('#expCustomPanel'); if (pc) pc.hidden = state.expenseMode !== 'custom';
    var ps = $('#expStandardPanel'); if (ps) ps.hidden = state.expenseMode !== 'standard';
    var sn = $('#expSimpleNote'); if (sn) sn.hidden = state.expenseMode !== 'simple';
    var aw = $('#expAmountWrap'); if (aw) aw.hidden = state.customUnit !== 'won';
    var rw = $('#expRateWrap'); if (rw) rw.hidden = state.customUnit !== 'pct';
    var warn = $('#expOver36Warn'); if (warn) warn.hidden = !((state.sideMonthly * state.sideMonths) > 36000000);
  }

  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function albaInput() {
    return {
      hourly: state.hourly,
      weeklyHours: state.weekly,
      workDays: state.days,
      overtime: state.overtime,
      night: state.night,
      holiday: state.holidayWork,
      dependents: state.dependents,
      children: state.children,
      year: state.year,
      withholdingException: state.withholdingException
    };
  }

  var albaRes = null;

  function renderAlba() {
    var r = C.albaNet(albaInput());
    albaRes = r;
    var pay = r.pay;
    var isEmployee = state.payType === 'employee';
    var net = isEmployee ? r.employee.net : r.freelance.net;
    var fr = r.freelance;
    var frPct = pct(fr.rate, 1);
    var frTag = frPct + (fr.exception ? ' 예외' : '');
    if (el.paytypeFreelanceLabel) el.paytypeFreelanceLabel.textContent = frPct + ' 프리랜서';
    if (el.qsNetLabel) el.qsNetLabel.textContent = '월 실수령(' + frPct + ')';
    if (el.cmpHeadFreelance) el.cmpHeadFreelance.textContent = frPct + ' 프리랜서' + (fr.exception ? ' (예외 업종)' : '');

    el.qsGross.textContent = pay.monthlyGross > 0 ? wonShort(pay.monthlyGross) : '—';
    el.qsHoliday.textContent = pay.holidayPay > 0 ? wonShort(pay.holidayPay) : '0원';
    el.qsNet.textContent = pay.monthlyGross > 0 ? wonShort(net) : '—';

    if (!(pay.monthlyGross > 0)) {
      el.totalLabel.textContent = isEmployee ? '월 실수령액 (4대보험)' : '월 실수령액 (' + frPct + ')';
      el.totalAmount.textContent = '0';
      el.totalSub.textContent = '시급과 주 근무시간을 넣으면 바로 계산됩니다.';
      el.netBadge.textContent = '입력 대기';
      el.netBadge.removeAttribute('data-tier');
      el.breakRows.innerHTML = rows([
        { label: '기본급', value: '0원' },
        { label: '주휴수당', value: '0원' },
        { label: '공제', value: '0원' }
      ]);
      el.statGross.textContent = '—';
      el.statDeduct.textContent = '—';
      el.statAnnual.textContent = '—';
      el.statEffective.textContent = '—';
      el.insight.textContent = '시급과 주 근무시간을 넣으면 ' + frPct + '와 4대보험 실수령액을 함께 비교합니다.';
      el.payRows.innerHTML = '';
      el.holidayNote.textContent = '';
      renderCompare(r);
      return;
    }

    var deduct = pay.monthlyGross - net;
    el.totalLabel.textContent = isEmployee ? '월 실수령액 · 4대보험 근로자' : '월 실수령액 · ' + frTag + ' 프리랜서';
    el.totalAmount.textContent = won(net);
    el.totalSub.textContent = '세전 ' + won(pay.monthlyGross) + '원 · 공제 ' + won(deduct) + '원 · 연 ' + wonShort(net * 12);
    el.netBadge.textContent = isEmployee ? '4대보험' : frPct;
    el.netBadge.setAttribute('data-tier', isEmployee ? '1' : '2');

    var items = [
      { label: '기본급', note: '주 ' + pay.weeklyHours + '시간 × ' + C.RULES.monthWeeks.toFixed(2) + '주', value: won(pay.base) + '원' },
      { label: '주휴수당', note: pay.holidayEligible ? '주휴 ' + pay.holidayHours + '시간' : '주 15시간 미만', value: won(pay.holidayPay) + '원' }
    ];
    if (pay.overtimePay > 0) items.push({ label: '연장수당', note: '1.5배', value: won(pay.overtimePay) + '원' });
    if (pay.nightPay > 0) items.push({ label: '야간 추가', note: '0.5배', value: won(pay.nightPay) + '원' });
    if (pay.holidayWorkPay > 0) items.push({ label: '휴일수당', note: '1.5배', value: won(pay.holidayWorkPay) + '원' });
    items.push({ label: '세전 월 급여', value: won(pay.monthlyGross) + '원', strong: true });
    if (isEmployee) {
      var SR = C.RULES.socialByYear[pay.year];
      items.push({ label: '국민연금', note: pct(SR.npsRate, 2), value: '-' + won(r.employee.social.nps) + '원' });
      items.push({ label: '건강보험', note: pct(SR.healthRate, 3), value: '-' + won(r.employee.social.health) + '원' });
      items.push({ label: '장기요양', note: pct(SR.ltcRate, 4), value: '-' + won(r.employee.social.ltc) + '원' });
      items.push({ label: '고용보험', note: '0.9%', value: '-' + won(r.employee.social.employment) + '원' });
      items.push({ label: '소득세·지방소득세', note: r.employee.taxMonthly > 0 ? '연간 결정세액 ÷ 12' : '소득이 낮아 0원', value: '-' + won(r.employee.taxMonthly) + '원' });
    } else {
      items.push({ label: '소득세 ' + pct(fr.nationalRate, 0), value: '-' + won(pay.monthlyGross * fr.nationalRate) + '원' });
      items.push({ label: '지방소득세 ' + pct(fr.localRate, 1), value: '-' + won(pay.monthlyGross * fr.localRate) + '원' });
    }
    items.push({ label: '월 실수령', value: won(net) + '원', strong: true });
    el.breakRows.innerHTML = rows(items);

    el.statGross.textContent = wonShort(pay.monthlyGross);
    el.statDeduct.textContent = wonShort(deduct);
    el.statAnnual.textContent = wonShort(net * 12);
    el.statEffective.textContent = won(pay.monthlyHours > 0 ? net / pay.monthlyHours : 0) + '원';

    el.insight.textContent = insight(pay, r, isEmployee);
    el.payRows.innerHTML = rows([
      { label: '월 근로시간', note: '주 소정 + 주휴', value: pay.monthlyHours.toFixed(1) + '시간' },
      { label: '기본급', value: won(pay.base) + '원' },
      { label: '주휴수당', value: won(pay.holidayPay) + '원' },
      { label: '연장·야간·휴일', value: won(pay.overtimePay + pay.nightPay + pay.holidayWorkPay) + '원' },
      { label: '세전 합계', value: won(pay.monthlyGross) + '원', strong: true }
    ]);
    el.holidayNote.textContent = pay.holidayEligible
      ? '주 ' + pay.weeklyHours + '시간 → 주휴 ' + pay.holidayHours + '시간, 주 ' + won(pay.holidayPay / C.RULES.monthWeeks) + '원씩 붙습니다.'
      : '주 15시간 미만이라 주휴수당이 없습니다. 주 15시간 이상이면 주휴 ' + (Math.min(8, pay.weeklyHours / 40 * 8)).toFixed(1) + '시간이 붙습니다.';

    if (pay.isMinWage) {
      el.insight.textContent = '시급이 ' + pay.year + '년 최저임금 ' + nf.format(pay.minWage) + '원보다 ' + won(pay.minWageGap) + '원 낮습니다. 최저임금법 위반일 수 있으니 사업주와 확인하고, 해결되지 않으면 고용노동부(1350)에 상담하세요.';
    }
    renderCompare(r);
  }

  function insight(pay, r, isEmployee) {
    var frPct = pct(r.freelance.rate, 1);
    if (pay.weeklyHours < C.RULES.holidayMinWeeklyHours) {
      return '주 15시간 미만이라 주휴수당이 없습니다. 주 15시간 이상으로 계약하면 월 ' + wonShort(pay.hourly * Math.min(8, pay.weeklyHours / 40 * 8) * C.RULES.monthWeeks) + ' 정도가 더 붙습니다.';
    }
    if (isEmployee) {
      return '4대보험으로 월 ' + wonShort(r.employee.social.total) + '을 내지만, 1년 근속하면 퇴직금 ' + wonShort(r.severancePerYear) + '이 쌓이고 실업급여·산재 대상이 됩니다. ' + frPct + '보다 월 ' + wonShort(Math.abs(r.diffMonthly)) + ' 적게 받는 셈입니다.';
    }
    return frPct + '는 월 ' + wonShort(r.freelance.tax) + '만 떼서 4대보험보다 월 ' + wonShort(Math.abs(r.diffMonthly)) + ' 더 받습니다. 다만 퇴직금·실업급여가 없고, 5월 종합소득세와 건강보험료로 다시 나올 수 있습니다.';
  }

  function renderCompare(r) {
    var pay = r.pay;
    var g = pay.monthlyGross;
    $('#cmpGross1').textContent = won(g) + '원';
    $('#cmpGross2').textContent = won(g) + '원';
    $('#cmpTax1').textContent = won(r.freelance.tax) + '원';
    $('#cmpTax2').textContent = won(r.employee.social.total + r.employee.taxMonthly) + '원';
    $('#cmpNet1').textContent = won(r.freelance.net) + '원';
    $('#cmpNet2').textContent = won(r.employee.net) + '원';
    $('#cmpAnnual1').textContent = wonShort(r.freelance.annualNet);
    $('#cmpAnnual2').textContent = wonShort(r.employee.annualNet);
    $('#cmpSeverance').textContent = g > 0 ? wonShort(r.severancePerYear) : '—';

    if (!(g > 0)) {
      el.compareInsight.textContent = '';
      return;
    }
    var diff = r.employee.net - r.freelance.net;
    var frPct = pct(r.freelance.rate, 1);
    el.compareInsight.textContent = diff >= 0
      ? '이 조건에서는 4대보험 근로자가 월 ' + won(diff) + '원 더 받습니다. 소득이 낮아 소득세가 0원이기 때문입니다. 여기에 퇴직금 ' + wonShort(r.severancePerYear) + '이 더해집니다.'
      : frPct + '가 월 ' + won(-diff) + '원 더 받지만, 4대보험 근로자는 1년에 퇴직금 ' + wonShort(r.severancePerYear) + '과 실업급여 자격이 붙습니다. 1년 이상 일할 계획이면 4대보험이 유리할 수 있습니다.';
  }

  var sideRes = null;

  function sideInput() {
    return {
      dayGross: state.dayGross,
      sideMonthly: state.sideMonthly,
      sideMonths: state.sideMonths,
      expenseMode: state.expenseMode,
      customUnit: state.customUnit,
      expenseAmount: state.expenseAmount,
      expenseRate: state.expenseRate / 100,
      standardRatePct: state.standardRatePct,
      majorExpense: state.majorExpense,
      dependents: state.dep,
      children: state.kid,
      dayWithheld: state.dayWithheld,
      year: state.year,
      withholdingException: state.withholdingException
    };
  }

  function paintYear() {
    var y = state.year;
    var S = C.RULES.socialByYear[y];
    $$('[data-year]').forEach(function (b) {
      var on = Number(b.getAttribute('data-year')) === y;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var mw = C.RULES.minWageByYear[y];
    var mwChip = $('#mwChip');
    if (mwChip) {
      mwChip.setAttribute('data-value', String(mw));
      mwChip.textContent = y + ' 최저 ' + nf.format(mw);
    }
    var mwNote = $('#minWageNote');
    if (mwNote) {
      mwNote.innerHTML = y + '년 최저임금 <strong>' + nf.format(mw) + '원</strong>보다 낮으면 최저임금법 위반입니다(수습 3개월·단순노무 제외).' +
        (y === 2026 ? ' 2027년은 <strong>10,700원</strong>으로, 위 기준 연도를 2027로 바꾸면 바로 계산됩니다.' : ' 2027년 월 환산 <strong>2,236,300원</strong>(209시간)·수습 감액 9,630원입니다.');
    }
    var yNote = $('#yearNote');
    if (yNote) {
      yNote.innerHTML = y === 2027
        ? '<strong>2027년 기준</strong>입니다. 최저임금 <strong>10,700원</strong>, 국민연금 <strong>5.0%</strong>(총 10%), 건강보험 3.595%(7.19% 동결), 장기요양 <strong>0.4997%</strong>(0.9994%·건보료의 13.90%), 고용보험 <strong>1.0%</strong>(2.0%, 대통령령 제37053호), 인적용역 원천징수 <strong>2.2%</strong>(예외 업종 3.3%)를 적용합니다.'
        : '<strong>2026년 기준</strong>입니다. 2027년 1월분부터 국민연금 <strong>5.0%</strong>(총 10%)·장기요양 <strong>0.4997%</strong>(건보료의 13.90%)·고용보험 <strong>1.0%</strong>(총 2.0%)·최저임금 <strong>10,700원</strong>, 인적용역 원천징수 <strong>2.2%</strong>(예외 3.3%)가 적용됩니다 — 위 기준 연도를 2027로 바꿔 보세요.';
    }
    var excRow = $('#withholdingExceptionRow');
    if (excRow) excRow.hidden = y !== 2027;
    if (el.excInput) el.excInput.checked = !!state.withholdingException;
    var rateNote = $('#rateNote');
    if (rateNote) {
      rateNote.textContent = '근로자 부담: 국민연금 ' + pct(S.npsRate, 2) + '(총 ' + pct(S.npsRate * 2, 1) + ') · 건강보험 ' + pct(S.healthRate, 3) + '(7.19% 동결) · 장기요양 ' + pct(S.ltcRate, 4) + '(건보료의 ' + (y === 2027 ? '13.90%' : '13.14%') + ') · 고용보험 ' + (y === 2027 ? '1.0%' : '0.9%');
    }
  }

  function renderSide() {
    var s = C.sideTax(sideInput());
    sideRes = s;
    var sRatePct = pct(s.withholdingRate, 1);
    if (el.sideStatWithheldLabel) el.sideStatWithheldLabel.textContent = sRatePct + ' 원천징수';
    if (el.sideCardSub) el.sideCardSub.innerHTML = sRatePct + '만 떼고 받은 부업 소득은 <strong>본업과 합산</strong>해 종합소득세를 냅니다.';
    if (el.sideWithholdingNote) {
      if (state.year === 2027) {
        el.sideWithholdingNote.hidden = false;
        el.sideWithholdingNote.innerHTML = state.withholdingException
          ? '2027년 지급분 — 3.3% 예외 업종을 켜서 <strong>3.3%</strong>로 계산합니다. 일반 인적용역은 2.2%입니다.'
          : '2027년 지급분 인적용역 원천징수 <strong>2.2%</strong>(국세 2% + 지방 0.2%)를 적용했습니다. 의료보건·보험모집인·방문판매·음료배달 예외 업종은 ‘알바 실수령’ 탭의 <strong>2027년 3.3% 예외 업종</strong>을 켜세요.';
      } else {
        el.sideWithholdingNote.hidden = true;
      }
    }
    el.qsSideRevenue.textContent = s.sideRevenue > 0 ? wonShort(s.sideRevenue) : '—';
    el.qsSettle.textContent = s.sideRevenue > 0 ? wonShort(s.settle) : '—';
    el.qsHealth.textContent = s.healthTotalExtra > 0 ? wonShort(s.healthTotalExtra) : '0원';

    if (!(s.sideRevenue > 0)) {
      el.sideTotalLabel.textContent = '5월 종합소득세 추가 납부';
      el.sideTotalAmount.textContent = '0';
      el.sideTotalSub.textContent = '본업 총급여와 부업 수입을 넣으면 계산됩니다.';
      el.sideBadge.textContent = '입력 대기';
      el.sideBadge.removeAttribute('data-tier');
      el.sideRows.innerHTML = rows([
        { label: '부업 수입', value: '0원' },
        { label: sRatePct + ' 원천징수', value: '0원' },
        { label: '최종 세금', value: '0원' }
      ]);
      el.sideStatTax.textContent = '—';
      el.sideStatWithheld.textContent = '—';
      el.sideStatRate.textContent = '—';
      el.sideStatHealth.textContent = '—';
      el.sideInsight.textContent = '본업 총급여와 부업 수입을 넣으면 5월에 더 낼 세금이 나옵니다.';
      el.healthInsight.textContent = '';
      return;
    }

    var refund = s.settle < 0;
    el.sideTotalLabel.textContent = refund ? '5월 예상 환급' : '5월 종합소득세 추가 납부';
    el.sideTotalAmount.textContent = won(Math.abs(s.settle));
    el.sideTotalSub.textContent = '최종 세금 ' + won(s.totalTax) + '원 · 미리 낸 세금 ' + won(s.prepaid) + '원';
    el.sideBadge.textContent = refund ? '환급' : (s.settle > 500000 ? '추가 납부 큼' : '추가 납부');
    el.sideBadge.setAttribute('data-tier', refund ? '1' : (s.settle > 500000 ? '3' : '2'));

    el.sideRows.innerHTML = rows([
      { label: '부업 수입', note: state.sideMonths + '개월', value: won(s.sideRevenue) + '원' },
      { label: '필요경비', note: s.expenseTag, value: (s.expense > 0 ? '-' : '') + won(s.expense) + '원' },
      { label: '부업 소득금액', value: won(s.sideIncome) + '원' },
      { label: '본업 근로소득금액', value: won(s.laborIncome) + '원' },
      { label: '소득공제', note: '기본공제 + 4대보험료', value: '-' + won(s.basic + s.socialAnnual) + '원' },
      { label: '과세표준', note: s.ratePercent + '% 구간', value: won(s.taxBase) + '원', strong: true },
      { label: '산출세액', value: won(s.calculatedTax) + '원' },
      { label: '세액공제', note: '근로·자녀·표준', value: '-' + won(s.credit) + '원' },
      { label: '결정세액', value: won(s.determined) + '원', strong: true },
      { label: '지방소득세 10%', value: won(s.localTax) + '원' },
      { label: '미리 낸 세금', note: (s.dayWithheldEstimated ? '본업 추정 ' : '본업 ') + won(s.dayWithheld) + ' + ' + sRatePct + ' ' + won(s.sideWithheld), value: '-' + won(s.prepaid) + '원' },
      { label: refund ? '환급액' : '추가 납부액', value: won(Math.abs(s.settle)) + '원', strong: true }
    ]);

    el.sideStatTax.textContent = wonShort(s.totalTax);
    el.sideStatWithheld.textContent = wonShort(s.sideWithheld);
    el.sideStatRate.textContent = pct(Math.max(0, s.sideEffectiveRate));
    el.sideStatHealth.textContent = s.healthTotalExtra > 0 ? wonShort(s.healthTotalExtra) : '0원';

    el.sideInsight.textContent = refund
      ? '부업에서 ' + sRatePct + '로 뗀 ' + wonShort(s.sideWithheld) + '보다 최종 세금이 적어 ' + wonShort(-s.settle) + '을 돌려받습니다. 5월에 홈택스에서 신고하면 됩니다.'
      : '부업에서 ' + sRatePct + '(' + wonShort(s.sideWithheld) + ')만 냈지만, 본업과 합치면 ' + s.ratePercent + '% 구간이라 최종 세금이 ' + wonShort(s.totalTax) + '입니다. 5월에 ' + wonShort(s.settle) + '을 더 냅니다.';

    el.healthInsight.textContent = s.dependentRisk
      ? '부업 소득금액 ' + wonShort(s.sideIncome) + '이 2,000만원을 넘어 건강보험료 ' + wonShort(s.healthTotalExtra) + '이 추가되고, 피부양자 자격을 잃을 수 있습니다.'
      : '부업 소득금액이 ' + wonShort(s.sideIncome) + '으로 2,000만원 이하라 추가 건강보험료는 없습니다.';

    renderSideTip(s);
  }

  /* ── 💡 세금 줄이는 방법 — 경비 방식 3가지 비교와 절약액 ── */
  function sideTaxWithMode(mode) {
    var inp = sideInput();
    inp.expenseMode = mode;
    return C.sideTax(inp);
  }

  function renderSideTip(s) {
    var tbody = $('#sideTipTableBody');
    if (!tbody) return;
    var z = sideTaxWithMode('zero');
    var si = sideTaxWithMode('simple');
    var st = sideTaxWithMode('standard');
    var hasStd = Number(state.standardRatePct) > 0 || Number(state.majorExpense) > 0;
    var list = [
      { key: 'zero', label: '경비 0원 (기본)', tax: z.totalTax, exp: z.expense, ok: true },
      { key: 'standard', label: '기준경비율', tax: st.totalTax, exp: st.expense, ok: hasStd },
      { key: 'simple', label: '단순경비율', tax: si.totalTax, exp: si.expense, ok: true }
    ];
    tbody.innerHTML = list.map(function (r) {
      var cur = state.expenseMode === r.key;
      return '<tr' + (cur ? ' class="is-current"' : '') + '><th scope="row">' + r.label + (cur ? ' <span class="tip-cur">지금</span>' : '') + '</th>' +
        '<td>' + (r.ok ? won(r.exp) + '원' : '—') + '</td>' +
        '<td>' + (r.ok ? won(r.tax) + '원' : '미입력') + '</td></tr>';
    }).join('');
    var savingEl = $('#sideTipSaving');
    if (!savingEl) return;
    if (!(s.sideRevenue > 0)) {
      savingEl.textContent = '부업 수입을 넣으면 절약액이 계산돼요';
      return;
    }
    var saving = s.totalTax - si.totalTax;
    if (saving > 0) savingEl.textContent = '예상 세금 ' + won(saving) + '원 절약!';
    else if (state.expenseMode === 'simple') savingEl.textContent = '이미 단순경비율을 적용 중이에요';
    else if (saving < 0) savingEl.textContent = '지금 입력한 경비가 단순경비율보다 커서 더 아끼고 있어요';
    else savingEl.textContent = '단순경비율과 같은 세금이에요';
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
      el.promoHeading.textContent = c.heading || '야간·새벽 알바, 야식은 라면과 생수로';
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

  function albaShare() {
    if (!albaRes || !(albaRes.pay.monthlyGross > 0)) return '시급과 주 근무시간을 먼저 넣어 주세요.';
    var p = albaRes.pay;
    var isEmployee = state.payType === 'employee';
    var net = isEmployee ? albaRes.employee.net : albaRes.freelance.net;
    var frPct = pct(albaRes.freelance.rate, 1);
    return ['[' + state.year + ' 알바 실수령 계산]',
      '시급 ' + won(p.hourly) + '원 · 주 ' + p.weeklyHours + '시간',
      '월 급여 ' + won(p.monthlyGross) + '원 (주휴 ' + won(p.holidayPay) + '원 포함)',
      '월 실수령 ' + won(net) + '원 (' + (isEmployee ? '4대보험' : frPct) + ')',
      '연 실수령 ' + won(net * 12) + '원',
      CFG.siteUrl || 'https://ufssdf987-creator.github.io/alba-twojob/'].join('\n');
  }

  function sideShare() {
    if (!sideRes || !(sideRes.sideRevenue > 0)) return '부업 수입을 먼저 넣어 주세요.';
    var s = sideRes;
    var sRatePct = pct(s.withholdingRate, 1);
    return ['[' + state.year + ' 투잡 세금 정산]',
      '부업 수입 ' + won(s.sideRevenue) + '원 → 소득금액 ' + won(s.sideIncome) + '원',
      '필요경비 ' + won(s.expense) + '원 (' + s.expenseNote + ')',
      sRatePct + ' 원천징수 ' + won(s.sideWithheld) + '원',
      '최종 세금 ' + won(s.totalTax) + '원',
      (s.settle >= 0 ? '5월 추가 납부 ' : '5월 환급 ') + won(Math.abs(s.settle)) + '원',
      '건보 추가 ' + won(s.healthTotalExtra) + '원',
      CFG.siteUrl || 'https://ufssdf987-creator.github.io/alba-twojob/'].join('\n');
  }

  function bindNumber(inputEl, key, after) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(inputEl.value));
      state[key] = isFinite(v) ? clamp(v, 0, MAX[key] || 1e12) : 0;
      if (after) after();
      update();
    });
    inputEl.addEventListener('blur', function () {
      inputEl.value = state[key] ? (MAX[key] <= 100 ? state[key] : Math.round(state[key])) : '';
    });
  }

  function setField(field, value) {
    var map = {
      hourly: ['hourly', el.hourly], weekly: ['weekly', el.weekly],
      overtime: ['overtime', el.overtime], night: ['night', el.night], holiday: ['holidayWork', el.holidayWork],
      dayGross: ['dayGross', el.dayGross], sideMonthly: ['sideMonthly', el.sideMonthly],
      expenseRate: ['expenseRate', el.expenseRate]
    };
    var m = map[field];
    if (!m) return;
    state[m[0]] = clamp(value, 0, MAX[m[0]] || 1e12);
    if (m[1]) m[1].value = state[m[0]] || '';
    update();
  }

  function updateBadges() {
    var expBadge = state.expenseMode === 'zero' ? '경비 0원'
      : state.expenseMode === 'custom' ? (state.customUnit === 'pct' ? '직접 입력 ' + state.expenseRate + '%' : '직접 입력')
      : state.expenseMode === 'simple' ? '단순경비율 64.1%' : '기준경비율';
    var map = [
      ['hourlyBadge', state.hourly > 0 ? won(state.hourly) + '원' : '0원'],
      ['weeklyBadge', state.weekly > 0 ? state.weekly + '시간' : '0시간'],
      ['daysBadge', state.days + '일'],
      ['dayBadge', state.dayGross > 0 ? wonShort(state.dayGross) : '0원'],
      ['expenseBadge', expBadge]
    ];
    map.forEach(function (m) {
      var n = document.getElementById(m[0]);
      if (n) n.textContent = m[1];
    });
    if (el.dayWithheldHint) el.dayWithheldHint.textContent = state.dayWithheld > 0 ? '직접 입력' : '자동 추정';
  }

  function update() {
    renderAlba();
    renderSide();
    updateBadges();
    paintExpenseUi();
    saveState();
  }

  function initExpenseChips() {
    var mc = $('#expenseModeChips');
    if (mc) mc.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-exp-mode]') : null;
      if (!b) return;
      state.expenseMode = b.getAttribute('data-exp-mode');
      update();
    });
    var uc = $('#expUnitChips');
    if (uc) uc.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-exp-unit]') : null;
      if (!b) return;
      state.customUnit = b.getAttribute('data-exp-unit') === 'pct' ? 'pct' : 'won';
      update();
    });
  }

  function initTabs() {
    var tabs = $$('.tab');
    var panels = { alba: $('#panelAlba'), side: $('#panelSide') };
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
    show(TABS.indexOf(state.tab) >= 0 ? state.tab : 'alba');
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

  function initSteppers() {
    var pairs = [
      ['days', 'daysMinus', 'daysPlus', 1, 7, 'daysValue'],
      ['dep', 'depMinus', 'depPlus', 0, 10, 'depValue'],
      ['kid', 'kidMinus', 'kidPlus', 0, 10, 'kidValue']
    ];
    pairs.forEach(function (p) {
      var minus = $('#' + p[1]), plus = $('#' + p[2]), out = $('#' + p[5]);
      function set(v) {
        state[p[0]] = clamp(v, p[3], p[4]);
        if (out) out.textContent = state[p[0]];
        update();
      }
      if (minus) minus.addEventListener('click', function () { set(state[p[0]] - 1); });
      if (plus) plus.addEventListener('click', function () { set(state[p[0]] + 1); });
    });
  }

  function initYear() {
    $$('[data-year]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.year = Number(b.getAttribute('data-year')) === 2027 ? 2027 : 2026;
        paintYear();
        update();
      });
    });
    if (el.excInput) {
      el.excInput.addEventListener('change', function () {
        state.withholdingException = !!el.excInput.checked;
        update();
      });
    }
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
    $$('[data-paytype]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.payType = b.getAttribute('data-paytype');
        $$('[data-paytype]').forEach(function (o) { o.classList.toggle('is-active', o === b); });
        update();
      });
    });
  }

  function initExtraHint() {
    var nodes = [el.overtime, el.night, el.holidayWork];
    function sync() {
      var hint = $('#extraHint');
      if (hint) {
        var total = state.overtime + state.night + state.holidayWork;
        hint.textContent = total > 0 ? total + '시간' : '0시간';
      }
    }
    nodes.forEach(function (n) { if (n) n.addEventListener('input', sync); });
    sync();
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
    bindNumber(el.hourly, 'hourly');
    bindNumber(el.weekly, 'weekly');
    bindNumber(el.overtime, 'overtime');
    bindNumber(el.night, 'night');
    bindNumber(el.holidayWork, 'holidayWork');
    bindNumber(el.dayGross, 'dayGross');
    bindNumber(el.sideMonthly, 'sideMonthly');
    bindNumber(el.sideMonths, 'sideMonths');
    bindNumber(el.expenseRate, 'expenseRate', function () { state.expenseMode = 'custom'; state.customUnit = 'pct'; });
    bindNumber(el.expenseAmount, 'expenseAmount', function () { state.expenseMode = 'custom'; state.customUnit = 'won'; });
    bindNumber(el.standardRate, 'standardRatePct', function () { state.expenseMode = 'standard'; });
    bindNumber(el.majorExpense, 'majorExpense', function () { state.expenseMode = 'standard'; });
    bindNumber(el.dayWithheld, 'dayWithheld');
    initExpenseChips();
    initSteppers();
    initYear();
    paintYear();
    initChips();
    initExtraHint();
    initTabs();
    initTheme();
    initInstall();
    initPromo();
    initServiceWorker();
    update();

    var b1 = $('#shareResult');
    if (b1) b1.addEventListener('click', function () { copyText(albaShare()); });
    var b2 = $('#shareSide');
    if (b2) b2.addEventListener('click', function () { copyText(sideShare()); });

    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
    var date = $('#dataDate');
    if (date) date.textContent = (window.AlbaTwoJobCalc && AlbaTwoJobCalc.RULES.verifiedAt) || '2026-12-07';

    var hint = el.dayWithheldHint;
    if (hint) hint.textContent = state.dayWithheld > 0 ? '직접 입력' : '자동 추정';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
