/*!
 * app.js — 약·영양제 복용 체크 & 재고 D-Day 트래커 화면 (99호 /pill-care/)
 * 계산은 calc.js(PillCare)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.PILL_CARE_CONFIG || {};
  var PC = window.PillCare;
  if (!PC) return;

  var KEY = CFG.storageKey || 'pillCare.v1';
  var MAX_ITEMS = PC.MAX_ITEMS || 40;
  var $ = function (id) { return document.getElementById(id); };

  function closest(el, sel) {
    while (el && el !== document) {
      if (el.matches && el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  }

  /* ── 날짜 도우미 ─────────────────────────────────────────── */
  function todayKey() { return PC.toKey(new Date()); }
  var WD = PC.WEEKDAYS;
  function longDateShort(key) {
    var d = PC.parseKey(key);
    if (!d) return key || '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WD[d.getDay()] + ')';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
  var now0 = new Date();
  var ui = {
    viewDate: todayKey(),
    calMode: 'week',
    weekOffset: 0,
    calYear: now0.getFullYear(),
    calMonth: now0.getMonth(),
    editingId: null,
    editEmoji: (CFG.emojis && CFG.emojis[0]) || '💊',
    editColor: (CFG.colors && CFG.colors[0]) || '#F0A63B',
    editSlots: [0]
  };

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
    var st = $('saveState');
    if (st) {
      var d = new Date();
      var hh = (d.getHours() < 10 ? '0' : '') + d.getHours();
      var mm = (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
      st.textContent = '저장됨 ' + hh + ':' + mm;
    }
  }

  function newId() {
    var r = Math.random().toString(36).slice(2, 6);
    return 'p' + Date.now().toString(36) + r;
  }
  function itemById(id) { return PC.findItem(state.items, id); }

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
    var tk = todayKey();
    var d = PC.parseKey(tk);
    var ts = PC.dayStats(state.items, state.records, tk);
    var st = PC.streakOf(state.items, state.records, tk);
    var ms = PC.monthStats(state.items, state.records, d.getFullYear(), d.getMonth(), tk);
    var rl = PC.restockItems(state.items, tk);
    var due = rl.filter(function (r) { return r.restock; });

    $('sumToday').textContent = ts.done + ' / ' + ts.total;
    if (!state.items.length) {
      $('sumTodaySub').textContent = '약·영양제를 먼저 추가하세요';
    } else if (!ts.total) {
      $('sumTodaySub').textContent = '오늘 예정된 복용이 없어요';
    } else {
      $('sumTodaySub').textContent = '오늘 ' + ts.total + '회 · ' + PC.fmtPct(ts.rate)
        + (ts.remaining ? ' · 남은 ' + ts.remaining + '회' : ' · 모두 완료 ✓');
    }

    $('sumStreak').textContent = String(st.current);
    if (!state.items.length) {
      $('sumStreakSub').textContent = '기록을 쌓으면 이어져요';
    } else if (!st.current && !st.best) {
      $('sumStreakSub').textContent = '아직 완료한 날 없음 · 최고 0일';
    } else {
      $('sumStreakSub').textContent = '최고 ' + st.best + '일 · 이번 달 ' + PC.fmtPct(ms.rate)
        + (st.doneToday ? ' · 오늘 완료 ✓' : (st.scheduledToday ? ' · 오늘 아직' : ''));
    }

    $('sumRestock').textContent = String(due.length);
    if (!state.items.length) {
      $('sumRestockSub').textContent = 'D-7 이내 알림';
    } else if (!due.length) {
      $('sumRestockSub').textContent = rl.length ? '임박 없음 · 가장 빠른 ' + rl[0].name + ' D-' + rl[0].daysLeft : '임박 없음';
    } else {
      $('sumRestockSub').textContent = due[0].name + ' ' + due[0].badge + (due.length > 1 ? ' 외 ' + (due.length - 1) + '개' : '');
    }
  }

  /* ══════════════════════════════════════════════════════════
     오늘의 복용 (시간대별)
     ══════════════════════════════════════════════════════════ */
  function doseToggleHtml(item, slot, done) {
    var tk = todayKey();
    var sc = PC.stockCalc(item, tk);
    var ex = PC.expiryCalc(item, tk);
    var flag = '';
    if (sc.level === 'empty') flag = '<span class="dose-flag flag-soon">' + esc(sc.badge) + '</span>';
    else if (sc.level === 'soon') flag = '<span class="dose-flag flag-soon">' + esc(sc.badge) + '</span>';
    else if (ex && ex.status === 'expired') flag = '<span class="dose-flag flag-exp">유통기한 지남</span>';
    else if (ex && ex.status === 'soon') flag = '<span class="dose-flag flag-exp-soon">' + esc(ex.badge) + '</span>';

    var sub = '1회 ' + PC.fmtQty(sc.dose) + esc(item.unit) + ' · 남은 ' + PC.fmtNum(sc.stock) + esc(item.unit) + ' · ' + esc(sc.badge);
    var label = item.name + ' ' + PC.slotLabel(slot) + ' ' + PC.fmtQty(sc.dose) + item.unit + (done ? ' 체크됨, 누르면 해제' : ' 체크하기');
    return '<li class="dose-item">' +
      '<button type="button" class="dose-toggle' + (done ? ' is-done' : '') + '" data-id="' + esc(item.id) + '" data-slot="' + slot + '"' +
      ' role="checkbox" aria-checked="' + (done ? 'true' : 'false') + '" aria-label="' + esc(label) + '" style="--hc:' + esc(item.color) + '">' +
        '<span class="dcheck" aria-hidden="true">✓</span>' +
        '<span class="dose-emoji" aria-hidden="true">' + esc(item.emoji) + '</span>' +
        '<span class="dose-main">' +
          '<span class="dose-name">' + esc(item.name) + '</span>' +
          '<span class="dose-sub">' + sub + '</span>' +
        '</span>' +
        flag +
      '</button>' +
    '</li>';
  }

  function renderToday() {
    var tk = todayKey();
    var dateKey = ui.viewDate > tk ? tk : ui.viewDate;
    ui.viewDate = dateKey;
    var isToday = dateKey === tk;

    $('dayLabel').textContent = isToday ? ('오늘 · ' + longDateShort(dateKey)) : longDateShort(dateKey);
    $('todayBtn').hidden = isToday;
    $('dayNext').disabled = isToday;

    /* 재구매 임박 배너 */
    var due = PC.restockItems(state.items, tk).filter(function (r) { return r.restock; });
    var banner = $('restockBanner');
    if (due.length) {
      var parts = [];
      for (var b = 0; b < due.length && b < 3; b++) {
        var rr = due[b];
        parts.push(esc(rr.name) + ' <b>' + esc(rr.badge) + '</b>'
          + (rr.runOutDate ? ' <span class="rb-date">' + esc(rr.runOutDate) + ' 소진</span>' : ' <span class="rb-date">재고를 채워 주세요</span>'));
      }
      banner.innerHTML = '<span class="rb-title">🔔 재구매 임박</span><span class="rb-list">' + parts.join(' · ')
        + (due.length > 3 ? ' 외 ' + (due.length - 3) + '개' : '') + '</span>';
      banner.hidden = false;
    } else {
      banner.hidden = true;
      banner.innerHTML = '';
    }

    /* 시간대별 블록 */
    var slots = PC.slotProgress(state.items, state.records, dateKey);
    var nowSlot = PC.currentSlotOf(new Date().getHours());
    var html = '';
    var anySlot = false;
    for (var s = 0; s < 4; s++) {
      var g = slots[s];
      if (!g.total) continue;
      anySlot = true;
      html += '<div class="slot-block slot-' + s + '" style="--sc:' + g.color + '">' +
        '<div class="slot-head">' +
          '<span class="slot-name"><span aria-hidden="true">' + g.emoji + '</span> ' + esc(g.label)
            + (isToday && s === nowSlot ? ' <span class="slot-now">지금</span>' : '') + '</span>' +
          '<span class="slot-count"><b>' + g.done + '</b>/' + g.total + ' · ' + PC.fmtPct(g.rate) + '</span>' +
        '</div>' +
        '<div class="slot-bar" aria-hidden="true"><i style="width:' + (g.rate || 0) + '%"></i></div>' +
        '<ul class="dose-list">';
      for (var e = 0; e < g.entries.length; e++) {
        var ent = g.entries[e];
        var it = itemById(ent.id);
        if (!it) continue;
        html += doseToggleHtml(it, s, ent.done);
      }
      html += '</ul></div>';
    }
    if (state.items.length && !anySlot) html = '<p class="slot-none">이 날짜에는 예정된 복용이 없어요.</p>';
    $('slotWrap').innerHTML = html;
    $('todayEmpty').hidden = state.items.length > 0;

    var ts = PC.dayStats(state.items, state.records, dateKey);
    var line = $('todayLine');
    if (!state.items.length) {
      line.textContent = '아직 등록한 약·영양제가 없어요';
    } else if (!ts.total) {
      line.textContent = isToday ? '오늘 예정된 복용이 없어요' : '이 날짜에는 예정된 복용이 없어요';
    } else {
      line.innerHTML = (isToday ? '오늘 ' : '이 날짜 ') + '<b>' + ts.done + ' / ' + ts.total + '</b>회 완료 · <b>'
        + PC.fmtPct(ts.rate) + '</b>' + (ts.remaining ? ' · 남은 ' + ts.remaining + '회' : ' · 모두 완료 ✓');
    }
    var pct = ts.total ? Math.round(ts.done / ts.total * 100) : 0;
    $('todayBar').style.width = pct + '%';
    $('todayBar').className = 'bar-fill' + (ts.allDone ? ' is-full' : '');
  }

  function toggleDoseAt(id, slot, dateKey) {
    var res = PC.toggleDose(state.records, dateKey, id, slot);
    state.records = res.records;
    saveState();
    renderAll();
    if (res.done && dateKey === todayKey()) {
      var ts = PC.dayStats(state.items, state.records, dateKey);
      if (ts.allDone && ts.total > 1) toast('오늘 복용 모두 완료했어요 🎉');
    }
  }

  /* ══════════════════════════════════════════════════════════
     자주 먹는 약·영양제 프리셋
     ══════════════════════════════════════════════════════════ */
  function renderPresets() {
    var added = {};
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].presetId) added[state.items[i].presetId] = true;
    }
    var list = CFG.presets || [];
    var html = '';
    for (var j = 0; j < list.length; j++) {
      var p = list[j];
      var on = !!added[p.id];
      html += '<button type="button" class="preset-chip' + (on ? ' is-added' : '') + '" data-preset="' + esc(p.id) + '"' +
        (on ? ' disabled' : '') + ' aria-label="' + esc(p.name + (on ? ' 추가됨' : ' 추가')) + '">' +
        '<span class="preset-emoji" aria-hidden="true">' + esc(p.emoji) + '</span>' +
        '<span class="preset-name">' + esc(p.name) + '</span>' +
        '<span class="preset-plus" aria-hidden="true">' + (on ? '✓' : '+') + '</span>' +
      '</button>';
    }
    $('presetChips').innerHTML = html;
  }

  function addPreset(presetId) {
    var list = CFG.presets || [];
    var p = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === presetId) p = list[i];
    if (!p) return;
    for (var j = 0; j < state.items.length; j++) {
      if (state.items[j].presetId === presetId) return;
    }
    if (state.items.length >= MAX_ITEMS) { toast('약·영양제는 최대 ' + MAX_ITEMS + '개까지 담을 수 있어요'); return; }
    var it = PC.sanitizeItem({
      id: newId(), name: p.name, emoji: p.emoji, color: p.color, times: p.times,
      dose: p.dose, unit: p.unit, stock: p.stock, purchaseDate: null, expiryDate: null,
      memo: p.memo || '', createdAt: todayKey(), presetId: p.id
    });
    if (!it) return;
    state.items.push(it);
    saveState();
    renderAll();
    toast('“' + p.name + '” 추가 — 오늘부터 한 번씩 눌러요');
  }

  /* ══════════════════════════════════════════════════════════
     내 약·영양제 관리
     ══════════════════════════════════════════════════════════ */
  function renderManage() {
    var tk = todayKey();
    var list = state.items;
    $('manageEmpty').hidden = list.length > 0;
    if (!list.length) { $('manageList').innerHTML = ''; return; }

    var html = '';
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var sc = PC.stockCalc(it, tk);
      var ex = PC.expiryCalc(it, tk);
      var meta = esc(PC.timesLabel(it.times)) + ' · 1회 ' + PC.fmtQty(sc.dose) + esc(it.unit) + ' · 1일 ' + PC.fmtQty(sc.dailyDose) + esc(it.unit);
      var line2 = '<span class="mg-dbadge is-' + sc.level + '">' + esc(sc.badge) + '</span> 남은 ' + PC.fmtNum(sc.stock) + esc(it.unit)
        + (it.purchaseDate ? ' · 구매 ' + esc(it.purchaseDate) : '')
        + (it.expiryDate ? ' · 유통기한 ' + esc(it.expiryDate) + (ex && ex.status === 'expired' ? ' (지남)' : '') : '');
      html += '<li class="mg-item" data-id="' + esc(it.id) + '" style="--hc:' + esc(it.color) + '">' +
        '<div class="mg-top">' +
          '<span class="mg-badge" aria-hidden="true">' + esc(it.emoji) + '</span>' +
          '<div class="mg-main">' +
            '<p class="mg-name">' + esc(it.name) + '</p>' +
            '<p class="mg-sub">' + meta + '</p>' +
            '<p class="mg-sub">' + line2 + '</p>' +
            (it.memo ? '<p class="mg-memo">' + esc(it.memo) + '</p>' : '') +
          '</div>' +
        '</div>' +
        '<div class="mg-actions">' +
          '<button type="button" class="icon-btn" data-act="up" aria-label="' + esc(it.name) + ' 위로 이동"' + (i === 0 ? ' disabled' : '') + '>↑ 위로</button>' +
          '<button type="button" class="icon-btn" data-act="down" aria-label="' + esc(it.name) + ' 아래로 이동"' + (i === list.length - 1 ? ' disabled' : '') + '>↓ 아래로</button>' +
          '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(it.name) + ' 수정">✎ 수정</button>' +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(it.name) + ' 삭제">✕ 삭제</button>' +
        '</div>' +
      '</li>';
    }
    $('manageList').innerHTML = html;
  }

  function moveItem(id, dir) {
    var idx = -1;
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) idx = i;
    if (idx < 0) return;
    var to = idx + dir;
    if (to < 0 || to >= state.items.length) return;
    var tmp = state.items[idx];
    state.items[idx] = state.items[to];
    state.items[to] = tmp;
    saveState();
    renderAll();
  }

  function deleteItem(id) {
    var it = itemById(id);
    if (!it) return;
    askConfirm('약·영양제 삭제', '“' + it.name + '”과 이 항목의 복용 기록을 모두 지웁니다. 되돌릴 수 없어요.', '삭제').then(function (ok) {
      if (!ok) return;
      state.items = state.items.filter(function (x) { return x.id !== id; });
      state.records = PC.removeItemFromRecords(state.records, id);
      saveState();
      renderAll();
      toast('약·영양제를 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     약·영양제 추가·수정 대화상자
     ══════════════════════════════════════════════════════════ */
  var itemDialog = null;

  function emojiOptions() {
    var arr = (CFG.emojis || ['💊']).slice();
    if (ui.editEmoji && arr.indexOf(ui.editEmoji) < 0) arr.unshift(ui.editEmoji);
    return arr;
  }
  function colorOptions() {
    var arr = (CFG.colors || PC.COLORS || ['#F0A63B']).slice();
    if (ui.editColor && arr.indexOf(ui.editColor) < 0) arr.unshift(ui.editColor);
    return arr;
  }

  function paintEmojiGrid() {
    var opts = emojiOptions();
    var html = '';
    for (var i = 0; i < opts.length; i++) {
      var e = opts[i];
      html += '<button type="button" class="emoji-btn" data-emoji="' + esc(e) + '" aria-pressed="' + (e === ui.editEmoji ? 'true' : 'false') + '" aria-label="이모지 ' + esc(e) + '">' + esc(e) + '</button>';
    }
    $('emojiGrid').innerHTML = html;
  }
  function paintColorGrid() {
    var opts = colorOptions();
    var html = '';
    for (var i = 0; i < opts.length; i++) {
      var c = opts[i];
      html += '<button type="button" class="color-btn" data-color="' + esc(c) + '" style="background:' + esc(c) + '" aria-pressed="' + (c === ui.editColor ? 'true' : 'false') + '" aria-label="색상 ' + esc(c) + '"></button>';
    }
    $('colorGrid').innerHTML = html;
  }
  function paintSlotPick() {
    var btns = $('slotPick').querySelectorAll('button[data-slot]');
    for (var i = 0; i < btns.length; i++) {
      var n = Number(btns[i].getAttribute('data-slot'));
      btns[i].setAttribute('aria-pressed', ui.editSlots.indexOf(n) >= 0 ? 'true' : 'false');
    }
  }

  function updateDialogPreview() {
    var unit = $('itemUnit').value || '정';
    if ($('itemDoseUnit')) $('itemDoseUnit').textContent = unit;
    if ($('itemStockUnit')) $('itemStockUnit').textContent = unit;
    var dose = PC.parseQty($('itemDose').value);
    var stockRaw = String($('itemStock').value).trim();
    var stock = stockRaw === '' ? 0 : PC.parseQty(stockRaw);
    var live = {
      times: ui.editSlots.length ? ui.editSlots : [0],
      dose: (isFinite(dose) && dose > 0) ? dose : 1,
      stock: (isFinite(stock) && stock >= 0) ? stock : 0
    };
    var sc = PC.stockCalc(live, todayKey());
    var txt = '1일 ' + PC.fmtQty(sc.dailyDose) + unit + ' 기준 · ';
    if (sc.daysLeft > 0) {
      txt += 'D-' + sc.daysLeft + (sc.level === 'soon' ? ' (재구매 임박)' : '')
        + ' · 소진 ' + sc.runOutDate
        + (sc.remainderUnits > 0 ? ' · 꽉 찬 ' + sc.fullDays + '일 + ' + PC.fmtQty(sc.remainder) + unit : '');
    } else {
      txt += '남은 수량 없음 (재고 없음)';
    }
    $('stockPreview').textContent = txt;
  }

  function openItemDialog(item) {
    itemDialog = itemDialog || $('itemDialog');
    ui.editingId = item ? item.id : null;
    $('itemDialogTitle').textContent = item ? '약·영양제 수정' : '약·영양제 추가';
    $('itemName').value = item ? item.name : '';
    $('itemMemo').value = item ? (item.memo || '') : '';
    ui.editEmoji = item ? item.emoji : ((CFG.emojis && CFG.emojis[0]) || '💊');
    ui.editColor = item ? item.color : ((CFG.colors && CFG.colors[0]) || '#F0A63B');
    ui.editSlots = item ? item.times.slice() : [0];
    $('itemDose').value = item ? PC.fmtQty(item.dose) : '1';
    $('itemUnit').value = item ? item.unit : '정';
    $('itemStock').value = item ? PC.fmtQty(item.stock) : '30';
    $('itemPurchase').value = item && item.purchaseDate ? item.purchaseDate : '';
    $('itemExpiry').value = item && item.expiryDate ? item.expiryDate : '';
    $('itemNameErr').hidden = true;
    $('itemSlotsErr').hidden = true;
    $('itemDoseErr').hidden = true;
    $('itemStockErr').hidden = true;
    paintEmojiGrid(); paintColorGrid(); paintSlotPick(); updateDialogPreview();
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
    var name = $('itemName').value.replace(/\s+/g, ' ').trim();
    var slots = ui.editSlots.slice().sort(function (a, b) { return a - b; });
    var bad = false;
    if (!name || name.length > PC.NAME_MAX) {
      $('itemNameErr').hidden = false;
      bad = true;
      if (!name) { try { $('itemName').focus(); } catch (err) { /* ignore */ } }
    } else {
      $('itemNameErr').hidden = true;
    }
    if (!slots.length) {
      $('itemSlotsErr').hidden = false;
      bad = true;
    } else {
      $('itemSlotsErr').hidden = true;
    }
    var doseRaw = String($('itemDose').value).trim();
    var dose = doseRaw === '' ? NaN : PC.parseQty(doseRaw);
    if (!isFinite(dose) || dose < PC.DOSE_MIN || dose > PC.DOSE_MAX) {
      $('itemDoseErr').hidden = false;
      bad = true;
    } else {
      $('itemDoseErr').hidden = true;
    }
    var stockRaw = String($('itemStock').value).trim();
    var stock = stockRaw === '' ? 0 : PC.parseQty(stockRaw);
    if (!isFinite(stock) || stock < 0 || stock > PC.STOCK_MAX) {
      $('itemStockErr').hidden = false;
      bad = true;
    } else {
      $('itemStockErr').hidden = true;
    }
    if (bad) return;

    var purchase = PC.isValidKey($('itemPurchase').value) ? $('itemPurchase').value : null;
    var expiry = PC.isValidKey($('itemExpiry').value) ? $('itemExpiry').value : null;
    var memo = $('itemMemo').value.replace(/\s+/g, ' ').trim().slice(0, PC.MEMO_MAX);
    var unit = $('itemUnit').value;

    if (ui.editingId) {
      var it = itemById(ui.editingId);
      if (it) {
        it.name = name;
        it.emoji = ui.editEmoji;
        it.color = ui.editColor;
        it.times = slots;
        it.dose = Math.round(dose * 100) / 100;
        it.unit = unit;
        it.stock = Math.round(stock * 100) / 100;
        it.purchaseDate = purchase;
        it.expiryDate = expiry;
        it.memo = memo;
      }
      toast('약·영양제를 수정했어요');
    } else {
      if (state.items.length >= MAX_ITEMS) { toast('약·영양제는 최대 ' + MAX_ITEMS + '개까지 담을 수 있어요'); return; }
      var ni = PC.sanitizeItem({
        id: newId(), name: name, emoji: ui.editEmoji, color: ui.editColor, times: slots,
        dose: dose, unit: unit, stock: stock, purchaseDate: purchase, expiryDate: expiry,
        memo: memo, createdAt: todayKey(), presetId: null
      });
      if (!ni) { $('itemNameErr').hidden = false; return; }
      state.items.push(ni);
      toast('약·영양제를 추가했어요');
    }
    closeItemDialog();
    saveState();
    renderAll();
  }

  function bindItemDialog() {
    itemDialog = $('itemDialog');
    if (!itemDialog) return;
    $('itemForm').addEventListener('submit', saveItemForm);
    $('itemCancel').addEventListener('click', closeItemDialog);
    $('itemName').addEventListener('input', function () { $('itemNameErr').hidden = true; });
    $('itemDose').addEventListener('input', function () { $('itemDoseErr').hidden = true; updateDialogPreview(); });
    $('itemStock').addEventListener('input', function () { $('itemStockErr').hidden = true; updateDialogPreview(); });
    $('itemUnit').addEventListener('change', updateDialogPreview);

    $('emojiGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-emoji]');
      if (!b) return;
      ui.editEmoji = b.getAttribute('data-emoji');
      paintEmojiGrid();
    });
    $('colorGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-color]');
      if (!b) return;
      ui.editColor = b.getAttribute('data-color');
      paintColorGrid();
    });
    $('slotPick').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-slot]');
      if (!b) return;
      var n = Number(b.getAttribute('data-slot'));
      var idx = ui.editSlots.indexOf(n);
      if (idx >= 0) ui.editSlots.splice(idx, 1); else ui.editSlots.push(n);
      ui.editSlots.sort(function (a, c) { return a - c; });
      $('itemSlotsErr').hidden = true;
      paintSlotPick();
      updateDialogPreview();
    });
  }

  /* ══════════════════════════════════════════════════════════
     주간 · 월간 복용 달력
     ══════════════════════════════════════════════════════════ */
  function renderCalendar() {
    var tk = todayKey();
    var todayD = PC.parseKey(tk);

    $('calViewWeek').setAttribute('aria-pressed', ui.calMode === 'week' ? 'true' : 'false');
    $('calViewMonth').setAttribute('aria-pressed', ui.calMode === 'month' ? 'true' : 'false');
    $('weekBox').hidden = ui.calMode !== 'week';
    $('monthBox').hidden = ui.calMode !== 'month';

    if (ui.calMode === 'week') {
      if (ui.weekOffset > 0) ui.weekOffset = 0;
      var ws = PC.weekStats(state.items, state.records, tk, ui.weekOffset);
      var sD = PC.parseKey(ws.startKey), eD = PC.parseKey(ws.endKey);
      var lbl;
      if (sD.getFullYear() !== eD.getFullYear()) {
        lbl = sD.getFullYear() + '년 ' + (sD.getMonth() + 1) + '월 ' + sD.getDate() + '일 ~ ' + eD.getFullYear() + '년 ' + (eD.getMonth() + 1) + '월 ' + eD.getDate() + '일';
      } else if (sD.getMonth() === eD.getMonth()) {
        lbl = sD.getFullYear() + '년 ' + (sD.getMonth() + 1) + '월 ' + sD.getDate() + '일 ~ ' + eD.getDate() + '일';
      } else {
        lbl = sD.getFullYear() + '년 ' + (sD.getMonth() + 1) + '월 ' + sD.getDate() + '일 ~ ' + (eD.getMonth() + 1) + '월 ' + eD.getDate() + '일';
      }
      $('weekLabel').textContent = lbl;
      $('weekNext').disabled = ui.weekOffset >= 0;
      $('weekThis').hidden = ui.weekOffset === 0;

      var wHtml = '';
      for (var i = 0; i < ws.days.length; i++) {
        var cd = ws.days[i];
        var dateTxt = cd.month + '월 ' + cd.day + '일 (' + WD[cd.weekday] + ')';
        if (cd.future) {
          var fa = dateTxt + ' · 아직 오지 않은 날';
          wHtml += '<span class="wk-cell is-future" aria-label="' + esc(fa) + '">' +
            '<span class="wk-wd">' + WD[cd.weekday] + '</span><span class="wk-day">' + cd.day + '</span><span class="wk-frac">·</span></span>';
          continue;
        }
        var cls = 'wk-cell';
        if (cd.total > 0) cls += (cd.level ? ' is-l' + cd.level : ' is-miss'); else cls += ' is-off';
        if (cd.today) cls += ' is-today';
        if (cd.key === ui.viewDate) cls += ' is-selected';
        var aria = dateTxt + ' · ' + (cd.total ? (cd.done + '/' + cd.total + '회 완료 · ' + PC.fmtPct(cd.rate)) : '예정된 복용 없음')
          + ' · 누르면 이 날 복용을 ‘오늘의 복용’에서 표시';
        wHtml += '<button type="button" class="' + cls + '" data-key="' + cd.key + '" aria-label="' + esc(aria) + '" aria-pressed="' + (cd.key === ui.viewDate ? 'true' : 'false') + '" title="' + esc(aria) + '">' +
          '<span class="wk-wd">' + WD[cd.weekday] + '</span><span class="wk-day">' + cd.day + '</span>' +
          '<span class="wk-frac">' + (cd.total ? (cd.done + '/' + cd.total) : '–') + '</span></button>';
      }
      $('weekGrid').innerHTML = wHtml;

      var wtag = ui.weekOffset === 0 ? '이번 주' : (-ui.weekOffset) + '주 전';
      $('calSummary').innerHTML = ws.doseTotal
        ? esc(wtag) + ' · 복용 <b>' + ws.doseDone + '/' + ws.doseTotal + '회</b> · <b>' + PC.fmtPct(ws.rate) + '</b> · 모두 챙긴 날 <b>' + ws.perfectDays + '/' + ws.daysCounted + '일</b>'
        : esc(wtag) + ' · 이 주에는 복용 기록이 없어요';
    } else {
      var curY = todayD.getFullYear(), curM = todayD.getMonth();
      if (ui.calYear > curY || (ui.calYear === curY && ui.calMonth > curM)) {
        ui.calYear = curY; ui.calMonth = curM;
      }
      $('monthLabel').textContent = ui.calYear + '년 ' + (ui.calMonth + 1) + '월';
      var isCurMonth = ui.calYear === curY && ui.calMonth === curM;
      $('monthNext').disabled = isCurMonth;
      $('monthThis').hidden = isCurMonth;

      var mm = PC.monthMatrix(ui.calYear, ui.calMonth);
      var mHtml = '';
      for (var k = 0; k < mm.cells.length; k++) {
        var cc = mm.cells[k];
        if (!cc) { mHtml += '<span class="cal-cell is-blank" aria-hidden="true"></span>'; continue; }
        var future = cc.key > tk;
        var wdName = WD[cc.weekday];
        var dateTxt2 = (ui.calMonth + 1) + '월 ' + cc.day + '일 (' + wdName + ')';
        var st = future ? null : PC.dayStats(state.items, state.records, cc.key);
        var c2 = 'cal-cell';
        if (future) c2 += ' is-future';
        else if (st.total > 0) c2 += (st.level ? ' is-l' + st.level : ' is-miss');
        else c2 += ' is-off';
        if (cc.key === tk) c2 += ' is-today';
        if (cc.key === ui.viewDate) c2 += ' is-selected';
        var lab2 = dateTxt2 + ' · ' + (future ? '오늘 이후' : (st.total ? (st.done + '/' + st.total + '회 완료 · ' + PC.fmtPct(st.rate)) : '예정된 복용 없음'))
          + (future ? '' : ' · 누르면 이 날 복용을 ‘오늘의 복용’에서 표시');
        var frac = (st && st.total) ? '<span class="cal-frac">' + st.done + '/' + st.total + '</span>' : '';
        if (future) {
          mHtml += '<span class="' + c2 + '" aria-label="' + esc(lab2) + '"><span class="cal-num">' + cc.day + '</span>' + frac + '</span>';
        } else {
          mHtml += '<button type="button" class="' + c2 + '" data-key="' + cc.key + '" aria-label="' + esc(lab2) + '" aria-pressed="' + (cc.key === ui.viewDate ? 'true' : 'false') + '" title="' + esc(lab2) + '"><span class="cal-num">' + cc.day + '</span>' + frac + '</button>';
        }
      }
      $('monthGrid').innerHTML = mHtml;

      var ms = PC.monthStats(state.items, state.records, ui.calYear, ui.calMonth, tk);
      var suffix = ms.partial ? ' (오늘까지)' : '';
      $('calSummary').innerHTML = ms.doseTotal
        ? esc((ui.calMonth + 1) + '월') + ' · 복용 <b>' + ms.doseDone + '/' + ms.doseTotal + '회</b> · <b>' + PC.fmtPct(ms.rate) + '</b> · 모두 챙긴 날 <b>' + ms.perfectDays + '/' + ms.daysCounted + '일</b>' + esc(suffix)
        : esc((ui.calMonth + 1) + '월') + ' · 복용 기록이 없어요' + esc(suffix);
    }

    $('calLegend').innerHTML = '<span class="lg">적음</span>' +
      '<span class="lg"><i class="lg-swatch is-miss"></i><i class="lg-swatch is-l1"></i><i class="lg-swatch is-l2"></i><i class="lg-swatch is-l3"></i><i class="lg-swatch is-l4"></i></span>' +
      '<span class="lg">많음 (모두 완료)</span>' +
      '<span class="lg"><i class="lg-swatch is-off"></i>예정 없음</span>';
  }

  function selectDay(key) {
    var tk = todayKey();
    if (!PC.isValidKey(key) || key > tk) return;
    ui.viewDate = key;
    renderToday();
    renderCalendar();
    try { $('todayCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
  }

  /* ══════════════════════════════════════════════════════════
     재고 소진 예정일 · 재구매 알림
     ══════════════════════════════════════════════════════════ */
  function renderStock() {
    var tk = todayKey();
    var rl = PC.restockItems(state.items, tk);
    $('stockEmpty').hidden = state.items.length > 0;
    var alertBox = $('stockAlert');
    if (!state.items.length) {
      alertBox.innerHTML = '';
      alertBox.className = 'stock-alert';
      $('stockList').innerHTML = '';
      return;
    }
    var due = rl.filter(function (r) { return r.restock; });
    if (due.length) {
      var parts = [];
      for (var i = 0; i < due.length; i++) parts.push(esc(due[i].name) + ' <b>' + esc(due[i].badge) + '</b>');
      alertBox.innerHTML = '<span class="sa-icon" aria-hidden="true">🔔</span><span>재구매 임박 <b>' + due.length + '개</b> · ' + parts.join(' · ') + '</span>';
      alertBox.className = 'stock-alert is-due';
    } else {
      alertBox.innerHTML = '<span class="sa-icon" aria-hidden="true">✅</span><span>지금은 재구매 임박(D-7 이내)이 없어요. 가장 빠른 소진: '
        + (rl.length ? esc(rl[0].name) + ' D-' + rl[0].daysLeft + ' (' + esc(rl[0].runOutDate) + ')' : '—') + '</span>';
      alertBox.className = 'stock-alert is-ok';
    }

    var html = '';
    for (var r = 0; r < rl.length; r++) {
      var it = itemById(rl[r].id);
      if (!it) continue;
      var sc = PC.stockCalc(it, tk);
      var ex = PC.expiryCalc(it, tk);
      var cls = 'stock-item' + (sc.level === 'empty' ? ' is-empty' : (sc.level === 'soon' ? ' is-soon' : ''));
      html += '<li class="' + cls + '" data-id="' + esc(it.id) + '" style="--hc:' + esc(it.color) + '">' +
        '<div class="stock-top">' +
          '<span class="stock-emoji" aria-hidden="true">' + esc(it.emoji) + '</span>' +
          '<div class="stock-main">' +
            '<p class="stock-name">' + esc(it.name) + '</p>' +
            '<p class="stock-meta">' + esc(PC.timesLabel(it.times)) + ' · 1회 ' + PC.fmtQty(sc.dose) + esc(it.unit) + ' · 1일 ' + PC.fmtQty(sc.dailyDose) + esc(it.unit) + '</p>' +
          '</div>' +
          '<span class="dbadge is-' + sc.level + '">' + esc(sc.badge) + '</span>' +
        '</div>' +
        '<div class="stock-lines">';
      if (sc.daysLeft > 0) {
        html += '<span class="stock-line">남은 <b>' + PC.fmtNum(sc.stock) + esc(it.unit) + '</b> → <b>' + sc.daysLeft + '일분</b>'
          + (sc.remainderUnits > 0 ? ' (꽉 찬 ' + sc.fullDays + '일 + ' + PC.fmtQty(sc.remainder) + esc(it.unit) + ')' : '') + '</span>';
        html += '<span class="stock-line">소진 예정 <b>' + esc(sc.runOutDate) + ' (' + WD[sc.runOutWeekday] + ')</b></span>';
      } else {
        html += '<span class="stock-line is-warn">남은 수량이 0' + esc(it.unit) + '이에요 — 재고를 채워 주세요</span>';
      }
      if (ex) {
        if (ex.status === 'expired') {
          html += '<span class="stock-line is-warn">유통기한 ' + esc(ex.expiryDate) + ' 지남 (D+' + (-ex.daysToExpiry) + ')</span>';
        } else {
          html += '<span class="stock-line' + (ex.status === 'soon' ? ' is-warn' : '') + '">' + esc(ex.badge) + ' · ' + esc(ex.expiryDate) + '</span>';
        }
        if (ex.shortfall) {
          if (ex.status === 'expired') {
            html += '<span class="stock-line is-warn">유통기한이 지나 남은 ' + PC.fmtQty(ex.leftover) + esc(it.unit) + ' — 복용 여부는 약사·의사에게 확인하세요</span>';
          } else {
            html += '<span class="stock-line is-warn">⚠️ 유통기한까지 ' + ex.usableDays + '일 · 소비 가능 ' + PC.fmtQty(ex.capacity) + esc(it.unit)
              + ' → ' + PC.fmtQty(ex.leftover) + esc(it.unit) + ' 남음 (다 먹으려면 하루 ' + PC.fmtQty(ex.extraDaily) + esc(it.unit) + ' 더)</span>';
          }
        }
      }
      html += '</div></li>';
    }
    $('stockList').innerHTML = html;
  }

  /* ══════════════════════════════════════════════════════════
     공유 요약 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function currentSummaryText() {
    return PC.summaryText(state.items, state.records, todayKey(), CFG.siteUrl || '');
  }
  function renderSummaryPreview() {
    var pre = $('summaryPreview');
    if (pre) pre.textContent = currentSummaryText();
  }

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

  function onCopySummary() {
    var text = currentSummaryText();
    var done = function () { toast('요약 텍스트를 복사했어요 — 붙여넣기 하세요'); };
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
      a.download = 'pill-care-backup-' + todayKey() + '.json';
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
      askConfirm('가져오기', '백업 파일의 약·영양제와 복용 기록으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        ui.viewDate = todayKey();
        ui.weekOffset = 0;
        var d = new Date();
        ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth();
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '모든 약·영양제와 복용 기록을 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = PC.defaultState();
      ui.viewDate = todayKey();
      ui.weekOffset = 0;
      var d = new Date();
      ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth();
      saveState();
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 날짜 이동 */
    $('dayPrev').addEventListener('click', function () {
      ui.viewDate = PC.addDays(ui.viewDate, -1);
      renderToday();
      renderCalendar();
    });
    $('dayNext').addEventListener('click', function () {
      var tk = todayKey();
      if (ui.viewDate < tk) ui.viewDate = PC.addDays(ui.viewDate, 1);
      if (ui.viewDate > tk) ui.viewDate = tk;
      renderToday();
      renderCalendar();
    });
    $('todayBtn').addEventListener('click', function () {
      ui.viewDate = todayKey();
      renderToday();
      renderCalendar();
    });

    /* 복용 체크 */
    $('todayCard').addEventListener('click', function (e) {
      var b = closest(e.target, '.dose-toggle');
      if (!b) return;
      toggleDoseAt(b.getAttribute('data-id'), Number(b.getAttribute('data-slot')), ui.viewDate);
    });

    /* 프리셋 */
    $('presetChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.preset-chip');
      if (!b || b.disabled) return;
      addPreset(b.getAttribute('data-preset'));
    });

    /* 내 약·영양제 관리 */
    $('addItemBtn').addEventListener('click', function () { openItemDialog(null); });
    $('manageList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b || b.disabled) return;
      var li = closest(b, '.mg-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'up') moveItem(id, -1);
      else if (act === 'down') moveItem(id, 1);
      else if (act === 'edit') { var it = itemById(id); if (it) openItemDialog(it); }
      else if (act === 'del') deleteItem(id);
    });

    /* 달력 보기 전환 */
    $('calViewWeek').addEventListener('click', function () { ui.calMode = 'week'; renderCalendar(); });
    $('calViewMonth').addEventListener('click', function () { ui.calMode = 'month'; renderCalendar(); });

    /* 주간 이동 */
    $('weekPrev').addEventListener('click', function () {
      ui.weekOffset -= 1;
      renderCalendar();
    });
    $('weekNext').addEventListener('click', function () {
      if (ui.weekOffset >= 0) return;
      ui.weekOffset += 1;
      renderCalendar();
    });
    $('weekThis').addEventListener('click', function () {
      ui.weekOffset = 0;
      renderCalendar();
    });

    /* 월간 이동 */
    $('monthPrev').addEventListener('click', function () {
      ui.calMonth -= 1;
      if (ui.calMonth < 0) { ui.calMonth = 11; ui.calYear -= 1; }
      renderCalendar();
    });
    $('monthNext').addEventListener('click', function () {
      var d = new Date();
      if (ui.calYear > d.getFullYear() || (ui.calYear === d.getFullYear() && ui.calMonth > d.getMonth())) return;
      ui.calMonth += 1;
      if (ui.calMonth > 11) { ui.calMonth = 0; ui.calYear += 1; }
      renderCalendar();
    });
    $('monthThis').addEventListener('click', function () {
      var d = new Date();
      ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth();
      renderCalendar();
    });

    /* 날짜 누르면 그 날 복용 표시 */
    $('weekGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-key]');
      if (!b) return;
      selectDay(b.getAttribute('data-key'));
    });
    $('monthGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-key]');
      if (!b) return;
      selectDay(b.getAttribute('data-key'));
    });

    /* 데이터 관리 */
    $('copySummaryBtn').addEventListener('click', onCopySummary);
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('resetBtn').addEventListener('click', onReset);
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
    renderToday();
    renderPresets();
    renderCalendar();
    renderStock();
    renderManage();
    renderSummaryPreview();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    bindConfirm();
    bindItemDialog();
    bindEvents();
    initTheme();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
