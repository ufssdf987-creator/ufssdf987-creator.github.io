/*!
 * app.js — 은퇴자금·노후생활비 시뮬레이터 (계산은 calc.js, 수익화 설정은 config.js)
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

  var C = window.RetireCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'rst.state.v1';
  var THEME_KEY = 'rst.theme';
  var TABS = ['plan', 'flow', 'living'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 3억 5,347만원 · 2,400만원 · 85만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return sign + eok + '억원';
      if (man >= 10000) return sign + eok + '억 ' + nf.format(Math.floor(man / 10000)) + '만 ' + nf.format(man % 10000) + '원';
      return sign + eok + '억 ' + nf.format(man) + '만원';
    }
    if (n >= 10000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    return sign + nf.format(n) + '원';
  }

  function percent(v, digits) {
    var d = digits === undefined ? 1 : digits;
    var n = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    return (n % 1 === 0 ? n.toFixed(0) : n.toFixed(d)) + '%';
  }

  /** 10,000원 아래로 내려 반올림 — '쓸 수 있는 최대 금액'이므로 넘지 않게 */
  function floorMan(v) { return Math.floor(Math.max(0, v) / 10000) * 10000; }

  function ageText(a) { return isFinite(a) ? Math.floor(a) + '세' : '-'; }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'plan',
    age: 40,
    retireAge: 60,
    lifeExp: 90,
    assets: 50000000,
    saving: 500000,
    preReturn: 6,
    postReturn: 3.5,
    nps: 900000,
    pension: 500000,
    pensionStart: 55,
    living: 2400000,
    inflation: 2.2,
    example: true
  };

  var FIELDS = {
    age: { min: 18, max: 90, step: 1, int: true },
    retireAge: { min: 18, max: 95, step: 1, int: true },
    assets: { min: 0, max: 10000000000, step: 1 },
    saving: { min: 0, max: 100000000, step: 1 },
    preReturn: { min: -10, max: 20, step: 1 },
    postReturn: { min: -5, max: 15, step: 1 },
    nps: { min: 0, max: 10000000, step: 1 },
    pension: { min: 0, max: 10000000, step: 1 },
    living: { min: 0, max: 50000000, step: 1 },
    inflation: { min: 0, max: 10, step: 1 }
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    Object.keys(FIELDS).forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v)) state[k] = v;
    });
    var life = parseInt(raw.lifeExp, 10);
    if ([85, 90, 95, 100].indexOf(life) >= 0) state.lifeExp = life;
    var ps = parseInt(raw.pensionStart, 10);
    if ([55, 60, 70].indexOf(ps) >= 0) state.pensionStart = ps;
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  function opts(extra) {
    var base = {
      age: state.age,
      retireAge: state.retireAge,
      lifeExp: state.lifeExp,
      assets: state.assets,
      saving: state.saving,
      preReturn: state.preReturn,
      postReturn: state.postReturn,
      nps: state.nps,
      pension: state.pension,
      pensionStart: state.pensionStart,
      living: state.living,
      inflation: state.inflation
    };
    if (extra) Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
    return base;
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    ['tabPlan', 'tabFlow', 'tabLiving', 'panelPlan', 'panelFlow', 'panelLiving'].forEach(function (id) {
      el[id] = $('#' + id);
    });

    el.qsAssets = $('#qsAssets');
    el.qsDepletion = $('#qsDepletion');
    el.qsLiving = $('#qsLiving');

    el.inAge = $('#inAge');
    el.ageBadge = $('#ageBadge');
    el.inRetireAge = $('#inRetireAge');
    el.retireBadge = $('#retireBadge');
    el.inAssets = $('#inAssets');
    el.assetsBadge = $('#assetsBadge');
    el.inSaving = $('#inSaving');
    el.savingBadge = $('#savingBadge');
    el.inPreReturn = $('#inPreReturn');
    el.preBadge = $('#preBadge');
    el.inPostReturn = $('#inPostReturn');
    el.postBadge = $('#postBadge');
    el.inNps = $('#inNps');
    el.npsBadge = $('#npsBadge');
    el.inPension = $('#inPension');
    el.pensionBadge = $('#pensionBadge');
    el.inLiving = $('#inLiving');
    el.livingBadge = $('#livingBadge');
    el.inInflation = $('#inInflation');
    el.inflationBadge = $('#inflationBadge');

    el.planResultLabel = $('#planResultLabel');
    el.planAssets = $('#planAssets');
    el.exampleNote = $('#exampleNote');
    el.planSub = $('#planSub');
    el.planTier = $('#planTier');
    el.splitPrincipal = $('#splitPrincipal');
    el.splitGain = $('#splitGain');
    el.splitPrincipalText = $('#splitPrincipalText');
    el.splitGainText = $('#splitGainText');
    el.planRows = $('#planRows');
    el.goalLivingCell = $('#goalLivingCell');
    el.goalLivingOut = $('#goalLivingOut');
    el.goalLivingNote = $('#goalLivingNote');
    el.goalNeedCell = $('#goalNeedCell');
    el.goalNeedOut = $('#goalNeedOut');
    el.goalNeedNote = $('#goalNeedNote');
    el.statLiving = $('#statLiving');
    el.statIncome = $('#statIncome');
    el.statShortfall = $('#statShortfall');
    el.statExtra = $('#statExtra');
    el.planInsight = $('#planInsight');
    el.groupHint = $('#groupHint');
    el.groupTable = $('#groupTable');
    el.sharePlan = $('#sharePlan');

    el.flowReadout = $('#flowReadout');
    el.flowPlanReadout = $('#flowPlanReadout');
    el.flowIncome65 = $('#flowIncome65');
    el.flowSub = $('#flowSub');
    el.flowTier = $('#flowTier');
    el.flowRows = $('#flowRows');
    el.statNps65 = $('#statNps65');
    el.statPension65 = $('#statPension65');
    el.statLiving65 = $('#statLiving65');
    el.statWithdraw65 = $('#statWithdraw65');
    el.flowInsight = $('#flowInsight');
    el.flowBandTable = $('#flowBandTable');
    el.gapYears = $('#gapYears');
    el.gapRows = $('#gapRows');
    el.flowYearHint = $('#flowYearHint');
    el.flowYearTable = $('#flowYearTable');
    el.shareFlow = $('#shareFlow');
    el.assetPath = $('#assetPath');

    el.livingReadout = $('#livingReadout');
    el.livingPlanReadout = $('#livingPlanReadout');
    el.livingMax = $('#livingMax');
    el.livingSub = $('#livingSub');
    el.livingTier = $('#livingTier');
    el.livingRows = $('#livingRows');
    el.statSurvive = $('#statSurvive');
    el.statDepletion = $('#statDepletion');
    el.statGapAssets = $('#statGapAssets');
    el.statNeedSaving = $('#statNeedSaving');
    el.livingInsight = $('#livingInsight');
    el.livingTable = $('#livingTable');
    el.retireTable = $('#retireTable');
    el.shareLiving = $('#shareLiving');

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
  function setTab(tab, focus) {
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'plan';
    var map = {
      plan: [el.tabPlan, el.panelPlan],
      flow: [el.tabFlow, el.panelFlow],
      living: [el.tabLiving, el.panelLiving]
    };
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
    el.tabPlan.addEventListener('click', function () { setTab('plan'); });
    el.tabFlow.addEventListener('click', function () { setTab('flow'); });
    el.tabLiving.addEventListener('click', function () { setTab('living'); });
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
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'plan');
    window.addEventListener('hashchange', function () {
      var next = (location.hash || '').replace('#', '');
      if (TABS.indexOf(next) >= 0 && next !== state.tab) setTab(next);
    });
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(name, active) {
    $$('.segmented[data-segment="' + name + '"] button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-value') === String(active));
    });
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-' + attr)) === Number(value));
    });
  }

  function tier(elBadge, value) {
    elBadge.setAttribute('data-tier', String(value));
  }

  function withdrawText(v) {
    return v >= 0 ? wonShort(v) : '+' + wonShort(-v);
  }

  /* ── 은퇴 시뮬레이션 ──────────────────────────────────── */
  function syncPlanForm(skipInputs) {
    if (!skipInputs) {
      el.inAge.value = String(Math.round(state.age));
      el.inRetireAge.value = String(Math.round(state.retireAge));
      el.inAssets.value = String(Math.round(state.assets));
      el.inSaving.value = String(Math.round(state.saving));
      el.inPreReturn.value = String(state.preReturn);
      el.inPostReturn.value = String(state.postReturn);
      el.inNps.value = String(Math.round(state.nps));
      el.inPension.value = String(Math.round(state.pension));
      el.inLiving.value = String(Math.round(state.living));
      el.inInflation.value = String(state.inflation);
    }

    el.ageBadge.textContent = state.age + '세';
    el.retireBadge.textContent = state.retireAge + '세';
    el.assetsBadge.textContent = state.assets === 0 ? '없음' : wonShort(state.assets);
    el.savingBadge.textContent = state.saving === 0 ? '저축 없음' : wonShort(state.saving);
    el.preBadge.textContent = '연 ' + percent(state.preReturn);
    el.postBadge.textContent = '연 ' + percent(state.postReturn);
    el.npsBadge.textContent = state.nps === 0 ? '없음' : wonShort(state.nps);
    el.pensionBadge.textContent = state.pension === 0 ? '없음' : wonShort(state.pension);
    el.livingBadge.textContent = state.living === 0 ? '없음' : wonShort(state.living);
    el.inflationBadge.textContent = '연 ' + percent(state.inflation);

    syncSegments('life', state.lifeExp);
    syncSegments('pensionStart', state.pensionStart);
  }

  function renderPlan(r) {
    r = r || C.simulate(opts());
    var depAge = r.depletionAge;
    var maxShort = floorMan(r.maxLivingCost);

    el.qsAssets.textContent = wonShort(r.retirementAssets);
    el.qsDepletion.textContent = depAge === null ? '고갈 없음' : Math.floor(depAge) + '세';
    el.qsLiving.textContent = r.maxLivingCapped ? '5천만원↑' : wonShort(maxShort);

    el.planResultLabel.textContent = state.retireAge + '세에 은퇴하면 이만큼 있습니다';
    el.planAssets.textContent = wonShort(r.retirementAssets).replace(/원$/, '');
    if (el.exampleNote) el.exampleNote.hidden = !state.example;
    el.planSub.textContent = '지금 ' + state.age + '세 · ' + r.yearsToRetire + '년 적립 · 오늘 가치 ' +
      wonShort(r.retirementAssetsReal);
    el.planTier.textContent = depAge === null ? '수명까지 유지' : Math.floor(depAge) + '세 고갈';
    tier(el.planTier, depAge === null ? 1 : depAge < state.age + 15 ? 3 : depAge < 80 ? 2 : 3);

    var share = r.retirementAssets > 0 ? (r.contributed / r.retirementAssets) * 100 : 100;
    el.splitPrincipal.style.width = clamp(share, 0, 100) + '%';
    el.splitGain.style.width = clamp(100 - share, 0, 100) + '%';
    el.splitPrincipalText.textContent = wonShort(r.contributed);
    el.splitGainText.textContent = wonShort(r.gain);

    var rows = '';
    rows += row('납입 원금', won(r.contributed) + '원',
      '현재 자산 ' + wonShort(state.assets) + ' + 월 ' + wonShort(state.saving) + ' × ' + r.monthsToRetire + '개월');
    rows += row('운용 수익', won(r.gain) + '원', '은퇴 전 연 ' + percent(state.preReturn) + ' 복리');
    rows += row('은퇴 시점 총자산', won(r.retirementAssets) + '원', '오늘 가치 ' + wonShort(r.retirementAssetsReal), 'total');
    rows += row('은퇴 후 첫 달 생활비', won(r.livingAtRetire) + '원',
      '오늘 ' + wonShort(state.living) + ' · 물가 연 ' + percent(state.inflation));
    rows += row('은퇴 후 첫 달 연금', won(r.incomeAtRetire) + '원',
      state.pension > 0 ? '개인연금 세후 ' + r.pensionTaxBandAtRetire : '국민연금은 65세부터');
    rows += row('은퇴 후 첫 달 자산 인출', won(r.withdrawAtRetire) + '원', '생활비 − 연금수입');
    rows += row('기대 수명', state.lifeExp + '세', '은퇴 후 ' + r.yearsAfterRetire + '년');
    rows += row('수명까지 필요한 자산', r.neededAssets === null ? '계산 불가' : won(r.neededAssets) + '원',
      '희망 생활비 ' + wonShort(state.living) + ' 기준');
    if (r.assetGap !== null) {
      rows += row(r.assetGap >= 0 ? '부족한 자산' : '남는 자산',
        r.assetGap >= 0 ? won(r.assetGap) + '원' : won(-r.assetGap) + '원',
        r.assetGap >= 0 ? '은퇴 시점에 이만큼 더 필요' : '수명까지 쓰고도 남는 금액', 'is-dim');
    }
    el.planRows.innerHTML = rows;

    /* 적정 생활비 / 필요 자산 */
    el.goalLivingOut.textContent = r.maxLivingCapped ? '5,000만원 이상' : wonShort(maxShort);
    el.goalLivingNote.textContent = r.maxLivingCapped
      ? '계산 상한(월 5,000만원)을 넘습니다'
      : (state.living > 0
        ? '희망 ' + wonShort(state.living) + '의 ' + percent(r.livingRatio, 0) + ' · 은퇴 때 ' +
          wonShort(r.maxLivingNominalAtRetire) + ' (명목)'
        : '희망 생활비를 넣으면 비교합니다');
    el.goalLivingCell.classList.toggle('is-miss', r.livingGap < -10000);
    el.goalLivingCell.classList.toggle('is-done', r.livingGap >= -10000);

    el.goalNeedOut.textContent = r.neededAssets === null ? '-' : wonShort(r.neededAssets);
    if (r.assetGap === null) {
      el.goalNeedNote.textContent = '계산할 수 없습니다';
      el.goalNeedCell.classList.add('is-miss');
    } else if (r.assetGap > 0) {
      el.goalNeedNote.textContent = '예상보다 ' + wonShort(r.assetGap) + ' 부족';
      el.goalNeedCell.classList.add('is-miss');
      el.goalNeedCell.classList.remove('is-done');
    } else {
      el.goalNeedNote.textContent = '예상보다 ' + wonShort(-r.assetGap) + ' 여유';
      el.goalNeedCell.classList.add('is-done');
      el.goalNeedCell.classList.remove('is-miss');
    }

    el.statLiving.textContent = wonShort(r.livingAtRetire);
    el.statIncome.textContent = wonShort(r.incomeAtRetire);
    el.statShortfall.textContent = r.shortfallMonthlyAvg > 0 ? wonShort(r.shortfallMonthlyAvg) : '없음';
    el.statExtra.textContent = r.requiredSaving === null
      ? '저축만으로 불가'
      : (r.requiredSaving <= 0 ? '지금 저축으로 충분' : wonShort(r.requiredSaving));

    /* 인사이트 */
    var lines = [];
    if (depAge === null) {
      lines.push('지금 페이스면 <strong>' + state.retireAge + '세에 ' + wonShort(r.retirementAssets) +
        '</strong>이 되고, 희망 생활비 월 ' + wonShort(state.living) + '(오늘 가치)을 써도 ' +
        state.lifeExp + '세까지 자산이 남습니다(약 ' + wonShort(r.endBalance) + ').');
    } else {
      lines.push('지금 페이스면 <strong>' + state.retireAge + '세에 ' + wonShort(r.retirementAssets) +
        '</strong>이 되고, 희망 생활비 월 ' + wonShort(state.living) + '(오늘 가치)을 쓰면 <strong>' +
        Math.floor(depAge) + '세</strong>에 자산이 바닥납니다.');
    }
    if (r.assetGap !== null && r.assetGap > 0) {
      lines.push(state.lifeExp + '세까지 버티려면 은퇴할 때 <strong>' + wonShort(r.neededAssets) +
        '</strong>이 필요합니다. 지금 예상보다 ' + wonShort(r.assetGap) + ' 부족합니다.');
      if (r.requiredSaving !== null && r.requiredSaving > 0) {
        lines.push('월 저축을 <strong>' + wonShort(r.requiredSaving) + '</strong>으로 늘리면 ' +
          state.retireAge + '세까지 채울 수 있습니다.');
      } else if (r.requiredSaving === null) {
        lines.push('저축만으로는 닿지 않습니다. 은퇴를 늦추거나 생활비를 낮춰 보세요.');
      }
    }
    if (r.gapYears > 0) {
      lines.push('국민연금이 시작되기 전 <strong>' + r.gapYears + '년</strong>은 월 평균 ' +
        wonShort(r.gapWithdrawMonthly) + '을 자산에서 꺼내야 해서 잔고가 가장 빠르게 줄어듭니다.');
    }
    if (depAge !== null && r.yearsWithoutAssets > 0) {
      lines.push('자산이 바닥난 뒤 ' + state.lifeExp + '세까지 ' + r.yearsWithoutAssets +
        '년은 연금만으로 생활해야 하고, 그 기간 월 평균 ' + wonShort(r.shortfallMonthlyAvg) + '이 모자랍니다.');
    }
    el.planInsight.innerHTML = lines.join(' ');
    el.planInsight.classList.toggle('is-warn', depAge !== null);

    /* 구간 표 */
    el.groupHint.textContent = r.groups.map(function (g) {
      return g.label.replace(' (65세 이후)', '') + ' ' + g.years + '년';
    }).join(' · ') || '은퇴 후 기간이 없습니다';
    el.groupTable.tBodies[0].innerHTML = r.groups.map(function (g) {
      return '<tr' + (g.key === 'gap' ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + g.short + '<small>' + g.spanLabel + '</small></th>' +
        '<td>' + wonShort(g.incomeMonthly) + '</td>' +
        '<td>' + wonShort(g.costMonthly) + '</td>' +
        '<td>' + withdrawText(g.withdrawMonthly) + '</td></tr>';
    }).join('');
  }

  function planShareText() {
    var r = C.simulate(opts());
    var lines = [
      '은퇴자금 시뮬레이션 (모의 계산)',
      '· ' + state.age + '세 → ' + state.retireAge + '세 은퇴 · 기대 수명 ' + state.lifeExp + '세',
      '· 현재 은퇴자산 ' + won(state.assets) + '원 + 월 ' + won(state.saving) + '원 · 은퇴 전 연 ' +
        percent(state.preReturn) + ' · 은퇴 후 연 ' + percent(state.postReturn),
      '· 국민연금 월 ' + won(state.nps) + '원(65세~) · 개인연금 월 ' + won(state.pension) + '원(세후)',
      '· 은퇴 시점 자산 ' + won(r.retirementAssets) + '원 (오늘 가치 ' + won(r.retirementAssetsReal) + '원)',
      r.depletionAge === null
        ? '· ' + state.lifeExp + '세까지 자산 유지 · 남는 자산 ' + won(r.endBalance) + '원'
        : '· 자산 고갈 ' + Math.floor(r.depletionAge) + '세 · 고갈 후 월 부족 ' + won(r.shortfallMonthlyAvg) + '원',
      '· 희망 생활비 월 ' + won(state.living) + '원 → 수명까지 가능한 월 ' + won(r.maxLivingCost) + '원',
      '· 수명까지 필요 자산 ' + (r.neededAssets === null ? '-' : won(r.neededAssets) + '원')
    ];
    var url = shareUrl();
    if (url) lines.push('', '은퇴자금 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 현금흐름 ────────────────────────────────────────── */
  function syncFlowForm() {
    el.flowReadout.textContent = state.retireAge + '세 은퇴 · 월 ' + wonShort(state.living);
    el.flowPlanReadout.textContent = '국민연금 ' + wonShort(state.nps) + ' · 개인연금 ' +
      wonShort(state.pension) + ' (오늘 가치)';
  }

  function renderFlow(r) {
    r = r || C.simulate(opts());
    syncFlowForm();

    el.flowIncome65.textContent = won(r.incomeAt65);
    el.flowSub.textContent = state.nps === 0 && state.pension === 0
      ? '연금수입이 없습니다 · 생활비 전액을 자산에서 꺼냅니다'
      : '65세 생활비 ' + wonShort(r.livingAt65) + '의 ' + percent(r.coverage65, 0);
    el.flowTier.textContent = '생활비의 ' + percent(r.coverage65, 0);
    tier(el.flowTier, r.coverage65 >= 100 ? 1 : r.coverage65 >= 50 ? 2 : 3);

    var rows = '';
    rows += row('국민연금 (65세부터)', won(r.npsAt65) + '원', '오늘 ' + wonShort(state.nps) + ' · 물가 연동');
    rows += row('퇴직·개인연금 (세후)', won(r.pensionNetAt65) + '원',
      state.pension > 0 ? '연금소득세 ' + r.pensionTaxBandAtRetire + ' 반영' : '수령액 없음');
    rows += row('연금수입 합계', won(r.incomeAt65) + '원', '세후 기준', 'total');
    rows += row('65세 생활비 (명목)', won(r.livingAt65) + '원', '오늘 ' + wonShort(state.living) + ' × 물가');
    rows += row('자산에서 꺼내는 돈', won(Math.max(0, r.withdrawAt65)) + '원',
      r.withdrawAt65 < 0 ? '연금이 생활비보다 많아 오히려 저축' : '생활비 − 연금수입');
    el.flowRows.innerHTML = rows;

    el.statNps65.textContent = wonShort(r.npsAt65);
    el.statPension65.textContent = wonShort(r.pensionNetAt65);
    el.statLiving65.textContent = wonShort(r.livingAt65);
    el.statWithdraw65.textContent = wonShort(Math.max(0, r.withdrawAt65));

    var lines = [];
    if (r.gapYears > 0) {
      lines.push('국민연금이 나오기 전 <strong>' + r.gapYears + '년</strong> 동안은 월 평균 <strong>' +
        wonShort(r.gapWithdrawMonthly) + '</strong>을 자산에서 꺼냅니다. 이 구간에서 자산이 ' +
        wonShort(r.gapTotalWithdraw) + ' 줄어듭니다.');
    }
    if (r.coverage65 >= 100) {
      lines.push('65세부터는 연금수입이 생활비를 덮어 자산을 거의 쓰지 않습니다.');
    } else if (state.nps > 0 || state.pension > 0) {
      lines.push('65세 이후에도 생활비의 ' + percent(100 - r.coverage65, 0) +
        '는 자산에서 꺼내야 합니다. 국민연금을 5년 연기하면 70세부터 36% 더 받지만, 그 5년을 버틸 자산이 필요합니다.');
    }
    if (r.depletionAge !== null) {
      lines.push('지금 계획대로면 <strong>' + Math.floor(r.depletionAge) + '세</strong>에 잔고가 0원이 됩니다.');
    }
    el.flowInsight.innerHTML = lines.join(' ');
    el.flowInsight.classList.toggle('is-warn', r.depletionAge !== null);

    /* 구간 상세 표 */
    el.flowBandTable.tBodies[0].innerHTML = r.bands.map(function (b) {
      return '<tr' + (b.group === 'gap' ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + b.label + '<small>' + b.years + '년 · ' +
        (b.group === 'gap' ? '크레바스' : b.group === 'early' ? '연금 전' : '국민연금') + '</small></th>' +
        '<td>' + wonShort(b.incomeMonthly) + '</td>' +
        '<td>' + wonShort(b.costMonthly) + '</td>' +
        '<td>' + withdrawText(b.withdrawMonthly) + '</td>' +
        '<td>' + wonShort(b.endBalance) + '</td></tr>';
    }).join('');

    /* 크레바스 박스 */
    var gap = null;
    r.groups.forEach(function (g) { if (g.key === 'gap') gap = g; });
    if (gap) {
      el.gapYears.textContent = gap.years + '년 (' + gap.spanLabel + ')';
      el.gapRows.innerHTML =
        '<div class="gap-row"><span>그동안 생활비</span><b>' + wonShort(gap.cost) + '</b></div>' +
        '<div class="gap-row"><span>연금수입</span><b>' + wonShort(gap.income) + '</b></div>' +
        '<div class="gap-row is-min"><span>자산에서 꺼내는 돈</span><b>' + wonShort(gap.withdraw) + '</b></div>' +
        '<div class="gap-row"><span>월 평균 인출</span><b>' + wonShort(gap.withdrawMonthly) + '</b></div>';
    } else {
      el.gapYears.textContent = '없음';
      el.gapRows.innerHTML = '<div class="gap-row"><span>은퇴 나이가 65세 이후라 국민연금 공백 구간이 없습니다</span><b>-</b></div>';
    }

    /* 연차 표 */
    el.flowYearHint.textContent = r.rows.length + '년 · 매년 합계';
    el.flowYearTable.tBodies[0].innerHTML = r.rows.map(function (g) {
      var isGap = g.band === 'b55' || g.band === 'b60';
      return '<tr' + (isGap ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + g.age + '세</th>' +
        '<td>' + wonShort(g.income) + '</td>' +
        '<td>' + wonShort(g.cost) + '</td>' +
        '<td>' + withdrawText(g.withdraw) + '</td>' +
        '<td>' + wonShort(g.endBalance) + '</td></tr>';
    }).join('');

    /* 자산 잔고 흐름 */
    var points = [{ age: state.retireAge, balance: r.retirementAssets }];
    r.rows.forEach(function (g) {
      if (g.year % 5 === 0 || g.year === r.rows.length) points.push({ age: g.age, balance: g.endBalance });
    });
    var maxBal = Math.max(1, r.retirementAssets);
    el.assetPath.innerHTML = points.map(function (p) {
      var w = clamp((p.balance / maxBal) * 100, 0, 100);
      return '<div class="path-row">' +
        '<span class="path-age">' + p.age + '세</span>' +
        '<div class="path-bar' + (p.balance <= 0 ? ' is-zero' : '') + '"><i style="width:' + w.toFixed(1) + '%"></i></div>' +
        '<b class="path-val">' + wonShort(p.balance) + '</b></div>';
    }).join('');
  }

  function flowShareText() {
    var r = C.simulate(opts());
    var lines = [
      '노후 현금흐름 (모의 계산)',
      '· ' + state.retireAge + '세 은퇴 · ' + state.lifeExp + '세까지',
      '· 국민연금 월 ' + won(state.nps) + '원(65세~) · 개인연금 월 ' + won(state.pension) + '원(세후)',
      '· 65세 연금수입 ' + won(r.incomeAt65) + '원 / 생활비 ' + won(r.livingAt65) + '원',
      r.gapYears > 0
        ? '· 국민연금 공백 ' + r.gapYears + '년 · 월 평균 자산 인출 ' + won(r.gapWithdrawMonthly) + '원'
        : '· 국민연금 공백 구간 없음',
      r.depletionAge === null
        ? '· ' + state.lifeExp + '세까지 자산 유지'
        : '· 자산 고갈 ' + Math.floor(r.depletionAge) + '세'
    ];
    var url = shareUrl();
    if (url) lines.push('', '은퇴자금 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 적정 생활비 ─────────────────────────────────────── */
  function syncLivingForm(r) {
    r = r || C.simulate(opts());
    el.livingReadout.textContent = '희망 월 ' + wonShort(state.living);
    el.livingPlanReadout.textContent = '은퇴자산 ' + wonShort(r.retirementAssets) +
      ' · 국민연금 ' + wonShort(state.nps);
  }

  function renderLiving(r) {
    r = r || C.simulate(opts());
    syncLivingForm(r);

    var maxShort = floorMan(r.maxLivingCost);
    var diff = state.living - maxShort;
    el.livingMax.textContent = won(maxShort);
    el.livingSub.textContent = r.maxLivingCapped
      ? '계산 상한(월 5,000만원)을 넘는 금액입니다'
      : (state.living <= 0
      ? '희망 생활비를 넣으면 얼마나 쓸 수 있는지 계산합니다'
      : (diff > 0
        ? '희망 ' + wonShort(state.living) + '보다 ' + wonShort(diff) + ' 적습니다'
        : (diff < 0 ? '희망 ' + wonShort(state.living) + '보다 ' + wonShort(-diff) + ' 더 쓸 수 있습니다'
          : '희망 생활비와 같습니다')));
    el.livingTier.textContent = state.living > 0 ? '희망의 ' + percent(r.livingRatio, 0) : '비교 없음';
    tier(el.livingTier, r.livingRatio >= 100 ? 1 : r.livingRatio >= 75 ? 2 : 3);

    var rows = '';
    rows += row('희망 월 생활비', wonShort(state.living), '오늘 가치');
    rows += row('수명까지 쓸 수 있는 생활비', wonShort(maxShort), '오늘 가치 · 최대', 'total');
    rows += row('차이', diff > 0 ? '-' + wonShort(diff) : '+' + wonShort(-diff),
      diff > 0 ? '희망보다 적게 써야 합니다' : '희망보다 여유가 있습니다');
    rows += row('은퇴 시점 명목 금액', wonShort(r.maxLivingNominalAtRetire),
      '물가 연 ' + percent(state.inflation) + ' 반영');
    rows += row('수명까지 필요한 자산', r.neededAssets === null ? '-' : wonShort(r.neededAssets),
      '희망 생활비 기준');
    rows += row('은퇴 시점 예상 자산', wonShort(r.retirementAssets), state.retireAge + '세 기준');
    if (r.assetGap !== null) {
      rows += row(r.assetGap >= 0 ? '부족한 자산' : '남는 자산',
        r.assetGap >= 0 ? wonShort(r.assetGap) : wonShort(-r.assetGap),
        r.assetGap >= 0 ? '더 모아야 합니다' : '수명까지 쓰고 남습니다', 'is-dim');
    }
    rows += row('필요한 월 저축', r.requiredSaving === null ? '저축만으로 불가'
      : (r.requiredSaving <= 0 ? '지금 저축으로 충분' : wonShort(r.requiredSaving) + '/월'),
      '현재 월 ' + wonShort(state.saving));
    el.livingRows.innerHTML = rows;

    el.statSurvive.textContent = r.survives ? '가능' : '불가';
    el.statDepletion.textContent = r.depletionAge === null ? '고갈 없음' : Math.floor(r.depletionAge) + '세';
    el.statGapAssets.textContent = r.assetGap === null ? '-' : wonShort(Math.abs(r.assetGap));
    el.statNeedSaving.textContent = r.requiredSaving === null ? '불가'
      : (r.requiredSaving <= 0 ? '충분' : wonShort(r.requiredSaving));

    var lines = [];
    if (r.livingRatio >= 100) {
      lines.push('희망 월 <strong>' + wonShort(state.living) + '</strong>은(는) ' + state.lifeExp +
        '세까지 유지됩니다. 그대로 쓰고도 약 <strong>' + wonShort(r.endBalance) + '</strong>이 남습니다.');
    } else {
      lines.push('지금 계획으로는 월 <strong>' + wonShort(maxShort) + '</strong>까지 쓸 수 있습니다(희망의 ' +
        percent(r.livingRatio, 0) + ').');
      if (r.neededAssets !== null) {
        lines.push('희망대로 쓰려면 은퇴할 때 <strong>' + wonShort(r.neededAssets) + '</strong>이 필요하고, 지금 예상보다 ' +
          wonShort(Math.max(0, r.assetGap)) + ' 많아야 합니다.');
      }
      if (r.requiredSaving !== null && r.requiredSaving > 0) {
        lines.push('월 저축을 <strong>' + wonShort(r.requiredSaving) + '</strong>으로 늘리면 ' + state.retireAge +
          '세까지 채울 수 있습니다.');
      } else if (r.requiredSaving === null) {
        lines.push('저축만으로는 닿지 않습니다. 은퇴를 늦추거나 생활비를 낮춰 보세요.');
      }
    }
    el.livingInsight.innerHTML = lines.join(' ');
    el.livingInsight.classList.toggle('is-warn', r.livingRatio < 100);

    var table = C.livingTable(opts());
    el.livingTable.tBodies[0].innerHTML = table.map(function (t) {
      return '<tr' + (t.ratio === 1 ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + t.pct + '%</th>' +
        '<td>' + wonShort(t.living) + '</td>' +
        '<td>' + (t.survives ? '고갈 없음' : Math.floor(t.depletionAge) + '세') + '</td>' +
        '<td>' + (t.neededAssets === null ? '-' : wonShort(t.neededAssets)) + '</td></tr>';
    }).join('');

    var rt = C.retireAgeTable(opts());
    el.retireTable.tBodies[0].innerHTML = rt.map(function (t) {
      return '<tr' + (t.retireAge === state.retireAge ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + t.retireAge + '세</th>' +
        '<td>' + wonShort(t.assets) + '</td>' +
        '<td>' + (t.survives ? '고갈 없음' : Math.floor(t.depletionAge) + '세') + '</td></tr>';
    }).join('');
  }

  function livingShareText() {
    var r = C.simulate(opts());
    var lines = [
      '노후 적정 생활비 (모의 계산)',
      '· ' + state.age + '세 → ' + state.retireAge + '세 은퇴 · ' + state.lifeExp + '세까지',
      '· 은퇴 시점 자산 ' + won(r.retirementAssets) + '원',
      '· 희망 생활비 월 ' + won(state.living) + '원 → 수명까지 가능한 월 ' + won(floorMan(r.maxLivingCost)) + '원',
      '· 수명까지 필요 자산 ' + (r.neededAssets === null ? '-' : won(r.neededAssets) + '원'),
      '· 필요한 월 저축 ' + (r.requiredSaving === null ? '저축만으로 불가' : won(r.requiredSaving) + '원')
    ];
    var url = shareUrl();
    if (url) lines.push('', '은퇴자금 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 복사·토스트 ─────────────────────────────────────── */
  function shareUrl() {
    return (CFG.siteUrl || '').replace(/\/$/, '') + '/';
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
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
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
    el.promoHeading.textContent = coupang.heading || '은퇴자금 계산하고, 전기 아끼는 가전';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🌅') + '</span>' +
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
  function setField(key, value) {
    var f = FIELDS[key];
    if (!f) return;
    var v = parseFloat(value);
    if (!isFinite(v)) v = 0;
    v = clamp(v, f.min, f.max);
    if (f.int) v = Math.round(v);
    state[key] = v;
    refresh();
  }

  function bindNumberInputs() {
    var map = {
      age: 'inAge',
      retireAge: 'inRetireAge',
      assets: 'inAssets',
      saving: 'inSaving',
      preReturn: 'inPreReturn',
      postReturn: 'inPostReturn',
      nps: 'inNps',
      pension: 'inPension',
      living: 'inLiving',
      inflation: 'inInflation'
    };
    Object.keys(map).forEach(function (key) {
      var input = el[map[key]];
      if (!input) return;
      var f = FIELDS[key];
      input.addEventListener('input', function () {
        var v = parseFloat(pkRawNum(input.value));
        if (!isFinite(v)) v = 0;
        state[key] = clamp(v, f.min, f.max);
        state.example = false;
        refresh();
      });
      input.addEventListener('change', function () {
        var v = parseFloat(pkRawNum(input.value));
        if (!isFinite(v)) v = f.min;
        state[key] = f.int ? Math.round(clamp(v, f.min, f.max)) : clamp(v, f.min, f.max);
        input.value = String(state[key]);
        refresh();
      });
    });
  }

  function bindChips() {
    var chips = {
      age: 'age',
      retire: 'retireAge',
      assets: 'assets',
      saving: 'saving',
      pre: 'preReturn',
      post: 'postReturn',
      nps: 'nps',
      pension: 'pension',
      living: 'living',
      inflation: 'inflation'
    };
    Object.keys(chips).forEach(function (attr) {
      var key = chips[attr];
      $$('.chips [data-' + attr + ']').forEach(function (b) {
        b.addEventListener('click', function () {
          state.example = false;
          setField(key, b.getAttribute('data-' + attr));
          syncInputValue(key);
          syncChips(attr, state[key]);
        });
      });
    });
  }

  function syncInputValue(key) {
    var map = {
      age: el.inAge,
      retireAge: el.inRetireAge,
      assets: el.inAssets,
      saving: el.inSaving,
      preReturn: el.inPreReturn,
      postReturn: el.inPostReturn,
      nps: el.inNps,
      pension: el.inPension,
      living: el.inLiving,
      inflation: el.inInflation
    };
    var input = map[key];
    if (input) input.value = String(state[key]);
  }

  function bindSegments() {
    $$('.segmented[data-segment="life"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.lifeExp = parseInt(b.getAttribute('data-value'), 10);
        state.example = false;
        refresh();
      });
    });
    $$('.segmented[data-segment="pensionStart"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.pensionStart = parseInt(b.getAttribute('data-value'), 10);
        state.example = false;
        refresh();
      });
    });
  }

  function bindActions() {
    el.sharePlan.addEventListener('click', function () { doShare(planShareText()); });
    el.shareFlow.addEventListener('click', function () { doShare(flowShareText()); });
    el.shareLiving.addEventListener('click', function () { doShare(livingShareText()); });
  }

  /** 나이·은퇴 나이·기대 수명이 서로 어긋나지 않게 맞춥니다 */
  function clampAges() {
    var changed = [];
    if (state.retireAge < state.age) {
      state.retireAge = state.age;
      changed.push('retireAge');
    }
    if (state.retireAge >= state.lifeExp) {
      var higher = [85, 90, 95, 100].filter(function (v) { return v > state.retireAge; });
      if (higher.length) {
        state.lifeExp = higher[0];
      } else {
        state.retireAge = Math.max(state.age, state.lifeExp - 1);
        changed.push('retireAge');
      }
    }
    changed.forEach(syncInputValue);
  }

  function refresh() {
    clampAges();
    syncChips('age', state.age);
    syncChips('retire', state.retireAge);
    syncChips('assets', state.assets);
    syncChips('saving', state.saving);
    syncChips('pre', state.preReturn);
    syncChips('post', state.postReturn);
    syncChips('nps', state.nps);
    syncChips('pension', state.pension);
    syncChips('living', state.living);
    syncChips('inflation', state.inflation);
    syncPlanForm(true);
    var r = C.simulate(opts());
    renderPlan(r);
    renderFlow(r);
    renderLiving(r);
    saveState();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    syncPlanForm();
    syncFlowForm();
    syncLivingForm();
    bindNumberInputs();
    bindChips();
    bindSegments();
    bindActions();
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
