/*!
 * config.js — 수익화·링크 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * 1) AdSense: 광고 단위(슬롯) ID를 slots 에 넣으면 광고가 자동으로 붙습니다.
 *    승인 전에는 showPlaceholders: false 로 두면 광고 자리도 보이지 않습니다.
 * 2) 제휴 카드: items 배열의 url 에 검증된 파트너스 링크를 넣으면 카드가 나타납니다.
 *    url 이 비어 있는 항목은 화면에 나오지 않고, 항목이 하나도 없으면 섹션 자체가 숨겨집니다.
 * 3) siteUrl 은 공유 문구에 쓰는 실제 배포 주소입니다.
 */
window.APP_CONFIG = {
  version: '1.0.5',
  siteName: '기초대사량·탄단지 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/calorie-bmr/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 기초대사량 결과 아래
      mid2: '',   // 탄단지 결과 아래
      bottom: ''  // 목표 기간 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '먹는 양부터 재보면 계산이 맞습니다',
    subheading: '기초대사량·탄단지 계산 후 쌀·생수로 식단을 채우고, 갓 지은 밥은 IH 전기밥솥으로.',
    items: [
      { name: '곰곰 2026년산 햅쌀 소중한 우리쌀 상등급 10kg', tag: '10kg · 34,990원', emoji: '🍚', url: 'https://link.coupang.com/a/jEaySidzlk', cta: '쿠팡에서 보기' },
      { name: '평창수 무라벨 생수 2L × 30개', tag: '2L × 30개 · 20,210원', emoji: '💧', url: 'https://link.coupang.com/a/jEawTkIRum', cta: '쿠팡에서 보기' },
      { name: '쿠첸 그레인 풀스테인리스 듀얼프레셔 IH 전기압력밥솥 6인용', tag: '6인용 · 로켓배송 · 311,550원', emoji: '🍲', url: 'https://link.coupang.com/a/jEa8rqK8jI', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    mohw: 'https://www.mohw.go.kr/',
    kns: 'https://www.kns.or.kr/',
    kdca: 'https://health.kdca.go.kr/'
  },

  share: {
    hashtag: '#기초대사량 #BMR #TDEE #탄단지 #다이어트칼로리'
  }
};
