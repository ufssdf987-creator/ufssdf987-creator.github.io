/*!
 * OT — 2026년 주휴·연장·야간·휴일수당·실수령액 계산 엔진
 * ---------------------------------------------------------------
 * DOM에 의존하지 않아 브라우저(app.js)와 테스트(QuickJS)가 같은 코드를 씁니다.
 *
 * 기준 확인일: 2026-12-28
 *  - 최저임금: 고용노동부 고시 제2025-47호 — 2026.1.1.~12.31. 시간급 10,320원
 *      월 환산 2,156,880원(주 40시간, 유급주휴 8시간 포함 · 월 209시간)
 *  - 주휴수당: 근로기준법 제18조 제3항·제55조, 시행령 제30조·별표 2
 *      4주 평균 1주 소정근로시간 15시간 이상 + 그 주 소정근로일 개근 → 1일분 유급휴일
 *      주휴시간 = min(8, 주 소정근로시간 ÷ 40 × 8)   (시행령 별표2 = 주40시간 비례)
 *      대법원 2025.8.14. 선고 2022다291153: 소정근로일이 5일 미만이면 5일로 나눈 방식도 타당
 *        → 주 5일제 사업장에서는 위 40시간 비례식과 같은 값
 *      40시간을 넘는 소정근로시간은 주휴시간을 늘리지 않음(8시간 상한)
 *      주휴수당은 최저임금 산입 범위에서 제외(최저임금법 제6조, 시행령 제5조의2)
 *  - 가산수당: 근로기준법 제56조 (상시 5명 이상 사업장)
 *      연장근로 50% 이상, 야간근로(22:00~06:00) 50% 이상
 *      휴일근로 8시간 이내 50% 이상, 8시간 초과 100% 이상
 *      같은 시간이 야간이면서 연장·휴일이면 가산은 각각 더함(1.5 + 0.5 = 2.0배)
 *      상시 4명 이하 사업장은 시행령 별표 1에 제56조가 없어 법정 가산 의무가 없음
 *  - 4대보험 근로자 부담(2026): 국민연금 9.5%(4.75%) · 건강보험 7.19%(3.595%)
 *      · 장기요양 0.9448%(건강보험료의 13.14%) · 고용보험 실업급여 1.8%(0.9%)
 *      국민연금 기준소득월액 41만~659만원(2026.7.1.~2027.6.30.)
 *  - 소득세: 소득세법 제47조(근로소득공제)·제50조(기본공제)·제51조의3·제52조(보험료공제)
 *      ·제55조(기본세율)·제59조(근로소득세액공제)·제59조의2(자녀세액공제), 지방소득세 10%
 *      자녀세액공제(2026년 귀속): 1명 25만·2명 55만·3명 이상 55만+2명 초과 1명당 40만
 *        대상은 기본공제대상 자녀·손자녀 중 9세 이상(2006~2016년생, 2017년생은 부칙으로 제외)
 *      2026.12.2. 통과한 세법개정안은 2027.1.1. 이후분부터 적용되므로 이 계산에는 반영하지 않음
 *  - 3.3%: 사업소득 원천징수(소득세 3% + 지방소득세 0.3%) — 2026년 귀속
 *  - 2027-01-01 지급분부터 인적용역 사업소득 원천징수 2.2%(국세 2% + 지방 0.2%) — 법률 제22151호(2026-12-22 공포).
 *    단, 대통령령 예외(의료보건 용역·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원)는 3.3% 유지
 *
 * 모든 결과는 참고용 모의 계산입니다. 실제 금액은 근로계약·회사 급여 규정·세무 처리로 정해집니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.OTCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ────────────────────────────────────────────────────────────
   * 0. 기준값
   * ──────────────────────────────────────────────────────────── */
  var RULES = {
    year: 2026,
    verifiedAt: "2026-12-28",

    minWage: 10320,
    minWageMonthlyHours: 209,
    minWageMonthly: 2156880,
    minWageDaily8: 82560,
    probationMinWage: 9288,

    /* 연도별 최저임금·수습 감액액 — 확정 고시만 넣습니다 */
    byYear: {
      2026: { minWage: 10320, monthly: 2156880, daily8: 82560, probation: 9288 },
      2027: { minWage: 10700, monthly: 2236300, daily8: 85600, probation: 9630 }
    },

    weekly: {
      thresholdHours: 15,        // 4주 평균 1주 소정근로시간
      fullWeekHours: 40,
      holidayHoursFullWeek: 8,   // 주휴시간 상한
      weeksPerMonth: 365 / 12 / 7  // 1년 평균 주 수 = 4.345238…주 (365일 ÷ 12개월 ÷ 7일)
    },

    premium: {
      overtime: 0.5,
      night: 0.5,
      holiday: 0.5,
      holidayOver8: 1.0
    },

    nightWindow: { startHour: 22, endHour: 6 },

    deduction: {
      freelanceRate: 0.033,      // 2026년 귀속 소득세 3% + 지방소득세 0.3%
      /* 2027-01-01 지급분부터 인적용역 2.2%(국세 2%+지방 0.2%) — 법률 제22151호. 예외 업종(의료보건·보험모집인·
         방문판매·후원방문판매원·음료품 계약배달 판매원)은 3.3% 유지 → withholdingException=true */
      freelanceRateByYear: { 2026: 0.033, 2027: 0.022 },
      freelanceNationalByYear: { 2026: 0.03, 2027: 0.02 },
      freelanceLocalByYear: { 2026: 0.003, 2027: 0.002 }
    },

    social: {
      npsRate: 0.0475,
      npsMonthlyCap: 6590000,
      npsMonthlyFloor: 410000,
      healthRate: 0.03595,
      ltcRate: 0.004724,
      employmentRate: 0.009,
      minMonthlyHours: 60        // 월 60시간 미만(초단시간)은 가입 대상 아님
    },

    /* 연도별 4대보험 근로자 부담률 (2027년 1월분부터 국민연금 10%·장기요양 0.9994%·고용보험 1.0%, 대통령령 제37053호) */
    socialByYear: {
      2026: { npsRate: 0.0475, healthRate: 0.03595, ltcRate: 0.004724, employmentRate: 0.009 },
      2027: { npsRate: 0.05, healthRate: 0.03595, ltcRate: 0.004997, employmentRate: 0.010 }
    },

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
    basicDeductionPerPerson: 1500000,
    laborCredit: { threshold: 1300000, rateLow: 0.55, baseHigh: 715000, rateHigh: 0.30 },
    /* 소득세법 제59조의2 — 2026년 귀속 (1명 25만·2명 55만·3명 이상 55만+2명 초과 1명당 40만, 9세 이상) */
    childTaxCredit: { first: 250000, second: 550000, extra: 400000, minAge: 9, fromBirthYear: 2006, toBirthYear: 2016 }
  };

  var LIMITS = {
    wage: { min: 0, max: 1000000 },
    hoursPerDay: { min: 0, max: 24 },
    daysPerWeek: { min: 0, max: 7 },
    extraHours: { min: 0, max: 168 },
    dependents: { min: 0, max: 20 },
    children: { min: 0, max: 20 }
  };

  var DEDUCTION_LABEL = {
    none: "공제 없음",
    freelance: "3.3%",
    social: "4대보험"
  };

  var SIZE_LABEL = {
    over5: "5인 이상",
    under5: "5인 미만"
  };

  /* ────────────────────────────────────────────────────────────
   * 1. 숫자 도우미
   * ──────────────────────────────────────────────────────────── */
  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }
  function floorTo(n, unit) {
    if (!isFinite(n)) return 0;
    var eps = 1e-6;
    return Math.floor((n + eps) / unit) * unit;
  }
  function round0(n) {
    if (!isFinite(n)) return 0;
    return Math.round(n);
  }
  function round2(n) {
    if (!isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  }
  /** 0.0475 → "4.75" · 0.05 → "5" (요율을 % 표시 문자열로) */
  function ratePct(rate) {
    return String(Math.round(num(rate) * 1000000) / 10000);
  }
  function comma(n) {
    var v = Math.round(num(n));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function won(n) { return comma(n) + "원"; }
  /** 2,156,880 → 215만 6,880원 / 82,560 → 8만 2,560원 */
  function shortWon(v) {
    var n = Math.round(Math.abs(num(v)));
    var sign = num(v) < 0 ? "-" : "";
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var manRest = Math.round((n % 100000000) / 10000);
      return manRest === 0 ? sign + eok + "억원" : sign + eok + "억 " + comma(manRest) + "만원";
    }
    if (n >= 10000) {
      var man = Math.floor(n / 10000);
      var rest = n % 10000;
      return rest === 0 ? sign + comma(man) + "만원" : sign + comma(man) + "만 " + comma(rest) + "원";
    }
    return sign + comma(n) + "원";
  }

  /* ────────────────────────────────────────────────────────────
   * 2. 주휴수당
   * ──────────────────────────────────────────────────────────── */
  /** 주휴시간: 주 소정근로시간 ÷ 40 × 8, 최대 8시간 */
  function holidayHoursOf(weeklyScheduledHours, opts) {
    opts = opts || {};
    var h = Math.max(0, num(weeklyScheduledHours));
    var threshold = opts.threshold == null ? RULES.weekly.thresholdHours : num(opts.threshold);
    if (h < threshold) return 0;
    var hours = h / RULES.weekly.fullWeekHours * RULES.weekly.holidayHoursFullWeek;
    return round2(Math.min(RULES.weekly.holidayHoursFullWeek, hours));
  }

  /**
   * 주휴 자격 판정 (개근은 입력값)
   *  - 4주 평균 1주 소정근로시간 15시간 이상
   *  - 그 주 소정근로일 개근
   */
  function holidayEligibility(weeklyScheduledHours, attended) {
    var h = Math.max(0, num(weeklyScheduledHours));
    var enough = h >= RULES.weekly.thresholdHours;
    var present = attended !== false;
    return {
      hours: h,
      threshold: RULES.weekly.thresholdHours,
      enoughHours: enough,
      attended: present,
      eligible: enough && present
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 3. 4대보험·소득세
   * ──────────────────────────────────────────────────────────── */
  function wageCfg(year) {
    return RULES.byYear[Number(year) === 2027 ? 2027 : 2026];
  }

  function employeeSocial(monthlyTaxable, year) {
    var S = RULES.socialByYear[Number(year) === 2027 ? 2027 : 2026] || RULES.social;
    var m = Math.max(0, num(monthlyTaxable));
    if (m <= 0) {
      return { nps: 0, health: 0, ltc: 0, employment: 0, total: 0, npsBase: 0, base: 0 };
    }
    var npsBase = clamp(m, RULES.social.npsMonthlyFloor, RULES.social.npsMonthlyCap);
    var nps = floorTo(npsBase * S.npsRate, 10);
    var health = floorTo(m * S.healthRate, 10);
    var ltc = floorTo(m * S.ltcRate, 1);
    var employment = floorTo(m * S.employmentRate, 10);
    return {
      nps: nps,
      health: health,
      ltc: ltc,
      employment: employment,
      total: nps + health + ltc + employment,
      npsBase: npsBase,
      base: m
    };
  }

  function earnedDeductionAmount(gross) {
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
    var tax = Math.max(0, floorTo(b * row.rate - row.progressive, 10));
    return { taxBase: b, ratePercent: row.rate * 100, label: row.label, tax: tax };
  }

  function laborTaxCredit(taxOnLabor, gross) {
    var t = Math.max(0, taxOnLabor);
    if (t <= 0) return 0;
    var calculated = t <= RULES.laborCredit.threshold
      ? t * RULES.laborCredit.rateLow
      : RULES.laborCredit.baseHigh + (t - RULES.laborCredit.threshold) * RULES.laborCredit.rateHigh;
    var g = Math.max(0, num(gross));
    var limit;
    if (g <= 33000000) limit = 740000;
    else if (g <= 70000000) limit = Math.max(740000 - (g - 33000000) * 0.008, 660000);
    else if (g <= 120000000) limit = Math.max(660000 - (g - 70000000) * 0.5, 500000);
    else limit = Math.max(500000 - (g - 120000000) * 0.5, 200000);
    return floorTo(Math.min(calculated, limit), 10);
  }

  function childTaxCredit(children) {
    var n = Math.max(0, Math.floor(num(children)));
    if (n <= 0) return 0;
    if (n === 1) return RULES.childTaxCredit.first;
    if (n === 2) return RULES.childTaxCredit.second;
    return RULES.childTaxCredit.second + (n - 2) * RULES.childTaxCredit.extra;
  }

  /**
   * 월 급여(세전)를 연소득으로 환산해 근로소득세를 추정합니다.
   * 회사가 떼는 세금은 국세청 근로소득 간이세액표를 쓰므로 몇만 원 차이가 날 수 있습니다.
   */
  function incomeTaxOf(monthlyGross, dependents, children, monthlySocialTotal) {
    var monthly = Math.max(0, num(monthlyGross));
    var annual = monthly * 12;
    var socialAnnual = Math.max(0, num(monthlySocialTotal)) * 12;

    var earnedDed = earnedDeductionAmount(annual);
    var basicDed = (1 + clamp(Math.floor(num(dependents)), 0, LIMITS.dependents.max)) * RULES.basicDeductionPerPerson;
    var taxBaseRaw = Math.max(0, annual - earnedDed - basicDed - socialAnnual);
    var brackets = applyBrackets(taxBaseRaw);
    var credit = laborTaxCredit(brackets.tax, annual);
    var childCredit = childTaxCredit(children);
    var creditTotal = credit + childCredit;
    var determined = Math.max(0, brackets.tax - creditTotal);
    var local = floorTo(determined * RULES.localTaxRate, 10);

    return {
      annual: annual,
      earnedDeduction: earnedDed,
      basicDeduction: basicDed,
      insuranceDeduction: socialAnnual,
      taxBase: brackets.taxBase,
      bracketLabel: brackets.label,
      ratePercent: brackets.ratePercent,
      calculatedTax: brackets.tax,
      laborCredit: credit,
      childCredit: childCredit,
      determined: determined,
      local: local,
      incomeMonthly: floorTo(determined / 12, 10),
      localMonthly: floorTo(local / 12, 10),
      totalMonthly: floorTo(determined / 12, 10) + floorTo(local / 12, 10)
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 4. 본 계산
   * ──────────────────────────────────────────────────────────── */
  /**
   * input = {
   *   hourlyWage: 시급(원)
   *   hoursPerDay: 1일 소정근로시간
   *   daysPerWeek: 주 소정근로일수
   *   businessSize: 'over5' | 'under5'
   *   overtimeHours: 주 연장근로시간(소정 외)
   *   nightHours: 주 야간근로시간(22~06시, 연장·휴일과 겹쳐도 입력)
   *   holidayHours: 주 휴일근로시간
   *   attended: 이번 주 소정근로일 개근 여부
   *   deduction: 'none' | 'freelance' | 'social'
   *   dependents: 부양가족 수(본인 제외) / children: 9세 이상 자녀 수(자녀세액공제, 2006~2016년생)
   * }
   */
  function calc(input) {
    input = input || {};
    var year = Number(input.year) === 2027 ? 2027 : 2026;
    var W = wageCfg(year);

    var wage = clamp(num(input.hourlyWage), LIMITS.wage.min, LIMITS.wage.max);
    var hoursPerDay = clamp(num(input.hoursPerDay), LIMITS.hoursPerDay.min, LIMITS.hoursPerDay.max);
    var daysPerWeek = clamp(Math.round(num(input.daysPerWeek)), LIMITS.daysPerWeek.min, LIMITS.daysPerWeek.max);
    var businessSize = input.businessSize === "under5" ? "under5" : "over5";
    var over5 = businessSize === "over5";
    var overtimeHours = clamp(num(input.overtimeHours), LIMITS.extraHours.min, LIMITS.extraHours.max);
    var nightHours = clamp(num(input.nightHours), LIMITS.extraHours.min, LIMITS.extraHours.max);
    var holidayHours = clamp(num(input.holidayHours), LIMITS.extraHours.min, LIMITS.extraHours.max);
    var attended = input.attended !== false;
    var deduction = DEDUCTION_LABEL[input.deduction] ? input.deduction : "social";
    var dependents = clamp(Math.floor(num(input.dependents)), LIMITS.dependents.min, LIMITS.dependents.max);
    var children = clamp(Math.floor(num(input.children)), LIMITS.children.min, LIMITS.children.max);

    /* 소정근로·기본급 */
    var weeklyScheduled = round2(hoursPerDay * daysPerWeek);
    var basePay = round0(weeklyScheduled * wage);

    /* 주휴수당 */
    var eligibility = holidayEligibility(weeklyScheduled, attended);
    var holidayHoursValue = eligibility.eligible ? holidayHoursOf(weeklyScheduled) : 0;
    var holidayPay = round0(holidayHoursValue * wage);

    /* 연장·야간·휴일 */
    var overtimePremium = over5 ? RULES.premium.overtime : 0;
    var overtimePay = round0(overtimeHours * wage * (1 + overtimePremium));

    var nightPremium = over5 ? RULES.premium.night : 0;
    var nightPay = round0(nightHours * wage * nightPremium);

    var holidayWithin8 = Math.min(holidayHours, 8);
    var holidayOver8 = Math.max(0, holidayHours - 8);
    var holidayPayWithin = round0(holidayWithin8 * wage * (1 + (over5 ? RULES.premium.holiday : 0)));
    var holidayPayOver = round0(holidayOver8 * wage * (1 + (over5 ? RULES.premium.holidayOver8 : 0)));
    var holidayWorkPay = holidayPayWithin + holidayPayOver;

    /* 합계 */
    var weeklyExtraHours = overtimeHours + holidayHours;   // 실제 추가 근로시간(중복 없음)
    var weeklyHours = round2(weeklyScheduled + weeklyExtraHours);
    var weeklyTotal = basePay + holidayPay + overtimePay + nightPay + holidayWorkPay;
    var monthlyGross = round0(weeklyTotal * RULES.weekly.weeksPerMonth);
    var monthlyHours = round2(weeklyHours * RULES.weekly.weeksPerMonth);

    /* 주휴 포함 환산시급 · 실질 시급 */
    var equivalentHourly = weeklyScheduled > 0 ? round0((basePay + holidayPay) / weeklyScheduled) : 0;
    var weeklyBaseHourly = wage;
    var totalHourly = weeklyHours > 0 ? round0(weeklyTotal / weeklyHours) : 0;

    /* 공제 */
    var deductionResult = { mode: deduction, label: DEDUCTION_LABEL[deduction], total: 0, social: null, tax: null };
    if (deduction === "freelance") {
      var frException = year === 2027 && !!input.withholdingException;
      var frRate = (year === 2027 && !frException) ? RULES.deduction.freelanceRateByYear[2027] : RULES.deduction.freelanceRate;
      var frNational = (year === 2027 && !frException) ? RULES.deduction.freelanceNationalByYear[2027] : RULES.deduction.freelanceNationalByYear[2026];
      var frLocal = (year === 2027 && !frException) ? RULES.deduction.freelanceLocalByYear[2027] : RULES.deduction.freelanceLocalByYear[2026];
      deductionResult.total = floorTo(monthlyGross * frRate, 10);
      deductionResult.rate = frRate;
      deductionResult.withholdingException = frException;
      deductionResult.label = ratePct(frRate) + "%";
      deductionResult.detail = [
        { key: "withholding", label: "소득세 " + ratePct(frNational) + "% + 지방소득세 " + ratePct(frLocal) + "%", amount: deductionResult.total }
      ];
    } else if (deduction === "social") {
      var social = employeeSocial(monthlyGross, year);
      var tax = incomeTaxOf(monthlyGross, dependents, children, social.total);
      var socialRate = RULES.socialByYear[year] || RULES.social;
      deductionResult.social = social;
      deductionResult.tax = tax;
      deductionResult.total = social.total + tax.totalMonthly;
      deductionResult.detail = [
        { key: "nps", label: "국민연금 " + ratePct(socialRate.npsRate) + "%", amount: social.nps },
        { key: "health", label: "건강보험 " + ratePct(socialRate.healthRate) + "%", amount: social.health },
        { key: "ltc", label: "장기요양 " + ratePct(socialRate.ltcRate) + "%", amount: social.ltc },
        { key: "employment", label: "고용보험 " + ratePct(socialRate.employmentRate) + "%", amount: social.employment },
        { key: "income", label: "근로소득세", amount: tax.incomeMonthly },
        { key: "local", label: "지방소득세 10%", amount: tax.localMonthly }
      ];
    }

    var netMonthly = Math.max(0, monthlyGross - deductionResult.total);
    var netWeekly = Math.max(0, weeklyTotal - round0(deductionResult.total / RULES.weekly.weeksPerMonth));
    var effectiveHourly = monthlyHours > 0 ? round0(netMonthly / monthlyHours) : 0;

    /* 최저임금 */
    var minWageGap = wage - W.minWage;

    return {
      year: year,
      input: {
        hourlyWage: wage,
        hoursPerDay: hoursPerDay,
        daysPerWeek: daysPerWeek,
        businessSize: businessSize,
        businessSizeLabel: SIZE_LABEL[businessSize],
        over5: over5,
        overtimeHours: overtimeHours,
        nightHours: nightHours,
        holidayHours: holidayHours,
        attended: attended,
        deduction: deduction,
        dependents: dependents,
        children: children
      },
      weeklyScheduled: weeklyScheduled,
      weeklyExtraHours: weeklyExtraHours,
      weeklyHours: weeklyHours,
      monthlyHours: monthlyHours,

      eligibility: eligibility,
      holidayHours: holidayHoursValue,

      rows: {
        base: { label: "기본급(소정근로)", hours: weeklyScheduled, multiplier: 1, amount: basePay },
        holiday: { label: "주휴수당", hours: holidayHoursValue, multiplier: 1, amount: holidayPay },
        overtime: {
          label: "연장근로수당", hours: overtimeHours,
          multiplier: round2(1 + overtimePremium), amount: overtimePay
        },
        night: {
          label: "야간근로 가산", hours: nightHours,
          multiplier: round2(nightPremium), amount: nightPay
        },
        holidayWork: {
          label: "휴일근로수당", hours: holidayHours,
          multiplier: null, amount: holidayWorkPay,
          within8: { hours: holidayWithin8, multiplier: round2(1 + (over5 ? RULES.premium.holiday : 0)), amount: holidayPayWithin },
          over8: { hours: holidayOver8, multiplier: round2(1 + (over5 ? RULES.premium.holidayOver8 : 0)), amount: holidayPayOver }
        }
      },

      weekly: {
        basePay: basePay,
        holidayPay: holidayPay,
        overtimePay: overtimePay,
        nightPay: nightPay,
        holidayWorkPay: holidayWorkPay,
        total: weeklyTotal
      },
      monthlyGross: monthlyGross,

      equivalentHourly: equivalentHourly,
      baseHourly: weeklyBaseHourly,
      totalHourly: totalHourly,
      effectiveHourly: effectiveHourly,

      deduction: deductionResult,
      net: {
        monthly: netMonthly,
        weekly: netWeekly,
        monthlyDeduction: deductionResult.total,
        rate: monthlyGross > 0 ? deductionResult.total / monthlyGross : 0
      },

      minWage: {
        base: W.minWage,
        gap: minWageGap,
        ok: minWageGap >= 0,
        probation: W.probation,
        monthlyStandard: W.monthly
      },

      /* 화면 안내용 플래그 */
      flags: {
        belowMinimumWage: minWageGap < 0,
        noHolidayShortHours: weeklyScheduled < RULES.weekly.thresholdHours,
        noHolidayAbsent: attended === false && weeklyScheduled >= RULES.weekly.thresholdHours,
        noPremiumSmallBusiness: !over5 && (overtimeHours + nightHours + holidayHours) > 0,
        shortHoursNoInsurance: deduction === "social" && monthlyHours < RULES.social.minMonthlyHours,
        over52Hours: weeklyHours > 52
      }
    };
  }

  return {
    RULES: RULES,
    wageCfg: wageCfg,
    LIMITS: LIMITS,
    DEDUCTION_LABEL: DEDUCTION_LABEL,
    SIZE_LABEL: SIZE_LABEL,
    calc: calc,
    holidayHoursOf: holidayHoursOf,
    holidayEligibility: holidayEligibility,
    employeeSocial: employeeSocial,
    incomeTaxOf: incomeTaxOf,
    earnedDeductionAmount: earnedDeductionAmount,
    comma: comma,
    won: won,
    shortWon: shortWon,
    round2: round2
  };
});
