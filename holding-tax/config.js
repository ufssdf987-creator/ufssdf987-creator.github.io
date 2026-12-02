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
  version: '1.0.7',
  siteName: '2026 재산세·종부세 보유세 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/holding-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 재산세 결과 아래
      mid2: '',   // 종부세 결과 아래
      bottom: ''  // 공동명의 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '고지서 확인하는 날, 겨울 집 점검',
    subheading: '보유세 낼 달에 창문·문틈부터 막으면 난방비가 줄어듭니다.',
    items: [
      { name: '코멧 국내생산 사계절 우레탄 문풍지 3M × 5개', tag: '문틈 바람막이 · 6,010원', emoji: '🚪', url: 'https://link.coupang.com/a/i9GOvCvaFg', cta: '쿠팡에서 보기' },
      { name: '탐사 국내생산 3중 단열뽁뽁이', tag: '3중 단열 · 창문 냉기 차단', emoji: '🪟', url: 'https://link.coupang.com/a/i9GNOj6Dy8', cta: '쿠팡에서 보기' },
      { name: '코멧 사선컷팅 테이프 클리너 + 리필 10개', tag: '돌돌이 + 리필 10개', emoji: '🧹', url: 'https://link.coupang.com/a/i2lfmNPxjo', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    nts: 'https://www.nts.go.kr/',
    wetax: 'https://www.wetax.go.kr/',
    hometax: 'https://hometax.go.kr/',
    law: 'https://www.law.go.kr/'
  },

  share: {
    hashtag: '#보유세계산기 #재산세계산기 #종부세계산기 #종합부동산세 #재산세율 #공정시장가액비율 #1세대1주택특례 #도시지역분 #지방교육세 #종부세12억 #종부세공제 #고령자장기보유공제 #농어촌특별세 #공동명의종부세 #단독명의 #과세기준일6월1일 #재산세7월9월 #종부세12월 #보유세'
  }
};
