/*!
 * calc.js — 주유·연비·유지비 계산기 (100호 /car-fuel/)
 *   1) tripCalc(input): 편도/왕복 주유비·통행료·필요 연료량·km당 비용·100km당 연료비·N빵
 *   2) calcLog(records, unit): 풀투풀 실연비·km당 비용·누적/월간 주유비·추세 시계열
 *   3) calcCare(input): 소모품 다음 교체 km·날짜·D-Day·상태·사용률
 *   4) validateRecord(records, cand, excludeId): 주유 기록 입력 검증(주행거리 중복 금지)
 *   5) 상태·백업: sanitizeTrip / sanitizeLog / sanitizeCare / defaultState / sampleState
 *      / toBackup / parseBackup
 *   6) 날짜 도우미: validDateStr / addMonths(월말 보정) / diffDays
 * 2026-12-30 기준 — 유가·충전요금·소모품 주기 기본값은 아래 RULES 에서 한 곳으로 관리.
 *
 * 계산 규칙 (모두 원 단위 정수 — 반올림 위치를 아래에 명시)
 *  · 주행거리(선택 모드) = 편도 거리 (왕복이면 ×2)
 *  · 필요 연료량 = 주행거리 ÷ 연비 (km/L, 전기는 km/kWh) — 표시는 소수 둘째 자리 반올림
 *  · 연료비 = Math.round(주행거리 ÷ 연비 × 단가)  (원 단위 반올림)
 *  · 통행료(선택 모드) = 편도 통행료 (왕복이면 ×2)
 *  · 총 주유비 = 연료비 + 통행료(선택 모드)
 *  · km당 비용 = 총 주유비 ÷ 주행거리, 100km당 연료비 = 단가 ÷ 연비 × 100
 *  · N빵(동승자와 나누기) = 총 주유비 ÷ 인원수(본인 포함)
 *     1인당(동승자·운전자 기본 몫) = floor(총액 ÷ 인원수)
 *     나머지 = 총액 − 1인당 × 인원수 → 운전자(대표 1명)가 부담
 *     운전자 부담 = 1인당 + 나머지  (합계 = 총액, 원 단위 정확)
 *  · 풀투풀 실연비(구간 i, i≥1) = (이번 누적주행거리 − 직전 누적주행거리) ÷ (이번 주유 금액 ÷ 이번 단가)
 *  · 구간 km당 비용 = 이번 주유 금액 ÷ 구간 주행거리
 *  · 평균 실연비 = Σ(유효 구간 거리) ÷ Σ(유효 구간 주유량), 평균 km당 비용 = Σ(유효 구간 금액) ÷ Σ(유효 구간 거리)
 *  · 월간 주유비 = 그 달(date의 YYYY-MM) 기록의 주유 금액 합계 (첫 기록 포함)
 *  · 다음 교체 km = 마지막 교체 km + 권장 주기 km (주기 km 0이면 km 기준 없음)
 *  · 다음 교체일 = 마지막 교체일 + 권장 주기 개월 (월말은 대상 달 마지막 날로 보정)
 *  · D-Day = 다음 교체일 − 오늘 (일 단위, UTC 날짜 기준). 0이면 D-Day, 음수는 D+n(초과)
 *  · 상태: 급함 = kmLeft ≤ 0 또는 daysLeft ≤ 0 / 임박 = kmLeft ≤ 1,000 또는 daysLeft ≤ 30 / 여유 / 미입력
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-30',
    maxDistance: 5000,        // 편도 거리 상한(km)
    maxEfficiency: 50,        // 연비·전비 상한(km/L, km/kWh)
    maxPrice: 100000,         // 유종 단가 상한(원/L, 원/kWh)
    maxToll: 1000000,         // 편도 통행료 상한(원)
    maxRiders: 10,            // N빵 인원 상한(본인 포함)
    minRiders: 2,
    maxOdo: 2000000,          // 누적 주행거리 상한(km)
    maxAmount: 10000000,      // 주유 금액 상한(원)
    maxRecordPrice: 100000,   // 주유 단가 상한(원/L)
    maxIntervalKm: 500000,    // 소모품 주기 km 상한
    maxIntervalMonths: 240,   // 소모품 주기 개월 상한
    soonKm: 1000,             // 임박 기준(남은 km)
    soonDays: 30,             // 임박 기준(남은 일)
    fuelOrder: ['gasoline', 'diesel', 'lpg', 'ev'],
    /* 유종별 기본 단가 — 2026-12-30 확인 (사용자가 화면에서 직접 수정) */
    fuels: {
      gasoline: { key: 'gasoline', label: '휘발유', volUnit: 'L', effUnit: 'km/L', price: 1804, eff: 12, note: '오피넷 전국 평균 1,803.83원/L (2026-12-30)' },
      diesel: { key: 'diesel', label: '경유', volUnit: 'L', effUnit: 'km/L', price: 1796, eff: 14, note: '오피넷 전국 평균 1,795.95원/L (2026-12-30)' },
      lpg: { key: 'lpg', label: 'LPG', volUnit: 'L', effUnit: 'km/L', price: 1178, eff: 10, note: '오피넷 전국 평균 LPG 1,177.94원/L (2026-12-30)' },
      ev: { key: 'ev', label: '전기', volUnit: 'kWh', effUnit: 'km/kWh', price: 348, eff: 5.2, note: '기후에너지환경부 공공 급속(100~200kW) 348.4원/kWh (2026-08-01 시행) · 완속 295.0원' }
    },
    /* 소모품 카탈로그 — 2026-12-30 확인 (자동차365 일반 기준·현대차 매뉴얼 통상 조건, 제조사 설명서 우선) */
    careItems: [
      { key: 'engineOil', name: '엔진오일 · 오일필터', emoji: '🛢️', intervalKm: 10000, intervalMonths: 12, hint: '합성유 기준 10,000km 또는 12개월. 자동차365 일반 기준은 5,000~10,000km이고 터보·가혹 조건은 더 짧습니다. 내 차 설명서가 우선입니다.' },
      { key: 'cabinFilter', name: '에어컨(캐빈) 필터', emoji: '🌬️', intervalKm: 15000, intervalMonths: 12, hint: '현대차 매뉴얼 통상 조건 15,000km 또는 12개월(자동차365 일반 기준 10,000km). 미세먼지 심한 계절엔 6개월 안팎으로 당겨도 됩니다.' },
      { key: 'wiper', name: '와이퍼 블레이드', emoji: '🌧️', intervalKm: 0, intervalMonths: 12, hint: '고무 제품이라 주행거리보다 시간이 기준 — 6~12개월마다 교체를 권장합니다(장마 전 바꾸면 좋음).' },
      { key: 'tireRotation', name: '타이어 위치교환', emoji: '🛞', intervalKm: 10000, intervalMonths: 12, hint: '매 10,000km 또는 12개월마다 교환(현대차 매뉴얼·자동차365 10,000km). 편마모가 보이면 얼라인먼트도 점검하세요.' },
      { key: 'brakePad', name: '브레이크 패드', emoji: '🛑', intervalKm: 40000, intervalMonths: 0, hint: '자동차365 일반 기준 40,000km. 소리를 내거나 두께 3mm 이하면 즉시 점검 — 상태에 따라 수시 점검입니다.' },
      { key: 'battery', name: '배터리', emoji: '🔋', intervalKm: 0, intervalMonths: 36, hint: '자동차365 2~3년(36개월) 안내. 시동이 약해지거나 상태 점검에서 교체 권고가 나오면 앞당기세요.' }
    ]
  };

  /* ── 숫자 도우미 ─────────────────────────────────────────── */
  function toInt(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0;
    var s = String(v).replace(/,/g, '').replace(/[^0-9.-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? Math.round(n) : 0;
  }
  function toNum(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function nonNegInt(v) {
    var n = toInt(v);
    if (n < 0 || !isFinite(n)) return 0;
    if (n > 1e15) n = 1e15;
    return n;
  }
  function nonNegNum(v) {
    var n = toNum(v);
    if (!(n >= 0) || !isFinite(n)) return 0;
    return n;
  }
  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  function roundTo(n, d) {
    var p = Math.pow(10, d);
    return Math.round(n * p) / p;
  }
  function fuelOf(v) { return RULES.fuels[v] || RULES.fuels.gasoline; }
  function digits(v, maxLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s;
  }
  function decDigits(v, intLen, fracLen) {
    var s = String(v == null ? '' : v).replace(/[^0-9.]/g, '');
    var dot = s.indexOf('.');
    var head = (dot < 0 ? s : s.slice(0, dot)).replace(/^0+(?=\d)/, '');
    var frac = dot < 0 ? '' : s.slice(dot + 1).replace(/\./g, '');
    if (intLen && head.length > intLen) head = head.slice(0, intLen);
    if (fracLen != null && frac.length > fracLen) frac = frac.slice(0, fracLen);
    if (dot < 0) return head;
    return (head || '0') + '.' + frac;
  }

  /* ── 날짜 도우미 ─────────────────────────────────────────── */
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0); }
  function daysInMonth(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function validDateStr(s) {
    if (typeof s !== 'string') return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return false;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1) return false;
    return d <= daysInMonth(y, mo);
  }
  function addMonths(dateStr, n) {
    if (!validDateStr(dateStr)) return null;
    n = Math.round(Number(n) || 0);
    var parts = dateStr.split('-');
    var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
    var idx = (m - 1) + n;
    var ny = y + Math.floor(idx / 12);
    var nm = ((idx % 12) + 12) % 12 + 1;
    var nd = Math.min(d, daysInMonth(ny, nm));
    return ny + '-' + pad2(nm) + '-' + pad2(nd);
  }
  function dateToUtcMs(dateStr) {
    var p = dateStr.split('-');
    return Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }
  function diffDays(fromStr, toStr) {
    if (!validDateStr(fromStr) || !validDateStr(toStr)) return null;
    return Math.round((dateToUtcMs(toStr) - dateToUtcMs(fromStr)) / 86400000);
  }

  /* ── 1. 주유비 계산 (편도/왕복 · 유종 · 통행료 · N빵) ───────── */
  function tripCalc(input) {
    var o = input || {};
    var errors = [], warnings = [], notes = [];
    var fuel = fuelOf(o.fuel);
    var isEv = fuel.key === 'ev';
    var roundTrip = o.roundTrip === undefined ? true : !!o.roundTrip;
    var split = !!o.split;

    var distanceIn = nonNegNum(o.distance);
    var efficiencyIn = nonNegNum(o.efficiency);
    var priceIn = nonNegInt(o.price);
    var tollIn = nonNegInt(o.toll);
    var ridersIn = nonNegInt(o.riders);

    var requiredBlank = isBlank(o.distance) || isBlank(o.efficiency) || isBlank(o.price);

    var distance = Math.min(roundTo(distanceIn, 2), RULES.maxDistance);
    var efficiency = Math.min(roundTo(efficiencyIn, 2), RULES.maxEfficiency);
    var price = Math.min(priceIn, RULES.maxPrice);
    var tollOne = Math.min(tollIn, RULES.maxToll);
    var riders = Math.min(ridersIn, RULES.maxRiders);
    if (split && isBlank(o.riders)) riders = RULES.minRiders;

    var res = {
      ok: false, empty: requiredBlank, errors: errors, warnings: warnings, notes: notes,
      fuel: fuel.key, fuelLabel: fuel.label, isEv: isEv, volUnit: fuel.volUnit, effUnit: fuel.effUnit,
      roundTrip: roundTrip, split: split, riders: riders,
      distance: distance, efficiency: efficiency, price: price, tollOne: tollOne,
      km: 0, fuelQty: 0, fuelCost: 0, tollTotal: 0, total: 0,
      fuelQtyOne: 0, fuelQtyRound: 0, fuelCostOne: 0, fuelCostRound: 0,
      tollOneTotal: 0, tollRoundTotal: 0, totalOne: 0, totalRound: 0,
      costPerKm: 0, fuelPerKm: 0, per100km: 0, per100kmTotal: 0,
      perPerson: 0, remainder: 0, driverShare: 0, passengerShare: 0
    };
    if (requiredBlank) return res;

    if (!(distance > 0)) errors.push('거리를 0보다 큰 값으로 입력하세요.');
    if (!(efficiency > 0)) errors.push('연비를 0보다 큰 값으로 입력하세요.');
    if (!(price > 0)) errors.push('유종 단가를 1원 이상 입력하세요.');
    if (split && !isBlank(o.riders) && ridersIn < RULES.minRiders) {
      errors.push('N빵 인원수는 본인 포함 2명 이상이어야 합니다.');
    }
    if (errors.length) return res;

    if (distanceIn > RULES.maxDistance) warnings.push('거리는 최대 ' + fmtInt(RULES.maxDistance) + 'km(편도)로 계산했습니다.');
    if (efficiencyIn > RULES.maxEfficiency) warnings.push('연비는 최대 ' + RULES.maxEfficiency + fuel.effUnit + '로 계산했습니다.');
    if (priceIn > RULES.maxPrice) warnings.push('단가는 최대 ' + fmtInt(RULES.maxPrice) + '원으로 계산했습니다.');
    if (tollIn > RULES.maxToll) warnings.push('통행료는 최대 ' + fmtInt(RULES.maxToll) + '원으로 계산했습니다.');
    if (ridersIn > RULES.maxRiders) warnings.push('N빵 인원수는 최대 ' + RULES.maxRiders + '명으로 계산했습니다.');

    var fuelQtyOne = distance / efficiency;
    var fuelQtyRound = (distance * 2) / efficiency;
    var fuelCostOne = Math.round(fuelQtyOne * price);
    var fuelCostRound = Math.round(fuelQtyRound * price);
    var tollOneTotal = tollOne;
    var tollRoundTotal = tollOne * 2;
    var totalOne = fuelCostOne + tollOneTotal;
    var totalRound = fuelCostRound + tollRoundTotal;

    var km = roundTrip ? distance * 2 : distance;
    var fuelQty = roundTrip ? fuelQtyRound : fuelQtyOne;
    var fuelCost = roundTrip ? fuelCostRound : fuelCostOne;
    var tollTotal = roundTrip ? tollRoundTotal : tollOneTotal;
    var total = fuelCost + tollTotal;

    var per100km = (price / efficiency) * 100;
    var costPerKm = total / km;
    var fuelPerKm = fuelCost / km;
    var per100kmTotal = (total / km) * 100;

    var perPerson, remainder, driverShare, passengerShare;
    if (split) {
      perPerson = Math.floor(total / riders);
      remainder = total - perPerson * riders;
      driverShare = perPerson + remainder;
      passengerShare = perPerson;
    } else {
      perPerson = total; remainder = 0; driverShare = total; passengerShare = total;
    }

    res.km = km;
    res.fuelQty = fuelQty; res.fuelCost = fuelCost; res.tollTotal = tollTotal; res.total = total;
    res.fuelQtyOne = fuelQtyOne; res.fuelQtyRound = fuelQtyRound;
    res.fuelCostOne = fuelCostOne; res.fuelCostRound = fuelCostRound;
    res.tollOneTotal = tollOneTotal; res.tollRoundTotal = tollRoundTotal;
    res.totalOne = totalOne; res.totalRound = totalRound;
    res.per100km = per100km; res.costPerKm = costPerKm; res.fuelPerKm = fuelPerKm; res.per100kmTotal = per100kmTotal;
    res.perPerson = perPerson; res.remainder = remainder; res.driverShare = driverShare; res.passengerShare = passengerShare;

    if (roundTrip && tollOne > 0) notes.push('통행료는 편도 1회 ' + fmtInt(tollOne) + '원을 왕복 2배(' + fmtInt(tollRoundTotal) + '원)로 넣었습니다.');
    if (split && remainder > 0) notes.push('1인당 ' + fmtInt(perPerson) + '원으로 나누면 ' + fmtInt(remainder) + '원이 남아 운전자(대표)가 부담합니다 → 운전자 ' + fmtInt(driverShare) + '원.');
    res.ok = true;
    return res;
  }

  /* ── 2. 실연비 & 주유 기록장 (풀투풀) ───────────────────────── */
  function calcLog(recordsInput, unit) {
    var rawList = Array.isArray(recordsInput) ? recordsInput : [];
    var recs = [];
    for (var r = 0; r < rawList.length; r++) {
      var s = rawList[r] || {};
      var date = validDateStr(s.date) ? s.date : '';
      var amount = Math.min(nonNegInt(s.amount), RULES.maxAmount);
      var price = Math.min(nonNegInt(s.price), RULES.maxRecordPrice);
      var odo = Math.min(nonNegInt(s.odo), RULES.maxOdo);
      if (!date || amount <= 0 || price <= 0 || isBlank(s.odo)) continue;
      recs.push({ id: String(s.id == null ? '' : s.id), date: date, amount: amount, price: price, odo: odo });
    }
    recs.sort(function (a, b) {
      if (a.odo !== b.odo) return a.odo - b.odo;
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return 0;
    });

    var intervals = [];
    for (var i = 1; i < recs.length; i++) {
      var cur = recs[i], prev = recs[i - 1];
      var dist = cur.odo - prev.odo;
      var liters = cur.amount / cur.price;
      var valid = dist > 0 && liters > 0;
      intervals.push({
        index: i, id: cur.id, date: cur.date, odo: cur.odo, prevOdo: prev.odo,
        dist: dist, amount: cur.amount, price: cur.price, liters: liters,
        kmPerL: valid ? dist / liters : null,
        kmCost: valid ? cur.amount / dist : null,
        valid: valid
      });
    }

    var totalAmountAll = 0, totalLitersAll = 0;
    for (i = 0; i < recs.length; i++) {
      totalAmountAll += recs[i].amount;
      totalLitersAll += recs[i].amount / recs[i].price;
    }
    var totalDistance = 0, intervalAmount = 0, intervalLiters = 0;
    var best = null, worst = null;
    for (i = 0; i < intervals.length; i++) {
      if (!intervals[i].valid) continue;
      totalDistance += intervals[i].dist;
      intervalAmount += intervals[i].amount;
      intervalLiters += intervals[i].liters;
      if (!best || intervals[i].kmPerL > best.kmPerL) best = intervals[i];
      if (!worst || intervals[i].kmPerL < worst.kmPerL) worst = intervals[i];
    }
    var avgKmPerL = (totalDistance > 0 && intervalLiters > 0) ? totalDistance / intervalLiters : null;
    var avgKmCost = (totalDistance > 0 && intervalAmount > 0) ? intervalAmount / totalDistance : null;
    var avgPrice = intervalLiters > 0 ? intervalAmount / intervalLiters : null;
    var latest = intervals.length ? intervals[intervals.length - 1] : null;

    var monthMap = {};
    for (i = 0; i < recs.length; i++) {
      var mm = recs[i].date.slice(0, 7);
      if (!monthMap[mm]) monthMap[mm] = { month: mm, amount: 0, liters: 0, count: 0 };
      monthMap[mm].amount += recs[i].amount;
      monthMap[mm].liters += recs[i].amount / recs[i].price;
      monthMap[mm].count += 1;
    }
    var monthly = [];
    for (var k in monthMap) if (Object.prototype.hasOwnProperty.call(monthMap, k)) monthly.push(monthMap[k]);
    monthly.sort(function (a, b) { return a.month < b.month ? 1 : (a.month > b.month ? -1 : 0); });
    var monthlyAvg = monthly.length ? totalAmountAll / monthly.length : 0;

    return {
      ok: recs.length >= 1, empty: recs.length === 0,
      unit: unit === 'kWh' ? 'kWh' : 'L',
      count: recs.length, records: recs, intervals: intervals,
      validCount: (function () { var c = 0; for (var j = 0; j < intervals.length; j++) if (intervals[j].valid) c++; return c; })(),
      totalDistance: totalDistance, totalAmountAll: totalAmountAll, totalLitersAll: totalLitersAll,
      intervalAmount: intervalAmount, intervalLiters: intervalLiters,
      avgKmPerL: avgKmPerL, avgKmCost: avgKmCost, avgPrice: avgPrice,
      latest: latest, best: best, worst: worst,
      monthly: monthly, monthlyAvg: monthlyAvg,
      latestMonth: monthly.length ? monthly[0].month : '', latestMonthAmount: monthly.length ? monthly[0].amount : 0
    };
  }

  /* ── 3. 소모품 교체 주기 ────────────────────────────────────── */
  function defaultCareItems() {
    var out = {};
    for (var i = 0; i < RULES.careItems.length; i++) {
      var it = RULES.careItems[i];
      out[it.key] = { lastKm: '', lastDate: '', intervalKm: String(it.intervalKm), intervalMonths: String(it.intervalMonths) };
    }
    return out;
  }

  function calcCare(input) {
    var o = input || {};
    var today = validDateStr(o.today) ? o.today : '';
    var odoGiven = !isBlank(o.odo);
    var odo = Math.min(nonNegInt(o.odo), RULES.maxOdo);
    var rawItems = (o.items && typeof o.items === 'object') ? o.items : {};
    var items = [];
    var counts = { urgent: 0, soon: 0, ok: 0, none: 0 };

    for (var i = 0; i < RULES.careItems.length; i++) {
      var cat = RULES.careItems[i];
      var raw = rawItems[cat.key] && typeof rawItems[cat.key] === 'object' ? rawItems[cat.key] : {};
      var intervalKm = Math.min(nonNegInt(raw.intervalKm), RULES.maxIntervalKm);
      var intervalMonths = Math.min(nonNegInt(raw.intervalMonths), RULES.maxIntervalMonths);
      var lastKm = !isBlank(raw.lastKm) ? Math.min(nonNegInt(raw.lastKm), RULES.maxOdo) : null;
      var lastDate = validDateStr(raw.lastDate) ? raw.lastDate : null;

      var nextKm = (lastKm !== null && intervalKm > 0) ? lastKm + intervalKm : null;
      var kmLeft = (odoGiven && nextKm !== null) ? nextKm - odo : null;
      var nextDate = (lastDate !== null && intervalMonths > 0) ? addMonths(lastDate, intervalMonths) : null;
      var daysLeft = (nextDate !== null && today) ? diffDays(today, nextDate) : null;

      var kmPct = (odoGiven && lastKm !== null && intervalKm > 0) ? (odo - lastKm) / intervalKm : null;
      var datePct = null;
      if (lastDate !== null && nextDate !== null && today) {
        var span = diffDays(lastDate, nextDate);
        if (span > 0) datePct = diffDays(lastDate, today) / span;
      }
      var usagePct = null;
      if (kmPct !== null && datePct !== null) usagePct = Math.max(kmPct, datePct);
      else if (kmPct !== null) usagePct = kmPct;
      else if (datePct !== null) usagePct = datePct;

      var status;
      if (kmLeft === null && daysLeft === null) status = 'none';
      else if ((kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0)) status = 'urgent';
      else if ((kmLeft !== null && kmLeft <= RULES.soonKm) || (daysLeft !== null && daysLeft <= RULES.soonDays)) status = 'soon';
      else status = 'ok';
      counts[status]++;

      items.push({
        key: cat.key, name: cat.name, emoji: cat.emoji, hint: cat.hint,
        lastKm: lastKm, lastDate: lastDate, intervalKm: intervalKm, intervalMonths: intervalMonths,
        nextKm: nextKm, kmLeft: kmLeft, nextDate: nextDate, daysLeft: daysLeft,
        kmPct: kmPct, datePct: datePct, usagePct: usagePct, status: status
      });
    }

    var rank = { urgent: 0, soon: 1, ok: 2, none: 3 };
    var sorted = items.slice().sort(function (a, b) {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      var ad = a.daysLeft === null ? 1e9 : a.daysLeft;
      var bd = b.daysLeft === null ? 1e9 : b.daysLeft;
      if (ad !== bd) return ad - bd;
      var ak = a.kmLeft === null ? 1e9 : a.kmLeft;
      var bk = b.kmLeft === null ? 1e9 : b.kmLeft;
      return ak - bk;
    });
    var top = sorted.length && sorted[0].status !== 'none' ? sorted[0] : null;

    return { ok: true, today: today, odoGiven: odoGiven, odo: odo, items: items, counts: counts, top: top, sorted: sorted };
  }

  /* ── 4. 주유 기록 입력 검증 ─────────────────────────────────── */
  function validateRecord(records, cand, excludeId) {
    var out = { ok: false, error: '', record: null };
    var c = cand || {};
    if (!validDateStr(c.date)) { out.error = '날짜를 YYYY-MM-DD 형식으로 입력하세요.'; return out; }
    if (isBlank(c.amount) || nonNegInt(c.amount) <= 0) { out.error = '주유 금액을 1원 이상 입력하세요.'; return out; }
    if (isBlank(c.price) || nonNegInt(c.price) <= 0) { out.error = '단가(원/L)를 1원 이상 입력하세요.'; return out; }
    if (isBlank(c.odo)) { out.error = '누적 주행거리(km)를 입력하세요.'; return out; }
    var amount = nonNegInt(c.amount), price = nonNegInt(c.price), odo = nonNegInt(c.odo);
    if (amount > RULES.maxAmount) { out.error = '주유 금액은 ' + fmtInt(RULES.maxAmount) + '원 이하로 입력하세요.'; return out; }
    if (price > RULES.maxRecordPrice) { out.error = '단가는 ' + fmtInt(RULES.maxRecordPrice) + '원 이하로 입력하세요.'; return out; }
    if (odo > RULES.maxOdo) { out.error = '누적 주행거리는 ' + fmtInt(RULES.maxOdo) + 'km 이하로 입력하세요.'; return out; }

    var list = Array.isArray(records) ? records : [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i] || {};
      if (excludeId && r.id === excludeId) continue;
      if (!isBlank(r.odo) && nonNegInt(r.odo) === odo) {
        out.error = '같은 누적 주행거리(' + fmtInt(odo) + 'km) 기록이 이미 있습니다.';
        return out;
      }
    }
    out.ok = true;
    out.record = { date: c.date, amount: amount, price: price, odo: odo };
    return out;
  }

  /* ── 5. 상태·백업 ───────────────────────────────────────────── */
  function sanitizeTrip(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    return {
      fuel: RULES.fuels[s.fuel] ? s.fuel : 'gasoline',
      price: digits(s.price, 6),
      efficiency: decDigits(s.efficiency, 3, 2),
      distance: decDigits(s.distance, 4, 2),
      roundTrip: s.roundTrip === undefined ? true : !!s.roundTrip,
      toll: digits(s.toll, 7),
      split: !!s.split,
      riders: digits(s.riders, 2)
    };
  }
  function sanitizeRecord(raw, idx) {
    var s = raw && typeof raw === 'object' ? raw : {};
    return {
      id: s.id ? String(s.id).slice(0, 40) : ('r' + ((idx || 0) + 1)),
      date: validDateStr(s.date) ? String(s.date).trim() : '',
      amount: digits(s.amount, 8),
      price: digits(s.price, 6),
      odo: digits(s.odo, 7)
    };
  }
  function sanitizeLog(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var list = Array.isArray(s.records) ? s.records : [];
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var rec = sanitizeRecord(list[i], i);
      if (!rec.date || nonNegInt(rec.amount) <= 0 || nonNegInt(rec.price) <= 0 || isBlank(rec.odo)) continue;
      if (nonNegInt(rec.odo) > RULES.maxOdo) rec.odo = String(RULES.maxOdo);
      while (seen[rec.id]) rec.id = rec.id + '_' + i;
      seen[rec.id] = true;
      out.push(rec);
    }
    out.sort(function (a, b) {
      var d = nonNegInt(a.odo) - nonNegInt(b.odo);
      if (d !== 0) return d;
      return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
    });
    return { unit: s.unit === 'kWh' ? 'kWh' : 'L', records: out };
  }
  function sanitizeCare(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var itemsIn = (s.items && typeof s.items === 'object') ? s.items : {};
    var items = {};
    for (var i = 0; i < RULES.careItems.length; i++) {
      var cat = RULES.careItems[i];
      var r = itemsIn[cat.key] && typeof itemsIn[cat.key] === 'object' ? itemsIn[cat.key] : {};
      items[cat.key] = {
        lastKm: digits(r.lastKm, 7),
        lastDate: validDateStr(r.lastDate) ? r.lastDate : '',
        /* 값이 아예 없으면(마이그레이션·빈 상태) 기본 주기, 빈 문자열이면 '기준 없음(0)'으로 둡니다 */
        intervalKm: (r.intervalKm === undefined || r.intervalKm === null) ? String(cat.intervalKm) : digits(r.intervalKm, 6),
        intervalMonths: (r.intervalMonths === undefined || r.intervalMonths === null) ? String(cat.intervalMonths) : digits(r.intervalMonths, 3)
      };
    }
    return { odo: digits(s.odo, 7), items: items };
  }

  function defaultState() {
    return {
      v: 1,
      trip: sanitizeTrip({
        fuel: 'gasoline', price: String(RULES.fuels.gasoline.price), efficiency: '12', distance: '25',
        roundTrip: true, toll: '0', split: false, riders: '4'
      }),
      log: { unit: 'L', records: [] },
      care: sanitizeCare({ odo: '', items: {} }),
      savedAt: 0
    };
  }
  function sampleState() {
    var items = defaultCareItems();
    items.engineOil.lastKm = '36000'; items.engineOil.lastDate = '2026-04-10';
    items.cabinFilter.lastKm = '31000'; items.cabinFilter.lastDate = '2025-12-05';
    items.wiper.lastDate = '2026-01-04';
    items.tireRotation.lastKm = '33500'; items.tireRotation.lastDate = '2026-07-15';
    items.brakePad.lastKm = '20000'; items.brakePad.lastDate = '2025-06-01';
    items.battery.lastDate = '2024-03-15';
    return {
      v: 1,
      trip: sanitizeTrip({
        fuel: 'gasoline', price: '1804', efficiency: '13.5', distance: '30',
        roundTrip: true, toll: '1600', split: true, riders: '4'
      }),
      log: sanitizeLog({ unit: 'L', records: [
        { id: 's1', date: '2026-10-12', amount: '62000', price: '1790', odo: '41200' },
        { id: 's2', date: '2026-10-28', amount: '58500', price: '1800', odo: '41640' },
        { id: 's3', date: '2026-11-15', amount: '65000', price: '1812', odo: '42120' },
        { id: 's4', date: '2026-12-02', amount: '63000', price: '1808', odo: '42590' },
        { id: 's5', date: '2026-12-20', amount: '60000', price: '1804', odo: '43020' }
      ] }),
      care: sanitizeCare({ odo: '43020', items: items }),
      savedAt: 0
    };
  }
  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return {
      app: 'car-fuel', v: 1,
      trip: sanitizeTrip(st.trip), log: sanitizeLog(st.log), care: sanitizeCare(st.care),
      savedAt: st.savedAt || 0
    };
  }
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'car-fuel') {
      return { ok: false, error: '이 앱(car-fuel)의 백업 파일이 아닙니다.' };
    }
    return {
      ok: true,
      data: { v: 1, trip: sanitizeTrip(data.trip), log: sanitizeLog(data.log), care: sanitizeCare(data.care), savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0 }
    };
  }

  /* ── 표시 도우미 ─────────────────────────────────────────── */
  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    v = Math.abs(v);
    var s = String(v);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s[i];
    }
    return (neg ? '-' : '') + out;
  }
  function fmtKrw(n) { return fmtInt(n) + '원'; }
  function fmtSignedKrw(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + fmtInt(v) + '원';
  }
  function fmtNum(v, d) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var fixed = n.toFixed(d === undefined ? 1 : d);
    if (fixed.indexOf('.') >= 0) fixed = fixed.replace(/0+$/, '').replace(/\.$/, '');
    var parts = fixed.split('.');
    return fmtInt(parts[0]) + (parts.length > 1 ? '.' + parts[1] : '');
  }

  var api = {
    RULES: RULES, FUELS: RULES.fuels,
    toInt: toInt, toNum: toNum, nonNegInt: nonNegInt, nonNegNum: nonNegNum, clamp: clamp, roundTo: roundTo,
    digits: digits, decDigits: decDigits, fuelOf: fuelOf,
    validDateStr: validDateStr, isLeap: isLeap, daysInMonth: daysInMonth, addMonths: addMonths, diffDays: diffDays,
    tripCalc: tripCalc, calcLog: calcLog, calcCare: calcCare, validateRecord: validateRecord,
    defaultCareItems: defaultCareItems,
    sanitizeTrip: sanitizeTrip, sanitizeRecord: sanitizeRecord, sanitizeLog: sanitizeLog, sanitizeCare: sanitizeCare,
    defaultState: defaultState, sampleState: sampleState, toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CarFuel = api;
})(typeof window !== 'undefined' ? window : globalThis);
