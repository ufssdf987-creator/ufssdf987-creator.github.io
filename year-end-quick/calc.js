/*!
 * calc.js — 2026년 연말정산 환급액 10초 진단 엔진
 * ---------------------------------------------------------------
 * 총급여·기납부세액·카드·월세·연금저축·고향사랑기부금만으로
 * 예상 결정세액과 환급(추납)액을 계산합니다. DOM에 의존하지 않아
 * 브라우저(app.js)와 테스트(QuickJS)에서 같은 코드를 씁니다.
 *
 * 기준 확인일: 2026-12-07 (2026년 귀속)
 *  - 소득세법 제47조(근로소득공제, 한도 2,000만원) · 제50조(기본공제 1인당 150만원)
 *    · 제52조(국민연금·건강보험·고용보험료 소득공제) · 제55조(기본세율 8구간)
 *    · 제59조(근로소득세액공제) · 제59조의2(자녀세액공제)
 *  - 소득세법 제59조의2(자녀세액공제): 1명 25만 · 2명 55만 · 3명 이상 55만 + 2명 초과 1명당 40만
 *      대상은 기본공제대상 자녀·손자녀 중 2026년 귀속 기준 9세 이상
 *      (2006~2016년생, 2017년생은 부칙으로 제외 — 법률 제21548호, 2026.4.21. 부칙 제2조②③)
 *      2027년 귀속부터는 10세 이상으로 한 살 올라갑니다.
 *  - 조세특례제한법 제126조의2 제10항(2025.12.23 개정, 2026년 사용분부터):
 *      신용카드 등 소득공제 기본한도는 총급여 7천만원 이하 300만원·초과 250만원이고,
 *      자녀등(20세 이하·소득 100만원 이하·다른 사람 기본공제 대상이 아닌 직계비속)이 있으면
 *      7천만원 이하 350만원(1명)·400만원(2명 이상), 초과 275만원(1명)·300만원(2명 이상)입니다.
 *      제11항의 전통시장·대중교통·문화체육 추가한도는 이 계산기에서 다루지 않습니다.
 *  - 2026.12.2. 국회 본회의를 통과한 세법개정안(월세 한도 1,400만원 등)은
 *    2027.1.1. 이후분부터 적용되므로 이 계산(2026년 귀속)에는 반영하지 않습니다.
 *    · 제59조의3(연금계좌 세액공제 900만원 한도) · 제95조의2(월세액 세액공제)
 *    · 조세특례제한법 제126조의2(신용카드 등 소득공제)의 2026.12.2. 통과분 · 제95조의2(고향사랑기부금)
 *      (카드 한도 자녀 가산은 위 2025.12.23 개정분으로 2026년 사용분부터 이미 적용)
 *  - 2026년 4대보험료율: 국민연금 9.5%(근로자 4.75%), 건강보험 7.19%(3.595%),
 *    장기요양 0.9448%(0.4724%), 고용보험 1.8%(0.9%)
 *
 * 모든 결과는 참고용 모의 계산입니다. 회사가 떼는 근로소득 간이세액표,
 * 부양가족 인정 범위, 연금계좌·기부금 한도, 다른 소득 유무에 따라 달라집니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.YearEndQuickCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var RULES = {
    year: 2026,
    verifiedAt: "2026-12-07",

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

    /* 신용카드 등 소득공제 — 총급여의 25% 초과분, 사용 수단별 공제율
       기본한도는 총급여 7천만원 이하 300만·초과 250만, 자녀 수에 따라 가산 */
    card: {
      thresholdRate: 0.25,
      credit: 0.15,
      check: 0.30,
      salaryBreak: 70000000,
      baseLimit: {
        under: { none: 3000000, one: 3500000, many: 4000000 },
        over: { none: 2500000, one: 2750000, many: 3000000 }
      }
    },

    /* 연금계좌 세액공제 — 900만원(연금저축 단독 600만원) 한도 */
    pension: { limit: 9000000, savingsLimit: 6000000, rateLow: 0.165, rateHigh: 0.132, threshold: 55000000 },

    /* 월세액 세액공제 — 연 1,000만원 한도, 총급여 8,000만원 이하 */
    rent: { limit: 10000000, rateLow: 0.17, rateHigh: 0.15, threshold: 55000000, incomeCap: 80000000 },

    /* 고향사랑기부금 — 10만원까지 100/110, 초과분 40% */
    donation: { first: 100000, rateFirst: 100 / 110, rateOver: 0.40, limit: 20000000 },

    laborCredit: { threshold: 1300000, rateLow: 0.55, baseHigh: 715000, rateHigh: 0.30 },

    /* 자녀세액공제 — 소득세법 제59조의2 제1항 (2026년 귀속 9세 이상, 2017년생 제외) */
    childTaxCredit: {
      first: 250000,
      second: 550000,
      extra: 400000,
      minAge: 9,
      maxAge: 20,
      fromBirthYear: 2006,
      toBirthYear: 2016
    },

    social: {
      npsRate: 0.0475,
      npsMonthlyCap: 6590000,
      npsMonthlyFloor: 410000,
      healthRate: 0.03595,
      ltcRate: 0.004724,
      employmentRate: 0.009
    }
  };

  /* ── 유틸 ───────────────────────────────────────────────── */
  function floorTo(n, unit) {
    if (!isFinite(n)) return 0;
    return Math.floor((n + 1e-6) / unit) * unit;
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }
  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v == null ? 0 : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }

  /* ── 1. 근로소득공제 ────────────────────────────────────── */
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

  /* ── 2. 4대보험료(근로자 부담, 연) 추정 ─────────────────── */
  function employeeSocialAnnual(gross) {
    var g = Math.max(0, num(gross));
    if (g <= 0) return { nps: 0, health: 0, ltc: 0, employment: 0, total: 0 };
    var m = g / 12;
    var npsBase = clamp(m, RULES.social.npsMonthlyFloor, RULES.social.npsMonthlyCap);
    var nps = floorTo(npsBase * RULES.social.npsRate, 10) * 12;
    var health = floorTo(m * RULES.social.healthRate, 10) * 12;
    var ltc = floorTo(m * RULES.social.ltcRate, 1) * 12;
    var employment = floorTo(m * RULES.social.employmentRate, 10) * 12;
    return { nps: nps, health: health, ltc: ltc, employment: employment, total: nps + health + ltc + employment };
  }

  /* ── 3. 신용카드 등 소득공제 ────────────────────────────── */
  function childBucket(children) {
    var n = Math.max(0, Math.floor(num(children)));
    return n <= 0 ? "none" : (n === 1 ? "one" : "many");
  }

  /** 총급여·자녀 수로 정해지는 신용카드 등 소득공제 기본한도 */
  function cardLimit(gross, children) {
    var s = Math.max(0, num(gross));
    var over70 = s > RULES.card.salaryBreak;
    var key = childBucket(children);
    var table = over70 ? RULES.card.baseLimit.over : RULES.card.baseLimit.under;
    var limit = table[key];
    return {
      limit: limit,
      baseLimit: table.none,
      childAdd: limit - table.none,
      over70: over70,
      children: Math.max(0, Math.floor(num(children)))
    };
  }

  function cardDeduction(gross, creditSpend, checkSpend, children) {
    var g = Math.max(0, num(gross));
    var credit = Math.max(0, num(creditSpend));
    var check = Math.max(0, num(checkSpend));
    var spend = credit + check;
    var lim = cardLimit(g, children);
    if (g <= 0 || spend <= 0) {
      return { spend: spend, threshold: g * RULES.card.thresholdRate, eligible: 0, creditPart: 0, checkPart: 0, deduction: 0, limit: lim.limit, baseLimit: lim.baseLimit, childAdd: lim.childAdd, over70: lim.over70, children: lim.children, capped: false };
    }
    var threshold = g * RULES.card.thresholdRate;
    var left = Math.max(0, threshold - credit);      // 문턱은 신용카드부터 차감
    var creditEligible = Math.max(0, credit - threshold);
    var checkEligible = Math.max(0, check - left);
    var raw = creditEligible * RULES.card.credit + checkEligible * RULES.card.check;
    var limit = lim.limit;
    var deduction = Math.min(raw, limit);
    return {
      spend: spend,
      threshold: threshold,
      eligible: spend - threshold > 0 ? spend - threshold : 0,
      creditPart: creditEligible * RULES.card.credit,
      checkPart: checkEligible * RULES.card.check,
      deduction: deduction,
      limit: limit,
      baseLimit: lim.baseLimit,
      childAdd: lim.childAdd,
      over70: lim.over70,
      children: lim.children,
      capped: raw > limit
    };
  }

  /* ── 4. 세율 ────────────────────────────────────────────── */
  function applyBrackets(taxBase) {
    var b = Math.max(0, floorTo(num(taxBase), 1000));
    var list = RULES.taxBrackets;
    var row = list[list.length - 1];
    for (var i = 0; i < list.length; i++) {
      if (b <= list[i].upTo) { row = list[i]; break; }
    }
    return {
      taxBase: b,
      rate: row.rate,
      ratePercent: row.rate * 100,
      label: row.label,
      tax: Math.max(0, floorTo(b * row.rate - row.progressive, 10))
    };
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

  /* ── 5. 세액공제 항목 ───────────────────────────────────── */
  function pensionCredit(gross, paid) {
    var p = Math.max(0, num(paid));
    var limit = RULES.pension.limit;
    var used = Math.min(p, limit);
    var rate = num(gross) <= RULES.pension.threshold ? RULES.pension.rateLow : RULES.pension.rateHigh;
    return { paid: p, used: used, rate: rate, credit: floorTo(used * rate, 10), remaining: Math.max(0, limit - used) };
  }

  function rentCredit(gross, paid) {
    var g = Math.max(0, num(gross));
    var p = Math.max(0, num(paid));
    if (g > RULES.rent.incomeCap || p <= 0) {
      return { paid: p, used: 0, rate: 0, credit: 0, eligible: g <= RULES.rent.incomeCap && g > 0, remaining: 0 };
    }
    var used = Math.min(p, RULES.rent.limit);
    var rate = g <= RULES.rent.threshold ? RULES.rent.rateLow : RULES.rent.rateHigh;
    return { paid: p, used: used, rate: rate, credit: floorTo(used * rate, 10), eligible: true, remaining: Math.max(0, RULES.rent.limit - used) };
  }

  function donationCredit(paid) {
    var p = clamp(num(paid), 0, RULES.donation.limit);
    if (p <= 0) return { paid: 0, first: 0, over: 0, credit: 0 };
    var first = Math.min(p, RULES.donation.first);
    var over = Math.max(0, p - RULES.donation.first);
    return {
      paid: p,
      first: first,
      over: over,
      credit: floorTo(first * RULES.donation.rateFirst + over * RULES.donation.rateOver, 10)
    };
  }

  /* ── 6. 본 계산 ─────────────────────────────────────────── */
  /**
   * input = {
   *   gross, withheld, dependents, children, creditChildren,
   *   cardCredit, cardCheck, rent, pension, donation,
   *   insurance, useAutoInsurance, useStandardCredit
   * }
   *  - children       : 20세 이하 자녀등 수 — 신용카드 등 소득공제 한도 가산
   *  - creditChildren : 그중 9세 이상 — 자녀세액공제 대상 (생략하면 children)
   */
  function calc(input) {
    input = input || {};
    var gross = Math.max(0, num(input.gross));
    var dependents = clamp(Math.floor(num(input.dependents)), 0, 20);
    var children = clamp(Math.floor(num(input.children)), 0, 20);
    var creditChildren = Math.min(
      children,
      clamp(Math.floor(num(input.creditChildren == null ? children : input.creditChildren)), 0, 20)
    );

    var earned = earnedDeduction(gross);
    var laborIncome = Math.max(0, gross - earned);

    var social = employeeSocialAnnual(gross);
    var useAuto = input.useAutoInsurance !== false;
    var insurance = useAuto ? social.total : Math.max(0, num(input.insurance));

    var card = cardDeduction(gross, input.cardCredit, input.cardCheck, children);
    var basic = (1 + dependents) * RULES.basicDeduction;
    var incomeDeduction = basic + insurance + card.deduction;
    var taxBaseRaw = Math.max(0, laborIncome - incomeDeduction);
    var bracket = applyBrackets(taxBaseRaw);
    var calculatedTax = bracket.tax;

    var laborCredit = laborTaxCredit(calculatedTax, gross);
    var childCredit = childTaxCredit(creditChildren);

    var pension = pensionCredit(gross, input.pension);
    var rent = rentCredit(gross, input.rent);
    var donation = donationCredit(input.donation);

    /* 표준세액공제 13만원과 특별세액공제(월세·기부금) 중 큰 쪽만 적용 */
    var special = rent.credit + donation.credit;
    var useStandard = input.useStandardCredit !== false;
    var standardApplied = useStandard && RULES.standardCredit > special;
    var specialApplied = !standardApplied;
    var creditTotal = laborCredit + childCredit + pension.credit +
      (standardApplied ? RULES.standardCredit : special);

    var determined = Math.max(0, calculatedTax - creditTotal);
    var localTax = floorTo(determined * RULES.localTaxRate, 10);
    var totalTax = determined + localTax;

    var withheld = Math.max(0, num(input.withheld));
    var hasWithheld = withheld > 0;
    var refund = hasWithheld ? withheld - totalTax : null;

    return {
      year: RULES.year,
      input: {
        gross: gross, withheld: withheld, dependents: dependents, children: children,
        creditChildren: creditChildren,
        cardCredit: Math.max(0, num(input.cardCredit)), cardCheck: Math.max(0, num(input.cardCheck)),
        rent: Math.max(0, num(input.rent)), pension: Math.max(0, num(input.pension)),
        donation: Math.max(0, num(input.donation)), useAutoInsurance: useAuto
      },
      earned: earned,
      laborIncome: laborIncome,
      social: social,
      insurance: insurance,
      basic: basic,
      card: card,
      incomeDeduction: incomeDeduction,
      incomeDeductionRate: gross > 0 ? incomeDeduction / gross : 0,
      bracket: bracket,
      calculatedTax: calculatedTax,
      credits: {
        labor: laborCredit,
        child: childCredit,
        pension: pension,
        rent: rent,
        donation: donation,
        standard: standardApplied ? RULES.standardCredit : 0,
        standardApplied: standardApplied,
        special: specialApplied ? special : 0,
        total: creditTotal
      },
      determined: determined,
      localTax: localTax,
      totalTax: totalTax,
      withheld: withheld,
      hasWithheld: hasWithheld,
      refund: refund,
      effectiveRate: gross > 0 ? (calculatedTax / gross) : 0,
      finalRate: gross > 0 ? (totalTax / gross) : 0
    };
  }

  /* 기납부세액을 모를 때: 추가 공제 없이 원천징수된 것으로 보고 추정 */
  function estimateWithheld(input) {
    input = input || {};
    var plain = calc({
      gross: input.gross,
      dependents: input.dependents,
      children: input.children,
      creditChildren: input.creditChildren,
      useAutoInsurance: input.useAutoInsurance !== false,
      insurance: input.insurance,
      useStandardCredit: true
    });
    return plain.totalTax;
  }

  /* 절세 시뮬레이션: 특정 항목을 늘렸을 때 환급액 변화 */
  function withExtra(input, extra) {
    var merged = {};
    for (var k in input) if (Object.prototype.hasOwnProperty.call(input, k)) merged[k] = input[k];
    for (var j in (extra || {})) if (Object.prototype.hasOwnProperty.call(extra, j)) merged[j] = extra[j];
    return calc(merged);
  }

  function verdict(refund) {
    if (refund === null || typeof refund === "undefined") return { key: "unknown", label: "기납부 입력 필요" };
    if (refund >= 500000) return { key: "big", label: "큰 환급" };
    if (refund >= 100000) return { key: "refund", label: "환급" };
    if (refund > -100000) return { key: "zero", label: "거의 0원" };
    return { key: "due", label: "추가 납부" };
  }

  return {
    RULES: RULES,
    earnedDeduction: earnedDeduction,
    employeeSocialAnnual: employeeSocialAnnual,
    cardLimit: cardLimit,
    cardDeduction: cardDeduction,
    applyBrackets: applyBrackets,
    laborTaxCredit: laborTaxCredit,
    childTaxCredit: childTaxCredit,
    pensionCredit: pensionCredit,
    rentCredit: rentCredit,
    donationCredit: donationCredit,
    calc: calc,
    estimateWithheld: estimateWithheld,
    withExtra: withExtra,
    verdict: verdict
  };
});
