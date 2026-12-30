/*!
 * calc.js — 경조사비 계산기·장부 (104호 /event-money/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.EventMoney 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 경조사비 추천은 "공식 기준 없음 · 참고 범위"입니다. 정답을 단정하지 않고 참고 범위만 제시합니다.
 *  · 행사 5종(결혼식·장례식·돌잔치·칠순/팔순·집들이/출산), 관계 9종, 참석 4종.
 *  · 관계별 기본 참석 금액 [추천, 하한, 상한]은 2026-12-31 공개 설문·물가 보도를 참고한 통용 범위입니다.
 *  · 참석 여부 계수: 직접 참석 1.0 · 불참(봉투만) 0.6 · 동반(2인+) 1.5 · 화환/선물 별도 0.8.
 *      추천 = niceNearest(기본 추천 × 계수) · 하한 = niceNearest(기본 하한 × 계수) · 상한 = niceCeil(기본 상한 × 계수)
 *      nice 단위: 1·2·3·5·7·10·15·20·30·50·70·100·150·200·300·500만 원 (관례적으로 많이 쓰는 금액 단위)
 *      같은 거리면 큰 금액을 고른다. 추천이 [하한, 상한] 밖이면 안으로 넣는다.
 *      직접 참석은 계수 1.0이므로 기본값 그대로.
 *  · 화환/선물 별도이면 봉투 범위에 별도 화환·선물 범위를 더해 "합계 참고"를 따로 보여 줍니다.
 *  · 봉투 문구·문자 템플릿은 행사·관계에 따라 정해진 문구를 돌려줍니다.
 *  · 장부 기록: direction in/out · 이름 1~20자 · 관계/행사 키 · 날짜 YYYY-MM-DD · 금액 1~5,000,000원 · 메모 0~80자 · 최대 300건.
 *  · 받은 합계/보낸 합계/순차액 = 받은 합계 − 보낸 합계. 순차액이 양수이면 "앞으로 챙길 참고",
 *      음수이면 "받을 차례", 0이면 "균형"으로 표현합니다.
 *  · 사람별 합산은 이름의 공백을 모두 지우고 소문자로 맞춘 키로 묶습니다. 표시 이름은 처음 나온 이름을 씁니다.
 *  · 목록 정렬: 날짜 내림차순, 같은 날짜는 나중에 추가한 기록이 먼저. 사람별 정렬: 최근 날짜 내림차순, 같으면 이름 오름차순.
 *  · 검색은 이름·메모의 공백을 무시하고 영문은 소문자로 맞춰 찾습니다(예: ‘김철수’로 ‘김 철수’도 검색).
 *  · 이 앱은 참고용 계산·기록 도구이며 실제 경조사 관행·법적 기준·청첩장 답례를 대신하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-31';
  var APP_SLUG = 'event-money';

  var NAME_MAX = 20;
  var MEMO_MAX = 80;
  var AMOUNT_MIN = 1;
  var AMOUNT_MAX = 5000000;
  var MAX_RECORDS = 300;

  /* 관례적으로 많이 쓰는 금액 단위(만 원) — 추천·하한·상한 반올림에 쓴다 */
  var NICE_UNITS = [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500];

  /* 행사 5종 — 화면 순서 = 이 순서 */
  var EVENTS = [
    { key: 'wedding', label: '결혼식', short: '결혼식', money: '축의금', emoji: '💍' },
    { key: 'funeral', label: '장례식', short: '장례식', money: '조의금', emoji: '🕯️' },
    { key: 'dol', label: '돌잔치', short: '돌잔치', money: '축하금', emoji: '🎂' },
    { key: 'hwangap', label: '칠순/팔순', short: '칠순·팔순', money: '축하금', emoji: '🎊' },
    { key: 'house', label: '집들이/출산', short: '집들이·출산', money: '축하금', emoji: '🏠' }
  ];

  /* 장부에는 기타 행사까지 */
  var LEDGER_EVENTS = EVENTS.concat([
    { key: 'other', label: '기타(개업·입학 등)', short: '기타', money: '축하금', emoji: '📌' }
  ]);

  /* 관계 9종 */
  var RELATIONS = [
    { key: 'coworker_far', label: '직장 동료 · 안 친함', short: '동료(안 친함)', group: '직장', emoji: '👥' },
    { key: 'coworker_norm', label: '직장 동료 · 보통', short: '동료(보통)', group: '직장', emoji: '👥' },
    { key: 'coworker_close', label: '직장 동료 · 친함', short: '동료(친함)', group: '직장', emoji: '🤝' },
    { key: 'bossjunior', label: '상사/후배', short: '상사/후배', group: '직장', emoji: '🧑‍💼' },
    { key: 'alumni_far', label: '학교 동창 · 연락 뜸', short: '동창(연락 뜸)', group: '학교', emoji: '🎓' },
    { key: 'alumni_norm', label: '학교 동창 · 보통', short: '동창(보통)', group: '학교', emoji: '🎓' },
    { key: 'alumni_close', label: '학교 동창 · 절친', short: '동창(절친)', group: '학교', emoji: '🫂' },
    { key: 'acquaintance', label: '지인/모임', short: '지인/모임', group: '그 밖', emoji: '🙂' },
    { key: 'relative', label: '친척', short: '친척', group: '그 밖', emoji: '🏡' }
  ];

  /* 장부에는 기타 관계까지 */
  var LEDGER_RELATIONS = RELATIONS.concat([
    { key: 'other', label: '기타', short: '기타', group: '그 밖', emoji: '📌' }
  ]);

  /* 참석 여부 4종 */
  var ATTENDANCES = [
    { key: 'attend', label: '직접 참석 (식사 O)', short: '직접 참석', emoji: '🍽️', factor: 1.0 },
    { key: 'absent', label: '불참 (봉투만)', short: '불참·봉투만', emoji: '✉️', factor: 0.6 },
    { key: 'plus1', label: '동반 (가족·배우자 2인+)', short: '동반 2인+', emoji: '👪', factor: 1.5 },
    { key: 'gift', label: '화환/선물 별도', short: '화환·선물 별도', emoji: '💐', factor: 0.8 }
  ];

  /* 행사 × 관계 기본 참석 금액 [추천, 하한, 상한] — 공식 기준 없음 · 참고 범위 */
  var BASE = {
    wedding: {
      coworker_far: [50000, 30000, 50000],
      coworker_norm: [100000, 50000, 100000],
      coworker_close: [150000, 100000, 150000],
      bossjunior: [100000, 100000, 150000],
      alumni_far: [50000, 30000, 50000],
      alumni_norm: [100000, 50000, 100000],
      alumni_close: [200000, 150000, 200000],
      acquaintance: [50000, 30000, 50000],
      relative: [200000, 100000, 300000]
    },
    funeral: {
      coworker_far: [50000, 30000, 50000],
      coworker_norm: [100000, 50000, 100000],
      coworker_close: [150000, 100000, 150000],
      bossjunior: [100000, 100000, 150000],
      alumni_far: [50000, 30000, 50000],
      alumni_norm: [100000, 50000, 100000],
      alumni_close: [150000, 100000, 200000],
      acquaintance: [100000, 50000, 100000],
      relative: [200000, 100000, 300000]
    },
    dol: {
      coworker_far: [30000, 30000, 50000],
      coworker_norm: [50000, 50000, 100000],
      coworker_close: [100000, 50000, 100000],
      bossjunior: [50000, 50000, 100000],
      alumni_far: [50000, 30000, 50000],
      alumni_norm: [50000, 50000, 100000],
      alumni_close: [100000, 100000, 150000],
      acquaintance: [50000, 30000, 50000],
      relative: [100000, 100000, 200000]
    },
    hwangap: {
      coworker_far: [30000, 30000, 50000],
      coworker_norm: [50000, 50000, 100000],
      coworker_close: [100000, 100000, 150000],
      bossjunior: [100000, 100000, 150000],
      alumni_far: [50000, 50000, 100000],
      alumni_norm: [100000, 50000, 100000],
      alumni_close: [150000, 100000, 200000],
      acquaintance: [50000, 50000, 100000],
      relative: [200000, 100000, 300000]
    },
    house: {
      coworker_far: [30000, 30000, 50000],
      coworker_norm: [50000, 30000, 50000],
      coworker_close: [100000, 50000, 100000],
      bossjunior: [50000, 50000, 100000],
      alumni_far: [30000, 30000, 50000],
      alumni_norm: [50000, 30000, 50000],
      alumni_close: [100000, 50000, 100000],
      acquaintance: [50000, 30000, 50000],
      relative: [100000, 50000, 200000]
    }
  };

  /* 화환·선물 별도일 때 별도 비용 참고 범위 [하한, 상한] */
  var GIFT_RANGE = {
    wedding: [50000, 150000],
    funeral: [70000, 150000],
    dol: [30000, 80000],
    hwangap: [50000, 100000],
    house: [30000, 100000]
  };

  /* 봉투 문구 — main/alt 두 가지를 함께 보여 주고 골라 쓰게 한다 */
  var ENVELOPE = {
    wedding: {
      mainLabel: '축결혼', mainHanja: '祝結婚', mainHangul: '축결혼',
      altLabel: '축화혼', altHanja: '祝華婚', altHangul: '축화혼',
      note: '봉투 앞면 가운데에 크게 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름을 작게 적어요. 축결혼은 일반적인 결혼 축의 문구, 축화혼은 화려한 결혼을 뜻하는 한자 표기예요.'
    },
    funeral: {
      mainLabel: '근조', mainHanja: '謹弔', mainHangul: '근조',
      altLabel: '부의', altHanja: '賻儀', altHangul: '부의',
      note: '봉투 앞면 가운데에 크게 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름을 작게 적어요. 근조(謹弔)는 삼가 조문한다는 뜻, 부의(賻儀)는 조의금을 뜻해요. 흰 봉투에 검은 글씨가 일반적이에요.'
    },
    dol: {
      mainLabel: '축초도', mainHanja: '祝初度', mainHangul: '축초도',
      altLabel: '축 첫돌', altHanja: '祝 初度', altHangul: '축 첫돌',
      note: '봉투 앞면 가운데에 크게 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름을 작게 적어요. 첫돌을 축하한다는 뜻으로 축초도(祝初度) 또는 축 첫돌을 많이 써요.'
    },
    hwangap: {
      mainLabel: '칠순', mainHanja: '祝七旬', mainHangul: '축칠순',
      altLabel: '팔순', altHanja: '祝八旬', altHangul: '축팔순',
      note: '봉투 앞면 가운데에 크게 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름을 작게 적어요. 칠순이면 축칠순(祝七旬), 팔순이면 축팔순(祝八旬)을 골라 쓰세요. 祝壽(축수)로 통일해도 괜찮아요.'
    },
    house: {
      mainLabel: '집들이', mainHanja: '祝入居', mainHangul: '축 입주',
      altLabel: '출산', altHanja: '祝出産', altHangul: '축 출산',
      note: '봉투 앞면 가운데에 크게 쓰고, 뒷면 왼쪽 아래에 보내는 사람 이름을 작게 적어요. 집들이면 축입주(祝入居), 출산이면 축출산(祝出産)을 골라 쓰세요. 선물을 함께 보낸다면 봉투에는 “축하합니다”만 써도 괜찮아요.'
    }
  };

  var ERROR_TEXT = {
    nameEmpty: '이름을 1~20자로 적어 주세요.',
    nameLong: '이름은 20자 이하로 적어 주세요.',
    amount: '금액은 1~5,000,000원 사이로 입력해 주세요.',
    date: '날짜를 올바르게 골라 주세요.',
    memoLong: '메모는 80자 이하로 적어 주세요.',
    max: '기록은 300건까지 저장할 수 있어요.',
    notFound: '기록을 찾지 못했어요.'
  };

  /* ── 기본 도우미 ──────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function normName(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function personKey(name) {
    return normName(name).replace(/\s+/g, '').toLowerCase();
  }

  function parseNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    var s = String(v == null ? '' : v).replace(/[,\s원₩]/g, '');
    if (s === '') return NaN;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var s = String(Math.abs(v));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s[i];
    }
    return (neg ? '-' : '') + out;
  }

  function fmtWon(n) { return fmtInt(n) + '원'; }

  function fmtSignedInt(n) {
    var v = Math.round(Number(n) || 0);
    if (v > 0) return '+' + fmtInt(v);
    return fmtInt(v);
  }

  function fmtSignedWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v > 0) return '+' + fmtWon(v);
    return fmtWon(v);
  }

  function fmtRange(low, high) {
    if (low === high) return fmtWon(low);
    return fmtInt(low) + '~' + fmtWon(high);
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

  function toKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function addDays(key, n) {
    var d = parseKey(key);
    if (!d) return null;
    d.setDate(d.getDate() + Number(n));
    return toKey(d);
  }

  /* ── 관례 금액 단위 반올림 ─────────────────────────────────── */
  function niceNearest(won) {
    var units = Number(won) / 10000;
    if (!isFinite(units) || units <= 0) return 0;
    var best = NICE_UNITS[0];
    var bestDiff = Math.abs(units - best);
    for (var i = 1; i < NICE_UNITS.length; i++) {
      var u = NICE_UNITS[i];
      var d = Math.abs(units - u);
      if (d < bestDiff - 1e-9 || (Math.abs(d - bestDiff) <= 1e-9 && u > best)) {
        best = u;
        bestDiff = d;
      }
    }
    return Math.round(best * 10000);
  }

  function niceCeil(won) {
    var units = Number(won) / 10000;
    if (!isFinite(units) || units <= 0) return 0;
    for (var i = 0; i < NICE_UNITS.length; i++) {
      if (NICE_UNITS[i] + 1e-9 >= units) return NICE_UNITS[i] * 10000;
    }
    return Math.ceil(units / 10) * 10 * 10000;
  }

  /* ── 목록 조회 ────────────────────────────────────────────── */
  function findEvent(key) {
    for (var i = 0; i < EVENTS.length; i++) if (EVENTS[i].key === key) return EVENTS[i];
    return null;
  }

  function findLedgerEvent(key) {
    for (var i = 0; i < LEDGER_EVENTS.length; i++) if (LEDGER_EVENTS[i].key === key) return LEDGER_EVENTS[i];
    return null;
  }

  function findRelation(key) {
    for (var i = 0; i < RELATIONS.length; i++) if (RELATIONS[i].key === key) return RELATIONS[i];
    return null;
  }

  function findLedgerRelation(key) {
    for (var i = 0; i < LEDGER_RELATIONS.length; i++) if (LEDGER_RELATIONS[i].key === key) return LEDGER_RELATIONS[i];
    return null;
  }

  function findAttendance(key) {
    for (var i = 0; i < ATTENDANCES.length; i++) if (ATTENDANCES[i].key === key) return ATTENDANCES[i];
    return null;
  }

  function findRecord(records, id) {
    if (!records) return null;
    for (var i = 0; i < records.length; i++) if (records[i] && records[i].id === id) return records[i];
    return null;
  }

  /* ── 추천 계산 ────────────────────────────────────────────── */
  function normalizeRecommendInput(input) {
    var obj = (input && typeof input === 'object') ? input : {};
    var ev = findEvent(obj.event);
    var rel = findRelation(obj.relation);
    var att = findAttendance(obj.attendance);
    return {
      event: ev ? ev.key : 'wedding',
      relation: rel ? rel.key : 'coworker_norm',
      attendance: att ? att.key : 'attend'
    };
  }

  function buildMessages(evKey, relKey) {
    var close = (relKey === 'coworker_close' || relKey === 'alumni_close' || relKey === 'relative');
    if (evKey === 'wedding') {
      if (close) {
        return [
          { key: 'a', label: '정중하게', text: '결혼을 진심으로 축하해요. 두 사람의 앞날에 행복이 가득하길 바랍니다.' },
          { key: 'b', label: '친근하게', text: '결혼 진심으로 축하해! 행복하게 잘 살아~' }
        ];
      }
      return [
        { key: 'a', label: '정중하게', text: '결혼을 진심으로 축하드립니다. 두 분의 앞날에 행복과 평안이 가득하길 바랍니다.' },
        { key: 'b', label: '짧게', text: '결혼을 진심으로 축하해요. 행복한 가정 이루시길 바랍니다.' }
      ];
    }
    if (evKey === 'funeral') {
      return [
        { key: 'a', label: '정중하게', text: '삼가 고인의 명복을 빕니다. 어려운 시기에 깊은 위로를 드립니다.' },
        { key: 'b', label: '짧게', text: '삼가 고인의 명복을 빕니다. 마음 전합니다.' }
      ];
    }
    if (evKey === 'dol') {
      if (close) {
        return [
          { key: 'a', label: '정중하게', text: '아이의 첫돌을 진심으로 축하드립니다. 건강하고 밝게 자라길 바랍니다.' },
          { key: 'b', label: '친근하게', text: '첫돌 진심으로 축하해! 쑥쑥 건강하게 자라렴.' }
        ];
      }
      return [
        { key: 'a', label: '정중하게', text: '아이의 첫돌을 진심으로 축하드립니다. 가정에 기쁨이 가득하길 바랍니다.' },
        { key: 'b', label: '짧게', text: '첫돌을 진심으로 축하드립니다.' }
      ];
    }
    if (evKey === 'hwangap') {
      return [
        { key: 'a', label: '정중하게', text: '칠순/팔순을 진심으로 축하드립니다. 오래오래 건강하고 행복하세요.' },
        { key: 'b', label: '짧게', text: '축하드립니다. 늘 건강하세요.' }
      ];
    }
    /* house — 집들이와 출산 두 상황 */
    return [
      { key: 'a', label: '집들이', text: '새집을 진심으로 축하드립니다. 새 보금자리에 행복만 가득하길 바랍니다.' },
      { key: 'b', label: '출산', text: '아이의 탄생을 진심으로 축하드립니다. 산모와 아기 모두 건강하길 바랍니다.' }
    ];
  }

  function buildTip(ev, rel, att) {
    var tip;
    if (att.key === 'attend') {
      if (ev.key === 'wedding') {
        tip = '요즘 일반 웨딩홀 식대는 1인 7~10만 원, 특급 호텔은 12~20만 원 선이에요. 2026년 공개 설문에서도 10만 원이 가장 많이 고른 금액이었어요.';
      } else if (ev.key === 'funeral') {
        tip = '조의금은 액수보다 조문과 마음이 먼저예요. 3·5·7·10만 원처럼 홀수 단위를 많이 쓰고 4만 원은 피하는 편이에요.';
      } else {
        tip = '관계와 참석 여부를 바탕으로 많이 오가는 금액대를 참고했어요. 식대·상차림 비용은 지역과 업장마다 달라요.';
      }
    } else if (att.key === 'absent') {
      tip = '식사는 하지 않고 봉투만 전하는 경우라 참석 기준의 60%로 잡았어요. 마음이 가는 대로 참석 기준 금액을 그대로 내도 괜찮아요.';
    } else if (att.key === 'plus1') {
      tip = '2인 이상이 식사하면 식대가 2인분 이상 나가므로 참석 기준의 1.5배로 잡았어요. 미취학 아동 식대가 없는 곳도 있으니 예식장에 확인해 보세요.';
    } else {
      tip = '화환·선물을 따로 보내는 경우로 보고 봉투는 참석 기준의 80%로 낮춰 잡았어요. 별도 화환·선물 비용은 합계 참고에 더했어요.';
    }
    if (rel.key === 'relative') {
      tip += ' 형제·자매처럼 가까운 친척은 집안 관례에 따라 30~50만 원 이상을 내기도 해요.';
    } else if (rel.key === 'bossjunior') {
      tip += ' 상사와 후배는 금액 차이가 있을 수 있어요. 상대가 나에게 먼저 준 금액이 있다면 그 금액 이상을 참고하세요.';
    }
    if (ev.key === 'funeral' && att.key !== 'attend') {
      tip += ' 4만 원은 피하고 3·5·7·10만 원 단위를 많이 써요.';
    }
    return tip;
  }

  function mealNoteOf(evKey) {
    if (evKey === 'wedding') {
      return '식대 참고 — 일반 웨딩홀 1인 7~10만 원 · 특급 호텔 12~20만 원 · 전국 식대 중간 6만 원(서울 8만 원, 2026-08 참가격)';
    }
    if (evKey === 'funeral') {
      return '문상 식사는 간단히 준비되는 경우가 많아 식대보다 조문과 마음이 기준이에요.';
    }
    if (evKey === 'dol') {
      return '돌잔치 상차림·식대는 지역과 업장마다 달라요. 봉투와 선물을 함께 챙기는 경우가 많아요.';
    }
    if (evKey === 'hwangap') {
      return '칠순·팔순 잔치는 가족 모임 중심이라 집안 관례와 식사 규모를 함께 참고하세요.';
    }
    return '집들이·출산은 식사보다 선물·봉투로 마음을 전하는 경우가 많아요.';
  }

  function factorText(att) {
    return att.factor.toFixed(1) + '(' + att.short + ')';
  }

  function recommend(input) {
    var norm = normalizeRecommendInput(input);
    var ev = findEvent(norm.event);
    var rel = findRelation(norm.relation);
    var att = findAttendance(norm.attendance);
    var base = BASE[ev.key][rel.key];
    var factor = att.factor;

    var rawRec = Math.round(base[0] * factor);
    var recommended, low, high;
    if (att.key === 'attend') {
      recommended = base[0];
      low = base[1];
      high = base[2];
    } else {
      recommended = niceNearest(base[0] * factor);
      low = niceNearest(base[1] * factor);
      high = niceCeil(base[2] * factor);
      if (high < low) high = low;
      if (recommended < low) recommended = low;
      if (recommended > high) recommended = high;
    }

    var env = ENVELOPE[ev.key];
    var gift = GIFT_RANGE[ev.key];
    var isGift = att.key === 'gift';
    var totalLow = isGift ? low + gift[0] : low;
    var totalHigh = isGift ? high + gift[1] : high;

    var contextText = ev.label + ' ' + ev.money + ' · ' + rel.label + ' · ' + att.label;
    var formulaText;
    if (att.key === 'attend') {
      formulaText = '기본 ' + fmtWon(base[0]) + ' × ' + factorText(att) + ' → ' + fmtWon(recommended);
    } else {
      formulaText = '기본 ' + fmtWon(base[0]) + ' × ' + factorText(att) + ' → ' + fmtInt(rawRec) + '원 → 관례 금액 ' + fmtWon(recommended);
    }

    return {
      event: ev.key,
      eventLabel: ev.label,
      money: ev.money,
      relation: rel.key,
      relationLabel: rel.label,
      attendance: att.key,
      attendanceLabel: att.label,
      factor: factor,
      baseRec: base[0],
      baseLow: base[1],
      baseHigh: base[2],
      rawRec: rawRec,
      recommended: recommended,
      low: low,
      high: high,
      rangeText: fmtRange(low, high),
      isGift: isGift,
      giftLow: gift[0],
      giftHigh: gift[1],
      giftRangeText: fmtRange(gift[0], gift[1]),
      totalLow: totalLow,
      totalHigh: totalHigh,
      totalRangeText: fmtRange(totalLow, totalHigh),
      envelope: {
        mainLabel: env.mainLabel, mainHanja: env.mainHanja, mainHangul: env.mainHangul,
        altLabel: env.altLabel, altHanja: env.altHanja, altHangul: env.altHangul,
        note: env.note
      },
      messages: buildMessages(ev.key, rel.key),
      tip: buildTip(ev, rel, att),
      mealNote: mealNoteOf(ev.key),
      contextText: contextText,
      formulaText: formulaText
    };
  }

  function recSummaryText(input, siteUrl) {
    var r = recommend(input);
    var lines = [];
    lines.push('[경조사비 추천 — 공식 기준 없음 · 참고 범위]');
    lines.push('· 상황: ' + r.contextText);
    lines.push('· 추천 금액: ' + fmtWon(r.recommended) + ' (참고 범위 ' + r.rangeText + ')');
    if (r.isGift) {
      lines.push('· 별도 화환·선물: ' + r.giftRangeText + ' · 합계 참고 ' + r.totalRangeText);
    }
    lines.push('· 봉투 문구: ' + r.envelope.mainHanja + ' (' + r.envelope.mainHangul + ') / ' + r.envelope.altHanja + ' (' + r.envelope.altHangul + ')');
    lines.push('· 문자 템플릿: ' + r.messages[0].text);
    lines.push('※ 정해진 기준은 없어요. 관계·지역·형편에 맞게 조정하세요.');
    if (siteUrl) {
      lines.push('');
      lines.push(siteUrl);
    }
    return lines.join('\n');
  }

  /* ── 장부 상태 정리 ───────────────────────────────────────── */
  function sanitizeRecord(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var name = normName(raw.name);
    if (!name) return null;
    if (name.length > NAME_MAX) name = name.slice(0, NAME_MAX).trim();
    var date = isValidKey(raw.date) ? raw.date : null;
    if (!date) return null;
    var amountN = parseNum(raw.amount);
    var amount = isFinite(amountN) ? Math.round(amountN) : 0;
    if (amount < 0) amount = 0;
    if (amount > AMOUNT_MAX) amount = AMOUNT_MAX;
    var memo = normName(raw.memo);
    if (memo.length > MEMO_MAX) memo = memo.slice(0, MEMO_MAX).trim();
    var id = (typeof raw.id === 'string' && raw.id.trim()) ? raw.id.trim().slice(0, 48) : fallbackId;
    if (!id) return null;
    return {
      id: id,
      direction: raw.direction === 'in' ? 'in' : 'out',
      name: name,
      relation: findLedgerRelation(raw.relation) ? raw.relation : 'other',
      event: findLedgerEvent(raw.event) ? raw.event : 'other',
      date: date,
      amount: amount,
      memo: memo
    };
  }

  function sanitizeState(input) {
    var src;
    if (Array.isArray(input)) src = input;
    else {
      var obj = (input && typeof input === 'object') ? input : {};
      src = Array.isArray(obj.records) ? obj.records : [];
    }
    var out = [], seen = {};
    for (var i = 0; i < src.length && out.length < MAX_RECORDS; i++) {
      var r = sanitizeRecord(src[i], 'auto-' + i);
      if (!r || seen[r.id]) continue;
      seen[r.id] = true;
      out.push(r);
    }
    return { records: out };
  }

  function defaultState() { return { records: [] }; }

  /* ── 장부 검증·추가·수정·삭제 ─────────────────────────────── */
  function validateFields(fields) {
    var f = fields || {};
    var name = normName(f.name);
    if (!name) return { ok: false, field: 'name', error: ERROR_TEXT.nameEmpty };
    if (name.length > NAME_MAX) return { ok: false, field: 'name', error: ERROR_TEXT.nameLong };
    var date = isValidKey(f.date) ? f.date : null;
    if (!date) return { ok: false, field: 'date', error: ERROR_TEXT.date };
    var amountN = parseNum(f.amount);
    if (!isFinite(amountN) || amountN < AMOUNT_MIN || amountN > AMOUNT_MAX) {
      return { ok: false, field: 'amount', error: ERROR_TEXT.amount };
    }
    var memo = normName(f.memo);
    if (memo.length > MEMO_MAX) return { ok: false, field: 'memo', error: ERROR_TEXT.memoLong };
    return {
      ok: true,
      value: {
        direction: f.direction === 'in' ? 'in' : 'out',
        name: name,
        relation: findLedgerRelation(f.relation) ? f.relation : 'other',
        event: findLedgerEvent(f.event) ? f.event : 'other',
        date: date,
        amount: Math.round(amountN),
        memo: memo
      }
    };
  }

  function makeId(records, base) {
    var id = base, n = 1;
    while (findRecord(records, id)) { n++; id = base + '-' + n; }
    return id;
  }

  function addRecord(records, fields, id) {
    var list = Array.isArray(records) ? records.slice() : [];
    if (list.length >= MAX_RECORDS) return { ok: false, field: 'max', error: ERROR_TEXT.max, list: list };
    var v = validateFields(fields);
    if (!v.ok) return { ok: false, field: v.field, error: v.error, list: list };
    var base = (typeof id === 'string' && id.trim()) ? id.trim().slice(0, 48) : 'r' + list.length;
    var rec = v.value;
    rec.id = makeId(list, base);
    list.push(rec);
    return { ok: true, list: list, record: rec };
  }

  function updateRecord(records, id, fields) {
    var list = Array.isArray(records) ? records.slice() : [];
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, field: 'id', error: ERROR_TEXT.notFound, list: list };
    var v = validateFields(fields);
    if (!v.ok) return { ok: false, field: v.field, error: v.error, list: list };
    var next = v.value;
    next.id = id;
    list[idx] = next;
    return { ok: true, list: list, record: next };
  }

  function removeRecord(records, id) {
    var list = Array.isArray(records) ? records : [];
    var out = [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id !== id) out.push(list[i]);
    return out;
  }

  /* ── 장부 합산·사람별 합산·필터 ───────────────────────────── */
  function calcLedger(records) {
    var list = Array.isArray(records) ? records : [];
    var receivedCount = 0, sentCount = 0;
    var receivedTotal = 0, sentTotal = 0;
    var people = [], map = {};
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r) continue;
      var amt = Number(r.amount);
      if (!isFinite(amt)) amt = 0;
      amt = Math.round(amt);
      var isIn = r.direction === 'in';
      if (isIn) { receivedCount += 1; receivedTotal += amt; }
      else { sentCount += 1; sentTotal += amt; }
      var key = personKey(r.name);
      if (!key) continue;
      if (!map[key]) {
        map[key] = {
          key: key, name: normName(r.name) || '이름 없음',
          received: 0, sent: 0, receivedCount: 0, sentCount: 0, count: 0,
          lastDate: '', firstIndex: i
        };
        people.push(map[key]);
      }
      var g = map[key];
      if (isIn) { g.received += amt; g.receivedCount += 1; }
      else { g.sent += amt; g.sentCount += 1; }
      g.count += 1;
      if (r.date && r.date > g.lastDate) g.lastDate = r.date;
    }
    for (var j = 0; j < people.length; j++) {
      var p = people[j];
      p.net = p.received - p.sent;
      p.giveBack = p.net > 0 ? p.net : 0;
      p.ahead = p.net < 0 ? -p.net : 0;
    }
    people.sort(function (a, b) {
      if (a.lastDate !== b.lastDate) return a.lastDate < b.lastDate ? 1 : -1;
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return a.firstIndex - b.firstIndex;
    });
    var net = receivedTotal - sentTotal;
    return {
      count: receivedCount + sentCount,
      receivedCount: receivedCount,
      sentCount: sentCount,
      receivedTotal: receivedTotal,
      sentTotal: sentTotal,
      net: net,
      giveBack: net > 0 ? net : 0,
      ahead: net < 0 ? -net : 0,
      people: people
    };
  }

  function filterRecords(records, filter) {
    var list = Array.isArray(records) ? records : [];
    var f = filter || {};
    var dir = (f.direction === 'in' || f.direction === 'out') ? f.direction : 'all';
    var ev = (f.event && f.event !== 'all') ? f.event : 'all';
    var rel = (f.relation && f.relation !== 'all') ? f.relation : 'all';
    var q = normName(f.query).replace(/\s+/g, '').toLowerCase();
    var matched = [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r) continue;
      if (dir !== 'all' && r.direction !== dir) continue;
      if (ev !== 'all' && r.event !== ev) continue;
      if (rel !== 'all' && r.relation !== rel) continue;
      if (q) {
        var hay = (String(r.name == null ? '' : r.name) + ' ' + String(r.memo == null ? '' : r.memo)).replace(/\s+/g, '').toLowerCase();
        if (hay.indexOf(q) < 0) continue;
      }
      matched.push({ rec: r, index: i });
    }
    matched.sort(function (a, b) {
      if (a.rec.date !== b.rec.date) return a.rec.date < b.rec.date ? 1 : -1;
      return b.index - a.index;
    });
    var out = [];
    for (var k = 0; k < matched.length; k++) out.push(matched[k].rec);
    return out;
  }

  /* ── 요약 문구 ────────────────────────────────────────────── */
  function balanceSentence(t) {
    if (t.net > 0) return '앞으로 ' + fmtWon(t.net) + '을 더 챙길 참고';
    if (t.net < 0) return '보낸 금액이 ' + fmtWon(-t.net) + ' 더 많아요 — 받을 차례';
    return '받은 금액과 보낸 금액이 같아요';
  }

  function personBalanceText(p) {
    if (p.net > 0) return '챙길 참고 ' + fmtWon(p.net);
    if (p.net < 0) return '받을 차례 ' + fmtWon(-p.net);
    return '균형';
  }

  function summaryText(state, siteUrl) {
    var st = sanitizeState(state);
    var t = calcLedger(st.records);
    var lines = [];
    lines.push('[경조사 장부 요약]');
    if (t.count === 0) {
      lines.push('· 아직 기록이 없어요.');
    } else {
      lines.push('· 받은 내역 ' + t.receivedCount + '건 ' + fmtWon(t.receivedTotal) + ' · 보낸 내역 ' + t.sentCount + '건 ' + fmtWon(t.sentTotal));
      lines.push('· 순차액(받은 − 보낸): ' + fmtSignedWon(t.net) + ' — ' + balanceSentence(t));
      if (t.people.length) {
        lines.push('');
        lines.push('[사람별 합산]');
        for (var i = 0; i < t.people.length; i++) {
          var p = t.people[i];
          lines.push('· ' + p.name + ' — 받은 ' + fmtWon(p.received) + ' · 보낸 ' + fmtWon(p.sent) + ' · ' + personBalanceText(p));
        }
      }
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
    else if (Array.isArray(obj.records)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    APP_SLUG: APP_SLUG,
    NAME_MAX: NAME_MAX,
    MEMO_MAX: MEMO_MAX,
    AMOUNT_MIN: AMOUNT_MIN,
    AMOUNT_MAX: AMOUNT_MAX,
    MAX_RECORDS: MAX_RECORDS,
    NICE_UNITS: NICE_UNITS,
    EVENTS: EVENTS,
    LEDGER_EVENTS: LEDGER_EVENTS,
    RELATIONS: RELATIONS,
    LEDGER_RELATIONS: LEDGER_RELATIONS,
    ATTENDANCES: ATTENDANCES,
    BASE: BASE,
    GIFT_RANGE: GIFT_RANGE,
    ENVELOPE: ENVELOPE,
    ERROR_TEXT: ERROR_TEXT,

    normName: normName, personKey: personKey,
    parseNum: parseNum, fmtInt: fmtInt, fmtWon: fmtWon,
    fmtSignedInt: fmtSignedInt, fmtSignedWon: fmtSignedWon, fmtRange: fmtRange,
    parseKey: parseKey, isValidKey: isValidKey, toKey: toKey, addDays: addDays, pad2: pad2,
    niceNearest: niceNearest, niceCeil: niceCeil,

    findEvent: findEvent, findLedgerEvent: findLedgerEvent,
    findRelation: findRelation, findLedgerRelation: findLedgerRelation,
    findAttendance: findAttendance, findRecord: findRecord,
    normalizeRecommendInput: normalizeRecommendInput,
    buildMessages: buildMessages, buildTip: buildTip, mealNoteOf: mealNoteOf,
    recommend: recommend, recSummaryText: recSummaryText,

    sanitizeRecord: sanitizeRecord, sanitizeState: sanitizeState, defaultState: defaultState,
    validateFields: validateFields, addRecord: addRecord, updateRecord: updateRecord,
    removeRecord: removeRecord, calcLedger: calcLedger, filterRecords: filterRecords,
    summaryText: summaryText, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EventMoney = api;
})(typeof window !== 'undefined' ? window : globalThis);
