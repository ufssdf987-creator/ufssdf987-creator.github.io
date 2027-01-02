/*!
 * app.js — 부업 건보료·연 2,000만 원 소득월액 계산기 화면 (82호 /side-health-insurance/)
 * 계산은 calc.js(SideHealth)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.SIDE_HEALTH_CONFIG || {};
  var SH = window.SideHealth;
  if (!SH) return;

  var KEY = CFG.storageKey || 'sideHealthInsurance.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'compare', 'rates', 'backup'];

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
  function fmtInt(n) { return SH.fmtInt(n); }
  function fmtKrw(n) { return SH.fmtKrw(n); }
  function fmtSigned(n) { return SH.fmtSignedKrw(n); }

  /* 원화 금액 입력칸: 천 단위 콤마 표시 (40,000,000) · 상태에는 콤마 없는 숫자 문자열만 저장 */
  function digitsOf(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }
  function decDigits(s, maxLen) {
    var t = String(s == null ? '' : s).replace(/[^0-9.]/g, '');
    var i = t.indexOf('.');
    if (i >= 0) t = t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '');
    if (maxLen && t.length > maxLen) t = t.slice(0, maxLen);
    return t.replace(/^0+(?=\d)/, '');
  }
  function commaDigits(v) {
    var d = digitsOf(v).replace(/^0+(?=\d)/, '');
    return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  }
  /* 입력칸 값을 콤마 형식으로 다시 쓰고, 캐럿은 '앞의 숫자 개수' 기준으로 유지한다(끝으로 튀지 않게). */
  function formatMoneyInput(el) {
    var oldVal = el.value == null ? '' : String(el.value);
    var caret = null;
    try { if (typeof el.selectionStart === 'number' && document.activeElement === el) caret = el.selectionStart; } catch (e) { /* ignore */ }
    var digitsBefore = caret == null ? null : digitsOf(oldVal.slice(0, caret)).length;
    var digits = digitsOf(oldVal).replace(/^0+(?=\d)/, '');
    var formatted = digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
    if (formatted !== oldVal) {
      el.value = formatted;
      if (caret != null) {
        var pos = 0, seen = 0;
        while (pos < formatted.length && seen < digitsBefore) {
          var ch = formatted.charAt(pos);
          if (ch >= '0' && ch <= '9') seen++;
          pos++;
        }
        try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      }
    }
    return digits;
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() {
    return { v: 1, calc: SH.blankCalc(), savedAt: 0 };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = SH.parseBackup(raw);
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
      localStorage.setItem(KEY, JSON.stringify(SH.toBackup(state)));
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
    sideRevenue: 'sideRevenue', sideIncome: 'sideIncome', interestDividend: 'interestDividend',
    rentEtc: 'rentEtc', pensionOther: 'pensionOther', monthlySide: 'monthlySide',
    expenseAmount: 'expenseAmount', majorExpense: 'majorExpense'
  };
  function paintInputs() {
    Object.keys(INPUT_MAP).forEach(function (id) {
      var el = $(id);
      if (el) el.value = commaDigits(state.calc[INPUT_MAP[id]]);
    });
    var pctEl = $('expensePct');
    if (pctEl) pctEl.value = state.calc.expensePct || '';
    var stdEl = $('standardRatePct');
    if (stdEl) stdEl.value = state.calc.standardRatePct || '';
  }
  function calcInput() { return SH.toInput(state); }

  function paintChips() {
    var c = state.calc;
    $$('#modeChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === c.mode));
    });
    $$('#yearChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-year') === c.year));
    });
    $$('#expenseChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-expense') === c.expenseMode));
    });
    $$('#expUnitChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-exp-unit') === (c.customUnit === 'pct' ? 'pct' : 'won')));
    });
    var note = $('expenseNote');
    if (note) {
      if (c.expenseMode === 'custom') note.textContent = '실제로 쓴 경비를 금액(원) 또는 수입의 경비율(%)로 넣으세요. 5월 신고서의 사업소득금액을 안다면 경비 = 수입 − 소득금액으로 넣으면 됩니다.';
      else if (c.expenseMode === 'simple') note.textContent = '단순경비율 64.1%(수입 4,000만 원 초과분은 초과율 49.7%) — 블로그·유튜브·콘텐츠(940306 1인미디어콘텐츠창작자)와 컴퓨터프로그래머(940909 — 쿠팡파트너스·크몽·파이업 등 인적용역에 주로 쓰는 업종) 기준입니다(국세청 고시 제2026-14호). 작년 수입 3,600만 원 미만일 때만 쓸 수 있어요.';
      else if (c.expenseMode === 'standard') note.textContent = '국세청 경비율 고시에서 내 업종의 기준경비율(%)을 확인해 넣고, 매입·임차·인건비 같은 주요경비(원)를 더하세요.';
      else note.textContent = '기본은 경비 0원 — 번 돈 그대로(수입 = 소득금액)로 최대 보험료를 계산합니다. 실제 쓴 경비를 알면 직접 입력하거나 단순·기준경비율로 바꿔 보세요.';
    }
    var dn = $('dailyNote');
    if (dn) dn.hidden = c.mode !== 'daily';
    var rn = $('regionalNote');
    if (rn) rn.hidden = c.mode !== 'regional';
  }
  function paintModeFields() {
    var c = state.calc;
    var rf = $('sideRevenueField'), df = $('sideIncomeField');
    if (rf) rf.hidden = c.expenseMode === 'direct';
    if (df) df.hidden = c.expenseMode !== 'direct';
    var cp = $('expCustomPanel'); if (cp) cp.hidden = c.expenseMode !== 'custom';
    var sp = $('expStandardPanel'); if (sp) sp.hidden = c.expenseMode !== 'standard';
    var af = $('expAmountField'); if (af) af.hidden = c.customUnit === 'pct';
    var pf = $('expPctField'); if (pf) pf.hidden = c.customUnit !== 'pct';
    var w36 = $('expOver36Warn'); if (w36) w36.hidden = !(SH.toInt(c.sideRevenue) > 36000000);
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

  function modeLabel(mode) {
    if (mode === 'regional') return '지역가입자';
    if (mode === 'daily') return '일용직 본업(직장가입자 기준)';
    return '직장가입자';
  }
  function modeShort(mode) {
    if (mode === 'regional') return '지역가입자';
    if (mode === 'daily') return '일용직';
    return '직장가입자';
  }

  function resultSentence(r) {
    if (!r.ok) return '부업 수입이나 이자·배당 등 소득을 입력하면 바로 계산됩니다.';
    if (r.mode === 'regional') {
      if (r.floored) {
        return '연 반영 소득 ' + fmtKrw(r.external) + ' ÷ 12가 소득월액 하한 28만 원 이하라 월 하한 보험료 20,160원 + 장기요양 ' +
          fmtKrw(r.ltc) + '이 적용됩니다. (재산분 제외)';
      }
      return '연 반영 소득 ' + fmtKrw(r.external) + ' ÷ 12 = 소득월액 ' + fmtKrw(r.monthlyIncome) + ' × 7.19% = 건강보험료 ' +
        fmtKrw(r.health) + ' + 장기요양 ' + fmtKrw(r.ltc) + '. 2,000만 원 문턱 없이 소득 전체에 부과됩니다.';
    }
    if (r.over <= 0) {
      return '보수 외 소득 ' + fmtKrw(r.external) + ' — 기준 2,000만 원보다 ' + fmtKrw(r.room) +
        ' 남습니다. 2,000만 원을 넘는 초과분에만 소득월액보험료가 붙으므로 지금은 0원입니다.';
    }
    return '보수 외 소득 ' + fmtKrw(r.external) + ' − 2,000만 원 = 초과 ' + fmtKrw(r.over) + ' ÷ 12 = 소득월액 ' +
      fmtKrw(r.monthlyIncome) + ' × 7.19% = 건강보험료 ' + fmtKrw(r.health) + ' + 장기요양 ' + fmtKrw(r.ltc) + '.';
  }

  /* ── 1. 건보료 계산 ───────────────────────────────────────── */
  var lastCalc = null;

  function renderCalc() {
    var inp = calcInput();
    var r = SH.calc(inp);
    lastCalc = r;
    var p = r.parts;

    setText('calcLabel', modeLabel(r.mode) + ' · ' + r.year + '년 · ' + (r.mode === 'regional' ? '소득분 월 보험료' : '월 소득월액보험료'));
    setText('monthlyAdd', r.ok ? fmtKrw(r.monthly) : '—');
    setText('calcSub', resultSentence(r));
    var lineEl = $('expenseLine');
    if (lineEl) {
      if (r.ok && p.revenue > 0) {
        lineEl.hidden = false;
        lineEl.innerHTML = '부업 수입 ' + fmtKrw(p.revenue) + ' − 필요경비 ' + fmtKrw(p.expense) + ' <span class="exp-note">(' + esc(p.expenseTag) + ')</span> = <strong>소득금액 ' + fmtKrw(p.businessIncome) + '</strong>';
      } else {
        lineEl.hidden = true;
        lineEl.innerHTML = '';
      }
    }

    setText('annualTotal', r.ok ? fmtKrw(r.annual) : '—', 'is-brand');
    setText('annualTotalSub', r.ok ? '월 ' + fmtInt(r.monthly) + '원 × 12' : '월 보험료 × 12');
    setText('monthlyIncome', r.ok ? fmtKrw(r.monthlyIncome) : '—');
    setText('monthlyIncomeSub', r.mode === 'regional' ? '연 반영 소득 ÷ 12' : '초과분 ÷ 12');
    setText('healthOut', r.ok ? fmtKrw(r.health) : '—');
    setText('healthOutSub', '7.19% · ' + (r.year === '2026' ? '2026' : '2027 동결'));
    setText('ltcOut', r.ok ? fmtKrw(r.ltc) : '—');
    setText('ltcOutSub', '건강보험료의 ' + r.ltcRatioPct + '% (' + r.ltcRatePct + '%)');
    setText('externalOut', r.ok ? fmtKrw(r.external) : '—');
    setText('externalOutSub', r.mode === 'regional' ? '연 반영 소득' : '보수 외 소득 합계');

    if (r.mode === 'regional') {
      setText('thresholdLabel', '소득월액 하한');
      setText('thresholdOut', fmtKrw(280000));
      setText('thresholdSub', r.floored ? '하한 이하 → 20,160원 적용' : '소득월액 28만 원 초과');
    } else {
      setText('thresholdLabel', '2,000만 원 기준');
      setText('thresholdOut', r.over > 0 ? '+' + fmtInt(r.over) + '원 초과' : fmtInt(r.room) + '원 여유');
      setText('thresholdSub', r.over > 0 ? '초과분부터 보험료 부과' : '초과분이 없어 0원');
    }

    /* 인사이트 */
    var parts = [];
    if (r.ok) {
      if (r.mode === 'regional') {
        parts.push('지역가입자는 2,000만 원 문턱 없이 소득월액 전체에 보험료가 붙습니다. 여기에는 소득분만 계산했고 재산(재산세 과세표준·자동차) 보험료는 빠져 있습니다.');
        if (p.financeExcluded) parts.push('이자·배당 ' + fmtKrw(p.finance) + '은 합계 1,000만 원 이하라 반영되지 않았습니다(1,000만 원을 넘으면 전액 반영).');
      } else {
        if (p.financeExcluded) {
          parts.push('이자·배당 ' + fmtKrw(p.finance) + '은 합계 1,000만 원 이하라 아직 보수 외 소득에 합산되지 않았습니다(1,000만 원을 넘으면 전액 합산).');
        }
        if (p.financeIncluded > 0) {
          parts.push('이자·배당 ' + fmtKrw(p.finance) + '은 합계 1,000만 원을 넘어 전액 보수 외 소득에 합산했습니다.');
        }
        if (r.over <= 0) {
          parts.push('2,000만 원까지 <strong>' + fmtKrw(r.room) + '</strong> 남습니다. 초과분에만 소득월액보험료가 붙으므로 지금은 0원입니다.');
        } else {
          var cm = SH.compareYears(inp);
          parts.push('초과분 ' + fmtKrw(r.over) + ' ÷ 12 = 소득월액 ' + fmtKrw(r.monthlyIncome) + ' → 건강보험료 ' + fmtKrw(r.health) +
            ' + 장기요양 ' + fmtKrw(r.ltc) + ' = <strong>월 ' + fmtKrw(r.monthly) + ' · 연 ' + fmtKrw(r.annual) + '</strong>.');
          if (cm.y2026.ok) {
            parts.push('2026년 기준(월 ' + fmtKrw(cm.y2026.monthly) + ')보다 월 <strong>' + fmtSigned(cm.deltaMonthly) +
              '</strong>, 연 <strong>' + fmtSigned(cm.deltaAnnual) + '</strong> 늘어난 금액입니다(2027년 장기요양 요율 인상분).');
          }
        }
        if (r.mode === 'daily') {
          parts.push('일용직 본업은 일용근로소득(분리과세)이라 5월 종소세에 부업 소득과 합산되지 않지만, 건강보험은 세금과 별도로 이 계산처럼 보수 외 소득 2,000만 원 초과분에 소득월액보험료가 붙습니다. 일급 기준 보수월액보험료는 사업장 고지서에 따로 나옵니다.');
        }
        if (r.capped) { var capYear = SH.RULES.years[String(r.year)] || SH.RULES.years['2027']; parts.push('월 보험료 상한 ' + fmtKrw(capYear.premiumMax) + '이 적용되었습니다.'); }
      }
    }
    paintInsight('calcInsight', parts.join(' '));
    paintWarn('calcWarnings', r.errors);
  }

  /* ── 5. 💡 세금 줄이는 방법 — 경비 방식 3가지 비교와 절약액 ── */
  function calcWithExpenseMode(mode) {
    var inp = calcInput();
    inp.expenseMode = mode;
    return SH.calc(inp);
  }

  function renderTip(r) {
    var tbody = $('healthTipTableBody');
    if (!tbody) return;
    var savingEl = $('healthTipSaving');
    if (!r || !r.ok) {
      tbody.innerHTML = '<tr><td colspan="3" class="tip-empty">부업 수입을 입력하면 경비 방식별 보험료를 나란히 비교합니다.</td></tr>';
      if (savingEl) savingEl.textContent = '부업 수입을 넣으면 절약액이 계산돼요';
      return;
    }
    var z = calcWithExpenseMode('zero');
    var si = calcWithExpenseMode('simple');
    var st = calcWithExpenseMode('standard');
    var hasStd = SH.toNum(state.calc.standardRatePct) > 0 || SH.toNum(state.calc.majorExpense) > 0;
    var list = [
      { key: 'zero', label: '경비 0원 (기본)', o: z, ok: z.ok },
      { key: 'standard', label: '기준경비율', o: st, ok: st.ok && hasStd },
      { key: 'simple', label: '단순경비율', o: si, ok: si.ok }
    ];
    tbody.innerHTML = list.map(function (x) {
      var cur = state.calc.expenseMode === x.key;
      var p = x.o.parts || {};
      return '<tr' + (cur ? ' class="is-current"' : '') + '><th scope="row">' + x.label + (cur ? ' <span class="tip-cur">지금</span>' : '') + '</th>' +
        '<td>' + (x.ok ? fmtKrw(p.expense) : '—') + '</td>' +
        '<td>' + (x.ok ? fmtKrw(x.o.annual) : '미입력') + '</td></tr>';
    }).join('');
    if (!savingEl) return;
    var p0 = r.parts || {};
    if (!(p0.revenue > 0)) {
      savingEl.textContent = '부업 수입을 넣으면 절약액이 계산돼요';
      return;
    }
    var save = r.annual - si.annual;
    if (save > 0) savingEl.textContent = '예상 건보료 ' + fmtKrw(save) + ' 절약!';
    else if (state.calc.expenseMode === 'simple') savingEl.textContent = '이미 단순경비율을 적용 중이에요';
    else if (save < 0) savingEl.textContent = '지금 입력한 경비가 단순경비율보다 커서 더 아끼고 있어요';
    else savingEl.textContent = '단순경비율과 같은 보험료예요';
  }

  /* ── 2. 월 80만 원 오해 바로잡기 ──────────────────────────── */
  function renderCompare() {
    var p = SH.platformCompare(calcInput());
    var has = p.ok;
    var rate = p.year === '2026' ? '3.3%' : '2.2%';
    var workerStatus, bizStatus, verdict, workerPrem, bizInfo, insight;

    /* 선택한 과세 연도에 맞춰 표·라벨·예시 문장을 바꿉니다. */
    setText('cmpHeadBiz1', rate + ' 사업소득 (블로그·쿠파스·크몽·파이업)');
    setText('cmpHeadBiz2', rate + ' 사업소득 (블로그·쿠파스·크몽·파이업)');
    setText('cmpRule1', '사업소득 원천징수 ' + rate + (p.year === '2026' ? '(2026년 귀속)' : '(2027년 지급분)') + ' + 5월 종합소득세');
    setText('cmpRule2', '사업소득 원천징수 ' + rate + (p.year === '2026' ? '(2026년 귀속)' : '(2027년 지급분)') + ' + 5월 종합소득세');
    setText('bizFlag', p.year === '2026' ? '3.3% 사업소득 (2026년 귀속)' : '2.2% 사업소득 (2027년~)');
    var ex = $('exampleWithhold');
    if (ex) {
      ex.textContent = p.year === '2026'
        ? '2026년 귀속 인적용역 사업소득(3.3%)은 99,000원을 원천징수해 2,901,000원이 들어옵니다(2027년 지급분 2.2%라면 66,000원 원천징수·2,934,000원)'
        : '2027년 지급분 인적용역 사업소득(2.2%)은 66,000원을 원천징수해 2,934,000원이 들어옵니다(2026년까지 3.3%라면 99,000원 원천징수·2,901,000원)';
    }

    if (!has) {
      workerStatus = '월 수입 입력';
      bizStatus = '월 수입 입력';
      verdict = '월 부업 수입을 입력하면 80만 원 기준 적용 여부와 원천징수·보험료를 바로 비교합니다.';
      workerPrem = '—';
      bizInfo = '—';
    } else {
      workerStatus = p.applied ? '고용보험 적용 대상 (월 80만 원 이상)' : '적용 제외 (월 80만 원 미만)';
      bizStatus = '80만 원 기준 없음 · 고용보험 없음';
      if (p.applied) {
        verdict = '월 ' + fmtKrw(p.monthly) + '이면 — 배달·대리·퀵 같은 노무제공자는 고용보험 적용 대상이고, ' +
          '블로그·쿠팡파트너스·크몽·파이업 같은 ' + rate + ' 사업소득은 80만 원 기준과 무관합니다. 두 경우 모두 본업 회사에 통보되지 않습니다.';
        workerPrem = '본인 0.8% ' + fmtKrw(p.workerPremium) + ' · 이용사업자 0.8% ' + fmtKrw(p.employerPremium) + ' (합계 월 ' + fmtKrw(p.platformPremium) + ')';
      } else {
        verdict = '월 ' + fmtKrw(p.monthly) + '은 80만 원 미만이라 — 노무제공자도 고용보험 적용 제외이고, ' +
          '사업소득(2027년 지급분부터 2.2%, 2026년까지 3.3%) 역시 80만 원 기준이 아예 없습니다. 두 경우 모두 본업 회사에 통보되지 않습니다.';
        workerPrem = '적용 제외 — 고용보험료 0원 (80만 원까지 ' + fmtKrw(p.shortfall) + ' 남음)';
      }
      bizInfo = (p.year === '2026' ? '3.3%' : '2.2%') + ' 원천징수 ' + fmtKrw(p.withheld) + ' → 세후 ' + fmtKrw(p.netBiz) + ' (5월 종합소득세에서 정산)';
      insight = p.applied
        ? '노무제공자 고용보험은 근로복지공단에 가입·신고하는 제도이고, 이용사업자(플랫폼)가 보험료의 절반을 부담합니다. 본업 사업장에 알리는 절차는 없습니다. ' +
          rate + ' 사업소득은 고용보험이 없고, 국세청이 다음 해 소득 자료를 건강보험공단에 넘겨 보수 외 소득 2,000만 원을 넘을 때만 소득월액보험료가 붙습니다.'
        : '노무제공자 고용보험은 월 평균보수 80만 원 미만이면 적용되지 않습니다. ' + rate + ' 사업소득은 80만 원 기준 없이 ' + rate + '만 원천징수되고 5월 종합소득세로 정산하며, ' +
          '본업 회사에는 통보되지 않습니다.';
    }

    setText('platformVerdict', verdict);
    setText('workerStatus', workerStatus);
    setText('workerPremium', workerPrem);
    setText('bizStatus', bizStatus);
    setText('bizWithhold', bizInfo);
    paintInsight('platformInsight', has ? insight : '');
    paintWarn('platformWarn', has ? [] : ['월 부업 수입(세전)을 입력하세요']);
  }

  /* ── 3. 2026 vs 2027 요율·구간표 ──────────────────────────── */
  function manwon(v) {
    if (v >= 100000000 && v % 100000000 === 0) return (v / 100000000) + '억 원';
    return fmtInt(Math.round(v / 10000)) + '만 원';
  }
  function gridTableHTML(rows) {
    var body = rows.map(function (x) {
      return '<tr>' +
        '<td>' + manwon(x.income) + '</td>' +
        '<td>' + fmtInt(x.monthlyIncome) + '원</td>' +
        '<td>' + fmtInt(x.health) + '원</td>' +
        '<td>' + fmtInt(x.ltc) + '원</td>' +
        '<td><b>' + fmtInt(x.monthly) + '원</b></td>' +
        '</tr>';
    }).join('');
    return '<table class="data-table data-table--grid">' +
      '<caption class="sr-only">보수 외 소득 구간별 소득월액보험료</caption>' +
      '<thead><tr><th scope="col">보수 외 소득</th><th scope="col">소득월액</th>' +
      '<th scope="col">건강보험</th><th scope="col">장기요양</th><th scope="col">월 합계</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table>';
  }

  function renderRates() {
    var rows26 = SH.gridRows('2026');
    var rows27 = SH.gridRows('2027');
    setHTML('grid2026', gridTableHTML(rows26));
    setHTML('grid2027', gridTableHTML(rows27));
    var d3000 = rows27[2].monthly - rows26[2].monthly;
    var d3000y = rows27[2].annual - rows26[2].annual;
    paintInsight('ratesInsight',
      '건강보험료율은 2026·2027년 모두 7.19%로 같고, 장기요양보험료율만 0.9448% → 0.9994%(건강보험료의 13.14% → 13.90%)로 오릅니다. ' +
      '보수 외 소득이 3,000만 원이면 월 67,790원 → <strong>68,245원</strong>(' + fmtSigned(d3000) + '), 연 813,480원 → ' +
      '<strong>818,940원</strong>(' + fmtSigned(d3000y) + ')입니다.');
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || SH.calc(calcInput());
    if (!r.ok) return '부업 수입이나 이자·배당 등 소득을 입력하면 요약이 여기에 표시됩니다.';
    var p = r.parts;
    var lines = [];
    lines.push('🩺 부업 건보료 예상 (' + (CFG.verifiedAt || '2026-12-28') + ' 기준)');
    lines.push('· ' + r.year + '년 · ' + modeLabel(r.mode));
    if (r.mode !== 'regional') {
      lines.push('· 부업 수입 ' + fmtKrw(p.revenue) + ' − 필요경비 ' + fmtKrw(p.expense) + ' (' + p.expenseTag + ') = 소득금액 ' + fmtKrw(p.businessIncome));
      lines.push('· 보수 외 소득 ' + fmtKrw(r.external) + ' (부업 소득금액 ' + fmtKrw(p.businessIncome) +
        (p.financeIncluded > 0 ? ' + 이자·배당 ' + fmtKrw(p.financeIncluded) : '') +
        (p.rentEtc > 0 ? ' + 임대·기타 ' + fmtKrw(p.rentEtc) : '') +
        (p.pensionHalf > 0 ? ' + 연금·근로 50% ' + fmtKrw(p.pensionHalf) : '') + ')');
      if (r.over > 0) {
        lines.push('· 2,000만 원 초과 ' + fmtKrw(r.over) + ' ÷ 12 = 소득월액 ' + fmtKrw(r.monthlyIncome));
        lines.push('· 건강보험료 ' + fmtKrw(r.health) + ' + 장기요양 ' + fmtKrw(r.ltc) + ' = 월 ' + fmtKrw(r.monthly) + ' · 연 ' + fmtKrw(r.annual));
      } else {
        lines.push('· 2,000만 원까지 ' + fmtKrw(r.room) + ' 남음 → 소득월액보험료 0원');
      }
    } else {
      lines.push('· 연 반영 소득 ' + fmtKrw(r.external) + ' · 소득월액 ' + fmtKrw(r.monthlyIncome));
      lines.push('· 건강보험료 ' + fmtKrw(r.health) + ' + 장기요양 ' + fmtKrw(r.ltc) + ' = 월 ' + fmtKrw(r.monthly) + ' · 연 ' + fmtKrw(r.annual) + ' (재산분 제외)');
    }
    var cm = SH.compareYears(calcInput());
    if (r.mode !== 'regional' && r.over > 0 && cm.y2026.ok) {
      lines.push('· 2026년 기준 월 ' + fmtKrw(cm.y2026.monthly) + ' (' + fmtSigned(cm.deltaMonthly) + ' · 연 ' + fmtSigned(cm.deltaAnnual) + ')');
    }
    lines.push('https://ufssdf987-creator.github.io/side-health-insurance/');
    return lines.join('\n');
  }

  function renderBackup() {
    var r = lastCalc || SH.calc(calcInput());
    if (r.ok) {
      setText('shareAmount', fmtKrw(r.monthly));
      setText('shareSub', r.year + '년 · ' + modeLabel(r.mode) + (r.mode === 'regional' ? ' · 소득분' : (r.over > 0 ? ' · 2,000만 원 초과' : ' · 2,000만 원 이하')));
      setText('shareTotal', fmtKrw(r.annual), 'is-brand');
      setText('shareDays', '월 ' + fmtInt(r.monthly) + '원 × 12');
      setText('shareMonth', fmtKrw(r.monthlyIncome));
      var cm = SH.compareYears(calcInput());
      if (r.mode !== 'regional' && r.over > 0 && cm.y2026.ok) {
        setText('share2026', fmtKrw(cm.y2026.monthly));
        setText('share2026Sub', '2027 대비 ' + fmtSigned(cm.deltaMonthly));
      } else {
        setText('share2026', '—');
        setText('share2026Sub', r.mode === 'regional' ? '지역가입자' : '초과분 없음');
      }
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '소득을 입력하면 요약이 여기에 나옵니다.');
      setText('shareTotal', '—', 'is-brand');
      setText('shareDays', '월 보험료 × 12');
      setText('shareMonth', '—');
      setText('share2026', '—');
      setText('share2026Sub', '2026년 기준');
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
    downloadFile('side-health-insurance-backup-' + stamp + '.json', JSON.stringify(SH.toBackup(state), null, 2), 'application/json');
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
      var res = SH.parseBackup(String(reader.result || ''));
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
    applyState(SH.sampleState());
    save();
    renderAll();
    toast('예시 값을 채웠습니다 — 2027년 · 직장가입자 · 부업 수입 4,000만 원(단순경비율) · 이자·배당 1,200만 원');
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
      if (!id) return;
      if (id === 'expensePct' || id === 'standardRatePct') {
        var v = decDigits(e.target.value, 6);
        if (e.target.value !== v) e.target.value = v;
        state.calc[id] = v;
        save();
        renderAll();
        return;
      }
      if (!INPUT_MAP[id]) return;
      state.calc[INPUT_MAP[id]] = formatMoneyInput(e.target);
      paintModeFields();
      save();
      renderAll();
    });

    $$('#modeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.getAttribute('data-mode');
        state.calc.mode = (m === 'regional' || m === 'daily') ? m : 'employee';
        paintChips();
        save();
        renderAll();
      });
    });
    $$('#yearChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.year = b.getAttribute('data-year') === '2026' ? '2026' : '2027';
        paintChips();
        save();
        renderAll();
      });
    });
    $$('#expenseChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.getAttribute('data-expense');
        state.calc.expenseMode = (m === 'custom' || m === 'simple' || m === 'standard' || m === 'zero') ? m : 'zero';
        paintChips();
        paintModeFields();
        save();
        renderAll();
      });
    });
    $$('#expUnitChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.customUnit = b.getAttribute('data-exp-unit') === 'pct' ? 'pct' : 'won';
        paintChips();
        paintModeFields();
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
    renderTip(lastCalc);
    renderCompare();
    renderRates();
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
