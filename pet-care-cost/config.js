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
  version: '1.0.2',
  siteName: '반려동물 양육비·펫보험 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/pet-care-cost/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 병원비·펫보험 위
      mid2: '',    // 기준·근거 위
      bottom: ''   // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '반려동물과 함께 쓰는 것',
    subheading: '차에 태워 외출할 때와 산책 후 위생용품입니다.',
    items: [
      { name: '몽비앙 강아지 카시트 (차량용 이동가방)', tag: '차량용 · 이동가방', emoji: '🐶', url: 'https://link.coupang.com/a/iJZppvuiWW', cta: '쿠팡에서 보기' },
      { name: '랩신 새니타이저 겔 60ml 3개', tag: '60ml · 3개 · 손 소독', emoji: '🧼', url: 'https://link.coupang.com/a/i2uAFqo3d6', cta: '쿠팡에서 보기' },
      { name: '코멧 사선컷팅 테이프 클리너 핸들+리필 10개', tag: '핸들+거치대+리필 10개 · 털·먼지 제거', emoji: '🧹', url: 'https://link.coupang.com/a/i2lfmNPxjo', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    animal: 'https://www.animal.go.kr/',
    qia: 'https://www.qia.go.kr/',
    easylaw: 'https://www.easylaw.go.kr/'
  },

  share: {
    hashtag: '#반려동물양육비 #펫보험 #강아지키우는비용 #고양이양육비 #슬개골수술비'
  }
};
