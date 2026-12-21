/*!
 * app.js — 룰루뷰 루틴 빌더 · 파이업 시뮬레이터 · 체크리스트
 * 데이터 기준일: 2026-11-27 (파이업 공식몰 판매 페이지, 운영 원칙·크리에이터 안내)
 */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var PIE = CFG.pieup || {};
  var REF = PIE.ref || 'BTETPK9Z';
  var PRODUCT_BASE = PIE.productBase || 'https://pie-up.com/p/';
  var SIGNUP = PIE.signupUrl || 'https://pie-up.com/signup?ref=BTETPK9Z';

  function link(slug) {
    return PRODUCT_BASE + slug + '?ref=' + REF;
  }
  function won(n) {
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  /* GA4 이벤트 — 배포 빌드(deploy/build_site.py)가 넣는 gtag 설정을 그대로 쓰고,
     여기서는 이벤트만 보냅니다. gtag 가 없으면(로컬 미리보기·차단) 조용히 건너뜁니다. */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* 측정 실패는 화면 동작에 영향 없음 */ }
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ── 제품 데이터 (2026-11-27 확인) ───────────────────────────────── */
  var PRODUCTS = [
    {
      key: 'cleanser', slug: 'deep-cleanser', name: '엔케이 액티브 딥 클렌저', size: '',
      price: 52000, step: '세안',
      line: '개운하게 씻고도 당기지 않는 마무리',
      feats: ['세안·노폐물 세정', '딥 클렌저'], caution: ''
    },
    {
      key: 'toner', slug: 'infugen-bangah-toner', name: '인퓨젠 방아 티 퀵 카밍 토너', size: '150ml',
      price: 32000, step: '토너',
      line: '방아잎 추출물, 쫀쫀한 제형에 쿨링감',
      feats: ['방아풀잎·줄기 추출물', '끈적임 적음', '은은한 풀향'], caution: '향에 예민하면 소량부터'
    },
    {
      key: 'booster', slug: 'nkcell-booster', name: '엔케이셀 엑티브 부스터', size: '100ml',
      price: 52000, step: '부스터',
      line: '세안 직후 수분을 먼저 채우는 1단계',
      feats: ['수분 부스터', '산뜻한 흡수', '구매평 4.58'], caution: ''
    },
    {
      key: 'serum', slug: 'nkcell-serum', name: '엔케이셀 스킨 트렌스포밍 세럼', size: '50ml',
      price: 68000, step: '세럼',
      line: '부드럽게 밀착되는 탄력 세럼',
      feats: ['끈적임 적은 발림', '보습·탄력 라인', '구매평 4.77'], caution: ''
    },
    {
      key: 'cream', slug: 'nkcell-reborn-cream', name: '엔케이셀 리본 크림', size: '50ml',
      price: 100000, step: '크림',
      line: '시어버터·식물성 오일의 고영양 크림',
      feats: ['미백·주름개선 2중 기능성', '구매평 214개·4.83', '효능 표시는 제품 고시 기준'], caution: '지성은 소량'
    },
    {
      key: 'melaAmpoule', slug: 'mela-ampoule', name: '엔케이셀 멜라클리닉 앰플', size: '15ml',
      price: 58000, step: '앰플',
      line: '잡티 고민 부위에 얹는 미백 기능성 앰플',
      feats: ['미백 기능성', '트라넥사믹애씨드·글루타티온·비사보롤'], caution: '고민 부위에만 소량'
    },
    {
      key: 'melaCream', slug: 'mela-cream', name: '엔케이셀 멜라클리닉 크림', size: '',
      price: 53000, step: '크림',
      line: '촉촉하게 마무리하는 미백 보습 크림',
      feats: ['미백 기능성', '보습 마무리'], caution: ''
    },
    {
      key: 'mist', slug: 'triple-active-mist', name: '엔케이셀 트리플 액티브 미스트', size: '',
      price: 50000, step: '미스트',
      line: '콜라겐 오일이 보습막을 만드는 미스트',
      feats: ['보습막', '오후 덧뿌리기', '구매평 4.9'], caution: ''
    },
    {
      key: 'bubble', slug: 'bubble-shot-ampoule', name: '룰루뷰 딥포어 버블샷 스피큘 앰플', size: '',
      price: 42000, step: '모공 앰플',
      line: '미세 버블이 올라오는 스피큘 앰플',
      feats: ['스피큘·미세 버블', '아줄렌·판테놀 등 진정 성분 병행'], caution: '처음엔 따끔할 수 있어 주 2회부터'
    },
    {
      key: 'sun', slug: 'uv-tone-up-sun', name: '엔케이 유브이 엑티브 톤업 선크림', size: '',
      price: 52000, step: '선케어',
      line: '미백·주름개선·자외선차단 3중 기능성',
      feats: ['가벼운 로션 타입', '톤업', '백탁 적다는 후기 다수'], caution: ''
    },
    {
      key: 'peeling', slug: 'peeling-gel', name: '엔케이셀 엑티브 케어 필링젤', size: '120ml',
      price: 48000, step: '각질',
      line: '고마쥬 타입 필링 젤',
      feats: ['120ml', '출시 예정 표시'], caution: '판매 페이지에서 재확인', soon: true
    },
    {
      key: 'mask', slug: 'bio-3step-mask-pack', name: '룰루뷰 바이오 3스텝 마스크팩', size: '8매입',
      price: 30000, step: '마스크팩',
      line: '클렌징·마스크팩·앰플 3단계를 한 장에',
      feats: ['8매입', 'STEP 1·2·3 구성', '출시 예정 표시'], caution: '판매 페이지에서 재확인', soon: true
    },
    {
      key: 'kit', slug: 'nkcell-kit', name: '룰루뷰 엑티브 엔케이셀 키트', size: '부스터+세럼+리본 크림',
      price: 220000, step: '세트',
      line: '부스터·세럼·리본 크림 3종 구성',
      feats: ['3종 세트', '구매평 63개·4.92', '낱개 합계와 같은 가격'], caution: ''
    },
    {
      key: 'cooldown', slug: 'infugen-cooldown-5', name: '인퓨젠 쿨다운 케어 5종', size: '5종 6점',
      price: 184000, step: '세트',
      line: '필링젤·마스크팩·토너·크림·바디 미스트 구성',
      feats: ['출시기념 마스크팩 1세트 추가', '100세트 한정', '11/27 일괄 발송'], caution: ''
    }
  ];

  var BY_KEY = {};
  PRODUCTS.forEach(function (p) { BY_KEY[p.key] = p; });

  var TYPE_LABEL = { dry: '건성', combo: '수부지', oily: '지성', normal: '중성·모름' };
  var CONCERN_LABEL = {
    dry: '속당김·건조', sensitive: '민감·장벽', pore: '피지·모공',
    tone: '칙칙함·잡티', firm: '탄력·주름', texture: '각질·결'
  };
  var DEPTH_LABEL = { mini: '미니멀 3단계', basic: '기본 4~5단계', focus: '집중 5~6단계' };

  var state = {
    type: 'dry',
    concerns: { dry: true },
    depth: 'mini'
  };

  /* ── 루틴 계산 ──────────────────────────────────────────────────── */
  function buildRoutine() {
    var t = state.type, c = state.concerns, d = state.depth;
    var oily = t === 'oily', combo = t === 'combo';
    var dry = !!c.dry, sens = !!c.sensitive, pore = !!c.pore;
    var tone = !!c.tone, firm = !!c.firm, tex = !!c.texture;
    var items = [];

    function add(key, why) {
      if (!items.some(function (i) { return i.key === key; })) items.push({ key: key, why: why });
    }

    add('cleanser', oily
      ? '피지가 많은 날은 세안을 짧게, 미지근한 물로. 두 번 씻기보다 한 번을 꼼꼼히.'
      : sens
        ? '미지근한 물로 30초 안에, 문지르지 않고 눌러 씻습니다.'
        : '세안 후 3분 안에 다음 단계로 넘어가는 것이 이 루틴의 핵심입니다.');

    if (d !== 'mini' || sens || pore) {
      add('toner', sens
        ? '열감이 올라온 날은 냉장 보관 후 화장솜에 적셔 얇게 얹습니다.'
        : pore
          ? '모공 고민이면 첫 단계에서 쿨링으로 온도를 낮추는 편이 좋습니다.'
          : '결을 정돈해 다음 단계 흡수를 돕습니다.');
    }

    add('booster', '세안 직후 수분을 먼저 채우는 단계. 손바닥으로 눌러 흡수시킵니다.');

    if (tone) {
      add('melaAmpoule', '잡티·칙칙함이 고민이면 고민 부위에 소량만. 얼굴 전체에는 세럼을 먼저 봅니다.');
      if (d !== 'mini' && (firm || dry || !pore)) {
        add('serum', '앰플 위에 세럼을 얇게 한 겹 더해 보습을 잠급니다.');
      }
    } else if (pore && d === 'focus') {
      add('bubble', '모공·결 고민에는 주 2회부터. 처음 며칠은 따끔할 수 있어 짧게 바릅니다.');
      add('serum', '스피큘을 쓴 다음 날은 세럼과 크림만 얹어 쉽니다.');
    } else {
      add('serum', firm
        ? '탄력 고민이면 세럼 단계를 가장 정성껏. 두 번에 나눠 바릅니다.'
        : '부드럽게 밀착되는 단계. 두 번 발라도 부담이 적습니다.');
    }

    if (tone && (oily || combo)) {
      add('melaCream', '톤 케어를 크림까지 이어 가는 조합. 지성·수부지는 소량만.');
    } else if (oily && !dry && !sens) {
      add('mist', '지성은 크림이 부담스러울 수 있어 미스트로 가볍게 마무리합니다.');
    } else {
      add('cream', dry
        ? '속당김이 심하면 크림을 가장 두껍게. 이 단계가 루틴의 중심입니다.'
        : sens
          ? '장벽이 고민이면 크림 단계를 거르지 마세요.'
          : '유수분 밸런스를 잠그는 마무리.');
    }

    add('sun', '아침 마지막 단계. 외출 15분 전, 손가락 두 마디 정도.');

    var plus = [];
    function addPlus(key, why) {
      if (items.some(function (i) { return i.key === key; })) return;
      if (plus.some(function (i) { return i.key === key; })) return;
      plus.push({ key: key, why: why });
    }
    if (pore) addPlus('bubble', '주 2회, 저녁에만. 다음 날은 세럼·크림으로 쉽니다.');
    if (tex) addPlus('peeling', '주 1회, 물기 없는 얼굴에 고마쥬 타입으로.');
    if (dry || sens) addPlus('mask', '주 1~2회, 건조한 날 집중 케어로.');
    if (d === 'focus') addPlus('mist', '오후에 건조해지면 덧뿌리기.');
    if (!plus.length) addPlus('mask', '주 1회 정도, 여유 있는 날.');

    return { items: items, plus: plus };
  }

  function sumPrice(list) {
    return list.reduce(function (s, i) { return s + (BY_KEY[i.key] ? BY_KEY[i.key].price : 0); }, 0);
  }
  function productCard(p, why, place) {
    var badge = p.soon ? '<span class="badge badge--soon">출시 예정</span>' : '';
    return '' +
      '<li class="pcard">' +
        '<div class="pcard__top">' +
          '<span class="pcard__step">' + p.step + '</span>' +
          '<span class="pcard__name">' + p.name + (p.size ? ' <em>' + p.size + '</em>' : '') + '</span>' +
          badge +
        '</div>' +
        (why ? '<p class="pcard__why">' + why + '</p>' : '') +
        '<p class="pcard__line">' + p.line + '</p>' +
        '<div class="pcard__foot">' +
          '<span class="pcard__price"><b>' + won(p.price) + '</b></span>' +
          '<a class="pcard__link" href="' + link(p.slug) + '" target="_blank" rel="sponsored noopener noreferrer" data-ga-cta data-ga-kind="product" data-ga-pos="' + (place || 'catalog') + '" data-ga-name="' + p.key + '">제품 보기<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="13" height="13"><path d="M7 17 17 7M9 7h8v8"/></svg></a>' +
        '</div>' +
      '</li>';
  }

  function renderRoutine() {
    var r = buildRoutine();
    var mainTotal = sumPrice(r.items);

    var labels = [TYPE_LABEL[state.type]];
    var picked = Object.keys(state.concerns).filter(function (k) { return state.concerns[k]; });
    picked.forEach(function (k) { if (k !== 'dry' || state.type !== 'dry') labels.push(CONCERN_LABEL[k]); });
    $('#resultTitle').textContent = labels.join(' · ') + ' 기준';
    $('#mainTotal').textContent = won(mainTotal);

    var html = '';
    r.items.forEach(function (it, idx) {
      var p = BY_KEY[it.key];
      if (!p) return;
      html += '<li class="step-item">' +
        '<span class="step-item__no">' + (idx + 1) + '</span>' +
        '<div class="step-item__body">' + productCard(p, it.why, 'routine') + '</div>' +
      '</li>';
    });
    $('#routineList').innerHTML = html;

    // 세트 비교
    var hasBase = r.items.some(function (i) { return i.key === 'booster'; }) &&
      r.items.some(function (i) { return i.key === 'serum'; }) &&
      r.items.some(function (i) { return i.key === 'cream'; });
    var baseSum = hasBase ? BY_KEY.booster.price + BY_KEY.serum.price + BY_KEY.cream.price : 0;
    var kitPrice = BY_KEY.kit.price;
    var kitLine;
    if (hasBase) {
      if (baseSum === kitPrice) {
        kitLine = '부스터·세럼·리본 크림 낱개 합계 <b>' + won(baseSum) + '</b> = 키트 <b>' + won(kitPrice) + '</b>. <b>가격은 같습니다.</b> 선물 포장이 필요할 때만 키트를 고르세요.';
      } else if (baseSum > kitPrice) {
        kitLine = '같은 3종을 낱개로 담으면 <b>' + won(baseSum) + '</b>, 키트는 <b>' + won(kitPrice) + '</b>. 키트가 <b>' + won(baseSum - kitPrice) + ' 저렴</b>합니다.';
      } else {
        kitLine = '같은 3종 낱개 합계 <b>' + won(baseSum) + '</b>, 키트 <b>' + won(kitPrice) + '</b>. 이 조합은 <b>낱개가 ' + won(kitPrice - baseSum) + ' 저렴</b>합니다.';
      }
    } else {
      kitLine = '이 조합에는 3종이 다 들어 있지 않습니다. 부스터·세럼·리본 크림을 모두 쓸 계획이면 키트(' + won(kitPrice) + ')와 낱개 합계를 비교해 보세요.';
    }
    $('#compareBox').innerHTML =
      '<div class="compare__card">' +
        '<h3>세트 vs 낱개</h3><p>' + kitLine + '</p>' +
      '</div>' +
      '<div class="compare__card">' +
        '<h3>배송·결제</h3><p>낱개로 담아도 합계가 5만 원을 넘으면 <b>배송비 무료</b>입니다(미만이면 3,500원). 한 번에 담는 편이 낫습니다.</p>' +
      '</div>';

    // 플러스 케어
    var plusTotal = sumPrice(r.plus);
    $('#plusBox').hidden = r.plus.length === 0;
    if (r.plus.length) {
      var ph = '';
      r.plus.forEach(function (it) {
        var p = BY_KEY[it.key];
        if (!p) return;
        ph += productCard(p, it.why, 'plus');
      });
      $('#plusList').innerHTML = ph + '<li class="plus__total">플러스 케어 합계 <b>' + won(plusTotal) + '</b></li>';
    }
  }

  /* ── 카탈로그 ───────────────────────────────────────────────────── */
  function renderCatalog() {
    var html = '';
    PRODUCTS.forEach(function (p) {
      html += productCard(p, '', 'catalog');
    });
    $('#catalogGrid').innerHTML = html;
  }

  /* ── 등급표 ─────────────────────────────────────────────────────── */
  var GRADES = [
    { name: '베이직 장려금', need: 0, pools: 1 },
    { name: '스타터 보너스', need: 3, pools: 2 },
    { name: '아마추어 보너스', need: 10, pools: 3 },
    { name: '라이징 보너스', need: 30, pools: 4 },
    { name: '세미 프로 보너스', need: 50, pools: 5 },
    { name: '프로 보너스', need: 100, pools: 6 },
    { name: '세미마스터즈 보너스', need: 250, pools: 7 },
    { name: '마스터즈 보너스', need: 500, pools: 8 },
    { name: '프로마스터즈 보너스', need: 1000, pools: 9 },
    { name: '프레지덴셜 보너스', need: 5000, pools: 10 },
    { name: '퀸 보너스', need: 10000, pools: 11 }
  ];

  function renderGrades() {
    $('#gradeBody').innerHTML = GRADES.map(function (g) {
      return '<tr><th scope="row">' + g.name + '</th><td data-label="필요 소개">' +
        (g.need === 0 ? '신청 즉시' : g.need.toLocaleString('ko-KR') + '세트') +
        '</td><td data-label="받는 풀">' + g.pools + '개 등급 풀</td></tr>';
    }).join('');
  }

  /* ── 체크리스트 ─────────────────────────────────────────────────── */
  var CHECKS = [
    '이메일 계정 하나를 새로 쓸 수 있다 (전화번호·일반 아이디 가입 불가)',
    '크리에이터 세트 365,000원을 1회 결제할 수 있다',
    '제품 후기를 올릴 채널이 하나 있다 (블로그·인스타·스레드 등)',
    '하루 20~30분씩 쓸 수 있다 (7일 사이클 확인 포함)',
    '출금받을 본인 명의 계좌가 있다',
    '수익 보장·투자·라인 같은 표현을 쓰지 않기로 했다',
    '개봉하면 단순 변심 환불이 제한된다는 점을 확인했다',
    '다음 해 5월 종합소득세 신고 일정을 캘린더에 넣었다'
  ];
  var CHECK_KEY = 'skin.checks';

  function loadChecks() {
    try {
      var raw = localStorage.getItem(CHECK_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveChecks(arr) {
    try { localStorage.setItem(CHECK_KEY, JSON.stringify(arr)); } catch (e) { /* 저장 불가 시 무시 */ }
  }

  function renderChecks() {
    var saved = loadChecks();
    $('#checkList').innerHTML = CHECKS.map(function (text, i) {
      var on = !!saved[i];
      return '<label class="check__item' + (on ? ' is-on' : '') + '">' +
        '<input type="checkbox" data-idx="' + i + '"' + (on ? ' checked' : '') + '>' +
        '<span class="check__box" aria-hidden="true"></span>' +
        '<span class="check__text">' + text + '</span>' +
      '</label>';
    }).join('');
    updateCheckCount();
  }

  function updateCheckCount() {
    var n = $$('#checkList input:checked').length;
    $('#checkCount').textContent = n;
    $$('#checkList .check__item').forEach(function (el) {
      var input = $('input', el);
      el.classList.toggle('is-on', !!(input && input.checked));
    });
  }

  /* ── FAQ ────────────────────────────────────────────────────────── */
  var FAQ = [
    ['무료 가입만 하면 장려금이 나오나요?',
      '아닙니다. 무료 가입은 이메일·비밀번호 3칸으로 끝나는 1단계이고, 적립은 세트 365,000원 결제 후 크리에이터 신청·승인이 완료된 날부터 시작됩니다. 가입만 한 계정은 0원입니다.'],
    ['크리에이터 세트 365,000원은 가입비인가요?',
      '아닙니다. 피부 고민별 8종 중 1세트를 고르는 상품이고, 어느 세트든 화장품 구성과 AI 프로그램 2종이 들어 있으며 값은 모두 같습니다. 1인 1회, 계정당 1세트만 살 수 있고 가입비·교육비·유지비는 없습니다.'],
    ['파이업은 다단계인가요?',
      '직접 소개한 1단계까지만 계산합니다. 내가 소개한 분이 다시 소개해도 그 실적은 반영되지 않고(전산에 집계 기능 자체가 없습니다), 소개한 분의 구매도 첫 결제 후 180일 안의 금액만 등급 세트로 환산됩니다.'],
    ['돈을 넣으면 돌려받는 구조인가요?',
      '아닙니다. 성과 보상 구조이고, 베이직 등급 장려금은 1인당 누적 35만 원에서 지급이 멈춥니다. 시작 등급은 신청 시점의 조건에 따라 베이직·스타터·아마추어 등으로 달라지고, 장려금은 매일 플랫폼 매출과 인원에 따라 달라집니다.'],
    ['적립은 언제 확정되고 언제 출금되나요?',
      '매출이 생긴 날부터 7일 뒤인 8일차 0시에 확정됩니다(화요일 매출이면 다음 주 화요일). 확정된 금액은 10,000원 단위로 신청하고, 월~일 신청분은 다음 주 금요일에 3.3%를 떼고 입금됩니다.'],
    ['베이직 장려금 35만 원 한도는 무슨 뜻인가요?',
      '베이직 등급 장려금이 1인당 누적 35만 원에서 자동으로 멈춘다는 상한입니다. 보장 금액이 아니고, 누적 세트를 채워 상위 등급이 되면 한도 조건이 달라집니다. 링크 6%와 세트 소개 30,000원은 이 한도와 별개입니다.'],
    ['계속 사야 등급이 유지되나요?',
      '아닙니다. 의무 구매나 등급 유지 조건이 없고, 한 번 오른 등급은 내려가지 않습니다. 다만 재구매로 실적을 올리려면 산 제품을 모두 콘텐츠로 만들어 회사 인증을 받아야 합니다.'],
    ['세금은 어떻게 처리되나요?',
      '출금할 때 3.3%(소득세 3% + 지방세 0.3%)가 원천징수됩니다. 미리 낸 세금이라 다음 해 5월 종합소득세 신고에서 다시 계산하고, 다른 부업 소득과 합산되므로 건강보험료도 함께 확인하세요.'],
    ['환불은 되나요?',
      '단순 변심은 받은 날부터 7일, 표시·광고와 다른 경우는 3개월 안에 청약철회가 가능합니다. 다만 봉인을 뜯거나 사용하면 단순 변심 청약철회가 제한되고, 택배 상자만 연 경우는 가능합니다.'],
    ['본인 재구매도 실적이 되나요?',
      '네, 365,000원마다 1세트로 인정됩니다. 다만 산 제품의 홍보 콘텐츠를 만들어 회사 승인을 받아야 합니다.'],
    ['궁금한 점은 어디로 물어보면 되나요?',
      '가입하셨거나 크리에이터 세트까지 가입하신 분, 아니면 따로 궁금한 점이 있으신 분은 <a href="https://open.kakao.com/o/sr7rZGVi" target="_blank" rel="noopener noreferrer" data-ga-cta data-ga-kind="kakao" data-ga-pos="faq-kakao">카카오톡 오픈채팅</a>으로 연락 주세요. 문의가 많아 답장이 조금 늦을 수 있습니다.']
  ];

  /* ── 실적 인증: 적립/입금 전환 · 캐처 확대(라이트박스) ──────── */
  function initProof() {
    var tabs = $$('.proof__tab');
    var sets = { earn: $('#proofEarn'), deposit: $('#proofDeposit') };
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        var name = t.getAttribute('data-set');
        tabs.forEach(function (o) {
          var on = o === t;
          o.classList.toggle('is-active', on);
          o.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        Object.keys(sets).forEach(function (k) {
          if (sets[k]) sets[k].hidden = k !== name;
        });
        track('proof_switch', { set: name });
      });
    });

    // 캡처 더 보기/접기 — 기본 6장만 노출하고 나머지는 버튼으로 펼칩니다.
    $$('.shots__more').forEach(function (btn) {
      var grid = document.getElementById(btn.getAttribute('data-target'));
      if (!grid) return;
      var total = grid.querySelectorAll('figure').length;
      var label = btn.querySelector('.shots__more-label');
      if (total <= 6) { btn.hidden = true; return; }
      if (label) label.textContent = '전체 ' + total + '장 더 보기';
      btn.addEventListener('click', function () {
        var open = !grid.classList.toggle('is-collapsed');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (label) label.textContent = open ? '접기' : '전체 ' + total + '장 더 보기';
        track('proof_more', { set: grid.id, open: open });
      });
    });

    var lb = $('#lightbox');
    if (!lb) return;
    var img = $('#lightboxImg');
    var cap = $('#lightboxCap');
    var pos = $('#lightboxPos');
    var list = [];
    var idx = 0;
    var lastFocus = null;

    // 탭 안의 캡처만 목록에 넣습니다. data-solo 카드(상위 등급 참고 사례)는 혼자 열립니다.
    function visibleShots() {
      return $$('.shot__btn').filter(function (b) {
        return !b.closest('[hidden]') && !b.hasAttribute('data-solo');
      });
    }

    // 가로 캡처는 확대 화면에서도 화면 폭을 넓게 씁니다(세로 캡처는 540px 유지)
    img.addEventListener('load', function () {
      img.classList.toggle('is-wide', img.naturalWidth > img.naturalHeight * 1.15);
    });

    function show(i) {
      if (!list.length) return;
      idx = (i + list.length) % list.length;
      var b = list[idx];
      img.src = b.getAttribute('data-shot');
      var inner = b.querySelector('img');
      img.alt = inner ? inner.alt : '';
      cap.textContent = b.getAttribute('data-cap') || '';
      pos.textContent = (idx + 1) + ' / ' + list.length;
      // 한 장짜리(data-solo)는 이전·다음 버튼을 숨깁니다
      var single = list.length < 2;
      $('#lightboxPrev').hidden = single;
      $('#lightboxNext').hidden = single;
      $('#lightboxStage').scrollTop = 0;
    }

    function open(btn) {
      list = btn.hasAttribute('data-solo') ? [btn] : visibleShots();
      var i = list.indexOf(btn);
      show(i < 0 ? 0 : i);
      lastFocus = document.activeElement;
      lb.hidden = false;
      document.body.classList.add('lb-open');
      $('#lightboxClose').focus();
      track('proof_zoom', { shot: btn.getAttribute('data-shot') });
    }

    function close() {
      lb.hidden = true;
      document.body.classList.remove('lb-open');
      img.removeAttribute('src');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.shot__btn') : null;
      if (btn) { e.preventDefault(); open(btn); return; }
      if (e.target === lb) { close(); return; }
      if (e.target.closest && e.target.closest('#lightboxClose, #lightboxClose2')) close();
    });
    $('#lightboxPrev').addEventListener('click', function () { show(idx - 1); });
    $('#lightboxNext').addEventListener('click', function () { show(idx + 1); });
    document.addEventListener('keydown', function (e) {
      if (lb.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(idx - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(idx + 1); }
    });
  }

  function renderFaq() {
    $('#faqList').innerHTML = FAQ.map(function (q, i) {
      return '<details class="faq__item"' + (i === 0 ? ' open' : '') + '>' +
        '<summary>' + q[0] + '</summary>' +
        '<div class="faq__a"><p>' + q[1] + '</p></div>' +
      '</details>';
    }).join('');
  }

  /* ── 크리에이터 합류 배지 ───────────────────────────────────────
     숫자·기간은 config.js 의 creators 한 곳만 고치면 됩니다. */
  function renderJoinBadges() {
    var c = CFG.creators || {};
    if (!c.joined) return;
    var joined = '<b>' + c.joined + '명</b>';
    var made = '<b>' + c.made + '명</b>';
    $$('[data-join-badge]').forEach(function (el) {
      var compact = el.getAttribute('data-join-badge') !== 'full';
      el.innerHTML = compact
        ? '🔥 추천 링크 가입 ' + joined + ' · 크리에이터 세트 ' + made + ' · ' + c.asOf + ' 기준'
        : '추천 링크로 가입 ' + joined + ' · 그중 크리에이터 세트 ' + made + ' · ' + c.asOf + ' 기준';
    });
  }

  /* ── 토스트 ─────────────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }

  /* ── 복사 ───────────────────────────────────────────────────────── */
  function buildSummary() {
    var r = buildRoutine();
    var lines = [];
    var labels = [TYPE_LABEL[state.type]];
    Object.keys(state.concerns).forEach(function (k) {
      if (state.concerns[k] && !(k === 'dry' && state.type === 'dry')) labels.push(CONCERN_LABEL[k]);
    });
    lines.push('룰루뷰 루틴 (' + labels.join('·') + ', ' + DEPTH_LABEL[state.depth] + ')');
    r.items.forEach(function (it, i) {
      var p = BY_KEY[it.key];
      if (!p) return;
      lines.push((i + 1) + '. ' + p.name + (p.size ? ' ' + p.size : '') + ' — ' + won(p.price));
    });
    lines.push('낱개 합계 ' + won(sumPrice(r.items)));
    if (r.plus.length) {
      lines.push('플러스: ' + r.plus.map(function (it) { return BY_KEY[it.key].name; }).join(', '));
    }
    lines.push('가격 2026-11-27 기준 · 루틴 다시 보기: ' + (CFG.siteUrl || 'https://ufssdf987-creator.github.io/skin-pieup/'));
    return lines.join('\n');
  }

  function copySummary() {
    var text = buildSummary();
    function done() { toast('루틴 요약을 복사했습니다'); }
    function fail() { toast('복사가 막혔습니다. 길게 눌러 선택해 주세요'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy') ? done() : fail(); } catch (e) { fail(); }
      document.body.removeChild(ta);
    }
  }

  /* ── 테마 ───────────────────────────────────────────────────────── */
  function initTheme() {
    var btn = $('#themeBtn');
    function sync() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.setAttribute('aria-label', dark ? '라이트 모드 전환' : '다크 모드 전환');
      btn.title = btn.getAttribute('aria-label');
    }
    btn.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      var next = dark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('skin.theme', next); } catch (e) { /* 무시 */ }
      sync();
    });
    sync();
  }

  /* ── GA4 이벤트 (사용자가 실제로 조작했을 때만) ───────────────── */
  var builderTimer = null;
  function trackBuilder() {
    clearTimeout(builderTimer);
    builderTimer = setTimeout(function () {
      var r = buildRoutine();
      var picked = Object.keys(state.concerns).filter(function (k) { return state.concerns[k]; });
      track('builder_result', {
        skin_type: state.type,
        concerns: picked.join(','),
        concern_count: picked.length,
        depth: state.depth,
        steps: r.items.length,
        total_krw: sumPrice(r.items)
      });
    }, 700);
  }

  /* ── 하단 고정 가입·카톡 바 ──────────────────────────────────────── */
  function initStickyCta() {
    var bar = $('#stickyCta');
    if (!bar) return;
    var shown = false;
    var footVisible = false;
    var hero = $('.hero');
    var foot = $('.footcta');

    function triggerY() {
      // v1.9.1: 예전에는 문서 전체의 45%를 지나야 보여서 모바일에서 한참 안 보였다.
      // 이제 첫 화면(히어로)을 조금만 지나면 바로 띄운다(최소 200px, 최대 360px).
      if (!hero) return 200;
      return Math.min(360, Math.max(200, (hero.offsetHeight || 0) * 0.4));
    }

    function sync() {
      var doc = document.documentElement;
      var y = window.pageYOffset || doc.scrollTop || 0;
      var want = y >= triggerY() && !footVisible;
      if (want === shown) return;
      shown = want;
      if (shown) bar.hidden = false;
      bar.classList.toggle('is-on', shown);
      document.body.classList.toggle('has-sticky', shown);
      if (!shown) {
        window.setTimeout(function () { if (!shown) bar.hidden = true; }, 260);
      }
    }

    if (foot && 'IntersectionObserver' in window) {
      // 하단 CTA(.footcta)나 푸터(.app-footer)가 화면에 보이면 바를 숨긴다
      var hideEls = [foot, $('.app-footer')].filter(Boolean);
      var seen = new Map();
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { seen.set(en.target, !!en.isIntersecting); });
        footVisible = false;
        seen.forEach(function (v) { if (v) footVisible = true; });
        sync();
      });
      hideEls.forEach(function (el) { io.observe(el); });
    }

    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () { ticking = false; sync(); });
    }, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  }

  /* ── 이벤트 ─────────────────────────────────────────────────────── */
  function initEvents() {
    $('#typeChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      $$('#typeChips .chip').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      state.type = btn.getAttribute('data-type');
      renderRoutine();
      trackBuilder();
    });

    $('#concernChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      var key = btn.getAttribute('data-concern');
      var on = !state.concerns[key];
      // 최소 한 개는 남깁니다.
      var count = Object.keys(state.concerns).filter(function (k) { return state.concerns[k]; }).length;
      if (!on && count === 1) {
        toast('고민은 하나 이상 골라 주세요');
        return;
      }
      state.concerns[key] = on;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      renderRoutine();
      trackBuilder();
    });

    $('#depthSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('.seg');
      if (!btn) return;
      $$('#depthSeg .seg').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      state.depth = btn.getAttribute('data-depth');
      renderRoutine();
      trackBuilder();
    });

    $('#copyBtn').addEventListener('click', copySummary);
    $('#resetBtn').addEventListener('click', function () {
      state = { type: 'dry', concerns: { dry: true }, depth: 'mini' };
      $$('#typeChips .chip').forEach(function (b) {
        var on = b.getAttribute('data-type') === 'dry';
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      $$('#concernChips .chip').forEach(function (b) {
        var on = b.getAttribute('data-concern') === 'dry';
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      $$('#depthSeg .seg').forEach(function (b) {
        var on = b.getAttribute('data-depth') === 'mini';
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      renderRoutine();
      toast('처음 상태로 돌렸습니다');
    });

    /* 모든 가입·제품 CTA 클릭을 위치(position)와 함께 기록 */
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-ga-cta]') : null;
      if (!el) return;
      track('cta_click', {
        position: el.getAttribute('data-ga-pos') || 'unknown',
        kind: el.getAttribute('data-ga-kind') || 'signup',
        item: el.getAttribute('data-ga-name') || '',
        link_url: el.href || ''
      });
    });

    $('#checkList').addEventListener('change', function () {
      var arr = $$('#checkList input').map(function (i) { return i.checked; });
      saveChecks(arr);
      updateCheckCount();
    });

    /* 상단 바로가기 클릭 기록(이동은 브라우저 기본 동작) */
    $$('.pagenav a').forEach(function (a) {
      a.addEventListener('click', function () {
        track('nav_jump', { target: (a.getAttribute('href') || '').replace('#', '') });
      });
    });

    initProof();
  }

  /* 상단 바로가기 높이만큼 앵커 여백을 잡는다(좁은 화면에서 두 줄이 될 ) */
  function syncAnchorOffset() {
    var nav = $('.pagenav');
    if (!nav) return;
    var set = function () {
      document.documentElement.style.scrollPaddingTop = (nav.offsetHeight + 10) + 'px';
    };
    set();
    window.addEventListener('resize', set);
  }

  /* ── 시작 전 핵심 4가지 안내 팝업 (v1.7.8) ────────────────────────
     방문하면 한 번 뜹니다. ✕ · 배경 · Esc 로 닫으면 다음 방문에 다시 뜨고,
     '오늘 하루 보지 않기'를 누른 날은 localStorage(skin.notice.hide) 에 날짜를 남겨 하루 동안 숨깁니다. */
  function initNoticePopup() {
    var pop = $('#noticePopup');
    if (!pop || !pop.hidden) return;
    var KEY = 'skin.notice.hide';
    function today() {
      var d = new Date();
      var m = d.getMonth() + 1, day = d.getDate();
      return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
    }
    try {
      if (localStorage.getItem(KEY) === today()) return;
    } catch (e) { /* 저장소를 못 읽으면 그냥 띄웁니다 */ }

    var card = $('.notice__card', pop);
    var lastFocus = null;
    var opened = false;

    function close() {
      if (!opened) return;
      opened = false;
      pop.hidden = true;
      document.body.classList.remove('notice-open');
      if (lastFocus && lastFocus.focus) {
        try { lastFocus.focus({ preventScroll: true }); } catch (e) { lastFocus.focus(); }
      }
    }

    function hideToday() {
      try { localStorage.setItem(KEY, today()); } catch (e) { /* 무시 */ }
      close();
    }

    function reveal(targetSel) {
      close();
      var target = $(targetSel);
      if (!target) return;
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      } catch (e) { target.scrollIntoView(); }
    }

    $$('[data-notice-close]', pop).forEach(function (el) {
      el.addEventListener('click', close);
    });
    $$('[data-notice-hide]', pop).forEach(function (el) {
      el.addEventListener('click', hideToday);
    });
    $$('[data-notice-go]', pop).forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        reveal(el.getAttribute('data-notice-go'));
      });
    });

    document.addEventListener('keydown', function (e) {
      if (!opened) return;
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab' || !card) return;
      var items = $$('a[href], button', card).filter(function (el) { return !el.disabled; });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    });

    lastFocus = document.activeElement;
    pop.hidden = false;
    document.body.classList.add('notice-open');
    opened = true;
    if (card) { try { card.focus({ preventScroll: true }); } catch (e) { /* 구형 브라우저 무시 */ } }
    track('notice_popup_view', { popup: 'start-check-4' });
  }

  /* ── 시작 ───────────────────────────────────────────────────────── */
  function init() {
    renderRoutine();
    renderCatalog();
    renderGrades();
    renderChecks();
    renderFaq();
    renderJoinBadges();
    syncAnchorOffset();
    initTheme();
    initEvents();
    initNoticePopup();
    initStickyCta();
    var v = $('#appVersion');
    if (v && CFG.version) v.textContent = CFG.version;
    // 기준일은 index.html 의 <time id="dataDate"> 값을 그대로 씁니다.
    // (예전에 여기서 옛 날짜(11월 30일)로 덮어써서 HTML 의 최신 날짜가 가려졌습니다.)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 서비스 워커 (오프라인 앱 셸)
  // · 새 배포가 올라오면 바로 새 서비스 워커로 교체하고, 한 번만 새로고침한다.
  // · 그래도 옛 CSS 가 남는 경우를 막으려고 index.html 은 styles.css?v= 로 불러온다.
  if ('serviceWorker' in navigator) {
    var hadController = !!navigator.serviceWorker.controller;
    var reloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) { hadController = true; return; }  // 첫 설치: 새로고침 불필요
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });

    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        // 대기 중인 새 워커가 있으면 바로 활성화
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        reg.addEventListener('updatefound', function () {
          var sw = reg.installing;
          if (!sw) return;
          sw.addEventListener('statechange', function () {
            if (sw.state === 'installed' && navigator.serviceWorker.controller) {
              sw.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
        // 다음 방문을 기다리지 않고 배포 여부를 확인
        reg.update().catch(function () { /* 확인 실패는 무시 */ });
      }).catch(function () { /* 등록 실패는 무시 */ });
    });
  }
})();
