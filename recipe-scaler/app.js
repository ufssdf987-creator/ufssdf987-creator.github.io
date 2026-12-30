/*!
 * app.js — 요리 인분·양념 계량 변환기 (95호 /recipe-scaler/)
 * localStorage 자동 저장 · 렌더 · 이벤트 · 확인 대화상자 · 클립보드 · JSON 백업 · 테마 · SW 등록
 */
(function () {
  'use strict';

  var CFG = window.RECIPE_CONFIG || {};
  var C = window.RecipeCalc;
  var PRESETS = CFG.recipes || [];
  var INGREDIENTS = CFG.ingredients || [];
  var GROUPS = CFG.ingredientGroups || [];
  var CONV_EXAMPLES = CFG.convertExamples || [];
  var OVEN_GUIDE_C = CFG.ovenGuideC || [];
  var KEY = CFG.storageKey || 'recipeScaler.v1';
  var MAX_SAVED = (CFG.limits && CFG.limits.maxSaved) || C.MAX_SAVED;

  var UNIT_DESC = {
    tbsp: '큰술 · 15ml',
    tsp: '작은술 · 5ml',
    papercup: '종이컵 · 180ml',
    cup: '계량컵 · 200ml',
    ml: 'ml',
    g: 'g · 무게'
  };
  var CONV_LABEL = {
    tbsp: '큰술 (15ml)',
    tsp: '작은술 (5ml)',
    papercup: '종이컵 (180ml)',
    cup: '계량컵 (200ml)',
    ml: 'ml',
    g: 'g (무게)'
  };

  var state = C.emptyState();
  var ui = { ovenUnit: 'C', airMode: 'oven' };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function currentFactor() {
    return C.factorOf(state.current.baseServings, state.settings);
  }

  function applyDefaultRecipe() {
    var r = C.recipeFromPreset(PRESETS[0]);
    if (!r) {
      state.current = { name: '', baseServings: 2, ingredients: [] };
      state.settings = { mode: 'target', target: 2, mult: 1 };
      return;
    }
    state.current = r;
    state.settings = { mode: 'target', target: C.clampTarget(r.baseServings) || 2, mult: 1 };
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
        v: 1,
        saved: state.saved,
        current: state.current,
        settings: state.settings,
        updatedAt: new Date().toISOString()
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
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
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

  /* ── 프리셋 칩 ───────────────────────────────────────────── */
  function buildPresets() {
    var box = $('presetChips');
    if (!box) return;
    var html = '';
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i];
      html += '<button type="button" class="pchip" data-preset="' + i + '" title="' + esc(p.desc || p.name) + '">'
        + '<em aria-hidden="true">' + esc(p.emoji || '') + '</em>'
        + '<b>' + esc(p.name) + '</b>'
        + '<small>' + esc(p.baseServings + '인분') + '</small>'
        + '</button>';
    }
    box.innerHTML = html;
  }

  /* ── 입력칸 동기화 ───────────────────────────────────────── */
  function syncFields(force) {
    function put(el, v) { if (el && (force || document.activeElement !== el)) el.value = String(v); }
    put($('recipeName'), state.current.name);
    put($('baseServ'), state.current.baseServings);
    put($('targetServ'), C.formatServings(state.settings.target));
    put($('multInput'), C.formatFactor(state.settings.mult));
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 인분 배율
     ══════════════════════════════════════════════════════════ */
  function renderMode() {
    var mode = state.settings.mode === 'mult' ? 'mult' : 'target';
    var tBtn = $('modeTarget'), mBtn = $('modeMul');
    tBtn.classList.toggle('is-active', mode === 'target');
    tBtn.setAttribute('aria-pressed', mode === 'target' ? 'true' : 'false');
    mBtn.classList.toggle('is-active', mode === 'mult');
    mBtn.setAttribute('aria-pressed', mode === 'mult' ? 'true' : 'false');
    $('targetField').hidden = mode !== 'target';
    $('multField').hidden = mode !== 'mult';
    $('multChips').hidden = mode !== 'mult';

    if (document.activeElement !== $('targetServ')) $('targetServ').value = C.formatServings(state.settings.target);
    if (document.activeElement !== $('multInput')) $('multInput').value = C.formatFactor(state.settings.mult);

    var chips = document.querySelectorAll('#multChips .qchip[data-mult]');
    for (var i = 0; i < chips.length; i++) {
      var on = Number(chips[i].getAttribute('data-mult')) === state.settings.mult;
      chips[i].classList.toggle('is-active', on);
      chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function renderScale() {
    var cur = state.current;
    var f = currentFactor();
    $('scaleInfo').textContent = C.formatScaleInfo(cur.baseServings, f);
    $('ingCount').textContent = String(cur.ingredients.length);

    var rows = document.querySelectorAll('#ingList .ing-row');
    for (var i = 0; i < rows.length; i++) {
      var ing = cur.ingredients[i];
      var out = rows[i].querySelector('.ing-scaled');
      if (!ing || !out) continue;
      var amt = C.normAmount(ing.amount);
      out.textContent = amt > 0 ? '→ ' + C.formatQuantity(amt * f, C.normUnit(ing.unit)) : '—';
    }
    $('ingEmpty').hidden = cur.ingredients.length > 0;
  }

  function unitOptionsHtml(selected) {
    var html = '';
    for (var i = 0; i < C.UNITS.length; i++) {
      var u = C.UNITS[i];
      html += '<option value="' + esc(u.id) + '"' + (u.id === selected ? ' selected' : '') + '>' + esc(u.label) + '</option>';
    }
    return html;
  }

  function renderIngList() {
    var cur = state.current;
    var box = $('ingList');
    var html = '';
    for (var i = 0; i < cur.ingredients.length; i++) {
      var it = cur.ingredients[i];
      var nm = it.name || '';
      html += '<li class="ing-row" data-idx="' + i + '">'
        + '<span class="input-wrap ing-name"><input type="text" class="ing-name-in" maxlength="30" placeholder="재료 이름" aria-label="재료 ' + (i + 1) + ' 이름" value="' + esc(nm) + '"></span>'
        + '<span class="input-wrap ing-amt"><input type="number" class="ing-amt-in" inputmode="decimal" min="0" step="any" aria-label="재료 ' + (i + 1) + ' 기준 양" value="' + esc(String(it.amount)) + '"></span>'
        + '<span class="input-wrap input-wrap--select ing-unit"><select class="ing-unit-in" aria-label="재료 ' + (i + 1) + ' 단위">' + unitOptionsHtml(it.unit) + '</select></span>'
        + '<span class="ing-scaled" aria-live="polite">—</span>'
        + '<button type="button" class="ing-del" data-act="del-ing" aria-label="' + esc((nm || ('재료 ' + (i + 1))) + ' 삭제') + '">✕</button>'
        + '</li>';
    }
    box.innerHTML = html;
    renderScale();
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 저장한 레시피
     ══════════════════════════════════════════════════════════ */
  function renderSaved() {
    $('savedCount').textContent = String(state.saved.length);
    $('savedEmpty').hidden = state.saved.length > 0;
    var html = '';
    for (var i = 0; i < state.saved.length; i++) {
      var r = state.saved[i];
      var date = String(r.savedAt || '').slice(0, 10);
      var meta = r.baseServings + '인분 · 재료 ' + r.ingredients.length + '개' + (date ? ' · ' + date + ' 저장' : '');
      html += '<li class="saved-item" data-id="' + esc(r.id) + '">'
        + '<div class="saved-main"><strong class="saved-name">' + esc(r.name) + '</strong>'
        + '<span class="saved-meta">' + esc(meta) + '</span></div>'
        + '<div class="saved-actions">'
        + '<button type="button" class="saved-btn" data-act="load" aria-label="' + esc(r.name + ' 불러오기') + '">불러오기</button>'
        + '<button type="button" class="saved-btn saved-btn--del" data-act="del" aria-label="' + esc(r.name + ' 삭제') + '">삭제</button>'
        + '</div></li>';
    }
    $('savedList').innerHTML = html;
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 단위 변환기
     ══════════════════════════════════════════════════════════ */
  function findIngredient(id) {
    for (var i = 0; i < INGREDIENTS.length; i++) if (INGREDIENTS[i].id === id) return INGREDIENTS[i];
    return null;
  }

  function convUnitOptionsHtml(selected) {
    var html = '';
    for (var i = 0; i < C.CONV_UNITS.length; i++) {
      var id = C.CONV_UNITS[i];
      html += '<option value="' + esc(id) + '"' + (id === selected ? ' selected' : '') + '>' + esc(CONV_LABEL[id] || id) + '</option>';
    }
    return html;
  }

  function buildConvIng() {
    var sel = $('convIng');
    var html = '';
    for (var g = 0; g < GROUPS.length; g++) {
      var grp = GROUPS[g];
      var opts = '';
      for (var i = 0; i < INGREDIENTS.length; i++) {
        var ing = INGREDIENTS[i];
        if (ing.group !== grp.id) continue;
        opts += '<option value="' + esc(ing.id) + '">' + esc((ing.emoji ? ing.emoji + ' ' : '') + ing.name) + '</option>';
      }
      if (opts) html += '<optgroup label="' + esc(grp.label) + '">' + opts + '</optgroup>';
    }
    sel.innerHTML = html;
    sel.value = findIngredient('soy') ? 'soy' : (INGREDIENTS[0] ? INGREDIENTS[0].id : '');
    $('convFrom').innerHTML = convUnitOptionsHtml('tbsp');
    $('convFrom').value = 'tbsp';
    $('convAmt').value = '1';
  }

  function buildConvChips() {
    var box = $('convChips');
    if (!box) return;
    var html = '';
    for (var i = 0; i < CONV_EXAMPLES.length; i++) {
      html += '<button type="button" class="qchip" data-ex="' + i + '">' + esc(CONV_EXAMPLES[i].label) + '</button>';
    }
    box.innerHTML = html;
  }

  function renderConv() {
    var ing = findIngredient($('convIng').value) || INGREDIENTS[0];
    if (!ing) return;
    var raw = $('convAmt').value;
    var amt = C.toNum(raw);
    var from = $('convFrom').value;
    $('convIngInfo').textContent = (ing.emoji ? ing.emoji + ' ' : '') + ing.name + ' · ' + C.tbspLabel(ing.gPerTbsp);

    var rows = C.convertAll(amt === null ? NaN : amt, from, ing.gPerTbsp);
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      html += '<div class="conv-tile' + (r.isFrom ? ' is-from' : '') + '" data-unit="' + esc(r.unit) + '">'
        + '<span class="conv-unit">' + esc(UNIT_DESC[r.unit] || r.unit) + '</span>'
        + '<strong class="conv-val">' + esc(r.ok ? r.text : '—') + '</strong>'
        + (r.isFrom ? '<span class="conv-tag">입력</span>' : '')
        + '</div>';
    }
    $('convOut').innerHTML = html;
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 오븐·에어프라이어
     ══════════════════════════════════════════════════════════ */
  function buildOvenTable() {
    var rows = C.ovenGuideRows(OVEN_GUIDE_C);
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      html += '<div class="oven-cell"><span>' + esc(rows[i].c + '°C') + '</span><b>' + esc(rows[i].f + '°F') + '</b></div>';
    }
    $('ovenTable').innerHTML = html;
  }

  function renderOven() {
    var txt = C.formatOvenConvert($('ovenTemp').value, ui.ovenUnit);
    $('ovenOut').textContent = txt || '—';
    $('ovenUnitC').classList.toggle('is-active', ui.ovenUnit === 'C');
    $('ovenUnitC').setAttribute('aria-pressed', ui.ovenUnit === 'C' ? 'true' : 'false');
    $('ovenUnitF').classList.toggle('is-active', ui.ovenUnit === 'F');
    $('ovenUnitF').setAttribute('aria-pressed', ui.ovenUnit === 'F' ? 'true' : 'false');

    var a = $('airTemp').value, m = $('airMin').value;
    var hint = ui.airMode === 'oven' ? C.airFryerHint(a, m) : C.ovenFromAirFryerHint(a, m);
    $('airOut').textContent = hint || '온도·시간을 확인해 주세요';
    $('airModeOven').classList.toggle('is-active', ui.airMode === 'oven');
    $('airModeOven').setAttribute('aria-pressed', ui.airMode === 'oven' ? 'true' : 'false');
    $('airModeFryer').classList.toggle('is-active', ui.airMode === 'fryer');
    $('airModeFryer').setAttribute('aria-pressed', ui.airMode === 'fryer' ? 'true' : 'false');
  }

  function renderAll() {
    renderMode();
    renderScale();
    renderSaved();
    renderConv();
    renderOven();
  }

  /* ══════════════════════════════════════════════════════════
     동작
     ══════════════════════════════════════════════════════════ */
  function loadPreset(idx) {
    var p = PRESETS[idx];
    var r = C.recipeFromPreset(p);
    if (!r) return;
    state.current = r;
    state.settings = { mode: 'target', target: C.clampTarget(r.baseServings) || 2, mult: 1 };
    saveState();
    syncFields(true);
    renderMode();
    renderIngList();
    toast((p.emoji ? p.emoji + ' ' : '') + p.name + ' · ' + r.baseServings + '인분 불러왔어요');
  }

  function setMode(mode) {
    if (state.settings.mode === mode) return;
    state.settings = C.switchMode(state.settings, state.current.baseServings, mode);
    saveState();
    renderMode();
    renderScale();
  }

  function onSaveRecipe() {
    var cur = state.current;
    var name = C.cleanStr(cur.name, C.MAX_NAME);
    if (!name) {
      toast('먼저 레시피 이름을 입력해 주세요');
      try { $('recipeName').focus(); } catch (e) { /* ignore */ }
      return;
    }
    var valid = [];
    for (var i = 0; i < cur.ingredients.length; i++) {
      var it = cur.ingredients[i];
      var nm = C.cleanStr(it.name, C.MAX_ING_NAME);
      var amt = C.normAmount(it.amount);
      if (nm && amt > 0) valid.push({ name: nm, amount: amt, unit: C.normUnit(it.unit) });
    }
    if (!valid.length) {
      toast('이름과 양이 있는 재료를 1개 이상 입력해 주세요');
      return;
    }
    var res = C.addSavedRecipe(state, { name: name, baseServings: cur.baseServings, ingredients: valid }, new Date().toISOString());
    if (!res.ok) {
      toast(res.reason === 'full'
        ? '저장 공간이 가득 찼어요 (최대 ' + MAX_SAVED + '개) — 하나 지우고 다시 저장해 주세요'
        : '저장할 수 없어요 — 이름과 재료를 확인해 주세요');
      return;
    }
    state = res.state;
    saveState();
    renderSaved();
    toast(res.mode === 'updated'
      ? '‘' + res.item.name + '’ 레시피를 업데이트했어요'
      : '‘' + res.item.name + '’ 레시피를 저장했어요 (' + state.saved.length + '/' + MAX_SAVED + ')');
  }

  /* ── 이벤트 ──────────────────────────────────────────────── */
  function bindEvents() {
    /* 프리셋 */
    $('presetChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.pchip[data-preset]');
      if (!btn) return;
      loadPreset(Number(btn.getAttribute('data-preset')));
    });

    /* 레시피 이름 */
    $('recipeName').addEventListener('input', function () {
      state.current.name = this.value.slice(0, C.MAX_NAME);
      saveState();
    });
    $('recipeName').addEventListener('change', function () {
      var v = C.cleanStr(this.value, C.MAX_NAME);
      state.current.name = v;
      this.value = v;
      saveState();
    });

    /* 기준 인분 */
    $('baseServ').addEventListener('input', function () {
      var v = C.clampBase(this.value);
      if (v === null) return;
      state.current.baseServings = v;
      saveState();
      renderScale();
    });
    $('baseServ').addEventListener('change', function () {
      var v = C.clampBase(this.value);
      if (v !== null) state.current.baseServings = v;
      this.value = String(state.current.baseServings);
      saveState();
      renderScale();
    });

    /* 모드 */
    $('modeTarget').addEventListener('click', function () { setMode('target'); });
    $('modeMul').addEventListener('click', function () { setMode('mult'); });

    /* 목표 인분 */
    $('targetServ').addEventListener('input', function () {
      var v = C.clampTarget(this.value);
      if (v === null) return;
      state.settings.target = v;
      saveState();
      renderScale();
    });
    $('targetServ').addEventListener('change', function () {
      var v = C.clampTarget(this.value);
      if (v !== null) state.settings.target = v;
      this.value = C.formatServings(state.settings.target);
      saveState();
      renderScale();
    });

    /* 직접 배율 */
    $('multInput').addEventListener('input', function () {
      var v = C.clampMult(this.value);
      if (v === null) return;
      state.settings.mult = v;
      saveState();
      renderMode();
      renderScale();
    });
    $('multInput').addEventListener('change', function () {
      var v = C.clampMult(this.value);
      if (v !== null) state.settings.mult = v;
      this.value = C.formatFactor(state.settings.mult);
      saveState();
      renderMode();
      renderScale();
    });
    $('multChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.qchip[data-mult]');
      if (!btn) return;
      var v = C.clampMult(btn.getAttribute('data-mult'));
      if (v === null) return;
      state.settings.mult = v;
      saveState();
      renderMode();
      renderScale();
      toast('×' + C.formatFactor(v) + '배');
    });

    /* 재료 행 (위임) */
    $('ingList').addEventListener('input', function (e) {
      var t = e.target;
      var li = t.closest('.ing-row');
      if (!li) return;
      var idx = Number(li.getAttribute('data-idx'));
      var ing = state.current.ingredients[idx];
      if (!ing) return;
      if (t.classList.contains('ing-name-in')) {
        ing.name = t.value.slice(0, C.MAX_ING_NAME);
        saveState();
      } else if (t.classList.contains('ing-amt-in')) {
        var v = C.toNum(t.value);
        ing.amount = v === null ? 0 : C.normAmount(v);
        saveState();
        renderScale();
      }
    });
    $('ingList').addEventListener('change', function (e) {
      var t = e.target;
      if (!t.classList.contains('ing-unit-in')) return;
      var li = t.closest('.ing-row');
      if (!li) return;
      var idx = Number(li.getAttribute('data-idx'));
      var ing = state.current.ingredients[idx];
      if (!ing) return;
      ing.unit = C.normUnit(t.value);
      saveState();
      renderScale();
    });
    $('ingList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act="del-ing"]');
      if (!btn) return;
      var li = btn.closest('.ing-row');
      if (!li) return;
      var idx = Number(li.getAttribute('data-idx'));
      var res = C.removeIngredient(state.current, idx);
      if (!res.ok) return;
      state.current = res.recipe;
      saveState();
      renderIngList();
      toast('재료를 지웠어요');
    });

    /* 재료 추가 */
    $('addIngBtn').addEventListener('click', function () {
      var res = C.addIngredient(state.current, { name: '', amount: 0, unit: 'g' });
      if (!res.ok) {
        toast('재료는 최대 ' + C.MAX_ING + '개까지 넣을 수 있어요');
        return;
      }
      state.current = res.recipe;
      saveState();
      renderIngList();
      var rows = $('ingList').querySelectorAll('.ing-row');
      var last = rows[rows.length - 1];
      if (last) {
        var input = last.querySelector('.ing-name-in');
        if (input) { try { input.focus(); } catch (err) { /* ignore */ } }
        try { last.scrollIntoView({ block: 'nearest' }); } catch (err2) { /* ignore */ }
      }
    });

    /* 변환 결과 복사 */
    $('copyScaledBtn').addEventListener('click', function () {
      var text = C.shareText(state.current, currentFactor());
      copyText(text).then(function (ok) {
        toast(ok ? '복사 완료 — 카톡에 붙여넣기 하세요' : '복사가 안 되면 재료를 길게 눌러 직접 복사하세요');
      });
    });

    /* 레시피 저장 */
    $('saveBtn').addEventListener('click', onSaveRecipe);

    /* 저장한 레시피 목록 (위임) */
    $('savedList').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var li = btn.closest('.saved-item');
      var id = li && li.getAttribute('data-id');
      if (!id) return;
      var act = btn.getAttribute('data-act');
      if (act === 'load') {
        var res = C.loadSavedIntoCurrent(state, id);
        if (!res.ok) return;
        state = res.state;
        saveState();
        syncFields(true);
        renderMode();
        renderIngList();
        toast('‘' + res.recipe.name + '’ 불러왔어요 · ' + res.recipe.baseServings + '인분');
        try { $('scaleCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { /* ignore */ }
      } else if (act === 'del') {
        var rec = C.findSaved(state, id);
        var r2 = C.removeSavedRecipe(state, id);
        if (!r2.ok) return;
        state = r2.state;
        saveState();
        renderSaved();
        toast((rec ? '‘' + rec.name + '’ ' : '') + '저장한 레시피를 지웠어요');
      }
    });

    /* 단위 변환기 */
    $('convIng').addEventListener('change', renderConv);
    $('convAmt').addEventListener('input', renderConv);
    $('convFrom').addEventListener('change', renderConv);
    $('convChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.qchip[data-ex]');
      if (!btn) return;
      var ex = CONV_EXAMPLES[Number(btn.getAttribute('data-ex'))];
      if (!ex) return;
      $('convIng').value = ex.ing;
      $('convAmt').value = String(ex.amount);
      $('convFrom').value = ex.unit;
      renderConv();
    });

    /* 오븐·에어프라이어 */
    $('ovenTemp').addEventListener('input', renderOven);
    $('ovenUnitC').addEventListener('click', function () { ui.ovenUnit = 'C'; renderOven(); });
    $('ovenUnitF').addEventListener('click', function () { ui.ovenUnit = 'F'; renderOven(); });
    $('airTemp').addEventListener('input', renderOven);
    $('airMin').addEventListener('input', renderOven);
    $('airModeOven').addEventListener('click', function () { ui.airMode = 'oven'; renderOven(); });
    $('airModeFryer').addEventListener('click', function () { ui.airMode = 'fryer'; renderOven(); });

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
      a.download = 'recipe-scaler-backup-' + todayISO() + '.json';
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
      if (!res) { toast('이 파일은 요리 계량 변환기 백업 파일이 아니에요'); return; }
      var curName = res.current && res.current.name ? res.current.name : '없음';
      askConfirm('JSON 가져오기',
        '지금 저장한 레시피와 편집 중인 레시피를 백업 파일 내용으로 덮어씁니다. (저장 레시피 ' + res.saved.length + '개 · 현재 레시피: ' + curName + ') 계속할까요?',
        '가져오기').then(function (ok) {
          if (!ok) return;
          state = res;
          if (!state.current) applyDefaultRecipe();
          saveState();
          syncFields(true);
          renderMode();
          renderIngList();
          renderSaved();
          renderConv();
          renderOven();
          toast('백업을 가져왔어요');
        });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '저장한 레시피와 편집 중인 레시피·배율 설정을 모두 지우고 처음 상태(김치찌개 2인분)로 돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = C.emptyState();
      applyDefaultRecipe();
      saveState();
      syncFields(true);
      renderMode();
      renderIngList();
      renderSaved();
      renderConv();
      renderOven();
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
    if (!state.current) applyDefaultRecipe();
    saveState();
    buildPresets();
    buildConvIng();
    buildConvChips();
    buildOvenTable();
    bindDialog();
    bindEvents();
    initTheme();
    syncFields(true);
    renderMode();
    renderIngList();
    renderSaved();
    renderConv();
    renderOven();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
