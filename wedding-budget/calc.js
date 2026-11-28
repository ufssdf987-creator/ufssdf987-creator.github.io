/*!
 * calc.js — 결혼 총비용 · 혼인 증여공제 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.WeddingCalc 로 노출합니다.
 *
 * 근거 (2026-11-29 확인. 결혼 비용은 공개 통계·시세, 세금은 현행 법령)
 *  1) 예식장(대관료·식대·기본장식)
 *     · 한국소비자원 참가격 결혼서비스 통계 2026년 9월분: 전국 평균 2,216만원
 *       = 식대 1,360만(61.4%) + 대관료 462만 + 기본장식 78만 + 스드메 317만
 *     · 같은 자료 중간값: 대관료 350만원, 1인당 식대 6만원, 최소보증인원 200명, 스드메 300만원
 *     · 2026년 10월분: 평균 2,112만원(예식장 1,788만 + 스드메 324만). 월별로 조금씩 움직입니다.
 *     · 서울 강남 중간값: 대관료 750만원, 1인 식대 8만8천원 / 서울 강남 외: 대관 580만, 식대 7만6천
 *     · 선택품목 중간값: 생화 꽃장식 256만원(서울 500만), 본식 촬영 75만, 본식 원판 50만,
 *       웨딩케이크 38만, 본식 도우미 30만
 *  2) 스드메: 참가격 제휴업체 품목별 기본가 중간값 스튜디오 140만·드레스 160만·메이크업 82만,
 *     패키지 계약 중간값 300만원. KB국민은행 2025년 조사는 기본금 346만 + 추가옵션 174만 = 520만.
 *     → 프리셋은 패키지 300만(실속)·450만(일반)·600만(프리미엄)과 개별 입력을 함께 둡니다.
 *  3) 예물·예단·이바지·혼수·신혼여행: 듀오 '2026 결혼비용 보고서'(2025년 11월 조사, n=1,000)
 *     · 예식홀 1,460만 · 혼수 1,445만 · 신혼여행 763만 · 예단 1,030만 · 예물 588만
 *       · 웨딩패키지 471만 · 이바지 155만 → 주택 제외 합계 5,912만원
 *     · 주택 포함 총액 3억 8,113만원(주택 3억 2,201만원). 2025년 보고서는 총 3억 6,173만원.
 *  4) 축의금: NH농협은행 2023~2025년 이체 533만 건 분석 평균 11만 7천원(5만 42.3%, 10만 39.7%).
 *     카카오페이 송금 봉투 평균은 2025년에 10만원을 넘었습니다. 기본값 1인 10만원.
 *  5) 증여세 (상속세 및 증여세법, 2026년 11월 현행)
 *     · 혼인·출산 증여재산공제(제53조의2): 혼인신고일 전후 2년 이내 직계존속 증여 1억원.
 *       출산·입양은 출생일·입양신고일부터 2년 이내 1억원. 혼인+출산 합쳐 1억원 한도(§53의2③).
 *       2024년 1월 1일 이후 증여분부터 적용.
 *     · 직계존속 기본공제(§53②): 성년 5천만원(미성년 2천만원), 10년 합산.
 *       혼인·출산 공제액은 이 10년 합산에서 제외합니다.
 *     → 1인 최대 1억 5천만원, 부부가 각자 자기 부모에게 받으면 최대 3억원까지 증여세 0원.
 *       배우자의 부모는 직계존속이 아니라 인척이라 적용되지 않습니다.
 *     · 세율(§56): 1억 이하 10% / 5억 이하 20%(누진 1,000만) / 10억 이하 30%(6,000만)
 *       / 30억 이하 40%(1억 6,000만) / 30억 초과 50%(4억 6,000만)
 *     · 신고세액공제(§69): 기한 내 신고 시 산출세액의 3% (2019년 이후 증여분, 2026년 유지)
 *     · 신고기한(§68): 증여받은 날이 속하는 달의 말일부터 3개월 (반기 신고는 6개월)
 *  6) 정부 고시가 없는 민간 시세이므로 실제 계약 금액과 다를 수 있습니다. 화면에도 같은 안내를 둡니다.
 *
 * 계산식
 *  - 식대 = 1인 식대 × max(하객 수, 최소보증인원)
 *  - 예식장 = 대관료 + 식대 + 장식
 *  - 스드메 = 패키지 금액 또는 스튜디오+드레스+메이크업, 본식 스냅은 별도
 *  - 예식·준비 총액 = 예식장 + 스드메·스냅 + 예물·예단·이바지 + 신혼여행 + 혼수 + 기타 + 예비비
 *  - 총 결혼 비용 = 예식·준비 총액 + 신혼집 보증금
 *  - 내 돈이 나가는 금액 = 예식·준비 총액 + max(0, 보증금 - 대출)
 *  - 실질 본인 부담금 = 내 돈이 나가는 금액 - 예상 축의금
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 예식장 프리셋 (2026 참가격 중간값 기준) ───────────────── */
  var VENUE_PRESETS = [
    { id: 'national', label: '전국 중간값', hall: 3500000, meal: 60000, decor: 780000,
      note: '대관료 350만 · 1인 식대 6만 · 기본장식 78만 (2026년 9월 참가격 중간값)' },
    { id: 'seoul', label: '서울 강남 외', hall: 5800000, meal: 76000, decor: 1000000,
      note: '대관료 580만 · 1인 식대 7만6천 (2026년 참가격 서울 중간값)' },
    { id: 'gangnam', label: '서울 강남', hall: 7500000, meal: 88000, decor: 1500000,
      note: '대관료 750만 · 1인 식대 8만8천 · 생화 장식은 500만까지' },
    { id: 'local', label: '지방 소도시', hall: 1110000, meal: 45000, decor: 500000,
      note: '경상 지역 중간값 대관 111만 · 1인 식대 4만5천' }
  ];

  /* ── 스드메 프리셋 ─────────────────────────────────────────── */
  var SDM_PRESETS = [
    { id: 'package', label: '패키지 300만', total: 3000000,
      studio: 1400000, dress: 1600000, makeup: 820000, note: '2026년 참가격 패키지 중간값' },
    { id: 'standard', label: '패키지 450만', total: 4500000,
      studio: 1900000, dress: 2200000, makeup: 1000000, note: '듀오 2026 웨딩패키지 평균 471만에 가까운 구성' },
    { id: 'premium', label: '패키지 600만', total: 6000000,
      studio: 2500000, dress: 3000000, makeup: 1300000, note: 'KB 2025 조사 기본금+추가옵션 520만보다 높은 프리미엄' },
    { id: 'detail', label: '직접 입력', total: 0,
      studio: 1400000, dress: 1600000, makeup: 820000, note: '스튜디오·드레스·메이크업을 따로 넣습니다' }
  ];

  /* ── 증여세 규칙 ───────────────────────────────────────────── */
  var GIFT = {
    /* 혼인·출산 증여재산공제 (상증법 §53의2). 혼인 1억 + 출산 1억, 합쳐 1억 한도 */
    marriage: 100000000,
    birth: 100000000,
    marriageBirthCap: 100000000,
    /* 직계존속 기본공제 (상증법 §53②). 10년 합산 */
    basicAdult: 50000000,
    basicMinor: 20000000,
    /* 신고세액공제 (상증법 §69) */
    filingCredit: 0.03,
    /* 신고기한 개월 (상증법 §68) */
    filingMonths: 3
  };

  var GIFT_BRACKETS = [
    { limit: 100000000, rate: 0.10, deduction: 0 },
    { limit: 500000000, rate: 0.20, deduction: 10000000 },
    { limit: 1000000000, rate: 0.30, deduction: 60000000 },
    { limit: 3000000000, rate: 0.40, deduction: 160000000 },
    { limit: Infinity, rate: 0.50, deduction: 460000000 }
  ];

  /* ── 2026년 평균 참고치 (화면의 '평균 예시 채우기' 버튼에서만 사용) ──
     앱은 0원에서 시작하고, 사용자가 자기 견적을 넣는 것이 원칙입니다.
     아래 값은 '요즘 평균이 궁금할 때' 눌러 보는 참고 예시일 뿐입니다. */
  var AVERAGE_FILL = {
    guests: 200,
    guaranteed: 200,
    mealPerGuest: 60000,
    hallFee: 3500000,
    decor: 780000,
    sdmPackage: 3000000,
    studio: 1400000,
    dress: 1600000,
    makeup: 820000,
    snap: 750000,
    jewelry: 5880000,
    yedan: 10300000,
    yibaji: 1550000,
    honeymoon: 7630000,
    appliance: 8000000,
    furniture: 5000000,
    living: 1450000,
    deposit: 300000000,
    loan: 100000000,
    rate: 3.5,
    giftPerGuest: 100000,
    giftExtra: 0,
    groomSupport: 100000000,
    brideSupport: 100000000,
    groomPrior: 0,
    bridePrior: 0,
    etcCost: 0,
    reservePct: 5
  };

  /* ── 세금 혜택 (2026년 11월 현행) ─────────────────────────
     · 결혼(혼인)세액공제: 조세특례제한법 §92. 2024.1.1~2026.12.31 혼인신고분,
       1인 50만원, 생애 1회, 혼인신고한 해의 종합소득산출세액에서 공제.
     · 혼인·출산 증여재산공제: 상증법 §53의2. 1억원(출산과 합산 1억 한도). */
  var BENEFIT = {
    marriageTaxCredit: 500000,
    marriageTaxCreditCouple: 1000000
  };

  var LIMITS = {
    guests: { min: 0, max: 2000 },
    guaranteed: { min: 0, max: 2000 },
    meal: { min: 0, max: 1000000 },
    amount: { min: 0, max: 3000000000 },
    gift: { min: 0, max: 10000000 },
    share: { min: 0, max: 100 },
    reservePct: { min: 0, max: 30 },
    support: { min: 0, max: 1000000000 }
  };

  /* ── 공통 도우미 ───────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function pct(v) {
    return Math.round(v * 1000) / 10;
  }

  function presetOf(list, id) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function venuePreset(id) { return presetOf(VENUE_PRESETS, id) || VENUE_PRESETS[0]; }
  function sdmPreset(id) { return presetOf(SDM_PRESETS, id) || SDM_PRESETS[0]; }

  /* ── 예식장 ───────────────────────────────────────────────── */
  /**
   * @param {Object} o {guests, guaranteed, guaranteeOn, mealPerGuest, hallFee, decor}
   */
  function venueCost(o) {
    var opts = o || {};
    var guests = clamp(Math.round(num(opts.guests, 200)), LIMITS.guests.min, LIMITS.guests.max);
    var guaranteed = clamp(Math.round(num(opts.guaranteed, 200)), LIMITS.guaranteed.min, LIMITS.guaranteed.max);
    var guaranteeOn = opts.guaranteeOn !== false;
    var paidGuests = guaranteeOn ? Math.max(guests, guaranteed) : guests;
    var meal = clamp(Math.round(num(opts.mealPerGuest, 60000)), LIMITS.meal.min, LIMITS.meal.max);
    var hall = clamp(Math.round(num(opts.hallFee, 3500000)), LIMITS.amount.min, LIMITS.amount.max);
    var decor = clamp(Math.round(num(opts.decor, 780000)), LIMITS.amount.min, LIMITS.amount.max);
    var mealTotal = paidGuests * meal;
    return {
      guests: guests,
      guaranteed: guaranteed,
      guaranteeOn: guaranteeOn,
      paidGuests: paidGuests,
      guaranteeExtra: guaranteeOn && guaranteed > guests ? guaranteed - guests : 0,
      mealPerGuest: meal,
      mealTotal: mealTotal,
      hallFee: hall,
      decor: decor,
      total: hall + mealTotal + decor
    };
  }

  /* ── 스드메 + 본식 스냅 ───────────────────────────────────── */
  /**
   * @param {Object} o {mode, packageAmount, studio, dress, makeup, snap}
   */
  function sdmCost(o) {
    var opts = o || {};
    var mode = opts.mode === 'detail' ? 'detail' : 'package';
    var pkg = clamp(Math.round(num(opts.packageAmount, 3000000)), 0, LIMITS.amount.max);
    var studio = clamp(Math.round(num(opts.studio, 1400000)), 0, LIMITS.amount.max);
    var dress = clamp(Math.round(num(opts.dress, 1600000)), 0, LIMITS.amount.max);
    var makeup = clamp(Math.round(num(opts.makeup, 820000)), 0, LIMITS.amount.max);
    var snap = clamp(Math.round(num(opts.snap, 750000)), 0, LIMITS.amount.max);
    var sdm = mode === 'detail' ? studio + dress + makeup : pkg;
    return {
      mode: mode,
      packageAmount: pkg,
      studio: studio,
      dress: dress,
      makeup: makeup,
      snap: snap,
      sdmTotal: sdm,
      total: sdm + snap
    };
  }

  /* ── 예물·예단·이바지 ─────────────────────────────────────── */
  /**
   * @param {Object} o {jewelry, yedan, yibaji}
   */
  function giftItemsCost(o) {
    var opts = o || {};
    var jewelry = clamp(Math.round(num(opts.jewelry, 5880000)), 0, LIMITS.amount.max);
    var yedan = clamp(Math.round(num(opts.yedan, 10300000)), 0, LIMITS.amount.max);
    var yibaji = clamp(Math.round(num(opts.yibaji, 1550000)), 0, LIMITS.amount.max);
    return { jewelry: jewelry, yedan: yedan, yibaji: yibaji, total: jewelry + yedan + yibaji };
  }

  /* ── 혼수 ─────────────────────────────────────────────────── */
  /**
   * @param {Object} o {appliance, furniture, living}
   */
  function homeSetupCost(o) {
    var opts = o || {};
    var appliance = clamp(Math.round(num(opts.appliance, 8000000)), 0, LIMITS.amount.max);
    var furniture = clamp(Math.round(num(opts.furniture, 5000000)), 0, LIMITS.amount.max);
    var living = clamp(Math.round(num(opts.living, 1450000)), 0, LIMITS.amount.max);
    return { appliance: appliance, furniture: furniture, living: living, total: appliance + furniture + living };
  }

  /* ── 신혼집 ───────────────────────────────────────────────── */
  /**
   * @param {Object} o {deposit, loan, rate}
   */
  function housingCost(o) {
    var opts = o || {};
    var deposit = clamp(Math.round(num(opts.deposit, 0)), 0, LIMITS.amount.max);
    var loan = clamp(Math.round(num(opts.loan, 0)), 0, LIMITS.amount.max);
    var rate = clamp(num(opts.rate, 3.5), 0, 30);
    var usedLoan = Math.min(loan, deposit);
    var ownFunds = Math.max(0, deposit - usedLoan);
    var yearInterest = Math.round(usedLoan * rate / 100);
    return {
      deposit: deposit,
      loan: loan,
      usedLoan: usedLoan,
      loanOver: loan > deposit,
      ownFunds: ownFunds,
      rate: rate,
      yearInterest: yearInterest,
      monthInterest: Math.round(yearInterest / 12)
    };
  }

  /* ── 축의금 ───────────────────────────────────────────────── */
  /**
   * @param {Object} o {guests, giftPerGuest, extra}
   */
  function giftMoneyEstimate(o) {
    var opts = o || {};
    var guests = clamp(Math.round(num(opts.guests, 200)), LIMITS.guests.min, LIMITS.guests.max);
    var per = clamp(Math.round(num(opts.giftPerGuest, 100000)), LIMITS.gift.min, LIMITS.gift.max);
    var extra = clamp(Math.round(num(opts.extra, 0)), 0, LIMITS.amount.max);
    return { guests: guests, perGuest: per, base: guests * per, extra: extra, total: guests * per + extra };
  }

  /* ── 증여세 ───────────────────────────────────────────────── */
  function bracketOf(base) {
    for (var i = 0; i < GIFT_BRACKETS.length; i++) {
      if (base <= GIFT_BRACKETS[i].limit) return GIFT_BRACKETS[i];
    }
    return GIFT_BRACKETS[GIFT_BRACKETS.length - 1];
  }

  function taxOfBase(base) {
    if (base <= 0) return { base: 0, rate: 0, deduction: 0, tax: 0 };
    var b = bracketOf(base);
    var tax = Math.floor(base * b.rate - b.deduction);
    return { base: base, rate: pct(b.rate), deduction: b.deduction, tax: Math.max(0, tax) };
  }

  /**
   * 한 사람(신랑 또는 신부)이 자기 직계존속에게 받는 증여의 증여세.
   * @param {Object} o {amount, priorGift, marriageUsed, minor, married}
   *   amount        이번 결혼으로 받을 금액
   *   priorGift     최근 10년 내 직계존속에게 이미 받은 증여 합계(기본공제에 반영)
   *   marriageUsed  이미 쓴 혼인·출산 공제액 (합산 1억 한도에서 차감)
   *   minor         미성년자 여부 (기본공제 2천만)
   *   married       혼인 요건 충족(혼인신고일 전후 2년) 여부. false면 혼인공제 미적용
   */
  function giftTax(o) {
    var opts = o || {};
    var amount = clamp(Math.round(num(opts.amount, 0)), 0, LIMITS.support.max);
    var prior = clamp(Math.round(num(opts.priorGift, 0)), 0, LIMITS.support.max);
    var used = clamp(Math.round(num(opts.marriageUsed, 0)), 0, GIFT.marriageBirthCap);
    var minor = opts.minor === true;
    var married = opts.married !== false;

    var basicLimit = minor ? GIFT.basicMinor : GIFT.basicAdult;
    var basicUsed = Math.min(prior, basicLimit);
    var basicRemaining = Math.max(0, basicLimit - basicUsed);
    var marriageRemaining = married ? Math.max(0, GIFT.marriageBirthCap - used) : 0;

    var afterBasic = Math.max(0, amount - basicRemaining);
    var marriageDeduction = Math.min(marriageRemaining, afterBasic);
    var taxable = Math.max(0, afterBasic - marriageDeduction);

    var withMarriage = taxOfBase(taxable);
    var credit = Math.floor(withMarriage.tax * GIFT.filingCredit);
    var payable = Math.max(0, withMarriage.tax - credit);

    var taxableNo = Math.max(0, amount - basicRemaining);
    var withoutMarriage = taxOfBase(taxableNo);
    var creditNo = Math.floor(withoutMarriage.tax * GIFT.filingCredit);
    var payableNo = Math.max(0, withoutMarriage.tax - creditNo);

    /* 이번 증여까지 반영한 남은 비과세 여지(공제 잔여) */
    var freeLimit = basicRemaining + marriageRemaining;
    var taxFreeNow = Math.min(amount, freeLimit);

    return {
      amount: amount,
      minor: minor,
      married: married,
      priorGift: prior,
      basicLimit: basicLimit,
      basicRemaining: basicRemaining,
      marriageLimit: married ? GIFT.marriageBirthCap : 0,
      marriageUsed: used,
      marriageRemaining: marriageRemaining,
      marriageDeduction: marriageDeduction,
      deductionTotal: Math.min(amount, basicRemaining + marriageDeduction),
      taxable: taxable,
      rate: withMarriage.rate,
      progressiveDeduction: withMarriage.deduction,
      taxBeforeCredit: withMarriage.tax,
      filingCredit: credit,
      tax: payable,
      taxableNoMarriage: taxableNo,
      taxNoMarriageBeforeCredit: withoutMarriage.tax,
      taxNoMarriage: payableNo,
      saved: Math.max(0, payableNo - payable),
      freeLimit: freeLimit,
      taxFreeNow: taxFreeNow,
      marriageRemainingAfter: Math.max(0, marriageRemaining - marriageDeduction),
      overLimit: Math.max(0, amount - freeLimit),
      effectiveRate: amount > 0 ? pct(payable / amount) : 0
    };
  }

  /**
   * 양가(신랑측·신부측)를 한 번에 계산합니다.
   * @param {Object} o {groomSupport, brideSupport, groomPrior, bridePrior,
   *                    groomMarriageUsed, brideMarriageUsed, groomMinor, brideMinor,
   *                    groomMarried, brideMarried}
   */
  function coupleGiftTax(o) {
    var opts = o || {};
    var groom = giftTax({
      amount: opts.groomSupport, priorGift: opts.groomPrior,
      marriageUsed: opts.groomMarriageUsed, minor: opts.groomMinor, married: opts.groomMarried
    });
    var bride = giftTax({
      amount: opts.brideSupport, priorGift: opts.bridePrior,
      marriageUsed: opts.brideMarriageUsed, minor: opts.brideMinor, married: opts.brideMarried
    });
    var support = groom.amount + bride.amount;
    var tax = groom.tax + bride.tax;
    var saved = groom.saved + bride.saved;
    var freeLimitTotal = groom.freeLimit + bride.freeLimit;
    return {
      groom: groom,
      bride: bride,
      support: support,
      tax: tax,
      taxBeforeCredit: groom.taxBeforeCredit + bride.taxBeforeCredit,
      filingCredit: groom.filingCredit + bride.filingCredit,
      saved: saved,
      overLimit: groom.overLimit + bride.overLimit,
      freeLimitTotal: freeLimitTotal,
      freeLimitRemaining: Math.max(0, freeLimitTotal - support),
      freeLimitCouple: GIFT.basicAdult * 2 + GIFT.marriageBirthCap * 2,
      netSupport: support - tax
    };
  }

  /* ── 한 번에 계산 ─────────────────────────────────────────── */
  function evaluate(o) {
    var opts = o || {};
    var venue = venueCost({
      guests: opts.guests, guaranteed: opts.guaranteed, guaranteeOn: opts.guaranteeOn,
      mealPerGuest: opts.mealPerGuest, hallFee: opts.hallFee, decor: opts.decor
    });
    var sdm = sdmCost({
      mode: opts.sdmMode, packageAmount: opts.sdmPackage,
      studio: opts.studio, dress: opts.dress, makeup: opts.makeup, snap: opts.snap
    });
    var gifts = giftItemsCost({ jewelry: opts.jewelry, yedan: opts.yedan, yibaji: opts.yibaji });
    var honeymoon = clamp(Math.round(num(opts.honeymoon, 7630000)), 0, LIMITS.amount.max);
    var home = homeSetupCost({ appliance: opts.appliance, furniture: opts.furniture, living: opts.living });
    var housing = housingCost({
      deposit: opts.deposit == null ? 300000000 : opts.deposit,
      loan: opts.loan == null ? 100000000 : opts.loan,
      rate: opts.rate
    });
    var etcCost = clamp(Math.round(num(opts.etcCost, 0)), 0, LIMITS.amount.max);

    var reservePct = clamp(num(opts.reservePct, 5), LIMITS.reservePct.min, LIMITS.reservePct.max) / 100;
    var reserveBase = venue.total + sdm.total + gifts.total + honeymoon + home.total + etcCost;
    var reserve = Math.round(reserveBase * reservePct);

    var prepTotal = reserveBase + reserve;

    var giftMoney = giftMoneyEstimate({
      guests: venue.guests, giftPerGuest: opts.giftPerGuest, extra: opts.giftExtra
    });

    var tax = coupleGiftTax({
      groomSupport: opts.groomSupport == null ? 100000000 : opts.groomSupport,
      brideSupport: opts.brideSupport == null ? 100000000 : opts.brideSupport,
      groomPrior: opts.groomPrior, bridePrior: opts.bridePrior,
      groomMarriageUsed: opts.groomMarriageUsed, brideMarriageUsed: opts.brideMarriageUsed,
      groomMinor: opts.groomMinor, brideMinor: opts.brideMinor,
      groomMarried: opts.groomMarried, brideMarried: opts.brideMarried
    });

    var groomPct = clamp(num(opts.groomShare, 50), LIMITS.share.min, LIMITS.share.max);
    var bridePct = 100 - groomPct;

    var cashNeed = prepTotal + housing.ownFunds;
    var netBurden = cashNeed - giftMoney.total;
    var netAfterSupport = netBurden - tax.netSupport;

    var splitBase = Math.abs(netBurden);
    var groomShare = Math.round(netBurden * groomPct / 100);

    return {
      date: DATA_DATE,
      venue: venue,
      sdm: sdm,
      gifts: gifts,
      honeymoon: honeymoon,
      home: home,
      housing: housing,
      etcCost: etcCost,
      reservePct: pct(reservePct),
      reserveBase: reserveBase,
      reserve: reserve,
      prepTotal: prepTotal,
      giftMoney: giftMoney,
      cashNeed: cashNeed,
      grandTotal: prepTotal + housing.deposit,
      netBurden: netBurden,
      netAfterSupport: netAfterSupport,
      tax: tax,
      supportNet: tax.netSupport,
      groomPct: groomPct,
      bridePct: bridePct,
      split: {
        groom: groomShare,
        bride: netBurden - groomShare,
        groomAbs: Math.round(splitBase * groomPct / 100),
        brideAbs: splitBase - Math.round(splitBase * groomPct / 100)
      },
      shares: {
        venue: prepTotal > 0 ? pct(venue.total / prepTotal) : 0,
        sdm: prepTotal > 0 ? pct(sdm.total / prepTotal) : 0,
        gifts: prepTotal > 0 ? pct(gifts.total / prepTotal) : 0,
        honeymoon: prepTotal > 0 ? pct(honeymoon / prepTotal) : 0,
        home: prepTotal > 0 ? pct(home.total / prepTotal) : 0,
        etc: prepTotal > 0 ? pct((etcCost + reserve) / prepTotal) : 0,
        housing: prepTotal + housing.deposit > 0 ? pct(housing.deposit / (prepTotal + housing.deposit)) : 0
      }
    };
  }

  /* ── D-180 ~ 당일 웨딩 체크리스트 ─────────────────────────── */
  var CHECKLIST = [
    {
      id: 'd180', label: 'D-180 · 반년 전', hint: '날짜와 예산, 예식장을 먼저 고정합니다',
      items: [
        { id: 'w-budget', text: '양가 예산·분담 비율 합의', help: '총액과 항목별 상한을 정해 두면 나중에 예단·혼수에서 갈등이 줄어듭니다. 이 계산기의 신랑·신부 분담 비율을 그대로 쓰셔도 됩니다.' },
        { id: 'w-date', text: '예식 날짜 후보 2~3개 정하기', help: '예식장은 보통 12~18개월 전에 예약합니다(참가격 조사 55.3%). 성수기 주말은 1년 전에 마감되기도 합니다.' },
        { id: 'w-hall-tour', text: '예식장 투어 3곳 이상', help: '대관료만 보지 말고 1인 식대, 최소보증인원, 기본장식 포함 여부, 주차·대기실까지 같은 조건으로 비교하세요.' },
        { id: 'w-hall-contract', text: '예식장 계약서 확인', help: '보증인원, 식대 인상 조건, 취소·날짜 변경 규정, 꽃장식·음향 추가금을 서면으로 받습니다.' },
        { id: 'w-sdm-contract', text: '스드메 계약 (추가금 서면 확인)', help: '헬퍼비·얼리스타트비·원본 구매·앨범 업그레이드를 뺀 최종 총액을 적어 달라고 요청하세요.' },
        { id: 'w-gift-plan', text: '증여 시기·한도 점검', help: '혼인신고일 전후 2년이면 혼인공제 1억이 적용됩니다. 부모님 증여는 2024년 1월 1일 이후 받은 것부터 해당합니다.' }
      ]
    },
    {
      id: 'd120', label: 'D-120 · 넉 달 전', hint: '큰 지출과 촬영 일정을 잡습니다',
      items: [
        { id: 'w-studio', text: '스튜디오 촬영일·드레스 가봉 예약', help: '촬영은 예식 3~4개월 전이 일반적입니다. 드레스는 본식 1벌·촬영 3벌이 기본 구성입니다.' },
        { id: 'w-travel', text: '신혼여행 항공·숙소 예약', help: '듀오 2026 조사 평균 763만원입니다. 성수기·연휴는 6개월 전에 마감됩니다.' },
        { id: 'w-jewelry', text: '예물 상견례·주문', help: '예물 평균 588만원. 반지 사이즈와 각인, 수령일을 함께 확인하세요.' },
        { id: 'w-yedan', text: '예단·이바지 범위 양가 합의', help: '예단 평균 1,030만원, 이바지 155만원입니다. 생략·간소화 여부를 먼저 정하면 비용이 크게 줄어듭니다.' },
        { id: 'w-snap', text: '본식 스냅·헬퍼 예약', help: '본식 촬영 중간값 75만원, 본식 도우미 30만원입니다. 같은 날 예식이 겹치면 조기 마감됩니다.' },
        { id: 'w-invite-design', text: '청첩장·모바일 청첩장 시안', help: '종이 청첩장 수량은 하객 수의 1.2배 정도가 안전합니다.' }
      ]
    },
    {
      id: 'd90', label: 'D-90 · 석 달 전', hint: '살림과 신혼집을 준비합니다',
      items: [
        { id: 'w-appliance', text: '혼수 가전·가구 발주', help: '혼수 평균 1,445만원(듀오 2026). 냉장고·세탁기·에어컨은 배송·설치 3~6주가 걸립니다.' },
        { id: 'w-house-contract', text: '신혼집 계약·대출 한도 확인', help: '보증금과 대출 실행일, 잔금일을 예식일과 겹치지 않게 잡으세요. 전세자금대출은 심사에 2~3주 걸립니다.' },
        { id: 'w-move-in', text: '입주청소·도배·장판 일정', help: '공실일 때 시공해야 싸고 깔끔합니다. 신축은 분진 제거 포함 여부를 확인하세요.' },
        { id: 'w-hanbok', text: '한복·웨딩밴드 준비', help: '폐백을 한다면 한복 대여·맞춤에 4~6주가 걸립니다.' },
        { id: 'w-insurance', text: '실손·건강보험 정리', help: '결혼 후 피부양자·보험료가 바뀝니다. 양가 부양 가족이 늘면 보험료가 오를 수 있습니다.' }
      ]
    },
    {
      id: 'd60', label: 'D-60 · 두 달 전', hint: '사람과 순서를 확정합니다',
      items: [
        { id: 'w-invite-send', text: '청첩장 발송', help: '직장·친척은 6~8주 전에 보내야 참석률이 올라갑니다.' },
        { id: 'w-mc', text: '사회자·축가·주례 섭외', help: '지인에게 부탁하면 식순을 미리 공유하고 리허설 시간을 정해 둡니다.' },
        { id: 'w-rehearsal', text: '본식 리허설·헤어메이크업 확정', help: '얼리스타트비는 새벽 4~5시가 가장 비쌉니다(중간값 20만원). 시간을 30분 늦추면 줄기도 합니다.' },
        { id: 'w-travel-doc', text: '여권·비자·환전 준비', help: '여권 만료 6개월 이내면 재발급이 필요합니다.' },
        { id: 'w-guest-list', text: '하객 명단·식권 수량 확정', help: '참석률은 보통 70~80%입니다. 보증인원보다 실제 하객이 적어도 보증인원만큼 식대를 냅니다.' }
      ]
    },
    {
      id: 'd30', label: 'D-30 · 한 달 전', hint: '숫자와 서류를 마무리합니다',
      items: [
        { id: 'w-final-count', text: '예식장 최종 인원·식대 정산', help: '보증인원과 실제 인원의 차이, 추가 식대 단가를 확인해 최종 견적을 받습니다.' },
        { id: 'w-seating', text: '좌석·테이블 배치', help: '가족·직장·친구를 구역으로 나누면 안내가 빨라집니다.' },
        { id: 'w-flower', text: '꽃장식·부케·답례품 확정', help: '생화 장식은 중간값 256만원(서울 500만). 예식장 필수품인지 선택인지 확인하세요.' },
        { id: 'w-marriage-report', text: '혼인신고 일정 정하기', help: '혼인공제 기간(신고일 전후 2년)의 기준이 됩니다. 예식일과 달라도 됩니다.' },
        { id: 'w-loan-run', text: '신혼집 잔금·대출 실행', help: '잔금일과 대출 실행일이 어긋나면 하루 이자와 위약금이 붙습니다.' },
        { id: 'w-gift-tax', text: '증여세 신고 준비', help: '증여받은 달의 말일부터 3개월 안에 신고해야 3% 신고세액공제를 받습니다. 부모님이 대신 신고하지 않습니다.' }
      ]
    },
    {
      id: 'd7', label: 'D-7 · 일주일 전', hint: '당일을 상상하며 점검합니다',
      items: [
        { id: 'w-fitting', text: '드레스·턱시도 최종 가봉', help: '구두 굽 높이까지 맞춰 입어 봅니다.' },
        { id: 'w-box', text: '식권·방명록·축의금함 준비', help: '축의금함은 봉인 가능한 것으로, 담당자를 2명 지정합니다.' },
        { id: 'w-order', text: '식순표·음악·영상 최종 확인', help: 'USB와 노트북을 함께 준비하면 음향 사고를 줄일 수 있습니다.' },
        { id: 'w-packing', text: '신혼여행 짐 미리 싸기', help: '예식 다음 날 바로 출발하면 당일 밤에 싸기 어렵습니다.' },
        { id: 'w-notice', text: '하객 안내 문자·주차 안내', help: '주차 가능 대수와 대중교통 경로를 함께 보냅니다.' }
      ]
    },
    {
      id: 'd0', label: '예식 당일', hint: '확인하고 정산합니다',
      items: [
        { id: 'w-arrive', text: '예식장 도착·메이크업 시작', help: '준비실 열쇠와 귀중품 보관 장소를 먼저 확인합니다.' },
        { id: 'w-cash-guard', text: '축의금함·귀중품 담당 지정', help: '식이 끝나면 바로 봉인해 차에 옮깁니다.' },
        { id: 'w-photo', text: '가족·친척 단체 사진 순서', help: '양가 가족 사진을 가장 먼저 찍어야 하객이 몰리기 전에 끝납니다.' },
        { id: 'w-extra-meal', text: '추가 식대·음주류 정산 확인', help: '현장에서 추가된 인원과 주류 비용을 그 자리에서 확인합니다.' },
        { id: 'w-settle', text: '업체 잔금·영수증 챙기기', help: '영수증은 증여세·소득공제 자료로 쓰일 수 있어 모아 둡니다.' },
        { id: 'w-thanks', text: '양가 인사·감사 문자', help: '도와준 사람에게 당일 안에 감사 인사를 보내면 다음 일이 수월해집니다.' }
      ]
    }
  ];

  /* ── 세금 혜택 합계 ───────────────────────────────────────
   * @param {number} taxSaved 혼인공제로 아낀 증여세
   * 혼인세액공제는 '낼 소득세가 있을 때' 최대치이므로 max 로 표기합니다.
   */
  function benefitSummary(taxSaved) {
    var saved = Math.max(0, Math.round(num(taxSaved, 0)));
    return {
      creditPerPerson: BENEFIT.marriageTaxCredit,
      credit: BENEFIT.marriageTaxCreditCouple,
      saved: saved,
      total: BENEFIT.marriageTaxCreditCouple + saved
    };
  }

  function checklistItems() {
    var out = [];
    CHECKLIST.forEach(function (phase) {
      phase.items.forEach(function (item) {
        out.push({ phase: phase.id, phaseLabel: phase.label, id: item.id, text: item.text, help: item.help });
      });
    });
    return out;
  }

  root.WeddingCalc = {
    DATA_DATE: DATA_DATE,
    GIFT: GIFT,
    GIFT_BRACKETS: GIFT_BRACKETS,
    LIMITS: LIMITS,
    AVERAGE_FILL: AVERAGE_FILL,
    BENEFIT: BENEFIT,
    benefitSummary: benefitSummary,
    VENUE_PRESETS: VENUE_PRESETS,
    SDM_PRESETS: SDM_PRESETS,
    CHECKLIST: CHECKLIST,
    checklistItems: checklistItems,
    venueOf: venuePreset,
    sdmOf: sdmPreset,
    venueCost: venueCost,
    sdmCost: sdmCost,
    giftItemsCost: giftItemsCost,
    homeSetupCost: homeSetupCost,
    housingCost: housingCost,
    giftMoneyEstimate: giftMoneyEstimate,
    bracketOf: bracketOf,
    taxOfBase: taxOfBase,
    giftTax: giftTax,
    coupleGiftTax: coupleGiftTax,
    evaluate: evaluate,
    clamp: clamp
  };
})(typeof window !== 'undefined' ? window : this);
