/*!
 * calc.js — 2027 배당소득세 · 금융소득종합과세 · 건강보험료 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.DivTaxCalc 로 노출합니다.
 *
 * 근거 (2027년 부과분 기준 — 2027-01-01 시행)
 *  - 배당·이자 원천징수 15.4%: 소득세 14%(소득세법 제129조제1항제1호라목·제2호나목)
 *      + 개인지방소득세 1.4%(지방세법 제103조의13, 소득세의 10%)
 *  - 금융소득종합과세 기준 2,000만원: 소득세법 제14조제3항제6호.
 *      이자·배당 합계가 2,000만원을 넘으면 그 소득을 다른 종합소득과 합산합니다.
 *  - 비교과세(산출세액): 소득세법 제62조
 *      ① (2,000만원 초과분 + 다른 종합소득금액 − 종합소득공제) × 기본세율 + 2,000만원 × 14%
 *      ② 이자·배당 전체 × 14% + (다른 종합소득금액 − 종합소득공제) × 기본세율
 *      → ①·② 중 큰 금액. 2,000만원 이하이면 ② 금액.
 *      이 덕분에 금융소득에 붙는 세금은 아무리 적어도 15.4%(지방소득세 포함)가 됩니다.
 *  - 기본세율 8구간: 소득세법 제55조 (1,400만·5,000만·8,800만·1억5,000만·3억·5억·10억)
 *  - 근로소득공제: 소득세법 제47조 (한도 2,000만원)
 *  - 미국 배당 원천징수 15%: 한·미 조세조약 제12조. 국내에서는 15.4%와의 차액 0.4%를
 *      추가 부담하는 것으로 모의 계산합니다(외국납부세액공제 한도에 따라 0원이 될 수 있음).
 *  - 건강보험료율 7.19%(동결), 장기요양보험료율 0.9994%(건강보험료의 13.90%):
 *      국민건강보험법 시행령 제44조(대통령령 제37003호, 2026-12-29 공포, 2027-01-01 시행), 보건복지부 고시
 *      2026년 부과분은 장기요양보험료율 0.9448%(건강보험료의 13.14%)
 *  - 직장가입자 보수 외 소득: 연 2,000만원 초과분에 부과, 본인 전액 부담
 *      국민건강보험법 제71조·제76조, 시행규칙 제44조
 *      · 이자·배당은 합계 1,000만원을 넘으면 **전액** 보수 외 소득에 합산합니다.
 *      · 근로소득(주된 직장 보수 제외)·연금소득은 50%, 사업·기타·이자배당은 100% 반영
 *  - 피부양자 소득 요건: 연 소득 합계 2,000만원 이하 (시행규칙 별표 1의2, 2025.4.23 개정)
 *  - 월 보험료 상한 4,715,790원(2027년, 근로자 본인 몫·합산 9,431,580원)·하한 20,160원:
 *      「월별 건강보험료액의 상한과 하한에 관한 고시」 보건복지부 고시 제2026-280호(2027-01-01 시행)
 *  - ISA: 일반형 순이익 200만원·서민형(농어민형) 400만원까지 비과세, 초과분 9.9% 분리과세
 *      조세특례제한법 제91조의18. 연 납입한도 2,000만원·총 1억원
 *  - 연금계좌 세액공제: 연 900만원 한도, 총급여 5,500만원(종합소득 4,500만원) 이하 16.5%·초과 13.2%
 *      소득세법 제59조의3. 연금수령 시 3.3~5.5% 연금소득세, 사적연금 1,500만원 초과 시 종합과세
 *  - 고배당기업 배당소득 분리과세(2026.1.1 지급분부터, 2028년까지 한시):
 *      조세특례제한법 제104조의27 — 2,000만원 이하 14%, 3억원 이하 20%, 50억원 이하 25%, 초과 30%.
 *      이 계산기는 일반 배당 기준이며 분리과세는 계산하지 않습니다(안내만).
 *
 * 단순화한 부분 (화면 고지와 동일)
 *  - 국내 법인 배당의 배당가산(gross-up)과 배당세액공제는 서로 상쇄되는 성격이라 반영하지 않았습니다.
 *  - 종합소득공제는 기본공제와 국민연금보험료만 추정합니다(특별소득공제·세액공제 제외).
 *  - 지역가입자 보험료의 재산분은 반영하지 않습니다.
 *  - 원 단위 반올림으로 실제 고지·납부액과 몇 원 차이가 날 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2027-01-01';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RATE = {
    withholding: 15.4,        // 배당·이자 원천징수 (소득세 14% + 지방소득세 1.4%)
    incomeTax: 14,            // 소득세 원천징수세율
    localRate: 10,            // 개인지방소득세 = 소득세의 10%
    usWithholding: 15,        // 미국 배당 원천징수(조세조약)
    finThreshold: 20000000,   // 금융소득종합과세 기준
    health: 7.19,             // 2027년 건강보험료율 (%, 동결)
    ltc: 0.9994,              // 2027년 장기요양보험료율 (소득 대비 %)
    ltcRatio: 13.90,          // 건강보험료 대비 장기요양보험료 (%)
    finInclude: 10000000,     // 보수 외 소득에 이자·배당을 합산하는 기준
    extraThreshold: 20000000, // 직장가입자 보수 외 소득 부과 기준
    dependentIncome: 20000000,// 피부양자 소득 요건
    premiumMin: 20160,        // 월 보험료 하한
    premiumMax: 4715790,      // 2027년 월 보험료 상한 (근로자 본인 몫)
    incomeFloorMonthly: 280000, // 소득월액 하한 기준
    basicDeduction: 1500000,  // 기본공제 1인
    npsRate: 5.0,             // 2027년 국민연금 근로자 부담률 (%, 2027-01-01 9.5→10.0%)
    npsMonthlyCap: 6590000,   // 국민연금 기준소득월액 상한 (2027년 1~6월분 659만 유지, 7월분부터 고시 예정)
    isaGeneral: 2000000,      // ISA 일반형 비과세 한도
    isaSeomin: 4000000,       // ISA 서민형·농어민형 비과세 한도
    isaRate: 9.9,             // ISA 초과분 분리과세
    isaAnnualCap: 20000000,   // ISA 연 납입한도
    isaTotalCap: 100000000,   // ISA 총 납입한도
    pensionCap: 9000000,      // 연금계좌 세액공제 한도
    pensionSavingsCap: 6000000, // 연금저축 단독 한도
    pensionRateLow: 16.5,     // 총급여 5,500만원 이하
    pensionRateHigh: 13.2,    // 총급여 5,500만원 초과
    pensionSalaryBreak: 55000000,
    pensionBusinessBreak: 45000000,
    pensionPrivateThreshold: 15000000, // 사적연금 분리과세 기준
    pensionSeparate: 16.5,    // 사적연금 1,500만원 초과 시 분리과세
    dividendSpecialLow: 20000000,  // 고배당 분리과세 14% 구간
    dividendSpecialHigh: 300000000 // 고배당 분리과세 20% 구간
  };

  /* 연금소득세 — 연금수령 연령 (지방소득세 포함) */
  var PENSION_DRAW = {
    '55': { rate: 5.5, label: '55~69세' },
    '70': { rate: 4.4, label: '70~79세' },
    '80': { rate: 3.3, label: '80세 이상' }
  };

  /* 종합소득세 기본세율 8구간 — 소득세법 제55조 */
  var BRACKETS = [
    { upTo: 14000000, rate: 6, progressive: 0 },
    { upTo: 50000000, rate: 15, progressive: 1260000 },
    { upTo: 88000000, rate: 24, progressive: 5760000 },
    { upTo: 150000000, rate: 35, progressive: 15440000 },
    { upTo: 300000000, rate: 38, progressive: 19940000 },
    { upTo: 500000000, rate: 40, progressive: 25940000 },
    { upTo: 1000000000, rate: 42, progressive: 35940000 },
    { upTo: Infinity, rate: 45, progressive: 65940000 }
  ];

  /* 근로소득공제 — 소득세법 제47조 */
  var EARNED = {
    cap: 20000000,
    tiers: [
      { upTo: 5000000, rate: 0.70, base: 0, from: 0 },
      { upTo: 15000000, rate: 0.40, base: 3500000, from: 5000000 },
      { upTo: 45000000, rate: 0.15, base: 7500000, from: 15000000 },
      { upTo: 100000000, rate: 0.05, base: 12000000, from: 45000000 },
      { upTo: Infinity, rate: 0.02, base: 14750000, from: 100000000 }
    ]
  };

  var OTHER_TYPE_LABEL = {
    none: '다른 소득 없음',
    earned: '근로소득',
    business: '사업소득'
  };

  var ISA_LABEL = { general: 'ISA 일반형', seomin: 'ISA 서민형·농어민형' };

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function won(n) { return Math.round(n); }

  /* 장기요양보험료 = 건강보험료 × 0.9994 / 7.19 */
  function ltcOf(health) {
    var h = num(health, 0);
    if (h <= 0) return 0;
    return won(h * RATE.ltc / RATE.health);
  }

  function normalize(opts) {
    var o = opts || {};
    var domestic = clamp(num(o.domestic, 0), 0, 1000000000000);
    var foreign = clamp(num(o.foreign, 0), 0, 1000000000000);
    var interest = clamp(num(o.interest, 0), 0, 1000000000000);
    var otherType = OTHER_TYPE_LABEL[o.otherType] ? o.otherType : 'none';
    var otherAmount = clamp(num(o.otherAmount, 0), 0, 1000000000000);
    var persons = clamp(Math.round(num(o.persons, 1)), 1, 10);
    return {
      domestic: domestic,
      foreign: foreign,
      interest: interest,
      total: domestic + foreign + interest,
      otherType: otherType,
      otherTypeLabel: OTHER_TYPE_LABEL[otherType],
      otherAmount: otherAmount,
      persons: persons,
      mode: o.mode === 'dependent' ? 'dependent' : 'employee',
      isa: o.isa === 'seomin' ? 'seomin' : 'general',
      pensionPay: clamp(num(o.pensionPay, 0), 0, RATE.pensionCap),
      ageBand: PENSION_DRAW[String(o.ageBand)] ? String(o.ageBand) : '55'
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 1. 기본 공제·세율 도구
   * ══════════════════════════════════════════════════════════ */
  function earnedDeduction(gross) {
    var g = Math.max(0, num(gross, 0));
    if (g <= 0) return 0;
    for (var i = 0; i < EARNED.tiers.length; i++) {
      var t = EARNED.tiers[i];
      if (g <= t.upTo) {
        return Math.min(EARNED.cap, t.base + (g - t.from) * t.rate);
      }
    }
    return EARNED.cap;
  }

  function npsDeduction(gross) {
    var cap = RATE.npsMonthlyCap * 12;
    var base = Math.min(Math.max(0, num(gross, 0)), cap);
    return base * RATE.npsRate / 100;
  }

  function bracketTax(base) {
    var b = Math.max(0, num(base, 0));
    if (b <= 0) return 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      var row = BRACKETS[i];
      if (b <= row.upTo) {
        return Math.max(0,(b * row.rate / 100) - row.progressive);
      }
    }
    return 0;
  }

  function bracketOf(base) {
    var b = Math.max(0, num(base, 0));
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i].upTo) return BRACKETS[i];
    }
    return BRACKETS[BRACKETS.length - 1];
  }

  /* ══════════════════════════════════════════════════════════
   * 2. 다른 종합소득 정리 (근로 / 사업)
   * ══════════════════════════════════════════════════════════ */
  function otherIncomeInfo(n) {
    var deduction = RATE.basicDeduction * n.persons;
    var incomeAmount = 0;
    var earnedDed = 0;

    if (n.otherType === 'earned') {
      earnedDed = earnedDeduction(n.otherAmount);
      incomeAmount = Math.max(0, n.otherAmount - earnedDed);
      deduction += npsDeduction(n.otherAmount);
    } else if (n.otherType === 'business') {
      incomeAmount = n.otherAmount;
    }

    return {
      type: n.otherType,
      typeLabel: n.otherTypeLabel,
      gross: n.otherAmount,
      earnedDeduction: earnedDed,
      incomeAmount: incomeAmount,
      deduction: deduction,
      taxable: Math.max(0, incomeAmount - deduction),
      persons: n.persons
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 3. 종합소득 산출세액 (소득세법 제62조 비교과세)
   * ══════════════════════════════════════════════════════════ */
  function assess(otherIncome, otherDeduction, financial) {
    var otherTaxable = Math.max(0, otherIncome - otherDeduction);
    var taxOther = bracketTax(otherTaxable);
    var over = Math.max(0, financial - RATE.finThreshold);
    var tax2 = financial * RATE.incomeTax / 100 + taxOther;
    var result = {
      over: over,
      taxOther: taxOther,
      tax1: 0,
      tax2: tax2,
      national: tax2,
      method: over > 0 ? 'separate' : 'withholding',
      base1: 0,
      baseOther: otherTaxable,
      bracket: bracketOf(otherTaxable)
    };

    if (over > 0) {
      var base1 = Math.max(0, otherIncome + over - otherDeduction);
      var tax1 = bracketTax(base1) + RATE.finThreshold * RATE.incomeTax / 100;
      result.base1 = base1;
      result.tax1 = tax1;
      result.national = Math.max(tax1, tax2);
      result.method = tax1 >= tax2 ? 'combined' : 'separate';
      result.bracket = bracketOf(base1);
    }
    return result;
  }

  /* ══════════════════════════════════════════════════════════
   * 4. 배당소득세 — 원천징수 + 종합과세 추가분
   * ══════════════════════════════════════════════════════════ */
  function tax(opts) {
    var n = normalize(opts);
    var oi = otherIncomeInfo(n);
    var a = assess(oi.incomeAmount, oi.deduction, n.total);
    var aNoFin = assess(oi.incomeAmount, oi.deduction, 0);

    /* 지방소득세 10% 포함 총부담 */
    var withLocal = a.national * (1 + RATE.localRate / 100);
    var withoutLocal = aNoFin.national * (1 + RATE.localRate / 100);
    var burden = withLocal - withoutLocal;

    var withheld = won(n.total * RATE.withholding / 100);
    var extra = Math.max(0, won(burden) - withheld);

    var domesticWithheld = won(n.domestic * RATE.withholding / 100);
    var interestWithheld = won(n.interest * RATE.withholding / 100);
    var foreignUs = won(n.foreign * RATE.usWithholding / 100);
    var foreignKr = won(n.foreign * (RATE.withholding - RATE.usWithholding) / 100);

    /* 마지막 100만원에 붙는 세율 (건보료 제외) */
    var marginalRate = 0;
    if (n.total > 0) {
      var step = Math.min(1000000, n.total);
      var aLower = assess(oi.incomeAmount, oi.deduction, n.total - step);
      var burdenLower = (aLower.national - aLower.taxOther) * (1 + RATE.localRate / 100);
      var burdenNow = (a.national - a.taxOther) * (1 + RATE.localRate / 100);
      marginalRate = (burdenNow - burdenLower) / step * 100;
    }

    return {
      input: n,
      other: oi,
      assess: a,
      financial: {
        domestic: n.domestic,
        foreign: n.foreign,
        interest: n.interest,
        total: n.total
      },
      threshold: RATE.finThreshold,
      comprehensive: n.total > RATE.finThreshold,
      over: a.over,
      room: Math.max(0, RATE.finThreshold - n.total),
      withheld: {
        domestic: domesticWithheld,
        interest: interestWithheld,
        foreignUs: foreignUs,
        foreignKr: foreignKr,
        total: domesticWithheld + interestWithheld + foreignUs + foreignKr
      },
      burden: won(burden),
      extra: extra,
      net: won(n.total - burden),
      effectiveRate: n.total > 0 ? burden / n.total * 100 : 0,
      marginalRate: marginalRate,
      bracketRate: a.bracket.rate,
      deMinimis: n.total > 0 && n.total <= RATE.finThreshold
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 5. 건강보험료 — 직장가입자 보수 외 소득 / 피부양자
   * ══════════════════════════════════════════════════════════ */
  function regionalEstimate(annualIncome) {
    var annual = Math.max(0, num(annualIncome, 0));
    var monthly = annual / 12;
    var floored = false;
    var premium;
    if (monthly <= RATE.incomeFloorMonthly) {
      floored = true;
      premium = RATE.premiumMin;
      monthly = RATE.premiumMin / (RATE.health / 100);
    } else {
      premium = won(monthly * RATE.health / 100);
    }
    premium = Math.min(premium, RATE.premiumMax);
    var ltc = ltcOf(premium);
    return {
      annualIncome: annual,
      monthlyIncome: monthly,
      health: premium,
      ltc: ltc,
      monthly: premium + ltc,
      annual: (premium + ltc) * 12,
      floored: floored
    };
  }

  function health(opts) {
    var n = normalize(opts);
    var finIncluded = n.total > RATE.finInclude ? n.total : 0;
    var business = n.otherType === 'business' ? n.otherAmount : 0;
    var outside = finIncluded + business;
    var base = Math.max(0, outside - RATE.extraThreshold);
    var monthlyIncome = base / 12;
    var premium = 0;
    var capped = false;

    if (base > 0) {
      premium = won(monthlyIncome * RATE.health / 100);
      if (premium > RATE.premiumMax) {
        premium = RATE.premiumMax;
        capped = true;
      }
    }
    var ltc = ltcOf(premium);

    var incomeSum = n.total + business;
    var eligible = incomeSum <= RATE.dependentIncome;
    var regional = regionalEstimate(finIncluded);

    return {
      mode: n.mode,
      financial: n.total,
      finIncluded: finIncluded,
      finIncludedAll: n.total > RATE.finInclude,
      business: business,
      outside: outside,
      base: base,
      monthlyIncome: monthlyIncome,
      health: premium,
      ltc: ltc,
      monthly: premium + ltc,
      annual: (premium + ltc) * 12,
      capped: capped,
      charged: base > 0,
      threshold: RATE.extraThreshold,
      dependent: {
        incomeSum: incomeSum,
        eligible: eligible,
        room: RATE.dependentIncome - incomeSum,
        over: Math.max(0, incomeSum - RATE.dependentIncome),
        regional: regional
      }
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 6. ISA · 연금계좌 절세 비교
   * ══════════════════════════════════════════════════════════ */
  function pensionRate(n) {
    if (n.otherType === 'earned') {
      return n.otherAmount <= RATE.pensionSalaryBreak ? RATE.pensionRateLow : RATE.pensionRateHigh;
    }
    if (n.otherType === 'business') {
      return n.otherAmount <= RATE.pensionBusinessBreak ? RATE.pensionRateLow : RATE.pensionRateHigh;
    }
    return RATE.pensionRateLow;
  }

  function saving(opts) {
    var n = normalize(opts);
    var t = tax(opts);
    var h = health(opts);

    var isaLimit = n.isa === 'seomin' ? RATE.isaSeomin : RATE.isaGeneral;
    var isaTaxable = Math.max(0, n.total - isaLimit);
    var isaTax = won(isaTaxable * RATE.isaRate / 100);

    var rate = pensionRate(n);
    var credit = won(n.pensionPay * rate / 100);
    var drawRate = PENSION_DRAW[n.ageBand].rate;
    var drawTax = won(n.pensionPay * drawRate / 100);

    var general = {
      tax: t.burden,
      health: h.mode === 'employee' ? h.annual : (h.dependent.eligible ? 0 : h.dependent.regional.annual),
      credit: 0,
      total: 0
    };
    general.total = general.tax + general.health;

    var isa = {
      tax: isaTax,
      health: 0,
      credit: 0,
      total: isaTax,
      limit: isaLimit,
      taxable: isaTaxable,
      saved: general.total - isaTax
    };

    var pension = {
      tax: 0,                    // 과세이연: 올해는 과세하지 않음
      health: 0,                 // 수령 전까지 소득으로 잡히지 않음
      credit: credit,
      total: -credit,
      rate: rate,
      drawRate: drawRate,
      drawLabel: PENSION_DRAW[n.ageBand].label,
      drawTax: drawTax,
      saved: general.total + credit
    };

    /* 같은 해 세금만 비교합니다. 연금계좌는 과세이연이라 나란히 견주지 않고 따로 안내합니다. */
    var best = isa.total < general.total ? 'isa' : 'general';

    return {
      input: n,
      general: general,
      isa: isa,
      pension: pension,
      isaLabel: ISA_LABEL[n.isa],
      best: best,
      pensionApplies: n.pensionPay > 0,
      tax: t,
      health: h
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 7. 구간별 표 — 금융소득이 늘면 세금·보험료가 어떻게 변하나
   * ══════════════════════════════════════════════════════════ */
  var SCENARIO_LEVELS = [10000000, 20000000, 30000000, 50000000, 100000000];

  function taxTable(opts) {
    var n = normalize(opts);
    return SCENARIO_LEVELS.map(function (level) {
      var r = tax({
        domestic: level, foreign: 0, interest: 0,
        otherType: n.otherType, otherAmount: n.otherAmount, persons: n.persons
      });
      return {
        level: level,
        burden: r.burden,
        extra: r.extra,
        net: r.net,
        rate: r.effectiveRate,
        comprehensive: r.comprehensive
      };
    });
  }

  function healthTable(opts) {
    var n = normalize(opts);
    return SCENARIO_LEVELS.map(function (level) {
      var h = health({
        domestic: level, foreign: 0, interest: 0,
        otherType: n.otherType, otherAmount: n.otherAmount, mode: n.mode
      });
      return {
        level: level,
        base: h.base,
        monthly: h.monthly,
        annual: h.annual
      };
    });
  }

  /* ══════════════════════════════════════════════════════════
   * 8. 고배당기업 배당소득 분리과세 (참고 계산·안내용)
   * ══════════════════════════════════════════════════════════ */
  function dividendSpecial(amount) {
    var a = Math.max(0, num(amount, 0));
    var tax = 0;
    if (a <= RATE.dividendSpecialLow) {
      tax = a * 14 / 100;
    } else if (a <= RATE.dividendSpecialHigh) {
      tax = RATE.dividendSpecialLow * 0.14 + (a - RATE.dividendSpecialLow) * 0.20;
    } else {
      tax = RATE.dividendSpecialLow * 0.14
        + (RATE.dividendSpecialHigh - RATE.dividendSpecialLow) * 0.20
        + (5000000000 - RATE.dividendSpecialHigh) * 0.25
        + (a - 5000000000) * 0.30;
    }
    return {
      amount: a,
      tax: won(tax),
      local: won(tax * RATE.localRate / 100),
      total: won(tax * (1 + RATE.localRate / 100))
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 내보내기
   * ══════════════════════════════════════════════════════════ */
  var api = {
    DATA_DATE: DATA_DATE,
    RATE: RATE,
    BRACKETS: BRACKETS,
    EARNED: EARNED,
    PENSION_DRAW: PENSION_DRAW,
    OTHER_TYPE_LABEL: OTHER_TYPE_LABEL,
    ISA_LABEL: ISA_LABEL,
    SCENARIO_LEVELS: SCENARIO_LEVELS,
    normalize: normalize,
    earnedDeduction: earnedDeduction,
    npsDeduction: npsDeduction,
    bracketTax: bracketTax,
    bracketOf: bracketOf,
    otherIncomeInfo: otherIncomeInfo,
    assess: assess,
    tax: tax,
    ltcOf: ltcOf,
    regionalEstimate: regionalEstimate,
    health: health,
    saving: saving,
    taxTable: taxTable,
    healthTable: healthTable,
    dividendSpecial: dividendSpecial
  };

  root.DivTaxCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
