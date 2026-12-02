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
  version: '1.0.3',
  siteName: '전세 vs 월세 총주거비 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/jeonse-vs-wolse/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 전세 조건 위
      mid: '',    // 비교 결과 아래
      mid2: '',   // 적정 월세 결과 아래
      bottom: ''  // 손익분기 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '이사하며 새로 맞추는 것',
    subheading: '전세·월세 비교 끝나면 첫날 필요한 3종.',
    items: [
      { name: '탐사 고급 오토락 자동 줄자 5m', tag: '5m · 혼자서도 측정', emoji: '📏', url: 'https://link.coupang.com/a/i9GL4JQJY4', cta: '쿠팡에서 보기' },
      { name: '코멧 투명 박스 테이프 + 커터기 세트', tag: '48mm × 50m · 3,190원', emoji: '📦', url: 'https://link.coupang.com/a/i9GMSlo6yj', cta: '쿠팡에서 보기' },
      { name: '코멧 홈 양면 극세사 차렵이불 SS', tag: 'SS · 사계절 차렵', emoji: '🛏️', url: 'https://link.coupang.com/a/iUOXTBaGe4', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    law: 'https://www.law.go.kr/',
    bok: 'https://www.bok.or.kr/',
    khug: 'https://www.khug.or.kr/',
    hometax: 'https://www.hometax.go.kr/'
  },

  share: {
    hashtag: '#전세월세비교 #월세세액공제'
  }
};
