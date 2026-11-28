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
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '이사하며 새로 맞추는 것',
    subheading: '새 집 침구와 습기 관리까지 — 이사 전에 미리 준비하면 마음이 놓이는 물건이에요.',
    items: [
      { name: '코멧 홈 양면 극세사 차렵이불', tag: 'SS 150×200cm · 사계절 겸용', emoji: '🛏️', url: 'https://link.coupang.com/a/iUOXTBaGe4', cta: '쿠팡에서 보기' },
      { name: '위닉스 뽀송 인버터 제습기 22L', tag: '22L · 340W · 1등급', emoji: '🌫️', url: 'https://naver.me/FTduLTjB', cta: '네이버에서 보기' },
      { name: '락앤락 메트로 머그 텀블러 600ml', tag: '600ml · 스테인리스 304 · 보온보냉', emoji: '☕', url: 'https://link.coupang.com/a/iUQfdkygHQ', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    blog: 'https://blog.naver.com/ufssdf987',
    law: 'https://www.law.go.kr/',
    bok: 'https://www.bok.or.kr/',
    khug: 'https://www.khug.or.kr/',
    hometax: 'https://www.hometax.go.kr/'
  },

  share: {
    hashtag: '#전세월세비교 #월세세액공제'
  }
};
