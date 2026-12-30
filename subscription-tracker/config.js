/*!
 * config.js — 구독료 총지출 계산기 · 해지 D-Day 트래커 (103호 /subscription-tracker/) 메타데이터
 * 계산 규칙·프리셋·카테고리는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 302 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 8916031808  국내정발 Google 크롬캐스트 4세대 4K 구글 TV (바닥가 가격 기록 2026-12-30: 139,000원)
 *      · 9879169926  스마트 플러그 티피링크 Tapo P110M 와이파이 플러그 에너지모니터링 16A 3680W (2026-12-30: 20,100원)
 *      · 9702192237  인디고 2027 기본 A4 탁상 달력 회사 업무 데스크 캘린더 (2026-12-30: 8,640원)
 *  - 상품명·구성은 가격 추적 사이트(바닥가, 2026-12-31 확인) 기준이며 가격·재고는 쿠팡에서 확인하라는
 *    문구를 함께 표시합니다. 파트너스 대시보드에서 단축링크(link.coupang.com/a/…)를 새로 만들면 url 만 바꾸면 됩니다.
 */
window.SUBSCRIPTION_TRACKER_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/subscription-tracker/',
  storageKey: 'subscriptionTracker.v1',
  backupApp: 'subscription-tracker',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 집에서 쓰는 OTT 기기·절전 플러그·결제일 달력처럼 구독 생활과 함께 쓰는 실속템입니다.',
    items: [
      {
        name: '국내정발 Google 크롬캐스트 4세대 4K 구글 TV [RK]',
        tag: '4K UHD · 구글 TV 리모컨 포함 · 넷플릭스·유튜브 TV 시청',
        emoji: '📺',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8916031808',
        cta: '쿠팡에서 보기'
      },
      {
        name: '스마트 플러그 티피링크 Tapo P110M 와이파이 플러그 에너지모니터링 16A 3680W',
        tag: 'Wi-Fi 원격 전원 · 실시간 전력량 확인 · Matter·Tapo 앱',
        emoji: '🔌',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9879169926',
        cta: '쿠팡에서 보기'
      },
      {
        name: '인디고 2027 기본 A4 탁상 달력 회사 업무 데스크 캘린더',
        tag: '2027년 1월~12월 · A4 데스크 스탠딩 · 결제일·체험 종료일 표시',
        emoji: '🗓️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9702192237',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    livingCost: '../living-cost/',
    telecomSwitch: '../telecom-switch/',
    lifeLedger: '../life-ledger/',
    privacy: 'privacy.html'
  }
};
