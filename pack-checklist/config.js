/*!
 * config.js — 여행·캠핑·출장 짐싸기 체크리스트 (97호 /pack-checklist/) 메타데이터
 * 여행 유형 프리셋·조건 품목·계산 규칙은 calc.js 가 단일 출처입니다.
 * 이 파일은 버전·링크·쿠팡 파트너스 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크는 기존 apps/ 에서 이미 검증된 링크(lptag=AF2135897)만
 * 그대로 재사용했습니다(새 링크를 만들지 않음 · 2026-12-30 curl 302 재확인).
 */
window.PACK_CHECKLIST_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/pack-checklist/',
  storageKey: 'packChecklist.v1',
  backupApp: 'pack-checklist',

  /* 쿠팡 파트너스 추천 카드 — 전부 기존 apps/ 의 검증 링크 재사용 (2026-12-30 20:45 KST 302 확인) */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '가드데이 황사방역 마스크 새부리형 성인용 KF94 대형 100매',
        tag: 'KF94 대형 · 100매입 · 7,500원 · 기내·장거리 이동',
        emoji: '😷',
        url: 'https://link.coupang.com/a/jEaGoy8T7I',
        cta: '쿠팡에서 보기'
      },
      {
        name: '탐사 클래식 물티슈 캡형 100매 × 10개',
        tag: '100매 × 10개 · 7,890원 · 여행 위생·손 닦기',
        emoji: '💦',
        url: 'https://link.coupang.com/a/jEaCLRNdiS',
        cta: '쿠팡에서 보기'
      },
      {
        name: '듀라셀 알카라인 AA 건전지 20개입',
        tag: 'AA · 20개입 · 14,800원 · 캠핑 랜턴·휴대용 기기',
        emoji: '🔋',
        url: 'https://link.coupang.com/a/jEaQRZUthI',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    travelBudget: '../travel-budget/',
    splitBill: '../split-bill/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
