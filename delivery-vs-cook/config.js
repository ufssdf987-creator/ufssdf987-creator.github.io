/*!
 * config.js — 배달 vs 집밥 한 달 식비 비교·절약 계산기 (105호 /delivery-vs-cook/) 메타데이터
 * 계산 규칙·메뉴 프리셋·한도는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl(데스크톱 UA) 302 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 8680473589  퓨어미즈키 누구나 런치박스 전자레인지 도시락통 1100ml+850ml+수저세트+도시락가방, 아이보리, 1세트
 *                    (로우차트 2026-12-30 기준 9,690원 기록 · 리뷰 194)
 *      · 9775759012  햇반 즉석밥 작은공기, 130g, 36개 (로우차트 2026-12-31 기준 31,390원 기록)
 *      · 9374227560  신일 듀얼히팅 에어프라이어 오븐형 15L 대용량 풀세트 구성, 아이보리, SOV-1155IR
 *                    (로우차트 2026-12-30 기준 68,900원 기록 · 리뷰 1,259)
 *  - 상품명은 가격 추적 사이트(로우차트) 표시명 기준이며 가격·재고는 쿠팡에서 확인하라는
 *    문구를 함께 표시합니다. 앱에는 가격을 쓰지 않습니다. 파트너스 대시보드에서 단축링크
 *    (link.coupang.com/a/…)를 새로 만들면 url 만 바꾸면 됩니다.
 */
window.DELIVERY_VS_COOK_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/delivery-vs-cook/',
  storageKey: 'deliveryVsCook.v1',
  backupApp: 'delivery-vs-cook',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 집밥을 시작할 때 필요한 도시락통 세트, 즉석밥, 에어프라이어처럼 장보기·조리에 함께 쓰는 실속템입니다.',
    items: [
      {
        name: '퓨어미즈키 누구나 런치박스 전자레인지 도시락통 1100ml+850ml+수저세트+도시락가방, 아이보리, 1세트',
        tag: '도시락통 2종 + 수저세트 + 가방 · 전자레인지 사용 가능 · 로켓배송',
        emoji: '🍱',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8680473589',
        cta: '쿠팡에서 보기'
      },
      {
        name: '햇반 즉석밥 작은공기, 130g, 36개',
        tag: '130g × 36개 · 밥 짓기 번거로울 때 한 끼 해결 · 로켓배송',
        emoji: '🍚',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9775759012',
        cta: '쿠팡에서 보기'
      },
      {
        name: '신일 듀얼히팅 에어프라이어 오븐형 15L 대용량 풀세트 구성, 아이보리, SOV-1155IR',
        tag: '15L 오븐형 · 풀세트 구성 · 간단한 집밥 조리용 · 로켓배송',
        emoji: '🍳',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9374227560',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    groceryFridge: '../grocery-fridge/',
    unitPrice: '../unit-price-calc/',
    recipeScaler: '../recipe-scaler/',
    privacy: 'privacy.html'
  }
};
