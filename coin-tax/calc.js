/*!
 * calc.js — 가상자산(코인) 양도소득세 계산 엔진
 * 2026-12-22 공포된 소득세법 개정(법률 제22151호, 의안 2223414) 기준.
 * 시행일 2029-01-01 이후 양도·대여분부터 과세(개정 전 법률 제21221호의 시행일은 2027-01-01).
 *
 * 근거 — 소득세법 (개정안 반영)
 *  · 제14조제3항제8호다목 — 가상자산소득은 종합소득과세표준 계산 때 합산하지 않음(분리과세)
 *  · 제21조제1항제27호 — 「가상자산 이용자 보호 등에 관한 법률」 제2조제1호의 가상자산을
 *      양도하거나 대여함으로써 발생하는 소득 = 기타소득
 *  · 제37조제1항제3호 — 필요경비 = 실제 취득가액 + 취득·양도·대여에 소요된 부대비용
 *  · 제37조제5항 — 2029-01-01 전에 이미 보유한 가상자산의 취득가액은
 *      2028-12-31 당시의 시가와 실제 취득가액 중 큰 금액
 *      (시행령 제88조②: 시가 = 시가고시가상자산사업자가 2029-01-01 0시 현재 공시한 가격의 평균 등)
 *  · 제37조제6항 — 2029-01-01 이후 취득분 중 대통령령으로 정하는 사유로 실제 취득가액을
 *      확인하기 곤란하면 같은 종류 가상자산 전체 총양도가액 × 50% 이하(시행령 제88조⑤: 50%)를
 *      필요경비로 할 수 있음. 이 경우 부대비용은 필요경비에 산입하지 않음
 *  · 제46조의3 (신설) — 가상자산결손금(필요경비가 총수입금액을 초과하는 금액)은 그 과세기간
 *      종료일부터 3년 이내에 끝나는 과세기간의 가상자산소득금액에서 먼저 생긴 것부터 공제.
 *      확정신고·수정신고·기한 후 신고·결정·경정된 결손금만 적용
 *  · 제64조의3제2항 — 결정세액 = (가상자산소득금액 − 250만원) × 20%
 *  · 제84조제3호 — 해당 과세기간의 가상자산소득금액이 250만원 이하이면 과세하지 않음
 *  · 제70조제2항 — 다음 해 5월 1일~5월 31일 종합소득세 확정신고(기타소득(분리과세))
 *      (개정안 단서: 가상자산결손금이 발생한 경우에도 확정신고 가능)
 *  · 제127조제1항제6호다목 — 가상자산소득은 원천징수 대상에서 제외(본인이 직접 신고)
 *  · 시행령 제88조① — 거주자별 총평균법 / ③ 교환거래: 기축가상자산 가액 × 교환비율
 *  · 지방세법 제93조제18항 — 개인지방소득세 = (기타소득금액 − 250만원) × 2%
 *  · 소득세법 부칙(법률 제17757호 제1조제2호, 개정안) — 시행일 2029-01-01
 *
 * 금액 원칙
 *  · 모든 금액은 원 단위 정수로만 계산한다. 20%·2%·50% 같은 비율은 정수 분수와
 *    floorDiv로 계산해 부동소수점 오차(Math.floor(x * 0.2) 류의 1원 오류)를 만들지 않는다.
 *  · 교환거래 양도금액(기축가상자산 가액 × 교환비율 × 수량)만 소수 입력이 필요해
 *    BigInt 정수로 정확히 곱한 뒤 원 미만을 버린다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-28',
    effectiveFrom: '2029-01-01',     // 개정법 시행일(2026-12-22 공포)
    deemedDate: '2028-12-31',        // 제37조제5항 의제취득가액 기준일(개정안)
    deduction: 2500000,              // 연 기본공제·과세최저한 (제64조의3②, 제84조③)
    incomeRate: [20, 100],           // 소득세 20%
    localRate: [20, 1000],           // 지방세법 제93조⑱ 2%
    deemedRateMax: 50,               // 제37조⑥·시행령 제88조⑤ 50%
    carryYears: 3,                   // 제46조의3 이월 3년
    reportFrom: '2030-05-01',        // 2029년 소득 첫 확정신고
    reportTo: '2030-05-31'
  };

  var MAX_AMOUNT = 1000000000000000; // 1,000조 원 — 입력 상한

  /* ── 정수 연산 ───────────────────────────────────────────── */
  /** a >= 0, d > 0 정수 나눗셈 내림 — 부동소수 오차를 보정한다 */
  function floorDiv(a, d) {
    if (!d) return 0;
    var q = Math.floor(a / d);
    while (q * d > a) q -= 1;
    while ((q + 1) * d <= a) q += 1;
    return q;
  }

  function toInt(v) {
    if (v == null || v === '') return 0;
    var n = (typeof v === 'number') ? v : Number(String(v).replace(/[^0-9.-]/g, ''));
    if (!isFinite(n)) return 0;
    n = Math.round(n);
    if (n < 0) n = 0;
    if (n > MAX_AMOUNT) n = MAX_AMOUNT;
    return n;
  }

  function clampInt(v, lo, hi) {
    var n = toInt(v);
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  /* ── 비율 계산 (정수 분수) ───────────────────────────────── */
  /** 비율 [num, den]을 금액에 적용해 원 미만 내림 */
  function applyRate(amount, rate) {
    return floorDiv(toInt(amount) * rate[0], rate[1]);
  }

  /* ── 교환거래 양도금액 (소수 곱셈은 BigInt 정수) ─────────── */
  function parseDecimal(str) {
    var s = String(str == null ? '' : str).replace(/,/g, '').trim();
    if (!/^\d*(\.\d*)?$/.test(s) || s === '' || s === '.') return null;
    var parts = s.split('.');
    var intPart = parts[0] || '0';
    var frac = (parts[1] || '').replace(/0+$/, '');
    var digits = (intPart + frac).replace(/^0+(?=\d)/, '');
    if (digits === '') digits = '0';
    if (digits.length > 40) return null;
    return { digits: digits, scale: frac.length };
  }

  /**
   * 교환거래 양도금액 = 기축가상자산 가액(1개당 원) × 교환비율 × 교환 수량
   * (시행령 제88조③: 기축가상자산 가액에 대상 가상자산과 기축가상자산 간 교환비율을 적용)
   * @returns {{ok:boolean, amount:number, error?:string, basePrice:number, rate:string, quantity:string}}
   */
  function exchangeValue(basePrice, rate, quantity) {
    var base = toInt(basePrice);
    var r = parseDecimal(rate);
    var q = parseDecimal(quantity);
    if (base <= 0) return { ok: false, amount: 0, error: '기축가상자산 가액(1개당 원)을 넣어 주세요.' };
    if (!r || r.digits === '0') return { ok: false, amount: 0, error: '교환비율을 0보다 크게 넣어 주세요.' };
    if (!q || q.digits === '0') return { ok: false, amount: 0, error: '교환한 수량을 0보다 크게 넣어 주세요.' };
    var prod = BigInt(base) * BigInt(r.digits) * BigInt(q.digits);
    var den = BigInt(10) ** BigInt(r.scale + q.scale);
    var quot = prod / den;
    var amount = Number(quot);
    if (!isFinite(amount) || amount > MAX_AMOUNT) {
      return { ok: false, amount: 0, error: '금액이 너무 커서 계산할 수 없습니다.' };
    }
    return {
      ok: true,
      amount: amount,
      basePrice: base,
      rate: String(rate),
      quantity: String(quantity)
    };
  }

  /* ── 한 코인 행 계산 ─────────────────────────────────────── */
  function coinCalc(coin, index) {
    var c = coin || {};
    var name = String(c.name == null ? '' : c.name).trim() || ('코인 ' + (index + 1));
    var sale = toInt(c.saleAmount);
    var actual = toInt(c.acquisition);
    var fees = toInt(c.fees);
    var preHolding = c.preHolding === true || c.preHolding === 'true' || c.preHolding === 'on';
    var unknownCost = c.unknownCost === true || c.unknownCost === 'true' || c.unknownCost === 'on';
    var market = preHolding ? toInt(c.marketValue) : 0;
    var ratePct = clampInt(c.unknownRatePct == null || c.unknownRatePct === '' ? RULES.deemedRateMax : c.unknownRatePct, 0, RULES.deemedRateMax);

    var out = {
      index: index,
      name: name,
      saleAmount: sale,
      acquisition: actual,
      fees: fees,
      preHolding: preHolding,
      marketValue: market,
      unknownCost: unknownCost,
      unknownRatePct: ratePct,
      acquisitionApplied: 0,
      deemedApplied: false,       // 2028-12-31 시가가 실제 취득가액보다 커서 시가를 적용했는지
      deemedIncrease: 0,          // 시가 적용으로 늘어난 취득가액
      unknownApplied: false,      // 취득가액 확인 곤란 의제 필요경비를 적용했는지
      feesApplied: 0,
      expense: 0,                 // 이 행의 필요경비 합계
      gain: 0,                    // 양도가액 − 필요경비 (음수면 양도차손)
      notes: []
    };

    if (preHolding) {
      // 제37조⑤ — 2029-01-01 전 보유분: 2028-12-31 시가와 실제 취득가액 중 큰 금액
      out.acquisitionApplied = Math.max(actual, market);
      out.deemedApplied = market > actual;
      out.deemedIncrease = out.deemedApplied ? (market - actual) : 0;
      out.feesApplied = fees;
      out.expense = out.acquisitionApplied + fees;
      if (unknownCost) {
        out.notes.push('2029-01-01 전 보유분은 취득가액 확인 곤란 의제(제37조⑥) 대상이 아니라 2028-12-31 시가(제37조⑤)가 적용됩니다.');
      }
    } else if (unknownCost) {
      // 제37조⑥ — 2029-01-01 이후 취득분, 확인 곤란 시 양도가액 × 비율(최대 50%), 부대비용 불인정
      out.unknownApplied = true;
      out.acquisitionApplied = floorDiv(sale * ratePct, 100);
      out.feesApplied = 0;
      out.expense = out.acquisitionApplied;
      if (actual > 0 || fees > 0) {
        out.notes.push('취득가액 확인 곤란을 선택하면 실제 취득가액·부대비용은 필요경비에 넣지 않습니다(제37조⑥ 후단).');
      }
    } else {
      out.acquisitionApplied = actual;
      out.feesApplied = fees;
      out.expense = actual + fees;
    }

    out.gain = sale - out.expense;
    return out;
  }

  /* ── 세액 계산 핵심 ──────────────────────────────────────── */
  /**
   * @param {number} netIncome 총수입 − 필요경비 (음수면 그 해 결손금)
   * @param {number} carryLoss 공제할 이월결손금 (먼저 생긴 과세기간부터)
   */
  function taxCore(netIncome, carryLoss) {
    var net = toInt(Math.abs(netIncome)) * (netIncome < 0 ? -1 : 1);
    var lossThisYear = net < 0 ? (0 - net) : 0;
    var incomeBeforeCarry = net > 0 ? net : 0;
    var carryInput = Math.max(0, toInt(carryLoss));
    var carryUsed = Math.min(carryInput, incomeBeforeCarry);
    var carryRemaining = carryInput - carryUsed;
    var incomeAfterCarry = incomeBeforeCarry - carryUsed;
    var deductionUsed = Math.min(RULES.deduction, incomeAfterCarry);
    var taxable = Math.max(0, incomeAfterCarry - RULES.deduction);
    var incomeTax = applyRate(taxable, RULES.incomeRate);
    var localTax = applyRate(taxable, RULES.localRate);
    var totalTax = incomeTax + localTax;

    var status;
    if (net < 0) status = 'loss';
    else if (taxable === 0) status = 'within';
    else status = 'taxed';

    return {
      netIncome: net,
      lossThisYear: lossThisYear,
      incomeBeforeCarry: incomeBeforeCarry,
      carryLoss: carryInput,
      carryUsed: carryUsed,
      carryRemaining: carryRemaining,
      incomeAfterCarry: incomeAfterCarry,
      deduction: RULES.deduction,
      deductionUsed: deductionUsed,
      taxable: taxable,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      status: status
    };
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  /**
   * @param {object} input
   *   coins: [{ name, saleAmount, acquisition, fees, preHolding, marketValue, unknownCost, unknownRatePct }]
   *   carryLoss: 이전 과세기간에서 넘어온 가상자산결손금 (신고·결정된 것)
   */
  function compute(input) {
    var inp = input || {};
    var warnings = [];
    var infos = [];
    var coinInputs = Array.isArray(inp.coins) ? inp.coins : [];
    var carryLoss = Math.max(0, toInt(inp.carryLoss));

    if (coinInputs.length === 0) {
      return { ok: false, error: '코인 행을 하나 이상 넣거나 간단 계산에 금액을 입력해 주세요.' };
    }

    var coins = coinInputs.map(function (c, i) { return coinCalc(c, i); });

    var totalSale = 0, totalExpense = 0, totalFees = 0, totalAcq = 0, totalDeemedIncrease = 0;
    coins.forEach(function (c) {
      totalSale += c.saleAmount;
      totalExpense += c.expense;
      totalFees += c.feesApplied;
      totalAcq += c.acquisitionApplied;
      totalDeemedIncrease += c.deemedIncrease;
    });

    var hasAnyValue = totalSale > 0 || totalExpense > 0 || carryLoss > 0;
    if (!hasAnyValue) {
      return { ok: false, error: '양도금액이나 필요경비를 입력하면 바로 계산됩니다.' };
    }

    // 입력 검증·안내
    coins.forEach(function (c) {
      var raw = coinInputs[c.index] || {};
      var rawRate = raw.unknownRatePct;
      if (c.unknownApplied && rawRate != null && rawRate !== '' && toInt(rawRate) > RULES.deemedRateMax) {
        warnings.push('「' + c.name + '」 의제 비율은 최대 50%입니다(제37조⑥·시행령 제88조⑤). 50%로 계산했습니다.');
      }
      if (c.unknownApplied && c.saleAmount === 0) {
        warnings.push('「' + c.name + '」 양도금액이 0원이면 의제 필요경비도 0원입니다.');
      }
      if (c.preHolding && c.marketValue === 0 && c.acquisition === 0) {
        infos.push('「' + c.name + '」 2028-12-31 시가와 실제 취득가액이 모두 비어 있습니다. 2029년 전 보유분은 둘 중 큰 금액이 취득가액이 되므로 두 금액을 모두 넣어 주세요(제37조⑤).');
      }
      c.notes.forEach(function (n) { warnings.push('「' + c.name + '」 ' + n); });
    });

    var core = taxCore(totalSale - totalExpense, carryLoss);

    if (core.netIncome < 0) {
      warnings.push('가상자산결손금 ' + fmtNum(core.lossThisYear) + '원이 발생했습니다. 손실이 난 해에도 다음 해 5월 확정신고를 해야 다음 해부터 3년간 이월공제됩니다(제46조의3·제70조② 단서). 2029년 손실은 2030~2032년에 공제할 수 있습니다.');
    }
    if (core.carryLoss > 0 && core.carryRemaining > 0 && core.incomeBeforeCarry > 0) {
      warnings.push('이월결손금 중 ' + fmtNum(core.carryUsed) + '원만 공제되고 ' + fmtNum(core.carryRemaining) + '원이 남았습니다. 남은 이월결손금은 남은 이월기간(손실이 난 과세기간 종료일부터 3년 이내에 끝나는 과세기간) 안의 가상자산소득금액에서 먼저 생긴 손실부터 순서대로 공제합니다(제46조의3).');
    }
    if (core.carryLoss > 0 && core.netIncome < 0) {
      warnings.push('그 해에도 손실이 났습니다. 이월결손금은 가상자산소득금액을 한도로 공제되므로 이 해에는 쓰지 못하고 남은 기간 안의 다음 소득에서 공제합니다.');
    }
    if (core.status === 'within' && core.incomeAfterCarry > 0) {
      infos.push('가상자산소득금액 ' + fmtNum(core.incomeAfterCarry) + '원은 연 250만원 이하라 과세최저한(제84조③)으로 소득세가 0원입니다. 다만 가상자산소득이 있으면 다음 해 5월 확정신고 대상입니다(제70조②).');
    }
    if (core.status === 'taxed') {
      infos.push('과세표준 ' + fmtNum(core.taxable) + '원(가상자산소득금액 − 250만원)에 소득세 20%와 지방소득세 2%를 적용했습니다. 세후 차익은 ' + fmtNum(core.netIncome - core.totalTax) + '원입니다.');
    }

    // ── 의제취득가액 비교 (제37조⑤) ──
    var deemedRows = [];
    var deemedActualSum = 0, deemedMarketSum = 0, deemedAppliedSum = 0;
    coins.forEach(function (c) {
      if (!c.preHolding) return;
      deemedRows.push({
        name: c.name,
        actual: c.acquisition,
        market: c.marketValue,
        applied: c.acquisitionApplied,
        increase: c.deemedIncrease,
        appliedMarket: c.deemedApplied
      });
      deemedActualSum += c.acquisition;
      deemedMarketSum += c.marketValue;
      deemedAppliedSum += c.acquisitionApplied;
    });
    var deemed = null;
    if (deemedRows.length > 0) {
      // 시가 의제를 적용하지 않았을 때(실제 취득가액만) 세액과 비교
      var noDeemedExpense = 0;
      coins.forEach(function (c) {
        if (c.preHolding) {
          noDeemedExpense += (c.unknownApplied ? c.expense : (c.acquisition + c.fees));
        } else {
          noDeemedExpense += c.expense;
        }
      });
      var alt = taxCore(totalSale - noDeemedExpense, carryLoss);
      deemed = {
        rows: deemedRows,
        actualSum: deemedActualSum,
        marketSum: deemedMarketSum,
        appliedSum: deemedAppliedSum,
        increase: totalDeemedIncrease,
        taxWithoutDeemed: alt.totalTax,
        taxSaved: Math.max(0, alt.totalTax - core.totalTax)
      };
    }

    // ── 취득가액 확인 곤란 의제 필요경비 (제37조⑥) ──
    var unknownRows = [];
    var unknownSaleSum = 0, unknownExpenseSum = 0;
    coins.forEach(function (c) {
      if (!c.unknownApplied) return;
      unknownRows.push({
        name: c.name,
        saleAmount: c.saleAmount,
        ratePct: c.unknownRatePct,
        expense: c.expense
      });
      unknownSaleSum += c.saleAmount;
      unknownExpenseSum += c.expense;
    });
    var excludedFees = 0;
    coins.forEach(function (c) { if (c.unknownApplied) excludedFees += c.fees; });
    var unknown = unknownRows.length > 0 ? {
      rows: unknownRows,
      saleSum: unknownSaleSum,
      expenseSum: unknownExpenseSum,
      feesExcluded: excludedFees   // 의제 필요경비 적용 행의 입력 부대비용(인정되지 않는 금액)
    } : null;

    // ── 계산 과정 표 ──
    var rows = [
      ['총 양도금액 (총수입)', fmtNum(totalSale) + '원', '매도·교환·대여의 대가 합계'],
      ['필요경비 합계', fmtNum(totalExpense) + '원', '취득가액(의제 포함) ' + fmtNum(totalAcq) + '원 + 부대비용 ' + fmtNum(totalFees) + '원']
    ];
    if (totalDeemedIncrease > 0) {
      rows.push(['  그중 시가 의제 증가분', '+' + fmtNum(totalDeemedIncrease) + '원', '2028-12-31 시가가 실제 취득가액보다 큰 코인']);
    }
    rows.push(['양도차익 (통산)', fmtNum(core.netIncome) + '원', core.netIncome < 0 ? '코인별 이익·손실을 합쳐 결손금 ' + fmtNum(core.lossThisYear) + '원' : '총 양도금액 − 필요경비 · 가상자산 소득 내 통산']);
    if (core.carryLoss > 0) {
      rows.push(['이월결손금', fmtNum(core.carryLoss) + '원', '이전 과세기간에서 넘어온 가상자산결손금']);
      rows.push(['이월결손금 공제', '−' + fmtNum(core.carryUsed) + '원', core.carryRemaining > 0 ? '남은 이월결손금 ' + fmtNum(core.carryRemaining) + '원' : '전액 공제']);
      rows.push(['공제 후 가상자산소득금액', fmtNum(core.incomeAfterCarry) + '원', '제64조의3제2항의 가상자산소득금액']);
    }
    rows.push(['기본공제 (과세최저한)', '−' + fmtNum(core.deductionUsed) + '원', '연 250만원 · 가상자산소득금액이 250만원 이하면 과세 안 함']);
    rows.push(['과세표준', fmtNum(core.taxable) + '원', '가상자산소득금액 − 250만원']);
    rows.push(['소득세 (20%)', fmtNum(core.incomeTax) + '원', '과세표준 × 20%']);
    rows.push(['지방소득세 (2%)', fmtNum(core.localTax) + '원', '지방세법 제93조⑱ · 과세표준 × 2%']);
    rows.push(['총 납부세액', fmtNum(core.totalTax) + '원', '소득세 + 지방소득세 (22%)']);
    rows.push(['세후 차익', fmtNum(core.netIncome - core.totalTax) + '원', '양도차익 − 총 납부세액']);

    var result = {
      ok: true,
      coins: coins,
      totalSale: totalSale,
      totalExpense: totalExpense,
      totalFees: totalFees,
      totalAcquisitionApplied: totalAcq,
      totalDeemedIncrease: totalDeemedIncrease,
      netIncome: core.netIncome,
      lossThisYear: core.lossThisYear,
      carryLoss: core.carryLoss,
      carryUsed: core.carryUsed,
      carryRemaining: core.carryRemaining,
      incomeBeforeCarry: core.incomeBeforeCarry,
      incomeAfterCarry: core.incomeAfterCarry,
      deduction: core.deduction,
      deductionUsed: core.deductionUsed,
      taxable: core.taxable,
      incomeTax: core.incomeTax,
      localTax: core.localTax,
      totalTax: core.totalTax,
      afterTax: core.netIncome - core.totalTax,
      status: core.status,
      effectiveRate: core.netIncome > 0 ? (core.totalTax / core.netIncome * 100) : 0,
      deemed: deemed,
      unknown: unknown,
      rows: rows,
      warnings: warnings,
      infos: infos
    };
    return result;
  }

  /* ── 숫자 표기 ───────────────────────────────────────────── */
  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    if (n < 0) return '-' + fmtNum(-n);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  var api = {
    RULES: RULES,
    compute: compute,
    taxCore: taxCore,
    coinCalc: coinCalc,
    exchangeValue: exchangeValue,
    parseDecimal: parseDecimal,
    floorDiv: floorDiv,
    applyRate: applyRate,
    toInt: toInt,
    fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CoinTax = api;
})(typeof window !== 'undefined' ? window : globalThis);
