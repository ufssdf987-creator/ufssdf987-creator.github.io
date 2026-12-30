/*!
 * config.js — 습관·루틴 체크 캘린더 (93호 /routine-habit/) 메타데이터
 * 계산 규칙·상수는 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·프리셋만 둡니다.
 *
 * 쿠팡 파트너스 링크는 기존 apps/ 에서 이미 검증된 링크(lptag=AF2135897)만
 * 그대로 재사용했습니다(새 링크를 만들지 않음 · 2026-12-30 curl 302 재확인).
 */
window.ROUTINE_HABIT_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/routine-habit/',
  storageKey: 'routineHabit.v1',
  backupApp: 'routine-habit',

  /* 이모지 선택지 (습관 추가·수정 시) */
  emojis: [
    '💧', '🚶', '📖', '🧘', '💊', '🧾', '🛌', '📝', '🏋️', '🚫',
    '🥗', '☀️', '🦷', '🧹', '💻', '🎯', '🎸', '🧴', '🐶', '🙏'
  ],

  /* 색상 선택지 */
  colors: [
    '#3BA7F0', '#3DBB8E', '#C5A46D', '#A78BFA', '#F2727A',
    '#F0A63B', '#7C8CF8', '#E58BC2', '#67C6C0', '#E0664A'
  ],

  /* 원클릭 새해 루틴 프리셋 10종 — 누르면 바로 오늘 목록에 추가 */
  presets: [
    { id: 'water',      name: '물 2L 마시기',        emoji: '💧', color: '#3BA7F0', days: [0, 1, 2, 3, 4, 5, 6], memo: '물 500ml 두 병 · 자기 전 한 잔' },
    { id: 'walk',       name: '30분 걷기',           emoji: '🚶', color: '#3DBB8E', days: [0, 1, 2, 3, 4, 5, 6], memo: '점심 뒤 또는 저녁 식사 후' },
    { id: 'read',       name: '독서 20분',           emoji: '📖', color: '#C5A46D', days: [0, 1, 2, 3, 4, 5, 6], memo: '잠들기 전 휴대폰 대신 책' },
    { id: 'stretch',    name: '스트레칭 10분',       emoji: '🧘', color: '#A78BFA', days: [0, 1, 2, 3, 4, 5, 6], memo: '일어나자마자 목·어깨·허리' },
    { id: 'supplement', name: '영양제 챙겨 먹기',    emoji: '💊', color: '#F2727A', days: [0, 1, 2, 3, 4, 5, 6], memo: '아침 식사 후 한 번에' },
    { id: 'ledger',     name: '가계부 쓰기',         emoji: '🧾', color: '#F0A63B', days: [0, 1, 2, 3, 4, 5, 6], memo: '오늘 쓴 돈 3줄 기록' },
    { id: 'sleep',      name: '11시 전 취침',        emoji: '🛌', color: '#7C8CF8', days: [0, 1, 2, 3, 4, 5, 6], memo: '10시 50분 알람 · 휴대폰 충전은 멀리' },
    { id: 'english',    name: '영어 단어 10개',      emoji: '📝', color: '#E58BC2', days: [1, 2, 3, 4, 5],         memo: '출근길 지하철에서 10개' },
    { id: 'plank',      name: '플랭크·물구나무 3분', emoji: '🏋️', color: '#E0664A', days: [0, 1, 2, 3, 4, 5, 6], memo: '플랭크 1분 × 3세트' },
    { id: 'nogood',     name: '금주 (술 안 마시기)', emoji: '🚫', color: '#67C6C0', days: [0, 1, 2, 3, 4, 5, 6], memo: '술자리엔 무알코올 한 잔' }
  ],

  /* 쿠팡 파트너스 추천 카드 — 전부 기존 apps/ 의 검증 링크 재사용 (2026-12-30 302 확인) */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '평창수 무라벨 생수 2L × 30개',
        tag: '2L × 30개 · 20,210원 · 물 마시기 루틴',
        emoji: '💧',
        url: 'https://link.coupang.com/a/jEawTkIRum',
        cta: '쿠팡에서 보기'
      },
      {
        name: 'LG전자 퓨리케어 360도 Hit 공기청정기 62㎡ AS186HWWA',
        tag: '62㎡ · 로켓배송 · 336,840원 · 숙면·환기 루틴',
        emoji: '💨',
        url: 'https://link.coupang.com/a/jEa1J1a1G8',
        cta: '쿠팡에서 보기'
      },
      {
        name: '듀라셀 알카라인 AA 건전지 20개입',
        tag: 'AA · 20개입 · 14,800원 · 아침 벽시계·체중계',
        emoji: '🔋',
        url: 'https://link.coupang.com/a/jEaQRZUthI',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    lifeCalendar: '../life-calendar/',
    dietTracker: '../diet-tracker/',
    lifeLedger: '../life-ledger/',
    privacy: 'privacy.html'
  }
};
