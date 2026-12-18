/*!
 * calc.js — 전세·월세 계약갱신·묵시적 갱신·해지 통보일·5% 상한 계산 엔진 (2026년 12월 기준)
 *
 * 근거 — 주택임대차보호법 [시행 2026. 1. 2.] [법률 제21065호, 2025. 10. 1., 타법개정]
 *  · 제4조① — 기간을 정하지 않거나 2년 미만으로 정한 임대차는 2년으로 본다
 *  · 제6조① — 임대인이 임대차기간이 끝나기 6개월 전부터 2개월 전까지의 기간에
 *              갱신거절의 통지 또는 계약조건을 변경하지 아니하면 갱신하지 아니한다는 통지를
 *              하지 아니한 경우에는 그 기간이 끝난 때에 전 임대차와 동일한 조건으로 다시
 *              임대차한 것으로 본다. 임차인이 2개월 전까지 통지하지 아니한 경우에도 같다.
 *  · 제6조② — 제1항의 경우 임대차의 존속기간은 2년으로 본다
 *  · 제6조③ — 2기의 차임액에 달하도록 연체하거나 의무를 현저히 위반한 임차인은 제외
 *  · 제6조의2 — 묵시적 갱신된 경우 임차인은 언제든 해지 통지 가능,
 *                임대인이 그 통지를 받은 날부터 3개월이 지나면 효력 발생
 *  · 제6조의3 — 계약갱신요구권: 만료 6~2개월 전, 1회, 갱신기간 2년,
 *                갱신되는 임대차는 같은 조건, 차임·보증금은 제7조 범위에서 증감
 *  · 제7조① — 증액청구는 계약 또는 증액 후 1년 이내 금지
 *  · 제7조② — 증액청구는 약정한 차임·보증금의 20분의 1(5%) 초과 금지
 *              (특별시·광역시·도·특별자치시·특별자치도는 조례로 범위 안에서 달리 정함 가능)
 *  · 제7조의2, 같은 법 시행령 제9조 — 전월세전환율 상한 = min(연 10%, 기준금리 + 연 2%p)
 *              한국은행 기준금리 3.25%(2026-11-26) → 법정 전환율 5.25%
 *  · 부칙(법률 제17363호, 2020-06-09) 제2조 — 2개월 전 기준은 2020-12-10 이후
 *              최초로 체결·갱신된 임대차부터 적용(그 전 계약은 1개월 전)
 *
 * 날짜 원칙
 *  · 통지 기간의 시작·마감은 만료일에서 6개월·2개월을 거꾸로 센 같은 날짜다.
 *    그 달에 같은 날이 없으면 말일로 잡는다(민법 제160조③ 역에 의한 계산).
 *  · 해지 효력일은 초일 불산입(민법 제157조)으로 통지 도달일 다음 날부터 3개월을 세어
 *    3개월이 끝나는 날(같은 날짜·해당일 없으면 말일)의 다음 날 0시에 발생한다.
 *    예: 2026-10-21 도달 → 3개월 끝 2027-01-21 → 효력 발생 2027-01-22.
 *
 * 금액 원칙
 *  · 모든 금액은 정수(원)로만 다루고 floorDiv/roundDiv 정수 나눗셈만 쓴다.
 *    부동소수점 곱셈(Math.floor(x * 1.05) 류)의 1원 오차를 만들지 않는다.
 *  · 날짜는 UTC 일 단위(ms)로 계산해 시간대·서머타임 영향을 받지 않는다.
 */
(function (global) {
  'use strict';

  var MS_DAY = 86400000;
  var RATE_BP_2026 = 525;          // 5.25% = 525bp (2026-11-26 기준금리 3.25% + 2%p)
  var BOK_BASE_2026 = 3.25;        // 한국은행 기준금리 (%)
  var LEGAL_ADD_PCT = 2;           // 시행령 제9조 이율 (%p)
  var STATUTORY_MAX_PCT = 10;      // 전월세전환율 상한 10%
  var CAP_DIVISOR = 20;            // 제7조② 20분의 1 = 5%
  var LEGACY_NOTICE_FROM = '2020-12-10';   // 부칙(법률 제17363호) 시행일
  var MIN_LEASE_MONTHS = 24;       // 제4조① 2년

  /* ── 날짜 유틸 ───────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return t;
  }

  function fmtDate(t) {
    if (t == null) return '';
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function krDate(t) {
    if (t == null) return '';
    var d = new Date(t);
    return d.getUTCFullYear() + '년 ' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일';
  }

  function addDays(t, n) { return t + n * MS_DAY; }
  function diffDays(a, b) { return Math.round((b - a) / MS_DAY); }

  function addMonths(t, n) {
    var d = new Date(t);
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth() + n;
    var day = d.getUTCDate();
    var ny = y + Math.floor(m / 12);
    var nm = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return Date.UTC(ny, nm, Math.min(day, last));
  }

  function addYears(t, n) { return addMonths(t, n * 12); }

  /** 두 날짜 사이에 '일'까지 채운 개월 수 (계약기간 계산) */
  function fullMonths(from, to) {
    if (to < from) return 0;
    var f = new Date(from), t = new Date(to);
    var months = (t.getUTCFullYear() - f.getUTCFullYear()) * 12 + (t.getUTCMonth() - f.getUTCMonth());
    if (t.getUTCDate() < f.getUTCDate()) months -= 1;
    return months < 0 ? 0 : months;
  }

  /* ── 정수 연산 ───────────────────────────────────────────── */
  /** a >= 0, d > 0 정수 나눗셈 내림 — 부동소수 오차를 보정한다 */
  function floorDiv(a, d) {
    if (!d) return 0;
    var q = Math.floor(a / d);
    while (q * d > a) q -= 1;
    while ((q + 1) * d <= a) q += 1;
    return q;
  }

  /** n >= 0, d > 0 정수 나눗셈 반올림(0.5 이상 올림) */
  function roundDiv(n, d) {
    if (!d) return 0;
    var q = floorDiv(n, d);
    var r = n - q * d;
    if (r * 2 >= d) q += 1;
    return q;
  }

  /** 제7조② 5% 상한 — 기존 금액 + floor(기존 금액 ÷ 20) */
  function fivePctCap(v) {
    var n = Math.max(0, Math.round(Number(v) || 0));
    return n + floorDiv(n, CAP_DIVISOR);
  }

  /* ── 1. 통보 기간 (제6조·제6조의3) ───────────────────────── */
  /**
   * @param {string} endDate 계약 종료일(만료일) YYYY-MM-DD
   * @returns null | {end, start, deadline, renewedStart, renewedEnd}
   *   start    = 만료 6개월 전 (임대인 통보 시작·임차인 갱신요구 시작)
   *   deadline = 만료 2개월 전 (임대인·임차인 통보 마감. 이날까지 도달해야 함)
   */
  function noticeWindow(endDate) {
    var end = parseDate(endDate);
    if (end == null) return null;
    return {
      end: end,
      start: addMonths(end, -6),
      deadline: addMonths(end, -2),
      renewedStart: addDays(end, 1),
      renewedEnd: addYears(end, 2)
    };
  }

  /* ── 2. 묵시적 갱신 후 해지 통보 (제6조의2) ──────────────── */
  /**
   * @param {string} receiveDate 임대인이 해지 통지를 받은 날(도달일) YYYY-MM-DD
   * @returns null | {received, threeMonths, effect}
   *   threeMonths = 도달일 + 3개월 (이날 24시에 3개월 만료)
   *   effect      = 그 다음 날 0시 (초일 불산입, 민법 제157조)
   */
  function termination(receiveDate) {
    var r = parseDate(receiveDate);
    if (r == null) return null;
    var threeMonths = addMonths(r, 3);
    return {
      received: r,
      threeMonths: threeMonths,
      effect: addDays(threeMonths, 1)
    };
  }

  /* ── 3. 갱신 5% 상한·환산보증금 (제7조·제7조의2) ─────────── */
  /** 환산보증금 = 보증금 + (월세 × 12) ÷ 전환율 (전환율은 bp, 525 = 5.25%) */
  function convertedDeposit(deposit, monthly, rateBp) {
    var dep = Math.max(0, Math.round(Number(deposit) || 0));
    var mon = Math.max(0, Math.round(Number(monthly) || 0));
    var bp = rateBp || RATE_BP_2026;
    return dep + roundDiv(mon * 12 * 10000, bp);
  }

  /** 환산보증금 차액을 월세로 바꿀 때 상한(원) — 내림(초과하지 않도록) */
  function monthlyFromConverted(amount, rateBp) {
    var amt = Math.max(0, Math.round(Number(amount) || 0));
    var bp = rateBp || RATE_BP_2026;
    return floorDiv(amt * bp, 10000 * 12);
  }

  /**
   * @param {object} input
   *   deposit, monthlyRent (기존 보증금·월세)
   *   newDeposit, newMonthly (선택: 임대인이 제시한 갱신 조건)
   *   rateBp (선택: 기본 525 = 5.25%)
   */
  function renewalCap(input) {
    var inp = input || {};
    var rateBp = (inp.rateBp != null && isFinite(Number(inp.rateBp)))
      ? Math.round(Number(inp.rateBp)) : RATE_BP_2026;
    var deposit = Math.max(0, Math.round(Number(inp.deposit) || 0));
    var monthly = Math.max(0, Math.round(Number(inp.monthlyRent) || 0));

    var depositMax = fivePctCap(deposit);
    var monthlyMax = fivePctCap(monthly);
    var depositIncrease = depositMax - deposit;
    var monthlyIncrease = monthlyMax - monthly;

    var convertedNow = convertedDeposit(deposit, monthly, rateBp);
    var convertedMax = fivePctCap(convertedNow);
    var convertedIncrease = convertedMax - convertedNow;

    // 전월세전환율 상한 = min(10%, 기준금리 + 2%p)
    var legalRatePct = Math.min(STATUTORY_MAX_PCT, BOK_BASE_2026 + LEGAL_ADD_PCT);

    var hasNewDeposit = inp.newDeposit != null && String(inp.newDeposit).trim() !== '';
    var hasNewMonthly = inp.newMonthly != null && String(inp.newMonthly).trim() !== '';
    var proposal = null;

    if (hasNewDeposit || hasNewMonthly) {
      var newDeposit = hasNewDeposit ? Math.max(0, Math.round(Number(inp.newDeposit) || 0)) : deposit;
      var newMonthly = hasNewMonthly ? Math.max(0, Math.round(Number(inp.newMonthly) || 0)) : monthly;
      var convertedNew = convertedDeposit(newDeposit, newMonthly, rateBp);

      // 전환 케이스: 보증금을 낮추거나 전세(월세 0)에서 월세를 새로 붙이는 경우.
      // 국토교통부 해설: 전세→월세 전환은 임차인 동의가 있어야 하고, 전환 금액에
      // 제7조의2 법정 전환율을 적용하며, 바뀐 조건은 제7조 5% 범위 안이어야 한다.
      var conversionCase = newMonthly > monthly && newDeposit <= deposit &&
        (monthly === 0 || newDeposit < deposit);

      var capMonthlyFromConversion = null;
      if (newDeposit < convertedMax && (conversionCase || newDeposit < deposit)) {
        capMonthlyFromConversion = monthlyFromConverted(convertedMax - newDeposit, rateBp);
      }

      var overDeposit = 0;
      var overMonthly = 0;
      var strictOverMonthly = Math.max(0, newMonthly - monthlyMax);
      var verdict;

      if (conversionCase) {
        overDeposit = Math.max(0, newDeposit - depositMax);
        overMonthly = Math.max(0, newMonthly - capMonthlyFromConversion);
        verdict = (overDeposit === 0 && overMonthly === 0) ? 'ok' : 'over';
      } else {
        overDeposit = Math.max(0, newDeposit - depositMax);
        overMonthly = Math.max(0, newMonthly - monthlyMax);
        verdict = (overDeposit === 0 && overMonthly === 0) ? 'ok' : 'over';
      }

      proposal = {
        newDeposit: newDeposit,
        newMonthly: newMonthly,
        convertedNew: convertedNew,
        convertedIncrease: convertedNew - convertedNow,
        conversionCase: conversionCase,
        capMonthlyFromConversion: capMonthlyFromConversion,
        overDeposit: overDeposit,
        overMonthly: overMonthly,
        strictOverMonthly: strictOverMonthly,
        verdict: verdict
      };
    }

    return {
      deposit: deposit,
      monthlyRent: monthly,
      depositMax: depositMax,
      monthlyMax: monthlyMax,
      depositIncrease: depositIncrease,
      monthlyIncrease: monthlyIncrease,
      rateBp: rateBp,
      ratePct: rateBp / 100,
      legalRatePct: legalRatePct,
      convertedNow: convertedNow,
      convertedMax: convertedMax,
      convertedIncrease: convertedIncrease,
      proposal: proposal,
      isJeonse: monthly === 0 && deposit > 0
    };
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  /**
   * @param {object} input
   *   startDate, endDate, baseDate (YYYY-MM-DD)
   *   receiveDate (선택: 묵시적 갱신 후 해지 통지 도달일)
   *   deposit, monthlyRent, newDeposit, newMonthly, rateBp
   */
  function compute(input) {
    var inp = input || {};
    var warnings = [];

    var start = parseDate(inp.startDate);
    var end = parseDate(inp.endDate);
    var base = parseDate(inp.baseDate);

    if (start == null) return { ok: false, error: '계약 시작일을 정확히 넣어 주세요.' };
    if (end == null) return { ok: false, error: '계약 종료일(만료일)을 정확히 넣어 주세요.' };
    if (end <= start) return { ok: false, error: '계약 종료일은 계약 시작일보다 뒤여야 합니다.' };
    if (base == null) return { ok: false, error: '기준일을 정확히 넣어 주세요.' };

    var nw = noticeWindow(inp.endDate);
    var startD = nw.start, deadline = nw.deadline, renewedEnd = nw.renewedEnd;
    var ddayDeadline = diffDays(base, deadline);
    var ddayEnd = diffDays(base, end);

    var status;
    if (base < startD) status = 'before';
    else if (base <= deadline) status = 'open';
    else if (base <= end) status = 'passed';
    else status = 'after';

    // 계약기간(개월) — 종료일 다음 날까지 채운 개월 수
    var termMonths = fullMonths(start, addDays(end, 1));
    var legacyFrom = parseDate(LEGACY_NOTICE_FROM);

    if (start < legacyFrom) {
      warnings.push('2020-12-10 전에 체결하거나 갱신한 계약은 구법의 "만료 1개월 전" 통보 기준이 적용될 수 있습니다(부칙, 법률 제17363호). 계약서의 최초 체결일·갱신일을 확인하세요.');
    }
    if (termMonths < MIN_LEASE_MONTHS) {
      warnings.push('계약기간이 2년(24개월) 미만입니다. 주택임대차보호법 제4조①은 기간을 정하지 않거나 2년 미만으로 정한 임대차를 2년으로 보므로, 만료일을 실제 임대차 기간 기준으로 다시 확인하세요.');
    }
    if (status === 'passed') {
      warnings.push('만료 2개월 전 마감일(' + fmtDate(deadline) + ')이 이미 지났습니다. 양쪽이 기간 안에 통지하지 않았다면 같은 조건으로 2년 묵시적 갱신이 확정됩니다(제6조①②). 이제 나가려면 임차인이 해지 통지를 해 임대인이 받은 날부터 3개월 뒤 효력을 발생시켜야 합니다.');
    }
    if (status === 'after') {
      warnings.push('계약 만료일(' + fmtDate(end) + ')이 지났습니다. 아무도 통지하지 않았다면 이미 같은 조건으로 2년 묵시적 갱신된 상태입니다(새 만료일 ' + fmtDate(renewedEnd) + ').');
    }
    if (status === 'before') {
      warnings.push('아직 임대인 통보 기간(만료 6개월 전 ' + fmtDate(startD) + ') 전입니다. 임대인의 갱신거절·조건변경 통지와 임차인의 계약갱신요구는 이 날부터 시작되고, 임차인의 갱신거절(이사) 통지는 정해진 시작일 없이 만료 2개월 전까지 하면 됩니다.');
    }

    // ── 해지 통지(제6조의2) ──
    var term = null;
    if (inp.receiveDate != null && String(inp.receiveDate).trim() !== '') {
      var tr = termination(inp.receiveDate);
      if (tr == null) {
        warnings.push('해지 통지 도달일을 정확히 넣어 주세요.');
      } else {
        term = {
          received: fmtDate(tr.received),
          threeMonths: fmtDate(tr.threeMonths),
          effect: fmtDate(tr.effect),
          ddayEffect: diffDays(base, tr.effect),
          receivedKr: krDate(tr.received),
          threeMonthsKr: krDate(tr.threeMonths),
          effectKr: krDate(tr.effect)
        };
        if (tr.received <= end) {
          warnings.push('해지 통지 도달일이 계약 만료일(' + fmtDate(end) + ') 이전입니다. 제6조의2의 3개월 규칙은 묵시적 갱신이 성립한 뒤(만료일 다음 날 이후) 도달한 해지 통지에 적용됩니다. 만료 전 통지는 갱신거절 통지(제6조)로 보아야 합니다.');
        }
        if (tr.effect > renewedEnd) {
          warnings.push('해지 효력 발생일(' + fmtDate(tr.effect) + ')이 묵시적 갱신된 계약기간의 끝(' + fmtDate(renewedEnd) + ')을 넘습니다. 계약기간 안에 효력을 발생시키려면 통지를 더 앞당겨야 합니다.');
        }
      }
    }

    // ── 5% 상한 ──
    var deposit = Math.max(0, Math.round(Number(inp.deposit) || 0));
    var monthly = Math.max(0, Math.round(Number(inp.monthlyRent) || 0));
    var cap = (deposit > 0 || monthly > 0) ? renewalCap(inp) : null;

    var rows = [
      ['계약 기간', fmtDate(start) + ' ~ ' + fmtDate(end),
        termMonths > 0 ? termMonths + '개월 (' + Math.floor(termMonths / 12) + '년 ' + (termMonths % 12) + '개월)' : '직접 입력'],
      ['통보 시작 (6개월 전)', fmtDate(startD), '이 날부터 갱신거절·조건변경 통지 가능 · 임차인 갱신요구 시작'],
      ['통보 마감 (2개월 전)', fmtDate(deadline), '이날까지 상대방에게 도달해야 효력 (도달주의)'],
      ['계약 만료일', fmtDate(end), '이날 24시에 계약기간 종료'],
      ['묵시적 갱신 만료일', fmtDate(renewedEnd), '같은 조건으로 2년 (제6조②)'],
      ['기준일', fmtDate(base), ddayDeadline >= 0 ? '마감까지 D-' + ddayDeadline + '일' : '마감 후 ' + (0 - ddayDeadline) + '일']
    ];
    if (term) {
      rows.push(['해지 통지 도달일', term.received, '임대인이 해지 통지를 받은 날']);
      rows.push(['3개월 만료일', term.threeMonths, '통지일 다음 날부터 3개월 (초일 불산입)']);
      rows.push(['해지 효력 발생일', term.effect, '이날 0시에 임대차 종료 · 보증금 반환 기준일']);
    }
    if (cap) {
      rows.push(['보증금 5% 상한', fmtNum(cap.depositMax) + '원', fmtNum(cap.deposit) + '원 + ' + fmtNum(cap.depositIncrease) + '원']);
      rows.push(['월세 5% 상한', fmtNum(cap.monthlyMax) + '원', fmtNum(cap.monthly) + '원 + ' + fmtNum(cap.monthlyIncrease) + '원']);
      rows.push(['환산보증금 (전환율 ' + (cap.rateBp / 100) + '%)', fmtNum(cap.convertedNow) + '원',
        '보증금 + 월세×12÷' + (cap.rateBp / 100) + '%']);
      rows.push(['환산보증금 5% 상한', fmtNum(cap.convertedMax) + '원', '+' + fmtNum(cap.convertedIncrease) + '원']);
    }

    return {
      ok: true,
      startDate: fmtDate(start),
      endDate: fmtDate(end),
      baseDate: fmtDate(base),
      termMonths: termMonths,
      status: status,
      noticeStart: fmtDate(startD),
      noticeDeadline: fmtDate(deadline),
      deadlineDday: ddayDeadline,
      endDday: ddayEnd,
      renewedStart: fmtDate(nw.renewedStart),
      renewedEnd: fmtDate(renewedEnd),
      termination: term,
      cap: cap,
      warnings: warnings,
      rows: rows,
      rateBp: RATE_BP_2026,
      ratePct: RATE_BP_2026 / 100,
      legalRatePct: Math.min(STATUTORY_MAX_PCT, BOK_BASE_2026 + LEGAL_ADD_PCT),
      bokBase: BOK_BASE_2026
    };
  }

  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  var api = {
    compute: compute,
    noticeWindow: noticeWindow,
    termination: termination,
    renewalCap: renewalCap,
    fivePctCap: fivePctCap,
    convertedDeposit: convertedDeposit,
    monthlyFromConverted: monthlyFromConverted,
    floorDiv: floorDiv,
    roundDiv: roundDiv,
    parseDate: parseDate,
    fmtDate: fmtDate,
    krDate: krDate,
    addDays: addDays,
    addMonths: addMonths,
    addYears: addYears,
    fullMonths: fullMonths,
    fmtNum: fmtNum,
    RATE_BP_2026: RATE_BP_2026,
    BOK_BASE_2026: BOK_BASE_2026
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LeaseRenewal = api;
})(typeof window !== 'undefined' ? window : globalThis);
