/*!
 * config.js — 카페인 반감기·하루 섭취량 계산기 & 섭취 기록장 (113호 /caffeine-calc/) 메타데이터
 * 식약처 권장량·반감기 감쇠·취침 잔류량·신호등 규칙은 calc.js 가 단일 출처입니다.
 * 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2027-01-01 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9712016073  워너빈 디카페인 콜롬비아 수프리모 후일라 원두커피, 1kg, 홀빈(분쇄안함), 1개
 *      · 9769908428  써모스 올뉴 데일리 원터치 텀블러 500ml JNL-S500K
 *      · 7103019831  유리아 삼각티백 캐모마일차 (100개입)
 *  - 상품명은 판매 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.CAFFEINE_CALC_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2027-01-01',
  siteUrl: 'https://ufssdf987-creator.github.io/caffeine-calc/',
  storageKey: 'caffeineCalc.v1',
  backupApp: 'caffeine-calc',

  /* 기본값 — 실제 계산 기본값의 단일 출처는 calc.js 의 DEFAULT_* 상수 */
  defaultMode: 'adult',
  defaultWeightKg: 60,
  defaultHalfLifeH: 5,
  defaultBed: '23:30',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2027-01-01 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 카페인을 줄인 디카페인 원두, 사무실에서 오래 따뜻하게 마실 보온 텀블러, 카페인 부담 없는 캐모마일 허브티입니다.',
    items: [
      {
        name: '워너빈 디카페인 콜롬비아 수프리모 후일라 원두커피, 1kg, 홀빈(분쇄안함), 1개',
        tag: '카페인을 줄인 디카페인 원두 1kg',
        emoji: '☕',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9712016073',
        cta: '쿠팡에서 보기'
      },
      {
        name: '써모스 올뉴 데일리 원터치 텀블러 500ml JNL-S500K',
        tag: '사무실에서 오래 따뜻하게 마시는 보온 텀블러',
        emoji: '🥤',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9769908428',
        cta: '쿠팡에서 보기'
      },
      {
        name: '유리아 삼각티백 캐모마일차',
        tag: '카페인 부담 없는 캐모마일 허브티 (100개입)',
        emoji: '🍵',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=7103019831',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    waterSleep: '../water-sleep/',
    sleepCycle: '../sleep-cycle/',
    coffeeBreakeven: '../coffee-breakeven/',
    privacy: 'privacy.html'
  }
};
