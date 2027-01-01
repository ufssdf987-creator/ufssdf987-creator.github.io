/*!
 * calc.js — 수면 사이클·기상시간 계산기 & 수면 기록장 (111호 /sleep-cycle/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.SleepCycleCalc 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(직접 구현 · math · datetime)으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 수면 사이클: 성인의 한 수면 사이클을 약 90분으로 본다. 추천 4·5·6사이클
 *      = 6시간 · 7시간 30분 · 9시간 수면.
 *  · 잠드는 데 걸리는 시간(수면 잠복기, 기본 14분, 0~60분 정수): 잠자리에 누운 시각부터
 *      실제로 잠들기까지의 시간. 기상 시각 = 기준 시각 + 잠복기 + 90 × 사이클.
 *      취침 시각 = 기상 시각 − 잠복기 − 90 × 사이클.
 *      시각은 자정을 넘으면 24시간(1440분) 모듈로로 감고, 날짜가 넘어간 횟수를 dayOffset 으로 센다.
 *        기상: dayOffset 0 = 오늘, 1 = 내일 (기준 23:59 + 60 + 540 = 24:59 → 최대 1)
 *        취침: dayOffset 0 = 당일, −1 = 전날 (기상 00:00 − 60 − 540 = −10:00 → 최소 −1)
 *  · 수면 시간: (기상 − 취침 + 1440) mod 1440 분. 0분(같은 시각)이나 16시간(960분) 초과는 오류.
 *  · 수면 기록장 (localStorage, 키 sleepCycle.v1)
 *      { v: 1, latencyMin: 14, records: [{ id, date, bed, wake, mood, memo, createdAt, updatedAt }] }
 *      날짜는 하루에 하나 — 같은 날짜를 다시 넣으면 그 날 기록을 바꾼다. 최대 365개(최근 날짜만 남김).
 *      id = 'rec-' + date.
 *  · 7일/30일 평균: 오늘(포함)부터 거꾸로 N일 달력 창 [오늘−(N−1) … 오늘] 안의 기록만 평균.
 *      기록이 없으면 null. 평균은 분 단위 반올림(floor(x + 0.5)).
 *  · 규칙성 점수(최근 7일 창, 기록 2개 이상):
 *      취침 시각의 원형 표준편차(circular SD, 24시간=1440분 주기 — 자정을 넘어도 이어짐)와
 *      수면 시간의 모집단 표준편차(분)를 더해 감점한다.
 *        R = |Σ e^{iθ}| / n,  θ = 2π × 취침분 / 1440
 *        circularSD(분) = sqrt(−2 ln R) × 1440 / (2π)      (R=0 이면 720분)
 *        penalty = round2(circularSD × 1.2 + durSD × 1.0)
 *        score = clamp(round(100 − penalty), 0, 100)
 *      등급: 85 이상 매우 규칙적 · 70 이상 규칙적인 편 · 50 이상 조금 불규칙 · 그 아래 불규칙.
 *  · 수면 부채(최근 7일 창): 기준 7시간 30분(450분)보다 모자란 날의 부족분만 더한다.
 *      debtMin = Σ max(0, 450 − 수면분).  기록 0일 → none, 3일 미만 → low-data,
 *      debtMin ≥ 600분 → high, ≥ 180분 → warn, 그 밖 → ok.
 *  · CSV: UTF-8 BOM + CRLF, 날짜 오름차순, 쉼표·따옴표·줄바꿈이 있는 칸은 큰따옴표로 감싼다.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'sleep-cycle';
  var DATA_DATE = '2027-01-01';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var CYCLE_MIN = 90;
  var CYCLE_OPTIONS = [4, 5, 6];
  var DEFAULT_LATENCY = 14;
  var LATENCY_MIN = 0;
  var LATENCY_MAX = 60;
  var TARGET_SLEEP_MIN = 450;
  var ADULT_MIN_MIN = 420;
  var ADULT_MAX_MIN = 540;
  var MAX_DURATION_MIN = 960;
  var MAX_RECORDS = 365;
  var MAX_MEMO = 60;
  var DEBT_WARN_MIN = 180;
  var DEBT_HIGH_MIN = 600;
  var DAY_MIN = 1440;

  var MOODS = [
    { v: 1, emoji: '😫', label: '매우 피곤' },
    { v: 2, emoji: '😕', label: '좀 피곤' },
    { v: 3, emoji: '😐', label: '보통' },
    { v: 4, emoji: '🙂', label: '괜찮음' },
    { v: 5, emoji: '😄', label: '개운함' }
  ];

  /* ══════════════════════════════════════════════════════════════
   * 날짜·시각·숫자 도우미
   * ══════════════════════════════════════════════════════════════ */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** ms 타임스탬프 → KST 'YYYY-MM-DD' (기기 시간대와 상관없이 결정적) */
  function kstKey(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  /** ms 타임스탬프 → KST 'HH:MM' */
  function kstHM(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }

  /** 'YYYY-MM-DD' → UTC 정오 Date (잘못된 날짜면 null) */
  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1000 || y > 9999) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function isValidKey(key) { return parseKey(key) !== null; }
  function keyOf(dt) {
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }
  function addDays(key, n) {
    var dt = parseKey(key);
    if (!dt) return '';
    dt.setUTCDate(dt.getUTCDate() + Number(n));
    return keyOf(dt);
  }
  function weekdayIndex(key) {
    var dt = parseKey(key);
    return dt ? dt.getUTCDay() : -1;
  }
  function weekdayOf(key) {
    var i = weekdayIndex(key);
    return i >= 0 ? WEEKDAYS[i] : '';
  }
  function fmtDateHuman(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }
  function fmtDateLong(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return dt.getUTCFullYear() + '년 ' + (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }

  /** 'HH:MM' (한 자리 시도 허용) → 0~1439 분. 잘못되면 null */
  function parseHM(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return h * 60 + mi;
  }
  /** 분(정수, 음수·1440 이상 가능) → 24시간 모듈로 'HH:MM' */
  function fmtHM(mins) {
    var n = Number(mins);
    if (!isFinite(n)) return '';
    var m = Math.round(n);
    m = ((m % DAY_MIN) + DAY_MIN) % DAY_MIN;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  /** 분 → '7시간 30분' (음수·비숫자는 '') */
  function fmtDur(mins) {
    var n = Number(mins);
    if (!isFinite(n) || n < 0) return '';
    n = Math.round(n);
    var h = Math.floor(n / 60), m = n % 60;
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }
  /** 분 → '7:30' (큰 숫자용, 시:분 두 자리) */
  function fmtDurClock(mins) {
    var n = Number(mins);
    if (!isFinite(n) || n < 0) return '';
    n = Math.round(n);
    return Math.floor(n / 60) + ':' + pad2(n % 60);
  }
  function round2(x) { return Math.floor(x * 100 + 0.5) / 100; }

  /* ══════════════════════════════════════════════════════════════
   * 1) 수면 사이클 계산 (두 방향)
   * ══════════════════════════════════════════════════════════════ */
  var LATENCY_ERR = '잠드는 데 걸리는 시간은 0~60분 사이 정수로 넣어 주세요.';

  function validateLatency(v) {
    var s = String(v == null ? '' : v).trim();
    if (!/^\d{1,3}$/.test(s)) return { ok: false, error: LATENCY_ERR };
    var n = Number(s);
    if (n < LATENCY_MIN || n > LATENCY_MAX) return { ok: false, error: LATENCY_ERR };
    return { ok: true, value: n };
  }

  /**
   * 탭 A — 지금 자면 언제 일어날까?
   * @param {string} baseHM  잠자리에 누운 시각 'HH:MM'
   * @param {number|string} latency  잠드는 데 걸리는 시간(분)
   */
  function wakeTimes(baseHM, latency) {
    var base = parseHM(baseHM);
    if (base === null) return { ok: false, field: 'base', error: '지금 시각을 HH:MM 형식으로 넣어 주세요.' };
    var lat = validateLatency(latency);
    if (!lat.ok) return { ok: false, field: 'latency', error: lat.error };
    var l = lat.value;
    var results = CYCLE_OPTIONS.map(function (c) {
      var sleepMin = CYCLE_MIN * c;
      var raw = base + l + sleepMin;
      var offset = Math.floor(raw / DAY_MIN);
      var hm = fmtHM(raw);
      return {
        cycles: c,
        sleepMin: sleepMin,
        inBedMin: l + sleepMin,
        hm: hm,
        dayOffset: offset,
        dayLabel: offset === 0 ? '오늘' : '내일',
        tag: c === 5 ? '추천' : (c === 4 ? '짧음' : '여유')
      };
    });
    return { ok: true, base: fmtHM(base), latency: l, results: results };
  }

  /**
   * 탭 B — 이 시각에 일어나려면 언제 잘까?
   * @param {string} wakeHM  일어나고 싶은 시각 'HH:MM'
   * @param {number|string} latency  잠드는 데 걸리는 시간(분)
   */
  function bedTimes(wakeHM, latency) {
    var wake = parseHM(wakeHM);
    if (wake === null) return { ok: false, field: 'wake', error: '일어나고 싶은 시각을 HH:MM 형식으로 넣어 주세요.' };
    var lat = validateLatency(latency);
    if (!lat.ok) return { ok: false, field: 'latency', error: lat.error };
    var l = lat.value;
    var results = CYCLE_OPTIONS.map(function (c) {
      var sleepMin = CYCLE_MIN * c;
      var raw = wake - l - sleepMin;
      var offset = Math.min(0, Math.floor(raw / DAY_MIN));
      var hm = fmtHM(raw);
      return {
        cycles: c,
        sleepMin: sleepMin,
        inBedMin: l + sleepMin,
        hm: hm,
        dayOffset: offset,
        dayLabel: offset === 0 ? '당일' : '전날',
        tag: c === 5 ? '추천' : (c === 4 ? '짧음' : '여유')
      };
    });
    return { ok: true, wake: fmtHM(wake), latency: l, results: results };
  }

  /* ══════════════════════════════════════════════════════════════
   * 2) 수면 기록
   * ══════════════════════════════════════════════════════════════ */
  /** (기상 − 취침 + 1440) mod 1440 분. 잘못된 시각이면 null, 같으면 0 */
  function sleepDuration(bedHM, wakeHM) {
    var b = parseHM(bedHM), w = parseHM(wakeHM);
    if (b === null || w === null) return null;
    return ((w - b) % DAY_MIN + DAY_MIN) % DAY_MIN;
  }

  function moodOf(v) {
    var n = Number(v);
    for (var i = 0; i < MOODS.length; i++) if (MOODS[i].v === n) return MOODS[i];
    return null;
  }

  function cleanMemo(s) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    if (t.length > MAX_MEMO) t = t.slice(0, MAX_MEMO);
    return t;
  }

  function recordId(date) { return 'rec-' + date; }

  /**
   * 기록 입력값 검증 → { ok:true, item } 또는 { ok:false, field, error }
   * @param {{date,bed,wake,mood,memo}} input
   * @param {number} now  ms 타임스탬프 (createdAt/updatedAt)
   * @param {string} todayKey  오늘 날짜 키 (미래 날짜 거부용)
   * @param {Array} [existing]  기존 기록 (같은 날짜면 createdAt 유지)
   */
  function buildRecord(input, now, todayKey, existing) {
    var o = input || {};
    var date = String(o.date == null ? '' : o.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidKey(date)) {
      return { ok: false, field: 'date', error: '날짜를 YYYY-MM-DD 형식으로 넣어 주세요.' };
    }
    if (isValidKey(todayKey) && date > todayKey) {
      return { ok: false, field: 'date', error: '오늘 이후 날짜는 기록할 수 없어요.' };
    }
    if (date < '2000-01-01') {
      return { ok: false, field: 'date', error: '날짜를 다시 확인해 주세요.' };
    }
    var b = parseHM(o.bed);
    if (b === null) return { ok: false, field: 'bed', error: '잠든 시각을 HH:MM 형식으로 넣어 주세요.' };
    var w = parseHM(o.wake);
    if (w === null) return { ok: false, field: 'wake', error: '깬 시각을 HH:MM 형식으로 넣어 주세요.' };
    var dur = sleepDuration(o.bed, o.wake);
    if (dur === 0) return { ok: false, field: 'wake', error: '잠든 시각과 깬 시각이 같아요. 다르게 넣어 주세요.' };
    if (dur > MAX_DURATION_MIN) return { ok: false, field: 'wake', error: '수면 시간이 16시간을 넘어요. 잠든 시각과 깬 시각을 확인해 주세요.' };
    var mood = o.mood === undefined || o.mood === null || o.mood === '' ? 3 : Number(o.mood);
    if (!moodOf(mood)) return { ok: false, field: 'mood', error: '기분은 1~5 중에서 골라 주세요.' };
    var memo = cleanMemo(o.memo);
    var stamp = Number(now) || 0;
    var prev = existing ? findRecordByDate(existing, date) : null;
    var item = {
      id: recordId(date),
      date: date,
      bed: fmtHM(b),
      wake: fmtHM(w),
      mood: mood,
      memo: memo,
      createdAt: prev ? prev.createdAt : stamp,
      updatedAt: stamp
    };
    return { ok: true, item: item };
  }

  function findRecordByDate(records, date) {
    var list = Array.isArray(records) ? records : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].date === date) return list[i];
    return null;
  }
  function findRecord(records, id) {
    var list = Array.isArray(records) ? records : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  function sortRecordsAsc(records) {
    return (Array.isArray(records) ? records.slice() : []).sort(function (a, b) {
      return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
    });
  }
  function sortRecordsDesc(records) {
    return sortRecordsAsc(records).reverse();
  }

  /** 같은 날짜 기록은 새 기록으로 바꾸고, 날짜 오름차순 유지 · 최근 MAX_RECORDS 개만 남김 */
  function addRecord(records, item) {
    var list = (Array.isArray(records) ? records : []).filter(function (r) {
      return r && r.date !== item.date && r.id !== item.id;
    });
    list.push(item);
    list = sortRecordsAsc(list);
    if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS);
    return list;
  }
  function deleteRecord(records, id) {
    return (Array.isArray(records) ? records : []).filter(function (r) { return r && r.id !== id; });
  }

  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var date = String(r.date == null ? '' : r.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidKey(date)) return null;
    var b = parseHM(r.bed), w = parseHM(r.wake);
    if (b === null || w === null) return null;
    var dur = ((w - b) % DAY_MIN + DAY_MIN) % DAY_MIN;
    if (dur < 1 || dur > MAX_DURATION_MIN) return null;
    var mood = Number(r.mood);
    if (!moodOf(mood)) mood = 3;
    var created = Number(r.createdAt), updated = Number(r.updatedAt);
    return {
      id: recordId(date),
      date: date,
      bed: fmtHM(b),
      wake: fmtHM(w),
      mood: mood,
      memo: cleanMemo(r.memo),
      createdAt: isFinite(created) && created > 0 ? Math.floor(created) : 0,
      updatedAt: isFinite(updated) && updated > 0 ? Math.floor(updated) : (isFinite(created) && created > 0 ? Math.floor(created) : 0)
    };
  }

  function defaultState() {
    return { v: 1, latencyMin: DEFAULT_LATENCY, records: [] };
  }

  function sanitizeState(obj) {
    var src = (obj && typeof obj === 'object') ? obj : {};
    var lat = validateLatency(src.latencyMin);
    var latencyMin = lat.ok ? lat.value : DEFAULT_LATENCY;
    var raw = Array.isArray(src.records) ? src.records : [];
    var byDate = {};
    raw.forEach(function (r) {
      var s = sanitizeRecord(r);
      if (s) byDate[s.date] = s;
    });
    var list = sortRecordsAsc(Object.keys(byDate).map(function (k) { return byDate[k]; }));
    if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS);
    return { v: 1, latencyMin: latencyMin, records: list };
  }

  /* ══════════════════════════════════════════════════════════════
   * 3) 통계 · 규칙성 · 수면 부채
   * ══════════════════════════════════════════════════════════════ */
  /** 오늘 포함 최근 N일 달력 창 [오늘−(N−1) … 오늘] 안의 기록 (날짜 오름차순) */
  function windowRecords(records, todayKey, days) {
    if (!isValidKey(todayKey)) return [];
    var n = Number(days);
    if (!(n >= 1)) return [];
    var from = addDays(todayKey, -(n - 1));
    return sortRecordsAsc(records).filter(function (r) {
      return r && isValidKey(r.date) && r.date >= from && r.date <= todayKey;
    });
  }

  function recordDuration(r) {
    var d = sleepDuration(r.bed, r.wake);
    return d === null ? 0 : d;
  }

  function avgOfMinutes(list) {
    if (!list.length) return null;
    var sum = 0;
    for (var i = 0; i < list.length; i++) sum += list[i];
    return Math.floor(sum / list.length + 0.5);
  }

  function durationStats(records, todayKey, days) {
    var w = windowRecords(records, todayKey, days);
    var durs = w.map(recordDuration);
    var total = 0;
    for (var i = 0; i < durs.length; i++) total += durs[i];
    var avg = avgOfMinutes(durs);
    return {
      days: Number(days),
      count: w.length,
      totalMin: total,
      avgMin: avg,
      avgText: avg === null ? null : fmtDur(avg)
    };
  }

  /** 취침 시각들의 원형 통계 (24시간 주기) */
  function circStats(bedMinutes) {
    var arr = Array.isArray(bedMinutes) ? bedMinutes : [];
    var n = arr.length;
    if (!n) return null;
    var C = 0, S = 0;
    for (var i = 0; i < n; i++) {
      var th = 2 * Math.PI * arr[i] / DAY_MIN;
      C += Math.cos(th);
      S += Math.sin(th);
    }
    var R = Math.sqrt(C * C + S * S) / n;
    if (R > 1) R = 1;
    if (R < 0) R = 0;
    var sdRad = R <= 1e-12 ? Math.PI : Math.sqrt(-2 * Math.log(R));
    var sdMin = sdRad * DAY_MIN / (2 * Math.PI);
    var meanRad = Math.atan2(S, C);
    var meanMin = ((meanRad * DAY_MIN / (2 * Math.PI)) % DAY_MIN + DAY_MIN) % DAY_MIN;
    return { n: n, R: R, meanMin: meanMin, sdMin: sdMin };
  }

  function popStdev(list) {
    var n = list.length;
    if (!n) return 0;
    var mean = 0, i;
    for (i = 0; i < n; i++) mean += list[i];
    mean /= n;
    var ss = 0;
    for (i = 0; i < n; i++) ss += (list[i] - mean) * (list[i] - mean);
    return Math.sqrt(ss / n);
  }

  function gradeOf(score) {
    if (score === null || score === undefined) return '기록 2일 이상 필요';
    if (score >= 85) return '매우 규칙적';
    if (score >= 70) return '규칙적인 편';
    if (score >= 50) return '조금 불규칙';
    return '불규칙';
  }

  /** 최근 7일 창 기준 규칙성 점수 — 기록 2개 미만이면 score null */
  function regularity(records, todayKey) {
    var w = windowRecords(records, todayKey, 7);
    var n = w.length;
    if (n < 2) {
      return { score: null, grade: gradeOf(null), count: n, bedCircSD: null, durSD: null, penalty: null, avgBedMin: null };
    }
    var beds = w.map(function (r) { return parseHM(r.bed); });
    var durs = w.map(recordDuration);
    var circ = circStats(beds);
    var durSD = popStdev(durs);
    var penalty = round2(circ.sdMin * 1.2 + durSD * 1.0);
    var raw = 100 - penalty;
    var score = Math.floor(raw + 0.5);
    if (score < 0) score = 0;
    if (score > 100) score = 100;
    return {
      score: score,
      grade: gradeOf(score),
      count: n,
      bedCircSD: circ.sdMin,
      durSD: durSD,
      penalty: penalty,
      avgBedMin: Math.floor(circ.meanMin + 0.5) % DAY_MIN
    };
  }

  /** 최근 7일 수면 부채 — 7시간 30분 기준으로 모자란 날의 부족분 합 */
  function debtCalc(records, todayKey) {
    var w = windowRecords(records, todayKey, 7);
    var count = w.length;
    var debt = 0;
    w.forEach(function (r) {
      var d = recordDuration(r);
      if (d < TARGET_SLEEP_MIN) debt += (TARGET_SLEEP_MIN - d);
    });
    var avg = avgOfMinutes(w.map(recordDuration));
    var level, title, text;
    if (count === 0) {
      level = 'none';
      title = '아직 수면 기록이 없어요';
      text = '기록장에 2~3일만 남기면 최근 7일 수면 부채를 계산해 드려요.';
    } else if (count < 3) {
      level = 'low-data';
      title = '기록이 아직 적어요 (' + count + '일)';
      text = '최근 7일 기록 ' + count + '일 기준 모자란 시간은 ' + fmtDur(debt) + '이에요. 3일 이상 쌓이면 더 정확하게 볼 수 있어요.';
    } else if (debt >= DEBT_HIGH_MIN) {
      level = 'high';
      title = '수면 부채가 크게 쌓였어요';
      text = '최근 7일 기록 기준 부족분이 ' + fmtDur(debt) + '이에요(7시간 30분 기준). 오늘은 5~6사이클(7시간 30분~9시간)로 자고, 주말에도 기상 시각을 크게 늦추지 않는 게 좋아요.';
    } else if (debt >= DEBT_WARN_MIN) {
      level = 'warn';
      title = '수면 부채가 조금씩 쌓이고 있어요';
      text = '최근 7일 기록 기준 부족분이 ' + fmtDur(debt) + '이에요. 오늘은 5사이클(7시간 30분) 이상 자는 걸 목표로 해보세요.';
    } else {
      level = 'ok';
      title = '수면 부채가 거의 없어요';
      text = debt === 0
        ? '최근 7일 동안 7시간 30분 기준을 모두 채웠어요. 지금 자고 일어나는 리듬을 유지해 보세요.'
        : '최근 7일 기록 기준 부족분은 ' + fmtDur(debt) + '이에요. 지금 자고 일어나는 리듬을 유지해 보세요.';
    }
    return { level: level, count: count, debtMin: debt, avgMin: avg, title: title, text: text };
  }

  /** 최근 7일 차트 데이터 — 오래된 날(6일 전)부터 오늘까지 7개 */
  function chartDays(records, todayKey) {
    var out = [];
    if (!isValidKey(todayKey)) return out;
    var byDate = {};
    (Array.isArray(records) ? records : []).forEach(function (r) { if (r && r.date) byDate[r.date] = r; });
    for (var i = 6; i >= 0; i--) {
      var key = addDays(todayKey, -i);
      var dt = parseKey(key);
      var rec = byDate[key] || null;
      var min = rec ? recordDuration(rec) : null;
      out.push({
        date: key,
        weekday: weekdayOf(key),
        label: (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate(),
        has: !!rec,
        min: min,
        h: min === null ? 0 : min / 60
      });
    }
    return out;
  }

  /* ══════════════════════════════════════════════════════════════
   * 4) 내보내기 · 백업
   * ══════════════════════════════════════════════════════════════ */
  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\r\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }
  function toCsv(records) {
    var rows = sortRecordsAsc(records || []);
    var out = ['날짜,요일,취침,기상,수면(분),수면(시간),기분,메모'];
    rows.forEach(function (r) {
      var dur = recordDuration(r);
      out.push([
        r.date, weekdayOf(r.date), r.bed, r.wake, String(dur), fmtDur(dur),
        String(r.mood), csvCell(r.memo)
      ].join(','));
    });
    return '\uFEFF' + out.join('\r\n') + '\r\n';
  }

  function toBackup(state) {
    return { app: APP_SLUG, v: 1, exportedAt: new Date().toISOString(), data: sanitizeState(state) };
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
    CYCLE_MIN: CYCLE_MIN,
    CYCLE_OPTIONS: CYCLE_OPTIONS,
    DEFAULT_LATENCY: DEFAULT_LATENCY,
    LATENCY_MIN: LATENCY_MIN,
    LATENCY_MAX: LATENCY_MAX,
    TARGET_SLEEP_MIN: TARGET_SLEEP_MIN,
    ADULT_MIN_MIN: ADULT_MIN_MIN,
    ADULT_MAX_MIN: ADULT_MAX_MIN,
    MAX_DURATION_MIN: MAX_DURATION_MIN,
    MAX_RECORDS: MAX_RECORDS,
    MAX_MEMO: MAX_MEMO,
    DEBT_WARN_MIN: DEBT_WARN_MIN,
    DEBT_HIGH_MIN: DEBT_HIGH_MIN,
    MOODS: MOODS,

    pad2: pad2, kstKey: kstKey, kstHM: kstHM, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, weekdayIndex: weekdayIndex, weekdayOf: weekdayOf,
    fmtDateHuman: fmtDateHuman, fmtDateLong: fmtDateLong,
    parseHM: parseHM, fmtHM: fmtHM, fmtDur: fmtDur, fmtDurClock: fmtDurClock, round2: round2,

    validateLatency: validateLatency, wakeTimes: wakeTimes, bedTimes: bedTimes,
    sleepDuration: sleepDuration, moodOf: moodOf, cleanMemo: cleanMemo, recordId: recordId,
    buildRecord: buildRecord, findRecordByDate: findRecordByDate, findRecord: findRecord,
    sortRecordsAsc: sortRecordsAsc, sortRecordsDesc: sortRecordsDesc,
    addRecord: addRecord, deleteRecord: deleteRecord,
    sanitizeRecord: sanitizeRecord, defaultState: defaultState, sanitizeState: sanitizeState,

    windowRecords: windowRecords, recordDuration: recordDuration, avgOfMinutes: avgOfMinutes,
    durationStats: durationStats, circStats: circStats, popStdev: popStdev, gradeOf: gradeOf,
    regularity: regularity, debtCalc: debtCalc, chartDays: chartDays,

    csvCell: csvCell, toCsv: toCsv, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SleepCycleCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
