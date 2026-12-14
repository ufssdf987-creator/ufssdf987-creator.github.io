/*!
 * CTCalc — 2026년 귀속 맞벌이 부부 연말정산 배분 최적화 엔진
 * ---------------------------------------------------------------
 * 부부 각자의 근로소득세를 계산하고, 부양가족·자녀·의료비·교육비를
 * 어느 쪽에 넣을 때 부부 합산 결정세액이 가장 작아지는지 찾습니다.
 * DOM에 의존하지 않아 브라우저(app.js)와 테스트(QuickJS)에서 같은 코드를 씁니다.
 *
 * 기준 확인일: 2026-12-13 (2027년 1~2월 연말정산 = 2026년 귀속)
 *  - 소득세법 제47조(근로소득공제), 제50조(기본공제), 제51조(경로우대),
 *    제55조(세율), 제59조(근로소득세액공제), 제59조의2(자녀세액공제),
 *    제59조의4(의료비·교육비), 제59조의4 제7항(표준세액공제)
 *  - 조세특례제한법 제126조의2(신용카드 등 소득공제, 2026.1.1 사용분)
 *  - 자녀세액공제 금액: 1명 25만 · 2명 55만 · 3명 이상 55만 + 2명 초과 1인당 40만
 *    (소득세법 제59조의2, 법률 제21548호 2026.4.21 개정)
 *    대상 연령: 2026년 귀속 9세 이상, 다만 2017년생은 부칙 제2조③으로 제외
 *    → 2026년 귀속 실질 대상은 2006~2016년생(10~20세)
 *  - 2026.12.2 국회 통과 세법개정안(2027년 이후분 적용)은 반영하지 않습니다.
 *
 * 모든 결과는 참고용 모의 계산입니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.CTCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ────────────────────────────────────────────────────────────
   * 1. 2026년 기준값
   * ──────────────────────────────────────────────────────────── */
  var RULES = {
    year: 2026,
    verifiedAt: "2026-12-13",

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
    localTaxRate: 0.10, // 개인지방소득세 = 소득세의 10%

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

    basicDeductionPerPerson: 1500000,
    elderlyExtra: 1000000,        // 경로우대 70세 이상 1인당
    standardTaxCredit: 130000,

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

    /* 근로소득세액공제 — 소득세법 제59조 제2항 */
    laborCredit: { threshold: 1300000, rateLow: 0.55, baseHigh: 715000, rateHigh: 0.30 },

    /* 신용카드 등 소득공제 — 조세특례제한법 제126조의2 (2026.1.1 사용분) */
    card: {
      thresholdRate: 0.25,
      creditRate: 0.15,
      debitRate: 0.30,
      salaryBreak: 70000000,
      baseLimit: {
        under: { none: 3000000, one: 3500000, many: 4000000 },
        over: { none: 2500000, one: 2750000, many: 3000000 }
      },
      addLimit: { under: 3000000, over: 2000000 }
    },

    /* 의료비 — 소득세법 제59조의4 제2항
     *  제1호 일반 부양가족 의료비 : 총급여 3% 초과분, 연 700만원 한도, 15%
     *  제2호 본인·6세 이하·65세 이상·장애인·산정특례 : 한도 없음, 15%
     *        (제1호가 3%에 못 미치면 그 부족분만 차감 — 같은 항 제2호 단서)
     *  제3호 미숙아·선천성이상아 20%, 제4호 난임시술비 30%는 이 계산기에서 다루지 않습니다. */
    medical: { thresholdRate: 0.03, rate: 0.15, generalCap: 7000000, exemptRate: 0.15 },  /* 난임 30%·미숙아 20%는 미반영 */

    /* 교육비 — 소득세법 제59조의4 제3항 */
    education: { rate: 0.15, schoolCap: 3000000, collegeCap: 9000000 }
  };

  /* ────────────────────────────────────────────────────────────
   * 2. 유틸
   * ──────────────────────────────────────────────────────────── */
  function floorTo(n, unit) {
    if (!isFinite(n)) return 0;
    var eps = 1e-6;
    return Math.floor((n + eps) / unit) * unit;
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }
  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v == null ? 0 : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }
  function won(n) { return floorTo(Math.abs(n), 10) * (n < 0 ? -1 : 1); }
  function round(n) { return Math.round(n); }

  /* ────────────────────────────────────────────────────────────
   * 3. 근로소득
   * ──────────────────────────────────────────────────────────── */
  function earnedDeductionAmount(grossSalary) {
    var g = Math.max(0, num(grossSalary));
    if (g <= 0) return 0;
    var d = 0;
    for (var i = 0; i < RULES.earnedDeduction.tiers.length; i++) {
      var t = RULES.earnedDeduction.tiers[i];
      if (g <= t.upTo) { d = t.base + (g - t.from) * t.rate; break; }
    }
    return clamp(d, 0, Math.min(RULES.earnedDeduction.cap, g));
  }

  function laborIncomeOf(grossSalary) {
    var g = Math.max(0, num(grossSalary));
    var ded = earnedDeductionAmount(g);
    return { gross: g, deduction: ded, income: g - ded };
  }

  /* ────────────────────────────────────────────────────────────
   * 4. 세율·세액공제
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
    if (n === 1) return RULES.childTaxCredit.first;
    if (n === 2) return RULES.childTaxCredit.second;
    return RULES.childTaxCredit.second + (n - 2) * RULES.childTaxCredit.extra;
  }

  /* ────────────────────────────────────────────────────────────
   * 5. 신용카드 등 소득공제 (명의자별)
   * ──────────────────────────────────────────────────────────── */
  function childBucket(children) {
    var n = Math.max(0, Math.floor(num(children)));
    return n <= 0 ? "none" : (n === 1 ? "one" : "many");
  }

  function cardLimits(salary, children) {
    var s = Math.max(0, num(salary));
    var over = s > RULES.card.salaryBreak;
    var key = childBucket(children);
    return {
      threshold: floorTo(s * RULES.card.thresholdRate, 10),
      baseLimit: over ? RULES.card.baseLimit.over[key] : RULES.card.baseLimit.under[key],
      addLimit: over ? RULES.card.addLimit.over : RULES.card.addLimit.under,
      over70: over
    };
  }

  /**
   * 한 사람의 카드 사용액 → 소득공제.
   * input = { salary, children, credit, check }
   *  - credit: 신용카드 사용분 (15%)
   *  - check : 체크·직불·선불카드 + 현금영수증 (30%)
   *  - 최저사용금액(총급여 25%)은 신용카드 → 체크·현금 순서로 차감
   *  - 전통시장·대중교통·문화체육 추가공제는 입력에 없으므로 0으로 둡니다.
   */
  function cardDeduction(input) {
    input = input || {};
    var salary = Math.max(0, num(input.salary));
    var children = Math.max(0, Math.floor(num(input.children)));
    var limits = cardLimits(salary, children);
    var credit = Math.max(0, num(input.credit));
    var check = Math.max(0, num(input.check));
    var total = credit + check;

    var rem = limits.threshold;
    var useCredit = Math.min(credit, rem); rem -= useCredit;
    var useCheck = Math.min(check, rem); rem -= useCheck;

    var taxableCredit = Math.max(0, credit - useCredit);
    var taxableCheck = Math.max(0, check - useCheck);
    var raw = taxableCredit * RULES.card.creditRate + taxableCheck * RULES.card.debitRate;
    var finalDed = floorTo(Math.min(raw, limits.baseLimit), 10);

    return {
      salary: salary,
      total: total,
      threshold: limits.threshold,
      thresholdGap: Math.max(0, limits.threshold - total),
      overThreshold: Math.max(0, total - limits.threshold),
      baseLimit: limits.baseLimit,
      taxableCredit: taxableCredit,
      taxableCheck: taxableCheck,
      raw: raw,
      final: finalDed,
      lostByLimit: Math.max(0, floorTo(raw, 10) - finalDed)
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 6. 한 사람의 연말정산 계산서
   * ──────────────────────────────────────────────────────────── */
  /**
   * p = {
   *   gross, dependents, elderly, childrenBasic, childrenCredit,
   *   cardCredit, cardCheck, medical, education, paid
   * }
   */
  function evaluatePerson(p) {
    p = p || {};
    var gross = Math.max(0, num(p.gross));
    var dependents = Math.max(0, Math.floor(num(p.dependents)));
    var elderly = Math.min(dependents, Math.max(0, Math.floor(num(p.elderly))));
    var childrenBasic = Math.max(0, Math.floor(num(p.childrenBasic)));
    var childrenCredit = Math.min(childrenBasic, Math.max(0, Math.floor(num(p.childrenCredit))));

    var labor = laborIncomeOf(gross);
    var basicDeduction = RULES.basicDeductionPerPerson * (1 + dependents + childrenBasic);
    var elderlyDeduction = RULES.elderlyExtra * elderly;
    var card = cardDeduction({
      salary: gross, children: childrenBasic,
      credit: p.cardCredit, check: p.cardCheck
    });

    var deductionTotal = basicDeduction + elderlyDeduction + card.final;
    var brackets = applyBrackets(Math.max(0, labor.income - deductionTotal));

    var laborCredit = laborTaxCredit(brackets.tax, gross);
    var childCredit = childTaxCredit(childrenCredit);

    /* 제1호 일반 부양가족 의료비 — 총급여 3% 초과분만, 연 700만원 한도 */
    var medicalPaid = Math.max(0, num(p.medical));
    var medicalThreshold = floorTo(gross * RULES.medical.thresholdRate, 10);
    var medicalBase = Math.min(Math.max(0, medicalPaid - medicalThreshold), RULES.medical.generalCap);
    var medicalGeneralCredit = floorTo(medicalBase * RULES.medical.rate, 10);

    /* 제2호 본인·6세 이하·65세 이상·장애인·산정특례 의료비 — 한도 없음.
     * 다만 제1호 의료비가 총급여 3%에 못 미치면 그 부족분만 빼고 공제합니다. */
    var medicalExemptPaid = Math.max(0, num(p.medicalExempt));
    var medicalShortfall = Math.max(0, medicalThreshold - medicalPaid);
    var medicalExemptBase = Math.max(0, medicalExemptPaid - medicalShortfall);
    var medicalExemptCredit = floorTo(medicalExemptBase * RULES.medical.exemptRate, 10);

    var medicalCredit = medicalGeneralCredit + medicalExemptCredit;

    var educationBase = Math.max(0, num(p.education));
    var educationCredit = floorTo(educationBase * RULES.education.rate, 10);

    /* 의료비·교육비를 하나도 신청하지 않으면 표준세액공제 13만원 */
    var standardCredit = (medicalPaid <= 0 && medicalExemptPaid <= 0 && educationBase <= 0) ? RULES.standardTaxCredit : 0;

    var creditCalculated = laborCredit + childCredit + medicalCredit + educationCredit + standardCredit;
    var creditApplied = Math.min(creditCalculated, brackets.tax);
    var creditWasted = Math.max(0, creditCalculated - creditApplied);
    var decided = Math.max(0, brackets.tax - creditApplied);
    var local = floorTo(decided * RULES.localTaxRate, 10);
    var paid = Math.max(0, num(p.paid));
    var refund = paid > 0 ? paid - decided : 0;

    return {
      gross: gross,
      laborDeduction: labor.deduction,
      laborIncome: labor.income,
      basicDeduction: basicDeduction,
      elderlyDeduction: elderlyDeduction,
      cardDeduction: card.final,
      card: card,
      deductionTotal: deductionTotal,
      taxBase: brackets.taxBase,
      marginalRate: brackets.rate,
      marginalPercent: brackets.ratePercent,
      bracketLabel: brackets.label,
      calculatedTax: brackets.tax,
      laborCredit: laborCredit,
      childCredit: childCredit,
      medicalCredit: medicalCredit,
      medicalBase: medicalBase,
      medicalThreshold: medicalThreshold,
      medicalGeneralCredit: medicalGeneralCredit,
      medicalExemptPaid: medicalExemptPaid,
      medicalExemptBase: medicalExemptBase,
      medicalExemptCredit: medicalExemptCredit,
      medicalShortfall: medicalShortfall,
      educationCredit: educationCredit,
      standardCredit: standardCredit,
      creditCalculated: creditCalculated,
      creditApplied: creditApplied,
      creditWasted: creditWasted,
      decided: decided,
      local: local,
      totalWithLocal: decided + local,
      paid: paid,
      refund: refund,
      childrenBasic: childrenBasic,
      childrenCredit: childrenCredit,
      dependents: dependents,
      elderly: elderly
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 7. 부부 합산 — 배분 시나리오
   * ──────────────────────────────────────────────────────────── */
  function baseInput(input) {
    input = input || {};
    var children = clamp(Math.floor(num(input.children)), 0, 8);
    return {
      grossA: Math.max(0, num(input.grossA)),
      grossB: Math.max(0, num(input.grossB)),
      children: children,
      creditChildren: clamp(Math.floor(num(input.creditChildren)), 0, children),
      dependents: clamp(Math.floor(num(input.dependents)), 0, 8),
      elderly: clamp(Math.floor(num(input.elderly)), 0, clamp(Math.floor(num(input.dependents)), 0, 8)),
      medical: Math.max(0, num(input.medical)),
      medicalExempt: Math.max(0, num(input.medicalExempt)),   /* 본인·65세 이상·장애인 등 한도 없는 의료비 */
      education: Math.max(0, num(input.education)),
      collegeChildren: clamp(Math.floor(num(input.collegeChildren)), 0, children),
      cardCreditA: Math.max(0, num(input.cardCreditA)),
      cardCheckA: Math.max(0, num(input.cardCheckA)),
      cardCreditB: Math.max(0, num(input.cardCreditB)),
      cardCheckB: Math.max(0, num(input.cardCheckB)),
      paidA: Math.max(0, num(input.paidA)),
      paidB: Math.max(0, num(input.paidB))
    };
  }

  /** 교육비 공제한도 — 초·중·고·보육 1인 300만, 대학 1인 900만 */
  function educationCap(input) {
    var inx = baseInput(input);
    var nonCollege = Math.max(0, inx.children - inx.collegeChildren);
    return RULES.education.schoolCap * nonCollege + RULES.education.collegeCap * inx.collegeChildren;
  }

  /**
   * 한 배분안을 평가합니다.
   * alloc = { depsA, elderlyA, childrenA, creditChildrenA, medicalA, eduShareA }
   */
  function evaluateAllocation(input, alloc) {
    var inx = baseInput(input);
    var a = alloc || {};
    var depsA = clamp(Math.floor(num(a.depsA)), 0, inx.dependents);
    var elderlyA = clamp(Math.floor(num(a.elderlyA)), 0, Math.min(depsA, inx.elderly));
    var childrenA = clamp(Math.floor(num(a.childrenA)), 0, inx.children);
    var creditChildrenA = clamp(Math.floor(num(a.creditChildrenA)), 0, Math.min(childrenA, inx.creditChildren));
    var medicalA = clamp(num(a.medicalA), 0, inx.medical);
    var medicalExemptA = clamp(num(a.medicalExemptA), 0, inx.medicalExempt);
    var eduShareA = clamp(num(a.eduShareA), 0, 1);

    var eduBaseTotal = Math.min(inx.education, educationCap(inx));
    var educationA = eduBaseTotal * eduShareA;
    var educationB = eduBaseTotal - educationA;

    var personA = evaluatePerson({
      gross: inx.grossA,
      dependents: depsA,
      elderly: elderlyA,
      childrenBasic: childrenA,
      childrenCredit: creditChildrenA,
      cardCredit: inx.cardCreditA,
      cardCheck: inx.cardCheckA,
      medical: medicalA,
      medicalExempt: medicalExemptA,
      education: educationA,
      paid: inx.paidA
    });
    var personB = evaluatePerson({
      gross: inx.grossB,
      dependents: inx.dependents - depsA,
      elderly: inx.elderly - elderlyA,
      childrenBasic: inx.children - childrenA,
      childrenCredit: inx.creditChildren - creditChildrenA,
      cardCredit: inx.cardCreditB,
      cardCheck: inx.cardCheckB,
      medical: inx.medical - medicalA,
      medicalExempt: inx.medicalExempt - medicalExemptA,
      education: educationB,
      paid: inx.paidB
    });

    return {
      alloc: {
        depsA: depsA,
        elderlyA: elderlyA,
        childrenA: childrenA,
        creditChildrenA: creditChildrenA,
        medicalA: medicalA,
        medicalExemptA: medicalExemptA,
        eduShareA: eduShareA
      },
      a: personA,
      b: personB,
      decided: personA.decided + personB.decided,
      local: personA.local + personB.local,
      total: personA.decided + personB.decided + personA.local + personB.local
    };
  }

  /** 한쪽에 전부 몰아주기 (side = "A" | "B") */
  function allocationTo(input, side) {
    var inx = baseInput(input);
    var all = side === "B";
    return {
      depsA: all ? 0 : inx.dependents,
      elderlyA: all ? 0 : inx.elderly,
      childrenA: all ? 0 : inx.children,
      creditChildrenA: all ? 0 : inx.creditChildren,
      medicalA: all ? 0 : inx.medical,
      medicalExemptA: all ? 0 : inx.medicalExempt,
      eduShareA: all ? 0 : 1
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 8. 최적 배분 탐색
   * ──────────────────────────────────────────────────────────── */
  function candidateList(total, extra) {
    var t = Math.max(0, total);
    var out = [0, t];
    if (t <= 0) return [0];
    var i;
    for (i = 0; i < extra.length; i++) {
      if (extra[i] > 0 && extra[i] < t) out.push(extra[i]);
    }
    /* 거친 격자 — 문턱·한도 사이 어딘가에 최적이 있을 때를 대비 */
    var steps = 16;
    for (i = 1; i < steps; i++) out.push(t * i / steps);
    /* 중복 제거 + 원 단위 정리 */
    var seen = {}, uniq = [];
    for (i = 0; i < out.length; i++) {
      var v = Math.max(0, Math.min(t, floorTo(out[i], 1000)));
      if (!seen[v]) { seen[v] = 1; uniq.push(v); }
    }
    return uniq;
  }

  function optimize(input) {
    var inx = baseInput(input);
    var gA = inx.grossA, gB = inx.grossB;

    var medExtra = [
      floorTo(gA * RULES.medical.thresholdRate, 10),
      floorTo(gB * RULES.medical.thresholdRate, 10),
      floorTo(gA * RULES.medical.thresholdRate, 10) + RULES.medical.generalCap,
      floorTo(gB * RULES.medical.thresholdRate, 10) + RULES.medical.generalCap,
      inx.medical - floorTo(gA * RULES.medical.thresholdRate, 10),
      inx.medical - floorTo(gB * RULES.medical.thresholdRate, 10)
    ];
    var medCands = candidateList(inx.medical, medExtra);

    /* 한도 없는 의료비는 문턱·한도가 없어 배분에 따라 공제액이 선형으로 움직입니다.
     * 끝값(0·전부)과 8칸 격자만 봐도 최적을 놓치지 않으면서 탐색량을 작게 유지합니다. */
    var medExemptCands = [];
    (function () {
      var t = inx.medicalExempt;
      if (t <= 0) { medExemptCands = [0]; return; }
      var out = [0, t], i;
      for (i = 1; i < 8; i++) out.push(t * i / 8);
      var seen = {}, uniq = [];
      for (i = 0; i < out.length; i++) {
        var v = Math.max(0, Math.min(t, floorTo(out[i], 1000)));
        if (!seen[v]) { seen[v] = 1; uniq.push(v); }
      }
      medExemptCands = uniq;
    })();

    var eduCands = [];
    var steps = 10;
    for (var s = 0; s <= steps; s++) eduCands.push(s / steps);

    var best = null;
    var evals = 0;
    var d, e, c, x, mi, xi, ei;

    for (d = 0; d <= inx.dependents; d++) {
      var elMax = Math.min(d, inx.elderly);
      for (e = 0; e <= elMax; e++) {
        for (c = 0; c <= inx.children; c++) {
          var creditMaxA = Math.min(c, inx.creditChildren);
          var creditB = inx.creditChildren;
          for (x = 0; x <= creditMaxA; x++) {
            /* B가 맡는 자녀 중 자녀세액공제 대상이 남는지 확인 */
            if (creditB - x > inx.children - c) continue;
            for (mi = 0; mi < medCands.length; mi++) {
              for (xi = 0; xi < medExemptCands.length; xi++) {
                for (ei = 0; ei < eduCands.length; ei++) {
                  evals++;
                  var res = evaluateAllocation(inx, {
                    depsA: d,
                    elderlyA: e,
                    childrenA: c,
                    creditChildrenA: x,
                    medicalA: medCands[mi],
                    medicalExemptA: medExemptCands[xi],
                    eduShareA: eduCands[ei]
                  });
                  /* 합산 결정세액 최소 → 같으면 세액공제를 덜 버리는 쪽 */
                  var score = res.decided * 1000 + res.a.creditWasted + res.b.creditWasted;
                  if (best === null || score < best.score) {
                    best = { score: score, result: res };
                  }
                }
              }
            }
          }
        }
      }
    }

    return { best: best.result, evals: evals };
  }

  /* ────────────────────────────────────────────────────────────
   * 9. 항목별 추천과 이유 — 실제로 반대쪽에 넣어 다시 계산해 차이를 냅니다
   * ──────────────────────────────────────────────────────────── */
  function fmtMan(wonValue) {
    var v = Math.round(Math.abs(num(wonValue)) / 10000);
    return (num(wonValue) < 0 ? "-" : "") + v.toLocaleString("ko-KR") + "만";
  }

  function wonText(v) {
    return Math.round(Math.abs(num(v))).toLocaleString("ko-KR") + "원";
  }

  /** 배분 금액 표기 — 1만원 미만은 '0원'처럼 금액 그대로 */
  function poolText(v) {
    var abs = Math.abs(num(v));
    return abs >= 10000 ? fmtMan(abs) + "원" : wonText(abs);
  }

  /** 이유 문장용 짧은 금액 — 1만원 이상은 만원 단위 */
  function shortWon(v) {
    var abs = Math.abs(num(v));
    return abs >= 10000 ? fmtMan(abs) + "원" : wonText(abs);
  }

  function marginalName(p) {
    return p.marginalPercent + "%";
  }

  /** 최적 배분에서 한 항목만 반대쪽으로 옮겼을 때의 합산 결정세액 */
  function flipDecided(inx, alloc, patch) {
    var alt = {
      depsA: alloc.depsA,
      elderlyA: alloc.elderlyA,
      childrenA: alloc.childrenA,
      creditChildrenA: alloc.creditChildrenA,
      medicalA: alloc.medicalA,
      medicalExemptA: alloc.medicalExemptA,
      eduShareA: alloc.eduShareA
    };
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) alt[k] = patch[k];
    }
    return evaluateAllocation(inx, alt).decided;
  }

  /** 공제를 받는 쪽이 왜 유리한지 한 줄로 설명합니다. */
  function whySentence(winner, loser) {
    var diff = Math.abs(winner.marginalRate - loser.marginalRate);
    if (loser.decided <= 0) {
      return "반대쪽은 이미 낼 세금이 0원이라 그 공제를 넣어도 깎을 세금이 없습니다.";
    }
    if (loser.decided < 1000000) {
      return "반대쪽은 결정세액이 " + shortWon(loser.decided) + "뿐이라 그 공제를 다 쓰지 못하고 일부가 사라집니다.";
    }
    if (diff > 0.0001) {
      return "한계세율이 " + marginalName(winner) + "와 " + marginalName(loser) + "로 달라, 높은 쪽에 넣을수록 같은 공제가 더 큰 세금을 깎습니다.";
    }
    return "두 사람의 한계세율이 같아 공제를 끝까지 쓸 수 있는 쪽(남은 세금이 많은 쪽)이 유리합니다.";
  }

  function deltaText(delta, altSide) {
    if (Math.abs(delta) < 1) {
      return "반대로 " + altSide + "에 넣어도 합산 결정세액이 같습니다.";
    }
    return "반대로 " + altSide + "에 전부 넣으면 부부 합산 결정세액이 " + shortWon(delta) + " 늘어납니다.";
  }

  function buildAllocationAdvice(input, best) {
    var inx = baseInput(input);
    var a = best.a, b = best.b;
    var alloc = best.alloc;
    var base = best.decided;
    var rows = [];

    /* 인적공제(부양가족) */
    if (inx.dependents > 0) {
      var depsA = alloc.depsA;
      var other = inx.dependents - depsA;
      var altDeps = depsA > 0 ? 0 : inx.dependents;
      var altElderly = depsA > 0 ? 0 : inx.elderly;
      var alt = flipDecided(inx, alloc, { depsA: altDeps, elderlyA: altElderly });
      var delta = alt - base;
      var where = depsA > 0 && other === 0 ? "A" : (other > 0 && depsA === 0 ? "B" : "나눠서");
      var winner = depsA >= other ? a : b;
      var loser = depsA >= other ? b : a;
      rows.push({
        key: "dependents",
        label: "부양가족 인적공제",
        who: Math.abs(delta) < 1 ? "무관" : where,
        count: inx.dependents + "명 (70세 이상 " + inx.elderly + "명)",
        reason: "1인당 150만원, 70세 이상은 100만원을 더 소득에서 뺍니다. " +
          (Math.abs(delta) < 1
            ? "어느 쪽에 넣어도 부부 합산 결정세액이 같습니다."
            : where + "에 넣을 때 가장 적습니다. " + deltaText(delta, where === "A" ? "B" : "A") + " " +
              whySentence(winner, loser))
      });
    }

    /* 자녀 — 기본공제 + 자녀세액공제 */
    if (inx.children > 0) {
      var kidsA = alloc.childrenA;
      var kidsB = inx.children - kidsA;
      var altKidsA = kidsA > 0 ? 0 : inx.children;
      var altCreditA = kidsA > 0 ? 0 : inx.creditChildren;
      var altK = flipDecided(inx, alloc, { childrenA: altKidsA, creditChildrenA: altCreditA });
      var deltaK = altK - base;
      var whereK = kidsA > 0 && kidsB === 0 ? "A" : (kidsB > 0 && kidsA === 0 ? "B" : "나눠서");
      var winnerK = kidsA >= kidsB ? a : b;
      var loserK = kidsA >= kidsB ? b : a;
      var splitLoss = (kidsA > 0 && kidsB > 0 && childTaxCredit(alloc.creditChildrenA) + childTaxCredit(inx.creditChildren - alloc.creditChildrenA) < childTaxCredit(inx.creditChildren));
      rows.push({
        key: "children",
        label: "자녀 기본공제 + 자녀세액공제",
        who: Math.abs(deltaK) < 1 ? "무관" : whereK,
        count: "기본공제 " + inx.children + "명 · 세액공제 대상 " + inx.creditChildren + "명",
        reason: "자녀 1명당 기본공제 150만원에 자녀세액공제(1명 25만·2명 55만·3명째부터 40만)가 붙습니다. " +
          (Math.abs(deltaK) < 1
            ? "어느 쪽에 넣어도 합산 결정세액이 같습니다."
            : whereK + "에 넣을 때 가장 적습니다. " + deltaText(deltaK, whereK === "A" ? "B" : "A") + " " +
              (splitLoss ? "자녀를 쪼개면 세액공제가 25만+25만=50만원으로 줄어 2명을 한 사람이 맡을 때보다 5만원 손해입니다." : whySentence(winnerK, loserK)))
      });
    }

    /* 의료비 — 일반(700만원 한도) + 한도 없는 의료비(본인·65세 이상·장애인·산정특례) */
    if (inx.medical > 0 || inx.medicalExempt > 0) {
      var medA = alloc.medicalA;
      var exA = alloc.medicalExemptA;
      var altM = flipDecided(inx, alloc, {
        medicalA: inx.medical - medA,
        medicalExemptA: inx.medicalExempt - exA
      });
      var deltaM = altM - base;
      var poolA = medA + exA;
      var poolTotal = inx.medical + inx.medicalExempt;
      var whereM = poolA >= poolTotal - 1 ? "A" : (poolA <= 1 ? "B" : "나눠서");
      var thA = floorTo(inx.grossA * RULES.medical.thresholdRate, 10);
      var thB = floorTo(inx.grossB * RULES.medical.thresholdRate, 10);
      var countM = [];
      if (inx.medical > 0) countM.push("일반 A " + poolText(medA) + " · B " + poolText(inx.medical - medA));
      if (inx.medicalExempt > 0) countM.push("한도없음 A " + poolText(exA) + " · B " + poolText(inx.medicalExempt - exA));
      var reasonM = inx.medical > 0
        ? "일반 부양가족 의료비는 총급여 3%를 넘는 금액만 15% 공제되고, 연 700만원(공제액 105만원)이 한도입니다. 문턱은 A " + fmtMan(thA) + "원, B " + fmtMan(thB) + "원입니다."
        : "일반 부양가족 의료비가 없어 문턱(총급여 3%) 전액을 한도 없는 의료비에서 먼저 뺍니다.";
      if (inx.medicalExempt > 0) {
        reasonM += " 본인·65세 이상·장애인·산정특례 의료비는 700만원 한도가 없습니다.";
      }
      reasonM += " " + (Math.abs(deltaM) < 1
        ? "어느 쪽에 넣어도 합산 결정세액이 같습니다."
        : "문턱이 낮은 쪽에 먼저 채우면 같은 병원비로 더 돌려받습니다. " + deltaText(deltaM, whereM === "B" ? "A" : "B"));
      rows.push({
        key: "medical",
        label: "의료비 세액공제",
        who: Math.abs(deltaM) < 1 ? "무관" : whereM,
        count: countM.join(" / "),
        reason: reasonM
      });
    }

    /* 교육비 */
    if (inx.education > 0) {
      var shareA = alloc.eduShareA;
      var altE = flipDecided(inx, alloc, { eduShareA: 1 - shareA });
      var deltaE = altE - base;
      var whereE = shareA > 0.99 ? "A" : (shareA < 0.01 ? "B" : "나눠서");
      var winnerE = shareA >= 0.5 ? a : b;
      var loserE = shareA >= 0.5 ? b : a;
      rows.push({
        key: "education",
        label: "교육비 세액공제",
        who: Math.abs(deltaE) < 1 ? "무관" : whereE,
        count: "A " + fmtMan(best.a.educationCredit) + "원 · B " + fmtMan(best.b.educationCredit) + "원 공제",
        reason: "문턱 없이 15%를 그대로 돌려받는 항목입니다. 그래서 한계세율보다 '산출세액이 남아 공제를 다 받을 수 있는지'가 중요합니다. " +
          (Math.abs(deltaE) < 1
            ? "어느 쪽에 넣어도 합산 결정세액이 같습니다."
            : (whereE === "나눠서"
                ? "A에 " + fmtMan(best.a.educationCredit) + "원, B에 " + fmtMan(best.b.educationCredit) + "원을 나눠 넣을 때 가장 적습니다. "
                : "A에 " + fmtMan(best.a.educationCredit) + "원, B에 " + fmtMan(best.b.educationCredit) + "원이 배분됩니다. ") +
              deltaText(deltaE, whereE === "B" ? "A" : "B") + " " + whySentence(winnerE, loserE))
      });
    }

    /* 카드 */
    if (inx.cardCreditA + inx.cardCheckA + inx.cardCreditB + inx.cardCheckB > 0) {
      rows.push({
        key: "card",
        label: "신용카드 등 소득공제",
        who: "명의자",
        count: "A " + fmtMan(inx.cardCreditA + inx.cardCheckA) + "원 · B " + fmtMan(inx.cardCreditB + inx.cardCheckB) + "원",
        reason: "카드 사용액은 실제 결제한 명의자에게만 공제됩니다. 배분으로 옮길 수 없으니, 총급여 25% 문턱을 넘기는 사람의 카드로 생활비를 모으는 것이 유일한 방법입니다. 가족카드는 주카드 명의자 사용액으로 잡힙니다."
      });
    }

    return rows;
  }

  function buildReasons(input, best, allA, allB) {
    var lines = [];
    var inx = baseInput(input);
    var a = best.a, b = best.b;

    if (a.creditWasted > 0 || b.creditWasted > 0) {
      var who = a.creditWasted > 0 ? "A" : "B";
      var amount = a.creditWasted > 0 ? a.creditWasted : b.creditWasted;
      lines.push(who + "는 산출세액보다 세액공제가 " + fmtMan(amount) + "원 많아 그만큼 공제가 사라집니다. 이 항목을 세금이 남는 쪽으로 옮기는 것이 첫 번째 절세입니다.");
    }
    if (inx.dependents > 0 || inx.children > 0) {
      var hi = a.marginalRate === b.marginalRate ? null : (a.marginalRate > b.marginalRate ? "A" : "B");
      lines.push(hi
        ? "소득공제(부양가족·자녀 기본공제)는 한계세율이 높은 " + hi + "(" + (hi === "A" ? a.marginalPercent : b.marginalPercent) + "%)에게 넣을수록 이득입니다."
        : "두 사람의 한계세율이 같아, 소득공제는 남은 세금이 많은 쪽에 넣어야 공제를 끝까지 씁니다.");
    }
    if (inx.medical > 0) {
      var thA = floorTo(inx.grossA * RULES.medical.thresholdRate, 10);
      var thB = floorTo(inx.grossB * RULES.medical.thresholdRate, 10);
      if (Math.abs(thA - thB) >= 10000) {
        lines.push("의료비 문턱(총급여 3%)은 A " + fmtMan(thA) + "원, B " + fmtMan(thB) + "원입니다. 문턱이 낮은 " + (thA < thB ? "A" : "B") + "에게 먼저 채우면 같은 병원비로 더 돌려받습니다.");
      }
    }
    if (inx.medicalExempt > 0) {
      lines.push("본인·6세 이하·65세 이상·장애인·산정특례 의료비 " + fmtMan(inx.medicalExempt) + "원은 700만원 한도가 없어 전액이 15% 공제 대상입니다. 일반 의료비가 총급여 3%에 못 미칠 때만 그 부족분이 빠집니다.");
    }
    if (a.decided + b.decided > 0 && (a.creditWasted + b.creditWasted) === 0) {
      lines.push("지금 배분은 두 사람 모두 세액공제를 하나도 버리지 않았습니다. 남은 카드·연금·월세 공제까지 챙기면 여기서 더 줄일 수 있습니다.");
    }
    if (!lines.length) {
      lines.push("두 사람의 소득 차이가 크지 않아 어디에 넣어도 합산 세액이 비슷합니다. 이럴 때는 카드 명의와 의료비 문턱만 확인하면 충분합니다.");
    }
    return lines.slice(0, 3);
  }

  /* ────────────────────────────────────────────────────────────
   * 10. 한 번에 계산
   * ──────────────────────────────────────────────────────────── */
  function run(input) {
    var inx = baseInput(input);
    var allA = evaluateAllocation(inx, allocationTo(inx, "A"));
    var allB = evaluateAllocation(inx, allocationTo(inx, "B"));
    var opt = optimize(inx);
    var best = opt.best;

    var saveVsA = allA.decided - best.decided;
    var saveVsB = allB.decided - best.decided;

    return {
      input: inx,
      allA: allA,
      allB: allB,
      best: best,
      savings: {
        vsA: saveVsA,
        vsB: saveVsB,
        vsABest: Math.max(saveVsA, saveVsB),
        max: Math.max(saveVsA, saveVsB)
      },
      advice: buildAllocationAdvice(inx, best),
      reasons: buildReasons(inx, best, allA, allB),
      educationCap: educationCap(inx),
      evals: opt.evals
    };
  }

  return {
    RULES: RULES,
    earnedDeductionAmount: earnedDeductionAmount,
    laborIncomeOf: laborIncomeOf,
    applyBrackets: applyBrackets,
    laborTaxCredit: laborTaxCredit,
    childTaxCredit: childTaxCredit,
    cardLimits: cardLimits,
    cardDeduction: cardDeduction,
    evaluatePerson: evaluatePerson,
    evaluateAllocation: evaluateAllocation,
    allocationTo: allocationTo,
    educationCap: educationCap,
    optimize: optimize,
    buildAllocationAdvice: buildAllocationAdvice,
    run: run,
    util: { floorTo: floorTo, num: num, won: won, round: round, clamp: clamp }
  };
});
