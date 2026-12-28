/*!
 * app.js — 금융소득종합과세 2,000만 원·배당 세금 계산기 화면 (83호 /dividend-tax-check/)
 * 계산은 calc.js(DividendCheck)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.DIVIDEND_CHECK_CONFIG || {};
  var DC = window.DividendCheck;
  if (!DC) return;

  var KEY = CFG.storageKey || 'dividendTaxCheck.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'detail', 'rates', 'backup'];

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
  function fmtInt(n) { return DC.fmtInt(n); }
  function fmtKrw(n) { return DC.fmtKrw(n); }
  function fmtSigned(n) { return DC.fmtSignedKrw(n); }
  function fmtPct(x, d) { return DC.fmtPct(x, d); }

  /* 원화 금액 입력칸: 천 단위 콤마 표시 (15,000,000) · 상태에는 콤마 없는 숫자 문자열만 저장 */
  function digitsOf(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }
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
    return { v: 1, calc: DC.blankCalc(), savedAt: 0 };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = DC.parseBackup(raw);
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
      localStorage.setItem(KEY, JSON.stringify(DC.toBackup(state)));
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
  var INPUT_MAP = { domestic: 'domestic', foreign: 'foreign', interest: 'interest', otherAmount: 'otherAmount' };
  function paintInputs() {
    Object.keys(INPUT_MAP).forEach(function (id) {
      var el = $(id);
      if (el) el.value = commaDigits(state.calc[INPUT_MAP[id]]);
    });
  }
  function calcInput() { return DC.toInput(state); }

  function paintChips() {
    var c = state.calc;
    $$('#otherChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-other') === c.otherType));
    });
    $$('#healthChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-health') === c.healthStatus));
    });
    var label = $('otherAmountLabel'), sub = $('otherAmountSub');
    if (label) label.innerHTML = c.otherType === 'earned' ? '근로소득 — 연 총급여' : '사업소득 — 연 소득금액';
    if (sub) {
      sub.textContent = c.otherType === 'earned'
        ? '급여명세서·근로소득 원천징수영수증의 연간 총급여. 근로소득공제(소득세법 제47조)와 기본공제 1인(150만 원)만 반영한 간이 계산입니다.'
        : '5월 종합소득세 신고서의 사업소득금액(필요경비 차감 후). 기본공제 1인(150만 원)만 반영한 간이 계산입니다.';
    }
    var hn = $('healthNote');
    if (hn) {
      hn.textContent = c.healthStatus === 'dependent'
        ? '피부양자 — 연 소득 합계 2,000만 원을 넘으면 자격 상실 위험. 재산세 과세표준 5.4억 원 초과~9억 원 이하 구간은 소득 1,000만 원 이하 조건이 붙습니다.'
        : (c.healthStatus === 'employee'
          ? '직장가입자 — 이자·배당은 합계 1,000만 원을 넘으면 전액 보수 외 소득에 합산됩니다. 다른 보수 외 소득과 합쳐 연 2,000만 원을 넘으면 소득월액보험료가 매월 붙습니다.'
          : '지역가입자 — 이자·배당은 합계 1,000만 원을 넘으면 소득월액에 전액 반영됩니다. 2,000만 원 문턱은 없습니다.');
    }
  }
  function paintModeFields() {
    var none = state.calc.otherType === 'none';
    var f = $('otherAmountField');
    if (f) f.hidden = none;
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

  function methodName(m) {
    if (m === 'withheld') return '원천징수로 종결';
    if (m === 'combined') return '① 금융소득 합산 과세';
    return '② 분리 14% + 다른 소득세';
  }

  function verdictSub(r) {
    if (!r.ok) return '국내 배당·해외 배당·예적금 이자를 입력하면 바로 계산됩니다.';
    if (!r.comprehensive) {
      return '합계 ' + fmtKrw(r.parts.total) + ' — 2,000만 원 이하라 금융소득종합과세 대상이 아닙니다. 15.4% 원천징수로 종결되고, 2,000만 원까지 ' + fmtKrw(r.room) + ' 여유가 있습니다.';
    }
    return '합계 ' + fmtKrw(r.parts.total) + ' — 2,000만 원을 ' + fmtKrw(r.over) + ' 초과했습니다. 초과분을 다른 종합소득과 합산해 기본세율(6~45%)로 다시 계산하고, 이미 뗀 15.4% 원천징수와 차액을 5월 종합소득세로 정산합니다.';
  }

  /* ── 1. 배당 세금 계산 ────────────────────────────────────── */
  var lastCalc = null;

  function renderCalc() {
    var r = DC.calc(calcInput());
    lastCalc = r;

    setText('verdictLabel', '금융소득 합계 · 2,000만 원 ' + (r.ok ? (r.comprehensive ? '초과' : '이하') : '기준'));
    setText('finTotal', r.ok ? fmtKrw(r.parts.total) : '—');
    setText('verdictSub', verdictSub(r));

    setText('roomOut', r.comprehensive ? '+' + fmtInt(r.over) + '원 초과' : fmtInt(r.room) + '원 여유');
    setText('roomSub', '기준 2,000만 원');
    setText('withheldOut', r.ok ? fmtKrw(r.withheldTotal) : '—');
    setText('withheldSub', '국내·이자 15.4% · 해외 15%+0.4%');
    setText('burdenOut', r.ok ? fmtKrw(r.burden) : '—', 'is-brand');
    setText('burdenSub', r.ok ? ('지방세 포함 · ' + (r.comprehensive ? methodName(r.method) : '원천징수로 종결')) : '지방세 포함 총부담');
    if (r.ok) {
      if (r.delta > 0) {
        setText('extraOut', '+' + fmtInt(r.delta) + '원', 'is-loss');
        setText('extraSub', '5월 종합소득세 추가 납부');
      } else if (r.delta < 0) {
        setText('extraOut', fmtInt(r.delta) + '원', 'is-win');
        setText('extraSub', '환급 예상');
      } else {
        setText('extraOut', '0원', '');
        setText('extraSub', '추가 납부 없음');
      }
    } else {
      setText('extraOut', '—', '');
      setText('extraSub', '5월 정산 예상');
    }
    setText('effRateOut', r.ok && r.parts.total > 0 ? fmtPct(r.effectiveRate, 2) : '—');
    setText('effRateSub', '금융소득 총부담 ÷ 합계');
    setText('marginalOut', r.ok && r.parts.total > 0 ? fmtPct(r.marginalRate, 1) : '—');
    var marginalSub = '지방세 포함 · 구간';
    if (r.ok && r.parts.total > 0) {
      marginalSub = r.marginalBracket
        ? '지방세 포함 · ' + r.marginalBracket.label + ' 구간(' + r.marginalBracket.ratePct + '%)'
        : '지방세 포함 · 원천징수 14% + 지방세 10%';
    }
    setText('marginalSub', marginalSub);

    /* 인사이트 */
    var ins = [];
    if (r.ok) {
      var h = r.health;
      if (!r.comprehensive) {
        ins.push('2,000만 원 이하라 종합과세 대상이 아닙니다. 금융소득 ' + fmtKrw(r.parts.total) + '에 붙는 세금은 원천징수 ' + fmtKrw(r.withheldTotal) + '으로 끝납니다.');
      } else if (r.delta > 0) {
        ins.push('이미 뗀 원천징수 ' + fmtKrw(r.withheldTotal) + '보다 총부담 ' + fmtKrw(r.burden) + '이 <strong>' + fmtKrw(r.delta) + '</strong> 많아 5월 종합소득세에서 추가로 내게 됩니다. ' +
          '다른 소득이 받는 구간(' + r.bracketLabel + ', ' + r.bracketRate + '%) 위에 금융소득이 얹히기 때문입니다.');
      } else if (r.delta < 0) {
        ins.push('원천징수 ' + fmtKrw(r.withheldTotal) + '보다 총부담 ' + fmtKrw(r.burden) + '이 작아 <strong>' + fmtKrw(r.refund) + '</strong> 환급 예상입니다.');
      } else {
        ins.push('2,000만 원을 넘었지만 비교과세 ①·② 중 큰 금액이 원천징수(15.4%)와 같아 추가 납부가 없습니다. 다른 종합소득(근로·사업)이 있다면 그 소득 위에 얹히며 추가세가 생길 수 있으니 ‘다른 종합소득’을 넣어 확인하세요.');
      }
      if (h.level === 'danger') {
        ins.push('건강보험: 금융소득 ' + fmtKrw(r.parts.total) + '이 2,000만 원을 넘어 ' +
          (h.status === 'dependent' ? '<strong>피부양자 자격 상실 위험</strong>' : '<strong>소득월액보험료 부과 위험</strong>') + '이 있습니다.');
      } else if (h.level === 'caution') {
        ins.push('건강보험: 이자·배당 1,000만 원 초과 — ' +
          (h.status === 'dependent' ? '재산세 과세표준 5.4억 원 초과 구간이면 피부양자 탈락 위험' : '전액 보수 외 소득에 합산됩니다') + '.');
      }
    }
    paintInsight('calcInsight', ins.join(' '));
    paintWarn('calcWarnings', r.errors);

    renderRisk(r);
  }

  /* ── 건강보험 위험 신호 카드 ──────────────────────────────── */
  function renderRisk(r) {
    var card = $('riskCard');
    var h = r.health;
    if (card) card.className = 'signal signal--' + h.level;
    setText('riskLevel', h.level === 'danger' ? '위험' : (h.level === 'caution' ? '주의' : '안전'));

    var title = '', text = '', list = [];
    var total = r.parts.total;
    if (h.code === 'dependent-over') {
      title = '피부양자 자격 상실 위험 — 소득 요건 초과';
      text = '피부양자의 소득 요건은 연 소득 합계 2,000만 원 이하입니다(국민건강보험법 시행규칙 별표 1의2). 금융소득 ' + fmtKrw(total) +
        '은 기준을 ' + fmtKrw(h.over) + ' 넘어, 올해 소득으로는 피부양자 자격을 유지하기 어렵습니다. 탈락하면 지역가입자로 전환되어 소득·재산 기준 보험료가 매월 고지됩니다.';
      list = [
        '소득 합계 2,000만 원 초과 → 소득 요건 탈락',
        '재산 요건(재산세 과세표준 5.4억 원 이하)과 무관하게 소득 요건만으로 탈락',
        '지역가입자 전환 시 소득분 보험료 = 연 소득 ÷ 12 × 7.19% + 재산분',
        '자격 변동은 국민건강보험공단(1577-1000)에서 확인'
      ];
    } else if (h.code === 'dependent-tight') {
      title = '주의 — 소득 요건은 통과, 재산 기준 확인 필요';
      text = '금융소득 ' + fmtKrw(total) + '은 2,000만 원 이하라 소득 요건은 충족합니다. 다만 재산세 과세표준이 5.4억 원을 넘고 9억 원 이하이면 ' +
        '소득 1,000만 원 이하 조건이 붙어, 지금 금액(1,000만 원 초과)이면 탈락할 수 있습니다. 2,000만 원까지 ' + fmtKrw(h.room) + ' 남았습니다.';
      list = [
        '소득 합계 2,000만 원 이하 → 소득 요건 충족',
        '재산세 과세표준 5.4억 원 이하 → 재산 요건 충족',
        '재산세 과세표준 5.4억 초과~9억 이하 → 소득 1,000만 원 이하 조건에 걸려 탈락 위험',
        '사업소득이 있으면 별도 요건(사업자등록 여부 등) 확인'
      ];
    } else if (h.code === 'dependent-safe') {
      title = '안전 — 피부양자 소득 요건 충족';
      text = '금융소득 ' + fmtKrw(total) + '은 2,000만 원까지 ' + fmtKrw(h.room) + ' 남습니다. 재산세 과세표준 5.4억 원 이하이면 소득·재산 요건을 모두 충족합니다.';
      list = [
        '소득 합계 2,000만 원 이하 → 소득 요건 충족',
        '재산세 과세표준 5.4억 원 이하 → 재산 요건 충족',
        '사업소득이 있으면 별도 요건(사업자등록 여부 등) 확인',
        '형제·자매는 재산세 과세표준 1.8억 원 이하'
      ];
    } else if (h.code === 'employee-over') {
      title = '직장가입자 — 보수 외 소득 2,000만 원 초과 → 소득월액보험료';
      text = '이자·배당 ' + fmtKrw(total) + '은 1,000만 원을 넘어 전액 보수 외 소득에 합산됩니다. 다른 보수 외 소득(사업·임대·연금 등)과 합쳐 연 2,000만 원을 초과하면 ' +
        '초과분 ÷ 12 × 7.19% + 장기요양보험료가 매월 소득월액보험료로 붙습니다.';
      list = [
        '이자·배당 합계 1,000만 원 초과 → 전액 보수 외 소득에 합산',
        '보수 외 소득 2,000만 원 초과 → 초과분에 소득월액보험료(본인 전액 부담)',
        '월 보험료는 ‘부업 건보료 계산기’(/side-health-insurance/)에서 계산',
        '본업 회사에는 통보되지 않고 본인에게 고지됩니다'
      ];
    } else if (h.code === 'employee-included') {
      title = '직장가입자 — 이자·배당 1,000만 원 초과 → 전액 보수 외 소득 합산';
      text = '이자·배당 ' + fmtKrw(total) + '은 합계 1,000만 원을 넘어 전액 보수 외 소득에 합산됩니다. 다른 보수 외 소득과 합쳐 연 2,000만 원까지 ' + fmtKrw(h.room) + ' 남았습니다.';
      list = [
        '이자·배당 합계 1,000만 원 초과 → 전액 합산 대상',
        '보수 외 소득 2,000만 원 이하 → 지금은 소득월액보험료 0원',
        '사업·임대·연금 소득이 더하면 2,000만 원을 넘을 수 있음',
        '재산 기준은 직장가입자 소득월액보험료와 무관'
      ];
    } else if (h.code === 'employee-safe') {
      title = '직장가입자 — 이자·배당 1,000만 원 이하 → 보수 외 소득 미반영';
      text = '이자·배당 ' + fmtKrw(total) + '은 합계 1,000만 원 이하라 보수 외 소득에 반영되지 않습니다. 1,000만 원까지 ' + fmtKrw(h.roomTight) + ' 남았습니다.';
      list = [
        '이자·배당 합계 1,000만 원 이하 → 보수 외 소득 미반영',
        '1,000만 원을 넘으면 그해 이자·배당 전액이 합산 대상',
        '다른 보수 외 소득과 합쳐 2,000만 원 초과 시 소득월액보험료',
        '본업 회사에는 통보되지 않음'
      ];
    } else if (h.code === 'regional-included') {
      title = '지역가입자 — 이자·배당 1,000만 원 초과 → 소득월액에 전액 반영';
      text = '지역가입자는 2,000만 원 문턱 없이 소득월액(연 소득 ÷ 12) 전체에 보험료가 붙습니다. 이자·배당 ' + fmtKrw(total) + '이 1,000만 원을 넘어 전액 소득월액에 반영됩니다.';
      list = [
        '이자·배당 합계 1,000만 원 초과 → 전액 소득월액에 반영',
        '지역가입자는 2,000만 원 문턱 없이 소득월액 전체에 부과',
        '월 보험료 = 소득월액 × 7.19% + 장기요양 + 재산분',
        '금융소득 2,000만 원 초과 시 금융소득종합과세 대상'
      ];
    } else {
      title = '지역가입자 — 이자·배당 1,000만 원 이하 → 소득월액 미반영';
      text = '이자·배당 ' + fmtKrw(total) + '은 합계 1,000만 원 이하라 소득월액에 반영되지 않습니다. 1,000만 원까지 ' + fmtKrw(h.roomTight) + ' 남았습니다.';
      list = [
        '이자·배당 합계 1,000만 원 이하 → 소득월액 미반영',
        '1,000만 원을 넘으면 전액 소득월액에 반영',
        '지역가입자는 2,000만 원 문턱 없이 소득월액 전체에 부과',
        '금융소득 2,000만 원 초과 시 금융소득종합과세 대상'
      ];
    }
    setText('riskTitle', title);
    setText('riskText', text);
    setHTML('riskList', list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''));
  }

  /* ── 2. 원천징수 vs 종합과세 상세 ─────────────────────────── */
  var tr = function (label, value, cls) {
    return '<tr><td>' + label + '</td><td' + (cls ? ' class="' + cls + '"' : '') + '>' + value + '</td></tr>';
  };

  function renderDetail() {
    var r = lastCalc || DC.calc(calcInput());
    if (!r.ok) {
      setText('methodLabel', '—');
      setHTML('detailTable', '<p class="sub">금융소득을 입력하면 비교과세 ①·②가 여기에 표시됩니다.</p>');
      setHTML('withheldTable', '<p class="sub">금융소득을 입력하면 원천징수 내역이 여기에 표시됩니다.</p>');
      paintInsight('detailInsight', '');
      return;
    }
    var a = r.assess, o = r.other;
    var mLbl;
    if (!r.comprehensive) mLbl = '2,000만 원 이하 — 원천징수 15.4%로 종결';
    else if (r.method === 'combined') mLbl = '① 금융소득 합산 과세 적용 (① ≥ ②)';
    else mLbl = '② 분리 14% + 다른 소득세가 더 큼 (② ≥ ①)';
    setText('methodLabel', mLbl);

    var html = '<tbody>';
    html += tr('다른 종합소득 과세표준', fmtKrw(o.taxable));
    html += tr('다른 종합소득 산출세액 (국세)', fmtKrw(a.taxOther));
    html += tr('① 금융소득 합산 과세 — 과세표준', fmtKrw(a.base1) + ' <small class="cell-sub">' + (r.comprehensive ? '다른 소득 + 초과분 − 공제' : '대상 아님') + '</small>');
    html += tr('① 산출세액 (국세)', fmtKrw(a.tax1) + ' <small class="cell-sub">= 구간세율 + 2,000만 × 14%</small>');
    html += tr('② 분리 14% + 다른 소득세 (국세)', fmtKrw(a.tax2) + ' <small class="cell-sub">= 금융소득 × 14% + 다른 소득세</small>');
    html += tr('<b>적용 산출세액 (국세) — ①·② 중 큰 금액</b>', '<b>' + fmtKrw(a.national) + '</b> <small class="cell-sub">' + methodName(r.method) + ' · ' + (r.method === 'combined' ? r.bracketRate + '% 구간' : (r.method === 'separate' ? '14% 분리' : '14% 원천징수')) + '</small>');
    html += tr('지방소득세 포함 금융소득 총부담', '<b>' + fmtKrw(r.burden) + '</b>');
    html += tr('원천징수 기납부', fmtKrw(r.withheldTotal));
    html += tr('<b>' + (r.delta >= 0 ? '추가 납부' : '환급 예정') + '</b>', '<b class="' + (r.delta > 0 ? 'is-loss' : (r.delta < 0 ? 'is-win' : '')) + '">' + (r.delta === 0 ? '0원' : fmtSigned(r.delta)) + '</b>');
    html += '</tbody>';
    setHTML('detailTable', '<table class="data-table data-table--left"><caption class="sr-only">원천징수 vs 종합과세 비교과세 ①·②</caption><thead><tr><th scope="col">항목</th><th scope="col">금액</th></tr></thead>' + html + '</table>');

    var w = r.withheld;
    var wh = '<tbody>';
    wh += tr('국내 배당 ' + fmtKrw(r.parts.domestic), fmtKrw(w.domestic) + ' <small class="cell-sub">15.4%</small>');
    wh += tr('해외 배당 ' + fmtKrw(r.parts.foreign), fmtKrw(w.foreignUs + w.foreignKr) + ' <small class="cell-sub">미국 15% ' + fmtInt(w.foreignUs) + ' + 차액 0.4% ' + fmtInt(w.foreignKr) + '</small>');
    wh += tr('예적금 이자 ' + fmtKrw(r.parts.interest), fmtKrw(w.interest) + ' <small class="cell-sub">15.4%</small>');
    wh += tr('<b>원천징수 합계</b>', '<b>' + fmtKrw(w.total) + '</b>');
    wh += '</tbody>';
    setHTML('withheldTable', '<table class="data-table data-table--left"><caption class="sr-only">원천징수 내역</caption><thead><tr><th scope="col">소득</th><th scope="col">원천징수</th></tr></thead>' + wh + '</table>');

    var ins;
    if (!r.comprehensive) {
      ins = '금융소득 합계가 2,000만 원 이하이면 소득세법 제14조의 종합과세 대상이 아니어서, 14% + 지방소득세 1.4% = 15.4% 원천징수로 과세가 끝납니다.';
    } else if (r.method === 'combined') {
      ins = '초과분 ' + fmtKrw(r.over) + '을 다른 종합소득에 합산한 ①(' + fmtKrw(a.tax1) + ')이 ②(' + fmtKrw(a.tax2) + ')보다 커서 ①이 적용됩니다. 두 금액 중 큰 금액을 쓰는 것은 15.4%보다 세 부담이 낮아지지 않게 하려는 비교과세(소득세법 제62조)입니다.';
    } else {
      ins = '①(' + fmtKrw(a.tax1) + ')보다 ②(' + fmtKrw(a.tax2) + ')가 커서 ②가 적용됩니다. 금융소득에 붙는 세금은 사실상 15.4%(지방세 포함) 선에서 끝나고, 다른 소득세는 따로 계산됩니다.';
    }
    paintInsight('detailInsight', ins);
  }

  /* ── 3. 세율·기준 표 ──────────────────────────────────────── */
  function renderRates() {
    var rows = DC.RULES.brackets.map(function (b) {
      var label = (b.upTo === Infinity) ? '10억 원 초과' : b.label;
      return '<tr><td>' + esc(label) + '</td><td><b>' + esc(b.rateText) + '</b></td><td>' + fmtInt(b.progressive) + '원</td></tr>';
    }).join('');
    setHTML('bracketTable', '<table class="data-table"><caption class="sr-only">종합소득세 기본세율 8구간</caption>' +
      '<thead><tr><th scope="col">과세표준</th><th scope="col">세율</th><th scope="col">누진공제액</th></tr></thead><tbody>' + rows + '</tbody></table>');

    var ex = DC.examples();
    var exRows = ex.map(function (e) {
      function cell(x) {
        return '<b>' + fmtInt(x.burden) + '원</b><small class="cell-sub">' + (x.delta > 0 ? '추가 ' + fmtInt(x.delta) + '원' : (x.delta < 0 ? '환급 ' + fmtInt(-x.delta) + '원' : '추가 0원')) + ' · ' + methodName(x.method) + '</small>';
      }
      return '<tr><td>' + fmtInt(e.total) + '원</td><td>' + cell(e.none) + '</td><td>' + cell(e.earned) + '</td></tr>';
    }).join('');
    setHTML('exampleTable', '<table class="data-table data-table--cmp"><caption class="sr-only">금융소득 구간별 추가세 예시</caption>' +
      '<thead><tr><th scope="col">금융소득</th><th scope="col">다른 소득 없음</th><th scope="col">연봉 5,000만 원</th></tr></thead><tbody>' + exRows + '</tbody></table>');
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || DC.calc(calcInput());
    if (!r.ok) return '국내 배당·해외 배당·예적금 이자를 입력하면 요약이 여기에 표시됩니다.';
    var lines = [];
    lines.push('💰 금융소득종합과세·배당 세금 (' + (CFG.verifiedAt || '2026-12-28') + ' 기준)');
    lines.push('· 금융소득 합계 ' + fmtKrw(r.parts.total) + ' (국내 배당 ' + fmtKrw(r.parts.domestic) + ' · 해외 배당 ' + fmtKrw(r.parts.foreign) + ' · 예적금 이자 ' + fmtKrw(r.parts.interest) + ')');
    if (r.comprehensive) lines.push('· 2,000만 원 초과 ' + fmtKrw(r.over) + ' → 금융소득종합과세 대상');
    else lines.push('· 2,000만 원 이하 → 종합과세 대상 아님 (2,000만 원까지 ' + fmtKrw(r.room) + ' 여유)');
    if (r.other.type !== 'none') lines.push('· 다른 종합소득: ' + r.other.typeLabel + ' ' + fmtKrw(r.other.amount) + ' → 과세표준 ' + fmtKrw(r.other.taxable));
    lines.push('· 원천징수 15.4% ' + fmtKrw(r.withheldTotal) + ' · 지방세 포함 총부담 ' + fmtKrw(r.burden) + ' (' + methodName(r.method) + ')');
    lines.push('· ' + (r.delta > 0 ? '추가 납부 ' + fmtKrw(r.delta) : (r.delta < 0 ? '환급 예상 ' + fmtKrw(-r.delta) : '추가 납부 0원')) + ' · 실효세율 ' + fmtPct(r.effectiveRate, 2));
    lines.push('· 건강보험(' + r.health.statusLabel + '): ' + (r.health.level === 'danger' ? '위험' : (r.health.level === 'caution' ? '주의' : '안전')));
    lines.push('https://ufssdf987-creator.github.io/dividend-tax-check/');
    return lines.join('\n');
  }

  function renderBackup() {
    var r = lastCalc || DC.calc(calcInput());
    if (r.ok) {
      setText('shareAmount', fmtKrw(r.parts.total));
      setText('shareSub', r.comprehensive ? ('2,000만 원 초과 ' + fmtKrw(r.over) + ' — 금융소득종합과세 대상') : ('2,000만 원 이하 — ' + fmtKrw(r.room) + ' 여유 · 종합과세 대상 아님'));
      setText('shareTotal', fmtKrw(r.burden), 'is-brand');
      setText('shareDays', '원천징수 ' + fmtKrw(r.withheldTotal));
      setText('shareMonth', r.delta === 0 ? '0원' : fmtSigned(r.delta));
      setText('shareRoom', r.comprehensive ? '+' + fmtInt(r.over) + '원' : fmtInt(r.room) + '원');
      setText('shareRoomSub', r.comprehensive ? '2,000만 원 초과' : '2,000만 원까지 여유');
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '금융소득을 입력하면 요약이 여기에 나옵니다.');
      setText('shareTotal', '—', 'is-brand');
      setText('shareDays', '원천징수 —');
      setText('shareMonth', '—');
      setText('shareRoom', '—');
      setText('shareRoomSub', '2,000만 원 기준');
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
    downloadFile('dividend-tax-check-backup-' + stamp + '.json', JSON.stringify(DC.toBackup(state), null, 2), 'application/json');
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
      var res = DC.parseBackup(String(reader.result || ''));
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
    applyState(DC.sampleState());
    save();
    renderAll();
    toast('예시 값을 채웠습니다 — 국내 배당 1,500만 · 해외 배당 500만 · 이자 800만 · 연봉 6,000만');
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
      if (!id || !INPUT_MAP[id]) return;
      state.calc[INPUT_MAP[id]] = formatMoneyInput(e.target);
      save();
      renderAll();
    });

    $$('#otherChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-other');
        state.calc.otherType = (t === 'earned' || t === 'business') ? t : 'none';
        paintChips();
        paintModeFields();
        save();
        renderAll();
      });
    });
    $$('#healthChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var h = b.getAttribute('data-health');
        state.calc.healthStatus = (h === 'employee' || h === 'regional') ? h : 'dependent';
        paintChips();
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
    renderDetail();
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
