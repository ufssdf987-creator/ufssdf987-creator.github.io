/*!
 * calc.js — 이사·입주 D-Day 체크리스트 & 이사 총비용 계산기 (102호 /moving-checklist/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.MovingChecklist 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 금액은 모두 원 단위 정수. 항목 하나는 0 ~ 100,000,000원(1억). 입력이 없으면 0.
 *      총 이사비 total = 8개 항목 합계 (이사비·사다리차·입주청소·에어컨 이전설치·인터넷·TV 이전·정수기·비데 이전·중개보수·기타)
 *      예비비 reserve = round(total × 10%)  (0.5원은 올림 → floor((total + 5) ÷ 10))
 *      권장 총예산 grand = total + reserve
 *      항목 비중 permille = round(amount × 1000 ÷ total)  (total 0이면 0, 0.5는 올림 → floor((amount×2000 + total) ÷ (2×total))) → pct = permille ÷ 10, pctText = '45.0%'
 *      가장 큰 항목 top = 금액이 가장 큰 항목 (같으면 COST_ITEMS 순서가 앞인 항목), total 0이면 null
 *      ranked = 금액 > 0 항목을 금액 내림차순(같으면 COST_ITEMS 순서)으로 정렬
 *  · 견적 프리셋(참고 시작값): EST[이사유형][평수] × 거리 배율 → 만 원 단위 반올림
 *      amount = floor((base × factorPct + 500000) ÷ 1000000) × 10000   (factorPct: 100·105·112·125·140·160)
 *      ※ 참고용 시작값입니다. 실제 견적·계약 금액이 아니며, '이사비에 넣기'를 눌렀을 때만 이사비 칸에 들어갑니다.
 *      ※ 예비비·사다리차·청소·중개보수는 프리셋에 자동 합산하지 않습니다(임의 평균 자동 합산 금지).
 *  · 이사 D-Day: daysLeft = moveDate − today (양수 남음, 0 당일, 음수 지남)
 *      label: D-N / D-DAY / D+N · 단계 phase: 15일 이상 'd30' · 2~14일 'd7' · 1일 'd1' · 0일 'day' · 지났으면 'after'
 *  · 체크리스트: 기본 28항목(5단계) + 직접 추가(최대 20개, 전체 60개, 글자 1~60자)
 *      진행률 pct = round(done × 100 ÷ total) (total 0이면 0, 0.5는 올림 → floor((done×200 + total) ÷ (2×total)))
 *  · 이 앱은 참고용 계산·기록 도구이며 실제 견적·계약·법률 자문을 대신하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-31';
  var APP_SLUG = 'moving-checklist';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var AMT_MAX = 100000000;
  var AMT_KEYS = ['move', 'ladder', 'clean', 'ac', 'net', 'water', 'broker', 'etc'];
  var RESERVE_RATE_PCT = 10;
  var TEXT_MAX = 60;
  var MAX_CUSTOM = 20;
  var MAX_ITEMS = 60;

  /* 단계 — 순서가 곧 화면 순서·진행률 집계 순서 */
  var PHASES = [
    { key: 'd30', short: 'D-30', label: 'D-30 · 한 달 전', title: '한 달 전 — 계획·예약', desc: '날짜·견적·예약을 잡아 두는 단계' },
    { key: 'd7', short: 'D-7', label: 'D-7 · 일주일 전', title: '일주일 전 — 예약 확인·주소 변경', desc: '업체·청소·이전 설치를 확정하고 주소를 바꿔요' },
    { key: 'd1', short: 'D-1', label: 'D-1 · 하루 전', title: '하루 전 — 포장·안전', desc: '가전 정리·검침·귀중품 챙기기' },
    { key: 'day', short: 'D-DAY', label: 'D-DAY · 이사 당일', title: '이사 당일 — 상하차·점검', desc: '수량·파손 확인과 새 집 작동 점검' },
    { key: 'after', short: '전입 후', label: '전입 후 · 정산', title: '전입 후 — 신고·정산', desc: '전입신고·확정일자·보증금과 공과금 정산' }
  ];

  /* 기본 체크리스트 28항목 (단계별 6·6·5·5·6) */
  var DEFAULT_ITEMS = [
    { id: 'd30-1', phase: 'd30', text: '이사 날짜 확정하고 업체 2~3곳 견적 비교하기' },
    { id: 'd30-2', phase: 'd30', text: '전·월세 만기일·갱신 조건·중개보수 확인하기' },
    { id: 'd30-3', phase: 'd30', text: '관리사무소에 이사·엘리베이터 사용 예약하기' },
    { id: 'd30-4', phase: 'd30', text: '인터넷·TV 이전(또는 해지) 예약하기' },
    { id: 'd30-5', phase: 'd30', text: '도시가스 이전·철거 예약하기' },
    { id: 'd30-6', phase: 'd30', text: '안 쓰는 물건 정리·판매하고 박스·포장재 사 두기' },

    { id: 'd7-1', phase: 'd7', text: '이사 업체에 짐 목록·사다리차 여부 최종 확인하기' },
    { id: 'd7-2', phase: 'd7', text: '입주청소 예약 확인하기 (시간·범위·추가비)' },
    { id: 'd7-3', phase: 'd7', text: '에어컨 이전설치 예약하기 (철거·설치 날짜)' },
    { id: 'd7-4', phase: 'd7', text: '정수기·비데 이전 예약 또는 렌탈사에 알리기' },
    { id: 'd7-5', phase: 'd7', text: '우편물 주소 이전 신청하기 (인터넷우체국)' },
    { id: 'd7-6', phase: 'd7', text: '회사·병원·은행·카드·택배 주소 바꾸기' },

    { id: 'd1-1', phase: 'd1', text: '냉장고 비우고 전원 뽑기, 세탁기 배수·고정하기' },
    { id: 'd1-2', phase: 'd1', text: '전기·수도·가스 계량기 검침값 사진 찍기' },
    { id: 'd1-3', phase: 'd1', text: '가스레인지 밸브 잠그고 문단속·분리수거 하기' },
    { id: 'd1-4', phase: 'd1', text: '귀중품·서류·열쇠·상비약 한 가방에 챙기기' },
    { id: 'd1-5', phase: 'd1', text: '첫날 용품(휴지·물·세면도구·충전기) 따로 싸기' },

    { id: 'day-1', phase: 'day', text: '이삿짐 상차·하차 수량 확인하고 파손 현장 점검하기' },
    { id: 'day-2', phase: 'day', text: '새 집 전기·수도·가스·보일러 작동 확인하기' },
    { id: 'day-3', phase: 'day', text: '새 집 계량기 검침값 기록하기' },
    { id: 'day-4', phase: 'day', text: '관리사무소 입주 신고하고 현관 비밀번호·출입카드 받기' },
    { id: 'day-5', phase: 'day', text: '가스레인지·에어컨·인터넷 설치 일정 확인하기' },

    { id: 'after-1', phase: 'after', text: '전입신고 하기 (이사일부터 14일 이내)' },
    { id: 'after-2', phase: 'after', text: '확정일자 받기 (전세·월세 보호)' },
    { id: 'after-3', phase: 'after', text: '주민등록등본으로 대항력·우선변제권 확인하기' },
    { id: 'after-4', phase: 'after', text: '장기수선충당금 정산 확인하기' },
    { id: 'after-5', phase: 'after', text: '이전 집 공과금·관리비 최종 정산하기' },
    { id: 'after-6', phase: 'after', text: '전월세 보증금 반환·잔금 정산 확인하기' }
  ];

  /* 비용 항목 8개 — 순서가 화면 입력 순서 */
  var COST_ITEMS = [
    { key: 'move', label: '이사비', sub: '운송·인건비', emoji: '🚚', color: '#C5A46D', ph: '업체 견적' },
    { key: 'ladder', label: '사다리차', sub: '없으면 0', emoji: '🪜', color: '#D97757', ph: '없으면 0' },
    { key: 'clean', label: '입주청소', sub: '24평 26만·32평 32만', emoji: '🧽', color: '#8FBF9F', ph: '예: 260000' },
    { key: 'ac', label: '에어컨 이전설치', sub: '벽걸이 15~25만', emoji: '❄️', color: '#7C8CF8', ph: '예: 200000' },
    { key: 'net', label: '인터넷·TV 이전', sub: '무료~3만', emoji: '📶', color: '#3BA7F0', ph: '예: 20000' },
    { key: 'water', label: '정수기·비데 이전', sub: '무료~수만', emoji: '💧', color: '#67C6C0', ph: '예: 30000' },
    { key: 'broker', label: '중개보수', sub: '전월세 복비', emoji: '🏠', color: '#E58BC2', ph: '예: 400000' },
    { key: 'etc', label: '기타', sub: '포장재·폐기물·보증금', emoji: '📦', color: '#A78BFA', ph: '예: 50000' }
  ];

  /* 이사 유형 4종 */
  var MOVE_TYPES = [
    { key: 'room', label: '원룸·소형이사' },
    { key: 'dal', label: '용달·일반이사' },
    { key: 'half', label: '반포장이사' },
    { key: 'full', label: '포장이사' }
  ];

  /* 평수·짐량 프리셋 6종 (평수는 공급면적 기준, 박스는 5호 박스 기준 어림값) */
  var SIZES = [
    { key: 'p8', label: '8평 (원룸)', pyeong: 8, boxes: 5 },
    { key: 'p12', label: '12평 (투룸)', pyeong: 12, boxes: 10 },
    { key: 'p18', label: '18평', pyeong: 18, boxes: 15 },
    { key: 'p24', label: '24평', pyeong: 24, boxes: 22 },
    { key: 'p32', label: '32평', pyeong: 32, boxes: 30 },
    { key: 'p40', label: '40평 이상', pyeong: 40, boxes: 40 }
  ];

  /* 이동 거리 배율 (참고) */
  var DISTANCES = [
    { key: 'd10', label: '같은 시·구 (10km 이내)', factorPct: 100 },
    { key: 'd30', label: '30km 이내', factorPct: 105 },
    { key: 'd50', label: '50km 이내', factorPct: 112 },
    { key: 'd100', label: '100km 이내', factorPct: 125 },
    { key: 'd200', label: '200km 이내', factorPct: 140 },
    { key: 'd200p', label: '200km 초과 (장거리)', factorPct: 160 }
  ];

  /* 참고 시작값(원) — 2026년 공개 시세 범위의 가운데값. 수도권·비수기 평일·양쪽 엘리베이터 기준.
     출처: 공개 이사 비교 사이트·보도 시세(인포팁 2026-08, 제이퍼 2026-08, 얼마게 2026-11, 슈퍼데일리 2026-12).
     실제 견적이 아니므로 사용자가 '이사비에 넣기'를 눌렀을 때만 이사비 칸에 들어갑니다. */
  var EST = {
    room: { p8: 200000, p12: 280000, p18: 400000, p24: 520000, p32: 650000, p40: 800000 },
    dal: { p8: 150000, p12: 200000, p18: 300000, p24: 400000, p32: 520000, p40: 650000 },
    half: { p8: 350000, p12: 500000, p18: 650000, p24: 800000, p32: 1200000, p40: 1500000 },
    full: { p8: 550000, p12: 680000, p18: 850000, p24: 1000000, p32: 1600000, p40: 2100000 }
  };

  var ERROR_TEXT = {
    phase: '단계를 골라 주세요.',
    empty: '할 일을 1~60자로 적어 주세요.',
    long: '할 일은 60자 이하로 적어 주세요.',
    maxCustom: '직접 추가한 항목은 20개까지 넣을 수 있어요.',
    maxItems: '체크리스트 항목은 모두 60개까지예요.',
    amt: '금액은 0~100,000,000원 사이로 입력해 주세요.'
  };

  /* ── 날짜 도우미 ──────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    var d = new Date(y, mo - 1, da, 12, 0, 0);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }

  function isValidKey(key) { return !!parseKey(key); }

  function addDays(key, n) {
    var d = parseKey(key);
    if (!d) return key;
    d.setDate(d.getDate() + Number(n || 0));
    return toKey(d);
  }

  /* b − a (일). UTC 자정 기준이라 시간대·서머타임 영향이 없습니다. */
  function diffDays(a, b) {
    var da = parseKey(a), db = parseKey(b);
    if (!da || !db) return NaN;
    var ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
    var ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
    return Math.round((ub - ua) / 86400000);
  }

  function weekdayOf(key) {
    var d = parseKey(key);
    return d ? d.getDay() : -1;
  }

  /* ── 숫자 도우미 ──────────────────────────────────────────── */
  function parseNum(v) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return NaN;
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    var s = String(v).replace(/,/g, '').trim();
    if (s === '') return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function group3(digits) {
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* 정수 콤마 표기 */
  function fmtInt(n) {
    var x = Number(n);
    if (!isFinite(x)) return '—';
    var neg = x < 0;
    var v = Math.round(Math.abs(x));
    return (neg && v ? '-' : '') + group3(String(v));
  }

  function fmtWon(n) { return fmtInt(n) + '원'; }

  /* 소수 첫째 자리까지(정수면 .0 생략) + 천 단위 콤마 */
  function fmt1(n) {
    var x = Number(n);
    if (!isFinite(x)) return '—';
    var neg = x < 0;
    var a = Math.round(Math.abs(x) * 10);
    var whole = Math.floor(a / 10);
    var frac = a - whole * 10;
    var s = group3(String(whole)) + (frac ? '.' + frac : '');
    return (neg && a ? '-' : '') + s;
  }

  /* 소수 첫째 자리까지 항상 표시 (pct 용) */
  function fmtPct1(x) {
    var v = Number(x);
    if (!isFinite(v)) return '—';
    return (Math.round(v * 10) / 10).toFixed(1);
  }

  /* 0~1억 원 사이 정수로 다듬기 */
  function clampAmt(v) {
    var n = parseNum(v);
    if (!isFinite(n)) return 0;
    n = Math.round(n);
    if (n < 0) return 0;
    if (n > AMT_MAX) return AMT_MAX;
    return n;
  }

  /* 예비비 10% — 0.5원은 올림 (정수 연산으로 부동소수 오차 없이) */
  function reserveOf(total) {
    var t = Math.max(0, Math.round(Number(total) || 0));
    return Math.floor((t + 5) / 10);
  }

  /* ── 프리셋 조회 ──────────────────────────────────────────── */
  function findMoveType(key) {
    for (var i = 0; i < MOVE_TYPES.length; i++) if (MOVE_TYPES[i].key === key) return MOVE_TYPES[i];
    return null;
  }
  function findSize(key) {
    for (var i = 0; i < SIZES.length; i++) if (SIZES[i].key === key) return SIZES[i];
    return null;
  }
  function findDistance(key) {
    for (var i = 0; i < DISTANCES.length; i++) if (DISTANCES[i].key === key) return DISTANCES[i];
    return null;
  }
  function findCostItem(key) {
    for (var i = 0; i < COST_ITEMS.length; i++) if (COST_ITEMS[i].key === key) return COST_ITEMS[i];
    return null;
  }
  function phaseByKey(key) {
    for (var i = 0; i < PHASES.length; i++) if (PHASES[i].key === key) return PHASES[i];
    return null;
  }
  function phaseIndex(key) {
    for (var i = 0; i < PHASES.length; i++) if (PHASES[i].key === key) return i;
    return -1;
  }

  function defaultCost() {
    return {
      type: 'full', size: 'p24', distance: 'd10',
      amt: { move: 0, ladder: 0, clean: 0, ac: 0, net: 0, water: 0, broker: 0, etc: 0 }
    };
  }

  function sanitizeCost(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var type = findMoveType(src.type) ? src.type : 'full';
    var size = findSize(src.size) ? src.size : 'p24';
    var distance = findDistance(src.distance) ? src.distance : 'd10';
    var amtSrc = (src.amt && typeof src.amt === 'object') ? src.amt : {};
    var amt = {};
    for (var i = 0; i < AMT_KEYS.length; i++) {
      var k = AMT_KEYS[i];
      amt[k] = clampAmt(amtSrc[k]);
    }
    return { type: type, size: size, distance: distance, amt: amt };
  }

  /* 견적 프리셋 참고 시작값 */
  function estimateFor(typeKey, sizeKey, distanceKey) {
    var t = findMoveType(typeKey) || findMoveType('full');
    var s = findSize(sizeKey) || findSize('p24');
    var d = findDistance(distanceKey) || findDistance('d10');
    var base = EST[t.key][s.key];
    var units = Math.floor((base * d.factorPct + 500000) / 1000000);
    var amount = units * 10000;
    return {
      type: t.key, typeLabel: t.label,
      size: s.key, sizeLabel: s.label,
      distance: d.key, distanceLabel: d.label, factorPct: d.factorPct,
      pyeong: s.pyeong, boxes: s.boxes, base: base, amount: amount
    };
  }

  /* 이사 총비용 계산 */
  function calcCost(raw) {
    var c = sanitizeCost(raw);
    var rows = [];
    var ranked = [];
    var total = 0;
    var filled = 0;
    for (var i = 0; i < COST_ITEMS.length; i++) {
      var it = COST_ITEMS[i];
      var amt = c.amt[it.key];
      total += amt;
      if (amt > 0) filled++;
    }
    for (i = 0; i < COST_ITEMS.length; i++) {
      it = COST_ITEMS[i];
      amt = c.amt[it.key];
      var permille = total > 0 ? Math.floor((amt * 2000 + total) / (2 * total)) : 0;
      var row = {
        key: it.key, label: it.label, sub: it.sub, emoji: it.emoji, color: it.color,
        amount: amt, permille: permille, pct: permille / 10, pctText: fmtPct1(permille / 10) + '%'
      };
      rows.push(row);
      if (amt > 0) ranked.push(row);
    }
    ranked.sort(function (a, b) {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return AMT_KEYS.indexOf(a.key) - AMT_KEYS.indexOf(b.key);
    });
    var reserve = reserveOf(total);
    var grand = total + reserve;
    var est = estimateFor(c.type, c.size, c.distance);
    return {
      valid: true,
      total: total, filled: filled, count: COST_ITEMS.length,
      reserve: reserve, reserveRatePct: RESERVE_RATE_PCT, grand: grand,
      rows: rows, ranked: ranked, top: ranked.length ? ranked[0] : null,
      est: est,
      typeLabel: est.typeLabel, sizeLabel: est.sizeLabel, distanceLabel: est.distanceLabel
    };
  }

  /* ── 체크리스트 ──────────────────────────────────────────── */
  function cleanText(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function defaultItems() {
    var out = [];
    for (var i = 0; i < DEFAULT_ITEMS.length; i++) {
      out.push({ id: DEFAULT_ITEMS[i].id, phase: DEFAULT_ITEMS[i].phase, text: DEFAULT_ITEMS[i].text, done: false, custom: false });
    }
    return out;
  }

  function defaultItemById(id) {
    for (var i = 0; i < DEFAULT_ITEMS.length; i++) if (DEFAULT_ITEMS[i].id === id) return DEFAULT_ITEMS[i];
    return null;
  }

  function findItem(list, id) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  /* 기본 28항목(고정 순서) + 직접 추가 항목. 기본 항목의 완료 여부만 저장본에서 읽습니다. */
  function sanitizeItems(list) {
    var src = Array.isArray(list) ? list : [];
    var doneMap = {};
    var customSrc = [];
    var i;
    for (i = 0; i < src.length; i++) {
      var e = src[i];
      if (!e || typeof e !== 'object') continue;
      var id = String(e.id == null ? '' : e.id).slice(0, 24);
      if (!id) continue;
      if (defaultItemById(id)) {
        doneMap[id] = e.done === true;
      } else if (e.custom === true) {
        customSrc.push(e);
      }
    }
    var out = [];
    var used = {};
    for (i = 0; i < DEFAULT_ITEMS.length; i++) {
      var d = DEFAULT_ITEMS[i];
      used[d.id] = 1;
      out.push({ id: d.id, phase: d.phase, text: d.text, done: doneMap[d.id] === true, custom: false });
    }
    var customCount = 0;
    for (i = 0; i < customSrc.length && customCount < MAX_CUSTOM && out.length < MAX_ITEMS; i++) {
      var c = customSrc[i];
      var cid = String(c.id == null ? '' : c.id).slice(0, 24);
      var phase = String(c.phase == null ? '' : c.phase);
      var text = cleanText(c.text).slice(0, TEXT_MAX);
      if (!cid || used[cid]) continue;
      if (!phaseByKey(phase)) continue;
      if (!text) continue;
      used[cid] = 1;
      customCount++;
      out.push({ id: cid, phase: phase, text: text, done: c.done === true, custom: true });
    }
    return out;
  }

  function addCustom(list, phase, text, id) {
    var cur = sanitizeItems(list);
    if (!phaseByKey(phase)) return { ok: false, error: ERROR_TEXT.phase, list: cur };
    var t = cleanText(text);
    if (!t) return { ok: false, error: ERROR_TEXT.empty, list: cur };
    if (t.length > TEXT_MAX) return { ok: false, error: ERROR_TEXT.long, list: cur };
    var customCount = 0;
    for (var i = 0; i < cur.length; i++) if (cur[i].custom) customCount++;
    if (customCount >= MAX_CUSTOM) return { ok: false, error: ERROR_TEXT.maxCustom, list: cur };
    if (cur.length >= MAX_ITEMS) return { ok: false, error: ERROR_TEXT.maxItems, list: cur };
    var cid = String(id == null ? '' : id).slice(0, 24);
    if (!cid || findItem(cur, cid)) {
      var n = 1;
      while (findItem(cur, 'c-' + n)) n++;
      cid = 'c-' + n;
    }
    var item = { id: cid, phase: phase, text: t, done: false, custom: true };
    return { ok: true, error: '', list: cur.concat([item]), item: item };
  }

  function removeCustom(list, id) {
    var cur = sanitizeItems(list);
    var it = findItem(cur, id);
    if (!it || !it.custom) return { ok: false, list: cur };
    var out = [];
    for (var i = 0; i < cur.length; i++) if (cur[i].id !== id) out.push(cur[i]);
    return { ok: true, list: out };
  }

  function toggleDone(list, id) {
    var cur = sanitizeItems(list);
    var found = false;
    var done = null;
    var out = [];
    for (var i = 0; i < cur.length; i++) {
      var it = cur[i];
      if (it.id === id) {
        found = true;
        done = !it.done;
        out.push({ id: it.id, phase: it.phase, text: it.text, done: done, custom: it.custom });
      } else {
        out.push(it);
      }
    }
    return { ok: found, done: done, list: out };
  }

  function resetChecks(list) {
    var cur = sanitizeItems(list);
    var out = [];
    for (var i = 0; i < cur.length; i++) {
      var it = cur[i];
      out.push({ id: it.id, phase: it.phase, text: it.text, done: false, custom: it.custom });
    }
    return out;
  }

  function listProgress(list) {
    var arr = Array.isArray(list) ? list : [];
    var total = arr.length;
    var done = 0;
    var byPhase = [];
    var map = {};
    var i;
    for (i = 0; i < PHASES.length; i++) {
      var b = { key: PHASES[i].key, short: PHASES[i].short, label: PHASES[i].label, total: 0, done: 0, pct: 0 };
      byPhase.push(b);
      map[b.key] = b;
    }
    for (i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it) continue;
      var bucket = map[it.phase];
      if (!bucket) continue;
      bucket.total++;
      if (it.done === true) { bucket.done++; done++; }
    }
    for (i = 0; i < byPhase.length; i++) {
      var p = byPhase[i];
      p.pct = p.total > 0 ? Math.floor((p.done * 200 + p.total) / (2 * p.total)) : 0;
    }
    return { total: total, done: done, pct: total > 0 ? Math.floor((done * 200 + total) / (2 * total)) : 0, byPhase: byPhase };
  }

  /* 이사일 기준 D-Day */
  function ddayCalc(moveDate, todayKey) {
    if (!isValidKey(moveDate)) {
      return { set: false, daysLeft: null, label: '날짜 미입력', status: 'none', phase: null, phaseLabel: '', phaseShort: '', dateText: '', weekday: '' };
    }
    if (!isValidKey(todayKey)) todayKey = DATA_DATE;
    var left = diffDays(todayKey, moveDate); /* moveDate − today */
    var status, label;
    if (left > 0) { status = 'upcoming'; label = 'D-' + left; }
    else if (left === 0) { status = 'today'; label = 'D-DAY'; }
    else { status = 'past'; label = 'D+' + (-left); }
    var phase;
    if (left >= 15) phase = 'd30';
    else if (left >= 2) phase = 'd7';
    else if (left === 1) phase = 'd1';
    else if (left === 0) phase = 'day';
    else phase = 'after';
    var ph = phaseByKey(phase);
    var wd = WEEKDAYS[weekdayOf(moveDate)];
    return {
      set: true, daysLeft: left, label: label, status: status,
      phase: phase, phaseLabel: ph.label, phaseShort: ph.short,
      dateText: moveDate + ' (' + wd + ')', weekday: wd
    };
  }

  /* ── 상태 ────────────────────────────────────────────────── */
  function defaultState() {
    return { v: 1, moveDate: null, cost: defaultCost(), items: defaultItems() };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    return {
      v: 1,
      moveDate: isValidKey(src.moveDate) ? src.moveDate : null,
      cost: sanitizeCost(src.cost),
      items: sanitizeItems(src.items)
    };
  }

  /* ── 공유 요약 텍스트 ─────────────────────────────────────── */
  function summaryText(state, todayKey, siteUrl) {
    var st = sanitizeState(state);
    if (!isValidKey(todayKey)) todayKey = DATA_DATE;
    var c = calcCost(st.cost);
    var dd = ddayCalc(st.moveDate, todayKey);
    var p = listProgress(st.items);
    var lines = [];
    var i;
    lines.push('🚚 이사·입주 체크 요약 (' + todayKey + ')');
    lines.push('');
    if (dd.set) lines.push('[이사일] ' + dd.dateText + ' · ' + dd.label + ' · 지금은 ' + dd.phaseLabel + ' 단계');
    else lines.push('[이사일] 아직 입력하지 않았습니다');
    lines.push('[이사 총비용] ' + fmtWon(c.total) + ' (항목 ' + c.filled + '/' + c.count + ')');
    for (i = 0; i < c.ranked.length; i++) {
      var r = c.ranked[i];
      lines.push('· ' + r.label + ': ' + fmtWon(r.amount) + ' (' + r.pctText + ')');
    }
    lines.push('· 예비비 10%: ' + fmtWon(c.reserve) + ' → 권장 총예산 ' + fmtWon(c.grand));
    lines.push('');
    lines.push('[체크리스트] ' + p.done + '/' + p.total + ' 완료 (' + p.pct + '%)');
    var bits = [];
    for (i = 0; i < p.byPhase.length; i++) bits.push(p.byPhase[i].short + ' ' + p.byPhase[i].done + '/' + p.byPhase[i].total);
    lines.push('· ' + bits.join(' · '));
    if (dd.set) {
      var next = [];
      for (i = 0; i < st.items.length; i++) {
        var it = st.items[i];
        if (it.phase === dd.phase && !it.done) next.push(it.text);
        if (next.length >= 3) break;
      }
      lines.push('· 지금 챕터(' + dd.phaseLabel + ') 남은 항목: ' + (next.length ? next.join(' / ') : '없음 — 이 단계는 다 했어요!'));
    }
    if (siteUrl) {
      lines.push('');
      lines.push(siteUrl);
    }
    return lines.join('\n');
  }

  /* ── 백업 ────────────────────────────────────────────────── */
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
    else if (obj.items !== undefined || obj.cost !== undefined) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    APP_SLUG: APP_SLUG,
    WEEKDAYS: WEEKDAYS,
    AMT_MAX: AMT_MAX,
    AMT_KEYS: AMT_KEYS,
    RESERVE_RATE_PCT: RESERVE_RATE_PCT,
    TEXT_MAX: TEXT_MAX,
    MAX_CUSTOM: MAX_CUSTOM,
    MAX_ITEMS: MAX_ITEMS,
    PHASES: PHASES,
    DEFAULT_ITEMS: DEFAULT_ITEMS,
    COST_ITEMS: COST_ITEMS,
    MOVE_TYPES: MOVE_TYPES,
    SIZES: SIZES,
    DISTANCES: DISTANCES,
    EST: EST,
    ERROR_TEXT: ERROR_TEXT,

    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    parseNum: parseNum, fmtInt: fmtInt, fmtWon: fmtWon, fmt1: fmt1, fmtPct1: fmtPct1,
    clampAmt: clampAmt, reserveOf: reserveOf,

    findMoveType: findMoveType, findSize: findSize, findDistance: findDistance,
    findCostItem: findCostItem, phaseByKey: phaseByKey, phaseIndex: phaseIndex,
    defaultCost: defaultCost, sanitizeCost: sanitizeCost, estimateFor: estimateFor, calcCost: calcCost,

    defaultItems: defaultItems, defaultItemById: defaultItemById, findItem: findItem,
    sanitizeItems: sanitizeItems, addCustom: addCustom, removeCustom: removeCustom,
    toggleDone: toggleDone, resetChecks: resetChecks, listProgress: listProgress, ddayCalc: ddayCalc,

    defaultState: defaultState, sanitizeState: sanitizeState,
    summaryText: summaryText, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MovingChecklist = api;
})(typeof window !== 'undefined' ? window : globalThis);
