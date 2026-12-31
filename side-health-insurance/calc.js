/*!
 * calc.js — 부업 건보료·연 2,000만 원 소득월액 계산기 (82호 /side-health-insurance/)
 *   1) calc(input): 직장가입자(보수 외 소득 2,000만 원 초과분) / 지역가입자 / 일용직 본업 모드로
 *      월 소득월액보험료(건강보험료 + 장기요양보험료)와 연간 부담 계산
 *   2) incomeParts(input): 부업 수입 → 소득금액(단순경비율 64.1%·초과 49.7%) · 이자·배당(1,000만 원 초과 시 전액) ·
 *      임대·기타(100%) · 연금·다른 근로(50%) 합산
 *   3) compareYears(input): 같은 조건 2026년 vs 2027년 비교
 *   4) platformCompare(input): '월 80만 원 넘으면 회사 통보?' — 노무제공자(배달·대리·퀵) 고용보험 vs 3.3% 사업소득 비교
 *   5) gridRows(year): 보수 외 소득 구간별 월·연간 소득월액보험료 표
 *   6) toBackup / parseBackup / sampleState
 * 2026-12-31 기준.
 *
 * 근거 (2026-12-31 확인)
 *  · 국민건강보험법 제71조·제76조, 시행규칙 제44조
 *      - 직장가입자 보수 외 소득(연간)이 2,000만 원을 초과하면 그 초과분을 12개월로 나눈 소득월액에
 *        보험료율을 곱한 소득월액보험료를 매월 보수월액보험료에 더해 가입자 본인이 전액 부담
 *      - 보수 외 소득 반영: 사업·임대·기타·이자배당 100%, 근로(주된 직장 제외)·연금 50%
 *      - 이자·배당은 합계 연 1,000만 원 이하이면 반영하지 않고, 1,000만 원을 넘으면 전액 반영
 *      - 지역가입자: 소득월액(연 소득 ÷ 12, 근로·연금 50%, 사업·기타·이자배당 100%) × 보험료율,
 *        소득월액 28만 원 이하는 월 하한 보험료 20,160원 (재산분은 이 계산기에서 제외)
 *  · 건강보험료율 7.19% — 2026년 고시, 2027년 동결(건강보험정책심의위원회 2026.9.8)
 *  · 장기요양보험료율(소득 대비) — 2026년 0.9448%(건강보험료의 13.14%), 2027년 0.9994%(건강보험료의 13.90%)
 *      노인장기요양보험법 시행령 제4조, 장기요양위원회 2026.10.30 의결
 *  · 월 보험료 상한 4,591,740원·하한 20,160원 — 「월별 건강보험료액의 상한과 하한에 관한 고시」
 *      (보건복지부고시 제2025-222호, 2026.1.1 시행) → 2027년 4,715,790원·하한 20,160원
 *      (보건복지부고시 제2026-280호, 2026-12-28, 2027년 1월분부터)
 *  · 단순경비율 — 국세청 고시 제2026-14호(2025년 귀속): 940306 1인미디어콘텐츠창작자와
 *      940909 컴퓨터프로그래머(쿠팡파트너스·크몽·파이업 등 인적용역에 주로 쓰는 업종) 기본 64.1%·초과 49.7%, 기준 수입 4,000만 원
 *  · 노무제공자 고용보험 — 고용보험법(2023.7.1 시행): 월 평균보수 80만 원 미만은 적용 제외,
 *      보험료율 1.6%(노무제공자 0.8% + 이용사업자 0.8%, 고용산재보험료징수법 시행령 제56조의6④, 2027년에도 그대로)
 *  · 사업소득 원천징수 — 2026년까지 지급분 3.3%(소득세 3% + 개인지방소득세 0.3%),
 *      2027년 1월 1일 지급분부터 인적용역 사업소득 2.2%(소득세 2% + 개인지방소득세 0.2%, 법률 제22151호), 5월 종합소득세 신고
 *
 * 금액 원칙 — 원 단위 정수로만 계산합니다.
 *  · 건강보험료 = 반올림(연간 초과분 ÷ 12 × 7.19%) = 반올림(초과분 × 719 ÷ 120,000) (정수 반올림)
 *  · 장기요양보험료 = 반올림(건강보험료 × 13.14% 또는 13.90%)
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-28',
    threshold: 20000000,          // 직장가입자 보수 외 소득 기준
    finIncludeThreshold: 10000000, // 이자·배당 합계 반영 기준(초과 시 전액)
    incomeFloorMonthly: 280000,   // 지역가입자 소득월액 하한 기준
    premiumMin: 20160,            // 월 보험료 하한
    premiumMax: 4591740,          // 월 보험료 상한 (2026년) — 연도별 값은 years[].premiumMax
    healthPctBp: 719,             // 건강보험료율 7.19% (100분의 1% 단위: 719 = 7.19%)
    simpleExpense: { threshold: 40000000, basic: 641, excess: 497, unit: 1000, eligibilityThreshold: 36000000 }, // 64.1% / 49.7% · 작년 수입 3,600만 미만 기준
    platform: { monthlyThreshold: 800000, workerBp: 80, employerBp: 80 },        // 0.8% + 0.8% = 1.6% (시행령 제56조의6④, 2027년에도 그대로)
    withheldBizBp: 330,           // 3.3% = 330/10000 (2026년까지 지급분)
    years: {
      '2026': {
        year: 2026, label: '2026년', short: '2026',
        healthPct: 7.19, ltcRatioBp: 1314, ltcRatioPct: 13.14, ltcRatePct: 0.9448,
        premiumMax: 4591740, withheldBizBp: 330,
        note: '건강보험료율 7.19% · 장기요양 0.9448%(건강보험료의 13.14%) · 월 상한 4,591,740원 · 사업소득 원천징수 3.3%'
      },
      '2027': {
        year: 2027, label: '2027년', short: '2027',
        healthPct: 7.19, ltcRatioBp: 1390, ltcRatioPct: 13.90, ltcRatePct: 0.9994,
        premiumMax: 4715790, withheldBizBp: 220,
        note: '건강보험료율 7.19% 동결 · 장기요양 0.9994%(건강보험료의 13.90%, 대통령령 제37003호) · 월 상한 4,715,790원(보건복지부고시 제2026-280호) · 인적용역 원천징수 2.2%'
      }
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
    if (n > 1e12) n = 1e12;
    return n;
  }
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  /* 0 이상 정수 나눗셈 반올림(half-up): 반올림(num ÷ den) */
  function roundDiv(num, den) {
    if (!(den > 0) || !(num > 0)) return 0;
    return Math.floor((num * 2 + den) / (2 * den));
  }
  function yearKeyOf(v) {
    return String(toInt(v)) === '2026' ? '2026' : '2027';
  }
  function modeOf(v) {
    return v === 'regional' || v === 'daily' ? v : 'employee';
  }
  /* 경비 방식 — zero(기본: 경비 0원) | custom(직접 입력: 금액 원/경비율 %) | simple(단순경비율) | standard(기준경비율).
     예전 저장값 호환: rate → simple, direct(소득금액 직접 입력)는 그대로 direct로 계산합니다. */
  function expenseModeOf(v) {
    if (v === 'custom') return 'custom';
    if (v === 'standard') return 'standard';
    if (v === 'simple' || v === 'rate') return 'simple';
    if (v === 'direct') return 'direct';
    return 'zero';
  }
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }

  /* ── 1. 부업 수입 → 소득금액 (단순경비율) ─────────────────── */
  function businessIncomeOf(revenue) {
    var rev = nonNegInt(revenue);
    var E = RULES.simpleExpense;
    var base = Math.min(rev, E.threshold);
    var over = Math.max(0, rev - E.threshold);
    var baseIncome = Math.floor(base * (E.unit - E.basic) / E.unit);   // 35.9%
    var overIncome = Math.floor(over * (E.unit - E.excess) / E.unit);  // 50.3%
    return baseIncome + overIncome;
  }

  /* ── 2. 보수 외 소득 구성 ────────────────────────────────── */
  function incomeParts(input) {
    var o = input || {};
    var expMode = expenseModeOf(o.expenseMode);
    var revenue = nonNegInt(o.sideRevenue);
    var direct = nonNegInt(o.sideIncome);
    var E = RULES.simpleExpense;
    var expense = 0, biz = 0, stdPct = 0, major = 0, pctVal = 0;
    if (expMode === 'direct') {
      biz = direct;
      expense = Math.max(0, revenue - biz);
    } else if (expMode === 'zero') {
      biz = revenue;
      expense = 0;
    } else if (expMode === 'custom') {
      if (o.customUnit === 'pct') {
        pctVal = Math.max(0, Math.min(100, toNum(o.expensePct)));
        expense = Math.min(revenue, Math.floor(revenue * pctVal / 100));
      } else {
        expense = Math.min(revenue, nonNegInt(o.expenseAmount));
      }
      biz = revenue - expense;
    } else if (expMode === 'standard') {
      stdPct = Math.max(0, Math.min(100, toNum(o.standardRatePct)));
      major = nonNegInt(o.majorExpense);
      expense = Math.min(revenue, major + Math.floor(revenue * stdPct / 100));
      biz = revenue - expense;
    } else {
      biz = businessIncomeOf(revenue);
      expense = Math.max(0, revenue - biz);
    }
    var expenseNote, expenseTag;
    if (expMode === 'zero') { expenseTag = '직접 입력 · 번 돈 그대로'; expenseNote = '0원 (' + expenseTag + ')'; }
    else if (expMode === 'direct') { expenseTag = '소득금액 직접 입력'; expenseNote = expenseTag; }
    else if (expMode === 'custom') {
      if (o.customUnit === 'pct') {
        var pctT = (Math.round(pctVal * 100) / 100) + '%';
        expenseTag = pctT + ' · 직접 입력';
        expenseNote = pctT + ' · ' + fmtInt(expense) + '원 (직접 입력)';
      } else {
        expenseTag = '직접 입력';
        expenseNote = fmtInt(expense) + '원 (직접 입력)';
      }
    } else if (expMode === 'standard') {
      expenseTag = '기준경비율 ' + (Math.round(stdPct * 100) / 100) + '%' + (major > 0 ? ' + 주요경비 ' + fmtInt(major) + '원' : '') + ' · 작년 3,600만 이상';
      expenseNote = expenseTag;
    } else {
      var eff = revenue > 0 ? Math.round((expense / revenue) * 1000) / 10 : 0;
      expenseTag = '단순경비율 ' + eff + '% · 작년 3,600만 미만 조건';
      expenseNote = expenseTag;
    }
    var fin = nonNegInt(o.interestDividend);
    var finIncluded = fin > RULES.finIncludeThreshold ? fin : 0;
    var rent = nonNegInt(o.rentEtc);
    var pen = nonNegInt(o.pensionOther);
    var penHalf = Math.floor(pen * 50 / 100);
    var external = biz + finIncluded + rent + penHalf;
    return {
      expenseMode: expMode, revenue: revenue, directSideIncome: direct,
      expense: expense, expenseNote: expenseNote, expenseTag: expenseTag, over36M: revenue > E.eligibilityThreshold,
      customUnit: o.customUnit === 'pct' ? 'pct' : 'won',
      businessIncome: biz,
      finance: fin, financeIncluded: finIncluded, financeExcluded: fin > 0 && finIncluded === 0,
      rentEtc: rent, pensionOther: pen, pensionHalf: penHalf,
      external: external
    };
  }

  /* ── 3. 보험료 계산 ──────────────────────────────────────── */
  function calc(input) {
    var o = input || {};
    var year = yearKeyOf(o.year);
    var Y = RULES.years[year];
    var mode = modeOf(o.mode);
    var parts = incomeParts(o);
    var errors = [];
    if (isBlank(o.sideRevenue) && isBlank(o.sideIncome) && isBlank(o.interestDividend)
        && isBlank(o.rentEtc) && isBlank(o.pensionOther)) {
      errors.push('부업 수입(연)이나 이자·배당 등 소득을 하나 이상 입력하세요');
    }

    var external = parts.external;
    var threshold = RULES.threshold;
    var over = Math.max(0, external - threshold);
    var room = Math.max(0, threshold - external);

    var res = {
      ok: false, errors: errors,
      year: year, mode: mode, parts: parts,
      threshold: threshold, external: external, over: over, room: room, isOver: over > 0,
      healthPct: Y.healthPct, ltcRatioPct: Y.ltcRatioPct, ltcRatePct: Y.ltcRatePct,
      base: 0, monthlyIncome: 0, health: 0, ltc: 0, monthly: 0, annual: 0,
      capped: false, floored: false, charged: false
    };

    if (mode === 'regional') {
      /* 지역가입자: 소득월액 = 연 소득 ÷ 12, 28만 원 이하면 월 하한 20,160원 */
      res.base = external;
      var monthlyRaw = external / 12;
      res.monthlyIncome = Math.floor(monthlyRaw);
      var rHealth, rFloored = false, rCapped = false;
      if (external <= RULES.incomeFloorMonthly * 12) {
        rFloored = true;
        rHealth = RULES.premiumMin;
      } else {
        rHealth = roundDiv(external * RULES.healthPctBp, 12 * 10000);
      }
      if (rHealth < RULES.premiumMin) rHealth = RULES.premiumMin;   // 월 하한 보험료 20,160원
      if (rHealth > Y.premiumMax) { rHealth = Y.premiumMax; rCapped = true; }
      var rLtc = roundDiv(rHealth * Y.ltcRatioBp, 10000);
      res.health = rHealth;
      res.ltc = rLtc;
      res.monthly = rHealth + rLtc;
      res.annual = res.monthly * 12;
      res.capped = rCapped;
      res.floored = rFloored;
      res.charged = true;
    } else {
      /* 직장가입자(일용직 본업 포함): 보수 외 소득 2,000만 원 초과분만 */
      res.base = over;
      res.monthlyIncome = Math.floor(over / 12);
      var eHealth = 0, eLtc = 0, eCapped = false;
      if (over > 0) {
        eHealth = roundDiv(over * RULES.healthPctBp, 12 * 10000);
        if (eHealth > Y.premiumMax) { eHealth = Y.premiumMax; eCapped = true; }
        eLtc = roundDiv(eHealth * Y.ltcRatioBp, 10000);
      }
      res.health = eHealth;
      res.ltc = eLtc;
      res.monthly = eHealth + eLtc;
      res.annual = res.monthly * 12;
      res.capped = eCapped;
      res.charged = over > 0;
    }

    res.ok = errors.length === 0;
    return res;
  }

  /* ── 4. 2026 vs 2027 ─────────────────────────────────────── */
  function compareYears(input) {
    var a = calc(Object.assign({}, input, { year: '2026' }));
    var b = calc(Object.assign({}, input, { year: '2027' }));
    return {
      y2026: a, y2027: b,
      deltaMonthly: b.monthly - a.monthly,
      deltaAnnual: b.annual - a.annual
    };
  }

  /* ── 5. 월 80만 원 — 노무제공자 고용보험 vs 3.3% 사업소득 ─── */
  function platformCompare(input) {
    var o = input || {};
    var blank = isBlank(o.monthlySide);
    var monthly = nonNegInt(o.monthlySide);
    var threshold = RULES.platform.monthlyThreshold;
    var applied = !blank && monthly >= threshold;
    var workerPremium = applied ? Math.floor(monthly * RULES.platform.workerBp / 10000) : 0;
    var employerPremium = applied ? Math.floor(monthly * RULES.platform.employerBp / 10000) : 0;
    var yKey = yearKeyOf(o.year);
    var wBp = RULES.years[yKey].withheldBizBp;
    var withheld = blank ? 0 : Math.floor(monthly * wBp / 10000);
    return {
      ok: !blank,
      year: yKey,
      withheldBp: wBp,
      monthly: monthly,
      blank: blank,
      threshold: threshold,
      applied: applied,
      shortfall: Math.max(0, threshold - monthly),
      workerPremium: workerPremium,
      employerPremium: employerPremium,
      platformPremium: workerPremium + employerPremium,
      withheld: withheld,
      netBiz: Math.max(0, monthly - withheld)
    };
  }

  /* ── 6. 구간별 표 ────────────────────────────────────────── */
  function gridRows(year) {
    var key = yearKeyOf(year);
    var list = [21000000, 25000000, 30000000, 40000000, 50000000, 100000000];
    return list.map(function (income) {
      var r = calc({
        year: key, mode: 'employee', expenseMode: 'direct',
        sideRevenue: '', sideIncome: String(income),
        interestDividend: '', rentEtc: '', pensionOther: ''
      });
      return {
        income: income, over: r.over, monthlyIncome: r.monthlyIncome,
        health: r.health, ltc: r.ltc, monthly: r.monthly, annual: r.annual
      };
    });
  }

  /* ── 7. 저장·백업 ────────────────────────────────────────── */
  function blankCalc() {
    return {
      mode: 'employee', year: '2027', expenseMode: 'zero',
      customUnit: 'won', expenseAmount: '', expensePct: '', standardRatePct: '', majorExpense: '',
      sideRevenue: '', sideIncome: '', interestDividend: '', rentEtc: '', pensionOther: '',
      monthlySide: ''
    };
  }
  function sampleState() {
    return {
      v: 1,
      calc: {
        mode: 'employee', year: '2027', expenseMode: 'simple',
        customUnit: 'won', expenseAmount: '', expensePct: '', standardRatePct: '', majorExpense: '',
        sideRevenue: '40000000', sideIncome: '', interestDividend: '12000000',
        rentEtc: '', pensionOther: '', monthlySide: '3000000'
      },
      savedAt: 0
    };
  }
  function decStr(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9.]/g, '');
    var i = s.indexOf('.');
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }
  function sanitizeCalc(src) {
    var s = src && typeof src === 'object' ? src : {};
    var out = blankCalc();
    out.mode = modeOf(s.mode);
    out.year = yearKeyOf(s.year);
    out.expenseMode = expenseModeOf(s.expenseMode);
    out.sideRevenue = digits(s.sideRevenue, 12);
    out.sideIncome = digits(s.sideIncome, 12);
    out.interestDividend = digits(s.interestDividend, 12);
    out.rentEtc = digits(s.rentEtc, 12);
    out.pensionOther = digits(s.pensionOther, 12);
    out.monthlySide = digits(s.monthlySide, 12);
    out.customUnit = s.customUnit === 'pct' ? 'pct' : 'won';
    out.expenseAmount = digits(s.expenseAmount, 12);
    out.expensePct = decStr(s.expensePct, 6);
    out.standardRatePct = decStr(s.standardRatePct, 6);
    out.majorExpense = digits(s.majorExpense, 12);
    if (s.expenseMode === 'direct') {
      /* 예전 '소득금액 직접 입력' 저장값 → 직접 입력(경비 금액 = 수입 − 소득금액)으로 변환 */
      out.expenseMode = 'custom';
      out.customUnit = 'won';
      out.expenseAmount = String(Math.max(0, toInt(out.sideRevenue) - toInt(out.sideIncome)));
    }
    return out;
  }
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    return {
      mode: modeOf(c.mode), year: yearKeyOf(c.year), expenseMode: expenseModeOf(c.expenseMode),
      customUnit: c.customUnit === 'pct' ? 'pct' : 'won',
      expenseAmount: c.expenseAmount, expensePct: c.expensePct,
      standardRatePct: c.standardRatePct, majorExpense: c.majorExpense,
      sideRevenue: c.sideRevenue, sideIncome: c.sideIncome,
      interestDividend: c.interestDividend, rentEtc: c.rentEtc, pensionOther: c.pensionOther,
      monthlySide: c.monthlySide
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return {
      app: 'side-health-insurance', v: 1,
      calc: sanitizeCalc(st.calc),
      savedAt: st.savedAt || 0
    };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'side-health-insurance') {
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
  function fmtManwon(n) {
    var v = Math.round(Number(n) || 0);
    return (v / 10000) + '만 원';
  }

  var api = {
    RULES: RULES,
    toInt: toInt, nonNegInt: nonNegInt, roundDiv: roundDiv,
    yearKeyOf: yearKeyOf, modeOf: modeOf, expenseModeOf: expenseModeOf,
    toNum: toNum,
    businessIncomeOf: businessIncomeOf, incomeParts: incomeParts,
    calc: calc, compareYears: compareYears, platformCompare: platformCompare, gridRows: gridRows,
    blankCalc: blankCalc, sampleState: sampleState, sanitizeCalc: sanitizeCalc,
    toInput: toInput, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtManwon: fmtManwon
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SideHealth = api;
})(typeof window !== 'undefined' ? window : globalThis);
