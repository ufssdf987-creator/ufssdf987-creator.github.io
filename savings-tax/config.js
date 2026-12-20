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
  version: '1.0.18',
  siteName: '예적금·비과세 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/savings-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 만기 실수령액 결과 아래
      mid2: '',   // 예금 vs 적금 결과 아래
      bottom: ''  // 목돈 역산 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '목돈 모으는 날, 새는 돈부터',
    subheading: '캡슐세제·화장지 대용량으로 고정비를 줄이고, 목돈 되면 832L 냉장고.',
    items: [
      { name: '클린드롭 딥 클린 초고농축 캡슐세제 150개입', tag: '150개입 · 7,400원', emoji: '🫧', url: 'https://link.coupang.com/a/jEarvi4HHE', cta: '쿠팡에서 보기' },
      { name: '롤앤롤 라벤더 화장지 30롤 3겹 30m × 3개', tag: '30m · 30개입 × 3 · 32,140원', emoji: '🧻', url: 'https://link.coupang.com/a/jD9Min4HZs', cta: '쿠팡에서 보기' },
      { name: 'LG전자 디오스 AI 오브제컬렉션 냉장고 832L S836MEQ032', tag: '832L · 방문설치 · 1,482,170원', emoji: '🧊', url: 'https://link.coupang.com/a/jEaZLFjLFI', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    fss: 'https://www.fss.or.kr/',
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/'
  },

  share: {
    hashtag: '#적금이자 #비과세 #목돈모으기'
  }
};
