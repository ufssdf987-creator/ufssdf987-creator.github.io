/*!
 * app.js — 상태·화면 조립·서비스 워커
 */
(function () {
  'use strict';

  var M = window.MidyearTax;
  var CFG = window.MIDYEAR_CONFIG || { version: '1.0.0', examples: {} };
  var KEY = 'myt.inputs.v1';
  var el = {};
  var state = {
    scenario: 'join',
    startMonth: '7',
    endMonth: '12',
    monthlyPay: '',
    dependents: '0',
    paidTax: '',
    prevGross: '',
    prevMonths: '0',
    prevPaid: '',
    cardCredit: '',
    cardDebit: '',
    medical: '',
    insurance: '',
    pensionAccount: '',
    donation: '',
    nationalPension: ''
  };
  var NUMBER_FIELDS = ['monthlyPay', 'paidTax', 'prevGross', 'prevPaid', 'cardCredit', 'cardDebit',
    'medical', 'insurance', 'pensionAccount', 'donation', 'nationalPension'];
  var SCENARIO_LABEL = { join: '중도입사', leave: '중도퇴사', move: '이직' };

  function $(id) { return document.getElementById(id); }

  function won(v) {
    var num = Math.round(v || 0);
    var sign = num < 0 ? '-' : '';
    return sign + Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function pct(v) {
    var num = Math.round((v || 0) * 1000) / 10;
    return num.toString().replace(/\.0$/, '') + '%';
  }

  function digits(v) { return String(v || '').replace(/[^0-9]/g, ''); }

  function cache() {
    var ids = ['startMonth', 'endMonth', 'monthlyPay', 'dependents', 'paidTax', 'prevGross', 'prevMonths',
      'prevPaid', 'cardCredit', 'cardDebit', 'medical', 'insurance', 'pensionAccount', 'donation',
      'nationalPension', 'prevBlock', 'monthsNote', 'resultTitle', 'refundAmount', 'refundSub', 'scenarioBadge',
      'grossTotal', 'monthsNow', 'decisionTax', 'effectiveRate', 'rowLabor', 'rowPersonal',
      'rowNational', 'rowCard', 'rowBase', 'rowGrossTax', 'rowEarned', 'rowCredit', 'rowDecision',
      'creditKind', 'cmpA', 'cmpB', 'cmpAKicker', 'cmpABig', 'cmpABody', 'cmpBKicker', 'cmpBBig',
      'cmpBBody', 'diffStrip', 'compareHint', 'scopeBody', 'spendLabel', 'appVersion', 'joinEndNote'];
    ids.forEach(function (id) { el[id] = $(id); });
  }

  function fillMonthSelects() {
    [['startMonth', 1], ['endMonth', 12], ['prevMonths', 1]].forEach(function (pair) {
      var sel = el[pair[0]];
      if (!sel) return;
      if (pair[0] === 'prevMonths') {
        sel.innerHTML = '<option value="0">없음</option>' + monthsOptions();
      } else {
        sel.innerHTML = monthsOptions();
      }
    });
  }

  function monthsOptions() {
    var out = '';
    for (var i = 1; i <= 12; i++) out += '<option value="' + i + '">' + i + '월</option>';
    return out;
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
      if (!SCENARIO_LABEL[state.scenario]) state.scenario = 'join';
    } catch (e) { /* 저장소 접근 불가 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  function fillInputs() {
    NUMBER_FIELDS.forEach(function (k) {
      el[k].value = state[k] ? Number(state[k]).toLocaleString('en-US') : '';
    });
    el.dependents.value = String(state.dependents || '0');
    el.startMonth.value = String(state.startMonth || '1');
    el.endMonth.value = String(state.endMonth || '12');
    el.prevMonths.value = String(state.prevMonths || '0');
    setScenario(state.scenario, true);
  }

  function setScenario(scenario, silent) {
    state.scenario = SCENARIO_LABEL[scenario] ? scenario : 'join';
    var chips = document.querySelectorAll('.chip[data-scenario]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-scenario') === state.scenario ? 'true' : 'false');
    }
    el.prevBlock.hidden = state.scenario !== 'move';
    var join = state.scenario === 'join';
    if (el.endMonth) el.endMonth.hidden = join;
    var endLbl = document.querySelector('label[for="endMonth"]');
    if (endLbl) endLbl.hidden = join;
    if (el.joinEndNote) el.joinEndNote.hidden = !join;
    el.spendLabel.textContent = state.scenario === 'leave'
      ? '2. 근무기간에 쓴 돈 (1월~퇴사월)'
      : state.scenario === 'move'
        ? '3. 두 직장 근무기간에 쓴 돈 (전 직장 + 현 직장)'
        : '2. 근무기간에 쓴 돈 (입사월~12월)';
    if (!silent) { save(); render(); }
  }

  function readInputs() {
    NUMBER_FIELDS.forEach(function (k) { state[k] = digits(el[k].value); });
    state.dependents = el.dependents.value;
    state.startMonth = el.startMonth.value;
    state.endMonth = el.endMonth.value;
    state.prevMonths = el.prevMonths.value;
  }

  function payload() {
    var paid = state.paidTax ? Number(state.paidTax) : '';
    var prevPaid = state.prevPaid ? Number(state.prevPaid) : '';
    if (state.scenario === 'move') {
      var sum = (state.paidTax ? Number(state.paidTax) : 0) + (state.prevPaid ? Number(state.prevPaid) : 0);
      paid = (state.paidTax || state.prevPaid) ? sum : '';
    }
    return {
      scenario: state.scenario,
      startMonth: Number(state.startMonth || 1),
      endMonth: state.scenario === 'join' ? 12 : Number(state.endMonth || 12),
      monthlyPay: state.monthlyPay,
      dependents: Number(state.dependents || 0),
      paidTax: paid,
      prevGross: state.prevGross,
      prevMonths: Number(state.prevMonths || 0),
      prevPaid: prevPaid,
      cardCredit: state.cardCredit,
      cardDebit: state.cardDebit,
      medical: state.medical,
      insurance: state.insurance,
      pensionAccount: state.pensionAccount,
      donation: state.donation,
      nationalPension: state.nationalPension
    };
  }

  function render() {
    var input = payload();
    var r = M.compute(input);
    el.monthsNote.textContent = '근무 ' + r.months + '개월' + (r.prevGross > 0 ? ' + 전 직장 ' + r.prevMonths + '개월' : '');
    el.monthsNow.textContent = (r.months + (r.prevGross > 0 ? r.prevMonths : 0)) + '개월';
    el.scenarioBadge.textContent = SCENARIO_LABEL[r.scenario];
    el.resultTitle.textContent = r.scenario === 'leave' ? '5월 신고로 돌려받는 돈'
      : r.scenario === 'move' ? '합산 정산 후 환급액' : '예상 환급액';

    if (!r.gross) {
      el.refundAmount.textContent = '0원';
      el.refundSub.textContent = '근무 기간과 월 급여를 넣으면 바로 계산합니다.';
      ['grossTotal', 'decisionTax', 'rowLabor', 'rowPersonal', 'rowNational', 'rowCard', 'rowBase',
        'rowGrossTax', 'rowEarned', 'rowCredit', 'rowDecision'].forEach(function (id) { el[id].textContent = '0원'; });
      el.effectiveRate.textContent = '0%';
      el.cmpABig.textContent = '0원';
      el.cmpBBig.textContent = '0원';
      el.diffStrip.textContent = '근무 기간과 월 급여를 넣으면 두 경우의 차액이 나옵니다.';
      renderScope();
      return;
    }

    var refund = r.refund;
    el.resultTitle.textContent = refund < 0 ? '예상 추가 납부'
      : r.scenario === 'leave' ? '5월 신고로 돌려받는 돈'
        : r.scenario === 'move' ? '합산 정산 후 환급액' : '예상 환급액';
    el.refundAmount.textContent = won(Math.abs(refund));
    el.refundSub.innerHTML = refund >= 0
      ? '기납부 ' + won(r.paid) + ' − 결정세액 ' + won(r.decision) + ' = <b>돌려받는 돈</b>. 기납부세액을 넣지 않으면 ‘공제신고서 없이 정산된 경우’를 가정합니다.'
      : '기납부 ' + won(r.paid) + ' − 결정세액 ' + won(r.decision) + ' = <b>더 내는 돈</b>. 연말정산에서 추가 납부가 나올 수 있습니다.';
    if (refund < 0) el.refundAmount.textContent = won(-refund);

    el.grossTotal.textContent = won(r.gross);
    el.decisionTax.textContent = won(r.decision);
    el.effectiveRate.textContent = pct(r.effectiveRate);

    el.rowLabor.textContent = won(r.laborDeduction);
    el.rowPersonal.textContent = won(r.personalDeduction);
    el.rowNational.textContent = won(r.nationalPension);
    el.rowCard.textContent = won(r.card.deduction);
    el.rowBase.textContent = won(r.taxBase);
    el.rowGrossTax.textContent = won(r.grossTax);
    el.rowEarned.textContent = won(r.earnedCredit);
    el.rowCredit.textContent = won(r.creditUsed);
    el.creditKind.textContent = r.creditKind === 'special' ? '특별' : '표준';

    renderCompare(r);
    renderScope();
  }

  function renderCompare(r) {
    el.cmpA.classList.remove('is-best');
    el.cmpB.classList.remove('is-best');
    if (r.scenario === 'leave') {
      el.compareHint.textContent = '퇴사 정산 vs 5월 신고';
      el.cmpAKicker.textContent = '퇴사 때 회사 정산 세액';
      el.cmpABig.textContent = won(r.minimalDecision);
      el.cmpABody.textContent = '공제신고서를 내지 않으면 본인 기본공제와 표준세액공제만 반영됩니다.';
      el.cmpBKicker.textContent = '5월 신고 결정세액';
      el.cmpBBig.textContent = won(r.decision);
      el.cmpBBody.textContent = '근무기간 지출과 연간 전액 항목을 모두 넣은 결정세액입니다.';
      if (r.fullRefundIfMinimal > 0) {
        el.cmpB.classList.add('is-best');
        el.diffStrip.innerHTML = '5월 1~31일 홈택스에서 신고하면 <b>' + won(r.fullRefundIfMinimal) + '</b>을 돌려받을 수 있습니다. 5월을 놓쳤다면 납부기한이 지난 뒤 5년 안에 경정청구하세요.';
      } else {
        el.diffStrip.innerHTML = '지금 넣은 공제로는 퇴사 정산보다 세금이 줄지 않습니다. 근무기간에 낸 의료비·보험료나 연금저축 납입액이 있는지 확인해 보세요.';
      }
      return;
    }

    if (r.scenario === 'move') {
      el.compareHint.textContent = '합산 vs 미합산';
      el.cmpAKicker.textContent = '각자 정산 세액(미합산)';
      el.cmpABig.textContent = won(r.separateDecision);
      el.cmpABody.textContent = '두 회사가 각자 본인 기본공제 150만원을 적용한 세액입니다.';
      el.cmpBKicker.textContent = '합산 정산 세액';
      el.cmpBBig.textContent = won(r.decision);
      el.cmpBBody.textContent = '전 직장 소득을 더해 계산한 세액입니다.';
      if (r.combinedDiff > 0) {
        el.cmpA.classList.add('is-best');
        el.diffStrip.innerHTML = '합산하면 <b>' + won(r.combinedDiff) + '</b>을 더 냅니다. 그래도 전 직장 원천징수영수증을 새 회사에 내야 합니다 — 합산하지 않으면 5월에 직접 합산 신고해야 하고 무신고가산세가 붙을 수 있습니다.';
      } else {
        el.diffStrip.innerHTML = '합산 정산이 각자 정산보다 세금이 적습니다. 전 직장 원천징수영수증을 새 회사에 제출하세요.';
      }
      return;
    }

    el.compareHint.textContent = '낸 세금 vs 결정세액';
    el.cmpAKicker.textContent = '이미 뗀 소득세';
    el.cmpABig.textContent = won(r.paid);
    el.cmpABody.textContent = '급여명세서의 소득세 합계입니다(비우면 최소 공제 기준으로 추정).';
    el.cmpBKicker.textContent = '결정세액';
    el.cmpBBig.textContent = won(r.decision);
    el.cmpBBody.textContent = '근무기간 지출 공제를 반영한 최종 세액입니다.';
    if (r.refund > 0) {
      el.cmpB.classList.add('is-best');
      el.diffStrip.innerHTML = '2월 연말정산에서 <b>' + won(r.refund) + '</b>을 돌려받게 됩니다. 간소화 자료에서 근무한 달만 골라 제출하세요.';
    } else if (r.refund < 0) {
      el.diffStrip.innerHTML = '결정세액이 더 커서 <b>' + won(-r.refund) + '</b>을 더 낼 수 있습니다. 10만원을 넘으면 2~4월 급여에서 나눠 뗍니다.';
    } else {
      el.diffStrip.innerHTML = '낸 세금과 결정세액이 같습니다. 공제를 더 넣을 항목이 없는지 간소화 자료를 확인해 보세요.';
    }
  }

  function renderScope() {
    var mine = {
      card: !!(Number(state.cardCredit) || Number(state.cardDebit)),
      medical: !!Number(state.medical),
      insurance: !!Number(state.insurance),
      pension: !!Number(state.pensionAccount),
      donation: !!Number(state.donation),
      national: !!Number(state.nationalPension)
    };
    var rows = M.ITEMS.map(function (item) {
      var isMine = !!mine[item.key];
      return '<tr' + (isMine ? ' class="is-mine"' : '') + '>'
        + '<td>' + item.name + '<span class="basis">' + item.basis + '</span></td>'
        + '<td><span class="badge ' + (item.gubun === 'period' ? 'badge-period' : 'badge-full') + '">'
        + (item.gubun === 'period' ? '근무기간만' : '1년 전액') + '</span></td>'
        + '</tr>';
    });
    el.scopeBody.innerHTML = rows.join('');
  }

  function bindNumber(input) {
    input.addEventListener('input', function () {
      var raw = input.value.replace(/[^0-9]/g, '').slice(0, 12);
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
      if (input.value) input.value = Number(input.value.replace(/[^0-9]/g, '')).toLocaleString('en-US');
    });
  }

  function bind() {
    NUMBER_FIELDS.forEach(function (k) { bindNumber(el[k]); });
    ['dependents', 'startMonth', 'endMonth', 'prevMonths'].forEach(function (k) {
      el[k].addEventListener('change', function () { readInputs(); save(); render(); });
    });
    var chips = document.querySelectorAll('.chip[data-scenario]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        setScenario(this.getAttribute('data-scenario'));
      });
    }
    $('fillExample').addEventListener('click', function () {
      var ex = (CFG.examples || {})[state.scenario] || {};
      Object.keys(ex).forEach(function (k) {
        if (k in state) state[k] = String(ex[k]);
      });
      state.scenario = ex.scenario || state.scenario;
      fillInputs();
      save();
      render();
    });
    $('resetAll').addEventListener('click', function () {
      Object.keys(state).forEach(function (k) {
        if (k === 'scenario') state[k] = 'join';
        else if (k === 'dependents' || k === 'prevMonths') state[k] = '0';
        else if (k === 'startMonth') state[k] = '1';
        else if (k === 'endMonth') state[k] = '12';
        else state[k] = '';
      });
      fillInputs();
      save();
      render();
      el.monthlyPay.focus();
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
    fillMonthSelects();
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
