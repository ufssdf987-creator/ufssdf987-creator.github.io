/*!
 * calc.js — 임대소득세·부가세·간주임대료 계산 (2026년 귀속 기준)
 * 화면(app.js)과 분리된 순수 계산 모듈입니다. RLCalc.* 로 호출합니다.
 *
 * 근거
 *  - 주택임대소득 분리과세 선택: 소득세법 제14조 제3항 제7호, 제64조의2
 *    · 총수입금액 2,000만원 이하일 때 14% 분리과세 선택 가능
 *    · 필요경비율: 등록임대주택 60%, 미등록 50%
 *    · 기본공제: 등록 400만원, 미등록 200만원 (분리과세 소득 제외 종합소득금액 2,000만원 이하일 때)
 *  - 간주임대료: 소득세법 제25조, 시행령 제53조
 *    · 3주택 이상 + 보증금 합계 3억원 초과 → (보증금-3억) × 60% × 정기예금이자율
 *    · 2026년 귀속부터 기준시가 12억원 초과 고가주택 2채(보증금 12억 초과)도 대상
 *  - 부가가치세: 부가가치세법 제61조·제63조·제69조
 *    · 일반과세 10%, 간이과세는 부동산임대업 부가율 40% × 10% = 공급대가의 4%
 *    · 부동산임대업 간이과세 기준 4,800만원, 납부면제 4,800만원(신고는 필요)
 */
(function (global) {
  "use strict";

  var EMPTY = {};

  function num(v) {
    var x = Number(v);
    return isFinite(x) ? x : 0;
  }
  function pos(v) {
    var x = num(v);
    return x > 0 ? x : 0;
  }
  function floorUnit(v, unit) {
    var u = unit || 1;
    return Math.floor(pos(v) / u) * u;
  }

  var RATE = {
    separate: 0.14,
    local: 0.10,
    expReg: 0.60,
    expUnreg: 0.50,
    baseReg: 4000000,
    baseUnreg: 2000000,
    separateLimit: 20000000,
    deductOtherLimit: 20000000,
    depositThreshold: 300000000,
    luxuryThreshold: 1200000000,
    depositRatio: 0.60,
    depositRate: 0.031,
    vatRate: 0.10,
    simpleRatio: 0.40,
    simpleLimit: 48000000
  };

  /* 종합소득세 기본세율 (소득세법 제55조) — 누진공제 방식 */
  var BRACKETS = [
    { upTo: 14000000, rate: 0.06, prog: 0 },
    { upTo: 50000000, rate: 0.15, prog: 1260000 },
    { upTo: 88000000, rate: 0.24, prog: 5760000 },
    { upTo: 150000000, rate: 0.35, prog: 15440000 },
    { upTo: 300000000, rate: 0.38, prog: 19940000 },
    { upTo: 500000000, rate: 0.40, prog: 25940000 },
    { upTo: 1000000000, rate: 0.42, prog: 35940000 },
    { upTo: Infinity, rate: 0.45, prog: 65940000 }
  ];

  function progressiveTax(base) {
    var b = floorUnit(base, 1000);
    if (b <= 0) return 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i].upTo) {
        return Math.max(0, Math.floor(b * BRACKETS[i].rate - BRACKETS[i].prog));
      }
    }
    return 0;
  }

  function marginalRate(base) {
    var b = floorUnit(base, 1000);
    if (b <= 0) return 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i].upTo) return BRACKETS[i].rate;
    }
    return 0.45;
  }

  /* ── 간주임대료 ─────────────────────────────────────────────── */
  function deemedRent(opts) {
    opts = opts || EMPTY;
    var houses = Math.round(pos(opts.houseCount));
    var deposits = pos(opts.depositSum);
    var rate = opts.rate === 0 ? 0 : (num(opts.rate) || RATE.depositRate);
    var days = pos(opts.days) || 365;
    var luxury = !!opts.luxuryTwo; // 기준시가 12억 초과 고가주택 2채

    var subject = false;
    var base = 0;
    if (houses >= 3 && deposits > RATE.depositThreshold) {
      subject = true;
    } else if (luxury && houses === 2 && deposits > RATE.luxuryThreshold) {
      subject = true;
    }
    if (!subject) {
      return { subject: false, houses: houses, deposits: deposits, base: 0, amount: 0, rate: rate };
    }
    base = Math.max(0, deposits - RATE.depositThreshold);
    var amount = Math.floor(base * RATE.depositRatio * rate * days / 365);
    return {
      subject: true, houses: houses, deposits: deposits,
      base: base, amount: amount, rate: rate,
      ratio: RATE.depositRatio, threshold: RATE.depositThreshold
    };
  }

  /* ── 임대소득세 ─────────────────────────────────────────────── */
  function rentalTax(input) {
    input = input || EMPTY;
    var rentReg = pos(input.rentReg);
    var rentUnreg = pos(input.rentUnreg);
    var rentShop = pos(input.rentShop);
    var shortRevenue = pos(input.shortRevenue);
    var shortExpense = pos(input.shortExpense);
    var houseRent = rentReg + rentUnreg;

    /* 간주임대료는 주택임대 수입이므로 등록/미등록 수입 비율로 안분합니다. */
    var deemed = input.includeDeemed ? pos(input.deemed) : 0;
    var regIncome = rentReg;
    var unregIncome = rentUnreg;
    if (deemed > 0) {
      if (houseRent > 0) {
        regIncome += deemed * (rentReg / houseRent);
        unregIncome += deemed * (rentUnreg / houseRent);
      } else {
        unregIncome += deemed;
      }
    }
    var houseIncome = regIncome + unregIncome;

    var otherIncome = pos(input.otherIncome);
    var otherDeduction = pos(input.otherDeduction);
    var deductAllowed = otherIncome <= RATE.deductOtherLimit;

    var expReg = regIncome * RATE.expReg;
    var expUnreg = unregIncome * RATE.expUnreg;
    var statutoryExp = expReg + expUnreg;
    var baseDeduct = 0;
    if (deductAllowed && houseIncome > 0) {
      baseDeduct = RATE.baseReg * (regIncome / houseIncome) + RATE.baseUnreg * (unregIncome / houseIncome);
      baseDeduct = Math.min(baseDeduct, houseIncome);
    }
    var sepBase = floorUnit(Math.max(0, houseIncome - statutoryExp - baseDeduct), 1000);
    var sepTax = Math.floor(sepBase * RATE.separate);
    var sepLocal = Math.floor(sepTax * RATE.local);
    var sepTotal = sepTax + sepLocal;
    var sepAvailable = houseIncome > 0 && houseIncome <= RATE.separateLimit;

    /* 종합과세 — 실제(장부) 경비를 반영해 누진세율로 계산합니다. */
    var expHouse = pos(input.expHouse);
    var expShop = pos(input.expShop);
    var houseNet = Math.max(0, houseIncome - expHouse);
    var shopNet = Math.max(0, rentShop - expShop);
    var shortNet = Math.max(0, shortRevenue - shortExpense);
    var allBase = floorUnit(Math.max(0, otherIncome + houseNet + shopNet + shortNet - otherDeduction), 1000);
    var otherBase = floorUnit(Math.max(0, otherIncome - otherDeduction), 1000);
    var allTax = progressiveTax(allBase);
    var otherTax = progressiveTax(otherBase);
    var compTax = Math.max(0, allTax - otherTax);
    var compLocal = Math.floor(compTax * RATE.local);
    var compTotal = compTax + compLocal;
    var compBase = Math.max(0, allBase - otherBase);
    var compHasRental = houseNet + shopNet + shortNet > 0;

    var recommended = null;
    var sepWins = false;
    if (sepAvailable) {
      if (houseIncome > 0 && sepTotal <= compTotal) {
        recommended = "separate";
        sepWins = true;
      } else if (houseIncome > 0) {
        recommended = "comprehensive";
      } else {
        recommended = "none";
      }
    } else if (compHasRental) {
      recommended = "comprehensive";
    } else {
      recommended = "none";
    }

    var chosenTax = recommended === "separate" ? sepTax : compTax;
    var chosenLocal = recommended === "separate" ? sepLocal : compLocal;
    var chosenTotal = chosenTax + chosenLocal;
    var savingVsOther = sepAvailable && houseIncome > 0 ? Math.abs(sepTotal - compTotal) : 0;

    return {
      houseRent: houseRent,
      deemed: deemed,
      regIncome: regIncome,
      unregIncome: unregIncome,
      houseIncome: houseIncome,
      shopIncome: rentShop,
      expReg: expReg,
      expUnreg: expUnreg,
      statutoryExp: statutoryExp,
      baseDeduct: baseDeduct,
      deductAllowed: deductAllowed,
      sepBase: sepBase,
      sepTax: sepTax,
      sepLocal: sepLocal,
      sepTotal: sepTotal,
      sepAvailable: sepAvailable,
      sepLimit: RATE.separateLimit,
      expHouse: expHouse,
      expShop: expShop,
      houseNet: houseNet,
      shopNet: shopNet,
      shortRevenue: shortRevenue,
      shortExpense: shortExpense,
      shortNet: shortNet,
      otherIncome: otherIncome,
      otherDeduction: otherDeduction,
      allBase: allBase,
      otherBase: otherBase,
      allTax: allTax,
      otherTax: otherTax,
      compTax: compTax,
      compLocal: compLocal,
      compTotal: compTotal,
      compBase: compBase,
      compHasRental: compHasRental,
      marginalRate: marginalRate(allBase),
      recommended: recommended,
      sepWins: sepWins,
      chosenTax: chosenTax,
      chosenLocal: chosenLocal,
      chosenTotal: chosenTotal,
      savingVsOther: savingVsOther
    };
  }

  /* ── 상가·오피스텔 부가가치세 ───────────────────────────────── */
  function shopVat(input) {
    input = input || EMPTY;
    var supply = pos(input.supply);          // 연간 임대료 (부가세 별도 공급가액)
    var inputVat = pos(input.inputVat);      // 매입세액 (수리·관리 등)
    var mode = input.mode || "none";
    var gross = Math.floor(supply * (1 + RATE.vatRate)); // 공급대가
    var outVat = Math.floor(supply * RATE.vatRate);
    var general = Math.max(0, outVat - inputVat);
    var simpleExempt = gross < RATE.simpleLimit;
    var simple = simpleExempt ? 0 : Math.floor(gross * RATE.simpleRatio * RATE.vatRate);
    var simpleRate = RATE.simpleRatio * RATE.vatRate;
    var payable = 0;
    if (mode === "general") payable = general;
    else if (mode === "simple") payable = simple;
    return {
      mode: mode,
      supply: supply,
      gross: gross,
      outVat: outVat,
      inputVat: inputVat,
      general: general,
      simple: simple,
      simpleExempt: simpleExempt,
      simpleRate: simpleRate,
      simpleLimit: RATE.simpleLimit,
      payable: payable
    };
  }

  /* ── 건강보험 피부양자 판정 (소득·사업소득 요건만) ───────────── */
  function dependentCheck(input) {
    input = input || EMPTY;
    var rentalIncome = pos(input.rentalIncome);   // 임대소득금액(필요경비 차감 후)
    var bizIncome = pos(input.bizIncome);         // 숙박·상가 등 사업소득금액
    var otherIncome = pos(input.otherIncome);
    var bizRegistered = !!input.bizRegistered;
    var total = rentalIncome + bizIncome + otherIncome;
    var limit = 20000000;
    var result = {
      total: total,
      limit: limit,
      bizRegistered: bizRegistered,
      rentalIncome: rentalIncome,
      bizIncome: bizIncome,
      meets: false,
      reason: ""
    };
    if (bizRegistered) {
      if (rentalIncome + bizIncome > 0) {
        result.meets = false;
        result.reason = "세무서 사업자등록이 있으면 사업소득이 1원이라도 잡히는 순간 피부양자 자격이 빠집니다. 소득이 2,000만원 이하여도 마찬가지입니다.";
      } else {
        result.meets = true;
        result.reason = "사업자등록은 있지만 사업소득이 0원이면 소득요건은 볼 수 있습니다. 다만 임대수입이 잡히는 해에는 바로 탈락합니다.";
      }
    } else {
      result.meets = total <= limit;
      result.reason = result.meets
        ? "사업자등록이 없고 소득 합계가 2,000만원 이하이면 소득요건은 충족합니다. 재산세 과세표준(5.4억원)과 부양요건은 따로 봅니다."
        : "사업자등록이 없어도 주택임대소득은 소득 합계에 그대로 들어갑니다. 2,000만원을 넘으면 피부양자에서 빠집니다.";
    }
    return result;
  }

  /* ── 단기임대(숙박) 달력 집계 ───────────────────────────────── */
  function shortSummary(entries, daysInMonth) {
    var days = pos(daysInMonth) || 30;
    var booked = 0, revenue = 0, cost = 0, cleaned = 0;
    var list = entries || EMPTY;
    for (var key in list) {
      if (!Object.prototype.hasOwnProperty.call(list, key)) continue;
      var e = list[key] || EMPTY;
      if (e.booked) booked++;
      if (e.clean) cleaned++;
      revenue += pos(e.paid);
      cost += pos(e.cost);
    }
    return {
      days: days,
      booked: booked,
      cleaned: cleaned,
      revenue: revenue,
      cost: cost,
      net: revenue - cost,
      occupancy: days > 0 ? booked / days : 0,
      adr: booked > 0 ? Math.round(revenue / booked) : 0
    };
  }

  /* ── 월별 장부 집계 ─────────────────────────────────────────── */
  function monthSummary(props, month, today) {
    props = props || [];
    month = month || EMPTY;
    var pays = month.pays || EMPTY;
    var totalExpected = 0, totalReceived = 0, rentReceived = 0, maintReceived = 0;
    var doneCount = 0, dueCount = 0, overdueCount = 0, overdueAmount = 0;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      if (!p || p.active === false) continue;
      var expected = pos(p.rent) + pos(p.maint);
      var pay = pays[p.id];
      var done = !!(pay && pay.done);
      totalExpected += expected;
      if (done) {
        var r = pay.rent == null ? pos(p.rent) : pos(pay.rent);
        var m = pay.maint == null ? pos(p.maint) : pos(pay.maint);
        totalReceived += r + m;
        rentReceived += r;
        maintReceived += m;
        doneCount++;
      } else {
        dueCount++;
        if (today && p.dueDay && Number(today.slice(8, 10)) > pos(p.dueDay)) {
          overdueCount++;
          overdueAmount += expected;
        }
      }
    }
    var expenses = 0;
    var list = month.exps || [];
    for (var j = 0; j < list.length; j++) expenses += pos(list[j].amount);
    return {
      expected: totalExpected,
      received: totalReceived,
      rentReceived: rentReceived,
      maintReceived: maintReceived,
      doneCount: doneCount,
      dueCount: dueCount,
      overdueCount: overdueCount,
      overdueAmount: overdueAmount,
      expenses: expenses,
      net: totalReceived - expenses,
      rate: totalExpected > 0 ? totalReceived / totalExpected : 0
    };
  }

  var api = {
    RATE: RATE,
    num: num,
    pos: pos,
    floorUnit: floorUnit,
    progressiveTax: progressiveTax,
    marginalRate: marginalRate,
    deemedRent: deemedRent,
    rentalTax: rentalTax,
    shopVat: shopVat,
    dependentCheck: dependentCheck,
    shortSummary: shortSummary,
    monthSummary: monthSummary
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RLCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
