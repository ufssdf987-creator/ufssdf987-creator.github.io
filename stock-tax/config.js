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
  siteName: '해외주식 양도소득세 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/stock-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 세금 계산 결과 아래
      mid2: '',   // 연말 절세 결과 아래
      bottom: ''  // 증여·신고 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '해외주식 정리하는 밤, 커피와 생수',
    subheading: '양도세 계산하며 종이컵·생수 챙기고, 목돈은 그램 노트북으로.',
    items: [
      { name: '평창수 무라벨 생수 2L × 30개', tag: '2L × 30개 · 20,210원', emoji: '💧', url: 'https://link.coupang.com/a/jEawTkIRum', cta: '쿠팡에서 보기' },
      { name: '코멧 종이컵 185ml 1,000개입', tag: '185ml · 1,000개입 · 9,990원', emoji: '☕', url: 'https://link.coupang.com/a/jEaPaUFBwy', cta: '쿠팡에서 보기' },
      { name: 'LG전자 2026 그램 AI 15 라이젠 AI 400 15Z95U', tag: '16GB · 256GB · 2,057,000원', emoji: '💻', url: 'https://link.coupang.com/a/jEa6Fwi0ES', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    nts: 'https://www.nts.go.kr/',
    hometax: 'https://hometax.go.kr/',
    wetax: 'https://www.wetax.go.kr/',
    law: 'https://www.law.go.kr/'
  },

  share: {
    hashtag: '#해외주식양도소득세 #손익통산 #양도세'
  }
};
