/*!
 * calc.js — 구독료 총지출 계산기 · 해지 D-Day 트래커 (103호 /subscription-tracker/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.SubscriptionTracker 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · 요금은 원 단위 정수 0 ~ 1,000,000원. 주기는 'monthly'(매달) 또는 'yearly'(매년).
 *  · 연 환산액 yearOf(sub) = monthly → price × 12 · yearly → price
 *      총 연간 지출 totalYear = Σ yearOf(sub) (모든 구독: 유지 + 해지 검토)
 *      월간 총지출 month = round(totalYear ÷ 12)  (0.5원은 올림 → floor((2·totalYear + 12) ÷ 24))
 *      5년 누적 누수 fiveYear = totalYear × 5
 *      해지 검토(review) 절약: reviewYear = Σ review 구독 yearOf · reviewMonth = round(reviewYear ÷ 12)
 *          reviewFiveYear = reviewYear × 5 · 유지(keep)만 남기면 keepYear / keepMonth / keepFiveYear
 *  · 개별 구독 월 환산 monthEqOf(sub) = monthly → price · yearly → round(price ÷ 12) (0.5원 올림)
 *  · 카테고리 비중: 카테고리 5종(ott·shop·music·ai·etc)
 *      permille = round(catYear × 1000 ÷ totalYear) (totalYear 0이면 0, 0.5 올림 → floor((2000·catYear + totalYear) ÷ (2·totalYear)))
 *      pctText = '{permille // 10}.{permille % 10}%' · ranked = catYear > 0, catYear 내림차순(동률이면 CATEGORIES 순서)
 *  · 결제일 D-Day: payDate(다음 결제일, YYYY-MM-DD)가 있는 구독만
 *      nextPay = payDate 를 주기 단위로 오늘(today) 이상이 될 때까지 굴린다.
 *          monthly → addMonthsClamped(payDate, n) (그 달 마지막 날 넘으면 말일로 클램프: 1/31 → 2/28)
 *          yearly  → addYearsClamped(payDate, n) (2/29 → 평년 2/28)
 *      daysLeft = nextPay − today · label = daysLeft 0이면 'D-DAY', 아니면 'D-N'
 *      status: 0 'today' · 1~7 'soon' · 8+ 'later' · payDate 없음 'none'
 *      정렬: daysLeft 오름차순, 같으면 구독 목록 순서 · 이번 달 결제 = nextPay 의 YYYY-MM 이 today 의 YYYY-MM 과 같은 것
 *  · 무료체험 종료: trialEnd(YYYY-MM-DD) 가 있으면 daysLeft = trialEnd − today
 *      status: <0 'ended' · 0 'today' · 1~3 'alert' · 4+ 'upcoming' · 없음 'none'
 *      alert = 0 ≤ daysLeft ≤ 3 (무료체험 종료 D-3 알림)
 *  · 구독 개수 최대 60개 · 이름 1~30자 · 요금 0~1,000,000원 · 상태 'keep'(유지) / 'review'(해지 검토)
 *  · 이 앱은 참고용 계산·기록 도구이며 실제 요금·결제·해지 약관을 대신하지 않습니다. 요금은 2026-12-31 공개 요금이며 바뀔 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-31';
  var APP_SLUG = 'subscription-tracker';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var PRICE_MAX = 1000000;
  var NAME_MAX = 30;
  var MAX_SUBS = 60;
  var TRIAL_ALERT_DAYS = 3;
  var PAY_SOON_DAYS = 7;
  var MAX_LOOP = 2400;

  /* 카테고리 5종 — 순서가 화면 순서·비중 동률 순서 */
  var CATEGORIES = [
    { key: 'ott', label: 'OTT', title: 'OTT·영상', emoji: '🎬', color: '#C5A46D' },
    { key: 'shop', label: '쇼핑·멤버십', title: '쇼핑·멤버십', emoji: '🛒', color: '#D97757' },
    { key: 'music', label: '음악', title: '음악', emoji: '🎵', color: '#8FBF9F' },
    { key: 'ai', label: 'AI·클라우드', title: 'AI·클라우드', emoji: '🤖', color: '#7C8CF8' },
    { key: 'etc', label: '기타', title: '기타', emoji: '📦', color: '#E58BC2' }
  ];

  /* 구독 프리셋 42종 — 2026-12-31 공개 요금(부가세 포함·웹 결제 기준). 바뀔 수 있음. */
  var PRESETS = [
    /* OTT·영상 */
    { id: 'netflix-ad', service: '넷플릭스', plan: '광고형 스탠다드', name: '넷플릭스 광고형 스탠다드', price: 7000, cycle: 'monthly', category: 'ott', emoji: '🎬' },
    { id: 'netflix-std', service: '넷플릭스', plan: '스탠다드', name: '넷플릭스 스탠다드', price: 13500, cycle: 'monthly', category: 'ott', emoji: '🎬' },
    { id: 'netflix-prem', service: '넷플릭스', plan: '프리미엄', name: '넷플릭스 프리미엄', price: 17000, cycle: 'monthly', category: 'ott', emoji: '🎬' },
    { id: 'youtube-prem', service: '유튜브 프리미엄', plan: '프리미엄', name: '유튜브 프리미엄', price: 14900, cycle: 'monthly', category: 'ott', emoji: '▶️' },
    { id: 'youtube-lite', service: '유튜브 프리미엄', plan: '라이트', name: '유튜브 프리미엄 라이트', price: 8500, cycle: 'monthly', category: 'ott', emoji: '▶️' },
    { id: 'tving-ad', service: '티빙', plan: '광고형 스탠다드', name: '티빙 광고형 스탠다드', price: 5500, cycle: 'monthly', category: 'ott', emoji: '📺' },
    { id: 'tving-basic', service: '티빙', plan: '베이직', name: '티빙 베이직', price: 9500, cycle: 'monthly', category: 'ott', emoji: '📺' },
    { id: 'tving-std', service: '티빙', plan: '스탠다드', name: '티빙 스탠다드', price: 13500, cycle: 'monthly', category: 'ott', emoji: '📺' },
    { id: 'tving-prem', service: '티빙', plan: '프리미엄', name: '티빙 프리미엄', price: 17000, cycle: 'monthly', category: 'ott', emoji: '📺' },
    { id: 'wavve-ad', service: '웨이브', plan: '광고형 스탠다드', name: '웨이브 광고형 스탠다드', price: 5500, cycle: 'monthly', category: 'ott', emoji: '🌊' },
    { id: 'wavve-basic', service: '웨이브', plan: '베이직', name: '웨이브 베이직', price: 7900, cycle: 'monthly', category: 'ott', emoji: '🌊' },
    { id: 'wavve-std', service: '웨이브', plan: '스탠다드', name: '웨이브 스탠다드', price: 10900, cycle: 'monthly', category: 'ott', emoji: '🌊' },
    { id: 'wavve-prem', service: '웨이브', plan: '프리미엄', name: '웨이브 프리미엄', price: 13900, cycle: 'monthly', category: 'ott', emoji: '🌊' },
    { id: 'disney-ad', service: '디즈니+', plan: '광고형 스탠다드', name: '디즈니+ 광고형 스탠다드', price: 7000, cycle: 'monthly', category: 'ott', emoji: '🏰' },
    { id: 'disney-std', service: '디즈니+', plan: '스탠다드', name: '디즈니+ 스탠다드', price: 11500, cycle: 'monthly', category: 'ott', emoji: '🏰' },
    { id: 'disney-prem', service: '디즈니+', plan: '프리미엄', name: '디즈니+ 프리미엄', price: 16500, cycle: 'monthly', category: 'ott', emoji: '🏰' },

    /* 쇼핑·멤버십 */
    { id: 'coupang-wow', service: '쿠팡 와우', plan: '와우 멤버십', name: '쿠팡 와우 멤버십', price: 7890, cycle: 'monthly', category: 'shop', emoji: '🚀' },
    { id: 'naver-monthly', service: '네이버 멤버십(옛 네이버플러스)', plan: '월간', name: '네이버 멤버십 월간', price: 4900, cycle: 'monthly', category: 'shop', emoji: '🟢' },
    { id: 'naver-yearly', service: '네이버 멤버십(옛 네이버플러스)', plan: '연간', name: '네이버 멤버십 연간', price: 46800, cycle: 'yearly', category: 'shop', emoji: '🟢' },

    /* 음악 */
    { id: 'melon-mobile', service: '멜론', plan: '모바일 스트리밍클럽', name: '멜론 모바일 스트리밍클럽', price: 7590, cycle: 'monthly', category: 'music', emoji: '🍈' },
    { id: 'melon-std', service: '멜론', plan: '스트리밍클럽', name: '멜론 스트리밍클럽', price: 8690, cycle: 'monthly', category: 'music', emoji: '🍈' },
    { id: 'melon-plus', service: '멜론', plan: '스트리밍 플러스', name: '멜론 스트리밍 플러스', price: 11990, cycle: 'monthly', category: 'music', emoji: '🍈' },
    { id: 'melon-hifi', service: '멜론', plan: 'Hi-Fi 스트리밍클럽', name: '멜론 Hi-Fi 스트리밍클럽', price: 13200, cycle: 'monthly', category: 'music', emoji: '🍈' },
    { id: 'spotify-basic', service: '스포티파이', plan: '베이직', name: '스포티파이 베이직', price: 8690, cycle: 'monthly', category: 'music', emoji: '🎧' },
    { id: 'spotify-ind', service: '스포티파이', plan: '개인', name: '스포티파이 개인', price: 11990, cycle: 'monthly', category: 'music', emoji: '🎧' },
    { id: 'spotify-duo', service: '스포티파이', plan: '듀오', name: '스포티파이 듀오', price: 17985, cycle: 'monthly', category: 'music', emoji: '🎧' },
    { id: 'ytmusic-prem', service: '유튜브 뮤직', plan: '뮤직 프리미엄', name: '유튜브 뮤직 프리미엄', price: 11990, cycle: 'monthly', category: 'music', emoji: '🎵' },

    /* AI·클라우드 */
    { id: 'icloud-50', service: 'iCloud+', plan: '50GB', name: 'iCloud+ 50GB', price: 1100, cycle: 'monthly', category: 'ai', emoji: '☁️' },
    { id: 'icloud-200', service: 'iCloud+', plan: '200GB', name: 'iCloud+ 200GB', price: 4400, cycle: 'monthly', category: 'ai', emoji: '☁️' },
    { id: 'icloud-2tb', service: 'iCloud+', plan: '2TB', name: 'iCloud+ 2TB', price: 14000, cycle: 'monthly', category: 'ai', emoji: '☁️' },
    { id: 'googleone-100', service: 'Google One', plan: 'Basic 100GB', name: 'Google One Basic 100GB', price: 2400, cycle: 'monthly', category: 'ai', emoji: '🔵' },
    { id: 'googleone-200', service: 'Google One', plan: 'Standard 200GB', name: 'Google One Standard 200GB', price: 3700, cycle: 'monthly', category: 'ai', emoji: '🔵' },
    { id: 'googleone-ai400', service: 'Google One', plan: 'AI Plus 400GB', name: 'Google One AI Plus 400GB', price: 7500, cycle: 'monthly', category: 'ai', emoji: '🔵' },
    { id: 'googleone-ai2tb', service: 'Google One', plan: 'AI Plus 2TB', name: 'Google One AI Plus 2TB', price: 11900, cycle: 'monthly', category: 'ai', emoji: '🔵' },
    { id: 'chatgpt-plus', service: 'ChatGPT', plan: 'Plus', name: 'ChatGPT Plus', price: 29000, cycle: 'monthly', category: 'ai', emoji: '🤖' },
    { id: 'chatgpt-go', service: 'ChatGPT', plan: 'Go', name: 'ChatGPT Go', price: 13000, cycle: 'monthly', category: 'ai', emoji: '🤖' },
    { id: 'm365-personal', service: 'Microsoft 365', plan: 'Personal 월간', name: 'Microsoft 365 Personal 월간', price: 12500, cycle: 'monthly', category: 'ai', emoji: '📎' },
    { id: 'm365-personal-y', service: 'Microsoft 365', plan: 'Personal 연간', name: 'Microsoft 365 Personal 연간', price: 125000, cycle: 'yearly', category: 'ai', emoji: '📎' },
    { id: 'm365-family', service: 'Microsoft 365', plan: 'Family 월간', name: 'Microsoft 365 Family 월간', price: 15500, cycle: 'monthly', category: 'ai', emoji: '📎' },
    { id: 'm365-family-y', service: 'Microsoft 365', plan: 'Family 연간', name: 'Microsoft 365 Family 연간', price: 155000, cycle: 'yearly', category: 'ai', emoji: '📎' },

    /* 기타 */
    { id: 'millie-monthly', service: '밀리의 서재', plan: '월 정기구독', name: '밀리의 서재 월 정기구독', price: 11900, cycle: 'monthly', category: 'etc', emoji: '📚' },
    { id: 'millie-yearly', service: '밀리의 서재', plan: '연 정기구독', name: '밀리의 서재 연 정기구독', price: 119000, cycle: 'yearly', category: 'etc', emoji: '📚' }
  ];

  /* 서비스별 프리셋 묶음 (화면 표시 순서 = PRESETS 순서) */
  var PRESET_GROUPS = (function () {
    var groups = [], byService = {};
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i];
      if (!byService[p.service]) {
        byService[p.service] = { service: p.service, emoji: p.emoji, category: p.category, items: [] };
        groups.push(byService[p.service]);
      }
      byService[p.service].items.push(p);
    }
    return groups;
  })();

  var ERROR_TEXT = {
    nameEmpty: '구독 이름을 1~30자로 적어 주세요.',
    nameLong: '구독 이름은 30자 이하로 적어 주세요.',
    price: '요금은 0~1,000,000원 사이로 입력해 주세요.',
    max: '구독은 60개까지 넣을 수 있어요.',
    dup: '이미 담긴 프리셋이에요.',
    noPreset: '없는 프리셋입니다.',
    notFound: '구독을 찾지 못했어요.'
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
    if (!d) return null;
    d.setDate(d.getDate() + Number(n));
    return toKey(d);
  }

  function utcOf(key) {
    var d = parseKey(key);
    if (!d) return null;
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  }

  /* a − b (일). 둘 다 YYYY-MM-DD 유효 키일 때만 숫자, 아니면 null */
  function diffDays(a, b) {
    var ua = utcOf(a), ub = utcOf(b);
    if (ua == null || ub == null) return null;
    return Math.round((ua - ub) / 86400000);
  }

  function weekdayOf(key) {
    var d = parseKey(key);
    return d ? d.getDay() : null;
  }

  /* 달 더하기 — 그 달 마지막 날을 넘으면 말일로 클램프 (1/31 + 1개월 → 2/28) */
  function addMonthsClamped(key, n) {
    var d = parseKey(key);
    if (!d) return null;
    var total = d.getFullYear() * 12 + d.getMonth() + Number(n);
    var ny = Math.floor(total / 12);
    var nm = total - ny * 12;
    var last = new Date(ny, nm + 1, 0).getDate();
    var day = Math.min(d.getDate(), last);
    return ('0000' + ny).slice(-4) + '-' + pad2(nm + 1) + '-' + pad2(day);
  }

  /* 해 더하기 — 2/29 는 평년 2/28 로 클램프 */
  function addYearsClamped(key, n) {
    var d = parseKey(key);
    if (!d) return null;
    var ny = d.getFullYear() + Number(n);
    var last = new Date(ny, d.getMonth() + 1, 0).getDate();
    var day = Math.min(d.getDate(), last);
    return ('0000' + ny).slice(-4) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(day);
  }

  /* ── 숫자·표시 ────────────────────────────────────────────── */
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

  /* 반올림 나눗셈(0.5 올림) — 음수는 다루지 않는다 */
  function rdiv(n, d) {
    if (!d) return 0;
    return Math.floor((2 * n + d) / (2 * d));
  }

  function fmtPct1(permille) {
    var p = Math.max(0, Math.round(Number(permille) || 0));
    return Math.floor(p / 10) + '.' + (p % 10) + '%';
  }

  /* ── 카테고리·프리셋 도우미 ───────────────────────────────── */
  function findCategory(key) {
    for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].key === key) return CATEGORIES[i];
    return null;
  }

  function findPreset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  function addedPresetIds(subs) {
    var out = {};
    if (!subs || !subs.length) return out;
    for (var i = 0; i < subs.length; i++) if (subs[i] && subs[i].presetId) out[subs[i].presetId] = true;
    return out;
  }

  function findSub(subs, id) {
    if (!subs) return null;
    for (var i = 0; i < subs.length; i++) if (subs[i] && subs[i].id === id) return subs[i];
    return null;
  }

  /* ── 상태 정리 ────────────────────────────────────────────── */
  function normName(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function sanitizeSub(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var name = normName(raw.name);
    if (!name) return null;
    if (name.length > NAME_MAX) name = name.slice(0, NAME_MAX).trim();
    var id = (typeof raw.id === 'string' && raw.id.trim()) ? raw.id.trim().slice(0, 48) : fallbackId;
    if (!id) return null;
    var cat = findCategory(raw.category) ? raw.category : 'etc';
    var pn = parseNum(raw.price);
    var price = isFinite(pn) ? Math.round(pn) : 0;
    if (price < 0) price = 0;
    if (price > PRICE_MAX) price = PRICE_MAX;
    var cycle = raw.cycle === 'yearly' ? 'yearly' : 'monthly';
    var payDate = isValidKey(raw.payDate) ? raw.payDate : null;
    var trialEnd = isValidKey(raw.trialEnd) ? raw.trialEnd : null;
    var status = raw.status === 'review' ? 'review' : 'keep';
    var presetId = (typeof raw.presetId === 'string' && raw.presetId.trim()) ? raw.presetId.trim().slice(0, 48) : null;
    return {
      id: id, presetId: presetId, name: name, category: cat, price: price,
      cycle: cycle, payDate: payDate, trialEnd: trialEnd, status: status
    };
  }

  function sanitizeState(input) {
    var obj = (input && typeof input === 'object') ? input : {};
    var src = Array.isArray(obj.subs) ? obj.subs : [];
    var out = [], seen = {};
    for (var i = 0; i < src.length && out.length < MAX_SUBS; i++) {
      var s = sanitizeSub(src[i], 'auto-' + i);
      if (!s || seen[s.id]) continue;
      seen[s.id] = true;
      out.push(s);
    }
    return { subs: out };
  }

  function defaultState() { return { subs: [] }; }

  /* ── 금액 계산 ────────────────────────────────────────────── */
  function yearOf(sub) {
    return sub.cycle === 'yearly' ? sub.price : sub.price * 12;
  }

  function monthEqOf(sub) {
    return sub.cycle === 'yearly' ? rdiv(sub.price, 12) : sub.price;
  }

  function calcTotals(subs) {
    var list = Array.isArray(subs) ? subs : [];
    var totalYear = 0, keepYear = 0, reviewYear = 0;
    var keepCount = 0, reviewCount = 0, monthlyCount = 0, yearlyCount = 0;
    var monthlyPay = 0, yearlyPay = 0;
    var catYear = {}, catCount = {};
    var i;
    for (i = 0; i < CATEGORIES.length; i++) { catYear[CATEGORIES[i].key] = 0; catCount[CATEGORIES[i].key] = 0; }
    for (i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      var y = yearOf(s);
      totalYear += y;
      if (s.status === 'review') { reviewYear += y; reviewCount++; }
      else { keepYear += y; keepCount++; }
      if (s.cycle === 'yearly') { yearlyCount++; yearlyPay += s.price; }
      else { monthlyCount++; monthlyPay += s.price; }
      var ck = findCategory(s.category) ? s.category : 'etc';
      catYear[ck] += y;
      catCount[ck] += 1;
    }
    var categories = [];
    for (i = 0; i < CATEGORIES.length; i++) {
      var c = CATEGORIES[i];
      var cy = catYear[c.key];
      var permille = totalYear > 0 ? rdiv(cy * 1000, totalYear) : 0;
      categories.push({
        key: c.key, label: c.label, title: c.title, emoji: c.emoji, color: c.color,
        year: cy, month: rdiv(cy, 12), permille: permille, pctText: fmtPct1(permille), count: catCount[c.key]
      });
    }
    var ranked = [];
    for (i = 0; i < categories.length; i++) if (categories[i].year > 0) ranked.push(categories[i]);
    ranked.sort(function (a, b) {
      if (b.year !== a.year) return b.year - a.year;
      var ia = 0, ib = 0, j;
      for (j = 0; j < CATEGORIES.length; j++) { if (CATEGORIES[j].key === a.key) ia = j; if (CATEGORIES[j].key === b.key) ib = j; }
      return ia - ib;
    });
    return {
      count: list.length,
      keepCount: keepCount,
      reviewCount: reviewCount,
      monthlyCount: monthlyCount,
      yearlyCount: yearlyCount,
      monthlyPay: monthlyPay,
      yearlyPay: yearlyPay,
      totalYear: totalYear,
      month: rdiv(totalYear, 12),
      fiveYear: totalYear * 5,
      keepYear: keepYear,
      keepMonth: rdiv(keepYear, 12),
      keepFiveYear: keepYear * 5,
      reviewYear: reviewYear,
      reviewMonth: rdiv(reviewYear, 12),
      reviewFiveYear: reviewYear * 5,
      categories: categories,
      ranked: ranked,
      topCategory: ranked.length ? ranked[0] : null
    };
  }

  /* ── 결제일 D-Day ─────────────────────────────────────────── */
  function nextPayDate(sub, today) {
    if (!sub || !isValidKey(sub.payDate) || !isValidKey(today)) return null;
    var base = sub.payDate;
    var step = 0, cur = base;
    while (diffDays(cur, today) < 0 && step < MAX_LOOP) {
      step++;
      cur = sub.cycle === 'yearly' ? addYearsClamped(base, step) : addMonthsClamped(base, step);
    }
    if (diffDays(cur, today) < 0) return null;
    return cur;
  }

  function payCalc(sub, today) {
    var next = nextPayDate(sub, today);
    if (!next) return { set: false, nextDate: null, daysLeft: null, label: null, status: 'none' };
    var dl = diffDays(next, today);
    var status = dl === 0 ? 'today' : (dl <= PAY_SOON_DAYS ? 'soon' : 'later');
    return { set: true, nextDate: next, daysLeft: dl, label: dl === 0 ? 'D-DAY' : 'D-' + dl, status: status };
  }

  function trialCalc(sub, today) {
    if (!sub || !isValidKey(sub.trialEnd) || !isValidKey(today)) {
      return { set: false, date: null, daysLeft: null, label: null, status: 'none', alert: false };
    }
    var dl = diffDays(sub.trialEnd, today);
    var status, label;
    if (dl < 0) { status = 'ended'; label = '종료 ' + (-dl) + '일 지남'; }
    else if (dl === 0) { status = 'today'; label = '오늘 종료'; }
    else if (dl <= TRIAL_ALERT_DAYS) { status = 'alert'; label = 'D-' + dl; }
    else { status = 'upcoming'; label = 'D-' + dl; }
    return { set: true, date: sub.trialEnd, daysLeft: dl, label: label, status: status, alert: dl >= 0 && dl <= TRIAL_ALERT_DAYS };
  }

  function paymentSchedule(subs, today) {
    var list = Array.isArray(subs) ? subs : [];
    var rows = [];
    var thisMonthCount = 0, thisMonthAmount = 0, next7Count = 0, next7Amount = 0;
    var todayMonth = isValidKey(today) ? today.slice(0, 7) : '';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      var pc = payCalc(s, today);
      if (!pc.set) continue;
      rows.push({
        id: s.id, name: s.name, emoji: (findCategory(s.category) || CATEGORIES[4]).emoji,
        category: s.category, cycle: s.cycle, price: s.price, status: s.status,
        nextDate: pc.nextDate, daysLeft: pc.daysLeft, label: pc.label, statusPay: pc.status, index: i
      });
      if (pc.nextDate.slice(0, 7) === todayMonth) { thisMonthCount++; thisMonthAmount += s.price; }
      if (pc.daysLeft <= PAY_SOON_DAYS) { next7Count++; next7Amount += s.price; }
    }
    rows.sort(function (a, b) {
      if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
      return a.index - b.index;
    });
    return {
      rows: rows,
      count: rows.length,
      thisMonthCount: thisMonthCount,
      thisMonthAmount: thisMonthAmount,
      next7Count: next7Count,
      next7Amount: next7Amount,
      next: rows.length ? rows[0] : null
    };
  }

  function trialAlerts(subs, today) {
    var list = Array.isArray(subs) ? subs : [];
    var rows = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      var tc = trialCalc(s, today);
      if (!tc.alert) continue;
      rows.push({
        id: s.id, name: s.name, emoji: (findCategory(s.category) || CATEGORIES[4]).emoji,
        category: s.category, cycle: s.cycle, price: s.price, date: tc.date,
        daysLeft: tc.daysLeft, label: tc.label, status: tc.status, index: i
      });
    }
    rows.sort(function (a, b) {
      if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
      return a.index - b.index;
    });
    return { rows: rows, count: rows.length };
  }

  /* ── 추가·수정·삭제 ───────────────────────────────────────── */
  function makeId(subs, base) {
    var id = base, n = 1;
    while (findSub(subs, id)) { n++; id = base + '-' + n; }
    return id;
  }

  function validateFields(fields) {
    var name = normName(fields && fields.name);
    if (!name) return { ok: false, field: 'name', error: ERROR_TEXT.nameEmpty };
    if (name.length > NAME_MAX) return { ok: false, field: 'name', error: ERROR_TEXT.nameLong };
    var pn = parseNum(fields && fields.price);
    if (!isFinite(pn) || pn < 0 || pn > PRICE_MAX) return { ok: false, field: 'price', error: ERROR_TEXT.price };
    return { ok: true, name: name, price: Math.round(pn) };
  }

  function addCustom(subs, fields, id) {
    var list = Array.isArray(subs) ? subs.slice() : [];
    if (list.length >= MAX_SUBS) return { ok: false, field: 'max', error: ERROR_TEXT.max, list: list };
    var v = validateFields(fields);
    if (!v.ok) return { ok: false, field: v.field, error: v.error, list: list };
    var base = (typeof id === 'string' && id.trim()) ? id.trim().slice(0, 48) : 'c' + list.length;
    var sub = {
      id: makeId(list, base),
      presetId: (typeof fields.presetId === 'string' && fields.presetId.trim()) ? fields.presetId.trim().slice(0, 48) : null,
      name: v.name,
      category: findCategory(fields.category) ? fields.category : 'etc',
      price: v.price,
      cycle: fields.cycle === 'yearly' ? 'yearly' : 'monthly',
      payDate: isValidKey(fields.payDate) ? fields.payDate : null,
      trialEnd: isValidKey(fields.trialEnd) ? fields.trialEnd : null,
      status: fields.status === 'review' ? 'review' : 'keep'
    };
    list.push(sub);
    return { ok: true, list: list, sub: sub };
  }

  function addPreset(subs, presetId, id) {
    var list = Array.isArray(subs) ? subs.slice() : [];
    var p = findPreset(presetId);
    if (!p) return { ok: false, field: 'preset', error: ERROR_TEXT.noPreset, list: list };
    if (addedPresetIds(list)[presetId]) return { ok: false, field: 'preset', error: ERROR_TEXT.dup, list: list };
    if (list.length >= MAX_SUBS) return { ok: false, field: 'max', error: ERROR_TEXT.max, list: list };
    var base = (typeof id === 'string' && id.trim()) ? id.trim().slice(0, 48) : 'p-' + p.id;
    var sub = {
      id: makeId(list, base),
      presetId: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      cycle: p.cycle,
      payDate: null,
      trialEnd: null,
      status: 'keep'
    };
    list.push(sub);
    return { ok: true, list: list, sub: sub };
  }

  function updateSub(subs, id, fields) {
    var list = Array.isArray(subs) ? subs.slice() : [];
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) { idx = i; break; }
    if (idx < 0) return { ok: false, field: 'id', error: ERROR_TEXT.notFound, list: list };
    var v = validateFields(fields);
    if (!v.ok) return { ok: false, field: v.field, error: v.error, list: list };
    var cur = list[idx];
    list[idx] = {
      id: cur.id,
      presetId: cur.presetId,
      name: v.name,
      category: findCategory(fields.category) ? fields.category : cur.category,
      price: v.price,
      cycle: fields.cycle === 'yearly' ? 'yearly' : 'monthly',
      payDate: isValidKey(fields.payDate) ? fields.payDate : null,
      trialEnd: isValidKey(fields.trialEnd) ? fields.trialEnd : null,
      status: fields.status === 'review' ? 'review' : 'keep'
    };
    return { ok: true, list: list, sub: list[idx] };
  }

  function removeSub(subs, id) {
    var list = Array.isArray(subs) ? subs : [];
    var out = [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id !== id) out.push(list[i]);
    return out;
  }

  function toggleStatus(subs, id, forced) {
    var list = Array.isArray(subs) ? subs.slice() : [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) {
        var cur = list[i];
        var next = (forced === 'keep' || forced === 'review') ? forced : (cur.status === 'review' ? 'keep' : 'review');
        list[i] = {
          id: cur.id, presetId: cur.presetId, name: cur.name, category: cur.category, price: cur.price,
          cycle: cur.cycle, payDate: cur.payDate, trialEnd: cur.trialEnd, status: next
        };
        break;
      }
    }
    return list;
  }

  /* ── 공유용 요약 ──────────────────────────────────────────── */
  function summaryText(state, today, siteUrl) {
    var st = sanitizeState(state);
    var tk = isValidKey(today) ? today : DATA_DATE;
    var t = calcTotals(st.subs);
    var sch = paymentSchedule(st.subs, tk);
    var ta = trialAlerts(st.subs, tk);
    var lines = [];
    lines.push('[구독료 요약] 구독 ' + t.count + '개 (유지 ' + t.keepCount + ' · 해지 검토 ' + t.reviewCount + ')');
    lines.push('· 월 총지출: ' + fmtWon(t.month) + ' · 연 총지출: ' + fmtWon(t.totalYear));
    lines.push('· 5년 누적 누수: ' + fmtWon(t.fiveYear));
    if (t.reviewCount > 0) {
      lines.push('· 해지 검토 ' + t.reviewCount + '개만 꺼도 월 ' + fmtWon(t.reviewMonth) + ' · 연 ' + fmtWon(t.reviewYear) + ' · 5년 ' + fmtWon(t.reviewFiveYear) + ' 절약');
    } else {
      lines.push('· 해지 검토 중인 구독이 없어요');
    }
    if (t.ranked.length) {
      lines.push('');
      lines.push('[카테고리 비중]');
      for (var i = 0; i < t.ranked.length; i++) {
        var c = t.ranked[i];
        lines.push('· ' + c.label + ' ' + c.pctText + ' · 월 ' + fmtWon(c.month) + ' (연 ' + fmtWon(c.year) + ')');
      }
      lines.push('· 가장 큰 비중: ' + t.topCategory.label + ' ' + t.topCategory.pctText);
    }
    if (sch.count > 0) {
      lines.push('');
      lines.push('[결제일 D-Day] 이번 달 ' + sch.thisMonthCount + '건 ' + fmtWon(sch.thisMonthAmount));
      for (var j = 0; j < sch.rows.length; j++) {
        var r = sch.rows[j];
        lines.push('· ' + r.label + ' (' + r.nextDate + ') ' + r.name + ' ' + fmtWon(r.price) + (r.statusPay === 'soon' ? ' · 곧 결제' : ''));
      }
    }
    if (ta.count > 0) {
      lines.push('');
      lines.push('[무료체험 종료 임박]');
      for (var k = 0; k < ta.rows.length; k++) {
        var a = ta.rows[k];
        lines.push('· ' + (a.daysLeft === 0 ? '오늘 종료' : 'D-' + a.daysLeft) + ' (' + a.date + ') ' + a.name + ' — 계속 쓰면 ' + (a.cycle === 'yearly' ? '연 ' : '월 ') + fmtWon(a.price) + ' 결제');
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
    else if (Array.isArray(obj.subs)) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    APP_SLUG: APP_SLUG,
    WEEKDAYS: WEEKDAYS,
    PRICE_MAX: PRICE_MAX,
    NAME_MAX: NAME_MAX,
    MAX_SUBS: MAX_SUBS,
    TRIAL_ALERT_DAYS: TRIAL_ALERT_DAYS,
    PAY_SOON_DAYS: PAY_SOON_DAYS,
    CATEGORIES: CATEGORIES,
    PRESETS: PRESETS,
    PRESET_GROUPS: PRESET_GROUPS,
    ERROR_TEXT: ERROR_TEXT,

    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    addMonthsClamped: addMonthsClamped, addYearsClamped: addYearsClamped,
    parseNum: parseNum, fmtInt: fmtInt, fmtWon: fmtWon, rdiv: rdiv, fmtPct1: fmtPct1,

    findCategory: findCategory, findPreset: findPreset, addedPresetIds: addedPresetIds, findSub: findSub,
    normName: normName, sanitizeSub: sanitizeSub, sanitizeState: sanitizeState, defaultState: defaultState,
    yearOf: yearOf, monthEqOf: monthEqOf, calcTotals: calcTotals,
    nextPayDate: nextPayDate, payCalc: payCalc, trialCalc: trialCalc,
    paymentSchedule: paymentSchedule, trialAlerts: trialAlerts,
    addCustom: addCustom, addPreset: addPreset, updateSub: updateSub, removeSub: removeSub, toggleStatus: toggleStatus,
    summaryText: summaryText, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SubscriptionTracker = api;
})(typeof window !== 'undefined' ? window : globalThis);
