/*!
 * app.js — 반려동물 사료 급여량·케어 D-Day 트래커 화면 (101호 /pet-care/)
 * 계산은 calc.js(PetCare)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.PET_CARE_CONFIG || {};
  var PC = window.PetCare;
  if (!PC) return;

  var KEY = CFG.storageKey || 'petCare.v1';
  var MAX_CARE = PC.MAX_CARE || 40;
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

  /* ── 날짜 도우미 ─────────────────────────────────────────── */
  function todayKey() { return PC.toKey(new Date()); }
  var WD = PC.WEEKDAYS;
  function weekdayName(key) {
    var wd = PC.weekdayOf(key);
    return wd >= 0 ? WD[wd] : '';
  }
  function trimNum(x) {
    if (!isFinite(x)) return '';
    return String(Math.round(x * 100) / 100);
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
    kcalUnit: 'kg',
    editingId: null,
    editEmoji: (CFG.emojis && CFG.emojis[0]) || '🐾',
    editColor: (CFG.colors && CFG.colors[0]) || '#F0A63B'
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
    return 'c' + Date.now().toString(36) + r;
  }
  function careById(id) { return PC.findCare(state.care, id); }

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
    var f = PC.calcFeeding(state.calc, tk);
    if (f.valid) {
      $('sumFood').textContent = PC.fmt1(f.dailyGrams) + ' g';
      $('sumFoodSub').textContent = f.meals + '회 · 1회 ' + PC.fmt1(f.perMeal) + ' g';
      $('sumKcal').textContent = PC.fmt1(f.der) + ' kcal';
      $('sumKcalSub').textContent = 'RER ' + PC.fmt1(f.rer) + ' kcal · ×' + PC.fmtFactor(f.factor);
    } else {
      $('sumFood').textContent = '—';
      $('sumFoodSub').textContent = '입력값을 확인하세요';
      $('sumKcal').textContent = '—';
      $('sumKcalSub').textContent = '입력값을 확인하세요';
    }

    var sm = PC.careSummary(state.care, tk);
    $('sumCare').textContent = String(sm.dueCount);
    var scEl = $('sumCare');
    if (scEl && scEl.classList) scEl.classList.toggle('is-due', sm.dueCount > 0);
    if (!sm.total) {
      $('sumCareSub').textContent = '케어 항목을 추가하세요';
    } else if (sm.dueCount > 0) {
      $('sumCareSub').textContent = '오늘·지난 케어 ' + sm.dueCount + '개' + (sm.next ? ' · 가장 급한 ' + sm.next.name : '');
    } else if (sm.next) {
      $('sumCareSub').textContent = '가장 급한 ' + sm.next.name + ' ' + sm.next.badge;
    } else {
      $('sumCareSub').textContent = '마지막 완료일을 입력하세요';
    }
  }

  /* ══════════════════════════════════════════════════════════
     급여량 계산기
     ══════════════════════════════════════════════════════════ */
  function kcalInputValue(kcalPerKg) {
    return ui.kcalUnit === '100g' ? trimNum(kcalPerKg / 10) : String(Math.round(kcalPerKg));
  }

  function buildFactorSelect(species, selectedKey) {
    var sel = $('factorSelect');
    var opts = PC.factorOptions(species);
    var html = '';
    for (var i = 0; i < opts.length; i++) {
      html += '<option value="' + esc(opts[i].key) + '">' + esc(opts[i].label + ' (×' + PC.fmtFactor(opts[i].factor) + ')') + '</option>';
    }
    html += '<option value="' + PC.CUSTOM_KEY + '">직접 입력 — 수의사가 정한 계수</option>';
    sel.innerHTML = html;
    sel.value = selectedKey;
    if (sel.value !== selectedKey) sel.value = opts[0].key;
  }

  function paintUnitButtons() {
    var kg = ui.kcalUnit === 'kg';
    $('unitKg').setAttribute('aria-pressed', kg ? 'true' : 'false');
    $('unit100g').setAttribute('aria-pressed', kg ? 'false' : 'true');
    $('kcalSuffix').textContent = kg ? 'kcal/kg' : 'kcal/100g';
    $('kcalInput').setAttribute('min', kg ? String(PC.KCAL_MIN) : String(PC.KCAL_MIN / 10));
    $('kcalInput').setAttribute('max', kg ? String(PC.KCAL_MAX) : String(PC.KCAL_MAX / 10));
  }

  function paintBagChips() {
    var cur = PC.parseNum($('bagInput').value);
    var btns = document.querySelectorAll('.bag-chip');
    for (var i = 0; i < btns.length; i++) {
      var v = Number(btns[i].getAttribute('data-bag'));
      btns[i].setAttribute('aria-pressed', (isFinite(cur) && Math.abs(cur - v) < 1e-9) ? 'true' : 'false');
    }
  }

  function setCalcDom(calc) {
    var c = calc || state.calc;
    var dog = c.species === 'dog';
    $('kindDog').setAttribute('aria-pressed', dog ? 'true' : 'false');
    $('kindCat').setAttribute('aria-pressed', dog ? 'false' : 'true');
    $('weightInput').value = trimNum(c.weightKg);
    buildFactorSelect(c.species, c.factorKey);
    $('factorCustomWrap').hidden = c.factorKey !== PC.CUSTOM_KEY;
    $('factorCustom').value = trimNum(c.customFactor);
    $('kcalInput').value = kcalInputValue(c.kcalPerKg);
    $('mealsSelect').value = String(c.meals);
    $('bagInput').value = trimNum(c.bagKg);
    paintUnitButtons();
    paintBagChips();
  }

  function readKcalPerKg() {
    var raw = PC.parseNum($('kcalInput').value);
    if (!isFinite(raw)) return NaN;
    return ui.kcalUnit === '100g' ? raw * 10 : raw;
  }

  function readCalcFromDom() {
    return {
      species: state.calc.species,
      weightKg: PC.parseNum($('weightInput').value),
      factorKey: $('factorSelect').value,
      customFactor: PC.parseNum($('factorCustom').value),
      kcalPerKg: readKcalPerKg(),
      meals: PC.parseNum($('mealsSelect').value),
      bagKg: PC.parseNum($('bagInput').value)
    };
  }

  function setOutputsDash() {
    var ids = ['outDaily', 'outDer', 'outMeal', 'outBagDays'];
    for (var i = 0; i < ids.length; i++) $(ids[i]).textContent = '—';
    $('outDailySub').textContent = '—';
    $('outRer').textContent = '—';
    $('outMealSub').textContent = '—';
    $('outBagDate').textContent = '—';
    $('outTip').textContent = '';
    $('outFormula').textContent = '';
  }

  function renderCalc(res) {
    var errBox = $('calcError');
    if (!res || !res.valid) {
      errBox.textContent = (res && res.errorText) ? res.errorText : '입력값을 확인해 주세요.';
      errBox.hidden = false;
      setOutputsDash();
      return;
    }
    errBox.hidden = true;
    errBox.textContent = '';
    $('outDaily').textContent = PC.fmt1(res.dailyGrams) + ' g';
    $('outDailySub').textContent = '하루 ' + res.meals + '회 · 1회 ' + PC.fmt1(res.perMeal) + ' g';
    $('outDer').textContent = PC.fmt1(res.der) + ' kcal';
    $('outRer').textContent = PC.fmt1(res.rer) + ' kcal';
    $('outMeal').textContent = PC.fmt1(res.perMeal) + ' g';
    $('outMealSub').textContent = '하루 ' + res.meals + '회 기준';
    $('outBagDays').textContent = '약 ' + PC.fmt1(res.bagDays) + '일';
    $('outBagDate').textContent = PC.fmt1(res.bagKg) + ' kg · ' + (res.bagRunOutDate ? res.bagRunOutDate + ' 소진 예정' : '—');
    $('outTip').textContent = '🍖 간식은 하루 칼로리의 10% 이내(약 ' + PC.fmtInt(res.treatsKcal) + ' kcal)로 주면 좋아요.';
    $('outFormula').textContent = 'RER 70 × ' + PC.fmt1(res.weightKg) + 'kg^0.75 = ' + PC.fmt1(res.rer)
      + ' kcal → DER ×' + PC.fmtFactor(res.factor) + ' = ' + PC.fmt1(res.der)
      + ' kcal → 사료 ' + PC.fmtInt(res.kcalPerKg) + ' kcal/kg 기준';
  }

  function onCalcInput() {
    var raw = readCalcFromDom();
    var res = PC.calcFeeding(raw, todayKey());
    if (res.valid) {
      state.calc = PC.sanitizeCalc(raw);
      saveState();
    }
    renderCalc(res);
    renderSummary();
    paintBagChips();
  }

  function switchKind(kind) {
    if (state.calc.species === kind) return;
    state.calc = PC.speciesDefaults(kind);
    saveState();
    setCalcDom(state.calc);
    onCalcInput();
  }

  function setKcalUnit(unit) {
    if (ui.kcalUnit === unit) return;
    ui.kcalUnit = unit;
    $('kcalInput').value = kcalInputValue(state.calc.kcalPerKg);
    paintUnitButtons();
    onCalcInput();
  }

  /* ══════════════════════════════════════════════════════════
     케어 D-Day 목록
     ══════════════════════════════════════════════════════════ */
  function renderCare() {
    var tk = todayKey();
    var rows = PC.careList(state.care, tk);
    var sm = PC.careSummary(state.care, tk);

    var banner = $('careBanner');
    if (!rows.length) {
      banner.hidden = true;
      banner.innerHTML = '';
      banner.className = 'care-banner';
    } else if (sm.dueCount > 0) {
      var parts = [];
      for (var b = 0; b < rows.length && parts.length < 4; b++) {
        var d0 = rows[b].due;
        if (d0.status !== 'overdue' && d0.status !== 'today') continue;
        parts.push(esc(rows[b].item.name) + ' <b>' + esc(d0.badge) + '</b>'
          + (d0.nextDate ? ' <span class="cb-date">' + esc(d0.nextDate) + '</span>' : ''));
      }
      banner.innerHTML = '<span class="cb-title">🔔 오늘 챙길 케어 ' + sm.dueCount + '개</span>'
        + '<span class="cb-list">' + parts.join(' · ') + (sm.dueCount > parts.length ? ' 외 ' + (sm.dueCount - parts.length) + '개' : '') + '</span>';
      banner.className = 'care-banner is-due';
      banner.hidden = false;
    } else if (sm.next) {
      banner.innerHTML = '<span class="cb-title">🗓️ 다음 케어</span>'
        + '<span class="cb-list">' + esc(sm.next.name) + ' <b>' + esc(sm.next.badge) + '</b> <span class="cb-date">' + esc(sm.next.nextDate) + '</span>'
        + (sm.soon > 0 ? ' · 7일 안 ' + sm.soon + '개' : '') + '</span>';
      banner.className = 'care-banner is-ok';
      banner.hidden = false;
    } else {
      banner.innerHTML = '<span class="cb-title">📝 마지막 완료일을 넣어 주세요</span>'
        + '<span class="cb-list">완료일을 넣으면 다음 예정일과 D-Day 뱃지가 바로 계산됩니다.</span>';
      banner.className = 'care-banner is-none';
      banner.hidden = false;
    }

    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var it = rows[i].item;
      var d = rows[i].due;
      var meta = '주기 ' + it.intervalDays + '일' + (it.lastDate ? ' · 마지막 완료 ' + it.lastDate : ' · 마지막 완료일 미입력');
      var doneToday = it.lastDate === tk;
      html += '<li class="care-item is-' + d.status + '" data-id="' + esc(it.id) + '" style="--hc:' + esc(it.color) + '">' +
        '<div class="care-top">' +
          '<span class="care-emoji" aria-hidden="true">' + esc(it.emoji) + '</span>' +
          '<div class="care-main">' +
            '<p class="care-name">' + esc(it.name) + '</p>' +
            '<p class="care-meta">' + esc(meta) + '</p>' +
          '</div>' +
          '<span class="dbadge is-' + d.status + '">' + esc(d.badge) + '</span>' +
        '</div>';
      if (d.status === 'none') {
        html += '<p class="care-line care-line--none">마지막 완료일을 입력하면 다음 예정일과 D-Day를 계산해 드려요.</p>';
      } else {
        var line;
        if (d.daysLeft > 0) line = '<b>' + d.daysLeft + '일 남았어요</b> · 다음 예정 ' + esc(d.nextDate) + ' (' + weekdayName(d.nextDate) + ')';
        else if (d.daysLeft === 0) line = '<b>오늘이 예정일이에요</b> · ' + esc(d.nextDate) + ' (' + weekdayName(d.nextDate) + ')';
        else line = '<b>' + (-d.daysLeft) + '일 지났어요</b> · 예정일 ' + esc(d.nextDate) + ' (' + weekdayName(d.nextDate) + ')';
        html += '<div class="care-progress">' +
          '<div class="care-bar" aria-hidden="true"><i style="width:' + d.progress + '%"></i></div>' +
          '<p class="care-line">' + line + '</p>' +
        '</div>';
      }
      if (it.memo) html += '<p class="care-memo">' + esc(it.memo) + '</p>';
      html += '<div class="care-actions">' +
        '<button type="button" class="btn btn-sm btn-primary care-done" data-act="done"' + (doneToday ? ' disabled' : '') + '>'
        + (doneToday ? '✓ 오늘 완료됨' : '✓ 오늘 완료') + '</button>' +
        '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(it.name) + ' 수정">✎ 수정</button>' +
        '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(it.name) + ' 삭제">✕ 삭제</button>' +
      '</div></li>';
    }
    $('careList').innerHTML = html;
    $('careEmpty').hidden = rows.length > 0;
  }

  function completeCare(id) {
    var res = PC.completeCare(state, id, todayKey());
    if (res.changed) {
      state = res.state;
      saveState();
      renderAll();
      toast('✓ ' + res.item.name + ' 완료 — 다음 예정 ' + res.nextDate);
    } else if (res.reason === 'already') {
      toast('오늘 이미 완료로 기록되어 있어요');
    }
  }

  function deleteCare(id) {
    var it = careById(id);
    if (!it) return;
    askConfirm('케어 항목 삭제', '“' + it.name + '” 항목과 이 항목의 완료 기록을 모두 지웁니다. 되돌릴 수 없어요.', '삭제').then(function (ok) {
      if (!ok) return;
      var res = PC.removeCareFromState(state, id);
      state = res.state;
      saveState();
      renderAll();
      toast('케어 항목을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     기본 케어 프리셋
     ══════════════════════════════════════════════════════════ */
  function renderPresets() {
    var list = PC.CARE_PRESETS || [];
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var on = PC.hasPreset(state.care, p.id) || !!PC.findCare(state.care, p.id);
      html += '<button type="button" class="preset-chip' + (on ? ' is-added' : '') + '" data-preset="' + esc(p.id) + '"' +
        (on ? ' disabled' : '') + ' aria-label="' + esc(p.name + (on ? ' 추가됨' : ' 추가') + ' · ' + p.intervalDays + '일 주기') + '">' +
        '<span class="preset-emoji" aria-hidden="true">' + esc(p.emoji) + '</span>' +
        '<span class="preset-name">' + esc(p.name) + '</span>' +
        '<span class="preset-days">' + p.intervalDays + '일</span>' +
        '<span class="preset-plus" aria-hidden="true">' + (on ? '✓' : '+') + '</span>' +
      '</button>';
    }
    $('presetChips').innerHTML = html;
  }

  function addPreset(presetId) {
    var res = PC.addPresetToState(state, presetId);
    if (!res.added) {
      if (res.reason === 'full') toast('케어 항목은 최대 ' + MAX_CARE + '개까지 담을 수 있어요');
      return;
    }
    state = res.state;
    saveState();
    renderAll();
    toast('“' + res.item.name + '” 추가 — 마지막 완료일을 넣거나 오늘 완료를 눌러요');
  }

  /* ══════════════════════════════════════════════════════════
     완료 기록
     ══════════════════════════════════════════════════════════ */
  function renderLog() {
    var rows = PC.recentLog(state.log, state.care, 12);
    $('logCount').textContent = '총 ' + PC.fmtInt(state.log.length) + '회';
    $('logEmpty').hidden = rows.length > 0;
    if (!rows.length) { $('logList').innerHTML = ''; return; }
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      html += '<li class="log-item" style="--hc:' + esc(r.color) + '">' +
        '<span class="log-date">' + esc(r.date) + '</span>' +
        '<span class="log-emoji" aria-hidden="true">' + esc(r.emoji) + '</span>' +
        '<span class="log-name">' + esc(r.name) + '</span>' +
        '<span class="log-tag">✓ 완료</span>' +
      '</li>';
    }
    $('logList').innerHTML = html;
  }

  /* ══════════════════════════════════════════════════════════
     케어 항목 추가·수정 대화상자
     ══════════════════════════════════════════════════════════ */
  var careDialog = null;

  function emojiOptions() {
    var arr = (CFG.emojis || ['🐾']).slice();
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

  function readInterval() {
    var raw = String($('careInterval').value).trim();
    if (raw === '') return NaN;
    var n = PC.parseNum(raw);
    if (!isFinite(n) || Math.floor(n) !== n) return NaN;
    return n;
  }

  function updateDialogPreview() {
    var el = $('carePreview');
    var iv = readInterval();
    var last = $('careLast').value;
    if (!isFinite(iv) || iv < PC.INTERVAL_MIN || iv > PC.INTERVAL_MAX) {
      el.textContent = '주기를 1~3,650일 사이의 정수로 넣어 주세요.';
      return;
    }
    if (!last) {
      el.textContent = '주기 ' + iv + '일 · 마지막 완료일을 비워 두면 ‘미입력’으로 표시됩니다.';
      return;
    }
    if (!PC.isValidKey(last)) {
      el.textContent = '마지막 완료일을 날짜로 골라 주세요.';
      return;
    }
    var due = PC.dueCalc({ lastDate: last, intervalDays: iv }, todayKey());
    var tail = due.status === 'overdue' ? ' (지남)' : due.status === 'today' ? ' (오늘)' : '';
    el.innerHTML = '주기 ' + iv + '일 · 마지막 완료 <span class="nw">' + esc(last) + '</span> → 다음 예정 <span class="nw">' + esc(due.nextDate) + '</span> · <span class="nw">' + esc(due.badge) + '</span>' + tail;
  }

  function openCareDialog(item) {
    careDialog = careDialog || $('careDialog');
    ui.editingId = item ? item.id : null;
    $('careDialogTitle').textContent = item ? '케어 항목 수정' : '케어 항목 추가';
    $('careName').value = item ? item.name : '';
    $('careMemo').value = item ? (item.memo || '') : '';
    $('careInterval').value = item ? String(item.intervalDays) : '30';
    $('careLast').value = item && item.lastDate ? item.lastDate : '';
    $('careLast').setAttribute('max', todayKey());
    ui.editEmoji = item ? item.emoji : ((CFG.emojis && CFG.emojis[0]) || '🐾');
    ui.editColor = item ? item.color : ((CFG.colors && CFG.colors[0]) || '#F0A63B');
    $('careNameErr').hidden = true;
    $('careIntervalErr').hidden = true;
    $('careLastErr').hidden = true;
    paintEmojiGrid(); paintColorGrid(); updateDialogPreview();
    if (careDialog && typeof careDialog.showModal === 'function') {
      try { careDialog.showModal(); } catch (e) { careDialog.setAttribute('open', ''); }
    } else if (careDialog) {
      careDialog.setAttribute('open', '');
    }
    setTimeout(function () { try { $('careName').focus(); } catch (e) { /* ignore */ } }, 40);
  }

  function closeCareDialog() {
    careDialog = careDialog || $('careDialog');
    if (!careDialog) return;
    if (typeof careDialog.close === 'function' && careDialog.open) careDialog.close('cancel');
    else careDialog.removeAttribute('open');
  }

  function saveCareForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    var name = $('careName').value.replace(/\s+/g, ' ').trim();
    var bad = false;
    if (!name || name.length > PC.NAME_MAX) {
      $('careNameErr').hidden = false;
      bad = true;
      if (!name) { try { $('careName').focus(); } catch (err) { /* ignore */ } }
    } else {
      $('careNameErr').hidden = true;
    }
    var iv = readInterval();
    if (!isFinite(iv) || iv < PC.INTERVAL_MIN || iv > PC.INTERVAL_MAX) {
      $('careIntervalErr').hidden = false;
      bad = true;
    } else {
      $('careIntervalErr').hidden = true;
    }
    var lastRaw = String($('careLast').value || '').trim();
    var last = null;
    if (lastRaw !== '') {
      if (!PC.isValidKey(lastRaw) || lastRaw > todayKey()) {
        $('careLastErr').hidden = false;
        bad = true;
      } else {
        $('careLastErr').hidden = true;
        last = lastRaw;
      }
    } else {
      $('careLastErr').hidden = true;
    }
    if (bad) return;

    var memo = $('careMemo').value.replace(/\s+/g, ' ').trim().slice(0, PC.MEMO_MAX);

    if (ui.editingId) {
      var it = careById(ui.editingId);
      if (it) {
        it.name = name;
        it.emoji = ui.editEmoji;
        it.color = ui.editColor;
        it.intervalDays = iv;
        it.lastDate = last;
        it.memo = memo;
      }
      toast('케어 항목을 수정했어요');
    } else {
      if (state.care.length >= MAX_CARE) { toast('케어 항목은 최대 ' + MAX_CARE + '개까지 담을 수 있어요'); return; }
      var ni = PC.sanitizeCareItem({
        id: newId(), name: name, emoji: ui.editEmoji, color: ui.editColor,
        intervalDays: iv, lastDate: last, memo: memo, presetId: null
      });
      if (!ni) { $('careNameErr').hidden = false; return; }
      state.care.push(ni);
      toast('케어 항목을 추가했어요');
    }
    closeCareDialog();
    saveState();
    renderAll();
  }

  function bindCareDialog() {
    careDialog = $('careDialog');
    if (!careDialog) return;
    $('careForm').addEventListener('submit', saveCareForm);
    $('careCancel').addEventListener('click', closeCareDialog);
    $('careName').addEventListener('input', function () { $('careNameErr').hidden = true; });
    $('careInterval').addEventListener('input', function () { $('careIntervalErr').hidden = true; updateDialogPreview(); });
    $('careLast').addEventListener('input', function () { $('careLastErr').hidden = true; updateDialogPreview(); });
    $('careLast').addEventListener('change', function () { $('careLastErr').hidden = true; updateDialogPreview(); });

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
    $('intervalChips').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-days]');
      if (!b) return;
      $('careInterval').value = b.getAttribute('data-days');
      $('careIntervalErr').hidden = true;
      updateDialogPreview();
    });
  }

  /* ══════════════════════════════════════════════════════════
     공유 요약 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function currentSummaryText() {
    return PC.summaryText(state, todayKey(), CFG.siteUrl || '');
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
      a.download = 'pet-care-backup-' + todayKey() + '.json';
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
      askConfirm('가져오기', '백업 파일의 급여량 입력값·케어 항목·완료 기록으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        saveState();
        setCalcDom(state.calc);
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '급여량 입력값·케어 항목·완료 기록을 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = PC.defaultState();
      saveState();
      setCalcDom(state.calc);
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 급여량 계산기 */
    $('kindDog').addEventListener('click', function () { switchKind('dog'); });
    $('kindCat').addEventListener('click', function () { switchKind('cat'); });
    $('weightInput').addEventListener('input', onCalcInput);
    $('factorSelect').addEventListener('change', function () {
      $('factorCustomWrap').hidden = $('factorSelect').value !== PC.CUSTOM_KEY;
      onCalcInput();
    });
    $('factorCustom').addEventListener('input', onCalcInput);
    $('kcalInput').addEventListener('input', onCalcInput);
    $('unitKg').addEventListener('click', function () { setKcalUnit('kg'); });
    $('unit100g').addEventListener('click', function () { setKcalUnit('100g'); });
    $('mealsSelect').addEventListener('change', onCalcInput);
    $('bagInput').addEventListener('input', onCalcInput);
    $('bagChips').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-bag]');
      if (!b) return;
      $('bagInput').value = b.getAttribute('data-bag');
      onCalcInput();
    });

    /* 케어 목록 */
    $('addCareBtn').addEventListener('click', function () { openCareDialog(null); });
    $('careList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.care-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'done') { if (!b.disabled) completeCare(id); }
      else if (act === 'edit') { var it = careById(id); if (it) openCareDialog(it); }
      else if (act === 'del') deleteCare(id);
    });

    /* 프리셋 */
    $('presetChips').addEventListener('click', function (e) {
      var b = closest(e.target, '.preset-chip');
      if (!b || b.disabled) return;
      addPreset(b.getAttribute('data-preset'));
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
    renderCalc(PC.calcFeeding(state.calc, todayKey()));
    renderCare();
    renderPresets();
    renderLog();
    renderSummaryPreview();
    paintBagChips();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    bindConfirm();
    bindCareDialog();
    bindEvents();
    initTheme();
    setCalcDom(state.calc);
    renderAll();
    saveState();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
