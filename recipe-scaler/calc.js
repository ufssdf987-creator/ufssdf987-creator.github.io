/*!
 * calc.js — 요리 인분·양념 계량 변환기 (95호 /recipe-scaler/)
 * 순수 함수만 둡니다(DOM·localStorage 접근 없음).
 * 브라우저에서는 window.RecipeCalc, 검산 스크립트에서는 quickjs 로 같은 파일을 불러 씁니다.
 *
 * ── 단위 정의 ────────────────────────────────────────────────
 *  · 부피: 큰술(tbsp)=15ml, 작은술(tsp)=5ml, 종이컵(papercup)=180ml, 계량컵(cup)=200ml, ml=1ml
 *  · 무게: g — 재료별 밀도(g/ml) = gPerTbsp ÷ 15 로 부피와 환산
 *  · 개수: 개(ea)·대(stalk)·쪽(piece)·장(sheet)·모(block)·봉(pack) — 환산은 배율 곱만
 *
 * ── 배율 ────────────────────────────────────────────────────
 *  · 목표 인분 모드: 배율 = 목표 인분 ÷ 기준 인분   (기준 1~12, 목표 1~20)
 *  · 배율 모드: 배율 0.5~4 (직접 입력) → 목표 인분 = 기준 × 배율
 *
 * ── 표기 ────────────────────────────────────────────────────
 *  · 큰술·작은술·종이컵·계량컵·개수 단위: ¼·⅓·½·⅔·¾ 에 가까우면(오차 < 0.04) 분수,
 *    아니면 소수 첫째 자리(값이 0.1 미만이면 둘째 자리)로 반올림
 *  · g·ml: 소수 첫째 자리 반올림(0이 되면 둘째 자리)
 *  · 변환기 결과: 100 이상은 소수 첫째 자리, 그 미만은 소수 둘째 자리 (0이 되면 넷째 자리)
 *  · g 이 섞인 환산(부피↔무게)은 밀도 기반 근사값이라 앞에 '≈ ' 를 붙임
 */
(function (root) {
  'use strict';

  /* ── 단위 ─────────────────────────────────────────────────── */
  var UNITS = [
    { id: 'tbsp',     label: '큰술',   kind: 'spoon',  ml: 15 },
    { id: 'tsp',      label: '작은술', kind: 'spoon',  ml: 5 },
    { id: 'papercup', label: '종이컵', kind: 'cup',    ml: 180 },
    { id: 'cup',      label: '계량컵', kind: 'cup',    ml: 200 },
    { id: 'ml',       label: 'ml',     kind: 'metric', ml: 1 },
    { id: 'g',        label: 'g',      kind: 'metric', ml: null },
    { id: 'ea',       label: '개',     kind: 'count' },
    { id: 'stalk',    label: '대',     kind: 'count' },
    { id: 'piece',    label: '쪽',     kind: 'count' },
    { id: 'sheet',    label: '장',     kind: 'count' },
    { id: 'block',    label: '모',     kind: 'count' },
    { id: 'pack',     label: '봉',     kind: 'count' }
  ];
  var UNIT_MAP = {};
  for (var ui = 0; ui < UNITS.length; ui++) UNIT_MAP[UNITS[ui].id] = UNITS[ui];
  var UNIT_IDS = UNITS.map(function (u) { return u.id; });

  /* 변환기에서 상호 변환하는 6단위 (부피 5 + 무게 g) */
  var CONV_UNITS = ['tbsp', 'tsp', 'papercup', 'cup', 'ml', 'g'];
  var VOL_ML = { tbsp: 15, tsp: 5, papercup: 180, cup: 200, ml: 1 };

  /* ── 범위 상수 ────────────────────────────────────────────── */
  var BASE_MIN = 1, BASE_MAX = 12;
  var TARGET_MIN = 1, TARGET_MAX = 20;
  var MULT_MIN = 0.5, MULT_MAX = 4;
  var MAX_NAME = 40, MAX_ING_NAME = 30, MAX_ING = 30, MAX_SAVED = 20, MAX_AMOUNT = 100000;

  /* 분수 글리프 — 순서가 동률일 때 우선순위 (0 → ¼ → ⅓ → ½ → ⅔ → ¾ → 1) */
  var GLYPHS = [
    { v: 0, g: '' },
    { v: 0.25, g: '¼' },
    { v: 1 / 3, g: '⅓' },
    { v: 0.5, g: '½' },
    { v: 2 / 3, g: '⅔' },
    { v: 0.75, g: '¾' },
    { v: 1, g: '' }
  ];
  var SNAP = 0.04;

  /* ── 작은 도우미 ─────────────────────────────────────────── */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function roundTo(v, dp) {
    var p = Math.pow(10, dp);
    return Math.round(v * p) / p;
  }

  function toNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    var s = v.trim().replace(/,/g, '');
    if (!s) return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  function clamp(v, lo, hi) {
    var n = toNum(v);
    if (n === null) return null;
    return Math.min(hi, Math.max(lo, n));
  }

  function clampBase(v) {
    var n = toNum(v);
    if (n === null) return null;
    return Math.min(BASE_MAX, Math.max(BASE_MIN, Math.round(n)));
  }

  function clampTarget(v) {
    var n = toNum(v);
    if (n === null) return null;
    return Math.min(TARGET_MAX, Math.max(TARGET_MIN, roundTo(n, 2)));
  }

  function clampMult(v) {
    var n = toNum(v);
    if (n === null) return null;
    return Math.min(MULT_MAX, Math.max(MULT_MIN, roundTo(n, 2)));
  }

  function cleanStr(s, max) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function normName(s) {
    return cleanStr(s, MAX_NAME).toLowerCase();
  }

  function unitInfo(id) { return UNIT_MAP[id] || null; }
  function unitLabel(id) { return UNIT_MAP[id] ? UNIT_MAP[id].label : ''; }

  /* ── 분수·숫자 표기 ──────────────────────────────────────── */
  /* 0.5 → '½', 1.3333 → '1⅓', 0.08 → '0.08', 1.9 → '1.9', 0 → '0' */
  function niceFraction(v) {
    if (!isNum(v) || v <= 0) return '0';
    v = roundTo(v, 2);
    if (v === 0) return '0';
    var whole = Math.floor(v);
    var frac = v - whole;
    var bestIdx = 0;
    var bestDiff = Math.abs(frac - GLYPHS[0].v);
    for (var i = 1; i < GLYPHS.length; i++) {
      var d = Math.abs(frac - GLYPHS[i].v);
      if (d < bestDiff - 1e-12) { bestDiff = d; bestIdx = i; }
    }
    if (bestDiff < SNAP) {
      var pick = GLYPHS[bestIdx];
      var w = whole + (pick.v === 1 ? 1 : 0);
      if (pick.g === '') return String(w);
      return (w > 0 ? String(w) : '') + pick.g;
    }
    var dp = v < 0.1 ? 2 : 1;
    return String(roundTo(v, dp));
  }

  /* 금액·온도처럼 소수 자리가 고정된 표시: roundTo 후 문자열 */
  function formatTemp(v) {
    if (!isNum(v)) return '';
    return String(roundTo(v, 1));
  }

  /* 배율 표시: 1.5 → '1.5', 0.6667 → '0.67', 2 → '2' */
  function formatFactor(f) {
    if (!isNum(f)) return '1';
    return String(roundTo(f, 2));
  }

  /* 인분 표시: 3 → '3', 2.5 → '2.5' */
  function formatServings(n) {
    if (!isNum(n)) return '0';
    return String(roundTo(n, 1));
  }

  /* 변환기 숫자 표시: 100 이상 1자리, 미만 2자리(0이면 4자리) */
  function formatConverted(v) {
    if (!isNum(v)) return '—';
    if (v < 0) v = 0;
    if (v >= 100) return String(roundTo(v, 1));
    var r = roundTo(v, 2);
    if (r === 0 && v > 0) return String(roundTo(v, 4));
    return String(r);
  }

  /* 요리 재료 표시: 큰술·작은술·종이컵·계량컵·개수 → 분수, g·ml → 소수 1자리 */
  function formatQuantity(value, unitId) {
    var u = UNIT_MAP[unitId];
    var label = u ? u.label : '';
    if (typeof value !== 'number' || !isFinite(value)) return '—';
    if (value < 0) value = 0;
    if (value === 0) return '0' + label;
    if (!u) return String(roundTo(value, 2)) + label;
    if (u.kind === 'metric') {
      var r = roundTo(value, 1);
      if (r === 0 && value > 0) r = roundTo(value, 2);
      return String(r) + label;
    }
    return niceFraction(value) + label;
  }

  /* '2인분 → 3인분 · ×1.5' */
  function formatScaleInfo(base, factor) {
    var b = clampBase(base);
    if (b === null) b = 2;
    var f = (isNum(factor) && factor > 0) ? factor : 1;
    return b + '인분 → ' + formatServings(b * f) + '인분 · ×' + formatFactor(f);
  }

  /* ── 배율 계산 ───────────────────────────────────────────── */
  function factorFromTarget(base, target) {
    var b = clampBase(base);
    var t = clampTarget(target);
    if (b === null || t === null) return null;
    return t / b;
  }

  function targetFromMult(base, mult) {
    var b = clampBase(base);
    var m = clampMult(mult);
    if (b === null || m === null) return null;
    return roundTo(b * m, 2);
  }

  /* 현재 설정(목표 인분 모드 / 배율 모드)의 실제 배율 */
  function factorOf(base, settings) {
    var b = clampBase(base);
    if (b === null) b = 2;
    var s = settings || {};
    if (s.mode === 'mult') {
      var m = clampMult(s.mult);
      return m === null ? 1 : m;
    }
    var t = clampTarget(s.target);
    if (t === null) t = Math.min(TARGET_MAX, b);
    return t / b;
  }

  /* 모드 전환: 목표 인분 모드 ↔ 배율 모드 (값을 서로 이어 줌) */
  function switchMode(settings, base, newMode) {
    var b = clampBase(base);
    if (b === null) b = 2;
    var s = sanitizeSettings(settings);
    if (newMode === 'mult') {
      return { mode: 'mult', target: s.target, mult: clampMult(factorOf(b, s)) };
    }
    return { mode: 'target', target: clampTarget(b * s.mult), mult: s.mult };
  }

  /* ── 레시피 배율 적용 ────────────────────────────────────── */
  function scaleRecipe(ingredients, factor) {
    var list = Array.isArray(ingredients) ? ingredients : [];
    var f = (isNum(factor) && factor > 0) ? factor : 1;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i] || {};
      var name = cleanStr(it.name, MAX_ING_NAME);
      var amount = normAmount(it.amount);
      var unit = normUnit(it.unit);
      var scaled = amount * f;
      out.push({
        name: name,
        amount: amount,
        unit: unit,
        scaled: scaled,
        text: formatQuantity(scaled, unit),
        line: name + ' ' + formatQuantity(scaled, unit)
      });
    }
    return out;
  }

  /* 카톡 붙여넣기용 변환 결과 텍스트 */
  function shareText(recipe, factor) {
    var r = recipe || {};
    var name = cleanStr(r.name, MAX_NAME) || '이름 없는 레시피';
    var base = clampBase(r.baseServings);
    if (base === null) base = 2;
    var f = (isNum(factor) && factor > 0) ? factor : 1;
    var lines = ['🍳 ' + name + ' · ' + base + '인분 → ' + formatServings(base * f) + '인분 (×' + formatFactor(f) + ')'];
    var ings = Array.isArray(r.ingredients) ? r.ingredients : [];
    var wrote = 0;
    for (var i = 0; i < ings.length; i++) {
      var it = ings[i];
      if (!it || typeof it !== 'object') continue;
      var nm = cleanStr(it.name, MAX_ING_NAME);
      if (!nm) continue;
      var amt = normAmount(it.amount);
      var unit = normUnit(it.unit);
      lines.push('- ' + nm + ' ' + formatQuantity(amt * f, unit));
      wrote++;
    }
    if (!wrote) lines.push('(재료 없음)');
    return lines.join('\n');
  }

  /* ── 양념·재료 단위 변환 (밀도 기반) ─────────────────────── */
  /* g/ml 밀도 = gPerTbsp ÷ 15 */
  function densityOf(gPerTbsp) {
    if (!isNum(gPerTbsp) || gPerTbsp <= 0) return null;
    return gPerTbsp / 15;
  }

  /* convert(양, from, to, gPerTbsp) → 숫자 또는 null */
  function convert(amount, fromUnit, toUnit, gPerTbsp) {
    if (!isNum(amount) || amount < 0) return null;
    if (CONV_UNITS.indexOf(fromUnit) < 0 || CONV_UNITS.indexOf(toUnit) < 0) return null;
    var fromG = fromUnit === 'g';
    var toG = toUnit === 'g';
    if (fromG && toG) return amount;
    var density = densityOf(gPerTbsp);
    if (fromG) {
      if (density === null) return null;
      return amount / density / VOL_ML[toUnit];
    }
    if (toG) {
      if (density === null) return null;
      return amount * VOL_ML[fromUnit] * density;
    }
    return amount * VOL_ML[fromUnit] / VOL_ML[toUnit];
  }

  /* 변환 한 칸: {ok, unit, value, text, approx, isFrom} */
  function convertRow(amount, fromUnit, toUnit, gPerTbsp) {
    var v = convert(amount, fromUnit, toUnit, gPerTbsp);
    if (v === null) {
      return { ok: false, unit: toUnit, label: unitLabel(toUnit), value: null, text: '—', approx: false, isFrom: fromUnit === toUnit };
    }
    var approx = (fromUnit === 'g') !== (toUnit === 'g');
    return {
      ok: true,
      unit: toUnit,
      label: unitLabel(toUnit),
      value: v,
      text: (approx ? '≈ ' : '') + formatConverted(v) + unitLabel(toUnit),
      approx: approx,
      isFrom: fromUnit === toUnit
    };
  }

  /* 6단위 전부: 큰술·작은술·종이컵·계량컵·ml·g */
  function convertAll(amount, fromUnit, gPerTbsp) {
    var out = [];
    var amt = toNum(amount);
    for (var i = 0; i < CONV_UNITS.length; i++) {
      out.push(convertRow(amt, fromUnit, CONV_UNITS[i], gPerTbsp));
    }
    return out;
  }

  /* '1큰술 ≈ 17.7g' 같은 재료 한 줄 안내 */
  function tbspLabel(gPerTbsp) {
    if (densityOf(gPerTbsp) === null) return '';
    return '1큰술(15ml) ≈ ' + formatConverted(gPerTbsp) + 'g · 밀도 ' + String(roundTo(densityOf(gPerTbsp), 3)) + 'g/ml';
  }

  /* ── 오븐 · 에어프라이어 ─────────────────────────────────── */
  function cToF(c) {
    var n = toNum(c);
    if (n === null) return null;
    return n * 9 / 5 + 32;
  }

  function fToC(f) {
    var n = toNum(f);
    if (n === null) return null;
    return (n - 32) * 5 / 9;
  }

  /* '180°C = 356°F' / '356°F = 180°C', 범위 밖이면 '' */
  function formatOvenConvert(value, unit) {
    var v = toNum(value);
    if (v === null) return '';
    if (unit === 'F') {
      if (v < 100 || v > 600) return '';
      return formatTemp(v) + '°F = ' + formatTemp(fToC(v)) + '°C';
    }
    if (v < 40 || v > 320) return '';
    return formatTemp(v) + '°C = ' + formatTemp(cToF(v)) + '°F';
  }

  function ovenGuideRows(listC) {
    var list = Array.isArray(listC) ? listC : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var c = toNum(list[i]);
      if (c === null) continue;
      var f = formatTemp(cToF(c));
      out.push({ c: c, f: f, text: formatTemp(c) + '°C = ' + f + '°F' });
    }
    return out;
  }

  function rangeText(lo, hi, suffix) {
    return lo === hi ? (lo + suffix) : (lo + '~' + hi + suffix);
  }

  /* 오븐 레시피 → 에어프라이어: 온도 −20~−10°C, 시간 −20~−15% */
  function airFryerHint(tempC, minutes) {
    var t = toNum(tempC), m = toNum(minutes);
    if (t === null || m === null) return null;
    if (t < 100 || t > 300 || m < 1 || m > 600) return null;
    var lo = Math.round(t - 20), hi = Math.round(t - 10);
    var mLo = Math.max(1, Math.round(m * 0.80)), mHi = Math.max(1, Math.round(m * 0.85));
    if (mHi < mLo) mHi = mLo;
    return '에어프라이어 ' + rangeText(lo, hi, '°C') + ' · ' + rangeText(mLo, mHi, '분');
  }

  /* 에어프라이어 → 오븐: 온도 +10~+20°C, 시간 +20~+25% */
  function ovenFromAirFryerHint(tempC, minutes) {
    var t = toNum(tempC), m = toNum(minutes);
    if (t === null || m === null) return null;
    if (t < 80 || t > 280 || m < 1 || m > 600) return null;
    var lo = Math.round(t + 10), hi = Math.round(t + 20);
    var mLo = Math.max(1, Math.round(m * 1.20)), mHi = Math.max(1, Math.round(m * 1.25));
    if (mHi < mLo) mHi = mLo;
    return '오븐 ' + rangeText(lo, hi, '°C') + ' · ' + rangeText(mLo, mHi, '분');
  }

  /* ── 값 정리 ─────────────────────────────────────────────── */
  function normAmount(v) {
    var n = toNum(v);
    if (n === null || n < 0) return 0;
    n = roundTo(n, 3);
    if (n > MAX_AMOUNT) n = MAX_AMOUNT;
    return n;
  }

  function normUnit(u) { return UNIT_MAP[u] ? u : 'g'; }

  function sanitizeIngredient(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = cleanStr(raw.name, MAX_ING_NAME);
    if (!name) return null;
    return { name: name, amount: normAmount(raw.amount), unit: normUnit(raw.unit) };
  }

  function sanitizeIngredients(list) {
    var arr = Array.isArray(list) ? list : [];
    var out = [];
    for (var i = 0; i < arr.length && out.length < MAX_ING; i++) {
      var it = sanitizeIngredient(arr[i]);
      if (it) out.push(it);
    }
    return out;
  }

  /* 저장용 레시피: 이름·재료 1개 이상 필수 */
  function sanitizeRecipe(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var name = cleanStr(raw.name, MAX_NAME);
    if (!name) return null;
    var ings = sanitizeIngredients(raw.ingredients);
    if (!ings.length) return null;
    var bs = clampBase(raw.baseServings);
    return {
      id: cleanStr(raw.id, 40) || (fallbackId || ''),
      name: name,
      baseServings: bs === null ? 2 : bs,
      ingredients: ings,
      savedAt: cleanStr(raw.savedAt, 32)
    };
  }

  /* 편집 중인 현재 레시피: 이름·재료가 비어 있어도 허용 */
  function sanitizeCurrent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var bs = clampBase(raw.baseServings);
    return {
      name: cleanStr(raw.name, MAX_NAME),
      baseServings: bs === null ? 2 : bs,
      ingredients: sanitizeIngredients(raw.ingredients)
    };
  }

  function sanitizeSettings(raw) {
    var r = (raw && typeof raw === 'object') ? raw : {};
    var t = clampTarget(r.target);
    var m = clampMult(r.mult);
    return { mode: r.mode === 'mult' ? 'mult' : 'target', target: t === null ? 2 : t, mult: m === null ? 1 : m };
  }

  function emptyState() {
    return { v: 1, saved: [], current: null, settings: { mode: 'target', target: 2, mult: 1 } };
  }

  function copyIngredient(x) { return { name: x.name, amount: x.amount, unit: x.unit }; }

  function copyRecipe(r) {
    if (!r || typeof r !== 'object') return null;
    return {
      name: r.name,
      baseServings: r.baseServings,
      ingredients: (Array.isArray(r.ingredients) ? r.ingredients : []).map(copyIngredient)
    };
  }

  function copyState(state) {
    var st = state || emptyState();
    var saved = Array.isArray(st.saved) ? st.saved : [];
    var out = [];
    for (var i = 0; i < saved.length; i++) {
      var r = saved[i];
      out.push({
        id: r.id, name: r.name, baseServings: r.baseServings,
        ingredients: (Array.isArray(r.ingredients) ? r.ingredients : []).map(copyIngredient),
        savedAt: r.savedAt
      });
    }
    var s = sanitizeSettings(st.settings);
    return { v: 1, saved: out, current: st.current ? copyRecipe(st.current) : null, settings: s };
  }

  function sanitizeState(raw) {
    var st = emptyState();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return st;
    var seen = {};
    var saved = Array.isArray(raw.saved) ? raw.saved : [];
    for (var i = 0; i < saved.length && st.saved.length < MAX_SAVED; i++) {
      var r = sanitizeRecipe(saved[i], 'r' + i);
      if (!r) continue;
      if (seen[r.id]) r.id = r.id + '-' + i;
      seen[r.id] = true;
      st.saved.push(r);
    }
    st.current = sanitizeCurrent(raw.current);
    st.settings = sanitizeSettings(raw.settings);
    return st;
  }

  function exportPayload(state, nowISO) {
    var st = sanitizeState(state);
    return {
      app: 'recipe-scaler',
      version: 1,
      exportedAt: nowISO || new Date().toISOString(),
      saved: st.saved,
      current: st.current,
      settings: st.settings
    };
  }

  /* 백업 문자열/객체 → 정리된 상태. 다른 앱 백업이거나 형식이 아니면 null */
  function importPayload(raw) {
    var obj = raw;
    if (typeof obj === 'string') {
      try { obj = JSON.parse(obj); } catch (e) { return null; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.app && obj.app !== 'recipe-scaler') return null;
    if (!Array.isArray(obj.saved) && !obj.current) return null;
    return sanitizeState(obj);
  }

  /* ── 레시피 저장 조작 (모두 순수 함수) ──────────────────── */
  function makeId(prefix) {
    return (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* 프리셋 → 현재 레시피 */
  function recipeFromPreset(preset) {
    if (!preset || typeof preset !== 'object') return null;
    var name = cleanStr(preset.name, MAX_NAME);
    if (!name) return null;
    var bs = clampBase(preset.baseServings);
    return { name: name, baseServings: bs === null ? 2 : bs, ingredients: sanitizeIngredients(preset.ingredients) };
  }

  /* 같은 이름(대소문자·공백 무시)이 있으면 그 자리에서 갱신, 없으면 맨 앞에 추가. 최대 20개 */
  function addSavedRecipe(state, recipe, nowISO, id) {
    var st = copyState(state);
    var r = sanitizeRecipe(recipe, '');
    if (!r) return { state: state, ok: false, reason: 'invalid', mode: 'none', item: null };
    var key = normName(r.name);
    var at = cleanStr(nowISO, 32);
    for (var i = 0; i < st.saved.length; i++) {
      if (normName(st.saved[i].name) === key) {
        var prev = st.saved[i];
        var upd = { id: prev.id, name: r.name, baseServings: r.baseServings, ingredients: r.ingredients, savedAt: at || prev.savedAt };
        st.saved = st.saved.slice(0, i).concat([upd], st.saved.slice(i + 1));
        return { state: st, ok: true, mode: 'updated', item: upd };
      }
    }
    if (st.saved.length >= MAX_SAVED) return { state: state, ok: false, reason: 'full', mode: 'none', item: null };
    var row = { id: cleanStr(id, 40) || makeId('r'), name: r.name, baseServings: r.baseServings, ingredients: r.ingredients, savedAt: at };
    st.saved = [row].concat(st.saved);
    return { state: st, ok: true, mode: 'added', item: row };
  }

  function removeSavedRecipe(state, id) {
    var st = copyState(state);
    var before = st.saved.length;
    st.saved = st.saved.filter(function (r) { return r.id !== id; });
    return { state: st, ok: st.saved.length !== before };
  }

  function findSaved(state, id) {
    var list = (state && Array.isArray(state.saved)) ? state.saved : [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* 저장한 레시피를 현재 레시피로 불러오고 배율을 1배(목표 인분 = 기준 인분)로 되돌림 */
  function loadSavedIntoCurrent(state, id) {
    var st = copyState(state);
    var rec = null;
    for (var i = 0; i < st.saved.length; i++) if (st.saved[i].id === id) rec = st.saved[i];
    if (!rec) return { state: state, ok: false, recipe: null };
    st.current = copyRecipe(rec);
    st.settings = { mode: 'target', target: clampTarget(rec.baseServings), mult: 1 };
    return { state: st, ok: true, recipe: copyRecipe(rec) };
  }

  /* 재료 행 추가·삭제 (편집용 — 이름이 비어 있어도 허용) */
  function addIngredient(recipe, ing) {
    var cur = copyRecipe(recipe) || { name: '', baseServings: 2, ingredients: [] };
    if (cur.ingredients.length >= MAX_ING) return { recipe: cur, ok: false };
    var r = ing || {};
    cur.ingredients = cur.ingredients.concat([{
      name: cleanStr(r.name, MAX_ING_NAME),
      amount: normAmount(r.amount),
      unit: normUnit(r.unit)
    }]);
    return { recipe: cur, ok: true };
  }

  function removeIngredient(recipe, idx) {
    var cur = copyRecipe(recipe) || { name: '', baseServings: 2, ingredients: [] };
    var i = toNum(idx);
    if (i === null || i < 0 || i >= cur.ingredients.length) return { recipe: cur, ok: false };
    i = Math.floor(i);
    cur.ingredients = cur.ingredients.slice(0, i).concat(cur.ingredients.slice(i + 1));
    return { recipe: cur, ok: true };
  }

  root.RecipeCalc = {
    UNITS: UNITS,
    UNIT_IDS: UNIT_IDS,
    CONV_UNITS: CONV_UNITS,
    VOL_ML: VOL_ML,
    GLYPHS: GLYPHS,
    SNAP: SNAP,
    BASE_MIN: BASE_MIN, BASE_MAX: BASE_MAX,
    TARGET_MIN: TARGET_MIN, TARGET_MAX: TARGET_MAX,
    MULT_MIN: MULT_MIN, MULT_MAX: MULT_MAX,
    MAX_NAME: MAX_NAME, MAX_ING_NAME: MAX_ING_NAME, MAX_ING: MAX_ING, MAX_SAVED: MAX_SAVED, MAX_AMOUNT: MAX_AMOUNT,

    isNum: isNum,
    roundTo: roundTo,
    toNum: toNum,
    clamp: clamp,
    clampBase: clampBase,
    clampTarget: clampTarget,
    clampMult: clampMult,
    cleanStr: cleanStr,
    normName: normName,
    unitInfo: unitInfo,
    unitLabel: unitLabel,

    niceFraction: niceFraction,
    formatTemp: formatTemp,
    formatFactor: formatFactor,
    formatServings: formatServings,
    formatConverted: formatConverted,
    formatQuantity: formatQuantity,
    formatScaleInfo: formatScaleInfo,

    factorFromTarget: factorFromTarget,
    targetFromMult: targetFromMult,
    factorOf: factorOf,
    switchMode: switchMode,

    scaleRecipe: scaleRecipe,
    shareText: shareText,

    densityOf: densityOf,
    convert: convert,
    convertRow: convertRow,
    convertAll: convertAll,
    tbspLabel: tbspLabel,

    cToF: cToF,
    fToC: fToC,
    formatOvenConvert: formatOvenConvert,
    ovenGuideRows: ovenGuideRows,
    airFryerHint: airFryerHint,
    ovenFromAirFryerHint: ovenFromAirFryerHint,

    normAmount: normAmount,
    normUnit: normUnit,
    sanitizeIngredient: sanitizeIngredient,
    sanitizeIngredients: sanitizeIngredients,
    sanitizeRecipe: sanitizeRecipe,
    sanitizeCurrent: sanitizeCurrent,
    sanitizeSettings: sanitizeSettings,
    emptyState: emptyState,
    copyRecipe: copyRecipe,
    copyState: copyState,
    sanitizeState: sanitizeState,
    exportPayload: exportPayload,
    importPayload: importPayload,

    makeId: makeId,
    recipeFromPreset: recipeFromPreset,
    addSavedRecipe: addSavedRecipe,
    removeSavedRecipe: removeSavedRecipe,
    findSaved: findSaved,
    loadSavedIntoCurrent: loadSavedIntoCurrent,
    addIngredient: addIngredient,
    removeIngredient: removeIngredient
  };
})(typeof window !== 'undefined' ? window : this);
