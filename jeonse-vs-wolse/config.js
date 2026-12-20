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
  version: '1.0.4',
  siteName: '전세 vs 월세 총주거비 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/jeonse-vs-wolse/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 전세 조건 위
      mid: '',    // 비교 결과 아래
      mid2: '',   // 적정 월세 결과 아래
      bottom: ''  // 손익분기 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '전세·월세 비교 끝나면 빨래 준비',
    subheading: '집 정한 뒤 캡슐세제·섬유유연제는 대용량으로, 빨래 건조는 10kg 건조기로.',
    items: [
      { name: '클린드롭 딥 클린 초고농축 캡슐세제 150개입', tag: '150개입 · 7,400원', emoji: '🫧', url: 'https://link.coupang.com/a/jEarvi4HHE', cta: '쿠팡에서 보기' },
      { name: '스너글 초고농축 섬유유연제 오리지널 허거블 코튼 2L', tag: '2L · 10,320원', emoji: '🧺', url: 'https://link.coupang.com/a/jEatAWVXYy', cta: '쿠팡에서 보기' },
      { name: 'LG전자 듀얼 인버터 히트펌프 트롬 건조기 10kg RH10WTA', tag: '10kg · 방문설치 · 891,700원', emoji: '🌀', url: 'https://link.coupang.com/a/jEaX9dLvPw', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    law: 'https://www.law.go.kr/',
    bok: 'https://www.bok.or.kr/',
    khug: 'https://www.khug.or.kr/',
    hometax: 'https://www.hometax.go.kr/'
  },

  share: {
    hashtag: '#전세월세비교 #월세세액공제'
  }
};
