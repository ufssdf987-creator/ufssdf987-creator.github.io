/*!
 * app.js — 대출 상환방식 비교 계산기 화면 (84호 /repayment-compare/)
 * 계산은 calc.js(RepaymentCompare)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1: 금액 입력칸 천 단위 콤마 ─────────────────────────────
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

  var CFG = window.REPAYMENT_COMPARE_CONFIG || {};
  var RC = window.RepaymentCompare;
  if (!RC) return;

  var KEY = CFG.storageKey || 'repaymentCompare.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'schedule', 'rates', 'backup'];
  var METHODS = ['equal', 'principal', 'bullet'];

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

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
  function fmtInt(n) { return RC.fmtInt(n); }
  function fmtKrw(n) { return RC.fmtKrw(n); }
  function fmtPct(x, d) { return RC.fmtPct(x, d); }
  function f2(x) { return (Math.round((Number(x) || 0) * 100) / 100); }
  function pctText(x) { return (Math.round((Number(x) || 0) * 100) / 100) + '%'; }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() { return { v: 1, calc: RC.blankCalc(), savedAt: 0 }; }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = RC.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return blankState();
    } catch (e) { return blankState(); }
  }
  var state = load();
  var ui = { tab: 'calc', schedExpanded: false };
  var lastCalc = null;

  function save() {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(RC.toBackup(state))); }
    catch (e) { toast('저장 공간이 부족해 입력값을 저장하지 못했습니다'); }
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
      } catch (e) { toast('복사가 안 되면 내용을 길게 눌러 복사하세요'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '복사 완료 — 붙여넣기 하세요'); }, legacy);
    } else legacy();
  }

  /* ── 탭 ───────────────────────────────────────────────────── */
  function setTab(tab, focus) {
    if (TABS.indexOf(tab) < 0) tab = 'calc';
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
  var INPUT_IDS = ['principal', 'rate', 'term', 'grace', 'prepayAmount', 'prepayAt', 'feeRate'];

  function paintInputs() {
    INPUT_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.value = state.calc[id] || '';
    });
  }

  function paintChips() {
    var c = state.calc;
    $$('#termUnitChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-unit') === c.termUnit)); });
    $$('#graceChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-grace') === 'on') === !!c.graceOn)); });
    $$('#prepayStyleChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-style') === c.prepayStyle)); });
    $$('#feeModeChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-fee') === c.feeMode)); });
    $$('#interestModeChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-imode') === c.interestMode)); });
    $$('#prepayMethodChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-method') === c.prepayMethod)); });
    $$('#schedChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-method') === c.schedMethod)); });

    /* 라벨·숨김 동기화 */
    var gf = $('graceField');
    if (gf) gf.hidden = !c.graceOn;

    var unitYear = c.termUnit !== 'month';
    var tu = $('termUnitLabel'), term = $('term'), termSub = $('termSub');
    if (tu) tu.textContent = unitYear ? '년' : '개월';
    if (term) term.setAttribute('placeholder', unitYear ? '30' : '360');
    if (termSub) termSub.textContent = unitYear ? '년 단위 — 예: 30 → 360개월 (소수 가능: 2.5년 = 30개월)' : '개월 단위 — 예: 360';

    var ps = $('prepayStyleNote');
    if (ps) {
      ps.textContent = c.prepayStyle === 'reduce'
        ? '월 상환액 감액형 — 남은 기간은 그대로 두고, 중도상환 후 줄어든 잔액으로 월 납입액을 다시 나눕니다(원리금균등은 월 납입액 감소, 원금균등은 월 원금 감소, 만기일시는 만기 상환액 감소).'
        : '기간 단축형 — 월 납입액(원리금균등) 또는 월 원금(원금균등)을 그대로 두고 남은 기간을 줄입니다. 절약 이자가 더 큽니다. 만기일시는 월 원금이 없어 두 방식이 같습니다(만기 상환액만 감소).';
    }
    var fm = $('feeModeNote');
    if (fm) {
      fm.textContent = c.feeMode === 'fixed'
        ? '고정 수수료율 — 체감 없이 수수료 = 중도상환금액 × 수수료율. 상품설명서가 일률 요율일 때 고르세요.'
        : '잔존기간 일할 체감 — 수수료 = 중도상환금액 × 수수료율 × (36 − 경과개월) ÷ 36. 36개월이 지나면 0원(면제). 대출기간이 36개월보다 짧으면 (기간 − 경과개월) ÷ 기간.';
    }
    var im = $('interestModeNote');
    if (im) {
      im.textContent = c.interestMode === 'daily30'
        ? '일할 근사 — 1개월을 30일, 1년을 365일로 보고 월 이자 = 반올림(잔액 × 연이율 × 30 ÷ 365). 실제 은행은 입출금일의 실제 일수로 일할 계산해 며칠 차이가 납니다.'
        : '월할(기본) — 월 이자 = 반올림(잔액 × 연이율 ÷ 12). 은행 원리금균등·원금균등 상환표의 표준 방식입니다.';
    }
  }
  function calcInput() { return RC.toInput(state); }

  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
  }
  function setHTML(id, html) {
    var el = $(id);
    if (el) el.innerHTML = html;
  }
  function paintWarn(id, list) {
    var el = $(id);
    if (!el) return;
    if (!list || !list.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = list.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('');
  }
  function paintInsight(id, html) {
    var el = $(id);
    if (!el) return;
    if (!html) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = html;
  }

  /* ── 1. 3방식 핵심 요약 ─────────────────────────────────────── */
  function methodName(k) { return RC.RULES.methods[k].name; }

  function methodCardHTML(key, r) {
    var m = r.methods[key];
    var g = r.graceMonths;
    var isBest = key === 'principal';
    var isWorst = key === 'bullet';
    var badge = isBest ? '<span class="m-badge">총이자 최소</span>' : (isWorst ? '<span class="m-badge is-coral">총이자 최대</span>' : '<span class="m-badge">월 납입액 일정</span>');
    var firstSub = g > 0
      ? ('거치 ' + g + '개월 이자만 · 거치 후 첫 회차 ' + fmtInt(m.firstRepayPay) + '원')
      : '<small>월 납입액</small>';
    var firstSmall = g > 0 ? ('<small>' + esc(firstSub) + '</small>') : firstSub;
    var saveTxt, saveCls, saveSub;
    if (key === 'equal') { saveTxt = '기준'; saveCls = ''; saveSub = '원리금균등 총이자'; }
    else if (m.savingVsEqual > 0) { saveTxt = fmtInt(m.savingVsEqual) + '원'; saveCls = 'is-win'; saveSub = '절약 (이득)'; }
    else if (m.savingVsEqual < 0) { saveTxt = fmtInt(-m.savingVsEqual) + '원'; saveCls = 'is-loss'; saveSub = '더 냄 (손해)'; }
    else { saveTxt = '0원'; saveCls = ''; saveSub = '차이 없음'; }
    return '' +
      '<div class="m-card' + (isBest ? ' is-best' : '') + '" data-method="' + key + '">' +
        '<div class="m-head"><h3>' + esc(methodName(key)) + '</h3>' + badge + '</div>' +
        '<div class="m-grid">' +
          '<div class="m-cell"><span>첫 달 상환액</span><b>' + fmtInt(m.firstPay) + '원</b>' + firstSmall + '</div>' +
          '<div class="m-cell"><span>총이자</span><b class="is-brand">' + fmtInt(m.totalInterest) + '원</b><small>' + r.termMonths + '회 · 거치 ' + g + '개월</small></div>' +
          '<div class="m-cell"><span>원리금균등 대비</span><b class="' + saveCls + '">' + saveTxt + '</b><small>' + saveSub + '</small></div>' +
        '</div>' +
        '<p class="m-total">총상환액 <b>' + fmtInt(m.totalPay) + '원</b> · 마지막 달 <b>' + fmtInt(m.lastPay) + '원</b></p>' +
        '<p class="m-desc">' + esc(RC.RULES.methods[key].desc) + '</p>' +
      '</div>';
  }

  function renderSummary(r) {
    if (!r.ok) {
      setText('summaryHead', '—');
      if (r.empty) {
        setText('summarySub', '대출 원금·금리·기간을 입력하면 세 방식의 첫 달 상환액·총이자·절약액이 여기에 나옵니다. 오른쪽 위 ‘예시 채우기’로 3억 원·4.25%·30년 예시를 바로 볼 수 있습니다.');
      } else {
        setText('summarySub', r.errors.join(' '));
      }
      setHTML('methodCards', '');
      paintInsight('summaryInsight', '');
      paintWarn('summaryWarnings', r.errors);
      return;
    }
    var eq = r.methods.equal, pr = r.methods.principal, bu = r.methods.bullet;
    setText('summaryHead', '원금균등이 원리금균등보다 총이자 ' + fmtInt(pr.savingVsEqual) + '원 적습니다');
    setText('summarySub',
      '같은 대출 ' + fmtKrw(r.principal) + ' · 연 ' + r.ratePct + '% · ' + r.termMonths + '개월(거치 ' + r.graceMonths + '개월) 기준 — ' +
      '원리금균등 총이자 ' + fmtKrw(eq.totalInterest) + ' / 원금균등 ' + fmtKrw(pr.totalInterest) + ' / 만기일시 ' + fmtKrw(bu.totalInterest) + '.');
    setHTML('methodCards', METHODS.map(function (k) { return methodCardHTML(k, r); }).join(''));

    var ins = [];
    ins.push('총이자는 <strong>원금균등</strong>이 가장 적고(원리금균등보다 ' + fmtKrw(pr.savingVsEqual) + ' 절약), <strong>만기일시</strong>가 가장 많습니다(원리금균등보다 ' + fmtKrw(-bu.savingVsEqual) + ' 더 냄).');
    ins.push('첫 달 상환액은 <strong>원금균등</strong> ' + fmtKrw(pr.firstPay) + '로 가장 크고, 원리금균등 ' + fmtKrw(eq.firstPay) + ', 만기일시 ' + fmtKrw(bu.firstPay) + ' 순입니다.');
    if (r.graceMonths > 0) ins.push('거치 ' + r.graceMonths + '개월 동안은 이자만 냅니다(원리금균등 첫 달 ' + fmtKrw(eq.firstPay) + ').');
    paintInsight('summaryInsight', ins.join(' '));
    paintWarn('summaryWarnings', r.errors);
  }

  /* ── 막대 비교 ─────────────────────────────────────────────── */
  function barRows(r, field, maxVal, bestKey, worstKey, valFn) {
    return METHODS.map(function (k) {
      var v = r.methods[k][field];
      var w = maxVal > 0 ? Math.max(3, Math.round(v / maxVal * 1000) / 10) : 0;
      if (w > 100) w = 100;
      var cls = 'bar-fill' + (k === bestKey ? ' is-best' : (k === worstKey ? ' is-worst' : ''));
      return '<div class="bar-row"><span class="bar-label">' + esc(methodName(k)) + '</span>' +
        '<span class="bar-track"><i class="' + cls + '" style="width:' + w + '%"></i></span>' +
        '<span class="bar-val">' + esc(valFn(v)) + '</span></div>';
    }).join('');
  }
  function renderBars(r) {
    if (!r.ok) {
      setHTML('barInterest', '<p class="bars-empty">대출 조건을 입력하면 총이자 막대가 그려집니다.</p>');
      setHTML('barFirstPay', '<p class="bars-empty">대출 조건을 입력하면 첫 달 상환액 막대가 그려집니다.</p>');
      setText('barNote', '대출 조건을 입력하면 막대가 그려집니다.');
      return;
    }
    var maxI = r.maxTotalInterest;
    var minI = Math.min(r.methods.equal.totalInterest, r.methods.principal.totalInterest, r.methods.bullet.totalInterest);
    var worstKey = r.methods.bullet.totalInterest >= r.methods.equal.totalInterest ? 'bullet' : 'equal';
    setHTML('barInterest', barRows(r, 'totalInterest', maxI, 'principal', worstKey, function (v) { return fmtInt(v) + '원'; }));
    setHTML('barFirstPay', barRows(r, 'firstPay', r.maxFirstPay, null, null, function (v) { return fmtInt(v) + '원'; }));
    setText('barNote', '원금균등 총이자 ' + fmtKrw(r.methods.principal.totalInterest) + ' — 세 방식 중 가장 적습니다. 원리금균등보다 ' + fmtKrw(r.methods.principal.savingVsEqual) + ' 적고, 만기일시(' + fmtKrw(r.methods.bullet.totalInterest) + ')보다 ' + fmtKrw(r.methods.bullet.totalInterest - minI) + ' 적습니다.');
  }

  /* ── 2. 중도상환 손익 ─────────────────────────────────────── */
  function breakText(pr) {
    if (!pr.ok) return '—';
    if (pr.fee <= 0) return '즉시 회수';
    if (pr.breakevenMonth === null) return '회수 못 함';
    return pr.breakevenMonth + '회차';
  }
  function renderPrepay(r) {
    var p = r.prepay;
    if (!r.ok || !p || p.amount <= 0) {
      setText('prepayNet', '—');
      setText('prepaySub', r.ok
        ? '중도상환 예정액을 입력하면 절약 이자와 수수료를 비교해 순이익·손익분기를 계산합니다.'
        : '대출 조건을 먼저 입력하세요.');
      ['prepaySaved', 'prepayFee', 'prepayNetKpi', 'prepayBreak', 'prepayBeRate', 'prepayNewPay'].forEach(function (id) { setText(id, '—', ''); });
      setText('prepaySavedSub', '중도상환 없을 때와 차이');
      setText('prepayFeeSub', '체감계수 · 실효 요율');
      setText('prepayNetSub', '절약 이자 − 수수료');
      setText('prepayBreakSub', '수수료를 회수하는 회차');
      setText('prepayBeRateSub', '이 요율보다 낮으면 이득');
      setText('prepayNewPaySub', '첫 납입액 기준');
      paintInsight('prepayInsight', '');
      paintWarn('prepayWarn', []);
      setHTML('prepayTable', '');
      return;
    }
    var sel = p.byMethod[state.calc.prepayMethod];
    if (!sel || !sel.ok) {
      setText('prepayNet', '—');
      setText('prepaySub', '중도상환 시점이 대출 기간 안이어야 계산합니다(기간이 2개월 이상).');
      setHTML('prepayTable', '');
      paintInsight('prepayInsight', '');
      paintWarn('prepayWarn', []);
      return;
    }
    var netCls = sel.net > 0 ? 'is-win' : (sel.net < 0 ? 'is-loss' : '');
    setText('prepayNet', (sel.net > 0 ? '+' : '') + fmtInt(sel.net) + '원', netCls);
    setText('prepaySub',
      sel.at + '개월차 납입 후 ' + fmtKrw(sel.applied || sel.amount) + ' 추가 상환(' + (p.prepayStyle === 'reduce' ? '월 상환액 감액형' : '기간 단축형') + ') — ' +
      '절약 이자 ' + fmtKrw(sel.savedInterest) + ' − 수수료 ' + fmtKrw(sel.fee) + ' = 순이익 ' + fmtKrw(sel.net) + '.');
    setText('prepaySaved', fmtKrw(sel.savedInterest), '');
    setText('prepaySavedSub', '총이자 ' + fmtInt(r.methods[state.calc.prepayMethod].totalInterest) + ' → ' + fmtInt(sel.newTotalInterest) + '원');
    setText('prepayFee', fmtKrw(sel.fee), '');
    setText('prepayFeeSub', p.feeMode === 'fixed'
      ? ('고정 수수료율 ' + p.feeRatePct + '%')
      : ('체감계수 ' + pctText(sel.feeRatioPct) + ' · 실효 요율 ' + pctText(sel.feeEffectivePct)));
    setText('prepayNetKpi', (sel.net > 0 ? '+' : '') + fmtKrw(sel.net), netCls);
    setText('prepayNetSub', sel.net > 0 ? '이득' : (sel.net < 0 ? '손해 — 수수료가 더 큼' : '본전'));
    setText('prepayBreak', breakText(sel), '');
    setText('prepayBreakSub', sel.fee <= 0 ? '수수료 0원 — 즉시 회수' : (sel.breakevenMonth === null ? '남은 기간 안에 회수 못 함' : ('중도상환 후 ' + sel.breakevenAfter + '개월')));
    setText('prepayBeRate', sel.breakevenRatePct === null ? '면제 구간' : fmtPct(sel.breakevenRatePct, 2), '');
    setText('prepayBeRateSub', sel.breakevenRatePct === null ? '체감계수 0 — 수수료 없음' : ('지금 요율 ' + p.feeRatePct + '%'));
    setText('prepayNewPay', fmtKrw(sel.newPayment), '');
    setText('prepayNewPaySub', p.prepayStyle === 'reduce' ? '감액 후 첫 납입액' : (state.calc.prepayMethod === 'bullet' ? '이자만 (만기 상환액 감소)' : '월 납입액 유지'));

    var ins = [];
    if (sel.net > 0) {
      ins.push('절약 이자 ' + fmtKrw(sel.savedInterest) + '이 수수료 ' + fmtKrw(sel.fee) + '보다 커서 <strong>중도상환이 유리</strong>합니다(순이익 ' + fmtKrw(sel.net) + ').');
      if (sel.fee > 0 && sel.breakevenMonth !== null) ins.push('손익분기까지 ' + sel.breakevenAfter + '개월(' + sel.breakevenMonth + '회차) — 그 전에 수수료를 모두 회수합니다.');
      if (sel.breakevenRatePct !== null) ins.push('수수료율이 <strong>' + fmtPct(sel.breakevenRatePct, 1) + '</strong>보다 낮으면 이득입니다(지금 ' + p.feeRatePct + '%).');
    } else if (sel.net < 0) {
      ins.push('이 조건에서는 수수료 ' + fmtKrw(sel.fee) + '가 절약 이자 ' + fmtKrw(sel.savedInterest) + '보다 커서 <strong>' + fmtKrw(-sel.net) + ' 손해</strong>입니다. 중도상환 시점을 늦추거나(체감) 금액을 조정해 보세요.');
    } else {
      ins.push('절약 이자와 수수료가 같아 본전입니다.');
    }
    if (p.feeMode === 'graded' && sel.at >= 36) ins.push('경과 ' + sel.at + '개월 — 36개월이 지나 수수료가 0원(면제)입니다.');
    paintInsight('prepayInsight', ins.join(' '));

    var warns = [];
    if (sel.clipped) warns.push('중도상환 예정액이 그 시점 잔액(' + fmtKrw(sel.balanceBefore) + ')보다 커서 잔액까지만 반영했습니다.');
    paintWarn('prepayWarn', warns);

    var rows = METHODS.map(function (k) {
      var x = p.byMethod[k];
      if (!x || !x.ok) return '';
      var cls = x.net > 0 ? 'is-win' : (x.net < 0 ? 'is-loss' : '');
      var br = x.fee <= 0 ? '즉시' : (x.breakevenMonth === null ? '회수 못 함' : (x.breakevenAfter + '개월'));
      return '<tr><td>' + (k === state.calc.prepayMethod ? '<b>' + esc(methodName(k)) + '</b>' : esc(methodName(k))) + '</td>' +
        '<td>' + fmtInt(x.fee) + '원</td><td>' + fmtInt(x.savedInterest) + '원</td>' +
        '<td class="' + cls + '"><b>' + (x.net > 0 ? '+' : '') + fmtInt(x.net) + '원</b></td><td>' + br + '</td></tr>';
    }).join('');
    setHTML('prepayTable', '<table class="data-table data-table--cmp"><caption class="sr-only">상환방식별 중도상환 손익</caption>' +
      '<thead><tr><th scope="col">상환방식</th><th scope="col">수수료</th><th scope="col">절약 이자</th><th scope="col">순이익</th><th scope="col">회수</th></tr></thead><tbody>' + rows + '</tbody></table>');
  }

  /* ── 3. 월별 상환 스케줄 ───────────────────────────────────── */
  function renderSchedule(r) {
    var method = state.calc.schedMethod;
    if (METHODS.indexOf(method) < 0) method = 'equal';
    if (!r.ok) {
      setText('schedSummary', '대출 조건을 입력하면 스케줄이 여기에 표시됩니다.');
      setHTML('schedTable', '');
      var tb0 = $('schedToggle'); if (tb0) tb0.hidden = true;
      return;
    }
    var m = r.methods[method];
    var rows = m.rows;
    var g = r.graceMonths;
    var n = rows.length;
    var expanded = ui.schedExpanded;
    var show = expanded ? rows : rows.slice(0, 12);
    var html = '<table class="data-table data-table--sched"><caption class="sr-only">월별 상환 스케줄 — ' + esc(methodName(method)) + '</caption>' +
      '<thead><tr><th scope="col">회차</th><th scope="col">납입액</th><th scope="col">이자</th><th scope="col">원금</th><th scope="col">잔액</th></tr></thead><tbody>';
    for (var i = 0; i < show.length; i++) {
      var w = show[i];
      html += '<tr' + (w.n <= g ? ' class="is-grace"' : '') + '><td>' + w.n + '</td><td>' + fmtInt(w.pay) + '</td><td>' + fmtInt(w.interest) + '</td><td>' + fmtInt(w.principal) + '</td><td>' + fmtInt(w.balance) + '</td></tr>';
    }
    html += '</tbody>';
    if (!expanded && n > 12) {
      var rest = rows.slice(12);
      var rPay = 0, rInt = 0, rPri = 0;
      for (var j = 0; j < rest.length; j++) { rPay += rest[j].pay; rInt += rest[j].interest; rPri += rest[j].principal; }
      html += '<tfoot><tr><td>13~' + n + '회</td><td>' + fmtInt(rPay) + '</td><td>' + fmtInt(rInt) + '</td><td>' + fmtInt(rPri) + '</td><td>0</td></tr>' +
        '<tr><td>합계</td><td>' + fmtInt(m.totalPay) + '</td><td>' + fmtInt(m.totalInterest) + '</td><td>' + fmtInt(r.principal) + '</td><td>0</td></tr></tfoot>';
    } else {
      html += '<tfoot><tr><td>합계</td><td>' + fmtInt(m.totalPay) + '</td><td>' + fmtInt(m.totalInterest) + '</td><td>' + fmtInt(r.principal) + '</td><td>0</td></tr></tfoot>';
    }
    html += '</table>';
    setHTML('schedTable', html);

    setText('schedSummary', methodName(method) + ' · 총 ' + n + '회(거치 ' + g + '개월 · 원금 상환 ' + r.repayMonths + '개월) · 첫 달 ' + fmtKrw(m.firstPay) + ' · 총이자 ' + fmtKrw(m.totalInterest) + ' · 총상환액 ' + fmtKrw(m.totalPay));
    var tb = $('schedToggle');
    if (tb) {
      tb.hidden = n <= 12;
      tb.textContent = expanded ? '12개월만 보기' : ('전체 ' + n + '개월 펼치기');
      tb.setAttribute('aria-expanded', String(expanded));
    }
  }

  /* ── 4. 수수료·기준 탭 ─────────────────────────────────────── */
  function renderRates(r) {
    /* 방식 3종 비교표 */
    if (!r.ok) {
      setHTML('methodTable', '<p class="sub">대출 조건을 입력하면 세 방식 비교표가 여기에 표시됩니다.</p>');
      setHTML('scenarioTable', '');
      setText('scenarioNote', '중도상환 예정액과 수수료율을 입력하면 시점별(3·6·12·24·36개월) 수수료·절약 이자·순이익을 비교합니다.');
    } else {
      var rows = METHODS.map(function (k) {
        var m = r.methods[k];
        var save = k === 'equal' ? '기준' : (m.savingVsEqual > 0 ? '+' + fmtInt(m.savingVsEqual) + '원' : (m.savingVsEqual < 0 ? '−' + fmtInt(-m.savingVsEqual) + '원' : '0원'));
        var cls = m.savingVsEqual > 0 ? 'is-win' : (m.savingVsEqual < 0 ? 'is-loss' : '');
        return '<tr><td>' + esc(methodName(k)) + '</td><td>' + fmtInt(m.firstPay) + '</td><td>' + fmtInt(m.lastPay) + '</td><td>' + fmtInt(m.totalInterest) + '</td><td>' + fmtInt(m.totalPay) + '</td><td class="' + cls + '">' + save + '</td></tr>';
      }).join('');
      setHTML('methodTable', '<table class="data-table data-table--cmp"><caption class="sr-only">상환방식 3종 비교표</caption>' +
        '<thead><tr><th scope="col">방식</th><th scope="col">첫 달</th><th scope="col">마지막 달</th><th scope="col">총이자</th><th scope="col">총상환액</th><th scope="col">절약액</th></tr></thead><tbody>' + rows + '</tbody></table>');

      /* 시점별 비교 */
      var sc = RC.scenarioRows(calcInput());
      if (r.prepay.amount > 0 && sc.length) {
        var srows = sc.map(function (s) {
          var cls = s.net > 0 ? 'is-win' : (s.net < 0 ? 'is-loss' : '');
          var br = s.fee <= 0 ? '즉시' : (s.breakevenAfter === null ? '회수 못 함' : (s.breakevenAfter + '개월'));
          return '<tr><td>' + s.at + '개월</td><td>' + pctText(s.feeRatioPct) + '</td><td>' + fmtInt(s.fee) + '원</td><td>' + fmtInt(s.savedInterest) + '원</td><td class="' + cls + '"><b>' + (s.net > 0 ? '+' : '') + fmtInt(s.net) + '원</b></td><td>' + br + '</td></tr>';
        }).join('');
        setHTML('scenarioTable', '<table class="data-table data-table--cmp"><caption class="sr-only">중도상환 시점별 비교</caption>' +
          '<thead><tr><th scope="col">시점</th><th scope="col">체감</th><th scope="col">수수료</th><th scope="col">절약 이자</th><th scope="col">순이익</th><th scope="col">회수</th></tr></thead><tbody>' + srows + '</tbody></table>');
        setText('scenarioNote', methodName(state.calc.prepayMethod) + ' 기준 · 중도상환 ' + fmtKrw(r.prepay.amount) + ' · 수수료율 ' + r.feeRatePct + '% · ' + (state.calc.prepayStyle === 'reduce' ? '월 상환액 감액형' : '기간 단축형') + ' · ' + (state.calc.feeMode === 'fixed' ? '고정 수수료율' : '잔존기간 일할 체감') + '.');
      } else {
        setHTML('scenarioTable', '');
        setText('scenarioNote', '중도상환 예정액과 수수료율을 입력하면 시점별(3·6·12·24·36개월) 수수료·절약 이자·순이익을 비교합니다.');
      }
    }
    /* 체감계수 표 (정적) */
    var ks = [1, 3, 6, 12, 24, 36];
    var frows = ks.map(function (k) {
      var ratio = (36 - k) / 36 * 100;
      return '<tr><td>' + k + '개월</td><td>' + pctText(Math.round(ratio * 100) / 100) + '</td><td>' + (k >= 36 ? '0원 (면제)' : '요율 × ' + pctText(Math.round(ratio * 100) / 100)) + '</td></tr>';
    }).join('');
    setHTML('feeGradedTable', '<table class="data-table data-table--cmp"><caption class="sr-only">중도상환수수료 체감계수</caption>' +
      '<thead><tr><th scope="col">경과 개월</th><th scope="col">체감계수</th><th scope="col">수수료(수수료율 대비)</th></tr></thead><tbody>' + frows + '</tbody></table>');
  }

  /* ── 5. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || RC.calc(calcInput());
    if (!r.ok) return '대출 원금·금리·기간을 입력하면 요약이 여기에 표시됩니다.';
    var eq = r.methods.equal, pr = r.methods.principal, bu = r.methods.bullet;
    var lines = [];
    lines.push('🏦 대출 상환방식 비교 (' + (CFG.verifiedAt || '2026-12-29') + ' 기준)');
    lines.push('· 대출 ' + fmtKrw(r.principal) + ' · 연 ' + r.ratePct + '% · ' + r.termMonths + '개월(거치 ' + r.graceMonths + '개월)');
    lines.push('· 원리금균등: 첫 달 ' + fmtKrw(eq.firstPay) + ' · 총이자 ' + fmtKrw(eq.totalInterest));
    lines.push('· 원금균등: 첫 달 ' + fmtKrw(pr.firstPay) + ' · 총이자 ' + fmtKrw(pr.totalInterest) + ' (원리금균등 대비 ' + fmtKrw(pr.savingVsEqual) + ' 절약)');
    lines.push('· 만기일시: 첫 달 ' + fmtKrw(bu.firstPay) + ' · 총이자 ' + fmtKrw(bu.totalInterest));
    if (r.prepay && r.prepay.ok && r.prepay.selected) {
      var s = r.prepay.selected;
      lines.push('· 중도상환 ' + r.prepay.at + '개월차 ' + fmtKrw(s.applied) + ': 절약 이자 ' + fmtKrw(s.savedInterest) + ' − 수수료 ' + fmtKrw(s.fee) + ' = 순이익 ' + fmtKrw(s.net));
    }
    lines.push('https://ufssdf987-creator.github.io/repayment-compare/');
    return lines.join('\n');
  }

  function renderBackup(r) {
    if (r.ok) {
      var eq = r.methods.equal, pr = r.methods.principal;
      setText('shareAmount', fmtKrw(r.principal) + ' · 연 ' + r.ratePct + '% · ' + r.termMonths + '개월');
      setText('shareSub', '원리금균등 총이자 ' + fmtKrw(eq.totalInterest) + ' vs 원금균등 ' + fmtKrw(pr.totalInterest));
      setText('shareTotal', fmtInt(pr.savingVsEqual) + '원', 'is-brand');
      setText('shareDays', '원리금균등 대비 절약');
      if (r.prepay && r.prepay.ok && r.prepay.selected) {
        var s = r.prepay.selected;
        setText('shareMonth', (s.net > 0 ? '+' : '') + fmtInt(s.net) + '원', s.net > 0 ? 'is-win' : (s.net < 0 ? 'is-loss' : ''));
      } else setText('shareMonth', '—', '');
      setText('shareRoom', fmtKrw(Math.min(eq.totalInterest, pr.totalInterest, r.methods.bullet.totalInterest)));
      setText('shareRoomSub', '원금균등 기준');
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '대출 조건을 입력하면 요약이 여기에 나옵니다.');
      setText('shareTotal', '—', 'is-brand');
      setText('shareDays', '원리금균등 대비');
      setText('shareMonth', '—', '');
      setText('shareRoom', '—');
      setText('shareRoomSub', '원금균등 기준');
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
    } catch (e) { toast('파일을 만들지 못했습니다'); }
  }
  function exportJSON() {
    var dt = new Date();
    var stamp = dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate());
    downloadFile('repayment-compare-backup-' + stamp + '.json', JSON.stringify(RC.toBackup(state), null, 2), 'application/json');
  }

  function renderAll() {
    var r = RC.calc(calcInput());
    lastCalc = r;
    renderSummary(r);
    renderBars(r);
    renderPrepay(r);
    renderSchedule(r);
    renderRates(r);
    renderBackup(r);
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || 0;
    paintInputs();
    paintChips();
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = RC.parseBackup(String(reader.result || ''));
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
    applyState(RC.sampleState());
    ui.schedExpanded = false;
    save();
    renderAll();
    toast('예시: 3억 원 · 연 4.25% · 30년 · 12개월차 3,000만 원 추가 상환');
  }

  function clearAll() {
    if (!window.confirm('저장된 입력값을 모두 지울까요? 이 기기에만 저장된 값이 사라집니다.')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    applyState(blankState());
    state.savedAt = 0;
    ui.schedExpanded = false;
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

  /* ── 이벤트 ───────────────────────────────────────────────── */
  function initInputs() {
    var main = $('main');
    if (!main) return;
    main.addEventListener('input', function (e) {
      var id = e.target && e.target.id;
      if (!id || INPUT_IDS.indexOf(id) < 0) return;
      state.calc[id] = pkFormatInput(e.target);
      save();
      renderAll();
    });
    $$('#termUnitChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.termUnit = b.getAttribute('data-unit') === 'month' ? 'month' : 'year'; paintChips(); save(); renderAll(); });
    });
    $$('#graceChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.graceOn = b.getAttribute('data-grace') === 'on'; paintChips(); save(); renderAll(); });
    });
    $$('#prepayStyleChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.prepayStyle = b.getAttribute('data-style') === 'reduce' ? 'reduce' : 'shorten'; paintChips(); save(); renderAll(); });
    });
    $$('#feeModeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.feeMode = b.getAttribute('data-fee') === 'fixed' ? 'fixed' : 'graded'; paintChips(); save(); renderAll(); });
    });
    $$('#interestModeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.interestMode = b.getAttribute('data-imode') === 'daily30' ? 'daily30' : 'monthly'; paintChips(); save(); renderAll(); });
    });
    $$('#prepayMethodChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.prepayMethod = b.getAttribute('data-method'); paintChips(); save(); renderAll(); });
    });
    $$('#schedChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.schedMethod = b.getAttribute('data-method'); ui.schedExpanded = false; paintChips(); save(); renderAll(); });
    });
    var tb = $('schedToggle');
    if (tb) tb.addEventListener('click', function () {
      ui.schedExpanded = !ui.schedExpanded;
      renderSchedule(lastCalc || RC.calc(calcInput()));
    });
  }

  function initButtons() {
    var ids = {
      sampleBtnTop: fillSample, sampleBtn: fillSample,
      exportJsonBtn: exportJSON, clearAllBtn: clearAll,
      shareCopyBtn: function () { copyText(buildShareText(), '요약을 복사했습니다'); },
      shareBtn: shareSummary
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

  function init() {
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    initTheme();
    initTabs();
    paintInputs();
    paintChips();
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
