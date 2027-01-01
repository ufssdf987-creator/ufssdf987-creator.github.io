/*!
 * calc.js — ISA 절세 계산 엔진 (2027년 시행 기준)
 *   일반과세(15.4%) · 일반 ISA 일반형(200만 비과세)/서민·농어민형(400만 비과세) ·
 *   생산적금융 ISA(이자·배당 전액 비과세) 비교 · 납입한도(연 2,000만·총 1억/2억) ·
 *   청년 소득공제(납입액 10%, 연 200만 한도) · 한계세율 기준 예상 절세액
 * 2027-01-01 기준.
 *
 * 근거
 *  · 조세특례제한법 제91조의18 — (일반) ISA
 *      일반형 이자·배당 비과세 200만원 / 서민·농어민형 400만원, 초과분 9% 분리과세(지방세 포함 9.9%)
 *      연간 납입한도 2,000만원(못 채운 한도는 다음 해로 이월: 2,000만원 × [1+경과연수(최대 4년)] − 누적납입액), 총 1억원
 *      계약기간 최소 3년(연장 가능 — 최대 기간 제한 없음), 1인 1계좌, 직전 3개 과세기간 중 1회 이상 금융소득종합과세 대상자 제외
 *      ※ 2026-08-03 발표안의 '일반 ISA 계약 최대 5년·미사용 한도 이월 폐지'는 2026-09-01 정부 확정안에서 철회되어 현행 유지
 *  · 조세특례제한법 제91조의29(신설) — 생산적금융 ISA (2027-01-01 이후 신규 가입·연장분)
 *      이자·배당소득 전액 비과세(한도 없음), 연간 2,000만원·총 2억원
 *      연간 한도 = 2,000만원 × [1 + 가입 후 경과연수(9년 이상이면 9년)] − 누적납입액 (미사용분 이월)
 *      계약기간 3년 이상(최대 기간 제한 없음, 9월 1일 정부안에서 총 10년 제한 삭제), 복수계좌 허용, 3년 내 원금 초과 인출 시 해지 의제·비과세 추징
 *      가입 대상 19세 이상 거주자 또는 15세 이상 근로자, 금융소득종합과세 대상자 제외
 *      투자대상 국내 상장주식·국내 주식형 집합투자기구(60% 이상)·국민성장집합투자기구·BDC·예탁금 등
 *        (국외상장주식 투자 집합투자기구·외국집합투자증권 제외)
 *  · 조세특례제한법 제91조의29 — 청년 소득공제
 *      대통령령으로 정하는 청년(정부안 15~34세, 최대 6년 군 복무 기간 차감) 중
 *      직전 과세기간 총급여 7,500만원(종합소득금액 6,300만원) 이하 → 납입액의 10%, 연 200만원 한도 소득공제
 *      해당 과세기간 총급여 8,500만원(종합소득금액 7,000만원) 초과 연도는 공제 배제
 *      청년 가입자가 원금을 인출하면 소득공제받은 금액에 대한 소득세 추징
 *  · 농어촌특별세법 제4조 개정 — 생산적금융 ISA 농어촌특별세 비과세(2027-01-01 이후 신규 가입분)
 *  · 소득세법 제59조의3 제3항·제4항 — 2027-01-01 이후 연금계좌 납입분부터
 *      ISA 만기 후 60일 이내 전환 시 추가 세액공제 한도 = (ISA 전환금×10% + 생산적금융 ISA 전환금×10%)와
 *      300만원 중 적은 금액. 생산적금융 ISA 만기 전환금도 연금계좌 추가납입 대상
 *  · 일반과세 원천징수: 이자·배당소득 14% + 지방소득세 1.4% = 15.4%
 *  · 소득세율 구간(과세표준): 1,400만 6% / 5,000만 15% / 8,800만 24% / 1.5억 35% /
 *      3억 38% / 5억 40% / 10억 42% / 초과 45%
 *
 * 금액 원칙
 *  · 모든 금액은 원 단위 정수. 비율은 정수(154/1000, 99/1000, 10%)와 floorDiv 로만 계산해
 *    부동소수점 1원 오차를 만들지 않는다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2027-01-01',
    ordinaryRate: 154,           // /1000 — 일반과세 15.4% (14% + 지방 1.4%)
    isaSeparateRate: 99,         // /1000 — ISA 초과분 9.9% (9% + 지방 0.9%)
    generalIsaNonTax: 2000000,   // 일반형 비과세 200만원
    seominIsaNonTax: 4000000,    // 서민·농어민형 비과세 400만원
    annualLimit: 20000000,       // 연간 납입한도 2,000만원
    totalLimitGeneral: 100000000,   // 일반 ISA 총 1억원
    totalLimitProductive: 200000000, // 생산적금융 ISA 총 2억원
    productiveMaxYears: 9,       // 생산적금융 ISA 연간 한도 이월: 경과연수 최대 9년
    generalMaxYears: 4,          // 일반 ISA 연간 한도 이월: 경과연수 최대 4년 (현행 유지)
    youthMinAge: 15,
    youthMaxAge: 34,
    youthMilitaryMax: 6,
    youthDeductionRate: 10,      // 납입액의 10%
    youthDeductionCap: 2000000,  // 연 200만원 한도
    youthPrevSalaryCap: 75000000, // 직전 과세기간 총급여 7,500만원 이하
    youthCurSalaryCap: 85000000,  // 해당 과세기간 총급여 8,500만원 초과 시 공제 배제
    marginRates: [6, 15, 24, 35, 38, 40, 42, 45],
    transferRate: 10,            // 연금계좌 전환 추가 세액공제 10%
    transferCap: 3000000         // 추가 세액공제 한도 300만원
  };

  // ISA 유형 — 조특법 제91조의18(일반) · 제91조의29(생산적금융)
  var TYPES = {
    general: {
      key: 'general', label: '일반 ISA · 일반형', short: '일반형', nonTaxLimit: 2000000,
      totalLimit: 100000000, productive: false,
      rule: '이자·배당 순이익 200만 원까지 비과세, 초과분 9.9% 분리과세'
    },
    seomin: {
      key: 'seomin', label: '일반 ISA · 서민형·농어민형', short: '서민·농어민형', nonTaxLimit: 4000000,
      totalLimit: 100000000, productive: false,
      rule: '이자·배당 순이익 400만 원까지 비과세, 초과분 9.9% 분리과세'
    },
    productive: {
      key: 'productive', label: '생산적금융 ISA (2027년~)', short: '생산적금융', nonTaxLimit: null,
      totalLimit: 200000000, productive: true,
      rule: '이자·배당 전액 비과세(한도 없음), 2027년 1월 1일 이후 가입·연장분'
    }
  };

  var TYPE_ORDER = ['general', 'seomin', 'productive'];

  var MAX_AMOUNT = 100000000000; // 1,000억원 — 입력 상한
  var MAX_AGE = 120;

  function toInt(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.floor(v) : 0;
    var s = String(v == null ? '' : v).replace(/[^0-9-]/g, '');
    if (!s || s === '-') return 0;
    var n = Number(s);
    return isFinite(n) ? Math.floor(n) : 0;
  }

  function clampInt(v, lo, hi) {
    var n = toInt(v);
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  function floorDiv(a, d) {
    var q = Math.floor(Math.abs(a) / d);
    return a < 0 ? -q : q;
  }

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    if (n < 0) return '-' + fmtNum(-n);
    var s = String(n);
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** 일반과세 계좌 세금 — 이자·배당 15.4% (소득세 14% + 지방소득세 1.4%) */
  function ordinaryTax(income) {
    var x = Math.max(0, toInt(income));
    return x > 0 ? floorDiv(x * RULES.ordinaryRate, 1000) : 0;
  }

  /** 일반 ISA 세금 — 비과세 한도(200만/400만) 초과분 × 9.9% (9% + 지방 0.9%) */
  function isaTax(income, nonTaxLimit) {
    var x = Math.max(0, toInt(income));
    var over = x - Math.max(0, toInt(nonTaxLimit));
    return over > 0 ? floorDiv(over * RULES.isaSeparateRate, 1000) : 0;
  }

  /** 생산적금융 ISA 세금 — 이자·배당 전액 비과세 */
  function productiveTax() { return 0; }

  /** 연간 납입한도 — 가입 첫 해는 두 ISA 모두 2,000만원.
   *  못 채운 한도는 두 ISA 모두 다음 해로 이월(일반 ISA 최대 4년, 생산적금융 ISA 최대 9년). */
  function annualLimitFor(yearsElapsed, typeKey) {
    var y = clampInt(yearsElapsed, 0, 60);
    var maxY = typeKey === 'productive' ? RULES.productiveMaxYears : RULES.generalMaxYears;
    var used = Math.min(y, maxY);
    return RULES.annualLimit * (1 + used);
  }

  /**
   * ISA 절세 계산
   * @param {object} input
   *   income        연간 이자·배당소득(세전 순이익, 원)
   *   isaType       'general' | 'seomin' | 'productive'
   *   contribution  2027년 납입 예정액(원)
   *   age           만 나이(세)
   *   military      군 복무 기간(년, 0~6 — 청년 나이에서 차감)
   *   prevSalary    직전 과세기간 총급여(원)
   *   curSalary     해당 연도 총급여(원)
   *   marginRate    소득세 한계세율(%) — 6·15·24·35·38·40·42·45 중 하나(기본 15)
   */
  function compute(input) {
    var o = input || {};
    var type = TYPES[o.isaType] ? TYPES[o.isaType] : TYPES.productive;

    var income = clampInt(o.income, 0, MAX_AMOUNT);
    var contribution = clampInt(o.contribution, 0, MAX_AMOUNT);
    var age = clampInt(o.age, 0, MAX_AGE);
    var military = clampInt(o.military, 0, RULES.youthMilitaryMax);
    var prevSalary = clampInt(o.prevSalary, 0, MAX_AMOUNT);
    var curSalary = clampInt(o.curSalary, 0, MAX_AMOUNT);
    var marginRate = RULES.marginRates.indexOf(toInt(o.marginRate)) >= 0 ? toInt(o.marginRate) : 15;

    var warnings = [];
    var infos = [];

    // ① 세금 비교 — 일반과세 / 일반 ISA 일반형 / 서민·농어민형 / 생산적금융 ISA
    var taxOrdinary = ordinaryTax(income);
    var taxGeneralIsa = isaTax(income, RULES.generalIsaNonTax);
    var taxSeominIsa = isaTax(income, RULES.seominIsaNonTax);
    var taxProductive = productiveTax();

    var taxMap = { general: taxGeneralIsa, seomin: taxSeominIsa, productive: taxProductive };
    var myTax = taxMap[type.key];

    var savingOrdinary = taxOrdinary - myTax;
    var savingVsGeneralIsa = taxGeneralIsa - myTax;
    var afterTax = income - myTax;
    var effectiveRate = income > 0 ? Math.round(myTax * 10000 / income) / 100 : 0;

    // ② 납입한도 — 2027년(가입 첫 해) 연 2,000만원, 총 1억(일반)·2억(생산적금융)
    var annualLimit = annualLimitFor(0, type.key);
    var totalLimit = type.totalLimit;
    var limitRemaining = Math.max(0, annualLimit - contribution);
    var limitExcess = Math.max(0, contribution - annualLimit);
    var limitCapped = Math.min(contribution, annualLimit);

    // 2028년(가입 2년 차) 연간 한도 — 두 ISA 모두 미사용 이월 포함: 2,000만 × (1 + 1) = 4,000만
    var nextYearLimit = annualLimitFor(1, type.key);
    var carryOver = true; // 일반 ISA·생산적금융 ISA 모두 미사용 한도 이월(현행 유지)

    // ③ 청년 소득공제 — 생산적금융 ISA 가입자만(조특법 제91조의29)
    var effectiveAge = Math.max(0, age - military);
    var ageEligible = effectiveAge >= RULES.youthMinAge && effectiveAge <= RULES.youthMaxAge;
    var prevSalaryEligible = prevSalary <= RULES.youthPrevSalaryCap;
    var curSalaryExcluded = curSalary > RULES.youthCurSalaryCap;
    var youthEligible = ageEligible && prevSalaryEligible; // 가입·공제 자격(나이 + 직전 총급여)
    var youthApplied = youthEligible && !curSalaryExcluded && type.productive;
    var deductionBase = youthApplied ? limitCapped : 0;
    var deductionRaw = floorDiv(deductionBase * RULES.youthDeductionRate, 100);
    var youthDeduction = Math.min(deductionRaw, RULES.youthDeductionCap);

    // 소득공제는 과세표준을 줄이는 방식 → 절세액 ≈ 공제액 × 한계세율, 지방소득세 10% 별도
    var youthSavingIncome = floorDiv(youthDeduction * marginRate, 100);
    var youthSavingLocal = floorDiv(youthSavingIncome, 10);
    var youthSavingTotal = youthSavingIncome + youthSavingLocal;

    // ④ 비교 표
    var compare = [
      { key: 'ordinary', label: '일반과세 계좌', note: '이자·배당 15.4%', tax: taxOrdinary, afterTax: income - taxOrdinary },
      { key: 'general', label: '일반 ISA · 일반형', note: '200만 원 비과세 + 초과분 9.9%', tax: taxGeneralIsa, afterTax: income - taxGeneralIsa },
      { key: 'seomin', label: '일반 ISA · 서민·농어민형', note: '400만 원 비과세 + 초과분 9.9%', tax: taxSeominIsa, afterTax: income - taxSeominIsa },
      { key: 'productive', label: '생산적금융 ISA', note: '이자·배당 전액 비과세', tax: taxProductive, afterTax: income - taxProductive }
    ];

    // ⑤ 상태·배지
    var status, badge, sub;
    if (type.productive) {
      status = 'productive';
      badge = '전액 비과세 · 세금 0원';
      sub = '연 ' + fmtNum(income) + '원 이자·배당 → 세금 0원 (일반과세 ' + fmtNum(taxOrdinary) + '원 · 일반 ISA 일반형 ' + fmtNum(taxGeneralIsa) + '원)';
    } else if (income <= type.nonTaxLimit) {
      status = 'within';
      badge = '비과세 한도 이내 · 세금 0원';
      sub = '비과세 ' + fmtNum(type.nonTaxLimit) + '원 이하라 세금 0원 — 한도를 넘으면 초과분에 9.9%';
    } else {
      status = 'taxed';
      badge = '초과분 9.9% 분리과세';
      sub = '비과세 ' + fmtNum(type.nonTaxLimit) + '원을 넘는 ' + fmtNum(income - type.nonTaxLimit) + '원 × 9.9% = ' + fmtNum(myTax) + '원';
    }

    // ⑥ 경고
    if (limitExcess > 0) {
      warnings.push('2027년 연간 납입한도 2,000만 원을 ' + fmtNum(limitExcess) + '원 넘었습니다. 초과분은 납입할 수 없고, 이 계산의 청년 소득공제도 한도 안의 ' + fmtNum(limitCapped) + '원까지만 반영했습니다. (일반 ISA·생산적금융 ISA 모두 연 2,000만 원, 못 채운 한도는 다음 해로 이월됩니다.)');
    }
    if (income > 20000000) {
      warnings.push('연간 이자·배당소득이 2,000만 원을 넘으면 일반 계좌는 금융소득종합과세 대상이 되어 다른 소득과 합산해 최대 45% 세율이 붙습니다. 이 비교는 15.4% 원천징수만 반영했습니다. 직전 3개 과세기간 중 1회 이상 금융소득종합과세 대상자였던 사람은 ISA·생산적금융 ISA 특례를 받을 수 없습니다.');
    }
    if (type.productive && ageEligible === false) {
      infos.push('만 나이 기준 ' + effectiveAge + '세(군 복무 ' + military + '년 차감 후)로 청년 소득공제 대상(15~34세)이 아닙니다. 청년 나이 범위는 대통령령으로 정하며, 정부안은 15~34세에 군 복무 기간을 최대 6년 빼 주는 방식입니다.');
    } else if (type.productive && ageEligible && !prevSalaryEligible) {
      infos.push('직전 과세기간 총급여 ' + fmtNum(prevSalary) + '원이 7,500만 원을 넘어 청년 소득공제 대상이 아닙니다(근로소득이 없으면 종합소득금액 6,300만 원 이하 기준).');
    } else if (type.productive && youthEligible && curSalaryExcluded) {
      warnings.push('해당 연도 총급여 ' + fmtNum(curSalary) + '원이 8,500만 원을 넘으면 그해 연말정산에서 청년 소득공제가 빠집니다(종합소득금액 7,000만 원 초과도 같음). 계좌의 전액 비과세 혜택은 그대로 유지됩니다.');
    }
    if (!type.productive && youthEligible) {
      infos.push('청년 소득공제(납입액 10%, 연 200만 원 한도)는 생산적금융 ISA에만 있습니다. 일반 ISA를 선택한 위 비교에는 반영하지 않았습니다.');
    }
    if (type.productive && youthEligible && !curSalaryExcluded && youthDeduction > 0) {
      infos.push('청년 소득공제 ' + fmtNum(youthDeduction) + '원은 과세표준을 줄이는 방식이라 세금이 그만큼 줄어듭니다. 한계세율 ' + marginRate + '% 기준 예상 절세액은 ' + fmtNum(youthSavingIncome) + '원, 지방소득세를 포함하면 ' + fmtNum(youthSavingTotal) + '원입니다. 청년 가입자가 원금을 인출하면 소득공제받은 금액에 대한 소득세가 추징됩니다.');
    }
    if (type.productive && youthEligible && !curSalaryExcluded && youthDeduction === 0) {
      infos.push('2027년 납입 예정액이 없어 청년 소득공제 대상액이 0원입니다. 납입액의 10%(연 200만 원 한도)가 소득공제됩니다.');
    }

    // 안내 — 유형별 조언
    if (type.key === 'general' || type.key === 'seomin') {
      infos.push('일반 ISA는 계약기간 최소 3년(연장 가능·최대 기간 제한 없음), 연 2,000만 원·총 1억 원이고, 그해에 못 채운 연간 납입한도는 다음 해로 이월됩니다(경과연수 최대 4년, 2,000만 원 × [1 + 경과연수] − 누적납입액). 2026년 8월 발표안의 계약 최대 5년·이월 폐지 방안은 2026년 9월 1일 정부 확정안에서 철회되어 현행 규정이 그대로 적용됩니다.');
    }
    if (type.key === 'general' || type.key === 'seomin') {
      if (income > type.nonTaxLimit) {
        infos.push('이자·배당이 비과세 한도를 넘으면 생산적금융 ISA(2027년 시행, 이자·배당 전액 비과세·총 2억 원)를 함께 검토할 수 있습니다. 다만 생산적금융 ISA는 국내 상장주식·국내 주식형 펀드·국민성장펀드·BDC·예탁금 등 국내 자산만 담을 수 있어 해외주식·해외지수 ETF는 넣을 수 없습니다.');
      } else {
        infos.push('이자·배당이 비과세 한도 이내라 일반 ISA만으로도 세금이 0원입니다. 일반 ISA는 예·적금·채권·국내 상장 해외 ETF까지 담을 수 있고, 생산적금융 ISA와 별도 계좌로 함께 가질 수 있습니다.');
      }
    }
    if (type.key === 'seomin') {
      infos.push('서민형·농어민형은 가입·연장일 기준 직전 과세기간 총급여 5,000만 원 이하(또는 종합소득금액 3,800만 원 이하)이거나 농어민인 경우 400만 원까지 비과세됩니다.');
    }
    if (type.productive) {
      infos.push('생산적금융 ISA는 이자·배당 전액 비과세(한도 없음)에 더해 농어촌특별세도 비과세입니다. 국내 상장주식, 60% 이상을 국내 상장주식에 투자하는 국내 주식형 펀드, 국민성장펀드, 기업성장집합투자기구(BDC), 예탁금 등에만 투자할 수 있고, 국외상장주식에 투자하는 펀드·외국집합투자증권은 제외됩니다.');
      infos.push('가입 후 3년 안에 원금을 넘겨 인출하면 계좌를 해지한 것으로 보고 비과세받은 이자·배당소득에 대한 소득세를 추징합니다. 일반 ISA·생산적금융 ISA·청년도약계좌·청년미래적금 만기 자금은 2억 원 한도로 생산적금융 ISA에 일시납할 수 있습니다(연간 한도 예외).');
    }
    infos.push('생산적금융 ISA는 2026년 12월 2일 국회를 통과하고 12월 22일 공포된 조세특례제한법 개정(법률 제22159호)으로 신설됐습니다. 법 적용일은 2027년 1월 1일이지만 금융위원회는 계좌 출시를 2027년 하반기로 예고했습니다. 지금 가입할 수 있는 상품이 아닙니다.');

    // ⑦ 계산 과정 표
    var rows = [];
    rows.push({ label: '연간 이자·배당소득 (세전)', amount: fmtNum(income) + '원', note: '계좌 안 이자·배당 소득의 합계(손익통산 후 순이익)' });
    rows.push({ label: '일반과세 계좌 세금 (15.4%)', amount: '−' + fmtNum(taxOrdinary) + '원', note: '소득세 14% + 지방소득세 1.4%' });
    rows.push({ label: '일반 ISA 일반형 세금', amount: '−' + fmtNum(taxGeneralIsa) + '원', note: '비과세 200만 원 초과분 × 9.9%' });
    rows.push({ label: '일반 ISA 서민·농어민형 세금', amount: '−' + fmtNum(taxSeominIsa) + '원', note: '비과세 400만 원 초과분 × 9.9%' });
    rows.push({ label: '생산적금융 ISA 세금', amount: '−' + fmtNum(taxProductive) + '원', note: '이자·배당 전액 비과세(한도 없음) · 농어촌특별세도 비과세' });
    rows.push({ label: '내 유형(' + type.short + ') 연간 세금', amount: '−' + fmtNum(myTax) + '원', note: type.rule, total: true });
    rows.push({ label: '일반계좌 대비 절세액', amount: '+' + fmtNum(savingOrdinary) + '원', note: '일반과세 세금 ' + fmtNum(taxOrdinary) + '원 − 내 유형 세금 ' + fmtNum(myTax) + '원', total: true });
    if (!type.productive) {
      rows.push({ label: '생산적금융 ISA로 바꾸면 추가 절세', amount: '+' + fmtNum(savingVsGeneralIsa) + '원', note: '일반 ISA 일반형 세금 ' + fmtNum(taxGeneralIsa) + '원 − 생산적금융 ISA 세금 0원 (해외자산 투자 불가)' });
    }
    rows.push({
      label: '2027년 납입 예정액',
      amount: fmtNum(contribution) + '원',
      note: '연간 한도 ' + fmtNum(annualLimit) + '원 · ' + (limitExcess > 0 ? '한도 초과 ' + fmtNum(limitExcess) + '원' : '남은 한도 ' + fmtNum(limitRemaining) + '원')
    });
    rows.push({ label: '청년 소득공제 대상액', amount: fmtNum(youthDeduction) + '원', note: youthApplied ? '납입액 ' + fmtNum(deductionBase) + '원 × 10%, 연 200만 원 한도' : (type.productive ? (youthEligible && curSalaryExcluded ? '해당 연도 총급여 8,500만 원 초과 — 공제 배제' : '청년 소득공제 요건 미해당') : '생산적금융 ISA 가입자만 대상') });
    rows.push({ label: '청년 소득공제 예상 절세 (한계세율 ' + marginRate + '% + 지방세)', amount: '+' + fmtNum(youthSavingTotal) + '원', note: '소득세 ' + fmtNum(youthSavingIncome) + '원 + 지방소득세 ' + fmtNum(youthSavingLocal) + '원' });

    var api = {
      RULES: RULES,
      TYPES: TYPES,
      TYPE_ORDER: TYPE_ORDER,
      compute: compute,
      ordinaryTax: ordinaryTax,
      isaTax: isaTax,
      annualLimitFor: annualLimitFor,
      floorDiv: floorDiv,
      toInt: toInt,
      fmtNum: fmtNum
    };

    return {
      ok: true,
      isaType: type.key,
      isaTypeLabel: type.label,
      isaTypeShort: type.short,
      isaTypeProductive: type.productive,
      income: income,
      taxOrdinary: taxOrdinary,
      taxGeneralIsa: taxGeneralIsa,
      taxSeominIsa: taxSeominIsa,
      taxProductive: taxProductive,
      myTax: myTax,
      afterTax: afterTax,
      savingOrdinary: savingOrdinary,
      savingVsGeneralIsa: savingVsGeneralIsa,
      effectiveRate: effectiveRate,
      contribution: contribution,
      annualLimit: annualLimit,
      totalLimit: totalLimit,
      limitRemaining: limitRemaining,
      limitExcess: limitExcess,
      limitCapped: limitCapped,
      nextYearLimit: nextYearLimit,
      carryOver: carryOver,
      age: age,
      military: military,
      effectiveAge: effectiveAge,
      ageEligible: ageEligible,
      prevSalary: prevSalary,
      prevSalaryEligible: prevSalaryEligible,
      curSalary: curSalary,
      curSalaryExcluded: curSalaryExcluded,
      youthEligible: youthEligible,
      youthApplied: youthApplied,
      deductionBase: deductionBase,
      youthDeduction: youthDeduction,
      marginRate: marginRate,
      youthSavingIncome: youthSavingIncome,
      youthSavingLocal: youthSavingLocal,
      youthSavingTotal: youthSavingTotal,
      compare: compare,
      status: status,
      badge: badge,
      sub: sub,
      rows: rows,
      warnings: warnings,
      infos: infos
    };
  }

  var api = {
    RULES: RULES,
    TYPES: TYPES,
    TYPE_ORDER: TYPE_ORDER,
    compute: compute,
    ordinaryTax: ordinaryTax,
    isaTax: isaTax,
    annualLimitFor: annualLimitFor,
    floorDiv: floorDiv,
    toInt: toInt,
    fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.IsaTax = api;
})(typeof window !== 'undefined' ? window : globalThis);
