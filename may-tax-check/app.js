/*!
 * app.js — 5월 종합소득세 합산·절세 시뮬레이터 화면 (79호 /may-tax-check/)
 * 계산은 calc.js(MayTax)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.MAY_TAX_CONFIG || {};
  var MT = window.MayTax;
  if (!MT) return;

  var KEY = CFG.storageKey || 'mayTaxCheck.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'save', 'backup'];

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
  function uid(prefix) { return (prefix || 'i') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function val(n) {
    var v = Number(n);
    return (!isFinite(v) || v === 0) ? '' : String(v);
  }
  /* 원화 금액 입력칸: 천 단위 콤마 표시 (1,000,000) */
  function digitsOf(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }
  function wonVal(n) {
    var v = Math.floor(Number(n));
    if (!isFinite(v) || v <= 0) return '';
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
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
    return digits ? parseInt(digits, 10) : 0;
  }
  function numText(n) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    return String(Math.round(v * 1000) / 1000);
  }
  function compactKrw(v) {
    var n = Math.round(Number(v) || 0);
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 100000000) {
      var eok = Math.floor(a / 100000000);
      var man = Math.round((a % 100000000) / 10000);
      if (man === 10000) { eok += 1; man = 0; }
      return sign + MT.fmtInt(eok) + '억' + (man ? ' ' + MT.fmtInt(man) + '만' : '');
    }
    if (a >= 10000) return sign + MT.fmtInt(Math.round(a / 10000)) + '만';
    return sign + MT.fmtInt(a) + '원';
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankItem(type) {
    return {
      id: uid('i'), name: '', type: type === 'other' ? 'other' : 'biz', revenue: 0,
      withheldPct: type === 'other' ? 8.8 : 3.3, industryId: 'etc', expenseMode: 'zero',
      customUnit: 'won', customAmount: 0, customPct: 0, standardRatePct: 0, majorExpense: 0
    };
  }
  function blankState() {
    return { jobType: 'daily', salary: 0, salaryPrepaid: 0, dependents: 0, items: [blankItem('biz')], savedAt: 0 };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var s = JSON.parse(raw);
      var st = MT.sanitizeState(s);
      st.savedAt = s && s.savedAt ? s.savedAt : 0;
      if (!st.items.length) st.items.push(blankItem('biz'));
      return st;
    } catch (e) {
      return blankState();
    }
  }
  var state = load();
  var ui = { tab: 'calc' };

  function save() {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('저장 공간이 부족해 저장하지 못했습니다'); }
    var bs = $('backupSaved');
    if (bs) bs.textContent = fmtDateTime(state.savedAt);
  }
  // 초기 로드 값(저장 시각)을 덮어쓰지 않기 위해 첫 입력 전에는 저장하지 않는다
  function saveIfChanged() { save(); }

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
    try { history.replaceState(null, '', '#' + tab); } catch (e) { /* ignore */ }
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

  /* ── 본업 유형 ────────────────────────────────────────────── */
  var JOB_NOTE = {
    daily: '<b>일용근로소득은 분리과세</b> — 소득세법 제14조 제3항 제2호에 따라 5월 종합소득세 합산에서 제외됩니다. 일급 15만 원 공제 후 6%×55%(실효 2.7%)로 이미 원천징수되어 끝납니다. 5월에는 <b>부업 소득만</b> 합산해 신고합니다.',
    salary: '<b>근로소득은 회사 연말정산으로 정산</b>됩니다. 5월에는 본업+부업 전체 소득으로 다시 계산하고, <b>연말정산으로 낸 세액을 기납부로 차감</b>합니다. <b>사업소득(3.3% 인적용역·제휴·전자책 등)이 1원이라도 있으면 금액과 무관하게 신고 의무</b>이고, 기타소득은 기타소득금액이 연 300만 원을 넘을 때 종합합산합니다.',
    none: '<b>본업 소득이 없습니다</b> — 부업 소득만으로 종합소득세를 계산합니다. 기본공제(본인 150만 원)와 종합소득자 표준세액공제 7만 원이 적용됩니다.'
  };
  function paintJob() {
    $$('#jobChips .chip').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-job') === state.jobType));
    });
    var note = $('jobNote');
    if (note) note.innerHTML = JOB_NOTE[state.jobType] || JOB_NOTE.daily;
    var sf = $('salaryFields');
    if (sf) sf.hidden = state.jobType !== 'salary';
  }

  /* ── 부업 항목 편집 ───────────────────────────────────────── */
  function calcLineHtml(item) {
    var e = MT.expenseOf(item);
    var wh = MT.withheldOf(item);
    return '필요경비 <b>' + MT.fmtInt(e.expense) + '원</b> <span class="exp-note">(' + esc(e.tag) + ')</span> · 소득금액 <b>' + MT.fmtInt(e.income) + '원</b> · 원천징수 <b>' + MT.fmtInt(wh) + '원</b>' +
      '<small>원천징수율 ' + esc(numText(item.withheldPct)) + '%</small>';
  }

  function itemRowHtml(raw) {
    var item = MT.parseItem(raw);
    var isOther = item.type === 'other';
    var mode = item.expenseMode;
    var unit = item.customUnit === 'pct' ? 'pct' : 'won';
    var indOptions = MT.INDUSTRIES.map(function (i) {
      return '<option value="' + i.id + '"' + (i.id === item.industryId ? ' selected' : '') + '>' + esc(i.name) + '</option>';
    }).join('');
    var h = '';
    h += '<div class="row-item" data-kind="item" data-id="' + esc(item.id) + '">';
    h += '<div class="row-item__head">';
    h += '<input type="text" data-field="name" maxlength="40" placeholder="항목 이름 (예: 블로그 인적용역)" aria-label="항목 이름" value="' + esc(item.name) + '">';
    h += '<button type="button" class="row-del" data-action="del" aria-label="항목 삭제">✕</button>';
    h += '</div>';
    h += '<div class="row-selects">';
    h += '<label>소득 유형<select data-field="type">';
    h += '<option value="biz"' + (!isOther ? ' selected' : '') + '>사업소득 (3.3%)</option>';
    h += '<option value="other"' + (isOther ? ' selected' : '') + '>기타소득 (8.8%)</option>';
    h += '</select></label>';
    var indLabel = mode === 'standard' ? '업종 (단순경비율 비교용)' : '업종 (단순경비율)';
    h += '<label data-ind-wrap' + (isOther || mode === 'zero' || mode === 'custom' ? ' hidden' : '') + '><span data-ind-label>' + indLabel + '</span><select data-field="industryId">' + indOptions + '</select></label>';
    h += '</div>';
    if (!isOther) {
      h += '<div class="row-mode" role="group" aria-label="경비 방식">';
      h += '<button type="button" class="chip" data-mode="zero" aria-pressed="' + (mode === 'zero') + '">경비 0원</button>';
      h += '<button type="button" class="chip" data-mode="custom" aria-pressed="' + (mode === 'custom') + '">직접 입력</button>';
      h += '<button type="button" class="chip" data-mode="simple" aria-pressed="' + (mode === 'simple') + '">단순경비율</button>';
      h += '<button type="button" class="chip" data-mode="standard" aria-pressed="' + (mode === 'standard') + '">기준경비율</button>';
      h += '</div>';
    }
    h += '<div class="row-grid row-grid--4">';
    h += '<label>수입금액 (원)<input type="text" inputmode="numeric" autocomplete="off" data-field="revenue" placeholder="12,000,000" value="' + wonVal(item.revenue) + '"></label>';
    h += '<label>원천징수율 (%)<input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-field="withheldPct" value="' + esc(numText(item.withheldPct)) + '"></label>';
    if (!isOther) {
      h += '<div class="row-unit" data-extra="custom"' + (mode === 'custom' ? '' : ' hidden') + ' role="group" aria-label="직접 입력 단위">';
      h += '<button type="button" class="chip" data-unit="won" aria-pressed="' + (unit === 'won') + '">금액 (원)</button>';
      h += '<button type="button" class="chip" data-unit="pct" aria-pressed="' + (unit === 'pct') + '">경비율 (%)</button>';
      h += '</div>';
      h += '<label data-extra="custom" data-custom="won"' + (mode === 'custom' && unit === 'won' ? '' : ' hidden') + '>경비 금액 (원)<input type="text" inputmode="numeric" autocomplete="off" data-field="customAmount" placeholder="5,000,000" value="' + wonVal(item.customAmount) + '"></label>';
      h += '<label data-extra="custom" data-custom="pct"' + (mode === 'custom' && unit === 'pct' ? '' : ' hidden') + '>경비율 (%)<input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-field="customPct" placeholder="10" value="' + val(item.customPct) + '"></label>';
      h += '<label data-extra="standard"' + (mode === 'standard' ? '' : ' hidden') + '>기준경비율 (%)<input type="number" inputmode="decimal" min="0" max="100" step="0.1" data-field="standardRatePct" placeholder="15" value="' + val(item.standardRatePct) + '"></label>';
      h += '<label data-extra="standard"' + (mode === 'standard' ? '' : ' hidden') + '>주요경비 (원)<input type="text" inputmode="numeric" autocomplete="off" data-field="majorExpense" placeholder="0" value="' + wonVal(item.majorExpense) + '"></label>';
    }
    h += '</div>';
    h += '<span class="row-calc-line" data-calc>' + calcLineHtml(item) + '</span>';
    if (!isOther) h += '<p class="row-hint" style="margin:6px 0 0;font-size:11px;line-height:1.55;color:var(--muted-2);">원천징수 3.3%는 2026년 귀속 기본값입니다. 2027년 1월 1일 이후 지급분 인적용역은 2.2%(국세 2%+지방 0.2%)이므로 원천징수율을 2.2로 직접 입력하세요. 의료보건·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원은 3.3% 예외입니다.</p>';
    h += '</div>';
    return h;
  }

  function renderItems() {
    var host = $('itemList');
    if (!host) return;
    if (!state.items.length) {
      host.innerHTML = '<div class="empty"><b>부업 소득이 없습니다</b><p>위의 빠른 추가 버튼으로 인적용역·제휴·전자책·기타소득 항목을 넣어 보세요.</p></div>';
      return;
    }
    host.innerHTML = state.items.map(itemRowHtml).join('');
  }

  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }

  function refreshItemRow(row, raw) {
    var item = MT.parseItem(raw);
    var calc = row.querySelector('[data-calc]');
    if (calc) calc.innerHTML = calcLineHtml(item);
  }

  /* 경비 방식 버튼·입력칸 표시를 항목 상태에 맞춥니다 */
  function applyModeUi(row) {
    var it = findItem(row.getAttribute('data-id'));
    if (!it) return;
    var item = MT.parseItem(it);
    var mode = item.expenseMode;
    var unit = item.customUnit === 'pct' ? 'pct' : 'won';
    $$('.row-mode .chip', row).forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-mode') === mode)); });
    $$('[data-extra]', row).forEach(function (el) {
      if (el.getAttribute('data-extra') !== mode) { el.hidden = true; return; }
      if (el.hasAttribute('data-custom')) el.hidden = el.getAttribute('data-custom') !== unit;
      else el.hidden = false;
    });
    var indWrap = row.querySelector('[data-ind-wrap]');
    var indLbl = row.querySelector('[data-ind-label]');
    if (indWrap) indWrap.hidden = (mode === 'zero' || mode === 'custom');
    if (indLbl) indLbl.textContent = mode === 'standard' ? '업종 (단순경비율 비교용)' : '업종 (단순경비율)';
  }

  function initItems() {
    var host = $('itemList');
    $$('[data-quick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (state.items.length >= 10) { toast('부업 항목은 10개까지 추가할 수 있습니다'); return; }
        var kind = btn.getAttribute('data-quick');
        var it = blankItem(kind === 'other' ? 'other' : 'biz');
        if (kind === 'biz-content') { it.name = '블로그·콘텐츠 인적용역'; it.industryId = 'content'; }
        else if (kind === 'biz-affiliate') { it.name = '쿠팡·제휴 수수료'; it.industryId = 'etc'; }
        else if (kind === 'biz-ebook') { it.name = '전자책·크몽 판매'; it.industryId = 'etc'; }
        else if (kind === 'other') { it.name = '기타소득(강연·원고 등)'; it.industryId = 'etc'; }
        // 빈 첫 행(이름·수입 모두 없음)은 정리
        if (state.items.length === 1 && !state.items[0].name && !MT.toNum(state.items[0].revenue)) state.items = [];
        state.items.push(it);
        save();
        renderItems();
        compute();
        var rows = $$('#itemList .row-item');
        if (rows.length) { var inp = rows[rows.length - 1].querySelector('[data-field="revenue"]'); if (inp) inp.focus(); }
      });
    });

    host.addEventListener('input', function (e) {
      var row = e.target.closest ? e.target.closest('.row-item') : null;
      if (!row) return;
      var id = row.getAttribute('data-id');
      var field = e.target.getAttribute('data-field');
      var it = findItem(id);
      if (!it || !field || e.target.tagName === 'SELECT') return;
      if (field === 'name') it.name = e.target.value.slice(0, 40);
      else if (field === 'revenue') it.revenue = formatMoneyInput(e.target);
      else if (field === 'withheldPct') it.withheldPct = Math.max(0, Math.min(100, MT.toNum(e.target.value)));
      else if (field === 'standardRatePct') it.standardRatePct = Math.max(0, Math.min(100, MT.toNum(e.target.value)));
      else if (field === 'majorExpense') it.majorExpense = formatMoneyInput(e.target);
      else if (field === 'customAmount') it.customAmount = formatMoneyInput(e.target);
      else if (field === 'customPct') it.customPct = Math.max(0, Math.min(100, MT.toNum(e.target.value)));
      refreshItemRow(row, it);
      save();
      compute();
    });

    host.addEventListener('change', function (e) {
      var row = e.target.closest ? e.target.closest('.row-item') : null;
      if (!row || e.target.tagName !== 'SELECT') return;
      var id = row.getAttribute('data-id');
      var field = e.target.getAttribute('data-field');
      var it = findItem(id);
      if (!it) return;
      if (field === 'type') {
        var next = e.target.value === 'other' ? 'other' : 'biz';
        if (next !== it.type) {
          it.type = next;
          it.withheldPct = MT.defaultWithheldPct(next);
          if (next === 'other' && !it.name) it.name = '기타소득';
        }
        row.outerHTML = itemRowHtml(it);
      } else if (field === 'industryId') {
        it.industryId = MT.industryOf(e.target.value).id;
        refreshItemRow(row, it);
      }
      save();
      compute();
    });

    host.addEventListener('click', function (e) {
      var row = e.target.closest ? e.target.closest('.row-item') : null;
      if (!row) return;
      var id = row.getAttribute('data-id');
      var it = findItem(id);
      if (!it) return;
      var del = e.target.closest ? e.target.closest('[data-action="del"]') : null;
      if (del) {
        state.items = state.items.filter(function (x) { return x.id !== id; });
        save();
        renderItems();
        compute();
        return;
      }
      var modeBtn = e.target.closest ? e.target.closest('[data-mode]') : null;
      if (modeBtn) {
        it.expenseMode = modeBtn.getAttribute('data-mode');
        applyModeUi(row);
        refreshItemRow(row, it);
        save();
        compute();
        return;
      }
      var unitBtn = e.target.closest ? e.target.closest('[data-unit]') : null;
      if (unitBtn) {
        it.customUnit = unitBtn.getAttribute('data-unit') === 'pct' ? 'pct' : 'won';
        applyModeUi(row);
        refreshItemRow(row, it);
        save();
        compute();
      }
    });
  }

  /* ── 결과 렌더 ────────────────────────────────────────────── */
  function renderBracket(r) {
    var chart = $('bracketChart'), note = $('bracketNote');
    if (!chart) return;
    var br = r && r.ok ? r.bracket : null;
    var idx = br ? br.index : 0;
    var fill = br ? br.fill : 0;
    var html = '';
    MT.RULES.taxBrackets.forEach(function (b, i) {
      var cls = 'bcol' + (i < idx ? ' is-past' : i === idx ? ' is-active' : '');
      var hgt = i < idx ? 100 : i === idx ? Math.max(5, Math.round(fill * 100)) : 0;
      var fromLabel = b.from === 0 ? '0' : compactKrw(b.from);
      html += '<div class="' + cls + '" title="' + esc(b.label + ' · ' + b.rateText) + '">' +
        '<span class="bcol__rate">' + esc(b.rateText) + '</span>' +
        '<div class="bcol__track"><div class="bcol__bar" style="height:' + hgt + '%"></div></div>' +
        '<span class="bcol__from">' + esc(fromLabel) + '</span></div>';
    });
    chart.innerHTML = html;
    if (!note) return;
    if (!r || !r.ok) { note.textContent = '입력값을 고치면 과세표준 구간이 표시됩니다.'; return; }
    if (r.combined.taxBase <= 0) {
      note.innerHTML = '과세표준이 <b>0원</b>이라 낼 세금이 없습니다. (소득공제가 소득금액보다 크거나 소득이 없는 경우)';
      return;
    }
    var b = r.bracket;
    var t = '내 과세표준 <b>' + MT.fmtKrw(b.taxBase) + '</b>은 <b>' + b.rateText + ' 구간(' + esc(b.label) + ')</b>입니다. ';
    if (isFinite(b.upTo)) t += '다음 구간까지 <b>' + MT.fmtKrw(b.upTo - b.taxBase) + '</b> 남았습니다. ';
    t += '한계세율 ' + (b.rateE5 / 1000) + '%(지방세 포함 ' + (r.marginalE5 / 1000) + '%) — 이 구간의 소득 1만 원이 더해지면 세금이 약 ' + MT.fmtInt(Math.round(r.marginalE5 / 10)) + '원 늘어납니다.';
    note.innerHTML = t;
  }

  /* 사업소득 항목 전체를 같은 경비 방식으로 바꾼 뒤 전체 세액 계산 (비교표·절약액용) */
  function totalTaxWithBizMode(mode) {
    var items = state.items.map(function (it) {
      if (it.type === 'other') return it;
      return Object.assign({}, it, { expenseMode: mode });
    });
    var res = MT.computeAll({
      jobType: state.jobType, salary: state.salary, salaryPrepaid: state.salaryPrepaid,
      dependents: state.dependents, items: items
    });
    return res.ok ? res.combined.totalTax : null;
  }

  function renderExpenseCompare(r) {
    var host = $('expenseCompare'), savingEl = $('tipSaving');
    if (!host) return;
    if (!r || !r.ok) { host.innerHTML = '<div class="chart-empty">입력값을 고치면 경비 방식 비교가 나옵니다.</div>'; if (savingEl) savingEl.textContent = '—'; return; }
    var c = r.expenseCompare;
    if (!c) {
      host.innerHTML = '<div class="chart-empty">사업소득 항목을 추가하면 경비 0원·기준경비율·단순경비율을 나란히 비교합니다.</div>';
      if (savingEl) savingEl.textContent = '사업소득을 넣으면 절약액이 계산돼요';
      return;
    }
    var zeroTax = totalTaxWithBizMode('zero');
    var simpleTax = totalTaxWithBizMode('simple');
    var stdTax = c.standard ? totalTaxWithBizMode('standard') : null;
    var bizItems = state.items.filter(function (it) { return it.type === 'biz' && MT.toNum(it.revenue) > 0; });
    var allSimple = bizItems.length > 0 && bizItems.every(function (it) { return (MT.parseItem(it).expenseMode) === 'simple'; });
    function rowT(label, exp, tax, ok) {
      return '<tr><th scope="row">' + label + '</th><td>' + (ok ? MT.fmtInt(exp) + '원' : '—') + '</td><td>' + (ok && tax != null ? MT.fmtInt(tax) + '원' : '미입력') + '</td></tr>';
    }
    host.innerHTML = '<table class="data-table cmp-table tip-table"><thead><tr><th scope="col">방식</th><th scope="col">필요경비</th><th scope="col">예상 세금 (국세+지방)</th></tr></thead><tbody>' +
      rowT('경비 0원 (기본)', 0, zeroTax, true) +
      rowT('기준경비율', c.standard ? c.standard.expense : 0, stdTax, !!c.standard) +
      rowT('단순경비율', c.simple.expense, simpleTax, true) +
      '</tbody></table>';
    if (savingEl) {
      if (simpleTax == null || r.totals.bizRevenue <= 0) {
        savingEl.textContent = '부업 수입을 넣으면 절약액이 계산돼요';
      } else {
        var save = r.combined.totalTax - simpleTax;
        if (save > 0) savingEl.textContent = '예상 세금 ' + MT.fmtKrw(save) + ' 절약!';
        else if (allSimple) savingEl.textContent = '이미 단순경비율을 적용 중이에요';
        else if (save < 0) savingEl.textContent = '지금 입력한 경비가 단순경비율보다 커서 더 아끼고 있어요';
        else savingEl.textContent = '단순경비율과 같은 세금이에요';
      }
    }
  }

  function renderTaxability(r) {
    var host = $('taxableList'), verdict = $('taxableVerdict'), reason = $('taxableReason');
    if (!host) return;
    if (!r || !r.ok) {
      if (verdict) { verdict.textContent = '신고 불필요'; verdict.className = 'taxable-verdict is-none'; }
      if (reason) reason.textContent = '입력값을 고치면 과세 대상·신고 의무를 판정합니다.';
      host.innerHTML = '<div class="chart-empty">입력값을 고치면 소득 종류별 과세 대상·신고 의무 판정이 표시됩니다.</div>';
      return;
    }
    var labels = { required: '5월 종합소득세 신고 의무 있음', optional: '선택적 분리과세 가능(환급 유리 시 신고)', none: '신고 불필요' };
    var level = r.filing && labels[r.filing.level] ? r.filing.level : 'none';
    if (verdict) { verdict.textContent = labels[level]; verdict.className = 'taxable-verdict is-' + level; }
    if (reason) reason.textContent = r.filing ? r.filing.reason : '';
    host.innerHTML = (r.taxability || []).map(function (t) {
      var cls = 'filing-box' + (t.tone === 'required' ? ' is-required' : t.tone === 'optional' ? ' is-optional' : '');
      return '<div class="' + cls + '" data-key="' + esc(t.key) + '"><b>' + esc(t.label) + ' — ' + esc(t.status) + '</b><span>' + esc(t.detail) + '</span></div>';
    }).join('');
  }

  function renderChecklist(r) {
    var host = $('checkList'), totalEl = $('saveSum');
    if (!host) return;
    if (!r || !r.ok) {
      host.innerHTML = '<div class="chart-empty">입력값을 고치면 절세 체크리스트가 표시됩니다.</div>';
      if (totalEl) totalEl.textContent = '—';
      return;
    }
    host.innerHTML = r.checklist.map(function (c) {
      return '<div class="check-item" data-key="' + esc(c.key) + '">' +
        '<div class="check-item__head"><h3 class="check-item__title">' + esc(c.title) + '</h3><span class="check-badge">' + esc(c.badge) + '</span></div>' +
        '<p class="check-item__desc">' + esc(c.desc) + '</p></div>';
    }).join('');
    var total = 0;
    r.checklist.forEach(function (c) {
      if (c.key === 'yellow' || c.key === 'pension' || c.key === 'books' || c.key === 'family') total += (c.saving || 0);
    });
    if (totalEl) totalEl.textContent = MT.fmtKrw(total);
  }

  function compute() {
    /* 입력칸은 천 단위 콤마를 표시하므로(예: 45,000,000) 계산에는 콤마 없는 숫자 상태값을 넘긴다. */
    var r = MT.computeAll({
      jobType: state.jobType,
      salary: state.salary,
      salaryPrepaid: state.salaryPrepaid,
      dependents: state.dependents,
      items: state.items
    });
    var bal = $('rBalance'), sub = $('rSub'), wl = $('rWarnings'), box = $('rFiling');
    var kpiIds = ['rTotalIncome', 'rTaxBase', 'rCalcTax', 'rCredits', 'rDetermined', 'rPrepaid'];
    var kpiSubs = ['rTotalIncomeSub', 'rTaxBaseSub', 'rCalcTaxSub', 'rCreditsSub', 'rDeterminedSub', 'rPrepaidSub'];

    if (!r.ok) {
      bal.textContent = '—';
      bal.className = 'result-amount';
      sub.textContent = r.errors[0] || '입력값을 확인하세요.';
      kpiIds.forEach(function (id) { $(id).textContent = '—'; });
      if (wl) { wl.innerHTML = r.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join(''); wl.hidden = !r.errors.length; }
      if (box) { box.className = 'filing-box'; box.hidden = true; }
      var w36e = $('bizOver36Warn'); if (w36e) w36e.hidden = true;
      renderBracket(null); renderExpenseCompare(r); renderChecklist(r); renderTaxability(r);
      return;
    }

    var w36 = $('bizOver36Warn');
    if (w36) w36.hidden = !(r.totals.bizRevenue > 36000000);

    var zero = r.combined.totalIncome <= 0;
    if (zero) {
      bal.textContent = '—';
      bal.className = 'result-amount';
      sub.textContent = '아직 합산할 소득이 없습니다. 본업 유형을 고르고 부업 수입금액을 입력하거나 ‘백업’ 탭에서 예시 값을 불러오세요.';
    } else if (r.balance > 0) {
      bal.textContent = MT.fmtInt(r.balance) + '원 추가 납부';
      bal.className = 'result-amount is-loss';
      sub.textContent = '결정세액 ' + MT.fmtKrw(r.combined.totalTax) + ' (국세 ' + MT.fmtInt(r.combined.determinedTax) + ' + 지방 ' + MT.fmtInt(r.combined.localTax) + ') − 기납부 ' + MT.fmtKrw(r.prepaid.total) +
        ' (본업 ' + MT.fmtInt(r.prepaid.salaryUsed) + ' + 원천징수 ' + MT.fmtInt(r.prepaid.side) + ')';
    } else if (r.balance < 0) {
      bal.textContent = MT.fmtInt(r.refundAmount) + '원 환급';
      bal.className = 'result-amount is-win';
      sub.textContent = '결정세액 ' + MT.fmtKrw(r.combined.totalTax) + ' (국세 ' + MT.fmtInt(r.combined.determinedTax) + ' + 지방 ' + MT.fmtInt(r.combined.localTax) + ') − 기납부 ' + MT.fmtKrw(r.prepaid.total) +
        ' (본업 ' + MT.fmtInt(r.prepaid.salaryUsed) + ' + 원천징수 ' + MT.fmtInt(r.prepaid.side) + ') → 차액을 돌려받습니다.';
    } else {
      bal.textContent = '추가 납부·환급 없음 (0원)';
      bal.className = 'result-amount';
      sub.textContent = '결정세액과 기납부세액이 같습니다.';
    }

    var c = r.combined;
    $('rTotalIncome').textContent = MT.fmtKrw(c.totalIncome);
    $('rTotalIncomeSub').textContent = '근로 ' + MT.fmtInt(r.labor.income) + ' + 사업 ' + MT.fmtInt(r.totals.bizIncome) + ' + 기타 ' + MT.fmtInt(r.totals.otherIncome);
    $('rTaxBase').textContent = MT.fmtKrw(c.taxBase);
    $('rTaxBaseSub').textContent = '소득공제 ' + MT.fmtKrw(c.deductionTotal) + ' 차감';
    $('rCalcTax').textContent = MT.fmtKrw(c.calculatedTax);
    $('rCalcTaxSub').textContent = r.bracket.rateText + ' 구간 · 누진공제 ' + MT.fmtInt(r.bracket.progressive) + '원';
    $('rCredits').textContent = MT.fmtKrw(c.credits.total);
    $('rCreditsSub').textContent = '근로 ' + MT.fmtInt(c.credits.labor) + ' + 표준 ' + MT.fmtInt(c.credits.standard);
    $('rDetermined').textContent = MT.fmtKrw(c.totalTax);
    $('rDeterminedSub').textContent = '국세 ' + MT.fmtInt(c.determinedTax) + ' + 지방 ' + MT.fmtInt(c.localTax);
    $('rPrepaid').textContent = MT.fmtKrw(r.prepaid.total);
    $('rPrepaidSub').textContent = '본업 ' + MT.fmtInt(r.prepaid.salaryUsed) + ' + 원천징수 ' + MT.fmtInt(r.prepaid.side);

    if (box) {
      box.hidden = false;
      box.className = 'filing-box is-' + r.filing.level;
      var title = r.filing.level === 'required' ? '5월 종합소득세 신고 대상' : r.filing.level === 'optional' ? '신고 의무 없음 · 환급 가능성 확인' : '5월 신고 불필요';
      box.innerHTML = '<b>' + title + '</b><span>' + esc(r.filing.reason) + '</span>';
    }
    if (wl) { wl.innerHTML = r.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join(''); wl.hidden = !r.warnings.length; }

    renderBracket(r);
    renderExpenseCompare(r);
    renderChecklist(r);
    renderTaxability(r);
  }

  /* ── 공통 입력 ────────────────────────────────────────────── */
  function syncInputs() {
    $('tSalary').value = wonVal(state.salary);
    $('tPrepaid').value = wonVal(state.salaryPrepaid);
    $('tDependents').value = state.dependents ? String(state.dependents) : '';
    paintJob();
    renderItems();
  }
  function initTop() {
    $$('#jobChips .chip').forEach(function (c) {
      c.addEventListener('click', function () {
        state.jobType = c.getAttribute('data-job');
        paintJob();
        saveIfChanged();
        compute();
      });
    });
    $('tSalary').addEventListener('input', function (e) { state.salary = formatMoneyInput(e.target); save(); compute(); });
    $('tPrepaid').addEventListener('input', function (e) { state.salaryPrepaid = formatMoneyInput(e.target); save(); compute(); });
    $('tDependents').addEventListener('input', function (e) { state.dependents = Math.max(0, Math.min(20, Math.floor(MT.toNum(e.target.value)))); save(); compute(); });
  }

  /* ── 백업 ─────────────────────────────────────────────────── */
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
    var data = MT.toBackup(state);
    downloadFile('may-tax-check-' + todayISO() + '.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    toast('JSON 백업을 내려받았습니다');
  }
  function applyState(st, msg) {
    state = MT.sanitizeState(st);
    if (!state.items.length) state.items.push(blankItem('biz'));
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    var bs = $('backupSaved'); if (bs) bs.textContent = fmtDateTime(state.savedAt);
    syncInputs();
    compute();
    if (msg) toast(msg);
  }
  function importJSON(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = MT.parseBackup(String(reader.result || ''));
      if (!res.ok) { toast(res.error || '불러오지 못했습니다'); return; }
      if (!confirm('지금 입력값을 불러온 백업으로 바꿉니다. 계속할까요?')) return;
      applyState(res.state, '백업을 불러왔습니다');
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file);
  }
  function loadSample() {
    if (!confirm('지금 입력값을 예시 값(일용근로소득 + 인적용역 1,200만·제휴 300만·기타소득 100만, 부양가족 1명)으로 바꿉니다. 계속할까요?')) return;
    applyState(MT.sampleState(), '예시 값을 불러왔습니다 — 결과 카드와 절세 체크리스트를 확인해 보세요');
  }
  function clearAll() {
    if (!confirm('입력값을 모두 초기화할까요? 저장된 값이 사라집니다.')) return;
    var b = blankState();
    state = b;
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    syncInputs();
    compute();
    toast('모든 입력값을 초기화했습니다');
  }

  /* ── 테마 · SW ────────────────────────────────────────────── */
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
    var av = $('appVersion'); if (av) av.textContent = VERSION;
    var bs = $('backupSaved'); if (bs) bs.textContent = state.savedAt ? fmtDateTime(state.savedAt) : '—';
    initTheme();
    initTabs();
    initTop();
    initItems();
    $('exportJsonBtn').addEventListener('click', exportJSON);
    $('importJsonInput').addEventListener('change', function (e) {
      importJSON(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    $('sampleBtn').addEventListener('click', loadSample);
    $('clearAllBtn').addEventListener('click', clearAll);
    syncInputs();
    compute();
    registerSw();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
