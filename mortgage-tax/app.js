/*!
 * app.js — 상태·화면 조립·서비스 워커
 */
(function () {
  'use strict';

  var M = window.MortgageTax;
  var CFG = window.MORTGAGE_CONFIG || { version: '1.0.0', examples: {} };
  var KEY = 'mgt.inputs.v1';
  var el = {};
  var state = {
    household: 'none',
    acquire: 'y2024',
    price: '',
    liveIn: 'true',
    loanAmount: '',
    termYears: '',
    graceMonths: '0',
    annualPrincipal: '',
    fixedRate: 'yes',
    interest: '',
    within3m: 'true',
    debtorOwner: 'true',
    mortgageSet: 'true',
    gross: '',
    dependents: '0',
    subscriptionPaid: '',
    jeonseRepay: '',
    otherDeduction: ''
  };
  var NUMBER_FIELDS = ['price', 'loanAmount', 'termYears', 'graceMonths', 'annualPrincipal', 'interest',
    'gross', 'subscriptionPaid', 'jeonseRepay', 'otherDeduction'];
  var CHECK_FIELDS = ['liveIn', 'within3m', 'debtorOwner', 'mortgageSet'];
  var HOUSEHOLD_LABEL = { none: '무주택 세대주', one: '1주택 세대주', two: '2주택 이상', member: '세대원' };
  var exampleCursor = 0;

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
    var ids = ['acquire', 'capNote', 'price', 'memberBlock', 'liveIn', 'loanAmount', 'termYears',
      'graceMonths', 'annualPrincipal', 'fixedRate', 'interest', 'ngNote', 'within3m', 'debtorOwner',
      'mortgageSet', 'gross', 'dependents', 'subscriptionPaid', 'jeonseRepay', 'otherDeduction',
      'resultTitle', 'eligibleBadge', 'savingAmount', 'savingSub', 'statLimit', 'statDeduction',
      'statMarginal', 'statLeft', 'rowInterest', 'rowLimit', 'rowSubscription', 'rowJeonse',
      'rowMortgage', 'rowIncomeDeduction', 'rowBase', 'baseNote', 'rowIncomeTax', 'rowLocalTax',
      'rowSaving', 'squeezeNote', 'verdictBody', 'verdictHint', 'verdictNote', 'limitBody',
      'ngStrip', 'sumBig', 'sumBody', 'capBig', 'capBody', 'sumStrip', 'sumBox', 'capBox',
      'appVersion', 'loanReqBox'];
    ids.forEach(function (id) { el[id] = $(id); });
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
      if (!HOUSEHOLD_LABEL[state.household]) state.household = 'none';
    } catch (e) { /* 저장소 접근 불가 */ }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  function fillInputs() {
    NUMBER_FIELDS.forEach(function (k) {
      el[k].value = state[k] ? Number(state[k]).toLocaleString('en-US') : '';
    });
    el.acquire.value = state.acquire;
    el.fixedRate.value = state.fixedRate;
    el.dependents.value = String(state.dependents || '0');
    CHECK_FIELDS.forEach(function (k) { el[k].checked = state[k] !== 'false'; });
    setHousehold(state.household, true);
  }

  function setHousehold(household, silent) {
    state.household = HOUSEHOLD_LABEL[household] ? household : 'none';
    var chips = document.querySelectorAll('.chip[data-household]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-household') === state.household ? 'true' : 'false');
    }
    el.memberBlock.hidden = state.household !== 'member';
    if (!silent) { save(); render(); }
  }

  function readInputs() {
    NUMBER_FIELDS.forEach(function (k) { state[k] = digits(el[k].value); });
    state.acquire = el.acquire.value;
    state.fixedRate = el.fixedRate.value;
    state.dependents = el.dependents.value;
    CHECK_FIELDS.forEach(function (k) { state[k] = el[k].checked ? 'true' : 'false'; });
  }

  function payload() {
    return {
      acquire: state.acquire,
      price: state.price,
      household: state.household,
      liveIn: state.liveIn,
      loanAmount: state.loanAmount,
      termYears: state.termYears,
      graceMonths: state.graceMonths,
      annualPrincipal: state.annualPrincipal,
      fixedRate: state.fixedRate,
      interest: state.interest,
      within3m: state.within3m,
      debtorOwner: state.debtorOwner,
      mortgageSet: state.mortgageSet,
      gross: state.gross,
      dependents: Number(state.dependents || 0),
      subscriptionPaid: state.subscriptionPaid,
      jeonseRepay: state.jeonseRepay,
      otherDeduction: state.otherDeduction
    };
  }

  function render() {
    var r = M.compute(payload());
    var capInfo = M.RULES.priceCaps[r.acquire];
    el.capNote.textContent = capInfo.note + (r.price > 0 ? ' · 내 주택 ' + compact(r.price) : '');

    // 비거치식 안내
    if (r.nongraduatedKnown) {
      el.ngNote.innerHTML = '비거치식 기준금액 <b>' + won(r.nongraduatedThreshold) + '</b> 이상 갚아야 인정'
        + (r.graceOk ? '' : ' · 거치기간이 12개월을 넘습니다');
    } else {
      el.ngNote.textContent = '대출금액과 상환기간을 넣으면 비거치식을 자동 판정합니다.';
    }

    // 판정 배지
    var hasFail = r.checks.some(function (c) { return c.ok === false; });
    var hasWarn = r.checks.some(function (c) { return c.ok === 'warn'; });
    if (hasFail) {
      el.eligibleBadge.textContent = '공제 불가';
      el.eligibleBadge.className = 'result-badge is-no';
    } else if (hasWarn || !r.eligible) {
      el.eligibleBadge.textContent = '확인 필요';
      el.eligibleBadge.className = 'result-badge is-warn';
    } else {
      el.eligibleBadge.textContent = '공제 가능';
      el.eligibleBadge.className = 'result-badge is-ok';
    }

    el.statLimit.textContent = won(r.limit);
    el.statDeduction.textContent = won(r.incomeDeduction);
    el.statMarginal.textContent = r.gross > 0 ? pct(r.marginalRate) : '—';
    el.statLeft.textContent = won(r.limitLeft);

    el.rowInterest.textContent = won(r.interest);
    el.rowLimit.textContent = won(r.limit);
    el.rowSubscription.textContent = won(r.subscription.amount);
    el.rowJeonse.textContent = won(r.jeonse.amount);
    el.rowMortgage.textContent = won(r.mortgageDeduction);
    el.rowIncomeDeduction.textContent = won(r.incomeDeduction);
    el.rowBase.textContent = won(r.taxBaseAfter);
    el.rowIncomeTax.textContent = won(r.savingIncomeTax);
    el.rowLocalTax.textContent = won(r.savingLocalTax);
    el.rowSaving.textContent = won(r.savingTotal);

    el.savingAmount.textContent = won(r.savingTotal);
    if (!r.eligible) {
      el.savingAmount.textContent = '0원';
      el.savingSub.innerHTML = hasFail
        ? '요건을 하나 이상 충족하지 못해 이자 전액이 공제 대상이 아닙니다. 아래 <b>공제 요건 판정</b>에서 어긋난 항목을 확인하세요.'
        : '대출 조건과 총급여를 넣으면 바로 계산합니다.';
    } else if (r.incomeDeduction > 0) {
      el.savingSub.innerHTML = '소득공제 ' + won(r.incomeDeduction) + ' × 내 구간 세율 ' + pct(r.marginalRate)
        + ' = 소득세 ' + won(r.savingIncomeTax) + ' + 지방소득세 ' + won(r.savingLocalTax)
        + ' <b>합계 ' + won(r.savingTotal) + '</b>';
    } else {
      el.savingSub.textContent = '총급여를 넣으면 줄어드는 세금을 계산합니다.';
    }

    // 합산 한도
    if (r.squeezed) {
      el.squeezeNote.innerHTML = '이자 ' + won(r.interest) + '이지만 청약·전세대출 공제가 한도를 먼저 써서 <b>'
        + won(r.interest - r.mortgageDeduction) + '</b>은 공제되지 않습니다.';
    } else if (r.subscription.amount > 0 || r.jeonse.amount > 0) {
      el.squeezeNote.innerHTML = '청약·전세대출 공제를 더해도 합계 <b>' + won(r.incomeDeduction) + '</b>으로 한도 '
        + won(r.limit) + ' 안에 들어옵니다.';
    } else if (r.subscription.reason) {
      el.squeezeNote.textContent = r.subscription.reason;
    } else {
      el.squeezeNote.textContent = '청약저축·전세대출 공제를 넣으면 같은 한도에서 나눠 쓰기 때문에 주담대 공제가 줄어듭니다.';
    }

    renderVerdict(r);
    renderLimits(r);
    renderSum(r);
  }

  function compact(v) {
    if (v >= 100000000) {
      var eok = v / 100000000;
      return (Math.round(eok * 100) / 100).toString().replace(/\.0+$/, '') + '억원';
    }
    return Math.round(v / 10000).toLocaleString('en-US') + '만원';
  }

  function renderVerdict(r) {
    var rows = r.checks.map(function (c) {
      var cls = c.ok === true ? 'badge-full' : c.ok === 'warn' ? 'badge-warn' : 'badge-period';
      var txt = c.ok === true ? '통과' : c.ok === 'warn' ? '확인' : '불가';
      return '<tr' + (c.ok === false ? ' class="is-fail"' : '') + '>'
        + '<td>' + c.name + '<span class="basis">' + c.detail + '</span></td>'
        + '<td><span class="badge ' + cls + '">' + txt + '</span></td>'
        + '</tr>';
    });
    el.verdictBody.innerHTML = rows.join('');
    el.verdictHint.textContent = HOUSEHOLD_LABEL[r.household] + ' · 12월 31일 기준';
    el.verdictNote.innerHTML = r.eligible
      ? '모든 요건을 통과했습니다. 이자 ' + won(r.interest) + ' 중 <b>' + won(r.mortgageDeduction) + '</b>이 공제 대상입니다.'
      : '요건 하나만 어긋나도 이자 전액이 공제에서 빠집니다. 특히 12월 31일 현재 2주택이면 그해 이자 전체가 대상이 아닙니다.';
  }

  function renderLimits(r) {
    var rows = el.limitBody.querySelectorAll('tr[data-kind]');
    for (var i = 0; i < rows.length; i++) {
      var mine = r.limit > 0 && rows[i].getAttribute('data-kind') === r.limitKind;
      rows[i].classList.toggle('is-mine', mine);
      var badge = rows[i].querySelector('.badge');
      if (badge) {
        badge.className = 'badge ' + (mine ? 'badge-full' : 'badge-plain');
      }
      var first = rows[i].firstElementChild;
      if (first) {
        var mark = first.querySelector('.basis');
        if (mine && !mark) {
          var span = document.createElement('span');
          span.className = 'basis';
          span.textContent = '내 조건';
          first.appendChild(span);
        } else if (!mine && mark) {
          mark.parentNode.removeChild(mark);
        }
      }
    }
    if (r.nongraduatedKnown) {
      el.ngStrip.innerHTML = '비거치식은 거치기간이 1년 이내이고, 해마다 <b>차입금의 70% ÷ 상환연수</b> 이상 원금을 갚아야 인정됩니다. '
        + '내 대출은 기준금액 <b>' + won(r.nongraduatedThreshold) + '</b>이고 올해 원금상환액은 ' + won(r.annualPrincipal) + '입니다'
        + (r.nongraduated ? ' — 비거치식 요건을 충족합니다.' : ' — 이대로면 비거치식이 아닙니다.');
    } else {
      el.ngStrip.innerHTML = '비거치식은 거치기간이 1년 이내이고, 해마다 <b>차입금의 70% ÷ 상환연수</b> 이상 원금을 갚아야 인정됩니다. 3억원을 30년으로 빌렸다면 매년 700만원 이상 갚아야 합니다.';
    }
  }

  function renderSum(r) {
    var sum = r.incomeDeduction;
    el.sumBig.textContent = won(sum);
    el.capBig.textContent = won(r.limit);
    el.sumBody.textContent = '청약 ' + won(r.subscription.amount) + ' + 전세대출 ' + won(r.jeonse.amount)
      + ' + 주담대 ' + won(r.mortgageDeduction);
    el.capBody.textContent = r.limit > 0
      ? '상환기간 ' + (r.termYears || 0) + '년 · ' + (r.fixed ? '고정금리' : '변동금리') + ' · ' + (r.nongraduated ? '비거치식' : '거치식·기타')
      : '상환기간·금리·상환방식으로 정해진 연간 한도입니다.';
    el.sumBox.classList.remove('is-best');
    el.capBox.classList.remove('is-best');
    if (r.limit <= 0) {
      el.sumStrip.innerHTML = '아직 공제 대상 상환조건이 아닙니다. 상환기간과 상환방식을 확인하세요.';
    } else if (sum > r.limit) {
      el.sumStrip.innerHTML = '합계가 한도를 넘어 <b>' + won(sum - r.limit) + '</b>이 깎입니다.';
    } else if (r.limitLeft > 0) {
      el.capBox.classList.add('is-best');
      el.sumStrip.innerHTML = '한도까지 <b>' + won(r.limitLeft) + '</b> 남았습니다. 이자가 더 있거나 청약·전세대출 공제가 남아 있으면 여기까지 채울 수 있습니다.';
    } else {
      el.capBox.classList.add('is-best');
      el.sumStrip.innerHTML = '한도를 꽉 채웠습니다. 이자가 한도보다 많다면 초과분은 공제되지 않습니다.';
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
    ['acquire', 'fixedRate', 'dependents'].forEach(function (k) {
      el[k].addEventListener('change', function () { readInputs(); save(); render(); });
    });
    CHECK_FIELDS.forEach(function (k) {
      el[k].addEventListener('change', function () { readInputs(); save(); render(); });
    });
    var chips = document.querySelectorAll('.chip[data-household]');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        setHousehold(this.getAttribute('data-household'));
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
        if (k === 'household') state[k] = 'none';
        else if (k === 'acquire') state[k] = 'y2024';
        else if (k === 'fixedRate') state[k] = 'yes';
        else if (k === 'dependents' || k === 'graceMonths') state[k] = '0';
        else if (CHECK_FIELDS.indexOf(k) >= 0) state[k] = 'true';
        else state[k] = '';
      });
      fillInputs();
      save();
      render();
      el.price.focus();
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
