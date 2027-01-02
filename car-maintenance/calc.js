/*!
 * calc.js — 자동차 소모품 교체 주기 · 다음 정비일 · 예상 비용 계산기 & 정비 이력 기록장
 *           (114호 /car-maintenance/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.CarMaintenance 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(직접 구현 · datetime · calendar)으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 차량 구분
 *      연료(fuel)   : gasoline(가솔린) · diesel(디젤) · hybrid(하이브리드) · ev(전기차)
 *      구분(origin) : domestic(국산차) · import(수입차) — 예상 비용 합계의 기준
 *      주행 조건    : normal(일반) · severe(가혹: 짧은 거리 반복·시내 정체·먼지 많은 길)
 *      누적 주행거리 odoKm     : 0 ~ 999,999km 정수 (기본 50,000)
 *      월평균 주행거리 monthlyKm: 10 ~ 10,000km 정수 (기본 1,000)
 *  · 소모품 13종 (itemsForFuel(fuel) 순서 = 화면 순서)
 *      엔진오일·오일필터 / 에어컨(캐빈) 필터 / 에어클리너 / 와이퍼 블레이드 / 브레이크액 /
 *      브레이크 패드(앞) / 브레이크 패드(뒤) / 타이어 위치교환 / 타이어 교체 / 12V 배터리 /
 *      냉각수(부동액) / 미션오일(=전기차는 감속기 오일) / 점화플러그
 *      · 전기차(ev): 엔진오일·에어클리너·점화플러그 제외 → 10종 (감속기 오일·냉각수 포함)
 *      · 디젤(diesel): 점화플러그 제외 → 12종
 *      · 가솔린·하이브리드: 13종
 *  · 교체 주기 (일반 조건 — 일반 제조사 매뉴얼 평균치. 정확한 주기는 차량 취급설명서 확인)
 *      엔진오일·오일필터 : 가솔린 15,000km·12개월 / 디젤 10,000km·12개월 / 하이브리드 10,000km·12개월
 *                          가혹: 가솔린 7,500km·6개월 / 디젤·하이브리드 5,000km·6개월
 *      에어컨(캐빈) 필터 : 전 연료 15,000km·12개월 / 가혹 10,000km·6개월
 *      에어클리너       : 30,000km·24개월 / 가혹 15,000km·12개월
 *      와이퍼 블레이드   : 12개월(km 기준 없음) / 가혹 6개월
 *      브레이크액       : 40,000km·24개월 / 가혹 20,000km·12개월
 *      브레이크 패드(앞) : 일반차 40,000km·36개월, 전기차 60,000km·48개월 / 가혹 각각 30,000km·24개월, 45,000km·36개월
 *      브레이크 패드(뒤) : 일반차 60,000km·48개월, 전기차 80,000km·60개월 / 가혹 각각 40,000km·36개월, 60,000km·48개월
 *      타이어 위치교환   : 10,000km·12개월 / 가혹 8,000km·12개월
 *      타이어 교체       : 50,000km·60개월 / 가혹 40,000km·48개월
 *      12V 배터리       : 36개월(km 기준 없음) / 가혹 24개월
 *      냉각수(부동액)   : 일반차 40,000km·24개월, 전기차 60,000km·36개월 / 가혹 각각 30,000km·24개월, 40,000km·24개월
 *      미션오일         : 일반차 60,000km·48개월, 전기차(감속기 오일) 60,000km·36개월
 *                          가혹 각각 40,000km·36개월, 40,000km·24개월
 *      점화플러그       : 가솔린 60,000km·48개월, 하이브리드 80,000km·60개월 / 가혹 40,000km·36개월, 50,000km·48개월
 *  · 예상 비용 (부품+공임 포함 대략 범위, 원, 모두 10,000원 배수) — 국산차 / 수입차
 *      엔진오일·오일필터 50,000~90,000 / 90,000~160,000   에어컨 필터 20,000~30,000 / 30,000~70,000
 *      에어클리너 20,000~30,000 / 30,000~60,000            와이퍼 20,000~30,000 / 30,000~60,000
 *      브레이크액 30,000~60,000 / 60,000~120,000           브레이크 패드 앞 60,000~120,000 / 120,000~250,000
 *      브레이크 패드 뒤 50,000~100,000 / 100,000~220,000   타이어 위치교환 20,000~40,000 / 30,000~60,000
 *      타이어 교체 400,000~600,000 / 700,000~1,200,000    12V 배터리 80,000~140,000 / 140,000~300,000
 *      냉각수 60,000~120,000 / 100,000~200,000             미션오일·감속기 80,000~150,000 / 150,000~300,000
 *      점화플러그 40,000~80,000 / 80,000~180,000
 *  · 날짜
 *      오늘(todayKey)은 KST 'YYYY-MM-DD'. 달력 개월 더하기 addMonths(key, n)는 말일 보정
 *      (예: 2026-01-31 + 1개월 = 2026-02-28). daysBetween(a, b) = b − a 일수(정수).
 *  · 소모품별 계산 (lastRaw = { km, date } — 각각 빈 값·null 허용)
 *      ① 남은 km   : interval.km 과 last.km 이 모두 있을 때만
 *                    dueKm = last.km + interval.km, remainingKm = dueKm − odoKm (음수면 초과)
 *      ② 날짜 기준 : interval.months 와 last.date 가 모두 있으면 dateDue = addMonths(last.date, interval.months)
 *      ③ km 기준 예상일: remainingKm 이 있으면 kmPredDate = 오늘 + round(remainingKm ÷ monthlyKm × 30.4375)일
 *                    (remainingKm ≤ 0 이면 오늘)
 *      ④ 예상 교체일(predictedDate) = dateDue 와 kmPredDate 중 더 이른 날 (하나만 있으면 그것)
 *                    daysLeft = daysBetween(오늘, predictedDate)  (음수 = 지남)
 *      ⑤ 신호등(level)
 *                    remainingKm ≤ 0  또는  daysLeft ≤ 0            → urgent (교체 시급 🔴)
 *                    remainingKm ≤ interval.km × 0.10  또는  daysLeft ≤ 30 → soon (곧 점검 🟡)
 *                    그 밖                                           → ok (여유 🟢)
 *                    마지막 교체 km·날짜가 모두 비면                    → unknown (미입력 ⚪)
 *                    주기가 있는 축의 입력이 없어 계산할 수 없으면(예: 12개월 주기 소모품에 km만 입력) → unknown
 *                    입력값이 잘못되면                                  → invalid (확인 필요, field·error)
 *  · 요약 (evaluateAll)
 *      counts = 수준별 개수, 도래 항목 = soon + urgent, dueCost = 도래 항목의 선택한 구분(국산/수입) 비용 범위 합
 *      next = 예상 교체일이 있는 항목 중 가장 이른 날 (같은 날이면 urgent > soon > ok, 그다음 화면 순서)
 *  · 정비 이력 기록장 (localStorage, 키 carMaintenance.v1)
 *      state = { v:1, fuel, origin, condition, odoKm, monthlyKm,
 *                items: { <itemId>: { km: number|null, date: 'YYYY-MM-DD'|null } },
 *                records: [{ id, date, itemId, name, odoKm, cost, memo, createdAt }] }
 *      기록 입력: 날짜(필수, 오늘 이후 금지, 2000-01-01 이상) · 소모품(13종 또는 other=기타 정비) ·
 *                주행거리(선택, 0~999,999km 정수) · 비용(선택, 0~10,000,000원 정수, 쉼표 허용) · 메모(선택, 40자)
 *      id = 'svc-<YYYYMMDD>-<k>' (같은 날짜 기록에 k = 1, 2, …). 날짜·저장시각 오름차순, 최대 1000개(최신만 유지)
 *      이력 추가 시(applyRecordToItems) 해당 소모품의 마지막 교체 km·날짜를 기록 값으로 덮어쓴다.
 *  · CSV: UTF-8 BOM + CRLF, 날짜 오름차순, 헤더 '날짜,소모품,주행거리(km),비용(원),메모', 빈 값은 빈 칸, 따옴표 처리
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'car-maintenance';
  var DATA_DATE = '2027-01-01';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var DAYS_PER_MONTH = 30.4375;
  var DAY_MS = 86400000;

  var ODO_MIN = 0, ODO_MAX = 999999, DEFAULT_ODO = 50000;
  var MONTHLY_MIN = 10, MONTHLY_MAX = 10000, DEFAULT_MONTHLY = 1000;
  var DEFAULT_FUEL = 'gasoline';
  var DEFAULT_ORIGIN = 'domestic';
  var DEFAULT_CONDITION = 'normal';
  var SOON_KM_RATIO = 0.10;
  var SOON_DAYS = 30;

  var MAX_RECORDS = 1000;
  var MAX_MEMO = 40;
  var MAX_COST = 10000000;
  var OTHER_ITEM = 'other';
  var OTHER_NAME = '기타 정비';

  var FUELS = [
    { id: 'gasoline', label: '가솔린', short: '가솔린' },
    { id: 'diesel', label: '디젤', short: '디젤' },
    { id: 'hybrid', label: '하이브리드', short: '하이브리드' },
    { id: 'ev', label: '전기차', short: '전기차' }
  ];
  var ORIGINS = [
    { id: 'domestic', label: '국산차' },
    { id: 'import', label: '수입차' }
  ];
  var CONDITIONS = [
    { id: 'normal', label: '일반' },
    { id: 'severe', label: '가혹(시내·단거리)' }
  ];
  var LEVELS = [
    { id: 'ok', label: '여유', light: '🟢' },
    { id: 'soon', label: '곧 점검', light: '🟡' },
    { id: 'urgent', label: '교체 시급', light: '🔴' },
    { id: 'unknown', label: '미입력', light: '⚪' },
    { id: 'invalid', label: '확인 필요', light: '⚠️' }
  ];

  function iv(km, months) { return { km: km, months: months }; }

  /* 소모품 13종 — 일반 제조사 매뉴얼 평균치(참고값) */
  var ITEMS = [
    {
      id: 'engine-oil', name: '엔진오일·오일필터', emoji: '🛢️',
      fuels: ['gasoline', 'diesel', 'hybrid'],
      interval: { gasoline: iv(15000, 12), diesel: iv(10000, 12), hybrid: iv(10000, 12) },
      severe: { gasoline: iv(7500, 6), diesel: iv(5000, 6), hybrid: iv(5000, 6) },
      cost: { domestic: [50000, 90000], import: [90000, 160000] },
      tip: '합성유·주행 습관에 따라 달라져요. 오일필터도 함께 교체하는 경우가 많아요.'
    },
    {
      id: 'cabin-filter', name: '에어컨(캐빈) 필터', emoji: '🌬️',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(15000, 12), diesel: iv(15000, 12), hybrid: iv(15000, 12), ev: iv(15000, 12) },
      severe: { gasoline: iv(10000, 6), diesel: iv(10000, 6), hybrid: iv(10000, 6), ev: iv(10000, 6) },
      cost: { domestic: [20000, 30000], import: [30000, 70000] },
      tip: '미세먼지·꽃가루가 많은 계절에는 조금 일찍 교체하면 쾌적해요.'
    },
    {
      id: 'air-filter', name: '에어클리너', emoji: '💨',
      fuels: ['gasoline', 'diesel', 'hybrid'],
      interval: { gasoline: iv(30000, 24), diesel: iv(30000, 24), hybrid: iv(30000, 24) },
      severe: { gasoline: iv(15000, 12), diesel: iv(15000, 12), hybrid: iv(15000, 12) },
      cost: { domestic: [20000, 30000], import: [30000, 60000] },
      tip: '먼지 많은 길을 자주 달리면 일찍 점검해요.'
    },
    {
      id: 'wiper', name: '와이퍼 블레이드', emoji: '🌧️',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(null, 12), diesel: iv(null, 12), hybrid: iv(null, 12), ev: iv(null, 12) },
      severe: { gasoline: iv(null, 6), diesel: iv(null, 6), hybrid: iv(null, 6), ev: iv(null, 6) },
      cost: { domestic: [20000, 30000], import: [30000, 60000] },
      tip: '빗물이 번지거나 소리가 나면 주기와 상관없이 교체해요.'
    },
    {
      id: 'brake-fluid', name: '브레이크액', emoji: '🛑',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(40000, 24), diesel: iv(40000, 24), hybrid: iv(40000, 24), ev: iv(40000, 24) },
      severe: { gasoline: iv(20000, 12), diesel: iv(20000, 12), hybrid: iv(20000, 12), ev: iv(20000, 12) },
      cost: { domestic: [30000, 60000], import: [60000, 120000] },
      tip: '수분이 섞이면 제동력이 떨어질 수 있어요.'
    },
    {
      id: 'brake-pad-front', name: '브레이크 패드(앞)', emoji: '🛞',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(40000, 36), diesel: iv(40000, 36), hybrid: iv(40000, 36), ev: iv(60000, 48) },
      severe: { gasoline: iv(30000, 24), diesel: iv(30000, 24), hybrid: iv(30000, 24), ev: iv(45000, 36) },
      cost: { domestic: [60000, 120000], import: [120000, 250000] },
      tip: '브레이크를 밟을 때 끽끽 소리·진동이 있으면 바로 점검해요.'
    },
    {
      id: 'brake-pad-rear', name: '브레이크 패드(뒤)', emoji: '🛞',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(60000, 48), diesel: iv(60000, 48), hybrid: iv(60000, 48), ev: iv(80000, 60) },
      severe: { gasoline: iv(40000, 36), diesel: iv(40000, 36), hybrid: iv(40000, 36), ev: iv(60000, 48) },
      cost: { domestic: [50000, 100000], import: [100000, 220000] },
      tip: '전자식 주차브레이크 차량은 뒤 패드가 더 빨리 닳기도 해요.'
    },
    {
      id: 'tire-rotation', name: '타이어 위치교환', emoji: '🔄',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(10000, 12), diesel: iv(10000, 12), hybrid: iv(10000, 12), ev: iv(10000, 12) },
      severe: { gasoline: iv(8000, 12), diesel: iv(8000, 12), hybrid: iv(8000, 12), ev: iv(8000, 12) },
      cost: { domestic: [20000, 40000], import: [30000, 60000] },
      tip: '앞뒤 타이어 마모를 고르게 해 주는 작업이에요.'
    },
    {
      id: 'tire-replace', name: '타이어 교체', emoji: '🛞',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(50000, 60), diesel: iv(50000, 60), hybrid: iv(50000, 60), ev: iv(50000, 60) },
      severe: { gasoline: iv(40000, 48), diesel: iv(40000, 48), hybrid: iv(40000, 48), ev: iv(40000, 48) },
      cost: { domestic: [400000, 600000], import: [700000, 1200000] },
      tip: '트레드 마모 표시와 제조 후 5~6년 경과 여부를 함께 봐요.'
    },
    {
      id: 'battery-12v', name: '12V 배터리', emoji: '🔋',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(null, 36), diesel: iv(null, 36), hybrid: iv(null, 36), ev: iv(null, 36) },
      severe: { gasoline: iv(null, 24), diesel: iv(null, 24), hybrid: iv(null, 24), ev: iv(null, 24) },
      cost: { domestic: [80000, 140000], import: [140000, 300000] },
      tip: '시동이 늦게 걸리거나 실내등이 어두우면 점검해요.'
    },
    {
      id: 'coolant', name: '냉각수(부동액)', emoji: '🧊',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      interval: { gasoline: iv(40000, 24), diesel: iv(40000, 24), hybrid: iv(40000, 24), ev: iv(60000, 36) },
      severe: { gasoline: iv(30000, 24), diesel: iv(30000, 24), hybrid: iv(30000, 24), ev: iv(40000, 24) },
      cost: { domestic: [60000, 120000], import: [100000, 200000] },
      tip: '부동액 농도와 누수 여부를 함께 점검해요.'
    },
    {
      id: 'trans-oil', name: '미션오일(변속기)', emoji: '⚙️',
      fuels: ['gasoline', 'diesel', 'hybrid', 'ev'],
      nameByFuel: { ev: '감속기 오일' },
      interval: { gasoline: iv(60000, 48), diesel: iv(60000, 48), hybrid: iv(60000, 48), ev: iv(60000, 36) },
      severe: { gasoline: iv(40000, 36), diesel: iv(40000, 36), hybrid: iv(40000, 36), ev: iv(40000, 24) },
      cost: { domestic: [80000, 150000], import: [150000, 300000] },
      tip: '변속기 종류(자동·CVT·DCT)에 따라 오일 규격이 달라요. 전기차는 감속기 오일입니다.'
    },
    {
      id: 'spark-plug', name: '점화플러그', emoji: '⚡',
      fuels: ['gasoline', 'hybrid'],
      interval: { gasoline: iv(60000, 48), hybrid: iv(80000, 60) },
      severe: { gasoline: iv(40000, 36), hybrid: iv(50000, 48) },
      cost: { domestic: [40000, 80000], import: [80000, 180000] },
      tip: '시동 불량·출력 저하·연비 하락이 느껴지면 점검해요.'
    }
  ];

  /* ══════════════════════════════════════════════════════════════
   * 날짜·숫자 도우미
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

  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key).trim());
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
    dt.setUTCDate(dt.getUTCDate() + Math.round(Number(n) || 0));
    return keyOf(dt);
  }
  /** 달력 개월 더하기 — 대상 달에 없는 날짜는 말일로 맞춘다(2026-01-31 + 1 → 2026-02-28) */
  function addMonths(key, months) {
    var dt = parseKey(key);
    if (!dt) return '';
    var m = Math.round(Number(months) || 0);
    var y = dt.getUTCFullYear(), mo = dt.getUTCMonth(), d = dt.getUTCDate();
    var total = y * 12 + mo + m;
    var ny = Math.floor(total / 12), nm = total - ny * 12; // nm: 0~11
    var lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    var nd = Math.min(d, lastDay);
    return ny + '-' + pad2(nm + 1) + '-' + pad2(nd);
  }
  /** b − a 일수 (정수) */
  function daysBetween(a, b) {
    var da = parseKey(a), db = parseKey(b);
    if (!da || !db) return null;
    return Math.round((db.getTime() - da.getTime()) / DAY_MS);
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

  /** 1234567 → '1,234,567' */
  function fmtNum(n) {
    var v = Number(n);
    if (!isFinite(v)) return '';
    var neg = v < 0;
    var s = String(Math.abs(Math.round(v)));
    var out = '';
    while (s.length > 3) {
      out = ',' + s.slice(-3) + out;
      s = s.slice(0, -3);
    }
    out = s + out;
    return (neg ? '-' : '') + out;
  }
  /** 원 단위를 '만' 단위로: 160000 → '16만', 25000 → '2.5만' */
  function fmtMan(n) {
    var v = Number(n) / 10000;
    var r = Math.round(v * 10) / 10;
    return (Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1)) + '만';
  }
  /** 비용 범위: [50000, 90000] → '5~9만 원', [15000,15000] → '1.5만 원' */
  function fmtWonRange(lo, hi) {
    var a = Number(lo), b = Number(hi);
    if (!isFinite(a) || !isFinite(b)) return '';
    if (a === b) return fmtMan(a) + ' 원';
    var r = Math.round(a / 10000 * 10) / 10;
    var loTxt = String(r);
    return loTxt + '~' + fmtMan(b) + ' 원';
  }
  /** 원 단위 정확 표기: 185000 → '185,000원' */
  function fmtWonExact(n) { return fmtNum(n) + '원'; }
  /** D-day 문자열: 120 → 'D-120', 0 → 'D-DAY', -5 → 'D+5' */
  function fmtDday(daysLeft) {
    if (daysLeft === null || daysLeft === undefined || !isFinite(Number(daysLeft))) return '';
    var d = Math.round(Number(daysLeft));
    if (d > 0) return 'D-' + d;
    if (d === 0) return 'D-DAY';
    return 'D+' + Math.abs(d);
  }
  function fmtKm(n) {
    var v = Number(n);
    if (!isFinite(v)) return '';
    return fmtNum(v) + 'km';
  }

  /* ══════════════════════════════════════════════════════════════
   * 값 검증
   * ══════════════════════════════════════════════════════════════ */
  function cleanDigits(v) { return String(v == null ? '' : v).replace(/[,\s]/g, ''); }

  var ODO_ERR = '누적 주행거리는 0~999,999km 사이 정수로 넣어 주세요.';
  var MONTHLY_ERR = '월평균 주행거리는 10~10,000km 사이 정수로 넣어 주세요.';

  function validateOdo(v) {
    var s = cleanDigits(v);
    if (!/^\d{1,6}$/.test(s)) return { ok: false, error: ODO_ERR };
    var n = Number(s);
    if (n < ODO_MIN || n > ODO_MAX) return { ok: false, error: ODO_ERR };
    return { ok: true, value: n };
  }
  function validateMonthly(v) {
    var s = cleanDigits(v);
    if (!/^\d{1,5}$/.test(s)) return { ok: false, error: MONTHLY_ERR };
    var n = Number(s);
    if (n < MONTHLY_MIN || n > MONTHLY_MAX) return { ok: false, error: MONTHLY_ERR };
    return { ok: true, value: n };
  }
  /**
   * 마지막 교체 주행거리 — 빈 값은 null 로 통과.
   * odoKm 이 유효한 숫자면 lastKm > odoKm 을 오류로 본다.
   */
  function validateLastKm(v, odoKm) {
    var s = cleanDigits(v);
    if (s === '') return { ok: true, value: null };
    if (!/^\d{1,6}$/.test(s)) return { ok: false, error: '마지막 교체 주행거리는 0~999,999km 사이 정수로 넣어 주세요.' };
    var n = Number(s);
    if (n < ODO_MIN || n > ODO_MAX) return { ok: false, error: '마지막 교체 주행거리는 0~999,999km 사이 정수로 넣어 주세요.' };
    var o = Number(odoKm);
    if (isFinite(o) && odoKm !== null && odoKm !== '' && n > o) {
      return { ok: false, error: '마지막 교체 주행거리가 현재 누적 주행거리보다 클 수 없어요.' };
    }
    return { ok: true, value: n };
  }
  /** 마지막 교체 날짜 — 빈 값은 null 로 통과, 오늘 이후는 오류 */
  function validateLastDate(v, todayKey) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return { ok: true, value: null };
    if (!isValidKey(s)) return { ok: false, error: '날짜를 YYYY-MM-DD 형식으로 넣어 주세요.' };
    if (s < '2000-01-01') return { ok: false, error: '날짜를 다시 확인해 주세요.' };
    if (isValidKey(todayKey) && s > todayKey) return { ok: false, error: '오늘 이후 날짜는 넣을 수 없어요.' };
    return { ok: true, value: s };
  }
  function validateFuel(id) {
    for (var i = 0; i < FUELS.length; i++) if (FUELS[i].id === id) return { ok: true, value: id };
    return { ok: false, error: '연료 구분을 골라 주세요.' };
  }
  function validateOrigin(id) {
    for (var i = 0; i < ORIGINS.length; i++) if (ORIGINS[i].id === id) return { ok: true, value: id };
    return { ok: false, error: '국산차·수입차 구분을 골라 주세요.' };
  }
  function validateCondition(id) {
    for (var i = 0; i < CONDITIONS.length; i++) if (CONDITIONS[i].id === id) return { ok: true, value: id };
    return { ok: false, error: '주행 조건을 골라 주세요.' };
  }
  function labelOf(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label;
    return '';
  }

  /* ══════════════════════════════════════════════════════════════
   * 소모품 정의 조회
   * ══════════════════════════════════════════════════════════════ */
  function itemById(id) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i];
    return null;
  }
  function itemDisplayName(item, fuel) {
    if (!item) return '';
    if (item.nameByFuel && item.nameByFuel[fuel]) return item.nameByFuel[fuel];
    return item.name;
  }
  function itemsForFuel(fuel) {
    return ITEMS.filter(function (it) { return it.fuels.indexOf(fuel) >= 0; });
  }
  /** 적용 주기 — 해당 연료에 소모품이 없으면 null */
  function intervalFor(itemId, fuel, condition) {
    var it = itemById(itemId);
    if (!it || it.fuels.indexOf(fuel) < 0) return null;
    var sev = condition === 'severe' && it.severe && it.severe[fuel];
    var src = sev || it.interval[fuel];
    if (!src) return null;
    return { km: src.km === undefined ? null : src.km, months: src.months === undefined ? null : src.months };
  }
  function costsFor(itemId) {
    var it = itemById(itemId);
    if (!it) return null;
    return { domestic: it.cost.domestic.slice(), import: it.cost.import.slice() };
  }
  function costPickFor(itemId, origin) {
    var it = itemById(itemId);
    if (!it) return null;
    var c = origin === 'import' ? it.cost.import : it.cost.domestic;
    return [c[0], c[1]];
  }

  /* ══════════════════════════════════════════════════════════════
   * 소모품 1개 계산
   * ══════════════════════════════════════════════════════════════ */
  /**
   * @param {string} itemId
   * @param {{km?:*, date?:*}} lastRaw  마지막 교체 km·날짜 (문자열/숫자/null)
   * @param {{fuel, condition, origin, odoKm, monthlyKm, todayKey}} ctx  odoKm·monthlyKm 은 이미 검증된 숫자
   */
  function evaluateItem(itemId, lastRaw, ctx) {
    var it = itemById(itemId);
    if (!it) return { id: itemId, level: 'invalid', field: 'item', error: '없는 소모품입니다.' };
    var c = ctx || {};
    var interval = intervalFor(itemId, c.fuel, c.condition);
    var base = {
      id: it.id,
      name: itemDisplayName(it, c.fuel),
      emoji: it.emoji,
      interval: interval || { km: null, months: null },
      lastKm: null,
      lastDate: null,
      remainingKm: null,
      dueKm: null,
      dateDue: null,
      kmPredDate: null,
      predictedDate: null,
      daysLeft: null,
      costDomestic: it.cost.domestic.slice(),
      costImport: it.cost.import.slice(),
      field: null,
      error: null
    };
    if (!interval) {
      base.level = 'invalid';
      base.field = 'item';
      base.error = '이 연료 구분에 해당하지 않는 소모품입니다.';
      return base;
    }
    var raw = lastRaw || {};
    var kmV = validateLastKm(raw.km, c.odoKm);
    if (!kmV.ok) {
      base.level = 'invalid'; base.field = 'km'; base.error = kmV.error;
      return base;
    }
    var dtV = validateLastDate(raw.date, c.todayKey);
    if (!dtV.ok) {
      base.level = 'invalid'; base.field = 'date'; base.error = dtV.error;
      return base;
    }
    base.lastKm = kmV.value;
    base.lastDate = dtV.value;
    if (kmV.value === null && dtV.value === null) {
      base.level = 'unknown';
      return base;
    }

    var remainingKm = null, dueKm = null, kmPredDate = null, dateDue = null, daysLeft = null;
    if (interval.km !== null && kmV.value !== null) {
      dueKm = kmV.value + interval.km;
      remainingKm = dueKm - Number(c.odoKm);
      if (remainingKm <= 0) kmPredDate = c.todayKey;
      else kmPredDate = addDays(c.todayKey, Math.round(remainingKm / Number(c.monthlyKm) * DAYS_PER_MONTH));
    }
    if (interval.months !== null && dtV.value !== null) {
      dateDue = addMonths(dtV.value, interval.months);
    }
    var predicted = null;
    if (dateDue && kmPredDate) predicted = dateDue < kmPredDate ? dateDue : kmPredDate;
    else predicted = dateDue || kmPredDate || null;
    if (predicted) daysLeft = daysBetween(c.todayKey, predicted);
    base.remainingKm = remainingKm;
    base.dueKm = dueKm;
    base.dateDue = dateDue;
    base.kmPredDate = kmPredDate;
    base.predictedDate = predicted;
    base.daysLeft = daysLeft;
    /* 주기가 있는 축의 입력이 없어 계산할 수 없을 때(예: 12개월 주기 소모품에 km만 입력) → 미입력 */
    if (predicted === null) {
      base.level = 'unknown';
      return base;
    }

    var urgent = (remainingKm !== null && remainingKm <= 0) || (daysLeft !== null && daysLeft <= 0);
    var soon = false;
    if (!urgent) {
      if (remainingKm !== null && interval.km !== null && remainingKm <= interval.km * SOON_KM_RATIO) soon = true;
      if (daysLeft !== null && daysLeft <= SOON_DAYS) soon = true;
    }
    base.level = urgent ? 'urgent' : (soon ? 'soon' : 'ok');
    return base;
  }

  /**
   * 전체 대시보드 — 입력 검증 + 적용 소모품 전부 계산 + 요약
   * @param state  { fuel, origin, condition, odoKm, monthlyKm, items }
   * @param todayKey 'YYYY-MM-DD'
   */
  function evaluateAll(state, todayKey) {
    var s = state || {};
    if (!isValidKey(todayKey)) return { ok: false, field: 'todayKey', error: '오늘 날짜를 확인할 수 없습니다.' };
    var f = validateFuel(s.fuel);
    if (!f.ok) return { ok: false, field: 'fuel', error: f.error };
    var o = validateOrigin(s.origin);
    if (!o.ok) return { ok: false, field: 'origin', error: o.error };
    var cd = validateCondition(s.condition);
    if (!cd.ok) return { ok: false, field: 'condition', error: cd.error };
    var odo = validateOdo(s.odoKm);
    if (!odo.ok) return { ok: false, field: 'odoKm', error: odo.error };
    var mon = validateMonthly(s.monthlyKm);
    if (!mon.ok) return { ok: false, field: 'monthlyKm', error: mon.error };

    var ctx = {
      fuel: f.value, origin: o.value, condition: cd.value,
      odoKm: odo.value, monthlyKm: mon.value, todayKey: todayKey
    };
    var rawItems = (s.items && typeof s.items === 'object') ? s.items : {};
    var list = itemsForFuel(ctx.fuel);
    var results = [];
    var counts = { ok: 0, soon: 0, urgent: 0, unknown: 0, invalid: 0 };
    var entered = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var r = evaluateItem(it.id, rawItems[it.id] || {}, ctx);
      r.pick = costPickFor(it.id, ctx.origin);
      results.push(r);
      counts[r.level] = (counts[r.level] || 0) + 1;
      if (r.level !== 'unknown' && r.level !== 'invalid') entered++;
    }

    var dueItems = results.filter(function (r) { return r.level === 'soon' || r.level === 'urgent'; });
    var costLo = 0, costHi = 0;
    for (var d = 0; d < dueItems.length; d++) {
      costLo += dueItems[d].pick[0];
      costHi += dueItems[d].pick[1];
    }

    var next = null;
    var rank = { urgent: 0, soon: 1, ok: 2 };
    for (var k = 0; k < results.length; k++) {
      var rk = results[k];
      if (!rk.predictedDate) continue;
      if (!next) { next = rk; continue; }
      if (rk.predictedDate < next.predictedDate) next = rk;
      else if (rk.predictedDate === next.predictedDate) {
        if (rank[rk.level] < rank[next.level]) next = rk;
        // 같은 날·같은 수준이면 화면 순서(먼저 나온 항목) 유지
      }
    }

    return {
      ok: true,
      todayKey: todayKey,
      fuel: ctx.fuel, origin: ctx.origin, condition: ctx.condition,
      odoKm: ctx.odoKm, monthlyKm: ctx.monthlyKm,
      items: results,
      counts: counts,
      applicableCount: list.length,
      enteredCount: entered,
      dueCount: dueItems.length,
      dueIds: dueItems.map(function (r) { return r.id; }),
      dueCost: { lo: costLo, hi: costHi },
      next: next ? {
        id: next.id, name: next.name, level: next.level,
        predictedDate: next.predictedDate, daysLeft: next.daysLeft,
        remainingKm: next.remainingKm, pick: next.pick
      } : null
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 정비 이력 기록장
   * ══════════════════════════════════════════════════════════════ */
  function cleanMemo(s) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    if (t.length > MAX_MEMO) t = t.slice(0, MAX_MEMO);
    return t;
  }
  function cleanName(s) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    if (t.length > 30) t = t.slice(0, 30);
    return t;
  }
  function recordName(itemId, fuel) {
    var it = itemById(itemId);
    if (!it) return OTHER_NAME;
    return itemDisplayName(it, fuel);
  }
  function validItemId(id) {
    if (id === OTHER_ITEM) return true;
    return !!itemById(id);
  }
  function validateOdoOpt(v) {
    var s = cleanDigits(v);
    if (s === '') return { ok: true, value: null };
    if (!/^\d{1,6}$/.test(s)) return { ok: false, error: '주행거리는 0~999,999km 사이 정수로 넣어 주세요.' };
    var n = Number(s);
    if (n < 0 || n > ODO_MAX) return { ok: false, error: '주행거리는 0~999,999km 사이 정수로 넣어 주세요.' };
    return { ok: true, value: n };
  }
  function validateCost(v) {
    var s = cleanDigits(v);
    if (s === '') return { ok: true, value: null };
    if (!/^\d{1,8}$/.test(s)) return { ok: false, error: '비용은 0~10,000,000원 사이 정수로 넣어 주세요.' };
    var n = Number(s);
    if (n < 0 || n > MAX_COST) return { ok: false, error: '비용은 0~10,000,000원 사이 정수로 넣어 주세요.' };
    return { ok: true, value: n };
  }

  function idBase(date) { return 'svc-' + String(date).replace(/-/g, ''); }
  function nextRecordId(records, date) {
    var base = idBase(date);
    var used = {};
    (Array.isArray(records) ? records : []).forEach(function (r) { if (r && r.id) used[r.id] = 1; });
    var k = 1;
    while (used[base + '-' + k]) k++;
    return base + '-' + k;
  }
  function cmpRecord(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    var ac = Number(a.createdAt) || 0, bc = Number(b.createdAt) || 0;
    if (ac !== bc) return ac - bc;
    if (a.id !== b.id) return a.id < b.id ? -1 : 1;
    return 0;
  }

  /**
   * 이력 입력값 검증 → { ok:true, item } 또는 { ok:false, field, error }
   * @param {{date, itemId, odoKm, cost, memo}} input
   * @param {number} now ms 타임스탬프
   * @param {string} todayKey 오늘 날짜 키
   * @param {Array} existing 기존 기록
   * @param {string} fuel 연료(이름 표시용)
   */
  function buildRecord(input, now, todayKey, existing, fuel) {
    var o = input || {};
    var date = String(o.date == null ? '' : o.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidKey(date)) {
      return { ok: false, field: 'date', error: '날짜를 YYYY-MM-DD 형식으로 넣어 주세요.' };
    }
    if (date < '2000-01-01') return { ok: false, field: 'date', error: '날짜를 다시 확인해 주세요.' };
    if (isValidKey(todayKey) && date > todayKey) {
      return { ok: false, field: 'date', error: '오늘 이후 날짜는 기록할 수 없어요.' };
    }
    var itemId = String(o.itemId == null ? '' : o.itemId).trim();
    if (!validItemId(itemId)) return { ok: false, field: 'itemId', error: '정비한 소모품을 골라 주세요.' };
    var odo = validateOdoOpt(o.odoKm);
    if (!odo.ok) return { ok: false, field: 'odoKm', error: odo.error };
    var cost = validateCost(o.cost);
    if (!cost.ok) return { ok: false, field: 'cost', error: cost.error };
    var stamp = Number(now) || 0;
    var item = {
      id: nextRecordId(existing, date),
      date: date,
      itemId: itemId,
      name: recordName(itemId, fuel),
      odoKm: odo.value,
      cost: cost.value,
      memo: cleanMemo(o.memo),
      createdAt: stamp
    };
    return { ok: true, item: item };
  }

  function findRecord(records, id) {
    var list = Array.isArray(records) ? records : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  function sortRecordsAsc(records) {
    return (Array.isArray(records) ? records.slice() : []).filter(Boolean).sort(cmpRecord);
  }
  function sortRecordsDesc(records) {
    return sortRecordsAsc(records).reverse();
  }
  function addRecord(records, item) {
    var list = (Array.isArray(records) ? records : []).filter(function (r) { return r && r.id !== item.id; });
    list.push(item);
    list = sortRecordsAsc(list);
    if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS);
    return list;
  }
  function deleteRecord(records, id) {
    return (Array.isArray(records) ? records : []).filter(function (r) { return r && r.id !== id; });
  }
  function recordsCostSum(records) {
    var s = 0;
    (Array.isArray(records) ? records : []).forEach(function (r) {
      if (r && r.cost !== null && r.cost !== undefined && isFinite(Number(r.cost))) s += Number(r.cost);
    });
    return s;
  }
  /** 이력 1건을 소모품의 마지막 교체 정보에 반영한 새 items 객체 */
  function applyRecordToItems(items, rec) {
    var out = {};
    var src = (items && typeof items === 'object') ? items : {};
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) {
      var v = src[k] || {};
      out[k] = { km: v.km === undefined ? null : v.km, date: v.date === undefined ? null : v.date };
    }
    if (rec && itemById(rec.itemId)) {
      out[rec.itemId] = {
        km: (rec.odoKm === undefined ? null : rec.odoKm),
        date: rec.date || null
      };
    }
    return out;
  }

  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var date = String(r.date == null ? '' : r.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidKey(date)) return null;
    if (date < '2000-01-01' || date > '2100-12-31') return null;
    var itemId = validItemId(String(r.itemId == null ? '' : r.itemId)) ? String(r.itemId) : OTHER_ITEM;
    var odo = validateOdoOpt(r.odoKm);
    var cost = validateCost(r.cost);
    var created = Number(r.createdAt);
    var name = cleanName(r.name) || (itemId === OTHER_ITEM ? OTHER_NAME : itemById(itemId).name);
    return {
      id: '',
      date: date,
      itemId: itemId,
      name: name,
      odoKm: odo.ok ? odo.value : null,
      cost: cost.ok ? cost.value : null,
      memo: cleanMemo(r.memo),
      createdAt: isFinite(created) && created > 0 ? Math.floor(created) : 0
    };
  }

  function defaultState() {
    return {
      v: 1, fuel: DEFAULT_FUEL, origin: DEFAULT_ORIGIN, condition: DEFAULT_CONDITION,
      odoKm: DEFAULT_ODO, monthlyKm: DEFAULT_MONTHLY, items: {}, records: []
    };
  }

  function sanitizeState(obj) {
    var src = (obj && typeof obj === 'object') ? obj : {};
    var fuel = validateFuel(src.fuel).ok ? src.fuel : DEFAULT_FUEL;
    var origin = validateOrigin(src.origin).ok ? src.origin : DEFAULT_ORIGIN;
    var condition = validateCondition(src.condition).ok ? src.condition : DEFAULT_CONDITION;
    var odo = validateOdo(src.odoKm);
    var odoKm = odo.ok ? odo.value : DEFAULT_ODO;
    var mon = validateMonthly(src.monthlyKm);
    var monthlyKm = mon.ok ? mon.value : DEFAULT_MONTHLY;

    var items = {};
    var srcItems = (src.items && typeof src.items === 'object') ? src.items : {};
    for (var i = 0; i < ITEMS.length; i++) {
      var id = ITEMS[i].id;
      var raw = srcItems[id];
      if (!raw || typeof raw !== 'object') continue;
      var kmV = validateLastKm(raw.km, odoKm);
      var dtRaw = String(raw.date == null ? '' : raw.date).trim();
      var dateV = null;
      if (dtRaw !== '' && isValidKey(dtRaw) && dtRaw >= '2000-01-01' && dtRaw <= '2100-12-31') dateV = dtRaw;
      var kmV2 = kmV.ok ? kmV.value : null;
      if (kmV2 !== null || dateV !== null) items[id] = { km: kmV2, date: dateV };
    }

    var rawRecs = Array.isArray(src.records) ? src.records : [];
    var list = rawRecs.map(sanitizeRecord).filter(Boolean).sort(cmpRecord);
    if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS);
    var counters = {};
    list.forEach(function (r) {
      var base = idBase(r.date);
      counters[base] = (counters[base] || 0) + 1;
      r.id = base + '-' + counters[base];
    });
    return { v: 1, fuel: fuel, origin: origin, condition: condition, odoKm: odoKm, monthlyKm: monthlyKm, items: items, records: list };
  }

  /* ══════════════════════════════════════════════════════════════
   * CSV · 백업
   * ══════════════════════════════════════════════════════════════ */
  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\r\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }
  function toCsv(records) {
    var rows = sortRecordsAsc(records || []);
    var out = ['날짜,소모품,주행거리(km),비용(원),메모'];
    rows.forEach(function (r) {
      out.push([
        r.date,
        csvCell(r.name),
        (r.odoKm === null || r.odoKm === undefined) ? '' : String(r.odoKm),
        (r.cost === null || r.cost === undefined) ? '' : String(r.cost),
        csvCell(r.memo)
      ].join(','));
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
    else if (obj.fuel && Array.isArray(obj.records)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    APP_SLUG: APP_SLUG,
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    DAYS_PER_MONTH: DAYS_PER_MONTH,
    ODO_MIN: ODO_MIN, ODO_MAX: ODO_MAX, DEFAULT_ODO: DEFAULT_ODO,
    MONTHLY_MIN: MONTHLY_MIN, MONTHLY_MAX: MONTHLY_MAX, DEFAULT_MONTHLY: DEFAULT_MONTHLY,
    DEFAULT_FUEL: DEFAULT_FUEL, DEFAULT_ORIGIN: DEFAULT_ORIGIN, DEFAULT_CONDITION: DEFAULT_CONDITION,
    SOON_KM_RATIO: SOON_KM_RATIO, SOON_DAYS: SOON_DAYS,
    MAX_RECORDS: MAX_RECORDS, MAX_MEMO: MAX_MEMO, MAX_COST: MAX_COST,
    OTHER_ITEM: OTHER_ITEM, OTHER_NAME: OTHER_NAME,
    FUELS: FUELS, ORIGINS: ORIGINS, CONDITIONS: CONDITIONS, LEVELS: LEVELS, ITEMS: ITEMS,

    pad2: pad2, kstKey: kstKey, kstHM: kstHM, parseKey: parseKey, isValidKey: isValidKey,
    keyOf: keyOf, addDays: addDays, addMonths: addMonths, daysBetween: daysBetween,
    weekdayOf: weekdayOf, fmtDateHuman: fmtDateHuman,
    fmtNum: fmtNum, fmtMan: fmtMan, fmtWonRange: fmtWonRange, fmtWonExact: fmtWonExact,
    fmtDday: fmtDday, fmtKm: fmtKm,

    validateOdo: validateOdo, validateMonthly: validateMonthly, validateLastKm: validateLastKm,
    validateLastDate: validateLastDate, validateFuel: validateFuel, validateOrigin: validateOrigin,
    validateCondition: validateCondition, labelOf: labelOf,

    itemById: itemById, itemDisplayName: itemDisplayName, itemsForFuel: itemsForFuel,
    intervalFor: intervalFor, costsFor: costsFor, costPickFor: costPickFor,
    evaluateItem: evaluateItem, evaluateAll: evaluateAll,

    cleanMemo: cleanMemo, cleanName: cleanName, recordName: recordName, validItemId: validItemId,
    validateOdoOpt: validateOdoOpt, validateCost: validateCost,
    idBase: idBase, nextRecordId: nextRecordId, cmpRecord: cmpRecord, buildRecord: buildRecord,
    findRecord: findRecord, sortRecordsAsc: sortRecordsAsc, sortRecordsDesc: sortRecordsDesc,
    addRecord: addRecord, deleteRecord: deleteRecord, recordsCostSum: recordsCostSum,
    applyRecordToItems: applyRecordToItems, sanitizeRecord: sanitizeRecord,
    defaultState: defaultState, sanitizeState: sanitizeState,
    csvCell: csvCell, toCsv: toCsv, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CarMaintenance = api;
})(typeof window !== 'undefined' ? window : globalThis);
