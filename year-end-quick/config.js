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
  version: '1.1.5',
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
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '환급액 확인하고 장바구니',
    subheading: '10초 진단 후 화장지·세제 대용량으로, 환급금 남으면 거실 TV까지.',
    items: [
      { name: '롤앤롤 라벤더 화장지 30롤 3겹 30m × 3개', tag: '30m · 30개입 × 3 · 32,140원', emoji: '🧻', url: 'https://link.coupang.com/a/jD9Min4HZs', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: 'LG전자 4K UHD LED NANO AI TV 50인치 50NU810BENA', tag: '50인치 · 방문설치 · 669,330원', emoji: '📺', url: 'https://link.coupang.com/a/jEaUJlajeu', cta: '쿠팡에서 보기' }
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
