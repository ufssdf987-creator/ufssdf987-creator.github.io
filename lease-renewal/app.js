/*!
 * app.js — 전세·월세 계약갱신·묵시적 갱신 계산기 화면 조립
 * 계산은 calc.js(LeaseRenewal)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'lease-renewal/v1';

  var DEFAULTS = {
    startDate: '2025-03-01',
    endDate: '2027-02-28',
    receiveDate: '',
    deposit: '300000000',
    monthlyRent: '0',
    newDeposit: '',
    newMonthly: ''
  };

  var el = {};
  var state = {
    startDate: DEFAULTS.startDate,
    endDate: DEFAULTS.endDate,
    baseDate: '',
    receiveDate: '',
    deposit: DEFAULTS.deposit,
    monthlyRent: DEFAULTS.monthlyRent,
    newDeposit: '',
    newMonthly: ''
  };

  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function num(v) {
    var n = Math.round(Number(v) || 0);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function won(v) { return num(v) + '원'; }

  /** 좁은 통계 칸에 들어가는 짧은 금액 표기: 3억 1,500만원 / 5,250만원 / 50만 3,125원 */
  function shortWon(v) {
    var n = Math.max(0, Math.round(Number(v) || 0));
    if (n === 0) return '0원';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.floor((n % 100000000) / 10000);
      var wonPart = n % 10000;
      var s = eok + '억';
      if (man > 0) s += ' ' + num(man) + '만';
      if (wonPart > 0) s += ' ' + num(wonPart);
      return s + '원';
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      return num(m) + '만' + (rest > 0 ? ' ' + num(rest) : '') + '원';
    }
    return num(n) + '원';
  }

  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function read() {
    state.startDate = el.startDate.value || '';
    state.endDate = el.endDate.value || '';
    state.baseDate = el.baseDate.value || today();
    state.receiveDate = el.receiveDate.value || '';
    state.deposit = digits(el.deposit.value);
    state.monthlyRent = digits(el.monthlyRent.value);
    state.newDeposit = digits(el.newDeposit.value);
    state.newMonthly = digits(el.newMonthly.value);
  }

  function write() {
    el.startDate.value = state.startDate;
    el.endDate.value = state.endDate;
    el.baseDate.value = state.baseDate || today();
    el.receiveDate.value = state.receiveDate || '';
    el.deposit.value = state.deposit ? num(state.deposit) : '';
    el.monthlyRent.value = state.monthlyRent ? num(state.monthlyRent) : '';
    el.newDeposit.value = state.newDeposit ? num(state.newDeposit) : '';
    el.newMonthly.value = state.newMonthly ? num(state.newMonthly) : '';
  }

  function save() {
    try {
      var copy = {};
      Object.keys(state).forEach(function (k) { if (k !== 'baseDate') copy[k] = state[k]; });
      localStorage.setItem(STORE_KEY, JSON.stringify(copy));
    } catch (e) { /* 저장 불가 환경 무시 */ }
  }

  function restore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return false;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return false;
      Object.keys(state).forEach(function (k) {
        if (k !== 'baseDate' && obj[k] != null) state[k] = obj[k];
      });
      return true;
    } catch (e) { return false; }
  }

  function ddayText(d) {
    if (d > 0) return 'D-' + num(d);
    if (d === 0) return 'D-DAY';
    return 'D+' + num(0 - d);
  }

  function fillTable(tbody, rows) {
    tbody.innerHTML = rows.map(function (row) {
      var note = row[2] ? '<span class="cell-note">' + row[2] + '</span>' : '';
      return '<tr><th scope="row">' + row[0] + '</th><td><b>' + row[1] + '</b>' + note + '</td></tr>';
    }).join('');
  }

  function renderEmpty(msg) {
    el.deadlineDate.textContent = '—';
    el.deadlineSub.textContent = msg;
    el.insight.textContent = msg;
    el.resultBadge.textContent = '입력 확인';
    el.statStart.textContent = '—';
    el.statDeadline.textContent = '—';
    el.statDday.textContent = '—';
    el.statRenewed.textContent = '—';
    el.warnList.hidden = true;
    el.warnList.innerHTML = '';
    el.calcTable.innerHTML = '';
  }

  function renderMain(r) {
    if (!r || r.ok === false) {
      renderEmpty((r && r.error) || '계약 시작일과 종료일을 넣으면 바로 계산됩니다.');
      return;
    }

    el.deadlineDate.textContent = r.noticeDeadline;
    el.statStart.textContent = r.noticeStart;
    el.statDeadline.textContent = r.noticeDeadline;
    el.statDday.textContent = ddayText(r.deadlineDday);
    el.statRenewed.textContent = r.renewedEnd;

    var badge, sub, ins;
    if (r.status === 'before') {
      badge = '통보 기간 전';
      sub = '계약 만료 ' + r.endDate + '의 2개월 전 — 아직 마감 전입니다.';
      ins = '기준일 ' + r.baseDate + '은 임대인 통보 기간(만료 6개월 전 ' + r.noticeStart + ') 전입니다. 임대인의 갱신거절·조건변경 통지와 임차인의 계약갱신요구는 6개월 전부터 가능하고, 임차인의 갱신거절(이사) 통지는 정해진 시작일 없이 <strong>만료 2개월 전 ' + r.noticeDeadline + '</strong>까지 하면 됩니다. 그 안에 통지하지 않으면 <strong>' + r.renewedEnd + '까지 2년 묵시적 갱신</strong>됩니다.';
    } else if (r.status === 'open') {
      badge = r.deadlineDday === 0 ? '오늘이 마감일' : '통보 가능 기간';
      sub = '계약 만료 ' + r.endDate + '의 2개월 전 — 이날까지 상대방에게 도달해야 합니다.';
      if (r.deadlineDday === 0) {
        ins = '기준일 ' + r.baseDate + '이 <strong>통보 마감일 당일</strong>입니다. 오늘 안에 상대방이 통지를 받을 수 있게 해야 하고, 늦으면 같은 조건으로 <strong>' + r.renewedEnd + '까지 2년 묵시적 갱신</strong>이 확정됩니다.';
      } else {
        ins = '기준일 ' + r.baseDate + '은 통보 가능 기간입니다. <strong>만료 2개월 전 ' + r.noticeDeadline + '</strong>(D-' + r.deadlineDday + ')까지 상대방에게 도달해야 하고, 그날이 지나면 같은 조건으로 <strong>2년 묵시적 갱신(' + r.renewedEnd + '까지)</strong>됩니다. 이 기간 안에 임차인은 계약갱신요구권(1회·2년)을 행사할 수 있으며, 임대인은 5%를 넘는 조건변경을 통지할 수 없습니다.';
      }
    } else if (r.status === 'passed') {
      badge = '마감 지남';
      sub = '만료 2개월 전 마감일(' + r.noticeDeadline + ')이 지났습니다 — 묵시적 갱신 구간입니다.';
      ins = '만료 2개월 전 마감일(' + r.noticeDeadline + ')이 지났습니다. 양쪽이 기간 안에 통지하지 않았다면 같은 조건으로 <strong>2년 묵시적 갱신이 확정</strong>되어 새 만료일은 <strong>' + r.renewedEnd + '</strong>입니다(제6조①②). 이제 나가려면 임차인이 해지 통지를 해 <strong>임대인이 받은 날부터 3개월</strong> 뒤 효력이 발생합니다(제6조의2). 아래 2번 칸에 해지 통지 도달일을 넣어 효력 발생일을 확인하세요.';
    } else {
      badge = '만료일 경과';
      sub = '계약 만료일(' + r.endDate + ')이 지났습니다.';
      ins = '계약 만료일(' + r.endDate + ')이 지났습니다. 아무도 통지하지 않았다면 이미 같은 조건으로 <strong>2년 묵시적 갱신</strong>된 상태(새 만료일 ' + r.renewedEnd + ')입니다(제6조①②). 이제 나가려면 임차인이 해지 통지를 해 임대인이 받은 날부터 3개월 뒤 효력이 발생합니다(제6조의2).';
    }
    el.resultBadge.textContent = badge;
    el.deadlineSub.textContent = sub;
    el.insight.innerHTML = ins;

    if (r.warnings && r.warnings.length) {
      el.warnList.hidden = false;
      el.warnList.innerHTML = r.warnings.map(function (w) {
        return '<li>' + w + '</li>';
      }).join('');
    } else {
      el.warnList.hidden = true;
      el.warnList.innerHTML = '';
    }

    fillTable(el.calcTable, r.rows);

    if (el.contractNote) {
      var yrs = Math.floor(r.termMonths / 12), mos = r.termMonths % 12;
      var termTxt = r.termMonths > 0 ? (yrs > 0 ? (mos > 0 ? yrs + '년 ' + mos + '개월' : yrs + '년') : mos + '개월') : '계약기간 확인 필요';
      el.contractNote.innerHTML = '계약기간 <b>' + termTxt + '</b>(' + r.startDate + ' ~ ' + r.endDate + '). 만료일 기준으로 <b>통보 시작 ' + r.noticeStart + '</b>, <b>마감 ' + r.noticeDeadline + '</b>입니다.';
    }
  }

  function renderTerm(r) {
    if (!r || r.ok === false) {
      resetTerm();
      return;
    }
    var t = r.termination;
    if (!t) {
      resetTerm();
      return;
    }
    el.termEffectDate.textContent = t.effect;
    el.termEffectSub.textContent = t.received + ' 도달 → 3개월 만료 ' + t.threeMonths + ' → 다음 날 0시 효력 발생';
    el.statReceived.textContent = t.received;
    el.statThreeMonths.textContent = t.threeMonths;
    el.statEffect.textContent = t.effect;
    el.statEffectDday.textContent = ddayText(t.ddayEffect);

    var ins;
    if (t.ddayEffect > 0) {
      ins = '임대인이 <strong>' + t.receivedKr + '</strong> 해지 통지를 받았습니다. 도달일 다음 날부터 3개월을 세므로(초일 불산입) <strong>' + t.threeMonthsKr + ' 24시</strong>에 계약이 끝나고, <strong>' + t.effectKr + ' 0시</strong>에 효력이 발생합니다(D-' + t.ddayEffect + '). 보증금 반환과 이사 일정의 기준일로 잡으세요.';
    } else if (t.ddayEffect === 0) {
      ins = '오늘이 해지 효력 발생일(<strong>' + t.effectKr + '</strong>)입니다. 오늘 0시에 임대차가 끝났으므로 보증금 반환을 청구할 수 있습니다.';
    } else {
      ins = '해지 효력은 이미 <strong>' + t.effectKr + '</strong>에 발생했습니다(D+' + (0 - t.ddayEffect) + '). 임대차가 끝났으니 보증금 반환을 청구하고, 미반환 시 내용증명·지급명령 등을 검토하세요.';
    }
    if (t.received <= r.endDate) {
      ins += ' 다만 도달일이 계약 만료일 이전이므로, 이 통지는 제6조의2 해지 통지가 아니라 만료 전 갱신거절 통지에 해당할 수 있습니다.';
    }
    el.termInsight.innerHTML = ins;
  }

  function resetTerm() {
    el.termEffectDate.textContent = '—';
    el.termEffectSub.textContent = '해지 통지 도달일을 넣으면 효력 발생일이 나옵니다. 3개월은 도달일 다음 날부터 셉니다.';
    el.statReceived.textContent = '—';
    el.statThreeMonths.textContent = '—';
    el.statEffect.textContent = '—';
    el.statEffectDday.textContent = '—';
    el.termInsight.innerHTML = '묵시적 갱신 뒤 임차인이 해지 통지를 하면 임대인이 받은 날부터 3개월이 지나 효력이 생깁니다(제6조의2). 그날 0시에 임대차가 끝나므로 보증금 반환과 이사 일정도 그날을 기준으로 잡으세요.';
  }

  function renderCap(r) {
    if (!r || r.ok === false || !r.cap) {
      resetCap();
      return;
    }
    var c = r.cap;
    var p = c.proposal;

    el.capAmount.textContent = won(c.convertedMax);
    el.capBadge.textContent = '법정 전환율 ' + c.ratePct + '%';

    if (c.isJeonse) {
      el.capSub.textContent = '전세보증금 ' + won(c.deposit) + ' + 5% = ' + won(c.depositMax) + ' (최대 증액 ' + won(c.depositIncrease) + ')';
    } else {
      el.capSub.textContent = '환산보증금 ' + won(c.convertedNow) + ' + 5% = ' + won(c.convertedMax) + ' (최대 증액 ' + won(c.convertedIncrease) + ')';
    }

    el.statDepositMax.textContent = shortWon(c.depositMax);
    el.statDepositInc.textContent = shortWon(c.depositIncrease);
    el.statMonthlyMax.textContent = shortWon(c.monthlyMax);
    el.statMonthlyInc.textContent = shortWon(c.monthlyIncrease);

    var ins;
    if (c.isJeonse) {
      ins = '보증금 ' + won(c.deposit) + '은 최대 <strong>' + won(c.depositMax) + '</strong>까지(+' + won(c.depositIncrease) + '). 5%는 상한일 뿐 의무 인상률이 아니고, 증액 후 1년 안에는 다시 올릴 수 없습니다(제7조①). 시·도 조례로 상한을 더 낮게 정할 수 있습니다.';
    } else {
      ins = '보증금 ' + won(c.deposit) + '은 최대 <strong>' + won(c.depositMax) + '</strong>(+' + won(c.depositIncrease) + '), 월세 ' + won(c.monthlyRent) + '은 최대 <strong>' + won(c.monthlyMax) + '</strong>(+' + won(c.monthlyIncrease) + ')까지. 법정 전환율 ' + c.ratePct + '%로 환산한 금액은 ' + won(c.convertedNow) + '이고 5% 상한은 ' + won(c.convertedMax) + '입니다. 5%는 상한일 뿐 의무 인상률이 아닙니다.';
    }
    el.capInsight.innerHTML = ins;

    // 임대인 제시 조건 판정
    if (p) {
      el.capVerdict.hidden = false;
      var parts = [];
      if (p.conversionCase) {
        var strictNote = p.strictOverMonthly > 0 && c.monthlyRent > 0
          ? '<li>기존 월세의 5% 상한(' + won(c.monthlyMax) + ')을 ' + won(p.strictOverMonthly) + ' 넘습니다. 보증금을 낮춘 전환이므로 임차인 동의가 있어야 하고, 동의 사실을 서면·문자로 남기세요.</li>'
          : '';
        if (p.verdict === 'ok') {
          el.capVerdict.className = 'verdict is-ok';
          el.capVerdict.innerHTML = '<b>전환 조건 — 5% 상한 이내</b>' +
            '새 보증금 ' + won(p.newDeposit) + '·월세 ' + won(p.newMonthly) + '은 전환 상한 안입니다. 이 보증금에서 월세 상한은 <strong>' + won(p.capMonthlyFromConversion) + '</strong>입니다(5% 상한 환산보증금 ' + won(c.convertedMax) + ' − 새 보증금).' +
            '<ul><li>전세·보증금 일부를 월세로 돌리는 전환은 임차인 동의가 필요합니다(제6조의3③).</li>' + strictNote + '</ul>';
        } else {
          el.capVerdict.className = 'verdict is-over';
          parts = [];
          if (p.overDeposit > 0) parts.push('<li>보증금 ' + won(p.overDeposit) + ' 초과 (상한 ' + won(c.depositMax) + ')</li>');
          if (p.overMonthly > 0) parts.push('<li>월세 ' + won(p.overMonthly) + ' 초과 (전환 상한 월 ' + won(p.capMonthlyFromConversion) + ')</li>');
          el.capVerdict.innerHTML = '<b>전환 조건 — 5% 상한 초과</b>' +
            '새 보증금 ' + won(p.newDeposit) + '·월세 ' + won(p.newMonthly) + '은 전환 상한을 넘습니다.' +
            '<ul>' + parts.join('') + '</ul>';
        }
      } else {
        parts = [];
        if (p.overDeposit > 0) parts.push('<li>보증금 ' + won(p.overDeposit) + ' 초과 — 상한 ' + won(c.depositMax) + '</li>');
        if (p.overMonthly > 0) parts.push('<li>월세 ' + won(p.overMonthly) + ' 초과 — 상한 ' + won(c.monthlyMax) + '</li>');
        if (p.verdict === 'ok') {
          el.capVerdict.className = 'verdict is-ok';
          el.capVerdict.innerHTML = '<b>임대인 제시 조건 — 5% 상한 이내</b>' +
            '새 보증금 ' + won(p.newDeposit) + '·월세 ' + won(p.newMonthly) + '은 각각 5% 상한 안입니다. 환산보증금은 ' + won(p.convertedNew) + '(기존 ' + won(c.convertedNow) + ' 대비 ' + (p.convertedIncrease >= 0 ? '+' : '−') + won(Math.abs(p.convertedIncrease)) + ')입니다.';
        } else {
          el.capVerdict.className = 'verdict is-over';
          el.capVerdict.innerHTML = '<b>임대인 제시 조건 — 5% 상한 초과</b>' +
            '초과분은 거절할 수 있고, 계약갱신요구권을 행사했다면 초과 지급분의 반환을 청구할 수 있습니다(제10조의2).' +
            '<ul>' + parts.join('') + '</ul>';
        }
      }
    } else {
      el.capVerdict.hidden = true;
      el.capVerdict.innerHTML = '';
      el.capVerdict.className = 'verdict';
    }

    // 5% 상한 계산 표
    var rows = [
      ['기존 보증금', won(c.deposit), ''],
      ['보증금 5% 상한', won(c.depositMax), '기존 + ' + won(c.depositIncrease) + ' (20분의 1)'],
      ['기존 월세', won(c.monthlyRent), ''],
      ['월세 5% 상한', won(c.monthlyMax), '기존 + ' + won(c.monthlyIncrease) + ' (20분의 1)'],
      ['전월세전환율', c.ratePct + '%', '기준금리 ' + r.bokBase + '% + 2%p (2026-11-26 기준)'],
      ['환산보증금', won(c.convertedNow), '보증금 + 월세×12÷' + c.ratePct + '%'],
      ['환산보증금 5% 상한', won(c.convertedMax), '기존 + ' + won(c.convertedIncrease)]
    ];
    if (p) {
      rows.push(['제시된 새 보증금', won(p.newDeposit), p.overDeposit > 0 ? '상한보다 ' + won(p.overDeposit) + ' 많음' : '상한 이내']);
      rows.push(['제시된 새 월세', won(p.newMonthly), p.overMonthly > 0 ? '상한보다 ' + won(p.overMonthly) + ' 많음' : '상한 이내']);
      if (p.capMonthlyFromConversion != null) {
        rows.push(['전환 시 월세 상한', won(p.capMonthlyFromConversion), '전환 상한 환산보증금 − 새 보증금 기준']);
      }
      rows.push(['판정', p.verdict === 'ok' ? '5% 상한 이내' : '5% 상한 초과', p.conversionCase ? '보증금을 낮춘 전환(임차인 동의 필요)' : '보증금·월세 각각 판정']);
    }
    fillTable(el.capTable, rows);
  }

  function resetCap() {
    el.capAmount.textContent = '—';
    el.capBadge.textContent = '법정 전환율 5.25%';
    el.capSub.textContent = '보증금이나 월세를 넣으면 5% 상한이 나옵니다.';
    el.statDepositMax.textContent = '—';
    el.statDepositInc.textContent = '—';
    el.statMonthlyMax.textContent = '—';
    el.statMonthlyInc.textContent = '—';
    el.capInsight.innerHTML = '보증금·월세(전세면 보증금만)를 넣으면 보증금·월세 각각 5% 상한과 전환율 5.25% 기준 환산보증금을 계산합니다.';
    el.capVerdict.hidden = true;
    el.capVerdict.innerHTML = '';
    el.capVerdict.className = 'verdict';
    el.capTable.innerHTML = '';
  }

  function update() {
    read();
    var r = null;
    try {
      r = window.LeaseRenewal.compute({
        startDate: state.startDate,
        endDate: state.endDate,
        baseDate: state.baseDate || today(),
        receiveDate: state.receiveDate,
        deposit: state.deposit,
        monthlyRent: state.monthlyRent,
        newDeposit: state.newDeposit,
        newMonthly: state.newMonthly
      });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    renderMain(r);
    renderTerm(r);
    renderCap(r);
    save();
  }

  function bindMoney(input) {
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

  function reset() {
    Object.keys(DEFAULTS).forEach(function (k) { state[k] = DEFAULTS[k]; });
    state.baseDate = today();
    write();
    update();
  }

  function init() {
    el.startDate = document.getElementById('startDate');
    el.endDate = document.getElementById('endDate');
    el.baseDate = document.getElementById('baseDate');
    el.receiveDate = document.getElementById('receiveDate');
    el.deposit = document.getElementById('deposit');
    el.monthlyRent = document.getElementById('monthlyRent');
    el.newDeposit = document.getElementById('newDeposit');
    el.newMonthly = document.getElementById('newMonthly');
    el.contractNote = document.getElementById('contractNote');

    el.deadlineDate = document.getElementById('deadlineDate');
    el.deadlineSub = document.getElementById('deadlineSub');
    el.resultBadge = document.getElementById('resultBadge');
    el.statStart = document.getElementById('statStart');
    el.statDeadline = document.getElementById('statDeadline');
    el.statDday = document.getElementById('statDday');
    el.statRenewed = document.getElementById('statRenewed');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');

    el.termEffectDate = document.getElementById('termEffectDate');
    el.termEffectSub = document.getElementById('termEffectSub');
    el.statReceived = document.getElementById('statReceived');
    el.statThreeMonths = document.getElementById('statThreeMonths');
    el.statEffect = document.getElementById('statEffect');
    el.statEffectDday = document.getElementById('statEffectDday');
    el.termInsight = document.getElementById('termInsight');

    el.capAmount = document.getElementById('capAmount');
    el.capSub = document.getElementById('capSub');
    el.capBadge = document.getElementById('capBadge');
    el.statDepositMax = document.getElementById('statDepositMax');
    el.statDepositInc = document.getElementById('statDepositInc');
    el.statMonthlyMax = document.getElementById('statMonthlyMax');
    el.statMonthlyInc = document.getElementById('statMonthlyInc');
    el.capInsight = document.getElementById('capInsight');
    el.capVerdict = document.getElementById('capVerdict');
    el.capTable = document.getElementById('capTable');

    restore();
    state.baseDate = today();
    write();

    [el.startDate, el.endDate, el.baseDate, el.receiveDate].forEach(function (i) {
      if (!i) return;
      i.addEventListener('change', update);
      i.addEventListener('input', update);
    });
    [el.deposit, el.monthlyRent, el.newDeposit, el.newMonthly].forEach(bindMoney);

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', reset);

    registerSw();
    update();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.LEASE_RENEWAL_CONFIG && window.LEASE_RENEWAL_CONFIG.version) || '1.0.0';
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
