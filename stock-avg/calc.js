/*!
 * calc.js — 물린 계좌 물타기·평단가·탈출 시나리오 계산 엔진 (80호 /stock-avg/)
 *   1) position(input): 보유 수량·평단·현재가 → 평가손익·수익률·본전 상승률·실질 본전가
 *   2) water(base, opts): 추가 투입금/추가 수량 → 새 평단가·총 투입금·새 본전 상승률·목표가 손익
 *   3) ladder(base, opts): 3단계 분할 물타기 표(단계별 가격·누적 수량·새 평단·본전 상승률·평가손익)
 *   4) switchSim(base, opts): 지금 손절 후 재투입 시 본전 복구에 필요한 수익률
 *   5) toBackup / parseBackup / sampleState
 * 2027-01-03 기준.
 *
 * 근거
 *  · 증권거래세법 시행령 제5조(대통령령 제36001호, 2025-12-31 공포, 2026-01-01 시행 — 시행 이후 양도분부터)
 *      - 유가증권시장(코스피): 증권거래세 0.05% + 농어촌특별세 0.15% = 합계 0.20%
 *      - 코스닥시장·K-OTC: 0.20%(농특세 없음) / 코넥스시장: 0.10%
 *      - 그 밖의 장외거래·비상장주식: 0.35%(법 제8조 제1항 기본세율, 이 앱의 시장 선택에는 없음)
 *    → 2027년에도 같은 세율이 유지된다(2027-01-03 기준 시행령 제5조 개정 없음, 2026년 세제개편에
 *      증권거래세법 개정 없음). 국내 매도 시 거래세 = 매도금액 × 세율. 이익·손실과 무관하게 매도금액 전체에 붙고 매수에는 없다.
 *  · 해외(미국) 주식: 매도 거래세 없음. 증권사 해외주식 수수료 기본값 0.25%(매수·매도 각각)를 둔다.
 *    해외주식 양도소득세(연 250만 원 공제 후 22%, 지방소득세 포함)는 다음 해 5월 신고라 이 계산에는 없다.
 *  · 국내 온라인 수수료율 초깃값 0.015%(매수·매도 각각). 수수료·거래세는 원(센트) 미만 절사.
 *  · 본전 상승률 = (평단 ÷ 현재가 − 1) × 100. 실질 본전가 = 평단 ÷ (1 − 매도 수수료율 − 거래세율).
 *  · 새 평단가 = (기존 평단 × 수량 + 추가 매수금액 + 매수 수수료) ÷ (기존 수량 + 추가 매수 수량).
 *  · 갈아타기 필요 수익률 = 확정 손실(매입원금 − 매도 실수령금) ÷ 재투입금.
 *
 * 금액 원칙 — 모든 계산은 정수로만 한다.
 *  · 국내 가격: 원(정수) / 해외 가격: 센트(USD × 100)
 *  · 수량: 1/10,000주 정수(qtyE4) — 미국 소수점 주식까지
 *  · 요율(%): 0.001% 단위 정수(rateE5) — 0.015% → 15, 0.20% → 200, 0.25% → 250
 *  · 환율: 원/달러 × 100 정수(fxH)
 *  · 수익률·상승률(bp): 0.01% 단위 정수 — 23.29% → 2329
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2027-01-03',
    taxBasis: '증권거래세법 시행령 제5조 (대통령령 제36001호 · 2026-01-01 시행) — 2027년 세율 유지',
    // 수수료율(feePct)은 매수·매도 각각, 세율(taxPct)은 매도에만 붙는다.
    presets: [
      { id: 'kospi', market: 'kr', label: '코스피', short: '코스피 0.20%', feePct: 0.015, taxPct: 0.20, note: '증권거래세 0.05% + 농어촌특별세 0.15% = 0.20%' },
      { id: 'kosdaq', market: 'kr', label: '코스닥', short: '코스닥 0.20%', feePct: 0.015, taxPct: 0.20, note: '증권거래세 0.20%' },
      { id: 'konex', market: 'kr', label: '코넥스', short: '코넥스 0.10%', feePct: 0.015, taxPct: 0.10, note: '증권거래세 0.10%' },
      { id: 'us', market: 'us', label: '미국', short: '미국 0.25%', feePct: 0.25, taxPct: 0, note: '거래세 0% · 해외주식 수수료 0.25%(매수·매도 각각)' }
    ],
    defaultPreset: 'kospi',
    defaultFx: 1450,
    maxQtyE4: 1000000000,        // 100,000주
    maxPriceMinor: 1000000000,   // 국내 10억 원 / 해외 $10,000,000 (주당)
    maxAmountMinor: 1000000000000 // 1조 원 / $10,000,000,000 (투입금)
  };

  var PRESET_BY_ID = {};
  RULES.presets.forEach(function (p) { PRESET_BY_ID[p.id] = p; });

  function presetOf(id) {
    return PRESET_BY_ID[id] || PRESET_BY_ID[RULES.defaultPreset];
  }

  /* ── 정수 도우미 ─────────────────────────────────────────── */
  function toNum(v) {
    var n = Number(String(v == null ? '' : v).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }
  function toInt(v) {
    var n = Math.round(toNum(v));
    return isFinite(n) ? n : 0;
  }
  function absInt(v) {
    var n = Math.floor(Math.abs(toNum(v)));
    return isFinite(n) ? n : 0;
  }
  // 양의 정수 나눗셈 몫(내림) — 부동소수 오차 없이 정수로 계산한다.
  function divFloor(a, b) {
    a = absInt(a); b = absInt(b);
    if (!b) return 0;
    var r = a % b;
    return (a - r) / b;
  }
  // a × b ÷ d, 반올림(0에서 먼 쪽, 정확히 .5면 올림). 큰 수에서도 안전하도록 a = q·d + r 로 쪼갠다.
  function mulDivRound(a, b, d) {
    a = toInt(a); b = toInt(b); d = toInt(d);
    if (!d) return 0;
    var neg = ((a < 0) !== (b < 0)) !== (d < 0);
    var ap = Math.abs(a), bp = Math.abs(b), dp = Math.abs(d);
    var q = Math.floor(ap / dp), r = ap - q * dp;
    var rem = r * bp;
    var q2 = Math.floor(rem / dp), r2 = rem - q2 * dp;
    var res = q * bp + q2;
    if (r2 * 2 >= dp) res += 1;
    return neg ? -res : res;
  }
  // a × b ÷ d, 내림(양수 전용 — 수수료·거래세 절사)
  function mulDivFloor(a, b, d) {
    a = absInt(a); b = absInt(b); d = absInt(d);
    if (!d) return 0;
    var q = Math.floor(a / d), r = a - q * d;
    var rem = r * b;
    var q2 = Math.floor(rem / d);
    return q * b + q2;
  }
  // a × b ÷ d, 올림(양수 전용 — 실질 본전가)
  function mulDivCeil(a, b, d) {
    a = absInt(a); b = absInt(b); d = absInt(d);
    if (!d) return 0;
    var q = Math.floor(a / d), r = a - q * d;
    var rem = r * b;
    var q2 = Math.floor(rem / d), r2 = rem - q2 * d;
    return q * b + q2 + (r2 > 0 ? 1 : 0);
  }

  /* ── 단위 변환 ───────────────────────────────────────────── */
  function priceMinor(market, v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    var m = market === 'us' ? Math.round(n * 100) : Math.round(n);
    return Math.min(m, RULES.maxPriceMinor);
  }
  function amountMinor(market, v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    var m = market === 'us' ? Math.round(n * 100) : Math.round(n);
    return Math.min(m, RULES.maxAmountMinor);
  }
  function qtyE4(v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    return Math.min(Math.round(n * 10000), RULES.maxQtyE4);
  }
  function rateE5(v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    return Math.round(n * 1000); // 0.001% = 1e-5
  }
  function fxH(v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    return Math.round(n * 100);
  }
  // 금액(국내 원 / 해외 센트) → 원. 해외는 센트 × (원/달러×100) ÷ 10000 = 원
  function krwOf(market, minor, fx) {
    if (market === 'us') return fx > 0 ? mulDivRound(minor, fx, 10000) : 0;
    return toInt(minor);
  }

  /* ── 0) 입력 정리 ─────────────────────────────────────────── */
  function sanitizeBase(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var preset = presetOf(raw.preset);
    var fxRaw = toNum(raw.fx);
    return {
      preset: preset.id,
      market: preset.market,
      qty: Math.max(0, toNum(raw.qty)),
      avg: Math.max(0, toNum(raw.avg)),
      price: Math.max(0, toNum(raw.price)),
      fx: preset.market === 'us' ? (fxRaw > 0 ? fxRaw : RULES.defaultFx) : 0
    };
  }

  /* ── 1) 보유 현황 ─────────────────────────────────────────── */
  function position(input) {
    var b = sanitizeBase(input);
    var preset = presetOf(b.preset);
    var market = b.market;
    var errors = [];

    var q = qtyE4(b.qty);
    var avgM = priceMinor(market, b.avg);
    var pxM = priceMinor(market, b.price);
    var fx = market === 'us' ? fxH(b.fx) : 0;
    var feeE5 = rateE5(preset.feePct);
    var taxE5 = rateE5(preset.taxPct);

    if (!(q > 0)) errors.push('보유 수량을 입력하세요');
    if (!(avgM > 0)) errors.push('평균단가를 입력하세요');
    if (!(pxM > 0)) errors.push('현재가를 입력하세요');
    if (market === 'us' && !(fx > 0)) errors.push('환율(원/달러)을 입력하세요');
    if (market === 'us' && fx > 1000000) errors.push('환율이 너무 큽니다(원/달러)');

    var costM = mulDivRound(avgM, q, 10000);   // 매입원금 = 평단 × 수량
    var valueM = mulDivRound(pxM, q, 10000);   // 평가금액 = 현재가 × 수량
    var pnlM = valueM - costM;
    var returnBp = costM > 0 ? mulDivRound(pnlM, 10000, costM) : 0;
    var breakevenUpBp = pxM > 0 ? mulDivRound(avgM - pxM, 10000, pxM) : null;
    // 실질 본전가: P × (1 − 매도 수수료 − 거래세) = 평단 → P = 평단 ÷ (1 − 요율 합)
    var keep = 100000 - feeE5 - taxE5;
    var netBeM = keep > 0 ? mulDivCeil(avgM, 100000, keep) : 0;
    var netBeUpBp = pxM > 0 ? mulDivRound(netBeM - pxM, 10000, pxM) : null;

    return {
      ok: errors.length === 0,
      errors: errors,
      preset: preset.id,
      market: market,
      label: preset.label,
      feeE5: feeE5,
      taxE5: taxE5,
      fxH: fx,
      qtyE4: q,
      qty: q / 10000,
      avgMinor: avgM,
      priceMinor: pxM,
      costMinor: costM,
      valueMinor: valueM,
      pnlMinor: pnlM,
      returnBp: returnBp,
      breakevenUpBp: breakevenUpBp,     // 0.01% 단위, 음수면 이미 수익권
      netBreakevenMinor: netBeM,        // 수수료·거래세 반영 실질 본전가 (주당)
      netBreakevenUpBp: netBeUpBp,
      underwater: avgM > pxM,
      costKrw: krwOf(market, costM, fx),
      valueKrw: krwOf(market, valueM, fx),
      pnlKrw: krwOf(market, pnlM, fx),
      avgKrw: krwOf(market, avgM, fx),          // 주당 평단(원 환산)
      priceKrw: krwOf(market, pxM, fx),
      netBreakevenKrw: krwOf(market, netBeM, fx)
    };
  }

  /* ── 2) 물타기 시뮬레이터 ─────────────────────────────────── */
  function water(base, opts) {
    opts = opts && typeof opts === 'object' ? opts : {};
    var pos = position(base);
    var errors = pos.errors.slice();
    var market = pos.market;
    var mode = opts.mode === 'qty' ? 'qty' : 'cash';
    var feeE5 = pos.feeE5, taxE5 = pos.taxE5, fx = pos.fxH;

    var addGrossM = 0, addQtyE4 = 0, buyFeeM = 0;
    if (pos.ok) {
      if (mode === 'cash') {
        addGrossM = amountMinor(market, opts.addCash);
        if (!(addGrossM > 0)) {
          errors.push('추가 투입금을 입력하세요');
        } else {
          addQtyE4 = mulDivFloor(addGrossM, 10000, pos.priceMinor);
          if (!(addQtyE4 > 0)) errors.push('추가 투입금이 현재가보다 작아 살 수 있는 수량이 없습니다');
        }
      } else {
        addQtyE4 = qtyE4(opts.addQty);
        if (!(addQtyE4 > 0)) {
          errors.push('추가 수량을 입력하세요');
        } else {
          addGrossM = mulDivRound(addQtyE4, pos.priceMinor, 10000);
        }
      }
      buyFeeM = mulDivFloor(addGrossM, feeE5, 100000);
    }

    var ok = errors.length === 0;
    var newQtyE4 = pos.qtyE4 + addQtyE4;
    var addedTotalM = addGrossM + buyFeeM;               // 추가로 들어간 돈(수수료 포함)
    var newCostM = pos.costMinor + addedTotalM;          // 물타기 후 총 투입금
    var newAvgM = (ok && newQtyE4 > 0) ? mulDivRound(newCostM, 10000, newQtyE4) : 0;
    var avgCutM = pos.avgMinor - newAvgM;
    var avgCutBp = (ok && pos.avgMinor > 0) ? mulDivRound(avgCutM, 10000, pos.avgMinor) : 0;
    var newUpBp = (ok && pos.priceMinor > 0) ? mulDivRound(newAvgM - pos.priceMinor, 10000, pos.priceMinor) : null;
    var keep = 100000 - feeE5 - taxE5;
    var newNetBeM = (ok && keep > 0) ? mulDivCeil(newAvgM, 100000, keep) : 0;
    var newNetUpBp = (ok && pos.priceMinor > 0) ? mulDivRound(newNetBeM - pos.priceMinor, 10000, pos.priceMinor) : null;

    // 기존 평단가(본전) 도달 시 — 물타기 후 / 물타기 전
    function atPrice(pxM, qtyE4v, costM) {
      var gross = mulDivRound(pxM, qtyE4v, 10000);
      var fee = mulDivFloor(gross, feeE5, 100000);
      var tax = mulDivFloor(gross, taxE5, 100000);
      var net = gross - fee - tax;
      var pnl = net - costM;
      return {
        grossMinor: gross, feeMinor: fee, taxMinor: tax, netMinor: net,
        pnlMinor: pnl,
        pnlBp: costM > 0 ? mulDivRound(pnl, 10000, costM) : 0,
        upBp: pos.priceMinor > 0 ? mulDivRound(pxM - pos.priceMinor, 10000, pos.priceMinor) : null
      };
    }
    var atOldAvg = ok ? atPrice(pos.avgMinor, newQtyE4, newCostM) : null;
    var atOldAvgBefore = ok ? atPrice(pos.avgMinor, pos.qtyE4, pos.costMinor) : null;
    var targetM = priceMinor(market, opts.target);
    var atTarget = (ok && targetM > 0) ? atPrice(targetM, newQtyE4, newCostM) : null;
    var atTargetBefore = (ok && targetM > 0) ? atPrice(targetM, pos.qtyE4, pos.costMinor) : null;
    var targetMktValueM = (ok && targetM > 0) ? mulDivRound(targetM, newQtyE4, 10000) : 0;

    return {
      ok: ok,
      errors: errors,
      mode: mode,
      market: market,
      preset: pos.preset,
      fxH: fx,
      feeE5: feeE5,
      taxE5: taxE5,
      // 전
      qtyE4: pos.qtyE4,
      qty: pos.qtyE4 / 10000,
      avgMinor: pos.avgMinor,
      priceMinor: pos.priceMinor,
      costMinor: pos.costMinor,
      valueMinor: pos.valueMinor,
      pnlMinor: pos.pnlMinor,
      returnBp: pos.returnBp,
      breakevenUpBp: pos.breakevenUpBp,
      netBreakevenUpBp: pos.netBreakevenUpBp,
      // 추가 매수
      addQtyE4: addQtyE4,
      addQty: addQtyE4 / 10000,
      addGrossMinor: addGrossM,
      buyFeeMinor: buyFeeM,
      addedTotalMinor: addedTotalM,
      // 후
      newQtyE4: newQtyE4,
      newQty: newQtyE4 / 10000,
      newCostMinor: newCostM,
      newAvgMinor: newAvgM,
      avgCutMinor: avgCutM,
      avgCutBp: avgCutBp,
      newBreakevenUpBp: newUpBp,
      newNetBreakevenMinor: newNetBeM,
      newNetBreakevenUpBp: newNetUpBp,
      upSavedBp: (newUpBp != null && pos.breakevenUpBp != null) ? pos.breakevenUpBp - newUpBp : null,
      atOldAvg: atOldAvg,
      atOldAvgBefore: atOldAvgBefore,
      targetMinor: targetM,
      targetMktValueMinor: targetMktValueM,
      atTarget: atTarget,
      atTargetBefore: atTargetBefore,
      // 원 환산(해외)
      addedTotalKrw: krwOf(market, addedTotalM, fx),
      newCostKrw: krwOf(market, newCostM, fx),
      newAvgKrw: krwOf(market, newAvgM, fx),
      newNetBreakevenKrw: krwOf(market, newNetBeM, fx),
      atOldAvgPnlKrw: atOldAvg ? krwOf(market, atOldAvg.pnlMinor, fx) : 0,
      atTargetPnlKrw: atTarget ? krwOf(market, atTarget.pnlMinor, fx) : 0,
      atTargetPnlBeforeKrw: atTargetBefore ? krwOf(market, atTargetBefore.pnlMinor, fx) : 0
    };
  }

  /* ── 3) 분할 물타기 3단계 ─────────────────────────────────── */
  function ladder(base, opts) {
    opts = opts && typeof opts === 'object' ? opts : {};
    var pos = position(base);
    var errors = pos.errors.slice();
    var market = pos.market;
    var feeE5 = pos.feeE5, taxE5 = pos.taxE5, fx = pos.fxH;
    var prices = Array.isArray(opts.prices) ? opts.prices : [];
    var amounts = Array.isArray(opts.amounts) ? opts.amounts : [];

    var rows = [];
    var cumQty = pos.qtyE4;
    var cumCost = pos.costMinor;

    rows.push({
      step: 0,
      priceMinor: pos.priceMinor,
      amountMinor: 0,
      buyQtyE4: 0,
      buyFeeMinor: 0,
      cumQtyE4: cumQty,
      cumCostMinor: cumCost,
      avgMinor: pos.avgMinor,
      upBp: pos.breakevenUpBp,
      pnlMinor: pos.pnlMinor,
      pnlBp: pos.returnBp,
      dropBp: 0
    });

    for (var i = 0; i < 3; i++) {
      var pxM = priceMinor(market, prices[i]);
      var amtM = amountMinor(market, amounts[i]);
      var buyQty = 0, feeM = 0;
      if (pos.ok) {
        if (!(pxM > 0)) errors.push((i + 1) + '단계 가격을 입력하세요');
        if (!(amtM > 0)) errors.push((i + 1) + '단계 투입금을 입력하세요');
      }
      if (pos.ok && pxM > 0 && amtM > 0) {
        buyQty = mulDivFloor(amtM, 10000, pxM);
        feeM = mulDivFloor(amtM, feeE5, 100000);
        if (!(buyQty > 0)) {
          errors.push((i + 1) + '단계 투입금이 가격보다 작아 1주도 살 수 없습니다');
        } else {
          cumQty += buyQty;
          cumCost += amtM + feeM;
        }
      }
      var avgM = cumQty > 0 ? mulDivRound(cumCost, 10000, cumQty) : 0;
      var valM = mulDivRound(pxM, cumQty, 10000);
      var pnlM = valM - cumCost;
      rows.push({
        step: i + 1,
        priceMinor: pxM,
        amountMinor: amtM,
        buyQtyE4: buyQty,
        buyFeeMinor: feeM,
        cumQtyE4: cumQty,
        cumCostMinor: cumCost,
        avgMinor: avgM,
        upBp: pxM > 0 ? mulDivRound(avgM - pxM, 10000, pxM) : null,
        pnlMinor: pnlM,
        pnlBp: cumCost > 0 ? mulDivRound(pnlM, 10000, cumCost) : 0,
        dropBp: pos.priceMinor > 0 ? mulDivRound(pxM - pos.priceMinor, 10000, pos.priceMinor) : null
      });
    }

    var ok = errors.length === 0;
    var last = rows[rows.length - 1];
    return {
      ok: ok,
      errors: errors,
      market: market,
      preset: pos.preset,
      fxH: fx,
      feeE5: feeE5,
      taxE5: taxE5,
      base: pos,
      rows: rows,
      finalAvgMinor: last.avgMinor,
      finalAvgKrw: krwOf(market, last.avgMinor, fx),
      finalUpBp: last.upBp,
      finalPnlMinor: last.pnlMinor,
      finalPnlKrw: krwOf(market, last.pnlMinor, fx),
      finalCumQtyE4: last.cumQtyE4,
      finalCumCostMinor: last.cumCostMinor,
      finalCumCostKrw: krwOf(market, last.cumCostMinor, fx),
      totalAddedMinor: last.cumCostMinor - pos.costMinor,
      totalAddedKrw: krwOf(market, last.cumCostMinor - pos.costMinor, fx),
      upSavedBp: (last.upBp != null && pos.breakevenUpBp != null) ? pos.breakevenUpBp - last.upBp : null
    };
  }

  /* ── 4) 손절·갈아타기 비교 ────────────────────────────────── */
  function switchSim(base, opts) {
    opts = opts && typeof opts === 'object' ? opts : {};
    var pos = position(base);
    var errors = pos.errors.slice();
    var market = pos.market;
    var feeE5 = pos.feeE5, taxE5 = pos.taxE5, fx = pos.fxH;

    var sellGrossM = pos.valueMinor;
    var sellFeeM = mulDivFloor(sellGrossM, feeE5, 100000);
    var sellTaxM = mulDivFloor(sellGrossM, taxE5, 100000);
    var netProceedsM = sellGrossM - sellFeeM - sellTaxM;
    var lossM = Math.max(0, pos.costMinor - netProceedsM);           // 확정 손실(매입원금 − 매도 실수령)
    var lossBp = pos.costMinor > 0 ? mulDivRound(lossM, 10000, pos.costMinor) : 0;

    var reinvestRaw = toNum(opts.reinvest);
    var reinvestM = reinvestRaw > 0 ? amountMinor(market, reinvestRaw) : netProceedsM;
    if (pos.ok && !(reinvestM > 0)) errors.push('재투입 금액을 입력하세요');

    var requiredBp = (lossM > 0 && reinvestM > 0) ? mulDivRound(lossM, 10000, reinvestM) : 0;
    var holdUpBp = pos.breakevenUpBp;
    var holdNetUpBp = pos.netBreakevenUpBp;
    var diffBp = (holdUpBp != null && lossM > 0) ? requiredBp - holdUpBp : 0;   // +면 갈아타기가 더 어렵다

    var ok = errors.length === 0;
    return {
      ok: ok,
      errors: errors,
      market: market,
      preset: pos.preset,
      fxH: fx,
      sellGrossMinor: sellGrossM,
      sellFeeMinor: sellFeeM,
      sellTaxMinor: sellTaxM,
      netProceedsMinor: netProceedsM,
      lossMinor: lossM,
      lossBp: lossBp,
      reinvestMinor: reinvestM,
      requiredBp: requiredBp,
      holdUpBp: holdUpBp,
      holdNetUpBp: holdNetUpBp,
      diffBp: diffBp,
      isLoss: lossM > 0,
      lossKrw: krwOf(market, lossM, fx),
      netProceedsKrw: krwOf(market, netProceedsM, fx),
      reinvestKrw: krwOf(market, reinvestM, fx),
      sellFeeKrw: krwOf(market, sellFeeM, fx),
      sellTaxKrw: krwOf(market, sellTaxM, fx)
    };
  }

  /* ── 5) 예시·백업 ─────────────────────────────────────────── */
  function sampleState() {
    return {
      v: 1,
      pos: { preset: 'kospi', qty: '120', avg: '72000', price: '58400', fx: '1450' },
      water: { mode: 'cash', addCash: '1000000', addQty: '20', target: '65000' },
      ladder: {
        prices: ['52560', '46720', '40880'],
        amounts: ['1000000', '1000000', '1000000']
      },
      sw: { reinvest: '' },
      savedAt: 0
    };
  }

  function toBackup(state) {
    state = state && typeof state === 'object' ? state : {};
    return {
      app: 'stock-avg',
      v: 1,
      savedAt: state.savedAt || 0,
      pos: state.pos || {},
      water: state.water || {},
      ladder: state.ladder || {},
      sw: state.sw || {}
    };
  }

  function strNum(v) {
    if (v === '' || v == null) return '';
    var n = Number(v);
    if (!isFinite(n) || n < 0) return '';
    return String(n);
  }

  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text || '')); }
    catch (e) { return { ok: false, error: 'JSON 파일을 읽지 못했습니다', data: null }; }
    if (!data || typeof data !== 'object' || data.app !== 'stock-avg' || !data.pos || typeof data.pos !== 'object') {
      return { ok: false, error: '물타기 계산기 백업 파일이 아닙니다(app: stock-avg)', data: null };
    }
    var preset = presetOf(data.pos.preset);
    var w = data.water && typeof data.water === 'object' ? data.water : {};
    var l = data.ladder && typeof data.ladder === 'object' ? data.ladder : {};
    var s = data.sw && typeof data.sw === 'object' ? data.sw : {};
    var lp = Array.isArray(l.prices) ? l.prices : [];
    var la = Array.isArray(l.amounts) ? l.amounts : [];
    var fx = strNum(data.pos.fx);
    var clean = {
      v: 1,
      pos: {
        preset: preset.id,
        qty: strNum(data.pos.qty),
        avg: strNum(data.pos.avg),
        price: strNum(data.pos.price),
        fx: fx !== '' ? fx : String(RULES.defaultFx)
      },
      water: {
        mode: w.mode === 'qty' ? 'qty' : 'cash',
        addCash: strNum(w.addCash),
        addQty: strNum(w.addQty),
        target: strNum(w.target)
      },
      ladder: {
        prices: [strNum(lp[0]), strNum(lp[1]), strNum(lp[2])],
        amounts: [strNum(la[0]), strNum(la[1]), strNum(la[2])]
      },
      sw: { reinvest: strNum(s.reinvest) },
      savedAt: 0
    };
    return { ok: true, error: '', data: clean };
  }

  /* ── 표시 도우미 ─────────────────────────────────────────── */
  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }
  function fmtKrw(n) {
    return fmtInt(n) + '원';
  }
  function fmtSignedKrw(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + fmtInt(v) + '원';
  }
  function fmtBp(bp, digits) {
    if (bp == null) return '—';
    var d = digits == null ? 2 : digits;
    var v = Math.round(bp) / 100;
    var s = Math.abs(v).toFixed(d);
    return (v < 0 ? '-' : '') + s + '%';
  }
  function fmtSignedBp(bp, digits) {
    if (bp == null) return '—';
    var d = digits == null ? 2 : digits;
    var r = Math.round(bp);
    return (r > 0 ? '+' : r < 0 ? '-' : '') + (Math.abs(r) / 100).toFixed(d) + '%';
  }
  function fmtQty(q) {
    if (!isFinite(q)) return '0';
    return String(Math.round(q * 10000) / 10000);
  }
  function fmtPx(market, v) {
    if (!isFinite(v)) return '0';
    if (market === 'us') {
      var c = Math.round(v * 100) / 100;
      return '$' + c.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return fmtInt(Math.round(v)) + '원';
  }

  var api = {
    RULES: RULES,
    presetOf: presetOf,
    toNum: toNum,
    toInt: toInt,
    divFloor: divFloor,
    mulDivRound: mulDivRound,
    mulDivFloor: mulDivFloor,
    mulDivCeil: mulDivCeil,
    priceMinor: priceMinor,
    amountMinor: amountMinor,
    qtyE4: qtyE4,
    rateE5: rateE5,
    fxH: fxH,
    krwOf: krwOf,
    sanitizeBase: sanitizeBase,
    position: position,
    water: water,
    ladder: ladder,
    switchSim: switchSim,
    sampleState: sampleState,
    toBackup: toBackup,
    parseBackup: parseBackup,
    fmtInt: fmtInt,
    fmtKrw: fmtKrw,
    fmtSignedKrw: fmtSignedKrw,
    fmtBp: fmtBp,
    fmtSignedBp: fmtSignedBp,
    fmtQty: fmtQty,
    fmtPx: fmtPx
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.StockAvg = api;
})(typeof window !== 'undefined' ? window : globalThis);
