/*!
 * calc.js — 2026 상속세 · 공제 계산 엔진 (상속세 및 증여세법)
 * ------------------------------------------------------------------
 * 순수 계산만 담당합니다(화면·저장 없음). tests/test_calc.py 가 이 파일을 그대로 실행해 검증합니다.
 *
 * 계산 순서
 *  ① 과세가액 = 상속재산가액 + 10년 내 사전증여재산 − 채무 − 장례비용(공과금)
 *  ② 상속공제 = max(일괄공제 5억, 기초 2억 + 인적공제) + 배우자상속공제 + 금융재산상속공제
 *     (공제 총액은 공제적용한도 = 과세가액 − 사전증여 과세표준 을 넘지 못함 · 제24조)
 *  ③ 과세표준 = 과세가액 − 상속공제
 *  ④ 산출세액 = 과세표준 × 10~50% 누진세율 − 누진공제 (제26조)
 *  ⑤ 증여세액공제(기납부 증여세) 차감 → 신고세액공제 3%(제69조) → 납부할 세액
 *
 * 기준: 2026년 11월 현행법(2024·2025년 개정안은 국회 부결로 세율·공제 그대로)
 *   세율 10/20/30/40/50%, 기초공제 2억, 자녀 1인 5천만, 미성년 1천만×19세까지 잔여연수,
 *   65세 이상 1인 5천만, 장애인 1천만×기대여명, 일괄공제 5억,
 *   배우자공제 최소 5억·최대 30억(법정상속분 한도), 금융재산공제 20%·2억 한도
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 법정 상수 (원) ─────────────────────────────────────── */
  var RULES = {
    basicDeduction: 200000000,        // 기초공제 2억 (제18조)
    lumpDeduction: 500000000,         // 일괄공제 5억 (제21조)
    childDeduction: 50000000,         // 자녀 1인당 5천만 (제20조①1)
    minorUnit: 10000000,              // 미성년 1천만 × 19세까지 잔여연수 (제20조①2)
    elderDeduction: 50000000,         // 65세 이상 1인당 5천만 (제20조①3)
    disabledUnit: 10000000,           // 장애인 1천만 × 기대여명 (제20조①4)
    spouseMin: 500000000,             // 배우자공제 최소 5억 (제19조④)
    spouseMax: 3000000000,            // 배우자공제 최대 30억 (제19조①2)
    spouseShareUnit: 1.5,             // 배우자 법정상속분 1.5 (민법 제1009조)
    financialRate: 0.20,              // 금융재산공제 20% (제22조)
    financialMin: 20000000,           // 2천만원
    financialMax: 200000000,          // 2억 한도
    filingCreditRate: 0.03,           // 신고세액공제 3% (제69조)
    funeralMin: 5000000,              // 장례비 최소 500만
    funeralMax: 15000000,             // 장례비 최대 1,500만(일반 1천만 + 봉안 500만)
    funeralGeneralMax: 10000000,      // 일반 장례비 1천만 한도
    funeralBurialMax: 5000000,        // 봉안시설·자연장지 500만 한도
    deductionCapThreshold: 500000000  // 공제한도 조정 기준 과세가액 5억 (제24조)
  };

  /* 누진세율 (제26조) — upTo: 이 금액 이하 구간의 상한 */
  var BRACKETS = [
    { upTo: 100000000, rate: 0.10, progressive: 0, label: '1억원 이하 10%' },
    { upTo: 500000000, rate: 0.20, progressive: 10000000, label: '1억~5억 20%' },
    { upTo: 1000000000, rate: 0.30, progressive: 60000000, label: '5억~10억 30%' },
    { upTo: 3000000000, rate: 0.40, progressive: 160000000, label: '10억~30억 40%' },
    { upTo: Infinity, rate: 0.50, progressive: 460000000, label: '30억 초과 50%' }
  ];

  var LIMITS = {
    estate: { min: 0, max: 1000000000000 },   // 1조
    debt: { min: 0, max: 1000000000000 },
    gifts: { min: 0, max: 1000000000000 },
    children: { min: 0, max: 12 },
    minors: { min: 0, max: 12 },
    minorYears: { min: 1, max: 18 },
    elders: { min: 0, max: 6 },
    disabled: { min: 0, max: 6 },
    disabledYears: { min: 1, max: 40 },
    parents: { min: 0, max: 2 },
    /* 표준 면제한도: 채무·사전증여가 없고 자녀가 있을 때 */
    standardLimit: { spouse: 1000000000, alone: 500000000 }
  };

  var FUNERAL_MODES = { basic: '기본 500만원', actual: '직접 입력' };

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function int(v) { return Math.round(num(v, 0)); }

  /** 입력값을 법령 범위 안으로 정리 */
  function normalize(input) {
    var i = input || {};
    var out = {
      realEstate: clamp(int(i.realEstate), LIMITS.estate.min, LIMITS.estate.max),
      financial: clamp(int(i.financial), LIMITS.estate.min, LIMITS.estate.max),
      other: clamp(int(i.other), LIMITS.estate.min, LIMITS.estate.max),
      debt: clamp(int(i.debt), LIMITS.debt.min, LIMITS.debt.max),
      funeralMode: i.funeralMode === 'actual' ? 'actual' : 'basic',
      funeralDirect: clamp(int(i.funeralDirect), 0, LIMITS.debt.max),
      funeralBurial: clamp(int(i.funeralBurial), 0, LIMITS.debt.max),
      gifts: clamp(int(i.gifts), LIMITS.gifts.min, LIMITS.gifts.max),
      giftTaxPaid: clamp(int(i.giftTaxPaid), 0, LIMITS.gifts.max),
      hasSpouse: !!i.hasSpouse,
      children: clamp(int(i.children), 0, LIMITS.children.max),
      minors: clamp(int(i.minors), 0, LIMITS.minors.max),
      minorYears: clamp(num(i.minorYears, 10), LIMITS.minorYears.min, LIMITS.minorYears.max),
      elders: clamp(int(i.elders), 0, LIMITS.elders.max),
      disabled: clamp(int(i.disabled), 0, LIMITS.disabled.max),
      disabledYears: clamp(num(i.disabledYears, 20), LIMITS.disabledYears.min, LIMITS.disabledYears.max),
      parents: clamp(int(i.parents), 0, LIMITS.parents.max)
    };
    if (out.minors > out.children) out.minors = out.children;
    return out;
  }

  /** 장례비용: 일반 장례비 500만~1,000만 + 봉안시설·자연장지 500만 (시행령 제9조②) */
  function funeralCost(input) {
    if (input.funeralMode !== 'actual') return RULES.funeralMin;
    var general = input.funeralDirect > 0
      ? clamp(input.funeralDirect, RULES.funeralMin, RULES.funeralGeneralMax)
      : RULES.funeralMin;
    var burial = clamp(input.funeralBurial || 0, 0, RULES.funeralBurialMax);
    return Math.min(general + burial, RULES.funeralMax);
  }

  /** 누진세율 적용 */
  function taxOf(base) {
    var b = Math.max(0, num(base, 0));
    if (b <= 0) {
      return { base: 0, rate: 0, progressive: 0, tax: 0, bracket: 0, label: '과세표준 없음' };
    }
    for (var k = 0; k < BRACKETS.length; k++) {
      var br = BRACKETS[k];
      if (b <= br.upTo) {
        var tax = Math.max(0, b * br.rate - br.progressive);
        return {
          base: b, rate: br.rate, progressive: br.progressive,
          tax: tax, bracket: k + 1, label: br.label
        };
      }
    }
    return { base: b, rate: 0.5, progressive: 460000000, tax: 0, bracket: 5, label: '30억 초과 50%' };
  }

  /** 배우자 법정상속분 (민법 제1009조): 배우자 1.5, 자녀·직계존속 각 1 */
  function spouseShare(input) {
    if (!input.hasSpouse) return 0;
    var children = Math.max(0, num(input.children, 0));
    var parents = Math.max(0, num(input.parents, 0));
    var others = children + parents;
    if (others <= 0) return 1;
    return RULES.spouseShareUnit / (RULES.spouseShareUnit + others);
  }

  /** 배우자 단독 상속(상속인이 배우자뿐) → 일괄공제 적용 불가 (제21조②) */
  function isSoleSpouse(input) {
    return !!input.hasSpouse && num(input.children, 0) === 0 && num(input.parents, 0) === 0;
  }

  /** 금융재산 상속공제 (제22조) */
  function financialDeduction(financial) {
    var net = Math.max(0, num(financial, 0));
    if (net <= 0) return 0;
    if (net <= RULES.financialMin) return net;
    return Math.min(Math.max(net * RULES.financialRate, RULES.financialMin), RULES.financialMax);
  }

  /** 상속공제 전체 내역 */
  function deductions(input) {
    var grossEstate = input.realEstate + input.financial + input.other;
    var funeral = funeralCost(input);
    var successionValue = Math.max(0, grossEstate + input.gifts - input.debt - funeral);

    var basic = RULES.basicDeduction;
    var child = input.children * RULES.childDeduction;
    var minor = input.minors * RULES.minorUnit * input.minorYears;
    var elder = input.elders * RULES.elderDeduction;
    var disabled = input.disabled * RULES.disabledUnit * input.disabledYears;
    var personal = child + minor + elder + disabled;

    var soleSpouse = isSoleSpouse(input);
    var lumpBase = basic + personal;
    var lumpApplied = soleSpouse ? lumpBase : Math.max(RULES.lumpDeduction, lumpBase);
    var lumpWon = !soleSpouse && RULES.lumpDeduction >= lumpBase;

    var share = spouseShare(input);
    var spouseBase = Math.max(0, grossEstate - input.debt + input.gifts);
    var spouseByShare = spouseBase * share;
    var spouseDed = input.hasSpouse
      ? Math.min(RULES.spouseMax, Math.max(RULES.spouseMin, spouseByShare))
      : 0;

    var financialDed = financialDeduction(input.financial);

    var rawTotal = lumpApplied + spouseDed + financialDed;
    var capBase = successionValue - (successionValue > RULES.deductionCapThreshold ? input.gifts : 0);
    var cap = Math.max(0, capBase);
    var total = Math.min(rawTotal, cap);

    return {
      grossEstate: grossEstate,
      funeral: funeral,
      gifts: input.gifts,
      debt: input.debt,
      successionValue: successionValue,
      basic: basic,
      child: child,
      minor: minor,
      elder: elder,
      disabled: disabled,
      personal: personal,
      lumpBase: lumpBase,
      lumpApplied: lumpApplied,
      lumpWon: lumpWon,
      soleSpouse: soleSpouse,
      spouseShare: share,
      spouseBase: spouseBase,
      spouseByShare: spouseByShare,
      spouseDed: spouseDed,
      financialDed: financialDed,
      rawTotal: rawTotal,
      cap: cap,
      capApplied: rawTotal > cap,
      total: total
    };
  }

  /** 세금 계산 핵심(면제한도 없이) — 정규화된 입력만 받습니다. */
  function core(input) {
    var d = deductions(input);
    var taxBase = Math.max(0, d.successionValue - d.total);
    var t = taxOf(taxBase);
    var grossTax = t.tax;
    var giftCredit = Math.min(input.giftTaxPaid, grossTax);
    var filingCredit = Math.max(0, grossTax - giftCredit) * RULES.filingCreditRate;
    var taxDue = Math.max(0, grossTax - giftCredit - filingCredit);
    return {
      input: input,
      deductions: d,
      funeralCost: d.funeral,
      successionValue: d.successionValue,
      deductionTotal: d.total,
      taxBase: taxBase,
      bracketRate: t.rate,
      bracketLabel: t.label,
      progressive: t.progressive,
      grossTax: grossTax,
      giftTaxCredit: giftCredit,
      filingCredit: filingCredit,
      taxDue: taxDue
    };
  }

  /** 재산 규모만 바꿔 핵심 계산 (금융재산 비중은 입력값 유지) */
  function coreWithEstate(input, totalEstate) {
    var total = input.realEstate + input.financial + input.other;
    var finRatio = total > 0 ? input.financial / total : 0;
    var financial = Math.round(totalEstate * finRatio);
    var realEstate = Math.max(0, Math.round(totalEstate - financial));
    var copy = {};
    for (var k in input) if (Object.prototype.hasOwnProperty.call(input, k)) copy[k] = input[k];
    copy.realEstate = realEstate;
    copy.financial = financial;
    copy.other = 0;
    return core(copy);
  }

  /** 상속세 0원 면제한도 (총 상속재산 기준) */
  function zeroLimitOf(input) {
    var lo = 0;
    var hi = 100000000000;   // 1,000억
    for (var k = 0; k < 70; k++) {
      var mid = (lo + hi) / 2;
      if (coreWithEstate(input, mid).taxDue <= 0) lo = mid; else hi = mid;
    }
    return Math.round(lo);
  }

  /** 전체 계산 */
  function evaluate(rawInput) {
    var input = normalize(rawInput);
    var r = core(input);
    var estateForRate = r.deductions.grossEstate > 0 ? r.deductions.grossEstate : r.successionValue;
    r.effectiveRate = estateForRate > 0 ? r.taxDue / estateForRate : 0;
    r.baseRate = r.taxBase > 0 ? r.grossTax / r.taxBase : 0;
    r.zeroLimit = zeroLimitOf(input);
    r.standardLimit = input.hasSpouse ? LIMITS.standardLimit.spouse : LIMITS.standardLimit.alone;
    r.headroom = r.zeroLimit - r.deductions.grossEstate;
    r.spouseSharePct = r.deductions.spouseShare;
    return r;
  }

  function evaluateWithEstate(rawInput, totalEstate) {
    return evaluate(coreWithEstate(normalize(rawInput), totalEstate).input);
  }

  function zeroLimit(rawInput) {
    return zeroLimitOf(normalize(rawInput));
  }

  /** 배우자 유무 비교 */
  function spouseCompare(rawInput) {
    var input = normalize(rawInput);
    var withSpouse = evaluate(input);
    var copy = normalize(input);
    copy.hasSpouse = false;
    var without = evaluate(copy);
    return [
      { label: '배우자 있음', hasSpouse: true, taxDue: withSpouse.taxDue, deduction: withSpouse.deductionTotal, zeroLimit: withSpouse.zeroLimit },
      { label: '배우자 없음', hasSpouse: false, taxDue: without.taxDue, deduction: without.deductionTotal, zeroLimit: without.zeroLimit }
    ];
  }

  /** 재산 규모별 세액 (같은 가족·채무·사전증여 조건) */
  var SCALE_STEPS = [300000000, 500000000, 700000000, 1000000000, 1500000000, 2000000000, 3000000000, 5000000000, 10000000000];
  function scaleTable(rawInput) {
    var input = normalize(rawInput);
    var current = input.realEstate + input.financial + input.other;
    var steps = SCALE_STEPS.slice();
    if (current > 0 && steps.indexOf(current) < 0) {
      steps.push(current);
      steps.sort(function (a, b) { return a - b; });
    }
    return steps.map(function (estate) {
      var r = coreWithEstate(input, estate);
      return {
        estate: estate,
        taxBase: r.taxBase,
        grossTax: r.grossTax,
        taxDue: r.taxDue,
        rate: estate > 0 ? r.taxDue / estate : 0,
        isCurrent: Math.abs(estate - current) < 1
      };
    });
  }

  /** 공제 항목 목록 (화면·공유 문구 공용) — 실제로 차감된 항목만 쌓아 합계가 총액과 맞도록 합니다. */
  function deductionRows(rawInput) {
    var input = normalize(rawInput);
    var d = deductions(input);
    var rows = [];

    function comma(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
    function short(v) {
      var n = Math.round(Math.abs(v));
      if (n >= 100000000) {
        var eok = Math.floor(n / 100000000);
        var man = Math.round((n % 100000000) / 10000);
        return man === 0 ? eok + '억원' : eok + '억 ' + comma(man) + '만원';
      }
      if (n >= 10000) return comma(n / 10000) + '만원';
      return comma(n) + '원';
    }

    var lumpWon = !d.soleSpouse && d.lumpWon;
    if (d.soleSpouse) {
      rows.push({ key: 'basic', label: '기초공제', amount: d.basic, note: '배우자 단독 상속이라 일괄공제 대신' });
    } else if (lumpWon) {
      rows.push({
        key: 'lump', label: '일괄공제', amount: RULES.lumpDeduction,
        note: '기초 2억 + 인적 ' + short(d.personal) + '보다 큼 (인적공제 대신)'
      });
    } else {
      rows.push({ key: 'basic', label: '기초공제', amount: d.basic, note: '누구나 2억' });
    }

    if (!lumpWon) {
      if (d.child) rows.push({ key: 'child', label: '자녀공제', amount: d.child, note: input.children + '명 × 5천만원' });
      if (d.minor) rows.push({ key: 'minor', label: '미성년자공제', amount: d.minor, note: input.minors + '명 × 1천만원 × ' + input.minorYears + '년' });
      if (d.elder) rows.push({ key: 'elder', label: '연로자공제', amount: d.elder, note: input.elders + '명 × 5천만원' });
      if (d.disabled) rows.push({ key: 'disabled', label: '장애인공제', amount: d.disabled, note: input.disabled + '명 × 1천만원 × ' + input.disabledYears + '년' });
    }
    if (d.spouseDed) {
      var sharePct = Math.round(d.spouseShare * 1000) / 10;
      var byShare = short(d.spouseByShare);
      var spouseNote;
      if (d.spouseByShare >= RULES.spouseMax) spouseNote = '법정상속분 ' + sharePct + '%가 30억을 넘어 30억 한도';
      else if (d.spouseByShare < RULES.spouseMin) spouseNote = '법정상속분 ' + sharePct + '%(' + byShare + ')보다 큰 최소 5억';
      else spouseNote = '법정상속분 ' + sharePct + '% 상당액(' + byShare + ')';
      rows.push({ key: 'spouse', label: '배우자상속공제', amount: d.spouseDed, note: spouseNote });
    }
    if (d.financialDed) rows.push({ key: 'financial', label: '금융재산상속공제', amount: d.financialDed, note: '순금융재산의 20% (최소 2천만·최대 2억)' });
    return rows;
  }

  var api = {
    DATA_DATE: DATA_DATE,
    RULES: RULES,
    BRACKETS: BRACKETS,
    LIMITS: LIMITS,
    FUNERAL_MODES: FUNERAL_MODES,
    SCALE_STEPS: SCALE_STEPS,
    normalize: normalize,
    funeralCost: funeralCost,
    taxOf: taxOf,
    spouseShare: spouseShare,
    isSoleSpouse: isSoleSpouse,
    financialDeduction: financialDeduction,
    deductions: deductions,
    deductionRows: deductionRows,
    core: core,
    coreWithEstate: coreWithEstate,
    evaluate: evaluate,
    evaluateWithEstate: evaluateWithEstate,
    zeroLimit: zeroLimit,
    spouseCompare: spouseCompare,
    scaleTable: scaleTable
  };

  root.InheritanceTaxCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
