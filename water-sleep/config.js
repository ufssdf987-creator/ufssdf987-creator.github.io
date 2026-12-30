/*!
 * config.js — 물·수면·카페인 트래커 (92호 /water-sleep/) 메타데이터
 * 계산 규칙·상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·프리셋만 둡니다.
 *
 * 쿠팡 파트너스 링크는 기존 apps/ 에서 이미 검증된 링크(lptag=AF2135897)만
 * 그대로 재사용했습니다(새 링크를 만들지 않음 · 2026-12-30 302 확인).
 */
window.WATER_SLEEP_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/water-sleep/',
  storageKey: 'waterSleep.v1',
  backupApp: 'water-sleep',

  /* 물 한 번 누르기 버튼 — 흔한 컵 크기 */
  waterButtons: [
    { ml: 200, label: '한 컵' },
    { ml: 350, label: '머그' },
    { ml: 500, label: '페트' }
  ],

  /* 카페인 원클릭 프리셋 — 일반적인 1잔 기준의 참고용 카페인 함량(±있음) */
  caffeinePresets: [
    { id: 'americano1', name: '아메리카노 1샷', mg: 75 },
    { id: 'americano2', name: '아메리카노 2샷', mg: 150 },
    { id: 'latte', name: '카페라떼', mg: 75 },
    { id: 'green', name: '녹차', mg: 30 },
    { id: 'energy', name: '에너지음료', mg: 80 },
    { id: 'cola', name: '콜라', mg: 35 }
  ],

  /* 쿠팡 파트너스 추천 카드 — 전부 기존 apps/ 의 검증 링크 재사용 */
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
        name: '코멧 종이컵 185ml 1,000개입',
        tag: '185ml · 1,000개입 · 9,990원 · 한 컵 양 재기',
        emoji: '🥤',
        url: 'https://link.coupang.com/a/jEaPaUFBwy',
        cta: '쿠팡에서 보기'
      },
      {
        name: 'LG전자 퓨리케어 360도 Hit 공기청정기 62㎡ AS186HWWA',
        tag: '62㎡ · 로켓배송 · 336,840원 · 숙면 환경',
        emoji: '💨',
        url: 'https://link.coupang.com/a/jEa1J1a1G8',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    dietTracker: '../diet-tracker/',
    calorie: '../calorie-bmr/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
