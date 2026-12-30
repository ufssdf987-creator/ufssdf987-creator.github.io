/*!
 * config.js — 반려동물 사료 급여량·케어 D-Day 트래커 (101호 /pet-care/) 메타데이터
 * 계산 규칙·상수·케어 프리셋은 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·선택지 색만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-31 KST curl 302 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 62318395   탐사 강아지 사료 연어 레시피
 *      · 9239525189 캐츠랑 전연령 고양이 비타플러스 건식사료
 *      · 8474116357 진정성 카밍 영양제 강아지 고양이 락티움 가바
 *  - 상품명은 쿠팡 상품 추적 페이지(덥석, 2026-12-31 확인) 기준이며 가격·재고는 쿠팡에서 확인하라는 문구를
 *    함께 표시합니다. 파트너스 대시보드에서 단축링크(link.coupang.com/a/…)를 새로 만들면 url 만 바꾸면 됩니다.
 */
window.PET_CARE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-31',
  siteUrl: 'https://ufssdf987-creator.github.io/pet-care/',
  storageKey: 'petCare.v1',
  backupApp: 'pet-care',

  /* 케어 항목 이모지 선택지 (추가·수정 시) */
  emojis: [
    '💉', '🛁', '✂️', '🪱', '🛡️', '🐩', '👂', '🦷', '🩺', '🍽️',
    '🐾', '🐶', '🐱', '🦴', '🧼', '🌿', '💊', '🧴', '🪥', '🐕'
  ],

  /* 색상 선택지 */
  colors: [
    '#F0A63B', '#3DBB8E', '#C5A46D', '#7C8CF8', '#F2727A',
    '#3BA7F0', '#E58BC2', '#67C6C0', '#A78BFA', '#E0664A'
  ],

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-31 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 사료는 반드시 우리 아이의 나이·체중·알레르기에 맞는 제품으로 골라 주세요.',
    items: [
      {
        name: '탐사 강아지 사료 연어 레시피',
        tag: '전연령 강아지 · 연어 레시피 · 로켓배송',
        emoji: '🐶',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=62318395',
        cta: '쿠팡에서 보기'
      },
      {
        name: '캐츠랑 전연령 고양이 비타플러스 건식사료',
        tag: '전연령 고양이 · 건식 사료 · 무료배송',
        emoji: '🐱',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9239525189',
        cta: '쿠팡에서 보기'
      },
      {
        name: '진정성 카밍 영양제 강아지 고양이 락티움 가바',
        tag: '강아지·고양이 공용 · 영양제 · 로켓배송',
        emoji: '💊',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8474116357',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    petCareCost: '../pet-care-cost/',
    routineHabit: '../routine-habit/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
