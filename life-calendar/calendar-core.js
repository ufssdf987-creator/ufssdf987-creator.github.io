/*!
 * calendar-core.js — 2027 생활 캘린더 순수 로직 (날짜·공휴일·반복·D-Day·ICS)
 * 화면(DOM)과 분리되어 있어 quickjs 로 단독 검산합니다: apps/life-calendar/tests/test_core.py
 * 모든 날짜 계산은 UTC 자정 기준(일수 차이 = 정확한 정수)으로 시간대·서머타임 영향을 받지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA = root.LifeCalendarData || {};
  var HOLIDAYS = DATA.HOLIDAYS || {};
  var ANNIVERSARIES = DATA.ANNIVERSARIES || [];
  var CATEGORIES = DATA.CATEGORIES || [];
  var REPEAT_LABEL = DATA.REPEAT_LABEL || { none: '없음', weekly: '매주', monthly: '매월', yearly: '매년' };
  var VALID_REPEAT = { none: 1, weekly: 1, monthly: 1, yearly: 1 };
  var WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }

  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  function parseISO(iso) {
    if (typeof iso !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12) return null;
    if (d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }
  function isValidISO(iso) { return !!parseISO(iso); }

  function toISO(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }

  function utcMs(iso) {
    var p = parseISO(iso);
    if (!p) return NaN;
    return Date.UTC(p.y, p.m - 1, p.d);
  }
  function fromMs(ms) {
    var dt = new Date(ms);
    return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  function addDays(iso, n) {
    var ms = utcMs(iso);
    if (isNaN(ms)) return null;
    return fromMs(ms + n * 86400000);
  }
  /** b − a (일). 양수면 b가 a보다 미래. */
  function diffDays(a, b) {
    return Math.round((utcMs(b) - utcMs(a)) / 86400000);
  }
  function dow(iso) {
    var p = parseISO(iso);
    return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  }
  function weekdayKo(iso) { return WEEK_KO[dow(iso)]; }

  function addMonthsClamped(iso, k) {
    var p = parseISO(iso);
    if (!p) return null;
    var total = p.y * 12 + (p.m - 1) + k;
    var y = Math.floor(total / 12);
    var m = total - y * 12 + 1;
    var d = Math.min(p.d, daysInMonth(y, m));
    return toISO(y, m, d);
  }
  function addYearsClamped(iso, k) {
    var p = parseISO(iso);
    if (!p) return null;
    var y = p.y + k;
    var d = Math.min(p.d, daysInMonth(y, p.m));
    return toISO(y, p.m, d);
  }

  // ── 공휴일·기념일 ─────────────────────────────────────────────
  var HOLIDAY_MAP = {};
  Object.keys(HOLIDAYS).forEach(function (y) {
    (HOLIDAYS[y] || []).forEach(function (h) { HOLIDAY_MAP[h.d] = h; });
  });
  var ANNIV_MAP = {};
  ANNIVERSARIES.forEach(function (a) { ANNIV_MAP[pad2(a.m) + '-' + pad2(a.d)] = a.n; });

  function holidayInfo(iso) { return HOLIDAY_MAP[iso] || null; }
  function hasHolidayYear(year) { return Array.isArray(HOLIDAYS[String(year)]); }
  function holidaysOfYear(year) { return (HOLIDAYS[String(year)] || []).slice(); }
  function anniversaryInfo(iso) {
    var p = parseISO(iso);
    if (!p) return null;
    var n = ANNIV_MAP[pad2(p.m) + '-' + pad2(p.d)];
    return n ? { name: n } : null;
  }
  function holidayLabel(info) {
    if (!info) return '';
    if (info.t === 'substitute') return '대체공휴일 · ' + info.n.replace(/^대체공휴일\(|\)$/g, '');
    if (info.t === 'election') return '선거일 · ' + info.n;
    return info.n;
  }
  function isWeekend(iso) { var w = dow(iso); return w === 0 || w === 6; }
  function isRedDay(iso) { return dow(iso) === 0 || !!holidayInfo(iso); }

  function holidayCounts(year) {
    var list = HOLIDAYS[String(year)] || [];
    var substitute = 0, weekday = 0, weekend = 0;
    list.forEach(function (h) {
      if (h.t === 'substitute') substitute += 1;
      var w = dow(h.d);
      if (w === 0 || w === 6) weekend += 1; else weekday += 1;
    });
    return { total: list.length, substitute: substitute, weekday: weekday, weekend: weekend };
  }

  /** fromIso 당일 포함, 다음 공휴일. 내장 범위(2026~2027) 밖이면 null */
  function nextHoliday(fromIso) {
    var all = [];
    Object.keys(HOLIDAYS).forEach(function (y) {
      (HOLIDAYS[y] || []).forEach(function (h) { all.push(h); });
    });
    all.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    for (var i = 0; i < all.length; i++) {
      var df = diffDays(fromIso, all[i].d);
      if (df >= 0) return { date: all[i].d, name: all[i].n, type: all[i].t, diff: df };
    }
    return null;
  }

  // ── D-Day ────────────────────────────────────────────────────
  function ddayLabel(diff) {
    if (diff === 0) return 'D-DAY';
    return diff > 0 ? 'D-' + diff : 'D+' + Math.abs(diff);
  }

  /** fromIso 당일 포함, 반복 일정의 다음 발생일(시작일). 없으면 null */
  function nextOccurrence(ev, fromIso) {
    if (!ev || !isValidISO(ev.start)) return null;
    var start = ev.start;
    var rep = ev.repeat || 'none';
    if (rep === 'none') return start;
    if (diffDays(start, fromIso) <= 0) return start;
    var k, cand, sp, fp;
    if (rep === 'weekly') {
      k = Math.ceil(diffDays(start, fromIso) / 7);
      return addDays(start, 7 * k);
    }
    if (rep === 'monthly') {
      sp = parseISO(start); fp = parseISO(fromIso);
      k = (fp.y - sp.y) * 12 + (fp.m - sp.m);
      if (k < 0) k = 0;
      cand = addMonthsClamped(start, k);
      while (diffDays(cand, fromIso) > 0) { k += 1; cand = addMonthsClamped(start, k); }
      return cand;
    }
    if (rep === 'yearly') {
      sp = parseISO(start); fp = parseISO(fromIso);
      k = fp.y - sp.y;
      if (k < 0) k = 0;
      cand = addYearsClamped(start, k);
      while (diffDays(cand, fromIso) > 0) { k += 1; cand = addYearsClamped(start, k); }
      return cand;
    }
    return start;
  }

  /** 고정(pin) 일정의 D-Day 목록 — 다가오는 순(가까운 순) → 지난 날(D+가 작은 순) */
  function computeDdays(events, todayIso) {
    var list = [];
    (events || []).forEach(function (ev) {
      if (!ev || !ev.pin || !isValidISO(ev.start)) return;
      var target = nextOccurrence(ev, todayIso);
      if (!target) return;
      var diff = diffDays(todayIso, target);
      list.push({ event: ev, date: target, diff: diff, label: ddayLabel(diff) });
    });
    list.sort(function (a, b) {
      var ap = a.diff < 0 ? 1 : 0, bp = b.diff < 0 ? 1 : 0;
      if (ap !== bp) return ap - bp;
      return ap === 0 ? a.diff - b.diff : b.diff - a.diff;
    });
    return list;
  }

  // ── 반복 발생(occurrence) ────────────────────────────────────
  function eventRange(ev) {
    var start = ev.start;
    var end = isValidISO(ev.end) && diffDays(ev.start, ev.end) >= 0 ? ev.end : start;
    return { start: start, end: end, dur: diffDays(start, end) };
  }

  /**
   * ev 가 [rangeStart, rangeEnd] 와 겹치는 발생들을 찾는다.
   * 반환: [{ event, start, end, key, isStart }]
   */
  function expandOccurrences(ev, rangeStart, rangeEnd) {
    var out = [];
    if (!ev || !isValidISO(ev.start)) return out;
    var r = eventRange(ev);
    var start = r.start, dur = r.dur;
    var rep = ev.repeat || 'none';
    function push(occStart) {
      var occEnd = addDays(occStart, dur);
      if (diffDays(occStart, rangeEnd) >= 0 && diffDays(rangeStart, occEnd) >= 0) {
        out.push({ event: ev, start: occStart, end: occEnd, key: ev.id + '@' + occStart, isStart: true });
      }
    }
    if (rep === 'none') { push(start); return out; }

    var k, occStart, maxIter = 2400;
    if (rep === 'weekly') {
      k = 0;
      if (diffDays(start, rangeStart) > 0) k = Math.floor(diffDays(start, rangeStart) / 7) - 1;
      if (k < 0) k = 0;
      for (; k < maxIter; k++) {
        occStart = addDays(start, 7 * k);
        if (diffDays(occStart, rangeEnd) < 0) break; // occStart > rangeEnd
        push(occStart);
      }
    } else if (rep === 'monthly') {
      var sp = parseISO(start), rp = parseISO(rangeStart);
      k = (rp.y - sp.y) * 12 + (rp.m - sp.m) - 1;
      if (k < 0) k = 0;
      for (var i = 0; i < maxIter; i++, k++) {
        occStart = addMonthsClamped(start, k);
        if (diffDays(occStart, rangeEnd) < 0) break;
        push(occStart);
      }
    } else if (rep === 'yearly') {
      var sp2 = parseISO(start), rp2 = parseISO(rangeStart);
      k = rp2.y - sp2.y - 1;
      if (k < 0) k = 0;
      for (var j = 0; j < 400; j++, k++) {
        occStart = addYearsClamped(start, k);
        if (diffDays(occStart, rangeEnd) < 0) break;
        push(occStart);
      }
    }
    return out;
  }

  /** 모든 일정의 발생을 [from, to] 범위에서 모아 날짜순 정렬 */
  function expandRange(events, fromIso, toIso) {
    var out = [];
    (events || []).forEach(function (ev) {
      out = out.concat(expandOccurrences(ev, fromIso, toIso));
    });
    out.sort(function (a, b) {
      if (a.start !== b.start) return a.start < b.start ? -1 : 1;
      return String(a.event.id) < String(b.event.id) ? -1 : (String(a.event.id) > String(b.event.id) ? 1 : 0);
    });
    return out;
  }

  /** 특정 날짜에 걸친 발생 목록 (여러 날 일정은 모든 날에 포함) */
  function occurrencesOnDate(events, iso) {
    return expandRange(events, iso, iso);
  }

  function isDone(ev, occStart) {
    return !!(ev && Array.isArray(ev.doneDates) && ev.doneDates.indexOf(occStart) >= 0);
  }

  // ── 달력 격자 ────────────────────────────────────────────────
  /** 일요일 시작, 그 달을 포함하는 4~6주 격자(28/35/42칸) */
  function buildMonthGrid(year, month) {
    var first = toISO(year, month, 1);
    var offset = dow(first);
    var gridStart = addDays(first, -offset);
    var dim = daysInMonth(year, month);
    var cells = Math.ceil((offset + dim) / 7) * 7;
    var out = [];
    for (var i = 0; i < cells; i++) out.push(addDays(gridStart, i));
    return out;
  }

  function formatKoDate(iso) {
    var p = parseISO(iso);
    if (!p) return '';
    return p.y + '년 ' + p.m + '월 ' + p.d + '일 (' + weekdayKo(iso) + ')';
  }
  function formatMD(iso) {
    var p = parseISO(iso);
    return p ? (p.m + '월 ' + p.d + '일') : '';
  }
  function formatDot(iso) {
    var p = parseISO(iso);
    return p ? (p.y + '.' + pad2(p.m) + '.' + pad2(p.d)) : '';
  }

  function categoryOf(id) {
    for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i];
    return CATEGORIES[CATEGORIES.length - 1];
  }

  // ── 템플릿 기본 날짜 ─────────────────────────────────────────
  function templateDate(tpl, todayIso) {
    var p = parseISO(todayIso);
    if (tpl.day) {
      var y = p.y, m = p.m;
      var d = Math.min(tpl.day, daysInMonth(y, m));
      var cand = toISO(y, m, d);
      if (diffDays(todayIso, cand) < 0) { // cand < today
        var next = addMonthsClamped(toISO(y, m, 1), 1);
        var np = parseISO(next);
        cand = toISO(np.y, np.m, Math.min(tpl.day, daysInMonth(np.y, np.m)));
      }
      return cand;
    }
    if (tpl.monthDay) {
      var mm = tpl.monthDay[0], dd = tpl.monthDay[1];
      var c = toISO(p.y, mm, Math.min(dd, daysInMonth(p.y, mm)));
      if (diffDays(todayIso, c) < 0) c = toISO(p.y + 1, mm, Math.min(dd, daysInMonth(p.y + 1, mm)));
      return c;
    }
    if (typeof tpl.offsetDays === 'number') return addDays(todayIso, tpl.offsetDays);
    return todayIso;
  }

  // ── ICS 내보내기 ─────────────────────────────────────────────
  function icsEscape(s) {
    return String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r\n|\r|\n/g, '\\n');
  }
  function utf8Bytes(ch) {
    var c = ch.codePointAt(0);
    if (c < 0x80) return 1;
    if (c < 0x800) return 2;
    if (c < 0x10000) return 3;
    return 4;
  }
  /** RFC 5545 75옥텟 줄 접기 */
  function icsFold(line) {
    var parts = [], cur = '', bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var b = utf8Bytes(ch);
      if (bytes + b > 75) { parts.push(cur); cur = ' ' + ch; bytes = 1 + b; }
      else { cur += ch; bytes += b; }
    }
    parts.push(cur);
    return parts.join('\r\n');
  }
  function hhmm(v, fallback) {
    var m = /^(\d{2}):(\d{2})$/.exec(String(v || ''));
    if (!m) return fallback;
    var h = +m[1], mi = +m[2];
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return fallback;
    return m[1] + m[2];
  }
  function buildICS(events, opts) {
    opts = opts || {};
    var stampDate = (opts.today && isValidISO(opts.today) ? opts.today : '2026-12-30').replace(/-/g, '');
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//IaniAppa Life Calendar//KO',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:2027 생활 캘린더'
    ];
    (events || []).forEach(function (ev) {
      if (!ev || !isValidISO(ev.start)) return;
      var r = eventRange(ev);
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + icsEscape(ev.id || ('ev-' + ev.start)) + '@life-calendar');
      lines.push('DTSTAMP:' + stampDate + 'T000000Z');
      lines.push('SUMMARY:' + icsEscape(ev.title || '일정'));
      if (ev.allDay !== false) {
        lines.push('DTSTART;VALUE=DATE:' + r.start.replace(/-/g, ''));
        lines.push('DTEND;VALUE=DATE:' + addDays(r.end, 1).replace(/-/g, ''));
      } else {
        lines.push('DTSTART:' + r.start.replace(/-/g, '') + 'T' + hhmm(ev.startTime, '0900') + '00');
        lines.push('DTEND:' + r.end.replace(/-/g, '') + 'T' + hhmm(ev.endTime, hhmm(ev.startTime, '0900')) + '00');
      }
      var rep = ev.repeat || 'none';
      if (rep === 'weekly') lines.push('RRULE:FREQ=WEEKLY');
      else if (rep === 'monthly') lines.push('RRULE:FREQ=MONTHLY');
      else if (rep === 'yearly') lines.push('RRULE:FREQ=YEARLY');
      if (ev.memo) lines.push('DESCRIPTION:' + icsEscape(ev.memo));
      lines.push('CATEGORIES:' + icsEscape(categoryOf(ev.category).label));
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  // ── JSON 가져오기 검증 ───────────────────────────────────────
  function sanitizeEvent(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    if (!isValidISO(raw.start)) return null;
    var start = raw.start;
    var end = isValidISO(raw.end) && diffDays(start, raw.end) >= 0 ? raw.end : start;
    var title = String(raw.title == null ? '' : raw.title).trim().slice(0, 80);
    if (!title) return null;
    var cat = 'etc';
    for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === raw.category) cat = raw.category;
    var rep = VALID_REPEAT[raw.repeat] ? raw.repeat : 'none';
    var allDay = raw.allDay !== false;
    var st = /^\d{2}:\d{2}$/.test(String(raw.startTime || '')) ? raw.startTime : '09:00';
    var et = /^\d{2}:\d{2}$/.test(String(raw.endTime || '')) ? raw.endTime : st;
    var done = [];
    if (Array.isArray(raw.doneDates)) {
      raw.doneDates.forEach(function (d) { if (isValidISO(d) && done.indexOf(d) < 0) done.push(d); });
    }
    return {
      id: (typeof raw.id === 'string' && raw.id) ? raw.id.slice(0, 60) : ('ev-' + Date.now().toString(36) + '-' + idx),
      title: title,
      start: start,
      end: end,
      allDay: allDay,
      startTime: st,
      endTime: et,
      category: cat,
      repeat: rep,
      memo: String(raw.memo == null ? '' : raw.memo).trim().slice(0, 300),
      pin: !!raw.pin,
      doneDates: done
    };
  }

  /**
   * JSON 백업 검증 — 배열 또는 { events: [...] } 모두 허용.
   * 반환: { ok:true, events:[...], skipped:N } 또는 { ok:false, error:'...' }
   */
  function validateImport(obj) {
    if (!obj) return { ok: false, error: '파일 내용이 비어 있습니다.' };
    var arr = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.events) ? obj.events : null);
    if (!arr) return { ok: false, error: '생활 캘린더 백업 JSON 형식이 아닙니다. (events 배열이 없습니다)' };
    var events = [], skipped = 0;
    for (var i = 0; i < arr.length; i++) {
      var ev = sanitizeEvent(arr[i], i);
      if (ev) events.push(ev); else skipped += 1;
    }
    if (!events.length && arr.length) return { ok: false, error: '가져올 수 있는 일정이 없습니다. (제목·날짜 형식을 확인하세요)' };
    return { ok: true, events: events, skipped: skipped };
  }

  function mergeEvents(existing, incoming) {
    var out = (existing || []).slice();
    var ids = {};
    out.forEach(function (e) { ids[e.id] = 1; });
    (incoming || []).forEach(function (e) {
      if (ids[e.id]) {
        // 같은 id 는 최신 내용으로 갱신
        for (var i = 0; i < out.length; i++) if (out[i].id === e.id) { out[i] = e; break; }
      } else {
        ids[e.id] = 1;
        out.push(e);
      }
    });
    return out;
  }

  root.LifeCalendarCore = {
    pad2: pad2,
    daysInMonth: daysInMonth,
    parseISO: parseISO,
    isValidISO: isValidISO,
    toISO: toISO,
    addDays: addDays,
    diffDays: diffDays,
    dow: dow,
    weekdayKo: weekdayKo,
    addMonthsClamped: addMonthsClamped,
    addYearsClamped: addYearsClamped,
    holidayInfo: holidayInfo,
    hasHolidayYear: hasHolidayYear,
    holidaysOfYear: holidaysOfYear,
    anniversaryInfo: anniversaryInfo,
    holidayLabel: holidayLabel,
    isWeekend: isWeekend,
    isRedDay: isRedDay,
    holidayCounts: holidayCounts,
    nextHoliday: nextHoliday,
    ddayLabel: ddayLabel,
    nextOccurrence: nextOccurrence,
    computeDdays: computeDdays,
    eventRange: eventRange,
    expandOccurrences: expandOccurrences,
    expandRange: expandRange,
    occurrencesOnDate: occurrencesOnDate,
    isDone: isDone,
    buildMonthGrid: buildMonthGrid,
    formatKoDate: formatKoDate,
    formatMD: formatMD,
    formatDot: formatDot,
    categoryOf: categoryOf,
    templateDate: templateDate,
    buildICS: buildICS,
    icsEscape: icsEscape,
    validateImport: validateImport,
    mergeEvents: mergeEvents,
    REPEAT_LABEL: REPEAT_LABEL
  };
})(typeof window !== 'undefined' ? window : globalThis);
