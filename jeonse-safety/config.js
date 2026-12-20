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
  siteName: '전세보증보험·전세가율 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/jeonse-safety/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 진단 결과 아래
      mid2: '',   // 전세가율 결과 아래
      bottom: ''  // 하단
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '이사 전 집 상태 점검, 그다음 살림',
    subheading: '보증보험 확인 끝나면 키친타월·고무장갑 채우고, 세탁기는 16kg 그랑데로.',
    items: [
      { name: '코멧 깨끗한 천연펄프 2겹 키친타월 150매 × 8롤', tag: '150매 × 8롤 · 6,870원', emoji: '🧻', url: 'https://link.coupang.com/a/jEaNawmcDY', cta: '쿠팡에서 보기' },
      { name: '코멧 키친 고무장갑 그레이 중(M) 5세트', tag: '중(M) · 5세트 · 7,990원', emoji: '🧤', url: 'https://link.coupang.com/a/jEaLzZm7vo', cta: '쿠팡에서 보기' },
      { name: '삼성전자 그랑데 통버블 세탁기 16kg WA16CG6441BY', tag: '16kg · 방문설치 · 469,250원', emoji: '🧺', url: 'https://link.coupang.com/a/jEaWsFT6WW', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    hug: 'https://www.khug.or.kr/',
    hf: 'https://www.hf.go.kr/',
    sgi: 'https://www.sgic.co.kr/',
    iros: 'https://www.iros.go.kr/',
    eum: 'https://www.eum.go.kr/',
    realty: 'https://www.realtyprice.kr/'
  },

  share: {
    hashtag: '#전세보증보험 #전세가율 #깡통전세'
  }
};
