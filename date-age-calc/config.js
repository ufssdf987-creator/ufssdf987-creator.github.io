/*!
 * config.js — 만 나이·날짜 차이·영업일·D-Day 계산기 (109호 /date-age-calc/) 메타데이터
 * 나이·날짜·영업일 계산 규칙과 공휴일 표는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9658025906  인디고 2027 오피셜 A5 위클리 업무용 다이어리 (바닥가 2026-12-31 11,550원 기록)
 *      · 9702192237  인디고 2027 기본 A4 탁상 달력 회사 업무 데스크 캘린더 (바닥가 2026-12-31 8,640원 기록)
 *      · 8686359103  플라잉웨일즈 100일 스터디 플래너 (바닥가 2026-12-31 5,900원 기록)
 *  - 상품명은 바닥가 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.DATE_AGE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/date-age-calc/',
  storageKey: 'dateAgeCalc.v1',
  backupApp: 'date-age-calc',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 날짜를 적고 D-Day를 세는 2027 다이어리, 탁상 달력, 100일 스터디 플래너입니다.',
    items: [
      {
        name: '인디고 2027 오피셜 A5 위클리 업무용 다이어리',
        tag: '한 주를 펼쳐 보는 2027 위클리 업무용 다이어리',
        emoji: '🗓️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9658025906',
        cta: '쿠팡에서 보기'
      },
      {
        name: '인디고 2027 기본 A4 탁상 달력 회사 업무 데스크 캘린더',
        tag: '한눈에 보는 2027 A4 탁상 달력',
        emoji: '📅',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9702192237',
        cta: '쿠팡에서 보기'
      },
      {
        name: '플라잉웨일즈 100일 스터디 플래너',
        tag: '100일 계획을 10일씩 나눠 적는 스터디 플래너',
        emoji: '✅',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8686359103',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    babyDueDate: '../baby-due-date/',
    lifeCalendar: '../life-calendar/',
    routineHabit: '../routine-habit/',
    privacy: 'privacy.html'
  }
};
