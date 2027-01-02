/*!
 * app.js — 2026 해외주식 양도소득세 · 손익통산 절세 · 증여 이월과세 계산기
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

  var C = window.StockTaxCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'stx.state.v1';
  var THEME_KEY = 'stx.theme';
  var TABS = ['calc', 'save', 'gift'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function todayISO() {
    var d = new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDaysISO(iso, days) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return iso;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]) + days * 86400000;
    var d = new Date(t);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function won(n) { return nf.format(Math.round(n || 0)); }
  function signed(n) {
    var v = Math.round(n || 0);
    return (v > 0 ? '+' : '') + nf.format(v);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 1억 2,345만원 · 660만원 · 90.2만원 · 8,400원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v || 0));
    var sign = (v || 0) < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return sign + eok + '억원';
      if (man >= 10000) {
        return sign + eok + '억 ' + nf.format(Math.floor(man / 10000)) + '억 ' +
          nf.format(man % 10000) + '만원';
      }
      return sign + eok + '억 ' + nf.format(man) + '만원';
    }
    if (n >= 10000000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    if (n >= 100000) {
      var m = (n / 10000).toFixed(1);
      if (m.slice(-2) === '.0') m = m.slice(0, -2);
      return sign + m + '만원';
    }
    return sign + nf.format(n) + '원';
  }

  function percent(v, digits) {
    var d = digits === undefined ? 1 : digits;
    if (!isFinite(v)) return '—';
    var n = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
    return (n % 1 === 0 ? n.toFixed(0) : n.toFixed(d)) + '%';
  }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'calc',
    gain: 12000000,
    loss: 2000000,
    planned: 3000000,
    fees: 400000,
    gift: {
      donorCost: 5000000,
      giftValue: 10000000,
      salePrice: 15000000,
      giftTax: 0,
      fees: 0,
      giftDate: todayISO(),
      saleDate: addDaysISO(todayISO(), 180)
    }
  };

  var MAX = 100000000000;

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    ['gain', 'loss', 'planned', 'fees'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = clamp(v, 0, MAX);
    });
    if (raw.gift && typeof raw.gift === 'object') {
      ['donorCost', 'giftValue', 'salePrice', 'giftTax', 'fees'].forEach(function (k) {
        var v = parseFloat(raw.gift[k]);
        if (isFinite(v) && v >= 0) state.gift[k] = clamp(v, 0, MAX);
      });
      if (C.parseDate(raw.gift.giftDate) !== null) state.gift.giftDate = raw.gift.giftDate;
      if (C.parseDate(raw.gift.saleDate) !== null) state.gift.saleDate = raw.gift.saleDate;
    }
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
      gain: state.gain,
      loss: state.loss,
      fees: state.fees,
      planned: state.planned
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
    }
    return base;
  }

  function giftOpts() {
    return {
      donorCost: state.gift.donorCost,
      giftValue: state.gift.giftValue,
      salePrice: state.gift.salePrice,
      fees: state.gift.fees,
      giftTax: state.gift.giftTax,
      giftDate: state.gift.giftDate,
      saleDate: state.gift.saleDate
    };
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabCalc = $('#tabCalc');
    el.tabSave = $('#tabSave');
    el.tabGift = $('#tabGift');
    el.panelCalc = $('#panelCalc');
    el.panelSave = $('#panelSave');
    el.panelGift = $('#panelGift');

    el.qsNet = $('#qsNet');
    el.qsTax = $('#qsTax');
    el.qsSaving = $('#qsSaving');

    el.inGain = $('#inGain');
    el.inLoss = $('#inLoss');
    el.inPlanned = $('#inPlanned');
    el.inFees = $('#inFees');
    el.gainBadge = $('#gainBadge');
    el.lossBadge = $('#lossBadge');
    el.plannedBadge = $('#plannedBadge');
    el.feesBadge = $('#feesBadge');

    el.taxResultLabel = $('#taxResultLabel');
    el.taxAmount = $('#taxAmount');
    el.taxSub = $('#taxSub');
    el.taxTier = $('#taxTier');
    el.taxRows = $('#taxRows');
    el.statConfirmedTax = $('#statConfirmedTax');
    el.statSaving = $('#statSaving');
    el.statTaxable = $('#statTaxable');
    el.taxInsight = $('#taxInsight');
    el.statNeedMore = $('#statNeedMore');
    el.rateTable = $('#rateTable');
    el.rateTableBox = $('#rateTableBox');
    el.shareTax = $('#shareTax');

    el.saveConfirmed = $('#saveConfirmed');
    el.saveTax = $('#saveTax');
    el.saveEdit = $('#saveEdit');
    el.plannedRange = $('#plannedRange');
    el.rangeOut = $('#rangeOut');
    el.zeroBtn = $('#zeroBtn');
    el.saveResultLabel = $('#saveResultLabel');
    el.saveAmount = $('#saveAmount');
    el.saveSub = $('#saveSub');
    el.saveTier = $('#saveTier');
    el.saveRows = $('#saveRows');
    el.statNeeded = $('#statNeeded');
    el.statPlanned = $('#statPlanned');
    el.statRemaining = $('#statRemaining');
    el.statFuture = $('#statFuture');
    el.saveInsight = $('#saveInsight');
    el.lossTable = $('#lossTable');
    el.lossTableBox = $('#lossTableBox');
    el.lossTableNote = $('#lossTableNote');
    el.shareSave = $('#shareSave');

    el.inDonorCost = $('#inDonorCost');
    el.inGiftValue = $('#inGiftValue');
    el.inSalePrice = $('#inSalePrice');
    el.inGiftTax = $('#inGiftTax');
    el.inGiftFees = $('#inGiftFees');
    el.inGiftDate = $('#inGiftDate');
    el.inSaleDate = $('#inSaleDate');
    el.donorCostBadge = $('#donorCostBadge');
    el.giftValueBadge = $('#giftValueBadge');
    el.salePriceBadge = $('#salePriceBadge');
    el.giftTaxBadge = $('#giftTaxBadge');
    el.giftFeesBadge = $('#giftFeesBadge');
    el.giftResultLabel = $('#giftResultLabel');
    el.giftAmount = $('#giftAmount');
    el.giftSub = $('#giftSub');
    el.giftTier = $('#giftTier');
    el.giftRows = $('#giftRows');
    el.statNormalTax = $('#statNormalTax');
    el.statCarryTax = $('#statCarryTax');
    el.statDiff = $('#statDiff');
    el.statAnniversary = $('#statAnniversary');
    el.giftInsight = $('#giftInsight');
    el.shareGift = $('#shareGift');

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
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'calc';
    var map = {
      calc: [el.tabCalc, el.panelCalc],
      save: [el.tabSave, el.panelSave],
      gift: [el.tabGift, el.panelGift]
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
    el.tabCalc.addEventListener('click', function () { setTab('calc'); });
    el.tabSave.addEventListener('click', function () { setTab('save'); });
    el.tabGift.addEventListener('click', function () { setTab('gift'); });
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
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'calc');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-' + attr)) === Number(value));
    });
  }

  function setInputValue(input, value) {
    if (document.activeElement !== input) input.value = String(Math.round(value));
  }

  function syncFieldChips(field, value) {
    $$('.chips [data-field="' + field + '"]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-value')) === Number(value));
    });
  }

  function syncCalcForm() {
    setInputValue(el.inGain, state.gain);
    setInputValue(el.inLoss, state.loss);
    setInputValue(el.inPlanned, state.planned);
    setInputValue(el.inFees, state.fees);
    el.gainBadge.textContent = wonShort(state.gain);
    el.lossBadge.textContent = wonShort(state.loss);
    el.plannedBadge.textContent = wonShort(state.planned);
    el.feesBadge.textContent = wonShort(state.fees);
    syncFieldChips('gain', state.gain);
    syncFieldChips('loss', state.loss);
    syncFieldChips('planned', state.planned);
    syncFieldChips('fees', state.fees);
  }

  function syncGiftForm() {
    setInputValue(el.inDonorCost, state.gift.donorCost);
    setInputValue(el.inGiftValue, state.gift.giftValue);
    setInputValue(el.inSalePrice, state.gift.salePrice);
    setInputValue(el.inGiftTax, state.gift.giftTax);
    setInputValue(el.inGiftFees, state.gift.fees);
    if (document.activeElement !== el.inGiftDate) el.inGiftDate.value = state.gift.giftDate;
    if (document.activeElement !== el.inSaleDate) el.inSaleDate.value = state.gift.saleDate;
    el.donorCostBadge.textContent = wonShort(state.gift.donorCost);
    el.giftValueBadge.textContent = wonShort(state.gift.giftValue);
    el.salePriceBadge.textContent = wonShort(state.gift.salePrice);
    el.giftTaxBadge.textContent = wonShort(state.gift.giftTax);
    el.giftFeesBadge.textContent = wonShort(state.gift.fees);
  }

  /* ── 탭 1: 세금 계산 ────────────────────────────────── */
  function renderCalc() {
    var t = C.calc(opts());
    var empty = t.input.gain === 0 && t.input.loss === 0 && t.input.fees === 0 && t.input.planned === 0;

    el.qsNet.textContent = wonShort(t.net);
    el.qsTax.textContent = wonShort(t.tax);
    el.qsSaving.textContent = wonShort(t.saving);

    el.taxAmount.textContent = won(t.tax);
    el.taxResultLabel.textContent = t.input.planned > 0
      ? '예정 손실까지 반영한 양도소득세'
      : '2027년 양도소득세';
    el.taxSub.textContent = empty
      ? '금액을 넣으면 세금이 바로 계산됩니다'
      : '양도소득금액 ' + wonShort(t.net) + ' · 과세표준 ' + wonShort(t.taxable);

    if (empty) {
      el.taxTier.textContent = '금액을 넣어 주세요';
      el.taxTier.setAttribute('data-tier', '2');
    } else if (t.status === 'loss' || t.status === 'within') {
      el.taxTier.textContent = t.status === 'loss' ? '손실 · 세금 0원' : '공제 내 · 세금 0원';
      el.taxTier.setAttribute('data-tier', '1');
    } else if (t.status === 'high') {
      el.taxTier.textContent = '27.5% 구간';
      el.taxTier.setAttribute('data-tier', '3');
    } else {
      el.taxTier.textContent = '22% 구간';
      el.taxTier.setAttribute('data-tier', '2');
    }

    var rows = '';
    rows += row('실현 양도차익', '+' + won(t.input.gain) + '원', '이익 합계');
    rows += row('실현 양도차손', '−' + won(t.input.loss) + '원', '손실 합계');
    rows += row('수수료·제비용', '−' + won(t.input.fees) + '원', '필요경비');
    rows += row('확정 양도소득금액', won(t.confirmed.net) + '원', '이익 − 손실 − 비용', 'is-dim');
    if (t.input.planned > 0) {
      rows += row('연말 매도 예정 손실', '−' + won(t.input.planned) + '원', '12월 31일 결제분까지');
    }
    rows += row('기본공제', '−' + won(t.deduction) + '원', '국내·해외 합산 1회', 'is-dim');
    rows += row('과세표준', won(t.taxable) + '원', t.taxable > C.RATE.bracket ? '3억원 초과분 25%' : '20% 구간');
    rows += row('국세', won(t.national) + '원', t.taxable > C.RATE.bracket ? '3억 초과분 25%' : '20%');
    rows += row('지방소득세', won(t.local) + '원', '국세의 10%');
    rows += row('총 세액', won(t.tax) + '원', t.net > 0 ? '양도소득금액의 ' + percent(t.effectiveRate) : '낼 세금 없음', 'total');
    el.taxRows.innerHTML = rows;

    el.statConfirmedTax.textContent = won(t.confirmed.tax) + '원';
    el.statSaving.textContent = won(t.saving) + '원';
    el.statTaxable.textContent = wonShort(t.taxable);
    el.statNeedMore.textContent = wonShort(t.remaining);

    var lines = [];
    if (empty) {
      lines.push('올해 판 종목의 이익과 손실을 넣으면 세금과 절세액이 바로 계산됩니다. 이익 1,000만원이면 세금은 <strong>165만원</strong>입니다.');
    } else if (t.status === 'loss') {
      lines.push('올해는 확정 손실이 <strong>' + wonShort(-t.net) + '</strong>입니다. 손실은 같은 해 이익과만 통산되고 다음 해로 넘어가지 않습니다.');
      if (t.input.planned > 0) {
        lines.push('이미 손실이라 예정 손실을 더 실현해도 세금은 0원 그대로이고, 취득가액만 낮아져 나중에 세금이 커질 수 있습니다.');
      }
    } else if (t.taxable === 0) {
      lines.push('양도소득금액 <strong>' + wonShort(t.net) + '</strong>이 기본공제 250만원 이하라 세금이 0원입니다. ' +
        (t.roomGain > 0
          ? '공제 여력이 <strong>' + wonShort(t.roomGain) + '</strong> 남아 있어, 그만큼 더 실현해도 세금이 붙지 않습니다.'
          : '공제를 꽉 채웠습니다. 1원이라도 더 이익이 나면 22%가 붙습니다.'));
    } else if (t.status === 'high') {
      lines.push('과세표준 <strong>' + wonShort(t.taxable) + '</strong> 중 3억원까지 20%, 넘는 <strong>' +
        wonShort(t.taxable - C.RATE.bracket) + '</strong>에 25%를 적용하고 지방소득세 10%를 더해 <strong>' +
        won(t.tax) + '원</strong>입니다.');
    } else {
      lines.push('과세표준 <strong>' + wonShort(t.taxable) + '</strong>에 20% 국세와 10% 지방소득세를 더해 <strong>' +
        won(t.tax) + '원</strong>입니다.');
      if (t.input.planned > 0) {
        if (t.saving > 0) {
          lines.push('예정 손실 <strong>' + wonShort(t.input.planned) + '</strong>을 반영해 <strong>' +
            won(t.saving) + '원</strong>을 아꼈습니다.');
        }
        if (t.remaining > 0) {
          lines.push('세금을 0원으로 만들려면 <strong>' + wonShort(t.remaining) + '</strong>을 더 실현해야 합니다.');
        } else if (t.neededLoss > 0) {
          lines.push('이 손실이면 <strong>세금이 0원</strong>이 됩니다.');
        }
      }
    }
    if (t.input.gain > 0 && t.input.loss === 0) {
      lines.push('올해 실현한 손실이 없다면, 손실 종목을 연내에 팔아 같은 해 이익과 통산하는 것만으로 세금을 줄일 수 있습니다.');
    }
    el.taxInsight.innerHTML = lines.join(' ');

    var table = C.rateTable();
    var nearest = 0;
    for (var i = 1; i < table.length; i++) {
      if (Math.abs(table[i].base - t.taxable) < Math.abs(table[nearest].base - t.taxable)) nearest = i;
    }
    el.rateTable.tBodies[0].innerHTML = table.map(function (r, idx) {
      return '<tr' + (idx === nearest ? ' class="is-now"' : '') + '><th scope="row">' + wonShort(r.base) + '</th>' +
        '<td>' + wonShort(r.national) + '</td>' +
        '<td>' + wonShort(r.local) + '</td>' +
        '<td>' + wonShort(r.total) + '</td></tr>';
    }).join('');
  }

  function shareUrl() {
    return (CFG.siteUrl || '').replace(/\/$/, '') + '/';
  }

  function taxShareText() {
    var t = C.calc(opts());
    var lines = [
      '2027 해외주식 양도소득세 계산 (모의 계산)',
      '· 실현 양도차익 ' + won(t.input.gain) + '원 · 양도차손 ' + won(t.input.loss) + '원 · 수수료 ' + won(t.input.fees) + '원',
      '· 확정 양도소득금액 ' + won(t.confirmed.net) + '원',
      '· 연말 매도 예정 손실 ' + won(t.input.planned) + '원',
      '· 과세표준 ' + won(t.taxable) + '원 · 세금 ' + won(t.tax) + '원 (' + won(t.national) + '원 + 지방 ' + won(t.local) + '원)',
      '· 예정 손실 절세 ' + won(t.saving) + '원' +
        (t.remaining > 0 ? ' · 세금 0원까지 ' + won(t.remaining) + '원 필요' : (t.neededLoss > 0 ? ' · 세금 0원 달성' : ''))
    ];
    var url = shareUrl();
    if (url) lines.push('', '해외주식 양도소득세 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 탭 2: 연말 절세 ────────────────────────────────── */
  function rangeMax(t) {
    var base = Math.max(t.neededLoss * 1.25, state.planned * 1.25, 5000000);
    return Math.max(100000, Math.ceil(base / 100000) * 100000);
  }

  function syncSaveForm() {
    var t = C.calc(opts());
    var max = rangeMax(t);
    el.plannedRange.max = String(max);
    el.plannedRange.value = String(Math.min(state.planned, max));
    var pct = max > 0 ? Math.min(100, state.planned / max * 100) : 0;
    el.plannedRange.style.setProperty('--fill', pct + '%');
    el.rangeOut.textContent = wonShort(state.planned);
    el.zeroBtn.textContent = t.neededLoss > 0
      ? '세금 0원 목표 (' + wonShort(t.neededLoss) + ' 손실)'
      : '이미 세금이 0원입니다';
    el.zeroBtn.disabled = t.neededLoss <= 0;
    syncChips('planned', state.planned);
  }

  function renderSave() {
    var t = C.calc(opts());

    el.saveConfirmed.textContent = wonShort(t.confirmed.net);
    el.saveTax.textContent = wonShort(t.confirmed.tax);
    el.rangeOut.textContent = wonShort(state.planned);

    if (t.neededLoss <= 0) {
      el.saveResultLabel.textContent = '추가 손실의 절세 효과';
      el.saveAmount.textContent = '0';
      el.saveSub.textContent = '이미 낼 세금이 없습니다';
      el.saveTier.textContent = t.confirmed.net <= 0 ? '손실 · 0원' : '공제 내 · 0원';
      el.saveTier.setAttribute('data-tier', '1');
    } else {
      el.saveResultLabel.textContent = '손실을 실현하면 아끼는 세금';
      el.saveAmount.textContent = won(t.saving);
      el.saveSub.textContent = '세금 ' + wonShort(t.confirmed.tax) + ' → ' + wonShort(t.tax);
      if (t.remaining > 0) {
        el.saveTier.textContent = wonShort(t.remaining) + ' 더 필요';
        el.saveTier.setAttribute('data-tier', '2');
      } else {
        el.saveTier.textContent = '세금 0원 달성';
        el.saveTier.setAttribute('data-tier', '1');
      }
    }

    var rows = '';
    rows += row('확정 기준 세금', won(t.confirmed.tax) + '원', '손실 실현 전', 'is-dim');
    rows += row('실현할 손실', '−' + won(t.input.planned) + '원', '12월 31일 결제분까지');
    rows += row('반영 후 양도소득금액', won(t.net) + '원', '확정 ' + wonShort(t.confirmed.net) + ' − 손실');
    rows += row('반영 후 과세표준', won(t.taxable) + '원', '기본공제 250만원 차감');
    rows += row('반영 후 세금', won(t.tax) + '원', '국세 ' + won(t.national) + ' + 지방 ' + won(t.local));
    rows += row('절세액', won(t.saving) + '원', '세금 차이', 'total');
    rows += row(t.remaining > 0 ? '세금 0원까지 남은 손실' : '세금 0원 달성', wonShort(t.remaining),
      t.remaining > 0 ? '이만큼 더 실현하면 0원' : '더 실현할 필요 없음', 'is-dim');
    if (t.excessLoss > 0) {
      rows += row('필요 이상 손실 (소멸)', won(t.excessLoss) + '원', '이월되지 않아 세금 가치 없음', 'is-warn');
    }
    el.saveRows.innerHTML = rows;

    el.statNeeded.textContent = wonShort(t.neededLoss);
    el.statPlanned.textContent = wonShort(t.input.planned);
    el.statRemaining.textContent = wonShort(t.excessLoss);
    el.statFuture.textContent = t.input.planned > 0 ? wonShort(t.future.tax) : '0원';

    var lines = [];
    if (t.neededLoss <= 0) {
      lines.push('확정 손익이 이미 기본공제 250만원 이하라 세금이 0원입니다. 추가로 손실을 실현해도 <strong>세금은 줄지 않습니다</strong>.');
      if (t.input.planned > 0) {
        lines.push('지금 손실을 확정하면 취득가액만 낮아져, 나중에 주가가 회복될 때 세금이 커질 수 있습니다.');
      }
    } else if (t.input.planned <= 0) {
      lines.push('세금을 0원으로 만들려면 <strong>' + wonShort(t.neededLoss) + '</strong>의 손실을 연내에 실현해야 합니다. 손실은 해를 넘기면 쓸 수 없습니다.');
    } else {
      lines.push('손실 <strong>' + wonShort(t.input.planned) + '</strong>을 실현하면 세금이 ' + wonShort(t.confirmed.tax) +
        '에서 <strong>' + wonShort(t.tax) + '</strong>으로 줄어 <strong>' + won(t.saving) + '원</strong>을 아낍니다.');
      if (t.remaining > 0) {
        lines.push('0원까지 <strong>' + wonShort(t.remaining) + '</strong>이 더 필요합니다.');
      } else {
        lines.push('이 손실이면 <strong>세금이 0원</strong>이 됩니다.');
      }
    }
    if (t.excessLoss > 0) {
      lines.push('필요한 손실보다 <strong>' + wonShort(t.excessLoss) + '</strong>을 더 팔면, 그 부분은 이월되지 않아 세금을 줄여주지 못합니다.');
    }
    if (t.input.planned > 0 && t.usedLoss > 0) {
      lines.push('같은 금액을 재매수해 주가가 원래대로 돌아오면 나중에 약 <strong>' + won(t.future.tax) +
        '원</strong>의 세금이 생깁니다. 지금의 절세는 사라진 게 아니라 <strong>미래로 미뤄진 것</strong>입니다.');
    }
    el.saveInsight.innerHTML = lines.join(' ');

    if (t.neededLoss > 0) {
      el.lossTableBox.hidden = false;
      var table = C.lossTable(opts());
      var nearest = 0;
      for (var i = 1; i < table.length; i++) {
        if (Math.abs(table[i].loss - state.planned) < Math.abs(table[nearest].loss - state.planned)) nearest = i;
      }
      el.lossTable.tBodies[0].innerHTML = table.map(function (r, idx) {
        return '<tr' + (idx === nearest ? ' class="is-now"' : '') + '><th scope="row">' + wonShort(r.loss) + '</th>' +
          '<td>' + wonShort(r.taxable) + '</td>' +
          '<td>' + won(r.tax) + '원</td>' +
          '<td>' + won(r.saving) + '원</td></tr>';
      }).join('');
      el.lossTableNote.textContent = '손실을 실현한 만큼 과세표준이 줄어 22%씩 세금이 줄어듭니다. 250만원 공제 아래로 내려가면 더 줄지 않습니다.';
    } else {
      el.lossTableBox.hidden = true;
    }
  }

  function saveShareText() {
    var t = C.calc(opts());
    var lines = [
      '2027 해외주식 연말 손익통산 (모의 계산)',
      '· 확정 양도소득금액 ' + won(t.confirmed.net) + '원 · 확정 세금 ' + won(t.confirmed.tax) + '원',
      '· 실현할 손실 ' + won(t.input.planned) + '원 → 세금 ' + won(t.tax) + '원',
      '· 절세액 ' + won(t.saving) + '원',
      '· 세금 0원까지 필요한 손실 ' + won(t.neededLoss) + '원' +
        (t.remaining > 0 ? ' (앞으로 ' + won(t.remaining) + '원)' : ' (달성)')
    ];
    if (t.excessLoss > 0) {
      lines.push('· 필요한 손실보다 많은 ' + won(t.excessLoss) + '원은 이월되지 않습니다');
    }
    var url = shareUrl();
    if (url) lines.push('', '해외주식 양도소득세 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 탭 3: 증여·신고 ────────────────────────────────── */
  function renderGift() {
    var g = C.gift(giftOpts());
    var gv = g.input;

    el.giftAmount.textContent = won(g.finalTax);
    el.giftSub.textContent = '일반 계산 ' + wonShort(g.normal.tax) + ' · 이월과세 ' + wonShort(g.carry.tax);
    el.giftResultLabel.textContent = (g.eligible && g.applied)
      ? '이월과세로 내는 양도소득세'
      : '일반 계산으로 내는 양도소득세';

    if (!g.valid) {
      el.giftTier.textContent = '날짜를 확인해 주세요';
      el.giftTier.setAttribute('data-tier', '2');
    } else if (!g.since2025) {
      el.giftTier.textContent = '2025년 이전 증여 · 미적용';
      el.giftTier.setAttribute('data-tier', '2');
    } else if (g.eligible && g.applied) {
      el.giftTier.textContent = '이월과세 적용';
      el.giftTier.setAttribute('data-tier', '3');
    } else if (g.eligible && !g.applied) {
      el.giftTier.textContent = '이월과세 미적용';
      el.giftTier.setAttribute('data-tier', '1');
    } else {
      el.giftTier.textContent = '1년 지나 미적용';
      el.giftTier.setAttribute('data-tier', '1');
    }

    var rows = '';
    rows += row('증여자 취득가액', won(gv.donorCost) + '원', '이월과세 기준');
    rows += row('증여재산가액', won(gv.giftValue) + '원', '수증자 취득가액');
    rows += row('양도가액', won(gv.salePrice) + '원', '');
    if (gv.fees > 0) rows += row('수수료·제비용', '−' + won(gv.fees) + '원', '필요경비');
    if (gv.giftTax > 0) rows += row('증여세 상당액', '−' + won(gv.giftTax) + '원', '이월과세 필요경비');
    rows += row('일반 양도차익', won(g.normal.gain) + '원', '양도가 − 증여재산가액', 'is-dim');
    rows += row('일반 계산 세금', won(g.normal.tax) + '원', '22% 기준');
    rows += row('이월과세 양도차익', won(g.carry.gain) + '원', '양도가 − 증여자 취득가', 'is-dim');
    rows += row('이월과세 세금', won(g.carry.tax) + '원', '22% 기준');
    rows += row('적용 세액', won(g.finalTax) + '원', g.applied ? '이월과세 적용' : '일반 계산 적용', 'total');
    if (g.anniversary) {
      rows += row('1년 되는 날', g.anniversary, g.withinYear ? '이날까지 팔면 이월과세 대상' : '이미 지남', 'is-dim');
    }
    el.giftRows.innerHTML = rows;

    el.statNormalTax.textContent = won(g.normal.tax) + '원';
    el.statCarryTax.textContent = won(g.carry.tax) + '원';
    el.statDiff.textContent = (g.difference > 0 ? '+' : (g.difference < 0 ? '−' : '')) + wonShort(Math.abs(g.difference));
    el.statAnniversary.textContent = g.anniversary || '—';

    var lines = [];
    if (!g.valid) {
      lines.push('증여일과 양도일을 정확히 넣어 주세요. 양도일이 증여일보다 빠르면 계산할 수 없습니다.');
    } else if (!g.since2025) {
      lines.push('2024년 12월 31일 이전에 증여받은 주식은 이월과세 대상이 아닙니다. 수증자의 취득가액(증여재산가액)으로 계산합니다.');
      if (g.days <= 3650) {
        lines.push('다만 증여일부터 10년 이내 양도라면 특수관계인 부당행위계산이 검토될 수 있습니다.');
      }
    } else if (g.eligible && g.applied) {
      lines.push('증여일부터 1년이 되는 날까지라 <strong>이월과세</strong>가 적용됩니다. 증여자 취득가액 기준으로 양도차익이 ' +
        wonShort(g.carry.gain - g.normal.gain) + ' 커져 세금이 <strong>' + wonShort(g.difference) + '</strong> 늘어납니다.');
      lines.push('1년 되는 날은 <strong>' + g.anniversary + '</strong>입니다. 그 다음 날부터 양도하면 수증자 취득가액으로 계산합니다.');
    } else if (g.eligible && !g.applied) {
      lines.push('이월과세로 계산한 세금이 오히려 적어 법이 이월과세를 적용하지 않습니다(소득세법 제97조의2제2항제3호). 일반 계산 세금 <strong>' +
        won(g.normal.tax) + '원</strong>을 냅니다.');
    } else {
      lines.push('증여일부터 1년이 지나 이월과세 대상이 아닙니다. 수증자 취득가액(증여재산가액) 기준으로 계산해 세금이 <strong>' +
        won(g.normal.tax) + '원</strong>입니다.');
      if (g.days <= 3650) {
        lines.push('1년이 지나도 증여일부터 10년 이내라면 특수관계인 부당행위계산이 검토될 수 있고, 양도대금이 증여자에게 돌아가면 실질 증여가 문제 됩니다.');
      }
    }
    if (gv.giftTax > 0) {
      lines.push('수증자가 낸 증여세 상당액 <strong>' + won(gv.giftTax) + '원</strong>을 이월과세 필요경비로 반영했습니다.');
    }
    el.giftInsight.innerHTML = lines.join(' ');
  }

  function giftShareText() {
    var g = C.gift(giftOpts());
    var lines = [
      '2027 주식 증여 이월과세 비교 (모의 계산)',
      '· 증여일 ' + g.input.giftDate + ' · 양도일 ' + g.input.saleDate + ' (' + g.days + '일)',
      '· 증여자 취득가 ' + won(g.input.donorCost) + '원 · 증여재산가액 ' + won(g.input.giftValue) + '원 · 양도가 ' + won(g.input.salePrice) + '원',
      '· 일반 계산 세금 ' + won(g.normal.tax) + '원',
      '· 이월과세 세금 ' + won(g.carry.tax) + '원',
      '· 적용 세액 ' + won(g.finalTax) + '원 (' + (g.applied ? '이월과세 적용' : '일반 계산') + ')',
      '· 1년 되는 날 ' + (g.anniversary || '—')
    ];
    var url = shareUrl();
    if (url) lines.push('', '해외주식 양도소득세 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 복사·토스트 ─────────────────────────────────────── */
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
    el.promoHeading.textContent = coupang.heading || '해외주식 정리하는 밤, 커피와 생수';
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
  function setField(key, value) {
    state[key] = clamp(Number(value) || 0, 0, MAX);
    refresh();
  }

  function bindCalcEvents() {
    [['gain', el.inGain], ['loss', el.inLoss], ['planned', el.inPlanned], ['fees', el.inFees]].forEach(function (pair) {
      var key = pair[0], input = pair[1];
      input.addEventListener('input', function () {
        state[key] = readNum(input, 0, 0, MAX);
        el.gainBadge.textContent = wonShort(state.gain);
        el.lossBadge.textContent = wonShort(state.loss);
        el.plannedBadge.textContent = wonShort(state.planned);
        el.feesBadge.textContent = wonShort(state.fees);
        refresh();
      });
    });
    $$('.chips [data-field]').forEach(function (b) {
      b.addEventListener('click', function () {
        setField(b.getAttribute('data-field'), b.getAttribute('data-value'));
      });
    });
    el.shareTax.addEventListener('click', function () { doShare(taxShareText()); });
  }

  function bindSaveEvents() {
    el.plannedRange.addEventListener('input', function () {
      state.planned = clamp(parseFloat(pkRawNum(el.plannedRange.value)) || 0, 0, MAX);
      refresh();
    });
    $$('.chips [data-planned]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.planned = Number(b.getAttribute('data-planned'));
        refresh();
      });
    });
    el.zeroBtn.addEventListener('click', function () {
      var t = C.calc(opts());
      state.planned = t.neededLoss;
      refresh();
      if (t.neededLoss > 0) toast('세금 0원 목표로 손실 금액을 맞췄어요.');
    });
    el.saveEdit.addEventListener('click', function () {
      setTab('calc');
      el.inGain.focus();
    });
    el.shareSave.addEventListener('click', function () { doShare(saveShareText()); });
  }

  function bindGiftEvents() {
    [['donorCost', el.inDonorCost], ['giftValue', el.inGiftValue], ['salePrice', el.inSalePrice],
      ['giftTax', el.inGiftTax], ['fees', el.inGiftFees]].forEach(function (pair) {
      var key = pair[0], input = pair[1];
      input.addEventListener('input', function () {
        state.gift[key] = readNum(input, 0, 0, MAX);
        el.donorCostBadge.textContent = wonShort(state.gift.donorCost);
        el.giftValueBadge.textContent = wonShort(state.gift.giftValue);
        el.salePriceBadge.textContent = wonShort(state.gift.salePrice);
        el.giftTaxBadge.textContent = wonShort(state.gift.giftTax);
        el.giftFeesBadge.textContent = wonShort(state.gift.fees);
        renderGift();
        saveState();
      });
    });
    [['giftDate', el.inGiftDate], ['saleDate', el.inSaleDate]].forEach(function (pair) {
      var key = pair[0], input = pair[1];
      input.addEventListener('change', function () {
        if (C.parseDate(input.value) !== null) {
          state.gift[key] = input.value;
          renderGift();
          saveState();
        }
      });
    });
    el.shareGift.addEventListener('click', function () { doShare(giftShareText()); });
  }

  function refresh() {
    syncCalcForm();
    syncSaveForm();
    syncGiftForm();
    renderCalc();
    renderSave();
    renderGift();
    saveState();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = C.DATA_DATE;
    el.dataDate.setAttribute('datetime', C.DATA_DATE);

    syncCalcForm();
    syncSaveForm();
    syncGiftForm();
    bindCalcEvents();
    bindSaveEvents();
    bindGiftEvents();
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
