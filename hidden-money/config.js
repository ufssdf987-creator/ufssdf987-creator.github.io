/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 빈 값으로 두면 광고 자리가 나오지 않습니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.1.1',
  siteName: '12월 숨은 돈 4곳 조회 체크리스트',
  siteUrl: 'https://ufssdf987-creator.github.io/hidden-money/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',
      mid: '',
      mid2: '',
      bottom: ''
    },
    showPlaceholders: false
  },

  official: {
    cardpoint: 'https://cardpoint.or.kr/',
    insure: 'https://cont.insure.or.kr/',
    smartchoice: 'https://www.smartchoice.or.kr/',
    hometax: 'https://www.hometax.go.kr/',
    wetax: 'https://www.wetax.go.kr/'
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '찾은 돈으로 채우는 생활 준비물',
    subheading: '환급금 확인하고 바로 담는 화장지·캡슐세제, 목돈 남으면 10kg 건조기까지.',
    items: [
      { name: '롤앤롤 라벤더 화장지 30롤 3겹 30m × 3개', tag: '30m · 30개입 × 3 · 32,140원', emoji: '🧻', url: 'https://link.coupang.com/a/jD9Min4HZs', cta: '쿠팡에서 보기' },
      { name: '클린드롭 딥 클린 초고농축 캡슐세제 150개입', tag: '150개입 · 7,400원', emoji: '🫧', url: 'https://link.coupang.com/a/jEarvi4HHE', cta: '쿠팡에서 보기' },
      { name: 'LG전자 듀얼 인버터 히트펌프 트롬 건조기 10kg RH10WTA', tag: '10kg · 방문설치 · 891,700원', emoji: '🌀', url: 'https://link.coupang.com/a/jEaX9dLvPw', cta: '쿠팡에서 보기' }
    ]
  },

  share: {
    hashtag: '#숨은돈 #카드포인트 #숨은보험금 #12월'
  }
};
