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
  version: '1.0.8',
  siteName: '2026 의료비 세액공제 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/medical-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 공제액 결과 아래
      mid2: '',   // 실손 청구 비교 결과 아래
      bottom: ''  // 공제 가능·불가 표 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '병원 다녀온 날, 집에서 챙기는 것',
    subheading: '의료비 공제 챙기고 같이 사 두는 것들입니다.',
    items: [
      { name: '랩신 새니타이저 겔 60ml × 3개', tag: '60ml × 3개 · 차·가방용', emoji: '🧴', url: 'https://link.coupang.com/a/i2uAFqo3d6', cta: '쿠팡에서 보기' },
      { name: '카르시움 60정 건강식품', tag: '60정 · 건강식품', emoji: '💊', url: 'https://link.coupang.com/a/hS1tEYBV7Y', cta: '쿠팡에서 보기' },
      { name: '크리넥스 데코 앤 소프트 화장지 3겹 24개입', tag: '37m · 3겹 · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    hometax: 'https://www.hometax.go.kr/',
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/',
    callcenter: 'https://www.call.nts.go.kr/'
  },

  share: {
    hashtag: '#의료비세액공제 #연말정산 #실손보험 #3퍼센트문턱 #난임시술비 #산후조리원 #안경공제 #부부몰아주기 #13월의월급'
  }
};
