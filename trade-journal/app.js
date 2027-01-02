/*!
 * app.js — 주식 매매일지·승률 복기·비중 관리 계산기 화면 (77호 /trade-journal/)
 * 계산은 calc.js(TradeJournal)가 하고, 여기서는 저장·입력·표시·차트를 맡습니다.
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

  var CFG = window.TRADE_JOURNAL_CONFIG || {};
  var TJ = window.TradeJournal;
  if (!TJ) return;

  var KEY = CFG.storageKey || 'tradeJournal.v1';
  var VERSION = CFG.version || '1.0.0';
  var SITE_URL = CFG.siteUrl || 'https://ufssdf987-creator.github.io/trade-journal/';
  var PIEUP_URL = 'https://ufssdf987-creator.github.io/skin-pieup/';
  var TABS = ['record', 'risk', 'stats', 'backup'];

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var DEFAULT_SETTINGS = {
    seed: 10000000, riskPct: 1, capPct: 30,
    krFee: 0.015, krTax: 0.20, usFee: 0.25, usTax: 0, fx: 1450,
    riskMarket: 'kr'
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function numStr(v) { return (v === '' || v == null) ? '' : String(v); }
  function fmtKrwH(h) {
    // 1/100원 정수 → 원 표시 (소수 있으면 두 자리까지)
    var n = Math.round(Number(h) || 0);
    var neg = n < 0;
    n = Math.abs(n);
    var whole = Math.floor(n / 100);
    var frac = n % 100;
    var s = TJ.fmtInt(whole) + (frac ? '.' + (frac < 10 ? '0' + frac : String(frac)).replace(/0+$/, '') : '');
    return (neg ? '-' : '') + s + '원';
  }
  function fmtMoneyMinor(market, minor) {
    var n = Math.round(Number(minor) || 0);
    var neg = n < 0;
    var a = Math.abs(n);
    if (market === 'us') {
      return (neg ? '-' : '') + '$' + TJ.fmtInt(Math.floor(a / 100)) + '.' + pad(a % 100);
    }
    return (neg ? '-' : '') + TJ.fmtInt(a) + '원';
  }
  function compactKrw(v) {
    var n = Math.round(Number(v) || 0);
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 100000000) return sign + (a / 100000000).toFixed(a % 100000000 === 0 ? 0 : 1) + '억';
    if (a >= 10000) return sign + Math.round(a / 10000) + '만';
    return sign + TJ.fmtInt(a);
  }
  function usdNum(v) {
    var n = Number(v) || 0;
    try { return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    catch (e) { return n.toFixed(2); }
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() {
    return { v: 1, trades: [], settings: clone(DEFAULT_SETTINGS), savedAt: 0 };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var s = JSON.parse(raw);
      var base = blankState();
      if (s && Array.isArray(s.trades)) base.trades = s.trades.map(TJ.sanitizeTrade);
      if (s && s.settings && typeof s.settings === 'object') {
        Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
          if (k === 'riskMarket') {
            if (s.settings[k] === 'kr' || s.settings[k] === 'us') base.settings[k] = s.settings[k];
            return;
          }
          if (s.settings[k] != null && isFinite(Number(s.settings[k]))) base.settings[k] = s.settings[k];
        });
      }
      if (s && s.savedAt) base.savedAt = s.savedAt;
      return base;
    } catch (e) {
      return blankState();
    }
  }
  var state = load();
  var ui = {
    tab: 'record', filter: 'all', sort: 'recent', editingId: null,
    formMarket: 'kr', formStrategy: '스윙', formEmotion: '차분', formManual: false,
    riskMarket: state.settings.riskMarket === 'us' ? 'us' : 'kr'
  };

  function save() {
    state.savedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      toast('저장 공간이 부족해 기록을 저장하지 못했습니다');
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
  var TAB_LABEL = { record: '매매 기록', risk: '리스크 계산', stats: '통계·복기', backup: '백업·공유' };
  function setTab(tab, focus) {
    if (TABS.indexOf(tab) < 0) tab = 'record';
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
    if (tab === 'stats') renderStats();
    if (tab === 'backup') renderBackup();
    if (tab === 'record') renderRecord();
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

  /* ══════════════════ 1. 매매 기록 ══════════════════ */
  function renderRecord() {
    var sum = TJ.summarize(state.trades);
    var qsCount = $('qsCount'), qsPnl = $('qsPnl'), qsWin = $('qsWin');
    qsCount.textContent = sum.count + '건';
    qsPnl.textContent = sum.empty ? '0원' : TJ.fmtSignedKrw(sum.totalPnlKrw);
    qsPnl.className = sum.empty ? '' : (sum.totalPnlKrw > 0 ? 'is-win' : sum.totalPnlKrw < 0 ? 'is-loss' : '');
    qsWin.textContent = sum.winRateBp == null ? '—' : TJ.fmtBp(sum.winRateBp);

    var list = $('tradeList');
    if (!list) return;
    var rows = state.trades.map(function (t) { return { t: t, ev: TJ.evaluate(t) }; })
      .filter(function (x) { return x.ev.ok; });
    if (ui.filter !== 'all') rows = rows.filter(function (x) { return x.t.market === ui.filter; });

    if (ui.sort === 'pnlDesc') rows.sort(function (a, b) { return b.ev.pnlKrw - a.ev.pnlKrw; });
    else if (ui.sort === 'pnlAsc') rows.sort(function (a, b) { return a.ev.pnlKrw - b.ev.pnlKrw; });
    else rows.sort(function (a, b) {
      if (a.t.sellDate !== b.t.sellDate) return a.t.sellDate < b.t.sellDate ? 1 : -1;
      if (a.t.buyDate !== b.t.buyDate) return a.t.buyDate < b.t.buyDate ? 1 : -1;
      return 0;
    });

    if (!rows.length) {
      if (!state.trades.length) {
        list.innerHTML =
          '<div class="empty">' +
          '<b>아직 기록한 매매가 없습니다</b>' +
          '<p>첫 매매를 기록하거나, 예시 7건으로 통계·복기 대시보드가 어떻게 쌓이는지 먼저 볼 수 있습니다.</p>' +
          '<div class="empty-actions">' +
          '<button type="button" class="btn btn-primary" data-action="add">+ 매매 기록 추가</button>' +
          '<button type="button" class="btn btn-secondary" data-action="sample">예시 7건 채워 보기</button>' +
          '</div></div>';
      } else {
        list.innerHTML = '<div class="empty"><b>이 시장의 기록이 없습니다</b><p>필터를 ‘전체’로 바꾸면 다른 기록을 볼 수 있습니다.</p></div>';
      }
      return;
    }

    list.innerHTML = rows.map(function (row) {
      var t = row.t, ev = row.ev;
      var cls = ev.win === 'win' ? 'is-win' : ev.win === 'loss' ? 'is-loss' : 'pnl-even';
      var pnlStr = TJ.fmtSignedKrw(ev.pnlKrw);
      var retStr = (ev.returnBp > 0 ? '+' : '') + TJ.fmtBp(ev.returnBp);
      var native = '';
      if (ev.market === 'us') native = ' · ' + (ev.pnlMinor > 0 ? '+' : '') + fmtMoneyMinor('us', ev.pnlMinor);
      var priceLine = t.market === 'us'
        ? usdNum(t.entry) + ' → ' + usdNum(t.exit)
        : TJ.fmtInt(Math.round(t.entry)) + ' → ' + TJ.fmtInt(Math.round(t.exit));
      var qtyStr = TJ.fmtQty(ev.qty) + '주 · ' + ev.holdingDays + '일 · ' + (t.market === 'us' ? 'USD' : 'KRW');
      var rStr = ev.rHundredths != null ? TJ.fmtR(ev.rHundredths) : 'R —';
      var memo = '';
      if (t.why) memo = '<p class="trade-memo"><b>진입 근거</b> ' + esc(t.why) + '</p>';
      else if (t.good || t.bad) memo = '<p class="trade-memo"><b>복기</b> ' + esc(t.good || t.bad) + '</p>';
      return '' +
        '<article class="trade-card" data-id="' + esc(t.id) + '">' +
          '<div class="trade-card__top">' +
            '<span class="badge ' + (t.market === 'us' ? 'badge--us' : 'badge--kr') + '">' + (t.market === 'us' ? '해외 USD' : '국내 KRW') + '</span>' +
            '<span class="badge badge--strat">' + esc(t.strategy) + '</span>' +
            '<span class="badge badge--emo">감정 ' + esc(t.emotion) + '</span>' +
          '</div>' +
          '<div class="trade-card__head">' +
            '<h3 class="trade-name">' + esc(t.name) + '</h3>' +
            '<span class="trade-date">' + esc(t.buyDate.slice(5)) + ' → ' + esc(t.sellDate.slice(5)) + '</span>' +
          '</div>' +
          '<div class="trade-nums">' +
            '<div><span>실현손익</span><b class="' + cls + '">' + pnlStr + '</b><small>' + retStr + ' · ' + rStr + native + '</small></div>' +
            '<div><span>매수 → 매도</span><b class="trade-px">' + priceLine + '</b><small>' + qtyStr + '</small></div>' +
          '</div>' +
          memo +
          '<div class="trade-actions">' +
            '<button type="button" class="btn-ghost btn-sm" data-action="edit" data-id="' + esc(t.id) + '">수정</button>' +
            '<button type="button" class="btn-ghost btn-sm btn-danger" data-action="delete" data-id="' + esc(t.id) + '">삭제</button>' +
          '</div>' +
        '</article>';
    }).join('');
  }

  function tradeById(id) {
    for (var i = 0; i < state.trades.length; i++) if (state.trades[i].id === id) return state.trades[i];
    return null;
  }

  /* ── 입력 시트 ────────────────────────────────────────────── */
  function defaultsForMarket(m) {
    var s = state.settings;
    return m === 'us'
      ? { feePct: s.usFee, taxPct: s.usTax, fx: s.fx }
      : { feePct: s.krFee, taxPct: s.krTax, fx: s.fx };
  }
  function blankTrade() {
    var m = ui.formMarket === 'us' ? 'us' : 'kr';
    var d = defaultsForMarket(m);
    var today = todayISO();
    return {
      id: '', market: m, name: '', strategy: '스윙', emotion: '차분',
      buyDate: today, sellDate: today, entry: '', exit: '', qty: '', stop: '',
      feePct: d.feePct, taxPct: d.taxPct, fx: d.fx, manual: false,
      feeManual: '', taxManual: '', why: '', good: '', bad: ''
    };
  }

  function paintSheetChips() {
    $$('#tfStrategyChips .chip').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-tf-strategy') === ui.formStrategy));
    });
    $$('#tfEmotionChips .chip').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-tf-emotion') === ui.formEmotion));
    });
    $$('[data-tf-market]').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-tf-market') === ui.formMarket));
    });
    var auto = $('tfCostAuto'), man = $('tfCostManual');
    if (auto) auto.setAttribute('aria-pressed', String(!ui.formManual));
    if (man) man.setAttribute('aria-pressed', String(ui.formManual));
    if (auto) auto.classList.toggle('is-on', !ui.formManual);
    if (man) man.classList.toggle('is-on', ui.formManual);
    var autoBlock = $('tfAutoBlock'), manBlock = $('tfManualBlock');
    if (autoBlock) autoBlock.hidden = !!ui.formManual;
    if (manBlock) manBlock.hidden = !ui.formManual;
  }

  function paintSheetMarket() {
    var us = ui.formMarket === 'us';
    var fxField = $('tfFxField');
    if (fxField) fxField.hidden = !us;
    ['tfEntryUnit', 'tfExitUnit', 'tfStopUnit'].forEach(function (id) {
      var el = $(id); if (el) el.textContent = us ? 'USD' : '원';
    });
    var fu = $('tfFeeManualUnit'), tu = $('tfTaxManualUnit');
    if (fu) fu.textContent = us ? 'USD' : '원';
    if (tu) tu.textContent = us ? 'USD' : '원';
    var presets = $('tfTaxPresets');
    if (presets) presets.hidden = us;
    var note = $('tfTaxNote');
    if (note) {
      note.textContent = us
        ? '미국 주식은 매도 거래세가 없어 0%가 초깃값입니다(증권사 해외주식 수수료 0.25% 초깃값). 해외주식 양도소득세(연 250만 원 공제 후 22%)는 다음 해 5월에 직접 신고합니다.'
        : '2027년 국내 매도 거래세: 코스피 0.05% + 농어촌특별세 0.15% = 0.20%, 코스닥 0.20%, 코넥스 0.10%. 미국은 매도 거래세 0%입니다.';
    }
    var fp = $('tfFeePct'), tp = $('tfTaxPct');
    if (fp) fp.placeholder = us ? '0.25' : '0.015';
    if (tp) tp.placeholder = us ? '0' : '0.2';
  }

  function readForm() {
    return {
      id: ui.editingId || undefined,
      market: ui.formMarket,
      name: $('tfName').value,
      strategy: ui.formStrategy,
      emotion: ui.formEmotion,
      buyDate: $('tfBuyDate').value,
      sellDate: $('tfSellDate').value,
      entry: $('tfEntry').value,
      exit: $('tfExit').value,
      qty: $('tfQty').value,
      stop: $('tfStop').value,
      feePct: $('tfFeePct').value,
      taxPct: $('tfTaxPct').value,
      fx: ui.formMarket === 'us' ? ($('tfFx').value || state.settings.fx) : 0,
      manual: ui.formManual,
      feeManual: $('tfFeeManual').value,
      taxManual: $('tfTaxManual').value,
      why: $('tfWhy').value,
      good: $('tfGood').value,
      bad: $('tfBad').value
    };
  }

  function updateSheetPreview() {
    var pnlEl = $('tfPreviewPnl'), subEl = $('tfPreviewSub');
    if (!pnlEl || !subEl) return;
    var ev = TJ.evaluate(readForm());
    if (ev.ok) {
      showFormErrors(null);
      var native = ev.market === 'us' ? ' (' + (ev.pnlMinor > 0 ? '+' : '') + fmtMoneyMinor('us', ev.pnlMinor) + ')' : '';
      pnlEl.textContent = TJ.fmtSignedKrw(ev.pnlKrw) + native;
      pnlEl.className = 'preview-pnl ' + (ev.win === 'win' ? 'is-win' : ev.win === 'loss' ? 'is-loss' : '');
      subEl.textContent = '수익률 ' + (ev.returnBp > 0 ? '+' : '') + TJ.fmtBp(ev.returnBp) +
        ' · 보유 ' + ev.holdingDays + '일 · R배수 ' + TJ.fmtR(ev.rHundredths) +
        ' · 수수료 ' + fmtMoneyMinor(ev.market, ev.feeTotalMinor) + ' · 세금 ' + fmtMoneyMinor(ev.market, ev.taxMinor);
    } else {
      pnlEl.textContent = '—';
      pnlEl.className = 'preview-pnl';
      subEl.textContent = ev.errors[0] || '가격과 수량을 넣으면 수익률·보유일·R배수가 바로 계산됩니다.';
    }
  }

  function applyTradeToForm(t) {
    ui.formMarket = t.market === 'us' ? 'us' : 'kr';
    ui.formStrategy = TJ.STRATEGIES.indexOf(t.strategy) >= 0 ? t.strategy : '기타';
    ui.formEmotion = TJ.EMOTIONS.indexOf(t.emotion) >= 0 ? t.emotion : '차분';
    ui.formManual = !!t.manual;
    $('tfName').value = t.name || '';
    $('tfBuyDate').value = t.buyDate || '';
    $('tfSellDate').value = t.sellDate || '';
    $('tfEntry').value = numStr(t.entry === 0 ? '' : t.entry);
    $('tfExit').value = numStr(t.exit === 0 ? '' : t.exit);
    $('tfQty').value = numStr(t.qty === 0 ? '' : t.qty);
    $('tfStop').value = numStr(t.stop === 0 ? '' : t.stop);
    $('tfFeePct').value = numStr(t.feePct);
    $('tfTaxPct').value = numStr(t.taxPct);
    $('tfFx').value = numStr(t.fx || state.settings.fx);
    $('tfFeeManual').value = numStr(t.feeManual === 0 ? '' : t.feeManual);
    $('tfTaxManual').value = numStr(t.taxManual === 0 ? '' : t.taxManual);
    $('tfWhy').value = t.why || '';
    $('tfGood').value = t.good || '';
    $('tfBad').value = t.bad || '';
    paintSheetChips();
    paintSheetMarket();
    updateSheetPreview();
  }

  function openSheet(opts) {
    opts = opts || {};
    var t = opts.trade || blankTrade();
    ui.editingId = opts.id || t.id || null;
    $('sheetTitle').textContent = ui.editingId ? '매매 기록 수정' : '매매 기록 추가';
    $('sheetSubmit').textContent = ui.editingId ? '수정 저장' : '저장하기';
    applyTradeToForm(t);
    var errBox = $('tfErrors');
    if (errBox) { errBox.hidden = true; errBox.innerHTML = ''; }
    $('tradeSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    try { $('tfName').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSheet() {
    $('tradeSheet').hidden = true;
    document.body.style.overflow = '';
    ui.editingId = null;
  }

  function showFormErrors(errors) {
    var box = $('tfErrors');
    if (!box) return;
    if (!errors || !errors.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.innerHTML = '<b>확인해 주세요</b><ul>' + errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>';
    box.hidden = false;
  }

  function submitForm(e) {
    if (e) e.preventDefault();
    var raw = readForm();
    var ev = TJ.evaluate(raw);
    if (!ev.ok) {
      showFormErrors(ev.errors);
      return;
    }
    showFormErrors(null);
    var t = TJ.sanitizeTrade(raw);
    t.id = ui.editingId || t.id || uid();
    var idx = -1;
    for (var i = 0; i < state.trades.length; i++) if (state.trades[i].id === t.id) { idx = i; break; }
    if (idx >= 0) state.trades[idx] = t; else state.trades.unshift(t);
    // 마지막으로 쓴 수수료율·세율·환율을 그 시장의 초깃값으로 기억
    if (t.market === 'us') {
      state.settings.usFee = t.feePct; state.settings.usTax = t.taxPct; state.settings.fx = t.fx;
    } else {
      state.settings.krFee = t.feePct; state.settings.krTax = t.taxPct;
    }
    save();
    renderAll();
    closeSheet();
    toast(idx >= 0 ? '매매 기록을 수정했습니다' : '매매 기록을 저장했습니다');
  }

  function deleteTrade(id) {
    var t = tradeById(id);
    if (!t) return;
    if (!confirm('‘' + t.name + '’ 매매 기록(' + t.sellDate + ')을 삭제할까요? 되돌릴 수 없습니다.')) return;
    state.trades = state.trades.filter(function (x) { return x.id !== id; });
    save();
    renderAll();
    toast('매매 기록을 삭제했습니다');
  }

  /* ── 예시 데이터 ──────────────────────────────────────────── */
  function addSamples() {
    var samples = TJ.sampleTrades();
    if (state.trades.length) {
      if (!confirm('기존 기록 ' + state.trades.length + '건에 예시 7건을 추가합니다. 계속할까요?')) return;
    }
    var map = {};
    state.trades.forEach(function (t) { map[t.id] = t; });
    var added = 0;
    samples.forEach(function (s) { if (!map[s.id]) added++; map[s.id] = TJ.sanitizeTrade(s); });
    state.trades = Object.keys(map).map(function (k) { return map[k]; });
    save();
    renderAll();
    toast('예시 7건을 채웠습니다 — 통계·복기 탭에서 대시보드를 확인해 보세요');
  }

  /* ══════════════════ 2. 비중·손절·리스크 계산기 ══════════════════ */
  function paintRiskMarket() {
    var us = ui.riskMarket === 'us';
    $$('[data-risk-market]').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-risk-market') === ui.riskMarket));
    });
    var fx = $('riskFxField');
    if (fx) fx.hidden = !us;
    var unit = us ? 'USD' : '원';
    ['riskEntryUnit', 'riskStopUnit', 'riskTargetUnit'].forEach(function (id) {
      var el = $(id); if (el) el.textContent = unit;
    });
    var e = $('riskEntry'), s = $('riskStop'), t = $('riskTarget');
    if (e) e.placeholder = us ? '100' : '10000';
    if (s) s.placeholder = us ? '95' : '9500';
    if (t) t.placeholder = us ? '110' : '11000';
  }

  function readRisk() {
    return {
      market: ui.riskMarket,
      seed: $('riskSeed').value,
      riskPct: $('riskPct').value,
      capPct: $('riskCap').value,
      entry: $('riskEntry').value,
      stop: $('riskStop').value,
      target: $('riskTarget').value,
      fx: ui.riskMarket === 'us' ? $('riskFx').value : 0
    };
  }

  function renderRisk() {
    var res = TJ.sizePosition(readRisk());
    var qtyMain = $('riskQtyMain'), sub = $('riskSub');
    var wl = $('riskWarnings');
    if (!qtyMain) return;
    if (res.ok) {
      qtyMain.textContent = TJ.fmtQty(res.qty) + '주';
      sub.textContent = (res.capped ? '비중 상한 ' + $('riskCap').value + '% 적용 — ' : '') +
        '허용 손실 ' + TJ.fmtKrw(res.riskKrw) + ' ÷ 주당 손절폭 ' + fmtKrwH(res.riskPerShareKrwH) +
        (res.market === 'us' ? ' · 진입가 ' + TJ.fmtKrw(res.entryKrw) : '');
      $('riskAmount').textContent = TJ.fmtKrw(res.amountKrw);
      $('riskWeight').textContent = TJ.fmtBp(res.weightBp);
      $('riskRR').textContent = res.rrHundredths != null ? (res.rrHundredths / 100).toFixed(2) + ' : 1' : '—';
      $('riskMaxLoss').textContent = TJ.fmtKrw(res.maxLossKrw);
      $('riskTargetProfit').textContent = res.targetProfitKrw > 0 ? TJ.fmtKrw(res.targetProfitKrw) : '—';
      $('riskBE').textContent = res.breakEvenWinBp != null ? TJ.fmtBp(res.breakEvenWinBp) : '—';
      var warns = [];
      if (res.capped) {
        warns.push('종목 비중 상한 적용: 리스크 기준 ' + TJ.fmtQty(res.qtyRiskE4 / 10000) + '주 → 상한 초과로 ' + TJ.fmtQty(res.qty) + '주로 줄였습니다.');
      }
      if (res.qtyE4 === 0) warns.push('계산된 권장 수량이 0주입니다. 허용 손실금이 주당 손절폭보다 작거나 진입가가 시드보다 큽니다.');
      if (res.market === 'us' && res.entryKrwH > 0) {
        warns.push('해외 종목은 환율 ' + TJ.fmtInt(Number(pkRawNum($('riskFx').value)) || 0) + '원/달러로 환산했습니다(진입가 ' + TJ.fmtKrw(res.entryKrw) + ').');
      }
      if (wl) {
        wl.innerHTML = warns.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
        wl.hidden = !warns.length;
      }
    } else {
      qtyMain.textContent = '—';
      sub.textContent = res.errors[0] || '값을 입력하세요.';
      ['riskAmount', 'riskWeight', 'riskRR', 'riskMaxLoss', 'riskTargetProfit', 'riskBE'].forEach(function (id) {
        var el = $(id); if (el) el.textContent = '—';
      });
      if (wl) {
        wl.innerHTML = res.errors.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
        wl.hidden = !res.errors.length;
      }
    }
  }

  function initRiskInputs() {
    var s = state.settings;
    $('riskSeed').value = numStr(s.seed);
    $('riskPct').value = numStr(s.riskPct);
    $('riskCap').value = numStr(s.capPct);
    $('riskFx').value = numStr(s.fx);
    paintRiskMarket();

    $$('[data-risk-market]').forEach(function (c) {
      c.addEventListener('click', function () {
        ui.riskMarket = c.getAttribute('data-risk-market') === 'us' ? 'us' : 'kr';
        state.settings.riskMarket = ui.riskMarket;
        paintRiskMarket();
        renderRisk();
        save();
      });
    });
    ['riskSeed', 'riskPct', 'riskCap', 'riskEntry', 'riskStop', 'riskTarget', 'riskFx'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', function () {
        if (id === 'riskSeed') state.settings.seed = TJ.toNum(el.value);
        if (id === 'riskPct') state.settings.riskPct = TJ.toNum(el.value);
        if (id === 'riskCap') state.settings.capPct = TJ.toNum(el.value);
        if (id === 'riskFx') state.settings.fx = TJ.toNum(el.value);
        if (id !== 'riskEntry' && id !== 'riskStop' && id !== 'riskTarget') save();
        renderRisk();
      });
    });
  }

  function draftFromRisk() {
    var res = TJ.sizePosition(readRisk());
    if (!res.ok) {
      toast(res.errors[0] || '값을 먼저 입력하세요');
      renderRisk();
      return;
    }
    var inp = readRisk();
    var m = res.market;
    var d = defaultsForMarket(m);
    var today = todayISO();
    var rr = res.rrHundredths != null ? (res.rrHundredths / 100).toFixed(2) + ':1' : '—';
    var targetPx = TJ.fmtPx(m, TJ.toNum(inp.target));
    var draft = {
      market: m, name: '', strategy: '스윙', emotion: '차분',
      buyDate: today, sellDate: today,
      entry: TJ.toNum(inp.entry), exit: '', qty: res.qty, stop: TJ.toNum(inp.stop),
      feePct: d.feePct, taxPct: d.taxPct, fx: m === 'us' ? TJ.toNum(inp.fx) : 0,
      manual: false, feeManual: '', taxManual: '',
      why: '리스크 계산기: 목표가 ' + targetPx + ' (손익비 ' + rr + ', 최대 손실 ' + TJ.fmtKrw(res.maxLossKrw) + ')',
      good: '', bad: ''
    };
    setTab('record');
    openSheet({ trade: draft });
    toast('초안을 열었습니다 — 매도가·매도일을 채워 저장하세요');
  }

  /* ══════════════════ 3. 통계·복기 대시보드 ══════════════════ */
  function buildCumChart(cum) {
    if (!cum.length) return '<div class="chart-empty">매매를 기록하면 누적 손익 곡선이 그려집니다.</div>';
    var W = 340, H = 190, L = 46, R = 10, T = 14, B = 28;
    var vals = cum.map(function (c) { return c.cumKrw; }).concat([0]);
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
    if (max === min) { max += 1; min -= 1; }
    var padY = Math.max(1, Math.round((max - min) * 0.08));
    max += padY; min -= padY;
    var plotW = W - L - R, plotH = H - T - B;
    function x(i) { return cum.length === 1 ? L + plotW / 2 : L + plotW * i / (cum.length - 1); }
    function y(v) { return T + plotH * (max - v) / (max - min); }
    var parts = [];
    parts.push('<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="누적 손익 곡선">');
    // 가로 그리드 5줄
    for (var k = 0; k <= 4; k++) {
      var gv = min + (max - min) * k / 4;
      var gy = y(gv);
      parts.push('<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="var(--line-soft)" stroke-width="1"/>');
      parts.push('<text x="' + (L - 4) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--muted-2)">' + esc(compactKrw(gv)) + '</text>');
    }
    // 0선
    parts.push('<line x1="' + L + '" y1="' + y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' + y(0).toFixed(1) + '" stroke="var(--muted-2)" stroke-width="1" stroke-dasharray="3 3"/>');
    // 선·면
    var pts = cum.map(function (c, i) { return x(i).toFixed(1) + ',' + y(c.cumKrw).toFixed(1); });
    var linePath = 'M' + pts.join(' L');
    var areaPath = linePath + ' L' + x(cum.length - 1).toFixed(1) + ',' + y(0).toFixed(1) + ' L' + x(0).toFixed(1) + ',' + y(0).toFixed(1) + ' Z';
    parts.push('<path d="' + areaPath + '" fill="var(--brand)" fill-opacity="0.10"/>');
    parts.push('<path d="' + linePath + '" fill="none" stroke="var(--brand)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
    cum.forEach(function (c, i) {
      if (cum.length <= 80) parts.push('<circle cx="' + x(i).toFixed(1) + '" cy="' + y(c.cumKrw).toFixed(1) + '" r="' + (i === cum.length - 1 ? 3.4 : 2.2) + '" fill="' + (i === cum.length - 1 ? 'var(--coral)' : 'var(--brand)') + '"/>');
    });
    var last = cum[cum.length - 1];
    parts.push('<text x="' + (W - R) + '" y="' + (y(last.cumKrw) - 6).toFixed(1) + '" text-anchor="end" font-size="9.5" font-weight="700" fill="' + (last.cumKrw >= 0 ? 'var(--mint)' : 'var(--coral)') + '">' + esc(TJ.fmtSignedKrw(last.cumKrw)) + '</text>');
    // x축 라벨 (처음·가운데·끝)
    var li = [0];
    if (cum.length >= 3) li.push(Math.floor((cum.length - 1) / 2));
    if (cum.length >= 2) li.push(cum.length - 1);
    li.forEach(function (i, idx) {
      var anchor = idx === 0 ? 'start' : idx === li.length - 1 ? 'end' : 'middle';
      parts.push('<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '" font-size="9" fill="var(--muted-2)">' + esc(cum[i].date.slice(5)) + '</text>');
    });
    parts.push('</svg>');
    return parts.join('');
  }

  function buildMonthChart(months) {
    if (!months.length) return '<div class="chart-empty">매매를 기록하면 월별 손익 막대가 그려집니다.</div>';
    var ms = months.slice(-12);
    var W = 340, H = 190, L = 46, R = 10, T = 16, B = 28;
    var maxV = 0, minV = 0;
    ms.forEach(function (m) { if (m.pnlKrw > maxV) maxV = m.pnlKrw; if (m.pnlKrw < minV) minV = m.pnlKrw; });
    if (maxV === 0 && minV === 0) { maxV = 1; minV = -1; }
    var padY = Math.max(1, Math.round((maxV - minV) * 0.12));
    maxV += padY; minV -= padY;
    var plotW = W - L - R, plotH = H - T - B;
    function y(v) { return T + plotH * (maxV - v) / (maxV - minV); }
    var zeroY = y(0);
    var slot = plotW / ms.length;
    var bw = Math.max(6, Math.min(26, slot * 0.62));
    var parts = [];
    parts.push('<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="월별 손익 막대">');
    for (var k = 0; k <= 4; k++) {
      var gv = minV + (maxV - minV) * k / 4;
      var gy = y(gv);
      parts.push('<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="var(--line-soft)" stroke-width="1"/>');
      parts.push('<text x="' + (L - 4) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--muted-2)">' + esc(compactKrw(gv)) + '</text>');
    }
    parts.push('<line x1="' + L + '" y1="' + zeroY.toFixed(1) + '" x2="' + (W - R) + '" y2="' + zeroY.toFixed(1) + '" stroke="var(--muted-2)" stroke-width="1"/>');
    ms.forEach(function (m, i) {
      var cx = L + slot * i + slot / 2;
      var x0 = cx - bw / 2;
      var yv = y(m.pnlKrw);
      var top = Math.min(yv, zeroY), h = Math.max(1.5, Math.abs(zeroY - yv));
      var color = m.pnlKrw >= 0 ? 'var(--mint)' : 'var(--coral)';
      parts.push('<g><title>' + esc(m.ym + ' ' + TJ.fmtSignedKrw(m.pnlKrw) + ' · ' + m.count + '건') + '</title>' +
        '<rect x="' + x0.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + color + '" fill-opacity="0.88"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9" fill="var(--muted-2)">' + esc(Number(m.ym.slice(5, 7)) + '월') + '</text></g>');
    });
    parts.push('</svg>');
    return parts.join('');
  }

  function renderStats() {
    var sum = TJ.summarize(state.trades);
    var note = $('statsNote');
    if (note) {
      note.textContent = sum.empty
        ? '매매를 기록하면 누적 손익·승률·손익비가 여기에 쌓입니다.'
        : '유효한 매매 기록 ' + sum.count + '건을 매도일 순으로 집계했습니다. 승률은 본전 거래를 제외합니다.';
    }
    var tp = $('kTotalPnl');
    tp.textContent = sum.empty ? '—' : TJ.fmtSignedKrw(sum.totalPnlKrw);
    tp.className = sum.empty ? '' : (sum.totalPnlKrw > 0 ? 'is-win' : sum.totalPnlKrw < 0 ? 'is-loss' : '');
    $('kTotalSub').textContent = sum.empty ? '거래 0건' : '거래 ' + sum.count + '건 · 승 ' + sum.wins + ' · 패 ' + sum.losses + (sum.even ? ' · 본전 ' + sum.even : '');
    $('kWinRate').textContent = sum.winRateBp == null ? '—' : TJ.fmtBp(sum.winRateBp);
    $('kWinSub').textContent = sum.empty ? '승리 ÷ (승리 + 손실)' : '승 ' + sum.wins + ' ÷ (승 ' + sum.wins + ' + 패 ' + sum.losses + ')';
    var pf = $('kPf');
    if (sum.empty) {
      pf.textContent = '—';
      $('kPfSub').textContent = '승리 합계 ÷ |손실 합계|';
    } else if (sum.profitFactorHundredths == null) {
      pf.textContent = '∞';
      pf.className = 'is-win';
      $('kPfSub').textContent = '손실 거래 없음 · 총이익 ' + TJ.fmtKrw(sum.grossWinKrw);
    } else {
      pf.textContent = (sum.profitFactorHundredths / 100).toFixed(2);
      pf.className = sum.profitFactorHundredths >= 100 ? 'is-win' : 'is-loss';
      $('kPfSub').textContent = '이익 ' + TJ.fmtKrw(sum.grossWinKrw) + ' ÷ 손실 ' + TJ.fmtKrw(Math.abs(sum.grossLossKrw));
    }
    $('kAvg').textContent = sum.empty ? '—' : (sum.wins ? TJ.fmtKrw(sum.avgWinKrw) : '—') + ' / ' + (sum.losses ? TJ.fmtKrw(sum.avgLossKrw) : '—');
    $('kAvg').className = sum.empty ? '' : (sum.avgWinKrw + sum.avgLossKrw > 0 ? 'is-win' : 'is-loss');
    $('kAvgSub').textContent = sum.avgRHundredths != null ? '평균 R ' + TJ.fmtR(sum.avgRHundredths) : '거래당 평균';
    $('kStreak').textContent = sum.empty ? '—' : sum.maxWinStreak + '승 / ' + sum.maxLossStreak + '패';
    $('kMdd').textContent = sum.empty ? '—' : TJ.fmtKrw(sum.maxDrawdownKrw);

    var cumEl = $('cumChart'), monthEl = $('monthChart');
    if (cumEl) cumEl.innerHTML = buildCumChart(sum.cumulative);
    if (monthEl) monthEl.innerHTML = buildMonthChart(sum.months);

    // 전략 태그별
    var st = $('strategyTable');
    if (st) {
      if (!sum.byStrategy.length) {
        st.innerHTML = '<div class="chart-empty">전략 태그를 남긴 매매가 쌓이면 전략별 승률과 손익이 여기에 나옵니다.</div>';
      } else {
        var rows = sum.byStrategy.map(function (b) {
          var cls = b.pnlKrw > 0 ? 'is-win' : b.pnlKrw < 0 ? 'is-loss' : '';
          return '<tr><td><b>' + esc(b.key) + '</b></td><td>' + b.count + '건</td><td>' + (b.winRateBp == null ? '—' : TJ.fmtBp(b.winRateBp, 1)) + '</td><td class="' + cls + '">' + TJ.fmtSignedKrw(b.pnlKrw) + '</td><td>' + TJ.fmtR(b.avgR) + '</td></tr>';
        }).join('');
        st.innerHTML = '<table class="data-table"><thead><tr><th scope="col">전략</th><th scope="col">거래</th><th scope="col">승률</th><th scope="col">누적 손익</th><th scope="col">평균 R</th></tr></thead><tbody>' + rows + '</tbody></table>';
      }
    }

    // 감정 태그별
    var em = $('emotionTable'), insight = $('emotionInsight');
    if (em) {
      if (!sum.byEmotion.length) {
        em.innerHTML = '<div class="chart-empty">감정 태그를 남긴 매매가 쌓이면 감정별 손실 패턴이 여기에 나옵니다.</div>';
        if (insight) insight.hidden = true;
      } else {
        var erows = sum.byEmotion.map(function (b) {
          var cls = b.pnlKrw > 0 ? 'is-win' : b.pnlKrw < 0 ? 'is-loss' : '';
          var avg = Math.round(b.pnlKrw / b.count);
          return '<tr><td><b>' + esc(b.key) + '</b></td><td>' + b.count + '건<span class="cell-sub">' + b.wins + '승 ' + b.losses + '패</span></td><td>' + (b.winRateBp == null ? '—' : TJ.fmtBp(b.winRateBp, 1)) + '</td><td class="' + cls + '">' + TJ.fmtSignedKrw(b.pnlKrw) + '</td><td class="' + cls + '">' + TJ.fmtSignedKrw(avg) + '</td></tr>';
        }).join('');
        em.innerHTML = '<table class="data-table"><thead><tr><th scope="col">감정</th><th scope="col">거래</th><th scope="col">승률</th><th scope="col">총 손익</th><th scope="col">평균</th></tr></thead><tbody>' + erows + '</tbody></table>';
        if (insight) {
          var worst = null, best = null;
          sum.byEmotion.forEach(function (b) {
            if (!worst || b.pnlKrw < worst.pnlKrw) worst = b;
            if (!best || b.pnlKrw > best.pnlKrw) best = b;
          });
          var html = '';
          if (worst && worst.pnlKrw < 0) {
            html = '손실이 가장 큰 감정은 <strong>‘' + esc(worst.key) + '’</strong> — ' + worst.count + '건, 승률 ' + (worst.winRateBp == null ? '—' : TJ.fmtBp(worst.winRateBp, 1)) + ', 누적 ' + TJ.fmtSignedKrw(worst.pnlKrw) + ', 평균 ' + TJ.fmtSignedKrw(Math.round(worst.pnlKrw / worst.count)) + '입니다. 이 감정이 올라오면 진입을 하루 미루거나 수량을 절반으로 줄여 보세요.';
            if (best && best !== worst && best.pnlKrw > 0) html += ' 가장 잘 맞는 감정은 <strong>‘' + esc(best.key) + '’</strong>(' + TJ.fmtSignedKrw(best.pnlKrw) + ')입니다.';
          } else if (best) {
            html = '가장 성과가 좋은 감정은 <strong>‘' + esc(best.key) + '’</strong> — ' + best.count + '건, 승률 ' + (best.winRateBp == null ? '—' : TJ.fmtBp(best.winRateBp, 1)) + ', 누적 ' + TJ.fmtSignedKrw(best.pnlKrw) + '입니다. 손실 감정이 보이지 않습니다.';
          }
          insight.innerHTML = html;
          insight.hidden = !html;
        }
      }
    }
  }

  /* ══════════════════ 4. 백업·공유 ══════════════════ */
  function buildShareText(ps, sum) {
    var lines = [];
    lines.push('📋 주식 매매일지 — 오늘·이번 달 성과 (' + todayISO() + ')');
    if (ps.month.count) {
      lines.push('· 이번 달(' + ps.ym + '): ' + ps.month.count + '건, 실현손익 ' + TJ.fmtSignedKrw(ps.month.pnlKrw) + ', 승률 ' + (ps.month.winRateBp == null ? '—' : TJ.fmtBp(ps.month.winRateBp, 1)));
    } else {
      lines.push('· 이번 달(' + ps.ym + '): 아직 매매 기록 0건');
    }
    if (ps.today.count) {
      lines.push('· 오늘(' + todayISO().slice(5) + '): ' + ps.today.count + '건, 실현손익 ' + TJ.fmtSignedKrw(ps.today.pnlKrw));
    } else {
      lines.push('· 오늘: 매매 기록 0건');
    }
    if (!sum.empty) {
      lines.push('· 누적: ' + sum.count + '건, ' + TJ.fmtSignedKrw(sum.totalPnlKrw) + ', 승률 ' + (sum.winRateBp == null ? '—' : TJ.fmtBp(sum.winRateBp, 1)) + (sum.profitFactorHundredths != null ? ', 손익비(PF) ' + (sum.profitFactorHundredths / 100).toFixed(2) : ''));
    }
    lines.push(SITE_URL);
    lines.push('파이업 실제 적립 기록 정리: ' + PIEUP_URL);
    return lines.join('\n');
  }

  function renderBackup() {
    var today = todayISO();
    var ps = TJ.periodSummary(state.trades, today);
    var sum = TJ.summarize(state.trades);
    var amt = $('shareAmount'), sub = $('shareSub');
    if (amt) {
      amt.textContent = ps.month.count ? TJ.fmtSignedKrw(ps.month.pnlKrw) : '0원';
      amt.className = 'result-amount';
      amt.style.color = ps.month.count ? (ps.month.pnlKrw > 0 ? 'var(--mint)' : ps.month.pnlKrw < 0 ? 'var(--coral)' : '') : '';
    }
    if (sub) {
      sub.textContent = ps.month.count
        ? ps.ym + ' · ' + ps.month.count + '건 · 승 ' + ps.month.wins + ' · 패 ' + ps.month.losses + ' · 승률 ' + (ps.month.winRateBp == null ? '—' : TJ.fmtBp(ps.month.winRateBp, 1))
        : '이번 달 매도일 기준 거래가 아직 없습니다. 매매를 기록하면 여기에 이번 달 성과가 나옵니다.';
    }
    var tp = $('shareTodayPnl');
    if (tp) {
      tp.textContent = ps.today.count ? TJ.fmtSignedKrw(ps.today.pnlKrw) : '0원';
      tp.className = ps.today.count ? (ps.today.pnlKrw > 0 ? 'is-win' : ps.today.pnlKrw < 0 ? 'is-loss' : '') : '';
      $('shareTodaySub').textContent = ps.today.count ? '오늘 ' + ps.today.count + '건 · 승 ' + ps.today.wins + ' · 패 ' + ps.today.losses : '오늘 매도일 매매 없음';
    }
    var mw = $('shareMonthWin');
    if (mw) {
      mw.textContent = ps.month.winRateBp == null ? '—' : TJ.fmtBp(ps.month.winRateBp, 1);
      $('shareMonthSub').textContent = ps.month.count ? '승 ' + ps.month.wins + ' ÷ (승 ' + ps.month.wins + ' + 패 ' + ps.month.losses + ')' : '기록 없음';
    }
    var st = $('shareText');
    if (st) st.textContent = buildShareText(ps, sum);
    var bc = $('backupCount'); if (bc) bc.textContent = String(state.trades.length);
    var bs = $('backupSaved'); if (bs) bs.textContent = state.savedAt ? fmtDateTime(state.savedAt) : '—';
  }

  function downloadFile(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
    } catch (e) {
      toast('내려받기가 안 되면 브라우저 설정에서 다운로드를 허용해 주세요');
    }
  }

  function exportJSON() {
    var data = TJ.toBackup(state);
    downloadFile('trade-journal-' + todayISO() + '.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    toast('JSON 백업을 내려받았습니다 (' + state.trades.length + '건)');
  }
  function exportCSV() {
    var csv = '\uFEFF' + TJ.toCSV(state.trades);
    downloadFile('trade-journal-' + todayISO() + '.csv', csv, 'text/csv;charset=utf-8');
    toast('CSV를 내려받았습니다 (' + state.trades.length + '건)');
  }

  function mergeIncoming(res, settings) {
    var map = {};
    state.trades.forEach(function (t) { map[t.id] = t; });
    var added = 0, updated = 0;
    res.trades.forEach(function (t) {
      if (map[t.id]) updated++; else added++;
      map[t.id] = t;
    });
    state.trades = Object.keys(map).map(function (k) { return map[k]; });
    if (settings) {
      Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
        if (k === 'riskMarket') {
          if (settings[k] === 'kr' || settings[k] === 'us') state.settings[k] = settings[k];
          return;
        }
        if (settings[k] != null && isFinite(Number(settings[k]))) state.settings[k] = settings[k];
      });
    }
    save();
    renderAll();
    toast('불러왔습니다 — 새 ' + added + '건 · 업데이트 ' + updated + '건' + (res.skipped ? ' · 건너뜀 ' + res.skipped + '건' : ''));
  }

  function handleImportFile(file, kind) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      var res = kind === 'json' ? TJ.parseBackup(text) : TJ.fromCSV(text);
      if (!res.ok) { toast(res.error || '불러오지 못했습니다'); return; }
      if (state.trades.length) {
        var ok = confirm('기존 기록 ' + state.trades.length + '건에 불러온 ' + res.trades.length + '건을 합칩니다.\n(같은 id는 덮어쓰기, 새 id는 추가)\n계속할까요?');
        if (!ok) return;
      }
      mergeIncoming(res, kind === 'json' ? res.settings : null);
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file);
  }

  function clearAll() {
    if (!state.trades.length) { toast('삭제할 매매 기록이 없습니다'); return; }
    if (!confirm('저장된 매매 기록 ' + state.trades.length + '건을 모두 삭제할까요?\n되돌릴 수 없으니 먼저 JSON 백업을 받아 두세요.')) return;
    state.trades = [];
    save();
    renderAll();
    toast('매매 기록을 모두 삭제했습니다');
  }

  function shareSummary() {
    var text = ($('shareText') && $('shareText').textContent) || buildShareText(TJ.periodSummary(state.trades, todayISO()), TJ.summarize(state.trades));
    if (navigator.share) {
      navigator.share({ title: document.title, text: text, url: SITE_URL }).catch(function () { /* 사용자가 취소 */ });
      return;
    }
    copyText(text, '공유를 지원하지 않는 브라우저라 요약을 복사했습니다');
  }

  /* ── 이벤트 연결 ──────────────────────────────────────────── */
  function initSheet() {
    var sheet = $('tradeSheet');
    $('sheetClose').addEventListener('click', closeSheet);
    $('sheetCancel').addEventListener('click', closeSheet);
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
    $('tradeForm').addEventListener('submit', submitForm);

    $$('[data-tf-market]').forEach(function (c) {
      c.addEventListener('click', function () {
        ui.formMarket = c.getAttribute('data-tf-market') === 'us' ? 'us' : 'kr';
        var d = defaultsForMarket(ui.formMarket);
        $('tfFeePct').value = numStr(d.feePct);
        $('tfTaxPct').value = numStr(d.taxPct);
        if (ui.formMarket === 'us' && !$('tfFx').value) $('tfFx').value = numStr(d.fx);
        if (ui.formManual) { $('tfManualBlock').hidden = false; }
        paintSheetChips();
        paintSheetMarket();
        updateSheetPreview();
      });
    });
    $$('#tfStrategyChips .chip').forEach(function (c) {
      c.addEventListener('click', function () { ui.formStrategy = c.getAttribute('data-tf-strategy'); paintSheetChips(); });
    });
    $$('#tfEmotionChips .chip').forEach(function (c) {
      c.addEventListener('click', function () { ui.formEmotion = c.getAttribute('data-tf-emotion'); paintSheetChips(); });
    });
    $('tfCostAuto').addEventListener('click', function () { ui.formManual = false; paintSheetChips(); updateSheetPreview(); });
    $('tfCostManual').addEventListener('click', function () { ui.formManual = true; paintSheetChips(); updateSheetPreview(); });
    $$('[data-tax-preset]').forEach(function (c) {
      c.addEventListener('click', function () {
        $('tfTaxPct').value = c.getAttribute('data-tax-preset');
        updateSheetPreview();
      });
    });
    ['tfName', 'tfBuyDate', 'tfSellDate', 'tfEntry', 'tfExit', 'tfQty', 'tfStop', 'tfFeePct', 'tfTaxPct', 'tfFx', 'tfFeeManual', 'tfTaxManual'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', updateSheetPreview);
    });
  }

  function initRecord() {
    $('addTradeBtn').addEventListener('click', function () { ui.formMarket = 'kr'; openSheet({}); });
    $$('[data-filter]').forEach(function (c) {
      c.addEventListener('click', function () {
        ui.filter = c.getAttribute('data-filter') || 'all';
        $$('[data-filter]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
        renderRecord();
      });
    });
    $('sortSelect').addEventListener('change', function () {
      ui.sort = $('sortSelect').value;
      renderRecord();
    });
    $('tradeList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (btn) {
        var action = btn.getAttribute('data-action');
        if (action === 'add') { ui.formMarket = 'kr'; openSheet({}); return; }
        if (action === 'sample') { addSamples(); return; }
        if (action === 'edit') { var t = tradeById(btn.getAttribute('data-id')); if (t) openSheet({ trade: t, id: t.id }); return; }
        if (action === 'delete') { deleteTrade(btn.getAttribute('data-id')); return; }
      }
      var card = e.target.closest ? e.target.closest('.trade-card') : null;
      if (card) {
        var id = card.getAttribute('data-id');
        var tr = tradeById(id);
        if (tr) openSheet({ trade: tr, id: id });
      }
    });
  }

  function initBackup() {
    $('shareCopyBtn').addEventListener('click', function () {
      var text = ($('shareText') && $('shareText').textContent) || '';
      copyText(text, '요약을 복사했습니다 — 붙여넣기 하세요');
    });
    $('shareBtn').addEventListener('click', shareSummary);
    $('exportJsonBtn').addEventListener('click', exportJSON);
    $('exportCsvBtn').addEventListener('click', exportCSV);
    $('importJsonInput').addEventListener('change', function (e) {
      handleImportFile(e.target.files && e.target.files[0], 'json');
      e.target.value = '';
    });
    $('importCsvInput').addEventListener('change', function (e) {
      handleImportFile(e.target.files && e.target.files[0], 'csv');
      e.target.value = '';
    });
    $('sampleBtn').addEventListener('click', addSamples);
    $('clearAllBtn').addEventListener('click', clearAll);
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
    renderRecord();
    renderRisk();
    renderStats();
    renderBackup();
  }

  function init() {
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    initTheme();
    initTabs();
    initSheet();
    initRecord();
    initBackup();
    initRiskInputs();
    $('riskToDraft').addEventListener('click', draftFromRisk);
    renderAll();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
