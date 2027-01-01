/*!
 * app.js — 2027 전기차 보조금·유지비 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1 (2026-12-28): 금액 입력칸 천 단위 콤마 ─────────────
     · HTML: input[data-pk-money="int|dec"] — int는 정수만, dec는 소수점 보존
     · 화면 표시만 콤마(1,234,567) · 상태·계산에는 콤마 없는 숫자만 넘긴다
     · .value 대입(초기·예시·복원·초기화)은 자동으로 콤마 표시
     · 캐럿은 '앞의 숫자(소수점 포함) 개수' 기준으로 유지한다 */
  function pkCommaFormat(v, allowDec) {
    var s = String(v == null ? '' : v);
    if (allowDec) {
      s = s.replace(/[^0-9.]/g, '');
      var dot = s.indexOf('.');
      var head = (dot < 0 ? s : s.slice(0, dot)).replace(/^0+(?=\d)/, '');
      var frac = dot < 0 ? null : s.slice(dot + 1).replace(/\./g, '');
      if (head) head = head.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (frac != null) return (head || '0') + '.' + frac;
      return head;
    }
    var d = s.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
    return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  }
  function pkRawNum(v) { return String(v == null ? '' : v).replace(/,/g, ''); }
  function pkFormatInput(el) {
    var mode = el && el.getAttribute ? el.getAttribute('data-pk-money') : null;
    if (!mode) return el ? String(el.value == null ? '' : el.value) : '';
    var allowDec = mode === 'dec';
    var oldVal = String(el.value == null ? '' : el.value);
    var caret = null;
    try { if (typeof el.selectionStart === 'number' && document.activeElement === el) caret = el.selectionStart; } catch (e) { /* ignore */ }
    var sigOf = function (t) { return allowDec ? String(t).replace(/[^0-9.]/g, '').length : String(t).replace(/[^0-9]/g, '').length; };
    var sigBefore = caret == null ? null : sigOf(oldVal.slice(0, caret));
    var formatted = pkCommaFormat(oldVal, allowDec);
    if (formatted !== oldVal) {
      el.value = formatted;
      if (caret != null) {
        var pos = 0, seen = 0;
        while (pos < formatted.length && seen < sigBefore) {
          var ch = formatted.charAt(pos);
          if (allowDec ? ((ch >= '0' && ch <= '9') || ch === '.') : (ch >= '0' && ch <= '9')) seen++;
          pos++;
        }
        try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      }
    }
    return pkRawNum(formatted);
  }
  (function pkInstallCommaInputs() {
    if (typeof HTMLInputElement === 'undefined' || typeof document === 'undefined') return;
    try {
      var desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (!desc || !desc.set || !desc.get || desc.set.__pkComma) return;
      var pkSetter = function (v) {
        var mode = this.getAttribute && this.getAttribute('data-pk-money');
        if (mode) v = pkCommaFormat(v, mode === 'dec');
        desc.set.call(this, v);
      };
      pkSetter.__pkComma = true;
      Object.defineProperty(HTMLInputElement.prototype, 'value', {
        configurable: true, enumerable: desc.enumerable, get: desc.get, set: pkSetter
      });
      document.addEventListener('input', function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute('data-pk-money')) pkFormatInput(t);
      }, true);
    } catch (e) { /* 구형 브라우저는 콤마 없이 동작 */ }
  })();

  var E = window.EvCalc;
  var CFG = window.APP_CONFIG || {};
  if (!E) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'ev.state.v1';
  var THEME_KEY = 'ev.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n)); }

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
      var m = Math.round(n / 1000) / 10;
      return sign + (m % 1 === 0 ? nf.format(m) : m.toFixed(1)) + '만원';
    }
    return sign + nf.format(Math.round(n)) + '원';
  }

  /** 결과 카드의 큰 숫자: {main, unit} */
  function priceParts(v) {
    var n = Math.round(Math.abs(v));
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return { main: eok + '억', unit: '원' };
      return { main: eok + '억 ' + nf.format(man), unit: '만원' };
    }
    if (n >= 10000) return { main: nf.format(Math.round(n / 10000)), unit: '만원' };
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
  function numText(v, digits) {
    if (!isFinite(v)) return '0';
    return digits ? v.toFixed(digits) : String(Math.round(v));
  }

  /** 30.0 → 30, 295.0 → 295, 5.5 → 5.5 */
  function numNice(v, digits) {
    var s2 = numText(v, digits);
    return s2.indexOf('.') >= 0 ? s2.replace(/\.?0+$/, '') : s2;
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    year: 2027,
    price: 48000000,
    classId: 'large',
    national: 5700000,
    regionId: 'seoul',
    localRatio: 30,
    youth: false,
    lowIncome: false,
    transition: false,
    children: 0,
    monthlyKm: 1200,
    efficiency: 5.5,
    slowRatio: 70,
    slowPrice: 295,
    fastPrice: 348.4,
    icePrice: 35000000,
    iceMileage: 13,
    fuelPrice: 1853.6,
    engineCc: 1998
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.year === 2026 || raw.year === 2027) state.year = raw.year;
    if (raw.classId && E.CLASSES.some(function (c) { return c.id === raw.classId; })) state.classId = raw.classId;
    if (raw.regionId && E.REGIONS.some(function (r) { return r.id === raw.regionId; })) state.regionId = raw.regionId;

    ['price', 'national', 'localRatio', 'monthlyKm', 'efficiency', 'slowRatio',
      'slowPrice', 'fastPrice', 'icePrice', 'iceMileage', 'fuelPrice', 'engineCc'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    ['youth', 'lowIncome', 'transition'].forEach(function (k) {
      state[k] = raw[k] === true;
    });
    var ch = parseInt(raw.children, 10);
    if (isFinite(ch)) {
      ch = clamp(ch, 0, 6);
      state.children = ch === 1 ? 0 : (ch >= 4 ? 4 : ch);
    }

    state.price = clamp(state.price, E.LIMITS.price.min, E.LIMITS.price.max);
    state.national = clamp(state.national, E.LIMITS.national.min, E.LIMITS.national.max);
    state.localRatio = clamp(state.localRatio, 0, 200);
    state.monthlyKm = clamp(state.monthlyKm, 0, 20000);
    state.efficiency = clamp(state.efficiency, 1, 20);
    state.slowRatio = clamp(state.slowRatio, 0, 100);
    state.slowPrice = clamp(state.slowPrice, 0, 2000);
    state.fastPrice = clamp(state.fastPrice, 0, 2000);
    state.icePrice = clamp(state.icePrice, 0, E.LIMITS.icePrice.max);
    state.iceMileage = clamp(state.iceMileage, 1, 60);
    state.fuelPrice = clamp(state.fuelPrice, 0, 5000);
    state.engineCc = clamp(state.engineCc, 0, 10000);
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
    el.ruleYear = $('#ruleYear');
    el.ruleFull = $('#ruleFull');
    el.ruleZero = $('#ruleZero');
    el.price = $('#price');
    el.priceText = $('#priceText');
    el.factorText = $('#factorText');
    el.classHelp = $('#classHelp');
    el.national = $('#national');
    el.nationalHelp = $('#nationalHelp');
    el.regionSel = $('#regionSel');
    el.localRatio = $('#localRatio');
    el.localRatioBadge = $('#localRatioBadge');
    el.regionHelp = $('#regionHelp');
    el.extraBox = $('#extraBox');
    el.extraBadge = $('#extraBadge');
    el.youthChk = $('#youthChk');
    el.lowIncomeChk = $('#lowIncomeChk');
    el.transitionChk = $('#transitionChk');
    el.childrenSel = $('#childrenSel');

    el.realMain = $('#realMain');
    el.realUnit = $('#realUnit');
    el.resultLabel = $('#resultLabel');
    el.resultSub = $('#resultSub');
    el.subsidyBadge = $('#subsidyBadge');
    el.statSubsidy = $('#statSubsidy');
    el.statFuelSave = $('#statFuelSave');
    el.statYearSave = $('#statYearSave');
    el.statPayback = $('#statPayback');
    el.saveSplit = $('#saveSplit');
    el.subsidyRows = $('#subsidyRows');
    el.subsidyNote = $('#subsidyNote');
    el.insight = $('#insight');
    el.paybackTable = $('#paybackTable');
    el.mileageTable = $('#mileageTable');
    el.shareBtn = $('#shareBtn');

    el.mileage = $('#mileage');
    el.efficiency = $('#efficiency');
    el.slowRatio = $('#slowRatio');
    el.slowRatioOut = $('#slowRatioOut');
    el.fastRatioOut = $('#fastRatioOut');
    el.slowPrice = $('#slowPrice');
    el.fastPrice = $('#fastPrice');
    el.evBox = $('#evBox');

    el.icePrice = $('#icePrice');
    el.iceMileage = $('#iceMileage');
    el.fuelPrice = $('#fuelPrice');
    el.engineCc = $('#engineCc');
    el.iceBox = $('#iceBox');

    el.sticky = $('#stickyResult');
    el.stickyPrice = $('#stickyPrice');
    el.stickyPayback = $('#stickyPayback');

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
      year: state.year,
      price: state.price,
      classId: state.classId,
      national: state.national,
      regionId: state.regionId,
      localRatio: state.localRatio,
      youth: state.youth,
      lowIncome: state.lowIncome,
      transition: state.transition,
      children: state.children,
      monthlyKm: state.monthlyKm,
      efficiency: state.efficiency,
      slowRatio: state.slowRatio,
      slowPrice: state.slowPrice,
      fastPrice: state.fastPrice,
      icePrice: state.icePrice,
      iceMileage: state.iceMileage,
      fuelPrice: state.fuelPrice,
      engineCc: state.engineCc
    };
  }

  /* ── 폼 동기화 ─────────────────────────────────────────── */
  function buildRegionOptions() {
    el.regionSel.innerHTML = E.REGIONS.map(function (r) {
      return '<option value="' + r.id + '">' + r.label + ' · 지방비 ' + r.range + '</option>';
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

  function syncChips(selector, attr, value, tol) {
    $$(selector).forEach(function (b) {
      var v = parseFloat(b.getAttribute(attr));
      b.classList.toggle('is-active', Math.abs(v - value) < (tol || 0.001));
    });
  }

  function syncForm() {
    setSegment('classId', state.classId);
    setSegment('year', state.year);

    if (document.activeElement !== el.price) el.price.value = moneyText(state.price);
    if (document.activeElement !== el.national) el.national.value = moneyText(state.national);
    if (document.activeElement !== el.icePrice) el.icePrice.value = moneyText(state.icePrice);

    el.regionSel.value = state.regionId;
    if (document.activeElement !== el.localRatio) el.localRatio.value = numNice(state.localRatio, 1);

    el.youthChk.checked = state.youth;
    el.lowIncomeChk.checked = state.lowIncome;
    el.transitionChk.checked = state.transition;
    el.childrenSel.value = String(state.children >= 4 ? 4 : state.children);

    if (document.activeElement !== el.mileage) el.mileage.value = moneyText(state.monthlyKm);
    if (document.activeElement !== el.efficiency) el.efficiency.value = numNice(state.efficiency, 1);
    el.slowRatio.value = String(state.slowRatio);
    if (document.activeElement !== el.slowPrice) el.slowPrice.value = numNice(state.slowPrice, 1);
    if (document.activeElement !== el.fastPrice) el.fastPrice.value = numNice(state.fastPrice, 1);
    if (document.activeElement !== el.iceMileage) el.iceMileage.value = numNice(state.iceMileage, 1);
    if (document.activeElement !== el.fuelPrice) el.fuelPrice.value = numNice(state.fuelPrice, 1);
    if (document.activeElement !== el.engineCc) el.engineCc.value = moneyText(state.engineCc);

    syncChips('.chips [data-price]', 'data-price', state.price);
    syncChips('.chips [data-national]', 'data-national', state.national);
    syncChips('.chips [data-mileage]', 'data-mileage', state.monthlyKm);
    syncChips('.chips [data-ice-price]', 'data-ice-price', state.icePrice);
    syncChips('.chips [data-cc]', 'data-cc', state.engineCc);

    el.priceText.textContent = manShort(state.price).replace('.0', '');
    var pf = E.priceFactor(state.price, state.year);
    el.factorText.textContent = pf.label + ' ' + pf.short;
    if (el.ruleYear) {
      el.ruleYear.textContent = state.year + '년';
      el.ruleFull.innerHTML = (state.year === 2027 ? '5,000만원 미만' : '5,300만원 미만') + ' <b>100%</b>';
      el.ruleZero.innerHTML = (state.year === 2027 ? '8,000만원 이상' : '8,500만원 이상') + ' <b>0%</b>';
    }

    var cls = E.classOf(state.classId);
    el.classHelp.textContent = cls.examples + ' 기준입니다. 국비 상한 ' + manShort(cls.cap) + '까지 반영합니다.';
    var pfNow = E.priceFactor(state.price, state.year);
    var maxNow = Math.floor(cls.cap * pfNow.factor / 10000) * 10000;
    el.nationalHelp.textContent = '차급 상한 ' + manShort(maxNow) + ' (가격 구간 ' + pfNow.pct +
      '%). 차종별 실제 금액은 무공해차 통합누리집(ev.or.kr)에서 확인하세요.';

    el.transitionChk.disabled = state.classId === 'micro';
    if (state.classId === 'micro') state.transition = el.transitionChk.checked = false;

    var region = E.regionOf(state.regionId);
    el.localRatioBadge.textContent = '국비의 ' + (Math.round(state.localRatio * 10) / 10) + '%';
    el.regionHelp.innerHTML = '지방비는 국비의 <strong>30% 이상</strong>을 국비 수준에 비례해 편성합니다. ' +
      region.label + '은 ' + region.range + ' · ' + region.notice + '.';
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

  /* ── 결과 ─────────────────────────────────────────────── */
  function renderResult() {
    var r = E.evaluate(inputs());
    var sub = r.subsidy;

    var parts = priceParts(sub.realPrice);
    el.realMain.textContent = parts.main;
    el.realUnit.textContent = parts.unit;
    el.resultLabel.textContent = sub.price > 0 ? '보조금 반영 예상 실구매가' : '차량 가격을 입력하세요';

    el.resultSub.textContent = [
      manShort(sub.price).replace('.0', ''),
      E.regionOf(state.regionId).label,
      '월 ' + won(state.monthlyKm) + 'km'
    ].join(' · ');

    el.subsidyBadge.textContent = '보조금 ' + manShort(sub.total).replace('.0', '');
    el.subsidyBadge.setAttribute('data-tier', sub.total > 0 ? '1' : '3');

    el.statSubsidy.textContent = manShort(sub.total);
    el.extraBadge.textContent = sub.extra.total > 0 ? manShort(sub.extra.total) : '0원';
    el.extraBadge.classList.toggle('is-on', sub.extra.total > 0);
    el.statFuelSave.textContent = manShort(r.fuelSaveMonth) + '/월';
    el.statYearSave.textContent = manShort(r.saveYear);
    el.statPayback.textContent = sub.price > 0 ? r.payback.label : '—';
    el.saveSplit.innerHTML = '연 절감 = 연료비 <b>' + manShort(r.fuelSaveYear) + '</b> + 자동차세 <b>' +
      manShort(r.tax.saving) + '</b> = <b>' + manShort(r.saveYear) + '</b>';

    renderSubsidyRows(r);
    renderInsight(r);
    renderPayback(r);
    renderMileage(r);
    renderFuelBoxes(r);
    renderSticky(r);
  }

  function renderSubsidyRows(r) {
    var sub = r.subsidy;
    var nat = sub.national;
    var loc = sub.local;
    var rows = [];

    rows.push(['차량 기본가격', manShort(sub.price)]);
    rows.push(['가격 구간 <small>' + nat.factorLabel + '</small>', nat.factorPct + '% · 상한 ' + manShort(nat.capApplied)]);
    if (nat.capped) {
      rows.push(['입력 국비 ' + manShort(nat.entered) + ' → 차급 상한', manShort(nat.baseApplied)]);
    }
    rows.push(['국고보조금', manShort(nat.amount)]);
    rows.push(['지방비 · ' + loc.regionLabel + ' ' + (Math.round(loc.ratio * 10) / 10) + '%', '+' + manShort(loc.amount)]);

    sub.extra.parts.forEach(function (p) {
      rows.push([p.label, '+' + manShort(p.amount)]);
    });

    var html = rows.map(function (row) {
      return '<div class="cap-row"><span>' + row[0] + '</span><b>' + row[1] + '</b></div>';
    }).join('');
    html += '<div class="cap-row is-plus"><span>보조금 합계</span><b>' + manShort(sub.total) + '</b></div>';
    html += '<div class="cap-row is-min"><span>예상 실구매가</span><b>' + manShort(sub.realPrice) + '</b></div>';
    el.subsidyRows.innerHTML = html;

    if (sub.price <= 0) {
      el.subsidyNote.textContent = '차량 기본가격을 입력하면 국비·지방비와 실구매가가 계산됩니다.';
    } else if (!nat.factorActive) {
      el.subsidyNote.textContent = '기본가격 8,500만원 이상은 국고보조금 대상에서 제외됩니다(가격계수 0%).';
    } else if (nat.capped) {
      el.subsidyNote.innerHTML = '입력한 국비 ' + manShort(nat.entered) + '이 ' + nat.classLabel + ' 상한 ' +
        manShort(nat.capGross) + '을 넘어 ' + manShort(nat.amount) + '으로 반영했습니다.';
    } else if (nat.factor < 1) {
      el.subsidyNote.innerHTML = '기본가격 ' + manShort(sub.price) + '은 가격 구간 <strong>' + nat.factorPct +
        '%</strong>라서 국비가 ' + manShort(nat.amount) + '으로 줄었습니다. 지방비도 국비에 비례해 함께 줄어듭니다.';
    } else {
      el.subsidyNote.innerHTML = '국비 ' + manShort(nat.amount) + ' × 지방비 ' + (Math.round(loc.ratio * 10) / 10) +
        '% = ' + manShort(loc.amount) + ' · 가격계수 ' + nat.factorPct + '% 적용. 실제 지급액은 지자체 공고와 심사로 정해집니다.';
    }
  }

  function renderInsight(r) {
    var notes = [];
    var warn = false;
    var sub = r.subsidy;

    if (sub.price <= 0) {
      notes.push('차량 기본가격을 입력하면 받을 수 있는 보조금과 실구매가가 바로 계산됩니다.');
      warn = true;
    } else if (!sub.national.factorActive) {
      warn = true;
      notes.push('<strong>기본가격 ' + sub.national.factorLabel + '</strong>은 국고보조금과 지방비를 받을 수 없습니다. ' + (sub.national.year === 2027 ? '2027년 지침 예고 기준입니다(세부 지침 연초 발표 예정).' : '2026년 지침 기준입니다.'));
    } else {
      notes.push('보조금 <strong>' + manShort(sub.total) + '</strong>을 빼면 실구매가는 <strong>' +
        manShort(sub.realPrice) + '</strong>입니다. 차값의 ' + pct1(sub.discountRate) + '입니다.');

      if (r.immediate) {
        notes.push('비교 내연차(' + manShort(r.icePrice) + ')보다 전기차 실구매가가 <strong>' +
          manShort(r.priceGapAbs) + ' 더 쌉니다</strong>. 사는 순간부터 이득입니다.');
      } else if (r.paybackMonths === null) {
        warn = true;
        notes.push('연료비·자동차세 절감액이 없어 차액 <strong>' + manShort(r.priceGapAbs) + '</strong>을 회수할 수 없습니다. 주행거리와 충전 단가를 확인해 주세요.');
      } else {
        notes.push('차액 <strong>' + manShort(r.priceGapAbs) + '</strong>은 매달 아끼는 ' +
          manShort(r.saveMonth) + '(연료비+자동차세, 연 ' + manShort(r.saveYear) + ')으로 <strong>' +
          r.payback.label + '</strong>이면 회수합니다.');
      }

      notes.push('1km당 연료비는 전기 <strong>' + won(Math.round(r.ev.costPerKm)) + '원</strong>, 기름 <strong>' +
        won(Math.round(r.ice.costPerKm)) + '원</strong>입니다.');
    }

    if (state.slowRatio < 30 && sub.price > 0) {
      warn = true;
      notes.push('완속 충전 비율이 ' + state.slowRatio + '%로 낮습니다. 급속 위주로 충전하면 단가가 올라 회수 기간이 길어집니다.');
    }
    if (r.paybackMonths !== null && r.paybackMonths > 120) {
      notes.push('회수에 10년 넘게 걸립니다. 주행거리가 짧다면 전기차의 연료비 이점이 작아집니다.');
    }
    if (r.subsidy.extra.parts.length) {
      notes.push('추가 지원 ' + manShort(r.subsidy.extra.total) + '이 국비·지방비와 별도로 더해졌습니다.');
    }

    el.insight.innerHTML = notes.join(' ');
    el.insight.classList.toggle('is-warn', warn);
    el.insight.classList.toggle('is-ok', !warn && sub.price > 0);
  }

  function renderPayback(r) {
    var body = el.paybackTable.tBodies[0];
    if (!(r.subsidy.price > 0)) {
      body.innerHTML = '<tr><td colspan="4">차량 가격을 입력하면 표시됩니다.</td></tr>';
      return;
    }
    var gap = Math.max(0, r.priceGap);
    body.innerHTML = r.years.map(function (y) {
      var diff = y.cumulative - gap;
      var cell = diff >= 0 ? '+' + manShort(diff) : '−' + manShort(Math.abs(diff));
      var cls = diff >= 0 ? ' class="is-pass"' : '';
      return '<tr><th scope="row">' + y.year + '년</th><td>' + manShort(y.save) +
        '</td><td>' + manShort(y.cumulative) + '</td><td' + cls + '>' + (gap === 0 ? '+' + manShort(y.cumulative) : cell) +
        '</td></tr>';
    }).join('');
  }

  function renderMileage(r) {
    var rows = E.mileageTable(inputs());
    var hasPrice = r.subsidy.price > 0;
    el.mileageTable.tBodies[0].innerHTML = rows.map(function (row) {
      return '<tr' + (row.isBase ? ' class="is-base"' : '') + '>' +
        '<th scope="row">' + won(row.monthlyKm) + 'km</th>' +
        '<td>' + manShort(row.saveYear) + '</td>' +
        '<td>' + (hasPrice ? row.paybackLabel : '—') + '</td></tr>';
    }).join('');
  }

  function renderFuelBoxes(r) {
    var ev = r.ev;
    var ice = r.ice;

    el.evBox.innerHTML =
      '<div class="fuel-title"><span>전기 월 충전비</span><strong>' + wonKo(ev.costMonth) + '</strong></div>' +
      '<div class="fuel-lines">' +
      '<div class="fuel-line"><span>월 충전량</span><b>' + numText(ev.kwhMonth, 1) + ' kWh</b></div>' +
      '<div class="fuel-line"><span>평균 충전단가</span><b>' + wonKo(ev.avgPrice) + '/kWh</b></div>' +
      '<div class="fuel-line"><span>1km당</span><b>' + wonKo(ev.costPerKm) + '</b></div>' +
      '<div class="fuel-line"><span>연간 충전비</span><b>' + manShort(ev.costYear) + '</b></div>' +
      '</div>' +
      '<p class="fuel-note">완속 ' + state.slowRatio + '% · 급속 ' + (100 - state.slowRatio) + '% 기준입니다. ' +
      '전기요금 인상·민간 충전기 요금은 위 단가에 직접 넣어 보세요.</p>';

    el.iceBox.innerHTML =
      '<div class="fuel-title"><span>기름 월 주유비</span><strong>' + wonKo(ice.costMonth) + '</strong></div>' +
      '<div class="fuel-lines">' +
      '<div class="fuel-line"><span>월 주유량</span><b>' + numText(ice.litersMonth, 1) + ' L</b></div>' +
      '<div class="fuel-line"><span>1km당</span><b>' + wonKo(ice.costPerKm) + '</b></div>' +
      '<div class="fuel-line"><span>연간 주유비</span><b>' + manShort(ice.costYear) + '</b></div>' +
      '<div class="fuel-line"><span>자동차세</span><b>' + manShort(r.tax.total) + '</b></div>' +
      '</div>' +
      '<p class="fuel-note">전기차 자동차세 13만원과 비교하면 연 <strong>' + manShort(r.tax.saving) + '</strong> 차이입니다. ' +
      '전기차는 차령 경감이 없어 해마다 같은 13만원입니다.</p>';
  }

  function renderSticky(r) {
    if (!el.sticky) return;
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');
    el.stickyPrice.textContent = manShort(r.subsidy.realPrice);
    el.stickyPayback.textContent = r.subsidy.price > 0 ? r.payback.label : '—';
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
    var r = E.evaluate(inputs());
    var sub = r.subsidy;
    var lines = [
      '⚡ ' + sub.national.year + ' 전기차 보조금·유지비 계산',
      '· ' + manShort(sub.price) + ' · ' + E.classOf(state.classId).label + ' · ' +
        E.regionOf(state.regionId).label + '(지방비 ' + sub.local.ratio + '%)',
      '· 국비 ' + manShort(sub.national.amount) + ' + 지방비 ' + manShort(sub.local.amount) +
        (sub.extra.total > 0 ? ' + 추가 ' + manShort(sub.extra.total) : '') + ' = 보조금 ' + manShort(sub.total),
      '· 예상 실구매가 ' + manShort(sub.realPrice),
      '· 월 ' + won(state.monthlyKm) + 'km · 전비 ' + state.efficiency + 'km/kWh → 월 충전비 ' + wonKo(r.ev.costMonth) +
        ' (기름 ' + wonKo(r.ice.costMonth) + ')',
      '· 연 절감 ' + manShort(r.saveYear) + ' · 차액 회수 ' + r.payback.label
    ];
    if (r.tax.saving > 0) lines.push('· 자동차세 연 ' + manShort(r.tax.total) + ' → 13만원 (연 ' + manShort(r.tax.saving) + ' 절감)');
    var url = shareUrl();
    if (url) lines.push('', '전기차 보조금 계산기 → ' + url);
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
    el.promoHeading.textContent = coupang.heading || '충전 기다리는 20분, 이제는 집안일';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🔌') + '</span>' +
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

        if (name === 'classId') {
          state.classId = E.classOf(value).id;
          refresh();
        }
        if (name === 'year') {
          state.year = value === '2026' ? 2026 : 2027;
          refresh();
        }
      });
    });

    el.price.addEventListener('input', function () {
      state.price = clamp(moneyValue(el.price.value), E.LIMITS.price.min, E.LIMITS.price.max);
      el.priceText.textContent = manShort(state.price).replace('.0', '');
      el.factorText.textContent = E.priceFactor(state.price, state.year).label + ' ' + E.priceFactor(state.price, state.year).short;
      refreshResultOnly();
    });
    bindMoneyField(el.price, function () { return state.price; });
    $$('.chips [data-price]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.price = Number(b.getAttribute('data-price'));
        el.price.value = moneyText(state.price);
        refresh();
      });
    });

    el.national.addEventListener('input', function () {
      state.national = clamp(moneyValue(el.national.value), E.LIMITS.national.min, E.LIMITS.national.max);
      refreshResultOnly();
    });
    bindMoneyField(el.national, function () { return state.national; });
    $$('.chips [data-national]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.national = Number(b.getAttribute('data-national'));
        el.national.value = moneyText(state.national);
        refresh();
      });
    });

    el.regionSel.addEventListener('change', function () {
      var region = E.regionOf(el.regionSel.value);
      state.regionId = region.id;
      state.localRatio = region.ratio;
      refresh();
    });
    el.localRatio.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.localRatio.value));
      state.localRatio = isFinite(v) ? clamp(v, 0, 200) : 0;
      el.localRatioBadge.textContent = '국비의 ' + (Math.round(state.localRatio * 10) / 10) + '%';
      refreshResultOnly();
    });

    el.youthChk.addEventListener('change', function () { state.youth = el.youthChk.checked; refresh(); });
    el.lowIncomeChk.addEventListener('change', function () { state.lowIncome = el.lowIncomeChk.checked; refresh(); });
    el.transitionChk.addEventListener('change', function () { state.transition = el.transitionChk.checked; refresh(); });
    el.childrenSel.addEventListener('change', function () {
      state.children = parseInt(pkRawNum(el.childrenSel.value), 10) || 0;
      refresh();
    });

    el.mileage.addEventListener('input', function () {
      state.monthlyKm = clamp(moneyValue(el.mileage.value), 0, 20000);
      refreshResultOnly();
    });
    bindMoneyField(el.mileage, function () { return state.monthlyKm; });
    $$('.chips [data-mileage]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.monthlyKm = Number(b.getAttribute('data-mileage'));
        el.mileage.value = moneyText(state.monthlyKm);
        refresh();
      });
    });

    el.efficiency.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.efficiency.value));
      state.efficiency = isFinite(v) ? clamp(v, 1, 20) : 5.5;
      refreshResultOnly();
    });

    el.slowRatio.addEventListener('input', function () {
      state.slowRatio = clamp(parseInt(pkRawNum(el.slowRatio.value), 10) || 0, 0, 100);
      el.slowRatioOut.textContent = state.slowRatio + '%';
      el.fastRatioOut.textContent = '급속 ' + (100 - state.slowRatio) + '%';
      refreshResultOnly();
    });

    ['slowPrice', 'fastPrice'].forEach(function (key) {
      el[key].addEventListener('input', function () {
        var v = parseFloat(pkRawNum(el[key].value));
        state[key] = isFinite(v) ? clamp(v, 0, 2000) : 0;
        refreshResultOnly();
      });
    });

    el.icePrice.addEventListener('input', function () {
      state.icePrice = clamp(moneyValue(el.icePrice.value), 0, E.LIMITS.icePrice.max);
      refreshResultOnly();
    });
    bindMoneyField(el.icePrice, function () { return state.icePrice; });
    $$('.chips [data-ice-price]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.icePrice = Number(b.getAttribute('data-ice-price'));
        el.icePrice.value = moneyText(state.icePrice);
        refresh();
      });
    });

    el.iceMileage.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.iceMileage.value));
      state.iceMileage = isFinite(v) ? clamp(v, 1, 60) : 13;
      refreshResultOnly();
    });
    el.fuelPrice.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.fuelPrice.value));
      state.fuelPrice = isFinite(v) ? clamp(v, 0, 5000) : E.RULES.fuelDefault;
      refreshResultOnly();
    });
    el.engineCc.addEventListener('input', function () {
      state.engineCc = clamp(moneyValue(el.engineCc.value), 0, 10000);
      refreshResultOnly();
    });
    bindMoneyField(el.engineCc, function () { return state.engineCc; });
    $$('.chips [data-cc]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.engineCc = Number(b.getAttribute('data-cc'));
        el.engineCc.value = moneyText(state.engineCc);
        refresh();
      });
    });

    el.shareBtn.addEventListener('click', doShare);
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    buildRegionOptions();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = E.DATA_DATE;
    el.dataDate.setAttribute('datetime', E.DATA_DATE);
    el.slowRatioOut.textContent = state.slowRatio + '%';
    el.fastRatioOut.textContent = '급속 ' + (100 - state.slowRatio) + '%';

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
