/*!
 * app.js — Compound Interest & FIRE Calculator
 * Math lives in calc.js, settings in config.js.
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

  var C = window.CompoundCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js failed to load.');
    return;
  }

  var STORE_KEY = 'cmp.state.v1';
  var THEME_KEY = 'cmp.theme';
  var TABS = ['grow', 'fire', 'learn'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function usd(n) { return '$' + Math.round(Math.abs(n || 0)).toLocaleString('en-US'); }
  function usdShort(v) {
    var n = Math.abs(v || 0);
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(v, digits) { return (Number(v) || 0).toFixed(digits == null ? 1 : digits) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  var state = {
    tab: 'grow',
    start: 10000,
    monthly: 500,
    annualPct: 7,
    inflationPct: 2.5,
    years: 20,
    spend: 40000,
    withdraw: 4,
    age: 30,
    hasAge: false
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    ['start', 'monthly', 'annualPct', 'inflationPct', 'years', 'spend', 'withdraw', 'age'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v)) state[k] = v;
    });
    state.years = clamp(Math.round(state.years), 1, 50);
    state.annualPct = clamp(state.annualPct, -10, 30);
    state.inflationPct = clamp(state.inflationPct, 0, 15);
    state.withdraw = clamp(state.withdraw, 1, 10);
    state.age = clamp(Math.round(state.age), 16, 90);
    if (typeof raw.hasAge === 'boolean') state.hasAge = raw.hasAge;
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    }, 160);
  }

  var el = {};
  function cacheEls() {
    el.start = $('#inStart');
    el.monthly = $('#inMonthly');
    el.ret = $('#inReturn');
    el.infl = $('#inInflation');
    el.years = $('#inYears');
    el.spend = $('#inSpend');
    el.withdraw = $('#inWithdraw');
    el.age = $('#inAge');
    el.returnBadge = $('#returnBadge');
    el.inflationBadge = $('#inflationBadge');
    el.yearsBadge = $('#yearsBadge');
    el.withdrawBadge = $('#withdrawBadge');
    el.qsFinal = $('#qsFinal');
    el.qsReal = $('#qsReal');
    el.qsGrowth = $('#qsGrowth');
    el.totalLabel = $('#totalLabel');
    el.totalAmount = $('#totalAmount');
    el.totalSub = $('#totalSub');
    el.totalBadge = $('#totalBadge');
    el.breakRows = $('#breakRows');
    el.statContrib = $('#statContrib');
    el.statGrowth = $('#statGrowth');
    el.statRealRate = $('#statRealRate');
    el.statShare = $('#statShare');
    el.insight = $('#insight');
    el.chart = $('#growthChart');
    el.chartNote = $('#chartNote');
    el.yearRows = $('#yearRows');
    el.fireAmount = $('#fireAmount');
    el.fireSub = $('#fireSub');
    el.fireBadge = $('#fireBadge');
    el.fireRows = $('#fireRows');
    el.fireInsight = $('#fireInsight');
    el.statFireYears = $('#statFireYears');
    el.statFireAge = $('#statFireAge');
    el.statFirePot = $('#statFirePot');
    el.statFireGap = $('#statFireGap');
    el.fireGap = $('#fireGap');
    el.rateRows = $('#rateRows');
    el.toast = $('#toast');
    el.footerDisclosure = $('#footerDisclosure');
  }

  function input() {
    return {
      start: state.start,
      monthly: state.monthly,
      annualPct: state.annualPct,
      inflationPct: state.inflationPct,
      years: state.years
    };
  }

  /* ── result card ─────────────────────────────────────── */
  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function renderGrowth(r) {
    var any = state.start > 0 || state.monthly > 0;
    el.qsFinal.textContent = any ? usdShort(r.final) : '—';
    el.qsReal.textContent = any ? usdShort(r.real) : '—';
    el.qsGrowth.textContent = any ? usdShort(r.growth) : '—';
    el.totalAmount.textContent = usd(r.final);
    el.totalLabel.textContent = 'Projected balance in ' + state.years + ' years';
    el.totalSub.textContent = any
      ? usd(r.real) + " in today's money · " + usd(r.contributed) + ' contributed'
      : 'Enter a starting balance or a monthly contribution.';
    el.totalBadge.textContent = !any ? 'No input' : r.growthShare >= 0.6 ? 'Mostly growth' : r.growthShare >= 0.35 ? 'Half growth' : 'Mostly deposits';

    el.breakRows.innerHTML = rows([
      { label: 'Starting balance', value: usd(state.start) },
      { label: 'Monthly contribution', value: usd(state.monthly) + ' × ' + (state.years * 12) + ' months' },
      { label: 'Total contributed', value: usd(r.contributed) },
      { label: 'Growth earned', value: usd(r.growth), note: pct(r.growthShare * 100, 0) + ' of the final balance' },
      { label: 'Balance in ' + state.years + ' years', value: usd(r.final), strong: true },
      { label: "In today's money", value: usd(r.real), note: 'after ' + pct(state.inflationPct) + ' inflation' }
    ]);

    el.statContrib.textContent = usd(r.contributed);
    el.statGrowth.textContent = usd(r.growth);
    el.statRealRate.textContent = pct(r.realRatePct, 2);
    el.statShare.textContent = pct(r.growthShare * 100, 0);

    var yrs = state.years;
    el.insight.textContent = any
      ? 'After ' + yrs + ' years, roughly ' + pct(r.growthShare * 100, 0) + ' of the balance is growth rather than money you put in. In today\'s purchasing power the balance is ' + usd(r.real) + '.'
      : 'Assumes monthly compounding at a constant return, with each contribution made at the end of the month.';
  }

  function renderTable(r) {
    if (!r.rows.length) {
      el.yearRows.innerHTML = '<tr><td colspan="4">No years to show yet.</td></tr>';
      return;
    }
    el.yearRows.innerHTML = r.rows.map(function (row) {
      return '<tr><td>' + row.year + '</td><td>' + usd(row.contributed) + '</td><td>' + usd(row.balance) + '</td><td>' + usd(row.real) + '</td></tr>';
    }).join('');
  }

  /* ── chart (inline SVG, no libraries) ────────────────── */
  function renderChart(r) {
    var svg = el.chart;
    if (!svg) return;
    var W = 340, H = 190, L = 46, R = 8, T = 12, B = 26;
    var rowsArr = r.rows;
    if (!rowsArr.length || (state.start <= 0 && state.monthly <= 0)) {
      svg.innerHTML = '';
      el.chartNote.textContent = 'Chart draws once you enter a starting balance or monthly contribution.';
      return;
    }
    var maxY = Math.max.apply(null, rowsArr.map(function (x) { return Math.max(x.balance, x.real); }));
    maxY = maxY * 1.06 || 1;
    var n = rowsArr.length;
    var x = function (year) { return L + (W - L - R) * (n <= 1 ? 1 : (year - 1) / (n - 1)); };
    var y = function (v) { return T + (H - T - B) * (1 - v / maxY); };

    var grid = '';
    for (var i = 0; i <= 3; i++) {
      var gv = maxY * i / 3;
      var gy = y(gv);
      grid += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="currentColor" stroke-opacity="0.12" stroke-width="1"/>';
      grid += '<text x="' + (L - 5) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="8" fill="currentColor" fill-opacity="0.55">' + usdShort(gv) + '</text>';
    }

    function path(key) {
      return rowsArr.map(function (row, i) {
        return (i ? 'L' : 'M') + x(row.year).toFixed(1) + ' ' + y(row[key]).toFixed(1);
      }).join(' ');
    }

    var nominal = path('balance');
    var real = path('real');
    var area = nominal + ' L' + x(n).toFixed(1) + ' ' + (H - B) + ' L' + x(1).toFixed(1) + ' ' + (H - B) + ' Z';

    var labels = '<text x="' + L + '" y="' + (H - 8) + '" font-size="8" fill="currentColor" fill-opacity="0.55">0</text>' +
      '<text x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end" font-size="8" fill="currentColor" fill-opacity="0.55">' + state.years + ' yr</text>' +
      '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="8" fill="currentColor" fill-opacity="0.55">' + Math.round(state.years / 2) + ' yr</text>';

    svg.innerHTML =
      '<g>' + grid + '</g>' +
      '<path d="' + area + '" fill="var(--brand)" fill-opacity="0.10"/>' +
      '<path d="' + nominal + '" fill="none" stroke="var(--brand)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path d="' + real + '" fill="none" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.8" stroke-dasharray="4 3" stroke-linejoin="round"/>' +
      '<circle cx="' + x(n).toFixed(1) + '" cy="' + y(rowsArr[n - 1].balance).toFixed(1) + '" r="3" fill="var(--brand)"/>' +
      labels;
    el.chartNote.textContent = 'Solid: ' + usd(r.final) + ' nominal. Dashed: ' + usd(r.real) + " in today's dollars.";
  }

  /* ── FIRE tab ────────────────────────────────────────── */
  function renderFire() {
    var target = C.fireNumber(state.spend, state.withdraw);
    el.fireAmount.textContent = usd(target);
    el.fireSub.textContent = state.spend > 0
      ? usd(state.spend) + ' a year ÷ ' + pct(state.withdraw) + ' = ' + usd(target)
      : 'Enter your annual spending.';
    el.fireBadge.textContent = state.spend > 0 ? (target / Math.max(1, state.spend)).toFixed(0) + '× spending' : '—';

    var months = state.spend > 0 ? C.monthsToTarget(input(), target, 70) : null;
    var yearsTo = months == null ? null : months / 12;

    el.fireRows.innerHTML = rows([
      { label: 'Annual spending', value: usd(state.spend) },
      { label: 'Withdrawal rate', value: pct(state.withdraw) },
      { label: 'Multiple of spending', value: state.spend > 0 ? (target / state.spend).toFixed(1) + '×' : '—' },
      { label: 'FIRE number', value: usd(target), strong: true },
      { label: 'Monthly income it covers', value: usd(state.spend / 12) }
    ]);

    el.statFireYears.textContent = yearsTo == null ? (state.spend > 0 ? '70+ yr' : '—') : (yearsTo < 1 ? Math.round(yearsTo * 12) + ' mo' : yearsTo.toFixed(1) + ' yr');
    el.statFireAge.textContent = (yearsTo != null && state.hasAge) ? Math.round(state.age + yearsTo) : '—';
    el.statFirePot.textContent = state.spend > 0 ? usd(target) : '—';
    el.statFireGap.textContent = state.spend > 0 ? usd(Math.max(0, target - state.start)) : '—';

    if (state.spend <= 0) {
      el.fireGap.textContent = 'Enter your annual spending to see how far you are from financial independence.';
      el.fireInsight.textContent = 'With a 4% withdrawal rate your portfolio covers your spending without touching the principal in most historical 30-year periods — but sequence risk is real.';
    } else if (yearsTo == null) {
      el.fireGap.textContent = 'At ' + pct(state.annualPct) + ' a year with ' + usd(state.monthly) + ' a month, the portfolio does not reach ' + usd(target) + ' within 70 years. A higher contribution or a longer horizon closes the gap.';
      el.fireInsight.textContent = 'Small changes compound: each extra $100 a month at 7% adds roughly ' + usd(100 * ((Math.pow(1.07, 20) - 1) / 0.07)) + ' over 20 years.';
    } else {
      var monthlyAtFire = target * (state.withdraw / 100) / 12;
      el.fireGap.textContent = 'You reach ' + usd(target) + ' in about ' + yearsTo.toFixed(1) + ' years' +
        (state.hasAge ? ', around age ' + Math.round(state.age + yearsTo) : '') +
        '. That portfolio supports about ' + usd(monthlyAtFire) + ' a month at a ' + pct(state.withdraw) + ' withdrawal rate.';
      el.fireInsight.textContent = yearsTo <= state.years
        ? 'Your FIRE number arrives before the end of the ' + state.years + '-year projection on the Growth tab — the surplus keeps compounding.'
        : 'The Growth tab projects ' + state.years + ' years; extend the horizon there to see the balance after your FIRE date.';
    }

    el.rateRows.innerHTML = C.rateTable(state.spend).map(function (row) {
      var m = state.spend > 0 ? C.monthsToTarget(input(), row.number, 70) : null;
      var label = state.spend > 0 ? (m == null ? '70+ yr' : (m / 12).toFixed(1) + ' yr') : '—';
      return '<tr><td>' + row.rate.toFixed(1) + '%</td><td>' + row.multiple.toFixed(1) + '×</td><td>' + usd(row.number) + '</td><td>' + label + '</td></tr>';
    }).join('');
  }

  /* ── inputs ──────────────────────────────────────────── */
  function bindNumber(inputEl, key, min, max, isInt) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(inputEl.value));
      if (!isFinite(v)) { state[key] = 0; }
      else {
        v = clamp(v, min, max);
        state[key] = isInt ? Math.round(v) : v;
        if (key === 'age') state.hasAge = true;
      }
      update();
      saveState();
    });
  }

  function fillInputs() {
    el.start.value = state.start || '';
    el.monthly.value = state.monthly || '';
    el.ret.value = state.annualPct;
    el.infl.value = state.inflationPct;
    el.years.value = state.years;
    el.spend.value = state.spend || '';
    el.withdraw.value = state.withdraw;
    el.age.value = state.hasAge ? state.age : '';
    updateBadges();
  }

  function updateBadges() {
    el.returnBadge.textContent = pct(state.annualPct);
    el.inflationBadge.textContent = pct(state.inflationPct);
    el.yearsBadge.textContent = state.years + ' years';
    el.withdrawBadge.textContent = pct(state.withdraw);
  }

  function update() {
    updateBadges();
    var r = C.project(input());
    renderGrowth(r);
    renderTable(r);
    renderChart(r);
    renderFire();
  }

  /* ── tabs, theme, share ──────────────────────────────── */
  function switchTab(name) {
    if (TABS.indexOf(name) < 0) name = 'grow';
    state.tab = name;
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    $$('.panel').forEach(function (p) {
      var on = p.id === 'panel' + name.charAt(0).toUpperCase() + name.slice(1);
      p.classList.toggle('is-active', on);
      p.hidden = !on;
    });
    saveState();
  }

  function initTabs() {
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { switchTab(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var i = TABS.indexOf(t.getAttribute('data-tab'));
        var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        switchTab(next);
        var btn = $('.tab[data-tab="' + next + '"]');
        if (btn) btn.focus();
      });
    });
    switchTab(state.tab);
  }

  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    var icon = $('#themeIcon');
    if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
  }

  function initTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    var btn = $('#themeBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
    });
  }

  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('is-on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2200);
  }

  function shareText(fire) {
    var r = C.project(input());
    if (fire) {
      var target = C.fireNumber(state.spend, state.withdraw);
      var months = C.monthsToTarget(input(), target, 70);
      return ['FIRE number: ' + usd(target) + ' (' + usd(state.spend) + '/yr at ' + pct(state.withdraw) + ')',
        months == null ? 'Not reached within 70 years at current contributions.' : 'Reached in about ' + (months / 12).toFixed(1) + ' years.',
        usd(state.monthly) + '/month at ' + pct(state.annualPct) + ' · starting ' + usd(state.start),
        CFG.siteUrl || location.href].join('\n');
    }
    return ['Compound growth: ' + usd(state.start) + ' + ' + usd(state.monthly) + '/mo at ' + pct(state.annualPct) + ' for ' + state.years + ' years',
      'Balance ' + usd(r.final) + ' · contributed ' + usd(r.contributed) + ' · growth ' + usd(r.growth),
      "In today's money " + usd(r.real) + ' (inflation ' + pct(state.inflationPct) + ')',
      CFG.siteUrl || location.href].join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Copied to clipboard.'); }, function () { legacyCopy(text); });
      return;
    }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('Copied to clipboard.');
    } catch (e) {
      toast('Press and hold the result to copy it.');
    }
  }

  function initShare() {
    var b = $('#shareResult');
    if (b) b.addEventListener('click', function () {
      copyText(shareText(false));
      if (window.gtag) window.gtag('event', 'share_result', { app: 'en-compound' });
    });
    var f = $('#shareFire');
    if (f) f.addEventListener('click', function () { copyText(shareText(true)); });
    var n = $('#shareNative');
    if (n) n.addEventListener('click', function () {
      var text = shareText(false);
      if (navigator.share) {
        navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* cancelled */ });
        if (window.gtag) window.gtag('event', 'share_native', { app: 'en-compound' });
        return;
      }
      copyText(text);
    });
  }

  function initPresets() {
    var ex = $('#fillExample');
    if (ex) ex.addEventListener('click', function () {
      state.start = 10000;
      state.monthly = 500;
      state.years = 20;
      el.start.value = state.start;
      el.monthly.value = state.monthly;
      el.years.value = state.years;
      update();
      saveState();
      toast('Example loaded: $10,000 + $500 a month for 20 years.');
    });
    $$('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = parseFloat(b.getAttribute('data-preset'));
        state.annualPct = v;
        el.ret.value = v;
        update();
        saveState();
        toast('Annual return set to ' + pct(v) + '.');
      });
    });
    $$('[data-years]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = parseInt(b.getAttribute('data-years'), 10);
        state.years = v;
        el.years.value = v;
        update();
        saveState();
      });
    });
    $$('[data-withdraw]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = parseFloat(b.getAttribute('data-withdraw'));
        state.withdraw = v;
        el.withdraw.value = v;
        update();
        saveState();
      });
    });
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (!btn) return;
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return;
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) { toast('Use your browser menu: "Add to Home Screen".'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  function initAds() {
    var ads = CFG.adsense || {};
    var live = [];
    $$('.ad-slot').forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* blocked */ }
      });
    }
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* ignore */ });
      });
    }
  }

  function boot() {
    cacheEls();
    loadState();
    fillInputs();
    bindNumber(el.start, 'start', 0, 100000000, false);
    bindNumber(el.monthly, 'monthly', 0, 100000, false);
    bindNumber(el.ret, 'annualPct', -10, 30, false);
    bindNumber(el.infl, 'inflationPct', 0, 15, false);
    bindNumber(el.spend, 'spend', 0, 10000000, false);
    bindNumber(el.withdraw, 'withdraw', 1, 10, false);
    bindNumber(el.age, 'age', 16, 90, true);
    if (el.years) el.years.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(el.years.value));
      state.years = isFinite(v) ? clamp(Math.round(v), 1, 50) : 20;
      update();
      saveState();
    });
    initTabs();
    initTheme();
    initShare();
    initPresets();
    initAds();
    initInstall();
    initServiceWorker();
    update();
    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
