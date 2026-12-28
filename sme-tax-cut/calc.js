/*!
 * calc.js — 중소기업 취업자 소득세 감면(청년 90%·5년 / 60세 이상·장애인·경력단절 70%·3년) 엔진
 * 모든 수치의 단일 출처입니다. 화면(app.js)은 이 RULES 밖의 숫자를 만들지 않습니다.
 *
 * 근거 (2026-12-15 확인 · 국가법령정보센터 현행 조문)
 *  · 조세특례제한법 제30조 제1항 — 중소기업체에 2012.1.1.(60세 이상·장애인 2014.1.1., 경력단절 2017.1.1.)
 *    부터 2026.12.31.까지 취업한 청년 등에게 취업일부터 3년(청년 5년)이 되는 날이 속하는 달까지
 *    발생한 근로소득세의 70%(청년 90%)를 감면, 과세기간별 200만원 한도
 *  · 조세특례제한법 시행령 제27조 제1항 — 청년은 근로계약 체결일 현재 15~34세(병역 이행기간 최대 6년 차감),
 *    60세 이상, 장애인, 경력단절 근로자
 *  · 조세특례제한법 시행령 제27조 제3항 — 감면대상 업종(농림어업·광업·제조업·건설업·도소매업·정보통신업 등),
 *    국가·지방자치단체·공공기관·지방공기업 제외
 *  · 조세특례제한법 시행령 제27조 제2항 — 임원·최대주주와 특수관계인·일용근로자·국민연금/건강보험 미가입자 제외
 *  · 조세특례제한법 시행령 제27조 제8항 — 감면세액 = A × (B/C) × (D/E) × F (과세기간별 200만원 한도)
 *      A 종합소득산출세액 · B 근로소득금액 · C 종합소득금액 · D 감면대상 중소기업 총급여 · E 총급여 · F 감면율
 *  · 조세특례제한법 시행령 제27조 제9항 — 감면 시 근로소득세액공제액 = A × [1 − (B/C)]
 *      A 소득세법 제59조 근로소득세액공제액 · B 감면세액 · C 산출세액 × (근로소득금액/종합소득금액)
 *  · 지방세특례제한법 제116조·시행령 제69조 제6항 — 개인지방소득세 감면 = 감면세액의 10%
 *  · 소득세법 제47조 제1항 — 2026년 근로소득공제, 제55조 제1항 — 기본세율, 제59조 제1항 — 근로소득세액공제
 *  · 국세기본법 제45조의2 제5항 — 연말정산분 경정청구는 연말정산세액 납부기한(다음 연도 3월 10일) 후 5년
 *  · 2022.12.31. 개정 — 감면 한도 150만원 → 200만원(2023.1.1. 이후 발생 소득부터)
 *  · 조세특례제한법 개정(법률 제22152호, 2026.12.22 공포) — 적용기한 2029.12.31. 연장, 2027.1.1. 이후 취업분부터
 *    사업장 소재지(행정안전부 지방우대지수 1~4권역)에 따라 감면기간·감면율 차등
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-28',
    year: 2026,
    /* 대상자 유형 — 조특법 제30조 제1항, 시행령 제27조 제1항 */
    types: {
      youth: { label: '청년', rate: 0.9, years: 5, startFrom: 2012, note: '근로계약 체결일 현재 15~34세(병역 최대 6년 차감)' },
      senior: { label: '60세 이상', rate: 0.7, years: 3, startFrom: 2014, note: '근로계약 체결일 현재 60세 이상' },
      disabled: { label: '장애인', rate: 0.7, years: 3, startFrom: 2014, note: '장애인복지법 장애인·국가유공자 상이자 등' },
      career: { label: '경력단절 근로자', rate: 0.7, years: 3, startFrom: 2017, note: '1년 이상 근무 후 결혼·출산 등으로 퇴직, 2~15년 지난 뒤 재취업' }
    },
    /* 취업 기한 — 조특법 제30조 제1항 (현행 2026.12.31.) */
    joinDeadline: { year: 2026, month: 12 },
    /* 감면 한도 — 2023.1.1. 이후 발생 소득부터 200만원 */
    limit: { from: 2023, amount: 2000000, before: 1500000 },
    /* 개인지방소득세 감면율 — 지특법 제116조 */
    localRate: 0.10,
    /* 소득세법 제47조 제1항 — 2026년 근로소득공제 */
    earnedDeduction: {
      brackets: [
        { upTo: 5000000, rate: 0.70, base: 0, over: 0 },
        { upTo: 15000000, rate: 0.40, base: 3500000, over: 5000000 },
        { upTo: 45000000, rate: 0.15, base: 7500000, over: 15000000 },
        { upTo: 100000000, rate: 0.05, base: 12000000, over: 45000000 },
        { upTo: Infinity, rate: 0.02, base: 14750000, over: 100000000 }
      ],
      cap: 20000000
    },
    /* 소득세법 제55조 제1항 — 2026년 기본세율(누진공제) */
    taxBrackets: [
      { upTo: 14000000, rate: 0.06, progressive: 0 },
      { upTo: 50000000, rate: 0.15, progressive: 1260000 },
      { upTo: 88000000, rate: 0.24, progressive: 5760000 },
      { upTo: 150000000, rate: 0.35, progressive: 15440000 },
      { upTo: 300000000, rate: 0.38, progressive: 19940000 },
      { upTo: 500000000, rate: 0.40, progressive: 25940000 },
      { upTo: 1000000000, rate: 0.42, progressive: 35940000 },
      { upTo: Infinity, rate: 0.45, progressive: 65940000 }
    ],
    /* 소득세법 제59조 제1항 — 근로소득세액공제 */
    wageCredit: {
      lowTax: 1300000,      // 산출세액 130만원 이하: 55%
      lowRate: 0.55,
      highBase: 715000,     // 130만원 초과: 71만5천원 + 초과분 30%
      highRate: 0.30,
      limits: [
        { upTo: 33000000, amount: 740000, drop: 0, floor: 740000 },
        { upTo: 70000000, amount: 740000, drop: 0.008, floor: 660000 },
        { upTo: 120000000, amount: 660000, drop: 0.5, floor: 500000 },
        { upTo: Infinity, amount: 500000, drop: 0.5, floor: 200000 }
      ]
    },
    /* 경정청구 — 국세기본법 제45조의2 제5항: 연말정산세액 납부기한(다음 연도 3월 10일) 후 5년 */
    claim: { month: 3, day: 10, years: 5 },
    /* 2027년 이후 취업분 개정 내용(2026.12.22 공포, 시행령의 권역별 시·군 지정만 남음) */
    reform: {
      passed: '2026-12-02',
      from: 2027,
      deadline: 2029,
      zones: [
        { zone: '1권역', youthYears: 5, youthRate: 0.9, otherYears: 3, otherRate: 0.7 },
        { zone: '2권역', youthYears: 6, youthRate: 0.9, otherYears: 3, otherRate: 0.75 },
        { zone: '3권역', youthYears: 7, youthRate: 0.9, otherYears: 3, otherRate: 0.8 },
        { zone: '4권역', youthYears: 10, youthRate: 0.9, otherYears: 3, otherRate: 0.9 }
      ]
    }
  };

  function num(v) {
    var n = Number(String(v == null ? '' : v).replace(/[^0-9.-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function int(v) { return Math.floor(num(v)); }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function floor10(v) { return Math.floor(Math.max(0, v) / 10) * 10; }

  function numText(v) {
    return Math.round(v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ── 근로소득공제 — 소득세법 제47조 제1항 ───────────────────────── */
  function earnedDeduction(gross) {
    var g = Math.max(0, int(gross));
    if (g === 0) return 0;
    var d = RULES.earnedDeduction;
    var out = 0;
    for (var i = 0; i < d.brackets.length; i++) {
      var b = d.brackets[i];
      if (g <= b.upTo) {
        out = b.base + (g - b.over) * b.rate;
        break;
      }
    }
    return Math.min(Math.floor(out), d.cap);
  }

  /* ── 종합소득산출세액 — 소득세법 제55조 제1항 ─────────────────── */
  function taxOfBase(base) {
    var b = Math.max(0, int(base));
    if (b === 0) return 0;
    for (var i = 0; i < RULES.taxBrackets.length; i++) {
      var t = RULES.taxBrackets[i];
      if (b <= t.upTo) return Math.max(0, Math.floor(b * t.rate - t.progressive));
    }
    return 0;
  }

  /* ── 근로소득세액공제 — 소득세법 제59조 제1항 ─────────────────── */
  function wageTaxCredit(tax, gross) {
    var t = Math.max(0, int(tax));
    var g = Math.max(0, int(gross));
    if (t === 0) return 0;
    var w = RULES.wageCredit;
    var raw = t <= w.lowTax ? t * w.lowRate : w.highBase + (t - w.lowTax) * w.highRate;
    var limit = w.limits[w.limits.length - 1].amount;
    for (var i = 0; i < w.limits.length; i++) {
      var l = w.limits[i];
      if (g <= l.upTo) {
        limit = i === 0 ? l.amount : Math.max(l.amount - (g - w.limits[i - 1].upTo) * l.drop, l.floor);
        break;
      }
    }
    return Math.floor(Math.min(raw, limit) + 1e-6);
  }

  /* ── 감면 한도 (귀속연도별) ───────────────────────────────────── */
  function limitFor(year) {
    return year >= RULES.limit.from ? RULES.limit.amount : RULES.limit.before;
  }

  /* ── 감면 기간 ─────────────────────────────────────────────────
   * 취업일부터 N년이 되는 날이 속하는 달까지. 2023-03 취업 청년이면 2028-03까지. */
  function period(type, startYear, startMonth) {
    var t = RULES.types[type] || RULES.types.youth;
    var sy = int(startYear);
    var sm = clamp(int(startMonth) || 1, 1, 12);
    return {
      type: type,
      label: t.label,
      rate: t.rate,
      years: t.years,
      startFrom: t.startFrom,
      startYear: sy,
      startMonth: sm,
      endYear: sy + t.years,
      endMonth: sm
    };
  }

  /* 그 해에 감면 대상인 달 수(0~12) */
  function monthsEligible(p, year) {
    if (!p.startYear) return 0;
    if (year < p.startYear) return 0;
    if (year > p.endYear) return 0;
    if (year === p.startYear) return 12 - p.startMonth + 1;
    if (year === p.endYear) return p.endMonth;
    return 12;
  }

  /* 경정청구 마감일 — 납부기한(다음 연도 3월 10일) + 5년, 주말이면 다음 평일 */
  function claimDeadline(incomeYear) {
    var y = incomeYear + 1 + RULES.claim.years;
    var d = new Date(Date.UTC(y, RULES.claim.month - 1, RULES.claim.day));
    var day = d.getUTCDay();
    if (day === 6) d.setUTCDate(d.getUTCDate() + 2);
    else if (day === 0) d.setUTCDate(d.getUTCDate() + 1);
    var iso = d.toISOString().slice(0, 10);
    return {
      date: iso,
      text: iso.replace(/-/g, '. ').replace(/\. (\d\d)$/, '. $1.'),
      closed: iso < '2026-12-15'
    };
  }

  function compute(input) {
    input = input || {};
    var type = RULES.types[input.type] ? input.type : 'youth';
    var p = period(type, input.startYear, input.startMonth);
    var gross = Math.max(0, int(input.gross));
    var workedMonths = clamp(int(input.months == null ? 12 : input.months), 0, 12);
    var share = clamp(num(input.share == null ? 100 : input.share), 0, 100) / 100;
    var mode = input.mode === 'tax' ? 'tax' : 'gross';
    var deductions = mode === 'gross' ? Math.max(0, int(input.deductions)) : 0;
    var paidTax = Math.max(0, int(input.paidTax));
    var pastYears = clamp(int(input.pastYears), 0, RULES.claim.years);

    var eligibleMonths = monthsEligible(p, RULES.year);
    var months = Math.min(eligibleMonths, workedMonths);
    var limit = limitFor(RULES.year);

    /* 자격 판정 */
    var reason = 'ok';
    if (!p.startYear) reason = 'no-start';
    else if (p.startYear < p.startFrom) reason = 'before-type-start';
    else if (p.startYear > RULES.joinDeadline.year) reason = 'after-deadline';
    else if (eligibleMonths === 0) reason = 'after-period';

    var hasInput = gross > 0 && reason !== 'no-start';

    /* 소득·세액 */
    var earnedDed = 0;
    var earnedIncome = 0;
    var taxBase = 0;
    var computedTax = 0;
    if (mode === 'gross') {
      earnedDed = earnedDeduction(gross);
      earnedIncome = Math.max(0, gross - earnedDed);
      taxBase = Math.max(0, earnedIncome - Math.min(deductions, earnedIncome));
      computedTax = taxOfBase(taxBase);
    } else {
      computedTax = Math.max(0, int(input.tax));
    }

    /* 감면세액 — 시행령 제27조 제8항: A × (B/C) × (D/E) × F */
    var creditRaw = 0;
    var credit = 0;
    if (hasInput && reason === 'ok' && computedTax > 0 && share > 0) {
      creditRaw = Math.floor(computedTax * share * p.rate + 1e-6);
      credit = Math.min(creditRaw, limit);
    }
    var limitHit = creditRaw > limit;
    var localCredit = floor10(credit * RULES.localRate);

    /* 근로소득세액공제 조정 — 시행령 제27조 제9항 */
    var wageCreditBefore = hasInput ? wageTaxCredit(computedTax, gross) : 0;
    var creditRatio = computedTax > 0 ? Math.min(1, credit / computedTax) : 0;
    var wageCreditAfter = computedTax > 0 ? Math.round(wageCreditBefore * (1 - creditRatio)) : 0;
    var wageCreditLost = wageCreditBefore - wageCreditAfter;

    var taxBefore = Math.max(0, computedTax - wageCreditBefore);
    var taxAfter = Math.max(0, computedTax - credit - wageCreditAfter);
    var saved = taxBefore - taxAfter;

    /* 연차·잔여 기간 */
    var yearIndex = p.startYear ? RULES.year - p.startYear + 1 : 0;
    var remainingMonths = 0;
    if (p.startYear) {
      var endAbs = p.endYear * 12 + p.endMonth;
      var nowAbs = RULES.year * 12 + 12;
      remainingMonths = Math.max(0, endAbs - nowAbs);
    }

    /* 과거 연도 경정청구 */
    var past = [];
    var pastTotal = 0;
    var pastLocalTotal = 0;
    for (var i = 0; i < pastYears; i++) {
      var y = RULES.year - 1 - i;
      var pMonths = monthsEligible(p, y);
      var pLimit = limitFor(y);
      var pGross = Math.max(0, int((input.pastGross || {})[y] != null ? input.pastGross[y] : gross));
      var pTax = 0;
      var pBase = 0;
      var pCreditRaw = 0;
      var pCredit = 0;
      if (mode === 'gross') {
        pBase = Math.max(0, Math.max(0, pGross - earnedDeduction(pGross)) - Math.min(deductions, Math.max(0, pGross - earnedDeduction(pGross))));
        pTax = taxOfBase(pBase);
      } else {
        pTax = computedTax;
      }
      if (pMonths > 0 && pTax > 0 && share > 0 && reason === 'ok') {
        pCreditRaw = Math.floor(pTax * share * p.rate + 1e-6);
        pCredit = Math.min(pCreditRaw, pLimit);
      }
      var pLocal = floor10(pCredit * RULES.localRate);
      past.push({
        year: y,
        months: pMonths,
        gross: pGross,
        taxBase: pBase,
        tax: pTax,
        creditRaw: pCreditRaw,
        credit: pCredit,
        local: pLocal,
        total: pCredit + pLocal,
        limit: pLimit,
        limitHit: pCreditRaw > pLimit,
        deadline: claimDeadline(y)
      });
      pastTotal += pCredit;
      pastLocalTotal += pLocal;
    }

    var notes = [];
    if (reason === 'after-period' && hasInput) {
      notes.push('감면 기간(' + p.startYear + '. ' + p.startMonth + '. ~ ' + p.endYear + '. ' + p.endMonth
        + '.)이 ' + RULES.year + '년에 끝나 올해는 감면 대상이 아닙니다. 기간은 이직해도 최초 취업일부터 세므로 되돌릴 수 없습니다.');
    }
    if (reason === 'after-deadline') {
      notes.push('현행 조문은 ' + RULES.joinDeadline.year + '. 12. 31.까지 취업한 사람이 대상입니다. '
        + '2027년 이후 취업분은 2026.12.22 공포된 개정법(법률 제22152호, 적용기한 2029년, 지역별 차등)이 적용됩니다.');
    }
    if (reason === 'before-type-start') {
      notes.push(p.label + '은(는) ' + p.startFrom + '. 1. 1. 이후 취업분부터 감면 대상입니다.');
    }
    if (reason === 'ok' && hasInput && share >= 0.999) {
      /* 근무 개월이 12개월이 아니면 D/E 비율을 얼마로 넣어야 하는지 안내합니다.
         (값을 자동으로 바꾸지 않고, 비율은 이용자가 직접 넣습니다) */
      var basis = Math.min(workedMonths > 0 ? workedMonths : 12, eligibleMonths);
      if (basis < 12) {
        notes.push('이 회사에서 ' + basis + '개월 근무했다면, 총급여가 12개월치일 때 감면대상 급여 비율은 약 '
          + Math.round(basis / 12 * 100) + '%입니다. 급여가 고르지 않으면 실제 비중을 직접 넣으세요.');
      }
    }
    if (limitHit && hasInput) {
      notes.push('감면율을 적용한 세액이 연 한도 ' + numText(limit) + '원을 넘어 한도까지만 감면됩니다. '
        + '한도에 걸린 해도 감면 기간은 그대로 흘러갑니다(이월 없음).');
    }
    if (hasInput && computedTax === 0) {
      notes.push('산출세액이 0원이라 감면할 세금이 없습니다. 소득공제를 다 반영했는지 확인해 보세요.');
    }

    return {
      hasInput: hasInput,
      mode: mode,
      type: type,
      typeLabel: p.label,
      rate: p.rate,
      years: p.years,
      startYear: p.startYear,
      startMonth: p.startMonth,
      endYear: p.endYear,
      endMonth: p.endMonth,
      yearIndex: yearIndex,
      remainingMonths: remainingMonths,
      eligibleMonths: eligibleMonths,
      workedMonths: workedMonths,
      months: months,
      reason: reason,
      eligible: reason === 'ok' && hasInput,
      limit: limit,
      gross: gross,
      share: share,
      earnedDeduction: earnedDed,
      earnedIncome: earnedIncome,
      deductions: Math.min(deductions, earnedIncome),
      taxBase: taxBase,
      computedTax: computedTax,
      creditRaw: creditRaw,
      credit: credit,
      limitHit: limitHit,
      localCredit: localCredit,
      total: credit + localCredit,
      wageCreditBefore: wageCreditBefore,
      wageCreditAfter: wageCreditAfter,
      wageCreditLost: wageCreditLost,
      taxBefore: taxBefore,
      taxAfter: taxAfter,
      saved: saved,
      monthlyAverage: credit > 0 ? Math.floor(credit / 12) : 0,
      refund: paidTax > 0 ? Math.min(credit, paidTax) + localCredit : null,
      paidTax: paidTax,
      past: past,
      pastYears: pastYears,
      pastTotal: pastTotal,
      pastLocalTotal: pastLocalTotal,
      pastGrandTotal: pastTotal + pastLocalTotal,
      notes: notes
    };
  }

  function fmtWon(v) {
    var n = Math.round(v || 0);
    var sign = n < 0 ? '-' : '';
    return sign + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  global.SME = {
    RULES: RULES,
    earnedDeduction: earnedDeduction,
    taxOfBase: taxOfBase,
    wageTaxCredit: wageTaxCredit,
    limitFor: limitFor,
    period: period,
    monthsEligible: monthsEligible,
    claimDeadline: claimDeadline,
    compute: compute,
    fmtWon: fmtWon,
    numText: numText
  };
})(typeof window !== 'undefined' ? window : this);
