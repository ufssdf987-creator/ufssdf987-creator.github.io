/*!
 * app.js — 상태·화면 조립·서비스 워커 (중소기업 취업자 소득세 감면 · 2027년 권역별 개정)
 */
(function () {
  'use strict';

  var M = window.SME;
  var CFG = window.SME_CONFIG || { version: '1.0.0', examples: {} };
  var KEY = 'sme-tax-cut.inputs.v1';
  var el = {};
  var state = {
    regime: '2027',
    zone: '1',
    type: 'youth',
    startYear: '',
    startMonth: '1',
    gross: '',
    months: '12',
    share: '100',
    mode: 'gross',
    deductions: '',
    tax: '',
    paidTax: '',
    pastYears: '0',
    pastGross: {}
  };
  var exampleKeys = [];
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

  function currentYear() { return state.regime === '2026' ? M.RULES.compareYear : M.RULES.year; }

  function cache() {
    ['regimeWrap', 'zoneWrap', 'zoneChips', 'regionPick', 'zoneNote', 'regimeNote',
      'startYear', 'startMonth', 'gross', 'months', 'share', 'deductions', 'tax', 'paidTax',
      'pastYears', 'pastGrossList', 'detailBox', 'pastBox', 'typeNote', 'periodNote', 'deadlineNote',
      'taxWrap', 'deductionWrap', 'resultBadge', 'creditAmount', 'creditSub', 'statRate', 'statLimit',
      'statYear', 'statMonthly', 'rowGross', 'rowEarnedDeduction', 'rowEarnedIncome', 'rowDeductions',
      'rowTaxBase', 'rowTax', 'rowShare', 'rowCreditRaw', 'rowRawLabel', 'rowLimit', 'rowLimitLabel',
      'rowCredit', 'rowLocal', 'rowTotal', 'rowWageCredit', 'rowTaxAfter', 'rowEarnedDedWrap',
      'rowEarnedIncomeWrap', 'rowDeductionsWrap', 'rowTaxBaseWrap', 'resultNote', 'resultTitle',
      'refundCard', 'refundAmount', 'refundSub', 'refundNote',
      'pastCard', 'pastBody', 'pastTotal', 'pastSub', 'pastNote', 'appVersion'].forEach(function (id) {
        el[id] = $(id);
      });
  }

  /* ── 저장·복원 ─────────────────────────────────────────────── */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      Object.keys(state).forEach(function (k) {
        if (k === 'pastGross') return;
        if (saved[k] != null) state[k] = String(saved[k]);
      });
      if (saved.pastGross && typeof saved.pastGross === 'object') {
        Object.keys(saved.pastGross).forEach(function (y) {
          state.pastGross[y] = digits(saved.pastGross[y]);
        });
      }
      if (!M.RULES.types[state.type]) state.type = 'youth';
      if (['gross', 'tax'].indexOf(state.mode) < 0) state.mode = 'gross';
      if (['2027', '2026'].indexOf(state.regime) < 0) state.regime = '2027';
      if (!/^[1-4]$/.test(state.zone)) state.zone = '1';
    } catch (e) { /* 저장소 접근 불가 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  /* ── 입력 반영 ─────────────────────────────────────────────── */
  function moneyValue(v) { return v ? Number(v).toLocaleString('en-US') : ''; }

  function fillInputs() {
    el.startYear.value = state.startYear || '';
    el.startMonth.value = state.startMonth || '1';
    el.gross.value = moneyValue(state.gross);
    el.months.value = state.months || '12';
    el.share.value = state.share || '100';
    el.deductions.value = moneyValue(state.deductions);
    el.tax.value = moneyValue(state.tax);
    el.paidTax.value = moneyValue(state.paidTax);
    el.pastYears.value = state.pastYears || '0';
    if (el.regionPick) el.regionPick.value = '';
    syncRegimeChips();
    syncRegimePanels();
    syncTypeChips();
    syncZoneChips();
    syncModeChips();
    syncModePanels();
    updatePastOptions();
    renderPastInputs();
  }

  function readInputs() {
    state.startYear = digits(el.startYear.value).slice(0, 4);
    state.startMonth = el.startMonth.value;
    state.gross = digits(el.gross.value);
    state.months = digits(el.months.value);
    state.share = digits(el.share.value);
    state.deductions = digits(el.deductions.value);
    state.tax = digits(el.tax.value);
    state.paidTax = digits(el.paidTax.value);
    state.pastYears = el.pastYears.value;
  }

  function readPastInputs() {
    var inputs = el.pastGrossList.querySelectorAll('input[data-year]');
    for (var i = 0; i < inputs.length; i++) {
      state.pastGross[inputs[i].getAttribute('data-year')] = digits(inputs[i].value);
    }
  }

  function payload() {
    return {
      regime: state.regime,
      zone: state.zone,
      type: state.type,
      startYear: state.startYear,
      startMonth: state.startMonth,
      gross: state.gross,
      months: state.months,
      share: state.share,
      mode: state.mode,
      deductions: state.deductions,
      tax: state.tax,
      paidTax: state.paidTax,
      pastYears: state.pastYears,
      pastGross: state.pastGross
    };
  }

  /* ── 적용 기준 칩 ──────────────────────────────────────────── */
  function syncRegimeChips() {
    var chips = document.querySelectorAll('.chip[data-regime]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-regime') === state.regime ? 'true' : 'false');
    }
  }

  function syncRegimePanels() {
    var old = state.regime === '2026';
    el.zoneWrap.hidden = old;
    if (el.regimeNote) {
      el.regimeNote.innerHTML = old
        ? '종전 <b>2026년 귀속</b> 기준입니다. 권역과 관계없이 청년 90%·5년, 청년 외 70%·3년이고 취업 기한은 2026년 12월 31일까지입니다.'
        : '기본값은 <b>2027년 개정(법률 제22152호, 2027. 1. 1. 시행)</b> 기준입니다. 2027년 1월 1일 이후 취업·소득분은 근무 사업장 소재지 권역에 따라 감면기간·감면율이 달라집니다.';
    }
  }

  /* ── 유형·권역 칩 ──────────────────────────────────────────── */
  function syncTypeChips() {
    var chips = document.querySelectorAll('.chip[data-type]');
    var newRule = state.regime !== '2026';
    for (var i = 0; i < chips.length; i++) {
      var t = chips[i].getAttribute('data-type');
      chips[i].setAttribute('aria-pressed', t === state.type ? 'true' : 'false');
      var small = chips[i].querySelector('small');
      if (small) {
        if (t === 'youth') small.textContent = newRule ? '90% · 5~10년' : '90% · 5년';
        else small.textContent = newRule ? '70~90% · 3년' : '70% · 3년';
      }
    }
    var tr = M.typeRules(state.type, state.regime, state.zone);
    var base = M.RULES.types[state.type] || M.RULES.types.youth;
    var where = newRule ? (M.zoneOf(state.zone).label + ' ' + M.zoneOf(state.zone).short) : '종전 2026년 귀속';
    el.typeNote.innerHTML = '<b>' + tr.label + '</b> — ' + base.note + ' · ' + where + ' 기준 감면율 '
      + Math.round(tr.rate * 100) + '%, 취업일부터 ' + tr.years + '년';
  }

  function syncZoneChips() {
    var chips = document.querySelectorAll('.chip[data-zone]');
    var youth = state.type === 'youth';
    for (var i = 0; i < chips.length; i++) {
      var z = M.zoneOf(chips[i].getAttribute('data-zone'));
      chips[i].setAttribute('aria-pressed', z.id === state.zone ? 'true' : 'false');
      var small = chips[i].querySelector('small');
      if (small) {
        small.textContent = youth ? (z.youthYears + '년 · 90%') : ('3년 · ' + Math.round(z.otherRate * 100) + '%');
      }
    }
    if (el.zoneNote) {
      var cur = M.zoneOf(state.zone);
      var tr = M.typeRules(state.type, '2027', cur.id);
      el.zoneNote.innerHTML = '선택한 권역: <b>' + cur.label + ' (' + cur.short + ')</b> — ' + cur.hint
        + ' · 이 유형은 감면율 <b>' + Math.round(tr.rate * 100) + '%</b>, 취업일부터 <b>' + tr.years + '년</b>. '
        + '거주지나 회사 본사가 아니라 <b>실제 근무하는 사업장 소재지</b> 기준입니다. 권역표는 행정안전부 고시 제2026-66호 별표(229개 시·군·구) 참고값이며, 세법상 권역 지정 시행령은 2027년 2월 정기 개정 예정이라 확정 전까지는 회사·세무서 확인이 필요합니다.';
    }
  }

  function syncModeChips() {
    var chips = document.querySelectorAll('.chip[data-mode]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-mode') === state.mode ? 'true' : 'false');
    }
  }

  function syncModePanels() {
    var taxMode = state.mode === 'tax';
    el.taxWrap.hidden = !taxMode;
    el.deductionWrap.hidden = taxMode;
  }

  /* ── 과거 연도 입력칸 ──────────────────────────────────────── */
  function updatePastOptions() {
    var y = currentYear();
    var sel = el.pastYears;
    if (!sel) return;
    for (var i = 0; i < sel.options.length; i++) {
      var v = Number(sel.options[i].value);
      if (!v) { sel.options[i].textContent = '0년 — 올해만 계산'; continue; }
      var top = y - 1;
      var oldest = y - v;
      sel.options[i].textContent = v + '년 (' + (v === 1 ? top + '년 귀속' : oldest + '년까지') + (v === 5 ? ' · 최대' : '') + ')';
    }
  }

  function renderPastInputs() {
    var n = Number(state.pastYears) || 0;
    el.pastGrossList.innerHTML = '';
    if (!n) return;
    var base = currentYear() - 1;
    for (var i = 0; i < n; i++) {
      var year = base - i;
      var wrap = document.createElement('div');
      wrap.className = 'field';
      var label = document.createElement('label');
      label.setAttribute('for', 'pastGross' + year);
      label.textContent = year + '년 총급여';
      var box = document.createElement('div');
      box.className = 'input-wrap';
      var input = document.createElement('input');
      input.id = 'pastGross' + year;
      input.setAttribute('data-year', String(year));
      input.type = 'text';
      input.setAttribute('inputmode', 'numeric');
      input.setAttribute('autocomplete', 'off');
      input.placeholder = '비우면 올해 총급여';
      input.value = moneyValue(state.pastGross[year] || '');
      var unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = '원';
      box.appendChild(input);
      box.appendChild(unit);
      var sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = '청구 마감 ' + M.claimDeadline(year).text;
      wrap.appendChild(label);
      wrap.appendChild(box);
      wrap.appendChild(sub);
      el.pastGrossList.appendChild(wrap);
      bindMoney(input, true);
    }
  }

  /* ── 결과 ──────────────────────────────────────────────────── */
  function render() {
    var r = M.compute(payload());
    var newRule = r.regime === '2027';

    el.resultTitle.textContent = r.year + '년 귀속 감면 세금 (소득세 + 지방소득세)';

    /* 배지 */
    if (!state.startYear) {
      el.resultBadge.textContent = '입력 전';
      el.resultBadge.className = 'result-badge';
    } else if (r.reason === 'before-start') {
      el.resultBadge.textContent = '취업 예정';
      el.resultBadge.className = 'result-badge';
    } else if (r.reason === 'transition-excluded') {
      el.resultBadge.textContent = '부칙 대상 아님';
      el.resultBadge.className = 'result-badge is-warn';
    } else if (r.reason === 'after-period') {
      el.resultBadge.textContent = '감면 기간 종료';
      el.resultBadge.className = 'result-badge is-warn';
    } else if (r.reason === 'after-deadline') {
      el.resultBadge.textContent = newRule ? '취업 기한 지남' : '2026년 기한 지남';
      el.resultBadge.className = 'result-badge is-warn';
    } else if (r.reason === 'before-type-start') {
      el.resultBadge.textContent = '대상 아님';
      el.resultBadge.className = 'result-badge is-warn';
    } else if (r.gross <= 0) {
      el.resultBadge.textContent = '총급여 입력';
      el.resultBadge.className = 'result-badge';
    } else if (r.limitHit) {
      el.resultBadge.textContent = '한도 도달';
      el.resultBadge.className = 'result-badge is-ok';
    } else {
      el.resultBadge.textContent = '감면 대상';
      el.resultBadge.className = 'result-badge is-ok';
    }

    el.creditAmount.textContent = won(r.total);
    if (r.gross <= 0 || r.reason !== 'ok') {
      el.creditSub.textContent = r.reason === 'ok'
        ? '총급여를 넣으면 감면세액과 지방소득세 감면을 합쳐 계산합니다.'
        : '취업 시기·근무 권역·대상자 유형을 확인해 주세요.';
    } else {
      el.creditSub.innerHTML = '소득세 ' + won(r.credit) + ' + 지방소득세 ' + won(r.localCredit)
        + ' · 산출세액 ' + won(r.computedTax) + '의 ' + Math.round(r.rate * 100) + '%'
        + (newRule ? ' (' + r.zoneLabel + ')' : ' (2026년 종전)');
    }

    /* 통계 4칸 */
    el.statRate.textContent = r.reason === 'ok' ? Math.round(r.rate * 100) + '%' : '—';
    if (r.reason === 'ok' && r.credit > 0) {
      var useRate = Math.round(Math.min(100, r.creditRaw / r.limit * 100));
      el.statLimit.textContent = r.limitHit ? '100% (한도)' : useRate + '%';
    } else {
      el.statLimit.textContent = '—';
    }
    el.statYear.textContent = r.reason === 'ok' && r.yearIndex > 0
      ? r.yearIndex + '년차 / ' + r.years + '년'
      : '—';
    el.statMonthly.textContent = r.credit > 0 ? won(r.monthlyAverage) : '0원';

    /* 내역 */
    var grossMode = r.mode === 'gross';
    el.rowEarnedDedWrap.hidden = !grossMode;
    el.rowEarnedIncomeWrap.hidden = !grossMode;
    el.rowDeductionsWrap.hidden = !grossMode;
    el.rowTaxBaseWrap.hidden = !grossMode;
    el.rowGross.textContent = r.gross > 0 ? won(r.gross) : '0원';
    el.rowEarnedDeduction.textContent = '−' + won(r.earnedDeduction);
    el.rowEarnedIncome.textContent = won(r.earnedIncome);
    el.rowDeductions.textContent = '−' + won(r.deductions);
    el.rowTaxBase.textContent = won(r.taxBase);
    el.rowTax.textContent = won(r.computedTax);
    el.rowShare.textContent = pct(r.share);
    el.rowRawLabel.textContent = '감면율 ' + Math.round(r.rate * 100) + '% 적용'
      + (newRule ? ' · ' + r.zoneLabel : ' · 2026년 종전');
    el.rowCreditRaw.textContent = '−' + won(r.creditRaw);
    el.rowLimitLabel.textContent = r.limitHit ? '넘어서 한도 적용' : '과세기간별 한도';
    el.rowLimit.textContent = won(r.limit);
    el.rowCredit.textContent = '−' + won(r.credit);
    el.rowLocal.textContent = '−' + won(r.localCredit);
    el.rowTotal.textContent = won(r.total);
    el.rowWageCredit.textContent = r.wageCreditBefore > 0
      ? won(r.wageCreditBefore) + ' → ' + won(r.wageCreditAfter)
      : '0원';
    el.rowTaxAfter.textContent = won(r.taxAfter);

    /* 설명 */
    var note = [];
    if (r.gross > 0 && r.reason === 'ok' && r.computedTax > 0) {
      note.push('감면은 산출세액 ' + won(r.computedTax) + '의 <b>' + Math.round(r.rate * 100) + '%</b>인 '
        + won(r.creditRaw) + '에서 시작해 연 한도 ' + won(r.limit) + '을 넘지 않게 자른 값입니다.');
      if (r.wageCreditBefore > 0) {
        note.push('감면을 받으면 근로소득세액공제가 ' + won(r.wageCreditBefore) + '에서 '
          + won(r.wageCreditAfter) + '로 줄어(' + won(r.wageCreditLost) + ' 감소), 실제 소득세 감소는 '
          + '<b>' + won(r.saved) + '</b>입니다(다른 세액공제 제외).');
      }
    } else if (r.gross > 0 && r.computedTax === 0) {
      note.push('산출세액이 0원이라 감면할 세금이 없습니다. 소득공제를 반영하면 결과가 달라집니다.');
    } else if (!state.startYear) {
      note.push('감면은 <b>산출세액</b>에서 빼는 세액감면입니다. 취업 시기만 먼저 넣어도 기간을 확인할 수 있습니다.');
    }
    if (r.notes.length) note.push(r.notes.join(' '));
    el.resultNote.innerHTML = note.length ? note.join(' ') : '감면은 산출세액에서 빼는 세액감면입니다.';

    /* 기간 안내 (입력 카드) */
    if (!r.startYear) {
      el.periodNote.innerHTML = '취업 시기를 넣으면 <b>올해가 몇 년차이고 언제 끝나는지</b> 여기에 표시합니다.';
    } else if (r.reason === 'before-type-start') {
      el.periodNote.innerHTML = r.typeLabel + '은(는) <b>' + M.RULES.types[r.type].startFrom + '년 1월 1일 이후</b> 취업분부터 감면 대상입니다.';
    } else if (r.reason === 'after-deadline') {
      el.periodNote.innerHTML = newRule
        ? '2027년 개정 조문의 취업 기한은 <b>' + M.RULES.joinDeadline.new.year + '년 12월 31일</b>입니다. 그 뒤 취업분은 감면 대상이 아닙니다.'
        : '종전 2026년 귀속은 <b>2026년 12월 31일</b>까지 취업한 사람이 대상입니다. 2027년 이후 취업·소득분은 적용 기준을 「2027년 개정」으로 바꿔 확인하세요.';
    } else if (r.reason === 'before-start') {
      el.periodNote.innerHTML = r.startYear + '년 ' + r.startMonth + '월 취업 예정 → 감면 기간 <b>' + r.startYear + '. ' + r.startMonth
        + '. ~ ' + r.endYear + '. ' + r.endMonth + '.</b>' + (newRule ? ' (' + r.zoneLabel + ' ' + r.years + '년)' : '')
        + '. ' + r.year + '년은 아직 취업 전이라 감면 대상이 아닙니다.';
    } else if (r.reason === 'transition-excluded') {
      el.periodNote.innerHTML = r.startYear + '년 ' + r.startMonth + '월 취업 → 종전 감면기간 <b>' + r.startYear + '. ' + r.startMonth
        + '. ~ ' + r.oldEndYear + '. ' + r.oldEndMonth + '.</b>이 2025년 12월 31일 기준 이미 끝났습니다. 부칙 §12② 대상이 아니어서 '
        + '늘어난 권역별 기간은 적용되지 않고 ' + r.year + '년 소득은 감면 0원입니다.';
    } else if (r.reason === 'after-period') {
      el.periodNote.innerHTML = '감면 기간이 <b>' + r.endYear + '년 ' + r.endMonth + '월</b>에 끝났습니다. '
        + r.year + '년은 감면 대상이 아닙니다'
        + (r.transition === 'existing-new-rule'
          ? ' (종전 기간 ' + r.oldEndYear + '. ' + r.oldEndMonth + '., 부칙 §12②로 적용된 권역 기간 ' + r.endYear + '. ' + r.endMonth + '.)'
          : '') + '.';
    } else {
      var remainTxt = r.remainingMonths > 0
        ? '올해 말 기준 <b>' + r.remainingMonths + '개월</b> 남았습니다'
        : '올해가 마지막 해입니다(감면은 ' + r.endYear + '년 ' + r.endMonth + '월까지)';
      var lead = r.transition === 'existing-new-rule'
        ? '2027년 1월 1일 전 취업자 · 종전 기간(' + r.startYear + '. ' + r.startMonth + '. ~ ' + r.oldEndYear + '. ' + r.oldEndMonth + '.)이 남아 부칙 §12② 적용. '
        : '';
      el.periodNote.innerHTML = lead + r.startYear + '년 ' + r.startMonth + '월 취업 → 감면 기간 <b>'
        + r.startYear + '. ' + r.startMonth + '. ~ ' + r.endYear + '. ' + r.endMonth + '.</b>'
        + (newRule ? ' (' + r.zoneLabel + (r.type === 'youth' ? ' 청년 ' : ' ') + r.years + '년)' : ' (2026년 종전)')
        + ' · ' + r.year + '년 ' + r.yearIndex + '년차, ' + remainTxt + '. ' + r.year + '년 감면 대상은 '
        + (r.eligibleMonths === 12 ? '1~12월' : (r.startYear === r.year ? r.startMonth + '~12월' : (r.eligibleMonths + '개월'))) + '입니다.';
    }

    /* 환급 카드 */
    if (r.refund != null && r.credit > 0) {
      el.refundCard.hidden = false;
      el.refundAmount.textContent = won(r.refund);
      el.refundSub.textContent = ' — 이미 낸 결정세액 ' + won(r.paidTax) + ' 중 소득세 감면 '
        + won(Math.min(r.credit, r.paidTax)) + ' + 지방소득세 ' + won(r.localCredit);
      el.refundNote.innerHTML = '감면 신청을 늦게 해도 취업일부터 적용되므로, 이미 낸 세금은 '
        + (r.year + 1) + '년 1~2월 연말정산이나 경정청구로 돌려받습니다. '
        + '근로소득세액공제가 ' + won(r.wageCreditLost) + ' 줄어드는 만큼 실제 환급은 조금 작아질 수 있고, '
        + '지방소득세 감면분은 지방자치단체에서 따로 처리합니다.';
    } else {
      el.refundCard.hidden = true;
    }

    /* 과거 연도 카드 */
    if (r.pastYears > 0 && state.startYear) {
      el.pastCard.hidden = false;
      el.pastBody.innerHTML = '';
      r.past.forEach(function (p) {
        var tr = document.createElement('tr');
        var stateTxt = p.months === 0 ? '기간 밖' : (p.months === 12 ? '1~12월' : p.months + '개월');
        tr.innerHTML = '<td>' + p.year + '년<small>' + stateTxt + '</small></td>'
          + '<td><b>' + won(p.total) + '</b><small>소득 ' + won(p.credit) + ' + 지방 ' + won(p.local)
          + (p.limitHit ? ' · 한도 적용' : '') + '</small></td>'
          + '<td>' + (p.deadline.closed ? '기한 지남' : p.deadline.date.replace(/-/g, '.')) + '</td>';
        el.pastBody.appendChild(tr);
      });
      el.pastTotal.textContent = won(r.pastGrandTotal);
      el.pastSub.textContent = ' — 소득세 ' + won(r.pastTotal) + ' + 지방소득세 ' + won(r.pastLocalTotal)
        + ' · ' + r.pastYears + '년치 합계';
      var closed = r.past.filter(function (p) { return p.credit > 0 && p.deadline.closed; }).length;
      el.pastNote.innerHTML = '과거 연도는 2027년 1월 1일 전 소득분이라 종전 규정(청년 90%·5년, 청년 외 70%·3년)과 '
        + '그해 한도(2022년 이전 150만원)를 적용해 계산했습니다. '
        + (closed ? '기한이 지난 해가 ' + closed + '건 있으니 청구할 수 없습니다. ' : '')
        + '실제 환급액은 그해 산출세액과 회사가 제출한 지급명세서에 따라 달라집니다.';
    } else {
      el.pastCard.hidden = true;
    }

    /* 취업 기한 안내 */
    el.deadlineNote.innerHTML = newRule
      ? '2027년 개정 조문의 취업 기한은 <b>2029년 12월 31일</b>까지입니다. 2027년 1월 1일 이후 취업·소득분은 근무 사업장 소재지 권역에 따라 '
        + '청년은 5·6·7·10년(모두 90%), 청년 외는 3년에 70·75·80·90%가 적용됩니다. 2026년 12월 31일 이전 취업자는 종전 기간이 남았다면 부칙 §12②로 2027년 이후 소득분부터 개정 규정을 적용받습니다.'
      : '종전 조문의 취업 기한은 <b>2026년 12월 31일</b>까지입니다. 2026년 12월에 입사해도 대상이고, 그때부터 5년(청년)을 셉니다. 2027년 이후 취업·소득분은 「2027년 개정」 기준을 보세요.';
  }

  /* ── 입력 이벤트 ───────────────────────────────────────────── */
  function bindMoney(input, isPast) {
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
      if (isPast) readPastInputs(); else readInputs();
      save();
      render();
    });
    input.addEventListener('blur', function () {
      if (input.value) input.value = Number(digits(input.value)).toLocaleString('en-US');
    });
  }

  function bindSmall(input, max, fallback) {
    input.addEventListener('input', function () {
      var v = input.value.replace(/[^0-9]/g, '').slice(0, 3);
      var trimmed = v.replace(/^0+(?=\d)/, '');
      if (trimmed !== v) v = trimmed;
      if (v !== input.value) input.value = v;
      readInputs();
      save();
      render();
    });
    input.addEventListener('blur', function () {
      var n = Number(input.value);
      if (!n && fallback != null) { input.value = fallback; }
      else if (n > max) { input.value = String(max); }
      readInputs();
      save();
      render();
    });
  }

  function populateRegions() {
    if (!el.regionPick) return;
    var html = '<option value="">— 근무 시·군·구를 고르면 권역이 자동 선택됩니다 —</option>';
    for (var i = 0; i < M.RULES.zones.length; i++) {
      var z = M.RULES.zones[i];
      var list = M.zoneRegions(z.id);
      html += '<optgroup label="' + z.label + ' · ' + z.short + ' (' + list.length + '곳)">';
      for (var j = 0; j < list.length; j++) {
        html += '<option value="' + z.id + '">' + list[j] + '</option>';
      }
      html += '</optgroup>';
    }
    el.regionPick.innerHTML = html;
  }

  function bind() {
    var rchips = document.querySelectorAll('.chip[data-regime]');
    for (var k = 0; k < rchips.length; k++) {
      (function (chip) {
        chip.addEventListener('click', function () {
          state.regime = chip.getAttribute('data-regime') === '2026' ? '2026' : '2027';
          syncRegimeChips();
          syncRegimePanels();
          syncTypeChips();
          syncZoneChips();
          updatePastOptions();
          renderPastInputs();
          save();
          render();
        });
      })(rchips[k]);
    }

    var chips = document.querySelectorAll('.chip[data-type]');
    for (var i = 0; i < chips.length; i++) {
      (function (chip) {
        chip.addEventListener('click', function () {
          state.type = chip.getAttribute('data-type');
          syncTypeChips();
          syncZoneChips();
          save();
          render();
        });
      })(chips[i]);
    }

    var zchips = document.querySelectorAll('.chip[data-zone]');
    for (var z = 0; z < zchips.length; z++) {
      (function (chip) {
        chip.addEventListener('click', function () {
          state.zone = chip.getAttribute('data-zone');
          if (el.regionPick) el.regionPick.value = '';
          syncTypeChips();
          syncZoneChips();
          save();
          render();
        });
      })(zchips[z]);
    }

    if (el.regionPick) {
      el.regionPick.addEventListener('change', function () {
        if (!el.regionPick.value) return;
        state.zone = el.regionPick.value;
        syncTypeChips();
        syncZoneChips();
        save();
        render();
      });
    }

    var mchips = document.querySelectorAll('.chip[data-mode]');
    for (var j = 0; j < mchips.length; j++) {
      (function (chip) {
        chip.addEventListener('click', function () {
          state.mode = chip.getAttribute('data-mode');
          syncModeChips();
          syncModePanels();
          save();
          render();
        });
      })(mchips[j]);
    }

    bindMoney(el.gross);
    bindMoney(el.deductions);
    bindMoney(el.tax);
    bindMoney(el.paidTax);
    bindSmall(el.months, 12, '12');
    bindSmall(el.share, 100, '100');

    el.startYear.addEventListener('input', function () {
      var v = el.startYear.value.replace(/[^0-9]/g, '').slice(0, 4);
      if (v !== el.startYear.value) el.startYear.value = v;
      readInputs();
      save();
      render();
    });
    el.startMonth.addEventListener('change', function () { readInputs(); save(); render(); });
    el.pastYears.addEventListener('change', function () {
      readInputs();
      renderPastInputs();
      save();
      render();
    });

    $('fillExample').addEventListener('click', function () {
      if (!exampleKeys.length) exampleKeys = Object.keys(CFG.examples || {});
      var key = exampleKeys[exampleCursor % (exampleKeys.length || 1)];
      exampleCursor = (exampleCursor + 1) % (exampleKeys.length || 1);
      var ex = (CFG.examples || {})[key] || {};
      Object.keys(state).forEach(function (k) {
        if (k === 'pastGross') return;
        if (ex[k] != null) state[k] = String(ex[k]);
      });
      state.pastGross = {};
      if (ex.pastGross) {
        Object.keys(ex.pastGross).forEach(function (y) { state.pastGross[y] = digits(ex.pastGross[y]); });
      }
      if (!M.RULES.types[state.type]) state.type = 'youth';
      if (['gross', 'tax'].indexOf(state.mode) < 0) state.mode = 'gross';
      if (['2027', '2026'].indexOf(state.regime) < 0) state.regime = '2027';
      if (!/^[1-4]$/.test(state.zone)) state.zone = '1';
      fillInputs();
      save();
      render();
    });

    $('resetAll').addEventListener('click', function () {
      state.regime = '2027';
      state.zone = '1';
      state.type = 'youth';
      state.startYear = '';
      state.startMonth = '1';
      state.gross = '';
      state.months = '12';
      state.share = '100';
      state.mode = 'gross';
      state.deductions = '';
      state.tax = '';
      state.paidTax = '';
      state.pastYears = '0';
      state.pastGross = {};
      fillInputs();
      save();
      render();
      el.gross.focus();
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
    populateRegions();
    fillInputs();
    bind();
    render();
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    initServiceWorker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
