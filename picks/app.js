/* 이안아빠의 살림·꿀템 픽 — app.js
   picks.json + ../deals/deals.json 두 개를 함께 읽어 한 화면에서 전환합니다.
   · picks.json 만 갈아끼우면 영상 추천템, deals.json 만 갈아끼우면 오늘의 핫딜이 그대로 갱신됩니다.
   · 릴스·클립 유입용: 번호(#01)·제품명 실시간 검색 + 카테고리 칩 + 해시(#01) 바로가기.
   · 매일 07:10 deals.json 이 갱신되면 이 페이지의 핫딜도 자동으로 최신이 됩니다. */
(function () {
  'use strict';

  var DEALS_URL = '../deals/deals.json';
  var state = {
    picks: null, deals: null,
    view: 'picks', filter: '전체', situation: '전체', query: '', pending: ''
  };
  var DEFAULT_HERO = { title: '', lead: '' };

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
  function won(v) { return num(v); }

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
  function containsAll(hay, toks) {
    var flat = hay.replace(/ /g, '');
    for (var i = 0; i < toks.length; i++) {
      /* 띄어쓰기 없이 친 경우(샤크청소기)도 같은 결과가 나오게 */
      if (hay.indexOf(toks[i]) < 0 && flat.indexOf(toks[i].replace(/ /g, '')) < 0) return false;
    }
    return true;
  }

  /* ── 데이터 접근 ─────────────────────────────────────────── */
  function isDeals() { return state.view === 'deals'; }
  function currentItems() {
    if (isDeals()) return (state.deals && state.deals.items) || [];
    return (state.picks && state.picks.items) || [];
  }
  function pickPlatform(item) {
    var p = (state.picks && state.picks.platforms) || {};
    return p[item.platform] || { label: item.platformLabel || item.platform || '제휴 링크', cta: '판매처에서 보기', short: '' };
  }
  /* deals.json 의 이미지 경로는 /deals/ 기준 상대경로(img/...) → /picks/ 에서 쓸 때 앞에 붙입니다 */
  function dealImg(src) {
    if (!src) return '';
    if (/^(https?:)?\/\//.test(src) || src.charAt(0) === '/') return src;
    return '../deals/' + src.replace(/^\.\//, '');
  }

  function haystack(item, plat) {
    var parts = [
      item.no, '#' + item.no, item.id, item.name, item.short, item.brand,
      item.category, (item.keywords || []).join(' '),
      plat ? plat.label : '', item.platform
    ];
    return norm(parts.join(' '));
  }
  function dealHaystack(item) {
    var parts = [
      item.id, item.name, item.short, item.brand, item.category, item.badge,
      item.why, item.unit, (item.keywords || []).join(' ')
    ];
    return norm(parts.join(' '));
  }
  function matches(item, plat, toks) {
    if (!toks.length) return true;
    return containsAll(haystack(item, plat), toks);
  }
  function dealMatches(item, toks) {
    if (!toks.length) return true;
    return containsAll(dealHaystack(item), toks);
  }

  /* ── 카드 ────────────────────────────────────────────────── */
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

  function pickCardHtml(item) {
    var plat = pickPlatform(item);
    var img = item.image
      ? '<img src="' + esc(item.image) + '" alt="' + esc(item.name) + '" width="600" height="450" loading="lazy" decoding="async">'
      : '<div class="no-img" aria-hidden="true">🛍️</div>';
    return '' +
      '<li class="pick-card" id="p' + esc(item.no) + '" data-cat="' + esc(item.category || '') + '" data-no="' + esc(item.no) + '">' +
        '<div class="pick-media">' +
          img +
          '<span class="pick-no">#' + esc(item.no) + '</span>' +
        '</div>' +
        '<div class="pick-body">' +
          '<p class="pick-meta">' +
            (item.category ? '<span class="pick-cat">' + esc(item.category) + '</span>' : '') +
            '<span class="pick-plat">' + esc(plat.label) + '</span>' +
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

  function dealCardHtml(item, i) {
    var img = item.image
      ? '<img src="' + esc(dealImg(item.image)) + '" alt="' + esc(item.short || item.name) + '" width="240" height="240" loading="lazy" decoding="async">'
      : '<span class="deal-noimg" aria-hidden="true">🛒</span>';
    var badge = item.badge
      ? '<span class="deal-badge' + (/와우|골드/.test(item.badge) ? ' gold' : '') + '">' + esc(item.badge) + '</span>'
      : '';
    return '' +
      '<li class="deal-card" id="deal-' + esc(item.id || i) + '" data-cat="' + esc(item.category || '') + '">' +
        '<div class="deal-thumb">' +
          img +
          '<span class="deal-rank" aria-hidden="true">' + (i + 1) + '</span>' +
        '</div>' +
        '<div class="deal-body">' +
          '<div class="deal-top">' + badge +
            (item.category ? '<span class="deal-cat">' + esc(item.category) + '</span>' : '') +
          '</div>' +
          '<h3 class="deal-name">' + esc(item.short || item.name) + '</h3>' +
          '<p class="deal-price">' +
            '<span class="deal-discount">' + Number(item.discount) + '%</span>' +
            '<span class="deal-sale">' + won(item.salePrice) + '<em>원</em></span>' +
            '<span class="deal-origin">' + won(item.originPrice) + '원</span>' +
          '</p>' +
          (item.unit ? '<p class="deal-unit">' + esc(item.unit) + '</p>' : '') +
          (item.why ? '<p class="deal-why">' + esc(item.why) + '</p>' : '') +
          '<a class="deal-buy" href="' + esc(item.url) + '" target="_blank" rel="sponsored noopener noreferrer">' +
            '쿠팡에서 ' + won(item.salePrice) + '원에 보기 <span class="arrow" aria-hidden="true">→</span>' +
          '</a>' +
        '</div>' +
      '</li>';
  }

  /* ── 칩 ──────────────────────────────────────────────────── */
  function categories() {
    var base;
    if (isDeals()) {
      base = [];
      ((state.deals && state.deals.items) || []).forEach(function (it) {
        if (it.category && base.indexOf(it.category) < 0) base.push(it.category);
      });
    } else {
      base = (state.picks && state.picks.categories && state.picks.categories.slice()) || [];
      ((state.picks && state.picks.items) || []).forEach(function (it) {
        if (it.category && base.indexOf(it.category) < 0) base.push(it.category);
      });
    }
    return ['전체'].concat(base);
  }

  function renderChips() {
    var box = $('filterChips');
    var all = currentItems();
    var counts = {};
    all.forEach(function (it) { if (it.category) counts[it.category] = (counts[it.category] || 0) + 1; });
    box.innerHTML = categories().map(function (c) {
      var n = c === '전체' ? all.length : (counts[c] || 0);
      return '<button type="button" class="chip' + (n ? '' : ' chip-empty') + '" data-cat="' + esc(c) + '" aria-pressed="' + (c === state.filter) + '">' + esc(c) +
        '<span class="chip-n" aria-hidden="true">' + n + '</span></button>';
    }).join('');
    renderSituationChips();
  }

  /* 상황별 칩(겨울나기·집안일·아이방 …) — picks.json 의 items[].situations 에서 만듭니다. 핫딜 탭에서는 숨김 */
  function situationList() {
    var p = state.picks || {};
    var base = (p.situations || []).slice();
    (p.items || []).forEach(function (it) {
      (it.situations || []).forEach(function (s) { if (base.indexOf(s) < 0) base.push(s); });
    });
    return base;
  }

  function renderSituationChips() {
    var box = $('situationChips');
    if (!box) return;
    var list = isDeals() ? [] : situationList();
    if (!list.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    var items = (state.picks && state.picks.items) || [];
    var counts = {};
    items.forEach(function (it) {
      (it.situations || []).forEach(function (s) { counts[s] = (counts[s] || 0) + 1; });
    });
    box.hidden = false;
    box.innerHTML = '<span class="sits-label" aria-hidden="true">상황별</span>' +
      ['전체'].concat(list).map(function (s) {
        var n = s === '전체' ? items.length : (counts[s] || 0);
        return '<button type="button" class="chip sit-chip' + (n ? '' : ' chip-empty') + '" data-sit="' + esc(s) + '" aria-pressed="' + (s === state.situation) + '">' + esc(s) +
          '<span class="chip-n" aria-hidden="true">' + n + '</span></button>';
      }).join('');
  }

  function visible() {
    var toks = tokens(state.query);
    return currentItems().filter(function (it) {
      if (state.filter !== '전체' && it.category !== state.filter) return false;
      if (!isDeals() && state.situation !== '전체' && (it.situations || []).indexOf(state.situation) < 0) return false;
      return isDeals() ? dealMatches(it, toks) : matches(it, pickPlatform(it), toks);
    });
  }

  /* ── 목록 ────────────────────────────────────────────────── */
  function emptyHtml(title, sub) {
    return '<li class="empty">' +
      '<p class="empty-title">' + esc(title) + '</p>' +
      '<p class="empty-sub">' + esc(sub) + '</p>' +
      '<button type="button" class="reset" data-reset="1">전체 ' + (isDeals() ? '상품' : '제품') + ' 보기</button>' +
      '</li>';
  }

  function renderList() {
    var list = visible();
    var q = state.query.trim();
    var dealView = isDeals();
    var noun = dealView ? '상품' : '제품';
    var meta = $('listMeta');
    var box = dealView ? $('dealList') : $('pickList');

    if (dealView && !state.deals) {
      box.innerHTML = emptyHtml('오늘의 핫딜을 불러오지 못했어요.', '잠시 뒤 새로고침하거나 /deals/ 페이지에서 바로 확인할 수 있습니다.');
      meta.textContent = '';
      return;
    }

    if (list.length) {
      box.innerHTML = dealView
        ? list.map(dealCardHtml).join('')
        : list.map(pickCardHtml).join('');
      var catPart = state.filter === '전체' ? '' : '‘' + state.filter + '’ ';
      var sitPart = (!dealView && state.situation !== '전체') ? '‘' + state.situation + '’ ' : '';
      if (q) {
        meta.textContent = '‘' + q + '’ ' + catPart + sitPart + '검색 결과 ' + list.length + '개';
      } else if (state.filter === '전체' && (dealView || state.situation === '전체')) {
        meta.textContent = dealView
          ? '전체 ' + list.length + '개 · 오늘 쓰기 좋은 순서입니다.'
          : '전체 ' + list.length + '개 · 영상에서 소개한 순서대로입니다.';
      } else {
        meta.textContent = catPart + sitPart + list.length + '개';
      }
    } else {
      var title, sub;
      var cond = [];
      if (state.filter !== '전체') cond.push('‘' + state.filter + '’');
      if (!dealView && state.situation !== '전체') cond.push('‘' + state.situation + '’');
      if (q && cond.length) {
        title = '‘' + q + '’ · ' + cond.join(' · ') + '에서 맞는 ' + noun + '이 없어요.';
        sub = cond.join(' · ') + ' 조건 안에서만 찾았습니다. 필터를 ‘전체’로 바꾸면 다른 곳에서 찾힐 수 있어요.';
      } else if (q) {
        title = '‘' + q + '’에 맞는 ' + noun + '이 없어요.';
        sub = dealView
          ? '상품명 일부(예: 프라이팬)나 카테고리 칩으로 다시 찾아보세요. 오늘 들어온 상품만 보여 줍니다.'
          : '번호(#01)나 제품명 일부로 다시 찾아보세요. 띄어쓰기를 바꾸면 찾히는 경우도 있습니다(예: 샤크 청소기).';
      } else {
        if (dealView) {
          title = state.filter + ' 카테고리에는 오늘 상품이 없어요.';
          sub = '내일 아침 7시에 새 골드박스로 바뀝니다. ‘전체’로 보면 오늘 상품이 모두 나옵니다.';
        } else if (state.situation !== '전체' && state.filter === '전체') {
          title = '‘' + state.situation + '’ 상황 제품은 아직 준비 중이에요.';
          sub = '다음 영상에서 소개되는 대로 이 자리에 올라갑니다. ‘전체’로 보면 지금 올라온 제품을 모두 볼 수 있어요.';
        } else {
          title = state.filter + ' 카테고리는 아직 준비 중이에요.';
          sub = '다음 영상에서 소개되는 대로 이 자리에 올라갑니다. ‘전체’로 보면 지금 올라온 제품을 모두 볼 수 있어요.';
        }
      }
      box.innerHTML = emptyHtml(title, sub);
      meta.textContent = '';
    }

    flushPending();
  }

  function flushPending() {
    if (!state.pending) return;
    var id = state.pending;
    state.pending = '';
    var target = document.getElementById(id);
    if (!target) return;
    target.classList.add('is-target');
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setTimeout(function () { target.classList.remove('is-target'); }, 2600);
  }

  /* ── 머리말·탭·고지 ─────────────────────────────────────── */
  function renderHead() {
    var p = state.picks;
    var d = state.deals;
    var pc = (p.items || []).length;
    var dc = d ? (d.items || []).length : 0;

    $('countChip').textContent = '추천템 ' + pc + (dc ? ' · 핫딜 ' + dc : '');
    $('picksTabCount').textContent = String(pc);
    $('dealsTabCount').textContent = String(dc);
    $('hotBadge').hidden = !dc;
    $('hotBadgeCount').textContent = String(dc);

    if (!DEFAULT_HERO.title) DEFAULT_HERO.title = $('heroTitle').innerHTML;
    if (p.lead) DEFAULT_HERO.lead = p.lead;
    else if (!DEFAULT_HERO.lead) DEFAULT_HERO.lead = $('leadText').textContent;

    var latest = p.updated ? String(p.updated).slice(0, 10) : (p.items[0] && p.items[0].added) || '';
    if (latest) {
      $('dataDate').textContent = latest;
      $('dataDate').setAttribute('datetime', latest);
    }
    document.title = (p.title || '살림·꿀템 픽') + ' | 영상에 나온 번호로 바로 찾기';
    renderDisclosure();
    injectJsonLd();
  }

  /* 이 페이지에 실제로 걸린 플랫폼의 고지만 모아서 표시 (네이버 + 쿠팡 둘 다) */
  function renderDisclosure() {
    var p = state.picks;
    var d = state.deals;
    var seen = [];
    (p.items || []).forEach(function (it) {
      if (it.platform && seen.indexOf(it.platform) < 0) seen.push(it.platform);
    });
    if (d && (d.items || []).length && seen.indexOf('coupang') < 0) seen.push('coupang');

    var box = $('disclosureList');
    var parts = [];
    var labels = [];
    seen.forEach(function (key) {
      var plat = (p.platforms || {})[key] || {};
      if (plat.label) labels.push(plat.label);
      if (key === 'coupang' && d && d.disclosure) { parts.push(d.disclosure); return; }
      if (plat.disclosure) parts.push(plat.disclosure);
    });
    box.innerHTML = parts.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') +
      (p.disclosureNote ? '<p class="note">' + esc(p.disclosureNote) + '</p>' : '');

    /* 스크롤 전 첫 화면에서도 대가성 고지를 바로 보게 — 목록 위 짧은 고지 */
    var top = $('disclosureTop');
    if (top) {
      var names = labels.length ? labels.join('·') + ' 활동의 일환으로, ' : '';
      top.innerHTML = '<span class="dt-badge">광고</span>' +
        '<span class="dt-text">이 페이지는 ' + esc(names) + '구매 시 일정액의 수수료를 제공받습니다. <a href="#disclosure">고지 전문</a></span>';
      top.hidden = !labels.length;
    }
  }

  /* 검색엔진·미리보기용 구조화 데이터 — picks.json 이 바뀌면 함께 갱신됩니다 */
  function injectJsonLd() {
    var p = state.picks;
    if (!p) return;
    var old = document.getElementById('picksJsonLd');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var canon = document.querySelector('link[rel="canonical"]');
    var desc = document.querySelector('meta[name="description"]');
    var ld = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: p.title,
      description: desc ? desc.getAttribute('content') : '',
      url: canon ? canon.getAttribute('href') : location.href.split('#')[0],
      inLanguage: 'ko-KR',
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: (p.items || []).length,
        itemListElement: (p.items || []).map(function (it, i) {
          return {
            '@type': 'ListItem',
            position: i + 1,
            name: it.name,
            url: it.url
          };
        })
      }
    };
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = 'picksJsonLd';
    s.textContent = JSON.stringify(ld);
    document.head.appendChild(s);
  }

  function syncViewUi() {
    var dealView = isDeals();
    var p = state.picks;
    var d = state.deals;

    $('pickList').hidden = dealView;
    $('dealList').hidden = !dealView;

    var ends = $('dealEnds');
    if (dealView && d && d.endsLabel) {
      ends.hidden = false;
      ends.textContent = '⏰ ' + d.endsLabel;
    } else {
      ends.hidden = true;
    }

    $('tipText').textContent = dealView
      ? (d && d.priceNote) || '표시 가격은 쿠팡 파트너스 링크 기준 일반 판매가입니다. 쿠팡 와우회원은 더 낮은 가격이 보일 수 있고, 특가는 조기 종료·소진될 수 있습니다.'
      : (p && p.tip) || '새 영상에서 소개한 제품은 다음 번호(#02, #03…)로 이어서 올라갑니다.';

    $('searchInput').placeholder = dealView
      ? '프라이팬 · 세제 · 화장지'
      : '#01 · 샤크 · 청소기';

    $('heroTitle').innerHTML = dealView
      ? '오늘 골드박스에서<br>살 만한 것만 골랐어요'
      : (DEFAULT_HERO.title || $('heroTitle').innerHTML);
    $('leadText').textContent = dealView
      ? (d && d.lead) || '오늘 골드박스 상품을 3인 가구·아이·현장 기준으로 골랐습니다.'
      : (DEFAULT_HERO.lead || $('leadText').textContent);

    Array.prototype.forEach.call($('viewTabs').querySelectorAll('.view-tab'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === state.view));
    });
  }

  function setView(view) {
    var next = view === 'deals' ? 'deals' : 'picks';
    if (state.view !== next) { state.filter = '전체'; state.situation = '전체'; }
    state.view = next;
    try { localStorage.setItem('picks.view', next); } catch (e) { /* 저장 불가 시 무시 */ }
    syncViewUi();
    renderChips();
    renderList();
  }

  /* ── 해시(#01 · #hot · ?no=1) ────────────────────────────── */
  function applyHash() {
    var hash = (location.hash || '').toLowerCase();
    if (hash === '#hot' || hash === '#deals' || hash === '#deal') {
      setView('deals');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    var m = hash.match(/^#deal-(.+)$/);
    if (m) {
      var deals = (state.deals && state.deals.items) || [];
      var hit = deals.filter(function (it) { return String(it.id).toLowerCase() === m[1]; })[0];
      if (hit) {
        state.query = '';
        $('searchInput').value = '';
        $('clearBtn').hidden = true;
        setView('deals');
        state.pending = 'deal-' + hit.id;
        renderList();
        return;
      }
    }

    var raw = (location.hash || '') + '|' + (location.search || '');
    var mm = raw.match(/(?:#|\bno=)(\d{1,2})/);
    if (!mm) return;
    var no = mm[1].length === 1 ? '0' + mm[1] : mm[1];
    var item = ((state.picks && state.picks.items) || []).filter(function (it) { return String(it.no) === no; })[0];
    if (!item) return;
    state.query = '';
    $('searchInput').value = '';
    $('clearBtn').hidden = true;
    setView('picks');
    state.pending = 'p' + no;
    renderList();
  }

  function resetAll() {
    state.query = '';
    state.filter = '전체';
    state.situation = '전체';
    $('searchInput').value = '';
    $('clearBtn').hidden = true;
    renderChips();
    renderList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ── 이벤트 ──────────────────────────────────────────────── */
  function bindEvents() {
    $('viewTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('.view-tab');
      if (!btn) return;
      var view = btn.getAttribute('data-view');
      if (view === state.view) return;
      setView(view);
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    });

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
      renderChips();
      renderList();
    });
    var sits = $('situationChips');
    if (sits) {
      sits.addEventListener('click', function (e) {
        var btn = e.target.closest('.sit-chip');
        if (!btn) return;
        state.situation = btn.getAttribute('data-sit');
        renderSituationChips();
        renderList();
      });
    }
    var hotJump = $('hotJump');
    if (hotJump) {
      hotJump.addEventListener('click', function () {
        setView('deals');
        var anchor = $('viewTabs') || $('main');
        if (anchor && anchor.scrollIntoView) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    ['pickList', 'dealList'].forEach(function (id) {
      $(id).addEventListener('click', function (e) {
        if (e.target.closest('[data-reset]')) resetAll();
      });
    });
    $('themeBtn').addEventListener('click', function () {
      var root = document.documentElement;
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      $('themeIcon').textContent = next === 'dark' ? '☀️' : '🌙';
      try { localStorage.setItem('picks.theme', next); } catch (e) { /* 저장 불가 시 무시 */ }
    });
    window.addEventListener('hashchange', function () { if (state.picks) applyHash(); });

    /* 검색창이 위에 붙었을 때만 경계선을 보여 줍니다 */
    var tb = $('toolbar');
    function stuck() { tb.classList.toggle('is-stuck', tb.getBoundingClientRect().top <= 1); }
    window.addEventListener('scroll', stuck, { passive: true });
    stuck();
  }

  /* ── 시작 ────────────────────────────────────────────────── */
  function fail(msg) {
    $('pickList').innerHTML = '<li class="empty"><p class="empty-title">' + esc(msg) + '</p>' +
      '<p class="empty-sub">잠시 뒤 새로고침해 주세요. 영상 설명의 링크로도 바로 이동할 수 있습니다.</p></li>';
    $('dealList').hidden = true;
    $('listMeta').textContent = '';
  }

  function loadJson(url) {
    return fetch(url, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }

  function boot() {
    if (document.documentElement.getAttribute('data-theme') === 'dark') $('themeIcon').textContent = '☀️';
    bindEvents();

    var savedView = 'picks';
    try { savedView = localStorage.getItem('picks.view') || 'picks'; } catch (e) { /* 무시 */ }

    /* deals.json 이 늦거나 잠깐 실패해도 추천템은 그대로 보여 줍니다 */
    var dealsPromise = loadJson(DEALS_URL).catch(function () { return null; });

    Promise.all([loadJson('picks.json'), dealsPromise])
      .then(function (res) {
        var picks = res[0];
        var deals = res[1];
        if (!picks || !Array.isArray(picks.items) || !picks.items.length) throw new Error('empty');
        state.picks = picks;
        if (deals && Array.isArray(deals.items) && deals.items.length) state.deals = deals;

        renderHead();
        state.view = savedView === 'deals' ? 'deals' : 'picks';
        syncViewUi();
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
