/*!
 * calc.js — KEC 전기 현장 실무 계산 엔진
 * ------------------------------------------------------------------
 * 근거 기준
 *  · 전압강하 허용값  : KEC 232.3.9 표 232.3-1 (저압 수전 조명 3%·기타 5%, 고압 이상 6%·8%,
 *                       100 m 초과분 m당 0.005% 가산, 가산 상한 0.5%)
 *  · 전압강하 계산식  : 구리 도체 약산식 e = k·L·I /(1000·A)
 *                       k = 35.6 (단상 2선 220V) = 2 × 17.8
 *                       k = 30.8 (삼상 3선·4선 380V) = √3 × 17.8
 *                       (17.8 Ω·㎟/km = 연동선 고유저항 1/58 에 도전율 97% 적용)
 *  · 허용전류         : KS C IEC 60364-5-52 부속서 B 표 B.52.2·B.52.4 (동, 절연물 최고온도,
 *                       공사방법, 부하도체 수, 주위 공기 30℃, 1회로 기준)
 *                       주위온도 보정 표 B.52.14 · 회로 집합 감소 표 B.52.17
 *  · 과부하 보호 협조 : KEC 212.4.1  IB ≤ IN ≤ IZ,  I2 ≤ 1.45 IZ
 *                       (산업용 배선차단기·누전차단기 I2 = 1.3 IN, 주택용 배선차단기 I2 = 1.45 IN)
 *  · 보호도체(PE)     : KEC 142.3.2 표 142.3-1
 *  · 차단기 정격      : KS C 8321 배선용차단기 정격전류 계열(30~1600AF, 15~1600AT)
 *
 * 이 엔진은 위 기준값만 사용합니다. 임의 추정치를 넣지 않습니다.
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';

  /* ── 표준 전선 단면적 (KS C IEC 60228 / KEC 사용 굵기) ─────────────── */
  var STANDARD_SQ = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300];

  /* ── 허용전류 (A) ─────────────────────────────────────────────────
   * [절연물][공사방법][부하도체 수] = 표준 단면적 순 배열
   * 기준 조건: 동 도체, 주위 공기 30℃, 1회로, 표 B.52.2(2도체)·B.52.4(3도체)
   * 절연물: pvc = 70℃ (IV·HIV 계열 비닐절연), xlpe = 90℃ (HFIX·CV·F-CV 계열)
   * 공사방법: A1 = 단열벽 속 전선관, B1 = 전선관 노출·콘크리트 매입·금속덕트(절연전선),
   *           C  = 케이블 벽면 직접 고정 (표는 3심 케이블 기준값만 공개되어 있어
   *                단상 2도체에도 3도체 값을 그대로 적용 — 보수적)
   */
  var AMPACITY = {
    pvc: {
      A1: {
        2: [14.5, 19.5, 26, 34, 46, 61, 80, 99, 119, 151, 182, 210, 240, 273, 321, 367],
        3: [13.5, 18, 24, 31, 42, 56, 73, 89, 108, 136, 164, 188, 216, 245, 286, 328]
      },
      B1: {
        2: [17.5, 24, 32, 41, 57, 76, 101, 125, 151, 192, 232, 269, 300, 341, 400, 458],
        3: [15.5, 21, 28, 36, 50, 68, 89, 110, 134, 171, 207, 239, 262, 296, 346, 394]
      },
      C: {
        2: [17.5, 24, 32, 41, 57, 76, 96, 119, 144, 184, 223, 259, 299, 341, 403, 464],
        3: [17.5, 24, 32, 41, 57, 76, 96, 119, 144, 184, 223, 259, 299, 341, 403, 464]
      }
    },
    xlpe: {
      A1: {
        2: [19, 26, 35, 45, 61, 81, 106, 131, 158, 200, 241, 278, 318, 362, 424, 486],
        3: [17, 23, 31, 40, 54, 73, 95, 117, 141, 179, 216, 249, 285, 324, 380, 435]
      },
      B1: {
        2: [23, 31, 42, 54, 75, 100, 133, 164, 198, 253, 306, 354, 393, 449, 528, 603],
        3: [20, 28, 37, 48, 66, 88, 117, 144, 175, 222, 269, 312, 342, 384, 450, 514]
      },
      C: {
        2: [22, 30, 40, 52, 71, 96, 119, 147, 179, 229, 278, 322, 371, 424, 500, 576],
        3: [22, 30, 40, 52, 71, 96, 119, 147, 179, 229, 278, 322, 371, 424, 500, 576]
      }
    }
  };

  /* ── 주위 공기온도 보정계수 (표 B.52.14) ─────────────────────────── */
  var TEMP_FACTOR = {
    pvc: { 10: 1.22, 15: 1.17, 20: 1.12, 25: 1.06, 30: 1.0, 35: 0.94, 40: 0.87, 45: 0.79, 50: 0.71, 55: 0.61, 60: 0.50 },
    xlpe: { 10: 1.15, 15: 1.12, 20: 1.08, 25: 1.04, 30: 1.0, 35: 0.96, 40: 0.91, 45: 0.87, 50: 0.82, 55: 0.76, 60: 0.71 }
  };

  /* ── 회로 집합 감소계수 (표 B.52.17, 관·다발 속 회로 수) ────────── */
  var GROUP_FACTOR = { 1: 1.0, 2: 0.8, 3: 0.7, 4: 0.65, 5: 0.6, 6: 0.57, 7: 0.54, 8: 0.52, 9: 0.5, 12: 0.45, 16: 0.41, 20: 0.38 };

  /* ── 차단기 정격전류 계열 (KS C 8321) ───────────────────────────── */
  var BREAKER_AT = {
    // 주택용 배선차단기(MCB) — 일반인이 접촉할 우려가 있는 장소(KEC 212.3.4)
    MCB: [6, 10, 16, 20, 25, 32, 40, 50, 63],
    // 산업용 배선차단기(MCCB)
    MCCB: [15, 20, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 500, 600, 630, 700, 800, 1000, 1250, 1600],
    // 누전차단기(ELB·RCD) — 과전류 특성은 MCCB와 같은 계열
    ELB: [15, 20, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 225, 250, 300, 400, 500, 600, 630, 800]
  };

  /* 규약동작전류 배수 (KEC 표 212.3-2·212.3-4) */
  var I2_FACTOR = { MCCB: 1.3, ELB: 1.3, MCB: 1.45 };

  /* 제조사 프레임(AF) 최소 대응 — LS일렉트릭 Metasol MCCB 정격 계열 기준 */
  var AF_FRAMES = [30, 50, 60, 100, 125, 250, 400, 630, 800, 1000, 1250, 1600];

  /* ── 계통 정의 ──────────────────────────────────────────────────── */
  var SYSTEMS = {
    '1p220': {
      key: '1p220', name: '단상 2선 220V', k: 2, coef: 35.6, V: 220, conductors: 2, poles: 2,
      currentFormula: 'I = P ÷ (220 × 역률)',
      dropFormula: 'e = 35.6 × L × I ÷ (1000 × A)'
    },
    '3p380': {
      key: '3p380', name: '삼상 3선 380V', k: Math.sqrt(3), coef: 30.8, V: 380, conductors: 3, poles: 3,
      currentFormula: 'I = P ÷ (√3 × 380 × 역률)',
      dropFormula: 'e = 30.8 × L × I ÷ (1000 × A)'
    },
    '3p4w': {
      key: '3p4w', name: '삼상 4선 380/220V (평형)', k: Math.sqrt(3), coef: 30.8, V: 380, conductors: 4, poles: 4,
      currentFormula: 'I = P ÷ (√3 × 380 × 역률)',
      dropFormula: 'e = 30.8 × L × I ÷ (1000 × A)  (상전압 220V 기준 강하율과 동일)'
    }
  };

  /* ── 부하 종류별 허용 전압강하 (KEC 232.3.9 표 232.3-1) ─────────── */
  var DROP_LIMIT = {
    low: { lighting: 3, other: 5 },   // A. 저압으로 수전
    high: { lighting: 6, other: 8 }   // B. 고압 이상으로 수전
  };

  var RHO_20 = 17.8;        // 구리 도체 고유저항 [Ω·㎟/km] (도전율 97% 적용값)
  var ALPHA_CU = 0.00393;   // 구리 온도계수 [/℃]
  var X_PER_KM = 0.08;      // 도체 리액턴스 [Ω/km] (배선설계 실무 기본값)

  /* ══════════════════════════════════════════════════════════════
   * 기본 계산
   * ══════════════════════════════════════════════════════════════ */

  function round(x, n) {
    var f = Math.pow(10, n == null ? 2 : n);
    return Math.round((x + Number.EPSILON) * f) / f;
  }

  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
    return isFinite(n) ? n : (fallback == null ? 0 : fallback);
  }

  function system(key) {
    return SYSTEMS[key] || SYSTEMS['1p220'];
  }

  /** 전선 1가닥의 저항 [Ω/km] — 도체 온도 반영 */
  function resistivity(opts) {
    var o = opts || {};
    if (o.tempMode === 'oper') {
      var t = o.insulation === 'xlpe' ? 90 : 70;
      return RHO_20 * (1 + ALPHA_CU * (t - 20));
    }
    return RHO_20;
  }

  function resistanceOhmPerKm(sq, opts) {
    return resistivity(opts) / num(sq, 1);
  }

  /** 부하전류 [A] */
  function loadCurrent(input) {
    var i = input || {};
    var sys = system(i.system);
    var pf = clamp(num(i.pf, 1), 0.1, 1);
    if (i.inputMode === 'A') return Math.max(0, num(i.current, 0));
    var kw = Math.max(0, num(i.kw, 0));
    var w = kw * 1000;
    if (sys.k === 2) return w / (sys.V * pf);
    return w / (Math.sqrt(3) * sys.V * pf);
  }

  /** 허용 전압강하 [%] — KEC 232.3.9 (100 m 초과 가산 포함) */
  function allowedDrop(input) {
    var i = input || {};
    var supply = i.supply === 'high' ? 'high' : 'low';
    var type = i.loadType === 'lighting' ? 'lighting' : 'other';
    if (i.dropManual && num(i.dropManualPct, 0) > 0) {
      return { pct: num(i.dropManualPct, 0), base: num(i.dropManualPct, 0), extra: 0, manual: true, supply: supply, loadType: type };
    }
    var base = DROP_LIMIT[supply][type];
    var len = Math.max(0, num(i.length, 0));
    var extra = 0;
    if (i.lengthCredit !== false && len > 100) {
      extra = Math.min(0.5, (len - 100) * 0.005);
    }
    return {
      pct: round(base + extra, 3),
      base: base,
      extra: round(extra, 3),
      manual: false,
      supply: supply,
      loadType: type
    };
  }

  /**
   * 전압강하
   * mode 'simple' : 역률 1·리액턴스 무시 (교과서·현장 약산식)
   * mode 'exact'  : 역률과 리액턴스 반영 (정밀식)
   */
  function voltageDrop(input) {
    var i = input || {};
    var sys = system(i.system);
    var sq = num(i.sq, 0);
    var I = num(i.current, 0);
    var L = Math.max(0, num(i.length, 0));
    var pf = clamp(num(i.pf, 1), 0.1, 1);
    var rho = resistivity({ insulation: i.insulation, tempMode: i.tempMode });
    var R = rho / (sq || 1);                 // Ω/km
    var X = X_PER_KM;                        // Ω/km
    var volts;
    if (i.mode === 'exact') {
      volts = sys.k * I * (L / 1000) * (R * pf + X * Math.sqrt(Math.max(0, 1 - pf * pf)));
    } else {
      // 교과서·현장 약산식: e = 계수(35.6·30.8) × L × I ÷ (1000 × A)
      volts = sys.coef * I * L / (1000 * (sq || 1));
    }
    var pct = sys.V ? (volts / sys.V) * 100 : 0;
    return {
      volts: volts,
      percent: pct,
      rho: rho,
      R: R,
      X: X,
      k: sys.k,
      vref: sys.V,
      formula: i.mode === 'exact'
        ? 'e = ' + (sys.k === 2 ? '2' : '√3') + ' × I × L ÷ 1000 × (R·cosφ + X·sinφ),  R = ' + round(rho, 2) + ' ÷ A, X = 0.08'
        : 'e = ' + sys.coef + ' × L × I ÷ (1000 × A)'
    };
  }

  /** 보정 후 허용전류 [A] */
  function ampacity(input) {
    var i = input || {};
    var insulation = i.insulation === 'pvc' ? 'pvc' : 'xlpe';
    var method = AMPACITY[insulation][i.method] ? i.method : 'B1';
    var conductors = i.conductors === 2 ? 2 : 3;
    var sq = num(i.sq, 0);
    var idx = STANDARD_SQ.indexOf(sq);
    if (idx < 0) return { base: 0, iz: 0, tempFactor: 1, groupFactor: 1, method: method, conductors: conductors, insulation: insulation };
    var base = AMPACITY[insulation][method][conductors][idx];
    var ambient = AMBIENT_LIST.indexOf(num(i.ambient, 30)) >= 0 ? num(i.ambient, 30) : 30;
    var tempFactor = TEMP_FACTOR[insulation][ambient];
    var circuits = clamp(Math.round(num(i.circuits, 1)), 1, 20);
    var groupFactor = groupFactorFor(circuits);
    return {
      base: base,
      iz: base * tempFactor * groupFactor,
      tempFactor: tempFactor,
      groupFactor: groupFactor,
      ambient: ambient,
      circuits: circuits,
      method: method,
      conductors: conductors,
      insulation: insulation
    };
  }

  var AMBIENT_LIST = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];

  function groupFactorFor(n) {
    if (GROUP_FACTOR[n] != null) return GROUP_FACTOR[n];
    var keys = Object.keys(GROUP_FACTOR).map(Number).sort(function (a, b) { return a - b; });
    var pick = keys[0];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] <= n) pick = keys[i];
    }
    return GROUP_FACTOR[pick];
  }

  /** 보호도체(PE) 최소 단면적 — KEC 142.3.2 표 142.3-1 */
  function peSize(sq) {
    var s = num(sq, 0);
    var need = s <= 16 ? s : (s <= 35 ? 16 : s / 2);
    if (need <= 0) return 0;
    for (var i = 0; i < STANDARD_SQ.length; i++) {
      if (STANDARD_SQ[i] >= need - 1e-9) return STANDARD_SQ[i];
    }
    return STANDARD_SQ[STANDARD_SQ.length - 1];
  }

  /** 표준 정격 이상의 최소값 */
  function nextRating(list, value) {
    for (var i = 0; i < list.length; i++) {
      if (list[i] >= value - 1e-9) return list[i];
    }
    return null;
  }

  function afFrame(at) {
    return nextRating(AF_FRAMES, at);
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /* ══════════════════════════════════════════════════════════════
   * 종합 계산
   * ══════════════════════════════════════════════════════════════ */
  function calculate(input) {
    var i = input || {};
    var sys = system(i.system);
    var pf = clamp(num(i.pf, 1), 0.1, 1);
    var ib = loadCurrent({ system: sys.key, inputMode: i.inputMode, kw: i.kw, current: i.current, pf: pf });
    var limit = allowedDrop(i);
    var breakerType = BREAKER_AT[i.breakerType] ? i.breakerType : 'MCCB';
    var margin = clamp(num(i.margin, 0), 0, 100) / 100;
    var design = ib * (1 + margin);

    var warnings = [];
    var notes = [];

    // 1) 차단기 정격 (IB 이상 최소 표준 정격)
    var atList = BREAKER_AT[breakerType];
    var inRating = nextRating(atList, design);
    var breakerOver = false;
    if (inRating == null) {
      breakerOver = true;
      inRating = atList[atList.length - 1];
      warnings.push('설계전류 ' + round(design, 1) + 'A가 ' + breakerType + ' 정격 계열 상한(' + inRating + 'A)을 넘습니다. 복수 회로 분할 또는 상위 차단기(ACB) 검토가 필요합니다.');
    }

    // 2) 허용전류 기준 최소 단면적 (KEC 212.4.1  IN ≤ IZ)
    var sqAmp = null;
    var sqAmpInfo = null;
    for (var a = 0; a < STANDARD_SQ.length; a++) {
      var izInfo = ampacity({
        sq: STANDARD_SQ[a], insulation: i.insulation, method: i.method,
        conductors: conductorsFor(i), ambient: i.ambient, circuits: i.circuits
      });
      if (izInfo.iz >= inRating - 1e-9) { sqAmp = STANDARD_SQ[a]; sqAmpInfo = izInfo; break; }
    }
    if (sqAmp == null) {
      sqAmp = STANDARD_SQ[STANDARD_SQ.length - 1];
      sqAmpInfo = ampacity({ sq: sqAmp, insulation: i.insulation, method: i.method, conductors: conductorsFor(i), ambient: i.ambient, circuits: i.circuits });
      warnings.push('300㎟에서도 보정 허용전류(' + round(sqAmpInfo.iz, 1) + 'A)가 차단기 정격(' + inRating + 'A)에 못 미칩니다. 병렬 도체 또는 분할 배선을 검토하세요.');
    }

    // 3) 전압강하 기준 최소 단면적
    var sqVd = null;
    for (var b = 0; b < STANDARD_SQ.length; b++) {
      var d = voltageDrop({
        system: sys.key, sq: STANDARD_SQ[b], current: ib, length: i.length, pf: pf,
        insulation: i.insulation, tempMode: i.tempMode, mode: i.dropMode
      });
      if (d.percent <= limit.pct + 1e-9) { sqVd = STANDARD_SQ[b]; break; }
    }
    if (sqVd == null) {
      sqVd = STANDARD_SQ[STANDARD_SQ.length - 1];
      warnings.push('300㎟에서도 전압강하가 허용치(' + limit.pct + '%)를 넘습니다. 거리 단축·분전반 위치 조정·병렬 회로를 검토하세요.');
    }

    // 4) 최종 단면적 = 두 기준 중 큰 값
    var sq = Math.max(sqAmp, sqVd);
    var finalIz = ampacity({
      sq: sq, insulation: i.insulation, method: i.method,
      conductors: conductorsFor(i), ambient: i.ambient, circuits: i.circuits
    });
    var finalDrop = voltageDrop({
      system: sys.key, sq: sq, current: ib, length: i.length, pf: pf,
      insulation: i.insulation, tempMode: i.tempMode, mode: i.dropMode
    });

    // 5) 협조 확인 (KEC 212.4.1)
    var i2 = inRating * I2_FACTOR[breakerType];
    var i2Limit = 1.45 * finalIz.iz;
    var coordIn = inRating <= finalIz.iz + 1e-9;
    var coordI2 = i2 <= i2Limit + 1e-9;
    if (!coordIn) warnings.push('차단기 정격(' + inRating + 'A)이 전선 허용전류(' + round(finalIz.iz, 1) + 'A)보다 큽니다. KEC 212.4.1 ① 조건 위반 — 단면적을 올리세요.');
    if (!coordI2) warnings.push('규약동작전류 I2=' + round(i2, 1) + 'A가 1.45×IZ(' + round(i2Limit, 1) + 'A)를 넘습니다. KEC 212.4.1 ② 조건 위반 — 단면적을 올리세요.');

    if (sqAmp > sqVd) notes.push('허용전류 기준(' + sqAmp + '㎟)이 전압강하 기준(' + sqVd + '㎟)보다 커서 ' + sq + '㎟로 선정했습니다.');
    else if (sqVd > sqAmp) notes.push('전압강하 기준(' + sqVd + '㎟)이 허용전류 기준(' + sqAmp + '㎟)보다 커서 ' + sq + '㎟로 선정했습니다.');
    else notes.push('허용전류 기준과 전압강하 기준이 모두 ' + sq + '㎟로 같습니다.');

    // 6) 단면적별 전체 표
    var table = STANDARD_SQ.map(function (s) {
      var iz = ampacity({
        sq: s, insulation: i.insulation, method: i.method,
        conductors: conductorsFor(i), ambient: i.ambient, circuits: i.circuits
      });
      var dr = voltageDrop({
        system: sys.key, sq: s, current: ib, length: i.length, pf: pf,
        insulation: i.insulation, tempMode: i.tempMode, mode: i.dropMode
      });
      return {
        sq: s,
        base: iz.base,
        iz: iz.iz,
        volts: dr.volts,
        percent: dr.percent,
        ampOk: iz.iz >= inRating - 1e-9,
        dropOk: dr.percent <= limit.pct + 1e-9,
        selected: s === sq
      };
    });

    var wires = sys.conductors;
    var pe = peSize(sq);

    return {
      version: VERSION,
      system: sys,
      pf: pf,
      ib: ib,
      designCurrent: design,
      margin: num(i.margin, 0),
      limit: limit,
      breaker: {
        type: breakerType,
        at: inRating,
        af: breakerType === 'MCB' ? null : afFrame(inRating),
        poles: sys.poles,
        i2: i2,
        i2Factor: I2_FACTOR[breakerType],
        i2Limit: i2Limit,
        coordIn: coordIn,
        coordI2: coordI2,
        over: breakerOver
      },
      sqAmp: sqAmp,
      sqVd: sqVd,
      sq: sq,
      iz: finalIz,
      drop: finalDrop,
      pe: pe,
      conductors: wires,
      length: num(i.length, 0),
      cableMeters: num(i.length, 0) * (wires + (i.includePE === false ? 0 : 1)),
      warnings: warnings,
      notes: notes,
      table: table,
      method: finalIz.method,
      insulation: finalIz.insulation,
      ambient: finalIz.ambient,
      circuits: finalIz.circuits
    };
  }

  function conductorsFor(input) {
    var sys = system(input.system);
    return sys.conductors === 2 ? 2 : 3;
  }

  /* ══════════════════════════════════════════════════════════════
   * 견적서
   * ══════════════════════════════════════════════════════════════ */
  function won(n) {
    var v = Math.round(num(n, 0));
    return v.toLocaleString('ko-KR');
  }

  function quoteTotals(items, vatIncluded) {
    var sum = 0;
    (items || []).forEach(function (it) {
      sum += num(it.qty, 0) * num(it.unitPrice, 0);
    });
    // vatIncluded === true  → 입력 단가가 부가세 포함
    // vatIncluded === false → 입력 단가가 공급가액, 부가세 10% 별도
    var supply = vatIncluded ? sum / 1.1 : sum;
    var vat = vatIncluded ? sum - supply : sum * 0.1;
    return {
      raw: sum,
      supply: Math.round(supply),
      vat: Math.round(vat),
      total: Math.round(supply + vat)
    };
  }

  function itemAmount(it) {
    return Math.round(num(it.qty, 0) * num(it.unitPrice, 0));
  }

  /* ══════════════════════════════════════════════════════════════ */
  var KECCalc = {
    VERSION: VERSION,
    STANDARD_SQ: STANDARD_SQ,
    AMPACITY: AMPACITY,
    TEMP_FACTOR: TEMP_FACTOR,
    GROUP_FACTOR: GROUP_FACTOR,
    BREAKER_AT: BREAKER_AT,
    I2_FACTOR: I2_FACTOR,
    AF_FRAMES: AF_FRAMES,
    SYSTEMS: SYSTEMS,
    DROP_LIMIT: DROP_LIMIT,
    AMBIENT_LIST: AMBIENT_LIST,
    RHO_20: RHO_20,
    X_PER_KM: X_PER_KM,
    loadCurrent: loadCurrent,
    allowedDrop: allowedDrop,
    voltageDrop: voltageDrop,
    ampacity: ampacity,
    peSize: peSize,
    afFrame: afFrame,
    nextRating: nextRating,
    calculate: calculate,
    quoteTotals: quoteTotals,
    itemAmount: itemAmount,
    won: won,
    round: round
  };

  global.KECCalc = KECCalc;
  if (typeof module !== 'undefined' && module.exports) module.exports = KECCalc;
})(typeof globalThis !== 'undefined' ? globalThis : this);
