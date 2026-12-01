/*!
 * calc.js — 2026 주택청약 가점·분양자금 계산 엔진
 * ---------------------------------------------------------------
 * 무주택기간·부양가족수·청약통장 가입기간으로 청약 가점(84점 만점)을 계산하고,
 * 분양가 대비 계약금·중도금·잔금과 취득세·옵션비를 더한 필요 자기자금,
 * 주택담보대출 DSR 한도와 월 상환액을 계산합니다. DOM에 의존하지 않습니다.
 *
 * 기준 확인일: 2026-12-01
 *  - 「주택공급에 관한 규칙」 별표1(가점제: 무주택기간 32점·부양가족수 35점·청약통장 가입기간 17점, 만점 84점)
 *  - 청약 가점 무주택기간: 만 30세(미혼은 30세 도달일) 또는 혼인신고일 중 빠른 날부터
 *  - 지방세법 제11조(취득세율 1~3%), 지방세법 시행령 제29조(6억~9억 선형 세율)
 *  - 스트레스 DSR: 은행권 40%·2금융권 50% 기준, 스트레스 가산금리 별도 반영
 *
 * 모든 결과는 참고용 모의 계산입니다. 단지별 입주자모집공고·금융기관 심사·
 * 세대 구성·보유 주택 수에 따라 실제 결과가 달라집니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.HousingScoreCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var RULES = {
    year: 2026,
    verifiedAt: "2026-12-01",
    scoreMax: { house: 32, family: 35, account: 17, total: 84 },
    familyPerPerson: 5,
    familyBase: 5,
    ownerUnder30: false,
    acquire: {
      low: 600000000,      // 6억 이하 1%
      high: 900000000,     // 9억 초과 3%
      rateLow: 0.01,
      rateHigh: 0.03,
      eduRate: 0.001,      // 지방교육세 0.1%
      agriRate: 0.002      // 농어촌특별세 0.2% (85㎡ 초과)
    },
    dsrLimit: { bank: 0.40, nonBank: 0.50 },
    loanTerms: [10, 15, 20, 25, 30, 35, 40, 50]
  };

  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(String(v == null ? 0 : v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : 0;
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }
  function floorTo(n, unit) { return isFinite(n) ? Math.floor((n + 1e-6) / unit) * unit : 0; }

  /* ── 1. 청약 가점 ───────────────────────────────────────── */
  function houseScore(years, opts) {
    opts = opts || {};
    if (opts.ownsHome || opts.under30Single) return 0;
    var y = Math.max(0, num(years));
    if (y <= 0) return 0;
    if (y < 1) return 2;
    return Math.min(RULES.scoreMax.house, 2 + 2 * Math.floor(y));
  }

  function familyScore(count) {
    var n = clamp(Math.floor(num(count)), 0, 6);
    return Math.min(RULES.scoreMax.family, RULES.familyBase + RULES.familyPerPerson * n);
  }

  function accountScore(years) {
    var y = Math.max(0, num(years));
    if (y <= 0) return 0;
    if (y < 0.5) return 1;
    if (y < 1) return 2;
    return Math.min(RULES.scoreMax.account, 2 + Math.floor(y));
  }

  function spouseBonus(years) {
    var y = Math.max(0, num(years));
    if (y <= 0) return 0;
    return Math.min(3, accountScore(y / 2));
  }

  /**
   * input = { houseYears, dependents, accountYears, spouseYears, ownsHome, under30Single }
   */
  function score(input) {
    input = input || {};
    var house = houseScore(input.houseYears, { ownsHome: !!input.ownsHome, under30Single: !!input.under30Single });
    var family = familyScore(input.dependents);
    var base = accountScore(input.accountYears);
    var bonus = spouseBonus(input.spouseYears);
    var account = Math.min(RULES.scoreMax.account, base + bonus);
    var total = house + family + account;
    return {
      house: house,
      family: family,
      account: account,
      accountBase: base,
      spouseBonus: Math.min(bonus, Math.max(0, RULES.scoreMax.account - base)),
      total: total,
      max: RULES.scoreMax.total,
      percent: Math.round(total / RULES.scoreMax.total * 1000) / 10,
      missing: RULES.scoreMax.total - total
    };
  }

  function nextYear(input) {
    input = input || {};
    return score({
      houseYears: num(input.houseYears) + 1,
      dependents: input.dependents,
      accountYears: num(input.accountYears) + 1,
      spouseYears: num(input.spouseYears) > 0 ? num(input.spouseYears) + 1 : 0,
      ownsHome: !!input.ownsHome,
      under30Single: !!input.under30Single
    });
  }

  /* 부양가족 1명을 더 올렸을 때 */
  function withExtraFamily(input, extra) {
    return score({
      houseYears: input.houseYears,
      dependents: clamp(Math.floor(num(input.dependents)) + (extra || 1), 0, 6),
      accountYears: input.accountYears,
      spouseYears: input.spouseYears,
      ownsHome: !!input.ownsHome,
      under30Single: !!input.under30Single
    });
  }

  /* ── 2. 취득세 ──────────────────────────────────────────── */
  function acquisitionTax(price, areaOver85) {
    var p = Math.max(0, num(price));
    if (p <= 0) return { price: 0, rate: 0, tax: 0, edu: 0, agri: 0, total: 0, label: '분양가 입력 전' };
    var rate;
    var label;
    if (p <= RULES.acquire.low) {
      rate = RULES.acquire.rateLow;
      label = '6억원 이하 1%';
    } else if (p <= RULES.acquire.high) {
      rate = (p * 2 / 300000000 - 3) / 100;
      label = '6억~9억 선형(1~3%)';
    } else {
      rate = RULES.acquire.rateHigh;
      label = '9억원 초과 3%';
    }
    var tax = floorTo(p * rate, 10);
    var edu = floorTo(tax * 0.1, 10);
    var agri = areaOver85 ? floorTo(p * RULES.acquire.agriRate, 10) : 0;
    return { price: p, rate: rate, tax: tax, edu: edu, agri: agri, total: tax + edu + agri, label: label };
  }

  /* ── 3. 대출 ────────────────────────────────────────────── */
  /** 원리금균등 월 납입액 */
  function monthlyPayment(principal, annualRate, years) {
    var p = Math.max(0, num(principal));
    var r = Math.max(0, num(annualRate)) / 100 / 12;
    var n = Math.max(1, Math.round(num(years) * 12));
    if (p <= 0) return { monthly: 0, total: 0, interest: 0, months: n };
    var monthly = r === 0 ? p / n : p * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
    monthly = Math.ceil(monthly);
    return { monthly: monthly, total: monthly * n, interest: monthly * n - p, months: n };
  }

  /** DSR 한도 안에서 빌릴 수 있는 원금 */
  function loanFromPayment(payment, annualRate, years) {
    var m = Math.max(0, num(payment));
    var r = Math.max(0, num(annualRate)) / 100 / 12;
    var n = Math.max(1, Math.round(num(years) * 12));
    if (m <= 0) return 0;
    if (r === 0) return m * n;
    return m * (Math.pow(1 + r, n) - 1) / (r * Math.pow(1 + r, n));
  }

  /* ── 4. 분양 자금 계획 ──────────────────────────────────── */
  /**
   * input = {
   *   price, contractRate(%), midRate(%), balanceRate(%),
   *   months (입주까지), ownCash, income, existingAnnual, rate, years, stressRate,
   *   midLoan(bool), midRate(%) , options, etc, areaOver85, nonBank
   * }
   */
  function plan(input) {
    input = input || {};
    var price = Math.max(0, num(input.price));
    var contractRate = clamp(num(input.contractRate), 0, 100) / 100;
    var midRate = clamp(num(input.midRate), 0, 100) / 100;
    var balanceRate = clamp(num(input.balanceRate), 0, 100) / 100;
    var months = clamp(Math.round(num(input.months)), 0, 120);

    var contract = floorTo(price * contractRate, 1);
    var mid = floorTo(price * midRate, 1);
    var balance = floorTo(price * balanceRate, 1);
    var remainder = price - contract - mid - balance;

    var tax = acquisitionTax(price, !!input.areaOver85);
    var options = Math.max(0, num(input.options));
    var etc = Math.max(0, num(input.etc));
    var extraCost = tax.total + options + etc;
    var totalNeed = price + extraCost;

    var ownCash = Math.max(0, num(input.ownCash));
    var midLoanOn = input.midLoan !== false;
    var midLoan = midLoanOn ? mid : 0;
    var midOwn = mid - midLoan;

    var midRatePct = Math.max(0, num(input.midLoanRate));
    var midInterest = floorTo(midLoan * (midRatePct / 100) * (months / 12), 1);

    var cashNeeded = contract + midOwn + balance;
    var loanNeeded = Math.max(0, totalNeed - ownCash);
    var balanceLoan = Math.max(0, loanNeeded - midLoan);

    var rate = Math.max(0, num(input.rate));
    var years = clamp(num(input.years) || 30, 1, 50);
    var stress = Math.max(0, num(input.stressRate));
    var stressRate = rate + stress;
    var pay = monthlyPayment(balanceLoan, stressRate, years);
    var payReal = monthlyPayment(balanceLoan, rate, years);

    var income = Math.max(0, num(input.income));
    var existing = Math.max(0, num(input.existingAnnual));
    var annualNew = pay.monthly * 12;
    var annualTotal = existing + annualNew;
    var dsr = income > 0 ? annualTotal / income : null;
    var dsrLimit = input.nonBank ? RULES.dsrLimit.nonBank : RULES.dsrLimit.bank;
    var allowedAnnual = income * dsrLimit;
    var availableForNew = Math.max(0, allowedAnnual - existing);
    var maxLoan = floorTo(loanFromPayment(availableForNew / 12, stressRate, years), 10000);
    var maxPrice = maxLoan + ownCash - extraCost;

    return {
      price: price,
      ratios: { contract: contractRate, mid: midRate, balance: balanceRate },
      contract: contract,
      mid: mid,
      balance: balance,
      remainder: remainder,
      tax: tax,
      options: options,
      etc: etc,
      extraCost: extraCost,
      totalNeed: totalNeed,
      ownCash: ownCash,
      midLoan: midLoan,
      midOwn: midOwn,
      midInterest: midInterest,
      cashNeeded: cashNeeded,
      loanNeeded: loanNeeded,
      balanceLoan: balanceLoan,
      rate: rate,
      stressRate: stressRate,
      years: years,
      pay: pay,
      payReal: payReal,
      income: income,
      existingAnnual: existing,
      annualTotal: annualTotal,
      dsr: dsr,
      dsrLimit: dsrLimit,
      availableForNew: availableForNew,
      maxLoan: maxLoan,
      maxPrice: Math.max(0, maxPrice),
      shortfall: Math.max(0, cashNeeded - ownCash),
      months: months,
      /* 계약금·중도금·잔금 납부 일정 */
      schedule: [
        { when: '계약 시', label: '계약금 ' + Math.round(contractRate * 100) + '%', amount: contract },
        { when: '계약 후 ~ 입주 전', label: '중도금 ' + Math.round(midRate * 100) + '%' + (months > 0 ? ' (약 ' + Math.max(1, Math.round(months / 6)) + '회 분납)' : ''), amount: mid },
        { when: '입주 시', label: '잔금 ' + Math.round(balanceRate * 100) + '%', amount: balance + remainder },
        { when: '입주 시', label: '취득세·부대비용', amount: tax.total + etc }
      ]
    };
  }

  return {
    RULES: RULES,
    houseScore: houseScore,
    familyScore: familyScore,
    accountScore: accountScore,
    spouseBonus: spouseBonus,
    score: score,
    nextYear: nextYear,
    withExtraFamily: withExtraFamily,
    acquisitionTax: acquisitionTax,
    monthlyPayment: monthlyPayment,
    loanFromPayment: loanFromPayment,
    plan: plan
  };
});
