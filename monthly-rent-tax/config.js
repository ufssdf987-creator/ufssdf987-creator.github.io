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
  siteName: '2026 월세 세액공제·전세대출 공제 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/monthly-rent-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 월세 공제 결과 아래
      mid2: '',   // 전세대출 결과 아래
      bottom: ''  // 현금영수증 비교 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '이사 전 집 청소 준비',
    subheading: '새 집 청소와 첫 빨래에 필요한 것들입니다.',
    items: [
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 석 달치 대용량', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: '크리넥스 데코 앤 소프트 화장지 3겹 24개입', tag: '37m · 3겹 · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' },
      { name: '코멧 사선컷팅 테이프 클리너 핸들 + 리필 10개', tag: '핸들 + 리필 10개', emoji: '🧹', url: 'https://link.coupang.com/a/i2lfmNPxjo', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    hometax: 'https://www.hometax.go.kr/',
    nts: 'https://www.nts.go.kr/',
    myhome: 'https://www.myhome.go.kr/',
    law: 'https://www.law.go.kr/'
  },

  share: {
    hashtag: '#월세세액공제 #월세17% #월세1000만원 #전세대출소득공제 #주택임차차입금 #청약저축400만원 #주말부부월세 #배우자추가공제 #현금영수증30% #연말정산 #경정청구5년 #13월의월급'
  }
};
