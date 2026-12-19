/*!
 * app.js — 1세대 1주택 양도소득세 계산기 화면 조립 (73호)
 * 계산은 calc.js(CapitalGainsHome)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'capital-gains-home/v1';

  var DEFAULTS = {
    mode: 'single',
    sale: '1600000000',
    acquisition: '800000000',
    expense: '20000000',
    holdYears: '10',
    holdMonths: '0',
    resYears: '10',
    resMonths: '0',
    adjustAcq: false,
    timing: '2026',
    temp2: {
      oldAcqDate: '2022-03-15',
      newAcqDate: '2024-06-10',
      oldSaleDate: '2026-12-20',
      oldAdjust: false,
      newAdjust: false
    }
  };

  var state = null;
  var el = {};

  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function num(v) {
    var n = Math.round(Number(v) || 0);
    if (n < 0) return '-' + num(-n);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function won(v) { return num(v) + '원'; }

  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function loadState() {
    var base = clone(DEFAULTS);
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return base;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return base;
      if (saved.mode === 'single' || saved.mode === 'temp2') base.mode = saved.mode;
      base.sale = digits(saved.sale);
      base.acquisition = digits(saved.acquisition);
      base.expense = digits(saved.expense);
      base.holdYears = digits(saved.holdYears);
      base.holdMonths = digits(saved.holdMonths);
      base.resYears = digits(saved.resYears);
      base.resMonths = digits(saved.resMonths);
      base.adjustAcq = saved.adjustAcq === true;
      base.timing = saved.timing === '2027' ? '2027' : '2026';
      if (saved.temp2 && typeof saved.temp2 === 'object') {
        var t = saved.temp2;
        base.temp2.oldAcqDate = typeof t.oldAcqDate === 'string' ? t.oldAcqDate : base.temp2.oldAcqDate;
        base.temp2.newAcqDate = typeof t.newAcqDate === 'string' ? t.newAcqDate : base.temp2.newAcqDate;
        base.temp2.oldSaleDate = typeof t.oldSaleDate === 'string' ? t.oldSaleDate : base.temp2.oldSaleDate;
        base.temp2.oldAdjust = t.oldAdjust === true;
        base.temp2.newAdjust = t.newAdjust === true;
      }
      return base;
    } catch (e) {
      return base;
    }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  function fillTable(tbody, rows) {
    tbody.innerHTML = rows.map(function (row) {
      var note = row[2] ? '<span class="cell-note">' + row[2] + '</span>' : '';
      return '<tr><th scope="row">' + row[0] + '</th><td><b>' + row[1] + '</b>' + note + '</td></tr>';
    }).join('');
  }

  function setStat(key, text) {
    if (el[key]) el[key].textContent = text;
  }

  function renderEmpty(msg) {
    el.taxAmount.textContent = '—';
    el.taxSub.textContent = msg;
    el.resultBadge.textContent = '입력 확인';
    ['statGain', 'statTaxableGain', 'statDeduction', 'statIncome', 'statBaseDeduction',
      'statTaxBase', 'statIncomeTax', 'statLocalTax'].forEach(function (k) { setStat(k, '—'); });
    el.insight.textContent = msg;
    el.warnList.hidden = true;
    el.warnList.innerHTML = '';
    el.calcTable.innerHTML = '';
    el.dedAmount.textContent = '—';
    el.dedBadge.textContent = '보유 40% + 거주 40%';
    el.dedSub.textContent = msg;
    ['statDedHold', 'statDedRes', 'statDedRate', 'statDedBase'].forEach(function (k) { setStat(k, '—'); });
    el.dedInsight.textContent = '';
    el.verdictHeadline.textContent = '입력 확인';
    el.verdictList.innerHTML = '';
    el.verdictBox.className = 'verdict';
  }

  function renderMain(r) {
    if (!r || r.ok === false) {
      renderEmpty((r && r.error) || '양도가액과 기간을 넣으면 바로 계산됩니다.');
      return;
    }

    el.taxAmount.textContent = won(r.totalTax);
    el.resultBadge.textContent = r.badge;
    el.taxSub.textContent = r.sub;

    setStat('statGain', won(r.gain));
    setStat('statTaxableGain', r.status === 'exempt' ? '0원' : won(r.taxableGain));
    setStat('statDeduction', r.status === 'exempt' ? '0원' : '−' + won(r.ltDeduction));
    setStat('statIncome', won(r.incomeAmount));
    setStat('statBaseDeduction', '−' + won(r.deductionUsed));
    setStat('statTaxBase', won(r.taxBase));
    setStat('statIncomeTax', won(r.incomeTax));
    setStat('statLocalTax', won(r.localTax));

    // 핵심 한 줄
    var ins;
    if (r.status === 'exempt') {
      ins = '양도가액 <strong>' + won(r.sale) + '</strong>원이 12억원 이하이고 비과세 요건을 갖춰 <strong>양도소득세 0원</strong>입니다. 비과세는 양도일이 속한 해의 다른 양도소득과 합산하지 않고 주택별로 판단합니다.';
    } else if (r.status === 'loss') {
      ins = '양도차익이 <strong>0원</strong>이라 낼 세금이 없습니다. 양도가액이 취득가액과 필요경비의 합보다 작으면 양도차손입니다.';
    } else if (r.status === 'partial') {
      ins = '양도차익 <strong>' + won(r.gain) + '</strong>원 가운데 12억원 초과 비율만큼인 <strong>' + won(r.taxableGain) + '</strong>원에만 과세했습니다. 장기보유특별공제 ' + r.lt.total + '%(' + won(r.ltDeduction) + ')와 기본공제 ' + won(r.deductionUsed) + '를 빼면 과세표준 <strong>' + won(r.taxBase) + '</strong>원, 누진세율 ' + r.bracketRate + '%로 계산한 양도소득세 ' + won(r.incomeTax) + '과 지방소득세 ' + won(r.localTax) + '을 더해 <strong>총 ' + won(r.totalTax) + '</strong>입니다. 세후 양도차익은 <strong>' + won(r.afterTax) + '</strong>입니다.';
    } else {
      ins = '비과세 요건을 못 갖춰 양도차익 전액에 과세했습니다. 과세대상 양도차익 <strong>' + won(r.taxableGain) + '</strong>원에서 장기보유특별공제 ' + r.lt.total + '%(' + won(r.ltDeduction) + ')와 기본공제 ' + won(r.deductionUsed) + '를 빼면 과세표준 <strong>' + won(r.taxBase) + '</strong>원, ' + (r.shortTermRate > 0 && r.shortTermTax >= r.baseTax ? '주택 단기세율 <strong>' + r.shortTermRate + '%</strong>' : '누진세율 <strong>' + r.bracketRate + '%</strong>') + '로 산출한 양도소득세 ' + won(r.incomeTax) + '과 지방소득세 ' + won(r.localTax) + '을 더해 <strong>총 ' + won(r.totalTax) + '</strong>입니다. 세후 양도차익은 <strong>' + won(r.afterTax) + '</strong>입니다.';
    }
    el.insight.innerHTML = ins;

    if (r.warnings && r.warnings.length) {
      el.warnList.hidden = false;
      el.warnList.innerHTML = r.warnings.map(function (w) { return '<li>' + w + '</li>'; }).join('');
    } else {
      el.warnList.hidden = true;
      el.warnList.innerHTML = '';
    }
    if (r.infos && r.infos.length) {
      el.insight.innerHTML = ins + ' ' + r.infos.map(function (t) { return '<span class="insight-extra">' + t + '</span>'; }).join('');
    }

    fillTable(el.calcTable, r.rows);

    renderDeduction(r);
    renderVerdict(r);
  }

  function renderDeduction(r) {
    if (r.status === 'exempt') {
      el.dedAmount.textContent = '0원';
      el.dedBadge.textContent = '비과세 (12억 이하)';
      el.dedSub.textContent = '양도가액이 12억원 이하라 과세대상 양도차익이 0원이어서 장기보유특별공제를 뺄 소득이 없습니다.';
      setStat('statDedHold', r.lt.table === '표2' ? r.lt.holdRate + '%' : '—');
      setStat('statDedRes', r.lt.table === '표2' ? r.lt.resRate + '%' : '—');
      setStat('statDedRate', r.lt.table === '표2' ? r.lt.total + '%' : '—');
      setStat('statDedBase', '0원');
      el.dedInsight.innerHTML = '12억원 이하 비과세라 공제를 계산할 과세대상 양도차익이 없습니다. 참고로 이 주택의 공제율은 <strong>' + esc(r.lt.label) + '</strong>입니다.';
      return;
    }
    el.dedAmount.textContent = '−' + won(r.ltDeduction);
    el.dedBadge.textContent = r.lt.table === '표2' ? '1세대 1주택 표2 · ' + r.lt.total + '%' : (r.lt.table === '표1' ? '표1 일반 · ' + r.lt.total + '%' : '공제 없음');
    el.dedSub.textContent = '공제 대상 양도차익 ' + won(r.taxableGain) + ' × ' + r.lt.total + '% = ' + won(r.ltDeduction);
    setStat('statDedHold', r.lt.table === '표2' ? r.lt.holdRate + '%' : (r.lt.table === '표1' ? r.lt.holdRate + '%' : '0%'));
    setStat('statDedRes', r.lt.table === '표2' ? r.lt.resRate + '%' : '0%');
    setStat('statDedRate', r.lt.total + '%');
    setStat('statDedBase', won(r.taxableGain));

    var msg;
    if (r.lt.table === '표2') {
      msg = '1세대 1주택 표2 — 보유기간 연 4%(최대 40%)와 거주기간 연 4%(최대 40%)를 더해 <strong>' + r.lt.holdRate + '% + ' + r.lt.resRate + '% = ' + r.lt.total + '%</strong>를 적용했습니다. 공제 대상 양도차익 ' + won(r.taxableGain) + '원의 ' + r.lt.total + '%인 <strong>' + won(r.ltDeduction) + '</strong>원을 양도소득금액에서 뺐습니다.';
      if (r.lt.total < 80) {
        msg += ' 보유·거주 10년이 되면 80%까지 오릅니다.';
      } else {
        msg += ' 보유 10년·거주 10년으로 최대 공제율 80%입니다.';
      }
    } else if (r.lt.table === '표1') {
      if (r.baseEligible && r.resMonths < 24) {
        msg = '거주기간이 2년 미만이라 1세대 1주택 표2 대신 <strong>표1(보유 3년 6%부터 연 2%, 최대 30%)</strong>을 적용했습니다. 표1 보유기간 공제율은 ' + r.lt.holdRate + '%이고 공제액은 <strong>' + won(r.ltDeduction) + '</strong>원입니다. 거주 2년을 채우면 표2로 올라가 최대 80%까지 받을 수 있습니다.';
      } else {
        msg = '<strong>표1(보유 3년 6%부터 연 2%, 최대 30%)</strong>을 적용해 보유기간 공제율 ' + r.lt.holdRate + '%, 공제액 <strong>' + won(r.ltDeduction) + '</strong>원입니다. 일시적 2주택 특례를 못 받아 1세대 1주택 표2가 적용되지 않았습니다.';
      }
    } else {
      msg = '보유기간이 3년 미만이라 장기보유특별공제가 없습니다(제95조②).';
    }
    el.dedInsight.innerHTML = msg;
  }

  function renderVerdict(r) {
    var items = r.verdictItems || [];
    var states = { ok: '✓', no: '✗', na: '–', warn: '!' };
    var headline, cls;
    if (r.status === 'exempt') {
      headline = '비과세 대상 — 양도소득세 0원';
      cls = 'verdict is-ok';
    } else if (r.status === 'partial') {
      headline = '고가주택 — 12억원 초과분 비율만 과세';
      cls = 'verdict is-mid';
    } else if (r.status === 'loss') {
      headline = '양도차손 — 과세 소득 없음';
      cls = 'verdict';
    } else {
      headline = (r.mode === 'temp2' && !r.baseEligible)
        ? '일시적 2주택 특례 미충족 — 전액 과세'
        : '비과세 요건 미충족 — 전액 과세';
      cls = 'verdict is-over';
    }
    el.verdictBox.className = cls;
    el.verdictHeadline.textContent = headline;
    el.verdictList.innerHTML = items.map(function (it) {
      return '<li class="is-' + it.state + '"><span class="v-mark" aria-hidden="true">' + states[it.state] + '</span><span class="v-body"><b>' + esc(it.label) + '</b> ' + esc(it.text) + '</span></li>';
    }).join('');
  }

  /* ── 계산 실행 ───────────────────────────────────────────── */
  function computeNow() {
    var r;
    try {
      r = window.CapitalGainsHome.compute({
        mode: state.mode,
        sale: state.sale,
        acquisition: state.acquisition,
        expense: state.expense,
        holdYears: state.holdYears,
        holdMonths: state.holdMonths,
        resYears: state.resYears,
        resMonths: state.resMonths,
        adjustAcq: state.adjustAcq,
        timing: state.timing,
        temp2: state.temp2
      });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    renderMain(r);
    save();
  }

  function paintInputs() {
    el.saleAmount.value = state.sale ? num(state.sale) : '';
    el.acqAmount.value = state.acquisition ? num(state.acquisition) : '';
    el.expenseAmount.value = state.expense ? num(state.expense) : '';
    el.holdYears.value = state.holdYears;
    el.holdMonths.value = state.holdMonths;
    el.resYears.value = state.resYears;
    el.resMonths.value = state.resMonths;
    el.adjustAcq.checked = state.adjustAcq === true;

    el.oldAcqDate.value = state.temp2.oldAcqDate || '';
    el.newAcqDate.value = state.temp2.newAcqDate || '';
    el.oldSaleDate.value = state.temp2.oldSaleDate || '';
    el.oldAdjust.checked = state.temp2.oldAdjust === true;
    el.newAdjust.checked = state.temp2.newAdjust === true;

    el.modeSingle.setAttribute('aria-pressed', state.mode === 'single' ? 'true' : 'false');
    el.modeTemp2.setAttribute('aria-pressed', state.mode === 'temp2' ? 'true' : 'false');
    el.timing2026.setAttribute('aria-pressed', state.timing === '2026' ? 'true' : 'false');
    el.timing2027.setAttribute('aria-pressed', state.timing === '2027' ? 'true' : 'false');
    el.temp2Panel.hidden = state.mode !== 'temp2';
  }

  function bindMoney(input, apply) {
    if (!input) return;
    input.addEventListener('input', function () {
      var pos = input.selectionStart;
      var before = input.value.length;
      input.value = input.value.replace(/[^0-9]/g, '');
      var after = input.value.length;
      if (pos != null && before !== after) {
        try { input.setSelectionRange(pos - (before - after), pos - (before - after)); } catch (e) { /* noop */ }
      }
      apply(digits(input.value));
      computeNow();
    });
    input.addEventListener('blur', function () {
      var v = digits(input.value);
      input.value = v ? num(v) : '';
      apply(v);
      computeNow();
    });
  }

  function bindPeriod(yearInput, monthInput, yKey, mKey, maxYears) {
    function onYear() {
      var v = digits(yearInput.value).slice(0, 2);
      if (v !== '' && Number(v) > maxYears) v = String(maxYears);
      yearInput.value = v;
      state[yKey] = v;
      computeNow();
    }
    function onMonth() {
      var v = digits(monthInput.value).slice(0, 2);
      if (v !== '' && Number(v) > 11) v = '11';
      monthInput.value = v;
      state[mKey] = v;
      computeNow();
    }
    yearInput.addEventListener('input', onYear);
    monthInput.addEventListener('input', onMonth);
    yearInput.addEventListener('blur', function () { if (yearInput.value === '') { state[yKey] = ''; } });
    monthInput.addEventListener('blur', function () { if (monthInput.value === '') { state[mKey] = ''; } });
  }

  function reset() {
    var keep = state.mode;
    state = clone(DEFAULTS);
    state.mode = keep || 'single';
    paintInputs();
    computeNow();
  }

  function init() {
    state = loadState();

    el.saleAmount = document.getElementById('saleAmount');
    el.acqAmount = document.getElementById('acqAmount');
    el.expenseAmount = document.getElementById('expenseAmount');
    el.holdYears = document.getElementById('holdYears');
    el.holdMonths = document.getElementById('holdMonths');
    el.resYears = document.getElementById('resYears');
    el.resMonths = document.getElementById('resMonths');
    el.adjustAcq = document.getElementById('adjustAcq');

    el.modeSingle = document.getElementById('modeSingle');
    el.modeTemp2 = document.getElementById('modeTemp2');
    el.timing2026 = document.getElementById('timing2026');
    el.timing2027 = document.getElementById('timing2027');
    el.temp2Panel = document.getElementById('temp2Panel');
    el.oldAcqDate = document.getElementById('oldAcqDate');
    el.newAcqDate = document.getElementById('newAcqDate');
    el.oldSaleDate = document.getElementById('oldSaleDate');
    el.oldAdjust = document.getElementById('oldAdjust');
    el.newAdjust = document.getElementById('newAdjust');

    el.taxAmount = document.getElementById('taxAmount');
    el.taxSub = document.getElementById('taxSub');
    el.resultBadge = document.getElementById('resultBadge');
    el.statGain = document.getElementById('statGain');
    el.statTaxableGain = document.getElementById('statTaxableGain');
    el.statDeduction = document.getElementById('statDeduction');
    el.statIncome = document.getElementById('statIncome');
    el.statBaseDeduction = document.getElementById('statBaseDeduction');
    el.statTaxBase = document.getElementById('statTaxBase');
    el.statIncomeTax = document.getElementById('statIncomeTax');
    el.statLocalTax = document.getElementById('statLocalTax');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');

    el.dedAmount = document.getElementById('dedAmount');
    el.dedBadge = document.getElementById('dedBadge');
    el.dedSub = document.getElementById('dedSub');
    el.statDedHold = document.getElementById('statDedHold');
    el.statDedRes = document.getElementById('statDedRes');
    el.statDedRate = document.getElementById('statDedRate');
    el.statDedBase = document.getElementById('statDedBase');
    el.dedInsight = document.getElementById('dedInsight');

    el.verdictBox = document.getElementById('verdictBox');
    el.verdictHeadline = document.getElementById('verdictHeadline');
    el.verdictList = document.getElementById('verdictList');

    paintInputs();

    bindMoney(el.saleAmount, function (v) { state.sale = v; });
    bindMoney(el.acqAmount, function (v) { state.acquisition = v; });
    bindMoney(el.expenseAmount, function (v) { state.expense = v; });

    bindPeriod(el.holdYears, el.holdMonths, 'holdYears', 'holdMonths', 80);
    bindPeriod(el.resYears, el.resMonths, 'resYears', 'resMonths', 80);

    el.adjustAcq.addEventListener('change', function () { state.adjustAcq = el.adjustAcq.checked; computeNow(); });
    el.modeSingle.addEventListener('click', function () { state.mode = 'single'; paintInputs(); computeNow(); });
    el.modeTemp2.addEventListener('click', function () { state.mode = 'temp2'; paintInputs(); computeNow(); });
    el.timing2026.addEventListener('click', function () { state.timing = '2026'; paintInputs(); computeNow(); });
    el.timing2027.addEventListener('click', function () { state.timing = '2027'; paintInputs(); computeNow(); });

    el.oldAcqDate.addEventListener('change', function () { state.temp2.oldAcqDate = el.oldAcqDate.value; computeNow(); });
    el.newAcqDate.addEventListener('change', function () { state.temp2.newAcqDate = el.newAcqDate.value; computeNow(); });
    el.oldSaleDate.addEventListener('change', function () { state.temp2.oldSaleDate = el.oldSaleDate.value; computeNow(); });
    el.oldAdjust.addEventListener('change', function () { state.temp2.oldAdjust = el.oldAdjust.checked; computeNow(); });
    el.newAdjust.addEventListener('change', function () { state.temp2.newAdjust = el.newAdjust.checked; computeNow(); });

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', reset);

    registerSw();
    computeNow();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.CAPITAL_GAINS_CONFIG && window.CAPITAL_GAINS_CONFIG.version) || '1.0.0';
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + v).catch(function () { /* 미지원 환경 무시 */ });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
