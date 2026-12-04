/*!
 * app.js — 파이업 매일 장려금 대시보드
 * ------------------------------------------------------------------
 * · 5초 사이클 타임라인 / 테마 / 2026년 11월 등급 장려금 달력 / 원본 캡처 라이트박스
 * · 가정 계산(하루 적립액 × 일수) — 실제 기록과 섞지 않습니다.
 *
 * 숫자는 모두 민석 님 본인 계정 화면에서 읽은 값입니다. 캡처에 없는 날짜·금액은 만들지 않고,
 * 다른 계정·다른 사람의 입금 캡처는 숫자가 섞이지 않도록 싣지 않습니다.
 */
(function () {
  'use strict';

  var CFG = window.PD_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var won = function (n) { return (Math.round(n) || 0).toLocaleString('ko-KR') + '원'; };

  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) { /* 무시 */ }
  }

  /* ── 실제 기록 (본인 계정 화면 그대로) ─────────────────────── */
  /* 등급 장려금 내역 · 2026-11-03 ~ 11-30 · 합계 249,345원 (확정 167,556 · 대기 81,789) */
  var MONTH = { total: 249345, fixed: 167556, waiting: 81789, total2: 392009, withdrawable: 252245 };

  /* 화면에 보이는 날짜별 행 — 매출일 · 등급당 풀 · 내 적립 · 상태 */
  var GRADE = [
    { d: '11-22', wk: true, pool: 782334, mine: 11445, state: '확정' },
    { d: '11-23', pool: 581282, mine: 8236, state: '확정' },
    { d: '11-24', pool: 712505, mine: 10028, state: '12-01 확정 예정' },
    { d: '11-25', pool: 1198997, mine: 16781, state: '12-02 확정 예정' },
    { d: '11-26', pool: 1389085, mine: 18556, state: '12-03 확정 예정' },
    { d: '11-27', pool: 1368751, mine: 17834, state: '12-04 확정 예정' },
    { d: '11-29', wk: true, pool: 1483804, mine: 18590, state: '12-06 확정 예정' },
    { d: '11-30', state: '계산 중', wait: true }
  ];

  /* 원본 캡처는 1장 — 11월 등급 장려금 화면. 숫자를 섞지 않으려고 다른 캡처는 싣지 않습니다. */
  var PROOF = [
    { id: 'earn-09', cap: '파이업 앱 등급 장려금 내역 · 2026-11-03~11-30 합계 249,345원 (확정 167,556 · 대기 81,789)' }
  ];

  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  /* ── 테마 ──────────────────────────────────────────────────── */
  function initTheme() {
    var btn = $('#themeBtn');
    if (!btn) return;
    function paint() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
      btn.title = btn.getAttribute('aria-label');
    }
    paint();
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pieup.theme', next); } catch (e) { /* 무시 */ }
      paint();
      track('theme_toggle', { to: next });
    });
  }

  /* ── 5초 사이클 ────────────────────────────────────────────── */
  function initCycle() {
    var box = $('#cycle');
    if (!box) return;
    var steps = $$('.cycle__step', box);
    var fill = $('#cycleFill');
    var i = 0;
    function paint() {
      steps.forEach(function (s, n) { s.classList.toggle('is-active', n === i); });
      if (fill) fill.style.height = ((i + 1) / steps.length * 100) + '%';
    }
    paint();
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    var timer = setInterval(function () { i = (i + 1) % steps.length; paint(); }, 1666);
    steps.forEach(function (s, n) {
      s.addEventListener('click', function () { i = n; paint(); });
    });
    document.addEventListener('visibilitychange', function () {
      clearInterval(timer);
      if (!document.hidden) timer = setInterval(function () { i = (i + 1) % steps.length; paint(); }, 1666);
    });
  }

  /* ── 달력 (2026년 11월 · 등급 장려금) ──────────────────────── */
  var DAYS_IN_NOV = 30;
  var FIRST_DOW = 0; /* 2026-11-01 = 일요일 */

  function rowFor(list, d) {
    for (var i = 0; i < list.length; i++) if (list[i].d === d) return list[i];
    return null;
  }

  function renderCalendar() {
    var grid = $('#calGrid');
    var list = $('#calList');
    if (!grid || !list) return;

    var html = '<div class="cal__dow">' + DOW.map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div><div class="cal__grid">';
    for (var k = 0; k < FIRST_DOW; k++) html += '<span class="cal__day is-empty"></span>';

    for (var day = 1; day <= DAYS_IN_NOV; day++) {
      var d = '11-' + (day < 10 ? '0' + day : day);
      var row = rowFor(GRADE, d);
      var cls = 'cal__day';
      var amount = '';
      var badge = '';
      var click = false;
      var full = '';
      if (row) {
        if (row.wait) { cls += ' is-wait'; amount = '계산 중'; }
        else {
          cls += ' has-grade';
          amount = row.mine.toLocaleString('ko-KR');
          click = true;
          full = d.replace('-', '/') + ' · 등급 장려금 ' + won(row.mine);
        }
        if (row.wk) badge = '<span class="wk">주말</span>';
      }
      html += '<button type="button" class="' + cls + '" data-day="' + d + '"' +
        (click ? '' : ' tabindex="-1" aria-disabled="true"') +
        ' aria-label="' + (full || d.replace('-', '/') + ' 기록 없음') + '">' +
        '<span class="d">' + day + '</span>' + badge +
        (amount ? '<span class="a">' + amount + '</span>' : '') + '</button>';
    }
    html += '</div>';
    grid.innerHTML = html;

    var rows = '';
    GRADE.forEach(function (row) {
      var date = row.d.replace('-', '/');
      var dow = DOW[(FIRST_DOW + parseInt(row.d.slice(3), 10) - 1) % 7];
      var state = row.wait ? '<span class="cal-row__state is-wait">계산 중</span>'
        : row.state ? '<span class="cal-row__state ' + (row.state === '확정' ? 'is-ok' : 'is-wait') + '">' + row.state + '</span>'
        : '<span class="cal-row__state">적립</span>';
      var mid = row.wait ? '<b>오늘 매출은 아직 집계 전</b><small>내일 0시에 나와요</small>'
        : '<b>' + won(row.mine) + '</b><small>배분기준금액 ' + won(row.pool) + (row.wk ? ' · 토·일 합산' : '') + '</small>';
      rows += '<button type="button" class="cal-row" data-clickable="' + (row.wait ? '0' : '1') + '" data-day="' + row.d + '">' +
        '<span class="cal-row__date"><b>' + date + '</b><span>' + (row.wk ? '토·일' : dow) + '</span></span>' +
        '<span class="cal-row__mid">' + mid + '</span>' + state + '</button>';
    });
    list.innerHTML = rows;

    bindDayClicks();
  }

  function bindDayClicks() {
    $$('#calList [data-day][data-clickable="1"]').forEach(function (btn) {
      btn.addEventListener('click', function () { openDay(btn); });
    });
    $$('#calGrid [data-day]').forEach(function (btn) {
      if (btn.classList.contains('is-empty') || btn.getAttribute('aria-disabled')) return;
      btn.addEventListener('click', function () { openDay(btn); });
    });
  }

  function openDay(btn) {
    var d = btn.getAttribute('data-day');
    var row = rowFor(GRADE, d);
    if (!row || row.wait) return;
    var cap = d.replace('-', '/') + ' · 등급 장려금 내 적립 ' + won(row.mine) +
      ' (배분기준금액 ' + won(row.pool) + ')' + (row.state ? ' · ' + row.state : '');
    openLightbox(PROOF, 0, cap);
    track('calendar_day', { day: d });
  }

  /* ── 라이트박스 ────────────────────────────────────────────── */
  var lb = { el: null, img: null, cap: null, pos: null, list: [], i: 0, last: null, override: '' };

  function openLightbox(list, i, overrideCap) {
    lb.el = lb.el || $('#lightbox');
    lb.img = lb.img || $('#lightboxImg');
    lb.cap = lb.cap || $('#lightboxCap');
    lb.pos = lb.pos || $('#lightboxPos');
    lb.list = list;
    lb.i = i;
    lb.override = overrideCap || '';
    paintLightbox();
    lb.last = document.activeElement;
    lb.el.hidden = false;
    document.body.classList.add('lb-open');
    ($('#lightboxClose') || lb.el).focus();
  }

  function paintLightbox() {
    var item = lb.list[lb.i];
    if (!item) return;
    lb.img.src = 'assets/proof/' + item.id + '.jpg';
    lb.img.alt = item.cap;
    lb.cap.textContent = lb.override ? (lb.override + ' — 캡처 원문: ' + item.cap) : item.cap;
    lb.pos.textContent = (lb.i + 1) + ' / ' + lb.list.length;
    var many = lb.list.length > 1;
    ['#lightboxPrev', '#lightboxNext'].forEach(function (sel) {
      var b = $(sel);
      if (b) b.style.display = many ? '' : 'none';
    });
  }

  function step(n) {
    if (lb.list.length < 2) return;
    lb.i = (lb.i + n + lb.list.length) % lb.list.length;
    lb.override = '';
    paintLightbox();
  }

  function closeLightbox() {
    if (!lb.el) return;
    lb.el.hidden = true;
    document.body.classList.remove('lb-open');
    if (lb.last && lb.last.focus) lb.last.focus();
  }

  function initLightbox() {
    lb.el = $('#lightbox');
    if (!lb.el) return;
    $('#lightboxClose').addEventListener('click', closeLightbox);
    $('#lightboxPrev').addEventListener('click', function () { step(-1); });
    $('#lightboxNext').addEventListener('click', function () { step(1); });
    lb.el.addEventListener('click', function (e) {
      if (e.target === lb.el) closeLightbox();
    });
    document.addEventListener('keydown', function (e) {
      if (lb.el.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    });

    var shot = $('#proofShot');
    if (shot) {
      shot.addEventListener('click', function () {
        openLightbox(PROOF, 0, null);
        track('proof_zoom', { shot: PROOF[0].id });
      });
    }
  }

  /* ── 가정 계산 (하루 적립액 × 일수) ────────────────────────── */
  var SIM = { daily: 0, days: 30 };

  function initSim() {
    var daily = $('#simDaily'), days = $('#simDays');
    if (!daily || !days) return;

    function read() {
      SIM.daily = parseInt(daily.value, 10) || 0;
      SIM.days = parseInt(days.value, 10) || 0;
      $('#simDailyOut').textContent = won(SIM.daily);
      $('#simDaysOut').textContent = SIM.days + '일';
      $('#simRowDaily').textContent = won(SIM.daily);
      $('#simRowDays').textContent = SIM.days + '일';
      var total = SIM.daily * SIM.days;
      $('#simTotal').textContent = won(total);
      $('#simSub').textContent = total > 0 ? '하루 적립액 × 일수 · 가정' : '내 하루 적립액을 넣어 보세요';
    }

    [daily, days].forEach(function (el) { el.addEventListener('input', read); });
    read();
  }

  /* ── 스크롤 고정 바 · CTA 추적 ─────────────────────────────── */
  function initScroll() {
    var bar = $('.sticky');
    if (!bar) return;
    function onScroll() { bar.classList.toggle('is-on', window.scrollY > 520); }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    $$('[data-ga-cta]').forEach(function (a) {
      a.addEventListener('click', function () {
        track('cta_click', { pos: a.getAttribute('data-ga-pos') || '', link: a.href });
      });
    });
  }

  /* ── 서비스 워커 ───────────────────────────────────────────── */
  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    try {
      navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1'), { scope: './' }).catch(function () { /* 무시 */ });
    } catch (e) { /* 무시 */ }
  }

  /* ── 시작 ──────────────────────────────────────────────────── */
  function boot() {
    initTheme();
    initCycle();
    renderCalendar();
    initLightbox();
    initSim();
    initScroll();
    initSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 테스트에서 데이터를 확인할 수 있게 노출 */
  window.PD_DATA = { MONTH: MONTH, GRADE: GRADE, PROOF: PROOF };
})();
