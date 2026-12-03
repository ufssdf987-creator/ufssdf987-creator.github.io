/* 이안아빠의 살림·꿀템 픽 — app.js
   picks.json 하나만 갈아끼우면 화면이 그대로 갱신됩니다.
   릴스·클립 유입용: 번호(#01)·제품명 실시간 검색 + 카테고리 칩 + 해시(#01) 바로가기. */
(function () {
  'use strict';

  var state = { data: null, filter: '전체', query: '', pending: '' };
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(String(iso).length <= 10 ? iso + 'T00:00:00+09:00' : iso);
    if (isNaN(d)) return String(iso);
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  }
  function num(v) { return Number(v).toLocaleString('ko-KR'); }

  /* 검색용 정규화 — '#01' · '#01 샤크' · '샤크청소기' 모두 같은 결과가 나오도록 */
  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[#·・\-_/()[\],.]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function tokens(q) {
    var t = norm(q);
    return t ? t.split(' ') : [];
  }
  function haystack(item, plat) {
    var parts = [
      item.no, '#' + item.no, item.id, item.name, item.short, item.brand,
      item.category, (item.keywords || []).join(' '),
      plat ? plat.label : '', item.platform
    ];
    return norm(parts.join(' '));
  }
  function matches(item, plat, toks) {
    if (!toks.length) return true;
    var hay = haystack(item, plat);
    var flat = hay.replace(/ /g, '');
    for (var i = 0; i < toks.length; i++) {
      /* 띄어쓰기 없이 친 경우(샤크청소기)도 같은 결과가 나오게 */
      if (hay.indexOf(toks[i]) < 0 && flat.indexOf(toks[i].replace(/ /g, '')) < 0) return false;
    }
    return true;
  }

  function platformOf(item) {
    var p = state.data.platforms || {};
    return p[item.platform] || { label: item.platformLabel || item.platform || '제휴 링크', cta: '판매처에서 보기', short: '' };
  }

  function pointsHtml(item) {
    var pts = item.points || [];
    if (!pts.length) return '';
    return '<ul class="points">' + pts.map(function (p) {
      return '<li><span class="tick" aria-hidden="true">✓</span><span>' + esc(p) + '</span></li>';
    }).join('') + '</ul>';
  }

  function ratingHtml(item) {
    var r = item.rating;
    if (!r || !r.score) return '';
    var stars = '★★★★★';
    var label = '평점 ' + r.score + (r.count ? ' · 리뷰 ' + num(r.count) : '');
    return '<p class="rating" aria-label="' + esc(label) + '">' +
      '<span class="stars" aria-hidden="true">' + stars + '</span>' +
      '<strong>' + esc(r.score) + '</strong>' +
      (r.count ? '<span class="review-count">리뷰 ' + num(r.count) + '</span>' : '') +
      '</p>';
  }

  function cardHtml(item) {
    var plat = platformOf(item);
    var img = item.image
      ? '<img src="' + esc(item.image) + '" alt="' + esc(item.name) + '" width="600" height="450" loading="lazy" decoding="async">'
      : '<div class="no-img" aria-hidden="true">🛍️</div>';
    return '' +
      '<li class="pick-card" id="p' + esc(item.no) + '" data-cat="' + esc(item.category || '') + '" data-no="' + esc(item.no) + '">' +
        '<div class="pick-media">' +
          img +
          '<span class="pick-no">#' + esc(item.no) + '</span>' +
          '<span class="pick-plat">' + esc(plat.label) + '</span>' +
        '</div>' +
        '<div class="pick-body">' +
          '<p class="pick-meta">' +
            (item.category ? '<span class="pick-cat">' + esc(item.category) + '</span>' : '') +
            (item.added ? '<span class="pick-added">' + fmtDate(item.added) + ' 정리</span>' : '') +
          '</p>' +
          '<h3 class="pick-name">' + esc(item.name) + '</h3>' +
          pointsHtml(item) +
          ratingHtml(item) +
          '<a class="buy" href="' + esc(item.url) + '" target="_blank" rel="sponsored noopener noreferrer">' +
            esc(plat.cta || '판매처에서 보기') + ' <span class="arrow" aria-hidden="true">→</span>' +
          '</a>' +
          (plat.short ? '<p class="plat-note">' + esc(plat.short) + '</p>' : '') +
        '</div>' +
      '</li>';
  }

  function categories() {
    var base = (state.data.categories && state.data.categories.slice()) || [];
    (state.data.items || []).forEach(function (it) {
      if (it.category && base.indexOf(it.category) < 0) base.push(it.category);
    });
    return ['전체'].concat(base);
  }

  function renderChips() {
    var box = $('filterChips');
    box.innerHTML = categories().map(function (c) {
      return '<button type="button" class="chip" data-cat="' + esc(c) + '" aria-pressed="' + (c === state.filter) + '">' + esc(c) + '</button>';
    }).join('');
  }

  function visible() {
    var toks = tokens(state.query);
    return (state.data.items || []).filter(function (it) {
      if (state.filter !== '전체' && it.category !== state.filter) return false;
      return matches(it, platformOf(it), toks);
    });
  }

  function renderList() {
    var list = visible();
    var q = state.query.trim();
    var meta = $('listMeta');
    var box = $('pickList');

    if (list.length) {
      box.innerHTML = list.map(cardHtml).join('');
      if (q) {
        meta.textContent = '‘' + q + '’ 검색 결과 ' + list.length + '개';
      } else if (state.filter === '전체') {
        meta.textContent = '전체 ' + list.length + '개 · 영상에서 소개한 순서대로입니다.';
      } else {
        meta.textContent = state.filter + ' ' + list.length + '개';
      }
    } else {
      var title, sub;
      if (q) {
        title = '‘' + q + '’에 맞는 제품이 없어요.';
        sub = '번호(#01)나 제품명 일부로 다시 찾아보세요. 띄어쓰기를 바꾸면 찾히는 경우도 있습니다(예: 샤크 청소기).';
      } else {
        title = state.filter + ' 카테고리는 아직 준비 중이에요.';
        sub = '다음 영상에서 소개되는 대로 이 자리에 올라갑니다.';
      }
      box.innerHTML = '<li class="empty">' +
        '<p class="empty-title">' + esc(title) + '</p>' +
        '<p class="empty-sub">' + esc(sub) + '</p>' +
        '<button type="button" class="reset" data-reset="1">전체 제품 보기</button>' +
        '</li>';
      meta.textContent = '';
    }

    if (state.pending) {
      var target = document.getElementById('p' + state.pending);
      state.pending = '';
      if (target) {
        target.classList.add('is-target');
        target.scrollIntoView({ block: 'start', behavior: 'smooth' });
        setTimeout(function () { target.classList.remove('is-target'); }, 2600);
      }
    }
  }

  function renderHead() {
    var d = state.data;
    var count = (d.items || []).length;
    $('countChip').textContent = count + '개 등록';
    if (d.lead) $('leadText').textContent = d.lead;
    if (d.tip) $('tipText').textContent = d.tip;
    var latest = d.updated ? String(d.updated).slice(0, 10) : (d.items[0] && d.items[0].added) || '';
    if (latest) {
      $('dataDate').textContent = latest;
      $('dataDate').setAttribute('datetime', latest);
    }
    document.title = (d.title || '살림·꿀템 픽') + ' | 영상에 나온 번호로 바로 찾기';

    /* 이 페이지에 실제로 걸린 플랫폼의 고지만 모아서 표시 */
    var seen = [];
    (d.items || []).forEach(function (it) {
      if (it.platform && seen.indexOf(it.platform) < 0) seen.push(it.platform);
    });
    var box = $('disclosureList');
    box.innerHTML = seen.map(function (key) {
      var p = (d.platforms || {})[key] || {};
      return '<p>' + esc(p.disclosure || '') + '</p>';
    }).join('') + (d.disclosureNote ? '<p class="note">' + esc(d.disclosureNote) + '</p>' : '');
  }

  function applyHash() {
    var raw = (location.hash || '') + '|' + (location.search || '');
    var m = raw.match(/(?:#|\bno=)(\d{1,2})/);
    if (!m) return;
    var no = m[1].length === 1 ? '0' + m[1] : m[1];
    var hit = (state.data.items || []).filter(function (it) { return String(it.no) === no; })[0];
    if (!hit) return;
    state.query = '';
    state.filter = '전체';
    $('searchInput').value = '';
    $('clearBtn').hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-cat') === '전체'));
    });
    state.pending = no;
    renderList();
  }

  function resetAll() {
    state.query = '';
    state.filter = '전체';
    $('searchInput').value = '';
    $('clearBtn').hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-cat') === '전체'));
    });
    renderList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindEvents() {
    var input = $('searchInput');
    input.addEventListener('input', function () {
      state.query = input.value;
      $('clearBtn').hidden = !input.value;
      renderList();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { input.value = ''; state.query = ''; $('clearBtn').hidden = true; renderList(); }
    });
    $('clearBtn').addEventListener('click', function () {
      input.value = '';
      state.query = '';
      $('clearBtn').hidden = true;
      renderList();
      input.focus();
    });
    $('filterChips').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.filter = btn.getAttribute('data-cat');
      Array.prototype.forEach.call(this.querySelectorAll('.chip'), function (c) {
        c.setAttribute('aria-pressed', String(c === btn));
      });
      renderList();
    });
    $('pickList').addEventListener('click', function (e) {
      var rst = e.target.closest('[data-reset]');
      if (rst) resetAll();
    });
    $('themeBtn').addEventListener('click', function () {
      var root = document.documentElement;
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      $('themeIcon').textContent = next === 'dark' ? '☀️' : '🌙';
      try { localStorage.setItem('picks.theme', next); } catch (e) { /* 저장 불가 시 무시 */ }
    });
    window.addEventListener('hashchange', function () { if (state.data) applyHash(); });

    /* 검색창이 위에 붙었을 때만 경계선을 보여 줍니다 */
    var tb = $('toolbar');
    function stuck() { tb.classList.toggle('is-stuck', tb.getBoundingClientRect().top <= 1); }
    window.addEventListener('scroll', stuck, { passive: true });
    stuck();
  }

  function fail(msg) {
    $('pickList').innerHTML = '<li class="empty"><p class="empty-title">' + esc(msg) + '</p>' +
      '<p class="empty-sub">잠시 뒤 새로고침해 주세요. 영상 설명의 링크로도 바로 이동할 수 있습니다.</p></li>';
    $('listMeta').textContent = '';
  }

  function boot() {
    if (document.documentElement.getAttribute('data-theme') === 'dark') $('themeIcon').textContent = '☀️';
    bindEvents();
    fetch('picks.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (!data || !Array.isArray(data.items) || !data.items.length) throw new Error('empty');
        state.data = data;
        renderHead();
        renderChips();
        renderList();
        applyHash();
      })
      .catch(function () {
        fail('제품 목록을 불러오지 못했습니다.');
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
