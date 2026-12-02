/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 빈 값으로 두면 광고 자리가 나오지 않습니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.2',
  siteName: '2026 알바·투잡 실수령 & N잡 세금 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/alba-twojob/',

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

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '야간·새벽 알바, 몸이 먼저 지킵니다',
    subheading: '출근 전에 시키면 그날 밤부터 씁니다. 핫팩·장갑·넥워머 3종.',
    items: [
      { name: '코멧 포켓형 손난로 핫팩 150g, 30개', tag: '150g × 30개 · 하루 하나씩 한 달', emoji: '🔥', url: 'https://link.coupang.com/a/i9BolNRJSu', cta: '쿠팡에서 보기' },
      { name: '비안 스마트폰 터치 방한 스포츠 장갑', tag: '장갑 낀 채 터치 · 5,000원대', emoji: '🧤', url: 'https://link.coupang.com/a/i9BDkRvJXo', cta: '쿠팡에서 보기' },
      { name: '롤리트리 아동용 페이크 목폴라 넥워머', tag: '4,000원대 · 아동 방한', emoji: '🧣', url: 'https://link.coupang.com/a/i9BzTGk8D6', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    minimumWage: 'https://www.minimumwage.go.kr/',
    hometax: 'https://www.hometax.go.kr/',
    insure: 'https://www.4insure.or.kr/',
    labor: 'https://www.moel.go.kr/'
  },

  share: {
    hashtag: '#알바급여 #주휴수당 #투잡세금'
  }
};
