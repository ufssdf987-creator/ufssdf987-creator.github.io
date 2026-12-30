/*!
 * calc.js — 반려동물 사료 급여량·케어 D-Day (101호 /pet-care/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.PetCare 로 노출합니다.
 * tests/test_calc.py 가 Python 독립 참조식으로 전 필드를 대조합니다.
 *
 * 규칙 (이 앱의 단일 기준)
 *  · RER(휴식 에너지 요구량, kcal/일) = 70 × 체중(kg)^0.75   (MSD 수의학 매뉴얼·WSAVA·AAHA 공통)
 *  · DER(하루 에너지 요구량, kcal/일) = RER × 생애주기·중성화·활동량 계수
 *      강아지: 퍼피 4개월 미만 3.0 · 4개월 이상 2.0 · 미중성화 성견 1.8 · 중성화 성견 1.6
 *              활동 많음 2.0 · 실내 활동 적음·비만 경향 1.4 · 체중 감량 1.0
 *      고양이: 키튼(성장기) 2.5 · 미중성화 성묘 1.4 · 중성화 성묘 1.2
 *              실내 활동 적음·비만 경향 1.0 · 체중 감량 0.8
 *      출처: MSD Veterinary Manual 'Daily Maintenance Energy Requirements for Dogs and Cats',
 *            AAHA 2021 Nutrition and Weight Management Guidelines Box 1.
 *      직접 입력(수의사가 정한 계수)은 0.1 ~ 8.0.
 *  · 반올림(반올림은 모두 사사오입, .5는 위로):
 *      rer10 = round(70 × 체중^0.75 × 10)            (RER, 0.1 kcal 단위 정수)
 *      der10 = round(rer10 × 계수)                   (DER, 0.1 kcal 단위 정수)
 *      dailyGrams = round(der10 × 100 ÷ kcalPerKg)   (하루 사료 g, 정수 g)
 *      perMeal10  = round(dailyGrams × 10 ÷ 끼니수)  (1회 급여 g, 0.1 g 단위 정수)
 *      bagGrams   = round(한 포 kg × 1000)           (정수 g)
 *      bagDays10  = round(bagGrams × 10 ÷ dailyGrams) (한 포 소진 예상일, 0.1일 단위 정수)
 *      bagFullDays = floor(bagGrams ÷ dailyGrams), bagRemainderGrams = bagGrams − bagFullDays × dailyGrams
 *      bagRunOutDate = 오늘 + (ceil(bagDays10 ÷ 10) − 1)일  (오늘을 1일째로 세어 마지막 날)
 *      treatsKcal = round(der10 ÷ 100)               (하루 칼로리의 10%, 간식 상한 참고값)
 *  · 입력 범위: 체중 0.3~120 kg · 사료 열량 500~8,000 kcal/kg · 하루 급여 1~6회
 *      한 포 무게 0.1~30 kg · 직접 입력 계수 0.1~8.0
 *  · 케어 항목 하나 = { id, name, emoji, color, intervalDays(1~3650), lastDate('YYYY-MM-DD'|null), memo, presetId }
 *  · 다음 예정일 nextDate = lastDate + intervalDays
 *      daysLeft = nextDate − 오늘 (양수 = 남음, 0 = 오늘, 음수 = 지남)
 *      status: lastDate 없음 'none'(미입력) · daysLeft < 0 'overdue'(D+N) · 0 'today'(D-DAY)
 *              1~7 'soon'(D-N) · 8 이상 'ok'(D-N)
 *      elapsed = 오늘 − lastDate, progress = 0~100 (elapsed ÷ intervalDays 반올림, 0 미만 0, 주기 이상 100)
 *  · 완료 기록 log = [{ itemId, date }] — 최신이 앞. '오늘 완료'는 lastDate = 오늘, log 맨 앞에 추가(같은 날 중복 없음).
 *  · 이 앱은 참고용 계산·기록 도구이며 수의사의 진료·처방·사료 급여 지도를 대신하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-31';
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var SPECIES_LABEL = { dog: '강아지', cat: '고양이' };
  var CUSTOM_KEY = 'custom';

  var FACTORS = {
    dog: [
      { key: 'dog_puppy_lt4', label: '퍼피 · 4개월 미만', factor: 3.0 },
      { key: 'dog_puppy_ge4', label: '퍼피 · 4개월 이상', factor: 2.0 },
      { key: 'dog_intact', label: '성견 · 미중성화 · 활동 보통', factor: 1.8 },
      { key: 'dog_neutered', label: '성견 · 중성화 · 활동 보통', factor: 1.6 },
      { key: 'dog_active', label: '성견 · 활동 많음(운동·작업견)', factor: 2.0 },
      { key: 'dog_obese', label: '성견 · 실내 활동 적음·비만 경향', factor: 1.4 },
      { key: 'dog_loss', label: '체중 감량 프로그램', factor: 1.0 }
    ],
    cat: [
      { key: 'cat_kitten', label: '키튼 · 성장기', factor: 2.5 },
      { key: 'cat_intact', label: '성묘 · 미중성화', factor: 1.4 },
      { key: 'cat_neutered', label: '성묘 · 중성화 · 활동 보통', factor: 1.2 },
      { key: 'cat_indoor', label: '성묘 · 실내 활동 적음·비만 경향', factor: 1.0 },
      { key: 'cat_loss', label: '체중 감량 프로그램', factor: 0.8 }
    ]
  };

  var SPECIES_DEFAULTS = {
    dog: { weightKg: 5, factorKey: 'dog_neutered', kcalPerKg: 3600, bagKg: 3 },
    cat: { weightKg: 4, factorKey: 'cat_neutered', kcalPerKg: 3900, bagKg: 1.5 }
  };
  var DEFAULT_MEALS = 2;

  var WEIGHT_MIN = 0.3, WEIGHT_MAX = 120;
  var KCAL_MIN = 500, KCAL_MAX = 8000;
  var MEALS_MIN = 1, MEALS_MAX = 6;
  var BAG_MIN = 0.1, BAG_MAX = 30;
  var FACTOR_MIN = 0.1, FACTOR_MAX = 8;
  var TREAT_RATIO = 0.1;

  var DUE_SOON_DAYS = 7;
  var MAX_CARE = 40;
  var NAME_MAX = 20;
  var MEMO_MAX = 40;
  var ID_MAX = 40;
  var INTERVAL_MIN = 1;
  var INTERVAL_MAX = 3650;
  var LOG_MAX = 400;

  var COLORS = [
    '#F0A63B', '#3DBB8E', '#C5A46D', '#7C8CF8', '#F2727A',
    '#3BA7F0', '#E58BC2', '#67C6C0', '#A78BFA', '#E0664A'
  ];

  /* 기본 케어 프리셋 12종 — starter 5종은 첫 실행 때 목록에 미리 들어 있습니다. */
  var CARE_PRESETS = [
    { id: 'heartworm', name: '심장사상충 예방', emoji: '💉', color: '#F2727A', intervalDays: 30, starter: true, memo: '매달 같은 날에 챙기면 놓치지 않아요' },
    { id: 'deworm-int', name: '내부구충', emoji: '🪱', color: '#C5A46D', intervalDays: 90, starter: true, memo: '주기는 수의사 안내에 따라 정하세요' },
    { id: 'rabies', name: '광견병 예방접종', emoji: '💉', color: '#7C8CF8', intervalDays: 365, starter: true, memo: '접종일은 예방접종 수첩에 적어 두세요' },
    { id: 'bath', name: '목욕', emoji: '🛁', color: '#3DBB8E', intervalDays: 14, starter: true, memo: '' },
    { id: 'nail', name: '발톱 깎기', emoji: '✂️', color: '#F0A63B', intervalDays: 14, starter: true, memo: '' },
    { id: 'deworm-ext', name: '외부구충(벼룩·진드기)', emoji: '🛡️', color: '#3BA7F0', intervalDays: 30, starter: false, memo: '산책이 많은 계절엔 더 자주 확인하세요' },
    { id: 'vaccine', name: '종합백신', emoji: '💉', color: '#A78BFA', intervalDays: 365, starter: false, memo: '첫 접종·추가 접종 일정은 수의사 안내를 따르세요' },
    { id: 'grooming', name: '미용', emoji: '🐩', color: '#E58BC2', intervalDays: 30, starter: false, memo: '' },
    { id: 'ear', name: '귀 청소', emoji: '👂', color: '#67C6C0', intervalDays: 7, starter: false, memo: '' },
    { id: 'teeth', name: '양치', emoji: '🦷', color: '#E0664A', intervalDays: 7, starter: false, memo: '가능하면 매일, 바쁘면 주 1회라도 점검하세요' },
    { id: 'exam', name: '정기 건강검진', emoji: '🩺', color: '#A78BFA', intervalDays: 365, starter: false, memo: '7세 이상은 6개월 주기도 권장해요' },
    { id: 'bowl', name: '식기·물그릇 세척', emoji: '🍽️', color: '#67C6C0', intervalDays: 7, starter: false, memo: '' }
  ];

  var ERROR_TEXT = {
    weight: '체중은 0.3~120 kg 사이로 입력해 주세요.',
    factor: 'DER 계수는 0.1~8.0 사이로 입력해 주세요.',
    kcal: '사료 열량은 500~8,000 kcal/kg 사이로 입력해 주세요.',
    meals: '하루 급여 횟수는 1~6회 사이에서 골라 주세요.',
    bag: '한 포 무게는 0.1~30 kg 사이로 입력해 주세요.'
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

  /* b − a (일). 시간대·서머타임 영향 없이 UTC 자정으로 계산 */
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

  function round1(x) { return Math.round(x * 10) / 10; }
  function round2(x) { return Math.round(x * 100) / 100; }

  function group3(digits) {
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* 정수 콤마 표기 (반올림) */
  function fmtInt(n) {
    var x = Number(n);
    if (!isFinite(x)) return '—';
    var neg = x < 0;
    var v = Math.round(Math.abs(x));
    return (neg && v ? '-' : '') + group3(String(v));
  }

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

  /* 계수 표기: 1.6 → '1.6', 3 → '3.0', 1.25 → '1.25' */
  function fmtFactor(x) {
    var v = Number(x);
    if (!isFinite(v)) return '—';
    var s = String(Math.round(v * 100) / 100);
    return s.indexOf('.') < 0 ? s + '.0' : s;
  }

  /* ── 급여량 계산 ──────────────────────────────────────────── */
  function factorOptions(species) {
    var list = FACTORS[species === 'cat' ? 'cat' : 'dog'];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      out.push({ key: list[i].key, label: list[i].label, factor: list[i].factor });
    }
    return out;
  }

  function findFactor(species, key) {
    var list = FACTORS[species === 'cat' ? 'cat' : 'dog'];
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  function defaultFactorKey(species) {
    return SPECIES_DEFAULTS[species === 'cat' ? 'cat' : 'dog'].factorKey;
  }

  function resolveFactor(species, factorKey, customFactor) {
    if (factorKey === CUSTOM_KEY) {
      var cf = parseNum(customFactor);
      if (!isFinite(cf) || cf < FACTOR_MIN || cf > FACTOR_MAX) {
        return { ok: false, key: CUSTOM_KEY, label: '직접 입력', factor: NaN };
      }
      return { ok: true, key: CUSTOM_KEY, label: '직접 입력', factor: round2(cf) };
    }
    var f = findFactor(species, factorKey);
    if (!f) return { ok: false, key: factorKey, label: '', factor: NaN };
    return { ok: true, key: f.key, label: f.label, factor: f.factor };
  }

  /* 종을 바꿀 때 채우는 기본값(체중·계수·사료 열량·한 포 무게·끼니 수) */
  function speciesDefaults(species) {
    return defaultCalc(species);
  }

  function defaultCalc(species) {
    var sp = species === 'cat' ? 'cat' : 'dog';
    var d = SPECIES_DEFAULTS[sp];
    var f = findFactor(sp, d.factorKey);
    return {
      species: sp, weightKg: d.weightKg, factorKey: d.factorKey, customFactor: f.factor,
      kcalPerKg: d.kcalPerKg, meals: DEFAULT_MEALS, bagKg: d.bagKg
    };
  }

  function sanitizeCalc(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var species = src.species === 'cat' ? 'cat' : 'dog';
    var def = SPECIES_DEFAULTS[species];
    var defF = findFactor(species, def.factorKey);

    var w = parseNum(src.weightKg);
    if (!isFinite(w) || w < WEIGHT_MIN || w > WEIGHT_MAX) w = def.weightKg; else w = round2(w);

    var factorKey = src.factorKey;
    if (factorKey !== CUSTOM_KEY) {
      if (!findFactor(species, factorKey)) factorKey = def.factorKey;
    } else {
      factorKey = CUSTOM_KEY;
    }

    var cf = parseNum(src.customFactor);
    if (!isFinite(cf) || cf < FACTOR_MIN || cf > FACTOR_MAX) cf = defF.factor; else cf = round2(cf);

    var kcal = parseNum(src.kcalPerKg);
    if (!isFinite(kcal) || kcal < KCAL_MIN || kcal > KCAL_MAX) kcal = def.kcalPerKg; else kcal = Math.round(kcal);

    var meals = parseNum(src.meals);
    if (!isFinite(meals) || Math.floor(meals) !== meals || meals < MEALS_MIN || meals > MEALS_MAX) meals = DEFAULT_MEALS;

    var bag = parseNum(src.bagKg);
    if (!isFinite(bag) || bag < BAG_MIN || bag > BAG_MAX) bag = def.bagKg; else bag = round2(bag);

    return { species: species, weightKg: w, factorKey: factorKey, customFactor: cf, kcalPerKg: kcal, meals: meals, bagKg: bag };
  }

  /* 급여량 전체 계산. todayKey 는 한 포 소진 예정일 계산에만 씁니다. */
  function calcFeeding(calc, todayKey) {
    var src = (calc && typeof calc === 'object') ? calc : {};
    var species = src.species === 'cat' ? 'cat' : 'dog';
    var w = parseNum(src.weightKg);
    var f = resolveFactor(species, src.factorKey, src.customFactor);
    var kcal = parseNum(src.kcalPerKg);
    var meals = parseNum(src.meals);
    var bagKg = parseNum(src.bagKg);

    var out = {
      valid: false, error: null, errorText: '',
      species: species, speciesLabel: SPECIES_LABEL[species],
      weightKg: isFinite(w) ? round2(w) : NaN,
      factorKey: f.key, factorLabel: f.label, factor: f.factor,
      kcalPerKg: isFinite(kcal) ? Math.round(kcal) : NaN,
      meals: isFinite(meals) ? meals : NaN,
      bagKg: isFinite(bagKg) ? round2(bagKg) : NaN,
      rer10: 0, rer: 0, der10: 0, der: 0,
      dailyGrams: 0, perMeal10: 0, perMeal: 0,
      bagGrams: 0, bagDays10: 0, bagDays: 0, bagFullDays: 0, bagRemainderGrams: 0,
      bagRunOutDate: null, treatsKcal: 0
    };

    if (!isFinite(w) || w < WEIGHT_MIN || w > WEIGHT_MAX) { out.error = 'weight'; out.errorText = ERROR_TEXT.weight; return out; }
    if (!f.ok) { out.error = 'factor'; out.errorText = ERROR_TEXT.factor; return out; }
    if (!isFinite(kcal) || kcal < KCAL_MIN || kcal > KCAL_MAX) { out.error = 'kcal'; out.errorText = ERROR_TEXT.kcal; return out; }
    if (!isFinite(meals) || Math.floor(meals) !== meals || meals < MEALS_MIN || meals > MEALS_MAX) { out.error = 'meals'; out.errorText = ERROR_TEXT.meals; return out; }
    if (!isFinite(bagKg) || bagKg < BAG_MIN || bagKg > BAG_MAX) { out.error = 'bag'; out.errorText = ERROR_TEXT.bag; return out; }

    var wN = round2(w);
    var kcalN = Math.round(kcal);
    var bagN = round2(bagKg);
    var mealsN = Math.round(meals);

    var rer10 = Math.round(70 * Math.pow(wN, 0.75) * 10);
    var der10 = Math.round(rer10 * f.factor);
    var dailyGrams = Math.round(der10 * 100 / kcalN);
    var perMeal10 = Math.round(dailyGrams * 10 / mealsN);
    var bagGrams = Math.round(bagN * 1000);
    var bagDays10 = dailyGrams > 0 ? Math.round(bagGrams * 10 / dailyGrams) : 0;
    var bagFullDays = dailyGrams > 0 ? Math.floor(bagGrams / dailyGrams) : 0;
    var bagRemainderGrams = dailyGrams > 0 ? bagGrams - bagFullDays * dailyGrams : 0;
    var bagRunOutDate = null;
    if (dailyGrams > 0 && isValidKey(todayKey)) {
      var span = Math.ceil(bagDays10 / 10);
      if (span < 1) span = 1;
      bagRunOutDate = addDays(todayKey, span - 1);
    }
    var treatsKcal = Math.round(der10 / 100);

    out.valid = true;
    out.weightKg = wN; out.kcalPerKg = kcalN; out.meals = mealsN; out.bagKg = bagN;
    out.rer10 = rer10; out.rer = rer10 / 10;
    out.der10 = der10; out.der = der10 / 10;
    out.dailyGrams = dailyGrams;
    out.perMeal10 = perMeal10; out.perMeal = perMeal10 / 10;
    out.bagGrams = bagGrams;
    out.bagDays10 = bagDays10; out.bagDays = bagDays10 / 10;
    out.bagFullDays = bagFullDays; out.bagRemainderGrams = bagRemainderGrams;
    out.bagRunOutDate = bagRunOutDate;
    out.treatsKcal = treatsKcal;
    return out;
  }

  /* ── 케어 D-Day ───────────────────────────────────────────── */
  function presetById(id) {
    for (var i = 0; i < CARE_PRESETS.length; i++) if (CARE_PRESETS[i].id === id) return CARE_PRESETS[i];
    return null;
  }

  function presetToItem(preset) {
    if (!preset) return null;
    return sanitizeCareItem({
      id: preset.id, name: preset.name, emoji: preset.emoji, color: preset.color,
      intervalDays: preset.intervalDays, lastDate: null, memo: preset.memo || '', presetId: preset.id
    });
  }

  function defaultCare() {
    var out = [];
    for (var i = 0; i < CARE_PRESETS.length; i++) {
      if (CARE_PRESETS[i].starter) {
        var it = presetToItem(CARE_PRESETS[i]);
        if (it) out.push(it);
      }
    }
    return out;
  }

  function hasPreset(items, presetId) {
    if (!Array.isArray(items)) return false;
    for (var i = 0; i < items.length; i++) if (items[i] && items[i].presetId === presetId) return true;
    return false;
  }

  function sanitizeCareItem(it) {
    if (!it || typeof it !== 'object') return null;
    var name = String(it.name == null ? '' : it.name).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
    if (!name) return null;
    var id = String(it.id == null ? '' : it.id).trim().slice(0, ID_MAX);
    if (!id) return null;
    var emoji = String(it.emoji == null ? '' : it.emoji).trim().slice(0, 8) || '🐾';
    var colorRaw = String(it.color == null ? '' : it.color);
    var color = /^#[0-9a-fA-F]{6}$/.test(colorRaw) ? colorRaw : '#C5A46D';
    var iv = parseNum(it.intervalDays);
    if (!isFinite(iv)) iv = 30;
    iv = Math.min(INTERVAL_MAX, Math.max(INTERVAL_MIN, Math.round(iv)));
    var lastDate = isValidKey(it.lastDate) ? it.lastDate : null;
    var memo = String(it.memo == null ? '' : it.memo).replace(/\s+/g, ' ').trim().slice(0, MEMO_MAX);
    var presetId = it.presetId ? String(it.presetId).slice(0, 24) : null;
    return { id: id, name: name, emoji: emoji, color: color, intervalDays: iv, lastDate: lastDate, memo: memo, presetId: presetId };
  }

  function defaultState() {
    return { v: 1, calc: defaultCalc('dog'), care: defaultCare(), log: [] };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var calc = sanitizeCalc(src.calc);
    var care = [];
    var careIds = {};
    if (Array.isArray(src.care)) {
      for (var i = 0; i < src.care.length && care.length < MAX_CARE; i++) {
        var it = sanitizeCareItem(src.care[i]);
        if (!it || careIds[it.id]) continue;
        careIds[it.id] = 1;
        care.push(it);
      }
    }
    var log = [];
    if (Array.isArray(src.log)) {
      var seenLog = {};
      for (var j = 0; j < src.log.length && log.length < LOG_MAX; j++) {
        var e = src.log[j];
        if (!e || typeof e !== 'object') continue;
        if (!isValidKey(e.date)) continue;
        var iid = String(e.itemId == null ? '' : e.itemId).trim().slice(0, ID_MAX);
        if (!iid || !careIds[iid]) continue;
        var k = iid + '|' + e.date;
        if (seenLog[k]) continue;
        seenLog[k] = 1;
        log.push({ itemId: iid, date: e.date });
      }
    }
    return { v: 1, calc: calc, care: care, log: log };
  }

  function findCare(items, id) {
    if (!Array.isArray(items)) return null;
    for (var i = 0; i < items.length; i++) if (items[i] && items[i].id === id) return items[i];
    return null;
  }

  function dueCalc(item, todayKey) {
    var iv = (item && isFinite(item.intervalDays)) ? Math.round(item.intervalDays) : 0;
    var last = (item && isValidKey(item.lastDate)) ? item.lastDate : null;
    if (!last || iv < 1) {
      return { status: 'none', daysLeft: null, nextDate: null, lastDate: last, intervalDays: iv, badge: '미입력', elapsed: null, progress: 0, overdueDays: 0 };
    }
    if (!isValidKey(todayKey)) todayKey = DATA_DATE;
    var next = addDays(last, iv);
    var left = diffDays(todayKey, next);
    var elapsed = diffDays(last, todayKey);
    var status, badge;
    if (left < 0) { status = 'overdue'; badge = 'D+' + (-left); }
    else if (left === 0) { status = 'today'; badge = 'D-DAY'; }
    else if (left <= DUE_SOON_DAYS) { status = 'soon'; badge = 'D-' + left; }
    else { status = 'ok'; badge = 'D-' + left; }
    var progress = elapsed <= 0 ? 0 : (elapsed >= iv ? 100 : Math.round(elapsed / iv * 100));
    return {
      status: status, daysLeft: left, nextDate: next, lastDate: last, intervalDays: iv, badge: badge,
      elapsed: elapsed, progress: progress, overdueDays: left < 0 ? -left : 0
    };
  }

  function statusRank(status) {
    if (status === 'overdue') return 0;
    if (status === 'today') return 1;
    if (status === 'soon') return 2;
    if (status === 'ok') return 3;
    return 4;
  }

  /* 급한 순: 지남 → 오늘 → 임박(D-7 이내) → 여유 → 미입력. 같은 순위는 D-Day 오름차순, 그다음 원래 순서. */
  function careList(items, todayKey) {
    var arr = Array.isArray(items) ? items : [];
    var rows = [];
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it) continue;
      rows.push({ idx: i, item: it, due: dueCalc(it, todayKey) });
    }
    rows.sort(function (a, b) {
      var ra = statusRank(a.due.status), rb = statusRank(b.due.status);
      if (ra !== rb) return ra - rb;
      var la = a.due.daysLeft, lb = b.due.daysLeft;
      if (la !== null && lb !== null && la !== lb) return la - lb;
      return a.idx - b.idx;
    });
    var out = [];
    for (var k = 0; k < rows.length; k++) out.push({ item: rows[k].item, due: rows[k].due });
    return out;
  }

  function careSummary(items, todayKey) {
    var arr = Array.isArray(items) ? items : [];
    var s = { total: arr.length, overdue: 0, today: 0, soon: 0, ok: 0, none: 0, dueCount: 0, weekCount: 0, next: null };
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it) continue;
      var d = dueCalc(it, todayKey);
      if (d.status === 'overdue') s.overdue++;
      else if (d.status === 'today') s.today++;
      else if (d.status === 'soon') s.soon++;
      else if (d.status === 'ok') s.ok++;
      else s.none++;
      if (d.daysLeft !== null) {
        if (s.next === null || d.daysLeft < s.next.daysLeft) {
          s.next = { id: it.id, name: it.name, emoji: it.emoji, badge: d.badge, status: d.status, daysLeft: d.daysLeft, nextDate: d.nextDate };
        }
      }
    }
    s.dueCount = s.overdue + s.today;
    s.weekCount = s.dueCount + s.soon;
    return s;
  }

  /* 원탭 완료: lastDate = dateKey, log 맨 앞에 { itemId, date }. 같은 날 두 번은 changed=false. */
  function completeCare(state, id, dateKey) {
    var st = sanitizeState(state);
    if (!isValidKey(dateKey)) return { changed: false, reason: 'date', state: st, nextDate: null, badge: '', item: null };
    var it = findCare(st.care, id);
    if (!it) return { changed: false, reason: 'missing', state: st, nextDate: null, badge: '', item: null };
    if (it.lastDate === dateKey) {
      var d0 = dueCalc(it, dateKey);
      return { changed: false, reason: 'already', state: st, nextDate: d0.nextDate, badge: d0.badge, item: it };
    }
    it.lastDate = dateKey;
    var exists = false;
    for (var i = 0; i < st.log.length; i++) {
      if (st.log[i].itemId === id && st.log[i].date === dateKey) { exists = true; break; }
    }
    if (!exists) {
      st.log.unshift({ itemId: id, date: dateKey });
      if (st.log.length > LOG_MAX) st.log.length = LOG_MAX;
    }
    var d1 = dueCalc(it, dateKey);
    return { changed: true, reason: 'done', state: st, nextDate: d1.nextDate, badge: d1.badge, item: it };
  }

  function addPresetToState(state, presetId) {
    var st = sanitizeState(state);
    var p = presetById(presetId);
    if (!p) return { added: false, reason: 'missing', state: st, item: null };
    if (hasPreset(st.care, presetId) || findCare(st.care, p.id)) return { added: false, reason: 'exists', state: st, item: null };
    if (st.care.length >= MAX_CARE) return { added: false, reason: 'full', state: st, item: null };
    var it = presetToItem(p);
    if (!it) return { added: false, reason: 'invalid', state: st, item: null };
    st.care.push(it);
    return { added: true, reason: 'added', state: st, item: it };
  }

  function removeCareFromState(state, id) {
    var st = sanitizeState(state);
    var before = st.care.length;
    st.care = st.care.filter(function (x) { return x.id !== id; });
    st.log = st.log.filter(function (e) { return e.itemId !== id; });
    return { removed: before !== st.care.length, state: st };
  }

  function recentLog(log, items, limit) {
    var arr = Array.isArray(log) ? log : [];
    var map = {};
    var its = Array.isArray(items) ? items : [];
    for (var i = 0; i < its.length; i++) if (its[i]) map[its[i].id] = its[i];
    var rows = [];
    for (var j = 0; j < arr.length; j++) {
      var e = arr[j];
      if (!e) continue;
      var it = map[e.itemId];
      if (!it) continue;
      rows.push({ idx: j, date: e.date, itemId: e.itemId, name: it.name, emoji: it.emoji, color: it.color });
    }
    rows.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.idx - b.idx;
    });
    var n = limit === undefined || limit === null ? rows.length : limit;
    var out = [];
    for (var k = 0; k < rows.length && k < Math.max(0, n); k++) {
      out.push({ date: rows[k].date, itemId: rows[k].itemId, name: rows[k].name, emoji: rows[k].emoji, color: rows[k].color });
    }
    return out;
  }

  /* ── 공유 요약 텍스트 ─────────────────────────────────────── */
  function summaryText(state, todayKey, siteUrl) {
    var st = sanitizeState(state);
    if (!isValidKey(todayKey)) todayKey = DATA_DATE;
    var f = calcFeeding(st.calc, todayKey);
    var lines = [];
    lines.push('🐾 반려동물 급여·케어 요약 (' + todayKey + ')');
    lines.push('');
    if (f.valid) {
      lines.push('[급여량] ' + f.speciesLabel + ' ' + fmt1(f.weightKg) + 'kg · ' + f.factorLabel + ' (×' + fmtFactor(f.factor) + ')');
      lines.push('· 하루 칼로리: RER ' + fmt1(f.rer) + ' kcal → DER ' + fmt1(f.der) + ' kcal');
      lines.push('· 사료 ' + fmtInt(f.kcalPerKg) + ' kcal/kg → 하루 ' + fmt1(f.dailyGrams) + ' g (하루 ' + f.meals + '회 · 1회 ' + fmt1(f.perMeal) + ' g)');
      lines.push('· 한 포 ' + fmt1(f.bagKg) + 'kg: 약 ' + fmt1(f.bagDays) + '일' + (f.bagRunOutDate ? ' (' + f.bagRunOutDate + ' 소진 예정)' : ''));
    } else {
      lines.push('[급여량] 입력값을 확인해 주세요 — ' + (f.errorText || ''));
    }
    lines.push('');
    var sm = careSummary(st.care, todayKey);
    lines.push('[케어 D-Day] 오늘·지난 ' + sm.dueCount + '개 · 7일 안 ' + sm.weekCount + '개');
    var rows = careList(st.care, todayKey);
    if (!rows.length) {
      lines.push('· 등록한 케어 항목이 없습니다');
    } else {
      for (var i = 0; i < rows.length && i < 20; i++) {
        var it = rows[i].item, d = rows[i].due;
        if (d.status === 'none') {
          lines.push('· ' + it.name + ': 마지막 완료일 미입력 (주기 ' + it.intervalDays + '일)');
        } else {
          lines.push('· ' + it.name + ': ' + d.badge + ' (' + d.nextDate + ') · 주기 ' + it.intervalDays + '일');
        }
      }
      if (rows.length > 20) lines.push('· 외 ' + (rows.length - 20) + '개');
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
    return { app: 'pet-care', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === 'pet-care' && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (obj.care !== undefined || obj.calc !== undefined) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    WEEKDAYS: WEEKDAYS,
    SPECIES_LABEL: SPECIES_LABEL,
    CUSTOM_KEY: CUSTOM_KEY,
    FACTORS: FACTORS,
    SPECIES_DEFAULTS: SPECIES_DEFAULTS,
    DEFAULT_MEALS: DEFAULT_MEALS,
    WEIGHT_MIN: WEIGHT_MIN, WEIGHT_MAX: WEIGHT_MAX,
    KCAL_MIN: KCAL_MIN, KCAL_MAX: KCAL_MAX,
    MEALS_MIN: MEALS_MIN, MEALS_MAX: MEALS_MAX,
    BAG_MIN: BAG_MIN, BAG_MAX: BAG_MAX,
    FACTOR_MIN: FACTOR_MIN, FACTOR_MAX: FACTOR_MAX,
    TREAT_RATIO: TREAT_RATIO,
    DUE_SOON_DAYS: DUE_SOON_DAYS,
    MAX_CARE: MAX_CARE, NAME_MAX: NAME_MAX, MEMO_MAX: MEMO_MAX, ID_MAX: ID_MAX,
    INTERVAL_MIN: INTERVAL_MIN, INTERVAL_MAX: INTERVAL_MAX, LOG_MAX: LOG_MAX,
    COLORS: COLORS,
    CARE_PRESETS: CARE_PRESETS,
    ERROR_TEXT: ERROR_TEXT,
    pad2: pad2, toKey: toKey, parseKey: parseKey, isValidKey: isValidKey,
    addDays: addDays, diffDays: diffDays, weekdayOf: weekdayOf,
    parseNum: parseNum, round1: round1, round2: round2,
    fmtInt: fmtInt, fmt1: fmt1, fmtFactor: fmtFactor,
    factorOptions: factorOptions, findFactor: findFactor, defaultFactorKey: defaultFactorKey,
    resolveFactor: resolveFactor, speciesDefaults: speciesDefaults, defaultCalc: defaultCalc,
    sanitizeCalc: sanitizeCalc, calcFeeding: calcFeeding,
    presetById: presetById, presetToItem: presetToItem, defaultCare: defaultCare, hasPreset: hasPreset,
    sanitizeCareItem: sanitizeCareItem, defaultState: defaultState, sanitizeState: sanitizeState,
    findCare: findCare, dueCalc: dueCalc, statusRank: statusRank, careList: careList, careSummary: careSummary,
    completeCare: completeCare, addPresetToState: addPresetToState, removeCareFromState: removeCareFromState,
    recentLog: recentLog, summaryText: summaryText, toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PetCare = api;
})(typeof window !== 'undefined' ? window : globalThis);
