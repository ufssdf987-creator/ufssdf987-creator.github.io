/*!
 * calc.js — 무이자 할부 vs 마이너스통장(마통) 일할이자·상환 로드맵 시뮬레이터 (78호 /overdraft-payoff/)
 *   1) compareScenarios: 시나리오 A(지금 할부 전액 선결제) vs B(무이자 유지 + 현금 마통 예치 후 매달 할부금 상환)
 *   2) payoffPlan: 다중 부채 완납 로드맵 — 눈덩이(소액 우선) vs 눈사태(고금리 우선)
 *   3) JSON 백업 변환·복원
 * 2026-12-27 기준.
 *
 * 계산 원칙 (정수 연산만 사용)
 *  · 이자 = 잔액 × 연금리(%) × 일수 ÷ (100 × 365) — 매월 결산일에 한 번 부과, 원 미만 절사
 *  · 월별 일수는 시작일부터 다음 달 같은 날까지의 실제 일수(28~31일, 연 365/366일 그대로)
 *  · 연금리(%)는 0.001% 단위 정수(rateE5) — 5.5% → 5500
 *  · 무이자 할부: 월 할부금 = 반올림(총액 ÷ 개월), 마지막 회차가 단수 차이를 정산.
 *    잔여 원금 = 총액 − 월 할부금 × 이미 낸 회차
 *  · 시나리오 A: 보유 현금으로 잔여 할부 전액(+선결제 수수료)을 지금 결제.
 *      남는 현금은 마통에 예치(잔액 감소), 부족하면 부족분을 마통에서 인출해 결제한 것으로 계산.
 *      이후 매달 할부금으로 내던 돈(월 할부금)을 그대로 마통 상환에 넣는다. 마통이 먼저 끝나면 남는 돈은 현금으로 쌓인다.
 *  · 시나리오 B: 보유 현금을 마통에 예치(잔액 감소). 무이자 할부는 그대로 유지하며 매달 할부금을 낸다(0% 이자).
 *  · 총 순이익(B 유리액) = A의 최종 순부채 − B의 최종 순부채 (양수면 B 유리, 음수면 A 유리)
 *      최종 순부채 = 마통 잔액 − 남는 현금
 *  · 이 서비스는 투자·대출 자문이 아닌 참고용 시뮬레이션입니다. 실제 이자는 금융기관의 결산일·원 단위 처리에 따라
 *    몇 원 차이가 날 수 있습니다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-27',
    daysPerYear: 365,
    maxMonths: 600,            // 완납 시뮬레이션 상한(50년)
    maxInstallMonths: 360,     // 할부 개월 상한(30년)
    maxBalance: 100000000000,  // 1,000억 원
    maxRateE5: 100000          // 연 100%
  };

  /* ── 정수 도우미 ─────────────────────────────────────────── */
  function toNum(v) {
    var n = Number(String(v == null ? '' : v).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }
  function toInt(v) {
    var n = Math.round(toNum(v));
    return isFinite(n) ? n : 0;
  }
  function floorInt(v) {
    var n = Math.floor(toNum(v));
    return isFinite(n) ? n : 0;
  }
  function rateE5(pct) {
    var n = toNum(pct);
    if (n <= 0) return 0;
    return Math.round(n * 1000);
  }
  // 양의 정수 나눗셈 몫(내림) — 정수 % 로 정확히 계산
  function divFloor(a, b) {
    if (!b) return 0;
    var r = a % b;
    return (a - r) / b;
  }
  function mulDivRound(a, b, d) {
    a = toInt(a); b = toInt(b); d = toInt(d);
    if (!d) return 0;
    var prod = a * b;
    var neg = (prod < 0) !== (d < 0);
    var ap = Math.abs(prod), dp = Math.abs(d);
    var r = ap % dp;
    var q = (ap - r) / dp;
    if (r * 2 >= dp) q += 1;
    return neg ? -q : q;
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
  // a × b × c ÷ d, 내림 — 이자 계산(큰 곱도 BigInt 로 정확히)
  function mul3DivFloor(a, b, c, d) {
    a = Math.abs(toInt(a)); b = Math.abs(toInt(b)); c = Math.abs(toInt(c)); d = Math.abs(toInt(d));
    if (!a || !b || !c || !d) return 0;
    if (a * b <= 9007199254740991 && (a * b) * c <= 9007199254740991) {
      var prod = a * b * c;
      var r = prod % d;
      return (prod - r) / d;
    }
    if (typeof BigInt === 'function') return Number((BigInt(a) * BigInt(b) * BigInt(c)) / BigInt(d));
    return Math.floor(a * b * c / d);
  }

  /* ── 날짜(월별 일수) ─────────────────────────────────────── */
  var YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  function parseYmd(s) {
    var m = YMD_RE.exec(String(s || ''));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }
  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  function addMonthsUtc(p, k) {
    var total = (p.m - 1) + k;
    var ny = p.y + Math.floor(total / 12);
    var nm = ((total % 12) + 12) % 12 + 1;
    var nd = Math.min(p.d, daysInMonth(ny, nm));
    return Date.UTC(ny, nm - 1, nd);
  }
  // 시작일부터 k번째 달까지의 일수 (k = 1..count)
  function monthDaysAt(start, k) {
    var p = parseYmd(start);
    if (!p) return 30; // 날짜가 없으면 30일로 간주(문서화)
    return Math.round((addMonthsUtc(p, k) - addMonthsUtc(p, k - 1)) / 86400000);
  }
  function monthDayCounts(start, count) {
    var out = [];
    for (var k = 1; k <= count; k++) out.push(monthDaysAt(start, k));
    return out;
  }

  // 이자: 잔액 × 연금리(rateE5) × 일수 ÷ (100000 × 365), 원 미만 절사
  function interestFor(balance, rateE5v, days) {
    if (balance <= 0 || rateE5v <= 0 || days <= 0) return 0;
    return mul3DivFloor(balance, rateE5v, days, 100000 * 365);
  }

  function str(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return max && s.length > max ? s.slice(0, max) : s;
  }
  function rid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ── 무이자 할부 한 건 ───────────────────────────────────── */
  function parseInstallment(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var amount = Math.min(Math.max(0, floorInt(raw.amount)), RULES.maxBalance);
    var months = Math.floor(toNum(raw.months));
    var remaining = Math.floor(toNum(raw.remaining));
    if (!(months > 0)) months = 0;
    if (months > RULES.maxInstallMonths) months = RULES.maxInstallMonths;
    if (remaining < 0) remaining = 0;
    if (remaining > months) remaining = months;
    var paidCount = months - remaining;
    var monthlyPay = months > 0 ? mulDivRound(amount, 1, months) : 0;
    var lastPay = months > 0 ? Math.max(0, amount - monthlyPay * (months - 1)) : 0;
    var payments = [];
    for (var j = paidCount + 1; j <= months; j++) {
      payments.push(j === months ? lastPay : monthlyPay);
    }
    var remainingBalance = 0;
    payments.forEach(function (p) { remainingBalance += p; });
    return {
      id: str(raw.id, 40) || rid('i'),
      name: str(raw.name, 40) || '무이자 할부',
      amount: amount,
      months: months,
      remaining: remaining,
      monthlyPay: monthlyPay,
      remainingBalance: remainingBalance,
      payments: payments
    };
  }

  /* ── 1) 시나리오 비교: A 선결제 vs B 무이자 유지 + 현금 마통 예치 ── */
  function compareScenarios(input) {
    input = input && typeof input === 'object' ? input : {};
    var errors = [], warnings = [];

    var cash = floorInt(input.cash);
    var od = floorInt(input.odBalance);
    var rateE = rateE5(input.odRatePct);
    var feeE = rateE5(input.prepayFeePct);
    if (cash < 0) { errors.push('보유 현금은 0 이상이어야 합니다'); cash = 0; }
    if (od < 0) { errors.push('마이너스통장 잔액은 0 이상이어야 합니다'); od = 0; }
    if (cash > RULES.maxBalance || od > RULES.maxBalance) errors.push('금액이 너무 큽니다(1,000억 원 이하)');
    if (input.odRatePct != null && toNum(input.odRatePct) < 0) errors.push('마통 금리는 0 이상이어야 합니다');
    if (rateE > RULES.maxRateE5) errors.push('마통 금리가 너무 큽니다(연 100% 이하)');
    if (feeE > RULES.maxRateE5) errors.push('선결제 수수료율이 너무 큽니다(연 100% 이하)');

    var rawItems = Array.isArray(input.installments) ? input.installments : [];
    rawItems.forEach(function (r, i) {
      var it = parseInstallment(r);
      if (it.remaining > 0 && it.months <= 0) errors.push((it.name || ('할부 ' + (i + 1))) + ': 개월 수를 입력하세요');
      if (toNum(r.amount) < 0 || toNum(r.months) < 0 || toNum(r.remaining) < 0) errors.push((it.name || ('할부 ' + (i + 1))) + ': 할부 금액·개월·잔여 회차는 0 이상이어야 합니다');
    });
    if (errors.length) return { ok: false, errors: errors, warnings: warnings };

    var items = rawItems.map(parseInstallment).filter(function (it) { return it.remaining > 0 && it.remainingBalance > 0; });

    var horizon = 0;
    items.forEach(function (it) { if (it.remaining > horizon) horizon = it.remaining; });
    if (horizon > RULES.maxInstallMonths) horizon = RULES.maxInstallMonths;

    var days = monthDayCounts(input.startDate, horizon);
    var totalDays = 0;
    days.forEach(function (d) { totalDays += d; });

    // 매달 할부로 내는 돈(월 할부금 합) — 시나리오 A에서는 마통 상환 재원
    var monthlyFreed = [];
    for (var t = 0; t < horizon; t++) {
      var sum = 0;
      items.forEach(function (it) { if (t < it.payments.length) sum += it.payments[t]; });
      monthlyFreed.push(sum);
    }
    var totalRemaining = 0;
    items.forEach(function (it) { totalRemaining += it.remainingBalance; });
    var prepayFee = mulDivFloor(totalRemaining, feeE, 100000);
    var prepayTotal = totalRemaining + prepayFee;

    // 시나리오 A: 지금 전액 선결제
    var cashLeftA = cash - prepayTotal;
    var balA, extraA;
    if (cashLeftA >= 0) {
      balA = Math.max(0, od - cashLeftA);
      extraA = Math.max(0, cashLeftA - od);
    } else {
      balA = od + (-cashLeftA);
      extraA = 0;
      warnings.push('보유 현금이 선결제 금액보다 ' + fmtInt(-cashLeftA) + '원 부족해, 부족분을 마이너스통장에서 인출해 선결제하는 것으로 계산했습니다.');
    }
    var startA = balA;

    // 시나리오 B: 무이자 유지 + 현금 마통 예치
    var balB = Math.max(0, od - cash);
    var extraB = Math.max(0, cash - od);
    var startB = balB;

    var schedule = [];
    var intA = 0, intB = 0, cashAccumA = 0;
    for (var m = 0; m < horizon; m++) {
      var d = days[m];
      var freed = monthlyFreed[m];

      // A
      var aStart = balA;
      var aInt = interestFor(balA, rateE, d);
      balA += aInt;
      intA += aInt;
      var aPay = Math.min(freed, balA);
      balA -= aPay;
      var leftover = freed - aPay;
      if (leftover > 0) cashAccumA += leftover;

      // B — 할부금(freed)은 0% 할부로 나가므로 마통 상환은 없다
      var bStart = balB;
      var bInt = interestFor(balB, rateE, d);
      balB += bInt;
      intB += bInt;

      schedule.push({
        month: m + 1, days: d,
        aStart: aStart, aInterest: aInt, aPayment: aPay, aEnd: balA,
        bStart: bStart, bInterest: bInt, bInstallment: freed, bEnd: balB,
        diffEnd: balA - balB
      });
    }

    var netEndA = balA - extraA - cashAccumA;
    var netEndB = balB - extraB;
    var netBenefitB = netEndA - netEndB; // 양수 → B(유지+예치) 유리
    var interestDiff = intA - intB;      // 양수 → A가 이자를 더 냄
    var better = netBenefitB > 0 ? 'B' : netBenefitB < 0 ? 'A' : 'same';
    var dailySaving = totalDays > 0 ? mulDivRound(Math.abs(netBenefitB), 1, totalDays) : 0;

    if (!items.length) {
      warnings.push('잔여 회차가 있는 무이자 할부가 없어 비교할 시나리오가 없습니다. 할부를 추가해 주세요.');
    }
    if (od === 0 && items.length) {
      warnings.push('마이너스통장 잔액이 0원이면 이자가 붙지 않아 두 시나리오의 차이가 없습니다.');
    }
    if (items.length && rateE === 0 && od > 0) {
      warnings.push('마통 금리가 0%면 이자 차이가 없습니다.');
    }

    return {
      ok: true, errors: errors, warnings: warnings,
      horizonMonths: horizon, totalDays: totalDays,
      items: items,
      totalRemaining: totalRemaining, prepayFee: prepayFee, prepayTotal: prepayTotal,
      monthlyFreed: monthlyFreed,
      scenarioA: {
        startBalance: startA, extraCash: extraA, cashAccum: cashAccumA,
        interestTotal: intA, endBalance: balA, netEnd: netEndA
      },
      scenarioB: {
        startBalance: startB, extraCash: extraB,
        interestTotal: intB, endBalance: balB, netEnd: netEndB
      },
      netBenefitB: netBenefitB,
      interestDiff: interestDiff,
      dailySaving: dailySaving,
      dailyInterestNow: interestFor(od, rateE, 1),
      better: better,
      schedule: schedule
    };
  }

  /* ── 2) 다중 부채 완납 로드맵: 눈덩이 vs 눈사태 ───────────── */
  function sanitizeDebt(raw, i) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var ratePct = Math.max(0, toNum(raw.ratePct));
    return {
      id: str(raw.id, 40) || rid('d'),
      name: str(raw.name, 40) || ('부채 ' + (i + 1)),
      balance: Math.min(Math.max(0, floorInt(raw.balance)), RULES.maxBalance),
      ratePct: ratePct,
      rateE5: rateE5(ratePct),
      minPay: Math.min(Math.max(0, floorInt(raw.minPay)), RULES.maxBalance)
    };
  }

  function simulatePayoff(debts, extra, startDate, strategy) {
    var list = debts.map(function (d) {
      return { id: d.id, name: d.name, balance: d.balance, rateE5: d.rateE5, minPay: d.minPay, payoffMonth: 0 };
    });
    var schedule = [], payoffOrder = [];
    var totalInterest = 0, month = 0;
    while (month < RULES.maxMonths) {
      var active = list.filter(function (d) { return d.balance > 0; });
      if (!active.length) break;
      month++;
      var days = monthDaysAt(startDate, month);
      var interestMonth = 0;
      active.forEach(function (d) {
        var it = interestFor(d.balance, d.rateE5, days);
        d.balance += it;
        interestMonth += it;
      });
      totalInterest += interestMonth;

      var budget = extra;
      active.forEach(function (d) { budget += d.minPay; });
      var paid = 0;
      // 1) 최소 상환액
      active.forEach(function (d) {
        var pay = Math.min(d.minPay, d.balance);
        d.balance -= pay;
        paid += pay;
      });
      // 2) 남은 예산 → 우선순위 부채에 집중
      var left = budget - paid;
      var order = active.filter(function (d) { return d.balance > 0; }).sort(
        strategy === 'avalanche'
          ? function (a, b) { return (b.rateE5 - a.rateE5) || (a.balance - b.balance) || (a.id < b.id ? -1 : 1); }
          : function (a, b) { return (a.balance - b.balance) || (b.rateE5 - a.rateE5) || (a.id < b.id ? -1 : 1); }
      );
      for (var k = 0; k < order.length && left > 0; k++) {
        var dd = order[k];
        var p = Math.min(left, dd.balance);
        dd.balance -= p;
        left -= p;
        paid += p;
      }
      active.forEach(function (d) {
        if (d.balance <= 0 && !d.payoffMonth) {
          d.balance = 0;
          d.payoffMonth = month;
          payoffOrder.push({ id: d.id, name: d.name, month: month });
        }
      });
      var remain = 0;
      list.forEach(function (d) { remain += d.balance; });
      schedule.push({ month: month, days: days, interest: interestMonth, payment: paid, balance: remain });
    }
    var complete = list.every(function (d) { return d.balance <= 0; });
    var initial = 0;
    debts.forEach(function (d) { initial += d.balance; });
    return {
      strategy: strategy,
      months: month,
      complete: complete,
      initialBalance: initial,
      totalInterest: totalInterest,
      totalPaid: totalInterest + initial,
      schedule: schedule,
      payoffOrder: payoffOrder
    };
  }

  function payoffPlan(input) {
    input = input && typeof input === 'object' ? input : {};
    var errors = [], warnings = [];
    var extra = floorInt(input.extra);
    if (toNum(input.extra) < 0) { errors.push('추가 월 상환액은 0 이상이어야 합니다'); }
    if (extra > RULES.maxBalance) errors.push('추가 월 상환액이 너무 큽니다');

    var rawDebts = Array.isArray(input.debts) ? input.debts : [];
    var debts = [];
    rawDebts.forEach(function (r, i) {
      var d = sanitizeDebt(r, i);
      if (toNum(r.balance) < 0) errors.push(d.name + ': 잔액은 0 이상이어야 합니다');
      if (d.rateE5 > RULES.maxRateE5) errors.push(d.name + ': 금리가 너무 큽니다(연 100% 이하)');
      if (toNum(r.minPay) < 0) errors.push(d.name + ': 월 최소 상환액은 0 이상이어야 합니다');
      if (d.balance > 0) debts.push(d);
    });
    if (!debts.length && !errors.length) errors.push('잔액이 있는 부채를 하나 이상 입력하세요');
    if (errors.length) return { ok: false, errors: errors, warnings: warnings };

    var totalMin = 0;
    debts.forEach(function (d) { totalMin += d.minPay; });
    var budget = totalMin + extra;
    if (budget <= 0) {
      errors.push('월 최소 상환액과 추가 상환액이 모두 0입니다. 상환액을 입력하세요');
      return { ok: false, errors: errors, warnings: warnings };
    }
    var firstDays = monthDaysAt(input.startDate, 1);
    var firstInterest = 0;
    debts.forEach(function (d) { firstInterest += interestFor(d.balance, d.rateE5, firstDays); });
    if (budget <= firstInterest) {
      errors.push('월 상환액 ' + fmtInt(budget) + '원이 한 달 이자 ' + fmtInt(firstInterest) + '원보다 작거나 같아 원금이 줄지 않습니다. 추가 상환액을 늘려 주세요.');
      return { ok: false, errors: errors, warnings: warnings };
    }

    var snowball = simulatePayoff(debts, extra, input.startDate, 'snowball');
    var avalanche = simulatePayoff(debts, extra, input.startDate, 'avalanche');
    if (!snowball.complete || !avalanche.complete) {
      warnings.push('50년(600개월) 안에 다 갚지 못해 시뮬레이션을 600개월에서 멈췄습니다. 상환액을 늘려 보세요.');
    }
    return {
      ok: true, errors: errors, warnings: warnings,
      totalBudget: budget, totalMin: totalMin, extra: extra,
      snowball: snowball, avalanche: avalanche,
      diff: { months: snowball.months - avalanche.months, interest: snowball.totalInterest - avalanche.totalInterest }
    };
  }

  /* ── 3) 백업 ─────────────────────────────────────────────── */
  function sanitizeCompare(c) {
    c = c && typeof c === 'object' ? c : {};
    return {
      cash: Math.max(0, floorInt(c.cash)),
      odBalance: Math.max(0, floorInt(c.odBalance)),
      odRatePct: Math.max(0, toNum(c.odRatePct)),
      prepayFeePct: Math.max(0, toNum(c.prepayFeePct)),
      installments: (Array.isArray(c.installments) ? c.installments : []).map(function (r) { return parseInstallment(r); })
    };
  }
  function sanitizePayoff(p) {
    p = p && typeof p === 'object' ? p : {};
    return {
      extra: Math.max(0, floorInt(p.extra)),
      debts: (Array.isArray(p.debts) ? p.debts : []).map(function (r, i) { var d = sanitizeDebt(r, i); return { id: d.id, name: d.name, balance: d.balance, ratePct: d.ratePct, minPay: d.minPay }; })
    };
  }
  function toBackup(state) {
    state = state && typeof state === 'object' ? state : {};
    return {
      app: 'overdraft-payoff',
      v: 1,
      exportedAt: new Date().toISOString(),
      compare: sanitizeCompare(state.compare),
      payoff: sanitizePayoff(state.payoff)
    };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text == null ? '' : text)); }
    catch (e) { return { ok: false, error: 'JSON 파일을 읽지 못했습니다', state: null }; }
    if (!data || typeof data !== 'object' || (data.app !== 'overdraft-payoff' && !data.compare && !data.payoff)) {
      return { ok: false, error: '무이자 할부·마통 계산기 백업 파일이 아닙니다', state: null };
    }
    return { ok: true, error: '', state: { compare: sanitizeCompare(data.compare), payoff: sanitizePayoff(data.payoff) } };
  }

  /* ── 예시 데이터 (일반적인 수치) ──────────────────────────── */
  function sampleState() {
    return {
      v: 1,
      compare: {
        cash: 3000000, odBalance: 10000000, odRatePct: 5.5, prepayFeePct: 0,
        installments: [
          { id: 'i1', name: '가전 무이자 할부', amount: 1800000, months: 6, remaining: 4 },
          { id: 'i2', name: '휴대폰 할부', amount: 1200000, months: 12, remaining: 6 }
        ]
      },
      payoff: {
        extra: 300000,
        debts: [
          { id: 'd1', name: '마이너스통장', balance: 10000000, ratePct: 5.5, minPay: 200000 },
          { id: 'd2', name: '신용카드 할부', balance: 2000000, ratePct: 14.0, minPay: 100000 },
          { id: 'd3', name: '자동차 할부', balance: 8000000, ratePct: 4.5, minPay: 250000 }
        ]
      }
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
    RULES: RULES,
    toNum: toNum, toInt: toInt, floorInt: floorInt, rateE5: rateE5,
    divFloor: divFloor, mulDivRound: mulDivRound, mulDivFloor: mulDivFloor, mul3DivFloor: mul3DivFloor,
    parseYmd: parseYmd, monthDaysAt: monthDaysAt, monthDayCounts: monthDayCounts,
    interestFor: interestFor,
    parseInstallment: parseInstallment,
    compareScenarios: compareScenarios,
    payoffPlan: payoffPlan,
    sanitizeCompare: sanitizeCompare, sanitizePayoff: sanitizePayoff, sanitizeDebt: sanitizeDebt,
    toBackup: toBackup, parseBackup: parseBackup, sampleState: sampleState,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.OverdraftPayoff = api;
})(typeof window !== 'undefined' ? window : globalThis);
