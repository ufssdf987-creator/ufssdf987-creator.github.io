/*!
 * app.js — 무이자 할부 vs 마이너스통장 일할이자·상환 로드맵 시뮬레이터 화면 (78호 /overdraft-payoff/)
 * 계산은 calc.js(OverdraftPayoff)가 하고, 여기서는 저장·입력·표시·차트를 맡습니다.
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

  var CFG = window.OVERDRAFT_PAYOFF_CONFIG || {};
  var OP = window.OverdraftPayoff;
  if (!OP) return;

  var KEY = CFG.storageKey || 'overdraftPayoff.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['compare', 'payoff', 'backup'];

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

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
  function uid(prefix) { return (prefix || 'r') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function val(n) {
    var v = Number(n);
    return (!isFinite(v) || v === 0) ? '' : String(v);
  }
  function compactKrw(v) {
    var n = Math.round(Number(v) || 0);
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 100000000) return sign + (a / 100000000).toFixed(a % 100000000 === 0 ? 0 : 1) + '억';
    if (a >= 10000) return sign + Math.round(a / 10000) + '만';
    return sign + OP.fmtInt(a);
  }
  function signedInt(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + OP.fmtInt(v);
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankInst() { return { id: uid('i'), name: '', amount: 0, months: 0, remaining: 0 }; }
  function blankDebt() { return { id: uid('d'), name: '', balance: 0, ratePct: 0, minPay: 0 }; }
  function blankState() {
    return {
      v: 1,
      compare: { cash: 0, odBalance: 0, odRatePct: 0, prepayFeePct: 0, installments: [blankInst()] },
      payoff: { extra: 0, debts: [blankDebt()] },
      savedAt: 0
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var s = JSON.parse(raw);
      var base = blankState();
      if (s && s.compare) base.compare = OP.sanitizeCompare(s.compare);
      if (s && s.payoff) base.payoff = OP.sanitizePayoff(s.payoff);
      if (!base.compare.installments.length) base.compare.installments.push(blankInst());
      if (!base.payoff.debts.length) base.payoff.debts.push(blankDebt());
      if (s && s.savedAt) base.savedAt = s.savedAt;
      return base;
    } catch (e) {
      return blankState();
    }
  }
  var state = load();
  var ui = { tab: 'compare', sched: 'avalanche' };
  var stateChanged = false;

  function save(silent) {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { if (!silent) toast('저장 공간이 부족해 저장하지 못했습니다'); }
    var bs = $('backupSaved');
    if (bs) bs.textContent = fmtDateTime(state.savedAt);
  }
  // 초기 로드 상태는 저장하지 않는다(저장 시각 표시 보존)
  function saveIfChanged() {
    if (!stateChanged) { stateChanged = true; }
    save(true);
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

  /* ── 탭 ───────────────────────────────────────────────────── */
  function setTab(tab, focus) {
    if (TABS.indexOf(tab) < 0) tab = 'compare';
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
    try { history.replaceState(null, '', '#' + tab); } catch (e) { /* ignore */ }
    if (tab === 'compare') computeCompare();
    if (tab === 'payoff') computePayoff();
    if (tab === 'backup') { var bs = $('backupSaved'); if (bs) bs.textContent = state.savedAt ? fmtDateTime(state.savedAt) : '—'; }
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

  /* ══════════════════ 1. 할부 vs 마통 ══════════════════ */
  function instRowHtml(it) {
    var p = OP.parseInstallment(it);
    var calc = p.remainingBalance > 0
      ? '<b>' + OP.fmtKrw(p.remainingBalance) + '</b><small>월 ' + OP.fmtKrw(p.monthlyPay) + ' · ' + p.remaining + '회 남음</small>'
      : '<b>—</b><small>' + (p.remaining === 0 ? '잔여 없음' : '금액·회차를 입력하세요') + '</small>';
    return '' +
      '<div class="row-item" data-kind="inst" data-id="' + esc(it.id) + '">' +
        '<div class="row-item__head">' +
          '<input type="text" data-field="name" maxlength="40" placeholder="할부 이름 (예: 가전 무이자 할부)" aria-label="할부 이름" value="' + esc(it.name || '') + '">' +
          '<button type="button" class="row-del" data-action="del" aria-label="할부 삭제">✕</button>' +
        '</div>' +
        '<div class="row-grid row-grid--4">' +
          '<label>총 할부금액<input type="number" inputmode="numeric" min="0" step="1" data-field="amount" placeholder="1800000" value="' + val(it.amount) + '"></label>' +
          '<label>총 개월<input type="number" inputmode="numeric" min="1" step="1" data-field="months" placeholder="6" value="' + val(it.months) + '"></label>' +
          '<label>잔여 회차<input type="number" inputmode="numeric" min="0" step="1" data-field="remaining" placeholder="4" value="' + val(it.remaining) + '"></label>' +
          '<div class="row-calc" data-calc><span>잔여 원금</span>' + calc + '</div>' +
        '</div>' +
      '</div>';
  }

  function renderInstList() {
    var host = $('instList');
    if (!host) return;
    host.innerHTML = state.compare.installments.length
      ? state.compare.installments.map(instRowHtml).join('')
      : '<div class="empty"><b>무이자 할부가 없습니다</b><p>‘+ 할부 추가’를 눌러 잔여 회차가 남은 할부를 넣어 주세요.</p></div>';
  }

  function refreshInstRow(row, it) {
    var p = OP.parseInstallment(it);
    var calc = row.querySelector('[data-calc]');
    if (!calc) return;
    calc.innerHTML = '<span>잔여 원금</span>' + (p.remainingBalance > 0
      ? '<b>' + OP.fmtKrw(p.remainingBalance) + '</b><small>월 ' + OP.fmtKrw(p.monthlyPay) + ' · ' + p.remaining + '회 남음</small>'
      : '<b>—</b><small>' + (p.remaining === 0 ? '잔여 없음' : '금액·회차를 입력하세요') + '</small>');
  }

  function computeCompare() {
    var inp = {
      cash: $('cCash').value, odBalance: $('cOd').value, odRatePct: $('cRate').value, prepayFeePct: $('cFee').value,
      startDate: todayISO(), installments: state.compare.installments
    };
    var r = OP.compareScenarios(inp);
    var rateE = OP.rateE5($('cRate').value);
    $('cDailyNow').textContent = OP.fmtKrw(OP.interestFor(Math.floor(OP.toNum($('cOd').value)), rateE, 1));

    var verdict = $('cmpVerdict'), sub = $('cmpSub'), wl = $('cmpWarnings'), tbl = $('cmpTable');
    if (!r.ok) {
      verdict.textContent = '—';
      verdict.className = 'result-amount';
      sub.textContent = r.errors[0] || '입력값을 확인하세요.';
      ['cAInt', 'cBInt', 'cDiff', 'cFeeOut', 'cDailySave', 'cMonths'].forEach(function (id) { $(id).textContent = '—'; });
      if (wl) { wl.innerHTML = r.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join(''); wl.hidden = !r.errors.length; }
      if (tbl) tbl.innerHTML = '<div class="chart-empty">입력값을 고치면 월별 비교 표가 여기에 나옵니다.</div>';
      return;
    }
    if (r.horizonMonths === 0) {
      verdict.textContent = '—';
      verdict.className = 'result-amount';
      sub.textContent = '잔여 회차가 있는 무이자 할부를 추가하면 지금 선결제(A)와 유지+예치(B)를 비교합니다.';
      ['cAInt', 'cBInt', 'cDiff', 'cFeeOut', 'cDailySave', 'cMonths'].forEach(function (id) { $(id).textContent = '—'; });
      if (wl) { wl.innerHTML = r.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join(''); wl.hidden = !r.warnings.length; }
      if (tbl) tbl.innerHTML = '<div class="chart-empty">할부를 추가하면 월별 잔액·이자 비교 표가 여기에 나옵니다.</div>';
      return;
    }

    if (r.better === 'B') {
      verdict.textContent = '유지+예치가 ' + OP.fmtInt(r.netBenefitB) + '원 유리';
      verdict.className = 'result-amount is-win';
      sub.textContent = '무이자 유지 + 현금 마통 예치(B)가 지금 선결제(A)보다 ' + r.horizonMonths + '개월 동안 총 ' + OP.fmtKrw(r.netBenefitB) +
        ' 유리합니다 · 이자 차이 ' + OP.fmtKrw(Math.abs(r.interestDiff)) + ' · 하루 평균 ' + OP.fmtKrw(r.dailySaving);
    } else if (r.better === 'A') {
      verdict.textContent = '선결제가 ' + OP.fmtInt(-r.netBenefitB) + '원 유리';
      verdict.className = 'result-amount is-win';
      sub.textContent = '지금 전액 선결제(A)가 유지+예치(B)보다 ' + r.horizonMonths + '개월 동안 총 ' + OP.fmtKrw(-r.netBenefitB) +
        ' 유리합니다 · 이자 차이 ' + OP.fmtKrw(Math.abs(r.interestDiff)) + ' · 하루 평균 ' + OP.fmtKrw(r.dailySaving);
    } else {
      verdict.textContent = '차이 없음 (0원)';
      verdict.className = 'result-amount';
      sub.textContent = '두 시나리오의 최종 순부채가 같습니다. 마통 잔액·금리·보유 현금을 확인하세요.';
    }
    $('cAInt').textContent = OP.fmtKrw(r.scenarioA.interestTotal);
    $('cBInt').textContent = OP.fmtKrw(r.scenarioB.interestTotal);
    var diffEl = $('cDiff');
    diffEl.textContent = (r.interestDiff > 0 ? '+' : '') + OP.fmtInt(r.interestDiff) + '원';
    diffEl.className = r.interestDiff > 0 ? 'is-loss' : r.interestDiff < 0 ? 'is-win' : '';
    $('cFeeOut').textContent = OP.fmtKrw(r.prepayFee);
    $('cDailySave').textContent = OP.fmtKrw(r.dailySaving) + '/일';
    $('cMonths').textContent = r.horizonMonths + '개월 (' + r.totalDays + '일)';

    if (wl) {
      wl.innerHTML = r.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      wl.hidden = !r.warnings.length;
    }
    if (tbl) {
      var rows = r.schedule.map(function (s) {
        var cls = s.diffEnd > 0 ? 'is-loss' : s.diffEnd < 0 ? 'is-win' : '';
        return '<tr><td>' + s.month + '월</td><td>' + OP.fmtInt(s.aEnd) + '</td><td>' + OP.fmtInt(s.bEnd) +
          '</td><td>' + OP.fmtInt(s.aInterest) + '</td><td>' + OP.fmtInt(s.bInterest) +
          '</td><td class="' + cls + '">' + signedInt(s.diffEnd) + '</td></tr>';
      }).join('');
      var lastS = r.schedule[r.schedule.length - 1];
      var clsF = lastS.diffEnd > 0 ? 'is-loss' : lastS.diffEnd < 0 ? 'is-win' : '';
      tbl.innerHTML =
        '<table class="data-table cmp-table"><thead><tr>' +
        '<th scope="col">월</th><th scope="col">A 잔액</th><th scope="col">B 잔액</th>' +
        '<th scope="col">A 이자</th><th scope="col">B 이자</th><th scope="col">A−B</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td>합계</td><td>' + OP.fmtInt(r.scenarioA.endBalance) + '</td><td>' + OP.fmtInt(r.scenarioB.endBalance) +
        '</td><td>' + OP.fmtInt(r.scenarioA.interestTotal) + '</td><td>' + OP.fmtInt(r.scenarioB.interestTotal) +
        '</td><td class="' + clsF + '">' + signedInt(lastS.diffEnd) + '</td></tr></tfoot></table>';
    }
  }

  function initCompare() {
    var c = state.compare;
    $('cCash').value = val(c.cash);
    $('cOd').value = val(c.odBalance);
    $('cRate').value = val(c.odRatePct);
    $('cFee').value = val(c.prepayFeePct);
    renderInstList();

    [['cCash', 'cash'], ['cOd', 'odBalance'], ['cRate', 'odRatePct'], ['cFee', 'prepayFeePct']].forEach(function (pair) {
      $(pair[0]).addEventListener('input', function (e) {
        state.compare[pair[1]] = Math.max(0, OP.toNum(e.target.value));
        saveIfChanged();
        computeCompare();
      });
    });

    $('addInstBtn').addEventListener('click', function () {
      if (state.compare.installments.length >= 12) { toast('할부는 12건까지 추가할 수 있습니다'); return; }
      state.compare.installments.push(blankInst());
      saveIfChanged();
      renderInstList();
      computeCompare();
      var rows = $$('#instList .row-item');
      if (rows.length) { var last = rows[rows.length - 1]; var inp = last.querySelector('[data-field="name"]'); if (inp) inp.focus(); }
    });

    var host = $('instList');
    host.addEventListener('input', function (e) {
      var row = e.target.closest ? e.target.closest('.row-item') : null;
      if (!row) return;
      var id = row.getAttribute('data-id');
      var field = e.target.getAttribute('data-field');
      var it = null;
      for (var i = 0; i < state.compare.installments.length; i++) if (state.compare.installments[i].id === id) { it = state.compare.installments[i]; break; }
      if (!it || !field) return;
      if (field === 'name') it.name = e.target.value.slice(0, 40);
      else it[field] = Math.max(0, Math.floor(OP.toNum(e.target.value)));
      refreshInstRow(row, it);
      saveIfChanged();
      computeCompare();
    });
    host.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-action="del"]') : null;
      if (!btn) return;
      var row = btn.closest('.row-item');
      var id = row && row.getAttribute('data-id');
      state.compare.installments = state.compare.installments.filter(function (x) { return x.id !== id; });
      saveIfChanged();
      renderInstList();
      computeCompare();
    });
  }

  /* ══════════════════ 2. 완납 로드맵 ══════════════════ */
  function debtRowHtml(d, idx) {
    return '' +
      '<div class="row-item" data-kind="debt" data-id="' + esc(d.id) + '">' +
        '<div class="row-item__head">' +
          '<input type="text" data-field="name" maxlength="40" placeholder="부채 이름 (예: 마이너스통장)" aria-label="부채 이름" value="' + esc(d.name || '') + '">' +
          '<button type="button" class="row-del" data-action="del" aria-label="부채 삭제">✕</button>' +
        '</div>' +
        '<div class="row-grid row-grid--4">' +
          '<label>잔액<input type="number" inputmode="numeric" min="0" step="1" data-field="balance" placeholder="10000000" value="' + val(d.balance) + '"></label>' +
          '<label>연 금리 (%)<input type="number" inputmode="decimal" min="0" max="100" step="0.01" data-field="ratePct" placeholder="5.5" value="' + val(d.ratePct) + '"></label>' +
          '<label>월 최소 상환액<input type="number" inputmode="numeric" min="0" step="1" data-field="minPay" placeholder="200000" value="' + val(d.minPay) + '"></label>' +
          '<div class="row-calc" data-calc><span>하루 이자</span><b>' + (OP.interestFor(Math.floor(OP.toNum(d.balance)), OP.rateE5(d.ratePct), 1) ? OP.fmtKrw(OP.interestFor(Math.floor(OP.toNum(d.balance)), OP.rateE5(d.ratePct), 1)) : '—') + '</b><small>잔액 × 금리 ÷ 365</small></div>' +
        '</div>' +
      '</div>';
  }

  function renderDebtList() {
    var host = $('debtList');
    if (!host) return;
    host.innerHTML = state.payoff.debts.length
      ? state.payoff.debts.map(debtRowHtml).join('')
      : '<div class="empty"><b>부채가 없습니다</b><p>‘+ 부채 추가’를 눌러 갚을 부채를 넣어 주세요.</p></div>';
  }
  function refreshDebtRow(row, d) {
    var calc = row.querySelector('[data-calc]');
    if (!calc) return;
    var daily = OP.interestFor(Math.floor(OP.toNum(d.balance)), OP.rateE5(d.ratePct), 1);
    calc.innerHTML = '<span>하루 이자</span><b>' + (daily ? OP.fmtKrw(daily) : '—') + '</b><small>잔액 × 금리 ÷ 365</small>';
  }

  function buildPayChart(sn, av) {
    if (!sn || !av || !sn.schedule.length) return '<div class="chart-empty">부채를 입력하면 눈덩이·눈사태 남은 원금 추이를 그려 줍니다.</div>';
    var maxM = Math.max(sn.months, av.months);
    var maxV = Math.max(sn.initialBalance, av.initialBalance, 1);
    var W = 340, H = 190, L = 46, R = 12, T = 14, B = 28;
    var plotW = W - L - R, plotH = H - T - B;
    function x(m) { return maxM <= 1 ? L + plotW / 2 : L + plotW * m / maxM; }
    function y(v) { return T + plotH * (1 - v / maxV); }
    function pathOf(strat) {
      var pts = [[0, strat.initialBalance]];
      strat.schedule.forEach(function (s) { pts.push([s.month, s.balance]); });
      return pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1); }).join(' ');
    }
    var parts = [];
    parts.push('<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="눈덩이와 눈사태 남은 원금 비교">');
    for (var k = 0; k <= 4; k++) {
      var gv = maxV * k / 4;
      var gy = y(gv);
      parts.push('<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="var(--line-soft)" stroke-width="1"/>');
      parts.push('<text x="' + (L - 4) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--muted-2)">' + esc(compactKrw(gv)) + '</text>');
    }
    parts.push('<path d="' + pathOf(sn) + '" fill="none" stroke="var(--coral)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
    parts.push('<path d="' + pathOf(av) + '" fill="none" stroke="var(--brand)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
    // x축 라벨: 0, 가운데, 마지막 달
    var xs = [0];
    if (maxM >= 4) xs.push(Math.round(maxM / 2));
    xs.push(maxM);
    xs.forEach(function (m, idx) {
      var anchor = idx === 0 ? 'start' : idx === xs.length - 1 ? 'end' : 'middle';
      parts.push('<text x="' + x(m).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '" font-size="9" fill="var(--muted-2)">' + (m === 0 ? '지금' : m + '개월') + '</text>');
    });
    parts.push('</svg>');
    return parts.join('');
  }

  function computePayoff() {
    var inp = { startDate: todayISO(), extra: $('pExtra').value, debts: state.payoff.debts };
    var r = OP.payoffPlan(inp);
    var verdict = $('pVerdict'), sub = $('pSub'), wl = $('pWarnings');
    var chart = $('payChart'), order = $('pOrder'), tbl = $('payTable');

    if (!r.ok) {
      verdict.textContent = '—';
      sub.textContent = r.errors[0] || '입력값을 확인하세요.';
      ['pSnow', 'pAval', 'pSaveInt', 'pBudget'].forEach(function (id) { $(id).textContent = '—'; });
      ['pSnowSub', 'pAvalSub', 'pBudgetSub'].forEach(function (id) { $(id).textContent = ''; });
      if (wl) { wl.innerHTML = r.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join(''); wl.hidden = !r.errors.length; }
      if (chart) chart.innerHTML = '<div class="chart-empty">부채를 입력하면 남은 원금 추이를 그려 줍니다.</div>';
      if (order) order.innerHTML = '';
      if (tbl) tbl.innerHTML = '<div class="chart-empty">부채를 입력하면 월별 스케줄이 여기에 나옵니다.</div>';
      return;
    }

    var av = r.avalanche, sn = r.snowball;
    verdict.textContent = av.complete ? av.months + '개월' : '50년 이상';
    verdict.className = 'result-amount';
    var bits = ['총 이자 ' + OP.fmtKrw(av.totalInterest), '총 상환 ' + OP.fmtKrw(av.totalPaid)];
    if (r.diff.interest > 0) bits.push('눈덩이보다 이자 ' + OP.fmtKrw(r.diff.interest) + ' 절약');
    else if (r.diff.interest < 0) bits.push('눈덩이보다 이자 ' + OP.fmtKrw(-r.diff.interest) + ' 더 냄');
    else bits.push('눈덩이와 이자 동일');
    if (r.diff.months !== 0) bits.push((r.diff.months > 0 ? Math.abs(r.diff.months) + '개월 단축' : Math.abs(r.diff.months) + '개월 더 걸림'));
    sub.textContent = bits.join(' · ');

    $('pSnow').textContent = sn.complete ? sn.months + '개월' : '50년 이상';
    $('pSnowSub').textContent = '총 이자 ' + OP.fmtKrw(sn.totalInterest);
    $('pAval').textContent = av.complete ? av.months + '개월' : '50년 이상';
    $('pAvalSub').textContent = '총 이자 ' + OP.fmtKrw(av.totalInterest);
    var saveEl = $('pSaveInt');
    if (r.diff.interest > 0) { saveEl.textContent = OP.fmtKrw(r.diff.interest); saveEl.className = 'is-win'; }
    else if (r.diff.interest < 0) { saveEl.textContent = '눈덩이 ' + OP.fmtKrw(-r.diff.interest) + ' 유리'; saveEl.className = 'is-loss'; }
    else { saveEl.textContent = '0원'; saveEl.className = ''; }
    $('pBudget').textContent = OP.fmtKrw(r.totalBudget);
    $('pBudgetSub').textContent = '최소 합 ' + OP.fmtKrw(r.totalMin) + ' + 추가 ' + OP.fmtKrw(r.extra);

    if (wl) { wl.innerHTML = r.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join(''); wl.hidden = !r.warnings.length; }
    if (chart) chart.innerHTML = buildPayChart(sn, av);

    var cur = ui.sched === 'snowball' ? sn : av;
    if (order) {
      if (!cur.payoffOrder.length) {
        order.innerHTML = '';
      } else {
        order.innerHTML = cur.payoffOrder.map(function (o) {
          var debt = null;
          for (var i = 0; i < state.payoff.debts.length; i++) if (state.payoff.debts[i].id === o.id) { debt = state.payoff.debts[i]; break; }
          var rate = debt && debt.ratePct ? ' · 연 ' + debt.ratePct + '%' : '';
          return '<li><b>' + esc(o.name) + '</b>' + esc(rate) + ' — <span>' + o.month + '개월</span> 후 완납</li>';
        }).join('');
      }
    }
    $$('[data-sched]').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-sched') === ui.sched));
    });
    if (tbl) {
      var rows = cur.schedule.map(function (s) {
        return '<tr><td>' + s.month + '개월</td><td>' + s.days + '일</td><td>' + OP.fmtInt(s.interest) + '</td><td>' + OP.fmtInt(s.payment) + '</td><td><b>' + OP.fmtInt(s.balance) + '</b></td></tr>';
      }).join('');
      tbl.innerHTML =
        '<table class="data-table"><thead><tr><th scope="col">월</th><th scope="col">일수</th><th scope="col">이번 달 이자</th><th scope="col">이번 달 상환</th><th scope="col">남은 원금</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td>합계</td><td>' + cur.schedule.reduce(function (a, s) { return a + s.days; }, 0) + '일</td><td>' + OP.fmtInt(cur.totalInterest) + '</td><td>' + OP.fmtInt(cur.totalPaid) + '</td><td>0</td></tr></tfoot></table>';
    }
  }

  function initPayoff() {
    $('pExtra').value = val(state.payoff.extra);
    renderDebtList();
    $('pExtra').addEventListener('input', function (e) {
      state.payoff.extra = Math.max(0, Math.floor(OP.toNum(e.target.value)));
      saveIfChanged();
      computePayoff();
    });
    $('addDebtBtn').addEventListener('click', function () {
      if (state.payoff.debts.length >= 10) { toast('부채는 10건까지 추가할 수 있습니다'); return; }
      state.payoff.debts.push(blankDebt());
      saveIfChanged();
      renderDebtList();
      computePayoff();
      var rows = $$('#debtList .row-item');
      if (rows.length) { var inp = rows[rows.length - 1].querySelector('[data-field="name"]'); if (inp) inp.focus(); }
    });
    var host = $('debtList');
    host.addEventListener('input', function (e) {
      var row = e.target.closest ? e.target.closest('.row-item') : null;
      if (!row) return;
      var id = row.getAttribute('data-id');
      var field = e.target.getAttribute('data-field');
      var d = null;
      for (var i = 0; i < state.payoff.debts.length; i++) if (state.payoff.debts[i].id === id) { d = state.payoff.debts[i]; break; }
      if (!d || !field) return;
      if (field === 'name') d.name = e.target.value.slice(0, 40);
      else if (field === 'ratePct') d.ratePct = Math.max(0, OP.toNum(e.target.value));
      else d[field] = Math.max(0, Math.floor(OP.toNum(e.target.value)));
      refreshDebtRow(row, d);
      saveIfChanged();
      computePayoff();
    });
    host.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-action="del"]') : null;
      if (!btn) return;
      var row = btn.closest('.row-item');
      var id = row && row.getAttribute('data-id');
      state.payoff.debts = state.payoff.debts.filter(function (x) { return x.id !== id; });
      saveIfChanged();
      renderDebtList();
      computePayoff();
    });
    $('pullOdBtn').addEventListener('click', function () {
      var bal = Math.floor(OP.toNum(state.compare.odBalance));
      var rate = OP.toNum(state.compare.odRatePct);
      if (!(bal > 0)) { toast('먼저 ‘할부 vs 마통’ 탭에 마이너스통장 잔액을 입력하세요'); setTab('compare'); return; }
      var exists = state.payoff.debts.some(function (d) { return d.name === '마이너스통장' && Math.floor(OP.toNum(d.balance)) === bal; });
      if (exists) { toast('같은 마이너스통장이 이미 부채 목록에 있습니다'); return; }
      state.payoff.debts = state.payoff.debts.filter(function (d) { return Math.floor(OP.toNum(d.balance)) > 0 || (d.name && d.name.trim()); });
      if (!state.payoff.debts.length) state.payoff.debts.push({ id: uid('d'), name: '마이너스통장', balance: bal, ratePct: rate, minPay: 0 });
      else state.payoff.debts.unshift({ id: uid('d'), name: '마이너스통장', balance: bal, ratePct: rate, minPay: 0 });
      saveIfChanged();
      renderDebtList();
      computePayoff();
      toast('마이너스통장을 부채로 추가했습니다 — 월 최소 상환액을 넣어 주세요');
    });
    $$('[data-sched]').forEach(function (c) {
      c.addEventListener('click', function () {
        ui.sched = c.getAttribute('data-sched') === 'snowball' ? 'snowball' : 'avalanche';
        computePayoff();
      });
    });
  }

  /* ══════════════════ 3. 백업 ══════════════════ */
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
    var data = OP.toBackup(state);
    downloadFile('overdraft-payoff-' + todayISO() + '.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    toast('JSON 백업을 내려받았습니다');
  }
  function applyState(newState, msg) {
    state.compare = OP.sanitizeCompare(newState.compare);
    state.payoff = OP.sanitizePayoff(newState.payoff);
    if (!state.compare.installments.length) state.compare.installments.push(blankInst());
    if (!state.payoff.debts.length) state.payoff.debts.push(blankDebt());
    save(true);
    syncInputs();
    renderEditors();
    computeCompare();
    computePayoff();
    if (msg) toast(msg);
  }
  function importJSON(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = OP.parseBackup(String(reader.result || ''));
      if (!res.ok) { toast(res.error || '불러오지 못했습니다'); return; }
      if (!confirm('지금 입력값을 불러온 백업으로 바꿉니다. 계속할까요?')) return;
      applyState(res.state, '백업을 불러왔습니다');
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file);
  }
  function loadSample() {
    if (!confirm('지금 입력값을 예시 값(현금 300만 원, 마통 1,000만 원·연 5.5%, 할부 2건, 부채 3건)으로 바꿉니다. 계속할까요?')) return;
    applyState(OP.sampleState(), '예시 값을 불러왔습니다 — 결과 카드와 월별 표를 확인해 보세요');
  }
  function clearAll() {
    if (!confirm('입력값을 모두 초기화할까요? 저장된 값이 사라집니다.')) return;
    var b = blankState();
    state.compare = b.compare;
    state.payoff = b.payoff;
    save(true);
    syncInputs();
    renderEditors();
    computeCompare();
    computePayoff();
    toast('모든 입력값을 초기화했습니다');
  }

  /* ── 공통 ─────────────────────────────────────────────────── */
  function syncInputs() {
    $('cCash').value = val(state.compare.cash);
    $('cOd').value = val(state.compare.odBalance);
    $('cRate').value = val(state.compare.odRatePct);
    $('cFee').value = val(state.compare.prepayFeePct);
    $('pExtra').value = val(state.payoff.extra);
  }
  function renderEditors() { renderInstList(); renderDebtList(); }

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
      navigator.serviceWorker.register('sw.js?v=' + VERSION).catch(function () { /* ignore */ });
    });
  }

  function init() {
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    var bs = $('backupSaved');
    if (bs) bs.textContent = state.savedAt ? fmtDateTime(state.savedAt) : '—';
    initTheme();
    initTabs();
    initCompare();
    initPayoff();
    $('exportJsonBtn').addEventListener('click', exportJSON);
    $('importJsonInput').addEventListener('change', function (e) {
      importJSON(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    $('sampleBtn').addEventListener('click', loadSample);
    $('clearAllBtn').addEventListener('click', clearAll);
    computeCompare();
    computePayoff();
    registerSw();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
