/*!
 * NJCalc — N잡러 세금·건강보험료 계산 엔진 (2026년 귀속 기준)
 * ---------------------------------------------------------------
 * DOM에 의존하지 않는 순수 계산 모듈입니다. 브라우저(app.js)와
 * 테스트(tests/test_calc.py, QuickJS)에서 같은 코드를 그대로 씁니다.
 *
 * 기준 확인일: 2026-12-28
 *  - 소득세법 제55조 기본세율 8구간 / 제47조 근로소득공제(한도 2,000만원)
 *  - 소득세법 제59조 근로소득세액공제, 제59조의4 제9항 표준세액공제(13만원)
 *  - 소득세법 제59조의2(자녀세액공제, 2026년 귀속): 1명 25만·2명 55만·3명 이상 55만+2명 초과 1명당 40만
 *      대상은 기본공제대상 자녀·손자녀 중 9세 이상(2006~2016년생, 2017년생은 부칙으로 제외)
 *  - 소득세법 제129조 원천징수세율(사업소득 3%, 기타소득 20%) — 2026년 귀속(2027년 5월 신고)은 3.3% 정산 유지
 *  - 2026-12-22 공포된 소득세법 개정(법률 제22151호): 인적용역 사업소득 원천징수 2027-01-01 이후 지급분부터
 *      2.2%(국세 2%+지방 0.2%). 대통령령 예외(의료보건 용역·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원)는 3.3% 유지
 *  - 소득세법 제84조 과세최저한: 건별 기타소득금액 5만원 이하 비과세, 5만원 초과 시 전액 과세
 *  - 2026년 건강보험료율 7.19%, 장기요양보험료율 0.9448%(건강보험료의 13.14%) / 2027년 1월분부터 장기요양 0.9994%(13.90%), 건강보험 7.19% 동결(2026-12-22 국무회의 의결)
 *  - 2026년 국민연금 보험료율 9.5%(근로자 4.75%), 기준소득월액 상한 659만원 — 2027년 1월분부터 10%(근로자 5.0%)
 *  - 2027년 고용보험 2.0%(근로자 1.0%) — 대통령령 제37053호(2026-12-31 공포·2027-01-01 시행) · 보수 외 소득월액보험료 상한 4,715,790원(보건복지부고시 제2026-280호)
 *  - 국민건강보험법 시행령 제41조(보수 외 소득 2,000만원), 시행규칙 별표 1의2
 *  - 국세청 고시 제2026-14호(2025년 귀속 경비율)
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.NJCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var WON = 1;

  /* ────────────────────────────────────────────────────────────
   * 1. 2026년 기준값 (RULES)
   * ──────────────────────────────────────────────────────────── */
  var RULES = {
    year: 2026,
    verifiedAt: "2026-12-28",

    /* 종합소득세 기본세율 8구간 — 소득세법 제55조 */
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
    localTaxRate: 0.1, // 개인지방소득세 = 소득세의 10%

    /* 근로소득공제 — 소득세법 제47조 (한도 2,000만원) */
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

    /* 소득공제·세액공제 */
    basicDeductionPerPerson: 1500000,
    standardTaxCredit: 130000,        // 근로소득자 표준세액공제
    standardTaxCreditNoLabor: 70000,  // 종합소득자(근로소득 없음) 표준세액공제
    /* 소득세법 제59조의2 — 2026년 귀속 (9세 이상, 2017년생 제외) */
    childTaxCredit: { first: 250000, second: 550000, extra: 400000, minAge: 9, fromBirthYear: 2006, toBirthYear: 2016 },
    laborCredit: { threshold: 1300000, rateLow: 0.55, baseHigh: 715000, rateHigh: 0.30 },

    /* 4대보험 (근로자 부담분) */
    social: {
      npsRate: 0.0475,          // 국민연금 9.5%의 근로자 50%
      npsMonthlyCap: 6590000,   // 2026.7~2027.6 기준소득월액 상한
      npsMonthlyFloor: 410000,
      healthRate: 0.03595,      // 건강보험 7.19%의 근로자 50%
      ltcRate: 0.004724,        // 장기요양 0.9448%의 근로자 50%
      employmentRate: 0.009     // 고용보험 1.8%(실업급여)의 근로자 50% — 소득세법 제51조① 특별소득공제 대상
    },
    /* 연도별 4대보험 근로자 부담률 — 2027년 1월분부터 국민연금 10%·장기요양 0.9994%·고용보험 2.0%(근로자 1.0%, 대통령령 제37053호) */
    socialByYear: {
      2026: { npsRate: 0.0475, healthRate: 0.03595, ltcRate: 0.004724, employmentRate: 0.009 },
      2027: { npsRate: 0.05, healthRate: 0.03595, ltcRate: 0.004997, employmentRate: 0.010 }
    },

    /* 건강보험 */
    health: {
      totalRate: 0.0719,
      ltcTotalRate: 0.009448,
      ltcOfHealth: 0.1314,      // 장기요양 = 건강보험료 × 13.14%
      externalIncomeThreshold: 20000000,   // 직장가입자 보수 외 소득 기준
      externalMonthlyCap: 4591740,         // 보수 외 소득월액보험료 월 상한
      dependentIncomeLimit: 20000000,      // 피부양자 합산소득 기준
      dependentBusinessLimit: 5000000,     // (사업자등록 없음) 사업소득 기준
      dependentPropertyLimit: 540000000,   // 재산세 과세표준
      dependentPropertyLimitHigh: 900000000,
      dependentPropertyIncomeLimit: 10000000,
      propertyPointValue: 211.5            // 재산보험료부과점수당 금액
    },
    /* 연도별 건강·장기요양보험료율 — 2027년 건강보험 7.19% 동결(지역 재산점수 211.5원 동결),
       장기요양 0.9994%(건보료의 13.90%) 확정(2026-12-22 국무회의 의결) */
    healthByYear: {
      2026: { totalRate: 0.0719, ltcTotalRate: 0.009448, ltcOfHealth: 0.1314, externalMonthlyCap: 4591740 },
      2027: { totalRate: 0.0719, ltcTotalRate: 0.009994, ltcOfHealth: 0.1390, externalMonthlyCap: 4715790 }
    },

    /* 원천징수 — 2026년 귀속: 사업소득 3.3%(국세 3%+지방 0.3%), 기타소득 8.8%
       2027-01-01 이후 지급분부터 인적용역 사업소득은 2.2%(국세 2%+지방 0.2%) — 2026-12-22 공포(법률 제22151호).
       대통령령 예외(의료보건 용역·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원)는 3.3% 유지 */
    withholding: {
      business: 0.033,       // 사업소득 3% + 지방소득세 0.3%
      businessNational: 0.03,
      businessLocal: 0.003,
      other: 0.088,          // 기타소득 필요경비 60% 반영 시 실효 8.8%
      otherNational: 0.08,
      otherLocal: 0.008
    },
    withholdingByYear: {
      2026: { business: 0.033, businessNational: 0.03, businessLocal: 0.003, other: 0.088, otherNational: 0.08, otherLocal: 0.008 },
      2027: { business: 0.022, businessNational: 0.02, businessLocal: 0.002, other: 0.088, otherNational: 0.08, otherLocal: 0.008 }
    },
    otherIncome: {
      expenseRate: 0.60,     // 인적용역 기타소득 필요경비율
      minimumTaxable: 50000  // 과세최저한(건별 기타소득금액 5만원 이하 비과세, 초과 시 전액 과세)
    },
    simpleExpense: {
      revenueThreshold: 40000000, // 단순경비율 기본율 적용 한도(초과분은 초과율)
      bookkeepingRevenue: 75000000,
      eligibilityThreshold: 36000000 // 직전 연도 수입 기준 — 이 미만이면 단순경비율 적용
    }
  };

  /* 업종 프리셋 — 국세청 고시 제2026-14호(2025년 귀속 경비율 고시, 2026.3.30. 발령·시행) 단순경비율
     아래 7개 업종은 고시 원문 표(인적용역 940***)와 1:1 대조 완료(2026-12-28):
      940926 소프트웨어프리랜서 64.4 / 50.2 · 940306 1인미디어콘텐츠창작자 64.1 / 49.7
      940100 작가 58.7 / 42.2 · 940903 재단사 및 학원강사 61.7 / 46.4
      940918 퀵서비스배달원 79.4 / 71.2 · 940913 대리운전기사 73.7 / 63.2
      940909 컴퓨터프로그래머 64.1 / 49.7 (제휴·전자책 등 인적용역 사업소득의 기본 프리셋) */
  var INDUSTRIES = [
    { id: "it", code: "940926", name: "IT·개발 프리랜서", basic: 0.644, excess: 0.502, hint: "소프트웨어프리랜서" },
    { id: "content", code: "940306", name: "블로그·유튜브·콘텐츠", basic: 0.641, excess: 0.497, hint: "1인미디어콘텐츠창작자" },
    { id: "writing", code: "940100", name: "글·원고·번역·작가", basic: 0.587, excess: 0.422, hint: "작가" },
    { id: "lecture", code: "940903", name: "학원·강의·과외", basic: 0.617, excess: 0.464, hint: "재단사 및 학원강사" },
    { id: "delivery", code: "940918", name: "배달·퀵서비스", basic: 0.794, excess: 0.712, hint: "퀵서비스배달원" },
    { id: "driving", code: "940913", name: "대리운전", basic: 0.737, excess: 0.632, hint: "대리운전기사" },
    { id: "etc", code: "940909", name: "컴퓨터프로그래머(기타)", basic: 0.641, excess: 0.497, hint: "컴퓨터프로그래머" }
  ];

  /* ────────────────────────────────────────────────────────────
   * 2. 유틸
   * ──────────────────────────────────────────────────────────── */
  function floorTo(n, unit) {
    if (!isFinite(n)) return 0;
    // 부동소수점 오차(예: 313024.99999999994)로 10원이 깎이는 것을 막습니다.
    var eps = 1e-6;
    return Math.floor((n + eps) / unit) * unit;
  }
  function clamp(n, lo, hi) {
    return Math.min(Math.max(n, lo), hi);
  }
  function yearOf(v) { return Number(v) === 2027 ? 2027 : 2026; }
  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v == null ? 0 : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }
  function roundWon(n) {
    return floorTo(Math.abs(n), 10) * (n < 0 ? -1 : 1);
  }
  function presetOf(id) {
    for (var i = 0; i < INDUSTRIES.length; i++) {
      if (INDUSTRIES[i].id === id) return INDUSTRIES[i];
    }
    return INDUSTRIES[INDUSTRIES.length - 1];
  }

  /* ────────────────────────────────────────────────────────────
   * 3. 소득 계산
   * ──────────────────────────────────────────────────────────── */

  /** 근로소득공제액 (총급여 기준) */
  function earnedDeductionAmount(grossSalary) {
    var g = Math.max(0, num(grossSalary));
    if (g <= 0) return 0;
    var d = 0;
    for (var i = 0; i < RULES.earnedDeduction.tiers.length; i++) {
      var t = RULES.earnedDeduction.tiers[i];
      if (g <= t.upTo) {
        d = t.base + (g - t.from) * t.rate;
        break;
      }
    }
    return Math.min(d, RULES.earnedDeduction.cap, g);
  }

  function laborIncomeOf(grossSalary) {
    var g = Math.max(0, num(grossSalary));
    var ded = earnedDeductionAmount(g);
    return { gross: g, deduction: ded, income: g - ded };
  }

  /** 경비율 퍼센트 표기 — 뒤의 0을 떼어 짧게(10% · 10.5% · 64.1%) */
  function pctShort(pct) {
    var v = Math.round(num(pct) * 100) / 100;
    return String(v) + "%";
  }

  /**
   * 사업소득 필요경비·소득금액.
   * expenseMode:
   *  - "zero"  : 경비 0원 (기본 — 번 돈 그대로 계산)
   *  - "custom": 직접 입력 (customUnit "won" → customAmount 원, "pct" → customRate 경비율 0~0.98)
   *  - "simple": 단순경비율 (4,000만원 이하분 기본율 + 초과분 초과율)
   *  - "standard": 기준경비율 (standardRatePct % + majorExpense 주요경비 원)
   *  - "none" → zero, "rate" → custom(pct) 별칭
   */
  function businessIncome(input) {
    input = input || {};
    var revenue = Math.max(0, num(input.revenue));
    var rawMode = input.expenseMode || "simple";
    var mode = rawMode === "none" ? "zero" : (rawMode === "rate" ? "custom" : rawMode);
    if (mode !== "zero" && mode !== "custom" && mode !== "standard") mode = "simple";
    var preset = presetOf(input.industryId);
    var basic = input.basicRate != null ? num(input.basicRate) : preset.basic;
    var excess = input.excessRate != null ? num(input.excessRate) : preset.excess;
    var customUnit = input.customUnit === "won" ? "won" : "pct";
    var customRate = clamp(num(input.customRate != null ? input.customRate : basic), 0, 0.98);
    var customAmount = Math.max(0, num(input.customAmount));
    var standardRatePct = clamp(num(input.standardRatePct), 0, 98);
    var majorExpense = Math.max(0, num(input.majorExpense));
    var threshold = RULES.simpleExpense.revenueThreshold;
    var base = Math.min(revenue, threshold);
    var over = Math.max(0, revenue - threshold);
    var expense;
    if (mode === "zero") {
      expense = 0;
    } else if (mode === "custom") {
      expense = customUnit === "won" ? customAmount : revenue * customRate;
    } else if (mode === "standard") {
      expense = majorExpense + revenue * (standardRatePct / 100);
    } else {
      expense = base * basic + over * excess;
    }
    expense = Math.min(Math.max(0, expense), revenue);
    var expenseRate = revenue > 0 ? expense / revenue : 0;
    var expenseTag, expenseNote;
    if (mode === "zero") {
      expenseTag = "직접 입력 · 번 돈 그대로";
      expenseNote = "0원 (" + expenseTag + ")";
    } else if (mode === "custom") {
      if (customUnit === "won") {
        expenseTag = "직접 입력";
        expenseNote = comma(expense) + "원 (직접 입력)";
      } else {
        expenseTag = pctShort(customRate * 100) + " · 직접 입력";
        expenseNote = pctShort(customRate * 100) + " · " + comma(expense) + "원 (직접 입력)";
      }
    } else if (mode === "standard") {
      expenseTag = "기준경비율 " + pctShort(standardRatePct)
        + (majorExpense > 0 ? " + 주요경비 " + comma(majorExpense) + "원" : "")
        + " · 작년 3,600만 이상";
      expenseNote = expenseTag;
    } else {
      expenseTag = "단순경비율 " + percent(expenseRate, 1) + " · 작년 3,600만 미만 조건";
      expenseNote = expenseTag;
    }
    return {
      revenue: revenue,
      expense: expense,
      income: revenue - expense,
      expenseRate: expenseRate,
      needsBookkeeping: revenue >= RULES.simpleExpense.bookkeepingRevenue,
      mode: mode,
      customUnit: customUnit,
      customRate: customRate,
      customAmount: customAmount,
      standardRatePct: standardRatePct,
      majorExpense: majorExpense,
      basicRate: basic,
      excessRate: excess,
      over36M: revenue > RULES.simpleExpense.eligibilityThreshold,
      expenseNote: expenseNote,
      expenseTag: expenseTag
    };
  }

  /** 기타소득(인적용역): 필요경비 60%, 과세최저한 5만원
   *  소득세법 제84조 — 건별 기타소득금액이 5만원 이하이면 과세하지 않고(0원), 5만원을 초과하면 전액 과세합니다. */
  function otherIncome(input) {
    input = input || {};
    var revenue = Math.max(0, num(input.revenue));
    var rate = clamp(num(input.expenseRate != null ? input.expenseRate : RULES.otherIncome.expenseRate), 0, 0.98);
    var expense = Math.floor(revenue * rate); // 1원 미만 절사(수입·경비를 원 단위 정수로 맞춤)
    var gross = revenue - expense;
    var taxable = gross > RULES.otherIncome.minimumTaxable;
    var income = taxable ? gross : 0;
    return {
      revenue: revenue,
      expense: expense,
      gross: gross,
      income: income,
      taxable: taxable,
      expenseRate: rate,
      mode: "other",
      expenseNote: "필요경비 " + pctShort(rate * 100) + " (법정) · 기타소득",
      expenseTag: "법정 필요경비 " + pctShort(rate * 100)
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 4. 세금 계산
   * ──────────────────────────────────────────────────────────── */

  function applyBrackets(taxBase) {
    var b = Math.max(0, floorTo(num(taxBase), 1000));
    var list = RULES.taxBrackets;
    var row = list[list.length - 1];
    for (var i = 0; i < list.length; i++) {
      if (b <= list[i].upTo) { row = list[i]; break; }
    }
    var tax = Math.max(0, floorTo(b * row.rate - row.progressive, 10));
    return {
      taxBase: b,
      rate: row.rate,
      ratePercent: row.rate * 100,
      progressive: row.progressive,
      label: row.label,
      tax: tax
    };
  }

  /**
   * 4대보험 근로자 부담 (연간, 소득공제용)
   * 월 보험료를 10원 미만 버림한 뒤 12개월로 환산합니다.
   * 소득세법 제51조 제1항 — 국민연금(제51조의3)과 별도로 건강보험료·고용보험료(본인 부담)는 특별소득공제 대상.
   * 고용보험 근로자 부담은 2026년 1.8%의 50% = 0.9%, 2027년 2.0%의 50% = 1.0%(대통령령 제37053호, 2026-12-31 공포).
   */
  function employeeSocialInsurance(grossSalary, year) {
    var g = Math.max(0, num(grossSalary));
    var S = RULES.socialByYear[yearOf(year)] || RULES.social;
    if (g <= 0) return { nps: 0, health: 0, ltc: 0, emp: 0, total: 0, monthlyBase: 0, monthly: {} };
    var monthlyPay = g / 12;
    var npsBase = Math.min(monthlyPay, RULES.social.npsMonthlyCap);
    var npsM = floorTo(npsBase * S.npsRate, 10);
    var healthM = floorTo(monthlyPay * S.healthRate, 10);
    var ltcM = floorTo(monthlyPay * S.ltcRate, 1);
    var empM = floorTo(monthlyPay * (S.employmentRate != null ? S.employmentRate : RULES.social.employmentRate), 10);
    var nps = npsM * 12;
    var health = healthM * 12;
    var ltc = ltcM * 12;
    var emp = empM * 12;
    return {
      nps: nps, health: health, ltc: ltc, emp: emp, total: nps + health + ltc + emp,
      monthlyBase: npsBase,
      monthly: { nps: npsM, health: healthM, ltc: ltcM, emp: empM }
    };
  }

  /** 근로소득세액공제 (산출세액·총급여 기준) */
  function laborTaxCredit(taxOnLabor, grossSalary) {
    var t = Math.max(0, taxOnLabor);
    if (t <= 0) return 0;
    var calculated = t <= RULES.laborCredit.threshold
      ? t * RULES.laborCredit.rateLow
      : RULES.laborCredit.baseHigh + (t - RULES.laborCredit.threshold) * RULES.laborCredit.rateHigh;
    var g = Math.max(0, num(grossSalary));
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
    if (n === 1) return RULES.childTaxCredit.first;         // 25만원
    if (n === 2) return RULES.childTaxCredit.second;        // 55만원
    return RULES.childTaxCredit.second + (n - 2) * RULES.childTaxCredit.extra;
  }

  /**
   * 종합소득세 계산.
   * 표준세액공제는 특별소득공제(건강보험료·장기요양)와 함께 받을 수 없어
   * (소득세법 제59조의4 ⑨, 국세청 안내) 유리한 쪽을 자동으로 고릅니다.
   *  - 근로소득 있음: ①건강보험료 특별소득공제 ②표준세액공제 13만원 중 세금이 적은 쪽
   *  - 근로소득 없음: 표준세액공제 7만원(종합소득자)
   *
   * opts = { laborIncome, businessIncome, otherIncome, dependents, children,
   *          grossSalary, extraCredits, creditMode }
   */
  function taxOn(opts) {
    opts = opts || {};
    var labor = Math.max(0, num(opts.laborIncome));
    var biz = Math.max(0, num(opts.businessIncome));
    var etc = Math.max(0, num(opts.otherIncome));
    var grossSalary = Math.max(0, num(opts.grossSalary));
    var dependents = Math.max(0, Math.floor(num(opts.dependents)));
    var children = Math.max(0, Math.floor(num(opts.children)));
    var extraCredits = Math.max(0, num(opts.extraCredits));
    var hasLabor = labor > 0;
    var totalIncome = labor + biz + etc;

    var basic = totalIncome > 0 ? RULES.basicDeductionPerPerson * (1 + dependents) : 0;
    var si = employeeSocialInsurance(grossSalary, opts.year);
    var pension = hasLabor ? si.nps : 0;
    var childCredit = childTaxCredit(children);

    function build(mode) {
      var special = mode === "special" && hasLabor ? si.health + si.ltc + si.emp : 0;
      var deductionTotal = basic + pension + special;
      var bracket = applyBrackets(Math.max(0, totalIncome - deductionTotal));
      var laborShare = totalIncome > 0 ? labor / totalIncome : 0;
      var taxOnLabor = bracket.tax * laborShare;
      var creditLabor = hasLabor ? laborTaxCredit(taxOnLabor, grossSalary) : 0;
      var creditStandard = 0;
      if (mode === "standard" && hasLabor) creditStandard = RULES.standardTaxCredit;
      if (mode === "none" && !hasLabor) creditStandard = RULES.standardTaxCreditNoLabor;
      var creditTotal = creditLabor + creditStandard + childCredit + extraCredits;
      var determined = Math.max(0, floorTo(bracket.tax - creditTotal, 10));
      return {
        mode: mode,
        laborIncome: labor,
        businessIncome: biz,
        otherIncome: etc,
        totalIncome: totalIncome,
        basicDeduction: basic,
        pensionDeduction: pension,
        healthDeduction: special,
        deductionTotal: deductionTotal,
        taxBase: bracket.taxBase,
        bracket: bracket,
        calculatedTax: bracket.tax,
        credits: {
          labor: creditLabor,
          standard: creditStandard,
          child: childCredit,
          extra: extraCredits,
          total: creditTotal
        },
        determinedTax: determined,
        localTax: floorTo(determined * RULES.localTaxRate, 10),
        totalTax: determined + floorTo(determined * RULES.localTaxRate, 10)
      };
    }

    var specialOnly = build("special");
    var standardOnly = build(hasLabor ? "standard" : "none");
    var chosen = standardOnly.determinedTax < specialOnly.determinedTax ? standardOnly : specialOnly;
    chosen.creditMode = chosen.mode;
    chosen.creditLabel = chosen.mode === "special"
      ? "건강보험료·고용보험료 특별소득공제"
      : (hasLabor ? "표준세액공제 13만원" : "표준세액공제 7만원");
    chosen.creditNote = chosen.mode === "special"
      ? "표준세액공제 대신 건강보험료·장기요양보험료·고용보험료 소득공제를 적용했습니다."
      : (hasLabor
        ? "건강보험료·고용보험료 소득공제보다 표준세액공제가 유리해 표준세액공제를 적용했습니다."
        : "근로소득이 없어 종합소득자 표준세액공제 7만원을 적용했습니다.");
    chosen.alternativeTax = specialOnly === chosen ? standardOnly.determinedTax : specialOnly.determinedTax;
    return chosen;
  }

  /* ────────────────────────────────────────────────────────────
   * 5. 탭1 — 부업 세금 비교 (핵심 API)
   * ──────────────────────────────────────────────────────────── */
  /**
   * input = {
   *   hasSalary: true, salary: 50_000_000,
   *   sideType: "business" | "other", sideRevenue: 15_000_000,
   *   industryId: "content", expenseMode: "simple"|"rate"|"none", customRate: 0.641,
   *   otherExpenseRate: 0.6,
   *   dependents: 0, children: 0, useStandardCredit: true
   * }
   */
  function compareSideIncome(input) {
    input = input || {};
    var hasSalary = input.hasSalary !== false;
    var salary = hasSalary ? Math.max(0, num(input.salary)) : 0;
    var sideType = input.sideType === "other" ? "other" : "business";
    var revenue = Math.max(0, num(input.sideRevenue));

    var raw;
    if (sideType === "business") {
      var preset = presetOf(input.industryId);
      raw = businessIncome({
        revenue: revenue,
        expenseMode: input.expenseMode || "simple",
        basicRate: input.basicRate != null ? input.basicRate : preset.basic,
        excessRate: input.excessRate != null ? input.excessRate : preset.excess,
        customUnit: input.customUnit,
        customAmount: input.customAmount,
        customRate: input.customRate,
        standardRatePct: input.standardRatePct,
        majorExpense: input.majorExpense
      });
    } else {
      raw = otherIncome({ revenue: revenue, expenseRate: input.otherExpenseRate });
    }

    var labor = laborIncomeOf(salary);
    var common = {
      dependents: input.dependents,
      children: input.children,
      useStandardCredit: input.useStandardCredit,
      year: yearOf(input.year)
    };

    /* ① 본업만 있을 때 (회사 연말정산으로 이미 정산된 세금) */
    var salaryOnly = taxOn(Object.assign({}, common, {
      laborIncome: labor.income,
      businessIncome: 0,
      otherIncome: 0,
      grossSalary: salary
    }));

    /* ② 부업까지 합산했을 때 */
    var combined = taxOn(Object.assign({}, common, {
      laborIncome: labor.income,
      businessIncome: sideType === "business" ? raw.income : 0,
      otherIncome: sideType === "other" ? raw.income : 0,
      grossSalary: salary
    }));

    /* ③ 원천징수된 세금 — 2026년 귀속은 3.3%, 2027년 지급분부터 인적용역 사업소득 2.2%(법률 제22151호).
       대통령령 예외 업종(의료보건·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원)은 3.3% 유지 */
    var wYear = yearOf(input.year);
    var exception = !!input.withholdingException;
    var rateYear = (wYear === 2027 && sideType === "business" && exception) ? 2026 : wYear;
    var W = RULES.withholdingByYear[rateYear] || RULES.withholding;
    var wRate = sideType === "business" ? W.business : W.other;
    var wNational = sideType === "business" ? W.businessNational : W.otherNational;
    var wLocal = sideType === "business" ? W.businessLocal : W.otherLocal;
    /* 기타소득금액이 5만원 이하(비과세)면 원천징수도 없다 */
    var taxableRevenue = (sideType === "other" && raw.taxable === false) ? 0 : revenue;
    var withheldNational = floorTo(taxableRevenue * wNational, 10);
    var withheldLocal = floorTo(taxableRevenue * wLocal, 10);

    /* ④ 부업 때문에 늘어난 세금과의 차액 */
    var incNational = combined.determinedTax - salaryOnly.determinedTax;
    var incLocal = combined.localTax - salaryOnly.localTax;
    var incTotal = incNational + incLocal;

    var balanceNational = incNational - withheldNational;
    var balanceLocal = incLocal - withheldLocal;
    var balanceTotal = balanceNational + balanceLocal;

    var sideIncomeAmount = raw.income;
    var netSide = revenue - incTotal; // 부업 세금까지 반영한 실수령(경비 제외 전, 원천징수 포함 기준)

    /* ⑤ 과세 대상·5월 신고 의무 판정 (소득 종류별 기준) */
    var filing;
    if (revenue <= 0) {
      filing = { required: false, level: "none", label: "신고 불필요", reason: "부업 수입을 입력하면 과세 대상·신고 의무를 판정합니다." };
    } else if (sideType === "business") {
      filing = {
        required: true, level: "required", label: "5월 종합소득세 신고 의무 있음",
        reason: "사업소득금액 " + shortWon(raw.income) + " — 사업소득(인적용역·제휴·애드센스·크몽·파이업 등)은 금액과 무관하게(1원이라도) 5월 종합소득세 확정신고·합산 대상입니다."
      };
    } else if (raw.taxable === false) {
      filing = {
        required: false, level: "none", label: "신고 불필요",
        reason: "기타소득금액 " + shortWon(raw.gross) + "이 건별 5만 원 이하라 비과세(0원)입니다. 원천징수도 없고 5월 신고 대상이 아닙니다."
      };
    } else if (raw.income > 3000000) {
      filing = {
        required: true, level: "required", label: "5월 종합소득세 신고 의무 있음",
        reason: "기타소득금액 " + shortWon(raw.income) + "이 연 300만 원을 초과해 종합합산 의무가 생깁니다."
      };
    } else {
      filing = {
        required: false, level: "optional", label: "선택적 분리과세 가능(환급 유리 시 신고)",
        reason: "기타소득금액 " + shortWon(raw.income) + "은 연 300만 원 이하라 분리과세(원천징수 8.8%로 종결)를 선택할 수 있습니다. 종합합산 시 환급이 유리하면 신고하세요."
      };
    }

    var taxability = [];
    taxability.push({
      key: "salary", label: "본업",
      status: hasSalary ? "근로소득(연말정산) → 본업+부업 종합합산" : "본업 없음 → 부업 소득만 과세",
      tone: "none",
      detail: hasSalary
        ? "일반 근로소득은 회사 연말정산으로 정산한 뒤, 5월에 부업 소득과 종합합산해 다시 계산하고 연말정산 기납부세액을 차감합니다."
        : "본업 소득이 없으면 부업 소득만으로 종합소득세를 계산합니다. 기본공제(본인 150만 원)와 종합소득자 표준세액공제 7만 원을 적용합니다."
    });
    taxability.push({
      key: "biz", label: "사업소득 (인적용역·제휴·애드센스·크몽·파이업 등)",
      status: sideType === "business" && revenue > 0 ? "과세 · 5월 합산 대상" : "해당 없음",
      tone: sideType === "business" && revenue > 0 ? "required" : "none",
      detail: "사업소득은 금액과 무관하게(1원이라도) 5월 종합소득세 확정신고·합산 대상입니다." +
        (sideType === "business" && revenue > 0 ? " 현재 사업소득금액 " + shortWon(raw.income) + "." : "")
    });
    taxability.push({
      key: "other", label: "기타소득 (강의·원고 등)",
      status: sideType === "other" && revenue > 0
        ? (raw.taxable === false ? "비과세 (과세최저한)" : raw.income > 3000000 ? "과세 · 종합합산 의무" : "분리과세 선택 가능")
        : "해당 없음",
      tone: sideType === "other" && revenue > 0
        ? (raw.taxable === false ? "none" : raw.income > 3000000 ? "required" : "optional")
        : "none",
      detail: "기타소득은 건별 기타소득금액 5만 원 이하 비과세, 연 기타소득금액 300만 원(필요경비 60% 시 수입 750만 원) 이하 분리과세 선택, 초과 시 종합합산 의무입니다." +
        (sideType === "other" && revenue > 0 && raw.taxable !== false ? " 현재 기타소득금액 " + shortWon(raw.income) + "." : "")
    });
    taxability.push({
      key: "financial", label: "금융소득 (이자·배당)",
      status: "연 2,000만 원 이하 분리과세 / 초과 시 종합과세", tone: "none",
      detail: "이자·배당 등 금융소득은 연 2,000만 원 이하이면 15.4% 분리과세, 초과하면 종합과세(6~45%)됩니다. 이 계산기에는 금융소득 입력칸이 없습니다."
    });
    taxability.push({
      key: "daily", label: "일용근로소득",
      status: "해당 없음", tone: "none",
      detail: "일용근로소득은 금액과 무관하게 분리과세(소득세법 제14조 제3항 제2호)라 5월 합산에서 빠집니다. 이 계산기는 본업이 근로소득이거나 없는 경우를 다룹니다."
    });

    return {
      rulesYear: yearOf(input.year),
      year: yearOf(input.year),
      hasSalary: hasSalary,
      sideType: sideType,
      revenue: revenue,
      withholdingException: exception,
      side: {
        revenue: revenue,
        expense: raw.expense,
        income: raw.income,
        gross: raw.gross != null ? raw.gross : raw.income,
        taxable: raw.taxable !== false,
        expenseRate: raw.expenseRate,
        expenseMode: raw.mode,
        expenseNote: raw.expenseNote,
        expenseTag: raw.expenseTag,
        over36M: !!raw.over36M,
        needsBookkeeping: !!raw.needsBookkeeping,
        withheld: withheldNational + withheldLocal,
        withheldNational: withheldNational,
        withheldLocal: withheldLocal,
        withholdingRate: wRate
      },
      labor: labor,
      salaryOnly: salaryOnly,
      combined: combined,
      delta: {
        national: incNational,
        local: incLocal,
        total: incTotal
      },
      balance: {
        national: balanceNational,
        local: balanceLocal,
        total: balanceTotal,
        isRefund: balanceTotal < 0,
        isZero: Math.abs(balanceTotal) < 10
      },
      rates: {
        marginal: combined.bracket.rate,
        effectiveOnRevenue: revenue > 0 ? incTotal / revenue : 0,
        effectiveOnIncome: sideIncomeAmount > 0 ? incTotal / sideIncomeAmount : 0,
        withholding: revenue > 0 ? (withheldNational + withheldLocal) / revenue : 0
      },
      net: {
        sideAfterTax: netSide,
        monthly: netSide / 12
      },
      filing: filing,
      taxability: taxability
    };
  }

  /** 같은 입력을 3.3%(사업소득)와 8.8%(기타소득)로 각각 계산해 비교 */
  function compareWithholdingTypes(input) {
    var asBiz = compareSideIncome(Object.assign({}, input, { sideType: "business" }));
    var asEtc = compareSideIncome(Object.assign({}, input, { sideType: "other" }));
    return {
      business: asBiz,
      other: asEtc,
      betterType: asBiz.balance.total <= asEtc.balance.total ? "business" : "other",
      saving: Math.abs(asBiz.balance.total - asEtc.balance.total)
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 6. 탭2 — 건강보험료
   * ──────────────────────────────────────────────────────────── */
  /**
   * input = {
   *   mode: "employee" | "dependent",
   *   sideIncome: 0,          // 부업 소득금액(필요경비 차감 후)
   *   extraIncome: 0,         // 이자·배당·연금 등 그 밖의 소득금액
   *   bizIncome: 0,           // 사업소득금액(피부양자 사업소득 요건용)
   *   bizRegistered: false,
   *   propertyTaxBase: 0
   * }
   */
  function healthInsurance(input) {
    input = input || {};
    var mode = input.mode === "dependent" ? "dependent" : "employee";
    var sideIncome = Math.max(0, num(input.sideIncome));
    var extra = Math.max(0, num(input.extraIncome));
    var bizIncome = Math.max(0, num(input.bizIncome));
    var evaluated = sideIncome + extra;
    var hYear = yearOf(input.year);
    var H = RULES.healthByYear[hYear] || RULES.health;
    H = Object.assign({}, RULES.health, H);

    if (mode === "employee") {
      var over = Math.max(0, evaluated - H.externalIncomeThreshold);
      var monthlyBase = over / 12;
      var baseEff = Math.min(monthlyBase, H.externalMonthlyCap / H.totalRate);
      var health = floorTo(baseEff * H.totalRate, 10);
      var ltc = floorTo(baseEff * H.ltcTotalRate, 1);
      return {
        year: hYear,
        mode: mode,
        evaluatedIncome: evaluated,
        threshold: H.externalIncomeThreshold,
        overThreshold: over,
        isOver: over > 0,
        monthlyBase: monthlyBase,
        healthMonthly: health,
        ltcMonthly: ltc,
        monthly: health + ltc,
        yearly: (health + ltc) * 12,
        capped: monthlyBase * H.totalRate > H.externalMonthlyCap,
        conditions: null,
        regional: null
      };
    }

    /* 피부양자 판정 */
    var condIncome = evaluated <= H.dependentIncomeLimit;
    var condBusiness = input.bizRegistered
      ? bizIncome <= 0
      : bizIncome <= H.dependentBusinessLimit;
    var propertyBase = Math.max(0, num(input.propertyTaxBase));
    var condProperty = propertyBase <= H.dependentPropertyLimit ||
      (propertyBase <= H.dependentPropertyLimitHigh && evaluated <= H.dependentPropertyIncomeLimit);

    var qualify = condIncome && condBusiness && condProperty;

    /* 탈락 시 지역가입자 보험료 (소득분) */
    var regionalMonthlyIncome = evaluated / 12;
    var regionalHealth = floorTo(regionalMonthlyIncome * H.totalRate, 10);
    var regionalLtc = floorTo(regionalMonthlyIncome * H.ltcTotalRate, 1);
    var propertyPoints = Math.max(0, num(input.propertyPoints));
    var propertyPremium = propertyPoints > 0 ? floorTo(propertyPoints * H.propertyPointValue, 10) : 0;

    return {
      year: hYear,
      mode: mode,
      evaluatedIncome: evaluated,
      threshold: H.dependentIncomeLimit,
      overThreshold: Math.max(0, evaluated - H.dependentIncomeLimit),
      isOver: evaluated > H.dependentIncomeLimit,
      monthlyBase: regionalMonthlyIncome,
      healthMonthly: qualify ? 0 : regionalHealth,
      ltcMonthly: qualify ? 0 : regionalLtc,
      propertyPremium: qualify ? 0 : propertyPremium,
      monthly: qualify ? 0 : regionalHealth + regionalLtc + propertyPremium,
      yearly: qualify ? 0 : (regionalHealth + regionalLtc + propertyPremium) * 12,
      capped: false,
      qualify: qualify,
      conditions: {
        income: { pass: condIncome, limit: H.dependentIncomeLimit, value: evaluated },
        business: {
          pass: condBusiness,
          limit: input.bizRegistered ? 0 : H.dependentBusinessLimit,
          value: bizIncome,
          registered: !!input.bizRegistered
        },
        property: { pass: condProperty, limit: H.dependentPropertyLimit, value: propertyBase }
      },
      regional: {
        healthMonthly: regionalHealth,
        ltcMonthly: regionalLtc,
        incomeMonthly: regionalHealth + regionalLtc,
        propertyPremium: propertyPremium,
        monthly: regionalHealth + regionalLtc + propertyPremium
      }
    };
  }

  /**
   * 기준선까지 쓸 수 있는 부업 수입 역산.
   * 목표 소득금액(500만원/2,000만원)에 닿는 수입금액을 계산합니다.
   */
  function revenueLimit(input, targetIncome) {
    input = input || {};
    var t = Math.max(0, num(targetIncome));
    if (input.sideType === "other") {
      var rate = clamp(num(input.otherExpenseRate != null ? input.otherExpenseRate : 0.6), 0, 0.98);
      /* 기타소득금액이 5만원을 넘을 때만 과세(전액 과세) ⇒ 수입 = 목표 소득금액 / (1-rate).
         목표가 0 이하면 비과세 한도인 기타소득금액 5만원에 해당하는 수입을 돌려준다. */
      if (t <= 0) return RULES.otherIncome.minimumTaxable / (1 - rate);
      return t / (1 - rate);
    }
    var preset = presetOf(input.industryId);
    var mode = input.expenseMode === "none" ? "zero" : (input.expenseMode === "rate" ? "custom" : (input.expenseMode || "simple"));
    if (mode === "zero") return t;
    if (mode === "custom") {
      if (input.customUnit === "won") return t + Math.max(0, num(input.customAmount));
      var cr = clamp(num(input.customRate != null ? input.customRate : preset.basic), 0, 0.98);
      return t / (1 - cr || 1);
    }
    if (mode === "standard") {
      var sr = clamp(num(input.standardRatePct), 0, 98) / 100;
      var major = Math.max(0, num(input.majorExpense));
      if (sr >= 1) return Infinity;
      return Math.max(0, (t + major) / (1 - sr));
    }
    var basic = input.basicRate != null ? num(input.basicRate) : preset.basic;
    var excess = input.excessRate != null ? num(input.excessRate) : preset.excess;
    var th = RULES.simpleExpense.revenueThreshold;
    var atThreshold = th * (1 - basic);
    if (t <= atThreshold) return t / (1 - basic || 1);
    if (excess >= 1) return Infinity;
    return th + (t - atThreshold) / (1 - excess);
  }

  /** 부업 수입이 기준선을 넘는지 빠르게 보는 지표 묶음 */
  function thresholds(input) {
    var biz5000 = revenueLimit(input, RULES.health.dependentBusinessLimit);
    var inc2000 = revenueLimit(input, RULES.health.dependentIncomeLimit);
    return {
      businessDependentLimit: biz5000,
      incomeDependentLimit: inc2000,
      incomeEmployeeLimit: inc2000
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 7. 표시용 포맷터
   * ──────────────────────────────────────────────────────────── */
  function comma(n) {
    var v = Math.round(num(n));
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-" : "") + s;
  }
  /** 원 → "1,234만 5,600원" 형태의 짧은 표기 */
  function shortWon(n) {
    var v = Math.round(num(n));
    var sign = v < 0 ? "-" : "";
    v = Math.abs(v);
    if (v < 10000) return sign + comma(v) + "원";
    var man = Math.floor(v / 10000);
    var rest = v % 10000;
    if (man >= 10000) {
      var eok = Math.floor(man / 10000);
      var manRest = man % 10000;
      return sign + eok + "억" + (manRest ? " " + comma(manRest) + "만" : "") + (rest ? " " + comma(rest) + "원" : "원");
    }
    return sign + comma(man) + "만" + (rest ? " " + comma(rest) + "원" : "원");
  }
  /** 퍼센트 표기 (소수 1자리) */
  function percent(x, digits) {
    var d = digits == null ? 1 : digits;
    var v = num(x) * 100;
    return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + "%";
  }

  return {
    RULES: RULES,
    INDUSTRIES: INDUSTRIES,
    // 계산
    earnedDeductionAmount: earnedDeductionAmount,
    laborIncomeOf: laborIncomeOf,
    businessIncome: businessIncome,
    otherIncome: otherIncome,
    applyBrackets: applyBrackets,
    employeeSocialInsurance: employeeSocialInsurance,
    laborTaxCredit: laborTaxCredit,
    childTaxCredit: childTaxCredit,
    taxOn: taxOn,
    compareSideIncome: compareSideIncome,
    compareWithholdingTypes: compareWithholdingTypes,
    healthInsurance: healthInsurance,
    revenueLimit: revenueLimit,
    thresholds: thresholds,
    presetOf: presetOf,
    // 표시
    comma: comma,
    shortWon: shortWon,
    percent: percent,
    // 내부 유틸(테스트용)
    _util: { floorTo: floorTo, clamp: clamp, num: num }
  };
});
