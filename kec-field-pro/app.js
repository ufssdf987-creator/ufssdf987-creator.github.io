/*!
 * app.js — KEC 전기 현장 실무 계산기 화면 제어
 * 계산은 calc.js(KECCalc)가 담당하고, 이 파일은 입력·표시·견적서·인쇄만 다룹니다.
 */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var C = window.KECCalc;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var STORE_INPUTS = 'kec.inputs.v1';
  var STORE_QUOTE = 'kec.quote.v1';
  var STORE_THEME = 'kec.theme';

  /* ══════════════════════════════════════════════════════
   * 상태
   * ══════════════════════════════════════════════════════ */
  var state = {
    system: '1p220',
    inputMode: 'kW',
    kw: '4.4',
    amp: '20',
    pf: '1.0',
    len: '30',
    margin: '0',
    loadType: 'other',
    insulation: 'xlpe',
    method: 'B1',
    ambient: '30',
    circuits: '1',
    breakerType: 'MCCB',
    dropMode: 'simple',
    tempMode: false,
    lengthCredit: true,
    includePE: true,
    vatMode: 'excluded',
    sqOverride: null
  };

  var quote = {
    site: '', client: '', date: '', valid: '', writer: '', phone: '', note: '',
    items: []
  };

  var lastResult = null;
  var lastBasisText = '';

  /* ══════════════════════════════════════════════════════
   * 저장 / 복원
   * ══════════════════════════════════════════════════════ */
  function saveInputs() {
    try { localStorage.setItem(STORE_INPUTS, JSON.stringify(state)); } catch (e) { /* 저장소 차단 */ }
  }

  function loadInputs() {
    try {
      var raw = localStorage.getItem(STORE_INPUTS);
      if (!raw) return;
      var saved = JSON.parse(raw);
      Object.keys(state).forEach(function (k) {
        if (saved[k] !== undefined) state[k] = saved[k];
      });
    } catch (e) { /* 무시 */ }
  }

  function saveQuote() {
    try { localStorage.setItem(STORE_QUOTE, JSON.stringify(quote)); } catch (e) { /* 저장소 차단 */ }
  }

  function loadQuote() {
    try {
      var raw = localStorage.getItem(STORE_QUOTE);
      if (!raw) return;
      var saved = JSON.parse(raw);
      Object.keys(quote).forEach(function (k) {
        if (saved[k] !== undefined) quote[k] = saved[k];
      });
      if (!Array.isArray(quote.items)) quote.items = [];
    } catch (e) { quote.items = []; }
  }

  /* ══════════════════════════════════════════════════════
   * 입력 동기화
   * ══════════════════════════════════════════════════════ */
  function readNumeric(str) {
    return String(str == null ? '' : str).replace(/[^0-9.\-]/g, '');
  }

  function bindInput(id, key, opts) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', function () {
      if (opts && opts.numeric) {
        var cleaned = readNumeric(el.value);
        if (cleaned !== el.value) el.value = cleaned;
        state[key] = cleaned;
      } else {
        state[key] = el.value;
      }
      onInputChanged();
    });
    if (el.type === 'checkbox') {
      el.addEventListener('change', function () {
        state[key] = el.checked;
        onInputChanged();
      });
    }
  }

  function onInputChanged() {
    state.sqOverride = null;
    saveInputs();
    updateCurrentHint();
    runCalc(true);
  }

  function syncControls() {
    // 세그먼트
    $$('.seg__btn[data-system]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-system') === state.system); });
    $$('.mini-seg__btn[data-inputmode]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-inputmode') === state.inputMode); });
    $$('.seg__btn[data-loadtype]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-loadtype') === state.loadType); });
    $$('.seg__btn[data-insulation]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-insulation') === state.insulation); });
    $$('.seg__btn[data-dropmode]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-dropmode') === state.dropMode); });
    $$('.seg__btn[data-vat]').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-vat') === state.vatMode); });

    // 값
    setVal('kw', state.kw);
    setVal('amp', state.amp);
    setVal('pf', state.pf);
    setVal('len', state.len);
    setVal('margin', state.margin);
    setVal('method', state.method);
    setVal('ambient', state.ambient);
    setVal('circuits', state.circuits);
    setVal('breakerType', state.breakerType);
    setCheck('tempMode', state.tempMode);
    setCheck('lengthCredit', state.lengthCredit);
    setCheck('includePE', state.includePE);

    var wrapKw = document.getElementById('wrapKw');
    var wrapAmp = document.getElementById('wrapAmp');
    if (wrapKw) wrapKw.hidden = state.inputMode !== 'kW';
    if (wrapAmp) wrapAmp.hidden = state.inputMode !== 'A';
  }

  function setVal(id, v) {
    var el = document.getElementById(id);
    if (el && el.value !== String(v)) el.value = v;
  }

  function setCheck(id, v) {
    var el = document.getElementById(id);
    if (el) el.checked = !!v;
  }

  function updateCurrentHint() {
    var el = document.getElementById('currentHint');
    if (!el) return;
    var sys = C.SYSTEMS[state.system];
    var pf = Math.min(1, Math.max(0.1, parseFloat(state.pf) || 1));
    var r = C.calculate(inputPayload());
    var line = 'IB = ' + C.round(r.ib, 1) + ' A';
    if (state.inputMode === 'kW') {
      line = (sys.k === 2 ? 'I = P ÷ (220 × 역률) = ' : 'I = P ÷ (√3 × 380 × 역률) = ') + C.round(r.ib, 1) + ' A';
    } else {
      line = '부하전류를 직접 입력했습니다 · 역률 ' + pf;
    }
    el.textContent = line;
  }

  function inputPayload() {
    return {
      system: state.system,
      inputMode: state.inputMode,
      kw: parseFloat(state.kw) || 0,
      current: parseFloat(state.amp) || 0,
      pf: parseFloat(state.pf) || 1,
      length: parseFloat(state.len) || 0,
      margin: parseFloat(state.margin) || 0,
      loadType: state.loadType,
      supply: 'low',
      insulation: state.insulation,
      method: state.method,
      ambient: parseFloat(state.ambient) || 30,
      circuits: parseFloat(state.circuits) || 1,
      breakerType: state.breakerType,
      dropMode: state.dropMode,
      tempMode: state.tempMode ? 'oper' : 'std',
      lengthCredit: state.lengthCredit,
      includePE: state.includePE
    };
  }

  /* ══════════════════════════════════════════════════════
   * 계산 · 표시
   * ══════════════════════════════════════════════════════ */
  function runCalc(silent) {
    if (!C) return;
    var payload = inputPayload();
    var r = C.calculate(payload);
    lastResult = r;
    renderResult(r, payload);
    renderTable(r, payload);
    if (!silent) renderQuoteTotals();
    updateQuoteBasis(r);
  }

  function insulationLabel(key) {
    return key === 'pvc' ? 'PVC 70℃' : 'XLPE 90℃';
  }

  function breakerLabel(r) {
    var b = r.breaker;
    if (b.type === 'MCB') return b.at + 'A MCB';
    return (b.af ? b.af + 'AF/' : '') + b.at + 'AT';
  }

  function breakerTypeName(r) {
    if (r.breaker.type === 'MCB') return '주택용 MCB';
    if (r.breaker.type === 'ELB') return '누전차단기 ELB';
    return '산업용 MCCB';
  }

  function renderResult(r, payload) {
    var sys = r.system;
    var sq = r.sq;
    var iz = r.iz;
    var drop = r.drop;
    var sub = document.getElementById('resultSub');
    if (sub) {
      sub.textContent = sys.name + ' · ' + C.round(r.ib, 1) + 'A · ' + C.round(r.length, 0) + 'm · ' +
        insulationLabel(r.insulation) + ' ' + r.method + ' ' + r.ambient + '℃ ' + r.circuits + '회로';
    }

    // 사용자가 표에서 다른 굵기를 고른 경우
    var override = state.sqOverride;
    var manual = override && Math.abs(override - sq) > 1e-9;
    if (manual) {
      var izAlt = C.ampacity({
        sq: override, insulation: payload.insulation, method: payload.method,
        conductors: sys.conductors === 2 ? 2 : 3, ambient: payload.ambient, circuits: payload.circuits
      });
      var dropAlt = C.voltageDrop({
        system: sys.key, sq: override, current: r.ib, length: payload.length, pf: r.pf,
        insulation: payload.insulation, tempMode: payload.tempMode, mode: payload.dropMode
      });
      sq = override; iz = izAlt; drop = dropAlt;
    }

    var sqEl = document.getElementById('resSq');
    if (sqEl) sqEl.innerHTML = sq + '<small>㎟</small>';
    var sqNote = document.getElementById('resSqNote');
    if (sqNote) {
      sqNote.textContent = manual
        ? '표에서 직접 선택한 굵기'
        : (r.sqAmp > r.sqVd ? '허용전류 기준' : r.sqVd > r.sqAmp ? '전압강하 기준' : '허용전류·전압강하 동시 충족');
    }

    setText('resBreaker', breakerLabel(r));
    var bNote = document.getElementById('resBreakerNote');
    if (bNote) {
      var typeTxt = breakerTypeName(r);
      bNote.textContent = typeTxt + ' · ' + r.breaker.poles + 'P · 규약동작 I₂ = ' + r.breaker.i2Factor + '×IN';
    }

    setText('resDrop', C.round(drop.percent, 2) + '%');
    var dNote = document.getElementById('resDropNote');
    if (dNote) dNote.textContent = C.round(drop.volts, 2) + ' V / 허용 ' + r.limit.pct + '%';

    setText('resIb', C.round(r.ib, 1) + ' A');
    setText('resIz', C.round(iz.iz, 1) + ' A');
    setText('resPe', C.peSize(sq) + ' ㎟');
    var wires = sys.conductors + (payload.includePE === false ? 0 : 1);
    setText('resMeter', C.round(r.length * wires, 0) + ' m');

    // 근거
    var limitTxt = r.limit.manual
      ? '직접 입력 ' + r.limit.pct + '%'
      : (r.limit.supply === 'high' ? '고압 이상 수전' : '저압 수전') + '·' + (r.limit.loadType === 'lighting' ? '조명' : '기타') +
        ' ' + r.limit.base + '%' + (r.limit.extra ? ' + ' + r.limit.extra + '%(100m 초과 가산)' : '');
    var f = drop.formula;
    var ampRow = '표 ' + iz.base + 'A × 온도 ' + iz.tempFactor.toFixed(2) + ' × 집합 ' + iz.groupFactor.toFixed(2) + ' = ' + C.round(iz.iz, 1) + 'A';

    var basis = [];
    basis.push('<b>적용 허용 전압강하</b> ' + limitTxt + ' <span class="nowrap">(KEC 232.3.9 표 232.3-1)</span>');
    basis.push('<b>전압강하</b> <code>' + escapeHtml(f) + '</code> → ' + C.round(drop.volts, 2) + ' V = ' + C.round(drop.percent, 2) + '%');
    basis.push('<b>허용전류</b> ' + insulationLabel(iz.insulation) + ' ' + iz.method + ' ' + sq + '㎟ · ' + ampRow + ' (KS C IEC 60364-5-52)');
    basis.push('<b>과부하 협조</b> IB ' + C.round(r.ib, 1) + 'A ≤ IN ' + r.breaker.at + 'A ' + (r.breaker.coordIn ? '≤' : '>') + ' IZ ' + C.round(iz.iz, 1) +
      'A · I₂ ' + C.round(r.breaker.i2, 1) + 'A ' + (r.breaker.coordI2 ? '≤' : '>') + ' 1.45IZ ' + C.round(1.45 * iz.iz, 1) + 'A <span class="nowrap">(KEC 212.4.1)</span>');
    var el = document.getElementById('resBasis');
    if (el) el.innerHTML = basis.join('<br>');

    // 경고
    var warn = r.warnings.slice();
    if (manual) {
      if (iz.iz < r.breaker.at - 1e-9) warn.push('선택한 ' + sq + '㎟의 보정 허용전류(' + C.round(iz.iz, 1) + 'A)가 차단기 정격(' + r.breaker.at + 'A)보다 작습니다. KEC 212.4.1 ① 조건 위반.');
      if (drop.percent > r.limit.pct + 1e-9) warn.push('선택한 ' + sq + '㎟의 전압강하(' + C.round(drop.percent, 2) + '%)가 허용치(' + r.limit.pct + '%)를 넘습니다.');
      if (!warn.length) warn.push('추천 굵기(' + r.sq + '㎟) 대신 ' + sq + '㎟를 선택했습니다. 허용전류·전압강하 기준을 모두 만족합니다.');
    }
    var wl = document.getElementById('resWarn');
    if (wl) {
      if (warn.length) {
        wl.hidden = false;
        wl.innerHTML = warn.map(function (w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('');
      } else {
        wl.hidden = true;
        wl.innerHTML = '';
      }
    }

    var notes = document.getElementById('resNotes');
    if (notes) {
      notes.innerHTML = r.notes.map(function (n) { return '<span>' + escapeHtml(n) + '</span>'; }).join('') +
        (manual ? '<span><button class="linkish" type="button" id="btnClearSq">추천 굵기(' + r.sq + '㎟)로 되돌리기</button></span>' : '');
      var btn = document.getElementById('btnClearSq');
      if (btn) btn.addEventListener('click', function () { state.sqOverride = null; runCalc(true); });
    }

    lastBasisText = buildBasisText(r, iz, drop, sq);
  }

  function buildBasisText(r, iz, drop, sq) {
    var sys = r.system;
    return [
      '[KEC 현장 계산] ' + sys.name,
      '부하전류 IB ' + C.round(r.ib, 1) + ' A / 거리 ' + C.round(r.length, 0) + ' m',
      '전선 ' + insulationLabel(iz.insulation) + ' ' + sq + '㎟ (' + iz.method + ', ' + iz.ambient + '℃, ' + iz.circuits + '회로)',
      '전압강하 ' + C.round(drop.volts, 2) + ' V (' + C.round(drop.percent, 2) + '%) / 허용 ' + r.limit.pct + '%',
      '차단기 ' + breakerLabel(r) + ' (' + r.breaker.poles + 'P)',
      '보호도체 PE ' + C.peSize(sq) + ' ㎟',
      '근거: KEC 232.3.9·212.4.1·142.3.2, KS C IEC 60364-5-52'
    ].join('\n');
  }

  function renderTable(r, payload) {
    var body = document.getElementById('sqTableBody');
    if (!body) return;
    var sub = document.getElementById('tableSub');
    if (sub) {
      sub.textContent = insulationLabel(r.insulation) + ' · ' + r.method + ' · ' + r.ambient + '℃ · ' + r.circuits + '회로 · 차단기 ' + r.breaker.at + 'A 기준';
    }
    var rows = r.table.map(function (row) {
      var ok = row.ampOk && row.dropOk;
      var cls = row.sq === lastResult.sq ? ' class="is-selected"' : '';
      return '<tr' + cls + ' data-sq="' + row.sq + '">' +
        '<td>' + row.sq + '㎟</td>' +
        '<td>' + row.base + '</td>' +
        '<td>' + C.round(row.iz, 1) + '</td>' +
        '<td>' + C.round(row.volts, 2) + '</td>' +
        '<td>' + C.round(row.percent, 2) + '</td>' +
        '<td><span class="tag ' + (ok ? 'tag--ok' : 'tag--no') + '">' + (ok ? '적합' : '부적합') + '</span></td>' +
        '</tr>';
    }).join('');
    body.innerHTML = rows;
    $$('tr[data-sq]', body).forEach(function (tr) {
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', function () {
        var v = parseFloat(tr.getAttribute('data-sq'));
        state.sqOverride = (lastResult && Math.abs(v - lastResult.sq) < 1e-9) ? null : v;
        runCalc(true);
      });
    });
  }

  function updateQuoteBasis(r) {
    var el = document.getElementById('quoteBasis');
    if (el) el.innerHTML = escapeHtml(buildBasisText(r, r.iz, r.drop, r.sq)).replace(/\n/g, '<br>');
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function escapeAttr(s) {
    return escapeHtml(s == null ? '' : s);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ══════════════════════════════════════════════════════
   * 견적서
   * ══════════════════════════════════════════════════════ */
  function blankItem() {
    return { name: '', spec: '', qty: '1', unitPrice: '' };
  }

  function renderItems() {
    var body = document.getElementById('itemsBody');
    if (!body) return;
    if (!quote.items.length) {
      body.innerHTML = '<tr><td colspan="6" class="hint" style="padding:14px 6px;">아직 항목이 없습니다. 계산 탭에서 <strong>견적 항목에 담기</strong>를 누르거나 빈 항목을 추가하세요.</td></tr>';
      renderQuoteTotals();
      return;
    }
    body.innerHTML = quote.items.map(function (it, i) {
      return '<tr data-i="' + i + '">' +
        '<td><input type="text" data-f="name" value="' + escapeAttr(it.name) + '" placeholder="품명"></td>' +
        '<td><input type="text" data-f="spec" value="' + escapeAttr(it.spec) + '" placeholder="규격"></td>' +
        '<td><input type="text" inputmode="decimal" class="q-num" data-f="qty" value="' + escapeAttr(it.qty) + '"></td>' +
        '<td><input type="text" inputmode="decimal" class="q-num" data-f="unitPrice" value="' + escapeAttr(it.unitPrice) + '" placeholder="0"></td>' +
        '<td class="q-amount">' + C.won(amountOf(it)) + '</td>' +
        '<td><button class="q-del" type="button" aria-label="이 항목 삭제" data-del="' + i + '">×</button></td>' +
        '</tr>';
    }).join('');

    $$('#itemsBody input').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var tr = inp.closest('tr');
        var idx = parseInt(tr.getAttribute('data-i'), 10);
        var field = inp.getAttribute('data-f');
        var val = inp.value;
        if (field === 'qty' || field === 'unitPrice') {
          val = readNumeric(val);
          if (val !== inp.value) inp.value = val;
        }
        quote.items[idx][field] = val;
        tr.querySelector('.q-amount').textContent = C.won(amountOf(quote.items[idx]));
        renderQuoteTotals();
        saveQuote();
      });
    });
    $$('#itemsBody [data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-del'), 10);
        quote.items.splice(idx, 1);
        saveQuote();
        renderItems();
      });
    });
    renderQuoteTotals();
  }

  function amountOf(it) {
    return C.itemAmount({ qty: parseFloat(it.qty) || 0, unitPrice: parseFloat(it.unitPrice) || 0 });
  }

  function renderQuoteTotals() {
    var t = C.quoteTotals(quote.items.map(function (it) {
      return { qty: parseFloat(it.qty) || 0, unitPrice: parseFloat(it.unitPrice) || 0 };
    }), state.vatMode === 'included');
    setText('qSupply', C.won(t.supply) + ' 원');
    setText('qVat', C.won(t.vat) + ' 원');
    setText('qTotal', C.won(t.total) + ' 원');
  }

  function syncQuoteFields() {
    var map = { qSite: 'site', qClient: 'client', qDate: 'date', qValid: 'valid', qWriter: 'writer', qPhone: 'phone', qNote: 'note' };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = quote[map[id]] || '';
    });
    if (!quote.date) {
      var el = document.getElementById('qDate');
      if (el && !el.value) {
        var d = new Date();
        var iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        el.value = iso;
        quote.date = iso;
      }
    }
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function bindQuoteFields() {
    var map = { qSite: 'site', qClient: 'client', qDate: 'date', qValid: 'valid', qWriter: 'writer', qPhone: 'phone', qNote: 'note' };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () {
        quote[map[id]] = el.value;
        saveQuote();
      });
    });
  }

  function addFromResult() {
    if (!lastResult) return;
    var r = lastResult;
    var sq = state.sqOverride || r.sq;
    var wires = r.system.conductors + (state.includePE ? 1 : 0);
    var meters = Math.ceil(r.length * wires);
    var insName = r.insulation === 'pvc' ? (r.method === 'B1' || r.method === 'A1' ? 'HIV' : 'IV') : 'F-CV';

    var newItems = [
      { name: '전선', spec: insName + ' ' + sq + '㎟ × ' + wires + '가닥 (편도 ' + C.round(r.length, 0) + 'm)', qty: String(meters), unitPrice: '' },
      {
        name: r.breaker.type === 'ELB' ? '누전차단기' : '배선용차단기',
        spec: breakerLabel(r) + ' ' + (r.breaker.type === 'MCB' ? 'MCB' : r.breaker.type) + ' ' + r.breaker.poles + 'P',
        qty: '1', unitPrice: ''
      },
      { name: '전선관', spec: 'CD/PVC 관 · ' + sq + '㎟ ' + wires + '가닥용', qty: String(Math.ceil(r.length)), unitPrice: '' }
    ];
    quote.items = quote.items.concat(newItems);
    saveQuote();
    renderItems();
    switchTab('quote');
    var note = document.getElementById('quoteBasis');
    if (note) note.scrollIntoView({ block: 'nearest' });
  }

  /* ══════════════════════════════════════════════════════
   * 인쇄용 A4 견적서
   * ══════════════════════════════════════════════════════ */
  function buildPrintSheet() {
    var t = C.quoteTotals(quote.items.map(function (it) {
      return { qty: parseFloat(it.qty) || 0, unitPrice: parseFloat(it.unitPrice) || 0 };
    }), state.vatMode === 'included');

    var rows = quote.items.map(function (it, i) {
      return '<tr>' +
        '<td class="c">' + (i + 1) + '</td>' +
        '<td>' + escapeHtml(it.name || '') + '</td>' +
        '<td>' + escapeHtml(it.spec || '') + '</td>' +
        '<td class="num">' + escapeHtml(it.qty || '') + '</td>' +
        '<td class="num">' + (it.unitPrice ? C.won(parseFloat(it.unitPrice) || 0) : '') + '</td>' +
        '<td class="num">' + C.won(amountOf(it)) + '</td>' +
        '</tr>';
    }).join('');

    if (!rows) rows = '<tr><td colspan="6" class="c">—</td></tr>';

    var d = quote.date || '';
    var site = quote.site || '(현장명 미입력)';

    var html =
      '<div class="ps-head">' +
        '<div>' +
          '<div class="ps-title">견 적 서</div>' +
          '<div class="ps-sub">QUOTATION · 전기설비 공사</div>' +
        '</div>' +
        '<div class="ps-meta">' +
          '<div>작성일 <strong>' + escapeHtml(d) + '</strong></div>' +
          '<div>유효기간 <strong>' + escapeHtml(quote.valid || '—') + '</strong></div>' +
          '<div>공급자 <strong>' + escapeHtml(quote.writer || '—') + '</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="ps-parties">' +
        '<div>' +
          '<div><span class="k">수신</span> ' + escapeHtml(quote.client || '—') + ' 귀하</div>' +
          '<div><span class="k">현장</span> ' + escapeHtml(site) + '</div>' +
          '<div><span class="k">연락처</span> ' + escapeHtml(quote.phone || '—') + '</div>' +
        '</div>' +
        '<div style="text-align:right;">' +
          '<div>아래와 같이 견적합니다.</div>' +
        '</div>' +
      '</div>' +
      '<table class="ps-table">' +
        '<thead><tr><th style="width:6%">No</th><th style="width:20%">품명</th><th style="width:38%">규격</th>' +
        '<th style="width:10%">수량</th><th style="width:13%">단가</th><th style="width:13%">금액</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '<table class="ps-totals">' +
        '<tr><td class="k">공급가액</td><td class="v">' + C.won(t.supply) + ' 원</td></tr>' +
        '<tr><td class="k">부가세 (10%)</td><td class="v">' + C.won(t.vat) + ' 원</td></tr>' +
        '<tr class="sum"><td class="k">합계 금액</td><td class="v">' + C.won(t.total) + ' 원</td></tr>' +
      '</table>' +
      '<div class="ps-block">' +
        '<h4>산출 근거</h4>' +
        escapeHtml(lastBasisText || '회로 계산 결과 없음 — 계산 탭에서 조건을 입력하세요.').replace(/\n/g, '<br>') +
      '</div>' +
      (quote.note ? '<div class="ps-block"><h4>비고</h4>' + escapeHtml(quote.note).replace(/\n/g, '<br>') + '</div>' : '') +
      '<div class="ps-sign">' +
        '<div>위 금액을 견적합니다.　' + escapeHtml(d) + '</div>' +
        '<div>공급자 <span class="line"></span> (인)</div>' +
      '</div>' +
      '<div class="ps-foot">' +
        '본 견적서는 현장 실무 참고용입니다. 최종 시공·준공 시 KEC 원문, 설계도서, 제조사 기술자료를 확인하세요. ' +
        '전동기 기동 전압강하·단락전류 차단용량·보호협조(선택차단)는 별도 검토 항목입니다. ' +
        '단가는 공급가액 기준이며 부가세는 별도 표기입니다(부가세 포함 단가 선택 시 합계만 표시).' +
      '</div>';

    var sheet = document.getElementById('printSheet');
    if (sheet) sheet.innerHTML = html;
  }

  function printQuote() {
    buildPrintSheet();
    window.setTimeout(function () { window.print(); }, 60);
  }

  /* ══════════════════════════════════════════════════════
   * 탭
   * ══════════════════════════════════════════════════════ */
  function switchTab(name) {
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.panel').forEach(function (p) {
      var on = p.id === 'panel' + name.charAt(0).toUpperCase() + name.slice(1);
      p.classList.toggle('is-on', on);
      p.hidden = !on;
    });
    if (name === 'quote') { syncQuoteFields(); renderItems(); }
    if (name === 'ref') renderRefTables();
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* 무시 */ }
  }

  /* ══════════════════════════════════════════════════════
   * 기준표
   * ══════════════════════════════════════════════════════ */
  var refInsulation = 'pvc';

  function renderRefTables() {
    var body = document.getElementById('refAmpBody');
    if (body) {
      var table = C.AMPACITY[refInsulation].B1;
      body.innerHTML = C.STANDARD_SQ.map(function (sq, i) {
        return '<tr><td>' + sq + '㎟</td><td>' + table[2][i] + '</td><td>' + table[3][i] + '</td></tr>';
      }).join('');
    }
    var temp = document.getElementById('refTempBody');
    if (temp) {
      temp.innerHTML = C.AMBIENT_LIST.map(function (t) {
        return '<tr><td>' + t + ' ℃</td><td>' + C.TEMP_FACTOR.pvc[t].toFixed(2) + '</td><td>' + C.TEMP_FACTOR.xlpe[t].toFixed(2) + '</td></tr>';
      }).join('');
    }
    var grp = document.getElementById('refGroupBody');
    if (grp) {
      grp.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map(function (n) {
        return '<tr><td>' + n + '회로</td><td>' + C.GROUP_FACTOR[n].toFixed(2) + '</td></tr>';
      }).join('');
    }
    var pe = document.getElementById('refPeBody');
    if (pe) {
      pe.innerHTML = [
        ['16㎟ 이하', '상도체와 같은 굵기'],
        ['16㎟ 초과 ~ 35㎟', '16㎟'],
        ['35㎟ 초과', '상도체의 1/2 이상 (표준 굵기로 올림)']
      ].map(function (row) { return '<tr><td>' + row[0] + '</td><td>' + row[1] + '</td></tr>'; }).join('');
    }
  }

  /* ══════════════════════════════════════════════════════
   * 광고 · 제휴
   * ══════════════════════════════════════════════════════ */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = $$('.ad-slot');
    var live = [];
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else if (ads.showPlaceholders) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<span>AD · 광고 영역</span>';
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
      encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
    };
    document.head.appendChild(script);
  }

  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    var list = document.getElementById('promoList');
    var note = document.getElementById('promoNote');
    if (!items.length) {
      if (list) list.hidden = true;
      if (note) note.textContent = '제휴 상품 링크는 실제 판매처 확인이 끝난 것만 게시하며, 게시 시점에 쿠팡파트너스 활동 고지를 함께 표시합니다.';
      return;
    }
    if (list) {
      list.hidden = false;
      list.innerHTML = items.map(function (it) {
        return '<div class="promo-item">' +
          '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🧰') + '</span>' +
          '<div class="promo-body">' +
          '<p class="promo-name">' + escapeHtml(it.name) + '</p>' +
          '<p class="promo-meta">' + escapeHtml(it.tag || '') + '</p>' +
          '</div>' +
          '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
          escapeHtml(it.cta || '쿠팡에서 보기') + '</a></div>';
      }).join('');
    }
    if (note) note.textContent = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
  }

  /* ══════════════════════════════════════════════════════
   * 테마 · 복사 · JSON
   * ══════════════════════════════════════════════════════ */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(STORE_THEME, theme); } catch (e) { /* 무시 */ }
  }

  function copyResult() {
    if (!lastResult) return;
    var text = lastBasisText;
    var btn = document.getElementById('btnCopy');
    var done = function () {
      if (!btn) return;
      var before = btn.textContent;
      btn.textContent = '복사됐습니다';
      window.setTimeout(function () { btn.textContent = before; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* 무시 */ }
    document.body.removeChild(ta);
  }

  function exportJson() {
    var payload = {
      app: 'kec-field-pro',
      version: CFG.version || '1.0.0',
      exportedAt: new Date().toISOString(),
      inputs: state,
      quote: quote,
      basis: lastBasisText
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'kec-quote-' + (quote.date || 'draft') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        if (data.quote) {
          quote = {
            site: data.quote.site || '', client: data.quote.client || '', date: data.quote.date || '',
            valid: data.quote.valid || '', writer: data.quote.writer || '', phone: data.quote.phone || '',
            note: data.quote.note || '', items: Array.isArray(data.quote.items) ? data.quote.items : []
          };
          saveQuote();
          syncQuoteFields();
          renderItems();
        }
        if (data.inputs) {
          Object.keys(state).forEach(function (k) {
            if (data.inputs[k] !== undefined) state[k] = data.inputs[k];
          });
          saveInputs();
          syncControls();
          runCalc(true);
        }
        switchTab('quote');
      } catch (e) {
        window.alert('JSON 파일을 읽지 못했습니다. 이 앱에서 내보낸 파일인지 확인하세요.');
      }
    };
    reader.readAsText(file);
  }

  /* ══════════════════════════════════════════════════════
   * PWA
   * ══════════════════════════════════════════════════════ */
  function initPwa() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* 오프라인 미지원 */ });
    });
  }

  /* ══════════════════════════════════════════════════════
   * 초기화
   * ══════════════════════════════════════════════════════ */
  function init() {
    loadInputs();
    loadQuote();
    syncControls();
    bindEvents();
    syncQuoteFields();
    renderItems();
    updateCurrentHint();
    runCalc(true);
    initAds();
    initPromo();
    initPwa();
    var hash = (location.hash || '').replace('#', '');
    if (hash === 'quote' || hash === 'ref' || hash === 'calc') switchTab(hash);
  }

  function bindEvents() {
    // 탭
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { switchTab(t.getAttribute('data-tab')); });
    });

    // 세그먼트
    $$('.seg__btn[data-system]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.system = b.getAttribute('data-system');
        state.sqOverride = null;
        syncControls();
        saveInputs();
        updateCurrentHint();
        runCalc(true);
      });
    });
    $$('.mini-seg__btn[data-inputmode]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.inputMode = b.getAttribute('data-inputmode');
        state.sqOverride = null;
        syncControls();
        saveInputs();
        updateCurrentHint();
        runCalc(true);
      });
    });
    $$('.seg__btn[data-loadtype]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.loadType = b.getAttribute('data-loadtype');
        syncControls();
        onInputChanged();
      });
    });
    $$('.seg__btn[data-insulation]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.insulation = b.getAttribute('data-insulation');
        syncControls();
        onInputChanged();
      });
    });
    $$('.seg__btn[data-dropmode]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.dropMode = b.getAttribute('data-dropmode');
        syncControls();
        onInputChanged();
      });
    });
    $$('.seg__btn[data-vat]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.vatMode = b.getAttribute('data-vat');
        syncControls();
        renderQuoteTotals();
      });
    });
    $$('.tabs2__btn[data-reftable]').forEach(function (b) {
      b.addEventListener('click', function () {
        refInsulation = b.getAttribute('data-reftable');
        $$('.tabs2__btn[data-reftable]').forEach(function (x) { x.classList.toggle('is-on', x === b); });
        renderRefTables();
      });
    });

    // 입력
    bindInput('kw', 'kw', { numeric: true });
    bindInput('amp', 'amp', { numeric: true });
    bindInput('pf', 'pf', { numeric: true });
    bindInput('len', 'len', { numeric: true });
    bindInput('margin', 'margin', { numeric: true });
    bindInput('method', 'method');
    bindInput('ambient', 'ambient');
    bindInput('circuits', 'circuits');
    bindInput('breakerType', 'breakerType');
    bindInput('tempMode', 'tempMode');
    bindInput('lengthCredit', 'lengthCredit');
    bindInput('includePE', 'includePE');

    // 버튼
    var btnCalc = document.getElementById('btnCalc');
    if (btnCalc) btnCalc.addEventListener('click', function () { onInputChanged(); });
    var btnReset = document.getElementById('btnReset');
    if (btnReset) btnReset.addEventListener('click', function () {
      state = {
        system: '1p220', inputMode: 'kW', kw: '4.4', amp: '20', pf: '1.0', len: '30', margin: '0',
        loadType: 'other', insulation: 'xlpe', method: 'B1', ambient: '30', circuits: '1',
        breakerType: 'MCCB', dropMode: 'simple', tempMode: false, lengthCredit: true,
        includePE: true, vatMode: state.vatMode, sqOverride: null
      };
      saveInputs();
      syncControls();
      updateCurrentHint();
      runCalc(true);
    });
    var btnAdd = document.getElementById('btnAddQuote');
    if (btnAdd) btnAdd.addEventListener('click', addFromResult);
    var btnCopy = document.getElementById('btnCopy');
    if (btnCopy) btnCopy.addEventListener('click', copyResult);
    var btnAddRow = document.getElementById('btnAddRow');
    if (btnAddRow) btnAddRow.addEventListener('click', function () {
      quote.items.push(blankItem());
      saveQuote();
      renderItems();
    });
    var btnClear = document.getElementById('btnClearItems');
    if (btnClear) btnClear.addEventListener('click', function () {
      if (!quote.items.length) return;
      if (!window.confirm('견적 항목을 모두 지웁니다. 계속할까요?')) return;
      quote.items = [];
      saveQuote();
      renderItems();
    });
    var btnPrint = document.getElementById('btnPrint');
    if (btnPrint) btnPrint.addEventListener('click', printQuote);
    var btnExport = document.getElementById('btnExport');
    if (btnExport) btnExport.addEventListener('click', exportJson);
    var importFile = document.getElementById('importFile');
    if (importFile) importFile.addEventListener('change', function () {
      if (importFile.files && importFile.files[0]) importJson(importFile.files[0]);
      importFile.value = '';
    });

    // 테마
    var themeBtn = document.getElementById('themeBtn');
    if (themeBtn) themeBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    // 인쇄 직전 시트 갱신
    window.addEventListener('beforeprint', buildPrintSheet);

    bindQuoteFields();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
