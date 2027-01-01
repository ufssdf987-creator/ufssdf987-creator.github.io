/*!
 * app.js — 상태·화면 조립·서비스 워커 (일용근로자 일당 실수령)
 */
(function () {
  'use strict';

  var M = window.DAILYPAY;
  var CFG = window.DAILYPAY_CONFIG || { version: '1.0.0', examples: {} };
  var KEY = 'daily-worker-pay.inputs.v2';   // v2(2027-01-01): 기본 기준 연도를 2027년으로 바꾸며 2026년 기본값으로 저장된 입력을 새 기본값으로 다시 시작합니다
  var el = {};
  var state = {
    wage: '',
    days: '',
    term: 'short',
    payMode: 'daily',
    fund: '2026',
    year: '2027'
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
    ['wage', 'days', 'term', 'payMode', 'fund',
      'resultBadge', 'netAmount', 'netSub', 'statDaily', 'statDeduction', 'statRate', 'statFund',
      'rowWage', 'rowDays', 'rowGross', 'rowDeduction', 'rowBase', 'rowGrossTax', 'rowCredit',
      'rowIncomeTax', 'incomeTaxSmall', 'rowLocalTax', 'rowEmployment', 'rowPension', 'rowHealth',
      'rowTotal', 'rowNet', 'resultNote', 'smallNote', 'fundNote', 'appVersion',
      'yearNote', 'rowPensionRate', 'rowHealthRate', 'minWageHint',
      'eyebrow', 'insHint', 'rateColHead', 'tbPension', 'tbLtc'].forEach(function (id) { el[id] = $(id); });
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
      if (['short', 'long'].indexOf(state.term) < 0) state.term = 'short';
      if (['daily', 'lump'].indexOf(state.payMode) < 0) state.payMode = 'daily';
      if (['2026', 'before'].indexOf(state.fund) < 0) state.fund = '2026';
      if (['2026', '2027'].indexOf(state.year) < 0) state.year = '2027';
    } catch (e) { /* 저장소 접근 불가 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  function fillInputs() {
    el.wage.value = state.wage ? Number(state.wage).toLocaleString('en-US') : '';
    el.days.value = state.days ? String(state.days) : '';
    el.term.value = state.term || 'short';
    el.payMode.value = state.payMode || 'daily';
    el.fund.value = state.fund || '2026';
  }

  function readInputs() {
    state.wage = digits(el.wage.value);
    state.days = digits(el.days.value);
    state.term = el.term.value;
    state.payMode = el.payMode.value;
    state.fund = el.fund.value;
  }

  function payload() {
    return {
      wage: state.wage,
      days: state.days,
      term: state.term,
      payMode: state.payMode,
      fund: state.fund,
      year: state.year
    };
  }

  function paintYear() {
    var y = state.year === '2027' ? '2027' : '2026';
    Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (b) {
      var on = b.getAttribute('data-year') === y;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var mw = M.RULES.minimumWageByYear[y];
    if (el.yearNote) {
      el.yearNote.innerHTML = y === '2027'
        ? '<strong>2027년 기준</strong>입니다. 국민연금 <strong>5.0%</strong>(총 10%), 건강보험 3.595%(7.19% 동결), 장기요양 <strong>0.4997%</strong>(건보료의 13.90%), 고용보험 <strong>1.0%</strong>(총 2.0%)를 적용합니다. 2027년 최저임금 8시간은 <strong>' + won(mw.daily8) + '</strong>입니다.'
        : '<strong>2026년 기준</strong>입니다. 국민연금 4.75%(총 9.5%)·장기요양 0.4724%(건보료의 13.14%)·고용보험 0.9%. 2027년 1월분부터 국민연금 <strong>5.0%</strong>·장기요양 <strong>0.4997%</strong>(13.90%)·고용보험 <strong>1.0%</strong>·최저임금 8시간 <strong>' + won(mw.daily8) + '</strong>이 적용됩니다.';
    }
    if (el.minWageHint) {
      el.minWageHint.innerHTML = '비과세 소득(식대 등 별도 지급분)이 있으면 빼고 넣으세요. ' + y + '년 최저임금 8시간은 <strong>' + won(mw.daily8) + '</strong>입니다.';
    }
    if (el.rowPensionRate) el.rowPensionRate.textContent = y === '2027' ? '5.0%' : '4.75%';
    if (el.rowHealthRate) el.rowHealthRate.textContent = y === '2027' ? '3.595% · 장기요양 13.90%' : '3.595% · 장기요양 13.14%';
    // 상단 eyebrow · 요율표 머리글·행도 기준 연도에 맞춰 바꾼다
    if (el.eyebrow) el.eyebrow.textContent = y + '년 기준 · 소득세법 제47조·제134조';
    if (el.insHint) el.insHint.textContent = y + '년 요율 · 일용근로자 기준';
    if (el.rateColHead) el.rateColHead.textContent = y + '년 요율';
    if (el.tbPension) {
      el.tbPension.textContent = y === '2027'
        ? '10% 중 5.0% (2026년 9.5% 중 4.75%)'
        : '9.5% 중 4.75% → 2027년 10% 중 5.0%';
    }
    if (el.tbLtc) el.tbLtc.textContent = y === '2027' ? '건보료의 13.90%' : '건보료의 13.14%';
  }

  function render() {
    var r = M.compute(payload());
    var m = r.month;
    var hasInput = r.hasInput;

    if (!hasInput) {
      el.resultBadge.textContent = '입력 전';
      el.resultBadge.className = 'result-badge';
    } else if (r.longTerm && (!r.pensionApplied || !r.healthApplied)) {
      el.resultBadge.textContent = '연금·건보 미달';
      el.resultBadge.className = 'result-badge is-warn';
    } else if (r.taxZero) {
      el.resultBadge.textContent = '소득세 0원';
      el.resultBadge.className = 'result-badge is-ok';
    } else if (r.payment.exempt) {
      el.resultBadge.textContent = '소액부징수 0원';
      el.resultBadge.className = 'result-badge is-ok';
    } else {
      el.resultBadge.textContent = '원천징수';
      el.resultBadge.className = 'result-badge';
    }

    el.netAmount.textContent = hasInput ? won(m.net) : '0원';
    el.netSub.innerHTML = hasInput
      ? '세전 ' + won(m.gross) + ' · 세금 ' + won(m.withholding) + ' · 보험료 ' + won(m.insuranceTotal)
        + ' · ' + r.days + '일 · 일당 ' + won(r.wage)
      : '일당과 일한 날을 넣으면 세금·보험료를 빼고 실수령액을 계산합니다.';

    el.statDaily.textContent = hasInput ? won(r.dailyNet) : '0원';
    el.statDeduction.textContent = hasInput ? won(m.totalDeduction) : '0원';
    el.statRate.textContent = hasInput ? pct(m.deductionRate) : '—';
    el.statFund.textContent = hasInput ? won(r.retirement.total) : '0원';

    var exemptNow = r.payment.exempt;
    el.rowWage.textContent = hasInput ? won(r.wage) : '0원';
    el.rowDays.textContent = hasInput ? r.days + '일' : '—';
    el.rowGross.textContent = hasInput ? won(m.gross) : '0원';
    el.rowDeduction.textContent = hasInput ? '−' + won(r.perDay.deduction * r.days) : '0원';
    el.rowBase.textContent = hasInput ? won(r.perDay.base * r.days) : '0원';
    el.rowGrossTax.textContent = hasInput ? won(r.perDay.grossTax * r.days) : '0원';
    el.rowCredit.textContent = hasInput ? '−' + won(r.perDay.credit * r.days) : '0원';
    el.rowIncomeTax.textContent = hasInput ? won(m.incomeTax) : '0원';
    el.incomeTaxSmall.textContent = hasInput && exemptNow ? '1,000원 미만 → 면제' : '결정세액';
    el.rowLocalTax.textContent = hasInput ? won(m.localTax) : '0원';
    el.rowEmployment.textContent = hasInput ? won(m.employment) : '0원';
    el.rowPension.textContent = hasInput ? won(m.pension) : '0원';
    el.rowHealth.textContent = hasInput ? won(m.health + m.ltc) : '0원';
    el.rowTotal.textContent = hasInput ? '−' + won(m.totalDeduction) : '0원';
    el.rowNet.textContent = hasInput ? won(m.net) : '0원';

    /* 결과 설명 */
    if (!hasInput) {
      el.resultNote.innerHTML = '일용근로소득세는 1년치 소득이 아니라 <b>일한 날마다</b> 계산해 원천징수합니다.';
    } else if (r.taxZero) {
      el.resultNote.innerHTML = '일급이 <b>15만원 이하</b>라 과세표준이 0원입니다. 소득세·지방소득세 없이 고용보험료만 빠집니다.';
    } else if (exemptNow) {
      el.resultNote.innerHTML = '하루 세액이 <b>1,000원 미만</b>이라 소액부징수로 소득세·지방소득세를 0원으로 계산했습니다. '
        + (r.payMode === 'lump'
          ? '여러 날분을 한 번에 받으면 합계로 판단하므로, 일수가 늘면 징수될 수 있습니다.'
          : '매일 1일분씩 받으면 계속 0원입니다. 여러 날분을 한 번에 받으면 합계로 판단합니다.');
    } else {
      el.resultNote.innerHTML = '일당에서 15만원을 빼고 <b>6%</b>를 매긴 뒤 그 <b>55%</b>를 세액공제해 '
        + '세금은 초과분의 <b>2.7%</b>입니다. 여기에 지방소득세 10%가 붙습니다.';
    }
    if (hasInput && r.notes.length) {
      el.resultNote.innerHTML += ' ' + r.notes.join(' ');
    }

    /* 소액부징수 안내 */
    var dayTax = M.dailyTax(r.wage);
    if (!hasInput) {
      el.smallNote.innerHTML = '일급과 지급 방식을 넣으면 <b>내 조건</b>이 어느 쪽인지 여기에 표시합니다.';
    } else if (exemptNow) {
      el.smallNote.innerHTML = '지금 조건은 <b>' + won(r.wage) + ' · '
        + (r.payMode === 'lump' ? '여러 날 합산 지급' : '매일 1일분 지급') + '</b>입니다. '
        + '하루 세액이 ' + won(dayTax.incomeTax) + '으로 1,000원 미만'
        + (r.payMode === 'lump'
          ? '이지만 ' + r.days + '일분 합계 ' + won(dayTax.incomeTax * r.days) + '은 1,000원을 넘어 징수되지 않았습니다.'
          : '이라 매일 0원입니다.');
    } else {
      el.smallNote.innerHTML = '지금 조건은 <b>' + won(r.wage) + ' · '
        + (r.payMode === 'lump' ? '여러 날 합산 지급' : '매일 1일분 지급') + '</b>입니다. '
        + '하루 세액 ' + won(dayTax.incomeTax) + '으로 1,000원을 넘어 징수됩니다.';
    }

    /* 퇴직공제 안내 */
    if (!hasInput) {
      el.fundNote.innerHTML = '일한 날을 넣으면 <b>252일까지 몇 달</b> 걸리는지 여기에 표시합니다.';
    } else {
      var months = r.retirement.monthsToRequirement;
      el.fundNote.innerHTML = '지금 조건은 하루 <b>' + won(r.retirement.rate) + '</b> × ' + r.days + '일 = '
        + '<b>' + won(r.retirement.total) + '</b> 적립입니다. 이 속도라면 252일까지 <b>' + months + '개월</b> 걸립니다. '
        + '사업주가 함께 내는 돈은 고용보험 ' + won(r.employer.employment) + ' · 고용안정 ' + won(r.employer.stability)
        + ' · 퇴직공제 ' + won(r.employer.fund) + '입니다.';
    }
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

  function bindDays(input) {
    input.addEventListener('input', function () {
      var v = input.value.replace(/[^0-9]/g, '').slice(0, 2);
      var trimmed = v.replace(/^0+(?=\d)/, '');
      if (trimmed !== v) v = trimmed;
      if (v !== input.value) input.value = v;
      readInputs();
      save();
      render();
    });
    input.addEventListener('blur', function () {
      var n = Number(input.value);
      if (!n) { input.value = ''; return; }
      if (n > 31) input.value = '31';
      readInputs();
      save();
      render();
    });
  }

  function bind() {
    bindMoney(el.wage);
    bindDays(el.days);
    el.term.addEventListener('change', function () { readInputs(); save(); render(); });
    el.payMode.addEventListener('change', function () { readInputs(); save(); render(); });
    el.fund.addEventListener('change', function () { readInputs(); save(); render(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (b) {
      b.addEventListener('click', function () {
        state.year = b.getAttribute('data-year') === '2027' ? '2027' : '2026';
        paintYear();
        save();
        render();
      });
    });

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
      state.wage = '';
      state.days = '';
      state.term = 'short';
      state.payMode = 'daily';
      state.fund = '2026';
      state.year = '2027';
      paintYear();
      fillInputs();
      save();
      render();
      el.wage.focus();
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
    paintYear();
    bind();
    render();
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    initServiceWorker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
