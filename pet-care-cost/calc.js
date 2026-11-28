/*!
 * calc.js — 반려동물 양육비·펫보험 계산 엔진
 * ------------------------------------------------------------------
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.PetCareCalc 로 노출합니다.
 *
 * 근거 (2026-11-29 확인)
 *  - 예방접종
 *      · 강아지 종합백신(DHPP): 생후 6주부터 2~3주 간격 5차, 이후 연 1회 추가접종
 *      · 광견병: 생후 3개월 이상 연 1회 — 「가축전염병 예방법」 시행규칙상 개의 법정 예방접종
 *      · 고양이 종합백신(FVRCP): 생후 8주부터 3주 간격 3차, 이후 연 1회
 *      · 심장사상충: 모기 매개, 매월 1회 예방(계절과 무관하게 연중 권장)
 *      · 내부구충: 3~4개월마다, 외부기생충(벼룩·진드기): 2~10월 매월
 *  - 펫보험 시장 (2025~2026)
 *      · 2025년 5월 금융감독원 개정안 시행: 보장비율 상한 70%, 최소 자기부담금 3만원,
 *        재가입 주기 1년 — 이 기준에 맞춘 상품이 늘었습니다.
 *      · 80% 이상 보장은 자기부담금을 5만원 이상으로 올리거나 프랜차이즈 공제(예: 50만원)를
 *        두는 방식으로 남아 있습니다.
 *      · 보험료 예: 5세 이하 평균 가입보험료 월 3만 7천원 안팎, 1세 말티즈 70% 플랜 월 4만원대
 *      · 연간 총 보상한도는 상품별 100만원 ~ 3,000만원으로 차이가 큽니다.
 *      · 예방접종·구충·심장사상충 예방약 같은 예방 목적 비용은 실손 보장 대상이 아닙니다.
 *  - 양육비 기본값: 2026년 국내 반려동물 양육비 조사(월 평균 10만~30만원대)를 참고한
 *    사용자 조정용 예시값입니다. 실제 지출은 견종·급여 방식·지역에 따라 크게 다릅니다.
 *
 * 계산식
 *  - 월 고정비 = 사료 + 간식 + 모래·패드 + 미용 + 용품
 *  - 연간 병원·관리비 = 입력한 연간 치료비 + 체크한 정기 관리 항목의 연간 비용
 *  - 연간 총 양육비 = 월 고정비 × 12 + 보험료 × 12 + 연간 병원·관리비
 *  - 월 평균 양육비 = 연간 총 양육비 ÷ 12
 *  - 누적 양육비 = Σ(연간 총 양육비 × (1 + 물가상승률)^t), t = 0 … 남은 연수−1
 *  - 보험금(방문 1회) = max(0, 방문 1회 치료비 × 보장비율 − 자기부담금)
 *  - 연간 보험금 = min(방문 1회 보험금 × 방문 횟수, 연간 보상한도)
 *  - 가입 시 연 부담 = 보험료 × 12 + (연간 치료비 − 연간 보험금)
 *  - 손익분기 치료비 = (보험료 × 12 + 자기부담금 × 방문 횟수) ÷ 보장비율
 *      (연간 보상한도가 보험료×12보다 작으면 아무리 병원비가 커도 회수 불가 → null)
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-11-29';

  /* ── 기준값 ────────────────────────────────────────────────── */
  var RULES = {
    year: 2026,
    lifespanDefault: 15,
    inflationDefault: 3,
    insurance: {
      coverageOptions: [70, 75, 80],
      coverageDefault: 70,          /* 2025-05 금감원 개정안 상한 */
      deductibleOptions: [10000, 30000, 50000],
      deductibleDefault: 30000,     /* 개정안 최소 자기부담금 */
      annualLimitDefault: 3000000,
      visitsDefault: 4
    }
  };

  /* 반려동물 종류 — 월 지출 기본값과 보험료 기본값이 함께 달라집니다. */
  var KINDS = [
    {
      id: 'small', label: '소형견', short: '소형견', weight: '7kg 이하',
      examples: '말티즈·푸들·치와와·포메라니안',
      litterLabel: '배변패드', premium: 37000,
      note: '소형견은 슬개골·치과 질환이 잦아 정기 검진이 중요합니다.'
    },
    {
      id: 'medium', label: '중형견', short: '중형견', weight: '7~15kg',
      examples: '코카스파니엘·비글·시바견',
      litterLabel: '배변패드', premium: 45000,
      note: '중형견은 산책량이 많아 발바닥·관절 관리 비용이 늘기 쉽습니다.'
    },
    {
      id: 'large', label: '대형견', short: '대형견', weight: '15kg 이상',
      examples: '리트리버·진돗개·허스키',
      litterLabel: '배변패드', premium: 58000,
      note: '대형견은 사료·미용·마취 비용이 커서 같은 진료도 단가가 높습니다.'
    },
    {
      id: 'cat', label: '고양이', short: '고양이', weight: '3~6kg',
      examples: '코리안숏헤어·러시안블루·먼치킨',
      litterLabel: '고양이 모래', premium: 30000,
      note: '고양이는 미용 대신 모래·스크래처 비용이 들고, 신장·요로 질환을 봐야 합니다.'
    }
  ];

  /* 나이 단계 — 대표 나이로 남은 기간을 계산합니다. */
  var AGES = [
    { id: 'baby', label: '퍼피·키튼', short: '퍼피', years: 1, sub: '1세' },
    { id: 'adult', label: '성견·성묘', short: '성견', years: 4, sub: '4세' },
    { id: 'senior', label: '노령', short: '노령', years: 10, sub: '10세' }
  ];

  /* 월 지출 기본값: [사료, 간식, 모래·패드, 미용, 용품] */
  var PRESETS = {
    small: {
      baby: { food: 50000, treat: 25000, litter: 40000, groom: 35000, supply: 20000 },
      adult: { food: 60000, treat: 20000, litter: 30000, groom: 50000, supply: 15000 },
      senior: { food: 65000, treat: 20000, litter: 35000, groom: 50000, supply: 25000 }
    },
    medium: {
      baby: { food: 70000, treat: 30000, litter: 40000, groom: 40000, supply: 25000 },
      adult: { food: 100000, treat: 30000, litter: 30000, groom: 60000, supply: 20000 },
      senior: { food: 110000, treat: 30000, litter: 35000, groom: 60000, supply: 30000 }
    },
    large: {
      baby: { food: 90000, treat: 40000, litter: 45000, groom: 50000, supply: 30000 },
      adult: { food: 160000, treat: 40000, litter: 30000, groom: 80000, supply: 25000 },
      senior: { food: 170000, treat: 40000, litter: 35000, groom: 80000, supply: 35000 }
    },
    cat: {
      baby: { food: 45000, treat: 20000, litter: 35000, groom: 0, supply: 20000 },
      adult: { food: 60000, treat: 20000, litter: 35000, groom: 0, supply: 20000 },
      senior: { food: 65000, treat: 20000, litter: 40000, groom: 0, supply: 25000 }
    }
  };

  /* 연간 병원비 시나리오 (치료·검사 기준, 예방 관리 제외) */
  var SCENARIOS = [
    { id: 'none', label: '거의 없음', cost: 0, visits: 2, note: '정기 관리만 하는 해' },
    { id: 'checkup', label: '검진·경미', cost: 300000, visits: 3, note: '건강검진과 가벼운 진료' },
    { id: 'skin', label: '피부·귀', cost: 500000, visits: 6, note: '알레르기·외이염 반복 치료' },
    { id: 'dental', label: '치과', cost: 900000, visits: 3, note: '스케일링·발치·마취' },
    { id: 'patella', label: '슬개골 수술', cost: 2500000, visits: 2, note: '편측 수술과 재활' },
    { id: 'severe', label: '수술·입원', cost: 4000000, visits: 3, note: '이물 섭취·골절 등 중증' }
  ];

  var LIMITS = {
    food: { min: 0, max: 2000000 },
    treat: { min: 0, max: 1000000 },
    litter: { min: 0, max: 1000000 },
    groom: { min: 0, max: 2000000 },
    supply: { min: 0, max: 2000000 },
    age: { min: 0, max: 25 },
    lifespan: { min: 5, max: 30 },
    inflation: { min: 0, max: 15 },
    premium: { min: 0, max: 500000 },
    deductible: { min: 0, max: 1000000 },
    annualLimit: { min: 0, max: 50000000 },
    visits: { min: 1, max: 60 },
    medical: { min: 0, max: 30000000 }
  };

  /* ── 공통 도우미 ──────────────────────────────────────────── */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function roundWon(v) {
    return Math.round(v);
  }

  function findById(list, id, fallbackIndex) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[fallbackIndex || 0];
  }

  function kindOf(id) {
    return findById(KINDS, id, 0);
  }

  function ageOf(id) {
    return findById(AGES, id, 1);
  }

  function scenarioOf(id) {
    return findById(SCENARIOS, id, 0);
  }

  /* 월 지출 기본값 (복사본) */
  function preset(kindId, ageId) {
    var k = PRESETS[kindOf(kindId).id] || PRESETS.small;
    var p = k[ageOf(ageId).id] || k.adult;
    return {
      food: p.food, treat: p.treat, litter: p.litter, groom: p.groom, supply: p.supply
    };
  }

  function presetTotal(kindId, ageId) {
    var p = preset(kindId, ageId);
    return p.food + p.treat + p.litter + p.groom + p.supply;
  }

  /* ── 정기 관리 체크리스트 ──────────────────────────────────── */
  function item(id, label, cycle, times, cost, note, optional) {
    var annual = roundWon(times * cost);
    return {
      id: id, label: label, cycle: cycle, times: times, cost: cost,
      annual: annual, note: note || '', optional: !!optional
    };
  }

  function checklist(kindId, ageId) {
    var kind = kindOf(kindId);
    var age = ageOf(ageId);
    var isDog = kind.id !== 'cat';
    var list = [];

    if (isDog) {
      list.push(item('dhpp', '종합백신(DHPP) 추가접종', '연 1회', 1, 25000,
        '항체가 검사 결과에 따라 1~3년 간격으로 조정합니다.'));
      list.push(item('rabies', '광견병 예방접종', '연 1회', 1, 22000,
        '생후 3개월 이상 개는 법정 예방접종입니다.'));
      list.push(item('heartworm', '심장사상충 예방', '매월', 12, 15000,
        '모기 매개라 계절과 상관없이 매월 투여를 권장합니다.'));
      list.push(item('deworm', '내부구충', '3~4개월', 4, 12000,
        '야외 활동이 많으면 3개월 간격으로 당깁니다.'));
      list.push(item('flea', '외부기생충(벼룩·진드기)', '2~10월 매월', 9, 15000,
        '진드기 발생 시기에 맞춰 9회로 계산했습니다.'));
    } else {
      list.push(item('fvrcp', '종합백신(FVRCP) 추가접종', '연 1회', 1, 25000,
        '실내묘라도 1~3년 간격으로 접종을 이어갑니다.'));
      list.push(item('heartworm', '심장사상충 예방', '매월', 12, 12000,
        '바르는 약 기준입니다. 실내묘도 모기로 감염될 수 있습니다.'));
      list.push(item('deworm', '내부구충', '3~4개월', 4, 12000,
        '다묘 가정이면 간격을 더 짧게 잡습니다.'));
      list.push(item('flea', '외부기생충(벼룩·진드기)', '2~10월 매월', 9, 12000,
        '외출·베란다 생활이 있으면 연중으로 늘립니다.'));
    }

    if (age.id === 'baby') {
      if (isDog) {
        list.push(item('puppy-series', '퍼피 기초접종 5차', '1회', 1, 125000,
          '2~3주 간격 5회, 1회 25,000원 기준입니다.'));
        list.push(item('kennel', '켄넬코프', '연 1회', 1, 30000, ''));
        list.push(item('corona', '코로나 장염', '1회', 1, 25000, ''));
        list.push(item('titer', '항체가 검사', '1회', 1, 60000,
          '기초접종이 끝난 뒤 면역 형성을 확인합니다.'));
        list.push(item('neuter', '중성화 수술', '1회', 1, 250000, '선택 항목입니다.', true));
      } else {
        list.push(item('kitten-series', '키튼 기초접종 3차', '1회', 1, 75000,
          '3주 간격 3회, 1회 25,000원 기준입니다.'));
        list.push(item('felv', 'FeLV(백혈병) 접종', '1회', 1, 60000,
          '다묘·외출묘는 접종 전 감염 검사를 먼저 합니다.', true));
        list.push(item('titer', '항체가 검사', '1회', 1, 60000, ''));
        list.push(item('neuter', '중성화 수술', '1회', 1, 200000, '선택 항목입니다.', true));
      }
    } else if (age.id === 'adult') {
      list.push(item('checkup', '연 1회 건강검진', '연 1회', 1, 120000,
        '혈액·소변 검사 기준입니다.'));
    } else {
      list.push(item('checkup', '노령 건강검진', '6개월', 2, 150000,
        '혈액·소변·영상 검사를 포함한 기준입니다.'));
      list.push(item('dental', '치과 스케일링(마취)', '연 1회', 1, 250000,
        '마취 전 검사비는 별도일 수 있습니다.'));
      if (isDog) {
        list.push(item('joint', '관절·심장 검사', '연 1회', 1, 150000,
          '엑스레이·심장 초음파 기준입니다.'));
      } else {
        list.push(item('kidney', '신장·갑상선 검사', '연 1회', 1, 150000,
          '노령묘는 신장 수치와 갑상선을 함께 봅니다.'));
      }
    }

    return list;
  }

  /* 체크한 항목의 연간 비용 합계 */
  function checklistTotal(kindId, ageId, selectedIds) {
    var ids = selectedIds || [];
    var items = checklist(kindId, ageId);
    var selected = [];
    var total = 0;
    for (var i = 0; i < items.length; i++) {
      for (var j = 0; j < ids.length; j++) {
        if (items[i].id === ids[j]) {
          selected.push(items[i].id);
          total += items[i].annual;
          break;
        }
      }
    }
    return { total: total, items: selected };
  }

  function defaultSelection(kindId, ageId) {
    var items = checklist(kindId, ageId);
    var ids = [];
    for (var i = 0; i < items.length; i++) {
      if (!items[i].optional) ids.push(items[i].id);
    }
    return ids;
  }

  /* ── 펫보험 ────────────────────────────────────────────────── */
  function insuranceArgs(input) {
    var ins = input || {};
    var coverage = clamp(num(ins.coverage, RULES.insurance.coverageDefault), 1, 100);
    var deductible = clamp(num(ins.deductible, RULES.insurance.deductibleDefault), 0, LIMITS.deductible.max);
    var annualLimit = clamp(num(ins.annualLimit, RULES.insurance.annualLimitDefault), 0, LIMITS.annualLimit.max);
    var visits = clamp(Math.round(num(ins.visits, RULES.insurance.visitsDefault)), 1, LIMITS.visits.max);
    var premium = clamp(num(ins.premiumMonthly, 0), 0, LIMITS.premium.max);
    return {
      coverage: coverage, rate: coverage / 100, deductible: deductible,
      annualLimit: annualLimit, visits: visits, premiumMonthly: premium
    };
  }

  /* 연간 치료비 medicalAnnual 을 넣었을 때의 보험 정산 */
  function settleWith(medicalAnnual, a) {
    var medical = Math.max(0, num(medicalAnnual, 0));
    var perClaim = medical / a.visits;
    var coveredPer = Math.max(0, perClaim * a.rate - a.deductible);
    var coveredRaw = coveredPer * a.visits;
    var covered = Math.min(coveredRaw, a.annualLimit);
    var outOfPocket = Math.max(0, medical - covered);
    var premiumYear = a.premiumMonthly * 12;
    return {
      medical: medical,
      perClaim: perClaim,
      coveredPerClaim: coveredPer,
      covered: covered,
      coveredRaw: coveredRaw,
      outOfPocket: outOfPocket,
      premiumYear: premiumYear,
      insuredBurden: premiumYear + outOfPocket,
      uninsuredBurden: medical,
      diff: premiumYear + outOfPocket - medical,      /* +면 보험료가 더 든다 */
      effectiveRate: medical > 0 ? covered / medical * 100 : 0,
      capped: coveredRaw > a.annualLimit + 0.5
    };
  }

  /* 화면·테스트에서 쓰는 단일 객체 호출: settle({ medicalAnnual, premiumMonthly, ... }) */
  function settle(input) {
    var o = input || {};
    return settleWith(o.medicalAnnual, insuranceArgs(o));
  }

  /* 병원비 손익분기점: 가입 부담이 미가입 부담보다 작아지는 최소 연간 치료비 */
  function breakEvenMedical(input) {
    var a = insuranceArgs(input);
    var premiumYear = a.premiumMonthly * 12;
    if (a.rate <= 0) return null;
    if (premiumYear <= 0) return 0;
    if (a.annualLimit + 0.5 < premiumYear) return null;   /* 한도가 보험료보다 작으면 회수 불가 */
    var e = (premiumYear + a.deductible * a.visits) / a.rate;
    /* 한도가 먼저 걸리는 구간이면, 한도에 닿는 치료비가 손익분기보다 작을 수 있습니다. */
    var touchCap = (a.annualLimit + a.deductible * a.visits) / a.rate;
    if (e > touchCap) e = touchCap;
    return roundWon(e);
  }

  /* 병원비 규모별 가입·미가입 부담 비교표 */
  var BURDEN_STEPS = [0, 300000, 500000, 1000000, 2000000, 3000000];

  function burdenTable(input) {
    var a = insuranceArgs(input);
    var medical = Math.max(0, num(input && input.medicalAnnual, 0));
    var steps = BURDEN_STEPS.slice();
    var hasCurrent = false;
    for (var i = 0; i < steps.length; i++) {
      if (Math.abs(steps[i] - medical) < 1) hasCurrent = true;
    }
    if (!hasCurrent) steps.push(medical);
    steps.sort(function (x, y) { return x - y; });

    var rows = [];
    for (var j = 0; j < steps.length; j++) {
      var s = settleWith(steps[j], a);
      rows.push({
        medical: steps[j],
        covered: roundWon(s.covered),
        outOfPocket: roundWon(s.outOfPocket),
        insuredBurden: roundWon(s.insuredBurden),
        uninsuredBurden: roundWon(s.uninsuredBurden),
        diff: roundWon(s.diff),
        isBase: Math.abs(steps[j] - medical) < 1
      });
    }
    return rows;
  }

  /* ── 전체 계산 ────────────────────────────────────────────── */
  function careCost(input) {
    var o = input || {};
    var kind = kindOf(o.kindId);
    var age = ageOf(o.ageId);
    var base = preset(kind.id, age.id);

    function field(key) {
      return clamp(num(o[key], base[key]), LIMITS[key].min, LIMITS[key].max);
    }

    var parts = {
      food: roundWon(field('food')),
      treat: roundWon(field('treat')),
      litter: roundWon(field('litter')),
      groom: roundWon(field('groom')),
      supply: roundWon(field('supply'))
    };
    var monthlyFixed = parts.food + parts.treat + parts.litter + parts.groom + parts.supply;

    var ageYears = clamp(num(o.ageYears, age.years), LIMITS.age.min, LIMITS.age.max);
    var lifespan = clamp(num(o.lifespan, RULES.lifespanDefault), LIMITS.lifespan.min, LIMITS.lifespan.max);
    var inflation = clamp(num(o.inflation, RULES.inflationDefault), LIMITS.inflation.min, LIMITS.inflation.max) / 100;
    var remaining = Math.max(0, Math.ceil(lifespan - ageYears));

    var insured = o.insured !== false;
    var insArgs = insuranceArgs({
      premiumMonthly: o.premiumMonthly, coverage: o.coverage, deductible: o.deductible,
      annualLimit: o.annualLimit, visits: o.visits
    });
    var premiumMonthly = insured ? insArgs.premiumMonthly : 0;

    var selected = o.routineSelected;
    if (!selected) selected = defaultSelection(kind.id, age.id);
    var routine = checklistTotal(kind.id, age.id, selected);

    var medicalAnnual = clamp(num(o.medicalAnnual, 0), LIMITS.medical.min, LIMITS.medical.max);
    var vetAnnual = medicalAnnual + routine.total;
    var insuranceYear = premiumMonthly * 12;
    var annualTotal = monthlyFixed * 12 + insuranceYear + vetAnnual;
    var monthlyAverage = annualTotal / 12;

    var hospital = settleWith(medicalAnnual, insArgs);
    hospital.breakEven = breakEvenMedical({
      premiumMonthly: insArgs.premiumMonthly, coverage: insArgs.coverage,
      deductible: insArgs.deductible, annualLimit: insArgs.annualLimit, visits: insArgs.visits
    });

    var table = [];
    var spans = [1, 3, 5, 10, 15];
    var used = {};
    for (var i = 0; i < spans.length; i++) {
      var yr = spans[i];
      table.push(makeSpan(yr, annualTotal, inflation, yr + '년'));
      used[yr] = true;
    }
    if (remaining > 0 && !used[remaining]) {
      table.push(makeSpan(remaining, annualTotal, inflation, '남은 ' + remaining + '년'));
    }
    table.sort(function (a, b) { return a.years - b.years; });

    return {
      kind: { id: kind.id, label: kind.label, litterLabel: kind.litterLabel },
      age: { id: age.id, label: age.label, years: ageYears },
      parts: parts,
      monthlyFixed: monthlyFixed,
      premiumMonthly: premiumMonthly,
      insuranceYear: insuranceYear,
      routineAnnual: routine.total,
      routineSelected: routine.items,
      medicalAnnual: medicalAnnual,
      vetAnnual: vetAnnual,
      annualTotal: annualTotal,
      monthlyAverage: monthlyAverage,
      ageYears: ageYears,
      lifespan: lifespan,
      remainingYears: remaining,
      inflationPct: inflation * 100,
      lifetime: lifetimeTotal(annualTotal, inflation, remaining),
      table: table,
      hospital: hospital,
      flags: {
        noFixed: monthlyFixed === 0,
        noMedical: medicalAnnual === 0,
        fullSpan: remaining >= lifespan
      }
    };
  }

  function makeSpan(years, annualTotal, inflation, label) {
    return {
      years: years,
      label: label,
      today: roundWon(annualTotal * years),
      real: lifetimeTotal(annualTotal, inflation, years)
    };
  }

  function lifetimeTotal(annualTotal, inflation, years) {
    var sum = 0;
    var factor = 1;
    for (var t = 0; t < years; t++) {
      sum += annualTotal * factor;
      factor = factor * (1 + inflation);
    }
    return roundWon(sum);
  }

  /* 남은 기간 기준 15년·필요 연수 누적 (연 단위 반올림) */
  function cumulative(annualTotal, inflationPct, years) {
    return lifetimeTotal(annualTotal, clamp(num(inflationPct, 0), 0, 100) / 100,
      Math.max(0, Math.round(num(years, 0))));
  }

  /* ── 노출 ──────────────────────────────────────────────────── */
  root.PetCareCalc = {
    DATA_DATE: DATA_DATE,
    RULES: RULES,
    KINDS: KINDS,
    AGES: AGES,
    PRESETS: PRESETS,
    SCENARIOS: SCENARIOS,
    LIMITS: LIMITS,
    BURDEN_STEPS: BURDEN_STEPS,

    kindOf: kindOf,
    ageOf: ageOf,
    scenarioOf: scenarioOf,
    preset: preset,
    presetTotal: presetTotal,

    checklist: checklist,
    checklistTotal: checklistTotal,
    defaultSelection: defaultSelection,

    insuranceArgs: insuranceArgs,
    settle: settle,
    settleWith: settleWith,
    breakEvenMedical: breakEvenMedical,
    burdenTable: burdenTable,

    careCost: careCost,
    lifetimeTotal: lifetimeTotal,
    cumulative: cumulative
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = root.PetCareCalc;
})(typeof window !== 'undefined' ? window : this);
