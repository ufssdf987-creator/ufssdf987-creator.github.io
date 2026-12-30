/*!
 * calc.js — 약·영양제 복용 체크 & 재고 D-Day 트래커 (99호 /pill-care/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.PillCare 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 날짜 키는 'YYYY-MM-DD' (기기 현지 날짜). new Date(y, m, d, 12) 정오 기준이라
 *    자정·시간대 경계로 날짜가 밀리지 않습니다.
 *  · 항목(약·영양제) 하나 = {
 *      id, name, emoji, color,
 *      times: [0..3] (0=아침, 1=점심, 2=저녁, 3=취침 전 — 하루에 먹는 시간대, 1개 이상),
 *      dose: 1회 정량 (0.25 ~ 20, 소수 둘째 자리까지),
 *      unit: '정' | '포' | '캡슐',
 *      stock: 남은 수량 (0 ~ 99999, 소수 둘째 자리까지),
 *      purchaseDate, expiryDate: 'YYYY-MM-DD' 또는 null,
 *      memo, createdAt, presetId
 *    }
 *  · 1일 복용량 = 1회 정량 × 시간대 개수.  1회 정량 0.5정 × 3회 = 1.5정/일.
 *    부동소수 오차를 없애려 수량은 모두 1/100 단위 정수(units)로 계산합니다.
 *  · 재고 소진(D-Day):
 *      daysLeft = 재고 > 0 이면 ceil(재고 ÷ 1일 복용량), 재고 0 이면 0.
 *        = 오늘을 1일째로 세었을 때 복용할 수 있는 일수(마지막 날은 모자랄 수 있음).
 *      fullDays = floor(재고 ÷ 1일 복용량), remainder = 재고 − fullDays × 1일 복용량.
 *      runOutDate(소진 예정일) = 오늘 + daysLeft − 1  (그 날 복용 후 0; 재고 0이면 null)
 *      level = daysLeft 0 → 'empty' · 1~7 → 'soon'(D-7 재구매 배지) · 8 이상 → 'ok'
 *      badge = '재고 없음' | 'D-N 재구매' | 'D-N'
 *  · 유통기한:
 *      daysToExpiry = 유통기한 − 오늘 (오늘이 유통기한이면 0, 지났으면 음수)
 *      status = 0 미만 'expired' · 0~30 'soon' · 31 이상 'ok'
 *      usableDays = 오늘 포함 유통기한까지 남은 일수 (지났으면 0)
 *      capacity = usableDays × 1일 복용량, leftover = max(0, 재고 − capacity)
 *        leftover > 0 이면 '유통기한까지 다 못 먹음' + 하루에 더 필요한 양 extraDaily = ceil(leftover ÷ usableDays)
 *  · 기록 = records['YYYY-MM-DD'][itemId] = [slot, ...]  (그 날 그 시간대에 복용 체크한 슬롯)
 *  · 하루 통계 dayStats: 그 날 등록돼 있는(createdAt ≤ 날짜) 모든 항목의 시간대별 체크 수
 *      total(예정 복용 횟수), done(체크), rate(반올림 %), allDone(전부 체크) 등.
 *  · 연속 복용 스트릭: 그 날 예정된 복용을 '전부' 체크한 날(allDone)만 셉니다.
 *      오늘은 아직 진행 중이라 오늘이 미완료여도 어제까지의 연속은 끊지 않습니다.
 *      기록 구간 = min(가장 이른 항목 createdAt, 가장 이른 기록일) ~ 오늘.
 *  · 주간 달력: 일요일 시작 7일(weekRange). 미래 날짜는 통계에서 제외.
 *  · 월간 달력: 일요일 시작 monthMatrix. 월 통계 monthStats 는 오늘까지 집계.
 *  · 이 앱은 개인 복용 기록·재고 계산 도구이며 의학적 조언·처방을 대신하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-30';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var SLOT_LABELS = ['아침', '점심', '저녁', '취침 전'];
  var SLOT_EMOJIS = ['☀️', '🍚', '🌇', '🌙'];
  var SLOT_COLORS = ['#F0A63B', '#3DBB8E', '#7C8CF8', '#A78BFA'];
  var UNITS = ['정', '포', '캡슐'];
  var MAX_ITEMS = 40;
  var NAME_MAX = 24;
  var MEMO_MAX = 40;
  var ID_MAX = 40;
  var DOSE_MIN = 0.25;
  var DOSE_MAX = 20;
  var STOCK_MAX = 99999;
  var WARN_DAYS = 7;
  var EXPIRY_SOON_DAYS = 30;
  var MAX_SPAN = 4000; /* 스트릭 순회 안전 상한(약 10년) */

  var COLORS = [
    '#F0A63B', '#3DBB8E', '#C5A46D', '#7C8CF8', '#F2727A',
    '#3BA7F0', '#E58BC2', '#67C6C0', '#A78BFA', '#E0664A'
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

  /* ── 숫자·시간대 도우미 ───────────────────────────────────── */
  function parseQty(v) {
    if (v === null || v === undefined || v === '') return NaN;
    if (typeof v === 'boolean') return NaN;
    var s = String(v).replace(/,/g, '').trim();
    if (!s) return NaN;
    var n = Number(s);
    return (isFinite(n)) ? n : NaN;
  }

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  function normTimes(arr) {
    if (!(typeof Array !== 'undefined' && Array.isArray(arr))) return [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var n = Number(arr[i]);
      if (n === 0 || n === 1 || n === 2 || n === 3) {
        if (out.indexOf(n) < 0) out.push(n);
      }
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* 유효한 시간대가 하나도 없으면 [0](아침)으로 본다 — sanitize 와 같은 규칙 */
  function timesOf(item) {
    var t = normTimes(item && item.times);
    return t.length ? t : [0];
  }

  function timesLabel(times) {
    var t = normTimes(times);
    if (!t.length) return '시간 없음';
    var names = [];
    for (var i = 0; i < t.length; i++) names.push(SLOT_LABELS[t[i]]);
    return names.join('·');
  }

  function slotLabel(slot) {
    var n = Number(slot);
    return (n >= 0 && n <= 3 && Math.floor(n) === n) ? SLOT_LABELS[n] : '';
  }

  /* 지금 시간대 힌트: 5~10시 아침, 11~15시 점심, 16~20시 저녁, 그 밖은 취침 전 */
  function currentSlotOf(hour) {
    var h = Number(hour);
    if (!isFinite(h)) return 0;
    h = Math.floor(h);
    if (h < 0) h = 0;
    if (h >= 24) h = 23;
    if (h >= 5 && h <= 10) return 0;
    if (h >= 11 && h <= 15) return 1;
    if (h >= 16 && h <= 20) return 2;
    return 3;
  }

  function itemDoseUnits(item) {
    var d = parseQty(item && item.dose);
    if (!isFinite(d) || d <= 0) d = 1;
    d = clamp(d, DOSE_MIN, DOSE_MAX);
    return Math.round(d * 100);
  }

  function itemStockUnits(item) {
    var s = parseQty(item && item.stock);
    if (!isFinite(s) || s < 0) s = 0;
    s = clamp(s, 0, STOCK_MAX);
    return Math.round(s * 100);
  }

  function itemDailyUnits(item) {
    return itemDoseUnits(item) * timesOf(item).length;
  }

  function itemDailyDose(item) {
    return itemDailyUnits(item) / 100;
  }

  /* ── 표시 형식 ────────────────────────────────────────────── */
  function fmtQty(n) {
    var x = Number(n);
    if (!isFinite(x)) return '0';
    x = Math.round(x * 100) / 100;
    if (Math.abs(x - Math.round(x)) < 1e-9) return String(Math.round(x));
    return String(x);
  }

  function fmtNum(n) {
    var x = Number(n);
    if (!isFinite(x)) return '0';
    var neg = x < 0;
    x = Math.abs(x);
    x = Math.round(x * 100) / 100;
    var isInt = Math.abs(x - Math.round(x)) < 1e-9;
    var s = isInt ? String(Math.round(x)) : String(x);
    var parts = s.split('.');
    var head = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + head + (parts[1] ? '.' + parts[1] : '');
  }

  function fmtPct(rate) {
    return (rate == null || !isFinite(rate)) ? '—' : (Math.round(rate) + '%');
  }

  /* ── 상태 ────────────────────────────────────────────────── */
  function defaultState() {
    return { v: 1, items: [], records: {} };
  }

  function sanitizeItem(h) {
    if (!h || typeof h !== 'object') return null;
    var name = String(h.name == null ? '' : h.name).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
    if (!name) return null;
    var id = String(h.id == null ? '' : h.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, ID_MAX);
    if (!id) return null;
    var color = /^#[0-9a-fA-F]{6}$/.test(String(h.color || '')) ? String(h.color) : COLORS[0];
    var emoji = String(h.emoji == null ? '' : h.emoji).trim().slice(0, 8) || '💊';

    var times = normTimes(h.times);
    if (!times.length) times = [0];

    var d = parseQty(h.dose);
    if (!isFinite(d) || d <= 0) d = 1;
    d = Math.round(clamp(d, DOSE_MIN, DOSE_MAX) * 100) / 100;

    var unit = UNITS.indexOf(String(h.unit)) >= 0 ? String(h.unit) : '정';

    var s = parseQty(h.stock);
    if (!isFinite(s) || s < 0) s = 0;
    s = Math.round(clamp(s, 0, STOCK_MAX) * 100) / 100;

    var memo = String(h.memo == null ? '' : h.memo).replace(/\s+/g, ' ').trim().slice(0, MEMO_MAX);
    var createdAt = isValidKey(h.createdAt) ? String(h.createdAt) : null;
    var purchaseDate = isValidKey(h.purchaseDate) ? String(h.purchaseDate) : null;
    var expiryDate = isValidKey(h.expiryDate) ? String(h.expiryDate) : null;
    var presetId = String(h.presetId == null ? '' : h.presetId).replace(/[^a-z0-9_-]/g, '').slice(0, 24) || null;

    return {
      id: id, name: name, emoji: emoji, color: color, times: times,
      dose: d, unit: unit, stock: s,
      purchaseDate: purchaseDate, expiryDate: expiryDate,
      memo: memo, createdAt: createdAt, presetId: presetId
    };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var items = [];
    var seen = {};
    var list = Array.isArray(src.items) ? src.items : [];
    for (var i = 0; i < list.length && items.length < MAX_ITEMS; i++) {
      var it = sanitizeItem(list[i]);
      if (!it || seen[it.id]) continue;
      seen[it.id] = true;
      items.push(it);
    }
    var records = {};
    var rec = (src.records && typeof src.records === 'object') ? src.records : {};
    for (var k in rec) {
      if (!Object.prototype.hasOwnProperty.call(rec, k) || !isValidKey(k)) continue;
      var day = rec[k];
      if (!day || typeof day !== 'object') continue;
      var outDay = {};
      var any = false;
      for (var id in day) {
        if (!Object.prototype.hasOwnProperty.call(day, id) || !seen[id]) continue;
        var arr = Array.isArray(day[id]) ? day[id] : [];
        var keep = normTimes(arr);
        if (keep.length) { outDay[id] = keep; any = true; }
      }
      if (any) records[k] = outDay;
    }
    return { v: 1, items: items, records: records };
  }

  function findItem(items, id) {
    var list = items || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function existsOn(item, key) {
    return !(item && item.createdAt && key < item.createdAt);
  }

  /* ── 체크(기록) ───────────────────────────────────────────── */
  function isDoseDone(records, dateKey, itemId, slot) {
    var day = records && records[dateKey];
    if (!day) return false;
    var arr = day[itemId];
    return !!arr && arr.indexOf(slot) >= 0;
  }

  /* 원본을 바꾸지 않고 새 records 를 돌려줍니다(빈 배열·빈 항목·빈 날짜 키는 남기지 않음). */
  function setDose(records, dateKey, itemId, slot, done) {
    var s = Number(slot);
    if (!(s === 0 || s === 1 || s === 2 || s === 3)) return records;
    var out = {};
    var k, id;
    for (k in records) {
      if (!Object.prototype.hasOwnProperty.call(records, k)) continue;
      var srcDay = records[k] || {};
      var cp = {};
      for (id in srcDay) {
        if (Object.prototype.hasOwnProperty.call(srcDay, id)) cp[id] = srcDay[id].slice();
      }
      out[k] = cp;
    }
    var day = out[dateKey] || {};
    var arr = day[itemId] ? day[itemId].slice() : [];
    var idx = arr.indexOf(s);
    if (done && idx < 0) arr.push(s);
    if (!done && idx >= 0) arr.splice(idx, 1);
    if (arr.length) {
      arr.sort(function (a, b) { return a - b; });
      day[itemId] = arr;
      out[dateKey] = day;
    } else {
      delete day[itemId];
      if (Object.keys(day).length) out[dateKey] = day; else delete out[dateKey];
    }
    return out;
  }

  function toggleDose(records, dateKey, itemId, slot) {
    var next = !isDoseDone(records, dateKey, itemId, slot);
    return { records: setDose(records, dateKey, itemId, slot, next), done: next };
  }

  /* 항목을 지우면 그 항목의 모든 날짜 기록을 뺍니다. */
  function removeItemFromRecords(records, itemId) {
    var out = {};
    for (var k in records) {
      if (!Object.prototype.hasOwnProperty.call(records, k)) continue;
      var day = records[k] || {};
      var cp = {};
      var any = false;
      for (var id in day) {
        if (!Object.prototype.hasOwnProperty.call(day, id) || id === itemId) continue;
        cp[id] = day[id].slice();
        any = true;
      }
      if (any) out[k] = cp;
    }
    return out;
  }

  /* ── 재고 · D-Day ─────────────────────────────────────────── */
  function stockCalc(item, todayKey) {
    var times = timesOf(item);
    var doseU = itemDoseUnits(item);
    var dU = doseU * times.length;
    var sU = itemStockUnits(item);
    var daysLeft = 0, fullDays = 0, remainderUnits = 0;
    if (dU > 0 && sU > 0) {
      daysLeft = Math.ceil(sU / dU);
      fullDays = Math.floor(sU / dU);
      remainderUnits = sU - fullDays * dU;
    }
    var runOutDate = (daysLeft > 0 && isValidKey(todayKey)) ? addDays(todayKey, daysLeft - 1) : null;
    var level = daysLeft === 0 ? 'empty' : (daysLeft <= WARN_DAYS ? 'soon' : 'ok');
    var badge = level === 'empty' ? '재고 없음'
      : ('D-' + daysLeft + (level === 'soon' ? ' 재구매' : ''));
    return {
      timesCount: times.length,
      dose: doseU / 100,
      dailyUnits: dU,
      dailyDose: dU / 100,
      stockUnits: sU,
      stock: sU / 100,
      daysLeft: daysLeft,
      fullDays: fullDays,
      remainderUnits: remainderUnits,
      remainder: remainderUnits / 100,
      runOutDate: runOutDate,
      runOutWeekday: runOutDate ? weekdayOf(runOutDate) : null,
      level: level,
      restock: level === 'soon' || level === 'empty',
      badge: badge,
      warnDays: WARN_DAYS
    };
  }

  /* 유통기한이 없으면 null */
  function expiryCalc(item, todayKey) {
    var ex = item && item.expiryDate;
    if (!isValidKey(ex) || !isValidKey(todayKey)) return null;
    var dte = diffDays(todayKey, ex); /* 유통기한 − 오늘 */
    var status = dte < 0 ? 'expired' : (dte <= EXPIRY_SOON_DAYS ? 'soon' : 'ok');
    var usableDays = dte >= 0 ? dte + 1 : 0; /* 오늘 포함 */
    var dU = itemDailyUnits(item);
    var sU = itemStockUnits(item);
    var capacityUnits = usableDays * dU;
    var leftoverUnits = Math.max(0, sU - capacityUnits);
    var extraUnits = (leftoverUnits > 0 && usableDays > 0) ? Math.ceil(leftoverUnits / usableDays) : 0;
    var badge;
    if (status === 'expired') badge = '유통기한 지남 (D+' + (-dte) + ')';
    else if (dte === 0) badge = '유통기한 오늘까지';
    else badge = '유통기한 D-' + dte;
    return {
      expiryDate: ex,
      daysToExpiry: dte,
      status: status,
      usableDays: usableDays,
      capacityUnits: capacityUnits,
      capacity: capacityUnits / 100,
      leftoverUnits: leftoverUnits,
      leftover: leftoverUnits / 100,
      extraUnits: extraUnits,
      extraDaily: extraUnits / 100,
      shortfall: leftoverUnits > 0,
      badge: badge,
      soonDays: EXPIRY_SOON_DAYS
    };
  }

  /* ── 하루 통계 ────────────────────────────────────────────── */
  function heatLevel(ratio) {
    var r = Number(ratio);
    if (!isFinite(r) || r <= 0) return 0;
    if (r < 0.34) return 1;
    if (r < 0.67) return 2;
    if (r < 1) return 3;
    return 4;
  }

  function dayStats(items, records, dateKey) {
    var total = 0, done = 0, itemsCount = 0, itemsDone = 0;
    var bySlot = [];
    for (var s = 0; s < 4; s++) bySlot.push({ slot: s, total: 0, done: 0 });
    var list = items || [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || !existsOn(it, dateKey)) continue;
      var times = timesOf(it);
      itemsCount++;
      var all = true;
      for (var t = 0; t < times.length; t++) {
        var slot = times[t];
        total++;
        bySlot[slot].total++;
        if (isDoseDone(records, dateKey, it.id, slot)) {
          done++;
          bySlot[slot].done++;
        } else {
          all = false;
        }
      }
      if (all && times.length) itemsDone++;
    }
    for (var j = 0; j < 4; j++) {
      bySlot[j].rate = bySlot[j].total ? Math.round(bySlot[j].done / bySlot[j].total * 100) : null;
    }
    var rate = total ? Math.round(done / total * 100) : null;
    return {
      total: total,
      done: done,
      remaining: total - done,
      rate: rate,
      itemsCount: itemsCount,
      itemsDone: itemsDone,
      allDone: total > 0 && done === total,
      level: total ? heatLevel(done / total) : 0,
      bySlot: bySlot
    };
  }

  /* 시간대별 블록 — 아침·점심·저녁·취침 전 4개. entries 는 [{id, done}] */
  function slotProgress(items, records, dateKey) {
    var out = [];
    for (var s = 0; s < 4; s++) {
      out.push({
        slot: s, label: SLOT_LABELS[s], emoji: SLOT_EMOJIS[s], color: SLOT_COLORS[s],
        total: 0, done: 0, rate: null, entries: []
      });
    }
    var list = items || [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || !existsOn(it, dateKey)) continue;
      var times = timesOf(it);
      for (var t = 0; t < times.length; t++) {
        var slot = times[t];
        var d = isDoseDone(records, dateKey, it.id, slot);
        out[slot].total++;
        if (d) out[slot].done++;
        out[slot].entries.push({ id: it.id, done: d });
      }
    }
    for (var j = 0; j < 4; j++) {
      out[j].rate = out[j].total ? Math.round(out[j].done / out[j].total * 100) : null;
    }
    return out;
  }

  /* ── 연속 복용 스트릭 ─────────────────────────────────────── */
  function historyStart(items, records, todayKey) {
    var start = isValidKey(todayKey) ? todayKey : DATA_DATE;
    var list = items || [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i] && list[i].createdAt;
      if (isValidKey(c) && c < start) start = c;
    }
    for (var k in records) {
      if (!Object.prototype.hasOwnProperty.call(records, k)) continue;
      if (isValidKey(k) && k < start) start = k;
    }
    return start;
  }

  /* { current, best, totalDays, doneToday, scheduledToday, todayRate } */
  function streakOf(items, records, todayKey) {
    var empty = { current: 0, best: 0, totalDays: 0, doneToday: false, scheduledToday: false, todayRate: null };
    if (!items || !items.length || !isValidKey(todayKey)) return empty;
    var start = historyStart(items, records, todayKey);
    if (start > todayKey) start = todayKey;

    var run = 0, best = 0, totalDays = 0;
    var d = start, n = 0;
    while (d <= todayKey && n < MAX_SPAN) {
      var st = dayStats(items, records, d);
      if (st.total > 0) {
        if (st.allDone) {
          run++;
          totalDays++;
          if (run > best) best = run;
        } else {
          run = 0;
        }
      }
      d = addDays(d, 1);
      n++;
    }

    var cur = 0, k = todayKey, m = 0;
    while (k >= start && m < MAX_SPAN) {
      var st2 = dayStats(items, records, k);
      if (st2.total === 0) break;
      if (st2.allDone) cur++;
      else if (k !== todayKey) break; /* 오늘 미완료는 아직 끊지 않음 */
      k = addDays(k, -1);
      m++;
    }

    var td = dayStats(items, records, todayKey);
    return {
      current: cur,
      best: best,
      totalDays: totalDays,
      doneToday: td.allDone,
      scheduledToday: td.total > 0,
      todayRate: td.rate
    };
  }

  /* ── 주간 · 월간 ──────────────────────────────────────────── */
  /* 일요일 시작 주. offset 0 = 이번 주, −1 = 지난주 */
  function weekRange(todayKey, offset) {
    var wd = weekdayOf(todayKey);
    if (wd < 0) wd = 0;
    var off = Number(offset || 0);
    if (!isFinite(off)) off = 0;
    off = Math.trunc(off);
    var start = addDays(addDays(todayKey, -wd), off * 7);
    var days = [];
    for (var i = 0; i < 7; i++) days.push(addDays(start, i));
    return { startKey: start, endKey: addDays(start, 6), days: days };
  }

  function weekStats(items, records, todayKey, offset) {
    var r = weekRange(todayKey, offset);
    var days = [];
    var doseTotal = 0, doseDone = 0, daysCounted = 0, perfectDays = 0;
    for (var i = 0; i < 7; i++) {
      var key = r.days[i];
      var future = key > todayKey;
      var st = future ? null : dayStats(items, records, key);
      var total = st ? st.total : 0;
      var done = st ? st.done : 0;
      days.push({
        key: key,
        day: Number(key.slice(8, 10)),
        month: Number(key.slice(5, 7)),
        weekday: i,
        future: future,
        today: key === todayKey,
        total: total,
        done: done,
        rate: st ? st.rate : null,
        allDone: st ? st.allDone : false,
        level: st ? st.level : 0
      });
      if (!future) {
        doseTotal += total;
        doseDone += done;
        if (total > 0) {
          daysCounted++;
          if (st.allDone) perfectDays++;
        }
      }
    }
    return {
      offset: Number(offset || 0),
      startKey: r.startKey,
      endKey: r.endKey,
      days: days,
      doseTotal: doseTotal,
      doseDone: doseDone,
      rate: doseTotal ? Math.round(doseDone / doseTotal * 100) : null,
      daysCounted: daysCounted,
      perfectDays: perfectDays
    };
  }

  function monthStats(items, records, year, month0, todayKey) {
    var y = Number(year), m0 = Number(month0);
    if (!(m0 >= 0 && m0 <= 11) || !isFinite(y)) {
      return { year: y, month0: m0, monthStart: null, monthEnd: null, countedTo: null,
        doseTotal: 0, doseDone: 0, rate: null, daysCounted: 0, perfectDays: 0, partial: false };
    }
    var dim = daysInMonth(y, m0);
    var monthStart = y + '-' + pad2(m0 + 1) + '-01';
    var monthEnd = y + '-' + pad2(m0 + 1) + '-' + pad2(dim);
    var countedTo = monthEnd > todayKey ? todayKey : monthEnd;
    var doseTotal = 0, doseDone = 0, daysCounted = 0, perfectDays = 0;
    var counted = false;
    if (monthStart <= countedTo) {
      counted = true;
      var d = monthStart, n = 0;
      while (d <= countedTo && n < 40) {
        var st = dayStats(items, records, d);
        doseTotal += st.total;
        doseDone += st.done;
        if (st.total > 0) {
          daysCounted++;
          if (st.allDone) perfectDays++;
        }
        d = addDays(d, 1);
        n++;
      }
    }
    return {
      year: y,
      month0: m0,
      monthStart: monthStart,
      monthEnd: monthEnd,
      countedTo: counted ? countedTo : null,
      doseTotal: doseTotal,
      doseDone: doseDone,
      rate: doseTotal ? Math.round(doseDone / doseTotal * 100) : null,
      daysCounted: daysCounted,
      perfectDays: perfectDays,
      partial: counted && countedTo < monthEnd
    };
  }

  /* ── 재구매 목록 ──────────────────────────────────────────── */
  /* daysLeft 오름차순(D-day 임박 순). 같으면 이름순. */
  function restockItems(items, todayKey) {
    var list = [];
    var src = items || [];
    for (var i = 0; i < src.length; i++) {
      var it = src[i];
      if (!it) continue;
      var sc = stockCalc(it, todayKey);
      var ex = expiryCalc(it, todayKey);
      list.push({
        id: it.id, name: it.name, emoji: it.emoji,
        daysLeft: sc.daysLeft, runOutDate: sc.runOutDate,
        level: sc.level, restock: sc.restock, badge: sc.badge,
        stock: sc.stock, dailyDose: sc.dailyDose,
        expiryStatus: ex ? ex.status : null,
        expiryBadge: ex ? ex.badge : null
      });
    }
    list.sort(function (a, b) {
      if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return 0;
    });
    return list;
  }

  /* ── 공유 요약 텍스트 ─────────────────────────────────────── */
  function longDate(key) {
    var d = parseKey(key);
    if (!d) return String(key || '');
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }

  function summaryText(items, records, todayKey, siteUrl) {
    var list = items || [];
    var ts = dayStats(list, records, todayKey);
    var st = streakOf(list, records, todayKey);
    var restock = restockItems(list, todayKey).filter(function (r) { return r.restock; });
    var lines = [];
    lines.push('💊 약·영양제 복용 기록 · ' + longDate(todayKey));
    lines.push('오늘 복용 ' + ts.done + '/' + ts.total + (ts.rate != null ? ' (' + ts.rate + '%)' : '')
      + ' · 연속 ' + st.current + '일 · 재구매 임박 ' + restock.length + '개');
    if (restock.length) {
      var parts = [];
      for (var r = 0; r < restock.length && r < 3; r++) {
        var rr = restock[r];
        parts.push(rr.name + ' ' + rr.badge + (rr.runOutDate ? ' (' + rr.runOutDate + ' 소진)' : ''));
      }
      lines.push('🔔 재구매 임박: ' + parts.join(' / '));
    }
    lines.push('');
    if (!list.length) {
      lines.push('아직 등록한 약·영양제가 없어요.');
    } else {
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        var sc = stockCalc(it, todayKey);
        var ex = expiryCalc(it, todayKey);
        var line = it.emoji + ' ' + it.name + ' — ' + timesLabel(it.times) + ' ' + fmtQty(sc.dose) + it.unit
          + ' · 남은 ' + fmtNum(sc.stock) + it.unit + ' · ' + sc.badge;
        if (ex && ex.status === 'expired') line += ' · ' + ex.badge;
        lines.push(line);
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
    return { app: 'pill-care', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === 'pill-care' && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (obj.items != null || obj.records != null) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    SLOT_LABELS: SLOT_LABELS,
    SLOT_EMOJIS: SLOT_EMOJIS,
    SLOT_COLORS: SLOT_COLORS,
    UNITS: UNITS,
    MAX_ITEMS: MAX_ITEMS,
    NAME_MAX: NAME_MAX,
    MEMO_MAX: MEMO_MAX,
    DOSE_MIN: DOSE_MIN,
    DOSE_MAX: DOSE_MAX,
    STOCK_MAX: STOCK_MAX,
    WARN_DAYS: WARN_DAYS,
    EXPIRY_SOON_DAYS: EXPIRY_SOON_DAYS,
    COLORS: COLORS,
    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    daysInMonth: daysInMonth, monthMatrix: monthMatrix,
    parseQty: parseQty, normTimes: normTimes, timesOf: timesOf,
    timesLabel: timesLabel, slotLabel: slotLabel, currentSlotOf: currentSlotOf,
    itemDoseUnits: itemDoseUnits, itemStockUnits: itemStockUnits,
    itemDailyUnits: itemDailyUnits, itemDailyDose: itemDailyDose,
    fmtQty: fmtQty, fmtNum: fmtNum, fmtPct: fmtPct,
    defaultState: defaultState, sanitizeItem: sanitizeItem, sanitizeState: sanitizeState,
    findItem: findItem, existsOn: existsOn,
    isDoseDone: isDoseDone, setDose: setDose, toggleDose: toggleDose,
    removeItemFromRecords: removeItemFromRecords,
    stockCalc: stockCalc, expiryCalc: expiryCalc,
    heatLevel: heatLevel, dayStats: dayStats, slotProgress: slotProgress,
    historyStart: historyStart, streakOf: streakOf,
    weekRange: weekRange, weekStats: weekStats, monthStats: monthStats,
    restockItems: restockItems, longDate: longDate, summaryText: summaryText,
    toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PillCare = api;
})(typeof window !== 'undefined' ? window : globalThis);
