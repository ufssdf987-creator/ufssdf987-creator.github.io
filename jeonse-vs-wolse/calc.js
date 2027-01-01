/*!
 * calc.js — 2027 전세 vs 월세 총주거비 · 적정 월세(전월세 전환율) · 손익분기 계산 엔진
 * ---------------------------------------------------------------------------
 * DOM에 의존하지 않는 순수 모듈입니다. 화면(app.js)과 테스트(QuickJS)가 같은 코드를 씁니다.
 *
 * [1] 비교 모델 — 원금은 비용이 아닙니다.
 *   전세 월 비용 = 전세대출 이자 + 자기자본 기회비용 + 전세보증료(월 환산)
 *   월세 월 비용 = 월세 + 월세보증금 이자·기회비용 − 월세 세액공제(월 환산)
 *   → 전세보증금과 월세보증금은 계약이 끝나면 돌아오므로 비용에서 빼고,
 *     그 돈을 굴렸다면 받았을 수익(기회비용)만 비용으로 셉니다.
 *   → 자기자본은 '예금 기회비용 수익률'로, 빌린 돈은 '대출 금리'로 계산합니다.
 *
 * [2] 전월세 전환율·적정 월세 — 주택임대차보호법 제7조의2, 같은 법 시행령 제9조
 *   법정 상한 = min(연 10%, 한국은행 기준금리 + 연 2%p)
 *   기준금리 3.25%(2026.11.26 금통위) → 법정 상한 5.25%
 *   계약서 전환율 = 월세 × 12 ÷ (전세보증금 − 월세보증금) × 100
 *   ※ 법정 상한은 '존속 중인 계약'에서 보증금을 월세로 바꿀 때의 상한입니다.
 *     새 계약의 월세 수준 자체를 규제하는 값은 아니므로, 이 앱은 '계약 월세가
 *     법정 환산액보다 비싼지 싼지'를 보는 기준으로 씁니다.
 *
 * [3] 월세 세액공제 — 조세특례제한법 제95조의2 (2027년 지급분, 2028년 초 연말정산)
 *   대상: 과세기간 종료일 현재 무주택 세대주(또는 세대원 예외), 총급여 8,000만원 이하
 *        + 종합소득금액 7,000만원 이하
 *   공제율: 총급여 5,500만원 이하이면서 종합소득금액 4,500만원 이하 → 17%
 *           그 밖의 대상자 → 15%
 *           2027~2029년 청년(15~34세, 군복무 기간 차감)은 소득과 무관하게 17%(최대 238만원)
 *   한도: 2027-01-01 지급분부터 월세액 연 1,400만원 (2026년 지급분은 연 1,000만원)
 *   지방소득세: 소득세 감소액의 10% (지방세법 제103조의13) → 실효 18.7% / 16.5%
 *   주말부부는 각자 공제 가능(2027 개정). 이 앱은 한 사람 기준으로만 계산합니다.
 *   ※ 총급여 5,500만원 이하 근로자는 근로소득금액이 4,500만원 이하가 되어
 *     두 요건이 함께 충족됩니다(근로소득공제 반영). 근로소득 외 소득이 크면 달라질 수 있습니다.
 *   ※ 산출세액이 공제액보다 적으면 공제는 산출세액까지만 되고 이월되지 않습니다.
 *   ※ 주택 요건(국민주택규모 85㎡ 이하 또는 기준시가 4억원 이하)과
 *     계약서 주소 = 주민등록 주소 요건은 별도로 충족해야 합니다.
 *
 * [4] 전세보증료율 기본값 — HUG 전세보증금반환보증 요율표
 *   2억 초과~5억원, 부채비율 80% 이하: 아파트 0.107% / 아파트 외 0.124%
 *   (2025.3.31 신청분부터 적용되는 요율표, 앱 32호 jeonse-safety 와 동일 기준)
 *
 * [5] 참고 금리 — 한국은행 「금융시장 동향」 2026.10 예금은행 신규취급액 평균
 *   전세자금대출 4.63%, 주택담보대출 4.98% / 버팀목 전세자금대출 3.20% 수준
 *
 * 모든 결과는 참고용 모의 계산입니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.JVCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DATA_DATE = "2027-01-01";

  var RULE = {
    year: 2027,
    verifiedAt: DATA_DATE,

    /* 전월세 전환율 */
    bokBase: 3.25,        // 한국은행 기준금리 (2026-11-26)
    legalAdd: 2.0,        // 시행령 제9조 제2항
    legalMax: 10.0,       // 시행령 제9조 제1항 (연 1할)

    /* 자주 쓰는 금리 (연 %) */
    loan: {
      current: 4.63,      // 은행권 전세자금대출 신규취급 평균 (2026.10)
      butimok: 3.20,      // 버팀목 전세자금대출 (소득·보증금 구간별 1.9~3.5%)
      mortgage: 4.98,     // 은행권 주택담보대출 신규취급 평균 (2026.10)
      depositLoan: 4.50,  // 월세보증금 담보대출 가정값
      saving: 3.00        // 예금 기회비용 기본 가정
    },

    /* 월세 세액공제 (2027-01-01 지급분부터) */
    tax: {
      salaryLow: 55000000,
      salaryCap: 80000000,
      incomeLow: 45000000,
      incomeCap: 70000000,
      rateLow: 0.17,
      rateHigh: 0.15,
      cap: 14000000,          // 2027년 지급분부터 연 1,400만원
      cap2026: 10000000,      // 2026년 지급분까지
      local: 0.10,
      youthRate: 0.17,        // 2027~2029년 청년(15~34세·군복무 차감)은 소득 무관 17%
      youthFrom: 2027,
      youthTo: 2029,
      youthMaxCredit: 2380000 // 1,400만원 × 17%
    },

    /* HUG 전세보증금반환보증 요율 (보증금 구간 × 부채비율 구간) */
    hug: {
      bands: [
        { max: 100000000, apt: [0.00097, 0.00117, 0.00137], other: [0.00111, 0.00142, 0.00172] },
        { max: 200000000, apt: [0.00102, 0.00124, 0.00146], other: [0.00117, 0.00151, 0.00184] },
        { max: 500000000, apt: [0.00107, 0.00131, 0.00154], other: [0.00124, 0.00161, 0.00197] },
        { max: Infinity, apt: [0.00113, 0.00138, 0.00164], other: [0.00132, 0.00172, 0.00211] }
      ],
      bandLabels: ["1억원 이하", "1억 초과~2억원", "2억 초과~5억원", "5억원 초과"],
      ratioLabels: ["부채비율 80% 이하", "80% 초과~90% 이하", "90% 초과"],
      ratioMax: [0.8, 0.9, Infinity]
    },

    /* 시장 전환율 참고값 */
    market: [
      { id: "seoul-apt", label: "서울 아파트", rate: 4.31, note: "KB부동산 2026.10" },
      { id: "seoul", label: "서울 전체", rate: 4.50, note: "서울시 2026년 3분기" },
      { id: "hug", label: "HUG 기준", rate: 6.40, note: "2026.1.30부터" },
      { id: "national", label: "전국 주택", rate: 6.60, note: "한국부동산원 2025.12" }
    ],

    judicial: 0.05        // 주택임대차보호법 제7조(차임 증액 5% 상한) 참고
  };

  var MONTHS = 12;

  /* ── 숫자 유틸 ─────────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === "number" ? v : parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function money(v) {
    var n = num(v, 0);
    return n > 0 ? n : 0;
  }
  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }
  function floor(v) {
    return Math.floor(num(v) + 1e-7);
  }
  function round(n, unit) {
    var u = unit || 1;
    return Math.round(num(n) / u) * u;
  }

  /* ── 1. 법정 전월세 전환율 ────────────────────────────────── */
  /**
   * legalInfo(baseRate)
   *  - 반환 = { base, add, byBase, legalMax, rate, limitedByBase }
   *  - rate = min(연 10%, 기준금리 + 2%p)
   */
  function legalInfo(baseRate) {
    var base = baseRate === undefined || baseRate === null || baseRate === ""
      ? RULE.bokBase : num(baseRate, RULE.bokBase);
    var byBase = base + RULE.legalAdd;
    return {
      base: base,
      add: RULE.legalAdd,
      byBase: byBase,
      legalMax: RULE.legalMax,
      rate: Math.min(RULE.legalMax, byBase),
      limitedByBase: byBase <= RULE.legalMax
    };
  }

  /**
   * 전환율로 보증금 차액을 월세로 환산
   * 월세 = (전세보증금 − 월세보증금) × 전환율 ÷ 12
   */
  function monthlyFromGap(jeonse, deposit, rate) {
    var gap = Math.max(0, money(jeonse) - money(deposit));
    return gap * clamp(num(rate, 0), 0, 100) / 100 / MONTHS;
  }

  /** 계약 월세를 전환율로 환산: 전환율 = 월세 × 12 ÷ 보증금 차액 × 100 */
  function impliedRate(jeonse, deposit, rent) {
    var gap = Math.max(0, money(jeonse) - money(deposit));
    if (gap <= 0) return null;
    return money(rent) * MONTHS / gap * 100;
  }

  /* ── 2. 월세 세액공제 ─────────────────────────────────────── */
  /**
   * taxCredit(o)
   *  o = { salary, homeless, monthlyRent, income }
   *  - salary   : 총급여 (연)
   *  - homeless : 무주택 세대주 여부 (기본 true)
   *  - income   : 종합소득금액 (없으면 총급여로 판정)
   *  - 반환 = { eligible, rate, rateLabel, annualRent, base, capped, credit, local, total, monthly }
   */
  function taxCredit(o) {
    o = o || {};
    var salary = money(o.salary);
    var income = o.income === undefined || o.income === null || o.income === ""
      ? null : money(o.income);
    var homeless = o.homeless === undefined || o.homeless === null ? true : !!o.homeless;
    var monthlyRent = money(o.monthlyRent);
    var annualRent = monthlyRent * MONTHS;
    var year = Number(o.year) === 2026 ? 2026 : 2027;
    var cap = year >= 2027 ? RULE.tax.cap : RULE.tax.cap2026;
    var youth = !!o.youth && year >= RULE.tax.youthFrom && year <= RULE.tax.youthTo;

    var salaryOk = salary <= RULE.tax.salaryCap;
    var incomeOk = income === null ? true : income <= RULE.tax.incomeCap;
    var eligible = homeless && salaryOk && incomeOk && salary > 0;

    var low = salary <= RULE.tax.salaryLow && (income === null || income <= RULE.tax.incomeLow);
    var rate = eligible ? ((low || youth) ? RULE.tax.rateLow : RULE.tax.rateHigh) : 0;

    var base = Math.min(annualRent, cap);
    var credit = floor(base * rate);
    var local = floor(credit * RULE.tax.local);
    var total = credit + local;
    var maxCredit = floor(cap * rate);

    return {
      eligible: eligible,
      homeless: homeless,
      salaryOk: salaryOk,
      incomeOk: incomeOk,
      salary: salary,
      income: income,
      year: year,
      youth: youth,
      cap: cap,
      rate: rate,
      rateLabel: !eligible ? "대상 아님" : (low ? "17%" : (youth ? "청년 17%" : "15%")),
      low: eligible && low,
      annualRent: annualRent,
      base: base,
      capped: annualRent > cap,
      capLeft: Math.max(0, cap - base),
      credit: credit,
      local: local,
      total: total,
      monthly: total / MONTHS,
      maxCredit: maxCredit + floor(maxCredit * RULE.tax.local),
      effTax: rate * (1 + RULE.tax.local)
    };
  }

  /* ── 3. 전세보증료율 (HUG 요율표) ─────────────────────────── */
  /**
   * guessHugRate(o)
   *  o = { deposit, apartment, debtRatio }
   *  - debtRatio: (보증금 + 선순위) ÷ 주택가액. 없으면 0.8(80% 이하)로 봅니다.
   *  - 반환 = { rate(%), bandLabel, ratioLabel, apartment }
   */
  function guessHugRate(o) {
    o = o || {};
    var deposit = money(o.deposit);
    var apartment = !!o.apartment;
    var ratio = o.debtRatio === undefined || o.debtRatio === null ? 0.8 : clamp(num(o.debtRatio), 0, 3);

    var bi = RULE.hug.bands.length - 1;
    for (var i = 0; i < RULE.hug.bands.length; i++) {
      if (deposit <= RULE.hug.bands[i].max) { bi = i; break; }
    }
    var ri = RULE.hug.ratioMax.length - 1;
    for (var k = 0; k < RULE.hug.ratioMax.length; k++) {
      if (ratio <= RULE.hug.ratioMax[k]) { ri = k; break; }
    }
    var table = apartment ? RULE.hug.bands[bi].apt : RULE.hug.bands[bi].other;
    var rate = table[ri] * 100;
    return {
      rate: Math.round(rate * 1000) / 1000,
      bandLabel: RULE.hug.bandLabels[bi],
      ratioLabel: RULE.hug.ratioLabels[ri],
      apartment: apartment
    };
  }

  /* ── 4. 전세 vs 월세 비교 ─────────────────────────────────── */
  /**
   * compare(o)
   *  o = {
   *    jeonse, cash, jeonseRate, feeRate,      // 전세: 보증금, 보유 현금, 대출금리(%), 보증료율(%)
   *    deposit, rent, depositLoan, depositLoanRate, // 월세: 보증금, 월세, 보증금 대출액, 대출금리(%)
   *    savingRate, salary, homeless, years, year, youth
   *  }
   *  - 반환: 두 쪽 월 비용과 차액, 기간 누적, 세액공제 내역
   */
  function compare(o) {
    o = o || {};
    var jeonse = money(o.jeonse);
    var cash = money(o.cash);
    var jeonseRate = clamp(num(o.jeonseRate), 0, 30);
    var feeRate = clamp(num(o.feeRate), 0, 5);

    var deposit = money(o.deposit);
    var rent = money(o.rent);
    var depositLoan = clamp(num(o.depositLoan), 0, deposit);
    var depositLoanRate = clamp(num(o.depositLoanRate), 0, 30);

    var savingRate = clamp(num(o.savingRate, RULE.loan.saving), 0, 30);
    var salary = money(o.salary);
    var homeless = o.homeless === undefined || o.homeless === null ? true : !!o.homeless;
    var years = clamp(Math.round(num(o.years, 2)), 1, 10);
    var months = years * MONTHS;

    /* 전세 */
    var jeonseLoan = Math.max(0, jeonse - cash);
    var jeonseEquity = Math.max(0, jeonse - jeonseLoan);
    var jeonseInterest = jeonseLoan * jeonseRate / 100 / MONTHS;
    var jeonseOpp = jeonseEquity * savingRate / 100 / MONTHS;
    var guaranteeAnnual = jeonse * feeRate / 100;
    var guaranteeMonthly = guaranteeAnnual / MONTHS;
    var jeonseMonthly = jeonseInterest + jeonseOpp + guaranteeMonthly;

    /* 월세 */
    var depositEquity = Math.max(0, deposit - depositLoan);
    var depositInterest = depositLoan * depositLoanRate / 100 / MONTHS;
    var depositOpp = depositEquity * savingRate / 100 / MONTHS;
    var depositCost = depositInterest + depositOpp;
    var credit = taxCredit({ salary: salary, homeless: homeless, monthlyRent: rent, year: o.year, youth: o.youth });
    var rentMonthly = rent + depositCost - credit.monthly;

    /* 차액: 양수면 월세가 더 비쌈(전세 유리) */
    var diff = rentMonthly - jeonseMonthly;
    var cheaper = Math.abs(diff) < 500 ? "same" : (diff > 0 ? "jeonse" : "rent");

    return {
      jeonse: jeonse,
      cash: cash,
      jeonseRate: jeonseRate,
      feeRate: feeRate,
      jeonseLoan: jeonseLoan,
      jeonseEquity: jeonseEquity,
      jeonseInterest: jeonseInterest,
      jeonseInterestAnnual: jeonseInterest * MONTHS,
      jeonseOpp: jeonseOpp,
      jeonseOppAnnual: jeonseOpp * MONTHS,
      guaranteeAnnual: guaranteeAnnual,
      guaranteeMonthly: guaranteeMonthly,
      guaranteeTotal: guaranteeAnnual * years,
      jeonseMonthly: jeonseMonthly,

      deposit: deposit,
      rent: rent,
      depositLoan: depositLoan,
      depositLoanRate: depositLoanRate,
      depositEquity: depositEquity,
      depositInterest: depositInterest,
      depositOpp: depositOpp,
      depositCost: depositCost,
      rentCashMonthly: rent + depositCost,
      credit: credit,
      creditTotal: credit.total * years,
      rentMonthly: rentMonthly,

      savingRate: savingRate,
      salary: salary,
      homeless: homeless,
      years: years,
      year: credit.year,
      youth: credit.youth,
      creditCap: credit.cap,
      months: months,

      diff: diff,
      diffAnnual: diff * MONTHS,
      diffTotal: diff * months,
      cheaper: cheaper,
      monthlyGap: Math.abs(diff),
      jeonseTotal: jeonseMonthly * months,
      rentTotal: rentMonthly * months,
      empty: jeonse <= 0 && deposit <= 0
    };
  }

  /**
   * periods(o) — 1~4년 누적 비교
   * 반환 = [{ years, months, jeonseTotal, rentTotal, diffTotal, jeonseMonthly, rentMonthly }]
   */
  function periods(o) {
    var base = compare(o);
    var out = [];
    for (var y = 1; y <= 4; y++) {
      var months = y * MONTHS;
      out.push({
        years: y,
        months: months,
        jeonseMonthly: base.jeonseMonthly,
        rentMonthly: base.rentMonthly,
        jeonseTotal: base.jeonseMonthly * months,
        rentTotal: base.rentMonthly * months,
        diffTotal: base.diff * months,
        cheaper: base.cheaper
      });
    }
    return out;
  }

  /* ── 5. 적정 월세 판정 (전환율) ───────────────────────────── */
  /**
   * conversion(o)
   *  o = { jeonse, deposit, rent, baseRate }
   *  - 반환: { gap, legalRate, legalMonthly, impliedRate, verdict, label, diffMonthly, rows }
   *  - verdict: 'low' | 'proper' | 'high' | 'none'
   */
  function conversion(o) {
    o = o || {};
    var jeonse = money(o.jeonse);
    var deposit = money(o.deposit);
    var rent = money(o.rent);
    var gap = Math.max(0, jeonse - deposit);
    var info = legalInfo(o.baseRate);
    var legalMonthly = monthlyFromGap(jeonse, deposit, info.rate);
    var implied = impliedRate(jeonse, deposit, rent);

    var verdict = "none";
    var label = "비교 불가";
    if (gap > 0 && rent > 0) {
      if (implied < info.rate * 0.95) { verdict = "low"; label = "적정 이하"; }
      else if (implied <= info.rate * 1.05) { verdict = "proper"; label = "적정 범위"; }
      else { verdict = "high"; label = "법정 환산 초과"; }
    } else if (gap > 0 && rent <= 0) {
      label = "월세 없음";
    } else if (gap <= 0) {
      label = "보증금 차액 없음";
    }

    var rows = RULE.market.map(function (m) {
      var monthly = monthlyFromGap(jeonse, deposit, m.rate);
      return {
        id: m.id,
        label: m.label,
        note: m.note,
        rate: m.rate,
        monthly: monthly,
        diff: rent - monthly
      };
    });
    rows.push({
      id: "legal",
      label: "법정 상한",
      note: "기준금리 " + info.base + "% + 2%p",
      rate: info.rate,
      monthly: legalMonthly,
      diff: rent - legalMonthly
    });
    rows.sort(function (a, b) { return a.rate - b.rate; });

    return {
      jeonse: jeonse,
      deposit: deposit,
      rent: rent,
      gap: gap,
      baseRate: info.base,
      legalRate: info.rate,
      legalMonthly: legalMonthly,
      legalBase: info.base,
      legalAdd: info.add,
      impliedRate: implied,
      diffMonthly: rent - legalMonthly,
      verdict: verdict,
      label: label,
      rows: rows
    };
  }

  /* ── 6. 손익분기 ──────────────────────────────────────────── */
  /**
   * breakEven(o)
   *  - 손익분기 전세대출 금리: 월세 실질 비용과 같아지는 전세대출 금리(%)
   *  - 손익분기 월세: 월세 실질 비용과 같아지는 월세액(원/월)
   */
  function breakEven(o) {
    var c = compare(o);
    var jl = c.jeonseLoan;

    var breakEvenLoanRate = null;
    var loanRateGap = null;
    var loanRateFeasible = false;
    if (jl > 0) {
      breakEvenLoanRate = (c.rentMonthly - c.jeonseOpp - c.guaranteeMonthly) * MONTHS / jl * 100;
      loanRateGap = breakEvenLoanRate - c.jeonseRate;
      loanRateFeasible = breakEvenLoanRate >= 0;
    }

    var target = c.jeonseMonthly - c.depositCost;
    var eff = c.credit.rate * (1 + RULE.tax.local);
    var capMonthly = c.credit.cap / MONTHS;
    var breakEvenRent;
    var rentCapBinding = false;
    if (eff <= 0) {
      breakEvenRent = target;
    } else {
      var cand = target / (1 - eff);
      if (cand <= capMonthly) {
        breakEvenRent = cand;
      } else {
        breakEvenRent = target + eff * capMonthly;
        rentCapBinding = true;
      }
    }
    var rentFloor = breakEvenRent < 0;

    return {
      jeonseMonthly: c.jeonseMonthly,
      rentMonthly: c.rentMonthly,
      diff: c.diff,
      cheaper: c.cheaper,
      jeonseLoan: jl,
      jeonseRate: c.jeonseRate,
      breakEvenLoanRate: breakEvenLoanRate,
      loanRateGap: loanRateGap,
      loanRateFeasible: loanRateFeasible,
      breakEvenRent: breakEvenRent,
      rentFloor: rentFloor,
      rentCapBinding: rentCapBinding,
      depositCost: c.depositCost,
      creditRate: c.credit.rate,
      effTax: eff,
      rentFloorValue: rentFloor ? 0 : breakEvenRent,
      compare: c
    };
  }

  /* ── 7. 민감도 표 ─────────────────────────────────────────── */
  /**
   * sensitivity(o)
   *  - rates: 전세대출 금리 2.5~7.0% (0.5%p 간격)에서의 월 비용·차액
   *  - rents: 월세 ±20% (10% 간격)에서의 월 비용·차액
   *  - years: 1~4년 누적
   */
  function sensitivity(o) {
    o = o || {};
    var base = compare(o);

    /* 0.5%p 격자 + 지금 금리(격자에 없으면 함께 넣습니다) */
    var grid = [];
    for (var r = 2.5; r <= 7.001; r += 0.5) grid.push(Math.round(r * 10) / 10);
    var nowRate = Math.round(base.jeonseRate * 100) / 100;
    var exists = grid.some(function (g) { return Math.abs(g - nowRate) < 0.001; });
    if (base.jeonseLoan > 0 && !exists && nowRate >= 0) grid.push(nowRate);
    grid.sort(function (a, b) { return a - b; });

    var rates = grid.map(function (rate) {
      var one = compare(Object.assign({}, o, { jeonseRate: rate }));
      return {
        rate: rate,
        jeonseMonthly: one.jeonseMonthly,
        diff: one.diff,
        cheaper: one.cheaper,
        current: Math.abs(rate - nowRate) < 0.001
      };
    });

    var rents = [];
    var current = base.rent;
    [-0.2, -0.1, 0, 0.1, 0.2].forEach(function (k) {
      var value = Math.max(0, round(current * (1 + k), 10000));
      var one = compare(Object.assign({}, o, { rent: value }));
      rents.push({
        ratio: k,
        rent: value,
        rentMonthly: one.rentMonthly,
        credit: one.credit.total / MONTHS,
        diff: one.diff,
        cheaper: one.cheaper,
        current: Math.abs(value - current) < 1
      });
    });

    return { base: base, rates: rates, rents: rents, years: periods(o) };
  }

  return {
    DATA_DATE: DATA_DATE,
    RULE: RULE,
    MONTHS: MONTHS,
    num: num,
    money: money,
    clamp: clamp,
    floor: floor,
    round: round,
    legalInfo: legalInfo,
    monthlyFromGap: monthlyFromGap,
    impliedRate: impliedRate,
    taxCredit: taxCredit,
    guessHugRate: guessHugRate,
    compare: compare,
    periods: periods,
    conversion: conversion,
    breakEven: breakEven,
    sensitivity: sensitivity
  };
});
