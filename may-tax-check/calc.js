/*!
 * calc.js — 5월 종합소득세 합산·절세 시뮬레이터 (79호 /may-tax-check/)
 *   일용근로소득(분리과세) · 근로소득(연말정산) · 본업 없음 + 부업 소득(사업소득 3.3%, 기타소득 8.8% 등)을 합산해
 *   결정세액·기납부(원천징수)·추가 납부/환급액, 과세표준 구간, 경비 방식 비교, 절세 체크리스트를 계산합니다.
 *
 * 기준 확인일: 2026-12-28 (2026년 귀속 소득, 2027년 5월 신고 기준)
 *  - 소득세법 제55조 기본세율 8구간 (1,400만 6% ~ 10억 초과 45%), 개인지방소득세 = 소득세의 10%
 *  - 소득세법 제47조 근로소득공제(한도 2,000만 원), 제14조 제3항 제2호 일용근로소득 분리과세(금액 무관)
 *  - 5월 종합소득세 신고 의무(소득세법 제70조): 근로소득자는 사업소득(3.3%·2.2% 인적용역·제휴·전자책 등)이 1원이라도 있으면 금액과 무관하게 확정신고 의무.
 *    기타소득은 기타소득금액 연 300만 원 이하이면 분리과세 선택 가능(초과 시 종합합산 의무, 소득세법 제14조 제3항 제7호).
 *    금융소득(이자·배당)은 연 2,000만 원 이하 분리과세, 초과 시 종합과세(소득세법 제14조·제62조).
 *  - 소득세법 제84조 과세최저한: 건별 기타소득금액 5만 원 이하 비과세, 5만 원 초과 시 전액 과세(연간 합계 입력 시 합계 기준)
 *  - 소득세법 제59조 근로소득세액공제, 제59조의4 제9항 표준세액공제(근로 13만 / 종합 7만)
 *  - 소득세법 제129조 원천징수세율(사업소득 3%, 기타소득 20% → 인적용역 외 기타소득 필요경비 60% 반영 시 실효 8.8%)
 *  - 국세청 고시 제2026-14호(2025년 귀속 경비율) 업종별 단순경비율(기본율·초과율), 기준 4,000만 원
 *  - 소득세법 제59조의3 연금계좌 세액공제(연금저축 600만 + IRP 300만, 15%/12%), 제86조의2 노란우산공제 한도
 *  - 2026-12-22 공포된 소득세법 개정(법률 제22151호): 인적용역 사업소득 원천징수세율이 2027-01-01 이후 지급분부터
 *    2.2%(국세 2%+지방 0.2%)로 인하. 의료보건 용역·보험모집인·방문판매·후원방문판매원·음료품 계약배달 판매원은
 *    대통령령 예외로 3.3% 유지. 2026년 귀속분(2027년 5월 신고)은 3.3% 정산 유지 — 이 계산기의 원천징수 기본율은 3.3%.
 *  - 건강보험료율 2026·2027년 7.19%(근로자 3.595%) 동결, 장기요양보험료율 2026년 0.9448%(건보료의 13.14%) →
 *    2027년 1월분부터 0.9994%(건보료의 13.90%, 2026-12-22 국무회의 의결). 2026년 귀속 소득공제에는 2026년 요율 적용.
 *  - 고용보험료 1.8%의 근로자 부담 0.9% — 소득세법 제51조 제1항 특별소득공제(건강보험료와 함께 공제, 일용근로소득 분리과세는 별도)
 *
 * 정수 연산: 금액은 원 단위 정수, 경비율·세율은 0.001% 단위 정수(rateE5)로 계산하고 10원·1,000원 단위 절사.
 */
(function (global) {
  'use strict';

  var RULES = {
    year: 2026,
    filingYear: 2027,
    verifiedAt: '2026-12-28',
    /* 종합소득세 기본세율 8구간 — 소득세법 제55조 */
    taxBrackets: [
      { from: 0, upTo: 14000000, rateE5: 6000, progressive: 0, label: '1,400만 원 이하', rateText: '6%' },
      { from: 14000000, upTo: 50000000, rateE5: 15000, progressive: 1260000, label: '1,400만~5,000만 원', rateText: '15%' },
      { from: 50000000, upTo: 88000000, rateE5: 24000, progressive: 5760000, label: '5,000만~8,800만 원', rateText: '24%' },
      { from: 88000000, upTo: 150000000, rateE5: 35000, progressive: 15440000, label: '8,800만~1억 5,000만 원', rateText: '35%' },
      { from: 150000000, upTo: 300000000, rateE5: 38000, progressive: 19940000, label: '1억 5,000만~3억 원', rateText: '38%' },
      { from: 300000000, upTo: 500000000, rateE5: 40000, progressive: 25940000, label: '3억~5억 원', rateText: '40%' },
      { from: 500000000, upTo: 1000000000, rateE5: 42000, progressive: 35940000, label: '5억~10억 원', rateText: '42%' },
      { from: 1000000000, upTo: Infinity, rateE5: 45000, progressive: 65940000, label: '10억 원 초과', rateText: '45%' }
    ],
    localTaxRateE5: 10000, // 개인지방소득세 10% (rateE5: 100000 = 100%)
    basicDeductionPerPerson: 1500000,
    earnedDeduction: {
      cap: 20000000,
      tiers: [
        { upTo: 5000000, rateE5: 70000, base: 0, from: 0 },
        { upTo: 15000000, rateE5: 40000, base: 3500000, from: 5000000 },
        { upTo: 45000000, rateE5: 15000, base: 7500000, from: 15000000 },
        { upTo: 100000000, rateE5: 5000, base: 12000000, from: 45000000 },
        { upTo: Infinity, rateE5: 2000, base: 14750000, from: 100000000 }
      ]
    },
    standardTaxCredit: 130000,        // 근로소득자 표준세액공제
    standardTaxCreditNoLabor: 70000,  // 종합소득자(근로소득 없음) 표준세액공제
    laborCredit: { threshold: 1300000, rateLowE5: 55000, baseHigh: 715000, rateHighE5: 30000 },
    /* 4대보험 근로자 부담 (2026년 귀속) — 소득공제용: 건강보험 7.19%(근로자 3.595%)·장기요양 0.9448%(건보료의 13.14%)·고용보험 1.8%(근로자 0.9%) */
    social: { npsRateE5: 4750, npsMonthlyCap: 6590000, healthRateE5: 3595, ltcRateE5: 472.4, employmentRateE5: 900 },
    withholding: {
      bizPct: 3.3,      // 2026년 귀속 사업소득 3% + 지방 0.3% (2027-01-01 지급분부터 인적용역은 2.2%)
      otherPct: 8.8     // 기타소득 20% × (1−60%) × 1.1
    },
    /* 기타소득: 필요경비 60%, 과세최저한 5만 원(건별 기타소득금액 5만 원 이하 비과세·초과 시 전액 과세),
       기타소득금액 연 300만 원 이하 분리과세 선택 가능(초과 시 종합합산 의무) */
    otherIncome: { expenseRateE5: 60000, minimumTaxable: 50000, separateTaxLimit: 3000000 },
    simpleExpense: { revenueThreshold: 40000000, bookkeepingRevenue: 75000000, eligibilityThreshold: 36000000 },
    /* 직장가입자 보수 외 소득 건강보험료 추가 부과 기준(건강보험법 시행령 제41조) — 종합소득세 신고 기준과 별개 */
    healthSideIncomeLimit: 20000000,
    /* 금융소득(이자·배당) 종합과세 기준 — 연 2,000만 원 이하 분리과세, 초과 시 종합과세 */
    financialIncomeLimit: 20000000,
    /* 노란우산공제 소득공제 한도 — 사업소득금액 기준 */
    yellowUmbrella: [
      { upTo: 40000000, limit: 5000000 },
      { upTo: 100000000, limit: 3000000 },
      { upTo: Infinity, limit: 2000000 }
    ],
    /* 연금계좌 세액공제 — 연금저축 600만 + IRP 300만 */
    pensionSaving: { maxCredit: 9000000, rateLowE5: 15000, rateHighE5: 12000, salaryThreshold: 55000000, incomeThreshold: 45000000 }
  };

  /* 업종 프리셋 — 국세청 고시 제2026-14호(2025년 귀속 경비율 고시, 2026.3.30. 발령·시행) 단순경비율
     아래 7개 업종은 고시 원문 표(인적용역 940***)와 1:1 대조 완료(2026-12-28):
      940926 소프트웨어프리랜서 64.4 / 50.2 · 940306 1인미디어콘텐츠창작자 64.1 / 49.7
      940100 작가 58.7 / 42.2 · 940903 재단사 및 학원강사 61.7 / 46.4
      940918 퀵서비스배달원 79.4 / 71.2 · 940913 대리운전기사 73.7 / 63.2
      940909 컴퓨터프로그래머 64.1 / 49.7 (제휴·전자책 등 인적용역 사업소득의 기본 프리셋) */
  var INDUSTRIES = [
    { id: 'it', code: '940926', name: 'IT·개발 프리랜서', basicE5: 64400, excessE5: 50200, hint: '소프트웨어프리랜서' },
    { id: 'content', code: '940306', name: '블로그·유튜브·콘텐츠', basicE5: 64100, excessE5: 49700, hint: '1인미디어콘텐츠창작자' },
    { id: 'writing', code: '940100', name: '글·원고·번역·작가', basicE5: 58700, excessE5: 42200, hint: '작가' },
    { id: 'lecture', code: '940903', name: '학원·강의·과외', basicE5: 61700, excessE5: 46400, hint: '재단사 및 학원강사' },
    { id: 'delivery', code: '940918', name: '배달·퀵서비스', basicE5: 79400, excessE5: 71200, hint: '퀵서비스배달원' },
    { id: 'driving', code: '940913', name: '대리운전', basicE5: 73700, excessE5: 63200, hint: '대리운전기사' },
    { id: 'etc', code: '940909', name: '컴퓨터프로그래머·제휴·전자책', basicE5: 64100, excessE5: 49700, hint: '컴퓨터프로그래머' }
  ];

  /* ── 정수 도우미 ─────────────────────────────────────────── */
  function toNum(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function toInt(v) { return Math.round(toNum(v)); }
  function floorTo(n, unit) {
    if (!isFinite(n)) return 0;
    var eps = 1e-6;
    var neg = n < 0;
    var q = Math.floor((Math.abs(n) + eps) / unit) * unit;
    return neg ? -q : q;
  }
  function pctToE5(pct) {
    var n = toNum(pct);
    if (n <= 0) return 0;
    return Math.round(n * 1000); // % × 1000 → 100000 = 100%
  }
  function mulDivFloor(a, b, d) {
    a = Math.abs(toInt(a)); b = Math.abs(toInt(b)); d = Math.abs(toInt(d));
    if (!d) return 0;
    var prod = a * b;
    if (prod <= 9007199254740991) {
      var r = prod % d;
      return (prod - r) / d;
    }
    if (typeof BigInt === 'function') return Number((BigInt(a) * BigInt(b)) / BigInt(d));
    return Math.floor(prod / d);
  }
  function mulDivRound(a, b, d) {
    a = Math.abs(toInt(a)); b = Math.abs(toInt(b)); d = Math.abs(toInt(d));
    if (!d) return 0;
    var prod = a * b;
    var r = prod % d;
    var q = (prod - r) / d;
    if (r * 2 >= d) q += 1;
    return q;
  }
  function str(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return max && s.length > max ? s.slice(0, max) : s;
  }
  function rid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function industryOf(id) {
    for (var i = 0; i < INDUSTRIES.length; i++) if (INDUSTRIES[i].id === id) return INDUSTRIES[i];
    return INDUSTRIES[INDUSTRIES.length - 1];
  }

  /* ── 소득 계산 ───────────────────────────────────────────── */
  function earnedDeductionAmount(gross) {
    var g = Math.max(0, toNum(gross));
    if (g <= 0) return 0;
    var d = 0;
    for (var i = 0; i < RULES.earnedDeduction.tiers.length; i++) {
      var t = RULES.earnedDeduction.tiers[i];
      if (g <= t.upTo) { d = t.base + Math.floor((g - t.from) * t.rateE5 / 100000); break; }
    }
    return Math.min(d, RULES.earnedDeduction.cap, Math.floor(g));
  }
  function laborIncomeOf(grossSalary) {
    var g = Math.floor(Math.max(0, toNum(grossSalary)));
    var ded = earnedDeductionAmount(g);
    return { gross: g, deduction: ded, income: g - ded };
  }
  function employeeSocialInsurance(grossSalary) {
    var g = Math.max(0, toNum(grossSalary));
    if (g <= 0) return { nps: 0, health: 0, ltc: 0, emp: 0, total: 0 };
    var monthlyPay = g / 12;
    var npsBase = Math.min(monthlyPay, RULES.social.npsMonthlyCap);
    var npsM = floorTo(npsBase * RULES.social.npsRateE5 / 100000, 10);
    var healthM = floorTo(monthlyPay * RULES.social.healthRateE5 / 100000, 10);
    var ltcM = floorTo(monthlyPay * RULES.social.ltcRateE5 / 100000, 1);
    var empM = floorTo(monthlyPay * RULES.social.employmentRateE5 / 100000, 10);
    /* 고용보험 근로자 본인 부담 0.9%도 건강보험료와 함께 특별소득공제 대상(소득세법 제51조 제1항) */
    return { nps: npsM * 12, health: healthM * 12, ltc: ltcM * 12, emp: empM * 12, total: (npsM + healthM + ltcM + empM) * 12 };
  }

  /* ── 부업 항목 한 건 ──────────────────────────────────────── */
  function defaultWithheldPct(type) { return type === 'other' ? RULES.withholding.otherPct : RULES.withholding.bizPct; }

  function parseItem(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var type = raw.type === 'other' ? 'other' : 'biz';
    var revenue = Math.min(Math.max(0, Math.floor(toNum(raw.revenue))), 100000000000);
    var withheldPct = raw.withheldPct == null || raw.withheldPct === '' ? defaultWithheldPct(type) : Math.max(0, Math.min(100, toNum(raw.withheldPct)));
    var industryId = str(raw.industryId, 20) || (type === 'other' ? 'etc' : 'etc');
    /* 경비 방식 — zero(기본: 경비 0원) | custom(직접 입력: 금액 원 / 경비율 %) | simple(단순경비율) | standard(기준경비율).
       예전 저장값 호환: actual(실제경비) → custom(원), 값 없음 → zero */
    var rawMode = raw.expenseMode;
    var mode;
    if (rawMode === 'simple' || rawMode === 'standard' || rawMode === 'custom') mode = rawMode;
    else if (rawMode === 'actual') mode = 'custom';
    else mode = 'zero';
    var customUnit = raw.customUnit === 'pct' ? 'pct' : 'won';
    if (rawMode === 'actual') customUnit = 'won';
    var customAmount = Math.max(0, Math.floor(toNum(raw.customAmount != null ? raw.customAmount : (rawMode === 'actual' ? raw.actualExpense : 0))));
    var customPct = Math.max(0, Math.min(100, toNum(raw.customPct)));
    var standardRatePct = Math.max(0, Math.min(100, toNum(raw.standardRatePct)));
    var majorExpense = Math.max(0, Math.floor(toNum(raw.majorExpense)));
    return {
      id: str(raw.id, 40) || rid('i'),
      name: str(raw.name, 40) || (type === 'other' ? '기타소득' : '사업소득'),
      type: type, revenue: revenue,
      withheldPct: withheldPct,
      withheldE5: pctToE5(withheldPct),
      industryId: industryOf(industryId).id,
      expenseMode: type === 'other' ? 'other' : mode,
      customUnit: customUnit, customAmount: customAmount, customPct: customPct,
      standardRatePct: standardRatePct, majorExpense: majorExpense
    };
  }

  function pctText(v) { return String(Math.round(toNum(v) * 100) / 100) + '%'; }
  function effPctText(e5) { return (Math.round(e5 / 100) / 10) + '%'; }

  // 필요경비·소득금액 (정수)
  function expenseOf(item) {
    var rev = item.revenue;
    if (item.type === 'other') {
      var exp = floorTo(mulDivFloor(rev, RULES.otherIncome.expenseRateE5, 100000), 1);
      var gross = rev - exp;
      /* 소득세법 제84조 과세최저한: 건별 기타소득금액 5만 원 이하이면 과세하지 않고, 5만 원을 초과하면 전액 과세한다.
         화면은 연간 합계로 입력받으므로 합계 기타소득금액이 5만 원을 넘을 때만 전액 과세한다. */
      var taxable = gross > RULES.otherIncome.minimumTaxable;
      var income = taxable ? gross : 0;
      var noteText = rev <= 0
        ? '필요경비 60% (법정) · 기타소득'
        : taxable
          ? '필요경비 60% (법정) · 건별 기타소득금액 5만 원 초과 → 전액 과세(연 합계 입력 기준)'
          : '필요경비 60% (법정) · 기타소득금액 5만 원 이하 비과세(0원)';
      return { expense: exp, income: income, gross: gross, taxable: taxable, rateE5: RULES.otherIncome.expenseRateE5, note: noteText, tag: '법정 필요경비 60%' };
    }
    var ind = industryOf(item.industryId);
    var T = RULES.simpleExpense.revenueThreshold;
    if (item.expenseMode === 'zero') {
      return { expense: 0, income: rev, rateE5: 0, note: '0원 (직접 입력 · 번 돈 그대로)', tag: '직접 입력 · 번 돈 그대로' };
    }
    if (item.expenseMode === 'custom') {
      var act = item.customUnit === 'pct'
        ? Math.min(rev, mulDivFloor(rev, pctToE5(item.customPct), 100000))
        : Math.min(rev, item.customAmount);
      var noteC = item.customUnit === 'pct'
        ? pctText(item.customPct) + ' · ' + fmtInt(act) + '원 (직접 입력)'
        : fmtInt(act) + '원 (직접 입력)';
      var tagC = item.customUnit === 'pct' ? pctText(item.customPct) + ' · 직접 입력' : '직접 입력';
      return { expense: act, income: rev - act, rateE5: rev > 0 ? mulDivRound(act, 100000, rev) : 0, note: noteC, tag: tagC };
    }
    if (item.expenseMode === 'standard') {
      var stdRateE5 = pctToE5(item.standardRatePct);
      var major = Math.min(rev, item.majorExpense);
      var stdPart = mulDivFloor(rev, stdRateE5, 100000);
      var expS = Math.min(rev, major + stdPart);
      var noteS = '기준경비율 ' + pctText(item.standardRatePct) + (major > 0 ? ' + 주요경비 ' + fmtInt(major) + '원' : '') + ' · 작년 3,600만 이상';
      return { expense: expS, income: rev - expS, rateE5: stdRateE5, majorExpense: major, note: noteS, tag: noteS };
    }
    var basic = Math.min(rev, T), over = Math.max(0, rev - T);
    var expB = mulDivFloor(basic, ind.basicE5, 100000) + mulDivFloor(over, ind.excessE5, 100000);
    expB = Math.min(rev, expB);
    var effE5 = rev > 0 ? mulDivRound(expB, 100000, rev) : 0;
    var noteB = '단순경비율 ' + effPctText(effE5) + ' · 작년 3,600만 미만 조건';
    return { expense: expB, income: rev - expB, rateE5: effE5, note: noteB, tag: noteB };
  }

  /* 항목별 원천징수세액 (10원 절사). 기타소득금액이 5만 원 이하(비과세)면 원천징수도 0원 */
  function withheldOf(raw) {
    var item = raw && raw.withheldE5 != null && raw.revenue != null && raw.type ? raw : parseItem(raw);
    if (item.type === 'other') {
      var eo = expenseOf(item);
      if (!eo.taxable) return 0;
    }
    return floorTo(mulDivFloor(item.revenue, item.withheldE5, 100000), 10);
  }

  // 대체 경비 방식 비교 (사업소득 항목만): 경비 0원 / 단순 / 기준 / 직접 입력
  function expenseCompare(items) {
    var biz = items.filter(function (it) { return it.type === 'biz' && it.revenue > 0; });
    if (!biz.length) return null;
    var zero = 0, simple = 0, standard = 0, custom = 0, standardOk = true, customOk = true;
    biz.forEach(function (it) {
      zero += expenseOf(Object.assign({}, it, { expenseMode: 'zero' })).income;
      var s = expenseOf(Object.assign({}, it, { expenseMode: 'simple' }));
      simple += s.income;
      var st = expenseOf(Object.assign({}, it, { expenseMode: 'standard' }));
      if (!(it.standardRatePct > 0 || it.majorExpense > 0)) standardOk = false;
      standard += st.income;
      var cu = expenseOf(Object.assign({}, it, { expenseMode: 'custom' }));
      if (!(it.customAmount > 0 || it.customPct > 0)) customOk = false;
      custom += cu.income;
    });
    var revTotal = 0;
    biz.forEach(function (it) { revTotal += it.revenue; });
    var best = 'simple', bestIncome = simple;
    if (standardOk && standard < bestIncome) { best = 'standard'; bestIncome = standard; }
    if (customOk && custom < bestIncome) { best = 'custom'; bestIncome = custom; }
    return {
      revenue: revTotal,
      zero: { income: zero, expense: revTotal - zero },
      simple: { income: simple, expense: revTotal - simple },
      standard: standardOk ? { income: standard, expense: revTotal - standard } : null,
      custom: customOk ? { income: custom, expense: revTotal - custom } : null,
      best: best, bestIncome: bestIncome, savingIncome: simple - bestIncome
    };
  }

  /* ── 세금 계산 ───────────────────────────────────────────── */
  function applyBrackets(taxBase) {
    var b = Math.max(0, floorTo(toNum(taxBase), 1000));
    var list = RULES.taxBrackets;
    var idx = list.length - 1;
    for (var i = 0; i < list.length; i++) { if (b <= list[i].upTo) { idx = i; break; } }
    var row = list[idx];
    var tax = Math.max(0, floorTo(b * row.rateE5 / 100000 - row.progressive, 10));
    var fill = 0;
    if (isFinite(row.upTo)) fill = Math.max(0, Math.min(1, (b - row.from) / (row.upTo - row.from)));
    else fill = 1;
    return { taxBase: b, index: idx, rateE5: row.rateE5, ratePercent: row.rateE5 / 1000, progressive: row.progressive, label: row.label, rateText: row.rateText, tax: tax, fill: fill, from: row.from, upTo: row.upTo };
  }

  function laborTaxCredit(taxOnLabor, grossSalary) {
    var t = Math.max(0, taxOnLabor);
    if (t <= 0) return 0;
    var calculated = t <= RULES.laborCredit.threshold
      ? t * RULES.laborCredit.rateLowE5 / 100000
      : RULES.laborCredit.baseHigh + (t - RULES.laborCredit.threshold) * RULES.laborCredit.rateHighE5 / 100000;
    var g = Math.max(0, toNum(grossSalary));
    var limit;
    if (g <= 33000000) limit = 740000;
    else if (g <= 70000000) limit = Math.max(740000 - (g - 33000000) * 0.008, 660000);
    else if (g <= 120000000) limit = Math.max(660000 - (g - 70000000) * 0.5, 500000);
    else limit = Math.max(500000 - (g - 120000000) * 0.5, 200000);
    return floorTo(Math.min(calculated, limit), 10);
  }

  /**
   * opts = { laborIncome, businessIncome, otherIncome, grossSalary, hasSalary, dependents }
   */
  function taxOn(opts) {
    var labor = Math.max(0, toInt(opts.laborIncome));
    var biz = Math.max(0, toInt(opts.businessIncome));
    var etc = Math.max(0, toInt(opts.otherIncome));
    var grossSalary = Math.max(0, toNum(opts.grossSalary));
    var hasSalary = !!opts.hasSalary && labor > 0;
    var dependents = Math.max(0, Math.floor(toNum(opts.dependents)));
    var totalIncome = labor + biz + etc;
    var basic = totalIncome > 0 ? RULES.basicDeductionPerPerson * (1 + dependents) : 0;
    var si = hasSalary ? employeeSocialInsurance(grossSalary) : { nps: 0, health: 0, ltc: 0, emp: 0 };
    var pension = hasSalary ? si.nps : 0;

    function build(mode) {
      var special = (mode === 'special' && hasSalary) ? si.health + si.ltc + si.emp : 0;
      var deductionTotal = basic + pension + special;
      var bracket = applyBrackets(Math.max(0, totalIncome - deductionTotal));
      var laborShareTax = totalIncome > 0 ? Math.floor(bracket.tax * labor / totalIncome) : 0;
      var creditLabor = hasSalary ? laborTaxCredit(laborShareTax, grossSalary) : 0;
      var creditStandard = 0;
      if (mode === 'standard' && hasSalary) creditStandard = RULES.standardTaxCredit;
      if (mode === 'none') creditStandard = RULES.standardTaxCreditNoLabor;
      var creditTotal = creditLabor + creditStandard;
      var determined = Math.max(0, floorTo(bracket.tax - creditTotal, 10));
      var local = floorTo(determined * RULES.localTaxRateE5 / 100000, 10);
      return {
        mode: mode, hasSalary: hasSalary,
        laborIncome: labor, businessIncome: biz, otherIncome: etc, totalIncome: totalIncome,
        basicDeduction: basic, pensionDeduction: pension, healthDeduction: special, deductionTotal: deductionTotal,
        taxBase: bracket.taxBase, bracket: bracket, calculatedTax: bracket.tax,
        credits: { labor: creditLabor, standard: creditStandard, total: creditTotal },
        determinedTax: determined, localTax: local, totalTax: determined + local
      };
    }
    var specialOnly = build('special');
    var standardOnly = build(hasSalary ? 'standard' : 'none');
    var chosen = standardOnly.determinedTax < specialOnly.determinedTax ? standardOnly : specialOnly;
    chosen.creditMode = chosen.mode;
    chosen.creditLabel = chosen.mode === 'special' ? '건강보험료·고용보험료 소득공제'
      : (hasSalary ? '표준세액공제 13만 원' : '표준세액공제 7만 원(종합소득자)');
    return chosen;
  }

  /* ── 본 계산 ─────────────────────────────────────────────── */
  function computeAll(input) {
    input = input && typeof input === 'object' ? input : {};
    var errors = [], warnings = [];
    var jobType = input.jobType === 'salary' || input.jobType === 'none' ? input.jobType : 'daily';
    var dependents = Math.floor(toNum(input.dependents));
    if (dependents < 0) { errors.push('부양가족 수는 0 이상이어야 합니다'); dependents = 0; }
    if (dependents > 20) { errors.push('부양가족 수는 20명 이하로 입력하세요'); dependents = 20; }
    var salary = jobType === 'salary' ? Math.floor(Math.max(0, toNum(input.salary))) : 0;
    if (toNum(input.salary) < 0) errors.push('총급여는 0 이상이어야 합니다');
    if (salary > 10000000000) { errors.push('총급여가 너무 큽니다(100억 원 이하)'); salary = 0; }
    var salaryPrepaid = Math.max(0, Math.floor(toNum(input.salaryPrepaid)));

    var rawItems = Array.isArray(input.items) ? input.items : [];
    rawItems.forEach(function (r, i) {
      var it = parseItem(r);
      if (toNum(r.revenue) < 0) errors.push((it.name || ('항목 ' + (i + 1))) + ': 수입금액은 0 이상이어야 합니다');
      if (toNum(r.withheldPct) < 0 || toNum(r.withheldPct) > 100) errors.push((it.name || ('항목 ' + (i + 1))) + ': 원천징수율은 0~100% 사이여야 합니다');
      if (toNum(r.standardRatePct) < 0 || toNum(r.actualExpense) < 0 || toNum(r.majorExpense) < 0) errors.push((it.name || ('항목 ' + (i + 1))) + ': 경비 입력값은 0 이상이어야 합니다');
    });
    if (errors.length) return { ok: false, errors: errors, warnings: warnings };

    var items = rawItems.map(parseItem);
    var itemRows = items.map(function (it) {
      var e = expenseOf(it);
      var withheld = withheldOf(it);
      return {
        id: it.id, name: it.name, type: it.type, revenue: it.revenue,
        industryId: it.industryId, industryName: it.type === 'biz' ? industryOf(it.industryId).name : '기타소득(인적용역 외)',
        expenseMode: it.expenseMode, expense: e.expense, income: e.income, note: e.note,
        taxable: it.type === 'other' ? !!e.taxable : true,
        withheldPct: it.withheldPct, withheld: withheld
      };
    });
    var bizIncome = 0, otherIncome = 0, sideRevenue = 0, sideWithheld = 0, bizRevenue = 0, otherRevenue = 0, hasActual = false, hasStandard = false;
    itemRows.forEach(function (r) {
      sideRevenue += r.revenue; sideWithheld += r.withheld;
      if (r.type === 'biz') { bizIncome += r.income; bizRevenue += r.revenue; if (r.expenseMode === 'actual') hasActual = true; if (r.expenseMode === 'standard') hasStandard = true; }
      else { otherIncome += r.income; otherRevenue += r.revenue; }
    });

    var labor = jobType === 'salary' ? laborIncomeOf(salary) : { gross: 0, deduction: 0, income: 0 };
    var combined = taxOn({ laborIncome: labor.income, businessIncome: bizIncome, otherIncome: otherIncome, grossSalary: salary, hasSalary: jobType === 'salary', dependents: dependents });
    var baseOnly = null;
    if (jobType === 'salary' && salary > 0) {
      baseOnly = taxOn({ laborIncome: labor.income, businessIncome: 0, otherIncome: 0, grossSalary: salary, hasSalary: true, dependents: dependents });
    }
    var autoSalaryPrepaid = baseOnly ? baseOnly.totalTax : 0;
    var salaryPrepaidUsed = jobType === 'salary' ? (salaryPrepaid > 0 ? salaryPrepaid : autoSalaryPrepaid) : 0;
    var prepaidTotal = salaryPrepaidUsed + sideWithheld;
    var balance = combined.totalTax - prepaidTotal; // + 추가 납부, − 환급

    // 한계세율 (지방소득세 포함)
    var marginalE5 = Math.round(combined.bracket.rateE5 * 1.1);
    function benefitOf(amount) { return floorTo(mulDivFloor(amount, marginalE5, 100000), 10); }

    // 경비 방식 비교
    var cmp = expenseCompare(items);

    // 노란우산 한도
    var yellowLimit = 0;
    for (var y = 0; y < RULES.yellowUmbrella.length; y++) { if (bizIncome <= RULES.yellowUmbrella[y].upTo) { yellowLimit = RULES.yellowUmbrella[y].limit; break; } }
    // 연금계좌 공제율
    var pensionRateE5 = (jobType === 'salary' ? salary <= RULES.pensionSaving.salaryThreshold : combined.totalIncome <= RULES.pensionSaving.incomeThreshold)
      ? RULES.pensionSaving.rateLowE5 : RULES.pensionSaving.rateHighE5;
    var pensionMaxBenefit = floorTo(mulDivFloor(RULES.pensionSaving.maxCredit, Math.round(pensionRateE5 * 1.1), 100000), 10);

    // 신고 의무 판정 — 소득 종류별 기준이 다릅니다.
    //  · 사업소득(3.3%·2.2% 인적용역·제휴·전자책·쇼핑몰 등): 근로소득자는 금액과 무관하게(1원이라도) 5월 확정신고 의무
    //  · 기타소득: 기타소득금액 연 300만 원 이하 분리과세 선택 가능, 초과 시 종합합산 의무
    //  · 금융소득(이자·배당): 연 2,000만 원 이하 분리과세, 초과 시 종합과세(입력 항목 아님 — 안내만)
    //  · 일용근로소득: 금액 무관 분리과세(5월 합산 제외, 소득세법 제14조 제3항 제2호)
    var sideIncome = bizIncome + otherIncome;
    var filing;
    if (jobType === 'salary') {
      if (sideIncome <= 0) filing = { required: false, level: 'none', reason: '부업 소득이 없으면 5월에 추가로 신고할 종합소득이 없습니다. 회사 연말정산으로 끝납니다.' };
      else if (bizIncome > 0) filing = { required: true, level: 'required', reason: '사업소득금액 ' + fmtInt(bizIncome) + '원이 있어 5월 종합소득세 확정신고 대상입니다. 연말정산 근로소득자는 사업소득이 1원이라도 있으면 금액과 무관하게 신고해야 합니다(5월 1~31일).' };
      else if (otherIncome > RULES.otherIncome.separateTaxLimit) filing = { required: true, level: 'required', reason: '기타소득금액 ' + fmtInt(otherIncome) + '원이 연 300만 원을 초과해 종합합산 대상입니다. 5월 종합소득세 확정신고 대상입니다(5월 1~31일).' };
      else filing = { required: false, level: 'optional', reason: '기타소득금액 ' + fmtInt(otherIncome) + '원은 연 300만 원 이하라 분리과세(원천징수 8.8%로 종결)를 선택할 수 있습니다. 다만 종합합산하면 세금이 줄거나 원천징수로 더 낸 세금을 돌려받을 수 있으니 신고해 보세요.' };
    } else if (jobType === 'daily') {
      if (sideIncome <= 0) filing = { required: false, level: 'none', reason: '일용근로소득은 분리과세라 5월 종합소득세 합산·신고 대상이 아닙니다. 일급에서 이미 원천징수(실효 2.7%)로 끝납니다.' };
      else if (bizIncome > 0) filing = { required: true, level: 'required', reason: '일용근로소득은 분리과세(소득세법 제14조 제3항 제2호)라 5월 합산에서 빠집니다. 사업소득이 있으므로 부업 소득만으로 5월 종합소득세 신고를 합니다.' };
      else if (otherIncome > RULES.otherIncome.separateTaxLimit) filing = { required: true, level: 'required', reason: '일용근로소득은 분리과세라 5월 합산에서 빠집니다. 기타소득금액 ' + fmtInt(otherIncome) + '원이 연 300만 원을 초과해 종합합산 대상이므로 5월 종합소득세 신고를 합니다.' };
      else filing = { required: false, level: 'optional', reason: '일용근로소득은 분리과세라 5월 합산에서 빠지고, 기타소득금액 ' + fmtInt(otherIncome) + '원은 연 300만 원 이하라 분리과세(원천징수 8.8%로 종결)를 선택할 수 있습니다.' };
    } else {
      if (sideIncome <= 0) filing = { required: false, level: 'none', reason: '신고할 종합소득이 없습니다.' };
      else if (bizIncome > 0) filing = { required: true, level: 'required', reason: '종합소득이 있으므로 5월 1~31일 종합소득세 확정신고 대상입니다. 사업소득은 금액과 무관하게 1원이라도 있으면 신고해야 합니다. 다만 보험모집인·방문판매원(후원방문판매원)·음료품 계약배달 판매원이 소속 회사의 연말정산 등 시행령 제137조 요건을 갖추면 신고하지 않을 수 있습니다(소득세법 제73조 제1항 제4호). 원천징수로 낸 세금을 돌려받으려면 신고하세요.' };
      else if (otherIncome > RULES.otherIncome.separateTaxLimit) filing = { required: true, level: 'required', reason: '기타소득금액 ' + fmtInt(otherIncome) + '원이 연 300만 원을 초과해 종합합산 대상이므로 5월 1~31일 종합소득세 확정신고 대상입니다.' };
      else filing = { required: false, level: 'optional', reason: '기타소득금액 ' + fmtInt(otherIncome) + '원은 연 300만 원 이하라 분리과세(원천징수 8.8%로 종결)를 선택할 수 있습니다. 종합합산하면 세금이 줄거나 원천징수로 더 낸 세금을 돌려받을 수 있습니다.' };
    }

    // 절세 체크리스트
    var checklist = [];
    checklist.push({
      key: 'yellow', title: '노란우산공제 (사업소득자 소득공제)',
      saving: bizIncome > 0 ? benefitOf(yellowLimit) : 0,
      badge: bizIncome > 0 ? '최대 ' + fmtInt(benefitOf(yellowLimit)) + '원 절세' : '사업소득 없음',
      desc: bizIncome > 0
        ? '사업소득금액 ' + fmtInt(bizIncome) + '원 기준 납입 한도 ' + fmtInt(yellowLimit) + '원. 연 ' + fmtInt(yellowLimit) + '원을 넣으면 소득공제로 약 ' + fmtInt(benefitOf(yellowLimit)) + '원(지방세 포함)을 아낄 수 있습니다.'
        : '사업소득(프리랜서·제휴·전자책 등)이 있으면 가입할 수 있습니다. 소득공제 한도는 사업소득금액 4,000만 원 이하 500만·1억 원 이하 300만·초과 200만 원입니다.'
    });
    checklist.push({
      key: 'pension', title: '연금저축·IRP 세액공제',
      saving: pensionMaxBenefit,
      badge: '최대 ' + fmtInt(pensionMaxBenefit) + '원 환급',
      desc: '연금저축 600만 원 + IRP 300만 원 = 연 900만 원까지 세액공제. 공제율 ' + (pensionRateE5 / 1000) + '%(' + (jobType === 'salary' ? '총급여 5,500만 원 이하 15%' : '종합소득금액 4,500만 원 이하 15%') + ', 초과 12%) 기준으로 최대 약 ' + fmtInt(pensionMaxBenefit) + '원(지방세 포함)을 돌려받습니다.'
    });
    var booksDesc, booksSaving = 0, booksBadge = '단순경비율 적용 중';
    if (!cmp) {
      booksDesc = '사업소득이 있으면 경비 0원·단순경비율·기준경비율·직접 입력(경비) 중 유리한 방식을 비교합니다.';
    } else {
      if (cmp.best !== 'simple' && cmp.savingIncome > 0) {
        booksSaving = benefitOf(cmp.savingIncome);
        booksBadge = cmp.best === 'custom' ? '직접 입력 경비가 유리' : '기준경비율이 유리';
        booksDesc = (cmp.best === 'custom' ? '직접 입력한 경비' : '기준경비율') + '로 신고하면 단순경비율보다 사업소득금액이 ' + fmtInt(cmp.savingIncome) + '원 줄어 약 ' + fmtInt(booksSaving) + '원 절세합니다.';
      } else {
        booksBadge = '단순경비율이 유리';
        booksDesc = '입력된 기준경비율·직접 입력 경비가 단순경비율보다 작아 지금은 단순경비율이 유리합니다. 장부에 경비를 꼼꼼히 쌓으면 직접 입력 경비로 바꿀 수 있습니다.' + (cmp.revenue >= RULES.simpleExpense.bookkeepingRevenue ? ' 수입금액 ' + fmtInt(cmp.revenue) + '원(7,500만 원 이상)은 간편장부 대상입니다.' : '');
      }
    }
    checklist.push({ key: 'books', title: '단순경비율 vs 기준경비율·직접 입력(경비)', saving: booksSaving, badge: booksBadge, desc: booksDesc });
    checklist.push({
      key: 'family', title: '부양가족 기본공제 (1인당 150만 원)',
      saving: benefitOf(RULES.basicDeductionPerPerson),
      badge: '현재 부양가족 ' + dependents + '명 · 1인 추가 시 약 ' + fmtInt(benefitOf(RULES.basicDeductionPerPerson)) + '원',
      desc: '본인 외 기본공제 대상(배우자·부모·자녀 등, 연 소득 100만 원 이하) 1명당 150만 원을 소득에서 뺍니다. 연말정산에서 받은 인적공제는 5월 합산신고에서 중복 적용되지 않습니다.'
    });
    checklist.push({
      key: 'withheld', title: '원천징수 정산 (이미 낸 세금)',
      saving: sideWithheld,
      badge: '부업 원천징수 ' + fmtInt(sideWithheld) + '원',
      desc: sideWithheld > 0
        ? '부업 수입에서 미리 뗀 ' + fmtInt(sideWithheld) + '원은 기납부세액으로 차감됩니다. 이번 계산 결과는 ' + (balance < 0 ? fmtInt(-balance) + '원 환급' : balance > 0 ? fmtInt(balance) + '원 추가 납부' : '추가 납부·환급 없음') + '입니다.'
        : '부업 수입에서 원천징수된 세금이 없습니다. 원천징수를 뗀 수입(3.3%·8.8%)이 있다면 각 항목의 원천징수율을 확인하세요.'
    });
    checklist.push({ key: 'filing', title: '5월 종합소득세 신고', saving: 0, badge: filing.required ? '신고 대상' : '신고 의무 없음', desc: filing.reason });
    checklist.push({
      key: 'financial', title: '금융소득 (이자·배당) 2,000만 원 기준',
      saving: 0,
      badge: '연 2,000만 원 이하 분리과세',
      desc: '이자·배당 등 금융소득은 연 2,000만 원 이하이면 분리과세로 끝나고, 초과하면 그 금액을 종합소득에 합산해 누진세율(6~45%)로 다시 계산합니다. 이 계산기에는 금융소득 입력칸이 없으니 이자·배당이 연 2,000만 원을 넘는다면 홈택스에서 함께 확인하세요.'
    });
    if (jobType === 'salary') {
      checklist.push({
        key: 'health', title: '건강보험료 (보수 외 소득)',
        saving: 0,
        badge: sideIncome > RULES.healthSideIncomeLimit ? '추가 부과 가능' : '현재 기준 이하',
        desc: '직장가입자의 보수 외 소득(부업 소득) 합계가 연 2,000만 원을 초과하면 다음 해에 건강보험료가 추가 부과됩니다(건강보험법 시행령 제41조 — 종합소득세 신고 기준과 다릅니다). 현재 부업 소득금액 ' + fmtInt(sideIncome) + '원으로 건강보험료 기준 ' + (sideIncome > RULES.healthSideIncomeLimit ? '초과' : '이하') + '입니다. 2026·2027년 건강보험료율은 7.19% 동결, 장기요양보험료율은 2026년 0.9448%(건보료의 13.14%) → 2027년 1월분부터 0.9994%(13.90%)입니다.'
      });
    } else {
      checklist.push({
        key: 'health', title: '건강보험료 (지역가입자)',
        saving: 0,
        badge: '소득이 늘면 보험료↑',
        desc: '종합소득이 늘면 다음 해 지역가입 건강보험료·국민연금 보험료가 오를 수 있습니다. (일용근로자로 1개월 이상 계속 근무한 경우와 피부양자 요건은 별도 확인이 필요합니다.)'
      });
    }

    if (jobType === 'salary' && salaryPrepaid <= 0 && baseOnly) {
      warnings.push('본업 기납부세액은 ‘본업만의 결정세액’ ' + fmtInt(autoSalaryPrepaid) + '원으로 자동 계산했습니다. 연말정산 결과 납부세액을 알고 있으면 직접 입력하세요.');
    }
    if (jobType === 'daily' && salary > 0) warnings.push('일용근로소득은 합산하지 않으므로 총급여 입력값은 사용하지 않습니다.');
    if (hasStandard && !hasActual) { /* noop */ }

    // 과세 대상·신고 의무 판정 (소득 종류별 기준)
    var taxability = [];
    taxability.push({
      key: 'biz', label: '사업소득 (인적용역·제휴·애드센스·크몽·파이업 등)',
      status: bizIncome > 0 ? '과세 · 5월 합산 대상' : '해당 없음',
      tone: bizIncome > 0 ? 'required' : 'none',
      detail: bizIncome > 0
        ? '사업소득금액 ' + fmtInt(bizIncome) + '원 — 인적용역·제휴·애드센스·크몽·쇼핑몰 같은 사업소득은 금액과 무관하게(1원이라도) 5월 종합소득세 확정신고·합산 대상입니다.'
        : '사업소득 항목을 넣으면 금액과 무관하게(1원이라도) 5월 확정신고·합산 대상으로 판정됩니다.'
    });
    var otherStatus = '해당 없음', otherTone = 'none', otherDetail;
    if (otherIncome > 0) {
      if (otherIncome > RULES.otherIncome.separateTaxLimit) {
        otherStatus = '과세 · 종합합산 의무'; otherTone = 'required';
        otherDetail = '기타소득금액 ' + fmtInt(otherIncome) + '원이 연 300만 원을 초과해 종합합산 의무가 생깁니다.';
      } else {
        otherStatus = '분리과세 선택 가능'; otherTone = 'optional';
        otherDetail = '기타소득금액 ' + fmtInt(otherIncome) + '원은 연 300만 원 이하라 분리과세(원천징수 8.8%로 종결)를 선택할 수 있습니다. 종합합산하면 더 낼 수도, 돌려받을 수도 있습니다.';
      }
    } else if (otherRevenue > 0) {
      otherStatus = '비과세 (과세최저한)'; otherTone = 'none';
      otherDetail = '기타소득금액이 건별 5만 원 이하(수입 ' + fmtInt(otherRevenue) + '원)라 과세하지 않고 원천징수도 없습니다(소득세법 제84조).';
    } else {
      otherDetail = '기타소득은 건별 기타소득금액 5만 원 이하 비과세(과세최저한), 연 기타소득금액 300만 원(필요경비 60% 시 수입 750만 원) 이하 분리과세 선택, 초과 시 종합합산 의무입니다.';
    }
    taxability.push({ key: 'other', label: '기타소득', status: otherStatus, tone: otherTone, detail: otherDetail });
    taxability.push({
      key: 'financial', label: '금융소득 (이자·배당)',
      status: '연 2,000만 원 이하 분리과세 / 초과 시 종합과세', tone: 'none',
      detail: '이자·배당 등 금융소득은 연 2,000만 원 이하이면 15.4% 분리과세로 끝나고, 연 2,000만 원을 초과하면 종합소득에 합산해 종합과세(6~45%)됩니다. 이 계산기에는 금융소득 입력칸이 없습니다.'
    });
    taxability.push({
      key: 'daily', label: '일용근로소득',
      status: jobType === 'daily' ? '분리과세 (5월 합산 제외)' : '해당 없음', tone: 'none',
      detail: '일용근로소득은 금액과 무관하게 분리과세(소득세법 제14조 제3항 제2호)라 5월 종합소득세 합산에서 빠집니다. 일급 15만 원 공제 후 6%×55%(실효 2.7%)로 이미 원천징수됩니다.'
    });
    taxability.push({
      key: 'salary', label: '근로소득 (연말정산)',
      status: jobType === 'salary' ? '본업+부업 종합합산' : '해당 없음', tone: 'none',
      detail: '근로소득(연말정산)은 부업 소득과 종합합산해 다시 계산하고, 연말정산으로 낸 세액을 기납부세액으로 차감합니다.'
    });

    var bracket = combined.bracket;
    return {
      ok: true, errors: errors, warnings: warnings,
      jobType: jobType, dependents: dependents, salary: salary,
      labor: labor,
      items: itemRows,
      totals: {
        sideRevenue: sideRevenue, bizRevenue: bizRevenue, otherRevenue: otherRevenue,
        bizIncome: bizIncome, otherIncome: otherIncome, sideIncome: sideIncome,
        laborIncome: labor.income, totalIncome: combined.totalIncome,
        sideWithheld: sideWithheld
      },
      combined: combined, baseOnly: baseOnly,
      prepaid: { salaryAuto: autoSalaryPrepaid, salaryUsed: salaryPrepaidUsed, salaryManual: salaryPrepaid > 0, side: sideWithheld, total: prepaidTotal },
      balance: balance, isRefund: balance < 0, refundAmount: balance < 0 ? -balance : 0, dueAmount: balance > 0 ? balance : 0,
      bracket: bracket, marginalE5: marginalE5,
      filing: filing,
      taxability: taxability,
      expenseCompare: cmp,
      limits: { yellowLimit: yellowLimit, yellowBenefit: bizIncome > 0 ? benefitOf(yellowLimit) : 0, pensionRateE5: pensionRateE5, pensionMaxBenefit: pensionMaxBenefit },
      checklist: checklist
    };
  }

  /* ── 백업 ─────────────────────────────────────────────────── */
  function sanitizeState(s) {
    s = s && typeof s === 'object' ? s : {};
    return {
      jobType: s.jobType === 'salary' || s.jobType === 'none' ? s.jobType : 'daily',
      salary: Math.max(0, Math.floor(toNum(s.salary))),
      salaryPrepaid: Math.max(0, Math.floor(toNum(s.salaryPrepaid))),
      dependents: Math.max(0, Math.min(20, Math.floor(toNum(s.dependents)))),
      items: (Array.isArray(s.items) ? s.items : []).map(parseItem)
    };
  }
  function toBackup(state) {
    var c = sanitizeState(state);
    return {
      app: 'may-tax-check', v: 1, exportedAt: new Date().toISOString(),
      jobType: c.jobType, salary: c.salary, salaryPrepaid: c.salaryPrepaid, dependents: c.dependents,
      items: c.items.map(function (it) {
        return { id: it.id, name: it.name, type: it.type, revenue: it.revenue, withheldPct: it.withheldPct, industryId: it.industryId, expenseMode: it.expenseMode, customUnit: it.customUnit, customAmount: it.customAmount, customPct: it.customPct, standardRatePct: it.standardRatePct, majorExpense: it.majorExpense };
      })
    };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text == null ? '' : text)); }
    catch (e) { return { ok: false, error: 'JSON 파일을 읽지 못했습니다', state: null }; }
    if (!data || typeof data !== 'object' || data.app !== 'may-tax-check') {
      return { ok: false, error: '5월 종합소득세 계산기 백업 파일이 아닙니다', state: null };
    }
    return { ok: true, error: '', state: sanitizeState(data) };
  }

  /* 일반적인 예시 (일용근로소득 + 부업 3항목 · 기본 경비 0원) */
  function sampleState() {
    return {
      jobType: 'daily', salary: 0, salaryPrepaid: 0, dependents: 1,
      items: [
        { id: 'i1', name: '블로그·콘텐츠 인적용역', type: 'biz', revenue: 12000000, withheldPct: 3.3, industryId: 'content', expenseMode: 'zero', customUnit: 'won', customAmount: 0, customPct: 0, standardRatePct: 0, majorExpense: 0 },
        { id: 'i2', name: '제휴·전자책 판매', type: 'biz', revenue: 3000000, withheldPct: 3.3, industryId: 'etc', expenseMode: 'zero', customUnit: 'won', customAmount: 0, customPct: 0, standardRatePct: 0, majorExpense: 0 },
        { id: 'i3', name: '기타소득(강연·원고)', type: 'other', revenue: 1000000, withheldPct: 8.8, industryId: 'etc', expenseMode: 'zero', customUnit: 'won', customAmount: 0, customPct: 0, standardRatePct: 0, majorExpense: 0 }
      ]
    };
  }

  /* ── 표시 도우미 ─────────────────────────────────────────── */
  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }
  function fmtKrw(n) { return fmtInt(n) + '원'; }
  function fmtSignedKrw(n) { var v = Math.round(Number(n) || 0); return (v > 0 ? '+' : '') + fmtInt(v) + '원'; }

  var api = {
    RULES: RULES, INDUSTRIES: INDUSTRIES,
    toNum: toNum, toInt: toInt, floorTo: floorTo, pctToE5: pctToE5,
    mulDivFloor: mulDivFloor, mulDivRound: mulDivRound,
    industryOf: industryOf, defaultWithheldPct: defaultWithheldPct,
    earnedDeductionAmount: earnedDeductionAmount, laborIncomeOf: laborIncomeOf,
    employeeSocialInsurance: employeeSocialInsurance,
    parseItem: parseItem, expenseOf: expenseOf, withheldOf: withheldOf, expenseCompare: expenseCompare,
    applyBrackets: applyBrackets, laborTaxCredit: laborTaxCredit, taxOn: taxOn,
    computeAll: computeAll,
    sanitizeState: sanitizeState, toBackup: toBackup, parseBackup: parseBackup, sampleState: sampleState,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.MayTax = api;
})(typeof window !== 'undefined' ? window : globalThis);
