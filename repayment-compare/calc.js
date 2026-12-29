/*!
 * calc.js — 대출 상환방식 비교 계산기 (84호 /repayment-compare/)
 *   1) calc(input): 원리금균등 · 원금균등 · 만기일시 3가지 상환방식의 월별 상환 스케줄,
 *      첫 달 상환액 · 총이자 · 총상환액을 계산
 *   2) prepayFor(...): 중도상환(추가 상환) 1건의 절약 이자 − 수수료 = 순이익 · 손익분기
 *   3) scenarioRows(input): 중도상환 시점별(3·6·12·24·36개월) 비교표
 *   4) toBackup / parseBackup / sampleState
 * 2026-12-29 기준.
 *
 * 계산 규칙 (모두 원 단위 반올림 — 반올림은 0.5 이상 올림)
 *  · 월 이자 = 반올림(잔액 × 연이율 ÷ 12)                         … 이자 계산: 월할(기본)
 *              반올림(잔액 × 연이율 × 30 ÷ 365)                   … 이자 계산: 일할 근사(1개월 30일)
 *    금리 4.25% → rateE2 = 425 (0.01% 단위). 이자 = 반올림(잔액 × 425 ÷ 120,000)
 *  · 원리금균등: 매월 납입액 A = 반올림(P × r(1+r)^m ÷ ((1+r)^m − 1)), r = 연이율÷12, m = 상환개월(기간 − 거치)
 *      거치 기간에는 이자만 냄. 마지막 회차는 남은 원금을 모두 상환(원 단위 오차 정리).
 *  · 원금균등: 매월 원금 = 내림(P ÷ m), 마지막 회차에 단수 조정. 이자는 남은 원금 기준.
 *  · 만기일시: 만기까지 매월 이자만, 마지막 회차에 원금 전액 + 이자. 거치 기간의 영향을 받지 않음.
 *  · 중도상환은 k번째 납입 직후 1회. 중도상환금액은 그 시점 잔액을 넘으면 잔액까지만 반영.
 *      - 기간 단축형(shorten): 월 납입액(원리금균등 A) / 월 원금(원금균등 floor(P÷m))을 그대로 두고 기간을 줄임
 *      - 월 상환액 감액형(reduce): 남은 기간은 그대로 두고 바뀐 잔액으로 다시 나눠 냄
 *      - 만기일시는 월 원금이 없어 두 방식이 같음(만기 상환액만 감소)
 *  · 중도상환수수료
 *      - 잔존기간 일할 체감(graded): 수수료 = 내림(내림(중도상환금액 × 수수료율 ÷ 100) × 체감계수)
 *          체감계수 = max(0, 36 − 경과개월) ÷ 36  (대출기간이 36개월보다 짧으면 (기간 − 경과개월) ÷ 기간)
 *          → 3년(36개월)이 지나면 0원. 2025.1.13 금소법 시행령 개정 이후 은행 관행(실비용 범위)을 단순화한 모델.
 *      - 고정 수수료율(fixed): 수수료 = 내림(중도상환금액 × 수수료율 ÷ 100) (체감 없음)
 *  · 절약 이자 = 중도상환 없을 때 총이자 − 중도상환 후 총이자
 *  · 순이익 = 절약 이자 − 수수료.  손익분기 개월 = 누적 절약 이자가 처음 수수료 이상이 되는 회차.
 *  · 손익분기 수수료율 = 절약 이자 ÷ (중도상환금액 × 체감계수) × 100 (%) — 이보다 낮으면 이득.
 *
 * 근거
 *  · 상환방식(원리금균등·원금균등·만기일시) — 은행 여신거래 기본약관·각 은행 대출 상품설명서의 표준 계산식
 *  · 중도상환수수료 — 금융소비자 보호에 관한 법률 제20조 제1항 제4호 나목, 같은 법 시행령 제20조의2,
 *      금융소비자보호 감독규정(2025.1.13 개정: 자금운용 기회비용 등 실비용 범위 내 부과).
 *      은행권 표준: 대출 실행 후 3년 이내 상환 시 잔여기간에 비례해 체감, 3년 경과 후 면제.
 *  · 이 계산기는 은행별 실제 영업일수·일할 계산·상환일 지정을 단순화한 참고용 시뮬레이션입니다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-29',
    maxMonths: 600,
    maxPrincipal: 10000000000,   // 100억 원
    maxRateE2: 3000,             // 연 30.00%
    maxFeeE2: 500,               // 중도상환수수료율 5.00%
    feeGradedMonths: 36,         // 중도상환수수료 체감 기준 3년(36개월)
    methodOrder: ['equal', 'principal', 'bullet'],
    methods: {
      equal: { key: 'equal', name: '원리금균등', desc: '매월 같은 금액(원금+이자)을 냅니다. 첫 달 부담이 원금균등보다 적고, 총이자는 가장 많습니다.' },
      principal: { key: 'principal', name: '원금균등', desc: '매월 같은 원금 + 남은 원금의 이자를 냅니다. 첫 달 부담이 가장 크지만 매달 줄어들고, 총이자는 가장 적습니다.' },
      bullet: { key: 'bullet', name: '만기일시', desc: '만기까지 이자만 내다가 만기에 원금 전액을 갚습니다. 매월 부담은 가장 적지만 총이자는 가장 많습니다.' }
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
  function nonNegNum(v) {
    var n = toNum(v);
    if (!(n > 0)) return 0;
    return n;
  }
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  /* 0 이상 정수 나눗셈 반올림(half-up): 반올림(num ÷ den) */
  function roundDiv(num, den) {
    if (!(den > 0) || !(num > 0)) return 0;
    return Math.floor((num * 2 + den) / (2 * den));
  }
  function rateE2Of(v) { return Math.round(clamp(toNum(v), 0, RULES.maxRateE2 / 100) * 100); }
  function feeE2Of(v) { return Math.round(clamp(toNum(v), 0, RULES.maxFeeE2 / 100) * 100); }
  function termMonthsOf(term, unit) {
    var n = unit === 'month' ? Math.round(toNum(term)) : Math.round(toNum(term) * 12);
    if (!(n > 0)) return 0;
    return Math.min(n, RULES.maxMonths);
  }
  function interestModeOf(v) { return v === 'daily30' ? 'daily30' : 'monthly'; }
  function methodOf(v) { return (v === 'principal' || v === 'bullet') ? v : 'equal'; }
  function prepayStyleOf(v) { return (v === 'reduce') ? 'reduce' : 'shorten'; }
  function feeModeOf(v) { return v === 'fixed' ? 'fixed' : 'graded'; }

  /* ── 월 이자 ─────────────────────────────────────────────── */
  function monthlyInterest(bal, bp, mode) {
    if (!(bal > 0) || !(bp > 0)) return 0;
    if (mode === 'daily30') return roundDiv(bal * bp * 30, 365 * 10000);
    return roundDiv(bal * bp, 12 * 10000);
  }

  /* 원리금균등 월 납입액 A (상환개월 m, 원 단위 반올림) */
  function annuity(P, bp, m) {
    if (!(P > 0) || !(m > 0)) return 0;
    if (bp <= 0) return Math.round(P / m);
    var r = bp / 120000;
    var f = Math.pow(1 + r, m);
    return Math.round(P * r * f / (f - 1));
  }

  /* ── 월별 스케줄 ─────────────────────────────────────────────
     buildSchedule(method, P, bp, n, g, mode) → rows[{n,pay,interest,principal,balance}] */
  function buildSchedule(method, P, bp, n, g, mode) {
    var rows = [];
    var bal = P, totalInterest = 0, totalPay = 0;
    if (!(n > 0) || !(P > 0)) {
      return { method: method, rows: rows, totalInterest: 0, totalPay: 0, firstPay: 0, lastPay: 0, firstRepayPay: 0, maxPay: 0, minPay: 0, graceMonths: 0, repayMonths: 0, paymentA: 0 };
    }
    g = clamp(g, 0, n - 1);
    var m = n - g;
    var i, interest, principal, pay, A = 0, q = 0;
    if (method === 'equal') {
      A = annuity(P, bp, m);
      for (i = 1; i <= n; i++) {
        interest = monthlyInterest(bal, bp, mode);
        if (i <= g) { principal = 0; pay = interest; }
        else if (i === n) { principal = bal; pay = principal + interest; }
        else {
          principal = A - interest;
          if (principal < 0) principal = 0;
          if (principal > bal) principal = bal;
          pay = principal + interest;
        }
        bal -= principal;
        totalInterest += interest; totalPay += pay;
        rows.push({ n: i, pay: pay, interest: interest, principal: principal, balance: bal });
      }
    } else if (method === 'principal') {
      q = Math.floor(P / m);
      for (i = 1; i <= n; i++) {
        interest = monthlyInterest(bal, bp, mode);
        if (i <= g) { principal = 0; pay = interest; }
        else {
          var idx = i - g;
          if (idx === m) principal = bal;
          else principal = Math.min(q, bal);
          pay = principal + interest;
        }
        bal -= principal;
        totalInterest += interest; totalPay += pay;
        rows.push({ n: i, pay: pay, interest: interest, principal: principal, balance: bal });
      }
    } else { /* bullet */
      for (i = 1; i <= n; i++) {
        interest = monthlyInterest(bal, bp, mode);
        principal = (i === n) ? bal : 0;
        pay = principal + interest;
        bal -= principal;
        totalInterest += interest; totalPay += pay;
        rows.push({ n: i, pay: pay, interest: interest, principal: principal, balance: bal });
      }
    }
    var maxPay = 0, minPay = 0;
    for (i = 0; i < rows.length; i++) {
      if (i === 0 || rows[i].pay > maxPay) maxPay = rows[i].pay;
      if (i === 0 || rows[i].pay < minPay) minPay = rows[i].pay;
    }
    return {
      method: method, rows: rows, totalInterest: totalInterest, totalPay: totalPay,
      firstPay: rows[0].pay, lastPay: rows[n - 1].pay,
      firstRepayPay: (g < n) ? rows[g].pay : rows[n - 1].pay,
      maxPay: maxPay, minPay: minPay, graceMonths: g, repayMonths: m, paymentA: A, principalPerMonth: q
    };
  }

  /* ── 중도상환 1건 ───────────────────────────────────────────
     prepayFor(method, P, bp, n, g, mode, k, amount, feeE2, style, feeMode, base)
       base: 이미 계산한 중도상환 전 스케줄(없으면 buildSchedule) */
  function prepayFor(method, P, bp, n, g, mode, k, amount, feeE2, style, feeMode, base) {
    if (!base) base = buildSchedule(method, P, bp, n, g, mode);
    var out = {
      ok: false, method: method, at: 0, amount: 0, applied: 0, clipped: false,
      balanceBefore: 0, balanceAfter: 0,
      fee: 0, feeRatioNum: 0, feeRatioDen: 1, feeRatioPct: 0, feeEffectivePct: 0,
      style: style, feeMode: feeMode,
      tailMonths: 0, newPayment: 0, newLastPay: 0,
      savedInterest: 0, newTotalInterest: base.totalInterest, net: 0,
      breakevenMonth: null, breakevenAfter: null, breakevenRatePct: null, good: false
    };
    if (!(n >= 2) || !(P > 0)) return out;
    var at = Math.round(toNum(k));
    if (!(at > 0)) at = 12;
    at = clamp(at, 1, n - 1);
    out.at = at;
    out.amount = Math.max(0, nonNegInt(amount));
    if (!(out.amount > 0)) return out;

    var rows0 = base.rows;
    var balK = rows0[at - 1].balance;       // k번째 납입 직후 잔액
    var eff = Math.min(out.amount, balK);
    out.balanceBefore = balK;
    out.applied = eff;
    out.clipped = out.amount > balK;
    if (!(eff > 0)) return out;
    var newBal = balK - eff;
    out.balanceAfter = newBal;

    /* 수수료 체감계수 */
    var num, den;
    if (feeMode === 'fixed') { num = 1; den = 1; }
    else if (n >= RULES.feeGradedMonths) { num = Math.max(0, RULES.feeGradedMonths - at); den = RULES.feeGradedMonths; }
    else { num = Math.max(0, n - at); den = n; }
    out.feeRatioNum = num; out.feeRatioDen = den;
    out.feeRatioPct = Math.round(num / den * 10000) / 100;   // % (소수 2자리)
    out.fee = den > 0 ? Math.floor(Math.floor(eff * feeE2 / 10000) * num / den) : 0;
    out.feeEffectivePct = eff > 0 ? Math.round(out.fee / eff * 1000000) / 10000 : 0;

    /* 중도상환 후 남은 기간 스케줄 */
    var R = n - at;
    var remainGrace = Math.max(0, g - at);
    var tail = [], tailInterest = 0, tailPay = 0, b = newBal, i, interest, principal, pay;
    if (style === 'shorten' && method !== 'bullet') {
      /* 월 납입액(원리금균등 A) 또는 월 원금(원금균등 floor(P÷m)) 유지 → 기간 단축 */
      var A = base.paymentA, q = base.principalPerMonth;
      for (i = at + 1; i <= n; i++) {
        if (!(b > 0)) break;
        interest = monthlyInterest(b, bp, mode);
        if (i <= g) { principal = 0; pay = interest; }
        else if (method === 'equal') {
          principal = A - interest;
          if (principal <= 0) principal = 0;
          if (principal > b) principal = b;
          pay = principal + interest;
        } else { /* principal */
          if (q <= 0) { principal = b; }
          else principal = Math.min(q, b);
          pay = principal + interest;
        }
        b -= principal; tailInterest += interest; tailPay += pay;
        tail.push({ n: i, pay: pay, interest: interest, principal: principal, balance: b });
      }
      /* 기간 안에 못 갚으면(이자만 내는 거치 등) 남은 원금을 마지막 회차까지 유지 → 아래 reduce 로 보완 */
      if (b > 0 && tail.length < R) {
        var last = tail.length ? tail[tail.length - 1].n : at;
        for (i = last + 1; i <= n; i++) {
          interest = monthlyInterest(b, bp, mode);
          principal = (i === n) ? b : 0;
          pay = principal + interest;
          b -= principal; tailInterest += interest; tailPay += pay;
          tail.push({ n: i, pay: pay, interest: interest, principal: principal, balance: b });
        }
      }
    } else if (style === 'shorten' && method === 'bullet') {
      /* 만기일시: 기간 단축 구분 없음 — 남은 기간 이자만 내고 만기에 줄어든 원금 상환 */
      for (i = at + 1; i <= n; i++) {
        interest = monthlyInterest(b, bp, mode);
        principal = (i === n) ? b : 0;
        pay = principal + interest;
        b -= principal; tailInterest += interest; tailPay += pay;
        tail.push({ n: i, pay: pay, interest: interest, principal: principal, balance: b });
      }
    } else {
      /* 감액형: 남은 기간(R) 그대로, 남은 거치(remainGrace) 차감 후 재계산 */
      var sub = buildSchedule(method, newBal, bp, R, remainGrace, mode);
      for (i = 0; i < sub.rows.length; i++) {
        var rw = sub.rows[i];
        tail.push({ n: at + 1 + i, pay: rw.pay, interest: rw.interest, principal: rw.principal, balance: rw.balance });
      }
      tailInterest = sub.totalInterest; tailPay = sub.totalPay;
    }

    out.tailMonths = tail.length;
    out.newPayment = tail.length ? tail[0].pay : 0;
    out.newLastPay = tail.length ? tail[tail.length - 1].pay : 0;

    /* 절약 이자 = (중도상환 없을 때 남은 기간 이자) − (중도상환 후 남은 기간 이자) */
    var baseTailInterest = 0;
    for (i = at; i < n; i++) baseTailInterest += rows0[i].interest;
    out.savedInterest = baseTailInterest - tailInterest;
    out.newTotalInterest = base.totalInterest - out.savedInterest;
    out.net = out.savedInterest - out.fee;
    out.good = out.net > 0;

    /* 손익분기: 누적 절약 이자가 처음 수수료 이상이 되는 회차 */
    if (out.fee <= 0) {
      out.breakevenMonth = at;
      out.breakevenAfter = 0;
    } else {
      var cum = 0;
      for (i = at + 1; i <= n; i++) {
        var idx0 = i - 1;
        var tailRow = tail.length >= (i - at) ? tail[i - at - 1] : null;
        var ti = tailRow ? tailRow.interest : 0;
        cum += rows0[idx0].interest - ti;
        if (cum >= out.fee) { out.breakevenMonth = i; out.breakevenAfter = i - at; break; }
      }
    }

    /* 손익분기 수수료율(%): 요율이 이 값보다 낮으면 순이익 > 0 */
    if (num > 0 && eff > 0) {
      out.breakevenRatePct = out.savedInterest * 100 * den / (eff * num);
    } else {
      out.breakevenRatePct = null;   // 체감계수 0(면제 구간) 등
    }

    out.ok = true;
    return out;
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  function calc(input) {
    var o = input || {};
    var errors = [];
    var principalRaw = nonNegInt(o.principal);
    var principal = Math.min(principalRaw, RULES.maxPrincipal);
    var rateE2 = rateE2Of(o.rate);
    var unit = o.termUnit === 'month' ? 'month' : 'year';
    var termRaw = termMonthsOf(o.term, unit);
    var termMonths = termRaw;
    var graceInput = (o.graceOn === false || o.graceOn === 'false') ? 0 : nonNegInt(o.grace);
    var mode = interestModeOf(o.interestMode);
    var prepayMethod = methodOf(o.prepayMethod);
    var prepayStyle = prepayStyleOf(o.prepayStyle);
    var feeMode = feeModeOf(o.feeMode);
    var feeE2 = feeE2Of(o.feeRate);

    var empty = isBlank(o.principal) || isBlank(o.term);
    if (!empty) {
      if (!(principal > 0)) errors.push('대출 원금을 1원 이상 입력하세요.');
      if (!(termMonths >= 1)) errors.push('대출 기간은 1개월 이상이어야 합니다.');
      if (termMonths >= 1 && graceInput >= termMonths) errors.push('거치 기간은 대출 기간보다 짧아야 합니다.');
      if (String(o.term).replace(/,/g, '').trim() !== '' && !(termMonths >= 1)) errors.push('대출 기간을 숫자로 입력하세요.');
    }
    var ok = !empty && errors.length === 0;
    var res = {
      ok: ok, empty: empty, errors: errors,
      principal: principal, rateE2: rateE2, ratePct: Math.round(rateE2) / 100,
      termMonths: termMonths, graceMonths: 0, repayMonths: 0,
      interestMode: mode, feeMode: feeMode, prepayStyle: prepayStyle, prepayMethod: prepayMethod,
      feeE2: feeE2, feeRatePct: Math.round(feeE2) / 100,
      methods: {}, bestInterest: null, maxTotalInterest: 0, maxFirstPay: 0,
      prepay: { ok: false }
    };
    if (!ok) return res;

    var g = Math.min(graceInput, termMonths - 1);
    res.graceMonths = g;
    res.repayMonths = termMonths - g;

    var order = RULES.methodOrder;
    var equalTotal = 0, i, key, sc;
    for (i = 0; i < order.length; i++) {
      key = order[i];
      sc = buildSchedule(key, principal, rateE2, termMonths, g, mode);
      res.methods[key] = sc;
      if (key === 'equal') equalTotal = sc.totalInterest;
    }
    for (i = 0; i < order.length; i++) {
      key = order[i];
      sc = res.methods[key];
      sc.savingVsEqual = equalTotal - sc.totalInterest;   // 원리금균등 대비 절약액(+ 이득)
      if (sc.totalInterest > res.maxTotalInterest) res.maxTotalInterest = sc.totalInterest;
      if (sc.firstPay > res.maxFirstPay) res.maxFirstPay = sc.firstPay;
    }
    res.bestInterest = 'principal';

    /* 중도상환 */
    var pAmt = nonNegInt(o.prepayAmount);
    var pAt = isBlank(o.prepayAt) ? 12 : nonNegInt(o.prepayAt);
    var prepay = {
      ok: false, amount: pAmt, at: pAt, feeE2: feeE2, feeRatePct: res.feeRatePct,
      prepayStyle: prepayStyle, feeMode: feeMode, prepayMethod: prepayMethod,
      byMethod: {}, bestMethod: null
    };
    if (pAmt > 0 && termMonths >= 2) {
      for (i = 0; i < order.length; i++) {
        key = order[i];
        prepay.byMethod[key] = prepayFor(key, principal, rateE2, termMonths, g, mode, pAt, pAmt, feeE2, prepayStyle, feeMode, res.methods[key]);
      }
      var sel = prepay.byMethod[prepayMethod];
      prepay.ok = sel && sel.ok;
      prepay.at = sel ? sel.at : clamp(pAt || 12, 1, termMonths - 1);
      prepay.selected = sel || null;
      prepay.breakevenMonth = sel ? sel.breakevenMonth : null;
    }
    res.prepay = prepay;
    return res;
  }

  /* ── 중도상환 시점별 비교표 (3·6·12·24·36개월) ───────────── */
  function scenarioRows(input) {
    var o = input || {};
    var r = calc(o);
    if (!r.ok) return [];
    var n = r.termMonths, g = r.graceMonths, m = r.prepayMethod || 'equal';
    var pAmt = nonNegInt(o.prepayAmount);
    var out = [];
    var ks = [3, 6, 12, 24, 36];
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i];
      if (k >= n) continue;
      var pr = prepayFor(m, r.principal, r.rateE2, n, g, r.interestMode, k, pAmt, r.feeE2, r.prepayStyle, r.feeMode, r.methods[m]);
      out.push({ at: k, fee: pr.fee, savedInterest: pr.savedInterest, net: pr.net, breakevenAfter: pr.breakevenAfter, feeRatioPct: pr.feeRatioPct, good: pr.good });
    }
    return out;
  }

  /* ── 금액별 예시 (중도상환 없음 · 비교 카드용) ───────────── */
  function methodTable(input) {
    var r = calc(input);
    if (!r.ok) return [];
    return RULES.methodOrder.map(function (k) {
      var m = r.methods[k];
      return {
        key: k, name: RULES.methods[k].name, desc: RULES.methods[k].desc,
        firstPay: m.firstPay, firstRepayPay: m.firstRepayPay, lastPay: m.lastPay,
        totalInterest: m.totalInterest, totalPay: m.totalPay, savingVsEqual: m.savingVsEqual
      };
    });
  }

  /* ── 저장·백업 ───────────────────────────────────────────── */
  function blankCalc() {
    return {
      principal: '', rate: '', term: '', termUnit: 'year',
      graceOn: false, grace: '',
      prepayAmount: '', feeRate: '', prepayAt: '12',
      prepayMethod: 'equal', prepayStyle: 'shorten', feeMode: 'graded',
      interestMode: 'monthly', schedMethod: 'equal'
    };
  }
  function sampleState() {
    return {
      v: 1,
      calc: {
        principal: '300000000', rate: '4.25', term: '30', termUnit: 'year',
        graceOn: false, grace: '',
        prepayAmount: '30000000', feeRate: '1.2', prepayAt: '12',
        prepayMethod: 'equal', prepayStyle: 'shorten', feeMode: 'graded',
        interestMode: 'monthly', schedMethod: 'equal'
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
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }
  function sanitizeCalc(src) {
    var s = src && typeof src === 'object' ? src : {};
    var out = blankCalc();
    out.principal = digits(s.principal, 14);
    out.rate = decStr(s.rate, 6);
    out.term = decStr(s.term, 6);
    out.termUnit = s.termUnit === 'month' ? 'month' : 'year';
    out.graceOn = s.graceOn === true || s.graceOn === 'true';
    out.grace = digits(s.grace, 4);
    out.prepayAmount = digits(s.prepayAmount, 14);
    out.feeRate = decStr(s.feeRate, 6);
    out.prepayAt = digits(s.prepayAt, 4) || '12';
    out.prepayMethod = methodOf(s.prepayMethod);
    out.prepayStyle = prepayStyleOf(s.prepayStyle);
    out.feeMode = feeModeOf(s.feeMode);
    out.interestMode = interestModeOf(s.interestMode);
    out.schedMethod = methodOf(s.schedMethod);
    return out;
  }
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    return {
      principal: c.principal, rate: c.rate, term: c.term, termUnit: c.termUnit,
      graceOn: c.graceOn, grace: c.grace,
      prepayAmount: c.prepayAmount, feeRate: c.feeRate, prepayAt: c.prepayAt,
      prepayMethod: c.prepayMethod, prepayStyle: c.prepayStyle, feeMode: c.feeMode,
      interestMode: c.interestMode
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return { app: 'repayment-compare', v: 1, calc: sanitizeCalc(st.calc), savedAt: st.savedAt || 0 };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'repayment-compare') {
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
  function fmtPct(x, d) {
    var n = Number(x);
    if (!isFinite(n)) return '—';
    return n.toFixed(d === undefined ? 2 : d) + '%';
  }

  var api = {
    RULES: RULES,
    toInt: toInt, toNum: toNum, nonNegInt: nonNegInt, roundDiv: roundDiv,
    rateE2Of: rateE2Of, feeE2Of: feeE2Of, termMonthsOf: termMonthsOf,
    monthlyInterest: monthlyInterest, annuity: annuity, buildSchedule: buildSchedule,
    prepayFor: prepayFor, calc: calc, scenarioRows: scenarioRows, methodTable: methodTable,
    blankCalc: blankCalc, sampleState: sampleState, sanitizeCalc: sanitizeCalc,
    toInput: toInput, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtPct: fmtPct
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.RepaymentCompare = api;
})(typeof window !== 'undefined' ? window : globalThis);
