/*!
 * calc.js — 중도입사·중도퇴사·이직자 연말정산 계산 엔진 (2026년 귀속 기준)
 *
 * 근거
 *  · 소득세법 §137 (퇴직하는 달의 연말정산), §140 (공제신고서), §143 (원천징수영수증)
 *  · 소득세법 §138 (재취직자: 종전 근무지 소득 합산), 시행령 §197
 *  · 소득세법 §73 (5월 확정신고), 국세기본법 §45조의2 (경정청구 5년)
 *  · 국세청 「연말정산 종합 안내」: 근로기간이 1년 미만이어도 근로소득공제는 월할하지 않음,
 *    인적공제는 12월 31일 기준 요건으로 전액, 신용카드·의료비·교육비·보험료·주택자금은
 *    근로를 제공한 기간에 지출한 금액만 공제
 *  · 조세특례제한법 §126조의2 (신용카드 등 소득공제)
 */
(function (root) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-28',
    year: 2026,
    basicDeduction: 1500000,     // 기본공제 1명당
    standardCredit: 130000,      // 표준세액공제
    card: {
      threshold: 0.25,
      creditRate: 0.15,
      debitRate: 0.30,
      baseLimit: { low: [3000000, 3500000, 4000000], high: [2500000, 2750000, 3000000] },
      grossLine: 70000000
    },
    insurance: { rate: 0.12, cap: 1000000 },      // 보장성보험료 세액공제
    medical: { threshold: 0.03, rate: 0.15 },     // 의료비: 총급여 3% 초과분 15%
    pensionAccount: { lowRate: 0.15, highRate: 0.12, cap: 9000000, grossLine: 55000000 },
    donation: { rate: 0.15, highRate: 0.30, highFrom: 10000000 },
    earnedCredit: { lowTax: 1300000, lowRate: 0.55, base: 715000, highRate: 0.30 },
    brackets: [
      [14000000, 0.06, 0],
      [50000000, 0.15, 1260000],
      [88000000, 0.24, 5760000],
      [150000000, 0.35, 15440000],
      [300000000, 0.38, 19940000],
      [500000000, 0.40, 25940000],
      [1000000000, 0.42, 35940000],
      [Infinity, 0.45, 65940000]
    ]
  };

  function n(v) {
    if (typeof v === 'number') return isFinite(v) && v > 0 ? v : 0;
    if (typeof v === 'string') {
      var digits = v.replace(/[^0-9]/g, '');
      var f = parseFloat(digits);
      return isFinite(f) && f > 0 ? f : 0;
    }
    return 0;
  }

  function clampMonth(m) {
    var v = Math.floor(n(m));
    if (v < 1) return 1;
    if (v > 12) return 12;
    return v;
  }

  /** 근무월수 (시작월~종료월 포함) */
  function workMonths(startMonth, endMonth) {
    var s = clampMonth(startMonth);
    var e = clampMonth(endMonth);
    return e >= s ? e - s + 1 : 0;
  }

  /** 근로소득공제 (소득세법 §47) — 근무기간과 관계없이 총급여 기준 그대로 */
  function laborDeduction(gross) {
    var d;
    if (gross <= 5000000) d = gross * 0.7;
    else if (gross <= 15000000) d = 3500000 + (gross - 5000000) * 0.4;
    else if (gross <= 45000000) d = 7500000 + (gross - 15000000) * 0.15;
    else if (gross <= 100000000) d = 12000000 + (gross - 45000000) * 0.05;
    else d = 14750000 + (gross - 100000000) * 0.02;
    return Math.min(d, 20000000);
  }

  function bracketOf(base) {
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (base <= RULES.brackets[i][0]) {
        var b = RULES.brackets[i];
        return { rate: b[1], progressive: b[2] };
      }
    }
    var last = RULES.brackets[RULES.brackets.length - 1];
    return { rate: last[1], progressive: last[2] };
  }

  function grossTaxOf(base) {
    if (base <= 0) return 0;
    var b = bracketOf(base);
    return Math.max(0, base * b.rate - b.progressive);
  }

  /** 근로소득세액공제 (산출세액 기준, 총급여 한도) */
  function earnedIncomeCredit(tax, gross) {
    if (tax <= 0) return 0;
    var credit = tax <= RULES.earnedCredit.lowTax
      ? tax * RULES.earnedCredit.lowRate
      : RULES.earnedCredit.base + (tax - RULES.earnedCredit.lowTax) * RULES.earnedCredit.highRate;
    var cap;
    if (gross <= 33000000) cap = 740000;
    else if (gross <= 70000000) cap = Math.max(660000, 740000 - (gross - 33000000) * 0.008);
    else if (gross <= 120000000) cap = Math.max(500000, 660000 - (gross - 70000000) * 0.5);
    else cap = Math.max(200000, 500000 - (gross - 120000000) * 0.5);
    return Math.min(credit, cap);
  }

  /** 신용카드 등 소득공제 — 사용액은 '근로를 제공한 기간'의 지출만 넣습니다 */
  function cardDeduction(gross, credit, debit, dependents) {
    var total = credit + debit;
    var threshold = gross * RULES.card.threshold;
    if (gross <= 0 || total <= threshold) {
      return { threshold: Math.round(threshold), total: Math.round(total), deduction: 0, eligible: 0, limit: 0 };
    }
    // 문턱은 공제율이 낮은 신용카드부터 채웁니다(국세청 계산 순서).
    var usedCredit = Math.min(credit, threshold);
    var usedDebit = Math.min(debit, Math.max(0, threshold - usedCredit));
    var raw = (credit - usedCredit) * RULES.card.creditRate + (debit - usedDebit) * RULES.card.debitRate;
    var tier = dependentTier(dependents);
    var band = gross <= RULES.card.grossLine ? 'low' : 'high';
    var limit = RULES.card.baseLimit[band][tier];
    return {
      threshold: Math.round(threshold),
      total: Math.round(total),
      eligible: Math.round(raw),
      limit: limit,
      deduction: Math.round(Math.min(raw, limit))
    };
  }

  function dependentTier(dependents) {
    var c = Math.floor(n(dependents));
    return c >= 2 ? 2 : c === 1 ? 1 : 0;
  }

  /**
   * 종합 계산.
   * input: {
   *   scenario: 'join' | 'leave' | 'move',
   *   startMonth, endMonth, monthlyPay, months,          // 현 직장 근무기간·월급
   *   prevGross, prevPaid, prevMonths,                    // 이직: 전 직장
   *   dependents, paidTax,
   *   cardCredit, cardDebit, medical, insurance,          // 근무기간 지출
   *   pensionAccount, donation, nationalPension            // 기간 무관 전액
   * }
   */
  function compute(input) {
    input = input || {};
    var scenario = input.scenario === 'leave' || input.scenario === 'move' ? input.scenario : 'join';
    // 중도입사(join)는 입사한 해 12월까지 근무한 것으로 본다(종료 월 입력 없음).
    var endMonth = scenario === 'join' ? 12 : (input.endMonth || 12);
    var months = clampMonth(input.months || workMonths(input.startMonth || 1, endMonth));
    var monthlyPay = n(input.monthlyPay);
    var currentGross = monthlyPay * months;
    var prevGross = scenario === 'move' ? n(input.prevGross) : 0;
    var prevMonths = scenario === 'move' ? Math.max(0, Math.floor(n(input.prevMonths))) : 0;
    var gross = currentGross + prevGross;
    var dependents = Math.floor(n(input.dependents));

    var labor = laborDeduction(gross);
    var personal = RULES.basicDeduction * (1 + dependentTier(dependents));
    var nationalPension = Math.min(n(input.nationalPension), gross);
    var card = cardDeduction(gross, n(input.cardCredit), n(input.cardDebit), dependents);

    var incomeDeductions = labor + personal + nationalPension + card.deduction;
    var taxBase = Math.max(0, gross - incomeDeductions);
    var grossTax = Math.round(grossTaxOf(taxBase));
    var earned = Math.round(earnedIncomeCredit(grossTax, gross));

    // 세액공제 — 의료비는 총급여 3% 초과분
    var medicalEligible = Math.max(0, n(input.medical) - gross * RULES.medical.threshold);
    var medicalCredit = medicalEligible * RULES.medical.rate;
    var insuranceCredit = Math.min(n(input.insurance), RULES.insurance.cap) * RULES.insurance.rate;
    var pensionIn = Math.min(n(input.pensionAccount), RULES.pensionAccount.cap);
    var pensionCredit = pensionIn * (gross <= RULES.pensionAccount.grossLine
      ? RULES.pensionAccount.lowRate : RULES.pensionAccount.highRate);
    var donation = n(input.donation);
    var donationCredit = Math.min(donation, RULES.donation.highFrom) * RULES.donation.rate
      + Math.max(0, donation - RULES.donation.highFrom) * RULES.donation.highRate;
    var specialCredit = medicalCredit + insuranceCredit + pensionCredit + donationCredit;
    var standardCredit = RULES.standardCredit;
    var creditUsed = Math.max(specialCredit, standardCredit);
    var creditKind = specialCredit >= standardCredit ? 'special' : 'standard';

    var decision = Math.max(0, grossTax - earned - Math.round(creditUsed));

    // 회사가 공제신고서 없이 정산할 때(본인 기본공제 + 표준세액공제만) 세액
    var minimalPersonal = RULES.basicDeduction;
    var minimalBase = Math.max(0, gross - labor - minimalPersonal);
    var minimalGrossTax = Math.round(grossTaxOf(minimalBase));
    var minimalEarned = Math.round(earnedIncomeCredit(minimalGrossTax, gross));
    var minimalDecision = Math.max(0, minimalGrossTax - minimalEarned - RULES.standardCredit);

    // 이직: 두 직장을 각각 정산했을 때(합산하지 않은 경우) — 두 회사가 각자 본인 기본공제를 적용합니다
    var separateDecision = 0;
    if (scenario === 'move' && prevGross > 0) {
      separateDecision = decisionOf(currentGross, 0) + decisionOf(prevGross, 0);
    }

    var paid = input.paidTax === '' || input.paidTax == null ? minimalDecision : n(input.paidTax);
    var refund = Math.round(paid - decision);
    var fullRefundIfMinimal = Math.round(minimalDecision - decision);

    return {
      scenario: scenario,
      months: months,
      monthlyPay: Math.round(monthlyPay),
      currentGross: Math.round(currentGross),
      prevGross: Math.round(prevGross),
      prevMonths: prevMonths,
      gross: Math.round(gross),
      dependents: dependents,
      laborDeduction: Math.round(labor),
      personalDeduction: Math.round(personal),
      nationalPension: Math.round(nationalPension),
      card: card,
      incomeDeductions: Math.round(incomeDeductions),
      taxBase: Math.round(taxBase),
      grossTax: grossTax,
      earnedCredit: earned,
      medicalEligible: Math.round(medicalEligible),
      medicalCredit: Math.round(medicalCredit),
      insuranceCredit: Math.round(insuranceCredit),
      pensionCredit: Math.round(pensionCredit),
      pensionUsed: Math.round(pensionIn),
      donationCredit: Math.round(donationCredit),
      specialCredit: Math.round(specialCredit),
      standardCredit: standardCredit,
      creditUsed: Math.round(creditUsed),
      creditKind: creditKind,
      decision: decision,
      effectiveRate: gross > 0 ? decision / gross : 0,
      minimalDecision: minimalDecision,
      paid: Math.round(paid),
      refund: refund,
      additional: refund < 0 ? -refund : 0,
      fullRefundIfMinimal: fullRefundIfMinimal,
      separateDecision: Math.round(separateDecision),
      combinedDiff: scenario === 'move' && prevGross > 0 ? Math.round(decision - separateDecision) : 0
    };
  }

  /** 한 사람(한 직장) 소득만으로 계산한 결정세액 — 이직 미합산 비교용 */
  function decisionOf(gross, dependents) {
    if (!gross) return 0;
    var labor = laborDeduction(gross);
    var personal = RULES.basicDeduction * (1 + dependentTier(dependents));
    var base = Math.max(0, gross - labor - personal);
    var tax = Math.round(grossTaxOf(base));
    return Math.max(0, tax - Math.round(earnedIncomeCredit(tax, gross)) - RULES.standardCredit);
  }

  /**
   * 근무기간에 따라 인정 범위가 갈리는 항목 — 화면 표에 그대로 씁니다.
   * gubun: 'period' = 근로제공기간 지출만, 'full' = 연간 전액
   */
  var ITEMS = [
    { key: 'card', name: '신용카드·체크·현금영수증', gubun: 'period', basis: '근무기간에 쓴 금액만 (조특법 §126의2)' },
    { key: 'medical', name: '의료비 세액공제', gubun: 'period', basis: '근무기간에 쓴 금액만 (소득세법 §59의4)' },
    { key: 'insurance', name: '보장성 보험료 세액공제', gubun: 'period', basis: '근무기간에 낸 금액만' },
    { key: 'health', name: '건강보험료·고용보험료', gubun: 'period', basis: '근무기간에 뗀 금액만 (급여에서 자동 반영)' },
    { key: 'housing', name: '주택자금·주택마련저축 공제', gubun: 'period', basis: '근무기간 납입·상환분만' },
    { key: 'education', name: '교육비 세액공제', gubun: 'period', basis: '근무기간에 낸 금액만' },
    { key: 'pension', name: '연금저축·IRP 세액공제', gubun: 'full', basis: '연간 납입액 전액 (입사 전·퇴사 후 납입분 포함)' },
    { key: 'donation', name: '기부금 세액공제', gubun: 'full', basis: '연간 기부액 전액 (기간 제한 없음)' },
    { key: 'national', name: '국민연금 보험료 공제', gubun: 'full', basis: '연간 납부액 전액 (입사 전 지역가입분 포함)' },
    { key: 'basic', name: '기본공제·인적공제', gubun: 'full', basis: '12월 31일 기준 요건으로 전액 (월할 없음)' },
    { key: 'labor', name: '근로소득공제', gubun: 'full', basis: '총급여 기준 그대로 (월할하지 않음)' }
  ];

  var API = {
    RULES: RULES,
    ITEMS: ITEMS,
    compute: compute,
    workMonths: workMonths,
    laborDeduction: laborDeduction,
    grossTaxOf: grossTaxOf,
    earnedIncomeCredit: earnedIncomeCredit,
    cardDeduction: cardDeduction,
    dependentTier: dependentTier
  };

  root.MidyearTax = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
