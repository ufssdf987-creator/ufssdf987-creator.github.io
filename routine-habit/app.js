/*!
 * app.js — 습관·루틴 체크 캘린더 화면 (93호 /routine-habit/)
 * 계산은 calc.js(RoutineCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.ROUTINE_HABIT_CONFIG || {};
  var RC = window.RoutineCalc;
  if (!RC) return;

  var KEY = CFG.storageKey || 'routineHabit.v1';
  var MAX_HABITS = RC.MAX_HABITS || 30;
  var $ = function (id) { return document.getElementById(id); };

  function closest(el, sel) {
    while (el && el !== document) {
      if (el.matches && el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  }

  /* ── 날짜 도우미 ─────────────────────────────────────────── */
  function todayKey() { return RC.toKey(new Date()); }
  var WD = RC.WEEKDAYS;
  function longDate(key) {
    var d = RC.parseKey(key);
    if (!d) return key || '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WD[d.getDay()] + ')';
  }
  function ymdLong(key) {
    var d = RC.parseKey(key);
    if (!d) return key || '';
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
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
      if (raw) return RC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return RC.defaultState();
  }

  var state = loadState();
  var now0 = new Date();
  var ui = {
    viewDate: todayKey(),
    heatHabitId: null,          /* null = 전체 */
    calYear: now0.getFullYear(),
    calMonth: now0.getMonth(),
    editingId: null,
    editEmoji: (CFG.emojis && CFG.emojis[0]) || '✅',
    editColor: (CFG.colors && CFG.colors[0]) || '#3BA7F0',
    editDays: [0, 1, 2, 3, 4, 5, 6]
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
    return 'h' + Date.now().toString(36) + r;
  }
  function habitById(id) { return RC.findHabit(state.habits, id); }
  function habitName(id) { var h = habitById(id); return h ? h.name : ''; }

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
    var d = RC.parseKey(tk);
    var ts = RC.todayStats(state.habits, state.records, tk);
    var hl = RC.highlights(state.habits, state.records, tk);
    var ms = RC.monthStatsAll(state.habits, state.records, d.getFullYear(), d.getMonth(), tk);

    $('sumToday').textContent = ts.done + ' / ' + ts.total;
    if (!state.habits.length) {
      $('sumTodaySub').textContent = '습관을 먼저 추가하세요';
    } else if (!ts.total) {
      $('sumTodaySub').textContent = '오늘은 목표 습관이 없는 날';
    } else {
      $('sumTodaySub').textContent = '오늘 목표 ' + ts.total + '개 · ' + RC.fmtPct(ts.rate)
        + (ts.extra ? ' · 보너스 ' + ts.extra : '');
    }

    $('sumBest').textContent = String(hl.best.days);
    if (!state.habits.length) {
      $('sumBestSub').textContent = '습관을 추가하면 쌓여요';
    } else if (!hl.best.days) {
      $('sumBestSub').textContent = '아직 기록 없음';
    } else {
      $('sumBestSub').textContent = habitName(hl.best.habitId) + ' · 현재 최장 ' + hl.current.days + '일';
    }

    $('sumMonth').textContent = RC.fmtPct(ms.rate);
    if (!ms.scheduled) {
      $('sumMonthSub').textContent = (d.getMonth() + 1) + '월 목표일 없음';
    } else {
      $('sumMonthSub').textContent = (d.getMonth() + 1) + '월 목표 ' + ms.scheduled + '일 · 완료 ' + ms.completed + '일';
    }
  }

  /* ══════════════════════════════════════════════════════════
     오늘 체크 리스트
     ══════════════════════════════════════════════════════════ */
  function habitToggleHtml(h, dateKey, isOff) {
    var done = RC.isDone(state.records, dateKey, h.id);
    var st = RC.streakOf(h, state.records, todayKey());
    var label = h.name + (done ? ' 체크됨, 누르면 해제' : ' 체크하기');
    var sub = '<span>' + esc(RC.daysLabel(h.days)) + '</span>';
    if (h.memo) sub += '<span>· ' + esc(h.memo) + '</span>';
    var flag = '';
    if (st.current > 0) flag = '<span class="habit-flag">🔥 ' + st.current + '일</span>';
    return '<li class="habit-item">' +
      '<button type="button" class="habit-toggle' + (done ? ' is-done' : '') + '" data-id="' + esc(h.id) + '"' +
      ' role="checkbox" aria-checked="' + (done ? 'true' : 'false') + '" aria-label="' + esc(label) + '"' +
      ' style="--hc:' + esc(h.color) + '">' +
        '<span class="hcheck" aria-hidden="true">✓</span>' +
        '<span class="habit-emoji" aria-hidden="true">' + esc(h.emoji) + '</span>' +
        '<span class="habit-main">' +
          '<span class="habit-name" style="display:block">' + esc(h.name) + '</span>' +
          '<span class="habit-sub">' + sub + '</span>' +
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

    $('dayLabel').textContent = isToday ? ('오늘 · ' + longDate(dateKey)) : longDate(dateKey);
    $('todayBtn').hidden = isToday;
    $('dayNext').disabled = isToday;

    var sched = [], off = [];
    for (var i = 0; i < state.habits.length; i++) {
      var h = state.habits[i];
      if (RC.isScheduled(h, dateKey)) sched.push(h);
      else off.push(h);
    }

    var html = '';
    for (var a = 0; a < sched.length; a++) html += habitToggleHtml(sched[a], dateKey, false);
    $('todayList').innerHTML = html;

    var offHtml = '';
    for (var b = 0; b < off.length; b++) offHtml += habitToggleHtml(off[b], dateKey, true);
    $('offList').innerHTML = offHtml;
    $('offWrap').hidden = off.length === 0;
    $('offCount').textContent = '· ' + off.length + '개 (목표 요일 아님 — 체크해도 연속 스트릭에는 안 들어가요)';

    $('todayEmpty').hidden = state.habits.length > 0;

    var ts = RC.todayStats(state.habits, state.records, dateKey);
    var line = $('todayLine');
    if (!state.habits.length) {
      line.innerHTML = '아직 등록한 습관이 없어요';
    } else if (!ts.total) {
      line.innerHTML = isToday ? '오늘은 목표 요일인 습관이 없어요' : '이 날짜는 목표 요일인 습관이 없어요';
    } else {
      line.innerHTML = (isToday ? '' : '이 날짜 ') + '<b>' + ts.done + ' / ' + ts.total + '</b> 완료 · <b>' + RC.fmtPct(ts.rate) + '</b>'
        + (ts.extra ? ' · 보너스 ' + ts.extra + '개' : '');
    }
    var pct = ts.total ? Math.round(ts.done / ts.total * 100) : 0;
    $('todayBar').style.width = pct + '%';
  }

  function toggleHabitAt(id, dateKey) {
    var res = RC.toggleDone(state.records, dateKey, id);
    state.records = res.records;
    saveState();
    renderSummary(); renderToday(); renderManage(); renderHeat(); renderSummaryPreview();
  }

  /* ══════════════════════════════════════════════════════════
     새해 루틴 프리셋
     ══════════════════════════════════════════════════════════ */
  function renderPresets() {
    var added = {};
    for (var i = 0; i < state.habits.length; i++) {
      if (state.habits[i].presetId) added[state.habits[i].presetId] = true;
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
    for (var j = 0; j < state.habits.length; j++) {
      if (state.habits[j].presetId === presetId) return;
    }
    if (state.habits.length >= MAX_HABITS) { toast('습관은 최대 ' + MAX_HABITS + '개까지 담을 수 있어요'); return; }
    var h = RC.sanitizeHabit({
      id: newId(), name: p.name, emoji: p.emoji, color: p.color,
      days: p.days, memo: p.memo || '', createdAt: todayKey(), presetId: p.id
    });
    if (!h) return;
    state.habits.push(h);
    saveState();
    renderAll();
    toast('“' + p.name + '” 추가 — 오늘부터 한 번씩 눌러요');
  }

  /* ══════════════════════════════════════════════════════════
     내 습관 관리
     ══════════════════════════════════════════════════════════ */
  function renderManage() {
    var tk = todayKey();
    var list = state.habits;
    $('manageEmpty').hidden = list.length > 0;
    if (!list.length) { $('manageList').innerHTML = ''; return; }

    var html = '';
    for (var i = 0; i < list.length; i++) {
      var h = list[i];
      var st = RC.streakOf(h, state.records, tk);
      html += '<li class="mg-item" data-id="' + esc(h.id) + '" style="--hc:' + esc(h.color) + '">' +
        '<div class="mg-top">' +
          '<span class="mg-badge" aria-hidden="true">' + esc(h.emoji) + '</span>' +
          '<div class="mg-main">' +
            '<p class="mg-name">' + esc(h.name) + '</p>' +
            '<p class="mg-sub">' + esc(RC.daysLabel(h.days)) + ' · 🔥 연속 ' + st.current + '일 · 최고 ' + st.best + '일 · 누적 ' + st.total + '일</p>' +
            (h.memo ? '<p class="mg-memo">' + esc(h.memo) + '</p>' : '') +
          '</div>' +
        '</div>' +
        '<div class="mg-actions">' +
          '<button type="button" class="icon-btn" data-act="up" aria-label="' + esc(h.name) + ' 위로 이동"' + (i === 0 ? ' disabled' : '') + '>↑ 위로</button>' +
          '<button type="button" class="icon-btn" data-act="down" aria-label="' + esc(h.name) + ' 아래로 이동"' + (i === list.length - 1 ? ' disabled' : '') + '>↓ 아래로</button>' +
          '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(h.name) + ' 수정">✎ 수정</button>' +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(h.name) + ' 삭제">✕ 삭제</button>' +
        '</div>' +
      '</li>';
    }
    $('manageList').innerHTML = html;
  }

  function moveHabit(id, dir) {
    var idx = -1;
    for (var i = 0; i < state.habits.length; i++) if (state.habits[i].id === id) idx = i;
    if (idx < 0) return;
    var to = idx + dir;
    if (to < 0 || to >= state.habits.length) return;
    var tmp = state.habits[idx];
    state.habits[idx] = state.habits[to];
    state.habits[to] = tmp;
    saveState();
    renderAll();
  }

  function deleteHabit(id) {
    var h = habitById(id);
    if (!h) return;
    askConfirm('습관 삭제', '“' + h.name + '” 습관과 이 습관의 체크 기록을 모두 지웁니다. 되돌릴 수 없어요.', '삭제').then(function (ok) {
      if (!ok) return;
      state.habits = state.habits.filter(function (x) { return x.id !== id; });
      state.records = RC.removeHabitFromRecords(state.records, id);
      if (ui.heatHabitId === id) ui.heatHabitId = null;
      saveState();
      renderAll();
      toast('습관을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     습관 추가·수정 대화상자
     ══════════════════════════════════════════════════════════ */
  var habitDialog = null;

  function emojiOptions() {
    var arr = (CFG.emojis || ['✅']).slice();
    if (ui.editEmoji && arr.indexOf(ui.editEmoji) < 0) arr.unshift(ui.editEmoji);
    return arr;
  }
  function colorOptions() {
    var arr = (CFG.colors || RC.COLORS || ['#3BA7F0']).slice();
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
  function paintDays() {
    var btns = $('daysGrid').querySelectorAll('button[data-wd]');
    for (var i = 0; i < btns.length; i++) {
      var n = Number(btns[i].getAttribute('data-wd'));
      btns[i].setAttribute('aria-pressed', ui.editDays.indexOf(n) >= 0 ? 'true' : 'false');
    }
    var type = RC.daysTypeOf(ui.editDays);
    var qs = $('daysQuick').querySelectorAll('button[data-quick]');
    for (var j = 0; j < qs.length; j++) {
      qs[j].setAttribute('aria-pressed', qs[j].getAttribute('data-quick') === type ? 'true' : 'false');
    }
  }

  function openHabitDialog(habit) {
    habitDialog = habitDialog || $('habitDialog');
    ui.editingId = habit ? habit.id : null;
    $('habitDialogTitle').textContent = habit ? '습관 수정' : '새 습관 추가';
    $('habitName').value = habit ? habit.name : '';
    $('habitMemo').value = habit ? (habit.memo || '') : '';
    ui.editEmoji = habit ? habit.emoji : ((CFG.emojis && CFG.emojis[0]) || '✅');
    ui.editColor = habit ? habit.color : ((CFG.colors && CFG.colors[0]) || '#3BA7F0');
    ui.editDays = habit ? habit.days.slice() : [0, 1, 2, 3, 4, 5, 6];
    $('habitNameErr').hidden = true;
    $('habitDaysErr').hidden = true;
    paintEmojiGrid(); paintColorGrid(); paintDays();
    if (habitDialog && typeof habitDialog.showModal === 'function') {
      try { habitDialog.showModal(); } catch (e) { habitDialog.setAttribute('open', ''); }
    } else if (habitDialog) {
      habitDialog.setAttribute('open', '');
    }
    setTimeout(function () { try { $('habitName').focus(); } catch (e) { /* ignore */ } }, 40);
  }

  function closeHabitDialog() {
    habitDialog = habitDialog || $('habitDialog');
    if (!habitDialog) return;
    if (typeof habitDialog.close === 'function' && habitDialog.open) habitDialog.close('cancel');
    else habitDialog.removeAttribute('open');
  }

  function saveHabitForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    var name = $('habitName').value.replace(/\s+/g, ' ').trim();
    var days = ui.editDays.slice().sort(function (a, b) { return a - b; });
    var bad = false;
    if (!name || name.length > RC.NAME_MAX) {
      $('habitNameErr').hidden = false;
      bad = true;
      if (!name) { try { $('habitName').focus(); } catch (err) { /* ignore */ } }
    } else {
      $('habitNameErr').hidden = true;
    }
    if (!days.length) {
      $('habitDaysErr').hidden = false; bad = true;
    } else {
      $('habitDaysErr').hidden = true;
    }
    if (bad) return;

    var memo = $('habitMemo').value.replace(/\s+/g, ' ').trim().slice(0, RC.MEMO_MAX);
    if (ui.editingId) {
      var h = habitById(ui.editingId);
      if (h) {
        h.name = name;
        h.emoji = ui.editEmoji;
        h.color = ui.editColor;
        h.days = days;
        h.memo = memo;
      }
      toast('습관을 수정했어요');
    } else {
      if (state.habits.length >= MAX_HABITS) { toast('습관은 최대 ' + MAX_HABITS + '개까지 담을 수 있어요'); return; }
      var nh = RC.sanitizeHabit({
        id: newId(), name: name, emoji: ui.editEmoji, color: ui.editColor,
        days: days, memo: memo, createdAt: todayKey(), presetId: null
      });
      if (!nh) { $('habitNameErr').hidden = false; return; }
      state.habits.push(nh);
      toast('새 습관을 추가했어요');
    }
    closeHabitDialog();
    saveState();
    renderAll();
  }

  function bindHabitDialog() {
    habitDialog = $('habitDialog');
    if (!habitDialog) return;
    $('habitForm').addEventListener('submit', saveHabitForm);
    $('habitCancel').addEventListener('click', closeHabitDialog);
    $('habitName').addEventListener('input', function () { $('habitNameErr').hidden = true; });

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
    $('daysQuick').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-quick]');
      if (!b) return;
      var q = b.getAttribute('data-quick');
      if (q === 'daily') ui.editDays = [0, 1, 2, 3, 4, 5, 6];
      else if (q === 'weekday') ui.editDays = [1, 2, 3, 4, 5];
      else if (q === 'weekend') ui.editDays = [0, 6];
      else if (q === 'custom') { if (RC.daysTypeOf(ui.editDays) !== 'custom') ui.editDays = []; }
      $('habitDaysErr').hidden = true;
      paintDays();
    });
    $('daysGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-wd]');
      if (!b) return;
      var n = Number(b.getAttribute('data-wd'));
      var idx = ui.editDays.indexOf(n);
      if (idx >= 0) ui.editDays.splice(idx, 1); else ui.editDays.push(n);
      ui.editDays.sort(function (a, c) { return a - c; });
      $('habitDaysErr').hidden = true;
      paintDays();
    });
  }

  /* ══════════════════════════════════════════════════════════
     잔디 히트맵 · 월간 달력 · 스트릭 카드
     ══════════════════════════════════════════════════════════ */
  function renderHeat() {
    var tk = todayKey();
    var todayD = RC.parseKey(tk);
    var sel = ui.heatHabitId ? habitById(ui.heatHabitId) : null;
    if (ui.heatHabitId && !sel) ui.heatHabitId = null;

    /* ── 습관 선택 칩 ── */
    var chips = '<button type="button" class="hchip" data-hid="" aria-pressed="' + (!sel ? 'true' : 'false') + '"' +
      ' style="--hc: var(--brand)"><span>📊</span>전체</button>';
    for (var i = 0; i < state.habits.length; i++) {
      var hh = state.habits[i];
      chips += '<button type="button" class="hchip" data-hid="' + esc(hh.id) + '" aria-pressed="' + (sel && sel.id === hh.id ? 'true' : 'false') + '"' +
        ' style="--hc:' + esc(hh.color) + '"><span>' + esc(hh.emoji) + '</span>' + esc(hh.name) + '</button>';
    }
    $('heatHabitChips').innerHTML = chips;

    /* ── 스트릭 통계 3개 ── */
    if (sel) {
      var st = RC.streakOf(sel, state.records, tk);
      var mst = RC.habitMonthStats(sel, state.records, todayD.getFullYear(), todayD.getMonth(), tk);
      $('heatCur').textContent = String(st.current);
      $('heatCurSub').textContent = st.doneToday ? '오늘 체크 완료 ✓'
        : (st.scheduledToday ? (st.current > 0 ? '오늘 체크하면 ' + (st.current + 1) + '일' : '오늘 아직 체크 전') : '오늘은 목표 요일 아님');
      $('heatBest').textContent = String(st.best);
      $('heatBestSub').textContent = st.best ? ('이번 달 ' + RC.fmtPct(mst.rate)) : '기록 없음';
      $('heatDone').textContent = String(st.total);
      $('heatDoneSub').textContent = '누적 체크 일수';
    } else {
      var hl = RC.highlights(state.habits, state.records, tk);
      var totalAll = 0;
      for (var t = 0; t < state.habits.length; t++) totalAll += RC.streakOf(state.habits[t], state.records, tk).total;
      $('heatCur').textContent = String(hl.current.days);
      $('heatCurSub').textContent = hl.current.days ? habitName(hl.current.habitId) : '기록 없음';
      $('heatBest').textContent = String(hl.best.days);
      $('heatBestSub').textContent = hl.best.days ? habitName(hl.best.habitId) : '기록 없음';
      $('heatDone').textContent = String(totalAll);
      $('heatDoneSub').textContent = '전체 습관 누적';
    }

    /* ── 잔디 히트맵 ── */
    var data = RC.heatmapData(state.habits, state.records, tk, sel ? sel.id : null, RC.HEAT_WEEKS || 12);
    var cellsHtml = '';
    for (var c = 0; c < data.columns.length; c++) {
      var col = data.columns[c];
      for (var r = 0; r < col.length; r++) {
        var cell = col[r];
        var cls = 'heat-cell';
        var tip = '';
        if (cell.future) {
          cls += ' is-future';
          tip = (RC.parseKey(cell.key).getMonth() + 1) + '월 ' + cell.day + '일 (' + WD[cell.weekday] + ') · 아직 오지 않은 날';
        } else if (sel) {
          if (cell.done) cls += ' is-done';
          else if (cell.miss) cls += ' is-miss';
          else cls += ' is-off';
          if (cell.today) cls += ' is-today';
          tip = (RC.parseKey(cell.key).getMonth() + 1) + '월 ' + cell.day + '일 (' + WD[cell.weekday] + ') · '
            + (cell.done ? '체크함' : (cell.miss ? '목표 요일 · 체크 안 함' : '목표 요일 아님'));
        } else {
          var stt = RC.todayStats(state.habits, state.records, cell.key);
          if (cell.level) cls += ' is-l' + cell.level;
          else if (cell.miss) cls += ' is-miss';
          else cls += ' is-off';
          if (cell.today) cls += ' is-today';
          tip = (RC.parseKey(cell.key).getMonth() + 1) + '월 ' + cell.day + '일 (' + WD[cell.weekday] + ') · '
            + (stt.total ? (stt.done + '/' + stt.total + ' 완료') : '목표 습관 없음');
        }
        cellsHtml += '<span class="' + cls + '" title="' + esc(tip) + '"></span>';
      }
    }
    var grid = $('heatGrid');
    grid.style.setProperty('--hc', sel ? sel.color : 'var(--brand)');
    grid.innerHTML = cellsHtml;
    grid.setAttribute('aria-label', '최근 12주 잔디 히트맵 — ' + (sel ? sel.name : '전체 습관'));

    /* ── 범례 ── */
    if (sel) {
      $('heatLegend').innerHTML =
        '<span class="lg"><i class="lg-swatch is-done" style="background:' + esc(sel.color) + '"></i>체크</span>' +
        '<span class="lg"><i class="lg-swatch is-miss" style="box-shadow:inset 0 0 0 1px ' + esc(sel.color) + '"></i>목표 요일 · 미체크</span>' +
        '<span class="lg"><i class="lg-swatch is-off"></i>목표 요일 아님</span>' +
        '<span class="lg"><i class="lg-swatch" style="background:transparent;box-shadow:inset 0 0 0 1px var(--line-soft)"></i>오늘 이후</span>';
    } else {
      $('heatLegend').innerHTML =
        '<span class="lg">적음</span>' +
        '<span class="lg"><i class="lg-swatch is-off"></i><i class="lg-swatch is-l1"></i><i class="lg-swatch is-l2"></i><i class="lg-swatch is-l3"></i><i class="lg-swatch is-l4"></i></span>' +
        '<span class="lg">많음 (그날 목표 전부 체크)</span>';
    }
    $('heatNote').textContent = ymdLong(data.startKey) + ' ~ ' + ymdLong(tk) + ' · ' + data.weeks + '주'
      + (sel ? ' · ' + sel.name : ' · 전체 습관');

    /* ── 월간 달력 ── */
    var curY = todayD.getFullYear(), curM = todayD.getMonth();
    if (ui.calYear > curY || (ui.calYear === curY && ui.calMonth > curM)) {
      ui.calYear = curY; ui.calMonth = curM;
    }
    $('heatMonthLabel').textContent = ui.calYear + '년 ' + (ui.calMonth + 1) + '월';
    $('heatNextMonth').disabled = (ui.calYear === curY && ui.calMonth === curM);
    $('heatThisMonth').hidden = (ui.calYear === curY && ui.calMonth === curM);
    $('heatCalHint').textContent = sel ? '날짜를 누르면 그 습관의 체크를 켜고 끕니다' : '전체 보기 — 습관을 고르면 날짜를 눌러 체크를 바꿀 수 있어요';

    var mm = RC.monthMatrix(ui.calYear, ui.calMonth);
    var calHtml = '';
    for (var k = 0; k < mm.cells.length; k++) {
      var cd = mm.cells[k];
      if (!cd) { calHtml += '<span class="cal-cell is-blank" aria-hidden="true"></span>'; continue; }
      var future = cd.key > tk;
      var wdName = WD[cd.weekday];
      if (sel) {
        var sch = RC.isScheduled(sel, cd.key);
        var done = RC.isDone(state.records, cd.key, sel.id);
        var c2 = 'cal-cell';
        if (future) c2 += ' is-future';
        else if (done) c2 += ' is-done';
        else if (sch) c2 += ' is-miss';
        else c2 += ' is-off';
        if (cd.key === tk) c2 += ' is-today';
        var lab = (ui.calMonth + 1) + '월 ' + cd.day + '일 (' + wdName + ') · '
          + (future ? '오늘 이후' : (done ? '체크됨 · 누르면 해제' : '체크하기'))
          + (sch ? '' : ' · 목표 요일 아님');
        if (future) {
          calHtml += '<span class="' + c2 + '" aria-label="' + esc(lab) + '"><span class="cal-num">' + cd.day + '</span></span>';
        } else {
          calHtml += '<button type="button" class="' + c2 + '" data-key="' + cd.key + '" aria-label="' + esc(lab) + '" title="' + esc(lab) + '">' +
            '<span class="cal-num">' + cd.day + '</span></button>';
        }
      } else {
        var stt2 = RC.todayStats(state.habits, state.records, cd.key);
        var c3 = 'cal-cell';
        if (future) c3 += ' is-future';
        else if (stt2.total > 0) {
          var lv = RC.heatLevel(stt2.done / stt2.total);
          c3 += lv ? (' is-l' + lv) : ' is-miss';
        } else c3 += ' is-off';
        if (cd.key === tk) c3 += ' is-today';
        var lab2 = (ui.calMonth + 1) + '월 ' + cd.day + '일 (' + wdName + ') · '
          + (future ? '오늘 이후' : (stt2.total ? (stt2.done + '/' + stt2.total + ' 완료') : '목표 습관 없음'));
        calHtml += '<span class="' + c3 + '" title="' + esc(lab2) + '" aria-label="' + esc(lab2) + '"><span class="cal-num">' + cd.day + '</span></span>';
      }
    }
    var cal = $('heatCalGrid');
    cal.style.setProperty('--hc', sel ? sel.color : 'var(--brand)');
    cal.innerHTML = calHtml;

    var msY = ui.calYear, msM = ui.calMonth;
    var isCurMonth = (msY === curY && msM === curM);
    var suffix = isCurMonth ? ' (오늘까지)' : '';
    if (sel) {
      var s1 = RC.habitMonthStats(sel, state.records, msY, msM, tk);
      $('heatCalSummary').innerHTML = s1.scheduled
        ? esc((msM + 1) + '월') + ' · ' + esc(sel.name) + ' 목표 <b>' + s1.scheduled + '일</b> 중 <b>' + s1.completed + '일</b> 완료 · <b>' + RC.fmtPct(s1.rate) + '</b>' + esc(suffix)
        : esc((msM + 1) + '월') + ' · ' + esc(sel.name) + '은(는) 이 달에 목표 요일이 없어요';
    } else {
      var s2 = RC.monthStatsAll(state.habits, state.records, msY, msM, tk);
      $('heatCalSummary').innerHTML = s2.scheduled
        ? esc((msM + 1) + '월 전체') + ' · 목표일 <b>' + s2.scheduled + '개</b> 중 <b>' + s2.completed + '개</b> 완료 · <b>' + RC.fmtPct(s2.rate) + '</b>' + esc(suffix)
        : esc((msM + 1) + '월 전체') + ' · 목표일이 없어요';
    }

    /* ── 습관별 스트릭 카드 ── */
    if (!state.habits.length) {
      $('streakCards').innerHTML = '<p class="sc-empty">습관을 추가하면 여기에 습관별 스트릭 카드가 생겨요.</p>';
    } else {
      var sc = '';
      for (var m = 0; m < state.habits.length; m++) {
        var h2 = state.habits[m];
        var st2 = RC.streakOf(h2, state.records, tk);
        var ms2 = RC.habitMonthStats(h2, state.records, curY, curM, tk);
        var active = !!(sel && sel.id === h2.id);
        sc += '<button type="button" class="streak-card' + (active ? ' is-active' : '') + '" data-id="' + esc(h2.id) + '"' +
          ' style="--hc:' + esc(h2.color) + '" aria-pressed="' + (active ? 'true' : 'false') + '"' +
          ' aria-label="' + esc(h2.name + ' 스트릭 보기') + '">' +
          '<span class="sc-top"><span class="sc-emoji" aria-hidden="true">' + esc(h2.emoji) + '</span><span class="sc-name">' + esc(h2.name) + '</span></span>' +
          '<strong class="sc-cur">🔥 ' + st2.current + '<small>일</small></strong>' +
          '<span class="sc-sub">최고 ' + st2.best + '일 · 누적 ' + st2.total + '일</span>' +
          '<span class="sc-sub">이번 달 ' + RC.fmtPct(ms2.rate) + ' (' + ms2.completed + '/' + ms2.scheduled + ')</span>' +
        '</button>';
      }
      $('streakCards').innerHTML = sc;
    }
  }

  /* ══════════════════════════════════════════════════════════
     공유 요약 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function currentSummaryText() {
    return RC.summaryText(state.habits, state.records, todayKey(), CFG.siteUrl || '');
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
    var bk = RC.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'routine-habit-backup-' + todayKey() + '.json';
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
      var res = RC.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 습관과 기록으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        ui.heatHabitId = null;
        ui.viewDate = todayKey();
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '모든 습관과 체크 기록을 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = RC.defaultState();
      ui.viewDate = todayKey();
      ui.heatHabitId = null;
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
      ui.viewDate = RC.addDays(ui.viewDate, -1);
      renderToday();
    });
    $('dayNext').addEventListener('click', function () {
      var tk = todayKey();
      if (ui.viewDate < tk) ui.viewDate = RC.addDays(ui.viewDate, 1);
      if (ui.viewDate > tk) ui.viewDate = tk;
      renderToday();
    });
    $('todayBtn').addEventListener('click', function () {
      ui.viewDate = todayKey();
      renderToday();
    });

    /* 오늘 목록 체크 */
    $('todayCard').addEventListener('click', function (e) {
      var b = closest(e.target, '.habit-toggle');
      if (!b) return;
      toggleHabitAt(b.getAttribute('data-id'), ui.viewDate);
    });

    /* 프리셋 */
    $('presetChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.preset-chip');
      if (!b || b.disabled) return;
      addPreset(b.getAttribute('data-preset'));
    });

    /* 내 습관 관리 */
    $('addHabitBtn').addEventListener('click', function () { openHabitDialog(null); });
    $('manageList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b || b.disabled) return;
      var li = closest(b, '.mg-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'up') moveHabit(id, -1);
      else if (act === 'down') moveHabit(id, 1);
      else if (act === 'edit') { var h = habitById(id); if (h) openHabitDialog(h); }
      else if (act === 'del') deleteHabit(id);
    });

    /* 히트맵: 습관 선택 */
    $('heatHabitChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.hchip');
      if (!b) return;
      var hid = b.getAttribute('data-hid') || '';
      ui.heatHabitId = hid ? (ui.heatHabitId === hid ? null : hid) : null;
      renderHeat();
    });
    $('streakCards').addEventListener('click', function (e) {
      var b = closest(e.target, '.streak-card');
      if (!b) return;
      var id = b.getAttribute('data-id');
      ui.heatHabitId = (ui.heatHabitId === id) ? null : id;
      renderHeat();
    });

    /* 월간 달력 이동 */
    $('heatPrevMonth').addEventListener('click', function () {
      ui.calMonth -= 1;
      if (ui.calMonth < 0) { ui.calMonth = 11; ui.calYear -= 1; }
      renderHeat();
    });
    $('heatNextMonth').addEventListener('click', function () {
      var d = new Date();
      if (ui.calYear > d.getFullYear() || (ui.calYear === d.getFullYear() && ui.calMonth > d.getMonth())) return;
      ui.calMonth += 1;
      if (ui.calMonth > 11) { ui.calMonth = 0; ui.calYear += 1; }
      renderHeat();
    });
    $('heatThisMonth').addEventListener('click', function () {
      var d = new Date();
      ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth();
      renderHeat();
    });

    /* 월간 달력: 날짜 누르면 체크 토글 (선택한 습관) */
    $('heatCalGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button.cal-cell[data-key]');
      if (!b) return;
      if (!ui.heatHabitId) return;
      var key = b.getAttribute('data-key');
      if (key > todayKey()) return;
      toggleHabitAt(ui.heatHabitId, key);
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
    renderManage();
    renderHeat();
    renderSummaryPreview();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    bindConfirm();
    bindHabitDialog();
    bindEvents();
    initTheme();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
