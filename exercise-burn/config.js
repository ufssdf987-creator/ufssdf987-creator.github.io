/*!
 * config.js — 운동 칼로리·만보 걷기 계산기 (107호 /exercise-burn/) 메타데이터
 * MET·음식·만보 환산 규칙과 상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 4888844473  코멧 스포츠 NBR 요가매트 10mm (가격 추적 사이트 바닥가 2026-12-31 6,720원 기록)
 *      · 5170849183  멜킨스포츠 15단계 무게조절 덤벨 (바닥가 2026-12-31 88,000원 기록)
 *      · 9737262376  샤오미 Xiaomi 미밴드 11 스마트밴드 (바닥가 2026-12-31 68,800원 기록)
 *  - 상품명은 가격 추적 사이트(바닥가) 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.EXERCISE_BURN_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/exercise-burn/',
  storageKey: 'exerciseBurn.v1',
  backupApp: 'exercise-burn',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 요가매트, 무게조절 덤벨, 스마트밴드처럼 집에서 운동하거나 걸음을 셀 때 함께 쓰는 물건입니다.',
    items: [
      {
        name: '코멧 스포츠 NBR 요가매트 10mm',
        tag: '홈트·요가·스트레칭용 10mm 매트',
        emoji: '🧘',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=4888844473',
        cta: '쿠팡에서 보기'
      },
      {
        name: '멜킨스포츠 15단계 무게조절 덤벨',
        tag: '15단계로 무게를 바꾸는 홈트 덤벨',
        emoji: '🏋️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=5170849183',
        cta: '쿠팡에서 보기'
      },
      {
        name: '샤오미 Xiaomi 미밴드 11 스마트밴드',
        tag: '걸음 수·운동 기록을 보는 스마트밴드',
        emoji: '⌚',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9737262376',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    dietTracker: '../diet-tracker/',
    calorieBmr: '../calorie-bmr/',
    waterSleep: '../water-sleep/',
    privacy: 'privacy.html'
  }
};
