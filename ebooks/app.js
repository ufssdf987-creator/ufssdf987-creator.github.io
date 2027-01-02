/* 전자책 서재 (/ebooks/) — 카테고리 필터·검색·테마 */
(function () {
  'use strict';

  var CAT_LABEL = { income: '부업·수익', tax: '주식·절세', electric: '전기·현장' };
  var STATUS_LABEL = { sale: '판매 중', review: '크몽 심사 중', store: '서점 유통' };
  /* 목록 정렬 — 판매 중(sale)을 맨 위로, 그다음 심사 중(review), 서점 유통(store) */
  var STATUS_ORDER = { sale: 0, review: 1, store: 2 };
  var state = { cat: 'all', q: '', books: [], cats: [], services: [] };

  var grid = document.getElementById('bookGrid');
  var chips = document.getElementById('filterChips');
  var meta = document.getElementById('listMeta');
  var empty = document.getElementById('emptyState');
  var search = document.getElementById('searchInput');
  var serviceGrid = document.getElementById('serviceGrid');
  var serviceCount = document.getElementById('serviceCount');
  var servicesSection = document.getElementById('servicesSection');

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
      cta = '<a class="cta-kmong" href="' + esc(book.kmong) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(book.title) + ' — 크몽에서 구매">크몽에서 구매 →</a>';
    } else if (book.status === 'store') {
      cta = '<span class="cta-wait">서점 유통 중</span>';
    } else {
      cta = '<span class="cta-wait">크몽 심사 중 · 곧 오픈</span>';
    }
    return '' +
      '<li class="book' + (book.featured ? ' is-featured' : '') + '">' +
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

  /* 크몽 제작 서비스 — 전자책 그리드·카테고리 필터와 섞지 않고 별도 섹션에만 그린다 */
  function serviceCard(s) {
    var points = (s.points || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
    var catLine = s.kmongCat ? '<p class="service-cat">' + esc(s.kmongCat) + '</p>' : '';
    var price = won(s.price) + esc(s.priceNote || '');
    var cta = s.kmong
      ? '<a class="cta-kmong" href="' + esc(s.kmong) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(s.title) + ' — 크몽에서 보기">크몽에서 보기 →</a>'
      : '';
    return '' +
      '<li class="book service">' +
        '<div class="book-top"><span class="tag tag-service">' + esc(s.serviceTag || '제작 서비스') + '</span>' +
          '<span class="book-price">' + price + '</span>' +
        '</div>' +
        '<h3>' + esc(s.title) + '</h3>' +
        catLine +
        '<p class="blurb">' + esc(s.blurb) + '</p>' +
        '<ul class="points">' + points + '</ul>' +
        '<div class="book-cta">' + cta + '</div>' +
      '</li>';
  }

  function renderServices() {
    var list = state.services || [];
    if (!serviceGrid) return;
    if (!list.length) {
      if (servicesSection) servicesSection.hidden = true;
      return;
    }
    serviceGrid.innerHTML = list.map(serviceCard).join('');
    if (serviceCount) serviceCount.textContent = list.length + '건';
    var stat = document.getElementById('statService');
    if (stat) stat.textContent = list.length;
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
    if (ao !== bo) return ao - bo;
    return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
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

  /* 검색엔진·미리보기용 구조화 데이터 — ebooks.json 이 바뀌면 함께 갱신됩니다 */
  var PAGE_URL = 'https://ufssdf987-creator.github.io/ebooks/';
  function injectJsonLd(books) {
    var old = document.getElementById('ebooksJsonLd');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var canon = document.querySelector('link[rel="canonical"]');
    var desc = document.querySelector('meta[name="description"]');
    var ld = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: document.title,
      description: desc ? desc.getAttribute('content') : '',
      url: canon ? canon.getAttribute('href') : PAGE_URL,
      inLanguage: 'ko-KR',
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: books.length,
        itemListElement: books.map(function (b, i) {
          var url = (b.status === 'sale' && b.kmong) ? b.kmong : (PAGE_URL + '#' + b.id);
          return {
            '@type': 'ListItem',
            position: i + 1,
            name: b.title,
            description: b.blurb,
            url: url
          };
        })
      }
    };
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = 'ebooksJsonLd';
    s.textContent = JSON.stringify(ld);
    document.head.appendChild(s);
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
      state.services = data.services || [];
      var counts = { sale: 0, review: 0, store: 0 };
      state.books.forEach(function (b) { if (counts[b.status] !== undefined) counts[b.status] += 1; });
      [['statSale', counts.sale], ['statReview', counts.review], ['statStore', counts.store]].forEach(function (pair) {
        var el = document.getElementById(pair[0]);
        if (el) el.textContent = pair[1];
      });
      var chipSale = document.getElementById('chipSale');
      if (chipSale) chipSale.textContent = counts.sale;
      if (data.updated) {
        var d = document.getElementById('dataDate');
        if (d) { d.textContent = data.updated; d.setAttribute('datetime', data.updated); }
        var chipDate = document.getElementById('chipDate');
        if (chipDate) chipDate.textContent = data.updated.replace(/-/g, '.') + ' 기준';
      }
      renderChips();
      render();
      renderServices();
      injectJsonLd(state.books);
    })
    .catch(function () {
      grid.innerHTML = '<li class="loading">목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</li>';
      meta.textContent = '';
    });
})();
