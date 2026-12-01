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
  version: '1.0.1',
  siteName: '임신 주수·출산 혜택 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/baby-due-date/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 주수 입력 위
      mid: '',    // 주수 결과 아래
      mid2: '',   // 출산 혜택 아래
      bottom: ''  // 준비·신청 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '출산 전에 미리 챙기는 것',
    subheading: '아기 로션과 외출 준비물, 미리 사 두면 마음이 놓이는 물건이에요.',
    items: [
      { name: '일리윤 세라마이드 아토 로션 무향 508ml', tag: '508ml · 향료 무첨가 · 민감성 테스트', emoji: '🧴', url: 'https://link.coupang.com/a/iUUr7UDy9c', cta: '쿠팡에서 보기' },
      { name: '누다 어린이 휴대용 아기변기 + 리필클린백 25매 세트', tag: '휴대용 · 리필 25매 · 파우치', emoji: '🚽', url: 'https://link.coupang.com/a/iJZwolQUk8', cta: '쿠팡에서 보기' },
      { name: '베이스알파에센셜 아동 키즈카페 미끄럼방지 양말 3켤레', tag: '3켤레 · 미끄럼방지', emoji: '🧦', url: 'https://link.coupang.com/a/i2nKp7r7My', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    bokjiro: 'https://www.bokjiro.go.kr/',
    gov24: 'https://www.gov.kr/',
    nhis: 'https://www.nhis.or.kr/',
    mohw: 'https://www.mohw.go.kr/'
  },

  share: {
    hashtag: '#임신주수 #출산지원금'
  }
};
