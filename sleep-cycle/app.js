/*!
 * app.js — 수면 사이클·기상시간 계산기 & 수면 기록장 화면 (111호 /sleep-cycle/)
 * 계산은 calc.js(SleepCycleCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.SLEEP_CYCLE_CONFIG || {};
  var SC = window.SleepCycleCalc;
  if (!SC) return;

  var KEY = CFG.storageKey || 'sleepCycle.v1';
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

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return SC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return SC.defaultState();
  }

  var state = loadState();
  var ui = { tab: 'wake', mood: 3 };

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
      b.setAttribute('aria-pressed', b.getAttribute(attr) === val ? 'true' : 'false');
    });
  }
  function showErr(id, msg) {
    var el = $(id);
    if (!el) return;
    if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }
  function clearErrs(ids) { ids.forEach(function (id) { showErr(id, ''); }); }

  /* ══════════════════════════════════════════════════════════
   * 1) 수면 사이클 계산 (탭 A · 탭 B)
   * ══════════════════════════════════════════════════════════ */
  var LATENCY_QUICK = [0, 10, 14, 20, 30];
  var SLEEP_NOW_QUICK = ['22:00', '23:00', '23:30', '00:00'];
  var WAKE_TARGET_QUICK = ['06:00', '07:00', '08:00', '09:00'];

  function renderLatencyQuick() {
    var box = $('latencyQuick');
    if (!box) return;
    box.innerHTML = LATENCY_QUICK.map(function (m) {
      return '<button type="button" class="chip-btn" data-lat="' + m + '">' + (m === 14 ? '14분(기본)' : m + '분') + '</button>';
    }).join('');
  }
  function renderSleepNowQuick() {
    var box = $('sleepNowQuick');
    if (!box) return;
    box.innerHTML = SLEEP_NOW_QUICK.map(function (hm) {
      return '<button type="button" class="chip-btn" data-hm="' + esc(hm) + '">' + esc(hm) + '</button>';
    }).join('');
  }
  function renderWakeTargetQuick() {
    var box = $('wakeTargetQuick');
    if (!box) return;
    box.innerHTML = WAKE_TARGET_QUICK.map(function (hm) {
      return '<button type="button" class="chip-btn" data-hm="' + esc(hm) + '">' + esc(hm) + '</button>';
    }).join('');
  }
  function syncLatencyChips(val) {
    var box = $('latencyQuick');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('[data-lat]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-lat') === String(val) ? 'true' : 'false');
    });
  }

  function cycleClass(cycles) {
    return cycles === 5 ? 'is-best' : (cycles === 4 ? 'is-short' : 'is-long');
  }

  function wakeCardHtml(it, today) {
    var wd = SC.weekdayOf(SC.addDays(today, it.dayOffset));
    return '<article class="cycle-card ' + cycleClass(it.cycles) + '" data-cycles="' + it.cycles + '">' +
      '<div class="cycle-head"><span class="cycle-tag">' + esc(it.tag) + '</span><span class="cycle-n">' + it.cycles + '사이클</span></div>' +
      '<strong class="cycle-time">' + esc(it.hm) + '</strong>' +
      '<span class="cycle-day">' + esc(it.dayLabel) + ' (' + esc(wd) + ')</span>' +
      '<span class="cycle-meta">' + esc(SC.fmtDur(it.sleepMin)) + ' 수면<br>누운 뒤 ' + esc(SC.fmtDur(it.inBedMin)) + '</span>' +
      '</article>';
  }
  function bedCardHtml(it) {
    return '<article class="cycle-card ' + cycleClass(it.cycles) + '" data-cycles="' + it.cycles + '">' +
      '<div class="cycle-head"><span class="cycle-tag">' + esc(it.tag) + '</span><span class="cycle-n">' + it.cycles + '사이클</span></div>' +
      '<strong class="cycle-time">' + esc(it.hm) + '</strong>' +
      '<span class="cycle-day">' + esc(it.dayLabel) + '</span>' +
      '<span class="cycle-meta">' + esc(SC.fmtDur(it.sleepMin)) + ' 수면<br>누운 뒤 ' + esc(SC.fmtDur(it.inBedMin)) + '</span>' +
      '</article>';
  }

  function noteLatencyValid() {
    var lat = SC.validateLatency($('latencyMin').value);
    if (lat.ok && lat.value !== state.latencyMin) {
      state.latencyMin = lat.value;
      saveState();
      syncLatencyChips(lat.value);
    }
    return lat;
  }

  function renderWake() {
    clearErrs(['sleepNowErr', 'latencyErr']);
    var today = todayKey();
    var lat = noteLatencyValid();
    var res = SC.wakeTimes($('sleepNow').value, $('latencyMin').value);
    if (!res.ok) {
      if (res.field === 'latency') showErr('latencyErr', res.error); else showErr('sleepNowErr', res.error);
      $('wakeOutLabel').textContent = '잠드는 데 걸리는 시간을 확인해 주세요';
      $('wakeBig').textContent = '—';
      $('wakeBigUnit').textContent = '';
      $('wakeBigMeta').textContent = '';
      $('wakeCards').innerHTML = '';
      $('wakeNote').textContent = '';
      return;
    }
    var best = res.results[1];
    var bestWd = SC.weekdayOf(SC.addDays(today, best.dayOffset));
    $('wakeOutLabel').textContent = '잠드는 데 ' + res.latency + '분 걸린다고 보고 · ' + res.base + '에 눕는다면';
    $('wakeBig').textContent = best.hm;
    $('wakeBigUnit').textContent = '5사이클 기상';
    $('wakeBigMeta').textContent = res.base + '에 눕고 ' + res.latency + '분 안에 잠들면 · ' + SC.fmtDur(best.sleepMin) + ' 수면 · ' +
      best.dayLabel + ' (' + bestWd + ')';
    $('wakeCards').innerHTML = res.results.map(function (it) { return wakeCardHtml(it, today); }).join('');
    var parts = res.results.map(function (it) {
      return it.cycles + '사이클 ' + it.hm;
    }).join(' · ');
    $('wakeNote').textContent = res.base + '에 누우면 ' + parts + '에 깨어나요. 추천은 5사이클(' +
      SC.fmtDur(res.results[1].sleepMin) + ')이고, 4사이클(' + SC.fmtDur(res.results[0].sleepMin) + ')은 짧은 편이에요.';
  }

  function renderDebt() {
    var box = $('debtBox');
    if (!box) return;
    var d = SC.debtCalc(state.records, todayKey());
    box.setAttribute('data-level', d.level);
    var mark = d.level === 'ok' ? '✅' : (d.level === 'none' ? '📒' : '⚠️');
    $('debtTitle').textContent = mark + ' ' + d.title;
    $('debtText').textContent = d.text;
  }

  function renderBed() {
    clearErrs(['wakeTargetErr', 'latencyErr']);
    var lat = noteLatencyValid();
    var res = SC.bedTimes($('wakeTarget').value, $('latencyMin').value);
    if (!res.ok) {
      if (res.field === 'latency') showErr('latencyErr', res.error); else showErr('wakeTargetErr', res.error);
      $('bedOutLabel').textContent = '일어나고 싶은 시각을 확인해 주세요';
      $('bedBig').textContent = '—';
      $('bedBigUnit').textContent = '';
      $('bedBigMeta').textContent = '';
      $('bedCards').innerHTML = '';
      $('bedNote').textContent = '';
      renderDebt();
      return;
    }
    var best = res.results[1];
    $('bedOutLabel').textContent = res.wake + '에 일어나려면 · 잠드는 데 ' + res.latency + '분 걸린다고 보고';
    $('bedBig').textContent = best.hm;
    $('bedBigUnit').textContent = '5사이클 취침';
    $('bedBigMeta').textContent = res.wake + ' 기상 기준 · ' + res.latency + '분 안에 잠들기 · ' + SC.fmtDur(best.sleepMin) + ' 수면 · ' +
      best.dayLabel + (best.dayOffset < 0 ? ' (기상일 전날 밤)' : '');
    $('bedCards').innerHTML = res.results.map(bedCardHtml).join('');
    var parts = res.results.map(function (it) {
      return it.cycles + '사이클 ' + it.hm + (it.dayOffset < 0 ? '(전날)' : '');
    }).join(' · ');
    $('bedNote').textContent = res.wake + '에 일어나려면 ' + parts + '에 잠들어요. 추천은 5사이클(' +
      SC.fmtDur(res.results[1].sleepMin) + ')이에요.';
    renderDebt();
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 수면 기록장 · 통계 · 차트
   * ══════════════════════════════════════════════════════════ */
  function renderStats() {
    var today = todayKey();
    var d7 = SC.durationStats(state.records, today, 7);
    var d30 = SC.durationStats(state.records, today, 30);
    var reg = SC.regularity(state.records, today);

    if (d7.count) {
      $('statAvg7').textContent = SC.fmtDurClock(d7.avgMin);
      $('statAvg7Unit').textContent = '시간:분';
      $('statAvg7Sub').textContent = d7.count + '일 기록 · ' + d7.avgText;
    } else {
      $('statAvg7').textContent = '—';
      $('statAvg7Unit').textContent = '';
      $('statAvg7Sub').textContent = '아직 기록 없음';
    }
    if (d30.count) {
      $('statAvg30').textContent = SC.fmtDurClock(d30.avgMin);
      $('statAvg30Unit').textContent = '시간:분';
      $('statAvg30Sub').textContent = d30.count + '일 기록 · ' + d30.avgText;
    } else {
      $('statAvg30').textContent = '—';
      $('statAvg30Unit').textContent = '';
      $('statAvg30Sub').textContent = '아직 기록 없음';
    }
    if (reg.score === null) {
      $('statReg').textContent = '—';
      $('statRegUnit').textContent = '';
      $('statRegSub').textContent = '기록 2일 이상 필요';
    } else {
      $('statReg').textContent = String(reg.score);
      $('statRegUnit').textContent = '점';
      $('statRegSub').textContent = reg.grade + ' · ' + reg.count + '일 기록';
    }
  }

  function renderChart() {
    var svg = $('weekChart');
    if (!svg) return;
    var days = SC.chartDays(state.records, todayKey());
    var W = 322, BASE = 126, TOP = 26, H = BASE - TOP, MAXH = 12;
    var left = 2, plotW = W - 4, slot = plotW / 7, barW = 22;
    var out = [];
    var aria = [];
    out.push('<line class="bar-base" x1="2" y1="' + BASE + '" x2="' + (W - 2) + '" y2="' + BASE + '"></line>');
    var targetY = BASE - (7.5 / MAXH) * H;
    out.push('<line class="bar-target" x1="2" y1="' + targetY.toFixed(1) + '" x2="' + (W - 2) + '" y2="' + targetY.toFixed(1) + '"></line>');
    for (var i = 0; i < days.length; i++) {
      var d = days[i];
      var cx = left + slot * i + slot / 2;
      var isToday = i === days.length - 1;
      if (d.has) {
        var clipped = Math.min(d.h, MAXH);
        var bh = Math.max(2, clipped / MAXH * H);
        var y = BASE - bh;
        out.push('<rect class="bar-rect' + (isToday ? ' is-today' : '') + '" x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW + '" height="' + bh.toFixed(1) + '" rx="4"></rect>');
        out.push('<text class="bar-val" x="' + cx.toFixed(1) + '" y="' + Math.max(11, y - 4).toFixed(1) + '">' + esc(SC.fmtDurClock(d.min)) + '</text>');
        aria.push(d.label + ' ' + d.weekday + ' ' + SC.fmtDur(d.min));
      } else {
        out.push('<rect class="bar-rect is-empty" x="' + (cx - barW / 2).toFixed(1) + '" y="' + (BASE - 2) + '" width="' + barW + '" height="2" rx="1"></rect>');
        out.push('<text class="bar-val is-empty" x="' + cx.toFixed(1) + '" y="' + (BASE - 7) + '">—</text>');
        aria.push(d.label + ' ' + d.weekday + ' 기록 없음');
      }
      out.push('<text class="bar-day' + (isToday ? ' is-today' : '') + '" x="' + cx.toFixed(1) + '" y="143">' + esc(d.weekday) + '</text>');
      out.push('<text class="bar-day" x="' + cx.toFixed(1) + '" y="156" style="font-size:8.5px;font-weight:600;opacity:.75">' + esc(d.label) + '</text>');
    }
    svg.innerHTML = out.join('');
    svg.setAttribute('aria-label', '최근 7일 수면 시간 차트: ' + aria.join(', '));
  }

  function moodText(m) {
    var o = SC.moodOf(m);
    return o ? (o.emoji + ' ' + o.label) : '';
  }

  function renderList() {
    var recs = SC.sortRecordsDesc(state.records);
    var total = recs.length;
    var w7 = SC.windowRecords(state.records, todayKey(), 7).length;
    $('logSummary').textContent = total
      ? ('전체 ' + total + '개 · 최근 7일 ' + w7 + '개 · 날짜 최신순')
      : '전체 0개';
    var empty = total === 0;
    $('logEmpty').hidden = !empty;
    $('logList').hidden = empty;
    if (empty) { $('logList').innerHTML = ''; return; }

    $('logList').innerHTML = recs.map(function (r) {
      var dur = SC.recordDuration(r);
      var cls = dur < SC.ADULT_MIN_MIN ? 'is-low' : (dur < SC.TARGET_SLEEP_MIN ? 'is-mid' : 'is-good');
      var wd = SC.weekdayOf(r.date);
      var memo = r.memo ? '<p class="rec-memo">' + esc(r.memo) + '</p>' : '';
      return '<li class="record-item ' + cls + '" data-id="' + esc(r.id) + '">' +
        '<div class="rec-top">' +
          '<span class="rec-date">' + esc(r.date) + ' (' + esc(wd) + ')</span>' +
          '<span class="rec-dur">' + esc(SC.fmtDur(dur)) + '</span>' +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(r.date) + ' 수면 기록 삭제">✕ 삭제</button>' +
        '</div>' +
        '<p class="rec-line"><span class="rec-input">' + esc(r.bed) + '</span><span class="rec-arrow">→</span><span class="rec-input">' + esc(r.wake) + '</span>' +
          '<span class="rec-arrow"> · </span><span class="rec-mood">' + esc(moodText(r.mood)) + '</span></p>' +
        memo +
        '</li>';
    }).join('');
  }

  function renderLog() {
    renderStats();
    renderChart();
    renderList();
  }

  function renderAll() {
    renderWake();
    renderBed();
    renderLog();
  }

  /* ── 기록 추가 · 삭제 ───────────────────────────────────── */
  function renderMoodReadout() {
    var o = SC.moodOf(ui.mood);
    $('moodReadout').textContent = '기분: ' + (o ? (o.emoji + ' ' + o.label + ' (' + o.v + ')') : '—');
  }
  function setMood(v) {
    ui.mood = Number(v);
    paintPressed($('moodSeg'), 'data-mood', String(ui.mood));
    renderMoodReadout();
    showErr('moodErr', '');
  }

  function addFromForm() {
    clearErrs(['logDateErr', 'bedTimeErr', 'wakeTimeLogErr', 'moodErr']);
    var input = {
      date: $('logDate').value,
      bed: $('bedTime').value,
      wake: $('wakeTimeLog').value,
      mood: ui.mood,
      memo: $('logMemo').value
    };
    var built = SC.buildRecord(input, Date.now(), todayKey(), state.records);
    if (!built.ok) {
      if (built.field === 'date') showErr('logDateErr', built.error);
      else if (built.field === 'bed') showErr('bedTimeErr', built.error);
      else if (built.field === 'wake') showErr('wakeTimeLogErr', built.error);
      else if (built.field === 'mood') showErr('moodErr', built.error);
      toast(built.error);
      return;
    }
    var existed = !!SC.findRecordByDate(state.records, built.item.date);
    state.records = SC.addRecord(state.records, built.item);
    saveState();
    $('logMemo').value = '';
    renderLog();
    renderDebt();
    var dur = SC.recordDuration(built.item);
    toast((existed ? '‘' + built.item.date + '’ 기록을 바꿨어요 · ' : '‘' + built.item.date + '’ 수면 기록을 추가했어요 · ') + SC.fmtDur(dur));
  }

  function deleteById(id) {
    var r = SC.findRecord(state.records, id);
    if (!r) return;
    var dur = SC.recordDuration(r);
    askConfirm('이 수면 기록을 지울까요?\n' + r.date + ' (' + SC.weekdayOf(r.date) + ') · ' + r.bed + ' → ' + r.wake + ' · ' + SC.fmtDur(dur), '삭제', function () {
      state.records = SC.deleteRecord(state.records, id);
      saveState();
      renderLog();
      renderDebt();
      toast('수면 기록을 지웠어요');
    });
  }

  function setTab(tab) {
    ui.tab = tab;
    ['wake', 'bed'].forEach(function (t) {
      var panel = $(t + 'Panel');
      if (panel) panel.hidden = t !== tab;
    });
    paintPressed($('tabSeg'), 'data-tab', tab);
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

  /* ── 이벤트 ─────────────────────────────────────────────── */
  function bindEvents() {
    /* 탭 */
    $('tabSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-tab]');
      if (b) setTab(b.getAttribute('data-tab'));
    });

    /* 잠드는 데 걸리는 시간 (공통) */
    $('latencyMin').addEventListener('input', function () { renderWake(); renderBed(); });
    $('latencyMin').addEventListener('change', function () { renderWake(); renderBed(); });
    $('latencyQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-lat]');
      if (!b) return;
      $('latencyMin').value = b.getAttribute('data-lat');
      renderWake();
      renderBed();
    });

    /* 탭 A */
    $('sleepNow').addEventListener('input', renderWake);
    $('sleepNow').addEventListener('change', renderWake);
    $('nowBtn').addEventListener('click', function () {
      $('sleepNow').value = SC.kstHM(Date.now());
      renderWake();
    });
    $('sleepNowQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-hm]');
      if (!b) return;
      $('sleepNow').value = b.getAttribute('data-hm');
      renderWake();
    });

    /* 탭 B */
    $('wakeTarget').addEventListener('input', renderBed);
    $('wakeTarget').addEventListener('change', renderBed);
    $('wakeTargetQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-hm]');
      if (!b) return;
      $('wakeTarget').value = b.getAttribute('data-hm');
      renderBed();
    });

    /* 기록장 — 기분 */
    $('moodSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-mood]');
      if (b) setMood(b.getAttribute('data-mood'));
    });

    /* 기록장 — 추가 */
    $('logAdd').addEventListener('click', addFromForm);
    $('logMemo').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addFromForm(); }
    });
    ['logDate', 'bedTime', 'wakeTimeLog'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (id === 'logDate') showErr('logDateErr', '');
        else if (id === 'bedTime') showErr('bedTimeErr', '');
        else showErr('wakeTimeLogErr', '');
      });
    });
    $('logList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (li) deleteById(li.getAttribute('data-id'));
    });

    /* 데이터 관리 */
    $('csvBtn').addEventListener('click', function () {
      download('sleep-cycle-log-' + todayKey() + '.csv', SC.toCsv(state.records), 'text/csv;charset=utf-8');
      toast('CSV 파일을 내려받았어요');
    });
    $('exportBtn').addEventListener('click', function () {
      download('sleep-cycle-backup-' + todayKey() + '.json', JSON.stringify(SC.toBackup(state), null, 2), 'application/json');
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
        $('latencyMin').value = String(state.latencyMin);
        syncLatencyChips(state.latencyMin);
        renderAll();
        toast('수면 기록 ' + state.records.length + '개를 가져왔어요');
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('resetBtn').addEventListener('click', function () {
      askConfirm('저장한 수면 기록 ' + state.records.length + '개를 모두 지울까요?\n되돌릴 수 없어요.', '전체 초기화', function () {
        state = SC.defaultState();
        saveState();
        $('latencyMin').value = String(state.latencyMin);
        syncLatencyChips(state.latencyMin);
        renderAll();
        toast('모든 수면 기록을 지웠어요');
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
    /* 기본값 */
    $('latencyMin').value = String(state.latencyMin);
    $('sleepNow').value = SC.kstHM(Date.now());
    $('wakeTarget').value = '07:00';
    $('logDate').value = today;
    $('logDate').setAttribute('max', today);
    $('bedTime').value = '23:30';
    $('wakeTimeLog').value = '07:00';
    $('logMemo').value = '';

    renderLatencyQuick();
    renderSleepNowQuick();
    renderWakeTargetQuick();
    syncLatencyChips(state.latencyMin);
    setMood(3);
    paintPressed($('tabSeg'), 'data-tab', ui.tab);
    bindConfirm();
    bindEvents();
    initTheme();
    setTab(ui.tab);
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
