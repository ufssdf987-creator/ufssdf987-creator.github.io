/*!
 * calc.js — 청년도약계좌·청년 주택드림 청약통장 계산 엔진 (2027 기준 중위소득 · 청년미래적금 2027 확정 요건)
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.YouthCalc 로 노출합니다.
 *
 * 근거 (2026년 11월 기준)
 *  - 청년도약계좌: 조세특례제한법 제91조의22. 만기 5년(60개월), 월 1천원~70만원
 *      자유적립식. 신규 가입은 2025.12.31 종료(비과세 일몰)되어 기존 가입자만 운용 중.
 *      · 개인소득: 총급여 7,500만원(종합소득 6,300만원) 이하
 *      · 가구소득: 기준 중위소득 250% 이하 (2024.3.12 개선, 서민금융진흥원)
 *      · 정부기여금(2025.1 납입분부터, 금융위원회 2024.12.26 보도자료)
 *          총급여 2,400만원 이하: 40만원까지 6.0% + 40~70만원 3.0% → 월 최대 33,000원
 *          총급여 3,600만원 이하: 50만원까지 4.6% + 50~70만원 3.0% → 월 최대 29,000원
 *          총급여 4,800만원 이하: 60만원까지 3.7% + 60~70만원 3.0% → 월 최대 25,200원
 *          총급여 6,000만원 이하: 70만원까지 3.0% → 월 최대 21,000원
 *          총급여 6,000만원 초과~7,500만원 이하: 기여금 없음(비과세만)
 *      · 정부기여금은 만기·특별중도해지 시 100%, 가입 3년 경과 후 중도해지 시 60% 지급
 *      · 이자소득 비과세: 가입 3년 경과 후 해지부터 유지(조특법 개정, 2025.1.1 시행)
 *        가입 3년 미만 일반해지 시 기여금 미지급 + 이자소득세 15.4% 과세
 *      · 금리: 가입 후 3년은 기본금리 고정, 3년 경과 후 1년 단위 변동
 *        2026년 7월부터 3년 경과 계좌의 기본금리 4.5% → 3.0% (KB국민·신한·우리 등)
 *        우대금리 최대 연 1.0~1.5%p, 중도해지 시 우대금리 미적용
 *      · 3년 경과 후 중도해지 이율은 기본금리 수준(시중은행 4.5%), 그 전에는 은행별
 *        중도해지이율(보통 연 0.1~2%대)이 적용됩니다.
 *  - 청년 주택드림 청약통장: 주택청약종합저축의 이자율 및 운영에 관한 고시(2026.1.1 시행)
 *      · 가입: 만 19~34세 무주택자, 직전 과세기간 총급여 5,000만원(종합소득 5,000만원) 이하
 *      · 납입: 월 2만원~100만원, 자유적립식, 선납 최대 24회
 *      · 금리(단리·변동, 2026.6.30 기준): 1개월 이내 무이자 / 1개월 초과~1년 미만 2.3%
 *        / 1~2년 2.8% / 2~10년 4.5%(납입원금 5,000만원 한도) / 10년 초과 3.1%
 *        청약 당첨으로 해지하면 2년 미만이라도 3.7%·4.2% 적용
 *      · 비과세: 이자소득 500만원(연 납입 600만원 한도). 가입 후 2년 이상 유지,
 *        무주택 세대주·배우자, 직전년도 총급여 3,600만원(종합소득 2,600만원) 이하
 *        조특법 제87조·제129조의2
 *      · 소득공제: 연 납입 300만원의 40%(최대 120만원), 총급여 7,000만원 이하
 *        무주택 세대주·배우자, 2028.12.31 납입분까지 (조특법 제87조)
 *  - 2026년 기준 중위소득(보건복지부 고시): 1인 2,564,238원 ~ 6인 8,555,952원
 *
 * 계산식
 *  - 적립식 단리: 입금액마다 입금일부터 만기(해지) 전일까지의 기간에 대해
 *      이자 = 입금액 × 연이율/12 × 남은 개월 수 를 합산합니다(월 단위 근사).
 *    청년도약계좌는 3년 경과 시점에 금리가 바뀌므로, 입금액마다 1~36개월차와
 *    37~60개월차의 이율을 나눠 더합니다. 정부기여금도 매월 입금되어 같은 방식으로
 *    이자가 붙는 것으로 계산합니다.
 *  - 실제 은행은 일 단위로 계산하고 원 단위 절사하므로 몇 천 원 차이가 날 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2027-01-01';
  var TAX_RATE = 15.4;              // 이자소득세 14% + 지방소득세 1.4%
  var GOV_COUNTED_MONTHS = 36;      // 3년 경과 기준

  /* ── 청년도약계좌 소득구간별 정부기여금 ───────────────────── */
  var TIERS = [
    {
      id: 't1', label: '2,400만원 이하', short: '2,400만↓',
      incomeCap: 24000000, comprehensiveCap: 16000000,
      rate1: 6.0, cap1: 400000, rate2: 3.0,
      maxMonthly: 33000, rateLabel: '6.0% + 3.0%'
    },
    {
      id: 't2', label: '3,600만원 이하', short: '3,600만↓',
      incomeCap: 36000000, comprehensiveCap: 26000000,
      rate1: 4.6, cap1: 500000, rate2: 3.0,
      maxMonthly: 29000, rateLabel: '4.6% + 3.0%'
    },
    {
      id: 't3', label: '4,800만원 이하', short: '4,800만↓',
      incomeCap: 48000000, comprehensiveCap: 36000000,
      rate1: 3.7, cap1: 600000, rate2: 3.0,
      maxMonthly: 25200, rateLabel: '3.7% + 3.0%'
    },
    {
      id: 't4', label: '6,000만원 이하', short: '6,000만↓',
      incomeCap: 60000000, comprehensiveCap: 48000000,
      rate1: 3.0, cap1: 700000, rate2: 0,
      maxMonthly: 21000, rateLabel: '3.0%'
    },
    {
      id: 't5', label: '7,500만원 이하', short: '7,500만↓',
      incomeCap: 75000000, comprehensiveCap: 63000000,
      rate1: 0, cap1: 0, rate2: 0,
      maxMonthly: 0, rateLabel: '기여금 없음'
    }
  ];
  var TIER_MAP = {};
  TIERS.forEach(function (t) { TIER_MAP[t.id] = t; });

  /* ── 기준 중위소득(월) ────────────────────────────────────────
   * 2027년: 보건복지부 고시 제2026-157호(2026-07-29, 시행 2027-01-01) — 2026년 대비 6.70% 인상.
   *   8인 이상 가구: 7인 기준 중위소득 + (7인 − 6인) × (가구원 수 − 7)
   * 2026년: 고시 제2025-141호(참고·비교용) */
  var MEDIAN_2026 = {
    1: 2564238, 2: 4199292, 3: 5359036,
    4: 6494738, 5: 7556719, 6: 8555952, 7: 9515150
  };
  var MEDIAN_2027 = {
    1: 2736042, 2: 4480645, 3: 5718091,
    4: 6929885, 5: 8063019, 6: 9129201, 7: 10152665
  };
  function median2027(size) {
    var n = Math.round(Number(size) || 1);
    if (n < 1) n = 1;
    if (n <= 7) return MEDIAN_2027[n];
    return MEDIAN_2027[7] + (MEDIAN_2027[7] - MEDIAN_2027[6]) * (n - 7);
  }
  var HOUSEHOLD_RATIO = 2.5;        // 가구소득 요건: 기준 중위소득 250% 이하

  /* ── 제도 한도 ───────────────────────────────────────────── */
  var LIMIT = {
    leapMonthly: { min: 1000, max: 700000 },
    leapMonths: { min: 1, max: 60 },
    leapRate: { min: 0, max: 15 },
    houseMonthly: { min: 20000, max: 1000000 },
    houseMonths: { min: 1, max: 120 },
    houseRate: { min: 0, max: 15 },
    houseTaxFreeInterest: 5000000,     // 비과세 이자 500만원
    houseTaxFreePayMonthly: 500000,    // 비과세 납입 연 600만원 = 월 50만원
    houseDeductPayYear: 3000000,       // 소득공제 연 납입 300만원
    houseDeductRate: 0.4,              // 40%
    houseDeductMax: 1200000,           // 최대 120만원
    houseRatePrincipal: 50000000,      // 우대금리 적용 원금 5,000만원
    leapIncomeCap: 75000000,
    leapAge: { min: 19, max: 34 }
  };

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function won(n) { return Math.round(n); }

  /* ── 1. 월 정부기여금 ─────────────────────────────────────── */
  function govMonthly(monthly, tierId) {
    var t = TIER_MAP[tierId] || TIER_MAP.t4;
    var m = clamp(num(monthly, 0), 0, LIMIT.leapMonthly.max);
    if (!t.rate1) return 0;
    var part1 = Math.min(m, t.cap1) * t.rate1 / 100;
    var part2 = t.rate2 ? Math.max(0, m - t.cap1) * t.rate2 / 100 : 0;
    return won(part1 + part2);
  }

  /* ── 2. 월별 이자 합산 ────────────────────────────────────── */
  /* rates[k] = k+1개월차의 연이율(%) */
  function accrue(deposits, rates) {
    var total = 0;
    var n = deposits.length;
    for (var m = 1; m <= n; m++) {
      var d = deposits[m - 1];
      if (!d) continue;
      var sum = 0;
      for (var k = m; k <= n; k++) sum += rates[k - 1] / 100 / 12;
      total += d * sum;
    }
    return total;
  }

  /* 적립식에서 같은 혜택을 내는 일반 과세 적금의 세후 환산 연이율(%) */
  function equivalentRate(principal, months, benefit) {
    if (principal <= 0 || months <= 0) return 0;
    var factor = (months + 1) / 24;          // 적금 이자 = 원금 × 연이율 × (n+1)/24
    var preTax = benefit / (principal * factor) * 100;
    return preTax / (1 - TAX_RATE / 100);
  }

  function rateSeries(months, rate1, rate2, splitMonth) {
    var split = splitMonth === undefined ? GOV_COUNTED_MONTHS : splitMonth;
    var arr = [];
    for (var k = 1; k <= months; k++) arr.push(k <= split ? rate1 : rate2);
    return arr;
  }

  /* ── 3. 청년도약계좌 ─────────────────────────────────────── */
  function normalizeLeap(opts) {
    var o = opts || {};
    var tier = TIER_MAP[o.tier] ? o.tier : 't1';
    var months = Math.round(clamp(num(o.months, 60), LIMIT.leapMonths.min, LIMIT.leapMonths.max));
    var monthly = Math.round(clamp(num(o.monthly, 500000), LIMIT.leapMonthly.min, LIMIT.leapMonthly.max));
    var base1 = clamp(num(o.base1, 4.5), LIMIT.leapRate.min, LIMIT.leapRate.max);
    var pref = clamp(num(o.pref, 1.0), 0, 3);
    var rateAfter = clamp(num(o.rateAfter, 4.0), LIMIT.leapRate.min, LIMIT.leapRate.max);
    var midRate = clamp(num(o.midRate, 1.0), 0, LIMIT.leapRate.max);
    var householdSize = Math.round(clamp(num(o.householdSize, 3), 1, 6));
    var householdIncome = Math.max(0, num(o.householdIncome, 0));
    return {
      tier: tier, months: months, monthly: monthly,
      base1: base1, pref: pref, rateAfter: rateAfter, midRate: midRate,
      householdSize: householdSize, householdIncome: householdIncome
    };
  }

  function leap(opts) {
    var o = normalizeLeap(opts);
    var t = TIER_MAP[o.tier];

    /* 만기 전 해지 시 제도 적용: 3년 미만은 기여금 0 + 과세, 3년 이상은 60% + 비과세 */
    var maturity = o.months >= 60;
    var after3 = o.months >= GOV_COUNTED_MONTHS;
    var govFactor = maturity ? 1 : (after3 ? 0.6 : 0);
    var taxFree = after3;                       // 3년 경과 후 해지는 비과세 유지

    /* 이율: 만기는 약정금리(우대 포함), 중도해지는 기본금리(우대 제외) */
    var rate1, rate2, rateNote;
    if (maturity) {
      rate1 = o.base1 + o.pref;
      rate2 = o.rateAfter;
      rateNote = '약정금리(기본 ' + o.base1 + '% + 우대 ' + o.pref + '%p), 3년 이후 ' + o.rateAfter + '%';
    } else if (after3) {
      rate1 = o.base1;
      rate2 = Math.max(0, o.rateAfter - o.pref);
      rateNote = '3년 경과 후 해지 — 기본금리 ' + rate1 + '%(우대 제외), 3년 이후 ' + rate2 + '%';
    } else {
      rate1 = o.midRate;
      rate2 = o.midRate;
      rateNote = '3년 미만 중도해지이율 ' + o.midRate + '%';
    }

    var govM = govMonthly(o.monthly, o.tier);
    var govPaid = won(govM * o.months * govFactor);
    var deposits = [];
    var govDeposits = [];
    for (var m = 1; m <= o.months; m++) {
      deposits.push(o.monthly);
      govDeposits.push(govM * govFactor);
    }
    var rates = rateSeries(o.months, rate1, rate2);
    var interestPrincipal = accrue(deposits, rates);
    var interestGov = accrue(govDeposits, rates);
    var gross = won(interestPrincipal + interestGov);
    var tax = taxFree ? 0 : won(gross * TAX_RATE / 100);
    var netInterest = gross - tax;
    var principal = won(o.monthly * o.months);
    var maturityAmount = principal + govPaid + netInterest;
    var taxSaved = taxFree ? won(gross * TAX_RATE / 100) : 0;

    /* 정부기여금 100% 기준(만기)과 비교한 차액 */
    var fullGov = won(govM * o.months);
    var govLost = fullGov - govPaid;

    var householdCap = Math.round(median2027(o.householdSize) * HOUSEHOLD_RATIO);
    var householdOk = o.householdIncome <= 0 ? null : o.householdIncome <= householdCap;

    /* 월 납입액을 70만원까지 채웠을 때 받을 수 있는 기여금(같은 구간) */
    var govAtMax = govM;

    return {
      dataDate: DATA_DATE,
      tier: o.tier,
      tierLabel: t.label,
      tierShort: t.short,
      tierRateLabel: t.rateLabel,
      monthly: o.monthly,
      months: o.months,
      years: o.months / 12,
      maturity: maturity,
      after3: after3,
      base1: o.base1,
      pref: o.pref,
      rateAfter: o.rateAfter,
      midRate: o.midRate,
      rate1: rate1,
      rate2: rate2,
      rateNote: rateNote,
      principal: principal,
      govMonthly: govM,
      govMonthlyFactor: govFactor,
      govPaid: govPaid,
      govFull: fullGov,
      govLost: govLost,
      govFactor: govFactor,
      interestPrincipal: won(interestPrincipal),
      interestGov: won(interestGov),
      grossInterest: gross,
      tax: tax,
      taxRate: taxFree ? 0 : TAX_RATE,
      taxFree: taxFree,
      netInterest: netInterest,
      taxSaved: taxSaved,
      maturityAmount: maturityAmount,
      totalBenefit: govPaid + netInterest,
      effectiveRate: principal > 0 ? (govPaid + netInterest) / principal * (12 / o.months) * 100 : 0,
      /* 같은 혜택을 일반 과세 적금으로 받으려면 필요한 연이율(세후 기준) */
      equivalentRate: equivalentRate(principal, o.months, govPaid + netInterest),
      monthlyTarget70: 700000,
      govAtMax: govAtMax,
      householdSize: o.householdSize,
      householdIncome: o.householdIncome,
      householdCap: householdCap,
      householdOk: householdOk,
      taxFreeRoom: LIMIT.houseTaxFreeInterest
    };
  }

  /* ── 4. 소득구간별 비교 ──────────────────────────────────── */
  function tierTable(opts) {
    var o = normalizeLeap(opts);
    return TIERS.map(function (t) {
      var r = leap({
        monthly: o.monthly, months: o.months, tier: t.id,
        base1: o.base1, pref: o.pref, rateAfter: o.rateAfter, midRate: o.midRate,
        householdSize: o.householdSize, householdIncome: o.householdIncome
      });
      return {
        tier: t.id,
        label: t.label,
        short: t.short,
        rateLabel: t.rateLabel,
        govMonthly: r.govMonthly,
        govPaid: r.govPaid,
        grossInterest: r.grossInterest,
        maturityAmount: r.maturityAmount,
        totalBenefit: r.totalBenefit
      };
    });
  }

  /* ── 5. 3년 vs 5년 중도해지 비교 ─────────────────────────── */
  var MID_MONTHS = [12, 24, 36, 48, 60];

  function midterm(opts) {
    var o = normalizeLeap(opts);
    var rows = MID_MONTHS.map(function (m) {
      return leap({
        monthly: o.monthly, months: m, tier: o.tier,
        base1: o.base1, pref: o.pref, rateAfter: o.rateAfter, midRate: o.midRate,
        householdSize: o.householdSize, householdIncome: o.householdIncome
      });
    });
    var byMonth = {};
    rows.forEach(function (r) { byMonth[r.months] = r; });
    var full = byMonth[60];
    var after3 = byMonth[36];

    /* 3년 채우고 해지할 때와 5년 만기의 차이 */
    var keepGain = full.maturityAmount - after3.maturityAmount;
    var govLossAt3 = full.govPaid - after3.govPaid;

    return {
      rows: rows,
      byMonth: byMonth,
      full: full,
      after3: after3,
      early: byMonth[24],
      keepGain: keepGain,
      govLossAt3: govLossAt3,
      monthly: o.monthly,
      tier: o.tier
    };
  }

  /* ── 6. 청년 주택드림 청약통장 ──────────────────────────── */
  var DEDUCT_RATES = [
    { id: 'r66', rate: 6.6, label: '6.6% (1,400만원 이하)' },
    { id: 'r165', rate: 16.5, label: '16.5% (기본)' },
    { id: 'r264', rate: 26.4, label: '26.4% (5,000만원 이하)' },
    { id: 'r385', rate: 38.5, label: '38.5% (8,800만원 이하)' }
  ];

  function housingDream(opts) {
    var o = opts || {};
    var monthly = Math.round(clamp(num(o.monthly, 500000), LIMIT.houseMonthly.min, LIMIT.houseMonthly.max));
    var months = Math.round(clamp(num(o.months, 60), LIMIT.houseMonths.min, LIMIT.houseMonths.max));
    var rate = clamp(num(o.rate, 4.5), LIMIT.houseRate.min, LIMIT.houseRate.max);
    var taxFree = o.taxFree !== false;
    var deduct = o.deduct !== false;
    var marginal = clamp(num(o.marginal, 16.5), 0, 50);

    var rates = rateSeries(months, rate, rate);
    var all = [];
    var covered = [];
    for (var m = 1; m <= months; m++) {
      all.push(monthly);
      covered.push(Math.min(monthly, LIMIT.houseTaxFreePayMonthly));
    }
    var interestAll = accrue(all, rates);
    var interestCovered = accrue(covered, rates);
    var taxFreeInterest = taxFree ? Math.min(interestCovered, LIMIT.houseTaxFreeInterest) : 0;
    var taxableInterest = Math.max(0, interestAll - taxFreeInterest);
    var tax = won(taxableInterest * TAX_RATE / 100);
    var gross = won(interestAll);
    var principal = won(monthly * months);
    var netInterest = gross - tax;
    var maturityAmount = principal + netInterest;

    /* 소득공제: 연 납입 300만원의 40%, 최대 120만원, 한계세율만큼 절세 */
    var deductBase = 0;
    var left = months;
    while (left > 0) {
      var yMonths = Math.min(12, left);
      var paid = monthly * yMonths;
      var base = Math.min(paid, LIMIT.houseDeductPayYear);
      deductBase += won(base * LIMIT.houseDeductRate);
      left -= yMonths;
    }
    var deductSaving = deduct ? won(deductBase * marginal / 100) : 0;

    var taxSaved = taxFree ? won(Math.min(interestCovered, LIMIT.houseTaxFreeInterest) * TAX_RATE / 100) : 0;
    var totalBenefit = netInterest + deductSaving;

    return {
      monthly: monthly,
      months: months,
      years: months / 12,
      rate: rate,
      principal: principal,
      grossInterest: gross,
      interestPrincipal: gross,
      interestGov: 0,
      tax: tax,
      taxRate: taxFree ? TAX_RATE : TAX_RATE,
      taxFree: taxFree,
      taxFreeInterest: won(taxFreeInterest),
      taxableInterest: won(taxableInterest),
      netInterest: netInterest,
      taxSaved: taxSaved,
      deduct: deduct,
      deductBase: deductBase,
      deductSaving: deductSaving,
      marginal: marginal,
      maturityAmount: maturityAmount,
      totalBenefit: totalBenefit,
      effectiveRate: principal > 0 ? totalBenefit / principal * (12 / months) * 100 : 0,
      equivalentRate: equivalentRate(principal, months, totalBenefit),
      overTaxFreePay: monthly > LIMIT.houseTaxFreePayMonthly,
      overRatePrincipal: principal > LIMIT.houseRatePrincipal,
      govMonthly: 0,
      govPaid: 0
    };
  }

  /* ── 7. 두 상품 비교 ───────────────────────────────────── */
  function compare(opts) {
    var o = opts || {};
    var months = 60;
    var monthly = Math.round(clamp(num(o.monthly, 500000), LIMIT.leapMonthly.min, LIMIT.leapMonthly.max));
    var leapRes = leap({
      monthly: monthly, months: months, tier: o.tier,
      base1: o.base1, pref: o.pref, rateAfter: o.rateAfter, midRate: o.midRate,
      householdSize: o.householdSize, householdIncome: o.householdIncome
    });
    var houseRes = housingDream({
      monthly: Math.max(monthly, LIMIT.houseMonthly.min), months: months,
      rate: o.houseRate, taxFree: o.houseTaxFree, deduct: o.houseDeduct,
      marginal: o.marginal
    });
    var diff = leapRes.maturityAmount - houseRes.maturityAmount;
    var benefitDiff = leapRes.totalBenefit - houseRes.totalBenefit;
    return {
      monthly: monthly,
      months: months,
      leap: leapRes,
      house: houseRes,
      diff: diff,
      benefitDiff: benefitDiff,
      winner: diff >= 0 ? 'leap' : 'house',
      winnerBenefit: benefitDiff >= 0 ? 'leap' : 'house'
    };
  }

  /* ── 8. 월 납입액별 두 상품 수령액 ───────────────────────── */
  var COMPARE_AMOUNTS = [200000, 300000, 500000, 700000];

  function compareTable(opts) {
    var o = opts || {};
    return COMPARE_AMOUNTS.map(function (a) {
      var r = compare({
        monthly: a, tier: o.tier, base1: o.base1, pref: o.pref, rateAfter: o.rateAfter,
        midRate: o.midRate, houseRate: o.houseRate, houseTaxFree: o.houseTaxFree,
        houseDeduct: o.houseDeduct, marginal: o.marginal,
        householdSize: o.householdSize, householdIncome: o.householdIncome
      });
      return {
        monthly: a,
        leap: r.leap.maturityAmount,
        house: r.house.maturityAmount,
        diff: r.diff,
        leapBenefit: r.leap.totalBenefit,
        houseBenefit: r.house.totalBenefit
      };
    });
  }

  /* ── 내보내기 ───────────────────────────────────────────── */
  var api = {
    DATA_DATE: DATA_DATE,
    TAX_RATE: TAX_RATE,
    TIERS: TIERS,
    TIER_MAP: TIER_MAP,
    MEDIAN_2026: MEDIAN_2026,
    MEDIAN_2027: MEDIAN_2027,
    median2027: median2027,
    HOUSEHOLD_RATIO: HOUSEHOLD_RATIO,
    LIMIT: LIMIT,
    DEDUCT_RATES: DEDUCT_RATES,
    MID_MONTHS: MID_MONTHS,
    COMPARE_AMOUNTS: COMPARE_AMOUNTS,
    govMonthly: govMonthly,
    equivalentRate: equivalentRate,
    accrue: accrue,
    rateSeries: rateSeries,
    leap: leap,
    tierTable: tierTable,
    midterm: midterm,
    housingDream: housingDream,
    compare: compare,
    compareTable: compareTable
  };

  root.YouthCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
