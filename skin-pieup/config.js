/*!
 * config.js — 링크·고지 설정 (이 파일만 고치면 됩니다)
 * ------------------------------------------------------------------
 * ref        : 민석 님 파이업 추천 코드. 모든 제품 링크 뒤에 ?ref= 로 붙습니다.
 * productBase: 제품 상세 주소 앞부분.
 * kakaoUrl   : 카카오톡 오픈채팅 주소 (v2.0.0 — 가입 링크 대신 모든 시작 버튼이 여기로 연결).
 * disclosure : 대가성 고지 문구(카드·푸터에 그대로 노출).
 */
window.APP_CONFIG = {
  version: '2.0.0',
  siteName: '파이업 부업 가이드 · 실제 적립 64장',
  siteUrl: 'https://ufssdf987-creator.github.io/skin-pieup/',

  pieup: {
    ref: 'BTETPK9Z',
    origin: 'https://pie-up.com',
    productBase: 'https://pie-up.com/p/',
    kakaoUrl: 'https://open.kakao.com/o/sr7rZGVi',
    disclosure: '이 페이지는 파이업 크리에이터 활동의 일환으로 작성되었으며, 링크를 통한 가입·구매 시 회사 기준에 따라 적립이 제공될 수 있습니다.'
  },

  links: {
    pieup: 'https://pie-up.com/',
    pack: 'https://pie-up.com/pack?ref=BTETPK9Z',
    partner: 'https://pie-up.com/partner/?ref=BTETPK9Z',
    terms: 'https://pie-up.com/legal/partner',
    refund: 'https://pie-up.com/legal/refund',
    brand: 'https://lulubeu.co.kr/',
    hometax: 'https://www.hometax.go.kr/'
  },

  /* 크리에이터 합류 배지 — 숫자·기간만 고치면 상단·가입 버튼 위 배지가 함께 바뀝니다.
     joined: 추천 링크로 가입한 사람 수 / made: 그중 크리에이터 세트까지 간 사람 수 */
  creators: {
    joined: 14,
    made: 4,
    asOf: '12/22'
  },

  share: {
    hashtag: '#룰루뷰 #LULUBEU #파이업 #PIEUP #스킨케어 #부업 #크리에이터'
  }
};
