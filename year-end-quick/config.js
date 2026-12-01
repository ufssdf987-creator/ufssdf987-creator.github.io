/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 빈 값으로 두면 광고 자리가 나오지 않습니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) wello: 고향사랑기부 추천 링크. url 이 비어 있으면 카드가 나타나지 않습니다.
 * 4) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.0',
  siteName: '2026 연말정산 환급액 10초 진단기',
  siteUrl: 'https://ufssdf987-creator.github.io/year-end-quick/',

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

  wello: {
    // 고향사랑기부 10만원 전액 세액공제 + 답례품. 검증된 추천 링크입니다.
    disclosure: '이 계산기 운영자는 웰로 파트너스 활동의 일환으로 추천 링크를 제공하며, 이 링크를 통해 기부하시면 작성자에게 소정의 수익이 지급될 수 있습니다. 기부자의 세액공제·답례품 혜택은 기부 경로와 관계없이 같습니다.',
    heading: '10만원 내고 세액공제 10만원 + 답례품 3만원',
    subheading: '고향사랑기부금은 10만원까지 낸 금액 전액이 세액공제되고, 기부액의 30% 이내에서 답례품을 받습니다. 웰로에서 지역별 답례품을 한 화면에서 비교해 보세요.',
    item: {
      name: '웰로 고향사랑기부 · 지역별 답례품 모아보기',
      tag: '10만원 → 세액공제 10만원 + 답례품 3만원',
      emoji: '🎁',
      url: 'https://www.welfarehello.com/r/P6Yxbj',
      cta: '웰로에서 보기'
    }
  },

  coupang: {
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '12월 연말정산 준비물',
    subheading: '영수증과 서류를 정리할 때 쓰는 생활용품입니다.',
    items: [
      { name: '락앤락 메트로 머그 텀블러 600ml', tag: '600ml · 스테인리스 304 · 보온보냉', emoji: '☕', url: 'https://link.coupang.com/a/iUQfdkygHQ', cta: '쿠팡에서 보기' },
      { name: '키친아트 솔리드 전기주전자 1.5L', tag: '1.5L · 자동 전원차단 · KC인증', emoji: '🫖', url: 'https://link.coupang.com/a/iWeEd4KCXY', cta: '쿠팡에서 보기' },
      { name: '크리넥스 데코 앤 소프트 화장지 3겹 24개입', tag: '37m · 3겹 · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    hometax: 'https://www.hometax.go.kr/',
    preview: 'https://www.hometax.go.kr/websquare/websquare.html?w2xPath=/ui/pp/index_pp.xml&menuCd=index3',
    wetax: 'https://www.wetax.go.kr/'
  },

  share: {
    hashtag: '#연말정산 #13월의월급 #환급액계산'
  }
};
