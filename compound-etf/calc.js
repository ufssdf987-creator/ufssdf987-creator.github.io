/*!
 * calc.js — ETF·적립식 복리 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.CompoundCalc 로 노출합니다.
 *
 * 모델 (화면 고지와 동일)
 *  - 매월 말 적립(월 납입)하고, 연 수익률을 월 단위로 환산해 매월 복리로 굴립니다.
 *      월 수익률 = (1 + 연이율/100)^(1/12) − 1
 *  - 수익은 두 갈래입니다.
 *      · 가격 상승분: 연평균 주가 상승률 → 평가액에 반영(매도 전까지 비과세·미실현)
 *      · 배당(분배금): 연 배당률 × 평가액. 일반계좌는 받을 때 15.4% 원천징수,
 *        DRIP(배당 재투자)이면 세후 배당을 다시 평가액에 넣습니다.
 *  - 계좌별 과세
 *      · 일반계좌: 배당마다 15.4%(소득세 14%, 소득세법 제129조 + 개인지방소득세 1.4%,
 *        지방세법 제103조의13) 원천징수.
 *        매도 세금은 상품 유형에 따라 다르게 계산합니다.
 *          - 국내주식형 ETF(기본): 매매차익 비과세 → 매도세 0
 *          - 해외·채권형 ETF: 매매차익에 양도소득세 22%(연 250만원 기본공제)
 *            (손익통산·연간 공제는 단순화)
 *      · ISA: 운용 중 배당·차익 비과세(과세이연). 만기(해지) 시 순이익 중
 *        일반형 200만원·서민형/농어민형 400만원 초과분에 9.9% 분리과세(조특법 제91조의18).
 *        연 납입 2,000만원·총 1억원 한도.
 *      · 연금저축: 납입·운용 모두 과세이연. 수령 시 운용수익에 연금소득세
 *        5.5%(55~69세)·4.4%(70~79세)·3.3%(80세 이상, 지방소득세 포함).
 *        세액공제는 연 900만원 한도, 총급여 5,500만원 이하 16.5%·초과 13.2%(소득세법 제59조의3).
 *        연 납입한도 1,800만원, 사적연금 1,500만원 초과 시 종합과세 또는 16.5% 분리과세.
 *  - 배당소득이 연 2,000만원을 넘으면 금융소득종합과세 대상이 되고(소득세법 제14조제3항제6호),
 *    직장가입자는 보수 외 소득 2,000만원 초과분에 건강보험료가 붙습니다 — 계산에는 넣지 않고 연차만 표시.
 *  - 물가상승률을 넣으면 실질가치(현재 구매력)로도 환산합니다.
 *
 * 단순화한 부분
 *  - 수익률·배당률이 매년 똑같다고 가정합니다. 실제 수익률은 해마다 다르고 배당은 줄 수 있습니다.
 *  - ETF 총보수(TER)·매매 수수료·호가 차이는 반영하지 않았습니다.
 *  - 배당은 월말 평가액 기준으로 계산하고, 연간 합계로 표시합니다.
 *  - ISA 비과세 한도는 만기 정산에서 순이익 전체에 한 번 적용합니다.
 *  - 연금저축 수령세는 운용수익 전체에 적용하고, 1,500만원 초과 종합과세는 안내만 합니다.
 *  - 원 단위 반올림으로 실제 잔고와 몇 원 차이가 날 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RATE = {
    dividendTax: 15.4,          // 배당소득 원천징수 (소득세 14% + 지방소득세 1.4%)
    localRate: 10,              // 개인지방소득세 = 소득세의 10%
    isaSeparate: 9.9,           // ISA 비과세 한도 초과분 분리과세
    isaGeneralLimit: 2000000,   // ISA 일반형 비과세 한도(순이익)
    isaSeominLimit: 4000000,    // ISA 서민형·농어민형 비과세 한도
    isaAnnualCap: 20000000,     // ISA 연 납입한도
    isaTotalCap: 100000000,     // ISA 총 납입한도
    isaConvertCredit: 3000000,  // 만기 후 연금계좌 전환 추가 세액공제 한도(10%)
    pensionTax: { '55': 5.5, '70': 4.4, '80': 3.3 },
    pensionCreditCap: 9000000,  // 연금계좌 세액공제 한도
    pensionCreditLow: 16.5,     // 총급여 5,500만원 이하
    pensionCreditHigh: 13.2,    // 총급여 5,500만원 초과
    pensionSalaryBreak: 55000000,
    pensionAnnualCap: 18000000, // 연금저축 연 납입한도
    pensionPrivateThreshold: 15000000, // 사적연금 분리과세 기준
    pensionSeparate: 16.5,      // 사적연금 1,500만원 초과 시 분리과세
    financeIncomeThreshold: 20000000,  // 금융소득종합과세 기준
    healthOutsideThreshold: 20000000,  // 보수 외 소득 건보료 부과 기준
    overseasGainTax: 22,        // 해외주식 양도소득세 (소득세 20% + 지방세 2%)
    overseasGainDeduction: 2500000 // 해외주식 양도소득 기본공제(연)
  };

  var LIMITS = {
    initial: 10000000000,   // 초기 거치금 100억
    monthly: 100000000,     // 월 적립 1억
    years: 40,
    growth: 30,
    dividend: 20,
    inflation: 10,
    target: 1000000000000   // 목표 1조
  };

  var DEFAULTS = {
    initial: 1000000,
    monthly: 500000,
    years: 20,
    growth: 7,
    dividend: 3,
    inflation: 2,
    salary: 50000000,
    targetAsset: 500000000,
    targetMonthly: 2000000
  };

  var ACCOUNT_LABEL = { general: '일반계좌', isa: 'ISA', pension: '연금저축' };
  var ISA_LABEL = { general: 'ISA 일반형', seomin: 'ISA 서민형·농어민형' };
  var AGE_LABEL = { '55': '55~69세', '70': '70~79세', '80': '80세 이상' };
  var ACCOUNT_NOTE = {
    general: '배당 받을 때마다 15.4% 원천징수',
    isa: '운용 중 비과세 · 만기 정산 9.9%',
    pension: '과세이연 · 수령 시 5.5%'
  };

  /* ── 공통 ─────────────────────────────────────────────────── */
  function num(v, fallback, min, max) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    if (!isFinite(n)) n = fallback;
    return Math.min(max, Math.max(min, n));
  }

  function monthlyRate(annualPct) {
    var a = 1 + annualPct / 100;
    if (a <= 0) return -1;
    return Math.pow(a, 1 / 12) - 1;
  }

  function normalize(input) {
    var o = input && typeof input === 'object' ? input : {};
    var account = (o.account === 'isa' || o.account === 'pension') ? o.account : 'general';
    return {
      initial: num(o.initial, DEFAULTS.initial, 0, LIMITS.initial),
      monthly: num(o.monthly, DEFAULTS.monthly, 0, LIMITS.monthly),
      years: Math.round(num(o.years, DEFAULTS.years, 1, LIMITS.years)),
      growth: num(o.growth, DEFAULTS.growth, -20, LIMITS.growth),
      dividend: num(o.dividend, DEFAULTS.dividend, 0, LIMITS.dividend),
      inflation: num(o.inflation, DEFAULTS.inflation, 0, LIMITS.inflation),
      drip: o.drip === undefined ? true : !!o.drip,
      account: account,
      generalMode: o.generalMode === 'overseas' ? 'overseas' : 'domestic',
      isaType: o.isaType === 'seomin' ? 'seomin' : 'general',
      ageBand: RATE.pensionTax[String(o.ageBand)] ? String(o.ageBand) : '55',
      salary: num(o.salary, DEFAULTS.salary, 0, LIMITS.initial),
      targetAsset: num(o.targetAsset, DEFAULTS.targetAsset, 0, LIMITS.target),
      targetMonthly: num(o.targetMonthly, DEFAULTS.targetMonthly, 0, LIMITS.target)
    };
  }

  /** 그 계좌에서 배당 1원에 실제로 붙는 세율(%) — 운용 중 기준 */
  function dividendTaxPct(o) {
    if (o.account === 'general') return RATE.dividendTax;
    if (o.account === 'pension') return RATE.pensionTax[o.ageBand];
    return 0; // ISA: 운용 중 비과세, 만기 정산
  }

  function isaBooLimit(o) {
    return o.isaType === 'seomin' ? RATE.isaSeominLimit : RATE.isaGeneralLimit;
  }

  function pensionCreditRate(salary) {
    return salary <= RATE.pensionSalaryBreak ? RATE.pensionCreditLow : RATE.pensionCreditHigh;
  }

  /* ── 시뮬레이션 ───────────────────────────────────────────── */
  /**
   * 매월 복리로 굴리는 핵심 함수.
   * rows 는 연차별(12개월마다) 스냅샷입니다.
   */
  function simulate(input) {
    var o = normalize(input);
    var months = o.years * 12;
    var gm = monthlyRate(o.growth);
    var dm = monthlyRate(o.dividend);
    var divTaxRate = dividendTaxPct(o) / 100;

    var bal = o.initial;
    var cash = 0;              // 계좌 밖으로 받은 배당(세후·ISA·연금은 정산 전)
    var contributed = o.initial;
    var divGross = 0;          // 누적 배당(세전)
    var divTax = 0;            // 누적 배당세(일반계좌)
    var reinvested = 0;        // 배당 재투자 누계(일반계좌는 세후)
    var yearDivGross = 0;
    var yearDivTax = 0;
    var rows = [];

    var goalAssetYear = null;
    var goalDividendYear = null;
    var comprehensiveYear = null;
    var firstThresholdYear = null;

    if (o.targetAsset > 0 && bal >= o.targetAsset) goalAssetYear = 0;
    var startMonthlyNet = bal * (o.dividend / 100) / 12 * (1 - divTaxRate);
    if (o.targetMonthly > 0 && startMonthlyNet >= o.targetMonthly) goalDividendYear = 0;

    for (var m = 1; m <= months; m++) {
      // 1) 가격 상승
      bal *= (1 + gm);

      // 2) 배당 발생
      var div = bal * dm;
      divGross += div;
      yearDivGross += div;

      var net = div;
      if (o.account === 'general') {
        var t = div * divTaxRate;
        divTax += t;
        yearDivTax += t;
        net = div - t;
      }

      if (o.drip) {
        bal += net;
        reinvested += net;
      } else {
        cash += net;
      }

      // 3) 월 적립
      bal += o.monthly;
      contributed += o.monthly;

      // 4) 연차 스냅샷
      if (m % 12 === 0) {
        var year = m / 12;
        var monthlyGrossRow = bal * (o.dividend / 100) / 12;
        var monthlyNetRow = monthlyGrossRow * (1 - divTaxRate);

        if (o.account === 'general' && comprehensiveYear === null &&
            yearDivGross > RATE.financeIncomeThreshold) {
          comprehensiveYear = year;
        }
        if (!firstThresholdYear && (bal + cash) >= 100000000) firstThresholdYear = year;

        rows.push({
          year: year,
          contributed: contributed,
          balance: bal,
          cash: cash,
          total: bal + cash,
          earnings: bal + cash - contributed,
          dividendGross: yearDivGross,
          dividendTax: yearDivTax,
          cumDividendTax: divTax,
          monthlyDividendGross: monthlyGrossRow,
          monthlyDividendNet: monthlyNetRow,
          realBalance: bal / Math.pow(1 + o.inflation / 100, year)
        });

        if (goalAssetYear === null && o.targetAsset > 0 && bal >= o.targetAsset) goalAssetYear = year;
        if (goalDividendYear === null && o.targetMonthly > 0 && monthlyNetRow >= o.targetMonthly) {
          goalDividendYear = year;
        }

        yearDivGross = 0;
        yearDivTax = 0;
      }
    }

    var total = bal + cash;
    var earnings = Math.max(0, total - contributed);

    /* 정산 세금 — ISA 만기·연금 수령 시점 */
    var settleTax = 0;
    var settleNote = '';
    var isaLimit = isaBooLimit(o);
    if (o.account === 'isa') {
      settleTax = Math.max(0, earnings - isaLimit) * RATE.isaSeparate / 100;
      settleNote = ISA_LABEL[o.isaType] + ' 비과세 ' + (isaLimit / 10000) + '만원 초과분 9.9%';
    } else if (o.account === 'pension') {
      settleTax = earnings * RATE.pensionTax[o.ageBand] / 100;
      settleNote = '수령 시 연금소득세 ' + RATE.pensionTax[o.ageBand] + '% (' + AGE_LABEL[o.ageBand] + ')';
    } else if (o.generalMode === 'overseas') {
      var priceGainForTax = Math.max(0, bal - contributed - reinvested);
      settleTax = Math.max(0, priceGainForTax - RATE.overseasGainDeduction) * RATE.overseasGainTax / 100;
      settleNote = '매도 시 양도소득세 22% (연 250만원 기본공제) · 배당세는 매년';
    } else {
      settleNote = '배당세는 매년 반영 · 국내주식형 ETF 매매차익 비과세';
    }

    var finalNet = total - settleTax;
    var monthlyGross = bal * (o.dividend / 100) / 12;
    var taxPct = dividendTaxPct(o);
    var monthlyNet = monthlyGross * (1 - taxPct / 100);

    var creditBase = Math.min(o.monthly * 12, RATE.pensionCreditCap);
    var pensionCredit = creditBase * pensionCreditRate(o.salary) / 100;

    return {
      input: o,
      months: months,
      initial: o.initial,
      monthlyTotal: o.monthly * months,
      contributed: contributed,
      balance: bal,
      cash: cash,
      total: total,
      earnings: earnings,
      priceGain: bal - contributed - reinvested,
      reinvested: reinvested,
      dividendGross: divGross,
      dividendTax: divTax,
      dividendNet: divGross - divTax,
      settleTax: settleTax,
      settleNote: settleNote,
      generalMode: o.generalMode,
      finalBalance: total,
      finalNet: finalNet,
      realFinalNet: finalNet / Math.pow(1 + o.inflation / 100, o.years),
      realBalance: bal / Math.pow(1 + o.inflation / 100, o.years),
      multiple: contributed > 0 ? finalNet / contributed : 0,
      balanceMultiple: contributed > 0 ? bal / contributed : 0,
      monthlyDividendGross: monthlyGross,
      monthlyDividendNet: monthlyNet,
      annualDividendNet: monthlyNet * 12,
      dividendTaxPct: taxPct,
      annualDividendGross: monthlyGross * 12,
      isaLimit: isaLimit,
      pensionCredit: pensionCredit,
      pensionCreditRate: pensionCreditRate(o.salary),
      goalAssetYear: goalAssetYear,
      goalDividendYear: goalDividendYear,
      comprehensiveYear: comprehensiveYear,
      firstThresholdYear: firstThresholdYear,
      isaAnnualCapExceeded: o.account === 'isa' && o.monthly * 12 > RATE.isaAnnualCap,
      isaTotalCapExceeded: o.account === 'isa' && contributed > RATE.isaTotalCap,
      pensionCapExceeded: o.account === 'pension' && o.monthly * 12 > RATE.pensionAnnualCap,
      rows: rows
    };
  }

  /* ── 목표 월 배당에 필요한 자산 ───────────────────────────── */
  function neededForMonthly(targetMonthly, dividendPct, taxPct) {
    var yieldPct = num(dividendPct, 0, 0, LIMITS.dividend);
    if (yieldPct <= 0 || targetMonthly <= 0) return null;
    var annualGross = targetMonthly * 12 / Math.max(0.0001, 1 - taxPct / 100);
    return annualGross / (yieldPct / 100);
  }

  /* ── 필요한 월 적립액 역산 (이분 탐색) ────────────────────── */
  function solveMonthly(input, test) {
    var o = normalize(input);
    var base = o.monthly;
    if (test(simulate(Object.assign({}, o, { monthly: 0 })))) return 0;
    if (!test(simulate(Object.assign({}, o, { monthly: LIMITS.monthly })))) return null;
    var lo = 0;
    var hi = LIMITS.monthly;
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      if (test(simulate(Object.assign({}, o, { monthly: mid })))) hi = mid;
      else lo = mid;
    }
    void base;
    return Math.ceil(hi);
  }

  /** 목표 자산에 필요한 월 적립액 */
  function requiredMonthly(input, targetAsset) {
    var o = normalize(input);
    var target = num(targetAsset, o.targetAsset, 0, LIMITS.target);
    if (target <= 0) return 0;
    return solveMonthly(o, function (r) { return r.balance >= target; });
  }

  /** 목표 월 배당(세후)에 필요한 월 적립액 */
  function requiredMonthlyForDividend(input, targetMonthly) {
    var o = normalize(input);
    var target = num(targetMonthly, o.targetMonthly, 0, LIMITS.target);
    if (target <= 0) return 0;
    return solveMonthly(o, function (r) { return r.monthlyDividendNet >= target; });
  }

  /* ── 은퇴 현금흐름(배당) 계획 ─────────────────────────────── */
  function incomePlan(input) {
    var o = normalize(input);
    var s = simulate(o);
    var taxPct = dividendTaxPct(o);
    var needed = neededForMonthly(o.targetMonthly, o.dividend, taxPct);
    var monthlyNow = s.monthlyDividendNet;
    var gap = o.targetMonthly - monthlyNow;
    var withdrawalRate = s.finalNet > 0 ? (s.annualDividendNet / s.finalNet * 100) : 0;
    var targetWithdrawalRate = s.finalNet > 0 ? (o.targetMonthly * 12 / s.finalNet * 100) : 0;
    var achievedYear = s.goalDividendYear;
    var neededMonthly = needed === null ? null : requiredMonthly(
      Object.assign({}, o, { targetAsset: needed }), needed);

    return {
      input: o,
      result: s,
      needed: needed,
      monthlyNow: monthlyNow,
      monthlyNowGross: s.monthlyDividendGross,
      gap: gap,
      gapCapital: gap > 0 ? neededForMonthly(gap, o.dividend, taxPct) : 0,
      withdrawalRate: withdrawalRate,
      targetWithdrawalRate: targetWithdrawalRate,
      achievedYear: achievedYear,
      taxPct: taxPct,
      neededMonthly: neededMonthly
    };
  }

  /** 목표 월 배당을 50만·100만·150만·200만·300만으로 바꿔 본 표 */
  function targetTable(input) {
    var o = normalize(input);
    var s = simulate(o);
    var levels = [500000, 1000000, 1500000, 2000000, 3000000, 5000000];
    return levels.map(function (level) {
      var hit = null;
      for (var i = 0; i < s.rows.length; i++) {
        if (s.rows[i].monthlyDividendNet >= level) { hit = s.rows[i].year; break; }
      }
      return {
        target: level,
        needed: neededForMonthly(level, o.dividend, dividendTaxPct(o)),
        year: hit,
        reach: hit !== null
      };
    });
  }

  /* ── 계좌 비교 ────────────────────────────────────────────── */
  function compare(input) {
    var o = normalize(input);
    var general = simulate(Object.assign({}, o, { account: 'general' }));
    var isa = simulate(Object.assign({}, o, { account: 'isa' }));
    var pension = simulate(Object.assign({}, o, { account: 'pension' }));

    var list = [
      { key: 'general', label: ACCOUNT_LABEL.general, r: general },
      { key: 'isa', label: ACCOUNT_LABEL.isa, r: isa },
      { key: 'pension', label: ACCOUNT_LABEL.pension, r: pension }
    ];
    var best = list[0];
    list.forEach(function (it) { if (it.r.finalNet > best.r.finalNet) best = it; });

    var creditBase = Math.min(o.monthly * 12, RATE.pensionCreditCap);
    var creditRate = pensionCreditRate(o.salary);
    var credit = creditBase * creditRate / 100;

    return {
      input: o,
      general: general,
      isa: isa,
      pension: pension,
      list: list,
      best: best.key,
      iso: {
        isa: isa.finalNet - general.finalNet,
        pension: pension.finalNet - general.finalNet,
        isaVsPension: isa.finalNet - pension.finalNet
      },
      credit: credit,
      creditRate: creditRate,
      creditBase: creditBase,
      creditTotal: credit * o.years,
      warnings: {
        isaAnnual: o.monthly * 12 > RATE.isaAnnualCap,
        isaTotal: general.contributed > RATE.isaTotalCap,
        pensionAnnual: o.monthly * 12 > RATE.pensionAnnualCap,
        comprehensive: general.comprehensiveYear,
        pensionPrivate: pension.annualDividendGross > RATE.pensionPrivateThreshold
      }
    };
  }

  /* ── 참고 표: 기간별 결과 ─────────────────────────────────── */
  function horizonTable(input) {
    var o = normalize(input);
    var list = [5, 10, 15, 20, 30, 40].filter(function (y) { return y <= LIMITS.years; });
    return list.map(function (y) {
      var r = simulate(Object.assign({}, o, { years: y }));
      return {
        years: y,
        contributed: r.contributed,
        balance: r.balance,
        finalNet: r.finalNet,
        gains: r.earnings,
        multiple: r.balanceMultiple
      };
    });
  }

  /* ── 내보내기 ─────────────────────────────────────────────── */
  var api = {
    DATA_DATE: DATA_DATE,
    RATE: RATE,
    LIMITS: LIMITS,
    DEFAULTS: DEFAULTS,
    ACCOUNT_LABEL: ACCOUNT_LABEL,
    ACCOUNT_NOTE: ACCOUNT_NOTE,
    GENERAL_MODE_LABEL: { domestic: '국내주식형 ETF', overseas: '해외·채권형 ETF' },
    ISA_LABEL: ISA_LABEL,
    AGE_LABEL: AGE_LABEL,
    monthlyRate: monthlyRate,
    normalize: normalize,
    dividendTaxPct: dividendTaxPct,
    isaBooLimit: isaBooLimit,
    pensionCreditRate: pensionCreditRate,
    simulate: simulate,
    neededForMonthly: neededForMonthly,
    requiredMonthly: requiredMonthly,
    requiredMonthlyForDividend: requiredMonthlyForDividend,
    incomePlan: incomePlan,
    targetTable: targetTable,
    compare: compare,
    horizonTable: horizonTable
  };

  root.CompoundCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
