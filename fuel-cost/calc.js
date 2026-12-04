/*!
 * calc.js — 출퇴근 유류비·주행 절약 계산 엔진
 * ------------------------------------------------------------------
 * 계산 근거
 *  · 유가 기본값: 한국석유공사 오피넷 전국 주유소 평균 판매가격(2026-12-04)
 *    보통휘발유 1,853원/L · 경유 1,840원/L · 자동차용 LPG 1,178원/L (원 단위 반올림)
 *  · 유류비 = 주행거리 ÷ 연비(km/L) × L당 유가
 *  · 연간 유류비 = 월 유류비 × 12 (월 주행거리가 12개월 같다고 본 단순 환산)
 *  · 1km당 주행 비용 = 연료 1L 가격 ÷ 연비
 *  · 주유 횟수 = 월 사용 연료 ÷ 탱크 용량(기본 50L, 승용차 평균치)
 * 입력은 직접 입력을 우선하고, 프리셋은 편의를 위한 값일 뿐입니다.
 * 이 파일은 계산만 합니다. 화면 조작은 app.js, 수익화 설정은 config.js.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-04';

  /* ── 유종 ─────────────────────────────────────────────────
   * price: 오피넷 전국 평균(2026-12-04, 원/L)
   * 디젤·LPG 차량은 같은 거리에서도 연비가 달라 실제 금액이 달라집니다. */
  var FUELS = [
    { key: 'gasoline', label: '휘발유', short: '휘발유', price: 1853, opinet: '보통휘발유', mileage: 12 },
    { key: 'diesel', label: '경유', short: '경유', price: 1840, opinet: '경유', mileage: 15 },
    { key: 'lpg', label: 'LPG', short: 'LPG', price: 1178, opinet: '자동차용 LPG', mileage: 9 }
  ];

  var TANK_LITERS = 50;   // 주유 횟수 계산에 쓰는 탱크 용량(승용차 평균)
  var SAVE_RATES = [0.1, 0.2]; // 연비 개선 시나리오 10% · 20%

  var LIMITS = {
    km: { min: 0, max: 200 },        // 편도/왕복 거리(km)
    days: { min: 0, max: 31 },       // 월 출근 일수
    mileage: { min: 1, max: 60 },    // 연비(km/L)
    price: { min: 100, max: 5000 },  // L당 유가(원)
    tank: { min: 10, max: 150 }      // 탱크 용량(L)
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : fallback;
  }

  function fuelDef(key) {
    for (var i = 0; i < FUELS.length; i++) {
      if (FUELS[i].key === key) return FUELS[i];
    }
    return FUELS[0];
  }

  function defaultPrice(key) { return fuelDef(key).price; }

  function defaultMileage(key) { return fuelDef(key).mileage; }

  /**
   * 출퇴근 유류비 계산
   * @param {{mode?:string, km?:number|string, days?:number|string,
   *          mileage?:number|string, fuel?:string, price?:number|string,
   *          tank?:number|string}} input
   *   mode: 'oneway' | 'round' — km 를 편도로 볼지 왕복으로 볼지
   */
  function calc(input) {
    var i = input || {};
    var mode = i.mode === 'round' ? 'round' : 'oneway';
    var km = clamp(num(i.km, 0), LIMITS.km.min, LIMITS.km.max);
    var days = Math.round(clamp(num(i.days, 0), LIMITS.days.min, LIMITS.days.max));
    var mileage = clamp(num(i.mileage, 0), LIMITS.mileage.min, LIMITS.mileage.max);
    var fuel = fuelDef(i.fuel);
    var price = clamp(num(i.price, fuel.price), LIMITS.price.min, LIMITS.price.max);
    var tank = clamp(num(i.tank, TANK_LITERS), LIMITS.tank.min, LIMITS.tank.max);

    var onewayKm = mode === 'oneway' ? km : km / 2;
    var dailyKm = mode === 'oneway' ? km * 2 : km;   // 하루 출퇴근 왕복 거리
    var monthKm = dailyKm * days;
    var yearKm = monthKm * 12;

    var dailyLiters = dailyKm / mileage;             // 하루 사용 연료
    var liters = monthKm / mileage;                  // 월 사용 연료
    var yearLiters = liters * 12;

    var dailyCost = dailyLiters * price;             // 하루 출퇴근 유류비
    var monthCost = liters * price;                  // 월 유류비
    var yearCost = monthCost * 12;                   // 연 유류비
    var perKm = price / mileage;                     // 1km당 주행 비용
    var refills = liters / tank;                     // 월 주유 횟수(탱크 기준)

    var plans = SAVE_RATES.map(function (rate) {
      var m2 = mileage * (1 + rate);
      var liters2 = monthKm / m2;
      var monthCost2 = liters2 * price;
      return {
        rate: rate,
        mileage: m2,
        monthCost: monthCost2,
        monthSave: monthCost - monthCost2,
        yearSave: (monthCost - monthCost2) * 12,
        litersSave: liters - liters2
      };
    });

    return {
      mode: mode,
      km: km,
      onewayKm: onewayKm,
      dailyKm: dailyKm,
      days: days,
      mileage: mileage,
      fuel: fuel.key,
      fuelLabel: fuel.label,
      price: price,
      tank: tank,
      monthKm: monthKm,
      yearKm: yearKm,
      dailyLiters: dailyLiters,
      liters: liters,
      yearLiters: yearLiters,
      dailyCost: dailyCost,
      monthCost: monthCost,
      yearCost: yearCost,
      perKm: perKm,
      refills: refills,
      plans: plans
    };
  }

  /** 주행거리와 무관한 비교용: 유종별 1km 비용(내 연비 그대로) */
  function fuelCompare(mileage) {
    var m = clamp(num(mileage, 0), LIMITS.mileage.min, LIMITS.mileage.max);
    return FUELS.map(function (f) {
      return { key: f.key, label: f.label, price: f.price, perKm: f.price / m };
    });
  }

  var api = {
    DATA_DATE: DATA_DATE,
    FUELS: FUELS,
    TANK_LITERS: TANK_LITERS,
    SAVE_RATES: SAVE_RATES,
    LIMITS: LIMITS,
    fuelDef: fuelDef,
    defaultPrice: defaultPrice,
    defaultMileage: defaultMileage,
    calc: calc,
    fuelCompare: fuelCompare
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FuelCalc = api;
})(typeof window !== 'undefined' ? window : this);
