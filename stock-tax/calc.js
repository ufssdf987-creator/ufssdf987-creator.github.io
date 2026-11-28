/*!
 * calc.js — 2026 해외주식 양도소득세 · 손익통산 절세 · 증여 이월과세 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.StockTaxCalc 로 노출합니다.
 *
 * 근거 (2026년 11월 29일 기준 현행 법령)
 *  - 과세대상: 외국법인이 발행했거나 외국 시장에 상장된 주식등(소득세법 제94조제1항제3호 다목,
 *      시행령 제157조의3). 양도일까지 계속 5년 이상 국내에 주소·거소를 둔 거주자.
 *  - 세율: 주식등 20%(소득세법 제104조제1항제12호 나목), 과세표준 3억원 초과분 25%.
 *      개인지방소득세는 국세의 10%(지방세법 제103조의3) → 합계 22% / 27.5%.
 *      해외 상장 중소기업 주식은 10%(지방세 포함 11%)이나 이 계산기는 일반 20% 기준입니다.
 *  - 손익통산: 같은 과세기간의 과세대상 주식 양도차익과 양도차손을 합산(소득세법 제102조제2항).
 *      국내·국외 과세대상 주식 간 통산 허용(2020.1.1 이후 양도분). 과세대상이 아닌
 *      국내 상장주식 소액주주의 장내 손실은 통산할 수 없습니다.
 *  - 이월공제 없음: 통산하고 남은 양도차손을 다음 해로 넘기는 규정이 없습니다.
 *      기본공제도 그해 양도소득금액에서만 공제되어 쓰지 못하면 사라집니다(제103조제1항).
 *  - 기본공제: 주식등 양도소득 연 250만원, 국내·국외 합산 1회(소득세법 제103조제1항제2호).
 *  - 양도시기: 대금을 청산한 날(소득세법 제98조). 증권사를 통한 매매는 결제일 기준으로
 *      처리되는 것이 실무이며, 연말 귀속 연도를 가르는 기준이 됩니다.
 *  - 신고: 해외주식은 예정신고 없이 다음 해 5월 1~31일 확정신고(소득세법 제110조).
 *      개인지방소득세는 그 신고기한이 속한 달의 말일부터 2개월 이내(지방세법 제103조의7).
 *  - 증여 이월과세: 배우자·직계존비속으로부터 증여받은 주식등을 양도일부터 소급해
 *      1년 이내에 양도하면 증여자의 취득가액을 기준으로 양도차익 계산(소득세법 제97조의2제1항).
 *      2025.1.1 이후 증여분부터 적용(법률 제20615호 부칙 제8조). 부동산 등은 10년.
 *      필요경비에 수증자가 낸 증여세 상당액을 포함하고, 이월과세로 계산한 세액이
 *      적용하지 않은 세액보다 적으면 이월과세를 적용하지 않습니다(같은 조 제2항제3호).
 *  - 2026년 한시 국내시장복귀계좌(RIA): 2025.12.23 이전 보유 국외상장주식을 RIA를 통해
 *      2026.12.31까지 양도하면 양도소득금액의 100%(1~5월)·80%(6~7월)·50%(8~12월)를
 *      조정비율만큼 공제(조세특례제한법 제91조의26). 이 계산기는 안내만 하고 계산하지 않습니다.
 *
 * 단순화한 부분 (화면 고지와 동일)
 *  - 입력값은 이미 원화로 환산한 양도차익·양도차손입니다. 취득일·양도일 환율은 반영하지 않습니다.
 *  - 국내·국외 과세대상 주식 외의 양도소득(부동산·파생상품 등)은 다루지 않습니다.
 *  - 외국납부세액공제·감면·RIA 공제는 세액에서 빼지 않았습니다.
 *  - 증여 이월과세 비교는 그 주식만 있는 경우로 계산해 기본공제 250만원을 각각 적용했습니다.
 *  - 원 단위 반올림으로 실제 고지·납부액과 차이가 날 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RATE = {
    deduction: 2500000,       // 주식등 양도소득 기본공제 (국내·국외 합산)
    rateLow: 20,              // 과세표준 3억원 이하
    rateHigh: 25,             // 과세표준 3억원 초과분
    bracket: 300000000,       // 세율 구간 경계
    localRate: 10,            // 개인지방소득세 = 국세의 10%
    effectiveLow: 22,         // 20% + 지방 2%
    effectiveHigh: 27.5,      // 25% + 지방 2.5%
    smallBusiness: 10,        // 해외 상장 중소기업 주식 (참고, 계산 미적용)
    carryoverYears: 1,        // 주식 증여 이월과세 1년
    realEstateYears: 10,      // 부동산 증여 이월과세 10년
    giftSince: '2025-01-01',  // 주식 이월과세 적용 증여일
    spouseGiftDeduction: 600000000, // 배우자 증여재산공제 10년 6억원
    childGiftDeduction: 50000000,   // 직계존비속(성인) 10년 5,000만원
    childMinorGiftDeduction: 20000000,
    giftReportMonths: 3,
    riaDeductionLate: 50,     // RIA 2026.8~12월 양도분 공제율(%)
    riaDeductionMid: 80,
    riaDeductionEarly: 100
  };

  var TYPE_LABEL = {
    loss: '손실 · 세금 0원',
    within: '공제 내 · 세금 0원',
    taxed: '22% 구간',
    high: '27.5% 구간'
  };

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function won(n) { return Math.round(n); }
  function max0(n) { return Math.max(0, n); }

  function normalize(opts) {
    var o = opts || {};
    return {
      gain: clamp(num(o.gain, 0), 0, 1000000000000),
      loss: clamp(num(o.loss, 0), 0, 1000000000000),
      fees: clamp(num(o.fees, 0), 0, 1000000000000),
      planned: clamp(num(o.planned, 0), 0, 1000000000000)
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 1. 세액 계산 — 20% (3억 초과분 25%) + 지방소득세 10%
   * ══════════════════════════════════════════════════════════ */
  function totalTax(taxable) {
    var base = max0(num(taxable, 0));
    var national = 0;
    if (base <= RATE.bracket) {
      national = base * RATE.rateLow / 100;
    } else {
      national = RATE.bracket * RATE.rateLow / 100 +
        (base - RATE.bracket) * RATE.rateHigh / 100;
    }
    national = won(national);
    var local = won(national * RATE.localRate / 100);
    return {
      taxable: won(base),
      national: national,
      local: local,
      total: national + local,
      marginal: base > RATE.bracket ? RATE.effectiveHigh : RATE.effectiveLow,
      rate: base > 0 ? (national + local) / base * 100 : 0,
      high: base > RATE.bracket
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 2. 본 계산 — 확정 손익 + 연말 매도 예정 손실
   * ══════════════════════════════════════════════════════════ */
  function calc(opts) {
    var n = normalize(opts);
    var deduction = RATE.deduction;
    var confirmedNet = n.gain - n.loss - n.fees;      // 확정 양도소득금액
    var net = confirmedNet - n.planned;               // 예정 손실 반영 후
    var taxableConfirmed = max0(confirmedNet - deduction);
    var taxable = max0(net - deduction);

    var before = totalTax(taxableConfirmed);
    var after = totalTax(taxable);
    var saving = before.total - after.total;

    /* 세금을 0원으로 만드는 데 필요한 추가 손실 */
    var neededLoss = max0(confirmedNet - deduction);
    var remaining = max0(neededLoss - n.planned);
    var excessLoss = max0(n.planned - neededLoss);
    var usedLoss = Math.min(n.planned, neededLoss);
    /* 아직 세금 없이 실현할 수 있는 이익 (250만원 공제 여력, 예정 손실 반영 후) */
    var roomGain = max0(deduction - net);

    /* 손실을 실현하고 같은 금액을 재매수해 주가가 원래대로 돌아오면,
       그 이익에 다시 세금이 붙습니다. 초과 손실은 세금 가치가 사라집니다. */
    var futureAll = totalTax(taxableConfirmed + n.planned);
    var futureTax = futureAll.total - before.total;
    var futureUsed = totalTax(taxableConfirmed + usedLoss);
    var futureTaxUsed = futureUsed.total - before.total;

    var status = 'taxed';
    if (net < 0) status = 'loss';
    else if (taxable === 0) status = 'within';
    else if (after.high) status = 'high';

    return {
      input: n,
      deduction: deduction,
      confirmed: {
        net: confirmedNet,
        taxable: taxableConfirmed,
        tax: before.total,
        national: before.national,
        local: before.local
      },
      net: net,
      taxable: taxable,
      tax: after.total,
      national: after.national,
      local: after.local,
      saving: saving,
      effectiveRate: net > 0 ? after.total / net * 100 : 0,
      marginal: after.marginal,
      status: status,
      statusLabel: TYPE_LABEL[status],
      neededLoss: neededLoss,
      remaining: remaining,
      excessLoss: excessLoss,
      usedLoss: usedLoss,
      roomGain: roomGain,
      zeroReached: neededLoss > 0 && remaining === 0,
      future: {
        tax: futureTax,
        taxUsed: futureTaxUsed,
        delta: saving - futureTax,
        deltaUsed: saving - futureTaxUsed
      },
      beforeTaxable: taxableConfirmed,
      afterTaxable: taxable
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 3. 과세표준 구간별 세금표
   * ══════════════════════════════════════════════════════════ */
  var RATE_LEVELS = [0, 5000000, 10000000, 25000000, 50000000, 100000000,
    300000000, 500000000];

  function rateTable() {
    return RATE_LEVELS.map(function (base) {
      var t = totalTax(base);
      return {
        base: base,
        national: t.national,
        local: t.local,
        total: t.total,
        rate: t.rate,
        marginal: t.marginal
      };
    });
  }

  /* ══════════════════════════════════════════════════════════
   * 4. 손실 실현 규모별 비교표
   * ══════════════════════════════════════════════════════════ */
  function lossTable(opts) {
    var c = calc(opts);
    var target = Math.max(c.neededLoss, c.input.planned);
    if (target <= 0) target = 5000000;
    var ratios = [0, 0.25, 0.5, 0.75, 1];
    var seen = {};
    var rows = [];
    ratios.forEach(function (r) {
      var loss = Math.round(target * r / 100000) * 100000;
      if (seen[loss]) return;
      seen[loss] = 1;
      var t = calc({
        gain: c.input.gain, loss: c.input.loss, fees: c.input.fees, planned: loss
      });
      rows.push({
        loss: loss,
        taxable: t.taxable,
        tax: t.tax,
        saving: t.saving,
        excess: t.excessLoss,
        status: t.status
      });
    });
    return rows;
  }

  /* ══════════════════════════════════════════════════════════
   * 5. 증여 이월과세 — 주식은 1년
   * ══════════════════════════════════════════════════════════ */
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return t;
  }

  function isoDate(ms) {
    if (ms === null || ms === undefined) return '';
    var d = new Date(ms);
    var mm = String(d.getUTCMonth() + 1);
    var dd = String(d.getUTCDate());
    if (mm.length < 2) mm = '0' + mm;
    if (dd.length < 2) dd = '0' + dd;
    return d.getUTCFullYear() + '-' + mm + '-' + dd;
  }

  function addYear(ms) {
    var d = new Date(ms);
    var y = d.getUTCFullYear() + 1;
    var mo = d.getUTCMonth();
    var day = d.getUTCDate();
    var t = Date.UTC(y, mo, day);
    var nd = new Date(t);
    if (nd.getUTCMonth() !== mo) t = Date.UTC(y, mo + 1, 0); // 2월 29일 → 2월 말일
    return t;
  }

  var DAY = 86400000;

  function gift(opts) {
    var o = opts || {};
    var donorCost = clamp(num(o.donorCost, 0), 0, 1000000000000);
    var giftValue = clamp(num(o.giftValue, 0), 0, 1000000000000);
    var salePrice = clamp(num(o.salePrice, 0), 0, 1000000000000);
    var fees = clamp(num(o.fees, 0), 0, 1000000000000);
    var giftTax = clamp(num(o.giftTax, 0), 0, 1000000000000);
    var giftMs = parseDate(o.giftDate);
    var saleMs = parseDate(o.saleDate);
    var valid = giftMs !== null && saleMs !== null && saleMs >= giftMs;
    var since2025 = giftMs !== null && giftMs >= parseDate(RATE.giftSince);
    var anniversary = giftMs !== null ? addYear(giftMs) : null;
    var withinYear = valid && anniversary !== null && saleMs <= anniversary;
    var days = valid ? Math.round((saleMs - giftMs) / DAY) : 0;
    var daysLeft = (valid && anniversary !== null) ? Math.round((anniversary - saleMs) / DAY) : 0;

    /* 일반 계산: 수증자 취득가액 = 증여재산가액 */
    var normalGain = max0(salePrice - giftValue - fees);
    var normalTaxable = max0(normalGain - RATE.deduction);
    var normal = totalTax(normalTaxable);

    /* 이월과세: 증여자 취득가액 + 수증자가 낸 증여세 상당액 */
    var carryGain = max0(salePrice - donorCost - fees - giftTax);
    var carryTaxable = max0(carryGain - RATE.deduction);
    var carry = totalTax(carryTaxable);

    var eligible = valid && since2025 && withinYear;
    /* 이월과세로 계산한 세액이 더 적으면 적용하지 않습니다(제97조의2②3호). */
    var applied = eligible && carry.total >= normal.total;
    /* 이월과세가 기본 적용이고, 오히려 세금이 적어지는 경우에만 적용하지 않습니다. */
    var finalTax = eligible ? Math.max(carry.total, normal.total) : normal.total;

    return {
      input: {
        donorCost: donorCost, giftValue: giftValue, salePrice: salePrice,
        fees: fees, giftTax: giftTax,
        giftDate: o.giftDate || '', saleDate: o.saleDate || ''
      },
      valid: valid,
      since2025: since2025,
      withinYear: withinYear,
      eligible: eligible,
      applied: applied,
      anniversary: anniversary !== null ? isoDate(anniversary) : '',
      days: days,
      daysLeft: daysLeft,
      normal: {
        gain: normalGain,
        taxable: normalTaxable,
        tax: normal.total,
        national: normal.national,
        local: normal.local
      },
      carry: {
        gain: carryGain,
        taxable: carryTaxable,
        tax: carry.total,
        national: carry.national,
        local: carry.local
      },
      finalTax: finalTax,
      difference: carry.total - normal.total,
      effectiveRate: salePrice > 0 ? finalTax / salePrice * 100 : 0
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 6. 2026년 한시 국내시장복귀계좌(RIA) 공제 (참고 계산)
   * ══════════════════════════════════════════════════════════ */
  function ria(amount, ratio) {
    var a = max0(num(amount, 0));
    var r = clamp(num(ratio, 100), 0, 100) / 100;
    var deduction = a * RATE.riaDeductionLate / 100 * r;
    return {
      amount: a,
      ratio: r * 100,
      rate: RATE.riaDeductionLate,
      deduction: won(deduction),
      taxSaving: won(deduction * RATE.effectiveLow / 100)
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 내보내기
   * ══════════════════════════════════════════════════════════ */
  var api = {
    DATA_DATE: DATA_DATE,
    RATE: RATE,
    TYPE_LABEL: TYPE_LABEL,
    RATE_LEVELS: RATE_LEVELS,
    normalize: normalize,
    totalTax: totalTax,
    calc: calc,
    rateTable: rateTable,
    lossTable: lossTable,
    gift: gift,
    ria: ria,
    parseDate: parseDate,
    addYear: addYear,
    isoDate: isoDate
  };

  root.StockTaxCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
