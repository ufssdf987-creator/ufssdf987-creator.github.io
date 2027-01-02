/*!
 * calc.js — 중소기업 취업자 소득세 감면 엔진 (2027년 지방우대 권역 개정 + 2026년 종전 비교)
 * 모든 수치의 단일 출처입니다. 화면(app.js)은 이 RULES 밖의 숫자를 만들지 않습니다.
 *
 * 근거 (2027-01-02 확인 · 국가법령정보센터 현행 조문)
 *  · 조세특례제한법 제30조 제1항 (법률 제22152호, 2026.12.22. 공포, 2027.1.1. 시행
 *      — 같은 날 공포된 타법개정 법률 제22159호로 그 시행본이 표시됨)
 *      — 2012.1.1.(60세 이상·장애인 2014.1.1., 경력단절 2017.1.1.)부터 2029.12.31.까지 취업한
 *        청년·60세 이상·장애인·경력단절 근로자에게 취업일부터의 기간 동안 발생한 근로소득세를 감면
 *        (과세기간별 200만원 한도). 감면기간은 다른 중소기업체로 옮겨도 최초 취업일부터 계산.
 *      1. 청년: 근무 중인 사업장 소재지에 따라
 *         1권역(제10조 제1항 제1호 나목1) 5년 · 90%  2권역 6년 · 90%
 *         3권역 7년 · 90%                          4권역 10년 · 90%
 *         (병역 이행 후 1년 이내 복직 특례: 권역별 최대 7·8·9·12년)
 *      2. 청년 외: 3년, 1권역 70% · 2권역 75% · 3권역 80% · 4권역 90%
 *  · 조세특례제한법 부칙 <법률 제22152호> 제12조
 *      ① 제30조제1항 개정규정은 시행 이후 취업하여 지급받는 소득부터 적용
 *      ② 시행 전 취업자로서 2025.12.31. 기준 종전 제30조제1항 감면기간이 종료되지 아니한 근로자에
 *         대해서는 개정 규정에 따른 감면기간 중 2027.1.1. 이후 발생하는 소득에 개정 규정을 적용
 *  · 지방우대지수 운영 및 관리 규정 (행정안전부 고시 제2026-66호, 2026.11.3. 시행) 제4조·별표
 *      — 전국 229개 시·군·구: 1권역 58 · 2권역 55 · 3권역 55 · 4권역 61
 *      ※ 세법상 권역 지정·근무지 변경 기준(법 제30조 제9항 위임)을 정하는 조세특례제한법 시행령
 *        개정은 2027-01-02 현재 공포 전(2027년 2월 정기 개정 예정)이라, 이 표는 고시 별표를 참고 기준으로 씁니다.
 *  · 조세특례제한법 시행령 제27조 제1항·제2항·제3항·제5항·제8항·제9항 — 대상자·제외 대상·업종,
 *      감면세액 = A × (B/C) × (D/E) × F (과세기간별 200만원 한도)
 *      감면 시 근로소득세액공제액 = A × [1 − (B/C)]
 *  · 지방세특례제한법 제116조·시행령 제69조 제6항 — 개인지방소득세 감면 = 감면세액의 10%
 *  · 소득세법 제47조 제1항(근로소득공제)·제55조 제1항(기본세율)·제59조 제1항(근로소득세액공제)
 *      — 2027년 개정(법률 제22151호)에서도 이 세 조문의 금액·구간은 그대로
 *  · 국세기본법 제45조의2 제5항 — 연말정산분 경정청구는 납부기한(다음 연도 3월 10일) 후 5년
 *  · 2022.12.31. 개정 — 감면 한도 150만원 → 200만원(2023.1.1. 이후 발생 소득부터)
 */
(function (global) {
  'use strict';

  /* ── 행정안전부 고시 제2026-66호 별표 — 시·군·구 229곳 (2026-11-03 시행) ───────── */
  var ZONE_REGIONS = {
    '1': [
      // 서울 25개 자치구
      '서울 종로구', '서울 중구', '서울 용산구', '서울 성동구', '서울 광진구', '서울 동대문구', '서울 중랑구',
      '서울 성북구', '서울 강북구', '서울 도봉구', '서울 노원구', '서울 은평구', '서울 서대문구', '서울 마포구',
      '서울 양천구', '서울 강서구', '서울 구로구', '서울 금천구', '서울 영등포구', '서울 동작구', '서울 관악구',
      '서울 서초구', '서울 강남구', '서울 송파구', '서울 강동구',
      // 인천 9개 구
      '인천 제물포구', '인천 영종구', '인천 연수구', '인천 남동구', '인천 부평구', '인천 계양구', '인천 서해구',
      '인천 검단구', '인천 미추홀구',
      // 경기 24개 시·군
      '경기 수원시', '경기 성남시', '경기 의정부시', '경기 안양시', '경기 부천시', '경기 광명시', '경기 평택시',
      '경기 안산시', '경기 고양시', '경기 과천시', '경기 구리시', '경기 남양주시', '경기 오산시', '경기 시흥시',
      '경기 군포시', '경기 의왕시', '경기 하남시', '경기 용인시', '경기 파주시', '경기 이천시', '경기 김포시',
      '경기 화성시', '경기 광주시', '경기 양주시'
    ],
    '2': [
      // 광주 5개 자치구 (고시 표기: 전남광주)
      '광주 동구', '광주 서구', '광주 남구', '광주 북구', '광주 광산구',
      // 부산 11개 구
      '부산 중구', '부산 부산진구', '부산 동래구', '부산 남구', '부산 북구', '부산 해운대구', '부산 사하구',
      '부산 강서구', '부산 연제구', '부산 수영구', '부산 사상구',
      // 대구 5개 구
      '대구 중구', '대구 동구', '대구 북구', '대구 수성구', '대구 달서구',
      // 대전 5개 구
      '대전 동구', '대전 중구', '대전 서구', '대전 유성구', '대전 대덕구',
      // 울산 4개 구
      '울산 중구', '울산 남구', '울산 동구', '울산 북구',
      // 세종
      '세종특별자치시',
      // 경기 4곳
      '경기 안성시', '경기 포천시', '경기 여주시', '경기 양평군',
      // 강원 5곳
      '강원 춘천시', '강원 원주시', '강원 강릉시', '강원 속초시', '강원 인제군',
      // 충북 5곳
      '충북 충주시', '충북 청주시', '충북 진천군', '충북 음성군', '충북 증평군',
      // 충남 6곳
      '충남 천안시', '충남 아산시', '충남 서산시', '충남 계룡시', '충남 당진시', '충남 홍성군',
      // 전북 3곳
      '전북 전주시', '전북 군산시', '전북 익산시',
      // 경북 1곳
      '경북 구미시'
    ],
    '3': [
      // 전남 6곳
      '전남 목포시', '전남 여수시', '전남 순천시', '전남 나주시', '전남 광양시', '전남 무안군',
      // 부산 5곳
      '부산 서구', '부산 동구', '부산 영도구', '부산 금정구', '부산 기장군',
      // 대구 3곳
      '대구 서구', '대구 남구', '대구 달성군',
      // 인천 2곳
      '인천 강화군', '인천 옹진군',
      // 울산 1곳
      '울산 울주군',
      // 경기 3곳
      '경기 동두천시', '경기 연천군', '경기 가평군',
      // 강원 8곳
      '강원 동해시', '강원 홍천군', '강원 횡성군', '강원 영월군', '강원 평창군', '강원 철원군', '강원 화천군',
      '강원 양구군',
      // 충북 5곳
      '충북 제천시', '충북 보은군', '충북 옥천군', '충북 괴산군', '충북 단양군',
      // 충남 7곳
      '충남 공주시', '충남 보령시', '충남 논산시', '충남 청양군', '충남 예산군', '충남 태안군', '충남 부여군',
      // 전북 1곳
      '전북 완주군',
      // 경북 7곳
      '경북 포항시', '경북 경주시', '경북 김천시', '경북 경산시', '경북 칠곡군', '경북 예천군', '경북 영주시',
      // 경남 6곳
      '경남 진주시', '경남 사천시', '경남 김해시', '경남 거제시', '경남 양산시', '경남 창원시',
      // 제주
      '제주특별자치도'
    ],
    '4': [
      // 전남 16곳
      '전남 담양군', '전남 곡성군', '전남 구례군', '전남 고흥군', '전남 보성군', '전남 화순군', '전남 장흥군',
      '전남 강진군', '전남 해남군', '전남 영암군', '전남 함평군', '전남 영광군', '전남 장성군', '전남 완도군',
      '전남 진도군', '전남 신안군',
      // 대구 1곳
      '대구 군위군',
      // 강원 5곳
      '강원 태백시', '강원 삼척시', '강원 정선군', '강원 고성군', '강원 양양군',
      // 충북 1곳
      '충북 영동군',
      // 충남 2곳
      '충남 금산군', '충남 서천군',
      // 전북 10곳
      '전북 정읍시', '전북 남원시', '전북 김제시', '전북 진안군', '전북 무주군', '전북 장수군', '전북 임실군',
      '전북 순창군', '전북 고창군', '전북 부안군',
      // 경북 14곳
      '경북 안동시', '경북 영천시', '경북 상주시', '경북 문경시', '경북 의성군', '경북 청송군', '경북 영양군',
      '경북 영덕군', '경북 청도군', '경북 고령군', '경북 성주군', '경북 봉화군', '경북 울진군', '경북 울릉군',
      // 경남 12곳
      '경남 통영시', '경남 밀양시', '경남 의령군', '경남 함안군', '경남 창녕군', '경남 고성군', '경남 남해군',
      '경남 하동군', '경남 산청군', '경남 함양군', '경남 거창군', '경남 합천군'
    ]
  };

  var RULES = {
    verifiedAt: '2027-01-02',
    today: '2027-01-02',
    year: 2027,            /* 기본 계산 과세연도 — 2027년 개정 시행 */
    compareYear: 2026,     /* 「종전 2026년 귀속 비교」 모드 */
    /* 대상자 유형 — 조특법 제30조 제1항, 시행령 제27조 제1항
     * rate·years 는 2026년(종전) 귀속 기준입니다. 2027년 개정은 권역(zones)에 따라 달라집니다. */
    types: {
      youth: { label: '청년', rate: 0.9, years: 5, startFrom: 2012, note: '근로계약 체결일 현재 15~34세(병역 최대 6년 차감)' },
      senior: { label: '60세 이상', rate: 0.7, years: 3, startFrom: 2014, note: '근로계약 체결일 현재 60세 이상' },
      disabled: { label: '장애인', rate: 0.7, years: 3, startFrom: 2014, note: '장애인복지법 장애인·국가유공자 상이자 등' },
      career: { label: '경력단절 근로자', rate: 0.7, years: 3, startFrom: 2017, note: '1년 이상 근무 후 결혼·출산 등으로 퇴직, 2~15년 지난 뒤 재취업' }
    },
    /* 지방우대 권역 — 조특법 제30조 제1항 제1호·제2호 (법률 제22152호)
     * 청년: 기간 5·6·7·10년(감면율 모두 90%) / 청년 외: 3년, 감면율 70·75·80·90% */
    zones: [
      { id: '1', label: '1권역', short: '수도권 등', youthYears: 5, otherRate: 0.70, count: 58,
        hint: '서울 25개 구 · 인천 9개 구 · 경기 24개 시 등' },
      { id: '2', label: '2권역', short: '광역시·지방 중소도시', youthYears: 6, otherRate: 0.75, count: 55,
        hint: '부산·대구·대전·세종 · 춘천·천안·전주·구미 등' },
      { id: '3', label: '3권역', short: '지방 소도시·군', youthYears: 7, otherRate: 0.80, count: 55,
        hint: '강화·옹진 · 제천 · 제주 · 목포 · 창원 · 포항 등' },
      { id: '4', label: '4권역', short: '인구감소지역 등', youthYears: 10, otherRate: 0.90, count: 61,
        hint: '통영 · 금산 · 태백 · 안동 · 울릉 등 61곳' }
    ],
    /* 취업 기한 — 2027년 개정 2029.12.31. / 종전 2026.12.31. */
    joinDeadline: { new: { year: 2029, month: 12 }, old: { year: 2026, month: 12 } },
    /* 부칙 제12조 제2항 — 2025.12.31. 기준 종전 감면기간이 종료되지 아니한 근로자 */
    transition: { year: 2025, month: 12 },
    /* 감면 한도 — 2023.1.1. 이후 발생 소득부터 200만원 */
    limit: { from: 2023, amount: 2000000, before: 1500000 },
    /* 개인지방소득세 감면율 — 지특법 제116조 */
    localRate: 0.10,
    /* 소득세법 제47조 제1항 — 근로소득공제 (2027년 개정 없음) */
    earnedDeduction: {
      brackets: [
        { upTo: 5000000, rate: 0.70, base: 0, over: 0 },
        { upTo: 15000000, rate: 0.40, base: 3500000, over: 5000000 },
        { upTo: 45000000, rate: 0.15, base: 7500000, over: 15000000 },
        { upTo: 100000000, rate: 0.05, base: 12000000, over: 45000000 },
        { upTo: Infinity, rate: 0.02, base: 14750000, over: 100000000 }
      ],
      cap: 20000000
    },
    /* 소득세법 제55조 제1항 — 기본세율(누진공제), 2027년 개정 없음 */
    taxBrackets: [
      { upTo: 14000000, rate: 0.06, progressive: 0 },
      { upTo: 50000000, rate: 0.15, progressive: 1260000 },
      { upTo: 88000000, rate: 0.24, progressive: 5760000 },
      { upTo: 150000000, rate: 0.35, progressive: 15440000 },
      { upTo: 300000000, rate: 0.38, progressive: 19940000 },
      { upTo: 500000000, rate: 0.40, progressive: 25940000 },
      { upTo: 1000000000, rate: 0.42, progressive: 35940000 },
      { upTo: Infinity, rate: 0.45, progressive: 65940000 }
    ],
    /* 소득세법 제59조 제1항 — 근로소득세액공제 (2027년 개정 없음) */
    wageCredit: {
      lowTax: 1300000,      // 산출세액 130만원 이하: 55%
      lowRate: 0.55,
      highBase: 715000,     // 130만원 초과: 71만5천원 + 초과분 30%
      highRate: 0.30,
      limits: [
        { upTo: 33000000, amount: 740000, drop: 0, floor: 740000 },
        { upTo: 70000000, amount: 740000, drop: 0.008, floor: 660000 },
        { upTo: 120000000, amount: 660000, drop: 0.5, floor: 500000 },
        { upTo: Infinity, amount: 500000, drop: 0.5, floor: 200000 }
      ]
    },
    /* 경정청구 — 국세기본법 제45조의2 제5항: 연말정산세액 납부기한(다음 연도 3월 10일) 후 5년 */
    claim: { month: 3, day: 10, years: 5 },
    /* 2027년 개정 내용 메타 */
    reform: {
      law: '법률 제22152호',
      passed: '2026-12-02',
      promulgated: '2026-12-22',
      effective: '2027-01-01',
      deadline: 2029,
      noticeNo: '행정안전부 고시 제2026-66호(2026.11.3. 시행)',
      decreePending: true
    }
  };

  function num(v) {
    var n = Number(String(v == null ? '' : v).replace(/[^0-9.-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function int(v) { return Math.floor(num(v)); }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function floor10(v) { return Math.floor(Math.max(0, v) / 10) * 10; }

  function numText(v) {
    return Math.round(v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ── 권역 조회 ─────────────────────────────────────────────────── */
  function zoneOf(id) {
    var key = String(id == null ? '1' : id);
    for (var i = 0; i < RULES.zones.length; i++) {
      if (RULES.zones[i].id === key) return RULES.zones[i];
    }
    return RULES.zones[0];
  }

  function zoneRegions(id) {
    return (ZONE_REGIONS[String(id)] || []).slice();
  }

  /* ── 유형·권역·적용 기준 → 감면율·기간 ───────────────────────────
   * regime: '2027'(기본, 개정) | '2026'(종전 비교) */
  function typeRules(type, regime, zoneId) {
    var t = RULES.types[type] || RULES.types.youth;
    if (regime === '2026') {
      return {
        regime: '2026', type: type, label: t.label,
        rate: t.rate, years: t.years,
        youth: type === 'youth',
        zone: null
      };
    }
    var z = zoneOf(zoneId);
    var youth = type === 'youth';
    return {
      regime: '2027', type: type, label: t.label,
      rate: youth ? 0.9 : z.otherRate,
      years: youth ? z.youthYears : 3,
      youth: youth,
      zone: z
    };
  }

  /* ── 근로소득공제 — 소득세법 제47조 제1항 ───────────────────────── */
  function earnedDeduction(gross) {
    var g = Math.max(0, int(gross));
    if (g === 0) return 0;
    var d = RULES.earnedDeduction;
    var out = 0;
    for (var i = 0; i < d.brackets.length; i++) {
      var b = d.brackets[i];
      if (g <= b.upTo) {
        out = b.base + (g - b.over) * b.rate;
        break;
      }
    }
    return Math.min(Math.floor(out), d.cap);
  }

  /* ── 종합소득산출세액 — 소득세법 제55조 제1항 ─────────────────── */
  function taxOfBase(base) {
    var b = Math.max(0, int(base));
    if (b === 0) return 0;
    for (var i = 0; i < RULES.taxBrackets.length; i++) {
      var t = RULES.taxBrackets[i];
      if (b <= t.upTo) return Math.max(0, Math.floor(b * t.rate - t.progressive));
    }
    return 0;
  }

  /* ── 근로소득세액공제 — 소득세법 제59조 제1항 ─────────────────── */
  function wageTaxCredit(tax, gross) {
    var t = Math.max(0, int(tax));
    var g = Math.max(0, int(gross));
    if (t === 0) return 0;
    var w = RULES.wageCredit;
    var raw = t <= w.lowTax ? t * w.lowRate : w.highBase + (t - w.lowTax) * w.highRate;
    var limit = w.limits[w.limits.length - 1].amount;
    for (var i = 0; i < w.limits.length; i++) {
      var l = w.limits[i];
      if (g <= l.upTo) {
        limit = i === 0 ? l.amount : Math.max(l.amount - (g - w.limits[i - 1].upTo) * l.drop, l.floor);
        break;
      }
    }
    return Math.floor(Math.min(raw, limit) + 1e-6);
  }

  /* ── 감면 한도 (귀속연도별) ───────────────────────────────────── */
  function limitFor(year) {
    return year >= RULES.limit.from ? RULES.limit.amount : RULES.limit.before;
  }

  /* ── 종전(2026년 이하) 감면 기간 — 유형별 5년/3년 ───────────────── */
  function oldPeriod(type, startYear, startMonth) {
    var t = RULES.types[type] || RULES.types.youth;
    var sy = int(startYear);
    var sm = clamp(int(startMonth) || 1, 1, 12);
    return {
      type: type,
      label: t.label,
      rate: t.rate,
      years: t.years,
      startFrom: t.startFrom,
      startYear: sy,
      startMonth: sm,
      endYear: sy + t.years,
      endMonth: sm,
      old: true
    };
  }

  /* ── 감면 기간 — 취업일부터 N년이 되는 날이 속하는 달까지 ─────────
   * 2027년 개정(기본)이면 권역별 기간(청년 5·6·7·10년 / 청년 외 3년). */
  function period(type, startYear, startMonth, regime, zoneId) {
    var tr = typeRules(type, regime, zoneId);
    var sy = int(startYear);
    var sm = clamp(int(startMonth) || 1, 1, 12);
    var t = RULES.types[type] || RULES.types.youth;
    return {
      type: type,
      label: tr.label,
      rate: tr.rate,
      years: tr.years,
      startFrom: t.startFrom,
      startYear: sy,
      startMonth: sm,
      endYear: sy + tr.years,
      endMonth: sm,
      zone: tr.zone ? tr.zone.id : null,
      regime: tr.regime
    };
  }

  /* 그 해에 감면 대상인 달 수(0~12) */
  function monthsEligible(p, year) {
    if (!p.startYear) return 0;
    if (year < p.startYear) return 0;
    if (year > p.endYear) return 0;
    if (year === p.startYear) return 12 - p.startMonth + 1;
    if (year === p.endYear) return p.endMonth;
    return 12;
  }

  /* 경정청구 마감일 — 납부기한(다음 연도 3월 10일) + 5년, 주말이면 다음 평일 */
  function claimDeadline(incomeYear) {
    var y = incomeYear + 1 + RULES.claim.years;
    var d = new Date(Date.UTC(y, RULES.claim.month - 1, RULES.claim.day));
    var day = d.getUTCDay();
    if (day === 6) d.setUTCDate(d.getUTCDate() + 2);
    else if (day === 0) d.setUTCDate(d.getUTCDate() + 1);
    var iso = d.toISOString().slice(0, 10);
    return {
      date: iso,
      text: iso.replace(/-/g, '. ').replace(/\. (\d\d)$/, '. $1.'),
      closed: iso < RULES.today
    };
  }

  function compute(input) {
    input = input || {};
    var regime = input.regime === '2026' ? '2026' : '2027';
    var year = regime === '2026' ? RULES.compareYear : RULES.year;
    var type = RULES.types[input.type] ? input.type : 'youth';
    var zone = zoneOf(input.zone);
    var tr = typeRules(type, regime, zone.id);
    var oldTr = RULES.types[type];
    var p = period(type, input.startYear, input.startMonth, regime, zone.id);
    var oldP = oldPeriod(type, input.startYear, input.startMonth);
    var gross = Math.max(0, int(input.gross));
    var workedMonths = clamp(int(input.months == null ? 12 : input.months), 0, 12);
    var share = clamp(num(input.share == null ? 100 : input.share), 0, 100) / 100;
    var mode = input.mode === 'tax' ? 'tax' : 'gross';
    var deductions = mode === 'gross' ? Math.max(0, int(input.deductions)) : 0;
    var paidTax = Math.max(0, int(input.paidTax));
    var pastYears = clamp(int(input.pastYears), 0, RULES.claim.years);

    var eligibleMonths = monthsEligible(p, year);
    var months = Math.min(eligibleMonths, workedMonths);
    var limit = limitFor(year);

    /* 자격 판정 */
    var reason = 'ok';
    var transition = '';
    var oldEndAbs = p.startYear ? (p.startYear + oldTr.years) * 12 + p.startMonth : 0;
    var cutoffAbs = RULES.transition.year * 12 + RULES.transition.month;
    var transitionEligible = false;
    if (!p.startYear) reason = 'no-start';
    else if (p.startYear < p.startFrom) reason = 'before-type-start';
    else if (regime === '2027') {
      if (p.startYear > RULES.joinDeadline.new.year) {
        reason = 'after-deadline';
      } else if (p.startYear < RULES.year) {
        /* 2027.1.1. 전 취업 — 부칙 제12조 제2항 */
        transitionEligible = oldEndAbs > cutoffAbs;
        if (transitionEligible) transition = 'existing-new-rule';
        else { transition = 'existing-excluded'; reason = 'transition-excluded'; }
      } else {
        transition = 'new-joiner';
      }
    } else {
      transition = 'old-regime';
      if (p.startYear > RULES.joinDeadline.old.year) reason = 'after-deadline';
    }
    if (reason === 'ok' && p.startYear > year) reason = 'before-start';
    else if (reason === 'ok' && p.startYear && eligibleMonths === 0) reason = 'after-period';

    var hasInput = gross > 0 && reason !== 'no-start';

    /* 소득·세액 */
    var earnedDed = 0;
    var earnedIncome = 0;
    var taxBase = 0;
    var computedTax = 0;
    if (mode === 'gross') {
      earnedDed = earnedDeduction(gross);
      earnedIncome = Math.max(0, gross - earnedDed);
      taxBase = Math.max(0, earnedIncome - Math.min(deductions, earnedIncome));
      computedTax = taxOfBase(taxBase);
    } else {
      computedTax = Math.max(0, int(input.tax));
    }

    /* 감면세액 — 시행령 제27조 제8항: A × (B/C) × (D/E) × F */
    var creditRaw = 0;
    var credit = 0;
    if (hasInput && reason === 'ok' && computedTax > 0 && share > 0) {
      creditRaw = Math.floor(computedTax * share * p.rate + 1e-6);
      credit = Math.min(creditRaw, limit);
    }
    var limitHit = creditRaw > limit;
    var localCredit = floor10(credit * RULES.localRate);

    /* 근로소득세액공제 조정 — 시행령 제27조 제9항 */
    var wageCreditBefore = hasInput ? wageTaxCredit(computedTax, gross) : 0;
    var creditRatio = computedTax > 0 ? Math.min(1, credit / computedTax) : 0;
    var wageCreditAfter = computedTax > 0 ? Math.round(wageCreditBefore * (1 - creditRatio)) : 0;
    var wageCreditLost = wageCreditBefore - wageCreditAfter;

    var taxBefore = Math.max(0, computedTax - wageCreditBefore);
    var taxAfter = Math.max(0, computedTax - credit - wageCreditAfter);
    var saved = taxBefore - taxAfter;

    /* 연차·잔여 기간 */
    var yearIndex = p.startYear ? year - p.startYear + 1 : 0;
    var remainingMonths = 0;
    if (p.startYear) {
      var endAbs = p.endYear * 12 + p.endMonth;
      var nowAbs = year * 12 + 12;
      remainingMonths = Math.max(0, endAbs - nowAbs);
    }

    /* 과거 연도 경정청구 — 2027.1.1. 전 소득분(2026년 이하)은 종전 규정(90%·5년 / 70%·3년) 적용 */
    var past = [];
    var pastTotal = 0;
    var pastLocalTotal = 0;
    for (var i = 0; i < pastYears; i++) {
      var y = year - 1 - i;
      var pMonths = (oldP.startYear >= oldP.startFrom && oldP.startYear <= RULES.joinDeadline.old.year)
        ? monthsEligible(oldP, y) : 0;
      var pLimit = limitFor(y);
      var pGross = Math.max(0, int((input.pastGross || {})[y] != null ? input.pastGross[y] : gross));
      var pTax = 0;
      var pBase = 0;
      var pCreditRaw = 0;
      var pCredit = 0;
      if (mode === 'gross') {
        var pEarned = earnedDeduction(pGross);
        var pIncome = Math.max(0, pGross - pEarned);
        pBase = Math.max(0, pIncome - Math.min(deductions, pIncome));
        pTax = taxOfBase(pBase);
      } else {
        pTax = computedTax;
      }
      if (pMonths > 0 && pTax > 0 && share > 0) {
        pCreditRaw = Math.floor(pTax * share * oldTr.rate + 1e-6);
        pCredit = Math.min(pCreditRaw, pLimit);
      }
      var pLocal = floor10(pCredit * RULES.localRate);
      past.push({
        year: y,
        months: pMonths,
        gross: pGross,
        taxBase: pBase,
        tax: pTax,
        rate: oldTr.rate,
        creditRaw: pCreditRaw,
        credit: pCredit,
        local: pLocal,
        total: pCredit + pLocal,
        limit: pLimit,
        limitHit: pCreditRaw > pLimit,
        deadline: claimDeadline(y)
      });
      pastTotal += pCredit;
      pastLocalTotal += pLocal;
    }

    var notes = [];
    if (transition === 'existing-new-rule' && reason !== 'before-type-start' && reason !== 'after-deadline') {
      notes.push('2027년 1월 1일 전 취업자이지만 2025년 12월 31일 기준 종전 감면기간(' + oldP.startYear + '. '
        + oldP.startMonth + '. ~ ' + oldP.endYear + '. ' + oldP.endMonth + '.)이 남아 있어 부칙 제12조 제2항에 따라 '
        + '2027년 1월 1일 이후 소득분부터 개정 규정(권역별 기간·감면율)을 적용합니다. '
        + '2026년 이하 소득분은 종전 규정(청년 90%·5년, 청년 외 70%·3년)이고, 과거 연도 계산도 종전 기준입니다.');
    }
    if (reason === 'transition-excluded') {
      notes.push('2027년 1월 1일 전 취업자로서 2025년 12월 31일 기준 종전 감면기간(' + oldP.startYear + '. '
        + oldP.startMonth + '. ~ ' + oldP.endYear + '. ' + oldP.endMonth + '.)이 이미 끝나 부칙 제12조 제2항의 대상이 아닙니다. '
        + '권역별로 늘어난 감면기간은 다시 살아나지 않아 ' + year + '년 소득에는 감면이 적용되지 않습니다.');
    }
    if (regime === '2026') {
      notes.push('종전 규정(2026년 귀속) 기준입니다. 권역과 관계없이 청년 90%·5년, 청년 외 70%·3년이 적용됩니다. '
        + '2027년 개정 기준과 비교하려면 적용 기준을 「2027년 개정」으로 바꾸세요.');
    }
    if (reason === 'before-start') {
      notes.push(p.startYear + '년 ' + p.startMonth + '월 취업 예정이면 그 해부터 감면 대상입니다(개정 기간 ' + p.startYear + '. '
        + p.startMonth + '. ~ ' + p.endYear + '. ' + p.endMonth + '.). ' + year + '년 소득에는 아직 적용되지 않습니다.');
    }
    if (reason === 'after-period' && hasInput) {
      notes.push('감면 기간(' + p.startYear + '. ' + p.startMonth + '. ~ ' + p.endYear + '. ' + p.endMonth
        + '.)이 ' + year + '년에 끝나 올해는 감면 대상이 아닙니다. 기간은 이직해도 최초 취업일부터 세므로 되돌릴 수 없습니다.');
    }
    if (reason === 'after-deadline') {
      if (regime === '2026') {
        notes.push('2026년 귀속은 2026년 12월 31일까지 취업한 사람이 대상입니다. '
          + '2027년 1월 1일 이후 취업·소득분은 2027년 개정 규정(취업기한 2029년, 권역별 기간·감면율)을 확인하세요.');
      } else {
        notes.push('2027년 개정 조문의 취업 기한은 ' + RULES.joinDeadline.new.year + '년 12월 31일까지입니다. '
          + RULES.joinDeadline.new.year + '년 이후 취업분은 감면 대상이 아닙니다.');
      }
    }
    if (reason === 'before-type-start') {
      notes.push(p.label + '은(는) ' + p.startFrom + '. 1. 1. 이후 취업분부터 감면 대상입니다.');
    }
    if (reason === 'ok' && hasInput && share >= 0.999) {
      /* 근무 개월이 12개월이 아니면 D/E 비율을 얼마로 넣어야 하는지 안내합니다.
         (값을 자동으로 바꾸지 않고, 비율은 이용자가 직접 넣습니다) */
      var basis = Math.min(workedMonths > 0 ? workedMonths : 12, eligibleMonths);
      if (basis < 12) {
        notes.push('이 회사에서 ' + basis + '개월 근무했다면, 총급여가 12개월치일 때 감면대상 급여 비율은 약 '
          + Math.round(basis / 12 * 100) + '%입니다. 급여가 고르지 않으면 실제 비중을 직접 넣으세요.');
      }
    }
    if (limitHit && hasInput) {
      notes.push('감면율을 적용한 세액이 연 한도 ' + numText(limit) + '원을 넘어 한도까지만 감면됩니다. '
        + '한도에 걸린 해도 감면 기간은 그대로 흘러갑니다(이월 없음).');
    }
    if (hasInput && computedTax === 0) {
      notes.push('산출세액이 0원이라 감면할 세금이 없습니다. 소득공제를 다 반영했는지 확인해 보세요.');
    }

    return {
      regime: regime,
      year: year,
      zone: zone.id,
      zoneLabel: zone.label,
      zoneHint: zone.hint,
      transition: transition,
      transitionEligible: transitionEligible,
      oldRate: oldTr.rate,
      oldYears: oldTr.years,
      oldEndYear: oldP.endYear,
      oldEndMonth: oldP.endMonth,
      hasInput: hasInput,
      mode: mode,
      type: type,
      typeLabel: p.label,
      rate: p.rate,
      years: p.years,
      startYear: p.startYear,
      startMonth: p.startMonth,
      endYear: p.endYear,
      endMonth: p.endMonth,
      yearIndex: yearIndex,
      remainingMonths: remainingMonths,
      eligibleMonths: eligibleMonths,
      workedMonths: workedMonths,
      months: months,
      reason: reason,
      eligible: reason === 'ok' && hasInput,
      limit: limit,
      gross: gross,
      share: share,
      earnedDeduction: earnedDed,
      earnedIncome: earnedIncome,
      deductions: Math.min(deductions, earnedIncome),
      taxBase: taxBase,
      computedTax: computedTax,
      creditRaw: creditRaw,
      credit: credit,
      limitHit: limitHit,
      localCredit: localCredit,
      total: credit + localCredit,
      wageCreditBefore: wageCreditBefore,
      wageCreditAfter: wageCreditAfter,
      wageCreditLost: wageCreditLost,
      taxBefore: taxBefore,
      taxAfter: taxAfter,
      saved: saved,
      monthlyAverage: credit > 0 ? Math.floor(credit / 12) : 0,
      refund: paidTax > 0 ? Math.min(credit, paidTax) + localCredit : null,
      paidTax: paidTax,
      past: past,
      pastYears: pastYears,
      pastTotal: pastTotal,
      pastLocalTotal: pastLocalTotal,
      pastGrandTotal: pastTotal + pastLocalTotal,
      notes: notes
    };
  }

  function fmtWon(v) {
    var n = Math.round(v || 0);
    var sign = n < 0 ? '-' : '';
    return sign + Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  global.SME = {
    RULES: RULES,
    ZONE_REGIONS: ZONE_REGIONS,
    zoneOf: zoneOf,
    zoneRegions: zoneRegions,
    typeRules: typeRules,
    earnedDeduction: earnedDeduction,
    taxOfBase: taxOfBase,
    wageTaxCredit: wageTaxCredit,
    limitFor: limitFor,
    oldPeriod: oldPeriod,
    period: period,
    monthsEligible: monthsEligible,
    claimDeadline: claimDeadline,
    compute: compute,
    fmtWon: fmtWon,
    numText: numText
  };
})(typeof window !== 'undefined' ? window : this);
