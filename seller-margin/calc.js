/*!
 * calc.js — 마진율·오픈마켓 순수익 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.SellerMarginCalc 로 노출합니다.
 *
 * 모델 (화면 고지와 동일)
 *  - 판매가·배송비·광고비·매입원가는 모두 고객이 실제로 내고 내가 실제로 내는
 *    '부가세 포함 금액'으로 봅니다(매입원가만 포함/별도 선택).
 *  - 마켓 수수료는 정산에서 실제로 빠지는 비율(부가세 포함 실효 요율)을 씁니다.
 *      예) 쿠팡 생활용품 7.8%(부가세 별도) → 8.58%, 스마트스토어 영세 4.95%,
 *          지마켓·옥션 생활용품 13%(부가세 별도) → 14.3%, 자사몰 PG 3.4%(별도) → 3.74%
 *  - 부가세
 *      · 일반과세자: 매출세액 = 판매가 ÷ 11. 매입세액 = 매입원가 부가세 + 수수료·물류·광고의
 *        부가세(세금계산서 수취 가정). 납부세액 = 매출세액 − 매입세액(0 미만은 0).
 *      · 간이과세자: 매출세액 = 공급대가 × 업종별 부가율 × 10%
 *        (소매 4% · 음식·숙박 3% · 제조 2% · 서비스 1.5%, 부가세법 시행령 제110조).
 *        매입세액은 세금계산서 수취분만 공제되는데, 여기서는 일반과세자와 같은 방식으로 뺍니다.
 *  - 순수익 = 판매가 − 수수료 − 매입원가(부가세 포함) − 배송·포장비 − 광고비 − 납부 부가세
 *  - 마진율 = 순수익 ÷ 판매가 × 100
 *  - 손익분기 판매가 = 순수익이 0이 되는 판매가, 목표 판매가 = 지정한 마진율이 되는 판매가.
 *    둘 다 같은 계산식을 판매가에 대해 이분 탐색으로 풀어 구합니다.
 *  - 목표 월 순수익에 필요한 일일 판매량 = 목표액 ÷ (개당 순수익 × 영업일수), 올림.
 *
 * 단순화한 부분
 *  - 쿠팡 서비스이용료(월 매출 100만원 이상 55,000원), 지마켓·옥션 서버이용료,
 *    반품·교환 비용, 쿠폰·할인 부담, 결제 정산일, 카테고리별 세부 요율은 넣지 않았습니다.
 *  - 무료배송이면 배송비는 판매가에 이미 들어 있으므로 '내가 부담하는 금액'을 비용으로 봅니다.
 *  - 유료배송(고객 부담)이면 배송비를 판매가에서 빼고 계산하거나 배송비 칸을 0으로 두세요.
 *  - 부가세는 건당으로 계산해 월 판매량을 곱합니다. 실제로는 신고 기간 단위로 합산합니다.
 *  - 원 단위 반올림으로 실제 정산서와 몇 원 차이가 날 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RATE = {
    vat: 10,                       // 부가세율
    vatDiv: 1.1,                   // 부가세 포함 금액 ÷ 1.1 = 공급가액
    simpleBase: {                  // 간이과세자 업종별 부가율(%)
      retail: 4,                   // 소매업
      food: 3,                     // 음식점·숙박업
      manufacturing: 2,            // 제조업·건설·운송·통신
      service: 1.5                 // 그 밖의 서비스업
    },
    simpleVat: 0.1,                // 부가율 × 10% = 납부세액
    simplePayThreshold: 48000000,  // 간이과세자 납부세액 기준(연 매출 4,800만원)
    simpleTypeLimit: 104000000,    // 간이과세자 과세유형 기준(연 매출 1억 400만원)
    coupangServiceFee: 55000,      // 쿠팡 서비스이용료(월, 부가세 포함)
    coupangServiceFeeMin: 1000000, // 위 이용료가 붙는 월 매출 기준
    googleAdRoas: 400              // 참고용 ROAS 예시(%)
  };

  /**
   * 마켓 프리셋.
   *  fee            : 정산에서 빠지는 실효 수수료율(%, 부가세 포함)
   *  feeVatIncluded : 요율 표기 기준 안내
   *  logisticsFixed : 물류비를 플랫폼이 가져가는 경우의 건당 물류비(원) — 비교 표에서 사용
   *  note           : 화면에 그대로 보여 줄 설명
   */
  var PRESETS = [
    {
      key: 'smartstore',
      name: '스마트스토어',
      short: '스마트스토어',
      fee: 4.95,
      note: '네이버페이 주문관리 1.947%(영세·부가세 포함) + 판매수수료 2.73%(부가세 별도 → 정산 3%) = 4.95%. 네이버 유입 기준이고, 판매자 마케팅 링크로 들어온 주문은 2.95% 정도로 낮아집니다.',
      tag: '영세·네이버 유입'
    },
    {
      key: 'coupang',
      name: '쿠팡 아이템위너',
      short: '쿠팡 판매자배송',
      fee: 8.58,
      note: '판매수수료는 카테고리별 4~10.9%(부가세 별도). 생활용품 7.8%를 부가세 포함으로 바꾸면 8.58%입니다. 결제수수료는 따로 없고, 월 매출 100만원이 넘으면 서비스이용료 55,000원이 붙습니다.',
      tag: '생활용품 7.8%'
    },
    {
      key: 'rocketgrowth',
      name: '쿠팡 로켓그로스',
      short: '로켓그로스',
      fee: 8.58,
      logisticsFixed: 2200,
      note: '판매수수료는 아이템위너와 같고, 여기에 입출고비(소형 650원~)와 배송비(소형 1,550원~)가 따로 붙습니다. 소형 기준 2,200원을 물류비로 잡았습니다. 보관·반품비는 넣지 않았습니다.',
      tag: '수수료 + 물류비'
    },
    {
      key: 'esm',
      name: '지마켓·옥션',
      short: '지마켓·옥션',
      fee: 14.3,
      note: 'ESM Plus 서비스이용료는 카테고리별 6.5~13%. 공식 안내에 부가세 표기가 없어 부가세 별도로 보고 생활용품 13%를 14.3%로 계산했습니다. 정산서에 13%로 찍히면 수수료율을 13으로 고치세요. 유료배송이면 고객이 낸 배송비에 3.3%가 더 붙습니다.',
      tag: '생활용품 13%(별도 가정)'
    },
    {
      key: 'own',
      name: '자사몰(PG)',
      short: '자사몰',
      fee: 3.74,
      note: '판매수수료는 없고 결제대행(PG) 수수료만 냅니다. 카드 3.4%(부가세 별도)를 포함하면 3.74%입니다. 대신 손님을 직접 데려와야 하고 광고비·제작비가 따로 듭니다.',
      tag: 'PG 카드 3.4%'
    },
    {
      key: 'custom',
      name: '직접 입력',
      short: '직접 입력',
      fee: null,
      note: '정산서에 찍힌 실제 수수료율을 넣으세요. 요율 표기가 부가세 별도라면 1.1을 곱한 값을 넣어야 정확합니다.',
      tag: '내 계약 기준'
    }
  ];

  var LIMITS = {
    salePrice: 100000000,   // 판매가 1억
    cost: 100000000,        // 매입원가 1억
    shipCost: 10000000,     // 배송비 1,000만
    packCost: 1000000,      // 포장비 100만
    adPerUnit: 10000000,    // 건당 광고비 1,000만
    roas: 5000,             // ROAS 5,000%
    feePct: 60,             // 수수료율 60%
    targetMargin: 95,       // 목표 마진율 95%
    targetProfit: 1000000000, // 목표 월 순수익 10억
    dailyUnits: 100000      // 하루 판매량 10만 개
  };

  var DEFAULTS = {
    preset: 'smartstore',
    feePct: 4.95,
    salePrice: 29900,
    cost: 12000,
    costVatMode: 'included',
    vatCredit: true,
    shipCost: 3000,
    packCost: 300,
    adMode: 'perUnit',
    adPerUnit: 0,
    roas: 400,
    taxType: 'general',
    simpleSector: 'retail',
    targetMargin: 20,
    targetProfit: 3000000,
    dailyUnits: 10,
    days: 30
  };

  var FEE_PRESET = {};
  var i;
  for (i = 0; i < PRESETS.length; i++) FEE_PRESET[PRESETS[i].key] = PRESETS[i];

  var SECTOR_LABEL = {
    retail: '소매업 4%',
    food: '음식·숙박 3%',
    manufacturing: '제조·건설 2%',
    service: '서비스 1.5%'
  };

  /* ── 공통 ─────────────────────────────────────────────────── */
  function num(v, fallback, min, max) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    if (!isFinite(n)) n = fallback;
    return Math.min(max, Math.max(min, n));
  }

  function money(v) { return Math.round(v || 0); }

  function presetOf(key) { return FEE_PRESET[key] || null; }

  function normalize(input) {
    var o = input && typeof input === 'object' ? input : {};
    var preset = FEE_PRESET[o.preset] ? o.preset : DEFAULTS.preset;
    var p = FEE_PRESET[preset];
    var feeDefault = (p && p.fee !== null && p.fee !== undefined) ? p.fee : DEFAULTS.feePct;
    return {
      preset: preset,
      feePct: num(o.feePct, feeDefault, 0, LIMITS.feePct),
      salePrice: Math.round(num(o.salePrice, DEFAULTS.salePrice, 0, LIMITS.salePrice)),
      cost: Math.round(num(o.cost, DEFAULTS.cost, 0, LIMITS.cost)),
      costVatMode: o.costVatMode === 'excluded' ? 'excluded' : 'included',
      vatCredit: o.vatCredit === undefined ? DEFAULTS.vatCredit : !!o.vatCredit,
      shipCost: Math.round(num(o.shipCost, DEFAULTS.shipCost, 0, LIMITS.shipCost)),
      packCost: Math.round(num(o.packCost, DEFAULTS.packCost, 0, LIMITS.packCost)),
      adMode: o.adMode === 'roas' ? 'roas' : 'perUnit',
      adPerUnit: Math.round(num(o.adPerUnit, DEFAULTS.adPerUnit, 0, LIMITS.adPerUnit)),
      roas: num(o.roas, DEFAULTS.roas, 1, LIMITS.roas),
      taxType: o.taxType === 'simple' ? 'simple' : 'general',
      simpleSector: RATE.simpleBase[o.simpleSector] ? o.simpleSector : DEFAULTS.simpleSector,
      targetMargin: num(o.targetMargin, DEFAULTS.targetMargin, 0, LIMITS.targetMargin),
      targetProfit: num(o.targetProfit, DEFAULTS.targetProfit, 0, LIMITS.targetProfit),
      dailyUnits: Math.round(num(o.dailyUnits, DEFAULTS.dailyUnits, 0, LIMITS.dailyUnits)),
      days: Math.round(num(o.days, DEFAULTS.days, 1, 31))
    };
  }

  /** 건당 광고비. ROAS 모드면 판매가 ÷ (ROAS/100) */
  function adCost(o, salePrice) {
    var sale = salePrice === undefined ? o.salePrice : salePrice;
    if (o.adMode === 'roas') {
      var roas = o.roas > 0 ? o.roas : 1;
      return sale * 100 / roas;
    }
    return o.adPerUnit;
  }

  /* ── 건당 손익 ────────────────────────────────────────────── */
  /**
   * @param {object} input  입력값
   * @param {object} [ov]   {fee: 수수료율(%), logistics: 물류비(원), ad: 광고비(원)}
   *                        마켓 비교·가격 역산에서 값을 바꿔 넣을 때 씁니다.
   */
  function unitEconomics(input, ov) {
    var o = normalize(input);
    var v = ov || {};
    var sale = o.salePrice;
    var feePct = v.fee === null || v.fee === undefined ? o.feePct : v.fee;
    var fee = sale * feePct / 100;

    var costCash = o.costVatMode === 'included' ? o.cost : o.cost * RATE.vatDiv;
    var costSupply = o.costVatMode === 'included' ? o.cost / RATE.vatDiv : o.cost;
    var costVat = costCash - costSupply;

    var logistics = v.logistics === null || v.logistics === undefined
      ? o.shipCost + o.packCost : v.logistics;
    var ad = v.ad === null || v.ad === undefined ? adCost(o) : v.ad;

    var saleSupply = sale / RATE.vatDiv;
    var saleVat = sale - saleSupply;                 // 일반과세자 매출세액
    var feeVat = fee - fee / RATE.vatDiv;
    var logVat = logistics - logistics / RATE.vatDiv;
    var adVat = ad - ad / RATE.vatDiv;

    var simpleBasePct = RATE.simpleBase[o.simpleSector];
    var salesVat = o.taxType === 'general'
      ? saleVat
      : sale * (simpleBasePct / 100) * RATE.simpleVat;   // 간이과세자: 공급대가 × 부가율 × 10%

    var inputVat = o.vatCredit ? (costVat + feeVat + logVat + adVat) : 0;
    var vatDue = Math.max(0, salesVat - inputVat);

    var net = sale - fee - costCash - logistics - ad - vatDue;
    var marginPct = sale > 0 ? net / sale * 100 : 0;

    return {
      input: o,
      preset: o.preset,
      feePct: feePct,
      salePrice: sale,
      saleSupply: saleSupply,
      saleVat: saleVat,
      salesVat: salesVat,
      simpleBasePct: o.taxType === 'simple' ? simpleBasePct : 0,
      fee: fee,
      feeSupply: fee - feeVat,
      feeVat: feeVat,
      costCash: costCash,
      costSupply: costSupply,
      costVat: costVat,
      ship: v.logistics === null || v.logistics === undefined ? o.shipCost : v.logistics,
      pack: v.logistics === null || v.logistics === undefined ? o.packCost : 0,
      logistics: logistics,
      logVat: logVat,
      ad: ad,
      adPct: sale > 0 ? ad / sale * 100 : 0,
      inputVat: inputVat,
      vatDue: vatDue,
      net: net,
      marginPct: marginPct,
      settlement: sale - fee,                     // 마켓에서 입금되는 금액(수수료 차감 후)
      costRatioPct: sale > 0 ? (costCash + logistics) / sale * 100 : 0,
      feeRatioPct: sale > 0 ? fee / sale * 100 : 0,
      vatRatioPct: sale > 0 ? vatDue / sale * 100 : 0
    };
  }

  /** 월 환산 — 일일 판매량 × 영업일수 */
  function monthly(input) {
    var r = unitEconomics(input);
    var o = r.input;
    var units = o.dailyUnits * o.days;
    return {
      result: r,
      units: units,
      sales: r.salePrice * units,
      fee: r.fee * units,
      cost: r.costCash * units,
      logistics: r.logistics * units,
      ad: r.ad * units,
      vatDue: r.vatDue * units,
      net: r.net * units,
      annualSales: r.salePrice * o.dailyUnits * o.days * 12,
      annualNet: r.net * units * 12
    };
  }

  /* ── 판매가 역산 ──────────────────────────────────────────── */
  /**
   * 지정한 마진율이 되는 판매가를 이분 탐색으로 구합니다.
   * 수수료율 + 부가세 몫이 (1 − 마진율)보다 크면 아무리 비싸게 팔아도 못 닿으므로 null.
   */
  function solvePrice(input, targetMarginPct) {
    var o = normalize(input);
    var target = num(targetMarginPct, o.targetMargin, 0, LIMITS.targetMargin) / 100;

    function gap(price) {
      var r = unitEconomics(Object.assign({}, o, { salePrice: price }));
      return r.net - price * target;
    }

    if (gap(LIMITS.salePrice) < 0) return null;
    var lo = 1;
    var hi = LIMITS.salePrice;
    if (gap(lo) >= 0) return 1;
    for (var k = 0; k < 80; k++) {
      var mid = (lo + hi) / 2;
      if (gap(mid) >= 0) hi = mid; else lo = mid;
    }
    return Math.ceil(hi);
  }

  function breakEvenPrice(input) { return solvePrice(input, 0); }
  function targetPrice(input, marginPct) { return solvePrice(input, marginPct); }

  /** 목표 마진을 아예 넘길 수 없는 수수료 구조인지 확인 */
  function marginCeiling(input) {
    var o = normalize(input);
    var r = unitEconomics(Object.assign({}, o, { salePrice: LIMITS.salePrice, cost: 0, shipCost: 0, packCost: 0, adPerUnit: 0, adMode: 'perUnit' }));
    return {
      marginPct: r.marginPct,
      price: LIMITS.salePrice
    };
  }

  /* ── 목표 월 순수익 → 일일 판매량 ─────────────────────────── */
  function requiredDailyUnits(input) {
    var r = unitEconomics(input);
    var o = r.input;
    if (r.net <= 0) {
      return { units: null, net: r.net, target: o.targetProfit, monthlyAtTarget: 0, reason: 'loss' };
    }
    var need = Math.ceil(o.targetProfit / (r.net * o.days));
    return {
      units: need,
      net: r.net,
      target: o.targetProfit,
      monthlyAtTarget: r.net * need * o.days,
      neededSales: r.salePrice * need * o.days,
      reason: null
    };
  }

  /* ── 마켓 비교 ────────────────────────────────────────────── */
  function compareMarkets(input) {
    var o = normalize(input);
    var rows = [];
    for (var k = 0; k < PRESETS.length; k++) {
      var p = PRESETS[k];
      if (p.fee === null) continue;
      var r = unitEconomics(o, {
        fee: p.fee,
        logistics: p.logisticsFixed === undefined ? null : p.logisticsFixed
      });
      rows.push({
        key: p.key,
        name: p.name,
        short: p.short,
        tag: p.tag,
        feePct: p.fee,
        fixedLogistics: p.logisticsFixed === undefined ? null : p.logisticsFixed,
        fee: r.fee,
        logistics: r.logistics,
        vatDue: r.vatDue,
        net: r.net,
        marginPct: r.marginPct,
        settlement: r.settlement
      });
    }
    // 직접 입력(현재 설정)도 한 줄 넣어 비교합니다.
    var cur = unitEconomics(o);
    rows.push({
      key: 'custom',
      name: '직접 입력(현재)',
      short: '현재 설정',
      tag: '내 계약 기준',
      feePct: o.feePct,
      fixedLogistics: null,
      fee: cur.fee,
      logistics: cur.logistics,
      vatDue: cur.vatDue,
      net: cur.net,
      marginPct: cur.marginPct,
      settlement: cur.settlement
    });

    var best = rows[0];
    for (var j = 1; j < rows.length; j++) if (rows[j].net > best.net) best = rows[j];

    return {
      input: o,
      rows: rows,
      best: best.key,
      spread: rows.reduce(function (m, r) { return Math.max(m, r.net); }, -Infinity) -
        rows.reduce(function (m, r) { return Math.min(m, r.net); }, Infinity)
    };
  }

  /* ── 판매가 구간별 마진 표 ────────────────────────────────── */
  function priceTable(input) {
    var o = normalize(input);
    var prices = [10000, 19900, 29900, 39900, 49900, 79900, 99900];
    return prices.map(function (price) {
      var r = unitEconomics(Object.assign({}, o, { salePrice: price }));
      return {
        price: price,
        net: r.net,
        marginPct: r.marginPct,
        vatDue: r.vatDue,
        isNow: price === o.salePrice
      };
    });
  }

  /* ── 안내 문구용 계산 ─────────────────────────────────────── */
  /** 이 상품을 이 조건으로 팔 때 연 매출 추정 — 간이과세자 기준 판단에 씁니다. */
  function annualSalesEstimate(input) {
    var o = normalize(input);
    return o.salePrice * o.dailyUnits * o.days * 12;
  }

  var api = {
    DATA_DATE: DATA_DATE,
    RATE: RATE,
    PRESETS: PRESETS,
    LIMITS: LIMITS,
    DEFAULTS: DEFAULTS,
    SECTOR_LABEL: SECTOR_LABEL,
    normalize: normalize,
    presetOf: presetOf,
    adCost: adCost,
    unitEconomics: unitEconomics,
    monthly: monthly,
    solvePrice: solvePrice,
    breakEvenPrice: breakEvenPrice,
    targetPrice: targetPrice,
    marginCeiling: marginCeiling,
    requiredDailyUnits: requiredDailyUnits,
    compareMarkets: compareMarkets,
    priceTable: priceTable,
    annualSalesEstimate: annualSalesEstimate,
    money: money
  };

  root.SellerMarginCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
