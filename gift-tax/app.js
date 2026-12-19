/*!
 * app.js — 증여세 계산기 화면 조립 (74호)
 * 계산은 calc.js(GiftTax)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'gift-tax/v1';

  var DEFAULTS = {
    relation: 'adult',
    gift: '500000000',
    debt: '',
    prior: '',
    priorTax: '',
    marriage: false,
    skipGen: false,
    report: true,
    giftDate: '2026-12-19'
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
      var rels = window.GiftTax ? window.GiftTax.RELATIONS : null;
      if (rels && rels[saved.relation]) base.relation = saved.relation;
      base.gift = digits(saved.gift);
      base.debt = digits(saved.debt);
      base.prior = digits(saved.prior);
      base.priorTax = digits(saved.priorTax);
      base.marriage = saved.marriage === true;
      base.skipGen = saved.skipGen === true;
      base.report = saved.report !== false;
      if (typeof saved.giftDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.giftDate)) {
        base.giftDate = saved.giftDate;
      }
      return base;
    } catch (e) {
      return base;
    }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  function setStat(key, text) {
    if (el[key]) el[key].textContent = text;
  }

  function renderEmpty(msg) {
    el.taxAmount.textContent = '—';
    el.taxSub.textContent = msg;
    el.resultBadge.textContent = '입력 확인';
    ['statGift', 'statTaxableValue', 'statDeduction', 'statTaxBase', 'statRate',
      'statTax', 'statSurcharge', 'statCredit', 'statPayable', 'statEffective'
    ].forEach(function (k) { setStat(k, '—'); });
    el.insight.textContent = msg;
    el.warnList.hidden = true;
    el.warnList.innerHTML = '';
    el.calcTable.innerHTML = '';
    el.deadlineBox.textContent = '증여일을 넣으면 신고기한을 계산합니다.';
    el.deadlineBox.className = 'deadline-box';
  }

  function fillTable(tbody, rows) {
    tbody.innerHTML = rows.map(function (row) {
      var note = row.note ? '<span class="cell-note">' + row.note + '</span>' : '';
      var cls = row.total ? ' class="is-total"' : '';
      return '<tr' + cls + '><th scope="row">' + row.label + '</th><td><b>' + row.amount + '</b>' + note + '</td></tr>';
    }).join('');
  }

  function renderDeadline(d) {
    if (!d) {
      el.deadlineBox.textContent = '증여일을 넣으면 신고기한을 계산합니다.';
      el.deadlineBox.className = 'deadline-box';
      return;
    }
    var dm = Number(d.dueAdjusted.slice(5, 7));
    var dd = Number(d.dueAdjusted.slice(8, 10));
    var text = '증여일 ' + d.giftDate + ' → 신고기한은 ' + d.dueAdjusted.slice(0, 4) + '년 ' + dm + '월 ' + dd + '일(' + d.dueAdjustedWeekday + ')까지';
    if (d.adjusted) {
      text += '. ' + d.due.slice(0, 4) + '년 ' + Number(d.due.slice(5, 7)) + '월 ' + Number(d.due.slice(8, 10)) + '일이 ' + d.dueWeekday + '이라 국세기본법 제4조에 따라 다음 평일로 넘어갑니다(공휴일이면 그다음 평일).';
    } else {
      text += '. 증여받은 날이 속하는 달의 말일부터 3개월 이내입니다(제68조①). 공휴일이면 그다음 평일까지.';
    }
    el.deadlineBox.textContent = text;
    el.deadlineBox.className = 'deadline-box is-live';
  }

  function renderMain(r) {
    if (!r || r.ok === false) {
      renderEmpty((r && r.error) || '증여재산가액을 넣으면 바로 계산됩니다.');
      return;
    }

    el.taxAmount.textContent = won(r.payable);
    el.resultBadge.textContent = r.badge;
    el.taxSub.textContent = r.sub;

    setStat('statGift', won(r.giftAmount));
    setStat('statTaxableValue', won(r.taxableValue));
    setStat('statDeduction', '−' + won(r.totalDeduction));
    setStat('statTaxBase', won(r.taxBaseRaw));
    setStat('statRate', r.rate ? r.rate + '%' : '—');
    setStat('statTax', won(r.tax));
    setStat('statSurcharge', r.surchargeRate ? '+' + won(r.surcharge) + ' (' + r.surchargeRate + '%)' : '0원');
    setStat('statCredit', r.reportCredit ? '−' + won(r.reportCredit) : '0원');
    setStat('statPayable', won(r.payable));
    setStat('statEffective', r.effectiveRate.toFixed(2) + '%');

    var ins;
    if (r.status === 'deducted') {
      ins = '증여세 과세가액 <strong>' + won(r.taxableValue) + '</strong>원이 증여재산공제 <strong>' + won(r.totalDeduction) + '</strong>원 이내라 낼 증여세가 <strong>0원</strong>입니다.' +
        (r.marriageApplied ? ' 일반 공제 ' + won(r.generalDeduction) + '에 혼인·출산 공제 ' + won(r.marriageDeduction) + '을 더했습니다.' : '');
    } else if (r.status === 'below-min') {
      ins = '공제 뒤 과세표준이 <strong>' + won(r.taxBaseRaw) + '</strong>원으로 50만 원 미만이라 과세최저한에 따라 증여세를 부과하지 않습니다(제55조②).';
    } else {
      ins = '증여재산가액 <strong>' + won(r.giftAmount) + '</strong>' +
        (r.debt > 0 ? '에서 수증자가 인수한 채무 ' + won(r.debt) + '을 빼고' : '') +
        (r.priorAdded > 0 ? ' 10년 이내 합산 증여액 ' + won(r.priorAdded) + '을 더한' : '') +
        ' 증여세 과세가액 <strong>' + won(r.taxableValue) + '</strong>에서 공제 <strong>' + won(r.totalDeduction) + '</strong>을 뺀 과세표준 <strong>' + won(r.taxBase) + '</strong>에 ' +
        r.rate + '% 구간 세율과 누진공제 ' + won(r.prog) + '을 적용해 산출세액 ' + won(r.tax) +
        (r.surchargeRate ? ', 세대생략 할증 ' + r.surchargeRate + '% ' + won(r.surcharge) : '') +
        (r.priorTaxUsed > 0 ? ', 기납부세액 ' + won(r.priorTaxUsed) : '') +
        (r.report ? '을 반영하고 신고세액공제 3% ' + won(r.reportCredit) + '을 뺀' : '에서 신고세액공제 없이') +
        ' 최종 납부세액은 <strong>' + won(r.payable) + '</strong>입니다. 증여재산가액 대비 실효세율은 <strong>' + r.effectiveRate.toFixed(2) + '%</strong>입니다.';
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
    renderDeadline(r.deadline);
    paintRelationRows(r.relation);
    paintDeductionHints(r);
  }

  function paintRelationRows(relKey) {
    if (!el.dedRows) return;
    Array.prototype.forEach.call(el.dedRows, function (tr) {
      var on = tr.getAttribute('data-rel') === relKey;
      tr.classList.toggle('is-current', on);
    });
  }

  function paintDeductionHints(r) {
    if (!el.marriageHint) return;
    if (r.relationDirect) {
      var adult = !r.relationMinor;
      el.marriageHint.textContent = adult
        ? '부모·조부모에게 혼인(신고일 전후 2년)·출산(출생일부터 2년) 때 받으면 일반 공제 5,000만 원과 별도로 1억 원을 더 공제받아 최대 1억 5천만 원까지 0원입니다. 부부가 각자 본인 부모에게 받으면 합쳐 최대 3억 원까지 공제됩니다.'
        : '미성년 수증자도 혼인·출산 공제 대상이면 일반 공제 2,000만 원과 별도로 1억 원이 더해져 1억 2천만 원까지 공제됩니다(받은 사람이 성인인 경우가 대부분입니다).';
    } else {
      el.marriageHint.textContent = '혼인·출산 증여재산공제는 직계존속(부모·조부모)으로부터 받을 때만 적용됩니다.';
    }
  }

  /* ── 계산 실행 ───────────────────────────────────────────── */
  function computeNow() {
    var r;
    try {
      r = window.GiftTax.compute({
        relation: state.relation,
        giftAmount: state.gift,
        debt: state.debt,
        priorGift: state.prior,
        priorTax: state.priorTax,
        marriage: state.marriage,
        skipGen: state.skipGen,
        report: state.report,
        giftDate: state.giftDate
      });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    renderMain(r);
    save();
  }

  function isDirect(relKey) {
    var rels = window.GiftTax ? window.GiftTax.RELATIONS : null;
    return !!(rels && rels[relKey] && rels[relKey].direct);
  }

  function paintInputs() {
    el.giftAmount.value = state.gift ? num(state.gift) : '';
    el.debtAmount.value = state.debt ? num(state.debt) : '';
    el.priorGift.value = state.prior ? num(state.prior) : '';
    el.priorTax.value = state.priorTax ? num(state.priorTax) : '';
    el.giftDate.value = state.giftDate || '';

    var direct = isDirect(state.relation);
    if (!direct) {
      state.marriage = false;
      state.skipGen = false;
    }
    el.marriage.disabled = !direct;
    el.marriage.checked = state.marriage === true;
    el.skipGen.disabled = !direct;
    el.skipGen.checked = state.skipGen === true;
    el.report.checked = state.report !== false;

    Array.prototype.forEach.call(el.relChips, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-rel') === state.relation ? 'true' : 'false');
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

  function setRelation(key) {
    state.relation = key;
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

    el.giftAmount = document.getElementById('giftAmount');
    el.debtAmount = document.getElementById('debtAmount');
    el.priorGift = document.getElementById('priorGift');
    el.priorTax = document.getElementById('priorTax');
    el.giftDate = document.getElementById('giftDate');
    el.marriage = document.getElementById('marriage');
    el.skipGen = document.getElementById('skipGen');
    el.report = document.getElementById('report');
    el.relChips = document.querySelectorAll('.rel-chips .chip');

    el.taxAmount = document.getElementById('taxAmount');
    el.taxSub = document.getElementById('taxSub');
    el.resultBadge = document.getElementById('resultBadge');
    el.statGift = document.getElementById('statGift');
    el.statTaxableValue = document.getElementById('statTaxableValue');
    el.statDeduction = document.getElementById('statDeduction');
    el.statTaxBase = document.getElementById('statTaxBase');
    el.statRate = document.getElementById('statRate');
    el.statTax = document.getElementById('statTax');
    el.statSurcharge = document.getElementById('statSurcharge');
    el.statCredit = document.getElementById('statCredit');
    el.statPayable = document.getElementById('statPayable');
    el.statEffective = document.getElementById('statEffective');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');
    el.deadlineBox = document.getElementById('deadlineBox');
    el.marriageHint = document.getElementById('marriageHint');
    el.dedRows = document.querySelectorAll('#deductionTable tbody tr');

    paintInputs();

    bindMoney(el.giftAmount, function (v) { state.gift = v; });
    bindMoney(el.debtAmount, function (v) { state.debt = v; });
    bindMoney(el.priorGift, function (v) { state.prior = v; });
    bindMoney(el.priorTax, function (v) { state.priorTax = v; });

    el.giftDate.addEventListener('change', function () {
      state.giftDate = el.giftDate.value || '';
      computeNow();
    });
    el.giftDate.addEventListener('input', function () {
      state.giftDate = el.giftDate.value || '';
      computeNow();
    });

    el.marriage.addEventListener('change', function () { state.marriage = el.marriage.checked; computeNow(); });
    el.skipGen.addEventListener('change', function () { state.skipGen = el.skipGen.checked; computeNow(); });
    el.report.addEventListener('change', function () { state.report = el.report.checked; computeNow(); });

    Array.prototype.forEach.call(el.relChips, function (btn) {
      btn.addEventListener('click', function () { setRelation(btn.getAttribute('data-rel')); });
    });

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', reset);

    registerSw();
    computeNow();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.GIFT_TAX_CONFIG && window.GIFT_TAX_CONFIG.version) || '1.0.0';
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
