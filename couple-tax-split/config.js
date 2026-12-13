/*!
 * config.js — 설정 (이 파일만 고치면 됩니다)
 * AdSense 승인 전에는 슬롯이 비어 있어 광고 자리가 보이지 않습니다.
 */
window.APP_CONFIG = {
  version: '1.0.0',
  siteName: '맞벌이 부부 연말정산 몰아주기 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/couple-tax-split/',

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
    callcenter: 'https://www.call.nts.go.kr/'
  },

  share: {
    hashtag: '#맞벌이연말정산 #몰아주기 #부부연말정산 #인적공제 #자녀세액공제 #의료비세액공제 #교육비세액공제 #연말정산계산기'
  }
};
