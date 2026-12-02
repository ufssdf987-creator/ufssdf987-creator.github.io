/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: true 로 두면 광고 자리(회색 박스)가 보입니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 쿠팡파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 카드 영역만 숨깁니다
 *    (현장 장비 체크리스트 안내는 그대로 남습니다). 검증되지 않은 링크는 절대 넣지 마세요.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.4',
  siteName: 'KEC 전기 현장 실무 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/kec-field-pro/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 배너 (data-ad-slot 값)
      mid: '',    // 결과 위
      bottom: ''  // 기준표 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '현장 필수 장비 — 절연장갑·작업등',
    subheading: '시공 전후로 바로 쓰는 KEC 현장 실무템입니다.',
    items: [
      { name: '퓨리트 엔지니어장갑 400V 절연 방수 방유', tag: '400V 절연 · 감전 방지', emoji: '🧰', url: 'https://link.coupang.com/a/i9BFmLt34C', cta: '쿠팡에서 보기' },
      { name: '홈플래닛 40구 LED 충전식 다용도 작업등', tag: '충전식 40구 · 야간 작업', emoji: '🔦', url: 'https://link.coupang.com/a/i9BG5KX216', cta: '쿠팡에서 보기' },
      { name: '코멧 포켓형 손난로 핫팩 150g, 30개', tag: '150g × 30개 · 하루 하나씩 한 달', emoji: '🔥', url: 'https://link.coupang.com/a/i9BolNRJSu', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    law: 'https://www.law.go.kr/LSW/admRulInfoP.do?admRulSeq=2100000270772',
    kea: 'https://kec.kea.kr/'
  },

  share: {
    hashtag: '#전압강하 #전선굵기 #차단기용량 #KEC'
  }
};
