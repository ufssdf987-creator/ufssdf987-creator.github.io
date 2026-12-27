/*!
 * calc.js — 2027 실업급여(구직급여) 계산 엔진 (81호 /unemployment-pay/)
 *   1) calcCore(input): 이직 연도(2026/2027)·개정 시행령 적용·1일 소정근로시간·평균임금 → 1일 구직급여
 *   2) benefitDays(input): 만 나이·장애인·피보험기간(년·월) → 소정급여일수 (고용보험법 별표 1)
 *   3) summary(input): 1일 구직급여 × 소정급여일수 = 총 예상 수령액 · 30일 환산 · 2026년 대비
 *   4) compareAll(input): 2026년 이직 / 2027년 현행 시행령 / 2027년 개정안(공포 전) 3가지 비교
 *   5) toBackup / parseBackup / sampleState
 * 2026-12-27 기준.
 *
 * 근거 (2026-12-27 확인)
 *  · 고용보험법(법률 제21699호) 제45조·제46조
 *      - 구직급여일액 = 기초일액(이직 전 3개월 임금총액 ÷ 그 기간의 총일수) × 60%
 *      - 상한: 기초일액 상한 × 60% / 하한(최저구직급여일액): 이직일 당시 최저임금 × 1일 소정근로시간 × 80%
 *      - 제46조 제2항: 상한을 적용한 금액이 하한보다 낮으면 하한액을 지급
 *  · 고용보험법 시행령(대통령령 제36588호, 2026-09-18 시행) 제68조: 기초일액 상한 113,500원 → 1일 상한 68,100원
 *  · 2027년 적용 최저임금: 시간급 10,700원 (고용노동부 고시 제2026-60호) → 8시간 하한 68,480원
 *  · 2026년 적용 최저임금: 시간급 10,320원 → 8시간 하한 66,048원
 *  · 개정안(고용노동부 공고 제2026-446호, 2026-09-22 입법예고): 기초일액 상한 = 이직일 당시 최저임금 × 8시간 × 1.374
 *      = 10,700 × 8 × 1.374 = 117,614.4원 → 원 미만 절사 117,614원 → 60% = 70,568.4원 → 70,568원
 *      2026-12-27 기준 공포 전(12-29 국무회의 심의 예정). 부칙상 2027-01-01 시행, 시행 전 이직자는 종전 규정.
 *  · 소정급여일수 — 고용보험법 제50조·별표 1 (1년 미만 120 / 1~3년 150·180 / 3~5년 180·210 /
 *      5~10년 210·240 / 10년 이상 240·270 — 앞이 50세 미만, 뒤가 50세 이상 및 장애인)
 *  · 대기기간 7일(제49조)은 소정급여일수에서 차감하지 않는다. 수급기간은 이직일 다음 날부터 12개월(제48조).
 *  · 주 6일 지급(의안 2223756)과 실업급여 보험료율 2.0%(공고 제2026-450호)는 2026-12-27 기준 확정 전이라 계산에 넣지 않는다.
 *
 * 금액 원칙 — 모든 금액은 원 단위 정수로만 계산한다.
 *  · 기초일액 = 내림(3개월 임금총액 ÷ 총일수) / 60% = 내림(기초일액 × 60 ÷ 100)
 *  · 하한액 = 최저임금 × 1일 소정근로시간 × 80 ÷ 100 (2027년 10,700원·8시간 = 68,480원, 소수 없음)
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-27',
    benefitRatePct: 60,
    minRatePct: 80,
    maxHours: 8,
    defaultHours: 8,
    defaultPeriodDays: 92,
    minPeriodDays: 89,
    maxPeriodDays: 92,
    waitingDays: 7,
    claimWindowMonths: 12,
    minInsuredDays: 180,
    referenceMonths: 18,
    years: {
      '2026': {
        year: 2026, label: '2026년 이직', short: '2026',
        minWage: 10320, basisCap: 113500, dailyCap: 68100,
        minWageBasis: '고용노동부 고시(2026년 적용 최저임금 10,320원)',
        capBasis: '고용보험법 시행령 제68조 — 기초일액 상한 113,500원'
      },
      '2027': {
        year: 2027, label: '2027년 이직', short: '2027',
        minWage: 10700, basisCap: 113500, dailyCap: 68100,
        minWageBasis: '고용노동부 고시 제2026-60호(2027년 적용 최저임금 10,700원)',
        capBasis: '고용보험법 시행령 제68조(대통령령 제36588호) — 기초일액 상한 113,500원',
        amendCoeffE3: 1374,        // 1,000분의 1,374
        amendBasisCap: 117614,      // 내림(10,700 × 8 × 1.374) = 117,614
        amendDailyCap: 70568        // 내림(117,614 × 60 ÷ 100) = 70,568
      }
    },
    amend: {
      notice: '고용노동부 공고 제2026-446호',
      noticedAt: '2026-09-22',
      status: '2026-12-27 기준 공포 전',
      formula: '기초일액 상한 = 이직일 당시 최저임금 × 8시간 × 1.374'
    },
    weekly6: {
      bill: '의안 2223756', status: '2026-12-27 기준 본회의 표결 전', startDate: '2027-04-01'
    },
    premium: {
      notice: '고용노동부 공고 제2026-450호', current: '1.8%', amend: '2.0%', status: '2026-12-27 기준 공포 전'
    },
    /* 고용보험법 제50조·별표 1 — 소정급여일수 (monthsMin 이상 monthsMax 미만) */
    bands: [
      { id: 'lt1', label: '1년 미만', short: '1년 미만', minMonths: 0, maxMonths: 12, under50: 120, over50: 120 },
      { id: 'm1to3', label: '1년 이상 ~ 3년 미만', short: '1~3년', minMonths: 12, maxMonths: 36, under50: 150, over50: 180 },
      { id: 'm3to5', label: '3년 이상 ~ 5년 미만', short: '3~5년', minMonths: 36, maxMonths: 60, under50: 180, over50: 210 },
      { id: 'm5to10', label: '5년 이상 ~ 10년 미만', short: '5~10년', minMonths: 60, maxMonths: 120, under50: 210, over50: 240 },
      { id: 'gte10', label: '10년 이상', short: '10년 이상', minMonths: 120, maxMonths: Infinity, under50: 240, over50: 270 }
    ]
  };

  /* ── 숫자 도우미 ─────────────────────────────────────────── */
  function toInt(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0;
    var s = String(v).replace(/,/g, '').replace(/[^0-9.-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? Math.round(n) : 0;
  }
  function nonNegInt(v) {
    var n = toInt(v);
    if (n < 0) return 0;
    if (n > 1e12) n = 1e12;
    return n;
  }
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function hoursOf(v) {
    if (isBlank(v)) return RULES.defaultHours;
    var h = toInt(v);
    if (h < 1) return 1;
    if (h > RULES.maxHours) return RULES.maxHours;
    return h;
  }
  function periodDaysOf(v) {
    if (isBlank(v)) return RULES.defaultPeriodDays;
    var d = toInt(v);
    if (d < RULES.minPeriodDays) return RULES.minPeriodDays;
    if (d > RULES.maxPeriodDays) return RULES.maxPeriodDays;
    return d;
  }
  function yearKeyOf(v) {
    return String(toInt(v)) === '2026' ? '2026' : '2027';
  }

  /* ── 기준값 ─────────────────────────────────────────────── */
  function rulesFor(year, amend) {
    var key = yearKeyOf(year);
    var Y = RULES.years[key];
    var useAmend = key === '2027' && !!amend;
    if (useAmend) {
      return {
        year: 2027, amended: true,
        minWage: Y.minWage, basisCap: Y.amendBasisCap, dailyCap: Y.amendDailyCap,
        capBasis: RULES.amend.notice + ' 개정안(공포 전) — 기초일액 상한 ' + fmtInt(Y.amendBasisCap) + '원'
      };
    }
    return {
      year: Y.year, amended: false,
      minWage: Y.minWage, basisCap: Y.basisCap, dailyCap: Y.dailyCap,
      capBasis: Y.capBasis
    };
  }

  /* 하한액(최저구직급여일액) = 최저임금 × 1일 소정근로시간 × 80% */
  function lowLimitFor(minWage, hours) {
    return Math.floor(minWage * hours * RULES.minRatePct / 100);
  }

  /* ── 1. 1일 구직급여 ─────────────────────────────────────── */
  function calcCore(input) {
    var o = input || {};
    var key = yearKeyOf(o.year);
    var R = rulesFor(key, o.amend);
    var hours = hoursOf(o.hours);
    var mode = o.mode === 'daily' ? 'daily' : 'monthly';
    var periodDays = periodDaysOf(o.periodDays);
    var wage = nonNegInt(o.wage);

    var low = lowLimitFor(R.minWage, hours);
    var high = R.dailyCap;
    var inverted = high < low;          // 상한 < 하한 역전 (2027년 현행 시행령 · 8시간)

    var res = {
      ok: false, errors: [],
      year: R.year, amended: R.amended,
      hours: hours, mode: mode, periodDays: periodDays, wage: wage,
      minWage: R.minWage, ratePct: RULES.benefitRatePct, minRatePct: RULES.minRatePct,
      lowLimit: low, highLimit: high, dailyCap: high, basisCap: R.basisCap,
      inverted: inverted,
      total3: 0, basis: 0, basisCapped: false, basisApplied: 0, sixty: 0,
      daily: 0, rule: '', thirtyDay: 0, capBasis: R.capBasis
    };

    if (wage <= 0) {
      res.errors.push(mode === 'monthly' ? '월 평균임금을 입력하세요' : '1일 평균임금을 입력하세요');
      return res;
    }

    var total3 = mode === 'monthly' ? wage * 3 : wage * periodDays;
    var basis = mode === 'monthly' ? Math.floor(total3 / periodDays) : wage;
    var basisOver = basis > R.basisCap;
    var applied = basisOver ? R.basisCap : basis;
    var sixty = Math.floor(applied * RULES.benefitRatePct / 100);

    var daily, rule;
    if (sixty < low) { daily = low; rule = 'min'; }
    else if (basisOver) { daily = sixty; rule = 'max'; }
    else { daily = sixty; rule = 'pct'; }

    res.ok = true;
    res.total3 = total3;
    res.basis = basis;
    res.basisCapped = basisOver;
    res.basisApplied = applied;
    res.sixty = sixty;
    res.daily = daily;
    res.rule = rule;
    res.thirtyDay = daily * 30;
    return res;
  }

  /* ── 2. 소정급여일수 ─────────────────────────────────────── */
  function bandOfMonths(totalMonths) {
    var m = Math.max(0, toInt(totalMonths));
    for (var i = 0; i < RULES.bands.length; i++) {
      if (m >= RULES.bands[i].minMonths && m < RULES.bands[i].maxMonths) return RULES.bands[i];
    }
    return RULES.bands[RULES.bands.length - 1];
  }

  function benefitDays(input) {
    var o = input || {};
    var errors = [];
    var ageBlank = isBlank(o.age);
    var age = ageBlank ? 0 : nonNegInt(o.age);
    if (age > 120) age = 120;
    if (ageBlank) errors.push('이직 당시 만 나이를 입력하세요');

    var yearsBlank = isBlank(o.years), monthsBlank = isBlank(o.months);
    if (yearsBlank && monthsBlank) errors.push('고용보험 피보험기간(년·개월)을 입력하세요');
    var years = yearsBlank ? 0 : nonNegInt(o.years);
    var months = monthsBlank ? 0 : nonNegInt(o.months);
    if (years > 60) years = 60;
    if (months > 600) months = 600;
    var totalMonths = years * 12 + months;

    var disabled = !!o.disabled;
    var older = disabled || (!ageBlank && age >= 50);
    var band = bandOfMonths(totalMonths);
    var days = older ? band.over50 : band.under50;

    return {
      ok: errors.length === 0, errors: errors,
      age: age, ageBlank: ageBlank, disabled: disabled, older: older,
      years: years, months: months, totalMonths: totalMonths,
      bandId: band.id, bandLabel: band.label, bandShort: band.short,
      days: days
    };
  }

  /* ── 3. 총 예상 수령액 + 2026년 대비 ──────────────────────── */
  function summary(input) {
    var o = input || {};
    var c = calcCore(o);
    var d = benefitDays(o);
    var errors = c.errors.concat(d.errors);
    var res = {
      ok: false, errors: errors, hasDays: d.ok,
      calc: c, daysInfo: d,
      days: d.days, total: 0, thirtyDay: c.thirtyDay || 0,
      year2026: { daily: 0, thirtyDay: 0, total: 0, lowLimit: 0, highLimit: 0, rule: '' },
      delta: { daily: 0, thirtyDay: 0, total: 0, pctBp: 0 }
    };
    if (!c.ok) return res;

    var c26 = calcCore({
      year: '2026', amend: false, hours: o.hours, mode: o.mode,
      wage: o.wage, periodDays: o.periodDays
    });
    if (c26.ok) {
      res.year2026 = {
        daily: c26.daily, thirtyDay: c26.thirtyDay,
        total: d.ok ? c26.daily * d.days : 0,
        lowLimit: c26.lowLimit, highLimit: c26.highLimit, rule: c26.rule
      };
      res.delta.daily = c.daily - c26.daily;
      res.delta.thirtyDay = c.thirtyDay - c26.thirtyDay;
    }
    if (d.ok) {
      res.total = c.daily * d.days;
      if (c26.ok) {
        res.delta.total = res.total - res.year2026.total;
        res.delta.pctBp = res.year2026.total > 0
          ? Math.round((res.total - res.year2026.total) * 10000 / res.year2026.total) : 0;
      }
    }
    res.ok = errors.length === 0;
    return res;
  }

  /* ── 4. 세 가지 기준 비교 ────────────────────────────────── */
  function compareAll(input) {
    var o = input || {};
    var d = benefitDays(o);
    var defs = [
      { key: 'y2026', year: 2026, amend: false, label: '2026년 이직', short: '2026' },
      { key: 'y2027', year: 2027, amend: false, label: '2027년 이직 · 현행', short: '2027 현행' },
      { key: 'y2027a', year: 2027, amend: true, label: '2027년 이직 · 개정안', short: '2027 개정안' }
    ];
    var rows = defs.map(function (def) {
      var c = calcCore({
        year: def.year, amend: def.amend, hours: o.hours, mode: o.mode,
        wage: o.wage, periodDays: o.periodDays
      });
      return {
        key: def.key, label: def.label, short: def.short,
        year: def.year, amended: c.amended,
        minWage: c.minWage, lowLimit: c.lowLimit, basisCap: c.basisCap, dailyCap: c.dailyCap,
        inverted: c.inverted, rule: c.rule, hasWage: c.ok, daily: c.ok ? c.daily : 0,
        thirtyDay: c.ok ? c.thirtyDay : 0,
        total: c.ok ? c.daily * d.days : 0,
        basis: c.basis, sixty: c.sixty, capBasis: c.capBasis
      };
    });
    return { rows: rows, days: d.days, daysInfo: d, hasWage: rows[1].hasWage };
  }

  /* ── 5. 저장·백업 ───────────────────────────────────────── */
  function blankCalc() {
    return {
      year: '2027', amend: false, hours: '8', mode: 'monthly',
      wageMonthly: '', wageDaily: '', periodDays: '92',
      age: '', disabled: false, years: '', months: ''
    };
  }
  function sampleState() {
    return {
      v: 1,
      calc: {
        year: '2027', amend: false, hours: '8', mode: 'monthly',
        wageMonthly: '3000000', wageDaily: '', periodDays: '92',
        age: '35', disabled: false, years: '3', months: '6'
      },
      savedAt: 0
    };
  }
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }
  function sanitizeCalc(src) {
    var s = src && typeof src === 'object' ? src : {};
    var out = blankCalc();
    out.year = yearKeyOf(s.year);
    out.amend = out.year === '2027' && !!s.amend;
    var h = digits(s.hours, 2);
    if (h !== '') {
      var hn = toInt(h);
      if (hn < 1) hn = 1;
      if (hn > RULES.maxHours) hn = RULES.maxHours;
      out.hours = String(hn);
    }
    out.mode = s.mode === 'daily' ? 'daily' : 'monthly';
    out.wageMonthly = digits(s.wageMonthly != null ? s.wageMonthly : s.wage, 12);
    out.wageDaily = digits(s.wageDaily, 12);
    var pd = digits(s.periodDays, 2);
    if (pd !== '') {
      var pn = toInt(pd);
      if (pn < RULES.minPeriodDays) pn = RULES.minPeriodDays;
      if (pn > RULES.maxPeriodDays) pn = RULES.maxPeriodDays;
      out.periodDays = String(pn);
    }
    out.age = digits(s.age, 3);
    out.disabled = !!s.disabled;
    out.years = digits(s.years, 2);
    out.months = digits(s.months, 3);
    return out;
  }
  /* 화면 상태(calc) → 계산 입력으로 정리 */
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    var mode = c.mode === 'daily' ? 'daily' : 'monthly';
    return {
      year: yearKeyOf(c.year), amend: !!c.amend, hours: c.hours, mode: mode,
      wage: mode === 'monthly' ? c.wageMonthly : c.wageDaily,
      periodDays: c.periodDays, age: c.age, disabled: !!c.disabled, years: c.years, months: c.months
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return {
      app: 'unemployment-pay', v: 1,
      calc: sanitizeCalc(st.calc),
      savedAt: st.savedAt || 0
    };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'unemployment-pay') {
      return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    }
    return {
      ok: true,
      data: {
        v: 1,
        calc: sanitizeCalc(data.calc),
        savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0
      }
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
  function fmtDays(n) { return fmtInt(n) + '일'; }

  var api = {
    RULES: RULES,
    toInt: toInt,
    nonNegInt: nonNegInt,
    hoursOf: hoursOf,
    periodDaysOf: periodDaysOf,
    yearKeyOf: yearKeyOf,
    rulesFor: rulesFor,
    lowLimitFor: lowLimitFor,
    calcCore: calcCore,
    bandOfMonths: bandOfMonths,
    benefitDays: benefitDays,
    summary: summary,
    compareAll: compareAll,
    blankCalc: blankCalc,
    sampleState: sampleState,
    sanitizeCalc: sanitizeCalc,
    toInput: toInput,
    toBackup: toBackup,
    parseBackup: parseBackup,
    fmtInt: fmtInt,
    fmtKrw: fmtKrw,
    fmtSignedKrw: fmtSignedKrw,
    fmtDays: fmtDays
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.UnemploymentPay = api;
})(typeof window !== 'undefined' ? window : globalThis);
