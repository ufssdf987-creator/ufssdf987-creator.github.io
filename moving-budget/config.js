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
  version: '1.0.5',
  siteName: '이사·입주 총비용 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/moving-budget/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 체크리스트 위
      mid2: '',    // FAQ 위
      bottom: ''   // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '이사 전에 챙기는 것',
    subheading: '견적 받기 전에 화장지·세제부터 대용량으로, 새 집 세탁기는 그랑데 16kg.',
    items: [
      { name: '롤앤롤 라벤더 화장지 30롤 3겹 30m × 3개', tag: '30m · 30개입 × 3 · 32,140원', emoji: '🧻', url: 'https://link.coupang.com/a/jD9Min4HZs', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: '삼성전자 그랑데 통버블 세탁기 16kg WA16CG6441BY', tag: '16kg · 방문설치 · 469,250원', emoji: '🧺', url: 'https://link.coupang.com/a/jEaWsFT6WW', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    gov24: 'https://www.gov.kr/',
    easylaw: 'https://www.easylaw.go.kr/',
    iros: 'https://www.iros.go.kr/'
  },

  share: {
    hashtag: '#이사비용 #포장이사 #입주청소 #사다리차 #중개보수 #손없는날'
  }
};
