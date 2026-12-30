/*!
 * calc.js — 냉장고 유통기한 D-Day · 장보기 체크 메모 (91호 /grocery-fridge/)
 * 순수 함수만 둡니다(DOM·localStorage 접근 없음).
 * 브라우저에서는 window.FridgeCalc, 검산 스크립트에서는 quickjs 로 같은 파일을 불러 씁니다.
 *
 * 날짜 계산 규칙
 *  · 모든 날짜는 'YYYY-MM-DD' 문자열(달력 날짜)이고, UTC 자정 기준 일련번호(일 수)로 바꿔 뺍니다.
 *    (서머타임·시간대와 무관하게 '달력 날짜 차이'가 정확히 정수가 됩니다.)
 *  · daysLeft = 소비기한 일련번호 − 오늘 일련번호  (음수 = 지남, 0 = 오늘, 양수 = 남음)
 *  · 상태(level): over(지남) / soon(D-0~3) / warn(D-4~7) / ok(D-8 이상) / none(날짜 없음)
 */
(function (root) {
  'use strict';

  var DAY_MS = 86400000;
  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  var ZONES = ['fridge', 'freezer', 'room'];
  var CATS = ['veg', 'meat', 'dairy', 'drink', 'sauce', 'other'];

  var ZONE_LABEL = { fridge: '냉장', freezer: '냉동', room: '실온' };
  var ZONE_EMOJI = { fridge: '🧊', freezer: '❄️', room: '🧺' };
  var CAT_LABEL = { veg: '채소', meat: '육류', dairy: '유제품', drink: '음료', sauce: '소스', other: '기타' };
  var CAT_EMOJI = { veg: '🥬', meat: '🥩', dairy: '🥛', drink: '🥤', sauce: '🫙', other: '📦' };
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var MAX_NAME = 40;
  var MAX_QTY = 14;
  var MAX_MEMO = 80;
  var MAX_PRICE = 10000000;   // 1,000만 원
  var MAX_ITEMS = 500;

  /* ── 작은 도우미 ─────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

  function cleanStr(s, max) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function normName(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
  }

  /* 'YYYY-MM-DD' → { y, m, d } (실제 달력에 있는 날짜만) 또는 null */
  function parseISO(s) {
    if (typeof s !== 'string') return null;
    var m = ISO_RE.exec(s.trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  /* 'YYYY-MM-DD' → UTC 자정 기준 일련번호(일 수) 또는 null */
  function dayNum(iso) {
    var p = parseISO(iso);
    if (!p) return null;
    return Math.round(Date.UTC(p.y, p.m - 1, p.d) / DAY_MS);
  }

  /* 'YYYY-MM-DD' 에 days 일을 더한 'YYYY-MM-DD' (윤년·월·연도 넘김 자동) */
  function addDaysISO(iso, days) {
    var n = dayNum(iso);
    if (n === null || typeof days !== 'number' || !isFinite(days)) return '';
    var t = new Date((n + Math.round(days)) * DAY_MS);
    return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate());
  }

  /* 소비기한까지 남은 날 수 (음수 = 지남, null = 날짜 없음/잘못된 날짜) */
  function daysLeft(expireISO, todayISO) {
    var a = dayNum(expireISO);
    var b = dayNum(todayISO);
    if (a === null || b === null) return null;
    return a - b;
  }

  function weekdayKo(iso) {
    var n = dayNum(iso);
    if (n === null) return '';
    return WEEKDAYS[new Date(n * DAY_MS).getUTCDay()];
  }

  /* D-Day 배지: { days, level, label, hint } */
  function statusOf(expireISO, todayISO) {
    var d = daysLeft(expireISO, todayISO);
    if (d === null) return { days: null, level: 'none', label: '기한 없음', hint: '날짜 없음' };
    if (d < 0) return { days: d, level: 'over', label: 'D+' + (-d), hint: (-d) + '일 지남' };
    if (d === 0) return { days: 0, level: 'soon', label: 'D-DAY', hint: '오늘까지' };
    if (d <= 3) return { days: d, level: 'soon', label: 'D-' + d, hint: d + '일 남음' };
    if (d <= 7) return { days: d, level: 'warn', label: 'D-' + d, hint: d + '일 남음' };
    return { days: d, level: 'ok', label: 'D-' + d, hint: d + '일 남음' };
  }

  /* '2027-01-06 (수)' */
  function dateLabel(iso) {
    var p = parseISO(iso);
    if (!p) return '';
    return p.y + '-' + pad2(p.m) + '-' + pad2(p.d) + ' (' + weekdayKo(iso) + ')';
  }

  /* '12월 30일 (수)' */
  function prettyDate(iso) {
    var p = parseISO(iso);
    if (!p) return '';
    return p.m + '월 ' + p.d + '일 (' + weekdayKo(iso) + ')';
  }

  function zoneLabel(z) { return ZONE_LABEL[z] || ZONE_LABEL.other || '냉장'; }
  function catLabel(c) { return CAT_LABEL[c] || CAT_LABEL.other; }

  /* ── 목록 정렬 · 필터 ────────────────────────────────────── */
  function cmpNum(a, b) { return a === b ? 0 : (a < b ? -1 : 1); }

  /* sortItems(items, today, mode): mode = 'soon'(임박순, 기본) | 'recent'(최신순) | 'name'(이름순) */
  function sortItems(items, todayISO, mode) {
    var arr = (items || []).slice();
    function dl(it) { var d = daysLeft(it.expire, todayISO); return d === null ? Infinity : d; }
    if (mode === 'name') {
      arr.sort(function (a, b) {
        return String(a.name).localeCompare(String(b.name), 'ko') || cmpNum(dl(a), dl(b));
      });
    } else if (mode === 'recent') {
      arr.sort(function (a, b) {
        return String(b.added || '').localeCompare(String(a.added || '')) || cmpNum(dl(a), dl(b));
      });
    } else {
      arr.sort(function (a, b) {
        return cmpNum(dl(a), dl(b)) || String(a.name).localeCompare(String(b.name), 'ko');
      });
    }
    return arr;
  }

  function filterItems(items, zone) {
    var list = items || [];
    if (!zone || zone === 'all') return list.slice();
    return list.filter(function (it) { return it.zone === zone; });
  }

  function zoneCounts(items) {
    var out = { all: 0, fridge: 0, freezer: 0, room: 0 };
    var list = items || [];
    out.all = list.length;
    for (var i = 0; i < list.length; i++) {
      var z = list[i].zone;
      if (out[z] !== undefined) out[z]++;
    }
    return out;
  }

  /* ── 상단 요약 ───────────────────────────────────────────── */
  /* 임박(urgent) = 3일 이내 + 이미 지난 것 (지금 확인해야 할 품목) */
  function summarize(items, shopping, todayISO) {
    var list = items || [], shop = shopping || [];
    var expired = 0, today = 0, soon = 0, warn = 0, ok = 0, none = 0;
    for (var i = 0; i < list.length; i++) {
      var d = daysLeft(list[i].expire, todayISO);
      if (d === null) none++;
      else if (d < 0) expired++;
      else if (d === 0) today++;
      else if (d <= 3) soon++;
      else if (d <= 7) warn++;
      else ok++;
    }
    var zc = zoneCounts(list);
    var left = 0, done = 0;
    for (var j = 0; j < shop.length; j++) {
      if (shop[j].done) done++; else left++;
    }
    return {
      total: list.length,
      urgent: expired + today + soon,
      expired: expired, today: today, soon: soon, warn: warn, ok: ok, none: none,
      zones: zc,
      shopLeft: left, shopDone: done
    };
  }

  /* ── 장보기 금액 ─────────────────────────────────────────── */
  function priceOf(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) return 0;
    n = Math.round(n);
    if (n > MAX_PRICE) n = MAX_PRICE;
    return n;
  }

  /* 총 예상 장보기 금액: remaining = 아직 체크하지 않은(남은) 품목 합계 */
  function shopTotal(shopping) {
    var list = shopping || [];
    var remaining = 0, doneSum = 0, all = 0, leftCount = 0, doneCount = 0;
    for (var i = 0; i < list.length; i++) {
      var p = priceOf(list[i].price);
      all += p;
      if (list[i].done) { doneSum += p; doneCount++; }
      else { remaining += p; leftCount++; }
    }
    return { remaining: remaining, doneSum: doneSum, all: all, leftCount: leftCount, doneCount: doneCount };
  }

  /* 12345 → '12,345원' */
  function formatWon(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    v = Math.abs(v);
    var s = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s + '원';
  }

  /* 카테고리 순서대로 묶기 — 빈 카테고리는 뺌. 각 묶음 안: 미체크 먼저 · 이름순 */
  function groupShopping(shopping) {
    var list = shopping || [];
    var groups = [], by = {};
    for (var c = 0; c < CATS.length; c++) {
      var id = CATS[c];
      by[id] = { cat: id, label: CAT_LABEL[id], emoji: CAT_EMOJI[id], items: [] };
      groups.push(by[id]);
    }
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var key = by[it.category] ? it.category : 'other';
      by[key].items.push(it);
    }
    for (var g = 0; g < groups.length; g++) {
      groups[g].items.sort(function (a, b) {
        if (!!a.done !== !!b.done) return a.done ? 1 : -1;
        return String(a.name).localeCompare(String(b.name), 'ko');
      });
    }
    return groups.filter(function (gr) { return gr.items.length > 0; });
  }

  /* 카톡 등에 붙여넣을 장보기 목록 텍스트 (남은 품목만) */
  function shareText(shopping, todayISO) {
    var list = shopping || [];
    var left = list.filter(function (it) { return !it.done; });
    var head = '🛒 장보기 목록';
    var p = parseISO(todayISO);
    if (p) head += ' · ' + p.m + '월 ' + p.d + '일 (' + weekdayKo(todayISO) + ')';
    var lines = [head];
    if (!left.length) {
      lines.push('다 샀어요! 남은 품목이 없습니다 🎉');
      return lines.join('\n');
    }
    var groups = groupShopping(left);
    for (var g = 0; g < groups.length; g++) {
      var names = groups[g].items.map(function (it) {
        return it.qty ? it.name + ' ' + it.qty : it.name;
      });
      lines.push('[' + groups[g].label + '] ' + names.join(', '));
    }
    var sum = shopTotal(left).remaining;
    if (sum > 0) lines.push('예상 금액: ' + formatWon(sum) + ' · ' + left.length + '개');
    else lines.push('총 ' + left.length + '개');
    return lines.join('\n');
  }

  /* ── 상태 정리(불러오기·백업 검증) ───────────────────────── */
  function emptyState() { return { v: 1, items: [], shopping: [] }; }

  function sanitizeItem(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var name = cleanStr(raw.name, MAX_NAME);
    if (!name) return null;
    return {
      id: cleanStr(raw.id, 40) || fallbackId,
      name: name,
      qty: cleanStr(raw.qty, MAX_QTY),
      zone: ZONES.indexOf(raw.zone) >= 0 ? raw.zone : 'fridge',
      category: CATS.indexOf(raw.category) >= 0 ? raw.category : 'other',
      expire: parseISO(raw.expire) ? String(raw.expire).trim() : '',
      memo: cleanStr(raw.memo, MAX_MEMO),
      added: parseISO(raw.added) ? String(raw.added).trim() : ''
    };
  }

  function sanitizeShop(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var name = cleanStr(raw.name, MAX_NAME);
    if (!name) return null;
    return {
      id: cleanStr(raw.id, 20) || fallbackId,
      name: name,
      qty: cleanStr(raw.qty, MAX_QTY),
      category: CATS.indexOf(raw.category) >= 0 ? raw.category : 'other',
      price: priceOf(raw.price),
      done: !!raw.done,
      added: parseISO(raw.added) ? String(raw.added).trim() : ''
    };
  }

  function sanitizeState(raw) {
    var state = emptyState();
    if (!raw || typeof raw !== 'object') return state;
    var seenI = {}, seenS = {};
    var items = Array.isArray(raw.items) ? raw.items : [];
    for (var i = 0; i < items.length && state.items.length < MAX_ITEMS; i++) {
      var it = sanitizeItem(items[i], 'i' + i);
      if (!it) continue;
      if (seenI[it.id]) it.id = it.id + '-' + i;
      seenI[it.id] = true;
      state.items.push(it);
    }
    var shop = Array.isArray(raw.shopping) ? raw.shopping : [];
    for (var j = 0; j < shop.length && state.shopping.length < MAX_ITEMS; j++) {
      var s = sanitizeShop(shop[j], 's' + j);
      if (!s) continue;
      if (seenS[s.id]) s.id = s.id + '-' + j;
      seenS[s.id] = true;
      state.shopping.push(s);
    }
    return state;
  }

  function exportPayload(state, nowISO) {
    var st = sanitizeState(state);
    return {
      app: 'grocery-fridge',
      version: 1,
      exportedAt: nowISO || new Date().toISOString(),
      items: st.items,
      shopping: st.shopping
    };
  }

  /* 백업 문자열/객체 → 정리된 상태. 다른 앱 백업이거나 형식이 아니면 null */
  function importPayload(raw) {
    var obj = raw;
    if (typeof obj === 'string') {
      try { obj = JSON.parse(obj); } catch (e) { return null; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.app && obj.app !== 'grocery-fridge') return null;
    if (!Array.isArray(obj.items) && !Array.isArray(obj.shopping)) return null;
    return sanitizeState(obj);
  }

  /* ── 항목 조작 (모두 순수 함수: 새 상태/결과 객체를 돌려줌) ── */
  function makeId(prefix) {
    return (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function copyState(state) {
    var st = state || emptyState();
    return { v: 1, items: (st.items || []).slice(), shopping: (st.shopping || []).slice() };
  }

  /* 입력값 정리 — 이름은 필수, 구역·카테고리는 기본값으로 보정, 날짜는 실제 날짜만 */
  function normalizeFields(raw) {
    var r = raw || {};
    return {
      name: cleanStr(r.name, MAX_NAME),
      qty: cleanStr(r.qty, MAX_QTY),
      zone: ZONES.indexOf(r.zone) >= 0 ? r.zone : 'fridge',
      category: CATS.indexOf(r.category) >= 0 ? r.category : 'other',
      expire: parseISO(r.expire) ? String(r.expire).trim() : '',
      memo: cleanStr(r.memo, MAX_MEMO)
    };
  }

  function findItem(items, id) {
    var list = items || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function addItem(state, fields, todayISO, id) {
    var st = copyState(state);
    var f = normalizeFields(fields);
    if (!f.name) return { state: state, ok: false, reason: 'name', message: '품목명을 입력해 주세요.' };
    var item = {
      id: id || makeId('i'), name: f.name, qty: f.qty, zone: f.zone,
      category: f.category, expire: f.expire, memo: f.memo,
      added: parseISO(todayISO) ? todayISO : ''
    };
    st.items = st.items.concat([item]);
    return { state: st, ok: true, item: item };
  }

  function updateItem(state, id, fields, todayISO) {
    var st = copyState(state);
    var idx = -1;
    for (var i = 0; i < st.items.length; i++) if (st.items[i].id === id) { idx = i; break; }
    if (idx < 0) return { state: state, ok: false, reason: 'missing', message: '항목을 찾지 못했어요.' };
    var f = normalizeFields(fields);
    if (!f.name) return { state: state, ok: false, reason: 'name', message: '품목명을 입력해 주세요.' };
    var prev = st.items[idx];
    var next = {
      id: prev.id, name: f.name, qty: f.qty, zone: f.zone, category: f.category,
      expire: f.expire, memo: f.memo, added: prev.added || (parseISO(todayISO) ? todayISO : '')
    };
    st.items = st.items.slice(0, idx).concat([next], st.items.slice(idx + 1));
    return { state: st, ok: true, item: next };
  }

  function removeItem(state, id) {
    var st = copyState(state);
    var before = st.items.length;
    st.items = st.items.filter(function (it) { return it.id !== id; });
    return { state: st, ok: st.items.length !== before };
  }

  /* 소비 완료 — 냉장고에서 뺌 */
  function consumeItem(state, id) {
    var item = findItem((state || {}).items, id);
    var res = removeItem(state, id);
    res.item = item;
    return res;
  }

  /* 장보기로 이동 — 냉장고에서 빼고 장보기 목록에 넣음.
     같은 이름(대소문자·공백 무시)이 장보기에 이미 있으면 새로 만들지 않고
     '미체크'로 되돌리며 수량만 비어 있을 때 채웁니다. */
  function moveItemToShopping(state, id, todayISO, newId) {
    var st = copyState(state);
    var item = findItem(st.items, id);
    if (!item) return { state: state, ok: false, reason: 'missing', item: null, already: false };
    st.items = st.items.filter(function (it) { return it.id !== id; });
    var key = normName(item.name);
    var ex = -1;
    for (var i = 0; i < st.shopping.length; i++) {
      if (normName(st.shopping[i].name) === key) { ex = i; break; }
    }
    if (ex >= 0) {
      var prev = st.shopping[ex];
      var upd = {
        id: prev.id, name: prev.name, qty: prev.qty || item.qty, category: prev.category,
        price: prev.price, done: false, added: prev.added || (parseISO(todayISO) ? todayISO : '')
      };
      st.shopping = st.shopping.slice(0, ex).concat([upd], st.shopping.slice(ex + 1));
      return { state: st, ok: true, already: true, item: upd };
    }
    var row = {
      id: newId || makeId('s'), name: item.name, qty: item.qty, category: item.category,
      price: 0, done: false, added: parseISO(todayISO) ? todayISO : ''
    };
    st.shopping = st.shopping.concat([row]);
    return { state: st, ok: true, already: false, item: row };
  }

  /* 프리셋 원클릭 — 같은 이름이 이미 냉장고에 있으면 기한·구역·수량을 오늘 기준으로 새로 갱신 */
  function addPreset(state, preset, todayISO, id) {
    var st = copyState(state);
    if (!preset || !preset.name) return { state: state, ok: false, reason: 'preset', mode: 'none', item: null };
    var name = cleanStr(preset.name, MAX_NAME);
    var zone = ZONES.indexOf(preset.zone) >= 0 ? preset.zone : 'fridge';
    var category = CATS.indexOf(preset.category) >= 0 ? preset.category : 'other';
    var days = typeof preset.days === 'number' && isFinite(preset.days) ? Math.round(preset.days) : 7;
    var expire = addDaysISO(todayISO, days);
    var qty = cleanStr(preset.qty, MAX_QTY);
    var key = normName(name);
    var idx = -1;
    for (var i = 0; i < st.items.length; i++) {
      if (normName(st.items[i].name) === key) { idx = i; break; }
    }
    if (idx >= 0) {
      var prev = st.items[idx];
      var upd = {
        id: prev.id, name: prev.name, qty: qty || prev.qty, zone: zone, category: category,
        expire: expire, memo: prev.memo, added: parseISO(todayISO) ? todayISO : prev.added
      };
      st.items = st.items.slice(0, idx).concat([upd], st.items.slice(idx + 1));
      return { state: st, ok: true, mode: 'refreshed', item: upd, days: days };
    }
    var item = {
      id: id || makeId('i'), name: name, qty: qty, zone: zone, category: category,
      expire: expire, memo: '', added: parseISO(todayISO) ? todayISO : ''
    };
    st.items = st.items.concat([item]);
    return { state: st, ok: true, mode: 'added', item: item, days: days };
  }

  /* ── 장보기 조작 ─────────────────────────────────────────── */
  function addShopItem(state, fields, todayISO, id) {
    var st = copyState(state);
    var r = fields || {};
    var name = cleanStr(r.name, MAX_NAME);
    if (!name) return { state: state, ok: false, reason: 'name', message: '품목명을 입력해 주세요.' };
    var item = {
      id: id || makeId('s'), name: name,
      qty: cleanStr(r.qty, MAX_QTY),
      category: CATS.indexOf(r.category) >= 0 ? r.category : 'other',
      price: priceOf(r.price), done: false,
      added: parseISO(todayISO) ? todayISO : ''
    };
    st.shopping = st.shopping.concat([item]);
    return { state: st, ok: true, item: item };
  }

  function toggleShopItem(state, id) {
    var st = copyState(state);
    var idx = -1;
    for (var i = 0; i < st.shopping.length; i++) if (st.shopping[i].id === id) { idx = i; break; }
    if (idx < 0) return { state: state, ok: false, done: false };
    var prev = st.shopping[idx];
    var next = {
      id: prev.id, name: prev.name, qty: prev.qty, category: prev.category,
      price: prev.price, done: !prev.done, added: prev.added
    };
    st.shopping = st.shopping.slice(0, idx).concat([next], st.shopping.slice(idx + 1));
    return { state: st, ok: true, done: next.done, item: next };
  }

  function removeShopItem(state, id) {
    var st = copyState(state);
    var before = st.shopping.length;
    st.shopping = st.shopping.filter(function (it) { return it.id !== id; });
    return { state: st, ok: st.shopping.length !== before };
  }

  function clearDoneShop(state) {
    var st = copyState(state);
    var before = st.shopping.length;
    st.shopping = st.shopping.filter(function (it) { return !it.done; });
    return { state: st, removed: before - st.shopping.length };
  }

  root.FridgeCalc = {
    ZONES: ZONES,
    CATS: CATS,
    ZONE_LABEL: ZONE_LABEL,
    ZONE_EMOJI: ZONE_EMOJI,
    CAT_LABEL: CAT_LABEL,
    CAT_EMOJI: CAT_EMOJI,
    MAX_NAME: MAX_NAME,
    MAX_QTY: MAX_QTY,
    MAX_MEMO: MAX_MEMO,
    MAX_PRICE: MAX_PRICE,

    pad2: pad2,
    cleanStr: cleanStr,
    normName: normName,
    parseISO: parseISO,
    dayNum: dayNum,
    addDaysISO: addDaysISO,
    daysLeft: daysLeft,
    weekdayKo: weekdayKo,
    statusOf: statusOf,
    dateLabel: dateLabel,
    prettyDate: prettyDate,
    zoneLabel: zoneLabel,
    catLabel: catLabel,

    sortItems: sortItems,
    filterItems: filterItems,
    zoneCounts: zoneCounts,
    summarize: summarize,

    priceOf: priceOf,
    shopTotal: shopTotal,
    formatWon: formatWon,
    groupShopping: groupShopping,
    shareText: shareText,

    emptyState: emptyState,
    sanitizeItem: sanitizeItem,
    sanitizeShop: sanitizeShop,
    sanitizeState: sanitizeState,
    exportPayload: exportPayload,
    importPayload: importPayload,

    makeId: makeId,
    copyState: copyState,
    normalizeFields: normalizeFields,
    findItem: findItem,
    addItem: addItem,
    updateItem: updateItem,
    removeItem: removeItem,
    consumeItem: consumeItem,
    moveItemToShopping: moveItemToShopping,
    addPreset: addPreset,
    addShopItem: addShopItem,
    toggleShopItem: toggleShopItem,
    removeShopItem: removeShopItem,
    clearDoneShop: clearDoneShop
  };
})(typeof window !== 'undefined' ? window : this);
