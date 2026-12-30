/*!
 * config.js — 다이어트 캘린더·목표일 계산기 (87호 /diet-tracker/) 메타데이터
 * 계산 규칙·상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·프리셋만 둡니다.
 *
 * 쿠팡 파트너스 링크는 기존 apps/calorie-bmr/config.js 에서 이미 검증된
 * 링크(lptag=AF2135897)만 그대로 재사용했습니다(새 링크를 만들지 않음).
 */
window.DIET_TRACKER_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/diet-tracker/',
  storageKey: 'dietTracker.v1',
  backupApp: 'diet-tracker',

  /* 자주 먹는 음식 원클릭 프리셋 — 일반적인 1인분 기준의 참고용 열량(±있음) */
  foodPresets: [
    { name: '아메리카노 1잔', kcal: 10 },
    { name: '삶은 계란 1개', kcal: 78 },
    { name: '바나나 1개', kcal: 105 },
    { name: '사과 1개', kcal: 95 },
    { name: '닭가슴살 100g', kcal: 165 },
    { name: '고구마 1개', kcal: 130 },
    { name: '현미밥 1공기', kcal: 300 },
    { name: '김밥 1줄', kcal: 450 },
    { name: '라면 1봉', kcal: 500 },
    { name: '샐러드 1그릇', kcal: 150 },
    { name: '프로틴 쉐이크 1잔', kcal: 120 },
    { name: '우유 1잔(200ml)', kcal: 120 },
    { name: '식빵 1장', kcal: 90 },
    { name: '떡볶이 1인분', kcal: 400 }
  ],

  /* 쿠팡 파트너스 추천 카드 — 전부 apps/calorie-bmr/config.js 의 검증 링크 재사용 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '평창수 무라벨 생수 2L × 30개',
        tag: '2L × 30개 · 20,210원 · 물 마시기',
        emoji: '💧',
        url: 'https://link.coupang.com/a/jEawTkIRum',
        cta: '쿠팡에서 보기'
      },
      {
        name: '곰곰 2026년산 햅쌀 소중한 우리쌀 상등급 10kg',
        tag: '10kg · 34,990원 · 집밥 식단',
        emoji: '🍚',
        url: 'https://link.coupang.com/a/jEaySidzlk',
        cta: '쿠팡에서 보기'
      },
      {
        name: '쿠첸 그레인 풀스테인리스 듀얼프레셔 IH 전기압력밥솥 6인용',
        tag: '6인용 · 로켓배송 · 311,550원 · 집밥',
        emoji: '🍲',
        url: 'https://link.coupang.com/a/jEa8rqK8jI',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    calorie: '../calorie-bmr/',
    lifeLedger: '../life-ledger/',
    sideLedger: '../side-ledger/',
    privacy: 'privacy.html'
  }
};
