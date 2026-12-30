/*!
 * calc.js — 여행·캠핑·출장 짐싸기 체크리스트 (97호 /pack-checklist/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산·데이터 모음입니다. window.PackCalc 로 노출합니다.
 *
 * 규칙 (이 앱의 단일 기준 — tests/test_calc.py 가 독립 구현으로 대조)
 *  · 여행 목록 1개 = { id, name, presetId, createdAt, conditions:[조건 id], items:[항목] }
 *      최대 10개 목록(MAX_LISTS), 목록 이름 1~24자(LIST_NAME_MAX).
 *  · 항목 1개 = { id, name, cat, essential, pre, carry, note, checked }
 *      cat: docs(필수 서류·돈) / clothes(의류) / toilet(세면·위생) / tech(전자·충전기) / etc(상비약·기타)
 *      essential: 필수(⭐) — 남은 필수 항목 수에 들어감
 *      pre: 미리 챙길 것(⏰) — 출발 전 미리 준비·확인·충전
 *      carry: 공항 보안검사(⚠️ 기내 반입 주의) — 기내 반입 규정 확인 필요
 *      목록당 항목 최대 120개(MAX_ITEMS), 항목 이름 1~40자(ITEM_NAME_MAX), 메모 60자(NOTE_MAX).
 *  · 여행 유형 프리셋 5종(PRESETS) — 각 20~35개 실전 항목.
 *      domestic(국내 1박2일) · overseas(해외여행) · camping(캠핑/차박) · business(비즈니스 출장) · family(아이와 가족여행)
 *  · 조건별 자동 추가 6종(CONDITIONS) — rain(비/눈 예보) · winter(겨울 방한) · swim(물놀이/수영장) ·
 *      drive(렌터카 운전) · pet(반려견 동반) · photo(사진 촬영)
 *      · 조건 칩을 누르면 그 조건 품목 중 '이미 목록에 있는 이름(공백·대소문자 무시)'은 건너뛰고
 *        없는 품목만 현재 목록에 추가합니다(중복 방지).
 *      · 품목 이름 정규화: normName = 공백 모두 제거 + 소문자.
 *      · 목록이 120개에 가까우면 남는 자리만큼만 추가하고 나머지는 overflow 로 셉니다.
 *      · 네트워크 없이 동작하는 순수 함수 — 원본 list/state 를 바꾸지 않고 새 객체를 돌려줍니다.
 *  · 진행률: pct = round(done / total * 100) (반올림 정수 %, total 0이면 0).
 *      남은 필수(essentialLeft) = essential && !checked 인 항목 수.
 *  · 필터: 'all'(전체) / 'pre'(미리 챙길 것) / 'carry'(공항 보안검사).
 *  · 공유 텍스트(shareText): 카톡에 붙여넣는 '남은 짐' 텍스트 — 체크 안 된 항목만 카테고리별로.
 *  · 이 앱은 여행 준비를 돕는 체크리스트이며, 기내 반입 규정은 항공사·공항 안내를 확인해야 합니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-30';

  /* ── 카테고리 (표시 순서 고정) ─────────────────────────────── */
  var CATS = [
    { key: 'docs',    label: '필수 서류·돈', emoji: '📄' },
    { key: 'clothes', label: '의류',         emoji: '👕' },
    { key: 'toilet',  label: '세면·위생',    emoji: '🧴' },
    { key: 'tech',    label: '전자·충전기',  emoji: '🔌' },
    { key: 'etc',     label: '상비약·기타',  emoji: '💊' }
  ];
  var CAT_KEYS = ['docs', 'clothes', 'toilet', 'tech', 'etc'];
  var CAT_LABEL = { docs: '필수 서류·돈', clothes: '의류', toilet: '세면·위생', tech: '전자·충전기', etc: '상비약·기타' };
  var CAT_EMOJI = { docs: '📄', clothes: '👕', toilet: '🧴', tech: '🔌', etc: '💊' };

  var FILTERS = ['all', 'pre', 'carry'];
  var FILTER_LABEL = { all: '전체', pre: '미리 챙길 것', carry: '공항 보안검사' };

  var MAX_LISTS = 10;
  var MAX_ITEMS = 120;
  var LIST_NAME_MAX = 24;
  var ITEM_NAME_MAX = 40;
  var NOTE_MAX = 60;
  var ID_MAX = 40;

  /* ── 항목 작성 도우미: flags 문자열 e=필수, p=미리 챙길 것, c=공항 보안검사 ── */
  function I(name, cat, flags, note) {
    var f = String(flags || '');
    return {
      name: name, cat: cat,
      essential: f.indexOf('e') >= 0,
      pre: f.indexOf('p') >= 0,
      carry: f.indexOf('c') >= 0,
      note: note || ''
    };
  }

  /* ══════════════════════════════════════════════════════════════
     여행 유형 프리셋 5종 (각 20~35개)
     ══════════════════════════════════════════════════════════════ */
  var PRESETS = [
    {
      id: 'domestic', name: '국내 1박2일', emoji: '🚆',
      desc: 'KTX·고속버스로 가까운 곳, 1박 2일',
      items: [
        I('신분증 (주민등록증·운전면허증)', 'docs', 'e', ''),
        I('신용카드·체크카드', 'docs', 'e', ''),
        I('현금 3~5만 원', 'docs', '', '시장·소소한 간식'),
        I('교통·숙소 예약 확인 캡처', 'docs', 'ep', '예약 번호·주소를 오프라인 캡처'),
        I('모바일 기차·버스 승차권', 'docs', 'ep', '예매 후 캡처해 두기'),
        I('동전·소액 (자판기·주차)', 'docs', '', ''),

        I('갈아입을 옷 1벌', 'clothes', 'e', ''),
        I('속옷·양말 2세트', 'clothes', 'e', ''),
        I('잠옷 또는 편한 실내복', 'clothes', '', ''),
        I('편한 운동화 (신고 갈 것)', 'clothes', 'e', ''),
        I('여분 상의 1장', 'clothes', '', '오염·땀 대비'),
        I('겉옷 또는 바람막이', 'clothes', 'e', ''),

        I('칫솔·치약 (휴대용)', 'toilet', 'e', ''),
        I('세안제·클렌징', 'toilet', '', ''),
        I('스킨·로션 소분', 'toilet', '', ''),
        I('수건 또는 일회용 타월', 'toilet', '', ''),
        I('빗·머리끈', 'toilet', '', ''),

        I('스마트폰 충전기', 'tech', 'e', ''),
        I('보조배터리', 'tech', 'pc', '출발 전 완충 · 기내 반입만(위탁 불가)'),
        I('충전 케이블', 'tech', 'e', ''),
        I('이어폰', 'tech', '', ''),

        I('상비약 (두통·소화제·밴드)', 'etc', 'ep', '유통기한 확인'),
        I('물티슈·손소독제', 'etc', '', ''),
        I('지퍼백 (젖은 옷·쓰레기)', 'etc', '', ''),
        I('접이식 우산', 'etc', '', ''),
        I('안대·귀마개', 'etc', '', '숙소·기차에서'),
        I('비닐봉지 (빨래·분리수거)', 'etc', '', ''),
        I('손톱깎이·작은 가위', 'etc', 'c', '가위류는 기내 반입 제한 · 위탁 권장')
      ]
    },
    {
      id: 'overseas', name: '해외여행', emoji: '✈️',
      desc: '여권·환전·어댑터까지 해외 출국 준비',
      items: [
        I('여권 (유효기간 6개월 이상)', 'docs', 'ep', '입국일 기준 6개월 이상 남았는지 확인'),
        I('비자·ESTA 등 입국 허가', 'docs', 'p', '국가별 사전 신청·승인 출력'),
        I('e-티켓·탑승권 (모바일+캡처)', 'docs', 'ep', '온라인 체크인 후 오프라인 캡처'),
        I('여권 사본·사진 (클라우드+종이)', 'docs', 'p', '분실 대비 클라우드와 종이 각각'),
        I('해외결제 신용·체크카드', 'docs', 'ep', '해외결제 ON·한도 확인'),
        I('현지 통화·트래블카드', 'docs', 'ep', '소액 현금 + 카드'),
        I('여행자보험 증권', 'docs', 'p', ''),
        I('숙소·일정 확인서 캡처', 'docs', '', ''),

        I('속옷·양말 (여행일수+1)', 'clothes', 'e', ''),
        I('갈아입을 옷 (일정에 맞게)', 'clothes', 'e', ''),
        I('여행용 겉옷 (아침·저녁 대비)', 'clothes', 'e', ''),
        I('편한 도보화 (신고 갈 것)', 'clothes', 'e', ''),
        I('잠옷', 'clothes', '', ''),
        I('슬리퍼 (숙소·해변)', 'clothes', '', ''),

        I('100ml 이하 소분 용품 (샴푸·세안·로션)', 'toilet', 'ec', '1개 100ml 이하 · 1L 투명 지퍼백'),
        I('칫솔·치약 (휴대용)', 'toilet', 'e', ''),
        I('선크림 (100ml 이하)', 'toilet', 'c', '100ml 초과는 위탁'),
        I('면도기·화장품 (100ml 규정)', 'toilet', 'c', '100ml 초과 액체류는 위탁'),
        I('일회용 수건·타월', 'toilet', '', ''),
        I('손소독제·물티슈', 'toilet', '', ''),

        I('멀티 어댑터 (현지 콘센트)', 'tech', 'ep', '국가별 플러그 규격 미리 확인'),
        I('보조배터리', 'tech', 'epc', '기내 반입만 · 위탁 불가 · 완충해서'),
        I('충전 케이블', 'tech', '', ''),
        I('이어폰·노이즈캔슬링', 'tech', '', ''),
        I('카메라·메모리카드', 'tech', 'p', '배터리 미리 충전'),
        I('스마트폰·유심/eSIM', 'tech', 'ep', '유심 교체핀·eSIM 미리 설정'),

        I('상비약 (감기·배탈·두통·밴드)', 'etc', 'ep', '유통기한 확인'),
        I('여행용 목베개 (장거리)', 'etc', '', ''),
        I('접이식 우산', 'etc', '', ''),
        I('지퍼백 (젖은 옷·액체)', 'etc', '', ''),
        I('라면·과자 (입맛 대비)', 'etc', '', ''),
        I('비상 연락처·대사관 번호', 'etc', 'p', '휴대폰·종이에 저장'),
        I('물병·텀블러 (보안검사 후)', 'etc', '', '빈 물병은 통과 가능'),
        I('여행용 자물쇠 (캐리어)', 'etc', '', '')
      ]
    },
    {
      id: 'camping', name: '캠핑/차박', emoji: '⛺',
      desc: '텐트·버너·침낭까지 차에 싣는 장비',
      items: [
        I('운전면허증', 'docs', 'e', ''),
        I('자동차보험·긴급출동 연락처', 'docs', 'ep', ''),
        I('주유·하이패스 카드', 'docs', 'e', ''),
        I('캠핑장 예약 확인서', 'docs', 'ep', ''),
        I('신분증', 'docs', '', ''),

        I('방풍·방수 재킷', 'clothes', 'e', ''),
        I('갈아입을 옷 2벌', 'clothes', 'e', ''),
        I('속옷·양말 여유분', 'clothes', 'e', ''),
        I('두꺼운 잠옷·긴팔', 'clothes', 'e', '밤 기온 대비'),
        I('등산화·운동화', 'clothes', 'e', ''),
        I('슬리퍼', 'clothes', '', ''),
        I('모자·장갑', 'clothes', '', ''),

        I('칫솔·치약', 'toilet', 'e', ''),
        I('세안 세트·수건', 'toilet', 'e', ''),
        I('화장지·물티슈', 'toilet', 'e', ''),
        I('손소독제', 'toilet', '', ''),
        I('쓰레기봉투 (분리수거)', 'toilet', 'e', ''),
        I('젖은 옷·신발 봉투', 'toilet', '', ''),

        I('랜턴 (배터리·충전 확인)', 'tech', 'ep', ''),
        I('보조배터리', 'tech', 'pc', '출발 전 완충 · 기내 반입만(위탁 불가)'),
        I('차량용 충전기·케이블', 'tech', 'e', ''),
        I('캠핑 조명·릴선', 'tech', '', '전기 사용하는 사이트'),
        I('블루투스 스피커', 'tech', '', ''),
        I('여분 배터리·건전지', 'tech', 'p', ''),

        I('텐트·팩·팩치', 'etc', 'e', ''),
        I('침낭·매트', 'etc', 'e', ''),
        I('버너·가스', 'etc', 'e', ''),
        I('그릴·숯·점화용품', 'etc', 'e', ''),
        I('냄비·프라이팬·식기', 'etc', '', ''),
        I('식수·생수', 'etc', 'e', ''),
        I('식재료·양념', 'etc', '', ''),
        I('캠핑 의자·테이블', 'etc', '', ''),
        I('상비약·밴드·벌레퇴치제', 'etc', 'ep', '')
      ]
    },
    {
      id: 'business', name: '비즈니스 출장', emoji: '💼',
      desc: '미팅·발표 자료와 정장까지, 출장 준비',
      items: [
        I('사원증·신분증', 'docs', 'e', ''),
        I('명함', 'docs', 'ep', ''),
        I('출장 일정표·미팅 자료', 'docs', 'ep', ''),
        I('법인카드·영수증 봉투', 'docs', 'e', ''),
        I('탑승권·교통 예약 확인', 'docs', 'ep', ''),
        I('숙소 예약 확인', 'docs', 'p', ''),
        I('발표 자료 USB (오프라인 사본)', 'docs', 'ep', ''),

        I('정장 또는 셔츠 2벌', 'clothes', 'e', ''),
        I('넥타이·벨트', 'clothes', '', ''),
        I('구두 + 여분 양말', 'clothes', 'e', ''),
        I('속옷·양말', 'clothes', 'e', ''),
        I('잠옷', 'clothes', '', ''),
        I('겉옷 (계절 코트)', 'clothes', '', ''),

        I('칫솔·치약', 'toilet', 'e', ''),
        I('세안·간단 화장품', 'toilet', '', ''),
        I('면도기', 'toilet', '', ''),
        I('소형 우산', 'toilet', '', ''),

        I('노트북·충전기', 'tech', 'e', ''),
        I('발표 리모컨·변환 젠더', 'tech', 'p', ''),
        I('멀티탭·USB 허브', 'tech', '', ''),
        I('보조배터리', 'tech', 'epc', '기내 반입만 · 위탁 불가 · 완충해서'),
        I('이어폰 (화상회의)', 'tech', '', ''),
        I('스마트폰 충전기·케이블', 'tech', 'e', ''),

        I('상비약 (소화제·두통·밴드)', 'etc', 'ep', ''),
        I('물티슈', 'etc', '', ''),
        I('목베개 (장거리)', 'etc', '', ''),
        I('영수증 파일·경비 메모', 'etc', '', ''),
        I('손수건·간식', 'etc', '', '')
      ]
    },
    {
      id: 'family', name: '아이와 가족여행', emoji: '👨‍👩‍👦',
      desc: '기저귀·간식·상비약까지 아이 동반 여행',
      items: [
        I('예약 확인서 (숙소·교통·입장권)', 'docs', 'ep', ''),
        I('아이 신분증·등본 또는 의료보험증', 'docs', 'ep', ''),
        I('가족 신용카드·현금', 'docs', 'e', ''),
        I('아이 예방접종 수첩', 'docs', '', ''),
        I('비상 연락처 메모', 'docs', 'p', ''),

        I('아이 여벌 옷 2~3벌', 'clothes', 'e', '오염·땀 대비'),
        I('아이 속옷·양말 여유분', 'clothes', 'e', ''),
        I('아이 잠옷', 'clothes', '', ''),
        I('부모 옷·속옷', 'clothes', 'e', ''),
        I('편한 운동화 (아이·부모)', 'clothes', 'e', ''),
        I('아이 모자 (챙 있는 것)', 'clothes', '', ''),
        I('겉옷·바람막이', 'clothes', 'e', ''),
        I('수영복·아쿠아슈즈', 'clothes', '', '물놀이 일정 시'),

        I('기저귀 (1일치+여분)', 'toilet', 'e', ''),
        I('물티슈·손소독제', 'toilet', 'e', ''),
        I('아이 칫솔·치약', 'toilet', 'e', ''),
        I('아이 로션·자외선차단제', 'toilet', '', ''),
        I('어른 세면 세트', 'toilet', '', ''),
        I('기저귀 교환 시트·봉투', 'toilet', '', ''),

        I('보조배터리', 'tech', 'pc', '기내 반입만 · 위탁 불가 · 완충해서'),
        I('태블릿·아이 콘텐츠 (미리 다운로드)', 'tech', 'ep', '이동 중 볼 영상 미리 저장'),
        I('아이용 헤드폰', 'tech', '', ''),
        I('충전기·케이블', 'tech', 'e', ''),
        I('휴대용 선풍기 또는 손난로', 'tech', '', ''),

        I('상비약 (체온계·밴드·소화제)', 'etc', 'ep', '유통기한·체중 기준 용량 확인'),
        I('간식·물병·빨대컵', 'etc', 'e', ''),
        I('아이 장난감·인형·책 1~2개', 'etc', '', ''),
        I('이유식·분유 (필요 시)', 'etc', '', ''),
        I('쓰레기봉투·지퍼백', 'etc', '', ''),
        I('유모차·아기띠', 'etc', '', '아이 나이에 맞게'),
        I('목베개·차 안 블랭킷', 'etc', '', ''),
        I('접이식 우산', 'etc', '', ''),
        I('아이 해열제·액체 의약품', 'etc', 'c', '기내 100ml 이하 · 처방전 챙기기')
      ]
    }
  ];

  /* ══════════════════════════════════════════════════════════════
     조건별 자동 추가 6종
     ══════════════════════════════════════════════════════════════ */
  var CONDITIONS = [
    {
      id: 'rain', name: '비/눈 예보', emoji: '🌧️',
      desc: '우산·우비·방수 신발 커버',
      items: [
        I('접이식 우산', 'etc', '', ''),
        I('우비·판초', 'etc', '', ''),
        I('방수 신발 커버', 'clothes', '', ''),
        I('여분 양말 2켤레', 'clothes', '', '젖은 양말 갈아 신기'),
        I('지퍼백 (휴대폰·젖은 옷 방수)', 'etc', '', ''),
        I('방수 가방 커버·드라이백', 'tech', '', ''),
        I('작은 수건', 'toilet', '', '')
      ]
    },
    {
      id: 'winter', name: '겨울 방한', emoji: '❄️',
      desc: '패딩·기모·핫팩·보습까지',
      items: [
        I('두꺼운 패딩·코트', 'clothes', '', ''),
        I('기모 내복', 'clothes', '', ''),
        I('목도리·장갑·귀마개', 'clothes', '', ''),
        I('핫팩', 'etc', '', ''),
        I('보온병', 'etc', '', ''),
        I('립밤·보습 크림', 'toilet', '', ''),
        I('방한 양말', 'clothes', '', '')
      ]
    },
    {
      id: 'swim', name: '물놀이·수영장', emoji: '🏊',
      desc: '수영복·아쿠아슈즈·방수팩',
      items: [
        I('수영복', 'clothes', '', ''),
        I('수영모·물안경', 'clothes', '', ''),
        I('아쿠아슈즈', 'clothes', '', ''),
        I('방수팩 (휴대폰)', 'tech', '', ''),
        I('비치 타월', 'toilet', '', ''),
        I('자외선차단제 (SPF50+)', 'toilet', '', ''),
        I('젖은 옷 봉투', 'etc', '', '')
      ]
    },
    {
      id: 'drive', name: '렌터카 운전', emoji: '🚗',
      desc: '국제운전면허·거치대·차량 충전기',
      items: [
        I('운전면허증', 'docs', '', ''),
        I('국제운전면허증 (해외)', 'docs', 'p', '출국 전 발급'),
        I('휴대폰 거치대', 'tech', '', ''),
        I('차량용 충전기', 'tech', '', ''),
        I('주유·하이패스 카드', 'docs', '', ''),
        I('자동차보험·긴급출동 번호', 'docs', 'p', ''),
        I('식수·간식', 'etc', '', ''),
        I('주차 동전·소액', 'docs', '', '')
      ]
    },
    {
      id: 'pet', name: '반려견 동반', emoji: '🐶',
      desc: '목줄·이동장·배변패드·사료',
      items: [
        I('목줄·하네스', 'etc', '', ''),
        I('이동장·이동 가방', 'etc', '', ''),
        I('배변패드·배변봉투', 'etc', '', ''),
        I('반려견 사료·간식', 'etc', '', ''),
        I('식기·물병', 'etc', '', ''),
        I('예방접종 증명서·등록증', 'docs', 'p', '숙소·시설 요구 시'),
        I('담요·장난감', 'etc', '', ''),
        I('반려견 구충·심장사상충 약', 'etc', 'p', '')
      ]
    },
    {
      id: 'photo', name: '사진 촬영', emoji: '📷',
      desc: '카메라·여분 배터리·삼각대',
      items: [
        I('카메라·배터리', 'tech', 'p', '배터리 미리 충전'),
        I('여분 배터리·충전기', 'tech', 'p', ''),
        I('메모리카드 (여분 포함)', 'tech', '', ''),
        I('삼각대·셀카봉', 'tech', '', ''),
        I('렌즈 클리닝 키트', 'tech', '', ''),
        I('카메라 방수 커버', 'tech', '', ''),
        I('카메라 백·스트랩', 'tech', '', '')
      ]
    }
  ];

  var PRESET_MAP = {};
  var CONDITION_MAP = {};
  (function () {
    for (var i = 0; i < PRESETS.length; i++) PRESET_MAP[PRESETS[i].id] = PRESETS[i];
    for (var j = 0; j < CONDITIONS.length; j++) CONDITION_MAP[CONDITIONS[j].id] = CONDITIONS[j];
  })();

  /* ── 도우미 ──────────────────────────────────────────────── */
  function collapse(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function normName(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
  function cleanId(s) { return String(s == null ? '' : s).replace(/[^A-Za-z0-9_-]/g, '').slice(0, ID_MAX); }

  function isCat(k) { return CAT_KEYS.indexOf(String(k)) >= 0; }
  function catLabel(k) { return CAT_LABEL[k] || CAT_LABEL.etc; }
  function catEmoji(k) { return CAT_EMOJI[k] || CAT_EMOJI.etc; }
  function filterLabel(f) { return FILTER_LABEL[f] || FILTER_LABEL.all; }
  function isFilter(f) { return FILTERS.indexOf(String(f)) >= 0; }

  function presetById(id) { return PRESET_MAP[String(id)] || null; }
  function conditionById(id) { return CONDITION_MAP[String(id)] || null; }
  function presetCount(id) { var p = presetById(id); return p ? p.items.length : 0; }
  function conditionCount(id) { var c = conditionById(id); return c ? c.items.length : 0; }

  function findItem(list, itemId) {
    var arr = (list && list.items) || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === itemId) return arr[i];
    return null;
  }

  function findList(state, listId) {
    var arr = (state && state.lists) || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === listId) return arr[i];
    return null;
  }

  function itemFromSpec(spec, id) {
    return {
      id: id,
      name: collapse(spec.name).slice(0, ITEM_NAME_MAX),
      cat: isCat(spec.cat) ? spec.cat : 'etc',
      essential: !!spec.essential,
      pre: !!spec.pre,
      carry: !!spec.carry,
      note: collapse(spec.note).slice(0, NOTE_MAX),
      checked: false
    };
  }

  /* ── 목록 만들기 ─────────────────────────────────────────── */
  function createListFromPreset(presetId, opts) {
    var p = presetById(presetId);
    if (!p) return null;
    var o = opts || {};
    var id = cleanId(o.id) || ('l-' + p.id);
    var name = collapse(o.name).slice(0, LIST_NAME_MAX) || p.name;
    var items = [];
    for (var i = 0; i < p.items.length; i++) {
      items.push(itemFromSpec(p.items[i], p.id + '-' + (i + 1)));
    }
    return {
      id: id, name: name, presetId: p.id,
      createdAt: typeof o.now === 'string' ? o.now.slice(0, 40) : null,
      conditions: [], items: items
    };
  }

  function createEmptyList(opts) {
    var o = opts || {};
    var id = cleanId(o.id) || 'l-empty';
    var name = collapse(o.name).slice(0, LIST_NAME_MAX) || '새 여행';
    return {
      id: id, name: name, presetId: null,
      createdAt: typeof o.now === 'string' ? o.now.slice(0, 40) : null,
      conditions: [], items: []
    };
  }

  /* ── 정규화(가져오기·저장값 검증) ─────────────────────────── */
  function sanitizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = collapse(raw.name).slice(0, ITEM_NAME_MAX);
    if (!name) return null;
    return {
      id: cleanId(raw.id),
      name: name,
      cat: isCat(raw.cat) ? String(raw.cat) : 'etc',
      essential: !!raw.essential,
      pre: !!raw.pre,
      carry: !!raw.carry,
      note: collapse(raw.note).slice(0, NOTE_MAX),
      checked: !!raw.checked
    };
  }

  function nextAutoId(seen, prefix) {
    var k = 1;
    while (seen[prefix + k]) k++;
    return prefix + k;
  }

  function sanitizeList(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = cleanId(raw.id);
    if (!id) return null;
    var name = collapse(raw.name).slice(0, LIST_NAME_MAX) || '내 여행';
    var presetId = String(raw.presetId == null ? '' : raw.presetId).replace(/[^a-z0-9_-]/g, '').slice(0, 24) || null;
    var items = [];
    var seen = {};
    var src = Array.isArray(raw.items) ? raw.items : [];
    for (var i = 0; i < src.length && items.length < MAX_ITEMS; i++) {
      var it = sanitizeItem(src[i]);
      if (!it) continue;
      if (!it.id || seen[it.id]) it.id = nextAutoId(seen, 'it');
      seen[it.id] = true;
      items.push(it);
    }
    var conds = [];
    var csrc = Array.isArray(raw.conditions) ? raw.conditions : [];
    for (var j = 0; j < csrc.length; j++) {
      var cid = String(csrc[j]);
      if (CONDITION_MAP[cid] && conds.indexOf(cid) < 0) conds.push(cid);
    }
    return {
      id: id, name: name, presetId: presetId,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt.slice(0, 40) : null,
      conditions: conds, items: items
    };
  }

  function defaultState() { return { v: 1, lists: [], activeId: null }; }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var lists = [];
    var seen = {};
    var arr = Array.isArray(src.lists) ? src.lists : [];
    for (var i = 0; i < arr.length && lists.length < MAX_LISTS; i++) {
      var l = sanitizeList(arr[i]);
      if (!l || seen[l.id]) continue;
      seen[l.id] = true;
      lists.push(l);
    }
    var activeId = cleanId(src.activeId);
    if (!activeId || !seen[activeId]) activeId = lists.length ? lists[0].id : null;
    return { v: 1, lists: lists, activeId: activeId };
  }

  /* ── 목록(상태) 관리 ──────────────────────────────────────── */
  function copyState(state) {
    var s = sanitizeState(state);
    return { v: 1, lists: s.lists, activeId: s.activeId };
  }

  function addList(state, list) {
    var s = copyState(state);
    var clean = sanitizeList(list);
    if (!clean) return { ok: false, state: s, error: '목록을 만들지 못했습니다.' };
    if (s.lists.length >= MAX_LISTS) return { ok: false, state: s, error: '여행 목록은 최대 ' + MAX_LISTS + '개까지 저장할 수 있어요.' };
    for (var i = 0; i < s.lists.length; i++) if (s.lists[i].id === clean.id) return { ok: false, state: s, error: '같은 id의 목록이 이미 있어요.' };
    s.lists.push(clean);
    s.activeId = clean.id;
    return { ok: true, state: s };
  }

  function replaceList(state, list) {
    var s = copyState(state);
    var clean = sanitizeList(list);
    if (!clean) return { ok: false, state: s, error: '목록 형식이 올바르지 않습니다.' };
    for (var i = 0; i < s.lists.length; i++) {
      if (s.lists[i].id === clean.id) {
        s.lists[i] = clean;
        if (s.activeId === clean.id) s.activeId = clean.id;
        return { ok: true, state: s };
      }
    }
    return { ok: false, state: s, error: '그 목록을 찾지 못했어요.' };
  }

  function removeList(state, listId) {
    var s = copyState(state);
    var before = s.lists.length;
    s.lists = s.lists.filter(function (x) { return x.id !== listId; });
    if (s.lists.length === before) return { ok: false, state: s };
    if (s.activeId === listId) s.activeId = s.lists.length ? s.lists[0].id : null;
    return { ok: true, state: s };
  }

  function setActive(state, listId) {
    var s = copyState(state);
    for (var i = 0; i < s.lists.length; i++) {
      if (s.lists[i].id === listId) { s.activeId = listId; return { ok: true, state: s }; }
    }
    return { ok: false, state: s };
  }

  /* ── 조건별 자동 추가(중복 방지) ──────────────────────────── */
  function condStatus(list, condId) {
    var c = conditionById(condId);
    if (!c || !list) return { id: condId, total: 0, present: 0, missing: 0, added: false };
    var names = {};
    var arr = list.items || [];
    for (var i = 0; i < arr.length; i++) names[normName(arr[i].name)] = true;
    var present = 0;
    for (var j = 0; j < c.items.length; j++) {
      if (names[normName(c.items[j].name)]) present++;
    }
    return {
      id: c.id, total: c.items.length, present: present,
      missing: c.items.length - present,
      added: (list.conditions || []).indexOf(c.id) >= 0
    };
  }

  function addCondition(list, condId) {
    var c = conditionById(condId);
    if (!c) return { ok: false, error: '알 수 없는 조건이에요.', list: list, added: 0, skipped: 0, overflow: 0 };
    var next = sanitizeList(list);
    if (!next) return { ok: false, error: '목록 형식이 올바르지 않습니다.', list: list, added: 0, skipped: 0, overflow: 0 };
    var names = {};
    var ids = {};
    for (var i = 0; i < next.items.length; i++) {
      names[normName(next.items[i].name)] = true;
      ids[next.items[i].id] = true;
    }
    var added = 0, skipped = 0, overflow = 0;
    var addedNames = [];
    for (var j = 0; j < c.items.length; j++) {
      var spec = c.items[j];
      var nn = normName(spec.name);
      if (names[nn]) { skipped++; continue; }
      if (next.items.length >= MAX_ITEMS) { overflow++; continue; }
      var base = c.id + '-' + (j + 1);
      var id = base;
      var k = 1;
      while (ids[id]) { id = base + '-' + k; k++; }
      ids[id] = true;
      names[nn] = true;
      next.items.push(itemFromSpec(spec, id));
      added++;
      addedNames.push(collapse(spec.name).slice(0, ITEM_NAME_MAX));
    }
    if (added > 0 && next.conditions.indexOf(c.id) < 0) next.conditions.push(c.id);
    return { ok: true, list: next, added: added, skipped: skipped, overflow: overflow, addedNames: addedNames };
  }

  /* ── 항목 체크·관리 ───────────────────────────────────────── */
  function toggleItem(list, itemId) {
    var next = sanitizeList(list);
    if (!next) return { list: list, checked: false, found: false };
    for (var i = 0; i < next.items.length; i++) {
      if (next.items[i].id === itemId) {
        next.items[i].checked = !next.items[i].checked;
        return { list: next, checked: next.items[i].checked, found: true };
      }
    }
    return { list: next, checked: false, found: false };
  }

  function resetChecks(list) {
    var next = sanitizeList(list);
    if (!next) return { list: list, cleared: 0 };
    var cleared = 0;
    for (var i = 0; i < next.items.length; i++) {
      if (next.items[i].checked) cleared++;
      next.items[i].checked = false;
    }
    return { list: next, cleared: cleared };
  }

  function addItem(list, raw) {
    var next = sanitizeList(list);
    if (!next) return { ok: false, list: list, error: '목록 형식이 올바르지 않습니다.' };
    var name = collapse(raw && raw.name).slice(0, ITEM_NAME_MAX);
    if (!name) return { ok: false, list: next, error: '항목 이름을 1~' + ITEM_NAME_MAX + '자로 적어 주세요.' };
    if (next.items.length >= MAX_ITEMS) return { ok: false, list: next, error: '한 목록에는 최대 ' + MAX_ITEMS + '개까지 담을 수 있어요.' };
    var nn = normName(name);
    var ids = {};
    for (var i = 0; i < next.items.length; i++) {
      if (normName(next.items[i].name) === nn) return { ok: false, list: next, error: '이미 같은 이름의 항목이 있어요.' };
      ids[next.items[i].id] = true;
    }
    var id = cleanId(raw && raw.id);
    if (!id || ids[id]) id = nextAutoId(ids, 'u');
    var it = sanitizeItem({
      id: id, name: name, cat: raw && raw.cat,
      essential: raw && raw.essential, pre: raw && raw.pre, carry: raw && raw.carry,
      note: raw && raw.note, checked: false
    });
    if (!it) return { ok: false, list: next, error: '항목을 추가하지 못했어요.' };
    next.items.push(it);
    return { ok: true, list: next, item: it };
  }

  function updateItem(list, itemId, patch) {
    var next = sanitizeList(list);
    if (!next) return { ok: false, list: list, error: '목록 형식이 올바르지 않습니다.' };
    var idx = -1;
    for (var i = 0; i < next.items.length; i++) if (next.items[i].id === itemId) idx = i;
    if (idx < 0) return { ok: false, list: next, error: '그 항목을 찾지 못했어요.' };
    var cur = next.items[idx];
    var p = patch || {};
    var name = collapse(p.name != null ? p.name : cur.name).slice(0, ITEM_NAME_MAX);
    if (!name) return { ok: false, list: next, error: '항목 이름을 1~' + ITEM_NAME_MAX + '자로 적어 주세요.' };
    var nn = normName(name);
    for (var j = 0; j < next.items.length; j++) {
      if (j !== idx && normName(next.items[j].name) === nn) {
        return { ok: false, list: next, error: '이미 같은 이름의 항목이 있어요.' };
      }
    }
    var cat = p.cat != null ? p.cat : cur.cat;
    var it = sanitizeItem({
      id: cur.id, name: name,
      cat: isCat(cat) ? cat : 'etc',
      essential: p.essential != null ? !!p.essential : cur.essential,
      pre: p.pre != null ? !!p.pre : cur.pre,
      carry: p.carry != null ? !!p.carry : cur.carry,
      note: p.note != null ? p.note : cur.note,
      checked: cur.checked
    });
    if (!it) return { ok: false, list: next, error: '항목을 수정하지 못했어요.' };
    next.items[idx] = it;
    return { ok: true, list: next, item: it };
  }

  function removeItem(list, itemId) {
    var next = sanitizeList(list);
    if (!next) return { ok: false, list: list, removed: null };
    var removed = null;
    next.items = next.items.filter(function (it) {
      if (it.id === itemId) { removed = it; return false; }
      return true;
    });
    return { ok: !!removed, list: next, removed: removed };
  }

  function renameList(list, name) {
    var next = sanitizeList(list);
    if (!next) return { ok: false, list: list, error: '목록 형식이 올바르지 않습니다.' };
    var nm = collapse(name).slice(0, LIST_NAME_MAX);
    if (!nm) return { ok: false, list: next, error: '목록 이름을 1~' + LIST_NAME_MAX + '자로 적어 주세요.' };
    next.name = nm;
    return { ok: true, list: next };
  }

  /* ── 통계·필터 ────────────────────────────────────────────── */
  function stats(list) {
    var arr = (list && list.items) || [];
    var total = arr.length, done = 0;
    var eT = 0, eD = 0, pT = 0, pD = 0, cT = 0, cD = 0;
    for (var i = 0; i < total; i++) {
      var it = arr[i];
      if (it.checked) done++;
      if (it.essential) { eT++; if (it.checked) eD++; }
      if (it.pre) { pT++; if (it.checked) pD++; }
      if (it.carry) { cT++; if (it.checked) cD++; }
    }
    return {
      total: total, done: done, left: total - done,
      pct: total ? Math.round(done / total * 100) : 0,
      essentialTotal: eT, essentialDone: eD, essentialLeft: eT - eD,
      preTotal: pT, preDone: pD, preLeft: pT - pD,
      carryTotal: cT, carryDone: cD, carryLeft: cT - cD
    };
  }

  function matchesFilter(it, filter) {
    if (filter === 'pre') return !!it.pre;
    if (filter === 'carry') return !!it.carry;
    return true;
  }

  function visibleItems(list, cat, filter) {
    var f = isFilter(filter) ? filter : 'all';
    var arr = (list && list.items) || [];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      if (cat && cat !== 'all' && arr[i].cat !== cat) continue;
      if (!matchesFilter(arr[i], f)) continue;
      out.push(arr[i]);
    }
    return out;
  }

  function catStats(list, cat, filter) {
    var vis = visibleItems(list, cat, filter);
    var done = 0;
    for (var i = 0; i < vis.length; i++) if (vis[i].checked) done++;
    return {
      total: vis.length, done: done, left: vis.length - done,
      pct: vis.length ? Math.round(done / vis.length * 100) : 0
    };
  }

  function filteredCount(list, filter) {
    var f = isFilter(filter) ? filter : 'all';
    var arr = (list && list.items) || [];
    var n = 0;
    for (var i = 0; i < arr.length; i++) if (matchesFilter(arr[i], f)) n++;
    return n;
  }

  function visibleCats(list, filter) {
    var out = [];
    for (var i = 0; i < CAT_KEYS.length; i++) {
      if (visibleItems(list, CAT_KEYS[i], filter).length > 0) out.push(CAT_KEYS[i]);
    }
    return out;
  }

  /* ── 카톡 공유용 남은 짐 텍스트 ───────────────────────────── */
  function shareText(list, siteUrl) {
    if (!list) return '';
    var st = stats(list);
    var lines = [];
    lines.push('🧳 ' + collapse(list.name).slice(0, LIST_NAME_MAX) + ' — 짐싸기 체크리스트');
    lines.push('완료 ' + st.done + '/' + st.total + ' (' + st.pct + '%) · 남은 짐 ' + st.left + '개 · 남은 필수 ' + st.essentialLeft + '개');
    if (!st.total) {
      lines.push('');
      lines.push('아직 담은 항목이 없어요. 프리셋이나 조건 칩으로 짐 목록을 채워 보세요.');
    } else if (st.left === 0) {
      lines.push('');
      lines.push('🎉 남은 짐 없이 모두 챙겼어요!');
    } else {
      for (var c = 0; c < CATS.length; c++) {
        var cat = CATS[c].key;
        var all = [], rest = [];
        for (var i = 0; i < list.items.length; i++) {
          if (list.items[i].cat !== cat) continue;
          all.push(list.items[i]);
          if (!list.items[i].checked) rest.push(list.items[i]);
        }
        if (!rest.length) continue;
        lines.push('');
        lines.push('[' + CATS[c].label + '] ' + rest.length + '/' + all.length + ' 남음');
        for (var j = 0; j < rest.length; j++) {
          var it = rest[j];
          var tag = '';
          if (it.essential) tag += ' [필수]';
          if (it.pre) tag += ' [미리]';
          if (it.carry) tag += ' [보안검사]';
          lines.push('· ' + it.name + tag);
        }
      }
    }
    if (siteUrl) {
      lines.push('');
      lines.push('짐싸기 체크리스트: ' + siteUrl);
    }
    return lines.join('\n');
  }

  /* ── 백업 ────────────────────────────────────────────────── */
  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: 'pack-checklist', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === 'pack-checklist' && obj.data && typeof obj.data === 'object') payload = obj.data;
    else if (obj.lists != null) payload = obj;
    if (!payload) return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    CATS: CATS, CAT_KEYS: CAT_KEYS, FILTERS: FILTERS,
    MAX_LISTS: MAX_LISTS, MAX_ITEMS: MAX_ITEMS,
    LIST_NAME_MAX: LIST_NAME_MAX, ITEM_NAME_MAX: ITEM_NAME_MAX, NOTE_MAX: NOTE_MAX,
    PRESETS: PRESETS, CONDITIONS: CONDITIONS,
    collapse: collapse, normName: normName, cleanId: cleanId,
    isCat: isCat, catLabel: catLabel, catEmoji: catEmoji,
    filterLabel: filterLabel, isFilter: isFilter,
    presetById: presetById, conditionById: conditionById,
    presetCount: presetCount, conditionCount: conditionCount,
    findItem: findItem, findList: findList,
    itemFromSpec: itemFromSpec,
    createListFromPreset: createListFromPreset, createEmptyList: createEmptyList,
    sanitizeItem: sanitizeItem, sanitizeList: sanitizeList, sanitizeState: sanitizeState,
    defaultState: defaultState,
    addList: addList, replaceList: replaceList, removeList: removeList, setActive: setActive,
    condStatus: condStatus, addCondition: addCondition,
    toggleItem: toggleItem, resetChecks: resetChecks,
    addItem: addItem, updateItem: updateItem, removeItem: removeItem, renameList: renameList,
    stats: stats, visibleItems: visibleItems, catStats: catStats,
    filteredCount: filteredCount, visibleCats: visibleCats,
    shareText: shareText,
    toBackup: toBackup, parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
