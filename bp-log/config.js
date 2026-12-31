/*!
 * config.js — 혈압·혈당 기록장 (106호 /bp-log/) 메타데이터
 * 평균·그래프 규칙과 상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9717949229  오므론 자동전자혈압계, HEM-7140T1, 1개 (로켓배송 · 로우차트 2026-12-31 72,890원 기록)
 *      · 8179194656  아큐첵 혈당 측정기 세트, Accu-Chek Active Set, 1세트 (로켓배송 · 로우차트 2026-12-31 23,720원 기록)
 *      · 8176060821  국꿈사 어르신 큰글씨 돋보기 혈압수첩 당뇨수첩, 블루 (로켓배송 · 로우차트 2026-12-31 11,160원 기록)
 *  - 상품명은 가격 추적 사이트(로우차트) 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.BP_LOG_CONFIG = {
  version: '1.0.1',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/bp-log/',
  storageKey: 'bpLog.v1',
  backupApp: 'bp-log',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 가정용 혈압계·혈당측정기와 큰글씨 혈압·당뇨 수첩처럼 기록과 함께 쓰는 물건입니다. 의료기기는 제품 표시·허가사항과 사용설명서를 확인하고, 측정값 해석은 의료진과 상의하세요.',
    items: [
      {
        name: '오므론 자동전자혈압계, HEM-7140T1, 1개',
        tag: '가정용 자동전자 혈압계 · 커프 중형 기본 · 로켓배송',
        emoji: '🩺',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9717949229',
        cta: '쿠팡에서 보기'
      },
      {
        name: '아큐첵 혈당 측정기 세트, Accu-Chek Active Set, 1세트',
        tag: '가정용 혈당측정기 세트 · 로켓배송',
        emoji: '🩸',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8179194656',
        cta: '쿠팡에서 보기'
      },
      {
        name: '국꿈사 어르신 큰글씨 돋보기 혈압수첩 당뇨수첩, 블루',
        tag: '큰글씨·돋보기 겸용 혈압·당뇨 기록 수첩 · 로켓배송',
        emoji: '📒',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8176060821',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    pillCare: '../pill-care/',
    dietTracker: '../diet-tracker/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
