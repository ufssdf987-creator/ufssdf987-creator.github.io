/*!
 * calc.js — 2026 알바·투잡 실수령 & N잡 세금 계산 엔진
 * ---------------------------------------------------------------
 * 시급·주 근로시간·연장·야간·휴일 근로로 월 급여와 주휴수당을 계산하고,
 * 3.3% 프리랜서와 4대보험 근로자의 실수령액을 비교합니다.
 * 부업 소득을 더했을 때 5월 종합소득세 추가납부액과 건강보험료도 계산합니다.
 *
 * 기준 확인일: 2026-12-28 (2026·2027년 선택)
 *  - 최저임금: 2026년 시급 10,320원(월 209시간 2,156,880원) → 2027년 시급 10,700원
 *    (월 209시간 2,236,300원, 고용노동부 고시 제2026-60호, 2026.8.5)
 *  - 2027년 1월분부터 4대보험: 국민연금 10%(근로자 5.0%), 건강보험 7.19%(3.595%) 동결,
 *    장기요양 0.9994%(0.4997%, 건강보험료의 13.90%), 고용보험 2.0%(근로자 1.0%) — 대통령령 제37053호(2026-12-31 공포·2027-01-01 시행)
 *  - 원천징수(소득세법 제129조 제1항 제3호, 법률 제22151호, 2026-12-22 공포):
 *    2026년 귀속 사업소득 3.3%(국세 3% + 지방 0.3%)
 *    2027-01-01 지급분부터 인적용역 사업소득 2.2%(국세 2% + 지방 0.2%)
 *    단, 대통령령 예외(의료보건 용역·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원)는 3.3% 유지
 *  - 근로기준법 제55조(주휴수당: 주 15시간 이상, 1주 소정근로일 개근),
 *    제56조(연장·야간·휴일 가산수당), 제60조(연차)
 *  - 근로자퇴직급여 보장법 제8조(퇴직금: 1년 이상, 1개월분 이상)
 *  - 소득세법 제47조·제50조·제55조·제59조·제59조의2, 지방소득세 10%
 *    자녀세액공제(2026년 귀속): 1명 25만·2명 55만·3명 이상 55만+2명 초과 1명당 40만
 *      대상은 기본공제대상 자녀·손자녀 중 9세 이상(2006~2016년생, 2017년생은 부칙으로 제외)
 *    2026.12.2. 통과한 세법개정안은 2027.1.1. 이후분부터 적용되므로 반영하지 않음
 *  - 2026년 4대보험료율: 국민연금 9.5%(근로자 4.75%), 건강보험 7.19%(3.595%),
 *    장기요양 0.9448%(0.4724%), 고용보험 1.8%(0.9%)
 *
 * 모든 결과는 참고용 모의 계산입니다. 실제 급여·세금은 근로계약·사업장 규정·
 * 간이세액표·소득 구간에 따라 달라집니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.AlbaTwoJobCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var RULES = {
    year: 2026,
    verifiedAt: "2026-12-28",
    minWage: 10320,
    monthWeeks: 365 / 7 / 12,      // 4.3452주
    holidayMinWeeklyHours: 15,
    holidayMaxHours: 8,
    overtimeRate: 1.5,
    nightPremium: 0.5,
    holidayRate: 1.5,
    /* 2026년 귀속 사업소득 원천징수: 국세 3% + 지방 0.3% = 3.3% */
    withholding: { income: 0.03, local: 0.003, total: 0.033 },
    /* 2027-01-01 지급분부터 인적용역 사업소득: 국세 2% + 지방 0.2% = 2.2%(법률 제22151호, 2026-12-22 공포).
       단, 의료보건 용역·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원은 3.3% 예외 유지 */
    withholdingByYear: {
      2026: { income: 0.03, local: 0.003, total: 0.033 },
      2027: { income: 0.02, local: 0.002, total: 0.022 }
    },
    severanceMinDays: 365,

    taxBrackets: [
      { upTo: 14000000, rate: 0.06, progressive: 0, label: "1,400만원 이하" },
      { upTo: 50000000, rate: 0.15, progressive: 1260000, label: "1,400만~5,000만원" },
      { upTo: 88000000, rate: 0.24, progressive: 5760000, label: "5,000만~8,800만원" },
      { upTo: 150000000, rate: 0.35, progressive: 15440000, label: "8,800만~1억5,000만원" },
      { upTo: 300000000, rate: 0.38, progressive: 19940000, label: "1억5,000만~3억원" },
      { upTo: 500000000, rate: 0.40, progressive: 25940000, label: "3억~5억원" },
      { upTo: 1000000000, rate: 0.42, progressive: 35940000, label: "5억~10억원" },
      { upTo: Infinity, rate: 0.45, progressive: 65940000, label: "10억원 초과" }
    ],
    localTaxRate: 0.10,

    earnedDeduction: {
      cap: 20000000,
      tiers: [
        { upTo: 5000000, rate: 0.70, base: 0, from: 0 },
        { upTo: 15000000, rate: 0.40, base: 3500000, from: 5000000 },
        { upTo: 45000000, rate: 0.15, base: 7500000, from: 15000000 },
        { upTo: 100000000, rate: 0.05, base: 12000000, from: 45000000 },
        { upTo: Infinity, rate: 0.02, base: 14750000, from: 100000000 }
      ]
    },
    basicDeduction: 1500000,
    standardCredit: 130000,
    laborCredit: { threshold: 1300000, rateLow: 0.55, baseHigh: 715000, rateHigh: 0.30 },
    /* 소득세법 제59조의2 — 2026년 귀속 (9세 이상, 2017년생 제외) */
    childTaxCredit: { first: 250000, second: 550000, extra: 400000, minAge: 9, fromBirthYear: 2006, toBirthYear: 2016 },

    social: {
      npsRate: 0.0475,
      npsMonthlyCap: 6590000,
      npsMonthlyFloor: 410000,
      healthRate: 0.03595,
      ltcRate: 0.004724,
      employmentRate: 0.009
    },
    /* 연도별 최저임금 — 확정 고시만 넣습니다 */
    minWageByYear: {
      2026: 10320,
      2027: 10700
    },
    /* 연도별 4대보험 근로자 부담률 — 2027년 1월분부터 국민연금 10%·장기요양 0.9994% */
    socialByYear: {
      2026: { npsRate: 0.0475, npsMonthlyCap: 6590000, npsMonthlyFloor: 410000, healthRate: 0.03595, ltcRate: 0.004724, employmentRate: 0.009 },
      2027: { npsRate: 0.05, npsMonthlyCap: 6590000, npsMonthlyFloor: 410000, healthRate: 0.03595, ltcRate: 0.004997, employmentRate: 0.010 }
    },
    /* 직장가입자 보수외소득 연 2,000만원 초과 시 추가 건강보험료 (총 요율 — 연도별) */
    sideIncomeThreshold: 20000000,
    healthRateTotal: 0.0719,
    ltcRateTotal: 0.009448,
    healthRateTotalByYear: { 2026: 0.0719, 2027: 0.0719 },
    ltcRateTotalByYear: { 2026: 0.009448, 2027: 0.009994 },
    /* 단순경비율 — 940306 1인미디어콘텐츠창작자·940909 컴퓨터프로그래머, 국세청 고시 제2026-14호(2025년 귀속) 64.1% / 초과 49.7% */
    simpleExpense: { basic: 0.641, excess: 0.497, revenueThreshold: 40000000, eligibilityThreshold: 36000000 }
  };

  function yearOf(v) { return Number(v) === 2027 ? 2027 : 2026; }

  /* 연도별 원천징수율 — 2027년 지급분부터 인적용역 2.2%, 예외 업종(의료보건·보험모집인·방문판매·음료품 계약배달)은 3.3% */
  function withholdingOf(year, exception) {
    if (Number(year) === 2027 && !exception) return RULES.withholdingByYear[2027];
    return RULES.withholding;
  }

  function floorTo(n, unit) { return isFinite(n) ? Math.floor((n + 1e-6) / unit) * unit : 0; }
  function commaNum(n) { return String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }
  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v == null ? 0 : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }

  function earnedDeduction(gross) {
    var g = Math.max(0, num(gross));
    if (g <= 0) return 0;
    var d = 0;
    for (var i = 0; i < RULES.earnedDeduction.tiers.length; i++) {
      var t = RULES.earnedDeduction.tiers[i];
      if (g <= t.upTo) { d = t.base + (g - t.from) * t.rate; break; }
    }
    return Math.min(d, RULES.earnedDeduction.cap, g);
  }

  function applyBrackets(taxBase) {
    var b = Math.max(0, floorTo(num(taxBase), 1000));
    var list = RULES.taxBrackets;
    var row = list[list.length - 1];
    for (var i = 0; i < list.length; i++) {
      if (b <= list[i].upTo) { row = list[i]; break; }
    }
    return { taxBase: b, rate: row.rate, ratePercent: row.rate * 100, label: row.label, tax: Math.max(0, floorTo(b * row.rate - row.progressive, 10)) };
  }

  function laborTaxCredit(tax, gross) {
    var t = Math.max(0, num(tax));
    if (t <= 0) return 0;
    var calc = t <= RULES.laborCredit.threshold
      ? t * RULES.laborCredit.rateLow
      : RULES.laborCredit.baseHigh + (t - RULES.laborCredit.threshold) * RULES.laborCredit.rateHigh;
    var g = Math.max(0, num(gross));
    var limit;
    if (g <= 33000000) limit = 740000;
    else if (g <= 70000000) limit = Math.max(740000 - (g - 33000000) * 0.008, 660000);
    else if (g <= 120000000) limit = Math.max(660000 - (g - 70000000) * 0.5, 500000);
    else limit = Math.max(500000 - (g - 120000000) * 0.5, 200000);
    return floorTo(Math.min(calc, limit), 10);
  }

  function childTaxCredit(children) {
    var n = Math.max(0, Math.floor(num(children)));
    if (n <= 0) return 0;
    if (n === 1) return RULES.childTaxCredit.first;
    if (n === 2) return RULES.childTaxCredit.second;
    return RULES.childTaxCredit.second + (n - 2) * RULES.childTaxCredit.extra;
  }

  function employeeSocialMonthly(monthlyTaxable, year) {
    var m = Math.max(0, num(monthlyTaxable));
    var S = RULES.socialByYear[yearOf(year)] || RULES.social;
    if (m <= 0) return { nps: 0, health: 0, ltc: 0, employment: 0, total: 0, year: yearOf(year) };
    var npsBase = clamp(m, S.npsMonthlyFloor, S.npsMonthlyCap);
    var nps = floorTo(npsBase * S.npsRate, 10);
    var health = floorTo(m * S.healthRate, 10);
    var ltc = floorTo(m * S.ltcRate, 1);
    var employment = floorTo(m * S.employmentRate, 10);
    return { nps: nps, health: health, ltc: ltc, employment: employment, total: nps + health + ltc + employment, year: yearOf(year) };
  }

  /* ── 1. 알바 급여 ───────────────────────────────────────── */
  /**
   * input = { hourly, weeklyHours, workDays, overtime, night, holiday, dependents, children(9세 이상 자녀 수) }
   *  - overtime/night/holiday: 월 시간
   */
  function albaPay(input) {
    input = input || {};
    var year = yearOf(input.year);
    var minWage = RULES.minWageByYear[year];
    var hourly = Math.max(0, num(input.hourly));
    var weeklyHours = clamp(num(input.weeklyHours), 0, 80);
    var workDays = clamp(Math.floor(num(input.workDays) || 5), 1, 7);
    var overtime = Math.max(0, num(input.overtime));
    var night = Math.max(0, num(input.night));
    var holiday = Math.max(0, num(input.holiday));

    var holidayHours = weeklyHours >= RULES.holidayMinWeeklyHours
      ? Math.min(RULES.holidayMaxHours, weeklyHours / 40 * RULES.holidayMaxHours)
      : 0;
    var weeklyPaidHours = weeklyHours + holidayHours;

    var base = hourly * weeklyHours * RULES.monthWeeks;
    var holidayPay = hourly * holidayHours * RULES.monthWeeks;
    var overtimePay = hourly * RULES.overtimeRate * overtime;
    var nightPay = hourly * RULES.nightPremium * night;
    var holidayWorkPay = hourly * RULES.holidayRate * holiday;
    var monthlyGross = base + holidayPay + overtimePay + nightPay + holidayWorkPay;
    var monthlyHours = weeklyPaidHours * RULES.monthWeeks + overtime + night + holiday;

    return {
      hourly: hourly,
      weeklyHours: weeklyHours,
      workDays: workDays,
      holidayEligible: weeklyHours >= RULES.holidayMinWeeklyHours,
      holidayHours: holidayHours,
      weeklyPaidHours: weeklyPaidHours,
      monthlyHours: monthlyHours,
      base: base,
      holidayPay: holidayPay,
      overtimePay: overtimePay,
      nightPay: nightPay,
      holidayWorkPay: holidayWorkPay,
      monthlyGross: monthlyGross,
      hourlyEffective: monthlyHours > 0 ? monthlyGross / monthlyHours : hourly,
      annualGross: monthlyGross * 12,
      year: year,
      minWage: minWage,
      isMinWage: hourly > 0 && hourly < minWage,
      minWageGap: Math.max(0, minWage - hourly)
    };
  }

  /* ── 2. 실수령 비교 (프리랜서 원천징수 vs 4대보험 근로자) ──── */
  function albaNet(input) {
    input = input || {};
    var year = yearOf(input.year);
    var pay = albaPay(input);
    var dependents = clamp(Math.floor(num(input.dependents)), 0, 10);
    var children = clamp(Math.floor(num(input.children)), 0, 10);
    var exception = !!input.withholdingException;
    var W = withholdingOf(year, exception);

    var freelanceTax = floorTo(pay.monthlyGross * W.total, 10);
    var freelanceNet = pay.monthlyGross - freelanceTax;

    var social = employeeSocialMonthly(pay.monthlyGross, year);
    var annualTaxable = pay.monthlyGross * 12;
    var earned = earnedDeduction(annualTaxable);
    var basic = (1 + dependents) * RULES.basicDeduction;
    var taxBase = Math.max(0, annualTaxable - earned - basic - social.total * 12);
    var bracket = applyBrackets(taxBase);
    var credit = laborTaxCredit(bracket.tax, annualTaxable) + childTaxCredit(children) + RULES.standardCredit;
    var determined = Math.max(0, bracket.tax - credit);
    var localTax = floorTo(determined * RULES.localTaxRate, 10);
    var annualTax = determined + localTax;
    var employeeTaxMonthly = floorTo(annualTax / 12, 10);
    var employeeNet = pay.monthlyGross - social.total - employeeTaxMonthly;

    return {
      pay: pay,
      freelance: {
        tax: freelanceTax, net: freelanceNet, annualNet: freelanceNet * 12, annualTax: freelanceTax * 12,
        rate: W.total, nationalRate: W.income, localRate: W.local, exception: year === 2027 && exception
      },
      employee: {
        social: social,
        taxMonthly: employeeTaxMonthly,
        annualTax: annualTax,
        determined: determined,
        bracket: bracket,
        net: employeeNet,
        annualNet: employeeNet * 12
      },
      diffMonthly: employeeNet - freelanceNet,
      diffAnnual: (employeeNet - freelanceNet) * 12,
      severancePerYear: pay.monthlyGross,
      severanceNote: pay.monthlyGross
    };
  }

  /* ── 3. 부업(투잡) 종합소득세 정산 ─────────────────────── */
  /**
   * input = { dayGross, sideMonthly, sideMonths, expenseRate(0~1), dependents, children, dayWithheld, year, withholdingException,
   *           expenseMode('zero'|'custom'|'simple'|'standard'), customUnit('won'|'pct'), expenseAmount(원), standardRatePct(%), majorExpense(원) }
   *  expenseMode 가 없으면 예전처럼 expenseRate(0~1)만으로 계산합니다(하위 호환).
   */
  function sideTax(input) {
    input = input || {};
    var year = yearOf(input.year);
    var dayGross = Math.max(0, num(input.dayGross));
    var sideMonthly = Math.max(0, num(input.sideMonthly));
    var sideMonths = clamp(num(input.sideMonths) || 12, 0, 12);
    var expenseRate = clamp(num(input.expenseRate), 0, 1);
    var dependents = clamp(Math.floor(num(input.dependents)), 0, 10);
    var children = clamp(Math.floor(num(input.children)), 0, 10);
    var exception = !!input.withholdingException;
    var W = withholdingOf(year, exception);

    var sideRevenue = sideMonthly * sideMonths;
    var expMode = (input.expenseMode === 'zero' || input.expenseMode === 'custom' || input.expenseMode === 'simple' || input.expenseMode === 'standard') ? input.expenseMode : null;
    var expense, sideIncome, expenseNote, expenseTag;
    if (expMode) {
      var SE = RULES.simpleExpense;
      var base = Math.min(sideRevenue, SE.revenueThreshold);
      var over = Math.max(0, sideRevenue - SE.revenueThreshold);
      if (expMode === 'zero') {
        expense = 0;
        expenseTag = '직접 입력 · 번 돈 그대로';
        expenseNote = '0원 (' + expenseTag + ')';
      } else if (expMode === 'simple') {
        expense = base * SE.basic + over * SE.excess;
        var eff = sideRevenue > 0 ? Math.round((expense / sideRevenue) * 1000) / 10 : 0;
        expenseTag = '단순경비율 ' + eff + '% · 작년 3,600만 미만 조건';
        expenseNote = expenseTag;
      } else if (expMode === 'standard') {
        var stdPct = clamp(num(input.standardRatePct), 0, 98);
        var major = Math.max(0, num(input.majorExpense));
        expense = major + sideRevenue * stdPct / 100;
        expenseTag = '기준경비율 ' + (Math.round(stdPct * 100) / 100) + '%' + (major > 0 ? ' + 주요경비 ' + commaNum(major) + '원' : '') + ' · 작년 3,600만 이상';
        expenseNote = expenseTag;
      } else {
        if (input.customUnit === 'pct') {
          expense = sideRevenue * expenseRate;
          var cPct = Math.round(expenseRate * 10000) / 100;
          expenseTag = cPct + '% · 직접 입력';
          expenseNote = cPct + '% · ' + commaNum(Math.min(expense, sideRevenue)) + '원 (직접 입력)';
        } else {
          expense = Math.max(0, num(input.expenseAmount));
          expenseTag = '직접 입력';
          expenseNote = commaNum(Math.min(expense, sideRevenue)) + '원 (직접 입력)';
        }
      }
      expense = Math.min(Math.max(0, expense), sideRevenue);
      sideIncome = sideRevenue - expense;
    } else {
      expense = sideRevenue * expenseRate;
      sideIncome = sideRevenue * (1 - expenseRate);
      expenseNote = Math.round(expenseRate * 100) + '%';
      expenseTag = expenseNote;
    }
    var sideWithheld = floorTo(sideRevenue * W.total, 10);

    var laborIncome = Math.max(0, dayGross - earnedDeduction(dayGross));
    var socialAnnual = dayGross > 0 ? employeeSocialMonthly(dayGross / 12, year).total * 12 : 0;
    var basic = (1 + dependents) * RULES.basicDeduction;

    var taxBase = Math.max(0, laborIncome + sideIncome - basic - socialAnnual);
    var bracket = applyBrackets(taxBase);
    var credit = (dayGross > 0 ? laborTaxCredit(bracket.tax, dayGross) : 0) + childTaxCredit(children) + RULES.standardCredit;
    var determined = Math.max(0, bracket.tax - credit);
    var localTax = floorTo(determined * RULES.localTaxRate, 10);
    var totalTax = determined + localTax;

    var dayWithheld = input.dayWithheld === undefined || input.dayWithheld === null || num(input.dayWithheld) <= 0
      ? (dayGross > 0 ? estimateDayWithholding(dayGross, dependents, children, year) : 0)
      : Math.max(0, num(input.dayWithheld));
    var dayWithheldEstimated = !(num(input.dayWithheld) > 0);

    var prepaid = dayWithheld + sideWithheld;
    var settle = totalTax - prepaid;

    /* 건강보험료: 직장가입자 보수외소득 2,000만원 초과분의 7.19%(+장기요양 — 2027년 0.9994%) */
    var extraBase = Math.max(0, sideIncome - RULES.sideIncomeThreshold);
    var healthTotalRate = RULES.healthRateTotalByYear[year];
    var ltcTotalRate = RULES.ltcRateTotalByYear[year];
    var healthExtra = floorTo(extraBase / 12 * healthTotalRate, 10) * 12;
    var ltcExtra = floorTo(extraBase / 12 * ltcTotalRate, 1) * 12;

    var marginal = sideIncome > 0 ? Math.max(0, totalTax - withoutSide(input, dayGross, dependents, children, year)) : 0;

    return {
      sideRevenue: sideRevenue,
      sideIncome: sideIncome,
      expense: expense,
      expenseRateEffective: sideRevenue > 0 ? expense / sideRevenue : 0,
      expenseMode: expMode || 'pct',
      expenseNote: expenseNote,
      expenseTag: expenseTag,
      over36M: sideRevenue > RULES.simpleExpense.eligibilityThreshold,
      sideWithheld: sideWithheld,
      withholdingRate: W.total,
      withholdingNationalRate: W.income,
      withholdingLocalRate: W.local,
      withholdingException: year === 2027 && exception,
      laborIncome: laborIncome,
      socialAnnual: socialAnnual,
      basic: basic,
      taxBase: bracket.taxBase,
      ratePercent: bracket.ratePercent,
      bracketLabel: bracket.label,
      calculatedTax: bracket.tax,
      credit: credit,
      determined: determined,
      localTax: localTax,
      totalTax: totalTax,
      dayWithheld: dayWithheld,
      dayWithheldEstimated: dayWithheldEstimated,
      prepaid: prepaid,
      settle: settle,
      healthExtra: healthExtra,
      ltcExtra: ltcExtra,
      healthTotalExtra: healthExtra + ltcExtra,
      dependentRisk: sideIncome > RULES.sideIncomeThreshold,
      marginalTax: marginal,
      sideEffectiveRate: sideRevenue > 0 ? (sideWithheld + Math.max(0, settle)) / sideRevenue : 0,
      year: year
    };
  }

  /* 부업이 없을 때의 총세액 — 한계세율 계산용 */
  function withoutSide(input, dayGross, dependents, children, year) {
    var laborIncome = Math.max(0, dayGross - earnedDeduction(dayGross));
    var socialAnnual = dayGross > 0 ? employeeSocialMonthly(dayGross / 12, year).total * 12 : 0;
    var basic = (1 + dependents) * RULES.basicDeduction;
    var taxBase = Math.max(0, laborIncome - basic - socialAnnual);
    var bracket = applyBrackets(taxBase);
    var credit = (dayGross > 0 ? laborTaxCredit(bracket.tax, dayGross) : 0) + childTaxCredit(children) + RULES.standardCredit;
    var determined = Math.max(0, bracket.tax - credit);
    return determined + floorTo(determined * RULES.localTaxRate, 10);
  }

  function estimateDayWithholding(dayGross, dependents, children, year) {
    var laborIncome = Math.max(0, dayGross - earnedDeduction(dayGross));
    var socialAnnual = employeeSocialMonthly(dayGross / 12, year).total * 12;
    var basic = (1 + clamp(Math.floor(num(dependents)), 0, 10)) * RULES.basicDeduction;
    var taxBase = Math.max(0, laborIncome - basic - socialAnnual);
    var bracket = applyBrackets(taxBase);
    var credit = laborTaxCredit(bracket.tax, dayGross) + childTaxCredit(children) + RULES.standardCredit;
    var determined = Math.max(0, bracket.tax - credit);
    return determined + floorTo(determined * RULES.localTaxRate, 10);
  }

  /* ── 4. 주휴수당 단독 계산 ─────────────────────────────── */
  function holidayPay(hourly, weeklyHours) {
    var h = Math.max(0, num(hourly));
    var w = clamp(num(weeklyHours), 0, 80);
    if (w < RULES.holidayMinWeeklyHours) {
      return { eligible: false, hours: 0, weekly: 0, monthly: 0, reason: "주 15시간 미만은 주휴수당이 없습니다." };
    }
    var hours = Math.min(RULES.holidayMaxHours, w / 40 * RULES.holidayMaxHours);
    return {
      eligible: true,
      hours: hours,
      weekly: h * hours,
      monthly: h * hours * RULES.monthWeeks,
      reason: "주 15시간 이상 · 소정근로일 개근 시 지급"
    };
  }

  return {
    RULES: RULES,
    yearOf: yearOf,
    withholdingOf: withholdingOf,
    earnedDeduction: earnedDeduction,
    applyBrackets: applyBrackets,
    laborTaxCredit: laborTaxCredit,
    childTaxCredit: childTaxCredit,
    employeeSocialMonthly: employeeSocialMonthly,
    albaPay: albaPay,
    albaNet: albaNet,
    sideTax: sideTax,
    holidayPay: holidayPay,
    estimateDayWithholding: estimateDayWithholding
  };
});
