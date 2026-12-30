/*!
 * app.js — 통신비 갈아타기 계산기 화면 (86호 /telecom-switch/)
 * 계산은 calc.js(TelecomSwitch)가 하고, 여기서는 저장·입력·표시를 맡습니다.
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

  var CFG = window.TELECOM_SWITCH_CONFIG || {};
  var TS = window.TelecomSwitch;
  if (!TS) return;

  var KEY = CFG.storageKey || 'telecomSwitch.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'penalty', 'check', 'backup'];
  var INPUT_IDS = ['curMonthly', 'newMonthly', 'remainMonths', 'penalty', 'usedMonths', 'monthlyDiscount', 'simFee', 'deviceMonthly', 'bundleLoss'];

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
  function fmtInt(n) { return TS.fmtInt(n); }
  function fmtKrw(n) { return TS.fmtKrw(n); }
  function fmtSigned(n) { return TS.fmtSignedKrw(n); }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() { return { v: 1, calc: TS.blankCalc(), savedAt: 0 }; }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = TS.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return blankState();
    } catch (e) { return blankState(); }
  }
  var state = load();
  var ui = { tab: 'calc' };
  var lastCalc = null;

  function save() {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(TS.toBackup(state))); }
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
  function paintInputs() {
    INPUT_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.value = state.calc[id] || '';
    });
  }

  function paintChips() {
    var c = state.calc;
    var mode = c.penaltyMode === 'estimate' ? 'estimate' : 'direct';
    var term = TS.termOf(c.term);
    $$('#penaltyModeChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === mode)); });
    $$('#termChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-term') === String(term))); });
    $$('#simChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-on') === 'true') === !!c.simOn)); });
    $$('#deviceChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-on') === 'true') === !!c.deviceOn)); });
    $$('#bundleChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-on') === 'true') === !!c.bundleOn)); });

    var newRaw = pkRawNum(c.newMonthly || '');
    $$('#presetChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(newRaw !== '' && newRaw === b.getAttribute('data-amount')));
    });

    /* 숨김·비활성 동기화 */
    var df = $('penaltyDirectField');
    if (df) df.hidden = mode !== 'direct';
    var eb = $('penaltyEstimateBox');
    if (eb) eb.hidden = mode !== 'estimate';
    var sf = $('simField'); if (sf) sf.hidden = !c.simOn;
    var vf = $('deviceField'); if (vf) vf.hidden = !c.deviceOn;
    var bf = $('bundleField'); if (bf) bf.hidden = !c.bundleOn;

    paintEstimate();
  }

  /* 간편 추정: 남은 개월 자동값·안내 줄 (입력 중에도 갱신) */
  function paintEstimate() {
    var c = state.calc;
    var mode = c.penaltyMode === 'estimate' ? 'estimate' : 'direct';
    var term = TS.termOf(c.term);
    var rm = $('remainMonths');
    var rsub = $('remainFieldSub');
    if (rm) {
      if (mode === 'estimate') {
        var used = TS.clamp(TS.nonNegInt(c.usedMonths), 0, term);
        var remain = term - used;
        rm.value = String(remain);
        rm.disabled = true;
        rm.setAttribute('aria-disabled', 'true');
        if (rsub) rsub.textContent = '간편 추정에서는 약정 기간(' + term + '개월) − 사용 개월(' + used + '개월) = 남은 ' + remain + '개월로 자동 계산합니다.';
      } else {
        rm.disabled = false;
        rm.removeAttribute('aria-disabled');
        if (document.activeElement !== rm) rm.value = state.calc.remainMonths || '';
        if (rsub) rsub.textContent = '약정이 없으면 0. 통신사 앱에서 약정 만료일을 확인하세요. 남은 약정 동안 유지하면 얼마인지도 함께 비교합니다.';
      }
    }

    var note = $('estPenaltyNote');
    if (note) {
      if (mode !== 'estimate') {
        note.textContent = '약정 기간·사용 개월·월 약정 할인액을 입력하면 공식으로 예상 할인반환금을 계산합니다.';
      } else {
        var est = TS.penaltyEstimate(term, c.usedMonths, c.monthlyDiscount);
        if (!est.monthlyDiscount) {
          note.innerHTML = '월 약정 할인액을 입력하면 예상 할인반환금이 계산됩니다.' + (est.used > 0 ? ' <span class="exp-note">(누적 할인 0원 → 위약금 0원)</span>' : '');
        } else if (est.expired) {
          note.innerHTML = '약정 ' + est.term + '개월을 다 채웠습니다 — <strong>예상 할인반환금 0원</strong> (약정 만료).';
        } else if (est.full) {
          note.innerHTML = '예상 할인반환금 <strong>' + fmtInt(est.penalty) + '원</strong> · 사용 ' + est.used + '개월(전액 반환 구간) → 누적 할인 ' + fmtInt(est.cumulative) + '원 × 100%';
        } else {
          note.innerHTML = '예상 할인반환금 <strong>' + fmtInt(est.penalty) + '원</strong> · 누적 할인 ' + fmtInt(est.cumulative) + '원 × 남은 ' + est.remaining + '개월 ÷ ' + est.ratioDen + ' = ' + est.ratioPct + '%';
        }
      }
    }
  }
  function calcInput() { return TS.toInput(state); }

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

  /* ── 1. 핵심 결과 ─────────────────────────────────────────── */
  function beText(r) {
    if (!(r.monthlyNet > 0)) return '회수 불가';
    if (r.upfront <= 0) return '0개월';
    return r.breakEvenMonths.toFixed(1) + '개월';
  }
  function beSubText(r) {
    if (!(r.monthlyNet > 0)) return '매달 더 내므로 회수 안 됨';
    if (r.upfront <= 0) return '위약금·초기비용 0원 — 바로 이득';
    if (r.breakEvenExact) return r.breakEvenMonth + '개월차에 본전';
    return r.breakEvenMonth + '개월차부터 이득';
  }

  function renderSummary(r) {
    if (!r.ok) {
      setText('netMonthly', '—', 'result-amount');
      if (r.empty) {
        setText('netMonthlySub', '현재 월 통신 요금과 갈아탈 월 요금을 입력하면 월 실제 절약액이 여기에 나옵니다. 오른쪽 위 ‘예시 채우기’로 89,000원 → 25,000원 예시를 바로 볼 수 있습니다.');
      } else {
        setText('netMonthlySub', r.errors.join(' '));
      }
      ['beMonths', 'save12', 'save24', 'upfront', 'remainDiff', 'total24'].forEach(function (id) { setText(id, '—', ''); });
      setText('beMonthsSub', '위약금·초기비용 회수');
      setText('upfrontSub', '위약금 + 유심·가입비');
      setText('remainDiffSub', '남은 약정 동안 차이');
      setText('total24Sub', '갈아탈 때 누적');
      paintInsight('summaryInsight', '');
      paintWarn('summaryWarnings', r.warnings);
      return;
    }
    var cls = r.monthlyNet > 0 ? 'is-win' : (r.monthlyNet < 0 ? 'is-loss' : '');
    setText('netMonthly', fmtSigned(r.monthlyNet), 'result-amount ' + cls);
    var extraTxt = r.extraMonthly > 0 ? ' + 추가 비용 ' + fmtKrw(r.extraMonthly) : '';
    setText('netMonthlySub',
      '현재 ' + fmtKrw(r.curMonthly) + ' → 갈아탈 때 ' + fmtKrw(r.newMonthly) + extraTxt + ' = ' + fmtKrw(r.newTotalMonthly) + '. ' +
      (r.monthlyNet > 0 ? '매달 ' + fmtKrw(r.monthlyNet) + ' 아낍니다.'
        : (r.monthlyNet < 0 ? '매달 ' + fmtKrw(-r.monthlyNet) + ' 더 냅니다 — 지금 바꾸면 손해입니다.'
          : '매달 아끼는 금액이 0원입니다.')));

    setText('beMonths', beText(r), r.monthlyNet > 0 ? 'is-win' : 'is-loss');
    setText('beMonthsSub', beSubText(r));

    setText('save12', fmtSigned(r.save12), r.save12 > 0 ? 'is-win' : (r.save12 < 0 ? 'is-loss' : ''));
    setText('save24', fmtSigned(r.save24), r.save24 > 0 ? 'is-win' : (r.save24 < 0 ? 'is-loss' : ''));
    setText('upfront', fmtKrw(r.upfront), '');
    setText('upfrontSub', '위약금 ' + fmtInt(r.penalty) + ' + 유심·가입비 ' + fmtInt(r.simFee));

    if (r.remainMonths > 0) {
      setText('remainDiff', fmtSigned(r.remainDiff), r.remainDiff > 0 ? 'is-win' : (r.remainDiff < 0 ? 'is-loss' : ''));
      setText('remainDiffSub', '남은 약정 ' + r.remainMonths + '개월 동안');
    } else {
      setText('remainDiff', '—', '');
      setText('remainDiffSub', '약정 만료 — 바로 갈아탈 수 있음');
    }
    setText('total24', fmtKrw(r.totalSwitch24), '');
    setText('total24Sub', '유지하면 ' + fmtInt(r.totalStay24) + '원');

    var ins = [];
    if (r.verdict === 'good') {
      ins.push('초기 비용 <strong>' + fmtKrw(r.upfront) + '</strong>을 내고 갈아타도 <strong>' + beText(r) + '</strong>(' + beSubText(r) + ')이면 본전입니다.');
      ins.push('12개월 누적 <strong>' + fmtSigned(r.save12) + '</strong>, 24개월 누적 <strong>' + fmtSigned(r.save24) + '</strong> — ' + (r.save12 > 0 ? '1년 안에 이미 이득' : '1년 안에는 아직 손해지만 2년이면 이득') + '입니다.');
    } else if (r.verdict === 'slow') {
      ins.push('매달 ' + fmtKrw(r.monthlyNet) + '씩 아끼지만 초기 비용 ' + fmtKrw(r.upfront) + '원을 뽑으려면 <strong>' + r.breakEvenMonths + '개월</strong>이 걸립니다 — 2년(24개월) 안에는 본전을 못 찾습니다.');
    } else if (r.verdict === 'bad') {
      ins.push('월 실제 절약액이 <strong>' + fmtSigned(r.monthlyNet) + '</strong>이라 지금 갈아타면 시간이 지날수록 손해가 커집니다. 갈아탈 요금·결합 할인 상실액·자급제 할부금을 다시 확인하세요.');
    }
    if (r.mode === 'estimate' && r.penalty > 0) {
      ins.push('위약금은 ' + r.term + '개월 약정·' + r.usedMonths + '개월 사용 기준 간편 추정 <strong>' + fmtKrw(r.penalty) + '</strong>입니다 — 통신사 앱의 예상 해지금액과 대조하세요.');
    }
    if (r.remainMonths > 0 && r.monthlyNet > 0) {
      if (r.remainDiff > 0) ins.push('약정이 끝나는 <strong>' + r.remainMonths + '개월</strong>만 보면 지금 갈아타는 게 <strong>' + fmtKrw(r.remainDiff) + ' 이득</strong>입니다.');
      else if (r.remainDiff < 0) ins.push('약정이 끝날 때까지 <strong>' + r.remainMonths + '개월</strong>만 보면 지금 갈아타는 게 <strong>' + fmtKrw(-r.remainDiff) + ' 손해</strong>입니다 — 만료 후 갈아타기가 유리합니다.');
      else ins.push('약정이 끝나는 ' + r.remainMonths + '개월만 보면 지금 갈아타든 만료 후 갈아타든 차이가 없습니다.');
    }
    paintInsight('summaryInsight', ins.join(' '));
    paintWarn('summaryWarnings', r.warnings);
  }

  /* ── 2. 누적 지출 그래프(SVG) ──────────────────────────────── */
  function compactWon(v) {
    var n = Number(v) || 0;
    if (n <= 0) return '0';
    if (n >= 100000000) return (Math.round(n / 1000000) / 100) + '억';
    if (n >= 10000) return fmtInt(Math.round(n / 10000)) + '만';
    return fmtInt(n);
  }
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var n = raw / p;
    var f = n <= 1 ? 1 : (n <= 2 ? 2 : (n <= 5 ? 5 : 10));
    return f * p;
  }
  function buildChartSvg(r) {
    var W = 640, H = 280, L = 60, R = 16, T = 22, B = 34;
    var pw = W - L - R, ph = H - T - B;
    var maxY = Math.max(r.totalStay24, r.totalSwitch24, r.upfront, 1);
    var step = niceStep(maxY / 4);
    var yMax = Math.ceil(maxY / step) * step;
    function X(m) { return L + (m / 24) * pw; }
    function Y(v) { return T + (1 - v / yMax) * ph; }
    var out = [];
    out.push('<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" preserveAspectRatio="xMidYMid meet" aria-label="' +
      esc('1~24개월 누적 지출 비교 그래프. 그대로 유지 24개월 ' + fmtKrw(r.totalStay24) + ', 갈아타기 24개월 ' + fmtKrw(r.totalSwitch24) +
        (r.crossoverMonth !== null ? ', 손익분기 ' + beText(r) : ', 24개월 안에 역전 없음')) + '">');
    /* 가로 격자 + y 라벨 */
    for (var v = 0; v <= yMax + 1e-6; v += step) {
      var yy = Y(v);
      out.push('<line class="grid-line" x1="' + L + '" y1="' + yy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + yy.toFixed(1) + '"/>');
      out.push('<text class="axis-text" x="' + (L - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end">' + esc(compactWon(v)) + '</text>');
    }
    /* x 축 눈금 */
    [0, 6, 12, 18, 24].forEach(function (m) {
      var xx = X(m);
      out.push('<line class="grid-line" x1="' + xx.toFixed(1) + '" y1="' + T + '" x2="' + xx.toFixed(1) + '" y2="' + (T + ph) + '"/>');
      out.push('<text class="axis-text" x="' + xx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + (m === 0 ? '0' : m + '개월') + '</text>');
    });
    /* 손익분기 세로선 */
    if (r.crossoverMonth !== null && r.crossoverMonth > 0) {
      var cm = r.crossoverMonth;
      var cx = X(cm);
      out.push('<line class="cross-line" x1="' + cx.toFixed(1) + '" y1="' + T + '" x2="' + cx.toFixed(1) + '" y2="' + (T + ph) + '"/>');
      var sv = r.curMonthly * cm;
      out.push('<circle class="cross-dot" cx="' + cx.toFixed(1) + '" cy="' + Y(sv).toFixed(1) + '" r="5"/>');
      var anchor = cm > 15 ? 'end' : 'start';
      var tx = cm > 15 ? cx - 6 : cx + 6;
      out.push('<text class="cross-text" x="' + tx.toFixed(1) + '" y="' + (T + 12) + '" text-anchor="' + anchor + '">손익분기 ' + esc(r.breakEvenMonths.toFixed(1)) + '개월</text>');
    }
    /* 두 선 */
    var stayPts = [], swPts = [];
    for (var i = 0; i < r.series.length; i++) {
      var s = r.series[i];
      stayPts.push(X(s.m).toFixed(1) + ',' + Y(s.stay).toFixed(1));
      swPts.push(X(s.m).toFixed(1) + ',' + Y(s.sw).toFixed(1));
    }
    out.push('<polyline class="line-stay" points="' + stayPts.join(' ') + '"/>');
    out.push('<polyline class="line-switch' + (r.monthlyNet <= 0 ? ' is-loss' : '') + '" points="' + swPts.join(' ') + '"/>');
    /* 끝점 */
    out.push('<circle class="dot-stay" cx="' + X(24).toFixed(1) + '" cy="' + Y(r.totalStay24).toFixed(1) + '" r="4"/>');
    out.push('<circle class="dot-switch" cx="' + X(24).toFixed(1) + '" cy="' + Y(r.totalSwitch24).toFixed(1) + '" r="4"/>');
    /* 안내 문구(교차 없음) */
    if (r.crossoverMonth === null) {
      var msg = r.monthlyNet <= 0 ? '교차 없음 — 매달 더 냄' : '24개월 안에 역전 안 됨';
      out.push('<text class="cross-text is-warn" x="' + (W - R - 6) + '" y="' + (T + 12) + '" text-anchor="end">' + esc(msg) + '</text>');
    } else if (r.crossoverMonth === 0) {
      out.push('<text class="cross-text" x="' + (L + 6) + '" y="' + (T + 12) + '" text-anchor="start">처음부터 이득 (손익분기 0개월)</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  function renderChart(r) {
    var box = $('chartBox');
    if (!box) return;
    if (!r.ok) {
      box.innerHTML = '<p class="bars-empty">현재 월 통신 요금과 갈아탈 월 요금을 입력하면 누적 지출 그래프가 그려집니다.</p>';
      setText('chartNote', '');
      setHTML('chartTable', '');
      return;
    }
    box.innerHTML = buildChartSvg(r);
    var note;
    if (r.monthlyNet <= 0) {
      note = '월 부담이 더 커서 24개월 내내 갈아타기 누적 지출이 더 많습니다 (24개월이면 ' + fmtKrw(Math.abs(r.save24)) + ' 더 냄).';
    } else if (r.crossoverMonth === 0) {
      note = '초기 비용이 없어 처음부터 갈아타기가 이득입니다 (24개월 누적 ' + fmtSigned(r.save24) + ').';
    } else if (r.crossoverMonth !== null) {
      note = beText(r) + '차에 누적 지출이 역전됩니다 — 24개월이면 갈아타기가 ' + fmtKrw(Math.abs(r.save24)) + (r.save24 > 0 ? ' 적게 냅니다.' : ' 더 냅니다.');
    } else {
      note = '본전까지 ' + r.breakEvenMonths + '개월 — 24개월 안에는 누적 지출이 역전되지 않습니다 (24개월 누적 ' + fmtSigned(r.save24) + ').';
    }
    setText('chartNote', note);

    var months = [1, 3, 6, 12, 18, 24];
    var rows = months.map(function (m) {
      var s = r.series[m];
      var cls = s.diff > 0 ? 'is-win' : (s.diff < 0 ? 'is-loss' : '');
      return '<tr><td>' + m + '개월</td><td>' + fmtInt(s.stay) + '원</td><td>' + fmtInt(s.sw) + '원</td><td class="' + cls + '"><b>' + fmtSigned(s.diff) + '</b></td></tr>';
    }).join('');
    setHTML('chartTable', '<table class="data-table data-table--cmp"><caption class="sr-only">개월별 누적 지출 비교</caption>' +
      '<thead><tr><th scope="col">개월</th><th scope="col">그대로 유지</th><th scope="col">갈아타기</th><th scope="col">유지 − 갈아타기</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="table-note">차이(유지 − 갈아타기)가 +면 갈아타기가 이득, −면 손해입니다. 갈아타기 누적에는 위약금·유심·가입비가 첫 달에 포함됩니다.</p>');
  }

  /* ── 3. 위약금 공식 탭 ─────────────────────────────────────── */
  function renderPenalty(r) {
    var c = state.calc;
    var mode = c.penaltyMode === 'estimate' ? 'estimate' : 'direct';
    var term = TS.termOf(c.term);
    var discInput = TS.nonNegInt(c.monthlyDiscount);
    var discForTable = discInput > 0 ? discInput : 22250;

    /* 지금 조건의 위약금 카드 */
    if (r.ok) {
      setText('penaltyNow', fmtKrw(r.penalty), 'result-amount' + (r.penalty > 0 ? '' : ' is-win'));
      if (mode === 'estimate') {
        var e = r.est;
        if (e.expired) setText('penaltyNowLabel', '지금 조건의 예상 할인반환금 — 약정 만료(0원)');
        else if (e.full) setText('penaltyNowLabel', '지금 조건의 예상 할인반환금 — 간편 추정(전액 반환 구간)');
        else setText('penaltyNowLabel', '지금 조건의 예상 할인반환금 — 간편 추정');
        setText('penaltyNowSub', e.monthlyDiscount
          ? ('약정 ' + e.term + '개월 · ' + e.used + '개월 사용 · 월 약정 할인 ' + fmtKrw(e.monthlyDiscount) + ' 기준 — ' +
            (e.expired ? '약정 만료로 0원.' : (e.full ? '누적 할인 ' + fmtKrw(e.cumulative) + ' × 100%.' : '누적 할인 ' + fmtKrw(e.cumulative) + ' × 남은 ' + e.remaining + '개월 ÷ ' + e.ratioDen + ' = ' + e.ratioPct + '%.')) +
            ' 실제 금액은 통신사 앱 예상 해지금액으로 확인하세요.')
          : '간편 추정에 월 약정 할인액을 입력하면 여기에 표시됩니다.');
      } else {
        setText('penaltyNowLabel', '지금 조건의 예상 할인반환금 — 직접 입력');
        setText('penaltyNowSub', '직접 입력한 위약금 ' + fmtKrw(r.penalty) + '입니다. 통신사 앱의 예상 해지금액 중 할인반환금과 대조하세요. (남은 단말기 할부금은 위약금이 아닙니다)');
      }
    } else {
      setText('penaltyNowLabel', '지금 조건의 예상 할인반환금(위약금)');
      setText('penaltyNow', '—', 'result-amount');
      setText('penaltyNowSub', '‘갈아타기 비교’ 탭에서 현재·갈아탈 월 요금을 입력하면 여기에도 표시됩니다.');
    }

    /* 해지 시점별 참고표 */
    var rows = TS.penaltyRows(term, discForTable);
    var body = rows.map(function (x) {
      var ratioTxt = x.expired ? '만료 0%' : (x.full ? '100%' : x.ratioNum + '/' + x.ratioDen + ' (' + x.ratioPct + '%)');
      return '<tr><td>' + x.used + '개월</td><td>' + fmtInt(x.cumulative) + '원</td><td>' + ratioTxt + '</td><td><b>' + fmtInt(x.penalty) + '원</b></td></tr>';
    }).join('');
    setHTML('penaltyTermTable', '<table class="data-table data-table--cmp"><caption class="sr-only">해지 시점별 예상 할인반환금</caption>' +
      '<thead><tr><th scope="col">사용 개월</th><th scope="col">누적 할인</th><th scope="col">적용 비율</th><th scope="col">예상 할인반환금</th></tr></thead><tbody>' + body + '</tbody></table>');
    setText('penaltyExampleNote', discInput > 0
      ? ('약정 ' + term + '개월 · 입력한 월 약정 할인액 ' + fmtKrw(discInput) + ' 기준입니다.')
      : ('약정 ' + term + '개월 · 예시 월 약정 할인액 22,250원(요금제 89,000원의 선택약정 25%) 기준입니다. 간편 추정에 월 약정 할인액을 넣으면 내 금액으로 바뀝니다.'));
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || TS.calc(calcInput());
    if (!r.ok) return '현재 월 통신 요금과 갈아탈 월 요금을 입력하면 요약이 여기에 표시됩니다.';
    var lines = [];
    lines.push('📱 통신비 갈아타기 계산 (' + (CFG.verifiedAt || '2026-12-30') + ' 기준)');
    lines.push('· 현재 월 ' + fmtKrw(r.curMonthly) + ' → 갈아탈 월 ' + fmtKrw(r.newMonthly) + (r.extraMonthly > 0 ? ' (+ 추가 비용 ' + fmtKrw(r.extraMonthly) + ')' : ''));
    lines.push('· 월 실제 절약액: ' + fmtSigned(r.monthlyNet) + (r.monthlyNet > 0 ? ' (매달 ' + fmtKrw(r.monthlyNet) + ' 절약)' : ''));
    lines.push('· 초기 비용 ' + fmtKrw(r.upfront) + ' (위약금 ' + fmtKrw(r.penalty) + ' + 유심·가입비 ' + fmtKrw(r.simFee) + ') → 본전 회수 ' + beText(r) + (r.monthlyNet > 0 && r.upfront > 0 ? ' (' + beSubText(r) + ')' : ''));
    lines.push('· 12개월 누적: ' + fmtSigned(r.save12) + ' / 24개월 누적: ' + fmtSigned(r.save24));
    lines.push('https://ufssdf987-creator.github.io/telecom-switch/');
    return lines.join('\n');
  }

  function renderBackup(r) {
    if (r.ok) {
      setText('shareAmount', fmtKrw(r.curMonthly) + ' → ' + fmtKrw(r.newMonthly));
      setText('shareSub', '월 실제 절약액 ' + fmtSigned(r.monthlyNet) + ' · 초기 비용 ' + fmtKrw(r.upfront) + ' · 12개월 ' + fmtSigned(r.save12) + ' / 24개월 ' + fmtSigned(r.save24));
      setText('shareNet', fmtSigned(r.monthlyNet), 'is-brand ' + (r.monthlyNet > 0 ? 'is-win' : (r.monthlyNet < 0 ? 'is-loss' : '')));
      setText('shareBe', beText(r), r.monthlyNet > 0 ? 'is-win' : 'is-loss');
      setText('share24', fmtSigned(r.save24), r.save24 > 0 ? 'is-win' : (r.save24 < 0 ? 'is-loss' : ''));
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '현재·갈아탈 월 요금을 입력하면 요약이 여기에 나옵니다.');
      setText('shareNet', '—', 'is-brand');
      setText('shareBe', '—', '');
      setText('share24', '—', '');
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
    downloadFile('telecom-switch-backup-' + stamp + '.json', JSON.stringify(TS.toBackup(state), null, 2), 'application/json');
  }

  function renderAll() {
    var r = TS.calc(calcInput());
    lastCalc = r;
    paintEstimate();
    renderSummary(r);
    renderChart(r);
    renderPenalty(r);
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
      var res = TS.parseBackup(String(reader.result || ''));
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
    applyState(TS.sampleState());
    save();
    renderAll();
    toast('예시: 89,000원 → 25,000원 · 결합 상실 10,000원 · 위약금 200,000원');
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

  /* ── 이벤트 ───────────────────────────────────────────────── */
  function initInputs() {
    var main = $('main');
    if (!main) return;
    main.addEventListener('input', function (e) {
      var id = e.target && e.target.id;
      if (!id || INPUT_IDS.indexOf(id) < 0) return;
      if (id === 'remainMonths' && state.calc.penaltyMode === 'estimate') return; /* 간편 추정에선 비활성 */
      state.calc[id] = pkFormatInput(e.target);
      save();
      renderAll();
    });
    $$('#penaltyModeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.penaltyMode = b.getAttribute('data-mode') === 'estimate' ? 'estimate' : 'direct';
        paintInputs();
        paintChips();
        save();
        renderAll();
      });
    });
    $$('#termChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.term = b.getAttribute('data-term') === '12' ? '12' : '24';
        var used = TS.nonNegInt(state.calc.usedMonths);
        if (used > TS.termOf(state.calc.term)) state.calc.usedMonths = String(TS.termOf(state.calc.term));
        paintInputs();
        paintChips();
        save();
        renderAll();
      });
    });
    var onChips = {
      simChips: 'simOn', deviceChips: 'deviceOn', bundleChips: 'bundleOn'
    };
    Object.keys(onChips).forEach(function (groupId) {
      $$('#' + groupId + ' .chip').forEach(function (b) {
        b.addEventListener('click', function () {
          state.calc[onChips[groupId]] = b.getAttribute('data-on') === 'true';
          paintChips();
          save();
          renderAll();
        });
      });
    });
    $$('#presetChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var amt = b.getAttribute('data-amount');
        state.calc.newMonthly = amt;
        var el = $('newMonthly');
        if (el) el.value = amt;
        paintChips();
        save();
        renderAll();
        toast('참고 예시 ' + fmtInt(amt) + '원을 넣었습니다 — 실제 요금으로 바꿔 보세요');
      });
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
    /* 공통 테마 스크립트(pk-theme)가 data-theme 을 다시 칠할 수 있어 변화를 따라갑니다 */
    try {
      if (window.MutationObserver) {
        new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
    } catch (e) { /* ignore */ }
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
