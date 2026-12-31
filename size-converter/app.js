/*!
 * app.js — 신발·의류 사이즈 변환기 · 직구 단위·관부가세 계산기 화면 (108호 /size-converter/)
 * 계산은 calc.js(SizeConverter)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.SIZE_CONVERTER_CONFIG || {};
  var SC = window.SizeConverter;
  if (!SC) return;

  var KEY = CFG.storageKey || 'sizeConverter.v1';
  var $ = function (id) { return document.getElementById(id); };

  function closest(el, sel) {
    while (el && el !== document) {
      if (el.matches && el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function todayKey() { return SC.kstKey(Date.now()); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return SC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return SC.defaultState();
  }

  var state = loadState();
  var ui = {
    tab: 'shoe',
    shoe: { group: 'men', unit: 'mm' },
    cloth: { type: 'top', unit: 'kr' },
    unit: { cat: 'length', from: 'cm', to: 'in' },
    duty: { mode: 'us', currency: 'usd', item: 'clothing' }
  };

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
  }

  /* ── 토스트 ──────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
  }

  /* ── 확인 대화상자 ───────────────────────────────────────── */
  var pendingOk = null;
  function askConfirm(msg, okLabel, onOk) {
    var d = $('confirmDialog');
    if (!d || typeof d.showModal !== 'function') { if (window.confirm(msg)) onOk(); return; }
    $('confirmMsg').textContent = msg;
    $('confirmOk').textContent = okLabel || '확인';
    pendingOk = onOk;
    if (!d.open) d.showModal();
  }
  function bindConfirm() {
    var d = $('confirmDialog');
    if (!d) return;
    $('confirmCancel').addEventListener('click', function () { pendingOk = null; d.close(); });
    $('confirmOk').addEventListener('click', function () {
      var fn = pendingOk; pendingOk = null; d.close();
      if (fn) fn();
    });
    d.addEventListener('cancel', function () { pendingOk = null; });
  }

  /* ── 공통 그리기 도우미 ─────────────────────────────────── */
  function paintPressed(box, attr, val) {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('[' + attr + ']'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute(attr) === val ? 'true' : 'false');
    });
  }
  function kvHtml(lines, mainIdx) {
    return lines.map(function (l, i) {
      return '<li class="kv-item' + (i === mainIdx ? ' is-main' : '') + '"><span class="kv-label">' + esc(l.label) +
        '</span><span class="kv-value">' + esc(l.value) + '</span></li>';
    }).join('');
  }
  function showErr(id, msg) {
    var el = $(id);
    if (!el) return;
    if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }
  function clearErrs(ids) { ids.forEach(function (id) { showErr(id, ''); }); }

  /* ══════════════════════════════════════════════════════════
   * 1) 신발
   * ══════════════════════════════════════════════════════════ */
  var SHOE_QUICK = {
    men: ['250', '260', '270', '280'],
    women: ['225', '235', '245', '255'],
    kids: ['150', '170', '190', '210']
  };
  var SHOE_DEFAULT = { men: '270', women: '245', kids: '190' };

  function renderShoeQuick() {
    var box = $('shoeQuick');
    if (!box) return;
    box.innerHTML = SHOE_QUICK[ui.shoe.group].map(function (v) {
      return '<button type="button" class="chip-btn" data-mm="' + v + '">' + v + ' mm</button>';
    }).join('');
  }
  function renderShoeTable() {
    var tbl = $('shoeTable');
    if (!tbl) return;
    var rows = SC.shoeTable(ui.shoe.group);
    var curMm = SC.shoeConvert(ui.shoe.group, ui.shoe.unit, $('shoeValue').value);
    var head = '<thead><tr><th>한국(mm)</th><th>JP(cm)</th><th>US</th><th>UK</th><th>EU</th><th>발(in)</th></tr></thead>';
    var body = rows.map(function (r) {
      var isCur = curMm && curMm.ok && curMm.mm === r.mm;
      return '<tr><td' + (isCur ? ' class="is-key"' : '') + '>' + r.mm + '</td><td>' + r.jp + '</td><td>' + esc(r.us) + '</td><td>' + esc(r.uk) + '</td><td>' + SC.fmtNum(r.eu) + '</td><td>' + r.inch + '</td></tr>';
    }).join('');
    tbl.innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  function renderShoe() {
    var res = SC.shoeConvert(ui.shoe.group, ui.shoe.unit, $('shoeValue').value);
    if (!res.ok) {
      showErr('shoeValueErr', res.error);
      $('shoeBig').textContent = '—';
      $('shoeBigUnit').textContent = '';
      $('shoeMeta').textContent = '';
      $('shoeGrid').innerHTML = '';
      $('shoeNote').textContent = '';
      renderShoeTable();
      return;
    }
    showErr('shoeValueErr', '');
    $('shoeBig').textContent = String(res.mm);
    $('shoeBigUnit').textContent = 'mm';
    $('shoeMeta').textContent = SC.shoeGroupLabel(res.group) + ' · US ' + res.usLabel + ' · UK ' + res.ukLabel +
      ' · EU ' + SC.fmtNum(res.eu) + ' · JP ' + SC.fmt1(res.jp) + ' cm';
    $('shoeGrid').innerHTML = kvHtml(res.lines, 0);
    $('shoeNote').textContent = res.note;
    renderShoeTable();
  }

  function syncShoeUi() {
    paintPressed($('shoeGroupSeg'), 'data-group', ui.shoe.group);
    $('shoeUnit').value = ui.shoe.unit;
    renderShoeQuick();
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 의류
   * ══════════════════════════════════════════════════════════ */
  function clothQuickVals(type) { return type === 'bottom' ? ['28', '30', '32', '34', '36'] : ['90', '95', '100', '105', '110']; }
  function clothDefaultUnit(type) { return type === 'bottom' ? 'inch' : 'kr'; }
  function clothDefaultValue(type) { return type === 'bottom' ? '32' : '100'; }

  function fillClothUnits() {
    var sel = $('clothUnit');
    sel.innerHTML = SC.clothUnitList(ui.cloth.type).map(function (u) {
      return '<option value="' + u.id + '">' + esc(u.label) + '</option>';
    }).join('');
    sel.value = ui.cloth.unit;
    var al = $('clothAlpha');
    al.innerHTML = SC.clothAlphaList(ui.cloth.type).map(function (a) { return '<option value="' + a + '">' + a + '</option>'; }).join('');
    al.value = 'M';
  }
  function renderClothQuick() {
    $('clothQuick').innerHTML = clothQuickVals(ui.cloth.type).map(function (v) {
      return '<button type="button" class="chip-btn" data-val="' + v + '">' + v + (ui.cloth.type === 'bottom' ? '인치' : '') + '</button>';
    }).join('');
  }
  function renderClothTable() {
    var tbl = $('clothTable');
    if (!tbl) return;
    var rows = SC.clothTable(ui.cloth.type);
    var res = clothCurrent();
    if (ui.cloth.type === 'bottom') {
      var head1 = '<thead><tr><th>허리(인치)</th><th>둘레(cm)</th><th>S/M/L</th><th>US</th><th>UK</th><th>EU</th></tr></thead>';
      var body1 = rows.map(function (r) {
        var isCur = res && res.ok && res.inch === r.inch;
        return '<tr><td' + (isCur ? ' class="is-key"' : '') + '>' + r.inch + '</td><td>' + esc(r.cm) + '</td><td>' + r.alpha + '</td><td>' + r.us + '</td><td>' + r.uk + '</td><td>' + r.eu + '</td></tr>';
      }).join('');
      tbl.innerHTML = head1 + '<tbody>' + body1 + '</tbody>';
    } else {
      var head2 = '<thead><tr><th>한국(KR)</th><th>S/M/L</th><th>US</th><th>UK</th><th>EU</th></tr></thead>';
      var body2 = rows.map(function (r) {
        var isCur = res && res.ok && res.kr === r.kr;
        return '<tr><td' + (isCur ? ' class="is-key"' : '') + '>' + r.kr + '</td><td>' + r.alpha + '</td><td>' + r.us + '</td><td>' + r.uk + '</td><td>' + r.eu + '</td></tr>';
      }).join('');
      tbl.innerHTML = head2 + '<tbody>' + body2 + '</tbody>';
    }
  }
  function clothCurrent() {
    var alpha = $('clothUnit').value === 'alpha';
    return SC.clothConvert(ui.cloth.type, ui.cloth.unit, alpha ? $('clothAlpha').value : $('clothValue').value);
  }

  function renderCloth() {
    var isAlpha = ui.cloth.unit === 'alpha';
    $('clothValue').closest('.input-wrap').hidden = isAlpha;
    $('clothAlphaWrap').hidden = !isAlpha;
    var res = clothCurrent();
    if (!res.ok) {
      showErr('clothValueErr', res.error);
      $('clothBig').textContent = '—';
      $('clothBigUnit').textContent = '';
      $('clothMeta').textContent = '';
      $('clothGrid').innerHTML = '';
      $('clothNote').textContent = '';
      renderClothTable();
      return;
    }
    showErr('clothValueErr', '');
    if (res.type === 'bottom') {
      $('clothBigLabel').textContent = '허리 인치 · S/M/L';
      $('clothBig').textContent = String(res.inch);
      $('clothBigUnit').textContent = '인치 · ' + res.alpha;
      $('clothMeta').textContent = '하의 · US ' + res.us + ' · UK ' + res.uk + ' · EU ' + res.eu + ' · 허리 ' + res.cmText;
    } else {
      $('clothBigLabel').textContent = '한국 호칭 (KR) · S/M/L';
      $('clothBig').textContent = String(res.kr);
      $('clothBigUnit').textContent = 'KR · ' + res.alpha;
      $('clothMeta').textContent = '상의 · US ' + res.us + ' · UK ' + res.uk + ' · EU ' + res.eu;
    }
    $('clothGrid').innerHTML = kvHtml(res.lines, 0);
    $('clothNote').textContent = res.note;
    renderClothTable();
  }

  function syncClothUi() {
    paintPressed($('clothTypeSeg'), 'data-type', ui.cloth.type);
    fillClothUnits();
    renderClothQuick();
  }

  /* ══════════════════════════════════════════════════════════
   * 3) 단위 변환
   * ══════════════════════════════════════════════════════════ */
  function unitCatObj(key) {
    var cat = SC.findUnitCat(key) || SC.UNIT_CATS[0];
    return cat;
  }
  function fillUnitSelects() {
    var cat = unitCatObj(ui.unit.cat);
    var opts = cat.units.map(function (u) { return '<option value="' + u.id + '">' + esc(u.name) + ' (' + esc(u.short) + ')</option>'; }).join('');
    $('unitFrom').innerHTML = opts;
    $('unitTo').innerHTML = opts;
    if (!SC.findUnit(ui.unit.cat, ui.unit.from)) ui.unit.from = cat.units[0].id;
    if (!SC.findUnit(ui.unit.cat, ui.unit.to)) ui.unit.to = cat.units[0].partner;
    $('unitFrom').value = ui.unit.from;
    $('unitTo').value = ui.unit.to;
  }
  function renderUnitQuick() {
    var quick = SC.UNIT_QUICK[ui.unit.cat] || [];
    $('unitQuick').innerHTML = quick.map(function (q) {
      return '<button type="button" class="chip-btn" data-q="' + esc(q.value) + '" data-u="' + esc(q.unit) + '">' + esc(q.label) + '</button>';
    }).join('');
  }
  function renderUnit() {
    var res = SC.unitConvert(ui.unit.cat, ui.unit.from, ui.unit.to, $('unitValue').value);
    if (!res.ok) {
      showErr('unitValueErr', res.error);
      $('unitBig').textContent = '—';
      $('unitBigUnit').textContent = '';
      $('unitMeta').textContent = '';
      $('unitFormula').textContent = '';
      $('unitList').innerHTML = '';
      return;
    }
    showErr('unitValueErr', '');
    $('unitOutLabel').textContent = SC.catLabel(res.cat) + ' 변환 결과';
    $('unitBig').textContent = res.value;
    $('unitBigUnit').textContent = res.toShort;
    $('unitMeta').textContent = res.meta;
    $('unitFormula').textContent = res.formula;
    $('unitList').innerHTML = res.all.map(function (u) {
      return '<li class="kv-item' + (u.id === res.to ? ' is-main' : '') + '"><span class="kv-label">' + esc(u.name) + ' (' + esc(u.short) +
        ')</span><span class="kv-value">' + esc(u.text) + '</span></li>';
    }).join('');
  }
  function syncUnitUi() {
    paintPressed($('unitCatSeg'), 'data-cat', ui.unit.cat);
    fillUnitSelects();
    renderUnitQuick();
  }

  /* ══════════════════════════════════════════════════════════
   * 4) 관부가세
   * ══════════════════════════════════════════════════════════ */
  function fillDutyItems() {
    var sel = $('dutyItem');
    sel.innerHTML = SC.DUTY_ITEMS.map(function (it) {
      var label = it.rate === null ? it.name : (it.name + ' · ' + it.rate + '%');
      return '<option value="' + it.id + '">' + esc(label) + '</option>';
    }).join('');
    sel.value = ui.duty.item;
  }
  function dutyPayload() {
    return {
      type: 'duty', mode: ui.duty.mode, currency: ui.duty.currency,
      amount: $('dutyAmount').value, shipping: $('dutyShip').value,
      rate: $('dutyRate').value, item: $('dutyItem').value, customRate: $('dutyCustomRate').value
    };
  }
  function renderDuty() {
    $('dutyCustomWrap').hidden = $('dutyItem').value !== 'custom';
    var p = dutyPayload();
    var res = SC.dutyCalc(p);
    if (!res.ok) {
      clearErrs(['dutyAmountErr', 'dutyShipErr', 'dutyRateErr', 'dutyCustomRateErr']);
      var map = { amount: 'dutyAmountErr', shipping: 'dutyShipErr', rate: 'dutyRateErr', customRate: 'dutyCustomRateErr' };
      showErr(map[res.field] || 'dutyAmountErr', res.error);
      $('dutyBig').textContent = '—';
      $('dutyBigUnit').textContent = '';
      $('dutyMeta').textContent = '';
      $('dutyFormula').textContent = '';
      $('dutyList').innerHTML = '';
      $('dutyNote').textContent = '';
      return;
    }
    clearErrs(['dutyAmountErr', 'dutyShipErr', 'dutyRateErr', 'dutyCustomRateErr']);
    $('dutyBig').textContent = SC.fmtInt(res.totalWon);
    $('dutyBigUnit').textContent = '원';
    $('dutyMeta').textContent = res.meta;
    $('dutyFormula').textContent = res.formula;
    $('dutyList').innerHTML = kvHtml(res.lines, res.dutyFree ? -1 : res.lines.length - 1);
    $('dutyNote').textContent = res.note;
  }
  function syncDutyUi() {
    paintPressed($('dutyModeSeg'), 'data-mode', ui.duty.mode);
    paintPressed($('dutyCurSeg'), 'data-cur', ui.duty.currency);
    fillDutyItems();
    $('dutyCustomWrap').hidden = ui.duty.item !== 'custom';
  }

  /* ══════════════════════════════════════════════════════════
   * 기록 목록 · 요약
   * ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var s = SC.statsFor(state.records, todayKey());
    $('sumToday').textContent = String(s.todayCount);
    $('sumWeek').textContent = String(s.weekCount);
    $('sumAll').textContent = String(s.totalCount);
    $('sumTodaySub').textContent = (s.todayCount && s.latest)
      ? ('최근: ' + SC.typeLabel(s.latest.type) + ' · ' + SC.kstTime(s.latest.createdAt))
      : '아직 기록이 없어요';
    $('sumWeekSub').textContent = '기록한 날 ' + s.activeDays7 + '일';
    $('sumAllSub').textContent = '최근 30일 ' + s.monthCount + '건';
  }

  function renderList() {
    var recs = SC.sortRecordsDesc(state.records);
    $('listSummary').textContent = '전체 ' + recs.length + '건' + (recs.length ? ' · 최근 ' + recs[0].date : '');
    var empty = recs.length === 0;
    $('listEmpty').hidden = !empty;
    $('recordList').hidden = empty;
    if (empty) { $('recordList').innerHTML = ''; renderPreview(); return; }
    $('recordList').innerHTML = recs.map(function (r) {
      return '<li class="record-item is-' + esc(r.type) + '" data-id="' + esc(r.id) + '">' +
        '<div class="rec-top"><span class="rec-date">' + esc(r.date) + ' <span class="rec-tag">' + esc(SC.typeLabel(r.type)) + '</span></span>' +
        '<span class="rec-title">' + esc(r.title) + '</span></div>' +
        '<p class="rec-line"><span class="rec-input">' + esc(r.input) + '</span><span class="rec-arrow"> → </span><span class="rec-result">' + esc(r.result) + '</span></p>' +
        '<div class="rec-bottom">' +
        (r.payload ? '<button type="button" class="icon-btn" data-act="load">↻ 다시 보기</button>' : '') +
        '<button type="button" class="icon-btn icon-btn--del" data-act="del">✕ 삭제</button>' +
        '</div></li>';
    }).join('');
    renderPreview();
  }

  function renderPreview() {
    var pre = $('summaryPreview');
    if (pre) pre.textContent = SC.summaryText(state.records, todayKey());
  }

  function renderAll() {
    renderSummary();
    renderShoe();
    renderCloth();
    renderUnit();
    renderDuty();
    renderList();
  }

  /* ── 저장 · 불러오기 · 삭제 ─────────────────────────────── */
  function payloadShoe() { return { type: 'shoe', group: ui.shoe.group, unit: $('shoeUnit').value, value: $('shoeValue').value.trim() }; }
  function payloadCloth() {
    var alpha = $('clothUnit').value === 'alpha';
    return { type: 'cloth', kind: ui.cloth.type, unit: $('clothUnit').value, value: alpha ? $('clothAlpha').value : $('clothValue').value.trim() };
  }
  function payloadUnit() { return { type: 'unit', cat: ui.unit.cat, from: $('unitFrom').value, to: $('unitTo').value, value: $('unitValue').value.trim() }; }

  function saveCurrent(type) {
    var payload = type === 'shoe' ? payloadShoe() : type === 'cloth' ? payloadCloth() : type === 'unit' ? payloadUnit() : dutyPayload();
    var now = Date.now();
    var built = SC.buildRecord(payload, todayKey(), now, null, state.records);
    if (!built.ok) { toast(built.error); return; }
    state.records = SC.addRecord(state.records, built.record);
    saveState();
    renderAll();
    toast('기록에 저장했어요 · 총 ' + state.records.length + '건');
  }

  function setTab(tab) {
    ui.tab = tab;
    ['shoe', 'cloth', 'unit', 'duty'].forEach(function (t) {
      var panel = $(t + 'Panel');
      if (panel) panel.hidden = t !== tab;
    });
    paintPressed($('tabSeg'), 'data-tab', tab);
  }

  function loadRecordPayload(r) {
    var p = r.payload;
    if (!p) return;
    if (r.type === 'shoe') {
      ui.shoe.group = p.group || 'men';
      ui.shoe.unit = p.unit || 'mm';
      $('shoeValue').value = p.value || '';
      syncShoeUi();
      setTab('shoe');
    } else if (r.type === 'cloth') {
      ui.cloth.type = p.kind === 'bottom' ? 'bottom' : 'top';
      ui.cloth.unit = p.unit || clothDefaultUnit(ui.cloth.type);
      syncClothUi();
      if (ui.cloth.unit === 'alpha') $('clothAlpha').value = p.value || 'M';
      else $('clothValue').value = p.value || '';
      setTab('cloth');
    } else if (r.type === 'unit') {
      ui.unit.cat = p.cat || 'length';
      syncUnitUi();
      ui.unit.from = p.from || ui.unit.from;
      ui.unit.to = p.to || ui.unit.to;
      fillUnitSelects();
      $('unitValue').value = p.value || '';
      setTab('unit');
    } else if (r.type === 'duty') {
      ui.duty.mode = p.mode || 'us';
      ui.duty.currency = p.currency || 'usd';
      ui.duty.item = p.item || 'clothing';
      syncDutyUi();
      $('dutyAmount').value = p.amount || '';
      $('dutyShip').value = p.shipping || '';
      $('dutyRate').value = p.rate || '';
      $('dutyCustomRate').value = p.customRate || '8';
      setTab('duty');
    }
    renderAll();
    toast('입력값을 불러왔어요');
    var card = $('calcCard');
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function deleteRecord(id) {
    var rec = SC.findRecord(state.records, id);
    askConfirm('이 기록을 지울까요?\n' + (rec ? rec.title + ' · ' + rec.input : ''), '삭제', function () {
      state.records = SC.deleteRecord(state.records, id);
      saveState();
      renderAll();
      toast('기록을 지웠어요');
    });
  }

  /* ── 내보내기 · 가져오기 ────────────────────────────────── */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
  }
  function copyText(text, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(ok ? okMsg : '복사가 안 되면 요약을 길게 눌러 복사하세요.');
      } catch (e) { toast('복사가 안 되면 요약을 길게 눌러 복사하세요.'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
      return;
    }
    fallback();
  }

  /* ── 이벤트 ─────────────────────────────────────────────── */
  function bindEvents() {
    /* 탭 */
    $('tabSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-tab]');
      if (b) setTab(b.getAttribute('data-tab'));
    });

    /* 신발 */
    $('shoeGroupSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-group]');
      if (!b) return;
      ui.shoe.group = b.getAttribute('data-group');
      paintPressed($('shoeGroupSeg'), 'data-group', ui.shoe.group);
      renderShoeQuick();
      var v = $('shoeValue').value;
      var rg = SC.shoeRange(ui.shoe.group, ui.shoe.unit);
      var num = SC.parseNum(v);
      if (num === null || num < rg.min || num > rg.max) $('shoeValue').value = SHOE_DEFAULT[ui.shoe.group];
      var step = ui.shoe.unit === 'mm' ? 5 : 0.5;
      $('shoeValue').step = String(step);
      renderShoe();
    });
    $('shoeUnit').addEventListener('change', function () {
      ui.shoe.unit = $('shoeUnit').value;
      $('shoeValue').step = ui.shoe.unit === 'mm' ? '5' : (ui.shoe.unit === 'jp' ? '0.5' : '0.5');
      renderShoe();
    });
    $('shoeValue').addEventListener('input', renderShoe);
    $('shoeQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-mm]');
      if (!b) return;
      ui.shoe.unit = 'mm';
      $('shoeUnit').value = 'mm';
      $('shoeValue').value = b.getAttribute('data-mm');
      renderShoe();
    });
    $('shoeSave').addEventListener('click', function () { saveCurrent('shoe'); });

    /* 의류 */
    $('clothTypeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-type]');
      if (!b) return;
      ui.cloth.type = b.getAttribute('data-type');
      ui.cloth.unit = clothDefaultUnit(ui.cloth.type);
      $('clothValue').value = clothDefaultValue(ui.cloth.type);
      syncClothUi();
      renderCloth();
    });
    $('clothUnit').addEventListener('change', function () {
      ui.cloth.unit = $('clothUnit').value;
      renderCloth();
    });
    $('clothValue').addEventListener('input', renderCloth);
    $('clothAlpha').addEventListener('change', renderCloth);
    $('clothQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-val]');
      if (!b) return;
      ui.cloth.unit = clothDefaultUnit(ui.cloth.type);
      $('clothUnit').value = ui.cloth.unit;
      $('clothValue').value = b.getAttribute('data-val');
      renderCloth();
    });
    $('clothSave').addEventListener('click', function () { saveCurrent('cloth'); });

    /* 단위 */
    $('unitCatSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-cat]');
      if (!b) return;
      ui.unit.cat = b.getAttribute('data-cat');
      var cat = unitCatObj(ui.unit.cat);
      ui.unit.from = cat.units[0].id;
      ui.unit.to = cat.units[0].partner;
      $('unitValue').value = ui.unit.cat === 'temp' ? '100' : (ui.unit.cat === 'weight' ? '1' : (ui.unit.cat === 'volume' ? '1' : '180'));
      syncUnitUi();
      renderUnit();
    });
    $('unitFrom').addEventListener('change', function () {
      ui.unit.from = $('unitFrom').value;
      if (ui.unit.from === ui.unit.to) {
        var partner = SC.unitPartner(ui.unit.cat, ui.unit.from);
        ui.unit.to = partner;
        $('unitTo').value = partner;
      }
      renderUnit();
    });
    $('unitTo').addEventListener('change', function () {
      ui.unit.to = $('unitTo').value;
      if (ui.unit.from === ui.unit.to) {
        var partner = SC.unitPartner(ui.unit.cat, ui.unit.to);
        ui.unit.from = partner;
        $('unitFrom').value = partner;
      }
      renderUnit();
    });
    $('unitValue').addEventListener('input', renderUnit);
    $('unitSwap').addEventListener('click', function () {
      var f = $('unitFrom').value, t = $('unitTo').value;
      ui.unit.from = t; ui.unit.to = f;
      $('unitFrom').value = t; $('unitTo').value = f;
      renderUnit();
    });
    $('unitQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-u]');
      if (!b) return;
      $('unitValue').value = b.getAttribute('data-q');
      var u = b.getAttribute('data-u');
      ui.unit.from = u;
      $('unitFrom').value = u;
      var partner = SC.unitPartner(ui.unit.cat, u);
      ui.unit.to = partner;
      $('unitTo').value = partner;
      renderUnit();
    });
    $('unitSave').addEventListener('click', function () { saveCurrent('unit'); });

    /* 관부가세 */
    $('dutyModeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-mode]');
      if (!b) return;
      ui.duty.mode = b.getAttribute('data-mode');
      paintPressed($('dutyModeSeg'), 'data-mode', ui.duty.mode);
      renderDuty();
    });
    $('dutyCurSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-cur]');
      if (!b) return;
      ui.duty.currency = b.getAttribute('data-cur');
      paintPressed($('dutyCurSeg'), 'data-cur', ui.duty.currency);
      renderDuty();
    });
    ['dutyAmount', 'dutyShip', 'dutyRate', 'dutyCustomRate'].forEach(function (id) {
      $(id).addEventListener('input', renderDuty);
    });
    $('dutyItem').addEventListener('change', function () {
      ui.duty.item = $('dutyItem').value;
      renderDuty();
    });
    $('dutySave').addEventListener('click', function () { saveCurrent('duty'); });

    /* 기록 목록 */
    $('recordList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      if (b.getAttribute('data-act') === 'del') deleteRecord(id);
      else {
        var rec = SC.findRecord(state.records, id);
        if (rec) loadRecordPayload(rec);
      }
    });

    /* 데이터 관리 */
    $('copySummaryBtn').addEventListener('click', function () {
      copyText(SC.summaryText(state.records, todayKey()), '요약을 복사했어요');
    });
    $('csvBtn').addEventListener('click', function () {
      download('size-converter-' + todayKey() + '.csv', SC.toCsv(state.records), 'text/csv;charset=utf-8');
      toast('CSV 파일을 내려받았어요');
    });
    $('exportBtn').addEventListener('click', function () {
      download('size-converter-backup-' + todayKey() + '.json', JSON.stringify(SC.toBackup(state), null, 2), 'application/json');
      toast('JSON 백업을 내려받았어요');
    });
    $('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = SC.parseBackup(reader.result);
        if (!res.ok) { toast(res.error); return; }
        state = res.data;
        saveState();
        renderAll();
        toast('기록 ' + state.records.length + '건을 가져왔어요');
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('resetBtn').addEventListener('click', function () {
      askConfirm('저장한 변환 기록 ' + state.records.length + '건을 모두 지울까요? 되돌릴 수 없어요.', '전체 초기화', function () {
        state = SC.defaultState();
        saveState();
        renderAll();
        toast('모든 기록을 지웠어요');
      });
    });
  }

  /* ── 테마 ──────────────────────────────────────────────── */
  function applyThemeIcon() {
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    $('themeIcon').textContent = dark ? '☀' : '☾';
  }
  function initTheme() {
    applyThemeIcon();
    $('themeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      var next = cur === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pickle-theme', next); } catch (e) { /* 무시 */ }
      applyThemeIcon();
    });
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 셸 등록 실패는 무시 */ });
      });
    }
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    /* 선택지 채우기 */
    $('shoeUnit').innerHTML = SC.SHOE_UNITS.map(function (u) { return '<option value="' + u.id + '">' + esc(u.label) + '</option>'; }).join('');
    syncShoeUi();
    syncClothUi();
    syncUnitUi();
    syncDutyUi();
    bindConfirm();
    bindEvents();
    initTheme();
    setTab(ui.tab);
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
