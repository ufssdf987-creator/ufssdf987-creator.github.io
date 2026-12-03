/* 오늘의 로켓배송 핫딜 — app.js
   deals.json 하나만 갈아끼우면 화면이 그대로 갱신됩니다. */
(function () {
  'use strict';

  var state = { data: null, filter: '전체' };
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) { return Number(n).toLocaleString('ko-KR'); }

  function fmtDate(iso) {
    var d = new Date(iso + 'T00:00:00+09:00');
    if (isNaN(d)) return iso;
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0') + ' (' + WEEK[d.getDay()] + ')';
  }
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm + ' 기준';
  }

  function cardHtml(item, i) {
    var img = item.image ? esc(item.image) : '';
    var badge = item.badge ? '<span class="badge' + (/와우|골드/.test(item.badge) ? ' gold' : '') + '">' + esc(item.badge) + '</span>' : '';
    return '' +
      '<li class="deal-card" data-cat="' + esc(item.category || '') + '">' +
        '<div class="deal-thumb">' +
          (img ? '<img src="' + img + '" alt="' + esc(item.short || item.name) + '" width="124" height="124" loading="lazy" decoding="async">' : '') +
          '<span class="rank" aria-hidden="true">' + (i + 1) + '</span>' +
        '</div>' +
        '<div class="deal-body">' +
          '<div class="deal-top">' + badge + (item.category ? '<span class="cat">' + esc(item.category) + '</span>' : '') + '</div>' +
          '<h3 class="deal-name">' + esc(item.short || item.name) + '</h3>' +
          '<p class="price-row">' +
            '<span class="discount">' + Number(item.discount) + '%</span>' +
            '<span class="sale">' + won(item.salePrice) + '<em>원</em></span>' +
            '<span class="origin">' + won(item.originPrice) + '원</span>' +
          '</p>' +
          (item.unit ? '<p class="unit">' + esc(item.unit) + '</p>' : '') +
          (item.why ? '<p class="why">' + esc(item.why) + '</p>' : '') +
          '<a class="buy" href="' + esc(item.url) + '" target="_blank" rel="sponsored noopener noreferrer">' +
            '쿠팡에서 ' + won(item.salePrice) + '원에 보기 <span class="arrow" aria-hidden="true">→</span>' +
          '</a>' +
        '</div>' +
      '</li>';
  }

  function categories(items) {
    var seen = ['전체'];
    items.forEach(function (it) {
      if (it.category && seen.indexOf(it.category) < 0) seen.push(it.category);
    });
    return seen;
  }

  function renderChips() {
    var box = $('filterChips');
    var cats = categories(state.data.items);
    box.innerHTML = cats.map(function (c) {
      return '<button type="button" class="chip" data-cat="' + esc(c) + '" aria-pressed="' + (c === state.filter) + '">' + esc(c) + '</button>';
    }).join('');
  }

  function renderList() {
    var items = state.data.items;
    var list = items.filter(function (it) { return state.filter === '전체' || it.category === state.filter; });
    $('dealList').innerHTML = list.length
      ? list.map(function (it, i) { return cardHtml(it, i); }).join('')
      : '<li class="empty">이 카테고리 상품은 오늘 없습니다. 내일 아침 다시 확인해 주세요.</li>';
    $('listMeta').textContent = state.filter === '전체'
      ? '전체 ' + list.length + '개 · 할인율 높은 순서는 아니고, 오늘 쓰기 좋은 순서입니다.'
      : state.filter + ' ' + list.length + '개';
  }

  function renderHead() {
    var d = state.data;
    $('dateText').textContent = fmtDate(d.date);
    $('updatedText').textContent = d.updated ? fmtTime(d.updated) : '';
    if (d.lead) $('leadText').textContent = d.lead;
    if (d.endsLabel) $('endsText').textContent = '⏰ ' + d.endsLabel;
    if (d.priceNote) $('priceNote').textContent = d.priceNote;
    if (d.disclosure) $('disclosureText').textContent = d.disclosure;
    $('dataDate').textContent = d.date;
    $('dataDate').setAttribute('datetime', d.date);
    var maxDiscount = Math.max.apply(null, d.items.map(function (it) { return Number(it.discount) || 0; }));
    $('statMax').textContent = maxDiscount + '%';
    $('statCount').textContent = String(d.items.length);
    $('heroTitle').innerHTML = '오늘 살 만한 것만<br>' + d.items.length + '개 골랐습니다';
    document.title = d.title + ' | ' + fmtDate(d.date).replace(/ \(.\)$/, '') + ' 골드박스';
  }

  function bindEvents() {
    $('filterChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.filter = btn.getAttribute('data-cat');
      Array.prototype.forEach.call(this.querySelectorAll('.chip'), function (c) {
        c.setAttribute('aria-pressed', String(c === btn));
      });
      renderList();
    });
    $('themeBtn').addEventListener('click', function () {
      var root = document.documentElement;
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      $('themeIcon').textContent = next === 'dark' ? '☀️' : '🌙';
      try { localStorage.setItem('deals.theme', next); } catch (e) { /* 저장 불가 시 무시 */ }
    });
  }

  function fail(msg) {
    $('dealList').innerHTML = '<li class="empty">' + esc(msg) + '</li>';
    $('listMeta').textContent = '';
  }

  function boot() {
    if (document.documentElement.getAttribute('data-theme') === 'dark') $('themeIcon').textContent = '☀️';
    bindEvents();
    fetch('deals.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (!data || !Array.isArray(data.items) || !data.items.length) throw new Error('empty');
        state.data = data;
        renderHead();
        renderChips();
        renderList();
      })
      .catch(function () {
        fail('오늘의 핫딜 목록을 불러오지 못했습니다. 새로고침하거나 잠시 뒤 다시 열어 주세요.');
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
