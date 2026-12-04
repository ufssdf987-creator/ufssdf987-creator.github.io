/*!
 * config.js — 2026 달라지는 내 돈 10초 체크
 * ------------------------------------------------------------------
 * 1) DATA: 2026년에 실제 시행 중인 제도 수치와 출처. (추측값 금지)
 *    → 해가 바뀌면 이 블록의 숫자·출처만 갱신하면 됩니다.
 * 2) adsense: 광고 단위(슬롯) ID. 승인 전에는 빈 값이면 자리가 나오지 않습니다.
 * 3) coupang: 검증된 파트너스 링크만. url 이 비면 카드가 나타나지 않습니다.
 * 4) siteUrl: 공유 문구·카드에 쓰는 실제 배포 주소.
 */
window.APP_DATA = {
  year: 2026,
  baseDate: '2026-12-04',
  version: '1.0.1',

  /* ── 2026년 확정 수치 ─────────────────────────────────────── */
  rates: {
    // 국민연금: 2025년 9% → 2026년 9.5% (2025.4 국민연금법 개정, 2033년 13%까지 매년 +0.5%p)
    nps: {
      employeeBefore: 0.045,
      employeeAfter: 0.0475,
      localBefore: 0.09,
      localAfter: 0.095,
      baseCap: 6590000,          // 2026.7.1~2027.6.30 기준소득월액 상한 659만원
      baseCapDate: '2026.7~2027.6'
    },
    // 건강보험 7.09% → 7.19% / 노인장기요양 0.9182% → 0.9448%(건강보험료의 13.14%)
    nhis: {
      before: 7.09,
      after: 7.19,
      ltcBefore: 0.9182,
      ltcAfter: 0.9448,
      ltcOnNhis: 13.14,          // 2026년 장기요양보험료율(건강보험료 대비, %)
      workerShare: 0.5
    },
    // 고용보험(실업급여) 1.8%, 근로자 0.9% — 2026년 동결
    employment: { total: 1.8, worker: 0.9 }
  },

  minimumWage: {
    hourly: 10320,
    monthly: 2156880,
    hours: 209,
    prevHourly: 10030,
    risePercent: 2.9,
    from: '2026-01-01',
    to: '2026-12-31'
  },

  // 자녀세액공제: 2026년부터 자녀 1명당 10만원 인상 (1명 25만·2명 55만·3명 95만)
  childCredit: {
    base: { 1: 250000, 2: 550000 },
    perExtra: 400000,
    prev: { 1: 150000, 2: 350000, 3: 650000, perExtra: 300000 },
    raisePerChild: 100000,
    // 2026.3.1 이후 원천징수분 자녀 공제(간이세액표 차감액, 월)
    monthlyWithholding: { 1: 8330, 2: 16670, 3: 25000, perExtra: 8330 },
    minAge: 9,
    maxAge: 20
  },

  // 신용카드 등 소득공제 기본한도: 자녀 1명당 50만원(최대 100만), 총급여 7천만원 초과는 25만원(최대 50만)
  cardDeduction: {
    baseLimit: 3000000,
    baseLimitHigh: 2500000,
    perChild: 500000,
    perChildHigh: 250000,
    maxExtra: 1000000,
    maxExtraHigh: 500000,
    highIncome: 70000000,
    until: '2028-12-31'
  },

  childcareAllowance: { taxFreePerChild: 200000 },   // 6세 이하 보육수당 비과세, 자녀 1인당 월 20만원

  childAllowance: {                                  // 아동수당
    monthly: 100000,
    ageUnder: 9,                                     // 2026년은 9세 미만
    extra: { nonCapital: 5000, depop: 10000, depopSpecial: 20000 }
  },

  parentalBenefit: { age0: 1000000, age1: 500000 },  // 2026년 전년과 동일

  basicPension: {
    single2026: 349700,
    single2025: 342510,
    couple2026: 559520,
    couple2025: 548000,
    thresholdSingle: 2470000,
    age: 65
  },

  youthSaving: {                                     // 청년미래적금 (2026.6.22 출시)
    monthlyMax: 500000,
    months: 36,
    matchNormal: 0.06,
    matchPrefer: 0.12,
    ageMin: 19,
    ageMax: 34
  },

  kpass: {
    youthRate: 30,
    seniorRate: 30,
    generalRate: 20,
    youthMaxAge: 34,
    youthMaxAgeSeoul: 39,
    ridesPerMonth: 15
  },

  /* ── 출처 (화면 하단·항목 배지에 표시) ─────────────────────── */
  sources: {
    moel: { label: '고용노동부 고시 제2025-47호', date: '2025.8.5', note: '2026년 적용 최저임금' },
    mohwPension: { label: '보건복지부 「2026년 국민연금제도, 이렇게 달라집니다」', date: '2025.12.29', note: '국민연금법 개정(2025.4)' },
    mohwNhis: { label: '보건복지부 「2026년 건강보험료율 7.19%로 결정」', date: '2025.8.28', note: '건강보험정책심의위원회 의결' },
    mohwLtc: { label: '보건복지부 「2026년도 장기요양보험료율 0.9448%」', date: '2025.11.4', note: '장기요양위원회 의결' },
    moefTax: { label: '기획재정부 「2026년부터 이렇게 달라집니다」', date: '2026.1.2', note: '2026년 시행 세제' },
    ntsChild: { label: '소득세법 제59조의2(법률 제21221호)', date: '2025.12.23', note: '2026.1.1 시행 · 기재부 시행령 개정 2026.1.16' },
    mohwBasic: { label: '보건복지부 「국민연금·기초연금 급여 2.1% 인상 확정」', date: '2026.1.9', note: '기초연금 고시 제2026-156호' },
    mohwChild: { label: '보건복지부 「2026년 부모급여, 이렇게 지원합니다」', date: '2026.1.14', note: '아동수당법 부칙(2026.3.20 개정)' },
    fscYouth: { label: '금융위원회 청년미래적금 안내', date: '2026.6.15', note: '2026.6.22 출시' },
    molitKpass: { label: '국토교통부·모두의카드(K-패스) 안내', date: '2026.10.1', note: '2026.1.1 정액형 도입' },
    kepco: { label: '한국전력 연료비조정단가 공지', date: '2026.6.19', note: '2026년 3분기 +5.0원/kWh 유지' },
    ntsEitc: { label: '국세청 「근로·자녀장려금」 보도자료', date: '2026.11.2', note: '확대는 2027년 귀속분부터' },
    assembly: { label: '2026.12.2 국회 본회의 의결(소득세법·조특법 개정안)', date: '2026.12.2', note: '공포 전 · 2027.1.1 지급분부터' }
  },

  /* ── 2027년 예고 (국회 의결·확정된 것만, 본문 합계에는 넣지 않음) ── */
  nextYear: [
    {
      emoji: '🏠',
      title: '월세 세액공제 한도 연 1,400만원',
      desc: '지금은 연 1,000만원까지인데, 2027년 1월 1일 이후 낸 월세부터 1,400만원까지 공제 대상이 됩니다. 청년(15~34세)은 2029년까지 총급여와 상관없이 17%가 적용됩니다.',
      source: 'assembly',
      status: '국회 의결 · 공포 전'
    },
    {
      emoji: '💵',
      title: '근로장려금 확대 (2027년 귀속분부터)',
      desc: '최대 지급액이 단독 180만원·홑벌이 310만원·맞벌이 360만원으로 오르고, 소득요건도 단독 2,600만원·홑벌이 3,700만원·맞벌이 5,200만원으로 완화됩니다. 2027년 9월 신청분부터입니다.',
      source: 'ntsEitc',
      status: '2026년 세법개정안'
    }
  ],

  /* ── 변동 없음 (오해 방지) ───────────────────────────────── */
  unchanged: [
    { emoji: '🧾', title: '고용보험 0.9%', desc: '근로자 부담은 2026년에도 0.9% 그대로입니다. 2027년 1.0% 인상안은 입법예고 단계로 확정되지 않았습니다.' },
    { emoji: '📊', title: '소득세 과세표준 구간', desc: '1,400만·5,000만·8,800만원 경계와 6~45% 세율이 그대로 적용됩니다. 2026년에 구간을 올리는 법은 통과되지 않았습니다.' },
    { emoji: '💡', title: '주택용 전기요금', desc: '2026년에도 주택용 요금표는 동결이고, 연료비조정단가도 +5.0원/kWh가 유지됐습니다(2026년 1~3분기 공지 기준).' },
    { emoji: '🏠', title: '월세 세액공제 한도·공제율', desc: '2026년에 낸 월세는 지금처럼 연 1,000만원까지 15~17% 공제입니다. 2026년에는 주말부부 각각 공제와 3자녀 가구 100㎡ 확대만 바뀌었습니다.' },
    { emoji: '👶', title: '부모급여 금액', desc: '0세 월 100만원, 1세 월 50만원으로 2025년과 같습니다.' }
  ]
};

window.APP_CONFIG = {
  version: '1.0.1',
  siteName: '2026 달라지는 내 돈 10초 체크',
  siteUrl: 'https://ufssdf987-creator.github.io/2026-money-check/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: { top: '', mid: '', bottom: '' },
    showPlaceholders: false
  },

  coupang: {
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '내 돈 체크하고 장보기',
    subheading: '바뀐 보험료·세금 확인한 김에, 2026년에도 쓸 생활용품 3종.',
    items: [
      { name: '카시오 일반용 계산기 AX-120ST', tag: '사무용 · 14,830원', emoji: '🧮', url: 'https://link.coupang.com/a/i9GHcPSfSu', cta: '쿠팡에서 보기' },
      { name: '크리넥스 데코 앤 소프트 화장지 3겹 24개입', tag: '37m · 3겹 · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4 · 석 달치 대용량', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    moelMinimum: 'https://www.moel.go.kr/minwon/minwage/minwageInfo.do',
    nps: 'https://www.nps.or.kr/',
    nhis: 'https://www.nhis.or.kr/',
    hometax: 'https://www.hometax.go.kr/',
    bokjiro: 'https://www.bokjiro.go.kr/',
    kpass: 'https://www.kpass.go.kr/',
    youthSaving: 'https://www.fsc.go.kr/'
  },

  share: { hashtag: '#2026내돈체크 #최저임금 #4대보험 #연말정산' }
};
