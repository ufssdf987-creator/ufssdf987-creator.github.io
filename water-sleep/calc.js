/*!
 * calc.js — 물·수면·카페인 트래커 (92호 /water-sleep/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.WaterSleepCalc 로 노출합니다.
 *
 * 근거 (널리 쓰이는 공식·권장 기준)
 *  · 물 권장량(자동) = 체중(kg) × 33ml → 반올림(정수 ml)
 *      (형제 앱 calorie-bmr·diet-tracker 와 같은 기준. 직접 입력(manual)으로 바꿀 수 있음)
 *  · 물 달성률(%) = 반올림(마신 양 ml ÷ 목표 ml × 100), 목표가 0 이하면 0 (0 나눗셈 방지)
 *  · 물 −200ml 되돌리기 = 뒤에서부터 기록을 깎아 합계가 max(0, 합계 − 200) 이 되게 함
 *  · 수면 시간(분) = 기상 시각 − 취침 시각, 음수(자정을 넘긴 경우)면 +1,440분
 *      예: 23:30 → 07:00 = 7시간 30분(450분), 01:00 → 08:00 = 7시간(420분)
 *      취침 = 기상(같은 시각)이면 0분
 *  · 수면 부채(분) = max(0, 수면 목표 − 실제 수면), 초과분 = max(0, 실제 수면 − 수면 목표)
 *      기본 수면 목표 7시간 30분(450분)
 *  · 카페인 잔여량(mg) = Σ 섭취량 × 0.5^(경과 분 ÷ (60 × 반감기 시간))
 *      반감기 5시간(300분) 기준 · 섭취 시각이 기준 시각보다 뒤(미래)면 아직 안 마신 것으로 보고 0
 *      자정을 넘긴 전날 늦은 커피도 경과 시간에 따라 그대로 합산
 *  · 취침 목표 시각 잔여량 = '다음 취침 목표 시각'(오늘 목표 시각이 이미 지났으면 내일)에 남는 양
 *  · 마지막 커피 마셔도 되는 시간 = 취침 목표 − ceil(반감기 시간 × 60 × log2(한 잔 mg ÷ 기준 mg))
 *      기준: 75mg 한 잔(아메리카노 1샷)이 취침 때 30mg 이하로 남는 시각 (23:00 목표 → 16:23)
 *      한 잔이 기준보다 적으면 그 시각에도 OK(0분 전)
 *
 * 주의: 수면·카페인 계산은 참고용 추정치이며 의학적 진단이 아닙니다. 카페인 반감기는
 * 개인차(대략 2~8시간, 흡연·약물·임신 등)가 크므로 잠들기 어렵다면 더 일찍 끊으세요.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-30';

  /* ── 상수 ─────────────────────────────────────────────────── */
  var WATER_ML_PER_KG = 33;          // 체중 1kg당 물 권장량(ml)
  var WATER_GOAL_MIN = 200;          // 직접 입력 하한(ml)
  var WATER_GOAL_MAX = 8000;         // 직접 입력 상한(ml)
  var MAX_WATER_ENTRY_ML = 2000;     // 한 번에 기록할 수 있는 최대(ml)
  var DEFAULT_WEIGHT_KG = 65;
  var SLEEP_GOAL_DEFAULT_MIN = 450;  // 7시간 30분
  var SLEEP_GOAL_MIN = 240;          // 4시간
  var SLEEP_GOAL_MAX = 600;          // 10시간
  var CAFFEINE_HALF_LIFE_H = 5;      // 반감기 5시간
  var CAFFEINE_THRESHOLD_MG = 30;    // 취침 시 이 정도 이하로 남는 시각을 안내
  var CAFFEINE_CUTOFF_DOSE_MG = 75;  // 기준 한 잔(아메리카노 1샷)
  var BEDTIME_DEFAULT = '23:00';
  var MAX_CAFFEINE_ENTRY_MG = 1000;

  /* ── 숫자 도우미 ──────────────────────────────────────────── */
  function toNum(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback === undefined ? 0 : fallback;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  function round1(x) { return Math.round(x * 10) / 10; }
  function round2(x) { return Math.round(x * 100) / 100; }
  function rInt(x) { return Math.round(x); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ── 시각 HH:MM ───────────────────────────────────────────── */
  /* 'HH:MM' 또는 'H:MM' → 0~1439 분. 형식이 틀리면 null. */
  function parseHM(hm) {
    if (hm === null || hm === undefined) return null;
    var m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(hm));
    if (!m) return null;
    var h = Number(m[1]), mi = Number(m[2]);
    if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
    return h * 60 + mi;
  }
  /* 분 → 'HH:MM' (1440으로 나눈 나머지, 0~1439) */
  function fmtHM(min) {
    var v = Math.round(Number(min));
    if (!isFinite(v)) return '--:--';
    v = ((v % 1440) + 1440) % 1440;
    return pad2(Math.floor(v / 60)) + ':' + pad2(v % 60);
  }

  /* ── 날짜 ─────────────────────────────────────────────────── */
  function toIso(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }
  function parseIso(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    if (isNaN(d.getTime())) return null;
    if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return d;
  }
  function addDays(iso, n) {
    var d = parseIso(iso);
    if (!d) return iso;
    d.setDate(d.getDate() + Number(n || 0));
    return toIso(d);
  }
  /* 날짜 → 1970-01-01 부터의 일수(정수). 시각 계산은 (일수×1440 + 분)으로 절대 분을 만듭니다. */
  function dayIndex(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return Math.round(dt.getTime() / 86400000);
  }
  function toAbsMin(iso, hm) {
    var di = dayIndex(iso), t = parseHM(hm);
    if (di === null || t === null) return null;
    return di * 1440 + t;
  }

  /* ── 1. 물 ────────────────────────────────────────────────── */
  function waterGoal(profile) {
    var p = profile || {};
    if (p.waterGoalMode === 'manual') {
      var g = rInt(toNum(p.waterGoalMl, 0));
      if (g > 0) return { ml: clamp(g, WATER_GOAL_MIN, WATER_GOAL_MAX), auto: false };
    }
    var w = toNum(p.weightKg, 0);
    if (!(w > 0)) return { ml: 0, auto: true };
    return { ml: rInt(w * WATER_ML_PER_KG), auto: true };
  }

  /* 달성률(%) — 목표가 0 이하면 0 (0으로 나누지 않음), 마신 양이 없으면 0 */
  function waterPct(ml, goalMl) {
    var m = toNum(ml, 0), g = toNum(goalMl, 0);
    if (!(g > 0) || !(m > 0)) return 0;
    return rInt(m / g * 100);
  }

  function normalizeWater(arr) {
    var src = Array.isArray(arr) ? arr : [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
      var it = src[i] || {};
      var ml = rInt(toNum(it.ml, 0));
      if (!(ml > 0)) continue;
      ml = Math.min(MAX_WATER_ENTRY_ML, ml);
      var t = parseHM(it.at);
      out.push({ ml: ml, at: t === null ? '' : fmtHM(t) });
    }
    return out;
  }

  function waterTotal(water) {
    var arr = Array.isArray(water) ? water : [];
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += rInt(toNum(arr[i] && arr[i].ml, 0));
    return Math.max(0, s);
  }

  /* 물 −amountml: 뒤에서부터 기록을 깎아 합계 = max(0, 합계 − amount) 로 만든다. */
  function removeWater(water, amount) {
    var arr = normalizeWater(water);
    var rem = Math.max(0, rInt(toNum(amount, 0)));
    for (var i = arr.length - 1; i >= 0 && rem > 0; i--) {
      var take = Math.min(arr[i].ml, rem);
      arr[i].ml -= take;
      rem -= take;
      if (arr[i].ml <= 0) arr.splice(i, 1);
    }
    return arr;
  }

  /* ── 2. 수면 ──────────────────────────────────────────────── */
  /* 취침 → 기상 수면 시간(분). 자정을 넘기면 +1,440. 같으면 0. 형식 오류면 null. */
  function sleepMinutes(bed, wake) {
    var b = parseHM(bed), w = parseHM(wake);
    if (b === null || w === null) return null;
    var d = w - b;
    if (d < 0) d += 1440;
    return d;
  }

  function sleepDebt(sleepMin, goalMin) {
    if (sleepMin === null || sleepMin === undefined) return null;
    var s = Math.max(0, rInt(toNum(sleepMin, 0)));
    var g = Math.max(1, rInt(toNum(goalMin, SLEEP_GOAL_DEFAULT_MIN)));
    return { deficitMin: Math.max(0, g - s), surplusMin: Math.max(0, s - g), diffMin: s - g };
  }

  function normalizeSleep(sl) {
    if (!sl || typeof sl !== 'object') return null;
    var b = parseHM(sl.bed), w = parseHM(sl.wake);
    var bed = b === null ? '' : fmtHM(b);
    var wake = w === null ? '' : fmtHM(w);
    var q = rInt(toNum(sl.quality, 0));
    q = (q >= 1 && q <= 5) ? q : 0;
    if (!bed && !wake && !q) return null;
    return { bed: bed, wake: wake, quality: q };
  }

  /* ── 3. 카페인 ────────────────────────────────────────────── */
  function normalizeCaffeine(arr) {
    var src = Array.isArray(arr) ? arr : [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
      var it = src[i] || {};
      var mg = rInt(toNum(it.mg, 0));
      if (!(mg > 0)) continue;
      mg = Math.min(MAX_CAFFEINE_ENTRY_MG, mg);
      var t = parseHM(it.at);
      out.push({
        name: String(it.name || '카페인').slice(0, 40),
        mg: mg,
        at: t === null ? '' : fmtHM(t)
      });
    }
    return out;
  }

  function caffeineDayTotal(caf) {
    var arr = Array.isArray(caf) ? caf : [];
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += rInt(toNum(arr[i] && arr[i].mg, 0));
    return Math.max(0, s);
  }

  /* 절대 분 목록 [{mg, absMin}]에서 기준 시각(refAbsMin)의 잔여 카페인(mg, 소수) */
  function residualFromEntries(entries, refAbsMin, halfLifeH) {
    var h = toNum(halfLifeH, CAFFEINE_HALF_LIFE_H);
    if (!(h > 0)) h = CAFFEINE_HALF_LIFE_H;
    var ref = toNum(refAbsMin, 0);
    var sum = 0;
    var list = Array.isArray(entries) ? entries : [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i] || {};
      var mg = toNum(e.mg, 0);
      if (!(mg > 0)) continue;
      var elapsed = ref - toNum(e.absMin, 0);
      if (elapsed < 0) continue;                 // 기준 시각보다 뒤(아직 안 마심)
      sum += mg * Math.pow(2, -elapsed / (60 * h));
    }
    return sum;
  }

  function collectCaffeineEntries(days) {
    var entries = [];
    if (!days || typeof days !== 'object') return entries;
    Object.keys(days).forEach(function (iso) {
      var di = dayIndex(iso);
      if (di === null) return;
      var day = days[iso];
      var caf = day && Array.isArray(day.caffeine) ? day.caffeine : [];
      for (var i = 0; i < caf.length; i++) {
        var t = parseHM(caf[i] && caf[i].at);
        if (t === null) continue;
        entries.push({ mg: toNum(caf[i].mg, 0), absMin: di * 1440 + t });
      }
    });
    return entries;
  }

  function caffeineResidualAtAbs(days, refAbsMin, halfLifeH) {
    var raw = residualFromEntries(collectCaffeineEntries(days), refAbsMin, halfLifeH);
    return { mg: rInt(raw), raw: round2(raw) };
  }

  /* 특정 날짜·시각(refIso, refHm)에 남은 카페인 */
  function caffeineResidualAt(days, refIso, refHm, halfLifeH) {
    var abs = toAbsMin(refIso, refHm);
    if (abs === null) return { mg: 0, raw: 0 };
    return caffeineResidualAtAbs(days, abs, halfLifeH);
  }

  /* '다음 취침 목표 시각'의 잔여량. 오늘 취침 목표 시각이 이미 지났으면 내일 목표 시각 기준. */
  function caffeineResidualAtBedtime(days, todayIso, nowHm, bedtimeHm, halfLifeH) {
    var bed = parseHM(bedtimeHm);
    if (bed === null) bed = parseHM(BEDTIME_DEFAULT);
    var di = dayIndex(todayIso);
    var nowAbs = toAbsMin(todayIso, nowHm);
    if (di === null) return { mg: 0, raw: 0, isTomorrow: false, refIso: todayIso || '', refHm: fmtHM(bed) };
    if (nowAbs === null) nowAbs = di * 1440 + bed;
    var ref = di * 1440 + bed;
    var isTomorrow = false;
    if (ref <= nowAbs) { ref += 1440; isTomorrow = true; }
    var res = caffeineResidualAtAbs(days, ref, halfLifeH);
    return {
      mg: res.mg, raw: res.raw, isTomorrow: isTomorrow,
      refIso: addDays(todayIso, isTomorrow ? 1 : 0), refHm: fmtHM(bed)
    };
  }

  /* 마지막으로 커피 한 잔(doseMg)을 마셔도 취침 목표 시각에 thresholdMg 이하로 남는 시각 */
  function caffeineCutoff(bedtimeHm, doseMg, thresholdMg, halfLifeH) {
    var bed = parseHM(bedtimeHm);
    if (bed === null) bed = parseHM(BEDTIME_DEFAULT);
    var dose = toNum(doseMg, CAFFEINE_CUTOFF_DOSE_MG);
    var thr = toNum(thresholdMg, CAFFEINE_THRESHOLD_MG);
    var h = toNum(halfLifeH, CAFFEINE_HALF_LIFE_H);
    if (!(h > 0)) h = CAFFEINE_HALF_LIFE_H;
    var needMin = 0;
    if (dose > thr && thr > 0) {
      needMin = Math.ceil(h * 60 * (Math.log(dose / thr) / Math.LN2));
    }
    var cutoffAbs = bed - needMin;
    var cutoffMin = ((cutoffAbs % 1440) + 1440) % 1440;
    return {
      cutoffMin: cutoffMin,
      hm: fmtHM(cutoffMin),
      minutesBefore: needMin,
      prevDay: cutoffAbs < 0,
      doseMg: dose,
      thresholdMg: thr
    };
  }

  /* ── 4. 하루 정리 ─────────────────────────────────────────── */
  function normalizeDay(day) {
    var d = (day && typeof day === 'object') ? day : {};
    return {
      water: normalizeWater(d.water),
      sleep: normalizeSleep(d.sleep),
      caffeine: normalizeCaffeine(d.caffeine),
      memo: typeof d.memo === 'string' ? d.memo.slice(0, 120) : ''
    };
  }

  function dayTotals(day) {
    var d = normalizeDay(day);
    var waterMl = waterTotal(d.water);
    var sleepMin = d.sleep ? sleepMinutes(d.sleep.bed, d.sleep.wake) : null;
    var hasSleepInput = !!(d.sleep && (d.sleep.bed || d.sleep.wake || d.sleep.quality));
    var hasSleep = sleepMin !== null && sleepMin > 0;
    var caffeineMg = caffeineDayTotal(d.caffeine);
    var hasCaffeine = d.caffeine.length > 0;
    var memoOn = !!(d.memo && d.memo.trim());
    return {
      waterMl: waterMl,
      waterCount: d.water.length,
      sleepMin: sleepMin,
      sleepQuality: d.sleep ? d.sleep.quality : 0,
      hasSleep: hasSleep,
      hasSleepInput: hasSleepInput,
      caffeineMg: caffeineMg,
      caffeineCount: d.caffeine.length,
      hasCaffeine: hasCaffeine,
      hasWater: waterMl > 0,
      hasMemo: memoOn,
      isEmpty: waterMl === 0 && !hasSleepInput && !hasCaffeine && !memoOn
    };
  }

  /* endIso까지(포함) 가장 최근 수면 기록 */
  function latestSleep(days, endIso) {
    if (!days || typeof days !== 'object' || dayIndex(endIso) === null) return null;
    var iso = endIso;
    for (var i = 0; i < 3660; i++) {
      var d = days[iso];
      var sl = d && d.sleep;
      if (sl) {
        var min = sleepMinutes(sl.bed, sl.wake);
        if (min !== null && min > 0) {
          return { iso: iso, minutes: min, quality: rInt(toNum(sl.quality, 0)), bed: sl.bed, wake: sl.wake };
        }
      }
      iso = addDays(iso, -1);
    }
    return null;
  }

  /* ── 5. 추세 ──────────────────────────────────────────────── */
  function waterSeries(days, endIso, n, goalMl) {
    var out = [];
    var count = Math.max(1, rInt(toNum(n, 7)));
    for (var i = count - 1; i >= 0; i--) {
      var iso = addDays(endIso, -i);
      var day = days && days[iso];
      var ml = day ? waterTotal(day.water) : 0;
      out.push({ iso: iso, ml: ml, pct: waterPct(ml, goalMl) });
    }
    return out;
  }

  function sleepSeries(days, endIso, n) {
    var out = [];
    var count = Math.max(1, rInt(toNum(n, 7)));
    for (var i = count - 1; i >= 0; i--) {
      var iso = addDays(endIso, -i);
      var day = days && days[iso];
      var min = null;
      if (day && day.sleep) {
        var m = sleepMinutes(day.sleep.bed, day.sleep.wake);
        if (m !== null && m > 0) min = m;
      }
      out.push({ iso: iso, min: min, quality: day && day.sleep ? rInt(toNum(day.sleep.quality, 0)) : 0 });
    }
    return out;
  }

  /* 최근 7일(오늘 포함) 통계 */
  function weekStats(days, endIso, goalMl, sleepGoalMin) {
    var ws = waterSeries(days, endIso, 7, goalMl);
    var ss = sleepSeries(days, endIso, 7);
    var wSum = 0, wDays = 0, wHit = 0;
    for (var i = 0; i < ws.length; i++) {
      if (ws[i].ml > 0) { wSum += ws[i].ml; wDays++; }
      if (goalMl > 0 && ws[i].ml >= goalMl) wHit++;
    }
    var sSum = 0, sDays = 0;
    for (var j = 0; j < ss.length; j++) {
      if (ss[j].min !== null) { sSum += ss[j].min; sDays++; }
    }
    return {
      waterAvgMl: wDays ? rInt(wSum / wDays) : null,
      waterDays: wDays,
      waterHitDays: wHit,
      sleepAvgMin: sDays ? rInt(sSum / sDays) : null,
      sleepDays: sDays,
      sleepGoalMin: rInt(toNum(sleepGoalMin, SLEEP_GOAL_DEFAULT_MIN))
    };
  }

  /* ── 6. 상태 정리 · 백업 ──────────────────────────────────── */
  function defaultProfile() {
    return { weightKg: DEFAULT_WEIGHT_KG, waterGoalMode: 'auto', waterGoalMl: null, sleepGoalMin: SLEEP_GOAL_DEFAULT_MIN, bedtimeTarget: BEDTIME_DEFAULT };
  }
  function defaultState() {
    return { v: 1, profile: defaultProfile(), days: {} };
  }

  function sanitizeProfile(p) {
    var src = (p && typeof p === 'object') ? p : {};
    var mode = src.waterGoalMode === 'manual' ? 'manual' : 'auto';
    var gm = toNum(src.waterGoalMl, 0);
    var bt = parseHM(src.bedtimeTarget);
    var sg = toNum(src.sleepGoalMin, SLEEP_GOAL_DEFAULT_MIN);
    return {
      weightKg: clamp(round1(toNum(src.weightKg, DEFAULT_WEIGHT_KG)), 20, 300),
      waterGoalMode: mode,
      waterGoalMl: mode === 'manual' && gm > 0 ? clamp(rInt(gm), WATER_GOAL_MIN, WATER_GOAL_MAX) : null,
      sleepGoalMin: clamp(sg > 0 ? rInt(sg) : SLEEP_GOAL_DEFAULT_MIN, SLEEP_GOAL_MIN, SLEEP_GOAL_MAX),
      bedtimeTarget: bt === null ? BEDTIME_DEFAULT : fmtHM(bt)
    };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var out = defaultState();
    out.profile = sanitizeProfile(src.profile);
    var days = (src.days && typeof src.days === 'object') ? src.days : {};
    Object.keys(days).forEach(function (iso) {
      if (dayIndex(iso) === null) return;
      var nd = normalizeDay(days[iso]);
      if (nd.water.length || nd.sleep || nd.caffeine.length || nd.memo.trim()) out.days[iso] = nd;
    });
    return out;
  }

  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: 'water-sleep', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = obj.app === 'water-sleep' ? obj.data : (obj.profile || obj.days ? obj : null);
    if (!payload || typeof payload !== 'object') return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  /* ── 표시 도우미 ──────────────────────────────────────────── */
  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtDuration(min) {
    if (min === null || min === undefined || min === '') return '—';
    var v = Math.round(Number(min));
    if (!isFinite(v) || v < 0) return '—';
    var h = Math.floor(v / 60), m = v % 60;
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }

  var api = {
    DATA_DATE: DATA_DATE,
    WATER_ML_PER_KG: WATER_ML_PER_KG,
    WATER_GOAL_MIN: WATER_GOAL_MIN,
    WATER_GOAL_MAX: WATER_GOAL_MAX,
    DEFAULT_WEIGHT_KG: DEFAULT_WEIGHT_KG,
    SLEEP_GOAL_DEFAULT_MIN: SLEEP_GOAL_DEFAULT_MIN,
    SLEEP_GOAL_MIN: SLEEP_GOAL_MIN,
    SLEEP_GOAL_MAX: SLEEP_GOAL_MAX,
    CAFFEINE_HALF_LIFE_H: CAFFEINE_HALF_LIFE_H,
    CAFFEINE_THRESHOLD_MG: CAFFEINE_THRESHOLD_MG,
    CAFFEINE_CUTOFF_DOSE_MG: CAFFEINE_CUTOFF_DOSE_MG,
    BEDTIME_DEFAULT: BEDTIME_DEFAULT,

    toNum: toNum, clamp: clamp, round1: round1, round2: round2, rInt: rInt,
    parseHM: parseHM, fmtHM: fmtHM,
    toIso: toIso, parseIso: parseIso, addDays: addDays, dayIndex: dayIndex, toAbsMin: toAbsMin,

    waterGoal: waterGoal, waterPct: waterPct,
    normalizeWater: normalizeWater, waterTotal: waterTotal, removeWater: removeWater,

    sleepMinutes: sleepMinutes, sleepDebt: sleepDebt, normalizeSleep: normalizeSleep,

    normalizeCaffeine: normalizeCaffeine, caffeineDayTotal: caffeineDayTotal,
    residualFromEntries: residualFromEntries, collectCaffeineEntries: collectCaffeineEntries,
    caffeineResidualAtAbs: caffeineResidualAtAbs, caffeineResidualAt: caffeineResidualAt,
    caffeineResidualAtBedtime: caffeineResidualAtBedtime, caffeineCutoff: caffeineCutoff,

    normalizeDay: normalizeDay, dayTotals: dayTotals, latestSleep: latestSleep,

    waterSeries: waterSeries, sleepSeries: sleepSeries, weekStats: weekStats,

    defaultProfile: defaultProfile, defaultState: defaultState,
    sanitizeProfile: sanitizeProfile, sanitizeState: sanitizeState,
    toBackup: toBackup, parseBackup: parseBackup,

    fmtNum: fmtNum, fmtDuration: fmtDuration
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WaterSleepCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
