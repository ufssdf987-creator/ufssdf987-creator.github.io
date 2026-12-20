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
  version: '1.1.2',
  siteName: '신용·체크카드 황금비율 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/card-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 공제액 결과 아래
      mid2: '',   // 12월 배분 결과 아래
      bottom: ''  // 제외 항목·FAQ 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '카드 실적은 대용량 생필품으로',
    subheading: '매달 나가는 화장지·세제로 실적을 채우고, 목돈은 832L 냉장고로 한 번에.',
    items: [
      { name: '크리넥스 3겹 천연펄프 데코 앤 소프트 화장지', tag: '28m · 24개입', emoji: '🧻', url: 'https://link.coupang.com/a/i7PB4a3Ciy', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: 'LG전자 디오스 AI 오브제컬렉션 냉장고 832L S836MEQ032', tag: '832L · 방문설치 · 1,482,170원', emoji: '🧊', url: 'https://link.coupang.com/a/jEaZLFjLFI', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    hometax: 'https://www.hometax.go.kr/',
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/',
    callcenter: 'https://www.call.nts.go.kr/'
  },

  share: {
    hashtag: '#신용카드소득공제 #체크카드 #카드황금비율 #25퍼센트문턱 #연말정산 #12월카드 #부부카드 #소득공제계산기'
  }
};
