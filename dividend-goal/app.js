/*!
 * app.js — 월배당 목표 계산기 화면
 * 계산은 calc.js(window.DivGoalCalc)가 담당하고, 여기서는 입력·렌더만 합니다.
 * 입력값은 브라우저 localStorage 에만 저장됩니다.
 */
(function () {
  'use strict';

  var VERSION = '1.0.0';
  var KEY = 'dividendGoal.v1';
  var C = window.DivGoalCalc;

  var DEFAULTS = {
    targetMonthly: 1000000,
    yieldPct: 3.5,
    invested: 0,
    otherInterest: 0,
    isa: 'general',
    pensionPay: 0,
    highSalary: false,
    ageBand: '55',
    employee: true
  };

  var state = load();

  function $(id) { return document.getElementById(id); }

  function load() {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = DEFAULTS[k]; });
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && typeof raw === 'object') {
        Object.keys(DEFAULTS).forEach(function (k) {
          if (raw[k] !== undefined && raw[k] !== null) out[k] = raw[k];
        });
      }
    } catch (e) { /* 저장값이 깨졌으면 기본값 */ }
    return C ? C.normalize(out) : out;
  }

  var saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 250);
  }

  /* ── 숫자 표시 ───────────────────────────────────────── */
  function comma(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR');
  }
  function won(n) { return comma(n) + '원'; }

  /** 4억 526만 · 1,418만 · 9만 처럼 읽기 좋게 줄인 숫자(단위 없음) */
  function shortNum(n) {
    var v = Math.round(Number(n) || 0);
    if (v >= 100000000) {
      var eok = Math.floor(v / 100000000);
      var man = Math.round((v % 100000000) / 10000);
      return eok + '억' + (man ? ' ' + comma(man) + '만' : '');
    }
    if (v >= 10000) return comma(Math.round(v / 10000)) + '만';
    return comma(v);
  }

  /** 4억 526만원 · 1,418만원 · 12만원 */
  function shortWon(n) { return shortNum(n) + '원'; }

  /** 1,182,000원 → 118만 2,000원 (표 안에서 좁게) */
  function tightWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v >= 10000) {
      var man = Math.floor(v / 10000);
      var rest = v % 10000;
      return comma(man) + '만' + (rest ? ' ' + comma(rest) : '') + '원';
    }
    return comma(v) + '원';
  }

  function pctText(v, digits) {
    if (!isFinite(v)) return '0%';
    var d = typeof digits === 'number' ? digits : 1;
    var mul = Math.pow(10, d);
    var out = (Math.round(v * mul) / mul).toLocaleString('ko-KR', {
      minimumFractionDigits: d, maximumFractionDigits: d
    });
    if (typeof digits !== 'number') out = out.replace(/\.0$/, '');
    return out + '%';
  }

  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function toAmount(v) {
    var d = digits(v).slice(0, 12);
    return d ? Number(d) : 0;
  }

  function toRate(v) {
    var s = String(v == null ? '' : v).replace(/[^0-9.]/g, '');
    var parts = s.split('.');
    if (parts.length > 2) s = parts[0] + '.' + parts.slice(1).join('');
    var n = Number(s);
    if (!isFinite(n)) return 0;
    return Math.min(20, Math.max(0, n));
  }

  /* ── 입력 필드 ↔ 상태 ─────────────────────────────────── */
  var FIELDS = [
    { id: 'goalInput', key: 'targetMonthly', type: 'amount' },
    { id: 'yieldInput', key: 'yieldPct', type: 'rate' },
    { id: 'investInput', key: 'invested', type: 'amount' },
    { id: 'interestInput', key: 'otherInterest', type: 'amount' },
    { id: 'pensionInput', key: 'pensionPay', type: 'amount' }
  ];

  function paintInputs() {
    $('goalInput').value = comma(state.targetMonthly);
    $('yieldInput').value = String(state.yieldPct).replace(/\.0$/, '');
    $('investInput').value = comma(state.invested);
    $('interestInput').value = comma(state.otherInterest);
    $('pensionInput').value = comma(state.pensionPay);
  }

  function markChips(containerId, attr, value, customValue) {
    var box = $(containerId);
    if (!box) return;
    var hit = false;
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      var v = b.getAttribute(attr);
      var on = v !== 'custom' && String(v) === String(value);
      if (on) hit = true;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var custom = box.querySelector('button[data-' + attr.replace('data-', '') + '="custom"]');
    if (custom && !hit) {
      custom.classList.add('is-active');
      custom.setAttribute('aria-pressed', 'true');
    }
    return hit;
  }

  function markSeg(containerId, attr, value) {
    var box = $(containerId);
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
      var on = String(b.getAttribute(attr)) === String(value);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function paintChips() {
    markChips('goalChips', 'data-goal', state.targetMonthly);
    markChips('yieldChips', 'data-yield', state.yieldPct);
    markChips('investChips', 'data-invest', state.invested);
    markChips('pensionChips', 'data-pension', state.pensionPay);
    markSeg('isaSeg', 'data-isa', state.isa);
    markSeg('salarySeg', 'data-salary', state.highSalary ? 'high' : 'low');
    markSeg('ageSeg', 'data-age', state.ageBand);
    markSeg('employeeSeg', 'data-employee', state.employee ? 'true' : 'false');
  }

  /* ── 렌더: 히어로 ────────────────────────────────────── */
  function renderHero(p) {
    var need = p.need;
    $('heroLabel').textContent = '목표 세후 월배당 ' + shortWon(p.input.targetMonthly)
      + ' · 배당률 ' + pctText(p.input.yieldPct);
    $('heroNum').innerHTML = comma(need.investment) + '<small>원</small>';
    $('heroSub').innerHTML = '이만큼 투자하면 <b>세후 월 ' + won(p.input.targetMonthly)
      + '</b> · 연 ' + won(p.input.targetMonthly * 12) + '을 받습니다.';

    $('flowGross').textContent = won(need.grossMonthly);
    $('flowTax').textContent = '−' + won(need.grossMonthly - p.input.targetMonthly);
    $('flowNet').textContent = won(p.input.targetMonthly);

    $('statGrossYear').textContent = won(need.grossAnnual);
    $('statTaxYear').textContent = won(need.tax);
    $('statNetYear').textContent = won(need.targetAnnualNet);
    var netYield = need.investment > 0 ? (need.targetAnnualNet / need.investment * 100) : 0;
    $('statNetYield').innerHTML = pctText(netYield, 2)
      + ' <span style="font-size:10.5px;color:var(--muted)">(세전 ' + pctText(p.input.yieldPct) + ')</span>';
  }

  /* ── 렌더: 지금 투자금 ───────────────────────────────── */
  function renderNow(p) {
    var card = $('nowCard');
    card.hidden = !p.hasNow;
    if (!p.hasNow) return;

    $('nowBadge').textContent = '목표 대비 ' + pctText(p.achievement);
    $('nowNetMonthly').textContent = won(p.now.netMonthly);
    $('nowRemain').textContent = p.remain > 0 ? won(p.remain) : '목표 달성';

    var pct = Math.min(100, p.achievement);
    $('nowPctText').textContent = pctText(p.achievement);
    var fill = $('nowFill');
    fill.style.width = pct.toFixed(1) + '%';
    fill.classList.toggle('over', p.achievement >= 100);

    var foot = $('nowFoot');
    if (p.achievement >= 100) {
      foot.innerHTML = '<b>목표를 넘었습니다.</b> 지금 배당으로 세후 월 '
        + won(p.now.netMonthly) + ' · 목표보다 월 ' + won(p.now.netMonthly - p.input.targetMonthly) + ' 더 받습니다.';
      return;
    }
    var months = Math.ceil(p.remain / 1000000);
    var y = Math.floor(months / 12);
    var m = months % 12;
    var lead = p.achievement > 0
      ? '목표까지 <b>' + won(p.monthlyGap) + '/월</b>이 모자랍니다. '
      : '';
    foot.innerHTML = lead + '남은 ' + won(p.remain) + '을 매달 100만원씩 모으면 약 '
      + (y ? y + '년 ' : '') + (m ? m + '개월' : (y ? '' : '1개월')) + '이 걸립니다.';
  }

  /* ── 렌더: 절세 비교 ─────────────────────────────────── */
  function renderSaving(p) {
    var w = p.wrapper;
    $('savingGross').textContent = won(p.need.grossAnnual);
    $('savingBadge').textContent = '세전 연배당 ' + shortWon(p.need.grossAnnual) + ' 기준';

    var bestKey = w.best;
    var html = '';

    /* 일반 계좌 */
    html += '<div class="wrap-card">'
      + '<div class="wrap-top">'
      + '<span class="wrap-name">일반 계좌</span>'
      + '<span class="wrap-tax' + (w.general.tax === 0 ? ' is-zero' : '') + '">' + won(w.general.tax)
      + '<small>연 세금 15.4%</small></span>'
      + '</div>'
      + '<div class="wrap-line"><span>세후 연배당</span><b class="mono">' + won(w.general.net) + '</b></div>'
      + '<p class="wrap-note">' + w.general.note + '</p>'
      + '</div>';

    /* ISA */
    var isaTag = bestKey === 'isa' ? '<span class="tag">세금 최소</span>' : '';
    var isaNote = w.isa.note;
    if (w.isa.capped) isaNote += ' · 총 납입한도 1억원을 넘는 ' + won(p.need.investment - 100000000) + '은 일반과세';
    html += '<div class="wrap-card' + (bestKey === 'isa' ? ' is-best' : '') + '">'
      + '<div class="wrap-top">'
      + '<span class="wrap-name">' + w.isa.label + isaTag + '</span>'
      + '<span class="wrap-tax' + (w.isa.tax === 0 ? ' is-zero' : ' is-neutral') + '">' + won(w.isa.tax)
      + '<small>연 세금</small></span>'
      + '</div>'
      + '<div class="wrap-line"><span>세후 연배당</span><b class="mono">' + won(w.isa.net) + '</b></div>'
      + '<div class="wrap-line"><span>일반 계좌보다 세금</span><span class="saved mono">−' + won(w.isa.saved) + '</span></div>'
      + '<p class="wrap-note">' + isaNote + '</p>'
      + '</div>';

    /* 연금저축·IRP */
    var pensionTag = '';
    html += '<div class="wrap-card">'
      + '<div class="wrap-top">'
      + '<span class="wrap-name">연금저축·IRP' + pensionTag + '</span>'
      + '<span class="wrap-tax is-zero">0원<small>올해 세금 · 과세이연</small></span>'
      + '</div>'
      + '<div class="wrap-line"><span>세후 연배당</span><b class="mono">' + won(w.pension.net) + '</b></div>'
      + (w.pension.credit > 0
        ? '<div class="wrap-line"><span>납입 세액공제 (' + w.pension.creditRate + '%, 연 ' + shortWon(w.pension.creditBase) + ')</span>'
          + '<span class="saved mono">+' + won(w.pension.credit) + '</span></div>'
        : '<div class="wrap-line"><span>납입 세액공제</span><span style="color:var(--muted-2);font-weight:700">납입액을 넣으면 계산</span></div>')
      + '<p class="wrap-note">' + w.pension.drawLabel + ' 시 연금소득세 ' + w.pension.drawRate
      + '% · 사적연금 연 1,500만원 초과 시 종합과세</p>'
      + '</div>';

    $('wrapList').innerHTML = html;
  }

  /* ── 렌더: 기준선 ────────────────────────────────────── */
  function renderLimits(p) {
    var f = p.limit.financial;
    var e = p.limit.extra;
    var h = p.limit;

    $('finVal').textContent = shortNum(f.total) + ' / 2,000만원';
    $('finVal').classList.toggle('over', f.over);
    var finFill = $('finFill');
    finFill.style.width = Math.min(100, f.pct).toFixed(1) + '%';
    finFill.classList.toggle('over', f.over);
    $('finFoot').innerHTML = f.over
      ? '기준을 <b>' + won(f.excess) + '</b> 넘었습니다. 다른 소득과 합산해 종합소득세로 다시 계산됩니다.'
      : '2,000만원까지 <b>' + won(f.remain) + '</b> 남았습니다. 원천징수 15.4%로 끝납니다.';

    $('extraVal').textContent = shortNum(e.included) + ' / 2,000만원';
    $('extraVal').classList.toggle('over', e.charged);
    var exFill = $('extraFill');
    exFill.style.width = Math.min(100, e.pct).toFixed(1) + '%';
    exFill.classList.toggle('over', e.charged);

    var foot = $('extraFoot');
    if (!h.employee) {
      foot.innerHTML = '지역가입자·기타는 소득·재산을 기준으로 보험료가 따로 부과됩니다. 위 금액은 직장가입자 기준입니다.';
    } else if (!e.added) {
      foot.innerHTML = '이자·배당이 <b>1,000만원 이하</b>라 보수 외 소득에 합산되지 않습니다.';
    } else if (e.charged) {
      foot.innerHTML = '합산액 ' + won(e.included) + ' 중 <b>' + won(e.excess) + '</b>에 소득월액보험료가 붙습니다.';
    } else {
      foot.innerHTML = '2,000만원까지 <b>' + won(e.remain) + '</b> 남았습니다. 넘으면 건보료가 추가됩니다.';
    }

    var note = $('premiumNote');
    if (e.charged) {
      note.innerHTML = '<b>추가 건보료: 월 ' + won(e.monthly) + ' · 연 ' + won(e.annual) + '</b>'
        + ' (건강보험 ' + won(e.health) + ' + 장기요양 ' + won(e.ltc) + ' / 월)'
        + (e.capped ? ' · 월 상한액 적용' : '');
    } else if (!h.employee) {
      note.textContent = '추가 건보료: 직장가입자 기준 계산입니다.';
    } else {
      note.innerHTML = '<b>추가 건보료 없음</b>'
        + (h.dependent.eligible ? ' · 피부양자 소득 요건(연 2,000만원)도 아직 충족합니다.' : '');
    }
  }

  /* ── 렌더: 목표별 표 ─────────────────────────────────── */
  function renderTable(p) {
    var rows = C.targetTable(p.input.yieldPct);
    $('tableBadge').textContent = '배당률 ' + pctText(p.input.yieldPct);
    $('goalRows').innerHTML = rows.map(function (r) {
      var cur = r.target === p.input.targetMonthly;
      return '<tr' + (cur ? ' class="is-current"' : '') + '>'
        + '<td><strong>' + comma(r.target / 10000) + '만원</strong>'
        + (cur ? ' <span style="font-size:9.5px;color:var(--brand)">지금 목표</span>' : '') + '</td>'
        + '<td class="num"><strong>' + shortWon(r.investment) + '</strong></td>'
        + '<td class="num">' + tightWon(r.monthlyTax) + '</td>'
        + '</tr>';
    }).join('');
  }

  /* ── 렌더 전체 ───────────────────────────────────────── */
  function render() {
    var p = C.plan(state);
    renderHero(p);
    renderNow(p);
    renderSaving(p);
    renderLimits(p);
    renderTable(p);
    paintChips();
  }

  function commit(repaintInputs) {
    state = C.normalize(state);
    if (repaintInputs) paintInputs();
    save();
    render();
  }

  /* ── 이벤트 ─────────────────────────────────────────── */
  function bindAmountField(id, key, extraKey) {
    var el = $(id);
    el.addEventListener('input', function () {
      var v = toAmount(el.value);
      state[key] = v;
      el.value = comma(v);
      commit(false);
    });
    el.addEventListener('blur', function () {
      if (key === 'targetMonthly' && state[key] === 0) { state[key] = DEFAULTS.targetMonthly; commit(true); }
    });
  }

  function bindChips(containerId, attr, key, apply) {
    var box = $(containerId);
    if (!box) return;
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      var v = b.getAttribute(attr);
      if (v === 'custom') {
        var input = $({ 'data-goal': 'goalInput', 'data-yield': 'yieldInput', 'data-invest': 'investInput', 'data-pension': 'pensionInput' }[attr]);
        if (input) { input.focus(); input.select && input.select(); }
        return;
      }
      state[key] = apply ? apply(v) : v;
      commit(true);
    });
  }

  function bindSeg(containerId, attr, key, apply) {
    var box = $(containerId);
    if (!box) return;
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      state[key] = apply ? apply(b.getAttribute(attr)) : b.getAttribute(attr);
      commit(false);
    });
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('is-on'); }, 1800);
  }

  function paintThemeIcon() {
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    $('themeIcon').textContent = light ? '☾' : '☀';
  }

  function boot() {
    paintInputs();
    bindAmountField('goalInput', 'targetMonthly');
    bindAmountField('investInput', 'invested');
    bindAmountField('interestInput', 'otherInterest');
    bindAmountField('pensionInput', 'pensionPay');

    var yEl = $('yieldInput');
    yEl.addEventListener('input', function () {
      var v = toRate(yEl.value);
      state.yieldPct = v;
      commit(false);
    });
    yEl.addEventListener('blur', function () {
      if (state.yieldPct < 0.1) { state.yieldPct = DEFAULTS.yieldPct; commit(true); }
    });

    bindChips('goalChips', 'data-goal', 'targetMonthly', Number);
    bindChips('yieldChips', 'data-yield', 'yieldPct', Number);
    bindChips('investChips', 'data-invest', 'invested', Number);
    bindChips('pensionChips', 'data-pension', 'pensionPay', Number);

    bindSeg('isaSeg', 'data-isa', 'isa');
    bindSeg('ageSeg', 'data-age', 'ageBand');
    bindSeg('salarySeg', 'data-salary', 'highSalary', function (v) { return v === 'high'; });
    bindSeg('employeeSeg', 'data-employee', 'employee', function (v) { return v === 'true'; });

    $('themeBtn').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('pickle-theme', next);
        localStorage.setItem('hub-theme', next);
      } catch (e) { /* 무시 */ }
      paintThemeIcon();
    });

    $('appVersion').textContent = VERSION;
    paintThemeIcon();
    render();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시 실패는 무시 */ });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
