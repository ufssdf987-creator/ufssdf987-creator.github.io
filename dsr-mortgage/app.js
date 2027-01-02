/*!
 * app.js — 스트레스 DSR 대출한도 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var D = window.DsrCalc;
  var CFG = window.APP_CONFIG || {};
  if (!D) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'dsr.state.v1';
  var THEME_KEY = 'dsr.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n)); }

  /** 3억 5,000만원 · 2,400만원 · 85만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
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
  function limitParts(v) {
    var n = Math.round(Math.abs(v));
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man >= 10000) { eok += 1; man = 0; }
      if (man === 0) return { main: eok + '억', unit: '원' };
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
  function moneyValue(v) {
    var d = digitsOf(v);
    if (!d) return 0;
    return parseInt(d, 10) || 0;
  }
  function moneyText(n) { return nf.format(Math.round(n || 0)); }
  function pct1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return (Math.round(v * 10) / 10).toFixed(1) + '%';
  }
  function ppText(v) { return (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toFixed(2) + '%p'; }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    product: 'mortgage',
    region: 'capital',
    rateType: 'variable',
    fixedYears: 5,
    income: 60000000,
    rate: 4.2,
    termYears: 30,
    method: 'equal',
    dsrLimit: 40,
    existingMode: 'month',
    existing: { mortgage: 0, credit: 0, overdraft: 0, auto: 0 }
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    if (raw.product === 'credit' || raw.product === 'mortgage') state.product = raw.product;
    if (raw.region === 'local' || raw.region === 'capital') state.region = raw.region;
    if (D.RATE_TYPE_LABEL[raw.rateType]) state.rateType = raw.rateType;
    if (raw.method === 'principal' || raw.method === 'equal') state.method = raw.method;
    if (raw.existingMode === 'year' || raw.existingMode === 'month') state.existingMode = raw.existingMode;
    if (Number(raw.dsrLimit) === 50) state.dsrLimit = 50;
    ['income', 'rate', 'termYears', 'fixedYears'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    var ex = raw.existing || {};
    D.EXISTING_KINDS.forEach(function (k) {
      var v = parseFloat(ex[k.id]);
      if (isFinite(v) && v >= 0) state.existing[k.id] = clamp(v, 0, D.LIMITS.existing.max);
    });
    state.income = clamp(state.income, D.LIMITS.income.min, D.LIMITS.income.max);
    state.rate = clamp(state.rate, 0, D.LIMITS.rate.max);
    state.termYears = clamp(state.termYears, 1, 50);
    state.fixedYears = clamp(state.fixedYears, 1, state.termYears);
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.income = $('#income');
    el.incomeText = $('#incomeText');
    el.rate = $('#rate');
    el.termSel = $('#termSel');
    el.fixYears = $('#fixYears');
    el.fixYearsWrap = $('#fixYearsWrap');
    el.fixYearsHelp = $('#fixYearsHelp');
    el.rateTypeHelp = $('#rateTypeHelp');
    el.regionField = $('#regionField');
    el.creditHelp = $('#creditHelp');
    el.regionHelp = $('#regionHelp');
    el.existingBox = $('#existingBox');
    el.existingBadge = $('#existingBadge');
    el.exMode = $('.segmented[data-segment="exMode"]');

    el.resultLabel = $('#resultLabel');
    el.limitMain = $('#limitMain');
    el.limitUnit = $('#limitUnit');
    el.limitSub = $('#limitSub');
    el.limitBadge = $('#limitBadge');
    el.judgeRate = $('#judgeRate');
    el.stressFormula = $('#stressFormula');
    el.statMonthly = $('#statMonthly');
    el.statInterest = $('#statInterest');
    el.statTotalInterest = $('#statTotalInterest');
    el.statDsrReal = $('#statDsrReal');
    el.dsrRows = $('#dsrRows');
    el.dsrNote = $('#dsrNote');
    el.insight = $('#insight');
    el.rateTable = $('#rateTable');
    el.scheduleTable = $('#scheduleTable');
    el.shareBtn = $('#shareBtn');

    el.sticky = $('#stickyResult');
    el.stickyLimit = $('#stickyLimit');
    el.stickyMonthly = $('#stickyMonthly');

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

  /* ── 입력값 ───────────────────────────────────────────── */
  function inputs() {
    return {
      product: state.product,
      region: state.region,
      rateType: state.rateType,
      fixedYears: state.fixedYears,
      income: state.income,
      rate: state.rate,
      termYears: state.termYears,
      method: state.method,
      dsrLimit: state.dsrLimit,
      existing: state.existing
    };
  }

  function termOptions() {
    return state.product === 'credit' ? [1, 2, 3, 5, 7, 10] : [10, 15, 20, 25, 30, 35, 40];
  }

  function syncTermSelect() {
    var opts = termOptions();
    if (opts.indexOf(state.termYears) < 0) state.termYears = state.product === 'credit' ? 5 : 30;
    el.termSel.innerHTML = opts.map(function (t) {
      return '<option value="' + t + '"' + (t === state.termYears ? ' selected' : '') + '>' + t + '년</option>';
    }).join('');
  }

  function segmentValue(name) {
    var seg = $('.segmented[data-segment="' + name + '"]');
    if (!seg) return null;
    var active = seg.querySelector('button.is-active');
    return active ? active.getAttribute('data-value') : null;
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
    setSegment('product', state.product);
    setSegment('region', state.region);
    setSegment('rateType', state.rateType);
    setSegment('method', state.method);
    setSegment('dsrLimit', state.dsrLimit);
    setSegment('exMode', state.existingMode);

    if (document.activeElement !== el.income) el.income.value = moneyText(state.income);
    if (document.activeElement !== el.rate) el.rate.value = state.rate.toFixed(2);
    syncTermSelect();

    var showFix = state.product === 'mortgage' && (state.rateType === 'mixed' || state.rateType === 'periodic');
    el.fixYearsWrap.hidden = !showFix;
    if (showFix) {
      if (document.activeElement !== el.fixYears) el.fixYears.value = String(state.fixedYears);
      el.fixYears.setAttribute('max', String(state.termYears));
      el.fixYearsHelp.hidden = false;
      el.fixYearsHelp.textContent = fixYearsHelpText();
    } else {
      el.fixYearsHelp.hidden = true;
    }

    el.regionField.hidden = state.product === 'credit';
    if (el.creditHelp) el.creditHelp.hidden = state.product !== 'credit';
    el.rateTypeHelp.textContent = rateTypeHelpText();
    el.incomeText.textContent = wonShort(state.income);

    $$('.chips [data-income]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-income')) === state.income);
    });
    $$('.chips [data-rate]').forEach(function (b) {
      b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-rate')) - state.rate) < 0.001);
    });

    renderExistingInputs(false);
  }

  function fixYearsHelpText() {
    var s = D.stress({
      product: state.product, region: state.region, rateType: state.rateType,
      termYears: state.termYears, fixedYears: state.fixedYears
    });
    if (!s.typeRatio) {
      return '고정기간이 만기의 70% 이상이면 스트레스 금리를 보지 않습니다(현재 ' + s.basis + ').';
    }
    return s.basis + ' → 적용비율 ' + Math.round(s.typeRatio * 100) + '% · 가산 ' + ppText(s.addOn);
  }

  function rateTypeHelpText() {
    var s = D.stress({
      product: state.product, region: state.region, rateType: state.rateType,
      termYears: state.termYears, fixedYears: state.fixedYears
    });
    if (state.product === 'credit') {
      if (state.rateType === 'fixed') {
        return '신용대출 고정금리는 만기 5년 이상이면 스트레스 금리를 보지 않고, 3~5년은 60%, 3년 미만은 100% 봅니다.';
      }
      return '신용대출 변동금리는 스트레스 금리 1.50%를 100% 봅니다(총 잔액 1억원 초과 시).';
    }
    if (state.rateType === 'fixed') return '순수 고정금리는 스트레스 금리를 보지 않아 같은 소득에서 한도가 가장 큽니다.';
    if (state.rateType === 'variable') return '변동형은 스트레스 금리를 100% 봅니다.';
    return '고정기간(변동주기)이 길수록 스트레스 금리를 덜 봅니다. 현재 ' + s.basis + ' → ' +
      Math.round(s.typeRatio * 100) + '% 적용, 가산 ' + ppText(s.addOn) + '.';
  }

  /* 금액 입력: 입력 중에는 숫자만, 포커스를 벗어나면 콤마를 붙입니다 */
  function bindMoneyField(input, getValue) {
    input.addEventListener('focus', function () {
      input.value = digitsOf(getValue());
    });
    input.addEventListener('blur', function () {
      input.value = moneyText(getValue());
    });
  }

  /* ── 기존 대출 ────────────────────────────────────────── */
  function exInput(kind) { return $('#ex' + kind.charAt(0).toUpperCase() + kind.slice(1)); }

  function renderExistingInputs(force) {
    var annual = 0;
    D.EXISTING_KINDS.forEach(function (k) {
      var input = exInput(k.id);
      if (!input) return;
      var monthly = state.existing[k.id] || 0;
      annual += monthly * 12;
      var shown = state.existingMode === 'year' ? Math.round(monthly * 12) : Math.round(monthly);
      if (force || document.activeElement !== input) input.value = moneyText(shown);
      var hint = input.parentNode.parentNode.querySelector('[data-hint="' + k.id + '"]');
      if (hint) {
        if (monthly <= 0) {
          hint.textContent = state.existingMode === 'year' ? '연간 원리금을 넣어 주세요' : '월 상환액을 넣어 주세요';
        } else if (state.existingMode === 'year') {
          hint.textContent = '월 ' + wonShort(monthly);
        } else {
          hint.textContent = '연 ' + wonShort(monthly * 12);
        }
      }
    });
    el.existingBadge.textContent = annual > 0 ? wonShort(annual) : '0원';
    el.existingBadge.classList.toggle('is-on', annual > 0);
  }

  /* ── 결과 ─────────────────────────────────────────────── */
  function renderResult() {
    var dt = D.evaluate(inputs());
    var s = dt.stress;

    el.resultLabel.textContent = 'DSR ' + dt.dsrLimit + '% 기준 최대 한도';
    var parts = limitParts(dt.limit);
    el.limitMain.textContent = parts.main;
    el.limitUnit.textContent = parts.unit;

    var where = dt.product === 'mortgage'
      ? '주담대 · ' + (dt.region === 'capital' ? '수도권·규제지역' : '지방')
      : '신용대출';
    var sub = [where, '연소득 ' + wonShort(dt.income), dt.termYears + '년', dt.methodLabel, '금리 ' + dt.rate.toFixed(2) + '%'];
    if (dt.existingAnnual > 0) sub.push('기존 대출 연 ' + wonShort(dt.existingAnnual));
    el.limitSub.textContent = sub.join(' · ');

    if (dt.creditExempt) {
      el.limitBadge.textContent = '가산 0%p';
      el.limitBadge.setAttribute('data-tier', '1');
    } else if (dt.appliedAddOn > 0) {
      el.limitBadge.textContent = ppText(dt.appliedAddOn);
      el.limitBadge.setAttribute('data-tier', '3');
    } else {
      el.limitBadge.textContent = '가산 0%p';
      el.limitBadge.setAttribute('data-tier', '1');
    }

    el.judgeRate.textContent = dt.judgeRate.toFixed(2) + '%';
    el.stressFormula.textContent = stressFormula(dt);

    el.statMonthly.innerHTML = dt.limit > 0
      ? won(dt.monthlyPayment) + '원' + (dt.method === 'principal' ? '<span class="mini-mark">부터</span>' : '')
      : '—';
    el.statInterest.textContent = dt.limit > 0 ? won(dt.monthlyInterestFirst) + '원' : '—';
    el.statTotalInterest.textContent = dt.limit > 0 ? wonShort(dt.totalInterest) : '—';
    el.statDsrReal.textContent = pct1(dt.dsrReal);
    el.statDsrReal.style.color = (dt.dsrReal !== null && dt.dsrReal > 40) ? 'var(--hot)' : '';

    var rows = [
      ['연소득', won(dt.income) + '원'],
      ['DSR ' + dt.dsrLimit + '% 한도액', wonShort(dt.dsrAmount)],
      ['기존 대출 연간 원리금', dt.existingAnnual > 0 ? '−' + wonShort(dt.existingAnnual) : '0원'],
      ['신규 대출 여력', wonShort(dt.headroom)],
      ['한도 기준 연간 원리금', wonShort(dt.judgeAnnualService) + ' <small>(' + dt.judgeRate.toFixed(2) + '% 기준)</small>']
    ];
    el.dsrRows.innerHTML = rows.map(function (r) {
      return '<div class="cap-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('') +
      '<div class="cap-row is-min"><span>최대 한도</span><b>' + wonShort(dt.limit) + '</b></div>';

    if (dt.income > 0 && dt.limit > 0) {
      el.dsrNote.innerHTML = '한도 ' + wonShort(dt.limit) + ' 기준 연간 원리금 <strong>' + won(dt.judgeAnnualService) +
        '원</strong> ÷ 연소득 ' + won(dt.income) + '원 = <strong>' + pct1(dt.dsrJudge) + '</strong> (규제선 ' + dt.dsrLimit + '%)';
    } else {
      el.dsrNote.textContent = 'DSR = (기존 대출 + 신규 대출 연간 원리금) ÷ 연소득. 신규 대출은 스트레스 금리로 봅니다.';
    }

    renderInsight(dt);
    renderRateTable(dt);
    renderSchedule(dt);
    renderSticky(dt);
  }

  function stressFormula(dt) {
    if (dt.creditExempt) {
      return '신용대출 총 잔액 1억원 이하 → 스트레스 금리 미적용(실제 금리로 심사)';
    }
    var s = dt.stress;
    var typePart;
    if (s.rateType === 'variable') typePart = '변동형 100%';
    else if (s.rateType === 'fixed') typePart = '고정형 0%';
    else typePart = s.rateTypeLabel + ' ' + Math.round(s.typeRatio * 100) + '%';
    return '스트레스 금리 ' + s.base.toFixed(2) + '% × 기본 적용 ' + Math.round(s.baseRatio * 100) +
      '% × ' + typePart + ' = ' + ppText(s.addOn);
  }

  function renderInsight(dt) {
    var notes = [];
    var warn = false;
    var table = D.rateTable(inputs());
    var up = null, down = null;
    table.forEach(function (r) {
      if (r.offset === 0.5) up = r;
      if (r.offset === -0.5) down = r;
    });

    if (dt.income <= 0) {
      notes.push('연소득을 입력하면 받을 수 있는 최대 한도가 계산됩니다.');
      warn = true;
    } else if (dt.headroom <= 0) {
      warn = true;
      notes.push('<strong>기존 대출 연간 원리금 ' + wonShort(dt.existingAnnual) + '</strong>이 DSR ' +
        dt.dsrLimit + '% 한도액(' + wonShort(dt.dsrAmount) + ')을 이미 넘습니다. 신규 대출을 받으려면 기존 대출을 먼저 줄여야 합니다.');
    } else if (dt.limit <= 0) {
      warn = true;
      notes.push('입력한 조건에서는 DSR 여력이 남지 않습니다. 기간을 늘리거나 기존 대출을 줄여 보세요.');
    } else {
      notes.push('한도까지 받으면 심사 DSR은 <strong>' + pct1(dt.dsrJudge) + '</strong>(규제선 ' + dt.dsrLimit +
        '%)입니다. 실제 금리 ' + dt.rate.toFixed(2) + '%로는 월 <strong>' + won(dt.monthlyPayment) + '원</strong>을 갚고, 실제 금리 기준 DSR은 ' +
        pct1(dt.dsrReal) + '입니다.');
      if (dt.method === 'principal') {
        notes.push('원금균등은 첫 달(' + won(dt.monthlyPayment) + '원)이 가장 많아, 한도가 원리금균등보다 적게 나옵니다.');
      }
      if (up) {
        notes.push('금리가 0.5%p 오르면 한도는 <strong>' + wonShort(Math.abs(up.diff)) + ' 줄어듭니다</strong>.');
      } else if (down) {
        notes.push('금리가 0.5%p 내리면 한도는 ' + wonShort(Math.abs(down.diff)) + ' 늘어납니다.');
      }

      if (dt.creditExempt) {
        notes.push('신용대출 총 잔액이 1억원을 넘지 않아 스트레스 금리가 붙지 않았습니다.');
      } else if (dt.product === 'credit') {
        notes.push('신용대출 총 잔액이 1억원을 넘어 스트레스 금리 1.50%가 붙었습니다. 1억원까지는 가산 없이 심사됩니다.');
      }

      if (dt.product === 'mortgage' && dt.region === 'capital' && dt.termYears > 30) {
        warn = true;
        notes.push('<strong>수도권·규제지역 구입 목적 주담대는 만기 30년까지만</strong> 인정됩니다. 30년으로 다시 계산해 보세요.');
      }
      if (dt.product === 'mortgage' && dt.limit > 600000000) {
        notes.push('DSR 한도가 6억원을 넘습니다. 실제로는 시가에 따른 가격별 한도(15억 이하 6억·15~25억 4억·25억 초과 2억원)와 LTV가 먼저 걸릴 수 있습니다.');
      }
    }

    el.insight.innerHTML = notes.join(' ');
    el.insight.classList.toggle('is-warn', warn);
    el.insight.classList.toggle('is-ok', !warn && dt.limit > 0);
  }

  function renderRateTable(dt) {
    var rows = D.rateTable(inputs());
    el.rateTable.tBodies[0].innerHTML = rows.map(function (r) {
      var diff = r.diff === 0 ? '기준' : (r.diff > 0 ? '+' : '−') + wonShort(Math.abs(r.diff));
      return '<tr' + (r.isBase ? ' class="is-base"' : '') + '>' +
        '<th scope="row">' + r.rate.toFixed(2) + '%</th>' +
        '<td>' + wonShort(r.limit) + '</td>' +
        '<td>' + diff + '</td>' +
        '<td>' + wonShort(r.monthlyPayment) + '</td></tr>';
    }).join('');
    void dt;
  }

  function renderSchedule(dt) {
    var body = el.scheduleTable.tBodies[0];
    if (!dt.schedule || !dt.schedule.length) {
      body.innerHTML = '<tr><td colspan="4">연소득과 조건을 입력하면 표시됩니다.</td></tr>';
      return;
    }
    body.innerHTML = dt.schedule.map(function (y) {
      return '<tr><th scope="row">' + y.year + '년</th><td>' + won(y.principal) +
        '</td><td>' + won(y.interest) + '</td><td>' + won(y.balance) + '</td></tr>';
    }).join('');
  }

  function renderSticky(dt) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyLimit.textContent = dt.limit > 0 ? wonShort(dt.limit) : '0원';
    el.stickyMonthly.textContent = dt.limit > 0 ? wonShort(dt.monthlyPayment) : '—';
  }

  function refresh() {
    syncForm();
    renderResult();
    saveState();
  }

  function refreshResultOnly() {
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
    var dt = D.evaluate(inputs());
    var lines = [
      '🏦 스트레스 DSR 대출한도 (2027 상반기)',
      '· ' + (dt.product === 'mortgage' ? '주담대 · ' + (dt.region === 'capital' ? '수도권·규제지역' : '지방') : '신용대출') +
        ' · ' + dt.stress.rateTypeLabel + ' · ' + dt.termYears + '년 · ' + dt.methodLabel,
      '· 연소득 ' + wonShort(dt.income) + ' · 금리 ' + dt.rate.toFixed(2) + '% → 심사 ' + dt.judgeRate.toFixed(2) + '% (+' + dt.appliedAddOn.toFixed(2) + '%p)',
      '· DSR ' + dt.dsrLimit + '% 기준 최대 한도 ' + wonShort(dt.limit),
      '· 월 상환액 ' + won(dt.monthlyPayment) + '원 · 총 이자 ' + wonShort(dt.totalInterest),
      '· 실제 금리 기준 DSR ' + pct1(dt.dsrReal)
    ];
    if (dt.existingAnnual > 0) lines.push('· 기존 대출 연간 원리금 ' + wonShort(dt.existingAnnual));
    var url = shareUrl();
    if (url) lines.push('', '스트레스 DSR 한도 계산기 → ' + url);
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
    el.promoHeading.textContent = coupang.heading || '대출 한도 확인하고 입주 준비';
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

        if (name === 'product') {
          state.product = value === 'credit' ? 'credit' : 'mortgage';
          if (state.product === 'credit') {
            state.region = 'capital';
            if (state.termYears > 10) state.termYears = 5;
          } else if (state.termYears < 10) {
            state.termYears = 30;
          }
          state.fixedYears = Math.min(state.fixedYears, state.termYears);
          refresh();
          return;
        }
        if (name === 'region') { state.region = value === 'local' ? 'local' : 'capital'; refresh(); return; }
        if (name === 'rateType') {
          if (D.RATE_TYPE_LABEL[value]) state.rateType = value;
          refresh();
          return;
        }
        if (name === 'method') { state.method = value === 'principal' ? 'principal' : 'equal'; refresh(); return; }
        if (name === 'dsrLimit') { state.dsrLimit = Number(value) === 50 ? 50 : 40; refresh(); return; }
        if (name === 'exMode') {
          state.existingMode = value === 'year' ? 'year' : 'month';
          syncForm();
          refreshResultOnly();
        }
      });
    });

    el.income.addEventListener('input', function () {
      state.income = clamp(moneyValue(el.income.value), 0, D.LIMITS.income.max);
      el.incomeText.textContent = wonShort(state.income);
      refreshResultOnly();
    });
    bindMoneyField(el.income, function () { return state.income; });
    $$('.chips [data-income]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.income = Number(b.getAttribute('data-income'));
        el.income.value = moneyText(state.income);
        el.incomeText.textContent = wonShort(state.income);
        $$('.chips [data-income]').forEach(function (o) {
          o.classList.toggle('is-active', o === b);
        });
        refreshResultOnly();
      });
    });

    el.rate.addEventListener('input', function () {
      var v = parseFloat(el.rate.value);
      state.rate = isFinite(v) ? clamp(v, 0, D.LIMITS.rate.max) : 0;
      $$('.chips [data-rate]').forEach(function (b) {
        b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-rate')) - state.rate) < 0.001);
      });
      refreshResultOnly();
    });
    $$('.chips [data-rate]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rate = Number(b.getAttribute('data-rate'));
        el.rate.value = state.rate.toFixed(2);
        $$('.chips [data-rate]').forEach(function (o) {
          o.classList.toggle('is-active', o === b);
        });
        refreshResultOnly();
      });
    });

    el.termSel.addEventListener('change', function () {
      state.termYears = parseInt(el.termSel.value, 10) || 30;
      state.fixedYears = Math.min(state.fixedYears, state.termYears);
      refresh();
    });

    el.fixYears.addEventListener('input', function () {
      var v = parseFloat(el.fixYears.value);
      state.fixedYears = isFinite(v) ? clamp(Math.round(v), 1, state.termYears) : 5;
      el.fixYearsHelp.textContent = fixYearsHelpText();
      el.rateTypeHelp.textContent = rateTypeHelpText();
      refreshResultOnly();
    });

    D.EXISTING_KINDS.forEach(function (k) {
      var input = exInput(k.id);
      if (!input) return;
      input.addEventListener('input', function () {
        var shown = clamp(moneyValue(input.value), 0, D.LIMITS.existing.max);
        state.existing[k.id] = state.existingMode === 'year' ? shown / 12 : shown;
        renderExistingInputs(false);
        refreshResultOnly();
      });
      bindMoneyField(input, function () {
        var m = state.existing[k.id] || 0;
        return state.existingMode === 'year' ? Math.round(m * 12) : Math.round(m);
      });
    });

    el.shareBtn.addEventListener('click', doShare);
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = D.DATA_DATE;
    el.dataDate.setAttribute('datetime', D.DATA_DATE);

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
