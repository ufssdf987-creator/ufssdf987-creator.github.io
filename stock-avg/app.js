/*!
 * app.js — 물린 계좌 물타기·평단가·탈출 시나리오 계산기 화면 (80호 /stock-avg/)
 * 계산은 calc.js(StockAvg)가 하고, 여기서는 저장·입력·표시·차트를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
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

  var CFG = window.STOCK_AVG_CONFIG || {};
  var SA = window.StockAvg;
  if (!SA) return;

  var KEY = CFG.storageKey || 'stockAvg.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['pos', 'water', 'ladder', 'switch', 'backup'];

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ── 금액·수치 표시 ─────────────────────────────────────── */
  function money(market, minor, signed) {
    var n = Math.round(Number(minor) || 0);
    var neg = n < 0;
    var a = Math.abs(n);
    var sign = neg ? '-' : (signed && n > 0 ? '+' : '');
    if (market === 'us') {
      return sign + '$' + SA.fmtInt(Math.floor(a / 100)) + '.' + pad(a % 100);
    }
    return sign + SA.fmtInt(a) + '원';
  }
  function px(market, minor) {
    var n = Math.round(Number(minor) || 0);
    if (market === 'us') {
      return '$' + (n / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return SA.fmtInt(n) + '원';
  }
  function signedPct(bp) { return SA.fmtSignedBp(bp); }
  function pp(absBp) { return (Math.abs(Math.round(absBp)) / 100).toFixed(2) + '%p'; }
  function compactKrw(v) {
    var n = Math.round(Number(v) || 0);
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 100000000) return sign + (a / 100000000).toFixed(a % 100000000 === 0 ? 0 : 1) + '억';
    if (a >= 10000) return sign + SA.fmtInt(Math.round(a / 10000)) + '만';
    return sign + SA.fmtInt(a);
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() {
    return {
      v: 1,
      pos: { preset: 'kospi', qty: '', avg: '', price: '', fx: '1450' },
      water: { mode: 'cash', addCash: '', addQty: '', target: '' },
      ladder: { prices: ['', '', ''], amounts: ['', '', ''] },
      sw: { reinvest: '' },
      savedAt: 0
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return blankState();
      var res = SA.parseBackup(JSON.stringify({
        app: 'stock-avg', v: 1,
        pos: s.pos, water: s.water, ladder: s.ladder, sw: s.sw
      }));
      if (res.ok && res.data) {
        res.data.savedAt = s.savedAt || 0;
        return res.data;
      }
      return blankState();
    } catch (e) {
      return blankState();
    }
  }
  var state = load();
  var ui = { tab: 'pos' };

  function save() {
    state.savedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(SA.toBackup(state)));
    } catch (e) {
      toast('저장 공간이 부족해 입력값을 저장하지 못했습니다');
    }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }

  function copyText(text, okMsg) {
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast(okMsg || '복사 완료 — 붙여넣기 하세요');
      } catch (e) {
        toast('복사가 안 되면 내용을 길게 눌러 복사하세요');
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '복사 완료 — 붙여넣기 하세요'); }, legacy);
    } else {
      legacy();
    }
  }

  /* ── 탭 ───────────────────────────────────────────────────── */
  function setTab(tab, focus) {
    if (TABS.indexOf(tab) < 0) tab = 'pos';
    ui.tab = tab;
    TABS.forEach(function (key) {
      var btn = $('tab-' + key), panel = $('panel-' + key);
      var on = key === tab;
      if (btn) {
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', String(on));
        btn.tabIndex = on ? 0 : -1;
      }
      if (panel) panel.hidden = !on;
    });
    if (focus) { var b = $('tab-' + tab); if (b) b.focus(); }
    try { history.replaceState(null, '', '#' + tab); } catch (e) { /* file:// 등 */ }
  }
  function initTabs() {
    TABS.forEach(function (key) {
      var btn = $('tab-' + key);
      if (!btn) return;
      btn.addEventListener('click', function () { setTab(key); });
      btn.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(ui.tab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    var hash = (location.hash || '').replace('#', '');
    if (TABS.indexOf(hash) >= 0) setTab(hash);
  }

  /* ── 입력 ↔ 상태 ─────────────────────────────────────────── */
  var INPUT_MAP = {
    posQty: ['pos', 'qty'], posAvg: ['pos', 'avg'], posPrice: ['pos', 'price'], posFx: ['pos', 'fx'],
    waterAddCash: ['water', 'addCash'], waterAddQty: ['water', 'addQty'], waterTarget: ['water', 'target'],
    ladPx1: ['ladder', 'prices', 0], ladPx2: ['ladder', 'prices', 1], ladPx3: ['ladder', 'prices', 2],
    ladAmt1: ['ladder', 'amounts', 0], ladAmt2: ['ladder', 'amounts', 1], ladAmt3: ['ladder', 'amounts', 2],
    swReinvest: ['sw', 'reinvest']
  };
  function stateGet(entry) {
    if (entry.length === 2) return state[entry[0]][entry[1]] || '';
    return state[entry[0]][entry[1]][entry[2]] || '';
  }
  function stateSet(entry, value) {
    if (entry.length === 2) { state[entry[0]][entry[1]] = value; return; }
    state[entry[0]][entry[1]][entry[2]] = value;
  }
  function paintInputs() {
    Object.keys(INPUT_MAP).forEach(function (id) {
      var el = $(id);
      if (el) el.value = stateGet(INPUT_MAP[id]);
    });
  }
  function baseInput() {
    return {
      preset: state.pos.preset,
      qty: state.pos.qty, avg: state.pos.avg, price: state.pos.price, fx: state.pos.fx
    };
  }
  function waterOpts() {
    return { mode: state.water.mode, addCash: state.water.addCash, addQty: state.water.addQty, target: state.water.target };
  }
  function ladderOpts() {
    return { prices: state.ladder.prices.slice(), amounts: state.ladder.amounts.slice() };
  }
  function switchOpts() { return { reinvest: state.sw.reinvest }; }

  var PRESET_NOTE = {
    kospi: '코스피 매도 거래세 = 증권거래세 0.05% + 농어촌특별세 0.15% = 0.20%. 국내 매수·매도 수수료 0.015%를 함께 반영합니다.',
    kosdaq: '코스닥 매도 거래세 0.20%. 국내 매수·매도 수수료 0.015%를 함께 반영합니다.',
    konex: '코넥스 매도 거래세 0.10%. 국내 매수·매도 수수료 0.015%를 함께 반영합니다.',
    us: '미국은 매도 거래세 0%이고 해외주식 수수료 0.25%를 매수·매도 각각 반영합니다. 양도소득세(연 250만 원 공제 후 22%)는 다음 해 5월 신고입니다.'
  };

  function paintPresetChips() {
    $$('#presetChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-preset') === state.pos.preset));
    });
    var preset = SA.presetOf(state.pos.preset);
    var note = $('presetNote');
    if (note) note.textContent = PRESET_NOTE[preset.id] || '';
    var us = preset.market === 'us';
    var fxField = $('posFxField');
    if (fxField) fxField.hidden = !us;
    var unit = us ? '$' : '원';
    ['posAvgUnit', 'posPriceUnit', 'waterCashUnit', 'waterTargetUnit', 'swReinvestUnit'].forEach(function (id) {
      var el = $(id);
      if (el) el.textContent = unit;
    });
    $$('.lad-px-unit, .lad-amt-unit').forEach(function (el) { el.textContent = unit; });
    var ph = {
      posQty: '120', posAvg: us ? '150.25' : '72000', posPrice: us ? '121.40' : '58400',
      waterAddCash: us ? '1000' : '1000000', waterTarget: us ? '140' : '65000',
      ladPx1: us ? '110' : '52560', ladPx2: us ? '100' : '46720', ladPx3: us ? '90' : '40880',
      ladAmt1: us ? '300' : '1000000', ladAmt2: us ? '300' : '1000000', ladAmt3: us ? '300' : '1000000',
      swReinvest: us ? '' : ''
    };
    Object.keys(ph).forEach(function (id) { var el = $(id); if (el) el.placeholder = ph[id]; });
  }
  function paintWaterMode() {
    var mode = state.water.mode === 'qty' ? 'qty' : 'cash';
    $$('[data-water-mode]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-water-mode') === mode));
    });
    var cashF = $('waterCashField'), qtyF = $('waterQtyField');
    if (cashF) cashF.hidden = mode !== 'cash';
    if (qtyF) qtyF.hidden = mode !== 'qty';
  }

  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
  }
  function winLoss(n) { return n > 0 ? 'is-win' : n < 0 ? 'is-loss' : ''; }
  function paintWarn(id, errors) {
    var el = $(id);
    if (!el) return;
    if (errors && errors.length) {
      el.innerHTML = errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('');
      el.hidden = false;
    } else {
      el.innerHTML = '';
      el.hidden = true;
    }
  }
  function paintInsight(id, html) {
    var el = $(id);
    if (!el) return;
    if (html) { el.innerHTML = html; el.hidden = false; } else { el.innerHTML = ''; el.hidden = true; }
  }

  /* ══════════════════ 1. 보유 현황 ══════════════════ */
  function renderPos() {
    var p = SA.position(baseInput());
    var m = p.market;
    paintWarn('posWarnings', p.errors);
    if (!p.ok) {
      setText('posHeadLabel', '본전까지 필요한 상승률');
      setText('posBreakeven', '—');
      setText('posSub', '보유 수량·평균단가·현재가를 입력하면 바로 계산됩니다.');
      [['posPnl', ''], ['posReturn', ''], ['posCost', ''], ['posValue', ''], ['posNetBe', ''], ['posNetUp', '']]
        .forEach(function (x) { setText(x[0], '—', x[1]); });
      paintInsight('posInsight', '');
      return p;
    }
    if (p.underwater) {
      setText('posHeadLabel', '본전까지 필요한 상승률');
      setText('posBreakeven', signedPct(p.breakevenUpBp));
    } else {
      setText('posHeadLabel', p.breakevenUpBp === 0 ? '본전 가격입니다' : '현재 평가 수익률 (이미 본전 위)');
      setText('posBreakeven', signedPct(p.returnBp));
    }
    var sub = '현재가 ' + px(m, p.priceMinor) + ' → 평균단가 ' + px(m, p.avgMinor) +
      '. 수수료·거래세까지 감안한 실질 본전가는 ' + px(m, p.netBreakevenMinor) + ' (' + signedPct(p.netBreakevenUpBp) + ').';
    if (m === 'us') sub += ' 환율 ' + SA.fmtInt(Math.round(p.fxH / 100)) + '원 기준 원화 평가손익 ' + SA.fmtSignedKrw(p.pnlKrw) + '.';
    setText('posSub', sub);
    setText('posPnl', money(m, p.pnlMinor, true), winLoss(p.pnlMinor));
    setText('posReturn', signedPct(p.returnBp), winLoss(p.pnlMinor));
    setText('posCost', money(m, p.costMinor));
    setText('posValue', money(m, p.valueMinor));
    setText('posNetBe', px(m, p.netBreakevenMinor));
    setText('posNetUp', signedPct(p.netBreakevenUpBp), winLoss(-p.netBreakevenUpBp));

    if (p.underwater) {
      paintInsight('posInsight', '평단 ' + esc(px(m, p.avgMinor)) + '까지 <strong>' + esc(signedPct(p.breakevenUpBp)) +
        '</strong>가 필요합니다. 손실률 ' + esc(SA.fmtBp(-p.returnBp)) + '를 회복하려면 그만큼 올라야 하고, 매도 수수료·거래세까지 넣으면 <strong>' +
        esc(signedPct(p.netBreakevenUpBp)) + '</strong>입니다. 2번 탭에서 물타기 후 필요 상승률을 비교해 보세요.');
    } else {
      paintInsight('posInsight', '현재가가 평단 ' + esc(px(m, p.avgMinor)) + ' 위에 있습니다. 지금 팔면 수수료·거래세를 빼고도 ' +
        esc(money(m, p.pnlMinor, true)) + '입니다. 손절을 고민한다면 4번 탭에서 필요 수익률을 확인하세요.');
    }
    return p;
  }

  function baseSummary(p) {
    if (!p.ok) return '보유 현황 탭에 수량·평단·현재가를 먼저 입력하세요.';
    return p.label + ' · ' + SA.fmtQty(p.qty) + '주 · 평단 ' + px(p.market, p.avgMinor) + ' · 현재가 ' + px(p.market, p.priceMinor) +
      (p.market === 'us' ? ' · 환율 ' + SA.fmtInt(Math.round(p.fxH / 100)) + '원' : '');
  }

  /* ══════════════════ 2. 물타기 ══════════════════ */
  var lastWater = null, lastLadder = null, lastSwitch = null;

  function renderWater() {
    var w = SA.water(baseInput(), waterOpts());
    lastWater = w;
    var m = w.market;
    paintWarn('waterWarnings', w.errors);
    if (!w.ok) {
      setText('waterAvgMain', '—');
      setText('waterSub', '추가 투입금(또는 추가 수량)을 입력하면 새 평단가와 본전 상승률이 바로 계산됩니다.');
      [['wQty', '', ''], ['wQtySub', '—', ''], ['wCost', '', ''], ['wCostSub', '—', ''], ['wCut', '', ''],
        ['wCutSub', '—', ''], ['wUp', '', ''], ['wUpSub', '—', ''], ['wNetBe', '', ''], ['wTargetPnl', '', ''],
        ['wTargetSub', '—', '']].forEach(function (x) { setText(x[0], x[1], x[2]); });
      $('waterCompare').innerHTML = '';
      return w;
    }
    var cutTxt = w.avgCutMinor >= 0 ? '−' + px(m, w.avgCutMinor) + ' ↓' : '+' + px(m, -w.avgCutMinor) + ' ↑';
    var sub = '평단 ' + px(m, w.avgMinor) + ' → ' + px(m, w.newAvgMinor) + ' (' + signedPct(-w.avgCutBp) + ') · 새 본전 상승률 ' +
      signedPct(w.newBreakevenUpBp) + ' (기존 ' + signedPct(w.breakevenUpBp) + ')';
    if (m === 'us') sub += ' · 총 투입금 원화 약 ' + SA.fmtKrw(w.newCostKrw);
    setText('waterAvgMain', px(m, w.newAvgMinor));
    setText('waterSub', sub);

    setText('wQty', SA.fmtQty(w.newQty) + '주');
    setText('wQtySub', '+' + SA.fmtQty(w.addQty) + '주 추가');
    setText('wCost', money(m, w.newCostMinor));
    setText('wCostSub', m === 'us'
      ? '원화 약 ' + SA.fmtKrw(w.newCostKrw) + ' · 수수료 ' + money(m, w.buyFeeMinor)
      : '추가 ' + money(m, w.addedTotalMinor) + ' (수수료 ' + money(m, w.buyFeeMinor) + ')');
    setText('wCut', signedPct(-w.avgCutBp));
    setText('wCutSub', cutTxt);
    setText('wUp', signedPct(w.newBreakevenUpBp), winLoss(-w.newBreakevenUpBp));
    setText('wUpSub', w.upSavedBp > 0 ? '기존보다 ' + pp(w.upSavedBp) + ' 낮음' : (w.upSavedBp < 0 ? '기존보다 ' + pp(w.upSavedBp) + ' 높음' : '기존과 같음'));
    setText('wNetBe', px(m, w.newNetBreakevenMinor));
    if (w.targetMinor > 0) {
      setText('wTargetPnl', money(m, w.atTarget.pnlMinor, true), winLoss(w.atTarget.pnlMinor));
      setText('wTargetSub', '목표가 ' + px(m, w.targetMinor) + ' (' + signedPct(w.atTarget.upBp) + ') · 물타기 전 ' + money(m, w.atTargetBefore.pnlMinor, true));
    } else {
      setText('wTargetPnl', money(m, w.atOldAvg.pnlMinor, true), winLoss(w.atOldAvg.pnlMinor));
      setText('wTargetSub', '기존 평단 ' + px(m, w.avgMinor) + ' 도달 시 · 물타기 전 ' + money(m, w.atOldAvgBefore.pnlMinor, true));
    }

    var rows = [
      ['평단가', px(m, w.avgMinor), '<b>' + esc(px(m, w.newAvgMinor)) + '</b>'],
      ['총 투입금', money(m, w.costMinor), '<b>' + esc(money(m, w.newCostMinor)) + '</b>'],
      ['보유 수량', SA.fmtQty(w.qty) + '주', '<b>' + esc(SA.fmtQty(w.newQty)) + '주</b>'],
      ['본전 상승률', signedPct(w.breakevenUpBp), '<b>' + esc(signedPct(w.newBreakevenUpBp)) + '</b>'],
      ['기존 평단 도달 시 순손익', money(m, w.atOldAvgBefore.pnlMinor, true), '<b class="' + winLoss(w.atOldAvg.pnlMinor) + '">' + esc(money(m, w.atOldAvg.pnlMinor, true)) + '</b>']
    ];
    if (w.targetMinor > 0) {
      rows.push(['목표가 도달 시 순손익', money(m, w.atTargetBefore.pnlMinor, true), '<b class="' + winLoss(w.atTarget.pnlMinor) + '">' + esc(money(m, w.atTarget.pnlMinor, true)) + '</b>']);
    }
    $('waterCompare').innerHTML = '<table class="data-table"><caption class="sr-only">물타기 전후 비교</caption><thead><tr><th scope="col">구분</th><th scope="col">지금</th><th scope="col">물타기 후</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + r[2] + '</td></tr>'; }).join('') + '</tbody></table>';
    return w;
  }

  /* ══════════════════ 3. 분할 3단계 ══════════════════ */
  function legendHTML() {
    return '<span><i style="background:var(--muted-2)"></i>지금 그대로</span>' +
      '<span><i style="background:var(--brand)"></i>1단계 후</span>' +
      '<span><i style="background:var(--mint)"></i>2단계 후</span>' +
      '<span><i style="background:var(--coral)"></i>3단계 후</span>';
  }

  function buildPLChart(lad) {
    if (!lad.ok) return '<div class="chart-empty">3개 단계 가격과 투입금을 입력하면 가격별 평가손익 곡선이 그려집니다.</div>';
    var m = lad.market, fx = lad.fxH, b = lad.base, rows = lad.rows;
    var cands = [rows[1].priceMinor, rows[2].priceMinor, rows[3].priceMinor, b.priceMinor, b.avgMinor].filter(function (v) { return v > 0; });
    var lo = Math.max(1, Math.floor(Math.min.apply(null, cands) * 0.86));
    var hi = Math.ceil(Math.max.apply(null, cands) * 1.08);
    function pnlAt(p, r) { return SA.krwOf(m, SA.mulDivRound(p, r.cumQtyE4, 10000) - r.cumCostMinor, fx); }
    var vals = [];
    rows.forEach(function (r) { vals.push(pnlAt(lo, r), pnlAt(hi, r)); });
    var max = Math.max.apply(null, vals.concat([0])), min = Math.min.apply(null, vals.concat([0]));
    if (max === min) { max += 1; min -= 1; }
    var padY = Math.max(1, Math.round((max - min) * 0.10));
    max += padY; min -= padY;
    var W = 340, H = 214, L = 46, R = 12, T = 14, B = 34;
    var plotW = W - L - R, plotH = H - T - B;
    function X(v) { return L + plotW * (v - lo) / (hi - lo); }
    function Y(v) { return T + plotH * (max - v) / (max - min); }
    var COLORS = ['var(--muted-2)', 'var(--brand)', 'var(--mint)', 'var(--coral)'];
    var parts = [];
    parts.push('<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="가격별 평가손익 곡선 — 지금 그대로와 3단계 물타기 후 비교">');
    for (var k = 0; k <= 3; k++) {
      var gv = min + (max - min) * k / 3;
      var gy = Y(gv);
      parts.push('<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="var(--line-soft)" stroke-width="1"/>');
      parts.push('<text x="' + (L - 4) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--muted-2)">' + esc(compactKrw(gv)) + '</text>');
    }
    parts.push('<line x1="' + L + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(0).toFixed(1) + '" stroke="var(--muted-2)" stroke-width="1" stroke-dasharray="3 3"/>');
    // 세로 기준선: 현재가(굵게) · 평단가 · 단계 가격
    var marks = [{ v: b.priceMinor, solid: true }];
    if (b.avgMinor >= lo && b.avgMinor <= hi) marks.push({ v: b.avgMinor, solid: false });
    [1, 2, 3].forEach(function (i) { if (rows[i].priceMinor >= lo && rows[i].priceMinor <= hi) marks.push({ v: rows[i].priceMinor, solid: false }); });
    marks.forEach(function (mk) {
      var x = X(mk.v);
      parts.push('<line x1="' + x.toFixed(1) + '" y1="' + T + '" x2="' + x.toFixed(1) + '" y2="' + (H - B).toFixed(1) + '" stroke="' + (mk.solid ? 'var(--muted-2)' : 'var(--line)') + '" stroke-width="1"' + (mk.solid ? '' : ' stroke-dasharray="2 3"') + '/>');
    });
    // 4개 손익 곡선 (가격에 대해 직선)
    rows.forEach(function (r, i) {
      var xA = X(lo), xB = X(hi);
      var yA = Y(pnlAt(lo, r)), yB = Y(pnlAt(hi, r));
      parts.push('<line x1="' + xA.toFixed(1) + '" y1="' + yA.toFixed(1) + '" x2="' + xB.toFixed(1) + '" y2="' + yB.toFixed(1) + '" stroke="' + COLORS[i] + '" stroke-width="' + (i === 3 ? 2.2 : 1.6) + '" stroke-linecap="round"/>');
      var cx = X(b.priceMinor), cy = Y(pnlAt(b.priceMinor, r));
      parts.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (i === 3 ? 3 : 2.3) + '" fill="' + COLORS[i] + '"/>');
    });
    // x축 라벨 (단계 가격·현재가, 가까우면 생략)
    var labels = [];
    [rows[3].priceMinor, rows[2].priceMinor, rows[1].priceMinor, b.priceMinor].forEach(function (v) {
      if (v < lo || v > hi) return;
      var x = X(v);
      if (labels.some(function (l) { return Math.abs(l.x - x) < 12; })) return;
      labels.push({ x: x, text: px(m, v), alt: labels.length % 2 === 1 });
    });
    labels.forEach(function (l) {
      var anchor = l.x < L + 18 ? 'start' : (l.x > W - R - 18 ? 'end' : 'middle');
      var ly = H - 8 - (l.alt ? 10 : 0);
      parts.push('<text x="' + l.x.toFixed(1) + '" y="' + ly + '" text-anchor="' + anchor + '" font-size="8.4" fill="var(--muted-2)">' + esc(l.text) + '</text>');
    });
    parts.push('</svg>');
    return parts.join('');
  }

  function renderLadder() {
    var lad = SA.ladder(baseInput(), ladderOpts());
    lastLadder = lad;
    var m = lad.market;
    paintWarn('ladWarnings', lad.errors);
    if (!lad.ok) {
      setText('ladAvgMain', '—');
      setText('ladSub', '3개 단계 가격과 투입금을 입력하면 표와 손익 곡선이 그려집니다.');
      $('ladTable').innerHTML = '';
      $('plLegend').innerHTML = '';
      $('plChart').innerHTML = buildPLChart(lad);
      return lad;
    }
    var b = lad.base;
    var rows = lad.rows;
    setText('ladAvgMain', px(m, lad.finalAvgMinor));
    var sub = '3단계 모두 물탄 뒤 평단 · 마지막 단계 ' + px(m, rows[3].priceMinor) + '에서 본전 상승률 ' + signedPct(lad.finalUpBp) +
      ' · 물타기 전(' + signedPct(b.breakevenUpBp) + ')보다 ' + pp(lad.upSavedBp) + ' 낮음';
    if (m === 'us') sub += ' · 총 투입금 원화 약 ' + SA.fmtKrw(lad.finalCumCostKrw);
    setText('ladSub', sub);

    var items = rows.map(function (r) {
      var label = r.step === 0 ? '지금 (물타기 전)' : r.step + '단계';
      var addTxt = r.step === 0 ? '현재 보유 그대로' : '+' + money(m, r.amountMinor) + ' 투입 · +' + SA.fmtQty(r.buyQtyE4 / 10000) + '주 매수';
      var upCls = r.upBp > 0 ? 'is-loss' : (r.upBp < 0 ? 'is-win' : '');
      return '<div class="lad-item' + (r.step === 0 ? ' is-base' : '') + '">' +
        '<div class="lad-item__head"><b>' + esc(label) + '</b><span class="lad-item__px">' + esc(px(m, r.priceMinor)) +
        '<i>' + (r.step === 0 || r.dropBp == null ? '현재가' : signedPct(r.dropBp)) + '</i></span></div>' +
        '<div class="lad-item__grid">' +
        '<div><span>새 평단</span><b>' + esc(px(m, r.avgMinor)) + '</b></div>' +
        '<div><span>누적 수량</span><b>' + esc(SA.fmtQty(r.cumQtyE4 / 10000)) + '주</b></div>' +
        '<div><span>본전 상승률</span><b class="' + upCls + '">' + esc(signedPct(r.upBp)) + '</b></div>' +
        '<div><span>평가손익</span><b class="' + winLoss(r.pnlMinor) + '">' + esc(money(m, r.pnlMinor, true)) + '</b></div>' +
        '</div>' +
        '<p class="lad-item__sub">' + esc(addTxt) + '</p>' +
        '</div>';
    }).join('');
    $('ladTable').innerHTML = '<div class="lad-list" role="group" aria-label="3단계 분할 물타기 시나리오">' + items + '</div>';
    $('plLegend').innerHTML = legendHTML();
    $('plChart').innerHTML = buildPLChart(lad);
    return lad;
  }

  /* ══════════════════ 4. 손절·갈아타기 ══════════════════ */
  function renderSwitch() {
    var p = SA.position(baseInput());
    var sw = SA.switchSim(baseInput(), switchOpts());
    lastSwitch = sw;
    var m = sw.market;
    paintWarn('swWarnings', sw.errors);
    if (!sw.ok) {
      setText('swReqMain', '—');
      setText('swSub', '보유 현황 탭에 수량·평단·현재가를 입력하면 바로 계산됩니다.');
      [['swLoss', '', ''], ['swLossSub', '—', ''], ['swNet', '', ''], ['swReinvestKpi', '', ''], ['swReinvestSub', '—', ''],
        ['swHold', '', ''], ['swReq', '', ''], ['swDiff', '', '']].forEach(function (x) { setText(x[0], x[1], x[2]); });
      paintInsight('swInsight', '');
      $('swTable').innerHTML = '';
      return sw;
    }
    if (sw.isLoss) {
      setText('swReqMain', signedPct(sw.requiredBp));
      setText('swSub', '확정 손실 ' + money(m, sw.lossMinor) + ' ÷ 재투입금 ' + money(m, sw.reinvestMinor) +
        '. 그대로 버티기(평단 회복 ' + signedPct(sw.holdUpBp) + ' · 실질 ' + signedPct(sw.holdNetUpBp) + ')와 비교해 ' +
        (sw.diffBp > 0 ? pp(sw.diffBp) + ' 더 높습니다.' : sw.diffBp < 0 ? pp(sw.diffBp) + ' 더 낮습니다.' : '같습니다.'));
    } else {
      setText('swReqMain', '0.00%');
      setText('swSub', '현재 수익권이라 지금 팔아도 확정 손실이 없습니다. 이익 실현 기준으로 보세요.');
    }
    setText('swLoss', money(m, -sw.lossMinor, true), sw.lossMinor > 0 ? 'is-loss' : '');
    setText('swLossSub', m === 'us' ? '원화 ' + SA.fmtSignedKrw(-sw.lossKrw) + ' · 원금의 ' + SA.fmtBp(sw.lossBp) : '매입원금의 ' + SA.fmtBp(sw.lossBp));
    setText('swNet', money(m, sw.netProceedsMinor));
    setText('swReinvestKpi', money(m, sw.reinvestMinor));
    setText('swReinvestSub', Number(state.sw.reinvest) > 0 ? '직접 입력한 금액' : '매도 실수령금 전액');
    setText('swHold', signedPct(sw.holdUpBp));
    setText('swReq', signedPct(sw.requiredBp), sw.requiredBp > 0 ? 'is-loss' : 'is-win');
    setText('swDiff', signedPct(sw.diffBp), sw.diffBp > 0 ? 'is-loss' : sw.diffBp < 0 ? 'is-win' : '');

    if (sw.isLoss) {
      var ins = '지금 손절 후 재투입해 원금을 되찾으려면 <strong>' + esc(signedPct(sw.requiredBp)) + '</strong>가 필요합니다. ';
      if (sw.diffBp > 0) {
        ins += '버티기(' + esc(signedPct(sw.holdUpBp)) + ')보다 ' + esc(pp(sw.diffBp)) + ' 더 높은 수익률이라, 새 종목이 그만큼 더 벌 확신이 있을 때만 갈아타는 편이 낫습니다. ';
      } else if (sw.diffBp < 0) {
        ins += '버티기보다 ' + esc(pp(sw.diffBp)) + ' 낮습니다 — 재투입금을 늘리면(추가 입금) 필요 수익률을 더 낮출 수 있습니다. ';
      }
      if (m === 'us') ins += '해외주식 손실은 같은 해 다른 해외주식 양도차익과 통산할 수 있습니다(연 250만 원 공제).';
      paintInsight('swInsight', ins);
    } else {
      paintInsight('swInsight', '');
    }

    var w = SA.water(baseInput(), waterOpts());
    var lad = SA.ladder(baseInput(), ladderOpts());
    var rows = [
      ['그대로 버티기 (평단 회복)', signedPct(sw.holdUpBp), '평단 ' + px(m, p.avgMinor), ''],
      ['실질 본전 (수수료·거래세 반영)', signedPct(sw.holdNetUpBp), '실질 본전가 ' + px(m, p.netBreakevenMinor), ''],
      ['지금 손절 → 재투자', sw.isLoss ? signedPct(sw.requiredBp) : '0.00%', '재투입 ' + money(m, sw.reinvestMinor), 'is-loss'],
      ['1회 물타기 후 (2번 탭)', w.ok ? signedPct(w.newBreakevenUpBp) : '—', w.ok ? '새 평단 ' + px(m, w.newAvgMinor) : '입력 필요', ''],
      ['3단계 물타기 후 (3번 탭)', lad.ok ? signedPct(lad.finalUpBp) : '—', lad.ok ? '마지막 단계 ' + px(m, lad.rows[3].priceMinor) + ' 기준' : '입력 필요', '']
    ];
    $('swTable').innerHTML = '<table class="data-table data-table--left"><caption class="sr-only">탈출 선택지별 필요 상승률</caption><thead><tr>' +
      '<th scope="col">선택지</th><th scope="col" class="num-right">필요 상승률</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><b>' + esc(r[0]) + '</b><span class="cell-sub">' + esc(r[2]) + '</span></td><td class="num-right ' + r[3] + '"><b>' + esc(r[1]) + '</b></td></tr>';
      }).join('') + '</tbody></table>';
    return sw;
  }

  /* ══════════════════ 5. 백업·공유 ══════════════════ */
  function buildShareText() {
    var p = SA.position(baseInput());
    if (!p.ok) return '보유 현황 탭에 수량·평단·현재가를 입력하면 요약이 여기에 표시됩니다.';
    var m = p.market;
    var lines = [];
    lines.push('📉 물린 계좌 물타기 요약 (' + CFG.verifiedAt + ' 기준)');
    lines.push('· ' + p.label + ' · ' + SA.fmtQty(p.qty) + '주 · 평단 ' + px(m, p.avgMinor) + ' → 현재가 ' + px(m, p.priceMinor));
    lines.push('· 평가손익 ' + money(m, p.pnlMinor, true) + ' (' + signedPct(p.returnBp) + ') · 본전까지 ' +
      (p.underwater ? signedPct(p.breakevenUpBp) : '수익권') + ' (실질 ' + signedPct(p.netBreakevenUpBp) + ')');
    var w = SA.water(baseInput(), waterOpts());
    if (w.ok) lines.push('· 1회 물타기(' + money(m, w.addedTotalMinor) + ') → 새 평단 ' + px(m, w.newAvgMinor) + ' · 필요 ' + signedPct(w.newBreakevenUpBp));
    var lad = SA.ladder(baseInput(), ladderOpts());
    if (lad.ok) lines.push('· 3단계 분할 → 평단 ' + px(m, lad.finalAvgMinor) + ' (마지막 단계 ' + px(m, lad.rows[3].priceMinor) + '에서 ' + signedPct(lad.finalUpBp) + ')');
    var sw = SA.switchSim(baseInput(), switchOpts());
    if (sw.ok) lines.push('· 지금 손절 후 재투자 → 필요 ' + signedPct(sw.requiredBp) + (sw.isLoss ? ' (손실 ' + money(m, sw.lossMinor) + ')' : ''));
    return lines.join('\n');
  }

  function renderBackup() {
    var p = SA.position(baseInput());
    var m = p.market;
    var w = SA.water(baseInput(), waterOpts());
    if (p.ok) {
      setText('shareAmount', p.underwater ? signedPct(p.breakevenUpBp) : signedPct(p.returnBp));
      setText('shareSub', p.underwater
        ? '평단 ' + px(m, p.avgMinor) + '까지 필요한 상승률 · 실질 본전가 ' + px(m, p.netBreakevenMinor) + ' (' + signedPct(p.netBreakevenUpBp) + ')'
        : '현재 수익권 · 수익률 ' + signedPct(p.returnBp));
      setText('sharePnl', money(m, p.pnlMinor, true), winLoss(p.pnlMinor));
      setText('sharePnlSub', '수익률 ' + signedPct(p.returnBp));
      if (w.ok) {
        setText('shareWaterUp', signedPct(w.newBreakevenUpBp));
        setText('shareWaterSub', '새 평단 ' + px(m, w.newAvgMinor) + ' · 추가 ' + money(m, w.addedTotalMinor));
      } else {
        setText('shareWaterUp', '—');
        setText('shareWaterSub', '2번 탭 입력 기준');
      }
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '보유 현황 탭에 수량·평단·현재가를 입력하면 요약이 여기에 나옵니다.');
      setText('sharePnl', '—', '');
      setText('sharePnlSub', '—');
      setText('shareWaterUp', '—');
      setText('shareWaterSub', '2번 탭 입력 기준');
    }
    setText('shareText', buildShareText());
    setText('backupSaved', state.savedAt ? fmtDateTime(state.savedAt) : '—');
  }

  function downloadFile(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast(name + ' 저장했습니다');
    } catch (e) {
      toast('파일을 만들지 못했습니다');
    }
  }

  function exportJSON() {
    var d = new Date();
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    downloadFile('stock-avg-backup-' + stamp + '.json', JSON.stringify(SA.toBackup(state), null, 2), 'application/json');
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || Date.now();
    paintInputs();
    paintPresetChips();
    paintWaterMode();
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = SA.parseBackup(String(reader.result || ''));
      if (!res.ok) { toast(res.error || '불러오지 못했습니다'); return; }
      applyState(res.data);
      save();
      renderAll();
      toast('불러왔습니다 — 입력값을 채웠어요');
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file, 'utf-8');
  }

  function fillSample() {
    applyState(SA.sampleState());
    save();
    renderAll();
    toast('예시 값을 채웠습니다');
  }

  function clearAll() {
    if (!window.confirm('저장된 입력값을 모두 지울까요? 이 기기에만 저장된 값이 사라집니다.')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    applyState(blankState());
    state.savedAt = 0;
    renderAll();
    toast('전체 초기화했습니다');
  }

  function shareSummary() {
    var text = buildShareText();
    if (navigator.share) {
      navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* 취소 */ });
      return;
    }
    copyText(text);
  }

  /* ── 자동 채우기 ──────────────────────────────────────────── */
  function autoLadderPrices() {
    var p = SA.position(baseInput());
    if (!p.ok) { toast('보유 현황 탭에 현재가를 먼저 입력하세요'); return; }
    var m = p.market;
    var cur = p.priceMinor;
    var vals = [0.9, 0.8, 0.7].map(function (f) {
      var v = m === 'us' ? (cur * f) / 100 : cur * f;   // cur: 센트 → 달러
      return String(Math.max(1, Math.round(v * 100) / 100));
    });
    state.ladder.prices = vals;
    paintInputs();
    save();
    renderAll();
    toast('현재가 기준 -10% / -20% / -30% 가격을 채웠습니다');
  }

  /* ── 이벤트 ───────────────────────────────────────────────── */
  function initInputs() {
    var main = $('main');
    if (!main) return;
    main.addEventListener('input', function (e) {
      var id = e.target && e.target.id;
      if (!id || !INPUT_MAP[id]) return;
      stateSet(INPUT_MAP[id], pkRawNum(e.target.value));
      save();
      renderAll();
    });
    $$('#presetChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.pos.preset = b.getAttribute('data-preset');
        if (state.pos.preset === 'us' && !(Number(state.pos.fx) > 0)) state.pos.fx = '1450';
        paintPresetChips();
        save();
        renderAll();
      });
    });
    $$('[data-water-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.water.mode = b.getAttribute('data-water-mode') === 'qty' ? 'qty' : 'cash';
        paintWaterMode();
        save();
        renderAll();
      });
    });
  }

  function initButtons() {
    var ids = {
      sampleBtnTop: fillSample, sampleBtn: fillSample,
      exportJsonBtn: exportJSON, clearAllBtn: clearAll,
      shareCopyBtn: function () { copyText(buildShareText(), '요약을 복사했습니다'); },
      shareBtn: shareSummary,
      ladAuto: autoLadderPrices,
      posToWater: function () { setTab('water'); window.scrollTo({ top: 0, behavior: 'smooth' }); },
      waterToLadder: function () { setTab('ladder'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    };
    Object.keys(ids).forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', ids[id]);
    });
    var imp = $('importJsonInput');
    if (imp) imp.addEventListener('change', function () {
      handleImportFile(imp.files && imp.files[0]);
      imp.value = '';
    });
  }

  function initTheme() {
    var btn = $('themeBtn'), icon = $('themeIcon');
    function paint() {
      var light = document.documentElement.getAttribute('data-theme') === 'light';
      if (icon) icon.textContent = light ? '☾' : '☀';
    }
    if (btn) {
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('pickle-theme', next); localStorage.setItem('hub-theme', next); } catch (e) { /* ignore */ }
        paint();
      });
    }
    paint();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + VERSION).catch(function () { /* 미지원 환경 무시 */ });
    });
  }

  function renderAll() {
    var p = renderPos();
    var sum = baseSummary(p);
    ['waterBaseSummary', 'ladBaseSummary', 'swBaseSummary'].forEach(function (id) {
      var el = $(id);
      if (el) el.textContent = sum;
    });
    renderWater();
    renderLadder();
    renderSwitch();
    renderBackup();
    paintPresetChips();
    paintWaterMode();
  }

  function init() {
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    initTheme();
    initTabs();
    paintInputs();
    initInputs();
    initButtons();
    renderAll();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
