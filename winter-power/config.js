/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense 승인 후: adsense.client / slots 를 채우면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 쿠팡 파트너스: items 배열의 url 에 파트너스 단축 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않습니다.
 * 3) siteUrl 은 공유 문구와 sitemap 에 쓰는 실제 배포 주소로 바꿔 주세요.
 */
window.APP_CONFIG = {
  version: '1.0.26',
  siteName: '겨울 전기요금 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/winter-power/',

  adsense: {
    // 예: client: 'ca-pub-4355917079579050'
    client: '',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값)
      mid: '',    // 결과 아래
      bottom: ''  // 하단
    },
    showPlaceholders: false   // 광고 자리를 미리 보려면 true
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '전기 덜 먹는 가전',
    subheading: '전기요금 계산기로 확인한 뒤, 세제·섬유유연제를 대용량으로 바꾸고 인버터 에어컨까지.',
    items: [
      { name: '스너글 초고농축 섬유유연제 오리지널 허거블 코튼 2L', tag: '2L · 10,320원', emoji: '🧺', url: 'https://link.coupang.com/a/jEatAWVXYy', cta: '쿠팡에서 보기' },
      { name: '탐사 파워워시 액체세제 본품 2.5L × 4개', tag: '2.5L × 4개 · 10,990원', emoji: '🧼', url: 'https://link.coupang.com/a/i9BJr8I6z6', cta: '쿠팡에서 보기' },
      { name: 'LG전자 인버터 18.7㎡(5.7평형) 휘센 벽걸이 에어컨 SQ06GZ1WCN', tag: '5.7평형 · 방문설치 · 539,000원', emoji: '❄️', url: 'https://link.coupang.com/a/jEa5cWu7Oe', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    kepco: 'https://cyber.kepco.co.kr/ckepco/front/jsp/CY/E/E/CYEEHP00101.jsp',
    kepcoWelfare: 'https://cyber.kepco.co.kr/ckepco/front/jsp/CY/H/C/CYHCHP00208.jsp'
  },

  share: {
    hashtag: '#겨울전기요금 #누진세계산기'
  }
};
