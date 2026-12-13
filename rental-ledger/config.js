/*!
 * config.js — 설정 (이 파일만 고치면 됩니다)
 * AdSense 승인 전에는 슬롯이 비어 있어 광고 자리가 보이지 않습니다.
 */
window.APP_CONFIG = {
  version: '1.0.0',
  siteName: '임대사업자 월세 장부·임대소득세 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/rental-ledger/',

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

  links: {
    hometax: 'https://www.hometax.go.kr/',
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/',
    nhis: 'https://www.nhis.or.kr/',
    renthome: 'https://www.renthome.go.kr/'
  },

  share: {
    hashtag: '#임대사업자 #월세장부 #임대소득세 #분리과세14% #필요경비율60% #간주임대료 #상가부가세 #단기임대가동률'
  }
};
