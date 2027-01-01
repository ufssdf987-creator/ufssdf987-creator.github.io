/*!
 * calc.js — 2027 달라지는 내 돈 10초 체크 계산 로직 (2026 → 2027 변화)
 * 수치는 전부 config.js 의 APP_DATA(2027년 확정값 + 2026년 비교값)에서만 가져옵니다.
 * 화면(DOM)을 만지지 않는 순수 함수 모음이라 tests/에서 그대로 검사합니다.
 */
(function (global) {
  'use strict';

  var D = global.APP_DATA;

  var AGES = [
    { key: '19', label: '만 19~34', note: '청년' },
    { key: '35', label: '만 35~49', note: '' },
    { key: '50', label: '만 50~64', note: '' },
    { key: '65', label: '만 65 이상', note: '기초연금' }
  ];

  var JOBS = [
    { key: 'employee', label: '직장인', note: '4대보험' },
    { key: 'freelancer', label: '프리랜서', note: '2.2%·지역가입' },
    { key: 'biz', label: '자영업', note: '지역가입' }
  ];

  var INCOMES = [
    { key: 1500000, label: '150만' },
    { key: 2500000, label: '250만' },
    { key: 3500000, label: '350만' },
    { key: 5000000, label: '500만' },
    { key: 7000000, label: '700만' }
  ];

  var HOUSES = [
    { key: 'wolse', label: '월세', note: '세액공제' },
    { key: 'jeonse', label: '전세', note: '' },
    { key: 'own', label: '자가', note: '' },
    { key: 'family', label: '부모집', note: '기숙사' }
  ];

  var KIDS = [
    { key: 0, label: '없음' },
    { key: 1, label: '1명' },
    { key: 2, label: '2명' },
    { key: 3, label: '3명 이상' }
  ];

  function round10(v) { return Math.round(v / 10) * 10; }

  function childCreditAnnual(n) {
    if (n <= 0) return 0;
    var c = D.childCredit;
    if (n === 1) return c.base[1];
    if (n === 2) return c.base[2];
    return c.base[2] + c.perExtra * (n - 2);
  }

  function childCreditMonthly(n) {
    if (n <= 0) return 0;
    var w = D.childCredit.monthlyWithholding;
    if (n === 1) return w[1];
    if (n === 2) return w[2];
    return w[3] + w.perExtra * (n - 3);
  }

  function marginalRate(annualGross) {
    if (annualGross <= 20000000) return 0.06;
    if (annualGross <= 50000000) return 0.15;
    if (annualGross <= 88000000) return 0.24;
    if (annualGross <= 150000000) return 0.35;
    return 0.38;
  }

  function normalize(raw) {
    raw = raw || {};
    var age = AGES.some(function (a) { return a.key === raw.age; }) ? raw.age : '35';
    var job = JOBS.some(function (j) { return j.key === raw.job; }) ? raw.job : 'employee';
    var housing = HOUSES.some(function (h) { return h.key === raw.housing; }) ? raw.housing : 'wolse';
    var income = parseInt(raw.income, 10);
    if (!isFinite(income) || income <= 0) income = 3500000;
    income = Math.min(Math.max(income, 0), 30000000);
    var kids = parseInt(raw.kids, 10);
    if (!isFinite(kids) || kids < 0) kids = 0;
    kids = Math.min(kids, 5);
    return { age: age, job: job, housing: housing, income: income, kids: kids };
  }

  function compute(raw) {
    var input = normalize(raw);
    var R = D.rates;
    var income = input.income;
    var employee = input.job === 'employee';
    var base = Math.min(income, R.nps.baseCap);

    /* ── 국민연금: 직장인 4.75% → 5.0%, 지역·프리랜서 9.5% → 10.0% ── */
    var nps = round10(base * ((employee ? R.nps.employeeAfter : R.nps.localAfter) -
                              (employee ? R.nps.employeeBefore : R.nps.localBefore)));

    /* ── 건강보험 7.19% 동결 · 장기요양 0.9448% → 0.9994% ──
     * 직장인은 보험료 상한(2026년 4,591,740원 → 2027년 4,715,790원)을 적용한 뒤 절반을 부담,
     * 지역가입자는 전액 부담합니다. */
    var nhis2026, nhis2027;
    if (employee) {
      var h26 = Math.min(round10(income * (R.nhis.before / 100) * R.nhis.workerShare), R.nhis.capBefore);
      var h27 = Math.min(round10(income * (R.nhis.after / 100) * R.nhis.workerShare), R.nhis.capAfter);
      nhis2026 = h26 + round10(h26 * R.nhis.ltcOnNhisBefore / 100);
      nhis2027 = h27 + round10(h27 * R.nhis.ltcOnNhis / 100);
    } else {
      var g26 = round10(income * R.nhis.before / 100);
      var g27 = round10(income * R.nhis.after / 100);
      nhis2026 = g26 + round10(g26 * R.nhis.ltcOnNhisBefore / 100);
      nhis2027 = g27 + round10(g27 * R.nhis.ltcOnNhis / 100);
    }
    var nhis = Math.max(0, nhis2027 - nhis2026);

    /* ── 고용보험(실업급여): 직장인 근로자 0.9% → 1.0% ── */
    var employment = employee
      ? round10(income * ((R.employment.workerAfter - R.employment.workerBefore) / 100))
      : 0;

    var out = [];
    out.push({
      id: 'nps',
      emoji: '🏦',
      title: employee ? '국민연금 9.5% → 10%' : '국민연금 9.5% → 10% (전액 본인)',
      desc: employee
        ? '근로자 부담이 4.75%에서 5.0%로 0.25%p 올랐습니다. 2033년 13%까지 매년 0.5%p씩 더 오릅니다.'
        : '지역가입자는 인상분 0.5%p를 혼자 냅니다. 소득이 같아도 직장인보다 두 배로 늘어납니다.',
      monthly: -nps,
      annual: -nps * 12,
      source: 'mohwPension2027',
      basis: '2027.1월분부터'
    });
    out.push({
      id: 'nhis',
      emoji: '🏥',
      title: '건강보험 7.19% 동결 · 장기요양 0.9448% → 0.9994%',
      desc: employee
        ? '건강보험료율은 그대로이고 장기요양보험료율만 0.0546%p(건강보험료의 13.14% → 13.90%) 올랐습니다. 근로자는 절반만 부담합니다. 월별 보험료 상한은 4,591,740원 → 4,715,790원으로 오릅니다.'
        : '건강보험료율 7.19%는 그대로이고, 장기요양보험료율 0.0546%p(13.14% → 13.90%) 인상분을 전액 부담합니다. 지역가입자 보험료 상한은 2027년에도 월 4,715,790원(2026년 4,591,740원)입니다.',
      monthly: -nhis,
      annual: -nhis * 12,
      source: 'mohwLtc2027',
      basis: '2027.1월분부터'
    });
    if (employee) {
      out.push({
        id: 'employment',
        emoji: '👷',
        title: '고용보험 1.8% → 2.0%',
        desc: '근로자 부담이 0.9%에서 1.0%로 0.1%p 오릅니다(대통령령 제37053호, 2026-12-31 공포·2027-01-01 시행). 2027년 1월 1일 이후 이직자는 구직급여 하한 68,480원·상한 70,568원이 적용됩니다.',
        monthly: -employment,
        annual: -employment * 12,
        source: 'mohwEmployment2027',
        basis: '2027.1월분부터'
      });
    }

    /* ── 2027년에 돌려받는(세금이 줄어드는) 돈 ── */
    var inItems = [];
    if (input.housing === 'wolse' && income > 0) {
      var rc = D.rentCredit;
      var youth = input.age === '19';
      var rate = youth ? rc.youthRate : (income * 12 <= rc.highIncome ? rc.rateLow : rc.rateHigh);
      var extraBase = rc.limitAfter - rc.limitBefore;          // 400만원
      var annualGain = Math.round(extraBase * rate);           // 60만 또는 68만원
      var monthlyGain = round10(annualGain / 12);
      inItems.push({
        id: 'rentCredit',
        emoji: '🏠',
        title: '월세 세액공제 한도 1,000만 → 1,400만원',
        desc: (youth
          ? '청년(15~34세)은 소득과 관계없이 17%가 적용됩니다. '
          : '공제율은 총급여 5,500만원 이하 15%·초과 17%입니다(내 소득 기준 ' + Math.round(rate * 100) + '%). ') +
          '2027년 1월 1일 이후 낸 월세부터 한도가 연 1,400만원으로 올라, 월세를 연 1,000만원 넘게 냈다면 늘어난 400만원만큼 연 최대 ' +
          (annualGain / 10000) + '만원을 연말정산에서 더 돌려받습니다(월 평균 ' + monthlyGain.toLocaleString('ko-KR') + '원). 월세를 1,000만원 이하로 냈다면 공제액은 그대로입니다.',
        monthly: monthlyGain,
        annual: annualGain,
        source: 'assembly',
        basis: '2027.1.1 지급분부터'
      });
    }

    /* ── 신청·가입해야 받는 돈 (합계에는 넣지 않음) ── */
    var apply = [];
    if (input.age === '19') {
      var ys = D.youthSaving;
      var normal = round10(ys.monthlyMax * ys.matchNormal);
      var prefer = round10(ys.monthlyMax * ys.matchPrefer);
      var local = round10(ys.monthlyMax * ys.matchLocal);
      apply.push({
        id: 'youthSaving',
        emoji: '🌱',
        title: '청년미래적금 정부기여금 — 일반형 월 ' + (normal / 10000) + '만·우대형 ' + (prefer / 10000) + '만·지방 중소기업 ' + (local / 10000) + '만원',
        desc: '만 19~34세(병역 최대 6년 차감), 월 최대 50만원·3년 만기·이자소득 비과세. 2027년 1분기 3차 모집부터 일반형은 소득요건이 폐지되고(직전 3개 과세연도 금융소득종합과세 대상은 제외) 우대형은 15%·비수도권 중소기업 재직 25%로 오릅니다. 월 50만원을 채우면 3년 기여금이 일반형 108만·우대형 270만·지방 중소기업 450만원입니다. 3차 모집 날짜와 금리는 아직 공시 전입니다.',
        monthly: normal,
        annual: normal * ys.months,
        source: 'fscYouth2027',
        basis: '2027년 1분기 3차 모집 예정'
      });
      apply.push({
        id: 'youthCulture',
        emoji: '🎭',
        title: '청년문화패스 10만~15만원 (19~34세)',
        desc: '2027년 청년문화패스는 19~34세 청년 누구나 받고 체육 분야까지 쓸 수 있습니다. 국비 기준 수도권 10만원·비수도권 15만원(예산 6,855억원)이며, 신청 일정은 문체부 안내를 확인하세요.',
        monthly: 0,
        annual: 0,
        source: 'mcst2027',
        basis: '2027년 예산 확정'
      });
    }
    if (input.age === '65') {
      var bp = D.basicPension;
      apply.push({
        id: 'basicPension',
        emoji: '🧓',
        title: '기초연금 1~3월 월 349,700원 (+물가연동 9,090원)',
        desc: '2027년 1~3월은 기준연금액 34만 9,700원이고, 소득 하위 45%에는 물가연동 인상분 월 9,090원이 더해집니다(3개월분 27,270원 소급). 4월부터는 소득 하위 30% 38만원·30~45% 35만 9,000원·그 외 34만 9,700원으로 차등 지급할 예정이고, 저소득 부부 감액률은 20% → 10%로 낮아집니다. 2027년 예산은 확정됐지만 기초연금법 개정안은 법사위를 통과(12.21)하고 본회의에 계류 중이며, 2027년 선정기준액·기준연금액 고시는 아직 확인되지 않았습니다.',
        monthly: 0,
        annual: 0,
        source: 'mohwBasic2027',
        basis: '수급자·소득 기준'
      });
    }
    if (input.kids > 0) {
      apply.push({
        id: 'childAllowance',
        emoji: '🍼',
        title: '아동수당 만 10세 미만(120개월) 확대 · 1월 21일부터 자동지급',
        desc: '2027년부터 만 10세 미만(120개월)까지 월 10만원을 받습니다. 비수도권 +5천원, 인구감소지역 +1만~2만원이 붙습니다. 2027년 1월 21일부터는 신청하지 않아도 자동으로 지급됩니다. 2027년 1월 1일 이후 출생아는 아동기본수당(13세 미만 월 20만·우대지역 30만, 0~1세 가정양육 +30만)과 아이맞이지원금(첫째 1,000만·둘째 1,200만·셋째 1,500만원)으로 바뀌어 7월부터 지급합니다.',
        monthly: D.childAllowance.monthly,
        annual: D.childAllowance.monthly * 12,
        source: 'mohwChild2027',
        basis: '2027.1.21 자동지급'
      });
    }
    if (income * 12 <= 52000000) {
      apply.push({
        id: 'eitc2027',
        emoji: '💵',
        title: '근로장려금 확대 — 최대 180·310·360만원 (2027년 귀속)',
        desc: '2027년 1월 1일 이후 번 소득부터 최대 지급액이 단독 180만·홑벌이 310만·맞벌이 360만원, 소득기준이 2,600만·3,700만·5,200만원으로 오릅니다(맞벌이 평탄구간 상한 1,800만원). 2027년 9월 반기 신청분부터 적용되고, 2027년 3·5월에 신청하는 2026년 귀속분은 종전 기준(165·285·330만원)입니다. 재산 2.4억원 기준과 자녀장려금(최대 1인당 100만원)은 그대로이며, 시행령 별표 산정표는 아직 공포되지 않았습니다.',
        monthly: 0,
        annual: 0,
        source: 'ntsEitc',
        basis: '2027년 9월 신청분부터'
      });
    }
    if (input.age === '19' || input.age === '65') {
      var kp = D.kpass;
      apply.push({
        id: input.age === '19' ? 'kpass' : 'kpassSenior',
        emoji: '🚌',
        title: 'K-패스(모두의카드) ' + (input.age === '19' ? '청년 30%' : '어르신 30%') + ' 환급 — 2027년 확정',
        desc: '월 15회 이상 대중교통을 타면 교통비의 30%를 다음 달 돌려받습니다. 2027년에는 예산이 8,720억원으로 늘고 청소년(13~18세) 환급률이 30%로 오르며, 청년형 정액 기준(수도권 5.5만원)과 아침 시차 시간대 04:00~07:00, 우대지역 동두천·통영이 새로 들어갑니다. 7월부터는 비수도권 시외·고속버스도 이용 실적에 포함됩니다.',
        monthly: 0,
        annual: 0,
        source: 'molitKpass2027',
        basis: '카드 등록·월 15회'
      });
    }
    if (input.job !== 'employee' && income < 800000) {
      apply.push({
        id: 'localSupport',
        emoji: '🤝',
        title: '저소득 지역가입자 국민연금 지원 최대 37,950원',
        desc: '2026년에 새로 생긴 제도로, 월 소득 80만원 미만이면 납부 재개 여부와 상관없이 보험료의 절반을 최대 1년 지원합니다. 2027년에도 이어지는지는 신청 전에 국민연금공단(1355)에서 확인하세요.',
        monthly: 37950,
        annual: 37950 * 12,
        source: 'mohwPension',
        basis: '신청·요건 충족 시'
      });
    }

    /* ── 알아둘 변화 (금액 없음) ── */
    var notes = [];
    if (input.job !== 'employee') {
      notes.push({
        id: 'freelance22',
        emoji: '🧾',
        title: '인적용역 원천징수 3.3% → 2.2%',
        desc: '2027년 1월 1일 이후 지급분부터 인적용역 사업소득 원천징수세율이 3.3% → 2.2%(국세 2% + 지방 0.2%)로 내려갑니다(법률 제22151호). 의료보건 용역·보험모집인·방문판매·음료품 계약배달 판매원은 3.3%가 유지됩니다.',
        source: 'assembly',
        basis: '2027.1.1 지급분부터'
      });
    }
    notes.push({
      id: 'cardTransit',
      emoji: '💳',
      title: '대중교통 40% 소득공제 폐지',
      desc: '2027년 1월 1일 이후 사용분부터 대중교통 우대공제(40%)가 없어지고 결제수단 공제율(신용 15%·체크·현금 30%)로만 계산됩니다. 문화체육 관람비 30% 공제의 소득 제한은 사라지고, 추가한도는 200만·100만원으로 줄어듭니다.',
      source: 'assembly',
      basis: '2027.1.1 사용분부터'
    });
    if (input.kids > 0) {
      notes.push({
        id: 'dependentDeduction',
        emoji: '👨‍👩‍👧',
        title: '부양가족 기본공제 소득요건 100만 → 300만원',
        desc: '2027년 과세기간부터 부양가족 기본공제의 소득요건이 연 100만원(총급여 500만원)에서 300만원(총급여 750만원)으로 완화됩니다. 2027년 소득분은 2028년 초 연말정산부터 반영됩니다.',
        source: 'assembly',
        basis: '2027년 과세기간'
      });
      notes.push({
        id: 'birthCredit',
        emoji: '🚼',
        title: '출산·입양 세액공제 폐지',
        desc: '2027년 1월 1일 이후 출산·입양하는 분부터 출산·입양 세액공제(첫째 30만·둘째 50만·셋째 이상 70만원)가 없어집니다. 대신 2027년 출생아부터 아동기본수당·아이맞이지원금이 새로 지급됩니다.',
        source: 'assembly',
        basis: '2027.1.1 이후 출산·입양분'
      });
    }
    if (input.age === '19') {
      notes.push({
        id: 'youthPension',
        emoji: '📈',
        title: '청년 퇴직연금계좌 세액공제 15%',
        desc: '2027년부터 소득과 관계없이 청년(15~34세)이 퇴직연금계좌(DC·IRP)에 납입한 금액은 15% 세액공제를 받습니다(연 900만원 한도). ISA 만기자금을 60일 안에 연금계좌로 옮길 때 추가로 300만원까지 공제하는 한도에는 2027년 하반기 출시 예정인 생산적금융 ISA도 포함됩니다.',
        source: 'assembly',
        basis: '2027년 납입분부터'
      });
    }
    if (input.housing === 'wolse') {
      notes.push({
        id: 'rent2026',
        emoji: '🏠',
        title: '2027년 2월 연말정산(2026년 귀속)은 종전 한도 1,000만원',
        desc: '2027년 2월에 하는 연말정산은 2026년에 낸 월세가 대상이라 지금처럼 연 1,000만원까지 15~17% 공제입니다. 한도 1,400만원은 2027년 1월 1일 이후 낸 월세부터 적용됩니다.',
        source: 'assembly',
        basis: '2026년 귀속 정산'
      });
    }
    if (employee && income < D.minimumWage.monthly) {
      notes.push({
        id: 'minimum',
        emoji: '⚖️',
        title: '최저임금 월 2,236,300원과 비교',
        desc: '2027년 최저임금은 시급 10,700원, 월 환산 2,236,300원(주 40시간·209시간)입니다. 내 월급이 이보다 적다면 근로시간이 짧은지부터 확인해 보세요.',
        source: 'moel2027',
        basis: '2027.1.1~12.31'
      });
    }

    var outTotal = out.reduce(function (s, it) { return s + it.monthly; }, 0);
    var inTotal = inItems.reduce(function (s, it) { return s + it.monthly; }, 0);
    var net = outTotal + inTotal;

    return {
      year: D.year,
      input: input,
      out: out,
      in: inItems,
      apply: apply,
      notes: notes,
      outTotal: outTotal,
      inTotal: inTotal,
      netMonthly: net,
      netAnnual: net * 12,
      next: D.nextYear,
      unchanged: D.unchanged,
      labels: {
        age: (AGES.filter(function (a) { return a.key === input.age; })[0] || {}).label || '',
        job: (JOBS.filter(function (j) { return j.key === input.job; })[0] || {}).label || '',
        housing: (HOUSES.filter(function (h) { return h.key === input.housing; })[0] || {}).label || '',
        kids: input.kids === 0 ? '자녀 없음' : '자녀 ' + input.kids + '명'
      }
    };
  }

  global.MoneyCheckCalc = {
    D: D,
    AGES: AGES,
    JOBS: JOBS,
    INCOMES: INCOMES,
    HOUSES: HOUSES,
    KIDS: KIDS,
    normalize: normalize,
    compute: compute,
    childCreditAnnual: childCreditAnnual,
    childCreditMonthly: childCreditMonthly,
    marginalRate: marginalRate
  };
})(window);
