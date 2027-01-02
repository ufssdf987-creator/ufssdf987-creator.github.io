/*!
 * calc.js — 2027 임신 주수·출산 예정일·출산 혜택 계산 엔진
 * ------------------------------------------------------------------
 * 화면(DOM)과 분리된 순수 함수만 둡니다. QuickJS 단위 테스트와 공유합니다.
 *
 *  · 임신 주수: 마지막 생리 시작일(LMP) + 280일 = 출산예정일(40주)
 *               수정일(배란일) + 266일, 초음파 출산예정일은 그대로 사용
 *               생리 주기가 28일이 아니면 (주기 − 28)일만큼 예정일을 옮깁니다.
 *  · 지원금  : 국민행복카드(임신·출산 진료비), 첫만남이용권, 부모급여, 아동수당
 *              기본 2027년 개편(아동기본수당·아이맞이지원금), 선택 2026년 지급 기준. 근거는 index.html ‘계산 근거’와 README 참고.
 */
(function (root) {
  'use strict';

  /* ── 기준 상수 ─────────────────────────────────────────────── */
  var RULES = {
    verifiedAt: '2027-01-02',
    lmpDays: 280,          // LMP → 출산예정일 (40주)
    conceptionDays: 266,   // 수정일 → 출산예정일 (38주)
    maxDays: 315,          // 45주까지만 표시
    cycle: { min: 21, max: 45, standard: 28 },
    trimesters: [
      { key: 'first', label: '초기', range: '0~13주', fromDay: 0, toDay: 97 },
      { key: 'second', label: '중기', range: '14~27주', fromDay: 98, toDay: 195 },
      { key: 'third', label: '후기', range: '28주 이후', fromDay: 196, toDay: 315 }
    ],
    // 산전검사 권장 시기 — 주 단위(fromWeek 주 0일 ~ toWeek 주 6일)
    tests: [
      {
        key: 'first', name: '첫 산전검진', fromWeek: 6, toWeek: 8,
        desc: '초음파로 자궁 내 임신·심박동을 확인하고 기본 혈액·소변검사를 합니다.'
      },
      {
        key: 'nipt', name: '니프티 검사(NIPT)', fromWeek: 10, toWeek: 13,
        desc: '산모 혈액으로 21·18·13번 염색체 삼염색체를 확인합니다. 비급여 40만~70만원대입니다.'
      },
      {
        key: 'nt', name: '1차 기형아·통합선별', fromWeek: 11, toWeek: 13,
        desc: '목덜미투명대(NT) 초음파와 혈액검사를 함께 봅니다. 11주 0일~13주 6일에 합니다.'
      },
      {
        key: 'quad', name: '2차 기형아 검사', fromWeek: 15, toWeek: 20,
        desc: '쿼드·트리플 검사로 신경관 결손과 염색체 이상 위험을 봅니다.'
      },
      {
        key: 'detail', name: '정밀초음파', fromWeek: 20, toWeek: 24,
        desc: '뇌·심장·신장 등 장기별 구조 기형을 정밀하게 확인합니다.'
      },
      {
        key: 'gdm', name: '임당검사(경구당부하)', fromWeek: 24, toWeek: 28,
        desc: '50g 포도당을 마시고 1시간 뒤 혈당을 봅니다. 이상이면 100g 확진검사를 합니다.'
      },
      {
        key: 'anemia', name: '빈혈·혈액 재검사', fromWeek: 24, toWeek: 28,
        desc: '임신성 빈혈과 B형간염·매독 등 감염 항목을 다시 확인합니다.'
      },
      {
        key: 'gbs', name: '막달검사(GBS)', fromWeek: 35, toWeek: 37,
        desc: 'B군 연쇄상구균 배양검사와 자궁경부·태아 위치를 확인합니다.'
      },
      {
        key: 'nst', name: '태동검사(NST)·주 1회 진찰', fromWeek: 36, toWeek: 40,
        desc: '태아 심박과 자궁수축을 보는 비수축검사입니다. 36주 이후 주 1회 진찰합니다.'
      }
    ],
    leave: {
      totalDays: 90,        // 출산전후휴가 90일 (근로기준법 제74조)
      multipleDays: 120,    // 다태아 120일
      afterBirthDays: 45,   // 출산 후 45일 이상 확보 → 예정일 45일 전부터 시작 가능
      paternityDays: 20,    // 배우자 출산휴가 20일 (남녀고용평등법 제18조의2)
      paternityUseDays: 120 // 출산일부터 120일 안에 사용
    }
  };

  var BENEFIT = {
    verifiedAt: '2026-11-29',
    happyCard: {
      single: 1000000,       // 단태아 100만원
      multipleBase: 1400000, // 다태아 기본 140만원
      perFetus: 1000000,     // 태아 1명당 100만원이 되도록 추가 (쌍둥이 200만원)
      weakArea: 200000       // 분만취약지 30일 이상 거주 +20만원
    },
    firstMeeting: { first: 2000000, later: 3000000, years: 2 },
    parentBenefit: {
      firstMonthly: 1000000, firstMonths: 12,   // 0세 월 100만원
      secondMonthly: 500000, secondMonths: 12,  // 1세 월 50만원
      months: 24
    },
    childAllowance: {
      months: 108,           // 2026년 만 9세 미만 = 최대 108개월
      metro: 100000,
      nonmetro: 105000,
      declining: 110000,
      special: 120000,
      localCurrencyBonus: 10000
    },
    applyDays: 60            // 부모급여·아동수당은 출생일 포함 60일 안에 신청해야 소급
  };

  // 17개 시·도 — 수도권(서울·인천·경기)만 기본 10만원, 나머지는 비수도권 10만 5,000원
  var PROVINCES = [
    { key: 'seoul', name: '서울', metro: true },
    { key: 'busan', name: '부산', metro: false },
    { key: 'daegu', name: '대구', metro: false },
    { key: 'incheon', name: '인천', metro: true },
    { key: 'gwangju', name: '광주', metro: false },
    { key: 'daejeon', name: '대전', metro: false },
    { key: 'ulsan', name: '울산', metro: false },
    { key: 'sejong', name: '세종', metro: false },
    { key: 'gyeonggi', name: '경기', metro: true },
    { key: 'gangwon', name: '강원', metro: false },
    { key: 'chungbuk', name: '충북', metro: false },
    { key: 'chungnam', name: '충남', metro: false },
    { key: 'jeonbuk', name: '전북', metro: false },
    { key: 'jeonnam', name: '전남', metro: false },
    { key: 'gyeongbuk', name: '경북', metro: false },
    { key: 'gyeongnam', name: '경남', metro: false },
    { key: 'jeju', name: '제주', metro: false }
  ];

  var RANKS = {
    first: { key: 'first', label: '첫째', firstMeeting: BENEFIT.firstMeeting.first },
    second: { key: 'second', label: '둘째', firstMeeting: BENEFIT.firstMeeting.later },
    third: { key: 'third', label: '셋째 이상', firstMeeting: BENEFIT.firstMeeting.later }
  };

  var DECLINING = {
    none: { key: 'none', label: '해당 없음', amount: 0 },
    declining: { key: 'declining', label: '인구감소지역(우대)', amount: 10000 },
    special: { key: 'special', label: '인구감소지역(특별)', amount: 20000 }
  };

  /* ── 날짜 도우미 (UTC 기준 날짜만 다룹니다) ─────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(value) {
    if (value instanceof Date) {
      return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
    }
    if (typeof value !== 'string') return null;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return t;
  }

  function toISO(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function addDays(iso, n) {
    var t = parseDate(iso);
    if (t === null) return '';
    return toISO(t + n * 86400000);
  }

  function diffDays(fromISO, toISOValue) {
    var a = parseDate(fromISO);
    var b = parseDate(toISOValue);
    if (a === null || b === null) return null;
    return Math.round((b - a) / 86400000);
  }

  function partsOf(iso) {
    var t = parseDate(iso);
    if (t === null) return null;
    var d = new Date(t);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      weekday: d.getUTCDay()
    };
  }

  var WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

  function formatDate(iso) {
    var p = partsOf(iso);
    if (!p) return '—';
    return p.year + '년 ' + p.month + '월 ' + p.day + '일 (' + WEEKDAY[p.weekday] + ')';
  }

  function formatMonthDay(iso) {
    var p = partsOf(iso);
    if (!p) return '—';
    return p.month + '월 ' + p.day + '일';
  }

  function formatDateShort(iso) {
    var p = partsOf(iso);
    if (!p) return '—';
    return p.year + '.' + pad2(p.month) + '.' + pad2(p.day);
  }

  function todayISO() {
    var now = new Date();
    return toISO(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  /* ── 지역·순위 ─────────────────────────────────────────────── */
  function provinceOf(key) {
    for (var i = 0; i < PROVINCES.length; i++) {
      if (PROVINCES[i].key === key || PROVINCES[i].name === key) return PROVINCES[i];
    }
    return PROVINCES[0];
  }

  function rankOf(key) {
    return RANKS[key] || RANKS.first;
  }

  function decliningOf(key) {
    return DECLINING[key] || DECLINING.none;
  }

  /** 아동수당 월액: 인구감소지역이면 수도권·비수도권 구분 없이 11만·12만원 */
  function childAllowanceMonthly(provinceKey, decliningKey) {
    var dec = decliningOf(decliningKey);
    if (dec.key === 'special') return BENEFIT.childAllowance.special;
    if (dec.key === 'declining') return BENEFIT.childAllowance.declining;
    var p = provinceOf(provinceKey);
    return p.metro ? BENEFIT.childAllowance.metro : BENEFIT.childAllowance.nonmetro;
  }

  /* ── 출산예정일·임신 주수 ──────────────────────────────────── */
  function computeDates(input) {
    var o = input || {};
    var mode = o.mode === 'conception' ? 'conception' : (o.mode === 'edd' ? 'edd' : 'lmp');
    var cycle = clamp(Math.round(num(o.cycle, RULES.cycle.standard)), RULES.cycle.min, RULES.cycle.max);
    var adjust = cycle - RULES.cycle.standard;
    var lmp = null, conception = null, edd = null;

    if (mode === 'lmp') {
      lmp = parseDate(o.lmp);
      if (lmp === null) return { ok: false, reason: 'lmp', mode: mode, cycle: cycle };
      edd = lmp + (RULES.lmpDays + adjust) * 86400000;
      conception = edd - RULES.conceptionDays * 86400000;
      lmp = toISO(lmp);
      edd = toISO(edd);
      conception = toISO(conception);
    } else if (mode === 'conception') {
      conception = parseDate(o.conception);
      if (conception === null) return { ok: false, reason: 'conception', mode: mode, cycle: cycle };
      edd = conception + RULES.conceptionDays * 86400000;
      lmp = edd - RULES.lmpDays * 86400000;
      conception = toISO(conception);
      edd = toISO(edd);
      lmp = toISO(lmp);
    } else {
      edd = parseDate(o.edd);
      if (edd === null) return { ok: false, reason: 'edd', mode: mode, cycle: cycle };
      lmp = edd - RULES.lmpDays * 86400000;
      conception = edd - RULES.conceptionDays * 86400000;
      edd = toISO(edd);
      lmp = toISO(lmp);
      conception = toISO(conception);
    }

    return { ok: true, mode: mode, cycle: cycle, adjust: adjust, lmp: lmp, conception: conception, edd: edd };
  }

  function trimesterOf(gaDays) {
    var t = RULES.trimesters;
    if (gaDays <= t[0].toDay) return t[0];
    if (gaDays <= t[1].toDay) return t[1];
    return t[2];
  }

  function gaText(weeks, days) {
    return weeks + '주 ' + days + '일';
  }

  function weekdayLabel(iso) {
    var p = partsOf(iso);
    return p ? WEEKDAY[p.weekday] : '';
  }

  /**
   * 임신 주수·출산예정일·분기·검사 일정을 한 번에 계산합니다.
   * input: { mode, lmp, conception, edd, cycle, today }
   */
  function calcPregnancy(input) {
    var o = input || {};
    var dates = computeDates(o);
    if (!dates.ok) {
      return { ok: false, reason: dates.reason, mode: dates.mode, cycle: dates.cycle };
    }

    var today = parseDate(o.today) !== null ? toISO(parseDate(o.today)) : todayISO();
    var rawDays = diffDays(dates.lmp, today);
    var beforeStart = rawDays < 0;
    var gaDays = clamp(rawDays, 0, RULES.maxDays);
    var weeks = Math.floor(gaDays / 7);
    var days = gaDays % 7;
    var trim = trimesterOf(gaDays);
    var dday = diffDays(today, dates.edd);
    var progress = clamp(gaDays / RULES.lmpDays, 0, 1);
    var weeksLeft = dday === null ? null : Math.ceil(dday / 7);
    var isFullTerm = weeks >= 37 && weeks < 42;
    var isOverdue = dday !== null && dday < 0;
    var isDueSoon = dday !== null && dday >= 0 && dday <= 30;

    var milestones = RULES.tests.map(function (t) {
      var startISO = addDays(dates.lmp, t.fromWeek * 7);
      var endISO = addDays(dates.lmp, t.toWeek * 7 + 6);
      var status = 'upcoming';
      if (diffDays(endISO, today) > 0) status = 'past';          // 이미 끝난 창
      else if (diffDays(startISO, today) >= 0) status = 'now';   // 지금 받을 시기

      return {
        key: t.key,
        name: t.name,
        desc: t.desc,
        fromWeek: t.fromWeek,
        toWeek: t.toWeek,
        window: t.fromWeek + '~' + t.toWeek + '주',
        start: startISO,
        end: endISO,
        status: status
      };
    });

    // 다음 검사(진행 중이거나 가장 가까운 예정)
    var next = null;
    for (var i = 0; i < milestones.length; i++) {
      if (milestones[i].status === 'now') { next = milestones[i]; break; }
    }
    if (!next) {
      for (var j = 0; j < milestones.length; j++) {
        if (milestones[j].status === 'upcoming') { next = milestones[j]; break; }
      }
    }

    var leaveStart = addDays(dates.edd, -RULES.leave.afterBirthDays);
    var paternityDeadline = addDays(dates.edd, RULES.leave.paternityUseDays);

    return {
      ok: true,
      mode: dates.mode,
      cycle: dates.cycle,
      adjust: dates.adjust,
      lmp: dates.lmp,
      conception: dates.conception,
      edd: dates.edd,
      today: today,
      gaDays: gaDays,
      rawDays: rawDays,
      beforeStart: beforeStart,
      weeks: weeks,
      days: days,
      gaText: gaText(weeks, days),
      trimester: trim.key,
      trimesterLabel: trim.label,
      trimesterRange: trim.range,
      dday: dday,
      weeksLeft: weeksLeft,
      progress: progress,
      isFullTerm: isFullTerm,
      isOverdue: isOverdue,
      isDueSoon: isDueSoon,
      milestones: milestones,
      nextTest: next,
      leaveStart: leaveStart,
      paternityDeadline: paternityDeadline,
      eddText: formatDate(dates.edd),
      leaveStartText: formatDate(leaveStart)
    };
  }

  /* ── 출산 혜택 ─────────────────────────────────────────────── */
  /**
   * input: { rank, region(시·도 key), declining(none|declining|special), multiple, weakArea }
   */
  /* ── 2027년 개편 양육지원급여 (아동기본수당·아이맞이지원금) ─────────
   * 2027-07 지급 개시, 2027-01-01 출생아부터 소급(2026-12-02 국회 본회의 의결).
   * 아동기본수당: 13세 미만 기본지역 월 20만·우대지역 월 30만(156개월),
   *   0~1세 가정양육 월 30만 추가(24개월).
   * 아이맞이지원금: 첫째 1,000만·둘째 1,200만·셋째 이상 1,500만, 우대지역 +500만(분기 4회).
   * 2027.1~6월 출생아: 1~6월 기존 아동수당(월 10만)·부모급여(0세 월 100만)·첫만남이용권
   *   (첫째 200만·둘째 이상 300만) 지급 후 7월 차액 일괄 정산. */
  var BENEFIT_2027 = {
    verifiedAt: '2026-12-20',
    allowanceBase: 200000,
    allowancePrefer: 300000,
    homeCareAdd: 300000,
    allowanceMonths: 156,      // 출생월 ~ 13세 생일 도래 달의 전달 (13년)
    homeCareMonths: 24,        // 0~1세
    giftFirst: 10000000,
    giftSecond: 12000000,
    giftThirdPlus: 15000000,
    giftPreferAdd: 5000000,
    legacyParentBenefit0: 1000000,
    legacyChildAllowance: 100000,
    legacyFirstMeetingFirst: 2000000,
    legacyFirstMeetingLater: 3000000
  };

  function giftOfOrder2027(orderKey) {
    if (orderKey === 'first') return BENEFIT_2027.giftFirst;
    if (orderKey === 'second') return BENEFIT_2027.giftSecond;
    return BENEFIT_2027.giftThirdPlus;
  }

  function legacyMeetingOfOrder2027(orderKey) {
    return orderKey === 'first' ? BENEFIT_2027.legacyFirstMeetingFirst : BENEFIT_2027.legacyFirstMeetingLater;
  }

  function calcBenefits2027(input) {
    var o = input || {};
    var rank = rankOf(o.rank);
    var province = provinceOf(o.region);
    var dec = decliningOf(o.declining);
    var multiple = !!o.multiple;
    var weakArea = !!o.weakArea;
    var prefer = !!o.preferRegion;
    var homeCare = o.homeCare !== false;
    var children = multiple ? 2 : 1;

    var rankKey = rank.key === 'third' ? 'thirdPlus' : rank.key;
    var orders;
    if (!multiple) orders = [rankKey];
    else if (rankKey === 'first') orders = ['first', 'second'];
    else if (rankKey === 'second') orders = ['second', 'thirdPlus'];
    else orders = ['thirdPlus', 'thirdPlus'];

    /* 1) 국민행복카드 — 그대로 */
    var happyBase = multiple
      ? Math.max(BENEFIT.happyCard.multipleBase, BENEFIT.happyCard.perFetus * children)
      : BENEFIT.happyCard.single;
    var happyArea = weakArea ? BENEFIT.happyCard.weakArea : 0;
    var happyCard = happyBase + happyArea;

    /* 2) 아이맞이지원금 */
    var giftPer = orders.map(function (k) { return giftOfOrder2027(k) + (prefer ? BENEFIT_2027.giftPreferAdd : 0); });
    var childGift = giftPer.reduce(function (a, b) { return a + b; }, 0);

    /* 3) 아동기본수당 */
    var childMonthly = prefer ? BENEFIT_2027.allowancePrefer : BENEFIT_2027.allowanceBase;
    var addMonthly = homeCare ? BENEFIT_2027.homeCareAdd : 0;
    var allowanceMonthly = childMonthly + addMonthly;
    var perChildLifetime = childMonthly * BENEFIT_2027.allowanceMonths +
      (homeCare ? BENEFIT_2027.homeCareAdd * BENEFIT_2027.homeCareMonths : 0);
    var childAllowance = perChildLifetime * children;

    /* 4) 2027년 1~6월 출생아(출산예정일 기준) 7월 차액 정산 */
    var eddISO = o.edd || null;
    var settlement = null;
    if (eddISO && /^2027-(0[1-6])-/.test(String(eddISO))) {
      var month = parseInt(String(eddISO).slice(5, 7), 10);
      var months = 7 - month;
      var allowanceOwed = allowanceMonthly * months * children;
      var allowanceLegacy = BENEFIT_2027.legacyChildAllowance * months * children;
      var allowanceRefund = Math.max(0, allowanceOwed - allowanceLegacy);
      var giftLegacy = orders.reduce(function (acc, k) {
        return acc + BENEFIT_2027.legacyParentBenefit0 * months + legacyMeetingOfOrder2027(k);
      }, 0);
      var giftRefund = Math.max(0, childGift - giftLegacy);
      settlement = {
        birthMonth: month,
        months: months,
        allowanceOwed: allowanceOwed,
        allowanceLegacy: allowanceLegacy,
        allowanceRefund: allowanceRefund,
        giftLegacy: giftLegacy,
        giftRefund: giftRefund,
        total: allowanceRefund + giftRefund
      };
    }

    var firstYear = allowanceMonthly * children;
    var secondYear = allowanceMonthly * children;
    var afterTwo = childMonthly * children;
    var to24 = happyCard + childGift + allowanceMonthly * 24 * children;
    var total = happyCard + childGift + childAllowance;

    return {
      plan: '2027',
      rank: rank.key,
      rankLabel: rank.label,
      region: province.key,
      regionName: province.name,
      metro: province.metro,
      declining: dec.key,
      decliningLabel: dec.label,
      multiple: multiple,
      weakArea: weakArea,
      preferRegion: prefer,
      homeCare: homeCare,
      children: children,
      happyCardBase: happyBase,
      happyCardArea: happyArea,
      happyCard: happyCard,
      childGift: childGift,
      giftPerChild: giftPer[0],
      childMonthly: childMonthly,
      allowanceMonthly: allowanceMonthly,
      childMonths: BENEFIT_2027.allowanceMonths,
      childAllowance: childAllowance,
      settlement: settlement,
      firstYearMonthly: firstYear,
      secondYearMonthly: secondYear,
      afterTwoMonthly: afterTwo,
      to24: to24,
      total: total
    };
  }

  function calcBenefits(input) {
    var o = input || {};
    if (o.plan === '2027' || o.plan === 2027) return calcBenefits2027(o);
    var rank = rankOf(o.rank);
    var province = provinceOf(o.region);
    var dec = decliningOf(o.declining);
    var multiple = !!o.multiple;
    var weakArea = !!o.weakArea;
    var children = multiple ? 2 : 1;

    // 1) 국민행복카드(임신·출산 진료비)
    var happyBase = multiple
      ? Math.max(BENEFIT.happyCard.multipleBase, BENEFIT.happyCard.perFetus * children)
      : BENEFIT.happyCard.single;
    var happyArea = weakArea ? BENEFIT.happyCard.weakArea : 0;
    var happyCard = happyBase + happyArea;

    // 2) 첫만남이용권 — 아이 1명당, 출생 순위대로 지급
    var firstMeeting;
    if (multiple) {
      firstMeeting = rank.key === 'first'
        ? BENEFIT.firstMeeting.first + BENEFIT.firstMeeting.later   // 첫째 200만 + 둘째 300만
        : BENEFIT.firstMeeting.later * children;                     // 둘째·셋째 → 300만 × 2
    } else {
      firstMeeting = rank.firstMeeting;
    }

    // 3) 부모급여 0세 12개월 + 1세 12개월
    var parentPerChild = BENEFIT.parentBenefit.firstMonthly * BENEFIT.parentBenefit.firstMonths +
      BENEFIT.parentBenefit.secondMonthly * BENEFIT.parentBenefit.secondMonths;
    var parentBenefit = parentPerChild * children;

    // 4) 아동수당 — 만 9세 미만 108개월
    var childMonthly = childAllowanceMonthly(province.key, dec.key);
    var childAllowance = childMonthly * BENEFIT.childAllowance.months * children;

    var firstYear = (BENEFIT.parentBenefit.firstMonthly + childMonthly) * children;
    var secondYear = (BENEFIT.parentBenefit.secondMonthly + childMonthly) * children;
    var afterTwo = childMonthly * children;

    var to24 = happyCard + firstMeeting + parentPerChild * children +
      childMonthly * BENEFIT.parentBenefit.months * children;
    var total = happyCard + firstMeeting + parentBenefit + childAllowance;

    return {
      rank: rank.key,
      rankLabel: rank.label,
      region: province.key,
      regionName: province.name,
      metro: province.metro,
      declining: dec.key,
      decliningLabel: dec.label,
      multiple: multiple,
      weakArea: weakArea,
      children: children,
      happyCardBase: happyBase,
      happyCardArea: happyArea,
      happyCard: happyCard,
      firstMeetingPerChild: rank.key === 'first' ? BENEFIT.firstMeeting.first : BENEFIT.firstMeeting.later,
      firstMeeting: firstMeeting,
      parentPerChild: parentPerChild,
      parentBenefit: parentBenefit,
      childMonthly: childMonthly,
      childMonths: BENEFIT.childAllowance.months,
      childAllowance: childAllowance,
      firstYearMonthly: firstYear,
      secondYearMonthly: secondYear,
      afterTwoMonthly: afterTwo,
      to24: to24,
      total: total
    };
  }

  function calcAll(input) {
    var o = input || {};
    var pregnancy = calcPregnancy(o);
    var benefits = calcBenefits(o);
    return { pregnancy: pregnancy, benefits: benefits };
  }

  /* ── 표시용 도우미 ─────────────────────────────────────────── */
  function group(n) {
    var neg = n < 0;
    var s = String(Math.round(Math.abs(n)));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s.charAt(i);
    }
    return (neg ? '-' : '') + out;
  }

  function won(v) { return group(v) + '원'; }

  /** 3,234만원 · 3,234만 5,000원 · 1억 2,340만원 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + group(eok) + '억' + (man ? ' ' + group(man) + '만원' : '원');
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = Math.round(n % 10000);
      return sign + group(m) + '만' + (rest ? ' ' + group(rest) + '원' : '원');
    }
    return sign + group(n) + '원';
  }

  /** 표 안의 만원 단위 숫자 (예: 11,340,000 → "1,134") */
  function manNum(v) {
    var m = Math.round((v / 10000) * 10) / 10;
    var s = (m % 1 === 0) ? String(m) : m.toFixed(1);
    var parts = s.split('.');
    return group(Number(parts[0])) + (parts[1] ? '.' + parts[1] : '');
  }

  function percent(v, digits) {
    var d = digits === undefined ? 0 : digits;
    return (v * 100).toFixed(d) + '%';
  }

  root.BabyDueCalc = {
    RULES: RULES,
    BENEFIT: BENEFIT,
    BENEFIT_2027: BENEFIT_2027,
    calcBenefits2027: calcBenefits2027,
    PROVINCES: PROVINCES,
    RANKS: RANKS,
    DECLINING: DECLINING,
    parseDate: parseDate,
    toISO: toISO,
    addDays: addDays,
    diffDays: diffDays,
    todayISO: todayISO,
    formatDate: formatDate,
    formatMonthDay: formatMonthDay,
    formatDateShort: formatDateShort,
    weekdayLabel: weekdayLabel,
    provinceOf: provinceOf,
    rankOf: rankOf,
    decliningOf: decliningOf,
    childAllowanceMonthly: childAllowanceMonthly,
    computeDates: computeDates,
    trimesterOf: trimesterOf,
    calcPregnancy: calcPregnancy,
    calcBenefits: calcBenefits,
    calcAll: calcAll,
    toNumber: num,
    group: group,
    won: won,
    wonShort: wonShort,
    manNum: manNum,
    percent: percent
  };
})(typeof window !== 'undefined' ? window : globalThis);
