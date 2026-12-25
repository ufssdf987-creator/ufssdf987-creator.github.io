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
  version: '1.0.12',
  siteName: '2026 의료비 세액공제 계산기',
  siteUrl: 'https://ufssdf987-creator.github.io/medical-tax/',

  adsense: {
    client: 'ca-pub-4355917079579050',
    slots: {
      top: '',    // 상단 가로 배너 (data-ad-slot 값, 10자리)
      mid: '',    // 공제액 결과 아래
      mid2: '',   // 실손 청구 비교 결과 아래
      bottom: ''  // 공제 가능·불가 표 아래
    },
    showPlaceholders: false
  },

  coupang: {
    // 공정위 문구는 카드·푸터에 그대로 노출됩니다. 검증된 파트너스 링크만 넣습니다.
    disclosure: '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    heading: '의료비 공제 챙기고, 위생용품도',
    subheading: '공제 계산 끝나면 마스크·샴푸는 대용량으로, 빨래는 10kg 건조기로.',
    items: [
      { name: '가드데이 황사방역 마스크 새부리형 성인용 KF94 대형 100매', tag: '대형 · 100매입 · 7,500원', emoji: '😷', url: 'https://link.coupang.com/a/jEaGoy8T7I', cta: '쿠팡에서 보기' },
      { name: '케라시스 데일리 두피 케어 샴푸 1.5L × 2개', tag: '1.5L × 2개 · 12,700원', emoji: '🧴', url: 'https://link.coupang.com/a/jEaJEexzTU', cta: '쿠팡에서 보기' },
      { name: 'LG전자 듀얼 인버터 히트펌프 트롬 건조기 10kg RH10WTA', tag: '10kg · 방문설치 · 891,700원', emoji: '🌀', url: 'https://link.coupang.com/a/jEaX9dLvPw', cta: '쿠팡에서 보기' }
    ]
  },

  links: {
    hometax: 'https://www.hometax.go.kr/',
    nts: 'https://www.nts.go.kr/',
    law: 'https://www.law.go.kr/',
    callcenter: 'https://www.call.nts.go.kr/'
  },

  share: {
    hashtag: '#의료비세액공제 #연말정산 #실손보험 #3퍼센트문턱 #난임시술비 #산후조리원 #안경공제 #부부몰아주기 #13월의월급'
  }
};
