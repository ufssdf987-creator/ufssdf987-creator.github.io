/*!
 * calc.js — 2027 전기차 보조금·유지비·손익분기 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.EvCalc 로 노출합니다.
 *
 * 근거 (2027-01-01 확인)
 *  - 2027년 예산 확정(2026-12-02): 예산 2조 1,403억원·지원 43만대(2026년 30만대).
 *    승용 국고보조금 단가 300만원 유지, 소형 화물 1,000→800만원, 전기이륜 80→115만원.
 *  - 2027년 가격 구간은 지침 예고 기준: 5,000만원 미만 100%, 5,000만~8,000만원 50%,
 *    8,000만원 이상 0%(2026년 지침은 5,300만원·8,500만원 기준) — 세부 지침은 연초 발표 예정.
 *  - 2027년 세제 감면(2027-01-01 시행): 개별소비세 감면 한도 300→200만원,
 *    취득세 감면 한도 140→90만원(이 계산기는 세제 감면을 비용 계산에 넣지 않고 안내만 합니다).
 *  - 국고보조금: 기후에너지환경부 「2026년 전기자동차 보급사업 보조금 업무처리지침」
 *      (2026-01-13 고시 · 2026-06-23 개정) — year 옵션을 2026으로 두면 이 지침 기준.
 *      · 승용 상한: 중·대형 580만원, 소형 530만원, 초소형 200만원 정액
 *      · 가격계수: 인증사양별 기본가격 5,300만원 미만 100%,
 *                  5,300만원 이상 8,500만원 미만 50%, 8,500만원 이상 0%
 *      · 2027년 예고(지침 발표 전): 5,000만원 미만 100%, 5,000만~8,000만원 50%, 8,000만원 이상 0%
 *  - 추가 지원(중복 가능)
 *      · 청년(19~34세) 생애 첫 자동차: 국비의 20%
 *      · 차상위 이하 계층: 국비의 20%
 *      · 다자녀(18세 이하 자녀): 2자녀 100만원, 3자녀 200만원, 4자녀 이상 300만원 정액
 *      · 전환지원금: 3년 이상 보유·출고 3년 지난 내연기관차(하이브리드 제외) 판매·폐차 시
 *        100만원 × 국비 ÷ 500만원 (최대 100만원, 초소형 제외). 비율 지원을 먼저, 정액을 나중에.
 *  - 지방비: 지자체가 국비의 최소 30% 이상을 국비 수준에 비례해 편성.
 *      실제 금액은 거주지 시·군·구 공고와 예산 잔여에 따라 달라집니다.
 *      (2026-09·11 무공해차 통합누리집 지자체별 보조금 현황 기준 비율)
 *  - 자동차세: 지방세법 제127조 제1항 제3호 — 비영업용 전기 승용차 연 10만원 정액,
 *      지방교육세 30%(3만원) 포함 연 13만원. 배기량 차량의 차령 경감은 적용되지 않습니다.
 *      배기량 차량: cc당 80원(1,000cc 이하)·140원(1,600cc 이하)·200원(1,600cc 초과) + 교육세 30%.
 *  - 충전요금: 기후에너지환경부 공공 충전기 기준(2026-08-01 5단계 개편)
 *      완속 295.0원/kWh, 급속(100~199kW) 348.4원/kWh. 민간 요금은 사업자마다 다릅니다.
 *  - 유가: 한국석유공사 오피넷 전국 주유소 평균(2026-11-28) 휘발유 1,853.6원/L.
 *
 * 계산식
 *  - 국비 = min(차종 국비, 차급 상한 × 가격계수)  ※ 만원 단위 내림
 *  - 지방비 = 국비 × 지역 비율 (만원 단위 내림)
 *  - 전기 연료비 = 월 주행거리 ÷ 전비 × 평균 충전단가
 *      평균 충전단가 = 완속단가 × 완속비율 + 급속단가 × (1 − 완속비율)
 *  - 기름값 = 월 주행거리 ÷ 연비 × 유가
 *  - 연간 절감 = (기름값 − 전기 충전비) + (내연차 자동차세 − 13만원)
 *  - 손익분기 = (전기차 실구매가 − 비교 내연차 가격) ÷ 월 절감액
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2027-01-01';

  var RULES = {
    year: 2027,
    price: {
      fullUnder: 53000000,   /* 2026년: 5,300만원 미만 100% */
      halfUnder: 85000000    /* 2026년: 5,300만~8,500만원 50%, 이상 0% */
    },
    nextYear: { full: 50000000, half: 80000000 },   /* 2027년 지침 예고: 5,000만·8,000만 */
    taxBenefit: {
      2026: { exciseCut: 3000000, acqCut: 1400000 },   /* 개소세 감면 300만·취득세 감면 140만 */
      2027: { exciseCut: 2000000, acqCut: 900000 }     /* 2027년: 개소세 200만·취득세 90만 */
    },
    cap: {
      large: 5800000,   /* 중·대형 */
      small: 5300000,   /* 소형 */
      micro: 2000000    /* 초소형 정액 */
    },
    extra: {
      youthRate: 0.2,
      lowIncomeRate: 0.2,
      children: { 2: 1000000, 3: 2000000, 4: 3000000 }
    },
    transition: {
      max: 1000000,
      baseNational: 5000000
    },
    evTax: 130000,
    iceTaxRate: [
      { maxCc: 1000, rate: 80 },
      { maxCc: 1600, rate: 140 },
      { maxCc: Infinity, rate: 200 }
    ],
    eduRate: 0.3,
    charging: { slow: 295, fast: 348.4 },
    fuelDefault: 1853.6,      /* 2026-11-28 전국 휘발유 평균 */
    dieselDefault: 1840.5
  };

  var CLASSES = [
    { id: 'large', label: '중·대형', short: '중·대형', cap: RULES.cap.large,
      note: '아이오닉 6·EV6·모델 3 등', examples: '아이오닉 6 · EV6 · 모델 3' },
    { id: 'small', label: '소형', short: '소형', cap: RULES.cap.small,
      note: '캐스퍼 EV·레이 EV 등', examples: '캐스퍼 EV · 레이 EV' },
    { id: 'micro', label: '초소형', short: '초소형', cap: RULES.cap.micro,
      note: '초소형 전기승용', examples: '초소형 전기승용' }
  ];

  /* 지방비 = 국비 대비 비율(%). 2026-09·11 무공해차 통합누리집 지자체별 보조금 현황 기준.
   * 시·도 단일 공고 지역은 비율이 거의 일정하고, 도 지역은 시·군별로 다릅니다. */
  var REGIONS = [
    { id: 'seoul', label: '서울', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'gyeonggi', label: '경기', ratio: 42, range: '30~95%', notice: '시·군별 공고 · 31곳 비율이 다름' },
    { id: 'incheon', label: '인천', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'busan', label: '부산', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'daegu', label: '대구', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'gwangju', label: '광주', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'daejeon', label: '대전', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'ulsan', label: '울산', ratio: 39, range: '30~39%', notice: '차종에 따라 39% 안팎' },
    { id: 'sejong', label: '세종', ratio: 30, range: '30%', notice: '시·도 단일 공고' },
    { id: 'gangwon', label: '강원', ratio: 50, range: '50%', notice: '18개 시·군 모두 같은 비율' },
    { id: 'chungbuk', label: '충북', ratio: 100, range: '100%', notice: '11개 시·군 모두 같은 비율' },
    { id: 'chungnam', label: '충남', ratio: 103, range: '103%', notice: '15개 시·군 모두 같은 비율' },
    { id: 'jeonbuk', label: '전북', ratio: 108.5, range: '108.5%', notice: '14개 시·군 모두 같은 비율' },
    { id: 'jeonnam', label: '전남', ratio: 109, range: '50~150%', notice: '시·군별 공고 · 비율이 크게 다름' },
    { id: 'gyeongbuk', label: '경북', ratio: 103, range: '103~189%', notice: '울릉군 189%, 나머지 103%' },
    { id: 'gyeongnam', label: '경남', ratio: 40, range: '30~122%', notice: '시·군별 공고 · 비율이 다름' },
    { id: 'jeju', label: '제주', ratio: 69, range: '69%', notice: '시·도 단일 공고' }
  ];

  var LIMITS = {
    price: { min: 0, max: 500000000 },
    national: { min: 0, max: 20000000 },
    localRatio: { min: 0, max: 200 },
    monthlyKm: { min: 0, max: 20000 },
    efficiency: { min: 1, max: 20 },
    slowRatio: { min: 0, max: 100 },
    slowPrice: { min: 0, max: 2000 },
    fastPrice: { min: 0, max: 2000 },
    icePrice: { min: 0, max: 500000000 },
    iceMileage: { min: 1, max: 60 },
    fuelPrice: { min: 0, max: 5000 },
    engineCc: { min: 0, max: 10000 },
    children: { min: 0, max: 6 }
  };

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function roundWon(v) { return Math.round(v); }
  function floorMan(v) { return Math.floor(v / 10000) * 10000; }
  function roundMan(v) { return Math.round(v / 10000) * 10000; }
  function round1(v) { return Math.round((v + Number.EPSILON) * 10) / 10; }

  function classOf(v) {
    for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i].id === v) return CLASSES[i];
    return CLASSES[0];
  }
  function regionOf(v) {
    for (var i = 0; i < REGIONS.length; i++) if (REGIONS[i].id === v) return REGIONS[i];
    return REGIONS[0];
  }

  /* ══════════════════════════════════════════════════════════
   * 1. 가격 구간(가격계수)
   * ══════════════════════════════════════════════════════════ */
  /** 가격계수 — year를 주지 않으면 2027년(지침 예고 기준)으로 계산합니다. */
  function priceFactor(price, year) {
    var y = Number(year) === 2026 ? 2026 : 2027;
    var p = clamp(num(price, 0), LIMITS.price.min, LIMITS.price.max);
    var full = y === 2027 ? RULES.nextYear.full : RULES.price.fullUnder;
    var half = y === 2027 ? RULES.nextYear.half : RULES.price.halfUnder;
    if (p < full) {
      return { factor: 1, pct: 100, label: (y === 2027 ? '5,000만원 미만' : '5,300만원 미만'), short: '100%', active: true, year: y };
    }
    if (p < half) {
      return { factor: 0.5, pct: 50, label: (y === 2027 ? '5,000만~8,000만원' : '5,300만~8,500만원'), short: '50%', active: true, year: y };
    }
    return { factor: 0, pct: 0, label: (y === 2027 ? '8,000만원 이상' : '8,500만원 이상'), short: '0%', active: false, year: y };
  }

  /* ══════════════════════════════════════════════════════════
   * 2. 국고·지방 보조금 + 추가 지원
   * ══════════════════════════════════════════════════════════ */
  function nationalSubsidy(opts) {
    var o = opts || {};
    var cls = classOf(o.classId);
    var price = clamp(num(o.price, 0), LIMITS.price.min, LIMITS.price.max);
    var entered = clamp(num(o.national, 0), LIMITS.national.min, LIMITS.national.max);
    var pf = priceFactor(price, o.year);
    var capGross = cls.cap;
    var capApplied = floorMan(capGross * pf.factor);
    /* 가격계수는 그 차의 산정 보조금에 적용합니다. 차급 상한을 넘는 입력만 상한으로 자릅니다. */
    var baseApplied = price > 0 ? Math.min(entered, capGross) : 0;
    var amount = floorMan(baseApplied * pf.factor);

    return {
      classId: cls.id,
      classLabel: cls.label,
      year: pf.year,
      capGross: capGross,
      factor: pf.factor,
      factorPct: pf.pct,
      factorLabel: pf.label,
      factorActive: pf.active,
      capApplied: capApplied,
      baseApplied: baseApplied,
      entered: entered,
      amount: amount,
      capped: entered > capGross,
      overCap: price >= (pf.year === 2027 ? RULES.nextYear.half : RULES.price.halfUnder)
    };
  }

  function localSubsidy(opts) {
    var o = opts || {};
    var region = regionOf(o.regionId);
    var ratio = clamp(num(o.ratio, region.ratio), LIMITS.localRatio.min, LIMITS.localRatio.max);
    var national = Math.max(0, num(o.national, 0));
    var amount = floorMan(national * ratio / 100);
    return {
      regionId: region.id,
      regionLabel: region.label,
      range: region.range,
      notice: region.notice,
      ratio: ratio,
      amount: amount
    };
  }

  function extraSupport(opts) {
    var o = opts || {};
    var cls = classOf(o.classId);
    var national = Math.max(0, num(o.national, 0));
    var children = clamp(Math.round(num(o.children, 0)), 0, LIMITS.children.max);
    var parts = [];

    /* 국비가 0이면(가격 구간 0%) 추가 지원도 없습니다. */
    if (national <= 0) return { parts: [], total: 0, children: children };

    if (o.youth) {
      parts.push({ id: 'youth', label: '청년 생애 첫차 20%', amount: roundMan(national * RULES.extra.youthRate) });
    }
    if (o.lowIncome) {
      parts.push({ id: 'lowIncome', label: '차상위 이하 20%', amount: roundMan(national * RULES.extra.lowIncomeRate) });
    }
    if (children >= 2) {
      var childAmount = children >= 4 ? RULES.extra.children[4] : RULES.extra.children[children];
      parts.push({ id: 'children', label: '다자녀 ' + (children >= 4 ? '4자녀 이상' : children + '자녀'), amount: childAmount });
    }
    if (o.transition && cls.id !== 'micro') {
      var t = Math.min(RULES.transition.max, roundMan(RULES.transition.max * national / RULES.transition.baseNational));
      if (t > 0) parts.push({ id: 'transition', label: '내연차 전환지원금', amount: t });
    }

    var total = parts.reduce(function (s, p) { return s + p.amount; }, 0);
    return { parts: parts, total: total, children: children };
  }

  function subsidy(opts) {
    var o = opts || {};
    var nat = nationalSubsidy({ classId: o.classId, price: o.price, national: o.national, year: o.year });
    var loc = localSubsidy({ regionId: o.regionId, ratio: o.localRatio, national: nat.amount });
    var extra = extraSupport({
      classId: o.classId, national: nat.amount,
      youth: o.youth, lowIncome: o.lowIncome, children: o.children, transition: o.transition
    });
    var total = nat.amount + loc.amount + extra.total;
    var price = clamp(num(o.price, 0), LIMITS.price.min, LIMITS.price.max);
    var realPrice = Math.max(0, price - total);

    return {
      year: nat.year,
      national: nat,
      local: loc,
      extra: extra,
      total: total,
      totalFromPublic: nat.amount + loc.amount,
      price: price,
      realPrice: realPrice,
      discountRate: price > 0 ? total / price * 100 : 0
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 3. 연료비·자동차세
   * ══════════════════════════════════════════════════════════ */
  function evRunning(opts) {
    var o = opts || {};
    var km = clamp(num(o.monthlyKm, 0), LIMITS.monthlyKm.min, LIMITS.monthlyKm.max);
    var eff = clamp(num(o.efficiency, 5.5), LIMITS.efficiency.min, LIMITS.efficiency.max);
    var slowRatio = clamp(num(o.slowRatio, 70), LIMITS.slowRatio.min, LIMITS.slowRatio.max);
    var slowPrice = clamp(num(o.slowPrice, RULES.charging.slow), LIMITS.slowPrice.min, LIMITS.slowPrice.max);
    var fastPrice = clamp(num(o.fastPrice, RULES.charging.fast), LIMITS.fastPrice.min, LIMITS.fastPrice.max);
    var avgPrice = slowPrice * slowRatio / 100 + fastPrice * (1 - slowRatio / 100);

    var kwhMonth = km / eff;
    var kwhYear = kwhMonth * 12;
    return {
      monthlyKm: km,
      efficiency: eff,
      slowRatio: slowRatio,
      slowPrice: slowPrice,
      fastPrice: fastPrice,
      avgPrice: avgPrice,
      kwhMonth: kwhMonth,
      kwhYear: kwhYear,
      costMonth: kwhMonth * avgPrice,
      costYear: kwhYear * avgPrice,
      costPerKm: eff > 0 ? avgPrice / eff : 0
    };
  }

  function iceRunning(opts) {
    var o = opts || {};
    var km = clamp(num(o.monthlyKm, 0), LIMITS.monthlyKm.min, LIMITS.monthlyKm.max);
    var mileage = clamp(num(o.iceMileage, 13), LIMITS.iceMileage.min, LIMITS.iceMileage.max);
    var fuelPrice = clamp(num(o.fuelPrice, RULES.fuelDefault), LIMITS.fuelPrice.min, LIMITS.fuelPrice.max);

    var litersMonth = km / mileage;
    var litersYear = litersMonth * 12;
    return {
      monthlyKm: km,
      mileage: mileage,
      fuelPrice: fuelPrice,
      litersMonth: litersMonth,
      litersYear: litersYear,
      costMonth: litersMonth * fuelPrice,
      costYear: litersYear * fuelPrice,
      costPerKm: fuelPrice / mileage
    };
  }

  function autoTax(opts) {
    var o = opts || {};
    var cc = clamp(num(o.engineCc, 0), LIMITS.engineCc.min, LIMITS.engineCc.max);
    var rate = RULES.iceTaxRate[0].rate;
    for (var i = 0; i < RULES.iceTaxRate.length; i++) {
      if (cc <= RULES.iceTaxRate[i].maxCc) { rate = RULES.iceTaxRate[i].rate; break; }
    }
    var base = roundWon(cc * rate);
    var edu = roundWon(base * RULES.eduRate);
    return {
      engineCc: cc,
      rate: rate,
      base: base,
      edu: edu,
      total: base + edu,
      ev: RULES.evTax,
      saving: base + edu - RULES.evTax
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 4. 종합 계산
   * ══════════════════════════════════════════════════════════ */
  function evaluate(opts) {
    var o = opts || {};
    var sub = subsidy(o);
    var ev = evRunning(o);
    var ice = iceRunning(o);
    var tax = autoTax(o);

    var icePrice = clamp(num(o.icePrice, 35000000), LIMITS.icePrice.min, LIMITS.icePrice.max);
    var priceGap = sub.realPrice - icePrice;           /* +면 전기차가 더 비쌈 */
    var fuelSaveYear = ice.costYear - ev.costYear;
    var fuelSaveMonth = ice.costMonth - ev.costMonth;
    var saveYear = fuelSaveYear + tax.saving;
    var saveMonth = saveYear / 12;

    var paybackMonths = null;
    var immediate = false;
    if (priceGap <= 0) {
      immediate = true;
      paybackMonths = 0;
    } else if (saveMonth > 0) {
      paybackMonths = Math.ceil(priceGap / saveMonth);
    }

    var years = [];
    var cum = 0;
    for (var y = 1; y <= 10; y++) {
      cum += saveYear;
      years.push({
        year: y,
        save: saveYear,
        cumulative: cum,
        net: cum - Math.max(0, priceGap),
        remaining: Math.max(0, priceGap - cum)
      });
    }

    return {
      valid: ev.monthlyKm > 0 && ice.mileage > 0,
      subsidy: sub,
      ev: ev,
      ice: ice,
      tax: tax,
      icePrice: icePrice,
      priceGap: priceGap,
      priceGapAbs: Math.abs(priceGap),
      fuelSaveYear: fuelSaveYear,
      fuelSaveMonth: fuelSaveMonth,
      saveYear: saveYear,
      saveMonth: saveMonth,
      paybackMonths: paybackMonths,
      payback: paybackInfo(paybackMonths, priceGap, saveMonth),
      immediate: immediate,
      years: years,
      costPerKmSaving: ice.costPerKm - ev.costPerKm
    };
  }

  function paybackInfo(months, gap, saveMonth) {
    if (gap <= 0) {
      return { text: '이미 이득', months: 0, years: 0, remain: 0, label: '이미 이득' };
    }
    if (months === null || !isFinite(months)) {
      return { text: '회수 불가', months: null, years: null, remain: null, label: '회수 불가' };
    }
    var y = Math.floor(months / 12);
    var m = months % 12;
    var parts = [];
    if (y > 0) parts.push(y + '년');
    if (m > 0 || y === 0) parts.push(m + '개월');
    return {
      text: parts.join(' '),
      months: months,
      years: y,
      remain: m,
      label: y > 0 ? y + '년 ' + m + '개월' : m + '개월',
      monthlySave: saveMonth
    };
  }

  /* 월 주행거리별 손익분기 */
  function mileageTable(opts) {
    var o = opts || {};
    var list = [500, 800, 1200, 1600, 2000, 2500, 3000];
    var baseKm = num(o.monthlyKm, 1200);
    return list.map(function (km) {
      var copy = {};
      for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) copy[k] = o[k]; }
      copy.monthlyKm = km;
      var row = evaluate(copy);
      return {
        monthlyKm: km,
        saveYear: row.saveYear,
        saveMonth: row.saveMonth,
        paybackMonths: row.paybackMonths,
        paybackLabel: row.payback.label,
        isBase: km === baseKm
      };
    });
  }

  root.EvCalc = {
    DATA_DATE: DATA_DATE,
    RULES: RULES,
    LIMITS: LIMITS,
    CLASSES: CLASSES,
    REGIONS: REGIONS,
    priceFactor: priceFactor,
    nationalSubsidy: nationalSubsidy,
    localSubsidy: localSubsidy,
    extraSupport: extraSupport,
    subsidy: subsidy,
    evRunning: evRunning,
    iceRunning: iceRunning,
    autoTax: autoTax,
    evaluate: evaluate,
    mileageTable: mileageTable,
    paybackInfo: paybackInfo,
    classOf: classOf,
    regionOf: regionOf,
    roundWon: roundWon,
    floorMan: floorMan,
    roundMan: roundMan,
    round1: round1
  };
})(typeof window !== 'undefined' ? window : this);
