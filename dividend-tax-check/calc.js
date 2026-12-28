/*!
 * calc.js — 금융소득종합과세 2,000만 원·배당 세금 계산기 (83호 /dividend-tax-check/)
 *   1) calc(input): 국내 배당 + 해외 배당 + 예적금 이자 합계가 2,000만 원을 넘는지,
 *      15.4% 원천징수와 금융소득종합과세(비교과세) 산출세액을 간이 비교
 *   2) bracketTax / bracketOf: 종합소득세 기본세율 8구간
 *   3) healthSignal(input): 건강보험 피부양자 탈락 · 소득월액보험료 위험 신호
 *   4) toBackup / parseBackup / sampleState
 * 2026-12-28 기준 (2027년 귀속에도 같은 기준·세율).
 *
 * 근거 (2026-12-28 확인)
 *  · 소득세법 제14조 제3항 제6호 — 이자·배당 등 금융소득 합계가 연 2,000만 원을 넘으면
 *      그 소득을 다른 종합소득과 합산해 과세(금융소득종합과세)
 *  · 소득세법 제129조 제1항 — 이자·배당 원천징수세율 14% + 개인지방소득세 1.4%(지방세법 제103조의13)
 *      = 15.4%
 *  · 소득세법 제62조 — 비교과세:
 *      ① (2,000만 원 초과분 + 다른 종합소득금액 − 종합소득공제) × 기본세율 + 2,000만 원 × 14%
 *      ② 이자·배당 전액 × 14% + (다른 종합소득금액 − 종합소득공제) × 기본세율
 *      → ①·② 중 큰 금액. 2,000만 원 이하이면 ② 금액(원천징수로 종결)
 *  · 소득세법 제55조 — 기본세율 8구간 (1,400만·5,000만·8,800만·1억 5,000만·3억·5억·10억)
 *  · 소득세법 제47조 — 근로소득공제(한도 2,000만 원)
 *  · 국세청 고시 — 미국 배당 원천징수 15%(한·미 조세조약 제12조)를 가정하고,
 *      국내에서는 15.4%와의 차액 0.4%를 추가 부담하는 것으로 모의 계산
 *  · 국민건강보험법 시행규칙 별표 1의2 — 피부양자 소득 요건: 연 소득 합계 2,000만 원 이하,
 *      재산세 과세표준 5.4억 원 초과 9억 원 이하 구간은 소득 1,000만 원 이하
 *  · 국민건강보험법 시행규칙 제44조 — 직장가입자 보수 외 소득: 이자·배당은 합계 1,000만 원을
 *      넘으면 전액 합산, 연 2,000만 원 초과분에 소득월액보험료
 *
 * 간이 가정 (화면 고지와 동일)
 *  · 다른 종합소득은 근로소득공제(근로소득)와 기본공제 1인(150만 원)만 반영합니다
 *      (국민연금·건강보험료 공제, 특별소득공제·세액공제, 자녀세액공제 제외).
 *  · 국내 법인 배당의 배당가산·배당세액공제, 고배당기업 배당 분리과세, ISA·비과세종합저축 등
 *      비과세·분리과세 소득은 반영하지 않습니다.
 *  · 원 단위 반올림으로 실제 신고·납부액과 몇 원 차이가 날 수 있습니다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-28',
    year: 2027,
    finThreshold: 20000000,     // 금융소득종합과세 기준
    finIncludeThreshold: 10000000, // 보수 외 소득에 이자·배당을 합산하는 기준
    dependentLimit: 20000000,   // 피부양자 소득 요건
    dependentTightLimit: 10000000, // 재산 5.4억 초과~9억 이하 구간의 소득 기준
    dependentProperty: 540000000,
    dependentPropertyMax: 900000000,
    withholdingPct: 15.4,       // 소득세 14% + 지방소득세 1.4%
    incomeTaxPct: 14,
    localRatePct: 10,           // 개인지방소득세 = 소득세의 10%
    usWithholdingPct: 15,       // 미국 배당 원천징수 가정
    basicDeduction: 1500000,    // 기본공제 1인
    /* 종합소득세 기본세율 8구간 — 소득세법 제55조 */
    brackets: [
      { upTo: 14000000, ratePct: 6, progressive: 0, label: '1,400만 원 이하', rateText: '6%' },
      { upTo: 50000000, ratePct: 15, progressive: 1260000, label: '1,400만~5,000만 원', rateText: '15%' },
      { upTo: 88000000, ratePct: 24, progressive: 5760000, label: '5,000만~8,800만 원', rateText: '24%' },
      { upTo: 150000000, ratePct: 35, progressive: 15440000, label: '8,800만~1억 5,000만 원', rateText: '35%' },
      { upTo: 300000000, ratePct: 38, progressive: 19940000, label: '1억 5,000만~3억 원', rateText: '38%' },
      { upTo: 500000000, ratePct: 40, progressive: 25940000, label: '3억~5억 원', rateText: '40%' },
      { upTo: 1000000000, ratePct: 42, progressive: 35940000, label: '5억~10억 원', rateText: '42%' },
      { upTo: Infinity, ratePct: 45, progressive: 65940000, label: '10억 원 초과', rateText: '45%' }
    ],
    /* 근로소득공제 — 소득세법 제47조 (한도 2,000만 원) */
    earnedDeduction: {
      cap: 20000000,
      tiers: [
        { upTo: 5000000, rate: 0.70, base: 0, from: 0 },
        { upTo: 15000000, rate: 0.40, base: 3500000, from: 5000000 },
        { upTo: 45000000, rate: 0.15, base: 7500000, from: 15000000 },
        { upTo: 100000000, rate: 0.05, base: 12000000, from: 45000000 },
        { upTo: Infinity, rate: 0.02, base: 14750000, from: 100000000 }
      ]
    },
    /* 고배당기업 배당 분리과세(2026.1.1 지급분~2028년 한시) — 안내용 */
    highDividend: [
      { upTo: 20000000, rateText: '14%' },
      { upTo: 300000000, rateText: '20%' },
      { upTo: 5000000000, rateText: '25%' },
      { upTo: Infinity, rateText: '30%' }
    ],
    otherTypes: {
      none: '다른 종합소득 없음',
      earned: '근로소득 (연 총급여)',
      business: '사업소득 (연 소득금액)'
    },
    healthStatuses: {
      dependent: '피부양자',
      employee: '직장가입자',
      regional: '지역가입자'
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
  function nonNegInt(v) {
    var n = toInt(v);
    if (n < 0) return 0;
    if (n > 1e12) n = 1e12;
    return n;
  }
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function roundDiv(num, den) {
    if (!(den > 0) || !(num > 0)) return 0;
    return Math.floor((num * 2 + den) / (2 * den));
  }
  function otherTypeOf(v) {
    return (v === 'earned' || v === 'business') ? v : 'none';
  }
  function healthStatusOf(v) {
    return (v === 'employee' || v === 'regional') ? v : 'dependent';
  }
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }

  /* ── 1. 세율 도구 ────────────────────────────────────────── */
  function earnedDeductionOf(gross) {
    var g = Math.max(0, nonNegInt(gross));
    if (g <= 0) return 0;
    for (var i = 0; i < RULES.earnedDeduction.tiers.length; i++) {
      var t = RULES.earnedDeduction.tiers[i];
      if (g <= t.upTo) {
        return Math.min(RULES.earnedDeduction.cap, Math.floor(t.base + (g - t.from) * t.rate));
      }
    }
    return RULES.earnedDeduction.cap;
  }
  function bracketOf(base) {
    var b = Math.max(0, base);
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (b <= RULES.brackets[i].upTo) return RULES.brackets[i];
    }
    return RULES.brackets[RULES.brackets.length - 1];
  }
  function bracketTax(base) {
    var b = Math.max(0, base);
    if (b <= 0) return 0;
    var row = bracketOf(b);
    var num = b * row.ratePct - row.progressive * 100;   // 100 × 산출세액
    if (num <= 0) return 0;
    return Math.floor((2 * num + 100) / 200);           // 반올림(num ÷ 100)
  }

  /* ── 2. 다른 종합소득 정리 (근로 / 사업) ──────────────────── */
  function otherIncomeInfo(typeRaw, amountRaw) {
    var type = otherTypeOf(typeRaw);
    var amount = nonNegInt(amountRaw);
    var earnedDed = 0;
    var incomeAmount = 0;
    if (type === 'earned') {
      earnedDed = earnedDeductionOf(amount);
      incomeAmount = Math.max(0, amount - earnedDed);
    } else if (type === 'business') {
      incomeAmount = amount;
    }
    var deduction = type === 'none' ? 0 : RULES.basicDeduction;
    var taxable = Math.max(0, incomeAmount - deduction);
    return {
      type: type, typeLabel: RULES.otherTypes[type], amount: amount,
      earnedDeduction: earnedDed, incomeAmount: incomeAmount,
      deduction: deduction, taxable: taxable
    };
  }

  /* ── 3. 비교과세 (소득세법 제62조) ────────────────────────── */
  function assess(otherIncome, otherDeduction, financial) {
    var otherTaxable = Math.max(0, otherIncome - otherDeduction);
    var taxOther = bracketTax(otherTaxable);
    var over = Math.max(0, financial - RULES.finThreshold);
    var finBasic = roundDiv(financial * RULES.incomeTaxPct, 100);
    var tax2 = finBasic + taxOther;                      // ② 금융소득 전액 × 14% + 다른 소득세
    var res = {
      otherTaxable: otherTaxable, taxOther: taxOther, over: over,
      tax1: 0, tax2: tax2, finBasic: finBasic,
      national: tax2, method: over > 0 ? 'separate' : 'withheld',
      base1: 0, bracket: bracketOf(otherTaxable)
    };
    if (over > 0) {
      var base1 = Math.max(0, otherIncome + over - otherDeduction);
      var tax1 = bracketTax(base1) + roundDiv(RULES.finThreshold * RULES.incomeTaxPct, 100);
      res.base1 = base1;
      res.tax1 = tax1;
      res.national = Math.max(tax1, tax2);
      res.method = tax1 >= tax2 ? 'combined' : 'separate';
      res.bracket = bracketOf(base1);
    }
    return res;
  }

  /* ── 4. 건강보험 위험 신호 ───────────────────────────────── */
  function healthSignal(total, statusRaw) {
    var status = healthStatusOf(statusRaw);
    var totalLimit = RULES.dependentLimit;
    var tightLimit = RULES.dependentTightLimit;
    var res = {
      status: status, statusLabel: RULES.healthStatuses[status],
      total: total, limit: totalLimit, tightLimit: tightLimit,
      over: Math.max(0, total - totalLimit), room: Math.max(0, totalLimit - total),
      overTight: Math.max(0, total - tightLimit), roomTight: Math.max(0, tightLimit - total),
      level: 'safe', code: 'safe'
    };
    if (status === 'dependent') {
      if (total > totalLimit) { res.level = 'danger'; res.code = 'dependent-over'; }
      else if (total > tightLimit) { res.level = 'caution'; res.code = 'dependent-tight'; }
      else { res.level = 'safe'; res.code = 'dependent-safe'; }
    } else if (status === 'employee') {
      if (total > totalLimit) { res.level = 'danger'; res.code = 'employee-over'; }
      else if (total > tightLimit) { res.level = 'caution'; res.code = 'employee-included'; }
      else { res.level = 'safe'; res.code = 'employee-safe'; }
    } else {
      if (total > tightLimit) { res.level = 'caution'; res.code = 'regional-included'; }
      else { res.level = 'safe'; res.code = 'regional-safe'; }
    }
    return res;
  }

  /* ── 5. 메인 계산 ────────────────────────────────────────── */
  function calc(input) {
    var o = input || {};
    var domestic = nonNegInt(o.domestic);
    var foreign = nonNegInt(o.foreign);
    var interest = nonNegInt(o.interest);
    var total = domestic + foreign + interest;
    var other = otherIncomeInfo(o.otherType, o.otherAmount);
    var errors = [];
    if (isBlank(o.domestic) && isBlank(o.foreign) && isBlank(o.interest)) {
      errors.push('국내 배당·해외 배당·예적금 이자 중 하나 이상 입력하세요');
    }

    var a = assess(other.incomeAmount, other.deduction, total);
    var aNoFin = assess(other.incomeAmount, other.deduction, 0);

    /* 원천징수 */
    var wDomestic = roundDiv(domestic * 154, 1000);       // 15.4%
    var wInterest = roundDiv(interest * 154, 1000);       // 15.4%
    var wForeignUs = roundDiv(foreign * RULES.usWithholdingPct, 100);  // 15% 미국
    var wForeignKr = roundDiv(foreign * 4, 1000);         // 차액 0.4%
    var withheldTotal = wDomestic + wInterest + wForeignUs + wForeignKr;

    /* 지방소득세 포함 부담 */
    var withLocal = roundDiv(a.national * (100 + RULES.localRatePct), 100);
    var withoutLocal = roundDiv(aNoFin.national * (100 + RULES.localRatePct), 100);
    var burden = Math.max(0, withLocal - withoutLocal);
    var delta = burden - withheldTotal;                    // + 추가 납부 / − 환급
    var extra = Math.max(0, delta);
    var refund = Math.max(0, -delta);

    /* 한계세율 — 금융소득이 1원 더 늘 때 붙는 세율(지방세 포함)
     *   · 비교과세 ① 합산 과세(초과분을 다른 종합소득에 얹음): 다음 1원이 속하는 구간세율 × 1.1
     *     (예: 과세표준 5,375만 원 → 5,000만~8,800만 원 구간 24% → 26.4%)
     *   · 비합산(2,000만 원 이하 원천징수 또는 비교과세 ② 분리 14%): 14% × 1.1 = 15.4%
     *   · 비교과세는 ①·② 중 큰 금액이므로, 합산 구간세율이 14%보다 낮아 ②가 더 큰 경우는 15.4% */
    var marginalRate = 0;
    var marginalBracket = null;
    if (total > 0) {
      var nextBracket = (a.method === 'combined') ? bracketOf(a.base1 + 1) : null;
      if (nextBracket && nextBracket.ratePct > RULES.incomeTaxPct) {
        marginalBracket = nextBracket;
        marginalRate = nextBracket.ratePct * (100 + RULES.localRatePct) / 100;
      } else {
        marginalRate = RULES.incomeTaxPct * (100 + RULES.localRatePct) / 100;
      }
    }

    var health = healthSignal(total, o.healthStatus);
    var over = Math.max(0, total - RULES.finThreshold);
    var room = Math.max(0, RULES.finThreshold - total);
    var res = {
      ok: errors.length === 0, errors: errors,
      year: RULES.year,
      parts: {
        domestic: domestic, foreign: foreign, interest: interest, total: total,
        over: over, room: room, comprehensive: total > RULES.finThreshold
      },
      other: other,
      assess: a,
      noFin: aNoFin,
      threshold: RULES.finThreshold,
      over: over, room: room, comprehensive: total > RULES.finThreshold,
      withheld: {
        domestic: wDomestic, interest: wInterest, foreignUs: wForeignUs, foreignKr: wForeignKr,
        total: withheldTotal
      },
      withheldTotal: withheldTotal,
      burden: burden,
      delta: delta, extra: extra, refund: refund,
      effectiveRate: total > 0 ? burden / total * 100 : 0,
      marginalRate: marginalRate,
      marginalBracket: marginalBracket,
      bracketRate: a.bracket.ratePct,
      bracketLabel: a.bracket.label,
      method: a.method,
      health: health
    };
    res.ok = errors.length === 0;
    return res;
  }

  /* ── 6. 구간별 예시 (다른 소득 없음 / 연봉 5,000만 원) ───── */
  function examples() {
    var incomes = [21000000, 25000000, 30000000, 50000000];
    return incomes.map(function (total) {
      var none = calc({ domestic: String(total), foreign: '', interest: '', otherType: 'none', otherAmount: '' });
      var earned = calc({ domestic: String(total), foreign: '', interest: '', otherType: 'earned', otherAmount: '50000000' });
      return {
        total: total,
        none: { withheld: none.withheldTotal, burden: none.burden, delta: none.delta, method: none.method },
        earned: { withheld: earned.withheldTotal, burden: earned.burden, delta: earned.delta, method: earned.method }
      };
    });
  }

  /* ── 7. 저장·백업 ────────────────────────────────────────── */
  function blankCalc() {
    return {
      domestic: '', foreign: '', interest: '',
      otherType: 'none', otherAmount: '',
      healthStatus: 'dependent'
    };
  }
  function sampleState() {
    return {
      v: 1,
      calc: {
        domestic: '15000000', foreign: '5000000', interest: '8000000',
        otherType: 'earned', otherAmount: '60000000',
        healthStatus: 'dependent'
      },
      savedAt: 0
    };
  }
  function sanitizeCalc(src) {
    var s = src && typeof src === 'object' ? src : {};
    var out = blankCalc();
    out.domestic = digits(s.domestic, 12);
    out.foreign = digits(s.foreign, 12);
    out.interest = digits(s.interest, 12);
    out.otherType = otherTypeOf(s.otherType);
    out.otherAmount = digits(s.otherAmount, 12);
    out.healthStatus = healthStatusOf(s.healthStatus);
    return out;
  }
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    return {
      domestic: c.domestic, foreign: c.foreign, interest: c.interest,
      otherType: otherTypeOf(c.otherType), otherAmount: c.otherAmount,
      healthStatus: healthStatusOf(c.healthStatus)
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return {
      app: 'dividend-tax-check', v: 1,
      calc: sanitizeCalc(st.calc),
      savedAt: st.savedAt || 0
    };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'dividend-tax-check') {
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
  function fmtPct(x, digitsN) {
    var d = digitsN == null ? 2 : digitsN;
    var v = Number(x) || 0;
    return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  var api = {
    RULES: RULES,
    toInt: toInt, nonNegInt: nonNegInt, roundDiv: roundDiv,
    otherTypeOf: otherTypeOf, healthStatusOf: healthStatusOf,
    earnedDeductionOf: earnedDeductionOf, bracketOf: bracketOf, bracketTax: bracketTax,
    otherIncomeInfo: otherIncomeInfo, assess: assess, healthSignal: healthSignal,
    calc: calc, examples: examples,
    blankCalc: blankCalc, sampleState: sampleState, sanitizeCalc: sanitizeCalc,
    toInput: toInput, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtPct: fmtPct
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.DividendCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
