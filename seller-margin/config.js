/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.4',
  siteName: '마진율·오픈마켓 순수익 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/seller-margin/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 마진 결과 아래
      mid2: '',   // 판매가·판매량 결과 아래
      bottom: ''  // 마켓 비교 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '포장·출고 작업대 준비',
    subheading: '마진 계산하고 종이컵·키친타월 채우고, 주문 관리는 그램 노트북으로.',
    items: [
      { name: '코멧 종이컵 185ml 1,000개입', tag: '185ml · 1,000개입 · 9,990원', emoji: '☕', url: 'https://link.coupang.com/a/jEaPaUFBwy', cta: '쿠팡에서 보기' },
      { name: '코멧 깨끗한 천연펄프 2겹 키친타월 150매 × 8롤', tag: '150매 × 8롤 · 6,870원', emoji: '🧻', url: 'https://link.coupang.com/a/jEaNawmcDY', cta: '쿠팡에서 보기' },
      { name: 'LG전자 2026 그램 AI 15 라이젠 AI 400 15Z95U', tag: '16GB · 256GB · 2,057,000원', emoji: '💻', url: 'https://link.coupang.com/a/jEa6Fwi0ES', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/',
    smartstore: 'https://sell.smartstore.naver.com/',
    coupang: 'https://marketplace.coupang.com/'
  },

  share: {
    hashtag: '#마진율 #스마트스토어수수료 #쿠팡수수료 #부가세 #순수익계산'
  }
};
