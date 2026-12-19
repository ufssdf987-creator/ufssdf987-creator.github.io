/*!
 * calc.js — 1세대 1주택 양도소득세 계산 엔진 (12억 초과 고가주택 안분 · 장기보유특별공제 · 일시적 2주택)
 * 2026-12-19 기준 법령(2026~2027년 양도분).
 *
 * 근거 — 소득세법
 *  · 제89조제1항제3호 — 1세대 1주택 비과세. 양도 당시 실지거래가액 합계 12억원 초과 고가주택은 제외
 *  · 시행령 제154조제1항 — 1세대가 양도일 현재 국내 1주택 보유, 보유기간 2년 이상
 *      (취득 당시 조정대상지역 주택은 보유기간 2년 이상 + 보유기간 중 거주기간 2년 이상)
 *      시행령 제154조제6항 — 거주기간은 주민등록표 등본 전입일부터 전출일까지
 *  · 시행령 제155조제1항 — 일시적 2주택 특례. 종전주택 취득일부터 1년 이상 지난 후 신규주택 취득,
 *      신규주택 취득일부터 3년 이내 종전주택 양도. 다만 2026-09-30 개정(대통령령 제36737호, 2026-10-01 시행)으로
 *      신규주택 취득일 현재 둘 다 조정대상지역이고 2026-08-04 이후 신규 취득·2026-10-01 이후 양도분은 2년.
 *      (부칙: 2026-08-03 이전 취득 또는 계약금 지급 증빙분은 종전 3년)
 *  · 제95조제1항~제3항 — 양도소득금액 = 양도차익 − 장기보유특별공제
 *      표2(1세대 1주택, 보유기간 중 거주 2년 이상·보유 3년 이상): 보유 연 4%(최대 40%) + 거주 연 4%(최대 40%) = 최대 80%
 *        거주 2년 이상 3년 미만 8%, 3년 이상 12%부터 연 4%씩
 *      표1(그 밖의 1주택 포함): 보유 3년 6%부터 연 2%씩, 15년 이상 30%
 *      시행령 제159조의4 — 표2는 양도일 현재 국내 1주택 보유 + 보유기간 중 거주기간 2년 이상
 *      시행령 제160조제1항 — 고가주택 양도차익·장기보유특별공제액 = 법 제95조 금액 × (양도가액 − 12억원) / 양도가액
 *  · 제103조제1항 — 양도소득 기본공제 연 250만원
 *  · 제103조제1항 단서(2026-12-02 국회 본회의 통과 개정안, 의안 2223414 · 공포 전) — 보유기간 중 거주기간 10년 이상,
 *      양도가액 30억원 이하인 1세대 1주택(장기거주주택)은 연 2,500만원. 2027-01-01 이후 양도분부터 적용
 *  · 제104조제1항제1호·제55조 — 기본세율 6~45% 8단계 누진세율 (산출세액 = 과세표준 × 세율 − 누진공제)
 *  · 제104조제1항제2호·제3호 — 주택 단기세율: 보유 1년 미만 70%, 1년 이상 2년 미만 60% (기본세율 중 큰 세액)
 *  · 제104조제7항 — 2026-05-10 이후 다주택 중과 재적용(조정대상지역 2주택 기본세율+20%p·장특공제 배제). 이 계산기는 1세대 1주택·일시적 2주택만 계산
 *  · 제105조·제110조 — 양도소득세 확정신고 다음 해 5월 1일~5월 31일
 *  · 지방세법 제103조의3 — 개인지방소득세 = 양도소득세 산출세액의 10%
 *  · 2026-12-02 통과 개정안 제95조(2028-01-01 시행 예정) — 주택 장기보유특별공제를 거주 중심 '장기거주 소득공제'로 개편,
 *      2028년 양도분 보유 연 2%(최대 20%) + 거주 연 6%(최대 60%), 2029년 이후는 거주 연 8%(최대 80%)만, 공제한도 2028년 20억·2029년 이후 10억
 *
 * 금액 원칙
 *  · 모든 금액은 원 단위 정수. 비율은 정수 분수와 floorDiv로만 계산해 부동소수점 1원 오차를 만들지 않는다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-19',
    exemptCap: 1200000000,          // 제89조①3호 12억원
    basicDeduction: 2500000,        // 제103조① 250만원
    longStayDeduction: 25000000,    // 개정안 제103조① 단서 2,500만원 (2027-01-01 이후)
    longStayCap: 3000000000,        // 양도가액 30억원 이하
    longStayResMonths: 120,         // 보유기간 중 거주 10년 이상
    localRate: [1, 10],             // 지방소득세 = 산출세액 × 10% (지방세법 제103조의3)
    brackets: [
      { upTo: 14000000, rate: 6, ded: 0 },
      { upTo: 50000000, rate: 15, ded: 1260000 },
      { upTo: 88000000, rate: 24, ded: 5760000 },
      { upTo: 150000000, rate: 35, ded: 15440000 },
      { upTo: 300000000, rate: 38, ded: 19940000 },
      { upTo: 500000000, rate: 40, ded: 25940000 },
      { upTo: 1000000000, rate: 42, ded: 35940000 },
      { upTo: Infinity, rate: 45, ded: 65940000 }
    ],
    shortTerm: [
      { underMonths: 12, rate: 70 },   // 주택 보유 1년 미만
      { underMonths: 24, rate: 60 }    // 주택 보유 1년 이상 2년 미만
    ],
    temp2: {
      oneYearMonths: 12,               // 종전주택 취득 후 1년 이상 지난 후 신규주택 취득
      bothAdjustFrom: '2026-08-04',    // 이 날 이후 신규주택 취득분부터 조정대상지역끼리 2년 (부칙)
      transferFrom: '2026-10-01',      // 개정 시행일(이 날 이후 종전주택 양도분)
      yearsDefault: 3,
      yearsBothAdjust: 2,
      oldRuleBefore: '2026-08-03'      // 이 날 이전 취득(계약금 지급 증빙)분은 종전 3년
    }
  };

  var MAX_AMOUNT = 10000000000000; // 10조원 — 입력 상한

  /* ── 정수 연산 ───────────────────────────────────────────── */
  function floorDiv(a, d) {
    if (!d) return 0;
    var q = Math.floor(a / d);
    while (q * d > a) q -= 1;
    while ((q + 1) * d <= a) q += 1;
    return q;
  }

  function toInt(v) {
    if (v == null || v === '') return 0;
    var n = (typeof v === 'number') ? v : Number(String(v).replace(/[^0-9.-]/g, ''));
    if (!isFinite(n)) return 0;
    n = Math.round(n);
    if (n < 0) n = 0;
    if (n > MAX_AMOUNT) n = MAX_AMOUNT;
    return n;
  }

  function clampInt(v, lo, hi) {
    var n = toInt(v);
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  /* ── 날짜 (YYYY-MM-DD) ───────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var utc = Date.UTC(y, mo - 1, d);
    var dt = new Date(utc);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  function dateStr(p) { return p.y + '-' + pad2(p.m) + '-' + pad2(p.d); }

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  /** 연·월·일 더하기 (2월 29일 → 2월 28일로 보정) */
  function addYMD(p, years, months, days) {
    var y = p.y + (years || 0);
    var m = p.m + (months || 0);
    while (m > 12) { y += 1; m -= 12; }
    while (m < 1) { y -= 1; m += 12; }
    var d = p.d + (days || 0);
    var dim = daysInMonth(y, m);
    if (d > dim) d = dim;
    return { y: y, m: m, d: d };
  }

  function dateToUTC(p) { return Date.UTC(p.y, p.m - 1, p.d); }

  /** a에서 b까지 일수 (b − a) */
  function diffDays(a, b) {
    return Math.round((dateToUTC(b) - dateToUTC(a)) / 86400000);
  }

  function weekdayOf(p) { return new Date(dateToUTC(p)).getUTCDay(); } // 0=일, 6=토

  /** 마지막 날이 토·일이면 다음 월요일로 (공휴일은 안내 문구로 처리) */
  function nextWeekdayIfWeekend(p) {
    var w = weekdayOf(p);
    if (w === 6) return addYMD(p, 0, 0, 2);
    if (w === 0) return addYMD(p, 0, 0, 1);
    return p;
  }

  /* ── 장기보유특별공제율 ──────────────────────────────────── */
  /** 표1 — 일반 자산(보유 3년 6%부터 연 2%씩, 15년 이상 30%) */
  function ltTable1(holdMonths) {
    if (holdMonths < 36) return 0;
    var y = Math.floor(holdMonths / 12);
    if (y > 15) y = 15;
    var rate = 6 + (y - 3) * 2;
    if (rate > 30) rate = 30;
    if (rate < 0) rate = 0;
    return rate;
  }

  /** 표2 보유기간별 — 보유 3년 12%부터 연 4%씩, 10년 이상 40% */
  function ltTable2Hold(holdMonths) {
    if (holdMonths < 36) return 0;
    var y = Math.floor(holdMonths / 12);
    if (y > 10) y = 10;
    var rate = 12 + (y - 3) * 4;
    if (rate > 40) rate = 40;
    return rate;
  }

  /** 표2 거주기간별 — 2년 이상 3년 미만 8%, 3년 이상 12%부터 연 4%씩, 10년 이상 40% */
  function ltTable2Res(resMonths) {
    if (resMonths < 24) return 0;
    var y = Math.floor(resMonths / 12);
    if (y > 10) y = 10;
    var rate = 12 + (y - 3) * 4;
    if (rate > 40) rate = 40;
    if (rate < 8) rate = 8;
    return rate;
  }

  /**
   * 장기보유특별공제율
   * @param {number} holdMonths 보유 월수
   * @param {number} resMonths 거주 월수
   * @param {boolean} single 1세대 1주택(또는 일시적 2주택 특례로 1세대 1주택으로 보는 주택)인지
   * @returns {{table:string, holdRate:number, resRate:number, total:number, label:string}}
   */
  function longTermRate(holdMonths, resMonths, single) {
    if (single) {
      // 표2: 보유 3년 이상 + 보유기간 중 거주 2년 이상
      if (holdMonths >= 36 && resMonths >= 24) {
        var hr = ltTable2Hold(holdMonths);
        var rr = ltTable2Res(resMonths);
        return { table: '표2', holdRate: hr, resRate: rr, total: hr + rr, label: '1세대 1주택(보유 ' + hr + '% + 거주 ' + rr + '%)' };
      }
      // 거주 2년 미만이거나 보유 3년 미만 → 표1
      var r1 = ltTable1(holdMonths);
      if (r1 > 0) {
        return { table: '표1', holdRate: r1, resRate: 0, total: r1, label: '표1 일반(보유 ' + r1 + '%)' };
      }
      return { table: '없음', holdRate: 0, resRate: 0, total: 0, label: '장기보유특별공제 없음(보유 3년 미만)' };
    }
    // 1세대 1주택이 아닌 주택(다주택) — 표1만
    var r2 = ltTable1(holdMonths);
    if (r2 > 0) {
      return { table: '표1', holdRate: r2, resRate: 0, total: r2, label: '표1 일반(보유 ' + r2 + '%)' };
    }
    return { table: '없음', holdRate: 0, resRate: 0, total: 0, label: '장기보유특별공제 없음(보유 3년 미만)' };
  }

  /* ── 세율 ────────────────────────────────────────────────── */
  function bracketFor(taxBase) {
    var b = RULES.brackets[RULES.brackets.length - 1];
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (taxBase <= RULES.brackets[i].upTo) { b = RULES.brackets[i]; break; }
    }
    return b;
  }

  /** 산출세액 = 과세표준 × 세율 − 누진공제 (원 미만 버림) */
  function bracketTax(taxBase) {
    if (taxBase <= 0) return 0;
    var b = bracketFor(taxBase);
    var t = floorDiv(taxBase * b.rate, 100) - b.ded;
    return t < 0 ? 0 : t;
  }

  /* ── 일시적 2주택 처분기한 체크 ──────────────────────────── */
  /**
   * 소득세법 시행령 제155조제1항 (2026-09-30 개정 반영)
   * @param {object} t { oldAcqDate, newAcqDate, oldSaleDate, oldAdjust, newAdjust }
   */
  function checkTemp2(t) {
    var x = t || {};
    var oldAcq = parseDate(x.oldAcqDate);
    var newAcq = parseDate(x.newAcqDate);
    var oldSale = parseDate(x.oldSaleDate);
    if (!oldAcq || !newAcq || !oldSale) {
      return { ok: false, error: '종전주택 취득일·신규주택 취득일·종전주택 양도일을 모두 넣어 주세요.' };
    }
    if (dateToUTC(newAcq) < dateToUTC(oldAcq)) {
      return { ok: false, error: '신규주택 취득일이 종전주택 취득일보다 빠릅니다. 날짜를 확인해 주세요.' };
    }
    if (dateToUTC(oldSale) < dateToUTC(newAcq)) {
      return { ok: false, error: '종전주택 양도일이 신규주택 취득일보다 빠릅니다. 일시적 2주택이 아닙니다.' };
    }

    var oldAcqPlus1y = addYMD(oldAcq, 1, 0, 0);
    var oneYearOk = dateToUTC(newAcq) >= dateToUTC(oldAcqPlus1y);

    var oldAdjust = x.oldAdjust === true;
    var newAdjust = x.newAdjust === true;
    var bothAdjust = oldAdjust && newAdjust;

    var fromBoth = parseDate(RULES.temp2.bothAdjustFrom);
    var fromTransfer = parseDate(RULES.temp2.transferFrom);

    var useTwoYear = bothAdjust
      && dateToUTC(newAcq) >= dateToUTC(fromBoth)
      && dateToUTC(oldSale) >= dateToUTC(fromTransfer);

    var limitYears = useTwoYear ? RULES.temp2.yearsBothAdjust : RULES.temp2.yearsDefault;
    var rawDeadline = addYMD(newAcq, limitYears, 0, 0);
    var extDeadline = nextWeekdayIfWeekend(rawDeadline);
    var weekendExtended = dateToUTC(extDeadline) !== dateToUTC(rawDeadline);
    var daysLeft = diffDays(oldSale, extDeadline); // 양수: 남음, 음수: 초과
    var withinDeadline = daysLeft >= 0;
    var specialOk = oneYearOk && withinDeadline;

    var notes = [];
    if (useTwoYear) {
      notes.push('신규주택 취득일 현재 둘 다 조정대상지역이고 2026-08-04 이후 신규 취득·2026-10-01 이후 양도라서 처분기한이 2년입니다(시행령 제155조제1항제1호, 2026-10-01 시행).');
    } else if (bothAdjust && dateToUTC(newAcq) < dateToUTC(fromBoth)) {
      notes.push('둘 다 조정대상지역이지만 신규주택을 2026-08-03 이전에 취득(또는 계약금 지급)했으면 종전 규정대로 3년입니다(부칙).');
    } else if (bothAdjust && dateToUTC(oldSale) < dateToUTC(fromTransfer)) {
      notes.push('종전주택 양도를 2026-10-01 이후에 하면 2년 기한이 적용될 수 있습니다(부칙).');
    }
    if (weekendExtended) {
      notes.push('처분기한 마지막 날이 주말이라 다음 평일(' + dateStr(extDeadline) + ')까지로 계산했습니다. 공휴일이면 그다음 날까지 가능합니다.');
    }

    return {
      ok: true,
      oldAcqDate: dateStr(oldAcq),
      newAcqDate: dateStr(newAcq),
      oldSaleDate: dateStr(oldSale),
      oldAdjust: oldAdjust,
      newAdjust: newAdjust,
      bothAdjust: bothAdjust,
      oldAcqPlus1y: dateStr(oldAcqPlus1y),
      oneYearOk: oneYearOk,
      useTwoYear: useTwoYear,
      limitYears: limitYears,
      deadline: dateStr(extDeadline),
      rawDeadline: dateStr(rawDeadline),
      weekendExtended: weekendExtended,
      daysLeft: daysLeft,
      withinDeadline: withinDeadline,
      specialOk: specialOk,
      notes: notes
    };
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  /**
   * @param {object} input
   *   mode: 'single' | 'temp2'
   *   sale, acquisition, expense: 원 단위 금액 (문자열/숫자)
   *   holdYears, holdMonths: 보유기간 (년, 개월)
   *   resYears, resMonths: 거주기간 (년, 개월)
   *   adjustAcq: 취득 당시 조정대상지역 여부 (true면 보유기간 중 거주 2년 필요)
   *   timing: '2026' | '2027' (양도 시기 — 2027년부터 장기거주 1주택 기본공제 2,500만원 개정안)
   *   temp2: { oldAcqDate, newAcqDate, oldSaleDate, oldAdjust, newAdjust }
   */
  function compute(input) {
    var inp = input || {};
    var warnings = [];
    var infos = [];
    var mode = inp.mode === 'temp2' ? 'temp2' : 'single';
    var timing = inp.timing === '2027' ? '2027' : '2026';

    var sale = toInt(inp.sale);
    var acquisition = toInt(inp.acquisition);
    var expense = toInt(inp.expense);
    var holdYears = clampInt(inp.holdYears, 0, 80);
    var holdMonthsIn = clampInt(inp.holdMonths, 0, 11);
    var resYears = clampInt(inp.resYears, 0, 80);
    var resMonthsIn = clampInt(inp.resMonths, 0, 11);
    var holdMonths = holdYears * 12 + holdMonthsIn;
    var resMonths = resYears * 12 + resMonthsIn;
    var adjustAcq = inp.adjustAcq === true || inp.adjustAcq === 'true';

    if (sale <= 0) {
      return { ok: false, error: '양도가액을 1원 이상 입력해 주세요.' };
    }
    if (resMonths > holdMonths) {
      warnings.push('거주기간(' + resYears + '년 ' + resMonthsIn + '개월)이 보유기간(' + holdYears + '년 ' + holdMonthsIn + '개월)보다 깁니다. 거주기간은 보유기간을 넘을 수 없어 보유기간으로 맞췄습니다.');
      resMonths = holdMonths;
    }

    var gainRaw = sale - acquisition - expense;
    var gain = gainRaw > 0 ? gainRaw : 0;
    if (gainRaw < 0) {
      infos.push('양도차익이 ' + fmtNum(-gainRaw) + '원 손실입니다. 양도소득금액이 0원이라 낼 세금이 없습니다.');
    }
    if (acquisition === 0) {
      infos.push('취득가액이 비어 있어 0원으로 계산했습니다. 실제 취득가액(매매계약서·분양계약서 금액)을 넣어 주세요.');
    }

    // 일시적 2주택 체크
    var temp2 = null;
    var temp2Failed = false;
    if (mode === 'temp2') {
      temp2 = checkTemp2(inp.temp2 || {});
      if (!temp2.ok) {
        return { ok: false, error: temp2.error };
      }
      temp2Failed = !temp2.specialOk;
    }

    var holdOk = holdMonths >= 24;                         // 보유 2년 이상
    var resOk = adjustAcq ? (resMonths >= 24) : true;      // 취득 당시 조정대상지역이면 거주 2년 이상
    var baseEligible = (mode === 'single') ? true : temp2.specialOk;
    var eligible = baseEligible && holdOk && resOk;        // 1세대 1주택 비과세(특례 포함) 요건 충족
    var highPrice = sale > RULES.exemptCap;                // 12억 원 초과 고가주택

    var isDeemedSingle = baseEligible;                     // 1세대 1주택(또는 특례로 1세대 1주택으로 봄)

    var status;            // 'exempt' | 'partial' | 'full'
    var ratioNum = 0, ratioDen = 1;
    var taxableGain = 0;
    var lt = longTermRate(holdMonths, resMonths, isDeemedSingle);
    var ltDeduction = 0;
    var incomeAmount = 0;
    var deduction = RULES.basicDeduction;
    var deductionUsed = 0;
    var longStayDed = false;
    var taxBase = 0;
    var bracketRate = 0, bracketDed = 0, baseTax = 0;
    var shortTermRate = 0, shortTermTax = 0;
    var incomeTax = 0, localTax = 0, totalTax = 0;

    if (eligible && !highPrice) {
      // 12억원 이하 → 비과세
      status = 'exempt';
      taxableGain = 0;
      ltDeduction = 0;
      incomeAmount = 0;
      deductionUsed = 0;
      taxBase = 0;
    } else {
      if (eligible && highPrice) {
        // 고가주택: 양도차익 × (양도가액 − 12억원) / 양도가액 안분 (제95조③·시행령 제160조①)
        status = 'partial';
        ratioNum = sale - RULES.exemptCap;
        ratioDen = sale;
        taxableGain = floorDiv(gain * ratioNum, ratioDen);
      } else {
        // 비과세 요건 미충족 → 전액 과세
        status = 'full';
        ratioNum = sale;
        ratioDen = sale;
        taxableGain = gain;
      }

      ltDeduction = floorDiv(taxableGain * lt.total, 100);
      incomeAmount = taxableGain - ltDeduction;

      // 기본공제: 250만원. 2027년 양도분 + 장기거주 1주택(거주 10년↑·양도가액 30억↓, 개정안)은 2,500만원
      if (timing === '2027' && eligible && resMonths >= RULES.longStayResMonths && sale <= RULES.longStayCap) {
        deduction = RULES.longStayDeduction;
        longStayDed = true;
      }
      deductionUsed = Math.min(deduction, incomeAmount);
      taxBase = incomeAmount - deductionUsed;

      var b = bracketFor(taxBase);
      bracketRate = b.rate;
      bracketDed = b.ded;
      baseTax = bracketTax(taxBase);

      // 주택 단기세율 (보유 1년 미만 70%, 1년 이상 2년 미만 60%) — 기본세율 산출세액과 큰 것
      if (holdMonths < 24) {
        shortTermRate = holdMonths < 12 ? RULES.shortTerm[0].rate : RULES.shortTerm[1].rate;
        shortTermTax = floorDiv(taxBase * shortTermRate, 100);
        incomeTax = Math.max(baseTax, shortTermTax);
        if (shortTermTax > baseTax) {
          bracketRate = shortTermRate;
          bracketDed = 0;
        }
      } else {
        incomeTax = baseTax;
      }
      localTax = floorDiv(incomeTax * RULES.localRate[0], RULES.localRate[1]);
      totalTax = incomeTax + localTax;
    }

    // ── 안내·경고 ──
    if (status === 'exempt') {
      infos.push('비과세 — 양도가액 ' + fmtNum(sale) + '원이 12억원 이하이고 비과세 요건(보유 2년' + (adjustAcq ? '·거주 2년' : '') + ')을 갖춰 양도소득세가 0원입니다.' + (mode === 'temp2' ? ' 일시적 2주택 특례로 종전주택을 1세대 1주택으로 봤습니다.' : ''));
    } else if (status === 'partial') {
      var pct = (ratioNum / ratioDen * 100);
      infos.push('고가주택 — 양도가액 ' + fmtNum(sale) + '원 중 12억원 초과분 ' + fmtNum(ratioNum) + '원의 비율(' + pct.toFixed(2) + '%)만큼의 양도차익 ' + fmtNum(taxableGain) + '원에만 과세했습니다(시행령 제160조①).');
    } else {
      if (!baseEligible && mode === 'temp2') {
        if (!temp2.oneYearOk) {
          warnings.push('일시적 2주택 1년 요건을 못 채웠습니다 — 신규주택 취득일(' + temp2.newAcqDate + ')이 종전주택 취득일부터 1년이 되는 날(' + temp2.oldAcqPlus1y + ')보다 빠릅니다. 1세대 1주택 특례를 받을 수 없어 전액 과세됩니다(시행령 제155조①).');
        }
        if (!temp2.withinDeadline) {
          warnings.push('처분기한을 ' + (-temp2.daysLeft) + '일 넘겼습니다 — 신규주택 취득일(' + temp2.newAcqDate + ')부터 ' + temp2.limitYears + '년 되는 날(' + temp2.deadline + ') 안에 종전주택을 양도해야 비과세됩니다. 특례를 받을 수 없어 전액 과세됩니다(시행령 제155조①).');
        }
        if (temp2.oldAdjust || temp2.newAdjust) {
          warnings.push('일시적 2주택 특례를 못 받으면 양도일 현재 2주택자가 됩니다. 조정대상지역 주택은 2026-05-10 이후 다주택 중과(기본세율+20%p, 장기보유특별공제 배제) 대상일 수 있습니다. 이 세액은 중과 전 참고값이며, 실제 세액은 다주택 중과 여부를 확인하세요(소득세법 제104조⑦).');
        }
      }
      if (!holdOk) {
        warnings.push('보유기간이 2년 미만(' + holdYears + '년 ' + holdMonthsIn + '개월)이라 1세대 1주택 비과세를 받을 수 없습니다. 주택 단기세율(보유 1년 미만 70% · 1~2년 60%)을 기본세율 산출세액과 비교해 큰 세액으로 계산했습니다(제104조①2·3호).');
      }
      if (!resOk) {
        warnings.push('취득 당시 조정대상지역 주택은 보유기간 중 2년 이상 거주해야 비과세됩니다. 거주기간이 ' + resYears + '년 ' + resMonthsIn + '개월이라 비과세 요건을 못 채워 전액 과세됩니다(시행령 제154조①).');
      }
      if (!highPrice) {
        infos.push('양도가액이 12억원 이하라도 비과세 요건을 못 갖추면 12억원 이하 부분까지 전액 과세됩니다.');
      }
    }

    if (isDeemedSingle && lt.table === '표1' && resMonths < 24 && holdMonths >= 36 && status !== 'exempt') {
      infos.push('거주기간이 2년 미만이라 1세대 1주택 표2(보유 연 4% + 거주 연 4%, 최대 80%) 대신 일반 표1(보유 연 2%, 최대 30%)을 적용했습니다(시행령 제159조의4).');
    }
    if (longStayDed) {
      infos.push('2027-01-01 이후 양도분 개정안(2026-12-02 국회 통과, 공포 전) — 보유기간 중 거주 10년 이상·양도가액 30억원 이하인 1세대 1주택은 기본공제가 연 2,500만원으로 늘어납니다(제103조① 단서).');
    } else if (timing === '2026' && eligible && resMonths >= RULES.longStayResMonths && sale <= RULES.longStayCap) {
      infos.push('양도일을 2027년 1월 1일 이후로 옮기면 거주 10년 이상·양도가액 30억원 이하 1세대 1주택은 기본공제가 250만원에서 2,500만원으로 늘어납니다(2026-12-02 국회 통과 개정안, 공포 전 · 2027-01-01 시행 예정). 양도일은 잔금청산일(잔금 전 등기 시 등기접수일)입니다.');
    }
    if (mode === 'temp2' && temp2.specialOk) {
      infos.push('일시적 2주택 특례 충족 — 종전주택 취득 후 1년 이상 지나 신규주택을 취득했고, 신규주택 취득일부터 ' + temp2.limitYears + '년 되는 날(' + temp2.deadline + ') 이내에 종전주택을 양도하므로 종전주택을 1세대 1주택으로 봅니다(시행령 제155조①).');
    }
    if (status === 'partial' && longStayDed) {
      infos.push('기본공제 2,500만원은 장기거주주택 양도소득금액에서만 공제하고, 250만원을 넘는 2,250만원 부분은 그 주택에 한정됩니다(개정안 제103조④).');
    }

    // 일시적 2주택 notes → 안내
    if (temp2 && temp2.ok) {
      temp2.notes.forEach(function (n) { infos.push(n); });
    }

    // 양도차익이 0 이하(양도차손)면 낼 세금이 없다
    if (gain === 0 && status !== 'exempt') status = 'loss';

    // ── 계산 과정 표 ──
    var rows = [
      ['양도가액', fmtNum(sale) + '원', '주택과 부수토지의 양도 당시 실지거래가액 합계'],
      ['취득가액', fmtNum(acquisition) + '원', '실지거래가액 — 취득일은 잔금일·등기접수일 중 빠른 날'],
      ['필요경비', fmtNum(expense) + '원', '취득세 등 취득비용 + 중개보수·자본적 지출·양도비용'],
      ['양도차익', fmtNum(gain) + '원', '양도가액 − 취득가액 − 필요경비']
    ];
    if (status === 'partial') {
      rows.push(['12억 초과 비율', (ratioNum / ratioDen * 100).toFixed(2) + '%', '(양도가액 ' + fmtNum(sale) + ' − 12억원 ' + fmtNum(RULES.exemptCap) + ') ÷ 양도가액']);
      rows.push(['과세대상 양도차익', fmtNum(taxableGain) + '원', '양도차익 ' + fmtNum(gain) + ' × 12억 초과 비율(시행령 제160조①)']);
    } else if (status === 'full') {
      rows.push(['과세대상 양도차익', fmtNum(taxableGain) + '원', '비과세 요건 미충족 — 전액 과세']);
    } else if (status === 'loss') {
      rows.push(['과세대상 양도차익', '0원', '양도차손 — 양도가액 < 취득가액 + 필요경비']);
    } else {
      rows.push(['과세대상 양도차익', '0원', '12억원 이하 비과세']);
    }
    rows.push(['장기보유특별공제', '−' + fmtNum(ltDeduction) + '원', lt.label + ' · 공제율 ' + lt.total + '%' + (status === 'partial' ? ' · 과세대상 양도차익에 적용' : '')]);
    rows.push(['양도소득금액', fmtNum(incomeAmount) + '원', '과세대상 양도차익 − 장기보유특별공제']);
    rows.push(['기본공제', '−' + fmtNum(deductionUsed) + '원', longStayDed ? '장기거주 1세대 1주택 2,500만원 (2027년 양도분 개정안)' : '양도소득 기본공제 연 250만원']);
    rows.push(['과세표준', fmtNum(taxBase) + '원', '양도소득금액 − 기본공제']);
    if (shortTermRate > 0 && shortTermTax >= baseTax) {
      rows.push(['적용 세율', shortTermRate + '%', '주택 단기보유 세율(보유 ' + (holdMonths < 12 ? '1년 미만' : '1년 이상 2년 미만') + ')']);
      rows.push(['양도소득세 산출세액', fmtNum(incomeTax) + '원', '과세표준 × ' + shortTermRate + '%']);
    } else {
      rows.push(['적용 세율', bracketRate + '%', '기본세율 ' + bracketRate + '% − 누진공제 ' + fmtNum(bracketDed) + '원']);
      rows.push(['양도소득세 산출세액', fmtNum(incomeTax) + '원', '과세표준 × ' + bracketRate + '% − 누진공제 ' + fmtNum(bracketDed) + '원']);
    }
    rows.push(['지방소득세', fmtNum(localTax) + '원', '양도소득세 산출세액 × 10%(지방세법 제103조의3)']);
    rows.push(['총 납부세액', fmtNum(totalTax) + '원', '양도소득세 + 지방소득세']);
    rows.push(['세후 차익', fmtNum(gain - totalTax) + '원', '양도차익 ' + fmtNum(gain) + ' − 총 납부세액']);

    // ── 판정 항목 ──
    var verdictItems = [];
    verdictItems.push({
      key: 'house',
      label: '1세대 1주택',
      state: baseEligible ? 'ok' : 'no',
      text: mode === 'single'
        ? '양도일 현재 세대 전체가 국내에 주택 1채만 보유한다는 전제로 계산합니다.'
        : (temp2.specialOk ? '일시적 2주택 특례 충족 — 종전주택을 1세대 1주택으로 봅니다.' : '일시적 2주택 특례 미충족 — 양도일 현재 2주택자입니다.')
    });
    verdictItems.push({
      key: 'hold',
      label: '보유 2년 이상',
      state: holdOk ? 'ok' : 'no',
      text: '보유기간 ' + holdYears + '년 ' + holdMonthsIn + '개월' + (holdOk ? '' : ' — 2년 미만이라 비과세 불가')
    });
    verdictItems.push({
      key: 'res',
      label: adjustAcq ? '거주 2년 이상' : '거주 2년 (해당 없음)',
      state: adjustAcq ? (resOk ? 'ok' : 'no') : 'na',
      text: adjustAcq
        ? '취득 당시 조정대상지역 주택 — 거주 ' + resYears + '년 ' + resMonthsIn + '개월' + (resOk ? '' : ' (2년 미만이라 비과세 불가)')
        : '취득 당시 조정대상지역이 아니면 거주기간 요건이 없습니다(2017-08-03 이후 취득분이면 취득 당시 조정대상지역인 경우만 거주 2년 필요).'
    });
    verdictItems.push({
      key: 'price',
      label: '양도가액 12억원 이하',
      state: highPrice ? 'warn' : 'ok',
      text: highPrice
        ? '양도가액 ' + fmtNum(sale) + '원 — 12억원 초과 ' + fmtNum(sale - RULES.exemptCap) + '원은 초과 비율만큼 과세'
        : '양도가액 ' + fmtNum(sale) + '원 — 12억원 이하 비과세'
    });

    if (mode === 'temp2' && temp2.ok) {
      verdictItems.push({
        key: 't1y',
        label: '종전 취득 후 1년 이상 지나 신규 취득',
        state: temp2.oneYearOk ? 'ok' : 'no',
        text: '종전 취득일 ' + temp2.oldAcqDate + ' → 1년 되는 날 ' + temp2.oldAcqPlus1y + ' · 신규 취득일 ' + temp2.newAcqDate
      });
      verdictItems.push({
        key: 'tdeadline',
        label: '신규 취득일부터 ' + temp2.limitYears + '년 이내 종전주택 양도',
        state: temp2.withinDeadline ? 'ok' : 'no',
        text: '처분기한 ' + temp2.deadline + ' · 양도일 ' + temp2.oldSaleDate + ' · ' + (temp2.daysLeft >= 0 ? ('기한까지 ' + temp2.daysLeft + '일 남음') : ('기한을 ' + (-temp2.daysLeft) + '일 넘김'))
      });
    }

    // 결과 요약 문구
    var badge, sub;
    if (status === 'exempt') {
      badge = '비과세 · 0원';
      sub = '양도가액 ' + fmtNum(sale) + '원 · 12억원 이하 — 양도소득세 0원';
    } else if (status === 'partial') {
      badge = '고가주택 · 일부 과세';
      sub = '과세대상 양도차익 ' + fmtNum(taxableGain) + '원 − 장기보유특별공제 ' + fmtNum(ltDeduction) + '원 − 기본공제 ' + fmtNum(deductionUsed) + '원 = 과세표준 ' + fmtNum(taxBase) + '원';
    } else if (status === 'loss') {
      badge = '양도차손 · 0원';
      sub = '양도가액 ' + fmtNum(sale) + '원 − 취득가액 ' + fmtNum(acquisition) + '원 − 필요경비 ' + fmtNum(expense) + '원 = ' + (gainRaw < 0 ? '−' + fmtNum(-gainRaw) : '0') + '원';
    } else if (shortTermRate > 0 && shortTermTax >= baseTax) {
      badge = '비과세 요건 미충족 · 단기세율 ' + shortTermRate + '%';
      sub = '전액 과세 — 과세대상 양도차익 ' + fmtNum(taxableGain) + '원, 과세표준 ' + fmtNum(taxBase) + '원';
    } else {
      badge = '비과세 요건 미충족 · 전액 과세';
      sub = '전액 과세 — 과세대상 양도차익 ' + fmtNum(taxableGain) + '원 − 장기보유특별공제 ' + fmtNum(ltDeduction) + '원 − 기본공제 ' + fmtNum(deductionUsed) + '원 = 과세표준 ' + fmtNum(taxBase) + '원';
    }

    return {
      ok: true,
      mode: mode,
      timing: timing,
      sale: sale,
      acquisition: acquisition,
      expense: expense,
      gain: gain,
      gainRaw: gainRaw,
      holdMonths: holdMonths,
      resMonths: resMonths,
      holdYears: holdYears,
      holdMonthsIn: holdMonthsIn,
      resYears: resYears,
      resMonthsIn: resMonthsIn,
      adjustAcq: adjustAcq,
      holdOk: holdOk,
      resOk: resOk,
      baseEligible: baseEligible,
      eligible: eligible,
      highPrice: highPrice,
      status: status,
      ratioNum: ratioNum,
      ratioDen: ratioDen,
      taxableGain: taxableGain,
      lt: lt,
      ltDeduction: ltDeduction,
      incomeAmount: incomeAmount,
      deduction: deduction,
      deductionUsed: deductionUsed,
      longStayDed: longStayDed,
      taxBase: taxBase,
      bracketRate: bracketRate,
      bracketDed: bracketDed,
      baseTax: baseTax,
      shortTermRate: shortTermRate,
      shortTermTax: shortTermTax,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      afterTax: gain - totalTax,
      effectiveRate: gain > 0 ? (totalTax / gain * 100) : 0,
      temp2: temp2,
      verdictItems: verdictItems,
      badge: badge,
      sub: sub,
      rows: rows,
      warnings: warnings,
      infos: infos
    };
  }

  /* ── 숫자 표기 ───────────────────────────────────────────── */
  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    if (n < 0) return '-' + fmtNum(-n);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  var api = {
    RULES: RULES,
    compute: compute,
    checkTemp2: checkTemp2,
    longTermRate: longTermRate,
    ltTable1: ltTable1,
    ltTable2Hold: ltTable2Hold,
    ltTable2Res: ltTable2Res,
    bracketFor: bracketFor,
    bracketTax: bracketTax,
    parseDate: parseDate,
    addYMD: addYMD,
    diffDays: diffDays,
    floorDiv: floorDiv,
    toInt: toInt,
    fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CapitalGainsHome = api;
})(typeof window !== 'undefined' ? window : globalThis);
