/*!
 * calc.js — 카페 vs 홈카페 본전 계산기 (98호 /coffee-breakeven/)
 *   1) calc(input): 한 잔 원가 · 연간/월 비용 · 본전(개월·잔 수) · 1년/3년 누적 절약 · 0~36개월 누적 시계열
 *   2) comparePresets(input): 내 홈카페 조건 × 카페 프리셋 4종 비교
 *   3) homePresetRows(): 프리셋 예시 조건(프랜차이즈 4,700원 · 주 5일 · 하루 1잔) × 홈카페 유형 4종
 *   4) cupUnitCalc(price, total, dose): 봉지·박스 가격으로 잔당 단가 계산 도우미
 *   5) toBackup / parseBackup / blankCalc / defaultState / sampleState / sanitizeCalc
 * 2026-12-30 기준.
 *
 * 계산 규칙 (원 단위 정수 — 반올림·올림은 아래에 표시)
 *  · 홈카페 1잔 변동비 = 원두·캡슐 + 우유·시럽 + 종이컵·필터 + 전기·세척제 (원/잔)
 *  · 초기 투자비 = 머신·기기 + 그라인더 + 소품
 *  · 연간 잔 수 (week)  = 마시는 날(일/주) × 하루 잔 수 × 52주
 *    연간 잔 수 (month) = 마시는 날(일/월) × 하루 잔 수 × 12개월
 *  · 카페 연간 비용 = 한 잔 가격 × 연간 잔 수  (구독·패스권: 12 × 월 정액 + 잔당 추가금 × 연간 잔 수)
 *  · 홈카페 연간 변동비 = 홈카페 1잔 변동비 × 연간 잔 수
 *  · 연간 절약액 = 카페 연간 비용 − 홈카페 연간 변동비 (정수)
 *  · 본전 개월 = 초기 투자비 × 12 ÷ 연간 절약액 (소수 첫째 자리 반올림, 올림한 개월차부터 누적 이득)
 *  · 본전 잔 수 = 초기 투자비 × 연간 잔 수 ÷ 연간 절약액 (소수 첫째 자리 반올림, 올림한 잔째부터 누적 이득)
 *  · 1년 누적 절약액 = 연간 절약액 − 초기 투자비
 *   3년 누적 절약액 = 3 × 연간 절약액 − 초기 투자비
 *  · N개월 누적: 카페 = 카페 연간 비용 × N ÷ 12, 홈카페 = 초기 투자비 + 홈카페 연간 변동비 × N ÷ 12
 *  · 연간 절약액 ≤ 0 → 본전 없음(0이면 동일, 음수면 매달 더 지출)
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-30',
    maxPrice: 10000000,      // 머신·그라인더·소품·카페 한 잔 가격 상한 1,000만 원
    maxMonthlyFee: 1000000,  // 구독·패스권 월 정액 상한 100만 원
    maxPerCup: 100000,       // 잔당 단가 상한 10만 원
    maxDaysWeek: 7,
    maxDaysMonth: 30,
    maxCupsPerDay: 20,
    horizon: 36,             // 누적 비교 기간(개월)
    weeksPerYear: 52,
    monthsPerYear: 12,
    passCouponHint: 20,      // 구독·패스권 월 쿠폰 한도 안내 기준(예: 월 20회)
    cafeOrder: ['franchise', 'budget', 'conv', 'pass'],
    homeOrder: ['capsule', 'semi', 'auto', 'handdrip'],
    /* 카페 프리셋 — 2026-12-30 확인 예시값 (모든 숫자는 화면에서 직접 수정 가능) */
    cafePresets: {
      franchise: { key: 'franchise', label: '프랜차이즈 카페', sub: '스타벅스·투썸 톨 4,700원', mode: 'cup', price: 4700 },
      budget: { key: 'budget', label: '저가 커피', sub: '메가·빽다방 아이스 2,000원', mode: 'cup', price: 2000 },
      conv: { key: 'conv', label: '편의점 커피', sub: 'CU 겟커피 L 1,500원', mode: 'cup', price: 1500 },
      pass: { key: 'pass', label: '카페 구독·패스권', sub: '월 9,900원 + 잔당 1,000원', mode: 'pass', monthly: 9900, perCup: 1000 }
    },
    /* 홈카페 유형 프리셋 — 2026-12-30 판매가·제조사 안내 참고 예시값 */
    homePresets: {
      capsule: { key: 'capsule', label: '캡슐 머신', sub: '에센자 미니급 · 캡슐 720원', machine: 149000, grinder: 0, extras: 30000, bean: 720, milk: 0, cup: 0, utility: 20 },
      semi: { key: 'semi', label: '반자동 에스프레소', sub: '데디카급 + 그라인더 · 원두 460원', machine: 219000, grinder: 129000, extras: 55000, bean: 460, milk: 0, cup: 0, utility: 30 },
      auto: { key: 'auto', label: '전자동 머신', sub: '마그니피카급 · 원두 300원', machine: 508000, grinder: 0, extras: 40000, bean: 300, milk: 0, cup: 0, utility: 25 },
      handdrip: { key: 'handdrip', label: '핸드드립', sub: '드리퍼·서버·그라인더 · 필터 30원', machine: 39000, grinder: 79000, extras: 60000, bean: 380, milk: 0, cup: 30, utility: 20 }
    }
  };

  /* ── 숫자 도우미 ─────────────────────────────────────────── */
  function toInt(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0;
    var s = String(v).replace(/,/g, '').replace(/[^0-9.-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? Math.round(n) : 0;
  }
  function toNum(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function nonNegInt(v) {
    var n = toInt(v);
    if (n < 0) return 0;
    if (n > 1e15) n = 1e15;
    return n;
  }
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  function cafeTypeOf(v) { return RULES.cafePresets[v] ? v : 'franchise'; }
  function homeTypeOf(v) { return RULES.homePresets[v] ? v : 'capsule'; }
  function basisOf(v) { return v === 'month' ? 'month' : 'week'; }

  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s;
  }

  /* ── 한 잔당 변동비 4항목 ─────────────────────────────────── */
  function perCupOf(o) {
    var s = o || {};
    var bean = Math.min(nonNegInt(s.beanPerCup), RULES.maxPerCup);
    var milk = Math.min(nonNegInt(s.milkPerCup), RULES.maxPerCup);
    var cup = Math.min(nonNegInt(s.cupPerCup), RULES.maxPerCup);
    var utility = Math.min(nonNegInt(s.utilityPerCup), RULES.maxPerCup);
    return { bean: bean, milk: milk, cup: cup, utility: utility, total: bean + milk + cup + utility };
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  function calc(input) {
    var o = input || {};
    var errors = [];
    var warnings = [];
    var notes = [];

    var cafeType = cafeTypeOf(o.cafeType);
    var homeType = homeTypeOf(o.homeType);
    var basis = basisOf(o.basis);
    var isPass = cafeType === 'pass';

    var cafePriceRaw = nonNegInt(o.cafePrice);
    var cafePrice = Math.min(cafePriceRaw, RULES.maxPrice);
    var passMonthly = Math.min(nonNegInt(o.passMonthly), RULES.maxMonthlyFee);
    var passPerCup = Math.min(nonNegInt(o.passPerCup), RULES.maxPerCup);

    var machine = Math.min(nonNegInt(o.machine), RULES.maxPrice);
    var grinder = Math.min(nonNegInt(o.grinder), RULES.maxPrice);
    var extras = Math.min(nonNegInt(o.extras), RULES.maxPrice);
    var upfront = machine + grinder + extras;

    var pc = perCupOf(o);
    var homeVarPerCup = pc.total;

    var maxDays = basis === 'month' ? RULES.maxDaysMonth : RULES.maxDaysWeek;
    var daysIn = nonNegInt(o.days);
    var cupsIn = nonNegInt(o.cupsPerDay);
    var days = Math.min(daysIn, maxDays);
    var cupsPerDay = Math.min(cupsIn, RULES.maxCupsPerDay);

    var requiredBlank = isBlank(o.days) || isBlank(o.cupsPerDay) ||
      (isPass ? isBlank(o.passMonthly) : isBlank(o.cafePrice));

    var res = {
      ok: false, empty: requiredBlank, errors: errors, warnings: warnings, notes: notes,
      cafeType: cafeType, homeType: homeType, basis: basis, isPass: isPass,
      cafePrice: cafePrice, passMonthly: passMonthly, passPerCup: passPerCup,
      machine: machine, grinder: grinder, extras: extras, upfront: upfront,
      perCup: pc, homeVarPerCup: homeVarPerCup,
      days: days, cupsPerDay: cupsPerDay, maxDays: maxDays,
      yearlyCups: 0, monthlyCups: 0,
      cafePerCup: 0, cafeYear: 0, cafeMonthly: 0, homeVarYear: 0, savingsYear: 0,
      savingsPerCup: 0, monthlySavings: 0,
      breakEvenMonths: null, breakEvenMonthsExact: null, breakEvenMonth: null,
      breakEvenCups: null, breakEvenCupsExact: null, breakEvenCupIndex: null,
      breakEvenExact: false,
      save12: 0, save36: 0, cafeTotal36: 0, homeTotal36: 0,
      verdict: 'none', crossoverMonth: null, series: []
    };
    if (requiredBlank) return res;

    if (!(days > 0)) errors.push('마시는 일수를 1 이상 입력하세요.');
    if (!(cupsPerDay > 0)) errors.push('하루 잔 수를 1 이상 입력하세요.');
    if (!isPass && !(cafePrice > 0)) errors.push('카페 한 잔 가격을 1원 이상 입력하세요.');
    if (isPass && !(passMonthly > 0) && !(passPerCup > 0)) errors.push('구독·패스권의 월 정액(또는 잔당 추가금)을 입력하세요.');
    if (errors.length) return res;

    if (daysIn > maxDays) {
      warnings.push((basis === 'month' ? '월간 일수는 최대 30일' : '주간 일수는 최대 7일') + '로 계산했습니다.');
    }
    if (cupsIn > RULES.maxCupsPerDay) warnings.push('하루 잔 수는 최대 20잔으로 계산했습니다.');

    /* 연간·월 잔 수 */
    var yearlyCups, monthlyCups;
    if (basis === 'month') {
      monthlyCups = days * cupsPerDay;
      yearlyCups = monthlyCups * RULES.monthsPerYear;
    } else {
      var weeklyCups = days * cupsPerDay;
      yearlyCups = weeklyCups * RULES.weeksPerYear;
      monthlyCups = yearlyCups / RULES.monthsPerYear;
    }
    res.yearlyCups = yearlyCups;
    res.monthlyCups = monthlyCups;

    /* 비용 — 모두 원 단위 정수 */
    var cafeYear = isPass
      ? (RULES.monthsPerYear * passMonthly + passPerCup * yearlyCups)
      : (cafePrice * yearlyCups);
    var homeVarYear = homeVarPerCup * yearlyCups;
    var savingsYear = cafeYear - homeVarYear;

    res.cafeYear = cafeYear;
    res.cafeMonthly = cafeYear / RULES.monthsPerYear;
    res.homeVarYear = homeVarYear;
    res.savingsYear = savingsYear;
    res.cafePerCup = cafeYear / yearlyCups;
    res.savingsPerCup = savingsYear / yearlyCups;
    res.monthlySavings = savingsYear / RULES.monthsPerYear;
    res.save12 = savingsYear - upfront;
    res.save36 = 3 * savingsYear - upfront;
    res.cafeTotal36 = 3 * cafeYear;
    res.homeTotal36 = upfront + 3 * homeVarYear;

    /* 본전 */
    if (savingsYear > 0) {
      if (upfront <= 0) {
        res.breakEvenMonthsExact = 0; res.breakEvenMonths = 0; res.breakEvenMonth = 0;
        res.breakEvenCupsExact = 0; res.breakEvenCups = 0; res.breakEvenCupIndex = 0;
        res.breakEvenExact = true; res.crossoverMonth = 0;
      } else {
        var mExact = upfront * RULES.monthsPerYear / savingsYear;
        var cExact = upfront * yearlyCups / savingsYear;
        res.breakEvenMonthsExact = mExact;
        res.breakEvenMonths = Math.round(mExact * 10) / 10;
        res.breakEvenMonth = Math.ceil(mExact);
        res.breakEvenCupsExact = cExact;
        res.breakEvenCups = Math.round(cExact * 10) / 10;
        res.breakEvenCupIndex = Math.ceil(cExact);
        res.breakEvenExact = ((upfront * RULES.monthsPerYear) % savingsYear) === 0;
        res.crossoverMonth = mExact <= RULES.horizon ? mExact : null;
      }
      if (res.breakEvenMonthsExact <= RULES.monthsPerYear) res.verdict = 'fast';
      else if (res.breakEvenMonthsExact <= RULES.horizon) res.verdict = 'mid';
      else res.verdict = 'slow';
    } else if (savingsYear === 0) {
      res.verdict = 'tie';
    } else {
      res.verdict = 'never';
    }

    /* 0~36개월 누적 시계열 */
    for (var m = 0; m <= RULES.horizon; m++) {
      var cafeCum = cafeYear * m / RULES.monthsPerYear;
      var homeCum = upfront + homeVarYear * m / RULES.monthsPerYear;
      res.series.push({ m: m, cafe: cafeCum, home: homeCum, diff: cafeCum - homeCum });
    }

    /* 안내·경고 */
    if (savingsYear < 0) {
      warnings.push('홈카페 1잔 변동비(' + fmtInt(homeVarPerCup) + '원)가 카페 실효 단가(' + fmtInt(Math.round(res.cafePerCup)) +
        '원)보다 비싸서 본전이 없어요 — 매달 카페보다 더 지출합니다.');
    } else if (savingsYear === 0) {
      notes.push('카페와 홈카페 1잔 비용이 같아요 — 어느 쪽도 더 싸지 않습니다.');
    }
    if (res.verdict === 'slow') {
      warnings.push('초기 투자비 ' + fmtInt(upfront) + '원을 뽑으려면 ' + fmtNum(res.breakEvenMonths, 1) +
        '개월 걸립니다 — 3년(36개월) 안에는 본전을 못 냅니다.');
    }
    if (res.verdict === 'mid' && res.save12 < 0) {
      notes.push('1년까지는 아직 회수 전(' + fmtSignedKrw(res.save12) + ')이지만 ' + res.breakEvenMonth +
        '개월차에 본전을 넘고, 3년 누적은 ' + fmtSignedKrw(res.save36) + '입니다.');
    }
    if (res.verdict === 'fast' && upfront > 0) {
      notes.push('초기 투자비 ' + fmtInt(upfront) + '원을 ' + res.breakEvenMonths + '개월(' + res.breakEvenCups +
        '잔)에 회수 — ' + res.breakEvenMonth + '개월차부터 카페보다 쌉니다.');
    }
    if (upfront === 0) {
      notes.push('초기 투자비가 0원이면 첫 잔부터 카페보다 싸게 계산됩니다.');
    }
    if (isPass && monthlyCups > RULES.passCouponHint) {
      warnings.push('구독·패스권의 월 쿠폰·할인 한도(예: 월 20회)는 계산에 넣지 않았어요 — 한도를 넘겨 마시면 그만큼 실제 비용이 커집니다.');
    }

    res.ok = true;
    return res;
  }

  /* ── 내 홈카페 조건 × 카페 프리셋 4종 ─────────────────────── */
  function comparePresets(input) {
    var o = input || {};
    var rows = [];
    for (var i = 0; i < RULES.cafeOrder.length; i++) {
      var key = RULES.cafeOrder[i];
      var p = RULES.cafePresets[key];
      var clone = {};
      for (var k in o) {
        if (Object.prototype.hasOwnProperty.call(o, k)) clone[k] = o[k];
      }
      clone.cafeType = key;
      if (p.mode === 'pass') {
        clone.passMonthly = String(p.monthly);
        clone.passPerCup = String(p.perCup);
      } else {
        clone.cafePrice = String(p.price);
      }
      var r = calc(clone);
      rows.push({
        key: key, label: p.label, mode: p.mode,
        price: p.mode === 'pass' ? 0 : p.price,
        passMonthly: p.mode === 'pass' ? p.monthly : 0,
        passPerCup: p.mode === 'pass' ? p.perCup : 0,
        ok: r.ok,
        cafePerCup: r.ok ? r.cafePerCup : null,
        cafeYear: r.ok ? r.cafeYear : null,
        cafeMonthly: r.ok ? r.cafeMonthly : null,
        breakEvenMonths: r.ok ? r.breakEvenMonths : null,
        breakEvenMonth: r.ok ? r.breakEvenMonth : null,
        breakEvenCups: r.ok ? r.breakEvenCups : null,
        save12: r.ok ? r.save12 : null,
        save36: r.ok ? r.save36 : null,
        verdict: r.verdict
      });
    }
    return rows;
  }

  /* ── 프리셋 예시 조건(프랜차이즈 · 주 5일 · 하루 1잔) × 홈카페 4종 ── */
  function presetInput(homeKey, cafeKey) {
    var hp = RULES.homePresets[homeTypeOf(homeKey)];
    var cp = RULES.cafePresets[cafeTypeOf(cafeKey)];
    return {
      cafeType: cp.key,
      cafePrice: cp.mode === 'pass' ? '' : String(cp.price),
      passMonthly: cp.mode === 'pass' ? String(cp.monthly) : '',
      passPerCup: cp.mode === 'pass' ? String(cp.perCup) : '',
      homeType: hp.key,
      machine: String(hp.machine), grinder: String(hp.grinder), extras: String(hp.extras),
      beanPerCup: String(hp.bean), milkPerCup: String(hp.milk), cupPerCup: String(hp.cup), utilityPerCup: String(hp.utility),
      basis: 'week', days: '5', cupsPerDay: '1'
    };
  }
  function homePresetRows(cafeKey) {
    var rows = [];
    for (var i = 0; i < RULES.homeOrder.length; i++) {
      var hp = RULES.homePresets[RULES.homeOrder[i]];
      var r = calc(presetInput(hp.key, cafeKey || 'franchise'));
      rows.push({
        key: hp.key, label: hp.label, sub: hp.sub,
        machine: hp.machine, grinder: hp.grinder, extras: hp.extras,
        bean: hp.bean, milk: hp.milk, cup: hp.cup, utility: hp.utility,
        upfront: r.upfront, homeVarPerCup: r.homeVarPerCup,
        ok: r.ok,
        breakEvenMonths: r.breakEvenMonths, breakEvenMonth: r.breakEvenMonth,
        breakEvenCups: r.breakEvenCups, save12: r.save12, save36: r.save36, verdict: r.verdict
      });
    }
    return rows;
  }

  /* ── 봉지·박스 가격 → 잔당 단가 도우미 ────────────────────── */
  function cupUnitCalc(priceRaw, totalRaw, doseRaw) {
    var price = Math.min(nonNegInt(priceRaw), RULES.maxPrice);
    var total = Math.min(nonNegInt(totalRaw), 100000);
    var dose = Math.min(nonNegInt(doseRaw), 100000);
    var out = { ok: false, empty: false, price: price, total: total, dose: dose, perCup: 0, cups: 0, error: '' };
    if (isBlank(priceRaw) || isBlank(totalRaw) || isBlank(doseRaw)) { out.empty = true; return out; }
    if (!(price > 0)) { out.error = '구매 가격을 1원 이상 입력하세요.'; return out; }
    if (!(total > 0)) { out.error = '총량(또는 개수)을 1 이상 입력하세요.'; return out; }
    if (!(dose > 0)) { out.error = '1잔 사용량을 1 이상 입력하세요.'; return out; }
    if (dose > total) { out.error = '1잔 사용량이 총량보다 큽니다 — 단위를 확인하세요.'; return out; }
    out.cups = Math.floor(total / dose);
    out.perCup = Math.round(price * dose / total);
    out.ok = true;
    return out;
  }

  /* ── 상태·백업 ───────────────────────────────────────────── */
  function sanitizeCalc(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    return {
      cafeType: cafeTypeOf(s.cafeType),
      cafePrice: digits(s.cafePrice, 8),
      passMonthly: digits(s.passMonthly, 7),
      passPerCup: digits(s.passPerCup, 6),
      homeType: homeTypeOf(s.homeType),
      machine: digits(s.machine, 9),
      grinder: digits(s.grinder, 9),
      extras: digits(s.extras, 9),
      beanPerCup: digits(s.beanPerCup, 6),
      milkPerCup: digits(s.milkPerCup, 6),
      cupPerCup: digits(s.cupPerCup, 6),
      utilityPerCup: digits(s.utilityPerCup, 6),
      basis: basisOf(s.basis),
      days: digits(s.days, 2),
      cupsPerDay: digits(s.cupsPerDay, 2)
    };
  }
  function blankCalc() {
    return sanitizeCalc({
      cafeType: 'franchise', cafePrice: '', passMonthly: '', passPerCup: '',
      homeType: 'capsule', machine: '', grinder: '', extras: '',
      beanPerCup: '', milkPerCup: '', cupPerCup: '', utilityPerCup: '',
      basis: 'week', days: '', cupsPerDay: ''
    });
  }
  function presetCalc(cafeKey, homeKey) {
    var cp = RULES.cafePresets[cafeTypeOf(cafeKey)];
    var hp = RULES.homePresets[homeTypeOf(homeKey)];
    return sanitizeCalc({
      cafeType: cp.key,
      cafePrice: cp.mode === 'pass' ? '' : String(cp.price),
      passMonthly: cp.mode === 'pass' ? String(cp.monthly) : '',
      passPerCup: cp.mode === 'pass' ? String(cp.perCup) : '',
      homeType: hp.key,
      machine: String(hp.machine), grinder: String(hp.grinder), extras: String(hp.extras),
      beanPerCup: String(hp.bean), milkPerCup: String(hp.milk), cupPerCup: String(hp.cup), utilityPerCup: String(hp.utility),
      basis: 'week', days: '5', cupsPerDay: '1'
    });
  }
  function defaultState() {
    return { v: 1, calc: presetCalc('franchise', 'capsule'), savedAt: 0 };
  }
  function sampleState() {
    return { v: 1, calc: sanitizeCalc(presetCalc('franchise', 'semi')), savedAt: 0 };
  }
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    return sanitizeCalc(c);
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return { app: 'coffee-breakeven', v: 1, calc: sanitizeCalc(st.calc), savedAt: st.savedAt || 0 };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'coffee-breakeven') {
      return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    }
    return {
      ok: true,
      data: { v: 1, calc: sanitizeCalc(data.calc), savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0 }
    };
  }

  /* ── 표시 도우미 ─────────────────────────────────────────── */
  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    v = Math.abs(v);
    var s = String(v);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s[i];
    }
    return (neg ? '-' : '') + out;
  }
  function fmtKrw(n) { return fmtInt(n) + '원'; }
  function fmtSignedKrw(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + fmtInt(v) + '원';
  }
  function fmtNum(v, d) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var fixed = n.toFixed(d === undefined ? 1 : d);
    if (fixed.indexOf('.') >= 0) fixed = fixed.replace(/0+$/, '').replace(/\.$/, '');
    var parts = fixed.split('.');
    return fmtInt(parts[0]) + (parts.length > 1 ? '.' + parts[1] : '');
  }

  var api = {
    RULES: RULES,
    toInt: toInt, toNum: toNum, nonNegInt: nonNegInt, clamp: clamp,
    cafeTypeOf: cafeTypeOf, homeTypeOf: homeTypeOf, basisOf: basisOf, digits: digits,
    perCupOf: perCupOf, calc: calc, comparePresets: comparePresets,
    presetInput: presetInput, homePresetRows: homePresetRows, cupUnitCalc: cupUnitCalc,
    blankCalc: blankCalc, presetCalc: presetCalc, defaultState: defaultState, sampleState: sampleState,
    sanitizeCalc: sanitizeCalc, toInput: toInput, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CoffeeBreakeven = api;
})(typeof window !== 'undefined' ? window : globalThis);
