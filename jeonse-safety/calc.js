/*!
 * calc.js — 2026 전세보증금반환보증(HUG·HF·SGI) 한도·보증료 · 전세가율 위험도 계산 엔진
 * ------------------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.JeonseCalc 로 노출합니다.
 *
 * 근거 (2026-11-29 확인)
 *  - HUG 전세반환보증(옛 전세보증금반환보증) 상품개요
 *      · 보증한도 = 주택가격 × 담보인정비율(90%) − 선순위채권 등
 *      · 가입 조건: (전세보증금 + 선순위채권) ≤ 주택가격 × 90%
 *      · 선순위채권은 주택가액(주택가격 × 90%)의 60% 이내
 *      · 단독·다중·다가구는 다른 세입자 선순위 보증금을 더해 주택가액의 80% 이내
 *      · 보증금 상한 수도권 7억원·그 외 5억원 (월세는 전환율 6.5%로 환산)
 *      · 2026.10.30 신청분부터 보증한도 안에서 보증금 전액 보증(일부보증 폐지)
 *      · 보증료 = 보증금액 × 보증료율 × 계약기간(일) ÷ 365,
 *        요율 0.097~0.211%(2025.3.31 신청분부터) — 보증금 구간 × 주택유형 × 부채비율
 *      · 선순위채권이 주택가액의 50%를 넘으면 산출 보증료 10% 할증
 *  - HUG 주택가격 산정: 아파트는 KB·부동산원 시세가 먼저, 연립·다세대와 단독·다가구는
 *    공시가격(공동주택가격·개별단독주택가격) 140%가 먼저. 공시가격 기준일 때
 *    140% × 90% = 126% 가 사실상의 한도가 됩니다(‘공시가 126% 룰’).
 *  - HF 일반전세지킴보증: 주택가격 12억원 이하, 보증료율 LTV 70%↓ 0.04% /
 *    80%↓ 0.11% / 90%↓ 0.18% (2025.3.1 신규 신청분부터). HF 전세자금보증 이용자 전용.
 *  - SGI 전세금보장신용보험: 개인 기본요율 아파트 0.229%·기타 0.260%,
 *    LTV 50%↓ 30% 할인 / 60%↓ 20% 할인 / 80%↓ 기본 / 90%↓ 20% 할증,
 *    공시가격은 130%로 인정, 보증금 상한 아파트 없음·기타 10억원.
 *  - 전세가율 위험 구간(70% 주의·80% 위험)은 법적 기준이 아니라 통용되는 참고선입니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RULE = {
    hug: {
      ltv: 0.9,                    // 담보인정비율
      officialRatio: 1.4,          // 공시가격 → 주택가격
      depositCap: { capital: 700000000, local: 500000000 },
      seniorCapRatio: 0.6,         // 주택가액 대비 선순위채권 한도
      multiTotalRatio: 0.8,        // 단독·다가구: 선순위 + 다른 세입자 보증금
      feeHikeRatio: 0.5,           // 주택가액의 50% 초과 시
      feeHike: 1.1,
      discount: { none: 0, income: 0.6, family: 0.4, econtract: 0.03 },
      walseRate: 6.5               // 반전세 환산 전월세전환율(%)
    },
    hf: {
      ltv: 0.9,
      officialRatio: 1.4,
      priceCap: 1200000000,
      depositCap: { capital: 700000000, local: 500000000 },
      seniorCapRatio: 0.6,
      bands: [
        { max: 0.7, rate: 0.0004 },
        { max: 0.8, rate: 0.0011 },
        { max: 0.9, rate: 0.0018 }
      ]
    },
    sgi: {
      ltv: 0.9,
      officialRatio: 1.3,
      depositCap: { apt: Infinity, other: 1000000000 },
      base: { apt: 0.00229, other: 0.0026 },
      adj: [
        { max: 0.5, factor: 0.7 },
        { max: 0.6, factor: 0.8 },
        { max: 0.8, factor: 1.0 },
        { max: 0.9, factor: 1.2 }
      ]
    },
    risk: { warnRate: 70, dangerRate: 80, warnTotal: 80, dangerTotal: 90 }
  };

  /* HUG 연 보증료율표 — [보증금 구간][주택유형][부채비율 70%↓ / 80%↓ / 80%초과] */
  var HUG_FEE = [
    { max: 100000000, label: '1억원 이하', apt: [0.00097, 0.00117, 0.00137], other: [0.00111, 0.00142, 0.00172] },
    { max: 200000000, label: '1억 초과~2억원', apt: [0.00102, 0.00124, 0.00146], other: [0.00117, 0.00151, 0.00184] },
    { max: 500000000, label: '2억 초과~5억원', apt: [0.00107, 0.00131, 0.00154], other: [0.00124, 0.00161, 0.00197] },
    { max: Infinity, label: '5억원 초과', apt: [0.00113, 0.00138, 0.00164], other: [0.00132, 0.00172, 0.00211] }
  ];

  var TYPES = [
    { id: 'apt', label: '아파트', short: '아파트', apt: true, multi: false, officialLabel: '공시가격' },
    { id: 'villa', label: '빌라·다세대', short: '빌라', apt: false, multi: false, officialLabel: '공동주택 공시가격' },
    { id: 'officetel', label: '오피스텔', short: '오피스텔', apt: false, multi: false, officialLabel: '국세청 기준시가' },
    { id: 'house', label: '단독·다가구', short: '단독·다가구', apt: false, multi: true, officialLabel: '개별주택 공시가격' }
  ];

  var DISCOUNTS = [
    { id: 'none', label: '할인 없음', rate: 0 },
    { id: 'income', label: '기준소득 이하 60%', rate: 0.6 },
    { id: 'family', label: '신혼·다자녀 등 40%', rate: 0.4 },
    { id: 'econtract', label: '전자계약 3%', rate: 0.03 }
  ];

  var REGIONS = {
    capital: { id: 'capital', label: '수도권', cap: '7억원' },
    local: { id: 'local', label: '그 외 지역', cap: '5억원' }
  };

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(n) { return Math.round(n); }
  function pct(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return null;
    var d = digits === undefined ? 1 : digits;
    var f = Math.pow(10, d);
    return Math.round(v * f) / f;
  }

  function typeInfo(type) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === type) return TYPES[i];
    return TYPES[1];
  }
  function regionInfo(region) {
    return region === 'local' ? REGIONS.local : REGIONS.capital;
  }
  function discountInfo(id) {
    for (var i = 0; i < DISCOUNTS.length; i++) if (DISCOUNTS[i].id === id) return DISCOUNTS[i];
    return DISCOUNTS[0];
  }

  /* 반전세 월세를 전세보증금으로 환산 */
  function walseToDeposit(deposit, monthly, rate) {
    var r = num(rate, RULE.hug.walseRate);
    if (r <= 0) return Math.max(0, num(deposit, 0));
    return Math.max(0, num(deposit, 0)) + Math.max(0, num(monthly, 0)) * 12 / (r / 100);
  }

  /* ══════════════════════════════════════════════════════════
     1. 주택가격(HUG·HF·SGI가 인정하는 가격)
     ══════════════════════════════════════════════════════════ */

  /**
   * input = { type, priceMode:'market'|'official', market, official }
   * 반환 = { type, typeLabel, mode, market, official, ratio, hugPrice, hfPrice, sgiPrice, ratePrice }
   *  - hugPrice/hfPrice: 공시가격 × 140% (시세 기준이면 시세)
   *  - sgiPrice: 공시가격 × 130%
   *  - ratePrice: 전세가율 분모(시세 기준이면 시세, 공시 기준이면 HUG 인정가격)
   */
  function priceInfo(input) {
    input = input || {};
    var t = typeInfo(input.type);
    var mode = input.priceMode === 'official' ? 'official' : 'market';
    var market = Math.max(0, num(input.market, 0));
    var official = Math.max(0, num(input.official, 0));
    var hugPrice = mode === 'market' ? market : official * RULE.hug.officialRatio;
    var sgiPrice = mode === 'market' ? market : official * RULE.sgi.officialRatio;
    return {
      type: t.id,
      typeLabel: t.label,
      isApartment: !!t.apt,
      isMulti: !!t.multi,
      mode: mode,
      market: market,
      official: official,
      ratio: mode === 'market' ? 1 : RULE.hug.officialRatio,
      hugPrice: hugPrice,
      hfPrice: mode === 'market' ? market : official * RULE.hf.officialRatio,
      sgiPrice: sgiPrice,
      ratePrice: mode === 'market' ? market : hugPrice,
      /* 공시가격 기준일 때만 ‘126% 한도’ 숫자가 의미를 갖습니다 */
      official126: (mode === 'official' && official > 0) ? official * RULE.hug.officialRatio * RULE.hug.ltv : 0
    };
  }

  /* ══════════════════════════════════════════════════════════
     2. HUG 전세반환보증
     ══════════════════════════════════════════════════════════ */

  function hugDebtIndex(ratio) {
    if (ratio <= 0.7) return 0;
    if (ratio <= 0.8) return 1;
    return 2;
  }
  function hugFeeBand(deposit) {
    var d = Math.max(0, num(deposit, 0));
    for (var i = 0; i < HUG_FEE.length; i++) if (d <= HUG_FEE[i].max) return i;
    return HUG_FEE.length - 1;
  }

  /**
   * input = { type, priceMode, market, official, senior, otherDeposit, deposit, region }
   * 반환 = {
   *   price, houseValue, official126, senior, otherSenior, deposit,
   *   seniorCap, multiCap, limit, maxSafe, region, depositCap, shortfall, spare,
   *   debtRatio, feeRate, feeHiked, feeAnnual, feeTotal,
   *   checks[], eligible, reasons[]
   * }
   */
  function hug(input) {
    input = input || {};
    var p = priceInfo(input);
    var r = regionInfo(input.region);
    var senior = Math.max(0, num(input.senior, 0));
    var otherSenior = p.isMulti ? Math.max(0, num(input.otherDeposit, 0)) : 0;
    var deposit = Math.max(0, num(input.deposit, 0));
    var years = clamp(num(input.years, 2), 1, 3);

    var houseValue = p.hugPrice * RULE.hug.ltv;
    var depositCap = r === REGIONS.local ? RULE.hug.depositCap.local : RULE.hug.depositCap.capital;
    var seniorCap = houseValue * RULE.hug.seniorCapRatio;
    var multiCap = houseValue * RULE.hug.multiTotalRatio;
    var limit = Math.max(0, houseValue - senior);
    var maxSafe = Math.min(limit, depositCap);
    var shortfall = Math.max(0, deposit - limit);
    var debtRatio = houseValue > 0 ? (senior + deposit) / houseValue : 0;

    var checks = [];
    checks.push({
      id: 'cap',
      name: '보증금 상한',
      ok: deposit <= depositCap,
      note: r.label + ' ' + (depositCap / 100000000) + '억원 이하'
    });
    checks.push({
      id: 'limit',
      name: '보증한도(주택가액 90% − 선순위)',
      ok: deposit + senior <= houseValue + 0.5,
      note: limit >= deposit ? '한도 안에 들어옵니다' : '한도보다 ' + Math.round(shortfall / 10000) + '만원 초과'
    });
    checks.push({
      id: 'senior',
      name: '선순위채권 한도(주택가액 60%)',
      ok: senior <= seniorCap + 0.5,
      note: senior > seniorCap ? '근저당 ' + Math.round((senior - seniorCap) / 10000) + '만원 초과' : '기준 이내'
    });
    if (p.isMulti) {
      checks.push({
        id: 'multi',
        name: '다른 세입자 보증금 포함(주택가액 80%)',
        ok: senior + otherSenior <= multiCap + 0.5,
        note: senior + otherSenior > multiCap
          ? '선순위 합계가 ' + Math.round((senior + otherSenior - multiCap) / 10000) + '만원 초과'
          : '기준 이내'
      });
    }
    checks.push({
      id: 'input',
      name: '주택가격 입력',
      ok: p.hugPrice > 0,
      note: p.hugPrice > 0 ? (p.mode === 'official' ? '공시가격 × 140% 적용' : '시세 적용') : '시세나 공시가격을 입력하세요'
    });

    var reasons = checks.filter(function (c) { return !c.ok; });
    var eligible = reasons.length === 0 && deposit > 0;

    var band = HUG_FEE[hugFeeBand(deposit)];
    var dIdx = hugDebtIndex(debtRatio);
    var feeRate = p.isApartment ? band.apt[dIdx] : band.other[dIdx];
    var feeHiked = senior > houseValue * RULE.hug.feeHikeRatio;
    var feeAnnual = deposit * feeRate * (feeHiked ? RULE.hug.feeHike : 1);

    return {
      price: p.hugPrice,
      houseValue: houseValue,
      official126: p.official126,
      senior: senior,
      otherSenior: otherSenior,
      deposit: deposit,
      years: years,
      region: r.id,
      regionLabel: r.label,
      depositCap: depositCap,
      seniorCap: seniorCap,
      multiCap: p.isMulti ? multiCap : null,
      limit: limit,
      maxSafe: maxSafe,
      shortfall: shortfall,
      spare: Math.max(0, limit - deposit),
      debtRatio: debtRatio,
      feeBandLabel: band.label,
      feeRate: feeRate,
      feeHiked: feeHiked,
      feeAnnual: feeAnnual,
      feeTotal: feeAnnual * years,
      checks: checks,
      eligible: eligible,
      reasons: reasons,
      priceInfo: p
    };
  }

  /* HUG 보증료(할인·할증 반영) */
  function hugFee(input) {
    var h = hug(input);
    var d = discountInfo(input && input.discount);
    var econtract = !!(input && input.econtract);
    var base = h.feeTotal;
    var afterDiscount = base * (1 - d.rate);
    var afterContract = afterDiscount * (1 - (econtract ? RULE.hug.discount.econtract : 0));
    return {
      base: base,
      annual: h.feeAnnual,
      discount: d,
      econtract: econtract,
      saved: base - afterContract,
      payable: afterContract,
      rate: h.feeRate,
      hiked: h.feeHiked,
      eligible: h.eligible,
      detail: h
    };
  }

  /* ══════════════════════════════════════════════════════════
     3. HF 일반전세지킴보증 · SGI 전세금보장신용보험
     ══════════════════════════════════════════════════════════ */

  function hf(input) {
    input = input || {};
    var p = priceInfo(input);
    var r = regionInfo(input.region);
    var senior = Math.max(0, num(input.senior, 0));
    var deposit = Math.max(0, num(input.deposit, 0));
    var years = clamp(num(input.years, 2), 1, 3);
    var price = p.hfPrice;
    var houseValue = price * RULE.hf.ltv;
    var depositCap = r === REGIONS.local ? RULE.hf.depositCap.local : RULE.hf.depositCap.capital;
    var seniorCap = houseValue * RULE.hf.seniorCapRatio;
    var limit = Math.max(0, houseValue - senior);
    var ltv = price > 0 ? (senior + deposit) / price : 0;
    var rate = null;
    for (var i = 0; i < RULE.hf.bands.length; i++) {
      if (ltv <= RULE.hf.bands[i].max) { rate = RULE.hf.bands[i].rate; break; }
    }

    var checks = [];
    checks.push({ id: 'loan', name: 'HF 전세자금보증 이용', ok: !!(input && input.hfLoan), note: 'HF 보증부 전세대출을 쓴 경우에만 신청' });
    checks.push({ id: 'price', name: '주택가격 12억원 이하', ok: price > 0 && price <= RULE.hf.priceCap, note: price > RULE.hf.priceCap ? '12억원 초과' : '기준 이내' });
    checks.push({ id: 'cap', name: '보증금 상한', ok: deposit <= depositCap, note: r.label + ' ' + (depositCap / 100000000) + '억원 이하' });
    checks.push({ id: 'limit', name: '보증한도(주택가액 90% − 선순위)', ok: deposit + senior <= houseValue + 0.5, note: limit >= deposit ? '한도 안' : '한도 초과' });
    checks.push({ id: 'senior', name: '선순위채권 한도(주택가액 60%)', ok: senior <= seniorCap + 0.5, note: senior > seniorCap ? '기준 초과' : '기준 이내' });

    var reasons = checks.filter(function (c) { return !c.ok; });
    var eligible = reasons.length === 0 && deposit > 0;
    return {
      price: price,
      houseValue: houseValue,
      senior: senior,
      deposit: deposit,
      years: years,
      depositCap: depositCap,
      limit: limit,
      ltv: ltv,
      rate: rate,
      feeAnnual: rate === null ? null : deposit * rate,
      feeTotal: rate === null ? null : deposit * rate * years,
      checks: checks,
      reasons: reasons,
      eligible: eligible
    };
  }

  function sgi(input) {
    input = input || {};
    var p = priceInfo(input);
    var senior = Math.max(0, num(input.senior, 0));
    var deposit = Math.max(0, num(input.deposit, 0));
    var years = clamp(num(input.years, 2), 1, 3);
    var price = p.sgiPrice;
    var ltv = price > 0 ? (senior + deposit) / price : 0;
    var depositCap = p.isApartment ? RULE.sgi.depositCap.apt : RULE.sgi.depositCap.other;
    var base = p.isApartment ? RULE.sgi.base.apt : RULE.sgi.base.other;
    var factor = null;
    for (var i = 0; i < RULE.sgi.adj.length; i++) {
      if (ltv <= RULE.sgi.adj[i].max) { factor = RULE.sgi.adj[i].factor; break; }
    }
    var rate = factor === null ? null : base * factor;

    var checks = [];
    checks.push({ id: 'cap', name: '보증금 상한', ok: deposit <= depositCap, note: p.isApartment ? '아파트는 금액 상한 없음' : '10억원 이하' });
    checks.push({ id: 'ltv', name: 'LTV 90% 이하', ok: price > 0 && ltv <= RULE.sgi.ltv, note: price > 0 ? 'LTV ' + (Math.round(ltv * 1000) / 10) + '%' : '주택가격을 입력하세요' });

    var reasons = checks.filter(function (c) { return !c.ok; });
    return {
      price: price,
      senior: senior,
      deposit: deposit,
      years: years,
      depositCap: depositCap,
      ltv: ltv,
      baseRate: base,
      factor: factor,
      rate: rate,
      feeAnnual: rate === null ? null : deposit * rate,
      feeTotal: rate === null ? null : deposit * rate * years,
      checks: checks,
      reasons: reasons,
      eligible: reasons.length === 0 && deposit > 0
    };
  }

  /** 세 기관 보증료 비교 */
  function compareFees(input) {
    var h = hugFee(input);
    var f = hf(input);
    var s = sgi(input);
    var rows = [
      { id: 'hug', name: 'HUG', full: '전세반환보증', eligible: h.eligible, feeTotal: h.payable, rate: h.rate, note: h.hiked ? '선순위 50% 초과 10% 할증' : (h.discount.id === 'none' ? '할인 없음' : h.discount.label) },
      { id: 'hf', name: 'HF', full: '일반전세지킴보증', eligible: f.eligible, feeTotal: f.feeTotal, rate: f.rate, note: f.eligible ? 'LTV ' + (Math.round(f.ltv * 1000) / 10) + '%' : (input && input.hfLoan ? '조건 미충족' : 'HF 전세대출 필요') },
      { id: 'sgi', name: 'SGI', full: '전세금보장신용보험', eligible: s.eligible, feeTotal: s.feeTotal, rate: s.rate, note: s.rate === null ? 'LTV ' + (Math.round(s.ltv * 1000) / 10) + '% · 90% 초과' : '기본요율 ' + (s.baseRate * 100).toFixed(3) + '% × ' + Math.round((s.factor || 0) * 100) + '%' }
    ];
    var best = null;
    rows.forEach(function (row) {
      if (!row.eligible || row.feeTotal === null) return;
      if (!best || row.feeTotal < best.feeTotal) best = row;
    });
    return { hug: h, hf: f, sgi: s, rows: rows, cheapest: best ? best.id : null };
  }

  /* ══════════════════════════════════════════════════════════
     4. 전세가율 · 깡통전세 위험도
     ══════════════════════════════════════════════════════════ */

  var GRADE_LABEL = { safe: '안전', warn: '주의', danger: '위험' };

  /**
   * input = { type, priceMode, market, official, senior, otherDeposit, deposit }
   * 반환 = { price, jeonseRate, totalRatio, grade, gradeLabel, margin,
   *          recoverNow, scenarios[], overLimit, signals[] }
   */
  function risk(input) {
    input = input || {};
    var p = priceInfo(input);
    var price = p.ratePrice;
    var senior = Math.max(0, num(input.senior, 0));
    var otherSenior = p.isMulti ? Math.max(0, num(input.otherDeposit, 0)) : 0;
    var deposit = Math.max(0, num(input.deposit, 0));
    var total = senior + otherSenior + deposit;
    var jeonseRate = price > 0 ? deposit / price * 100 : 0;
    var totalRatio = price > 0 ? total / price * 100 : 0;
    var margin = price - total;

    var grade = 'safe';
    var signals = [];
    if (price <= 0) {
      grade = 'warn';
      signals.push('주택가격이 없어 위험도를 계산할 수 없습니다.');
    } else {
      if (jeonseRate >= RULE.risk.dangerRate) {
        grade = 'danger';
        signals.push('전세가율 ' + pct(jeonseRate) + '% — 80% 이상은 집값이 조금만 떨어져도 보증금이 남지 않습니다.');
      } else if (jeonseRate >= RULE.risk.warnRate) {
        grade = 'warn';
        signals.push('전세가율 ' + pct(jeonseRate) + '% — 70%를 넘어 주의 구간입니다.');
      }
      if (totalRatio >= RULE.risk.dangerTotal) {
        grade = 'danger';
        signals.push('선순위 포함 ' + pct(totalRatio) + '% — 경매로 넘어가면 보증금을 다 받기 어렵습니다.');
      } else if (totalRatio >= RULE.risk.warnTotal) {
        if (grade === 'safe') grade = 'warn';
        signals.push('선순위 포함 ' + pct(totalRatio) + '% — 근저당까지 합치면 80%를 넘습니다.');
      }
    }

    var scenarios = [0, 10, 20].map(function (drop) {
      var value = price * (1 - drop / 100);
      var recover = Math.max(0, value - senior - otherSenior);
      return {
        drop: drop,
        value: value,
        recover: recover,
        shortfall: Math.max(0, deposit - recover),
        covered: deposit > 0 ? Math.min(1, recover / deposit) : 1
      };
    });

    return {
      price: price,
      senior: senior,
      otherSenior: otherSenior,
      deposit: deposit,
      totalDeposit: total,
      jeonseRate: jeonseRate,
      totalRatio: totalRatio,
      grade: grade,
      gradeLabel: GRADE_LABEL[grade],
      margin: margin,
      overLimit: total >= price,
      signals: signals,
      scenarios: scenarios,
      priceInfo: p
    };
  }

  /* ══════════════════════════════════════════════════════════
     5. 한 번에 진단
     ══════════════════════════════════════════════════════════ */
  function diagnose(input) {
    var h = hug(input);
    var r = risk(input);
    return {
      hug: h,
      risk: r,
      grade: r.grade,
      canJoin: h.eligible,
      maxSafe: h.maxSafe,
      shortfall: h.shortfall,
      feeAnnual: h.feeAnnual
    };
  }

  root.JeonseCalc = {
    DATA_DATE: DATA_DATE,
    RULE: RULE,
    HUG_FEE: HUG_FEE,
    TYPES: TYPES,
    DISCOUNTS: DISCOUNTS,
    REGIONS: REGIONS,
    GRADE_LABEL: GRADE_LABEL,
    num: num,
    clamp: clamp,
    round: round,
    pct: pct,
    typeInfo: typeInfo,
    regionInfo: regionInfo,
    discountInfo: discountInfo,
    walseToDeposit: walseToDeposit,
    priceInfo: priceInfo,
    hugDebtIndex: hugDebtIndex,
    hugFeeBand: hugFeeBand,
    hug: hug,
    hugFee: hugFee,
    hf: hf,
    sgi: sgi,
    compareFees: compareFees,
    risk: risk,
    diagnose: diagnose
  };
})(typeof window !== 'undefined' ? window : this);
