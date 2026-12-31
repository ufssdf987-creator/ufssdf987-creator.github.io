/*!
 * calc.js — 신발·의류 사이즈 변환기 · 직구 단위·관부가세 계산기 (108호 /size-converter/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.SizeConverter 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(정수·분수 Fraction)으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 신발 사이즈표: 나이키식 발 길이 기준의 일반적인 스포츠 브랜드 표(2026-12 기준 공개 표).
 *      - 남성 240~300mm (5mm 간격): US 6~12, UK 5~11, EU 38.5~46, JP = mm ÷ 10
 *      - 여성 215~285mm: US 4.5~11.5, UK 2.5~9.5, EU 34.5~44.5
 *      - 키즈 100~250mm: US 는 4C~13.5C(유아·리틀키즈), 1Y~7Y(유소년) 표기.
 *        숫자 입력으로 찾을 때 13.5C 다음은 1Y=14, 1.5Y=14.5 … 7Y=19 로 이어집니다.
 *        UK 키즈도 13.5 다음에 1(20.5cm 부터)로 다시 시작합니다(숫자 키 14~19).
 *    입력값은 표에서 가장 가까운 행으로 맞추고(같은 거리면 큰 사이즈), 입력 범위를 벗어나면 오류입니다.
 *  · 의류 사이즈표 (일반적인 남성 기준 — 브랜드·핏마다 다름):
 *      - 상의: KR 90/95/100/105/110/115 ↔ XS/S/M/L/XL/XXL ↔ US=UK 34/36/38/40/42/44 ↔ EU 44/46/48/50/52/54
 *      - 하의: 허리 인치 26/28/30/32/34/36/38 ↔ XS/S/M/L/XL/XXL/3XL ↔ US=UK 26~38 ↔ EU 42~54
 *        허리 둘레(cm) = 인치 × 2.54 를 소수 첫째 자리까지 반올림(예: 32인치 = 81.3cm)
 *  · 단위 환산 계수 (정확값, 정수 배율):
 *      - 길이 (기준 1e-4 cm): cm=1e4, m=1e6, in=2.54cm=25400, ft=30.48cm=304800
 *      - 무게 (기준 1e-9 g): g=1e9, kg=1e12, oz=28.349523125g=28349523125, lb=453.59237g=453592370000
 *      - 액체 (기준 1e-13 L): ml=1e10, L=1e13, fl oz(US)=29.5735295625ml=295735295625,
 *          cup(US)=236.5882365ml=2365882365000
 *      - 온도: °F = °C × 9 ÷ 5 + 32, °C = (°F − 32) × 5 ÷ 9
 *    결과는 소수 셋째 자리까지 half-up 반올림(끝의 0 은 표시에서 생략). 정확한 정수(BigInt) 연산.
 *  · 관부가세 간이 체크:
 *      - 면세 한도: 미국 목록통관 $200, 일반통관·기타 국가 $150 (물품가격 = 상품 가격 + 현지 세금·현지 배송비)
 *      - 한도를 넘으면 국제 배송비까지 더한 과세가격 전체에 과세:
 *          과세가격(원) = floor((물품가격 + 국제 배송비) × 환율)
 *          관세 = floor(과세가격 × 관세율), 부가세 = floor((과세가격 + 관세) × 10%)
 *      - 품목별 기본 관세율(관세청 예상세액 조회 기준): 의류·신발 13%, 가방·지갑·시계·화장품·영양제·완구 8%,
 *          샴푸·헤어·유모차·라면·비스킷 5%, 노트북·태블릿·스마트폰·이어폰·책 0%, 직접 입력 0~100%
 *      - 기본 환율 1,400원/USD 는 참고용 기본값이며 사용자가 바꿀 수 있습니다.
 *      - 실제 통관·과세는 관세청 고시환율·품목별 세율에 따라 달라지는 추정치입니다.
 *  · 기록(record) = { id, date, type, title, input, result, payload, createdAt, updatedAt }
 *      date 는 'YYYY-MM-DD'(KST), type 은 shoe/cloth/unit/duty.
 *      기간 창 통계: 오늘 / 최근 7일(오늘 포함 7일) / 최근 30일(오늘 포함 30일).
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'size-converter';
  var DATA_DATE = '2026-12-31';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var MAX_RECORDS = 2000;

  /* ══════════════════════════════════════════════════════════════
   * 날짜·숫자 도우미
   * ══════════════════════════════════════════════════════════════ */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** ms 타임스탬프 → KST 'YYYY-MM-DD' (기기 시간대와 상관없이 결정적) */
  function kstKey(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  /** ms 타임스탬프 → KST 'HH:MM' */
  function kstTime(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function isValidKey(key) { return parseKey(key) !== null; }
  function addDays(key, n) {
    var dt = parseKey(key);
    if (!dt) return '';
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }
  function diffDays(a, b) {
    var da = parseKey(a), db = parseKey(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }
  function weekdayOf(key) {
    var dt = parseKey(key);
    return dt ? WEEKDAYS[dt.getUTCDay()] : '';
  }
  function fmtDateHuman(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }
  function fmtDateCompact(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate();
  }

  function cleanStr(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }
  function hasVal(v) { return v !== null && v !== undefined && String(v).trim() !== ''; }

  /** 숫자 문자열 → Number (쉼표·공백 허용), 아니면 null */
  function parseNum(v) {
    if (v === null || v === undefined) return null;
    var s = String(v).trim().replace(/,/g, '').replace(/\s+/g, '');
    if (s === '') return null;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  /** 10진 문자열 → { neg, digits(BigInt), den(10^소수자리, BigInt) } — 정확 파싱 */
  function parseDecimal(v) {
    var s = String(v == null ? '' : v).trim().replace(/,/g, '').replace(/\s+/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var parts = s.split('.');
    var ip = parts[0] || '0';
    var fp = parts[1] || '';
    var digits = BigInt(ip + fp);
    var den = 1n;
    for (var i = 0; i < fp.length; i++) den *= 10n;
    return { neg: neg, digits: digits, den: den };
  }

  /** 부호 있는 정수 나눗셈 half-up 반올림 (den > 0) */
  function roundDiv(num, den) {
    if (num >= 0n) return (2n * num + den) / (2n * den);
    return -((2n * (-num) + den) / (2n * den));
  }

  /** 소수 d 자리까지의 정확 스케일 정수(BigInt)로: value × 10^scaleDigits, half-up */
  function parseScaled(v, scaleDigits) {
    var p = parseDecimal(v);
    if (!p) return null;
    var scale = 1n;
    for (var i = 0; i < scaleDigits; i++) scale *= 10n;
    var q = roundDiv(p.digits * scale, p.den);
    return p.neg ? -q : q;
  }

  function groupDigits(s) {
    return String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtInt(n) {
    var x = Math.round(Number(n));
    if (!isFinite(x)) return '0';
    return (x < 0 ? '-' : '') + groupDigits(String(Math.abs(x)));
  }
  function fmt1(x) {
    var v = Number(x);
    if (!isFinite(v)) return '0.0';
    var t = Math.round(v * 10);
    return (t / 10).toFixed(1);
  }
  /** 일반 숫자를 짧게: 정수면 그대로, 아니면 소수 둘째 자리까지(끝 0 제거) */
  function fmtNum(x) {
    var v = Number(x);
    if (!isFinite(v)) return '0';
    var r = Math.round(v * 100) / 100;
    return String(r);
  }
  /** BigInt(×1000 스케일) → '1,234.567' (끝 0 제거, 천 단위 쉼표) */
  function fmtScaled(bi) {
    var neg = bi < 0n;
    var a = neg ? -bi : bi;
    var ip = a / 1000n;
    var fp = a % 1000n;
    var s = groupDigits(ip.toString());
    if (fp > 0n) {
      var f = ('00' + fp.toString()).slice(-3).replace(/0+$/, '');
      s += '.' + f;
    }
    return (neg ? '-' : '') + s;
  }
  /** USD 센트(정수) → '$1,234.56' (소수 0이면 생략) */
  function fmtUsdCents(cents) {
    var c = Math.round(Number(cents));
    var neg = c < 0;
    c = Math.abs(c);
    var d = Math.floor(c / 100), r = c % 100;
    var s = '$' + groupDigits(String(d));
    if (r !== 0) s += '.' + pad2(r);
    return (neg ? '-' : '') + s;
  }
  /** 환율(×100) → '1,400' 또는 '1,338.48' */
  function fmtRateHundredths(rh) {
    var r = Math.round(Number(rh));
    var d = Math.floor(r / 100), f = r % 100;
    var s = groupDigits(String(d));
    if (f !== 0) s += '.' + (f % 10 === 0 ? String(Math.floor(f / 10)) : pad2(f));
    return s;
  }
  function fmtWon(n) { return fmtInt(n) + '원'; }
  function fmtPct(bp) {
    // bp = 퍼센트 × 100 (13% → 1300)
    var v = Math.round(Number(bp));
    if (v % 100 === 0) return String(v / 100);
    return String(v / 100);
  }

  /* ══════════════════════════════════════════════════════════════
   * 1) 신발 사이즈
   * ══════════════════════════════════════════════════════════════ */
  var SHOE_GROUPS = [
    { key: 'men', label: '남성', emoji: '👞' },
    { key: 'women', label: '여성', emoji: '👠' },
    { key: 'kids', label: '키즈', emoji: '🧒' }
  ];

  var SHOE_UNITS = [
    { id: 'mm', name: '한국(mm)', short: 'mm', label: '한국 (mm)' },
    { id: 'us', name: 'US', short: 'US', label: '미국 (US)' },
    { id: 'uk', name: 'UK', short: 'UK', label: '영국 (UK)' },
    { id: 'eu', name: 'EU', short: 'EU', label: '유럽 (EU)' },
    { id: 'jp', name: 'JP(cm)', short: 'JP cm', label: '일본 (JP cm)' }
  ];

  /* [mm, us, uk, eu] — 일반적인 스포츠 브랜드(나이키식) 표 */
  var MEN_RAW = [
    [240, 6, 5, 38.5], [245, 6.5, 5.5, 39], [250, 7, 6, 40], [255, 7.5, 6.5, 40.5],
    [260, 8, 7, 41], [265, 8.5, 7.5, 42], [270, 9, 8, 42.5], [275, 9.5, 8.5, 43],
    [280, 10, 9, 44], [285, 10.5, 9.5, 44.5], [290, 11, 10, 45], [295, 11.5, 10.5, 45.5],
    [300, 12, 11, 46]
  ];
  var WOMEN_RAW = [
    [215, 4.5, 2.5, 34.5], [220, 5, 3, 35.5], [225, 5.5, 3.5, 36], [230, 6, 4, 37],
    [235, 6.5, 4.5, 37.5], [240, 7, 5, 38.5], [245, 7.5, 5.5, 39], [250, 8, 6, 40],
    [255, 8.5, 6.5, 40.5], [260, 9, 7, 41], [265, 9.5, 7.5, 42], [270, 10, 8, 42.5],
    [275, 10.5, 8.5, 43], [280, 11, 9, 44], [285, 11.5, 9.5, 44.5]
  ];
  /* [mm, usLabel, usKey, ukLabel, ukKey, eu, age] — 키즈(나이키식 C/Y 표기) */
  var KIDS_RAW = [
    [100, '4C', 4, '3.5', 3.5, 17.5, '인펀트'],
    [105, '4.5C', 4.5, '4', 4, 18, '토들러'],
    [110, '5C', 5, '4.5', 4.5, 19, '토들러'],
    [115, '5.5C', 5.5, '5', 5, 19.5, '토들러'],
    [120, '6C', 6, '5.5', 5.5, 20.5, '토들러'],
    [125, '6.5C', 6.5, '6', 6, 21, '토들러'],
    [130, '7C', 7, '6.5', 6.5, 22, '토들러'],
    [135, '7.5C', 7.5, '7', 7, 22.5, '토들러'],
    [140, '8C', 8, '7.5', 7.5, 23.5, '토들러'],
    [145, '8.5C', 8.5, '8', 8, 24, '토들러'],
    [150, '9C', 9, '8.5', 8.5, 25, '토들러'],
    [155, '9.5C', 9.5, '9', 9, 25.5, '토들러'],
    [160, '10C', 10, '9.5', 9.5, 26.5, '토들러'],
    [165, '10.5C', 10.5, '10', 10, 27, '리틀 키즈'],
    [170, '11C', 11, '10.5', 10.5, 28, '리틀 키즈'],
    [175, '11.5C', 11.5, '11', 11, 28.5, '리틀 키즈'],
    [180, '12C', 12, '11.5', 11.5, 29.5, '리틀 키즈'],
    [185, '12.5C', 12.5, '12', 12, 30, '리틀 키즈'],
    [190, '13C', 13, '12.5', 12.5, 31, '리틀 키즈'],
    [195, '13.5C', 13.5, '13', 13, 31.5, '리틀 키즈'],
    [200, '1Y', 14, '13.5', 13.5, 32.5, '리틀 키즈'],
    [205, '1.5Y', 14.5, '1', 14, 33, '리틀 키즈'],
    [210, '2Y', 15, '1.5', 14.5, 34, '리틀 키즈'],
    [215, '2.5Y', 15.5, '2', 15, 34.5, '리틀 키즈'],
    [220, '3Y', 16, '2.5', 15.5, 35.5, '리틀 키즈'],
    [225, '3.5Y', 16.5, '3', 16, 36, '빅 키즈'],
    [230, '4Y~4.5Y', 17, '3.5', 16.5, 37, '빅 키즈'],
    [235, '4.5Y~5.5Y', 17.5, '4~4.5', 17, 37.5, '빅 키즈'],
    [240, '5.5Y~6Y', 18, '5', 18, 38.5, '빅 키즈'],
    [245, '6.5Y', 18.5, '5.5', 18.5, 39, '빅 키즈'],
    [250, '7Y', 19, '6', 19, 40, '빅 키즈']
  ];

  var SHOE_TABLE = { men: [], women: [], kids: [] };
  MEN_RAW.forEach(function (r) {
    SHOE_TABLE.men.push({ mm: r[0], jp: r[0] / 10, usKey: r[1], usLabel: fmtNum(r[1]), ukKey: r[2], ukLabel: fmtNum(r[2]), eu: r[3], age: '' });
  });
  WOMEN_RAW.forEach(function (r) {
    SHOE_TABLE.women.push({ mm: r[0], jp: r[0] / 10, usKey: r[1], usLabel: fmtNum(r[1]), ukKey: r[2], ukLabel: fmtNum(r[2]), eu: r[3], age: '' });
  });
  KIDS_RAW.forEach(function (r) {
    SHOE_TABLE.kids.push({ mm: r[0], jp: r[0] / 10, usKey: r[2], usLabel: r[1], ukKey: r[4], ukLabel: r[3], eu: r[5], age: r[6] });
  });

  function shoeGroupLabel(group) {
    for (var i = 0; i < SHOE_GROUPS.length; i++) if (SHOE_GROUPS[i].key === group) return SHOE_GROUPS[i].label;
    return '';
  }
  function shoeUnitObj(unit) {
    for (var i = 0; i < SHOE_UNITS.length; i++) if (SHOE_UNITS[i].id === unit) return SHOE_UNITS[i];
    return SHOE_UNITS[0];
  }
  function shoeRows(group) { return SHOE_TABLE[group] || SHOE_TABLE.men; }
  function shoeRange(group, unit) {
    var rows = shoeRows(group);
    var a = rows[0], z = rows[rows.length - 1];
    if (unit === 'mm') return { min: a.mm, max: z.mm };
    if (unit === 'jp') return { min: a.mm / 10, max: z.mm / 10 };
    if (unit === 'us') return { min: a.usKey, max: z.usKey };
    if (unit === 'uk') return { min: a.ukKey, max: z.ukKey };
    return { min: a.eu, max: z.eu };
  }

  function shoeInputText(unit, input) {
    if (unit === 'mm') return input + ' mm';
    if (unit === 'us') return 'US ' + input;
    if (unit === 'uk') return 'UK ' + input;
    if (unit === 'eu') return 'EU ' + input;
    return 'JP ' + input + ' cm';
  }

  /**
   * 신발 사이즈 변환.
   * @returns { ok:false, error } 또는 { ok:true, group, unit, input, inputText, mm, jp, usKey, usLabel,
   *            ukKey, ukLabel, eu, age, exact, note, lines, range }
   */
  function shoeConvert(group, unit, raw) {
    if (!SHOE_TABLE[group]) group = 'men';
    if (!shoeUnitObj(unit) || shoeUnitObj(unit).id !== unit) unit = 'mm';
    var rows = shoeRows(group);
    var s = String(raw == null ? '' : raw).trim();
    if (s === '') return { ok: false, error: '사이즈를 적어 주세요.', field: 'value' };
    var num = parseNum(s);
    if (num === null) return { ok: false, error: '숫자로 적어 주세요. (예: 270)', field: 'value' };
    var rg = shoeRange(group, unit);
    if (num < rg.min - 1e-9 || num > rg.max + 1e-9) {
      return {
        ok: false, field: 'value',
        error: shoeGroupLabel(group) + ' ' + shoeUnitObj(unit).name + ' 사이즈는 ' + fmtNum(rg.min) + '~' + fmtNum(rg.max) + ' 사이로 적어 주세요.'
      };
    }
    // 비교용 정수 키 (×100)
    var valKey, keyOf;
    if (unit === 'mm') { valKey = Math.round(num * 100); keyOf = function (r) { return r.mm * 100; }; }
    else if (unit === 'jp') { valKey = Math.round(num * 1000); keyOf = function (r) { return r.mm * 100; }; }
    else if (unit === 'us') { valKey = Math.round(num * 100); keyOf = function (r) { return Math.round(r.usKey * 100); }; }
    else if (unit === 'uk') { valKey = Math.round(num * 100); keyOf = function (r) { return Math.round(r.ukKey * 100); }; }
    else { valKey = Math.round(num * 100); keyOf = function (r) { return Math.round(r.eu * 100); }; }

    var best = rows[0], bestD = null;
    for (var i = 0; i < rows.length; i++) {
      var d = Math.abs(keyOf(rows[i]) - valKey);
      if (bestD === null || d <= bestD) { bestD = d; best = rows[i]; }   // 같은 거리면 뒤(큰 사이즈)
    }
    var exact = bestD === 0;
    var input = fmtNum(num);
    var inputText = shoeInputText(unit, input);
    var res = {
      ok: true, group: group, unit: unit, input: input, inputText: inputText,
      mm: best.mm, jp: best.jp, usKey: best.usKey, usLabel: best.usLabel,
      ukKey: best.ukKey, ukLabel: best.ukLabel, eu: best.eu, age: best.age,
      exact: exact,
      inch: fmt1(best.mm / 25.4),
      range: rg
    };
    res.note = exact
      ? '표와 정확히 맞는 사이즈예요. 브랜드·모델마다 실측이 조금씩 달라요.'
      : '입력한 ' + inputText + '에서 가장 가까운 ' + best.mm + ' mm 사이즈예요.';
    res.lines = shoeLines(res);
    return res;
  }

  function shoeLines(res) {
    return [
      { label: '한국 (mm)', value: res.mm + ' mm' },
      { label: '미국 (US)', value: res.usLabel },
      { label: '영국 (UK)', value: res.ukLabel },
      { label: '유럽 (EU)', value: fmtNum(res.eu) },
      { label: '일본 (JP)', value: fmt1(res.jp) + ' cm' },
      { label: '발 길이', value: res.inch + ' in' }
    ];
  }

  /** 신발 사이즈표 전체(그룹 하나) — 화면 표에 씀 */
  function shoeTable(group) {
    return shoeRows(group).map(function (r) {
      return { mm: r.mm, jp: fmt1(r.jp), us: r.usLabel, uk: r.ukLabel, eu: r.eu, age: r.age, inch: fmt1(r.mm / 25.4) };
    });
  }

  /* ══════════════════════════════════════════════════════════════
   * 2) 의류 사이즈
   * ══════════════════════════════════════════════════════════════ */
  var CLOTH_TYPES = [
    { key: 'top', label: '상의', emoji: '👕' },
    { key: 'bottom', label: '하의', emoji: '👖' }
  ];
  /* 일반적인 남성 상의 기준: KR 90~115 ↔ XS~XXL ↔ US=UK 34~44 ↔ EU 44~54 */
  var TOPS = [
    { kr: 90, alpha: 'XS', us: 34, uk: 34, eu: 44 },
    { kr: 95, alpha: 'S', us: 36, uk: 36, eu: 46 },
    { kr: 100, alpha: 'M', us: 38, uk: 38, eu: 48 },
    { kr: 105, alpha: 'L', us: 40, uk: 40, eu: 50 },
    { kr: 110, alpha: 'XL', us: 42, uk: 42, eu: 52 },
    { kr: 115, alpha: 'XXL', us: 44, uk: 44, eu: 54 }
  ];
  /* 일반적인 남성 하의 기준: 허리 인치 26~38 ↔ XS~3XL ↔ US=UK 26~38 ↔ EU 42~54 */
  var BOTTOMS = [
    { inch: 26, alpha: 'XS', us: 26, uk: 26, eu: 42 },
    { inch: 28, alpha: 'S', us: 28, uk: 28, eu: 44 },
    { inch: 30, alpha: 'M', us: 30, uk: 30, eu: 46 },
    { inch: 32, alpha: 'L', us: 32, uk: 32, eu: 48 },
    { inch: 34, alpha: 'XL', us: 34, uk: 34, eu: 50 },
    { inch: 36, alpha: 'XXL', us: 36, uk: 36, eu: 52 },
    { inch: 38, alpha: '3XL', us: 38, uk: 38, eu: 54 }
  ];

  function clothRows(type) { return type === 'bottom' ? BOTTOMS : TOPS; }
  function clothTypeLabel(type) { return type === 'bottom' ? '하의' : '상의'; }
  /** 인치 → 허리 둘레 cm (소수 첫째 자리, half-up): 26→'66.0', 32→'81.3' */
  function clothCmTenths(inch) { return Math.round(inch * 25.4); }   // 0.1cm 단위
  function clothCmText(inch) {
    var t = clothCmTenths(inch);
    return Math.floor(t / 10) + '.' + (t % 10) + ' cm';
  }
  function clothCmNum(inch) { return clothCmTenths(inch) / 10; }

  function clothUnitList(type) {
    if (type === 'bottom') {
      return [
        { id: 'inch', name: '허리 인치', label: '허리 인치 (26~38)', short: '인치' },
        { id: 'cm', name: '허리 둘레', label: '허리 둘레 (66~96.52 cm)', short: 'cm' },
        { id: 'us', name: 'US', label: '미국 (US)', short: 'US' },
        { id: 'uk', name: 'UK', label: '영국 (UK)', short: 'UK' },
        { id: 'eu', name: 'EU', label: '유럽 (EU)', short: 'EU' },
        { id: 'alpha', name: 'S/M/L', label: 'S·M·L·XL', short: 'S/M/L' }
      ];
    }
    return [
      { id: 'kr', name: '한국 호칭', label: '한국 호칭 (90~115)', short: 'KR' },
      { id: 'us', name: 'US', label: '미국 (US)', short: 'US' },
      { id: 'uk', name: 'UK', label: '영국 (UK)', short: 'UK' },
      { id: 'eu', name: 'EU', label: '유럽 (EU)', short: 'EU' },
      { id: 'alpha', name: 'S/M/L', label: 'S·M·L·XL', short: 'S/M/L' }
    ];
  }
  function clothAlphaList(type) {
    return type === 'bottom' ? ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] : ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  }
  function clothRange(type, unit) {
    if (type === 'bottom') {
      if (unit === 'inch' || unit === 'us' || unit === 'uk') return { min: 26, max: 38 };
      if (unit === 'cm') return { min: 66, max: 96.52 };
      if (unit === 'eu') return { min: 42, max: 54 };
    } else {
      if (unit === 'kr') return { min: 90, max: 115 };
      if (unit === 'us' || unit === 'uk') return { min: 34, max: 44 };
      if (unit === 'eu') return { min: 44, max: 54 };
    }
    return null;
  }
  function clothInputText(type, unit, input) {
    if (unit === 'kr') return 'KR ' + input;
    if (unit === 'us') return 'US ' + input;
    if (unit === 'uk') return 'UK ' + input;
    if (unit === 'eu') return 'EU ' + input;
    if (unit === 'inch') return '허리 ' + input + '인치';
    if (unit === 'cm') return '허리 ' + input + ' cm';
    return String(input);   // alpha
  }

  /**
   * 의류 사이즈 변환.
   * @returns { ok:false, error } 또는 { ok:true, type, unit, input, inputText, kr, alpha, us, uk, eu,
   *            inch, cmText, cmNum, exact, note, lines }
   */
  function clothConvert(type, unit, raw) {
    if (type !== 'bottom') type = 'top';
    var units = clothUnitList(type);
    var valid = false;
    for (var k = 0; k < units.length; k++) if (units[k].id === unit) valid = true;
    if (!valid) unit = (type === 'bottom' ? 'inch' : 'kr');
    var rows = clothRows(type);
    var s = String(raw == null ? '' : raw).trim();

    if (unit === 'alpha') {
      var a = s.toUpperCase();
      var hit = null;
      for (var i = 0; i < rows.length; i++) if (rows[i].alpha === a) hit = rows[i];
      if (!hit) return { ok: false, field: 'value', error: clothTypeLabel(type) + '는 ' + clothAlphaList(type).join(', ') + ' 중에서 골라 주세요.' };
      return clothResult(type, unit, hit.alpha, hit.alpha, true, rows.indexOf(hit), 0);
    }

    if (s === '') return { ok: false, field: 'value', error: '사이즈를 적어 주세요.' };
    var num = parseNum(s);
    if (num === null) return { ok: false, field: 'value', error: '숫자로 적어 주세요. (예: 100)' };
    var rg = clothRange(type, unit);
    var unitName = '';
    for (var u = 0; u < units.length; u++) if (units[u].id === unit) unitName = units[u].name;
    if (rg && (num < rg.min - 1e-9 || num > rg.max + 1e-9)) {
      return { ok: false, field: 'value', error: clothTypeLabel(type) + ' ' + unitName + ' 사이즈는 ' + fmtNum(rg.min) + '~' + fmtNum(rg.max) + ' 사이로 적어 주세요.' };
    }

    var valKey, keyOf;
    if (unit === 'cm') {
      valKey = Math.round(num * 100);
      keyOf = function (r) { return Math.round(r.inch * 254); };   // cm × 100
    } else if (unit === 'kr') { valKey = Math.round(num * 100); keyOf = function (r) { return r.kr * 100; }; }
    else if (unit === 'inch') { valKey = Math.round(num * 100); keyOf = function (r) { return r.inch * 100; }; }
    else if (unit === 'us') { valKey = Math.round(num * 100); keyOf = function (r) { return r.us * 100; }; }
    else if (unit === 'uk') { valKey = Math.round(num * 100); keyOf = function (r) { return r.uk * 100; }; }
    else { valKey = Math.round(num * 100); keyOf = function (r) { return r.eu * 100; }; }

    var best = rows[0], bestI = 0, bestD = null;
    for (var j = 0; j < rows.length; j++) {
      var d = Math.abs(keyOf(rows[j]) - valKey);
      if (bestD === null || d <= bestD) { bestD = d; best = rows[j]; bestI = j; }
    }
    return clothResult(type, unit, fmtNum(num), fmtNum(num), bestD === 0, bestI, bestD);
  }

  function clothResult(type, unit, input, inputTextRaw, exact, rowIndex, diff) {
    var rows = clothRows(type);
    var row = rows[rowIndex];
    var inputText = clothInputText(type, unit, input);
    var res = {
      ok: true, type: type, unit: unit, input: input, inputText: inputText,
      kr: row.kr || null, alpha: row.alpha, us: row.us, uk: row.uk, eu: row.eu,
      inch: row.inch || null,
      exact: exact
    };
    if (type === 'bottom') {
      res.cmNum = clothCmNum(row.inch);
      res.cmText = clothCmText(row.inch);
    }
    var nearText = type === 'bottom' ? (row.inch + '인치') : ('KR ' + row.kr);
    res.note = exact
      ? '표와 정확히 맞는 사이즈예요. 브랜드·핏에 따라 실측은 5~10cm 다를 수 있어요.'
      : '입력한 ' + inputText + '에서 가장 가까운 ' + nearText + ' 사이즈예요.';
    res.lines = clothLines(res);
    return res;
  }

  function clothLines(res) {
    var out = [];
    if (res.type === 'bottom') {
      out.push({ label: '허리 인치', value: res.inch + '인치' });
      out.push({ label: '허리 둘레', value: res.cmText });
    } else {
      out.push({ label: '한국 호칭', value: String(res.kr) });
    }
    out.push({ label: 'S/M/L', value: res.alpha });
    out.push({ label: '미국 (US)', value: String(res.us) });
    out.push({ label: '영국 (UK)', value: String(res.uk) });
    out.push({ label: '유럽 (EU)', value: String(res.eu) });
    return out;
  }

  /** 의류 사이즈표 전체(상의/하의) — 화면 표에 씀 */
  function clothTable(type) {
    return clothRows(type).map(function (r) {
      if (type === 'bottom') return { inch: r.inch, cm: clothCmText(r.inch), alpha: r.alpha, us: r.us, uk: r.uk, eu: r.eu };
      return { kr: r.kr, alpha: r.alpha, us: r.us, uk: r.uk, eu: r.eu };
    });
  }

  /* ══════════════════════════════════════════════════════════════
   * 3) 생활·직구 단위 변환기
   * ══════════════════════════════════════════════════════════════ */
  var UNIT_CATS = [
    {
      key: 'length', label: '길이', emoji: '📏', min: 0, max: 1000000,
      factorLabel: '기준 0.0001cm 정수 배율',
      units: [
        { id: 'cm', name: '센티미터', short: 'cm', f: 10000n, partner: 'in' },
        { id: 'm', name: '미터', short: 'm', f: 1000000n, partner: 'ft' },
        { id: 'in', name: '인치', short: 'in', f: 25400n, partner: 'cm' },
        { id: 'ft', name: '피트', short: 'ft', f: 304800n, partner: 'm' }
      ]
    },
    {
      key: 'weight', label: '무게', emoji: '⚖️', min: 0, max: 1000000,
      factorLabel: '기준 1e-9g 정수 배율',
      units: [
        { id: 'g', name: '그램', short: 'g', f: 1000000000n, partner: 'oz' },
        { id: 'kg', name: '킬로그램', short: 'kg', f: 1000000000000n, partner: 'lb' },
        { id: 'oz', name: '온스', short: 'oz', f: 28349523125n, partner: 'g' },
        { id: 'lb', name: '파운드', short: 'lb', f: 453592370000n, partner: 'kg' }
      ]
    },
    {
      key: 'temp', label: '온도', emoji: '🌡️', min: -100, max: 1000,
      factorLabel: '°F = °C × 9 ÷ 5 + 32',
      units: [
        { id: 'c', name: '섭씨', short: '°C', f: null, partner: 'f' },
        { id: 'f', name: '화씨', short: '°F', f: null, partner: 'c' }
      ]
    },
    {
      key: 'volume', label: '액체', emoji: '🥤', min: 0, max: 1000000,
      factorLabel: '기준 1e-13L 정수 배율',
      units: [
        { id: 'ml', name: '밀리리터', short: 'ml', f: 10000000000n, partner: 'floz' },
        { id: 'l', name: '리터', short: 'L', f: 10000000000000n, partner: 'cup' },
        { id: 'floz', name: 'US fl oz', short: 'fl oz', f: 295735295625n, partner: 'ml' },
        { id: 'cup', name: 'US cup', short: 'cup', f: 2365882365000n, partner: 'l' }
      ]
    }
  ];

  var UNIT_QUICK = {
    length: [{ label: '1 in', value: '1', unit: 'in' }, { label: '30 cm', value: '30', unit: 'cm' },
             { label: '1 ft', value: '1', unit: 'ft' }, { label: '1 m', value: '1', unit: 'm' }],
    weight: [{ label: '1 oz', value: '1', unit: 'oz' }, { label: '100 g', value: '100', unit: 'g' },
             { label: '1 lb', value: '1', unit: 'lb' }, { label: '1 kg', value: '1', unit: 'kg' }],
    temp: [{ label: '0 °C', value: '0', unit: 'c' }, { label: '100 °C', value: '100', unit: 'c' },
           { label: '32 °F', value: '32', unit: 'f' }, { label: '-40 °C', value: '-40', unit: 'c' }],
    volume: [{ label: '1 fl oz', value: '1', unit: 'floz' }, { label: '1 cup', value: '1', unit: 'cup' },
             { label: '500 ml', value: '500', unit: 'ml' }, { label: '1 L', value: '1', unit: 'l' }]
  };

  function findUnitCat(catKey) {
    for (var i = 0; i < UNIT_CATS.length; i++) if (UNIT_CATS[i].key === catKey) return UNIT_CATS[i];
    return null;
  }
  function findUnit(catKey, unitId) {
    var cat = findUnitCat(catKey);
    if (!cat) return null;
    for (var i = 0; i < cat.units.length; i++) if (cat.units[i].id === unitId) return cat.units[i];
    return null;
  }
  /** 화면용 카탈로그(정확 배율 BigInt 제외 — JSON 직렬화 가능) */
  function unitCatalog() {
    return UNIT_CATS.map(function (c) {
      return {
        key: c.key, label: c.label, emoji: c.emoji, min: c.min, max: c.max,
        units: c.units.map(function (u) { return { id: u.id, name: u.name, short: u.short, partner: u.partner }; }),
        quick: UNIT_QUICK[c.key].map(function (q) { return { label: q.label, value: q.value, unit: q.unit }; })
      };
    });
  }

  /** 정확 정수 변환: 결과 ×1000 (BigInt). 실패 시 null */
  function unitScaled(cat, fromU, toU, valueStr) {
    var p = parseDecimal(valueStr);
    if (!p) return null;
    if (cat.key === 'temp') {
      // 입력을 1/1000 도 단위로
      var x = roundDiv(p.digits * 1000n, p.den);
      if (p.neg) x = -x;
      if (fromU.id === toU.id) return x;
      if (fromU.id === 'c') {
        // °F = °C*9/5 + 32
        return roundDiv(x * 9n + 160000n, 5n);
      }
      // °C = (°F − 32) × 5 ÷ 9
      return roundDiv((x - 32000n) * 5n, 9n);
    }
    var num = p.digits * fromU.f * 1000n;
    var den = p.den * toU.f;
    var q = roundDiv(num, den);
    return p.neg ? -q : q;
  }

  /**
   * 단위 변환.
   * @returns { ok:false, error } 또는 { ok:true, cat, from, to, input, inText, scaled, value,
   *            fromShort, toShort, all:[{id,name,short,text}], formula, meta }
   */
  function unitConvert(catKey, fromId, toId, raw) {
    var cat = findUnitCat(catKey);
    if (!cat) return { ok: false, error: '알 수 없는 단위예요.' };
    var fromU = findUnit(catKey, fromId) || cat.units[0];
    var toU = findUnit(catKey, toId) || cat.units[0];
    fromId = fromU.id; toId = toU.id;
    var s = String(raw == null ? '' : raw).trim();
    if (s === '') return { ok: false, field: 'value', error: '값을 적어 주세요.' };
    var num = parseNum(s);
    if (num === null) return { ok: false, field: 'value', error: '숫자로 적어 주세요.' };
    if (num < cat.min - 1e-9 || num > cat.max + 1e-9) {
      var unitTxt = cat.key === 'temp' ? '온도' : cat.label;
      return { ok: false, field: 'value', error: unitTxt + '는 ' + fmtNum(cat.min) + '~' + fmtInt(cat.max) + ' 사이로 적어 주세요.' };
    }
    var scaled = unitScaled(cat, fromU, toU, s);
    var inScaled = parseScaled(s, 3);
    var all = cat.units.map(function (u) {
      var v = unitScaled(cat, fromU, u, s);
      return { id: u.id, name: u.name, short: u.short, text: fmtScaled(v), scaled: v.toString() };
    });
    var formula;
    if (cat.key === 'temp') {
      formula = '°F = °C × 9 ÷ 5 + 32 · °C = (°F − 32) × 5 ÷ 9';
    } else {
      var back = unitScaled(cat, toU, fromU, '1');
      formula = '1 ' + toU.short + ' = ' + fmtScaled(back) + ' ' + fromU.short;
    }
    return {
      ok: true, cat: catKey, from: fromId, to: toId,
      input: fmtNum(num), inText: fmtScaled(inScaled),
      scaled: scaled.toString(), value: fmtScaled(scaled),
      fromShort: fromU.short, toShort: toU.short,
      all: all, formula: formula,
      meta: fmtScaled(inScaled) + ' ' + fromU.short + ' → ' + fmtScaled(scaled) + ' ' + toU.short
    };
  }

  /** 단위 이름·기호 조회 */
  function unitName(catKey, unitId) {
    var u = findUnit(catKey, unitId);
    return u ? u.name : '';
  }
  function unitShort(catKey, unitId) {
    var u = findUnit(catKey, unitId);
    return u ? u.short : '';
  }
  function catLabel(catKey) {
    var c = findUnitCat(catKey);
    return c ? c.label : '';
  }
  function unitPartner(catKey, unitId) {
    var u = findUnit(catKey, unitId);
    return u ? u.partner : '';
  }

  /* ══════════════════════════════════════════════════════════════
   * 4) 해외직구 관부가세 간이 체크
   * ══════════════════════════════════════════════════════════════ */
  var DUTY_MODES = [
    { key: 'us', label: '미국 목록통관', limit: 200, emoji: '🇺🇸' },
    { key: 'other', label: '일반통관·기타 국가', limit: 150, emoji: '🌍' }
  ];
  var DUTY_ITEMS = [
    { id: 'clothing', name: '의류·신발·양말·스포츠의류', rate: 13 },
    { id: 'general', name: '가방·지갑·시계·화장품·영양제·완구', rate: 8 },
    { id: 'daily', name: '샴푸·헤어·유모차·라면·비스킷', rate: 5 },
    { id: 'digital', name: '노트북·태블릿·스마트폰·이어폰·책', rate: 0 },
    { id: 'custom', name: '직접 입력', rate: null }
  ];
  var DUTY_VAT_RATE = 10;
  var DUTY_DEFAULT_RATE = 1400;      // 원/USD — 참고용 기본값(사용자 입력 가능)
  var DUTY_MIN_WON = 10000;          // 이보다 적으면 실제로는 징수되지 않을 수 있음
  var DUTY_MAX_AMOUNT = 1000000;     // 입력 통화 기준 상한

  function dutyModeObj(key) {
    for (var i = 0; i < DUTY_MODES.length; i++) if (DUTY_MODES[i].key === key) return DUTY_MODES[i];
    return DUTY_MODES[0];
  }
  function dutyItemObj(id) {
    for (var i = 0; i < DUTY_ITEMS.length; i++) if (DUTY_ITEMS[i].id === id) return DUTY_ITEMS[i];
    return DUTY_ITEMS[0];
  }
  function dutyModeLabel(key) { return dutyModeObj(key).label; }

  /**
   * 관부가세 간이 계산.
   * input: { mode:'us'|'other', currency:'usd'|'krw', amount, shipping, rate, item, customRate }
   * @returns { ok:false, field?, error } 또는 결과 객체
   */
  function dutyCalc(input) {
    var o = input || {};
    var mode = dutyModeObj(o.mode);
    var currency = (String(o.currency) === 'krw') ? 'krw' : 'usd';
    var item = dutyItemObj(o.item);
    var itemId = item.id;

    var amountStr = String(o.amount == null ? '' : o.amount).trim();
    if (amountStr === '') return { ok: false, field: 'amount', error: '금액을 적어 주세요.' };
    var amountNum = parseNum(amountStr);
    if (amountNum === null) return { ok: false, field: 'amount', error: '숫자로 적어 주세요. (예: 250)' };
    if (amountNum <= 0 || amountNum > DUTY_MAX_AMOUNT) {
      return { ok: false, field: 'amount', error: '금액은 0보다 크고 ' + fmtInt(DUTY_MAX_AMOUNT) + ' 이하로 적어 주세요.' };
    }

    var shipStr = String(o.shipping == null ? '' : o.shipping).trim();
    var shipNum = 0;
    if (shipStr !== '') {
      shipNum = parseNum(shipStr);
      if (shipNum === null) return { ok: false, field: 'shipping', error: '국제 배송비는 숫자로 적어 주세요.' };
      if (shipNum < 0 || shipNum > DUTY_MAX_AMOUNT) return { ok: false, field: 'shipping', error: '국제 배송비는 0~' + fmtInt(DUTY_MAX_AMOUNT) + ' 사이로 적어 주세요.' };
    }

    var rateStr = String(o.rate == null ? '' : o.rate).trim();
    if (rateStr === '') return { ok: false, field: 'rate', error: '환율을 적어 주세요.' };
    var rateNum = parseNum(rateStr);
    if (rateNum === null) return { ok: false, field: 'rate', error: '환율은 숫자로 적어 주세요.' };
    if (rateNum < 100 || rateNum > 10000) return { ok: false, field: 'rate', error: '환율은 100~10,000원 사이로 적어 주세요.' };

    var rateBp = item.rate === null ? null : Math.round(item.rate * 100);
    if (itemId === 'custom') {
      var cStr = String(o.customRate == null ? '' : o.customRate).trim();
      if (cStr === '') return { ok: false, field: 'customRate', error: '관세율을 적어 주세요. (0~100%)' };
      var cNum = parseNum(cStr);
      if (cNum === null) return { ok: false, field: 'customRate', error: '관세율은 숫자로 적어 주세요.' };
      if (cNum < 0 || cNum > 100) return { ok: false, field: 'customRate', error: '관세율은 0~100 사이로 적어 주세요.' };
      rateBp = Math.round(cNum * 100);
    }

    var rateHundredths = BigInt(Math.round(rateNum * 100));     // 원/USD × 100
    var amountHundredths = parseScaled(amountStr, 2);            // 입력 통화 × 100
    var shipHundredths = shipStr === '' ? 0n : parseScaled(shipStr, 2);

    var amountUsdCents, shipCents;
    if (currency === 'usd') {
      amountUsdCents = amountHundredths;
      shipCents = shipHundredths;
    } else {
      amountUsdCents = roundDiv(amountHundredths * 100n, rateHundredths);
      shipCents = roundDiv(shipHundredths * 100n, rateHundredths);
    }
    var limit = mode.limit;
    var thresholdCents = BigInt(limit * 100);
    var dutyFree = amountUsdCents <= thresholdCents;

    var remainingCents = dutyFree ? (thresholdCents - amountUsdCents) : 0n;
    var overCents = dutyFree ? 0n : (amountUsdCents - thresholdCents);

    var baseWon = 0n, dutyWon = 0n, vatWon = 0n, totalWon = 0n;
    if (!dutyFree) {
      baseWon = ((amountUsdCents + shipCents) * rateHundredths) / 10000n;      // 원 미만 버림
      dutyWon = (baseWon * BigInt(rateBp)) / 10000n;                            // 관세율(bp) 적용, 버림
      vatWon = (baseWon + dutyWon) / 10n;                                       // 부가세 10%, 버림
      totalWon = dutyWon + vatWon;
    }
    var underMin = totalWon > 0n && totalWon < BigInt(DUTY_MIN_WON);

    var res = {
      ok: true, mode: mode.key, modeLabel: mode.label, limit: limit,
      currency: currency, itemId: itemId, itemName: item.name,
      rateBp: rateBp, ratePct: fmtPct(rateBp),
      rateHundredths: Number(rateHundredths),
      amountUsdCents: Number(amountUsdCents), shipCents: Number(shipCents),
      thresholdCents: Number(thresholdCents),
      dutyFree: dutyFree,
      remainingCents: Number(remainingCents), overCents: Number(overCents),
      baseWon: Number(baseWon), dutyWon: Number(dutyWon), vatWon: Number(vatWon), totalWon: Number(totalWon),
      underMin: underMin
    };
    res.meta = dutyMeta(res);
    res.formula = dutyFormula(res);
    res.lines = dutyLines(res);
    res.note = dutyNote(res);
    return res;
  }

  function dutyMeta(res) {
    var tail = res.dutyFree ? ('한도 $' + res.limit + ' 이하 → 면세') : ('한도 $' + res.limit + ' 초과 → 과세');
    return res.modeLabel + ' · 물품가격 ' + fmtUsdCents(res.amountUsdCents) + ' · ' + tail;
  }
  function dutyFormula(res) {
    if (res.dutyFree) {
      return '물품가격 ' + fmtUsdCents(res.amountUsdCents) + ' ≤ 면세 한도 $' + res.limit + ' — 관세·부가세 0원';
    }
    return '과세가격 = (' + fmtUsdCents(res.amountUsdCents) + ' + 배송 ' + fmtUsdCents(res.shipCents) + ') × ' +
      fmtRateHundredths(res.rateHundredths) + '원 = ' + fmtWon(res.baseWon) +
      ' · 관세 ' + res.ratePct + '% = ' + fmtWon(res.dutyWon) +
      ' · 부가세 10% = ' + fmtWon(res.vatWon);
  }
  function dutyLines(res) {
    var out = [
      { label: '면세 한도', value: '$' + res.limit + ' (' + res.modeLabel + ')' },
      { label: '물품가격', value: fmtUsdCents(res.amountUsdCents) }
    ];
    if (res.dutyFree) {
      out.push({ label: '한도까지 남은 금액', value: fmtUsdCents(res.remainingCents) });
    } else {
      out.push({ label: '한도 초과', value: fmtUsdCents(res.overCents) });
      out.push({ label: '과세가격', value: fmtWon(res.baseWon) });
      out.push({ label: '관세 (' + res.ratePct + '%)', value: fmtWon(res.dutyWon) });
      out.push({ label: '부가세 (10%)', value: fmtWon(res.vatWon) });
      out.push({ label: '총 예상 세액', value: fmtWon(res.totalWon) });
    }
    return out;
  }
  function dutyNote(res) {
    if (res.dutyFree) {
      return '면세 한도 이내예요. 물품가격은 상품 가격 + 현지 세금·현지 배송비 기준이며 국제 배송비는 한도 판정에서 빠져요. 실제 통관·과세는 관세청 고시환율·품목별 세율에 따라 달라집니다.';
    }
    var s = '실제 통관·과세는 관세청 고시환율·품목별 세율에 따라 달라집니다. 미국·EU 원산지는 FTA 협정세율(대부분 0%)이 적용될 수 있고, 같은 판매자·같은 날 산 물품은 합산과세될 수 있어요.';
    if (res.underMin) s += ' 예상 세액이 1만 원 미만이라 실제로는 징수되지 않을 수 있어요.';
    return s;
  }

  /* ══════════════════════════════════════════════════════════════
   * 5) 변환 기록 (localStorage)
   * ══════════════════════════════════════════════════════════════ */
  var RECORD_TYPES = ['shoe', 'cloth', 'unit', 'duty'];
  var TYPE_LABELS = { shoe: '신발', cloth: '의류', unit: '단위', duty: '관부가세' };
  var PAYLOAD_KEYS = {
    shoe: ['group', 'unit', 'value'],
    cloth: ['kind', 'unit', 'value'],
    unit: ['cat', 'from', 'to', 'value'],
    duty: ['mode', 'currency', 'amount', 'shipping', 'rate', 'item', 'customRate']
  };

  function typeLabel(type) { return TYPE_LABELS[type] || type; }

  function defaultState() { return { v: 1, records: [] }; }

  /** 변환 입력(payload) → 기록 문구(제목·입력·결과). 계산 실패 시 { ok:false, error } */
  function recordFields(payload) {
    var p = payload || {};
    var type = p.type;
    if (type === 'shoe') {
      var s = shoeConvert(p.group, p.unit, p.value);
      if (!s.ok) return { ok: false, error: s.error };
      return {
        ok: true, type: 'shoe', title: '신발 · ' + shoeGroupLabel(s.group), input: s.inputText,
        result: s.mm + ' mm · US ' + s.usLabel + ' · UK ' + s.ukLabel + ' · EU ' + fmtNum(s.eu) + ' · JP ' + fmt1(s.jp) + ' cm'
      };
    }
    if (type === 'cloth') {
      var c = clothConvert(p.kind, p.unit, p.value);
      if (!c.ok) return { ok: false, error: c.error };
      var cr;
      if (c.type === 'bottom') {
        cr = c.inch + '인치 · ' + c.alpha + ' · US ' + c.us + ' · UK ' + c.uk + ' · EU ' + c.eu + ' · ' + c.cmText;
      } else {
        cr = 'KR ' + c.kr + ' · ' + c.alpha + ' · US ' + c.us + ' · UK ' + c.uk + ' · EU ' + c.eu;
      }
      return { ok: true, type: 'cloth', title: '의류 · ' + clothTypeLabel(c.type), input: c.inputText, result: cr };
    }
    if (type === 'unit') {
      var u = unitConvert(p.cat, p.from, p.to, p.value);
      if (!u.ok) return { ok: false, error: u.error };
      return { ok: true, type: 'unit', title: '단위 · ' + catLabel(u.cat), input: u.inText + ' ' + u.fromShort, result: u.value + ' ' + u.toShort };
    }
    if (type === 'duty') {
      var d = dutyCalc(p);
      if (!d.ok) return { ok: false, error: d.error };
      var inp = fmtUsdCents(d.amountUsdCents) + ' + 배송 ' + fmtUsdCents(d.shipCents) + ' · 환율 ' + fmtRateHundredths(d.rateHundredths) + '원 · 관세 ' + d.ratePct + '%';
      var out = d.dutyFree
        ? ('면세 (한도 $' + d.limit + ' 이하)')
        : ('관세 ' + fmtWon(d.dutyWon) + ' + 부가세 ' + fmtWon(d.vatWon) + ' = ' + fmtWon(d.totalWon));
      return { ok: true, type: 'duty', title: '관부가세 · ' + d.modeLabel, input: inp, result: out };
    }
    return { ok: false, error: '알 수 없는 변환 종류예요.' };
  }

  function sanitizePayload(type, p) {
    if (!p || typeof p !== 'object') return null;
    var keys = PAYLOAD_KEYS[type];
    if (!keys) return null;
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (p[k] === undefined || p[k] === null) { out[k] = ''; continue; }
      out[k] = String(p[k]).slice(0, 60);
    }
    return out;
  }

  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    if (!isValidKey(r.date)) return null;
    if (RECORD_TYPES.indexOf(r.type) < 0) return null;
    var title = cleanStr(r.title).slice(0, 40);
    var input = cleanStr(r.input).slice(0, 90);
    var result = cleanStr(r.result).slice(0, 120);
    if (!title || !result) return null;
    var createdAt = Number(r.createdAt);
    if (!isFinite(createdAt) || createdAt < 0) createdAt = 0;
    var updatedAt = Number(r.updatedAt);
    if (!isFinite(updatedAt) || updatedAt < 0) updatedAt = createdAt;
    var id = cleanStr(r.id).slice(0, 40);
    if (!id) id = 'r' + Math.floor(createdAt);
    return {
      id: id, date: r.date, type: r.type, title: title, input: input, result: result,
      payload: sanitizePayload(r.type, r.payload), createdAt: createdAt, updatedAt: updatedAt
    };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.records)) return defaultState();
    var out = [];
    var seen = {};
    for (var i = 0; i < raw.records.length && out.length < MAX_RECORDS; i++) {
      var rec = sanitizeRecord(raw.records[i]);
      if (!rec) continue;
      if (seen[rec.id]) {
        var base = rec.id, n = 1;
        while (seen[rec.id]) { rec.id = base + '-' + (++n); }
      }
      seen[rec.id] = 1;
      out.push(rec);
    }
    return { v: 1, records: out };
  }

  function genId(records, now) {
    var base = 'r' + Number(now).toString(36);
    var id = base, n = 1;
    while (findRecord(records, id)) { id = base + '-' + (++n); }
    return id;
  }
  function findRecord(records, id) {
    var recs = records || [];
    for (var i = 0; i < recs.length; i++) if (recs[i].id === id) return recs[i];
    return null;
  }
  /** 새 기록을 맨 앞에 추가한 새 배열 반환(최대 2,000건) */
  function addRecord(records, rec) {
    var recs = (records || []).filter(function (r) { return r.id !== rec.id; });
    return [rec].concat(recs).slice(0, MAX_RECORDS);
  }
  function deleteRecord(records, id) {
    return (records || []).filter(function (r) { return r.id !== id; });
  }

  /**
   * 변환 입력으로 기록 하나를 만든다.
   * @param payload {type:'shoe'|'cloth'|'unit'|'duty', ...입력값}
   * @param dateKey 'YYYY-MM-DD' (보통 오늘, KST)
   * @param now ms 타임스탬프
   * @param idStr 기록 id (없으면 genId)
   */
  function buildRecord(payload, dateKey, now, idStr, existing) {
    if (!isValidKey(dateKey)) return { ok: false, error: '날짜 형식이 올바르지 않아요.' };
    var f = recordFields(payload);
    if (!f.ok) return { ok: false, error: f.error };
    var rec = {
      id: idStr || genId(existing || [], now || 0),
      date: dateKey, type: f.type, title: f.title, input: f.input, result: f.result,
      payload: sanitizePayload(f.type, payload),
      createdAt: Number(now) || 0, updatedAt: Number(now) || 0
    };
    return { ok: true, record: rec };
  }

  /* 정렬: 최신이 위(날짜↓ · createdAt↓ · id↓) */
  function sortRecordsDesc(records) {
    return (records || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      if ((a.createdAt || 0) !== (b.createdAt || 0)) return (b.createdAt || 0) - (a.createdAt || 0);
      if (String(a.id) === String(b.id)) return 0;
      return String(a.id) < String(b.id) ? 1 : -1;
    });
  }
  /* CSV용: 오래된 날짜가 위(날짜↑ · createdAt↑ · id↑) */
  function sortRecordsAsc(records) {
    return (records || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if ((a.createdAt || 0) !== (b.createdAt || 0)) return (a.createdAt || 0) - (b.createdAt || 0);
      if (String(a.id) === String(b.id)) return 0;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
  }

  /** 오늘·최근 7일·최근 30일 통계 + 최신 기록 */
  function statsFor(records, todayKey) {
    var recs = Array.isArray(records) ? records : [];
    var from7 = addDays(todayKey, -6);
    var from30 = addDays(todayKey, -29);
    var todayCount = 0, weekCount = 0, monthCount = 0;
    var d7 = {}, d30 = {};
    var latest = null;
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i];
      if (r.date === todayKey) todayCount++;
      if (r.date >= from7 && r.date <= todayKey) { weekCount++; d7[r.date] = 1; }
      if (r.date >= from30 && r.date <= todayKey) { monthCount++; d30[r.date] = 1; }
      if (!latest || (r.createdAt || 0) > (latest.createdAt || 0) ||
          ((r.createdAt || 0) === (latest.createdAt || 0) && String(r.id) > String(latest.id))) latest = r;
    }
    return {
      todayKey: todayKey, from7: from7, from30: from30,
      todayCount: todayCount, weekCount: weekCount, monthCount: monthCount,
      totalCount: recs.length,
      activeDays7: Object.keys(d7).length, activeDays30: Object.keys(d30).length,
      latest: latest
    };
  }

  /** 요약 복사 문구 */
  function summaryText(records, todayKey) {
    var recs = Array.isArray(records) ? records : [];
    var s = statsFor(recs, todayKey);
    var out = [
      '📋 사이즈 변환기 기록 (총 ' + s.totalCount + '건)',
      '· 오늘 ' + s.todayCount + '건 · 최근 7일 ' + s.weekCount + '건 · 최근 30일 ' + s.monthCount + '건'
    ];
    if (!recs.length) {
      out.push('· 아직 저장한 변환 기록이 없어요.');
      return out.join('\n');
    }
    out.push('· 최근 기록');
    sortRecordsDesc(recs).slice(0, 5).forEach(function (r, i) {
      out.push('  ' + (i + 1) + '. ' + r.date + ' ' + r.title + ' — ' + (r.input || '-') + ' → ' + r.result);
    });
    if (recs.length > 5) out.push('  … 외 ' + (recs.length - 5) + '건');
    return out.join('\n');
  }

  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\r\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }

  function toCsv(records) {
    var rows = sortRecordsAsc(records || []);
    var out = ['날짜,유형,제목,입력,결과'];
    rows.forEach(function (r) {
      out.push([r.date, TYPE_LABELS[r.type] || r.type, csvCell(r.title), csvCell(r.input), csvCell(r.result)].join(','));
    });
    return '\uFEFF' + out.join('\r\n') + '\r\n';
  }

  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: APP_SLUG, v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === APP_SLUG && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (Array.isArray(obj.records)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    APP_SLUG: APP_SLUG,
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    MAX_RECORDS: MAX_RECORDS,

    SHOE_GROUPS: SHOE_GROUPS, SHOE_UNITS: SHOE_UNITS, SHOE_TABLE: SHOE_TABLE,
    CLOTH_TYPES: CLOTH_TYPES, TOPS: TOPS, BOTTOMS: BOTTOMS,
    UNIT_CATS: UNIT_CATS, UNIT_QUICK: UNIT_QUICK,
    DUTY_MODES: DUTY_MODES, DUTY_ITEMS: DUTY_ITEMS,
    DUTY_VAT_RATE: DUTY_VAT_RATE, DUTY_DEFAULT_RATE: DUTY_DEFAULT_RATE,
    DUTY_MIN_WON: DUTY_MIN_WON, DUTY_MAX_AMOUNT: DUTY_MAX_AMOUNT,
    RECORD_TYPES: RECORD_TYPES, TYPE_LABELS: TYPE_LABELS,

    pad2: pad2, kstKey: kstKey, kstTime: kstTime, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    fmtDateHuman: fmtDateHuman, fmtDateCompact: fmtDateCompact,
    cleanStr: cleanStr, hasVal: hasVal, parseNum: parseNum, parseDecimal: parseDecimal, parseScaled: parseScaled,
    fmtInt: fmtInt, fmt1: fmt1, fmtNum: fmtNum, fmtScaled: fmtScaled,
    fmtUsdCents: fmtUsdCents, fmtRateHundredths: fmtRateHundredths, fmtWon: fmtWon, fmtPct: fmtPct,

    shoeGroupLabel: shoeGroupLabel, shoeUnitObj: shoeUnitObj, shoeRows: shoeRows, shoeRange: shoeRange,
    shoeConvert: shoeConvert, shoeLines: shoeLines, shoeTable: shoeTable, shoeInputText: shoeInputText,

    clothTypeLabel: clothTypeLabel, clothUnitList: clothUnitList, clothAlphaList: clothAlphaList,
    clothRange: clothRange, clothCmTenths: clothCmTenths, clothCmText: clothCmText, clothCmNum: clothCmNum,
    clothConvert: clothConvert, clothLines: clothLines, clothTable: clothTable, clothInputText: clothInputText,

    findUnitCat: findUnitCat, findUnit: findUnit, unitCatalog: unitCatalog,
    unitConvert: unitConvert, unitName: unitName, unitShort: unitShort, catLabel: catLabel, unitPartner: unitPartner,

    dutyModeObj: dutyModeObj, dutyItemObj: dutyItemObj, dutyModeLabel: dutyModeLabel,
    dutyCalc: dutyCalc, dutyMeta: dutyMeta, dutyFormula: dutyFormula, dutyLines: dutyLines, dutyNote: dutyNote,

    typeLabel: typeLabel, defaultState: defaultState, recordFields: recordFields,
    sanitizeRecord: sanitizeRecord, sanitizeState: sanitizeState, genId: genId, findRecord: findRecord,
    addRecord: addRecord, deleteRecord: deleteRecord, buildRecord: buildRecord,
    sortRecordsDesc: sortRecordsDesc, sortRecordsAsc: sortRecordsAsc,
    statsFor: statsFor, summaryText: summaryText, csvCell: csvCell, toCsv: toCsv,
    toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SizeConverter = api;
})(typeof window !== 'undefined' ? window : globalThis);
