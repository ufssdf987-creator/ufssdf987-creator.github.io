/*!
 * app.js — 카페인 반감기·하루 섭취량 계산기 & 섭취 기록장 화면 (113호 /caffeine-calc/)
 * 계산은 calc.js(CaffeineCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.CAFFEINE_CALC_CONFIG || {};
  var SC = window.CaffeineCalc;
  if (!SC) return;

  var KEY = CFG.storageKey || 'caffeineCalc.v1';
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
  function nowHM() { return SC.kstHM(Date.now()); }
  function fmtHalf(h) { return String(Math.round(Number(h) * 10) / 10); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return SC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return SC.defaultState();
  }

  var state = loadState();
  var ui = { lastLimit: SC.ADULT_LIMIT };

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

  function drinkById(id) {
    for (var i = 0; i < SC.DRINKS.length; i++) if (SC.DRINKS[i].id === id) return SC.DRINKS[i];
    return null;
  }

  /* ══════════════════════════════════════════════════════════
   * 1) 하루 카페인 권장량 계산기
   * ══════════════════════════════════════════════════════════ */
  function currentLimit() {
    var raw = state.mode === 'youth' ? $('weightKg').value : state.weightKg;
    var lim = SC.limitFor(state.mode, raw);
    if (lim.ok) ui.lastLimit = lim.limitMg;
    return lim;
  }

  function renderLimit() {
    clearErrs(['weightErr']);
    $('weightBox').hidden = state.mode !== 'youth';
    var lim = currentLimit();
    var limitMg = lim.ok ? lim.limitMg : ui.lastLimit;

    if (!lim.ok) {
      if (lim.field === 'weight') showErr('weightErr', lim.error);
      $('limitLabel').textContent = lim.field === 'weight' ? '체중을 확인해 주세요' : '오늘의 최대 권장량';
      $('limitBig').textContent = '—';
      $('limitUnit').textContent = '';
      $('limitMeta').textContent = '';
    } else {
      $('limitLabel').textContent = '오늘의 최대 권장량 · ' + lim.label;
      $('limitBig').textContent = String(lim.limitMg);
      $('limitUnit').textContent = 'mg';
      $('limitMeta').textContent = lim.meta;
    }

    var s = SC.todaySummary(state.records, todayKey(), limitMg);
    var wrap = $('intakeBarWrap');
    wrap.setAttribute('data-level', lim.ok ? s.level : 'none');
    $('barLeft').textContent = '오늘 마신 카페인' + (s.count ? ' ' + s.count + '잔' : '');
    $('barRight').textContent = s.sum + ' / ' + limitMg + 'mg';
    var pct = Math.max(0, Math.min(100, s.percent));
    $('intakeFill').style.width = (s.level === 'none' ? 0 : pct) + '%';
    var bar = $('intakeBar');
    bar.setAttribute('aria-valuemax', String(limitMg));
    bar.setAttribute('aria-valuenow', String(s.sum));
    bar.setAttribute('aria-valuetext', '오늘 ' + s.sum + 'mg / 권장 ' + limitMg + 'mg');

    var status;
    if (!lim.ok) {
      status = '체중을 10~150kg 사이 정수로 넣으면 한도를 계산해 드려요.';
    } else if (s.level === 'none') {
      status = '아직 오늘 마신 카페인 기록이 없어요. 아래 기록장에서 음료를 눌러 추가해 보세요.';
    } else if (s.level === 'over') {
      status = '권장량 초과! ' + s.over + 'mg 더 마셨어요 (권장량의 ' + s.percent + '%)';
    } else if (s.level === 'near') {
      status = '권장량의 ' + s.percent + '% · 남은 양 ' + s.remaining + 'mg — 권장량에 가까워지고 있어요';
    } else {
      status = '권장량의 ' + s.percent + '% · 남은 양 ' + s.remaining + 'mg';
    }
    $('intakeStatus').textContent = status;
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 반감기 · 취침 잔류량 · 신호등 · 24시간 곡선
   * ══════════════════════════════════════════════════════════ */
  function renderResid() {
    clearErrs(['bedErr']);
    var today = todayKey();
    var bed = $('bedHM').value;
    var res = SC.residualAtBed(state.records, today, bed, state.halfLifeH);
    if (!res.ok) {
      showErr('bedErr', res.error);
      $('residLabel').textContent = '목표 취침 시각을 확인해 주세요';
      $('residBig').textContent = '—';
      $('residUnit').textContent = '';
      $('residMeta').textContent = '';
      $('residLines').textContent = '';
      return null;
    }
    var untilBed = SC.minutesUntil(nowHM(), res.bed);
    $('residLabel').textContent = res.bed + ' 취침 시 체내에 남는 카페인';
    $('residBig').textContent = SC.fmtMg1(res.residual);
    $('residUnit').textContent = 'mg';
    $('residMeta').textContent = '오늘 기록 ' + res.count + '잔 · 반감기 ' + fmtHalf(res.halfLifeH) +
      '시간 기준 · 지금 ' + nowHM() + ' → 취침 ' + res.bed + '까지 ' + SC.fmtDur(untilBed);

    var lines;
    if (!res.count) {
      lines = '오늘 날짜로 기록한 음료가 없어 계산할 잔류량이 없어요. 아래 ‘오늘 섭취 기록장’에서 음료를 추가해 보세요.';
    } else {
      var parts = res.items.slice(0, 4).map(function (it) {
        return it.name + ' ' + it.mg + 'mg(' + it.time + ') → 약 ' + SC.fmtMg1(it.left) + 'mg';
      });
      lines = parts.join(' · ');
      if (res.items.length > 4) lines += ' 외 ' + (res.items.length - 4) + '잔';
    }
    $('residLines').textContent = lines;
    return res;
  }

  function renderSignal() {
    var box = $('signalBox');
    var bed = $('bedHM').value;
    var lim = currentLimit();
    var limitMg = lim.ok ? lim.limitMg : ui.lastLimit;
    var sig = SC.signal(state.records, todayKey(), bed, state.halfLifeH, nowHM(), limitMg, SC.REF_CUP_MG);
    if (!sig.ok) {
      box.setAttribute('data-level', 'off');
      $('signalLight').textContent = '⚪';
      $('signalTitle').textContent = '목표 취침 시각을 확인해 주세요';
      $('signalText').textContent = '';
      return;
    }
    box.setAttribute('data-level', sig.level);
    $('signalLight').textContent = sig.level === 'red' ? '🔴' : (sig.level === 'yellow' ? '🟡' : '🟢');
    $('signalTitle').textContent = sig.title;
    $('signalText').textContent = sig.text;
  }

  function niceMax(v) {
    if (!(v > 0)) return 100;
    var base = Math.max(50, v * 1.1);
    var cands = [50, 100, 150, 200, 250, 300, 350, 400, 500, 600, 700, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000];
    for (var i = 0; i < cands.length; i++) if (cands[i] >= base) return cands[i];
    return Math.ceil(base / 500) * 500;
  }

  function renderChart(res) {
    var svg = $('curveChart');
    if (!svg) return;
    var W = 322, LEFT = 34, RIGHT = 314, TOP = 22, BOTTOM = 152;
    var plotW = RIGHT - LEFT, plotH = BOTTOM - TOP;
    var bedMin = SC.parseHM($('bedHM').value);
    if (bedMin === null || !res || !res.ok) {
      svg.innerHTML = '<text class="curve-empty" x="161" y="92">목표 취침 시각을 확인해 주세요</text>';
      svg.setAttribute('aria-label', '취침 시각을 확인하면 24시간 잔류 곡선이 그려집니다');
      return;
    }
    var samples = SC.curveSamples(state.records, todayKey(), res.bed, res.halfLifeH, SC.CURVE_STEP_MIN);
    if (!samples) return;
    if ($('curveTitle')) $('curveTitle').textContent = res.bed + ' 취침까지 24시간 잔류 곡선';
    var maxV = 0;
    for (var i = 0; i < samples.length; i++) if (samples[i].value > maxV) maxV = samples[i].value;
    if (res.residual > maxV) maxV = res.residual;
    var ymax = niceMax(maxV);
    var out = [];
    var xOf = function (tau) { return LEFT + (1 - tau / SC.DAY_MIN) * plotW; };
    var yOf = function (v) { return BOTTOM - (Math.min(v, ymax) / ymax) * plotH; };

    /* 가로 격자 + y 라벨 */
    var gridVals = [ymax, ymax / 2, 0];
    for (var g = 0; g < gridVals.length; g++) {
      var gy = yOf(gridVals[g]);
      out.push('<line class="curve-grid' + (g === 2 ? ' is-base' : '') + '" x1="' + LEFT + '" y1="' + gy.toFixed(1) + '" x2="' + RIGHT + '" y2="' + gy.toFixed(1) + '"></line>');
      out.push('<text class="curve-ylabel" x="' + (LEFT - 5) + '" y="' + (gy + 3).toFixed(1) + '">' + Math.round(gridVals[g]) + (g === 0 ? 'mg' : '') + '</text>');
    }

    /* x축 시각 라벨 (취침 시각 기준 6시간 간격 5개) */
    for (var t = 0; t <= 4; t++) {
      var tau = SC.DAY_MIN - t * 360;
      var tx = xOf(tau);
      var clock = SC.fmtHM(bedMin - tau);
      var anchor = t === 4 ? 'end' : 'middle';
      out.push('<line class="curve-tick" x1="' + tx.toFixed(1) + '" y1="' + BOTTOM + '" x2="' + tx.toFixed(1) + '" y2="' + (BOTTOM + 4) + '"></line>');
      out.push('<text class="curve-xlabel" x="' + tx.toFixed(1) + '" y="' + (BOTTOM + 16) + '" text-anchor="' + anchor + '">' + esc(clock) + '</text>');
    }

    if (res.count > 0) {
      /* 영역 + 선 */
      var linePts = [];
      for (var s = 0; s < samples.length; s++) {
        linePts.push(xOf(samples[s].tauMin).toFixed(1) + ',' + yOf(samples[s].value).toFixed(1));
      }
      var x0 = xOf(SC.DAY_MIN).toFixed(1), x1 = xOf(0).toFixed(1);
      out.push('<path class="curve-area" d="M' + x0 + ',' + BOTTOM + ' L' + linePts.join(' L') + ' L' + x1 + ',' + BOTTOM + ' Z"></path>');
      out.push('<polyline class="curve-line" points="' + linePts.join(' ') + '"></polyline>');

      /* 기록 지점 점 */
      var recs = SC.todayRecords(state.records, todayKey());
      var deltas = recs.map(function (r) { return ((bedMin - SC.parseHM(r.time)) % SC.DAY_MIN + SC.DAY_MIN) % SC.DAY_MIN; });
      for (var k = 0; k < recs.length; k++) {
        var dk = deltas[k];
        var valAfter = 0;
        for (var j = 0; j < recs.length; j++) if (deltas[j] >= dk) valAfter += SC.decay(recs[j].mg, deltas[j] - dk, res.halfLifeH);
        out.push('<circle class="curve-rec" cx="' + xOf(dk).toFixed(1) + '" cy="' + yOf(valAfter).toFixed(1) + '" r="2.6"></circle>');
      }
    } else {
      out.push('<text class="curve-empty" x="' + ((LEFT + RIGHT) / 2) + '" y="' + (TOP + 56) + '">오늘 섭취 기록을 추가하면</text>');
      out.push('<text class="curve-empty" x="' + ((LEFT + RIGHT) / 2) + '" y="' + (TOP + 72) + '">24시간 곡선이 그려져요</text>');
    }

    /* 지금 표시 */
    var nowMin = SC.parseHM(nowHM());
    if (nowMin === null) nowMin = 0;
    var dNow = ((bedMin - nowMin) % SC.DAY_MIN + SC.DAY_MIN) % SC.DAY_MIN;
    var xNow = xOf(dNow);
    out.push('<line class="curve-now" x1="' + xNow.toFixed(1) + '" y1="' + TOP + '" x2="' + xNow.toFixed(1) + '" y2="' + BOTTOM + '"></line>');
    var nowAnchor = xNow > RIGHT - 14 ? 'end' : (xNow < LEFT + 14 ? 'start' : 'middle');
    var nowLabelX = xNow > RIGHT - 14 ? (xNow - 2) : (xNow < LEFT + 14 ? (xNow + 2) : xNow);
    out.push('<text class="curve-nowlabel" x="' + nowLabelX.toFixed(1) + '" y="' + (TOP - 7) + '" text-anchor="' + nowAnchor + '">지금</text>');

    /* 취침 표시 */
    out.push('<line class="curve-bed" x1="' + RIGHT + '" y1="' + TOP + '" x2="' + RIGHT + '" y2="' + BOTTOM + '"></line>');
    out.push('<text class="curve-bedlabel" x="' + (RIGHT - 2) + '" y="' + (TOP + 11) + '" text-anchor="end">' + esc(res.bed) + ' 취침</text>');
    var by = yOf(res.residual);
    out.push('<circle class="curve-dot" cx="' + RIGHT + '" cy="' + by.toFixed(1) + '" r="3.2"></circle>');
    if (res.count > 0) {
      var vy = Math.max(TOP + 22, by - 7);
      out.push('<text class="curve-val" x="' + (RIGHT - 6) + '" y="' + vy.toFixed(1) + '" text-anchor="end">' + esc(SC.fmtMg1(res.residual)) + 'mg</text>');
    }

    svg.innerHTML = out.join('');
    var aria = res.count > 0
      ? (res.bed + ' 취침까지 24시간 카페인 잔류 곡선. 지금 ' + nowHM() + ', 취침 시 약 ' + SC.fmtMg1(res.residual) + 'mg, 오늘 기록 ' + res.count + '잔')
      : (res.bed + ' 취침까지 24시간 카페인 잔류 곡선. 오늘 기록 없음');
    svg.setAttribute('aria-label', aria);
  }

  function renderSim() {
    var res = renderResid();
    renderSignal();
    renderChart(res);
  }

  /* ══════════════════════════════════════════════════════════
   * 3) 오늘 섭취 기록장
   * ══════════════════════════════════════════════════════════ */
  function renderDrinks() {
    var box = $('drinkGrid');
    if (!box) return;
    box.innerHTML = SC.DRINKS.map(function (d) {
      return '<button type="button" class="drink-btn" data-drink="' + esc(d.id) + '" aria-label="' + esc(d.name + ' ' + d.mg + 'mg 추가') + '">' +
        '<span class="drink-emoji" aria-hidden="true">' + d.emoji + '</span>' +
        '<span class="drink-name">' + esc(d.name) + '</span>' +
        '<span class="drink-mg">' + d.mg + '<small>mg</small></span>' +
        '</button>';
    }).join('');
  }

  function renderBedQuick() {
    var box = $('bedQuick');
    if (!box) return;
    box.innerHTML = ['22:00', '23:00', '23:30', '00:00'].map(function (hm) {
      return '<button type="button" class="chip-btn" data-hm="' + hm + '">' + hm + '</button>';
    }).join('');
  }
  function syncBedQuick() {
    var box = $('bedQuick');
    if (!box) return;
    var cur = $('bedHM').value;
    Array.prototype.forEach.call(box.querySelectorAll('[data-hm]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-hm') === cur ? 'true' : 'false');
    });
  }

  function renderList() {
    var recs = SC.sortRecordsDesc(state.records);
    var todayN = SC.todayRecords(state.records, todayKey()).length;
    $('listSummary').textContent = recs.length
      ? ('전체 ' + recs.length + '개 · 오늘 ' + todayN + '개 · 최신순')
      : '전체 0개';
    var empty = recs.length === 0;
    $('recEmpty').hidden = !empty;
    $('recList').hidden = empty;
    if (empty) { $('recList').innerHTML = ''; return; }

    $('recList').innerHTML = recs.map(function (r) {
      return '<li class="record-item" data-id="' + esc(r.id) + '">' +
        '<div class="rec-top">' +
          '<span class="rec-name">' + esc(r.name) + '</span>' +
          '<span class="rec-mg">' + r.mg + 'mg</span>' +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(r.date + ' ' + r.time + ' ' + r.name) + ' 기록 삭제">✕ 삭제</button>' +
        '</div>' +
        '<p class="rec-when">' + esc(r.date) + ' (' + esc(SC.weekdayOf(r.date)) + ') ' + esc(r.time) + '</p>' +
        '</li>';
    }).join('');
  }

  function renderAll() {
    renderLimit();
    renderSim();
    renderList();
  }

  /* ── 추가 · 삭제 ─────────────────────────────────────────── */
  function addDrinkNow(id) {
    var d = drinkById(id);
    if (!d) return;
    var now = Date.now();
    var tk = todayKey();
    var built = SC.buildRecord({ date: tk, time: SC.kstHM(now), name: d.name, mg: d.mg }, now, tk, state.records);
    if (!built.ok) { toast(built.error); return; }
    state.records = SC.addRecord(state.records, built.item);
    saveState();
    renderAll();
    toast(d.emoji + ' ' + d.name + ' ' + d.mg + 'mg을 ' + built.item.time + '에 추가했어요');
  }

  function addFromForm() {
    clearErrs(['recDateErr', 'recTimeErr', 'recMgErr']);
    var now = Date.now();
    var tk = todayKey();
    var input = { date: $('recDate').value, time: $('recTime').value, name: $('recName').value, mg: $('recMg').value };
    var built = SC.buildRecord(input, now, tk, state.records);
    if (!built.ok) {
      if (built.field === 'date') showErr('recDateErr', built.error);
      else if (built.field === 'time') showErr('recTimeErr', built.error);
      else if (built.field === 'mg') showErr('recMgErr', built.error);
      toast(built.error);
      return;
    }
    state.records = SC.addRecord(state.records, built.item);
    saveState();
    $('recName').value = '';
    $('recMg').value = '';
    $('recTime').value = SC.kstHM(Date.now());
    renderAll();
    toast('‘' + built.item.name + '’ ' + built.item.mg + 'mg을 ' + built.item.time + ' 기록에 추가했어요');
  }

  function deleteById(id) {
    var r = SC.findRecord(state.records, id);
    if (!r) return;
    askConfirm('이 섭취 기록을 지울까요?\n' + r.date + ' (' + SC.weekdayOf(r.date) + ') ' + r.time + ' · ' + r.name + ' ' + r.mg + 'mg', '삭제', function () {
      state.records = SC.deleteRecord(state.records, id);
      saveState();
      renderAll();
      toast('섭취 기록을 지웠어요');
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
    paintPressed($('modeSeg'), 'data-mode', state.mode);
    $('weightKg').value = String(state.weightKg);
    $('weightBox').hidden = state.mode !== 'youth';
    paintPressed($('halfSeg'), 'data-half', String(state.halfLifeH));
    $('bedHM').value = state.bed;
    syncBedQuick();
  }

  function setMode(mode) {
    if (!SC.modeInfo(mode)) return;
    state.mode = mode;
    saveState();
    paintPressed($('modeSeg'), 'data-mode', mode);
    if (mode === 'youth') $('weightKg').value = String(state.weightKg);
    $('weightBox').hidden = mode !== 'youth';
    clearErrs(['weightErr']);
    renderLimit();
    renderSignal();
  }

  function setHalf(h) {
    var v = SC.validateHalfLife(h);
    if (!v.ok) return;
    state.halfLifeH = v.value;
    saveState();
    paintPressed($('halfSeg'), 'data-half', String(state.halfLifeH));
    renderSim();
  }

  function setBed(hm) {
    $('bedHM').value = hm;
    var res = SC.residualAtBed(state.records, todayKey(), hm, state.halfLifeH);
    if (res.ok) { state.bed = res.bed; saveState(); }
    syncBedQuick();
    renderSim();
  }

  /* ── 이벤트 ─────────────────────────────────────────────── */
  function bindEvents() {
    /* 대상 선택 */
    $('modeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-mode]');
      if (b) setMode(b.getAttribute('data-mode'));
    });
    $('weightKg').addEventListener('input', function () {
      var w = SC.validateWeight($('weightKg').value);
      if (w.ok) { state.weightKg = w.value; saveState(); }
      renderLimit();
      renderSignal();
    });
    $('weightKg').addEventListener('change', function () {
      var w = SC.validateWeight($('weightKg').value);
      if (w.ok) { state.weightKg = w.value; saveState(); }
      renderLimit();
      renderSignal();
    });

    /* 반감기 */
    $('halfSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-half]');
      if (b) setHalf(b.getAttribute('data-half'));
    });

    /* 취침 시각 */
    $('bedHM').addEventListener('input', function () { setBed($('bedHM').value); });
    $('bedHM').addEventListener('change', function () { setBed($('bedHM').value); });
    $('bedQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-hm]');
      if (b) setBed(b.getAttribute('data-hm'));
    });

    /* 음료 빠른 추가 */
    $('drinkGrid').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-drink]');
      if (b) addDrinkNow(b.getAttribute('data-drink'));
    });

    /* 직접 입력 */
    $('recAdd').addEventListener('click', addFromForm);
    ['recMg', 'recName'].forEach(function (id) {
      $(id).addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addFromForm(); }
      });
    });
    ['recDate', 'recTime', 'recMg'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (id === 'recDate') showErr('recDateErr', '');
        else if (id === 'recTime') showErr('recTimeErr', '');
        else showErr('recMgErr', '');
      });
    });

    /* 목록 삭제 */
    $('recList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (li) deleteById(li.getAttribute('data-id'));
    });

    /* 데이터 관리 */
    $('csvBtn').addEventListener('click', function () {
      download('caffeine-calc-log-' + todayKey() + '.csv', SC.toCsv(state.records), 'text/csv;charset=utf-8');
      toast('CSV 파일을 내려받았어요');
    });
    $('exportBtn').addEventListener('click', function () {
      download('caffeine-calc-backup-' + todayKey() + '.json', JSON.stringify(SC.toBackup(state), null, 2), 'application/json');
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
        toast('섭취 기록 ' + state.records.length + '개를 가져왔어요');
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('resetBtn').addEventListener('click', function () {
      askConfirm('저장한 섭취 기록 ' + state.records.length + '개와 설정을 모두 지울까요?\n되돌릴 수 없어요.', '전체 초기화', function () {
        state = SC.defaultState();
        saveState();
        syncInputs();
        renderAll();
        toast('모든 섭취 기록을 지웠어요');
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
    $('recTime').value = nowHM();
    $('recMg').value = '';
    $('recName').value = '';

    syncInputs();
    renderDrinks();
    renderBedQuick();
    bindConfirm();
    bindEvents();
    initTheme();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
