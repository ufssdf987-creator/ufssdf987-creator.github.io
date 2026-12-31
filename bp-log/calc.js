/*!
 * calc.js — 혈압·혈당 기록장 (106호 /bp-log/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.BpLog 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 날짜 키는 'YYYY-MM-DD' (기기 현지 날짜). 정오 기준 Date 로 자정·시간대 경계를 피합니다.
 *  · 시간은 'HH:MM' 24시간제. 구분(period)은 'am'(아침) | 'pm'(저녁).
 *    12:00 전(0~11시)은 아침, 12:00 이후는 저녁을 기본값으로 제안합니다.
 *  · 기록(record) 하나 = {
 *      id, date, time, period,
 *      sys(수축기 mmHg)|null, dia(이완기 mmHg)|null, pulse(맥박 회/분)|null,
 *      glucose(혈당 mg/dL)|null, glucoseTag('before' 식전(공복) | 'after' 식후)|null,
 *      memo, createdAt, updatedAt
 *    }
 *  · 저장 규칙(validateRecord):
 *      ① 혈압은 수축기·이완기 둘 다 있거나 둘 다 없어야 합니다. 둘 다 있으면 정수,
 *         수축기 50~300 / 이완기 30~200 mmHg, 이완기 < 수축기.
 *      ② 맥박은 혈압과 함께 적을 때만 유효(30~250회/분 정수).
 *      ③ 혈당은 20~600 mg/dL 정수, 적으면 식전/식후(glucoseTag) 필수.
 *      ④ 혈압 또는 혈당 중 하나는 반드시 있어야 저장됩니다.
 *      ⑤ 메모는 공백을 하나로 접어 앞뒤를 자르고 60자 이하.
 *  · 평균: 1/10 단위 정수(반올림 half-up)로 정확히 계산합니다.
 *      avg = floor((sum*20 + n) / (2n)) / 10  (sum 은 정수 합, n 은 개수)
 *  · 기간 창 [fromKey, endKey] = endKey − (days−1) ~ endKey (오늘 포함 days일).
 *      최근 7일 = 오늘 포함 7일, 최근 30일 = 오늘 포함 30일.
 *      날짜가 endKey 보다 뒤인 기록은 통계에서 제외합니다(창 밖).
 *  · 최고·최저는 창 안 혈압(수축기·이완기) 각각의 최댓값·최솟값(정수 그대로).
 *  · 아침/저녁 평균: 창 안 혈압 기록을 period 로 나눠 같은 방식으로 평균.
 *  · 직전 7일 대비(deltaFor): 현재 창 [end−6, end] 와 이전 창 [end−13, end−7] 의
 *      평균 차이 delta = (curT − prevT)/10 (T는 1/10 단위 정수),
 *      증감률 pct = Math.round((curT − prevT)*1000 / prevT)/10 (%), prevT=0 이면 null.
 *  · 혈당 단위 변환: mmol/L = mg/dL ÷ 18 (소수 1자리 반올림), mg/dL = round(mmol × 18).
 *  · CSV: 날짜·시간 오름차순, BOM 포함, 쉼표·따옴표·줄바꿈은 CSV 규칙대로 감쌉니다.
 *  · 이 앱은 참고용 기록 도구이며 진단·치료·약 조절을 하지 않습니다.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'bp-log';
  var DATA_DATE = '2026-12-31';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var PERIODS = [
    { key: 'am', label: '아침', emoji: '☀️' },
    { key: 'pm', label: '저녁', emoji: '🌙' }
  ];
  var GLUCOSE_TAGS = [
    { key: 'before', label: '식전(공복)', short: '식전' },
    { key: 'after', label: '식후', short: '식후' }
  ];
  var LIMITS = {
    sysMin: 50, sysMax: 300,
    diaMin: 30, diaMax: 200,
    pulseMin: 30, pulseMax: 250,
    gluMin: 20, gluMax: 600
  };
  var MEMO_MAX = 60;
  var MAX_RECORDS = 2000;
  var WINDOWS = [7, 30];
  var CHART_DAYS = 14;
  var REF_SYS = 120;
  var REF_DIA = 80;
  var CHART_GEOM = { w: 340, h: 200, padL: 36, padR: 24, padT: 14, padB: 26 };
  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
  var ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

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

  function isValidTime(t) { return TIME_RE.test(String(t == null ? '' : t)); }

  function minutesOfDay(t) {
    if (!isValidTime(t)) return NaN;
    var p = String(t).split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }

  function periodFromHour(hour) { return Number(hour) < 12 ? 'am' : 'pm'; }

  function fmtDateLong(key) {
    var d = parseKey(key);
    if (!d) return String(key || '');
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }

  function fmtDateShort(key) {
    var d = parseKey(key);
    if (!d) return String(key || '');
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }

  /* ── 숫자·표시 도우미 ─────────────────────────────────────── */
  function hasVal(v) {
    if (v === null || v === undefined) return false;
    if (typeof v === 'string' && v.trim() === '') return false;
    return true;
  }

  function parseNum(v) {
    if (v === null || v === undefined || typeof v === 'boolean') return NaN;
    var s = String(v).replace(/,/g, '').trim();
    if (!s) return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function round1(x) { return Math.round(x * 10) / 10; }
  function round2(x) { return Math.round(x * 100) / 100; }

  /* 합 sum, 개수 n 의 평균을 1/10 단위 half-up 으로 정확히 (정수 연산) */
  function avgTenths(sum, n) { return Math.floor((sum * 20 + n) / (2 * n)); }
  function avgOfInts(arr) {
    if (!arr.length) return null;
    var sum = 0;
    for (var i = 0; i < arr.length; i++) sum += arr[i];
    return avgTenths(sum, arr.length) / 10;
  }

  /* 평균 표시: null → '—', 정수값이면 정수로, 아니면 소수 1자리 */
  function fmtAvg(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var t = Math.round(v * 10);
    if (t % 10 === 0) return String(t / 10);
    return (t / 10).toFixed(1);
  }

  function fmt1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return Number(v).toFixed(1);
  }

  function fmtSigned(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    if (v > 0) return '+' + fmt1(v);
    if (v < 0) return '-' + fmt1(-v);
    return '0.0';
  }

  function periodLabel(key) {
    for (var i = 0; i < PERIODS.length; i++) if (PERIODS[i].key === key) return PERIODS[i].label;
    return '';
  }

  function periodEmoji(key) {
    for (var i = 0; i < PERIODS.length; i++) if (PERIODS[i].key === key) return PERIODS[i].emoji;
    return '';
  }

  function glucoseTagLabel(key, short) {
    for (var i = 0; i < GLUCOSE_TAGS.length; i++) {
      if (GLUCOSE_TAGS[i].key === key) return short ? GLUCOSE_TAGS[i].short : GLUCOSE_TAGS[i].label;
    }
    return '';
  }

  /* 혈당 단위 변환 — 1 mmol/L = 18 mg/dL (대한당뇨병학회 등에서 쓰는 근사 환산) */
  function mgdlToMmol(mg) {
    if (mg === null || mg === undefined || !isFinite(mg)) return null;
    return Math.floor((Number(mg) * 20 + 18) / 36) / 10;
  }
  function mmolToMgdl(mmol) {
    if (mmol === null || mmol === undefined || !isFinite(mmol)) return null;
    return Math.round(Number(mmol) * 18);
  }

  /* ── 기록 검증 ────────────────────────────────────────────── */
  function validateRecord(input) {
    var s = (input && typeof input === 'object') ? input : {};
    var errs = {};

    var date = String(s.date == null ? '' : s.date).trim();
    if (!KEY_RE.test(date) || !isValidKey(date)) errs.date = '날짜를 올바르게 골라 주세요.';

    var time = String(s.time == null ? '' : s.time).trim();
    if (!isValidTime(time)) errs.time = '시간을 HH:MM 형식으로 골라 주세요.';

    var period = (s.period === 'am' || s.period === 'pm') ? s.period : null;
    if (!period) errs.period = '아침·저녁 중 하나를 골라 주세요.';

    function num(raw, name, label, min, max) {
      if (!hasVal(raw)) return null;
      var n = parseNum(raw);
      if (isNaN(n)) { errs[name] = label + '은 숫자로 적어 주세요.'; return null; }
      if (Math.floor(n) !== n) { errs[name] = label + '은 정수로 적어 주세요.'; return null; }
      if (n < min || n > max) {
        errs[name] = label + '은 ' + min + '~' + max + ' 사이로 적어 주세요.';
        return null;
      }
      return n;
    }

    var hasSys = hasVal(s.sys), hasDia = hasVal(s.dia), hasPulse = hasVal(s.pulse), hasGlu = hasVal(s.glucose);
    var sys = num(s.sys, 'sys', '수축기 혈압', LIMITS.sysMin, LIMITS.sysMax);
    var dia = num(s.dia, 'dia', '이완기 혈압', LIMITS.diaMin, LIMITS.diaMax);
    var pulse = num(s.pulse, 'pulse', '맥박', LIMITS.pulseMin, LIMITS.pulseMax);
    var glucose = num(s.glucose, 'glucose', '혈당', LIMITS.gluMin, LIMITS.gluMax);

    if (hasSys && !hasDia) errs.dia = '이완기 혈압도 적어 주세요.';
    if (!hasSys && hasDia) errs.sys = '수축기 혈압도 적어 주세요.';
    if (sys !== null && dia !== null && dia >= sys && !errs.dia) {
      errs.dia = '이완기 혈압은 수축기보다 낮아야 합니다.';
    }
    if (hasPulse && !errs.sys && !errs.dia && (sys === null || dia === null)) {
      errs.pulse = '맥박은 혈압과 함께 적어 주세요.';
    }
    var tag = null;
    if (hasGlu) {
      if (s.glucoseTag === 'before' || s.glucoseTag === 'after') tag = s.glucoseTag;
      else if (!errs.glucose) errs.glucoseTag = '식전·식후 중 하나를 골라 주세요.';
    }
    if (!hasSys && !hasDia && !hasGlu) {
      errs.form = '혈압(수축기·이완기) 또는 혈당 중 하나는 적어 주세요.';
    }

    var memo = String(s.memo == null ? '' : s.memo).replace(/\s+/g, ' ').trim();
    if (memo.length > MEMO_MAX) errs.memo = '메모는 ' + MEMO_MAX + '자 이하로 적어 주세요.';

    var ok = true;
    for (var k in errs) { if (Object.prototype.hasOwnProperty.call(errs, k)) { ok = false; break; } }

    return {
      ok: ok,
      errors: errs,
      value: {
        date: date,
        time: time,
        period: period,
        sys: sys,
        dia: dia,
        pulse: pulse,
        glucose: glucose,
        glucoseTag: tag,
        memo: memo
      }
    };
  }

  function hasBp(r) { return !!r && r.sys !== null && r.sys !== undefined && r.dia !== null && r.dia !== undefined; }
  function hasGlucose(r) { return !!r && r.glucose !== null && r.glucose !== undefined; }
  function hasPulse(r) { return !!r && r.pulse !== null && r.pulse !== undefined; }

  /* ── 저장 상태 정리 ───────────────────────────────────────── */
  function defaultState() { return { v: 1, records: [] }; }

  /* 날짜 내림차순 → 시간 내림차순 → createdAt 내림차순 → id 내림차순 */
  function sortRecords(records) {
    var list = (records || []).slice();
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if (a.time !== b.time) return a.time < b.time ? 1 : -1;
      var ca = Number(a.createdAt) || 0, cb = Number(b.createdAt) || 0;
      if (ca !== cb) return cb - ca;
      if (a.id !== b.id) return a.id < b.id ? 1 : -1;
      return 0;
    });
    return list;
  }

  /* 날짜·시간 오름차순 (CSV·그래프용) */
  function sortRecordsAsc(records) {
    var list = (records || []).slice();
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.time !== b.time) return a.time < b.time ? -1 : 1;
      var ca = Number(a.createdAt) || 0, cb = Number(b.createdAt) || 0;
      if (ca !== cb) return ca - cb;
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      return 0;
    });
    return list;
  }

  function sanitizeRecord(raw, fallbackId, now) {
    if (!raw || typeof raw !== 'object') return null;
    var v = validateRecord(raw);
    if (!v.ok) return null;
    var id = (typeof raw.id === 'string' && ID_RE.test(raw.id)) ? raw.id : fallbackId;
    var ca = (typeof raw.createdAt === 'number' && isFinite(raw.createdAt)) ? raw.createdAt : (now || 0);
    var ua = (typeof raw.updatedAt === 'number' && isFinite(raw.updatedAt)) ? raw.updatedAt : ca;
    return {
      id: id,
      date: v.value.date,
      time: v.value.time,
      period: v.value.period,
      sys: v.value.sys,
      dia: v.value.dia,
      pulse: v.value.pulse,
      glucose: v.value.glucose,
      glucoseTag: v.value.glucoseTag,
      memo: v.value.memo,
      createdAt: ca,
      updatedAt: ua
    };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.records)) return defaultState();
    var out = [], seen = {};
    for (var i = 0; i < raw.records.length; i++) {
      var rec = sanitizeRecord(raw.records[i], 'r' + i, 0);
      if (!rec) continue;
      if (seen[rec.id]) {
        var k = 1, cand = rec.id + '_' + k;
        while (seen[cand]) { k++; cand = rec.id + '_' + k; }
        rec.id = cand;
      }
      seen[rec.id] = true;
      out.push(rec);
    }
    out = sortRecords(out);
    if (out.length > MAX_RECORDS) out.length = MAX_RECORDS;
    return { v: 1, records: out };
  }

  /* ── 기록 추가·수정·삭제 ──────────────────────────────────── */
  function findRecord(records, id) {
    for (var i = 0; i < (records || []).length; i++) if (records[i].id === id) return records[i];
    return null;
  }

  function defaultIdGen(now) {
    var r = Math.random().toString(36).slice(2, 6);
    return 'r' + Number(now).toString(36) + r;
  }

  /* idOrNull 이 null 이면 새 기록, 있으면 그 기록을 수정합니다.
     now·idGen 은 테스트에서 결정적으로 넣기 위한 선택 인자입니다. */
  function saveRecord(records, idOrNull, fields, now, idGen) {
    var list = (records || []).slice();
    var v = validateRecord(fields);
    if (!v.ok) return { ok: false, errors: v.errors, records: list, record: null };
    var stamp = (typeof now === 'number' && isFinite(now)) ? now : Date.now();
    if (idOrNull) {
      var idx = -1;
      for (var i = 0; i < list.length; i++) if (list[i].id === idOrNull) { idx = i; break; }
      if (idx < 0) return { ok: false, errors: { form: '수정할 기록을 찾지 못했습니다.' }, records: list, record: null };
      var old = list[idx];
      var upd = {
        id: old.id, date: v.value.date, time: v.value.time, period: v.value.period,
        sys: v.value.sys, dia: v.value.dia, pulse: v.value.pulse,
        glucose: v.value.glucose, glucoseTag: v.value.glucoseTag, memo: v.value.memo,
        createdAt: old.createdAt, updatedAt: stamp
      };
      list[idx] = upd;
      return { ok: true, errors: {}, records: sortRecords(list), record: upd };
    }
    var gen = (typeof idGen === 'function') ? idGen : defaultIdGen;
    var id = String(gen(stamp, list));
    var k = 1, base = id;
    while (findRecord(list, id)) { id = base + '-' + k; k++; }
    if (!ID_RE.test(id)) id = id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || ('r' + stamp);
    var rec = {
      id: id, date: v.value.date, time: v.value.time, period: v.value.period,
      sys: v.value.sys, dia: v.value.dia, pulse: v.value.pulse,
      glucose: v.value.glucose, glucoseTag: v.value.glucoseTag, memo: v.value.memo,
      createdAt: stamp, updatedAt: stamp
    };
    list.push(rec);
    list = sortRecords(list);
    if (list.length > MAX_RECORDS) list.length = MAX_RECORDS;
    return { ok: true, errors: {}, records: list, record: rec };
  }

  function deleteRecord(records, id) {
    var list = (records || []).slice(), out = [], removed = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { removed = true; continue; }
      out.push(list[i]);
    }
    return { records: out, removed: removed };
  }

  /* filter: 'all' | 'bp' | 'glu' — 날짜 내림차순 정렬 */
  function filterRecords(records, filter) {
    var list = (records || []).filter(function (r) {
      if (filter === 'bp') return hasBp(r);
      if (filter === 'glu') return hasGlucose(r);
      return true;
    });
    return sortRecords(list);
  }

  /* ── 기간 통계 ────────────────────────────────────────────── */
  function windowRecords(records, endKey, days) {
    var fromKey = addDays(endKey, -(days - 1));
    return (records || []).filter(function (r) {
      return r && typeof r.date === 'string' && r.date >= fromKey && r.date <= endKey;
    });
  }

  function periodStats(bps, period) {
    var arr = bps.filter(function (r) { return r.period === period; });
    var sysArr = arr.map(function (r) { return r.sys; });
    var diaArr = arr.map(function (r) { return r.dia; });
    var pulseArr = arr.filter(hasPulse).map(function (r) { return r.pulse; });
    return {
      count: arr.length,
      sysAvg: avgOfInts(sysArr),
      diaAvg: avgOfInts(diaArr),
      pulseAvg: avgOfInts(pulseArr)
    };
  }

  function minOf(arr) { if (!arr.length) return null; var m = arr[0]; for (var i = 1; i < arr.length; i++) if (arr[i] < m) m = arr[i]; return m; }
  function maxOf(arr) { if (!arr.length) return null; var m = arr[0]; for (var i = 1; i < arr.length; i++) if (arr[i] > m) m = arr[i]; return m; }

  function statsFor(records, endKey, days) {
    var list = windowRecords(records, endKey, days);
    var bps = list.filter(hasBp);
    var glus = list.filter(hasGlucose);
    var sysArr = bps.map(function (r) { return r.sys; });
    var diaArr = bps.map(function (r) { return r.dia; });
    var pulseArr = bps.filter(hasPulse).map(function (r) { return r.pulse; });
    var gluArr = glus.map(function (r) { return r.glucose; });
    var before = [], after = [];
    glus.forEach(function (r) {
      if (r.glucoseTag === 'before') before.push(r.glucose);
      else if (r.glucoseTag === 'after') after.push(r.glucose);
    });
    return {
      days: days,
      fromKey: addDays(endKey, -(days - 1)),
      toKey: endKey,
      count: list.length,
      bpCount: bps.length,
      gluCount: glus.length,
      pulseCount: pulseArr.length,
      sysAvg: avgOfInts(sysArr),
      diaAvg: avgOfInts(diaArr),
      pulseAvg: avgOfInts(pulseArr),
      sysMax: maxOf(sysArr), sysMin: minOf(sysArr),
      diaMax: maxOf(diaArr), diaMin: minOf(diaArr),
      pulseMax: maxOf(pulseArr), pulseMin: minOf(pulseArr),
      gluAvg: avgOfInts(gluArr),
      gluMax: maxOf(gluArr), gluMin: minOf(gluArr),
      gluBeforeAvg: avgOfInts(before), gluAfterAvg: avgOfInts(after),
      gluBeforeCount: before.length, gluAfterCount: after.length,
      am: periodStats(bps, 'am'),
      pm: periodStats(bps, 'pm')
    };
  }

  /* 직전 같은 길이 기간 대비 변화 — 기본 7일씩 비교 */
  function deltaFor(records, endKey, days) {
    var span = days || 7;
    var cur = statsFor(records, endKey, span);
    var prevEnd = addDays(endKey, -span);
    var prev = statsFor(records, prevEnd, span);
    function cmp(curV, prevV) {
      if (curV === null || prevV === null) return { delta: null, pct: null };
      var ct = Math.round(curV * 10), pt = Math.round(prevV * 10);
      var dt = ct - pt;
      return {
        delta: dt / 10,
        pct: pt !== 0 ? Math.round(dt * 1000 / pt) / 10 : null
      };
    }
    return {
      span: span,
      cur: cur,
      prev: prev,
      hasPrev: prev.bpCount > 0,
      hasCur: cur.bpCount > 0,
      sys: cmp(cur.sysAvg, prev.sysAvg),
      dia: cmp(cur.diaAvg, prev.diaAvg),
      pulse: cmp(cur.pulseAvg, prev.pulseAvg),
      glu: cmp(cur.gluAvg, prev.gluAvg)
    };
  }

  /* ── 14일 추이 그래프 모델 ────────────────────────────────── */
  function tickStepFor(range) {
    if (range <= 60) return 10;
    if (range <= 120) return 20;
    if (range <= 240) return 30;
    return 50;
  }

  function chartModel(records, endKey, days, opts) {
    var n = days || CHART_DAYS;
    var o = opts || {};
    var w = o.w || CHART_GEOM.w, h = o.h || CHART_GEOM.h;
    var padL = o.padL == null ? CHART_GEOM.padL : o.padL;
    var padR = o.padR == null ? CHART_GEOM.padR : o.padR;
    var padT = o.padT == null ? CHART_GEOM.padT : o.padT;
    var padB = o.padB == null ? CHART_GEOM.padB : o.padB;
    var fromKey = addDays(endKey, -(n - 1));
    var bps = (records || []).filter(function (r) {
      return r && hasBp(r) && r.date >= fromKey && r.date <= endKey;
    });
    bps = sortRecordsAsc(bps);

    var base = {
      days: n, fromKey: fromKey, toKey: endKey, empty: bps.length === 0,
      points: [], yMin: null, yMax: null, ticks: [], dayTicks: [], refs: [],
      geom: { w: w, h: h, padL: padL, padR: padR, padT: padT, padB: padB, plotW: w - padL - padR, plotH: h - padT - padB, step: (w - padL - padR) / n }
    };

    var lo = Infinity, hi = -Infinity;
    bps.forEach(function (r) { if (r.sys < lo) lo = r.sys; if (r.dia < lo) lo = r.dia; if (r.sys > hi) hi = r.sys; if (r.dia > hi) hi = r.dia; });

    var yMin, yMax;
    if (bps.length) {
      yMin = Math.floor((lo - 10) / 10) * 10;
      if (yMin < 30) yMin = 30;
      yMax = Math.ceil((hi + 10) / 10) * 10;
      if (yMax - yMin < 40) yMax = yMin + 40;
    } else {
      yMin = 50; yMax = 150;
    }
    var plotW = w - padL - padR, plotH = h - padT - padB, step = plotW / n;
    function yOf(v) { return round2(padT + (yMax - v) / (yMax - yMin) * plotH); }
    function xOf(i, frac) { return round2(padL + (i + frac) * step); }

    var pts = bps.map(function (r) {
      var off = diffDays(fromKey, r.date);
      var frac = minutesOfDay(r.time) / 1440;
      return {
        id: r.id, date: r.date, time: r.time, period: r.period,
        sys: r.sys, dia: r.dia, pulse: hasPulse(r) ? r.pulse : null,
        x: xOf(off, frac), ySys: yOf(r.sys), yDia: yOf(r.dia)
      };
    });

    var stepY = tickStepFor(yMax - yMin);
    var ticks = [];
    var start = Math.ceil(yMin / stepY) * stepY;
    for (var v = start; v <= yMax; v += stepY) ticks.push({ v: v, y: yOf(v) });

    var labelEvery = n > 10 ? 2 : 1;
    var dayTicks = [];
    for (var i = 0; i < n; i++) {
      var dk = addDays(fromKey, i);
      var d = parseKey(dk);
      dayTicks.push({
        date: dk, day: d.getDate(), month: d.getMonth() + 1,
        label: (d.getMonth() + 1) + '/' + d.getDate(),
        x: round2(padL + (i + 0.5) * step),
        showLabel: i % labelEvery === 0
      });
    }

    var refs = [];
    if (REF_SYS >= yMin && REF_SYS <= yMax) refs.push({ v: REF_SYS, y: yOf(REF_SYS), kind: 'sys' });
    if (REF_DIA >= yMin && REF_DIA <= yMax) refs.push({ v: REF_DIA, y: yOf(REF_DIA), kind: 'dia' });

    base.points = pts;
    base.yMin = yMin; base.yMax = yMax;
    base.ticks = ticks; base.dayTicks = dayTicks; base.refs = refs;
    base.span = { sysMax: maxOf(bps.map(function (r) { return r.sys; })), sysMin: minOf(bps.map(function (r) { return r.sys; })),
                  diaMax: maxOf(bps.map(function (r) { return r.dia; })), diaMin: minOf(bps.map(function (r) { return r.dia; })) };
    return base;
  }

  /* ── 요약 텍스트 · CSV · 백업 ─────────────────────────────── */
  function bpText(sys, dia) {
    return fmtAvg(sys) + '/' + fmtAvg(dia);
  }

  function recordLine(r) {
    var parts = [];
    if (hasBp(r)) parts.push(r.sys + '/' + r.dia + ' mmHg');
    if (hasPulse(r)) parts.push('맥박 ' + r.pulse);
    if (hasGlucose(r)) {
      parts.push('혈당 ' + r.glucose + ' mg/dL (' + glucoseTagLabel(r.glucoseTag, true) + ')');
    }
    return parts.join(' · ');
  }

  function summaryText(records, endKey, siteUrl) {
    var s7 = statsFor(records, endKey, 7);
    var s30 = statsFor(records, endKey, 30);
    var d = deltaFor(records, endKey, 7);
    var lines = [];
    lines.push('🩺 혈압·혈당 기록 · ' + fmtDateLong(endKey));
    if (s7.bpCount) {
      lines.push('최근 7일 평균 혈압 ' + bpText(s7.sysAvg, s7.diaAvg) + ' mmHg (' + s7.bpCount + '회)'
        + (s7.pulseCount ? ' · 평균 맥박 ' + fmtAvg(s7.pulseAvg) + '회/분' : ''));
      lines.push('아침 ' + (s7.am.count ? bpText(s7.am.sysAvg, s7.am.diaAvg) + ' (' + s7.am.count + '회)' : '기록 없음')
        + ' · 저녁 ' + (s7.pm.count ? bpText(s7.pm.sysAvg, s7.pm.diaAvg) + ' (' + s7.pm.count + '회)' : '기록 없음'));
    } else {
      lines.push('최근 7일 혈압 기록 없음');
    }
    if (s7.gluCount) {
      lines.push('최근 7일 평균 혈당 ' + fmtAvg(s7.gluAvg) + ' mg/dL (' + s7.gluCount + '회)'
        + (s7.gluBeforeCount ? ' · 식전 ' + fmtAvg(s7.gluBeforeAvg) : '')
        + (s7.gluAfterCount ? ' · 식후 ' + fmtAvg(s7.gluAfterAvg) : ''));
    } else if (s7.count) {
      lines.push('최근 7일 혈당 기록 없음');
    }
    if (d.hasCur && d.hasPrev && d.sys.delta !== null) {
      lines.push('직전 7일 대비 수축기 ' + fmtSigned(d.sys.delta) + ' mmHg (' + fmtSigned(d.sys.pct) + '%) · 이완기 '
        + fmtSigned(d.dia.delta) + ' mmHg');
    }
    lines.push('최근 30일 혈압 ' + s30.bpCount + '회 · 혈당 ' + s30.gluCount + '회 · 전체 기록 ' + (records || []).length + '회');
    lines.push('');
    var recent = sortRecords(records).slice(0, 5);
    if (!recent.length) {
      lines.push('아직 기록이 없어요.');
    } else {
      lines.push('최근 기록');
      recent.forEach(function (r) {
        lines.push('· ' + r.date.slice(5).replace('-', '/') + ' ' + periodLabel(r.period) + ' ' + r.time + ' — ' + recordLine(r)
          + (r.memo ? ' · ' + r.memo : ''));
      });
    }
    if (siteUrl) { lines.push(''); lines.push('기록: ' + siteUrl); }
    return lines.join('\n');
  }

  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\r\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }

  function nOrEmpty(v) { return (v === null || v === undefined) ? '' : String(v); }

  function toCsv(records) {
    var rows = sortRecordsAsc(records || []);
    var out = ['날짜,시간,구분,수축기(mmHg),이완기(mmHg),맥박(회/분),혈당(mg/dL),혈당구분,메모'];
    rows.forEach(function (r) {
      out.push([
        r.date, r.time, periodLabel(r.period),
        nOrEmpty(r.sys), nOrEmpty(r.dia), nOrEmpty(r.pulse), nOrEmpty(r.glucose),
        glucoseTagLabel(r.glucoseTag, true), csvCell(r.memo)
      ].join(','));
    });
    return '\uFEFF' + out.join('\r\n') + '\r\n';
  }

  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: APP_SLUG, v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === APP_SLUG && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (Array.isArray(obj.records)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    APP_SLUG: APP_SLUG,
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    PERIODS: PERIODS,
    GLUCOSE_TAGS: GLUCOSE_TAGS,
    LIMITS: LIMITS,
    MEMO_MAX: MEMO_MAX,
    MAX_RECORDS: MAX_RECORDS,
    WINDOWS: WINDOWS,
    CHART_DAYS: CHART_DAYS,
    REF_SYS: REF_SYS,
    REF_DIA: REF_DIA,
    CHART_GEOM: CHART_GEOM,
    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    isValidTime: isValidTime, minutesOfDay: minutesOfDay, periodFromHour: periodFromHour,
    fmtDateLong: fmtDateLong, fmtDateShort: fmtDateShort,
    hasVal: hasVal, parseNum: parseNum, round1: round1, round2: round2,
    avgTenths: avgTenths, avgOfInts: avgOfInts,
    fmtAvg: fmtAvg, fmt1: fmt1, fmtSigned: fmtSigned,
    periodLabel: periodLabel, periodEmoji: periodEmoji, glucoseTagLabel: glucoseTagLabel,
    mgdlToMmol: mgdlToMmol, mmolToMgdl: mmolToMgdl,
    validateRecord: validateRecord, hasBp: hasBp, hasGlucose: hasGlucose, hasPulse: hasPulse,
    defaultState: defaultState, sortRecords: sortRecords, sortRecordsAsc: sortRecordsAsc,
    sanitizeRecord: sanitizeRecord, sanitizeState: sanitizeState,
    findRecord: findRecord, saveRecord: saveRecord, deleteRecord: deleteRecord,
    filterRecords: filterRecords, windowRecords: windowRecords, periodStats: periodStats,
    statsFor: statsFor, deltaFor: deltaFor,
    tickStepFor: tickStepFor, chartModel: chartModel,
    bpText: bpText, recordLine: recordLine, summaryText: summaryText,
    csvCell: csvCell, toCsv: toCsv, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BpLog = api;
})(typeof window !== 'undefined' ? window : globalThis);
