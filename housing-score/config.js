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
  version: '1.0.0',
  siteName: '2026 주택청약 가점·분양자금 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/housing-score/',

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
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '입주·이사 준비물',
    subheading: '새 집에 들일 때 가장 먼저 사는 생활용품입니다.',
    items: [
      { name: '코멧 사선컷팅 테이프 클리너 핸들+리필 10개', tag: '핸들+거치대+리필 10개', emoji: '🧹', url: 'https://link.coupang.com/a/i2lfmNPxjo', cta: '쿠팡에서 보기' },
      { name: '크리넥스 데코 앤 소프트 화장지 3겹 24개입', tag: '37m · 3겹 · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' },
      { name: '피죤 강력탈취 섬유유연제 3.1L 4개', tag: '3.1L · 4개 · 강력탈취', emoji: '🫧', url: 'https://link.coupang.com/a/iUWEdEoELc', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    applyhome: 'https://www.applyhome.co.kr/',
    molit: 'https://www.molit.go.kr/',
    fss: 'https://www.fss.or.kr/'
  },

  share: {
    hashtag: '#청약가점 #분양자금 #DSR'
  }
};
