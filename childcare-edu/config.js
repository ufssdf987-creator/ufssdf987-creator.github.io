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
  version: '1.0.4',
  siteName: '2026 보육료·유아학비·교육비 세액공제 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/childcare-edu/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 보육·학비 결과 아래
      mid2: '',   // 초등 늘봄 결과 아래
      bottom: ''  // 교육비 공제 결과 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '아이 등원·놀이 준비',
    subheading: '실내 놀이터에서 미끄러지지 않는 양말과 아기 로션입니다.',
    items: [
      { name: '아이뿜 아동용 점핑 스포츠 미끄럼방지 양말 5켤레', tag: '5켤레 · 미끄럼방지', emoji: '🧦', url: 'https://link.coupang.com/a/i2uzuDQBr2', cta: '쿠팡에서 보기' },
      { name: '베이스알파에센셜 아동 키즈카페 미끄럼방지 양말 3켤레', tag: '3켤레 · 미끄럼방지', emoji: '🧦', url: 'https://link.coupang.com/a/i2nKp7r7My', cta: '쿠팡에서 보기' },
      { name: '일리윤 세라마이드 아토 로션 무향 508ml', tag: '508ml · 향료 무첨가 · 민감성 테스트', emoji: '🧴', url: 'https://link.coupang.com/a/iUUr7UDy9c', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    bokjiro: 'https://www.bokjiro.go.kr/',
    moe: 'https://www.moe.go.kr/',
    childcare: 'https://central.childcare.go.kr/',
    nts: 'https://www.nts.go.kr/',
    hometax: 'https://www.hometax.go.kr/'
  },

  share: {
    hashtag: '#보육료 #유아학비 #누리과정 #무상교육 #무상보육 #사립유치원 #어린이집 #연장보육 #늘봄학교 #초3방과후이용권 #교육비세액공제 #교육비300만원 #취학전학원비 #연말정산교육비 #육아비용'
  }
};
