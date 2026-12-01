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
  version: '1.0.2',
  siteName: '상속세·공제 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/inheritance-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 결과 아래
      mid2: '',   // 계산 원리 아래
      bottom: ''  // FAQ 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 링크를 넣기 전에는 섹션이 숨겨집니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '상속 준비하며 챙기는 것',
    subheading: '서류 정리하고 신고 준비하는 밤, 손과 책상부터 따뜻하게.',
    items: [
      { name: '락앤락 메트로 머그 텀블러 600ml', tag: '600ml · 스테인리스 304 · 보온보냉', emoji: '☕', url: 'https://link.coupang.com/a/iUQfdkygHQ', cta: '쿠팡에서 보기' },
      { name: '키친아트 솔리드 전기주전자 1.5L', tag: '1.5L · 자동 전원차단 · KC인증', emoji: '🫖', url: 'https://link.coupang.com/a/iWeEd4KCXY', cta: '쿠팡에서 보기' },
      { name: '한일의료기 탄소열선 고급 전기요 HL-D205', tag: '150W · 탄소열선 전기요', emoji: '🛌', url: 'https://link.coupang.com/a/iUKxRtUptk', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/',
    wetax: 'https://www.wetax.go.kr/',
    hometax: 'https://www.hometax.go.kr/'
  },

  share: {
    hashtag: '#상속세 #상속세계산기 #일괄공제 #배우자공제 #상속세공제'
  }
};
