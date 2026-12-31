/*!
 * config.js — 신발·의류 사이즈 변환기 · 직구 단위·관부가세 계산기 (108호 /size-converter/) 메타데이터
 * 사이즈표·단위 환산 계수·관부가세 기준은 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 6552631041  탐사 고급 오토락 자동 줄자 5m (바닥가 2026-12-31 3,140원 기록)
 *      · 6120324     포렉스 기능성 메모리폼 쿠션 안전화 솔리드젤 신발 깔창 (바닥가 2026-12-31 19,800원 기록)
 *      · 9604680704  모리보 5in1 여행용 압축 파우치 (바닥가 2026-12-31 17,240원 기록)
 *  - 상품명은 바닥가 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.SIZE_CONVERTER_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/size-converter/',
  storageKey: 'sizeConverter.v1',
  backupApp: 'size-converter',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 발·옷 실측에 쓰는 줄자, 신발에 넣는 기능성 깔창, 여행 짐을 줄이는 압축 파우치입니다.',
    items: [
      {
        name: '탐사 고급 오토락 자동 줄자 5m',
        tag: '발 길이·옷 실측에 쓰는 5m 오토락 줄자',
        emoji: '📏',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=6552631041',
        cta: '쿠팡에서 보기'
      },
      {
        name: '포렉스 기능성 메모리폼 쿠션 안전화 깔창',
        tag: '메모리폼 쿠션으로 발을 받쳐 주는 신발 깔창',
        emoji: '👟',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=6120324',
        cta: '쿠팡에서 보기'
      },
      {
        name: '모리보 5in1 여행용 압축 파우치',
        tag: '캐리어 짐을 줄이는 분리수납 여행용 압축 파우치',
        emoji: '🧳',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9604680704',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    unitPrice: '../unit-price-calc/',
    recipeScaler: '../recipe-scaler/',
    travelBudget: '../travel-budget/',
    privacy: 'privacy.html'
  }
};
