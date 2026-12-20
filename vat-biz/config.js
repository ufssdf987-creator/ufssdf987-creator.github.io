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
  version: '1.0.15',
  siteName: '부가가치세·노란우산 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/vat-biz/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 일반과세 결과 아래
      mid2: '',   // 간이과세 결과 아래
      bottom: ''  // 노란우산 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '매장·작업실 살림',
    subheading: '부가세 신고하고 종이컵·AA 건전지 채우고, 매장 청소는 로봇청소기로.',
    items: [
      { name: '코멧 종이컵 185ml 1,000개입', tag: '185ml · 1,000개입 · 9,990원', emoji: '☕', url: 'https://link.coupang.com/a/jEaPaUFBwy', cta: '쿠팡에서 보기' },
      { name: '듀라셀 알카라인 AA 건전지 20개입', tag: 'AA · 20개입 · 14,800원', emoji: '🔋', url: 'https://link.coupang.com/a/jEaQRZUthI', cta: '쿠팡에서 보기' },
      { name: 'LG전자 코드제로 R5 로봇청소기 R585WKA', tag: '카밍베이지 · 로켓배송 · 507,020원', emoji: '🤖', url: 'https://link.coupang.com/a/jEa3yXXQzc', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    nts: 'https://www.nts.go.kr/',
    hometax: 'https://www.hometax.go.kr/',
    law: 'https://www.law.go.kr/',
    yumam: 'https://www.8899.or.kr/'
  },

  share: {
    hashtag: '#부가가치세 #부가세계산기 #간이과세 #노란우산공제 #개인사업자절세'
  }
};
