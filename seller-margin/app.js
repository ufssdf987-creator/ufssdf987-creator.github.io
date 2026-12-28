/*!
 * app.js — 마진율·오픈마켓 순수익 계산기 (계산은 calc.js, 수익화 설정은 config.js)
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

  var C = window.SellerMarginCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'smg.state.v1';
  var THEME_KEY = 'smg.theme';
  var TABS = ['margin', 'price', 'compare'];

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
    if (n >= 100000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    return sign + nf.format(n) + '원';
  }

  function percent(v, digits) {
    var d = digits === undefined ? 1 : digits;
    var n = Math.round((v || 0) * Math.pow(10, d)) / Math.pow(10, d);
    return (n % 1 === 0 ? n.toFixed(0) : n.toFixed(d)) + '%';
  }

  function presetLabel(key) {
    var p = C.presetOf(key);
    return p ? p.name : '직접 입력';
  }

  function taxLabel(key) {
    return key === 'simple' ? '간이과세자' : '일반과세자';
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    preset: C.DEFAULTS.preset,
    feePct: C.DEFAULTS.feePct,
    salePrice: C.DEFAULTS.salePrice,
    cost: C.DEFAULTS.cost,
    costVatMode: C.DEFAULTS.costVatMode,
    vatCredit: C.DEFAULTS.vatCredit,
    shipCost: C.DEFAULTS.shipCost,
    packCost: C.DEFAULTS.packCost,
    adMode: C.DEFAULTS.adMode,
    adPerUnit: C.DEFAULTS.adPerUnit,
    roas: C.DEFAULTS.roas,
    taxType: C.DEFAULTS.taxType,
    simpleSector: C.DEFAULTS.simpleSector,
    targetMargin: C.DEFAULTS.targetMargin,
    targetProfit: C.DEFAULTS.targetProfit,
    dailyUnits: C.DEFAULTS.dailyUnits,
    days: C.DEFAULTS.days
  };

  var FIELDS = {
    salePrice: { min: 0, max: C.LIMITS.salePrice, step: 1 },
    cost: { min: 0, max: C.LIMITS.cost, step: 1 },
    shipCost: { min: 0, max: C.LIMITS.shipCost, step: 1 },
    packCost: { min: 0, max: C.LIMITS.packCost, step: 1 },
    adPerUnit: { min: 0, max: C.LIMITS.adPerUnit, step: 1 },
    roas: { min: 10, max: C.LIMITS.roas, step: 1 },
    feePct: { min: 0, max: C.LIMITS.feePct, step: 0.01 },
    targetMargin: { min: 0, max: C.LIMITS.targetMargin, step: 1 },
    targetProfit: { min: 0, max: C.LIMITS.targetProfit, step: 1 },
    dailyUnits: { min: 0, max: C.LIMITS.dailyUnits, step: 1, int: true },
    days: { min: 1, max: 31, step: 1, int: true }
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    Object.keys(FIELDS).forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v)) state[k] = v;
    });
    if (C.presetOf(raw.preset)) state.preset = raw.preset;
    if (raw.costVatMode === 'excluded' || raw.costVatMode === 'included') state.costVatMode = raw.costVatMode;
    if (raw.adMode === 'roas' || raw.adMode === 'perUnit') state.adMode = raw.adMode;
    if (raw.taxType === 'simple' || raw.taxType === 'general') state.taxType = raw.taxType;
    if (C.RATE.simpleBase[raw.simpleSector]) state.simpleSector = raw.simpleSector;
    if (typeof raw.vatCredit === 'boolean') state.vatCredit = raw.vatCredit;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  function opts() { return state; }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabMargin = $('#tabMargin');
    el.tabPrice = $('#tabPrice');
    el.tabCompare = $('#tabCompare');
    el.panelMargin = $('#panelMargin');
    el.panelPrice = $('#panelPrice');
    el.panelCompare = $('#panelCompare');

    el.inSale = $('#inSale');
    el.inCost = $('#inCost');
    el.inVatCredit = $('#inVatCredit');
    el.inShip = $('#inShip');
    el.inPack = $('#inPack');
    el.inAd = $('#inAd');
    el.inRoas = $('#inRoas');
    el.inSector = $('#inSector');
    el.inFee = $('#inFee');
    el.adPerUnitWrap = $('#adPerUnitWrap');
    el.adRoasWrap = $('#adRoasWrap');
    el.adHelp = $('#adHelp');
    el.sectorWrap = $('#sectorWrap');
    el.taxHelp = $('#taxHelp');
    el.presetHelp = $('#presetHelp');

    el.saleBadge = $('#saleBadge');
    el.costBadge = $('#costBadge');
    el.shipBadge = $('#shipBadge');
    el.packBadge = $('#packBadge');
    el.feeBadge = $('#feeBadge');
    el.feeHelp = $('#feeHelp');
    el.compareFeeReadout = $('#compareFeeReadout');
    el.targetMarginBadge = $('#targetMarginBadge');
    el.targetProfitBadge = $('#targetProfitBadge');
    el.dailyUnitsBadge = $('#dailyUnitsBadge');
    el.daysBadge = $('#daysBadge');

    el.qsNet = $('#qsNet');
    el.qsMargin = $('#qsMargin');
    el.qsVat = $('#qsVat');

    el.netLabel = $('#netLabel');
    el.netAmount = $('#netAmount');
    el.netSub = $('#netSub');
    el.marginTier = $('#marginTier');
    el.barCost = $('#barCost');
    el.barFee = $('#barFee');
    el.barVat = $('#barVat');
    el.barNet = $('#barNet');
    el.legendCost = $('#legendCost');
    el.legendFee = $('#legendFee');
    el.legendVat = $('#legendVat');
    el.legendNet = $('#legendNet');
    el.marginRows = $('#marginRows');
    el.statMargin = $('#statMargin');
    el.statSettlement = $('#statSettlement');
    el.statBep = $('#statBep');
    el.statMonthly = $('#statMonthly');
    el.marginInsight = $('#marginInsight');
    el.goalTargetPrice = $('#goalTargetPrice');
    el.goalTargetNote = $('#goalTargetNote');
    el.goalDailyUnits = $('#goalDailyUnits');
    el.goalDailyNote = $('#goalDailyNote');
    el.shareMargin = $('#shareMargin');

    el.priceReadout = $('#priceReadout');
    el.priceModeReadout = $('#priceModeReadout');
    el.inTargetMargin = $('#inTargetMargin');
    el.inTargetProfit = $('#inTargetProfit');
    el.inDailyUnits = $('#inDailyUnits');
    el.inDays = $('#inDays');
    el.targetPriceLabel = $('#targetPriceLabel');
    el.targetPriceAmount = $('#targetPriceAmount');
    el.targetPriceSub = $('#targetPriceSub');
    el.targetPriceTier = $('#targetPriceTier');
    el.priceRows = $('#priceRows');
    el.statBepPrice = $('#statBepPrice');
    el.statNeedUnits = $('#statNeedUnits');
    el.statNowMonthly = $('#statNowMonthly');
    el.statReach = $('#statReach');
    el.priceInsight = $('#priceInsight');
    el.priceTable = $('#priceTable');
    el.sharePrice = $('#sharePrice');

    el.compareReadout = $('#compareReadout');
    el.compareSubReadout = $('#compareSubReadout');
    el.compareResultLabel = $('#compareResultLabel');
    el.compareBest = $('#compareBest');
    el.compareBestSub = $('#compareBestSub');
    el.compareTier = $('#compareTier');
    el.compareRows = $('#compareRows');
    el.statSpread = $('#statSpread');
    el.statBestMargin = $('#statBestMargin');
    el.statWorstMargin = $('#statWorstMargin');
    el.statMonthlyGap = $('#statMonthlyGap');
    el.compareInsight = $('#compareInsight');
    el.compareTable = $('#compareTable');
    el.shareCompare = $('#shareCompare');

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
  var activeTab = 'margin';

  function setTab(tab, focus) {
    var next = TABS.indexOf(tab) >= 0 ? tab : 'margin';
    activeTab = next;
    var map = {
      margin: [el.tabMargin, el.panelMargin],
      price: [el.tabPrice, el.panelPrice],
      compare: [el.tabCompare, el.panelCompare]
    };
    TABS.forEach(function (key) {
      var pair = map[key];
      var on = key === next;
      pair[0].classList.toggle('is-active', on);
      pair[0].setAttribute('aria-selected', String(on));
      pair[0].tabIndex = on ? 0 : -1;
      pair[1].hidden = !on;
      pair[1].classList.toggle('is-active', on);
    });
    if (focus) map[next][0].focus();
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + next);
    } catch (e) { /* file:// 등 */ }
    saveState();
  }

  function initTabs() {
    el.tabMargin.addEventListener('click', function () { setTab('margin'); });
    el.tabPrice.addEventListener('click', function () { setTab('price'); });
    el.tabCompare.addEventListener('click', function () { setTab('compare'); });
    $$('.tabs .tab').forEach(function (tab) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(activeTab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    var hash = (location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'margin');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(name, active) {
    $$('.segmented[data-segment="' + name + '"] button, .preset-grid[data-segment="' + name + '"] button').forEach(function (b) {
      var on = b.getAttribute('data-value') === active;
      b.classList.toggle('is-active', on);
      if (b.getAttribute('role') === 'radio') b.setAttribute('aria-checked', String(on));
    });
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Math.abs(Number(b.getAttribute('data-' + attr)) - Number(value)) < 1e-9);
    });
  }

  function setBar(node, part, whole) {
    var pct = whole > 0 ? clamp(part / whole * 100, 0, 100) : 0;
    node.style.width = pct.toFixed(2) + '%';
    node.classList.toggle('is-zero', pct <= 0.05);
  }

  /* ── 마진 탭 ──────────────────────────────────────────── */
  function syncMarginForm(skipInputs) {
    var p = C.presetOf(state.preset);

    if (!skipInputs) {
      el.inSale.value = String(Math.round(state.salePrice));
      el.inCost.value = String(Math.round(state.cost));
      el.inShip.value = String(Math.round(state.shipCost));
      el.inPack.value = String(Math.round(state.packCost));
      el.inAd.value = String(Math.round(state.adPerUnit));
      el.inRoas.value = String(state.roas);
      el.inFee.value = String(state.feePct);
      el.inVatCredit.checked = !!state.vatCredit;
    }

    el.saleBadge.textContent = wonShort(state.salePrice);
    el.costBadge.textContent = state.cost === 0 ? '없음' : wonShort(state.cost);
    el.shipBadge.textContent = state.shipCost === 0 ? '0원' : wonShort(state.shipCost);
    el.packBadge.textContent = state.packCost === 0 ? '0원' : wonShort(state.packCost);
    el.feeBadge.textContent = percent(state.feePct, 2);

    syncSegments('preset', state.preset);
    syncSegments('costVat', state.costVatMode);
    syncSegments('adMode', state.adMode);
    syncSegments('taxType', state.taxType);

    el.presetHelp.textContent = p
      ? p.note
      : '정산서에 찍힌 실제 수수료율을 넣으세요. 요율 표기가 부가세 별도라면 1.1을 곱한 값을 넣어야 정확합니다.';
    if (el.feeHelp) {
      el.feeHelp.textContent = state.preset === 'custom'
        ? '정산서의 실제 차감률을 그대로 넣으세요. 요율표가 부가세 별도라면 1.1을 곱한 값입니다.'
        : '프리셋 값이 들어가 있습니다. 내 계약이나 카테고리 요율이 다르면 이 값을 고치세요(자동으로 직접 입력으로 바뀝니다).';
    }

    el.adPerUnitWrap.hidden = state.adMode !== 'perUnit';
    el.adRoasWrap.hidden = state.adMode !== 'roas';
    el.adHelp.textContent = state.adMode === 'roas'
      ? 'ROAS는 매출 ÷ 광고비입니다. ROAS 400%면 판매가의 25%를 광고비로 쓰는 셈입니다.'
      : '건당 광고비를 넣으세요. 잘 모르겠으면 0으로 두고 나중에 실제 광고비로 바꿔 보세요.';

    el.sectorWrap.hidden = state.taxType !== 'simple';
    el.taxHelp.textContent = state.taxType === 'simple'
      ? '간이과세자는 공급대가 × 업종 부가율 × 10%로 냅니다. 소매업 4%면 판매가의 0.4% 수준이라 부담이 아주 작습니다.'
      : '일반과세자는 판매가의 9.09%를 매출세액으로 잡고, 매입원가·수수료·물류·광고의 매입세액을 뺍니다.';
  }

  function renderMargin() {
    var r = C.unitEconomics(opts());
    var m = C.monthly(opts());
    var o = r.input;

    el.qsNet.textContent = wonShort(r.net);
    el.qsMargin.textContent = percent(r.marginPct, 1);
    el.qsVat.textContent = wonShort(r.vatDue);

    el.netAmount.textContent = won(r.net);
    el.netLabel.textContent = r.net < 0 ? '한 개 팔면 오히려 나가는 돈' : '한 개 팔면 남는 돈';
    el.netSub.textContent = '판매가 ' + won(o.salePrice) + '원 · ' + presetLabel(o.preset) + ' ' +
      percent(r.feePct, 2) + ' · ' + taxLabel(o.taxType);
    el.marginTier.textContent = '마진 ' + percent(r.marginPct, 1);
    var tier = r.marginPct >= 30 ? 1 : r.marginPct >= 15 ? 2 : r.marginPct >= 0 ? 3 : 0;
    el.marginTier.setAttribute('data-tier', String(tier));

    setBar(el.barCost, r.costCash + r.logistics, r.salePrice);
    setBar(el.barFee, r.fee, r.salePrice);
    setBar(el.barVat, r.vatDue, r.salePrice);
    setBar(el.barNet, Math.max(0, r.net), r.salePrice);
    el.legendCost.textContent = wonShort(r.costCash + r.logistics);
    el.legendFee.textContent = wonShort(r.fee);
    el.legendVat.textContent = wonShort(r.vatDue);
    el.legendNet.textContent = wonShort(r.net);

    var rows = '';
    rows += row('판매가', won(r.salePrice) + '원', '고객이 낸 금액(부가세 포함)');
    rows += row('마켓 수수료', '-' + won(r.fee) + '원', percent(r.feePct, 2) + ' · ' + presetLabel(o.preset), 'is-dim');
    rows += row('매입원가', '-' + won(r.costCash) + '원',
      o.costVatMode === 'included'
        ? '부가세 포함 · 공급가 ' + won(r.costSupply) + '원 + 부가세 ' + won(r.costVat) + '원'
        : '부가세 별도 · 공급가 ' + won(r.costSupply) + '원 + 부가세 ' + won(r.costVat) + '원',
      'is-dim');
    rows += row('배송·포장', '-' + won(r.logistics) + '원',
      '배송 ' + won(r.ship) + '원' + (r.pack > 0 ? ' + 포장 ' + won(r.pack) + '원' : ''), 'is-dim');
    if (r.ad > 0) {
      rows += row('광고비', '-' + won(r.ad) + '원',
        o.adMode === 'roas' ? 'ROAS ' + Math.round(o.roas) + '% · 판매가의 ' + percent(r.adPct) : '건당 광고비', 'is-dim');
    }
    rows += row('납부 부가세 (추정)', '-' + won(r.vatDue) + '원',
      o.taxType === 'simple'
        ? '간이과세자 · 부가율 ' + C.RATE.simpleBase[o.simpleSector] + '%'
        : '매출세액 ' + won(r.salesVat) + '원 − 매입세액 ' + won(r.inputVat) + '원',
      'is-dim');
    rows += row('개당 순수익', won(r.net) + '원', '이 금액이 통장에 남습니다', 'total');
    el.marginRows.innerHTML = rows;

    el.statMargin.textContent = percent(r.marginPct, 1);
    el.statSettlement.textContent = won(r.settlement) + '원';
    var bep = C.breakEvenPrice(opts());
    el.statBep.textContent = bep === null ? '-' : won(bep) + '원';
    el.statMonthly.textContent = wonShort(m.net);

    /* 인사이트 */
    var lines = [];
    if (r.net < 0) {
      lines.push('지금 조건으로는 한 개 팔 때마다 <strong>' + wonShort(Math.abs(r.net)) + '</strong>씩 손해입니다. 판매가를 ' +
        (bep === null ? '올리거나 원가·광고비를 낮춰야' : '<strong>' + wonShort(bep) + '</strong> 위로 올리거나 원가·광고비를 낮춰야') + ' 합니다.');
      el.marginInsight.classList.add('is-warn');
    } else {
      lines.push('판매가 ' + wonShort(r.salePrice) + ' 중 <strong>' + wonShort(r.costCash + r.logistics) + '</strong>이 원가·물류, ' +
        wonShort(r.fee) + '이 수수료, ' + wonShort(r.vatDue) + '이 부가세로 나가고 <strong>' + wonShort(r.net) + '</strong>이 남습니다.');
      if (r.marginPct >= 30) {
        lines.push('마진율 ' + percent(r.marginPct, 1) + '은 생활용품·식품 셀러가 흔히 목표로 하는 20~30%보다 높은 편입니다.');
      } else if (r.marginPct < 10) {
        lines.push('마진율이 ' + percent(r.marginPct, 1) + '로 낮습니다. 반품 한 건이면 몇 개를 팔아도 메워지지 않는 구간이라, 원가나 판매가를 다시 보는 게 좋습니다.');
      }
      el.marginInsight.classList.remove('is-warn');
    }

    var target = C.targetPrice(opts(), o.targetMargin);
    if (target === null) {
      var ceil = C.marginCeiling(opts());
      lines.push('수수료 ' + percent(r.feePct, 2) + '와 부가세를 빼면 이 구조에서 마진율은 아무리 비싸게 팔아도 <strong>' +
        percent(ceil.marginPct, 1) + '</strong>을 넘기 어렵습니다. 목표 마진을 낮추거나 수수료가 낮은 채널을 함께 보세요.');
    } else if (target > o.salePrice) {
      lines.push('목표 마진 <strong>' + percent(o.targetMargin, 0) + '</strong>을 남기려면 <strong>' + wonShort(target) +
        '</strong> 이상에 팔아야 합니다(지금보다 ' + wonShort(target - o.salePrice) + ' 높음).');
    } else {
      lines.push('목표 마진 <strong>' + percent(o.targetMargin, 0) + '</strong> 기준 판매가는 <strong>' + wonShort(target) +
        '</strong>이라 지금 가격으로도 충분합니다.');
    }

    var need = C.requiredDailyUnits(opts());
    if (need.units === null) {
      lines.push('개당 순수익이 0 이하라 목표 월 순수익을 채울 수 없습니다.');
    } else {
      lines.push('월 <strong>' + wonShort(o.targetProfit) + '</strong>을 남기려면 하루 <strong>' + nf.format(need.units) +
        '개</strong>를 팔아야 합니다(월 매출 ' + wonShort(need.neededSales) + ').');
    }

    if (o.taxType === 'simple') {
      var annual = C.annualSalesEstimate(opts());
      if (annual < C.RATE.simplePayThreshold) {
        lines.push('지금 판매량이면 연 매출 추정 <strong>' + wonShort(annual) + '</strong>으로 4,800만원 아래라, 간이과세자는 납부세액이 없을 수 있습니다.');
      }
    }

    el.marginInsight.innerHTML = lines.join(' ');

    /* 목표 상자 */
    el.goalTargetPrice.textContent = target === null ? '불가' : wonShort(target);
    el.goalTargetNote.textContent = target === null
      ? '수수료·부가세가 목표 마진을 넘습니다'
      : '마진 ' + percent(o.targetMargin, 0) + '를 남기려면' + (target > o.salePrice ? ' · 지금보다 +' + wonShort(target - o.salePrice) : ' · 지금 가격으로 충분');
    el.goalDailyUnits.textContent = need.units === null ? '불가' : '하루 ' + nf.format(need.units) + '개';
    el.goalDailyNote.textContent = need.units === null
      ? '개당 순수익이 0 이하입니다'
      : '월 ' + wonShort(o.targetProfit) + ' · ' + o.days + '일 영업';
  }

  function marginShareText() {
    var r = C.unitEconomics(opts());
    var m = C.monthly(opts());
    var o = r.input;
    var need = C.requiredDailyUnits(opts());
    var bep = C.breakEvenPrice(opts());
    var target = C.targetPrice(opts(), o.targetMargin);
    var lines = [
      '마진·순수익 계산 (모의 계산)',
      '· 판매가 ' + won(r.salePrice) + '원 · 원가 ' + won(r.costCash) + '원 · 배송·포장 ' + won(r.logistics) + '원',
      '· ' + presetLabel(o.preset) + ' 수수료 ' + percent(r.feePct, 2) + ' · ' + taxLabel(o.taxType) +
        ' · 납부 부가세 ' + won(r.vatDue) + '원',
      '· 개당 순수익 ' + won(r.net) + '원 · 마진율 ' + percent(r.marginPct, 1),
      '· 정산 예상액 ' + won(r.settlement) + '원',
      '· 손익분기 판매가 ' + (bep === null ? '-' : won(bep) + '원'),
      '· 목표 마진 ' + percent(o.targetMargin, 0) + ' 판매가 ' + (target === null ? '불가' : won(target) + '원'),
      '· 목표 월 순수익 ' + won(o.targetProfit) + '원 → 하루 ' + (need.units === null ? '불가' : need.units + '개'),
      '· 지금 판매량(하루 ' + o.dailyUnits + '개)이면 월 순수익 ' + won(m.net) + '원'
    ];
    var url = shareUrl();
    if (url) lines.push('', '마진 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 판매가·판매량 탭 ─────────────────────────────────── */
  function syncPriceForm(skipInputs) {
    if (!skipInputs) {
      el.inTargetMargin.value = String(state.targetMargin);
      el.inTargetProfit.value = String(Math.round(state.targetProfit));
      el.inDailyUnits.value = String(state.dailyUnits);
      el.inDays.value = String(state.days);
    }
    el.targetMarginBadge.textContent = percent(state.targetMargin, 0);
    el.targetProfitBadge.textContent = wonShort(state.targetProfit);
    el.dailyUnitsBadge.textContent = state.dailyUnits + '개';
    el.daysBadge.textContent = state.days + '일';

    var r = C.unitEconomics(opts());
    el.priceReadout.textContent = won(state.salePrice) + '원 · 마진 ' + percent(r.marginPct, 1);
    el.priceModeReadout.textContent = presetLabel(state.preset) + ' ' + percent(r.feePct, 2) + ' · ' + taxLabel(state.taxType);
  }

  function renderPrice() {
    var r = C.unitEconomics(opts());
    var o = r.input;
    var target = C.targetPrice(opts(), o.targetMargin);
    var bep = C.breakEvenPrice(opts());
    var need = C.requiredDailyUnits(opts());
    var m = C.monthly(opts());

    el.targetPriceLabel.textContent = '목표 마진 ' + percent(o.targetMargin, 0) + '를 남기는 판매가';
    el.targetPriceAmount.textContent = target === null ? '불가' : won(target);
    if (target === null) {
      var ceil = C.marginCeiling(opts());
      el.targetPriceTier.textContent = '수수료 한계';
      el.targetPriceTier.setAttribute('data-tier', '0');
      el.targetPriceSub.textContent = '이 수수료율에서는 마진 ' + percent(ceil.marginPct, 1) + '이 한계입니다';
    } else if (target > o.salePrice) {
      el.targetPriceTier.textContent = '지금보다 +' + wonShort(target - o.salePrice);
      el.targetPriceTier.setAttribute('data-tier', '2');
      el.targetPriceSub.textContent = '지금 ' + won(o.salePrice) + '원이면 마진 ' + percent(r.marginPct, 1) +
        ' · 목표까지 ' + wonShort(target - o.salePrice) + ' 부족';
    } else {
      el.targetPriceTier.textContent = '지금 가격으로 충분';
      el.targetPriceTier.setAttribute('data-tier', '1');
      el.targetPriceSub.textContent = '지금 ' + won(o.salePrice) + '원이면 마진 ' + percent(r.marginPct, 1) +
        ' · 목표보다 ' + wonShort(o.salePrice - target) + ' 높게 팔고 있습니다';
    }

    var rows = '';
    rows += row('목표 마진율', percent(o.targetMargin, 0), '판매가 대비 순수익 비율');
    rows += row('목표 마진 판매가', target === null ? '불가' : won(target) + '원',
      target === null ? '수수료·부가세가 목표를 넘습니다' : '목표를 맞추는 최소 가격');
    rows += row('손익분기 판매가', bep === null ? '-' : won(bep) + '원', '이 아래면 한 개 팔 때마다 손해', 'is-dim');
    rows += row('지금 판매가', won(o.salePrice) + '원', '마진 ' + percent(r.marginPct, 1) + ' · 순수익 ' + won(r.net) + '원');
    rows += row('필요 하루 판매량', need.units === null ? '불가' : nf.format(need.units) + '개',
      '목표 월 ' + wonShort(o.targetProfit) + ' ÷ (개당 ' + wonShort(r.net) + ' × ' + o.days + '일)');
    rows += row('지금 월 순수익', won(m.net) + '원', '하루 ' + o.dailyUnits + '개 × ' + o.days + '일', 'total');
    el.priceRows.innerHTML = rows;

    el.statBepPrice.textContent = bep === null ? '-' : won(bep) + '원';
    el.statNeedUnits.textContent = need.units === null ? '불가' : nf.format(need.units) + '개';
    el.statNowMonthly.textContent = wonShort(m.net);
    var reach = o.targetProfit > 0 ? m.net / o.targetProfit * 100 : (m.net > 0 ? 100 : 0);
    el.statReach.textContent = percent(reach, 0);

    var lines = [];
    if (target === null) {
      var ceil2 = C.marginCeiling(opts());
      lines.push('수수료 ' + percent(r.feePct, 2) + '에 부가세를 더하면 목표 마진 ' + percent(o.targetMargin, 0) +
        '는 이 구조에서 만들 수 없습니다. 마진율의 한계는 약 <strong>' + percent(ceil2.marginPct, 1) + '</strong>입니다.');
      el.priceInsight.classList.add('is-warn');
    } else {
      lines.push('목표 마진 ' + percent(o.targetMargin, 0) + '를 남기려면 <strong>' + wonShort(target) +
        '</strong> 이상에 팔면 됩니다. 그 아래로 내릴 수 있는 마지노선은 손익분기 판매가 <strong>' + wonShort(bep) + '</strong>입니다.');
      if (target <= o.salePrice) {
        lines.push('지금 가격이 이미 목표를 넘으니, 그 여유(' + wonShort(o.salePrice - target) + ')를 쿠폰이나 무료배송 이벤트에 쓸 수 있습니다. 다만 쿠폰 부담액은 배송비·포장비 칸에 넣어 다시 확인하세요.');
      }
      el.priceInsight.classList.remove('is-warn');
    }

    if (need.units === null) {
      lines.push('개당 순수익이 0 이하라 목표 월 순수익을 채울 수 없습니다. 판매가를 올리거나 원가를 낮춘 뒤 다시 보세요.');
      el.priceInsight.classList.add('is-warn');
    } else {
      lines.push('월 ' + wonShort(o.targetProfit) + '을 남기려면 하루 <strong>' + nf.format(need.units) +
        '개</strong>(월 ' + nf.format(need.units * o.days) + '개)를 팔아야 하고, 월 매출은 ' + wonShort(need.neededSales) + '입니다.');
      if (m.net >= o.targetProfit && o.targetProfit > 0) {
        lines.push('지금 판매량(하루 ' + o.dailyUnits + '개)이면 목표의 <strong>' + percent(reach, 0) + '</strong>를 이미 채웁니다.');
      } else if (o.targetProfit > 0) {
        lines.push('지금 판매량이면 목표의 ' + percent(reach, 0) + ' 수준입니다. 하루 <strong>' +
          nf.format(Math.max(0, need.units - o.dailyUnits)) + '개</strong>를 더 팔아야 목표에 닿습니다.');
      }
    }
    el.priceInsight.innerHTML = lines.join(' ');

    el.priceTable.tBodies[0].innerHTML = C.priceTable(opts()).map(function (t) {
      return '<tr' + (t.isNow ? ' class="is-now"' : '') + '><th scope="row">' + nf.format(t.price) + '원</th>' +
        '<td>' + won(t.net) + '</td>' +
        '<td>' + percent(t.marginPct, 1) + '</td>' +
        '<td>' + won(t.vatDue) + '</td></tr>';
    }).join('');
  }

  function priceShareText() {
    var r = C.unitEconomics(opts());
    var o = r.input;
    var target = C.targetPrice(opts(), o.targetMargin);
    var bep = C.breakEvenPrice(opts());
    var need = C.requiredDailyUnits(opts());
    var lines = [
      '목표 판매가·판매량 계산 (모의 계산)',
      '· 지금 판매가 ' + won(o.salePrice) + '원 · 마진 ' + percent(r.marginPct, 1) + ' · 순수익 ' + won(r.net) + '원',
      '· 손익분기 판매가 ' + (bep === null ? '-' : won(bep) + '원'),
      '· 목표 마진 ' + percent(o.targetMargin, 0) + ' → 판매가 ' + (target === null ? '불가' : won(target) + '원'),
      '· 목표 월 순수익 ' + won(o.targetProfit) + '원 → 하루 ' + (need.units === null ? '불가' : need.units + '개'),
      '· ' + presetLabel(o.preset) + ' 수수료 ' + percent(r.feePct, 2) + ' · ' + taxLabel(o.taxType)
    ];
    var url = shareUrl();
    if (url) lines.push('', '마진 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 마켓 비교 탭 ─────────────────────────────────────── */
  function syncCompareForm(skipInputs) {
    if (!skipInputs) el.inFee.value = String(state.feePct);
    el.compareFeeReadout.textContent = percent(state.feePct, 2);
    var r = C.unitEconomics(opts());
    el.compareReadout.textContent = won(state.salePrice) + '원 · 원가 ' + won(state.cost) + '원';
    el.compareSubReadout.textContent = '배송·포장 ' + won(r.logistics) + '원 · ' + taxLabel(state.taxType);
  }

  function renderCompare() {
    var cmp = C.compareMarkets(opts());
    var o = cmp.input;
    var best = cmp.rows.filter(function (x) { return x.key === cmp.best; })[0];
    var smart = cmp.rows.filter(function (x) { return x.key === 'smartstore'; })[0];

    el.compareResultLabel.textContent = '개당 순수익이 가장 큰 곳';
    el.compareBest.textContent = best.short;
    if (best.key === 'smartstore') {
      el.compareBestSub.textContent = '지금 조건에서는 스마트스토어가 가장 많이 남습니다';
    } else {
      el.compareBestSub.textContent = '스마트스토어보다 ' + wonShort(Math.abs(best.net - smart.net)) + ' 더 남습니다';
    }
    el.compareTier.textContent = '최대 마진';
    el.compareTier.setAttribute('data-tier', '1');

    var rows = '';
    cmp.rows.forEach(function (x) {
      rows += row(x.name, won(x.net) + '원',
        '수수료 ' + percent(x.feePct, 2) + ' · 물류 ' + won(x.logistics) + '원' +
        (x.fixedLogistics === null ? '' : ' (쿠팡 물류)'),
        x.key === cmp.best ? 'total' : '');
    });
    el.compareRows.innerHTML = rows;

    var netList = cmp.rows.map(function (x) { return x.net; });
    var marginList = cmp.rows.map(function (x) { return x.marginPct; });
    el.statSpread.textContent = won(Math.max.apply(null, netList) - Math.min.apply(null, netList)) + '원';
    el.statBestMargin.textContent = percent(Math.max.apply(null, marginList), 1);
    el.statWorstMargin.textContent = percent(Math.min.apply(null, marginList), 1);
    el.statMonthlyGap.textContent = wonShort(cmp.spread * o.dailyUnits * o.days);

    var lines = [];
    lines.push('같은 상품을 채널만 바꾸면 개당 순수익이 <strong>' + wonShort(cmp.spread) + '</strong>까지 벌어집니다. 하루 ' +
      o.dailyUnits + '개씩 ' + o.days + '일 팔면 월 <strong>' + wonShort(cmp.spread * o.dailyUnits * o.days) + '</strong> 차이입니다.');
    if (best.key === 'own') {
      lines.push('자사몰은 수수료가 가장 낮지만 손님을 직접 데려와야 합니다. 광고비를 건당 2,000~3,000원으로 넣어 보면 순위가 바뀌는 경우가 많습니다.');
    }
    if (best.key === 'rocketgrowth') {
      lines.push('로켓그로스는 내 택배비 대신 쿠팡 물류비로 계산해 유리하게 나온 것입니다. 보관비·반품비와 상품 사이즈에 따라 실제 비용이 달라지니 윙에서 확인하세요.');
    }
    lines.push('스마트스토어는 판매자 마케팅 링크 유입 주문이면 판매수수료가 1%로 내려가 수수료가 약 2.95%까지 낮아집니다. 블로그·SNS 링크를 쓸 때는 공식 마케팅 링크를 쓰세요.');
    var esm = cmp.rows.filter(function (x) { return x.key === 'esm'; })[0];
    if (esm && esm.net < 0) {
      lines.push('지마켓·옥션은 수수료가 ' + percent(esm.feePct, 1) + '라 이 가격에서는 팔수록 손해입니다. 판매가를 올리거나 다른 채널을 먼저 보세요.');
      el.compareInsight.classList.add('is-warn');
    } else {
      el.compareInsight.classList.remove('is-warn');
    }
    el.compareInsight.innerHTML = lines.join(' ');

    el.compareTable.tBodies[0].innerHTML = cmp.rows.map(function (x) {
      return '<tr' + (x.key === cmp.best ? ' class="is-now"' : '') + '><th scope="row">' + x.short + '</th>' +
        '<td>' + percent(x.feePct, 2) + '</td>' +
        '<td>' + won(x.fee) + '</td>' +
        '<td>' + won(x.logistics) + '</td>' +
        '<td>' + won(x.net) + '</td>' +
        '<td>' + percent(x.marginPct, 1) + '</td></tr>';
    }).join('');
  }

  function compareShareText() {
    var cmp = C.compareMarkets(opts());
    var o = cmp.input;
    var lines = [
      '마켓별 순수익 비교 (모의 계산)',
      '· 판매가 ' + won(o.salePrice) + '원 · 원가 ' + won(o.cost) + '원 · 배송·포장 ' + won(C.unitEconomics(o).logistics) + '원'
    ];
    cmp.rows.forEach(function (x) {
      lines.push('· ' + x.name + ' ' + percent(x.feePct, 2) + ' → 순수익 ' + won(x.net) + '원 (마진 ' + percent(x.marginPct, 1) + ')');
    });
    lines.push('· 가장 유리: ' + cmp.rows.filter(function (x) { return x.key === cmp.best; })[0].name);
    var url = shareUrl();
    if (url) lines.push('', '마진 계산기 → ' + url);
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
    el.promoHeading.textContent = coupang.heading || '포장·출고 작업대 준비';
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
  var INPUT_MAP = {
    salePrice: 'inSale',
    cost: 'inCost',
    shipCost: 'inShip',
    packCost: 'inPack',
    adPerUnit: 'inAd',
    roas: 'inRoas',
    feePct: 'inFee',
    targetMargin: 'inTargetMargin',
    targetProfit: 'inTargetProfit',
    dailyUnits: 'inDailyUnits',
    days: 'inDays'
  };

  function syncInputValue(key) {
    var input = el[INPUT_MAP[key]];
    if (input) input.value = String(FIELDS[key].int ? Math.round(state[key]) : state[key]);
  }

  function bindNumberInputs() {
    Object.keys(INPUT_MAP).forEach(function (key) {
      var input = el[INPUT_MAP[key]];
      if (!input) return;
      var f = FIELDS[key];
      input.addEventListener('input', function () {
        var v = parseFloat(pkRawNum(input.value));
        if (!isFinite(v)) v = 0;
        state[key] = clamp(v, f.min, f.max);
        if (key === 'feePct') state.preset = 'custom';
        refresh();
      });
      input.addEventListener('change', function () {
        var v = parseFloat(pkRawNum(input.value));
        if (!isFinite(v)) v = f.min;
        state[key] = f.int ? Math.round(clamp(v, f.min, f.max)) : clamp(v, f.min, f.max);
        if (key === 'feePct') state.preset = 'custom';
        input.value = String(f.int ? state[key] : state[key]);
        refresh();
      });
    });
  }

  function bindChips() {
    var chips = {
      sale: 'salePrice',
      cost: 'cost',
      ship: 'shipCost',
      pack: 'packCost',
      ad: 'adPerUnit',
      fee: 'feePct',
      margin: 'targetMargin',
      profit: 'targetProfit',
      units: 'dailyUnits',
      days: 'days'
    };
    Object.keys(chips).forEach(function (attr) {
      var key = chips[attr];
      $$('.chips [data-' + attr + ']').forEach(function (b) {
        b.addEventListener('click', function () {
          var raw = b.getAttribute('data-' + attr);
          state[key] = clamp(parseFloat(raw), FIELDS[key].min, FIELDS[key].max);
          if (key === 'feePct') state.preset = 'custom';
          if (key === 'adPerUnit' && state.adMode !== 'perUnit') state.adMode = 'perUnit';
          syncInputValue(key);
          refresh();
        });
      });
    });
  }

  function bindSegments() {
    $$('.preset-grid[data-segment="preset"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-value');
        var p = C.presetOf(key);
        state.preset = key;
        if (p && p.fee !== null) state.feePct = p.fee;
        el.inFee.value = String(state.feePct);
        refresh();
      });
    });
    $$('.segmented[data-segment="costVat"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.costVatMode = b.getAttribute('data-value');
        refresh();
      });
    });
    $$('.segmented[data-segment="adMode"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.adMode = b.getAttribute('data-value');
        refresh();
      });
    });
    $$('.segmented[data-segment="taxType"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.taxType = b.getAttribute('data-value');
        refresh();
      });
    });
    el.inVatCredit.addEventListener('change', function () {
      state.vatCredit = !!el.inVatCredit.checked;
      refresh();
    });
    el.inSector.addEventListener('change', function () {
      state.simpleSector = el.inSector.value;
      refresh();
    });
  }

  function bindActions() {
    el.shareMargin.addEventListener('click', function () { doShare(marginShareText()); });
    el.sharePrice.addEventListener('click', function () { doShare(priceShareText()); });
    el.shareCompare.addEventListener('click', function () { doShare(compareShareText()); });
  }

  function refresh() {
    syncChips('sale', state.salePrice);
    syncChips('cost', state.cost);
    syncChips('ship', state.shipCost);
    syncChips('pack', state.packCost);
    syncChips('ad', state.adPerUnit);
    syncChips('fee', state.feePct);
    syncChips('margin', state.targetMargin);
    syncChips('profit', state.targetProfit);
    syncChips('units', state.dailyUnits);
    syncChips('days', state.days);

    syncMarginForm(true);
    renderMargin();
    syncPriceForm(true);
    renderPrice();
    syncCompareForm(true);
    renderCompare();
    saveState();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    el.inSector.value = state.simpleSector;
    syncMarginForm();
    syncPriceForm();
    syncCompareForm();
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
