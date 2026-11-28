/*!
 * calc.js — 2026 기초대사량(BMR)·활동대사량(TDEE)·다이어트 탄단지 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.CalorieCalc 로 노출합니다.
 *
 * 근거 (널리 쓰이는 공식·권장 기준)
 *  - 기초대사량(BMR) 미플린-세인트 지어(Mifflin-St Jeor, 1990)
 *      남: 10×체중kg + 6.25×키cm − 5×나이 + 5
 *      여: 10×체중kg + 6.25×키cm − 5×나이 − 161
 *      현재 가장 정확도가 높다고 평가되어 임상·앱에서 기본으로 쓰입니다.
 *  - 기초대사량 비교용 해리스-베네딕트 개정식(Roza & Shizgal, 1984)
 *      남: 88.362 + 13.397×체중 + 4.799×키 − 5.677×나이
 *      여: 447.593 + 9.247×체중 + 3.098×키 − 4.330×나이
 *      1919년 원식보다 과대평가가 줄어든 개정식이며, 미플린식과 100~200kcal 차이가 납니다.
 *  - 활동대사량(TDEE) = BMR × 활동계수
 *      거의 안 함 1.2 / 가볍게 1.375 / 보통 1.55 / 활발 1.725 / 매우 활동적 1.9
 *  - 목표 칼로리: 감량 −20%, 유지 0%, 근비대 증량 +10% (TDEE 기준)
 *      감량은 주 0.4~0.5kg 속도(하루 400~500kcal 적자)에 해당합니다.
 *  - 탄단지: 탄수화물·단백질 4kcal/g, 지방 9kcal/g
 *  - 지방 1kg ≈ 7,700kcal (체중 변화 기간 계산에 사용)
 *  - 권장 물 섭취량: 체중 1kg당 33ml (30~40ml 범위), 200ml 한 컵 기준
 *  - 안전 하한: 목표 칼로리가 남 1,500kcal·여 1,200kcal 아래로 내려가지 않게 보정
 *
 * 주의: 계산 결과는 추정치입니다. 실제 대사량은 개인차(체지방률·근육량·유전·질환·약물)가 큽니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 상수 ─────────────────────────────────────────────────── */
  var KCAL_PER_KG = 7700;      // 지방 1kg의 열량
  var KCAL_CARB = 4;           // 탄수화물 1g
  var KCAL_PROTEIN = 4;        // 단백질 1g
  var KCAL_FAT = 9;            // 지방 1g
  var WATER_ML_PER_KG = 33;    // 물 1kg당 33ml
  var WATER_CUP_ML = 200;      // 한 컵
  var PROTEIN_PER_KG = { low: 1.2, high: 2.0 };  // 감량·근비대 권장 단백질 범위(g/kg)
  var MEALS = 3;

  /* ── 활동량 5단계 ─────────────────────────────────────────── */
  var ACTIVITY = {
    sedentary: {
      id: 'sedentary', label: '거의 안 함', short: '거의 안 함', factor: 1.2,
      note: '하루 대부분 앉아서 지내고 운동은 거의 하지 않음'
    },
    light: {
      id: 'light', label: '가볍게 활동', short: '가볍게', factor: 1.375,
      note: '주 1~3회 걷기·가벼운 운동, 집안일 정도'
    },
    moderate: {
      id: 'moderate', label: '보통 활동', short: '보통', factor: 1.55,
      note: '주 3~5회 운동, 서서 일하는 시간이 있음'
    },
    active: {
      id: 'active', label: '활발하게 활동', short: '활발', factor: 1.725,
      note: '주 6~7회 운동, 몸을 많이 쓰는 일'
    },
    very: {
      id: 'very', label: '매우 활동적', short: '매우 활동', factor: 1.9,
      note: '하루 2회 운동, 육체노동이나 운동선수 수준'
    }
  };
  var ACTIVITY_ORDER = ['sedentary', 'light', 'moderate', 'active', 'very'];

  /* ── 목표 3종 ─────────────────────────────────────────────── */
  var GOAL = {
    lose: {
      id: 'lose', label: '체중 감량', short: '감량', ratio: -0.20,
      note: '활동대사량에서 20%를 뺀 칼로리'
    },
    keep: {
      id: 'keep', label: '체중 유지', short: '유지', ratio: 0,
      note: '활동대사량과 같은 칼로리'
    },
    gain: {
      id: 'gain', label: '근비대 증량', short: '증량', ratio: 0.10,
      note: '활동대사량에 10%를 더한 칼로리'
    }
  };
  var GOAL_ORDER = ['lose', 'keep', 'gain'];

  /* ── 탄단지 프리셋 (탄수화물:단백질:지방) ─────────────────── */
  var PRESET = {
    balanced: {
      id: 'balanced', label: '일반 균형', short: '균형', carb: 50, protein: 20, fat: 30,
      note: '탄수화물 중심의 가장 무난한 배분. 식사 구성이 편합니다.'
    },
    highprotein: {
      id: 'highprotein', label: '고단백 다이어트', short: '고단백', carb: 40, protein: 30, fat: 30,
      note: '단백질을 30%로 올려 포만감을 높이고 감량 중 근손실을 줄입니다.'
    },
    lowcarb: {
      id: 'lowcarb', label: '저탄고지', short: '저탄고지', carb: 10, protein: 25, fat: 65,
      note: '탄수화물 10%, 지방 65%. 적응 기간이 필요하고 식비가 늘 수 있습니다.'
    },
    custom: {
      id: 'custom', label: '직접 조정', short: '직접', carb: 40, protein: 30, fat: 30,
      note: '비율을 직접 넣습니다. 합계가 100%가 되도록 자동으로 맞춰 줍니다.'
    }
  };
  var PRESET_ORDER = ['balanced', 'highprotein', 'lowcarb', 'custom'];

  /* ── 체중 변화 속도 선택지(kg/주) ─────────────────────────── */
  var PACES = [0.25, 0.5, 0.75, 1];

  /* ── 안전 하한 ────────────────────────────────────────────── */
  var MIN_KCAL = { male: 1500, female: 1200 };

  /* ── 작은 도구들 ──────────────────────────────────────────── */
  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function r0(v) { return Math.round(v); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }

  /* ── 입력 정리 ────────────────────────────────────────────── */
  function normalize(input) {
    var src = input || {};
    var sex = src.sex === 'female' ? 'female' : 'male';
    var weight = clamp(num(src.weight, 65), 25, 250);
    var target = clamp(num(src.target, weight), 25, 250);
    return {
      sex: sex,
      age: clamp(num(src.age, 32), 10, 100),
      height: clamp(num(src.height, 170), 100, 250),
      weight: weight,
      target: target,
      activity: ACTIVITY[src.activity] ? src.activity : 'moderate',
      goal: GOAL[src.goal] ? src.goal : 'keep',
      preset: PRESET[src.preset] ? src.preset : 'balanced',
      pace: clamp(num(src.pace, 0.5), 0.1, 2),
      ratio: normalizeRatio(src.ratio || PRESET[src.preset] || PRESET.balanced)
    };
  }

  /** 탄단지 비율을 합계 100%로 맞춥니다. 지방에서 남는 소수점을 정리합니다. */
  function normalizeRatio(ratio) {
    var c = clamp(num(ratio && ratio.carb, 50), 0, 100);
    var p = clamp(num(ratio && ratio.protein, 20), 0, 100);
    var f = clamp(num(ratio && ratio.fat, 30), 0, 100);
    var total = c + p + f;
    if (total <= 0) return { carb: 50, protein: 20, fat: 30 };
    if (Math.abs(total - 100) > 0.001) {
      c = r1(c * 100 / total);
      p = r1(p * 100 / total);
      f = r1(100 - c - p);
      if (f < 0) { f = 0; p = r1(100 - c); }
      if (p < 0) { p = 0; c = 100; }
    }
    return { carb: c, protein: p, fat: f };
  }

  /* ── 기초대사량 ───────────────────────────────────────────── */
  function mifflin(sex, weight, height, age) {
    var base = 10 * weight + 6.25 * height - 5 * age;
    return base + (sex === 'female' ? -161 : 5);
  }

  function harris(sex, weight, height, age) {
    if (sex === 'female') return 447.593 + 9.247 * weight + 3.098 * height - 4.330 * age;
    return 88.362 + 13.397 * weight + 4.799 * height - 5.677 * age;
  }

  function bmr(input) {
    var n = normalize(input);
    var mi = mifflin(n.sex, n.weight, n.height, n.age);
    var ha = harris(n.sex, n.weight, n.height, n.age);
    return {
      sex: n.sex,
      weight: n.weight,
      height: n.height,
      age: n.age,
      mifflin: r0(mi),
      harris: r0(ha),
      average: r0((mi + ha) / 2),
      diff: r0(Math.abs(mi - ha)),
      diffPct: r1(Math.abs(mi - ha) / ha * 100),
      mifflinRaw: mi,
      harrisRaw: ha,
      sexLabel: n.sex === 'female' ? '여성' : '남성'
    };
  }

  /* ── 활동대사량 ───────────────────────────────────────────── */
  function tdee(input) {
    var n = normalize(input);
    var b = bmr(n);
    var act = ACTIVITY[n.activity];
    var raw = b.mifflinRaw * act.factor;
    return {
      activity: n.activity,
      activityLabel: act.label,
      factor: act.factor,
      kcal: r0(raw),
      raw: raw,
      harrisKcal: r0(b.harrisRaw * act.factor),
      bmr: b
    };
  }

  /* ── 목표 칼로리 ──────────────────────────────────────────── */
  function goalKcal(input) {
    var n = normalize(input);
    var t = tdee(n);
    var g = GOAL[n.goal];
    var floor = MIN_KCAL[n.sex];
    var raw = t.raw * (1 + g.ratio);
    var clamped = raw < floor;
    var finalKcal = clamped ? floor : raw;
    return {
      goal: n.goal,
      goalLabel: g.label,
      ratio: g.ratio,
      raw: raw,
      kcal: r0(finalKcal),
      delta: r0(finalKcal - t.raw),
      floor: floor,
      clamped: clamped,
      tdee: t.kcal,
      tdeeRaw: t.raw
    };
  }

  /* ── 탄단지 ───────────────────────────────────────────────── */
  function macro(kcal, ratio) {
    var r = normalizeRatio(ratio);
    var k = Math.max(0, num(kcal, 0));
    var carbKcal = k * r.carb / 100;
    var proteinKcal = k * r.protein / 100;
    var fatKcal = k * r.fat / 100;
    return {
      kcal: r0(k),
      ratio: r,
      carbKcal: r0(carbKcal),
      proteinKcal: r0(proteinKcal),
      fatKcal: r0(fatKcal),
      carb: r0(carbKcal / KCAL_CARB),
      protein: r0(proteinKcal / KCAL_PROTEIN),
      fat: r0(fatKcal / KCAL_FAT)
    };
  }

  /* ── 물 섭취량 ────────────────────────────────────────────── */
  function water(input) {
    var n = normalize(input);
    var ml = n.weight * WATER_ML_PER_KG;
    return {
      ml: Math.round(ml / 10) * 10,
      lo: Math.round(n.weight * 30 / 10) * 10,
      hi: Math.round(n.weight * 40 / 10) * 10,
      cups: Math.round(ml / WATER_CUP_ML),
      bottles: r1(ml / 500),
      liters: r1(ml / 1000)
    };
  }

  /* ── 주당 체중 변화량(kg) ─────────────────────────────────── */
  function weeklyChange(gapKcal) {
    return Math.abs(gapKcal) * 7 / KCAL_PER_KG;
  }

  /** 남은 체중 차이(kg)와 하루 적자·흑자(kcal)로 걸리는 기간을 냅니다. */
  function duration(diffKg, gapKcal) {
    var weekly = weeklyChange(gapKcal);
    var weeks = weekly > 0 ? Math.abs(diffKg) / weekly : 0;
    return {
      diff: r1(Math.abs(diffKg)),
      weekly: r2(weekly),
      weeks: r1(weeks),
      days: r0(weeks * 7),
      months: r1(weeks * 7 / 30.4375)
    };
  }

  /* ── 한 번에 계산(첫 화면) ────────────────────────────────── */
  function plan(input) {
    var n = normalize(input);
    var b = bmr(n);
    var t = tdee(n);
    var g = goalKcal(n);
    var m = macro(g.kcal, n.ratio);
    var w = water(n);
    var keep = n.goal === 'keep';
    var gap = g.kcal - t.raw;                      // 목표 칼로리 − 활동대사량(부호 있음)
    // 목표 체중이 목표 방향과 반대면(예: 증량인데 목표가 현재보다 가벼움) 기간을 내지 않습니다.
    var mismatch = (n.goal === 'gain' && n.target < n.weight - 0.05) ||
                   (n.goal === 'lose' && n.target > n.weight + 0.05);
    var sameWeight = Math.abs(n.target - n.weight) < 0.05;
    var possible = keep || mismatch || sameWeight ? false : (n.goal === 'lose' ? gap < 0 : gap > 0);
    var d = possible ? duration(n.weight - n.target, gap)
                     : { diff: r1(Math.abs(n.weight - n.target)), weekly: 0, weeks: 0, days: 0, months: 0 };
    return {
      normalized: n,
      bmr: b,
      tdee: t.kcal,
      tdeeHarris: t.harrisKcal,
      factor: t.factor,
      activityLabel: t.activityLabel,
      goal: n.goal,
      goalLabel: GOAL[n.goal].label,
      goalNote: GOAL[n.goal].note,
      goalKcal: g,
      macro: m,
      water: w,
      target: n.target,
      targetDiff: r1(Math.abs(n.weight - n.target)),
      gap: r0(gap),
      possible: possible,
      mismatch: mismatch,
      sameWeight: sameWeight,
      weekly: d.weekly,
      weeks: d.weeks,
      days: d.days,
      months: d.months,
      isKeep: keep,
      proteinPerKg: n.weight > 0 ? r1(m.protein / n.weight) : 0,
      proteinRange: {
        low: r0(n.weight * PROTEIN_PER_KG.low),
        high: r0(n.weight * PROTEIN_PER_KG.high)
      }
    };
  }

  /* ── 목표 체중·기간 상세 ──────────────────────────────────── */
  function goalPlan(input) {
    var n = normalize(input);
    var t = tdee(n);
    var losing = n.target < n.weight;
    var diff = Math.abs(n.weight - n.target);
    var dailyDelta = n.pace * KCAL_PER_KG / 7;         // 하루 적자·흑자
    var raw = t.raw + (losing ? -dailyDelta : dailyDelta);
    var floor = MIN_KCAL[n.sex];
    var clamped = raw < floor;
    var kcal = clamped ? floor : raw;
    var effGap = Math.abs(t.raw - kcal);
    var atGoal = diff < 0.05;
    var possible = atGoal ? false : (losing ? kcal < t.raw : kcal > t.raw);
    var weeks = possible ? diff / weeklyChange(effGap) : 0;

    return {
      normalized: n,
      weight: n.weight,
      target: n.target,
      direction: atGoal ? 'keep' : (losing ? 'lose' : 'gain'),
      directionLabel: atGoal ? '이미 목표' : (losing ? '감량' : '증량'),
      diff: r1(diff),
      pace: n.pace,
      tdee: t.kcal,
      tdeeRaw: t.raw,
      dailyDelta: r0(dailyDelta),
      kcalRaw: r0(raw),
      kcal: r0(kcal),
      floor: floor,
      clamped: clamped,
      possible: possible,
      belowFloorBy: clamped ? r0(floor - raw) : 0,
      weeks: r1(weeks),
      days: r0(weeks * 7),
      months: r1(weeks * 7 / 30.4375),
      atGoal: atGoal,
      achievablePace: r1(weeklyChange(effGap)),
      protein: r0(Math.max(0, kcal) * 0.2 / 4)
    };
  }

  /** 체중 변화 속도별 표 */
  function paceTable(input) {
    var n = normalize(input);
    return PACES.map(function (pace) {
      var r = goalPlan({
        sex: n.sex, age: n.age, height: n.height, weight: n.weight,
        target: n.target, activity: n.activity, goal: n.goal, pace: pace
      });
      return {
        pace: pace,
        diff: r.diff,
        weeks: r.weeks,
        days: r.days,
        dailyDelta: r.dailyDelta,
        kcal: r.kcal,
        clamped: r.clamped,
        protein: r.protein,
        safe: !r.clamped && pace <= 1
      };
    });
  }

  /** 활동량 5단계별 활동대사량·목표 칼로리 표 */
  function activityTable(input) {
    var n = normalize(input);
    var g = GOAL[n.goal];
    return ACTIVITY_ORDER.map(function (key) {
      var act = ACTIVITY[key];
      var raw = mifflin(n.sex, n.weight, n.height, n.age) * act.factor;
      var goalRaw = raw * (1 + g.ratio);
      var floor = MIN_KCAL[n.sex];
      var clamped = goalRaw < floor;
      return {
        activity: key,
        label: act.label,
        short: act.short,
        factor: act.factor,
        tdee: r0(raw),
        goalKcal: r0(clamped ? floor : goalRaw),
        delta: r0((clamped ? floor : goalRaw) - raw),
        clamped: clamped
      };
    });
  }

  /** 탄단지 프리셋 4종 비교표 */
  function presetTable(kcal, weight) {
    var k = Math.max(0, num(kcal, 0));
    var w = Math.max(0, num(weight, 0));
    return PRESET_ORDER.map(function (key) {
      var p = PRESET[key];
      var m = macro(k, p);
      return {
        preset: key,
        label: p.label,
        short: p.short,
        note: p.note,
        ratio: m.ratio,
        carb: m.carb,
        protein: m.protein,
        fat: m.fat,
        proteinPerKg: w > 0 ? r1(m.protein / w) : 0
      };
    });
  }

  /** 하루 탄단지를 n끼로 나눈 값 */
  function mealSplit(kcal, ratio, meals) {
    var count = clamp(r0(num(meals, MEALS)), 1, 6);
    var m = macro(kcal, ratio);
    var names = ['아침', '점심', '저녁', '간식1', '간식2', '야식'];
    return names.slice(0, count).map(function (name) {
      return {
        name: name,
        kcal: r0(m.kcal / count),
        carb: r0(m.carb / count),
        protein: r0(m.protein / count),
        fat: r0(m.fat / count)
      };
    });
  }

  /* ── 내보내기 ─────────────────────────────────────────────── */
  var api = {
    DATA_DATE: DATA_DATE,
    KCAL_PER_KG: KCAL_PER_KG,
    KCAL_CARB: KCAL_CARB,
    KCAL_PROTEIN: KCAL_PROTEIN,
    KCAL_FAT: KCAL_FAT,
    WATER_ML_PER_KG: WATER_ML_PER_KG,
    WATER_CUP_ML: WATER_CUP_ML,
    PROTEIN_PER_KG: PROTEIN_PER_KG,
    MIN_KCAL: MIN_KCAL,
    MEALS: MEALS,
    ACTIVITY: ACTIVITY,
    ACTIVITY_ORDER: ACTIVITY_ORDER,
    GOAL: GOAL,
    GOAL_ORDER: GOAL_ORDER,
    PRESET: PRESET,
    PRESET_ORDER: PRESET_ORDER,
    PACES: PACES,
    normalize: normalize,
    normalizeRatio: normalizeRatio,
    mifflin: mifflin,
    harris: harris,
    bmr: bmr,
    tdee: tdee,
    goalKcal: goalKcal,
    macro: macro,
    water: water,
    weeklyChange: weeklyChange,
    duration: duration,
    plan: plan,
    goalPlan: goalPlan,
    paceTable: paceTable,
    activityTable: activityTable,
    presetTable: presetTable,
    mealSplit: mealSplit
  };

  root.CalorieCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
