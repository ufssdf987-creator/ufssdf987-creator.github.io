/*!
 * app.js — 연차수당·잔여연차 계산기 화면 조립
 * 계산은 calc.js(LeavePay)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'leave-pay/v1';

  var DEFAULTS = {
    joinDate: '2019-03-01',
    monthlyPay: '3000000',
    monthlyHours: '209',
    dailyHours: '8',
    usedDays: '13',
    carryDays: '0'
  };

  var el = {};
  var state = {
    emp: '5over',
    hour: '15over',
    basis: 'join',
    wage: 'monthly',
    promote: 'none',
    joinDate: DEFAULTS.joinDate,
    baseDate: '',
    monthlyPay: DEFAULTS.monthlyPay,
    monthlyHours: DEFAULTS.monthlyHours,
    dailyHours: DEFAULTS.dailyHours,
    hourlyWage: '',
    usedDays: DEFAULTS.usedDays,
    carryDays: DEFAULTS.carryDays,
    retireDate: ''
  };

  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function num(v) {
    var n = Math.round(Number(v) || 0);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function days(v) {
    var s = String(v == null ? '' : v).replace(/[^0-9.]/g, '');
    var f = parseFloat(s);
    return isFinite(f) && f > 0 ? f : 0;
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function setPressed(group, attr, value) {
    if (!group) return;
    Array.prototype.forEach.call(group.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute(attr) === value ? 'true' : 'false');
    });
  }

  function read() {
    state.joinDate = el.joinDate.value || '';
    state.baseDate = el.baseDate.value || today();
    state.monthlyPay = digits(el.monthlyPay.value);
    state.monthlyHours = digits(el.monthlyHours.value) || '209';
    state.dailyHours = digits(el.dailyHours.value) || '8';
    state.hourlyWage = digits(el.hourlyWage.value);
    state.usedDays = String(days(el.usedDays.value));
    state.carryDays = String(days(el.carryDays.value));
    state.retireDate = el.retireDate ? (el.retireDate.value || '') : '';
  }

  function write() {
    el.joinDate.value = state.joinDate;
    el.baseDate.value = state.baseDate || today();
    el.monthlyPay.value = state.monthlyPay ? num(state.monthlyPay) : '';
    el.monthlyHours.value = state.monthlyHours;
    el.dailyHours.value = state.dailyHours;
    el.hourlyWage.value = state.hourlyWage ? num(state.hourlyWage) : '';
    el.usedDays.value = state.usedDays;
    el.carryDays.value = state.carryDays;
    el.retireDate.value = state.retireDate;
    setPressed(el.empChips, 'data-emp', state.emp);
    setPressed(el.hourChips, 'data-hour', state.hour);
    setPressed(el.basisChips, 'data-basis', state.basis);
    setPressed(el.wageChips, 'data-wage', state.wage);
    setPressed(el.promoteChips, 'data-promote', state.promote);
    el.monthlyPayWrap.hidden = state.wage !== 'monthly';
    el.monthlyHoursWrap.hidden = state.wage !== 'monthly';
    el.hourlyWageWrap.hidden = state.wage !== 'hourly';
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 환경 무시 */ }
  }

  function restore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return false;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return false;
      Object.keys(state).forEach(function (k) {
        if (obj[k] != null && obj[k] !== '') state[k] = obj[k];
      });
      return true;
    } catch (e) { return false; }
  }

  function renderEmpty(msg) {
    el.payAmount.textContent = '—';
    el.paySub.textContent = msg;
    el.insight.textContent = msg;
    el.statAccrue.textContent = '—';
    el.statUsed.textContent = '—';
    el.statRemain.textContent = '—';
    el.statDday.textContent = '—';
    el.warnList.hidden = true;
    el.warnList.innerHTML = '';
    if (el.notApplicableNote) el.notApplicableNote.hidden = true;
    lockInputs(false);
  }

  function lockInputs(disabled) {
    if (!el.lockInputs) return;
    el.lockInputs.forEach(function (i) { if (i) i.disabled = disabled; });
  }

  function renderNotApplicable(r) {
    if (el.notApplicableNote) {
      el.notApplicableNote.hidden = false;
      el.notApplicableNote.innerHTML = '<b>근로기준법 제60조(연차유급휴가) 적용 대상이 아닙니다.</b> ' + r.reason
        + '이라 발생 연차 0일 · 연차수당 0원으로 계산합니다. 연차는 근로계약이나 취업규칙에 따라 회사가 따로 줄 수 있습니다.';
    }
    el.payAmount.textContent = '0원';
    el.paySub.textContent = '근로기준법 제60조 적용 대상 아님';
    el.resultBadge.textContent = '연차 규정 미적용';
    el.statAccrue.textContent = '0일';
    el.statUsed.textContent = '0일';
    el.statRemain.textContent = '0일';
    el.statDday.textContent = '—';
    el.insight.innerHTML = r.reason + '은 <strong>근로기준법 제60조(연차유급휴가) 적용 대상이 아닙니다</strong>. '
      + '발생 연차 0일, 예상 연차수당 <strong>0원</strong>입니다. 연차·수당은 근로계약이나 취업규칙에서 정한 바에 따르므로 회사 규정을 확인하세요.';

    if (r.warnings && r.warnings.length) {
      el.warnList.hidden = false;
      el.warnList.innerHTML = r.warnings.map(function (w) {
        return '<li>' + w.replace(/^‍?/, '') + '</li>';
      }).join('');
    } else {
      el.warnList.hidden = true;
      el.warnList.innerHTML = '';
    }

    el.calcTable.innerHTML = r.rows.map(function (row) {
      var cls = row[0] === '연차수당' ? ' class="is-total"' : '';
      var note = row[2] ? '<span class="cell-note">' + row[2] + '</span>' : '';
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td><b>' + row[1] + '</b>' + note + '</td></tr>';
    }).join('');
    el.periodLine.textContent = '—';
    el.nextLine.textContent = '—';
    el.expiryLine.textContent = '—';
    el.tenureLine.textContent = r.tenureYears + '년 ' + r.tenureMonths + '개월';
    lockInputs(true);
  }

  function render(r) {
    if (!r || r.ok === false) {
      renderEmpty((r && r.error) || '입사일을 넣으면 바로 계산됩니다.');
      return;
    }

    if (r.applicable === false) {
      renderNotApplicable(r);
      return;
    }
    if (el.notApplicableNote) el.notApplicableNote.hidden = true;
    lockInputs(false);

    el.payAmount.textContent = num(r.pay) + '원';
    if (r.remainingDays > 0) {
      el.paySub.textContent = '남은 연차 ' + num(r.remainingDays) + '일 × 1일 통상임금 ' + num(r.dayWage) + '원';
    } else {
      el.paySub.textContent = '남은 연차 0일 — 지금은 정산할 수당이 없습니다';
    }

    el.resultBadge.textContent = r.retired ? '퇴직 정산'
      : (r.basis === 'fiscal' ? '회계연도 기준' : '입사일 기준');

    el.statAccrue.textContent = num(r.accrueDays) + '일';
    el.statUsed.textContent = num(r.usedDays) + '일';
    el.statRemain.textContent = num(r.remainingDays) + '일';
    if (r.retired) {
      el.statDday.textContent = '퇴직일';
    } else if (r.dday > 0) {
      el.statDday.textContent = 'D-' + num(r.dday);
    } else if (r.dday === 0) {
      el.statDday.textContent = '오늘 만료';
    } else {
      el.statDday.textContent = '기간 지남';
    }

    var ins;
    if (r.remainingDays <= 0) {
      ins = '이번 연차연도 발생 ' + num(r.accrueDays) + '일을 모두 썼습니다. 사용기간은 ' + r.periodEndKr +
        '까지이고, 다음 연차는 ' + r.nextAccrueDateKr + '에 발생합니다.';
    } else if (r.retired) {
      ins = '퇴직일(' + r.retireDate + ')까지 발생한 ' + num(r.accrueDays) + '일 가운데 ' + num(r.remainingDays) +
        '일이 남았습니다. 1일 통상임금 ' + num(r.dayWage) + '원으로 계산하면 <strong>' + num(r.pay) +
        '원</strong>을 정산받아야 합니다. 퇴직 정산에는 사용촉진이 적용되지 않습니다.';
    } else if (r.mode === 'under1') {
      ins = '입사 1년 미만이라 1개월 개근마다 1일, 지금까지 ' + num(r.accrueDays) + '일이 발생했습니다. 남은 ' +
        num(r.remainingDays) + '일은 1일 ' + num(r.dayWage) + '원으로 <strong>' + num(r.pay) +
        '원</strong>입니다. 입사 1년이 되는 ' + r.periodEndKr + '까지 쓰지 못하면 수당으로 정산됩니다.';
    } else {
      ins = r.periodStart + '에 발생한 ' + num(r.accrueDays) + '일 가운데 ' + num(r.remainingDays) +
        '일이 남았습니다. ' + r.periodEndKr + '까지 쓰지 않으면 1일 ' + num(r.dayWage) + '원씩 모두 <strong>' +
        num(r.pay) + '원</strong>이 연차수당으로 바뀝니다.';
      if (r.promote === 'done') {
        ins += ' 회사가 제61조 서면 사용촉진을 마쳤다면 이 수당은 청구가 어려울 수 있습니다.';
      }
    }
    el.insight.innerHTML = ins;

    if (r.warnings && r.warnings.length) {
      el.warnList.hidden = false;
      el.warnList.innerHTML = r.warnings.map(function (w) {
        return '<li>' + w.replace(/^/, '') + '</li>';
      }).join('');
    } else {
      el.warnList.hidden = true;
      el.warnList.innerHTML = '';
    }

    var rows = r.rows.map(function (row) {
      var cls = row[0] === '연차수당' ? ' class="is-total"' : '';
      var note = row[2] ? '<span class="cell-note">' + row[2] + '</span>' : '';
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td><b>' + row[1] + '</b>' + note + '</td></tr>';
    }).join('');
    el.calcTable.innerHTML = rows;

    el.periodLine.textContent = r.periodStart + ' ~ ' + r.periodEnd;
    el.nextLine.textContent = r.nextAccrueDate || '—';
    el.expiryLine.textContent = r.expiryDate || '—';
    el.tenureLine.textContent = r.tenureYears + '년 ' + r.tenureMonths + '개월';
  }

  function update() {
    read();
    var r = null;
    try {
      r = window.LeavePay.compute({
        joinDate: state.joinDate,
        baseDate: state.baseDate || today(),
        retireDate: state.retireDate,
        basis: state.basis,
        wageMode: state.wage,
        monthlyPay: state.monthlyPay,
        monthlyHours: state.monthlyHours,
        dailyHours: state.dailyHours,
        hourlyWage: state.hourlyWage,
        usedDays: state.usedDays,
        carryDays: state.carryDays,
        promote: state.promote,
        over5: state.emp === '5over',
        over15: state.hour === '15over'
      });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    render(r);
    save();
  }

  function bindChips(group, attr, key) {
    if (!group) return;
    group.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[' + attr + ']');
      if (!b) return;
      state[key] = b.getAttribute(attr);
      setPressed(group, attr, state[key]);
      if (key === 'wage') write();
      if (key === 'basis') {
        el.basisNote.innerHTML = state.basis === 'fiscal'
          ? '회계연도 기준 — 1월 1일부터 12월 31일까지를 연차연도로 봅니다. 입사 첫해 일수는 회사 취업규칙에서 정한 비례 방식에 따릅니다.'
          : '입사일 기준 — 입사일에서 1년이 지난 날에 다음 연차가 발생합니다. 회사가 1월 1일 기준으로 운용하면 오른쪽을 고르세요.';
      }
      update();
    });
  }

  function bindMoney(input, key) {
    if (!input) return;
    input.addEventListener('input', function () {
      var pos = input.selectionStart;
      var before = input.value.length;
      input.value = input.value.replace(/[^0-9]/g, '');
      var after = input.value.length;
      if (pos != null && before !== after) {
        try { input.setSelectionRange(pos - (before - after), pos - (before - after)); } catch (e) { /* noop */ }
      }
      update();
    });
    input.addEventListener('blur', function () {
      var v = digits(input.value);
      input.value = v ? num(v) : '';
      update();
    });
  }

  function bindDays(input) {
    if (!input) return;
    input.addEventListener('input', function () { update(); });
    input.addEventListener('blur', function () {
      var v = days(input.value);
      input.value = v ? String(v) : '';
      update();
    });
  }

  function reset() {
    Object.keys(DEFAULTS).forEach(function (k) { if (DEFAULTS[k] != null) state[k] = DEFAULTS[k]; });
    state.baseDate = today();
    state.retireDate = '';
    state.hourlyWage = '';
    state.emp = '5over';
    state.hour = '15over';
    state.basis = 'join';
    state.wage = 'monthly';
    state.promote = 'none';
    write();
    el.basisNote.innerHTML = '입사일 기준 — 입사일에서 1년이 지난 날에 다음 연차가 발생합니다. 회사가 1월 1일 기준으로 운용하면 오른쪽을 고르세요.';
    update();
  }

  function init() {
    el.joinDate = document.getElementById('joinDate');
    el.baseDate = document.getElementById('baseDate');
    el.monthlyPay = document.getElementById('monthlyPay');
    el.monthlyHours = document.getElementById('monthlyHours');
    el.dailyHours = document.getElementById('dailyHours');
    el.hourlyWage = document.getElementById('hourlyWage');
    el.usedDays = document.getElementById('usedDays');
    el.carryDays = document.getElementById('carryDays');
    el.retireDate = document.getElementById('retireDate');
    el.monthlyPayWrap = document.getElementById('monthlyPayWrap');
    el.monthlyHoursWrap = document.getElementById('monthlyHoursWrap');
    el.hourlyWageWrap = document.getElementById('hourlyWageWrap');
    el.empChips = document.getElementById('empChips');
    el.hourChips = document.getElementById('hourChips');
    el.basisChips = document.getElementById('basisChips');
    el.wageChips = document.getElementById('wageChips');
    el.promoteChips = document.getElementById('promoteChips');
    el.basisNote = document.getElementById('basisNote');
    el.payAmount = document.getElementById('payAmount');
    el.paySub = document.getElementById('paySub');
    el.resultBadge = document.getElementById('resultBadge');
    el.statAccrue = document.getElementById('statAccrue');
    el.statUsed = document.getElementById('statUsed');
    el.statRemain = document.getElementById('statRemain');
    el.statDday = document.getElementById('statDday');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');
    el.notApplicableNote = document.getElementById('notApplicableNote');
    el.lockInputs = [el.joinDate, el.baseDate, el.monthlyPay, el.monthlyHours, el.dailyHours, el.hourlyWage, el.usedDays, el.carryDays, el.retireDate];
    el.periodLine = document.getElementById('periodLine');
    el.nextLine = document.getElementById('nextLine');
    el.expiryLine = document.getElementById('expiryLine');
    el.tenureLine = document.getElementById('tenureLine');

    if (!restore()) state.baseDate = today();
    if (!state.baseDate) state.baseDate = today();
    if (state.baseDate < '2026-01-01') state.baseDate = today();
    write();

    [el.joinDate, el.baseDate, el.retireDate, el.monthlyHours, el.dailyHours].forEach(function (i) {
      if (!i) return;
      i.addEventListener('change', update);
      i.addEventListener('input', update);
    });
    bindMoney(el.monthlyPay, 'monthlyPay');
    bindMoney(el.hourlyWage, 'hourlyWage');
    bindDays(el.usedDays);
    bindDays(el.carryDays);

    bindChips(el.empChips, 'data-emp', 'emp');
    bindChips(el.hourChips, 'data-hour', 'hour');
    bindChips(el.basisChips, 'data-basis', 'basis');
    bindChips(el.wageChips, 'data-wage', 'wage');
    bindChips(el.promoteChips, 'data-promote', 'promote');

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', reset);

    registerSw();
    update();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.LEAVE_CONFIG && window.LEAVE_CONFIG.version) || '1.0.0';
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
