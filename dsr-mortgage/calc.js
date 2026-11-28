/*!
 * calc.js — 2026 스트레스 DSR 3단계 · 주담대/신용대출 한도 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.DsrCalc 로 노출합니다.
 *
 * 근거 (2026년 하반기 기준, 2026-11-28 확인)
 *  - 스트레스 DSR: 금융위원회 「스트레스 DSR 제도」 금융행정지도(관리번호 제2024-002호,
 *      유효 2026.7.1~2026.12.31) 및 은행연합회 「2026년 하반기 스트레스 DSR 운영방안」(2026.6.30).
 *      · 수도권·규제지역 주담대: 스트레스 금리 3.0% × 기본 적용비율 100% (3단계)
 *      · 수도권·규제지역 外(지방) 주담대: 스트레스 금리 1.5% × 기본 적용비율 50% (2단계 유지)
 *      · 신용대출·기타대출: 스트레스 금리 1.5% × 기본 적용비율 100% (3단계)
 *      · 최종 가산 = 스트레스 금리 × 기본 적용비율 × 대출유형별 적용비율
 *  - 대출유형별 적용비율(3단계): 변동형·고정 5년 미만 100%,
 *      혼합형 80/60/40/0%, 주기형 40/30/20/0% (고정기간 또는 변동주기 ÷ 만기 = 30·50·70% 구간)
 *  - 대출유형별 적용비율(2단계): 혼합형 60/40/20/0%, 주기형 30/20/10/0%
 *  - 신용대출 유형별: 만기 5년 이상 고정 0%, 만기 3~5년 고정 60%, 그 외(변동·3년 미만 고정) 100%.
 *      신용대출은 총 잔액이 1억원을 초과할 때만 스트레스 금리를 부과합니다.
 *  - DSR 한도: 은행권 40%, 2금융권 50% (은행업감독규정 제26조의2 등, 2018.10월 이후 적용).
 *      DSR = (기존 대출 연간 원리금 + 신규 대출 연간 원리금) ÷ 연소득.
 *  - 스트레스 금리는 심사용으로만 더하며 실제 대출금리에는 붙지 않습니다.
 *
 * 계산식
 *  - 원리금균등: 월 상환액 = 원금 × i ÷ (1 − (1+i)^−n), i = 연이율 ÷ 12
 *  - 원금균등  : 매달 원금 = 원금 ÷ n, 이자 = 남은 잔액 × i (첫해 12개월 합을 연간 원리금으로 봄)
 *  - 최대 한도 = (연소득 × DSR 기준 − 기존 대출 연간 원리금) ÷ (1원당 연간 원리금)
 *      두 상환 방식 모두 원금에 대해 선형이므로 나눗셈 한 번으로 정확히 풀립니다.
 *  - 한도는 만원 단위로 내림(floor)해 DSR 기준을 넘지 않게 합니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-28';
  var MIN_RATE = 0.1;

  /* ── 2026년 하반기 스트레스 DSR 규칙 ───────────────────────── */
  var RULES = {
    period: '2026-07-01 ~ 2026-12-31',
    periodLabel: '2026년 하반기',
    stress: {
      capital: { base: 3.0, baseRatio: 1.0, level: 3, label: '수도권·규제지역 주담대' },
      local: { base: 1.5, baseRatio: 0.5, level: 2, label: '지방(규제지역 外) 주담대' },
      credit: { base: 1.5, baseRatio: 1.0, level: 3, label: '신용대출·기타대출' }
    },
    /* 고정기간(또는 변동주기) ÷ 만기 구간: 30% 미만 / 30~50% / 50~70% / 70% 이상 */
    typeRatio: {
      mortgage: {
        3: { mixed: [0.8, 0.6, 0.4, 0], periodic: [0.4, 0.3, 0.2, 0] },
        2: { mixed: [0.6, 0.4, 0.2, 0], periodic: [0.3, 0.2, 0.1, 0] }
      }
    },
    bucketLabel: ['고정 비중 30% 미만', '30~50%', '50~70%', '70% 이상(미적용)'],
    creditFreeLimit: 100000000   /* 신용대출 스트레스 금리 면제 한도 1억원 */
  };

  var RATE_TYPE_LABEL = {
    variable: '변동형',
    mixed: '혼합형',
    periodic: '주기형',
    fixed: '고정형'
  };
  var METHOD_LABEL = {
    equal: '원리금균등',
    principal: '원금균등'
  };
  var PRODUCT_LABEL = {
    mortgage: '주택담보대출',
    credit: '신용대출'
  };
  var EXISTING_KINDS = [
    { id: 'mortgage', label: '주담대', hint: '주택담보대출' },
    { id: 'credit', label: '신용대출', hint: '직장인·마이너스 외 신용' },
    { id: 'overdraft', label: '마이너스통장', hint: '한도 전체의 이자' },
    { id: 'auto', label: '자동차할부', hint: '자동차 담보 할부' }
  ];

  var LIMITS = {
    income: { min: 0, max: 2000000000 },
    rate: { min: 0, max: 30 },
    termYears: { min: 1, max: 50 },
    fixedYears: { min: 0, max: 50 },
    existing: { min: 0, max: 2000000000 }
  };

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round2(v) { return Math.round((v + Number.EPSILON) * 100) / 100; }
  function roundWon(v) { return Math.round(v); }
  function floorMan(v) { return Math.floor(v / 10000) * 10000; }

  function productOf(v) { return v === 'credit' ? 'credit' : 'mortgage'; }
  function regionOf(v) { return v === 'local' ? 'local' : 'capital'; }
  function rateTypeOf(v) { return RATE_TYPE_LABEL[v] ? v : 'variable'; }
  function methodOf(v) { return METHOD_LABEL[v] ? v : 'equal'; }
  function dsrLimitOf(v) { return num(v, 40) >= 50 ? 50 : 40; }

  function bucketOf(sharePct) {
    if (sharePct < 30) return 0;
    if (sharePct < 50) return 1;
    if (sharePct < 70) return 2;
    return 3;
  }

  /* ══════════════════════════════════════════════════════════
   * 1. 스트레스 가산금리
   * ══════════════════════════════════════════════════════════ */
  function stress(opts) {
    var o = opts || {};
    var product = productOf(o.product);
    var region = regionOf(o.region);
    var rateType = rateTypeOf(o.rateType);
    var termYears = clamp(num(o.termYears, 30), LIMITS.termYears.min, LIMITS.termYears.max);
    var fixedYears = clamp(num(o.fixedYears, 5), 0, termYears);

    var rule = product === 'credit' ? RULES.stress.credit
      : (region === 'capital' ? RULES.stress.capital : RULES.stress.local);

    var typeRatio;
    var bucket = null;
    var basis = '';

    if (product === 'credit') {
      if (rateType !== 'fixed' || termYears < 3) {
        typeRatio = 1;
        basis = rateType === 'fixed' ? '만기 3년 미만 고정' : '변동금리';
      } else if (termYears < 5) {
        typeRatio = 0.6;
        basis = '만기 3~5년 고정';
      } else {
        typeRatio = 0;
        basis = '만기 5년 이상 고정';
      }
    } else if (rateType === 'fixed') {
      typeRatio = 0;
      basis = '순수 고정금리';
    } else if (rateType === 'variable') {
      typeRatio = 1;
      basis = '변동형';
    } else if (fixedYears < 5) {
      typeRatio = 1;
      basis = '고정 5년 미만';
    } else {
      var share = termYears > 0 ? fixedYears / termYears * 100 : 100;
      bucket = bucketOf(share);
      typeRatio = RULES.typeRatio.mortgage[rule.level][rateType === 'periodic' ? 'periodic' : 'mixed'][bucket];
      basis = (rateType === 'periodic' ? '변동주기 ' : '고정 ') + fixedYears + '년 / 만기 ' + termYears + '년 (' +
        (share < 10 ? Math.round(share * 10) / 10 : Math.round(share)) + '%)';
    }

    var addOn = round2(rule.base * rule.baseRatio * typeRatio);
    return {
      product: product,
      region: region,
      rateType: rateType,
      rateTypeLabel: RATE_TYPE_LABEL[rateType],
      level: rule.level,
      levelLabel: rule.level === 3 ? '3단계' : '2단계(유예)',
      ruleLabel: rule.label,
      base: rule.base,
      baseRatio: rule.baseRatio,
      typeRatio: typeRatio,
      bucket: bucket,
      basis: basis,
      addOn: addOn,
      applies: addOn > 0,
      termYears: termYears,
      fixedYears: fixedYears
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 2. 상환 스케줄
   * ══════════════════════════════════════════════════════════ */
  function amortize(opts) {
    var o = opts || {};
    var principal = Math.max(0, num(o.principal, 0));
    var months = clamp(Math.round(num(o.months, 0)), 0, 600);
    var annual = clamp(num(o.annualRate, 0), LIMITS.rate.min, LIMITS.rate.max);
    var method = methodOf(o.method);
    var i = annual / 1200;

    if (principal <= 0 || months <= 0) {
      return {
        principal: principal, months: months, annualRate: annual, method: method,
        methodLabel: METHOD_LABEL[method], payment: 0, lastPayment: 0,
        totalInterest: 0, totalPayment: 0, annualFirstYear: 0, years: []
      };
    }

    var basePrincipal = principal / months;
    var payment = method === 'equal'
      ? (i === 0 ? basePrincipal : principal * i / (1 - Math.pow(1 + i, -months)))
      : basePrincipal + principal * i;

    var left = principal;
    var totalInterest = 0;
    var totalPayment = 0;
    var annualFirstYear = 0;
    var lastPayment = 0;
    var years = [];
    var yearInt = 0, yearPri = 0;

    for (var m = 1; m <= months; m++) {
      var interest = left * i;
      var principalPart = method === 'equal' ? payment - interest : basePrincipal;
      if (m === months || principalPart > left) principalPart = left;
      if (principalPart < 0) principalPart = 0;
      var pay = interest + principalPart;

      totalInterest += interest;
      totalPayment += pay;
      if (m <= 12) annualFirstYear += pay;
      lastPayment = pay;
      yearInt += interest;
      yearPri += principalPart;
      left -= principalPart;

      if (m % 12 === 0 || m === months) {
        years.push({
          year: Math.ceil(m / 12),
          months: m % 12 === 0 ? 12 : m % 12,
          principal: yearPri,
          interest: yearInt,
          payment: yearPri + yearInt,
          balance: Math.max(0, left)
        });
        yearInt = 0; yearPri = 0;
      }
    }

    return {
      principal: principal,
      months: months,
      annualRate: annual,
      method: method,
      methodLabel: METHOD_LABEL[method],
      payment: payment,
      lastPayment: lastPayment,
      totalInterest: totalInterest,
      totalPayment: totalPayment,
      annualFirstYear: annualFirstYear,
      years: years
    };
  }

  /** 연간 원리금상환액 (원금균등은 첫 12개월 합) */
  function annualDebtService(opts) {
    return amortize(opts).annualFirstYear;
  }

  /* ══════════════════════════════════════════════════════════
   * 3. DSR 한도
   * ══════════════════════════════════════════════════════════ */
  function limitFor(o) {
    var headroom = Math.max(0, num(o.headroom, 0));
    var rate = clamp(num(o.annualRate, 0), 0, LIMITS.rate.max);
    var months = clamp(Math.round(num(o.months, 0)), 1, 600);
    var method = methodOf(o.method);

    var perWon = annualDebtService({ principal: 1, annualRate: rate, months: months, method: method });
    if (!(perWon > 0) || headroom <= 0) {
      return { limit: 0, perWon: perWon, annualInterestFactor: rate / 100 };
    }
    return { limit: floorMan(headroom / perWon), perWon: perWon };
  }

  /* ══════════════════════════════════════════════════════════
   * 4. 종합 계산
   * ══════════════════════════════════════════════════════════ */
  function evaluate(opts) {
    var o = opts || {};
    var product = productOf(o.product);
    var method = methodOf(o.method);
    var dsrLimit = dsrLimitOf(o.dsrLimit);
    var income = clamp(num(o.income, 0), LIMITS.income.min, LIMITS.income.max);
    var rate = clamp(num(o.rate, 0), 0, LIMITS.rate.max);
    var termYears = clamp(num(o.termYears, 30), LIMITS.termYears.min, LIMITS.termYears.max);
    var months = Math.round(termYears * 12);

    var existing = o.existing || {};
    var existingParts = EXISTING_KINDS.map(function (k) {
      var monthly = clamp(num(existing[k.id], 0), LIMITS.existing.min, LIMITS.existing.max);
      return { id: k.id, label: k.label, monthly: monthly, annual: monthly * 12 };
    });
    var existingAnnual = existingParts.reduce(function (s, p) { return s + p.annual; }, 0);

    var st = stress({
      product: product, region: o.region, rateType: o.rateType,
      termYears: termYears, fixedYears: o.fixedYears
    });

    var dsrAmount = income * dsrLimit / 100;
    var headroom = Math.max(0, dsrAmount - existingAnnual);

    /* 1억원 이하 신용대출은 스트레스 금리 미적용 → 두 경우를 모두 구해 규칙 적용 */
    var noStressLimit = limitFor({ headroom: headroom, annualRate: rate, months: months, method: method }).limit;
    var stressLimit = limitFor({ headroom: headroom, annualRate: round2(rate + st.addOn), months: months, method: method }).limit;

    var creditExempt = false;
    var limit;
    var appliedAddOn = st.addOn;
    if (product === 'credit') {
      if (noStressLimit <= RULES.creditFreeLimit) {
        creditExempt = true;
        appliedAddOn = 0;
        limit = noStressLimit;
      } else {
        limit = stressLimit;
      }
    } else {
      limit = stressLimit;
    }

    var judgeRate = round2(rate + appliedAddOn);
    var svc = amortize({ principal: limit, annualRate: judgeRate, months: months, method: method });
    var real = amortize({ principal: limit, annualRate: rate, months: months, method: method });

    var dsrJudge = income > 0 ? (existingAnnual + svc.annualFirstYear) / income * 100 : null;
    var dsrReal = income > 0 ? (existingAnnual + real.annualFirstYear) / income * 100 : null;

    return {
      valid: income > 0 && limit > 0,
      product: product,
      productLabel: PRODUCT_LABEL[product],
      region: product === 'credit' ? 'capital' : regionOf(o.region),
      regionLabel: product === 'credit' ? '신용대출'
        : (regionOf(o.region) === 'capital' ? '수도권·규제지역' : '지방(규제지역 外)'),
      method: method,
      methodLabel: METHOD_LABEL[method],
      dsrLimit: dsrLimit,
      income: income,
      rate: rate,
      termYears: termYears,
      months: months,
      existing: existingParts,
      existingAnnual: existingAnnual,
      dsrAmount: dsrAmount,
      headroom: headroom,
      stress: st,
      appliedAddOn: appliedAddOn,
      judgeRate: judgeRate,
      creditExempt: creditExempt,
      creditFreeLimit: RULES.creditFreeLimit,
      stressLimit: stressLimit,
      noStressLimit: noStressLimit,
      limit: limit,
      annualService: svc.annualFirstYear,
      monthlyPayment: real.payment,
      monthlyLast: real.lastPayment,
      monthlyInterestFirst: limit * rate / 1200,
      totalInterest: real.totalInterest,
      totalPayment: real.totalPayment,
      judgeAnnualService: svc.annualFirstYear,
      judgeMonthlyPayment: svc.payment,
      dsrJudge: dsrJudge,
      dsrReal: dsrReal,
      schedule: real.years,
      perWonJudge: limit > 0 ? svc.annualFirstYear / limit : 0
    };
  }

  /* 금리 0.5%p 변동 비교 (기준 ±1.0%p까지) */
  function rateTable(opts) {
    var o = opts || {};
    var base = evaluate(o);
    var offsets = [-1.0, -0.5, 0, 0.5, 1.0];
    return offsets.map(function (off) {
      var r = Math.max(MIN_RATE, round2(base.rate + off));
      var row = evaluate({
        product: o.product, region: o.region, rateType: o.rateType,
        termYears: o.termYears, fixedYears: o.fixedYears, method: o.method,
        dsrLimit: o.dsrLimit, income: o.income, rate: r, existing: o.existing
      });
      return {
        offset: off,
        rate: r,
        judgeRate: row.judgeRate,
        limit: row.limit,
        diff: row.limit - base.limit,
        monthlyPayment: row.monthlyPayment,
        totalInterest: row.totalInterest,
        isBase: off === 0
      };
    });
  }

  root.DsrCalc = {
    DATA_DATE: DATA_DATE,
    RULES: RULES,
    LIMITS: LIMITS,
    RATE_TYPE_LABEL: RATE_TYPE_LABEL,
    METHOD_LABEL: METHOD_LABEL,
    PRODUCT_LABEL: PRODUCT_LABEL,
    EXISTING_KINDS: EXISTING_KINDS,
    MIN_RATE: MIN_RATE,
    stress: stress,
    amortize: amortize,
    annualDebtService: annualDebtService,
    limitFor: limitFor,
    evaluate: evaluate,
    rateTable: rateTable,
    round2: round2,
    roundWon: roundWon,
    floorMan: floorMan
  };
})(typeof window !== 'undefined' ? window : this);
