/*!
 * app.js — 물·수면·카페인 트래커 (92호 /water-sleep/) 화면
 * 계산은 calc.js(WaterSleepCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.WATER_SLEEP_CONFIG || {};
  var DC = window.WaterSleepCalc;
  if (!DC) return;

  var KEY = CFG.storageKey || 'waterSleep.v1';
  var $ = function (id) { return document.getElementById(id); };

  /* ── 도우미 ──────────────────────────────────────────────── */
  function todayIso() { return DC.toIso(new Date()); }
  function nowHM() { var d = new Date(); return DC.fmtHM(d.getHours() * 60 + d.getMinutes()); }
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
  function fmt1(n) { return (Math.round(Number(n) * 10) / 10).toFixed(1); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return DC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return DC.defaultState();
  }

  var state = loadState();
  var ui = { selectedDate: todayIso(), range: 7 };

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
    var st = $('saveState');
    if (st) {
      var d = new Date();
      st.textContent = '저장됨 ' + DC.fmtHM(d.getHours() * 60 + d.getMinutes());
    }
  }

  function blankDay() { return { water: [], sleep: null, caffeine: [], memo: '' }; }
  function peekDay(iso) { return state.days[iso] || blankDay(); }
  function getDay(iso) {
    if (!state.days[iso]) state.days[iso] = blankDay();
    return state.days[iso];
  }
  function tidyDay(iso) {
    var d = state.days[iso];
    if (d && DC.dayTotals(d).isEmpty) delete state.days[iso];
  }

  function goalInfo() { return DC.waterGoal(state.profile); }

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
     상단 요약 (오늘 기준)
     ══════════════════════════════════════════════════════════ */
  function caffeineNow() {
    var today = todayIso();
    var hm = nowHM();
    var resNow = DC.caffeineResidualAt(state.days, today, hm);
    var resBed = DC.caffeineResidualAtBedtime(state.days, today, hm, state.profile.bedtimeTarget);
    return { today: today, hm: hm, resNow: resNow, resBed: resBed };
  }

  function renderSummary() {
    var today = todayIso();
    var day = peekDay(today);
    var goal = goalInfo();
    var ml = DC.waterTotal(day.water);
    var pct = DC.waterPct(ml, goal.ml);
    $('sumWater').textContent = DC.fmtNum(ml);
    if (goal.ml > 0) {
      $('sumWaterSub').textContent = '목표 ' + DC.fmtNum(goal.ml) + 'ml의 ' + pct + '%' + (pct >= 100 ? ' · 달성!' : '');
    } else {
      $('sumWaterSub').textContent = '물 목표를 설정하세요';
    }

    var ls = DC.latestSleep(state.days, today);
    if (ls) {
      $('sumSleep').textContent = DC.fmtDuration(ls.minutes);
      var debt = DC.sleepDebt(ls.minutes, state.profile.sleepGoalMin);
      var bits = [];
      if (ls.iso !== today) bits.push(shortDate(ls.iso) + ' 기록');
      if (debt.deficitMin > 0) bits.push('수면 부채 ' + DC.fmtDuration(debt.deficitMin));
      else if (debt.surplusMin > 0) bits.push('목표보다 ' + DC.fmtDuration(debt.surplusMin) + ' 더 잤어요');
      else bits.push('목표를 딱 채웠어요');
      if (ls.quality) bits.push('컨디션 ' + ls.quality + '/5');
      $('sumSleepSub').textContent = bits.join(' · ');
    } else {
      $('sumSleep').textContent = '—';
      $('sumSleepSub').textContent = '수면을 기록해 보세요';
    }

    var c = caffeineNow();
    $('sumCaffeine').textContent = DC.fmtNum(c.resNow.mg);
    if (c.resNow.mg === 0) {
      $('sumCaffeineSub').textContent = '취침 목표 ' + state.profile.bedtimeTarget + ' 기준 0mg · 반감기 5시간';
    } else {
      $('sumCaffeineSub').textContent = '취침 목표 ' + state.profile.bedtimeTarget + ' 기준 ' + DC.fmtNum(c.resBed.mg) + 'mg · 반감기 5시간';
    }
  }

  /* ══════════════════════════════════════════════════════════
     오늘 기록 — 물
     ══════════════════════════════════════════════════════════ */
  function waterLabel(ml) {
    if (ml === 200) return '한 컵';
    if (ml === 350) return '머그';
    if (ml === 500) return '페트';
    return '물';
  }

  function renderWater() {
    var day = peekDay(ui.selectedDate);
    var goal = goalInfo();
    var ml = DC.waterTotal(day.water);
    var pct = DC.waterPct(ml, goal.ml);
    $('waterVal').textContent = DC.fmtNum(ml);
    $('waterPct').textContent = pct + '%';
    $('waterGoalTxt').textContent = goal.ml > 0
      ? ('목표 ' + DC.fmtNum(goal.ml) + ' ml · ' + pct + '%' + (goal.auto ? ' (자동)' : ''))
      : '물 목표를 설정하세요';
    var bar = $('waterBar');
    bar.style.width = (goal.ml > 0 ? Math.max(0, Math.min(100, pct)) : 0) + '%';
    if (pct >= 100) bar.classList.add('is-full'); else bar.classList.remove('is-full');

    var arr = day.water || [];
    if (!arr.length) {
      $('waterList').innerHTML = '<li class="entry-empty">아직 기록이 없어요 — 위 버튼을 누르면 바로 기록됩니다.</li>';
      return;
    }
    var html = '';
    arr.forEach(function (w, idx) {
      html += '<li class="entry-item">' +
        '<span class="entry-time">' + esc(w.at || '--:--') + '</span>' +
        '<span class="entry-name">' + waterLabel(w.ml) + '</span>' +
        '<span class="entry-amt">' + DC.fmtNum(w.ml) + ' ml</span>' +
        '<button type="button" class="entry-del" data-del-water="' + idx + '" aria-label="물 기록 삭제">×</button>' +
        '</li>';
    });
    $('waterList').innerHTML = html;
  }

  function addWater(ml) {
    var d = getDay(ui.selectedDate);
    d.water.push({ ml: ml, at: nowHM() });
    saveState();
    renderWater();
    renderSummary();
    renderDaySummary();
    renderChart();
    var total = DC.waterTotal(d.water);
    var goal = goalInfo();
    toast('+' + DC.fmtNum(ml) + 'ml · 이 날 ' + DC.fmtNum(total) + 'ml (' + DC.waterPct(total, goal.ml) + '%)');
  }

  function undoWater() {
    var d = getDay(ui.selectedDate);
    var before = DC.waterTotal(d.water);
    if (before <= 0) { toast('되돌릴 물 기록이 없어요'); return; }
    d.water = DC.removeWater(d.water, 200);
    tidyDay(ui.selectedDate);
    saveState();
    renderWater();
    renderSummary();
    renderDaySummary();
    renderChart();
    toast('−200ml · 이 날 ' + DC.fmtNum(before - 200) + 'ml');
  }

  /* ══════════════════════════════════════════════════════════
     오늘 기록 — 수면
     ══════════════════════════════════════════════════════════ */
  function buildStars() {
    var html = '';
    for (var i = 1; i <= 5; i++) {
      html += '<button type="button" class="star" data-q="' + i + '" aria-pressed="false" aria-label="컨디션 ' + i + '점">★</button>';
    }
    $('qualityStars').innerHTML = html;
  }

  function paintStars(quality) {
    var btns = $('qualityStars').querySelectorAll('button[data-q]');
    for (var i = 0; i < btns.length; i++) {
      var on = Number(btns[i].getAttribute('data-q')) <= quality;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function renderSleep() {
    var iso = ui.selectedDate;
    var day = peekDay(iso);
    var sl = day.sleep;
    var goalMin = state.profile.sleepGoalMin;
    $('sleepGoalTxt').textContent = '목표 ' + DC.fmtDuration(goalMin);

    var bedEl = $('sleepBed'), wakeEl = $('sleepWake');
    if (document.activeElement !== bedEl) bedEl.value = sl ? (sl.bed || '') : '';
    if (document.activeElement !== wakeEl) wakeEl.value = sl ? (sl.wake || '') : '';
    paintStars(sl ? sl.quality : 0);

    var outMin = $('sleepMin'), outDebt = $('sleepDebt');
    outDebt.className = '';
    if (!sl || !sl.bed || !sl.wake) {
      outMin.textContent = '—';
      outDebt.textContent = sl && sl.quality ? '컨디션만 기록됨 · 취침·기상 시각을 넣어 주세요' : '취침·기상 시각을 넣으면 수면 시간과 부채를 계산합니다';
      return;
    }
    var min = DC.sleepMinutes(sl.bed, sl.wake);
    if (min === null) {
      outMin.textContent = '—';
      outDebt.textContent = '시각을 확인해 주세요';
      return;
    }
    outMin.textContent = DC.fmtDuration(min);
    if (min === 0) {
      outDebt.textContent = '취침과 기상 시각이 같아요 (0분) · 다르게 넣어 주세요';
      return;
    }
    var debt = DC.sleepDebt(min, goalMin);
    if (debt.deficitMin > 0) {
      outDebt.className = 'is-debt';
      outDebt.textContent = '목표 ' + DC.fmtDuration(goalMin) + ' 대비 ' + DC.fmtDuration(debt.deficitMin) + ' 부족 · 수면 부채 ' + DC.fmtDuration(debt.deficitMin);
    } else if (debt.surplusMin > 0) {
      outDebt.className = 'is-well';
      outDebt.textContent = '목표보다 ' + DC.fmtDuration(debt.surplusMin) + ' 더 잤어요';
    } else {
      outDebt.className = 'is-well';
      outDebt.textContent = '목표를 딱 채웠어요 (부채 0분)';
    }
  }

  function onSleepTimeChange() {
    var iso = ui.selectedDate;
    var bed = $('sleepBed').value || '';
    var wake = $('sleepWake').value || '';
    var cur = peekDay(iso).sleep;
    var q = cur ? cur.quality : 0;
    if (!bed && !wake && !q) {
      if (state.days[iso]) { state.days[iso].sleep = null; tidyDay(iso); }
    } else {
      var d = getDay(iso);
      d.sleep = DC.normalizeSleep({ bed: bed, wake: wake, quality: q }) || { bed: '', wake: '', quality: q };
    }
    saveState();
    renderSleep();
    renderSummary();
    renderDaySummary();
    renderChart();
  }

  function onStarClick(q) {
    var iso = ui.selectedDate;
    var d = getDay(iso);
    var sl = d.sleep || { bed: '', wake: '', quality: 0 };
    sl.quality = q;
    d.sleep = DC.normalizeSleep(sl) || sl;
    saveState();
    renderSleep();
    renderSummary();
    renderDaySummary();
  }

  /* ══════════════════════════════════════════════════════════
     오늘 기록 — 카페인
     ══════════════════════════════════════════════════════════ */
  function buildCafPresets() {
    var list = CFG.caffeinePresets || [];
    $('cafPresets').innerHTML = list.map(function (c, i) {
      return '<button type="button" class="pchip" data-caf-idx="' + i + '">' + esc(c.name) + '<b>' + DC.fmtNum(c.mg) + ' mg</b></button>';
    }).join('');
  }

  function renderCafList() {
    var day = peekDay(ui.selectedDate);
    var arr = day.caffeine || [];
    var total = DC.caffeineDayTotal(arr);
    $('cafSum').textContent = DC.fmtNum(total) + ' mg · ' + arr.length + '잔';
    if (!arr.length) {
      $('cafList').innerHTML = '<li class="entry-empty">아직 카페인 기록이 없어요 — 위 프리셋을 누르면 섭취 시각과 함께 기록됩니다.</li>';
      return;
    }
    var html = '';
    arr.forEach(function (c, idx) {
      html += '<li class="entry-item">' +
        '<span class="entry-time">' + esc(c.at || '--:--') + '</span>' +
        '<span class="entry-name">' + esc(c.name || '카페인') + '</span>' +
        '<span class="entry-amt">' + DC.fmtNum(c.mg) + ' mg</span>' +
        '<button type="button" class="entry-del" data-del-caf="' + idx + '" aria-label="' + esc(c.name || '카페인') + ' 삭제">×</button>' +
        '</li>';
    });
    $('cafList').innerHTML = html;
  }

  function renderCafStatus() {
    var c = caffeineNow();
    var bed = state.profile.bedtimeTarget;
    var cut = DC.caffeineCutoff(bed, DC.CAFFEINE_CUTOFF_DOSE_MG, DC.CAFFEINE_THRESHOLD_MG, DC.CAFFEINE_HALF_LIFE_H);
    var html = '<div class="caf-status-grid">' +
      '<div><span>지금 남은 카페인</span><b id="cafNowMg">' + DC.fmtNum(c.resNow.mg) + '</b><small>mg · 지금 ' + c.hm + '</small></div>' +
      '<div><span>취침 목표 ' + esc(bed) + (c.resBed.isTomorrow ? ' (내일)' : '') + ' 기준</span><b id="cafBedMg">' + DC.fmtNum(c.resBed.mg) + '</b><small>mg 남음 · 반감기 5시간</small></div>' +
      '<div><span>마지막 커피 시간</span><b id="cafCutoff">' + (cut.prevDay ? '전날 ' : '') + cut.hm + '</b><small>' + cut.doseMg + 'mg 한 잔 · 잔여 ' + cut.thresholdMg + 'mg 이하</small></div>' +
      '</div>' +
      '<p class="hint">반감기 5시간 기준 <b>참고용 추정치 · 개인차 있음</b> — 카페인 대사는 사람마다 달라(약 2~8시간) 잠들기 어렵다면 더 일찍 끊으세요.</p>';
    $('cafStatus').innerHTML = html;
  }

  function addCaffeine(name, mg) {
    var t = $('cafTime').value;
    if (DC.parseHM(t) === null) t = nowHM();
    var d = getDay(ui.selectedDate);
    d.caffeine.push({ name: String(name).slice(0, 40), mg: Math.round(mg), at: DC.fmtHM(DC.parseHM(t)) });
    saveState();
    renderCafList();
    renderCafStatus();
    renderSummary();
    renderDaySummary();
    toast(String(name) + ' ' + DC.fmtNum(mg) + ' mg 추가 (' + DC.fmtHM(DC.parseHM(t)) + ')');
  }

  /* ══════════════════════════════════════════════════════════
     오늘 기록 — 메모 · 하루 요약
     ══════════════════════════════════════════════════════════ */
  function renderDaySummary() {
    var day = peekDay(ui.selectedDate);
    var t = DC.dayTotals(day);
    var goal = goalInfo();
    var pct = DC.waterPct(t.waterMl, goal.ml);
    var bits = [];
    bits.push('물 <b>' + DC.fmtNum(t.waterMl) + 'ml</b> (' + pct + '%)');
    bits.push('수면 <b>' + (t.hasSleep ? DC.fmtDuration(t.sleepMin) : '—') + '</b>');
    bits.push('카페인 <b>' + DC.fmtNum(t.caffeineMg) + 'mg</b>');
    $('daySummary').innerHTML = bits.join(' · ');
  }

  function renderRecord() {
    var iso = ui.selectedDate;
    var isToday = iso === todayIso();
    $('recDateLabel').textContent = (isToday ? '오늘 · ' : '') + longDate(iso);
    $('todayBtn').hidden = isToday;
    renderWater();
    renderSleep();
    renderCafList();
    renderCafStatus();
    if (document.activeElement !== $('memoInput')) $('memoInput').value = peekDay(iso).memo || '';
    renderDaySummary();
  }

  function selectDate(iso) {
    ui.selectedDate = iso;
    renderRecord();
    var card = $('recordCard');
    if (card && card.scrollIntoView) {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { card.scrollIntoView(true); }
    }
  }

  /* ══════════════════════════════════════════════════════════
     주간 추세 그래프 (순수 SVG)
     ══════════════════════════════════════════════════════════ */
  function buildWaterSvg(series, goalMl) {
    var n = series.length;
    var any = false, maxPct = 120;
    for (var i = 0; i < n; i++) {
      if (series[i].ml > 0) any = true;
      if (series[i].pct > maxPct) maxPct = series[i].pct;
    }
    if (!any) return '';
    maxPct = Math.ceil(maxPct / 20) * 20;
    if (maxPct < 120) maxPct = 120;
    var W = 340, H = 132, L = 32, R = 8, T = 16, B = 24;
    function x(i) { return L + (W - L - R) * (i + 0.5) / n; }
    function y(p) { return T + (H - T - B) * (1 - p / maxPct); }
    var bw = Math.max(2, Math.min(24, (W - L - R) / n * 0.62));
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="최근 ' + n + '일 물 마시기 달성 막대 그래프">';
    var topY = y(maxPct).toFixed(1), midY = y(maxPct / 2).toFixed(1), zeroY = y(0).toFixed(1);
    s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + topY + '" y2="' + topY + '"></line>';
    s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + midY + '" y2="' + midY + '"></line>';
    s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + zeroY + '" y2="' + zeroY + '"></line>';
    s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(topY) + 3).toFixed(1) + '" text-anchor="end">' + maxPct + '%</text>';
    s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(midY) + 3).toFixed(1) + '" text-anchor="end">' + Math.round(maxPct / 2) + '%</text>';
    s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(zeroY) + 3).toFixed(1) + '" text-anchor="end">0</text>';

    for (var j = 0; j < n; j++) {
      var p = series[j].pct;
      if (p <= 0) {
        s += '<rect class="cw-bar-empty" x="' + (x(j) - bw / 2).toFixed(1) + '" y="' + (Number(zeroY) - 2).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="2" rx="1"></rect>';
        continue;
      }
      var drawP = Math.min(p, maxPct);
      var yy = y(drawP);
      var h = Math.max(1.5, (H - B) - yy);
      var cls = p >= 100 ? 'cw-bar cw-bar--hit' : 'cw-bar';
      s += '<rect class="' + cls + '" x="' + (x(j) - bw / 2).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"></rect>';
      if (p >= 100) s += '<circle class="cw-dot" cx="' + x(j).toFixed(1) + '" cy="' + (yy - 5).toFixed(1) + '" r="2"></circle>';
    }
    // 목표 100% 선
    var gy = y(100).toFixed(1);
    s += '<line class="cw-target" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"></line>';
    s += '<text class="cw-target-label" x="' + (W - R) + '" y="' + (Number(gy) - 3).toFixed(1) + '" text-anchor="end">목표 100%</text>';

    var xl = [0, Math.floor((n - 1) / 2), n - 1];
    xl.forEach(function (idx, k) {
      var anchor = k === 0 ? 'start' : (k === xl.length - 1 ? 'end' : 'middle');
      var txt = (k === xl.length - 1) ? '오늘' : shortDate(series[idx].iso);
      s += '<text class="cw-axis" x="' + x(idx).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + anchor + '">' + txt + '</text>';
    });
    s += '</svg>';
    return s;
  }

  function buildSleepSvg(series, goalMin) {
    var n = series.length;
    var pts = [];
    var maxMin = goalMin;
    for (var i = 0; i < n; i++) {
      if (series[i].min != null) {
        pts.push({ i: i, min: series[i].min });
        if (series[i].min > maxMin) maxMin = series[i].min;
      }
    }
    if (!pts.length) return '';
    var maxH = Math.max(10, Math.ceil(maxMin / 60) + 1);
    if (maxH > 14) maxH = 14;
    var maxVal = maxH * 60;
    var W = 340, H = 148, L = 32, R = 40, T = 14, B = 24;
    function x(i) { return L + (W - L - R) * (n <= 1 ? 0.5 : i / (n - 1)); }
    function y(m) { return T + (H - T - B) * (1 - Math.min(m, maxVal) / maxVal); }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="최근 ' + n + '일 수면 시간 라인 그래프">';
    var gridVals = [maxH * 60, maxH * 30, 0];
    gridVals.forEach(function (m) {
      var yy = y(m).toFixed(1);
      s += '<line class="cw-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"></line>';
      s += '<text class="cw-axis" x="' + (L - 4) + '" y="' + (Number(yy) + 3).toFixed(1) + '" text-anchor="end">' + (m / 60) + 'h</text>';
    });
    // 목표선
    var ty = y(goalMin).toFixed(1);
    s += '<line class="cw-target" x1="' + L + '" x2="' + (W - R) + '" y1="' + ty + '" y2="' + ty + '"></line>';
    var goalH = Math.round(goalMin / 6) / 10;
    s += '<text class="cw-target-label" x="' + (W - R) + '" y="' + (Number(ty) - 3).toFixed(1) + '" text-anchor="end">목표 ' + goalH + 'h</text>';
    // 선
    var linePts = pts.map(function (p) { return x(p.i).toFixed(1) + ',' + y(p.min).toFixed(1); });
    if (linePts.length >= 2) s += '<polyline class="cw-line" points="' + linePts.join(' ') + '"></polyline>';
    pts.forEach(function (p, idx) {
      var last = idx === pts.length - 1;
      s += '<circle class="' + (last ? 'cw-dot cw-dot--last' : 'cw-dot') + '" cx="' + x(p.i).toFixed(1) + '" cy="' + y(p.min).toFixed(1) + '" r="' + (last ? 3.4 : 2.4) + '"></circle>';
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

  function renderChart() {
    var today = todayIso();
    var goal = goalInfo();
    var ws = DC.waterSeries(state.days, today, ui.range, goal.ml);
    var wsvg = buildWaterSvg(ws, goal.ml);
    $('waterChart').innerHTML = wsvg || ('<p class="chart-empty">물을 기록하면 최근 ' + ui.range + '일 달성 막대가 여기에 그려집니다.<br>오늘 기록에서 물을 눌러 보세요.</p>');

    var stat = DC.weekStats(state.days, today, goal.ml, state.profile.sleepGoalMin);
    if (stat.waterAvgMl !== null) {
      $('waterStats').innerHTML = '최근 7일 평균 <b>' + DC.fmtNum(stat.waterAvgMl) + ' ml</b> (기록 ' + stat.waterDays + '일) · 목표 달성 <b>' + stat.waterHitDays + '일</b> · 목표 ' + DC.fmtNum(goal.ml) + ' ml';
    } else {
      $('waterStats').textContent = '최근 7일 동안 물 기록이 없습니다.';
    }

    var ss = DC.sleepSeries(state.days, today, ui.range);
    var ssvg = buildSleepSvg(ss, state.profile.sleepGoalMin);
    $('sleepChart').innerHTML = ssvg || ('<p class="chart-empty">수면을 기록하면 최근 ' + ui.range + '일 수면 시간이 선으로 그려집니다.<br>취침·기상 시각을 넣어 보세요.</p>');
    if (stat.sleepAvgMin !== null) {
      var diff = stat.sleepAvgMin - state.profile.sleepGoalMin;
      var diffTxt = diff < 0 ? ('평균 ' + DC.fmtDuration(-diff) + ' 부족') : (diff > 0 ? ('평균 ' + DC.fmtDuration(diff) + ' 초과') : '목표와 같음');
      $('sleepStats').innerHTML = '최근 7일 평균 수면 <b>' + DC.fmtDuration(stat.sleepAvgMin) + '</b> (기록 ' + stat.sleepDays + '일) · 목표 ' + DC.fmtDuration(state.profile.sleepGoalMin) + ' 대비 ' + diffTxt;
    } else {
      $('sleepStats').textContent = '최근 7일 동안 수면 기록이 없습니다.';
    }
  }

  /* ══════════════════════════════════════════════════════════
     내 기준 설정
     ══════════════════════════════════════════════════════════ */
  function renderSettingForm() {
    var p = state.profile;
    var goal = goalInfo();
    if (document.activeElement !== $('pfWeight')) $('pfWeight').value = p.weightKg;
    if (document.activeElement !== $('pfSleepGoal')) $('pfSleepGoal').value = Math.round(p.sleepGoalMin / 6) / 10;
    if (document.activeElement !== $('pfBedtime')) $('pfBedtime').value = p.bedtimeTarget;
    var btns = $('waterModeChips').querySelectorAll('button[data-wmode]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-wmode') === p.waterGoalMode ? 'true' : 'false');
    }
    if (document.activeElement !== $('pfWaterGoal')) $('pfWaterGoal').value = goal.ml;
    $('settingHint').textContent = goal.auto
      ? ('자동 계산 중: 체중 ' + fmt1(p.weightKg) + 'kg × 33ml = ' + DC.fmtNum(goal.ml) + 'ml. 아래 물 목표 값을 직접 고치면 직접 입력으로 바뀝니다.')
      : ('직접 입력한 물 목표 ' + DC.fmtNum(goal.ml) + 'ml로 계산 중입니다. "자동"을 누르면 체중 기준으로 돌아갑니다.');
  }

  function renderSettingOut() {
    var p = state.profile;
    var goal = goalInfo();
    var cut = DC.caffeineCutoff(p.bedtimeTarget, DC.CAFFEINE_CUTOFF_DOSE_MG, DC.CAFFEINE_THRESHOLD_MG, DC.CAFFEINE_HALF_LIFE_H);
    var items = [
      { label: '하루 물 목표', val: DC.fmtNum(goal.ml) + ' ml', sub: goal.auto ? ('체중 ' + fmt1(p.weightKg) + 'kg × 33ml 자동') : '직접 입력' },
      { label: '수면 목표', val: DC.fmtDuration(p.sleepGoalMin), sub: '수면 부채 기준' },
      { label: '취침 목표 시각', val: p.bedtimeTarget, sub: '카페인 잔여 기준' },
      { label: '마지막 커피', val: (cut.prevDay ? '전날 ' : '') + cut.hm, sub: cut.doseMg + 'mg 한 잔 · 잔여 ' + cut.thresholdMg + 'mg 이하' }
    ];
    var html = '';
    items.forEach(function (it) {
      html += '<div class="go-item"><span>' + it.label + '</span><b>' + it.val + '</b><small>' + it.sub + '</small></div>';
    });
    $('settingOut').innerHTML = html;
    $('settingMeta').textContent = '체중 ' + fmt1(p.weightKg) + 'kg · 물 ' + DC.fmtNum(goal.ml) + 'ml(' + (goal.auto ? '자동' : '직접') + ') · 수면 ' + DC.fmtDuration(p.sleepGoalMin) + ' · 취침 ' + p.bedtimeTarget;
  }

  function refreshGoalDependent() {
    renderSettingForm();
    renderSettingOut();
    renderSummary();
    renderWater();
    renderSleep();
    renderCafStatus();
    renderDaySummary();
    renderChart();
  }

  /* ══════════════════════════════════════════════════════════
     이벤트
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 날짜 이동 */
    $('recPrevDay').addEventListener('click', function () { selectDate(DC.addDays(ui.selectedDate, -1)); });
    $('recNextDay').addEventListener('click', function () { selectDate(DC.addDays(ui.selectedDate, 1)); });
    $('todayBtn').addEventListener('click', function () { selectDate(todayIso()); });

    /* 물 */
    $('waterBtns').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-water]') : null;
      if (!b) return;
      var v = Number(b.getAttribute('data-water'));
      if (v < 0) undoWater();
      else if (v > 0) addWater(v);
    });
    $('waterList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-del-water]') : null;
      if (!b) return;
      var idx = Number(b.getAttribute('data-del-water'));
      var d = getDay(ui.selectedDate);
      if (d.water[idx]) {
        d.water.splice(idx, 1);
        tidyDay(ui.selectedDate);
        saveState();
        renderWater(); renderSummary(); renderDaySummary(); renderChart();
      }
    });

    /* 수면 */
    $('sleepBed').addEventListener('change', onSleepTimeChange);
    $('sleepWake').addEventListener('change', onSleepTimeChange);
    $('qualityStars').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-q]') : null;
      if (!b) return;
      onStarClick(Number(b.getAttribute('data-q')));
    });

    /* 카페인 */
    $('cafPresets').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-caf-idx]') : null;
      if (!b) return;
      var c = (CFG.caffeinePresets || [])[Number(b.getAttribute('data-caf-idx'))];
      if (!c) return;
      addCaffeine(c.name, c.mg);
    });
    $('cafForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = ($('cafName').value || '').trim();
      var mg = DC.toNum($('cafMg').value, 0);
      if (!name) { toast('음료 이름을 넣어 주세요'); $('cafName').focus(); return; }
      if (!(mg > 0)) { toast('카페인 함량(mg)을 넣어 주세요'); $('cafMg').focus(); return; }
      addCaffeine(name, mg);
      $('cafName').value = '';
      $('cafMg').value = '';
      $('cafName').focus();
    });
    $('cafList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-del-caf]') : null;
      if (!b) return;
      var idx = Number(b.getAttribute('data-del-caf'));
      var d = getDay(ui.selectedDate);
      if (d.caffeine[idx]) {
        d.caffeine.splice(idx, 1);
        tidyDay(ui.selectedDate);
        saveState();
        renderCafList(); renderCafStatus(); renderSummary(); renderDaySummary();
      }
    });

    /* 메모 */
    var memoTimer = null;
    $('memoInput').addEventListener('input', function () {
      var iso = ui.selectedDate;
      var v = String($('memoInput').value || '').slice(0, 120);
      if (v.trim() || state.days[iso]) {
        var d = getDay(iso);
        d.memo = v;
        tidyDay(iso);
      }
      clearTimeout(memoTimer);
      memoTimer = setTimeout(function () { saveState(); }, 250);
    });

    /* 기간 토글 */
    $('rangeSeg').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-range]') : null;
      if (!b) return;
      ui.range = Number(b.getAttribute('data-range')) === 14 ? 14 : 7;
      var btns = $('rangeSeg').querySelectorAll('button[data-range]');
      for (var i = 0; i < btns.length; i++) {
        var on = Number(btns[i].getAttribute('data-range')) === ui.range;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      renderChart();
    });

    /* 설정 */
    $('waterModeChips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-wmode]') : null;
      if (!b) return;
      var mode = b.getAttribute('data-wmode') === 'manual' ? 'manual' : 'auto';
      if (mode === state.profile.waterGoalMode) return;
      if (mode === 'manual') {
        var cur = goalInfo();
        state.profile.waterGoalMode = 'manual';
        state.profile.waterGoalMl = cur.ml > 0 ? cur.ml : 2000;
      } else {
        state.profile.waterGoalMode = 'auto';
        state.profile.waterGoalMl = null;
      }
      saveState();
      refreshGoalDependent();
      toast(mode === 'manual' ? '물 목표를 직접 입력으로 바꿨어요' : '물 목표를 체중 기준 자동으로 되돌렸어요');
    });
    $('pfWaterGoal').addEventListener('input', function () {
      var raw = parseFloat($('pfWaterGoal').value);
      if (!isFinite(raw) || raw < 200 || raw > 8000) return;
      state.profile.waterGoalMode = 'manual';
      state.profile.waterGoalMl = Math.round(raw);
      saveState();
      refreshGoalDependent();
    });
    $('pfWeight').addEventListener('input', function () {
      var raw = parseFloat($('pfWeight').value);
      if (!isFinite(raw) || raw < 20 || raw > 300) return;
      state.profile.weightKg = Math.round(raw * 10) / 10;
      saveState();
      refreshGoalDependent();
    });
    $('pfSleepGoal').addEventListener('input', function () {
      var raw = parseFloat($('pfSleepGoal').value);
      if (!isFinite(raw) || raw < 4 || raw > 10) return;
      state.profile.sleepGoalMin = Math.round(raw * 60);
      saveState();
      refreshGoalDependent();
    });
    $('pfBedtime').addEventListener('change', function () {
      var m = DC.parseHM($('pfBedtime').value);
      if (m === null) { $('pfBedtime').value = state.profile.bedtimeTarget; return; }
      state.profile.bedtimeTarget = DC.fmtHM(m);
      saveState();
      refreshGoalDependent();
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
      a.download = 'water-sleep-backup-' + todayIso() + '.json';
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
      askConfirm('가져오기', '백업 파일의 기록으로 지금 기록과 설정을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onReset() {
    askConfirm('전체 초기화', '모든 기록과 설정을 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = DC.defaultState();
      ui.selectedDate = todayIso();
      ui.range = 7;
      var btns = $('rangeSeg').querySelectorAll('button[data-range]');
      for (var i = 0; i < btns.length; i++) {
        var on = Number(btns[i].getAttribute('data-range')) === 7;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      renderAll();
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

  function renderAll() {
    renderSettingForm();
    renderSettingOut();
    renderSummary();
    renderRecord();
    renderChart();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    buildStars();
    buildCafPresets();
    bindDialog();
    bindEvents();
    initTheme();
    var ct = $('cafTime');
    if (ct && !ct.value) ct.value = nowHM();
    renderAll();
    registerSW();
    /* 시간이 지나면 남은 카페인이 줄어들므로 1분마다 갱신 */
    setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      renderSummary();
      renderCafStatus();
    }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
