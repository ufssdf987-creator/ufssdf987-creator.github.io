/*!
 * app.js — ISA 절세 계산기 화면 조립 (75호)
 * 계산은 calc.js(IsaTax)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'isa-tax/v1';

  var DEFAULTS = {
    income: '10000000',
    type: 'productive',
    contribution: '20000000',
    age: '32',
    military: '0',
    prevSalary: '45000000',
    curSalary: '45000000',
    marginRate: '15'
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

  function normalizeState(saved) {
    var base = clone(DEFAULTS);
    if (!saved || typeof saved !== 'object') return base;
    var types = window.IsaTax ? window.IsaTax.TYPES : null;
    if (types && types[saved.type]) base.type = saved.type;
    base.income = digits(saved.income);
    base.contribution = digits(saved.contribution);
    base.age = digits(saved.age);
    base.military = digits(saved.military);
    base.prevSalary = digits(saved.prevSalary);
    base.curSalary = digits(saved.curSalary);
    var rates = window.IsaTax ? window.IsaTax.RULES.marginRates : [6, 15, 24, 35, 38, 40, 42, 45];
    base.marginRate = rates.indexOf(Number(saved.marginRate)) >= 0 ? String(saved.marginRate) : '15';
    return base;
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return clone(DEFAULTS);
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULTS);
    }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  function setStat(key, text) {
    if (el[key]) el[key].textContent = text;
  }

  function fillTable(tbody, rows) {
    tbody.innerHTML = rows.map(function (row) {
      var note = row.note ? '<span class="cell-note">' + row.note + '</span>' : '';
      var cls = row.total ? ' class="is-total"' : '';
      return '<tr' + cls + '><th scope="row">' + row.label + '</th><td><b>' + row.amount + '</b>' + note + '</td></tr>';
    }).join('');
  }

  function renderLimit(r) {
    if (!el.limitBox) return;
    if (r.limitExcess > 0) {
      el.limitBox.textContent = '2027년 납입 예정 ' + won(r.contribution) + ' → 연간 한도 ' + won(r.annualLimit) + '을 ' + won(r.limitExcess) + ' 초과했습니다. 한도 안 ' + won(r.limitCapped) + '원까지만 납입할 수 있고, 2028년(가입 2년 차) 한도는 미사용 이월을 포함해 ' + won(r.nextYearLimit) + '입니다.';
      el.limitBox.className = 'deadline-box is-over';
    } else {
      el.limitBox.textContent = '2027년 납입 예정 ' + won(r.contribution) + ' → 연간 한도 ' + won(r.annualLimit) + ' 중 남은 한도 ' + won(r.limitRemaining) + '입니다. 못 채운 한도는 다음 해로 이월돼 2028년 한도는 최대 ' + won(r.nextYearLimit) + '까지 늘어납니다.';
      el.limitBox.className = 'deadline-box is-live';
    }
  }

  function paintCompare(r) {
    if (!el.cmpRows) return;
    Array.prototype.forEach.call(el.cmpRows, function (tr) {
      var key = tr.getAttribute('data-type');
      var item = null;
      for (var i = 0; i < r.compare.length; i++) {
        if (r.compare[i].key === key) item = r.compare[i];
      }
      if (!item) return;
      var taxCell = tr.querySelector('[data-cell="tax"]');
      var afterCell = tr.querySelector('[data-cell="after"]');
      if (taxCell) taxCell.textContent = won(item.tax);
      if (afterCell) afterCell.textContent = won(item.afterTax);
      tr.classList.toggle('is-current', key === r.isaType);
      tr.classList.toggle('is-zero', item.tax === 0);
    });
  }

  function renderMain(r) {
    if (!r || r.ok === false) {
      el.savingAmount.textContent = '—';
      el.headlineSub.textContent = '입력값을 확인해 주세요.';
      el.resultBadge.textContent = '입력 확인';
      return;
    }

    el.savingAmount.textContent = won(r.savingOrdinary);
    el.resultBadge.textContent = r.badge;
    el.headlineSub.textContent = r.sub;

    setStat('statIncome', won(r.income));
    setStat('statOrdinary', won(r.taxOrdinary));
    setStat('statGeneral', won(r.taxGeneralIsa));
    setStat('statSeomin', won(r.taxSeominIsa));
    setStat('statProductive', won(r.taxProductive));
    setStat('statMyTax', won(r.myTax));
    setStat('statSaving', won(r.savingOrdinary));
    setStat('statLimit', r.limitExcess > 0 ? '초과 ' + won(r.limitExcess) : '잔여 ' + won(r.limitRemaining));
    setStat('statDeduction', won(r.youthDeduction));
    setStat('statDedSaving', won(r.youthSavingTotal));

    var ins;
    if (r.isaTypeProductive) {
      ins = '연 이자·배당 <strong>' + won(r.income) + '</strong>이면 일반과세 계좌는 <strong>' + won(r.taxOrdinary) + '</strong>, 일반 ISA 일반형은 <strong>' + won(r.taxGeneralIsa) + '</strong>, 생산적금융 ISA는 <strong>0원</strong>입니다. 일반계좌 대비 <strong>' + won(r.savingOrdinary) + '</strong>을 아끼고, 일반 ISA 일반형과 비교하면 <strong>' + won(r.savingVsGeneralIsa) + '</strong>을 더 아낍니다.';
    } else if (r.status === 'within') {
      ins = '연 이자·배당 <strong>' + won(r.income) + '</strong>이 ' + r.isaTypeShort + ' 비과세 한도 <strong>' + won(r.isaTypeProductive ? 0 : (r.isaType === 'seomin' ? 4000000 : 2000000)) + '</strong> 이내라 세금이 <strong>0원</strong>입니다. 일반계좌 대비 <strong>' + won(r.savingOrdinary) + '</strong> 절세입니다.';
    } else {
      ins = '연 이자·배당 <strong>' + won(r.income) + '</strong> 중 비과세 한도를 넘는 <strong>' + won(r.income - (r.isaType === 'seomin' ? 4000000 : 2000000)) + '</strong>에 9.9%를 적용해 <strong>' + won(r.myTax) + '</strong>이 나옵니다. 일반계좌 대비 <strong>' + won(r.savingOrdinary) + '</strong> 절세입니다.';
    }
    if (r.youthDeduction > 0) {
      ins += ' 청년 소득공제 <strong>' + won(r.youthDeduction) + '</strong>(납입액 10%, 연 200만 원 한도)에 한계세율 ' + r.marginRate + '%를 적용하면 예상 절세액은 <strong>' + won(r.youthSavingTotal) + '</strong>입니다.';
    }
    var extra = '';
    if (r.infos && r.infos.length) {
      extra = r.infos.map(function (t) { return '<span class="insight-extra">' + t + '</span>'; }).join('');
    }
    el.insight.innerHTML = ins + extra;

    if (r.warnings && r.warnings.length) {
      el.warnList.hidden = false;
      el.warnList.innerHTML = r.warnings.map(function (w) { return '<li>' + w + '</li>'; }).join('');
    } else {
      el.warnList.hidden = true;
      el.warnList.innerHTML = '';
    }

    fillTable(el.calcTable, r.rows);
    renderLimit(r);
    paintCompare(r);
  }

  function computeNow() {
    var r;
    try {
      r = window.IsaTax.compute({
        income: state.income,
        isaType: state.type,
        contribution: state.contribution,
        age: state.age,
        military: state.military,
        prevSalary: state.prevSalary,
        curSalary: state.curSalary,
        marginRate: state.marginRate
      });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    renderMain(r);
    save();
  }

  function paintInputs() {
    el.income.value = state.income ? num(state.income) : '';
    el.contribution.value = state.contribution ? num(state.contribution) : '';
    el.age.value = state.age === '' ? '' : state.age;
    el.military.value = state.military === '' ? '' : state.military;
    el.prevSalary.value = state.prevSalary ? num(state.prevSalary) : '';
    el.curSalary.value = state.curSalary ? num(state.curSalary) : '';
    el.marginRate.value = state.marginRate || '15';

    Array.prototype.forEach.call(el.typeChips, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-type') === state.type ? 'true' : 'false');
    });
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

  function bindSmallNumber(input, apply, max) {
    if (!input) return;
    input.addEventListener('input', function () {
      var v = digits(input.value).slice(0, 3);
      if (max != null && v !== '' && Number(v) > max) v = String(max);
      input.value = v;
      apply(v);
      computeNow();
    });
    input.addEventListener('blur', function () {
      apply(digits(input.value));
      input.value = state[input.id];
      computeNow();
    });
  }

  function setType(key) {
    state.type = key;
    paintInputs();
    computeNow();
  }

  function reset() {
    state = clone(DEFAULTS);
    paintInputs();
    computeNow();
  }

  function init() {
    state = loadState();

    el.income = document.getElementById('income');
    el.contribution = document.getElementById('contribution');
    el.age = document.getElementById('age');
    el.military = document.getElementById('military');
    el.prevSalary = document.getElementById('prevSalary');
    el.curSalary = document.getElementById('curSalary');
    el.marginRate = document.getElementById('marginRate');
    el.typeChips = document.querySelectorAll('.type-chips .chip');

    el.savingAmount = document.getElementById('savingAmount');
    el.headlineSub = document.getElementById('headlineSub');
    el.resultBadge = document.getElementById('resultBadge');
    el.statIncome = document.getElementById('statIncome');
    el.statOrdinary = document.getElementById('statOrdinary');
    el.statGeneral = document.getElementById('statGeneral');
    el.statSeomin = document.getElementById('statSeomin');
    el.statProductive = document.getElementById('statProductive');
    el.statMyTax = document.getElementById('statMyTax');
    el.statSaving = document.getElementById('statSaving');
    el.statLimit = document.getElementById('statLimit');
    el.statDeduction = document.getElementById('statDeduction');
    el.statDedSaving = document.getElementById('statDedSaving');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');
    el.limitBox = document.getElementById('limitBox');
    el.cmpRows = document.querySelectorAll('#compareTable tbody tr');

    paintInputs();

    bindMoney(el.income, function (v) { state.income = v; });
    bindMoney(el.contribution, function (v) { state.contribution = v; });
    bindMoney(el.prevSalary, function (v) { state.prevSalary = v; });
    bindMoney(el.curSalary, function (v) { state.curSalary = v; });
    bindSmallNumber(el.age, function (v) { state.age = v; }, 120);
    bindSmallNumber(el.military, function (v) { state.military = v; }, 6);

    el.marginRate.addEventListener('change', function () {
      state.marginRate = el.marginRate.value || '15';
      computeNow();
    });

    Array.prototype.forEach.call(el.typeChips, function (btn) {
      btn.addEventListener('click', function () { setType(btn.getAttribute('data-type')); });
    });

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', reset);

    registerSw();
    computeNow();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.ISA_TAX_CONFIG && window.ISA_TAX_CONFIG.version) || '1.0.0';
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
