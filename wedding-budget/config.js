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
  version: '1.0.5',
  siteName: '결혼 총비용·혼인공제 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/wedding-budget/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',     // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',     // 결과 아래
      mid2: '',    // 체크리스트 위
      bottom: ''   // FAQ 위
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '신혼 살림, 미리 맞춰 두면 좋은 것',
    subheading: '혼수 준비하며 결국 사게 되는 물건들입니다.',
    items: [
      { name: '코멧 홈 양면 극세사 차렵이불 SS', tag: 'SS · 사계절 차렵', emoji: '🛏️', url: 'https://link.coupang.com/a/iUOXTBaGe4', cta: '쿠팡에서 보기' },
      { name: '키친아트 솔리드 전기주전자 1.5L', tag: '1.5L · 자동 전원차단', emoji: '🫖', url: 'https://link.coupang.com/a/iWeEd4KCXY', cta: '쿠팡에서 보기' },
      { name: '홈플래닛 에어프라이어 5L', tag: '5L · 기름 없이 조리', emoji: '🍳', url: 'https://link.coupang.com/a/iUTnBeNN92', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    price: 'https://www.price.go.kr/',
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/'
  },

  share: {
    hashtag: '#결혼비용 #결혼준비 #스드메 #예단 #혼수 #축의금 #혼인증여공제 #증여세'
  }
};
