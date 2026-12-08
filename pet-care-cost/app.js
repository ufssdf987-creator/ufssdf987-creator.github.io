/*!
 * app.js — 반려동물 양육비·펫보험 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var C = window.PetCareCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'petcare.state.v1';
  var THEME_KEY = 'petcare.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }

  /** 162만 8,146원처럼 단위를 살려 읽기 쉽게 */
  function wonKo(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man > 0 ? ' ' + nf.format(man) + '만' : '') + '원';
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      return sign + nf.format(m) + '만' + (rest > 0 ? ' ' + nf.format(rest) + '원' : '원');
    }
    return sign + nf.format(n) + '원';
  }

  /** 162.8만원 · 741만원 (표·통계용 짧은 표기) */
  function manShort(v) {
    var n = Math.abs(v);
    var sign = v < 0 ? '−' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man > 0 ? ' ' + nf.format(man) + '만원' : '원');
    }
    if (n >= 10000) {
      var whole = Math.floor(n / 10000);
      var dec = Math.round((n - whole * 10000) / 1000);
      if (dec >= 10) { whole += 1; dec = 0; }
      return sign + nf.format(whole) + (dec > 0 ? '.' + dec : '') + '만원';
    }
    return sign + nf.format(Math.round(n)) + '원';
  }

  /** 253만원 · 4,061만원처럼 만원 단위로 반올림한 표기 (통계·표용) */
  function manRounded(v) {
    var n = Math.round(Math.abs(v) / 10000) * 10000;
    return manShort(v < 0 ? -n : n);
  }

  /** 결과 카드의 큰 숫자: {main, unit} — 84 / 만 8,013원 */
  function monthlyParts(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '−' : '';
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      if (rest === 0) return { main: sign + nf.format(m) + '만', unit: '원' };
      return { main: sign + nf.format(m) + '만', unit: nf.format(rest) + '원' };
    }
    return { main: sign + nf.format(n), unit: '원' };
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function moneyValue(v) {
    var d = digitsOf(v);
    if (!d) return 0;
    return parseInt(d, 10) || 0;
  }
  function moneyText(n) { return nf.format(Math.round(n || 0)); }
  function numNice(v, digits) {
    if (!isFinite(v)) return '0';
    var s = digits ? v.toFixed(digits) : String(Math.round(v));
    return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
  }
  function pct1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (r % 1 === 0 ? String(Math.round(r)) : r.toFixed(1)) + '%';
  }
  function signedWon(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + wonKo(Math.abs(v));
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    kindId: 'small',
    ageId: 'adult',
    food: 60000,
    treat: 20000,
    litter: 30000,
    groom: 50000,
    supply: 15000,
    lifespan: 15,
    ageYears: 4,
    inflation: 3,
    medicalAnnual: 300000,
    scenarioId: 'checkup',
    insured: true,
    premiumMonthly: 37000,
    coverage: 70,
    deductible: 30000,
    visits: 4,
    annualLimit: 3000000,
    routineSelected: null
  };

  function validKind(id) { return C.KINDS.some(function (k) { return k.id === id; }); }
  function validAge(id) { return C.AGES.some(function (a) { return a.id === id; }); }

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.kindId && validKind(raw.kindId)) state.kindId = raw.kindId;
    if (raw.ageId && validAge(raw.ageId)) state.ageId = raw.ageId;

    ['food', 'treat', 'litter', 'groom', 'supply', 'lifespan', 'ageYears', 'inflation',
      'medicalAnnual', 'premiumMonthly', 'deductible', 'visits', 'annualLimit', 'coverage'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });

    state.insured = raw.insured !== false;
    if (typeof raw.scenarioId === 'string') state.scenarioId = raw.scenarioId;
    if (Array.isArray(raw.routineSelected)) state.routineSelected = raw.routineSelected.slice();

    state.food = clamp(state.food, 0, C.LIMITS.food.max);
    state.treat = clamp(state.treat, 0, C.LIMITS.treat.max);
    state.litter = clamp(state.litter, 0, C.LIMITS.litter.max);
    state.groom = clamp(state.groom, 0, C.LIMITS.groom.max);
    state.supply = clamp(state.supply, 0, C.LIMITS.supply.max);
    state.lifespan = clamp(state.lifespan, C.LIMITS.lifespan.min, C.LIMITS.lifespan.max);
    state.ageYears = clamp(state.ageYears, 0, C.LIMITS.age.max);
    state.inflation = clamp(state.inflation, 0, C.LIMITS.inflation.max);
    state.medicalAnnual = clamp(state.medicalAnnual, 0, C.LIMITS.medical.max);
    state.premiumMonthly = clamp(state.premiumMonthly, 0, C.LIMITS.premium.max);
    state.deductible = clamp(state.deductible, 0, C.LIMITS.deductible.max);
    state.visits = clamp(Math.round(state.visits), 1, C.LIMITS.visits.max);
    state.annualLimit = clamp(state.annualLimit, 0, C.LIMITS.annualLimit.max);
    state.coverage = clamp(state.coverage, 1, 100);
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
    el.kindHelp = $('#kindHelp');
    el.ageHelp = $('#ageHelp');
    el.litterLabel = $('#litterLabel');
    el.food = $('#food');
    el.treat = $('#treat');
    el.litter = $('#litter');
    el.groom = $('#groom');
    el.supply = $('#supply');
    el.fixedTotal = $('#fixedTotal');
    el.resetPreset = $('#resetPreset');

    el.termBox = $('#termBox');
    el.termBadge = $('#termBadge');
    el.lifespan = $('#lifespan');
    el.ageYears = $('#ageYears');
    el.ageYearsHelp = $('#ageYearsHelp');
    el.inflation = $('#inflation');

    el.resultLabel = $('#resultLabel');
    el.monthlyMain = $('#monthlyMain');
    el.monthlyUnit = $('#monthlyUnit');
    el.resultSub = $('#resultSub');
    el.yearBadge = $('#yearBadge');
    el.statFixed = $('#statFixed');
    el.statPremium = $('#statPremium');
    el.statVet = $('#statVet');
    el.statLife = $('#statLife');
    el.statLifeLabel = $('#statLifeLabel');
    el.splitText = $('#splitText');
    el.calcRows = $('#calcRows');
    el.calcNote = $('#calcNote');
    el.insight = $('#insight');
    el.spanTable = $('#spanTable');
    el.shareBtn = $('#shareBtn');

    el.medical = $('#medical');
    el.medicalHelp = $('#medicalHelp');
    el.insChk = $('#insChk');
    el.insFields = $('#insFields');
    el.premium = $('#premium');
    el.premiumHelp = $('#premiumHelp');
    el.coverageHelp = $('#coverageHelp');
    el.coverageInput = $('#coverageInput');
    el.deductible = $('#deductible');
    el.visits = $('#visits');
    el.annualLimit = $('#annualLimit');
    el.limitHelp = $('#limitHelp');
    el.insTable = $('#insTable');
    el.breakEvenBox = $('#breakEvenBox');
    el.breakEvenValue = $('#breakEvenValue');
    el.breakEvenLines = $('#breakEvenLines');
    el.insInsight = $('#insInsight');
    el.burdenTable = $('#burdenTable');

    el.checkSub = $('#checkSub');
    el.checkList = $('#checkList');
    el.checkTotal = $('#checkTotal');

    el.sticky = $('#stickyResult');
    el.stickyMonthly = $('#stickyMonthly');
    el.stickyInsurance = $('#stickyInsurance');

    el.toast = $('#toast');
    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.dataDate = $('#dataDate');
    el.appVersion = $('#appVersion');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
  }

  /* ── 입력값 → 계산기 인자 ─────────────────────────────── */
  function inputs() {
    return {
      kindId: state.kindId,
      ageId: state.ageId,
      ageYears: state.ageYears,
      food: state.food,
      treat: state.treat,
      litter: state.litter,
      groom: state.groom,
      supply: state.supply,
      lifespan: state.lifespan,
      inflation: state.inflation,
      insured: state.insured,
      premiumMonthly: state.premiumMonthly,
      coverage: state.coverage,
      deductible: state.deductible,
      visits: state.visits,
      annualLimit: state.annualLimit,
      medicalAnnual: state.medicalAnnual,
      routineSelected: state.routineSelected || undefined
    };
  }

  function insInputs() {
    return {
      premiumMonthly: state.premiumMonthly,
      coverage: state.coverage,
      deductible: state.deductible,
      visits: state.visits,
      annualLimit: state.annualLimit,
      medicalAnnual: state.medicalAnnual
    };
  }

  /* ── 기본값 ───────────────────────────────────────────── */
  function applyPreset(includeAge) {
    var p = C.preset(state.kindId, state.ageId);
    state.food = p.food;
    state.treat = p.treat;
    state.litter = p.litter;
    state.groom = p.groom;
    state.supply = p.supply;
    state.premiumMonthly = C.kindOf(state.kindId).premium;
    state.routineSelected = null;
    if (includeAge) state.ageYears = C.ageOf(state.ageId).years;
  }

  function matchedScenario() {
    for (var i = 0; i < C.SCENARIOS.length; i++) {
      if (C.SCENARIOS[i].cost === state.medicalAnnual) return C.SCENARIOS[i].id;
    }
    return '';
  }

  /* ── 폼 동기화 ─────────────────────────────────────────── */
  function setSegment(name, value) {
    var seg = $('.segmented[data-segment="' + name + '"]');
    if (!seg) return;
    $$('button', seg).forEach(function (b) {
      var on = b.getAttribute('data-value') === String(value);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function syncChips(selector, attr, value, tol) {
    $$(selector).forEach(function (b) {
      var v = parseFloat(b.getAttribute(attr));
      b.classList.toggle('is-active', Math.abs(v - value) < (tol || 0.001));
    });
  }

  function syncForm() {
    var kind = C.kindOf(state.kindId);
    var age = C.ageOf(state.ageId);

    setSegment('kindId', state.kindId);
    setSegment('ageId', state.ageId);
    setSegment('coverage', state.coverage);
    if (el.coverageInput && document.activeElement !== el.coverageInput) el.coverageInput.value = state.coverage;

    el.kindHelp.textContent = kind.weight + ' · ' + kind.examples + '. ' + kind.note;
    el.litterLabel.textContent = kind.litterLabel;
    el.ageHelp.textContent = age.label + '은 ' + age.years + '세로 계산합니다. 실제 나이는 ‘기간·물가 조건’에서 바꿀 수 있습니다.';

    if (document.activeElement !== el.food) el.food.value = moneyText(state.food);
    if (document.activeElement !== el.treat) el.treat.value = moneyText(state.treat);
    if (document.activeElement !== el.litter) el.litter.value = moneyText(state.litter);
    if (document.activeElement !== el.groom) el.groom.value = moneyText(state.groom);
    if (document.activeElement !== el.supply) el.supply.value = moneyText(state.supply);

    var fixed = state.food + state.treat + state.litter + state.groom + state.supply;
    el.fixedTotal.textContent = wonKo(fixed);

    if (document.activeElement !== el.lifespan) el.lifespan.value = numNice(state.lifespan, 0);
    if (document.activeElement !== el.ageYears) el.ageYears.value = numNice(state.ageYears, 1);
    if (document.activeElement !== el.inflation) el.inflation.value = numNice(state.inflation, 1);

    el.termBadge.textContent = '기대 수명 ' + numNice(state.lifespan, 0) + '년';
    var remaining = Math.max(0, Math.ceil(state.lifespan - state.ageYears));
    el.ageYearsHelp.innerHTML = '남은 기간 <strong>' + remaining + '년</strong>으로 누적 양육비를 계산합니다.';

    syncChips('.chips [data-lifespan]', 'data-lifespan', state.lifespan);
    syncChips('.chips [data-inflation]', 'data-inflation', state.inflation, 0.01);

    el.insChk.checked = state.insured;
    if (el.insFields) el.insFields.hidden = !state.insured;
    if (document.activeElement !== el.premium) el.premium.value = moneyText(state.premiumMonthly);
    if (document.activeElement !== el.deductible) el.deductible.value = moneyText(state.deductible);
    if (document.activeElement !== el.visits) el.visits.value = numNice(state.visits, 0);
    if (document.activeElement !== el.annualLimit) el.annualLimit.value = moneyText(state.annualLimit);
    if (document.activeElement !== el.medical) el.medical.value = moneyText(state.medicalAnnual);

    $$('.chips [data-scenario]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-scenario') === state.scenarioId);
    });
    syncChips('.chips [data-deductible]', 'data-deductible', state.deductible);

    el.coverageHelp.textContent = state.coverage >= 80
      ? '80% 보장은 자기부담금을 올리거나 일정 금액 이하는 보장하지 않는 조건인 경우가 많습니다.'
      : '2025년 5월 개정으로 보장비율 상한 70%, 최소 자기부담금 3만원이 기준이 된 상품이 늘었습니다.';

    var ins = C.insuranceArgs({
      premiumMonthly: state.premiumMonthly, coverage: state.coverage,
      deductible: state.deductible, visits: state.visits, annualLimit: state.annualLimit
    });
    el.premiumHelp.textContent = '지금 설정은 연 ' + wonKo(ins.premiumMonthly * 12) +
      '입니다. 5세 이하 평균 가입보험료는 월 3만 7천원 안팎이고, 6세를 넘기면 갱신 때 올라갑니다.';
    el.limitHelp.textContent = ins.annualLimit < ins.premiumMonthly * 12
      ? '연간 보상한도가 보험료 1년치보다 작습니다. 이 조건에서는 병원비가 커도 보험이 유리해지지 않습니다.'
      : '연간 총 보상한도는 100만원부터 3,000만원까지 상품 차이가 큽니다. 한도를 넘는 병원비는 보장되지 않습니다.';

    updateMedicalHelp();
  }

  /* 시나리오 설명 문구 */
  function updateMedicalHelp() {
    var sc = state.scenarioId ? C.scenarioOf(state.scenarioId) : null;
    if (sc) {
      el.medicalHelp.textContent = sc.note + ' · 진료 ' + sc.visits + '회 기준입니다. 예방접종·구충 같은 정기 관리비는 아래 체크리스트에서 따로 더해집니다.';
    } else {
      el.medicalHelp.textContent = '직접 입력한 금액입니다. 예방접종·구충 같은 정기 관리비는 아래 체크리스트에서 따로 더해집니다.';
    }
  }

  /* 금액 입력: 입력 중에는 숫자만, 포커스를 벗어나면 콤마를 붙입니다 */
  function bindMoneyField(input, getValue) {
    input.addEventListener('focus', function () {
      input.value = digitsOf(getValue());
      try { input.select(); } catch (e) { /* 선택 불가 시 무시 */ }
    });
    input.addEventListener('blur', function () {
      input.value = moneyText(getValue());
    });
  }

  /* ── 결과 렌더 ─────────────────────────────────────────── */
  function renderResult() {
    var r = C.careCost(inputs());
    var parts = monthlyParts(r.monthlyAverage);
    el.monthlyMain.textContent = parts.main;
    el.monthlyUnit.textContent = parts.unit;

    var empty = r.flags.noFixed && r.medicalAnnual === 0;
    el.resultLabel.textContent = empty ? '지출을 입력하세요' : '월 평균 양육비';
    el.resultSub.textContent = [
      r.kind.label,
      r.age.label + ' ' + numNice(r.ageYears, 1) + '세',
      '기대 수명 ' + numNice(r.lifespan, 0) + '년'
    ].join(' · ');

    el.yearBadge.textContent = '연 ' + manRounded(r.annualTotal);

    el.statFixed.textContent = wonKo(r.monthlyFixed);
    el.statPremium.textContent = state.insured ? wonKo(r.premiumMonthly) : '미가입';
    el.statVet.textContent = manRounded(r.vetAnnual);

    if (r.remainingYears <= 0) {
      el.statLifeLabel.textContent = '누적 (남은 기간 없음)';
      el.statLife.textContent = manRounded(r.annualTotal);
    } else {
      el.statLifeLabel.textContent = '남은 ' + r.remainingYears + '년 누적';
      el.statLife.textContent = manRounded(r.lifetime);
    }

    var split = ['월 고정 ' + wonKo(r.monthlyFixed)];
    split.push(state.insured ? '보험료 ' + wonKo(r.premiumMonthly) : '보험료 없음');
    split.push('병원·관리비 월 ' + wonKo(r.vetAnnual / 12));
    el.splitText.innerHTML = '월 평균 ' + wonKo(r.monthlyAverage) + ' = ' + split.join(' + ');

    renderCalcRows(r);
    renderInsight(r);
    renderSpanTable(r);
    renderInsurance(r);
    renderChecklistTotal(r);
    renderSticky(r);
  }

  function renderCalcRows(r) {
    var rows = [];
    rows.push(['사료', manShort(r.parts.food)]);
    rows.push(['간식', manShort(r.parts.treat)]);
    rows.push([r.kind.litterLabel, manShort(r.parts.litter)]);
    rows.push(['미용', manShort(r.parts.groom)]);
    rows.push(['기타 용품', manShort(r.parts.supply)]);

    var html = rows.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('');
    html += '<div class="cap-row"><span><b>월 고정 지출</b></span><b>' + wonKo(r.monthlyFixed) + '</b></div>';
    html += '<div class="cap-row"><span>연간 병원비 <small>입력값</small></span><b>' + manRounded(r.medicalAnnual) + '</b></div>';
    html += '<div class="cap-row"><span>정기 관리비 <small>체크 ' + r.routineSelected.length + '개</small></span><b>' + manRounded(r.routineAnnual) + '</b></div>';
    html += '<div class="cap-row"><span>펫보험료 <small>연</small></span><b>' + (state.insured ? manRounded(r.insuranceYear) : '미가입') + '</b></div>';
    html += '<div class="cap-row"><span><b>연간 총 양육비</b></span><b>' + manRounded(r.annualTotal) + '</b></div>';
    html += '<div class="cap-row is-plus"><span>월 평균</span><b>' + wonKo(r.monthlyAverage) + '</b></div>';
    el.calcRows.innerHTML = html;

    el.calcNote.textContent = r.routineSelected.length === 0
      ? '병원비는 연간 금액을 12로 나눠 월 평균에 넣었습니다. 체크리스트에서 정기 관리 항목을 고르면 그 비용도 함께 더해집니다.'
      : '병원비는 연간 금액을 12로 나눠 월 평균에 넣었습니다. 정기 관리비 ' + wonKo(r.routineAnnual) + '은 해마다 드는 비용이라 연간 총액에 더했습니다.';
  }

  function renderInsight(r) {
    var el2 = el.insight;
    el2.classList.remove('is-warn', 'is-ok');

    if (r.flags.noFixed && r.medicalAnnual === 0) {
      el2.classList.add('is-warn');
      el2.innerHTML = '사료·간식 같은 월 지출을 입력하면 월 양육비와 누적 비용이 바로 계산됩니다.';
      return;
    }
    if (r.remainingYears <= 0) {
      el2.classList.add('is-warn');
      el2.innerHTML = '현재 나이가 기대 수명보다 많아 남은 기간 누적은 계산하지 않았습니다. 기대 수명을 늘려 보세요.';
      return;
    }

    var last = null;
    for (var i = 0; i < r.table.length; i++) {
      if (r.table[i].years === r.remainingYears) last = r.table[i];
    }
    if (!last) last = r.table[r.table.length - 1];

    var gap = last.real - last.today;
    var bits = [
      r.kind.label + ' ' + r.age.label + ' 기준으로 한 달 <strong>' + wonKo(r.monthlyAverage) + '</strong>, 1년 <strong>' +
        manRounded(r.annualTotal) + '</strong>입니다.'
    ];
    if (gap > 0) {
      bits.push('남은 ' + r.remainingYears + '년이면 물가 ' + numNice(r.inflationPct, 1) + '% 반영 시 <strong>' +
        manRounded(last.real) + '</strong>으로, 오늘 가격 기준(' + manRounded(last.today) + ')보다 ' + manRounded(gap) + ' 많아집니다.');
    } else {
      bits.push('남은 ' + r.remainingYears + '년 누적은 <strong>' + manRounded(last.real) + '</strong>입니다.');
    }
    el2.innerHTML = bits.join(' ');
  }

  function renderSpanTable(r) {
    el.spanTable.tBodies[0].innerHTML = r.table.map(function (row) {
      var cls = row.years === r.remainingYears ? ' class="is-base"' : '';
      return '<tr' + cls + '><th scope="row">' + row.label + '</th>' +
        '<td>' + manRounded(row.today) + '</td>' +
        '<td>' + manRounded(row.real) + '</td></tr>';
    }).join('');
  }

  function renderInsurance(r) {
    var ins = r.hospital;
    var premiumYear = ins.premiumYear;

    var rows = [
      ['연간 병원비', manRounded(ins.medical), manRounded(ins.medical)],
      ['받는 보험금', '0원', manRounded(ins.covered)],
      ['내가 내는 병원비', manRounded(ins.uninsuredBurden), manRounded(ins.outOfPocket)],
      ['보험료 (연)', '0원', manRounded(premiumYear)],
      ['연간 총 부담', '<b>' + manRounded(ins.uninsuredBurden) + '</b>', '<b>' + manRounded(ins.insuredBurden) + '</b>'],
      ['실효 보장률', '0%', pct1(ins.effectiveRate)]
    ];

    var better = ins.diff < 0 ? 'insured' : (ins.diff > 0 ? 'none' : 'tie');
    el.insTable.tBodies[0].innerHTML = rows.map(function (row, idx) {
      var isNet = row[0] === '연간 총 부담';
      var clsNo = isNet && better === 'none' ? ' class="is-win"' : '';
      var clsYes = isNet && better === 'insured' ? ' class="is-win"' : '';
      return '<tr' + (isNet ? ' class="is-net"' : '') + '><th scope="row">' + row[0] + '</th>' +
        '<td' + clsNo + '>' + row[1] + '</td><td' + clsYes + '>' + row[2] + '</td></tr>';
    }).join('');

    var be = ins.breakEven;
    var box = el.breakEvenBox;
    box.classList.remove('is-good', 'is-bad');
    if (be === null) {
      el.breakEvenValue.textContent = '회수 불가';
      box.classList.add('is-bad');
    } else {
      el.breakEvenValue.textContent = '연 ' + wonKo(be) + ' 이상';
      box.classList.add(be <= ins.medical ? 'is-good' : 'is-bad');
    }

    var lines = [];
    lines.push('<div class="fuel-line"><span>보험료 1년</span><b>' + wonKo(premiumYear) + '</b></div>');
    lines.push('<div class="fuel-line"><span>보장 ' + numNice(state.coverage, 1) +
      '% · 자기부담금 건당 ' + wonKo(state.deductible) + ' · 연 ' + state.visits + '회</span><b>' +
      (be === null ? '이득 없음' : manRounded(be)) + '</b></div>');
    if (be !== null) {
      lines.push('<div class="fuel-note">연 병원비가 <strong>' + wonKo(be) + '</strong>를 넘으면 보험료보다 돌려받는 돈이 많아집니다.' +
        (ins.medical >= be ? ' 지금 예상액(' + manRounded(ins.medical) + ')은 이 기준을 넘습니다.' : ' 지금 예상액(' + manRounded(ins.medical) + ')은 이 기준보다 적습니다.') + '</div>');
    } else {
      lines.push('<div class="fuel-note">연간 보상한도가 보험료 1년치보다 작아 <strong>병원비가 아무리 커도 가입이 유리해지지 않습니다.</strong> 한도가 큰 상품을 비교해 보세요.</div>');
    }
    if (ins.capped) {
      lines.push('<div class="fuel-note">연간 보상한도 ' + wonKo(state.annualLimit) + '에 걸려 병원비 전액이 보장되지 않습니다.</div>');
    }
    el.breakEvenLines.innerHTML = lines.join('');

    el.insInsight.classList.remove('is-warn', 'is-ok');
    var head = state.insured ? '' : '보험에 가입하지 않은 상태로 양육비를 계산했습니다. ';
    if (ins.medical === 0) {
      el.insInsight.innerHTML = head + '연간 병원비를 넣으면 가입·미가입 부담을 비교합니다. 병원비가 0원이면 보험료만큼 손해입니다.';
      if (state.insured) el.insInsight.classList.add('is-warn');
      return;
    }
    if (ins.diff > 0) {
      el.insInsight.classList.add('is-warn');
      el.insInsight.innerHTML = head + '지금 조건(연 병원비 ' + manRounded(ins.medical) + ')에서는 <strong>보험료가 ' +
        wonKo(ins.diff) + ' 더 듭니다.</strong> 연 병원비가 ' + (be === null ? '아무리 커도' : wonKo(be) + '을 넘으면') + ' 가입이 유리해집니다.';
    } else if (ins.diff < 0) {
      el.insInsight.classList.add('is-ok');
      el.insInsight.innerHTML = head + '지금 조건에서는 <strong>가입이 ' + wonKo(Math.abs(ins.diff)) + ' 유리합니다.</strong> 실효 보장률은 ' +
        pct1(ins.effectiveRate) + '이고, 자기부담금이 건마다 빠져 보장비율보다 낮게 나옵니다.';
    } else {
      el.insInsight.innerHTML = head + '가입과 미가입 부담이 같습니다. 보험료를 조금만 낮추면 가입이 유리해집니다.';
    }

    var rows2 = C.burdenTable(insInputs());
    el.burdenTable.tBodies[0].innerHTML = rows2.map(function (row) {
      var diffCls = row.diff > 0 ? 'diff-up' : (row.diff < 0 ? 'diff-down' : 'diff-flat');
      var diffText = row.diff === 0 ? '0원' : (row.diff > 0 ? '+' + won(row.diff) : '−' + won(Math.abs(row.diff)));
      return '<tr' + (row.isBase ? ' class="is-base"' : '') + '><th scope="row">' + manRounded(row.medical) + '</th>' +
        '<td>' + manRounded(row.covered) + '</td>' +
        '<td>' + manRounded(row.insuredBurden) + '</td>' +
        '<td class="' + diffCls + '">' + diffText + '</td></tr>';
    }).join('');
  }

  /* ── 체크리스트 ───────────────────────────────────────── */
  function selectedIds() {
    return state.routineSelected || C.defaultSelection(state.kindId, state.ageId);
  }

  function renderChecklist() {
    var items = C.checklist(state.kindId, state.ageId);
    var sel = selectedIds();
    el.checkList.innerHTML = items.map(function (it) {
      var on = sel.indexOf(it.id) >= 0;
      var note = it.cycle + (it.note ? ' · ' + it.note : '');
      return '<li><label class="check-row">' +
        '<input type="checkbox" data-item="' + it.id + '"' + (on ? ' checked' : '') +
        ' aria-label="' + it.label + ' 연간 ' + won(it.annual) + '원">' +
        '<span class="check-body"><b>' + it.label + (it.optional ? '' : ' <span class="check-badge">권장</span>') + '</b><small>' + note + '</small></span>' +
        '<span class="check-cost">' + manShort(it.annual) + '<small>연</small></span>' +
        '</label></li>';
    }).join('');

    var kind = C.kindOf(state.kindId);
    var age = C.ageOf(state.ageId);
    el.checkSub.textContent = kind.label + ' ' + age.label + ' 기준 예방접종·구충·검진 주기입니다. 필요한 항목만 체크하세요(기본은 모두 해제).';
  }

  function renderChecklistTotal(r) {
    var n = r.routineSelected.length;
    el.checkTotal.innerHTML = '체크한 정기 관리비 <b>연 ' + manRounded(r.routineAnnual) + '</b> · <b>' + n + '개 항목</b>';
  }

  function renderSticky(r) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyMonthly.textContent = won(r.monthlyAverage) + '원';

    var ins = r.hospital;
    var be = ins.breakEven;
    if (be !== null && ins.medical >= be) {
      el.stickyInsurance.textContent = '가입 유리';
    } else if (ins.diff < 0) {
      el.stickyInsurance.textContent = '가입 유리';
    } else if (be === null) {
      el.stickyInsurance.textContent = '한도 부족';
    } else {
      el.stickyInsurance.textContent = '미가입 유리';
    }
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
    var r = C.careCost(inputs());
    var ins = r.hospital;
    var lines = [
      '🐾 반려동물 양육비 계산',
      '· ' + r.kind.label + ' · ' + r.age.label + ' ' + numNice(r.ageYears, 1) + '세',
      '· 월 고정 ' + wonKo(r.monthlyFixed) + (state.insured ? ' + 펫보험료 ' + wonKo(r.premiumMonthly) : ''),
      '· 연간 총 양육비 ' + wonKo(r.annualTotal) + ' · 월 평균 ' + wonKo(r.monthlyAverage),
      '· 남은 ' + r.remainingYears + '년 누적 ' + wonKo(r.lifetime) + ' (물가 ' + numNice(r.inflationPct, 1) + '% 반영)'
    ];
    if (ins.medical > 0) {
      lines.push('· 연 병원비 ' + manRounded(ins.medical) + ' 기준, 보험 ' +
        (ins.diff > 0 ? '미가입이 ' + wonKo(ins.diff) + ' 유리' : '가입이 ' + wonKo(Math.abs(ins.diff)) + ' 유리') +
        (ins.breakEven === null ? '' : ' (손익분기 ' + manRounded(ins.breakEven) + ')'));
    }
    var url = shareUrl();
    if (url) lines.push('', '반려동물 양육비 계산기 → ' + url);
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
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070c16' : '#eef2f8');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var now = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    applyTheme(now);
    el.themeBtn.addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = ads.slots || {};
    var hasAny = Object.keys(slots).some(function (k) { return !!slots[k]; });
    var boxes = $$('.ad-slot');
    if (!hasAny && !ads.showPlaceholders) {
      boxes.forEach(function (b) { b.hidden = true; });
      return;
    }
    boxes.forEach(function (box) {
      var key = box.getAttribute('data-ad-slot');
      var slot = slots[key];
      box.hidden = false;
      box.removeAttribute('aria-hidden');
      if (slot) {
        box.classList.add('ad-slot--live');
        box.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + slot + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      } else {
        box.textContent = '광고';
      }
    });
    if (!hasAny) return;

    function pushAds() {
      $$('.ad-slot--live ins.adsbygoogle').forEach(function () {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 무시 */ }
      });
    }

    if (window.adsbygoogle) {
      pushAds();
      return;
    }
    var existing = $('script[src*="adsbygoogle.js"]');
    if (existing) {
      existing.addEventListener('load', pushAds);
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ads.client;
    script.crossOrigin = 'anonymous';
    script.onload = pushAds;
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (el.promoHeading && coupang.heading) el.promoHeading.textContent = coupang.heading;
    if (el.promoSub) el.promoSub.textContent = coupang.subheading || '';
    if (!items.length) {
      if (el.promoSection) el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<a class="promo-item" href="' + it.url + '" target="_blank" rel="noopener sponsored">' +
        '<span class="promo-body"><span class="promo-name">' + (it.name || '상품') + '</span>' +
        '<span class="promo-meta">' + (it.meta || '') + '</span></span>' +
        '<span class="promo-cta">보기</span></a>';
    }).join('');
    el.promoDisclosure.textContent = coupang.disclosure || '';
    el.footerDisclosure.textContent = coupang.disclosure || '';
    el.footerDisclosure.hidden = false;
  }

  /* ── 앱 설치 ─────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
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
      toast('홈 화면에 추가했어요.');
    });
  }

  /* ── 서비스 워커 ─────────────────────────────────────── */
  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              toast('새 버전이 준비됐어요. 새로고침하면 반영됩니다.');
            }
          });
        });
      }).catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
    });
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  var MONEY_LIMIT = {
    food: 'food', treat: 'treat', litter: 'litter', groom: 'groom', supply: 'supply',
    premiumMonthly: 'premium', deductible: 'deductible', annualLimit: 'annualLimit'
  };

  function bindMoney(input, key, after) {
    input.addEventListener('input', function () {
      var lim = C.LIMITS[MONEY_LIMIT[key] || key];
      state[key] = clamp(moneyValue(input.value), 0, lim ? lim.max : 100000000);
      if (after) after();
      syncForm();
      renderResult();
      saveState();
    });
    bindMoneyField(input, function () { return state[key]; });
  }

  function bindEvents() {
    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-value]');
        if (!btn) return;
        var name = seg.getAttribute('data-segment');
        var value = btn.getAttribute('data-value');
        if (name === 'kindId') {
          if (!validKind(value) || value === state.kindId) return;
          state.kindId = value;
          applyPreset(true);
          renderChecklist();
        } else if (name === 'ageId') {
          if (!validAge(value) || value === state.ageId) return;
          state.ageId = value;
          applyPreset(true);
          renderChecklist();
        } else if (name === 'coverage') {
          state.coverage = clamp(parseFloat(value) || 70, 1, 100);
        } else {
          return;
        }
        refresh();
      });
    });

    ['food', 'treat', 'litter', 'groom', 'supply'].forEach(function (key) {
      bindMoney(el[key], key);
    });

    el.resetPreset.addEventListener('click', function () {
      applyPreset(true);
      renderChecklist();
      refresh();
      toast('기본값을 다시 채웠어요.');
    });

    el.lifespan.addEventListener('input', function () {
      var v = parseFloat(el.lifespan.value);
      state.lifespan = clamp(isFinite(v) ? v : C.RULES.lifespanDefault, C.LIMITS.lifespan.min, C.LIMITS.lifespan.max);
      syncForm();
      renderResult();
      saveState();
    });
    $$('.chips [data-lifespan]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.lifespan = parseFloat(b.getAttribute('data-lifespan')) || 15;
        refresh();
      });
    });

    el.ageYears.addEventListener('input', function () {
      var v = parseFloat(el.ageYears.value);
      state.ageYears = clamp(isFinite(v) ? v : 0, 0, C.LIMITS.age.max);
      syncForm();
      renderResult();
      saveState();
    });

    el.inflation.addEventListener('input', function () {
      var v = parseFloat(el.inflation.value);
      state.inflation = clamp(isFinite(v) ? v : 0, 0, C.LIMITS.inflation.max);
      syncForm();
      renderResult();
      saveState();
    });
    $$('.chips [data-inflation]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.inflation = parseFloat(b.getAttribute('data-inflation')) || 0;
        refresh();
      });
    });

    /* 병원비 시나리오 */
    $$('.chips [data-scenario]').forEach(function (b) {
      b.addEventListener('click', function () {
        var sc = C.scenarioOf(b.getAttribute('data-scenario'));
        state.scenarioId = sc.id;
        state.medicalAnnual = sc.cost;
        state.visits = sc.visits;
        refresh();
      });
    });
    el.medical.addEventListener('input', function () {
      state.medicalAnnual = clamp(moneyValue(el.medical.value), 0, C.LIMITS.medical.max);
      state.scenarioId = matchedScenario();
      syncForm();
      renderResult();
      saveState();
    });
    bindMoneyField(el.medical, function () { return state.medicalAnnual; });

    el.insChk.addEventListener('change', function () {
      state.insured = el.insChk.checked;
      refresh();
    });

    bindMoney(el.premium, 'premiumMonthly');
    bindMoney(el.deductible, 'deductible');
    bindMoney(el.annualLimit, 'annualLimit');
    $$('.chips [data-deductible]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.deductible = parseInt(b.getAttribute('data-deductible'), 10) || 0;
        refresh();
      });
    });
    if (el.coverageInput) {
      el.coverageInput.addEventListener('input', function () {
        var v = parseInt(el.coverageInput.value, 10);
        if (!isFinite(v)) return;
        state.coverage = clamp(v, 1, 100);
        setSegment('coverage', state.coverage);
        renderResult();
        saveState();
      });
      el.coverageInput.addEventListener('blur', function () {
        el.coverageInput.value = state.coverage;
      });
    }
    el.visits.addEventListener('input', function () {
      var v = parseInt(el.visits.value, 10);
      state.visits = clamp(isFinite(v) ? v : 1, 1, C.LIMITS.visits.max);
      syncForm();
      renderResult();
      saveState();
    });

    /* 체크리스트: 이벤트 위임 */
    el.checkList.addEventListener('change', function (e) {
      var box = e.target;
      if (!box || box.type !== 'checkbox') return;
      var id = box.getAttribute('data-item');
      var list = selectedIds().slice();
      var idx = list.indexOf(id);
      if (box.checked && idx < 0) list.push(id);
      if (!box.checked && idx >= 0) list.splice(idx, 1);
      state.routineSelected = list;
      renderResult();
      saveState();
    });

    el.shareBtn.addEventListener('click', doShare);
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    initTheme();
    if (!state.scenarioId) state.scenarioId = matchedScenario();
    bindEvents();
    initAds();
    initPromo();
    initInstall();
    initSW();
    if (el.dataDate) el.dataDate.textContent = C.DATA_DATE;
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    renderChecklist();
    refresh();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
