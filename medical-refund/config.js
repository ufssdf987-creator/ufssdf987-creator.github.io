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
  version: '1.0.6',
  siteName: '본인부담상한제·실손 환급 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/medical-refund/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 환급 계산 입력 위
      mid: '',    // 환급 계산 결과 아래
      mid2: '',   // 내 분위 찾기 아래
      bottom: ''  // 실손 세대 비교 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '병원 다녀온 날, 집에서 챙기는 것',
    subheading: '환급금 확인하고 마스크·치약 담고, 실내 공기는 공기청정기로.',
    items: [
      { name: '가드데이 황사방역 마스크 새부리형 성인용 KF94 대형 100매', tag: '대형 · 100매입 · 7,500원', emoji: '😷', url: 'https://link.coupang.com/a/jEaGoy8T7I', cta: '쿠팡에서 보기' },
      { name: '페리오 뉴 후레쉬 알파 치약 170g × 10개', tag: '170g × 10개 · 9,600원', emoji: '🦷', url: 'https://link.coupang.com/a/jEaHY1J2Xs', cta: '쿠팡에서 보기' },
      { name: 'LG전자 퓨리케어 360도 Hit 공기청정기 62㎡ AS186HWWA', tag: '62㎡ · 로켓배송 · 336,840원', emoji: '💨', url: 'https://link.coupang.com/a/jEa1J1a1G8', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    nhis: 'https://www.nhis.or.kr/',
    law: 'https://www.law.go.kr/',
    mohw: 'https://www.mohw.go.kr/',
    fsc: 'https://www.fsc.go.kr/'
  },

  share: {
    hashtag: '#본인부담상한제 #실손보험'
  }
};
