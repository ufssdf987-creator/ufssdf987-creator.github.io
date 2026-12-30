/*!
 * app.js — 여행·캠핑·출장 짐싸기 체크리스트 화면 (97호 /pack-checklist/)
 * 계산·데이터는 calc.js(PackCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.PACK_CHECKLIST_CONFIG || {};
  var PC = window.PackCalc;
  if (!PC) return;

  var KEY = CFG.storageKey || 'packChecklist.v1';
  var MAX_LISTS = PC.MAX_LISTS || 10;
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
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function isoNow() { return new Date().toISOString(); }
  function newId(prefix) {
    var r = Math.random().toString(36).slice(2, 6);
    return prefix + Date.now().toString(36) + r;
  }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return PC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return PC.defaultState();
  }

  var state = loadState();
  var ui = {
    filter: 'all',
    collapsed: {},          /* 카테고리 접기 상태: { docs: true } */
    editingItemId: null,
    listMode: 'new',        /* 'new' | 'rename' */
    listAutoName: ''
  };

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
    var st = $('saveState');
    if (st) {
      var d = new Date();
      st.textContent = '저장됨 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
  }

  function activeIndex() {
    for (var i = 0; i < state.lists.length; i++) if (state.lists[i].id === state.activeId) return i;
    return -1;
  }
  function activeList() {
    var idx = activeIndex();
    return idx >= 0 ? state.lists[idx] : null;
  }
  /* 현재 활성 목록을 새 내용으로 바꿉니다. */
  function replaceActive(newList) {
    var res = PC.replaceList(state, newList);
    if (res.ok) state = res.state;
    return res.ok;
  }
  function listEmoji(list) {
    if (!list) return '🧳';
    var p = list.presetId ? PC.presetById(list.presetId) : null;
    return p ? p.emoji : '🧳';
  }

  /* ── 토스트 ──────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 1900);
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
  function bindConfirm() {
    var dlg = $('confirmDialog');
    if (!dlg) return;
    $('confirmOk').addEventListener('click', function () { dlg.close('ok'); });
    $('confirmCancel').addEventListener('click', function () { dlg.close('cancel'); });
    dlg.addEventListener('close', function () {
      var ok = dlg.returnValue === 'ok';
      if (dlgResolve) { var r = dlgResolve; dlgResolve = null; r(ok); }
    });
  }

  /* ══════════════════════════════════════════════════════════
     상단 요약 3숫자
     ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var list = activeList();
    var st = PC.stats(list);

    $('sumDone').textContent = st.done + ' / ' + st.total;
    if (!list) $('sumDoneSub').textContent = '여행 목록을 만들면 시작돼요';
    else if (!st.total) $('sumDoneSub').textContent = '항목을 추가해 보세요';
    else $('sumDoneSub').textContent = '전체 ' + st.total + '개 항목';

    $('sumPct').textContent = st.pct + '%';
    if (!list || !st.total) $('sumPctSub').textContent = '체크한 항목 비율';
    else if (st.left === 0) $('sumPctSub').textContent = '모두 챙겼어요 🎉';
    else $('sumPctSub').textContent = '남은 짐 ' + st.left + '개';

    $('sumEssential').textContent = String(st.essentialLeft);
    if (!list) $('sumEssentialSub').textContent = '필수 항목 0개';
    else if (!st.essentialTotal) $('sumEssentialSub').textContent = '필수 표시된 항목 없음';
    else $('sumEssentialSub').textContent = '필수 ' + st.essentialTotal + '개 중 ' + st.essentialDone + '개 완료';

    $('sumBar').style.width = st.pct + '%';
  }

  /* ══════════════════════════════════════════════════════════
     내 여행 목록 (최대 10개)
     ══════════════════════════════════════════════════════════ */
  function renderLists() {
    var html = '';
    for (var i = 0; i < state.lists.length; i++) {
      var l = state.lists[i];
      var st = PC.stats(l);
      var on = l.id === state.activeId;
      html += '<button type="button" class="lchip" data-id="' + esc(l.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
        ' aria-label="' + esc(l.name + ' — 완료 ' + st.done + '/' + st.total + ' · ' + st.pct + '%') + '">' +
        '<span class="lchip-emoji" aria-hidden="true">' + esc(listEmoji(l)) + '</span>' +
        '<span class="lchip-name">' + esc(l.name) + '</span>' +
        '<span class="lchip-pct">' + st.pct + '%</span>' +
      '</button>';
    }
    $('listChips').innerHTML = html;
    $('listEmpty').hidden = state.lists.length > 0;
    var has = !!activeList();
    $('renameListBtn').disabled = !has;
    $('deleteListBtn').disabled = !has;
  }

  function onSelectList(id) {
    var res = PC.setActive(state, id);
    if (!res.ok) return;
    state = res.state;
    saveState();
    renderAll();
  }

  /* ══════════════════════════════════════════════════════════
     여행 유형 프리셋 5종
     ══════════════════════════════════════════════════════════ */
  function renderPresets() {
    var html = '';
    var list = PC.PRESETS || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      html += '<button type="button" class="preset-btn" data-preset="' + esc(p.id) + '"' +
        ' aria-label="' + esc(p.name + ' 프리셋으로 여행 목록 만들기 (' + p.items.length + '개 항목)') + '">' +
        '<span class="pb-top"><span class="pb-emoji" aria-hidden="true">' + esc(p.emoji) + '</span>' +
        '<span class="pb-count">' + p.items.length + '개</span></span>' +
        '<span class="pb-name">' + esc(p.name) + '</span>' +
        '<span class="pb-desc">' + esc(p.desc) + '</span>' +
      '</button>';
    }
    $('presetChips').innerHTML = html;
  }

  function onPresetClick(presetId) {
    var p = PC.presetById(presetId);
    if (!p) return;
    var cur = activeList();
    if (cur && cur.items.length === 0) {
      /* 빈 목록이면 그 목록을 프리셋으로 채웁니다(사용자가 붙인 이름은 유지). */
      var keepName = (cur.name && cur.name !== '새 여행') ? cur.name : p.name;
      var filled = PC.createListFromPreset(p.id, { id: cur.id, name: keepName, now: isoNow() });
      if (filled && replaceActive(filled)) {
        saveState(); renderAll();
        toast('“' + p.name + '” 프리셋 ' + p.items.length + '개로 채웠어요');
      }
      return;
    }
    if (state.lists.length >= MAX_LISTS) {
      toast('여행 목록은 최대 ' + MAX_LISTS + '개까지 저장할 수 있어요');
      return;
    }
    var nl = PC.createListFromPreset(p.id, { id: newId('l'), name: p.name, now: isoNow() });
    var res = PC.addList(state, nl);
    if (!res.ok) { toast(res.error || '목록을 만들지 못했어요'); return; }
    state = res.state;
    ui.filter = 'all';
    saveState();
    renderAll();
    toast('새 목록 “' + p.name + '”을 만들었어요 (' + p.items.length + '개 항목)');
  }

  /* ══════════════════════════════════════════════════════════
     짐싸기 체크리스트
     ══════════════════════════════════════════════════════════ */
  function itemHtml(it) {
    var tags = '';
    if (it.essential) tags += '<span class="tag tag--ess">⭐ 필수</span>';
    if (it.pre) tags += '<span class="tag tag--pre">⏰ 미리</span>';
    if (it.carry) tags += '<span class="tag tag--carry">⚠️ 보안검사</span>';
    var note = it.note ? '<span class="item-note">' + esc(it.note) + '</span>' : '';
    var label = it.name + (it.checked ? ' 체크됨, 누르면 해제' : ' 체크하기');
    return '<li class="item" data-id="' + esc(it.id) + '" data-cat="' + esc(it.cat) + '">' +
      '<button type="button" class="item-toggle' + (it.checked ? ' is-done' : '') + '" role="checkbox"' +
      ' aria-checked="' + (it.checked ? 'true' : 'false') + '" aria-label="' + esc(label) + '">' +
        '<span class="icheck" aria-hidden="true">✓</span>' +
        '<span class="item-main">' +
          '<span class="item-name">' + esc(it.name) + '</span>' +
          (tags ? '<span class="item-tags">' + tags + '</span>' : '') +
          note +
        '</span>' +
      '</button>' +
      '<span class="item-acts">' +
        '<button type="button" class="mini-btn" data-act="edit" aria-label="' + esc(it.name + ' 수정') + '" title="수정">✎</button>' +
        '<button type="button" class="mini-btn mini-btn--del" data-act="del" aria-label="' + esc(it.name + ' 삭제') + '" title="삭제">✕</button>' +
      '</span>' +
    '</li>';
  }

  function renderChecklist() {
    var list = activeList();
    $('checkEmpty').hidden = !!list;
    $('checkBody').hidden = !list;
    if (!list) {
      $('activeListName').textContent = '여행 목록 없음';
      $('sharePreview').textContent = '';
      return;
    }

    var st = PC.stats(list);
    $('activeListName').textContent = listEmoji(list) + ' ' + list.name + ' · ' + list.items.length + '개 항목';
    $('listBar').style.width = st.pct + '%';
    if (!st.total) {
      $('listLine').innerHTML = '이 목록은 아직 비어 있어요 — 조건 칩이나 <b>＋ 항목 추가</b>로 채워 보세요.';
    } else {
      $('listLine').innerHTML = '<b>' + st.done + ' / ' + st.total + '</b> 완료 · <b>' + st.pct + '%</b> · 남은 필수 <b>' + st.essentialLeft + '</b>개'
        + (st.left === 0 ? ' · 모두 챙겼어요 🎉' : '');
    }

    /* 조건별 자동 추가 칩 */
    var ch = '';
    for (var c = 0; c < PC.CONDITIONS.length; c++) {
      var cond = PC.CONDITIONS[c];
      var cs = PC.condStatus(list, cond.id);
      var added = cs.missing === 0;
      ch += '<button type="button" class="cond-chip' + (added ? ' is-added' : '') + '" data-cond="' + esc(cond.id) + '"' +
        (added ? ' disabled' : '') +
        ' aria-label="' + esc(cond.name + (added ? ' 추가됨' : ' 맞춤 품목 ' + cs.missing + '개 추가')) + '"' +
        ' title="' + esc(cond.desc) + '">' +
        '<span class="cond-emoji" aria-hidden="true">' + esc(cond.emoji) + '</span>' +
        '<span>' + esc(cond.name) + '</span>' +
        '<span class="cond-plus" aria-hidden="true">' + (added ? '✓' : '+' + cs.missing) + '</span>' +
      '</button>';
    }
    $('condChips').innerHTML = ch;

    /* 보기 필터 칩 */
    var fh = '';
    var flabels = { all: '전체', pre: '⏰ 미리 챙길 것', carry: '⚠️ 공항 보안검사' };
    for (var f = 0; f < PC.FILTERS.length; f++) {
      var fk = PC.FILTERS[f];
      fh += '<button type="button" class="fchip" data-filter="' + fk + '" aria-pressed="' + (ui.filter === fk ? 'true' : 'false') + '">' +
        '<span>' + flabels[fk] + '</span>' +
        '<span class="fchip-n">' + PC.filteredCount(list, fk) + '</span>' +
      '</button>';
    }
    $('filterChips').innerHTML = fh;

    /* 체크리스트 본문 */
    var html = '';
    if (!list.items.length) {
      $('filterEmpty').hidden = true;
      $('checklist').innerHTML = '<p class="empty-filter">이 여행 목록은 비어 있어요. 위의 조건 칩을 누르거나 <b>＋ 항목 추가</b>로 품목을 담아 보세요.</p>';
    } else {
      var cats = PC.visibleCats(list, ui.filter);
      if (!cats.length) {
        $('checklist').innerHTML = '';
        $('filterEmpty').hidden = false;
      } else {
        $('filterEmpty').hidden = true;
        for (var k = 0; k < cats.length; k++) {
          var cat = cats[k];
          var cst = PC.catStats(list, cat, ui.filter);
          var vis = PC.visibleItems(list, cat, ui.filter);
          var collapsed = !!ui.collapsed[cat];
          html += '<section class="cat-block" data-cat="' + cat + '">' +
            '<button type="button" class="cat-head" data-cat="' + cat + '" aria-expanded="' + (collapsed ? 'false' : 'true') + '" aria-controls="catList-' + cat + '">' +
              '<span class="cat-emoji" aria-hidden="true">' + PC.catEmoji(cat) + '</span>' +
              '<span class="cat-label">' + esc(PC.catLabel(cat)) + '</span>' +
              '<span class="cat-count' + (cst.total && cst.done === cst.total ? ' is-all' : '') + '">' + cst.done + ' / ' + cst.total + '</span>' +
              '<span class="cat-chev" aria-hidden="true">▾</span>' +
            '</button>' +
            '<ul class="item-list" id="catList-' + cat + '"' + (collapsed ? ' hidden' : '') + '>';
          for (var m = 0; m < vis.length; m++) html += itemHtml(vis[m]);
          html += '</ul></section>';
        }
        $('checklist').innerHTML = html;
      }
    }

    $('sharePreview').textContent = PC.shareText(list, CFG.siteUrl || '');
  }

  function onToggleItem(itemId) {
    var list = activeList();
    if (!list) return;
    var res = PC.toggleItem(list, itemId);
    if (!res.found) return;
    replaceActive(res.list);
    saveState();
    renderAll();
  }

  function onCondClick(condId) {
    var list = activeList();
    if (!list) return;
    var res = PC.addCondition(list, condId);
    if (!res.ok) { toast(res.error || '조건을 추가하지 못했어요'); return; }
    if (res.added > 0) {
      replaceActive(res.list);
      saveState();
      renderAll();
      var cond = PC.conditionById(condId);
      var msg = '“' + (cond ? cond.name : '조건') + '” 품목 ' + res.added + '개를 추가했어요';
      if (res.skipped) msg += ' · 중복 ' + res.skipped + '개 건너뜀';
      if (res.overflow) msg += ' · 최대 120개라 ' + res.overflow + '개는 못 넣음';
      toast(msg);
    } else if (res.overflow > 0) {
      toast('목록이 최대 120개라 더 추가할 수 없어요');
    } else {
      toast('이미 이 조건의 품목이 모두 들어 있어요');
      renderChecklist();
    }
  }

  function onDeleteItem(itemId) {
    var list = activeList();
    if (!list) return;
    var it = PC.findItem(list, itemId);
    if (!it) return;
    askConfirm('항목 삭제', '“' + it.name + '” 항목을 이 목록에서 지웁니다.', '삭제').then(function (ok) {
      if (!ok) return;
      var cur = activeList();
      if (!cur) return;
      var res = PC.removeItem(cur, itemId);
      if (!res.ok) return;
      replaceActive(res.list);
      saveState();
      renderAll();
      toast('항목을 지웠어요');
    });
  }

  function onResetChecks() {
    var list = activeList();
    if (!list) return;
    var st = PC.stats(list);
    if (!st.done) { toast('체크된 항목이 없어요'); return; }
    askConfirm('체크 초기화', '체크한 ' + st.done + '개 항목을 모두 해제합니다. 항목은 그대로 남아 다음 여행에 다시 쓸 수 있어요.', '초기화').then(function (ok) {
      if (!ok) return;
      var cur = activeList();
      if (!cur) return;
      var res = PC.resetChecks(cur);
      replaceActive(res.list);
      saveState();
      renderAll();
      toast('체크를 모두 풀었어요 — 다음 여행에 다시 쓰세요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     항목 추가·수정 대화상자
     ══════════════════════════════════════════════════════════ */
  var itemDialog = null;

  function openItemDialog(item) {
    itemDialog = itemDialog || $('itemDialog');
    ui.editingItemId = item ? item.id : null;
    $('itemDialogTitle').textContent = item ? '항목 수정' : '항목 추가';
    $('itemName').value = item ? item.name : '';
    $('itemCat').value = item ? item.cat : 'docs';
    $('itemEssential').checked = item ? !!item.essential : false;
    $('itemPre').checked = item ? !!item.pre : false;
    $('itemCarry').checked = item ? !!item.carry : false;
    $('itemNote').value = item ? (item.note || '') : '';
    $('itemNameErr').hidden = true;
    if (itemDialog && typeof itemDialog.showModal === 'function') {
      try { itemDialog.showModal(); } catch (e) { itemDialog.setAttribute('open', ''); }
    } else if (itemDialog) {
      itemDialog.setAttribute('open', '');
    }
    setTimeout(function () { try { $('itemName').focus(); } catch (e) { /* ignore */ } }, 40);
  }

  function closeItemDialog() {
    itemDialog = itemDialog || $('itemDialog');
    if (!itemDialog) return;
    if (typeof itemDialog.close === 'function' && itemDialog.open) itemDialog.close('cancel');
    else itemDialog.removeAttribute('open');
  }

  function saveItemForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    var list = activeList();
    if (!list) { closeItemDialog(); return; }
    var name = $('itemName').value.replace(/\s+/g, ' ').trim();
    if (!name) {
      $('itemNameErr').textContent = '항목 이름을 1~' + PC.ITEM_NAME_MAX + '자로 적어 주세요.';
      $('itemNameErr').hidden = false;
      try { $('itemName').focus(); } catch (err) { /* ignore */ }
      return;
    }
    var payload = {
      name: name,
      cat: $('itemCat').value,
      essential: $('itemEssential').checked,
      pre: $('itemPre').checked,
      carry: $('itemCarry').checked,
      note: $('itemNote').value
    };
    var res;
    var wasEdit = !!ui.editingItemId;
    if (wasEdit) {
      res = PC.updateItem(list, ui.editingItemId, payload);
    } else {
      payload.id = newId('i');
      res = PC.addItem(list, payload);
    }
    if (!res.ok) {
      $('itemNameErr').textContent = res.error || '저장하지 못했어요.';
      $('itemNameErr').hidden = false;
      return;
    }
    replaceActive(res.list);
    ui.filter = 'all';
    if (res.item) delete ui.collapsed[res.item.cat];
    saveState();
    closeItemDialog();
    renderAll();
    toast(wasEdit ? '항목을 수정했어요' : '항목을 추가했어요');
  }

  function bindItemDialog() {
    itemDialog = $('itemDialog');
    if (!itemDialog) return;
    $('itemForm').addEventListener('submit', saveItemForm);
    $('itemCancel').addEventListener('click', closeItemDialog);
    $('itemName').addEventListener('input', function () { $('itemNameErr').hidden = true; });
  }

  /* ══════════════════════════════════════════════════════════
     새 여행·이름 바꾸기 대화상자
     ══════════════════════════════════════════════════════════ */
  var listDialog = null;

  function buildListPresetOptions() {
    var sel = $('newListPreset');
    if (!sel) return;
    var html = '<option value="">🧳 빈 목록으로 시작</option>';
    for (var i = 0; i < PC.PRESETS.length; i++) {
      var p = PC.PRESETS[i];
      html += '<option value="' + esc(p.id) + '">' + esc(p.emoji + ' ' + p.name + ' (' + p.items.length + '개)') + '</option>';
    }
    sel.innerHTML = html;
  }

  function presetDefaultName(id) {
    var p = id ? PC.presetById(id) : null;
    return p ? p.name : '새 여행';
  }

  function openListDialog(mode) {
    listDialog = listDialog || $('listDialog');
    if (mode === 'new' && state.lists.length >= MAX_LISTS) {
      toast('여행 목록은 최대 ' + MAX_LISTS + '개까지 저장할 수 있어요');
      return;
    }
    ui.listMode = mode;
    $('listNameErr').hidden = true;
    if (mode === 'rename') {
      var cur = activeList();
      if (!cur) return;
      $('listDialogTitle').textContent = '목록 이름 바꾸기';
      $('presetRow').hidden = true;
      $('newListName').value = cur.name;
      $('listSave').textContent = '저장';
      ui.listAutoName = '';
    } else {
      $('listDialogTitle').textContent = '새 여행 목록';
      $('presetRow').hidden = false;
      $('newListPreset').value = 'domestic';
      ui.listAutoName = presetDefaultName('domestic');
      $('newListName').value = ui.listAutoName;
      $('listSave').textContent = '만들기';
    }
    if (listDialog && typeof listDialog.showModal === 'function') {
      try { listDialog.showModal(); } catch (e) { listDialog.setAttribute('open', ''); }
    } else if (listDialog) {
      listDialog.setAttribute('open', '');
    }
    setTimeout(function () { try { $('newListName').focus(); $('newListName').select(); } catch (e) { /* ignore */ } }, 40);
  }

  function closeListDialog() {
    listDialog = listDialog || $('listDialog');
    if (!listDialog) return;
    if (typeof listDialog.close === 'function' && listDialog.open) listDialog.close('cancel');
    else listDialog.removeAttribute('open');
  }

  function saveListForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    var name = $('newListName').value.replace(/\s+/g, ' ').trim();
    if (!name) {
      $('listNameErr').textContent = '목록 이름을 1~' + PC.LIST_NAME_MAX + '자로 적어 주세요.';
      $('listNameErr').hidden = false;
      try { $('newListName').focus(); } catch (err) { /* ignore */ }
      return;
    }
    if (ui.listMode === 'rename') {
      var cur = activeList();
      if (!cur) { closeListDialog(); return; }
      var rr = PC.renameList(cur, name);
      if (!rr.ok) {
        $('listNameErr').textContent = rr.error || '이름을 바꾸지 못했어요.';
        $('listNameErr').hidden = false;
        return;
      }
      replaceActive(rr.list);
      saveState();
      closeListDialog();
      renderAll();
      toast('목록 이름을 “' + rr.list.name + '”으로 바꿨어요');
      return;
    }
    var presetId = $('newListPreset').value || '';
    var nl = presetId
      ? PC.createListFromPreset(presetId, { id: newId('l'), name: name, now: isoNow() })
      : PC.createEmptyList({ id: newId('l'), name: name, now: isoNow() });
    var res = PC.addList(state, nl);
    if (!res.ok) {
      $('listNameErr').textContent = res.error || '목록을 만들지 못했어요.';
      $('listNameErr').hidden = false;
      return;
    }
    state = res.state;
    ui.filter = 'all';
    saveState();
    closeListDialog();
    renderAll();
    toast('새 여행 목록 “' + name + '”을 만들었어요');
  }

  function bindListDialog() {
    listDialog = $('listDialog');
    if (!listDialog) return;
    buildListPresetOptions();
    $('listForm').addEventListener('submit', saveListForm);
    $('listCancel').addEventListener('click', closeListDialog);
    $('newListName').addEventListener('input', function () { $('listNameErr').hidden = true; });
    $('newListPreset').addEventListener('change', function () {
      var id = $('newListPreset').value || '';
      var nextAuto = presetDefaultName(id);
      var cur = $('newListName').value.trim();
      if (!cur || cur === ui.listAutoName) $('newListName').value = nextAuto;
      ui.listAutoName = nextAuto;
    });
  }

  /* ══════════════════════════════════════════════════════════
     공유 복사 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function legacyCopy(text, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) done(); else toast('복사가 안 되면 미리보기를 길게 눌러 복사하세요');
    } catch (e) {
      toast('복사가 안 되면 미리보기를 길게 눌러 복사하세요');
    }
  }

  function onCopyShare() {
    var list = activeList();
    if (!list) { toast('여행 목록을 먼저 만들어 주세요'); return; }
    var text = PC.shareText(list, CFG.siteUrl || '');
    var done = function () { toast('카톡에 붙여넣을 남은 짐 텍스트를 복사했어요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  function onExport() {
    var bk = PC.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'pack-checklist-backup-' + dateKey() + '.json';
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
      var res = PC.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 여행 목록과 체크 상태로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        ui.filter = 'all';
        ui.collapsed = {};
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onResetAll() {
    askConfirm('전체 초기화', '모든 여행 목록과 체크 상태를 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = PC.defaultState();
      ui.filter = 'all';
      ui.collapsed = {};
      saveState();
      renderAll();
      toast('모든 여행 목록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 여행 목록 전환 */
    $('listChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.lchip');
      if (!b) return;
      onSelectList(b.getAttribute('data-id'));
    });
    $('newListBtn').addEventListener('click', function () { openListDialog('new'); });
    $('renameListBtn').addEventListener('click', function () { openListDialog('rename'); });
    $('deleteListBtn').addEventListener('click', function () {
      var cur = activeList();
      if (!cur) return;
      askConfirm('목록 삭제', '“' + cur.name + '” 목록과 체크 상태를 지웁니다. 되돌릴 수 없어요.', '삭제').then(function (ok) {
        if (!ok) return;
        var res = PC.removeList(state, cur.id);
        if (!res.ok) return;
        state = res.state;
        ui.filter = 'all';
        saveState();
        renderAll();
        toast('여행 목록을 삭제했어요');
      });
    });

    /* 여행 유형 프리셋 */
    $('presetChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.preset-btn');
      if (!b || b.disabled) return;
      onPresetClick(b.getAttribute('data-preset'));
    });

    /* 조건별 자동 추가 */
    $('condChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.cond-chip');
      if (!b || b.disabled) return;
      onCondClick(b.getAttribute('data-cond'));
    });

    /* 보기 필터 */
    $('filterChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.fchip');
      if (!b) return;
      var f = b.getAttribute('data-filter');
      if (!PC.isFilter(f)) f = 'all';
      ui.filter = f;
      renderChecklist();
    });

    /* 체크리스트: 체크·접기·수정·삭제 */
    $('checklist').addEventListener('click', function (e) {
      var head = closest(e.target, '.cat-head');
      if (head) {
        var cat = head.getAttribute('data-cat');
        ui.collapsed[cat] = !ui.collapsed[cat];
        renderChecklist();
        return;
      }
      var actBtn = closest(e.target, 'button[data-act]');
      if (actBtn) {
        var li = closest(actBtn, '.item');
        if (!li) return;
        var id = li.getAttribute('data-id');
        var act = actBtn.getAttribute('data-act');
        if (act === 'edit') {
          var list = activeList();
          var it = list ? PC.findItem(list, id) : null;
          if (it) openItemDialog(it);
        } else if (act === 'del') {
          onDeleteItem(id);
        }
        return;
      }
      var tog = closest(e.target, '.item-toggle');
      if (tog) {
        var li2 = closest(tog, '.item');
        if (li2) onToggleItem(li2.getAttribute('data-id'));
      }
    });

    /* 체크리스트 관리 버튼 */
    $('addItemBtn').addEventListener('click', function () {
      if (!activeList()) { toast('여행 목록을 먼저 만들어 주세요'); return; }
      openItemDialog(null);
    });
    $('resetChecksBtn').addEventListener('click', onResetChecks);
    $('copyShareBtn').addEventListener('click', onCopyShare);

    /* 데이터 관리 */
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('resetBtn').addEventListener('click', onResetAll);
  }

  /* ══════════════════════════════════════════════════════════
     테마 · 서비스워커 · 초기화
     ══════════════════════════════════════════════════════════ */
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

  function renderAll() {
    renderSummary();
    renderLists();
    renderPresets();
    renderChecklist();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    bindConfirm();
    bindItemDialog();
    bindListDialog();
    bindEvents();
    initTheme();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
