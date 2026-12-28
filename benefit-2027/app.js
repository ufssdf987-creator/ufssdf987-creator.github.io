/*!
 * app.js — 2027 혼인·출산·청년 지원금 계산기 화면 조립 (76호)
 * 계산은 calc.js(Benefit2027)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'benefit-2027/v1';

  var DEFAULTS = {
    birthOrder: 'first',
    bornWhen: 'h1',
    birthMonth: '3',
    region: 'base',
    under13: '1',
    homeCare: true,
    newlywed: false,
    youth: true,
    youthArea: 'nonmetro'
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

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function normalizeState(saved) {
    var base = clone(DEFAULTS);
    if (!saved || typeof saved !== 'object') return base;
    if (['first', 'second', 'thirdPlus', 'none'].indexOf(saved.birthOrder) >= 0) base.birthOrder = saved.birthOrder;
    if (['h1', 'h2', 'none'].indexOf(saved.bornWhen) >= 0) base.bornWhen = saved.bornWhen;
    base.birthMonth = clampMonth(digits(saved.birthMonth) || '3', base.bornWhen);
    if (['base', 'prefer'].indexOf(saved.region) >= 0) base.region = saved.region;
    base.under13 = digits(saved.under13 === undefined ? '1' : saved.under13).slice(0, 2);
    if (base.under13 === '') base.under13 = '0';
    base.homeCare = !!saved.homeCare;
    base.newlywed = !!saved.newlywed;
    base.youth = !!saved.youth;
    if (['metro', 'nonmetro'].indexOf(saved.youthArea) >= 0) base.youthArea = saved.youthArea;
    return base;
  }

  function clampMonth(v, when) {
    var n = Number(v) || 3;
    var lo = when === 'h2' ? 7 : 1;
    var hi = when === 'h2' ? 12 : 6;
    if (when === 'none') return String(n);
    if (n < lo) n = lo;
    if (n > hi) n = hi;
    return String(n);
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
      var cls = row.total ? ' class="is-total"' : '';
      return '<tr' + cls + '><th scope="row">' + row.label + '</th><td><b>' + row.amount + '</b></td></tr>';
    }).join('');
  }

  function renderSettleBox(r) {
    if (!el.settleBox) return;
    if (!r.hasBirth) {
      el.settleBox.textContent = '출산 조건을 선택하면 2027년 7월 이후 아동기본수당·아이맞이지원금 지급과 1~6월 출생아 소급 정산액을 계산합니다.';
      el.settleBox.className = 'deadline-box is-live';
      return;
    }
    if (r.bornWhen === 'h1' && r.settlement) {
      var s = r.settlement;
      el.settleBox.textContent = '2027년 ' + r.birthMonth + '월 출생아 → 1~6월 기존 지급액(' + won(s.legacy.total) + ')을 먼저 받고, 7월 개편 급여 지급 시 아이맞이지원금 차액 ' + won(s.giftRefund) + ' + 아동기본수당 차액 ' + won(s.allowanceRefund) + ' = 합계 ' + won(s.totalRefund) + '을 일괄 정산받습니다.';
      el.settleBox.className = 'deadline-box is-live';
    } else if (r.bornWhen === 'h2') {
      el.settleBox.textContent = '2027년 ' + r.birthMonth + '월 이후 출생아 → 소급 정산 없이 출생월부터 개편 급여를 받습니다. 아이맞이지원금 ' + won(r.gift.total) + '은 분기별 4회(' + won(r.gift.quarterly) + ' × 4회)로 나눠 지급됩니다.';
      el.settleBox.className = 'deadline-box is-live';
    } else {
      el.settleBox.textContent = '출산이 없는 경우에는 13세 미만 자녀의 아동기본수당(2027년 7월부터 월 ' + won(r.allowance.monthlyBase + r.allowance.monthlyAdd) + ')과 청년문화패스를 계산합니다.';
      el.settleBox.className = 'deadline-box is-live';
    }
  }

  function paintCompare(r) {
    if (!el.cmpRows) return;
    var map = {
      gift: r.hasBirth ? won(r.gift.total) : '—',
      allowance: r.hasBirth ? won(r.allowance.lifetimeTotal) : '—',
      allowance2027: won(r.allowance.pay2027),
      settlement: (r.bornWhen === 'h1' && r.settlement) ? won(r.settlement.totalRefund) : (r.hasBirth ? '0원 (소급 없음)' : '—'),
      youthpass: won(r.youthPass),
      marriage: r.marriage.eligible ? won(r.marriage.amount) + ' (입법 진행)' : '—',
      total2027: won(r.total2027Confirmed),
      totalLifetime: won(r.totalLifetimeConfirmed)
    };
    Array.prototype.forEach.call(el.cmpRows, function (tr) {
      var key = tr.getAttribute('data-key');
      var cell = tr.querySelector('[data-cell="value"]');
      if (cell && map[key] !== undefined) cell.textContent = map[key];
    });
  }

  function renderMain(r) {
    if (!r || r.ok === false) {
      el.resultAmount.textContent = '—';
      el.headlineSub.textContent = '입력값을 확인해 주세요.';
      el.resultBadge.textContent = '입력 확인';
      return;
    }

    el.resultAmount.textContent = won(r.total2027Confirmed);
    el.resultBadge.textContent = r.badge;
    el.headlineSub.textContent = r.sub;

    setStat('statGift', r.hasBirth ? won(r.gift.total) : '—');
    setStat('statGiftQuarter', r.hasBirth ? won(r.gift.quarterly) + ' × 4회' : '—');
    setStat('statAllowanceMonthly', r.hasBirth ? won(r.allowance.newbornMonthly) : won(r.allowance.householdMonthly));
    setStat('statAllowanceLifetime', r.hasBirth ? won(r.allowance.lifetimeTotal) : '—');
    setStat('statSettlement', r.bornWhen === 'h1' && r.settlement ? won(r.settlement.totalRefund) : (r.hasBirth ? '0원' : '—'));
    setStat('statYouthPass', won(r.youthPass));
    setStat('statMarriage', r.marriage.eligible ? won(r.marriage.amount) + ' (진행)' : '—');
    setStat('statLifetime', won(r.totalLifetimeConfirmed));
    setStat('statHousehold', won(r.allowance.householdMonthly));

    var ins;
    if (r.hasBirth) {
      ins = '<strong>' + r.orderLabel + ' · ' + r.regionLabel + ' · 2027년 ' + r.birthMonth + '월 ' +
        (r.bornWhen === 'h1' ? '상반기' : '하반기') + ' 출생</strong> 기준으로, ' +
        '아이맞이지원금 <strong>' + won(r.gift.total) + '</strong>' +
        (r.bornWhen === 'h1' ? ' (7월 소급 정산 차액 ' + won(r.gift.refund) + ')' : ' (분기 4회 ' + won(r.gift.quarterly) + ')') +
        ', 아동기본수당은 0~1세 때 월 <strong>' + won(r.allowance.newbornMonthly) + '</strong>, 13세까지 총 <strong>' + won(r.allowance.lifetimeTotal) + '</strong>' +
        (r.homeCare ? ' (0~1세 가정양육 가산 월 30만 원 포함)' : '') + '입니다.';
    } else {
      ins = '출산이 없는 조건입니다. 13세 미만 자녀 ' + r.under13 + '명 기준 2027년 7월부터 아동기본수당은 월 <strong>' + won(r.allowance.householdMonthly) + '</strong>' + (r.homeCare ? ' (가정양육 가산 포함)' : '') + '입니다.';
    }
    if (r.youthPass > 0) {
      ins += ' 청년문화패스는 ' + (r.youthArea === 'nonmetro' ? '비수도권 15만 원' : '수도권 10만 원') + '입니다.';
    }
    if (r.marriage.eligible) {
      ins += ' 혼인지원금 <strong>100만 원</strong>(1인당 50만 원)은 예산에 편성됐지만 지급 근거 법률이 국회 심의 중이라 별도로 표시했습니다.';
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
    renderSettleBox(r);
    paintCompare(r);
  }

  function computeNow() {
    var r;
    try {
      r = window.Benefit2027.compute({
        birthOrder: state.birthOrder,
        bornWhen: state.bornWhen,
        birthMonth: state.birthMonth,
        region: state.region,
        under13: state.under13,
        homeCare: state.homeCare,
        newlywed: state.newlywed,
        youth: state.youth,
        youthArea: state.youthArea
      });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    renderMain(r);
    save();
  }

  function syncMonthOptions() {
    if (!el.birthMonth) return;
    var when = state.bornWhen;
    Array.prototype.forEach.call(el.birthMonth.options, function (opt) {
      var m = Number(opt.value);
      var show = when === 'h1' ? (m <= 6) : when === 'h2' ? (m >= 7) : true;
      opt.hidden = !show;
      opt.disabled = !show;
    });
    if (when !== 'none') state.birthMonth = clampMonth(state.birthMonth, when);
    el.birthMonth.value = state.birthMonth;
    var noBirth = when === 'none' || state.birthOrder === 'none';
    if (el.birthMonthField) el.birthMonthField.hidden = noBirth;
  }

  function paintInputs() {
    Array.prototype.forEach.call(el.orderChips, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-order') === state.birthOrder ? 'true' : 'false');
    });
    Array.prototype.forEach.call(el.whenChips, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-when') === state.bornWhen ? 'true' : 'false');
    });
    Array.prototype.forEach.call(el.regionChips, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-region') === state.region ? 'true' : 'false');
    });
    Array.prototype.forEach.call(el.youthAreaChips, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-youtharea') === state.youthArea ? 'true' : 'false');
    });
    if (el.under13) el.under13.value = state.under13;
    if (el.homeCare) el.homeCare.checked = !!state.homeCare;
    if (el.newlywed) el.newlywed.checked = !!state.newlywed;
    if (el.youth) el.youth.checked = !!state.youth;
    if (el.youthAreaGroup) el.youthAreaGroup.hidden = !state.youth;
    syncMonthOptions();
  }

  function init() {
    state = loadState();

    el.orderChips = document.querySelectorAll('.order-chips .chip');
    el.whenChips = document.querySelectorAll('.when-chips .chip');
    el.regionChips = document.querySelectorAll('.region-chips .chip');
    el.youthAreaChips = document.querySelectorAll('.youtharea-chips .chip');
    el.birthMonth = document.getElementById('birthMonth');
    el.birthMonthField = document.getElementById('birthMonthField');
    el.under13 = document.getElementById('under13');
    el.homeCare = document.getElementById('homeCare');
    el.newlywed = document.getElementById('newlywed');
    el.youth = document.getElementById('youth');
    el.youthAreaGroup = document.getElementById('youthAreaGroup');

    el.resultAmount = document.getElementById('resultAmount');
    el.resultBadge = document.getElementById('resultBadge');
    el.headlineSub = document.getElementById('headlineSub');
    el.statGift = document.getElementById('statGift');
    el.statGiftQuarter = document.getElementById('statGiftQuarter');
    el.statAllowanceMonthly = document.getElementById('statAllowanceMonthly');
    el.statAllowanceLifetime = document.getElementById('statAllowanceLifetime');
    el.statSettlement = document.getElementById('statSettlement');
    el.statYouthPass = document.getElementById('statYouthPass');
    el.statMarriage = document.getElementById('statMarriage');
    el.statLifetime = document.getElementById('statLifetime');
    el.statHousehold = document.getElementById('statHousehold');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');
    el.settleBox = document.getElementById('settleBox');
    el.cmpRows = document.querySelectorAll('#compareTable tbody tr');

    paintInputs();

    Array.prototype.forEach.call(el.orderChips, function (btn) {
      btn.addEventListener('click', function () {
        state.birthOrder = btn.getAttribute('data-order');
        if (state.birthOrder !== 'none' && state.bornWhen === 'none') {
          state.bornWhen = state.birthOrder === 'none' ? 'none' : 'h2';
          if (state.bornWhen === 'h2') state.birthMonth = '7';
        }
        paintInputs();
        computeNow();
      });
    });

    Array.prototype.forEach.call(el.whenChips, function (btn) {
      btn.addEventListener('click', function () {
        var w = btn.getAttribute('data-when');
        state.bornWhen = w;
        if (w === 'h1') state.birthMonth = '3';
        if (w === 'h2') state.birthMonth = '7';
        if (w === 'none') {
          paintInputs();
          computeNow();
          return;
        }
        paintInputs();
        computeNow();
      });
    });

    Array.prototype.forEach.call(el.regionChips, function (btn) {
      btn.addEventListener('click', function () {
        state.region = btn.getAttribute('data-region');
        paintInputs();
        computeNow();
      });
    });

    Array.prototype.forEach.call(el.youthAreaChips, function (btn) {
      btn.addEventListener('click', function () {
        state.youthArea = btn.getAttribute('data-youtharea');
        paintInputs();
        computeNow();
      });
    });

    if (el.birthMonth) {
      el.birthMonth.addEventListener('change', function () {
        state.birthMonth = clampMonth(el.birthMonth.value, state.bornWhen);
        el.birthMonth.value = state.birthMonth;
        computeNow();
      });
    }

    if (el.under13) {
      el.under13.addEventListener('input', function () {
        var v = digits(el.under13.value).slice(0, 2);
        el.under13.value = v;
        state.under13 = v === '' ? '0' : v;
        computeNow();
      });
      el.under13.addEventListener('blur', function () {
        el.under13.value = state.under13;
        computeNow();
      });
    }

    if (el.homeCare) el.homeCare.addEventListener('change', function () { state.homeCare = el.homeCare.checked; computeNow(); });
    if (el.newlywed) el.newlywed.addEventListener('change', function () { state.newlywed = el.newlywed.checked; computeNow(); });
    if (el.youth) {
      el.youth.addEventListener('change', function () {
        state.youth = el.youth.checked;
        paintInputs();
        computeNow();
      });
    }

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', function () {
      state = clone(DEFAULTS);
      paintInputs();
      computeNow();
    });

    registerSw();
    computeNow();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.BENEFIT_2027_CONFIG && window.BENEFIT_2027_CONFIG.version) || '1.0.0';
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
