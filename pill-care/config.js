/*!
 * config.js — 약·영양제 복용 체크 & 재고 D-Day 트래커 (99호 /pill-care/) 메타데이터
 * 계산 규칙·상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·프리셋만 둡니다.
 *
 * 쿠팡 파트너스 링크: 쿠팡 파트너스 계정의 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2026-12-30 KST curl 302 확인: HTTP 302 → link.coupang.com 이 lptag=AF2135897·pageKey 를 붙여
 *    coupang.com/vp/products/<pageKey> 로 보냄.
 *  - 상품명·가격은 쿠팡 상품 ID 기반 가격추적 페이지(로우차트, 12/28~30 확인) 기준의 참고값이며
 *    가격·재고는 쿠팡에서 확인하라는 문구를 함께 표시합니다.
 *  - 파트너스 대시보드에서 단축링크(link.coupang.com/a/…)를 새로 만들면 url 만 바꾸면 됩니다.
 */
window.PILL_CARE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/pill-care/',
  storageKey: 'pillCare.v1',
  backupApp: 'pill-care',

  /* 이모지 선택지 (약·영양제 추가·수정 시) */
  emojis: [
    '💊', '🐟', '☀️', '🍊', '💛', '🧠', '🩸', '🦴', '💧', '🌙',
    '🍃', '🧬', '🧒', '💤', '🌿', '🍋', '🥤', '🫧', '⚡', '🩺'
  ],

  /* 색상 선택지 */
  colors: [
    '#F0A63B', '#3DBB8E', '#C5A46D', '#7C8CF8', '#F2727A',
    '#3BA7F0', '#E58BC2', '#67C6C0', '#A78BFA', '#E0664A'
  ],

  /* 원클릭 예시 프리셋 12종 — 누르면 오늘 목록에 추가 (수량·시간은 예시값, 직접 수정) */
  presets: [
    { id: 'omega3',    name: '오메가3',       emoji: '🐟', color: '#F0A63B', times: [0],    dose: 1, unit: '정', stock: 60,  memo: '예시 · 식후 메모를 남겨 보세요' },
    { id: 'vitd',      name: '비타민D',       emoji: '☀️', color: '#F0A63B', times: [0],    dose: 1, unit: '정', stock: 90,  memo: '' },
    { id: 'vitc',      name: '비타민C',       emoji: '🍊', color: '#E0664A', times: [0, 2], dose: 1, unit: '정', stock: 120, memo: '' },
    { id: 'multi',     name: '종합비타민',    emoji: '💊', color: '#3DBB8E', times: [0],    dose: 1, unit: '정', stock: 60,  memo: '' },
    { id: 'vitb',      name: '비타민B',       emoji: '💛', color: '#C5A46D', times: [0],    dose: 1, unit: '정', stock: 90,  memo: '' },
    { id: 'lutein',    name: '루테인',        emoji: '🧠', color: '#7C8CF8', times: [0],    dose: 1, unit: '정', stock: 45,  memo: '' },
    { id: 'iron',      name: '철분',          emoji: '🩸', color: '#F2727A', times: [1],    dose: 1, unit: '정', stock: 60,  memo: '' },
    { id: 'calmag',    name: '칼슘·마그네슘', emoji: '🦴', color: '#3BA7F0', times: [2],    dose: 1, unit: '정', stock: 90,  memo: '' },
    { id: 'probio',    name: '유산균',        emoji: '💧', color: '#67C6C0', times: [3],    dose: 1, unit: '포', stock: 30,  memo: '' },
    { id: 'kidsvit',   name: '어린이 비타민', emoji: '🧒', color: '#E58BC2', times: [0],    dose: 1, unit: '정', stock: 60,  memo: '' },
    { id: 'morningmed', name: '아침 약',      emoji: '💊', color: '#A78BFA', times: [0],    dose: 1, unit: '정', stock: 30,  memo: '' },
    { id: 'nightmed',  name: '취침 전 약',    emoji: '🌙', color: '#A78BFA', times: [3],    dose: 1, unit: '정', stock: 30,  memo: '' }
  ],

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2026-12-30 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '큐리필 알약케이스 레인보우 일주일약통',
        tag: '주간 정리함 7칸 · 로켓배송 · 약 13,960원',
        emoji: '💊',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=6143058052',
        cta: '쿠팡에서 보기'
      },
      {
        name: '일주일 회전 약통 영양제 소분 케이스',
        tag: '회전형 디스펜서 · 로켓배송 · 약 15,500원',
        emoji: '🔄',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9217992344',
        cta: '쿠팡에서 보기'
      },
      {
        name: '종근당건강 프로메가 오메가3 트리플 60정',
        tag: '60정 1개 · 로켓배송 · 약 12,350원',
        emoji: '🐟',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=6586372374',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    routineHabit: '../routine-habit/',
    groceryFridge: '../grocery-fridge/',
    waterSleep: '../water-sleep/',
    lifeCalendar: '../life-calendar/',
    privacy: 'privacy.html'
  }
};
