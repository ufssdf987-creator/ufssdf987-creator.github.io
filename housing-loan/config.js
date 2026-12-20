/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 쿠팡 파트너스: items 배열의 url 에 파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소로 바꿔 주세요.
 */
window.APP_CONFIG = {
  version: '1.0.23',
  siteName: '청약 가점·신생아 특례대출 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/housing-loan/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 가점 결과 아래
      mid2: '',   // 대출 결과 아래
      bottom: ''  // 하단
    },
    showPlaceholders: false   // 광고 자리를 미리 보려면 true
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '청약 당첨 후 입주 준비',
    subheading: '대출 한도 확인하고 기저귀 1단계·아기물티슈 채우고, 아기방 공기까지.',
    items: [
      { name: '하기스 2025 네이처메이드 밴드형 기저귀 1단계 66매', tag: '1단계 · 66매 · 19,240원', emoji: '🍼', url: 'https://link.coupang.com/a/i9BIhheYOy', cta: '쿠팡에서 보기' },
      { name: '코멧 오리지널 유아용 아기물티슈 캡형 100매 × 10개', tag: '100매 × 10개 · 10,890원', emoji: '👶', url: 'https://link.coupang.com/a/i9BBXJRfCS', cta: '쿠팡에서 보기' },
      { name: 'LG전자 퓨리케어 360도 Hit 공기청정기 62㎡ AS186HWWA', tag: '62㎡ · 로켓배송 · 336,840원', emoji: '💨', url: 'https://link.coupang.com/a/jEa1J1a1G8', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    applyhome: 'https://www.applyhome.co.kr/ap/apg/selectAddpntCalculatorView.do',
    nhuf: 'https://nhuf.molit.go.kr/'
  },

  share: {
    hashtag: '#청약가점 #신생아특례대출'
  }
};
