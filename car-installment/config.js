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
  version: '1.0.6',
  siteName: '자동차 할부·총비용 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/car-installment/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 금리 시뮬레이션 위
      mid2: '',    // FAQ 위
      bottom: ''   // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '차 뽑은 뒤 집에 둘 것',
    subheading: '할부 총비용 계산 끝나면, 매달 나가는 화장지·세제는 대용량으로 바꾸고 거실 TV는 목돈으로.',
    items: [
      { name: '롤앤롤 라벤더 화장지 30롤 3겹 30m × 3개', tag: '30m · 30개입 × 3 · 32,140원', emoji: '🧻', url: 'https://link.coupang.com/a/jD9Min4HZs', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: 'LG전자 4K UHD LED NANO AI TV 50인치 50NU810BENA', tag: '50인치 · 방문설치 · 669,330원', emoji: '📺', url: 'https://link.coupang.com/a/jEaUJlajeu', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    wetax: 'https://www.wetax.go.kr/',
    efine: 'https://www.efine.go.kr/',
    easylaw: 'https://www.easylaw.go.kr/'
  },

  share: {
    hashtag: '#자동차할부 #할부이자 #자동차취득세 #자동차세 #장기렌트비교'
  }
};
