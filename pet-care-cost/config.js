/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.4',
  siteName: '반려동물 양육비·펫보험 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/pet-care-cost/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 병원비·펫보험 위
      mid2: '',    // 기준·근거 위
      bottom: ''   // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '반려동물과 사는 매일',
    subheading: '배변패드·물티슈·카시트, 줄이기 어려운 고정 지출입니다.',
    items: [
      { name: '탐사 실속형 배변패드 100개입', tag: '100개입 · 대용량', emoji: '🐕', url: 'https://link.coupang.com/a/i9BK4aL8Wy', cta: '쿠팡에서 보기' },
      { name: '펫케어 반려동물 안심 물티슈 60매 × 6개', tag: '60개입 × 6 · 12,580원', emoji: '🐾', url: 'https://link.coupang.com/a/i9GRhPk9dY', cta: '쿠팡에서 보기' },
      { name: '레토 강아지 프리미엄 방수 분리형 카시트', tag: '아이보리 · 29,990원', emoji: '🚗', url: 'https://link.coupang.com/a/jnWUCpPjUq', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    animal: 'https://www.animal.go.kr/',
    qia: 'https://www.qia.go.kr/',
    easylaw: 'https://www.easylaw.go.kr/'
  },

  share: {
    hashtag: '#반려동물양육비 #펫보험 #강아지키우는비용 #고양이양육비 #슬개골수술비'
  }
};
