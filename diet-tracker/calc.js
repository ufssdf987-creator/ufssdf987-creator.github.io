/*!
 * calc.js — 다이어트 캘린더·목표일 계산기 (87호 /diet-tracker/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.DietCalc 로 노출합니다.
 *
 * 근거 (널리 쓰이는 공식·권장 기준)
 *  · 기초대사량(BMR) — 미플린-세인트 지어(Mifflin-St Jeor, 1990)
 *      남: 10×체중kg + 6.25×키cm − 5×나이 + 5
 *      여: 10×체중kg + 6.25×키cm − 5×나이 − 161   → 반올림(정수 kcal)
 *  · 활동대사량(TDEE) = BMR × 활동계수  → 반올림(정수 kcal)
 *      거의 안 함 1.2 / 가볍게 1.375 / 보통 1.55 / 활발 1.725 / 매우 활동적 1.9
 *  · 권장 목표 칼로리(자동)
 *      감량: TDEE − 500 kcal (지방 1kg ≈ 7,700kcal → 주 약 0.45kg 감량)
 *            단, 남 1,500 / 여 1,200 kcal 아래로는 내리지 않음(권장 최소 섭취량)
 *      유지: TDEE
 *      증량: TDEE + 300 kcal
 *  · 주간 변화량(kg/주, +는 감량) = (TDEE − 목표 칼로리) × 7 ÷ 7,700  (소수 2자리 반올림)
 *  · 예상 목표일: 남은 체중(0.1kg 단위 정수) × 770 kcal ÷ 하루 적자(양수) → 올림 일수
 *      goalDate = 오늘 + 일수. 적자가 0 이하이면 도달 불가(달성일 없음).
 *      증량 목표면 하루 잉여(목표 − TDEE)로 같은 식을 씁니다.
 *  · 과도한 저칼로리 경고
 *      – 목표 칼로리 < 권장 최소(남 1,500 / 여 1,200)
 *      – 목표 칼로리 < BMR
 *      – 주간 감량 속도 > 1.0kg/주
 *      – 감량 목표인데 TDEE − 목표 칼로리 ≤ 0 (적자 없음)
 *  · 물 마시기 목표: 체중 1kg × 33ml → 200ml 한 컵 기준 올림(최소 1컵)
 *  · 운동 소모 칼로리 추정: MET × 체중kg × (분 ÷ 60) → 반올림
 *      걷기 3.5 / 달리기 8.0 / 근력 5.0 / 기타 4.0 (참고용 추정치, 직접 수정 가능)
 *  · 지방 1kg ≈ 7,700 kcal, 물 한 컵 = 200ml
 *
 * 주의: 계산 결과는 추정치이며 의학적 진단이 아닙니다. 실제 대사량은 개인차
 * (체지방률·근육량·질환·약물)가 크고, 식단·운동·감량 계획은 의료인·영양사와
 * 상의해 정하는 것이 안전합니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-30';

  /* ── 상수 ─────────────────────────────────────────────────── */
  var KCAL_PER_KG = 7700;        // 지방 1kg의 열량
  var CUP_ML = 200;              // 물 한 컵
  var WATER_ML_PER_KG = 33;      // 체중 1kg당 물 권장량(ml)
  var LOSE_DEFICIT = 500;        // 감량 자동 추천 하루 적자
  var GAIN_SURPLUS = 300;        // 증량 자동 추천 하루 잉여
  var MIN_KCAL = { male: 1500, female: 1200 };  // 권장 최소 섭취량
  var MAX_WEEKLY_LOSS = 1.0;     // 주간 감량 상한(경고 기준)

  /* ── 활동량 5단계 ─────────────────────────────────────────── */
  var ACTIVITY = {
    sedentary: { id: 'sedentary', label: '거의 안 함', short: '안 함', factor: 1.2, note: '대부분 앉아서 지내고 운동은 거의 없음' },
    light: { id: 'light', label: '가볍게', short: '가볍게', factor: 1.375, note: '주 1~3회 걷기·가벼운 운동, 집안일 정도' },
    moderate: { id: 'moderate', label: '보통', short: '보통', factor: 1.55, note: '주 3~5회 운동, 서서 일하는 시간 있음' },
    active: { id: 'active', label: '활발', short: '활발', factor: 1.725, note: '주 6~7회 운동, 몸을 많이 쓰는 일' },
    very: { id: 'very', label: '매우 활동적', short: '매우 활동', factor: 1.9, note: '하루 2회 운동, 육체노동·운동선수 수준' }
  };
  var ACTIVITY_ORDER = ['sedentary', 'light', 'moderate', 'active', 'very'];

  /* ── 운동 종류 (MET) ──────────────────────────────────────── */
  var EXERCISE = {
    walk: { id: 'walk', label: '걷기', met: 3.5 },
    run: { id: 'run', label: '달리기', met: 8.0 },
    strength: { id: 'strength', label: '근력', met: 5.0 },
    other: { id: 'other', label: '기타', met: 4.0 }
  };
  var EXERCISE_ORDER = ['walk', 'run', 'strength', 'other'];

  var MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
  var MEAL_LABEL = { breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식' };

  /* ── 숫자 도우미 ──────────────────────────────────────────── */
  function toNum(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback === undefined ? 0 : fallback;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  function round1(x) { return Math.round(x * 10) / 10; }
  function round2(x) { return Math.round(x * 100) / 100; }
  function rInt(x) { return Math.round(x); }

  function activityFactor(key) {
    return (ACTIVITY[key] || ACTIVITY.light).factor;
  }
  function minKcalOf(sex) {
    return sex === 'male' ? MIN_KCAL.male : MIN_KCAL.female;
  }
  function normSex(v) { return v === 'male' ? 'male' : 'female'; }

  /* ── 1. BMR / TDEE ────────────────────────────────────────── */
  function bmrOf(profile) {
    var w = toNum(profile && profile.weightKg, 0);
    var h = toNum(profile && profile.heightCm, 0);
    var a = toNum(profile && profile.age, 0);
    if (!(w > 0) || !(h > 0) || !(a > 0)) return 0;
    var sex = normSex(profile && profile.sex);
    var raw = 10 * w + 6.25 * h - 5 * a + (sex === 'male' ? 5 : -161);
    return rInt(raw);
  }

  function tdeeOf(profile, bmrValue) {
    var b = (bmrValue === undefined || bmrValue === null) ? bmrOf(profile) : bmrValue;
    if (!(b > 0)) return 0;
    return rInt(b * activityFactor(profile && profile.activity));
  }

  /* ── 2. 자동 목표 칼로리 추천 ─────────────────────────────── */
  function modeOf(profile) {
    var cur = toNum(profile && profile.weightKg, 0);
    var goal = toNum(profile && profile.goalWeightKg, 0);
    if (!(cur > 0) || !(goal > 0)) return 'keep';
    if (goal < cur - 0.05) return 'lose';
    if (goal > cur + 0.05) return 'gain';
    return 'keep';
  }

  function recommendTarget(profile) {
    var b = bmrOf(profile);
    var t = tdeeOf(profile, b);
    var mode = modeOf(profile);
    var minK = minKcalOf(normSex(profile && profile.sex));
    var target;
    if (mode === 'lose') target = Math.max(minK, t - LOSE_DEFICIT);
    else if (mode === 'gain') target = t + GAIN_SURPLUS;
    else target = t;
    return { bmr: b, tdee: t, targetKcal: target, mode: mode, minKcal: minK };
  }

  /* 목표 칼로리(자동/직접) 적용값 */
  function effectiveTarget(profile) {
    var rec = recommendTarget(profile);
    var p = profile || {};
    if (p.targetMode === 'manual' && toNum(p.targetKcal, 0) > 0) {
      return { bmr: rec.bmr, tdee: rec.tdee, targetKcal: rInt(toNum(p.targetKcal, 0)), mode: rec.mode, minKcal: rec.minKcal, source: 'manual' };
    }
    rec.source = 'auto';
    return rec;
  }

  /* ── 3. 주간 변화량 · 목표일 ──────────────────────────────── */
  function weeklyKgOf(tdeeV, targetKcal) {
    if (!(tdeeV > 0)) return 0;
    return round2((tdeeV - targetKcal) * 7 / KCAL_PER_KG);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toIso(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }
  function parseIso(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  function addDays(iso, n) {
    var d = parseIso(iso);
    if (!d) return iso;
    d.setDate(d.getDate() + Number(n || 0));
    return toIso(d);
  }

  /* 예상 목표일
     remainingKg = 현재 − 목표 (0.1kg 정수 단위로 계산)
     감량: 적자 = TDEE − 목표칼로리 > 0 이어야 도달 가능 → days = ceil(남은 0.1kg × 770 ÷ 적자)
     증량: 잉여 = 목표칼로리 − TDEE > 0 이어야 도달 가능 → days = ceil(남은 0.1kg × 770 ÷ 잉여) */
  function projectGoal(input) {
    var cur = toNum(input && input.currentKg, 0);
    var goal = toNum(input && input.goalKg, 0);
    var tdeeV = toNum(input && input.tdee, 0);
    var target = toNum(input && input.targetKcal, 0);
    var today = (input && input.todayIso) || toIso(new Date());
    var remTenths = Math.round(cur * 10) - Math.round(goal * 10);   // +면 감량 필요
    var remainingKg = remTenths / 10;
    var dailyDelta = tdeeV - target;     // +면 적자(감량), −면 잉여(증량)
    var weeklyKg = weeklyKgOf(tdeeV, target);

    if (Math.abs(remTenths) <= 0) {
      return { remainingKg: 0, dailyDelta: dailyDelta, weeklyKg: weeklyKg, days: 0, goalDate: today, reachable: true, reached: true, direction: 'keep' };
    }
    if (remTenths > 0) {
      if (!(dailyDelta > 0)) {
        return { remainingKg: remainingKg, dailyDelta: dailyDelta, weeklyKg: weeklyKg, days: null, goalDate: null, reachable: false, reached: false, direction: 'lose' };
      }
      var d1 = Math.ceil(remTenths * (KCAL_PER_KG / 10) / dailyDelta);
      return { remainingKg: remainingKg, dailyDelta: dailyDelta, weeklyKg: weeklyKg, days: d1, goalDate: addDays(today, d1), reachable: true, reached: false, direction: 'lose' };
    }
    var surplus = -dailyDelta;           // 목표 − TDEE
    if (!(surplus > 0)) {
      return { remainingKg: remainingKg, dailyDelta: dailyDelta, weeklyKg: weeklyKg, days: null, goalDate: null, reachable: false, reached: false, direction: 'gain' };
    }
    var d2 = Math.ceil((-remTenths) * (KCAL_PER_KG / 10) / surplus);
    return { remainingKg: remainingKg, dailyDelta: dailyDelta, weeklyKg: weeklyKg, days: d2, goalDate: addDays(today, d2), reachable: true, reached: false, direction: 'gain' };
  }

  /* ── 4. 경고 ──────────────────────────────────────────────── */
  function warningsOf(profile, calc) {
    var out = [];
    var p = profile || {};
    var c = calc || {};
    var sex = normSex(p.sex);
    var minK = minKcalOf(sex);
    var target = toNum(c.targetKcal, 0);
    var b = toNum(c.bmr, 0);
    var t = toNum(c.tdee, 0);
    var mode = c.mode || modeOf(p);
    if (target > 0 && target < minK) out.push('lowCalorie');
    if (target > 0 && b > 0 && target < b) out.push('belowBmr');
    var wk = weeklyKgOf(t, target);
    if (wk > MAX_WEEKLY_LOSS) out.push('tooFast');
    if (mode === 'lose' && t > 0 && target > 0 && (t - target) <= 0) out.push('noDeficit');
    if (mode === 'gain' && t > 0 && target > 0 && (target - t) <= 0) out.push('noSurplus');
    return out;
  }

  /* ── 5. 물 · 운동 ─────────────────────────────────────────── */
  function waterGoal(weightKg) {
    var w = toNum(weightKg, 0);
    if (!(w > 0)) return { ml: 0, cups: 0 };
    var ml = rInt(w * WATER_ML_PER_KG);
    var cups = Math.max(1, Math.ceil(ml / CUP_ML));
    return { ml: ml, cups: cups };
  }

  function exerciseKcal(type, minutes, weightKg) {
    var ex = EXERCISE[type] || EXERCISE.other;
    var m = toNum(minutes, 0);
    var w = toNum(weightKg, 0);
    if (!(m > 0) || !(w > 0)) return 0;
    return rInt(ex.met * w * (m / 60));
  }

  /* ── 6. 하루 합계 ─────────────────────────────────────────── */
  function normalizeDay(day) {
    var d = (day && typeof day === 'object') ? day : {};
    var meals = d.meals && typeof d.meals === 'object' ? d.meals : {};
    var out = {
      weightKg: toNum(d.weightKg, 0) > 0 ? round1(toNum(d.weightKg, 0)) : null,
      meals: {},
      waterCups: Math.max(0, Math.round(toNum(d.waterCups, 0))),
      exercises: [],
      memo: typeof d.memo === 'string' ? d.memo : ''
    };
    for (var i = 0; i < MEALS.length; i++) {
      var k = MEALS[i];
      var arr = Array.isArray(meals[k]) ? meals[k] : [];
      out.meals[k] = arr.map(function (it) {
        return { name: String((it && it.name) || '').slice(0, 40), kcal: Math.max(0, Math.round(toNum(it && it.kcal, 0))) };
      });
    }
    var exs = Array.isArray(d.exercises) ? d.exercises : [];
    out.exercises = exs.map(function (e) {
      var type = EXERCISE[e && e.type] ? e.type : 'other';
      return {
        type: type,
        minutes: Math.max(0, Math.round(toNum(e && e.minutes, 0))),
        kcal: Math.max(0, Math.round(toNum(e && e.kcal, 0)))
      };
    });
    return out;
  }

  function dayTotals(day) {
    var d = normalizeDay(day);
    var intake = 0, mealCount = 0;
    for (var i = 0; i < MEALS.length; i++) {
      var arr = d.meals[MEALS[i]];
      for (var j = 0; j < arr.length; j++) { intake += arr[j].kcal; mealCount++; }
    }
    var exMin = 0, exKcal = 0;
    for (var k = 0; k < d.exercises.length; k++) { exMin += d.exercises[k].minutes; exKcal += d.exercises[k].kcal; }
    var waterCups = d.waterCups;
    return {
      intakeKcal: rInt(intake),
      mealCount: mealCount,
      exerciseMin: rInt(exMin),
      exerciseKcal: rInt(exKcal),
      waterCups: waterCups,
      waterMl: waterCups * CUP_ML,
      netKcal: rInt(intake) - rInt(exKcal),
      hasWeight: !!d.weightKg,
      hasMeal: mealCount > 0,
      hasExercise: d.exercises.length > 0,
      hasWater: waterCups > 0,
      hasMemo: !!(d.memo && d.memo.trim()),
      isEmpty: !d.weightKg && mealCount === 0 && d.exercises.length === 0 && waterCups === 0 && !(d.memo && d.memo.trim())
    };
  }

  /* ── 7. 날짜 · 달력 ───────────────────────────────────────── */
  function daysInMonth(year, month0) {
    return new Date(year, month0 + 1, 0).getDate();
  }
  /* month0: 0(1월)~11(12월). 일요일 시작 42칸(6주). 셀: {iso, day, inMonth} 또는 null */
  function monthMatrix(year, month0) {
    var cells = [];
    var first = new Date(year, month0, 1, 12, 0, 0);
    var startDow = first.getDay();           // 0=일
    var dim = daysInMonth(year, month0);
    var total = Math.ceil((startDow + dim) / 7) * 7;
    for (var i = 0; i < total; i++) {
      var dnum = i - startDow + 1;
      if (dnum < 1 || dnum > dim) { cells.push(null); continue; }
      cells.push({ iso: year + '-' + pad2(month0 + 1) + '-' + pad2(dnum), day: dnum, inMonth: true });
    }
    return { year: year, month0: month0, startDow: startDow, days: dim, cells: cells };
  }

  /* endIso 포함 최근 n일 [{iso, kg|null}] (오래된 날 → endIso 순) */
  function weightSeries(days, endIso, n) {
    var out = [];
    var count = Math.max(1, Math.round(toNum(n, 14)));
    for (var i = count - 1; i >= 0; i--) {
      var iso = addDays(endIso, -i);
      var d = days && days[iso];
      var kg = d && toNum(d.weightKg, 0) > 0 ? round1(toNum(d.weightKg, 0)) : null;
      out.push({ iso: iso, kg: kg });
    }
    return out;
  }

  function avgOf(arr) {
    if (!arr.length) return null;
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  /* 최근 7일 평균 · 그 이전 7일 평균 (kg, 소수 1자리) */
  function weekAverages(days, endIso) {
    var last7 = [], prev7 = [];
    for (var i = 0; i < 7; i++) {
      var a = days && days[addDays(endIso, -i)];
      if (a && toNum(a.weightKg, 0) > 0) last7.push(toNum(a.weightKg, 0));
      var b = days && days[addDays(endIso, -7 - i)];
      if (b && toNum(b.weightKg, 0) > 0) prev7.push(toNum(b.weightKg, 0));
    }
    var a1 = avgOf(last7), a2 = avgOf(prev7);
    return {
      last7Kg: a1 === null ? null : round1(a1),
      last7Count: last7.length,
      prev7Kg: a2 === null ? null : round1(a2),
      prev7Count: prev7.length,
      diffKg: (a1 !== null && a2 !== null) ? round1(a1 - a2) : null
    };
  }

  /* 최근 기록된 체중: endIso까지(포함) 가장 최근 기록 */
  function latestWeight(days, endIso) {
    if (!days || typeof days !== 'object') return null;
    var iso = endIso;
    for (var i = 0; i < 3660; i++) {
      var d = days[iso];
      if (d && toNum(d.weightKg, 0) > 0) return { iso: iso, kg: round1(toNum(d.weightKg, 0)) };
      iso = addDays(iso, -1);
    }
    return null;
  }

  /* ── 8. 상태 정리 · 백업 ──────────────────────────────────── */
  function defaultProfile() {
    return { sex: 'female', age: 35, heightCm: 165, weightKg: 65, goalWeightKg: 58, activity: 'light', targetMode: 'auto', targetKcal: null };
  }
  function defaultState() {
    return { v: 1, profile: defaultProfile(), days: {} };
  }

  function sanitizeProfile(p) {
    var src = (p && typeof p === 'object') ? p : {};
    var activity = ACTIVITY[src.activity] ? src.activity : 'light';
    var targetMode = src.targetMode === 'manual' ? 'manual' : 'auto';
    var tk = toNum(src.targetKcal, 0);
    return {
      sex: normSex(src.sex),
      age: clamp(rInt(toNum(src.age, 35)), 10, 100),
      heightCm: clamp(rInt(toNum(src.heightCm, 165)), 100, 230),
      weightKg: clamp(round1(toNum(src.weightKg, 65)), 20, 300),
      goalWeightKg: clamp(round1(toNum(src.goalWeightKg, 58)), 20, 300),
      activity: activity,
      targetMode: targetMode,
      targetKcal: targetMode === 'manual' && tk > 0 ? clamp(rInt(tk), 800, 6000) : null
    };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var out = defaultState();
    out.profile = sanitizeProfile(src.profile);
    var days = (src.days && typeof src.days === 'object') ? src.days : {};
    Object.keys(days).forEach(function (iso) {
      if (!parseIso(iso)) return;
      var nd = normalizeDay(days[iso]);
      if (nd.weightKg || nd.waterCups > 0 || nd.exercises.length || nd.memo.trim() ||
          MEALS.some(function (k) { return nd.meals[k].length > 0; })) {
        out.days[iso] = nd;
      }
    });
    return out;
  }

  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: 'diet-tracker', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = obj.app === 'diet-tracker' ? obj.data : (obj.profile || obj.days ? obj : null);
    if (!payload || typeof payload !== 'object') return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  /* ── 표시 도우미 ──────────────────────────────────────────── */
  function fmt1(n) {
    var v = Number(n);
    if (!isFinite(v)) return '—';
    return (Math.round(v * 10) / 10).toFixed(1);
  }
  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtSigned1(n) {
    var v = Number(n);
    if (!isFinite(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (r > 0 ? '+' : '') + r.toFixed(1);
  }

  var api = {
    DATA_DATE: DATA_DATE,
    KCAL_PER_KG: KCAL_PER_KG,
    CUP_ML: CUP_ML,
    WATER_ML_PER_KG: WATER_ML_PER_KG,
    LOSE_DEFICIT: LOSE_DEFICIT,
    GAIN_SURPLUS: GAIN_SURPLUS,
    MIN_KCAL: MIN_KCAL,
    MAX_WEEKLY_LOSS: MAX_WEEKLY_LOSS,
    ACTIVITY: ACTIVITY,
    ACTIVITY_ORDER: ACTIVITY_ORDER,
    EXERCISE: EXERCISE,
    EXERCISE_ORDER: EXERCISE_ORDER,
    MEALS: MEALS,
    MEAL_LABEL: MEAL_LABEL,
    toNum: toNum, clamp: clamp, round1: round1, round2: round2,
    activityFactor: activityFactor, minKcalOf: minKcalOf, normSex: normSex,
    bmrOf: bmrOf, tdeeOf: tdeeOf, modeOf: modeOf,
    recommendTarget: recommendTarget, effectiveTarget: effectiveTarget,
    weeklyKgOf: weeklyKgOf, projectGoal: projectGoal, warningsOf: warningsOf,
    waterGoal: waterGoal, exerciseKcal: exerciseKcal,
    normalizeDay: normalizeDay, dayTotals: dayTotals,
    toIso: toIso, parseIso: parseIso, addDays: addDays,
    daysInMonth: daysInMonth, monthMatrix: monthMatrix,
    weightSeries: weightSeries, weekAverages: weekAverages, latestWeight: latestWeight,
    defaultProfile: defaultProfile, defaultState: defaultState,
    sanitizeProfile: sanitizeProfile, sanitizeState: sanitizeState,
    toBackup: toBackup, parseBackup: parseBackup,
    fmt1: fmt1, fmtNum: fmtNum, fmtSigned1: fmtSigned1
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DietCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
