/*!
 * config.js — 요리 인분·양념 계량 변환기 (95호 /recipe-scaler/)
 * 계산 규칙·단위 정의는 calc.js 가 단일 출처입니다. 이 파일은 버전·저장 키·프리셋·밀도표·링크만 둡니다.
 *
 * · 재료 밀도표(gPerTbsp = 1큰술(15ml)에 담기는 g)는 농촌진흥청 국립식량과학원
 *   「양념식재료의 무게와 부피 환산표」 실측값과 국내외 표준 계량 자료를 바탕으로 한
 *   일반 가정 표준치입니다. 담는 방식·입자 크기·습도에 따라 ±10% 이상 차이가 날 수 있습니다.
 * · 쿠팡 파트너스 링크는 기존 apps/ 에서 이미 검증된 링크(lptag=AF2135897)만 그대로
 *   재사용했습니다(새 링크를 만들지 않음 · 2026-12-30 링크 3종 lptag=AF2135897·상품ID 확인).
 */
window.RECIPE_CONFIG = {
  version: '1.0.0',
  verifiedAt: '2026-12-30',
  siteUrl: 'https://ufssdf987-creator.github.io/recipe-scaler/',
  storageKey: 'recipeScaler.v1',
  backupApp: 'recipe-scaler',

  limits: {
    baseMin: 1,
    baseMax: 12,
    targetMin: 1,
    targetMax: 20,
    multMin: 0.5,
    multMax: 4,
    maxSaved: 20,
    maxIngredients: 30
  },

  /* 밀도표 optgroup — 20종 */
  ingredientGroups: [
    { id: 'liquid', label: '물·액체' },
    { id: 'paste',  label: '장류' },
    { id: 'powder', label: '가루·곡물' },
    { id: 'oil',    label: '기름·단·기타' }
  ],

  /* 재료별 밀도 — gPerTbsp: 1큰술(15ml)에 담기는 g (표준 계량스푼 기준) */
  ingredients: [
    { id: 'water',       name: '물',           emoji: '💧', group: 'liquid', gPerTbsp: 15.0 },
    { id: 'vinegar',     name: '식초',         emoji: '🧴', group: 'liquid', gPerTbsp: 15.3 },
    { id: 'milk',        name: '우유',         emoji: '🥛', group: 'liquid', gPerTbsp: 15.5 },
    { id: 'ketchup',     name: '케첩',         emoji: '🍅', group: 'liquid', gPerTbsp: 15.2 },
    { id: 'mayo',        name: '마요네즈',      emoji: '🥚', group: 'liquid', gPerTbsp: 13.9 },

    { id: 'soy',         name: '간장',         emoji: '🫙', group: 'paste',  gPerTbsp: 17.7 },
    { id: 'gochujang',   name: '고추장',       emoji: '🌶️', group: 'paste',  gPerTbsp: 19.0 },
    { id: 'doenjang',    name: '된장',         emoji: '🟤', group: 'paste',  gPerTbsp: 18.0 },

    { id: 'sugar',       name: '설탕',         emoji: '🍬', group: 'powder', gPerTbsp: 12.5 },
    { id: 'flower_salt', name: '소금(꽃소금)',  emoji: '🧂', group: 'powder', gPerTbsp: 11.3 },
    { id: 'fine_salt',   name: '소금(고운소금)', emoji: '🧂', group: 'powder', gPerTbsp: 18.0 },
    { id: 'flour',       name: '밀가루',       emoji: '🌾', group: 'powder', gPerTbsp: 8.3 },
    { id: 'rice',        name: '쌀',           emoji: '🍚', group: 'powder', gPerTbsp: 12.7 },
    { id: 'garlic',      name: '다진 마늘',     emoji: '🧄', group: 'powder', gPerTbsp: 11.3 },
    { id: 'chili_powder', name: '고춧가루',    emoji: '🌶️', group: 'powder', gPerTbsp: 7.4 },
    { id: 'pepper',      name: '후춧가루',      emoji: '⚫', group: 'powder', gPerTbsp: 8.6 },

    { id: 'sesame_oil',  name: '참기름',       emoji: '🛢️', group: 'oil',    gPerTbsp: 14.1 },
    { id: 'cooking_oil', name: '식용유',       emoji: '🛢️', group: 'oil',    gPerTbsp: 13.8 },
    { id: 'butter',      name: '버터',         emoji: '🧈', group: 'oil',    gPerTbsp: 14.4 },
    { id: 'honey',       name: '꿀',           emoji: '🍯', group: 'oil',    gPerTbsp: 21.3 }
  ],

  /* 원클릭 한국 가정식 프리셋 5종 — 모두 2인분 기준 */
  recipes: [
    {
      id: 'kimchi-stew', name: '김치찌개', emoji: '🍲', baseServings: 2,
      desc: '잘 익은 김치와 돼지고기로 끓이는 기본 김치찌개',
      ingredients: [
        { name: '김치', amount: 300, unit: 'g' },
        { name: '돼지고기(목살)', amount: 200, unit: 'g' },
        { name: '두부', amount: 0.5, unit: 'block' },
        { name: '대파', amount: 1, unit: 'stalk' },
        { name: '양파', amount: 0.5, unit: 'ea' },
        { name: '물', amount: 500, unit: 'ml' },
        { name: '고춧가루', amount: 1, unit: 'tbsp' },
        { name: '간장', amount: 0.5, unit: 'tbsp' },
        { name: '다진 마늘', amount: 0.5, unit: 'tbsp' },
        { name: '참기름', amount: 1, unit: 'tsp' }
      ]
    },
    {
      id: 'jeyuk', name: '제육볶음', emoji: '🥘', baseServings: 2,
      desc: '고추장 양념으로 매콤달콤한 돼지고기 볶음',
      ingredients: [
        { name: '돼지고기(앞다리)', amount: 400, unit: 'g' },
        { name: '양파', amount: 0.5, unit: 'ea' },
        { name: '대파', amount: 1, unit: 'stalk' },
        { name: '고추장', amount: 2, unit: 'tbsp' },
        { name: '고춧가루', amount: 1, unit: 'tbsp' },
        { name: '간장', amount: 1, unit: 'tbsp' },
        { name: '설탕', amount: 1, unit: 'tbsp' },
        { name: '다진 마늘', amount: 1, unit: 'tbsp' },
        { name: '참기름', amount: 1, unit: 'tbsp' },
        { name: '후춧가루', amount: 0.5, unit: 'tsp' }
      ]
    },
    {
      id: 'gyeran-mari', name: '계란말이', emoji: '🍳', baseServings: 2,
      desc: '우유를 넣어 부드러운 기본 계란말이',
      ingredients: [
        { name: '계란', amount: 4, unit: 'ea' },
        { name: '우유', amount: 2, unit: 'tbsp' },
        { name: '소금(고운소금)', amount: 0.5, unit: 'tsp' },
        { name: '설탕', amount: 0.5, unit: 'tsp' },
        { name: '대파', amount: 0.5, unit: 'stalk' },
        { name: '당근', amount: 30, unit: 'g' },
        { name: '식용유', amount: 1, unit: 'tbsp' }
      ]
    },
    {
      id: 'tteokbokki', name: '떡볶이', emoji: '🌶️', baseServings: 2,
      desc: '고추장·설탕 비율로 매콤달콤한 국물 떡볶이',
      ingredients: [
        { name: '떡볶이 떡', amount: 400, unit: 'g' },
        { name: '어묵', amount: 200, unit: 'g' },
        { name: '양배추', amount: 150, unit: 'g' },
        { name: '대파', amount: 1, unit: 'stalk' },
        { name: '물', amount: 600, unit: 'ml' },
        { name: '고추장', amount: 2, unit: 'tbsp' },
        { name: '고춧가루', amount: 1, unit: 'tbsp' },
        { name: '설탕', amount: 2, unit: 'tbsp' },
        { name: '간장', amount: 1, unit: 'tbsp' },
        { name: '다진 마늘', amount: 1, unit: 'tbsp' },
        { name: '물엿', amount: 2, unit: 'tbsp' }
      ]
    },
    {
      id: 'doenjang-stew', name: '된장찌개', emoji: '🫕', baseServings: 2,
      desc: '된장 2큰술로 구수하게 끓이는 집 된장찌개',
      ingredients: [
        { name: '된장', amount: 2, unit: 'tbsp' },
        { name: '두부', amount: 0.5, unit: 'block' },
        { name: '애호박', amount: 0.5, unit: 'ea' },
        { name: '양파', amount: 0.5, unit: 'ea' },
        { name: '감자', amount: 1, unit: 'ea' },
        { name: '청양고추', amount: 1, unit: 'ea' },
        { name: '대파', amount: 1, unit: 'stalk' },
        { name: '다진 마늘', amount: 1, unit: 'tbsp' },
        { name: '고춧가루', amount: 1, unit: 'tsp' },
        { name: '물', amount: 600, unit: 'ml' }
      ]
    }
  ],

  /* 변환기 빠른 예시 칩 (재료 id + 숫자 + 단위) */
  convertExamples: [
    { label: '간장 1큰술', ing: 'soy', amount: 1, unit: 'tbsp' },
    { label: '설탕 1종이컵', ing: 'sugar', amount: 1, unit: 'papercup' },
    { label: '밀가루 1계량컵', ing: 'flour', amount: 1, unit: 'cup' },
    { label: '쌀 1종이컵', ing: 'rice', amount: 1, unit: 'papercup' },
    { label: '꿀 1큰술', ing: 'honey', amount: 1, unit: 'tbsp' },
    { label: '버터 100g', ing: 'butter', amount: 100, unit: 'g' }
  ],

  /* 오븐 자주 쓰는 온도(°C) — °F 표는 calc 가 계산 */
  ovenGuideC: [150, 160, 170, 180, 190, 200, 210, 220],

  /* 쿠팡 파트너스 추천 카드 — 전부 기존 검증 링크 재사용 (계량·조리 주방) */
  coupang: {
    disclosure: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.',
    note: '가격·재고는 쿠팡에서 확인하세요.',
    items: [
      {
        name: '코멧 종이컵 185ml 1,000개입',
        tag: '185ml · 1,000개입 · 9,990원 · 종이컵 계량',
        emoji: '🥤',
        url: 'https://link.coupang.com/a/jEaPaUFBwy',
        cta: '쿠팡에서 보기'
      },
      {
        name: '쿠첸 그레인 풀스테인리스 듀얼프레셔 IH 전기압력밥솥 6인용',
        tag: '6인용 · 로켓배송 · 311,550원 · 주방 조리',
        emoji: '🍲',
        url: 'https://link.coupang.com/a/jEa8rqK8jI',
        cta: '쿠팡에서 보기'
      },
      {
        name: '곰곰 2026년산 햅쌀 소중한 우리쌀 상등급 10kg',
        tag: '10kg · 34,990원 · 쌀 1컵 계량',
        emoji: '🍚',
        url: 'https://link.coupang.com/a/jEaySidzlk',
        cta: '쿠팡에서 보기'
      }
    ]
  },

  links: {
    hub: '../',
    grocery: '../grocery-fridge/',
    unitPrice: '../unit-price-calc/',
    calorie: '../calorie-bmr/',
    privacy: 'privacy.html'
  }
};
