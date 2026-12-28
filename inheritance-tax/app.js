/*!
 * app.js — 상속세·공제 계산기 화면
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var C = window.InheritanceTaxCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'ihx.state.v1';
  var THEME_KEY = 'ihx.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n)); }

  /** 3억 5,000만원 · 2,400만원 · 85만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
    if (n === 0) return '0원';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man >= 10000) { eok += 1; man = 0; }
      if (man === 0) return sign + eok + '억원';
      return sign + eok + '억 ' + nf.format(man) + '만원';
    }
    if (n >= 10000) {
      var m = Math.round(n / 10000);
      if (m >= 10000) return sign + '1억원';
      return sign + nf.format(m) + '만원';
    }
    return sign + nf.format(n) + '원';
  }

  /** 결과 카드의 큰 숫자: {main, unit} */
  function amountParts(v) {
    var n = Math.round(Math.abs(v));
    if (n === 0) return { main: '0', unit: '원' };
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return { main: eok + '억', unit: '원' };
      if (man >= 10000) return { main: (eok + 1) + '억', unit: '원' };
      return { main: eok + '억 ' + nf.format(man), unit: '만원' };
    }
    if (n >= 10000) {
      var m = Math.round(n / 10000);
      if (m >= 10000) return { main: '1', unit: '억원' };
      return { main: nf.format(m), unit: '만원' };
    }
    return { main: nf.format(n), unit: '원' };
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function moneyValue(v) { var d = digitsOf(v); return d ? (parseInt(d, 10) || 0) : 0; }
  function moneyText(n) { return nf.format(Math.round(n || 0)); }
  function pct1(v) {
    if (!isFinite(v)) return '—';
    return (Math.round(v * 1000) / 10).toFixed(1) + '%';
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    realEstate: 1000000000,
    financial: 300000000,
    other: 0,
    debt: 0,
    funeralMode: 'basic',
    funeralDirect: 0,
    funeralBurial: 0,
    gifts: 0,
    giftTaxPaid: 0,
    hasSpouse: true,
    children: 2,
    minors: 0,
    minorYears: 10,
    elders: 0,
    disabled: 0,
    disabledYears: 20,
    parents: 0
  };

  var MONEY_KEYS = ['realEstate', 'financial', 'other', 'debt', 'funeralDirect', 'funeralBurial', 'gifts', 'giftTaxPaid'];

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    MONEY_KEYS.forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = clamp(Math.round(v), 0, C.LIMITS.debt.max);
    });
    if (raw.funeralMode === 'actual' || raw.funeralMode === 'basic') state.funeralMode = raw.funeralMode;
    if (typeof raw.hasSpouse === 'boolean') state.hasSpouse = raw.hasSpouse;
    if (isFinite(parseFloat(raw.children))) state.children = clamp(Math.round(parseFloat(raw.children)), 0, C.LIMITS.children.max);
    if (isFinite(parseFloat(raw.minors))) state.minors = clamp(Math.round(parseFloat(raw.minors)), 0, C.LIMITS.minors.max);
    if (isFinite(parseFloat(raw.minorYears))) state.minorYears = clamp(Math.round(parseFloat(raw.minorYears)), C.LIMITS.minorYears.min, C.LIMITS.minorYears.max);
    if (isFinite(parseFloat(raw.elders))) state.elders = clamp(Math.round(parseFloat(raw.elders)), 0, C.LIMITS.elders.max);
    if (isFinite(parseFloat(raw.disabled))) state.disabled = clamp(Math.round(parseFloat(raw.disabled)), 0, C.LIMITS.disabled.max);
    if (isFinite(parseFloat(raw.disabledYears))) state.disabledYears = clamp(Math.round(parseFloat(raw.disabledYears)), C.LIMITS.disabledYears.min, C.LIMITS.disabledYears.max);
    if (isFinite(parseFloat(raw.parents))) state.parents = clamp(Math.round(parseFloat(raw.parents)), 0, C.LIMITS.parents.max);
    if (state.minors > state.children) state.minors = state.children;
  }

  function saveNow() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 180);
  }

  /* 탭을 닫거나 새로고침할 때 마지막 입력까지 남깁니다. */
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') saveNow();
  });

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.moneyInputs = $$('[data-money-key]');
    el.texts = { realEstate: $('#estateRealText'), financial: $('#estateFinancialText') };
    el.funeralFields = $('#funeralFields');
    el.funeralHelp = $('#funeralHelp');
    el.childrenOut = $('#childrenOut');
    el.childrenMinus = $('#childrenMinus');
    el.childrenPlus = $('#childrenPlus');
    el.minorsOut = $('#minorsOut');
    el.minorsMinus = $('#minorsMinus');
    el.minorsPlus = $('#minorsPlus');
    el.minorYears = $('#minorYears');
    el.minorHelp = $('#minorHelp');
    el.eldersOut = $('#eldersOut');
    el.eldersMinus = $('#eldersMinus');
    el.eldersPlus = $('#eldersPlus');
    el.disabledOut = $('#disabledOut');
    el.disabledMinus = $('#disabledMinus');
    el.disabledPlus = $('#disabledPlus');
    el.disabledYears = $('#disabledYears');
    el.disabledYearsField = $('#disabledYearsField');
    el.personalBadge = $('#personalBadge');
    el.giftBadge = $('#giftBadge');
    el.spouseHelp = $('#spouseHelp');

    el.resultLabel = $('#resultLabel');
    el.resultMain = $('#resultMain');
    el.resultUnit = $('#resultUnit');
    el.resultSub = $('#resultSub');
    el.resultBadge = $('#resultBadge');
    el.statValue = $('#statValue');
    el.statDeduction = $('#statDeduction');
    el.statBase = $('#statBase');
    el.statGrossTax = $('#statGrossTax');
    el.flowRows = $('#flowRows');
    el.taxRows = $('#taxRows');
    el.taxNote = $('#taxNote');
    el.insight = $('#insight');
    el.shareBtn = $('#shareBtn');

    el.zeroHint = $('#zeroHint');
    el.zeroMain = $('#zeroMain');
    el.zeroNote = $('#zeroNote');
    el.zeroTable = $('#zeroTable');
    el.deductionSum = $('#deductionSum');
    el.deductionTable = $('#deductionTable');
    el.capNote = $('#capNote');
    el.scaleTable = $('#scaleTable');
    el.scaleNote = $('#scaleNote');

    el.sticky = $('#stickyResult');
    el.stickyDue = $('#stickyDue');
    el.stickyLimit = $('#stickyLimit');

    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.toast = $('#toast');
    el.appVersion = $('#appVersion');
    el.dataDate = $('#dataDate');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
  }

  function inputs() {
    return {
      realEstate: state.realEstate,
      financial: state.financial,
      other: state.other,
      debt: state.debt,
      funeralMode: state.funeralMode,
      funeralDirect: state.funeralDirect,
      funeralBurial: state.funeralBurial,
      gifts: state.gifts,
      giftTaxPaid: state.giftTaxPaid,
      hasSpouse: state.hasSpouse,
      children: state.children,
      minors: state.minors,
      minorYears: state.minorYears,
      elders: state.elders,
      disabled: state.disabled,
      disabledYears: state.disabledYears,
      parents: state.parents
    };
  }

  function setSegment(name, value) {
    var seg = $('.segmented[data-segment="' + name + '"]');
    if (!seg) return;
    $$('button', seg).forEach(function (b) {
      var on = b.getAttribute('data-value') === String(value);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function syncForm() {
    setSegment('funeralMode', state.funeralMode);
    setSegment('spouse', state.hasSpouse ? 'yes' : 'no');

    el.moneyInputs.forEach(function (input) {
      var key = input.getAttribute('data-money-key');
      if (document.activeElement !== input) input.value = moneyText(state[key]);
    });
    el.texts.realEstate.textContent = wonShort(state.realEstate);
    el.texts.financial.textContent = wonShort(state.financial);

    el.funeralFields.hidden = state.funeralMode !== 'actual';

    el.childrenOut.textContent = state.children + '명';
    el.childrenMinus.disabled = state.children <= 0;
    el.childrenPlus.disabled = state.children >= C.LIMITS.children.max;

    el.minorsOut.textContent = state.minors + '명';
    el.minorsMinus.disabled = state.minors <= 0;
    el.minorsPlus.disabled = state.minors >= state.children;

    el.eldersOut.textContent = state.elders + '명';
    el.eldersMinus.disabled = state.elders <= 0;
    el.eldersPlus.disabled = state.elders >= C.LIMITS.elders.max;

    el.disabledOut.textContent = state.disabled + '명';
    el.disabledMinus.disabled = state.disabled <= 0;
    el.disabledPlus.disabled = state.disabled >= C.LIMITS.disabled.max;
    el.disabledYearsField.hidden = state.disabled <= 0;

    if (document.activeElement !== el.minorYears) el.minorYears.value = String(state.minorYears);
    if (document.activeElement !== el.disabledYears) el.disabledYears.value = String(state.disabledYears);

    el.minorHelp.textContent = state.minors > 0
      ? state.minors + '명 × 1천만원 × ' + state.minorYears + '년 = ' + wonShort(state.minors * 10000000 * state.minorYears)
      : '미성년 0명이면 계산에 들어가지 않습니다.';

    var personal = C.deductions(C.normalize(inputs()));
    el.personalBadge.textContent = wonShort(personal.personal);
    el.personalBadge.classList.toggle('is-on', personal.personal > 0);
    el.giftBadge.textContent = state.gifts > 0 ? wonShort(state.gifts) : '0원';
    el.giftBadge.classList.toggle('is-on', state.gifts > 0);

    $$('#parentsChips [data-parents]').forEach(function (b) {
      var on = Number(b.getAttribute('data-parents')) === state.parents;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });

    el.spouseHelp.textContent = !state.hasSpouse
      ? '배우자가 없으면 0원 면제한도가 5억입니다. 배우자를 넣으면 최소 5억이 더 공제됩니다.'
      : (C.isSoleSpouse(C.normalize(inputs()))
        ? '배우자 단독 상속이라 일괄공제 5억 대신 기초 2억 + 인적공제만 적용됩니다.'
        : '배우자가 있으면 최소 5억을 더 공제받습니다. 법정상속분 ' + pct1(C.spouseShare(C.normalize(inputs()))) + ' 수준입니다.');
  }

  /* 금액 입력: 입력 중에는 숫자만, 포커스를 벗어나면 콤마를 붙입니다 */
  function bindMoney(key) {
    var input = $('[data-money-key="' + key + '"]');
    if (!input) return;
    input.addEventListener('focus', function () {
      input.value = digitsOf(state[key]);
      try { input.select(); } catch (e) { /* 선택 불가 환경 무시 */ }
    });
    input.addEventListener('blur', function () { input.value = moneyText(state[key]); });
    input.addEventListener('input', function () {
      state[key] = clamp(moneyValue(input.value), 0, C.LIMITS.debt.max);
      if (key === 'gifts' || key === 'giftTaxPaid') {
        el.giftBadge.textContent = state.gifts > 0 ? wonShort(state.gifts) : '0원';
        el.giftBadge.classList.toggle('is-on', state.gifts > 0);
      }
      syncForm();
      renderResult();
      saveState();
    });
  }

  /* ── 결과 ─────────────────────────────────────────────── */
  function renderResult() {
    var r = C.evaluate(inputs());
    var d = r.deductions;
    var inp = r.input;

    /* 큰 숫자 */
    var parts = amountParts(r.taxDue);
    el.resultMain.textContent = parts.main;
    el.resultUnit.textContent = parts.unit;
    el.resultLabel.textContent = r.taxDue > 0 ? '납부할 상속세' : '내야 할 상속세 없음';

    el.resultBadge.textContent = r.taxDue > 0 ? '실효 ' + pct1(r.effectiveRate) : '0원';
    el.resultBadge.setAttribute('data-tier', r.taxDue <= 0 ? '1' : (r.bracketRate >= 0.4 ? '5' : (r.bracketRate >= 0.3 ? '4' : (r.bracketRate >= 0.2 ? '3' : '2'))));

    var sub = ['상속재산 ' + wonShort(d.grossEstate),
      '배우자 ' + (inp.hasSpouse ? '있음' : '없음'),
      '자녀 ' + inp.children + '명'];
    if (inp.gifts > 0) sub.push('사전증여 ' + wonShort(inp.gifts));
    if (inp.debt > 0) sub.push('채무 ' + wonShort(inp.debt));
    el.resultSub.textContent = sub.join(' · ');

    el.statValue.textContent = wonShort(d.successionValue);
    el.statDeduction.textContent = wonShort(r.deductionTotal);
    el.statBase.textContent = wonShort(r.taxBase);
    el.statGrossTax.textContent = wonShort(r.grossTax);

    /* 과세표준까지 */
    var flow = [
      ['총 상속재산', wonShort(d.grossEstate)],
      ['+ 10년 내 사전증여', inp.gifts > 0 ? '+' + wonShort(inp.gifts) : '0원'],
      ['− 채무·장례비', '−' + wonShort(inp.debt + d.funeral)]
    ];
    el.flowRows.innerHTML = flow.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('') +
      '<div class="cap-row is-min"><span>= 과세가액</span><b>' + wonShort(d.successionValue) + '</b></div>' +
      '<div class="cap-row"><span>− 상속공제</span><b>−' + wonShort(r.deductionTotal) + '</b></div>' +
      '<div class="cap-row is-min"><span>= 과세표준</span><b>' + wonShort(r.taxBase) + '</b></div>';

    /* 세액 */
    var taxRows = [
      [r.taxBase > 0 ? '산출세액 <small>' + r.bracketLabel + '</small>' : '산출세액', wonShort(r.grossTax)]
    ];
    if (r.giftTaxCredit > 0) taxRows.push(['− 기납부 증여세', '−' + wonShort(r.giftTaxCredit)]);
    taxRows.push(['신고세액공제 3%', r.filingCredit > 0 ? '−' + wonShort(r.filingCredit) : '0원']);
    el.taxRows.innerHTML = taxRows.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('') +
      '<div class="cap-row is-min"><span>= 납부할 상속세</span><b>' + wonShort(r.taxDue) + '</b></div>';

    el.taxNote.textContent = r.taxBase > 0
      ? '과세표준 ' + wonShort(r.taxBase) + ' × ' + Math.round(r.bracketRate * 100) + '% − 누진공제 ' + wonShort(r.progressive) + ' = 산출세액 ' + wonShort(r.grossTax) +
        '. 기납부 증여세를 뺀 금액의 3%를 신고세액공제로 뺍니다(제69조).'
      : '과세표준이 0원이라 산출세액이 없습니다.';

    renderInsight(r);
    renderZero(r);
    renderDeductions(r);
    renderScale(r);
    renderSticky(r);
  }

  function renderInsight(r) {
    var d = r.deductions;
    var inp = r.input;
    var notes = [];
    var warn = false;

    if (d.grossEstate <= 0 && inp.gifts <= 0) {
      notes.push('상속재산을 입력하면 납부할 상속세와 0원 면제한도가 바로 계산됩니다.');
      warn = true;
    } else if (r.taxDue <= 0) {
      notes.push('<strong>상속세 0원</strong>입니다. 공제가 과세가액 ' + wonShort(d.successionValue) +
        '을 모두 덮었습니다. 총 상속재산 ' + wonShort(r.zeroLimit) + '까지는 세금이 나오지 않습니다.');
      if (r.headroom > 0) notes.push('지금 재산에서 <strong>' + wonShort(r.headroom) + '</strong> 여유가 남았습니다.');
      if (d.capApplied) {
        notes.push('공제는 과세가액 ' + wonShort(d.successionValue) + '까지만 적용됩니다(제24조).');
      }
    } else {
      notes.push('과세표준 <strong>' + wonShort(r.taxBase) + '</strong>에 ' + Math.round(r.bracketRate * 100) + '% 구간이 적용돼 산출세액 ' +
        wonShort(r.grossTax) + ', 신고세액공제 3%(' + wonShort(r.filingCredit) + ')를 빼면 <strong>' + wonShort(r.taxDue) + '</strong>입니다.');
      if (r.headroom < 0) {
        notes.push('0원이 되는 한도(' + wonShort(r.zeroLimit) + ')를 <strong>' + wonShort(-r.headroom) + '</strong> 넘었습니다.');
      }
      var cmp = C.spouseCompare(inp);
      var withSp = cmp[0], withoutSp = cmp[1];
      if (inp.hasSpouse && withSp.taxDue < withoutSp.taxDue) {
        notes.push('배우자공제 덕분에 배우자가 없을 때(' + wonShort(withoutSp.taxDue) + ')보다 <strong>' + wonShort(withoutSp.taxDue - withSp.taxDue) + '</strong> 적습니다.');
      } else if (!inp.hasSpouse) {
        notes.push('배우자가 있다면 배우자공제 5억이 더해져 세금이 ' + wonShort(withoutSp.taxDue - withSp.taxDue) + ' 줄어듭니다(법정상속분대로 상속할 때).');
      }
    }

    if (d.soleSpouse) {
      warn = true;
      notes.push('<strong>배우자 단독 상속</strong>이라 일괄공제 5억을 받지 못하고, 기초 2억 + 인적공제만 적용됐습니다.');
    }
    if (d.capApplied && r.taxDue > 0) {
      notes.push('공제 합계 ' + wonShort(d.rawTotal) + '이 공제한도 ' + wonShort(d.cap) + '을 넘어 <strong>' + wonShort(d.total) + '</strong>만 적용됐습니다(사전증여분에는 공제가 미치지 않음 · 제24조).');
    }
    if (inp.gifts > 0) {
      notes.push('10년 내 사전증여 ' + wonShort(inp.gifts) + '이 상속재산에 합산됐습니다. 그때 낸 증여세 ' + wonShort(inp.giftTaxPaid) + '은 산출세액에서 뺐습니다(제28조).');
    }
    if (inp.funeralMode === 'actual') {
      notes.push('장례비는 실제 지출 ' + wonShort(inp.funeralDirect + inp.funeralBurial) + ' 중 법정 한도 안의 <strong>' + wonShort(d.funeral) + '</strong>이 반영됐습니다.');
    }

    el.insight.innerHTML = notes.join(' ');
    el.insight.classList.toggle('is-warn', warn);
    el.insight.classList.toggle('is-ok', !warn && r.taxDue <= 0 && d.grossEstate > 0);
  }

  function renderZero(r) {
    el.zeroMain.innerHTML = '총 상속재산 <strong>' + wonShort(r.zeroLimit) + '</strong>까지 상속세 0원';
    el.zeroHint.textContent = '배우자 ' + (r.input.hasSpouse ? '있음' : '없음') + ' 표준 ' + wonShort(r.standardLimit);

    var bits = ['채무·사전증여·가족 구성을 지금 그대로 두고 재산 규모만 바꾼 값입니다.'];
    if (r.headroom >= 0) {
      bits.push('지금 재산 ' + wonShort(r.deductions.grossEstate) + '에서 ' + wonShort(r.headroom) + ' 남았습니다.');
    } else {
      bits.push('지금 재산 ' + wonShort(r.deductions.grossEstate) + '이 한도를 ' + wonShort(-r.headroom) + ' 넘어 세금이 붙습니다.');
    }
    if (r.standardLimit !== r.zeroLimit) {
      bits.push('부채·사전증여가 없는 표준 가정에서는 ' + (r.input.hasSpouse ? '10억(일괄 5억 + 배우자 최소 5억)' : '5억(일괄공제)') + '입니다.');
    }
    el.zeroNote.textContent = bits.join(' ');

    var rows = C.spouseCompare(r.input);
    el.zeroTable.tBodies[0].innerHTML = rows.map(function (row) {
      var current = row.hasSpouse === r.input.hasSpouse;
      return '<tr' + (current ? ' class="is-base"' : '') + '>' +
        '<th scope="row">' + row.label + (current ? ' <small>지금</small>' : '') + '</th>' +
        '<td>' + wonShort(row.taxDue) + '</td>' +
        '<td>' + wonShort(row.zeroLimit) + '</td></tr>';
    }).join('');
  }

  function renderDeductions(r) {
    var rows = C.deductionRows(r.input);
    el.deductionSum.textContent = wonShort(r.deductionTotal);
    if (!rows.length) {
      el.deductionTable.tBodies[0].innerHTML = '<tr><td colspan="2">적용되는 공제가 없습니다.</td></tr>';
      el.capNote.textContent = '';
      return;
    }
    var html = rows.map(function (row) {
      return '<tr><th scope="row">' + row.label + '<small>' + row.note + '</small></th><td>' + wonShort(row.amount) + '</td></tr>';
    }).join('');
    html += '<tr class="is-total"><th scope="row">합계</th><td>' + wonShort(r.deductionTotal) + '</td></tr>';
    el.deductionTable.tBodies[0].innerHTML = html;

    if (r.deductions.capApplied) {
      el.capNote.innerHTML = '<strong>공제한도 적용:</strong> 공제 합계 ' + wonShort(r.deductions.rawTotal) +
        '이 한도 ' + wonShort(r.deductions.cap) + '을 넘어 ' + wonShort(r.deductionTotal) + '만 반영했습니다. ' +
        '공제한도는 과세가액에서 사전증여 과세표준을 뺀 금액입니다(제24조).';
    } else {
      el.capNote.innerHTML = '공제한도 ' + wonShort(r.deductions.cap) + ' 안에서 모두 적용됐습니다. ' +
        '공제한도는 과세가액' + (r.deductions.successionValue > 500000000 && r.input.gifts > 0
          ? '에서 사전증여분을 뺀 금액(증여재산공제는 빼지 않아 세금이 조금 많게 나올 수 있음)'
          : '') + '입니다(제24조).';
    }
  }

  function renderScale(r) {
    var rows = C.scaleTable(r.input);
    el.scaleTable.tBodies[0].innerHTML = rows.map(function (row) {
      return '<tr' + (row.isCurrent ? ' class="is-base"' : '') + '>' +
        '<th scope="row">' + wonShort(row.estate) + (row.isCurrent ? ' <small>지금</small>' : '') + '</th>' +
        '<td>' + (row.taxBase > 0 ? wonShort(row.taxBase) : '0원') + '</td>' +
        '<td>' + wonShort(row.taxDue) + '</td>' +
        '<td>' + (row.estate > 0 ? pct1(row.rate) : '—') + '</td></tr>';
    }).join('');
    el.scaleNote.textContent = r.input.gifts > 0
      ? '사전증여 ' + wonShort(r.input.gifts) + '은 그대로 두고 상속재산만 바꿨습니다. 증여분에는 상속공제가 미치지 않아 작은 구간에서는 세액이 같게 나옵니다.'
      : '금융재산 비중은 지금 입력한 비율을 그대로 두고 재산 규모만 바꾼 값입니다.';
  }

  function renderSticky(r) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyDue.textContent = wonShort(r.taxDue);
    el.stickyLimit.textContent = wonShort(r.zeroLimit);
  }

  function refresh() {
    syncForm();
    renderResult();
    saveState();
  }

  /* ── 공유 ─────────────────────────────────────────────── */
  function shareUrl() {
    var url = (CFG.siteUrl || '').trim();
    if (url && /^https?:\/\//.test(url)) return url.replace(/\/?$/, '/');
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return location.origin + location.pathname;
    }
    return '';
  }

  function shareText() {
    var r = C.evaluate(inputs());
    var d = r.deductions;
    var inp = r.input;
    var lines = [
      '🏛️ 상속세 모의계산 (2026)',
      '· 상속재산 ' + wonShort(d.grossEstate) + ' (부동산 ' + wonShort(inp.realEstate) + ' · 금융 ' + wonShort(inp.financial) + ')',
      '· 배우자 ' + (inp.hasSpouse ? '있음' : '없음') + ' · 자녀 ' + inp.children + '명 · 채무 ' + wonShort(inp.debt),
      '· 과세가액 ' + wonShort(d.successionValue) + ' − 상속공제 ' + wonShort(r.deductionTotal) + ' = 과세표준 ' + wonShort(r.taxBase),
      '· 산출세액 ' + wonShort(r.grossTax) + ' (신고세액공제 3% ' + wonShort(r.filingCredit) + ')',
      '· 납부할 상속세 ' + wonShort(r.taxDue) + ' · 실효세율 ' + pct1(r.effectiveRate),
      '· 상속세 0원 한도 ' + wonShort(r.zeroLimit)
    ];
    if (inp.gifts > 0) lines.splice(3, 0, '· 10년 내 사전증여 ' + wonShort(inp.gifts) + ' 포함');
    var url = shareUrl();
    if (url) lines.push('', '상속세·공제 계산기 → ' + url);
    return lines.join('\n');
  }

  function copyText(text) {
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }

  var toastTimer = null;
  function toast(message) {
    clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  function doShare() {
    copyText(shareText()).then(function () {
      toast('결과를 복사했어요. 붙여넣기 해 보세요.');
    }).catch(function () {
      toast('복사가 막혔어요. 화면을 길게 눌러 복사해 주세요.');
    });
  }

  /* ── 테마 ─────────────────────────────────────────────── */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    el.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    el.themeBtn.setAttribute('aria-label', theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    var meta = $('meta[name="theme-color"]:not([media])');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070c16' : '#eef2f7');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'dark' : 'light');
    el.themeBtn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = $$('.ad-slot');
    var live = [];
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else if (ads.showPlaceholders) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<span>AD · 광고 영역</span>';
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
      encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      live.forEach(function (ins) {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (e) { /* 광고 차단 등 */ }
      });
    };
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '상속세 계산하는 달, 식탁부터';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🧾') + '</span>' +
        '<div class="promo-body">' +
        '<p class="promo-name">' + it.name + '</p>' +
        '<p class="promo-meta">' + (it.tag || '') + '</p>' +
        '</div>' +
        '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
        (it.cta || '쿠팡에서 보기') + '</a></div>';
    }).join('');
  }

  /* ── PWA ──────────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS && !standalone) {
      el.installBtn.hidden = false;
      el.installBtn.addEventListener('click', function () {
        toast('Safari 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 열려요.');
      });
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      el.installBtn.hidden = false;
    });
    el.installBtn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () {
        deferred = null;
        el.installBtn.hidden = true;
      });
    });
    window.addEventListener('appinstalled', function () {
      el.installBtn.hidden = true;
      toast('홈 화면에 추가했어요. 앱처럼 열 수 있습니다.');
    });
    if (standalone) el.installBtn.hidden = true;
  }

  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var hadController = !!navigator.serviceWorker.controller;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              toast('새 버전이 준비됐어요. 새로고침하면 적용됩니다.');
            }
          });
        });
      }).catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController) location.reload();
      });
    });
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  function bindEvents() {
    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button') : null;
        if (!btn || !seg.contains(btn)) return;
        var name = seg.getAttribute('data-segment');
        var value = btn.getAttribute('data-value');
        if (name === 'funeralMode') { state.funeralMode = value === 'actual' ? 'actual' : 'basic'; refresh(); return; }
        if (name === 'spouse') { state.hasSpouse = value === 'yes'; refresh(); return; }
      });
    });

    MONEY_KEYS.forEach(bindMoney);

    $$('.chips [data-amount]').forEach(function (b) {
      b.addEventListener('click', function () {
        var target = b.getAttribute('data-target');
        var key = $('#' + target).getAttribute('data-money-key');
        state[key] = Number(b.getAttribute('data-amount'));
        var input = $('#' + target);
        input.value = moneyText(state[key]);
        if (key === 'realEstate' || key === 'financial') el.texts[key].textContent = wonShort(state[key]);
        renderResult();
        saveState();
      });
    });

    el.childrenMinus.addEventListener('click', function () {
      state.children = clamp(state.children - 1, 0, C.LIMITS.children.max);
      if (state.minors > state.children) state.minors = state.children;
      refresh();
    });
    el.childrenPlus.addEventListener('click', function () {
      state.children = clamp(state.children + 1, 0, C.LIMITS.children.max);
      refresh();
    });
    el.minorsMinus.addEventListener('click', function () {
      state.minors = clamp(state.minors - 1, 0, state.children);
      refresh();
    });
    el.minorsPlus.addEventListener('click', function () {
      state.minors = clamp(state.minors + 1, 0, state.children);
      refresh();
    });
    el.eldersMinus.addEventListener('click', function () {
      state.elders = clamp(state.elders - 1, 0, C.LIMITS.elders.max);
      refresh();
    });
    el.eldersPlus.addEventListener('click', function () {
      state.elders = clamp(state.elders + 1, 0, C.LIMITS.elders.max);
      refresh();
    });
    el.disabledMinus.addEventListener('click', function () {
      state.disabled = clamp(state.disabled - 1, 0, C.LIMITS.disabled.max);
      refresh();
    });
    el.disabledPlus.addEventListener('click', function () {
      state.disabled = clamp(state.disabled + 1, 0, C.LIMITS.disabled.max);
      refresh();
    });

    el.minorYears.addEventListener('input', function () {
      var v = parseFloat(el.minorYears.value);
      state.minorYears = isFinite(v) ? clamp(Math.round(v), C.LIMITS.minorYears.min, C.LIMITS.minorYears.max) : 10;
      syncForm();
      renderResult();
      saveState();
    });
    el.disabledYears.addEventListener('input', function () {
      var v = parseFloat(el.disabledYears.value);
      state.disabledYears = isFinite(v) ? clamp(Math.round(v), C.LIMITS.disabledYears.min, C.LIMITS.disabledYears.max) : 20;
      renderResult();
      saveState();
    });

    $$('#parentsChips [data-parents]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.parents = Number(b.getAttribute('data-parents'));
        refresh();
      });
    });

    el.shareBtn.addEventListener('click', doShare);
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    bindEvents();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();
    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
