/*!
 * config.js — 주유·연비·유지비 계산기 (100호 /car-fuel/) 메타데이터
 * 계산 규칙·상수(유가 기본값·소모품 주기)는 calc.js 가 단일 출처입니다.
 * 이 파일은 버전·링크·쿠팡 파트너스 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 2026-12-30 KST partners.coupang.com 로그인 세션의
 * '간편 링크 만들기'에서 새로 발급한 뒤, curl 302 리다이렉트의
 * lptag=AF2135897 · 상품 ID(7550810951 / 8409565251 / 9769659892)를 확인한 링크입니다.
 */
window.CAR_FUEL_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/car-fuel/',
  storageKey: 'carFuel.v1',
  backupApp: 'car-fuel',

  /* 쿠팡 파트너스 추천 카드 — 2026-12-30 신규 발급·302 검증 완료 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '코멧 뽑아쓰는 다용도 극세사 세차 타월 21매입',
        tag: '21매입 · 5,970원 · 세차·실내 정리',
        emoji: '🧽',
        url: 'https://link.coupang.com/a/jUbT81pe1c',
        cta: '쿠팡에서 보기'
      },
      {
        name: '프리라벨 무선 차량용 진공 청소기 에어건',
        tag: '무선 · 26,900원 · 차량 실내 청소',
        emoji: '🧹',
        url: 'https://link.coupang.com/a/jUbVUoh7Tg',
        cta: '쿠팡에서 보기'
      },
      {
        name: '불스원샷 프리미엄 휘발유 연료첨가제 엔진세정제 500ml',
        tag: '가솔린·하이브리드 · 500ml · 23,550원',
        emoji: '⛽',
        url: 'https://link.coupang.com/a/jUbXsmvwLA',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    fuelCost: '../fuel-cost/',
    electricCar: '../electric-car/',
    carInstallment: '../car-installment/',
    privacy: 'privacy.html'
  }
};
