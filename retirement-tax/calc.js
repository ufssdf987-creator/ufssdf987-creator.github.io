/*!
 * calc.js — 퇴직소득세 · IRP 연금수령 절세 비교 엔진 (2026년 귀속 기준)
 * 모든 수치의 단일 출처입니다. 화면(app.js)은 이 RULES 밖의 숫자를 만들지 않습니다.
 *
 * 근거
 *  · 소득세법 제48조(퇴직소득공제 — 근속연수공제·환산급여공제)
 *  · 소득세법 제55조 제1항·제2항(기본세율 6~45%, 퇴직소득 산출세액 = 환산산출세액 ÷ 12 × 근속연수)
 *  · 소득세법 제129조 제1항 제5호의3(연금실제수령연차별 원천징수세율 70%·60%·50%)
 *  · 소득세법 시행령 제40조의2(연금수령한도 = 평가액 ÷ (11 − 연금수령연차) × 1.2)
 *  · 소득세법 시행령 제40조의3(인출순서: 과세제외 → 이연퇴직소득 → 세액공제분·운용수익)
 *  · 지방세법 제103조의13(개인지방소득세 = 소득세의 10%)
 *  · 국세청 「퇴직소득세 계산방법」·「연금소득」 안내, 2026년 개정세법(21년차 이후 50% 감면)
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-14',
    year: 2026,
    /* 근속연수공제 — 소득세법 제48조 제1항 제1호 (2023.1.1. 이후 퇴직분) */
    service: {
      y5: 1000000,     // 5년 이하: 100만원 × 근속연수
      y10: 5000000,    // 10년 이하: 500만원 + 200만원 × (근속연수 − 5)
      y10Step: 2000000,
      y20: 15000000,   // 20년 이하: 1,500만원 + 250만원 × (근속연수 − 10)
      y20Step: 2500000,
      over20: 40000000, // 20년 초과: 4,000만원 + 300만원 × (근속연수 − 20)
      over20Step: 3000000
    },
    /* 환산급여공제 — 소득세법 제48조 제1항 제2호 */
    conversion: [
      { limit: 8000000, base: 0, rate: 1 },
      { limit: 70000000, base: 8000000, rate: 0.6 },
      { limit: 100000000, base: 45200000, rate: 0.55 },
      { limit: 300000000, base: 61700000, rate: 0.45 },
      { limit: Infinity, base: 151700000, rate: 0.35 }
    ],
    /* 기본세율 — 소득세법 제55조 제1항 (과세표준, 세율, 누진공제) */
    rates: [
      { limit: 14000000, rate: 0.06, progressive: 0 },
      { limit: 50000000, rate: 0.15, progressive: 1260000 },
      { limit: 88000000, rate: 0.24, progressive: 5760000 },
      { limit: 150000000, rate: 0.35, progressive: 15440000 },
      { limit: 300000000, rate: 0.38, progressive: 19940000 },
      { limit: 500000000, rate: 0.40, progressive: 25940000 },
      { limit: 1000000000, rate: 0.42, progressive: 35940000 },
      { limit: Infinity, rate: 0.45, progressive: 65940000 }
    ],
    /* 연금실제수령연차별 퇴직소득세 감면 — 소득세법 제129조 제1항 제5호의3 */
    relief: [
      { upTo: 10, rate: 0.30 },   // 1~10년차: 원천징수세율 70%
      { upTo: 20, rate: 0.40 },   // 11~20년차: 60%
      { upTo: Infinity, rate: 0.50 } // 21년차 이후: 50% (2026.1.1. 이후 연금수령분)
    ],
    localRate: 0.10,              // 개인지방소득세 10%
    pensionLimit: { base: 11, factor: 1.2 }, // 평가액 ÷ (11 − 연금수령연차) × 1.2
    pensionMaxYears: 40
  };

  /* ── 근속연수공제 ───────────────────────────────────────────── */
  function severanceDeduction(years, pay) {
    var y = years;
    var d;
    if (y <= 5) d = RULES.service.y5 * y;
    else if (y <= 10) d = RULES.service.y10 + RULES.service.y10Step * (y - 5);
    else if (y <= 20) d = RULES.service.y20 + RULES.service.y20Step * (y - 10);
    else d = RULES.service.over20 + RULES.service.over20Step * (y - 20);
    // 소득세법 제48조 제2항 — 퇴직소득금액이 공제액에 미달하면 그 금액을 공제
    if (pay != null && pay < d) d = pay;
    return Math.floor(d);
  }

  /* ── 환산급여공제 ───────────────────────────────────────────── */
  function conversionDeduction(converted) {
    if (converted <= 0) return 0;
    var prev = 8000000;
    for (var i = 0; i < RULES.conversion.length; i++) {
      var b = RULES.conversion[i];
      if (converted <= b.limit) {
        if (i === 0) return Math.floor(converted); // 800만원 이하 전액
        return Math.floor(b.base + (converted - prev) * b.rate);
      }
      prev = b.limit === Infinity ? prev : b.limit;
    }
    return Math.floor(converted);
  }

  /* ── 기본세율 적용 (환산산출세액) ───────────────────────────── */
  function basicTax(taxBase) {
    if (taxBase <= 0) return 0;
    for (var i = 0; i < RULES.rates.length; i++) {
      var b = RULES.rates[i];
      if (taxBase <= b.limit) {
        return Math.max(0, Math.floor(taxBase * b.rate - b.progressive));
      }
    }
    return 0;
  }

  /* ── 일시금(퇴직소득) 세금 ──────────────────────────────────── */
  function liquidTax(pay, yearsCeil) {
    var sevDed = severanceDeduction(yearsCeil, pay);
    var rest = pay - sevDed;
    var converted = rest > 0 ? Math.floor(rest * 12 / yearsCeil) : 0;
    var convDed = conversionDeduction(converted);
    var taxBase = converted - convDed;
    if (taxBase < 0) taxBase = 0;
    taxBase = Math.floor(taxBase);
    var convTax = basicTax(taxBase);
    var incomeTax = Math.floor(convTax / 12 * yearsCeil);
    var localTax = Math.floor(incomeTax * RULES.localRate);
    return {
      sevDed: sevDed,
      converted: converted,
      convDed: convDed,
      taxBase: taxBase,
      convTax: convTax,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: incomeTax + localTax,
      net: pay - incomeTax - localTax,
      effectiveRate: pay > 0 ? incomeTax / pay : 0
    };
  }

  function reliefRate(year) {
    for (var i = 0; i < RULES.relief.length; i++) {
      if (year <= RULES.relief[i].upTo) return RULES.relief[i].rate;
    }
    return 0.5;
  }

  /* ── 연금수령한도 (연금수령연차 기준) ───────────────────────── */
  function pensionLimit(balance, limitYear) {
    if (limitYear >= RULES.pensionLimit.base) return balance; // 11년차 이상: 한도 없음
    return Math.floor(balance / (RULES.pensionLimit.base - limitYear) * RULES.pensionLimit.factor);
  }

  /* ── 연금 수령 시뮬레이션 ──────────────────────────────────── */
  function pensionPlan(pay, yearsCeil, opts) {
    var years = opts.pensionYears;
    var start = opts.startYear;
    var eff = pay > 0 ? liquidTax(pay, yearsCeil).incomeTax / pay : 0;
    var balance = pay;
    var rows = [];
    var incomeTax = 0;
    var outsideTotal = 0;
    var relievedBase = 0;
    var firstLimit = pensionLimit(pay, start);

    for (var i = 0; i < years; i++) {
      if (balance <= 0) break;
      var actual = start + i;            // 연금실제수령연차
      var limitYear = start + i;         // 해마다 받으므로 연금수령연차도 함께 증가
      var target = Math.floor(balance / (years - i));
      var limit = pensionLimit(balance, limitYear);
      var take = Math.min(target, limit);
      var outside = target - take;
      var relief = reliefRate(actual);
      var taxInside = Math.floor(take * eff * (1 - relief));
      var taxOutside = Math.floor(outside * eff);
      incomeTax += taxInside + taxOutside;
      outsideTotal += outside;
      relievedBase += take;
      balance -= take + outside;
      rows.push({
        year: actual,
        limitYear: limitYear,
        relief: relief,
        limit: limit,
        withdraw: take,
        outside: outside,
        incomeTax: taxInside + taxOutside
      });
    }

    var localTax = Math.floor(incomeTax * RULES.localRate);
    var liquid = liquidTax(pay, yearsCeil);
    var avgRelief = liquid.incomeTax > 0 ? 1 - (incomeTax / liquid.incomeTax) : 0;
    return {
      years: years,
      startYear: start,
      rows: rows,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: incomeTax + localTax,
      net: pay - incomeTax - localTax,
      saving: liquid.totalTax - (incomeTax + localTax),
      avgRelief: avgRelief,
      firstLimit: firstLimit,
      outsideTotal: outsideTotal,
      relievedBase: relievedBase,
      excessYears: rows.filter(function (r) { return r.outside > 0; }).length
    };
  }

  /* ── 한도 안에 들어가는 최소 분할 햇수 ─────────────────────── */
  function minYearsForLimit(pay, startYear) {
    if (pay <= 0) return 0;
    for (var n = 1; n <= RULES.pensionMaxYears; n++) {
      var balance = pay;
      var ok = true;
      for (var i = 0; i < n; i++) {
        var target = Math.floor(balance / (n - i));
        var limit = pensionLimit(balance, startYear + i);
        if (target > limit) { ok = false; break; }
        balance -= target;
      }
      if (ok) return n;
    }
    return RULES.pensionMaxYears;
  }

  function compute(input) {
    input = input || {};
    var pay = Math.max(0, Math.floor(Number(input.pay) || 0));
    var rawYears = Number(input.years) || 0;
    var yearsCeil = rawYears > 0 ? Math.max(1, Math.ceil(rawYears)) : 0;
    var pensionYears = Math.min(RULES.pensionMaxYears, Math.max(1, Math.floor(Number(input.pensionYears) || 10)));
    var start = [1, 11, 21].indexOf(Number(input.startYear)) >= 0 ? Number(input.startYear) : 1;

    var liquid = liquidTax(pay, yearsCeil || 1);
    var pension = pensionPlan(pay, yearsCeil || 1, { pensionYears: pensionYears, startYear: start });

    var hasInput = pay > 0 && rawYears > 0;
    var minYears = minYearsForLimit(pay, start);

    return {
      pay: pay,
      years: rawYears,
      yearsCeil: yearsCeil,
      hasInput: hasInput,
      liquid: liquid,
      pension: pension,
      saving: pension.saving,
      minYears: minYears,
      savingRate: liquid.totalTax > 0 ? pension.saving / liquid.totalTax : 0
    };
  }

  function fmtWon(v) {
    var n = Math.round(v || 0);
    var sign = n < 0 ? '-' : '';
    return sign + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function fmtMan(v) {
    return Math.round((v || 0) / 10000).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원';
  }

  global.RETIRE = {
    RULES: RULES,
    severanceDeduction: severanceDeduction,
    conversionDeduction: conversionDeduction,
    basicTax: basicTax,
    reliefRate: reliefRate,
    pensionLimit: pensionLimit,
    liquidTax: liquidTax,
    pensionPlan: pensionPlan,
    minYearsForLimit: minYearsForLimit,
    compute: compute,
    fmtWon: fmtWon,
    fmtMan: fmtMan
  };
})(typeof window !== 'undefined' ? window : this);
