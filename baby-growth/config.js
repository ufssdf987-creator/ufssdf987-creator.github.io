/*!
 * config.js — 아이 키·몸무게 성장 백분위수 계산기 (110호 /baby-growth/) 메타데이터
 * 성장도표 LMS 값과 계산 규칙은 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9061571096  휴비딕 신생아 유아 몸무게 디지털 아기 체중계 HUS-317B
 *      · 9003620104  누엘라 키성장 기록 키재기 스티커, 투명 (바닥가 2026-12-31 2,510원 기록)
 *      · 9039917236  바이오메라 베이비드롭 비타민D 400IU, 6ml, 1개 (2026-12-31 18,900원 기록)
 *  - 상품명은 판매처 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 *  - 비타민D 제품은 효능·효과를 쓰지 않고 제품 사실만 적습니다(의약품·건강기능식품 광고 표현 금지).
 */
window.BABY_GROWTH_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/baby-growth/',
  storageKey: 'babyGrowth.v1',
  backupApp: 'baby-growth',
  source: '질병관리청·대한소아청소년과학회 「2017 소아청소년 성장도표」',
  sourceUrl: 'https://knhanes.kdca.go.kr/knhanes/grtcht/main.do',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 집에서 몸무게를 재는 아기 체중계, 벽에 붙이는 키재기 스티커, 유아용 비타민D 드롭 제품입니다.',
    items: [
      {
        name: '휴비딕 신생아 유아 몸무게 디지털 아기 체중계 HUS-317B',
        tag: '신생아·유아 몸무게를 재는 디지털 아기 체중계',
        emoji: '⚖️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9061571096',
        cta: '쿠팡에서 보기'
      },
      {
        name: '누엘라 키성장 기록 키재기 스티커, 투명',
        tag: '벽에 붙여 아이 키를 재며 성장을 기록하는 키재기 스티커',
        emoji: '📏',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9003620104',
        cta: '쿠팡에서 보기'
      },
      {
        name: '바이오메라 베이비드롭 비타민D 400IU, 6ml, 1개',
        tag: '유아·어린이용 액상 비타민D 드롭 제품',
        emoji: '💧',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9039917236',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    babyDueDate: '../baby-due-date/',
    dateAgeCalc: '../date-age-calc/',
    childcareEdu: '../childcare-edu/',
    privacy: 'privacy.html'
  }
};
