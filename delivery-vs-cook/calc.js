/*!
 * calc.js — 배달 vs 집밥 한 달 식비 비교·절약 계산기 (105호 /delivery-vs-cook/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.DeliveryVsCook 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 비교 대상: 같은 끼니 수(주 N회 배달 주문)를 '배달'로 시켰을 때와 '집밥(직접 조리 또는 밀키트)'으로
 *    해 먹었을 때의 비용입니다. 모든 단가는 '추정'이며 기본값은 2026-12-31까지 공개된 배달 통계·물가를
 *    참고한 값입니다. 정답이 아니므로 내 실제 주문·장보기 금액으로 바꿔 넣습니다.
 *  · 가구 인원(1~6인): 배달 메뉴 단가·집밥 식재료(밀키트) 단가에 곱합니다.
 *    배달팁·쿠폰·구독 할인·가스·전기·시간 가치는 '1회 주문/1회 조리' 기준(가구 전체)으로 한 번만 붙습니다.
 *  · 배달 1끼(1회 주문) = max(0, 메뉴 단가 × 인원 + 배달팁 − 쿠폰 할인 − (구독 ON ? 구독 할인 : 0))
 *  · 집밥 1끼 = 식재료(또는 밀키트) 단가 × 인원 + (가스·전기 ON ? 가스·전기 : 0) + (시간 가치 ON ? 시간가치 : 0)
 *      시간가치 = round(시급 × 1끼 조리 시간(분) ÷ 60) — 시급 기본 0원이면 0원
 *  · 한 끼 차액 = 배달 1끼 − 집밥 1끼 (양수 = 집밥이 그만큼 저렴, 음수 = 배달이 더 저렴)
 *  · 한 달 절약액 = round(주 N회 × 52주 ÷ 12 × 한 끼 차액 − (구독 ON ? 월 구독료 : 0))
 *      → 한 달을 52/12(=4.3333…)주로 환산합니다. 1년 절약액 = 한 달 절약액 × 12 (정확히 12배).
 *  · 초기 조리도구·용기 비용(ON일 때만): 본전 끼니 = ceil(초기 비용 ÷ 한 끼 차액) (한 끼 차액 ≤ 0이면 본전 없음)
 *      본전 일수 = ceil(본전 끼니 ÷ 주 N회 × 7) — 주 N회가 0이면 계산하지 않음(null)
 *  · 연간 시간 참고 = 주 N회 × 52주 × 1끼 조리·정리 시간(분) — 금액과 별개로 항상 표시
 *  · 열량 참고(1인 1끼 추정 kcal): 한 끼 차이 = (배달 kcal − 집밥 kcal) × 인원, 연간 차이 = 한 끼 차이 × 주 N회 × 52주
 *      열량은 간이 참고용 추정치이며 실제 조리법·양·브랜드에 따라 크게 달라집니다.
 *  · 절약 챌린지 기록: 하루에 한 건 { date: YYYY-MM-DD, type: cook|kit|delivery, saved }.
 *      cook = 직접 조리 1끼 차액, kit = 밀키트 1끼 차액(둘 다 현재 계산 조건으로 기록 시점에 계산해 저장),
 *      delivery = 0. 최대 730건(약 2년). 같은 날짜를 다시 기록하면 덮어씁니다.
 *  · 누적 절약액 = 기록된 saved 합계(cook·kit). 연속 스트릭(일) = 오늘부터 거꾸로 이어진 cook/kit 기록 일수.
 *      오늘 기록이 없으면 어제까지의 연속을 보여 주고(아직 안 적은 날 배려), 오늘이 배달이면 0입니다.
 *      최고 스트릭 = 저장된 기록 전체에서 가장 길었던 연속 cook/kit 일수.
 *  · 이 앱은 참고용 계산·기록 도구이며 실제 청구서·영양 정보·가계부를 대신하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-31';
  var APP_SLUG = 'delivery-vs-cook';

  var HEADCOUNTS = [1, 2, 3, 4, 5, 6];
  var WEEKLY_MIN = 0;
  var WEEKLY_MAX = 21;
  var MAX_ENTRIES = 730;

  var LIMITS = {
    delivery: 1000000,
    cook: 1000000,
    kit: 1000000,
    deliveryKcal: 5000,
    cookKcal: 5000,
    tip: 50000,
    coupon: 100000,
    memberFee: 50000,
    memberDiscount: 50000,
    gas: 50000,
    wage: 1000000,
    minutes: 600,
    startup: 10000000,
    saved: 10000000
  };

  /* 자주 시키는 메뉴 프리셋 8종 — 전부 '1인 1끼' 기준 추정 평균 단가·열량(count: 실제와 다를 수 있음) */
  var PRESETS = [
    { key: 'chicken',   name: '치킨',     emoji: '🍗', delivery: 12500, cook: 4800, kit: 9800, deliveryKcal: 850, cookKcal: 650,
      note: '한 마리 2만 5천 원 안팎을 2인분으로 나눈 1인분 추정' },
    { key: 'tteokbokki', name: '떡볶이',  emoji: '🍢', delivery: 8500,  cook: 2300, kit: 5500, deliveryKcal: 600, cookKcal: 520,
      note: '1인분 배달 주문 추정 · 떡·어묵·양념 장보기 기준' },
    { key: 'malatang',  name: '마라탕',   emoji: '🍲', delivery: 13000, cook: 5500, kit: 8900, deliveryKcal: 800, cookKcal: 650,
      note: '1인분 주문 추정 · 채소·고기·면·소스 장보기 기준' },
    { key: 'kimchi',    name: '김치찌개', emoji: '🥘', delivery: 10000, cook: 3000, kit: 6500, deliveryKcal: 550, cookKcal: 450,
      note: '1인분 백반·찌개 배달 추정 · 김치·돼지고기·두부 기준' },
    { key: 'pasta',     name: '파스타',   emoji: '🍝', delivery: 14000, cook: 3800, kit: 7900, deliveryKcal: 700, cookKcal: 580,
      note: '1인분 배달 추정 · 면·소스·토핑 장보기 기준' },
    { key: 'donkatsu',  name: '돈가스',   emoji: '🍱', delivery: 12000, cook: 4200, kit: 7500, deliveryKcal: 850, cookKcal: 650,
      note: '1인분 배달 추정 · 등심·빵가루·밥·소스 기준' },
    { key: 'salad',     name: '샐러드',   emoji: '🥗', delivery: 11000, cook: 4000, kit: 6900, deliveryKcal: 420, cookKcal: 350,
      note: '1인분 배달 추정 · 채소·닭가슴살·드레싱 기준' },
    { key: 'pizza',     name: '피자',     emoji: '🍕', delivery: 12000, cook: 4800, kit: 8500, deliveryKcal: 780, cookKcal: 640,
      note: '한 판 2만 4천~3만 원을 2~3인분으로 나눈 1인분 추정' }
  ];

  /* 집밥 방식 2종 */
  var MODES = [
    { key: 'cook', label: '직접 조리', emoji: '🍳', unitLabel: '식재료 단가 (1인 1끼)' },
    { key: 'kit',  label: '밀키트',   emoji: '🥘', unitLabel: '밀키트 단가 (1인 1끼)' }
  ];

  /* 절약 챌린지 기록 종류 3종 */
  var ENTRY_TYPES = [
    { key: 'cook',     label: '직접 조리', short: '집밥', emoji: '🍳' },
    { key: 'kit',      label: '밀키트',   short: '밀키트', emoji: '🥘' },
    { key: 'delivery', label: '배달',     short: '배달', emoji: '🛵' }
  ];

  /* 기본값 — 첫 화면: 1인 · 치킨 · 직접 조리 · 주 2회 · 배달팁 3,000원 · 선택 옵션은 모두 OFF */
  var DEFAULT_SETTINGS = {
    headcount: 1,
    mode: 'cook',
    delivery: 12500,
    cook: 4800,
    kit: 9800,
    deliveryKcal: 850,
    cookKcal: 650,
    tip: 3000,
    coupon: 0,
    membership: false,
    memberFee: 3990,
    memberDiscount: 3000,
    gasOn: false,
    gas: 300,
    timeOn: false,
    wage: 0,
    minutes: 30,
    startupOn: false,
    startup: 100000,
    weekly: 2
  };

  var ERROR_TEXT = {
    date: '날짜를 올바르게 골라 주세요.',
    type: '기록 종류를 골라 주세요.',
    future: '오늘 이후 날짜는 기록할 수 없어요.',
    backupJson: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).',
    backupShape: '백업 파일 형식이 올바르지 않습니다.',
    backupApp: '이 앱의 백업 파일이 아닙니다.'
  };

  /* ── 기본 도우미 ──────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    var s = String(v == null ? '' : v).replace(/[,\s원₩]/g, '');
    if (s === '') return NaN;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  function fmtInt(n) {
    var num = Number(n);
    if (!isFinite(num)) num = 0;
    var v = Math.round(num);
    var neg = v < 0;
    var s = String(Math.abs(v));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s[i];
    }
    return (neg ? '-' : '') + out;
  }

  function fmtWon(n) { return fmtInt(n) + '원'; }

  function fmtSignedInt(n) {
    var num = Number(n);
    if (!isFinite(num)) num = 0;
    var v = Math.round(num);
    if (v > 0) return '+' + fmtInt(v);
    return fmtInt(v);
  }

  function fmtSignedWon(n) {
    var num = Number(n);
    if (!isFinite(num)) num = 0;
    var v = Math.round(num);
    if (v > 0) return '+' + fmtWon(v);
    return fmtWon(v);
  }

  function fmtKcal(n) {
    var num = Number(n);
    if (!isFinite(num)) num = 0;
    var v = Math.round(num);
    var neg = v < 0;
    var s = String(Math.abs(v));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s[i];
    }
    return (neg ? '-' : '') + out + ' kcal';
  }

  /* 분 → '○시간 ○분' (60분 미만은 '○분') */
  function fmtDuration(totalMinutes) {
    var num = Number(totalMinutes);
    if (!isFinite(num)) num = 0;
    var m = Math.max(0, Math.round(num));
    var h = Math.floor(m / 60);
    var r = m % 60;
    if (h === 0) return r + '분';
    return h + '시간' + (r > 0 ? ' ' + r + '분' : '');
  }

  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    var d = new Date(y, mo - 1, da, 12, 0, 0);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }

  function isValidKey(key) { return !!parseKey(key); }

  function toKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function addDays(key, n) {
    var d = parseKey(key);
    if (!d) return null;
    d.setDate(d.getDate() + Number(n));
    return toKey(d);
  }

  function daysInMonth(year, month) {
    var y = Math.round(Number(year) || 0);
    var m = Math.round(Number(month) || 0);
    if (m < 1 || m > 12) return 0;
    return new Date(y, m, 0, 12, 0, 0).getDate();
  }

  function monthKeyOf(year, month) { return String(year) + '-' + pad2(month); }

  function monthShift(year, month, delta) {
    var idx = (Math.round(Number(year) || 0) * 12 + (Math.round(Number(month) || 1) - 1)) + Math.round(Number(delta) || 0);
    var y = Math.floor(idx / 12);
    var m = (idx % 12 + 12) % 12 + 1;
    return { year: y, month: m };
  }

  /* ── 목록 조회 ────────────────────────────────────────────── */
  function findPreset(key) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].key === key) return PRESETS[i];
    return null;
  }

  function findMode(key) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].key === key) return MODES[i];
    return null;
  }

  function findEntryType(key) {
    for (var i = 0; i < ENTRY_TYPES.length; i++) if (ENTRY_TYPES[i].key === key) return ENTRY_TYPES[i];
    return null;
  }

  function isEntryType(key) { return !!findEntryType(key); }

  /* 현재 입력값이 어떤 프리셋과 정확히 같은지 (없으면 null = 직접 입력) */
  function matchPreset(settings) {
    var s = sanitizeSettings(settings);
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i];
      if (s.delivery === p.delivery && s.cook === p.cook && s.kit === p.kit &&
          s.deliveryKcal === p.deliveryKcal && s.cookKcal === p.cookKcal) return p.key;
    }
    return null;
  }

  /* ── 입력 정리 ────────────────────────────────────────────── */
  function intIn(v, min, max, def) {
    var n = parseNum(v);
    if (!isFinite(n)) return def;
    n = Math.round(n);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function sanitizeSettings(raw) {
    var o = (raw && typeof raw === 'object') ? raw : {};
    var D = DEFAULT_SETTINGS;
    var hc = intIn(o.headcount, 1, 6, D.headcount);
    var mode = (o.mode === 'cook' || o.mode === 'kit') ? o.mode : D.mode;
    return {
      headcount: hc,
      mode: mode,
      delivery: intIn(o.delivery, 0, LIMITS.delivery, D.delivery),
      cook: intIn(o.cook, 0, LIMITS.cook, D.cook),
      kit: intIn(o.kit, 0, LIMITS.kit, D.kit),
      deliveryKcal: intIn(o.deliveryKcal, 0, LIMITS.deliveryKcal, D.deliveryKcal),
      cookKcal: intIn(o.cookKcal, 0, LIMITS.cookKcal, D.cookKcal),
      tip: intIn(o.tip, 0, LIMITS.tip, D.tip),
      coupon: intIn(o.coupon, 0, LIMITS.coupon, D.coupon),
      membership: o.membership === true,
      memberFee: intIn(o.memberFee, 0, LIMITS.memberFee, D.memberFee),
      memberDiscount: intIn(o.memberDiscount, 0, LIMITS.memberDiscount, D.memberDiscount),
      gasOn: o.gasOn === true,
      gas: intIn(o.gas, 0, LIMITS.gas, D.gas),
      timeOn: o.timeOn === true,
      wage: intIn(o.wage, 0, LIMITS.wage, D.wage),
      minutes: intIn(o.minutes, 0, LIMITS.minutes, D.minutes),
      startupOn: o.startupOn === true,
      startup: intIn(o.startup, 0, LIMITS.startup, D.startup),
      weekly: intIn(o.weekly, WEEKLY_MIN, WEEKLY_MAX, D.weekly)
    };
  }

  function defaultSettings() {
    var out = {};
    for (var k in DEFAULT_SETTINGS) if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k)) out[k] = DEFAULT_SETTINGS[k];
    return out;
  }

  /* ── 비교 계산 ────────────────────────────────────────────── */
  function diffSentence(d) {
    if (d > 0) return '집밥이 한 끼에 ' + fmtWon(d) + ' 저렴해요';
    if (d < 0) return '이 조건에서는 배달이 한 끼에 ' + fmtWon(-d) + ' 저렴해요';
    return '한 끼 비용이 같아요';
  }

  function monthlySentence(m) {
    if (m > 0) return '한 달에 ' + fmtWon(m) + ' 절약';
    if (m < 0) return '한 달에 ' + fmtWon(-m) + ' 더 지출';
    return '한 달 차이 없음';
  }

  function breakEvenText(be) {
    if (!be || be.status === 'off') return '초기 조리도구·용기 비용을 켜면 본전 끼니와 일수를 계산해 드려요.';
    if (be.status === 'zero') return '초기 비용이 0원이라 본전 계산이 필요 없어요.';
    if (be.status === 'none') return '집밥 한 끼가 배달보다 비싸거나 같아 초기 비용을 본전 뽑기 어려워요.';
    var s = '초기 비용 ' + fmtWon(be.cost) + '은 ' + fmtInt(be.meals) + '끼면 본전';
    if (be.days !== null) s += ' · 주 ' + be.weekly + '회 기준 약 ' + fmtInt(be.days) + '일';
    else s += ' · 주 배달 횟수를 1회 이상 넣으면 일수도 계산해 드려요';
    return s;
  }

  function compare(settings) {
    var s = sanitizeSettings(settings);
    var hc = s.headcount;
    var modeInfo = findMode(s.mode) || MODES[0];

    /* 배달 1끼(1회 주문) */
    var menuTotal = s.delivery * hc;
    var memberDisc = s.membership ? s.memberDiscount : 0;
    var orderRaw = menuTotal + s.tip - s.coupon - memberDisc;
    var deliveryPerMeal = Math.max(0, orderRaw);

    /* 집밥 1끼 */
    var unit = (s.mode === 'kit') ? s.kit : s.cook;
    var foodTotal = unit * hc;
    var gasCost = s.gasOn ? s.gas : 0;
    var timeValue = s.timeOn ? Math.round(s.wage * s.minutes / 60) : 0;
    var cookPerMeal = foodTotal + gasCost + timeValue;

    /* 차액·월·연 */
    var mealDiff = deliveryPerMeal - cookPerMeal;
    var perPersonDiff = Math.round(mealDiff / hc);
    var perPersonDelivery = Math.round(deliveryPerMeal / hc);
    var perPersonCook = Math.round(cookPerMeal / hc);

    var weekly = s.weekly;
    var monthlyMealsRaw = weekly * 52 / 12;
    var mealsPerMonth = Math.round(monthlyMealsRaw * 10) / 10;
    var annualMeals = weekly * 52;
    var memberFeeMonthly = s.membership ? s.memberFee : 0;
    var monthlySavings = Math.round(monthlyMealsRaw * mealDiff - memberFeeMonthly);
    var annualSavings = monthlySavings * 12;

    var monthlyDeliveryCost = Math.round(monthlyMealsRaw * deliveryPerMeal + memberFeeMonthly);
    var monthlyCookCost = Math.round(monthlyMealsRaw * cookPerMeal);

    /* 구독 손익: 월 구독 할인 합계 vs 월 구독료 */
    var memberDiscountMonthly = s.membership ? Math.round(monthlyMealsRaw * s.memberDiscount) : 0;
    var memberNetMonthly = s.membership ? memberDiscountMonthly - s.memberFee : 0;
    var memberOrdersNeeded = (s.membership && s.memberDiscount > 0) ? Math.ceil(s.memberFee / s.memberDiscount) : null;

    /* 초기 비용 본전 */
    var be;
    if (!s.startupOn) be = { status: 'off', cost: 0, meals: null, days: null, weekly: weekly };
    else if (s.startup === 0) be = { status: 'zero', cost: 0, meals: null, days: null, weekly: weekly };
    else if (mealDiff > 0) {
      var beMeals = Math.ceil(s.startup / mealDiff);
      var beDays = weekly > 0 ? Math.ceil(beMeals * 7 / weekly) : null;
      be = { status: 'ok', cost: s.startup, meals: beMeals, days: beDays, weekly: weekly };
    } else be = { status: 'none', cost: s.startup, meals: null, days: null, weekly: weekly };

    /* 시간 참고 */
    var annualMinutes = weekly * 52 * s.minutes;
    var annualTimeValue = s.timeOn ? Math.round(s.wage * annualMinutes / 60) : 0;

    /* 열량 참고 (1인 1끼 추정) */
    var deliveryKcalPerMeal = s.deliveryKcal * hc;
    var cookKcalPerMeal = s.cookKcal * hc;
    var kcalDiffPerMeal = deliveryKcalPerMeal - cookKcalPerMeal;
    var annualKcalDiff = kcalDiffPerMeal * weekly * 52;

    var presetKey = matchPreset(s);
    var preset = presetKey ? findPreset(presetKey) : null;

    var res = {
      settings: s,
      headcount: hc,
      mode: s.mode,
      modeLabel: modeInfo.label,
      modeUnitLabel: modeInfo.unitLabel,
      unit: unit,
      presetKey: presetKey,
      presetName: preset ? preset.name : null,

      delivery: {
        menuUnit: s.delivery,
        menuTotal: menuTotal,
        tip: s.tip,
        coupon: s.coupon,
        memberDiscount: memberDisc,
        perMeal: deliveryPerMeal,
        perPerson: perPersonDelivery
      },
      cook: {
        unit: unit,
        foodTotal: foodTotal,
        gas: gasCost,
        timeValue: timeValue,
        perMeal: cookPerMeal,
        perPerson: perPersonCook
      },

      mealDiff: mealDiff,
      perPersonDiff: perPersonDiff,
      weekly: weekly,
      mealsPerMonth: mealsPerMonth,
      annualMeals: annualMeals,
      memberFeeMonthly: memberFeeMonthly,
      monthlySavings: monthlySavings,
      annualSavings: annualSavings,
      monthlyDeliveryCost: monthlyDeliveryCost,
      monthlyCookCost: monthlyCookCost,

      membership: {
        on: s.membership,
        feeMonthly: s.memberFee,
        discountPerOrder: s.memberDiscount,
        discountMonthly: memberDiscountMonthly,
        netMonthly: memberNetMonthly,
        ordersNeeded: memberOrdersNeeded
      },
      breakEven: be,
      time: {
        minutesPerMeal: s.minutes,
        annualMinutes: annualMinutes,
        annualValue: annualTimeValue
      },
      kcal: {
        deliveryPerMeal: deliveryKcalPerMeal,
        cookPerMeal: cookKcalPerMeal,
        diffPerMeal: kcalDiffPerMeal,
        annualDiff: annualKcalDiff
      }
    };

    res.sentence = diffSentence(mealDiff);
    res.monthlySentence = monthlySentence(monthlySavings);
    res.breakEvenText = breakEvenText(be);
    res.contextText = (hc === 1 ? '1인 가구' : hc + '인 가구') + ' · 주 ' + weekly + '회 배달을 ' + modeInfo.label + '로 바꿀 때 기준이에요.';
    res.formulaText = '배달 1끼 ' + fmtWon(deliveryPerMeal) + ' − ' + modeInfo.label + ' 1끼 ' + fmtWon(cookPerMeal) +
      ' = 한 끼 차액 ' + fmtSignedWon(mealDiff) +
      ' · 한 달 = 한 끼 차액 × 주 ' + weekly + '회 × 52주 ÷ 12 − 구독료 ' + fmtWon(memberFeeMonthly) + ' = ' + fmtSignedWon(monthlySavings) +
      ' · 1년 = 한 달 × 12 = ' + fmtSignedWon(annualSavings);
    res.tip = buildTip(res);
    return res;
  }

  function buildTip(res) {
    var s = res.settings;
    if (res.mealDiff < 0) {
      return '이 조건에서는 배달이 더 저렴해요. 배달 메뉴를 바꾸거나 장보기 단가·쿠폰을 다시 확인해 보세요.';
    }
    if (s.membership) {
      if (res.membership.ordersNeeded !== null && res.membership.netMonthly < 0) {
        return '구독 할인이 월 구독료보다 작아요 — 한 달에 ' + res.membership.ordersNeeded + '회 이상 주문해야 구독 본전이에요(지금은 월 약 ' + res.mealsPerMonth + '회).';
      }
      if (res.membership.ordersNeeded !== null) {
        return '구독은 한 달 ' + res.membership.ordersNeeded + '회 이상 주문하면 본전이에요(지금은 월 약 ' + res.mealsPerMonth + '회 · 구독 순이득 ' + fmtSignedWon(res.membership.netMonthly) + ').';
      }
      return '구독 주문당 할인을 0원으로 두면 구독료만 비용으로 잡혀요. 실제 할인액을 넣어 보세요.';
    }
    if (s.tip >= 1000) {
      return '배달팁 ' + fmtWon(s.tip) + '만 빼도 한 끼 차이가 ' + fmtWon(res.mealDiff + s.tip) + '까지 커져요. 쿠폰이 있으면 주문당 할인에 넣어 보세요.';
    }
    if (res.breakEven.status === 'ok') {
      return '초기 비용 ' + fmtWon(res.breakEven.cost) + '은 ' + fmtInt(res.breakEven.meals) + '끼면 본전이에요.';
    }
    return '배달은 배달팁까지 포함한 금액이에요. 쿠폰이 있으면 주문당 할인에 넣어 보세요.';
  }

  /* ── 절약 챌린지 기록 ─────────────────────────────────────── */
  function clampSaved(v) {
    var n = Math.round(Number(v) || 0);
    if (n < -LIMITS.saved) return -LIMITS.saved;
    if (n > LIMITS.saved) return LIMITS.saved;
    return n;
  }

  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var date = String(raw.date == null ? '' : raw.date);
    if (!isValidKey(date)) return null;
    var type = raw.type;
    if (!isEntryType(type)) return null;
    var saved = type === 'delivery' ? 0 : clampSaved(raw.saved);
    return { date: date, type: type, saved: saved };
  }

  function sanitizeEntries(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var e = sanitizeEntry(list[i]);
      if (!e) continue;
      if (seen[e.date] === undefined) { seen[e.date] = out.length; out.push(e); }
      else out[seen[e.date]] = e;   /* 같은 날짜는 뒤에 온 기록이 이김 */
    }
    out.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    if (out.length > MAX_ENTRIES) out = out.slice(out.length - MAX_ENTRIES);
    return out;
  }

  function defaultState() {
    return { entries: [], settings: defaultSettings() };
  }

  function sanitizeState(raw) {
    var o = (raw && typeof raw === 'object') ? raw : {};
    return {
      entries: sanitizeEntries(o.entries),
      settings: sanitizeSettings(o.settings)
    };
  }

  function entryFor(entries, date) {
    var list = sanitizeEntries(entries);
    for (var i = 0; i < list.length; i++) if (list[i].date === date) return list[i];
    return null;
  }

  /* 하루 기록 설정(같은 날짜 덮어쓰기). todayKey 를 주면 미래 날짜를 거절합니다. */
  function setEntry(entries, date, type, saved, todayKey) {
    var key = String(date == null ? '' : date);
    if (!isValidKey(key)) return { ok: false, error: ERROR_TEXT.date, list: sanitizeEntries(entries) };
    if (!isEntryType(type)) return { ok: false, error: ERROR_TEXT.type, list: sanitizeEntries(entries) };
    if (todayKey && key > String(todayKey)) return { ok: false, error: ERROR_TEXT.future, list: sanitizeEntries(entries) };
    var list = sanitizeEntries(entries).filter(function (e) { return e.date !== key; });
    var entry = { date: key, type: type, saved: type === 'delivery' ? 0 : clampSaved(saved) };
    list.push(entry);
    list.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    if (list.length > MAX_ENTRIES) list = list.slice(list.length - MAX_ENTRIES);
    return { ok: true, list: list, entry: entry };
  }

  function removeEntry(entries, date) {
    var key = String(date == null ? '' : date);
    var list = sanitizeEntries(entries).filter(function (e) { return e.date !== key; });
    return { ok: true, list: list };
  }

  /* 기록 시점의 절약액: cook = 직접 조리 1끼 차액, kit = 밀키트 1끼 차액, delivery = 0 */
  function savedForType(settings, type) {
    var s = sanitizeSettings(settings);
    if (type === 'delivery') return 0;
    if (type === 'kit') { s.mode = 'kit'; return compare(s).mealDiff; }
    if (type === 'cook') { s.mode = 'cook'; return compare(s).mealDiff; }
    return 0;
  }

  function calcChallenge(entries, todayKey) {
    var list = sanitizeEntries(entries);
    var map = {};
    var totalSaved = 0, cookDays = 0, kitDays = 0, deliveryDays = 0;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      map[e.date] = e;
      if (e.type === 'delivery') deliveryDays++;
      else {
        totalSaved += e.saved;
        if (e.type === 'cook') cookDays++; else kitDays++;
      }
    }
    var today = isValidKey(todayKey) ? String(todayKey) : null;
    var todayEntry = (today && map[today]) ? map[today] : null;
    var todayType = todayEntry ? todayEntry.type : null;
    var todaySaved = todayEntry ? todayEntry.saved : 0;

    /* 연속 스트릭: 오늘이 배달이면 0, 오늘 기록이 없으면 어제까지의 연속을 이어 보여 줌 */
    var streak = 0;
    if (today && todayType !== 'delivery') {
      var cur = todayType === null ? addDays(today, -1) : today;
      while (cur && map[cur] && (map[cur].type === 'cook' || map[cur].type === 'kit')) {
        streak++;
        cur = addDays(cur, -1);
      }
    }
    var bestStreak = 0, run = 0, prev = null;
    for (var j = 0; j < list.length; j++) {
      var r = list[j];
      if (r.type === 'cook' || r.type === 'kit') {
        if (prev !== null && addDays(prev, 1) === r.date) run++; else run = 1;
        if (run > bestStreak) bestStreak = run;
        prev = r.date;
      } else {
        run = 0; prev = null;
      }
    }
    return {
      totalSaved: totalSaved,
      cookDays: cookDays,
      kitDays: kitDays,
      homedDays: cookDays + kitDays,
      deliveryDays: deliveryDays,
      recordedDays: list.length,
      todayType: todayType,
      todaySaved: todaySaved,
      streak: streak,
      bestStreak: bestStreak,
      lastDate: list.length ? list[list.length - 1].date : null
    };
  }

  /* 한 달 통계 (year, month 1~12) */
  function monthStats(entries, year, month) {
    var list = sanitizeEntries(entries);
    var prefix = monthKeyOf(year, month);
    var out = {
      year: Math.round(Number(year) || 0), month: Math.round(Number(month) || 0),
      daysInMonth: daysInMonth(year, month),
      cookDays: 0, kitDays: 0, deliveryDays: 0, recordedDays: 0,
      savedTotal: 0, bestDay: null, bestSaved: 0
    };
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.date.slice(0, 7) !== prefix) continue;
      out.recordedDays++;
      if (e.type === 'delivery') out.deliveryDays++;
      else {
        if (e.type === 'cook') out.cookDays++; else out.kitDays++;
        out.savedTotal += e.saved;
        if (e.saved > out.bestSaved) { out.bestSaved = e.saved; out.bestDay = Number(e.date.slice(8, 10)); }
      }
    }
    return out;
  }

  /* 달력 칸: 일요일 시작, 7칸씩 주 단위. 빈 칸은 null */
  function calendarCells(entries, year, month) {
    var list = sanitizeEntries(entries);
    var map = {};
    for (var i = 0; i < list.length; i++) map[list[i].date] = list[i];
    var y = Math.round(Number(year) || 0), m = Math.round(Number(month) || 0);
    var first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    var dim = daysInMonth(y, m);
    var cells = [];
    for (var b = 0; b < first; b++) cells.push(null);
    for (var d = 1; d <= dim; d++) {
      var key = String(y) + '-' + pad2(m) + '-' + pad2(d);
      var e = map[key];
      cells.push({ day: d, date: key, type: e ? e.type : null, saved: e ? e.saved : 0 });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    var weeks = [];
    for (var w = 0; w < cells.length; w += 7) weeks.push(cells.slice(w, w + 7));
    return weeks;
  }

  /* 월간 바 차트 데이터: 그 달의 모든 날. h = 0~1 (그 달 최대 절약액 대비) */
  function chartBars(entries, year, month) {
    var list = sanitizeEntries(entries);
    var map = {};
    for (var i = 0; i < list.length; i++) map[list[i].date] = list[i];
    var dim = daysInMonth(year, month);
    var raw = [];
    var maxSaved = 0;
    for (var d = 1; d <= dim; d++) {
      var key = monthKeyOf(year, month) + '-' + pad2(d);
      var e = map[key];
      var saved = e ? e.saved : 0;
      if (e && e.type !== 'delivery' && saved > maxSaved) maxSaved = saved;
      raw.push({ day: d, date: key, type: e ? e.type : null, saved: saved });
    }
    for (var j = 0; j < raw.length; j++) {
      var r = raw[j];
      r.h = (maxSaved > 0 && r.type !== null && r.type !== 'delivery' && r.saved > 0) ? Math.round(r.saved / maxSaved * 1000) / 1000 : 0;
      r.negative = r.type !== null && r.type !== 'delivery' && r.saved < 0;
    }
    return { bars: raw, maxSaved: maxSaved, daysInMonth: dim };
  }

  /* ── 요약 문구 ────────────────────────────────────────────── */
  function summaryText(state, siteUrl) {
    var st = sanitizeState(state);
    var r = compare(st.settings);
    var ch = calcChallenge(st.entries, toKey(new Date()));
    var lines = [];
    lines.push('[배달 vs 집밥 계산 요약]');
    lines.push('· 조건: ' + (r.headcount === 1 ? '1인 가구' : r.headcount + '인 가구') + ' · 주 ' + r.weekly + '회 · ' + r.modeLabel +
      (r.presetName ? ' · ' + r.presetName : ''));
    lines.push('· 배달 1끼 ' + fmtWon(r.delivery.perMeal) + ' vs ' + r.modeLabel + ' 1끼 ' + fmtWon(r.cook.perMeal) +
      ' → 한 끼 차액 ' + fmtSignedWon(r.mealDiff) + ' (' + r.sentence + ')');
    lines.push('· 한 달 ' + fmtSignedWon(r.monthlySavings) + ' · 1년 ' + fmtSignedWon(r.annualSavings));
    lines.push('· 초기 비용 본전: ' + r.breakEvenText);
    lines.push('· 연간 조리 시간 참고: ' + fmtDuration(r.time.annualMinutes) + ' · 연간 열량 차이(간이 참고): ' + fmtKcal(r.kcal.annualDiff));
    lines.push('');
    lines.push('[절약 챌린지]');
    if (ch.recordedDays === 0) {
      lines.push('· 아직 기록이 없어요.');
    } else {
      lines.push('· 기록 ' + ch.recordedDays + '일 · 직접 조리 ' + ch.cookDays + '일 · 밀키트 ' + ch.kitDays + '일 · 배달 ' + ch.deliveryDays + '일');
      lines.push('· 누적 절약액 ' + fmtSignedWon(ch.totalSaved) + ' · 연속 ' + ch.streak + '일 · 최고 ' + ch.bestStreak + '일');
    }
    if (siteUrl) {
      lines.push('');
      lines.push(siteUrl);
    }
    return lines.join('\n');
  }

  /* ── 백업 ────────────────────────────────────────────────── */
  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: APP_SLUG, v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: ERROR_TEXT.backupJson }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, error: ERROR_TEXT.backupShape };
    var payload = null;
    if (obj.app === APP_SLUG && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (obj.app && obj.app !== APP_SLUG) return { ok: false, error: ERROR_TEXT.backupApp };
    else if (Array.isArray(obj.entries)) payload = obj;
    if (!payload || !Array.isArray(payload.entries)) return { ok: false, error: ERROR_TEXT.backupApp };
    var clean = sanitizeState(payload);
    return { ok: true, entries: clean.entries, settings: clean.settings };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    APP_SLUG: APP_SLUG,
    HEADCOUNTS: HEADCOUNTS,
    WEEKLY_MIN: WEEKLY_MIN,
    WEEKLY_MAX: WEEKLY_MAX,
    MAX_ENTRIES: MAX_ENTRIES,
    LIMITS: LIMITS,
    PRESETS: PRESETS,
    MODES: MODES,
    ENTRY_TYPES: ENTRY_TYPES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    ERROR_TEXT: ERROR_TEXT,

    parseNum: parseNum, fmtInt: fmtInt, fmtWon: fmtWon,
    fmtSignedInt: fmtSignedInt, fmtSignedWon: fmtSignedWon, fmtKcal: fmtKcal, fmtDuration: fmtDuration,
    parseKey: parseKey, isValidKey: isValidKey, toKey: toKey, addDays: addDays, pad2: pad2,
    daysInMonth: daysInMonth, monthKeyOf: monthKeyOf, monthShift: monthShift,

    findPreset: findPreset, findMode: findMode, findEntryType: findEntryType, isEntryType: isEntryType,
    matchPreset: matchPreset,
    sanitizeSettings: sanitizeSettings, defaultSettings: defaultSettings,
    diffSentence: diffSentence, monthlySentence: monthlySentence, breakEvenText: breakEvenText,
    compare: compare, buildTip: buildTip, savedForType: savedForType,

    sanitizeEntry: sanitizeEntry, sanitizeEntries: sanitizeEntries,
    defaultState: defaultState, sanitizeState: sanitizeState,
    entryFor: entryFor, setEntry: setEntry, removeEntry: removeEntry,
    calcChallenge: calcChallenge, monthStats: monthStats, calendarCells: calendarCells, chartBars: chartBars,
    summaryText: summaryText, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DeliveryVsCook = api;
})(typeof window !== 'undefined' ? window : globalThis);
