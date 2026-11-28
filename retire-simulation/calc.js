/*!
 * calc.js — 은퇴자금·노후생활비 시뮬레이터 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.RetireCalc 로 노출합니다.
 *
 * 모델 (화면 고지와 동일)
 *  ① 적립기 — 지금부터 은퇴 나이까지
 *     · 매월 말에 '월 추가 저축액'을 넣고, 연평균 수익률을 월 단위로 환산해 매월 복리로 굴립니다.
 *         월 수익률 = (1 + 연수익률/100)^(1/12) − 1
 *     · 은퇴 시점 총자산 = 현재 은퇴자산의 운용수익 + 매월 저축 원금 + 저축의 운용수익
 *  ② 인출기 — 은퇴 나이부터 기대 수명까지 매월
 *     · 잔고에 은퇴 후 연평균 수익률을 적용한 뒤, 그 달의 연금수입을 더하고 생활비를 뺍니다.
 *     · 생활비는 '오늘 가치'로 입력받아 물가상승률만큼 매달 올립니다(명목 금액).
 *     · 연금(국민연금·퇴직연금·개인연금)도 같은 방식으로 물가에 연동해 오른다고 봅니다.
 *  ③ 연금
 *     · 국민연금: 입력한 예상 월수령액을 65세부터 기대 수명까지 받습니다(조기·연기 미반영).
 *       국민연금은 연금소득공제로 실제 부담이 거의 없어 세금을 빼지 않았습니다.
 *     · 퇴직연금·개인연금: 입력한 개시 나이(55세 이상)부터 기대 수명까지 받습니다.
 *       연금소득세는 수령 나이 기준 5.5%(70세 미만)·4.4%(70~79세)·3.3%(80세 이상)이고,
 *       연 1,500만원을 넘는 해에는 사적연금 전액에 16.5% 분리과세를 적용했습니다(종합과세 선택은 미반영).
 *         (소득세법 제129조제1항, 지방소득세 포함 / 제14조제3항제9호·제64조의4)
 *  ④ 판정
 *     · 자산 고갈 나이 = 잔고가 처음 0원 아래로 내려간 달의 나이
 *     · 적정 월 생활비 = 기대 수명까지 자산이 바닥나지 않는 가장 큰 '오늘 가치' 월 생활비
 *     · 필요 은퇴자산 = 희망 생활비를 기대 수명까지 쓰는 데 필요한 은퇴 시점 자산
 *     · 필요한 월 저축액 = 필요 은퇴자산에 닿는 가장 작은 월 추가 저축액
 *
 * 단순화한 부분
 *  - 수익률·물가상승률이 매년 똑같다고 가정합니다. 실제 수익률은 해마다 크게 달라집니다.
 *  - 세금은 연금소득세만 반영했습니다. 이자·배당소득세, 건강보험료, 주택연금, 상속·증여는 넣지 않았습니다.
 *  - 퇴직금·퇴직연금 적립금은 '현재 은퇴자산'에 합쳐 넣는 것을 전제로 합니다.
 *    퇴직연금·개인연금의 월 수령액은 별도 연금수입으로만 반영해 자산과 겹치지 않게 했습니다.
 *  - 국민연금 조기수령(감액)·연기수령(증액), 배우자 연금, 기초연금은 반영하지 않았습니다.
 *  - 개인연금은 기대 수명까지 계속 받는다고 봤습니다(종신·확정기간 구분 없음).
 *  - 생활비는 매달 일정하게 쓰는 것으로 봤습니다(의료비·간병비 같은 시기별 변동 없음).
 *  - 원 단위 반올림으로 실제와 몇 원 차이가 날 수 있습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ───────────────────────────────────────────────── */
  var RULES = {
    npsAge: 65,                  // 국민연금 수령 개시 나이
    pensionMinAge: 55,           // 연금계좌 연금수령 개시 최소 나이
    privateThreshold: 15000000,  // 사적연금 분리과세 기준(연 1,500만원)
    privateSeparate: 16.5,       // 초과분 분리과세(지방소득세 포함)
    pensionTax: { '55': 5.5, '70': 4.4, '80': 3.3 }, // 연금소득세(지방소득세 포함)
    pensionTaxBand: { '55': '70세 미만', '70': '70~79세', '80': '80세 이상' },
    inflationMax: 10,
    ageMin: 18,
    ageMax: 90,
    lifeMin: 65,
    lifeMax: 110
  };

  var LIMITS = {
    age: 90,
    retireAge: 95,
    lifeExp: 110,
    assets: 10000000000,        // 현재 은퇴자산 100억
    saving: 100000000,          // 월 추가 저축 1억
    preReturn: 20,
    preReturnMin: -10,
    postReturn: 15,
    postReturnMin: -5,
    nps: 10000000,              // 국민연금 월 1,000만원
    pension: 10000000,          // 개인연금 월 1,000만원
    pensionStart: 80,
    living: 50000000,           // 월 생활비 5,000만원
    inflation: 10,
    searchLiving: 50000000      // 적정 생활비 탐색 상한(입력 상한과 동일)
  };

  var DEFAULTS = {
    age: 40,
    retireAge: 60,
    lifeExp: 90,
    assets: 50000000,
    saving: 500000,
    preReturn: 6,
    postReturn: 3.5,
    nps: 900000,
    pension: 500000,
    pensionStart: 55,
    living: 2400000,
    inflation: 2.2
  };

  var BANDS = [
    { key: 'pre', from: null, to: 55, group: 'early' },
    { key: 'b55', from: 55, to: 60, group: 'gap' },
    { key: 'b60', from: 60, to: 65, group: 'gap' },
    { key: 'b65', from: 65, to: 70, group: 'nps' },
    { key: 'b70', from: 70, to: 80, group: 'nps' },
    { key: 'b80', from: 80, to: null, group: 'nps' }
  ];

  var GROUP_LABEL = {
    early: '은퇴 직후 · 연금 전',
    gap: '국민연금 전 · 크레바스',
    nps: '국민연금 수령 (65세 이후)'
  };

  var GROUP_SHORT = {
    early: '은퇴 직후',
    gap: '국민연금 전',
    nps: '국민연금 수령'
  };

  var GROUP_NOTE = {
    early: '개인연금 개시 전이라 생활비를 자산에서만 꺼냅니다.',
    gap: '퇴직연금·개인연금은 나오지만 국민연금은 아직입니다.',
    nps: '국민연금이 더해져 자산에서 꺼내는 돈이 줄어듭니다.'
  };

  /* ── 공통 ─────────────────────────────────────────────────── */
  function num(v, fallback, min, max) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    if (!isFinite(n)) n = fallback;
    if (typeof min === 'number') n = Math.max(min, n);
    if (typeof max === 'number') n = Math.min(max, n);
    return n;
  }

  function monthlyRate(annualPct) {
    var a = 1 + annualPct / 100;
    if (a <= 0) return -1;
    return Math.pow(a, 1 / 12) - 1;
  }

  function normalize(input) {
    var o = input && typeof input === 'object' ? input : {};
    var age = Math.round(num(o.age, DEFAULTS.age, RULES.ageMin, RULES.ageMax));
    var retireAge = Math.round(num(o.retireAge, DEFAULTS.retireAge, age, LIMITS.retireAge));
    var lifeExp = Math.round(num(o.lifeExp, DEFAULTS.lifeExp, RULES.lifeMin, RULES.lifeMax));
    if (lifeExp <= retireAge) lifeExp = Math.min(LIMITS.lifeExp, Math.max(RULES.lifeMin, retireAge + 1));
    var pensionStart = Math.round(num(o.pensionStart, DEFAULTS.pensionStart,
      RULES.pensionMinAge, LIMITS.pensionStart));

    return {
      age: age,
      retireAge: retireAge,
      lifeExp: lifeExp,
      assets: num(o.assets, DEFAULTS.assets, 0, LIMITS.assets),
      saving: num(o.saving, DEFAULTS.saving, 0, LIMITS.saving),
      preReturn: num(o.preReturn, DEFAULTS.preReturn, LIMITS.preReturnMin, LIMITS.preReturn),
      postReturn: num(o.postReturn, DEFAULTS.postReturn, LIMITS.postReturnMin, LIMITS.postReturn),
      nps: num(o.nps, DEFAULTS.nps, 0, LIMITS.nps),
      pension: num(o.pension, DEFAULTS.pension, 0, LIMITS.pension),
      pensionStart: pensionStart,
      living: num(o.living, DEFAULTS.living, 0, LIMITS.living),
      inflation: num(o.inflation, DEFAULTS.inflation, 0, LIMITS.inflation)
    };
  }

  /** 수령 나이 → 연금소득세율(%) */
  function pensionTaxRate(age) {
    if (age >= 80) return RULES.pensionTax['80'];
    if (age >= 70) return RULES.pensionTax['70'];
    return RULES.pensionTax['55'];
  }

  function pensionTaxBand(age) {
    if (age >= 80) return RULES.pensionTaxBand['80'];
    if (age >= 70) return RULES.pensionTaxBand['70'];
    return RULES.pensionTaxBand['55'];
  }

  /**
   * 연간 사적연금 수령액의 연금소득세
   *  - 연 1,500만원 이하: 나이별 5.5%·4.4%·3.3% 분리과세로 종결
   *  - 연 1,500만원 초과: 그해 사적연금 전액이 종합과세 또는 16.5% 분리과세 대상
   *    (소득세법 제14조제3항제9호·제64조의4). 계산기는 16.5% 분리과세를 선택한 것으로 봅니다.
   */
  function annualPensionTax(grossAnnual, age) {
    var g = Math.max(0, grossAnnual);
    if (g <= RULES.privateThreshold) return g * pensionTaxRate(age) / 100;
    return g * RULES.privateSeparate / 100;
  }

  function inflate(value, inflationPct, years) {
    return value * Math.pow(1 + inflationPct / 100, years);
  }

  /* ── 1. 적립기 ────────────────────────────────────────────── */
  function accumulateCore(o) {
    var months = Math.round((o.retireAge - o.age) * 12);
    var rm = monthlyRate(o.preReturn);
    var bal = o.assets;
    var contributed = o.assets;
    for (var m = 0; m < months; m++) {
      bal *= (1 + rm);
      bal += o.saving;
      contributed += o.saving;
    }
    return {
      months: months,
      assets: bal,
      contributed: contributed,
      savingTotal: o.saving * months,
      gain: bal - contributed
    };
  }

  /* ── 2. 인출기 ────────────────────────────────────────────── */
  function bandKeyFor(age) {
    if (age < 55) return 'pre';
    if (age < 60) return 'b55';
    if (age < 65) return 'b60';
    if (age < 70) return 'b65';
    if (age < 80) return 'b70';
    return 'b80';
  }

  function bandLabel(from, to, key) {
    if (key === 'b80') return from + '세 이후';
    if (to - from === 1) return from + '세';
    return from + '~' + (to - 1) + '세';
  }

  /**
   * 은퇴 시점 잔고 startAssets 로 livingReal(오늘 가치 월 생활비)을 쓰며 기대 수명까지 시뮬레이션
   * @param {object} o 정규화된 입력
   * @param {number} startAssets 은퇴 시점 잔고
   * @param {number} livingReal 오늘 가치 월 생활비
   * @param {boolean} detail 연차 행·구간 표를 만들지 여부
   */
  function runDecum(o, startAssets, livingReal, detail) {
    var months = Math.round((o.lifeExp - o.retireAge) * 12);
    var rm = monthlyRate(o.postReturn);
    var penBegin = Math.max(o.pensionStart, o.retireAge);
    var bal = startAssets;
    var minBal = startAssets;
    var depletionAge = null;
    var cumulativeShortfall = 0;
    var shortfallMonths = 0;
    var rows = [];
    var bandAgg = {};
    var year = null;
    var firstMonth = null;
    var at65 = null;

    if (detail) {
      BANDS.forEach(function (b) {
        var from = Math.max(o.retireAge, b.from === null ? o.retireAge : b.from);
        var to = Math.min(o.lifeExp, b.to === null ? o.lifeExp : b.to);
        if (to > from) {
          bandAgg[b.key] = {
            key: b.key, group: b.group, from: from, to: to, months: 0,
            income: 0, cost: 0, withdraw: 0, startBalance: null, endBalance: null,
            nps: 0, pension: 0, pensionTax: 0
          };
        }
      });
    }

    for (var m = 1; m <= months; m++) {
      var ageAt = o.retireAge + (m - 1) / 12;
      var yearsFromNow = (o.retireAge - o.age) + (m - 1) / 12;
      var infl = inflate(1, o.inflation, yearsFromNow);

      bal *= (1 + rm);

      var living = livingReal * infl;
      var nps = ageAt >= RULES.npsAge - 1e-9 ? o.nps * infl : 0;
      var penGross = ageAt >= penBegin - 1e-9 ? o.pension * infl : 0;
      var penTax = penGross > 0 ? annualPensionTax(penGross * 12, ageAt) / 12 : 0;
      var penNet = penGross - penTax;
      var income = nps + penNet;
      var withdraw = living - income;

      bal += income - living;
      if (bal < 0) {
        if (depletionAge === null) depletionAge = ageAt;
        bal = 0; // 자산이 바닥난 뒤에는 마이너스 잔고에 수익률을 적용하지 않습니다
      }
      if (bal < minBal) minBal = bal;
      if (depletionAge !== null && withdraw > 0) {
        cumulativeShortfall += withdraw;
        shortfallMonths += 1;
      }

      if (m === 1) {
        firstMonth = {
          age: ageAt, living: living, income: income,
          nps: nps, pensionNet: penNet, withdraw: withdraw, balance: bal
        };
      }
      if (at65 === null && ageAt >= RULES.npsAge - 1e-9) {
        at65 = {
          age: ageAt, living: living, income: income,
          nps: nps, pensionNet: penNet, withdraw: withdraw, balance: bal, infl: infl
        };
      }

      /* 연차 집계 */
      if (detail) {
        if (!year) {
          year = {
            startAge: o.retireAge + Math.floor((m - 1) / 12),
            income: 0, cost: 0, withdraw: 0, nps: 0, pension: 0, pensionTax: 0
          };
        }
        year.income += income;
        year.cost += living;
        year.withdraw += withdraw;
        year.nps += nps;
        year.pension += penNet;
        year.pensionTax += penTax;

        var bk = bandKeyFor(ageAt);
        var b = bandAgg[bk];
        if (b) {
          b.months += 1;
          b.income += income;
          b.cost += living;
          b.withdraw += withdraw;
          b.nps += nps;
          b.pension += penNet;
          b.pensionTax += penTax;
          b.endBalance = bal;
        }

        if (m % 12 === 0) {
          rows.push({
            age: Math.round(o.retireAge + m / 12),
            year: m / 12,
            band: bk,
            income: year.income,
            cost: year.cost,
            withdraw: year.withdraw,
            nps: year.nps,
            pension: year.pension,
            pensionTax: year.pensionTax,
            endBalance: bal
          });
          year = null;
        }
      }
    }

    var result = {
      months: months,
      startAssets: startAssets,
      livingReal: livingReal,
      endBalance: bal,
      minBalance: minBal,
      depletionAge: depletionAge,
      cumulativeShortfall: cumulativeShortfall,
      shortfallMonths: shortfallMonths,
      firstMonth: firstMonth,
      at65: at65,
      rows: rows,
      bands: [],
      groups: []
    };

    if (detail) {
      var order = BANDS.map(function (b) { return b.key; });
      order.forEach(function (key) {
        var b = bandAgg[key];
        if (!b) return;
        /* 구간 시작 잔고 = 이전 구간 기말 잔고(첫 구간은 은퇴 시점 잔고) */
        result.bands.push(b);
      });
      var prevEnd = startAssets;
      result.bands.forEach(function (b) {
        b.startBalance = prevEnd;
        prevEnd = b.endBalance;
        b.incomeMonthly = b.months ? b.income / b.months : 0;
        b.costMonthly = b.months ? b.cost / b.months : 0;
        b.withdrawMonthly = b.months ? b.withdraw / b.months : 0;
        b.years = b.months / 12;
        b.label = bandLabel(b.from, b.to, b.key);
        b.groupLabel = GROUP_LABEL[b.group];
        b.note = GROUP_NOTE[b.group];
      });

      ['early', 'gap', 'nps'].forEach(function (gk) {
        var list = result.bands.filter(function (b) { return b.group === gk; });
        if (!list.length) return;
        var agg = {
          key: gk, label: GROUP_LABEL[gk], short: GROUP_SHORT[gk], note: GROUP_NOTE[gk],
          from: list[0].from, to: list[list.length - 1].to,
          months: 0, income: 0, cost: 0, withdraw: 0,
          startBalance: list[0].startBalance, endBalance: list[list.length - 1].endBalance
        };
        list.forEach(function (b) {
          agg.months += b.months;
          agg.income += b.income;
          agg.cost += b.cost;
          agg.withdraw += b.withdraw;
        });
        agg.years = agg.months / 12;
        agg.incomeMonthly = agg.months ? agg.income / agg.months : 0;
        agg.costMonthly = agg.months ? agg.cost / agg.months : 0;
        agg.withdrawMonthly = agg.months ? agg.withdraw / agg.months : 0;
        agg.spanLabel = gk === 'nps'
          ? RULES.npsAge + '세 이후'
          : (agg.to - agg.from === 1 ? agg.from + '세' : agg.from + '~' + (agg.to - 1) + '세');
        result.groups.push(agg);
      });
    }

    return result;
  }

  /* ── 3. 역산 ──────────────────────────────────────────────── */
  /** 기대 수명까지 자산이 바닥나지 않는 가장 큰 '오늘 가치' 월 생활비 */
  function maxLivingFor(o, startAssets) {
    var lo = 0;
    var hi = LIMITS.searchLiving;
    var test = runDecum(o, startAssets, hi, false);
    if (test.depletionAge === null) return { value: hi, capped: true };
    for (var i = 0; i < 64; i++) {
      var mid = (lo + hi) / 2;
      var r = runDecum(o, startAssets, mid, false);
      if (r.depletionAge === null) lo = mid;
      else hi = mid;
    }
    return { value: lo, capped: false };
  }

  /** 희망 생활비를 기대 수명까지 쓰는 데 필요한 은퇴 시점 자산 */
  function neededAssetsFor(o, livingReal) {
    if (livingReal <= 0) return 0;
    var lo = 0;
    var years = Math.max(1, o.lifeExp - o.retireAge);
    /* 물가에 연동된 생활비를 수명까지 다 더한 값의 5배를 상한으로 잡습니다
       (수익률이 마이너스여도 닿는 범위, 아니면 null) */
    var total = 0;
    for (var y = 0; y < years; y++) total += livingReal * 12 * inflate(1, o.inflation, y);
    var hi = total * 5 + 100000000;
    var test = runDecum(o, hi, livingReal, false);
    if (test.depletionAge !== null) return null; // 상한에서도 부족(비정상 입력)
    for (var i = 0; i < 64; i++) {
      var mid = (lo + hi) / 2;
      var r = runDecum(o, mid, livingReal, false);
      if (r.depletionAge === null) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  /** 필요 은퇴자산에 닿는 가장 작은 월 추가 저축액 */
  function requiredSavingFor(o, targetAssets) {
    if (!(targetAssets > 0)) return 0;
    if (accumulateCore(o).assets >= targetAssets) return 0;
    var hi = LIMITS.saving;
    if (accumulateCore(Object.assign({}, o, { saving: hi })).assets < targetAssets) return null;
    var lo = 0;
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      if (accumulateCore(Object.assign({}, o, { saving: mid })).assets >= targetAssets) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  /* ── 4. 전체 시뮬레이션 ───────────────────────────────────── */
  function simulate(input) {
    var o = normalize(input);
    var acc = accumulateCore(o);
    var dec = runDecum(o, acc.assets, o.living, true);
    var maxLiving = maxLivingFor(o, acc.assets);
    var needed = neededAssetsFor(o, o.living);
    var requiredSaving = needed === null ? null : requiredSavingFor(o, needed);
    var yearsAfterRetire = o.lifeExp - o.retireAge;
    var endReal = dec.endBalance / Math.pow(1 + o.inflation / 100, o.lifeExp - o.age);

    var first = dec.firstMonth || {
      age: o.retireAge, living: o.living, income: 0, nps: 0, pensionNet: 0, withdraw: o.living, balance: acc.assets
    };
    var at65 = dec.at65;
    var gap = null;
    dec.groups.forEach(function (g) { if (g.key === 'gap') gap = g; });

    return {
      input: o,
      yearsToRetire: o.retireAge - o.age,
      yearsAfterRetire: yearsAfterRetire,
      monthsToRetire: acc.months,

      /* 적립기 */
      retirementAssets: acc.assets,
      retirementAssetsReal: acc.assets / Math.pow(1 + o.inflation / 100, Math.max(0, o.retireAge - o.age)),
      contributed: acc.contributed,
      savingTotal: acc.savingTotal,
      gain: acc.gain,
      gainShare: acc.assets > 0 ? (acc.gain / acc.assets) * 100 : 0,

      /* 인출기 */
      depletionAge: dec.depletionAge,
      survives: dec.depletionAge === null,
      endBalance: dec.endBalance,
      endBalanceReal: endReal,
      yearsWithoutAssets: dec.depletionAge === null ? 0 : Math.max(0, o.lifeExp - dec.depletionAge),
      cumulativeShortfall: dec.cumulativeShortfall,
      shortfallMonthlyAvg: dec.shortfallMonths ? dec.cumulativeShortfall / dec.shortfallMonths : 0,
      minBalance: dec.minBalance,

      /* 은퇴 직후·65세 현금흐름 */
      livingAtRetire: first.living,
      incomeAtRetire: first.income,
      withdrawAtRetire: first.withdraw,
      npsAt65: at65 ? at65.nps : 0,
      pensionNetAt65: at65 ? at65.pensionNet : 0,
      incomeAt65: at65 ? at65.income : 0,
      livingAt65: at65 ? at65.living : 0,
      withdrawAt65: at65 ? at65.withdraw : 0,
      coverage65: at65 && at65.living > 0 ? (at65.income / at65.living) * 100 : 0,
      pensionTaxBandAtRetire: penStartLabel(o),

      /* 국민연금 공백(크레바스) 구간 */
      gapYears: gap ? gap.years : 0,
      gapSpanLabel: gap ? gap.spanLabel : '',
      gapCostMonthly: gap ? gap.costMonthly : 0,
      gapIncomeMonthly: gap ? gap.incomeMonthly : 0,
      gapWithdrawMonthly: gap ? gap.withdrawMonthly : 0,
      gapTotalCost: gap ? gap.cost : 0,
      gapTotalWithdraw: gap ? gap.withdraw : 0,

      /* 적정 생활비·필요 자산 */
      maxLivingCost: maxLiving.value,
      maxLivingCapped: maxLiving.capped,
      maxLivingNominalAtRetire: inflate(maxLiving.value, o.inflation, Math.max(0, o.retireAge - o.age)),
      livingRatio: o.living > 0 ? (maxLiving.value / o.living) * 100 : 0,
      livingGap: maxLiving.value - o.living,
      neededAssets: needed,
      assetGap: needed === null ? null : needed - acc.assets,
      requiredSaving: requiredSaving,

      bands: dec.bands,
      groups: dec.groups,
      rows: dec.rows
    };
  }

  function penStartLabel(o) {
    var start = Math.max(o.pensionStart, o.retireAge);
    return pensionTaxBand(start) + ' ' + pensionTaxRate(start) + '%';
  }

  /* ── 5. 생활비 수준별 표 ─────────────────────────────────── */
  function livingTable(input) {
    var o = normalize(input);
    var acc = accumulateCore(o);
    var levels = [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2];
    return levels.map(function (ratio) {
      var value = o.living * ratio;
      var dec = runDecum(o, acc.assets, value, false);
      var need = neededAssetsFor(o, value);
      return {
        ratio: ratio,
        pct: Math.round(ratio * 100),
        living: value,
        depletionAge: dec.depletionAge,
        survives: dec.depletionAge === null,
        endBalance: dec.endBalance,
        neededAssets: need,
        gap: need === null ? null : need - acc.assets
      };
    });
  }

  /* ── 6. 은퇴 나이별 표 ──────────────────────────────────── */
  function retireAgeTable(input) {
    var o = normalize(input);
    var list = [55, 58, 60, 63, 65].filter(function (a) { return a >= o.age && a < o.lifeExp; });
    return list.map(function (a) {
      var opt = Object.assign({}, o, { retireAge: a });
      var acc = accumulateCore(opt);
      var dec = runDecum(opt, acc.assets, opt.living, false);
      return {
        retireAge: a,
        assets: acc.assets,
        contributed: acc.contributed,
        depletionAge: dec.depletionAge,
        survives: dec.depletionAge === null,
        yearsAfter: opt.lifeExp - a
      };
    });
  }

  /* ── 내보내기 ─────────────────────────────────────────────── */
  var api = {
    DATA_DATE: DATA_DATE,
    RULES: RULES,
    LIMITS: LIMITS,
    DEFAULTS: DEFAULTS,
    GROUP_LABEL: GROUP_LABEL,
    GROUP_NOTE: GROUP_NOTE,
    monthlyRate: monthlyRate,
    normalize: normalize,
    pensionTaxRate: pensionTaxRate,
    pensionTaxBand: pensionTaxBand,
    annualPensionTax: annualPensionTax,
    inflate: inflate,
    accumulate: accumulateCore,
    runDecum: runDecum,
    maxLivingFor: maxLivingFor,
    neededAssetsFor: neededAssetsFor,
    requiredSavingFor: requiredSavingFor,
    simulate: simulate,
    livingTable: livingTable,
    retireAgeTable: retireAgeTable
  };

  root.RetireCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
