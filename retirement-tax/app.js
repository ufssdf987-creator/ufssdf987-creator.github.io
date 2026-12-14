/*!
 * app.js — 상태·화면 조립·서비스 워커
 */
(function () {
  'use strict';

  var M = window.RETIRE;
  var CFG = window.RETIRE_CONFIG || { version: '1.0.0', examples: {} };
  var KEY = 'retirement-tax.inputs.v1';
  var el = {};
  var state = {
    pay: '',
    years: '',
    pensionYears: '10',
    startYear: '1'
  };
  var exampleCursor = 0;

  function $(id) { return document.getElementById(id); }

  function won(v) {
    var num = Math.round(v || 0);
    var sign = num < 0 ? '-' : '';
    return sign + Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function digits(v) { return String(v || '').replace(/[^0-9]/g, ''); }

  function pct(v) {
    var n = Math.round((v || 0) * 1000) / 10;
    return (n % 1 === 0 ? String(n) : n.toFixed(1)) + '%';
  }

  function cache() {
    ['pay', 'years', 'pensionYears', 'startYear', 'yearsNote',
      'resultBadge', 'savingAmount', 'savingSub', 'statLiquid', 'statPension', 'statDiff', 'statRelief',
      'rowPay', 'rowYears', 'rowYearsSmall', 'rowSevDed', 'rowConverted', 'rowConvDed', 'rowTaxBase',
      'rowConvTax', 'rowIncomeTax', 'rowLocalTax', 'rowLiquidTotal', 'rowIrpTax', 'rowIrpSmall',
      'rowIrpWrap', 'rowSaving', 'resultNote',
      'liquidBox', 'irpBox', 'liquidBig', 'liquidBody', 'irpBig', 'irpBody', 'diffStrip',
      'yearBody', 'yearHint', 'limitNote', 'compareHint', 'appVersion'].forEach(function (id) { el[id] = $(id); });
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      Object.keys(state).forEach(function (k) {
        if (saved[k] != null) state[k] = String(saved[k]);
      });
      if (['1', '11', '21'].indexOf(state.startYear) < 0) state.startYear = '1';
      if (!(Number(state.pensionYears) >= 1)) state.pensionYears = '10';
    } catch (e) { /* 저장소 접근 불가 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  function fillInputs() {
    el.pay.value = state.pay ? Number(state.pay).toLocaleString('en-US') : '';
    el.years.value = state.years ? String(state.years) : '';
    el.pensionYears.value = state.pensionYears ? String(state.pensionYears) : '10';
    el.startYear.value = state.startYear || '1';
  }

  function readInputs() {
    state.pay = digits(el.pay.value);
    var y = el.years.value.replace(/[^0-9.]/g, '');
    var parts = y.split('.');
    state.years = parts.length > 1 ? parts[0] + '.' + parts.slice(1).join('').slice(0, 2) : parts[0];
    state.pensionYears = digits(el.pensionYears.value);
    state.startYear = el.startYear.value;
  }

  function payload() {
    return {
      pay: state.pay,
      years: state.years,
      pensionYears: state.pensionYears,
      startYear: state.startYear
    };
  }

  function render() {
    var r = M.compute(payload());
    var p = r.pension;
    var hasInput = r.hasInput;

    if (!hasInput) {
      el.resultBadge.textContent = '입력 전';
      el.resultBadge.className = 'result-badge';
    } else if (p.excessYears > 0) {
      el.resultBadge.textContent = '한도 초과 주의';
      el.resultBadge.className = 'result-badge is-warn';
    } else if (r.saving > 0) {
      el.resultBadge.textContent = 'IRP 유리';
      el.resultBadge.className = 'result-badge is-ok';
    } else {
      el.resultBadge.textContent = '차이 없음';
      el.resultBadge.className = 'result-badge';
    }

    el.savingAmount.textContent = hasInput ? won(r.saving) : '0원';
    el.savingSub.innerHTML = hasInput
      ? '일시금 ' + won(r.liquid.net) + ' vs IRP 연금 ' + won(p.net)
        + ' · ' + p.years + '년 분할 · 평균 ' + pct(p.avgRelief) + ' 감면'
      : '퇴직급여와 근속연수를 넣으면 일시금과 IRP 연금의 실수령 차이를 계산합니다.';

    el.statLiquid.textContent = hasInput ? won(r.liquid.totalTax) : '0원';
    el.statPension.textContent = hasInput ? won(p.totalTax) : '0원';
    el.statDiff.textContent = hasInput ? won(r.saving) : '0원';
    el.statRelief.textContent = hasInput ? pct(p.avgRelief) : '—';

    el.rowPay.textContent = won(r.pay);
    el.rowYears.textContent = hasInput ? r.yearsCeil + '년' : '—';
    el.rowYearsSmall.textContent = hasInput && r.yearsCeil !== r.years
      ? String(r.years) + '→올림'
      : '적용';
    el.rowYearsSmall.className = hasInput && r.yearsCeil !== r.years ? 'years-hot' : '';
    el.rowSevDed.textContent = hasInput ? won(r.liquid.sevDed) : '0원';
    el.rowConverted.textContent = hasInput ? won(r.liquid.converted) : '0원';
    el.rowConvDed.textContent = hasInput ? won(r.liquid.convDed) : '0원';
    el.rowTaxBase.textContent = hasInput ? won(r.liquid.taxBase) : '0원';
    el.rowConvTax.textContent = hasInput ? won(r.liquid.convTax) : '0원';
    el.rowIncomeTax.textContent = hasInput ? won(r.liquid.incomeTax) : '0원';
    el.rowLocalTax.textContent = hasInput ? won(r.liquid.localTax) : '0원';
    el.rowLiquidTotal.textContent = hasInput ? won(r.liquid.totalTax) : '0원';
    el.rowIrpTax.textContent = hasInput ? won(p.totalTax) : '0원';
    el.rowIrpSmall.textContent = hasInput
      ? (p.excessYears > 0 ? p.years + '년 분할 · 초과 ' + p.excessYears + '년' : p.years + '년 분할')
      : '감면';
    el.rowSaving.textContent = hasInput ? won(r.saving) : '0원';

    if (!hasInput) {
      el.resultNote.textContent = '퇴직소득세는 1년치 소득처럼 환산해 세율을 매긴 뒤 다시 근속연수로 곱하는 방식(연분연승)입니다.';
    } else if (p.excessYears > 0) {
      el.resultNote.innerHTML = p.years + '년 분할은 연금수령한도를 넘는 해가 <b>' + p.excessYears + '년</b>입니다. '
        + '한도를 넘긴 <b>' + won(p.outsideTotal) + '</b>은 연금 외 수령으로 보아 퇴직소득세를 100% 냅니다. '
        + '한도 안에 전부 들어가려면 <b>' + r.minYears + '년 이상</b>으로 나눠 받으세요.';
    } else {
      el.resultNote.innerHTML = '전액 연금수령한도 안에서 받는 계획입니다. 세금을 <b>' + won(r.saving)
        + '</b> 덜 내고, 실수령은 <b>' + pct(r.savingRate) + '</b> 늘어납니다.';
    }

    var best = r.liquid.net >= p.net ? 'liquid' : 'irp';
    el.liquidBox.classList.toggle('is-best', best === 'liquid');
    el.irpBox.classList.toggle('is-best', best === 'irp');
    el.liquidBig.textContent = hasInput ? won(r.liquid.net) : '0원';
    el.liquidBody.innerHTML = hasInput
      ? '퇴직소득세 ' + won(r.liquid.incomeTax) + ' + 지방소득세 ' + won(r.liquid.localTax)
      : '퇴직소득세와 지방소득세를 전액 냅니다.';
    el.irpBig.textContent = hasInput ? won(p.net) : '0원';
    el.irpBody.innerHTML = hasInput
      ? '세금 ' + won(p.totalTax) + ' · 평균 ' + pct(p.avgRelief) + ' 감면'
      : '연금 받는 연차에 따라 퇴직소득세를 덜 냅니다.';

    if (!hasInput) {
      el.diffStrip.textContent = '두 금액의 차이를 계산해 보여 줍니다.';
    } else if (r.saving > 0) {
      el.diffStrip.innerHTML = 'IRP 연금으로 받으면 <b>' + won(r.saving) + '</b> 더 받습니다. '
        + '세금은 ' + won(r.liquid.totalTax) + ' → ' + won(p.totalTax) + '으로 줄어듭니다.'
        + (p.excessYears > 0 ? ' (한도 초과분은 감면 없이 100% 납부)' : '');
    } else {
      el.diffStrip.innerHTML = '이 조건에서는 두 방법의 세금이 같습니다. 퇴직소득세가 0원이면 IRP 감면으로 줄어들 세금도 없습니다.';
    }

    renderYears(r);
    el.compareHint.textContent = hasInput ? p.years + '년 분할 기준' : '세금 빼고 통장에 들어오는 돈';
  }

  function renderYears(r) {
    var p = r.pension;
    if (!r.hasInput) {
      el.yearBody.innerHTML = '<tr><td colspan="5">입력하면 연차별로 나눠 보여 줍니다.</td></tr>';
      el.yearHint.textContent = '운용수익 0% 가정';
      el.limitNote.textContent = '연금수령한도 = 연금계좌 평가액 ÷ (11 − 연금수령연차) × 1.2. 11년차부터는 한도가 없습니다.';
      return;
    }
    var rows = p.rows.map(function (row) {
      var out = row.outside > 0
        ? '<span class="tag-out">외 ' + Number(row.outside).toLocaleString('en-US') + '</span>'
        : '';
      return '<tr' + (row.outside > 0 ? ' class="is-out"' : '') + '>'
        + '<td>' + row.year + '년차</td>'
        + '<td>' + Math.round(row.relief * 100) + '%</td>'
        + '<td>' + row.limit.toLocaleString('en-US') + '원</td>'
        + '<td>' + row.withdraw.toLocaleString('en-US') + '원' + out + '</td>'
        + '<td>' + row.incomeTax.toLocaleString('en-US') + '원</td>'
        + '</tr>';
    });
    el.yearBody.innerHTML = rows.join('');
    el.yearHint.textContent = p.years + '년 분할 · 운용수익 0%';
    var note = '첫해 연금수령한도는 <b>' + won(p.firstLimit) + '</b>입니다. ';
    if (p.excessYears > 0) {
      note += '이 계획은 한도를 넘는 해가 ' + p.excessYears + '년이라, 넘긴 금액 ' + won(p.outsideTotal)
        + '에는 감면이 없습니다. ' + r.minYears + '년 이상으로 나누면 전액 한도 안에 들어갑니다.';
    } else {
      note += '모든 해가 한도 안이라 ' + p.years + '년 내내 감면을 받습니다.';
    }
    el.limitNote.innerHTML = note;
  }

  function bindMoney(input) {
    input.addEventListener('input', function () {
      var raw = input.value.replace(/[^0-9]/g, '').slice(0, 13);
      var caret = input.selectionStart || 0;
      var digitsBefore = input.value.slice(0, caret).replace(/[^0-9]/g, '').length;
      if (!raw) {
        input.value = '';
      } else {
        var trimmed = raw.replace(/^0+(?=\d)/, '');
        var formatted = Number(trimmed).toLocaleString('en-US');
        input.value = formatted;
        var pos = 0, seen = 0;
        while (pos < formatted.length && seen < digitsBefore) {
          if (/[0-9]/.test(formatted.charAt(pos))) seen++;
          pos++;
        }
        try { input.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
      }
      readInputs();
      save();
      render();
    });
    input.addEventListener('blur', function () {
      if (input.value) input.value = Number(digits(input.value)).toLocaleString('en-US');
    });
  }

  function bindYears(input) {
    input.addEventListener('input', function () {
      var v = input.value.replace(/[^0-9.]/g, '');
      var parts = v.split('.');
      if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
      if (v.length > 5) v = v.slice(0, 5);
      if (v !== input.value) input.value = v;
      readInputs();
      save();
      render();
    });
    input.addEventListener('blur', function () {
      if (!input.value) return;
      var n = Number(input.value);
      if (isFinite(n) && n > 60) input.value = '60';
      readInputs();
      save();
      render();
    });
  }

  function bind() {
    bindMoney(el.pay);
    bindYears(el.years);
    bindMoney(el.pensionYears);
    el.pensionYears.addEventListener('blur', function () {
      var n = Number(digits(el.pensionYears.value));
      if (!n || n < 1) el.pensionYears.value = '10';
      else if (n > 40) el.pensionYears.value = '40';
      readInputs();
      save();
      render();
    });
    el.startYear.addEventListener('change', function () { readInputs(); save(); render(); });

    $('fillExample').addEventListener('click', function () {
      var keys = Object.keys(CFG.examples || {});
      var ex = (CFG.examples || {})[keys[exampleCursor % (keys.length || 1)]] || {};
      exampleCursor = (exampleCursor + 1) % (keys.length || 1);
      Object.keys(ex).forEach(function (k) {
        if (k in state) state[k] = String(ex[k]);
      });
      fillInputs();
      save();
      render();
    });
    $('resetAll').addEventListener('click', function () {
      state.pay = '';
      state.years = '';
      state.pensionYears = '10';
      state.startYear = '1';
      fillInputs();
      save();
      render();
      el.pay.focus();
    });
  }

  function initServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* 미지원 */ });
    });
  }

  function boot() {
    cache();
    load();
    fillInputs();
    bind();
    render();
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    initServiceWorker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
