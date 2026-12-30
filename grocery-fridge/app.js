/*!
 * app.js — 냉장고 유통기한 D-Day · 장보기 체크 메모 (91호 /grocery-fridge/)
 * localStorage 자동 저장 · 렌더 · 이벤트 · 수정/확인 대화상자 · JSON 백업 · 테마 · SW 등록
 */
(function () {
  'use strict';

  var CFG = window.FRIDGE_CONFIG || {};
  var C = window.FridgeCalc;
  var PRESETS = CFG.presets || [];
  var KEY = CFG.storageKey || 'groceryFridge.v1';

  var state = C.emptyState();
  var ui = { tab: 'fridge', zone: 'all', sort: 'soon' };
  var editingId = null;

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + C.pad2(d.getMonth() + 1) + '-' + C.pad2(d.getDate());
  }

  function defaultExpire() {
    return C.addDaysISO(todayISO(), typeof CFG.defaultShelfDays === 'number' ? CFG.defaultShelfDays : 7);
  }

  /* ── 저장 ────────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) state = C.sanitizeState(JSON.parse(raw));
    } catch (e) {
      state = C.emptyState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 1, items: state.items, shopping: state.shopping, updatedAt: new Date().toISOString()
      }));
    } catch (e) { /* 저장 공간이 없거나 시크릿 모드면 조용히 넘어감 */ }
  }

  /* ── 토스트 ──────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2000);
  }

  /* ── 확인 대화상자 ───────────────────────────────────────── */
  var dlgResolve = null;
  function askConfirm(title, msg, okLabel) {
    return new Promise(function (resolve) {
      var dlg = $('confirmDialog');
      if (!dlg || typeof dlg.showModal !== 'function') { resolve(window.confirm(msg)); return; }
      $('confirmTitle').textContent = title;
      $('confirmMsg').textContent = msg;
      $('confirmOk').textContent = okLabel || '확인';
      dlgResolve = resolve;
      try { dlg.showModal(); } catch (e) { dlgResolve = null; resolve(window.confirm(msg)); }
    });
  }

  function bindDialog() {
    var dlg = $('confirmDialog');
    if (!dlg) return;
    $('confirmOk').addEventListener('click', function () { dlg.close('ok'); });
    $('confirmCancel').addEventListener('click', function () { dlg.close('cancel'); });
    dlg.addEventListener('close', function () {
      var ok = dlg.returnValue === 'ok';
      if (dlgResolve) { var r = dlgResolve; dlgResolve = null; r(ok); }
    });
  }

  /* ── 선택 상자 채우기 ────────────────────────────────────── */
  function fillSelect(sel, ids, labels, emojis) {
    if (!sel) return;
    var html = '';
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      html += '<option value="' + esc(id) + '">' + esc((emojis[id] ? emojis[id] + ' ' : '') + labels[id]) + '</option>';
    }
    sel.innerHTML = html;
  }

  function fillSelects() {
    fillSelect($('addZone'), C.ZONES, C.ZONE_LABEL, C.ZONE_EMOJI);
    fillSelect($('editZone'), C.ZONES, C.ZONE_LABEL, C.ZONE_EMOJI);
    fillSelect($('addCat'), C.CATS, C.CAT_LABEL, C.CAT_EMOJI);
    fillSelect($('shopCat'), C.CATS, C.CAT_LABEL, C.CAT_EMOJI);
    fillSelect($('editCat'), C.CATS, C.CAT_LABEL, C.CAT_EMOJI);
  }

  /* ── 프리셋 칩 ───────────────────────────────────────────── */
  function buildPresets() {
    var box = $('presetChips');
    if (!box) return;
    var html = '';
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i];
      html += '<button type="button" class="pchip" data-preset="' + i + '" title="' + esc(C.zoneLabel(p.zone) + ' · ' + C.catLabel(p.category) + ' · 권장 ' + p.days + '일') + '">'
        + '<em aria-hidden="true">' + esc(p.emoji || '') + '</em>'
        + '<span>' + esc(p.name) + '</span>'
        + '<small>' + esc(p.days + '일') + '</small>'
        + '</button>';
    }
    box.innerHTML = html;
  }

  function emojiFor(item) {
    var key = C.normName(item.name);
    for (var i = 0; i < PRESETS.length; i++) {
      if (C.normName(PRESETS[i].name) === key) return PRESETS[i].emoji || '';
    }
    return C.CAT_EMOJI[item.category] || '📦';
  }

  /* ══════════════════════════════════════════════════════════
     렌더
     ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var t = todayISO();
    var sm = C.summarize(state.items, state.shopping, t);
    var st = C.shopTotal(state.shopping);

    $('sumItems').textContent = String(sm.total);
    $('sumItemsSub').textContent = '냉장 ' + sm.zones.fridge + ' · 냉동 ' + sm.zones.freezer + ' · 실온 ' + sm.zones.room;

    $('sumUrgent').textContent = String(sm.urgent);
    $('sumUrgentSub').textContent = '지남 ' + sm.expired + ' · 오늘 ' + sm.today;
    var u = $('sumUrgent');
    u.classList.toggle('is-hot', sm.expired > 0);
    u.classList.toggle('is-warm', sm.expired === 0 && sm.urgent > 0);

    $('sumShop').textContent = String(sm.shopLeft);
    $('sumShopSub').textContent = '예상 ' + C.formatWon(st.remaining);

    $('tabFridgeN').textContent = String(state.items.length);
    $('tabShopN').textContent = String(sm.shopLeft);

    var tl = $('todayLabel');
    if (tl) tl.textContent = '오늘 ' + C.prettyDate(t);
  }

  function renderTabs() {
    var tabs = document.querySelectorAll('.main-tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === ui.tab;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    $('panelFridge').hidden = ui.tab !== 'fridge';
    $('panelShop').hidden = ui.tab !== 'shop';
  }

  function renderZones() {
    var zc = C.zoneCounts(state.items);
    $('zAllN').textContent = String(zc.all);
    $('zFridgeN').textContent = String(zc.fridge);
    $('zFreezerN').textContent = String(zc.freezer);
    $('zRoomN').textContent = String(zc.room);
    var chips = document.querySelectorAll('#zoneTabs .zchip[data-zone]');
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-zone') === ui.zone;
      chips[i].classList.toggle('is-active', on);
      chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var segs = document.querySelectorAll('#sortSeg .seg-btn[data-sort]');
    for (var j = 0; j < segs.length; j++) {
      var on2 = segs[j].getAttribute('data-sort') === ui.sort;
      segs[j].classList.toggle('is-active', on2);
      segs[j].setAttribute('aria-pressed', on2 ? 'true' : 'false');
    }
  }

  function foodRowHtml(it, t) {
    var st = C.statusOf(it.expire, t);
    var emoji = emojiFor(it);
    var h = '<li class="food-item is-' + st.level + '" data-id="' + esc(it.id) + '">';
    h += '<span class="food-emoji" aria-hidden="true">' + esc(emoji) + '</span>';
    h += '<div class="food-main">';
    h += '<div class="food-title"><strong>' + esc(it.name) + '</strong>'
      + (it.qty ? '<span class="food-qty">' + esc(it.qty) + '</span>' : '') + '</div>';
    h += '<p class="food-meta">'
      + '<span class="tag">' + esc((C.ZONE_EMOJI[it.zone] || '') + ' ' + C.zoneLabel(it.zone)) + '</span>'
      + '<span class="tag tag--cat">' + esc(C.catLabel(it.category)) + '</span>'
      + (it.expire ? '<span class="food-date">' + esc(C.dateLabel(it.expire)) + '</span>' : '<span>기한 없음</span>')
      + '</p>';
    if (it.memo) h += '<p class="food-memo">' + esc(it.memo) + '</p>';
    h += '<div class="food-actions">'
      + '<button type="button" class="act-btn act-btn--eat" data-act="eat">✓ 소비 완료</button>'
      + '<button type="button" class="act-btn act-btn--cart" data-act="cart">🛒 장보기로</button>'
      + '<button type="button" class="act-btn" data-act="edit">수정</button>'
      + '<button type="button" class="act-btn act-btn--del" data-act="del">삭제</button>'
      + '</div>';
    h += '</div>';
    h += '<span class="dday dday--' + st.level + '">' + esc(st.label)
      + (st.level === 'none' ? '' : '<small>' + esc(st.hint) + '</small>') + '</span>';
    h += '</li>';
    return h;
  }

  function renderFridge() {
    var t = todayISO();
    var list = C.sortItems(C.filterItems(state.items, ui.zone), t, ui.sort);
    $('listCount').textContent = String(list.length);
    var box = $('foodList');
    var empty = $('fridgeEmpty');

    if (!list.length) {
      box.innerHTML = '';
      empty.hidden = false;
      var hasAny = state.items.length > 0;
      $('fridgeEmptyTitle').textContent = hasAny ? '이 구역엔 저장된 식재료가 없어요' : '아직 등록된 식재료가 없어요';
      $('fridgeEmptyDesc').innerHTML = hasAny
        ? '다른 보관 구역을 골라보거나, 위의 <b>프리셋 12종</b>으로 바로 추가해 보세요.'
        : '위의 <b>프리셋 12종</b>을 누르면 보관 구역·권장 일수가 자동으로 들어가 바로 추가돼요. 직접 추가해도 됩니다.';
      return;
    }
    empty.hidden = true;
    var html = '';
    for (var i = 0; i < list.length; i++) html += foodRowHtml(list[i], t);
    box.innerHTML = html;
  }

  function shopRowHtml(it) {
    var priceHtml = it.price > 0
      ? '<span class="shop-price">' + esc(C.formatWon(it.price)) + '</span>'
      : '<span class="shop-price is-zero" aria-label="금액 없음">—</span>';
    return '<li class="shop-item' + (it.done ? ' is-done' : '') + '" data-id="' + esc(it.id) + '">'
      + '<label class="shop-check"><input type="checkbox" data-act="toggle"' + (it.done ? ' checked' : '')
      + ' aria-label="' + esc(it.name + ' 완료') + '"><span class="cb" aria-hidden="true">✓</span></label>'
      + '<div class="shop-main"><span class="shop-name">' + esc(it.name) + '</span>'
      + (it.qty ? '<span class="shop-qty">' + esc(it.qty) + '</span>' : '') + '</div>'
      + priceHtml
      + '<button type="button" class="shop-del" data-act="del" aria-label="' + esc(it.name + ' 삭제') + '">✕</button>'
      + '</li>';
  }

  function renderShop() {
    var st = C.shopTotal(state.shopping);
    $('shopCount').textContent = String(state.shopping.length);
    $('shopSum').textContent = C.formatWon(st.remaining);
    var sub = '남은 ' + st.leftCount + '개 · 완료 ' + st.doneCount + '개';
    if (st.doneCount > 0 && st.doneSum > 0) sub += ' · 완료 포함 ' + C.formatWon(st.all);
    $('shopSumSub').textContent = sub;

    var clearBtn = $('clearDoneBtn');
    clearBtn.disabled = st.doneCount === 0;
    clearBtn.textContent = '✓ 완료 일괄 정리' + (st.doneCount > 0 ? ' (' + st.doneCount + ')' : '');

    var groups = C.groupShopping(state.shopping);
    var box = $('shopGroups');
    var empty = $('shopEmpty');
    if (!groups.length) {
      box.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    var html = '';
    for (var g = 0; g < groups.length; g++) {
      var gr = groups[g];
      var leftN = 0;
      for (var k = 0; k < gr.items.length; k++) if (!gr.items[k].done) leftN++;
      html += '<section class="shop-group" aria-label="' + esc(gr.label) + '">'
        + '<h3 class="shop-group-title">' + esc(gr.emoji + ' ' + gr.label)
        + ' <span>' + esc(leftN + '개 남음 · ' + gr.items.length + '개') + '</span></h3>'
        + '<ul class="shop-list">';
      for (var i = 0; i < gr.items.length; i++) html += shopRowHtml(gr.items[i]);
      html += '</ul></section>';
    }
    box.innerHTML = html;
  }

  function renderAll() {
    renderSummary();
    renderTabs();
    renderZones();
    renderFridge();
    renderShop();
  }

  /* ══════════════════════════════════════════════════════════
     폼 도우미
     ══════════════════════════════════════════════════════════ */
  function showErr(id, msg) {
    var el = $(id);
    if (!el) return;
    if (msg) { el.textContent = msg; el.hidden = false; }
    else { el.textContent = ''; el.hidden = true; }
  }

  function resetAddForm() {
    $('addName').value = '';
    $('addQty').value = '';
    $('addMemo').value = '';
    $('addExpire').value = defaultExpire();
    showErr('addErr', '');
  }

  /* ══════════════════════════════════════════════════════════
     수정 대화상자
     ══════════════════════════════════════════════════════════ */
  function openEdit(id) {
    var it = C.findItem(state.items, id);
    if (!it) return;
    var dlg = $('editDialog');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    editingId = id;
    $('editName').value = it.name;
    $('editQty').value = it.qty || '';
    $('editZone').value = it.zone;
    $('editCat').value = it.category;
    $('editExpire').value = it.expire || '';
    $('editMemo').value = it.memo || '';
    showErr('editErr', '');
    try { dlg.showModal(); } catch (e) { editingId = null; }
    try { $('editName').focus(); } catch (e) { /* ignore */ }
  }

  function bindEditDialog() {
    var dlg = $('editDialog');
    if (!dlg) return;
    $('editCancel').addEventListener('click', function () { dlg.close('cancel'); });
    dlg.addEventListener('close', function () { editingId = null; });
    $('editForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!editingId) return;
      var res = C.updateItem(state, editingId, {
        name: $('editName').value,
        qty: $('editQty').value,
        zone: $('editZone').value,
        category: $('editCat').value,
        expire: $('editExpire').value,
        memo: $('editMemo').value
      }, todayISO());
      if (!res.ok) { showErr('editErr', res.message || '저장하지 못했어요.'); return; }
      state = res.state;
      saveState();
      renderAll();
      dlg.close('ok');
      toast('수정했어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 메인 탭 */
    var tabs = document.querySelectorAll('.main-tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        ui.tab = this.getAttribute('data-tab');
        renderTabs();
      });
    }

    /* 보관 구역 필터 */
    $('zoneTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('.zchip[data-zone]');
      if (!btn) return;
      ui.zone = btn.getAttribute('data-zone');
      renderZones();
      renderFridge();
    });

    /* 정렬 */
    $('sortSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('.seg-btn[data-sort]');
      if (!btn) return;
      ui.sort = btn.getAttribute('data-sort');
      renderZones();
      renderFridge();
    });

    /* 프리셋 원클릭 */
    $('presetChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.pchip[data-preset]');
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-preset'));
      var preset = PRESETS[idx];
      if (!preset) return;
      var res = C.addPreset(state, preset, todayISO());
      if (!res.ok) return;
      state = res.state;
      saveState();
      renderAll();
      var st = C.statusOf(res.item.expire, todayISO());
      var label = st.level === 'none' ? '' : ' · ' + st.label;
      if (res.mode === 'refreshed') toast(preset.emoji + ' ' + preset.name + ' 기한 갱신' + label);
      else toast(preset.emoji + ' ' + preset.name + ' 추가 · ' + C.zoneLabel(res.item.zone) + label);
    });

    /* 냉장고에 추가 */
    $('addForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var res = C.addItem(state, {
        name: $('addName').value,
        qty: $('addQty').value,
        zone: $('addZone').value,
        category: $('addCat').value,
        expire: $('addExpire').value,
        memo: $('addMemo').value
      }, todayISO());
      if (!res.ok) {
        showErr('addErr', res.message || '품목명을 입력해 주세요.');
        try { $('addName').focus(); } catch (err) { /* ignore */ }
        return;
      }
      state = res.state;
      saveState();
      renderAll();
      resetAddForm();
      var st = C.statusOf(res.item.expire, todayISO());
      toast('냉장고에 추가 · ' + C.zoneLabel(res.item.zone) + (st.level === 'none' ? ' · 기한 없음' : ' · ' + st.label));
      try { $('addName').focus(); } catch (err2) { /* ignore */ }
    });

    /* 식재료 항목 동작 (위임) */
    $('foodList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var li = btn.closest('.food-item');
      var id = li && li.getAttribute('data-id');
      if (!id) return;
      var act = btn.getAttribute('data-act');
      var item = C.findItem(state.items, id);

      if (act === 'eat') {
        var r = C.consumeItem(state, id);
        state = r.state;
        saveState();
        renderAll();
        toast('✓ ' + (item ? item.name : '') + ' 소비 완료');
      } else if (act === 'cart') {
        var r2 = C.moveItemToShopping(state, id, todayISO());
        if (!r2.ok) return;
        state = r2.state;
        saveState();
        renderAll();
        toast(r2.already ? '이미 장보기 목록에 있어요 — 장보기 탭 확인' : '🛒 장보기 목록에 추가했어요');
      } else if (act === 'edit') {
        openEdit(id);
      } else if (act === 'del') {
        var r3 = C.removeItem(state, id);
        state = r3.state;
        saveState();
        renderAll();
        if (r3.ok) toast((item ? item.name : '') + ' 삭제했어요');
      }
    });

    /* 장보기 추가 */
    $('shopForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var res = C.addShopItem(state, {
        name: $('shopName').value,
        qty: $('shopQty').value,
        category: $('shopCat').value,
        price: $('shopPrice').value
      }, todayISO());
      if (!res.ok) {
        showErr('shopErr', res.message || '품목명을 입력해 주세요.');
        try { $('shopName').focus(); } catch (err) { /* ignore */ }
        return;
      }
      state = res.state;
      saveState();
      renderAll();
      $('shopName').value = '';
      $('shopQty').value = '';
      $('shopPrice').value = '';
      showErr('shopErr', '');
      toast('🛒 장보기 목록에 추가');
      try { $('shopName').focus(); } catch (err2) { /* ignore */ }
    });

    /* 장보기 체크·삭제 (위임) */
    $('shopGroups').addEventListener('change', function (e) {
      var cb = e.target.closest('input[data-act="toggle"]');
      if (!cb) return;
      var li = cb.closest('.shop-item');
      var id = li && li.getAttribute('data-id');
      if (!id) return;
      var r = C.toggleShopItem(state, id);
      if (!r.ok) return;
      state = r.state;
      saveState();
      renderAll();
    });
    $('shopGroups').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act="del"]');
      if (!btn) return;
      var li = btn.closest('.shop-item');
      var id = li && li.getAttribute('data-id');
      if (!id) return;
      var r = C.removeShopItem(state, id);
      state = r.state;
      saveState();
      renderAll();
      if (r.ok) toast('장보기 목록에서 뺐어요');
    });

    /* 카톡용 텍스트 복사 */
    $('copyBtn').addEventListener('click', function () {
      var text = C.shareText(state.shopping, todayISO());
      copyText(text).then(function (ok) {
        toast(ok ? '복사 완료 — 카톡에 붙여넣기 하세요' : '복사가 안 되면 목록을 길게 눌러 직접 복사하세요');
      });
    });

    /* 완료 일괄 정리 */
    $('clearDoneBtn').addEventListener('click', function () {
      var st = C.shopTotal(state.shopping);
      if (st.doneCount === 0) return;
      askConfirm('완료 일괄 정리', '완료(체크)한 ' + st.doneCount + '개를 장보기 목록에서 지울까요?', '정리하기').then(function (ok) {
        if (!ok) return;
        var r = C.clearDoneShop(state);
        state = r.state;
        saveState();
        renderAll();
        toast(r.removed + '개를 정리했어요');
      });
    });

    /* 데이터 관리 */
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('resetBtn').addEventListener('click', onReset);
  }

  /* ── 클립보드 ────────────────────────────────────────────── */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      ta.parentNode.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
      } catch (e) { return Promise.resolve(legacyCopy(text)); }
    }
    return Promise.resolve(legacyCopy(text));
  }

  /* ── JSON 백업 / 복원 / 초기화 ──────────────────────────── */
  function onExport() {
    var payload = C.exportPayload(state, new Date().toISOString());
    var text = JSON.stringify(payload, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'grocery-fridge-backup-' + todayISO() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('백업 파일을 내려받았어요');
    } catch (e) {
      toast('내보내기에 실패했어요');
    }
  }

  function onImportFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = C.importPayload(String(reader.result || ''));
      input.value = '';
      if (!res) { toast('이 파일은 냉장고·장보기 백업 파일이 아니에요'); return; }
      askConfirm('JSON 가져오기',
        '지금 목록을 백업 파일의 내용으로 덮어씁니다. (품목 ' + res.items.length + '개 · 장보기 ' + res.shopping.length + '개) 계속할까요?',
        '가져오기').then(function (ok) {
          if (!ok) return;
          state = res;
          saveState();
          renderAll();
          toast('백업을 가져왔어요');
        });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '냉장고 품목과 장보기 목록을 모두 지우고 처음 상태로 돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = C.emptyState();
      ui.tab = 'fridge';
      ui.zone = 'all';
      ui.sort = 'soon';
      resetAddForm();
      saveState();
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ── 테마 · 서비스워커 ──────────────────────────────────── */
  function initTheme() {
    var btn = $('themeBtn'), icon = $('themeIcon');
    if (!btn) return;
    function cur() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
    function paint() {
      if (icon) icon.textContent = cur() === 'light' ? '☾' : '☀';
      btn.setAttribute('aria-label', cur() === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환');
    }
    btn.addEventListener('click', function () {
      var next = cur() === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pickle-theme', next); localStorage.setItem('hub-theme', next); } catch (e) { /* ignore */ }
      paint();
    });
    paint();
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
    loadState();
    fillSelects();
    buildPresets();
    bindDialog();
    bindEditDialog();
    bindEvents();
    initTheme();
    $('addExpire').value = defaultExpire();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
