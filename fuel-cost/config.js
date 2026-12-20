/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 *    (lptag=AF2135897 확인된 링크만 사용)
 * 3) 차덕 카드: 추천인 코드와 설치 주소. 코드를 바꾸면 화면에도 바로 반영됩니다.
 * 4) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.1.1',
  siteName: '출퇴근 유류비·주행 절약 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/fuel-cost/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 결과 아래
      bottom: ''   // 본문 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '한 달 기름값 아끼면 생수 한 박스',
    subheading: '유류비 계산 끝나면, 집에서 매일 마시는 2L 생수 30개를 로켓배송으로.',
    items: [
      { name: '평창수 무라벨 생수 2L × 30개', tag: '2L × 30개 · 20,210원', emoji: '💧', url: 'https://link.coupang.com/a/jEawTkIRum', cta: '쿠팡에서 보기' }
    ]
  },

  chaduck: {
    name: '차덕',
    code: 'Z069DTBD',
    joinBonus: '500포인트',
    url: 'https://download.chaduck.kr/chaduck-notice/app_download_landing.html'
  },

  links: {
    opinet: 'https://www.opinet.co.kr/',
    chaduck: 'https://download.chaduck.kr/chaduck-notice/app_download_landing.html'
  },

  share: {
    hashtag: '#출퇴근유류비 #기름값계산기 #연비계산 #차덕 #주유비절약'
  }
};
