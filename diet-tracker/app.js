/*!
 * app.js — 다이어트 캘린더·목표일 계산기 화면 (87호 /diet-tracker/)
 * 계산은 calc.js(DietCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.DIET_TRACKER_CONFIG || {};
  var DC = window.DietCalc;
  if (!DC) return;

  var KEY = CFG.storageKey || 'dietTracker.v1';
  var $ = function (id) { return document.getElementById(id); };

  /* ── 날짜 도우미 ─────────────────────────────────────────── */
  function todayIso() { return DC.toIso(new Date()); }
  function shortDate(iso) { return iso ? iso.slice(5, 7) + '/' + iso.slice(8, 10) : ''; }
  function longDate(iso) {
    var d = DC.parseIso(iso);
    if (!d) return iso || '';
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + wd + ')';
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
      if (raw) return DC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return DC.defaultState();
  }

  var state = loadState();
  var today = todayIso();
  var nowDate = new Date();
  var ui = {
    selectedDate: today,
    calYear: nowDate.getFullYear(),
    calMonth: nowDate.getMonth(),
    range: 14,
    activeMeal: 'breakfast',
    exType: 'walk'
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

  function blankDay() {
    return { weightKg: null, meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, waterCups: 0, exercises: [], memo: '' };
  }
  function peekDay(iso) { return state.days[iso] || blankDay(); }
  function getDay(iso) {
    if (!state.days[iso]) state.days[iso] = blankDay();
    return state.days[iso];
  }

  /* 최근 기록 체중(오늘까지) 또는 프로필의 현재 체중 */
  function latestWeightInfo() {
    var lw = DC.latestWeight(state.days, todayIso());
    if (lw) return { kg: lw.kg, iso: lw.iso, fromLog: true };
    return { kg: state.profile.weightKg, iso: null, fromLog: false };
  }

  /* 계산에 쓰는 프로필: 현재 체중은 최신 기록 우선 */
  function calcProfile() {
    var p = {};
    for (var k in state.profile) p[k] = state.profile[k];
    p.weightKg = latestWeightInfo().kg;
    return p;
  }

  function computePlan() {
    var p = calcProfile();
    var eff = DC.effectiveTarget(p);
    var proj = DC.projectGoal({
      currentKg: p.weightKg, goalKg: p.goalWeightKg,
      tdee: eff.tdee, targetKcal: eff.targetKcal, todayIso: todayIso()
    });
    var warns = DC.warningsOf(p, eff);
    return { p: p, bmr: eff.bmr, tdee: eff.tdee, targetKcal: eff.targetKcal, source: eff.source, mode: eff.mode, minKcal: eff.minKcal, proj: proj, warns: warns };
  }

  /* ── 경고 문구 ───────────────────────────────────────────── */
  function warnText(code) {
    switch (code) {
      case 'lowCalorie': return '하루 목표 칼로리가 권장 최소(남 1,500 · 여 1,200 kcal)보다 낮아요.';
      case 'belowBmr': return '목표 칼로리가 기초대사량(BMR)보다 낮아요. 근손실·요요 위험이 커요.';
      case 'tooFast': return '주 1kg 넘는 감량 속도는 권장하지 않아요 (주 0.5~0.7kg 권장).';
      case 'noDeficit': return '목표 칼로리가 활동대사량(TDEE) 이상이라 이대로는 감량이 되지 않아요.';
      case 'noSurplus': return '목표 칼로리가 활동대사량(TDEE) 이하라 증량이 되지 않아요.';
      default: return code;
    }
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
     상단 요약
     ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var plan = computePlan();
    var lw = latestWeightInfo();

    $('sumWeight').textContent = DC.fmt1(lw.kg);
    $('sumWeightSub').textContent = lw.fromLog ? ('최근 기록 ' + shortDate(lw.iso)) : '목표 설정의 현재 체중';

    var proj = plan.proj;
    if (proj.reached) {
      $('sumRemain').textContent = '0.0';
      $('sumRemainSub').textContent = '목표 체중 도달!';
    } else if (proj.remainingKg > 0) {
      $('sumRemain').textContent = DC.fmt1(proj.remainingKg);
      $('sumRemainSub').textContent = '목표 ' + DC.fmt1(state.profile.goalWeightKg) + ' kg';
    } else {
      $('sumRemain').textContent = DC.fmt1(-proj.remainingKg);
      $('sumRemainSub').textContent = '목표 ' + DC.fmt1(state.profile.goalWeightKg) + ' kg 증량';
    }

    if (proj.reached) {
      $('sumDday').textContent = '달성!';
      $('sumDdaySub').textContent = '목표 체중에 도달했어요';
    } else if (!proj.reachable) {
      $('sumDday').textContent = '—';
      $('sumDdaySub').textContent = proj.direction === 'lose' ? '목표 칼로리를 TDEE보다 낮춰 주세요' : '목표 칼로리를 TDEE보다 높여 주세요';
    } else {
      $('sumDday').textContent = 'D-' + proj.days;
      $('sumDdaySub').textContent = proj.goalDate + ' 예상';
    }

    var banner = $('warnBanner');
    if (plan.warns.length) {
      banner.hidden = false;
      banner.textContent = '⚠️ ' + plan.warns.map(warnText).join(' ');
    } else {
      banner.hidden = true;
      banner.textContent = '';
    }
  }

  /* ══════════════════════════════════════════════════════════
     오늘 기록
     ══════════════════════════════════════════════════════════ */
  function prevWeightBefore(iso) {
    var keys = Object.keys(state.days).filter(function (k) { return k < iso && state.days[k] && state.days[k].weightKg > 0; }).sort();
    if (!keys.length) return null;
    var k = keys[keys.length - 1];
    return { iso: k, kg: state.days[k].weightKg };
  }

  function updateWeightDelta() {
    var day = peekDay(ui.selectedDate);
    var out = $('weightDelta');
    if (!day.weightKg) { out.textContent = ''; return; }
    var prev = prevWeightBefore(ui.selectedDate);
    if (!prev) { out.textContent = '첫 체중 기록'; return; }
    var diff = DC.round1(day.weightKg - prev.kg);
    out.textContent = '이전 기록 ' + shortDate(prev.iso) + ' ' + DC.fmt1(prev.kg) + 'kg 대비 ' + DC.fmtSigned1(diff) + 'kg';
  }

  function renderWater() {
    var day = peekDay(ui.selectedDate);
    var w = latestWeightInfo().kg;
    var wg = DC.waterGoal(w);
    $('waterCups').textContent = String(day.waterCups);
    $('waterMl').textContent = DC.fmtNum(day.waterCups * DC.CUP_ML) + ' ml';
    $('waterGoalTxt').textContent = wg.cups ? ('목표 ' + wg.cups + '컵 · ' + DC.fmtNum(wg.ml) + ' ml') : '';
    var pct = wg.cups ? Math.min(100, Math.round(day.waterCups / wg.cups * 100)) : 0;
    $('waterBar').style.width = pct + '%';
  }

  function mealSum(day, meal) {
    var arr = day.meals[meal] || [], s = 0;
    for (var i = 0; i < arr.length; i++) s += DC.toNum(arr[i].kcal, 0);
    return Math.round(s);
  }

  function renderMealTabs() {
    var day = peekDay(ui.selectedDate);
    var html = '';
    DC.MEALS.forEach(function (m) {
      var act = ui.activeMeal === m;
      html += '<button type="button" role="tab" class="meal-tab' + (act ? ' is-active' : '') + '" data-meal="' + m + '" aria-selected="' + (act ? 'true' : 'false') + '">' +
        DC.MEAL_LABEL[m] + ' <b>' + DC.fmtNum(mealSum(day, m)) + '</b></button>';
    });
    $('mealTabs').innerHTML = html;
  }

  function renderMealList() {
    var day = peekDay(ui.selectedDate);
    var arr = day.meals[ui.activeMeal] || [];
    if (!arr.length) {
      $('mealList').innerHTML = '<li class="meal-empty">' + DC.MEAL_LABEL[ui.activeMeal] + ' 기록이 없어요 — 아래에서 추가하거나 프리셋을 눌러 보세요.</li>';
      return;
    }
    var html = '';
    arr.forEach(function (it, idx) {
      html += '<li class="meal-item">' +
        '<span class="mi-name">' + esc(it.name || '음식') + '</span>' +
        '<span class="mi-kcal">' + DC.fmtNum(it.kcal) + ' kcal</span>' +
        '<button type="button" class="mi-del" data-del-meal="' + idx + '" aria-label="' + esc(it.name || '음식') + ' 삭제">×</button>' +
        '</li>';
    });
    $('mealList').innerHTML = html;
  }

  function renderExTypes() {
    $('exTypes').innerHTML = DC.EXERCISE_ORDER.map(function (k) {
      var e = DC.EXERCISE[k];
      var act = ui.exType === k;
      return '<button type="button" class="chip chip--ex' + (act ? ' is-active' : '') + '" data-ex-type="' + k + '" aria-pressed="' + (act ? 'true' : 'false') + '">' + e.label + '</button>';
    }).join('');
  }

  function updateExEstimate() {
    var min = DC.toNum($('exMin').value, 0);
    var w = latestWeightInfo().kg;
    var ex = DC.EXERCISE[ui.exType] || DC.EXERCISE.other;
    var est = DC.exerciseKcal(ui.exType, min, w);
    $('exEstimate').textContent = min > 0
      ? (ex.label + ' ' + Math.round(min) + '분 ≈ ' + DC.fmtNum(est) + ' kcal · ' + DC.fmt1(w) + 'kg 기준 MET ' + ex.met + ' 참고값')
      : ('분을 넣으면 소모 kcal를 자동으로 계산해 둡니다 · ' + ex.label + ' MET ' + ex.met + ' (참고값)');
    $('exKcal').placeholder = min > 0 ? ('≈ ' + est) : 'kcal';
  }

  function renderExList() {
    var day = peekDay(ui.selectedDate);
    var arr = day.exercises || [];
    if (!arr.length) { $('exList').innerHTML = ''; return; }
    var html = '';
    arr.forEach(function (ex, idx) {
      var label = (DC.EXERCISE[ex.type] || DC.EXERCISE.other).label;
      html += '<li class="ex-item">' +
        '<span class="ex-type-tag">' + label + '</span>' +
        '<span class="mi-name">' + DC.fmtNum(ex.minutes) + '분</span>' +
        '<span class="ex-kcal">' + DC.fmtNum(ex.kcal) + ' kcal</span>' +
        '<button type="button" class="ex-del" data-del-ex="' + idx + '" aria-label="운동 삭제">×</button>' +
        '</li>';
    });
    $('exList').innerHTML = html;
  }

  function renderRecordStats() {
    var day = peekDay(ui.selectedDate);
    var t = DC.dayTotals(day);
    var plan = computePlan();
    var target = plan.targetKcal;
    $('intakeSum').textContent = DC.fmtNum(t.intakeKcal) + ' kcal';
    $('exSum').textContent = t.exerciseMin + '분 · ' + DC.fmtNum(t.exerciseKcal) + ' kcal';
    var rem = target - t.netKcal;
    $('daySummary').innerHTML =
      '섭취 <b>' + DC.fmtNum(t.intakeKcal) + '</b> kcal · 목표 <b>' + DC.fmtNum(target) + '</b> kcal · 운동 <b>' + DC.fmtNum(t.exerciseKcal) + '</b> kcal → ' +
      (rem >= 0 ? '남은 <b>' + DC.fmtNum(rem) + '</b> kcal' : '초과 <b>' + DC.fmtNum(-rem) + '</b> kcal');
    var bar = $('intakeBar');
    var pct = target > 0 ? Math.min(100, Math.round(t.intakeKcal / target * 100)) : 0;
    bar.style.width = pct + '%';
    if (t.intakeKcal > target && target > 0) bar.classList.add('is-over'); else bar.classList.remove('is-over');
  }

  function renderRecord() {
    var iso = ui.selectedDate;
    var day = peekDay(iso);
    var isToday = iso === todayIso();
    $('recDateLabel').textContent = (isToday ? '오늘 · ' : '') + longDate(iso);
    $('todayBtn').hidden = isToday;
    if (document.activeElement !== $('weightInput')) $('weightInput').value = day.weightKg ? String(day.weightKg) : '';
    updateWeightDelta();
    renderWater();
    renderMealTabs();
    renderMealList();
    renderExTypes();
    renderExList();
    updateExEstimate();
    if (document.activeElement !== $('memoInput')) $('memoInput').value = day.memo || '';
    renderRecordStats();
  }

  function selectDate(iso, noScroll) {
    ui.selectedDate = iso;
    var dt = DC.parseIso(iso);
    if (dt) { ui.calYear = dt.getFullYear(); ui.calMonth = dt.getMonth(); }
    renderRecord();
    renderCalendar();
    if (!noScroll) {
      var card = $('recordCard');
      if (card && card.scrollIntoView) {
        try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { card.scrollIntoView(true); }
      }
    }
  }

  /* ══════════════════════════════════════════════════════════
     월간 캘린더
     ══════════════════════════════════════════════════════════ */
  function renderCalendar() {
    var mat = DC.monthMatrix(ui.calYear, ui.calMonth);
    $('calMonthLabel').textContent = ui.calYear + '년 ' + (ui.calMonth + 1) + '월';
    var todayI = todayIso();
    var html = '';
    var recDays = 0, wSum = 0, wN = 0, exMin = 0;
    mat.cells.forEach(function (c) {
      if (!c) { html += '<span class="cal-cell is-blank" aria-hidden="true"></span>'; return; }
      var t = DC.dayTotals(state.days[c.iso]);
      if (!t.isEmpty) recDays++;
      if (t.hasWeight) { wSum += state.days[c.iso].weightKg; wN++; }
      exMin += t.exerciseMin;
      var cls = 'cal-cell';
      if (!t.isEmpty) cls += ' has-rec';
      if (c.iso === todayI) cls += ' is-today';
      if (c.iso === ui.selectedDate) cls += ' is-selected';
      var label = longDate(c.iso) + (t.hasWeight ? ', 체중 ' + DC.fmt1(state.days[c.iso].weightKg) + 'kg' : '') +
        (t.hasMeal ? ', 식단 ' + t.mealCount + '개' : '') + (t.hasExercise ? ', 운동 ' + t.exerciseMin + '분' : '');
      html += '<button type="button" role="gridcell" class="' + cls + '" data-date="' + c.iso + '" aria-pressed="' + (c.iso === ui.selectedDate ? 'true' : 'false') + '" aria-label="' + esc(label) + '">' +
        '<span class="cal-num">' + c.day + '</span>' +
        '<span class="cal-dots">' +
          (t.hasWeight ? '<i class="cdot cdot-w"></i>' : '') +
          (t.hasMeal ? '<i class="cdot cdot-m"></i>' : '') +
          (t.hasExercise ? '<i class="cdot cdot-e"></i>' : '') +
        '</span>' +
        '</button>';
    });
    $('calGrid').innerHTML = html;

    var sum = '이 달에는 아직 기록이 없어요. 오늘 기록부터 채워 보세요.';
    if (recDays > 0) {
      sum = '이 달 기록 ' + recDays + '일';
      if (wN > 0) sum += ' · 평균 체중 ' + (wSum / wN).toFixed(1) + 'kg';
      if (exMin > 0) sum += ' · 운동 ' + exMin + '분';
    }
    $('calSummary').textContent = sum;
  }

  function shiftMonth(delta) {
    var m = ui.calMonth + delta, y = ui.calYear;
    if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
    ui.calYear = y; ui.calMonth = m;
    renderCalendar();
  }

  /* ══════════════════════════════════════════════════════════
     추세 그래프 (순수 SVG)
     ══════════════════════════════════════════════════════════ */
  function chartSeries() {
    var ws = DC.weightSeries(state.days, todayIso(), ui.range);
    return ws.map(function (p) {
      var t = DC.dayTotals(state.days[p.iso]);
      return { iso: p.iso, kg: p.kg, intake: t.mealCount ? t.intakeKcal : null };
    });
  }

  function buildWeightSvg(series, goalKg) {
    var pts = [];
    for (var i = 0; i < series.length; i++) if (series[i].kg != null) pts.push({ i: i, kg: series[i].kg });
    if (!pts.length) return '';
    var n = series.length;
    var W = 340, H = 186, L = 32, R = 42, T = 14, B = 24;
    var vals = pts.map(function (p) { return p.kg; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (goalKg > 0) { lo = Math.min(lo, goalKg); hi = Math.max(hi, goalKg); }
    if (hi - lo < 1) { var mid = (hi + lo) / 2; lo = mid - 0.6; hi = mid + 0.6; }
    var pad = (hi - lo) * 0.12;
    lo -= pad; hi += pad;
    function x(i) { return L + (W - L - R) * (n <= 1 ? 0.5 : i / (n - 1)); }
    function y(v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); }

    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="최근 ' + n + '일 체중 추세 그래프">';
    var grid = [hi, (hi + lo) / 2, lo];
    grid.forEach(function (v) {
      var yy = y(v).toFixed(1);
      s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"></line>';
      s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(yy) + 3).toFixed(1) + '" text-anchor="end">' + v.toFixed(1) + '</text>';
    });
    if (goalKg > 0 && goalKg >= lo && goalKg <= hi) {
      var gy = y(goalKg).toFixed(1);
      s += '<line class="cw-goal" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"></line>';
      s += '<text class="cw-goal-label" x="' + (W - R) + '" y="' + (Number(gy) - 4).toFixed(1) + '" text-anchor="end">목표 ' + goalKg.toFixed(1) + '</text>';
    }
    // 7일 이동평균(주간 평균 선)
    var avgPts = [];
    for (var j = 0; j < n; j++) {
      var sum = 0, cnt = 0;
      for (var k = Math.max(0, j - 6); k <= j; k++) { if (series[k].kg != null) { sum += series[k].kg; cnt++; } }
      if (cnt > 0) avgPts.push(x(j).toFixed(1) + ',' + y(sum / cnt).toFixed(1));
    }
    if (avgPts.length >= 2) s += '<polyline class="cw-avg" points="' + avgPts.join(' ') + '"></polyline>';

    var linePts = pts.map(function (p) { return x(p.i).toFixed(1) + ',' + y(p.kg).toFixed(1); });
    if (linePts.length >= 2) s += '<polyline class="cw-line" points="' + linePts.join(' ') + '"></polyline>';
    pts.forEach(function (p, idx) {
      var last = idx === pts.length - 1;
      s += '<circle class="' + (last ? 'cw-dot cw-dot--last' : 'cw-dot') + '" cx="' + x(p.i).toFixed(1) + '" cy="' + y(p.kg).toFixed(1) + '" r="' + (last ? 3.4 : 2.4) + '"></circle>';
    });

    var xl = [0, Math.floor((n - 1) / 2), n - 1];
    xl.forEach(function (idx, k) {
      var anchor = k === 0 ? 'start' : (k === xl.length - 1 ? 'end' : 'middle');
      var txt = (k === xl.length - 1) ? '오늘' : shortDate(series[idx].iso);
      s += '<text class="cw-axis" x="' + x(idx).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + anchor + '">' + txt + '</text>';
    });
    s += '</svg>';
    return s;
  }

  function buildKcalSvg(series, targetKcal) {
    var n = series.length;
    var bars = [];
    for (var i = 0; i < n; i++) if (series[i].intake != null) bars.push({ i: i, v: series[i].intake });
    if (!bars.length) return '';
    var W = 340, H = 112, L = 34, R = 10, T = 12, B = 22;
    var maxV = targetKcal || 0;
    bars.forEach(function (b) { if (b.v > maxV) maxV = b.v; });
    if (!(maxV > 0)) maxV = 1000;
    maxV = maxV * 1.12;
    function x(i) { return L + (W - L - R) * (i + 0.5) / n; }
    function y(v) { return T + (H - T - B) * (1 - v / maxV); }
    var bw = Math.max(2, (W - L - R) / n * 0.62);

    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="최근 ' + n + '일 하루 섭취 칼로리 막대 그래프">';
    var topY = y(maxV).toFixed(1), midY = y(maxV / 2).toFixed(1), zeroY = y(0).toFixed(1);
    s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + topY + '" y2="' + topY + '"></line>';
    s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + midY + '" y2="' + midY + '"></line>';
    s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + zeroY + '" y2="' + zeroY + '"></line>';
    s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(topY) + 3).toFixed(1) + '" text-anchor="end">' + DC.fmtNum(Math.round(maxV)) + '</text>';
    s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(midY) + 3).toFixed(1) + '" text-anchor="end">' + DC.fmtNum(Math.round(maxV / 2)) + '</text>';
    s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(zeroY) + 3).toFixed(1) + '" text-anchor="end">0</text>';

    bars.forEach(function (b) {
      var yy = y(b.v);
      var h = Math.max(1, (H - B) - yy);
      s += '<rect class="' + (b.v > targetKcal ? 'cb-bar cb-bar--over' : 'cb-bar') + '" x="' + (x(b.i) - bw / 2).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"></rect>';
    });
    if (targetKcal > 0) {
      var ty = y(targetKcal).toFixed(1);
      s += '<line class="cb-target" x1="' + L + '" x2="' + (W - R) + '" y1="' + ty + '" y2="' + ty + '"></line>';
      s += '<text class="cb-target-label" x="' + (W - R) + '" y="' + (Number(ty) - 3).toFixed(1) + '" text-anchor="end">목표 ' + DC.fmtNum(targetKcal) + '</text>';
    }
    var firstIdx = 0, lastIdx = n - 1;
    s += '<text class="cw-axis" x="' + x(firstIdx).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="start">' + shortDate(series[firstIdx].iso) + '</text>';
    s += '<text class="cw-axis" x="' + x(lastIdx).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="end">오늘</text>';
    s += '</svg>';
    return s;
  }

  function kgChangeText(diff) {
    if (diff === null) return '';
    if (diff < 0) return Math.abs(diff).toFixed(1) + 'kg 감소';
    if (diff > 0) return diff.toFixed(1) + 'kg 증가';
    return '변화 없음';
  }

  function renderChart() {
    var series = chartSeries();
    var plan = computePlan();
    var goalKg = state.profile.goalWeightKg;
    var wsvg = buildWeightSvg(series, goalKg);
    $('weightChart').innerHTML = wsvg || ('<p class="chart-empty">체중을 기록하면 최근 ' + ui.range + '일 추세가 여기에 그려집니다.<br>오늘 기록에서 체중을 입력해 보세요.</p>');

    var wa = DC.weekAverages(state.days, todayIso());
    var statsTxt = '';
    if (wa.last7Kg !== null) {
      statsTxt = '최근 7일 평균 <b>' + wa.last7Kg.toFixed(1) + 'kg</b> (기록 ' + wa.last7Count + '일)';
      if (wa.prev7Kg !== null) statsTxt += ' · 그 전 7일 ' + wa.prev7Kg.toFixed(1) + 'kg → <b>' + kgChangeText(wa.diffKg) + '</b>';
    } else {
      statsTxt = '최근 7일 동안 기록된 체중이 없습니다.';
    }
    $('chartStats').innerHTML = statsTxt;

    var ksvg = buildKcalSvg(series, plan.targetKcal);
    $('kcalChart').innerHTML = ksvg || '<p class="chart-empty">식단을 기록하면 하루 섭취 칼로리가 막대로 표시됩니다.</p>';
    var days = 0, sum = 0;
    series.forEach(function (p) { if (p.intake != null) { days++; sum += p.intake; } });
    if (days) {
      $('kcalStats').innerHTML = '기록 ' + days + '일 · 하루 평균 섭취 <b>' + DC.fmtNum(Math.round(sum / days)) + ' kcal</b> · 목표 ' + DC.fmtNum(plan.targetKcal) + ' kcal';
    } else {
      $('kcalStats').textContent = '';
    }
  }

  /* ══════════════════════════════════════════════════════════
     목표 설정
     ══════════════════════════════════════════════════════════ */
  function buildActChips() {
    var html = '';
    DC.ACTIVITY_ORDER.forEach(function (key) {
      var a = DC.ACTIVITY[key];
      html += '<button type="button" class="chip" data-activity="' + key + '" aria-pressed="false" title="' + a.note + '">' + (a.short || a.label) + '</button>';
    });
    $('actChips').innerHTML = html;
  }

  function setPressed(containerId, attr, value) {
    var btns = $(containerId).querySelectorAll('button[' + attr + ']');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].getAttribute(attr) === value ? 'true' : 'false');
    }
  }

  function renderTargetField() {
    var cp = calcProfile();
    var eff = DC.effectiveTarget(cp);
    var recTarget = DC.recommendTarget(cp).targetKcal;
    $('pfTarget').value = eff.targetKcal;
    $('targetModeNote').textContent = eff.source === 'manual' ? '직접 입력' : '자동 추천';
    $('targetAutoBtn').hidden = eff.source !== 'manual';
    var modeNote = eff.mode === 'lose' ? '감량 −500' : eff.mode === 'gain' ? '증량 +300' : '유지 0';
    $('targetHint').textContent = eff.source === 'manual'
      ? ('자동 추천값은 ' + DC.fmtNum(recTarget) + ' kcal예요. 직접 넣은 값으로 계산 중입니다.')
      : ('자동 추천: TDEE ' + DC.fmtNum(eff.tdee) + ' kcal ' + modeNote + ' → ' + DC.fmtNum(eff.targetKcal) + ' kcal · 권장 최소 ' + DC.fmtNum(eff.minKcal) + ' kcal');
  }

  function fillGoalForm() {
    var p = state.profile;
    var cw = latestWeightInfo();
    setPressed('sexChips', 'data-sex', p.sex);
    setPressed('actChips', 'data-activity', p.activity);
    $('pfAge').value = p.age;
    $('pfHeight').value = p.heightCm;
    if (document.activeElement !== $('pfWeight')) $('pfWeight').value = cw.kg;
    $('pfGoal').value = p.goalWeightKg;
    renderTargetField();
  }

  function renderGoalOut() {
    var plan = computePlan();
    var proj = plan.proj;
    var daily = plan.tdee - plan.targetKcal;      // +면 적자
    var wk = proj.weeklyKg;                        // +면 감량
    var items = [
      { label: '기초대사량 BMR', val: DC.fmtNum(plan.bmr), unit: 'kcal', cls: '' },
      { label: '활동대사량 TDEE', val: DC.fmtNum(plan.tdee), unit: 'kcal', cls: '' },
      { label: daily >= 0 ? '하루 적자' : '하루 잉여', val: (daily >= 0 ? '+' : '−') + DC.fmtNum(Math.abs(daily)), unit: 'kcal/일', cls: daily > 0 ? 'is-win' : (daily < 0 ? 'is-loss' : '') },
      { label: wk >= 0 ? '주간 감량 속도' : '주간 증량 속도', val: Math.abs(wk).toFixed(2), unit: wk > 0 ? 'kg/주 감량' : (wk < 0 ? 'kg/주 증량' : 'kg/주 유지'), cls: '' },
      { label: '목표까지', val: DC.fmt1(Math.abs(proj.remainingKg)), unit: proj.remainingKg > 0 ? 'kg 감량' : (proj.remainingKg < 0 ? 'kg 증량' : 'kg 유지'), cls: '' },
      { label: '예상 목표일', val: proj.reached ? '달성!' : (proj.days != null ? ('D-' + proj.days) : '—'), unit: proj.goalDate || '목표 칼로리를 조정하세요', cls: 'is-big' }
    ];
    var html = '<div class="go-grid">';
    items.forEach(function (it) {
      html += '<div class="go-item"><span>' + it.label + '</span><b class="' + it.cls + '">' + it.val + '</b><small>' + it.unit + '</small></div>';
    });
    html += '</div>';
    $('goalOut').innerHTML = html;

    var wl = $('goalWarn');
    if (plan.warns.length) {
      wl.hidden = false;
      wl.innerHTML = plan.warns.map(function (c) { return '<li>' + esc(warnText(c)) + '</li>'; }).join('');
    } else {
      wl.hidden = true;
      wl.innerHTML = '';
    }
  }

  function renderGoalSummary() {
    var plan = computePlan();
    var p = plan.p;
    $('goalSummaryMeta').textContent =
      (p.sex === 'male' ? '남성' : '여성') + ' · ' + p.age + '세 · ' + p.heightCm + 'cm · ' +
      DC.fmt1(p.weightKg) + ' → ' + DC.fmt1(p.goalWeightKg) + 'kg · ' + DC.ACTIVITY[p.activity].label + ' · ' +
      DC.fmtNum(plan.targetKcal) + 'kcal' + (plan.source === 'manual' ? ' (직접)' : '');
  }

  function refreshGoalDependent(opts) {
    opts = opts || {};
    if (!opts.skipTarget) renderTargetField();
    renderSummary();
    renderGoalOut();
    renderGoalSummary();
    renderChart();
    renderRecordStats();
    renderWater();
  }

  /* ══════════════════════════════════════════════════════════
     이벤트
     ══════════════════════════════════════════════════════════ */
  function buildPresets() {
    var list = CFG.foodPresets || [];
    $('presetChips').innerHTML = list.map(function (f, i) {
      return '<button type="button" class="pchip" data-preset="' + i + '">' + esc(f.name) + '<b>' + DC.fmtNum(f.kcal) + '</b></button>';
    }).join('');
  }

  function addMealItem(name, kcal) {
    var d = getDay(ui.selectedDate);
    d.meals[ui.activeMeal].push({ name: String(name || '').slice(0, 40), kcal: Math.max(0, Math.round(DC.toNum(kcal, 0))) });
    saveState();
    renderMealTabs();
    renderMealList();
    renderRecordStats();
    renderCalendar();
    renderChart();
  }

  function addExercise(type, minutes, kcal) {
    var d = getDay(ui.selectedDate);
    d.exercises.push({ type: type, minutes: Math.round(minutes), kcal: Math.max(0, Math.round(kcal)) });
    saveState();
    renderExList();
    renderRecordStats();
    renderCalendar();
    renderChart();
  }

  function onWeightInput() {
    var raw = parseFloat($('weightInput').value);
    var d = getDay(ui.selectedDate);
    if (isFinite(raw) && raw >= 20 && raw <= 300) d.weightKg = Math.round(raw * 10) / 10;
    else d.weightKg = null;
    saveState();
    updateWeightDelta();
    renderGoalSummary();
    refreshGoalDependent();
    renderCalendar();
    updateExEstimate();
    if (document.activeElement !== $('pfWeight')) $('pfWeight').value = latestWeightInfo().kg;
  }

  function bindEvents() {
    /* 날짜 이동 */
    $('recPrevDay').addEventListener('click', function () { selectDate(DC.addDays(ui.selectedDate, -1)); });
    $('recNextDay').addEventListener('click', function () { selectDate(DC.addDays(ui.selectedDate, 1)); });
    $('todayBtn').addEventListener('click', function () { selectDate(todayIso()); });

    /* 체중 */
    $('weightInput').addEventListener('input', onWeightInput);

    /* 물 */
    $('waterPlus').addEventListener('click', function () {
      var d = getDay(ui.selectedDate);
      d.waterCups = Math.min(40, d.waterCups + 1);
      saveState(); renderWater(); renderCalendar();
    });
    $('waterMinus').addEventListener('click', function () {
      var d = getDay(ui.selectedDate);
      d.waterCups = Math.max(0, d.waterCups - 1);
      saveState(); renderWater(); renderCalendar();
    });

    /* 식단 */
    $('mealTabs').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-meal]') : null;
      if (!b) return;
      ui.activeMeal = b.getAttribute('data-meal');
      renderMealTabs();
      renderMealList();
    });
    $('mealForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = ($('mealName').value || '').trim();
      if (!name) { toast('음식 이름을 넣어 주세요'); $('mealName').focus(); return; }
      var kcal = DC.toNum($('mealKcal').value, 0);
      addMealItem(name, kcal);
      $('mealName').value = '';
      $('mealKcal').value = '';
      $('mealName').focus();
      toast(DC.MEAL_LABEL[ui.activeMeal] + '에 추가했어요');
    });
    $('mealKcal').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); $('mealForm').requestSubmit ? $('mealForm').requestSubmit() : $('mealForm').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }
    });
    $('presetChips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-preset]') : null;
      if (!b) return;
      var f = (CFG.foodPresets || [])[Number(b.getAttribute('data-preset'))];
      if (!f) return;
      addMealItem(f.name, f.kcal);
      toast(f.name + ' · ' + DC.fmtNum(f.kcal) + ' kcal 추가');
    });
    $('mealList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-del-meal]') : null;
      if (!b) return;
      var idx = Number(b.getAttribute('data-del-meal'));
      var d = getDay(ui.selectedDate);
      if (d.meals[ui.activeMeal][idx]) {
        d.meals[ui.activeMeal].splice(idx, 1);
        saveState();
        renderMealTabs(); renderMealList(); renderRecordStats(); renderCalendar(); renderChart();
      }
    });

    /* 운동 */
    $('exTypes').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-ex-type]') : null;
      if (!b) return;
      ui.exType = b.getAttribute('data-ex-type');
      renderExTypes();
      updateExEstimate();
    });
    $('exMin').addEventListener('input', updateExEstimate);
    $('exForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var minutes = DC.toNum($('exMin').value, 0);
      if (!(minutes > 0)) { toast('운동 시간(분)을 넣어 주세요'); $('exMin').focus(); return; }
      var kcal = DC.toNum($('exKcal').value, 0);
      if (!(kcal > 0)) kcal = DC.exerciseKcal(ui.exType, minutes, latestWeightInfo().kg);
      addExercise(ui.exType, minutes, kcal);
      $('exMin').value = '';
      $('exKcal').value = '';
      updateExEstimate();
      toast(DC.EXERCISE[ui.exType].label + ' ' + Math.round(minutes) + '분 추가');
    });
    $('exList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-del-ex]') : null;
      if (!b) return;
      var idx = Number(b.getAttribute('data-del-ex'));
      var d = getDay(ui.selectedDate);
      if (d.exercises[idx]) {
        d.exercises.splice(idx, 1);
        saveState();
        renderExList(); renderRecordStats(); renderCalendar(); renderChart();
      }
    });

    /* 메모 */
    var memoTimer = null;
    $('memoInput').addEventListener('input', function () {
      var d = getDay(ui.selectedDate);
      d.memo = String($('memoInput').value || '').slice(0, 120);
      clearTimeout(memoTimer);
      memoTimer = setTimeout(function () { saveState(); renderCalendar(); }, 250);
    });

    /* 캘린더 */
    $('calGrid').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-date]') : null;
      if (!b) return;
      selectDate(b.getAttribute('data-date'));
    });
    $('calPrev').addEventListener('click', function () { shiftMonth(-1); });
    $('calNext').addEventListener('click', function () { shiftMonth(1); });
    $('calToday').addEventListener('click', function () {
      var t = todayIso();
      var d = DC.parseIso(t);
      ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth();
      selectDate(t, true);
    });

    /* 기간 토글 */
    $('rangeSeg').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-range]') : null;
      if (!b) return;
      ui.range = Number(b.getAttribute('data-range')) === 30 ? 30 : 14;
      var btns = $('rangeSeg').querySelectorAll('button[data-range]');
      for (var i = 0; i < btns.length; i++) {
        var on = Number(btns[i].getAttribute('data-range')) === ui.range;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      renderChart();
    });

    /* 목표 설정 */
    $('sexChips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-sex]') : null;
      if (!b) return;
      state.profile.sex = b.getAttribute('data-sex') === 'male' ? 'male' : 'female';
      setPressed('sexChips', 'data-sex', state.profile.sex);
      saveState();
      refreshGoalDependent();
    });
    $('actChips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-activity]') : null;
      if (!b) return;
      var key = b.getAttribute('data-activity');
      if (!DC.ACTIVITY[key]) return;
      state.profile.activity = key;
      setPressed('actChips', 'data-activity', key);
      saveState();
      refreshGoalDependent();
    });
    [['pfAge', 'age', false], ['pfHeight', 'heightCm', false], ['pfGoal', 'goalWeightKg', true]].forEach(function (cfg) {
      $(cfg[0]).addEventListener('input', function () {
        var raw = parseFloat($(cfg[0]).value);
        if (!isFinite(raw)) return;
        state.profile[cfg[1]] = cfg[2] ? Math.round(raw * 10) / 10 : Math.round(raw);
        saveState();
        refreshGoalDependent();
      });
    });
    $('pfWeight').addEventListener('input', function () {
      var raw = parseFloat($('pfWeight').value);
      if (!isFinite(raw) || raw < 20 || raw > 300) return;
      var v = Math.round(raw * 10) / 10;
      state.profile.weightKg = v;
      var lw = DC.latestWeight(state.days, todayIso());
      if (lw && state.days[lw.iso]) state.days[lw.iso].weightKg = v;
      saveState();
      refreshGoalDependent();
      renderCalendar();
      updateExEstimate();
    });
    $('pfTarget').addEventListener('input', function () {
      var raw = parseFloat($('pfTarget').value);
      if (!isFinite(raw) || raw < 300) return;
      state.profile.targetMode = 'manual';
      state.profile.targetKcal = Math.round(raw);
      saveState();
      refreshGoalDependent({ skipTarget: true });
      $('targetModeNote').textContent = '직접 입력';
      $('targetAutoBtn').hidden = false;
    });
    $('pfTarget').addEventListener('change', function () {
      var raw = parseFloat($('pfTarget').value);
      if (!isFinite(raw) || raw < 300) { renderTargetField(); return; }
      state.profile.targetMode = 'manual';
      state.profile.targetKcal = Math.round(raw);
      saveState();
      refreshGoalDependent();
    });
    $('targetAutoBtn').addEventListener('click', function () {
      state.profile.targetMode = 'auto';
      state.profile.targetKcal = null;
      saveState();
      refreshGoalDependent();
      toast('자동 추천값으로 되돌렸어요');
    });

    /* 데이터 관리 */
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('resetBtn').addEventListener('click', onReset);
  }

  /* ══════════════════════════════════════════════════════════
     데이터 관리
     ══════════════════════════════════════════════════════════ */
  function onExport() {
    var bk = DC.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'diet-tracker-backup-' + todayIso() + '.json';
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
      var res = DC.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 기록으로 지금 기록과 목표 설정을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        saveState();
        fillGoalForm();
        renderRecord(); renderCalendar(); renderChart(); renderSummary(); renderGoalOut(); renderGoalSummary();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '모든 기록과 목표 설정을 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = DC.defaultState();
      ui.selectedDate = todayIso();
      var d = DC.parseIso(ui.selectedDate);
      ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth();
      ui.activeMeal = 'breakfast';
      ui.exType = 'walk';
      ui.range = 14;
      var btns = $('rangeSeg').querySelectorAll('button[data-range]');
      for (var i = 0; i < btns.length; i++) {
        var on = Number(btns[i].getAttribute('data-range')) === 14;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      fillGoalForm();
      renderRecord(); renderCalendar(); renderChart(); renderSummary(); renderGoalOut(); renderGoalSummary();
      saveState();
      toast('모든 기록을 지웠어요');
    });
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

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    buildActChips();
    buildPresets();
    bindDialog();
    bindEvents();
    initTheme();
    fillGoalForm();
    renderRecord();
    renderCalendar();
    renderChart();
    renderSummary();
    renderGoalOut();
    renderGoalSummary();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
