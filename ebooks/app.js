/* 전자책 서재 (/ebooks/) — 카테고리 필터·검색·테마 */
(function () {
  'use strict';

  var STORE = 'https://litt.ly/ufssdf987';
  var CAT_LABEL = { income: '부업·수익', tax: '절세·생활', electric: '전기·현장' };
  var STATUS_LABEL = { sale: '판매 중', review: '크몽 심사 중', store: '서점 준비' };
  /* 목록 정렬 — 판매 중(sale)을 맨 위로, 그다음 심사 중(review), 서점 준비(store) */
  var STATUS_ORDER = { sale: 0, review: 1, store: 2 };
  var state = { cat: 'all', q: '', books: [], cats: [] };

  var grid = document.getElementById('bookGrid');
  var chips = document.getElementById('filterChips');
  var meta = document.getElementById('listMeta');
  var empty = document.getElementById('emptyState');
  var search = document.getElementById('searchInput');

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function won(n) {
    return n.toLocaleString('ko-KR') + '원';
  }

  function matches(book) {
    if (state.cat !== 'all' && book.cat !== state.cat) return false;
    if (!state.q) return true;
    var hay = [book.title, book.blurb].concat(book.points, [CAT_LABEL[book.cat] || '']).join(' ').toLowerCase();
    return state.q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) {
      return hay.indexOf(w) !== -1;
    });
  }

  function card(book) {
    var tag = '<span class="tag tag-' + esc(book.cat) + '">' + esc(CAT_LABEL[book.cat] || '') + '</span>';
    if (book.status && STATUS_LABEL[book.status]) {
      tag += '<span class="tag tag-status tag-' + esc(book.status) + '">' + esc(STATUS_LABEL[book.status]) + '</span>';
    }
    if (book.badge) tag += '<span class="tag tag-extra">' + esc(book.badge) + '</span>';
    var pages = book.pages ? '<small>' + book.pages + '쪽</small>' : '';
    var points = book.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
    var note = book.note ? '<p class="book-note">' + esc(book.note) + '</p>' : '';
    var cta;
    if (book.status === 'sale' && book.kmong) {
      cta = '<a class="cta-kmong" href="' + esc(book.kmong) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(book.title) + ' — 크몽에서 구매">크몽에서 구매 →</a>' +
            '<a class="cta-alt" href="' + STORE + '" target="_blank" rel="noopener noreferrer">리틀리에서 구매 →</a>';
    } else {
      cta = '<a class="cta-alt" href="' + STORE + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(book.title) + ' — 리틀리에서 바로 보기">리틀리에서 바로 보기 →</a>';
    }
    return '' +
      '<li class="book">' +
        '<div class="book-top">' + tag +
          '<span class="book-price">' + won(book.price) + pages + '</span>' +
        '</div>' +
        '<h3>' + esc(book.title) + '</h3>' +
        '<p class="blurb">' + esc(book.blurb) + '</p>' +
        '<ul class="points">' + points + '</ul>' +
        note +
        '<div class="book-cta">' + cta + '</div>' +
      '</li>';
  }

  function renderChips() {
    chips.innerHTML = state.cats.map(function (c) {
      var n = c.key === 'all' ? state.books.length : state.books.filter(function (b) { return b.cat === c.key; }).length;
      return '<button type="button" class="chip" role="button" data-cat="' + esc(c.key) + '" aria-pressed="' +
        (state.cat === c.key ? 'true' : 'false') + '">' + esc(c.label) + '<span class="n">' + n + '</span></button>';
    }).join('');
  }

  function byStatus(a, b) {
    var ao = STATUS_ORDER[a.status] === undefined ? 9 : STATUS_ORDER[a.status];
    var bo = STATUS_ORDER[b.status] === undefined ? 9 : STATUS_ORDER[b.status];
    return ao - bo;
  }

  function render() {
    var list = state.books.filter(matches).sort(byStatus);
    grid.innerHTML = list.map(card).join('');
    empty.hidden = list.length > 0;
    var catName = state.cat === 'all' ? '전체' : (state.cats.filter(function (c) { return c.key === state.cat; })[0] || {}).label;
    meta.textContent = (state.q ? '"' + state.q + '" 검색 결과 ' : '') + catName + ' ' + list.length + '권';
    Array.prototype.forEach.call(chips.querySelectorAll('.chip'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-cat') === state.cat ? 'true' : 'false');
    });
  }

  chips.addEventListener('click', function (e) {
    var btn = e.target.closest('.chip');
    if (!btn) return;
    state.cat = btn.getAttribute('data-cat');
    render();
  });

  var t;
  search.addEventListener('input', function () {
    clearTimeout(t);
    t = setTimeout(function () {
      state.q = search.value.trim();
      render();
    }, 120);
  });

  /* 테마 */
  var themeBtn = document.getElementById('themeBtn');
  var themeIcon = document.getElementById('themeIcon');
  function paintTheme() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    themeIcon.textContent = dark ? '☀️' : '🌙';
    themeBtn.setAttribute('aria-label', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
  }
  themeBtn.addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('ebooks.theme', next); } catch (err) { /* 무시 */ }
    paintTheme();
  });
  paintTheme();

  fetch('ebooks.json', { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      state.books = (data.books || []).slice().sort(byStatus);
      state.cats = data.categories || [{ key: 'all', label: '전체' }];
      var total = document.getElementById('statTotal');
      if (total) total.textContent = state.books.length;
      var counts = { sale: 0, review: 0, store: 0 };
      state.books.forEach(function (b) { if (counts[b.status] !== undefined) counts[b.status] += 1; });
      [['statSale', counts.sale], ['statReview', counts.review], ['statStore', counts.store]].forEach(function (pair) {
        var el = document.getElementById(pair[0]);
        if (el) el.textContent = pair[1];
      });
      if (data.store) STORE = data.store;
      if (data.updated) {
        var d = document.getElementById('dataDate');
        if (d) { d.textContent = data.updated; d.setAttribute('datetime', data.updated); }
      }
      renderChips();
      render();
    })
    .catch(function () {
      grid.innerHTML = '<li class="loading">목록을 불러오지 못했습니다. 전체 전자책은 ' +
        '<a href="' + STORE + '" target="_blank" rel="noopener">리틀리 스토어</a>에서 확인하실 수 있습니다.</li>';
      meta.textContent = '';
    });
})();
