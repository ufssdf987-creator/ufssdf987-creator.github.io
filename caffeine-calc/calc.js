/*!
 * calc.js — 카페인 반감기·하루 섭취량 계산기 & 섭취 기록장 (113호 /caffeine-calc/)
 * ──────────────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.CaffeineCalc 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식(직접 구현 · math · datetime)으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 하루 최대 섭취 권고량 (식약처, 2026-10-20 보도자료·식품안전나라 기준)
 *      성인 400mg 이하 · 임산부 300mg 이하 · 어린이·청소년 체중 1kg당 2.5mg 이하.
 *      청소년 한도 = floor(체중kg × 2.5) mg (이하 기준이므로 소수점 아래는 버림. 60kg → 150mg).
 *  · 음료 프리셋 카페인 함량 (1회 기준 참고값)
 *      아메리카노 150mg(355mL 1잔, 식약처 가이드라인·스타벅스 톨 공식)
 *      카페라떼 75mg(355mL 1잔, 스타벅스 카페 라떼 톨 공식)
 *      콜드브루 155mg(355mL 1잔, 스타벅스 콜드 브루 톨 공식)
 *      녹차 22mg(티백 1개, 식약처), 에너지드링크 80mg(250mL 1캔, 식약처)
 *      박카스 30mg(1병, 동아제약 공식), 콜라 25mg(250mL 1캔, 식약처)
 *      디카페인 5mg(355mL 1잔, 디카페인 표시기준 90% 이상 제거·전문점 조사 15.7mg/L 참고)
 *  · 기록장 (localStorage, 키 caffeineCalc.v1)
 *      { v: 1, mode: 'adult'|'pregnant'|'youth', weightKg: 60, halfLifeH: 5, bed: '23:30',
 *        records: [{ id, date, time, name, mg, createdAt, updatedAt }] }
 *      날짜 YYYY-MM-DD(오늘 이후 금지, 2000-01-01 이상), 시각 HH:MM, 이름 1~20자(빈 값이면 '직접 입력'),
 *      카페인 0~1000mg 정수. 최대 1000개(최신 날짜·시각만 남김). 날짜·시각 오름차순 보관.
 *      id = 'rec-<YYYYMMDD>-<HHMM>-<k>' — 같은 날짜·시각 기록에 k = 1, 2, … 로 붙인다.
 *  · 반감기 (시간): 기본 5시간, 4~6시간을 0.5시간 간격으로 고른다.
 *      남은 양(mg) = 마신 양 × 0.5 ^ (경과 시간 ÷ 반감기)
 *  · 취침 잔류량: 오늘 날짜 기록만 사용. 기록 시각부터 목표 취침 시각까지의 경과 분
 *      Δ = (취침분 − 기록분 + 1440) mod 1440   (취침 시각이 기록보다 이르면 다음 날 취침으로 보고 하루를 더한다)
 *      잔류량 = Σ mg × 0.5 ^ (Δ ÷ 60 ÷ 반감기)
 *  · 24시간 잔류 곡선: 목표 취침 시각을 오른쪽 끝(τ=0), 24시간 전을 왼쪽 끝(τ=1440분)으로 두고
 *      30분 간격 49개 표본. 표본 값 V(τ) = Σ [Δi ≥ τ] mg_i × 0.5 ^ ((Δi − τ) ÷ 60 ÷ 반감기)
 *      τ=0 이면 취침 잔류량과 정확히 같다.
 *  · 「지금 한 잔 더」 신호등 (기준 한 잔 = 아메리카노 150mg)
 *      지금 시각부터 취침까지 Δnow = (취침분 − 지금분 + 1440) mod 1440 분
 *      추가 잔류량 = 150 × 0.5 ^ (Δnow ÷ 60 ÷ 반감기)
 *      취침 잔류량(추가 후) = 취침 잔류량 + 추가 잔류량,  오늘 총량(추가 후) = 오늘 합계 + 150
 *      🔴 red    : 오늘 총량(추가 후) > 한도  또는  취침 잔류량(추가 후) ≥ 65mg
 *      🟡 yellow : 취침 잔류량(추가 후) ≥ 30mg  또는  오늘 총량(추가 후) > 한도 × 0.8
 *      🟢 green  : 그 밖
 *      (잠들기 6~8시간 전 카페인을 피하라는 일반 안내를 참고한 참고 기준이며 의료적 판정이 아니다.)
 *  · 오늘 요약: 오늘 날짜 기록의 합계 sum, 남은 양 remaining = 한도 − sum(음수 가능),
 *      초과 over = max(0, sum − 한도), 퍼센트 percent = floor(sum ÷ 한도 × 100 + 0.5).
 *      수준 level: 기록 0 → none, sum > 한도 → over, sum > 한도×0.8 → near, 그 밖 → ok.
 *  · CSV: UTF-8 BOM + CRLF, 날짜·시각 오름차순, 헤더 '날짜,시각,음료,카페인(mg)',
 *      쉼표·따옴표·줄바꿈이 있는 칸은 큰따옴표로 감싼다.
 */
(function (root) {
  'use strict';

  var APP_SLUG = 'caffeine-calc';
  var DATA_DATE = '2027-01-01';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var DAY_MIN = 1440;

  var ADULT_LIMIT = 400;
  var PREGNANT_LIMIT = 300;
  var YOUTH_PER_KG = 2.5;
  var WEIGHT_MIN = 10;
  var WEIGHT_MAX = 150;
  var DEFAULT_WEIGHT_KG = 60;
  var DEFAULT_MODE = 'adult';

  var DEFAULT_HALF_LIFE = 5;
  var HALF_LIFE_MIN = 4;
  var HALF_LIFE_MAX = 6;
  var HALF_LIFE_STEP = 0.5;
  var HALF_LIFE_OPTIONS = [4, 4.5, 5, 5.5, 6];
  var DEFAULT_BED = '23:30';

  var REF_CUP_MG = 150;
  var SIGNAL_RED_MG = 65;
  var SIGNAL_YELLOW_MG = 30;
  var NEAR_RATIO = 0.8;

  var MAX_MG = 1000;
  var MAX_RECORDS = 1000;
  var MAX_NAME = 20;
  var DEFAULT_NAME = '직접 입력';
  var CURVE_STEP_MIN = 30;

  var MODES = [
    { id: 'adult', label: '성인', limitMg: ADULT_LIMIT, short: '성인 400mg' },
    { id: 'pregnant', label: '임산부', limitMg: PREGNANT_LIMIT, short: '임산부 300mg' },
    { id: 'youth', label: '어린이·청소년', limitMg: null, short: '체중 × 2.5mg' }
  ];

  /* 1회 기준 카페인 함량 — 식약처 카페인 섭취 가이드라인·보도자료(2026-10-20),
     각사 공식 영양정보(스타벅스 코리아 톨 355mL), 동아제약 박카스 공식 FAQ 기준 참고값 */
  var DRINKS = [
    { id: 'americano', name: '아메리카노', emoji: '☕', mg: 150, serving: '355mL 1잔' },
    { id: 'latte', name: '카페라떼', emoji: '🥛', mg: 75, serving: '355mL 1잔' },
    { id: 'coldbrew', name: '콜드브루', emoji: '🧊', mg: 155, serving: '355mL 1잔' },
    { id: 'greentea', name: '녹차', emoji: '🍵', mg: 22, serving: '티백 1개' },
    { id: 'energy', name: '에너지드링크', emoji: '⚡', mg: 80, serving: '250mL 1캔' },
    { id: 'bacchus', name: '박카스', emoji: '💊', mg: 30, serving: '1병' },
    { id: 'cola', name: '콜라', emoji: '🥤', mg: 25, serving: '250mL 1캔' },
    { id: 'decaf', name: '디카페인', emoji: '🌙', mg: 5, serving: '355mL 1잔' }
  ];

  /* ══════════════════════════════════════════════════════════════
   * 날짜·시각·숫자 도우미
   * ══════════════════════════════════════════════════════════════ */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** ms 타임스탬프 → KST 'YYYY-MM-DD' (기기 시간대와 상관없이 결정적) */
  function kstKey(ms) {
    var d = new Date(Number(ms) + 9 * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  /** ms 타임스탬프 → KST 'HH:MM' */
  function kstHM(ms) {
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
  function weekdayOf(key) {
    var dt = parseKey(key);
    return dt ? WEEKDAYS[dt.getUTCDay()] : '';
  }
  function fmtDateHuman(key) {
    var dt = parseKey(key);
    if (!dt) return String(key == null ? '' : key);
    return (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일 (' + WEEKDAYS[dt.getUTCDay()] + ')';
  }

  /** 'HH:MM' (한 자리 시도 허용) → 0~1439 분. 잘못되면 null */
  function parseHM(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return h * 60 + mi;
  }
  /** 분(정수, 음수·1440 이상 가능) → 24시간 모듈로 'HH:MM' */
  function fmtHM(mins) {
    var n = Number(mins);
    if (!isFinite(n)) return '';
    var m = Math.round(n);
    m = ((m % DAY_MIN) + DAY_MIN) % DAY_MIN;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  /** 분 → '7시간 30분' · '45분' · '2시간' (음수·비숫자는 '') */
  function fmtDur(mins) {
    var n = Number(mins);
    if (!isFinite(n) || n < 0) return '';
    n = Math.round(n);
    var h = Math.floor(n / 60), m = n % 60;
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }
  function round1(x) { return Math.floor(x * 10 + 0.5) / 10; }
  /** mg 값 → 소수 첫째 자리까지(정수면 정수로) '68.3' · '150' · '0' */
  function fmtMg1(v) {
    var n = round1(v);
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return n.toFixed(1);
  }

  /* ══════════════════════════════════════════════════════════════
   * 1) 하루 권장량 (식약처 기준)
   * ══════════════════════════════════════════════════════════════ */
  var WEIGHT_ERR = '체중은 10~150kg 사이 정수로 넣어 주세요.';

  function validateWeight(v) {
    var s = String(v == null ? '' : v).trim();
    if (!/^\d{1,3}$/.test(s)) return { ok: false, error: WEIGHT_ERR };
    var n = Number(s);
    if (n < WEIGHT_MIN || n > WEIGHT_MAX) return { ok: false, error: WEIGHT_ERR };
    return { ok: true, value: n };
  }

  function modeInfo(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i];
    return null;
  }

  /**
   * 대상별 하루 최대 권장량
   * @param {string} mode  'adult' | 'pregnant' | 'youth'
   * @param {number|string} weightKg  youth 일 때만 사용
   */
  function limitFor(mode, weightKg) {
    var m = modeInfo(mode);
    if (!m) return { ok: false, field: 'mode', error: '대상 구분을 골라 주세요.' };
    if (m.id === 'adult') {
      return { ok: true, mode: 'adult', label: '성인', limitMg: ADULT_LIMIT,
        meta: '식약처 최대 일일 섭취 권고량 · 성인 400mg 이하' };
    }
    if (m.id === 'pregnant') {
      return { ok: true, mode: 'pregnant', label: '임산부', limitMg: PREGNANT_LIMIT,
        meta: '식약처 최대 일일 섭취 권고량 · 임산부 300mg 이하' };
    }
    var w = validateWeight(weightKg);
    if (!w.ok) return { ok: false, field: 'weight', error: w.error };
    var lim = Math.floor(w.value * YOUTH_PER_KG);
    return { ok: true, mode: 'youth', label: '어린이·청소년', weightKg: w.value, limitMg: lim,
      meta: '어린이·청소년 체중 1kg당 2.5mg 이하 · ' + w.value + 'kg × 2.5mg = ' + lim + 'mg' };
  }

  function validateHalfLife(v) {
    var n = Number(v);
    if (!isFinite(n) || n < HALF_LIFE_MIN || n > HALF_LIFE_MAX) {
      return { ok: false, error: '반감기는 4~6시간 사이에서 골라 주세요.' };
    }
    var steps = Math.round(n / HALF_LIFE_STEP);
    if (Math.abs(n - steps * HALF_LIFE_STEP) > 1e-9) {
      return { ok: false, error: '반감기는 0.5시간 간격으로 골라 주세요.' };
    }
    return { ok: true, value: n };
  }

  /* ══════════════════════════════════════════════════════════════
   * 2) 섭취 기록
   * ══════════════════════════════════════════════════════════════ */
  function cleanName(s) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    if (!t) t = DEFAULT_NAME;
    if (t.length > MAX_NAME) t = t.slice(0, MAX_NAME);
    return t;
  }

  function validateMg(v) {
    var s = String(v == null ? '' : v).trim();
    if (!/^\d{1,4}$/.test(s)) return { ok: false, error: '카페인 함량은 0~1000mg 사이 정수로 넣어 주세요.' };
    var n = Number(s);
    if (n < 0 || n > MAX_MG) return { ok: false, error: '카페인 함량은 0~1000mg 사이 정수로 넣어 주세요.' };
    return { ok: true, value: n };
  }

  function idBase(date, hm) { return 'rec-' + String(date).replace(/-/g, '') + '-' + hm.replace(':', ''); }

  function nextRecordId(records, date, hm) {
    var base = idBase(date, hm);
    var used = {};
    (Array.isArray(records) ? records : []).forEach(function (r) { if (r && r.id) used[r.id] = 1; });
    var k = 1;
    while (used[base + '-' + k]) k++;
    return base + '-' + k;
  }

  function cmpRecord(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.time !== b.time) return a.time < b.time ? -1 : 1;
    var ac = Number(a.createdAt) || 0, bc = Number(b.createdAt) || 0;
    if (ac !== bc) return ac - bc;
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    return (Number(a.mg) || 0) - (Number(b.mg) || 0);
  }

  /**
   * 기록 입력값 검증 → { ok:true, item } 또는 { ok:false, field, error }
   * @param {{date,time,name,mg}} input
   * @param {number} now  ms 타임스탬프 (createdAt/updatedAt)
   * @param {string} todayKey  오늘 날짜 키 (미래 날짜 거부용)
   * @param {Array} [existing]  기존 기록 (id 충돌 방지용)
   */
  function buildRecord(input, now, todayKey, existing) {
    var o = input || {};
    var date = String(o.date == null ? '' : o.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidKey(date)) {
      return { ok: false, field: 'date', error: '날짜를 YYYY-MM-DD 형식으로 넣어 주세요.' };
    }
    if (isValidKey(todayKey) && date > todayKey) {
      return { ok: false, field: 'date', error: '오늘 이후 날짜는 기록할 수 없어요.' };
    }
    if (date < '2000-01-01') {
      return { ok: false, field: 'date', error: '날짜를 다시 확인해 주세요.' };
    }
    var t = parseHM(o.time);
    if (t === null) return { ok: false, field: 'time', error: '시각을 HH:MM 형식으로 넣어 주세요.' };
    var mg = validateMg(o.mg);
    if (!mg.ok) return { ok: false, field: 'mg', error: mg.error };
    var hm = fmtHM(t);
    var stamp = Number(now) || 0;
    var item = {
      id: nextRecordId(existing, date, hm),
      date: date,
      time: hm,
      name: cleanName(o.name),
      mg: mg.value,
      createdAt: stamp,
      updatedAt: stamp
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
  /** 날짜·시각 오름차순으로 넣고 최근 MAX_RECORDS 개만 남김 */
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

  function sanitizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var date = String(r.date == null ? '' : r.date).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValidKey(date)) return null;
    if (date < '2000-01-01') return null;
    var t = parseHM(r.time);
    if (t === null) return null;
    var mg = validateMg(r.mg);
    if (!mg.ok) return null;
    var created = Number(r.createdAt), updated = Number(r.updatedAt);
    var c0 = isFinite(created) && created > 0 ? Math.floor(created) : 0;
    return {
      id: '',
      date: date,
      time: fmtHM(t),
      name: cleanName(r.name),
      mg: mg.value,
      createdAt: c0,
      updatedAt: isFinite(updated) && updated > 0 ? Math.floor(updated) : c0
    };
  }

  function defaultState() {
    return { v: 1, mode: DEFAULT_MODE, weightKg: DEFAULT_WEIGHT_KG, halfLifeH: DEFAULT_HALF_LIFE, bed: DEFAULT_BED, records: [] };
  }

  function sanitizeState(obj) {
    var src = (obj && typeof obj === 'object') ? obj : {};
    var mode = modeInfo(src.mode) ? src.mode : DEFAULT_MODE;
    var w = validateWeight(src.weightKg);
    var weightKg = w.ok ? w.value : DEFAULT_WEIGHT_KG;
    var hl = validateHalfLife(src.halfLifeH);
    var halfLifeH = hl.ok ? hl.value : DEFAULT_HALF_LIFE;
    var bedMin = parseHM(src.bed);
    var bed = bedMin === null ? DEFAULT_BED : fmtHM(bedMin);
    var raw = Array.isArray(src.records) ? src.records : [];
    var list = raw.map(sanitizeRecord).filter(Boolean).sort(cmpRecord);
    if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS);
    var counters = {};
    list.forEach(function (r) {
      var base = idBase(r.date, r.time);
      counters[base] = (counters[base] || 0) + 1;
      r.id = base + '-' + counters[base];
    });
    return { v: 1, mode: mode, weightKg: weightKg, halfLifeH: halfLifeH, bed: bed, records: list };
  }

  /* ══════════════════════════════════════════════════════════════
   * 3) 오늘 요약 · 반감기 · 취침 잔류량 · 곡선 · 신호등
   * ══════════════════════════════════════════════════════════════ */
  function todayRecords(records, todayKey) {
    if (!isValidKey(todayKey)) return [];
    return sortRecordsAsc(records).filter(function (r) { return r && r.date === todayKey; });
  }

  function sumOf(records) {
    var s = 0;
    (Array.isArray(records) ? records : []).forEach(function (r) { if (r) s += Number(r.mg) || 0; });
    return s;
  }

  /** 오늘(날짜 = todayKey) 기록 합계와 한도 비교 */
  function todaySummary(records, todayKey, limitMg) {
    var list = todayRecords(records, todayKey);
    var sum = sumOf(list);
    var limit = Number(limitMg);
    if (!isFinite(limit) || limit <= 0) limit = ADULT_LIMIT;
    var remaining = limit - sum;
    var over = sum > limit ? sum - limit : 0;
    var percent = Math.floor(sum / limit * 100 + 0.5);
    var level;
    if (!list.length) level = 'none';
    else if (sum > limit) level = 'over';
    else if (sum > limit * NEAR_RATIO) level = 'near';
    else level = 'ok';
    return {
      count: list.length,
      sum: sum,
      limit: limit,
      remaining: remaining,
      over: over,
      percent: percent,
      ratio: sum / limit,
      level: level
    };
  }

  /** from 시각에서 다음 to 시각까지의 경과 분 (0~1439) */
  function minutesUntil(fromHM, toHM) {
    var f = parseHM(fromHM), t = parseHM(toHM);
    if (f === null || t === null) return null;
    return ((t - f) % DAY_MIN + DAY_MIN) % DAY_MIN;
  }

  /** 반감기 감쇠: minutes 경과 후 남은 양 */
  function decay(mg, minutes, halfLifeH) {
    var m = Number(mg), d = Number(minutes), hl = Number(halfLifeH);
    if (!isFinite(m) || !isFinite(d) || !(hl > 0)) return 0;
    return m * Math.pow(0.5, d / 60 / hl);
  }

  /**
   * 목표 취침 시각의 체내 잔류량 — 오늘 날짜 기록만 반영
   * @returns {ok:false,...} 또는 {ok:true, bed, halfLifeH, count, sumMg, residual, residual1, items}
   */
  function residualAtBed(records, todayKey, bedHM, halfLifeH) {
    var bedMin = parseHM(bedHM);
    if (bedMin === null) return { ok: false, field: 'bed', error: '취침 시각을 HH:MM 형식으로 넣어 주세요.' };
    var hl = validateHalfLife(halfLifeH);
    if (!hl.ok) return { ok: false, field: 'half', error: hl.error };
    var bed = fmtHM(bedMin);
    var list = todayRecords(records, todayKey);
    var raw = 0;
    var items = [];
    list.forEach(function (r) {
      var d = ((bedMin - parseHM(r.time)) % DAY_MIN + DAY_MIN) % DAY_MIN;
      var left = decay(r.mg, d, hl.value);
      raw += left;
      items.push({ id: r.id, name: r.name, time: r.time, mg: r.mg, deltaMin: d, left: left, left1: round1(left) });
    });
    items.sort(function (a, b) {
      if (b.left !== a.left) return b.left - a.left;
      return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0);
    });
    return {
      ok: true,
      bed: bed,
      halfLifeH: hl.value,
      count: list.length,
      sumMg: sumOf(list),
      residual: raw,
      residual1: round1(raw),
      items: items
    };
  }

  /**
   * 취침 시각 기준 24시간 잔류 곡선 표본 (τ = 1440분 전 → 0분(취침), 30분 간격 49개)
   * @returns null(잘못된 입력) 또는 [{tauMin, hoursBefore, value, value1}]
   */
  function curveSamples(records, todayKey, bedHM, halfLifeH, stepMin) {
    var bedMin = parseHM(bedHM);
    if (bedMin === null) return null;
    var hl = validateHalfLife(halfLifeH);
    if (!hl.ok) return null;
    var step = Number(stepMin) > 0 ? Number(stepMin) : CURVE_STEP_MIN;
    var list = todayRecords(records, todayKey).map(function (r) {
      return { mg: r.mg, delta: ((bedMin - parseHM(r.time)) % DAY_MIN + DAY_MIN) % DAY_MIN };
    });
    var out = [];
    for (var tau = DAY_MIN; tau >= 0; tau -= step) {
      var v = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].delta >= tau) v += decay(list[i].mg, list[i].delta - tau, hl.value);
      }
      out.push({ tauMin: tau, hoursBefore: tau / 60, value: v, value1: round1(v) });
    }
    return out;
  }

  /**
   * 「지금 한 잔 더 마셔도 될까?」 3단계 신호등
   * @param {string} nowHM 지금 시각 'HH:MM'
   */
  function signal(records, todayKey, bedHM, halfLifeH, nowHM, limitMg, cupMg) {
    var bedMin = parseHM(bedHM);
    if (bedMin === null) return { ok: false, field: 'bed', error: '취침 시각을 HH:MM 형식으로 넣어 주세요.' };
    var hl = validateHalfLife(halfLifeH);
    if (!hl.ok) return { ok: false, field: 'half', error: hl.error };
    var res = residualAtBed(records, todayKey, bedHM, hl.value);
    if (!res.ok) return res;
    var nowMin = parseHM(nowHM);
    if (nowMin === null) nowMin = 0;
    var cup = (cupMg === undefined || cupMg === null) ? REF_CUP_MG : Number(cupMg);
    if (!isFinite(cup) || cup < 0) cup = REF_CUP_MG;
    var limit = Number(limitMg);
    if (!isFinite(limit) || limit <= 0) limit = ADULT_LIMIT;
    var untilBedMin = ((bedMin - nowMin) % DAY_MIN + DAY_MIN) % DAY_MIN;
    var extra = decay(cup, untilBedMin, hl.value);
    var residualAfter = res.residual + extra;
    var sumToday = res.sumMg;
    var totalAfter = sumToday + cup;
    var percentAfter = Math.floor(totalAfter / limit * 100 + 0.5);
    var level, title, text;
    var bed = res.bed;
    var leftTxt = fmtMg1(residualAfter);
    if (totalAfter > limit || residualAfter >= SIGNAL_RED_MG) {
      level = 'red';
      title = '지금은 참으세요';
      if (totalAfter > limit) {
        text = '지금 아메리카노 한 잔(' + cup + 'mg)을 더 마시면 오늘 ' + totalAfter + 'mg으로 권장량 ' + limit +
          'mg을 ' + (totalAfter - limit) + 'mg 넘어요. 취침 ' + bed + '에 약 ' + leftTxt + 'mg이 남아요.';
      } else {
        text = '지금 아메리카노 한 잔(' + cup + 'mg)을 더 마시면 취침 ' + bed + '에 약 ' + leftTxt +
          'mg이 남아 수면에 영향을 줄 수 있어요. 오늘 총량은 ' + totalAfter + 'mg이에요.';
      }
    } else if (residualAfter >= SIGNAL_YELLOW_MG || totalAfter > limit * NEAR_RATIO) {
      level = 'yellow';
      title = '반 잔이나 디카페인으로 바꿔 보세요';
      text = '지금 아메리카노 한 잔(' + cup + 'mg)을 더 마시면 취침 ' + bed + '에 약 ' + leftTxt + 'mg · 오늘 ' +
        totalAfter + 'mg(권장 ' + limit + 'mg의 ' + percentAfter + '%)이에요.';
    } else {
      level = 'green';
      title = '지금 한 잔 더 마셔도 괜찮아요';
      text = '지금 아메리카노 한 잔(' + cup + 'mg)을 더 마셔도 오늘 ' + totalAfter + 'mg(권장 ' + limit +
        'mg의 ' + percentAfter + '%) · 취침 ' + bed + '에 약 ' + leftTxt + 'mg이 남을 것으로 예상돼요.';
    }
    return {
      ok: true,
      level: level,
      title: title,
      text: text,
      cupMg: cup,
      limitMg: limit,
      bed: bed,
      halfLifeH: hl.value,
      untilBedMin: untilBedMin,
      untilBedText: fmtDur(untilBedMin),
      sumToday: sumToday,
      totalAfter: totalAfter,
      percentAfter: percentAfter,
      residualNow: res.residual,
      residualNow1: res.residual1,
      extra: extra,
      extra1: round1(extra),
      residualAfter: residualAfter,
      residualAfter1: round1(residualAfter)
    };
  }

  /* ══════════════════════════════════════════════════════════════
   * 4) 내보내기 · 백업
   * ══════════════════════════════════════════════════════════════ */
  function csvCell(s) {
    var t = String(s == null ? '' : s);
    if (/[",\r\n]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }
  function toCsv(records) {
    var rows = sortRecordsAsc(records || []);
    var out = ['날짜,시각,음료,카페인(mg)'];
    rows.forEach(function (r) {
      out.push([r.date, r.time, csvCell(r.name), String(r.mg)].join(','));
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
    else if (Array.isArray(obj.records)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    APP_SLUG: APP_SLUG,
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    DAY_MIN: DAY_MIN,
    ADULT_LIMIT: ADULT_LIMIT,
    PREGNANT_LIMIT: PREGNANT_LIMIT,
    YOUTH_PER_KG: YOUTH_PER_KG,
    WEIGHT_MIN: WEIGHT_MIN,
    WEIGHT_MAX: WEIGHT_MAX,
    DEFAULT_WEIGHT_KG: DEFAULT_WEIGHT_KG,
    DEFAULT_MODE: DEFAULT_MODE,
    DEFAULT_HALF_LIFE: DEFAULT_HALF_LIFE,
    HALF_LIFE_MIN: HALF_LIFE_MIN,
    HALF_LIFE_MAX: HALF_LIFE_MAX,
    HALF_LIFE_STEP: HALF_LIFE_STEP,
    HALF_LIFE_OPTIONS: HALF_LIFE_OPTIONS,
    DEFAULT_BED: DEFAULT_BED,
    REF_CUP_MG: REF_CUP_MG,
    SIGNAL_RED_MG: SIGNAL_RED_MG,
    SIGNAL_YELLOW_MG: SIGNAL_YELLOW_MG,
    NEAR_RATIO: NEAR_RATIO,
    MAX_MG: MAX_MG,
    MAX_RECORDS: MAX_RECORDS,
    MAX_NAME: MAX_NAME,
    DEFAULT_NAME: DEFAULT_NAME,
    CURVE_STEP_MIN: CURVE_STEP_MIN,
    MODES: MODES,
    DRINKS: DRINKS,

    pad2: pad2, kstKey: kstKey, kstHM: kstHM, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, weekdayOf: weekdayOf, fmtDateHuman: fmtDateHuman,
    parseHM: parseHM, fmtHM: fmtHM, fmtDur: fmtDur, round1: round1, fmtMg1: fmtMg1,

    validateWeight: validateWeight, modeInfo: modeInfo, limitFor: limitFor, validateHalfLife: validateHalfLife,
    cleanName: cleanName, validateMg: validateMg, idBase: idBase, nextRecordId: nextRecordId, cmpRecord: cmpRecord,
    buildRecord: buildRecord, findRecord: findRecord, sortRecordsAsc: sortRecordsAsc, sortRecordsDesc: sortRecordsDesc,
    addRecord: addRecord, deleteRecord: deleteRecord, sanitizeRecord: sanitizeRecord,
    defaultState: defaultState, sanitizeState: sanitizeState,

    todayRecords: todayRecords, sumOf: sumOf, todaySummary: todaySummary, minutesUntil: minutesUntil,
    decay: decay, residualAtBed: residualAtBed, curveSamples: curveSamples, signal: signal,

    csvCell: csvCell, toCsv: toCsv, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CaffeineCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
