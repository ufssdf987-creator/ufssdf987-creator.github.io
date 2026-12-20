/*!
 * calc.js — 2027 혼인·출산·청년 지원금 계산 엔진
 *   아이맞이지원금 · 아동기본수당(월액·13세까지 총액) · 2027.1~6월 출생아 7월 차액 소급 정산 ·
 *   청년문화패스 · 혼인지원금(추진 현황 별도)
 * 2026-12-20 기준.
 *
 * 근거
 *  · 2027년도 예산안 — 2026-12-02 국회 본회의 의결(총지출 825조 원). 아동기본수당·아이맞이지원금
 *    (旧 아동수당·부모급여·첫만남이용권)은 2027-07 지급 개시, 국회 심의로 2027-01-01 출생아부터 소급 적용
 *  · 보건복지부 「2027년 예산 153조 3,397억 원 확정」 보도참고(2026-12-03)
 *    - 아동기본수당: 13세 미만 아동, 기본지역 월 20만 원 · 우대지역 월 30만 원
 *      (절반은 현금, 절반은 지역사랑상품권 등). 13세 생일이 도래하는 달의 전달까지 매월 지급
 *      0~1세 가정보육 아동(어린이집 등 미이용)은 월 30만 원 추가 현금 지급
 *    - 아이맞이지원금: 기본지역 출생아 첫째 1,000만 · 둘째 1,200만 · 셋째 이상 1,500만 원,
 *      우대지역은 +500만 원. 분기별 4회 지급
 *    - 2027.1~6월 출생아: 출생 월부터 기존 아동수당·부모급여·첫만남이용권을 우선 지급하고,
 *      2027-07 이후 개편 급여 지급 시 기존 지급액을 차감한 차액을 일괄 지급
 *        · 아동기본수당 정산 = (출생월~6월 지급됐어야 할 아동기본수당) − (1~6월 아동수당 지급액)
 *        · 아이맞이지원금 정산 = 아이맞이지원금 전액 − (1~6월 부모급여 + 첫만남이용권 지급액)
 *  · 기존 지급액(2027년 1~6월 지급분, 2026년 제도 기준)
 *    - 부모급여: 만 0세 월 100만 원
 *    - 첫만남이용권: 첫째 200만 원 · 둘째 이상 300만 원
 *    - 아동수당: 월 10만 원(지자체 추가 지급분은 차감 계산에서 제외)
 *  · 청년문화패스 — 문화체육관광부 2027년도 예산 확정 보도자료(2026-12-03)
 *    기존 청년문화예술패스를 확대·개편, 19~34세 청년 누구나 지원(체육 분야까지 이용 범위 확대),
 *    1인당 국비 수도권 10만 원 · 비수도권 15만 원(2027년 예산 6,855억 원)
 *  · 혼인지원금 — 성평등가족부 보도설명자료(2026-11-11) · 2027년 예산 일반회계 1,663억 원 편성
 *    2027-01-01 이후 혼인신고 부부, 1인당 50만 원(부부 합계 100만 원), 1회 지급 · 2027년 하반기 지급 개시 예정.
 *    지급 근거인 건강가정기본법 개정안(2026-10-29 발의)은 국회 심의 중 → 확정 지원금 합계에서 분리
 *
 * 금액 원칙
 *  · 모든 금액은 원 단위 정수. 비율·나눗셈은 정수(floorDiv)로만 계산해 1원 오차를 만들지 않는다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-20',

    /* ── 아동기본수당 (2027-07 지급 개시, 2027-01-01 출생아부터 소급) ── */
    allowance: {
      base: 200000,            // 기본지역 월 20만 원
      prefer: 300000,          // 우대지역 월 30만 원
      homeCareAdd: 300000,     // 0~1세 가정보육 월 가산금(현금)
      ageUnderYears: 13,       // 13세 미만
      monthsTotal: 156,        // 출생월 ~ 13세 생일 도래 달의 전달 (13년 = 156개월)
      homeCareMonths: 24,      // 0~1세 = 24개월
      cashHalf: 0.5            // 절반 현금 · 절반 지역사랑상품권
    },

    /* ── 아이맞이지원금 (2027-07 지급 개시, 2027-01-01 출생아부터 소급) ── */
    gift: {
      first: 10000000,
      second: 12000000,
      thirdPlus: 15000000,
      preferAdd: 5000000,
      installments: 4
    },

    /* ── 2027년 1~6월 출생아 정산 시 차감하는 기존 지급액 (2026년 제도) ── */
    legacy: {
      parentBenefit0: 1000000,        // 부모급여 만 0세 월 100만 원
      firstMeeting: { first: 2000000, second: 3000000, thirdPlus: 3000000 },
      childAllowanceMonthly: 100000  // 아동수당 월 10만 원(기본)
    },

    /* ── 청년문화패스 (2027년) ── */
    youthPass: {
      minAge: 19,
      maxAge: 34,
      metro: 100000,     // 수도권 국비 10만 원
      nonMetro: 150000   // 비수도권 국비 15만 원
    },

    /* ── 혼인지원금 (입법 진행 — 확정 합계와 분리) ── */
    marriage: {
      total: 1000000,      // 부부 합계 100만 원
      perPerson: 500000,   // 1인당 50만 원
      oneTime: true
    }
  };

  var ORDERS = ['none', 'first', 'second', 'thirdPlus'];
  var ORDER_LABEL = { none: '출산 없음', first: '첫째', second: '둘째', thirdPlus: '셋째 이상' };
  var REGIONS = ['base', 'prefer'];
  var REGION_LABEL = { base: '기본지역', prefer: '우대지역' };

  function toInt(v) {
    var n = Math.round(Number(v) || 0);
    return isFinite(n) ? n : 0;
  }
  function floorDiv(a, b) {
    var x = toInt(a), y = toInt(b);
    if (y === 0) return 0;
    return Math.floor(x / y);
  }
  function clampInt(v, lo, hi) {
    var n = Math.floor(Number(v) || 0);
    return Math.min(Math.max(n, lo), hi);
  }
  function fmtNum(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ── 아이맞이지원금 전액 ───────────────────────────────────── */
  function childGiftAmount(order, region) {
    if (order !== 'first' && order !== 'second' && order !== 'thirdPlus') return 0;
    var base = order === 'first' ? RULES.gift.first
      : order === 'second' ? RULES.gift.second
      : RULES.gift.thirdPlus;
    var add = region === 'prefer' ? RULES.gift.preferAdd : 0;
    return base + add;
  }

  /* ── 아동기본수당 월액 (기본 + 가정양육 가산) ──────────────── */
  function allowanceMonthly(region, homeCare) {
    var base = region === 'prefer' ? RULES.allowance.prefer : RULES.allowance.base;
    var add = homeCare ? RULES.allowance.homeCareAdd : 0;
    return base + add;
  }

  /* ── 아동기본수당 13세까지 총액 (한 아이 기준) ────────────── */
  function allowanceLifetime(region, homeCare) {
    var base = region === 'prefer' ? RULES.allowance.prefer : RULES.allowance.base;
    var baseTotal = base * RULES.allowance.monthsTotal;
    var addTotal = homeCare ? RULES.allowance.homeCareAdd * RULES.allowance.homeCareMonths : 0;
    return baseTotal + addTotal;
  }

  /* ── 2027년 1~6월 출생아: 기존 지급액 (출생월 ~ 6월) ────────── */
  function legacyPayments(order, birthMonth) {
    var m = clampInt(birthMonth, 1, 6);
    var months = 7 - m;   // 출생월 ~ 6월까지 지급 개월 수 (1~6개월)
    var parentBenefit = RULES.legacy.parentBenefit0 * months;
    var firstMeeting = order === 'first' ? RULES.legacy.firstMeeting.first
      : (order === 'second' || order === 'thirdPlus') ? RULES.legacy.firstMeeting.second : 0;
    var childAllowance = RULES.legacy.childAllowanceMonthly * months;
    return {
      birthMonth: m,
      months: months,
      parentBenefit: parentBenefit,
      firstMeeting: firstMeeting,
      childAllowance: childAllowance,
      total: parentBenefit + firstMeeting + childAllowance
    };
  }

  /* ── 정산 차액 ─────────────────────────────────────────────── */
  function settlement(order, region, homeCare, birthMonth) {
    var m = clampInt(birthMonth, 1, 6);
    var months = 7 - m;
    var monthly = allowanceMonthly(region, homeCare);
    // 아동기본수당: 출생월~6월 지급됐어야 할 금액 − 1~6월 아동수당 지급액
    var allowanceOwed = monthly * months;
    var allowanceLegacy = RULES.legacy.childAllowanceMonthly * months;
    var allowanceRefund = Math.max(0, allowanceOwed - allowanceLegacy);
    // 아이맞이지원금: 전액 − (1~6월 부모급여 + 첫만남이용권)
    var gift = childGiftAmount(order, region);
    var legacy = legacyPayments(order, m);
    var giftRefund = Math.max(0, gift - legacy.parentBenefit - legacy.firstMeeting);
    return {
      months: months,
      allowanceOwed: allowanceOwed,
      allowanceLegacy: allowanceLegacy,
      allowanceRefund: allowanceRefund,
      giftOwed: gift,
      giftLegacy: legacy.parentBenefit + legacy.firstMeeting,
      giftRefund: giftRefund,
      legacy: legacy,
      totalRefund: allowanceRefund + giftRefund
    };
  }

  /* ── 청년문화패스 ──────────────────────────────────────────── */
  function youthPassAmount(eligible, area) {
    if (!eligible) return 0;
    return area === 'nonmetro' ? RULES.youthPass.nonMetro : RULES.youthPass.metro;
  }

  /* ── 메인 계산 ─────────────────────────────────────────────── */
  function compute(input) {
    var o = input || {};
    var order = ORDERS.indexOf(o.birthOrder) >= 0 ? o.birthOrder : 'first';
    var region = REGIONS.indexOf(o.region) >= 0 ? o.region : 'base';
    var bornWhen = o.bornWhen === 'h1' || o.bornWhen === 'h2' || o.bornWhen === 'none' ? o.bornWhen : 'h2';
    var birthMonth = clampInt(o.birthMonth || 3, 1, 6);
    if (bornWhen === 'none' && order === 'none') order = 'first'; // 출산 없음이면 순위는 계산에 쓰지 않음
    var under13 = clampInt(o.under13 == null ? 1 : o.under13, 0, 9);
    var homeCare = !!o.homeCare;
    var newlywed = !!o.newlywed;
    var youth = !!o.youth;
    var youthArea = o.youthArea === 'nonmetro' ? 'nonmetro' : 'metro';

    var hasBirth = bornWhen !== 'none' && order !== 'none';
    var prefer = region === 'prefer';

    /* 1) 아이맞이지원금 */
    var giftTotal = hasBirth ? childGiftAmount(order, region) : 0;
    var giftQuarterly = hasBirth ? floorDiv(giftTotal, RULES.gift.installments) : 0;
    var settle = null;
    if (hasBirth && bornWhen === 'h1') settle = settlement(order, region, homeCare, birthMonth);

    /* 2) 아동기본수당 */
    var monthlyBase = prefer ? RULES.allowance.prefer : RULES.allowance.base;
    var monthlyAdd = homeCare ? RULES.allowance.homeCareAdd : 0;
    var newbornMonthly = hasBirth ? monthlyBase + monthlyAdd : 0;
    var lifetimeBase = hasBirth ? monthlyBase * RULES.allowance.monthsTotal : 0;
    var lifetimeAdd = hasBirth && homeCare ? RULES.allowance.homeCareAdd * RULES.allowance.homeCareMonths : 0;
    var lifetimeTotal = lifetimeBase + lifetimeAdd;

    // 가구 월액 (7월 이후, 13세 미만 자녀 전체 기준)
    var householdMonthly = under13 * monthlyBase + monthlyAdd;
    // 2027년(출생월~12월) 출생아가 받는 아동기본수당: 7월 개편분 + 1~6월 소급 정산 포함
    var allowance2027 = 0;
    var allowanceRefund = 0;
    if (hasBirth) {
      if (bornWhen === 'h1') {
        allowance2027 = newbornMonthly * (13 - birthMonth); // 출생월~12월 = 13−m 개월
        allowanceRefund = settle ? settle.allowanceRefund : 0;
      } else {
        // 7월 이후 출생: 출생월~12월 수령분 (7~12월 = 6개월 이하). 7월 미만 값이면 7월 출생으로 가정.
        var rawM = Math.floor(Number(o.birthMonth) || 7);
        var m2 = Math.min(Math.max(rawM, 7), 12);
        allowance2027 = newbornMonthly * (13 - m2);
      }
    }

    /* 3) 청년문화패스 */
    var yPass = youthPassAmount(youth, youthArea);

    /* 4) 혼인지원금 (추진 현황) */
    var marriageAmount = newlywed ? RULES.marriage.total : 0;

    /* 5) 합계 */
    var gift2027 = 0;
    if (hasBirth) {
      gift2027 = giftTotal;  // 1~6월 출생: 1~6월 기지급 + 7월 차액 = 전액 / 7월 이후: 분기 4회 전액
    }
    var total2027Confirmed = gift2027 + allowance2027 + yPass;
    var totalLifetimeConfirmed = giftTotal + lifetimeTotal + yPass;
    var totalWithPending = total2027Confirmed + marriageAmount;

    /* 6) 경고·안내 */
    var warnings = [];
    var infos = [];
    if (hasBirth && bornWhen === 'h1') {
      infos.push(REGION_LABEL[region] + ' · 2027년 ' + birthMonth + '월 출생아는 1~6월에 기존 아동수당·부모급여·첫만남이용권을 먼저 받고, 7월 개편 급여 지급 시 차액 <strong>' + fmtNum(settle.totalRefund) + '원</strong>을 일괄 정산받습니다.');
      if (settle.giftRefund === 0 && giftTotal < settle.giftLegacy) {
        warnings.push('기존 지급액이 아이맞이지원금 전액보다 커서 차액은 0원으로 계산했습니다(초과분 환수 없음 가정).');
      }
    }
    if (homeCare && under13 === 0) {
      warnings.push('13세 미만 자녀 수가 0명이면 가정보육 가산금의 대상이 없습니다. 자녀 수를 확인해 주세요.');
    }
    if (hasBirth && under13 === 0) {
      infos.push('13세 미만 자녀 수를 0명으로 두면 가구 월액에는 반영되지 않습니다. 이번 출생아를 포함해 입력하세요.');
    }
    if (newlywed) {
      infos.push('혼인지원금 100만 원은 2027년 예산(일반회계 1,663억 원)에 편성됐지만, 지급 근거인 건강가정기본법 개정안이 국회 심의 중이고 2027년 하반기 지급 개시 예정이라 확정 합계와 분리했습니다.');
    }
    if (!youth) {
      infos.push('청년문화패스는 19~34세 청년만 받을 수 있어 합계에서 0원으로 계산했습니다.');
    }
    if (prefer) {
      infos.push('우대지역은 「지방자치분권 및 균형성장에 관한 특별법 시행령」·「지방우대지수 운영 및 관리 규정」(고시)의 권역별 지방정부 지정 현황을 따릅니다. 본인 지역이 우대지역인지 고시로 확인하세요.');
    }

    /* 7) 계산 과정 표 */
    var rows = [];
    if (hasBirth) {
      rows.push({ label: '아이맞이지원금 (' + ORDER_LABEL[order] + ' · ' + REGION_LABEL[region] + ')', amount: fmtNum(giftTotal) + '원' });
      rows.push({ label: '분기별 지급액 (4회 분할)', amount: fmtNum(giftQuarterly) + '원 × 4회' });
      if (bornWhen === 'h1' && settle) {
        rows.push({ label: '1~6월 기존 지급액 차감 (부모급여 ' + fmtNum(settle.legacy.parentBenefit) + ' + 첫만남이용권 ' + fmtNum(settle.legacy.firstMeeting) + ')', amount: '−' + fmtNum(settle.giftLegacy) + '원' });
        rows.push({ label: '7월 일괄 정산 차액 (아이맞이지원금)', amount: fmtNum(settle.giftRefund) + '원', total: true });
      }
      rows.push({ label: '아동기본수당 월액 (' + REGION_LABEL[region] + (homeCare ? ' + 가정양육 가산 30만' : '') + ')', amount: fmtNum(newbornMonthly) + '원' });
      rows.push({ label: '아동기본수당 13세까지 총액 (156개월)', amount: fmtNum(lifetimeTotal) + '원' + (homeCare ? ' (가산 24개월 포함)' : '') });
      if (bornWhen === 'h1' && settle) {
        rows.push({ label: '1~6월 아동수당 차감', amount: '−' + fmtNum(settle.allowanceLegacy) + '원' });
        rows.push({ label: '7월 일괄 정산 차액 (아동기본수당)', amount: fmtNum(settle.allowanceRefund) + '원', total: true });
      }
      rows.push({ label: '2027년 출생아 수령액 (아이맞이 + 아동기본수당)', amount: fmtNum(gift2027 + allowance2027) + '원' });
    } else {
      rows.push({ label: '아동기본수당 월액 (13세 미만 ' + under13 + '명 기준)', amount: fmtNum(householdMonthly) + '원' });
    }
    rows.push({ label: '청년문화패스 (' + (youth ? (youthArea === 'nonmetro' ? '비수도권 15만' : '수도권 10만') : '대상 아님') + ')', amount: fmtNum(yPass) + '원' });
    rows.push({ label: '2027년 확정 지원금 합계', amount: fmtNum(total2027Confirmed) + '원', total: true });
    rows.push({ label: '혼인지원금 (입법 진행 · 별도)', amount: fmtNum(marriageAmount) + '원' });

    /* 8) 배지·머리말 */
    var badge, sub;
    if (total2027Confirmed > 0) {
      badge = '2027 확정 지원금 ' + fmtNum(total2027Confirmed) + '원';
      var parts = [];
      if (giftTotal > 0) parts.push('아이맞이 ' + fmtNum(giftTotal) + '원');
      if (allowance2027 > 0) parts.push('아동기본수당 ' + fmtNum(allowance2027) + '원');
      if (yPass > 0) parts.push('청년문화패스 ' + fmtNum(yPass) + '원');
      sub = '2027년 확정 제도 기준 지원금: ' + parts.join(' + ') + '. 아이맞이지원금은 분기별 4회 지급, 아동기본수당은 2027년 출생월~12월 수령분입니다. 13세까지 총액은 ' + fmtNum(totalLifetimeConfirmed) + '원입니다.' + (marriageAmount > 0 ? ' 혼인지원금 100만 원은 입법 진행 중이라 따로 표시했습니다.' : '');
    } else {
      badge = '조건 확인';
      sub = '출산·청년 조건을 선택하면 2027년에 받는 지원금을 계산합니다.';
    }

    return {
      ok: true,
      order: order,
      orderLabel: ORDER_LABEL[order],
      region: region,
      regionLabel: REGION_LABEL[region],
      bornWhen: bornWhen,
      birthMonth: birthMonth,
      hasBirth: hasBirth,
      under13: under13,
      homeCare: homeCare,
      newlywed: newlywed,
      youth: youth,
      youthArea: youthArea,

      gift: {
        total: giftTotal,
        quarterly: giftQuarterly,
        legacyPaid: settle ? settle.giftLegacy : 0,
        refund: settle ? settle.giftRefund : 0,
        pay2027: gift2027
      },
      allowance: {
        monthlyBase: monthlyBase,
        monthlyAdd: monthlyAdd,
        newbornMonthly: newbornMonthly,
        householdMonthly: householdMonthly,
        lifetimeBase: lifetimeBase,
        lifetimeAdd: lifetimeAdd,
        lifetimeTotal: lifetimeTotal,
        legacyPaid: settle ? settle.allowanceLegacy : 0,
        refund: allowanceRefund,
        pay2027: allowance2027
      },
      settlement: settle,
      youthPass: yPass,
      marriage: {
        eligible: newlywed,
        amount: marriageAmount,
        perPerson: newlywed ? RULES.marriage.perPerson : 0,
        status: '입법 진행 · 2027년 하반기 지급 개시 예정'
      },
      total2027Confirmed: total2027Confirmed,
      totalLifetimeConfirmed: totalLifetimeConfirmed,
      totalWithPending: totalWithPending,

      badge: badge,
      sub: sub,
      rows: rows,
      warnings: warnings,
      infos: infos
    };
  }

  var api = {
    RULES: RULES,
    ORDERS: ORDERS,
    ORDER_LABEL: ORDER_LABEL,
    REGIONS: REGIONS,
    REGION_LABEL: REGION_LABEL,
    childGiftAmount: childGiftAmount,
    allowanceMonthly: allowanceMonthly,
    allowanceLifetime: allowanceLifetime,
    legacyPayments: legacyPayments,
    settlement: settlement,
    youthPassAmount: youthPassAmount,
    compute: compute,
    floorDiv: floorDiv,
    toInt: toInt,
    fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.Benefit2027 = api;
})(typeof window !== 'undefined' ? window : globalThis);
