/*!
 * calc.js — 기타소득세 계산기 (85호 /other-income-tax/)
 *   강연·자문·원고료, 공모전 상금, 경품·이벤트, 복권, 슬롯머신, 계약 위약금·지체상금 등
 *   기타소득의 유형별 법정 필요경비 · 과세최저한 · 원천징수세율 · 분리과세/종합과세를 계산합니다.
 * 2026-12-29 기준 — 소득세법 제14조·제21조·제37조·제55조·제84조·제129조, 같은 법 시행령 제21조·제87조.
 *
 * 유형별 법정 기준 (원문 대조 완료)
 *  ① 강연·자문·원고료(일시적 인적용역 제21조①19호 · 창작품 원고료·인세 제15호)
 *      필요경비 60% (시행령 제87조 제1의2호, 실제 경비가 더 크면 초과분도 인정)
 *      과세최저한 건별 5만 원(제84조 제3호) · 원천징수 20%(제129조①6호 라목) · 선택적 분리과세(제14조③8호 가목)
 *  ② 공모전·대회 입상 상금 — 공익법인·국가 시상 / 다수 순위 경쟁 대회
 *      필요경비 80% (시행령 제87조 제1호 가목) · 나머지 ①과 같음(제21조①1호)
 *  ③ 경품·이벤트·추첨권 당첨금(제21조①2호 중 복권 외)
 *      법정 필요경비 의제 없음(0%, 제37조②의 실제 경비만) · 5만 원(제84조③) · 20% · 선택적 분리과세
 *  ④ 복권 당첨금(제21조①2호 중 「복권 및 복권기금법」 제2조 복권)
 *      필요경비 의제 없음 · 과세최저한 건별 200만 원(제84조 제2호)
 *      무조건 분리과세(제14조③8호 라목) · 20%, 3억 원 초과분은 30%(제129조①6호 가목)
 *  ⑤ 슬롯머신 등 당첨금품(제21조①14호)
 *      필요경비 = 당첨 당시 투입 금액(제37조①2호) · 과세최저한 건별 200만 원(제84조②)
 *      무조건 분리과세(제14조③8호 마목, 시행령 제21조 제3호) · 20%, 3억 원 초과분 30%
 *  ⑥ 계약 위약금·배상금(제21조①10호)
 *      법정 필요경비 의제 없음(실제 경비만) · 5만 원 · 20% · 선택적 분리과세
 *  ⑦ 주택입주 지체상금(제21조①10호)
 *      필요경비 80% (시행령 제87조 제1호 다목) · 5만 원 · 20% · 선택적 분리과세
 *  ⑧ 직접 설정 — 20% 일반 기타소득 기준(선택적 분리과세), 필요경비·과세최저한은 사용자 선택
 *
 * 공통
 *  · 지방소득세 = 소득세의 10% (지방세법 제103조의13). 지방세 포함 22% / (3억 초과분) 33%.
 *  · 선택적 분리과세: 기타소득금액 연 300만 원 이하 + 원천징수된 소득 → 분리과세(원천징수로 종결) 또는
 *    종합과세 합산 중 선택(제14조③8호 가목 단서). 300만 원 초과·미원천징수면 종합과세 합산.
 *  · 금액은 원 단위 반올림(half-up). 실제 원천징수는 10원 미만 절사이므로 몇 원 차이가 날 수 있습니다.
 *  · 2027년 변경(법률 제22151호, 2026-12-22 공포 — 2027-01-01 지급분~): 사업소득 원천징수 3%→2%(지방세 포함 2.2%).
 *    기타소득의 세율(20%)·필요경비·과세최저한·300만 원 기준은 2027년에도 변하지 않습니다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-29',
    maxGross: 10000000000,        // 1건당 100억 원까지
    maxCount: 1000,               // 연간 1,000회까지
    separateLimit: 3000000,       // 제14조제3항제8호 가목 — 연간 기타소득금액 300만 원
    highRateLimit: 300000000,     // 제129조제1항제6호 가목 — 3억 원 초과분 30%
    baseRateBp: 2000,             // 20% (제129조제1항제6호 라목)
    highRateBp: 3000,             // 30% (3억 원 초과분)
    localRatioBp: 1000,           // 지방소득세 = 소득세의 10%
    brackets: [
      { upTo: 14000000, rateBp: 600, progressive: 0, label: '1,400만 원 이하', rateText: '6%' },
      { upTo: 50000000, rateBp: 1500, progressive: 1260000, label: '1,400만~5,000만 원', rateText: '15%' },
      { upTo: 88000000, rateBp: 2400, progressive: 5760000, label: '5,000만~8,800만 원', rateText: '24%' },
      { upTo: 150000000, rateBp: 3500, progressive: 15440000, label: '8,800만~1억 5,000만 원', rateText: '35%' },
      { upTo: 300000000, rateBp: 3800, progressive: 19940000, label: '1억 5,000만~3억 원', rateText: '38%' },
      { upTo: 500000000, rateBp: 4000, progressive: 25940000, label: '3억~5억 원', rateText: '40%' },
      { upTo: 1000000000, rateBp: 4200, progressive: 35940000, label: '5억~10억 원', rateText: '42%' },
      { upTo: Infinity, rateBp: 4500, progressive: 65940000, label: '10억 원 초과', rateText: '45%' }
    ],
    typeOrder: ['service', 'contestPublic', 'contestRanked', 'prize', 'lottery', 'slot', 'penalty', 'delayPenalty', 'custom'],
    types: {
      service: {
        key: 'service', label: '강연·자문·원고료 (일시적 인적용역)', short: '강연·자문·원고료',
        expenseRate: 60, expenseLaw: '시행령 제87조 제1의2호',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '소득세법 제21조 제1항 제19호(일시적 인적용역)·제15호(창작품 원고료·인세)',
        note: '고용관계 없이 일시적으로 한 강연·자문·원고료. 필요경비 60% 인정(실제 경비가 더 크면 초과분도 인정). 계속·반복되면 사업소득(원천징수 2026년 3.3% → 2027년 2.2%).'
      },
      contestPublic: {
        key: 'contestPublic', label: '공모전·대회 입상 상금 — 공익법인·국가 시상', short: '공익법인·국가 공모전 상금',
        expenseRate: 80, expenseLaw: '시행령 제87조 제1호 가목',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '소득세법 제21조 제1항 제1호 · 시행령 제87조 제1호 가목(공익법인이 주무관청 승인을 받아 시상하는 상금·부상)',
        note: '「공익법인의 설립·운영에 관한 법률」 적용 공익법인이 주무관청 승인을 받아 시상하는 상금·부상은 필요경비 80%.'
      },
      contestRanked: {
        key: 'contestRanked', label: '공모전·대회 입상 상금 — 기업·기관 순위 경쟁 대회', short: '순위 경쟁 대회 상금',
        expenseRate: 80, expenseLaw: '시행령 제87조 제1호 가목',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '소득세법 제21조 제1항 제1호 · 시행령 제87조 제1호 가목(다수가 순위 경쟁하는 대회에서 입상자가 받는 상금·부상)',
        note: '다수가 순위를 다투는 대회의 입상 상금은 주최자가 기업이라도 80%. 순위 경쟁이 없는 추첨·이벤트 상금은 「경품·이벤트」 유형(법정 필요경비 0%)으로 골라야 합니다.'
      },
      prize: {
        key: 'prize', label: '경품·이벤트·추첨권 당첨금', short: '경품·이벤트 당첨금',
        expenseRate: 0, expenseLaw: '제37조 제2항(법정 필요경비 의제 없음)',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '소득세법 제21조 제1항 제2호(경품권, 그 밖의 추첨권에 당첨되어 받는 금품)',
        note: '법정 필요경비 의제가 없어 기본 0%. 본인이 직접 부담한 응모비·참가비 등 실제 경비만 필요경비로 인정됩니다.'
      },
      lottery: {
        key: 'lottery', label: '복권 당첨금 (복권 및 복권기금법 복권)', short: '복권 당첨금',
        expenseRate: 0, expenseLaw: '제37조 제2항(법정 필요경비 의제 없음)',
        threshold: 2000000, thresholdLaw: '제84조 제2호',
        separate: 'always', separateLaw: '제14조 제3항 제8호 라목(무조건 분리과세)',
        rateBp: 2000, highRate: true, rateLaw: '제129조 제1항 제6호 가목·라목',
        law: '소득세법 제21조 제1항 제2호 중 「복권 및 복권기금법」 제2조 복권 당첨금 · 제14조 제3항 제8호 라목',
        note: '무조건 분리과세(종합과세 합산 불가). 건별 200만 원 이하면 비과세, 3억 원까지 20%, 3억 원 초과분은 30%.'
      },
      slot: {
        key: 'slot', label: '슬롯머신·투전기 등 당첨금품', short: '슬롯머신 등 당첨금품',
        expenseRate: 0, expenseLaw: '제37조 제1항 제2호(당첨 당시 투입 금액)',
        threshold: 2000000, thresholdLaw: '제84조 제2호',
        separate: 'always', separateLaw: '제14조 제3항 제8호 마목·시행령 제21조 제3호(무조건 분리과세)',
        rateBp: 2000, highRate: true, rateLaw: '제129조 제1항 제6호 가목·라목',
        law: '소득세법 제21조 제1항 제14호(슬롯머신·투전기 등 당첨금품) · 제14조 제3항 제8호 마목',
        note: '무조건 분리과세. 건별 200만 원 이하 비과세. 필요경비는 당첨 당시 기계에 투입한 금액(제37조 제1항 제2호) — 실제 경비 입력에 넣으세요. 3억 원 초과분 30%.'
      },
      penalty: {
        key: 'penalty', label: '계약 위약금·배상금 (일반)', short: '위약금·배상금',
        expenseRate: 0, expenseLaw: '제37조 제2항(법정 필요경비 의제 없음)',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '소득세법 제21조 제1항 제10호(계약의 위약·해약으로 받는 위약금·배상금)',
        note: '주택입주 지체상금이 아닌 일반 위약금·배상금은 법정 필요경비 의제가 없습니다(실제 경비만). 계약금이 위약금으로 대체된 경우는 원천징수 없이도 300만 원 이하 분리과세를 고를 수 있습니다.'
      },
      delayPenalty: {
        key: 'delayPenalty', label: '주택입주 지체상금 (위약금·배상금)', short: '주택입주 지체상금',
        expenseRate: 80, expenseLaw: '시행령 제87조 제1호 다목',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '소득세법 제21조 제1항 제10호 · 시행령 제87조 제1호 다목(주택입주 지체상금)',
        note: '입주가 늦어져 받는 주택입주 지체상금만 필요경비 80%. 그 밖의 위약금·배상금은 「계약 위약금·배상금 (일반)」 유형입니다.'
      },
      custom: {
        key: 'custom', label: '직접 설정 (일반 기타소득 20%)', short: '직접 설정',
        expenseRate: 0, expenseLaw: '사용자 선택',
        threshold: 50000, thresholdLaw: '제84조 제3호',
        separate: 'optional', separateLaw: '제14조 제3항 제8호 가목',
        rateBp: 2000, highRate: false, rateLaw: '제129조 제1항 제6호 라목',
        law: '일반 기타소득(제21조 제1항) 기준 — 원천징수 20%, 선택적 분리과세(연 300만 원 이하)',
        note: '유형을 고르지 못한 기타소득용. 필요경비 방식과 과세최저한 적용 여부를 직접 고릅니다.'
      }
    },
    /* 2027년 사업소득 원천징수 비교용 (법률 제22151호, 2026-12-22 공포, 2027-01-01 지급분부터) */
    yearInfo: {
      '2026': { bizWithholdPct: 3.3, bizNote: '사업소득 원천징수 3.3%(소득세 3% + 지방소득세 0.3%)' },
      '2027': { bizWithholdPct: 2.2, bizNote: '사업소득 원천징수 2.2%(소득세 2% + 지방소득세 0.2%) — 법률 제22151호. 의료보건·보험모집·방문판매·음료 계약배달은 3.3% 유지' }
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
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  /* 반올림(half-up). 금액 상한(연 1,000억 원) 안에서 double 정수 정밀도(9e15) 범위를 지킵니다. */
  function roundDiv(num, den) {
    if (!(den > 0) || !(num > 0)) return 0;
    return Math.floor(num / den + 0.5);
  }
  function typeOf(v) { return RULES.types[v] ? v : 'service'; }
  function expenseMethodOf(v) {
    if (v === 'type' || v === 'actual_won' || v === 'actual_pct') return v;
    return 'zero';
  }
  function yearOf(v) { return String(toInt(v)) === '2027' ? '2027' : '2026'; }

  /* ── 소득세 기본세율 (제55조) ─────────────────────────────── */
  function bracketOf(base) {
    var b = RULES.brackets[RULES.brackets.length - 1];
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (base <= RULES.brackets[i].upTo) { b = RULES.brackets[i]; break; }
    }
    return b;
  }
  function taxOf(base) {
    if (!(base > 0)) return 0;
    var b = bracketOf(base);
    return Math.round(base * b.rateBp / 10000) - b.progressive;
  }

  /* ── 기타소득금액 (건별) ──────────────────────────────────── */
  function expenseOf(type, gross, method, actualAmount, actualPct) {
    var t = RULES.types[type];
    var out = { method: method, ratePct: 0, perItem: 0, note: '', tag: '' };
    if (!(gross > 0)) { out.note = '금액을 입력하면 필요경비가 계산됩니다'; return out; }
    if (method === 'type') {
      out.ratePct = t.expenseRate;
      out.perItem = Math.floor(gross * t.expenseRate / 100);
      out.tag = t.expenseRate > 0 ? ('법정 ' + t.expenseRate + '%') : '법정 의제 없음 (0%)';
      out.note = t.expenseRate > 0
        ? ('법정 필요경비 ' + t.expenseRate + '% (' + t.expenseLaw + ') — 실제 경비가 이보다 크면 초과분도 인정')
        : ('이 유형은 법정 필요경비 의제가 없습니다 (' + t.expenseLaw + ') — 실제 경비만');
    } else if (method === 'actual_won') {
      out.perItem = Math.min(gross, nonNegInt(actualAmount));
      out.ratePct = gross > 0 ? roundDiv(out.perItem * 100, gross) : 0;
      out.tag = '실제 경비(원)';
      out.note = '실제로 지출한 필요경비 ' + fmtInt(out.perItem) + '원 (증빙 기준).' + (t.expenseRate > 0 ? ' 법정 ' + t.expenseRate + '%를 넘는 초과분만 인정되며, 아래 법정률 금액과 비교해 더 큰 쪽을 골라야 합니다.' : '');
    } else if (method === 'actual_pct') {
      var pct = clamp(toNum(actualPct), 0, 100);
      out.ratePct = pct;
      out.perItem = Math.floor(gross * pct / 100);
      out.tag = '경비율 ' + (Math.round(pct * 100) / 100) + '%';
      out.note = '직접 입력한 경비율 ' + (Math.round(pct * 100) / 100) + '% → ' + fmtInt(out.perItem) + '원.';
    } else {
      out.perItem = 0;
      out.ratePct = 0;
      out.tag = '0원 (보수적 기본값)';
      out.note = '필요경비 0원 — 가장 보수적인(세금이 최대로 나오는) 계산입니다. 실제 유형에 맞는 필요경비 방식을 고르세요.';
    }
    return out;
  }

  /* ── 일반 기타소득 22% (분리과세·원천징수) ────────────────── */
  function basicTax(income) {
    var t = roundDiv(income * RULES.baseRateBp, 10000);
    var l = roundDiv(t * RULES.localRatioBp, 10000);
    return { incomeTax: t, localTax: l, total: t + l };
  }
  /* 무조건 분리과세(복권·슬롯 등): 3억 원까지 20%, 초과분 30% */
  function separateSpecialTax(income) {
    var t;
    if (income <= RULES.highRateLimit) t = roundDiv(income * RULES.baseRateBp, 10000);
    else t = roundDiv(RULES.highRateLimit * RULES.baseRateBp, 10000) + roundDiv((income - RULES.highRateLimit) * RULES.highRateBp, 10000);
    var l = roundDiv(t * RULES.localRatioBp, 10000);
    return { incomeTax: t, localTax: l, total: t + l };
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  function calc(input) {
    var o = input || {};
    var tKey = typeOf(o.type);
    var t = RULES.types[tKey];
    var gross = Math.min(nonNegInt(o.gross), RULES.maxGross);
    var countBlank = isBlank(o.count);
    var count = countBlank ? 1 : clamp(nonNegInt(o.count), 0, RULES.maxCount);
    var expMethod = expenseMethodOf(o.expenseMethod);
    var thresholdOn = o.thresholdOn !== false && o.thresholdOn !== 'false';
    var withheldIn = o.withheld !== false && o.withheld !== 'false';
    var year = yearOf(o.year);
    var baseIncome = Math.min(nonNegInt(o.baseIncome), 1000000000000);
    var choiceIn = o.choice === 'combined' ? 'combined' : 'separate';

    var errors = [];
    if (!countBlank && count < 1) errors.push('연간 발생 횟수는 1회 이상 입력하세요.');
    var empty = isBlank(o.gross) || !(gross > 0);

    var exp = expenseOf(tKey, gross, expMethod, o.actualAmount, o.actualPct);
    var itemIncome = gross - exp.perItem;
    var thresholdAmount = t.threshold;
    var taxable = gross > 0 && (thresholdOn ? itemIncome > thresholdAmount : itemIncome > 0);
    var annualGross = gross * count;
    var annualExpense = exp.perItem * count;
    var annualIncomeRaw = itemIncome * count;
    var annualIncome = taxable ? annualIncomeRaw : 0;

    var always = t.separate === 'always';
    var withheld = always ? true : withheldIn;

    var res = {
      ok: false, empty: empty, errors: errors,
      typeKey: tKey, type: t, year: year,
      gross: gross, count: count, countBlank: countBlank,
      expenseMethod: expMethod, expense: exp,
      expensePerItem: exp.perItem, expenseRatePct: exp.ratePct,
      itemIncome: itemIncome, thresholdOn: thresholdOn, thresholdAmount: thresholdAmount,
      thresholdLaw: t.thresholdLaw, taxable: taxable,
      annualGross: annualGross, annualExpense: annualExpense, annualIncomeRaw: annualIncomeRaw,
      annualIncome: annualIncome,
      withheldInput: withheld, withheld: withheld,
      incomeTax: 0, localTax: 0, withheldTotal: 0, effectiveRatePct: 0,
      eligibleSeparate: false, canSeparate: false, mustCombined: false, mustReason: '',
      separateTax: { incomeTax: 0, localTax: 0, total: 0 },
      combined: null,
      compare: null,
      finalMethod: 'none', finalTax: 0, addOn: 0,
      netAfterWithholding: annualGross, netReceipt: annualGross,
      limitRoom: RULES.separateLimit, limitOver: 0,
      yearInfo: RULES.yearInfo[year]
    };
    if (empty) return res;

    /* 원천징수·분리과세 세액 */
    if (taxable) {
      res.withheldTax = always ? separateSpecialTax(annualIncome) : basicTax(annualIncome);
      res.incomeTax = res.withheldTax.incomeTax; res.localTax = res.withheldTax.localTax;
      res.withheldTotal = res.withheldTax.total;
      res.separateTax = res.withheldTax;
    }
    res.effectiveRatePct = annualGross > 0 ? (res.withheldTotal / annualGross * 100) : 0;
    res.netAfterWithholding = annualGross - (withheld ? res.withheldTotal : 0);

    res.limitRoom = Math.max(0, RULES.separateLimit - annualIncome);
    res.limitOver = Math.max(0, annualIncome - RULES.separateLimit);
    res.eligibleSeparate = taxable && annualIncome <= RULES.separateLimit;

    /* 종합과세 비교 — 무조건 분리과세 유형(라목·마목: 복권·슬롯 등)은 합산하지 않으므로 계산하지 않습니다 */
    var combined = null;
    if (taxable && !always) {
      var taxBefore = taxOf(baseIncome);
      var taxAfter = taxOf(baseIncome + annualIncome);
      var inc = taxAfter - taxBefore;                       // 국세 증가분
      var loc = roundDiv(inc * RULES.localRatioBp, 10000);   // 지방소득세 10%
      var br = bracketOf(baseIncome + annualIncome);
      combined = {
        baseIncome: baseIncome, taxBefore: taxBefore, taxAfter: taxAfter,
        taxBase: baseIncome + annualIncome,
        increase: inc, localTax: loc, total: inc + loc,
        bracketRatePct: br.rateBp / 100, bracketLabel: br.label,
        marginalPct: Math.round(br.rateBp * 1.1) / 100        // 지방세 포함 한계세율
      };
    }
    res.combined = combined;

    /* 분리과세 가능 여부 → 최종 방법 */
    if (!taxable) {
      res.canSeparate = false; res.mustCombined = false; res.mustReason = 'nontaxable';
      res.finalMethod = 'none'; res.finalTax = 0;
    } else if (always) {
      /* 제14조 제3항 제8호 라목·마목 — 무조건 분리과세 */
      res.canSeparate = true; res.mustCombined = false; res.mustReason = '';
      res.finalMethod = 'separate'; res.finalTax = res.separateTax.total;
    } else if (res.eligibleSeparate && withheld) {
      /* 선택적 분리과세 — 선택 가능 */
      res.canSeparate = true; res.mustCombined = false; res.mustReason = '';
      res.finalMethod = choiceIn;
      res.finalTax = choiceIn === 'combined' ? combined.total : res.separateTax.total;
    } else {
      res.canSeparate = false;
      res.mustCombined = true;
      res.mustReason = !res.eligibleSeparate ? 'limit' : 'not_withheld';
      res.finalMethod = 'combined';
      res.finalTax = combined.total;
    }

    if (taxable) {
      res.addOn = res.finalMethod === 'combined' ? (combined.total - res.withheldTotal) : 0;
      res.netReceipt = annualGross - res.finalTax;
    }
    if (taxable && combined) {
      res.compare = {
        separateTotal: res.separateTax.total,
        combinedTotal: combined.total,
        diff: res.separateTax.total - combined.total,        // + 면 종합과세가 유리(절약), − 면 분리과세가 유리
        better: res.separateTax.total > combined.total ? 'combined' : (res.separateTax.total < combined.total ? 'separate' : 'tie'),
        refundIfCombined: Math.max(0, res.withheldTotal - combined.total),
        extraIfCombined: Math.max(0, combined.total - res.withheldTotal)
      };
    }
    res.ok = errors.length === 0;
    return res;
  }

  /* ── 구간별 유불리 예시 (현재 연간 기타소득금액 기준) ─────── */
  function bracketExamples(annualIncome) {
    var inc = nonNegInt(annualIncome);
    var list = [0, 10000000, 30000000, 60000000, 88000000, 100000000, 150000000, 300000000];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var incTax = taxOf(b + inc) - taxOf(b);
      var loc = roundDiv(incTax * RULES.localRatioBp, 10000);
      var total = incTax + loc;
      var sep = basicTax(inc).total;
      var br = bracketOf(b + inc);
      out.push({
        base: b, taxBase: b + inc, bracketRatePct: br.rateBp / 100, bracketLabel: br.label,
        marginalPct: Math.round(br.rateBp * 1.1) / 100,
        combinedTotal: total, separateTotal: sep, diff: sep - total,
        better: sep > total ? 'combined' : (sep < total ? 'separate' : 'tie')
      });
    }
    return out;
  }

  /* ── 금액별 원천징수 예시 (필요경비 60% · 과세최저한 5만 원) ─ */
  function amountExamples() {
    var list = [100000, 125000, 125001, 200000, 500000, 1000000, 3000000, 7500000, 7500001];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      var e = Math.floor(g * 60 / 100);
      var inc = g - e;
      var taxable = inc > 50000;
      var tax = taxable ? basicTax(inc) : { incomeTax: 0, localTax: 0, total: 0 };
      out.push({ gross: g, expense: e, income: inc, taxable: taxable, tax: tax });
    }
    return out;
  }

  /* ── 저장·백업 ───────────────────────────────────────────── */
  function blankCalc() {
    return {
      type: 'service', gross: '', count: '1', expenseMethod: 'zero',
      actualAmount: '', actualPct: '', thresholdOn: true, withheld: true,
      year: '2026', baseIncome: '', basePreset: 'none', choice: 'separate'
    };
  }
  function sampleState() {
    return {
      v: 1,
      calc: {
        type: 'service', gross: '1000000', count: '5', expenseMethod: 'zero',
        actualAmount: '', actualPct: '', thresholdOn: true, withheld: true,
        year: '2026', baseIncome: '30000000', basePreset: '30m', choice: 'separate'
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
    out.type = typeOf(s.type);
    out.gross = digits(s.gross, 12);
    out.count = digits(s.count, 4) || '1';
    out.expenseMethod = expenseMethodOf(s.expenseMethod);
    out.actualAmount = digits(s.actualAmount, 12);
    out.actualPct = decStr(s.actualPct, 6);
    out.thresholdOn = s.thresholdOn !== false && s.thresholdOn !== 'false';
    out.withheld = s.withheld !== false && s.withheld !== 'false';
    out.year = yearOf(s.year);
    out.baseIncome = digits(s.baseIncome, 14);
    out.basePreset = typeof s.basePreset === 'string' ? s.basePreset : 'custom';
    out.choice = s.choice === 'combined' ? 'combined' : 'separate';
    return out;
  }
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    return {
      type: c.type, gross: c.gross, count: c.count, expenseMethod: c.expenseMethod,
      actualAmount: c.actualAmount, actualPct: c.actualPct,
      thresholdOn: c.thresholdOn, withheld: c.withheld, year: c.year,
      baseIncome: c.baseIncome, choice: c.choice
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return { app: 'other-income-tax', v: 1, calc: sanitizeCalc(st.calc), savedAt: st.savedAt || 0 };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'other-income-tax') {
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
    typeOf: typeOf, expenseMethodOf: expenseMethodOf, yearOf: yearOf,
    bracketOf: bracketOf, taxOf: taxOf, expenseOf: expenseOf,
    basicTax: basicTax, separateSpecialTax: separateSpecialTax, calc: calc,
    bracketExamples: bracketExamples, amountExamples: amountExamples,
    blankCalc: blankCalc, sampleState: sampleState, sanitizeCalc: sanitizeCalc,
    toInput: toInput, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtPct: fmtPct
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.OtherIncomeTax = api;
})(typeof window !== 'undefined' ? window : globalThis);
