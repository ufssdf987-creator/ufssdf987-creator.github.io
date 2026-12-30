/*!
 * config.js — 냉장고 유통기한 D-Day · 장보기 체크 메모 (91호 /grocery-fridge/)
 * 계산 규칙·상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·프리셋만 둡니다.
 *
 * 쿠팡 파트너스 링크는 기존 apps/ 에서 이미 검증된 링크(lptag=AF2135897)만
 * 그대로 재사용했습니다(새 링크를 만들지 않음 · 2026-12-30 curl 302 재확인).
 */
window.FRIDGE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/grocery-fridge/',
  storageKey: 'groceryFridge.v1',
  backupApp: 'grocery-fridge',

  /* 새 품목을 추가할 때 소비기한 기본값: 오늘 + 7일 */
  defaultShelfDays: 7,

  /* 자주 사는 식재료 원클릭 프리셋 12종 — 보관 구역·카테고리·권장 보관 일수(일반적인 참고값) */
  presets: [
    { name: '우유',      emoji: '🥛', qty: '1팩',   zone: 'fridge',  category: 'dairy', days: 7 },
    { name: '계란',      emoji: '🥚', qty: '10구',  zone: 'fridge',  category: 'other', days: 14 },
    { name: '두부',      emoji: '🧊', qty: '1모',   zone: 'fridge',  category: 'other', days: 5 },
    { name: '대파',      emoji: '🌿', qty: '1단',   zone: 'fridge',  category: 'veg',   days: 10 },
    { name: '양파',      emoji: '🧅', qty: '2개',   zone: 'room',    category: 'veg',   days: 30 },
    { name: '닭가슴살',  emoji: '🍗', qty: '1팩',   zone: 'fridge',  category: 'meat',  days: 2 },
    { name: '요구르트',  emoji: '🥣', qty: '4개',   zone: 'fridge',  category: 'dairy', days: 14 },
    { name: '김치',      emoji: '🥬', qty: '1통',   zone: 'fridge',  category: 'veg',   days: 30 },
    { name: '삼겹살',    emoji: '🥩', qty: '500g',  zone: 'freezer', category: 'meat',  days: 30 },
    { name: '쌈채소',    emoji: '🥗', qty: '1봉',   zone: 'fridge',  category: 'veg',   days: 4 },
    { name: '식빵',      emoji: '🍞', qty: '1봉',   zone: 'room',    category: 'other', days: 5 },
    { name: '두유',      emoji: '🥤', qty: '6팩',   zone: 'room',    category: 'drink', days: 30 }
  ],

  /* 쿠팡 파트너스 추천 카드 — 전부 기존 검증 링크 재사용 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '곰곰 2026년산 햅쌀 소중한 우리쌀 상등급 10kg',
        tag: '10kg · 34,990원 · 주식',
        emoji: '🍚',
        url: 'https://link.coupang.com/a/jEaySidzlk',
        cta: '쿠팡에서 보기'
      },
      {
        name: '평창수 무라벨 생수 2L × 30개',
        tag: '2L × 30개 · 20,210원 · 음료',
        emoji: '💧',
        url: 'https://link.coupang.com/a/jEawTkIRum',
        cta: '쿠팡에서 보기'
      },
      {
        name: '코멧 깨끗한 천연펄프 2겹 키친타월 150매 × 8롤',
        tag: '150매 × 8롤 · 6,870원 · 주방 생필품',
        emoji: '🧻',
        url: 'https://link.coupang.com/a/jEaNawmcDY',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    lifeLedger: '../life-ledger/',
    unitPrice: '../unit-price-calc/',
    calorie: '../calorie-bmr/',
    privacy: 'privacy.html'
  }
};
