/*!
 * app.js — 2027 실업급여(구직급여) 계산기 화면 (81호 /unemployment-pay/)
 * 계산은 calc.js(UnemploymentPay)가 하고, 여기서는 저장·입력·표시를 맡습니다.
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

  var CFG = window.UNEMPLOYMENT_PAY_CONFIG || {};
  var UP = window.UnemploymentPay;
  if (!UP) return;

  var KEY = CFG.storageKey || 'unemploymentPay.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'compare', 'days', 'backup'];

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
  function fmtInt(n) { return UP.fmtInt(n); }
  function fmtKrw(n) { return UP.fmtKrw(n); }
  function fmtSigned(n) { return UP.fmtSignedKrw(n); }
  function signedWon(v) {
    var n = Math.round(Number(v) || 0);
    if (n > 0) return '+' + fmtInt(n) + '원';
    if (n < 0) return '−' + fmtInt(Math.abs(n)) + '원';
    return '0원';
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() {
    return { v: 1, calc: UP.blankCalc(), savedAt: 0 };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = UP.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return blankState();
    } catch (e) {
      return blankState();
    }
  }
  var state = load();
  var ui = { tab: 'calc' };

  function save() {
    state.savedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(UP.toBackup(state)));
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
  var INPUT_MAP = {
    hours: 'hours', wageMonthly: 'wageMonthly', periodDays: 'periodDays',
    wageDaily: 'wageDaily', age: 'age', insYears: 'years', insMonths: 'months'
  };
  function paintInputs() {
    Object.keys(INPUT_MAP).forEach(function (id) {
      var el = $(id);
      if (el) el.value = state.calc[INPUT_MAP[id]] || '';
    });
    var cb = $('disabled');
    if (cb) cb.checked = !!state.calc.disabled;
  }
  function calcInput() { return UP.toInput(state); }

  var BAND_START = { lt1: ['0', '0'], m1to3: ['1', '0'], m3to5: ['3', '0'], m5to10: ['5', '0'], gte10: ['10', '0'] };

  function paintChips() {
    var c = state.calc;
    $$('#yearChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-year') === c.year));
    });
    var box = $('amendBox');
    if (box) box.hidden = c.year !== '2027';
    $$('#amendChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-amend') === '1') === !!c.amend));
    });
    $$('#modeChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === c.mode));
    });
    var note = $('amendNote');
    if (note) {
      note.textContent = c.amend
        ? '개정안(공고 제2026-446호) 적용 시 — 기초일액 상한 117,614원(10,700원 × 8시간 × 1.374)의 60% = 하루 70,568원. 2026-12-27 기준 공포 전이라 확정 금액이 아닙니다.'
        : '현행 시행령 제68조(대통령령 제36588호) 기준 — 기초일액 상한 113,500원의 60% = 하루 68,100원. 2027년 8시간 하한 68,480원보다 380원 낮아 하한이 우선됩니다.';
    }
  }
  function paintModeFields() {
    var mode = state.calc.mode === 'daily' ? 'daily' : 'monthly';
    var mf = $('wageMonthlyField'), pf = $('periodDaysField'), df = $('wageDailyField');
    if (mf) mf.hidden = mode !== 'monthly';
    if (pf) pf.hidden = mode !== 'monthly';
    if (df) df.hidden = mode !== 'daily';
  }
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
  function paintWarn(id, errors) {
    var el = $(id);
    if (!el) return;
    if (!errors || !errors.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('');
  }
  function paintInsight(id, html) {
    var el = $(id);
    if (!el) return;
    if (!html) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = html;
  }

  function yearLabel(c) {
    if (c.year === 2026) return '2026년 이직 · 1일 구직급여';
    return c.amended ? '2027년 이직 · 개정안 적용 시(공포 전) · 1일 구직급여' : '2027년 이직 · 현행 시행령 · 1일 구직급여';
  }
  function ruleShort(c) {
    if (c.rule === 'min') return (c.inverted ? '하한 우선(역전)' : '하한액 적용');
    if (c.rule === 'max') return '상한액 적용';
    return '60% 적용';
  }
  function ruleSentence(c) {
    if (!c.ok) return '임금을 입력하면 바로 계산됩니다.';
    if (c.rule === 'min' && c.inverted) {
      return '하한액 적용 — ' + c.year + '년 하한 ' + fmtKrw(c.lowLimit) + '이 현행 상한 ' + fmtKrw(c.highLimit) +
        '보다 ' + fmtInt(c.lowLimit - c.highLimit) + '원 높아, 월급과 관계없이 하한 ' + fmtKrw(c.lowLimit) +
        '이 지급됩니다(고용보험법 제46조 제2항).';
    }
    if (c.rule === 'min') {
      return '하한액 적용 — 기초일액의 60%(' + fmtKrw(c.sixty) + ')가 하한 ' + fmtKrw(c.lowLimit) +
        '보다 낮아 하한 ' + fmtKrw(c.lowLimit) + '을 지급합니다.';
    }
    if (c.rule === 'max') {
      return '상한액 적용 — 기초일액 ' + fmtKrw(c.basis) + '이 ' + (c.amended ? '개정안(공포 전) ' : '') + '상한 ' +
        fmtKrw(c.basisCap) + '을 넘어 하루 상한 ' + fmtKrw(c.highLimit) + '이 지급됩니다.';
    }
    return '기초일액 ' + fmtKrw(c.basis) + ' × 60% = ' + fmtKrw(c.sixty) + '. 하한 ' + fmtKrw(c.lowLimit) +
      '과 상한 ' + fmtKrw(c.highLimit) + ' 사이여서 그대로 적용됩니다.';
  }

  /* ── 1. 실업급여 계산 ─────────────────────────────────────── */
  var lastSummary = null;

  function renderCalc() {
    var inp = calcInput();
    var s = UP.summary(inp);
    lastSummary = s;
    var c = s.calc, d = s.daysInfo;

    setText('calcYearLabel', yearLabel(c));
    setText('dailyPay', c.ok ? fmtKrw(c.daily) : '—');
    setText('calcSub', ruleSentence(c));

    setText('totalPay', c.ok && d.ok ? fmtKrw(s.total) : '—', 'is-brand');
    setText('totalPaySub', c.ok && d.ok
      ? ('소정급여일수 ' + d.days + '일 × ' + fmtInt(c.daily) + '원')
      : (d.ok ? '임금 입력 필요' : '나이·피보험기간 입력 필요'));
    setText('month30', c.ok ? fmtKrw(c.thirtyDay) : '—');
    setText('daysOut', d.ok ? UP.fmtDays(d.days) : '—');
    setText('daysOutSub', d.ok ? (d.older ? '50세 이상·장애인' : '50세 미만') + ' · ' + d.bandShort : '별표 1');
    setText('basisOut', c.ok ? fmtKrw(c.basis) : '—');
    setText('lowOut', fmtKrw(c.lowLimit));
    setText('lowOutSub', c.hours + '시간 × 80%' + (c.inverted ? ' · 역전' : ''));
    setText('highOut', fmtKrw(c.highLimit));
    setText('highOutSub', c.amended ? '개정안 · 공포 전' : '기초일액 상한 × 60%');

    /* 인사이트 */
    var parts = [];
    if (c.ok) {
      if (c.year === 2027) {
        if (s.year2026.daily > 0) {
          if (s.delta.daily === 0) {
            parts.push('2026년 이직 기준(하루 ' + fmtKrw(s.year2026.daily) + ')과 하루 금액이 같습니다' +
              (c.hours < 8 ? ' — 하한은 ' + fmtKrw(s.year2026.lowLimit) + ' → ' + fmtKrw(c.lowLimit) + '으로 올랐고, 이 조건은 상한이 적용됩니다.' : '.') +
              ' 2027년 8시간 하한 68,480원은 현행 상한 68,100원보다 380원 높아, 8시간 근무자는 하한이 우선됩니다.');
          } else {
            parts.push('2026년 이직 기준(하루 ' + fmtKrw(s.year2026.daily) + ')보다 하루 <strong>' +
              fmtSigned(s.delta.daily) + '</strong>' +
              (d.ok ? ', ' + d.days + '일 기준 총 <strong>' + fmtSigned(s.delta.total) + '</strong>' : '') + '입니다.');
          }
        }
        if (c.amended) {
          parts.push('개정안(공고 제2026-446호)이 공포·시행되면 상한이 70,568원으로 올라갑니다. 2026-12-27 기준 공포 전이라 확정 금액이 아닙니다.');
        } else if (c.inverted) {
          parts.push('현행 시행령 상한 68,100원보다 하한 68,480원이 380원 높아, 8시간 근무자는 하한이 우선됩니다.' +
            (c.hours < 8 ? ' 지금은 ' + c.hours + '시간이라 하한 ' + fmtKrw(c.lowLimit) + '과 상한 ' + fmtKrw(c.highLimit) + ' 중에서 정해집니다.' : ''));
        }
      } else {
        var c27 = UP.calcCore({ year: '2027', amend: false, hours: inp.hours, mode: inp.mode, wage: inp.wage, periodDays: inp.periodDays });
        if (c27.ok) {
          parts.push('같은 조건으로 2027년 1월 1일 이후 이직하면 하한이 ' + fmtKrw(c.lowLimit) + ' → ' + fmtKrw(c27.lowLimit) +
            ', 1일 구직급여는 <strong>' + fmtKrw(c.daily) + ' → ' + fmtKrw(c27.daily) + '</strong>(' + fmtSigned(c27.daily - c.daily) + ')' +
            (d.ok ? ' · ' + d.days + '일 기준 ' + fmtSigned(c27.daily * d.days - c.daily * d.days) : '') + '이 됩니다.');
        }
      }
    }
    paintInsight('calcInsight', parts.join(' '));
    paintWarn('calcWarnings', s.errors);

    /* 구간 힌트 */
    var hint = $('bandHint');
    if (hint) {
      if (!d.ageBlank && d.ok) {
        hint.innerHTML = '피보험기간 <b>' + d.years + '년 ' + d.months + '개월</b> → ' + esc(d.bandLabel) +
          ' · ' + (d.older ? '50세 이상·장애인' : '50세 미만') + ' → <b>' + d.days + '일</b>';
      } else if (!d.ageBlank) {
        hint.innerHTML = '피보험기간 <b>' + d.years + '년 ' + d.months + '개월</b> → ' + esc(d.bandLabel) +
          ' · ' + (d.older ? '50세 이상·장애인' : '50세 미만') + ' → <b>' + d.days + '일</b>';
      } else if (!(d.years === 0 && d.months === 0 && String(state.calc.years).trim() === '' && String(state.calc.months).trim() === '')) {
        hint.innerHTML = '피보험기간 <b>' + d.years + '년 ' + d.months + '개월</b> → ' + esc(d.bandLabel) + ' (만 나이를 입력하면 일수가 정해집니다)';
      } else {
        hint.textContent = '피보험기간을 입력하면 별표 1 구간이 자동으로 정해집니다.';
      }
    }
  }

  /* ── 2. 2026 vs 2027 비교 ─────────────────────────────────── */
  function cmpTableHTML(cm) {
    var r = {};
    cm.rows.forEach(function (x) { r[x.key] = x; });
    var c = state.calc;
    var selKey = c.year === '2026' ? 'y2026' : (c.amend ? 'y2027a' : 'y2027');
    var daysOk = cm.daysInfo.ok;
    var hasWage = cm.hasWage;

    function ed(key, html) { return '<td' + (key === selKey ? ' class="is-current"' : '') + '>' + html + '</td>'; }
    function lows(key) { return fmtKrw(r[key].lowLimit); }
    function highs(key) { return fmtKrw(r[key].dailyCap); }

    var rows = [];
    rows.push('<tr><td>최저임금 (시간급)</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) { return ed(k, fmtKrw(r[k].minWage)); }).join('') + '</tr>');
    rows.push('<tr><td>하한액 (1일)</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) { return ed(k, '<b>' + lows(k) + '</b>'); }).join('') + '</tr>');
    rows.push('<tr><td>기초일액 상한</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) { return ed(k, fmtKrw(r[k].basisCap)); }).join('') + '</tr>');
    rows.push('<tr><td>상한액 (1일)</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) { return ed(k, '<b>' + highs(k) + '</b>'); }).join('') + '</tr>');
    rows.push('<tr><td>하한 − 상한</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) {
      var v = r[k].lowLimit - r[k].dailyCap;
      var txt = signedWon(v) + (v > 0 ? ' 역전' : '');
      return ed(k, v > 0 ? '<span class="is-loss">' + txt + '</span>' : txt);
    }).join('') + '</tr>');
    rows.push('<tr><td>1일 구직급여</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) {
      return ed(k, hasWage ? '<b>' + fmtKrw(r[k].daily) + '</b>' : '—');
    }).join('') + '</tr>');
    rows.push('<tr><td>30일 환산</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) {
      return ed(k, hasWage ? fmtKrw(r[k].thirtyDay) : '—');
    }).join('') + '</tr>');
    rows.push('<tr><td>소정급여일수</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) {
      return ed(k, daysOk ? UP.fmtDays(cm.days) : '—');
    }).join('') + '</tr>');
    rows.push('<tr><td>총 예상 수령액</td>' + ['y2026', 'y2027', 'y2027a'].map(function (k) {
      return ed(k, hasWage && daysOk ? '<b>' + fmtKrw(r[k].total) + '</b>' : '—');
    }).join('') + '</tr>');

    return '<table class="data-table data-table--cmp">' +
      '<caption class="sr-only">2026년 이직, 2027년 이직 현행 시행령, 2027년 이직 개정안 비교</caption>' +
      '<thead><tr><th scope="col">구분<span class="cell-sub">1일 ' + UP.hoursOf(state.calc.hours) + '시간 기준</span></th>' +
      '<th scope="col">2026년<br>이직</th><th scope="col">2027년<br>현행</th>' +
      '<th scope="col">2027년<br>개정안<span class="cell-sub">공포 전</span></th></tr></thead>' +
      '<tbody>' + rows.join('') + '</tbody></table>';
  }

  function cmpBarsHTML(cm) {
    if (!cm.hasWage) {
      return '<p class="sub" style="margin:0 0 10px">1번 탭에서 임금을 입력하면 세 기준의 1일 구직급여를 막대로 보여줍니다.</p>';
    }
    var max = Math.max(cm.rows[0].daily, cm.rows[1].daily, cm.rows[2].daily, 1);
    return cm.rows.map(function (x) {
      var pct = Math.max(2, Math.round(x.daily * 1000 / max) / 10);
      return '<div class="cmp-bar-row">' +
        '<span class="cmp-bar-label">' + esc(x.short) + '</span>' +
        '<span class="cmp-bar-track"><i style="width:' + pct + '%"></i></span>' +
        '<b class="cmp-bar-val">' + fmtKrw(x.daily) + '</b></div>';
    }).join('');
  }

  function renderCompare() {
    var inp = calcInput();
    var cm = UP.compareAll(inp);
    var r = {};
    cm.rows.forEach(function (x) { r[x.key] = x; });
    var d = cm.daysInfo;

    setHTML('compareTable', cmpTableHTML(cm));
    setHTML('cmpBars', cmpBarsHTML(cm));

    var warns = [];
    if (!cm.hasWage) warns.push('1번 탭에 평균임금을 입력하면 1일 구직급여·총 예상 수령액 비교가 채워집니다.');
    if (!d.ok) warns.push('1번 탭에 만 나이와 피보험기간을 입력하면 소정급여일수와 총액 비교가 채워집니다.');
    paintWarn('compareWarnings', warns);

    var c = state.calc;
    var selKey = c.year === '2026' ? 'y2026' : (c.amend ? 'y2027a' : 'y2027');
    var sel = r[selKey], base = r.y2026, cur = r.y2027, amd = r.y2027a;
    var full = cm.hasWage && d.ok;

    if (!cm.hasWage) {
      setText('cmpLabel', '2027년 현행 − 2026년 · 1일 구직급여 차이');
      setText('cmpDiffTotal', '—');
      setText('cmpSub', '임금과 피보험기간을 입력하면 차이를 계산합니다.');
    } else if (selKey === 'y2026') {
      setText('cmpLabel', '2026년 이직 · 1일 구직급여');
      setText('cmpDiffTotal', fmtKrw(base.daily));
      setText('cmpSub', '2027년 1월 1일 이후 이직하면 하루 ' + fmtKrw(cur.daily) + ' (' + fmtSigned(cur.daily - base.daily) + ')' +
        (d.ok ? ' · ' + d.days + '일 기준 ' + fmtSigned(cur.total - base.total) : '') + '이 됩니다.');
    } else {
      setText('cmpLabel', sel.label + ' − 2026년 이직 · ' + (full ? '총 예상 수령액 차이' : '1일 구직급여 차이'));
      setText('cmpDiffTotal', full ? fmtSigned(sel.total - base.total) : fmtSigned(sel.daily - base.daily));
      setText('cmpSub', '하루 ' + fmtKrw(base.daily) + ' → ' + fmtKrw(sel.daily) + ' (' + fmtSigned(sel.daily - base.daily) + ')' +
        (full ? ' · ' + d.days + '일 기준 ' + fmtKrw(base.total) + ' → ' + fmtKrw(sel.total) : ''));
    }

    setText('cmpDaily26', cm.hasWage ? fmtKrw(base.daily) : '—');
    setText('cmpDaily27', cm.hasWage ? fmtKrw(cur.daily) : '—');
    setText('cmpDaily27a', cm.hasWage ? fmtKrw(amd.daily) : '—');
    setText('cmpTotal26', full ? '총액 ' + fmtKrw(base.total) : '총액 —');
    setText('cmpTotal27', full ? '총액 ' + fmtKrw(cur.total) : '총액 —');
    setText('cmpTotal27a', full ? '공포 전 · 총액 ' + fmtKrw(amd.total) : '공포 전 · 총액 —');

    var ins = [];
    if (cm.hasWage) {
      ins.push('같은 조건에서 2027년 현행은 2026년보다 하루 <strong>' + fmtSigned(cur.daily - base.daily) + '</strong>' +
        (d.ok ? ', ' + d.days + '일 기준 <strong>' + fmtSigned(cur.total - base.total) + '</strong>' : '') + '입니다.');
      if (amd.daily > cur.daily) {
        ins.push('개정안이 공포되면 2027년 상한이 70,568원으로 올라 이 조건은 하루 <strong>' + fmtSigned(amd.daily - cur.daily) + '</strong> 더 받을 수 있습니다(공포 전).');
      } else {
        ins.push('개정안(공포 전)을 적용해도 이 조건은 하한 ' + fmtKrw(cur.lowLimit) + '이 우선이라 하루 금액이 같습니다.');
      }
    }
    ins.push('2027년 1일 8시간 하한 68,480원은 현행 상한 68,100원보다 380원 높습니다. 시행령이 그대로면 8시간 근무자는 하한이 우선됩니다.');
    paintInsight('cmpInsight', ins.join(' '));
  }

  /* ── 3. 소정급여일수 ──────────────────────────────────────── */
  function daysTableHTML(d) {
    var hasPeriod = !(String(state.calc.years).trim() === '' && String(state.calc.months).trim() === '');
    var rows = UP.RULES.bands.map(function (b) {
      var curBand = hasPeriod && d.bandId === b.id;
      var underCls = curBand && !d.older ? ' class="is-current"' : '';
      var overCls = curBand && d.older ? ' class="is-current"' : '';
      return '<tr><td>' + esc(b.label) + (curBand ? ' <span class="flag flag--brass">내 구간</span>' : '') + '</td>' +
        '<td' + underCls + '>' + b.under50 + '일</td>' +
        '<td' + overCls + '>' + b.over50 + '일</td></tr>';
    }).join('');
    return '<table class="data-table data-table--days">' +
      '<caption class="sr-only">고용보험법 별표 1 구직급여의 소정급여일수</caption>' +
      '<thead><tr><th scope="col">피보험기간</th><th scope="col">50세 미만</th><th scope="col">50세 이상 · 장애인</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>';
  }

  function renderDays() {
    var s = lastSummary || UP.summary(calcInput());
    var c = s.calc, d = s.daysInfo;
    setHTML('daysTable', daysTableHTML(d));

    var hasPeriod = !(String(state.calc.years).trim() === '' && String(state.calc.months).trim() === '');
    $$('#bandChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(hasPeriod && d.bandId === b.getAttribute('data-band')));
    });

    var note = $('daysNote');
    if (note) {
      if (d.ok) {
        note.innerHTML = '내 조건: 만 <b>' + d.age + '세</b> · 피보험기간 <b>' + d.years + '년 ' + d.months + '개월</b> → ' +
          esc(d.bandLabel) + ' · ' + (d.older ? '50세 이상·장애인' : '50세 미만') + ' → <b>' + d.days + '일</b>' +
          (c.ok ? ' · ' + fmtKrw(c.daily) + ' × ' + d.days + '일 = <b>' + fmtKrw(s.total) + '</b>' : '');
      } else {
        note.textContent = '나이와 피보험기간을 입력하면 내 칸을 표시합니다. — ' + d.errors.join(' · ');
      }
    }

    setText('daysMain', d.ok ? UP.fmtDays(d.days) : '—');
    setText('daysSub', d.ok
      ? d.bandLabel + ' · ' + (d.older ? '50세 이상·장애인' : '50세 미만') + ' 기준'
      : '이직 당시 만 나이와 피보험기간을 입력하면 정해집니다.');
    setText('daysTotal', d.ok && c.ok ? fmtKrw(s.total) : '—', 'is-brand');
    setText('daysDaily', c.ok ? fmtKrw(c.daily) : '—');
    setText('daysDailySub', c.ok ? yearShort(c) + ' · ' + ruleShort(c) : '1번 탭 기준');
    setText('daysBand', d.ok ? d.bandShort : '—');
    setText('daysBandSub', d.ok ? (d.older ? '50세 이상·장애인' : '50세 미만') : '별표 1');
  }
  function yearShort(c) {
    if (c.year === 2026) return '2026년';
    return c.amended ? '2027 개정안' : '2027 현행';
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var s = lastSummary || UP.summary(calcInput());
    var c = s.calc, d = s.daysInfo;
    if (!c.ok) return '이직 연도와 평균임금을 입력하면 요약이 여기에 표시됩니다.';
    var lines = [];
    lines.push('💼 실업급여(구직급여) 예상 (' + (CFG.verifiedAt || '2026-12-27') + ' 기준)');
    lines.push('· 이직 ' + c.year + '년 · 1일 ' + c.hours + '시간 · ' + (c.amended ? '개정안(공포 전)' : '현행 시행령') + ' · ' + ruleShort(c));
    lines.push('· 1일 구직급여 ' + fmtKrw(c.daily) + ' (하한 ' + fmtKrw(c.lowLimit) + ' · 상한 ' + fmtKrw(c.highLimit) + ')');
    lines.push('· 30일 환산 ' + fmtKrw(c.thirtyDay));
    if (d.ok) {
      lines.push('· 소정급여일수 ' + d.days + '일 (만 ' + d.age + '세 · ' + d.years + '년 ' + d.months + '개월 · ' + d.bandShort + ' · ' + (d.older ? '50세 이상·장애인' : '50세 미만') + ')');
      lines.push('· 총 예상 수령액 ' + fmtKrw(s.total));
      if (s.year2026.daily > 0) lines.push('· 2026년 이직 기준 하루 ' + fmtKrw(s.year2026.daily) + ' · 총 ' + fmtKrw(s.year2026.total) + ' (' + fmtSigned(s.delta.total) + ')');
    } else {
      lines.push('· 소정급여일수 — 만 나이·피보험기간을 입력하면 채워집니다');
    }
    lines.push('https://ufssdf987-creator.github.io/unemployment-pay/');
    return lines.join('\n');
  }

  function renderBackup() {
    var s = lastSummary || UP.summary(calcInput());
    var c = s.calc, d = s.daysInfo;
    if (c.ok) {
      setText('shareAmount', fmtKrw(c.daily));
      setText('shareSub', c.year + '년 이직 · ' + c.hours + '시간 · ' + (c.amended ? '개정안(공포 전)' : '현행 시행령') + ' · ' + ruleShort(c));
      setText('shareTotal', d.ok ? fmtKrw(s.total) : '—', 'is-brand');
      setText('shareDays', d.ok ? '소정급여일수 ' + d.days + '일' : '소정급여일수 —');
      setText('shareMonth', fmtKrw(c.thirtyDay));
      setText('share2026', d.ok ? fmtKrw(s.year2026.total) : fmtKrw(s.year2026.daily));
      setText('share2026Sub', d.ok ? '하루 ' + fmtInt(s.year2026.daily) + '원 기준' : '하루 기준');
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '이직 연도와 임금을 입력하면 요약이 여기에 나옵니다.');
      setText('shareTotal', '—', 'is-brand');
      setText('shareDays', '소정급여일수 —');
      setText('shareMonth', '—');
      setText('share2026', '—');
      setText('share2026Sub', '같은 조건 총액');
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
    var dt = new Date();
    var stamp = dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate());
    downloadFile('unemployment-pay-backup-' + stamp + '.json', JSON.stringify(UP.toBackup(state), null, 2), 'application/json');
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || Date.now();
    paintInputs();
    paintChips();
    paintModeFields();
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = UP.parseBackup(String(reader.result || ''));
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
    applyState(UP.sampleState());
    save();
    renderAll();
    toast('예시 값을 채웠습니다 — 2027년 · 8시간 · 월 300만 원 · 3년 6개월 · 35세');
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
      if (id === 'disabled') {
        state.calc.disabled = !!e.target.checked;
        save();
        renderAll();
        return;
      }
      if (!id || !INPUT_MAP[id]) return;
      state.calc[INPUT_MAP[id]] = pkRawNum(e.target.value);
      save();
      renderAll();
    });
    main.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'disabled') {
        state.calc.disabled = !!e.target.checked;
        save();
        renderAll();
      }
    });

    $$('#yearChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var y = b.getAttribute('data-year') === '2026' ? '2026' : '2027';
        state.calc.year = y;
        if (y === '2026') state.calc.amend = false;
        paintChips();
        save();
        renderAll();
      });
    });
    $$('#amendChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.amend = b.getAttribute('data-amend') === '1' && state.calc.year === '2027';
        paintChips();
        save();
        renderAll();
      });
    });
    $$('#modeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.mode = b.getAttribute('data-mode') === 'daily' ? 'daily' : 'monthly';
        paintChips();
        paintModeFields();
        save();
        renderAll();
      });
    });
    $$('#bandChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var start = BAND_START[b.getAttribute('data-band')] || ['0', '0'];
        state.calc.years = start[0];
        state.calc.months = start[1];
        paintInputs();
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

  function renderAll() {
    renderCalc();
    renderCompare();
    renderDays();
    renderBackup();
  }

  function init() {
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    initTheme();
    initTabs();
    paintInputs();
    paintChips();
    paintModeFields();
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
