/*!
 * calc.js — 용량별 단가 비교기 (89호 /unit-price-calc/)
 *   1) calc(input): 상품별 단위 단가(100g·100ml·1개·1매·10m·1겹매당) · 최저가 1위 · 절약률 · 1회/월 예상 절약액
 *   2) meta(mode, sub): 모드별 표시 단위·입력 라벨
 *   3) presetState(key): 자주 사는 예시 5종
 *   4) toBackup / parseBackup / sanitizeState / savedSet
 * 2026-12-30 기준.
 *
 * 계산 규칙 (모두 정수·BigInt — 부동소수점 곱셈 없음)
 *  · 모든 수량은 '기저 단위의 1000분의 1' 정수로 바꿔 계산합니다.
 *      무게: mg(1g=1,000) · 1kg = 1,000,000     용량: µl(1ml=1,000) · 1L = 1,000,000
 *      개수·매·겹매: 1개=1,000             롤×미터: mm(1m=1,000)
 *  · 총량 = 입력 수량 × (단위 환산) × 묶음 수량(×N, 비우면 1)
 *      롤×미터 총 길이(mm) = 반올림(롤 수(milli) × 1롤당 길이(milli) ÷ 1000) × 묶음
 *      매×겹 총 겹매 = 매수(milli) × 겹 수 × 묶음
 *  · 단가(1/100원 = cent) = 반올림(가격 × 비교단위(span) × 100 ÷ 총량)
 *      span: 100g = 100,000mg · 100ml = 100,000µl · 1개/1매/1겹매 = 1,000 · 10m = 10,000mm
 *      반올림은 사사오입(0.5 올림) — (2N + D) ÷ (2D) 정수 나눗셈
 *  · 최저가·최고가·순위는 반올림 전 정확한 비율로 비교합니다: 가격A × 총량B vs 가격B × 총량A (BigInt)
 *  · 1위 대비 차이(%) = (단가_i − 단가_1위) ÷ 단가_1위 × 100, 소수 첫째 자리 반올림
 *  · 최고가 대비 절약률(%) = (최고 단가 − 최저 단가) ÷ 최고 단가 × 100, 소수 첫째 자리 반올림
 *  · 같은 양이면 비용_i = 반올림(1위 가격 × 총량_i ÷ 총량_1위) [원]
 *      더 비싼 금액_i = 가격_i − 같은 양이면 비용_i
 *  · 1회 예상 절약액 = 기준 상품 가격 − 같은 양이면 비용(기준 상품)   [기준: 'auto'면 최고가 상품]
 *  · 월 예상 절약액 = 1회 예상 절약액 × 월 구매 횟수(비우면 1, 0~99)
 *
 * 근거
 *  · 산업통상자원부고시 「가격표시제 실시요령」 제2025-51호(2025-04-07 개정·시행) 별표 2 —
 *    생수·세탁세제(액체형)·섬유유연제 100ml, 화장지(롤) 10m, 키친타올 m, 물티슈 매, 농산물 100g 등 단위가격 표시단위
 *  · 같은 고시 제8조② — 표시단위가격은 1원 미만 반올림. 이 계산기는 차이를 놓치지 않도록 0.01원 단위까지 보여 줍니다.
 *  · 고시 제7조의2 — 연 거래금액 10조 원 이상 온라인쇼핑몰 단위가격 표시 의무(고시 후 1년 경과 시행 = 2026년 4월)
 *  · 이 계산기는 배송비·쿠폰·품질 차이를 자동으로 반영하지 않는 참고용 단가 비교 도구입니다.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-30',
    maxPrice: 99999999,        // 99,999,999원
    maxAmountMilli: 99999999,  // 99,999.999
    maxAmountMilliRoll: 9999999, // 9,999.999 (롤 수·길이)
    maxBundle: 999,
    maxPly: 99,
    maxMonthlyCount: 99,
    minProducts: 2,
    maxProducts: 6,
    maxSaved: 20,
    ids: ['A', 'B', 'C', 'D', 'E', 'F'],
    modes: [
      { key: 'volume', label: '용량', sub: 'ml·L', short: '용량(ml·L)', unitLabel: '100ml당', example: '생수·세제·음료' },
      { key: 'weight', label: '무게', sub: 'g·kg', short: '무게(g·kg)', unitLabel: '100g당', example: '쌀·과일·고기' },
      { key: 'count', label: '개수', sub: '개·입·봉·캔', short: '개수(개)', unitLabel: '1개당', example: '계란·라면·캔' },
      { key: 'sheet', label: '매수', sub: '매·롤·장', short: '매수(매·롤)', unitLabel: '1매당', example: '물티슈·휴지·키친타월' }
    ],
    sheetSubs: [
      { key: 'ea', label: '매·장', unitLabel: '1매당', note: '물티슈·티슈 100매처럼 매수로 비교' },
      { key: 'roll', label: '롤×미터', unitLabel: '10m당', note: '휴지 30롤×30m = 900m → 10m당 단가' },
      { key: 'ply', label: '매×겹', unitLabel: '1겹·매당', note: '키친타월 150매×2겹처럼 겹까지 반영' }
    ],
    spans: {
      volume: 100000,    // 100ml = 100,000 µl
      weight: 100000,    // 100g = 100,000 mg
      count: 1000,       // 1개
      sheetEa: 1000,     // 1매
      sheetRoll: 10000,  // 10m = 10,000 mm
      sheetPly: 1000     // 1겹·매
    },
    presets: [
      {
        key: 'water', label: '생수 2L×12 vs 500ml×20', short: '생수',
        mode: 'volume', sub: 'ea', monthlyCount: '1',
        products: [
          { name: '생수 2L × 12병', price: '11900', amount: '2', unit: 'L', extra: '', bundle: '12' },
          { name: '생수 500ml × 20병', price: '4900', amount: '500', unit: 'ml', extra: '', bundle: '20' }
        ]
      },
      {
        key: 'detergent', label: '세제 2.5L×4 vs 1L×2', short: '세제',
        mode: 'volume', sub: 'ea', monthlyCount: '1',
        products: [
          { name: '탐사 파워워시 세제 2.5L × 4개', price: '10990', amount: '2.5', unit: 'L', extra: '', bundle: '4' },
          { name: '세제 1L × 2개', price: '3200', amount: '1', unit: 'L', extra: '', bundle: '2' }
        ]
      },
      {
        key: 'tissue', label: '화장지 30롤×30m vs 24롤×35m', short: '화장지',
        mode: 'sheet', sub: 'roll', monthlyCount: '1',
        products: [
          { name: '화장지 30롤 × 30m', price: '20900', amount: '30', extra: '30', bundle: '1' },
          { name: '화장지 24롤 × 35m', price: '21500', amount: '24', extra: '35', bundle: '1' }
        ]
      },
      {
        key: 'wipes', label: '물티슈 100매×10 vs 70매×10', short: '물티슈',
        mode: 'sheet', sub: 'ea', monthlyCount: '1',
        products: [
          { name: '코멧 아기물티슈 100매 × 10개', price: '10890', amount: '100', extra: '', bundle: '10' },
          { name: '물티슈 70매 × 10개', price: '8900', amount: '70', extra: '', bundle: '10' }
        ]
      },
      {
        key: 'rice', label: '쌀 10kg vs 4kg', short: '쌀',
        mode: 'weight', sub: 'ea', monthlyCount: '1',
        products: [
          { name: '곰곰 쌀 10kg', price: '34990', amount: '10', unit: 'kg', extra: '', bundle: '1' },
          { name: '쌀 4kg', price: '15900', amount: '4', unit: 'kg', extra: '', bundle: '1' }
        ]
      }
    ]
  };

  /* ── 숫자 도우미 ─────────────────────────────────────────── */
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function toNum(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function toInt(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0;
    var s = String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? Math.round(n) : 0;
  }
  /* 십진 문자열 → 1000분의 1 정수 (넷째 자리에서 사사오입, 음수·초과는 0/상한) */
  function parseMilli(v) {
    if (v === null || v === undefined) return 0;
    var s = typeof v === 'number' ? (isFinite(v) ? String(v) : '') : String(v).replace(/,/g, '').trim();
    if (!s) return 0;
    s = s.replace(/[^0-9.]/g, '');
    if (!s) return 0;
    var dot = s.indexOf('.');
    var ip = dot < 0 ? s : s.slice(0, dot);
    var fp = dot < 0 ? '' : s.slice(dot + 1).replace(/\./g, '');
    ip = ip.replace(/^0+(?=\d)/, '');
    var whole = ip ? parseInt(ip, 10) : 0;
    if (!isFinite(whole)) whole = 0;
    var frac3 = (fp + '000').slice(0, 3);
    var milli = whole * 1000 + parseInt(frac3, 10);
    var next = fp.length > 3 ? parseInt(fp.charAt(3), 10) : 0;
    if (next >= 5) milli += 1;
    if (!isFinite(milli) || milli < 0) milli = 0;
    if (milli > 9000000000000000) milli = 9000000000000000;
    return milli;
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  /* 받침 유무에 따라 조사를 고른다: josa('용량','을','를') → '을' */
  function hasBatchim(word) {
    var t = String(word == null ? '' : word);
    if (!t) return false;
    var code = t.charCodeAt(t.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return false;
    return (code - 0xAC00) % 28 !== 0;
  }
  function josa(word, withB, withoutB) { return hasBatchim(word) ? withB : withoutB; }
  function normMode(m) { return (m === 'weight' || m === 'count' || m === 'sheet') ? m : 'volume'; }
  function normSub(s) { return (s === 'roll' || s === 'ply') ? s : 'ea'; }
  function boolOf(v) { return v === true || v === 'true'; }

  /* ── BigInt 정확 산술 ───────────────────────────────────── */
  var B0 = BigInt(0), B2 = BigInt(2), B1000 = BigInt(1000), B100 = BigInt(100);
  function big(x) { return typeof x === 'bigint' ? x : BigInt(Math.round(Number(x) || 0)); }
  /* 사사오입: floor((2N + D) ÷ (2D)), N ≥ 0, D > 0 */
  function divRoundHalfUp(n, d) {
    if (d <= B0) return B0;
    return (B2 * n + d) / (B2 * d);
  }

  /* ── 모드 메타 ─────────────────────────────────────────── */
  function meta(modeRaw, subRaw) {
    var mode = normMode(modeRaw);
    var sub = mode === 'sheet' ? normSub(subRaw) : 'ea';
    var key = mode === 'sheet' ? ('sheet' + (sub === 'roll' ? 'Roll' : (sub === 'ply' ? 'Ply' : 'Ea'))) : mode;
    var out = {
      mode: mode, sub: sub, key: key, span: RULES.spans[key],
      unitLabel: '100ml당', modeLabel: '용량', modeSub: 'ml·L',
      amountLabel: '용량', amountUnit: 'ml', amountNoun: '용량',
      extraLabel: '', extraUnit: '', hasExtra: false, extraKind: '', extraNoun: '',
      unitChoices: ['ml', 'L'], defaultUnit: 'ml', isSheet: mode === 'sheet'
    };
    if (mode === 'weight') {
      out.modeLabel = '무게'; out.modeSub = 'g·kg'; out.unitLabel = '100g당';
      out.amountLabel = '무게'; out.amountUnit = 'g'; out.amountNoun = '무게';
      out.unitChoices = ['g', 'kg']; out.defaultUnit = 'g';
    } else if (mode === 'count') {
      out.modeLabel = '개수'; out.modeSub = '개·입·봉·캔'; out.unitLabel = '1개당';
      out.amountLabel = '개수'; out.amountUnit = '개'; out.amountNoun = '개수';
      out.unitChoices = []; out.defaultUnit = '';
    } else if (mode === 'sheet') {
      out.modeLabel = '매수'; out.modeSub = '매·롤·장'; out.unitChoices = []; out.defaultUnit = '';
      if (sub === 'roll') {
        out.unitLabel = '10m당'; out.amountLabel = '롤 수'; out.amountUnit = '롤'; out.amountNoun = '롤 수';
        out.extraLabel = '1롤당 길이'; out.extraUnit = 'm'; out.hasExtra = true; out.extraKind = 'dec'; out.extraNoun = '1롤당 길이(m)';
        out.modeSub = '롤×미터';
      } else if (sub === 'ply') {
        out.unitLabel = '1겹·매당'; out.amountLabel = '매수'; out.amountUnit = '매'; out.amountNoun = '매수';
        out.extraLabel = '겹 수'; out.extraUnit = '겹'; out.hasExtra = true; out.extraKind = 'int'; out.extraNoun = '겹 수';
        out.modeSub = '매×겹';
      } else {
        out.unitLabel = '1매당'; out.amountLabel = '매수'; out.amountUnit = '매'; out.amountNoun = '매수';
        out.modeSub = '매·장';
      }
    }
    return out;
  }

  /* ── 금액·수량 표시 도우미 ─────────────────────────────── */
  function groupDigits(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s[i];
    }
    return out;
  }
  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var s = String(Math.abs(v));
    return (neg ? '-' : '') + groupDigits(s);
  }
  function fmtKrw(n) { return fmtInt(n) + '원'; }
  /* 1/100원 단위 정수 → "109.9원" / "53.75원" / "49원" (소수 둘째 자리까지, 뒤의 0 생략) */
  function fmtUnitPrice(cents) {
    var c = Math.round(Number(cents) || 0);
    if (!isFinite(c) || c < 0) c = 0;
    var whole = Math.floor(c / 100);
    var frac = c % 100;
    var s = groupDigits(String(whole));
    if (frac > 0) {
      var f = (frac < 10 ? '0' : '') + frac;
      f = f.replace(/0+$/, '');
      s += '.' + f;
    }
    return s + '원';
  }
  /* 1000분의 1 정수 → "1.5" / "900" (최대 소수 셋째 자리, 뒤의 0 생략) */
  function fmtMilli(milli) {
    var m = Math.round(Number(milli) || 0);
    if (!isFinite(m) || m < 0) m = 0;
    var whole = Math.floor(m / 1000);
    var frac = m % 1000;
    var s = groupDigits(String(whole));
    if (frac > 0) {
      var f = ('00' + frac).slice(-3).replace(/0+$/, '');
      s += '.' + f;
    }
    return s;
  }
  function fmtPctTenths(tenths) {
    var t = Math.round(Number(tenths) || 0);
    var s = (Math.abs(t) / 10).toFixed(1);
    return (t < 0 ? '-' : '') + s + '%';
  }
  /* 총량 표시: 무게 mg → g/kg · 용량 µl → ml/L · 개수/매/겹매 · 롤×미터 mm → m */
  function fmtTotal(m, totalBase) {
    var t = Math.round(Number(totalBase) || 0);
    if (t <= 0) return '—';
    if (m.mode === 'weight') {
      if (t >= 1000000) return fmtMilli(Math.round(t / 1000)) + 'kg';
      return fmtMilli(t) + 'g';
    }
    if (m.mode === 'volume') {
      if (t >= 1000000) return fmtMilli(Math.round(t / 1000)) + 'L';
      return fmtMilli(t) + 'ml';
    }
    if (m.mode === 'count') return fmtMilli(t) + '개';
    if (m.mode === 'sheet') {
      if (m.sub === 'roll') {
        /* t(mm 정수) — 1,000mm 이상은 m(소수 셋째 자리 = mm), 미만은 mm 정수 */
        if (t >= 1000) return fmtMilli(t) + 'm';
        return fmtInt(t) + 'mm';
      }
      if (m.sub === 'ply') return fmtMilli(t) + '겹·매';
      return fmtMilli(t) + '매';
    }
    return fmtMilli(t);
  }

  /* ── 상품 한 개 평가 ───────────────────────────────────── */
  function blankProduct(m) {
    var mm = m || meta('volume', 'ea');
    var unit = mm.defaultUnit || '';
    return { name: '', price: '', amount: '', unit: unit, extra: '', bundle: '' };
  }

  function evalProduct(p, i, m) {
    var src = p && typeof p === 'object' ? p : {};
    var id = RULES.ids[i] || String(i + 1);
    var name = String(src.name == null ? '' : src.name).trim().slice(0, 40);
    var priceBlank = isBlank(src.price);
    var amountBlank = isBlank(src.amount);
    var extraBlank = isBlank(src.extra);
    var bundleBlank = isBlank(src.bundle);
    var numericBlank = priceBlank && amountBlank && extraBlank && bundleBlank;
    var unit = '';
    if (m.mode === 'weight') unit = (src.unit === 'kg' ? 'kg' : 'g');
    else if (m.mode === 'volume') unit = (src.unit === 'L' ? 'L' : 'ml');

    var out = {
      id: id, index: i, name: name, unit: unit, blank: numericBlank, valid: false,
      errors: [], error: '',
      price: 0, amountMilli: 0, extra: 0, bundle: 1,
      totalBase: 0, totalText: '—',
      unitPriceCents: 0, unitPriceText: '—',
      rank: 0, isBest: false, isTied: false,
      diffTenths: 0, diffText: '', costAtBest: 0, extraWon: 0
    };
    if (numericBlank) return out;

    var errs = [];
    var priceVal = toInt(src.price);
    var bundleVal = bundleBlank ? 1 : toInt(src.bundle);
    var amountMilli = parseMilli(src.amount);
    var extraMilli = parseMilli(src.extra);

    if (priceBlank) errs.push('가격을 입력하세요');
    else if (priceVal <= 0) errs.push('가격은 1원 이상이어야 합니다');
    else if (priceVal > RULES.maxPrice) errs.push('가격은 ' + fmtInt(RULES.maxPrice) + '원 이하로 입력하세요');

    if (!bundleBlank) {
      if (bundleVal < 1) errs.push('묶음 수량(×N)은 1 이상이어야 합니다');
      else if (bundleVal > RULES.maxBundle) errs.push('묶음 수량은 ' + RULES.maxBundle + ' 이하로 입력하세요');
    }

    if (m.mode === 'sheet' && m.sub === 'roll') {
      if (amountBlank) errs.push('롤 수를 입력하세요');
      else if (amountMilli <= 0) errs.push('롤 수는 0보다 커야 합니다');
      else if (amountMilli > RULES.maxAmountMilliRoll) errs.push('롤 수가 너무 큽니다');
      if (extraBlank) errs.push('1롤당 길이(m)를 입력하세요');
      else if (extraMilli <= 0) errs.push('1롤당 길이는 0보다 커야 합니다');
      else if (extraMilli > RULES.maxAmountMilliRoll) errs.push('1롤당 길이가 너무 큽니다');
    } else {
      if (amountBlank) errs.push(m.amountNoun + josa(m.amountNoun, '을', '를') + ' 입력하세요');
      else if (amountMilli <= 0) errs.push(m.amountNoun + josa(m.amountNoun, '은', '는') + ' 0보다 커야 합니다');
      else if (amountMilli > RULES.maxAmountMilli) errs.push(m.amountNoun + josa(m.amountNoun, '이', '가') + ' 너무 큽니다');
    }
    if (m.mode === 'sheet' && m.sub === 'ply') {
      var plyVal = extraBlank ? 0 : toInt(src.extra);
      if (extraBlank) errs.push('겹 수를 입력하세요 (1겹이면 1)');
      else if (plyVal < 1) errs.push('겹 수는 1 이상이어야 합니다');
      else if (plyVal > RULES.maxPly) errs.push('겹 수는 ' + RULES.maxPly + ' 이하로 입력하세요');
    }

    if (errs.length) {
      out.errors = errs;
      out.error = errs[0];
      out.price = priceVal > 0 ? priceVal : 0;
      out.bundle = bundleVal;
      out.amountMilli = amountMilli;
      out.extra = extraMilli;
      return out;
    }

    /* 총량(기저 단위 1000분의 1 정수) */
    var total = B0;
    if (m.mode === 'weight') {
      var gFactor = unit === 'kg' ? 1000 : 1;
      total = big(amountMilli) * big(gFactor) * big(bundleVal);
    } else if (m.mode === 'volume') {
      var lFactor = unit === 'L' ? 1000 : 1;
      total = big(amountMilli) * big(lFactor) * big(bundleVal);
    } else if (m.mode === 'count') {
      total = big(amountMilli) * big(bundleVal);
    } else if (m.mode === 'sheet') {
      if (m.sub === 'roll') {
        var lenMm = divRoundHalfUp(big(amountMilli) * big(extraMilli), B1000);
        total = lenMm * big(bundleVal);
      } else if (m.sub === 'ply') {
        total = big(amountMilli) * big(toInt(src.extra)) * big(bundleVal);
      } else {
        total = big(amountMilli) * big(bundleVal);
      }
    }
    if (total <= B0) {
      out.errors = ['총량이 0입니다 — 수량을 확인하세요'];
      out.error = out.errors[0];
      return out;
    }

    var span = big(m.span);
    var centsBig = divRoundHalfUp(big(priceVal) * span * B100, total);
    var cents = Number(centsBig);
    if (!isFinite(cents) || cents > 9000000000000000) cents = 9000000000000000;

    out.valid = true;
    out.price = priceVal;
    out.amountMilli = amountMilli;
    out.extra = extraMilli;
    out.bundle = bundleVal;
    out.totalBase = Number(total);
    out.totalText = fmtTotal(m, out.totalBase);
    out.unitPriceCents = cents;
    out.unitPriceText = fmtUnitPrice(cents);
    /* 정확 비교용(반환·JSON에는 안 보이게 숨김) */
    Object.defineProperty(out, '_totalBig', { value: total, enumerable: false });
    Object.defineProperty(out, '_priceBig', { value: big(priceVal), enumerable: false });
    return out;
  }

  function cmpRatio(a, b) {
    /* a의 단가 vs b의 단가: <0이면 a가 더 싸다 */
    var l = a._priceBig * b._totalBig;
    var r = b._priceBig * a._totalBig;
    return l < r ? -1 : (l > r ? 1 : 0);
  }
  function ratioTenths(hi, lo) {
    /* (hi 단가 − lo 단가) ÷ lo 단가 × 100 × 10 = (hi.p×lo.t − lo.p×hi.t) × 1000 ÷ (lo.p×hi.t), 사사오입 */
    var num = (hi._priceBig * lo._totalBig - lo._priceBig * hi._totalBig) * B1000;
    var den = lo._priceBig * hi._totalBig;
    if (num <= B0 || den <= B0) return 0;
    return Number(divRoundHalfUp(num, den));
  }
  function savingsTenthsOf(worst, best) {
    /* (최고 단가 − 최저 단가) ÷ 최고 단가 × 100 × 10 = (w.p×b.t − b.p×w.t) × 1000 ÷ (w.p×b.t), 사사오입 */
    var num = (worst._priceBig * best._totalBig - best._priceBig * worst._totalBig) * B1000;
    var den = worst._priceBig * best._totalBig;
    if (num <= B0 || den <= B0) return 0;
    return Number(divRoundHalfUp(num, den));
  }
  function costAtRatio(priceBig, totalTarget, totalBase) {
    /* 반올림(price × totalTarget ÷ totalBase) [원] */
    return Number(divRoundHalfUp(priceBig * totalTarget, totalBase));
  }

  /* ── 전체 계산 ───────────────────────────────────────────── */
  function calc(input) {
    var st = input && typeof input === 'object' ? input : {};
    var m = meta(st.mode, st.sub);
    var rawProducts = Array.isArray(st.products) ? st.products.slice(0, RULES.maxProducts) : [];
    var items = [];
    var warnings = [];
    var i;

    for (i = 0; i < rawProducts.length; i++) items.push(evalProduct(rawProducts[i], i, m));
    while (items.length < RULES.minProducts && items.length < RULES.maxProducts) {
      items.push(evalProduct({}, items.length, m));
    }

    var valid = [];
    for (i = 0; i < items.length; i++) if (items[i].valid) valid.push(items[i]);
    var blankCount = 0;
    for (i = 0; i < items.length; i++) if (items[i].blank) blankCount++;

    var monthRaw = st.monthlyCount;
    var monthlyCount = isBlank(monthRaw) ? 1 : toInt(monthRaw);
    if (monthlyCount < 0) monthlyCount = 0;
    if (monthlyCount > RULES.maxMonthlyCount) {
      monthlyCount = RULES.maxMonthlyCount;
      warnings.push('월 구매 횟수는 0~' + RULES.maxMonthlyCount + '회 사이로 입력하세요 — ' + RULES.maxMonthlyCount + '회로 계산합니다.');
    }

    var res = {
      ok: false, comparable: false, empty: valid.length === 0 && blankCount === items.length,
      mode: m.mode, sub: m.sub, modeKey: m.key, modeLabel: m.modeLabel, modeSub: m.modeSub,
      unitLabel: m.unitLabel, amountLabel: m.amountLabel, amountUnit: m.amountUnit,
      extraLabel: m.extraLabel, extraUnit: m.extraUnit, hasExtra: m.hasExtra,
      isSheet: m.isSheet,
      items: items, validCount: valid.length,
      bestIds: [], worstIds: [], bestId: '', worstId: '',
      bestUnitPriceCents: 0, worstUnitPriceCents: 0, spreadCents: 0,
      savingsTenths: 0, savingsText: '',
      allTied: false, hasTieBest: false,
      baselineId: '', baselineAuto: true, baselineName: '', baselinePrice: 0,
      baselineTotal: 0, baselineTotalText: '—', baselineUnitPriceText: '—',
      costAtBestBaseline: 0, oneTimeSaving: 0, monthlyCount: monthlyCount, monthlySaving: 0,
      warnings: warnings, errors: []
    };

    if (valid.length === 0) {
      if (!res.empty) {
        for (i = 0; i < items.length; i++) {
          if (!items[i].blank && items[i].errors.length) {
            res.errors.push(items[i].id + ' 상품: ' + items[i].errors[0]);
          }
        }
      }
      return res;
    }

    res.ok = true;
    res.comparable = valid.length >= 2;

    /* 부분 입력 행 안내 */
    for (i = 0; i < items.length; i++) {
      if (!items[i].blank && !items[i].valid && items[i].errors.length) {
        warnings.push(items[i].id + ' 상품: ' + items[i].errors[0]);
      }
    }

    if (!res.comparable) {
      var only = valid[0];
      only.rank = 0;
      res.bestId = only.id;
      res.bestIds = [];
      return res;
    }

    /* 최저·최고 (정확 비교) */
    var best = valid[0], worst = valid[0];
    for (i = 1; i < valid.length; i++) {
      if (cmpRatio(valid[i], best) < 0) best = valid[i];
      if (cmpRatio(valid[i], worst) > 0) worst = valid[i];
    }
    for (i = 0; i < valid.length; i++) {
      var it = valid[i];
      if (cmpRatio(it, best) === 0) res.bestIds.push(it.id);
      if (cmpRatio(it, worst) === 0) res.worstIds.push(it.id);
      it.isTied = cmpRatio(it, best) === 0;
      it.isBest = it.isTied;
      it.rank = 1;
      for (var j = 0; j < valid.length; j++) {
        if (cmpRatio(valid[j], it) < 0) it.rank++;
      }
    }
    res.bestId = best.id;
    res.worstId = worst.id;
    res.hasTieBest = res.bestIds.length > 1;
    res.allTied = res.bestIds.length === valid.length;
    res.bestUnitPriceCents = best.unitPriceCents;
    res.worstUnitPriceCents = worst.unitPriceCents;
    res.spreadCents = worst.unitPriceCents - best.unitPriceCents;
    res.savingsTenths = savingsTenthsOf(worst, best);
    res.savingsText = fmtPctTenths(res.savingsTenths);

    /* 각 상품: 1위 대비 차이 · 같은 양이면 비용 */
    for (i = 0; i < valid.length; i++) {
      var v = valid[i];
      v.diffTenths = cmpRatio(v, best) === 0 ? 0 : ratioTenths(v, best);
      v.diffText = v.diffTenths > 0 ? '+' + fmtPctTenths(v.diffTenths) : '0%';
      if (cmpRatio(v, best) === 0) {
        v.costAtBest = v.price;
        v.extraWon = 0;
      } else {
        v.costAtBest = costAtRatio(best._priceBig, v._totalBig, best._totalBig);
        v.extraWon = v.price - v.costAtBest;
        if (v.extraWon < 0) v.extraWon = 0;
      }
    }

    /* 기준 상품 */
    var baseId = String(st.baseline == null ? 'auto' : st.baseline);
    var baseItem = null;
    if (baseId !== 'auto' && baseId !== '') {
      for (i = 0; i < valid.length; i++) if (valid[i].id === baseId) baseItem = valid[i];
    }
    var baseAuto = !baseItem;
    if (baseAuto) baseItem = worst;

    res.baselineAuto = baseAuto;
    res.baselineId = baseItem.id;
    res.baselineName = baseItem.name || (baseItem.id + ' 상품');
    res.baselinePrice = baseItem.price;
    res.baselineTotal = baseItem.totalBase;
    res.baselineTotalText = baseItem.totalText;
    res.baselineUnitPriceText = baseItem.unitPriceText;
    res.costAtBestBaseline = baseItem.costAtBest;
    res.oneTimeSaving = baseItem.price - baseItem.costAtBest;
    if (res.oneTimeSaving < 0) res.oneTimeSaving = 0;
    res.monthlySaving = res.oneTimeSaving * monthlyCount;

    if (monthlyCount === 0 && res.oneTimeSaving > 0) {
      warnings.push('월 구매 횟수가 0회라 월 예상 절약액이 0원입니다.');
    }
    return res;
  }

  /* ── 정리·저장·백업 ─────────────────────────────────────── */
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s.replace(/^0+(?=\d)/, '');
  }
  function decDigits(v, maxInt, maxDec) {
    var s = String(v == null ? '' : v).replace(/,/g, '').replace(/[^0-9.]/g, '');
    if (!s) return '';
    var dot = s.indexOf('.');
    var ip = (dot < 0 ? s : s.slice(0, dot)).replace(/^0+(?=\d)/, '');
    var fp = dot < 0 ? '' : s.slice(dot + 1).replace(/\./g, '');
    if (ip.length > maxInt) ip = ip.slice(0, maxInt);
    if (fp.length > maxDec) fp = fp.slice(0, maxDec);
    if (dot < 0) return ip;
    if (!ip && !fp) return '';
    return (ip || '0') + (fp ? '.' + fp : '');
  }

  function sanitizeProduct(p, m) {
    var s = p && typeof p === 'object' ? p : {};
    var out = { name: String(s.name == null ? '' : s.name).trim().slice(0, 40), price: '', amount: '', unit: '', extra: '', bundle: '' };
    out.price = digits(s.price, 8);
    if (m.mode === 'weight') out.unit = s.unit === 'kg' ? 'kg' : 'g';
    else if (m.mode === 'volume') out.unit = s.unit === 'L' ? 'L' : 'ml';
    else out.unit = '';
    if (m.mode === 'sheet' && m.sub === 'roll') {
      out.amount = decDigits(s.amount, 4, 3);
      out.extra = decDigits(s.extra, 4, 3);
    } else if (m.mode === 'sheet' && m.sub === 'ply') {
      out.amount = decDigits(s.amount, 5, 3);
      out.extra = digits(s.extra, 2);
    } else {
      out.amount = decDigits(s.amount, 5, 3);
      out.extra = '';
    }
    out.bundle = digits(s.bundle, 3);
    return out;
  }

  function sanitizeBaseline(v) {
    var s = String(v == null ? 'auto' : v);
    return RULES.ids.indexOf(s) >= 0 ? s : 'auto';
  }
  function sanitizeMonthly(v) {
    if (isBlank(v)) return '1';
    var s = digits(v, 2);
    return s === '' ? '1' : s;
  }

  function sanitizeSnapshot(src) {
    var s = src && typeof src === 'object' ? src : {};
    var mode = normMode(s.mode);
    var sub = mode === 'sheet' ? normSub(s.sub) : 'ea';
    var m = meta(mode, sub);
    var list = Array.isArray(s.products) ? s.products.slice(0, RULES.maxProducts) : [];
    var products = [];
    for (var i = 0; i < list.length; i++) products.push(sanitizeProduct(list[i], m));
    while (products.length < RULES.minProducts) products.push(blankProduct(m));
    return {
      mode: mode, sub: sub, products: products,
      monthlyCount: sanitizeMonthly(s.monthlyCount),
      baseline: sanitizeBaseline(s.baseline)
    };
  }

  function sanitizeSavedItem(item, idx) {
    var s = item && typeof item === 'object' ? item : {};
    var snap = sanitizeSnapshot(s);
    var id = String(s.id == null ? '' : s.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!id) id = 's' + (idx + 1) + '_' + Math.max(0, Math.round(toNum(s.savedAt)));
    return {
      id: id, name: String(s.name == null ? '' : s.name).trim().slice(0, 40) || '이름 없는 비교',
      savedAt: Math.max(0, Math.round(toNum(s.savedAt))),
      mode: snap.mode, sub: snap.sub, products: snap.products,
      monthlyCount: snap.monthlyCount, baseline: snap.baseline
    };
  }

  function blankState() {
    var m = meta('volume', 'ea');
    return {
      v: 1,
      mode: 'volume', sub: 'ea',
      products: [blankProduct(m), blankProduct(m)],
      monthlyCount: '1', baseline: 'auto',
      saved: [], savedAt: 0
    };
  }

  function sanitizeState(src) {
    var s = src && typeof src === 'object' ? src : {};
    var out = blankState();
    var snap = sanitizeSnapshot(s);
    out.mode = snap.mode; out.sub = snap.sub;
    out.products = snap.products;
    out.monthlyCount = snap.monthlyCount;
    out.baseline = snap.baseline;
    out.saved = [];
    if (Array.isArray(s.saved)) {
      for (var i = 0; i < s.saved.length && out.saved.length < RULES.maxSaved; i++) {
        if (s.saved[i] && typeof s.saved[i] === 'object') out.saved.push(sanitizeSavedItem(s.saved[i], out.saved.length));
      }
    }
    out.savedAt = Math.max(0, Math.round(toNum(s.savedAt)));
    return out;
  }

  function toBackup(state) {
    var st = sanitizeState(state);
    return {
      app: 'unit-price-calc', v: 1,
      data: {
        mode: st.mode, sub: st.sub, products: st.products,
        monthlyCount: st.monthlyCount, baseline: st.baseline,
        saved: st.saved
      },
      savedAt: st.savedAt || 0
    };
  }

  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'unit-price-calc') {
      return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    }
    var inner = data.data && typeof data.data === 'object' ? data.data : {};
    var st = sanitizeState({ mode: inner.mode, sub: inner.sub, products: inner.products, monthlyCount: inner.monthlyCount, baseline: inner.baseline, saved: inner.saved, savedAt: data.savedAt });
    return { ok: true, data: st };
  }

  function presetState(key) {
    var list = RULES.presets;
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) {
        var pr = list[i];
        var snap = sanitizeSnapshot({
          mode: pr.mode, sub: pr.sub, products: pr.products,
          monthlyCount: pr.monthlyCount || '1', baseline: 'auto'
        });
        return { v: 1, mode: snap.mode, sub: snap.sub, products: snap.products, monthlyCount: snap.monthlyCount, baseline: 'auto' };
      }
    }
    return null;
  }

  /* 저장 세트 만들기 — 이름이 비면 "1위 상품명 · 날짜"로 자동 */
  function makeSavedItem(state, name, nowMs, newId) {
    var st = sanitizeState(state);
    var snap = sanitizeSnapshot(st);
    var r = calc(snap);
    var label = String(name == null ? '' : name).trim().slice(0, 40);
    if (!label) {
      var d = new Date(nowMs || 0);
      var stamp = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      var who = '';
      if (r.comparable) {
        var bestItem = null;
        for (var i = 0; i < r.items.length; i++) if (r.items[i].id === r.bestId) bestItem = r.items[i];
        who = bestItem && bestItem.name ? bestItem.name : (r.bestId + ' 상품');
      } else if (r.ok) {
        var one = r.items[0];
        who = one && one.name ? one.name : '단가 비교';
      } else {
        who = '단가 비교';
      }
      label = (who + ' · ' + stamp).slice(0, 40);
    }
    return {
      id: newId || ('s' + Math.max(0, Math.round(nowMs || 0))),
      name: label,
      savedAt: Math.max(0, Math.round(nowMs || 0)),
      mode: snap.mode, sub: snap.sub, products: snap.products,
      monthlyCount: snap.monthlyCount, baseline: snap.baseline
    };
  }

  var api = {
    RULES: RULES,
    toNum: toNum, toInt: toInt, parseMilli: parseMilli, clamp: clamp,
    normMode: normMode, normSub: normSub, boolOf: boolOf, isBlank: isBlank, hasBatchim: hasBatchim, josa: josa,
    meta: meta, calc: calc, blankProduct: blankProduct, evalProduct: evalProduct,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtUnitPrice: fmtUnitPrice, fmtMilli: fmtMilli,
    fmtPctTenths: fmtPctTenths, fmtTotal: fmtTotal,
    digits: digits, decDigits: decDigits,
    sanitizeProduct: sanitizeProduct, sanitizeSnapshot: sanitizeSnapshot,
    sanitizeSavedItem: sanitizeSavedItem, sanitizeState: sanitizeState,
    blankState: blankState, toBackup: toBackup, parseBackup: parseBackup,
    presetState: presetState, makeSavedItem: makeSavedItem
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.UnitPrice = api;
})(typeof window !== 'undefined' ? window : globalThis);
