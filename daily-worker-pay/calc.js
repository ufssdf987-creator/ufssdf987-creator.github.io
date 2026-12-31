/*!
 * calc.js — 일용근로자(건설일용 포함) 일당 세금·4대보험·퇴직공제 엔진 (2026년 기준)
 * 모든 수치의 단일 출처입니다. 화면(app.js)은 이 RULES 밖의 숫자를 만들지 않습니다.
 *
 * 근거
 *  · 소득세법 제47조 제2항·제3항 — 일용근로자 근로소득공제 1일 15만원(일급여가 그보다 적으면 전액)
 *  · 소득세법 제129조 제1항 제4호 단서 — 일용근로소득 원천징수세율 6%
 *  · 소득세법 제59조 제3항 — 일용근로자 근로소득세액공제 산출세액의 55%
 *  · 소득세법 제134조 제3항 — 지급할 때 위 산식으로 원천징수
 *  · 소득세법 제86조 제1호 — 원천징수세액 1,000원 미만이면 징수하지 않음(소액부징수)
 *  · 소득세법 제14조 제3항 제2호 — 일용근로소득은 종합소득과세표준에 합산하지 않음(분리과세)
 *  · 지방세법 제103조의13 제1항 — 개인지방소득세는 소득세의 10%(10원 미만 절사)
 *  · 국민연금법 시행령 제2조 제1호 — 일용근로자 원칙 제외, 1개월 이상 계속근로 + 월 8일(건설) / 60시간(일반)
 *  · 국민건강보험법 제6조 제2항·시행령 제9조 — 고용기간 1개월 미만 일용근로자 직장가입 제외
 *  · 고용보험법 시행령 제3조 제2항 — 일용근로자는 고용보험 적용
 *  · 2026년 보험료율 — 국민연금 9.5%(근로자 4.75%), 건강보험 7.19%(근로자 3.595%),
 *    장기요양 건강보험료의 13.14%, 고용보험 실업급여 1.8%(근로자 0.9%)
 *  · 2027년 보험료율(2027-01-01 이후) — 국민연금 10%(근로자 5.0%), 건강보험 7.19%(3.595%) 동결,
 *    장기요양 0.9994%(건강보험료의 13.90%), 고용보험 2.0%(근로자 1.0%) — 대통령령 제37053호(2026-12-31 공포·2027-01-01 시행)
 *  · 최저임금: 2026년 10,320원(8시간 82,560원) → 2027년 10,700원(8시간 85,600원)
 *  · 건설근로자의 고용개선 등에 관한 법률 제13조·제14조, 시행규칙 제15조·제18조 — 퇴직공제
 *  · 고용노동부·국토교통부 2026.3.30 보도자료 — 퇴직공제부금 일액 6,500원 → 8,700원
 *    (2026.4.1. 이후 최초 입찰공고 공사부터, 퇴직공제금 8,200원 + 부가금 500원)
 */
(function (global) {
  'use strict';

  /* RULES 의 소수 비율은 법령·고시 값을 그대로 적어 둔 기록이고,
   * 실제 계산은 아래 RATE 의 정수 분수로 합니다(RULES 값과 같아야 합니다). */
  var RULES = {
    verifiedAt: '2026-12-15',
    year: 2026,
    /* 일용근로소득 원천징수 — 소득세법 제47조·제59조·제129조·제134조 */
    tax: {
      dailyDeduction: 150000,   // 1일 근로소득공제 15만원
      rate: 0.06,               // 원천징수세율 6%
      creditRate: 0.55,         // 근로소득세액공제 55% → 실효 2.7%
      smallAmount: 1000,        // 소액부징수 1,000원 미만
      localRate: 0.10,          // 개인지방소득세 10%
      localFloor: 10            // 지방소득세 10원 미만 절사
    },
    /* 2026년 사회보험료율 — 근로자 부담분 */
    insurance: {
      pension: 0.0475,          // 국민연금 9.5%의 절반
      health: 0.03595,          // 건강보험 7.19%의 절반
      ltcOfHealth: 0.1314,      // 장기요양 = 건강보험료(근로자분) × 13.14%
      employment: 0.009,        // 고용보험 실업급여 1.8%의 절반(근로자)
      employerEmployment: 0.009, // 사업주 실업급여분
      employerStability: 0.0025  // 고용안정·직업능력개발(150인 미만)
    },
    /* 국민연금 사업장가입 판정 — 2025.7.1. 시행 기준 */
    pensionRule: {
      daysBuilding: 8,          // 건설공사 사업장: 1개월 근로일수 8일 이상
      daysGeneral: 8,           // 일반 사업장: 월 8일 이상
      hoursGeneral: 60,         // 일반 사업장: 월 60시간 이상
      incomeThreshold: 2200000  // 월 소득 고시금액 220만원
    },
    /* 건설근로자 퇴직공제 — 건설근로자법 제13조·제14조, 시행규칙 제15조·제18조 */
    retirement: {
      fund2026: 8700,           // 2026.4.1. 이후 입찰공고 공사
      fundBefore: 6500,         // 그 이전 공사(종전 금액)
      paidPart2026: 8200,       // 퇴직공제금
      extraPart2026: 500,       // 부가금
      daysPerMonth: 21,         // 시행규칙 제18조: 납부일수 21일 = 1개월
      monthsRequired: 12        // 법 제14조 제1항 제1호: 납부 월수 12개월(=252일)
    },
    /* 최저임금 — 연도별 비교 기준 */
    minimumWage: { hourly: 10320, daily8: 82560 },
    minimumWageByYear: {
      2026: { hourly: 10320, daily8: 82560 },
      2027: { hourly: 10700, daily8: 85600 }
    }
  };

  /* ── 비율 곱셈은 정수 분수로 ───────────────────────────────────
   * 0.009·0.03595·0.1314 같은 소수는 2진수로 정확히 표현되지 않아
   * 200000 × 0.009 = 1799.9999999999998 처럼 1원이 깎입니다.
   * 그래서 비율을 [분자, 분모] 정수 쌍으로 들고 정수 연산으로 내림합니다.
   * (원 단위 미만 절사 = 지금까지의 계산 방식 그대로) */
  var RATE = {
    incomeTax: [6, 100],        // 원천징수 6%
    taxCredit: [55, 100],       // 근로소득세액공제 55%
    localTax: [1, 10],          // 개인지방소득세 10%
    pension: [475, 10000],      // 국민연금 근로자 4.75%
    health: [3595, 100000],     // 건강보험 근로자 3.595%
    ltc: [1314, 10000],         // 장기요양 건강보험료의 13.14%
    employment: [9, 1000],      // 고용보험 실업급여 근로자 0.9%
    employerStability: [25, 10000] // 고용안정·직업능력개발 0.25%
  };

  /* 연도별 보험료율(정수 분수) — 2027년 1월분부터 국민연금 5.0%·장기요양 13.90% */
  var RATE_BY_YEAR = {
    2026: RATE,
    2027: {
      incomeTax: [6, 100],
      taxCredit: [55, 100],
      localTax: [1, 10],
      pension: [5, 100],          // 국민연금 10%의 절반 = 5.0%
      health: [3595, 100000],     // 건강보험 7.19%의 절반 = 3.595% (동결)
      ltc: [1390, 10000],         // 장기요양 건강보험료의 13.90%
      employment: [10, 1000],     // 고용보험 실업급여 근로자 1.0% (2.0%의 절반) — 대통령령 제37053호
      employerStability: [25, 10000]
    }
  };

  /* amount(정수) × (분자/분모) 를 정확히 계산해 원 미만을 버립니다 */
  function rateFloor(amount, rate) {
    var v = Math.floor(Number(amount) || 0);
    if (v <= 0) return 0;
    return Math.floor(v * rate[0] / rate[1]);
  }

  /* 개인지방소득세 = 소득세의 10%, 10원 미만 절사 */
  function localTaxOf(incomeTax) {
    var v = Math.floor(Number(incomeTax) || 0);
    if (v <= 0) return 0;
    return Math.floor(v * RATE.localTax[0] / RATE.localTax[1] / RULES.tax.localFloor) * RULES.tax.localFloor;
  }

  /* 안내 문구에 쓰는 숫자 표기(1,000 단위 구분) */
  function numText(v) {
    return Math.round(v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ── 하루치 원천징수 (소액부징수 판정 전) ─────────────────────── */
  function dailyTax(dailyWage) {
    var wage = Math.max(0, Math.floor(Number(dailyWage) || 0));
    var deduction = Math.min(RULES.tax.dailyDeduction, wage);
    var base = wage - deduction;
    var grossTax = rateFloor(base, RATE.incomeTax);
    var credit = rateFloor(grossTax, RATE.taxCredit);
    var incomeTax = grossTax - credit;
    var localTax = localTaxOf(incomeTax);
    return {
      wage: wage,
      deduction: deduction,
      base: base,
      grossTax: grossTax,
      credit: credit,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: incomeTax + localTax,
      net: wage - incomeTax - localTax,
      effectiveRate: wage > 0 ? (incomeTax + localTax) / wage : 0
    };
  }

  /* ── 지급 단위 세금 (소액부징수 적용) ─────────────────────────────
   * 국세청 안내: 소액부징수는 1회에 지급하는 금액을 기준으로 판단하며,
   * 여러 날분을 한 번에 지급하면 날별 세액을 더한 합계로 판단합니다.        */
  function paymentTax(dailyWage, daysInPayment) {
    var d = dailyTax(dailyWage);
    var days = Math.max(1, Math.floor(Number(daysInPayment) || 1));
    var sumIncome = d.incomeTax * days;
    var exempt = sumIncome < RULES.tax.smallAmount;
    var incomeTax = exempt ? 0 : sumIncome;
    var localTax = exempt ? 0 : localTaxOf(incomeTax);
    return {
      days: days,
      incomeTax: incomeTax,
      localTax: localTax,
      exempt: exempt,
      perDayIncomeTax: d.incomeTax
    };
  }

  /* ── 월 단위 계산 ────────────────────────────────────────────── */
  function compute(input) {
    input = input || {};
    var dailyWage = Math.max(0, Math.floor(Number(input.wage) || 0));
    var days = Math.max(0, Math.floor(Number(input.days) || 0));
    var longTerm = input.term === 'long';            // 같은 현장 1개월 이상 계속 근로
    var payMode = input.payMode === 'lump' ? 'lump' : 'daily';
    var fundRate = input.fund === 'before' ? RULES.retirement.fundBefore : RULES.retirement.fund2026;
    var year = Number(input.year) === 2027 ? 2027 : 2026;
    var RATE = RATE_BY_YEAR[year];

    var perDay = dailyTax(dailyWage);
    var gross = dailyWage * days;

    /* 원천징수 — 지급 방식에 따라 소액부징수 판정 단위가 달라집니다 */
    var incomeTax;
    var localTax;
    var exemptPayments = 0;
    var payments = payMode === 'lump' ? 1 : days;
    if (payMode === 'lump') {
      var lump = paymentTax(dailyWage, days);
      incomeTax = lump.incomeTax;
      localTax = lump.localTax;
      exemptPayments = lump.exempt && days > 0 ? 1 : 0;
    } else {
      // 매일 1일분씩 지급 → 하루 세액이 1,000원 미만이면 그날은 징수하지 않음
      var dayTax = paymentTax(dailyWage, 1);
      incomeTax = dayTax.incomeTax * days;
      localTax = dayTax.localTax * days;
      exemptPayments = dayTax.exempt && days > 0 ? days : 0;
    }

    /* 고용보험 — 일용근로자도 적용 (2026년 0.9%, 2027년 1.0%) */
    var employment = rateFloor(gross, RATE.employment);

    /* 국민연금·건강보험 — 1개월 미만 고용이면 원칙적으로 공제 없음 */
    var pension = 0;
    var health = 0;
    var ltc = 0;
    var pensionApplied = false;
    var healthApplied = false;
    var notes = [];
    if (longTerm && gross > 0) {
      /* 국민연금: 1개월 이상 계속근로 + (월 8일 이상 또는 월 소득 220만원 이상)
         — 건설공사 사업장은 근로일수·소득 기준, 일반 사업장은 근로시간 기준도 인정 */
      var pensionByDays = days >= RULES.pensionRule.daysBuilding;
      var pensionByIncome = gross >= RULES.pensionRule.incomeThreshold;
      if (pensionByDays || pensionByIncome) {
        pension = rateFloor(gross, RATE.pension);
        pensionApplied = true;
      } else {
        notes.push('국민연금: 1개월 이상 근무했지만 근로일수 ' + RULES.pensionRule.daysBuilding
          + '일(또는 월 소득 ' + numText(RULES.pensionRule.incomeThreshold)
          + '원)에 못 미쳐 이번 달은 공제하지 않습니다.');
      }
      /* 건강보험: 고용기간 1개월 이상 + 월 60시간 이상(8일 이상) 근무 */
      if (days >= 8 || pensionByIncome) {
        health = rateFloor(gross, RATE.health);
        ltc = rateFloor(health, RATE.ltc);
        healthApplied = true;
      } else {
        notes.push('건강보험: 월 8일(60시간) 이상 근무 요건에 못 미쳐 이번 달은 공제하지 않습니다.');
      }
    } else if (gross > 0) {
      notes.push('1개월 미만 고용이라 국민연금·건강보험은 이번 달 공제 대상이 아닙니다(고용보험·산재만 적용).');
    }

    var insuranceTotal = employment + pension + health + ltc;
    var withholding = incomeTax + localTax;
    var totalDeduction = withholding + insuranceTotal;
    var net = gross - totalDeduction;

    /* 퇴직공제 — 사업주가 내는 돈(내 통장에서 빠지지 않음) */
    var fundTotal = fundRate * days;
    var fundPaid = (fundRate === RULES.retirement.fund2026 ? RULES.retirement.paidPart2026 : 0) * days;
    var fundExtra = (fundRate === RULES.retirement.fund2026 ? RULES.retirement.extraPart2026 : 0) * days;
    var monthsToRequirement = days > 0
      ? Math.ceil((RULES.retirement.monthsRequired * RULES.retirement.daysPerMonth) / days)
      : 0;

    /* 사업주가 함께 내는 사회보험 (산재는 업종별이라 표시하지 않음) */
    var employerEmployment = rateFloor(gross, RATE.employment);
    var employerStability = rateFloor(gross, RATE.employerStability);
    var employerTotal = employerEmployment + employerStability + fundTotal;

    var hasInput = dailyWage > 0 && days > 0;
    var taxZero = dailyWage > 0 && dailyWage <= RULES.tax.dailyDeduction;
    var smallExemptDaily = perDay.incomeTax > 0 && perDay.incomeTax < RULES.tax.smallAmount;
    /* 1일 지급 기준 세금이 0원이 되는 일급 상한 (계산으로 확인: 187,000원) */
    var zeroCeiling = 0;
    for (var w = RULES.tax.dailyDeduction; w <= 400000; w += 1000) {
      if (dailyTax(w).incomeTax >= RULES.tax.smallAmount) break;
      zeroCeiling = w;
    }

    return {
      hasInput: hasInput,
      year: year,
      minWageHourly: RULES.minimumWageByYear[year].hourly,
      wage: dailyWage,
      days: days,
      longTerm: longTerm,
      payMode: payMode,
      fundRate: fundRate,
      perDay: perDay,
      payment: {
        mode: payMode,
        count: payments,
        exempt: exemptPayments > 0,
        exemptPayments: exemptPayments,
        incomeTax: incomeTax,
        localTax: localTax,
        total: withholding
      },
      month: {
        gross: gross,
        incomeTax: incomeTax,
        localTax: localTax,
        withholding: withholding,
        employment: employment,
        pension: pension,
        health: health,
        ltc: ltc,
        insuranceTotal: insuranceTotal,
        totalDeduction: totalDeduction,
        net: net,
        deductionRate: gross > 0 ? totalDeduction / gross : 0
      },
      retirement: {
        rate: fundRate,
        total: fundTotal,
        paidPart: fundPaid,
        extraPart: fundExtra,
        days: days,
        monthsToRequirement: monthsToRequirement,
        requirementDays: RULES.retirement.monthsRequired * RULES.retirement.daysPerMonth
      },
      employer: {
        employment: employerEmployment,
        stability: employerStability,
        fund: fundTotal,
        total: employerTotal
      },
      taxZero: taxZero,
      smallExemptDaily: smallExemptDaily,
      zeroCeiling: zeroCeiling,
      pensionApplied: pensionApplied,
      healthApplied: healthApplied,
      notes: notes,
      /* 일당 실수령 — 하루치 세금 + 하루치 고용보험만 반영(연금·건보는 월 단위) */
      dailyNet: dailyWage - perDay.totalTax - rateFloor(dailyWage, RATE.employment)
    };
  }

  function fmtWon(v) {
    var n = Math.round(v || 0);
    var sign = n < 0 ? '-' : '';
    return sign + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  global.DAILYPAY = {
    RULES: RULES,
    RATE: RATE,
    RATE_BY_YEAR: RATE_BY_YEAR,
    rateFloor: rateFloor,
    dailyTax: dailyTax,
    paymentTax: paymentTax,
    compute: compute,
    fmtWon: fmtWon
  };
})(typeof window !== 'undefined' ? window : this);
