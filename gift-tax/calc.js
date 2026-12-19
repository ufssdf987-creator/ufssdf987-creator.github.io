/*!
 * calc.js — 증여세 계산 엔진 (2026~2027년 증여분)
 *   증여재산공제(관계별 10년 통산) · 혼인·출산 증여재산공제 · 10년 이내 동일인 합산 ·
 *   채무 인수(부담부증여) · 세대생략 할증 · 5단계 누진세율 · 신고세액공제 3% · 신고기한
 * 2026-12-19 기준 법령.
 *
 * 근거 — 상속세 및 증여세법
 *  · 제53조 — 증여재산공제(수증자가 거주자인 경우, 증여일 전 10년 이내 공제받은 금액과 합산한 한도)
 *      배우자 6억원 / 직계존속 5천만원(수증자가 미성년자면 2천만원) / 직계비속 5천만원 /
 *      그 밖의 4촌 이내 혈족·3촌 이내 인척 1천만원
 *      (2025-03-14 개정, 2026-01-02 시행 — 종전 '6촌 이내 혈족·4촌 이내 인척'에서 축소)
 *  · 제53조의2 — 혼인·출산 증여재산공제: 직계존속으로부터 혼인관계증명서상 신고일 전후 2년 이내 또는
 *      자녀의 출생일·입양일부터 2년 이내 증여 시 1억원을 일반 공제와 별개로 공제.
 *      혼인·출산 공제를 합쳐 평생 1억원 한도(제3항). 2024-01-01 이후 증여분부터 적용
 *  · 제47조제1항 — 증여세 과세가액 = 증여재산가액 − 수증자가 인수한 채무(증여재산에 담보된 증여자의 채무)
 *  · 제47조제3항·시행령 제36조 — 배우자 간·직계존비속 간 부담부증여는 채무 인수를 추정하지 않음.
 *      국가·지방자치단체·금융회사 채무는 확인서류, 그 밖의 채무는 채무부담계약서·채권자확인서 등으로
 *      객관적으로 인정되는 경우에만 차감
 *  · 제47조제2항 — 증여일 전 10년 이내 동일인(증여자가 직계존속이면 그 배우자 포함)으로부터 받은
 *      증여재산가액 합계가 1천만원 이상이면 증여세 과세가액에 가산
 *  · 제55조·제56조·제26조 — 과세표준 = 증여세 과세가액 − 증여재산공제 등. 50만원 미만이면 부과하지 않음.
 *      세율 5단계 초과누진: 1억 이하 10% / 5억 이하 20%(누진공제 1천만) / 10억 이하 30%(6천만) /
 *      30억 이하 40%(1억 6천만) / 30억 초과 50%(4억 6천만)
 *  · 제57조·시행령 제46조의3 — 세대생략 할증: 수증자가 증여자의 자녀가 아닌 직계비속이면 산출세액의 30%.
 *      그 수증자가 미성년자이면서 증여재산가액(10년 합산 포함)이 20억원을 초과하면 40%.
 *      증여자의 최근친 직계비속이 사망해 그 최근친 직계비속이 증여받은 경우(대습)는 제외
 *  · 제58조 — 10년 이내 재차증여 합산 시 이미 납부한 증여세액 공제
 *  · 제68조제1항 — 증여세 과세표준 신고는 증여받은 날이 속하는 달의 말일부터 3개월 이내
 *  · 제69조제2항 — 기한 내 신고 시 신고세액공제 3%: (산출세액 + 제57조 할증 − 기납부세액) × 3%
 *  · 소득세법 제88조제1호, 시행령 제151조제3항·제159조제1항 — 부담부증여의 채무액 상당 부분은
 *      증여자의 양도로 보아 양도소득세 과세(이 계산기는 증여세만 계산하고 안내만 한다)
 *
 * 금액 원칙
 *  · 모든 금액은 원 단위 정수. 비율은 정수 백분율(10·20·30·40·50, 3, 30, 40)과 floorDiv 로만 계산해
 *    부동소수점 1원 오차를 만들지 않는다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-19',
    priorAggregateMin: 10000000,   // 제47조② 10년 이내 동일인 증여 1천만원 이상이면 합산
    marriageDeduction: 100000000,  // 제53조의2 혼인·출산 공제 1억원(평생 합산 한도)
    minTaxBase: 500000,            // 제55조② 과세표준 50만원 미만 부과 안 함
    reportCreditRate: 3,           // 제69조② 신고세액공제 3%
    surchargeRate: 30,             // 제57조 세대생략 할증 30%
    surchargeRateMinor: 40,        // 제57조 미성년 + 증여재산가액 20억원 초과 40%
    surchargeMinorCap: 2000000000, // 20억원
    reportMonths: 3,               // 제68조 신고기한 — 증여일 속한 달 말일부터 3개월
    brackets: [
      { upTo: 100000000, rate: 10, prog: 0, label: '1억 원 이하' },
      { upTo: 500000000, rate: 20, prog: 10000000, label: '1억 초과 5억 원 이하' },
      { upTo: 1000000000, rate: 30, prog: 60000000, label: '5억 초과 10억 원 이하' },
      { upTo: 3000000000, rate: 40, prog: 160000000, label: '10억 초과 30억 원 이하' },
      { upTo: Infinity, rate: 50, prog: 460000000, label: '30억 원 초과' }
    ]
  };

  // 증여자와의 관계 — 제53조 증여재산공제 한도(10년 통산)
  var RELATIONS = {
    spouse: {
      key: 'spouse', label: '배우자', short: '배우자', limit: 600000000,
      direct: false, minor: false,
      desc: '배우자로부터 증여 — 10년 합산 6억 원'
    },
    adult: {
      key: 'adult', label: '직계존속 → 성인 자녀', short: '직계존속(성년)', limit: 50000000,
      direct: true, minor: false,
      desc: '부모·조부모 → 성인 자녀 — 10년 합산 5,000만 원'
    },
    minor: {
      key: 'minor', label: '직계존속 → 미성년 자녀', short: '직계존속(미성년)', limit: 20000000,
      direct: true, minor: true,
      desc: '부모·조부모 → 미성년 자녀 — 10년 합산 2,000만 원'
    },
    descendant: {
      key: 'descendant', label: '직계비속', short: '직계비속', limit: 50000000,
      direct: false, minor: false,
      desc: '자녀·손자녀 → 부모·조부모 — 10년 합산 5,000만 원'
    },
    relative: {
      key: 'relative', label: '기타 친족', short: '기타 친족', limit: 10000000,
      direct: false, minor: false,
      desc: '4촌 이내 혈족·3촌 이내 인척 — 10년 합산 1,000만 원'
    }
  };

  var RELATION_ORDER = ['spouse', 'adult', 'minor', 'descendant', 'relative'];

  var MAX_AMOUNT = 10000000000000; // 10조원 — 입력 상한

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

  // 정수 나눗셈 내림 a / d (d > 0)
  function floorDiv(a, d) {
    var q = Math.floor(Math.abs(a) / d);
    return a < 0 ? -q : q;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  function dateStr(p) { return p.y + '-' + pad2(p.m) + '-' + pad2(p.d); }

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  function dateToUTC(p) { return Date.UTC(p.y, p.m - 1, p.d); }

  function weekdayOf(p) { return new Date(dateToUTC(p)).getUTCDay(); } // 0=일, 6=토

  function addDays(p, n) {
    var t = new Date(dateToUTC(p) + n * 86400000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }

  // 달을 더한다. 그 달에 없는 날짜(예: 2월 31일)는 그 달 마지막 날로 맞춘다.
  function addMonths(p, months) {
    var total = p.y * 12 + (p.m - 1) + months;
    var ny = Math.floor(total / 12);
    var nm = (total % 12 + 12) % 12 + 1;
    var nd = Math.min(p.d, daysInMonth(ny, nm));
    return { y: ny, m: nm, d: nd };
  }

  /**
   * 신고기한 — 제68조①: 증여받은 날이 속하는 달의 말일부터 3개월 이내.
   * 마지막 날이 토요일·일요일이면 그다음 평일까지(국세기본법 제4조).
   */
  function reportDeadline(dateStrIn) {
    var p = parseDate(dateStrIn);
    if (!p) return null;
    var monthEnd = { y: p.y, m: p.m, d: daysInMonth(p.y, p.m) };
    var due = addMonths(monthEnd, RULES.reportMonths);
    var wd = weekdayOf(due);
    var adj = due;
    var guard = 0;
    while ((wd === 0 || wd === 6) && guard < 10) {
      adj = addDays(adj, 1);
      wd = weekdayOf(adj);
      guard += 1;
    }
    var WEEK = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    var yearDiff = due.y;
    return {
      valid: true,
      giftDate: dateStr(p),
      monthEnd: dateStr(monthEnd),
      due: dateStr(due),
      dueAdjusted: dateStr(adj),
      adjusted: dateStr(adj) !== dateStr(due),
      dueWeekday: WEEK[weekdayOf(due)],
      dueAdjustedWeekday: WEEK[weekdayOf(adj)],
      dueYear: yearDiff,
      dueMonth: due.m,
      dueDay: due.d
    };
  }

  function bracketFor(taxBase) {
    var b = RULES.brackets[RULES.brackets.length - 1];
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (taxBase <= RULES.brackets[i].upTo) { b = RULES.brackets[i]; break; }
    }
    return { upTo: b.upTo, rate: b.rate, prog: b.prog, label: b.label };
  }

  /** 산출세액 = 과세표준 × 세율 − 누진공제 (제56조·제26조). 세율·누진공제는 정수 백분율·원. */
  function bracketTax(taxBaseIn) {
    var base = Math.max(0, toInt(taxBaseIn));
    if (base === 0) return 0;
    var b = bracketFor(base);
    var t = floorDiv(base * b.rate, 100) - b.prog;
    return t > 0 ? t : 0;
  }

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    if (n < 0) return '-' + fmtNum(-n);
    var s = String(n);
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /**
   * 증여세 계산
   * @param {object} input
   *   relation      'spouse' | 'adult' | 'minor' | 'descendant' | 'relative'
   *   giftAmount    증여재산가액(시가)
   *   debt          수증자가 인수한 채무(부담부증여, 선택)
   *   priorGift     10년 이내 동일인 합산 증여액(증여재산가액, 선택)
   *   priorTax      그때 이미 낸 증여세(기납부세액, 선택)
   *   marriage      혼인·출산 증여재산공제 적용(직계존속만)
   *   skipGen       세대생략 할증(조부모·외조부모 → 손자녀)
   *   report        기한 내 신고 → 신고세액공제 3% (기본 true)
   *   giftDate      증여일 'YYYY-MM-DD' (신고기한 계산, 선택)
   */
  function compute(input) {
    var o = input || {};
    var rel = RELATIONS[o.relation] ? RELATIONS[o.relation] : RELATIONS.adult;

    var giftAmount = clampInt(o.giftAmount, 0, MAX_AMOUNT);
    if (giftAmount < 1) {
      return { ok: false, error: '증여재산가액을 1원 이상 입력해 주세요.' };
    }

    var warnings = [];
    var infos = [];

    // ① 증여재산가액 − 수증자가 인수한 채무 = 증여세 과세가액(제47조①)
    var debtIn = clampInt(o.debt, 0, MAX_AMOUNT);
    var debtCapped = Math.min(debtIn, giftAmount);
    if (debtIn > giftAmount) {
      warnings.push('채무 인수액이 증여재산가액보다 커서 증여재산가액까지만 차감했습니다.');
    }
    var giftAfterDebt = giftAmount - debtCapped;

    // ② 10년 이내 동일인 합산 증여액 — 1천만원 이상이면 가산(제47조②)
    var priorGiftIn = clampInt(o.priorGift, 0, MAX_AMOUNT);
    var priorAdded = priorGiftIn >= RULES.priorAggregateMin ? priorGiftIn : 0;
    var priorIgnored = priorGiftIn > 0 && priorAdded === 0;
    if (priorIgnored) {
      warnings.push('10년 이내 같은 사람에게 받은 증여재산가액이 1천만 원 미만이면 합산하지 않습니다(제47조②). 이번 증여만으로 계산했습니다.');
    }
    var taxableValue = giftAfterDebt + priorAdded; // 증여세 과세가액

    // ③ 증여재산공제 — 관계별 10년 통산 한도(제53조)
    var limit = rel.limit;
    var generalDeduction = Math.min(limit, taxableValue);

    // ④ 혼인·출산 증여재산공제 — 직계존속으로부터만, 1억원 추가(제53조의2)
    var marriageRequested = o.marriage === true;
    var marriageDeduction = 0;
    var marriageApplied = false;
    if (marriageRequested && rel.direct) {
      marriageDeduction = Math.min(RULES.marriageDeduction, Math.max(0, taxableValue - generalDeduction));
      marriageApplied = marriageDeduction > 0;
    }
    var totalDeduction = generalDeduction + marriageDeduction;

    // ⑤ 과세표준 · 과세최저한(제55조②)
    var taxBaseRaw = Math.max(0, taxableValue - totalDeduction);
    var belowMin = taxBaseRaw > 0 && taxBaseRaw < RULES.minTaxBase;
    var taxBase = belowMin ? 0 : taxBaseRaw;

    var bracket = null;
    var rate = 0, prog = 0, tax = 0;
    if (taxBase > 0) {
      bracket = bracketFor(taxBase);
      rate = bracket.rate;
      prog = bracket.prog;
      tax = bracketTax(taxBase);
    }

    // ⑥ 세대생략 할증(제57조) — 증여재산가액(10년 합산 포함) 20억 초과 + 미성년이면 40%
    var valueForThreshold = giftAmount + priorAdded;
    var skipGenRequested = o.skipGen === true;
    var surchargeRate = 0;
    var surchargeMinorOverCap = false;
    if (skipGenRequested && rel.direct) {
      if (rel.minor) {
        if (valueForThreshold > RULES.surchargeMinorCap) {
          surchargeRate = RULES.surchargeRateMinor;
          surchargeMinorOverCap = true;
        } else {
          surchargeRate = RULES.surchargeRate;
        }
      } else {
        surchargeRate = RULES.surchargeRate;
      }
    }
    var surcharge = floorDiv(tax * surchargeRate, 100);
    var grandTotal = tax + surcharge;

    // ⑦ 기납부세액 공제(제58조) — 합산한 경우에만
    var priorTaxIn = clampInt(o.priorTax, 0, MAX_AMOUNT);
    var priorTaxUsed = 0;
    if (priorAdded > 0 && priorTaxIn > 0) {
      priorTaxUsed = Math.min(priorTaxIn, grandTotal);
      if (priorTaxUsed < priorTaxIn) {
        warnings.push('기납부세액이 산출세액보다 커서 산출세액까지만 공제했습니다.');
      }
    }
    var afterPrior = grandTotal - priorTaxUsed;

    // ⑧ 신고세액공제 3% — 기한 내 신고 시(제69조②)
    var reportOk = o.report !== false;
    var reportCredit = reportOk ? floorDiv(afterPrior * RULES.reportCreditRate, 100) : 0;
    var payable = afterPrior - reportCredit;

    // ⑨ 실효세율 — 증여재산가액 대비
    var effectiveRate = giftAmount > 0 ? Math.round(payable * 10000 / giftAmount) / 100 : 0;

    // 신고기한(제68조①)
    var deadline = reportDeadline(o.giftDate);

    // 상태
    var status;
    var badge;
    var sub;
    if (taxBaseRaw === 0) {
      status = 'deducted';
      badge = payable === 0 ? '공제 이내 · 증여세 0원' : '납부세액 ' + fmtNum(payable) + '원';
      sub = '증여세 과세가액 ' + fmtNum(taxableValue) + '원 − 공제 ' + fmtNum(totalDeduction) + '원 = 과세표준 0원';
    } else if (belowMin) {
      status = 'below-min';
      badge = '과세최저한 · 증여세 0원';
      sub = '과세표준 ' + fmtNum(taxBaseRaw) + '원이 50만 원 미만이라 증여세를 부과하지 않습니다(제55조②)';
    } else {
      status = 'taxable';
      badge = rate + '% 구간 · 과세표준 ' + fmtNum(taxBase) + '원';
      sub = '과세표준 ' + fmtNum(taxBase) + '원 × ' + rate + '% − 누진공제 ' + fmtNum(prog) + '원' +
        (surchargeRate ? ' + 세대생략 할증 ' + surchargeRate + '%' : '') +
        (priorTaxUsed ? ' − 기납부세액 ' + fmtNum(priorTaxUsed) + '원' : '') +
        (reportOk ? ' − 신고세액공제 3% ' + fmtNum(reportCredit) + '원' : '');
    }

    // 계산 과정 표
    var rows = [];
    rows.push({ label: '증여재산가액 (시가)', amount: fmtNum(giftAmount) + '원', note: '증여일 현재 시가로 평가(제60조)' });
    rows.push({
      label: '− 수증자가 인수한 채무',
      amount: debtCapped > 0 ? '−' + fmtNum(debtCapped) + '원' : '0원',
      note: debtCapped > 0 ? '부담부증여 — 증여세 과세가액에서 차감(제47조①)' : '부담부증여가 아니면 0원'
    });
    rows.push({
      label: '+ 10년 이내 동일인 합산 증여액',
      amount: priorAdded > 0 ? '+' + fmtNum(priorAdded) + '원' : '0원',
      note: priorIgnored ? '1천만 원 미만이라 합산하지 않음(제47조②)' : (priorAdded > 0 ? '증여자가 직계존속이면 배우자도 같은 사람' : '10년 이내 같은 사람에게 받은 증여')
    });
    rows.push({ label: '증여세 과세가액', amount: fmtNum(taxableValue) + '원', note: '증여재산가액 − 채무 + 합산 증여액', total: true });
    rows.push({
      label: '− 증여재산공제 (일반)',
      amount: '−' + fmtNum(generalDeduction) + '원',
      note: rel.short + ' · 10년 통산 한도 ' + fmtNum(limit) + '원'
    });
    rows.push({
      label: '− 혼인·출산 증여재산공제',
      amount: marriageApplied ? '−' + fmtNum(marriageDeduction) + '원' : '0원',
      note: marriageApplied ? '직계존속 증여 · 일반 공제와 별개 1억 원(제53조의2)'
        : (marriageRequested && !rel.direct ? '직계존속으로부터 받을 때만 적용' : '해당 없음')
    });
    rows.push({ label: '증여세 과세표준', amount: fmtNum(taxBaseRaw) + '원', note: belowMin ? '50만 원 미만 — 부과하지 않음(제55조②)' : '과세가액 − 공제', total: true });
    if (taxBase > 0) {
      rows.push({ label: '증여세율', amount: rate + '%', note: bracket.label + ' · 누진공제 ' + fmtNum(prog) + '원' });
      rows.push({ label: '산출세액', amount: fmtNum(tax) + '원', note: '과세표준 × ' + rate + '% − 누진공제 ' + fmtNum(prog) + '원' });
      rows.push({
        label: '+ 세대생략 할증 (' + surchargeRate + '%)',
        amount: surchargeRate ? '+' + fmtNum(surcharge) + '원' : '0원',
        note: surchargeRate ? '산출세액 × ' + surchargeRate + '% (제57조)' : '세대생략 증여가 아니면 0원'
      });
      rows.push({
        label: '− 기납부세액 공제',
        amount: priorTaxUsed > 0 ? '−' + fmtNum(priorTaxUsed) + '원' : '0원',
        note: priorTaxUsed > 0 ? '10년 이내 재차증여 합산 시 이미 낸 증여세(제58조)' : ''
      });
      rows.push({
        label: '− 신고세액공제 (3%)',
        amount: reportCredit > 0 ? '−' + fmtNum(reportCredit) + '원' : '0원',
        note: reportOk ? '기한 내 신고 시 3%(제69조②)' : '기한 내 신고하지 않으면 받지 못함'
      });
    }
    rows.push({ label: '최종 납부세액', amount: fmtNum(payable) + '원', note: '증여재산가액 대비 실효세율 ' + effectiveRate.toFixed(2) + '%', total: true });

    // 안내 문구
    if (debtCapped > 0) {
      infos.push('채무 인수액 ' + fmtNum(debtCapped) + '원은 증여세 과세가액에서 차감했습니다. 다만 그 채무 부분은 증여자가 양도한 것으로 보아 증여자에게 양도소득세가 과세됩니다(소득세법 제88조, 시행령 제151조③). 배우자 간·직계존비속 간 부담부증여는 원칙적으로 채무 인수를 인정하지 않으므로(상증법 제47조③) 금융회사 채무 확인서류·채무부담계약서·채권자확인서 등으로 객관적으로 인정되는 경우에만 차감됩니다.');
    }
    if (marriageApplied) {
      infos.push('혼인·출산 공제 ' + fmtNum(marriageDeduction) + '원을 일반 공제 ' + fmtNum(generalDeduction) + '원과 별도로 뺐습니다. 혼인관계증명서상 신고일 전후 2년 이내 또는 자녀의 출생일·입양일부터 2년 이내에 직계존속으로부터 받은 경우에 1억 원을 추가로 공제하고(제53조의2), 혼인·출산을 합쳐 평생 1억 원 한도입니다. 부부가 각자 본인 부모에게 받으면 합쳐 최대 3억 원(한 사람당 1억 5천만 원)까지 공제됩니다.');
    } else if (marriageRequested && rel.direct === false) {
      warnings.push('혼인·출산 증여재산공제는 직계존속으로부터 증여받을 때만 받을 수 있습니다(제53조의2). 공제하지 않았습니다.');
    }
    if (marriageRequested && rel.direct && !marriageApplied) {
      infos.push('증여세 과세가액이 이미 증여재산공제 한도 이내라 혼인·출산 공제를 더 뺄 금액이 없습니다. 혼인·출산 공제 한도(1억 원)는 그대로 남아 있습니다.');
    }
    if (skipGenRequested && rel.direct) {
      if (surchargeRate === 40) {
        infos.push('미성년자가 증여자의 자녀가 아닌 직계비속(손자녀)이고 증여재산가액(10년 합산 포함) ' + fmtNum(valueForThreshold) + '원이 20억 원을 넘어 할증률을 40%로 계산했습니다(제57조① 괄호).');
      } else if (rel.minor) {
        infos.push('미성년 손자녀라도 증여재산가액(10년 합산 포함) ' + fmtNum(valueForThreshold) + '원이 20억 원을 넘지 않으면 세대생략 할증은 40%가 아니라 30%입니다(제57조①).');
      } else {
        infos.push('수증자가 증여자의 자녀가 아닌 직계비속(손자녀)이라 산출세액의 30%를 세대생략 할증으로 더했습니다(제57조①).');
      }
      infos.push('증여자의 최근친 직계비속(자녀)이 먼저 사망해 그 자녀가 증여받는 경우(대습)에는 할증하지 않습니다(제57조① 단서). 할증액은 산출세액 전액이 아니라 수증자의 부모를 제외한 직계존속(조부모)에게 받은 재산가액 비율만큼만 붙이는데(시행령 제46조의3), 이 계산기는 조부모에게서만 받은 경우를 전제로 산출세액 전체에 할증률을 적용합니다.');
    } else if (skipGenRequested && !rel.direct) {
      warnings.push('세대생략 할증은 수증자가 증여자의 자녀가 아닌 직계비속일 때(조부모·외조부모 → 손자녀) 적용됩니다(제57조). 선택한 관계에는 해당하지 않아 할증하지 않았습니다.');
    }
    if (priorAdded > 0) {
      infos.push('10년 이내 같은 사람에게 받은 증여재산가액 ' + fmtNum(priorAdded) + '원을 더해 합산했습니다(제47조②). 증여자가 직계존속이면 그 배우자(부모)도 같은 사람으로 봅니다. 증여재산공제 한도는 10년 통산으로 관계 그룹별로 하나이며(부모·조부모 합산), 이미 낸 증여세가 있으면 기납부세액으로 공제합니다(제58조).');
    }
    if (belowMin) {
      warnings.push('과세표준이 50만 원 미만이라 증여세를 부과하지 않습니다(과세최저한, 제55조②). 다만 이번 공제 이력은 10년 합산 때 기록에 남습니다.');
    }
    if (!reportOk && grandTotal > 0) {
      warnings.push('기한 내 신고하지 않으면 신고세액공제 3%를 받지 못하고, 무신고가산세(20%, 부정행위는 40%)와 납부지연가산세가 붙을 수 있습니다(국세기본법 제47조의2).');
    }
    if (priorTaxUsed === 0 && priorTaxIn > 0 && priorAdded === 0) {
      warnings.push('10년 합산 대상이 없으면 기납부세액 공제도 적용하지 않았습니다.');
    }
    if (rel.key === 'relative') {
      infos.push('기타 친족은 4촌 이내 혈족과 3촌 이내 인척입니다(2025-03-14 개정, 2026-01-02 시행으로 종전 6촌 이내 혈족·4촌 이내 인척에서 축소). 그 밖의 사람에게서 받으면 증여재산공제가 없습니다.');
    }
    if (status === 'deducted' && payable === 0 && grandTotal > 0) {
      infos.push('산출세액이 있지만 기납부세액·신고세액공제를 빼고 남은 납부세액이 0원입니다.');
    }

    return {
      ok: true,
      relation: rel.key,
      relationLabel: rel.label,
      relationShort: rel.short,
      relationDirect: rel.direct,
      relationMinor: rel.minor,
      giftAmount: giftAmount,
      debtInput: debtIn,
      debt: debtCapped,
      giftAfterDebt: giftAfterDebt,
      priorGiftInput: priorGiftIn,
      priorAdded: priorAdded,
      priorIgnored: priorIgnored,
      taxableValue: taxableValue,
      limit: limit,
      generalDeduction: generalDeduction,
      marriageRequested: marriageRequested,
      marriageApplied: marriageApplied,
      marriageDeduction: marriageDeduction,
      totalDeduction: totalDeduction,
      taxBaseRaw: taxBaseRaw,
      belowMin: belowMin,
      taxBase: taxBase,
      rate: rate,
      prog: prog,
      bracketLabel: bracket ? bracket.label : '',
      tax: tax,
      skipGen: skipGenRequested === true && rel.direct,
      skipGenRequested: skipGenRequested,
      surchargeRate: surchargeRate,
      surchargeMinorOverCap: surchargeMinorOverCap,
      valueForThreshold: valueForThreshold,
      surcharge: surcharge,
      grandTotal: grandTotal,
      priorTaxInput: priorTaxIn,
      priorTaxUsed: priorTaxUsed,
      report: reportOk,
      reportCredit: reportCredit,
      payable: payable,
      effectiveRate: effectiveRate,
      status: status,
      badge: badge,
      sub: sub,
      deadline: deadline,
      rows: rows,
      warnings: warnings,
      infos: infos
    };
  }

  var api = {
    RULES: RULES,
    RELATIONS: RELATIONS,
    RELATION_ORDER: RELATION_ORDER,
    compute: compute,
    bracketFor: bracketFor,
    bracketTax: bracketTax,
    reportDeadline: reportDeadline,
    parseDate: parseDate,
    addMonths: addMonths,
    daysInMonth: daysInMonth,
    weekdayOf: weekdayOf,
    toInt: toInt,
    floorDiv: floorDiv,
    fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GiftTax = api;
})(typeof window !== 'undefined' ? window : globalThis);
