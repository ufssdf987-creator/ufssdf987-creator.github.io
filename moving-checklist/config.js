/*!
 * config.js — 이사·입주 D-Day 체크리스트 & 이사 총비용 계산기 (102호 /moving-checklist/) 메타데이터
 * 계산 규칙·상수·기본 체크리스트·프리셋은 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 302 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 4343139540  코멧 두꺼운 이사박스 3T 5개입 (전국핫딜 가격 추적 2026-12-30: 20,990원)
 *      · 7324769879  코멧 사선컷팅 테이프 클리너 3단 핸들 + 거치대 + 리필 7개 (로우차트 2026-12-30: 11,990원)
 *      · 8675595775  코멧 대용량 패브릭 이불 의류 정리함 140L, 그레이, 2개 (로우차트 2026-12-01: 9,860원)
 *  - 상품명·구성은 가격 추적 사이트(로우차트·전국핫딜, 2026-12-31 확인) 기준이며 가격·재고는 쿠팡에서 확인하라는
 *    문구를 함께 표시합니다. 파트너스 대시보드에서 단축링크(link.coupang.com/a/…)를 새로 만들면 url 만 바꾸면 됩니다.
 */
window.MOVING_CHECKLIST_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/moving-checklist/',
  storageKey: 'movingChecklist.v1',
  backupApp: 'moving-checklist',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 이사 날짜·짐 양·집 구조에 맞는 상품을 골라 주세요.',
    items: [
      {
        name: '코멧 두꺼운 이사박스 3T 5개입',
        tag: '5개입 · 3T 두꺼운 골판지 · 로켓배송',
        emoji: '📦',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=4343139540',
        cta: '쿠팡에서 보기'
      },
      {
        name: '코멧 사선컷팅 테이프 클리너 3단 핸들 + 거치대 + 리필 7개 (16cm x 12m)',
        tag: '3단 핸들 · 거치대 포함 · 리필 7개 · 로켓배송',
        emoji: '🧹',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=7324769879',
        cta: '쿠팡에서 보기'
      },
      {
        name: '코멧 대용량 패브릭 이불 의류 정리함 140L, 그레이, 2개',
        tag: '140L 대용량 · 패브릭 · 2개 세트 · 로켓배송',
        emoji: '🧺',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8675595775',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    movingBudget: '../moving-budget/',
    brokerageFee: '../brokerage-fee/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
