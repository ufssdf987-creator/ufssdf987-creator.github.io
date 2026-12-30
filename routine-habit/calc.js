/*!
 * calc.js — 습관·루틴 체크 캘린더 (93호 /routine-habit/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.RoutineCalc 로 노출합니다.
 *
 * 규칙 (이 앱의 단일 기준 — tests/test_calc.py 가 독립 구현으로 대조)
 *  · 날짜 키는 'YYYY-MM-DD' (기기 현지 날짜). new Date(y, m, d, 12) 정오 기준이라
 *    자정·시간대 경계로 날짜가 밀리지 않습니다.
 *  · 습관 하나 = { id, name, emoji, color, days:[0..6], memo, createdAt, presetId }
 *      days: 목표 요일(일=0 … 토=6). 7개=매일, 1~5=평일, 0·6=주말, 그 외=커스텀.
 *  · 기록 = records['YYYY-MM-DD'] = [습관 id, ...]  (그 날 체크한 습관 목록)
 *  · 오늘 완료 N/M — 오늘(N)이 목표 요일인 습관 M개 중 체크한 습관 N개.
 *      목표 요일이 아닌 날에 체크한 '보너스' 체크는 N/M 에 들어가지 않습니다.
 *  · 연속 스트릭(current/best) — 그 습관의 '목표 요일'만 연속으로 셉니다.
 *      · 목표 요일이 아닌 날은 건너뜁니다(연속이 끊기지 않음).
 *      · 오늘은 아직 끝나지 않은 날: 오늘 목표 요일이고 아직 체크 전이어도
 *        어제까지의 연속은 끊지 않습니다(오늘 체크하면 +1).
 *      · 목표 요일인데 체크가 없는 지난 날(오늘 이전)에서 연속이 끊깁니다.
 *      · 목표 요일이 아닌 날에 체크한 보너스 체크는 '누적 완료일'에는 들어가지만
 *        연속 스트릭에는 포함되지 않습니다(끊지도 않습니다).
 *      · 기록 구간 = min(습관 createdAt, 그 습관의 가장 이른 체크일) ~ 오늘.
 *  · 최고 연속 스트릭(best) — 같은 규칙으로 기록 구간 전체에서 가장 길었던 연속 일수.
 *  · 이번 달 달성률(%) — 이번 달 1일 ~ 오늘(또는 그 달 말일) 사이,
 *      각 습관의 목표 요일 날 수(목표일) 합계 중 체크한 날 수(완료) 합계의 비율.
 *      습관을 만든 날(createdAt) 이전의 날은 그 습관의 목표일에서 뺍니다.
 *      반올림(정수 %). 목표일이 0이면 rate=null(표시 '—').
 *  · 잔디 히트맵 — 최근 12주(12열 × 일~토 7행 = 84칸), 마지막 열이 이번 주.
 *      오늘 이후(미래) 칸은 비웁니다.
 *      · 전체 모드: 그 날 목표 습관 중 체크 비율 → 4단계(0.34/0.67/1 미만/전체).
 *      · 습관 하나 모드: 체크=4, 목표 요일 미체크=miss, 비목표=off.
 *  · 월간 달력 — monthMatrix(y, m0): 일요일 시작, 7칸 단위 주(weeks).
 *
 * 주의: 이 앱은 기록 도구이며, 건강·의학적 조언을 하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-30';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var DAY_DAILY = [0, 1, 2, 3, 4, 5, 6];
  var DAY_WEEKDAY = [1, 2, 3, 4, 5];
  var DAY_WEEKEND = [0, 6];
  var MAX_HABITS = 30;
  var NAME_MAX = 24;
  var MEMO_MAX = 40;
  var ID_MAX = 40;
  var HEAT_WEEKS = 12;
  var MAX_SPAN = 4000; /* 스트릭 순회 안전 상한(약 10년) */

  var COLORS = [
    '#3BA7F0', '#3DBB8E', '#C5A46D', '#A78BFA', '#F2727A',
    '#F0A63B', '#7C8CF8', '#E58BC2', '#67C6C0', '#E0664A'
  ];

  /* ── 날짜 도우미 ──────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    var d = new Date(y, mo - 1, da, 12, 0, 0);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }

  function isValidKey(key) { return !!parseKey(key); }

  function addDays(key, n) {
    var d = parseKey(key);
    if (!d) return key;
    d.setDate(d.getDate() + Number(n || 0));
    return toKey(d);
  }

  /* b − a (일). 시간대·서머타임 영향 없이 UTC 자정으로 계산 */
  function diffDays(a, b) {
    var da = parseKey(a), db = parseKey(b);
    if (!da || !db) return NaN;
    var ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
    var ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
    return Math.round((ub - ua) / 86400000);
  }

  function weekdayOf(key) {
    var d = parseKey(key);
    return d ? d.getDay() : -1;
  }

  function daysInMonth(year, month0) {
    return new Date(year, month0 + 1, 0).getDate();
  }

  /* month0: 0(1월)~11(12월). 일요일 시작. cells 는 7의 배수 길이, 빈칸은 null.
     셀: { key, day, weekday } */
  function monthMatrix(year, month0) {
    var first = new Date(year, month0, 1, 12, 0, 0);
    var startDow = first.getDay();
    var dim = daysInMonth(year, month0);
    var total = Math.ceil((startDow + dim) / 7) * 7;
    var cells = [];
    for (var i = 0; i < total; i++) {
      var dnum = i - startDow + 1;
      if (dnum < 1 || dnum > dim) { cells.push(null); continue; }
      cells.push({
        key: year + '-' + pad2(month0 + 1) + '-' + pad2(dnum),
        day: dnum,
        weekday: (startDow + dnum - 1) % 7
      });
    }
    return { year: year, month0: month0, startDow: startDow, days: dim, cells: cells };
  }

  /* ── 목표 요일 ────────────────────────────────────────────── */
  function normDays(arr) {
    if (!(typeof Array !== 'undefined' && Array.isArray(arr))) return DAY_DAILY.slice();
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var n = Number(arr[i]);
      if (n >= 0 && n <= 6 && Math.floor(n) === n && out.indexOf(n) < 0) out.push(n);
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function daysTypeOf(days) {
    var d = normDays(days);
    var s = d.join(',');
    if (s === '0,1,2,3,4,5,6') return 'daily';
    if (s === '1,2,3,4,5') return 'weekday';
    if (s === '0,6') return 'weekend';
    return 'custom';
  }

  function daysLabel(days) {
    var d = normDays(days);
    if (!d.length) return '목표 요일 없음';
    if (d.join(',') === '0,1,2,3,4,5,6') return '매일';
    if (d.join(',') === '1,2,3,4,5') return '평일';
    if (d.join(',') === '0,6') return '주말';
    var names = [];
    for (var i = 0; i < d.length; i++) names.push(WEEKDAYS[d[i]]);
    return names.join('·') + ' (커스텀)';
  }

  function isScheduled(habit, key) {
    if (!habit) return false;
    var wd = weekdayOf(key);
    if (wd < 0) return false;
    var days = habit.days || [];
    return days.indexOf(wd) >= 0;
  }

  /* ── 상태 ────────────────────────────────────────────────── */
  function defaultState() {
    return { v: 1, habits: [], records: {} };
  }

  function sanitizeHabit(h) {
    if (!h || typeof h !== 'object') return null;
    var name = String(h.name == null ? '' : h.name).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
    if (!name) return null;
    var id = String(h.id == null ? '' : h.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, ID_MAX);
    if (!id) return null;
    var color = /^#[0-9a-fA-F]{6}$/.test(String(h.color || '')) ? String(h.color) : COLORS[0];
    var emoji = String(h.emoji == null ? '' : h.emoji).trim().slice(0, 8) || '✅';
    var memo = String(h.memo == null ? '' : h.memo).replace(/\s+/g, ' ').trim().slice(0, MEMO_MAX);
    var createdAt = isValidKey(h.createdAt) ? String(h.createdAt) : null;
    var presetId = String(h.presetId == null ? '' : h.presetId).replace(/[^a-z0-9_-]/g, '').slice(0, 24) || null;
    return {
      id: id, name: name, emoji: emoji, color: color,
      days: normDays(h.days), memo: memo, createdAt: createdAt, presetId: presetId
    };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var habits = [];
    var seen = {};
    var list = Array.isArray(src.habits) ? src.habits : [];
    for (var i = 0; i < list.length && habits.length < MAX_HABITS; i++) {
      var h = sanitizeHabit(list[i]);
      if (!h || seen[h.id]) continue;
      seen[h.id] = true;
      habits.push(h);
    }
    var records = {};
    var rec = (src.records && typeof src.records === 'object') ? src.records : {};
    for (var k in rec) {
      if (!Object.prototype.hasOwnProperty.call(rec, k) || !isValidKey(k)) continue;
      var ids = Array.isArray(rec[k]) ? rec[k] : [];
      var keep = [];
      for (var j = 0; j < ids.length; j++) {
        var id = String(ids[j]);
        if (seen[id] && keep.indexOf(id) < 0) keep.push(id);
      }
      if (keep.length) records[k] = keep;
    }
    return { v: 1, habits: habits, records: records };
  }

  /* ── 체크(기록) ───────────────────────────────────────────── */
  function isDone(records, key, habitId) {
    var arr = records && records[key];
    return !!arr && arr.indexOf(habitId) >= 0;
  }

  /* 원본을 바꾸지 않고 새 records 를 돌려줍니다(빈 날짜 키는 남기지 않음). */
  function setDone(records, key, habitId, done) {
    var out = {};
    var k;
    for (k in records) {
      if (Object.prototype.hasOwnProperty.call(records, k)) out[k] = records[k].slice();
    }
    var arr = out[key] ? out[key].slice() : [];
    var idx = arr.indexOf(habitId);
    if (done && idx < 0) arr.push(habitId);
    if (!done && idx >= 0) arr.splice(idx, 1);
    if (arr.length) out[key] = arr; else delete out[key];
    return out;
  }

  function toggleDone(records, key, habitId) {
    var next = !isDone(records, key, habitId);
    return { records: setDone(records, key, habitId, next), done: next };
  }

  /* 습관을 지우면 그 습관 id 를 모든 날짜 기록에서 뺍니다. */
  function removeHabitFromRecords(records, habitId) {
    var out = {};
    for (var k in records) {
      if (!Object.prototype.hasOwnProperty.call(records, k)) continue;
      var arr = records[k].filter(function (id) { return id !== habitId; });
      if (arr.length) out[k] = arr;
    }
    return out;
  }

  /* ── 오늘 통계 ────────────────────────────────────────────── */
  /* 습관을 만든 날(createdAt)보다 이전 날짜는 어떤 통계에도 넣지 않습니다. */
  function existsOn(habit, key) {
    return !(habit && habit.createdAt && key < habit.createdAt);
  }

  function scheduledHabitsOn(habits, key) {
    var out = [];
    for (var i = 0; i < (habits || []).length; i++) {
      if (existsOn(habits[i], key) && isScheduled(habits[i], key)) out.push(habits[i]);
    }
    return out;
  }

  /* done: 오늘 목표 습관 중 체크, total: 오늘 목표 습관 수,
     extra: 목표 요일이 아닌데 체크한 보너스 수, rate: 0~100 또는 null */
  function todayStats(habits, records, key) {
    var total = 0, done = 0, extra = 0;
    var list = habits || [];
    for (var i = 0; i < list.length; i++) {
      var h = list[i];
      if (!existsOn(h, key)) continue;
      var d = isDone(records, key, h.id);
      if (isScheduled(h, key)) { total++; if (d) done++; }
      else if (d) extra++;
    }
    return { done: done, total: total, extra: extra, rate: total ? Math.round(done / total * 100) : null };
  }

  /* ── 스트릭 ──────────────────────────────────────────────── */
  function historyStart(habit, records, todayKey) {
    var start = (habit.createdAt && isValidKey(habit.createdAt)) ? habit.createdAt : todayKey;
    if (start > todayKey) start = todayKey;
    for (var k in records) {
      if (!Object.prototype.hasOwnProperty.call(records, k)) continue;
      if (isDone(records, k, habit.id) && k < start) start = k;
    }
    return start;
  }

  /* { current, best, total, lastDone, doneToday, scheduledToday } */
  function streakOf(habit, records, todayKey) {
    if (!habit) return { current: 0, best: 0, total: 0, lastDone: null, doneToday: false, scheduledToday: false };
    var start = historyStart(habit, records, todayKey);
    var run = 0, best = 0, total = 0, lastDone = null;
    var d = start, n = 0;
    while (d <= todayKey && n < MAX_SPAN) {
      var done = isDone(records, d, habit.id);
      if (done) { total++; lastDone = d; }
      if (isScheduled(habit, d)) {
        if (done) {
          run++;
          if (run > best) best = run;
        } else if (d !== todayKey) {
          run = 0;
        }
      }
      d = addDays(d, 1);
      n++;
    }
    var cur = 0, k = todayKey, m = 0;
    while (k >= start && m < MAX_SPAN) {
      if (isScheduled(habit, k)) {
        var dn = isDone(records, k, habit.id);
        if (dn) cur++;
        else if (k !== todayKey) break;
      }
      k = addDays(k, -1);
      m++;
    }
    return {
      current: cur, best: best, total: total, lastDone: lastDone,
      doneToday: isDone(records, todayKey, habit.id),
      scheduledToday: isScheduled(habit, todayKey)
    };
  }

  /* 습관 전체에서 가장 긴 최고 기록/현재 연속 */
  function highlights(habits, records, todayKey) {
    var best = { days: 0, habitId: null };
    var cur = { days: 0, habitId: null };
    var list = habits || [];
    for (var i = 0; i < list.length; i++) {
      var s = streakOf(list[i], records, todayKey);
      if (s.best > best.days) { best.days = s.best; best.habitId = list[i].id; }
      if (s.current > cur.days) { cur.days = s.current; cur.habitId = list[i].id; }
    }
    return { best: best, current: cur };
  }

  /* ── 월간 달성률 ──────────────────────────────────────────── */
  function habitMonthStats(habit, records, year, month0, todayKey) {
    var dim = daysInMonth(year, month0);
    var startKey = year + '-' + pad2(month0 + 1) + '-01';
    var endKey = year + '-' + pad2(month0 + 1) + '-' + pad2(dim);
    if (endKey > todayKey) endKey = todayKey;
    var from = startKey;
    if (habit.createdAt && habit.createdAt > from) from = habit.createdAt;
    var scheduled = 0, completed = 0;
    if (from <= endKey) {
      var d = from, n = 0;
      while (d <= endKey && n < 40) {
        if (isScheduled(habit, d)) {
          scheduled++;
          if (isDone(records, d, habit.id)) completed++;
        }
        d = addDays(d, 1);
        n++;
      }
    }
    return {
      scheduled: scheduled, completed: completed,
      rate: scheduled ? Math.round(completed / scheduled * 100) : null
    };
  }

  function monthStatsAll(habits, records, year, month0, todayKey) {
    var scheduled = 0, completed = 0;
    var list = habits || [];
    for (var i = 0; i < list.length; i++) {
      var s = habitMonthStats(list[i], records, year, month0, todayKey);
      scheduled += s.scheduled;
      completed += s.completed;
    }
    return {
      scheduled: scheduled, completed: completed,
      rate: scheduled ? Math.round(completed / scheduled * 100) : null
    };
  }

  /* ── 잔디 히트맵 ──────────────────────────────────────────── */
  /* 최근 weeks 주: 열=주(일~토), 마지막 열이 오늘 포함 주. */
  function heatmapWindow(todayKey, weeks) {
    var w = weeks || HEAT_WEEKS;
    var todayWd = weekdayOf(todayKey);
    if (todayWd < 0) todayWd = 0;
    var thisSunday = addDays(todayKey, -todayWd);
    var firstSunday = addDays(thisSunday, -7 * (w - 1));
    var columns = [];
    for (var c = 0; c < w; c++) {
      var cells = [];
      for (var r = 0; r < 7; r++) {
        var key = addDays(firstSunday, c * 7 + r);
        cells.push({
          key: key,
          day: Number(key.slice(8, 10)),
          month: Number(key.slice(5, 7)),
          weekday: r,
          future: key > todayKey,
          today: key === todayKey
        });
      }
      columns.push({ cells: cells });
    }
    return {
      weeks: w, startKey: firstSunday, endKey: addDays(firstSunday, w * 7 - 1),
      todayKey: todayKey, columns: columns
    };
  }

  /* 체크 비율 → 0~4 단계 */
  function heatLevel(ratio) {
    var r = Number(ratio);
    if (!isFinite(r) || r <= 0) return 0;
    if (r < 0.34) return 1;
    if (r < 0.67) return 2;
    if (r < 1) return 3;
    return 4;
  }

  function findHabit(habits, id) {
    var list = habits || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* columns[열][행]: { key, day, weekday, future, today, scheduled, done, level, miss, off, ratio }
     habitId 가 있으면 그 습관 하나, 없으면(전체) 하루 달성률 4단계. */
  function heatmapData(habits, records, todayKey, habitId, weeks) {
    var w = weeks || HEAT_WEEKS;
    var win = heatmapWindow(todayKey, w);
    var habit = habitId ? findHabit(habits, habitId) : null;
    var columns = [];
    for (var c = 0; c < w; c++) {
      var cells = [];
      for (var r = 0; r < 7; r++) {
        var src = win.columns[c].cells[r];
        var cell = {
          key: src.key, day: src.day, weekday: src.weekday,
          future: src.future, today: src.today,
          scheduled: false, done: false, level: 0, miss: false, off: false, ratio: 0
        };
        if (!src.future) {
          if (habit) {
            var before = !existsOn(habit, src.key);
            var sch = !before && isScheduled(habit, src.key);
            var dn = isDone(records, src.key, habit.id);
            cell.scheduled = sch;
            cell.done = dn;
            cell.level = dn ? 4 : 0;
            cell.ratio = dn ? 1 : 0;
            cell.miss = sch && !dn;
            cell.off = !sch && !dn;
          } else {
            var st = todayStats(habits, records, src.key);
            cell.scheduled = st.total > 0;
            cell.done = st.done > 0;
            cell.ratio = st.total > 0 ? (st.done / st.total) : 0;
            cell.level = st.total > 0 ? heatLevel(cell.ratio) : 0;
            cell.miss = st.total > 0 && st.done === 0;
            cell.off = st.total === 0;
          }
        }
        cells.push(cell);
      }
      columns.push(cells);
    }
    return {
      weeks: w, habitId: habit ? habit.id : null,
      startKey: win.startKey, endKey: win.endKey, todayKey: todayKey, columns: columns
    };
  }

  /* ── 공유 요약 텍스트 ─────────────────────────────────────── */
  function fmtPct(rate) {
    return (rate == null || !isFinite(rate)) ? '—' : (Math.round(rate) + '%');
  }

  function summaryText(habits, records, todayKey, siteUrl) {
    var d = parseKey(todayKey);
    var wd = d ? WEEKDAYS[d.getDay()] : '';
    var dateLabel = d ? (d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + wd + ')') : todayKey;
    var list = habits || [];
    var ts = todayStats(list, records, todayKey);
    var hl = highlights(list, records, todayKey);
    var ms = d ? monthStatsAll(list, records, d.getFullYear(), d.getMonth(), todayKey) : { rate: null };
    var lines = [];
    lines.push('📅 습관·루틴 기록 · ' + dateLabel);
    lines.push('오늘 완료 ' + ts.done + '/' + ts.total + ' · 최고 연속 ' + hl.best.days + '일 · 이번 달 달성률 ' + fmtPct(ms.rate));
    if (!list.length) {
      lines.push('아직 등록한 습관이 없어요.');
    } else {
      lines.push('');
      for (var i = 0; i < list.length; i++) {
        var h = list[i];
        var st = streakOf(h, records, todayKey);
        lines.push(h.emoji + ' ' + h.name + ' — 연속 ' + st.current + '일 (최고 ' + st.best + '일 · 누적 ' + st.total + '일)');
      }
    }
    if (siteUrl) {
      lines.push('');
      lines.push('기록: ' + siteUrl);
    }
    return lines.join('\n');
  }

  /* ── 백업 ────────────────────────────────────────────────── */
  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: 'routine-habit', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === 'routine-habit' && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (obj.habits != null || obj.records != null) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    DAY_DAILY: DAY_DAILY,
    DAY_WEEKDAY: DAY_WEEKDAY,
    DAY_WEEKEND: DAY_WEEKEND,
    MAX_HABITS: MAX_HABITS,
    NAME_MAX: NAME_MAX,
    MEMO_MAX: MEMO_MAX,
    HEAT_WEEKS: HEAT_WEEKS,
    COLORS: COLORS,
    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    daysInMonth: daysInMonth, monthMatrix: monthMatrix,
    normDays: normDays, daysTypeOf: daysTypeOf, daysLabel: daysLabel, isScheduled: isScheduled, existsOn: existsOn,
    defaultState: defaultState, sanitizeHabit: sanitizeHabit, sanitizeState: sanitizeState,
    isDone: isDone, setDone: setDone, toggleDone: toggleDone, removeHabitFromRecords: removeHabitFromRecords,
    scheduledHabitsOn: scheduledHabitsOn, todayStats: todayStats,
    historyStart: historyStart, streakOf: streakOf, highlights: highlights,
    habitMonthStats: habitMonthStats, monthStatsAll: monthStatsAll,
    heatmapWindow: heatmapWindow, heatLevel: heatLevel, heatmapData: heatmapData,
    findHabit: findHabit,
    fmtPct: fmtPct, summaryText: summaryText,
    toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RoutineCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
