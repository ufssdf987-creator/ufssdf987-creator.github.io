/*!
 * app.js — 세탁 기호 해독 · 얼룩 처방 가이드 (96호 /laundry-care/)
 * 순수 SVG 세탁 기호 30종 렌더 · 탭/검색/조합 · 얼룩 처방 · 세제량 계산
 * localStorage 자동 저장 · 즐겨찾기 · JSON 백업 · 테마 · SW 등록
 */
(function () {
  'use strict';

  var CFG = window.LAUNDRY_CONFIG || {};
  var C = window.LaundryCalc;
  var SYMBOLS = CFG.symbols || [];
  var STAINS = CFG.stains || [];
  var FABRICS = CFG.fabrics || [];
  var SYMBOL_IDS = SYMBOLS.map(function (s) { return s.id; });
  var VALID = C.makeValid(CFG);
  var KEY = CFG.storageKey || 'laundryCare.v1';

  var state = C.emptyState();
  var ui = {
    tab: 'symbol',
    symCat: 'all',
    symQuery: '',
    activeSym: null,
    combo: [],
    stainGroup: 'all',
    stainQuery: '',
    activeStain: null,
    fabric: 'cotton'
  };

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

  function reveal(el) {
    try { if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
  }

  /* ══════════════════════════════════════════════════════════
     순수 SVG 세탁 기호 (viewBox 0 0 48 48)
     ══════════════════════════════════════════════════════════ */
  var TUB = '<path d="M6.5 14h35l-4.8 24H11.3z"/>';
  var WAVE = '<path d="M9.5 21.5c2.4-2 4.8-2 7.2 0s4.8 2 7.2 0 4.8-2 7.2 0 4.8 2 7.2 0" stroke-width="2.1"/>';
  var UNDER1 = '<path d="M11 42.5h26"/>';
  var UNDER2 = '<path d="M11 41h26M11 45.2h26"/>';
  var SQ = '<rect x="9" y="9" width="30" height="30" rx="1.5"/>';
  var TRI = '<path d="M24 7.5L42 40H6z"/>';
  var CIRC = '<circle cx="24" cy="24" r="14"/>';
  var X48 = '<path d="M8 8L40 40M40 8L8 40"/>';
  var XCIRC = '<path d="M10 10L38 38M38 10L10 38"/>';
  var SHADE = '<path d="M9 20L20 9"/>';
  var HAND = '<path d="M18 27c0-4 2-7 6-7s6 3 6 7v1.5c0 3-2.5 5.2-6 5.2s-6-2.2-6-5.2z"/>'
    + '<path d="M19.5 21.5l-1.6-8M22.7 20l-.6-9M25.9 20l.6-9M29.1 21.5l1.6-8"/>';
  var IRON = '<path d="M6 34H42L36.5 21Q35.5 19 32.5 19H22.5Q13 19 6 34Z"/>'
    + '<path d="M17.5 19V15Q17.5 10.5 22 10.5H32Q36.5 10.5 38 15"/>';
  var STEAM = '<path d="M13 40.5c2-1.8 4-1.8 6 0M21 40.5c2-1.8 4-1.8 6 0M29 40.5c2-1.8 4-1.8 6 0" stroke-width="2.1"/>'
    + '<path d="M13 37L35 45M35 37L13 45" stroke-width="2.1"/>';
  var WRING = '<path d="M8 13L24 24L8 35zM40 13L24 24L40 35z"/>';

  function num(t, y) {
    return '<text x="24" y="' + (y || 33.5) + '" text-anchor="middle" font-size="12.5" font-weight="800" fill="currentColor" stroke="none" font-family="Arial, Helvetica, sans-serif">' + t + '</text>';
  }
  function letr(t) {
    return '<text x="24" y="29.5" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor" stroke="none" font-family="Arial, Helvetica, sans-serif">' + t + '</text>';
  }
  function dot(cx, cy) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="1.9" fill="currentColor" stroke="none"/>';
  }

  var SYM_INNER = {
    'w30': TUB + WAVE + num('30'),
    'w40': TUB + WAVE + num('40'),
    'w60': TUB + WAVE + num('60'),
    'w95': TUB + WAVE + num('95'),
    'w30-weak': TUB + WAVE + num('30') + UNDER1,
    'w30-vweak': TUB + WAVE + num('30') + UNDER2,
    'w-hand': TUB + HAND,
    'w-ban': TUB + X48,
    'b-any': TRI,
    'b-ox': TRI + '<path d="M15 36L22 20M22 36L29 20"/>',
    'b-ban': TRI + X48,
    'd-line': SQ + '<path d="M24 9v30"/>',
    'd-line-shade': SQ + SHADE + '<path d="M24 9v30"/>',
    'd-flat': SQ + '<path d="M9 24h30"/>',
    'd-flat-shade': SQ + SHADE + '<path d="M9 24h30"/>',
    'd-drip': SQ + '<path d="M19.5 9v30M28.5 9v30"/>',
    'd-tumble': SQ + '<circle cx="24" cy="24" r="8.5"/>',
    'd-tumble-low': SQ + '<circle cx="24" cy="24" r="8.5"/>' + dot(24, 24),
    'd-tumble-ban': SQ + '<circle cx="24" cy="24" r="8.5"/>' + '<path d="M10 10L38 38M38 10L10 38"/>',
    'i-high': IRON + dot(17.5, 28.5) + dot(24, 28.5) + dot(30.5, 28.5),
    'i-mid': IRON + dot(20.5, 28.5) + dot(27.5, 28.5),
    'i-low': IRON + dot(24, 28.5),
    'i-steam-ban': IRON + STEAM,
    'i-ban': IRON + X48,
    'dc-p': CIRC + letr('P'),
    'dc-p-weak': CIRC + letr('P') + '<path d="M14 42h20"/>',
    'dc-f': CIRC + letr('F'),
    'dc-w': CIRC + letr('W'),
    'dc-ban': CIRC + XCIRC,
    'o-wring-ban': WRING + X48
  };

  function symbolSvg(id) {
    var inner = SYM_INNER[id];
    if (!inner) inner = '<circle cx="24" cy="24" r="14"/>';
    return '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }

  /* ── 저장 ────────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) state = C.sanitizeState(JSON.parse(raw), VALID);
    } catch (e) {
      state = C.emptyState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 1, favs: state.favs, calc: state.calc, updatedAt: new Date().toISOString()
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

  /* ══════════════════════════════════════════════════════════
     렌더 — 탭
     ══════════════════════════════════════════════════════════ */
  function renderTabs() {
    var tabs = document.querySelectorAll('.main-tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === ui.tab;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    $('panelSymbol').hidden = ui.tab !== 'symbol';
    $('panelStain').hidden = ui.tab !== 'stain';
    $('panelDose').hidden = ui.tab !== 'dose';
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 세탁 기호
     ══════════════════════════════════════════════════════════ */
  function renderSymCats() {
    var counts = C.symbolCounts(SYMBOLS);
    var cats = ['all'].concat(C.SYMBOL_CATS);
    var html = '';
    for (var i = 0; i < cats.length; i++) {
      var c = cats[i];
      var label = c === 'all' ? '전체' : C.symbolCatLabel(c);
      html += '<button type="button" class="chip' + (ui.symCat === c ? ' is-active' : '') + '" data-cat="' + esc(c) + '" aria-pressed="' + (ui.symCat === c ? 'true' : 'false') + '">'
        + esc(label) + ' <b>' + esc(String(counts[c] || 0)) + '</b></button>';
    }
    $('symCats').innerHTML = html;
  }

  function renderSymGrid() {
    var list = C.searchSymbols(SYMBOLS, ui.symQuery, ui.symCat);
    $('symShown').textContent = String(list.length);
    var box = $('symGrid');
    var empty = $('symEmpty');
    if (!list.length) {
      box.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    var picked = {};
    for (var k = 0; k < ui.combo.length; k++) picked[ui.combo[k]] = true;
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var isPicked = !!picked[s.id];
      var isActive = ui.activeSym === s.id;
      html += '<div class="sym-tile' + (isActive ? ' is-active' : '') + (isPicked ? ' is-picked' : '') + '" data-sym="' + esc(s.id) + '">'
        + '<button type="button" class="sym-open" data-open="' + esc(s.id) + '" aria-pressed="' + (isActive ? 'true' : 'false') + '" aria-label="' + esc(s.name + ' 뜻 보기') + '">'
        + '<span class="sym-svg" aria-hidden="true">' + symbolSvg(s.id) + '</span>'
        + '<span class="sym-name">' + esc(s.name) + '</span>'
        + '</button>'
        + '<button type="button" class="sym-plus" data-plus="' + esc(s.id) + '" aria-label="' + esc(s.name + (isPicked ? ' 조합에서 빼기' : ' 조합에 담기')) + '" aria-pressed="' + (isPicked ? 'true' : 'false') + '">' + (isPicked ? '✓' : '＋') + '</button>'
        + '</div>';
    }
    box.innerHTML = html;
  }

  function renderSymDetail() {
    var s = ui.activeSym ? C.findSymbol(SYMBOLS, ui.activeSym) : null;
    var box = $('symDetail');
    var empty = $('symDetailEmpty');
    if (!s) {
      box.hidden = true;
      empty.hidden = false;
      return;
    }
    box.hidden = false;
    empty.hidden = true;
    $('symDetailSvg').innerHTML = symbolSvg(s.id);
    $('symDetailCat').textContent = C.symbolCatEmoji(s.cat) + ' ' + C.symbolCatLabel(s.cat);
    $('symDetailName').textContent = s.name;
    $('symDetailMeaning').textContent = s.meaning;
    $('symDetailCaution').textContent = s.caution;
    $('symDetailCourse').textContent = s.course;
    var inCombo = ui.combo.indexOf(s.id) >= 0;
    $('symDetailAdd').textContent = inCombo ? '✓ 조합에서 빼기' : '＋ 조합에 담기';
    $('symDetailAdd').setAttribute('aria-pressed', inCombo ? 'true' : 'false');
  }

  function renderCombo() {
    var items = C.comboItems(SYMBOLS, ui.combo);
    var ids = items.map(function (s) { return s.id; });
    ui.combo = ids;
    $('comboCount').textContent = String(ids.length);
    $('comboClear').disabled = ids.length === 0;

    var chips = '';
    for (var i = 0; i < items.length; i++) {
      chips += '<button type="button" class="cchip" data-remove="' + esc(items[i].id) + '" aria-label="' + esc(items[i].name + ' 빼기') + '">' + esc(items[i].name) + ' <span aria-hidden="true">✕</span></button>';
    }
    $('comboChips').innerHTML = chips;

    var empty = $('comboEmpty');
    var body = $('comboBody');
    if (!ids.length) {
      empty.hidden = false;
      body.hidden = true;
      return;
    }
    empty.hidden = true;
    body.hidden = false;

    var listHtml = '';
    for (var j = 0; j < items.length; j++) {
      listHtml += '<li><span class="combo-n">' + (j + 1) + '</span><div>'
        + '<div class="combo-item-title"><strong>' + esc(items[j].name) + '</strong><span class="tag">' + esc(C.symbolCatLabel(items[j].cat)) + '</span></div>'
        + '<p class="combo-item-meaning">' + esc(items[j].meaning) + '</p>'
        + '</div></li>';
    }
    $('comboList').innerHTML = listHtml;

    var rows = C.comboCourseRows(SYMBOLS, ids);
    var courseHtml = '';
    for (var r = 0; r < rows.length; r++) {
      courseHtml += '<li><b>' + esc(rows[r].label) + '</b><span>' + esc(rows[r].text) + '</span></li>';
    }
    $('comboCourse').innerHTML = courseHtml;

    var conflicts = C.comboConflicts(SYMBOLS, ids);
    var cbox = $('comboConflicts');
    if (conflicts.length) {
      var ch = '';
      for (var c = 0; c < conflicts.length; c++) ch += '<p>⚠ ' + esc(conflicts[c]) + '</p>';
      cbox.innerHTML = ch;
      cbox.hidden = false;
    } else {
      cbox.innerHTML = '';
      cbox.hidden = true;
    }

    var favId = 'combo:' + ids.join('+');
    var saved = C.hasFav(state, favId);
    $('comboFavBtn').textContent = saved ? '★ 저장됨' : '☆ 조합 즐겨찾기';
    $('comboFavBtn').setAttribute('aria-pressed', saved ? 'true' : 'false');
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 얼룩 처방
     ══════════════════════════════════════════════════════════ */
  function renderStainGroups() {
    var counts = C.stainCounts(STAINS);
    var html = '';
    for (var i = 0; i < C.STAIN_GROUPS.length; i++) {
      var g = C.STAIN_GROUPS[i];
      html += '<button type="button" class="chip' + (ui.stainGroup === g ? ' is-active' : '') + '" data-group="' + esc(g) + '" aria-pressed="' + (ui.stainGroup === g ? 'true' : 'false') + '">'
        + esc(C.stainGroupLabel(g)) + ' <b>' + esc(String(counts[g] || 0)) + '</b></button>';
    }
    $('stainGroups').innerHTML = html;
  }

  function renderFabricRow() {
    var html = '';
    for (var i = 0; i < FABRICS.length; i++) {
      var f = FABRICS[i];
      var on = ui.fabric === f.id;
      html += '<button type="button" class="fbtn' + (on ? ' is-active' : '') + '" data-fabric="' + esc(f.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(f.note || f.label) + '">'
        + '<em aria-hidden="true">' + esc(f.emoji || '') + '</em><span>' + esc(f.label) + '</span></button>';
    }
    $('fabricRow').innerHTML = html;
    var cur = null;
    for (var j = 0; j < FABRICS.length; j++) if (FABRICS[j].id === ui.fabric) cur = FABRICS[j];
    $('fabricNote').textContent = cur ? (cur.emoji + ' ' + cur.label + ' — ' + cur.note) : '';
  }

  function renderStainGrid() {
    var list = C.searchStains(STAINS, ui.stainQuery, ui.stainGroup);
    $('stainShown').textContent = String(list.length);
    var box = $('stainGrid');
    var empty = $('stainEmpty');
    if (!list.length) {
      box.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var on = ui.activeStain === s.id;
      html += '<button type="button" class="stbtn' + (on ? ' is-active' : '') + '" data-stain="' + esc(s.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
        + '<em aria-hidden="true">' + esc(s.emoji || '') + '</em><span>' + esc(s.name) + '</span></button>';
    }
    box.innerHTML = html;
  }

  function currentRx() {
    if (!ui.activeStain) return null;
    var stain = C.findStain(STAINS, ui.activeStain);
    if (!stain) return null;
    return { stain: stain, rx: C.getRx(stain, ui.fabric) };
  }

  function renderRx() {
    var cur = currentRx();
    var card = $('rxCard');
    var empty = $('rxEmpty');
    if (!cur || !cur.rx) {
      card.hidden = true;
      empty.hidden = false;
      return;
    }
    var rx = cur.rx;
    card.hidden = false;
    empty.hidden = true;

    $('rxKicker').textContent = C.stainGroupLabel(rx.group) + ' · ' + rx.fabricLabel + ' 처방';
    $('rxTitle').textContent = rx.emoji + ' ' + rx.name;
    $('rxTemp').textContent = '🌡 ' + rx.temp;
    $('rxGolden').textContent = rx.golden;

    var neverHtml = '';
    for (var i = 0; i < rx.never.length; i++) neverHtml += '<li>' + esc(rx.never[i]) + '</li>';
    $('rxNever').innerHTML = neverHtml;

    var stepsHtml = '';
    for (var j = 0; j < rx.steps.length; j++) stepsHtml += '<li>' + esc(rx.steps[j]) + '</li>';
    $('rxSteps').innerHTML = stepsHtml;

    $('rxTempNote').textContent = '권장 물 온도는 ' + rx.fabricLabel + ' 기준이에요. 옷 라벨의 물세탁 기호가 더 낮은 온도를 말하면 그쪽을 따르세요.';

    var key = C.rxKey(rx.stainId, rx.fabric);
    var saved = C.hasFav(state, key);
    $('rxFavBtn').textContent = saved ? '★ 저장됨' : '☆ 즐겨찾기';
    $('rxFavBtn').setAttribute('aria-pressed', saved ? 'true' : 'false');
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 세제량 계산
     ══════════════════════════════════════════════════════════ */
  var DEFAULT_CAPS = [8, 9, 10, 12, 14, 16, 17, 21, 24];

  function fillCapSelect(capKg) {
    var opts = DEFAULT_CAPS.slice();
    if (opts.indexOf(capKg) < 0) opts.push(capKg);
    opts.sort(function (a, b) { return a - b; });
    var html = '';
    for (var i = 0; i < opts.length; i++) {
      html += '<option value="' + esc(String(opts[i])) + '">' + esc(String(opts[i]) + 'kg') + '</option>';
    }
    $('capKg').innerHTML = html;
    $('capKg').value = String(capKg);
  }

  function buildLoadChips() {
    var vals = [2, 4, 6, 8, 10];
    var html = '';
    for (var i = 0; i < vals.length; i++) {
      html += '<button type="button" class="lchip" data-load="' + vals[i] + '">' + vals[i] + 'kg</button>';
    }
    $('loadChips').innerHTML = html;
  }
  function renderDose() {
    var c = state.calc;
    fillCapSelect(c.capKg);
    var loadEl = $('loadKg');
    if (document.activeElement !== loadEl) loadEl.value = String(c.loadKg);

    var mBtns = document.querySelectorAll('#machineSeg .seg-btn[data-machine]');
    for (var i = 0; i < mBtns.length; i++) {
      var onM = mBtns[i].getAttribute('data-machine') === c.machine;
      mBtns[i].classList.toggle('is-active', onM);
      mBtns[i].setAttribute('aria-pressed', onM ? 'true' : 'false');
    }
    var sBtns = document.querySelectorAll('#soilSeg .seg-btn[data-soil]');
    for (var j = 0; j < sBtns.length; j++) {
      var onS = Number(sBtns[j].getAttribute('data-soil')) === c.soil;
      sBtns[j].classList.toggle('is-active', onS);
      sBtns[j].setAttribute('aria-pressed', onS ? 'true' : 'false');
    }

    var d = C.calcDose(c);
    $('doseFill').textContent = '채움 ' + d.fillPct + '% · ' + d.fillLabel;
    $('doseDet').textContent = String(d.detergentMl);
    $('doseDetSub').textContent = '액체세제 기준 · 오염도 ' + C.DOSE.soilLabel[d.soil];
    $('doseSoft').textContent = String(d.softenerMl);
    $('doseWater').textContent = String(d.waterL);
    $('doseCapsule').textContent = String(d.capsuleCount);

    var warn = $('doseWarn');
    if (d.warnings.length) {
      warn.textContent = '⚠ ' + d.warnings.join(' ');
      warn.hidden = false;
    } else {
      warn.textContent = '';
      warn.hidden = true;
    }
    $('doseTip').textContent = d.tips.join(' ');
  }

  /* ══════════════════════════════════════════════════════════
     렌더 — 즐겨찾기
     ══════════════════════════════════════════════════════════ */
  function renderFavs() {
    var favs = state.favs || [];
    $('favCount').textContent = String(favs.length);
    var list = $('favList');
    var empty = $('favEmpty');
    if (!favs.length) {
      list.innerHTML = '';
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    var html = '';
    for (var i = 0; i < favs.length; i++) {
      var f = favs[i];
      var isCombo = f.type === 'combo';
      html += '<li class="fav-item' + (isCombo ? ' fav-item--combo' : '') + '" data-fav="' + esc(f.id) + '">'
        + '<div class="fav-main">'
        + '<span class="fav-type">' + (isCombo ? '조합 요약' : '얼룩 처방') + '</span>'
        + '<strong class="fav-label">' + esc(f.label) + '</strong>'
        + (f.added ? '<span class="fav-date">' + esc(f.added) + ' 저장</span>' : '')
        + '</div>'
        + '<div class="fav-actions">'
        + '<button type="button" class="fav-btn" data-fav-open="' + esc(f.id) + '">열기</button>'
        + '<button type="button" class="fav-btn" data-fav-copy="' + esc(f.id) + '">복사</button>'
        + '<button type="button" class="fav-btn fav-btn--del" data-fav-del="' + esc(f.id) + '" aria-label="' + esc(f.label + ' 즐겨찾기 삭제') + '">✕</button>'
        + '</div>'
        + '</li>';
    }
    list.innerHTML = html;
  }

  function renderAll() {
    renderTabs();
    renderSymCats();
    renderSymGrid();
    renderSymDetail();
    renderCombo();
    renderStainGroups();
    renderStainGrid();
    renderFabricRow();
    renderRx();
    renderDose();
    renderFavs();
  }

  /* ══════════════════════════════════════════════════════════
     동작 도우미
     ══════════════════════════════════════════════════════════ */
  function toggleComboSymbol(id) {
    var s = C.findSymbol(SYMBOLS, id);
    if (!s) return;
    var before = ui.combo.length;
    ui.combo = C.toggleSymbol(SYMBOL_IDS, ui.combo, id);
    renderSymGrid();
    renderSymDetail();
    renderCombo();
    if (ui.combo.length > before) toast('＋ ' + s.name + ' 조합에 담았어요');
    else toast(s.name + ' 조합에서 뺐어요');
  }

  function openStain(id) {
    ui.activeStain = id;
    renderStainGrid();
    renderRx();
    reveal($('rxCard'));
  }

  function openFavorite(id) {
    var f = C.findFav(state, id);
    if (!f) return;
    if (f.type === 'stain') {
      ui.tab = 'stain';
      ui.stainGroup = 'all';
      ui.stainQuery = '';
      ui.activeStain = f.stain;
      ui.fabric = f.fabric || 'cotton';
      if ($('stainQuery')) $('stainQuery').value = '';
      renderAll();
      reveal($('rxCard'));
    } else {
      ui.tab = 'symbol';
      ui.symCat = 'all';
      ui.symQuery = '';
      if ($('symQuery')) $('symQuery').value = '';
      ui.combo = (f.symbols || []).slice();
      renderAll();
      reveal($('comboCard'));
    }
  }

  function favText(f) {
    if (!f) return '';
    if (f.type === 'stain') {
      var stain = C.findStain(STAINS, f.stain);
      var rx = stain ? C.getRx(stain, f.fabric) : null;
      return rx ? C.rxText(rx) : '';
    }
    return C.comboText(SYMBOLS, f.symbols || []);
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

    /* 기호 분류 */
    $('symCats').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip[data-cat]');
      if (!btn) return;
      ui.symCat = btn.getAttribute('data-cat');
      renderSymCats();
      renderSymGrid();
      renderSymDetail();
    });

    /* 기호 검색 */
    $('symQuery').addEventListener('input', function () {
      ui.symQuery = this.value;
      renderSymGrid();
    });

    /* 기호 그리드: 열기 / 조합 담기 */
    $('symGrid').addEventListener('click', function (e) {
      var plus = e.target.closest('[data-plus]');
      if (plus) { toggleComboSymbol(plus.getAttribute('data-plus')); return; }
      var open = e.target.closest('[data-open]');
      if (!open) return;
      ui.activeSym = open.getAttribute('data-open');
      renderSymGrid();
      renderSymDetail();
      reveal($('symDetail'));
    });

    /* 상세의 조합 담기 */
    $('symDetailAdd').addEventListener('click', function () {
      if (ui.activeSym) toggleComboSymbol(ui.activeSym);
    });

    /* 조합 비우기 · 칩 빼기 · 복사 · 즐겨찾기 */
    $('comboClear').addEventListener('click', function () {
      if (!ui.combo.length) return;
      ui.combo = [];
      renderSymGrid();
      renderSymDetail();
      renderCombo();
      toast('조합을 비웠어요');
    });
    $('comboChips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-remove]');
      if (!btn) return;
      toggleComboSymbol(btn.getAttribute('data-remove'));
    });
    $('comboCopyBtn').addEventListener('click', function () {
      var text = C.comboText(SYMBOLS, ui.combo);
      copyText(text).then(function (ok) {
        toast(ok ? '복사 완료 — 카톡에 붙여넣기 하세요' : '복사가 안 되면 요약을 길게 눌러 직접 복사하세요');
      });
    });
    $('comboFavBtn').addEventListener('click', function () {
      var fav = C.makeComboFav(SYMBOLS, ui.combo, todayISO());
      if (!fav) { toast('먼저 기호를 조합에 담아 주세요'); return; }
      var res = C.toggleFav(state, fav);
      state = res.state;
      saveState();
      renderCombo();
      renderFavs();
      toast(res.added ? '★ 조합 즐겨찾기에 저장했어요' : '조합 즐겨찾기에서 뺐어요');
    });

    /* 얼룩 분류 · 검색 · 선택 · 소재 */
    $('stainGroups').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip[data-group]');
      if (!btn) return;
      ui.stainGroup = btn.getAttribute('data-group');
      renderStainGroups();
      renderStainGrid();
    });
    $('stainQuery').addEventListener('input', function () {
      ui.stainQuery = this.value;
      renderStainGrid();
    });
    $('stainGrid').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-stain]');
      if (!btn) return;
      openStain(btn.getAttribute('data-stain'));
    });
    $('fabricRow').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-fabric]');
      if (!btn) return;
      ui.fabric = btn.getAttribute('data-fabric');
      renderFabricRow();
      renderRx();
    });

    /* 처방 복사 · 즐겨찾기 */
    $('rxCopyBtn').addEventListener('click', function () {
      var cur = currentRx();
      if (!cur) return;
      copyText(C.rxText(cur.rx)).then(function (ok) {
        toast(ok ? '복사 완료 — 카톡에 붙여넣기 하세요' : '복사가 안 되면 처방을 길게 눌러 직접 복사하세요');
      });
    });
    $('rxFavBtn').addEventListener('click', function () {
      var cur = currentRx();
      if (!cur) return;
      var fav = C.makeStainFav(cur.stain, ui.fabric, todayISO());
      if (!fav) return;
      var res = C.toggleFav(state, fav);
      state = res.state;
      saveState();
      renderRx();
      renderFavs();
      toast(res.added ? '★ ' + cur.rx.name + ' · ' + cur.rx.fabricLabel + ' 저장했어요' : '즐겨찾기에서 뺐어요');
    });

    /* 세제량 입력 */
    $('machineSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('.seg-btn[data-machine]');
      if (!btn) return;
      state = C.setCalc(state, { loadKg: state.calc.loadKg, capKg: state.calc.capKg, machine: btn.getAttribute('data-machine'), soil: state.calc.soil });
      saveState();
      renderDose();
    });
    $('soilSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('.seg-btn[data-soil]');
      if (!btn) return;
      state = C.setCalc(state, { loadKg: state.calc.loadKg, capKg: state.calc.capKg, machine: state.calc.machine, soil: Number(btn.getAttribute('data-soil')) });
      saveState();
      renderDose();
    });
    $('capKg').addEventListener('change', function () {
      state = C.setCalc(state, { loadKg: state.calc.loadKg, capKg: Number(this.value), machine: state.calc.machine, soil: state.calc.soil });
      saveState();
      renderDose();
    });
    $('loadKg').addEventListener('input', function () {
      state = C.setCalc(state, { loadKg: this.value, capKg: state.calc.capKg, machine: state.calc.machine, soil: state.calc.soil });
      saveState();
      renderDose();
    });
    $('loadKg').addEventListener('blur', function () {
      this.value = String(state.calc.loadKg);
    });
    $('loadChips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-load]');
      if (!btn) return;
      state = C.setCalc(state, { loadKg: Number(btn.getAttribute('data-load')), capKg: state.calc.capKg, machine: state.calc.machine, soil: state.calc.soil });
      saveState();
      renderDose();
    });
    $('doseCopyBtn').addEventListener('click', function () {
      var d = C.calcDose(state.calc);
      copyText(C.doseText(d)).then(function (ok) {
        toast(ok ? '복사 완료 — 카톡에 붙여넣기 하세요' : '복사가 안 되면 결과를 길게 눌러 직접 복사하세요');
      });
    });

    /* 즐겨찾기 목록 (위임) */
    $('favList').addEventListener('click', function (e) {
      var open = e.target.closest('[data-fav-open]');
      if (open) { openFavorite(open.getAttribute('data-fav-open')); return; }
      var copy = e.target.closest('[data-fav-copy]');
      if (copy) {
        var f1 = C.findFav(state, copy.getAttribute('data-fav-copy'));
        if (!f1) return;
        copyText(favText(f1)).then(function (ok) {
          toast(ok ? '복사 완료 — 카톡에 붙여넣기 하세요' : '복사가 안 되면 직접 복사하세요');
        });
        return;
      }
      var del = e.target.closest('[data-fav-del]');
      if (del) {
        var id = del.getAttribute('data-fav-del');
        var r = C.removeFav(state, id);
        if (!r.ok) return;
        state = r.state;
        saveState();
        renderRx();
        renderCombo();
        renderFavs();
        toast('즐겨찾기에서 뺐어요');
      }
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
      a.download = 'laundry-care-backup-' + todayISO() + '.json';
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
      var res = C.importPayload(String(reader.result || ''), VALID);
      input.value = '';
      if (!res) { toast('이 파일은 세탁 기호·얼룩 처방 백업 파일이 아니에요'); return; }
      askConfirm('JSON 가져오기',
        '지금 즐겨찾기를 백업 파일의 내용으로 덮어씁니다. (즐겨찾기 ' + res.favs.length + '개 · 세제량 설정 포함) 계속할까요?',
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
    askConfirm('전체 초기화', '즐겨찾기와 세제량 계산 설정을 모두 지우고 처음 상태로 돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = C.emptyState();
      ui.tab = 'symbol';
      ui.symCat = 'all';
      ui.symQuery = '';
      ui.activeSym = null;
      ui.combo = [];
      ui.stainGroup = 'all';
      ui.stainQuery = '';
      ui.activeStain = null;
      ui.fabric = 'cotton';
      if ($('symQuery')) $('symQuery').value = '';
      if ($('stainQuery')) $('stainQuery').value = '';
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
    buildLoadChips();
    bindDialog();
    bindEvents();
    initTheme();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
