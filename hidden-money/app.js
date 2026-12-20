/*!
 * app.js — 12월 숨은 돈 4곳 조회 체크리스트
 * 계산·시간 판정은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var C = window.HiddenMoneyCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'hmy.state.v1';
  var THEME_KEY = 'hmy.theme';
  var TABS = ['find', 'guide'];
  var MAX = 100000000;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(Math.abs(n || 0))); }
  function wonShort(v) {
    var n = Math.round(Math.abs(v || 0));
    if (n >= 100000000) return Math.floor(n / 100000000) + '억' + (Math.round((n % 100000000) / 10000) ? ' ' + nf.format(Math.round((n % 100000000) / 10000)) + '만' : '') + '원';
    if (n >= 10000) {
      var m = (n / 10000).toFixed(1);
      if (m.slice(-2) === '.0') m = m.slice(0, -2);
      return m + '만원';
    }
    return nf.format(n) + '원';
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  var state = { tab: 'find', cardpoint: 0, insure: 0, smartchoice: 0, hometax: 0, done: {} };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    C.ITEMS.forEach(function (it) {
      var v = parseFloat(raw[it.key]);
      if (isFinite(v) && v > 0) state[it.key] = clamp(Math.round(v), 0, MAX);
    });
    if (raw.done && typeof raw.done === 'object') {
      C.ITEMS.forEach(function (it) { if (raw.done[it.key]) state.done[it.key] = true; });
    }
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 160);
  }

  /* ── 요소 캐시 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.list = $('#moneyList');
    el.qsTotal = $('#qsTotal');
    el.qsCount = $('#qsCount');
    el.qsOpen = $('#qsOpen');
    el.totalLabel = $('#totalLabel');
    el.totalAmount = $('#totalAmount');
    el.totalSub = $('#totalSub');
    el.totalBadge = $('#totalBadge');
    el.breakRows = $('#breakRows');
    el.insight = $('#insight');
    el.nextSteps = $('#nextSteps');
    el.daysLeft = $('#daysLeft');
    el.todayLabel = $('#todayLabel');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
    el.toast = $('#toast');
  }

  /* ── 체크리스트 그리기 ─────────────────────────────────── */
  function renderList() {
    var html = C.ITEMS.map(function (it) {
      var open = C.isOpen(it.key);
      return '<li class="hm-item' + (state.done[it.key] ? ' is-done' : '') + '" data-key="' + it.key + '">' +
        '<input class="hm-box" type="checkbox" id="done-' + it.key + '" data-done="' + it.key + '"' +
        (state.done[it.key] ? ' checked' : '') + ' aria-label="' + it.name + ' 조회 완료">' +
        '<div class="hm-body">' +
        '<div class="hm-top"><label class="hm-title" for="done-' + it.key + '">' + it.name + '</label>' +
        '<span class="hm-tag ' + (open ? 'is-open' : 'is-closed') + '" data-open="' + it.key + '">' + C.openLabel(it.key) + '</span></div>' +
        '<p class="hm-desc">' + it.pay + ' · ' + it.hoursText + '</p>' +
        '<div class="hm-amount">' +
        '<input type="number" inputmode="numeric" min="0" max="' + MAX + '" step="100" value="' + (state[it.key] || '') + '"' +
        ' placeholder="' + it.placeholder + '" data-amount="' + it.key + '" autocomplete="off" aria-label="' + it.name + ' 찾은 금액">' +
        '<span>원</span></div>' +
        '<a class="hm-link" href="' + it.url + '" target="_blank" rel="noopener">' + it.site + ' 열기 ↗</a>' +
        '</div></li>';
    }).join('');
    el.list.innerHTML = html;

    $$('[data-amount]', el.list).forEach(function (input) {
      input.addEventListener('input', function () {
        var key = input.getAttribute('data-amount');
        var v = parseFloat(input.value);
        state[key] = isFinite(v) ? clamp(Math.round(v), 0, MAX) : 0;
        update();
        saveState();
      });
    });
    $$('[data-done]', el.list).forEach(function (box) {
      box.addEventListener('change', function () {
        var key = box.getAttribute('data-done');
        if (box.checked) state.done[key] = true; else delete state.done[key];
        var li = box.closest('.hm-item');
        if (li) li.classList.toggle('is-done', box.checked);
        update();
        saveState();
      });
    });
  }

  /* ── 결과 그리기 ───────────────────────────────────────── */
  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function renderResult(sum) {
    var b = C.badge(sum.total, sum.counted);
    el.qsTotal.textContent = sum.total > 0 ? wonShort(sum.total) : '0원';
    el.qsCount.textContent = sum.counted + '곳';
    el.qsOpen.textContent = sum.openNow + ' / 4';

    el.totalAmount.textContent = won(sum.total);
    el.totalLabel.textContent = sum.total > 0 ? '찾은 돈 합계' : '예상 환급 총액';
    el.totalSub.textContent = sum.counted
      ? sum.counted + '곳에서 ' + sum.finished + '곳 조회 완료 · ' + (4 - sum.finished) + '곳 남음'
      : '네 곳 금액을 적으면 합계가 나옵니다.';
    el.totalBadge.textContent = b.label;
    el.totalBadge.setAttribute('data-tier', b.key === 'big' ? '1' : b.key === 'good' ? '2' : '3');

    el.breakRows.innerHTML = rows(sum.rows.map(function (r) {
      var note = (r.done ? '조회 완료' : (r.open ? '지금 가능' : r.label));
      return { label: r.name, note: note, value: r.amount > 0 ? won(r.amount) + '원' : '미확인' };
    }));

    if (sum.total >= 200000) {
      el.insight.textContent = '합계 ' + won(sum.total) + '원입니다. 카드포인트·숨은보험금처럼 바로 입금되는 곳부터 신청하면 하루 안에 절반은 들어옵니다.';
    } else if (sum.total > 0) {
      el.insight.textContent = '지금까지 ' + won(sum.total) + '원을 찾았습니다. 아직 조회하지 않은 곳이 ' + (4 - sum.finished) + '곳 남았습니다.';
    } else {
      el.insight.textContent = '오늘 조회 가능한 곳부터 처리하세요. 카드포인트와 숨은보험금은 바로 입금·청구까지 이어집니다.';
    }
  }

  function renderSteps(sum) {
    var steps = C.nextSteps(state);
    el.nextSteps.innerHTML = steps.map(function (s) {
      return '<li><strong>' + s.title + '</strong><span>' + s.text + '</span></li>';
    }).join('');
  }

  function renderDates() {
    var now = new Date();
    var days = C.daysToYearEnd(now);
    el.daysLeft.textContent = days === 0 ? '오늘까지' : days + '일';
    el.todayLabel.textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일';
  }

  function renderOpenTags() {
    $$('[data-open]').forEach(function (tag) {
      var key = tag.getAttribute('data-open');
      var open = C.isOpen(key);
      tag.textContent = C.openLabel(key);
      tag.classList.toggle('is-open', open);
      tag.classList.toggle('is-closed', !open);
    });
  }

  function update() {
    var sum = C.summarize(state);
    renderResult(sum);
    renderSteps(sum);
    renderDates();
    renderOpenTags();
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) { el.promoSection.hidden = true; return; }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '찾은 돈으로 채우는 생활 준비물';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🛒') + '</span>' +
        '<div class="promo-body"><p class="promo-name">' + it.name + '</p>' +
        '<p class="promo-meta">' + (it.tag || '') + '</p></div>' +
        '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
        (it.cta || '쿠팡에서 보기') + '</a></div>';
    }).join('');
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = $$('.ad-slot');
    var live = [];
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else if (ads.showPlaceholders) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<span>AD · 광고 영역</span>';
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
    }
  }

  /* ── 탭·테마·공유 ─────────────────────────────────────── */
  function switchTab(name) {
    if (TABS.indexOf(name) < 0) name = 'find';
    state.tab = name;
    $$('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    $$('.panel').forEach(function (p) {
      var on = p.id === 'panel' + name.charAt(0).toUpperCase() + name.slice(1);
      p.classList.toggle('is-active', on);
      p.hidden = !on;
    });
    saveState();
  }

  function initTabs() {
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { switchTab(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var i = TABS.indexOf(t.getAttribute('data-tab'));
        var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        switchTab(next);
        var btn = $('.tab[data-tab="' + next + '"]');
        if (btn) btn.focus();
      });
    });
    switchTab(state.tab);
  }

  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    var icon = $('#themeIcon');
    if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
  }

  function initTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    var btn = $('#themeBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 무시 */ }
    });
  }

  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 2200);
  }

  function shareText() {
    var sum = C.summarize(state);
    var lines = sum.rows.filter(function (r) { return r.amount > 0; }).map(function (r) {
      return '· ' + r.name + ' ' + won(r.amount) + '원';
    });
    return ['12월 숨은 돈 찾기 — 합계 ' + won(sum.total) + '원'].concat(lines)
      .concat(['카드포인트 1P=1원 · 숨은보험금 3영업일 · 국세는 5년 지나면 소멸',
        CFG.siteUrl || location.origin + location.pathname]).join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했어요. 카톡에 붙여넣기 하세요.'); },
        function () { legacyCopy(text); });
      return;
    }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('결과를 복사했어요. 카톡에 붙여넣기 하세요.');
    } catch (e) {
      toast('복사가 안 되면 결과를 길게 눌러 복사하세요.');
    }
  }

  /* ── 결과 카드(Canvas → PNG) ─────────────────────────── */
  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCard() {
    var sum = C.summarize(state);
    var b = C.badge(sum.total, sum.counted);
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext('2d');
    var FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    function f(weight, size) { ctx.font = weight + ' ' + size + 'px ' + FONT; }

    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0b1f3a');
    g.addColorStop(0.55, '#123a70');
    g.addColorStop(1, '#081426');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = '#7fb2ff';
    ctx.beginPath(); ctx.arc(950, 100, 200, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(40, 1290, 170, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    var pad = 76;
    ctx.textBaseline = 'alphabetic';

    f('700', 30);
    ctx.fillStyle = '#8fc0ff';
    ctx.fillText('12월 숨은 돈 찾기', pad, 100);
    f('600', 25);
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.fillText('카드포인트 · 숨은보험금 · 통신비 미환급금 · 국세 환급금', pad, 146);

    var boxY = 196, boxH = 300;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,192,255,.36)';
    ctx.lineWidth = 2;
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.stroke();

    f('700', 27);
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillText(sum.counted ? '내가 찾은 돈 합계' : '예상 환급 총액', pad + 40, boxY + 62);

    var amount = won(sum.total);
    var amountSize = amount.length >= 10 ? 78 : (amount.length >= 8 ? 90 : 104);
    f('800', amountSize);
    ctx.fillStyle = sum.total > 0 ? '#8ff0cf' : '#ffffff';
    ctx.fillText(amount, pad + 40, boxY + 186);
    var amountW = ctx.measureText(amount).width;
    f('700', 46);
    ctx.fillText('원', pad + 40 + amountW + 14, boxY + 186);

    f('600', 25);
    ctx.fillStyle = 'rgba(255,255,255,.64)';
    ctx.fillText(sum.counted
      ? sum.counted + '곳에서 확인 · 조회 완료 ' + sum.finished + '곳 / 4곳'
      : '네 곳 금액을 적으면 합계가 나옵니다', pad + 40, boxY + 240);

    /* 배지 */
    f('700', 24);
    var bw = ctx.measureText(b.label).width + 52;
    var bx = W - pad - 40 - bw, by = boxY + 34;
    ctx.fillStyle = 'rgba(143,240,207,.16)';
    roundRect(ctx, bx, by, bw, 48, 24);
    ctx.fill();
    ctx.fillStyle = '#8ff0cf';
    ctx.fillText(b.label, bx + 26, by + 33);

    /* 조회처별 금액 */
    var y = boxY + boxH + 62;
    f('700', 23);
    ctx.fillStyle = 'rgba(255,255,255,.52)';
    ctx.fillText('조회처별 금액', pad, y);
    sum.rows.forEach(function (row, i) {
      var ry = y + 34 + i * 104;
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      roundRect(ctx, pad, ry, W - pad * 2, 84, 18);
      ctx.fill();
      f('600', 26);
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.fillText(row.name, pad + 28, ry + 42);
      f('600', 21);
      ctx.fillStyle = 'rgba(255,255,255,.44)';
      ctx.fillText(row.done ? '조회 완료' : (row.open ? '지금 가능' : row.label), pad + 28, ry + 68);
      f('800', 27);
      ctx.fillStyle = row.amount > 0 ? '#8ff0cf' : 'rgba(255,255,255,.38)';
      var val = row.amount > 0 ? won(row.amount) + '원' : '미확인';
      ctx.fillText(val, W - pad - 28 - ctx.measureText(val).width, ry + 52);
    });

    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.fillText('지금 조회 가능 ' + sum.openNow + '곳 · 조회는 모두 무료', pad + 4, H - 252);

    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(pad, H - 200, W - pad * 2, 2);
    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.74)';
    ctx.fillText('ufssdf987-creator.github.io/hidden-money', pad, H - 148);
    f('600', 20);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.fillText('2026.12.4 기준 · 카드포인트 1P=1원 · 숨은보험금 3영업일 · 국세 5년', pad, H - 106);
    ctx.fillText('조회는 모두 무료입니다 · 이안이아빠 생활 계산기', pad, H - 68);

    return cv;
  }

  function cardFileName() {
    var d = new Date();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return '숨은돈-찾기-' + mm + dd + '.png';
  }

  function saveCard() {
    var cv;
    try { cv = drawCard(); } catch (e) { toast('카드를 만들지 못했어요. 화면을 캡처해 주세요.'); return; }
    if (window.gtag) window.gtag('event', 'card_download', { app: 'hidden-money' });
    cv.toBlob(function (blob) {
      if (!blob) { toast('저장이 안 되면 화면을 길게 눌러 캡처해 주세요.'); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = cardFileName();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('결과 카드를 저장했어요. 단톡방에 올려 보세요!');
    }, 'image/png');
  }

  function shareAction() {
    if (window.gtag) window.gtag('event', 'share_action', { app: 'hidden-money' });
    var text = shareText();
    if (navigator.share) {
      navigator.share({ title: '12월 숨은 돈 찾기', text: text }).catch(function () { /* 취소 */ });
      return;
    }
    copyText(text);
  }

  function initShare() {
    var b = $('#shareResult');
    if (b) b.addEventListener('click', function () {
      copyText(shareText());
      if (window.gtag) window.gtag('event', 'share_result', { app: 'hidden-money' });
    });
    var save = $('#saveCard');
    if (save) save.addEventListener('click', saveCard);
    var share = $('#shareAction');
    if (share) share.addEventListener('click', shareAction);
    var open = $('#openFirst');
    if (open) open.addEventListener('click', function () {
      for (var i = 0; i < C.ITEMS.length; i++) {
        var it = C.ITEMS[i];
        if (!state.done[it.key] && C.isOpen(it.key)) {
          window.open(it.url, '_blank', 'noopener');
          return;
        }
      }
      var first = C.ITEMS[0];
      window.open(first.url, '_blank', 'noopener');
    });
  }

  function initExample() {
    var b = $('#fillExample');
    if (b) b.addEventListener('click', function () {
      state.cardpoint = 12400;
      state.insure = 84000;
      state.smartchoice = 32000;
      state.hometax = 21000;
      $$('[data-amount]').forEach(function (input) {
        var key = input.getAttribute('data-amount');
        input.value = state[key] || '';
      });
      update();
      saveState();
      toast('예시 금액을 넣었습니다. 실제 조회 금액으로 바꿔 보세요.');
    });
    var c = $('#clearAmounts');
    if (c) c.addEventListener('click', function () {
      C.ITEMS.forEach(function (it) { state[it.key] = 0; });
      $$('[data-amount]').forEach(function (input) { input.value = ''; });
      update();
      saveState();
    });
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (!btn) return;
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return;
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) { toast('브라우저 메뉴에서 "홈 화면에 추가"를 눌러 주세요.'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* 무시 */ });
      });
    }
  }

  function boot() {
    cacheEls();
    loadState();
    renderList();
    initTabs();
    initTheme();
    initShare();
    initExample();
    initPromo();
    initAds();
    initInstall();
    initServiceWorker();
    update();
    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
    setInterval(function () { renderOpenTags(); }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
