/*!
 * calc.js — 운동 칼로리·만보 걷기 계산기 (107호 /exercise-burn/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.ExerciseBurn 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(정수·분수 연산)으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 소모 칼로리 = MET × 3.5 × 체중(kg) ÷ 200 × 시간(분)
 *      = MET × 체중(kg) × 시간(h) × 1.05  (두 식은 같은 식입니다: 3.5 × 60 ÷ 200 = 1.05)
 *    정확한 정수 연산으로 반올림(half-up) 합니다.
 *      MET(m10=×10), 체중(w10=×10), 시간(min10=×10) → kcal = floor((m10·w10·min10·7 + 200000) / 400000)
 *      (분수 표현: MET·3.5·kg·분/200 = m10·w10·min10·7 / 400000)
 *  · MET 값은 2024 Adult Compendium of Physical Activities 의 해당 활동 코드 값을 씁니다
 *    (activities 의 code). 개인 체형·강도·자세에 따라 실제 소모량은 달라지는 추정치입니다.
 *  · 걷기 보통(4.8 km/h) = 3.8 MET, 보폭 0.7 m, 10,000걸음 = 7.0 km, 약 87.5분(1시간 27.5분).
 *      걸음 → 분(min10) = floor((걸음·7 + 40) / 80)  (걸음·0.0875분)
 *      걸음 → 거리(km, 1자리) = floor((걸음·70 + 5000) / 10000) / 10
 *  · 목표 kcal → 필요 걸음 = ceil(목표·400000 / (m10·w10·875·7))  (만보 kcal 를 정확 분수로 계산)
 *  · 목표 kcal → 활동별 필요 시간(분) = ceil(목표·40000 / (m10·w10·7))
 *  · 음식 환산: 밥 한 공기 300 kcal, 아메리카노 1잔 10 kcal, 바나나 1개 100 kcal,
 *      사과 1개 95 kcal, 삶은 계란 1개 75 kcal. 개수는 소수 1자리 half-up.
 *  · 체지방 1 kg ≈ 7,700 kcal. 필요 횟수 = ceil(7700 ÷ 1회 kcal), 매일 1회면 그 횟수만큼 일.
 *  · 기록(record) 하나 = { id, date, activityId, minutes, weightKg, kcal, memo, createdAt, updatedAt }
 *      kcal 은 저장 시 계산해 두고, 불러올 때도 활동·체중·시간으로 다시 계산합니다.
 *  · 날짜 키 'YYYY-MM-DD' (기기 현지 날짜). 정오 기준 Date 로 자정·시간대 경계를 피합니다.
 *  · 기간 창 [fromKey, endKey] = endKey − (days−1) ~ endKey (오늘 포함 days일).
 *  · 이 앱은 참고용 계산·기록 도구이며 의료·처방을 대체하지 않습니다.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'exercise-burn';
  var DATA_DATE = '2026-12-31';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var GROUPS = [
    { key: 'walk', label: '걷기·러닝' },
    { key: 'cardio', label: '유산소·스포츠' },
    { key: 'strength', label: '근력·유연성' },
    { key: 'daily', label: '생활·집안일' }
  ];

  /* 2024 Adult Compendium of Physical Activities 기준 MET (code = 해당 활동 코드) */
  var ACTIVITIES = [
    { id: 'walk_slow', name: '걷기 (느리게 · 3.2 km/h)', met: 2.8, group: 'walk', emoji: '🚶', code: '17152' },
    { id: 'walk_mod', name: '걷기 (보통 · 4.8 km/h)', met: 3.8, group: 'walk', emoji: '🚶‍♂️', code: '17190' },
    { id: 'walk_brisk', name: '걷기 (빠르게 · 6.4 km/h)', met: 5.5, group: 'walk', emoji: '🚶‍♀️', code: '17220' },
    { id: 'run_8', name: '러닝 8 km/h', met: 8.5, group: 'walk', emoji: '🏃', code: '12030' },
    { id: 'run_10', name: '러닝 10 km/h', met: 9.3, group: 'walk', emoji: '🏃‍♂️', code: '12050' },
    { id: 'run_12', name: '러닝 12 km/h', met: 11.8, group: 'walk', emoji: '🏃‍♀️', code: '12080' },
    { id: 'hike', name: '등산 (오르내리기)', met: 6.0, group: 'walk', emoji: '🥾', code: '17080' },
    { id: 'stairs', name: '계단 오르기 (보통)', met: 6.8, group: 'walk', emoji: '🪜', code: '17131' },

    { id: 'bike_in', name: '실내 자전거 (보통)', met: 6.8, group: 'cardio', emoji: '🚴', code: '01200' },
    { id: 'bike_out', name: '야외 자전거 (보통 · 19~22 km/h)', met: 8.0, group: 'cardio', emoji: '🚲', code: '01030' },
    { id: 'swim_free', name: '수영 자유형 (느긋하게)', met: 5.8, group: 'cardio', emoji: '🏊', code: '18240' },
    { id: 'swim_breast', name: '수영 평영 (레저)', met: 5.3, group: 'cardio', emoji: '🏊‍♂️', code: '18265' },
    { id: 'jump_rope', name: '줄넘기 (보통)', met: 11.8, group: 'cardio', emoji: '🪢', code: '15551' },
    { id: 'badminton', name: '배드민턴 (레저)', met: 5.5, group: 'cardio', emoji: '🏸', code: '15030' },
    { id: 'soccer', name: '축구 (레저)', met: 7.0, group: 'cardio', emoji: '⚽', code: '15610' },
    { id: 'tennis', name: '테니스 (일반)', met: 6.8, group: 'cardio', emoji: '🎾', code: '15675' },
    { id: 'golf', name: '골프 (일반)', met: 4.5, group: 'cardio', emoji: '⛳', code: '15255' },
    { id: 'dance', name: '에어로빅·줌바 댄스', met: 7.3, group: 'cardio', emoji: '💃', code: '02000' },
    { id: 'jump_jacks', name: '점핑잭·버피 (고강도 맨몸)', met: 7.5, group: 'cardio', emoji: '🤸', code: '02020' },

    { id: 'weights', name: '웨이트 트레이닝 (보통)', met: 5.0, group: 'strength', emoji: '🏋️', code: '02052' },
    { id: 'bodyweight', name: '맨몸 근력 (스쿼트·푸시업)', met: 3.0, group: 'strength', emoji: '💪', code: '02056' },
    { id: 'yoga', name: '요가 (하타)', met: 2.3, group: 'strength', emoji: '🧘', code: '02150' },
    { id: 'pilates', name: '필라테스', met: 2.8, group: 'strength', emoji: '🤸‍♀️', code: '02105' },
    { id: 'stretch', name: '스트레칭', met: 2.3, group: 'strength', emoji: '🙆', code: '02101' },

    { id: 'clean', name: '집안일·청소 (보통)', met: 3.3, group: 'daily', emoji: '🧹', code: '05030' },
    { id: 'vacuum', name: '청소기 돌리기', met: 3.0, group: 'daily', emoji: '🧽', code: '05043' },
    { id: 'kitchen', name: '요리·설거지', met: 3.3, group: 'daily', emoji: '🍳', code: '05035' }
  ];

  /* 음식 환산 — 일반적으로 알려진 1인분 기준 칼로리 */
  var FOODS = [
    { id: 'rice', name: '밥 한 공기', unit: '공기', emoji: '🍚', kcal: 300 },
    { id: 'americano', name: '아메리카노 1잔', unit: '잔', emoji: '☕', kcal: 10 },
    { id: 'banana', name: '바나나 1개', unit: '개', emoji: '🍌', kcal: 100 },
    { id: 'apple', name: '사과 1개', unit: '개', emoji: '🍎', kcal: 95 },
    { id: 'egg', name: '삶은 계란 1개', unit: '개', emoji: '🥚', kcal: 75 }
  ];

  var LIMITS = {
    weightMin: 30, weightMax: 250,
    minMin: 1, minMax: 600,
    stepsMin: 1, stepsMax: 200000,
    kmMin: 0.1, kmMax: 140,
    goalMin: 10, goalMax: 20000
  };
  var KCAL_PER_KG_FAT = 7700;
  var STEP_METERS = 0.7;
  var WALK_KMH = 4.8;
  var WALK_MET = 3.8;
  var WALK_MET_TENTHS = 38;
  var STEPS_10K = 10000;
  var TENK_MINUTES_TENTHS = 875;   /* 10,000걸음 × 0.7 m ÷ 4.8 km/h = 87.5분 */
  var MEMO_MAX = 60;
  var MAX_RECORDS = 2000;
  var WINDOWS = [7, 30];
  var CHART_DAYS = 7;
  var CHART_GEOM = { w: 340, h: 200, padL: 38, padR: 10, padT: 18, padB: 26 };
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

  /* 정수 천 단위 콤마 */
  function fmtInt(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var neg = n < 0;
    var s = String(Math.round(Math.abs(Number(n))));
    var out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (neg ? '-' : '') + s + out;
  }

  function fmt1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return Number(v).toFixed(1);
  }

  /* 1자리 소수 half-up 뒤 정수면 정수로, 아니면 소수 1자리 */
  function fmtCount(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    var t = Math.round(Number(v) * 10);
    if (t % 10 === 0) return String(t / 10);
    return (t / 10).toFixed(1);
  }

  function fmtSigned(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    if (v > 0) return '+' + fmt1(v);
    if (v < 0) return '-' + fmt1(-v);
    return '0.0';
  }

  /* 분(숫자) → '1시간 28분' / '45분' */
  function fmtDuration(minutes) {
    if (minutes === null || minutes === undefined || !isFinite(minutes)) return '—';
    var total = Math.max(0, Math.round(Number(minutes)));
    var h = Math.floor(total / 60), m = total % 60;
    if (h <= 0) return m + '분';
    return h + '시간 ' + m + '분';
  }

  /* ── 활동 도우미 ──────────────────────────────────────────── */
  function findActivity(id) {
    for (var i = 0; i < ACTIVITIES.length; i++) if (ACTIVITIES[i].id === id) return ACTIVITIES[i];
    return null;
  }

  function activityName(id) { var a = findActivity(id); return a ? a.name : ''; }
  function activityEmoji(id) { var a = findActivity(id); return a ? a.emoji : '🏃'; }
  function activityMet(id) { var a = findActivity(id); return a ? a.met : null; }
  function groupLabel(key) {
    for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].key === key) return GROUPS[i].label;
    return '';
  }

  /* ── 칼로리 핵심 연산 (정확한 정수) ───────────────────────── */
  /* kcal = floor((m10·w10·min10·7 + 200000) / 400000) — half-up 반올림 */
  function kcalOf(m10, w10, min10) {
    return Math.floor((m10 * w10 * min10 * 7 + 200000) / 400000);
  }

  /* 소수 1자리로 half-up 한 원값 (예: 139.65 → 139.7) */
  function kcalRaw1Of(m10, w10, min10) {
    return Math.floor((m10 * w10 * min10 * 70 + 200000) / 400000) / 10;
  }

  function burnFor(activityId, weightKg, minutes) {
    var act = findActivity(activityId);
    if (!act) return null;
    var w = parseNum(weightKg), m = parseNum(minutes);
    if (isNaN(w) || isNaN(m)) return null;
    var m10 = Math.round(act.met * 10);
    var w10 = Math.round(w * 10);
    var min10 = Math.round(m * 10);
    return {
      activityId: act.id,
      name: act.name,
      met: act.met,
      code: act.code,
      emoji: act.emoji,
      group: act.group,
      weightKg: w10 / 10,
      minutes: min10 / 10,
      kcal: kcalOf(m10, w10, min10),
      raw: kcalRaw1Of(m10, w10, min10)
    };
  }

  /* ── 음식 환산 ────────────────────────────────────────────── */
  function foodsFor(kcal) {
    var k = Math.max(0, Math.round(Number(kcal) || 0));
    return FOODS.map(function (f) {
      /* round1(k / f.kcal) 를 정수로: floor((k·20 + f) / (2f)) / 10 */
      var t = Math.floor((k * 20 + f.kcal) / (2 * f.kcal));
      var count = t / 10;
      return {
        id: f.id, name: f.name, unit: f.unit, emoji: f.emoji, kcal: f.kcal,
        tenths: t, count: count, text: fmtCount(count)
      };
    });
  }

  /* ── 만보·걸음 환산 ───────────────────────────────────────── */
  function stepMinutesTenths(steps) {
    /* 걸음 × 0.0875분 = 걸음·7/80 분 → 1/10분 단위 half-up */
    return Math.floor((Number(steps) * 7 + 40) / 80);
  }

  function stepsInfo(steps, weightKg) {
    var s = Math.round(Number(steps));
    var w = parseNum(weightKg);
    if (!isFinite(s) || isNaN(w)) return null;
    var w10 = Math.round(w * 10);
    var min10 = stepMinutesTenths(s);
    var kcal = kcalOf(WALK_MET_TENTHS, w10, min10);
    var km = Math.floor((s * 70 + 5000) / 10000) / 10;
    var kcal10k = kcalOf(WALK_MET_TENTHS, w10, TENK_MINUTES_TENTHS);
    var tenkTenths = kcal10k > 0 ? Math.floor((kcal * 20 + kcal10k) / (2 * kcal10k)) : 0;
    return {
      steps: s,
      km: km,
      minutes: min10 / 10,
      minutesRounded: Math.round(min10 / 10),
      kcal: kcal,
      met: WALK_MET,
      kcal10k: kcal10k,
      tenkTenths: tenkTenths,
      tenkCount: tenkTenths / 10
    };
  }

  /* 목표 kcal → 필요 걸음 (보통 걷기 4.8 km/h, 10,000걸음 kcal 를 정확 분수로) */
  function stepsForKcal(goalKcal, weightKg) {
    var goal = Math.round(Number(goalKcal));
    var w = parseNum(weightKg);
    if (!isFinite(goal) || isNaN(w) || goal <= 0) return null;
    var w10 = Math.round(w * 10);
    /* 만보 kcal 정확값 = 38·w10·875·7 / 400000 = 232750·w10 / 400000 */
    var den = 38 * w10 * 875 * 7;
    var num = goal * 10000 * 400000;
    var steps = Math.ceil(num / den);
    var km = Math.floor((steps * 70 + 5000) / 10000) / 10;
    var min10 = stepMinutesTenths(steps);
    var kcal10k = kcalOf(WALK_MET_TENTHS, w10, TENK_MINUTES_TENTHS);
    var tenkTenths = kcal10k > 0 ? Math.floor((goal * 20 + kcal10k) / (2 * kcal10k)) : 0;
    return {
      goalKcal: goal,
      steps: steps,
      km: km,
      minutes: min10 / 10,
      minutesRounded: Math.round(min10 / 10),
      kcal10k: kcal10k,
      tenkTenths: tenkTenths,
      tenkCount: tenkTenths / 10
    };
  }

  function kmToSteps(km) {
    /* km ÷ 0.7 m = km·10000/7 걸음 → half-up 반올림 */
    var k = parseNum(km);
    if (isNaN(k)) return NaN;
    return Math.floor((k * 10000 + 3.5) / 7);
  }

  function stepsToKm(steps) {
    var s = Number(steps);
    return Math.floor((s * 70 + 5000) / 10000) / 10;
  }

  /* 목표 kcal → 종목별 필요 시간(분, 올림) 비교 — 빠른 순(같으면 MET 높은 순) */
  function reverseFor(goalKcal, weightKg) {
    var goal = Math.round(Number(goalKcal));
    var w = parseNum(weightKg);
    if (!isFinite(goal) || isNaN(w) || goal <= 0) return [];
    var w10 = Math.round(w * 10);
    var list = ACTIVITIES.map(function (a, idx) {
      var m10 = Math.round(a.met * 10);
      /* 분당 kcal 정확값 = m10·w10·7 / 40000 → 필요 분 = ceil(goal·40000 / (m10·w10·7)) */
      var minutes = Math.ceil(goal * 40000 / (m10 * w10 * 7));
      return {
        id: a.id, name: a.name, met: a.met, emoji: a.emoji, group: a.group, code: a.code,
        minutes: minutes,
        minutesText: fmtDuration(minutes),
        kcal: kcalOf(m10, w10, minutes * 10),
        idx: idx
      };
    });
    list.sort(function (x, y) {
      if (x.minutes !== y.minutes) return x.minutes - y.minutes;
      if (x.met !== y.met) return y.met - x.met;
      return x.idx - y.idx;
    });
    list.forEach(function (x) { delete x.idx; });
    return list;
  }

  /* ── 기록 검증 ────────────────────────────────────────────── */
  function validateRecord(input) {
    var s = (input && typeof input === 'object') ? input : {};
    var errs = {};

    var date = String(s.date == null ? '' : s.date).trim();
    if (!KEY_RE.test(date) || !isValidKey(date)) errs.date = '날짜를 올바르게 골라 주세요.';

    var act = findActivity(s.activityId);
    if (!act) errs.activity = '운동 종목을 골라 주세요.';

    var minutes = null;
    if (!hasVal(s.minutes)) {
      errs.minutes = '운동 시간을 적어 주세요.';
    } else {
      var mn = parseNum(s.minutes);
      if (isNaN(mn)) errs.minutes = '운동 시간은 숫자로 적어 주세요.';
      else if (Math.floor(mn) !== mn) errs.minutes = '운동 시간은 정수로 적어 주세요.';
      else if (mn < LIMITS.minMin || mn > LIMITS.minMax) {
        errs.minutes = '운동 시간은 ' + LIMITS.minMin + '~' + LIMITS.minMax + '분 사이로 적어 주세요.';
      } else minutes = mn;
    }

    var weightKg = null;
    if (!hasVal(s.weightKg)) {
      errs.weight = '체중을 적어 주세요.';
    } else {
      var wn = parseNum(s.weightKg);
      if (isNaN(wn)) errs.weight = '체중은 숫자로 적어 주세요.';
      else if (wn < LIMITS.weightMin || wn > LIMITS.weightMax) {
        errs.weight = '체중은 ' + LIMITS.weightMin + '~' + LIMITS.weightMax + 'kg 사이로 적어 주세요.';
      } else if (Math.abs(wn * 10 - Math.round(wn * 10)) > 1e-9) {
        errs.weight = '체중은 소수 첫째 자리까지 적어 주세요.';
      } else weightKg = Math.round(wn * 10) / 10;
    }

    var memo = String(s.memo == null ? '' : s.memo).replace(/\s+/g, ' ').trim();
    if (memo.length > MEMO_MAX) errs.memo = '메모는 ' + MEMO_MAX + '자 이하로 적어 주세요.';

    var ok = true;
    for (var k in errs) { if (Object.prototype.hasOwnProperty.call(errs, k)) { ok = false; break; } }

    var kcal = null;
    if (act && minutes !== null && weightKg !== null) {
      kcal = kcalOf(Math.round(act.met * 10), Math.round(weightKg * 10), minutes * 10);
    }

    return {
      ok: ok,
      errors: errs,
      value: {
        date: date,
        activityId: act ? act.id : null,
        minutes: minutes,
        weightKg: weightKg,
        kcal: kcal,
        memo: memo
      }
    };
  }

  /* ── 저장 상태 정리 ───────────────────────────────────────── */
  function defaultState() { return { v: 1, records: [] }; }

  /* 날짜 내림차순 → createdAt 내림차순 → id 내림차순 */
  function sortRecords(records) {
    var list = (records || []).slice();
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      var ca = Number(a.createdAt) || 0, cb = Number(b.createdAt) || 0;
      if (ca !== cb) return cb - ca;
      if (a.id !== b.id) return a.id < b.id ? 1 : -1;
      return 0;
    });
    return list;
  }

  /* 날짜 오름차순 (CSV·그래프용) → createdAt 오름차순 → id 오름차순 */
  function sortRecordsAsc(records) {
    var list = (records || []).slice();
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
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
      activityId: v.value.activityId,
      minutes: v.value.minutes,
      weightKg: v.value.weightKg,
      kcal: v.value.kcal,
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
        id: old.id, date: v.value.date, activityId: v.value.activityId, minutes: v.value.minutes,
        weightKg: v.value.weightKg, kcal: v.value.kcal, memo: v.value.memo,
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
      id: id, date: v.value.date, activityId: v.value.activityId, minutes: v.value.minutes,
      weightKg: v.value.weightKg, kcal: v.value.kcal, memo: v.value.memo,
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

  /* ── 기간 통계 ────────────────────────────────────────────── */
  function windowRecords(records, endKey, days) {
    var fromKey = addDays(endKey, -(days - 1));
    return (records || []).filter(function (r) {
      return r && typeof r.date === 'string' && r.date >= fromKey && r.date <= endKey;
    });
  }

  /* 하루 평균 = round(sum ÷ days) 정수 half-up: floor((sum·2 + days) / (2·days)) */
  function avgPerDay(sum, days) {
    if (!days) return 0;
    return Math.floor((sum * 2 + days) / (2 * days));
  }

  function statsFor(records, endKey, days) {
    var list = windowRecords(records, endKey, days);
    var sum = 0, minutes = 0, map = {}, order = [], daySeen = {};
    list.forEach(function (r) {
      var k = Number(r.kcal) || 0;
      sum += k;
      minutes += Number(r.minutes) || 0;
      daySeen[r.date] = true;
      var id = r.activityId;
      if (!map[id]) { map[id] = { activityId: id, name: activityName(id), emoji: activityEmoji(id), kcal: 0, minutes: 0, count: 0 }; order.push(id); }
      map[id].kcal += k;
      map[id].minutes += Number(r.minutes) || 0;
      map[id].count += 1;
    });
    var byActivity = order.map(function (id) { return map[id]; });
    byActivity.sort(function (a, b) {
      if (a.kcal !== b.kcal) return b.kcal - a.kcal;
      if (a.minutes !== b.minutes) return b.minutes - a.minutes;
      if (a.activityId !== b.activityId) return a.activityId < b.activityId ? -1 : 1;
      return 0;
    });
    return {
      days: days,
      fromKey: addDays(endKey, -(days - 1)),
      toKey: endKey,
      count: list.length,
      activeDays: Object.keys(daySeen).length,
      sumKcal: sum,
      totalMinutes: minutes,
      avgPerDay: avgPerDay(sum, days),
      avgMinutes: list.length ? Math.floor((minutes * 2 + list.length) / (2 * list.length)) : 0,
      byActivity: byActivity,
      top: byActivity.length ? byActivity[0] : null
    };
  }

  /* 직전 같은 길이 기간 대비 변화 — 기본 7일씩 비교 */
  function deltaFor(records, endKey, days) {
    var span = days || 7;
    var cur = statsFor(records, endKey, span);
    var prevEnd = addDays(endKey, -span);
    var prev = statsFor(records, prevEnd, span);
    var delta = cur.sumKcal - prev.sumKcal;
    var pct = prev.sumKcal > 0 ? Math.round(delta * 1000 / prev.sumKcal) / 10 : null;
    return {
      span: span,
      curSum: cur.sumKcal,
      prevSum: prev.sumKcal,
      delta: delta,
      pct: pct,
      hasCur: cur.count > 0,
      hasPrev: prev.count > 0
    };
  }

  /* ── 최근 7일 칼로리 바 차트 모델 ─────────────────────────── */
  function tickStepFor(max) {
    if (max <= 50) return 10;
    if (max <= 100) return 20;
    if (max <= 250) return 50;
    if (max <= 500) return 100;
    if (max <= 1000) return 200;
    if (max <= 2500) return 500;
    if (max <= 5000) return 1000;
    if (max <= 10000) return 2000;
    return 5000;
  }

  function chartModel(records, endKey, opts) {
    var o = opts || {};
    var n = o.days || CHART_DAYS;
    var w = o.w || CHART_GEOM.w, h = o.h || CHART_GEOM.h;
    var padL = o.padL == null ? CHART_GEOM.padL : o.padL;
    var padR = o.padR == null ? CHART_GEOM.padR : o.padR;
    var padT = o.padT == null ? CHART_GEOM.padT : o.padT;
    var padB = o.padB == null ? CHART_GEOM.padB : o.padB;
    var fromKey = addDays(endKey, -(n - 1));
    var list = windowRecords(records, endKey, n);
    var totalKcal = 0;
    list.forEach(function (r) { totalKcal += Number(r.kcal) || 0; });

    var daily = [];
    for (var i = 0; i < n; i++) {
      var dk = addDays(fromKey, i);
      daily.push({ date: dk, kcal: 0, count: 0, minutes: 0 });
    }
    list.forEach(function (r) {
      var off = diffDays(fromKey, r.date);
      if (off >= 0 && off < n) {
        daily[off].kcal += Number(r.kcal) || 0;
        daily[off].count += 1;
        daily[off].minutes += Number(r.minutes) || 0;
      }
    });

    var maxKcal = 0, maxDate = null;
    daily.forEach(function (d) { if (d.kcal > maxKcal) { maxKcal = d.kcal; maxDate = d.date; } });

    var stepY = tickStepFor(maxKcal);
    var yMax = maxKcal > 0 ? Math.ceil(maxKcal / stepY) * stepY : stepY;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var slot = plotW / n;
    var barW = round2(slot * 0.56);
    function yOf(v) { return round2(padT + (yMax - v) / yMax * plotH); }

    var ticks = [];
    for (var v = 0; v <= yMax; v += stepY) ticks.push({ v: v, y: yOf(v) });

    var bars = daily.map(function (d, idx) {
      var px = parseKey(d.date);
      var y = yOf(d.kcal);
      var top = round2(padT + plotH - (d.kcal / yMax) * plotH);
      return {
        date: d.date,
        label: px ? ((px.getMonth() + 1) + '/' + px.getDate()) : d.date,
        weekday: WEEKDAYS[weekdayOf(d.date)],
        kcal: d.kcal,
        count: d.count,
        minutes: d.minutes,
        x: round2(padL + idx * slot + (slot - barW) / 2),
        y: top,
        w: barW,
        h: round2(padT + plotH - top),
        axisY: y,
        isToday: d.date === endKey,
        showValue: d.kcal > 0
      };
    });

    return {
      days: n,
      fromKey: fromKey,
      toKey: endKey,
      empty: list.length === 0,
      bars: bars,
      ticks: ticks,
      yMin: 0,
      yMax: yMax,
      step: stepY,
      maxKcal: maxKcal,
      maxDate: maxDate,
      totalKcal: totalKcal,
      count: list.length,
      geom: { w: w, h: h, padL: padL, padR: padR, padT: padT, padB: padB, plotW: plotW, plotH: plotH, slot: slot, barW: barW }
    };
  }

  /* ── 요약 텍스트 · CSV · 백업 ─────────────────────────────── */
  function recordLine(r) {
    var act = findActivity(r.activityId);
    var name = act ? act.name : r.activityId;
    return name + ' ' + r.minutes + '분 · ' + fmtInt(r.kcal) + ' kcal';
  }

  function summaryText(records, endKey, siteUrl) {
    var today = statsFor(records, endKey, 1);
    var s7 = statsFor(records, endKey, 7);
    var s30 = statsFor(records, endKey, 30);
    var d = deltaFor(records, endKey, 7);
    var lines = [];
    lines.push('🏃 운동 칼로리 기록 · ' + fmtDateLong(endKey));
    if (today.count) lines.push('오늘 ' + fmtInt(today.sumKcal) + ' kcal (' + today.count + '회 · ' + today.totalMinutes + '분)');
    else lines.push('오늘 기록 없음');
    if (s7.count) {
      lines.push('최근 7일 ' + fmtInt(s7.sumKcal) + ' kcal · 하루 평균 ' + fmtInt(s7.avgPerDay) + ' kcal · '
        + s7.count + '회 · ' + s7.totalMinutes + '분');
    } else {
      lines.push('최근 7일 기록 없음');
    }
    if (s30.count) {
      lines.push('최근 30일 ' + fmtInt(s30.sumKcal) + ' kcal · ' + s30.count + '회 · ' + s30.totalMinutes + '분');
    } else {
      lines.push('최근 30일 기록 없음');
    }
    if (s7.top) lines.push('가장 많이 한 운동: ' + s7.top.name + ' (' + fmtInt(s7.top.kcal) + ' kcal)');
    if (d.hasCur && d.hasPrev) {
      lines.push('직전 7일 대비 ' + (d.delta >= 0 ? '+' : '-') + fmtInt(Math.abs(d.delta)) + ' kcal'
        + (d.pct !== null ? ' (' + fmtSigned(d.pct) + '%)' : ''));
    }
    lines.push('');
    var recent = sortRecords(records).slice(0, 5);
    if (!recent.length) {
      lines.push('아직 기록이 없어요.');
    } else {
      lines.push('최근 기록');
      recent.forEach(function (r) {
        lines.push('· ' + r.date.slice(5).replace('-', '/') + ' ' + recordLine(r) + (r.memo ? ' · ' + r.memo : ''));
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

  function fmtWeight(w) {
    var t = Math.round(Number(w) * 10);
    if (t % 10 === 0) return String(t / 10);
    return (t / 10).toFixed(1);
  }

  function toCsv(records) {
    var rows = sortRecordsAsc(records || []);
    var out = ['날짜,운동 종목,MET,시간(분),체중(kg),소모 칼로리(kcal),메모'];
    rows.forEach(function (r) {
      var act = findActivity(r.activityId);
      out.push([
        r.date, csvCell(act ? act.name : r.activityId), act ? fmt1(act.met) : '',
        r.minutes, fmtWeight(r.weightKg), r.kcal, csvCell(r.memo)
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
    GROUPS: GROUPS,
    ACTIVITIES: ACTIVITIES,
    FOODS: FOODS,
    LIMITS: LIMITS,
    KCAL_PER_KG_FAT: KCAL_PER_KG_FAT,
    STEP_METERS: STEP_METERS,
    WALK_KMH: WALK_KMH,
    WALK_MET: WALK_MET,
    WALK_MET_TENTHS: WALK_MET_TENTHS,
    STEPS_10K: STEPS_10K,
    TENK_MINUTES_TENTHS: TENK_MINUTES_TENTHS,
    MEMO_MAX: MEMO_MAX,
    MAX_RECORDS: MAX_RECORDS,
    WINDOWS: WINDOWS,
    CHART_DAYS: CHART_DAYS,
    CHART_GEOM: CHART_GEOM,

    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    fmtDateLong: fmtDateLong, fmtDateShort: fmtDateShort,
    hasVal: hasVal, parseNum: parseNum, round1: round1, round2: round2,
    fmtInt: fmtInt, fmt1: fmt1, fmtCount: fmtCount, fmtSigned: fmtSigned, fmtDuration: fmtDuration,
    findActivity: findActivity, activityName: activityName, activityEmoji: activityEmoji,
    activityMet: activityMet, groupLabel: groupLabel,

    kcalOf: kcalOf, kcalRaw1Of: kcalRaw1Of, burnFor: burnFor,
    foodsFor: foodsFor,
    stepMinutesTenths: stepMinutesTenths, stepsInfo: stepsInfo,
    stepsForKcal: stepsForKcal, kmToSteps: kmToSteps, stepsToKm: stepsToKm, reverseFor: reverseFor,

    validateRecord: validateRecord, defaultState: defaultState,
    sortRecords: sortRecords, sortRecordsAsc: sortRecordsAsc,
    sanitizeRecord: sanitizeRecord, sanitizeState: sanitizeState,
    findRecord: findRecord, saveRecord: saveRecord, deleteRecord: deleteRecord,
    windowRecords: windowRecords, avgPerDay: avgPerDay, statsFor: statsFor, deltaFor: deltaFor,
    tickStepFor: tickStepFor, chartModel: chartModel,
    recordLine: recordLine, summaryText: summaryText,
    csvCell: csvCell, fmtWeight: fmtWeight, toCsv: toCsv, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ExerciseBurn = api;
})(typeof window !== 'undefined' ? window : globalThis);
