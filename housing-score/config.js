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
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '당첨되면 바로 쓸 입주 준비물',
    subheading: '화장지·세제는 대용량으로 미리 두고, 새 집 세탁기는 그랑데 16kg으로.',
    items: [
      { name: '크리넥스 3겹 천연펄프 데코 앤 소프트 화장지', tag: '28m · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: '삼성전자 그랑데 통버블 세탁기 16kg WA16CG6441BY', tag: '16kg · 방문설치 · 469,250원', emoji: '🧺', url: 'https://link.coupang.com/a/jEaWsFT6WW', cta: '쿠팡에서 보기' }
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
