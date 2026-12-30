/*!
 * config.js — 경조사비 계산기·장부 (104호 /event-money/) 메타데이터
 * 추천 규칙·행사·관계·봉투 문구는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 302 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9487460018  문구마을 이중 경조사 봉투 결혼 16p + 부의 16p 세트, 1세트 (2026-12-31 로우차트 5,500원 기록)
 *      · 9682070791  모나미 네임펜 F 3p + M 3p 세트, 흑색, 1세트 (2026-12-31 로우차트 4,760원 기록)
 *      · 9638761426  모나미 포켓수첩, 블랙, 5개 (2026-12-24 로우차트 5,610원 기록)
 *  - 상품명은 가격 추적 사이트(로우차트) 표시명 기준이며 가격·재고는 쿠팡에서 확인하라는
 *    문구를 함께 표시합니다. 파트너스 대시보드에서 단축링크(link.coupang.com/a/…)를 새로 만들면 url 만 바꾸면 됩니다.
 */
window.EVENT_MONEY_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/event-money/',
  storageKey: 'eventMoney.v1',
  backupApp: 'event-money',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 경조사 봉투·이름 쓰는 펜·주고받은 내역을 적는 미니 수첩처럼 경조사 준비와 장부에 함께 쓰는 실속템입니다.',
    items: [
      {
        name: '문구마을 이중 경조사 봉투 결혼 16p + 부의 16p 세트, 1세트',
        tag: '축의금 봉투 16매 + 조의금 봉투 16매 · 이중 봉투 · 로켓배송',
        emoji: '✉️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9487460018',
        cta: '쿠팡에서 보기'
      },
      {
        name: '모나미 네임펜 F 3p + M 3p 세트, 흑색, 1세트',
        tag: '굵기 다른 흑색 네임펜 6자루 · 봉투 이름 쓰기 · 로켓배송',
        emoji: '🖊️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9682070791',
        cta: '쿠팡에서 보기'
      },
      {
        name: '모나미 포켓수첩, 블랙, 5개',
        tag: '주머니에 넣는 미니 수첩 5권 · 주고받은 경조사 내역 메모',
        emoji: '📒',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9638761426',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    weddingBudget: '../wedding-budget/',
    lifeLedger: '../life-ledger/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
