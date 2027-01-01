/*!
 * calc.js — 공항 주차요금 계산기 & 장기주차 vs 택시·버스 비교 (112호 /parking-fee/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.ParkingFeeCalc 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 공식 요금표 (2027-01-01 확인 · 인천국제공항공사 airport.kr / 한국공항공사 airport.co.kr)
 *  ① 인천국제공항 (제1·제2여객터미널 요금 동일 · 최초 10분 무료 · 24시간 단위)
 *      · 단기주차장(소형 승용차 전용, 높이 2.1m 이하): 기본 30분 1,200원 · 추가 15분 600원 · 1일 최대 24,000원
 *      · 장기주차장(T1 주차타워 포함 · 소형): 시간당 1,000원 · 1일 최대 9,000원
 *      · 장기주차장 대형(약관 별표1): 기본 30분 1,200원 · 추가 30분 1,200원 · 1일 최대 12,000원
 *      · 공식 예상주차요금 계산기에서 확인한 계산 방식(2027-01-01 직접 조회):
 *          - 2027-01-04(월) 09:00→10:00 단기 2,400원 · 09:00→09:15 단기 1,200원 · 09:00→09:30 단기 1,200원
 *          - 09:00→11:15 단기 5,400원(=1,200 + 7×600)
 *          - 09:00→다음날 09:00 단기 24,000원 · 09:00→다음날 09:15 단기 24,600원(=24,000 + 600)
 *          - 09:00→11:15 장기 3,000원(=ceil(2.25시간)×1,000) · 09:00→다음날 09:15 장기 10,000원(=9,000 + 1,000)
 *          - 감면은 마지막 합계에 적용: 3,000원 50%→1,500원 · 3,000원 20%→2,400원 · 24,600원 20%→19,680원
 *        → 24시간을 채운 구간은 '1일 최대', 24시간이 지난 뒤 남은 시간은 기본요금 없이 단위 요금으로 올림.
 *  ② 김포국제공항 (최초 10분 무료 · 입차 시각부터 24시간이 하루 · 그 24시간이 시작한 날의 요율)
 *      · 국내선 제1·2주차장 / 국제선 지하주차장·주차빌딩 (요금 동일)
 *      · 소형: 기본 30분 1,000원 · 추가 15분 500원 · 24시간 최대 월~목 20,000원 / 금·토·일·법정공휴일 30,000원
 *      · 대형: 기본 30분 1,200원 · 추가 10분 400원 · 24시간 최대 40,000원
 *      · 공식 예상주차요금 조회에서 확인(2027-01-01 직접 조회):
 *          - 2027-01-04(월) 09:00→다음날 09:10 = 20,500원(=20,000 + 500 · 24시간 뒤 남은 시간은 기본 30분 없이 15분 단위)
 *          - 2027-01-08(금) 09:00→다음날 09:10 = 30,500원(=30,000 + 500 · 24시간 구간이 시작한 날이 금요일)
 *  ③ 감면(두 공항 공통 · 중복 불가, 가장 유리한 1개만) — 경차·저공해 1·2종·다자녀·장애인·국가유공자 등 50%, 저공해 3종 20%
 *  ④ 직접 입력 — 무료 시간(분), 최초 30분 요금, 추가 10분당 요금, 24시간 최대 요금
 *
 * 규칙 요약
 *  · 주차 시간 = (출차 일시 − 입차 일시) 분. 1분 이상 60일(86,400분) 이하만 계산.
 *  · 총 시간이 무료 시간 이하이면 0원.
 *  · 24시간 구간(block)을 입차 시각부터 1,440분씩 나눈다.
 *      첫 구간: 기본요금 + ceil(max(0, 구간분 − 기본분) / 추가단위분) × 추가요금  (1일 최대에서 자름)
 *      2구간 이후: ceil(구간분 / 추가단위분) × 추가요금  (첫 24시간 뒤 남은 시간도 같음 · 1일 최대에서 자름)
 *      김포: 구간이 시작하는 날짜가 금·토·일 또는 2026~2027년 법정공휴일이면 공휴일(주말) 최대 요금.
 *  · 감면: 감면액 = round(합계 × 감면율/100) 반올림(0.5 올림), 결제 = 합계 − 감면액.
 *  · 비교: 왕복 택시 = 편도 × 2 (한 차 기준 · 인원수 무관), 왕복 공항버스 = 1인 편도 × 인원수 × 2.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'parking-fee';
  var DATA_DATE = '2027-01-01';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var DAY_MIN = 1440;
  var MAX_DAYS = 60;
  var MAX_DURATION_MIN = MAX_DAYS * DAY_MIN;
  var MAX_PEOPLE = 10;

  /* 2026~2027년 법정공휴일(우주항공청 월력요항·관공서의 공휴일에 관한 규정 · life-calendar 와 같은 목록) */
  var HOLIDAYS = {
    '2026-01-01': '신정',
    '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴',
    '2026-03-01': '삼일절', '2026-03-02': '대체공휴일(삼일절)',
    '2026-05-01': '노동절', '2026-05-05': '어린이날',
    '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일(부처님오신날)',
    '2026-06-03': '제9회 전국동시지방선거일', '2026-06-06': '현충일',
    '2026-07-17': '제헌절', '2026-08-15': '광복절', '2026-08-17': '대체공휴일(광복절)',
    '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴',
    '2026-10-03': '개천절', '2026-10-05': '대체공휴일(개천절)', '2026-10-09': '한글날',
    '2026-12-25': '기독탄신일',
    '2027-01-01': '신정',
    '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '대체공휴일(설날)',
    '2027-03-01': '삼일절',
    '2027-05-01': '노동절', '2027-05-03': '대체공휴일(노동절)', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날',
    '2027-06-06': '현충일',
    '2027-07-17': '제헌절', '2027-07-19': '대체공휴일(제헌절)',
    '2027-08-15': '광복절', '2027-08-16': '대체공휴일(광복절)',
    '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
    '2027-10-03': '개천절', '2027-10-04': '대체공휴일(개천절)', '2027-10-09': '한글날', '2027-10-11': '대체공휴일(한글날)',
    '2027-12-25': '기독탄신일', '2027-12-27': '대체공휴일(기독탄신일)'
  };

  /* 주차장 목록 — UI 선택 순서 */
  var LOTS = [
    { id: 'icn-short', airport: 'icn', name: '인천공항 단기주차장', short: '인천 단기', sub: 'T1·T2 공통 · 승용차 전용(높이 2.1m 이하)', allowsLarge: false },
    { id: 'icn-long', airport: 'icn', name: '인천공항 장기주차장', short: '인천 장기', sub: 'T1 주차타워 포함 · T1·T2 공통', allowsLarge: true },
    { id: 'gmp-dom', airport: 'gmp', name: '김포공항 국내선 제1·2주차장', short: '김포 국내선', sub: '평일(월~목) 20,000원 · 금~일·공휴일 30,000원', allowsLarge: true },
    { id: 'gmp-intl', airport: 'gmp', name: '김포공항 국제선 지하·주차빌딩', short: '김포 국제선', sub: '국내선 주차장과 같은 요금', allowsLarge: true },
    { id: 'custom', airport: 'custom', name: '직접 입력 (일반 유료 주차장)', short: '직접 입력', sub: '최초 30분·추가 10분·24시간 최대 직접 입력', allowsLarge: true }
  ];

  var VEHICLE_LABELS = { small: '소형(승용차·15인승 이하)', large: '대형(16인승 이상·화물 1톤 초과)' };

  var DISCOUNT_RATES = { none: 0, compact: 50, eco12: 50, eco3: 20, multi: 50, merit: 50 };
  var DISCOUNT_LABELS = {
    none: '감면 없음', compact: '경차 50%', eco12: '저공해 1·2종 50%',
    eco3: '저공해 3종 20%', multi: '다자녀 50%', merit: '장애인·국가유공자 50%'
  };

  /* ══════════════════════════════════════════════════════════════
   * 날짜·시각·숫자 도우미
   * ══════════════════════════════════════════════════════════════ */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** ms 타임스탬프 → KST 'YYYY-MM-DD' */
  function kstKey(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  /** ms 타임스탬프 → KST 'HH:MM' */
  function kstHM(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }

  /** 'YYYY-MM-DD' → {y,m,d} 또는 null */
  function parseDateParts(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2200) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }
  function isValidKey(key) { return parseDateParts(key) !== null; }
  function keyOfParts(p) { return p.y + '-' + pad2(p.m) + '-' + pad2(p.d); }
  function addDays(key, n) {
    var p = parseDateParts(key);
    if (!p) return '';
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d, 12, 0, 0));
    dt.setUTCDate(dt.getUTCDate() + Number(n));
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }
  function weekdayIndex(key) {
    var p = parseDateParts(key);
    if (!p) return -1;
    return new Date(Date.UTC(p.y, p.m - 1, p.d, 12, 0, 0)).getUTCDay();
  }
  function weekdayOf(key) {
    var i = weekdayIndex(key);
    return i >= 0 ? WEEKDAYS[i] : '';
  }
  function holidayName(key) { return HOLIDAYS[key] || ''; }
  function isHolidayKey(key) { return !!HOLIDAYS[key]; }

  /** 김포공항 주말·공휴일 요율 대상: 금·토·일요일 또는 법정공휴일 */
  function isWeekendRate(key) {
    var i = weekdayIndex(key);
    if (i < 0) return false;
    return i === 0 || i === 5 || i === 6 || isHolidayKey(key);
  }

  /** 'HH:MM' (한 자리 시 허용) → 0~1439 분 또는 null */
  function parseHM(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return h * 60 + mi;
  }

  /** 날짜 키 + 시각 → UTC 기준 분(정수) 또는 null */
  function dateTimeMinutes(dateKey, timeStr) {
    var p = parseDateParts(dateKey);
    if (!p) return null;
    var hm = parseHM(timeStr);
    if (hm === null) return null;
    return Math.floor(Date.UTC(p.y, p.m - 1, p.d, 0, 0, 0) / 60000) + hm;
  }
  /** 분 → UTC 날짜 키 'YYYY-MM-DD' */
  function keyFromMinutes(mins) {
    var dt = new Date(Number(mins) * 60000);
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }

  function comma(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0 ? '-' : '';
    v = Math.abs(v);
    return neg + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return comma(n) + '원'; }

  /** 분 → '2일 3시간 15분' (0이 아닌 단위만 · 0이면 '0분') */
  function durationText(mins) {
    var n = Math.round(Number(mins));
    if (!isFinite(n) || n < 0) return '';
    var d = Math.floor(n / DAY_MIN), h = Math.floor((n % DAY_MIN) / 60), m = n % 60;
    var parts = [];
    if (d) parts.push(d + '일');
    if (h) parts.push(h + '시간');
    if (m) parts.push(m + '분');
    if (!parts.length) return '0분';
    return parts.join(' ');
  }

  /** 금액 입력 문자열 → {ok, empty, value} | {ok:false, error} */
  function parseWon(s) {
    var t = String(s == null ? '' : s).replace(/[,\s원₩]/g, '');
    if (t === '') return { ok: true, empty: true, value: null };
    if (!/^\d{1,9}$/.test(t)) return { ok: false, error: '숫자만 넣어 주세요.' };
    return { ok: true, empty: false, value: Number(t) };
  }
  function parseCount(s, min, max) {
    var t = String(s == null ? '' : s).replace(/[,\s명]/g, '');
    if (!/^\d{1,3}$/.test(t)) return { ok: false, error: '숫자만 넣어 주세요.' };
    var n = Number(t);
    if (n < min || n > max) return { ok: false, error: min + '~' + max + ' 사이로 넣어 주세요.' };
    return { ok: true, value: n };
  }

  function lotById(id) {
    for (var i = 0; i < LOTS.length; i++) if (LOTS[i].id === id) return LOTS[i];
    return null;
  }

  /* ══════════════════════════════════════════════════════════════
   * 요금표
   * ══════════════════════════════════════════════════════════════ */
  /**
   * 차량·주차장에 맞는 요금표를 돌려준다.
   * 반환: {freeMin, baseMin, baseFee, unitMin, unitFee, maxWeekday, maxHoliday, gmp, freeText}
   */
  function getRate(lotId, vehicle, custom) {
    var v = vehicle === 'large' ? 'large' : 'small';
    if (lotId === 'icn-short') {
      if (v === 'large') {
        return { ok: false, field: 'vehicle', error: '인천공항 단기주차장은 승용차 전용(높이 2.1m 이하)이라 대형 차량은 이용할 수 없어요. 장기주차장을 골라 주세요.' };
      }
      return { ok: true, freeMin: 10, baseMin: 30, baseFee: 1200, unitMin: 15, unitFee: 600,
        maxWeekday: 24000, maxHoliday: 24000, gmp: false };
    }
    if (lotId === 'icn-long') {
      if (v === 'large') {
        return { ok: true, freeMin: 10, baseMin: 30, baseFee: 1200, unitMin: 30, unitFee: 1200,
          maxWeekday: 12000, maxHoliday: 12000, gmp: false };
      }
      return { ok: true, freeMin: 10, baseMin: 60, baseFee: 1000, unitMin: 60, unitFee: 1000,
        maxWeekday: 9000, maxHoliday: 9000, gmp: false };
    }
    if (lotId === 'gmp-dom' || lotId === 'gmp-intl') {
      if (v === 'large') {
        return { ok: true, freeMin: 10, baseMin: 30, baseFee: 1200, unitMin: 10, unitFee: 400,
          maxWeekday: 40000, maxHoliday: 40000, gmp: true };
      }
      return { ok: true, freeMin: 10, baseMin: 30, baseFee: 1000, unitMin: 15, unitFee: 500,
        maxWeekday: 20000, maxHoliday: 30000, gmp: true };
    }
    if (lotId === 'custom') {
      var c = custom || {};
      function clean(v) { return String(v == null ? '' : v).replace(/[,\s원₩]/g, ''); }
      var freeStr = clean(c.freeMin);
      var baseStr = clean(c.baseFee), unitStr = clean(c.unitFee), maxStr = clean(c.dayMax);
      if (freeStr === '') freeStr = '0';
      if (!/^\d{1,3}$/.test(freeStr) || Number(freeStr) > 120) {
        return { ok: false, field: 'customFree', error: '무료 시간은 0~120분 사이 정수로 넣어 주세요.' };
      }
      if (!/^\d{1,7}$/.test(baseStr)) {
        return { ok: false, field: 'customBase', error: '최초 30분 요금을 0원 이상 숫자로 넣어 주세요.' };
      }
      if (!/^\d{1,7}$/.test(unitStr)) {
        return { ok: false, field: 'customUnit', error: '추가 10분당 요금을 0원 이상 숫자로 넣어 주세요.' };
      }
      if (!/^\d{1,8}$/.test(maxStr) || Number(maxStr) <= 0) {
        return { ok: false, field: 'customMax', error: '24시간 최대 요금을 1원 이상 숫자로 넣어 주세요.' };
      }
      var baseFee = Number(baseStr), unitFee = Number(unitStr), dayMax = Number(maxStr);
      return { ok: true, freeMin: Number(freeStr), baseMin: 30, baseFee: baseFee, unitMin: 10, unitFee: unitFee,
        maxWeekday: dayMax, maxHoliday: dayMax, gmp: false };
    }
    return { ok: false, field: 'lot', error: '주차장을 골라 주세요.' };
  }

  /** 첫 24시간 구간(부분 포함) 요금 — 기본요금 + 추가 단위 올림, 1일 최대에서 자름 */
  function firstBlockFee(rate, dur) {
    var extra = dur > rate.baseMin ? Math.ceil((dur - rate.baseMin) / rate.unitMin) : 0;
    var fee = rate.baseFee + extra * rate.unitFee;
    return Math.min(rate.maxDay, fee);
  }
  /** 24시간이 지난 뒤 남은 구간 요금 — 기본요금 없이 추가 단위 올림, 1일 최대에서 자름 */
  function laterBlockFee(rate, dur) {
    var fee = Math.ceil(dur / rate.unitMin) * rate.unitFee;
    return Math.min(rate.maxDay, fee);
  }

  /* ══════════════════════════════════════════════════════════════
   * 1) 주차요금 계산
   * ══════════════════════════════════════════════════════════════ */
  /**
   * @param {{lot, vehicle, entryDate, entryTime, exitDate, exitTime, discount, custom}} input
   */
  function calcParking(input) {
    var o = input || {};
    var lot = lotById(o.lot);
    if (!lot) return { ok: false, field: 'lot', error: '주차장을 골라 주세요.' };
    var vehicle = o.vehicle === 'large' ? 'large' : 'small';
    var rate = getRate(lot.id, vehicle, o.custom);
    if (!rate.ok) return rate;

    var entry = dateTimeMinutes(o.entryDate, o.entryTime);
    if (entry === null) {
      if (!isValidKey(o.entryDate)) return { ok: false, field: 'entryDate', error: '입차 날짜를 확인해 주세요.' };
      return { ok: false, field: 'entryTime', error: '입차 시각을 확인해 주세요.' };
    }
    var exit = dateTimeMinutes(o.exitDate, o.exitTime);
    if (exit === null) {
      if (!isValidKey(o.exitDate)) return { ok: false, field: 'exitDate', error: '출차 날짜를 확인해 주세요.' };
      return { ok: false, field: 'exitTime', error: '출차 시각을 확인해 주세요.' };
    }
    var totalMin = exit - entry;
    if (totalMin <= 0) return { ok: false, field: 'exitDate', error: '출차 일시가 입차 일시보다 늦어야 해요.' };
    if (totalMin > MAX_DURATION_MIN) return { ok: false, field: 'exitDate', error: '주차 기간은 최대 ' + MAX_DAYS + '일까지 계산할 수 있어요.' };

    var discountKey = Object.prototype.hasOwnProperty.call(DISCOUNT_RATES, o.discount) ? o.discount : 'none';
    var discountRate = DISCOUNT_RATES[discountKey];

    /* 최초 무료 시간 이내 */
    if (totalMin <= rate.freeMin) {
      var freeBlock = {
        index: 1, startKey: keyFromMinutes(entry), weekday: weekdayOf(keyFromMinutes(entry)),
        holidayName: holidayName(keyFromMinutes(entry)), dayType: 'fixed',
        minutes: totalMin, fee: 0, isFull: false,
        label: '1일차', rateLabel: '', freeApplied: true
      };
      return {
        ok: true, lot: lot.id, lotName: lot.name, lotShort: lot.short,
        vehicle: vehicle, vehicleLabel: lot.id === 'custom' ? '직접 입력' : VEHICLE_LABELS[vehicle],
        discountKey: discountKey, discountLabel: DISCOUNT_LABELS[discountKey], discountRate: discountRate,
        totalMin: totalMin, durationText: durationText(totalMin),
        units: unitsOf(totalMin),
        blocks: [freeBlock],
        baseTotal: 0, discountAmount: 0, pay: 0,
        freeApplied: true, freeMin: rate.freeMin,
        gmp: rate.gmp
      };
    }

    var blocks = [];
    var remaining = totalMin;
    var idx = 0;
    var baseTotal = 0;
    while (remaining > 0) {
      var dur = Math.min(remaining, DAY_MIN);
      var start = entry + idx * DAY_MIN;
      var startKey = keyFromMinutes(start);
      var wd = weekdayOf(startKey);
      var hol = holidayName(startKey);
      var isHolRate = rate.gmp && isWeekendRate(startKey);
      var maxDay = isHolRate ? rate.maxHoliday : rate.maxWeekday;
      var r2 = { freeMin: rate.freeMin, baseMin: rate.baseMin, baseFee: rate.baseFee,
        unitMin: rate.unitMin, unitFee: rate.unitFee, maxDay: maxDay };
      var fee = idx === 0 ? firstBlockFee(r2, dur) : laterBlockFee(r2, dur);
      var dayType = rate.gmp ? (isHolRate ? 'holiday' : 'weekday') : 'fixed';
      var rateLabel = '';
      if (rate.gmp) {
        rateLabel = isHolRate
          ? (isHolidayKey(startKey) ? '공휴일 ' + hol : wd + '요일 · 주말 요율')
          : wd + '요일 · 평일 요율';
      }
      blocks.push({
        index: idx + 1, startKey: startKey, weekday: wd, holidayName: hol, dayType: dayType,
        minutes: dur, fee: fee, isFull: dur === DAY_MIN,
        label: '1일차', rateLabel: rateLabel, freeApplied: false
      });
      baseTotal += fee;
      remaining -= dur;
      idx++;
      if (idx > MAX_DAYS + 1) break;
    }

    var discountAmount = discountRate ? Math.floor(baseTotal * discountRate / 100 + 0.5) : 0;
    var pay = baseTotal - discountAmount;

    return {
      ok: true, lot: lot.id, lotName: lot.name, lotShort: lot.short,
      vehicle: vehicle, vehicleLabel: lot.id === 'custom' ? '직접 입력' : VEHICLE_LABELS[vehicle],
      discountKey: discountKey, discountLabel: DISCOUNT_LABELS[discountKey], discountRate: discountRate,
      totalMin: totalMin, durationText: durationText(totalMin),
      units: unitsOf(totalMin),
      blocks: blocks,
      baseTotal: baseTotal, discountAmount: discountAmount, pay: pay,
      freeApplied: false, freeMin: rate.freeMin,
      gmp: rate.gmp
    };
  }

  function unitsOf(totalMin) {
    return { days: Math.floor(totalMin / DAY_MIN), hours: Math.floor((totalMin % DAY_MIN) / 60), minutes: totalMin % 60 };
  }

  /**
   * 인천공항 단기 ↔ 장기 중 같은 조건의 다른 주차장 요금 (힌트용)
   * 반환: {ok, lot, lotName, pay, diff} | {ok:false}
   */
  function incheonAlt(input) {
    var o = input || {};
    if (o.lot !== 'icn-short' && o.lot !== 'icn-long') return { ok: false };
    var other = o.lot === 'icn-short' ? 'icn-long' : 'icn-short';
    var res = calcParking({
      lot: other, vehicle: o.vehicle, entryDate: o.entryDate, entryTime: o.entryTime,
      exitDate: o.exitDate, exitTime: o.exitTime, discount: o.discount, custom: o.custom
    });
    if (!res.ok) return { ok: false };
    return { ok: true, lot: other, lotName: res.lotName, pay: res.pay, baseTotal: res.baseTotal };
  }

  /* ══════════════════════════════════════════════════════════════
   * 2) 장기주차 vs 택시 vs 버스 비교
   * ══════════════════════════════════════════════════════════════ */
  var COMPARE_LABELS = { car: '내 차 주차', taxi: '왕복 택시', bus: '왕복 공항버스' };

  /**
   * @param {{parkingPay:number|null, people:(number|string), taxiOneWay:(number|string), busOneWay:(number|string)}} opts
   */
  function compareTrips(opts) {
    var o = opts || {};
    var park = (typeof o.parkingPay === 'number' && isFinite(o.parkingPay) && o.parkingPay >= 0) ? o.parkingPay : null;

    var peopleRes = parseCount(o.people === '' || o.people === undefined || o.people === null ? 1 : o.people, 1, MAX_PEOPLE);
    if (!peopleRes.ok) return { ok: false, field: 'people', error: '인원수는 1~' + MAX_PEOPLE + '명 사이 정수로 넣어 주세요.' };
    var people = peopleRes.value;

    var taxiRes = parseWon(o.taxiOneWay);
    if (!taxiRes.ok) return { ok: false, field: 'taxi', error: '택시 편도 예상 요금을 숫자로 넣어 주세요.' };
    var busRes = parseWon(o.busOneWay);
    if (!busRes.ok) return { ok: false, field: 'bus', error: '공항버스 1인 편도 요금을 숫자로 넣어 주세요.' };

    var taxiTotal = taxiRes.empty ? null : taxiRes.value * 2;
    var busTotal = busRes.empty ? null : busRes.value * people * 2;

    var options = [
      { key: 'car', label: COMPARE_LABELS.car, total: park,
        detail: park === null ? '주차 계산 결과가 없어요' : '위에서 계산한 주차 예상 요금(감면 반영)' },
      { key: 'taxi', label: COMPARE_LABELS.taxi, total: taxiTotal,
        detail: taxiRes.empty ? '편도 예상 요금을 넣으면 계산해요' : '편도 ' + won(taxiRes.value) + ' × 왕복 2회 (한 차 기준)' },
      { key: 'bus', label: COMPARE_LABELS.bus, total: busTotal,
        detail: busRes.empty ? '1인 편도 요금을 넣으면 계산해요' : '1인 ' + won(busRes.value) + ' × ' + people + '명 × 왕복 2회' }
    ];

    var considered = options.filter(function (x) { return x.total !== null; });
    if (!considered.length) {
      return { ok: true, people: people, options: options, consideredCount: 0, min: null,
        winnerKeys: [], winnerLabels: [], diffs: {}, line: '주차 계산 결과나 택시·공항버스 요금을 넣으면 세 가지를 비교해 드려요.' };
    }
    var min = considered[0].total;
    for (var i = 1; i < considered.length; i++) if (considered[i].total < min) min = considered[i].total;
    var winnerKeys = considered.filter(function (x) { return x.total === min; }).map(function (x) { return x.key; });
    var winnerLabels = winnerKeys.map(function (k) { return COMPARE_LABELS[k]; });

    var diffs = {};
    options.forEach(function (x) {
      diffs[x.key] = x.total === null ? null : x.total - min;
    });

    var line;
    if (considered.length === 1 && winnerKeys[0] === 'car') {
      line = '내 차 주차 예상 요금은 ' + won(park) + '이에요. 택시·공항버스 편도 요금을 넣으면 세 가지를 비교해 드려요.';
    } else if (winnerKeys.length > 1) {
      line = winnerLabels.join('와 ') + '가 ' + won(min) + '으로 같아요.';
      var higher = considered.filter(function (x) { return x.total > min; });
      if (higher.length) {
        line += ' ' + higher.map(function (x) { return x.label + '보다 ' + won(x.total - min) + ' 적어요'; }).join(', ') + '.';
      }
    } else {
      var w = winnerKeys[0];
      line = '가장 저렴한 건 ' + COMPARE_LABELS[w] + '예요(' + won(min) + ').';
      var others = considered.filter(function (x) { return x.key !== w; });
      if (others.length) {
        line += ' ' + others.map(function (x) { return x.label + '(' + won(x.total) + ')보다 ' + won(x.total - min) + ' 적어요'; }).join(', ') + '.';
      }
    }
    return { ok: true, people: people, options: options, consideredCount: considered.length, min: min,
      winnerKeys: winnerKeys, winnerLabels: winnerLabels, diffs: diffs, line: line };
  }

  /* ══════════════════════════════════════════════════════════════
   * 3) 설정 저장 (localStorage · 키 parkingFee.v1)
   * ══════════════════════════════════════════════════════════════ */
  function defaultState() {
    return {
      v: 1, lot: 'icn-long', vehicle: 'small', discount: 'none',
      custom: { freeMin: 0, baseFee: 1000, unitFee: 500, dayMax: 20000 },
      people: 2, taxiOneWay: '', busOneWay: ''
    };
  }
  function sanitizeState(obj) {
    var d = defaultState();
    var src = (obj && typeof obj === 'object') ? obj : {};
    var out = defaultState();
    if (lotById(src.lot)) out.lot = src.lot;
    out.vehicle = src.vehicle === 'large' ? 'large' : 'small';
    if (Object.prototype.hasOwnProperty.call(DISCOUNT_RATES, src.discount)) out.discount = src.discount;
    var c = (src.custom && typeof src.custom === 'object') ? src.custom : {};
    ['freeMin', 'baseFee', 'unitFee', 'dayMax'].forEach(function (k) {
      var v = String(c[k] == null ? '' : c[k]).replace(/[,\s원]/g, '');
      if (/^\d{1,8}$/.test(v)) out.custom[k] = Number(v);
    });
    var p = String(src.people == null ? '' : src.people).replace(/[,\s명]/g, '');
    if (/^\d{1,2}$/.test(p) && Number(p) >= 1 && Number(p) <= MAX_PEOPLE) out.people = Number(p);
    ['taxiOneWay', 'busOneWay'].forEach(function (k) {
      var v = String(src[k] == null ? '' : src[k]).replace(/[,\s원]/g, '');
      out[k] = /^\d{1,9}$/.test(v) ? String(Number(v)) : '';
    });
    return out;
  }

  var api = {
    APP_SLUG: APP_SLUG, DATA_DATE: DATA_DATE, WEEKDAYS: WEEKDAYS,
    DAY_MIN: DAY_MIN, MAX_DAYS: MAX_DAYS, MAX_DURATION_MIN: MAX_DURATION_MIN, MAX_PEOPLE: MAX_PEOPLE,
    HOLIDAYS: HOLIDAYS, LOTS: LOTS, VEHICLE_LABELS: VEHICLE_LABELS,
    DISCOUNT_RATES: DISCOUNT_RATES, DISCOUNT_LABELS: DISCOUNT_LABELS, COMPARE_LABELS: COMPARE_LABELS,

    pad2: pad2, kstKey: kstKey, kstHM: kstHM, parseDateParts: parseDateParts, isValidKey: isValidKey,
    addDays: addDays, weekdayIndex: weekdayIndex, weekdayOf: weekdayOf, holidayName: holidayName,
    isHolidayKey: isHolidayKey, isWeekendRate: isWeekendRate, parseHM: parseHM,
    dateTimeMinutes: dateTimeMinutes, keyFromMinutes: keyFromMinutes,
    comma: comma, won: won, durationText: durationText, parseWon: parseWon, parseCount: parseCount,
    lotById: lotById, getRate: getRate, firstBlockFee: firstBlockFee, laterBlockFee: laterBlockFee,
    calcParking: calcParking, unitsOf: unitsOf, incheonAlt: incheonAlt,
    compareTrips: compareTrips, defaultState: defaultState, sanitizeState: sanitizeState
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ParkingFeeCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
