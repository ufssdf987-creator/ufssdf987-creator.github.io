/*!
 * data.js — 2027 생활 캘린더 (88호 /life-calendar/) 내장 데이터
 *
 * [공휴일 출처] 2026-12-30 확인
 *  · 우주항공청 「2027년 월력요항」 (2026-06-29 발표) — 설날 2/7, 부처님오신날 5/13, 추석 9/15
 *  · 우주항공청 「2026년 월력요항」 — 설날 2/17, 부처님오신날 5/24, 추석 9/25
 *  · 「관공서의 공휴일에 관한 규정」 (대통령령 제36290호, 2026-05-01 시행) 제2조(공휴일)·제3조(대체공휴일)
 *    - 2026년부터 노동절(5/1)·제헌절(7/17)이 공휴일, 두 날 모두 대체공휴일 대상
 *    - 2027년 대체공휴일 7일: 2/9(화) 설날, 5/3(월) 노동절, 7/19(월) 제헌절,
 *      8/16(월) 광복절, 10/4(월) 개천절, 10/11(월) 한글날, 12/27(월) 기독탄신일
 *    - 1/1 신정·6/6 현충일은 주말과 겹쳐도 대체공휴일 없음 (2027 현충일은 일요일)
 *  · 2028년 공휴일은 「2028년 월력요항」 발표(2027년 6월 예정) 전이라 내장하지 않습니다.
 *  · 임시공휴일·임기만료 선거일은 정부 지정 후 정식 반영 전까지 이 표에 없습니다.
 */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';
  var DATA_DATE = '2026-12-30';
  var MIN_YEAR = 2026;
  var MAX_YEAR = 2028;

  // t: 'holiday' 법정공휴일 · 'substitute' 대체공휴일 · 'election' 선거일(공휴일)
  var HOLIDAYS = {
    '2026': [
      { d: '2026-01-01', n: '신정', t: 'holiday' },
      { d: '2026-02-16', n: '설날 연휴', t: 'holiday' },
      { d: '2026-02-17', n: '설날', t: 'holiday' },
      { d: '2026-02-18', n: '설날 연휴', t: 'holiday' },
      { d: '2026-03-01', n: '삼일절', t: 'holiday' },
      { d: '2026-03-02', n: '대체공휴일(삼일절)', t: 'substitute' },
      { d: '2026-05-01', n: '노동절', t: 'holiday' },
      { d: '2026-05-05', n: '어린이날', t: 'holiday' },
      { d: '2026-05-24', n: '부처님오신날', t: 'holiday' },
      { d: '2026-05-25', n: '대체공휴일(부처님오신날)', t: 'substitute' },
      { d: '2026-06-03', n: '제9회 전국동시지방선거일', t: 'election' },
      { d: '2026-06-06', n: '현충일', t: 'holiday' },
      { d: '2026-07-17', n: '제헌절', t: 'holiday' },
      { d: '2026-08-15', n: '광복절', t: 'holiday' },
      { d: '2026-08-17', n: '대체공휴일(광복절)', t: 'substitute' },
      { d: '2026-09-24', n: '추석 연휴', t: 'holiday' },
      { d: '2026-09-25', n: '추석', t: 'holiday' },
      { d: '2026-09-26', n: '추석 연휴', t: 'holiday' },
      { d: '2026-10-03', n: '개천절', t: 'holiday' },
      { d: '2026-10-05', n: '대체공휴일(개천절)', t: 'substitute' },
      { d: '2026-10-09', n: '한글날', t: 'holiday' },
      { d: '2026-12-25', n: '기독탄신일', t: 'holiday' }
    ],
    '2027': [
      { d: '2027-01-01', n: '신정', t: 'holiday' },
      { d: '2027-02-06', n: '설날 연휴', t: 'holiday' },
      { d: '2027-02-07', n: '설날', t: 'holiday' },
      { d: '2027-02-08', n: '설날 연휴', t: 'holiday' },
      { d: '2027-02-09', n: '대체공휴일(설날)', t: 'substitute' },
      { d: '2027-03-01', n: '삼일절', t: 'holiday' },
      { d: '2027-05-01', n: '노동절', t: 'holiday' },
      { d: '2027-05-03', n: '대체공휴일(노동절)', t: 'substitute' },
      { d: '2027-05-05', n: '어린이날', t: 'holiday' },
      { d: '2027-05-13', n: '부처님오신날', t: 'holiday' },
      { d: '2027-06-06', n: '현충일', t: 'holiday' },
      { d: '2027-07-17', n: '제헌절', t: 'holiday' },
      { d: '2027-07-19', n: '대체공휴일(제헌절)', t: 'substitute' },
      { d: '2027-08-15', n: '광복절', t: 'holiday' },
      { d: '2027-08-16', n: '대체공휴일(광복절)', t: 'substitute' },
      { d: '2027-09-14', n: '추석 연휴', t: 'holiday' },
      { d: '2027-09-15', n: '추석', t: 'holiday' },
      { d: '2027-09-16', n: '추석 연휴', t: 'holiday' },
      { d: '2027-10-03', n: '개천절', t: 'holiday' },
      { d: '2027-10-04', n: '대체공휴일(개천절)', t: 'substitute' },
      { d: '2027-10-09', n: '한글날', t: 'holiday' },
      { d: '2027-10-11', n: '대체공휴일(한글날)', t: 'substitute' },
      { d: '2027-12-25', n: '기독탄신일', t: 'holiday' },
      { d: '2027-12-27', n: '대체공휴일(기독탄신일)', t: 'substitute' }
    ]
  };

  // 매년 같은 양력 날짜인 주요 기념일 (법정공휴일 아님 — 달력에 작게 표시)
  var ANNIVERSARIES = [
    { m: 2, d: 14, n: '밸런타인데이' },
    { m: 3, d: 14, n: '화이트데이' },
    { m: 4, d: 5, n: '식목일' },
    { m: 5, d: 8, n: '어버이날' },
    { m: 5, d: 15, n: '스승의 날' },
    { m: 5, d: 18, n: '5·18 민주화운동 기념일' },
    { m: 5, d: 21, n: '부부의 날' },
    { m: 6, d: 25, n: '6·25 전쟁일' },
    { m: 10, d: 1, n: '국군의 날' },
    { m: 11, d: 11, n: '빼빼로데이' },
    { m: 12, d: 24, n: '크리스마스 이브' }
  ];

  var HOLIDAY_NOTICE = '2026·2027년 공휴일은 우주항공청 월력요항과 「관공서의 공휴일에 관한 규정」(대통령령 제36290호, 2026-05-01 시행) 제2조·제3조 기준입니다. 2028년 공휴일은 2027년 6월 월력요항 발표 전이라 표시하지 않습니다. 임시공휴일·선거일은 정부 지정 후 추가됩니다.';

  var CATEGORIES = [
    { id: 'family', label: '가족', color: '#8FBF9F', emoji: '🏠' },
    { id: 'work', label: '업무', color: '#7FB2E5', emoji: '💼' },
    { id: 'money', label: '돈·납부', color: '#C5A46D', emoji: '💳' },
    { id: 'health', label: '병원', color: '#D97757', emoji: '🏥' },
    { id: 'anniversary', label: '기념일', color: '#E08FA8', emoji: '🎂' },
    { id: 'etc', label: '기타', color: '#9AA3AD', emoji: '📌' }
  ];

  // 원클릭 생활 템플릿 — day = 매월 그 날짜, monthDay = 매년 그 월·일, offsetDays = 오늘부터
  var TEMPLATES = [
    { id: 'payday', emoji: '💰', label: '월급날', title: '월급날', category: 'money', allDay: true, repeat: 'monthly', day: 25, memo: '월급 입금 확인' },
    { id: 'card', emoji: '💳', label: '카드결제일', title: '카드결제일', category: 'money', allDay: true, repeat: 'monthly', day: 12, memo: '카드 대금 출금 확인' },
    { id: 'utility', emoji: '🧾', label: '공과금·관리비', title: '공과금·관리비 납부', category: 'money', allDay: true, repeat: 'monthly', day: 25, memo: '전기·가스·수도·관리비' },
    { id: 'insurance', emoji: '🛡️', label: '보험료 납부', title: '보험료 납부', category: 'money', allDay: true, repeat: 'monthly', day: 20, memo: '실손·자동차·암보험 확인' },
    { id: 'hospital', emoji: '🏥', label: '병원 예약', title: '병원 예약', category: 'health', allDay: false, repeat: 'none', offsetDays: 1, startTime: '10:00', endTime: '11:00', memo: '신분증·건강보험증 챙기기' },
    { id: 'birthday', emoji: '🎂', label: '생일·기념일', title: '생일', category: 'anniversary', allDay: true, repeat: 'yearly', pin: true, memo: '매년 반복 · D-Day 고정' },
    { id: 'subscription', emoji: '📱', label: '구독료 결제일', title: '구독료 결제일', category: 'money', allDay: true, repeat: 'monthly', day: 5, memo: '휴대폰·인터넷·구독 서비스' },
    { id: 'checkup', emoji: '🩺', label: '건강검진', title: '건강검진 예약', category: 'health', allDay: true, repeat: 'yearly', offsetDays: 30, pin: true, memo: '국가건강검진·치과 정기검진' }
  ];

  // 쿠팡 파트너스 제휴 상품 — 모두 기존 apps/*\/config.js 에서 이미 쓰던 검증 링크(lptag=AF2135897)만 재사용
  // (2026-12-30 curl 응답 헤더 trac_lptag=AF2135897 확인)
  var COUPANG = [
    { name: '평창수 무라벨 생수 2L × 30개', meta: '2L × 30개 · 20,210원', emoji: '💧', url: 'https://link.coupang.com/a/jEawTkIRum' },
    { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', meta: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6' },
    { name: '듀라셀 알카라인 AA 건전지 20개입', meta: 'AA · 20개입 · 14,800원', emoji: '🔋', url: 'https://link.coupang.com/a/jEaQRZUthI' }
  ];

  // 함께 많이 쓰는 생활 도구 (내부 링크)
  var RELATED = [
    { href: '../utility-bill/', title: '전기요금·도시가스 계산기', sub: '공과금 납부일 함께 챙기기' },
    { href: '../life-ledger/', title: '생활 가계부', sub: '카드결제일·고정비 관리' },
    { href: '../benefit-2027/', title: '2027 혼인·출산·청년 지원금 계산기', sub: '신청 기간 달력에 적어 두기' },
    { href: '../hidden-money/', title: '숨은 돈 4곳 찾기', sub: '카드포인트·숨은보험금·미환급금' }
  ];

  var REPEAT_LABEL = { none: '없음', weekly: '매주', monthly: '매월', yearly: '매년' };

  root.LifeCalendarData = {
    VERSION: VERSION,
    DATA_DATE: DATA_DATE,
    MIN_YEAR: MIN_YEAR,
    MAX_YEAR: MAX_YEAR,
    HOLIDAYS: HOLIDAYS,
    HOLIDAY_NOTICE: HOLIDAY_NOTICE,
    ANNIVERSARIES: ANNIVERSARIES,
    CATEGORIES: CATEGORIES,
    TEMPLATES: TEMPLATES,
    COUPANG: COUPANG,
    RELATED: RELATED,
    REPEAT_LABEL: REPEAT_LABEL
  };
})(typeof window !== 'undefined' ? window : globalThis);
