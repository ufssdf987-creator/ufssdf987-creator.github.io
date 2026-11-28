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
  version: '1.0.0',
  siteName: '임신 주수·출산 혜택 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/baby-due-date/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 주수 입력 위
      mid: '',    // 주수 결과 아래
      mid2: '',   // 출산 혜택 아래
      bottom: ''  // 준비·신청 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '출산 전에 미리 챙기는 것',
    subheading: '분유포트, 아기 피부 보습, 낮잠 이불까지 — 미리 사 두면 마음이 놓이는 물건이에요.',
    items: [
      { name: '데아트 자동출수형 국민 분유포트 버전3', tag: '2.5L · 1도 단위 · 스테인리스 316', emoji: '🍼', url: 'https://naver.me/G0p5HWP5', cta: '네이버에서 보기' },
      { name: '일리윤 세라마이드 아토 로션 무향 508ml', tag: '508ml · 향료 무첨가 · 민감성 테스트', emoji: '🧴', url: 'https://link.coupang.com/a/iUUr7UDy9c', cta: '쿠팡에서 보기' },
      { name: '코멧 홈 양면 극세사 차렵이불', tag: 'SS 150×200cm · 사계절 겸용', emoji: '🛏️', url: 'https://link.coupang.com/a/iUOXTBaGe4', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    blog: 'https://blog.naver.com/ufssdf987',
    bokjiro: 'https://www.bokjiro.go.kr/',
    gov24: 'https://www.gov.kr/',
    nhis: 'https://www.nhis.or.kr/',
    mohw: 'https://www.mohw.go.kr/'
  },

  share: {
    hashtag: '#임신주수 #출산지원금'
  }
};
