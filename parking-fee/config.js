/*!
 * config.js — 공항 주차요금 계산기 & 장기주차 vs 택시·버스 비교 (112호 /parking-fee/) 메타데이터
 * 주차장 요금표·24시간 구간 계산·감면 규칙은 calc.js 가 단일 출처입니다. 이 파일은 버전·링크·제휴 카드만 둡니다.
 *
 * 쿠팡 파트너스 링크 3개는 lptag(AF2135897)가 붙는 공식 딥링크(AFFSDP) 형식입니다.
 *  - 2027-01-01 14:37 KST curl 확인: HTTP 302 → www.coupang.com/vp/products/<pageKey>?…&lptag=AF2135897
 *      · 9773929552  굿이어 올인원 자동차 점프스타터 (휴대용 타이어 공기주입기 · 전용파우치 · 보조배터리 · LED조명)
 *                     — 2026-12-31 /picks/ 실매출 보강분(12월 실제 구매 건)에서 검증된 pageKey 재사용
 *      · 8409565251  프리라벨 무선 차량용 진공 청소기 에어건
 *                     — 2026-12-30 /car-fuel/ 검증 링크(link.coupang.com/a/jUbVUoh7Tg → pageKey 8409565251)를 AFFSDP 형식으로 재확인
 *      · 9604680704  모리보 5in1 여행용 압축 파우치
 *                     — 2026-12-31 /size-converter/ 검증 pageKey 재사용
 *  - 상품명은 쿠팡 표시명 기준이며, 앱에는 가격을 쓰지 않고
 *    "가격·재고는 쿠팡에서 확인" 문구를 함께 표시합니다.
 */
window.PARKING_FEE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2027-01-01',
  siteUrl: 'https://ufssdf987-creator.github.io/parking-fee/',
  storageKey: 'parkingFee.v1',
  backupApp: 'parking-fee',

  /* 감면 선택 — 인천국제공항·김포공항 모두 중복 감면 불가, 가장 유리한 1개만 적용 */
  discounts: [
    { key: 'none', label: '해당 없음 (감면 없음)', rate: 0 },
    { key: 'compact', label: '경차 (50%)', rate: 50 },
    { key: 'eco12', label: '저공해 자동차 1·2종 (50%)', rate: 50 },
    { key: 'eco3', label: '저공해 자동차 3종 (20%)', rate: 20 },
    { key: 'multi', label: '다자녀 가구 (50%)', rate: 50 },
    { key: 'merit', label: '장애인·국가유공자 등 (50%)', rate: 50 }
  ],

  /* 쿠팡 파트너스 추천 카드 — 공식 딥링크(lptag=AF2135897), 2027-01-01 302 확인 */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요. 장기주차 전 차량 점검에 쓰는 점프스타터·차량용 청소기, 여행 짐을 줄이는 압축 파우치입니다.',
    items: [
      {
        name: '굿이어 올인원 자동차 점프스타터 (휴대용 타이어 공기주입기 · 전용파우치 · 보조배터리 · LED조명)',
        tag: '장기주차 후 방전 대비 · 타이어 공기주입기까지 하나로',
        emoji: '🔋',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9773929552',
        cta: '쿠팡에서 보기'
      },
      {
        name: '프리라벨 무선 차량용 진공 청소기 에어건',
        tag: '출발 전 차 안 먼지·짐 정리하는 무선 청소기',
        emoji: '🧹',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=8409565251',
        cta: '쿠팡에서 보기'
      },
      {
        name: '모리보 5in1 여행용 압축 파우치',
        tag: '캐리어 짐을 줄이는 분리수납 여행용 압축 파우치',
        emoji: '🧳',
        url: 'https://link.coupang.com/re/AFFSDP?lptag=AF2135897&pageKey=9604680704',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    carFuel: '../car-fuel/',
    travelBudget: '../travel-budget/',
    packChecklist: '../pack-checklist/',
    privacy: 'privacy.html'
  }
};
