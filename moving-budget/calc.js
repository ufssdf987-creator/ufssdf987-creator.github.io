/*!
 * calc.js — 이사·입주 총비용 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.MovingCalc 로 노출합니다.
 *
 * 근거 (2026-11-29 확인, 모두 공개 시세·법령 참고값)
 *  1) 이사비(포장이사): 정부 고시 표준요금이 없는 민간 시세입니다. 아래 공개 자료를 교차 확인했습니다.
 *     · 자리톡 실제 견적 집계(2026): 15~24평 평균 112.4만, 25~34평 137.8만, 35평 이상 152.6만
 *     · 아정당 2026-05 자료: 1톤 50~60만, 2.5톤 100~110만, 5톤 130~150만, 7.5톤 190~210만
 *     · 다사자 2026-04 자료(평일 비수기): 1톤 30~45만, 2.5톤 50~70만, 3.5톤 80~110만, 5톤 110~140만
 *     → 톤수별 기준값은 위 범위의 가운데를 잡았고, 최소·최대는 범위 표시에 씁니다.
 *  2) 이사 유형: 반포장은 포장이사의 0.78, 용달(운반만)은 0.45 수준으로 알려져 있습니다.
 *     보관이사는 "이사 두 번 + 보관료" 구조로 일반 포장이사의 1.5~2배(숨고·미소 안내)라 1.8로 잡았습니다.
 *  3) 할증: 성수기(3~5월·9~11월) 20~30%, 주말·공휴일 9~30%, 손 없는 날 18~30% (아정당·다사자·새집느낌·살구 공개 자료).
 *     이 계산기는 성수기 20% · 주말 12% · 손 없는 날 18%를 더하고 합계를 35%에서 멈춥니다.
 *     같은 자료들이 "손 없는 날 + 주말 + 성수기 = 30% 이상"이라고 안내하기 때문입니다.
 *  4) 사다리차: 5톤 기준 편도 1회 2~5층 15만, 10~11층 18만, 15층 21만, 20층 28만, 24층 40만,
 *     25층 이상 협의 (다온다·BO24·용달이사 참잘하는집·사다리차협동조합 2026 요금표).
 *     1톤은 같은 표에서 5톤보다 3만원씩 낮고 6톤은 3만원, 7.5톤은 6만원 높습니다.
 *     출발지·도착지 각각 한 번씩 붙습니다.
 *  5) 입주청소: 공급평수 평당 12,000~15,000원, 10평 이하는 최소 18만~25만원(출장비 성격),
 *     신축 분진이 심하면 평당 18,000원까지 (반달클리닝·도구스·아낌노트·똑딱 2026 자료). 기본 13,000원·최소 20만원.
 *  6) 도배: 24평 합지 63~130만, 실크 130~180만 / 32평 합지 90~180만, 실크 168~250만 (집공비 2026-09).
 *     평당으로 환산하면 합지 4만원, 실크 6.5만원 선이라 프리셋 단가로 씁니다.
 *  7) 가전 이전설치: 삼성 벽걸이 193,000원·스탠드 313,000원·2in1 404,000원,
 *     LG 벽걸이 232,000원·스탠드 327,000원, 세탁기·건조기 이전설치 140,000원(캐리어 2026-05 요금표).
 *  8) 중개보수(복비): 공인중개사법 시행규칙 별표 1(2021-10-19 개정, 2026년 11월 현재 유지).
 *     · 매매·교환: 5천만 미만 0.6%(한도 25만), 5천만~2억 0.5%(한도 80만), 2억~9억 0.4%,
 *       9억~12억 0.5%, 12억~15억 0.6%, 15억 이상 0.7%
 *     · 임대차: 5천만 미만 0.5%(한도 20만), 5천만~1억 0.4%(한도 30만), 1억~6억 0.3%,
 *       6억~12억 0.4%, 12억~15억 0.5%, 15억 이상 0.6%
 *     · 월세 거래금액 = 보증금 + 월세×100, 이 값이 5천만 미만이면 보증금 + 월세×70
 *     · 요율은 상한이므로 그 안에서 협의, 부가세는 별도(일반과세자 10%)
 *  9) 예비비: 견적에 없던 추가 인력·자재·특수작업을 대비해 두는 금액입니다.
 *     처음 화면에서는 0%로 두고, 사용자가 비율을 넣거나 '평균 예시 채우기'를 누를 때만 더합니다.
 * 10) 업체 견적 직접 입력: 실제로 받은 이삿짐 견적을 넣으면 톤수 시세 대신 그 금액을 기준가로 씁니다
 *     (시세 범위도 그 금액 하나로 고정). 이동 거리 추가·날짜 할증은 사용자가 고른 조건에 따라 이 금액 위에 더합니다.
 *
 * 계산식
 *  - 이삿짐비 = (업체 견적 또는 톤수 기준가 × 유형계수) + 거리 추가 + 할증(기준가×할증률)
 *  - 보관료 = 보관일수 × 톤수별 일 단가 (보관이사일 때만)
 *  - 사다리차 = 출발지 편도 + 도착지 편도 (층수·톤수별 표) — 사용할 때만
 *  - 입주청소 = max(최소요금, 평수 × 평당 단가) — 넣을 때만
 *  - 중개보수 = floor(거래금액 × 상한요율) (한도액 적용) + 부가세(선택)
 *  - 예비비 = (이사비 + 보관료 + 사다리차 + 청소 + 도배 + 가전) × 예비비율
 *  - 총비용 = 위 항목 합계
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 톤수별 기준 (포장이사·평일 비수기·수도권) ───────────────── */
  var TONS = [
    { id: '1t', label: '1톤', tons: 1, pyeongMax: 9, pyeongHint: '원룸·10평 이하',
      base: 450000, low: 300000, high: 600000, ladderOffset: -30000, storageDay: 7000 },
    { id: '2.5t', label: '2.5톤', tons: 2.5, pyeongMax: 17, pyeongHint: '투룸·15평 전후',
      base: 700000, low: 500000, high: 1100000, ladderOffset: -20000, storageDay: 9000 },
    { id: '3.5t', label: '3.5톤', tons: 3.5, pyeongMax: 26, pyeongHint: '24~26평',
      base: 950000, low: 800000, high: 1100000, ladderOffset: -10000, storageDay: 11000 },
    { id: '5t', label: '5톤', tons: 5, pyeongMax: 34, pyeongHint: '30~34평',
      base: 1250000, low: 950000, high: 1500000, ladderOffset: 0, storageDay: 15000 },
    { id: '6t', label: '6톤', tons: 6, pyeongMax: 44, pyeongHint: '40평 전후',
      base: 1500000, low: 1200000, high: 1800000, ladderOffset: 30000, storageDay: 17000 },
    { id: '7.5t', label: '7.5톤+', tons: 7.5, pyeongMax: 999, pyeongHint: '45평 이상',
      base: 1800000, low: 1400000, high: 2100000, ladderOffset: 60000, storageDay: 20000 }
  ];

  /* ── 이사 유형 ─────────────────────────────────────────────── */
  var TYPES = [
    { id: 'full', label: '포장이사', short: '포장', factor: 1.0,
      note: '포장·운반·정리·가구 배치를 업체가 모두 합니다. 가장 흔한 선택입니다.' },
    { id: 'half', label: '반포장', short: '반포장', factor: 0.78,
      note: '포장은 내가, 운반·정리·가구 배치는 업체가 합니다. 짐이 적으면 유리합니다.' },
    { id: 'yongdal', label: '용달', short: '용달', factor: 0.45,
      note: '1톤 트럭 운반만 맡기는 방식입니다. 포장·분해·설치는 직접 해야 합니다.' },
    { id: 'storage', label: '보관이사', short: '보관', factor: 1.8,
      note: '집 → 창고 → 새 집으로 두 번 옮깁니다. 보관 기간만큼 보관료가 더 붙습니다.' }
  ];

  /* ── 이동 거리 ─────────────────────────────────────────────── */
  var DISTANCES = [
    { id: 'same', label: '시내', hint: '같은 구·군 10km 이내', add: 0 },
    { id: 'metro', label: '같은 시·도', hint: '10~50km', add: 100000 },
    { id: 'other', label: '타시도', hint: '50km 이상', add: 300000 }
  ];

  /* ── 날짜 할증 ─────────────────────────────────────────────── */
  var SURCHARGE = {
    peak: { id: 'peak', label: '성수기', pct: 0.20, hint: '3~5월 · 9~11월' },
    weekend: { id: 'weekend', label: '주말·공휴일', pct: 0.12, hint: '토·일' },
    sonnal: { id: 'sonnal', label: '손 없는 날', pct: 0.18, hint: '음력 끝자리 9·0' },
    cap: 0.35
  };

  /* ── 사다리차 (5톤 기준 편도 1회, 부가세 별도 업체 있음) ─────── */
  var LADDER_5T = [
    { maxFloor: 1, price: 0 },
    { maxFloor: 5, price: 150000 },
    { maxFloor: 7, price: 160000 },
    { maxFloor: 9, price: 170000 },
    { maxFloor: 11, price: 180000 },
    { maxFloor: 13, price: 190000 },
    { maxFloor: 14, price: 200000 },
    { maxFloor: 15, price: 210000 },
    { maxFloor: 16, price: 220000 },
    { maxFloor: 17, price: 230000 },
    { maxFloor: 18, price: 250000 },
    { maxFloor: 19, price: 260000 },
    { maxFloor: 20, price: 280000 },
    { maxFloor: 21, price: 310000 },
    { maxFloor: 22, price: 340000 },
    { maxFloor: 23, price: 370000 },
    { maxFloor: 24, price: 400000 },
    { maxFloor: Infinity, price: 400000 }
  ];

  /* ── 입주청소 ─────────────────────────────────────────────── */
  var CLEANING = {
    unit: 13000,        /* 공급평수 1평당 (12,000~15,000원 범위의 가운데) */
    newUnit: 18000,     /* 신축 분진이 심한 현장 */
    minCharge: 200000,  /* 10평 이하 출장비 성격 */
    minPyeong: 10
  };

  /* ── 도배 프리셋 (평당) ───────────────────────────────────── */
  var WALLPAPER = [
    { id: 'none', label: '안 함', unit: 0 },
    { id: 'hapji', label: '합지', unit: 40000 },
    { id: 'silk', label: '실크', unit: 65000 }
  ];

  /* ── 가전 이전설치 프리셋 ─────────────────────────────────── */
  var APPLIANCE = [
    { id: 'none', label: '없음', amount: 0 },
    { id: 'basic', label: '세탁기·냉장고', amount: 100000 },
    { id: 'wall', label: '벽걸이 에어컨', amount: 200000 },
    { id: 'stand', label: '스탠드 에어컨', amount: 320000 },
    { id: 'set', label: '에어컨+세탁기', amount: 450000 }
  ];

  /* ── 중개보수 상한요율 (공인중개사법 시행규칙 별표 1) ───────── */
  var BROKER = {
    sale: [
      { limit: 50000000, rate: 0.6, cap: 250000 },
      { limit: 200000000, rate: 0.5, cap: 800000 },
      { limit: 900000000, rate: 0.4, cap: 0 },
      { limit: 1200000000, rate: 0.5, cap: 0 },
      { limit: 1500000000, rate: 0.6, cap: 0 },
      { limit: Infinity, rate: 0.7, cap: 0 }
    ],
    rent: [
      { limit: 50000000, rate: 0.5, cap: 200000 },
      { limit: 100000000, rate: 0.4, cap: 300000 },
      { limit: 600000000, rate: 0.3, cap: 0 },
      { limit: 1200000000, rate: 0.4, cap: 0 },
      { limit: 1500000000, rate: 0.5, cap: 0 },
      { limit: Infinity, rate: 0.6, cap: 0 }
    ],
    vat: 0.1,
    dealTypes: [
      { id: 'none', label: '해당 없음' },
      { id: 'sale', label: '매매' },
      { id: 'jeonse', label: '전세' },
      { id: 'wolse', label: '월세' }
    ]
  };

  var LIMITS = {
    pyeong: { min: 1, max: 100 },
    amount: { min: 0, max: 3000000000 },
    monthly: { min: 0, max: 10000000 },
    days: { min: 1, max: 365 },
    floor: { min: 1, max: 40 },
    unit: { min: 0, max: 50000 },
    extra: { min: 0, max: 30000000 },
    reservePct: { min: 0, max: 30 }
  };

  /* '평균 예시 채우기' 버튼이 넣는 참고값 (계산에 자동으로 들어가지 않음)
     24평·3.5톤 포장이사·시내, 5층→12층 사다리차, 입주청소 1.3만/평, 전세 3억, 예비비 10%. */
  var EXAMPLE_FILL = {
    pyeong: 24,
    tonId: '3.5t',
    typeId: 'full',
    distanceId: 'same',
    peak: false,
    weekend: false,
    sonnal: false,
    storageDays: 30,
    fromFloor: 5,
    toFloor: 12,
    ladderUse: true,
    fromElev: false,
    toElev: false,
    cleaning: true,
    cleaningUnit: 13000,
    wallpaperId: 'none',
    wallAmount: 0,
    applianceId: 'none',
    applianceAmount: 0,
    extraCost: 0,
    reservePct: 10,
    dealType: 'jeonse',
    dealAmount: 300000000,
    monthly: 0,
    brokerVat: false,
    moveQuote: 0
  };

  /* ── 공통 도우미 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function roundWon(v) {
    return Math.round(v);
  }

  function pct(v) {
    return Math.round(v * 1000) / 10;
  }

  function tonOf(id) {
    for (var i = 0; i < TONS.length; i++) {
      if (TONS[i].id === id) return TONS[i];
    }
    return TONS[3];
  }

  function typeOf(id) {
    for (var i = 0; i < TYPES.length; i++) {
      if (TYPES[i].id === id) return TYPES[i];
    }
    return TYPES[0];
  }

  function distanceOf(id) {
    for (var i = 0; i < DISTANCES.length; i++) {
      if (DISTANCES[i].id === id) return DISTANCES[i];
    }
    return DISTANCES[0];
  }

  function wallpaperOf(id) {
    for (var i = 0; i < WALLPAPER.length; i++) {
      if (WALLPAPER[i].id === id) return WALLPAPER[i];
    }
    return WALLPAPER[0];
  }

  function applianceOf(id) {
    for (var i = 0; i < APPLIANCE.length; i++) {
      if (APPLIANCE[i].id === id) return APPLIANCE[i];
    }
    return APPLIANCE[0];
  }

  /** 평수로 권장 톤수를 고릅니다. 같은 평수면 작은 차량부터 확인하는 편이 좋습니다. */
  function recommendedTon(pyeong) {
    var p = clamp(num(pyeong, 24), LIMITS.pyeong.min, LIMITS.pyeong.max);
    for (var i = 0; i < TONS.length; i++) {
      if (p <= TONS[i].pyeongMax) return TONS[i].id;
    }
    return '7.5t';
  }

  /* ── 이사비 ───────────────────────────────────────────────── */
  function surchargeInfo(o) {
    var opts = o || {};
    var parts = [];
    if (opts.peak) parts.push({ id: 'peak', label: SURCHARGE.peak.label, hint: SURCHARGE.peak.hint, pct: SURCHARGE.peak.pct });
    if (opts.weekend) parts.push({ id: 'weekend', label: SURCHARGE.weekend.label, hint: SURCHARGE.weekend.hint, pct: SURCHARGE.weekend.pct });
    if (opts.sonnal) parts.push({ id: 'sonnal', label: SURCHARGE.sonnal.label, hint: SURCHARGE.sonnal.hint, pct: SURCHARGE.sonnal.pct });
    var raw = 0;
    parts.forEach(function (p) { raw += p.pct; });
    var applied = Math.min(SURCHARGE.cap, Math.round(raw * 1000) / 1000);
    return {
      parts: parts,
      rawPct: Math.round(raw * 1000) / 1000,
      appliedPct: applied,
      capped: raw > SURCHARGE.cap,
      label: parts.map(function (p) { return p.label; }).join(' + ')
    };
  }

  /**
   * @param {Object} o {tonId, typeId, distanceId, peak, weekend, sonnal, quote}
   *        quote 에 0보다 큰 금액을 주면 톤수 시세 대신 그 금액을 기준가로 씁니다.
   */
  function movingCost(o) {
    var opts = o || {};
    var ton = tonOf(opts.tonId);
    var type = typeOf(opts.typeId);
    var dist = distanceOf(opts.distanceId);
    var s = surchargeInfo(opts);
    var quote = Math.max(0, Math.round(num(opts.quote, 0)));
    var quoted = quote > 0;

    var base = quoted ? quote : Math.round(ton.base * type.factor);
    var low = quoted ? quote : Math.round(ton.low * type.factor);
    var high = quoted ? quote : Math.round(ton.high * type.factor);
    var surchargeAmount = Math.round(base * s.appliedPct);
    var lowSurcharge = Math.round(low * s.appliedPct);
    var highSurcharge = Math.round(high * s.appliedPct);

    return {
      tonId: ton.id,
      typeId: type.id,
      distanceId: dist.id,
      base: base,
      factor: quoted ? 1 : type.factor,
      quoted: quoted,
      quote: quote,
      distanceAdd: dist.add,
      surcharge: s,
      surchargeAmount: surchargeAmount,
      total: base + dist.add + surchargeAmount,
      low: low + dist.add + lowSurcharge,
      high: high + dist.add + highSurcharge,
      listBase: ton.base,
      listLow: ton.low,
      listHigh: ton.high
    };
  }

  /* ── 보관료 ───────────────────────────────────────────────── */
  function storageCost(o) {
    var opts = o || {};
    var ton = tonOf(opts.tonId);
    var type = typeOf(opts.typeId);
    var days = clamp(Math.round(num(opts.days, 30)), LIMITS.days.min, LIMITS.days.max);
    if (type.id !== 'storage') return { enabled: false, days: days, daily: ton.storageDay, amount: 0 };
    var daily = ton.storageDay;
    return {
      enabled: true,
      days: days,
      daily: daily,
      amount: daily * days,
      note: '5톤 기준 야외 컨테이너 하루 7천~1만원, 실내 항온·항습 창고는 하루 1만~1만5천원 수준입니다.'
    };
  }

  /* ── 사다리차 ─────────────────────────────────────────────── */
  function ladderPrice(floor, tonId) {
    var f = Math.round(num(floor, 1));
    var ton = tonOf(tonId);
    if (f < 1) f = 1;
    var price = LADDER_5T[LADDER_5T.length - 1].price;
    for (var i = 0; i < LADDER_5T.length; i++) {
      if (f <= LADDER_5T[i].maxFloor) {
        price = LADDER_5T[i].price;
        break;
      }
    }
    if (price <= 0) return { floor: f, price: 0, negotiate: false, enabled: false };
    var adjusted = Math.max(0, price + ton.ladderOffset);
    return {
      floor: f,
      price: adjusted,
      base5t: price,
      offset: ton.ladderOffset,
      negotiate: f >= 25,
      enabled: true
    };
  }

  /**
   * @param {Object} o {tonId, fromFloor, fromOn, toFloor, toOn}
   *        fromOn/toOn 이 true 일 때만 그 쪽 사다리차를 더합니다(처음 화면은 0회).
   */
  function ladderCost(o) {
    var opts = o || {};
    var fromOn = opts.fromOn === true && num(opts.fromFloor, 1) > 1;
    var toOn = opts.toOn === true && num(opts.toFloor, 1) > 1;
    var from = fromOn ? ladderPrice(opts.fromFloor, opts.tonId) : { floor: Math.round(num(opts.fromFloor, 1)), price: 0, enabled: false, negotiate: false };
    var to = toOn ? ladderPrice(opts.toFloor, opts.tonId) : { floor: Math.round(num(opts.toFloor, 1)), price: 0, enabled: false, negotiate: false };
    return {
      from: from,
      to: to,
      total: from.price + to.price,
      count: (from.price > 0 ? 1 : 0) + (to.price > 0 ? 1 : 0),
      negotiate: !!(from.negotiate || to.negotiate)
    };
  }

  /* ── 입주청소 ─────────────────────────────────────────────── */
  /**
   * @param {Object} o {enabled, pyeong, unit}
   *        enabled 를 true 로 줘야 더합니다(처음 화면 미포함).
   */
  function cleaningCost(o) {
    var opts = o || {};
    var pyeong = clamp(num(opts.pyeong, 24), LIMITS.pyeong.min, LIMITS.pyeong.max);
    var unit = clamp(num(opts.unit, CLEANING.unit), LIMITS.unit.min, LIMITS.unit.max);
    var enabled = opts.enabled === true;
    var raw = Math.round(pyeong * unit);
    var amount = enabled ? Math.max(CLEANING.minCharge, raw) : 0;
    var minApplied = enabled && raw < CLEANING.minCharge;
    return {
      enabled: enabled,
      pyeong: pyeong,
      unit: unit,
      raw: raw,
      minCharge: CLEANING.minCharge,
      minApplied: minApplied,
      amount: amount,
      effectiveUnit: pyeong > 0 ? Math.round(amount / pyeong) : 0
    };
  }

  /* ── 도배 ─────────────────────────────────────────────────── */
  /**
   * @param {Object} o {pyeong, kindId, amount} — amount 를 주면 그 금액을 그대로 씁니다(직접 입력).
   */
  function wallpaperCost(o) {
    var opts = o || {};
    var pyeong = clamp(num(opts.pyeong, 24), LIMITS.pyeong.min, LIMITS.pyeong.max);
    var kind = wallpaperOf(opts.kindId);
    var custom = opts.amount != null && isFinite(num(opts.amount, NaN));
    var amount = custom
      ? clamp(Math.round(num(opts.amount, 0)), 0, LIMITS.extra.max)
      : (kind.id === 'none' ? 0 : Math.round(pyeong * kind.unit));
    return {
      kindId: custom && amount > 0 ? 'custom' : kind.id,
      pyeong: pyeong,
      unit: custom ? (pyeong > 0 ? Math.round(amount / pyeong) : 0) : kind.unit,
      amount: amount,
      custom: custom
    };
  }

  /* ── 중개보수 ─────────────────────────────────────────────── */
  function convertDealAmount(o) {
    var opts = o || {};
    var deposit = Math.max(0, num(opts.deposit, 0));
    var monthly = Math.max(0, num(opts.monthly, 0));
    if (monthly <= 0) return { amount: deposit, converted: false, multiplier: 0 };
    var times100 = deposit + monthly * 100;
    if (times100 < 50000000) {
      return { amount: Math.round(deposit + monthly * 70), converted: true, multiplier: 70, times100: times100 };
    }
    return { amount: Math.round(times100), converted: true, multiplier: 100, times100: times100 };
  }

  function brokerageBracket(dealType, amount) {
    var table = dealType === 'sale' ? BROKER.sale : BROKER.rent;
    for (var i = 0; i < table.length; i++) {
      if (amount < table[i].limit) return table[i];
    }
    return table[table.length - 1];
  }

  /**
   * @param {Object} o {dealType, deposit, monthly, vat}
   */
  function brokerageCost(o) {
    var opts = o || {};
    var dealType = 'none';
    for (var i = 0; i < BROKER.dealTypes.length; i++) {
      if (BROKER.dealTypes[i].id === opts.dealType) dealType = opts.dealType;
    }
    var converted = dealType === 'wolse'
      ? convertDealAmount(opts)
      : { amount: Math.max(0, num(opts.deposit, 0)), converted: false, multiplier: 0 };
    var amount = clamp(converted.amount, 0, LIMITS.amount.max);
    if (dealType === 'none' || amount <= 0) {
      return {
        dealType: dealType,
        dealAmount: amount,
        rate: 0, cap: 0, limit: 0,
        base: 0, vat: 0, total: 0,
        capped: false, converted: converted.converted,
        multiplier: converted.multiplier
      };
    }
    if (dealType === 'sale') converted = { amount: amount, converted: false, multiplier: 0 };
    var b = brokerageBracket(dealType, amount);
    var gross = Math.floor(amount * b.rate / 100);
    var base = b.cap > 0 ? Math.min(gross, b.cap) : gross;
    var vat = opts.vat ? Math.floor(base * BROKER.vat) : 0;
    return {
      dealType: dealType,
      dealAmount: amount,
      rate: b.rate,
      limit: b.limit,
      cap: b.cap,
      gross: gross,
      base: base,
      capped: b.cap > 0 && gross > b.cap,
      vat: vat,
      total: base + vat,
      converted: converted.converted,
      multiplier: converted.multiplier
    };
  }

  /* ── 한 번에 계산 ─────────────────────────────────────────── */
  function evaluate(o) {
    var opts = o || {};
    var pyeong = clamp(num(opts.pyeong, 24), LIMITS.pyeong.min, LIMITS.pyeong.max);
    var tonId = opts.tonId && TONS.some(function (t) { return t.id === opts.tonId; }) ? opts.tonId : recommendedTon(pyeong);
    var typeId = typeOf(opts.typeId).id;
    var moving = movingCost({
      tonId: tonId, typeId: typeId, distanceId: opts.distanceId,
      peak: opts.peak, weekend: opts.weekend, sonnal: opts.sonnal, quote: opts.quote
    });
    var storage = storageCost({ tonId: tonId, typeId: typeId, days: opts.storageDays });
    var ladder = ladderCost({
      tonId: tonId,
      fromFloor: opts.fromFloor, fromOn: opts.ladderFrom,
      toFloor: opts.toFloor, toOn: opts.ladderTo
    });
    var cleaning = cleaningCost({ enabled: opts.cleaning, pyeong: pyeong, unit: opts.cleaningUnit });
    var wallpaper = wallpaperCost({ pyeong: pyeong, kindId: opts.wallpaperId, amount: opts.wallpaperAmount });
    var applianceAmount = opts.applianceAmount != null
      ? clamp(Math.round(num(opts.applianceAmount, 0)), 0, LIMITS.extra.max)
      : applianceOf(opts.applianceId).amount;
    var broker = brokerageCost({
      dealType: opts.dealType, deposit: opts.dealAmount, monthly: opts.monthly, vat: opts.brokerVat
    });
    var reservePct = clamp(num(opts.reservePct, 0), LIMITS.reservePct.min, LIMITS.reservePct.max) / 100;
    var extraCost = clamp(Math.round(num(opts.extraCost, 0)), 0, LIMITS.extra.max);

    var movingRelated = moving.total + storage.amount + ladder.total + cleaning.amount + wallpaper.amount + applianceAmount + extraCost;
    var reserve = Math.round(movingRelated * reservePct);
    var total = movingRelated + reserve + broker.total;

    /* 예상 범위: 이사비의 공개 시세 최소·최대만 반영하고 나머지는 같은 값으로 둡니다. */
    var totalLow = total - moving.total + moving.low;
    var totalHigh = total - moving.total + moving.high;
    var savings = moving.surchargeAmount;

    return {
      date: DATA_DATE,
      pyeong: pyeong,
      tonId: tonId,
      typeId: typeId,
      recommendedTonId: recommendedTon(pyeong),
      moving: moving,
      storage: storage,
      ladder: ladder,
      cleaning: cleaning,
      wallpaper: wallpaper,
      appliance: { amount: applianceAmount },
      extraCost: extraCost,
      broker: broker,
      reservePct: Math.round(reservePct * 1000) / 10,
      reserveBase: movingRelated,
      reserve: reserve,
      subtotal: movingRelated,
      total: total,
      totalLow: totalLow,
      totalHigh: totalHigh,
      savings: savings,
      shares: {
        moving: total > 0 ? pct(moving.total / total) : 0,
        ladder: total > 0 ? pct(ladder.total / total) : 0,
        cleaning: total > 0 ? pct(cleaning.amount / total) : 0,
        broker: total > 0 ? pct(broker.total / total) : 0
      }
    };
  }

  /* ── D-30 ~ 당일 준비 체크리스트 ───────────────────────────── */
  var CHECKLIST = [
    {
      id: 'd30', label: 'D-30 · 한 달 전', hint: '날짜와 업체를 먼저 고정합니다',
      items: [
        { id: 'c-plan-date', text: '이사 날짜 확정', help: '입주일과 잔금일, 기존 집 계약 만료일을 맞춰 봅니다. 손 없는 날·주말·월말은 2~3주 일찍 예약이 찹니다.' },
        { id: 'c-quote', text: '이삿짐센터 2~3곳 방문 견적 비교', help: '전화 견적보다 방문 견적이 정확합니다. 사다리차·에어컨·도배 포함 여부를 같은 조건으로 맞춰 받으세요.' },
        { id: 'c-contract', text: '이사 계약서 확인', help: '추가요금 조건, 작업 인원, 파손 보상, 날짜 변경·취소 규정을 서면으로 남깁니다.' },
        { id: 'c-office', text: '관리사무소에 이사 신고·엘리베이터 예약', help: '이사 시간대, 주차, 엘리베이터 사용료(5만~20만원)와 보양 여부를 확인합니다.' },
        { id: 'c-cleaning-book', text: '입주청소 예약', help: '이사 전날이나 당일 오전에 끝나도록 잡습니다. 신축은 분진 제거가 포함됐는지 확인하세요.' },
        { id: 'c-wallpaper', text: '도배·장판 일정 잡기', help: '공실일 때 시공해야 싸고 깔끔합니다. 철거·천장 포함 여부를 견적서에 적습니다.' },
        { id: 'c-appliance-book', text: '에어컨 이전설치 예약', help: '성수기는 예약이 밀립니다. 벽걸이 19만~23만, 스탠드 31만~33만원 선입니다.' }
      ]
    },
    {
      id: 'd14', label: 'D-14 · 2주 전', hint: '주소와 시설을 옮깁니다',
      items: [
        { id: 'c-utility', text: '전기·가스·수도·인터넷 이전 신청', help: '가스는 이사 전날까지 접수해야 당일 연결이 됩니다. 인터넷은 설치 기사 일정이 밀릴 수 있습니다.' },
        { id: 'c-address', text: '주소 변경: 은행·카드·보험·통신', help: '카드·보험은 앱에서, 통신은 대리점이나 고객센터에서 바꿉니다.' },
        { id: 'c-post', text: '우체국 주소 이전 서비스 신청', help: '인터넷우체국에서 무료로 신청하면 3개월 동안 새 주소로 전달됩니다.' },
        { id: 'c-school', text: '어린이집·학교 전학 상담', help: '학기 중 전학은 담임·급식·방과후 일정을 함께 확인합니다.' },
        { id: 'c-rental', text: '정수기·비데·렌탈 이전 설치', help: '렌탈사마다 이전 설치비와 면제 조건이 다릅니다.' },
        { id: 'c-deposit', text: '보증금 반환·대출 일정 확인', help: '잔금일과 보증금 반환일이 겹치면 하루라도 여유를 둡니다.' },
        { id: 'c-dispose', text: '안 쓰는 가구·가전 처분', help: '대형폐기물은 지자체 신고 후 스티커를 붙입니다. 짐을 10% 줄이면 톤수가 내려갈 수 있습니다.' }
      ]
    },
    {
      id: 'd7', label: 'D-7 · 일주일 전', hint: '포장과 서류를 준비합니다',
      items: [
        { id: 'c-box', text: '포장 용품 준비', help: '박스·에어캡·테이프·라벨지. 반포장·용달은 직접 포장해야 합니다.' },
        { id: 'c-docs', text: '귀중품·서류 따로 보관', help: '신분증, 계약서, 통장, 현금, 귀금속은 따로 가방에 넣어 직접 옮깁니다.' },
        { id: 'c-subscription', text: '구독·배달 앱 주소 변경', help: '정기배송은 하루라도 어긋나면 엉뚱한 집에 도착합니다.' },
        { id: 'c-parking', text: '이사 당일 주차·동선 확인', help: '5톤 트럭이 들어올 수 있는지, 진입로 폭과 지하주차장 높이를 확인합니다.' },
        { id: 'c-food', text: '냉장고·김치냉장고 비우기 시작', help: '전날 전원을 끄고 물기를 닦아야 냄새와 곰팡이를 막습니다.' }
      ]
    },
    {
      id: 'd1', label: 'D-1 · 하루 전', hint: '마무리와 잔금을 챙깁니다',
      items: [
        { id: 'c-fridge-off', text: '냉장고 전원 끄고 성에 제거', help: '이사 4시간 전에는 전원을 끄고, 문은 열어 둔 채 옮깁니다.' },
        { id: 'c-washer', text: '세탁기·건조기 물 빼기', help: '잔수가 남으면 운반 중 새어 나옵니다.' },
        { id: 'c-label', text: '박스마다 방 이름·내용물 라벨', help: '"주방/그릇"처럼 적으면 새 집에서 바로 풀 수 있습니다.' },
        { id: 'c-cash', text: '이사비 잔금·현금 준비', help: '카드 수수료나 당일 추가금을 대비해 현금도 조금 준비합니다.' },
        { id: 'c-phone', text: '휴대폰 충전·간식 준비', help: '당일은 하루 종일 서 있어 체력이 먼저 떨어집니다.' }
      ]
    },
    {
      id: 'd0', label: '이사 당일', hint: '확인하고 기록으로 남깁니다',
      items: [
        { id: 'c-meter', text: '전기·가스·수도 계량기 검침 사진', help: '이사 전후 검침값을 찍어 두면 요금 분쟁을 막을 수 있습니다.' },
        { id: 'c-check-damage', text: '가전·가구 파손 확인', help: '옮기기 전과 후 사진을 찍고, 파손은 그 자리에서 이사팀장에게 말합니다.' },
        { id: 'c-receipt', text: '영수증·계약서 보관', help: '보상 청구와 연말정산(이사비 공제는 조건부)에 필요합니다.' },
        { id: 'c-junip', text: '전입신고·확정일자', help: '잔금 치른 뒤 주민센터나 정부24에서 신고합니다. 확정일자는 보증금 보호의 기본입니다.' },
        { id: 'c-doorlock', text: '도어락 비밀번호 변경', help: '이전 세입자·중개사가 아는 비밀번호를 그대로 쓰지 마세요.' },
        { id: 'c-settle', text: '공과금 정산·분리배출', help: '나가는 집의 마지막 고지서와 관리비를 정산하고, 남은 짐은 규칙대로 버립니다.' }
      ]
    }
  ];

  function checklistItems() {
    var out = [];
    CHECKLIST.forEach(function (phase) {
      phase.items.forEach(function (item) {
        out.push({ phase: phase.id, phaseLabel: phase.label, id: item.id, text: item.text, help: item.help });
      });
    });
    return out;
  }

  root.MovingCalc = {
    DATA_DATE: DATA_DATE,
    TONS: TONS,
    TYPES: TYPES,
    DISTANCES: DISTANCES,
    SURCHARGE: SURCHARGE,
    LADDER_5T: LADDER_5T,
    CLEANING: CLEANING,
    WALLPAPER: WALLPAPER,
    APPLIANCE: APPLIANCE,
    BROKER: BROKER,
    LIMITS: LIMITS,
    EXAMPLE_FILL: EXAMPLE_FILL,
    CHECKLIST: CHECKLIST,
    checklistItems: checklistItems,
    tonOf: tonOf,
    typeOf: typeOf,
    distanceOf: distanceOf,
    wallpaperOf: wallpaperOf,
    applianceOf: applianceOf,
    recommendedTon: recommendedTon,
    surchargeInfo: surchargeInfo,
    movingCost: movingCost,
    storageCost: storageCost,
    ladderPrice: ladderPrice,
    ladderCost: ladderCost,
    cleaningCost: cleaningCost,
    wallpaperCost: wallpaperCost,
    convertDealAmount: convertDealAmount,
    brokerageBracket: brokerageBracket,
    brokerageCost: brokerageCost,
    evaluate: evaluate,
    clamp: clamp,
    roundWon: roundWon
  };
})(typeof window !== 'undefined' ? window : this);
