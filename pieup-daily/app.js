/*!
 * app.js — 파이업 매일 장려금 대시보드
 * ------------------------------------------------------------------
 * · 5초 사이클 타임라인 / 테마 / 달력(등급·기여·입금) / 캡처 라이트박스
 * · 시뮬레이터(링크 6% · 세트 30,000원 · 하루 장려금 × 30일 · 3.3% 공제)
 * · 서비스 워커 등록
 *
 * 숫자는 모두 실제 캡처에서 읽은 값입니다. 캡처에 없는 날짜·금액은 넣지 않습니다.
 */
(function () {
  'use strict';

  var CFG = window.PD_CONFIG || {};
  var P = CFG.pieup || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var won = function (n) { return (Math.round(n) || 0).toLocaleString('ko-KR') + '원'; };

  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) { /* 무시 */ }
  }

  /* ── 실제 캡처 데이터 ───────────────────────────────────────── */
  var EARN = [
    { id: 'earn-01', cap: '등급 장려금 내역 · 누계 2,197,249원 (확정 1,597,165 · 대기 600,084)', short: '누계 2,197,249' },
    { id: 'earn-02', cap: '일별 등급당 풀·내 적립 · 누계 15,365,842원', short: '일별 풀·적립' },
    { id: 'earn-03', cap: '기여 장려금 236명 · 1인당 5,885원 · 누계 232,534원', short: '기여 236명' },
    { id: 'earn-04', cap: '등급별 1인당 지급액 · 누계 432,419원', short: '등급별 지급' },
    { id: 'earn-05', cap: '일별 내 적립 · 누계 277,945원 (확정 195,958 · 대기 81,987)', short: '누계 277,945' },
    { id: 'earn-06', cap: '기여 장려금 229명 · 6,478원 · 누계 251,845원', short: '기여 229명' },
    { id: 'earn-07', cap: '기여 장려금 231명 · 5,925원 · 누계 241,813원', short: '기여 231명' },
    { id: 'earn-08', cap: '등급별 1인당 지급액 상세 — 기여~라이징 보너스', short: '등급별 상세' },
    { id: 'earn-09', cap: '등급 장려금 내역 · 11/03~11/30 합계 249,345원 (확정 167,556 · 대기 81,789)', short: '11월 등급 장려금' },
    { id: 'earn-10', cap: '적립 누계 14,561,388원 (확정 13,396,959 · 대기 1,164,429)', short: '누계 14,561,388' },
    { id: 'earn-11', cap: '일별 내 적립 · 10/27~11/26 합계 659,461원', short: '일별 내 적립' },
    { id: 'earn-12', cap: '일별 내 적립 · 누계 242,448원 (확정 185,748 · 대기 56,700)', short: '누계 242,448' }
  ];

  var DEPOSIT = [
    { id: 'deposit-01', cap: '카카오뱅크 입금 알림 29,010원 · 주식회사 제이비엠파 → 입출금통장(4652)', short: '29,010', day: '' },
    { id: 'deposit-02', cap: '입금 +290,100원 · 2026.11.27 14:34:05 · 전자금융', short: '290,100', day: '11-27', at: '14:34:05' },
    { id: 'deposit-03', cap: '일반입금 145,050원 · 2026.11.27 14:34:07', short: '145,050', day: '11-27', at: '14:34:07' },
    { id: 'deposit-04', cap: '우리은행 입금 +19,340원 · 2026.11.20 14:19:18', short: '19,340', day: '11-20', at: '14:19:18' },
    { id: 'deposit-05', cap: '우리WON뱅킹 입금 알림 10,230,000원 · 2026.11.20 14:15', short: '10,230,000', day: '11-20', at: '14:15' },
    { id: 'deposit-06', cap: '입금 +38,680원 · 2026.11.20 14:17:30 · 출금 신청 40,000원에서 3.3%를 뗀 금액', short: '38,680', day: '11-20', at: '14:17:30' },
    { id: 'deposit-07', cap: '카카오뱅크 입금 알림 348,120원 · 11.27 14:32', short: '348,120', day: '11-27', at: '14:32' },
    { id: 'deposit-08', cap: '거래내역 11.27 14:34:04 · +96,700원', short: '96,700', day: '11-27', at: '14:34:04' },
    { id: 'deposit-09', cap: 'NH농협 거래내역 2026.11.27 14:34:11 · 입금 116,040원', short: '116,040', day: '11-27', at: '14:34:11' },
    { id: 'deposit-10', cap: '입금 내역 135,380원 · 11.27 · 잔액 135,639원', short: '135,380', day: '11-27', at: '' },
    { id: 'deposit-11', cap: '우리WON뱅킹 입금 알림 3,850,000원 · 11.27 14:38', short: '3,850,000', day: '11-27', at: '14:38' },
    { id: 'deposit-12', cap: '입금 696,240원 · 11.27 14:38 · 잔액 699,173원', short: '696,240', day: '11-27', at: '14:38' }
  ];

  /* 등급 장려금 — earn-09 화면 그대로 (매출일 · 배분기준금액 · 내 적립 · 상태) */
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

  /* 기여 장려금 — earn-11 화면 그대로 */
  var CONTRIB = [
    { d: '11-17', pool: 757067, mine: 22230 },
    { d: '11-18', pool: 748920, mine: 21907 },
    { d: '11-19', pool: 767140, mine: 22304 },
    { d: '11-20', pool: 699846, mine: 20208 },
    { d: '11-22', wk: true, pool: 782334, mine: 22214 },
    { d: '11-23', pool: 581282, mine: 16198 },
    { d: '11-24', pool: 712505, mine: 19656 },
    { d: '11-25', pool: 1198997, mine: 32152 },
    { d: '11-26', state: '계산 중', wait: true }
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
      if (document.hidden) { clearInterval(timer); }
      else { clearInterval(timer); timer = setInterval(function () { i = (i + 1) % steps.length; paint(); }, 1666); }
    });
  }

  /* ── 달력 ──────────────────────────────────────────────────── */
  var DAYS_IN_NOV = 30;
  var FIRST_DOW = 0; /* 2026-11-01 = 일요일 */

  function rowFor(list, d) {
    for (var i = 0; i < list.length; i++) if (list[i].d === d) return list[i];
    return null;
  }

  function renderCalendar(kind) {
    var grid = $('#calGrid');
    var list = $('#calList');
    var src = $('#calSource');
    if (!grid || !list) return;

    var data = kind === 'grade' ? GRADE : kind === 'contrib' ? CONTRIB : [];
    var depDays = {};
    if (kind === 'deposit') {
      DEPOSIT.forEach(function (x) { if (x.day) { (depDays[x.day] = depDays[x.day] || []).push(x); } });
    }

    var srcText = {
      grade: '출처 · 등급 장려금 내역 화면 캡처 (earn-09) · 11/03~11/30',
      contrib: '출처 · 일별 내 적립 화면 캡처 (earn-11) · 10/27~11/26',
      deposit: '출처 · 우리·카카오·농협 통장 화면 캡처 12장 (deposit-01~12)'
    };
    if (src) src.textContent = srcText[kind];

    /* 그리드 */
    var html = '<div class="cal__dow">' + DOW.map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div><div class="cal__grid">';
    for (var k = 0; k < FIRST_DOW; k++) html += '<span class="cal__day is-empty"></span>';
    for (var day = 1; day <= DAYS_IN_NOV; day++) {
      var d = '11-' + (day < 10 ? '0' + day : day);
      var cls = 'cal__day';
      var amount = '';
      var badge = '';
      var click = false;
      var full = '';
      if (kind === 'deposit') {
        var ds = depDays[d];
        if (ds) {
          cls += ' has-deposit';
          amount = ds.length + '건';
          click = true;
          full = d.replace('-', '/') + ' 입금 ' + ds.length + '건';
        }
      } else {
        var row = rowFor(data, d);
        if (row) {
          if (row.wait) { cls += ' is-wait'; amount = '계산 중'; }
          else {
            cls += kind === 'grade' ? ' has-grade' : ' has-contrib';
            amount = row.mine.toLocaleString('ko-KR');
            click = true;
            full = d.replace('-', '/') + ' · ' + won(row.mine);
          }
          if (row.wk) badge = '<span class="wk">주말</span>';
        }
      }
      html += '<button type="button" class="' + cls + '" data-cal="' + kind + '" data-kind="' + kind + '" data-day="' + d + '"' +
        (click ? '' : ' tabindex="-1" aria-disabled="true"') +
        ' aria-label="' + (full || d.replace('-', '/') + ' 기록 없음') + '">' +
        '<span class="d">' + day + '</span>' + badge +
        (amount ? '<span class="a">' + amount + '</span>' : '') + '</button>';
    }
    html += '</div>';
    grid.innerHTML = html;

    /* 모바일 타임라인 */
    var rows = '';
    if (kind === 'deposit') {
      [['11-20', '11/20 (금)'], ['11-27', '11/27 (금)']].forEach(function (pair) {
        var ds = depDays[pair[0]] || [];
        rows += '<button type="button" class="cal-row is-deposit" data-clickable="1" data-day="' + pair[0] + '" data-kind="deposit">' +
          '<span class="cal-row__date"><b>' + pair[0].replace('-', '/') + '</b><span>금요일</span></span>' +
          '<span class="cal-row__mid"><b>' + ds.length + '건 입금</b><small>' + ds.map(function (x) { return won(parseInt(x.short.replace(/,/g, ''), 10)); }).join(' · ') + '</small></span>' +
          '<span class="cal-row__state is-wait">보기</span></button>';
      });
      var undated = DEPOSIT.filter(function (x) { return !x.day; });
      if (undated.length) {
        rows += '<button type="button" class="cal-row is-deposit" data-clickable="1" data-undated="1" data-kind="deposit">' +
          '<span class="cal-row__date"><b>날짜</b><span>미표시</span></span>' +
          '<span class="cal-row__mid"><b>' + won(parseInt(undated[0].short.replace(/,/g, ''), 10)) + '</b><small>카카오뱅크 입금 알림 · 날짜가 화면에 없음</small></span>' +
          '<span class="cal-row__state is-wait">보기</span></button>';
      }
    } else {
      data.forEach(function (row) {
        var date = row.d.replace('-', '/');
        var dow = DOW[(FIRST_DOW + parseInt(row.d.slice(3), 10) - 1) % 7];
        var state = row.wait ? '<span class="cal-row__state is-wait">계산 중</span>'
          : row.state ? '<span class="cal-row__state ' + (row.state === '확정' ? 'is-ok' : 'is-wait') + '">' + row.state + '</span>'
          : '<span class="cal-row__state">적립</span>';
        var mid = row.wait ? '<b>내일 0시에 나와요</b><small>오늘 매출은 아직 집계 전</small>'
          : '<b>' + won(row.mine) + '</b><small>배분기준금액 ' + won(row.pool) + (row.wk ? ' · 토·일 합산' : '') + '</small>';
        rows += '<button type="button" class="cal-row" data-clickable="' + (row.wait ? '0' : '1') + '" data-day="' + row.d + '" data-kind="' + kind + '">' +
          '<span class="cal-row__date"><b>' + date + '</b><span>' + (row.wk ? '토·일' : dow) + '</span></span>' +
          '<span class="cal-row__mid">' + mid + '</span>' + state + '</button>';
      });
    }
    list.innerHTML = rows;

    bindClicks();
  }

  function bindClicks() {
    $$('#calList [data-day][data-clickable="1"]').forEach(function (btn) {
      btn.addEventListener('click', function () { openDay(btn); });
    });
    $$('#calGrid [data-day]').forEach(function (btn) {
      if (btn.classList.contains('is-empty')) return;
      if (btn.getAttribute('aria-disabled')) return;
      btn.addEventListener('click', function () { openDay(btn); });
    });
    $$('#calList [data-undated]').forEach(function (btn) {
      btn.addEventListener('click', function () { openDay(btn); });
    });
  }

  function openDay(btn) {
    var kind = btn.getAttribute('data-kind');
    if (kind === 'deposit') {
      if (btn.getAttribute('data-undated')) return openDeposit('');
      return openDeposit(btn.getAttribute('data-day'));
    }
    var d = btn.getAttribute('data-day');
    var list = kind === 'grade' ? GRADE : CONTRIB;
    var row = rowFor(list, d);
    if (!row || row.wait) return;
    var shotId = kind === 'grade' ? 'earn-09' : 'earn-11';
    var idx = 0;
    EARN.forEach(function (x, i) { if (x.id === shotId) idx = i; });
    var cap;
    if (kind === 'grade') {
      cap = d.replace('-', '/') + ' · 등급 장려금 내 적립 ' + won(row.mine) + ' (배분기준금액 ' + won(row.pool) + ')' + (row.state ? ' · ' + row.state : '');
    } else {
      cap = d.replace('-', '/') + ' · 기여 장려금 내 적립 ' + won(row.mine) + ' (배분기준금액 ' + won(row.pool) + ')';
    }
    openLightbox(EARN, idx, cap);
    track('calendar_day', { kind: kind, day: d });
  }

  /* ── 갤러리 ────────────────────────────────────────────────── */
  var galKind = 'earn';

  function renderGallery(kind) {
    galKind = kind;
    var host = $('#shotGrid');
    if (!host) return;
    var list = kind === 'earn' ? EARN : DEPOSIT;
    host.innerHTML = list.map(function (x, i) {
      return '<button type="button" class="shot" data-i="' + i + '" aria-label="' + x.cap + ' 크게 보기">' +
        '<img src="assets/proof/thumb/' + x.id + '.jpg" alt="' + x.cap + '" width="480" height="360" loading="lazy" decoding="async">' +
        '<span class="shot__cap">' + x.short + '</span></button>';
    }).join('');
    $$('.shot', host).forEach(function (b) {
      b.addEventListener('click', function () {
        openLightbox(list, parseInt(b.getAttribute('data-i'), 10), null);
        track('proof_zoom', { set: kind, shot: b.getAttribute('data-i') });
      });
    });
  }

  /* ── 라이트박스 ────────────────────────────────────────────── */
  var lb = { el: null, img: null, cap: null, pos: null, list: [], i: 0, last: null };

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
  }

  function step(n) {
    if (!lb.list.length) return;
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
  }

  /* ── 입금 목록 시트 ────────────────────────────────────────── */
  function openDeposit(day) {
    var modal = $('#depModal');
    if (!modal) return;
    var items = day ? DEPOSIT.filter(function (x) { return x.day === day; }) : DEPOSIT.filter(function (x) { return !x.day; });
    $('#depTitle').textContent = day ? '11월 ' + parseInt(day.slice(3), 10) + '일 입금 ' + items.length + '건' : '날짜가 표시되지 않은 입금 1건';
    $('#depList').innerHTML = items.map(function (x) {
      var idx = DEPOSIT.indexOf(x);
      return '<li><button type="button" data-i="' + idx + '">' +
        '<b>' + won(parseInt(x.short.replace(/,/g, ''), 10)) + '</b>' +
        '<small>' + (x.at ? x.at + ' · ' : '') + (x.cap.indexOf('카카오뱅크') >= 0 ? '카카오뱅크' : x.cap.indexOf('농협') >= 0 ? 'NH농협' : x.cap.indexOf('우리') >= 0 ? '우리은행' : '거래내역') + '</small>' +
        '<em>캡처 보기</em></button></li>';
    }).join('');
    $$('#depList button').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-i'), 10);
        modal.hidden = true;
        openLightbox(DEPOSIT, i, null);
      });
    });
    modal.hidden = false;
    document.body.classList.add('lb-open');
    $('#depClose').focus();
    track('deposit_day', { day: day || 'undated' });
  }

  function initDepositSheet() {
    var modal = $('#depModal');
    if (!modal) return;
    $('#depClose').addEventListener('click', function () {
      modal.hidden = true;
      document.body.classList.remove('lb-open');
    });
    modal.addEventListener('click', function (e) {
      if (e.target === modal) { modal.hidden = true; document.body.classList.remove('lb-open'); }
    });
    document.addEventListener('keydown', function (e) {
      if (!modal.hidden && e.key === 'Escape') { modal.hidden = true; document.body.classList.remove('lb-open'); }
    });
    /* 그리드의 날짜가 없는 입금 안내 */
    var note = $('#calUndated');
    if (note) note.addEventListener('click', function () { openDeposit(''); });
  }

  /* ── 시뮬레이터 ────────────────────────────────────────────── */
  var SIM = { sales: 500000, sets: 1, daily: 16781 };

  function initSim() {
    var sales = $('#simSales'), sets = $('#simSets'), daily = $('#simDaily');
    if (!sales || !sets || !daily) return;

    function read() {
      SIM.sales = parseInt(sales.value, 10) || 0;
      SIM.sets = parseInt(sets.value, 10) || 0;
      SIM.daily = parseInt(daily.value, 10) || 0;
      $('#simSalesOut').textContent = won(SIM.sales);
      $('#simSetsOut').textContent = SIM.sets + '건';
      $('#simDailyOut').textContent = won(SIM.daily);
      $$('#simPresets .chip').forEach(function (c) {
        c.classList.toggle('is-on', parseInt(c.getAttribute('data-daily'), 10) === SIM.daily);
      });
      calc();
    }

    function calc() {
      var link = Math.round(SIM.sales * 0.06);
      var set = SIM.sets * 30000;
      var dailyTotal = SIM.daily * 30;
      var gross = link + set + dailyTotal;
      var tax = Math.round(gross * 0.033);
      var net = gross - tax;

      $('#simTotal').textContent = won(gross);
      $('#simSub').textContent = gross > 0 ? '세전 합계 · 30일 가정' : '값을 올려 보세요';
      $('[data-val="link"]').textContent = won(link);
      $('[data-val="set"]').textContent = won(set);
      $('[data-val="daily"]').textContent = won(dailyTotal);
      $('#simTax').textContent = '−' + won(tax);
      $('#simNet').textContent = won(net);

      var max = Math.max(link, set, dailyTotal, 1);
      $('[data-bar="link"]').style.width = (link / max * 100) + '%';
      $('[data-bar="set"]').style.width = (set / max * 100) + '%';
      $('[data-bar="daily"]').style.width = (dailyTotal / max * 100) + '%';

      var pay = $('#simPayback');
      if (SIM.daily > 0) {
        var days = Math.ceil(365000 / SIM.daily);
        pay.textContent = days + '일 (하루 적립만 기준)';
      } else if (gross > 0) {
        pay.textContent = '약 ' + (365000 / gross).toFixed(1) + '개월';
      } else {
        pay.textContent = '계산할 값이 없어요';
      }
    }

    [sales, sets, daily].forEach(function (el) { el.addEventListener('input', read); });
    $$('#simPresets .chip').forEach(function (c) {
      c.addEventListener('click', function () {
        daily.value = c.getAttribute('data-daily');
        read();
        track('sim_preset', { daily: daily.value });
      });
    });
    read();
  }

  /* ── 스크롤 고정 바 · CTA 추적 ─────────────────────────────── */
  function initScroll() {
    var bar = $('.sticky');
    if (!bar) return;
    function onScroll() {
      bar.classList.toggle('is-on', window.scrollY > 520);
    }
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
    renderCalendar('grade');
    renderGallery('earn');
    initLightbox();
    initDepositSheet();
    initSim();
    initScroll();
    initSW();

    $$('[data-cal]').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('[data-cal]').forEach(function (o) { o.classList.remove('is-active'); o.setAttribute('aria-selected', 'false'); });
        b.classList.add('is-active');
        b.setAttribute('aria-selected', 'true');
        renderCalendar(b.getAttribute('data-cal'));
      });
    });
    $$('[data-gal]').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('[data-gal]').forEach(function (o) { o.classList.remove('is-active'); o.setAttribute('aria-selected', 'false'); });
        b.classList.add('is-active');
        b.setAttribute('aria-selected', 'true');
        renderGallery(b.getAttribute('data-gal'));
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 테스트에서 데이터를 확인할 수 있게 노출 */
  window.PD_DATA = { EARN: EARN, DEPOSIT: DEPOSIT, GRADE: GRADE, CONTRIB: CONTRIB };
})();
