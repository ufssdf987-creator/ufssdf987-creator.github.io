/*!
 * calc.js — 근로장려금·자녀장려금 계산 엔진 (2026년 귀속)
 * 모든 수치의 단일 출처입니다. 화면(app.js)은 이 RULES 밖의 숫자를 만들지 않습니다.
 *
 * 근거
 *  · 조세특례제한법 제100조의3(신청자격) · 제100조의5(근로장려금의 산정)
 *  · 조세특례제한법 제100조의7 제3항(결정 — 최소지급 보정)
 *  · 조세특례제한법 제100조의28(자녀장려금 신청자격) · 제100조의29(자녀장려금의 산정)
 *  · 같은 법 시행령 제100조의4(재산의 범위·평가) · 별표 11 · 별표 11의2
 *  · 국세청 「근로·자녀장려금」 안내, 보도참고자료 2026.4.30 · 2026.11.2
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-28',
    year: 2026,
    /* 가구원 재산 합계액 (시행령 제100조의4, 과세기간 종료일이 속한 해 6.1 기준) */
    assets: {
      limit: 240000000,      // 2.4억원 미만이어야 신청 가능
      reduceFrom: 170000000, // 1.7억원 이상이면 산정액의 50%만 지급
      reduceRate: 0.5
    },
    /* 최소지급 보정 (법 제100조의7 제3항) */
    minimum: {
      zeroBelow: 15000,      // 산정액 1만5천원 미만 → 지급 없음
      increaseFloor: 100000, // 점증구간 산정액 1만5천~10만원 → 10만원
      decreaseFloor: 30000   // 점감구간 산정액 1만5천~3만원 → 3만원
    },
    /* 신청 구분별 지급률 */
    rates: {
      regular: 1,    // 정기신청 5.1~6.1 (법정 지급기한 9월 말)
      late: 0.95,    // 기한 후 신청 6.2~12.1 — 5% 감액
      semi: 0.35     // 반기신청 상반기분 — 연간 산정액의 35%
    },
    /* 근로장려금 — 2026년 귀속(현행) */
    types: {
      solo: {
        label: '단독가구',
        incomeLimit: 22000000,
        max: 1650000,
        phaseInEnd: 4000000,
        flatEnd: 9000000
      },
      one_earner: {
        label: '홑벌이가구',
        incomeLimit: 32000000,
        max: 2850000,
        phaseInEnd: 7000000,
        flatEnd: 14000000
      },
      dual_earner: {
        label: '맞벌이가구',
        incomeLimit: 44000000,
        max: 3300000,
        phaseInEnd: 8000000,
        flatEnd: 17000000
      }
    },
    /* 자녀장려금 — 가구유형별 1인당 산정 (법 제100조의29) */
    ctc: {
      incomeLimit: 70000000,
      perChildMax: 1000000,
      taperSlope: 500000, // 100만원 − (총급여액 등 − 기준) × 50/분모
      one_earner: { fullUntil: 21000000, denom: 49000000 },
      dual_earner: { fullUntil: 25000000, denom: 45000000 }
    },
    /* 2027년 귀속 개정분 — 조세특례제한법 개정(법률 제22152호, 2026.12.22 공포) · 2027년 귀속부터 시행 */
    next: {
      label: '2027년 귀속(개정)',
      types: {
        solo: { label: '단독가구', incomeLimit: 26000000, max: 1800000, phaseInEnd: 4000000, flatEnd: 9000000 },
        one_earner: { label: '홑벌이가구', incomeLimit: 37000000, max: 3100000, phaseInEnd: 7000000, flatEnd: 14000000 },
        dual_earner: { label: '맞벌이가구', incomeLimit: 52000000, max: 3600000, phaseInEnd: 8000000, flatEnd: 18000000 }
      }
    }
  };

  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function typeOf(key) {
    return RULES.types[key] || RULES.types.solo;
  }

  /** 구간 판정: increase | flat | decrease | out */
  function phaseOf(typeKey, income, rules) {
    var t = (rules || RULES.types)[typeKey] || RULES.types.solo;
    if (income <= 0) return 'zero';
    if (income >= t.incomeLimit) return 'out';
    if (income < t.phaseInEnd) return 'increase';
    if (income < t.flatEnd) return 'flat';
    return 'decrease';
  }

  /** 근로장려금 산정식 (법 제100조의5 제1항) */
  function earnRaw(typeKey, income, rules) {
    var t = (rules || RULES.types)[typeKey] || RULES.types.solo;
    var x = num(income);
    if (x <= 0 || x >= t.incomeLimit) return 0;
    if (x < t.phaseInEnd) return x * t.max / t.phaseInEnd;
    if (x < t.flatEnd) return t.max;
    return Math.max(0, t.max - (x - t.flatEnd) * t.max / (t.incomeLimit - t.flatEnd));
  }

  /**
   * 산정표 값 (법 제100조의5 제5항 · 시행령 별표 11)
   * 표는 총급여액 등을 10만원 구간으로 나누고, 그 구간 안에서 산정식이 닿는 가장 큰 값을
   * 1,000원 단위로 올린 값을 적습니다. 그래서 구간 상한·하한 중 큰 쪽을 올림합니다
   * (점증구간은 상한, 점감구간은 하한이 최대값).
   */
  function earnTable(typeKey, income, rules) {
    var t = (rules || RULES.types)[typeKey] || RULES.types.solo;
    var x = num(income);
    /* 시행령 별표 11 산정표는 총급여액 등 40,000원부터 시작한다. 그 미만은 산정액 없음(0원) → 최소지급 보정 대상도 아님 */
    if (x < 40000 || x >= t.incomeLimit) return 0;
    var width = x < 100000 ? 30000 : 100000;
    var start = Math.floor(x / width) * width;
    var end = Math.min(start + width, t.incomeLimit);
    var m = Math.max(earnRaw(typeKey, start, rules), earnRaw(typeKey, end, rules));
    return Math.ceil(m / 1000) * 1000;
  }

  /** 최소지급 보정 (법 제100조의7 제3항) */
  function applyMinimum(raw, phase) {
    if (raw <= 0) return 0;
    if (raw < RULES.minimum.zeroBelow) return 0;
    if (phase === 'increase' && raw < RULES.minimum.increaseFloor) return RULES.minimum.increaseFloor;
    if (phase === 'decrease' && raw < RULES.minimum.decreaseFloor) return RULES.minimum.decreaseFloor;
    return raw;
  }

  /** 자녀장려금 1인당 산정액 (법 제100조의29 제1항) */
  function childRaw(typeKey, income) {
    var c = RULES.ctc[typeKey];
    if (!c) return 0;
    var x = num(income);
    if (x >= RULES.ctc.incomeLimit) return 0;
    if (x < c.fullUntil) return RULES.ctc.perChildMax;
    return Math.max(0, RULES.ctc.perChildMax - (x - c.fullUntil) * RULES.ctc.taperSlope / c.denom);
  }

  /** 자녀장려금 산정표 값 (시행령 별표 11의2 — 50만원 구간) */
  function childTable(typeKey, income) {
    var c = RULES.ctc[typeKey];
    if (!c) return 0;
    var x = num(income);
    if (x >= RULES.ctc.incomeLimit) return 0;
    var width = 500000;
    var start = Math.floor(x / width) * width;
    var end = Math.min(start + width, RULES.ctc.incomeLimit);
    var m = Math.max(childRaw(typeKey, start), childRaw(typeKey, end));
    return Math.ceil(m / 1000) * 1000;
  }

  function compute(p) {
    p = p || {};
    var typeKey = RULES.types[p.type] ? p.type : 'solo';
    var t = typeOf(typeKey);

    var income = num(p.income);        // 총급여액 등 (근로 + 사업×조정률 + 종교인)
    var extra = num(p.extraIncome);    // 이자·배당·연금·기타소득
    var totalIncome = income + extra;  // 연간 총소득 (자격 판정)
    var assets = num(p.assets);
    var children = Math.min(10, Math.floor(num(p.children)));
    var childCredit = num(p.childCredit); // 연말정산 자녀세액공제 받은 금액
    var timing = RULES.rates[p.timing] != null ? p.timing : 'regular';
    var rate = RULES.rates[timing];

    var phase = phaseOf(typeKey, income);
    var raw = earnTable(typeKey, income);
    var formula = earnRaw(typeKey, income);
    var assetCut = assets >= RULES.assets.reduceFrom && assets < RULES.assets.limit;

    var incomeOk = totalIncome < t.incomeLimit;
    var assetsOk = assets > 0 && assets < RULES.assets.limit;
    var noAssets = assets <= 0;
    var eligible = (income > 0 && incomeOk) && (noAssets || assetsOk);

    var afterAssets = assetCut ? raw * RULES.assets.reduceRate : raw;
    var afterMin = applyMinimum(afterAssets, phase);
    var minApplied = afterMin - afterAssets > 1;
    var paid = eligible ? afterMin * rate : 0;

    var ctcApplies = !!RULES.ctc[typeKey];
    var ctcPer = ctcApplies ? childTable(typeKey, income) : 0;
    var ctcRaw = ctcPer * children;
    var ctcAfterAssets = assetCut ? ctcRaw * RULES.assets.reduceRate : ctcRaw;
    var ctcAfterCredit = Math.max(0, ctcAfterAssets - childCredit);
    var ctcPaid = eligible ? ctcAfterCredit * rate : 0;

    var ctcIncomeOk = ctcApplies && (children > 0) && totalIncome < RULES.ctc.incomeLimit;

    var checks = [
      {
        name: '소득요건 — ' + (typeKey === 'dual_earner' ? '부부합산 ' : '') + '연간 총소득 ' + fmtMan(t.incomeLimit) + '원 미만',
        detail: '내 총소득 ' + (totalIncome > 0 ? fmtWon(totalIncome) : '—')
          + (income > 0 && extra > 0 ? ' (총급여액 등 ' + fmtWon(income) + ' + 이자·배당·연금·기타 ' + fmtWon(extra) + ')' : ''),
        ok: income > 0 ? incomeOk : 'warn'
      },
      {
        name: '재산요건 — 가구원 재산 합계 2억 4,000만원 미만',
        detail: noAssets ? '재산을 입력하지 않아 0원으로 계산했습니다'
          : (assetsOk ? fmtWon(assets) + (assetCut ? ' · 1.7억 이상이라 50%만 지급' : '')
            : fmtWon(assets) + ' · 2.4억 이상이라 대상 제외'),
        ok: noAssets ? 'warn' : (assetsOk ? (assetCut ? 'warn' : true) : false)
      },
      {
        name: '자녀장려금 — 18세 미만 부양자녀와 총소득 7,000만원 미만',
        detail: !ctcApplies ? '단독가구는 자녀장려금 대상이 아닙니다'
          : (children <= 0 ? '부양자녀가 없어 근로장려금만 계산합니다'
            : (ctcIncomeOk ? '부양자녀 ' + children + '명 · 총소득 ' + fmtWon(totalIncome) + '으로 요건 충족'
              : '총소득이 7,000만원을 넘어 자녀장려금은 지급되지 않습니다')),
        ok: !ctcApplies ? 'none' : (children <= 0 ? 'none' : (ctcIncomeOk ? true : false))
      },
      {
        name: '신청 구분 — ' + timingLabel(timing),
        detail: timing === 'regular' ? '산정액 100% 지급'
          : timing === 'late' ? '기한 후 신청은 산정액의 95%만 지급'
            : '상반기분은 연간 산정액의 35%를 먼저 지급 (6월에 정산)',
        ok: timing === 'regular' ? true : 'warn'
      }
    ];

    /* 2027년 귀속(개정) 비교 — 같은 소득을 개정 기준에 넣은 값 */
    var nRules = RULES.next.types;
    var nType = nRules[typeKey];
    var nPhase = phaseOf(typeKey, income, nRules);
    var nRaw = earnTable(typeKey, income, nRules);
    var nAfterAssets = assetCut ? nRaw * RULES.assets.reduceRate : nRaw;
    var nAfterMin = applyMinimum(nAfterAssets, nPhase);
    var nPaid = nAfterMin * rate + ctcPaid; // 자녀장려금은 개정안에 변경 없음

    var scope = {
      incomeLimit: t.incomeLimit,
      phaseInEnd: t.phaseInEnd,
      flatEnd: t.flatEnd,
      max: t.max,
      nextIncomeLimit: nType.incomeLimit,
      nextMax: nType.max
    };

    return {
      type: typeKey,
      typeLabel: t.label,
      income: income,
      extraIncome: extra,
      totalIncome: totalIncome,
      assets: assets,
      children: children,
      childCredit: childCredit,
      timing: timing,
      rate: rate,
      phase: phase,
      phaseLabel: phaseLabel(phase),
      assetCut: assetCut,
      incomeOk: income > 0 ? incomeOk : null,
      assetsOk: noAssets ? null : assetsOk,
      eligible: eligible,
      eitc: {
        raw: raw,
        formula: formula,
        afterAssets: afterAssets,
        afterMin: afterMin,
        minApplied: minApplied,
        paid: paid
      },
      ctc: {
        applies: ctcApplies,
        perChild: ctcPer,
        raw: ctcRaw,
        afterAssets: ctcAfterAssets,
        afterCredit: ctcAfterCredit,
        paid: ctcPaid
      },
      total: paid + ctcPaid,
      checks: checks,
      scope: scope,
      next: {
        label: RULES.next.label,
        incomeLimit: nType.incomeLimit,
        max: nType.max,
        phase: nPhase,
        raw: nRaw,
        eitcPaid: nAfterMin * rate,
        paid: nPaid,
        diff: nPaid - (paid + ctcPaid)
      }
    };
  }

  function timingLabel(key) {
    return key === 'late' ? '기한 후 신청(6.2~12.1)' : key === 'semi' ? '반기신청(상반기분)' : '정기신청(5.1~6.1)';
  }

  function phaseLabel(p) {
    if (p === 'increase') return '점증구간';
    if (p === 'flat') return '평탄구간';
    if (p === 'decrease') return '점감구간';
    if (p === 'out') return '소득 상한 초과';
    return '구간 없음';
  }

  function fmtWon(v) {
    var n = Math.round(v || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function fmtMan(v) {
    return String(Math.round((v || 0) / 10000)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만';
  }

  global.EITC = {
    RULES: RULES,
    compute: compute,
    earnRaw: earnRaw,
    earnTable: earnTable,
    childRaw: childRaw,
    childTable: childTable,
    phaseOf: phaseOf,
    applyMinimum: applyMinimum,
    timingLabel: timingLabel,
    phaseLabel: phaseLabel
  };
})(typeof window !== 'undefined' ? window : this);
