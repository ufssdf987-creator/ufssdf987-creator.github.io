/*!
 * app.js — 상태·화면 조립·서비스 워커
 */
(function () {
  'use strict';

  var M = window.EITC;
  var CFG = window.EITC_CONFIG || { version: '1.0.0', examples: {} };
  var KEY = 'eitc.inputs.v1';
  var el = {};
  var state = {
    type: 'solo',
    income: '',
    children: '0',
    assets: '',
    timing: 'regular',
    extraIncome: '',
    childCredit: ''
  };
  var NUMBER_FIELDS = ['income', 'assets', 'extraIncome', 'childCredit'];
  var exampleCursor = 0;

  function $(id) { return document.getElementById(id); }

  function won(v) {
    var num = Math.round(v || 0);
    var sign = num < 0 ? '-' : '';
    return sign + Math.abs(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function man(v) {
    var n = Math.round((v || 0) / 10000);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원';
  }

  function digits(v) { return String(v || '').replace(/[^0-9]/g, ''); }

  function cache() {
    ['income', 'children', 'assets', 'timing', 'extraIncome', 'childCredit', 'incomeNote', 'assetsNote',
      'incomeLabel', 'rowIncomeLabel', 'childrenField', 'childCreditField', 'extraSummary',
      'resultBadge', 'totalAmount', 'totalSub', 'statEitc', 'statCtc', 'statPhase', 'statAsset',
      'rowIncome', 'rowTotalIncome', 'rowTotalIncomeWrap', 'rowEitcRaw', 'rowEitcAsset', 'rowEitcAssetWrap',
      'rowEitcMin', 'rowEitcMinWrap', 'rowEitcRate', 'rowEitcRateWrap', 'rowEitcPaid',
      'rowCtcPer', 'rowCtcPerWrap', 'rowCtcRaw', 'rowCtcRawWrap', 'rowCtcCount', 'rowCtcAsset',
      'rowCtcAssetWrap', 'rowCtcCredit', 'rowCtcCreditWrap', 'rowTotal', 'resultNote',
      'phaseHint', 'phaseBar', 'segInc', 'segFlat', 'segDec', 'phaseMarker', 'phaseAxis', 'phaseNote',
      'typeBody', 'checkBody', 'checkNote', 'nowBig', 'nowBody', 'nextBig', 'nextBody', 'nextStrip',
      'nowBox', 'nextBox', 'appVersion', 'extraBox'].forEach(function (id) { el[id] = $(id); });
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
      if (!M.RULES.types[state.type]) state.type = 'solo';
      if (!M.RULES.rates[state.timing]) state.timing = 'regular';
    } catch (e) { /* 저장소 접근 불가 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  function fillInputs() {
    NUMBER_FIELDS.forEach(function (k) {
      el[k].value = state[k] ? Number(state[k]).toLocaleString('en-US') : '';
    });
    el.children.value = String(state.children || '0');
    el.timing.value = state.timing;
    setType(state.type, true);
  }

  function setType(type, silent) {
    state.type = M.RULES.types[type] ? type : 'solo';
    var chips = document.querySelectorAll('.chip[data-type]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-type') === state.type ? 'true' : 'false');
    }
    if (!silent) { save(); render(); }
  }

  function readInputs() {
    NUMBER_FIELDS.forEach(function (k) { state[k] = digits(el[k].value); });
    state.children = el.children.value;
    state.timing = el.timing.value;
  }

  function payload() {
    var solo = state.type === 'solo';
    return {
      type: state.type,
      income: state.income,
      children: solo ? 0 : Number(state.children || 0),
      assets: state.assets,
      timing: state.timing,
      extraIncome: state.extraIncome,
      childCredit: solo ? 0 : state.childCredit
    };
  }

  function setRow(wrapId, show) {
    if (el[wrapId]) el[wrapId].hidden = !show;
  }

  function render() {
    var r = M.compute(payload());
    var t = M.RULES.types[r.type];
    var hasIncome = r.income > 0;
    var dual = r.type === 'dual_earner';
    var solo = r.type === 'solo';

    /* 가구유형별 라벨·입력칸 */
    if (el.incomeLabel) el.incomeLabel.textContent = dual ? '총급여액 등 (부부합산)' : '총급여액 등';
    if (el.rowIncomeLabel) el.rowIncomeLabel.textContent = dual ? '부부합산 총급여액 등' : '총급여액 등';
    if (el.childrenField) el.childrenField.hidden = solo;
    if (el.childCreditField) el.childCreditField.hidden = solo;
    if (el.extraSummary) el.extraSummary.textContent = solo
      ? '이자·배당·연금·기타소득 넣기 (자격 판정)'
      : '이자·배당·연금 소득과 자녀세액공제 넣기 (자격 판정·차감)';

    /* 배지 */
    if (!hasIncome) {
      el.resultBadge.textContent = '입력 전';
      el.resultBadge.className = 'result-badge';
    } else if (!r.eligible) {
      el.resultBadge.textContent = '지급 대상 아님';
      el.resultBadge.className = 'result-badge is-no';
    } else if (r.assetCut || r.timing !== 'regular') {
      el.resultBadge.textContent = '지급 가능 · 감액';
      el.resultBadge.className = 'result-badge is-warn';
    } else {
      el.resultBadge.textContent = '지급 가능';
      el.resultBadge.className = 'result-badge is-ok';
    }

    el.statEitc.textContent = won(r.eitc.paid);
    el.statCtc.textContent = won(r.ctc.paid);
    el.statPhase.textContent = hasIncome ? r.phaseLabel.replace('구간', '') : '—';
    el.statAsset.textContent = r.assetCut ? '50%' : (r.assets >= M.RULES.assets.limit ? '대상 제외' : (hasIncome ? '없음' : '—'));

    el.rowIncome.textContent = won(r.income);
    el.rowTotalIncome.textContent = won(r.totalIncome);
    setRow('rowTotalIncomeWrap', r.extraIncome > 0);

    el.rowEitcRaw.textContent = hasIncome ? won(r.eitc.raw) : '—';
    el.rowEitcAsset.textContent = '−' + won(r.eitc.raw - r.eitc.afterAssets);
    setRow('rowEitcAssetWrap', r.assetCut && r.eitc.raw > 0);
    el.rowEitcMin.textContent = r.eitc.minApplied ? '+' + won(r.eitc.afterMin - r.eitc.afterAssets) : '해당 없음';
    setRow('rowEitcMinWrap', r.eitc.minApplied);
    el.rowEitcRate.textContent = Math.round(r.rate * 100) + '%';
    setRow('rowEitcRateWrap', r.rate !== 1);
    el.rowEitcPaid.textContent = won(r.eitc.paid);

    var showCtc = r.ctc.applies && r.children > 0;
    el.rowCtcPer.textContent = won(r.ctc.perChild);
    setRow('rowCtcPerWrap', showCtc);
    el.rowCtcCount.textContent = '×' + r.children + '명';
    el.rowCtcRaw.textContent = won(r.ctc.raw);
    setRow('rowCtcRawWrap', showCtc);
    el.rowCtcAsset.textContent = won(r.ctc.afterAssets);
    setRow('rowCtcAssetWrap', showCtc && r.assetCut);
    el.rowCtcCredit.textContent = '−' + won(r.ctc.afterAssets - r.ctc.afterCredit);
    setRow('rowCtcCreditWrap', showCtc && r.childCredit > 0);
    el.rowTotal.textContent = won(r.total);

    if (!hasIncome) {
      el.totalAmount.textContent = '0원';
      el.totalSub.textContent = '가구유형과 총급여액 등을 넣으면 바로 계산합니다.';
      el.resultNote.textContent = '산정표는 소득을 10만원 구간으로 나눠 그 구간에서 가장 큰 값을 적습니다. 국세청 모의계산과 같은 방식입니다.';
    } else if (!r.eligible) {
      el.totalAmount.textContent = '0원';
      el.totalSub.innerHTML = r.incomeOk === false
        ? '총소득 ' + won(r.totalIncome) + '이 ' + t.label + ' 기준 ' + man(t.incomeLimit) + '을 넘어 대상이 아닙니다.'
        : '가구원 재산 ' + won(r.assets) + '이 2억 4,000만원 이상이라 대상이 아닙니다.';
      el.resultNote.textContent = '요건을 하나라도 넘으면 신청해도 지급되지 않습니다. 아래 요건 판정에서 어긋난 항목을 확인하세요.';
    } else {
      el.totalAmount.textContent = won(r.total);
      var parts = ['근로장려금 ' + won(r.eitc.paid)];
      if (showCtc) parts.push('자녀장려금 ' + won(r.ctc.paid));
      el.totalSub.innerHTML = r.typeLabel + ' · ' + parts.join(' + ') + (r.timing === 'semi' ? ' <b>(35% 선지급분)</b>' : '');
      el.resultNote.innerHTML = r.timing === 'semi'
        ? '상반기분 35%만 먼저 받는 금액입니다. 하반기 신청 뒤 6월에 나머지를 정산하므로 연간으로는 <b>' + won(r.total / 0.35) + '</b>입니다.'
        : '산정표는 소득을 10만원 구간으로 나눠 그 구간에서 가장 큰 값을 적습니다. 국세청 심사 결과에 따라 금융재산 확인으로 달라질 수 있습니다.';
    }

    renderPhase(r);
    renderChecks(r);
    renderNext(r);
  }

  function renderPhase(r) {
    var t = M.RULES.types[r.type];
    var inc = t.phaseInEnd;
    var flat = t.flatEnd - t.phaseInEnd;
    var dec = t.incomeLimit - t.flatEnd;
    el.segInc.style.flexGrow = String(inc);
    el.segFlat.style.flexGrow = String(flat);
    el.segDec.style.flexGrow = String(dec);
    var pos = Math.max(0, Math.min(100, (r.income / t.incomeLimit) * 100));
    el.phaseMarker.style.left = pos + '%';
    el.phaseMarker.hidden = r.income <= 0;
    el.phaseHint.textContent = r.typeLabel + ' 기준';
    el.phaseAxis.textContent = '0 · ' + man(inc) + ' · ' + man(t.flatEnd) + ' · ' + man(t.incomeLimit);
    el.segFlat.querySelector('i').textContent = '평탄';

    var rows = el.typeBody.querySelectorAll('tr[data-kind]');
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.toggle('is-mine', rows[i].getAttribute('data-kind') === r.type);
    }

    if (r.income <= 0) {
      el.phaseNote.textContent = '내 구간과 경계까지 남은 금액을 보여 줍니다.';
      return;
    }
    if (r.phase === 'out') {
      el.phaseNote.innerHTML = '총급여액 등 ' + won(r.income) + '이 상한 ' + man(t.incomeLimit) + '을 넘어 구간이 없습니다. 소득이 이보다 적었던 해가 있다면 그 해 것으로 신청할 수 있습니다.';
      return;
    }
    if (r.phase === 'increase') {
      var toFlat = t.phaseInEnd - r.income;
      el.phaseNote.innerHTML = '<b>점증구간</b>입니다. 소득이 늘면 장려금도 함께 늘어납니다. ' + won(toFlat)
        + '을 더 벌면 평탄구간에 들어 최대 ' + man(t.max) + '이 됩니다.';
      return;
    }
    if (r.phase === 'flat') {
      var toDec = t.flatEnd - r.income;
      el.phaseNote.innerHTML = '<b>평탄구간</b>입니다. 지금은 최대 ' + man(t.max) + '을 받습니다. ' + won(toDec)
        + '을 더 벌면 점감구간으로 넘어가기 시작합니다.';
      return;
    }
    var drop = M.earnTable(r.type, r.income) - M.earnTable(r.type, r.income + 1000000);
    var toZero = t.incomeLimit - r.income;
    el.phaseNote.innerHTML = '<b>점감구간</b>입니다. 100만원을 더 벌면 장려금이 ' + won(drop)
      + ' 줄고, ' + won(toZero) + '을 더 벌면 0원이 됩니다.';
  }

  function renderChecks(r) {
    var rows = r.checks.map(function (c) {
      var cls = c.ok === true ? 'badge-full' : c.ok === 'warn' ? 'badge-warn' : 'badge-period';
      var txt = c.ok === true ? '통과' : c.ok === 'warn' ? '확인' : c.ok === 'none' ? '해당 없음' : '불가';
      return '<tr' + (c.ok === false ? ' class="is-fail"' : '') + '>'
        + '<td>' + c.name + '<span class="basis">' + c.detail + '</span></td>'
        + '<td><span class="badge ' + cls + '">' + txt + '</span></td>'
        + '</tr>';
    });
    el.checkBody.innerHTML = rows.join('');
    if (!r.eligible && r.income > 0) {
      el.checkNote.innerHTML = '지금 입력값으로는 지급 대상이 아닙니다. 소득이 기준을 넘었다면 <b>신청하지 못하는 것</b>이고, 재산이 넘었다면 부채를 빼지 않은 합계라 실제와 다를 수 있으니 홈택스 안내문을 확인하세요.';
    } else {
      el.checkNote.innerHTML = '전문직 사업자(변호사·회계사·세무사·의사 등)와 그 배우자, 계속 근무 중인 상용근로자로서 월 평균 근로소득 500만원 이상인 사람과 그 배우자는 신청할 수 없습니다.';
    }
  }

  function renderNext(r) {
    var hasIncome = r.income > 0;
    el.nowBig.textContent = hasIncome ? won(r.total) : '0원';
    el.nextBig.textContent = hasIncome ? won(r.next.paid) : '0원';
    el.nowBody.textContent = hasIncome
      ? '근로장려금 ' + won(r.eitc.paid) + ' + 자녀장려금 ' + won(r.ctc.paid)
      : '현행 산정표로 계산한 금액입니다.';
    el.nextBody.textContent = hasIncome
      ? '근로장려금 ' + won(r.next.eitcPaid) + ' + 자녀장려금 ' + won(r.ctc.paid) + ' (개정안 기준)'
      : '같은 소득을 개정 기준에 넣은 값입니다.';
    el.nowBox.classList.remove('is-best');
    el.nextBox.classList.remove('is-best');

    if (!hasIncome) {
      el.nextStrip.textContent = '가구유형과 소득을 넣으면 두 금액의 차이를 보여 줍니다.';
      return;
    }
    if (r.next.diff > 0) {
      el.nextBox.classList.add('is-best');
      if (!r.eligible && r.next.paid > 0) {
        el.nextStrip.innerHTML = '지금은 기준을 넘어 0원이지만, 2027년 귀속부터는 소득요건이 ' + man(r.next.incomeLimit)
          + '으로 넓어져 <b>' + won(r.next.paid) + '</b>을 받을 수 있습니다.';
      } else {
        el.nextStrip.innerHTML = '같은 소득이라면 2027년 귀속분부터 <b>' + won(r.next.diff) + '</b> 더 받습니다.';
      }
    } else if (r.next.diff === 0) {
      el.nextStrip.innerHTML = '이 소득에서는 두 기준의 금액이 같습니다.';
    } else {
      el.nextStrip.innerHTML = '개정 기준으로는 ' + won(-r.next.diff) + ' 줄어듭니다. 소득요건이 넓어지면서 구간 경계가 옮겨간 경우입니다.';
    }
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
    ['children', 'timing'].forEach(function (k) {
      el[k].addEventListener('change', function () { readInputs(); save(); render(); });
    });
    var chips = document.querySelectorAll('.chip[data-type]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        setType(this.getAttribute('data-type'));
      });
    }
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
      Object.keys(state).forEach(function (k) {
        if (k === 'type') state[k] = 'solo';
        else if (k === 'timing') state[k] = 'regular';
        else if (k === 'children') state[k] = '0';
        else state[k] = '';
      });
      fillInputs();
      save();
      render();
      el.income.focus();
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
