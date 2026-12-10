/*!
 * calc.js — 장기주택저당차입금 이자상환액 소득공제 계산 엔진 (2026년 귀속 기준)
 *
 * 근거 (2026-12-10 교차 확인)
 *  · 소득세법 §52⑤: 12.31 현재 무주택 또는 1주택 세대의 세대주, 취득 당시 기준시가
 *    6억원 이하 주택, 그 주택에 저당권을 설정하고 금융회사등·주택도시기금에서 차입한
 *    장기주택저당차입금의 이자상환액을 근로소득금액에서 공제. 세대원은 실제 거주 시.
 *  · 소득세법 §52⑥: 15년 이상 + 고정금리 + 비거치식 2,000만 / 15년 이상 + 하나 1,800만
 *    / 15년 이상 기타 800만 / 10년 이상 + 고정금리 또는 비거치식 600만
 *  · 소득세법 §52⑤ 단서: 이 공제 + §52④ 전세대출 원리금 공제 + 조특법 §87② 청약저축
 *    공제의 합계가 위 한도를 넘으면 넘는 금액은 없는 것으로 봄
 *  · 소득세법 시행령 §112⑧·⑨: 등기일부터 3개월 내 차입, 채무자=주택 소유자,
 *    고정금리는 차입금 70% 이상, 비거치식은 거치 1년 이내 + 연간 원금상환 기준금액
 *    (차입금×70%÷상환연수) 이상
 *  · 조특법 §87②: 주택청약종합저축 납입액(연 300만원 한도)의 40% 소득공제
 *  · 소득세법 §59의4 아님 — 이 공제는 소득공제이며 세액공제가 아님
 */
(function (root) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-10',
    year: 2026,
    basicDeduction: 1500000,
    localRate: 0.1,                 // 지방소득세 = 소득세의 10%
    priceCaps: {
      y2024: { cap: 600000000, label: '2024.1.1 이후 취득', note: '기준시가 6억원 이하' },
      y2019: { cap: 500000000, label: '2019~2023년 취득', note: '기준시가 5억원 이하 (당시 규정)' },
      y2014: { cap: 400000000, label: '2014~2018년 취득', note: '기준시가 4억원 이하 (당시 규정)' },
      old: { cap: 300000000, label: '2013.12.31 이전 취득', note: '기준시가 3억원 이하 + 국민주택규모' }
    },
    // 상환기간·금리·상환방식에 따른 연간 공제 한도 (2024.1.1 이후 지급 이자분)
    limits: {
      fixed_nongraduated: 20000000, // 15년 이상, 고정금리 + 비거치식
      fixed_or_nongraduated: 18000000, // 15년 이상, 둘 중 하나
      term15_other: 8000000,        // 15년 이상, 둘 다 아님
      term10_one: 6000000           // 10년 이상 15년 미만, 고정금리 또는 비거치식
    },
    subscription: { cap: 3000000, rate: 0.4, grossLine: 70000000 }, // 청약저축 300만원의 40%
    jeonse: { rate: 0.4, cap: 4000000 },                            // 전세대출 원리금 40%, 청약과 합산 400만
    brackets: [
      [14000000, 0.06, 0],
      [50000000, 0.15, 1260000],
      [88000000, 0.24, 5760000],
      [150000000, 0.35, 15440000],
      [300000000, 0.38, 19940000],
      [500000000, 0.40, 25940000],
      [1000000000, 0.42, 35940000],
      [Infinity, 0.45, 65940000]
    ]
  };

  function n(v) {
    if (typeof v === 'number') return isFinite(v) && v > 0 ? v : 0;
    if (typeof v === 'string') {
      var digits = v.replace(/[^0-9]/g, '');
      var f = parseFloat(digits);
      return isFinite(f) && f > 0 ? f : 0;
    }
    return 0;
  }

  function num(v, fallback) {
    var x = Math.floor(n(v));
    return x || (fallback == null ? 0 : fallback);
  }

  /** 근로소득공제 (소득세법 §47) */
  function laborDeduction(gross) {
    var d;
    if (gross <= 5000000) d = gross * 0.7;
    else if (gross <= 15000000) d = 3500000 + (gross - 5000000) * 0.4;
    else if (gross <= 45000000) d = 7500000 + (gross - 15000000) * 0.15;
    else if (gross <= 100000000) d = 12000000 + (gross - 45000000) * 0.05;
    else d = 14750000 + (gross - 100000000) * 0.02;
    return Math.min(d, 20000000);
  }

  function bracketOf(base) {
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (base <= RULES.brackets[i][0]) {
        var b = RULES.brackets[i];
        return { rate: b[1], progressive: b[2] };
      }
    }
    var last = RULES.brackets[RULES.brackets.length - 1];
    return { rate: last[1], progressive: last[2] };
  }

  function grossTaxOf(base) {
    if (base <= 0) return 0;
    var b = bracketOf(base);
    return Math.max(0, base * b.rate - b.progressive);
  }

  /** 청약저축 소득공제 — 무주택 세대(세대주·배우자) + 총급여 7천만원 이하 */
  function subscriptionDeduction(gross, paid, household) {
    if (paid <= 0) return { amount: 0, reason: '' };
    if (household !== 'none') return { amount: 0, reason: '청약저축 공제는 무주택 세대만 받을 수 있어 0원으로 계산했습니다.' };
    if (!(gross > 0) || gross > RULES.subscription.grossLine) {
      return { amount: 0, reason: '총급여 7천만원을 넘으면 청약저축 소득공제가 없습니다.' };
    }
    return { amount: Math.round(Math.min(paid, RULES.subscription.cap) * RULES.subscription.rate), reason: '' };
  }

  /** 전세대출(주택임차차입금) 원리금 공제 — 무주택 세대주, 40%, 청약 공제와 합산 400만원 */
  function jeonseDeduction(repay, household, subscriptionAmount) {
    if (repay <= 0) return { amount: 0, reason: '' };
    if (household !== 'none') return { amount: 0, reason: '전세대출 공제는 무주택 세대만 받을 수 있어 0원으로 계산했습니다.' };
    var room = Math.max(0, RULES.jeonse.cap - subscriptionAmount);
    return { amount: Math.round(Math.min(repay * RULES.jeonse.rate, room)), reason: '' };
  }

  /**
   * 비거치식 분할상환 판정 (시행령 §112⑨)
   * 거치기간 1년(12개월) 이내 + 해마다 차입금의 70% ÷ 상환연수 이상 원금 상환
   */
  function nongraduatedCheck(loanAmount, termYears, graceMonths, annualPrincipal) {
    var threshold = loanAmount > 0 && termYears > 0 ? (loanAmount * 0.7) / termYears : 0;
    if (loanAmount <= 0 || termYears <= 0) {
      return { known: false, ok: false, threshold: 0, graceOk: graceMonths <= 12, principalOk: false };
    }
    var graceOk = graceMonths <= 12;
    var principalOk = annualPrincipal >= threshold - 0.5;
    return { known: true, ok: graceOk && principalOk, threshold: Math.round(threshold), graceOk: graceOk, principalOk: principalOk };
  }

  /** 상환기간·고정금리·상환방식 → 연간 공제 한도 */
  function limitOf(termYears, fixed, nongraduated) {
    if (!(termYears > 0)) return { limit: 0, kind: 'none' };
    if (termYears >= 15) {
      if (fixed && nongraduated) return { limit: RULES.limits.fixed_nongraduated, kind: 'fixed_nongraduated' };
      if (fixed || nongraduated) return { limit: RULES.limits.fixed_or_nongraduated, kind: 'fixed_or_nongraduated' };
      return { limit: RULES.limits.term15_other, kind: 'term15_other' };
    }
    if (termYears >= 10 && (fixed || nongraduated)) return { limit: RULES.limits.term10_one, kind: 'term10_one' };
    return { limit: 0, kind: 'none' };
  }

  /**
   * 종합 계산
   * input: {
   *   acquire, price, household, liveIn,
   *   loanAmount, termYears, graceMonths, annualPrincipal, fixedRate, interest,
   *   within3m, debtorOwner, mortgageSet,
   *   subscriptionPaid, jeonseRepay,
   *   gross, dependents, otherDeduction
   * }
   */
  function compute(input) {
    input = input || {};
    var acquire = RULES.priceCaps[input.acquire] ? input.acquire : 'y2024';
    var capInfo = RULES.priceCaps[acquire];
    var price = n(input.price);
    var household = input.household === 'one' || input.household === 'two' || input.household === 'member'
      ? input.household : 'none';
    var liveIn = input.liveIn !== false && String(input.liveIn) !== 'false';
    var loanAmount = n(input.loanAmount);
    var termYears = num(input.termYears);
    var graceMonths = num(input.graceMonths);
    var annualPrincipal = n(input.annualPrincipal);
    var fixed = String(input.fixedRate) === 'yes';
    var interest = n(input.interest);
    var within3m = input.within3m !== false && String(input.within3m) !== 'false';
    var debtorOwner = input.debtorOwner !== false && String(input.debtorOwner) !== 'false';
    var mortgageSet = input.mortgageSet !== false && String(input.mortgageSet) !== 'false';
    var gross = n(input.gross);
    var dependents = num(input.dependents);
    var other = n(input.otherDeduction);

    var ng = nongraduatedCheck(loanAmount, termYears, graceMonths, annualPrincipal);
    var limitInfo = limitOf(termYears, fixed, ng.ok);
    var limit = limitInfo.limit;

    var checks = [];
    function add(ok, name, detail) { checks.push({ ok: ok, name: name, detail: detail }); }

    // 1. 주택 기준시가
    if (price <= 0) add('warn', '취득 당시 기준시가', capInfo.note + ' — 기준시가를 넣으면 바로 판정합니다.');
    else add(price <= capInfo.cap, '취득 당시 기준시가', capInfo.note + ' · 내 주택 ' + formatEok(price));

    // 2. 주택 수
    if (household === 'two') add(false, '주택 수(12월 31일 기준)', '세대 구성원 포함 2주택 이상이면 공제 없음');
    else add(true, '주택 수(12월 31일 기준)', household === 'none' ? '무주택 세대' : '1주택 세대');

    // 3. 세대주·실거주
    if (household === 'member') add(liveIn, '세대주·실거주', liveIn ? '세대원이지만 그 집에 실제 거주' : '세대원은 그 집에 실제 거주해야 공제');
    else add(true, '세대주·실거주', '세대주는 실거주 여부와 관계없이 공제');

    // 4. 차입 요건
    var loanReq = within3m && debtorOwner && mortgageSet;
    add(loanReq, '차입 요건',
      [within3m ? '등기일부터 3개월 내 차입' : '3개월 지남',
        debtorOwner ? '채무자=주택 소유자' : '채무자≠소유자',
        mortgageSet ? '저당권 설정' : '저당권 없음'].join(' · '));

    // 5. 상환기간·금리·상환방식
    if (limit > 0) {
      add(true, '상환기간·상환방식', termYears + '년 · ' + (fixed ? '고정금리' : '변동금리') + ' · ' + (ng.ok ? '비거치식 분할상환' : '거치식·기타'));
    } else if (termYears <= 0) {
      add('warn', '상환기간·상환방식', '상환기간을 넣으면 한도를 판정합니다.');
    } else {
      add(false, '상환기간·상환방식', '10년 미만이거나 10~15년이면서 고정금리·비거치식이 아니면 공제 없음');
    }

    // 6. 이자상환액
    if (interest <= 0) add('warn', '연간 이자상환액', '이자상환증명서의 금액을 넣어 주세요.');
    else add(true, '연간 이자상환액', formatWon(interest));

    var blocking = checks.some(function (c) { return c.ok === false; });
    var eligible = !blocking && limit > 0 && interest > 0;

    // 합산 한도: 청약 + 전세대출 + 주담대
    var sub = subscriptionDeduction(gross, n(input.subscriptionPaid), household);
    var jeonse = jeonseDeduction(n(input.jeonseRepay), household, sub.amount);
    var room = Math.max(0, limit - sub.amount - jeonse.amount);
    var mortgage = eligible ? Math.min(interest, room) : 0;
    var incomeDeduction = sub.amount + jeonse.amount + mortgage;
    var squeezed = eligible && interest > room;

    // 절세액 — 총급여에서 근로소득공제·기본공제·기타 소득공제를 뺀 과세표준 기준
    var labor = laborDeduction(gross);
    var personal = RULES.basicDeduction * (1 + dependents);
    var base = Math.max(0, gross - labor - personal - other);
    var baseAfter = Math.max(0, base - incomeDeduction);
    var taxBefore = grossTaxOf(base);
    var taxAfter = grossTaxOf(baseAfter);
    var savingIncomeTax = Math.max(0, taxBefore - taxAfter);
    var savingLocalTax = savingIncomeTax * RULES.localRate;
    var savingTotal = savingIncomeTax + savingLocalTax;
    var bracket = bracketOf(base);

    return {
      acquire: acquire,
      priceCap: capInfo.cap,
      priceCapNote: capInfo.note,
      price: Math.round(price),
      household: household,
      liveIn: liveIn,
      loanAmount: Math.round(loanAmount),
      termYears: termYears,
      graceMonths: graceMonths,
      annualPrincipal: Math.round(annualPrincipal),
      fixed: fixed,
      nongraduated: ng.ok,
      nongraduatedKnown: ng.known,
      nongraduatedThreshold: ng.threshold,
      graceOk: ng.graceOk,
      principalOk: ng.principalOk,
      interest: Math.round(interest),
      limit: limit,
      limitKind: limitInfo.kind,
      checks: checks,
      eligible: eligible,
      blocked: blocking,
      subscription: sub,
      jeonse: jeonse,
      mortgageDeduction: Math.round(mortgage),
      incomeDeduction: Math.round(incomeDeduction),
      squeezed: squeezed,
      limitLeft: Math.round(Math.max(0, limit - incomeDeduction)),
      gross: Math.round(gross),
      dependents: dependents,
      otherDeduction: Math.round(other),
      laborDeduction: Math.round(labor),
      personalDeduction: Math.round(personal),
      taxBase: Math.round(base),
      taxBaseAfter: Math.round(baseAfter),
      taxBefore: Math.round(taxBefore),
      taxAfter: Math.round(taxAfter),
      savingIncomeTax: Math.round(savingIncomeTax),
      savingLocalTax: Math.round(savingLocalTax),
      savingTotal: Math.round(savingTotal),
      marginalRate: bracket.rate,
      effectiveRate: incomeDeduction > 0 ? savingTotal / incomeDeduction : 0
    };
  }

  function formatWon(v) {
    return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function formatEok(v) {
    if (v >= 100000000) {
      var eok = v / 100000000;
      return (Math.round(eok * 100) / 100).toString().replace(/\.0+$/, '') + '억원';
    }
    return Math.round(v / 10000) + '만원';
  }

  /** 화면 표에 그대로 쓰는 한도 구조 */
  var LIMIT_ROWS = [
    { key: 'fixed_nongraduated', term: '15년 이상', way: '고정금리 + 비거치식 분할상환', limit: RULES.limits.fixed_nongraduated, badge: '2,000만원' },
    { key: 'fixed_or_nongraduated', term: '15년 이상', way: '고정금리 또는 비거치식', limit: RULES.limits.fixed_or_nongraduated, badge: '1,800만원' },
    { key: 'term15_other', term: '15년 이상', way: '변동금리 + 거치식', limit: RULES.limits.term15_other, badge: '800만원' },
    { key: 'term10_one', term: '10년 이상 15년 미만', way: '고정금리 또는 비거치식', limit: RULES.limits.term10_one, badge: '600만원' },
    { key: 'none', term: '10년 이상 15년 미만', way: '변동금리 + 거치식', limit: 0, badge: '대상 아님' }
  ];

  var API = {
    RULES: RULES,
    LIMIT_ROWS: LIMIT_ROWS,
    compute: compute,
    laborDeduction: laborDeduction,
    grossTaxOf: grossTaxOf,
    bracketOf: bracketOf,
    nongraduatedCheck: nongraduatedCheck,
    limitOf: limitOf,
    subscriptionDeduction: subscriptionDeduction,
    jeonseDeduction: jeonseDeduction,
    formatWon: formatWon
  };

  root.MortgageTax = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
