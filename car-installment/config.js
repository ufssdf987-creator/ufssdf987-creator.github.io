/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.5',
  siteName: '자동차 할부·총비용 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/car-installment/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 금리 시뮬레이션 위
      mid2: '',    // FAQ 위
      bottom: ''   // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '차 뽑기 전에 트렁크에 넣어 둘 것',
    subheading: '할부 끝날 때까지 5년을 함께 갈 차 안 필수품 3종.',
    items: [
      { name: '신지모루 차량용 고속 무선충전 거치대 15W', tag: '송풍구형 · 강력고정', emoji: '📱', url: 'https://link.coupang.com/a/i9GIQrHCIm', cta: '쿠팡에서 보기' },
      { name: '페브리즈 차량용 방향제 다우니향 2개', tag: '2.2ml × 2p · 8,600원', emoji: '🌿', url: 'https://link.coupang.com/a/i9GJFAvgHs', cta: '쿠팡에서 보기' },
      { name: '불스원 Rain OK 발수코팅 워셔액 1.8L × 2개', tag: '1.8L × 2개 · 7,900원', emoji: '💧', url: 'https://link.coupang.com/a/i9GKrhFJzo', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    wetax: 'https://www.wetax.go.kr/',
    efine: 'https://www.efine.go.kr/',
    easylaw: 'https://www.easylaw.go.kr/'
  },

  share: {
    hashtag: '#자동차할부 #할부이자 #자동차취득세 #자동차세 #장기렌트비교'
  }
};
