/*!
 * config.js — 자동차 소모품 교체 주기 · 다음 정비일 · 예상 비용 계산기 & 정비 이력 기록장
 *             (114호 /car-maintenance/) 메타데이터
 * 교체 주기·비용 범위·신호등 규칙은 calc.js 가 단일 출처입니다.
 * 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2027-01-01 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9505389132  킥스 G SN 합성 가솔린 엔진오일 5W30 4L
 *      · 18581943    보쉬 뉴 에어로트윈 EPDM 와이퍼 2P
 *      · 8485715722  더필 활성탄 PM0.3 초미세먼지 자동차 에어컨 필터
 *  - 상품명은 판매 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.CAR_MAINTENANCE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2027-01-01',
  siteUrl: 'https://ufssdf987-creator.github.io/car-maintenance/',
  storageKey: 'carMaintenance.v1',
  backupApp: 'car-maintenance',

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2027-01-01 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 직접 정비하거나 정비소에 맡길 때 참고할 엔진오일, 와이퍼 블레이드, 자동차 에어컨 필터입니다.',
    items: [
      {
        name: '킥스 G SN 합성 가솔린 엔진오일 5W30 4L',
        tag: '가솔린 엔진오일 교체 때 참고하는 4L 합성유',
        emoji: '🛢️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9505389132',
        cta: '쿠팡에서 보기'
      },
      {
        name: '보쉬 뉴 에어로트윈 EPDM 와이퍼 2P',
        tag: '운전석·조수석 2개 한 세트 와이퍼 블레이드',
        emoji: '🌧️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=18581943',
        cta: '쿠팡에서 보기'
      },
      {
        name: '더필 활성탄 PM0.3 초미세먼지 자동차 에어컨 필터',
        tag: '에어컨(캐빈) 필터 교체 때 참고하는 활성탄 필터',
        emoji: '🌬️',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8485715722',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    carFuel: '../car-fuel/',
    electricCar: '../electric-car/',
    carInstallment: '../car-installment/',
    privacy: 'privacy.html'
  }
};
