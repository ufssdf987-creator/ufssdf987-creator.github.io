/*!
 * app.js — 용량별 단가 비교기 화면 (89호 /unit-price-calc/)
 * 계산은 calc.js(UnitPrice)가 하고, 여기서는 저장·입력·표시를 맡습니다.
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

  var CFG = window.UNIT_PRICE_CONFIG || {};
  var UP = window.UnitPrice;
  if (!UP) return;

  var KEY = CFG.storageKey || 'unitPriceCalc.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'saved', 'units', 'backup'];
  var DEFAULT_PRESET = 'detergent';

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
  function unitTagOf(r) { return String(r.unitLabel || '').replace(/당$/, ''); }
  function itemName(it) { return it.name ? it.name : (it.id + ' 상품'); }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() { return UP.blankState(); }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = UP.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return blankState();
    } catch (e) { return blankState(); }
  }
  var state = load();
  var ui = { tab: 'calc' };
  var lastCalc = null;
  var lastBaselineSig = '';

  function save() {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(UP.toBackup(state))); }
    catch (e) { toast('저장 공간이 부족해 입력값을 저장하지 못했습니다'); }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2400);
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

  /* ── 모드 칩 · 프리셋 ─────────────────────────────────────── */
  function sameProducts(a, b) {
    try {
      var sa = UP.sanitizeSnapshot({ mode: a.mode, sub: a.sub, products: a.products, monthlyCount: '1', baseline: 'auto' });
      var sb = UP.sanitizeSnapshot({ mode: b.mode, sub: b.sub, products: b.products, monthlyCount: '1', baseline: 'auto' });
      return JSON.stringify(sa) === JSON.stringify(sb);
    } catch (e) { return false; }
  }
  function paintChips() {
    var m = UP.meta(state.mode, state.sub);
    $$('#modeChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === state.mode)); });
    $$('#subChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-sub') === m.sub)); });
    var subWrap = $('subWrap');
    if (subWrap) subWrap.hidden = m.mode !== 'sheet';
    var subNote = $('subNote');
    if (subNote) {
      var info = null;
      UP.RULES.sheetSubs.forEach(function (x) { if (x.key === m.sub) info = x; });
      subNote.textContent = info ? (info.label + ' — ' + info.note) : '';
    }
    var pressed = null;
    UP.RULES.presets.forEach(function (pr) {
      if (pressed) return;
      var ps = UP.presetState(pr.key);
      if (ps && sameProducts(ps, state)) pressed = pr.key;
    });
    $$('#presetChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-preset') === pressed)); });
  }

  function applyMode(mode, sub) {
    var m = UP.meta(mode, sub);
    var cleared = false;
    state.products = state.products.map(function (p) {
      if (String(p.amount == null ? '' : p.amount) !== '' || String(p.extra == null ? '' : p.extra) !== '' || String(p.bundle == null ? '' : p.bundle) !== '') cleared = true;
      return { name: p.name || '', price: p.price || '', amount: '', unit: m.defaultUnit || '', extra: '', bundle: '' };
    });
    state.mode = m.mode;
    if (m.mode === 'sheet') state.sub = m.sub;
    state.baseline = 'auto';
    paintChips();
    renderRows();
    save();
    renderResults();
    if (cleared) toast('단위가 바뀌어 수량·묶음·길이를 비웠어요 — 가격은 그대로입니다');
  }

  function applyPreset(key) {
    var ps = UP.presetState(key);
    if (!ps) return;
    state.mode = ps.mode; state.sub = ps.sub;
    state.products = ps.products;
    state.monthlyCount = ps.monthlyCount || '1';
    state.baseline = 'auto';
    paintChips();
    renderRows();
    save();
    renderResults();
    toast('예시를 채웠습니다 — 실제 가격으로 바꿔 보세요');
  }

  /* ── 상품 행 DOM ──────────────────────────────────────────── */
  function inputField(idx, field, label, placeholder, opts) {
    opts = opts || {};
    var fid = 'f-' + field + '-' + idx;
    var pk = opts.dec ? ' data-pk-money="dec"' : (opts.int ? ' data-pk-money="int"' : '');
    var inputMode = opts.dec ? 'decimal' : 'numeric';
    var tail = '';
    if (opts.unitChoices) {
      tail = '<select class="unit-sel" data-field="unit" aria-label="' + label + ' 단위">' +
        opts.unitChoices.map(function (u) { return '<option value="' + u + '">' + u + '</option>'; }).join('') + '</select>';
    } else if (opts.unit) {
      tail = '<span class="unit">' + opts.unit + '</span>';
    }
    return '<div class="field"><label for="' + fid + '">' + label + '</label>' +
      '<div class="input-wrap"><input id="' + fid + '" type="text" inputmode="' + inputMode + '"' + pk +
      ' data-field="' + field + '" placeholder="' + placeholder + '" autocomplete="off" maxlength="12">' + tail + '</div></div>';
  }

  function rowHtml(i, m) {
    var id = UP.RULES.ids[i];
    var h = '<article class="p-row" data-idx="' + i + '">';
    h += '<div class="p-head">';
    h += '<span class="p-badge" aria-hidden="true">' + id + '</span>';
    h += '<input class="p-name" type="text" data-field="name" maxlength="40" placeholder="' + id + ' 상품명 (선택) 예: 탐사 세제 2.5L×4" aria-label="' + id + ' 상품명" autocomplete="off">';
    h += '<span class="p-rank" data-rank="' + i + '"></span>';
    h += '<button type="button" class="p-del" data-act="del" aria-label="' + id + ' 상품 삭제" title="상품 삭제">✕</button>';
    h += '</div>';
    h += '<div class="p-grid">';
    h += inputField(i, 'price', '가격', '예: 10,990', { int: true, unit: '원' });
    if (m.mode === 'volume') {
      h += inputField(i, 'amount', '용량', '예: 2.5', { dec: true, unitChoices: ['ml', 'L'] });
      h += inputField(i, 'bundle', '묶음 수량', '1', { int: true, unit: '× N' });
    } else if (m.mode === 'weight') {
      h += inputField(i, 'amount', '무게', '예: 500', { dec: true, unitChoices: ['g', 'kg'] });
      h += inputField(i, 'bundle', '묶음 수량', '1', { int: true, unit: '× N' });
    } else if (m.mode === 'count') {
      h += inputField(i, 'amount', '개수', '예: 30', { dec: true, unit: '개' });
      h += inputField(i, 'bundle', '묶음 수량', '1', { int: true, unit: '× N' });
    } else if (m.sub === 'roll') {
      h += inputField(i, 'amount', '롤 수', '예: 30', { dec: true, unit: '롤' });
      h += inputField(i, 'extra', '1롤당 길이', '예: 30', { dec: true, unit: 'm' });
      h += inputField(i, 'bundle', '묶음 수량', '1', { int: true, unit: '× N' });
    } else if (m.sub === 'ply') {
      h += inputField(i, 'amount', '매수', '예: 150', { dec: true, unit: '매' });
      h += inputField(i, 'extra', '겹 수', '예: 2', { int: true, unit: '겹' });
      h += inputField(i, 'bundle', '묶음 수량', '1', { int: true, unit: '× N' });
    } else {
      h += inputField(i, 'amount', '매수', '예: 100', { dec: true, unit: '매' });
      h += inputField(i, 'bundle', '묶음 수량', '1', { int: true, unit: '× N' });
    }
    h += '</div>';
    h += '<p class="p-result" data-res="' + i + '"></p>';
    h += '</article>';
    return h;
  }

  function renderRows() {
    var list = $('productList');
    if (!list) return;
    var m = UP.meta(state.mode, state.sub);
    var html = '';
    for (var i = 0; i < state.products.length; i++) html += rowHtml(i, m);
    list.innerHTML = html;
    for (var j = 0; j < state.products.length; j++) {
      var row = list.querySelector('.p-row[data-idx="' + j + '"]');
      if (!row) continue;
      var p = state.products[j];
      var nm = row.querySelector('[data-field="name"]');
      if (nm) nm.value = p.name || '';
      ['price', 'amount', 'extra', 'bundle'].forEach(function (f) {
        var el = row.querySelector('[data-field="' + f + '"]');
        if (el) el.value = p[f] || '';
      });
      var sel = row.querySelector('[data-field="unit"]');
      if (sel) sel.value = p.unit || m.defaultUnit || '';
      var del = row.querySelector('.p-del');
      if (del) del.hidden = state.products.length <= UP.RULES.minProducts;
    }
    var pc = $('prodCount');
    if (pc) pc.textContent = state.products.length + ' / ' + UP.RULES.maxProducts;
    var addBtn = $('addBtn');
    if (addBtn) addBtn.disabled = state.products.length >= UP.RULES.maxProducts;
    var ah = $('amountHint');
    if (ah) ah.textContent = m.amountLabel;
    var uh = $('unitHint');
    if (uh) {
      uh.textContent = m.mode === 'volume' ? '단위(ml/L)는 용량 칸에서 고릅니다.'
        : (m.mode === 'weight' ? '단위(g/kg)는 무게 칸에서 고릅니다.'
          : (m.mode === 'count' ? '개·입·봉·캔 모두 같은 계산입니다.'
            : (m.sub === 'roll' ? '총 길이(m) = 롤 수 × 1롤당 길이 × 묶음 수량.'
              : (m.sub === 'ply' ? '총 겹매 = 매수 × 겹 수 × 묶음 수량.' : '매수 × 묶음 수량으로 1매당 단가를 계산합니다.'))));
    }
  }

  /* ── 결과 렌더 ────────────────────────────────────────────── */
  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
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
  function findItem(r, id) {
    for (var i = 0; i < r.items.length; i++) if (r.items[i].id === id) return r.items[i];
    return null;
  }
  function validSorted(r) {
    return r.items.filter(function (it) { return it.valid; }).slice().sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.index - b.index;
    });
  }

  function renderRowsResult(r) {
    var list = $('productList');
    if (!list) return;
    r.items.forEach(function (it, i) {
      var row = list.querySelector('.p-row[data-idx="' + i + '"]');
      if (!row) return;
      var best = !!(r.comparable && it.isBest);
      row.classList.toggle('is-best', best);
      row.classList.toggle('is-invalid', !it.blank && !it.valid);
      var rankEl = row.querySelector('[data-rank="' + i + '"]');
      if (rankEl) {
        if (best) {
          rankEl.textContent = r.hasTieBest ? '🏆 공동 1위' : '🏆 1위';
          rankEl.className = 'p-rank is-best';
        } else if (r.comparable && it.valid) {
          rankEl.textContent = it.rank + '위';
          rankEl.className = 'p-rank';
        } else {
          rankEl.textContent = '';
          rankEl.className = 'p-rank';
        }
      }
      var resEl = row.querySelector('[data-res="' + i + '"]');
      if (!resEl) return;
      resEl.className = 'p-result';
      if (it.blank) {
        resEl.textContent = '가격과 ' + r.amountLabel + UP.josa(r.amountLabel, '을', '를') + ' 입력하면 ' + r.unitLabel + ' 단가가 표시됩니다.';
      } else if (!it.valid) {
        resEl.classList.add('is-err');
        resEl.textContent = '⚠ ' + it.errors.join(' · ');
      } else if (best) {
        resEl.classList.add('is-best');
        resEl.innerHTML = '<b>🏆 ' + (r.hasTieBest ? '공동 1위' : '1위') + '</b> · ' + esc(r.unitLabel) + ' <b>' + esc(it.unitPriceText) + '</b> · 총 ' + esc(it.totalText);
      } else if (r.comparable) {
        resEl.classList.add('is-more');
        resEl.innerHTML = esc(r.unitLabel) + ' <b>' + esc(it.unitPriceText) + '</b> · 총 ' + esc(it.totalText) +
          ' · 1위 대비 <b>' + esc(it.diffText) + '</b>' +
          (it.extraWon > 0 ? ' (같은 양이면 ' + fmtKrw(it.extraWon) + ' 더 비쌈)' : '');
      } else {
        resEl.innerHTML = esc(r.unitLabel) + ' <b>' + esc(it.unitPriceText) + '</b> · 총 ' + esc(it.totalText) + ' · 상품을 하나 더 넣으면 비교합니다';
      }
    });
  }

  function renderSummary(r) {
    var pill = $('winPill');
    var amountEl = $('summaryAmount');
    var ins = '';
    if (!r.ok) {
      setText('summaryLabel', '최저가 1위 · ' + r.unitLabel);
      if (pill) pill.hidden = true;
      setText('summaryAmount', '—', 'result-amount');
      setText('summarySub', r.empty
        ? '가격과 용량을 입력하면 최저가 상품과 절약률이 여기에 나옵니다. 오른쪽 위 ‘예시 채우기’로 세제 2.5L×4 vs 1L×2 예시를 바로 볼 수 있어요.'
        : r.errors.join(' '));
      setText('kpiSaving', '—', ''); setText('kpiSavingSub', '최고가 대비');
      setText('kpiOne', '—', ''); setText('kpiOneSub', '기준 → 1위');
      setText('kpiMonth', '—', ''); setText('kpiMonthSub', '월 ' + r.monthlyCount + '회 기준');
      setText('kpiWorst', '—', ''); setText('kpiWorstSub', '최고가 상품');
      setText('kpiSpread', '—', '');
      setText('kpiCount', '0개', '');
      paintInsight('summaryInsight', '');
      paintWarn('summaryWarnings', r.warnings);
      return;
    }

    if (!r.comparable) {
      var only = r.items.filter(function (it) { return it.valid; })[0];
      setText('summaryLabel', '단가 (' + r.unitLabel + ') · 상품 1개');
      if (pill) pill.hidden = true;
      setText('summaryAmount', only.unitPriceText, 'result-amount');
      setText('summarySub', only.id + ' ' + itemName(only) + ' · ' + fmtKrw(only.price) + ' · 총 ' + only.totalText +
        ' — 상품을 하나 더 입력하면 최저가와 절약률을 비교합니다.');
      setText('kpiSaving', '—', ''); setText('kpiSavingSub', '상품 2개부터 비교');
      setText('kpiOne', '—', ''); setText('kpiOneSub', '상품 2개부터 비교');
      setText('kpiMonth', '—', ''); setText('kpiMonthSub', '월 ' + r.monthlyCount + '회 기준');
      setText('kpiWorst', '—', ''); setText('kpiWorstSub', '상품 2개부터 비교');
      setText('kpiSpread', '—', '');
      setText('kpiCount', '1개', '');
      paintInsight('summaryInsight', '');
      paintWarn('summaryWarnings', r.warnings);
      return;
    }

    var bestItem = findItem(r, r.bestId);
    var worstItem = findItem(r, r.worstId);
    var tag = unitTagOf(r);

    setText('summaryLabel', '최저가 ' + (r.hasTieBest ? '공동 1위' : '1위') + ' · ' + r.unitLabel);
    if (pill) {
      pill.hidden = false;
      pill.textContent = r.hasTieBest ? '🏆 공동 1위' : '🏆 1위';
    }
    setText('summaryAmount', bestItem.unitPriceText, 'result-amount is-win');

    var bestNames = r.bestIds.map(function (id) {
      var it = findItem(r, id);
      return id + ' ' + itemName(it);
    }).join(' · ');
    var sub = bestNames + ' · ' + fmtKrw(bestItem.price) + ' · 총 ' + bestItem.totalText;
    if (r.allTied) sub += ' — 모든 상품의 단가가 같습니다';
    else sub += ' — 최고가 ' + r.worstId + '보다 ' + r.savingsText + ' 저렴';
    setText('summarySub', sub);

    setText('kpiSaving', r.savingsText, r.savingsTenths > 0 ? 'is-win' : '');
    setText('kpiSavingSub', r.allTied ? '모든 상품 단가 동일' : '최고 ' + r.worstId + ' 대비');
    setText('kpiOne', fmtKrw(r.oneTimeSaving), r.oneTimeSaving > 0 ? 'is-win' : '');
    setText('kpiOneSub', '기준 ' + r.baselineId + ' → 1위 ' + r.bestId);
    setText('kpiMonth', fmtKrw(r.monthlySaving), r.monthlySaving > 0 ? 'is-win' : '');
    setText('kpiMonthSub', '월 ' + r.monthlyCount + '회 기준');
    setText('kpiWorst', fmtUnitPrice0(r.worstUnitPriceCents), '');
    setText('kpiWorstSub', r.worstId + ' · ' + r.unitLabel);
    setText('kpiSpread', fmtUnitPrice0(r.spreadCents), '');
    setText('kpiCount', r.validCount + '개', '');

    if (r.allTied) {
      ins = '모든 상품의 단가가 <strong>' + bestItem.unitPriceText + '/' + tag + '</strong>로 같습니다 — 더 싼 상품이 없어요. 용량·가격이 바뀌면 다시 계산됩니다.';
    } else {
      ins = '<strong>' + esc(bestItem.unitPriceText) + '/' + tag + '</strong>(' + r.bestId + ' ' + esc(itemName(bestItem)) + ')이 1위 — 최고가 ' +
        r.worstId + ' ' + fmtUnitPrice0(r.worstUnitPriceCents) + '/' + tag + '보다 <strong>' + r.savingsText + ' 저렴</strong>합니다.';
      if (r.hasTieBest) ins += ' 공동 1위: ' + r.bestIds.join(', ') + '.';
      if (r.oneTimeSaving > 0) {
        ins += ' 지금 사는 상품 ' + r.baselineId + '(' + fmtKrw(r.baselinePrice) + ')을 1위 단가로 같은 양(' + r.baselineTotalText + ') 사면 ' +
          fmtKrw(r.costAtBestBaseline) + ' — <strong>1회 ' + fmtKrw(r.oneTimeSaving) + '</strong>, 한 달 ' + r.monthlyCount + '회면 <strong>' +
          fmtKrw(r.monthlySaving) + '</strong> 아낍니다.';
      } else {
        ins += ' 기준 상품 ' + r.baselineId + '은 이미 1위 단가입니다 — 아래 ‘지금 사는 상품’을 바꿔 다른 상품 기준으로 볼 수 있어요.';
      }
      if (r.baselineAuto) ins += ' 기준은 단가가 가장 비싼 상품(최고가)으로 자동 설정했어요.';
    }
    paintInsight('summaryInsight', ins);
    paintWarn('summaryWarnings', r.warnings);
  }
  function fmtUnitPrice0(cents) { return UP.fmtUnitPrice(cents); }

  function renderBars(r) {
    var box = $('barBox');
    if (!box) return;
    setText('barUnit', r.unitLabel);
    if (!r.comparable) {
      box.innerHTML = '<p class="bars-empty">' + (r.ok ? '상품을 하나 더 입력하면 단가 막대를 나란히 비교합니다.' : '상품을 2개 이상 입력하면 단가 막대가 그려집니다.') + '</p>';
      setText('barNote', '');
      return;
    }
    var valid = validSorted(r);
    var worstRank = 0;
    valid.forEach(function (it) { if (it.rank > worstRank) worstRank = it.rank; });
    var maxCents = Math.max(1, r.worstUnitPriceCents);
    var html = valid.map(function (it) {
      var pct = Math.max(4, Math.min(100, Math.round(it.unitPriceCents / maxCents * 1000) / 10));
      var cls = 'bar-fill';
      if (it.isBest) cls += ' is-best';
      else if (it.rank === worstRank) cls += ' is-worst';
      var medal = it.rank === 1 ? '🥇 ' : '';
      return '<div class="bar-row">' +
        '<span class="bar-label" title="' + esc(itemName(it)) + '">' + medal + it.id + '</span>' +
        '<span class="bar-track"><i class="' + cls + '" style="width:' + pct + '%"></i></span>' +
        '<span class="bar-val">' + esc(it.unitPriceText) + '</span>' +
        '</div>';
    }).join('');
    box.innerHTML = html;
    var bestItem = findItem(r, r.bestId);
    var worstItem = findItem(r, r.worstId);
    if (r.allTied) setText('barNote', '모든 상품의 단가가 같아 막대 길이가 모두 같습니다.');
    else setText('barNote', '막대 길이는 최고가 ' + r.worstId + '(' + worstItem.unitPriceText + ') = 100% 기준입니다. 1위 ' + r.bestId +
      '(' + bestItem.unitPriceText + ')와의 차이는 ' + fmtUnitPrice0(r.spreadCents) + '/' + unitTagOf(r) + '입니다.');
  }

  function renderTable(r) {
    var box = $('cmpTable');
    if (!box) return;
    if (!r.comparable) {
      box.innerHTML = '<p class="bars-empty">' + (r.ok ? '상품을 하나 더 입력하면 순위표가 나옵니다.' : '상품을 입력하면 순위별 정리표가 여기에 나옵니다.') + '</p>';
      setText('tableNote', '‘1위 대비’는 1위 단가보다 몇 % 비싼지, 그 아래 금액은 같은 양을 1위 단가로 샀을 때와 비교한 금액입니다.');
      return;
    }
    var valid = validSorted(r);
    var rows = valid.map(function (it) {
      var nm = it.name ? esc(it.name) : ('상품 ' + it.id);
      var rankTxt = it.rank === 1 ? (r.hasTieBest ? '공동 1위' : '1위') : (it.rank + '위');
      var diff = it.isBest ? '최저가' : (it.diffText + ' 비쌈');
      var same = it.isBest ? '1위' : (it.extraWon > 0 ? '+' + fmtInt(it.extraWon) + '원' : '0원');
      return '<tr>' +
        '<td><b class="cmp-rank' + (it.isBest ? ' is-win' : '') + '">' + rankTxt + '</b> <b>' + it.id + '</b> ' + nm + '</td>' +
        '<td class="num-right">' + fmtInt(it.price) + '원</td>' +
        '<td class="num-right">' + esc(it.totalText) + '</td>' +
        '<td class="num-right"><b>' + esc(it.unitPriceText) + '</b></td>' +
        '<td class="num-right ' + (it.isBest ? 'is-win' : 'is-loss') + '">' + esc(diff) + '<span class="cell-sub">' + esc(same) + '</span></td>' +
        '</tr>';
    }).join('');
    var missing = r.items.filter(function (it) { return !it.blank && !it.valid; }).length;
    box.innerHTML = '<table class="data-table data-table--cmp cmp-table">' +
      '<caption class="sr-only">상품별 단가 정리</caption>' +
      '<thead><tr><th scope="col">상품 · 순위</th><th scope="col">가격</th><th scope="col">총량</th><th scope="col">단가(' + esc(r.unitLabel) + ')</th><th scope="col">1위 대비</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>';
    setText('tableNote', '‘1위 대비’는 1위 단가보다 몇 % 비싼지, 그 아래 금액(+1,002원)은 같은 양을 1위 단가로 샀을 때와 비교한 금액입니다.' +
      (missing ? ' 입력이 덜 된 상품 ' + missing + '개는 표에서 빠졌습니다.' : ''));
  }

  function renderBaselineOptions(r) {
    var sel = $('baselineSel');
    if (!sel) return;
    var tag = unitTagOf(r);
    var opts = [{ v: 'auto', t: '자동 — 최고가 상품' + (r.comparable ? ' (' + r.worstId + ')' : '') }];
    r.items.forEach(function (it) {
      if (!it.valid) return;
      var nm = it.name ? (it.name.length > 14 ? it.name.slice(0, 14) + '…' : it.name) : ('상품 ' + it.id);
      opts.push({ v: it.id, t: it.id + ' · ' + nm + ' (' + it.unitPriceText + '/' + tag + ')' });
    });
    var sig = opts.map(function (o) { return o.v + '|' + o.t; }).join('||');
    if (sig !== lastBaselineSig) {
      lastBaselineSig = sig;
      sel.innerHTML = opts.map(function (o) { return '<option value="' + o.v + '">' + esc(o.t) + '</option>'; }).join('');
    }
    var want = state.baseline || 'auto';
    var exists = opts.some(function (o) { return o.v === want; });
    sel.value = exists ? want : 'auto';
  }

  /* ── 요약 텍스트 ──────────────────────────────────────────── */
  function buildShareText(r) {
    if (!r || !r.ok) return '가격과 수량을 입력하면 비교 요약이 여기에 표시됩니다.';
    var tag = unitTagOf(r);
    var lines = [];
    lines.push('🛒 용량별 단가 비교 — ' + r.unitLabel + ' (' + r.modeLabel + (r.isSheet ? ' · ' + r.modeSub : '') + ')');
    if (!r.comparable) {
      var only = r.items.filter(function (it) { return it.valid; })[0];
      lines.push('· ' + only.id + ' ' + itemName(only) + ': ' + fmtKrw(only.price) + ' → ' + only.unitPriceText + '/' + tag + ' (총 ' + only.totalText + ')');
      lines.push('· 상품을 하나 더 넣으면 최저가와 절약률을 비교합니다.');
      lines.push('https://ufssdf987-creator.github.io/unit-price-calc/');
      return lines.join('\n');
    }
    var valid = validSorted(r);
    valid.forEach(function (it) {
      var rankTxt = it.rank === 1 ? (r.hasTieBest ? '공동 1위' : '🥇 1위') : (it.rank + '위');
      var extra = it.isBest ? '' : ' (' + it.diffText + ')';
      lines.push('· ' + rankTxt + ' ' + it.id + ' ' + itemName(it) + ': ' + fmtKrw(it.price) + ' → ' + it.unitPriceText + '/' + tag + extra);
    });
    if (r.allTied) {
      lines.push('모든 상품의 단가가 ' + findItem(r, r.bestId).unitPriceText + '/' + tag + '로 같습니다.');
    } else {
      lines.push('최고가 대비 ' + r.savingsText + ' 절약 (최고 ' + r.worstId + ' ' + findItem(r, r.worstId).unitPriceText + '/' + tag + ' → 1위 ' + r.bestId + ' ' + findItem(r, r.bestId).unitPriceText + '/' + tag + ')');
      if (r.oneTimeSaving > 0) {
        lines.push('· 기준 ' + r.baselineId + '(' + fmtKrw(r.baselinePrice) + '): 같은 양(' + r.baselineTotalText + ') 사면 ' + fmtKrw(r.costAtBestBaseline) +
          ' → 1회 ' + fmtKrw(r.oneTimeSaving) + ' · 한 달 ' + r.monthlyCount + '회 ' + fmtKrw(r.monthlySaving) + ' 절약');
      } else {
        lines.push('· 기준 ' + r.baselineId + '은 이미 1위 단가입니다.');
      }
    }
    lines.push('https://ufssdf987-creator.github.io/unit-price-calc/');
    return lines.join('\n');
  }

  function renderBackup(r) {
    var shareAmount = $('shareAmount');
    var tag = unitTagOf(r);
    if (r.ok && r.comparable) {
      var bestItem = findItem(r, r.bestId);
      setText('shareAmount', bestItem.unitPriceText + '/' + tag);
      setText('shareSub', '최고가 대비 ' + r.savingsText + ' 절약 · 기준 ' + r.baselineId + ' → 1위 ' + r.bestId + ' · 1회 ' + fmtKrw(r.oneTimeSaving) + ' · 월 ' + fmtKrw(r.monthlySaving));
      var nm = itemName(bestItem);
      if (nm.length > 12) nm = nm.slice(0, 12) + '…';
      setText('shareBest', r.bestId + ' ' + nm, 'is-brand is-big');
    } else if (r.ok) {
      var only = r.items.filter(function (it) { return it.valid; })[0];
      setText('shareAmount', only.unitPriceText + '/' + tag);
      setText('shareSub', only.id + ' ' + itemName(only) + ' · ' + fmtKrw(only.price) + ' · 총 ' + only.totalText + ' (상품 1개)');
      var nm1 = itemName(only);
      if (nm1.length > 12) nm1 = nm1.slice(0, 12) + '…';
      setText('shareBest', only.id + ' ' + nm1, 'is-brand is-big');
    } else {
      setText('shareAmount', '—');
      setText('shareSub', '상품을 입력하면 요약이 여기에 나옵니다.');
      setText('shareBest', '—', 'is-brand is-big');
    }
    setText('shareSave', r.ok && r.comparable ? fmtKrw(r.oneTimeSaving) : '—', r.ok && r.comparable && r.oneTimeSaving > 0 ? 'is-win' : '');
    setText('shareMonth', r.ok && r.comparable ? fmtKrw(r.monthlySaving) : '—', r.ok && r.comparable && r.monthlySaving > 0 ? 'is-win' : '');
    setText('shareMonthSub', '월 ' + (r.monthlyCount || 1) + '회 기준');
    setText('shareText', buildShareText(r));
    setText('backupSaved', state.savedAt ? fmtDateTime(state.savedAt) : '—');
  }

  /* ── 저장 기록 ────────────────────────────────────────────── */
  function renderSaved() {
    var list = $('savedList');
    var empty = $('savedEmpty');
    var cnt = $('savedCount');
    if (!list) return;
    if (cnt) cnt.textContent = state.saved.length + ' / ' + UP.RULES.maxSaved;
    if (!state.saved.length) {
      list.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    list.innerHTML = state.saved.map(function (s) {
      var snap = { mode: s.mode, sub: s.sub, products: s.products, monthlyCount: s.monthlyCount, baseline: s.baseline };
      var r = UP.calc(snap);
      var m = UP.meta(s.mode, s.sub);
      var sum;
      if (r.comparable) {
        var bestItem = findItem(r, r.bestId);
        sum = r.unitLabel + ' · 1위 <b>' + r.bestId + ' ' + esc(bestItem.unitPriceText) + '</b> · 최고가 대비 <b>' + r.savingsText + '</b> 절약 · 1회 ' + fmtInt(r.oneTimeSaving) + '원';
      } else if (r.ok) {
        var one = r.items.filter(function (it) { return it.valid; })[0];
        sum = r.unitLabel + ' · 단가 <b>' + esc(one.unitPriceText) + '</b> (상품 1개)';
      } else {
        sum = '가격·수량을 입력하면 비교됩니다';
      }
      return '<article class="saved-item" data-id="' + esc(s.id) + '">' +
        '<div class="saved-head"><strong>' + esc(s.name) + '</strong><span class="saved-date">' + esc(fmtDateTime(s.savedAt)) + '</span></div>' +
        '<p class="saved-sum">' + esc(m.modeLabel) + (m.isSheet ? ' · ' + esc(m.modeSub) : '') + ' · ' + sum + '</p>' +
        '<div class="saved-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" data-act="load" data-id="' + esc(s.id) + '">불러오기</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-act="copy" data-id="' + esc(s.id) + '">요약 복사</button>' +
        '<button type="button" class="btn btn-secondary btn-sm btn-danger" data-act="del" data-id="' + esc(s.id) + '">삭제</button>' +
        '</div></article>';
    }).join('');
  }

  function saveCurrentSet(name) {
    var r = lastCalc || UP.calc(state);
    if (!r.ok || r.validCount === 0) { toast('먼저 상품 가격과 수량을 입력하세요'); return; }
    if (state.saved.length >= UP.RULES.maxSaved) { toast('저장은 최대 ' + UP.RULES.maxSaved + '개까지 — 오래된 기록을 지우고 다시 저장하세요'); return; }
    var now = Date.now();
    var id = 's' + now.toString(36);
    while (state.saved.some(function (s) { return s.id === id; })) { now += 1; id = 's' + now.toString(36); }
    var item = UP.makeSavedItem(state, name || '', now, id);
    state.saved.unshift(item);
    save();
    renderSaved();
    toast('“' + item.name + '” 저장했습니다 (' + state.saved.length + '/' + UP.RULES.maxSaved + ')');
  }

  function loadSaved(item) {
    state.mode = item.mode;
    state.sub = item.sub;
    state.products = item.products.map(function (p) {
      return { name: p.name, price: p.price, amount: p.amount, unit: p.unit, extra: p.extra, bundle: p.bundle };
    });
    state.monthlyCount = item.monthlyCount || '1';
    state.baseline = item.baseline || 'auto';
    paintChips();
    renderRows();
    save();
    renderResults();
    setTab('calc');
    toast('“' + item.name + '” 불러왔습니다');
  }

  function deleteSaved(id) {
    var item = null;
    state.saved.forEach(function (s) { if (s.id === id) item = s; });
    if (!item) return;
    if (!window.confirm('저장한 “' + item.name + '” 기록을 지울까요?')) return;
    state.saved = state.saved.filter(function (s) { return s.id !== id; });
    save();
    renderSaved();
    toast('기록을 지웠습니다');
  }

  /* ── 예시 결과 표 ─────────────────────────────────────────── */
  function renderPresetTable() {
    var box = $('presetTable');
    if (!box) return;
    var rows = UP.RULES.presets.map(function (pr) {
      var ps = UP.presetState(pr.key);
      var r = UP.calc(ps);
      var bestItem = findItem(r, r.bestId);
      return '<tr>' +
        '<td><b>' + esc(pr.short) + '</b><span class="cell-sub">' + esc(pr.label) + '</span></td>' +
        '<td>' + esc(r.unitLabel) + '</td>' +
        '<td>' + r.bestId + ' · ' + esc(bestItem.unitPriceText) + '</td>' +
        '<td class="' + (r.savingsTenths > 0 ? 'is-win' : '') + '">' + esc(r.savingsText) + '</td>' +
        '<td>' + fmtInt(r.oneTimeSaving) + '원</td>' +
        '</tr>';
    }).join('');
    box.innerHTML = '<table class="data-table data-table--left data-table--preset">' +
      '<caption class="sr-only">자주 사는 예시 5종 계산 결과</caption>' +
      '<thead><tr><th scope="col">예시</th><th scope="col">기준</th><th scope="col">1위 · 단가</th><th scope="col">절약률</th><th scope="col">1회 절약</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table>';
  }

  /* ── 전체 렌더 ────────────────────────────────────────────── */
  function renderResults() {
    var r = UP.calc(state);
    lastCalc = r;
    renderRowsResult(r);
    renderSummary(r);
    renderBars(r);
    renderTable(r);
    renderBaselineOptions(r);
    renderBackup(r);
  }

  function renderAll() {
    paintChips();
    renderRows();
    renderSaved();
    renderResults();
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || 0;
    renderAll();
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = UP.parseBackup(String(reader.result || ''));
      if (!res.ok) { toast(res.error || '불러오지 못했습니다'); return; }
      applyState(res.data);
      save();
      toast('불러왔습니다 — 입력값과 기록을 채웠어요');
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file, 'utf-8');
  }

  function fillSample() {
    applyPreset(DEFAULT_PRESET);
  }

  function clearAll() {
    if (!window.confirm('저장된 입력값과 비교 기록을 모두 지울까요? 이 기기에만 저장된 값이 사라집니다.')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    state = blankState();
    state.savedAt = 0;
    renderAll();
    toast('전체 초기화했습니다');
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
    downloadFile('unit-price-calc-backup-' + stamp + '.json', JSON.stringify(UP.toBackup(state), null, 2), 'application/json');
  }

  function shareSummary() {
    var text = buildShareText(lastCalc || UP.calc(state));
    if (navigator.share) {
      navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* 취소 */ });
      return;
    }
    copyText(text);
  }

  /* ── 이벤트 ───────────────────────────────────────────────── */
  function addProduct() {
    if (state.products.length >= UP.RULES.maxProducts) return;
    var m = UP.meta(state.mode, state.sub);
    state.products.push(UP.blankProduct(m));
    renderRows();
    save();
    renderResults();
    toast(UP.RULES.ids[state.products.length - 1] + ' 상품을 추가했습니다');
    var list = $('productList');
    if (list) {
      var rows = list.querySelectorAll('.p-row');
      var last = rows[rows.length - 1];
      if (last) {
        var inp = last.querySelector('[data-field="price"]');
        if (inp) { try { inp.focus(); } catch (e) { /* ignore */ } }
      }
    }
  }
  function removeProduct(idx) {
    if (state.products.length <= UP.RULES.minProducts) return;
    var removed = UP.RULES.ids[idx];
    state.products.splice(idx, 1);
    state.baseline = 'auto';  /* 상품이 밀리면 옛 A~F 선택이 다른 상품을 가리키므로 자동으로 되돌림 */
    renderRows();
    save();
    renderResults();
    toast(removed + ' 상품을 삭제했습니다');
  }

  function initInputs() {
    var list = $('productList');
    if (list) {
      list.addEventListener('input', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var row = t.closest ? t.closest('.p-row') : null;
        if (!row) return;
        var idx = parseInt(row.getAttribute('data-idx'), 10);
        var field = t.getAttribute('data-field');
        if (!field || field === 'unit' || !state.products[idx]) return;
        if (field === 'name') state.products[idx].name = String(t.value || '').slice(0, 40);
        else state.products[idx][field] = pkFormatInput(t);
        save();
        renderResults();
      });
      list.addEventListener('change', function (e) {
        var t = e.target;
        if (!t || t.getAttribute('data-field') !== 'unit') return;
        var row = t.closest ? t.closest('.p-row') : null;
        if (!row) return;
        var idx = parseInt(row.getAttribute('data-idx'), 10);
        if (!state.products[idx]) return;
        state.products[idx].unit = t.value;
        save();
        renderResults();
      });
      list.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-act="del"]') : null;
        if (!btn) return;
        var row = btn.closest('.p-row');
        if (!row) return;
        removeProduct(parseInt(row.getAttribute('data-idx'), 10));
      });
    }

    var mc = $('monthlyCount');
    if (mc) mc.addEventListener('input', function () {
      state.monthlyCount = pkFormatInput(mc);
      save();
      renderResults();
    });
    var bs = $('baselineSel');
    if (bs) bs.addEventListener('change', function () {
      state.baseline = bs.value || 'auto';
      save();
      renderResults();
    });

    $$('#modeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = b.getAttribute('data-mode');
        if (mode === state.mode) return;
        var sub = mode === 'sheet' ? (state.sub || 'ea') : state.sub;
        applyMode(mode, sub);
      });
    });
    $$('#subChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var sub = b.getAttribute('data-sub');
        if (state.mode === 'sheet' && UP.meta(state.mode, state.sub).sub === sub) return;
        applyMode('sheet', sub);
      });
    });
    $$('#presetChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { applyPreset(b.getAttribute('data-preset')); });
    });

    var addBtn = $('addBtn');
    if (addBtn) addBtn.addEventListener('click', addProduct);
  }

  function initButtons() {
    var ids = {
      sampleBtnTop: fillSample, sampleBtn: fillSample,
      exportJsonBtn: exportJSON, clearAllBtn: clearAll,
      copySummaryBtn: function () { copyText(buildShareText(lastCalc || UP.calc(state)), '요약을 복사했습니다'); },
      saveQuickBtn: function () { saveCurrentSet(''); },
      shareCopyBtn: function () { copyText(buildShareText(lastCalc || UP.calc(state)), '요약을 복사했습니다'); },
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
    var doSaveSet = function () {
      var nameEl = $('saveName');
      var nm = nameEl ? String(nameEl.value || '').trim() : '';
      saveCurrentSet(nm);
      if (nameEl) nameEl.value = '';
    };
    var saveSetBtn = $('saveSetBtn');
    if (saveSetBtn) saveSetBtn.addEventListener('click', doSaveSet);
    var saveName = $('saveName');
    if (saveName) saveName.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doSaveSet(); }
    });
    var savedList = $('savedList');
    if (savedList) savedList.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var id = btn.getAttribute('data-id');
      var item = null;
      state.saved.forEach(function (s) { if (s.id === id) item = s; });
      if (!item) return;
      var act = btn.getAttribute('data-act');
      if (act === 'load') loadSaved(item);
      else if (act === 'copy') {
        var r = UP.calc({ mode: item.mode, sub: item.sub, products: item.products, monthlyCount: item.monthlyCount, baseline: item.baseline });
        copyText(buildShareText(r), '“‘' + item.name + '’ 요약을 복사했습니다”');
      } else if (act === 'del') deleteSaved(id);
    });
    /* 탭을 누를 때 기록 목록을 최신 계산으로 다시 그린다 */
    var tabSaved = $('tab-saved');
    if (tabSaved) tabSaved.addEventListener('click', renderSaved);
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
    initInputs();
    initButtons();
    renderPresetTable();
    renderAll();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
