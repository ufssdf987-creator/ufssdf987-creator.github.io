/*!
 * app.js — 청년도약계좌·청년 주택드림 청약통장 계산기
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

  var H = window.YouthCalc;
  var CFG = window.APP_CONFIG || {};
  if (!H) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'yvs.state.v1';
  var THEME_KEY = 'yvs.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function pct(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return v.toFixed(digits === undefined ? 2 : digits) + '%';
  }

  /** 3,527만원 · 1억 2,345만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return sign + eok + '억원';
      return sign + eok + '억 ' + nf.format(man) + '만원';
    }
    if (n >= 10000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    return sign + nf.format(n) + '원';
  }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'leap',
    leap: {
      monthly: 500000,
      tier: 't1',
      months: 60,
      base1: 4.5,
      pref: 1.0,
      rateAfter: 4.0,
      householdSize: 3,
      householdIncome: 6000000
    },
    mid: {
      when: 36,
      midRate: 1.0
    },
    house: {
      rate: 4.5,
      taxFree: true,
      deduct: true,
      marginal: 16.5
    }
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    var l = raw.leap;
    if (l && typeof l === 'object') {
      ['monthly', 'base1', 'pref', 'rateAfter', 'householdIncome'].forEach(function (k) {
        var v = parseFloat(l[k]);
        if (isFinite(v) && v >= 0) state.leap[k] = v;
      });
      var mo = parseInt(l.months, 10);
      if (isFinite(mo) && mo >= 1 && mo <= 60) state.leap.months = mo;
      if (H.TIER_MAP[l.tier]) state.leap.tier = l.tier;
      var hs = parseInt(l.householdSize, 10);
      if (isFinite(hs) && hs >= 1 && hs <= 6) state.leap.householdSize = hs;
    }

    var m = raw.mid;
    if (m && typeof m === 'object') {
      var w = parseInt(m.when, 10);
      if (isFinite(w) && H.MID_MONTHS.indexOf(w) >= 0) state.mid.when = w;
      var mr = parseFloat(m.midRate);
      if (isFinite(mr) && mr >= 0) state.mid.midRate = mr;
    }

    var h = raw.house;
    if (h && typeof h === 'object') {
      var r = parseFloat(h.rate);
      if (isFinite(r) && r >= 0) state.house.rate = r;
      var mm = parseFloat(h.marginal);
      if (isFinite(mm) && mm >= 0) state.house.marginal = mm;
      if (typeof h.taxFree === 'boolean') state.house.taxFree = h.taxFree;
      if (typeof h.deduct === 'boolean') state.house.deduct = h.deduct;
    }

    if (raw.tab === 'leap' || raw.tab === 'mid' || raw.tab === 'house') state.tab = raw.tab;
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
    el.tabLeap = $('#tabLeap');
    el.tabMid = $('#tabMid');
    el.tabHouse = $('#tabHouse');
    el.panelLeap = $('#panelLeap');
    el.panelMid = $('#panelMid');
    el.panelHouse = $('#panelHouse');

    el.lpMonthly = $('#lpMonthly');
    el.lpMonthlyBadge = $('#lpMonthlyBadge');
    el.lpChips = $('#lpChips');
    el.lpMonths = $('#lpMonths');
    el.lpMonthsBadge = $('#lpMonthsBadge');
    el.lpBase1 = $('#lpBase1');
    el.lpPref = $('#lpPref');
    el.lpRateAfter = $('#lpRateAfter');
    el.lpRateBox = $('#lpRateBox');
    el.lpRateSummary = $('#lpRateSummary');
    el.lpRateReadout = $('#lpRateReadout');
    el.lpResultCard = $('#lpResultCard');
    el.lpResultLabel = $('#lpResultLabel');
    el.lpAmount = $('#lpAmount');
    el.lpUnit = $('#lpUnit');
    el.lpSub = $('#lpSub');
    el.lpBadge = $('#lpBadge');
    el.lpRows = $('#lpRows');
    el.lpPrincipal = $('#lpPrincipal');
    el.lpGov = $('#lpGov');
    el.lpInterest = $('#lpInterest');
    el.lpTaxSaved = $('#lpTaxSaved');
    el.lpInsight = $('#lpInsight');
    el.lpTierBox = $('#lpTierBox');
    el.lpTierTable = $('#lpTierTable');
    el.shareLeap = $('#shareLeap');
    el.lpHouseSize = $('#lpHouseSize');
    el.lpHouseIncome = $('#lpHouseIncome');
    el.lpHouseBox = $('#lpHouseBox');
    el.lpHouseCap = $('#lpHouseCap');
    el.lpHouseRows = $('#lpHouseRows');
    el.lpHouseInsight = $('#lpHouseInsight');

    el.mtMidRate = $('#mtMidRate');
    el.mtMidRateBadge = $('#mtMidRateBadge');
    el.mtRateTable = $('#mtRateTable');
    el.mtResultCard = $('#mtResultCard');
    el.mtResultLabel = $('#mtResultLabel');
    el.mtAmount = $('#mtAmount');
    el.mtSub = $('#mtSub');
    el.mtBadge = $('#mtBadge');
    el.mtRows = $('#mtRows');
    el.mtHere = $('#mtHere');
    el.mtFull = $('#mtFull');
    el.mtGain = $('#mtGain');
    el.mtGovLoss = $('#mtGovLoss');
    el.mtInsight = $('#mtInsight');
    el.mtTableBox = $('#mtTableBox');
    el.mtTable = $('#mtTable');
    el.shareMid = $('#shareMid');

    el.hdMonthly = $('#hdMonthly');
    el.hdMonthlyBadge = $('#hdMonthlyBadge');
    el.hdRate = $('#hdRate');
    el.hdRateBadge = $('#hdRateBadge');
    el.hdTaxFree = $('#hdTaxFree');
    el.hdDeduct = $('#hdDeduct');
    el.hdMarginal = $('#hdMarginal');
    el.hdResultCard = $('#hdResultCard');
    el.hdResultLabel = $('#hdResultLabel');
    el.hdDiff = $('#hdDiff');
    el.hdDiffUnit = $('#hdDiffUnit');
    el.hdSub = $('#hdSub');
    el.hdBadge = $('#hdBadge');
    el.hdRowLeap = $('#hdRowLeap');
    el.hdLeap = $('#hdLeap');
    el.hdBarLeap = $('#hdBarLeap');
    el.hdLeapNote = $('#hdLeapNote');
    el.hdRowHouse = $('#hdRowHouse');
    el.hdHouse = $('#hdHouse');
    el.hdBarHouse = $('#hdBarHouse');
    el.hdHouseNote = $('#hdHouseNote');
    el.hdLeapBenefit = $('#hdLeapBenefit');
    el.hdHouseBenefit = $('#hdHouseBenefit');
    el.hdDeductSaving = $('#hdDeductSaving');
    el.hdBenefitDiff = $('#hdBenefitDiff');
    el.hdInsight = $('#hdInsight');
    el.hdTableBox = $('#hdTableBox');
    el.hdTable = $('#hdTable');
    el.shareHouse = $('#shareHouse');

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

  /* ── 탭 ───────────────────────────────────────────────── */
  var TABS = ['leap', 'mid', 'house'];
  function setTab(tab, focus) {
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'leap';
    var map = { leap: [el.tabLeap, el.panelLeap], mid: [el.tabMid, el.panelMid], house: [el.tabHouse, el.panelHouse] };
    TABS.forEach(function (key) {
      var pair = map[key];
      var on = key === state.tab;
      pair[0].classList.toggle('is-active', on);
      pair[0].setAttribute('aria-selected', String(on));
      pair[0].tabIndex = on ? 0 : -1;
      pair[1].hidden = !on;
      pair[1].classList.toggle('is-active', on);
    });
    if (focus) map[state.tab][0].focus();
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + state.tab);
    } catch (e) { /* file:// 등 */ }
    saveState();
  }

  function initTabs() {
    el.tabLeap.addEventListener('click', function () { setTab('leap'); });
    el.tabMid.addEventListener('click', function () { setTab('mid'); });
    el.tabHouse.addEventListener('click', function () { setTab('house'); });
    $$('.tabs .tab').forEach(function (tab) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(state.tab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    var hash = (location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'leap');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small) {
    return '<div class="bd-row">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(segment, active) {
    $$('.segmented[data-segment="' + segment + '"] button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-value') === active);
    });
  }

  function money(n) { return won(n) + '원'; }

  /* ── 탭 1: 도약 만기 ─────────────────────────────────── */
  function leapInput() {
    return {
      monthly: state.leap.monthly,
      tier: state.leap.tier,
      months: state.leap.months,
      base1: state.leap.base1,
      pref: state.leap.pref,
      rateAfter: state.leap.rateAfter,
      midRate: state.mid.midRate,
      householdSize: state.leap.householdSize,
      householdIncome: state.leap.householdIncome
    };
  }

  function syncLeapForm() {
    var l = state.leap;
    syncSegments('income', l.tier);
    if (document.activeElement !== el.lpMonthly) el.lpMonthly.value = String(Math.round(l.monthly));
    if (document.activeElement !== el.lpMonths) el.lpMonths.value = String(l.months);
    if (document.activeElement !== el.lpBase1) el.lpBase1.value = String(l.base1);
    if (document.activeElement !== el.lpPref) el.lpPref.value = String(l.pref);
    if (document.activeElement !== el.lpRateAfter) el.lpRateAfter.value = String(l.rateAfter);
    if (document.activeElement !== el.lpHouseIncome) el.lpHouseIncome.value = String(Math.round(l.householdIncome));
    el.lpHouseSize.value = String(l.householdSize);

    $$('.chips [data-lp-amount]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-lp-amount')) === l.monthly);
    });
    $$('.chips [data-lp-months]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-lp-months')) === l.months);
    });
  }

  function renderLeap() {
    var l = state.leap;
    var r = H.leap(leapInput());

    el.lpMonthlyBadge.textContent = '총 납입 ' + wonShort(r.principal);
    el.lpMonthsBadge.textContent = r.months + '개월' + (r.maturity ? ' (만기)' : ' (중도해지)');
    el.lpRateReadout.innerHTML = '<strong>' + (r.rate1).toFixed(1) + '%</strong><span>1~3년 → ' +
      (r.rate2).toFixed(1) + '%</span>';
    el.lpRateSummary.textContent = '1~3년 ' + r.rate1.toFixed(1) + '% → ' + r.rate2.toFixed(1) + '%';

    el.lpResultLabel.textContent = r.maturity
      ? '만기 수령액 (비과세)'
      : (r.after3 ? '3년 경과 후 해지 수령액' : '중도해지 수령액 (과세)');
    el.lpAmount.textContent = won(r.maturityAmount);
    el.lpUnit.textContent = '원';
    el.lpSub.textContent = '월 ' + wonShort(r.monthly) + ' · ' + r.months + '개월 · 총급여 ' + r.tierLabel;

    if (r.maturity) {
      el.lpBadge.textContent = r.govPaid > 0 ? '기여금 100% · 비과세' : '비과세만';
      el.lpBadge.setAttribute('data-tier', r.govPaid > 0 ? '1' : '2');
    } else if (r.after3) {
      el.lpBadge.textContent = '기여금 60% · 비과세';
      el.lpBadge.setAttribute('data-tier', '2');
    } else {
      el.lpBadge.textContent = '기여금 0% · 15.4% 과세';
      el.lpBadge.setAttribute('data-tier', '3');
    }

    var govSmall = r.maturity ? '월 ' + won(r.govMonthly) + '원 × ' + r.months + '개월'
      : (r.after3 ? '월 ' + won(r.govMonthly) + '원의 60%' : '3년 미만 — 미지급');
    el.lpRows.innerHTML =
      row('본인 납입 원금', money(r.principal), '월 ' + wonShort(r.monthly) + ' × ' + r.months + '개월') +
      row('정부기여금', money(r.govPaid), govSmall) +
      row('은행 이자 (원금분)', money(r.interestPrincipal), r.rate1 === r.rate2 ? r.rate1.toFixed(1) + '%' : r.rate1.toFixed(1) + '% → ' + r.rate2.toFixed(1) + '%') +
      row('정부기여금 이자', money(r.interestGov), r.govPaid > 0 ? '같은 이율로 적립' : '—') +
      row('이자소득세', r.taxFree ? '0원' : '-' + money(r.tax), r.taxFree ? '비과세' : '15.4%') +
      row('비과세 절세액', r.taxSaved > 0 ? '+' + money(r.taxSaved) : '0원', '15.4% 대비') +
      '<div class="bd-row total"><span class="bd-label">' + (r.maturity ? '만기 수령액' : '해지 수령액') +
      '</span><span class="bd-value">' + money(r.maturityAmount) + '</span></div>';

    el.lpPrincipal.textContent = money(r.principal);
    el.lpGov.textContent = money(r.govPaid);
    el.lpInterest.textContent = money(r.netInterest);
    el.lpTaxSaved.textContent = money(r.taxSaved);

    var notes = [];
    if (r.maturity) {
      notes.push('<strong>원금보다 ' + wonShort(r.totalBenefit) + ' 더 받습니다.</strong> 정부기여금 ' +
        wonShort(r.govPaid) + '과 비과세 ' + wonShort(r.taxSaved) + '이 붙은 결과입니다. 같은 혜택을 일반 과세 적금으로 받으려면 연 ' +
        pct(r.equivalentRate, 1) + ' 금리가 필요합니다.');
      if (r.govPaid === 0) {
        notes.push('총급여 6,000만원을 넘으면 정부기여금은 없고 이자 비과세만 적용됩니다.');
      } else if (r.monthly < 700000) {
        notes.push('월 70만원까지 채우면 기여금이 월 ' + won(H.govMonthly(700000, l.tier)) + '원까지 늘어납니다.');
      }
    } else if (r.after3) {
      notes.push('<strong>3년을 채워 기여금 60%와 비과세는 지켰습니다.</strong> 다만 5년 만기보다 기여금 ' +
        wonShort(r.govLost) + ', 우대금리만큼 덜 받습니다. 5년까지 두면 ' +
        wonShort(H.leap({ monthly: l.monthly, tier: l.tier, months: 60, base1: l.base1, pref: l.pref, rateAfter: l.rateAfter }).maturityAmount - r.maturityAmount) +
        ' 더 받습니다.');
    } else {
      var at3 = H.leap({ monthly: l.monthly, tier: l.tier, months: 36, base1: l.base1, pref: l.pref, rateAfter: l.rateAfter, midRate: state.mid.midRate });
      notes.push('<strong>3년을 채우지 못해 정부기여금 ' + wonShort(r.govFull) + '을 모두 잃었습니다.</strong> 이자에도 15.4% 세금이 붙습니다. 같은 금액으로 3년을 채우면 그 시점 수령액은 ' +
        wonShort(at3.maturityAmount) + '(기여금 60%·비과세)입니다.');
    }
    el.lpInsight.innerHTML = notes.join(' ');
    el.lpInsight.classList.toggle('is-ok', r.maturity || (r.after3 && r.months === 60));
    el.lpInsight.classList.toggle('is-warn', !r.after3);

    /* 소득구간별 표 */
    el.lpTierTable.tBodies[0].innerHTML = H.tierTable(leapInput()).map(function (t) {
      var now = t.tier === l.tier;
      return '<tr' + (now ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + t.short + (now ? '<small>적용</small>' : '') + '</th>' +
        '<td>' + won(t.govMonthly) + '원</td>' +
        '<td>' + won(t.govPaid) + '원</td>' +
        '<td>' + won(t.maturityAmount) + '원</td></tr>';
    }).join('');

    /* 가구소득 요건 */
    var size = l.householdSize;
    var cap = Math.round(H.median2027(size) * H.HOUSEHOLD_RATIO);
    el.lpHouseCap.textContent = money(cap);
    el.lpHouseRows.innerHTML = [1, 2, 3, 4, 5, 6, 7].map(function (n) {
      var c = Math.round(H.median2027(n) * H.HOUSEHOLD_RATIO);
      return '<div class="cap-row' + (n === size ? ' is-on' : '') + '"><span>' + n + '인 가구</span><b>' +
        won(c) + '원</b></div>';
    }).join('');
    var hh = l.householdIncome;
    if (hh > 0) {
      var ok = hh <= cap;
      el.lpHouseInsight.innerHTML = ok
        ? '가구 월소득 <strong>' + won(hh) + '원</strong>은 ' + size + '인 가구 한도 ' + won(cap) + '원 이하로 <strong>요건을 충족</strong>합니다.'
        : '가구 월소득 <strong>' + won(hh) + '원</strong>은 ' + size + '인 가구 한도 ' + won(cap) + '원을 <strong>' + won(hh - cap) + '원 넘습니다.</strong> 가입 심사에서는 건강보험료·소득 자료로 다시 판정합니다.';
      el.lpHouseInsight.classList.toggle('is-warn-text', !ok);
    } else {
      el.lpHouseInsight.textContent = '가구 월소득을 넣으면 요건 충족 여부를 알려 드립니다.';
      el.lpHouseInsight.classList.remove('is-warn-text');
    }
  }

  /* ── 탭 2: 중도해지 ─────────────────────────────────── */
  function midInput() {
    return {
      monthly: state.leap.monthly,
      tier: state.leap.tier,
      months: state.mid.when,
      base1: state.leap.base1,
      pref: state.leap.pref,
      rateAfter: state.leap.rateAfter,
      midRate: state.mid.midRate
    };
  }

  function syncMidForm() {
    syncSegments('when', String(state.mid.when));
    if (document.activeElement !== el.mtMidRate) el.mtMidRate.value = String(state.mid.midRate);
    el.mtMidRateBadge.textContent = '연 ' + state.mid.midRate.toFixed(1) + '%';
  }

  function renderMid() {
    var res = H.midterm(midInput());
    var r = res.byMonth[state.mid.when] || res.after3;

    el.mtResultLabel.textContent = r.maturity ? '5년 만기 수령액' : (r.months / 12) + '년에 해지하면 받는 돈';
    el.mtAmount.textContent = won(r.maturityAmount);
    el.mtSub.textContent = '월 ' + wonShort(r.monthly) + ' · ' + r.months + '개월 · ' +
      (r.maturity ? '기여금 100% · 비과세' : (r.after3 ? '기여금 60% · 비과세' : '기여금 0% · 15.4% 과세'));

    if (r.maturity) {
      el.mtBadge.textContent = '기여금 100%';
      el.mtBadge.setAttribute('data-tier', '1');
    } else if (r.after3) {
      el.mtBadge.textContent = '기여금 60%';
      el.mtBadge.setAttribute('data-tier', '2');
    } else {
      el.mtBadge.textContent = '기여금 0%';
      el.mtBadge.setAttribute('data-tier', '3');
    }

    el.mtRows.innerHTML =
      row('본인 납입 원금', money(r.principal), '월 ' + won(r.monthly) + '원 × ' + r.months + '개월') +
      row('정부기여금', money(r.govPaid), r.govPaid > 0 ? '기여금 100% 중 ' + Math.round(r.govFactor * 100) + '%' : '3년 미만 — 미지급') +
      row('은행 이자', money(r.grossInterest), r.maturity ? '약정 ' + r.rate1.toFixed(1) + '%' : (r.after3 ? '기본 ' + r.rate1.toFixed(1) + '% (우대 제외)' : '중도해지 ' + r.rate1.toFixed(1) + '%')) +
      row('이자소득세', r.taxFree ? '0원' : '-' + money(r.tax), r.taxFree ? '3년 경과 — 비과세' : '15.4% 과세') +
      '<div class="bd-row total"><span class="bd-label">손에 쥐는 돈</span><span class="bd-value">' +
      money(r.maturityAmount) + '</span></div>';

    el.mtHere.textContent = money(r.maturityAmount);
    el.mtFull.textContent = money(res.full.maturityAmount);
    el.mtGain.textContent = money(Math.max(0, res.full.maturityAmount - r.maturityAmount));
    el.mtGovLoss.textContent = money(Math.max(0, res.full.govPaid - r.govPaid));

    var notes = [];
    if (r.maturity) {
      notes.push('<strong>5년을 채우면 기여금 100%와 우대금리를 모두 받습니다.</strong> 3년에 깨면 기여금 ' +
        wonShort(res.govLossAt3) + '와 우대금리만큼 덜 받습니다. 급한 돈이 아니라면 만기까지 두는 쪽이 유리합니다.');
    } else if (r.after3) {
      notes.push('<strong>3년을 넘겨 기여금 60%와 비과세는 남았습니다.</strong> 5년 만기보다 ' +
        wonShort(res.full.maturityAmount - r.maturityAmount) + ' 적습니다. 3년 미만에 깼다면 기여금 0원에 15.4% 세금까지 붙었습니다.');
    } else {
      notes.push('<strong>3년 미만 해지는 손해가 큽니다.</strong> 정부기여금 ' + wonShort(res.full.govPaid * (r.months / 60)) +
        '을 받지 못하고 이자에 15.4%가 붙습니다. 같은 금액으로 3년을 채우면 그 시점 수령액은 ' +
        wonShort(res.after3.maturityAmount) + '입니다.');
    }
    if (r.months === 36) {
      notes.push('3년 경과 혜택은 가입일 기준 3년이 지난 뒤에 해지해야 확실합니다.');
    }
    el.mtInsight.innerHTML = notes.join(' ');
    el.mtInsight.classList.toggle('is-warn', !r.after3);
    el.mtInsight.classList.toggle('is-ok', r.maturity);

    /* 적용 금리 표 */
    el.mtRateTable.tBodies[0].innerHTML =
      '<tr><th scope="row">3년 미만</th><td>연 ' + state.mid.midRate.toFixed(1) + '%</td><td>은행별 중도해지이율</td></tr>' +
      '<tr><th scope="row">3년 이상</th><td>연 ' + state.leap.base1.toFixed(1) + '%</td><td>기본금리(우대 제외)</td></tr>' +
      '<tr><th scope="row">3년 이후</th><td>연 ' + Math.max(0, state.leap.rateAfter - state.leap.pref).toFixed(1) + '%</td><td>고시 기본금리</td></tr>' +
      '<tr><th scope="row">5년 만기</th><td>연 ' + (state.leap.base1 + state.leap.pref).toFixed(1) + '%</td><td>우대 포함 약정금리</td></tr>';

    /* 해지 시점별 표 */
    el.mtTable.tBodies[0].innerHTML = res.rows.map(function (x) {
      var now = x.months === state.mid.when;
      return '<tr' + (now ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + (x.months / 12) + '년' + (now ? '<small>선택</small>' : '') + '</th>' +
        '<td>' + won(x.govPaid) + '</td>' +
        '<td>' + won(x.grossInterest) + '</td>' +
        '<td>' + won(x.tax) + '</td>' +
        '<td>' + won(x.maturityAmount) + '</td></tr>';
    }).join('');
  }

  /* ── 탭 3: 주택드림 비교 ─────────────────────────────── */
  function houseInput() {
    return {
      monthly: Math.min(state.leap.monthly, 700000),
      tier: state.leap.tier,
      base1: state.leap.base1,
      pref: state.leap.pref,
      rateAfter: state.leap.rateAfter,
      midRate: state.mid.midRate,
      houseRate: state.house.rate,
      houseTaxFree: state.house.taxFree,
      houseDeduct: state.house.deduct,
      marginal: state.house.marginal,
      householdSize: state.leap.householdSize,
      householdIncome: state.leap.householdIncome
    };
  }

  function syncHouseForm() {
    if (document.activeElement !== el.hdMonthly) el.hdMonthly.value = String(Math.round(Math.min(state.leap.monthly, 700000)));
    if (document.activeElement !== el.hdRate) el.hdRate.value = String(state.house.rate);
    el.hdTaxFree.checked = state.house.taxFree;
    el.hdDeduct.checked = state.house.deduct;
    el.hdMarginal.value = String(state.house.marginal);
    $$('.chips [data-hd-amount]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-hd-amount')) === Math.min(state.leap.monthly, 700000));
    });
    $$('.chips [data-hd-rate]').forEach(function (b) {
      b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-hd-rate')) - state.house.rate) < 0.001);
    });
  }

  function renderHouse() {
    var c = H.compare(houseInput());
    var a = c.leap;
    var h = c.house;

    el.hdMonthlyBadge.textContent = '5년 총 ' + wonShort(c.monthly * 60);
    el.hdRateBadge.textContent = '연 ' + state.house.rate.toFixed(1) + '%';

    var absDiff = Math.abs(c.diff);
    el.hdResultLabel.textContent = c.winner === 'leap'
      ? '5년 뒤 청년도약계좌가 더 받는 금액'
      : (c.winner === 'house' ? '5년 뒤 주택드림이 더 받는 금액' : '5년 뒤 두 상품 차이');
    el.hdDiff.textContent = won(absDiff);
    el.hdDiffUnit.textContent = '원';
    el.hdSub.textContent = '월 ' + wonShort(c.monthly) + ' · 5년 · 도약 ' + wonShort(a.maturityAmount) +
      ' vs 주택드림 ' + wonShort(h.maturityAmount);

    if (c.winner === 'leap') {
      el.hdBadge.textContent = '도약 유리';
      el.hdBadge.setAttribute('data-tier', '1');
    } else if (c.winner === 'house') {
      el.hdBadge.textContent = '주택드림 유리';
      el.hdBadge.setAttribute('data-tier', '2');
    } else {
      el.hdBadge.textContent = '비슷함';
      el.hdBadge.setAttribute('data-tier', '2');
    }

    var maxBenefit = Math.max(a.totalBenefit, h.totalBenefit, 1);
    el.hdLeap.textContent = money(a.maturityAmount);
    el.hdHouse.textContent = money(h.maturityAmount);
    /* 막대는 원금을 뺀 순수 혜택 크기를 보여 줍니다 */
    el.hdBarLeap.style.width = Math.max(4, a.totalBenefit / maxBenefit * 100) + '%';
    el.hdBarHouse.style.width = Math.max(4, h.totalBenefit / maxBenefit * 100) + '%';
    el.hdLeapNote.textContent = '원금 ' + wonShort(a.principal) + ' + 기여금 ' + wonShort(a.govPaid) +
      ' + 이자 ' + wonShort(a.netInterest);
    el.hdHouseNote.textContent = '원금 ' + wonShort(h.principal) + ' + 이자 ' + wonShort(h.netInterest) +
      (h.deduct ? ' (소득공제 ' + wonShort(h.deductSaving) + ' 별도)' : ' (소득공제 미적용)');
    el.hdRowLeap.classList.toggle('is-better', c.winner === 'leap');
    el.hdRowHouse.classList.toggle('is-better', c.winner === 'house');

    el.hdLeapBenefit.textContent = wonShort(a.totalBenefit);
    el.hdHouseBenefit.textContent = wonShort(h.totalBenefit);
    el.hdDeductSaving.textContent = money(h.deductSaving);
    el.hdBenefitDiff.textContent = (c.benefitDiff >= 0 ? '+' : '-') + money(Math.abs(c.benefitDiff));

    var notes = [];
    if (c.winner === 'leap') {
      notes.push('<strong>도약이 ' + wonShort(absDiff) + ' 더 받습니다.</strong> 정부기여금 ' + wonShort(a.govPaid) +
        '이 결정적입니다. 다만 도약은 신규 가입이 끝나 기존 가입자만 선택할 수 있습니다.');
    } else if (c.winner === 'house') {
      notes.push('<strong>주택드림이 ' + wonShort(absDiff) + ' 더 받습니다.</strong> 4.5% 금리와 소득공제 ' +
        wonShort(h.deductSaving) + '이 도약의 기여금을 앞섰습니다. 청약 가점까지 생각하면 주택드림 쪽이 낫습니다.');
    } else {
      notes.push('두 상품의 5년 수령액이 사실상 같습니다. 청약 자격이 필요하면 주택드림, 목돈이면 도약을 고르세요.');
    }
    if (!state.house.taxFree) {
      notes.push('비과세를 끄면 이자에 15.4%가 붙어 주택드림 수령액이 ' + wonShort(h.tax) + ' 줄어듭니다.');
    }
    if (!state.house.deduct) {
      var withDeduct = H.housingDream({
        monthly: c.monthly, months: 60, rate: state.house.rate,
        taxFree: state.house.taxFree, deduct: true, marginal: state.house.marginal
      }).deductSaving;
      notes.push('소득공제를 켜면 연말정산에서 ' + wonShort(withDeduct) + '을 더 돌려받습니다.');
    }
    if (state.leap.monthly > 700000) {
      notes.push('도약 한도가 월 70만원이라 70만원 기준으로 비교했습니다.');
    }
    el.hdInsight.innerHTML = notes.join(' ');
    el.hdInsight.classList.toggle('is-ok', c.winner === 'leap');
    el.hdInsight.classList.toggle('is-warn', c.winner === 'house');

    el.hdTable.tBodies[0].innerHTML = H.compareTable(houseInput()).map(function (t) {
      var now = Math.abs(t.monthly - c.monthly) < 1;
      return '<tr' + (now ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + wonShort(t.monthly) + (now ? '<small>적용</small>' : '') + '</th>' +
        '<td>' + won(t.leap) + '</td>' +
        '<td>' + won(t.house) + '</td>' +
        '<td>' + (t.diff >= 0 ? '+' : '-') + won(Math.abs(t.diff)) + '</td></tr>';
    }).join('');
  }

  function refresh() {
    renderLeap();
    renderMid();
    renderHouse();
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

  function leapShareText() {
    var r = H.leap(leapInput());
    var lines = [
      '💰 청년도약계좌 ' + (r.maturity ? '만기' : '중도해지') + ' 수령액',
      '· 월 ' + wonShort(r.monthly) + ' × ' + r.months + '개월 · 총급여 ' + r.tierLabel,
      '· 납입 원금 ' + wonShort(r.principal),
      '· 정부기여금 ' + wonShort(r.govPaid) + (r.govFactor < 1 ? ' (' + Math.round(r.govFactor * 100) + '%)' : ''),
      '· 세후 이자 ' + wonShort(r.netInterest) + (r.taxFree ? ' (비과세)' : ' (15.4% 과세)'),
      '· 받는 돈 ' + wonShort(r.maturityAmount),
      '· 일반 적금 환산 ' + pct(r.equivalentRate, 1)
    ];
    var url = shareUrl();
    if (url) lines.push('', '청년도약계좌 계산기 → ' + url);
    return lines.join('\n');
  }

  function midShareText() {
    var res = H.midterm(midInput());
    var r = res.byMonth[state.mid.when] || res.after3;
    var lines = [
      '⏳ 청년도약계좌 중도해지 손익',
      '· 월 ' + wonShort(r.monthly) + ' · 총급여 ' + r.tierLabel,
      '· ' + (r.months / 12) + '년 해지 ' + wonShort(r.maturityAmount) + ' (' +
        (r.maturity ? '기여금 100%' : (r.after3 ? '기여금 60%' : '기여금 0% · 과세')) + ')',
      '· 5년 만기 ' + wonShort(res.full.maturityAmount),
      '· 5년까지 두면 ' + wonShort(Math.max(0, res.full.maturityAmount - r.maturityAmount)) + ' 더 받음'
    ];
    var url = shareUrl();
    if (url) lines.push('', '청년도약계좌 계산기 → ' + url);
    return lines.join('\n');
  }

  function houseShareText() {
    var c = H.compare(houseInput());
    var lines = [
      '🏠 청년도약계좌 vs 주택드림 청약통장 (5년)',
      '· 월 ' + wonShort(c.monthly) + '씩 5년',
      '· 도약 ' + wonShort(c.leap.maturityAmount) + ' (기여금 ' + wonShort(c.leap.govPaid) + ')',
      '· 주택드림 ' + wonShort(c.house.maturityAmount) + ' (' + pct(c.house.rate, 1) + ')',
      '· 차이 ' + (c.diff >= 0 ? '도약이 ' : '주택드림이 ') + wonShort(Math.abs(c.diff)) + ' 유리',
      '· 주택드림 소득공제 ' + wonShort(c.house.deductSaving)
    ];
    var url = shareUrl();
    if (url) lines.push('', '청년도약계좌 계산기 → ' + url);
    return lines.join('\n');
  }

  function legacyCopy(text) {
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

  function copyText(text) {
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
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

  function doShare(text) {
    copyText(text).then(function () {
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
    el.promoHeading.textContent = coupang.heading || '목돈 모으는 청년, 새는 돈부터';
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
  function bindLeapEvents() {
    el.lpMonthly.addEventListener('input', function () {
      state.leap.monthly = readNum(el.lpMonthly, 500000, H.LIMIT.leapMonthly.min, H.LIMIT.leapMonthly.max);
      el.hdMonthly.value = String(Math.min(state.leap.monthly, 700000));
      syncHouseForm();
      refresh();
    });
    $$('.chips [data-lp-amount]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.leap.monthly = Number(b.getAttribute('data-lp-amount'));
        el.lpMonthly.value = String(state.leap.monthly);
        syncHouseForm();
        refresh();
      });
    });
    $$('.segmented[data-segment="income"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-value');
        if (H.TIER_MAP[v]) state.leap.tier = v;
        syncLeapForm();
        refresh();
      });
    });
    el.lpMonths.addEventListener('input', function () {
      state.leap.months = Math.round(readNum(el.lpMonths, 60, 1, 60));
      $$('.chips [data-lp-months]').forEach(function (b) {
        b.classList.toggle('is-active', Number(b.getAttribute('data-lp-months')) === state.leap.months);
      });
      refresh();
    });
    $$('.chips [data-lp-months]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.leap.months = Number(b.getAttribute('data-lp-months'));
        el.lpMonths.value = String(state.leap.months);
        refresh();
      });
    });
    el.lpBase1.addEventListener('input', function () {
      state.leap.base1 = readNum(el.lpBase1, 4.5, 0, 15);
      refresh();
    });
    el.lpPref.addEventListener('input', function () {
      state.leap.pref = readNum(el.lpPref, 1, 0, 3);
      refresh();
    });
    el.lpRateAfter.addEventListener('input', function () {
      state.leap.rateAfter = readNum(el.lpRateAfter, 4, 0, 15);
      refresh();
    });
    el.lpHouseSize.addEventListener('change', function () {
      state.leap.householdSize = parseInt(pkRawNum(el.lpHouseSize.value), 10) || 3;
      refresh();
    });
    el.lpHouseIncome.addEventListener('input', function () {
      state.leap.householdIncome = readNum(el.lpHouseIncome, 0, 0, 100000000);
      refresh();
    });
    el.shareLeap.addEventListener('click', function () { doShare(leapShareText()); });
  }

  function bindMidEvents() {
    $$('.segmented[data-segment="when"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = parseInt(b.getAttribute('data-value'), 10);
        if (H.MID_MONTHS.indexOf(v) >= 0) state.mid.when = v;
        syncMidForm();
        refresh();
      });
    });
    el.mtMidRate.addEventListener('input', function () {
      state.mid.midRate = readNum(el.mtMidRate, 1, 0, 10);
      syncMidForm();
      refresh();
    });
    el.shareMid.addEventListener('click', function () { doShare(midShareText()); });
  }

  function bindHouseEvents() {
    el.hdMonthly.addEventListener('input', function () {
      state.leap.monthly = readNum(el.hdMonthly, 500000, H.LIMIT.leapMonthly.min, 700000);
      el.lpMonthly.value = String(Math.round(state.leap.monthly));
      syncLeapForm();
      refresh();
    });
    $$('.chips [data-hd-amount]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.leap.monthly = Number(b.getAttribute('data-hd-amount'));
        el.lpMonthly.value = String(state.leap.monthly);
        el.hdMonthly.value = String(state.leap.monthly);
        syncLeapForm();
        syncHouseForm();
        refresh();
      });
    });
    el.hdRate.addEventListener('input', function () {
      state.house.rate = readNum(el.hdRate, 4.5, 0, 15);
      refresh();
    });
    $$('.chips [data-hd-rate]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.house.rate = Number(b.getAttribute('data-hd-rate'));
        el.hdRate.value = String(state.house.rate);
        syncHouseForm();
        refresh();
      });
    });
    el.hdTaxFree.addEventListener('change', function () {
      state.house.taxFree = el.hdTaxFree.checked;
      refresh();
    });
    el.hdDeduct.addEventListener('change', function () {
      state.house.deduct = el.hdDeduct.checked;
      refresh();
    });
    el.hdMarginal.addEventListener('change', function () {
      state.house.marginal = parseFloat(pkRawNum(el.hdMarginal.value)) || 16.5;
      refresh();
    });
    el.shareHouse.addEventListener('click', function () { doShare(houseShareText()); });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = H.DATA_DATE;
    el.dataDate.setAttribute('datetime', H.DATA_DATE);

    syncLeapForm();
    syncMidForm();
    syncHouseForm();
    bindLeapEvents();
    bindMidEvents();
    bindHouseEvents();
    initTabs();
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
