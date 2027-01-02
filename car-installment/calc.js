/*!
 * calc.js — 자동차 할부·리스·총비용 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.CarFinCalc 로 노출합니다.
 *
 * 근거 (2027-01-02 확인)
 *  - 취득세(자동차): 지방세법 제12조 제1항 제2호
 *      · 비영업용 승용 7%, 경형(1,000cc 미만·길이 3.6m·너비 1.6m·높이 2.0m 이하) 4%,
 *        비영업용 승합·화물 5%, 영업용 4%
 *      · 과세표준은 부가가치세를 뺀 취득가액(같은 법 시행령 제18조 제2항 제4호)
 *      · 자동차 취득세에는 지방교육세(지방세법 제150조)와 농어촌특별세(농특세법 제4조 제10호의2)가 붙지 않음
 *  - 취득세 감면: 지방세특례제한법
 *      · 경형 승용 75만원 한도 면제 (제67조 제1항, 2027-12-31 취득분까지)
 *      · 전기차 2027년 90만원(2028~2029년 70만원) 한도 면제 (제66조 제4항, 2029-12-31 취득분까지 — 2027-01-01 시행 개정)
 *      · 수소전기차 140만원 한도 면제 (제66조 제5항, 2027-12-31 취득분까지)
 *      · 둘 이상 해당하면 큰 것 하나만 적용(제180조). 하이브리드 감면은 2024-12-31 종료
 *  - 자동차세: 지방세법 제127조 제1항
 *      · 비영업용 승용 cc당 80원(1,000cc 이하)·140원(1,600cc 이하)·200원(1,600cc 초과)
 *      · 지방교육세는 자동차세액의 30% (같은 법 제151조)
 *      · 차령 3년부터 매년 5%p 경감, 12년 이상 50% 한도 (제127조 제2항)
 *      · 전기·수소 승용은 cc가 없어 '그 밖의 승용자동차' 10만원 정액 → 교육세 포함 13만원, 차령 경감 없음
 *  - 할부 금리: 여신금융협회 공시정보포털 자동차할부 공시(2026-10-01 기준)
 *      · 신차 아반떼 선수금 30%·36개월 최저금리 22개 상품 연 4.3~8.0%, 평균 5.68%
 *      · 같은 조건 60개월 최저금리 평균 5.77% (기간이 길수록 조금 높아짐)
 *      · 실제 적용 금리는 신용점수·선수금 비율·차종에 따라 달라짐
 *  - 할부 상환: 원리금균등분할상환(매달 같은 금액). 자동차 할부금융의 일반적인 방식입니다.
 *
 * 계산식
 *  - 취득세 = floor10(출고가 ÷ 1.1 × 세율) − 감면 (0 미만이면 0)
 *  - 월 납입금 = P × r ÷ (1 − (1 + r)−n),  r = 연금리 ÷ 1200, P = 차량가 − 선수금
 *    (금리 0%이면 P ÷ n)
 *  - 총 이자 = 월 납입금 × 개월 − P
 *  - 초기 현금 = 선수금 + 취득세 + 기타 등록비
 *  - 기간 총 지출 = 초기 현금 + 총 상환액 + 기간 자동차세
 *  - 장기렌트 실부담 = 월 렌트료 × 개월 (보증금은 반환 전제)
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2027-01-02';

  var RULES = {
    year: 2027,
    vat: 1.1,                 /* 출고가 → 부가세 제외 과세표준 */
    autoTax: {
      brackets: [
        { maxCc: 1000, rate: 80 },
        { maxCc: 1600, rate: 140 },
        { maxCc: Infinity, rate: 200 }
      ],
      eduRate: 0.3,
      evFlat: 100000,         /* 그 밖의 승용자동차(전기·수소) 정액 */
      ageStart: 3,            /* 차령 3년부터 경감 */
      ageStep: 5,             /* 1년마다 5%p */
      ageCap: 12,             /* 12년 이상 50% */
      ageMax: 0.5
    },
    installment: {
      defaultRate: 5.7,       /* 2026-10 공시 최저금리 평균 36개월 5.68%·60개월 5.77% */
      months: [12, 24, 36, 48, 60],
      compareMonths: [36, 48, 60]
    }
  };

  /* 차종: 취득세율과 감면. rate 는 사용자가 직접 바꿀 수 있습니다. */
  var KINDS = [
    {
      id: 'passenger', label: '승용', short: '승용', rate: 7, exemption: 0,
      note: '비영업용 승용자동차 7%',
      examples: '아반떼·쏘나타·그랜저 같은 일반 승용차'
    },
    {
      id: 'compact', label: '경차', short: '경차', rate: 4, exemption: 750000,
      note: '경형 4% · 취득세 75만원 감면(2027-12-31까지)',
      examples: '배기량 1,000cc 미만이면서 길이 3.6m·너비 1.6m·높이 2.0m 이하'
    },
    {
      id: 'ev', label: '전기차', short: '전기', rate: 7, exemption: 900000,
      note: '7% · 전기차 90만원 감면(2027-12-31까지, 2028~2029년 70만원)',
      examples: '전기차는 크기와 상관없이 감면(2027년 취득분 90만원)'
    },
    {
      id: 'hydrogen', label: '수소차', short: '수소', rate: 7, exemption: 1400000,
      note: '7% · 수소차 140만원 감면(2027-12-31까지)',
      examples: '수소전기차는 크기와 상관없이 감면(2027-12-31까지 140만원)'
    },
    {
      id: 'van', label: '승합·화물', short: '승합', rate: 5, exemption: 0,
      note: '비영업용 승합·화물자동차 5%',
      examples: '승합차·1톤 트럭 같은 비영업용 승합·화물차'
    }
  ];

  var LIMITS = {
    price: { min: 0, max: 300000000 },
    downPct: { min: 0, max: 100 },
    months: { min: 6, max: 84 },
    rate: { min: 0, max: 25 },
    taxRate: { min: 0, max: 20 },
    cc: { min: 0, max: 10000 },
    extra: { min: 0, max: 20000000 },
    rentMonthly: { min: 0, max: 5000000 },
    rentDeposit: { min: 0, max: 100000000 },
    insurance: { min: 0, max: 2000000 },
    residualPct: { min: 0, max: 100 }
  };

  /* ── 공통 도우미 ────────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /* 지방세 세액은 10원 미만 절사 */
  function floor10(v) {
    return Math.floor(v / 10 + 1e-9) * 10;
  }

  function roundWon(v) {
    return Math.round(v);
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function kindOf(id) {
    for (var i = 0; i < KINDS.length; i++) {
      if (KINDS[i].id === id) return KINDS[i];
    }
    return KINDS[0];
  }

  /* ── 취득세 ─────────────────────────────────────────────────── */
  /**
   * @param {Object} o {price(부가세 포함 출고가), kindId, ratePct, applyExemption, vatIncluded}
   */
  function acquisitionTax(o) {
    var opts = o || {};
    var kind = kindOf(opts.kindId);
    var price = clamp(num(opts.price, 0), 0, LIMITS.price.max);
    var vatIncluded = opts.vatIncluded !== false;
    var base = vatIncluded ? Math.floor(price / RULES.vat) : Math.floor(price);
    var rate = clamp(num(opts.ratePct, kind.rate), 0, LIMITS.taxRate.max);
    var gross = floor10(base * rate / 100);
    var exemption = opts.applyExemption === false ? 0 : kind.exemption;
    var payable = Math.max(0, gross - exemption);
    return {
      price: price,
      kindId: kind.id,
      vat: Math.max(0, price - base),
      base: base,
      rate: rate,
      rateNote: rate === kind.rate ? kind.note : '직접 입력한 세율',
      gross: gross,
      exemption: Math.min(exemption, gross),
      payable: payable,
      effectiveRate: price > 0 ? round1(payable / price * 1000) / 10 : 0
    };
  }

  /* ── 자동차세 ───────────────────────────────────────────────── */
  function ccRate(cc) {
    var c = clamp(num(cc, 0), 0, LIMITS.cc.max);
    for (var i = 0; i < RULES.autoTax.brackets.length; i++) {
      if (c <= RULES.autoTax.brackets[i].maxCc) return RULES.autoTax.brackets[i].rate;
    }
    return 200;
  }

  function ageDiscount(ageYears) {
    var t = RULES.autoTax;
    var a = clamp(Math.floor(num(ageYears, 0)), 0, 40);
    if (a < t.ageStart) return 0;
    return Math.min(t.ageMax, (Math.min(a, t.ageCap) - 2) * t.ageStep / 100);
  }

  /**
   * 연세액(자동차세 + 지방교육세). 1·2기분으로 나눠 10원 미만을 절사합니다.
   * @param {Object} o {cc, kindId, ageYears}
   */
  function annualAutoTax(o) {
    var opts = o || {};
    var kind = kindOf(opts.kindId);
    var cc = clamp(num(opts.cc, 0), 0, LIMITS.cc.max);
    var age = clamp(num(opts.ageYears, 0), 0, 40);
    var isFlat = kind.id === 'ev' || kind.id === 'hydrogen';
    var rate = isFlat ? 0 : ccRate(cc);
    var base = isFlat ? RULES.autoTax.evFlat : Math.round(cc * rate);
    var discount = isFlat ? 0 : ageDiscount(age);
    var half = floor10(base / 2);
    var halfTaxed = floor10(half - half * discount);
    var halfEdu = floor10(halfTaxed * RULES.autoTax.eduRate);
    return {
      cc: cc,
      kindId: kind.id,
      rate: rate,
      base: base,
      ageYears: age,
      discount: discount,
      tax: halfTaxed * 2,
      edu: halfEdu * 2,
      total: halfTaxed * 2 + halfEdu * 2,
      isFlat: isFlat
    };
  }

  /**
   * 보유 기간 자동차세 합계. 신차(차령 0년) 기준으로 3년차부터 경감합니다.
   * @param {Object} o {cc, kindId, months, startAgeYears}
   */
  function autoTaxForMonths(o) {
    var opts = o || {};
    var months = clamp(Math.round(num(opts.months, 0)), 0, 180);
    var startAge = clamp(Math.round(num(opts.startAgeYears, 0)), 0, 20);  /* 이미 보유한 햇수 */
    var left = months;
    var total = 0;
    var rows = [];
    var year = 1;
    while (left > 0 && year <= 20) {
      var span = Math.min(12, left);
      var ageYears = startAge + year;   /* 신차 첫해가 차령 1년 */
      var annual = annualAutoTax({
        cc: opts.cc,
        kindId: opts.kindId,
        ageYears: ageYears
      });
      var amount = span === 12 ? annual.total : floor10(annual.total * span / 12);
      total += amount;
      rows.push({
        year: year,
        ageYears: ageYears,
        months: span,
        discount: annual.discount,
        annual: annual.total,
        amount: amount
      });
      left -= span;
      year += 1;
    }
    return { months: months, total: total, rows: rows };
  }

  /* ── 선수금 ─────────────────────────────────────────────────── */
  /**
   * @param {Object} o {price, mode:'amount'|'percent', value}
   */
  function downAmount(o) {
    var opts = o || {};
    var price = clamp(num(opts.price, 0), 0, LIMITS.price.max);
    var value = num(opts.value, 0);
    var amount;
    if (opts.mode === 'percent') {
      amount = price * clamp(value, 0, 100) / 100;
    } else {
      amount = clamp(value, 0, price);
    }
    return Math.round(amount);
  }

  /* ── 할부 상환 ─────────────────────────────────────────────── */
  /**
   * 원리금균등 월 납입금.
   * @param {Object} o {principal, annualRate, months}
   */
  function loanSummary(o) {
    var opts = o || {};
    var principal = Math.max(0, num(opts.principal, 0));
    var months = clamp(Math.round(num(opts.months, 36)), 1, 120);
    var rate = clamp(num(opts.annualRate, 0), 0, LIMITS.rate.max);
    var r = rate / 1200;
    var exact;
    if (principal <= 0) {
      exact = 0;
    } else if (r === 0) {
      exact = principal / months;
    } else {
      exact = principal * r / (1 - Math.pow(1 + r, -months));
    }
    var monthly = Math.round(exact);
    var total = monthly * months;
    if (r === 0) {
      /* 무이자는 원 단위 반올림으로 생기는 몇 원짜리 이자를 만들지 않습니다. */
      monthly = Math.floor(principal / months);
      total = principal;
    }
    var interest = total - principal;
    return {
      principal: principal,
      months: months,
      annualRate: rate,
      exactMonthly: exact,
      monthly: monthly,
      total: total,
      interest: Math.max(0, interest),
      lastPayment: r === 0 ? principal - monthly * (months - 1) : monthly,
      interestRate: principal > 0 ? round1(interest / principal * 1000) / 10 : 0,
      isZeroRate: rate === 0
    };
  }

  /**
   * 월별 상환 스케줄. 마지막 회차에서 원 단위 차액을 정리합니다.
   */
  function schedule(o) {
    var loan = loanSummary(o);
    var r = loan.annualRate / 1200;
    var balance = loan.principal;
    var rows = [];
    for (var m = 1; m <= loan.months; m++) {
      if (balance <= 0) {
        rows.push({ month: m, payment: 0, interest: 0, principal: 0, balance: 0 });
        continue;
      }
      var interest = Math.round(balance * r);
      var pay = loan.monthly;
      var principalPart = pay - interest;
      if (m === loan.months || principalPart >= balance) {
        principalPart = balance;
        pay = interest + principalPart;
      }
      balance = Math.max(0, balance - principalPart);
      if (balance < 1) balance = 0;
      rows.push({
        month: m,
        payment: pay,
        interest: interest,
        principal: principalPart,
        balance: balance
      });
    }
    return { loan: loan, rows: rows };
  }

  function yearlySchedule(o) {
    var sc = schedule(o);
    var years = [];
    var acc = null;
    sc.rows.forEach(function (row) {
      var y = Math.ceil(row.month / 12);
      if (!acc || acc.year !== y) {
        if (acc) years.push(acc);
        acc = { year: y, months: 0, payment: 0, interest: 0, principal: 0, balance: row.balance };
      }
      acc.months += 1;
      acc.payment += row.payment;
      acc.interest += row.interest;
      acc.principal += row.principal;
      acc.balance = row.balance;
    });
    if (acc) years.push(acc);
    return { loan: sc.loan, years: years, rows: sc.rows };
  }

  /* ── 금리 1%p 시뮬레이션 ───────────────────────────────────── */
  function rateSimulation(o) {
    var opts = o || {};
    var span = clamp(Math.round(num(opts.span, 2)), 1, 4);
    var baseLoan = loanSummary(opts);
    var rows = [];
    for (var d = -span; d <= span; d++) {
      var rate = Math.round((baseLoan.annualRate + d) * 100) / 100;
      if (rate < 0) continue;
      var loan = loanSummary({
        principal: baseLoan.principal,
        annualRate: rate,
        months: baseLoan.months
      });
      rows.push({
        delta: d,
        rate: loan.annualRate,
        monthly: loan.monthly,
        total: loan.total,
        interest: loan.interest,
        monthlyDiff: loan.monthly - baseLoan.monthly,
        interestDiff: loan.interest - baseLoan.interest,
        isBase: d === 0
      });
    }
    return { base: baseLoan, rows: rows };
  }

  /* ── 기간별 총 지출 ────────────────────────────────────────── */
  function termComparison(o) {
    var opts = o || {};
    var price = clamp(num(opts.price, 0), 0, LIMITS.price.max);
    var down = clamp(num(opts.downPayment, 0), 0, price);
    var principal = Math.max(0, price - down);
    var acq = Math.max(0, num(opts.acquisitionTax, 0));
    var extra = clamp(num(opts.extraCost, 0), 0, LIMITS.extra.max);
    var rate = clamp(num(opts.annualRate, RULES.installment.defaultRate), 0, LIMITS.rate.max);
    var list = opts.monthsList || RULES.installment.compareMonths;
    var initial = down + acq + extra;

    return list.map(function (m) {
      var months = clamp(Math.round(m), LIMITS.months.min, LIMITS.months.max);
      var loan = loanSummary({ principal: principal, annualRate: rate, months: months });
      var tax = autoTaxForMonths({ cc: opts.cc, kindId: opts.kindId, months: months });
      return {
        months: months,
        monthly: loan.monthly,
        total: loan.total,
        interest: loan.interest,
        initialCash: initial,
        tax: tax.total,
        totalOutlay: initial + loan.total + tax.total,
        isBase: months === clamp(Math.round(num(opts.months, 0)), LIMITS.months.min, LIMITS.months.max)
      };
    });
  }

  /* ── 일시불 · 할부 · 장기렌트 비교 ─────────────────────────── */
  function rentComparison(o) {
    var opts = o || {};
    var price = clamp(num(opts.price, 0), 0, LIMITS.price.max);
    var down = clamp(num(opts.downPayment, 0), 0, price);
    var months = clamp(Math.round(num(opts.months, 36)), LIMITS.months.min, LIMITS.months.max);
    var rate = clamp(num(opts.annualRate, RULES.installment.defaultRate), 0, LIMITS.rate.max);
    var acq = Math.max(0, num(opts.acquisitionTax, 0));
    var extra = clamp(num(opts.extraCost, 0), 0, LIMITS.extra.max);
    var insurance = clamp(num(opts.insuranceMonthly, 0), 0, LIMITS.insurance.max);
    var residualPct = clamp(num(opts.residualPct, 55), 0, 100) / 100;
    var rentMonthly = clamp(num(opts.rentMonthly, 0), 0, LIMITS.rentMonthly.max);
    var rentDeposit = clamp(num(opts.rentDeposit, 0), 0, LIMITS.rentDeposit.max);

    var loan = loanSummary({ principal: price - down, annualRate: rate, months: months });
    var tax = autoTaxForMonths({ cc: opts.cc, kindId: opts.kindId, months: months }).total;
    var insuranceTerm = insurance * months;
    var residual = Math.round(price * residualPct);

    var cash = {
      id: 'cash',
      label: '현금 일시불',
      initialCash: price + acq + extra,
      monthly: 0,
      total: price + acq + extra + tax + insuranceTerm,
      residual: residual,
      net: price + acq + extra + tax + insuranceTerm - residual
    };
    var installment = {
      id: 'installment',
      label: '할부',
      initialCash: down + acq + extra,
      monthly: loan.monthly,
      total: down + acq + extra + loan.total + tax + insuranceTerm,
      interest: loan.interest,
      residual: residual,
      net: down + acq + extra + loan.total + tax + insuranceTerm - residual
    };
    var rent = {
      id: 'rent',
      label: '장기렌트·리스',
      initialCash: rentDeposit,
      monthly: rentMonthly,
      total: rentDeposit + rentMonthly * months,
      deposit: rentDeposit,
      residual: 0,
      net: rentMonthly * months
    };

    return {
      months: months,
      cash: cash,
      installment: installment,
      rent: rent,
      insuranceMonthly: insurance,
      insuranceTerm: insuranceTerm,
      residualPct: Math.round(residualPct * 100),
      residual: residual,
      rentEnabled: opts.rentOn === true && (rentMonthly > 0 || rentDeposit > 0),
      diff: {
        installmentOverCash: installment.total - cash.total,
        rentOverInstallment: rent.net - installment.net,
        rentOverCash: rent.net - cash.net,
        cashSavedByPayingOnce: cash.total - installment.total
      }
    };
  }

  /* ── 한 번에 계산 ─────────────────────────────────────────── */
  function evaluate(o) {
    var opts = o || {};
    var price = clamp(num(opts.price, 35000000), LIMITS.price.min, LIMITS.price.max);
    var kind = kindOf(opts.kindId);
    var downMode = opts.downMode === 'percent' ? 'percent' : 'amount';
    var downValue = num(opts.downValue, 0);
    var down = downAmount({ price: price, mode: downMode, value: downValue });
    var months = clamp(Math.round(num(opts.months, 36)), LIMITS.months.min, LIMITS.months.max);
    var rate = clamp(num(opts.annualRate, RULES.installment.defaultRate), 0, LIMITS.rate.max);
    var extra = clamp(num(opts.extraCost, 0), 0, LIMITS.extra.max);
    var acq = acquisitionTax({
      price: price,
      kindId: kind.id,
      ratePct: opts.taxRate,
      applyExemption: opts.applyExemption !== false
    });
    var principal = Math.max(0, price - down);
    var loan = loanSummary({ principal: principal, annualRate: rate, months: months });
    var initialCash = down + acq.payable + extra;
    var annualTax = annualAutoTax({ cc: opts.cc, kindId: kind.id, ageYears: 1 });
    var termTax = autoTaxForMonths({ cc: opts.cc, kindId: kind.id, months: months });

    var result = {
      price: price,
      kindId: kind.id,
      months: months,
      annualRate: rate,
      downMode: downMode,
      downValue: downValue,
      downPayment: down,
      principal: principal,
      extraCost: extra,
      acquisition: acq,
      loan: loan,
      initialCash: initialCash,
      annualTax: annualTax,
      termTax: termTax,
      cashTotal: price + acq.payable + extra,
      totalOutlay: initialCash + loan.total + termTax.total,
      terms: termComparison({
        price: price,
        downPayment: down,
        acquisitionTax: acq.payable,
        extraCost: extra,
        annualRate: rate,
        months: months,
        cc: opts.cc,
        kindId: kind.id
      }),
      rateSim: rateSimulation({ principal: principal, annualRate: rate, months: months, span: 2 }),
      schedule: yearlySchedule({ principal: principal, annualRate: rate, months: months }),
      rent: null,
      flags: {
        priceZero: price <= 0,
        downFull: price > 0 && down >= price,
        rateZero: rate === 0,
        overDown: downMode === 'percent' ? downValue > 100 : downValue > price
      }
    };

    if (opts.rentOn === true) {
      result.rent = rentComparison({
        price: price,
        downPayment: down,
        acquisitionTax: acq.payable,
        extraCost: extra,
        annualRate: rate,
        months: months,
        cc: opts.cc,
        kindId: kind.id,
        insuranceMonthly: opts.insuranceMonthly,
        residualPct: opts.residualPct,
        rentMonthly: opts.rentMonthly,
        rentDeposit: opts.rentDeposit,
        rentOn: true
      });
    }

    return result;
  }

  root.CarFinCalc = {
    DATA_DATE: DATA_DATE,
    RULES: RULES,
    KINDS: KINDS,
    LIMITS: LIMITS,
    kindOf: kindOf,
    ccRate: ccRate,
    ageDiscount: ageDiscount,
    acquisitionTax: acquisitionTax,
    annualAutoTax: annualAutoTax,
    autoTaxForMonths: autoTaxForMonths,
    downAmount: downAmount,
    loanSummary: loanSummary,
    schedule: schedule,
    yearlySchedule: yearlySchedule,
    rateSimulation: rateSimulation,
    termComparison: termComparison,
    rentComparison: rentComparison,
    evaluate: evaluate,
    floor10: floor10,
    roundWon: roundWon,
    round1: round1
  };
})(typeof window !== 'undefined' ? window : this);
