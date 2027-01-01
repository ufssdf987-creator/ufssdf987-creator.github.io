/*!
 * calc.js — 만 나이·날짜 차이·영업일·D-Day 계산기 (109호 /date-age-calc/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.DateAgeCalc 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(datetime.date·직접 구현)으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 만 나이 (2023. 6. 28. 시행 ‘만 나이 통일법’ — 행정·계약·일상의 법적 나이)
 *      만 나이 = 기준 연도 − 출생 연도 − (기준일이 그 해 생일보다 앞서면 1)
 *      연 나이 = 기준 연도 − 출생 연도,  세는 나이 = 기준 연도 − 출생 연도 + 1 (참고용)
 *      윤년 2월 29일생: 평년에는 2월 28일을 그 해 생일로 본다.
 *      띠: 양력 출생 연도 기준, (연도 − 4) mod 12 → 쥐(0)·소·호랑이·토끼·용·뱀·말·양·원숭이·닭·개·돼지(11).
 *  · 날짜 차이
 *      시작일 포함이면 종료일 다음 날까지(첫날 = 1일) 센다. 총 일수 = diffDays(시작, 종료) + (포함 ? 1 : 0)
 *      주+일 = 총 일수 ÷ 7,  개월+일·연+개월+일 = 달력 기준(1월 31일 + 1개월 = 2월 말일, 윤년 29일·평년 28일).
 *  · 영업일
 *      주말(토·일)과 2026~2027년 대한민국 법정공휴일·대체공휴일을 뺀 날만 영업일로 센다.
 *      공휴일 표: 「관공서의 공휴일에 관한 규정」(2026. 4. 30. 개정, 2026. 5. 1. 시행 — 노동절·제헌절 공휴일 추가)
 *      과 2026·2027년 월력요항(우주항공청) 기준. 2026-06-03 제9회 전국동시지방선거일(법정 선거일) 포함.
 *      임시공휴일과 2027년 선거일은 확정·지정 전이라 넣지 않았다. 신정·현충일은 대체공휴일이 없다.
 *      계산 범위는 기준일·결과 날짜 모두 2026-01-01 ~ 2027-12-31 (그 밖은 오류).
 *  · D-Day 보관함 (localStorage, 키 dateAgeCalc.v1)
 *      { v: 1, ddays: [{ id, name, date, createdAt, updatedAt }] } — 최대 200개
 *      D-Day 문구: 날짜가 오늘보다 뒤면 D-N, 오늘이면 D-DAY, 지났으면 D+N.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'date-age-calc';
  var DATA_DATE = '2026-12-31';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var MAX_DDAYS = 200;
  var MIN_YEAR = 1900;
  var MAX_YEAR = 2100;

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

  /** 'YYYY-MM-DD' → UTC 정오 Date (잘못된 날짜면 null) */
  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1000 || y > 9999) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function isValidKey(key) { return parseKey(key) !== null; }

  function keyOf(dt) {
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }
  function addDays(key, n) {
    var dt = parseKey(key);
    if (!dt) return '';
    dt.setUTCDate(dt.getUTCDate() + Number(n));
    return keyOf(dt);
  }
  /** b − a (일) */
  function diffDays(a, b) {
    var da = parseKey(a), db = parseKey(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }
  function weekdayIndex(key) {
    var dt = parseKey(key);
    return dt ? dt.getUTCDay() : -1;
  }
  function weekdayOf(key) {
    var i = weekdayIndex(key);
    return i >= 0 ? WEEKDAYS[i] : '';
  }
  function isLeapYear(y) {
    y = Number(y);
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }
  function daysInMonth(y, m) {
    m = Number(m);
    if (m === 2) return isLeapYear(y) ? 29 : 28;
    if (m === 4 || m === 6 || m === 9 || m === 11) return 30;
    if (m >= 1 && m <= 12) return 31;
    return 0;
  }
  /** 달력 기준 n개월 뒤(앞) — 그 달에 같은 일이 없으면 말일로 맞춤 */
  function addMonthsClamped(key, n) {
    var dt = parseKey(key);
    if (!dt || !isFinite(Number(n))) return '';
    var total = dt.getUTCFullYear() * 12 + dt.getUTCMonth() + Number(n);
    var y = Math.floor(total / 12);
    var m = total - y * 12 + 1;
    var d = Math.min(dt.getUTCDate(), daysInMonth(y, m));
    if (y < 1000 || y > 9999) return '';
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  function addYearsClamped(key, n) { return addMonthsClamped(key, Number(n) * 12); }

  function fmtDateHuman(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }
  function fmtDateLong(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return dt.getUTCFullYear() + '년 ' + (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }
  function fmtDateShort(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate();
  }

  function cleanStr(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }
  function hasVal(v) { return v !== null && v !== undefined && String(v).trim() !== ''; }

  /** 받침 유무에 따라 '을' / '를' */
  function josaEul(word) {
    var s = String(word == null ? '' : word);
    if (!s) return '을';
    var c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '을';
    return ((c - 0xAC00) % 28) !== 0 ? '을' : '를';
  }

  function groupDigits(s) {
    return String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtInt(n) {
    var x = Math.round(Number(n));
    if (!isFinite(x)) return '0';
    return (x < 0 ? '-' : '') + groupDigits(String(Math.abs(x)));
  }

  /** 날짜 입력 하나를 검사한다. */
  function checkDate(key, label) {
    if (!hasVal(key)) return { ok: false, error: label + josaEul(label) + ' 입력해 주세요.' };
    var dt = parseKey(key);
    if (!dt) return { ok: false, error: label + josaEul(label) + ' 올바른 날짜(YYYY-MM-DD)로 골라 주세요.' };
    var y = dt.getUTCFullYear();
    if (y < MIN_YEAR || y > MAX_YEAR) return { ok: false, error: label + '은 1900~2100년 사이로 골라 주세요.' };
    return { ok: true };
  }

  /* ══════════════════════════════════════════════════════════════
   * 1) 만 나이 · 연 나이 · 세는 나이 · 띠 · 다음 생일
   * ══════════════════════════════════════════════════════════════ */
  var ZODIAC = [
    { name: '쥐', emoji: '🐭' }, { name: '소', emoji: '🐮' }, { name: '호랑이', emoji: '🐯' }, { name: '토끼', emoji: '🐰' },
    { name: '용', emoji: '🐲' }, { name: '뱀', emoji: '🐍' }, { name: '말', emoji: '🐴' }, { name: '양', emoji: '🐑' },
    { name: '원숭이', emoji: '🐵' }, { name: '닭', emoji: '🐔' }, { name: '개', emoji: '🐶' }, { name: '돼지', emoji: '🐷' }
  ];

  function zodiacIndex(year) {
    return (((Number(year) - 4) % 12) + 12) % 12;
  }
  function zodiacOf(year) {
    var i = zodiacIndex(year);
    var z = ZODIAC[i];
    return { index: i, name: z.name, label: z.name + '띠', emoji: z.emoji };
  }
  /** 그 해의 생일 날짜 — 윤년 2월 29일생은 평년에 2월 28일 */
  function birthdayKeyInYear(year, month, day) {
    if (month === 2 && day === 29 && !isLeapYear(year)) return year + '-02-28';
    return year + '-' + pad2(month) + '-' + pad2(day);
  }

  function ageCalc(birthKey, baseKey) {
    var b = checkDate(birthKey, '생년월일');
    if (!b.ok) return { ok: false, field: 'birth', error: b.error };
    var c = checkDate(baseKey, '기준일');
    if (!c.ok) return { ok: false, field: 'base', error: c.error };
    if (birthKey > baseKey) return { ok: false, field: 'birth', error: '생년월일이 기준일보다 늦을 수 없어요.' };

    var bd = parseKey(birthKey), cd = parseKey(baseKey);
    var by = bd.getUTCFullYear(), bm = bd.getUTCMonth() + 1, bday = bd.getUTCDate();
    var cy = cd.getUTCFullYear();
    var thisYearBirthday = birthdayKeyInYear(cy, bm, bday);
    var isBirthdayToday = baseKey === thisYearBirthday;
    var passed = baseKey >= thisYearBirthday;

    var age = cy - by - (passed ? 0 : 1);
    var yearAge = cy - by;
    var koreanAge = cy - by + 1;
    var z = zodiacOf(by);

    var nextBirthday, daysToNextBirthday;
    if (isBirthdayToday) {
      nextBirthday = birthdayKeyInYear(cy + 1, bm, bday);
      daysToNextBirthday = diffDays(baseKey, nextBirthday);
    } else if (baseKey < thisYearBirthday) {
      nextBirthday = thisYearBirthday;
      daysToNextBirthday = diffDays(baseKey, nextBirthday);
    } else {
      nextBirthday = birthdayKeyInYear(cy + 1, bm, bday);
      daysToNextBirthday = diffDays(baseKey, nextBirthday);
    }
    var birthdayDdayText = isBirthdayToday ? '오늘 생일 🎂' : ('D-' + daysToNextBirthday);
    var daysLived = diffDays(birthKey, baseKey);
    var dayOrdinal = daysLived + 1;

    var lines = [
      { label: '만 나이', value: age + '세' },
      { label: '연 나이', value: yearAge + '세' },
      { label: '세는 나이', value: koreanAge + '세' },
      { label: '띠', value: z.label + ' ' + z.emoji },
      { label: '다음 생일', value: fmtDateLong(nextBirthday) },
      { label: '생일까지', value: birthdayDdayText },
      { label: '생후 일수', value: fmtInt(daysLived) + '일' },
      { label: '태어난 지', value: fmtInt(dayOrdinal) + '일째' }
    ];

    var bt = parseKey(birthKey);
    return {
      ok: true,
      birthKey: birthKey, baseKey: baseKey,
      age: age, yearAge: yearAge, koreanAge: koreanAge,
      zodiac: z,
      isBirthdayToday: isBirthdayToday,
      birthdayThisYear: thisYearBirthday,
      nextBirthday: nextBirthday,
      nextBirthdayText: fmtDateLong(nextBirthday),
      daysToNextBirthday: daysToNextBirthday,
      birthdayDdayText: birthdayDdayText,
      daysLived: daysLived,
      dayOrdinal: dayOrdinal,
      birthWeekday: WEEKDAYS[bt.getUTCDay()],
      isLeapBirth: (bm === 2 && bday === 29),
      meta: fmtDateLong(birthKey) + '생 · 기준일 ' + fmtDateLong(baseKey),
      lines: lines
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 2) 날짜 차이
   * ══════════════════════════════════════════════════════════════ */
  /** start ≤ end. 달력 기준 연·개월·일 분해 */
  function decomposeCalendar(startKey, endKey) {
    var years = 0, months = 0;
    while (years < 500 && addYearsClamped(startKey, years + 1) <= endKey) years++;
    while (months < 11 && addMonthsClamped(startKey, years * 12 + months + 1) <= endKey) months++;
    var anchor = addMonthsClamped(startKey, years * 12 + months);
    var days = diffDays(anchor, endKey);
    return { years: years, months: months, days: days, totalMonths: years * 12 + months, anchor: anchor };
  }

  function dateDiff(startKey, endKey, inclusive) {
    var s = checkDate(startKey, '시작일');
    if (!s.ok) return { ok: false, field: 'start', error: s.error };
    var e = checkDate(endKey, '종료일');
    if (!e.ok) return { ok: false, field: 'end', error: e.error };
    if (endKey < startKey) return { ok: false, field: 'end', error: '종료일은 시작일보다 빠를 수 없어요.' };

    var inc = !!inclusive;
    var span = diffDays(startKey, endKey);
    var effEnd = inc ? addDays(endKey, 1) : endKey;
    var count = diffDays(startKey, effEnd);
    var weeks = Math.floor(count / 7);
    var rem = count % 7;
    var d = decomposeCalendar(startKey, effEnd);

    var lines = [
      { label: '총 일수', value: fmtInt(count) + '일' },
      { label: '주 + 일', value: weeks + '주 ' + rem + '일' },
      { label: '개월 + 일', value: d.totalMonths + '개월 ' + d.days + '일' },
      { label: '연 + 개월 + 일', value: d.years + '년 ' + d.months + '개월 ' + d.days + '일' },
      { label: '시작일', value: fmtDateLong(startKey) },
      { label: '종료일', value: fmtDateLong(endKey) }
    ];
    return {
      ok: true,
      startKey: startKey, endKey: endKey, inclusive: inc,
      span: span, count: count, weeks: weeks, rem: rem,
      totalMonths: d.totalMonths, years: d.years, months: d.months, days: d.days,
      startWeekday: weekdayOf(startKey), endWeekday: weekdayOf(endKey),
      lines: lines
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 3) N일 전/후 · 영업일 (2026~2027 대한민국 공휴일 내장)
   * ══════════════════════════════════════════════════════════════ */
  var HOLIDAY_MIN = '2026-01-01';
  var HOLIDAY_MAX = '2027-12-31';
  var HOLIDAY_RAW = [
    /* 2026 — 월력요항·관공서의 공휴일에 관한 규정(2026. 4. 30. 개정) */
    ['2026-01-01', '신정'],
    ['2026-02-16', '설날 연휴'], ['2026-02-17', '설날'], ['2026-02-18', '설날 연휴'],
    ['2026-03-01', '삼일절'], ['2026-03-02', '대체공휴일(삼일절)'],
    ['2026-05-01', '노동절'], ['2026-05-05', '어린이날'],
    ['2026-05-24', '부처님오신날'], ['2026-05-25', '대체공휴일(부처님오신날)'],
    ['2026-06-03', '제9회 전국동시지방선거'], ['2026-06-06', '현충일'],
    ['2026-07-17', '제헌절'],
    ['2026-08-15', '광복절'], ['2026-08-17', '대체공휴일(광복절)'],
    ['2026-09-24', '추석 연휴'], ['2026-09-25', '추석'], ['2026-09-26', '추석 연휴'],
    ['2026-10-03', '개천절'], ['2026-10-05', '대체공휴일(개천절)'], ['2026-10-09', '한글날'],
    ['2026-12-25', '기독탄신일(성탄절)'],
    /* 2027 — 2027년 월력요항(우주항공청 2026-06-29) */
    ['2027-01-01', '신정'],
    ['2027-02-06', '설날 연휴'], ['2027-02-07', '설날'], ['2027-02-08', '설날 연휴'], ['2027-02-09', '대체공휴일(설날)'],
    ['2027-03-01', '삼일절'],
    ['2027-05-01', '노동절'], ['2027-05-03', '대체공휴일(노동절)'], ['2027-05-05', '어린이날'], ['2027-05-13', '부처님오신날'],
    ['2027-06-06', '현충일'],
    ['2027-07-17', '제헌절'], ['2027-07-19', '대체공휴일(제헌절)'],
    ['2027-08-15', '광복절'], ['2027-08-16', '대체공휴일(광복절)'],
    ['2027-09-14', '추석 연휴'], ['2027-09-15', '추석'], ['2027-09-16', '추석 연휴'],
    ['2027-10-03', '개천절'], ['2027-10-04', '대체공휴일(개천절)'], ['2027-10-09', '한글날'], ['2027-10-11', '대체공휴일(한글날)'],
    ['2027-12-25', '기독탄신일(성탄절)'], ['2027-12-27', '대체공휴일(기독탄신일)']
  ];
  var HOLIDAYS = {};
  var HOLIDAY_LIST = [];
  (function () {
    for (var i = 0; i < HOLIDAY_RAW.length; i++) {
      var k = HOLIDAY_RAW[i][0], nm = HOLIDAY_RAW[i][1];
      HOLIDAYS[k] = nm;
      HOLIDAY_LIST.push({ key: k, name: nm, weekday: weekdayOf(k) });
    }
    HOLIDAY_LIST.sort(function (a, b) { return a.key < b.key ? -1 : (a.key > b.key ? 1 : 0); });
  })();

  function isHoliday(key) { return Object.prototype.hasOwnProperty.call(HOLIDAYS, key); }
  function holidayName(key) { return HOLIDAYS[key] || ''; }
  function isWeekend(key) {
    var i = weekdayIndex(key);
    return i === 0 || i === 6;
  }
  function isBizDay(key) { return isValidKey(key) && !isWeekend(key) && !isHoliday(key); }

  /** 공휴일 표 화면용 목록 */
  function holidayTable() {
    return HOLIDAY_LIST.map(function (h) {
      return { key: h.key, name: h.name, weekday: h.weekday, human: fmtDateHuman(h.key) };
    });
  }

  function parseBizN(v) {
    var s = String(v == null ? '' : v).trim().replace(/,/g, '');
    if (s === '') return null;
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) && n <= 100000 ? n : null;
  }

  var BIZ_MAX_N = 1000;

  /**
   * input = { mode: 'cal' | 'biz', base: 'YYYY-MM-DD', dir: 'after' | 'before', n: 숫자|문자 }
   */
  function bizDayCalc(input) {
    var p = input || {};
    var mode = p.mode === 'cal' ? 'cal' : 'biz';
    var dir = p.dir === 'before' ? -1 : 1;
    var b = checkDate(p.base, '기준일');
    if (!b.ok) return { ok: false, field: 'base', error: b.error };
    if (p.base < HOLIDAY_MIN || p.base > HOLIDAY_MAX) {
      return { ok: false, field: 'base', error: '기준일은 2026년 1월 1일~2027년 12월 31일 사이로 골라 주세요. 공휴일 표가 2026~2027년만 들어 있어요.' };
    }
    var n = parseBizN(p.n);
    if (n === null) return { ok: false, field: 'n', error: 'N은 0 이상의 정수로 적어 주세요. (예: 5)' };
    if (n > BIZ_MAX_N) return { ok: false, field: 'n', error: 'N은 1,000 이하로 적어 주세요.' };

    var baseKey = p.base;
    var resultKey = baseKey;
    var skippedWeekend = 0, skippedHoliday = 0, holidayHits = [];
    var steps = 0, passedBiz = 0;

    if (mode === 'cal') {
      resultKey = addDays(baseKey, dir * n);
      if (resultKey < HOLIDAY_MIN || resultKey > HOLIDAY_MAX) {
        return { ok: false, field: 'n', error: '결과 날짜가 2026~2027년 범위를 벗어나요. N을 줄이거나 기준일을 바꿔 주세요.' };
      }
      steps = n;
      var scanFrom = dir > 0 ? addDays(baseKey, 1) : resultKey;
      var scanTo = dir > 0 ? resultKey : addDays(baseKey, -1);
      var k = scanFrom;
      while (k <= scanTo) {
        if (isWeekend(k)) skippedWeekend++;
        else if (isHoliday(k)) { skippedHoliday++; holidayHits.push({ key: k, name: holidayName(k) }); }
        else passedBiz++;
        k = addDays(k, 1);
      }
    } else {
      var cur = baseKey;
      var guard = 0;
      while (passedBiz < n && guard < 4000) {
        cur = addDays(cur, dir);
        guard++;
        if (cur < HOLIDAY_MIN || cur > HOLIDAY_MAX) {
          return { ok: false, field: 'n', error: '결과 날짜가 2026~2027년 범위를 벗어나요. N을 줄이거나 기준일을 바꿔 주세요.' };
        }
        if (isWeekend(cur)) skippedWeekend++;
        else if (isHoliday(cur)) { skippedHoliday++; holidayHits.push({ key: cur, name: holidayName(cur) }); }
        else passedBiz++;
      }
      if (passedBiz < n) {
        return { ok: false, field: 'n', error: 'N이 너무 커요. 1,000 이하로 적어 주세요.' };
      }
      resultKey = cur;
      steps = guard;
    }

    holidayHits.sort(function (a, b2) { return a.key < b2.key ? -1 : (a.key > b2.key ? 1 : 0); });
    var hitNames = holidayHits.map(function (h) { return fmtDateShort(h.key) + ' ' + h.name; });

    var dirWord = dir > 0 ? '이후' : '이전';
    var inWord = dir > 0 ? '더한' : '뺀';
    var weekday = weekdayOf(resultKey);
    var resultLong = fmtDateLong(resultKey);

    var holidayValue = skippedHoliday
      ? (skippedHoliday + '일 · ' + hitNames.slice(0, 3).join(', ') + (hitNames.length > 3 ? ' 외 ' + (hitNames.length - 3) + '일' : ''))
      : '0일';

    var lines;
    if (mode === 'biz') {
      lines = [
        { label: '결과 요일', value: weekday + '요일' },
        { label: '기준일', value: fmtDateLong(baseKey) },
        { label: inWord + ' 영업일', value: fmtInt(n) + '영업일' },
        { label: '지난 달력일', value: fmtInt(steps) + '일' },
        { label: '건너뛴 주말', value: skippedWeekend + '일' },
        { label: '건너뛴 공휴일', value: holidayValue }
      ];
    } else {
      lines = [
        { label: '결과 요일', value: weekday + '요일' },
        { label: '기준일', value: fmtDateLong(baseKey) },
        { label: inWord + ' 달력일', value: fmtInt(n) + '일' },
        { label: '그 사이 영업일', value: passedBiz + '일' },
        { label: '건너뛴 주말', value: skippedWeekend + '일' },
        { label: '건너뛴 공휴일', value: holidayValue }
      ];
    }

    var formula;
    if (n === 0) {
      formula = 'N이 0이라 기준일 ' + fmtDateHuman(baseKey) + ' 그대로예요.';
    } else if (mode === 'biz') {
      var skipParts = [];
      if (skippedWeekend) skipParts.push('주말 ' + skippedWeekend + '일');
      if (skippedHoliday) skipParts.push('공휴일 ' + skippedHoliday + '일(' + hitNames.join(', ') + ')');
      formula = '기준일 ' + fmtDateShort(baseKey) + '(' + weekdayOf(baseKey) + ')에서 ' + (dir > 0 ? '' : '거꾸로 ') +
        (skipParts.length ? skipParts.join(' · ') + '을 건너뛰고 ' : '') +
        '영업일 ' + fmtInt(n) + '일 → ' + fmtDateHuman(resultKey);
    } else {
      formula = '기준일 ' + fmtDateShort(baseKey) + '(' + weekdayOf(baseKey) + ') ' +
        (dir > 0 ? '+ ' : '− ') + fmtInt(n) + '일 → ' + fmtDateHuman(resultKey) +
        (n > 0 ? ' · 그 사이 영업일 ' + passedBiz + '일' : '');
    }

    var note;
    if (n === 0) {
      note = 'N이 0이면 기준일 그대로예요. N을 1 이상으로 넣으면 영업일을 세어 줘요.';
    } else if (mode === 'biz') {
      note = '주말(토·일)과 2026~2027년 법정공휴일·대체공휴일을 뺀 영업일 기준이에요. 기준일 다음 날부터 세며, 임시공휴일과 2027년 선거일은 확정·지정되면 달라질 수 있어요.';
    } else {
      note = '달력일은 주말·공휴일을 그대로 세고, ‘그 사이 영업일’만 주말과 2026~2027년 공휴일을 빼고 셌어요. 임시공휴일은 반영되지 않았어요.';
    }

    return {
      ok: true,
      mode: mode, dir: dir > 0 ? 'after' : 'before', n: n,
      baseKey: baseKey, resultKey: resultKey,
      resultWeekday: weekday, resultLong: resultLong,
      steps: steps, passedBiz: passedBiz,
      skippedWeekend: skippedWeekend, skippedHoliday: skippedHoliday,
      holidayHits: holidayHits,
      dirWord: dirWord,
      formula: formula, note: note, lines: lines
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 4) D-Day 보관함 (localStorage)
   * ══════════════════════════════════════════════════════════════ */
  function defaultState() { return { v: 1, ddays: [] }; }

  function ddayInfo(dateKey, todayKey) {
    if (!isValidKey(dateKey) || !isValidKey(todayKey)) return null;
    var diff = diffDays(todayKey, dateKey);
    var text = diff > 0 ? 'D-' + diff : (diff === 0 ? 'D-DAY' : 'D+' + (-diff));
    var kind = diff > 0 ? 'upcoming' : (diff === 0 ? 'today' : 'past');
    return { diff: diff, absDays: Math.abs(diff), text: text, kind: kind, weekday: weekdayOf(dateKey) };
  }

  function sanitizeDday(r) {
    if (!r || typeof r !== 'object') return null;
    var name = cleanStr(r.name).slice(0, 30);
    if (!name) return null;
    if (!isValidKey(r.date)) return null;
    var createdAt = Number(r.createdAt);
    if (!isFinite(createdAt) || createdAt < 0) createdAt = 0;
    var updatedAt = Number(r.updatedAt);
    if (!isFinite(updatedAt) || updatedAt < 0) updatedAt = createdAt;
    var id = cleanStr(r.id).slice(0, 40);
    if (!id) id = 'd' + Math.floor(createdAt);
    return { id: id, name: name, date: r.date, createdAt: createdAt, updatedAt: updatedAt };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ddays)) return defaultState();
    var out = [];
    var seen = {};
    for (var i = 0; i < raw.ddays.length && out.length < MAX_DDAYS; i++) {
      var it = sanitizeDday(raw.ddays[i]);
      if (!it) continue;
      if (seen[it.id]) {
        var base = it.id, n = 1;
        while (seen[it.id]) { it.id = base + '-' + (++n); }
      }
      seen[it.id] = 1;
      out.push(it);
    }
    return { v: 1, ddays: out };
  }

  function genDdayId(ddays, now) {
    var base = 'd' + Number(now).toString(36);
    var id = base, n = 1;
    while (findDday(ddays, id)) { id = base + '-' + (++n); }
    return id;
  }
  function findDday(ddays, id) {
    var list = ddays || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  /** 새 D-Day 를 맨 앞에 넣은 새 배열(최대 200개) */
  function addDday(ddays, item) {
    var list = (ddays || []).filter(function (d) { return d.id !== item.id; });
    return [item].concat(list).slice(0, MAX_DDAYS);
  }
  function deleteDday(ddays, id) {
    return (ddays || []).filter(function (d) { return d.id !== id; });
  }

  /** 이름·날짜로 D-Day 하나를 만든다. 같은 이름+날짜가 이미 있으면 오류 */
  function buildDday(name, dateKey, now, existing) {
    var nm = cleanStr(name);
    if (!nm) return { ok: false, field: 'name', error: 'D-Day 이름을 적어 주세요.' };
    if (nm.length > 30) return { ok: false, field: 'name', error: '이름은 30자 이하로 적어 주세요.' };
    if (!hasVal(dateKey)) return { ok: false, field: 'date', error: '날짜를 골라 주세요.' };
    if (!isValidKey(dateKey)) return { ok: false, field: 'date', error: '날짜를 올바른 형식(YYYY-MM-DD)으로 골라 주세요.' };
    var y = parseKey(dateKey).getUTCFullYear();
    if (y < MIN_YEAR || y > MAX_YEAR) return { ok: false, field: 'date', error: '날짜는 1900~2100년 사이로 골라 주세요.' };
    var list = existing || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === nm && list[i].date === dateKey) {
        return { ok: false, field: 'name', error: '같은 이름·날짜의 D-Day가 이미 있어요.' };
      }
    }
    var t = Number(now) || 0;
    return { ok: true, item: { id: genDdayId(list, t), name: nm, date: dateKey, createdAt: t, updatedAt: t } };
  }

  /** 화면 순서: 다가오는(오늘 포함) 날짜 빠른 순 → 지난 날짜 최근 순 */
  function sortDdays(ddays, todayKey) {
    var up = [], past = [];
    (ddays || []).forEach(function (d) {
      if (d.date >= todayKey) up.push(d); else past.push(d);
    });
    function byDateAsc(a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if ((a.createdAt || 0) !== (b.createdAt || 0)) return (a.createdAt || 0) - (b.createdAt || 0);
      return String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0);
    }
    up.sort(byDateAsc);
    past.sort(function (a, b) { return -byDateAsc(a, b); });
    return up.concat(past);
  }
  /** CSV용: 날짜 오름차순 */
  function sortDdaysAsc(ddays) {
    return (ddays || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if ((a.createdAt || 0) !== (b.createdAt || 0)) return (a.createdAt || 0) - (b.createdAt || 0);
      return String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0);
    });
  }

  function ddayStats(ddays, todayKey) {
    var list = Array.isArray(ddays) ? ddays : [];
    var upcomingCount = 0, pastCount = 0, todayCount = 0;
    var nearest = null, nearestDiff = 0;
    var recentPast = null, recentDiff = 0;
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (!isValidKey(d.date)) continue;
      var diff = diffDays(todayKey, d.date);
      if (diff >= 0) {
        upcomingCount++;
        if (diff === 0) todayCount++;
        if (nearest === null || diff < nearestDiff || (diff === nearestDiff && d.date < nearest.date)) {
          nearest = d; nearestDiff = diff;
        }
      } else {
        pastCount++;
        if (recentPast === null || diff > recentDiff || (diff === recentDiff && d.date > recentPast.date)) {
          recentPast = d; recentDiff = diff;
        }
      }
    }
    return {
      todayKey: todayKey,
      total: list.length,
      upcomingCount: upcomingCount, pastCount: pastCount, todayCount: todayCount,
      nearest: nearest, nearestDiff: nearestDiff,
      recentPast: recentPast, recentDiff: recentDiff
    };
  }

  /** 빠른 추가 프리셋 — 오늘 기준으로 날짜를 계산한다 */
  function presetsFor(todayKey) {
    if (!isValidKey(todayKey)) return [];
    var y = parseKey(todayKey).getUTCFullYear();
    var out = [];
    out.push({ id: 'p100', label: '100일', name: '100일', date: addDays(todayKey, 100) });
    out.push({ id: 'p200', label: '200일', name: '200일', date: addDays(todayKey, 200) });
    out.push({ id: 'p365', label: '1주년', name: '1주년', date: addYearsClamped(todayKey, 1) });
    var seollal = null;
    for (var i = 0; i < HOLIDAY_LIST.length; i++) {
      var h = HOLIDAY_LIST[i];
      if (h.name === '설날' && h.key >= todayKey) { seollal = h.key; break; }
    }
    if (seollal) out.push({ id: 'pseollal', label: '다음 설날', name: '설날', date: seollal });
    out.push({ id: 'pyearend', label: '연말', name: '연말', date: y + '-12-31' });
    out.push({ id: 'pnewyear', label: '새해', name: '새해', date: (y + 1) + '-01-01' });
    var xmas = y + '-12-25';
    if (xmas < todayKey) xmas = (y + 1) + '-12-25';
    out.push({ id: 'pxmas', label: '크리스마스', name: '크리스마스', date: xmas });
    return out;
  }

  function summaryText(ddays, todayKey) {
    var list = Array.isArray(ddays) ? ddays : [];
    var s = ddayStats(list, todayKey);
    var out = ['📋 D-Day 보관함 (총 ' + s.total + '개)'];
    out.push('· 다가오는 D-Day ' + s.upcomingCount + '개 · 지난 D-Day ' + s.pastCount + '개');
    if (!list.length) {
      out.push('· 아직 저장한 D-Day가 없어요.');
      return out.join('\n');
    }
    if (s.nearest) out.push('· 가장 가까운: ' + s.nearest.name + ' (' + s.nearest.date + ') ' + ddayInfo(s.nearest.date, todayKey).text);
    if (s.recentPast) out.push('· 최근 지난: ' + s.recentPast.name + ' (' + s.recentPast.date + ') ' + ddayInfo(s.recentPast.date, todayKey).text);
    out.push('· 목록');
    sortDdays(list, todayKey).slice(0, 5).forEach(function (it, i) {
      out.push('  ' + (i + 1) + '. ' + it.date + ' (' + weekdayOf(it.date) + ') ' + it.name + ' — ' + ddayInfo(it.date, todayKey).text);
    });
    if (list.length > 5) out.push('  … 외 ' + (list.length - 5) + '개');
    return out.join('\n');
  }

  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\r\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }
  function toCsv(ddays, todayKey) {
    var rows = sortDdaysAsc(ddays || []);
    var out = ['날짜,요일,이름,D-Day'];
    rows.forEach(function (d) {
      var info = ddayInfo(d.date, todayKey);
      out.push([d.date, weekdayOf(d.date), csvCell(d.name), info ? info.text : ''].join(','));
    });
    return '\uFEFF' + out.join('\r\n') + '\r\n';
  }

  function toBackup(state) {
    return { app: APP_SLUG, v: 1, exportedAt: new Date().toISOString(), data: sanitizeState(state) };
  }
  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === APP_SLUG && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (Array.isArray(obj.ddays)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    APP_SLUG: APP_SLUG,
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    MAX_DDAYS: MAX_DDAYS,
    MIN_YEAR: MIN_YEAR,
    MAX_YEAR: MAX_YEAR,
    HOLIDAY_MIN: HOLIDAY_MIN,
    HOLIDAY_MAX: HOLIDAY_MAX,
    HOLIDAYS: HOLIDAYS,
    HOLIDAY_LIST: HOLIDAY_LIST,
    ZODIAC: ZODIAC,
    BIZ_MAX_N: BIZ_MAX_N,

    pad2: pad2, kstKey: kstKey, kstTime: kstTime, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayIndex: weekdayIndex, weekdayOf: weekdayOf,
    isLeapYear: isLeapYear, daysInMonth: daysInMonth,
    addMonthsClamped: addMonthsClamped, addYearsClamped: addYearsClamped,
    fmtDateHuman: fmtDateHuman, fmtDateLong: fmtDateLong, fmtDateShort: fmtDateShort,
    cleanStr: cleanStr, hasVal: hasVal, josaEul: josaEul, fmtInt: fmtInt, checkDate: checkDate,

    zodiacIndex: zodiacIndex, zodiacOf: zodiacOf, birthdayKeyInYear: birthdayKeyInYear,
    ageCalc: ageCalc, decomposeCalendar: decomposeCalendar, dateDiff: dateDiff,

    isHoliday: isHoliday, holidayName: holidayName, isWeekend: isWeekend, isBizDay: isBizDay,
    holidayTable: holidayTable, bizDayCalc: bizDayCalc,

    defaultState: defaultState, ddayInfo: ddayInfo, sanitizeDday: sanitizeDday, sanitizeState: sanitizeState,
    genDdayId: genDdayId, findDday: findDday, addDday: addDday, deleteDday: deleteDday,
    buildDday: buildDday, sortDdays: sortDdays, sortDdaysAsc: sortDdaysAsc, ddayStats: ddayStats,
    presetsFor: presetsFor, summaryText: summaryText, csvCell: csvCell, toCsv: toCsv,
    toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DateAgeCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
