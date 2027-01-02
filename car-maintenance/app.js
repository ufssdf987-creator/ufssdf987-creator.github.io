/*!
 * app.js — 자동차 소모품 교체 주기 · 다음 정비일 · 예상 비용 계산기 & 정비 이력 기록장 화면
 *          (114호 /car-maintenance/)
 * 계산은 calc.js(CarMaintenance)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.CAR_MAINTENANCE_CONFIG || {};
  var SC = window.CarMaintenance;
  if (!SC) return;

  var KEY = CFG.storageKey || 'carMaintenance.v1';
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

  var LEVEL_LABEL = { ok: '여유', soon: '곧 점검', urgent: '교체 시급', unknown: '미입력', invalid: '확인 필요' };
  var LEVEL_LIGHT = { ok: '🟢', soon: '🟡', urgent: '🔴', unknown: '⚪', invalid: '⚠️' };

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return SC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return SC.defaultState();
  }

  var state = loadState();
  var ui = { filter: 'all', last: null, cards: {} };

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
      b.setAttribute('aria-pressed', b.getAttribute(attr) === String(val) ? 'true' : 'false');
    });
  }
  function showErr(id, msg) {
    var el = $(id);
    if (!el) return;
    if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }
  function clearErrs(ids) { ids.forEach(function (id) { showErr(id, ''); }); }
  function fuelLabel(id) { return SC.labelOf(SC.FUELS, id); }
  function originLabel(id) { return SC.labelOf(SC.ORIGINS, id); }
  function condLabel(id) { return id === 'severe' ? '가혹' : '일반'; }

  function valOrEmpty(v) { return (v === null || v === undefined) ? '' : String(v); }

  /* ── 화면 입력값 읽기 · 저장 ─────────────────────────────── */
  function readRawState() {
    var items = {};
    for (var i = 0; i < SC.ITEMS.length; i++) {
      var id = SC.ITEMS[i].id;
      var kmEl = $('km-' + id), dateEl = $('date-' + id);
      if (!kmEl || !dateEl) continue;
      items[id] = { km: kmEl.value, date: dateEl.value };
    }
    return {
      fuel: state.fuel, origin: state.origin, condition: state.condition,
      odoKm: $('odoKm').value, monthlyKm: $('monthlyKm').value, items: items
    };
  }

  /** 입력 중 올바른 값만 state 에 반영(잘못된 입력은 화면에만 남고 저장값은 유지) */
  function persistOdoMonthly() {
    var odo = SC.validateOdo($('odoKm').value);
    if (odo.ok) state.odoKm = odo.value;
    var mon = SC.validateMonthly($('monthlyKm').value);
    if (mon.ok) state.monthlyKm = mon.value;
    saveState();
  }
  function persistItems() {
    var today = todayKey();
    var odoV = SC.validateOdo($('odoKm').value);
    var odoNum = odoV.ok ? odoV.value : state.odoKm;
    var changed = false;
    SC.ITEMS.forEach(function (it) {
      var kmEl = $('km-' + it.id), dEl = $('date-' + it.id);
      if (!kmEl || !dEl) return;
      var kmV = SC.validateLastKm(kmEl.value, odoNum);
      var dtV = SC.validateLastDate(dEl.value, today);
      var cur = state.items[it.id] || { km: null, date: null };
      var km = kmV.ok ? kmV.value : cur.km;
      var date = dtV.ok ? dtV.value : cur.date;
      if (km === null && date === null) {
        if (state.items[it.id]) { delete state.items[it.id]; changed = true; }
      } else if (!state.items[it.id] || cur.km !== km || cur.date !== date) {
        state.items[it.id] = { km: km, date: date };
        changed = true;
      }
    });
    if (changed) saveState();
  }

  /* ══════════════════════════════════════════════════════════
   * 1) 요약 — 가장 먼저 챙길 정비
   * ══════════════════════════════════════════════════════════ */
  function renderSummary(ev) {
    clearErrs(['odoErr', 'monthlyErr']);
    var out = $('nextOut');
    if (!ev.ok) {
      if (ev.field === 'odoKm') showErr('odoErr', ev.error);
      if (ev.field === 'monthlyKm') showErr('monthlyErr', ev.error);
      out.setAttribute('data-level', 'off');
      $('nextLight').textContent = '⚠️';
      $('nextLabel').textContent = '입력값을 확인해 주세요';
      $('nextBig').textContent = '—';
      $('nextMeta').textContent = '';
      $('nextLines').textContent = ev.error || '';
      return;
    }

    var dueItems = ev.items.filter(function (r) { return r.level === 'soon' || r.level === 'urgent'; });
    var dueNames = dueItems.map(function (r) { return r.name; });
    var nameTxt = dueNames.slice(0, 3).join(', ');
    if (dueNames.length > 3) nameTxt += ' 외 ' + (dueNames.length - 3) + '개';
    var oLabel = originLabel(ev.origin);
    var costTxt = SC.fmtWonRange(ev.dueCost.lo, ev.dueCost.hi);

    if (ev.next) {
      out.setAttribute('data-level', ev.next.level);
      $('nextLabel').textContent = '가장 먼저 챙길 정비 · ' + LEVEL_LABEL[ev.next.level];
      $('nextLight').textContent = LEVEL_LIGHT[ev.next.level];
      $('nextBig').textContent = ev.next.name;
      var parts = [];
      if (ev.next.remainingKm !== null) {
        parts.push(ev.next.remainingKm >= 0 ? ('남은 ' + SC.fmtKm(ev.next.remainingKm)) : (SC.fmtKm(-ev.next.remainingKm) + ' 초과'));
      }
      parts.push('예상 ' + ev.next.predictedDate + ' (' + SC.fmtDday(ev.next.daysLeft) + ')');
      parts.push(oLabel + ' 예상 ' + SC.fmtWonRange(ev.next.pick[0], ev.next.pick[1]));
      $('nextMeta').textContent = parts.join(' · ');
    } else {
      out.setAttribute('data-level', 'off');
      $('nextLabel').textContent = '가장 먼저 챙길 정비';
      $('nextLight').textContent = '⚪';
      $('nextBig').textContent = ev.enteredCount ? '예상 교체일을 계산할 수 없어요' : '아직 입력한 소모품이 없어요';
      $('nextMeta').textContent = '';
    }

    var lines;
    if (!ev.enteredCount) {
      lines = '아래 2번에서 소모품의 마지막 교체 km·날짜를 넣으면 다음 정비일과 예상 비용을 계산해 드려요. 지금 보이는 소모품은 ' + ev.applicableCount + '종이에요.';
    } else if (ev.dueCount > 0) {
      lines = '도래·임박 ' + ev.dueCount + '개: ' + nameTxt + ' · 예상 비용 합계(' + oLabel + ') ' + costTxt + ' · 입력 ' + ev.enteredCount + '/' + ev.applicableCount + '종';
    } else {
      lines = '지금은 교체 시급·곧 점검 항목이 없어요. 입력한 ' + ev.enteredCount + '/' + ev.applicableCount + '종 모두 여유예요.';
    }
    $('nextLines').textContent = lines;
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 소모품 카드 13종
   * ══════════════════════════════════════════════════════════ */
  function cycleText(iv, fuel, cond) {
    if (!iv) return '';
    var parts = [];
    if (iv.km !== null) parts.push(SC.fmtNum(iv.km) + 'km');
    if (iv.months !== null) parts.push(iv.months + '개월');
    var txt = '주기 ' + parts.join(' 또는 ');
    if (iv.km === null) txt += ' (km 기준 없음)';
    return txt + ' · ' + fuelLabel(fuel) + '·' + condLabel(cond);
  }

  function badgeHtml(level) {
    return '<span class="badge-light" aria-hidden="true">' + LEVEL_LIGHT[level] + '</span> <span class="badge-text">' + LEVEL_LABEL[level] + '</span>';
  }

  function matchesFilter(r, filter) {
    if (filter === 'all') return true;
    if (filter === 'due') return r.level === 'soon' || r.level === 'urgent';
    return r.level === filter;
  }

  function updateCostPick() {
    var dom = state.origin !== 'import';
    Array.prototype.forEach.call(document.querySelectorAll('#itemList .cost-pick'), function (el) {
      var pick = el.classList.contains('cost-dom') ? dom : !dom;
      if (pick) el.classList.add('is-pick'); else el.classList.remove('is-pick');
    });
  }

  var FILTER_EMPTY = {
    due: ['지금은 도래·임박 항목이 없어요', '입력한 소모품에 교체 시급·곧 점검 항목이 없어요. 다른 필터를 눌러 보세요.'],
    urgent: ['교체 시급 항목이 없어요', '지금은 바로 교체할 소모품이 없어요. 다른 필터를 눌러 보세요.'],
    soon: ['곧 점검 항목이 없어요', '30일·주기 10% 안에 들어온 소모품이 없어요. 다른 필터를 눌러 보세요.'],
    ok: ['여유 항목이 없어요', '입력한 소모품이 없거나 모두 점검 시기가 가까워요.'],
    unknown: ['미입력 항목이 없어요', '보이는 소모품에 모두 마지막 교체 정보가 들어 있어요.']
  };

  function renderItems(ev) {
    var fuelOk = SC.validateFuel(state.fuel).ok;
    var byId = {};
    if (ev && ev.ok) ev.items.forEach(function (r) { byId[r.id] = r; });

    var counts = { all: 0, due: 0, urgent: 0, soon: 0, ok: 0, unknown: 0 };
    var shown = 0;

    SC.ITEMS.forEach(function (it) {
      var card = ui.cards[it.id];
      if (!card) return;
      var applicable = fuelOk && it.fuels.indexOf(state.fuel) >= 0;
      card.hidden = !applicable;
      if (!applicable) return;

      var iv = SC.intervalFor(it.id, state.fuel, state.condition);
      var cycleEl = $('cycle-' + it.id);
      if (cycleEl) cycleEl.textContent = cycleText(iv, state.fuel, state.condition);

      var r = ev && ev.ok ? byId[it.id] : null;
      if (!r) {
        card.setAttribute('data-level', 'unknown');
        $('badge-' + it.id).innerHTML = badgeHtml('unknown');
        $('rem-' + it.id).textContent = '—';
        $('due-' + it.id).textContent = '—';
        showErr('err-' + it.id, '');
        card.hidden = false;
        counts.all++;
        shown++;
        return;
      }

      card.setAttribute('data-level', r.level);
      $('badge-' + it.id).innerHTML = badgeHtml(r.level);
      showErr('err-' + it.id, r.level === 'invalid' ? r.error : '');

      var remEl = $('rem-' + it.id), dueEl = $('due-' + it.id);
      if (r.remainingKm === null) remEl.textContent = '—';
      else if (r.remainingKm < 0) remEl.textContent = SC.fmtKm(-r.remainingKm) + ' 초과';
      else if (r.remainingKm === 0) remEl.textContent = '0km · 오늘 도래';
      else remEl.textContent = SC.fmtKm(r.remainingKm);

      if (r.predictedDate) dueEl.textContent = r.predictedDate + ' (' + SC.fmtDday(r.daysLeft) + ')';
      else dueEl.textContent = '—';

      counts.all++;
      counts[r.level] = (counts[r.level] || 0) + 1;
      if (r.level === 'urgent' || r.level === 'soon') counts.due++;
      var visible = matchesFilter(r, ui.filter);
      card.hidden = !visible;
      if (visible) shown++;
    });

    $('cnt-all').textContent = String(counts.all);
    $('cnt-due').textContent = String(counts.due);
    $('cnt-urgent').textContent = String(counts.urgent);
    $('cnt-soon').textContent = String(counts.soon);
    $('cnt-ok').textContent = String(counts.ok);
    $('cnt-unknown').textContent = String(counts.unknown);

    updateCostPick();

    var empty = shown === 0;
    $('filterEmpty').hidden = !empty;
    if (empty) {
      var fe = FILTER_EMPTY[ui.filter] || ['조건에 맞는 소모품이 없어요', '다른 필터를 눌러 보거나, 카드에 마지막 교체 정보를 넣어 보세요.'];
      $('filterEmptyTitle').textContent = fe[0];
      $('filterEmptyDesc').textContent = fe[1];
    }
  }

  /* ══════════════════════════════════════════════════════════
   * 3) 정비 이력 기록장
   * ══════════════════════════════════════════════════════════ */
  function renderItemOptions() {
    var sel = $('recItem');
    if (!sel) return;
    var cur = sel.value;
    var list = SC.itemsForFuel(state.fuel);
    var opts = list.map(function (it) {
      return '<option value="' + esc(it.id) + '">' + esc(SC.itemDisplayName(it, state.fuel)) + '</option>';
    });
    opts.push('<option value="' + esc(SC.OTHER_ITEM) + '">' + esc(SC.OTHER_NAME) + '</option>');
    sel.innerHTML = opts.join('');
    var keep = false;
    for (var i = 0; i < list.length; i++) if (list[i].id === cur) keep = true;
    if (cur === SC.OTHER_ITEM) keep = true;
    if (keep) sel.value = cur;
    else sel.value = list.length ? list[0].id : SC.OTHER_ITEM;
  }

  function renderList() {
    var recs = SC.sortRecordsDesc(state.records);
    var costSum = SC.recordsCostSum(state.records);
    $('listSummary').textContent = recs.length
      ? ('전체 ' + recs.length + '건 · 비용 합계 ' + SC.fmtWonExact(costSum) + ' · 최신순')
      : '전체 0건';
    var empty = recs.length === 0;
    $('recEmpty').hidden = !empty;
    $('recList').hidden = empty;
    if (empty) { $('recList').innerHTML = ''; return; }

    $('recList').innerHTML = recs.map(function (r) {
      var when = esc(r.date) + ' (' + esc(SC.weekdayOf(r.date)) + ')' + (r.odoKm !== null ? ' · ' + esc(SC.fmtKm(r.odoKm)) : '');
      return '<li class="record-item" data-id="' + esc(r.id) + '">' +
        '<div class="rec-top">' +
          '<span class="rec-name">' + esc(r.name) + '</span>' +
          (r.cost !== null ? '<span class="rec-cost">' + esc(SC.fmtWonExact(r.cost)) + '</span>' : '') +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(r.date + ' ' + r.name) + ' 정비 이력 삭제">✕ 삭제</button>' +
        '</div>' +
        '<p class="rec-when">' + when + '</p>' +
        (r.memo ? '<p class="rec-memo">' + esc(r.memo) + '</p>' : '') +
        '</li>';
    }).join('');
  }

  function renderAll() {
    var ev = SC.evaluateAll(readRawState(), todayKey());
    ui.last = ev;
    renderSummary(ev);
    renderItems(ev);
    renderList();
  }

  /* ── 추가 · 삭제 ─────────────────────────────────────────── */
  function addFromForm() {
    clearErrs(['recDateErr', 'recItemErr', 'recOdoErr', 'recCostErr']);
    var now = Date.now();
    var tk = todayKey();
    var input = {
      date: $('recDate').value, itemId: $('recItem').value,
      odoKm: $('recOdo').value, cost: $('recCost').value, memo: $('recMemo').value
    };
    var built = SC.buildRecord(input, now, tk, state.records, state.fuel);
    if (!built.ok) {
      if (built.field === 'date') showErr('recDateErr', built.error);
      else if (built.field === 'itemId') showErr('recItemErr', built.error);
      else if (built.field === 'odoKm') showErr('recOdoErr', built.error);
      else if (built.field === 'cost') showErr('recCostErr', built.error);
      toast(built.error);
      return;
    }
    state.records = SC.addRecord(state.records, built.item);
    state.items = SC.applyRecordToItems(state.items, built.item);
    saveState();
    if (built.item.itemId !== SC.OTHER_ITEM) {
      var id = built.item.itemId;
      var kmEl = $('km-' + id), dEl = $('date-' + id);
      if (kmEl) kmEl.value = valOrEmpty(built.item.odoKm);
      if (dEl) dEl.value = built.item.date || '';
    }
    $('recOdo').value = '';
    $('recCost').value = '';
    $('recMemo').value = '';
    var dateEl = $('recDate');
    if (dateEl.value > tk || !dateEl.value) dateEl.value = tk;
    renderAll();
    toast('‘' + built.item.name + '’ 정비 이력을 추가했어요' + (built.item.itemId !== SC.OTHER_ITEM ? ' · 2번 계산기에 반영' : ''));
  }

  function deleteById(id) {
    var r = SC.findRecord(state.records, id);
    if (!r) return;
    askConfirm('이 정비 이력을 지울까요?\n' + r.date + ' (' + SC.weekdayOf(r.date) + ') · ' + r.name + (r.cost !== null ? ' · ' + SC.fmtWonExact(r.cost) : ''), '삭제', function () {
      state.records = SC.deleteRecord(state.records, id);
      saveState();
      renderList();
      toast('정비 이력을 지웠어요');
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

  /* ── 화면 값 ↔ 상태 ─────────────────────────────────────── */
  function syncInputs() {
    paintPressed($('fuelSeg'), 'data-fuel', state.fuel);
    paintPressed($('originSeg'), 'data-origin', state.origin);
    paintPressed($('condSeg'), 'data-cond', state.condition);
    $('odoKm').value = String(state.odoKm);
    $('monthlyKm').value = String(state.monthlyKm);
    SC.ITEMS.forEach(function (it) {
      var v = state.items[it.id] || {};
      var kmEl = $('km-' + it.id), dEl = $('date-' + it.id);
      if (kmEl) kmEl.value = valOrEmpty(v.km);
      if (dEl) dEl.value = v.date || '';
    });
    renderItemOptions();
    updateCostPick();
  }

  function setFuel(id) {
    if (!SC.validateFuel(id).ok) return;
    state.fuel = id;
    saveState();
    paintPressed($('fuelSeg'), 'data-fuel', id);
    renderItemOptions();
    renderAll();
  }
  function setOrigin(id) {
    if (!SC.validateOrigin(id).ok) return;
    state.origin = id;
    saveState();
    paintPressed($('originSeg'), 'data-origin', id);
    renderAll();
  }
  function setCondition(id) {
    if (!SC.validateCondition(id).ok) return;
    state.condition = id;
    saveState();
    paintPressed($('condSeg'), 'data-cond', id);
    renderAll();
  }

  function onGlobalInput() {
    persistOdoMonthly();
    persistItems();
    renderAll();
  }
  function onItemInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (!t.hasAttribute('data-km') && !t.hasAttribute('data-date')) return;
    persistOdoMonthly();
    persistItems();
    renderAll();
  }

  function cacheCards() {
    ui.cards = {};
    SC.ITEMS.forEach(function (it) {
      var el = document.querySelector('#itemList [data-item="' + it.id + '"]');
      if (el) ui.cards[it.id] = el;
    });
  }

  /* ── 이벤트 ─────────────────────────────────────────────── */
  function bindEvents() {
    $('fuelSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-fuel]');
      if (b) setFuel(b.getAttribute('data-fuel'));
    });
    $('originSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-origin]');
      if (b) setOrigin(b.getAttribute('data-origin'));
    });
    $('condSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-cond]');
      if (b) setCondition(b.getAttribute('data-cond'));
    });
    ['odoKm', 'monthlyKm'].forEach(function (id) {
      $(id).addEventListener('input', onGlobalInput);
      $(id).addEventListener('change', onGlobalInput);
    });

    $('itemList').addEventListener('input', onItemInput);
    $('itemList').addEventListener('change', onItemInput);
    $('itemList').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-clear]');
      if (!b) return;
      var id = b.getAttribute('data-clear');
      var kmEl = $('km-' + id), dEl = $('date-' + id);
      if (kmEl) kmEl.value = '';
      if (dEl) dEl.value = '';
      delete state.items[id];
      saveState();
      renderAll();
      toast(SC.itemDisplayName(SC.itemById(id), state.fuel) + ' 입력을 지웠어요');
    });

    $('filterRow').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-filter]');
      if (!b) return;
      ui.filter = b.getAttribute('data-filter');
      paintPressed($('filterRow'), 'data-filter', ui.filter);
      renderItems(ui.last);
    });

    /* 정비 이력 */
    $('recAdd').addEventListener('click', addFromForm);
    ['recOdo', 'recCost', 'recMemo'].forEach(function (id) {
      $(id).addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addFromForm(); }
      });
    });
    $('recDate').addEventListener('input', function () { showErr('recDateErr', ''); });
    $('recItem').addEventListener('change', function () { showErr('recItemErr', ''); });
    $('recOdo').addEventListener('input', function () { showErr('recOdoErr', ''); });
    $('recCost').addEventListener('input', function () { showErr('recCostErr', ''); });

    $('recList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (li) deleteById(li.getAttribute('data-id'));
    });

    /* 데이터 관리 */
    $('csvBtn').addEventListener('click', function () {
      download('car-maintenance-log-' + todayKey() + '.csv', SC.toCsv(state.records), 'text/csv;charset=utf-8');
      toast('CSV 파일을 내려받았어요');
    });
    $('exportBtn').addEventListener('click', function () {
      download('car-maintenance-backup-' + todayKey() + '.json', JSON.stringify(SC.toBackup(state), null, 2), 'application/json');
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
        syncInputs();
        renderAll();
        toast('정비 이력 ' + state.records.length + '건과 입력값을 가져왔어요');
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('resetBtn').addEventListener('click', function () {
      askConfirm('저장한 정비 이력 ' + state.records.length + '건과 차량 정보·마지막 교체 입력을 모두 지울까요?\n되돌릴 수 없어요.', '전체 초기화', function () {
        state = SC.defaultState();
        saveState();
        syncInputs();
        renderAll();
        toast('모든 기록과 입력을 지웠어요');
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
    var today = todayKey();
    $('recDate').value = today;
    $('recDate').setAttribute('max', today);
    $('recOdo').value = '';
    $('recCost').value = '';
    $('recMemo').value = '';

    cacheCards();
    bindConfirm();
    bindEvents();
    initTheme();
    syncInputs();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
