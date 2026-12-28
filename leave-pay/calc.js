/*!
 * calc.js — 연차수당·잔여연차 계산 엔진 (2026년 12월 기준)
 *
 * 근거
 *  · 근로기준법 제60조① — 1년간 80% 이상 출근 시 15일
 *  · 근로기준법 제60조② — 1년 미만 또는 80% 미만 출근자는 1개월 개근 시 1일 (최대 11일)
 *  · 근로기준법 제60조④ — 3년 이상 계속근로자는 최초 1년을 초과하는 매 2년마다 1일 가산, 총 25일 한도
 *  · 근로기준법 제61조 — 연차 사용촉진(서면 1차 6개월 전, 2차 2개월 전)
 *  · 근로기준법 제49조 — 임금채권 소멸시효 3년
 *  · 최저임금(경고 기준): 2026년 시간급 10,320원(고용노동부 고시 제2025-47호, 월 209시간 2,156,880원)
 *      → 2027년 시간급 10,700원(고용노동부 고시 제2026-60호, 월 209시간 2,236,300원)
 *
 * 원칙
 *  · 통상임금 계산은 정수 연산(roundDiv)만 써서 부동소수 1원 오차를 만들지 않습니다.
 *  · 날짜는 UTC 일 단위 정수로 계산해 시간대·서머타임 영향을 받지 않습니다.
 */
(function (global) {
  'use strict';

  var MIN_HOURLY_2026 = 10320;      // 2026년 적용 최저임금 시간급
  var MIN_MONTHLY_2026 = 2156880;   // 2026년 적용 최저임금 월 환산액 (209시간)
  var MIN_HOURLY_2027 = 10700;      // 2027년 적용 최저임금 시간급 (고용노동부 고시 제2026-60호)
  var MIN_MONTHLY_2027 = 2236300;   // 2027년 적용 최저임금 월 환산액 (209시간)
  var MAX_ANNUAL_DAYS = 25;
  var MAX_UNDER1_DAYS = 11;
  var MS_DAY = 86400000;

  /* ── 날짜 유틸 ───────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return t;
  }

  function fmtDate(t) {
    if (t == null) return '';
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function krDate(t) {
    if (t == null) return '';
    var d = new Date(t);
    return d.getUTCFullYear() + '년 ' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일';
  }

  function addDays(t, n) { return t + n * MS_DAY; }
  function diffDays(a, b) { return Math.round((b - a) / MS_DAY); }

  function addYears(t, n) {
    var d = new Date(t);
    var y = d.getUTCFullYear() + n;
    var m = d.getUTCMonth();
    var day = d.getUTCDate();
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();   // 2월 29일 → 2월 28일
    return Date.UTC(y, m, Math.min(day, last));
  }

  function addMonths(t, n) {
    var d = new Date(t);
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth() + n;
    var day = d.getUTCDate();
    var ny = y + Math.floor(m / 12);
    var nm = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return Date.UTC(ny, nm, Math.min(day, last));
  }

  /** 두 날짜 사이에 '일'까지 채운 개월 수 (1개월 개근 판정에 씁니다) */
  function fullMonths(from, to) {
    if (to < from) return 0;
    var f = new Date(from), t = new Date(to);
    var months = (t.getUTCFullYear() - f.getUTCFullYear()) * 12 + (t.getUTCMonth() - f.getUTCMonth());
    if (t.getUTCDate() < f.getUTCDate()) months -= 1;
    return months < 0 ? 0 : months;
  }

  /** 계속근로 연수(만년) */
  function completedYears(from, to) {
    var n = 0;
    while (addYears(from, n + 1) <= to && n < 80) n += 1;
    return n;
  }

  function lastAnniversary(from, to) { return addYears(from, completedYears(from, to)); }

  /** 계속근로 n년 이상일 때의 연차일수 (15일 + 매 2년 1일, 최대 25일) */
  function annualDaysForYears(years) {
    if (years < 1) return 0;
    return Math.min(MAX_ANNUAL_DAYS, 15 + Math.floor((years - 1) / 2));
  }

  /** 정수 나눗셈 반올림 — 부동소수 오차 없이 원 단위 처리 */
  function roundDiv(n, d) {
    if (!d) return 0;
    var neg = n < 0;
    if (neg) n = -n;
    var q = Math.floor(n / d);
    var r = n - q * d;
    if (r * 2 >= d) q += 1;
    return neg ? -q : q;
  }

  /** 소수 일수 → 정수(0.01일 단위) 로 바꿔 정수 연산에 씁니다 */
  function toHundredths(days) {
    var v = Number(days);
    if (!isFinite(v) || v < 0) return 0;
    return Math.round(v * 100);
  }

  /* ── 연차 발생 계산 ──────────────────────────────────────── */
  /**
   * @param {string} joinDate  입사일 YYYY-MM-DD
   * @param {string} asOf      기준일(재직 중이면 오늘, 퇴직자면 퇴직일) YYYY-MM-DD
   * @param {string} basis     'join'(입사일 기준) | 'fiscal'(회계연도 1/1 기준)
   */
  function accrual(joinDate, asOf, basis) {
    var join = parseDate(joinDate);
    var asof = parseDate(asOf);
    if (join == null || asof == null || asof < join) return null;

    var years = completedYears(join, asof);
    var months = fullMonths(join, asof);

    if (basis === 'fiscal') {
      var year = new Date(asof).getUTCFullYear();
      var jan1 = Date.UTC(year, 0, 1);
      var dec31 = Date.UTC(year, 11, 31);
      if (join > dec31) return null;
      var joinYear = new Date(join).getUTCFullYear();
      if (joinYear === year) {
        // 입사 연도 — 입사월부터 12월까지 월 단위 1일(개근) 비례 부여
        var m = new Date(join).getUTCMonth();
        var days = Math.max(1, Math.min(MAX_UNDER1_DAYS, 12 - m));
        return {
          mode: 'fiscal-first', years: years, months: months,
          accrueDays: days,
          periodStart: join, periodEnd: dec31,
          nextAccrueDate: Date.UTC(year + 1, 0, 1),
          note: '회계연도 기준 첫해 — 입사월부터 12월까지 월 단위로 부여'
        };
      }
      var janYears = completedYears(join, jan1);
      return {
        mode: 'fiscal', years: years, months: months,
        accrueDays: annualDaysForYears(janYears),
        periodStart: jan1, periodEnd: dec31,
        nextAccrueDate: Date.UTC(year + 1, 0, 1),
        note: '회계연도(1월 1일) 기준 — 부여일수는 취업규칙을 따릅니다'
      };
    }

    // 입사일 기준
    if (years < 1) {
      return {
        mode: 'under1', years: years, months: months,
        accrueDays: Math.min(MAX_UNDER1_DAYS, months),
        periodStart: join, periodEnd: addDays(addYears(join, 1), -1),
        nextAccrueDate: months < MAX_UNDER1_DAYS ? addDays(addMonths(join, months + 1), 0) : addYears(join, 1),
        note: '입사 1년 미만 — 1개월 개근마다 1일(최대 11일)'
      };
    }
    var last = lastAnniversary(join, asof);
    var next = addYears(join, years + 1);
    return {
      mode: 'annual', years: years, months: months,
      accrueDays: annualDaysForYears(years),
      periodStart: last, periodEnd: addDays(next, -1),
      nextAccrueDate: next,
      note: '입사일 기준 — ' + years + '년 근속 완료분'
    };
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  /**
   * @param {object} input
   *   joinDate, baseDate, retireDate(선택), basis('join'|'fiscal'),
   *   wageMode('monthly'|'hourly'), monthlyPay, monthlyHours, dailyHours, hourlyWage,
   *   usedDays, carryDays, promote('none'|'done'), over5(bool), over15(bool)
   */
  function compute(input) {
    var inp = input || {};
    var warnings = [];
    var join = parseDate(inp.joinDate);
    var base = parseDate(inp.baseDate);
    var retire = parseDate(inp.retireDate);
    var retired = retire != null;
    var asOf = retired ? retire : base;

    if (join == null) return { ok: false, error: '입사일을 정확히 넣어 주세요.' };
    if (base == null) return { ok: false, error: '기준일을 정확히 넣어 주세요.' };
    if (retired && retire < join) return { ok: false, error: '퇴직일이 입사일보다 앞설 수 없습니다.' };

    var basis = inp.basis === 'fiscal' ? 'fiscal' : 'join';
    var wageMode = inp.wageMode === 'hourly' ? 'hourly' : 'monthly';
    var dailyHours = Number(inp.dailyHours);
    if (!isFinite(dailyHours) || dailyHours <= 0) dailyHours = 8;
    if (dailyHours > 12) dailyHours = 12;

    var monthlyHours = Number(inp.monthlyHours);
    if (!isFinite(monthlyHours) || monthlyHours <= 0) monthlyHours = 209;
    if (monthlyHours < 80) monthlyHours = 80;
    if (monthlyHours > 320) monthlyHours = 320;

    var monthlyPay = Math.max(0, Math.round(Number(inp.monthlyPay) || 0));
    var hourlyWage = Math.max(0, Math.round(Number(inp.hourlyWage) || 0));
    var usedDays = Math.max(0, Number(inp.usedDays) || 0);
    var carryDays = Math.max(0, Number(inp.carryDays) || 0);

    var over5 = inp.over5 !== false;
    var over15 = inp.over15 !== false;
    var applicable = over5 && over15;

    if (applicable && wageMode === 'monthly' && monthlyPay <= 0) {
      return { ok: false, error: '월 통상임금을 넣어 주세요. 기본급과 매달 고정으로 나오는 수당을 더한 금액입니다.' };
    }
    if (applicable && wageMode === 'hourly' && hourlyWage <= 0) {
      return { ok: false, error: '통상시급을 넣어 주세요. 급여명세서의 기본시급이 아니라 통상시급입니다.' };
    }

    var acc = accrual(inp.joinDate, fmtDate(asOf), basis);
    if (!acc) return { ok: false, error: '연차 발생일수를 계산할 수 없습니다. 입사일과 기준일을 확인해 주세요.' };

    // 기준일(asOf)이 속한 해의 최저임금 — 2027년 1월 1일부터 시간급 10,700원
    var asOfYear = new Date(asOf).getUTCFullYear();
    var minHourly = asOfYear >= 2027 ? MIN_HOURLY_2027 : MIN_HOURLY_2026;
    var minMonthly = asOfYear >= 2027 ? MIN_MONTHLY_2027 : MIN_MONTHLY_2026;

    // 통상임금 — 월 통상임금 ÷ 월 소정근로시간(209) → 시간급 → × 1일 소정근로시간
    var timeWage = wageMode === 'hourly' ? hourlyWage : roundDiv(monthlyPay, monthlyHours);
    var dayWage = Math.round(timeWage * dailyHours);

    var accrue = acc.accrueDays;
    var usedAll = usedDays;
    if (usedAll > accrue + carryDays) {
      warnings.push('발생일수보다 많이 사용했다고 입력했습니다. 남은 연차는 0일로 계산했습니다.');
    }
    var remainingRaw = accrue + carryDays - usedAll;
    var remaining = remainingRaw > 0 ? remainingRaw : 0;

    // 수당 = 1일 통상임금 × 남은 일수 (0.01일 단위까지 정수 연산)
    var rem100 = toHundredths(remaining);
    var pay = roundDiv(dayWage * rem100, 100);

    var dday = retired ? null : diffDays(base, acc.periodEnd);

    // ── 경고·안내 ──
    if (!over5) {
      warnings.push('상시 근로자 5명 미만 사업장은 근로기준법 제60조가 적용되지 않습니다. 연차·수당은 근로계약이나 취업규칙에 따르므로 이 계산은 참고용입니다.');
    }
    if (!over15) {
      warnings.push('4주 동안을 평균해 1주 소정근로시간이 15시간 미만이면 연차유급휴가 규정이 적용되지 않습니다.');
    }
    if (timeWage > 0 && timeWage < minHourly) {
      warnings.push('통상시급 ' + fmtNum(timeWage) + '원은 ' + asOfYear + '년 최저임금 ' + fmtNum(minHourly) + '원보다 낮습니다. 통상임금에 고정수당이 빠지지 않았는지 확인하세요.');
    }
    if (applicable) {
      if (retired && inp.promote === 'done') {
        warnings.push('퇴직으로 정산하는 미사용 연차에는 사용촉진(제61조)이 적용되지 않습니다. 남은 일수 전부가 수당 대상입니다.');
      }
      if (!retired && inp.promote === 'done') {
        warnings.push('회사가 제61조에 따른 서면 사용촉진을 적법하게 마쳤다면, 사용기간이 끝난 연차는 수당을 청구하기 어렵습니다. 촉구서를 받은 날짜와 내용을 확인하세요.');
      }
      if (acc.mode === 'under1') {
        warnings.push('입사 1년 미만은 1개월 개근마다 1일(최대 11일)이 발생하고, 입사일부터 1년이 지나면 남은 일수는 수당으로 정산됩니다.');
      }
      if (basis === 'fiscal') {
        warnings.push('회계연도(1월 1일) 기준은 회사 취업규칙에 따라 첫해 일수를 비례 지급합니다. 부여일수가 다르면 회사 규정을 기준으로 삼으세요.');
      }
    }

    // 근로기준법 제60조 적용 대상이 아니면 연차 0일 · 수당 0원
    if (!applicable) {
      var why = !over5 ? '상시 근로자 5명 미만 사업장' : '4주 평균 1주 소정근로시간 15시간 미만';
      return {
        ok: true,
        applicable: false,
        reason: why,
        asOf: fmtDate(asOf),
        joinDate: fmtDate(join),
        retireDate: retired ? fmtDate(retire) : '',
        retired: retired,
        basis: basis,
        promote: inp.promote === 'done' ? 'done' : 'none',
        mode: acc.mode,
        tenureYears: acc.years,
        tenureMonths: acc.months % 12,
        accrueDays: 0,
        usedDays: 0,
        carryDays: 0,
        remainingDays: 0,
        periodStart: '',
        periodEnd: '',
        periodStartKr: '',
        periodEndKr: '',
        nextAccrueDate: '',
        nextAccrueDateKr: '',
        dday: null,
        wageMode: wageMode,
        monthlyPay: monthlyPay,
        monthlyHours: monthlyHours,
        hourlyWage: hourlyWage,
        dailyHours: dailyHours,
        timeWage: timeWage,
        dayWage: dayWage,
        pay: 0,
        expiryDate: '',
        expiryDateKr: '',
        warnings: warnings,
        rows: [
          ['적용 여부', '근로기준법 제60조 적용 대상 아님', why],
          ['발생 연차일수', '0일', '연차유급휴가 규정 미적용'],
          ['남은 연차', '0일', '정산 대상 아님'],
          ['연차수당', '0원', '정산 대상 아님']
        ],
        yearTable: [],
        minWageYear: asOfYear >= 2027 ? 2027 : 2026,
        minHourly: minHourly,
        minMonthly: minMonthly
      };
    }

    var rows = [
      ['연차 산정 기준', basis === 'fiscal' ? '회계연도(1/1) 기준' : '입사일 기준', acc.note],
      ['계속근로', acc.years + '년 ' + (acc.months % 12) + '개월', fmtDate(join) + ' 입사'],
      ['발생 연차일수', fmtNum(acc.accrueDays) + '일',
        acc.mode === 'under1' ? '1개월 개근 × ' + acc.months + '개월 (최대 11일)'
          : '15일 + 가산 (최대 25일)'],
      ['연차 사용기간', fmtDate(acc.periodStart) + ' ~ ' + fmtDate(acc.periodEnd),
        retired ? '퇴직일까지' : (dday >= 0 ? '만료까지 ' + fmtNum(dday) + '일' : '사용기간이 지났습니다')]
    ];
    if (carryDays > 0) rows.push(['이월 잔여일수', fmtNum(carryDays) + '일', '지난 연차연도에서 넘어온 일수']);
    rows.push(['사용한 연차', fmtNum(usedAll) + '일', '반차는 0.5일로 넣으세요']);
    rows.push(['남은 연차', fmtNum(remaining) + '일', '수당 계산 대상']);
    if (wageMode === 'monthly') {
      rows.push(['월 통상임금', fmtNum(monthlyPay) + '원', '기본급 + 매달 고정 수당']);
      rows.push(['월 소정근로시간', fmtNum(monthlyHours) + '시간',
        monthlyHours === 209 ? '주 40시간 · 주휴 8시간 포함' : '직접 입력']);
      rows.push(['시간급 통상임금', fmtNum(timeWage) + '원', '월 통상임금 ÷ ' + monthlyHours + '시간']);
    } else {
      rows.push(['통상시급', fmtNum(timeWage) + '원', '직접 입력']);
    }
    rows.push(['1일 통상임금', fmtNum(dayWage) + '원', fmtNum(timeWage) + '원 × ' + fmtNum(dailyHours) + '시간']);
    rows.push(['연차수당', fmtNum(pay) + '원', fmtNum(dayWage) + '원 × ' + fmtNum(remaining) + '일']);

    // 근속연수별 표 (1~21년, 이후 25일 고정)
    var yearTable = [];
    for (var y = 1; y <= 25; y += 1) yearTable.push({ years: y, days: annualDaysForYears(y) });

    // 소멸시효 기산 — 사용기간이 끝난 다음 날부터 3년 (퇴직자는 퇴직일 다음 날)
    var expiryBase = retired ? addDays(retire, 1) : addDays(acc.periodEnd, 1);
    var expiry = addYears(expiryBase, 3);

    return {
      ok: true,
      applicable: true,
      asOf: fmtDate(asOf),
      joinDate: fmtDate(join),
      retireDate: retired ? fmtDate(retire) : '',
      retired: retired,
      basis: basis,
      promote: inp.promote === 'done' ? 'done' : 'none',
      mode: acc.mode,
      tenureYears: acc.years,
      tenureMonths: acc.months % 12,
      accrueDays: acc.accrueDays,
      usedDays: usedAll,
      carryDays: carryDays,
      remainingDays: remaining,
      periodStart: fmtDate(acc.periodStart),
      periodEnd: fmtDate(acc.periodEnd),
      periodStartKr: krDate(acc.periodStart),
      periodEndKr: krDate(acc.periodEnd),
      nextAccrueDate: fmtDate(acc.nextAccrueDate),
      nextAccrueDateKr: krDate(acc.nextAccrueDate),
      dday: dday,
      wageMode: wageMode,
      monthlyPay: monthlyPay,
      monthlyHours: monthlyHours,
      hourlyWage: hourlyWage,
      dailyHours: dailyHours,
      timeWage: timeWage,
      dayWage: dayWage,
      pay: pay,
      expiryDate: fmtDate(expiry),
      expiryDateKr: krDate(expiry),
      warnings: warnings,
      rows: rows,
      yearTable: yearTable,
      minWageYear: asOfYear >= 2027 ? 2027 : 2026,
      minHourly: minHourly,
      minMonthly: minMonthly
    };
  }

  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function manwon(v) {
    var n = Math.round((Number(v) || 0) / 10000);
    return fmtNum(n) + '만원';
  }

  var api = {
    compute: compute,
    accrual: accrual,
    annualDaysForYears: annualDaysForYears,
    roundDiv: roundDiv,
    parseDate: parseDate,
    fmtDate: fmtDate,
    fmtNum: fmtNum,
    manwon: manwon,
    addYears: addYears,
    MIN_HOURLY_2026: MIN_HOURLY_2026,
    MIN_MONTHLY_2026: MIN_MONTHLY_2026,
    MIN_HOURLY_2027: MIN_HOURLY_2027,
    MIN_MONTHLY_2027: MIN_MONTHLY_2027
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LeavePay = api;
})(typeof window !== 'undefined' ? window : globalThis);
