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
  version: '1.0.1',
  siteName: '전기차 보조금·유지비 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/electric-car/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 보조금 기준 표 위
      mid2: '',    // FAQ 위
      bottom: ''   // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '전기차 사기 전에 챙기는 것',
    subheading: '충전 기다리는 동안 쓸 컵홀더 텀블러와 차 안 위생용품입니다.',
    items: [
      { name: '락앤락 메트로 머그 텀블러 600ml', tag: '600ml · 스테인리스 304 · 보온보냉', emoji: '☕', url: 'https://link.coupang.com/a/iUQfdkygHQ', cta: '쿠팡에서 보기' },
      { name: '랩신 새니타이저 겔 60ml 3개', tag: '60ml · 3개 · 손 소독', emoji: '🧼', url: 'https://link.coupang.com/a/i2uAFqo3d6', cta: '쿠팡에서 보기' },
      { name: '크리넥스 데코 앤 소프트 화장지 3겹 24개입', tag: '37m · 3겹 · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    ev: 'https://ev.or.kr/',
    evSubsidy: 'https://ev.or.kr/nportal/buySupport/statusSubsidy.do',
    evCharge: 'https://ev.or.kr/nportal/charge/chargeFee.do',
    opinet: 'https://www.opinet.co.kr/',
    wetax: 'https://www.wetax.go.kr/'
  },

  share: {
    hashtag: '#전기차보조금 #2026전기차 #전기차유지비 #손익분기'
  }
};
