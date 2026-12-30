/*!
 * calc.js — 통신비 갈아타기 계산기 (86호 /telecom-switch/)
 *   1) penaltyEstimate(term, usedMonths, monthlyDiscount): 선택약정 할인반환금(위약금) 공식 추정
 *   2) calc(input): 월 실제 절약액 · 위약금 본전 회수 개월 · 12/24개월 누적 · 누적 지출 시계열
 *   3) penaltyRows(term, monthlyDiscount): 해지 시점별 할인반환금 참고표
 *   4) toBackup / parseBackup / sampleState
 * 2026-12-30 기준.
 *
 * 계산 규칙 (모두 원 단위 정수 — 반올림·버림은 아래에 표시)
 *  · 월 실제 절약액 = 현재 월 통신 요금 − (갈아탈 월 요금 + 자급제 기기 할부금(월) + 결합 할인 상실액(월))
 *  · 초기 비용 = 할인반환금(위약금) + 유심·가입비(일회성)
 *  · 본전 회수 개월 = 초기 비용 ÷ 월 실제 절약액 (소수 첫째 자리 반올림 표시)
 *      첫 달이 1개월차 → 회수 회차 = 올림(초기 비용 ÷ 월 실제 절약액). 3.7개월이면 4개월차부터 누적 흑자
 *  · N개월 누적 순절약 = N × 월 실제 절약액 − 초기 비용 (12개월·24개월)
 *  · 누적 지출: 그대로 유지 = 현재 월 요금 × m, 갈아타기 = 초기 비용 + (갈아탈 월 요금 + 추가 월 비용) × m
 *  · 할인반환금 공식 (선택약정 25% 기준, 통신 3사 2026-12 안내 공통 구조 — 월 단위 근사)
 *      누적 할인 = 월 약정 할인액 × 사용 개월
 *      24개월 약정: 사용 6개월 이하 → 누적 할인 × 100%
 *                   사용 7개월 이상 → 내림(누적 할인 × 남은 개월 ÷ 18)      (24 − 6 = 18)
 *      12개월 약정: 사용 3개월 이하 → 누적 할인 × 100%
 *                   사용 4개월 이상 → 내림(누적 할인 × 남은 개월 ÷ 9)       (12 − 3 = 9)
 *      남은 개월 = 약정 개월 − 사용 개월. 약정 만료(남은 0) → 0원
 *
 * 근거
 *  · KT 요금할인(선택약정) 안내(2018-09-01 이후 가입자), LG U+ 선택약정 할인 안내(2020-02-01 이후 가입자),
 *    스마트초이스 선택약정할인 안내 — 공식 예시: 월 12,250원 할인을 24개월 약정으로 9개월 사용 후 해지
 *    → (12,250 × 9) × 15 ÷ 18 = 91,875원
 *  · 전기통신사업법 제32조의11(2025-07-22 시행) — 단통법 폐지 후에도 선택약정 25% 요금할인 유지
 *  · 이 계산기는 일수·요금제 변경·일시정지를 단순화한 월 단위 참고용 모델입니다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-30',
    maxMonthly: 5000000,       // 월 500만 원
    maxPenalty: 100000000,     // 위약금 1억 원
    maxMonths: 36,             // 남은 약정 개월 상한
    horizon: 24,               // 누적 비교 기간(개월)
    terms: [12, 24],
    fullRefundUsed: { 12: 3, 24: 6 },     // 이 개월 수 이하 사용 → 누적 할인 100% 반환
    divider: { 12: 9, 24: 18 },           // 약정 개월 − 90일(3개월) / − 180일(6개월)
    presets: [
      { key: 'light', label: '라이트', sub: '7GB+ · 예시 15,000원', amount: 15000 },
      { key: 'plus', label: '11GB+매일 2GB', sub: '예시 25,000원', amount: 25000 },
      { key: 'unlimited', label: '무제한', sub: '예시 35,000원', amount: 35000 }
    ]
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
  function termOf(v) { return Math.round(toNum(v)) === 12 ? 12 : 24; }
  function boolOf(v) { return v === true || v === 'true'; }
  function modeOf(v) { return v === 'estimate' ? 'estimate' : 'direct'; }

  /* ── 선택약정 할인반환금(위약금) 공식 추정 ───────────────────
     term: 12 | 24, used: 사용 개월(0~term), disc: 월 약정 할인액(원) */
  function penaltyEstimate(termRaw, usedRaw, discRaw) {
    var term = termOf(termRaw);
    var disc = Math.max(0, Math.min(nonNegInt(discRaw), RULES.maxMonthly));
    var used = clamp(nonNegInt(usedRaw), 0, term);
    var remaining = term - used;
    var cumulative = disc * used;
    var out = {
      term: term, used: used, remaining: remaining, monthlyDiscount: disc, cumulative: cumulative,
      full: false, expired: false, ratioNum: 0, ratioDen: 1, ratioPct: 0, penalty: 0
    };
    if (remaining <= 0) {
      out.expired = true;
      out.ratioNum = 0; out.ratioDen = 1; out.ratioPct = 0; out.penalty = 0;
      return out;
    }
    if (used <= RULES.fullRefundUsed[term]) {
      out.full = true;
      out.ratioNum = 1; out.ratioDen = 1; out.ratioPct = 100;
      out.penalty = cumulative;
      return out;
    }
    var den = RULES.divider[term];
    out.ratioNum = remaining;
    out.ratioDen = den;
    out.ratioPct = Math.round(remaining / den * 10000) / 100;
    out.penalty = Math.floor(cumulative * remaining / den);
    return out;
  }

  /* ── 해지 시점별 참고표 ──────────────────────────────────── */
  function penaltyRows(termRaw, discRaw) {
    var term = termOf(termRaw);
    var usedList = term === 24 ? [3, 6, 7, 9, 12, 15, 18, 21, 24] : [2, 3, 4, 6, 9, 12];
    var rows = [];
    for (var i = 0; i < usedList.length; i++) {
      var e = penaltyEstimate(term, usedList[i], discRaw);
      rows.push({
        used: e.used, remaining: e.remaining, cumulative: e.cumulative,
        full: e.full, expired: e.expired, ratioNum: e.ratioNum, ratioDen: e.ratioDen,
        ratioPct: e.ratioPct, penalty: e.penalty
      });
    }
    return rows;
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  function calc(input) {
    var o = input || {};
    var errors = [];
    var warnings = [];
    var mode = modeOf(o.penaltyMode);

    var cur = Math.min(nonNegInt(o.curMonthly), RULES.maxMonthly);
    var nw = Math.min(nonNegInt(o.newMonthly), RULES.maxMonthly);
    var remainDirect = clamp(nonNegInt(o.remainMonths), 0, RULES.maxMonths);
    var term = termOf(o.term);
    var used = clamp(nonNegInt(o.usedMonths), 0, term);
    var disc = Math.min(nonNegInt(o.monthlyDiscount), RULES.maxMonthly);
    var est = penaltyEstimate(term, used, disc);
    var penaltyDirect = Math.min(nonNegInt(o.penalty), RULES.maxPenalty);
    var penalty = mode === 'estimate' ? est.penalty : penaltyDirect;
    var remain = mode === 'estimate' ? est.remaining : remainDirect;

    var simOn = boolOf(o.simOn);
    var deviceOn = boolOf(o.deviceOn);
    var bundleOn = boolOf(o.bundleOn);
    var sim = simOn ? Math.min(nonNegInt(o.simFee), RULES.maxMonthly) : 0;
    var device = deviceOn ? Math.min(nonNegInt(o.deviceMonthly), RULES.maxMonthly) : 0;
    var bundle = bundleOn ? Math.min(nonNegInt(o.bundleLoss), RULES.maxMonthly) : 0;

    var empty = isBlank(o.curMonthly) || isBlank(o.newMonthly);
    if (!empty) {
      if (!(cur > 0)) errors.push('현재 월 통신 요금을 1원 이상 입력하세요.');
      if (!(nw > 0)) errors.push('갈아탈 월 요금을 1원 이상 입력하세요.');
    }

    if (mode === 'direct' && remainDirect === 0 && penaltyDirect > 0) {
      warnings.push('남은 약정이 0개월인데 위약금을 입력했습니다. 약정이 끝났다면 할인반환금이 보통 0원입니다 — 위약금을 비우거나 남은 약정을 확인하세요.');
    }
    if (mode === 'estimate' && est.expired && est.cumulative > 0) {
      warnings.push('약정 기간을 다 채웠습니다 — 할인반환금 0원(약정 만료)으로 계산합니다.');
    }

    var ok = !empty && errors.length === 0;
    var res = {
      ok: ok, empty: empty, errors: errors, warnings: warnings,
      mode: mode, curMonthly: cur, newMonthly: nw,
      remainMonths: remain, penalty: penalty,
      est: est, term: term, usedMonths: used, monthlyDiscount: disc,
      simOn: simOn, simFee: sim, deviceOn: deviceOn, deviceMonthly: device, bundleOn: bundleOn, bundleLoss: bundle,
      extraMonthly: 0, newTotalMonthly: 0, grossSaving: 0, monthlyNet: 0,
      upfront: 0, breakEvenMonths: null, breakEvenMonth: null, breakEvenExact: false,
      save12: 0, save24: 0, remainDiff: 0, totalStay24: 0, totalSwitch24: 0,
      crossoverMonth: null, verdict: 'none', series: []
    };
    if (!ok) return res;

    res.extraMonthly = device + bundle;
    res.newTotalMonthly = nw + res.extraMonthly;
    res.grossSaving = cur - nw;
    res.monthlyNet = cur - res.newTotalMonthly;
    res.upfront = penalty + sim;

    if (res.monthlyNet > 0) {
      if (res.upfront <= 0) {
        res.breakEvenMonths = 0;
        res.breakEvenMonth = 0;
        res.breakEvenExact = true;
        res.crossoverMonth = 0;
      } else {
        res.breakEvenMonths = Math.round(res.upfront / res.monthlyNet * 10) / 10;
        res.breakEvenMonth = Math.ceil(res.upfront / res.monthlyNet);
        res.breakEvenExact = (res.upfront % res.monthlyNet === 0);
        res.crossoverMonth = res.breakEvenMonth <= RULES.horizon ? res.breakEvenMonth : null;
      }
    }

    res.save12 = 12 * res.monthlyNet - res.upfront;
    res.save24 = 24 * res.monthlyNet - res.upfront;
    res.remainDiff = res.remainMonths * res.monthlyNet - res.upfront;
    res.totalStay24 = res.curMonthly * RULES.horizon;
    res.totalSwitch24 = res.upfront + res.newTotalMonthly * RULES.horizon;

    for (var m = 0; m <= RULES.horizon; m++) {
      var stay = res.curMonthly * m;
      var sw = res.upfront + res.newTotalMonthly * m;
      res.series.push({ m: m, stay: stay, sw: sw, diff: stay - sw });
    }

    if (res.monthlyNet <= 0) res.verdict = 'bad';
    else if (res.save24 > 0) res.verdict = 'good';
    else res.verdict = 'slow';

    if (res.monthlyNet > 0 && res.upfront > 0 && res.breakEvenMonth > RULES.horizon) {
      warnings.push('초기 비용 ' + fmtInt(res.upfront) + '원을 뽑으려면 ' + res.breakEvenMonths + '개월 걸립니다 — 2년(24개월) 안에는 본전을 못 찾습니다.');
    }
    return res;
  }

  /* ── 저장·백업 ───────────────────────────────────────────── */
  function blankCalc() {
    return {
      curMonthly: '', newMonthly: '', remainMonths: '',
      penaltyMode: 'direct', penalty: '',
      term: '24', usedMonths: '', monthlyDiscount: '',
      simOn: false, simFee: '',
      deviceOn: false, deviceMonthly: '',
      bundleOn: false, bundleLoss: ''
    };
  }
  function sampleState() {
    return {
      v: 1,
      calc: {
        curMonthly: '89000', newMonthly: '25000', remainMonths: '12',
        penaltyMode: 'direct', penalty: '200000',
        term: '24', usedMonths: '12', monthlyDiscount: '22250',
        simOn: false, simFee: '',
        deviceOn: false, deviceMonthly: '',
        bundleOn: true, bundleLoss: '10000'
      },
      savedAt: 0
    };
  }
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }
  function sanitizeCalc(src) {
    var s = src && typeof src === 'object' ? src : {};
    var out = blankCalc();
    out.curMonthly = digits(s.curMonthly, 9);
    out.newMonthly = digits(s.newMonthly, 9);
    out.remainMonths = digits(s.remainMonths, 2);
    out.penaltyMode = modeOf(s.penaltyMode);
    out.penalty = digits(s.penalty, 11);
    out.term = String(termOf(s.term));
    out.usedMonths = digits(s.usedMonths, 2);
    out.monthlyDiscount = digits(s.monthlyDiscount, 9);
    out.simOn = boolOf(s.simOn);
    out.simFee = digits(s.simFee, 9);
    out.deviceOn = boolOf(s.deviceOn);
    out.deviceMonthly = digits(s.deviceMonthly, 9);
    out.bundleOn = boolOf(s.bundleOn);
    out.bundleLoss = digits(s.bundleLoss, 9);
    return out;
  }
  function toInput(state) {
    var c = state && state.calc ? state.calc : (state || {});
    return {
      curMonthly: c.curMonthly, newMonthly: c.newMonthly, remainMonths: c.remainMonths,
      penaltyMode: c.penaltyMode, penalty: c.penalty,
      term: c.term, usedMonths: c.usedMonths, monthlyDiscount: c.monthlyDiscount,
      simOn: c.simOn, simFee: c.simFee,
      deviceOn: c.deviceOn, deviceMonthly: c.deviceMonthly,
      bundleOn: c.bundleOn, bundleLoss: c.bundleLoss
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return { app: 'telecom-switch', v: 1, calc: sanitizeCalc(st.calc), savedAt: st.savedAt || 0 };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'telecom-switch') {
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
    toInt: toInt, toNum: toNum, nonNegInt: nonNegInt, clamp: clamp, termOf: termOf,
    penaltyEstimate: penaltyEstimate, penaltyRows: penaltyRows, calc: calc,
    blankCalc: blankCalc, sampleState: sampleState, sanitizeCalc: sanitizeCalc,
    toInput: toInput, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtPct: fmtPct
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TelecomSwitch = api;
})(typeof window !== 'undefined' ? window : globalThis);
