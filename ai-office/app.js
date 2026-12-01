/* 이안이아빠 AI 사무실 — PIN 잠금 + 대시보드 로직 */
(function () {
  'use strict';

  /* ── PIN 확인 ─────────────────────────────────────────────────
     PIN은 코드에 평문으로 남기지 않는다. SHA-256 해시만 보관하고
     Web Crypto로 입력값을 해싱해 비교한다. (GitHub Pages = https) */
  var PIN_HASH = '0ffe1abd1a08215353c233d6e009613e95eec4253832a761af28ff37ac5a150c';
  var AUTH_KEY = 'ianOffice.auth.v1';

  function hashPin(text) {
    var c = window.crypto || window.msCrypto;
    if (!c || !c.subtle || !window.TextEncoder) {
      return Promise.reject(new Error('no-webcrypto'));
    }
    return c.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  /* ── 한국 시간 ───────────────────────────────────────────────── */
  var KST_FMT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, weekday: 'short'
  });
  var DOW_KO = { Sun: '일', Mon: '월', Tue: '화', Wed: '수', Thu: '목', Fri: '금', Sat: '토' };
  var DOW_IDX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  function kstNow() {
    var o = {};
    KST_FMT.formatToParts(new Date()).forEach(function (p) { o[p.type] = p.value; });
    var hh = parseInt(o.hour, 10) % 24, mm = parseInt(o.minute, 10);
    return {
      y: +o.year, m: +o.month, d: +o.day, hh: hh, mm: mm,
      ss: parseInt(o.second, 10),
      dow: DOW_IDX[o.weekday] === undefined ? 0 : DOW_IDX[o.weekday],
      dowKo: DOW_KO[o.weekday] || '', min: hh * 60 + mm
    };
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function hm(t) { return { h: parseInt(t.slice(0, 2), 10), m: parseInt(t.slice(3, 5), 10) }; }
  function parseDate(s) { var p = s.split('-'); return (+p[0]) * 10000 + (+p[1]) * 100 + (+p[2]); }
  function dayDiffFrom(k, now) {
    var a = Date.UTC((k / 10000) | 0, (((k / 100) | 0) % 100) - 1, k % 100);
    var b = Date.UTC(now.y, now.m - 1, now.d);
    return Math.round((a - b) / 86400000);
  }

  /* ── 직원 데이터 ─────────────────────────────────────────────── */
  var DEPTS = [
    { id: 'secretariat', name: '비서실', emoji: '🗂️' },
    { id: 'content', name: '블로그·콘텐츠팀', emoji: '✍️' },
    { id: 'dev', name: '웹앱·개발팀', emoji: '🛠️' },
    { id: 'revenue', name: '수익·운영팀', emoji: '💰' }
  ];

  var STAFF = [
    {
      id: 'haneul', name: '하늘', dept: 'secretariat', role: '총괄 비서',
      accent: '#2fb59b', hair: 'bob', hairColor: '#3b4a5c',
      bubbles: ['뭐부터 할까요?', '일정 정리 끝!', '보고는 짧게'],
      about: '민석 님의 하루를 총괄하는 비서. 메일과 일정을 먼저 훑어 오늘 할 일을 정리하고, 결정이 필요한 것만 골라 보고합니다.',
      tasks: [
        '밤사이 메일·일정 스캔해서 아침 브리핑 만들기',
        '진행 중인 작업 상태 점검하고 짧게 보고',
        '민석 님이 직접 정해야 할 것만 따로 모아 두기',
        '등록된 루틴(04:05 · 09:07 · 17:10) 실행 확인'
      ],
      schedule: ['매일 04:05 새벽 4트랙 루틴 점검', '매일 09:07 아침 브리핑', '매일 17:10 색인 요청 이어가기', '매주 금 19:00 로또 수동 5게임'],
      rules: ['결론부터 짧게', '숫자는 지어내지 않기', '되돌리기 힘든 일은 먼저 묻기']
    },
    {
      id: 'reels', name: '릴스', dept: 'content', role: '소재 수집',
      accent: '#ff8a6b', hair: 'spiky', hairColor: '#2f3a48',
      bubbles: ['릴스 링크 주세요', '가본 곳만 써요', '축제 소재 찾는 중'],
      about: '인스타 릴스나 요즘 뜨는 링크를 받아서, 어디인지·무엇인지 확인해 글감으로 바꿉니다.',
      tasks: [
        '릴스 링크 → 장소·주제·가는 길 확인',
        '축제·행사·카페·여행지를 섞어 블로그 분위기 만들기',
        '정보글만 쌓이지 않게 소재 균형 맞추기'
      ],
      schedule: ['민석 님이 릴스 링크를 보내면 바로 확인', '매일 04:05 루틴에서 새 소재 정리'],
      rules: ['가보지 않았으면 사실대로 쓰기', '인스타·원작자·공동구매 언급 금지', '연예인·정치 주제 제외']
    },
    {
      id: 'wongo', name: '원고', dept: 'content', role: '원고 작성',
      accent: '#f2a03d', hair: 'short', hairColor: '#5b3a2a',
      bubbles: ['임시저장 먼저!', '제목부터 훅!', '마침표마다 띄우기'],
      about: '확정된 최종 스타일로 원고를 씁니다. 제목, 첫 3문장, 소제목 구성까지 매번 같은 틀로 나옵니다.',
      tasks: [
        '후킹 제목 + 첫 3문장 결론으로 시작',
        '❝ 인용구 4번 소제목 + 포스트잇 팁 박스',
        '마침표마다 빈 줄로 문단 나누기',
        '사진 7~8장 배치하고 캡션 달기'
      ],
      schedule: ['매일 04:05 루틴 — 임시저장 원고 작성', '민석 님 확인 후 그날 바로 발행'],
      rules: ['맨 위 인용구 없음 (수익 글은 공정위 문구만)', '안 사본 제품을 내돈내산처럼 쓰지 않기', '예약 쌓지 않고 임시저장 → 확인 → 발행']
    },
    {
      id: 'photo', name: '포토', dept: 'content', role: '이미지·블러 검수',
      accent: '#7ab8ff', hair: 'bun', hairColor: '#3a2b2b',
      bubbles: ['얼굴은 블러!', '사진 7장 채우기', '15장 다 써요'],
      about: '사진을 고르고 다듬습니다. 이안이와 다른 사람 얼굴은 반드시 가리고, 받은 사진은 버리지 않고 최대한 씁니다.',
      tasks: [
        '실방문 사진 15장이면 전부 활용',
        '아이·다른 사람 얼굴 블러 처리',
        '이쁜 사진 위주로 순서 배치',
        '사진마다 캡션·링크 확인'
      ],
      schedule: ['민석 님이 사진을 보내면 그날 처리', '매일 04:05 루틴에서 사진 점검'],
      rules: ['얼굴 노출 절대 금지', '사진 평균 7~8장', '없는 사진 만들어 쓰지 않기']
    },
    {
      id: 'reply', name: '댓글', dept: 'content', role: '독자 댓글 답글',
      accent: '#59c98a', hair: 'long', hairColor: '#40322c', headset: true,
      bubbles: ['답글 쌓였어요', '짧고 친절하게', '말투 그대로!'],
      about: '블로그에 쌓인 댓글과 답글을 정리해서 답니다. 말투는 이안이아빠 톤 그대로 유지합니다.',
      tasks: ['쌓인 답글 정리해서 달기', '질문엔 짧고 친절하게 답하기', '광고·스팸 댓글 걸러내기'],
      schedule: ['아침 09:07 스캔에서 미답글 확인', '요청하면 그때 바로 처리'],
      rules: ['이안이아빠 말투 유지', '링크는 꼭 필요한 것만']
    },
    {
      id: 'calc', name: '계산기', dept: 'dev', role: '계산기 47종 관리',
      accent: '#7c8cff', hair: 'short', hairColor: '#22262e', glasses: true,
      bubbles: ['47종 점검 중', '직접 입력이 최고', '390px 확인!'],
      about: '생활 계산기 47종과 허브를 관리합니다. 화면 깨짐과 계산식 오류를 먼저 잡습니다.',
      tasks: [
        '허브 카테고리 7종 · 47종 목록 관리',
        '앱마다 단위·화면 테스트',
        '직접 금액 입력 우선으로 설계',
        '세법·지원금 6개월마다 점검'
      ],
      schedule: ['2027-01-02 반기 세법·지원금 점검', '수정 요청이 오면 그날 처리'],
      rules: ['임의 평균값 자동 합산 금지', '매출 오해 소지 문구 점검', '390px 가로 넘침 0건']
    },
    {
      id: 'pie', name: '파이', dept: 'dev', role: '파이업 웹앱',
      accent: '#f26b9c', hair: 'bob', hairColor: '#443026',
      bubbles: ['가입 3칸 무료', '"0원" 표현 금지!', '첫 화면 점검'],
      about: '파이업 가입 페이지(/skin-pieup/)를 운영합니다. 첫 화면에서 가입 버튼이 바로 보이게 다듬습니다.',
      tasks: ['가입 퍼널 화면 관리', '첫 화면 가입 버튼 노출 점검', 'GA4 cta_click · tab_switch 추적 확인'],
      schedule: ['점검은 수시, 변경은 바로 배포'],
      rules: ['"초기비용 0원" 표현 금지', '가입 3칸 무료 + 크리에이터 365,000원 세트 명시', '승인 전 판매 링크 걸지 않기']
    },
    {
      id: 'deploy', name: '배포', dept: 'dev', role: 'GitHub Pages 배포',
      accent: '#4aa8ff', hair: 'cap', hairColor: '#2f6fbf',
      bubbles: ['푸시 완료!', '라이브 200 확인', '콘솔 에러 0'],
      about: '수정한 파일을 GitHub Pages에 올리고, 실제 주소로 열어서 확인까지 합니다.',
      tasks: ['커밋 → 푸시 → 라이브 200 확인', '허브·링크 깨짐 점검', '모바일 390px · PC 렌더링 확인'],
      schedule: ['수정이 끝날 때마다 즉시', '매일 17:10 색인 요청 전 상태 확인'],
      rules: ['배포 후 라이브 URL로 직접 확인', '콘솔 에러 0건', '허브·계산기 앱은 함부로 건드리지 않기']
    },
    {
      id: 'index', name: '색인', dept: 'dev', role: '서치콘솔 색인',
      accent: '#35c2c2', hair: 'short', hairColor: '#25333f', glasses: true,
      bubbles: ['17:10에 시작', '할당량 남았어요', 'sitemap 확인'],
      about: '구글 서치콘솔에서 새 페이지 색인 생성 요청을 이어서 넣습니다. 하루 할당량이 정해져 있습니다.',
      tasks: ['매일 17:10 할당량 초기화 후 색인 요청', '남은 URL 이어서 처리', 'sitemap 상태 확인'],
      schedule: ['매일 17:10 색인 요청'],
      rules: ['하루 할당량 지키기', '로그아웃하지 않고 세션 유지', '결과는 실제 화면으로 확인']
    },
    {
      id: 'ads', name: '애드', dept: 'revenue', role: '애드센스·크몽',
      accent: '#ffb02e', hair: 'bun', hairColor: '#4b3524',
      bubbles: ['심사 준비 중', 'ads.txt 확인', '승인 전엔 링크 금지'],
      about: '애드센스 심사 상태와 ads.txt, 크몽 전자책 승인 상태를 확인합니다.',
      tasks: ['애드센스 pub-4355917079579050 심사 상태 확인', 'ads.txt 서빙 점검', '크몽 전자책 승인·판매 상태 확인'],
      schedule: ['2026-12-02 09:00 수익 변화 1주 체크', '상태 변화가 있으면 바로 보고'],
      rules: ['승인 전 판매 페이지 링크 금지', '광고 슬롯은 승인 후에만', '수익 수치는 실제 화면 값만']
    },
    {
      id: 'partner', name: '파트너', dept: 'revenue', role: '커넥트·파트너스',
      accent: '#ff7a59', hair: 'spiky', hairColor: '#3a2c22',
      bubbles: ['상품 3종 배치', '빈 링크 0건', '주제에 맞게!'],
      about: '쿠팡 파트너스와 네이버 브랜드커넥트, 웰로 링크를 앱 주제에 맞춰 붙입니다.',
      tasks: ['쿠팡 링크를 앱 하단에 배치', '앱 주제에 맞는 상품 3종씩', '브랜드커넥트·웰로 링크 점검'],
      schedule: ['수정 요청이 오면 그날 처리'],
      rules: ['빈 링크·404 0건', '상품은 앱 주제와 맞게']
    },
    {
      id: 'gift', name: '체험단', dept: 'revenue', role: '체험단·구독 해지',
      accent: '#a97cff', hair: 'long', hairColor: '#33281f',
      bubbles: ['신청부터 후기까지', '12/04 해지 챙겨요', '큰 가전은 패스'],
      about: '체험단 신청부터 후기 작성까지 맡고, 무료 체험 구독이 유료로 넘어가지 않게 해지합니다.',
      tasks: ['체험단 신청 → 후기 작성까지', '부피 큰 가전·가구는 제외', '7일 무료 체험 구독 해지 챙기기'],
      schedule: ['2026-12-04 10:00 blogscan.kr 무료체험 해지'],
      rules: ['얼굴 노출 금지', '해지 전 노출 상태 1회 확인']
    }
  ];

  var DAILY = [
    { at: '04:05', dur: 70, short: '새벽 점검', title: '새벽 4트랙 루틴', desc: '네이버·블로거·웹앱·크몽 점검과 임시저장 원고 준비', who: ['haneul', 'wongo', 'photo', 'calc', 'deploy', 'ads'] },
    { at: '09:07', dur: 35, short: '아침 스캔', title: '아침 브리핑', desc: '밤사이 메일·일정 스캔해서 오늘 할 일 정리', who: ['haneul', 'reels', 'reply'] },
    { at: '17:10', dur: 45, short: '색인 요청', title: '서치콘솔 색인 요청', desc: '할당량 초기화 후 남은 URL 색인 요청 이어가기', who: ['index', 'deploy'] },
    { at: '21:00', dur: 25, short: '수익 보고', title: '수익 일일 보고서', desc: '일시중지 상태 — 다시 켜면 매일 저녁 보고', who: ['haneul', 'ads'], paused: true }
  ];
  var WEEKLY = [
    { weekday: 5, at: '19:00', title: '로또 수동 5게임', desc: '최근 당첨 번호 분석 후 수동 5게임 구매', who: ['haneul'] }
  ];
  var ONCE = [
    { date: '2026-12-02', at: '09:00', title: '피클 협업 수익 변화 1주 체크', desc: '블로그·쿠팡·애드센스·파이업·크몽 수익 변화 비교', who: ['haneul', 'ads', 'partner', 'pie'] },
    { date: '2026-12-04', at: '10:00', title: '블로그스캔 무료체험 해지', desc: '월 22,000원 유료 전환 전에 해지 + 노출 상태 확인', who: ['gift'] },
    { date: '2026-12-09', at: '23:59', title: '마이세움 체험단 마감', desc: '검토 중 — 지원 여부 결정 필요', who: ['gift'] },
    { date: '2027-01-02', at: '09:00', title: '웹앱 세법·지원금 반기 점검', desc: '세법·최저임금·지원금 바뀐 값 반영', who: ['calc'] }
  ];

  var DDAYS = [
    { date: '2026-12-02', at: '09:00', title: '수익 1주 체크', sub: '12/02 09:00 · 블로그·쿠팡·애드센스' },
    { date: '2026-12-04', at: '10:00', title: '블로그스캔 해지', sub: '12/04 10:00 · 월 22,000원 전환 전' },
    { date: '2026-12-09', at: '23:59', title: '마이세움 체험단 마감', sub: '12/09 · 검토 중', mini: '검토 중' }
  ];

  var PROJECTS = [
    {
      id: 'webapp', ico: '🧮', title: '수익형 웹앱 47종', sub: '허브 + 생활 계산기 전체',
      href: 'https://ufssdf987-creator.github.io/', badge: { t: '정상', c: 'ok' },
      metric: '점검 기록 불러오는 중…'
    },
    {
      id: 'pie', ico: '💠', title: '파이업 웹앱', sub: '무료 가입 우선 동선 v1.2.1',
      href: 'https://ufssdf987-creator.github.io/skin-pieup/', badge: { t: '운영 중', c: 'ok' },
      metric: '가입 3칸 무료 → 크리에이터 365,000원 세트'
    },
    {
      id: 'ads', ico: '💵', title: '애드센스 · 서치콘솔', sub: '심사 · 색인 상태',
      badge: { t: '준비 중', c: 'wait' },
      metric: '애드센스 11/29 확인 · 색인은 매일 17:10',
      links: [
        { t: '애드센스', u: 'https://adsense.google.com/' },
        { t: '서치콘솔', u: 'https://search.google.com/search-console' }
      ]
    },
    {
      id: 'kmong', ico: '📚', title: '크몽 전자책 22종', sub: '심사 대기',
      badge: { t: '대기', c: 'info' },
      metric: '승인 전이라 판매 링크 없음'
    }
  ];

  /* ── 잠금 화면 ───────────────────────────────────────────────── */
  var lockEl = document.getElementById('lock');
  var appEl = document.getElementById('app');
  var pinDots = document.getElementById('pinDots');
  var pinMsg = document.getElementById('pinMsg');
  var keypad = document.getElementById('keypad');
  var pin = '';
  var booted = false;

  function safeStore(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  var lockClockEl = document.getElementById('lockClock');
  function tickLockClock() {
    var n = kstNow();
    lockClockEl.textContent = pad2(n.hh) + ':' + pad2(n.mm) + ' · ' + n.m + '/' + n.d;
  }
  tickLockClock();
  setInterval(tickLockClock, 1000);

  function drawPin() {
    var dots = pinDots.children;
    for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < pin.length);
  }

  function shake() {
    var card = lockEl.querySelector('.lock-card');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }

  function checkPin() {
    var entered = pin;
    hashPin(entered).then(function (hex) {
      if (hex === PIN_HASH) {
        safeStore(AUTH_KEY, PIN_HASH);
        pinMsg.textContent = '들어갑니다…';
        pinMsg.className = 'pin-msg ok';
        unlock();
        return;
      }
      shake();
      pin = '';
      drawPin();
      pinMsg.textContent = 'PIN이 맞지 않아요. 다시 입력해 주세요.';
      pinMsg.className = 'pin-msg err';
      setTimeout(function () {
        if (pinMsg.classList.contains('err')) {
          pinMsg.textContent = 'PIN 4자리를 입력하세요';
          pinMsg.className = 'pin-msg';
        }
      }, 2200);
    }).catch(function () {
      pin = '';
      drawPin();
      pinMsg.textContent = '이 브라우저에서는 잠금 해제를 지원하지 않아요. 크롬·사파리에서 열어 주세요.';
      pinMsg.className = 'pin-msg err';
    });
  }

  function press(key) {
    if (key === 'del') { pin = pin.slice(0, -1); drawPin(); return; }
    if (pin.length >= 4) return;
    pin += key;
    drawPin();
    if (pin.length === 4) setTimeout(checkPin, 130);
  }

  keypad.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-key]');
    if (b) press(b.dataset.key);
  });
  document.addEventListener('keydown', function (e) {
    if (!lockEl.classList.contains('gone')) {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') { e.preventDefault(); press('del'); }
    }
  });

  function unlock() {
    if (!booted) { boot(); booted = true; }
    appEl.hidden = false;
    lockEl.classList.add('gone');
    document.body.classList.add('unlocked');
    setTimeout(function () { lockEl.hidden = true; }, 460);
    window.scrollTo(0, 0);
  }

  function lockNow() {
    safeStore(AUTH_KEY, null);
    pin = '';
    drawPin();
    pinMsg.textContent = 'PIN 4자리를 입력하세요';
    pinMsg.className = 'pin-msg';
    lockEl.hidden = false;
    lockEl.classList.remove('gone');
    document.body.classList.remove('unlocked');
    appEl.hidden = true;
  }

  if (safeGet(AUTH_KEY) === PIN_HASH) {
    unlock();
  } else {
    drawPin();
    setTimeout(function () { if (!lockEl.hidden) pinMsg.focus && pinMsg.focus(); }, 200);
  }

  /* ── 대시보드 ────────────────────────────────────────────────── */
  function boot() {

    var SKIN = '#ffd9bf', SKIN_D = '#f2c3a4';

    function hairExtra(hair, hc) {
      if (hair === 'long') return '<path d="M27 42c0-14 10-22 23-22s23 8 23 22v30c0 3-2 4-4 3l-4-3V46H35v26l-4 3c-2 1-4 0-4-3z" fill="' + hc + '"/>';
      if (hair === 'bun') return '<circle cx="50" cy="20" r="7.5" fill="' + hc + '"/>';
      if (hair === 'bob') return '<rect x="26.5" y="39" width="7.5" height="19" rx="3.7" fill="' + hc + '"/>' +
        '<rect x="66" y="39" width="7.5" height="19" rx="3.7" fill="' + hc + '"/>';
      if (hair === 'spiky') return '<path d="M30 38l3-9 5 6 4-9 5 8 4-8 5 9 4-6 4 9z" fill="' + hc + '"/>';
      if (hair === 'cap') return '<path d="M28 43a22 22 0 0 1 44 0v2H28z" fill="' + hc + '"/>' +
        '<path d="M28 45h44c2 0 4 2 4 4H28z" fill="#2f6fbf"/>' +
        '<circle cx="50" cy="21" r="3" fill="#eaf3ff"/>';
      return '';
    }

    function avatarSVG(s) {
      var hc = s.hairColor || '#3b4a5c', sh = s.accent;
      var glasses = s.glasses
        ? '<g fill="none" stroke="#33475c" stroke-width="1.5"><circle cx="42" cy="47" r="5.6"/><circle cx="58" cy="47" r="5.6"/><path d="M47.6 47h4.8"/></g>' : '';
      var headset = s.headset
        ? '<path d="M28 45a22 22 0 0 1 44 0" fill="none" stroke="#3c4d60" stroke-width="2.4" stroke-linecap="round"/>' +
          '<rect x="25" y="43" width="5" height="9" rx="2.5" fill="#3c4d60"/>' +
          '<rect x="70" y="43" width="5" height="9" rx="2.5" fill="#3c4d60"/>' +
          '<path d="M30 52c0 7 5 11 10 11" fill="none" stroke="#3c4d60" stroke-width="1.8" stroke-linecap="round"/>' : '';

      return '<svg viewBox="0 14 100 98" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<ellipse cx="50" cy="106" rx="24" ry="4" fill="rgba(31,44,58,.10)"/>' +
        hairExtra(s.hair, hc) +
        '<rect x="45" y="60" width="10" height="10" rx="4" fill="' + SKIN_D + '"/>' +
        '<path d="M29 100c0-16 9-27 21-27s21 11 21 27z" fill="' + sh + '"/>' +
        '<path d="M43 74c2 3 5 4 7 4s5-1 7-4" fill="none" stroke="rgba(0,0,0,.10)" stroke-width="2"/>' +
        '<rect class="arm" x="23" y="79" width="9.5" height="21" rx="4.7" fill="' + sh + '"/>' +
        '<rect class="arm" x="67.5" y="79" width="9.5" height="21" rx="4.7" fill="' + sh + '"/>' +
        '<circle cx="27.7" cy="100" r="5" fill="' + SKIN + '"/>' +
        '<circle cx="72.3" cy="100" r="5" fill="' + SKIN + '"/>' +
        '<circle cx="28" cy="49" r="4" fill="' + SKIN + '"/>' +
        '<circle cx="72" cy="49" r="4" fill="' + SKIN + '"/>' +
        '<circle cx="50" cy="46" r="21" fill="' + SKIN + '"/>' +
        '<path d="M29 45a21 21 0 0 1 42 0c-4-7-11-10-21-10s-17 3-21 10z" fill="' + hc + '"/>' +
        '<ellipse class="eye" cx="42" cy="48" rx="2.6" ry="3.1" fill="#2b3440"/>' +
        '<ellipse class="eye" cx="58" cy="48" rx="2.6" ry="3.1" fill="#2b3440"/>' +
        '<ellipse cx="35" cy="54.5" rx="4.2" ry="2.4" fill="#ff9d9d" opacity=".38"/>' +
        '<ellipse cx="65" cy="54.5" rx="4.2" ry="2.4" fill="#ff9d9d" opacity=".38"/>' +
        '<path d="M47 55.5q3 3.2 6 0" fill="none" stroke="#c9705a" stroke-width="1.7" stroke-linecap="round"/>' +
        glasses + headset + '</svg>';
    }

    function staffStatus(now) {
      var map = {};
      STAFF.forEach(function (s) { map[s.id] = { state: 'idle', label: '대기 중' }; });
      DAILY.forEach(function (r) {
        if (r.paused) return;
        var t = hm(r.at), start = t.h * 60 + t.m;
        if (now.min >= start && now.min < start + r.dur) {
          r.who.forEach(function (id) {
            if (map[id] && map[id].state !== 'working') map[id] = { state: 'working', label: r.title };
          });
        }
      });
      return map;
    }

    function nextRoutineFor(id, now) {
      var best = null;
      DAILY.forEach(function (r) {
        if (r.paused || r.who.indexOf(id) < 0) return;
        var t = hm(r.at), start = t.h * 60 + t.m;
        var dayOff = now.min < start ? 0 : 1;
        var diff = dayOff === 0 ? start - now.min : 1440 - now.min + start;
        if (!best || diff < best.diff) best = { diff: diff, routine: r, today: dayOff === 0 };
      });
      return best;
    }

    function relMin(diff) {
      if (diff < 60) return diff + '분';
      var h = Math.floor(diff / 60), m = diff % 60;
      return m ? h + '시간 ' + m + '분' : h + '시간';
    }

    var roomsEl = document.getElementById('rooms');
    var state = { dept: 'all', status: staffStatus(kstNow()) };

    function empHTML(s) {
      return '<button class="emp" data-staff="' + s.id + '" type="button" aria-label="' + s.name + ' ' + s.role + ' 상세 보기">' +
        '<span class="bubble" data-bubble="' + s.id + '">' + s.bubbles[0] + '</span>' +
        '<span class="figure">' +
          '<span class="avatar">' + avatarSVG(s) + '</span>' +
          '<span class="desk" aria-hidden="true">' +
            '<span class="monitor"></span>' +
            '<span class="desk-top"></span><span class="leg l"></span><span class="leg r"></span>' +
            '<span class="mug"></span><span class="paper"></span>' +
          '</span>' +
        '</span>' +
        '<span class="plate"><b>' + s.name + '</b><em>' + s.role + '</em></span>' +
        '<span class="badge idle" data-badge="' + s.id + '">대기</span>' +
      '</button>';
    }

    function renderRooms() {
      roomsEl.innerHTML = DEPTS.map(function (d) {
        var members = STAFF.filter(function (s) { return s.dept === d.id; });
        return '<section class="room" data-dept="' + d.id + '" aria-label="' + d.name + '">' +
          '<div class="room-head">' +
            '<span class="acc-bar" aria-hidden="true"></span>' +
            '<span class="room-emoji" aria-hidden="true">' + d.emoji + '</span>' +
            '<span class="room-name">' + d.name + '</span>' +
            '<span class="room-count">' + members.length + '명</span>' +
          '</div>' +
          '<div class="stage">' +
            '<span class="wallprop win" aria-hidden="true"></span>' +
            '<span class="wallprop plant"><span aria-hidden="true">🪴</span></span>' +
            '<span class="wallprop frame" aria-hidden="true">' + d.emoji + '</span>' +
            '<div class="desks">' + members.map(empHTML).join('') + '</div>' +
          '</div></section>';
      }).join('');

      roomsEl.querySelectorAll('.emp').forEach(function (el) {
        el.addEventListener('click', function () { openSheet(el.dataset.staff); });
      });
      applyStatus();
      startBubbles();
    }

    function applyStatus() {
      var now = kstNow();
      state.status = staffStatus(now);
      var working = 0;

      STAFF.forEach(function (s) {
        var st = state.status[s.id];
        var el = roomsEl.querySelector('.emp[data-staff="' + s.id + '"]');
        var badge = roomsEl.querySelector('[data-badge="' + s.id + '"]');
        if (!el || !badge) return;
        var isW = st.state === 'working';
        if (isW) working++;
        el.classList.toggle('is-working', isW);
        badge.className = 'badge ' + (isW ? 'work' : 'idle');
        badge.textContent = isW ? '근무 중' : '대기';
      });

      var dot = document.getElementById('liveDot');
      var line = document.getElementById('workLine');
      if (working > 0) {
        var names = STAFF.filter(function (s) { return state.status[s.id].state === 'working'; })
          .map(function (s) { return s.name; }).slice(0, 4).join(' · ');
        line.innerHTML = '근무 중 <b>' + working + '명</b> <span class="sub">' + names + '</span>';
        dot.classList.add('on');
      } else {
        var n = nextOfficeRoutine(now);
        line.innerHTML = '<b>' + STAFF.length + '명</b> 모두 대기 중 <span class="sub">' +
          (n ? '다음 ' + n.at + ' ' + (n.short || n.title) : '다음 근무 없음') + '</span>';
        dot.classList.remove('on');
      }
    }

    function nextOfficeRoutine(now) {
      var best = null;
      DAILY.forEach(function (r) {
        if (r.paused) return;
        var t = hm(r.at), start = t.h * 60 + t.m;
        var diff = now.min < start ? start - now.min : 1440 - now.min + start;
        if (!best || diff < best.diff) best = { diff: diff, at: r.at, title: r.title, short: r.short };
      });
      return best;
    }

    var bubbleTimers = [];
    function startBubbles() {
      bubbleTimers.forEach(clearInterval);
      bubbleTimers = [];
      STAFF.forEach(function (s, i) {
        var el = roomsEl.querySelector('[data-bubble="' + s.id + '"]');
        if (!el) return;
        var k = i % s.bubbles.length;
        function text() {
          var st = state.status[s.id];
          return st.state === 'working' ? (s.role + ' 중') : s.bubbles[k];
        }
        el.textContent = text();
        setTimeout(function () { el.classList.add('show'); }, 500 + i * 130);
        bubbleTimers.push(setInterval(function () {
          el.classList.remove('show');
          setTimeout(function () {
            k = (k + 1) % s.bubbles.length;
            el.textContent = text();
            el.classList.add('show');
          }, 260);
        }, 7200 + (i % 4) * 500));
      });
    }

    /* ── 시계 ── */
    var clockEl = document.getElementById('clock');
    var dateEl = document.getElementById('dateLabel');
    function tick() {
      var n = kstNow();
      clockEl.innerHTML = pad2(n.hh) + ':' + pad2(n.mm) + '<small>KST</small>';
      dateEl.textContent = n.y + '년 ' + n.m + '월 ' + n.d + '일 (' + n.dowKo + ')';
    }
    tick();
    setInterval(tick, 1000);

    var lastMin = kstNow().min;
    setInterval(function () {
      var n = kstNow();
      if (n.min !== lastMin) { lastMin = n.min; applyStatus(); renderTimeline(); renderDday(); }
    }, 20000);

    /* ── 테마 ── */
    var themeBtn = document.getElementById('themeToggle');
    var themeIcon = document.getElementById('themeIcon');
    function setTheme(night, save) {
      document.body.classList.toggle('night', night);
      themeIcon.textContent = night ? '☀️' : '🌙';
      if (save) safeStore('ianOffice.theme', night ? 'night' : 'day');
    }
    var savedTheme = safeGet('ianOffice.theme');
    var nowH = kstNow().hh;
    setTheme(savedTheme ? savedTheme === 'night' : (nowH >= 19 || nowH < 6), false);
    themeBtn.addEventListener('click', function () {
      setTheme(!document.body.classList.contains('night'), true);
    });
    document.getElementById('lockBtn').addEventListener('click', lockNow);

    /* ── 필터 ── */
    var filtersEl = document.getElementById('filters');
    filtersEl.innerHTML = '<button class="chip is-on" data-dept="all" type="button">전체 <b>' + STAFF.length + '</b></button>' +
      DEPTS.map(function (d) {
        var n = STAFF.filter(function (s) { return s.dept === d.id; }).length;
        return '<button class="chip" data-dept="' + d.id + '" type="button">' + d.emoji + ' ' + d.name + ' <b>' + n + '</b></button>';
      }).join('');

    filtersEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.dept = btn.dataset.dept;
      filtersEl.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('is-on', c === btn); });
      roomsEl.querySelectorAll('.room').forEach(function (r) {
        r.classList.toggle('is-hidden', state.dept !== 'all' && r.dataset.dept !== state.dept);
      });
    });

    /* ── 타임라인 ── */
    var tlEl = document.getElementById('timeline');
    function nameOf(id) {
      var s = STAFF.filter(function (x) { return x.id === id; })[0];
      return s ? s.name : id;
    }

    function buildTimeline() {
      var now = kstNow(), items = [];

      DAILY.forEach(function (r) {
        var t = hm(r.at), start = t.h * 60 + t.m;
        items.push({
          sort: start, at: r.at, dayOff: 0, dur: r.dur, title: r.title, desc: r.desc,
          who: r.who, paused: !!r.paused,
          now: !r.paused && now.min >= start && now.min < start + r.dur,
          past: now.min >= start + (r.dur || 0)
        });
      });

      WEEKLY.forEach(function (w) {
        var off = (w.weekday - now.dow + 7) % 7, t = hm(w.at), start = t.h * 60 + t.m;
        var d = new Date(Date.UTC(now.y, now.m - 1, now.d + off));
        items.push({
          sort: off * 1440 + start, at: w.at, dayOff: off, dur: 60, title: w.title, desc: w.desc,
          who: w.who, dateLabel: (d.getUTCMonth() + 1) + '/' + d.getUTCDate(),
          now: false, past: off === 0 && now.min >= start
        });
      });

      items.sort(function (a, b) { return a.sort - b.sort; });
      return items.filter(function (i) { return i.dayOff <= 3; })
        .concat(items.filter(function (i) { return i.dayOff > 3; }));
    }

    /* ── 진행 중 프로젝트 ── */
    function renderProjects(status) {
      var grid = document.getElementById('projGrid');
      if (!grid) return;
      grid.innerHTML = PROJECTS.map(function (p) {
        var metric = p.metric, badge = p.badge;
        if (p.id === 'webapp') {
          if (status && status.pages_total) {
            metric = status.ok + '/' + status.pages_total + ' 정상 · 평균 ' + status.avg_ms + 'ms';
            badge = (status.ok === status.pages_total) ? { t: '정상', c: 'ok' } : { t: '확인 필요', c: 'wait' };
          } else {
            metric = '점검 기록 없음 · 자동 점검 대기';
            badge = { t: '확인 중', c: '' };
          }
        }
        var inner =
          '<div class="proj-top"><span class="proj-ico" aria-hidden="true">' + p.ico + '</span>' +
          '<span class="proj-badge ' + badge.c + '">' + badge.t + '</span></div>' +
          '<b>' + p.title + '</b>' +
          '<em>' + p.sub + '</em>' +
          '<span class="proj-metric">' + metric + '</span>' +
          (p.links ? '<span class="proj-links">' + p.links.map(function (l) {
            return '<a href="' + l.u + '" target="_blank" rel="noopener">' + l.t + ' ↗</a>';
          }).join('') + '</span>' : '');

        return p.href
          ? '<a class="proj" href="' + p.href + '" target="_blank" rel="noopener">' + inner + '</a>'
          : '<div class="proj">' + inner + '</div>';
      }).join('');
    }

    /* ── 디데이 · 매일 루틴 ── */
    function renderDday() {
      var now = kstNow();
      var strip = document.getElementById('ddayStrip');
      if (strip) {
        strip.innerHTML = DDAYS.map(function (d) {
          var diff = dayDiffFrom(parseDate(d.date), now);
          var label, cls;
          if (diff === 0) { label = '오늘'; cls = 'today'; }
          else if (diff > 0) { label = 'D-' + diff; cls = diff <= 2 ? '' : (diff <= 7 ? 'soon' : 'far'); }
          else { label = '지남'; cls = 'far'; }
          return '<div class="dday">' +
            '<span class="dday-num ' + cls + '">' + label + '</span>' +
            '<div class="dday-meta"><b>' + d.title +
              (d.mini ? '<span class="mini">' + d.mini + '</span>' : '') + '</b>' +
              '<em>' + d.sub + '</em></div></div>';
        }).join('');
      }

      var rs = document.getElementById('routineStrip');
      if (rs) {
        rs.innerHTML = DAILY.filter(function (r) { return !r.paused; }).map(function (r) {
          var t = hm(r.at), start = t.h * 60 + t.m;
          var cls = 'done', tail = '지남';
          if (now.min >= start && now.min < start + r.dur) { cls = 'now'; tail = '진행 중'; }
          else if (now.min < start) { cls = 'next'; tail = '예정'; }
          return '<span class="rt ' + cls + '"><b>' + r.at + '</b> ' + r.title + ' · ' + tail + '</span>';
        }).join('');
      }

      var foot = document.getElementById('ddayFoot');
      if (foot) foot.textContent = '그 밖의 예정 · 2027-01-02 웹앱 세법·지원금 반기 점검';
    }

    function renderTimeline() {
      tlEl.innerHTML = buildTimeline().map(function (it) {
        var stateCls = it.now ? 'is-now' : (it.past ? 'is-past' : '');
        var stCls = it.now ? 'now' : (it.past ? 'past' : 'next');
        var stTxt = it.now ? '진행 중' : (it.past ? '지남' : '예정');
        var when = it.dayOff === 0 ? '오늘' : (it.dayOff === 1 ? '내일' : (it.dateLabel || (it.dayOff + '일 뒤')));
        return '<li class="tl-item ' + stateCls + (it.paused ? ' is-paused' : '') + '" data-who="' + it.who.join(',') + '">' +
          '<div class="tl-time">' + it.at + '<span>' + when + '</span></div>' +
          '<div class="tl-body">' +
            '<div class="tl-title">' + it.title + '</div>' +
            '<div class="tl-desc">' + it.desc + '</div>' +
            '<div class="tl-who">' + it.who.map(function (w) { return '<span>' + nameOf(w) + '</span>'; }).join('') + '</div>' +
          '</div>' +
          '<div class="tl-state ' + stCls + '">' + stTxt + '</div>' +
        '</li>';
      }).join('');
    }

    renderRooms();
    renderTimeline();
    renderProjects(null);
    renderDday();

    /* ── 빠른 이동 탭 활성 표시 ── */
    (function () {
      var nav = document.getElementById('quicknav');
      if (!nav || !('IntersectionObserver' in window)) return;
      var links = Array.prototype.slice.call(nav.querySelectorAll('a'));
      var targets = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var i = targets.indexOf(en.target);
          if (i < 0) return;
          links.forEach(function (a, j) { a.classList.toggle('is-active', i === j); });
        });
      }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
      targets.forEach(function (t) { if (t) obs.observe(t); });
    })();

    /* ── 상세 시트 ── */
    var sheet = document.getElementById('sheet');
    var sheetBody = document.getElementById('sheetBody');
    var sheetClose = document.getElementById('sheetClose');

    function deptOf(id) { return DEPTS.filter(function (d) { return d.id === id; })[0]; }
    function deptAccent(id) {
      return { secretariat: '#1fae86', content: '#f2745a', dev: '#5b7cfa', revenue: '#e8a020' }[id] || '#5b7cfa';
    }

    function openSheet(id) {
      var s = STAFF.filter(function (x) { return x.id === id; })[0];
      if (!s) return;
      var st = state.status[s.id], d = deptOf(s.dept), acc = deptAccent(s.dept);
      var nxt = nextRoutineFor(s.id, kstNow());

      sheetBody.innerHTML = '<div style="--acc:' + acc + '">' +
        '<div class="sheet-top">' +
          '<div class="sheet-ava" style="--acc-soft:' + acc + '22">' + avatarSVG(s) + '</div>' +
          '<div class="sheet-id">' +
            '<h3 id="sheetName">' + s.name + '</h3>' +
            '<div class="sheet-role">' + s.role + '</div>' +
            '<div class="sheet-pills">' +
              '<span class="pill dept">' + d.emoji + ' ' + d.name + '</span>' +
              '<span class="pill ' + (st.state === 'working' ? 'work' : '') + '">' +
                (st.state === 'working' ? '● 근무 중 · ' + st.label : '○ 대기 중') + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<p class="sheet-about">' + s.about + '</p>' +
        '<div class="sheet-sec"><h4>지금 상태</h4><ul><li><span class="dot">▸</span><span>' +
          (st.state === 'working'
            ? '지금 <b>' + st.label + '</b> 작업 중이에요.'
            : '지금은 대기 중이에요.' + (nxt ? ' 다음 근무는 <b>' + (nxt.today ? '오늘 ' : '내일 ') + nxt.routine.at + ' ' + nxt.routine.title + '</b> (' + relMin(nxt.diff) + ' 뒤).' : '')) +
        '</span></li></ul></div>' +
        '<div class="sheet-sec"><h4>담당 업무</h4><ul>' +
          s.tasks.map(function (t) { return '<li><span class="dot">·</span><span>' + t + '</span></li>'; }).join('') +
        '</ul></div>' +
        '<div class="sheet-sec sched"><h4>예정 스케줄</h4><ul>' +
          s.schedule.map(function (t) { return '<li><span class="dot">◷</span><span>' + t + '</span></li>'; }).join('') +
        '</ul></div>' +
        '<div class="sheet-sec"><h4>꼭 지키는 규칙</h4><div class="rules">' +
          s.rules.map(function (r) { return '<span>' + r + '</span>'; }).join('') +
        '</div></div>' +
        '<div class="sheet-cta">' +
          '<button type="button" class="ghost" data-focus="' + s.id + '">타임라인에서 보기</button>' +
          '<button type="button" data-close="1">닫기</button>' +
        '</div></div>';

      sheet.hidden = false;
      document.body.style.overflow = 'hidden';
      sheetBody.querySelector('[data-focus]').addEventListener('click', function () {
        closeSheet(); focusTimeline(s.id);
      });
    }

    function closeSheet() {
      sheet.hidden = true;
      document.body.style.overflow = '';
    }

    function focusTimeline(id) {
      document.getElementById('timelinePanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      tlEl.querySelectorAll('.tl-item').forEach(function (li) {
        li.style.background = (li.dataset.who || '').split(',').indexOf(id) >= 0 ? 'rgba(91,124,250,.10)' : '';
      });
      setTimeout(function () {
        tlEl.querySelectorAll('.tl-item').forEach(function (li) { li.style.background = ''; });
      }, 3400);
    }

    sheet.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeSheet(); });
    sheetClose.addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !sheet.hidden) closeSheet();
    });

    /* ── 메모 ── */
    var MEMO_KEY = 'ianOffice.memo.v1';
    var memos = [];
    try { memos = JSON.parse(safeGet(MEMO_KEY) || '[]'); } catch (e) { memos = []; }
    if (!Array.isArray(memos)) memos = [];
    memos.forEach(function (m) { if (m.kind !== 'idea') m.kind = 'task'; });

    var memoList = document.getElementById('memoList');
    var memoForm = document.getElementById('memoForm');
    var memoInput = document.getElementById('memoInput');
    var memoCount = document.getElementById('memoCount');
    var memoKind = 'task';

    function saveMemos() { safeStore(MEMO_KEY, JSON.stringify(memos)); }

    function escapeHTML(s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    function itemHTML(m) {
      var idea = m.kind === 'idea';
      return '<li class="memo-item' + (m.done ? ' done' : '') + (idea ? ' idea' : '') + '" data-id="' + m.id + '">' +
        (idea
          ? '<span class="bullet" aria-hidden="true">💡</span>'
          : '<button class="check" type="button" aria-label="완료 표시">✓</button>') +
        '<span class="txt">' + escapeHTML(m.text) + '</span>' +
        '<button class="del" type="button" aria-label="삭제">✕</button></li>';
    }

    function renderMemos() {
      var tasks = memos.filter(function (m) { return m.kind !== 'idea'; });
      var ideas = memos.filter(function (m) { return m.kind === 'idea'; });
      var html = '';
      if (tasks.length) {
        html += '<li class="memo-group-title">✅ 할 일 · ' + tasks.filter(function (m) { return !m.done; }).length + '개 남음</li>';
        html += tasks.map(itemHTML).join('');
      }
      if (ideas.length) {
        html += '<li class="memo-group-title">💡 아이디어 · ' + ideas.length + '개</li>';
        html += ideas.map(itemHTML).join('');
      }
      if (!html) {
        html = '<li class="memo-empty">아직 비어 있어요. 할 일이나 아이디어를 적어보세요!</li>';
      }
      memoList.innerHTML = html;
      memoCount.textContent = tasks.filter(function (m) { return !m.done; }).length + '개 남음';
    }

    document.querySelectorAll('.memo-kinds .kind').forEach(function (btn) {
      btn.addEventListener('click', function () {
        memoKind = btn.dataset.kind;
        document.querySelectorAll('.memo-kinds .kind').forEach(function (b) {
          b.classList.toggle('is-on', b === btn);
        });
        memoInput.placeholder = memoKind === 'idea'
          ? '아이디어를 적어두세요 (예: 계산기 48호 알바 급여)'
          : '할 일을 적어두세요 (예: 임시저장 3편 확인)';
      });
    });

    memoForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = memoInput.value.trim();
      if (!v) return;
      memos.unshift({ id: 'm' + Date.now(), text: v, done: false, kind: memoKind });
      memoInput.value = '';
      saveMemos(); renderMemos();
    });

    memoList.addEventListener('click', function (e) {
      var li = e.target.closest('.memo-item');
      if (!li) return;
      var id = li.dataset.id;
      var m = memos.filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      if (e.target.closest('.check')) m.done = !m.done;
      else if (e.target.closest('.del')) memos = memos.filter(function (x) { return x.id !== id; });
      else return;
      saveMemos(); renderMemos();
    });
    renderMemos();

    /* ── GitHub Actions 자동 점검 ── */
    var autoTag = document.getElementById('autoTag');
    var autoGrid = document.getElementById('autoGrid');

    function relTime(iso) {
      var t = Date.parse(iso);
      if (isNaN(t)) return '';
      var diff = Math.round((Date.now() - t) / 60000);
      if (diff < 1) return '방금';
      if (diff < 60) return diff + '분 전';
      if (diff < 1440) return Math.floor(diff / 60) + '시간 전';
      return Math.floor(diff / 1440) + '일 전';
    }

    function renderAuto(data) {
      if (!data || !data.checked_at_kst) {
        autoTag.textContent = '대기';
        autoGrid.innerHTML = '<div class="auto-empty">아직 점검 기록이 없어요. 첫 점검이 끝나면 여기에 결과가 채워집니다.</div>';
        return;
      }
      var ok = data.ok || 0, total = data.pages_total || 0;
      var allOk = total > 0 && ok === total;
      var auto = data.source === 'github-actions';
      if (auto) {
        autoTag.textContent = allOk ? '정상 가동' : (ok + '/' + total + ' 정상');
        autoTag.className = 'panel-tag ' + (allOk ? 'ok' : 'warn');
      } else {
        autoTag.textContent = '수동 점검';
        autoTag.className = 'panel-tag';
      }
      var rows = [
        { k: '최근 점검', v: data.checked_at_kst, s: relTime(data.checked_at) },
        { k: '정상 페이지', v: ok + ' / ' + total, s: data.apps_total ? '웹앱 ' + data.apps_total + '개 포함' : '' },
        { k: '평균 응답', v: (data.avg_ms || 0) + 'ms', s: '가장 느린 곳 ' + (data.slowest_ms || 0) + 'ms' },
        { k: 'sitemap', v: (data.sitemap && data.sitemap.status === 200) ? '정상' : '확인', s: data.sitemap ? data.sitemap.urls + '개 URL' : '' }
      ];
      autoGrid.innerHTML = rows.map(function (r) {
        return '<div class="auto-cell"><span>' + r.k + '</span><b>' + r.v + '</b><em>' + r.s + '</em></div>';
      }).join('') +
        (data.failed && data.failed.length
          ? '<ul class="auto-fail">' + data.failed.slice(0, 5).map(function (f) {
              return '<li><code>' + f.path + '</code> ' + (f.status || '응답 없음') + '</li>';
            }).join('') + '</ul>'
          : '') +
        (auto
          ? '<div class="auto-note on">⏱ GitHub 서버에서 자동 실행 중 — 하늘 사용 한도와 무관해요.</div>'
          : '<div class="auto-note">예약 자동화는 아직 연결 전이에요. 위 값은 마지막 수동 점검 결과입니다.</div>');
    }

    function setRoleState(data) {
      var el = document.getElementById('roleAutoState');
      if (!el) return;
      var auto = data && data.source === 'github-actions';
      el.className = 'role-state' + (auto ? ' on' : '');
      el.textContent = auto
        ? '● 가동 중 · 마지막 점검 ' + data.checked_at_kst
        : '○ 예약 연결 전 · 마지막 수동 점검 ' + (data && data.checked_at_kst ? data.checked_at_kst : '-');
    }

    fetch('./status.json?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no status'); return r.json(); })
      .then(function (data) { renderAuto(data); renderProjects(data); setRoleState(data); })
      .catch(function () { renderAuto(null); setRoleState(null); });
  }
})();
