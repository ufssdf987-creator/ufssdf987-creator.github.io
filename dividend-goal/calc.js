/*!
 * calc.js — 월배당 목표 · 배당소득세 15.4% · ISA/연금 절세 · 금융소득 2,000만 · 건보료 기준선 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.DivGoalCalc 로 노출합니다.
 *
 * 근거 (2027년 부과분 기준 — 2027-01-01 시행)
 *  - 배당소득 원천징수 15.4%: 소득세 14%(소득세법 제129조제1항제1호라목·제2호나목)
 *    + 개인지방소득세 1.4%(지방세법 제103조의13, 소득세의 10%)
 *  - 금융소득 종합과세 2,000만원: 소득세법 제14조제3항제6호 — 이자·배당 합계가 넘으면
 *    그 소득을 다른 종합소득과 합산합니다.
 *  - ISA: 일반형 순이익 200만원·서민형(농어민형) 400만원까지 비과세, 초과분 9.9% 분리과세
 *    조세특례제한법 제91조의18. 연 납입한도 2,000만원·총 납입한도 1억원.
 *  - 연금저축·IRP 세액공제: 연 900만원 한도(연금저축 600만 + IRP 300만),
 *    총급여 5,500만원(종합소득 4,500만원) 이하 16.5%·초과 13.2% — 소득세법 제59조의3.
 *    연금계좌 안의 배당·이자는 수령 전까지 과세이연, 연금수령 시 3.3~5.5% 연금소득세
 *    (사적연금 연 1,500만원 초과 시 종합과세).
 *  - 건강보험료율 7.19%(동결), 장기요양보험료율 0.9994%(건강보험료의 13.90%):
 *    국민건강보험법 시행령 제44조(대통령령 제37003호, 2026-12-29 공포, 2027-01-01 시행), 보건복지부 고시.
 *    2026년 부과분은 장기요양보험료율 0.9448%(건강보험료의 13.14%)였습니다.
 *  - 직장가입자 보수 외 소득: 연 2,000만원 초과분에 소득월액보험료 부과, 가입자 전액 부담
 *    국민건강보험법 제71조·제76조, 시행규칙 제44조.
 *    · 이자·배당은 합계 1,000만원을 넘으면 **전액** 보수 외 소득에 합산합니다.
 *  - 피부양자 소득 요건: 연 소득 합계 2,000만원 이하 (시행규칙 별표 1의2).
 *  - 월 보험료 상한 4,715,790원(2027년, 근로자 본인 몫·합산 9,431,580원), 하한 20,160원
 *    (「월별 건강보험료액의 상한과 하한에 관한 고시」, 보건복지부 고시 제2026-280호, 2027-01-01 시행)
 *
 * 단순화한 부분 (화면 고지와 같음)
 *  - 배당은 연중 고르게(1/12씩) 들어오는 것으로 보고, 배당락·분기 배당 시차는 반영하지 않습니다.
 *  - 고배당기업 배당소득 분리과세(조세특례제한법 제104조의27, 2026.1.1 지급분부터)는
 *    선택 계산이 아니라 안내로만 다룹니다.
 *  - ISA는 총 납입한도 1억원까지만 담는 것으로 계산합니다(연 납입한도 2,000만원 별도).
 *  - 배당금 재투자·주가 변동·수수료·해외 원천징수는 넣지 않았습니다(국내 상장 배당 기준).
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2027-01-01';

  var RATE = {
    withholding: 15.4,          // 배당소득 원천징수 (소득세 14% + 지방소득세 1.4%)
    incomeTax: 14,
    localTax: 1.4,
    finThreshold: 20000000,     // 금융소득 종합과세 기준
    health: 7.19,               // 2027년 건강보험료율 (%, 동결)
    ltcRatio: 13.90,            // 장기요양보험료 = 건강보험료의 13.90% (2027년)
    ltcRate: 0.9994,            // 2027년 장기요양보험료율 (소득 대비 %)
    finInclude: 10000000,       // 보수 외 소득에 이자·배당을 합산하는 기준
    extraThreshold: 20000000,   // 직장가입자 보수 외 소득 부과 기준
    dependentIncome: 20000000,  // 피부양자 소득 요건
    premiumMax: 4715790,        // 2027년 월 보험료 상한
    isaGeneral: 2000000,        // ISA 일반형 비과세 한도
    isaSeomin: 4000000,         // ISA 서민형·농어민형 비과세 한도
    isaRate: 9.9,               // ISA 초과분 분리과세
    isaAnnualCap: 20000000,     // ISA 연 납입한도
    isaTotalCap: 100000000,     // ISA 총 납입한도
    pensionCap: 9000000,        // 연금계좌 세액공제 한도
    pensionSavingsCap: 6000000, // 연금저축 단독 한도
    pensionRateLow: 16.5,       // 총급여 5,500만원 이하
    pensionRateHigh: 13.2,      // 총급여 5,500만원 초과
    pensionSalaryBreak: 55000000,
    pensionPrivateThreshold: 15000000 // 사적연금 분리과세 기준
  };

  /* 연금소득세 — 연금수령 연령 (지방소득세 포함) */
  var PENSION_DRAW = {
    '55': { rate: 5.5, label: '55~69세 수령' },
    '70': { rate: 4.4, label: '70~79세 수령' },
    '80': { rate: 3.3, label: '80세 이상 수령' }
  };

  var ISA_LABEL = { general: 'ISA 일반형', seomin: 'ISA 서민형·농어민형' };

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : (fallback || 0);
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function won(n) { return Math.round(num(n, 0)); }

  /* ── 입력 정리 ─────────────────────────────────────────────── */
  function normalize(raw) {
    var o = raw || {};
    return {
      targetMonthly: clamp(num(o.targetMonthly, 1000000), 0, 100000000),   // 목표 세후 월배당
      yieldPct: clamp(num(o.yieldPct, 3.5), 0.1, 20),                       // 배당률(%)
      invested: clamp(num(o.invested, 0), 0, 100000000000),                // 지금 투자금
      otherInterest: clamp(num(o.otherInterest, 0), 0, 1000000000),        // 다른 금융소득(연 이자)
      isa: o.isa === 'seomin' ? 'seomin' : 'general',
      ageBand: PENSION_DRAW[o.ageBand] ? o.ageBand : '55',
      pensionPay: clamp(num(o.pensionPay, 0), 0, RATE.pensionCap),         // 연금계좌 연 납입액
      highSalary: !!o.highSalary,                                          // 총급여 5,500만원 초과
      employee: o.employee !== false                                        // 직장가입자 여부
    };
  }

  /* ── 1. 투자금 → 세후 배당 ─────────────────────────────────── */
  function dividend(invested, yieldPct) {
    var inv = Math.max(0, num(invested, 0));
    var y = Math.max(0, num(yieldPct, 0));
    var grossAnnual = inv * y / 100;
    var tax = grossAnnual * RATE.withholding / 100;
    var netAnnual = grossAnnual - tax;
    return {
      investment: inv,
      yieldPct: y,
      grossAnnual: won(grossAnnual),
      grossMonthly: won(grossAnnual / 12),
      incomeTax: won(grossAnnual * RATE.incomeTax / 100),
      localTax: won(grossAnnual * RATE.localTax / 100),
      tax: won(tax),
      taxMonthly: won(tax / 12),
      netAnnual: won(netAnnual),
      netMonthly: won(netAnnual / 12),
      effectiveRate: grossAnnual > 0 ? RATE.withholding : 0
    };
  }

  /* ── 2. 목표 세후 월배당 → 필요한 투자금 ──────────────────── */
  function required(targetMonthlyNet, yieldPct) {
    var target = Math.max(0, num(targetMonthlyNet, 0));
    var y = Math.max(0, num(yieldPct, 0));
    // 세후 = 세전 × (1 − 15.4%) 이므로, 필요한 세전 연배당 = 목표 × 12 ÷ 0.846
    var grossAnnual = target * 12 / (1 - RATE.withholding / 100);
    var tax = grossAnnual * RATE.withholding / 100;
    return {
      targetMonthlyNet: target,
      targetAnnualNet: target * 12,
      grossAnnual: won(grossAnnual),
      grossMonthly: won(grossAnnual / 12),
      tax: won(tax),
      investment: y > 0 ? Math.round(grossAnnual / (y / 100)) : 0,
      yieldPct: y
    };
  }

  /* ── 3. 계좌별(일반·ISA·연금) 세금 비교 ───────────────────── */
  function wrappers(grossAnnual, investment, opts) {
    var o = normalize(opts);
    var gross = Math.max(0, num(grossAnnual, 0));
    var inv = Math.max(0, num(investment, 0));
    var y = o.yieldPct;

    /* 일반 계좌 — 15.4% 원천징수 */
    var generalTax = won(gross * RATE.withholding / 100);
    var general = {
      key: 'general',
      label: '일반 계좌',
      tax: generalTax,
      net: won(gross - generalTax),
      rate: RATE.withholding,
      note: '배당마다 15.4%(소득세 14% + 지방소득세 1.4%) 원천징수'
    };

    /* ISA — 비과세 한도까지 0원, 초과분 9.9% 분리과세. 총 1억까지만 담을 수 있음 */
    var isaLimit = o.isa === 'seomin' ? RATE.isaSeomin : RATE.isaGeneral;
    var coveredInv = Math.min(inv, RATE.isaTotalCap);
    var coveredGross = y > 0 ? coveredInv * y / 100 : 0;
    var outsideGross = Math.max(0, gross - coveredGross);
    var taxableIsa = Math.max(0, coveredGross - isaLimit);
    var isaTax = won(taxableIsa * RATE.isaRate / 100 + outsideGross * RATE.withholding / 100);
    var isa = {
      key: 'isa',
      label: ISA_LABEL[o.isa],
      tax: isaTax,
      net: won(gross - isaTax),
      limit: isaLimit,
      covered: won(coveredGross),
      taxable: won(taxableIsa),
      outside: won(outsideGross),
      saved: won(generalTax - isaTax),
      capped: inv > RATE.isaTotalCap,
      note: '비과세 ' + (isaLimit / 10000) + '만원까지 0원 · 초과분 9.9% 분리과세'
    };

    /* 연금저축·IRP — 과세이연 + 납입 세액공제 */
    var creditRate = o.highSalary ? RATE.pensionRateHigh : RATE.pensionRateLow;
    var creditBase = Math.min(o.pensionPay, RATE.pensionCap);
    var credit = won(creditBase * creditRate / 100);
    var draw = PENSION_DRAW[o.ageBand];
    var pension = {
      key: 'pension',
      label: '연금저축·IRP',
      tax: 0,
      net: won(gross),
      credit: credit,
      creditRate: creditRate,
      creditBase: won(creditBase),
      drawRate: draw.rate,
      drawLabel: draw.label,
      drawTax: won(gross * draw.rate / 100),
      saved: won(generalTax + credit),
      note: '계좌 안에서는 과세이연(올해 0원) · 수령 시 연금소득세 ' + draw.rate + '%'
    };

    return { general: general, isa: isa, pension: pension, best: isa.tax < generalTax ? 'isa' : 'general' };
  }

  /* ── 4. 2,000만원 기준선 — 종합과세 · 건보료 ──────────────── */
  function limits(grossAnnual, otherInterest, opts) {
    var o = normalize(opts);
    var gross = Math.max(0, num(grossAnnual, 0));
    var interest = Math.max(0, num(otherInterest, 0));
    var financialSum = gross + interest;

    /* ① 금융소득 종합과세 */
    var finPct = financialSum / RATE.finThreshold * 100;
    var finOver = financialSum > RATE.finThreshold;
    var financial = {
      total: won(financialSum),
      limit: RATE.finThreshold,
      pct: finPct,
      over: finOver,
      remain: won(Math.max(0, RATE.finThreshold - financialSum)),
      excess: won(Math.max(0, financialSum - RATE.finThreshold))
    };

    /* ② 직장가입자 보수 외 소득 → 소득월액보험료 */
    var finIncluded = financialSum > RATE.finInclude ? financialSum : 0;
    var base = Math.max(0, finIncluded - RATE.extraThreshold);
    var monthlyIncome = base / 12;
    var health = 0;
    var capped = false;
    if (base > 0) {
      health = won(monthlyIncome * RATE.health / 100);
      if (health > RATE.premiumMax) { health = RATE.premiumMax; capped = true; }
    }
    var ltc = won(health * RATE.ltcRatio / 100);
    var extra = {
      included: won(finIncluded),
      added: finIncluded > 0,               // 1,000만원 초과 → 전액 합산
      base: won(base),
      limit: RATE.extraThreshold,
      pct: finIncluded / RATE.extraThreshold * 100,
      health: health,
      ltc: ltc,
      monthly: health + ltc,
      annual: (health + ltc) * 12,
      capped: capped,
      charged: base > 0,
      remain: won(Math.max(0, RATE.extraThreshold - finIncluded)),
      excess: won(base)
    };

    /* ③ 피부양자 소득 요건 (참고) */
    var dependent = {
      incomeSum: won(financialSum),
      eligible: financialSum <= RATE.dependentIncome,
      over: won(Math.max(0, financialSum - RATE.dependentIncome))
    };

    return { financial: financial, extra: extra, dependent: dependent, employee: o.employee };
  }

  /* ── 5. 목표별 필요 투자금 (50만·100만·200만) ───────────────── */
  var TARGET_LEVELS = [500000, 1000000, 2000000];

  function targetTable(yieldPct) {
    var y = clamp(num(yieldPct, 3.5), 0.1, 20);
    return TARGET_LEVELS.map(function (t) {
      var r = required(t, y);
      var step = r.investment;                       // 목표 달성에 필요한 투자금
      return {
        target: t,
        investment: r.investment,
        grossMonthly: r.grossMonthly,
        monthlyTax: won(r.tax / 12),
        /* 매달 100만원씩 모으면 몇 달 걸리나 (참고) */
        monthsAt1M: Math.ceil(step / 1000000),
        yearsAt1M: Math.round(Math.ceil(step / 1000000) / 12 * 10) / 10
      };
    });
  }

  /* ── 6. 전체 계획 ─────────────────────────────────────────── */
  function plan(raw) {
    var o = normalize(raw);
    var need = required(o.targetMonthly, o.yieldPct);
    var now = dividend(o.invested, o.yieldPct);
    var wrap = wrappers(need.grossAnnual, need.investment, o);
    var limit = limits(need.grossAnnual, o.otherInterest, o);
    var achievement = need.investment > 0 ? clamp(o.invested / need.investment * 100, 0, 1000) : 0;

    return {
      dataDate: DATA_DATE,
      input: o,
      need: need,
      now: now,
      wrapper: wrap,
      limit: limit,
      hasNow: o.invested > 0,
      achievement: achievement,
      remain: won(Math.max(0, need.investment - o.invested)),
      monthlyGap: won(Math.max(0, o.targetMonthly - now.netMonthly)),
      bestMonthlyNet: Math.max(wrap.general.net, wrap.isa.net) / 12
    };
  }

  root.DivGoalCalc = {
    DATA_DATE: DATA_DATE,
    RATE: RATE,
    PENSION_DRAW: PENSION_DRAW,
    ISA_LABEL: ISA_LABEL,
    normalize: normalize,
    dividend: dividend,
    required: required,
    wrappers: wrappers,
    limits: limits,
    targetTable: targetTable,
    plan: plan,
    won: won
  };
})(window);
