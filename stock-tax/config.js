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
    heading: '해외주식 정리하는 밤, 책상 위',
    subheading: '양도세 계산하며 눈과 손목을 지키는 3종.',
    items: [
      { name: 'GL1988 초경량 TR 블루라이트 차단 안경', tag: '5g 초경량 · 40% 할인', emoji: '👓', url: 'https://link.coupang.com/a/i9GH1G2Qsm', cta: '쿠팡에서 보기' },
      { name: '뉴트리디데이 프리미엄 루테인 골드 90정 × 2개', tag: '90정 × 2 · 눈 건강', emoji: '👀', url: 'https://link.coupang.com/a/i9GCisWhrM', cta: '쿠팡에서 보기' },
      { name: '홈플래닛 3단 높이조절 모니터 받침대', tag: '3단 높이조절 · 9,790원', emoji: '🖥️', url: 'https://link.coupang.com/a/i9GFFwMARE', cta: '쿠팡에서 보기' }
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
