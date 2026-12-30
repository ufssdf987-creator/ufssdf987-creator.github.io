/*!
 * config.js — N빵 정산기 (94호 /split-bill/) 메타데이터
 * 계산 규칙·상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·프리셋만 둡니다.
 *
 * 쿠팡 파트너스 링크는 기존 apps/ 에서 이미 검증된 링크(lptag=AF2135897)만
 * 그대로 재사용했습니다(새 링크를 만들지 않음 · 2026-12-30 302 확인).
 */
window.SPLIT_BILL_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/split-bill/',
  storageKey: 'splitBill.v1',
  backupApp: 'split-bill',

  /* 항목명 빠른 입력 칩 */
  itemNamePresets: ['1차', '2차', '숙소', '교통', '장보기', '택시'],

  /* 참가자 빠른 추가 — 누르면 그 인원까지 자동 이름으로 채웁니다 (최대 12명) */
  quickAddCounts: [2, 3, 4, 5, 6, 8],

  /* 쿠팡 파트너스 추천 카드 — 전부 기존 apps/ 의 검증 링크 재사용 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '봉지라면 세트 신라면·안성탕면·진라면·너구리·짜파게티·라면스틱',
        tag: '6종 세트 · 29,900원 · 모임 야식',
        emoji: '🍜',
        url: 'https://link.coupang.com/a/jEaAJAXjWe',
        cta: '쿠팡에서 보기'
      },
      {
        name: '코멧 종이컵 185ml 1,000개입',
        tag: '185ml · 1,000개입 · 9,990원 · 모임 준비',
        emoji: '☕',
        url: 'https://link.coupang.com/a/jEaPaUFBwy',
        cta: '쿠팡에서 보기'
      },
      {
        name: '평창수 무라벨 생수 2L × 30개',
        tag: '2L × 30개 · 20,210원 · 모임 음료',
        emoji: '💧',
        url: 'https://link.coupang.com/a/jEawTkIRum',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    travel: '../travel-budget/',
    wedding: '../wedding-budget/',
    moving: '../moving-budget/',
    privacy: 'privacy.html'
  }
};
