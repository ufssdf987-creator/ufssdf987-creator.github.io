/*!
 * MRCalc — 건강보험 본인부담상한제 · 실손보험 계산 엔진 (2026년 진료분 확정 상한액 + 2027년 진료분 안내)
 * ------------------------------------------------------------
 * DOM에 의존하지 않는 순수 모듈입니다. 브라우저(app.js)와 테스트(QuickJS)가 같은 코드를 씁니다.
 *
 * 기준 확인일: 2027-01-03
 *  - 계산 엔진은 확정 금액이 있는 **2026년 진료분**(2026.1.1.~12.31., 2027년 8월경 정산) 기준입니다.
 *  - 국민건강보험법 제44조 제2항·제3항, 같은 법 시행령 제19조(본인부담상한제)
 *      · 상한액: 시행령 별표 3. 2024년 금액표 + 2025년 이후 「전년도 금액 × (1 + 전국소비자물가변동률),
 *        변동률 5% 상한, 1만원 미만 버림」 → 2026년 금액은 공단 안내(2026.1.6.) 값
 *        (1분위 90만~10분위 843만원, 요양병원 120일 초과 143만~1,096만원)
 *      · 2027년 진료분 상한액은 **2027-01-03 현재 고시 전**입니다. 같은 산식에 2026년 전국소비자물가
 *        변동률 2.7%(국가데이터처 2026-12-31 발표)를 넣으면 92·115·177·334·458·550·865만원
 *        (요양병원 120일 초과 146·185·251·414·595·716·1,125만원) — 확정이 아닌 계산값이며
 *        RULES.pending2027 에만 두고 확정 전에는 계산에 사용하지 않습니다. 고시되면 상수만 교체.
 *      · 산정 대상: 연간 건강보험 본인일부부담금 총액 (비급여·선별급여·전액본인부담·상급병실료·
 *        추나요법·경증 상급종합 외래·90% 부담 응급·연 300회(2026년 진료분은 365회) 초과 외래 등은 제외)
 *      · 2027.1.1. 시행 국민건강보험법 시행령 별표 2 제5호의2(대통령령 제36675호, 2026.9.15.):
 *        연간 외래진료 횟수 300회 초과 → 그 초과 외래진료 요양급여비용 총액의 90% 본인부담
 *        (2026년 진료분까지는 365회 초과). 이 90% 부담분은 시행령 제19조 제3항 제4호의2에 따라
 *        본인부담상한제 합산에서 빠집니다. 예외(같은 호): 아동(대통령령 제37051호, 2026.12.31. —
 *        18세에 도달하는 날이 속하는 연도의 12월 31일까지), 임산부(임신 중인 날이 속하는 연도),
 *        출산 후 6개월이 되는 날이 속하는 연도까지, 장애인·희귀난치성질환자·중증질환자 등
 *        (보건복지부고시 제2026-259호, 2027.1.1. 시행)
 *      · 의료비 세액공제(소득세법 제59조의4 제2항)는 2027년 개정 없음: 15%(미숙아·선천성이상아 20%,
 *        난임시술 30%), 총급여액의 3% 초과분, 일반 의료비 연 700만원 한도 — 이 앱(상한제·실손) 계산에는 쓰지 않음
 *      · 요양병원 입원 기간이 같은 해 120일을 초과하면 별표 3의 「120일 초과 입원」 칸을 씁니다
 *      · 사전급여: 같은 요양기관 본인부담금이 그해 최고상한액(2026년 843만원)을 넘으면 병원이 공단에 청구.
 *        요양병원은 2020년부터 사전급여 제외. 요양병원 120일 초과로 상한액이 올라가면 사전급여분을 환수할 수 있음
 *  - 실손의료보험 표준약관(2026년 시행본)·금융위원회 보도자료(3·4세대 2021.6.29., 5세대 2026.5.6.)
 *      · 1세대(~2009.9): 손보 0%·생보 20% / 2세대(2009.10~2017.3): 급여 10%·비급여 20%
 *      · 3세대(2017.4~2021.6): 급여 10~20%·비급여 20%(3대 특약 30%), 통원 최소 1~2만원
 *      · 4세대(2021.7~2026.5.5): 급여 20%·비급여 30%, 통원 급여 1·2만원·비급여 3만원
 *      · 5세대(2026.5.6~): 급여 20%, 비급여 중증 30%·비중증 50%
 *      · 실손은 본인부담상한제로 돌려받은 금액을 빼고 보상합니다(중복보상 금지)
 *
 * 모든 결과는 참고용 모의 계산입니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.MRCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ────────────────────────────────────────────────────────────
   * 1. 2026년 기준값
   * ──────────────────────────────────────────────────────────── */
  var BANDS = [
    { key: "b1", label: "1분위", people: "1분위", normal: 900000, nursing: 1430000, prevNormal: 890000, prevNursing: 1410000 },
    { key: "b2", label: "2~3분위", people: "2~3분위", normal: 1120000, nursing: 1810000, prevNormal: 1100000, prevNursing: 1780000 },
    { key: "b3", label: "4~5분위", people: "4~5분위", normal: 1730000, nursing: 2450000, prevNormal: 1700000, prevNursing: 2400000 },
    { key: "b4", label: "6~7분위", people: "6~7분위", normal: 3260000, nursing: 4040000, prevNormal: 3200000, prevNursing: 3960000 },
    { key: "b5", label: "8분위", people: "8분위", normal: 4460000, nursing: 5800000, prevNormal: 4370000, prevNursing: 5690000 },
    { key: "b6", label: "9분위", people: "9분위", normal: 5360000, nursing: 6980000, prevNormal: 5250000, prevNursing: 6840000 },
    { key: "b7", label: "10분위", people: "10분위", normal: 8430000, nursing: 10960000, prevNormal: 8260000, prevNursing: 10740000 }
  ];

  var GENS = [
    {
      key: "g1",
      name: "1세대 구실손",
      short: "1세대",
      era: "~2009.9",
      benefitSelf: 0,
      nonBenefitSelf: 0,
      dedBenefit: { clinic: 0, general: 0 },
      dedNonBenefit: 0,
      inpatientCap: 0,
      capScope: "none",
      note: "손해보험사 계약은 자기부담 0%(전액 보상)가 기본, 생명보험사는 급여·비급여 20%가 일반적입니다."
    },
    {
      key: "g2",
      name: "2세대 표준화",
      short: "2세대",
      era: "2009.10~2017.3",
      benefitSelf: 0.10,
      nonBenefitSelf: 0.20,
      dedBenefit: { clinic: 10000, general: 20000 },
      dedNonBenefit: 0,
      inpatientCap: 2000000,
      capScope: "both",
      note: "급여 10%(표준형 20%)·비급여 20%. 통원은 병원 규모별 1만~2만원과 20% 중 큰 금액을 뺍니다."
    },
    {
      key: "g3",
      name: "3세대 착한실손",
      short: "3세대",
      era: "2017.4~2021.6",
      benefitSelf: 0.20,
      nonBenefitSelf: 0.30,
      dedBenefit: { clinic: 10000, general: 20000 },
      dedNonBenefit: 20000,
      inpatientCap: 2000000,
      capScope: "both",
      note: "급여 10% 또는 20%(선택형), 비급여 20%(도수·주사·MRI 3대 특약 30%). 통원 최소 1~2만원."
    },
    {
      key: "g4",
      name: "4세대 실손",
      short: "4세대",
      era: "2021.7~2026.5.5",
      benefitSelf: 0.20,
      nonBenefitSelf: 0.30,
      dedBenefit: { clinic: 10000, general: 20000 },
      dedNonBenefit: 30000,
      inpatientCap: 2000000,
      capScope: "benefit",
      note: "급여 20%·비급여 30%. 급여 입원 자기부담은 연 200만원까지만 부담합니다."
    },
    {
      key: "g5",
      name: "5세대 실손",
      short: "5세대",
      era: "2026.5.6~",
      benefitSelf: 0.20,
      nonBenefitSelf: 0.30,
      nonBenefitSevereSelf: 0.30,
      nonBenefitMildSelf: 0.50,
      dedBenefit: { clinic: 10000, general: 20000 },
      dedNonBenefit: 30000,
      dedNonBenefitMild: 50000,
      inpatientCap: 5000000,
      capScope: "benefit",
      note: "급여 20%, 비급여는 중증 30%·비중증 50%. 상급·종합병원 급여 입원 자기부담은 연 500만원까지입니다."
    },
    {
      key: "g0",
      name: "미가입",
      short: "미가입",
      era: "실손 없음",
      benefitSelf: 0,
      nonBenefitSelf: 0,
      dedBenefit: { clinic: 0, general: 0 },
      dedNonBenefit: 0,
      inpatientCap: 0,
      capScope: "none",
      note: "실손보험이 없으면 상한제 환급 뒤 남은 금액을 모두 본인이 부담합니다."
    }
  ];

  var RULES = {
    year: 2026,                 /* 계산 엔진 = 확정 상한액이 있는 2026년 진료분 */
    verifiedAt: "2027-01-03",
    nursingDays: 120,
    maxCap: 8430000,
    maxCapNursing: 10960000,

    /* 2027년 진료분 — 상한액 고시 전(2027-01-03). 아래는 확정값이 아니라 별표 3 산식 계산값입니다. */
    pending2027: {
      year: 2027,
      status: "고시 전",
      cpi: 0.027,               /* 2026년 전국소비자물가변동률 2.7% (국가데이터처 2026-12-31.) */
      cpiSource: "국가데이터처 2026년 12월 및 연간 소비자물가동향(2026-12-31.)",
      basis: "국민건강보험법 시행령 별표 3 — 전년도 금액 × (1 + 전국소비자물가변동률), 물가 5% 상한, 1만원 미만 버림",
      note: "2027년 1월 초 보건복지부 고시·공단 안내로 확정되면 갱신합니다.",
      bands: [
        { key: "b1", normal: 920000, nursing: 1460000 },
        { key: "b2", normal: 1150000, nursing: 1850000 },
        { key: "b3", normal: 1770000, nursing: 2510000 },
        { key: "b4", normal: 3340000, nursing: 4140000 },
        { key: "b5", normal: 4580000, nursing: 5950000 },
        { key: "b6", normal: 5500000, nursing: 7160000 },
        { key: "b7", normal: 8650000, nursing: 11250000 }
      ]
    },

    /* 연간 외래진료 횟수 기준 — 별표 2 제5호의2: 초과 외래진료는 요양급여비용 총액의 90% 본인부담, 상한제 합산 제외 */
    outpatientLimit: {
      "2026": 365,
      "2027": 300,
      rate: 0.90,
      note: "연 300회 초과(2027년 진료분부터) 외래진료는 요양급여비용 총액의 90%를 본인이 부담하고 본인부담상한제 합산에서 빠집니다. 아동(18세 도달 연도 12/31까지)·임산부·출산 후 6개월 등은 예외입니다."
    },

    /* 2024년 별표 3 금액표 (이후 연도는 물가 반영 계산식) */
    table2024: [
      { band: "b1", normal: 870000, nursing: 1380000 },
      { band: "b2", normal: 1080000, nursing: 1740000 },
      { band: "b3", normal: 1670000, nursing: 2350000 },
      { band: "b4", normal: 3130000, nursing: 3880000 },
      { band: "b5", normal: 4280000, nursing: 5570000 },
      { band: "b6", normal: 5140000, nursing: 6690000 },
      { band: "b7", normal: 8080000, nursing: 10500000 }
    ],

    /*
     * 상한액기준보험료 구간 경계 — 보건복지부 고시 제2026-126호(2025년 진료분).
     * 2026년 진료분 기준보험료는 2027년 8월경 확정·고시되므로, 분위를 짐작할 때만 씁니다.
     */
    baseRefYear: 2025,
    baseRefNotice: "보건복지부 고시 제2026-126호",
    baseRef: {
      work: [57790, 86290, 114100, 163860, 206620, 282570],
      region: [13850, 19780, 34520, 93970, 135360, 217540]
    },

    /* 실손 통원 최소 공제 — 병원 규모 */
    hospital: {
      clinic: { name: "의원·병원", ded: 10000 },
      general: { name: "종합·상급종합", ded: 20000 }
    },

    /* 실손 보상에서 빠지는 대표 항목 (안내용) */
    excludedFromCap: [
      { name: "비급여 진료비", note: "건강보험이 적용되지 않는 진료비. 상한제 산정에 들어가지 않습니다." },
      { name: "선별급여·전액본인부담", note: "임플란트, 비급여 주사처럼 전액 환자가 내는 항목은 빠집니다." },
      { name: "2·3인실 상급병실료", note: "입원료 차액은 상한제 대상이 아닙니다(장애인 의료재활 요양병원 제외)." },
      { name: "추나요법 본인부담금", note: "별도 관리 항목이라 합산에서 빠집니다." },
      { name: "경증질환 상급종합 외래", note: "경증으로 상급종합병원 외래를 이용한 진료분. 임신부·6세 미만 등은 예외입니다." },
      { name: "90% 부담 응급실 진료", note: "경증·비응급으로 응급실에서 본인부담 90%가 적용된 진료분." },
      { name: "연 365회(2027년부터 300회) 초과 외래", note: "과다의료이용자에게 90%가 적용된 초과 외래분. 2027년 진료분부터 연 300회 초과로 기준이 강화되며(아동·임산부 등 예외) 상한제 합산에서 빠집니다." },
      { name: "의료비 지원금", note: "국가·지자체에서 받은 의료비 지원금은 본인 부담으로 보지 않습니다." }
    ]
  };

  var LIMITS = {
    money: { min: 0, max: 100000000, step: 10000 },
    premium: { min: 0, max: 1000000, step: 1000 },
    days: { min: 0, max: 366, step: 1 }
  };

  function num(v) {
    var n = typeof v === "number" ? v : parseFloat(v);
    return isFinite(n) ? n : 0;
  }

  function money(v) {
    var n = Math.round(num(v));
    if (n < 0) return 0;
    return Math.min(LIMITS.money.max, n);
  }

  function clampDays(v) {
    var n = Math.floor(num(v));
    if (!isFinite(n) || n < 0) return 0;
    return Math.min(RULES.nursingDays + 100, n);
  }

  function bandOf(key) {
    for (var i = 0; i < BANDS.length; i++) {
      if (BANDS[i].key === key) return BANDS[i];
    }
    return BANDS[3];
  }

  function bandIndex(key) {
    for (var i = 0; i < BANDS.length; i++) {
      if (BANDS[i].key === key) return i;
    }
    return 3;
  }

  function genOf(key) {
    for (var i = 0; i < GENS.length; i++) {
      if (GENS[i].key === key) return GENS[i];
    }
    return GENS[3];
  }

  /* ────────────────────────────────────────────────────────────
   * 2. 상한액·분위
   * ──────────────────────────────────────────────────────────── */
  /** 요양병원 입원일수로 어느 칸(일반/120일 초과)을 볼지 정합니다. */
  function isNursingOver(days) {
    return clampDays(days) > RULES.nursingDays;
  }

  /** 2027년 진료분 상한액 계산값(고시 전) — 확정값이 아니므로 안내 표에만 씁니다. */
  function pending2027Of(bandKey, nursingDays) {
    var band = bandOf(bandKey);
    var over = isNursingOver(nursingDays);
    var list = RULES.pending2027.bands;
    var row = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === band.key) { row = list[i]; break; }
    }
    if (!row) row = list[3];
    return {
      band: band.key,
      label: band.label,
      nursing: over,
      amount: over ? row.nursing : row.normal,
      normal: row.normal,
      nursingAmount: row.nursing,
      estimate: true,
      status: RULES.pending2027.status
    };
  }

  function ceilingOf(bandKey, nursingDays) {
    var band = bandOf(bandKey);
    var over = isNursingOver(nursingDays);
    return {
      band: band.key,
      label: band.label,
      nursing: over,
      amount: over ? band.nursing : band.normal,
      normal: band.normal,
      nursingAmount: band.nursing,
      prevNormal: band.prevNormal,
      prevNursing: band.prevNursing
    };
  }

  /**
   * 월 건강보험료(본인 부담분)로 분위를 짐작합니다.
   * type: 'work'(직장가입자·피부양자) | 'region'(지역가입자 세대)
   * 주의: 경계값은 2025년 진료분 기준보험료입니다. 2026년 진료분은 2027년에 확정됩니다.
   */
  function findBand(monthlyPremium, type) {
    var pay = Math.max(0, num(monthlyPremium));
    var kind = type === "region" ? "region" : "work";
    var edges = RULES.baseRef[kind];
    var i = 0;
    for (i = 0; i < edges.length; i++) {
      if (pay <= edges[i]) break;
    }
    var band = BANDS[Math.min(i, BANDS.length - 1)];
    var upper = i < edges.length ? edges[i] : null;
    var lower = i > 0 ? edges[i - 1] : 0;
    return {
      type: kind,
      band: band.key,
      label: band.label,
      index: bandIndex(band.key),
      lower: lower,
      upper: upper,
      normal: band.normal,
      nursing: band.nursing,
      monthlyPremium: pay,
      nextEdge: upper === null ? null : upper + 1
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 3. 본인부담상한제
   * ──────────────────────────────────────────────────────────── */
  /**
   * capPlan(o)
   *  o = { band, nursingDays, benefitInpatient, benefitOutpatient, excluded, prepaid }
   *   - benefitInpatient/Outpatient : 급여(건강보험 적용) 본인부담금. 영수증의 '본인부담금' 합계
   *   - excluded   : 그중 상한제 산정에서 빠지는 금액(상급병실료·선별급여·추나 등)
   *   - prepaid    : 사전급여로 병원에서 이미 감면받은 금액 (선택)
   */
  function capPlan(o) {
    o = o || {};
    var band = bandOf(o.band);
    var days = clampDays(o.nursingDays);
    var over = isNursingOver(days);
    var ceiling = over ? band.nursing : band.normal;

    var inpatient = money(o.benefitInpatient);
    var outpatient = money(o.benefitOutpatient);
    var benefit = inpatient + outpatient;
    var excluded = Math.min(benefit, money(o.excluded));
    var eligible = Math.max(0, benefit - excluded);

    var excess = Math.max(0, eligible - ceiling);
    var prepaid = Math.min(eligible, money(o.prepaid));
    var postRefund = Math.max(0, excess - prepaid);
    var clawback = Math.max(0, prepaid - excess);
    var cappedPay = Math.max(0, eligible - excess); /* = min(eligible, ceiling) */

    var ratio = eligible > 0 ? excess / eligible : 0;

    return {
      band: band.key,
      bandLabel: band.label,
      nursingDays: days,
      nursingOver: over,
      ceiling: ceiling,
      normalCeiling: band.normal,
      nursingCeiling: band.nursing,
      benefit: benefit,
      benefitInpatient: inpatient,
      benefitOutpatient: outpatient,
      excluded: excluded,
      eligible: eligible,
      excess: excess,
      prepaid: prepaid,
      postRefund: postRefund,
      clawback: clawback,
      cappedPay: cappedPay,
      refundRatio: ratio,
      target: excess > 0,
      /* 상한제를 적용한 뒤 남는 급여 본인부담 (실손 보상 대상) */
      afterCapBenefit: cappedPay,
      byInpatient: {
        eligible: eligible * (benefit > 0 ? inpatient / benefit : 0),
        afterCap: cappedPay * (benefit > 0 ? inpatient / benefit : 0)
      },
      byOutpatient: {
        eligible: eligible * (benefit > 0 ? outpatient / benefit : 0),
        afterCap: cappedPay * (benefit > 0 ? outpatient / benefit : 0)
      }
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 4. 실손보험
   * ──────────────────────────────────────────────────────────── */
  /**
   * insurancePlan(o)
   *  o = { generation, severe, hospital, cap, nbInpatient, nbOutpatient }
   *   - cap : capPlan() 결과 (급여는 상한제 환급을 뺀 금액만 보상)
   *   - nbInpatient/nbOutpatient : 비급여 진료비 (상한제 대상 아님)
   *   - severe : 5세대에서 비급여가 중증(산정특례 등)인지
   */
  function insurancePlan(o) {
    o = o || {};
    var gen = genOf(o.generation);
    var cap = o.cap && o.cap.afterCapBenefit != null ? o.cap : capPlan({});
    var hospital = o.hospital === "general" ? "general" : "clinic";
    var dedB = gen.dedBenefit[hospital] || 0;
    var severe = !!o.severe;

    var nbIn = money(o.nbInpatient);
    var nbOut = money(o.nbOutpatient);

    if (gen.key === "g0") {
      var zeroTotal = cap.benefit + nbIn + nbOut;
      return {
        generation: gen.key,
        generationName: gen.name,
        generationShort: gen.short,
        era: gen.era,
        note: gen.note,
        severe: severe,
        hospital: hospital,
        hospitalName: RULES.hospital[hospital].name,
        benefitSelfRate: 0,
        nonBenefitSelfRate: 0,
        dedBenefit: 0,
        dedNonBenefit: 0,
        inpatientCap: 0,
        capRelief: 0,
        baseBenefit: 0,
        baseInpatient: 0,
        baseOutpatient: 0,
        benefitInPaid: 0,
        benefitOutPaid: 0,
        paidBenefit: 0,
        nbInPaid: 0,
        nbOutPaid: 0,
        paidNonBenefit: 0,
        paid: 0,
        selfPay: Math.max(0, zeroTotal - cap.excess),
        enrolled: false
      };
    }

    var nonBenefitRate = gen.nonBenefitSelf;
    var dedN = gen.dedNonBenefit;
    if (gen.key === "g5") {
      nonBenefitRate = severe ? gen.nonBenefitSevereSelf : gen.nonBenefitMildSelf;
      dedN = severe ? gen.dedNonBenefit : gen.dedNonBenefitMild;
    }

    /* 급여: 상한제 뒤 남은 본인부담만 보상 대상 */
    var baseIn = Math.max(0, cap.byInpatient.afterCap || 0);
    var baseOut = Math.max(0, cap.byOutpatient.afterCap || 0);

    var benefitInPaid = baseIn * (1 - gen.benefitSelf);
    var benefitOutPaid = Math.max(0, baseOut * (1 - gen.benefitSelf) - dedB);

    /* 입원 자기부담 상한 (2·3세대는 급여+비급여 합산, 4·5세대는 급여만) */
    var nbInPaid = nbIn * (1 - nonBenefitRate);
    var capRelief = 0;
    if (gen.inpatientCap > 0 && gen.capScope !== "none") {
      if (gen.capScope === "both") {
        var selfIn = (baseIn + nbIn) - (benefitInPaid + nbInPaid);
        if (selfIn > gen.inpatientCap) {
          capRelief = selfIn - gen.inpatientCap;
          var total = benefitInPaid + nbInPaid;
          var bShare = total > 0 ? benefitInPaid / total : 0;
          benefitInPaid += capRelief * bShare;
          nbInPaid += capRelief * (1 - bShare);
        }
      } else {
        var selfBenefitIn = baseIn - benefitInPaid;
        if (selfBenefitIn > gen.inpatientCap) {
          capRelief = selfBenefitIn - gen.inpatientCap;
          benefitInPaid += capRelief;
        }
      }
    }

    var nbOutPaid = Math.max(0, nbOut * (1 - nonBenefitRate) - dedN);

    benefitInPaid = Math.max(0, benefitInPaid);
    nbInPaid = Math.max(0, nbInPaid);

    var paidBenefit = benefitInPaid + benefitOutPaid;
    var paidNonBenefit = nbInPaid + nbOutPaid;
    var paid = paidBenefit + paidNonBenefit;

    var totalMedical = cap.benefit + nbIn + nbOut;
    var selfPay = Math.max(0, totalMedical - cap.excess - paid);

    return {
      generation: gen.key,
      generationName: gen.name,
      generationShort: gen.short,
      era: gen.era,
      note: gen.note,
      severe: severe,
      hospital: hospital,
      hospitalName: RULES.hospital[hospital].name,
      benefitSelfRate: gen.benefitSelf,
      nonBenefitSelfRate: nonBenefitRate,
      dedBenefit: dedB,
      dedNonBenefit: dedN,
      inpatientCap: gen.inpatientCap,
      capRelief: capRelief,
      baseBenefit: baseIn + baseOut,
      baseInpatient: baseIn,
      baseOutpatient: baseOut,
      benefitInPaid: benefitInPaid,
      benefitOutPaid: benefitOutPaid,
      paidBenefit: paidBenefit,
      nbInPaid: nbInPaid,
      nbOutPaid: nbOutPaid,
      paidNonBenefit: paidNonBenefit,
      paid: paid,
      selfPay: selfPay,
      enrolled: gen.key !== "g0"
    };
  }

  /* ────────────────────────────────────────────────────────────
   * 5. 합산 — 상한제 + 실손
   * ──────────────────────────────────────────────────────────── */
  /**
   * totalPlan(o)
   *  o = { band, nursingDays, benefitInpatient, benefitOutpatient, excluded, prepaid,
   *        nbInpatient, nbOutpatient, generation, severe, hospital }
   */
  function totalPlan(o) {
    o = o || {};
    var cap = capPlan(o);
    var ins = insurancePlan({
      generation: o.generation,
      severe: o.severe,
      hospital: o.hospital,
      cap: cap,
      nbInpatient: o.nbInpatient,
      nbOutpatient: o.nbOutpatient
    });

    var nonBenefit = money(o.nbInpatient) + money(o.nbOutpatient);
    var totalMedical = cap.benefit + nonBenefit;
    /* 병원 창구에서 실제로 낸 돈 (사전급여 감면 반영) */
    var paidAtHospital = Math.max(0, totalMedical - cap.prepaid);
    var finalPay = Math.max(0, totalMedical - cap.excess - ins.paid);
    /* 상한제·실손으로 돌려받는 총액 */
    var totalBack = cap.prepaid + cap.postRefund + ins.paid;
    var outOfPocketRate = totalMedical > 0 ? finalPay / totalMedical : 0;

    return {
      band: cap.band,
      bandLabel: cap.bandLabel,
      nursingDays: cap.nursingDays,
      nursingOver: cap.nursingOver,
      ceiling: cap.ceiling,
      cap: cap,
      ins: ins,
      benefit: cap.benefit,
      nonBenefit: nonBenefit,
      totalMedical: totalMedical,
      paidAtHospital: paidAtHospital,
      refundPost: cap.postRefund,
      refundPrepaid: cap.prepaid,
      clawback: cap.clawback,
      insurancePaid: ins.paid,
      totalBack: totalBack,
      finalPay: finalPay,
      outOfPocketRate: outOfPocketRate,
      overCap: cap.excess,
      claimNeeded: cap.postRefund > 0,
      capNeeded: cap.target
    };
  }

  /** 세대별로 같은 병원비를 넣었을 때 실손 보상액·최종 부담을 비교합니다. */
  function compareGenerations(o) {
    o = o || {};
    var out = [];
    for (var i = 0; i < GENS.length; i++) {
      var gen = GENS[i];
      if (gen.key === "g5" && !o.severe) {
        /* 5세대는 중증/비중증을 따로 보여 주므로 기본 비교에서는 중증 기준 */
      }
      var plan = totalPlan({
        band: o.band,
        nursingDays: o.nursingDays,
        benefitInpatient: o.benefitInpatient,
        benefitOutpatient: o.benefitOutpatient,
        excluded: o.excluded,
        prepaid: o.prepaid,
        nbInpatient: o.nbInpatient,
        nbOutpatient: o.nbOutpatient,
        generation: gen.key,
        severe: !!o.severe,
        hospital: o.hospital
      });
      out.push({
        key: gen.key,
        name: gen.name,
        short: gen.short,
        era: gen.era,
        paid: plan.insurancePaid,
        finalPay: plan.finalPay,
        plan: plan
      });
    }
    return out;
  }

  /* ────────────────────────────────────────────────────────────
   * 6. 내보내기
   * ──────────────────────────────────────────────────────────── */
  return {
    RULES: RULES,
    BANDS: BANDS,
    GENS: GENS,
    LIMITS: LIMITS,
    bandOf: bandOf,
    bandIndex: bandIndex,
    genOf: genOf,
    isNursingOver: isNursingOver,
    pending2027Of: pending2027Of,
    ceilingOf: ceilingOf,
    findBand: findBand,
    capPlan: capPlan,
    insurancePlan: insurancePlan,
    totalPlan: totalPlan,
    compareGenerations: compareGenerations
  };
});
