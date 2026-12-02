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
  version: '1.0.2',
  siteName: '해외여행 경비 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/travel-budget/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 총 여행 경비 결과 아래
      mid2: '',   // 환전·면세 탭 상단
      bottom: ''  // D-14 준비 탭 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '출발 전날 로켓배송으로도 늦지 않는 것',
    subheading: '유심·어댑터·압축팩, 공항에서 사면 2~3배입니다.',
    items: [
      { name: 'SoftBank 일본 코코 데이터 전용 유심 4일', tag: '4일 · 1일 2GB', emoji: '📶', url: 'https://link.coupang.com/a/i2phqsKeOa', cta: '쿠팡에서 보기' },
      { name: '라이프디 110V·220V 변환 돼지코 어댑터 3개', tag: '3개 · 변환 플러그', emoji: '🔌', url: 'https://link.coupang.com/a/i2m5dti3UW', cta: '쿠팡에서 보기' },
      { name: '코멧 여행용 압축팩 10개입', tag: '10개입 · 캐리어 압축', emoji: '🧳', url: 'https://link.coupang.com/a/i2m7sKlBng', cta: '쿠팡에서 보기' },
      { name: '비안 스마트폰 터치 방한 스포츠 장갑', tag: '장갑 낀 채 터치 · 5,000원대', emoji: '🧤', url: 'https://link.coupang.com/a/i9BDkRvJXo', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    customs: 'https://www.customs.go.kr/',
    dutyCalc: 'https://customs.go.kr/kcs/ad/tax/ItemTaxCalculation.do',
    koreaexim: 'https://www.koreaexim.go.kr/'
  },

  share: {
    hashtag: '#해외여행경비 #환전 #면세한도'
  }
};
