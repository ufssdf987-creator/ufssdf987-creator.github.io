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
  version: '1.0.12',
  siteName: 'K-패스·대중교통 환급 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/kpass-transit/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 환급 결과 아래
      mid2: '',   // 카드 비교 결과 아래
      bottom: ''  // 출퇴근 비교 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '출근길 가방에 넣어 둘 것',
    subheading: '대중교통 환급 확인하고 마스크·생수 챙기고, 집 거실 TV는 목돈으로.',
    items: [
      { name: '가드데이 황사방역 마스크 새부리형 성인용 KF94 대형 100매', tag: '대형 · 100매입 · 7,500원', emoji: '😷', url: 'https://link.coupang.com/a/jEaGoy8T7I', cta: '쿠팡에서 보기' },
      { name: '평창수 무라벨 생수 2L × 30개', tag: '2L × 30개 · 20,210원', emoji: '💧', url: 'https://link.coupang.com/a/jEawTkIRum', cta: '쿠팡에서 보기' },
      { name: 'LG전자 4K UHD LED NANO AI TV 50인치 50NU810BENA', tag: '50인치 · 방문설치 · 669,330원', emoji: '📺', url: 'https://link.coupang.com/a/jEaUJlajeu', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    kpass: 'https://korea-pass.kr/',
    kotsa: 'https://www.kotsa.or.kr/',
    seoul: 'https://news.seoul.go.kr/traffic/public/climatecard-faq/faq-climatepass',
    opinet: 'https://www.opinet.co.kr/'
  },

  share: {
    hashtag: '#K패스 #모두의카드 #대중교통환급 #청년교통비 #기후동행패스 #교통비계산기'
  }
};
