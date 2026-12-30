/*!
 * calc.js — 가전 평수·월 전기료 계산기 (90호 /appliance-pyeong/)
 *   1) recommend(appliance, areaM2, opt): 적정 용량/평형 추천 (에어컨 냉방면적·공기청정기 사용면적·제습기 일일제습량)
 *   2) calcBill(usage, contract, season): 한국전력 주택용 전기요금 (누진제·기후환경요금·연료비조정·부가세·기금)
 *   3) tierBill(kwh, contract, tier): 선택한 누진 구간 단가로 계산한 월 전기료 (기본요금 제외)
 *   4) calc(state): 입력 전체를 한 번에 계산
 *   5) guideRows(appliance): 평수별 추천 가이드 표
 *   6) blankCalc / sampleState / sanitizeCalc / toBackup / parseBackup
 * 2026-12-30 기준.
 *
 * ── 단위 ──────────────────────────────────────────────────────────────
 *  · 1평 = 400/121 ㎡ = 3.3057851239…㎡ (정확값). 1㎡ = 121/400 평 = 0.3025평
 *  · 월 사용량(kWh) = 소비전력(W) ÷ 1000 × 인버터 부하율(÷100) × 하루 사용시간 × 월 가동일수
 *
 * ── 적정 용량 (모두 시중 모델 표기 기준) ────────────────────────────────
 *  · 에어컨: 냉방면적(㎡) 기준. 벽걸이 18.7(5.7평)·23.1·26.4·29.8·33.1㎡ /
 *            스탠드 49.6(15평)·52.9·56.1·58.5(18평)·65.9(20평)·72.6·76.0·82.6㎡(25평).
 *            예: LG 휘센 SQ06GZ1WCN 냉방면적 18.7㎡, FQ18GV3EL2 58.5㎡, FQ20GW2HA1 65.9㎡.
 *    필요 냉방면적 = 실사용 면적 × (1 + 보정 합계)
 *      서향·탑층·큰 창 +10% / 주방 연결 +10% / 천고 2.6m 이상 +10%
 *    선택: ≤33.1㎡ 벽걸이, ≤82.6㎡ 스탠드, >82.6㎡ 또는 '침실도 따로 냉방' → 투인원
 *      투인원: 침실 벽걸이 = max(18.7㎡, 면적×20%) (또는 초과분), 나머지 = 거실 스탠드
 *  · 공기청정기: CA 인증 '사용면적'(표시) 기준 등급 사다리
 *      21.5·33·44·50·62·66·75·86·100·114·130·150㎡ (예: LG AS186HWWA 62㎡, AS305DWWL 100㎡)
 *    필요 사용면적 = 실사용 면적 × (1 + 보정 합계)
 *      반려동물 +20% / 요리·오픈 주방 +15% / 새집·리모델링 +20% / 흡연 +20%
 *    여유 추천 = 필요 면적 × 1.3 (한국소비자원·LG 안내 '거실 면적의 1.3배' 기준)
 *  · 제습기: 일일제습량(L/일, 20℃·60% 시험 기준) 기준 등급 [10,12,14,16,18,20,22]L
 *    기본 필요량(L/일) = 0.5 × 실사용 평수 + 5.0
 *      보정: 장마철·고습도 +15% / 실내 빨래 건조 +20% / 지하·반지하 +20%
 *    (위닉스 뽀송 16L = 제습전용면적 70.7㎡(21평) → 21평 × 0.5 + 5 = 15.5L → 16L와 일치)
 *
 * ── 전기요금 (한국전력 주택용, 2026-12-30 확인) ──────────────────────────
 *  · 기본요금·전력량요금: 2023-11-09 시행 한전 전기요금표 (2026년 4분기·2027년 1분기 동결)
 *      저압 기본 910/1,600/7,300원, 전력량 120.0/214.6/307.3원/kWh, 슈퍼유저 736.2
 *      고압 기본 730/1,260/6,060원, 전력량 105.0/174.0/242.3원/kWh, 슈퍼유저 593.3
 *  · 기후환경요금 9.0원/kWh, 연료비조정단가 +5.0원/kWh
 *      (한전 2026-12-21 발표: 2027년 1~3월분도 +5.0원 — 19분기 연속 상한)
 *  · 부가가치세 10%, 전력산업기반기금 2.7%
 *  · 누진 구간: 일반 200/400kWh, 여름(7·8월) 300/450kWh. 슈퍼유저(1,000kWh 초과)는 여름·겨울에 적용
 *  · 끝수: 기본·전력량요금 원 미만 버림, 부가세 사사오입, 기금·청구액 10원 미만 버림
 *  · 검증: 300kWh(저압·일반) = 57,760원, 400kWh = 83,530원 (한전 요금표 기준 기사 계산과 일치)
 *
 * 참고용 추정 모델입니다. 실제 청구서·모델 사양은 한전 고지서와 제조사 표시를 확인하세요.
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2026-12-30',
    PYEONG_M2: 400 / 121,      // 1평 = 3.3057851239…㎡
    maxAreaM2: 1000,           // 1,000㎡ ≈ 302.5평
    maxWatt: 50000,            // 50kW
    maxHours: 24,
    maxDays: 31,
    maxBaseUsage: 5000,        // kWh
    minBedroomM2: 49.6,        // 투인원 최소 권장(15평)
    loadOptions: [40, 50, 60, 100],
    saveRates: [20, 30, 40, 50],
    seasons: ['summer', 'winter', 'springfall']
  };

  /* ── 가전별 정의 ─────────────────────────────────────────────── */
  var APPLIANCES = {
    aircon: {
      key: 'aircon', label: '에어컨', emoji: '❄️', unitName: '냉방면적', needUnit: 'm2',
      options: [
        { key: 'west', label: '서향·탑층·큰 창', pct: 10 },
        { key: 'kitchen', label: '주방 연결(오픈 주방)', pct: 10 },
        { key: 'high', label: '천고 2.6m 이상', pct: 10 }
      ],
      bedroomKey: 'bedroom',
      wall: [
        { label: '5.7평형', m2: 18.7 },
        { label: '7평형', m2: 23.1 },
        { label: '8평형', m2: 26.4 },
        { label: '9평형', m2: 29.8 },
        { label: '10평형', m2: 33.1 }
      ],
      stand: [
        { label: '15평형', m2: 49.6 },
        { label: '16평형', m2: 52.9 },
        { label: '17평형', m2: 56.1 },
        { label: '18평형', m2: 58.5 },
        { label: '20평형', m2: 65.9 },
        { label: '22평형', m2: 72.6 },
        { label: '23평형', m2: 76.0 },
        { label: '25평형', m2: 82.6 }
      ]
    },
    purifier: {
      key: 'purifier', label: '공기청정기', emoji: '💨', unitName: '사용면적', needUnit: 'm2',
      options: [
        { key: 'pet', label: '반려동물', pct: 20 },
        { key: 'cook', label: '요리·오픈 주방', pct: 15 },
        { key: 'newhome', label: '새집·리모델링', pct: 20 },
        { key: 'smoke', label: '흡연', pct: 20 }
      ],
      classes: [
        { m2: 21.5 }, { m2: 33 }, { m2: 44 }, { m2: 50 }, { m2: 62 }, { m2: 66 },
        { m2: 75 }, { m2: 86 }, { m2: 100 }, { m2: 114 }, { m2: 130 }, { m2: 150 }
      ],
      safeFactor: 1.3
    },
    dehumidifier: {
      key: 'dehumidifier', label: '제습기', emoji: '💧', unitName: '일일제습량', needUnit: 'L',
      options: [
        { key: 'monsoon', label: '장마철·고습도', pct: 15 },
        { key: 'laundry', label: '실내 빨래 건조', pct: 20 },
        { key: 'basement', label: '지하·반지하', pct: 20 }
      ],
      classes: [{ L: 10 }, { L: 12 }, { L: 14 }, { L: 16 }, { L: 18 }, { L: 20 }, { L: 22 }]
    }
  };

  /* ── 전기요금 상수 (한국전력 주택용, 2026-12-30 확인) ─────────────── */
  var ELEC = {
    effective: '2023-11-09',
    fuelQuarter: '2027년 1분기',
    fuelNote: '+5.0원/kWh (2026-12-21 한전 발표, 19분기 연속)',
    climate: 9.0,
    fuel: 5.0,
    vat: 0.10,
    fund: 0.027,
    superThreshold: 1000,
    rates: {
      low: {
        key: 'low', label: '주택용 저압', sub: '단독·빌라·오피스텔',
        base: [910, 1600, 7300], rate: [120.0, 214.6, 307.3], superRate: 736.2
      },
      high: {
        key: 'high', label: '주택용 고압', sub: '아파트 단지',
        base: [730, 1260, 6060], rate: [105.0, 174.0, 242.3], superRate: 593.3
      }
    },
    seasons: {
      springfall: { key: 'springfall', label: '봄·가을', sub: '3~6·9~11월', bounds: [200, 400], super: false },
      summer: { key: 'summer', label: '여름', sub: '7·8월', bounds: [300, 450], super: true },
      winter: { key: 'winter', label: '겨울', sub: '12~2월', bounds: [200, 400], super: true }
    }
  };

  /* ── 숫자 도우미 ─────────────────────────────────────────────── */
  function toNum(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function toInt(v) { return Math.round(toNum(v)); }
  function nonNegInt(v) { var n = toInt(v); return n < 0 ? 0 : n; }
  function isBlank(v) { return v === null || v === undefined || String(v).trim() === ''; }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  function floorWon(v) { return Math.floor(v + 1e-9); }
  function roundHalfUp(v) { return Math.floor(v + 0.5 + 1e-9); }
  function floor10(v) { return Math.floor((v + 1e-9) / 10) * 10; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }

  function seasonOf(v) { return ELEC.seasons[v] ? v : 'summer'; }
  function contractOf(v) { return v === 'high' ? 'high' : 'low'; }
  function loadPctOf(v) { var n = Math.round(toNum(v)); return RULES.loadOptions.indexOf(n) >= 0 ? n : 50; }
  function saveRateOf(v) { var n = Math.round(toNum(v)); return RULES.saveRates.indexOf(n) >= 0 ? n : 30; }
  function applianceOf(v) { return APPLIANCES[v] ? v : 'aircon'; }
  function unitOf(v) { return v === 'm2' ? 'm2' : 'pyeong'; }

  /* ── 한국전력 주택용 청구액 ───────────────────────────────────── */
  function calcBill(usageRaw, contractRaw, seasonRaw) {
    var usage = Math.max(0, toNum(usageRaw));
    var ck = contractOf(contractRaw);
    var sk = seasonOf(seasonRaw);
    var t = ELEC.rates[ck];
    var se = ELEC.seasons[sk];
    var b = se.bounds;
    var tier = usage <= b[0] ? 1 : (usage <= b[1] ? 2 : 3);
    var superKwh = (se.super && usage > ELEC.superThreshold) ? usage - ELEC.superThreshold : 0;
    var normal = usage - superKwh;

    var segs = [
      { from: 0, to: b[0], idx: 0 },
      { from: b[0], to: b[1], idx: 1 },
      { from: b[1], to: Infinity, idx: 2 }
    ];
    var energyRaw = 0;
    for (var i = 0; i < segs.length; i++) {
      var seg = segs[i];
      var kwh = Math.min(normal, seg.to) - seg.from;
      if (kwh > 0) energyRaw += kwh * t.rate[seg.idx];
    }
    energyRaw += superKwh * t.superRate;
    var energyFee = floorWon(energyRaw);
    var baseFee = t.base[tier - 1];
    var climateFee = floorWon(usage * ELEC.climate);
    var fuelFee = floorWon(usage * ELEC.fuel);
    var chargeBase = baseFee + energyFee + climateFee + fuelFee;
    var vat = roundHalfUp(chargeBase * ELEC.vat);
    var fund = floor10(chargeBase * ELEC.fund);
    var total = floor10(chargeBase + vat + fund);

    return {
      usage: usage, contract: ck, season: sk, bounds: b,
      tier: superKwh > 0 ? 4 : tier,
      tierLabel: superKwh > 0 ? '슈퍼유저' : (tier + '구간'),
      superKwh: superKwh, normalKwh: normal,
      baseFee: baseFee, energyFee: energyFee, climateFee: climateFee, fuelFee: fuelFee,
      chargeBase: chargeBase, vat: vat, fund: fund, total: total
    };
  }

  /* 선택한 구간 단가를 전체 사용량에 적용한 월 전기료 (기본요금 제외) */
  function tierBill(kwhRaw, contractRaw, tierRaw) {
    var kwh = Math.max(0, toNum(kwhRaw));
    var ck = contractOf(contractRaw);
    var tier = clamp(Math.round(toNum(tierRaw)), 1, 3);
    var t = ELEC.rates[ck];
    var energyFee = floorWon(kwh * t.rate[tier - 1]);
    var climateFee = floorWon(kwh * ELEC.climate);
    var fuelFee = floorWon(kwh * ELEC.fuel);
    var chargeBase = energyFee + climateFee + fuelFee;
    var vat = roundHalfUp(chargeBase * ELEC.vat);
    var fund = floor10(chargeBase * ELEC.fund);
    var total = floor10(chargeBase + vat + fund);
    return {
      tier: tier, kwh: kwh, unitRate: r1((t.rate[tier - 1] + ELEC.climate + ELEC.fuel) * (1 + ELEC.vat + ELEC.fund)),
      energyFee: energyFee, climateFee: climateFee, fuelFee: fuelFee, chargeBase: chargeBase,
      vat: vat, fund: fund, total: total
    };
  }

  /* ── 적정 용량 추천 ───────────────────────────────────────────── */
  function pickByM2(list, needM2) {
    for (var i = 0; i < list.length; i++) if (list[i].m2 + 1e-9 >= needM2) return list[i];
    return null;
  }
  function pickByL(list, needL) {
    for (var i = 0; i < list.length; i++) if (list[i].L + 1e-9 >= needL) return list[i];
    return null;
  }

  function airconRec(app, areaM2, requiredM2, opt, out) {
    var wall = app.wall, stand = app.stand;
    var bedroom = !!(opt && opt[app.bedroomKey]);
    if (bedroom && areaM2 < RULES.minBedroomM2) {
      bedroom = false;
      out.ignoreBedroom = true;
      out.notes.push('투인원은 보통 15평(49.6㎡) 이상에서 권해요. 지금 면적은 실내기 1대로 충분합니다.');
    }
    var maxStand = stand[stand.length - 1];
    var maxWall = wall[wall.length - 1];
    var rec, nextUp = null, util;

    if (bedroom || requiredM2 > maxStand.m2 + 1e-9) {
      // 투인원: 벽걸이(침실) + 스탠드(거실)
      var wallNeed = bedroom ? Math.max(wall[0].m2, areaM2 * 0.20)
                             : Math.max(wall[0].m2, requiredM2 - maxStand.m2);
      var wallPick = pickByM2(wall, wallNeed) || maxWall;
      var standNeed = requiredM2 - wallPick.m2;
      if (standNeed < stand[0].m2) standNeed = stand[0].m2;
      var standPick = pickByM2(stand, standNeed);
      if (!standPick) {
        rec = {
          type: 'system', label: '시스템 에어컨·투인원 2세트', short: '시스템 에어컨 검토',
          detail: '냉방면적 약 116㎡ 초과 (스탠드 25평 + 벽걸이 10평으로도 부족)', m2: r2(maxStand.m2 + maxWall.m2),
          parts: []
        };
        out.notes.push('필요 냉방면적이 ' + fmtNum(requiredM2, 1) + '㎡로 투인원 1세트(최대 약 115.7㎡)를 넘어요. 투인원 2세트나 시스템 에어컨(실내기 3대 이상)을 검토하세요.');
        util = (requiredM2 / (maxStand.m2 + maxWall.m2));
        return { rec: rec, nextUp: null, utilization: util };
      }
      rec = {
        type: 'twoinone',
        label: '투인원 — 스탠드 ' + standPick.label + ' + 벽걸이 ' + wallPick.label,
        short: '스탠드 ' + standPick.label + ' + 벽걸이 ' + wallPick.label,
        detail: '거실 스탠드 ' + fmtNum(standPick.m2, 1) + '㎡ + 침실 벽걸이 ' + fmtNum(wallPick.m2, 1) + '㎡ = ' + fmtNum(standPick.m2 + wallPick.m2, 1) + '㎡',
        m2: r2(standPick.m2 + wallPick.m2),
        parts: [
          { kind: 'stand', label: '스탠드 ' + standPick.label, m2: standPick.m2 },
          { kind: 'wall', label: '벽걸이 ' + wallPick.label, m2: wallPick.m2 }
        ]
      };
      var si = stand.indexOf(standPick);
      if (si >= 0 && si < stand.length - 1) {
        nextUp = { label: '스탠드 ' + stand[si + 1].label + ' + 벽걸이 ' + wallPick.label, detail: '거실 스탠드 ' + fmtNum(stand[si + 1].m2, 1) + '㎡ + 침실 벽걸이 ' + fmtNum(wallPick.m2, 1) + '㎡' };
      }
      util = requiredM2 / (standPick.m2 + wallPick.m2);
      return { rec: rec, nextUp: nextUp, utilization: util };
    }

    if (requiredM2 <= maxWall.m2 + 1e-9) {
      var wPick = pickByM2(wall, requiredM2) || maxWall;
      rec = {
        type: 'wall', label: '벽걸이 ' + wPick.label, short: '벽걸이 ' + wPick.label,
        detail: '냉방면적 ' + fmtNum(wPick.m2, 1) + '㎡ 이상', m2: wPick.m2
      };
      var wi = wall.indexOf(wPick);
      if (wi >= 0 && wi < wall.length - 1) nextUp = { label: '벽걸이 ' + wall[wi + 1].label, detail: '냉방면적 ' + fmtNum(wall[wi + 1].m2, 1) + '㎡ 이상' };
      else nextUp = { label: '스탠드 ' + stand[0].label, detail: '냉방면적 ' + fmtNum(stand[0].m2, 1) + '㎡ 이상' };
      util = requiredM2 / wPick.m2;
      return { rec: rec, nextUp: nextUp, utilization: util };
    }

    var sPick = pickByM2(stand, requiredM2) || maxStand;
    rec = {
      type: 'stand', label: '스탠드 ' + sPick.label, short: '스탠드 ' + sPick.label,
      detail: '냉방면적 ' + fmtNum(sPick.m2, 1) + '㎡ 이상', m2: sPick.m2
    };
    var si2 = stand.indexOf(sPick);
    if (si2 >= 0 && si2 < stand.length - 1) {
      nextUp = { label: '스탠드 ' + stand[si2 + 1].label, detail: '냉방면적 ' + fmtNum(stand[si2 + 1].m2, 1) + '㎡ 이상' };
    } else {
      nextUp = { label: '투인원(스탠드 25평 + 벽걸이 5.7평)', detail: '거실 스탠드 82.6㎡ + 침실 벽걸이 18.7㎡' };
    }
    util = requiredM2 / sPick.m2;
    return { rec: rec, nextUp: nextUp, utilization: util };
  }

  function purifierRec(app, areaM2, requiredM2, out) {
    var list = app.classes, last = list[list.length - 1];
    var pick = pickByM2(list, requiredM2);
    var over = false;
    if (!pick) { pick = last; over = true; }
    var rec = {
      type: over ? 'multi' : 'single',
      label: over ? '150㎡급 2대 이상' : (pick.m2 + '㎡급'),
      short: over ? '150㎡급 2대 이상' : (pick.m2 + '㎡급 (약 ' + Math.round(pick.m2 / RULES.PYEONG_M2) + '평)'),
      detail: '표시 사용면적 ' + pick.m2 + '㎡ 이상' + (over ? ' — 150㎡급 2대 또는 2대 이상 분산' : ''),
      m2: pick.m2
    };
    if (over) out.notes.push('필요 사용면적이 150㎡를 넘어요. 150㎡급 1대로 부족하면 집 구조에 맞춰 2대를 나눠 놓는 게 좋습니다.');
    var safePick = pickByM2(list, requiredM2 * app.safeFactor);
    var nextUp = null;
    if (safePick && safePick.m2 > pick.m2) {
      nextUp = { label: safePick.m2 + '㎡급', detail: '표시 사용면적 ' + safePick.m2 + '㎡ 이상 (필요 면적의 1.3배 기준)' };
    } else {
      var idx = list.indexOf(pick);
      if (idx >= 0 && idx < list.length - 1) {
        nextUp = { label: list[idx + 1].m2 + '㎡급', detail: '표시 사용면적 ' + list[idx + 1].m2 + '㎡ 이상' };
      }
    }
    return { rec: rec, nextUp: nextUp, utilization: requiredM2 / pick.m2 };
  }

  function dehumidifierRec(app, pyeong, requiredL, out) {
    var list = app.classes, last = list[list.length - 1];
    var pick = pickByL(list, requiredL);
    var over = false;
    if (!pick) { pick = last; over = true; }
    var rec = {
      type: 'dehu',
      label: pick.L + 'L/일' + (over ? ' 이상' : ''),
      short: pick.L + 'L/일' + (over ? ' 이상' : ''),
      detail: '하루 제습량(일일제습량) ' + pick.L + 'L 이상' + (over ? ' — 24~25L 대용량 또는 2대' : ''),
      liters: pick.L
    };
    if (over) out.notes.push('필요 제습량이 ' + fmtNum(requiredL, 1) + 'L/일로 22L를 넘어요. 24~25L 대용량 기종이나 2대 분산을 검토하세요.');
    var idx = list.indexOf(pick);
    var nextUp = (idx >= 0 && idx < list.length - 1) ? { label: list[idx + 1].L + 'L/일', detail: '하루 제습량 ' + list[idx + 1].L + 'L 이상' } : null;
    return { rec: rec, nextUp: nextUp, utilization: requiredL / pick.L };
  }

  /**
   * @param {string} applianceKey 'aircon' | 'purifier' | 'dehumidifier'
   * @param {number} areaM2 실사용(전용) 면적 ㎡
   * @param {Object} opt 보정 옵션 {west, kitchen, high, bedroom, pet, cook, newhome, smoke, monsoon, laundry, basement}
   */
  function recommend(applianceKey, areaM2, opt) {
    var key = applianceOf(applianceKey);
    var app = APPLIANCES[key];
    var area = Math.max(0, toNum(areaM2));
    var pyeong = area / RULES.PYEONG_M2;
    var o = opt && typeof opt === 'object' ? opt : {};
    var pct = 0, applied = [];
    app.options.forEach(function (x) { if (o[x.key]) { pct += x.pct; applied.push({ key: x.key, label: x.label, pct: x.pct }); } });
    var factor = 1 + pct / 100;

    var out = {
      appliance: key, label: app.label, unitName: app.unitName, needUnit: app.needUnit,
      areaM2: r2(area), areaPyeong: r1(pyeong),
      factorPct: pct, factor: factor, applied: applied,
      need: 0, needText: '', rec: null, nextUp: null, utilization: 0,
      notes: [], ignoreBedroom: false
    };

    if (key === 'dehumidifier') {
      var baseL = 0.5 * pyeong + 5.0;
      var needL = baseL * factor;
      var resL = dehumidifierRec(app, pyeong, needL, out);
      out.need = r1(needL);
      out.needText = '필요 제습량 ' + fmtNum(needL, 1) + 'L/일';
      out.rec = resL.rec; out.nextUp = resL.nextUp; out.utilization = resL.utilization;
      return out;
    }

    var needM2 = area * factor;
    out.need = r1(needM2);
    out.needText = '필요 ' + app.unitName + ' ' + fmtNum(needM2, 1) + '㎡';
    var res;
    if (key === 'aircon') res = airconRec(app, area, needM2, o, out);
    else res = purifierRec(app, area, needM2, out);
    out.rec = res.rec; out.nextUp = res.nextUp; out.utilization = res.utilization;
    return out;
  }

  /* 평수별 추천 가이드 (보정 없음 기준) */
  function guideRows(applianceKey) {
    var list = [5, 8, 10, 15, 18, 20, 24, 30, 34];
    return list.map(function (p) {
      var m2 = p * RULES.PYEONG_M2;
      var r = recommend(applianceKey, m2, {});
      return {
        pyeong: p, m2: r2(m2), need: r.need,
        label: r.rec.label, detail: r.rec.detail
      };
    });
  }

  /* ── 전체 계산 ────────────────────────────────────────────────── */
  function calc(stateRaw) {
    var s = sanitizeCalc(stateRaw);
    var appKey = s.appliance;
    var app = APPLIANCES[appKey];
    var errors = [], warnings = [], notes = [];

    /* 면적 */
    var areaVal = toNum(s.area);
    var areaM2 = 0, areaPyeong = 0, areaOk = false;
    if (isBlank(s.area)) errors.push('실사용 면적을 입력하세요.');
    else if (areaVal <= 0) errors.push('면적은 0보다 커야 합니다.');
    else {
      areaOk = true;
      if (s.areaUnit === 'm2') { areaM2 = areaVal; areaPyeong = areaM2 / RULES.PYEONG_M2; }
      else { areaPyeong = areaVal; areaM2 = areaPyeong * RULES.PYEONG_M2; }
      if (areaM2 > RULES.maxAreaM2) {
        areaM2 = RULES.maxAreaM2; areaPyeong = areaM2 / RULES.PYEONG_M2;
        warnings.push('면적은 최대 1,000㎡(약 302평)까지 계산합니다.');
      }
    }

    /* 전기 입력 */
    var wattVal = toNum(s.watt), wattOk = false;
    if (isBlank(s.watt)) errors.push('소비전력을 입력하세요.');
    else if (wattVal <= 0) errors.push('소비전력은 0보다 커야 합니다.');
    else {
      wattOk = true;
      if (wattVal > RULES.maxWatt) { wattVal = RULES.maxWatt; warnings.push('소비전력은 최대 50,000W까지 계산합니다.'); }
    }
    var hoursVal = toNum(s.hours), hoursOk = false;
    if (isBlank(s.hours)) errors.push('하루 사용 시간을 입력하세요.');
    else if (hoursVal <= 0) errors.push('하루 사용 시간은 0보다 커야 합니다.');
    else {
      hoursOk = true;
      if (hoursVal > RULES.maxHours) { hoursVal = RULES.maxHours; warnings.push('하루 사용 시간은 최대 24시간입니다.'); }
    }
    var daysVal = toNum(s.days), daysOk = false;
    if (isBlank(s.days)) errors.push('월 가동 일수를 입력하세요.');
    else if (daysVal <= 0) errors.push('월 가동 일수는 0보다 커야 합니다.');
    else {
      daysOk = true;
      if (daysVal > RULES.maxDays) { daysVal = RULES.maxDays; warnings.push('월 가동 일수는 최대 31일입니다.'); }
    }

    var loadPct = appKey === 'aircon' ? loadPctOf(s.loadPct) : 100;
    var effWatt = wattVal * loadPct / 100;

    var mode = s.elecMode === 'usage' ? 'usage' : 'tier';
    var tierSel = clamp(Math.round(toNum(s.tier)), 1, 3);
    var baseUsage = toNum(s.baseUsage);
    var baseOk = true;
    if (mode === 'usage') {
      if (isBlank(s.baseUsage)) { baseOk = false; errors.push('기존 월 사용량(kWh)을 입력하세요. (없으면 0 입력)'); }
      else if (baseUsage < 0) { baseUsage = 0; warnings.push('기존 월 사용량은 0 이상이어야 해 0으로 계산합니다.'); }
      else if (baseUsage > RULES.maxBaseUsage) { baseUsage = RULES.maxBaseUsage; warnings.push('기존 월 사용량은 최대 5,000kWh까지 계산합니다.'); }
    }

    var sizingOk = areaOk;
    var elecOk = wattOk && hoursOk && daysOk && baseOk;
    var ok = sizingOk && elecOk;

    var sizing = areaOk ? recommend(appKey, areaM2, s.opt) : null;
    if (sizing) {
      for (var ni = 0; ni < sizing.notes.length; ni++) notes.push(sizing.notes[ni]);
    }

    var elec = null;
    if (elecOk) {
      var dailyKwh = (effWatt / 1000) * hoursVal;
      var kwh = dailyKwh * daysVal;
      var ck = contractOf(s.contract);
      var sk = seasonOf(s.season);
      var se = ELEC.seasons[sk];
      var c = ELEC.rates[ck];
      var elecWarnings = [];

      var tierCosts = [1, 2, 3].map(function (t) {
        var tb = tierBill(kwh, ck, t);
        return { tier: t, unitRate: tb.unitRate, cost: tb.total };
      });

      if (kwh > 5000) elecWarnings.push('월 ' + fmtNum(kwh, 1) + 'kWh는 5,000kWh를 넘는 큰 사용량이에요 — 계산은 계속하지만 실제 청구서는 한전 고지서로 확인하세요.');

      var monthCost, applied;
      if (mode === 'usage') {
        var baseBill = calcBill(baseUsage, ck, sk);
        var afterUsage = baseUsage + kwh;
        var afterBill = calcBill(afterUsage, ck, sk);
        monthCost = afterBill.total - baseBill.total;
        applied = {
          mode: 'usage',
          baseUsage: baseUsage, afterUsage: r2(afterUsage),
          baseBill: baseBill.total, afterBill: afterBill.total,
          baseTierLabel: baseBill.tierLabel, afterTierLabel: afterBill.tierLabel,
          superKwh: afterBill.superKwh, superRate: c.superRate,
          unitRate: null,
          label: '기존 ' + fmtNum(baseUsage, 1) + 'kWh → ' + fmtNum(afterUsage, 1) + 'kWh · ' + afterBill.tierLabel +
                 ' · 청구액 ' + fmtInt(baseBill.total) + '원 → ' + fmtInt(afterBill.total) + '원 차이'
        };
        if (afterBill.superKwh > 0) {
          elecWarnings.push('총 사용량이 1,000kWh를 넘어 ' + fmtNum(afterBill.superKwh, 1) + 'kWh에 슈퍼유저 단가(' + c.superRate + '원/kWh)가 적용됐어요.');
        }
        if (afterUsage > RULES.maxBaseUsage && baseUsage <= RULES.maxBaseUsage) {
          elecWarnings.push('총 사용량이 5,000kWh를 넘어요 — 실제 청구액은 한전 고객센터에서 확인하세요.');
        }
      } else {
        monthCost = tierCosts[tierSel - 1].cost;
        applied = {
          mode: 'tier', tier: tierSel, unitRate: tierCosts[tierSel - 1].unitRate,
          label: tierSel + '구간 단가 ' + tierCosts[tierSel - 1].unitRate.toFixed(1) + '원/kWh 기준 (기본요금 제외)'
        };
        var upper = tierSel === 1 ? se.bounds[0] : (tierSel === 2 ? se.bounds[1] : null);
        if (upper !== null && kwh > upper + 1e-9) {
          elecWarnings.push('월 ' + fmtNum(kwh, 1) + 'kWh는 선택한 ' + tierSel + '구간 상한(' + upper + 'kWh)을 넘어요 — 실제로는 일부가 다음 구간 단가로 계산됩니다. ‘내 월 사용량 입력’으로 바꾸면 청구서 추가분을 그대로 계산합니다.');
        }
      }

      var dayCost = Math.round(monthCost / daysVal);
      var yearCost = monthCost * 12;
      var saveRate = saveRateOf(s.saveRate);
      var savingYear = Math.round(yearCost * saveRate / 100 / 10) * 10;
      var savingKwhYear = r1(kwh * 12 * saveRate / 100);
      var avgRate = kwh > 0 ? r1(monthCost / kwh) : 0;

      elec = {
        mode: mode, watt: wattVal, loadPct: loadPct, effWatt: r2(effWatt),
        hours: hoursVal, days: daysVal, dailyKwh: r2(dailyKwh), kwh: r2(kwh),
        contract: ck, contractLabel: c.label, season: sk, seasonLabel: se.label, seasonSub: se.sub,
        bounds: se.bounds, tierSel: tierSel, tierCosts: tierCosts, baseUsage: baseUsage,
        monthCost: monthCost, dayCost: dayCost, yearCost: yearCost, avgRate: avgRate,
        savingRate: saveRate, savingYear: savingYear, savingKwhYear: savingKwhYear,
        applied: applied, warnings: elecWarnings
      };
      for (var wi = 0; wi < elecWarnings.length; wi++) warnings.push(elecWarnings[wi]);
    }

    if (sizing && sizing.utilization >= 0.8 && sizing.nextUp && sizing.rec && sizing.rec.type !== 'system') {
      notes.push('고른 용량의 ' + Math.round(sizing.utilization * 100) + '%를 쓰게 돼요. 여유를 원하면 한 단계 위 ' + sizing.nextUp.label + '도 고려하세요.');
    }
    if (appKey === 'aircon' && loadPct < 100) {
      notes.push('인버터 에어컨은 설정 온도에 도달하면 출력을 줄여 실제 평균 소비전력이 정격의 40~60% 수준으로 낮아집니다(정속형·구형은 100% 정격으로 계산하세요).');
    }

    return {
      ok: ok, sizingOk: sizingOk, elecOk: elecOk, applied: appKey,
      errors: errors, warnings: warnings, notes: notes,
      area: { ok: areaOk, m2: r2(areaM2), pyeong: r1(areaPyeong), unit: s.areaUnit, input: areaVal },
      sizing: sizing,
      elec: elec
    };
  }

  /* ── 상태·백업 ────────────────────────────────────────────────── */
  var OPT_KEYS = ['west', 'kitchen', 'high', 'bedroom', 'pet', 'cook', 'newhome', 'smoke', 'monsoon', 'laundry', 'basement'];

  function sanitizeCalc(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    function str(v) { return v === null || v === undefined ? '' : String(v); }
    var opt = {};
    OPT_KEYS.forEach(function (k) { opt[k] = !!(s.opt && s.opt[k]); });
    return {
      appliance: applianceOf(s.appliance),
      area: str(s.area),
      areaUnit: unitOf(s.areaUnit),
      opt: opt,
      watt: str(s.watt),
      loadPct: loadPctOf(s.loadPct),
      hours: s.hours === undefined ? '8' : str(s.hours),
      days: s.days === undefined ? '30' : str(s.days),
      contract: contractOf(s.contract),
      season: seasonOf(s.season),
      elecMode: s.elecMode === 'usage' ? 'usage' : 'tier',
      tier: clamp(Math.round(toNum(s.tier)), 1, 3),
      baseUsage: str(s.baseUsage),
      saveRate: saveRateOf(s.saveRate)
    };
  }

  function blankCalc() {
    return sanitizeCalc({
      appliance: 'aircon', area: '', areaUnit: 'pyeong', opt: {}, watt: '', loadPct: 50,
      hours: '8', days: '30', contract: 'low', season: 'summer', elecMode: 'tier', tier: 2,
      baseUsage: '', saveRate: 30
    });
  }

  function sampleState() {
    return {
      v: 1,
      calc: sanitizeCalc({
        appliance: 'aircon', area: '17', areaUnit: 'pyeong',
        opt: { kitchen: true },
        watt: '2100', loadPct: 50,
        hours: '8', days: '30',
        contract: 'low', season: 'summer',
        elecMode: 'usage', baseUsage: '250', tier: 2,
        saveRate: 30
      }),
      savedAt: 0
    };
  }

  function toBackup(state) {
    var st = state && typeof state === 'object' ? state : {};
    return { app: 'appliance-pyeong', v: 1, calc: sanitizeCalc(st.calc), savedAt: st.savedAt || 0 };
  }

  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!data || typeof data !== 'object' || data.app !== 'appliance-pyeong') {
      return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    }
    return {
      ok: true,
      data: { v: 1, calc: sanitizeCalc(data.calc), savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0 }
    };
  }

  /* ── 표시 도우미 ──────────────────────────────────────────────── */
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
    RULES: RULES, ELEC: ELEC, APPLIANCES: APPLIANCES,
    toNum: toNum, toInt: toInt, nonNegInt: nonNegInt, clamp: clamp,
    seasonOf: seasonOf, contractOf: contractOf, loadPctOf: loadPctOf, saveRateOf: saveRateOf,
    calcBill: calcBill, tierBill: tierBill, recommend: recommend, guideRows: guideRows, calc: calc,
    blankCalc: blankCalc, sampleState: sampleState, sanitizeCalc: sanitizeCalc,
    toBackup: toBackup, parseBackup: parseBackup,
    fmtInt: fmtInt, fmtKrw: fmtKrw, fmtSignedKrw: fmtSignedKrw, fmtNum: fmtNum
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AppliancePyeong = api;
})(typeof window !== 'undefined' ? window : globalThis);
