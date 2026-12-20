/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 빈 값으로 두면 광고 자리가 나오지 않습니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.3',
  siteName: '2026 알바·투잡 실수령 & N잡 세금 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/alba-twojob/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',
      mid: '',
      mid2: '',
      bottom: ''
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '야간·새벽 알바, 야식은 라면과 생수로',
    subheading: '3.3% 떼고 남는 실수령 확인한 뒤, 꺼내 먹기 좋은 라면 세트·생수와 부업용 그램 노트북.',
    items: [
      { name: '봉지라면 세트 신라면·안성탕면·진라면·너구리·짜파게티·라면스틱', tag: '6종 세트 · 29,900원', emoji: '🍜', url: 'https://link.coupang.com/a/jEaAJAXjWe', cta: '쿠팡에서 보기' },
      { name: '평창수 무라벨 생수 2L × 30개', tag: '2L × 30개 · 20,210원', emoji: '💧', url: 'https://link.coupang.com/a/jEawTkIRum', cta: '쿠팡에서 보기' },
      { name: 'LG전자 2026 그램 AI 15 라이젠 AI 400 15Z95U', tag: '16GB · 256GB · 2,057,000원', emoji: '💻', url: 'https://link.coupang.com/a/jEa6Fwi0ES', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    minimumWage: 'https://www.minimumwage.go.kr/',
    hometax: 'https://www.hometax.go.kr/',
    insure: 'https://www.4insure.or.kr/',
    labor: 'https://www.moel.go.kr/'
  },

  share: {
    hashtag: '#알바급여 #주휴수당 #투잡세금'
  }
};
