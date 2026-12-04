/*!
 * calc.js — 2026 달라지는 내 돈 10초 체크 계산 로직
 * 수치는 전부 config.js 의 APP_DATA(2026년 확정값)에서만 가져옵니다.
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
    { key: 'freelancer', label: '프리랜서', note: '3.3%·지역가입' },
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

    var nps = round10(base * ((employee ? R.nps.employeeAfter : R.nps.localAfter) -
                              (employee ? R.nps.employeeBefore : R.nps.localBefore)));

    // 건강보험 + 노인장기요양 (근로자는 절반 부담)
    var nhisDiffRate;
    if (employee) {
      nhisDiffRate = ((R.nhis.after - R.nhis.before) + (R.nhis.ltcAfter - R.nhis.ltcBefore)) / 100 * R.nhis.workerShare;
    } else {
      nhisDiffRate = ((R.nhis.after - R.nhis.before) + (R.nhis.ltcAfter - R.nhis.ltcBefore)) / 100;
    }
    var nhis = round10(income * nhisDiffRate);

    var out = [];
    out.push({
      id: 'nps',
      emoji: '🏦',
      title: employee ? '국민연금 9% → 9.5%' : '국민연금 9% → 9.5% (전액 본인)',
      desc: employee
        ? '근로자 부담이 4.5%에서 4.75%로 0.25%p 올랐습니다. 2033년 13%까지 매년 0.5%p씩 더 오릅니다.'
        : '지역가입자는 인상분 0.5%p를 혼자 냅니다. 소득이 같아도 직장인보다 두 배로 늘어납니다.',
      monthly: -nps,
      annual: -nps * 12,
      source: 'mohwPension',
      basis: '2026.1월분부터'
    });
    out.push({
      id: 'nhis',
      emoji: '🏥',
      title: '건강보험 7.19% · 장기요양 0.9448%',
      desc: employee
        ? '건강보험료율이 0.1%p, 장기요양보험료율이 0.0266%p 올랐습니다. 근로자는 절반만 부담합니다.'
        : '건강보험료율 0.1%p와 장기요양보험료율 0.0266%p 인상분을 전액 부담합니다. 재산보험료 부과점수당 금액도 211.5원으로 올랐습니다.',
      monthly: -nhis,
      annual: -nhis * 12,
      source: 'mohwNhis',
      basis: '2026.1월분부터'
    });

    var inItems = [];
    if (input.kids > 0) {
      var creditAnnual = childCreditAnnual(input.kids);
      var raise = D.childCredit.raisePerChild * input.kids;
      var monthCredit = childCreditMonthly(input.kids);
      inItems.push({
        id: 'childCredit',
        emoji: '👶',
        title: '자녀세액공제 자녀 1명당 +10만원',
        desc: input.kids + '명이면 연 ' + (creditAnnual / 10000) + '만원(지난해 ' +
          (input.kids === 1 ? 15 : input.kids === 2 ? 35 : 65) + '만원). 2026년 3월부터 매달 ' +
          monthCredit.toLocaleString('ko-KR') + '원씩 덜 떼고, 연말정산에서 정산합니다.',
        monthly: monthCredit,
        annual: raise,
        source: 'ntsChild',
        basis: '2026.3월 급여부터'
      });
    }

    // 신청·가입해야 받는 돈 (합계에는 넣지 않음)
    var apply = [];
    if (input.age === '19') {
      var prefer = round10(D.youthSaving.monthlyMax * D.youthSaving.matchPrefer);
      apply.push({
        id: 'youthSaving',
        emoji: '🌱',
        title: '청년미래적금 정부기여금 최대 월 ' + (prefer / 10000) + '만원',
        desc: '만 19~34세, 월 50만원까지 납입하면 정부가 6%(우대형 12%)를 더 넣어 줍니다. 3년 만기·비과세, 2026년 6월 22일 출시했습니다.',
        monthly: prefer,
        annual: prefer * D.youthSaving.months,
        source: 'fscYouth',
        basis: '가입·요건 충족 시'
      });
    }
    if (input.age === '65') {
      apply.push({
        id: 'basicPension',
        emoji: '🧓',
        title: '기초연금 월 349,700원 (+7,190원)',
        desc: '2025년 342,510원에서 2.1% 올랐습니다. 부부가구는 559,520원(+11,520원)입니다. 소득인정액이 단독 247만원 이하일 때 받습니다.',
        monthly: D.basicPension.single2026 - D.basicPension.single2025,
        annual: (D.basicPension.single2026 - D.basicPension.single2025) * 12,
        source: 'mohwBasic',
        basis: '수급자 기준'
      });
    }
    if (input.job !== 'employee' && income < 800000) {
      apply.push({
        id: 'localSupport',
        emoji: '🤝',
        title: '저소득 지역가입자 국민연금 지원 최대 37,950원',
        desc: '2026년부터 월 소득 80만원 미만이면 납부 재개 여부와 상관없이 보험료의 절반을 최대 1년 지원합니다.',
        monthly: 37950,
        annual: 37950 * 12,
        source: 'mohwPension',
        basis: '신청·요건 충족 시'
      });
    }
    if (input.age === '19') {
      apply.push({
        id: 'kpass',
        emoji: '🚌',
        title: 'K-패스(모두의카드) 청년 30% 환급',
        desc: '월 15회 이상 대중교통을 타면 교통비의 30%를 다음 달 돌려받습니다. 서울·경기·인천은 만 39세까지, 시차출퇴근 시간대는 2026년 12월 31일까지 60%입니다.',
        monthly: 0,
        annual: 0,
        source: 'molitKpass',
        basis: '카드 등록·월 15회'
      });
    }
    if (input.age === '65') {
      apply.push({
        id: 'kpassSenior',
        emoji: '🚌',
        title: 'K-패스 어르신 30% 환급 (2026년 신설)',
        desc: '만 65세 이상이면 일반 20%에서 30%로 올랐습니다. 카드 등록 후 월 15회 이상 타면 자동 적용됩니다.',
        monthly: 0,
        annual: 0,
        source: 'molitKpass',
        basis: '카드 등록·월 15회'
      });
    }
    if (input.kids > 0) {
      apply.push({
        id: 'childAllowance',
        emoji: '🍼',
        title: '아동수당 9세 미만으로 확대',
        desc: '2026년부터 9세 미만(0~8세)까지 월 10만원을 받습니다. 비수도권 +5천원, 인구감소지역 +1만~2만원이 붙습니다. 2017년생은 나이와 상관없이 2026년 1~12월분을 받습니다.',
        monthly: D.childAllowance.monthly,
        annual: D.childAllowance.monthly * 12,
        source: 'mohwChild',
        basis: '8세 자녀가 있다면'
      });
    }

    // 알아둘 변화 (금액 없음)
    var notes = [];
    if (input.kids > 0) {
      var limitPlus = income * 12 <= D.cardDeduction.highIncome
        ? Math.min(D.cardDeduction.maxExtra, D.cardDeduction.perChild * input.kids)
        : Math.min(D.cardDeduction.maxExtraHigh, D.cardDeduction.perChildHigh * input.kids);
      var save = round10(limitPlus * marginalRate(income * 12));
      notes.push({
        id: 'cardLimit',
        emoji: '💳',
        title: '카드 소득공제 한도 +' + (limitPlus / 10000) + '만원',
        desc: '자녀 1명당 50만원(총급여 7천만원 초과는 25만원) 한도가 늘었습니다. 카드를 한도까지 썼다면 세금이 약 ' + (save / 10000) + '만원 줄어듭니다. 2028년 12월 31일까지 적용됩니다.',
        source: 'moefTax',
        basis: '한도까지 쓴 경우'
      });
      notes.push({
        id: 'childcare',
        emoji: '🧸',
        title: '보육수당 비과세 자녀 1인당 20만원',
        desc: '6세 이하 자녀 보육수당 비과세 한도가 ‘근로자 1인당 20만원’에서 ‘자녀 1인당 20만원’으로 늘었습니다. 회사에서 보육수당을 받는다면 신청해 두세요.',
        source: 'moefTax',
        basis: '2026.1.1 지급분부터'
      });
      notes.push({
        id: 'artsClass',
        emoji: '🎨',
        title: '초등 저학년 예체능 학원비 세액공제',
        desc: '만 9세 미만 자녀의 예체능 학원비가 교육비 세액공제 대상에 새로 들어갔습니다. 교육비 한도(자녀 1명당 300만원) 안에서 15%를 돌려받습니다.',
        source: 'moefTax',
        basis: '2026.1.1 지출분부터'
      });
    }
    if (input.housing === 'wolse') {
      notes.push({
        id: 'rent2026',
        emoji: '🏠',
        title: '월세 세액공제, 2026년엔 그대로',
        desc: '올해 낸 월세는 연 1,000만원까지 15~17% 공제입니다. 2026년에는 주말부부가 각각 공제받는 것과 3자녀 가구 주택 면적 100㎡ 확대만 바뀌었습니다.',
        source: 'moefTax',
        basis: '총급여 8천만원 이하'
      });
    }
    if (input.job === 'employee' && income < D.minimumWage.monthly) {
      notes.push({
        id: 'minimum',
        emoji: '⚖️',
        title: '최저임금 월 2,156,880원과 비교',
        desc: '2026년 최저임금은 시급 10,320원, 월 환산 2,156,880원(주 40시간·209시간)입니다. 내 월급이 이보다 적다면 근로시간이 짧은지부터 확인해 보세요.',
        source: 'moel',
        basis: '2026.1.1~12.31'
      });
    }

    var outTotal = out.reduce(function (s, it) { return s + it.monthly; }, 0);
    var inTotal = inItems.reduce(function (s, it) { return s + it.monthly; }, 0);
    var net = outTotal + inTotal;

    return {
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
