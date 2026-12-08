/*!
 * calc.js — 해외여행 경비 · 환전 · 면세 계산 엔진 (47호)
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.TravelBudgetCalc 로 노출합니다.
 *
 * 근거
 *  - 환율: 고정 참고값입니다. 실시간 시세가 아니므로 여행 전 은행·카드사 고시 환율로 바꿔 쓰도록
 *    화면에서 직접 수정할 수 있게 했습니다(calc.js 의 CURRENCIES 는 초기값일 뿐).
 *  - 환전 수수료: 은행 현찰 살 때 스프레드를 기준으로, 우대율만큼 깎아 계산합니다.
 *    비용 = 환전 금액 × 스프레드(%) × (1 − 우대율(%)/100). 트래블카드는 환전·해외결제 수수료 0% 기준입니다.
 *  - 면세: 여행자 1명당 기본면세범위 미화 800달러(여행자 및 승무원 휴대품 통관에 관한 고시 제18조①).
 *    술 2ℓ 이하·400달러 이하, 담배 200개비, 향수 100㎖는 800달러와 별도 면세(같은 고시 제19조①).
 *    초과분은 총 과세대상 물품가가 미화 1,000달러 이하일 때 단일 간이세율 20%(부가세 포함,
 *    관세법 시행령 별표2 제4호)로 계산하고, 1,000달러를 넘으면 품목별 간이세율(의류·신발 25%,
 *    귀금속·고급시계 55% 등)이 적용된다는 점을 화면에서 경고합니다.
 *    자진신고하면 관세의 30%(20만원 한도)를 감면하고, 미신고 적발 시 납부세액의 40% 가산세가 붙습니다.
 *  - 미성년자는 술·담배 면세범위가 없고, 기본면세 800달러는 적용됩니다.
 *
 * 단순화한 부분 (화면 고지와 동일)
 *  - 항공권·숙박·현지 경비는 사용자가 넣은 1인/1박 단가에 인원·일수를 곱하는 방식입니다.
 *    유류할증료·리조트피·관광세·팁은 단가에 포함해 넣도록 안내했습니다.
 *  - 아동 요금은 항공권에만 비율(기본 80%)로 적용하고, 현지 경비는 성인과 같은 단가를 씁니다.
 *  - 환전 수수료는 스프레드만 반영합니다. 현지 ATM 운영사 수수료, DCC(원화결제) 수수료,
 *    카드 브랜드 수수료는 반영하지 않았습니다.
 *  - 면세 세액은 일반 물품 20% 단일 간이세율 기준이고, 주류·담배·향수와 고가 품목의
 *    개별 세율은 계산하지 않습니다(안내만).
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RATE = {
    dutyFreeLimitUsd: 800,      // 1인당 기본면세범위
    dutyRate: 20,               // 단일 간이세율(부가세 포함)
    simpleDutyLimitUsd: 1000,   // 이 금액 이하일 때 단일 간이세율
    selfReportDiscount: 30,     // 자진신고 관세 감면율
    selfReportCap: 200000,      // 감면 한도(원)
    undeclaredPenalty: 40,      // 미신고 적발 가산세
    liquorLiter: 2,             // 술 면세 용량
    liquorUsd: 400,             // 술 면세 가격
    cigaretteSticks: 200,       // 담배 면세 개비
    perfumeMl: 100,             // 향수 면세 용량
    childFlightRate: 80,        // 아동 항공권 기본 비율
    cashShare: 70,              // 현금 환전 비중 기본값
    airportRate: 50,            // 공항 환전 기본 우대율
    bankRate: 70,               // 은행·모바일 환전 기본 우대율
    privateRate: 85,            // 사설 환전소 기본 우대율
    usdKrw: 1312.34             // 면세 계산용 달러 환율 기본값 (2026-12-08 기준)
  };

  /* 현지 통화 — unit 개당 krw 원. spread 는 매매기준율 대비 현찰 스프레드(%). */
  var CURRENCIES = [
    { code: 'JPY', name: '일본 엔', symbol: '¥', suffix: '엔', unit: 100, krw: 818.6, decimals: 0, spread: 1.75 },
    { code: 'VND', name: '베트남 동', symbol: '₫', suffix: '동', unit: 1000, krw: 50.6, decimals: 0, spread: 2.5 },
    { code: 'THB', name: '태국 바트', symbol: '฿', suffix: '바트', unit: 1, krw: 38.77, decimals: 0, spread: 2.5 },
    { code: 'TWD', name: '대만 달러', symbol: 'NT$', suffix: '대만달러', unit: 1, krw: 39.79, decimals: 0, spread: 2.5 },
    { code: 'EUR', name: '유로', symbol: '€', suffix: '유로', unit: 1, krw: 1426.53, decimals: 0, spread: 1.75 },
    { code: 'USD', name: '미국 달러', symbol: '$', suffix: '달러', unit: 1, krw: 1312.34, decimals: 0, spread: 1.75 }
  ];

  /* 여행지 프리셋 — 기본 환율·1일 평균 식비/교통/입장료·항공권·숙박 가이드 */
  var PRESETS = [
    {
      id: 'tokyo', label: '도쿄·오사카', flag: '🗼', currency: 'JPY',
      flight: 450000, hotelNight: 160000,
      food: 45000, transit: 12000, sight: 12000, shopping: 150000, buffer: 200000,
      tip: '일본은 아직 현금 쓰는 가게가 많아요. 교통은 Suica·ICOCA, 결제는 트래블카드 조합이 편합니다.'
    },
    {
      id: 'fukuoka', label: '후쿠오카', flag: '🍜', currency: 'JPY',
      flight: 320000, hotelNight: 130000,
      food: 38000, transit: 8000, sight: 8000, shopping: 120000, buffer: 150000,
      tip: '2박 3일로 많이 다녀요. 하카타·텐진 안에서 움직이면 교통비가 적게 듭니다.'
    },
    {
      id: 'vietnam', label: '베트남 다낭·호치민', flag: '🏍️', currency: 'VND',
      flight: 620000, hotelNight: 90000,
      food: 22000, transit: 6000, sight: 9000, shopping: 100000, buffer: 150000,
      tip: '그랩이 싸서 택시보다 편해요. 호텔·투어는 카드, 시장·노점은 동 현금이 편합니다.'
    },
    {
      id: 'thailand', label: '태국 방콕·푸껫', flag: '🐘', currency: 'THB',
      flight: 650000, hotelNight: 90000,
      food: 25000, transit: 6000, sight: 9000, shopping: 120000, buffer: 150000,
      tip: '방콕은 BTS·MRT, 푸껫은 그랩을 씁니다. 팁 문화가 있어 바트 소액권을 챙기세요.'
    },
    {
      id: 'taiwan', label: '대만 타이베이', flag: '🏮', currency: 'TWD',
      flight: 480000, hotelNight: 110000,
      food: 30000, transit: 5000, sight: 8000, shopping: 100000, buffer: 150000,
      tip: '야시장은 현금, 편의점·지하철은 이지카드가 편해요. 3박 4일이 가장 흔합니다.'
    },
    {
      id: 'europe', label: '유럽 파리·로마', flag: '🏛️', currency: 'EUR',
      flight: 1250000, hotelNight: 220000,
      food: 65000, transit: 15000, sight: 22000, shopping: 250000, buffer: 350000,
      tip: '도시세·팁·예약 수수료가 붙어요. 유로 현금은 100~200유로만 들고 다니는 편이 안전합니다.'
    },
    {
      id: 'usa', label: '미주 뉴욕·LA', flag: '🗽', currency: 'USD',
      flight: 1450000, hotelNight: 230000,
      food: 60000, transit: 20000, sight: 22000, shopping: 300000, buffer: 400000,
      tip: '식당 팁 18~20%, 세금 별도 표기가 기본이에요. 숙박비에 리조트피가 붙는지 확인하세요.'
    },
    {
      id: 'custom', label: '직접 입력', flag: '✏️', currency: '',
      flight: null, hotelNight: null,
      food: null, transit: null, sight: null, shopping: null, buffer: null,
      tip: '입력한 값을 그대로 두고 통화와 환율만 바꿉니다. 현지에서 실제로 쓴 단가를 넣어 보세요.'
    }
  ];

  /* 출국 전 체크리스트 — offset 은 출국일 며칠 전까지 하면 좋은지 */
  var CHECKLIST = [
    { id: 'passport', offset: 30, title: '여권 유효기간 6개월 이상 확인', desc: '출국일 기준 6개월 이상 남아야 합니다. 비자·ESTA·eTA 필요 여부도 함께 봅니다.' },
    { id: 'book', offset: 21, title: '항공권·숙소 예약 확정', desc: '무료 취소 기한, 조식·체크인 시간, 공항에서 숙소까지 이동 수단을 메모해 두세요.' },
    { id: 'insurance', offset: 14, title: '여행자보험 가입', desc: '해외 의료비·휴대품 손해·항공 지연 담보를 비교하세요. 가족 동반이면 인원수만큼 가입합니다.' },
    { id: 'sim', offset: 14, title: 'eSIM·유심·로밍 준비', desc: '로밍보다 eSIM이 보통 쌉니다. 데이터 용량과 현지 번호 포함 여부를 확인하세요.' },
    { id: 'card', offset: 10, title: '트래블카드 신청·충전', desc: '발급에 3~5일 걸립니다. 해외결제·ATM 인출 한도와 무료 환전 통화를 앱에서 확인하세요.' },
    { id: 'pass', offset: 8, title: '교통패스·입장권 예약', desc: '지하철 패스, 테마파크·미술관 입장권은 날짜 지정 예약이 필요할 수 있습니다.' },
    { id: 'cash', offset: 5, title: '현금 환전·소액권 준비', desc: '시장·버스·팁처럼 카드가 안 되는 곳을 위해 현지 통화 소액권을 섞어 두세요.' },
    { id: 'med', offset: 3, title: '상비약·면세한도·반입금지 확인', desc: '처방약은 영문 처방전, 육류·과일은 반입 금지입니다. 1인 800달러 면세한도도 챙기세요.' },
    { id: 'pack', offset: 1, title: '짐·서류 최종 점검', desc: '여권·항공권·숙소 주소를 캡처해 두고 공항까지 이동 시간을 다시 확인하세요.' },
    { id: 'airport', offset: 0, title: '공항 2~3시간 전 도착', desc: '국제선 체크인은 출발 60분 전 마감이 보통입니다. 탑승수속·면세점 시간을 넉넉히 두세요.' }
  ];

  /* ── 공통 유틸 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  /** 값이 아예 없을 때만 기본값, 숫자로 읽을 수 없는 값은 0 */
  function numOr(v, fallback) {
    if (v === undefined || v === null || v === '') return fallback;
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : 0;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function won(n) { return Math.round(n); }
  function max0(n) { return Math.max(0, n); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function currency(code) {
    for (var i = 0; i < CURRENCIES.length; i++) {
      if (CURRENCIES[i].code === code) return CURRENCIES[i];
    }
    return CURRENCIES[0];
  }

  function preset(id) {
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === id) return PRESETS[i];
    }
    return PRESETS[0];
  }

  /** 입력값을 안전한 범위로 정리 */
  function normalize(input) {
    var i = input || {};
    var cur = currency(i.currency || 'JPY');

    var adults = Math.round(clamp(num(i.adults, 2), 1, 12));
    var children = Math.round(clamp(num(i.children, 0), 0, 12));
    var nights = Math.round(clamp(num(i.nights, 3), 0, 60));
    var rooms = Math.round(clamp(num(i.rooms, 1), 1, 20));

    var unit = num(i.fxUnit, cur.unit);
    if (!(unit > 0)) unit = cur.unit;
    var krw = num(i.fxKrw, cur.krw);
    if (!(krw > 0)) krw = cur.krw;

    return {
      preset: i.preset || 'tokyo',
      currency: cur.code,
      adults: adults,
      children: children,
      people: adults + children,
      nights: nights,
      days: nights + 1,
      rooms: rooms,
      flight: max0(numOr(i.flight, 450000)),
      childRate: clamp(numOr(i.childRate, RATE.childFlightRate), 0, 200),
      hotelNight: max0(numOr(i.hotelNight, 160000)),
      food: max0(numOr(i.food, 45000)),
      transit: max0(numOr(i.transit, 12000)),
      sight: max0(numOr(i.sight, 12000)),
      shopping: max0(numOr(i.shopping, 150000)),
      buffer: max0(numOr(i.buffer, 200000)),
      fxUnit: unit,
      fxKrw: krw,
      fxCode: cur.code,
      fxSuffix: cur.suffix,
      fxSymbol: cur.symbol,
      spread: clamp(num(i.spread, cur.spread), 0, 10),
      dutyUsd: max0(numOr(i.dutyUsd, 600)),
      usdKrw: clamp(num(i.usdKrw, RATE.usdKrw), 500, 3000),
      cashShare: clamp(num(i.cashShare, RATE.cashShare), 0, 100),
      airportRate: clamp(num(i.airportRate, RATE.airportRate), 0, 100),
      bankRate: clamp(num(i.bankRate, RATE.bankRate), 0, 100),
      privateRate: clamp(num(i.privateRate, RATE.privateRate), 0, 100),
      departure: i.departure || ''
    };
  }

  /* ── 환율 변환 ───────────────────────────────────────────── */
  /** 원화 → 현지 통화 (unit 기준 아님, 실제 통화 단위) */
  function toLocal(krw, p) {
    var perUnit = p.fxKrw / p.fxUnit;   // 1 현지통화 = perUnit 원
    if (!(perUnit > 0)) return 0;
    return krw / perUnit;
  }
  /** 현지 통화 → 원화 */
  function toKrw(local, p) {
    var perUnit = p.fxKrw / p.fxUnit;
    return local * perUnit;
  }

  /* ── 경비 계산 ───────────────────────────────────────────── */
  function calc(input) {
    var p = normalize(input);
    var people = p.people;

    var perChild = p.flight * p.childRate / 100;
    var flight = {
      perAdult: won(p.flight),
      perChild: won(perChild),
      adults: won(p.flight * p.adults),
      children: won(perChild * p.children),
      total: won(p.flight * p.adults + perChild * p.children)
    };

    var hotel = {
      perNight: won(p.hotelNight),
      nights: p.nights,
      rooms: p.rooms,
      total: won(p.hotelNight * p.nights * p.rooms)
    };

    var local = {
      food: won(p.food * people * p.days),
      transit: won(p.transit * people * p.days),
      sight: won(p.sight * people * p.days),
      shopping: won(p.shopping * people),
      buffer: won(p.buffer),
      perPersonDaily: won(p.food + p.transit + p.sight),
      daily: won((p.food + p.transit + p.sight) * people)
    };
    local.total = local.food + local.transit + local.sight + local.shopping + local.buffer;

    var total = flight.total + hotel.total + local.total;
    var perPerson = total / people;

    var breakdown = [
      { key: 'flight', label: '항공권', hint: people + '명', amount: flight.total },
      { key: 'hotel', label: '숙박', hint: p.nights + '박 × ' + p.rooms + '실', amount: hotel.total },
      { key: 'food', label: '식비', hint: p.days + '일', amount: local.food },
      { key: 'transit', label: '교통', hint: p.days + '일', amount: local.transit },
      { key: 'sight', label: '입장료·관광', hint: p.days + '일', amount: local.sight },
      { key: 'shopping', label: '쇼핑·기념품', hint: people + '명', amount: local.shopping },
      { key: 'buffer', label: '예비비', hint: '돌발 지출', amount: local.buffer }
    ];
    breakdown.forEach(function (row) {
      row.pct = total > 0 ? row.amount / total * 100 : 0;
    });

    var fx = fxCompare(local.total, p);

    return {
      input: p,
      people: people,
      adults: p.adults,
      children: p.children,
      nights: p.nights,
      days: p.days,
      rooms: p.rooms,
      tripLabel: people + '인 · ' + p.nights + '박 ' + p.days + '일',
      flight: flight,
      hotel: hotel,
      local: local,
      total: won(total),
      perPerson: won(perPerson),
      dailyLocal: local.daily,
      dailyLocalPerPerson: local.perPersonDaily,
      localTotalLocal: toLocal(local.total, p),
      dailyLocalLocal: toLocal(local.daily, p),
      totalLocalLocal: toLocal(total, p),
      breakdown: breakdown,
      fx: fx,
      duty: dutyFree(p.dutyUsd, people, p.usdKrw),
      currency: {
        code: p.fxCode, suffix: p.fxSuffix, symbol: p.fxSymbol,
        unit: p.fxUnit, krw: p.fxKrw,
        perUnit: p.fxKrw / p.fxUnit,
        spread: p.spread
      }
    };
  }

  /* ── 환전 수단 비교 ──────────────────────────────────────── */
  /**
   * 현지에서 쓸 돈 중 현금 환전 비중만큼을 각 수단으로 바꿨을 때의 비용.
   * 비용 = 환전 금액 × 스프레드% × (1 − 우대율/100)
   */
  function fxCompare(localTotalKrw, p) {
    var amount = max0(localTotalKrw) * p.cashShare / 100;
    var spread = p.spread / 100;

    function cost(rate) {
      return won(amount * spread * (1 - clamp(rate, 0, 100) / 100));
    }

    var methods = [
      { key: 'travel', label: '트래블카드', rate: 100, cost: 0, note: '환전·해외결제 수수료 0%' },
      { key: 'airport', label: '공항 환전창구', rate: p.airportRate, cost: cost(p.airportRate), note: '우대 ' + p.airportRate + '%' },
      { key: 'bank', label: '은행·모바일 환전', rate: p.bankRate, cost: cost(p.bankRate), note: '우대 ' + p.bankRate + '%' },
      { key: 'private', label: '사설 환전소', rate: p.privateRate, cost: cost(p.privateRate), note: '우대 ' + p.privateRate + '%' }
    ];

    var cheapest = methods[0];
    methods.forEach(function (m) {
      if (m.cost < cheapest.cost) cheapest = m;
    });
    methods.forEach(function (m) {
      m.extra = m.cost;
      m.total = won(amount + m.cost);
      m.saveVsTravel = m.cost;
      m.diffVsCheapest = m.cost - cheapest.cost;
      m.isBest = m.key === cheapest.key;
    });

    return {
      cashShare: p.cashShare,
      amount: won(amount),
      spreadPct: p.spread,
      methods: methods,
      best: cheapest.key,
      saveAirport: cost(p.airportRate),
      saveBank: cost(p.bankRate),
      savePrivate: cost(p.privateRate),
      maxSaving: Math.max(cost(p.airportRate), cost(p.bankRate), cost(p.privateRate))
    };
  }

  /* ── 면세 한도와 예상 세액 ───────────────────────────────── */
  function dutyFree(usdSpend, people, usdKrw) {
    var ppl = Math.max(1, Math.round(num(people, 1)));
    var spend = max0(num(usdSpend, 0));
    var rate = num(usdKrw, RATE.usdKrw);
    var limit = RATE.dutyFreeLimitUsd * ppl;
    var excessUsd = max0(spend - limit);
    var excessKrw = won(excessUsd * rate);
    var simple = spend <= RATE.simpleDutyLimitUsd;
    // 1,000달러를 넘으면 품목별 간이세율(의류·신발 25%, 귀금속 55% 등)이 적용됩니다.
    // 계산기는 의류·신발 25%로 참고값만 보여 주고, 화면에서 실제보다 적을 수 있다고 알립니다.
    var taxRate = simple ? RATE.dutyRate : 25;
    var tax = won(excessKrw * taxRate / 100);
    var discount = Math.min(won(tax * RATE.selfReportDiscount / 100), RATE.selfReportCap);
    var pay = tax - discount;

    return {
      spendUsd: spend,
      limitUsd: limit,
      perPersonUsd: RATE.dutyFreeLimitUsd,
      excessUsd: excessUsd,
      excessKrw: excessKrw,
      usdKrw: rate,
      over: excessUsd > 0,
      simple: simple,
      taxRate: taxRate,
      estimated: !simple,
      tax: tax,
      discount: discount,
      pay: pay,
      penalty: won(pay * RATE.undeclaredPenalty / 100),
      overPct: limit > 0 ? spend / limit * 100 : 0
    };
  }

  /* ── 날짜·D-day·체크리스트 ───────────────────────────────── */
  function parseDate(s) {
    if (typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function isoDate(dt) {
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  }

  function addDays(dateStr, days) {
    var dt = parseDate(dateStr);
    if (!dt) return null;
    dt.setUTCDate(dt.getUTCDate() + Math.round(days));
    return isoDate(dt);
  }

  function diffDays(fromStr, toStr) {
    var a = parseDate(fromStr), b = parseDate(toStr);
    if (!a || !b) return null;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function dday(departure, today) {
    var d = diffDays(today || DATA_DATE, departure);
    if (d === null) return { days: null, label: '출국일을 넣어 주세요', tone: 'none' };
    if (d === 0) return { days: 0, label: '오늘 출국이에요', tone: 'today' };
    if (d > 0) return { days: d, label: 'D-' + d, tone: d <= 14 ? 'soon' : 'future' };
    return { days: d, label: 'D+' + Math.abs(d), tone: 'past' };
  }

  function checklist(departure, today) {
    var base = today || DATA_DATE;
    var items = CHECKLIST.map(function (it) {
      var due = departure ? addDays(departure, -it.offset) : null;
      var left = due ? diffDays(base, due) : null;
      var status = 'plan';
      if (left !== null) {
        if (left < 0) status = 'past';
        else if (left === 0) status = 'today';
        else if (left <= 3) status = 'soon';
      }
      return {
        id: it.id,
        offset: it.offset,
        title: it.title,
        desc: it.desc,
        due: due,
        daysLeft: left,
        status: status
      };
    });
    return {
      departure: departure || '',
      items: items,
      total: items.length
    };
  }

  /* ══════════════════════════════════════════════════════════
   * 내보내기
   * ══════════════════════════════════════════════════════════ */
  var api = {
    DATA_DATE: DATA_DATE,
    RATE: RATE,
    CURRENCIES: CURRENCIES,
    PRESETS: PRESETS,
    CHECKLIST: CHECKLIST,
    currency: currency,
    preset: preset,
    normalize: normalize,
    calc: calc,
    fxCompare: fxCompare,
    dutyFree: dutyFree,
    toLocal: toLocal,
    toKrw: toKrw,
    dday: dday,
    checklist: checklist,
    parseDate: parseDate,
    isoDate: isoDate,
    addDays: addDays,
    diffDays: diffDays
  };

  root.TravelBudgetCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
