/*!
 * app.js — 파이업 부업 가이드 (등급표 · 체크리스트 · FAQ · 실적 인증 · 팝업 · 하단 고정 바)
 * 데이터 기준일: 2026-11-27 (파이업 공식몰 판매 페이지, 운영 원칙·크리에이터 안내)
 */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};

  /* GA4 이벤트 — 배포 빌드(deploy/build_site.py)가 넣는 gtag 설정을 그대로 쓰고,
     여기서는 이벤트만 보냅니다. gtag 가 없으면(로컬 미리보기·차단) 조용히 건너뜁니다. */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* 측정 실패는 화면 동작에 영향 없음 */ }
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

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
    '활동기여 기준과 7일 정산 사이클을 확인할 수 있다',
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
      '아닙니다. 카톡 오픈채팅으로 추천 링크를 안내받아 이메일·비밀번호 3칸으로 끝나는 1단계이고, 적립은 세트 365,000원 결제 후 크리에이터 신청·승인이 완료된 날부터 시작됩니다. 가입만 한 계정은 0원입니다.'],
    ['크리에이터 세트 365,000원은 가입비인가요?',
      '아닙니다. 8종 중 1세트를 고르는 상품이고, 어느 세트든 화장품 구성과 AI 프로그램 2종, 1,000P가 함께 들어 있으며 값은 모두 365,000원입니다. 1인 1회, 계정당 1세트만 살 수 있고 가입비·교육비·유지비는 없습니다.'],
    ['파이업은 다단계인가요?',
      '직접 소개한 1단계까지만 계산합니다. 내가 소개한 분이 다시 소개해도 그 실적은 반영되지 않고(전산에 집계 기능 자체가 없습니다), 소개한 분의 구매도 첫 결제 후 180일 안의 금액만 등급 세트로 환산됩니다.'],
    ['돈을 넣으면 돌려받는 구조인가요?',
      '아닙니다. 성과 보상 구조이고, 베이직 등급 장려금은 1인당 누적 35만 원에서 지급이 멈춥니다. 시작 등급은 신청 시점의 조건에 따라 베이직·스타터·아마추어 등으로 달라지고, 장려금은 매일 플랫폼 매출과 인원에 따라 달라집니다.'],
    ['적립은 언제 확정되고 언제 출금되나요?',
      '매출이 생긴 날부터 7일 뒤인 8일차 0시에 확정됩니다(화요일 매출이면 다음 주 화요일). 확정된 금액은 10,000원 단위로 신청하고, 월~일 신청분은 다음 주 금요일에 3.3%를 떼고 입금됩니다.'],
    ['게시물 홍보기여는 주 1회만 인정되나요?',
      '2026-12-30부터 게시물 홍보기여(글 주소 제출)는 주 1회(한 주에 1번)만 인정됩니다. 12/28~29 제출 건은 세지 않고 12/30부터 셉니다. 안 쓴 횟수는 이월돼 다음 주 2회, 10주를 안 쓰면 10회까지 쌓여 나중에 몰아서 쓸 수 있고, 반려돼도 그 주 횟수는 깎이지 않습니다. 이번 주 쓸 수 있는 횟수는 기여 인증 페이지 맨 위 ‘이번 주 쓸 수 있는 링크 기여 N회’에서 확인합니다. 나머지 4가지(홍보 도구·재구매·크리에이터 세트·신규 소비자)는 날마다 인정됩니다.'],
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

  /* ── 하단 고정 카톡 오픈채팅 바 ──────────────────────────────────────── */
  function initStickyCta() {
    var bar = $('#stickyCta');
    if (!bar) return;
    var shown = false;
    var footVisible = false;
    var hero = $('.hero');
    var foot = $('.footcta');

    function triggerY() {
      // v1.9.1+: 예전에는 문서 전체의 45%를 지나야 보여서 모바일에서 한참 안 보였다.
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
    /* 모든 가입·제품 CTA 클릭을 위치(position)와 종류(kind)로 기록.
       data-ga-pos/kind 가 빠진 새 버튼이 생겨도 링크로 종류·위치를 유추해 (not set)을 막습니다. */
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-ga-cta]') : null;
      if (!el) return;
      var href = el.href || el.getAttribute('data-ga-url') || '';
      var kind = el.getAttribute('data-ga-kind') || '';
      if (!kind) {
        if (/open\.kakao\.com/.test(href)) kind = 'kakao';
        else if (/pie-up\.com\/signup/.test(href)) kind = 'signup';
        else if (/pie-up\.com\/pack/.test(href)) kind = 'pack';
        else if (/pie-up\.com\/partner/.test(href)) kind = 'partner';
        else if (el.tagName === 'A' && href.indexOf('#') > 0) kind = 'proof';
        else if (el.tagName === 'BUTTON') kind = 'button';
        else kind = 'link';
      }
      var pos = el.getAttribute('data-ga-pos') || el.id ||
        String(el.className || '').trim().split(/\s+/)[0] || 'cta';
      var item = el.getAttribute('data-ga-name') ||
        (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      track('cta_click', {
        position: pos,
        kind: kind,
        item: item,
        link_url: href,
        target: el.getAttribute('target') || '_self'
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

  /* ── 시작 전 핵심 4가지 안내 팝업 (v2.0.0 — 4가지로 정리·내용 리뉴얼) ────────────────────────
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

  /* ── 공유 · QR 상자 (v2.0.8) ─────────────────────────────────────
     · 링크 복사: 이 페이지 주소(config.js siteUrl)를 클립보드로 복사합니다.
     · 공유하기: navigator.share 가 있는 기기(모바일)에서만 버튼을 보이고, 공유 창을 엽니다.
     · QR 은 index.html 안의 인라인 SVG 라 외부 이미지 서비스·추적 요청이 없습니다. */
  function initShareBox() {
    var box = $('.sharebox');
    if (!box) return;
    var url = (CFG && CFG.siteUrl) || 'https://ufssdf987-creator.github.io/skin-pieup/';
    var shareBtn = $('#shareBtn');
    var copyBtn = $('#copyLinkBtn');
    var status = $('#shareStatus');
    var copyLabel = copyBtn ? $('.sharebox__label', copyBtn) : null;
    var copyText = copyLabel ? copyLabel.textContent : '링크 복사';
    var timer = null;

    function say(msg) {
      if (status) status.textContent = msg;
    }

    function legacyCopy(text) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        ta.parentNode.removeChild(ta);
        return !!ok;
      } catch (e) { return false; }
    }

    function flashCopied() {
      if (copyLabel) copyLabel.textContent = '복사됨 ✓';
      if (copyBtn) copyBtn.classList.add('is-done');
      say('링크를 복사했어요.');
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        if (copyLabel) copyLabel.textContent = copyText;
        if (copyBtn) copyBtn.classList.remove('is-done');
        say('');
      }, 2000);
    }

    function copyUrl() {
      function done(ok) {
        if (ok) { flashCopied(); return; }
        say('복사가 안 되면 주소창의 주소를 길게 눌러 복사해 주세요.');
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(legacyCopy(url)); });
      } else {
        done(legacyCopy(url));
      }
    }

    var canShare = !!(navigator.share && typeof navigator.share === 'function');
    if (shareBtn) {
      shareBtn.hidden = !canShare;
      shareBtn.addEventListener('click', function () {
        if (!canShare) return;
        navigator.share({
          title: document.title,
          text: '파이업 실제 적립 기록 정리',
          url: url
        }).then(function () {
          say('공유 창을 열었어요.');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;  // 사용자가 공유 창을 닫음
          copyUrl();
        });
      });
    }
    if (copyBtn) copyBtn.addEventListener('click', copyUrl);
  }

  /* ── 시작 ───────────────────────────────────────────────────────── */
  function init() {
    renderGrades();
    renderChecks();
    renderFaq();
    renderJoinBadges();
    syncAnchorOffset();
    initTheme();
    initEvents();
    initShareBox();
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
