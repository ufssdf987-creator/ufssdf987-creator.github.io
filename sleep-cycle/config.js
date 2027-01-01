/*!
 * config.js — 수면 사이클·기상시간 계산기 & 수면 기록장 (111호 /sleep-cycle/) 메타데이터
 * 수면 사이클(90분)·평균·규칙성 계산 규칙은 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2027-01-01 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 5071236307  컴포럽 프리미엄 암막 수면안대 (2027-01-01 추적가 19,900원 기록)
 *      · 180352941   코멧 홈 단열 아일렛 암막 커튼 (2027-01-01 추적가 9,990원~ 기록)
 *      · 5257952958  코멧 홈 메모리폼 경추베개, 그레이, 1개 (2027-01-01 추적가 9,990원 기록)
 *  - 상품명은 판매 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.SLEEP_CYCLE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2027-01-01',
  siteUrl: 'https://ufssdf987-creator.github.io/sleep-cycle/',
  storageKey: 'sleepCycle.v1',
  backupApp: 'sleep-cycle',

  /* 수면 사이클 기본값 — 성인의 한 수면 사이클은 약 90분으로 봅니다 */
  cycleMin: 90,
  cycleOptions: [4, 5, 6],
  defaultLatency: 14,
  latencyMin: 0,
  latencyMax: 60,
  targetSleepMin: 450,   /* 7시간 30분 = 5사이클 */
  adultMinMin: 420,      /* 성인 권장 7시간 */
  adultMaxMin: 540,      /* 성인 권장 9시간 */

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2027-01-01 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 침실을 어둡게 가리는 수면안대·암막커튼, 목을 받쳐 주는 경추베개입니다.',
    items: [
      {
        name: '컴포럽 프리미엄 암막 수면안대',
        tag: '빛을 가려 잠들기 좋은 환경을 돕는 암막 수면안대',
        emoji: '😴',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=5071236307',
        cta: '쿠팡에서 보기'
      },
      {
        name: '코멧 홈 단열 아일렛 암막 커튼',
        tag: '창문으로 드는 빛을 줄이는 단열 암막 커튼',
        emoji: '🪟',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=180352941',
        cta: '쿠팡에서 보기'
      },
      {
        name: '코멧 홈 메모리폼 경추베개, 그레이, 1개',
        tag: '목을 받쳐 주는 메모리폼 경추베개',
        emoji: '🛏️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=5257952958',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    waterSleep: '../water-sleep/',
    routineHabit: '../routine-habit/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
