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
  version: '1.0.17',
  siteName: '부동산 세금 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/property-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 취득세 결과 아래
      mid2: '',   // 양도세 결과 아래
      bottom: ''  // 증여세 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '부동산 세금 계산 끝나면 빨래 준비',
    subheading: '양도·보유세 확인하고 세제·섬유유연제 대용량으로, 빨래는 10kg 건조기로.',
    items: [
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: '피죤 레귤러 섬유유연제 핑크로즈 본품 20L', tag: '20L 대용량 · 26,200원', emoji: '🌸', url: 'https://link.coupang.com/a/iUWEdEoELc', cta: '쿠팡에서 보기' },
      { name: 'LG전자 듀얼 인버터 히트펌프 트롬 건조기 10kg RH10WTA', tag: '10kg · 방문설치 · 891,700원', emoji: '🌀', url: 'https://link.coupang.com/a/jEaX9dLvPw', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    molit: 'https://www.molit.go.kr/',
    mois: 'https://www.mois.go.kr/',
    nts: 'https://www.nts.go.kr/',
    wetax: 'https://www.wetax.go.kr/',
    law: 'https://www.law.go.kr/'
  },

  share: {
    hashtag: '#취득세 #양도소득세 #증여세 #부동산세금'
  }
};
