/*!
 * app.js — 2027 생활 캘린더 (88호 /life-calendar/) 화면 로직
 * 데이터: data.js (공휴일·기념일·카테고리·템플릿·제휴) / 순수 계산: calendar-core.js
 * 저장: localStorage 'life-calendar.v1' — 서버 전송 없음
 */
(function () {
  'use strict';

  var D = window.LifeCalendarData;
  var C = window.LifeCalendarCore;
  if (!D || !C) return;

  var VERSION = D.VERSION;
  var STORE_KEY = 'life-calendar.v1';
  var MIN_YEAR = D.MIN_YEAR;
  var MAX_YEAR = D.MAX_YEAR;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function pad2(n) { return C.pad2(n); }

  var state = {
    events: [],
    today: '',
    year: 0,
    month: 0,
    selected: '',
    tab: 'calendar',
    listRange: '30',
    search: '',
    hideDone: false,
    editingId: null
  };

  var prevStartVal = '';
  var pickerYear = 0;
  var confirmResolve = null;
  var toastTimer = null;
  var searchTimer = null;
  var resizeTimer = null;
  var lastChipsMax = 0;

  // ── 날짜 도우미 ─────────────────────────────────
  function todayISO() {
    var d = new Date();
    return C.toISO(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  function monthRange(y, m) {
    return [C.toISO(y, m, 1), C.toISO(y, m, C.daysInMonth(y, m))];
  }

  // ── 저장 ────────────────────────────────────────
  function loadState() {
    state.today = todayISO();
    var tp = C.parseISO(state.today);
    state.year = Math.min(Math.max(tp.y, MIN_YEAR), MAX_YEAR);
    state.month = (tp.y === state.year) ? tp.m : (tp.y < MIN_YEAR ? 1 : 12);
    state.selected = (tp.y === state.year ? state.today : C.toISO(state.year, state.month, 1));
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        var v = C.validateImport(obj);
        if (v.ok) state.events = v.events;
      }
    } catch (e) { /* 저장소를 못 쓰는 환경: 메모리에서만 동작 */ }
  }

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        app: 'life-calendar',
        version: 1,
        savedAt: new Date().toISOString(),
        events: state.events
      }));
    } catch (e) {
      toast('저장 공간을 사용할 수 없어 변경 내용이 유지되지 않을 수 있습니다.');
    }
  }

  function findEvent(id) {
    for (var i = 0; i < state.events.length; i++) if (state.events[i].id === id) return state.events[i];
    return null;
  }
  function newId() {
    return 'ev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  // ── 토스트 ──────────────────────────────────────
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2300);
  }

  function setManageNote(msg, isError) {
    var el = $('manageNote');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-error', !!isError);
  }

  // ── 백드롭(시트·다이얼로그) ─────────────────────
  function syncBodyLock() {
    document.body.classList.toggle('no-scroll', !!document.querySelector('.sheet-backdrop:not([hidden])'));
  }
  function showBackdrop(el) {
    if (!el) return;
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('open');
    syncBodyLock();
  }
  function hideBackdrop(el) {
    if (!el) return;
    el.classList.remove('open');
    setTimeout(function () {
      if (!el.classList.contains('open')) el.hidden = true;
      syncBodyLock();
    }, 180);
    syncBodyLock();
  }
  function closeTopBackdrop() {
    var opens = document.querySelectorAll('.sheet-backdrop:not([hidden])');
    if (!opens.length) return;
    var top = opens[opens.length - 1];
    if (top.id === 'confirmBackdrop') resolveConfirm('cancel');
    else if (top.id === 'monthBackdrop') closeMonthPicker();
    else if (top.id === 'eventBackdrop') closeSheet();
  }

  // ── 히어로 ──────────────────────────────────────
  function renderHero() {
    var p = C.parseISO(state.today);
    $('statToday').textContent = pad2(p.m) + '.' + pad2(p.d);
    $('statTodaySub').textContent = '오늘 · ' + C.weekdayKo(state.today) + '요일';
    var nh = C.nextHoliday(state.today);
    if (nh) {
      var nhName = nh.type === 'substitute' ? '대체 ' + nh.name.replace(/^대체공휴일\(|\)$/g, '') : nh.name;
      $('statNextHoliday').textContent = C.ddayLabel(nh.diff);
      $('statNextHolidaySub').textContent = '다음 공휴일 · ' + nhName;
    } else {
      $('statNextHoliday').textContent = '—';
      $('statNextHolidaySub').textContent = '다음 공휴일 없음';
    }
    var r = monthRange(state.year, state.month);
    var n = C.expandRange(state.events, r[0], r[1]).length;
    $('statMonthCount').textContent = n;
    $('statMonthLabel').textContent = state.year + '년 ' + state.month + '월 일정';
  }

  // ── 달력 ────────────────────────────────────────
  function cellHolidayName(hol) {
    if (hol.t === 'substitute') return '대체 ' + hol.n.replace(/^대체공휴일\(|\)$/g, '');
    if (hol.t === 'election') return '선거일';
    return hol.n;
  }
  function compareOcc(a, b) {
    var aa = a.event.allDay !== false ? 0 : 1;
    var bb = b.event.allDay !== false ? 0 : 1;
    if (aa !== bb) return aa - bb;
    if (aa === 1) {
      var at = a.event.startTime || '', bt = b.event.startTime || '';
      if (at !== bt) return at < bt ? -1 : 1;
    }
    var x = a.event.title || '', y = b.event.title || '';
    return x < y ? -1 : (x > y ? 1 : 0);
  }
  function chipsMaxNow() {
    var w = window.innerWidth;
    return w < 600 ? 1 : (w < 940 ? 2 : 3);
  }

  function renderCalendar() {
    var y = state.year, m = state.month, ym = y + '-' + pad2(m);
    $('calTitle').textContent = y + '년 ' + m + '월';

    var grid = C.buildMonthGrid(y, m);
    var gridFirst = grid[0], gridLast = grid[grid.length - 1];
    var occs = C.expandRange(state.events, gridFirst, gridLast);
    var dayMap = {};
    grid.forEach(function (d) { dayMap[d] = []; });
    occs.forEach(function (occ) {
      var s = C.diffDays(gridFirst, occ.start) > 0 ? occ.start : gridFirst;
      var e = C.diffDays(gridLast, occ.end) < 0 ? occ.end : gridLast;
      var d = s, guard = 0;
      while (C.diffDays(d, e) >= 0 && guard < 500) {
        if (dayMap[d]) dayMap[d].push(occ);
        d = C.addDays(d, 1);
        guard += 1;
      }
    });

    var hasYear = C.hasHolidayYear(y);
    var holCount = 0;
    if (hasYear) {
      holCount = C.holidaysOfYear(y).filter(function (h) { return h.d.slice(0, 7) === ym; }).length;
    }
    var mr = monthRange(y, m);
    var monthOcc = C.expandRange(state.events, mr[0], mr[1]).length;
    $('calSub').textContent = hasYear
      ? ('공휴일 ' + holCount + '일 · 일정 ' + monthOcc + '개')
      : (y + '년 공휴일 미발표 · 일정 ' + monthOcc + '개');

    $('btnPrevMonth').disabled = (y === MIN_YEAR && m === 1);
    $('btnNextMonth').disabled = (y === MAX_YEAR && m === 12);

    var chipsMax = chipsMaxNow();
    lastChipsMax = chipsMax;
    var html = '';
    grid.forEach(function (iso) {
      var p = C.parseISO(iso);
      var inMonth = (p.y === y && p.m === m);
      var w = C.dow(iso);
      var hol = C.holidayInfo(iso);
      var ann = C.anniversaryInfo(iso);
      var list = dayMap[iso] || [];
      list.sort(compareOcc);
      var cls = 'cal-cell';
      if (!inMonth) cls += ' is-out';
      if (w === 0) cls += ' is-sun';
      if (w === 6) cls += ' is-sat';
      if (hol) cls += ' is-holiday';
      if (iso === state.today) cls += ' is-today';
      if (iso === state.selected) cls += ' is-selected';
      var aria = C.formatKoDate(iso)
        + (hol ? ', ' + C.holidayLabel(hol) : (ann ? ', ' + ann.name : ''))
        + (list.length ? ', 일정 ' + list.length + '개' : '');
      html += '<button type="button" class="' + cls + '" data-date="' + iso + '" aria-label="' + esc(aria) + '"'
        + (iso === state.today ? ' aria-current="date"' : '') + '>';
      html += '<span class="cell-top"><span class="cell-num">' + p.d + '</span>'
        + (hol ? '<span class="cell-dot" aria-hidden="true"></span>' : '') + '</span>';
      if (hol) html += '<span class="cell-holiday">' + esc(cellHolidayName(hol)) + '</span>';
      else if (ann) html += '<span class="cell-anniv">' + esc(ann.name) + '</span>';
      if (list.length) {
        html += '<span class="cell-chips">';
        list.slice(0, chipsMax).forEach(function (occ) {
          var done = C.isDone(occ.event, occ.start);
          var cont = occ.start !== iso;
          html += '<span class="chip' + (done ? ' is-done' : '') + (cont ? ' is-cont' : '')
            + '" style="--cat:' + C.categoryOf(occ.event.category).color + '">'
            + (cont ? '↳ ' : '') + esc(occ.event.title) + '</span>';
        });
        html += '</span>';
        if (list.length > chipsMax) html += '<span class="cell-more">+' + (list.length - chipsMax) + '</span>';
      }
      html += '</button>';
    });
    $('calGrid').innerHTML = html;
  }

  // ── 선택한 날 ───────────────────────────────────
  function evRowHTML(occ) {
    var ev = occ.event;
    var cat = C.categoryOf(ev.category);
    var done = C.isDone(ev, occ.start);
    var timeText;
    if (ev.allDay !== false) timeText = '종일';
    else timeText = (ev.startTime || '') + (ev.endTime && ev.endTime !== ev.startTime ? '–' + ev.endTime : '');
    var metaBits = [timeText];
    if (ev.repeat && ev.repeat !== 'none') metaBits.push(C.REPEAT_LABEL[ev.repeat] + ' 반복');
    metaBits.push(cat.emoji + ' ' + cat.label);
    return '<div class="ev-row' + (done ? ' is-done' : '') + '" style="--cat:' + cat.color + '" role="button" tabindex="0"'
      + ' data-edit="' + esc(ev.id) + '" aria-label="' + esc(ev.title) + ' 수정">'
      + '<button type="button" class="ev-check" data-done="' + esc(ev.id) + '" data-date="' + occ.start + '"'
      + ' aria-pressed="' + (done ? 'true' : 'false') + '" aria-label="' + esc(ev.title) + ' 완료 체크">' + (done ? '✓' : '') + '</button>'
      + '<span class="ev-bar" aria-hidden="true"></span>'
      + '<span class="ev-main">'
      + '<span class="ev-title">' + (ev.pin ? '⭐ ' : '') + esc(ev.title) + '</span>'
      + '<span class="ev-meta">' + esc(metaBits.join(' · ')) + '</span>'
      + (ev.memo ? '<span class="ev-memo">' + esc(ev.memo) + '</span>' : '')
      + '</span>'
      + '</div>';
  }

  function renderSelected() {
    var iso = state.selected;
    var p = C.parseISO(iso);
    $('selectedDate').textContent = p.m + '월 ' + p.d + '일 (' + C.weekdayKo(iso) + ')';
    $('selectedYearTag').textContent = p.y + '년';
    var d = C.diffDays(state.today, iso);
    $('selectedDayTag').textContent = d === 0 ? '오늘' : d === 1 ? '내일' : d === -1 ? '어제' : (d > 0 ? 'D-' + d : 'D+' + Math.abs(d));

    var hol = C.holidayInfo(iso);
    var ann = C.anniversaryInfo(iso);
    var box = $('selectedHoliday');
    if (hol) {
      var badge = hol.t === 'substitute' ? '<span class="hol-badge is-sub">대체공휴일</span>'
        : hol.t === 'election' ? '<span class="hol-badge is-elec">선거일</span>'
          : '<span class="hol-badge">공휴일</span>';
      var nm = hol.n.replace(/^대체공휴일\(|\)$/g, '');
      box.className = 'selected-holiday';
      box.innerHTML = badge + '<span>' + esc(nm) + '</span>' + (ann ? '<span class="ev-tag">· ' + esc(ann.name) + '</span>' : '');
      box.hidden = false;
    } else if (ann) {
      box.className = 'selected-holiday is-anniv';
      box.innerHTML = '<span>🎂 ' + esc(ann.name) + '</span>';
      box.hidden = false;
    } else if (!C.hasHolidayYear(p.y)) {
      box.className = 'selected-holiday is-note';
      box.textContent = p.y + '년 공휴일은 아직 발표 전(월력요항은 전년 6월 발표)이라 표시하지 않습니다.';
      box.hidden = false;
    } else {
      box.hidden = true;
      box.innerHTML = '';
    }

    var list = C.occurrencesOnDate(state.events, iso);
    list.sort(compareOcc);
    var boxEv = $('selectedEvents');
    if (!list.length) {
      boxEv.innerHTML = '<p class="empty-state">이 날은 일정이 없습니다. 위의 <b>+ 일정 추가</b>나 원클릭 템플릿으로 바로 적어 보세요.</p>';
    } else {
      boxEv.innerHTML = list.map(evRowHTML).join('');
    }
  }

  // ── D-Day ───────────────────────────────────────
  function renderDday() {
    var dd = C.computeDdays(state.events, state.today);
    var strip = $('ddayStrip');
    if (!dd.length) {
      strip.innerHTML = '<div class="dday-empty"><span>⭐ 아직 고정한 D-Day가 없습니다. 기념일·만기일·약속을 올려 보세요.</span>'
        + '<button type="button" class="btn btn-sm btn-primary" data-add-dday>+ D-Day 추가</button></div>';
    } else {
      var h = dd.map(function (d) {
        var cat = C.categoryOf(d.event.category);
        var rep = (d.event.repeat && d.event.repeat !== 'none') ? ' · ' + C.REPEAT_LABEL[d.event.repeat] : '';
        return '<button type="button" class="dday-chip' + (d.diff < 0 ? ' is-past' : '') + '" role="listitem" style="--cat:' + cat.color + '"'
          + ' data-edit="' + esc(d.event.id) + '" aria-label="' + esc(d.event.title + ' ' + d.label) + '">'
          + '<span class="dday-chip__label">' + d.label + '</span>'
          + '<span class="dday-chip__title">' + esc(d.event.title) + '</span>'
          + '<span class="dday-chip__date">' + C.formatMD(d.date) + ' (' + C.weekdayKo(d.date) + ')' + rep + '</span>'
          + '</button>';
      }).join('');
      h += '<button type="button" class="dday-chip dday-chip--add" data-add-dday aria-label="D-Day 추가"><b>+</b><span>D-Day 추가</span></button>';
      strip.innerHTML = h;
    }

    var board = $('ddayBoard');
    if (!dd.length) {
      board.innerHTML = '<div class="dday-empty-big"><b>아직 D-Day 보드가 비어 있습니다</b>'
        + '기념일·만기일·약속을 고정하면 D-N / D-DAY / D+N을 자동으로 계산해 이곳에 모아 보여 줍니다.<br>'
        + '<button type="button" class="btn btn-primary btn-sm" style="margin-top:10px" data-add-dday>+ D-Day 추가</button></div>';
    } else {
      board.innerHTML = dd.map(function (d) {
        var ev = d.event;
        var cat = C.categoryOf(ev.category);
        var rep = (ev.repeat && ev.repeat !== 'none') ? C.REPEAT_LABEL[ev.repeat] + ' 반복 · ' : '';
        return '<article class="dday-item' + (d.diff < 0 ? ' is-past' : '') + '" style="--cat:' + cat.color + '">'
          + '<div class="dday-badge"><b>' + d.label + '</b><span>' + C.formatDot(d.date) + '</span></div>'
          + '<div class="dday-item__body"><h3>' + esc(ev.title) + '</h3>'
          + '<p class="dday-item__meta">' + rep + esc(C.formatKoDate(d.date)) + (ev.memo ? ' · ' + esc(ev.memo) : '') + '</p>'
          + '<span class="dday-tag">' + cat.emoji + ' ' + cat.label + '</span></div>'
          + '<div class="dday-item__acts">'
          + '<button type="button" class="icon-btn" data-edit="' + esc(ev.id) + '" aria-label="' + esc(ev.title) + ' 수정" title="수정">✎</button>'
          + '<button type="button" class="icon-btn is-on" data-unpin="' + esc(ev.id) + '" aria-label="' + esc(ev.title) + ' D-Day 고정 해제" title="고정 해제">★</button>'
          + '</div></article>';
      }).join('');
    }
  }

  // ── 템플릿 ──────────────────────────────────────
  function renderTemplates() {
    $('templateGrid').innerHTML = D.TEMPLATES.map(function (t) {
      return '<button type="button" class="tpl-btn" data-tpl="' + t.id + '">'
        + '<span class="tpl-emoji" aria-hidden="true">' + t.emoji + '</span><span>' + esc(t.label) + '</span></button>';
    }).join('');
  }
  function templateById(id) {
    for (var i = 0; i < D.TEMPLATES.length; i++) if (D.TEMPLATES[i].id === id) return D.TEMPLATES[i];
    return null;
  }
  function applyTemplate(id) {
    var tpl = templateById(id);
    if (!tpl) return;
    var start = C.templateDate(tpl, state.today);
    openSheet({
      mode: 'add',
      preset: {
        title: tpl.title,
        start: start,
        end: start,
        allDay: tpl.allDay !== false,
        startTime: tpl.startTime || '09:00',
        endTime: tpl.endTime || '10:00',
        category: tpl.category || 'etc',
        repeat: tpl.repeat || 'none',
        memo: tpl.memo || '',
        pin: !!tpl.pin
      }
    });
  }

  // ── 다가오는 미니 ───────────────────────────────
  function renderUpcomingMini() {
    var end = C.addDays(state.today, 14);
    var occs = C.expandRange(state.events, state.today, end).filter(function (o) {
      return !C.isDone(o.event, o.start);
    }).slice(0, 4);
    var el = $('upcomingMini');
    if (!occs.length) {
      el.innerHTML = '<li class="mini-empty">앞으로 2주 동안 예정된 일정이 없습니다.</li>';
      return;
    }
    el.innerHTML = occs.map(function (occ) {
      var ev = occ.event;
      var p = C.parseISO(occ.start);
      var hol = C.holidayInfo(occ.start);
      var d = C.diffDays(state.today, occ.start);
      var timeTxt = ev.allDay === false ? (ev.startTime || '') : '종일';
      var sub = timeTxt + (d === 0 ? ' · 오늘' : d === 1 ? ' · 내일' : (hol ? ' · ' + hol.n : ''));
      return '<li><button type="button" class="mini-item" data-edit="' + esc(ev.id) + '">'
        + '<span class="mini-date"><b>' + p.m + '.' + pad2(p.d) + '</b><span>' + C.weekdayKo(occ.start) + '</span></span>'
        + '<span class="mini-main"><b>' + (ev.pin ? '⭐ ' : '') + esc(ev.title) + '</b><small>' + esc(sub) + '</small></span>'
        + '</button></li>';
    }).join('');
  }

  // ── 일정 목록 탭 ────────────────────────────────
  function listRangeBounds() {
    if (state.listRange === '7') return [state.today, C.addDays(state.today, 6)];
    if (state.listRange === '30') return [state.today, C.addDays(state.today, 29)];
    return [state.today, C.toISO(MAX_YEAR, 12, 31)];
  }
  function renderList() {
    var b = listRangeBounds();
    var occs = C.expandRange(state.events, b[0], b[1]);
    var doneCount = 0;
    var q = (state.search || '').trim().toLowerCase();
    var filtered = occs.filter(function (occ) {
      var done = C.isDone(occ.event, occ.start);
      if (done) doneCount += 1;
      if (state.hideDone && done) return false;
      if (q) {
        var hay = (occ.event.title + ' ' + occ.event.memo + ' ' + C.categoryOf(occ.event.category).label).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var capped = false;
    if (filtered.length > 300) { filtered = filtered.slice(0, 300); capped = true; }

    var infoBits = [];
    if (q) infoBits.push("'" + state.search.trim() + "' 검색 결과 " + filtered.length + '개');
    else infoBits.push((state.listRange === 'all' ? '오늘부터 ' + MAX_YEAR + '년 말까지' : '앞으로 ' + state.listRange + '일') + ' 일정 ' + filtered.length + '개');
    if (state.hideDone && doneCount) infoBits.push('완료 ' + doneCount + '개 숨김');
    if (capped) infoBits.push('처음 300개만 표시');
    $('listInfo').textContent = infoBits.join(' · ');

    var body = $('listBody');
    if (!filtered.length) {
      body.innerHTML = '<p class="empty-state">' + (q
        ? '검색어와 맞는 일정이 없습니다. 다른 키워드로 찾아보세요.'
        : '이 기간에는 예정된 일정이 없습니다. 캘린더 탭에서 날짜를 눌러 추가하거나 원클릭 템플릿을 써 보세요.') + '</p>';
      return;
    }
    var groups = [], idx = {};
    filtered.forEach(function (occ) {
      if (idx[occ.start] == null) { idx[occ.start] = groups.length; groups.push({ date: occ.start, list: [] }); }
      groups[idx[occ.start]].list.push(occ);
    });
    body.innerHTML = groups.map(function (g) {
      var hol = C.holidayInfo(g.date);
      var ann = C.anniversaryInfo(g.date);
      var w = C.dow(g.date);
      var p = C.parseISO(g.date);
      var d = C.diffDays(state.today, g.date);
      var rel = d === 0 ? ' · 오늘' : d === 1 ? ' · 내일' : '';
      var holTxt = hol ? C.holidayLabel(hol) : (ann ? ann.name : '');
      return '<div class="list-group">'
        + '<div class="list-date' + ((w === 0 || hol) ? ' is-sun' : '') + '"><b>' + p.m + '월 ' + p.d + '일 (' + C.weekdayKo(g.date) + ')</b>'
        + '<span>' + p.y + '년' + rel + (holTxt ? ' · <span class="ld-hol">' + esc(holTxt) + '</span>' : '') + '</span></div>'
        + g.list.map(evRowHTML).join('')
        + '</div>';
    }).join('');
  }
  function paintSeg() {
    var btns = document.querySelectorAll('.seg [data-range]');
    Array.prototype.forEach.call(btns, function (b) {
      b.classList.toggle('on', b.getAttribute('data-range') === state.listRange);
    });
  }

  // ── 관리 탭 ─────────────────────────────────────
  function renderManage() {
    var pinned = state.events.filter(function (e) { return e.pin; }).length;
    $('dataCount').textContent = '저장된 일정 ' + state.events.length + '개 · D-Day 고정 ' + pinned + '개';
    var c27 = C.holidayCounts(2027), c26 = C.holidayCounts(2026);
    $('holidaySummary').innerHTML = '<b>2027년</b> 공휴일·대체공휴일 <b>' + c27.total + '일</b> (평일 ' + c27.weekday + '일 · 대체공휴일 ' + c27.substitute + '일)<br>'
      + '<b>2026년</b> 공휴일 <b>' + c26.total + '일</b> (평일 ' + c26.weekday + '일 · 대체공휴일 ' + c26.substitute + '일 · 지방선거일 포함)';
  }

  function renderAll() {
    renderHero();
    renderCalendar();
    renderSelected();
    renderDday();
    renderUpcomingMini();
    renderList();
    renderManage();
  }

  // ── 시트(일정 폼) ───────────────────────────────
  function buildCatPicker() {
    $('catPicker').innerHTML = D.CATEGORIES.map(function (c) {
      return '<label class="cat-opt" style="--cat:' + c.color + '">'
        + '<input type="radio" name="fCat" value="' + c.id + '"><span>' + c.emoji + ' ' + c.label + '</span></label>';
    }).join('');
  }
  function paintCats(catId) {
    var inputs = document.querySelectorAll('#catPicker input[name="fCat"]');
    Array.prototype.forEach.call(inputs, function (inp) { inp.checked = (inp.value === catId); });
  }
  function paintTimeRow() {
    $('timeRow').hidden = $('fAllDay').checked;
  }

  function openSheet(opts) {
    var ev = opts.event || null;
    var p = opts.preset || {};
    state.editingId = ev ? ev.id : null;
    $('sheetTitle').textContent = ev ? '일정 수정' : '일정 추가';
    $('btnDeleteEvent').hidden = !ev;
    $('formError').hidden = true;

    var start = ev ? ev.start : (p.start || state.selected);
    var end = ev ? ev.end : (p.end || start);
    var st = ev ? (ev.startTime || '09:00') : (p.startTime || '09:00');
    var et = ev ? (ev.endTime || st) : (p.endTime || '10:00');
    $('fTitle').value = ev ? ev.title : (p.title || '');
    $('fStart').value = start;
    $('fEnd').value = end;
    prevStartVal = start;
    $('fAllDay').checked = ev ? ev.allDay !== false : p.allDay !== false;
    $('fStartTime').value = st;
    $('fEndTime').value = et;
    $('fRepeat').value = ev ? (ev.repeat || 'none') : (p.repeat || 'none');
    $('fMemo').value = ev ? (ev.memo || '') : (p.memo || '');
    $('fPin').checked = ev ? !!ev.pin : !!p.pin;
    paintTimeRow();
    paintCats(ev ? ev.category : (p.category || 'family'));

    showBackdrop($('eventBackdrop'));
    setTimeout(function () {
      try { $('fTitle').focus({ preventScroll: true }); } catch (e) { $('fTitle').focus(); }
    }, 70);
  }
  function closeSheet() {
    hideBackdrop($('eventBackdrop'));
    state.editingId = null;
  }

  function saveForm() {
    var err = $('formError');
    function fail(msg, focusId) {
      err.textContent = msg;
      err.hidden = false;
      if (focusId && $(focusId)) $(focusId).focus();
    }
    var title = $('fTitle').value.trim();
    if (!title) return fail('제목을 입력하세요. 예: 카드결제일, 치과 예약', 'fTitle');
    var start = $('fStart').value;
    var end = $('fEnd').value || start;
    if (!C.isValidISO(start)) return fail('시작 날짜를 올바르게 입력하세요.', 'fStart');
    var sp = C.parseISO(start);
    if (sp.y < MIN_YEAR || sp.y > MAX_YEAR) return fail('날짜는 ' + MIN_YEAR + '~' + MAX_YEAR + '년 범위에서 입력하세요.', 'fStart');
    if (!C.isValidISO(end)) return fail('종료 날짜를 올바르게 입력하세요.', 'fEnd');
    if (C.diffDays(start, end) < 0) return fail('종료 날짜는 시작 날짜보다 앞설 수 없습니다.', 'fEnd');
    var allDay = $('fAllDay').checked;
    var st = $('fStartTime').value || '09:00';
    var et = $('fEndTime').value || '10:00';
    if (!allDay) {
      if (!/^\d{2}:\d{2}$/.test(st) || !/^\d{2}:\d{2}$/.test(et)) return fail('시간을 올바르게 입력하세요.', 'fStartTime');
      if (start === end && et < st) return fail('같은 날 종료 시간은 시작 시간보다 앞설 수 없습니다.', 'fEndTime');
    }
    var catInput = document.querySelector('#catPicker input[name="fCat"]:checked');
    var category = catInput ? catInput.value : 'etc';
    var repeat = $('fRepeat').value;
    if (!C.REPEAT_LABEL[repeat]) repeat = 'none';
    var memo = $('fMemo').value.trim().slice(0, 300);
    var pin = $('fPin').checked;

    var existing = state.editingId ? findEvent(state.editingId) : null;
    if (existing) {
      existing.title = title;
      existing.start = start;
      existing.end = end;
      existing.allDay = allDay;
      existing.startTime = st;
      existing.endTime = et;
      existing.category = category;
      existing.repeat = repeat;
      existing.memo = memo;
      existing.pin = pin;
      saveState();
      closeSheet();
      if (start.slice(0, 7) === (state.year + '-' + pad2(state.month))) state.selected = start;
      renderAll();
      toast('일정을 수정했습니다.');
    } else {
      state.events.push({
        id: newId(), title: title, start: start, end: end, allDay: allDay,
        startTime: st, endTime: et, category: category, repeat: repeat,
        memo: memo, pin: pin, doneDates: [], createdAt: new Date().toISOString()
      });
      saveState();
      closeSheet();
      state.year = sp.y;
      state.month = sp.m;
      state.selected = start;
      renderAll();
      toast(pin ? '일정을 추가하고 D-Day 보드에 고정했습니다.' : '일정을 추가했습니다.');
    }
  }

  function deleteEditing() {
    var ev = findEvent(state.editingId);
    if (!ev) return;
    showConfirm({
      title: '일정 삭제',
      message: "'" + ev.title + "' 일정을 삭제할까요?"
        + (ev.repeat && ev.repeat !== 'none' ? ' 반복 일정은 모든 반복이 함께 삭제됩니다.' : '')
        + ' 이 작업은 되돌릴 수 없습니다.',
      okLabel: '삭제',
      danger: true
    }).then(function (res) {
      if (res !== 'ok') return;
      state.events = state.events.filter(function (e) { return e.id !== ev.id; });
      saveState();
      closeSheet();
      renderAll();
      toast('일정을 삭제했습니다.');
    });
  }

  // ── 완료·고정 해제 ───────────────────────────────
  function toggleDone(id, occStart) {
    var ev = findEvent(id);
    if (!ev) return;
    if (!Array.isArray(ev.doneDates)) ev.doneDates = [];
    var i = ev.doneDates.indexOf(occStart);
    var wasDone = i >= 0;
    if (wasDone) ev.doneDates.splice(i, 1); else ev.doneDates.push(occStart);
    saveState();
    renderAll();
    toast(wasDone ? '완료를 해제했습니다.' : '완료로 표시했습니다.');
  }
  function unpinEvent(id) {
    var ev = findEvent(id);
    if (!ev) return;
    ev.pin = false;
    saveState();
    renderAll();
    toast('D-Day 고정을 해제했습니다.');
  }

  // ── 확인 다이얼로그 ─────────────────────────────
  function showConfirm(opts) {
    return new Promise(function (resolve) {
      confirmResolve = resolve;
      $('confirmTitle').textContent = opts.title || '확인';
      $('confirmMessage').textContent = opts.message || '';
      $('confirmOk').textContent = opts.okLabel || '확인';
      $('confirmOk').className = 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary');
      $('confirmCancel').textContent = opts.cancelLabel || '취소';
      var alt = $('confirmAlt');
      if (opts.altLabel) { alt.hidden = false; alt.textContent = opts.altLabel; } else { alt.hidden = true; }
      showBackdrop($('confirmBackdrop'));
      setTimeout(function () { try { $('confirmCancel').focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
    });
  }
  function resolveConfirm(val) {
    hideBackdrop($('confirmBackdrop'));
    var r = confirmResolve;
    confirmResolve = null;
    if (r) r(val);
  }

  // ── 연도·월 선택 ────────────────────────────────
  function openMonthPicker() {
    pickerYear = state.year;
    renderMonthPicker();
    showBackdrop($('monthBackdrop'));
  }
  function closeMonthPicker() { hideBackdrop($('monthBackdrop')); }
  function renderMonthPicker() {
    Array.prototype.forEach.call(document.querySelectorAll('#yearSeg [data-pick-year]'), function (b) {
      b.classList.toggle('on', (+b.getAttribute('data-pick-year')) === pickerYear);
    });
    var tp = C.parseISO(state.today);
    var has = C.hasHolidayYear(pickerYear);
    var html = '';
    for (var m = 1; m <= 12; m++) {
      var cnt = 0;
      if (has) {
        var ym = pickerYear + '-' + pad2(m);
        cnt = C.holidaysOfYear(pickerYear).filter(function (h) { return h.d.slice(0, 7) === ym; }).length;
      }
      var cls = 'month-btn' + ((pickerYear === state.year && m === state.month) ? ' is-current' : '')
        + ((tp.y === pickerYear && tp.m === m) ? ' is-today-m' : '');
      html += '<button type="button" class="' + cls + '" data-pick-month="' + m + '">' + m + '월<small>'
        + (has ? ('공휴일 ' + cnt + '일') : (pickerYear === 2028 ? '미발표' : '')) + '</small></button>';
    }
    $('monthGrid').innerHTML = html;
    $('monthNote').textContent = pickerYear === 2028
      ? '2028년 공휴일은 「2028년 월력요항」 발표(2027년 6월 예정) 전이라 표시하지 않습니다. 달력과 일정은 그대로 쓸 수 있습니다.'
      : pickerYear + '년 공휴일·대체공휴일 ' + C.holidayCounts(pickerYear).total + '일이 달력에 표시됩니다.';
  }

  // ── 월 이동 ─────────────────────────────────────
  function gotoMonth(y, m) {
    y = Math.min(Math.max(y, MIN_YEAR), MAX_YEAR);
    m = Math.min(Math.max(m, 1), 12);
    state.year = y;
    state.month = m;
    var tp = C.parseISO(state.today);
    if (tp.y === y && tp.m === m) state.selected = state.today;
    else if (state.selected.slice(0, 7) !== (y + '-' + pad2(m))) state.selected = C.toISO(y, m, 1);
    renderAll();
  }
  function stepMonth(delta) {
    var total = state.year * 12 + (state.month - 1) + delta;
    var y = Math.floor(total / 12);
    var m = total - y * 12 + 1;
    gotoMonth(y, m);
  }
  function goToday() {
    var tp = C.parseISO(state.today);
    gotoMonth(tp.y, tp.m);
    state.selected = state.today;
    renderAll();
  }
  function selectDate(iso) {
    var p = C.parseISO(iso);
    if (!p) return;
    if (p.y !== state.year || p.m !== state.month) {
      state.year = p.y;
      state.month = p.m;
      state.selected = iso;
      renderAll();
    } else {
      state.selected = iso;
      renderCalendar();
      renderSelected();
    }
    if (window.innerWidth < 720) {
      var sc = $('selectedCard');
      var r = sc.getBoundingClientRect();
      if (r.top > window.innerHeight - 90 || r.bottom < 60) {
        try { sc.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }
  }

  // ── 탭 ──────────────────────────────────────────
  var TAB_MAP = {
    calendar: ['tabCalendar', 'panelCalendar'],
    list: ['tabList', 'panelList'],
    dday: ['tabDday', 'panelDday'],
    manage: ['tabManage', 'panelManage']
  };
  function setTab(tab) {
    if (!TAB_MAP[tab]) return;
    var changed = state.tab !== tab;
    state.tab = tab;
    Object.keys(TAB_MAP).forEach(function (k) {
      var on = (k === tab);
      $(TAB_MAP[k][0]).setAttribute('aria-selected', on ? 'true' : 'false');
      $(TAB_MAP[k][0]).setAttribute('tabindex', on ? '0' : '-1');
      $(TAB_MAP[k][1]).hidden = !on;
    });
    if (tab === 'list') renderList();
    if (tab === 'dday') renderDday();
    if (tab === 'manage') renderManage();
    if (changed) {
      var target = window.innerWidth < 720 ? $(TAB_MAP[tab][1]) : $('tabbar');
      var y = target.getBoundingClientRect().top + window.scrollY - 64;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
  }

  // ── 파일 내보내기 ───────────────────────────────
  function downloadFile(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 900);
      return true;
    } catch (e) {
      toast('파일을 만들지 못했습니다.');
      return false;
    }
  }
  function exportJson() {
    var payload = {
      app: 'life-calendar',
      version: 1,
      exportedAt: new Date().toISOString(),
      note: '2027 생활 캘린더 백업 — JSON 가져오기로 복원할 수 있습니다.',
      events: state.events
    };
    var name = '생활캘린더-백업-' + state.today.replace(/-/g, '') + '.json';
    if (downloadFile(name, JSON.stringify(payload, null, 2), 'application/json')) {
      setManageNote('JSON 백업 파일을 내려받았습니다. (일정 ' + state.events.length + '개)');
      toast('JSON 백업을 내려받았습니다.');
    }
  }
  function exportIcs() {
    if (!state.events.length) {
      setManageNote('내보낼 일정이 없습니다. 먼저 일정을 추가하세요.', true);
      toast('내보낼 일정이 없습니다.');
      return;
    }
    var ics = C.buildICS(state.events, { today: state.today });
    var name = '생활캘린더-' + state.today.slice(0, 4) + '.ics';
    if (downloadFile(name, ics, 'text/calendar;charset=utf-8')) {
      setManageNote('.ics 파일을 내려받았습니다. 폰에서 파일을 열면 캘린더 앱으로 가져올 수 있습니다. (일정 ' + state.events.length + '개)');
      toast('.ics 파일을 내려받았습니다.');
    }
  }
  function handleImportFile(f) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      setManageNote('파일이 너무 큽니다. 2MB 이하의 JSON 백업만 가져올 수 있습니다.', true);
      toast('파일이 너무 큽니다.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var obj;
      try {
        obj = JSON.parse(String(reader.result || ''));
      } catch (e) {
        setManageNote('JSON 파일을 읽지 못했습니다. 올바른 백업 파일인지 확인하세요.', true);
        toast('JSON 파일을 읽지 못했습니다.');
        return;
      }
      var v = C.validateImport(obj);
      if (!v.ok) {
        setManageNote(v.error, true);
        toast(v.error);
        return;
      }
      var msg = '현재 일정 ' + state.events.length + '개 · 파일 일정 ' + v.events.length + '개'
        + (v.skipped ? ' (형식이 맞지 않아 건너뜀 ' + v.skipped + '개)' : '')
        + '. 어떻게 반영할까요? 「합치기」는 기존 일정을 두고 추가하며, 「덮어쓰기」는 이 기기의 일정을 파일 내용으로 바꿉니다.';
      showConfirm({
        title: 'JSON 백업 가져오기',
        message: msg,
        okLabel: '덮어쓰기',
        altLabel: '합치기',
        cancelLabel: '취소'
      }).then(function (res) {
        if (res === 'cancel') { setManageNote('가져오기를 취소했습니다.'); return; }
        if (res === 'ok') state.events = v.events;
        else state.events = C.mergeEvents(state.events, v.events);
        saveState();
        renderAll();
        var doneMsg = (res === 'ok' ? '덮어쓰기' : '합치기') + ' 완료 — 저장된 일정 ' + state.events.length + '개'
          + (v.skipped ? ' · 건너뜀 ' + v.skipped + '개' : '');
        setManageNote(doneMsg);
        toast(doneMsg);
      });
    };
    reader.onerror = function () {
      setManageNote('파일을 읽는 중 오류가 났습니다.', true);
      toast('파일을 읽지 못했습니다.');
    };
    reader.readAsText(f);
  }
  function resetAll() {
    if (!state.events.length) {
      toast('초기화할 일정이 없습니다.');
      return;
    }
    showConfirm({
      title: '전체 일정 초기화',
      message: '이 기기에 저장된 일정 ' + state.events.length + '개와 메모·D-Day 고정·완료 체크를 모두 삭제합니다. 되돌릴 수 없으니 먼저 JSON 백업을 권합니다.',
      okLabel: '초기화',
      danger: true
    }).then(function (res) {
      if (res !== 'ok') return;
      state.events = [];
      saveState();
      renderAll();
      setManageNote('모든 일정을 초기화했습니다.');
      toast('모든 일정을 초기화했습니다.');
    });
  }

  // ── 이벤트 바인딩 ───────────────────────────────
  function bind() {
    $('btnPrevMonth').addEventListener('click', function () { stepMonth(-1); });
    $('btnNextMonth').addEventListener('click', function () { stepMonth(1); });
    $('btnToday').addEventListener('click', goToday);
    $('btnMonthPick').addEventListener('click', openMonthPicker);
    $('btnMonthClose').addEventListener('click', closeMonthPicker);
    $('btnOpenDday').addEventListener('click', function () { setTab('dday'); });
    $('btnAddOnDay').addEventListener('click', function () {
      openSheet({ mode: 'add', preset: { start: state.selected, end: state.selected, allDay: true } });
    });
    $('btnAddDday').addEventListener('click', function () {
      openSheet({ mode: 'add', preset: { start: state.selected, end: state.selected, allDay: true, category: 'anniversary', pin: true } });
    });
    $('btnSheetClose').addEventListener('click', closeSheet);
    $('btnSheetCancel').addEventListener('click', closeSheet);
    $('btnDeleteEvent').addEventListener('click', deleteEditing);
    $('btnExportJson').addEventListener('click', exportJson);
    $('btnExportIcs').addEventListener('click', exportIcs);
    $('btnReset').addEventListener('click', resetAll);
    $('importJsonInput').addEventListener('change', function () {
      var f = this.files && this.files[0];
      this.value = '';
      handleImportFile(f);
    });
    $('confirmCancel').addEventListener('click', function () { resolveConfirm('cancel'); });
    $('confirmAlt').addEventListener('click', function () { resolveConfirm('alt'); });
    $('confirmOk').addEventListener('click', function () { resolveConfirm('ok'); });

    $('eventForm').addEventListener('submit', function (e) { e.preventDefault(); saveForm(); });
    $('fAllDay').addEventListener('change', paintTimeRow);
    $('fStart').addEventListener('change', function () {
      var s = $('fStart').value;
      if (!C.isValidISO(s)) return;
      var e = $('fEnd').value;
      if (!C.isValidISO(e) || e === prevStartVal || C.diffDays(s, e) < 0) $('fEnd').value = s;
      prevStartVal = s;
    });
    $('fEnd').addEventListener('change', function () {
      var e = $('fEnd').value;
      if (C.isValidISO(e) && $('fStart').value && C.diffDays($('fStart').value, e) < 0) $('fEnd').value = $('fStart').value;
    });

    $('searchInput').addEventListener('input', function () {
      var v = this.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.search = v; renderList(); }, 120);
    });
    $('hideDone').addEventListener('change', function () {
      state.hideDone = this.checked;
      renderList();
    });

    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeTopBackdrop(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('ev-row')) {
        e.preventDefault();
        var ev = findEvent(e.target.getAttribute('data-edit'));
        if (ev) openSheet({ mode: 'edit', event: ev });
      }
    });

    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (chipsMaxNow() !== lastChipsMax) renderCalendar();
      }, 150);
    });

    $('hideDone').checked = state.hideDone;
    paintSeg();
  }

  function onDocClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;

    // 바깥(배경) 클릭으로 닫기
    if (t.classList && t.classList.contains('sheet-backdrop')) {
      if (t.id === 'confirmBackdrop') resolveConfirm('cancel');
      else if (t.id === 'monthBackdrop') closeMonthPicker();
      else if (t.id === 'eventBackdrop') closeSheet();
      return;
    }

    if (t.closest('[data-add-dday]')) {
      openSheet({ mode: 'add', preset: { start: state.selected, end: state.selected, allDay: true, category: 'anniversary', pin: true } });
      return;
    }
    var unpin = t.closest('[data-unpin]');
    if (unpin) { unpinEvent(unpin.getAttribute('data-unpin')); return; }

    var doneBtn = t.closest('[data-done]');
    if (doneBtn) { toggleDone(doneBtn.getAttribute('data-done'), doneBtn.getAttribute('data-date')); return; }

    var cellBtn = t.closest('[data-date].cal-cell');
    if (cellBtn) { selectDate(cellBtn.getAttribute('data-date')); return; }

    var editEl = t.closest('[data-edit]');
    if (editEl) {
      var ev = findEvent(editEl.getAttribute('data-edit'));
      if (ev) openSheet({ mode: 'edit', event: ev });
      return;
    }

    var tpl = t.closest('[data-tpl]');
    if (tpl) { applyTemplate(tpl.getAttribute('data-tpl')); return; }

    var goto = t.closest('[data-goto]');
    if (goto) { setTab(goto.getAttribute('data-goto')); return; }

    var tabBtn = t.closest('.tabbar [data-tab]');
    if (tabBtn) { setTab(tabBtn.getAttribute('data-tab')); return; }

    var yr = t.closest('[data-pick-year]');
    if (yr) { pickerYear = +yr.getAttribute('data-pick-year'); renderMonthPicker(); return; }

    var mo = t.closest('[data-pick-month]');
    if (mo) {
      var m = +mo.getAttribute('data-pick-month');
      closeMonthPicker();
      gotoMonth(pickerYear, m);
      return;
    }

    var segBtn = t.closest('.seg [data-range]');
    if (segBtn) {
      state.listRange = segBtn.getAttribute('data-range');
      paintSeg();
      renderList();
      return;
    }
  }

  // ── 테마 · 서비스워커 ───────────────────────────
  function initTheme() {
    var btn = $('themeBtn'), icon = $('themeIcon');
    function paint() {
      var light = document.documentElement.getAttribute('data-theme') === 'light';
      if (icon) icon.textContent = light ? '☾' : '☀';
    }
    if (btn) {
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('pickle-theme', next); localStorage.setItem('hub-theme', next); } catch (e) { /* ignore */ }
        paint();
      });
    }
    paint();
    try {
      if (window.MutationObserver) {
        new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
    } catch (e) { /* ignore */ }
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + VERSION).catch(function () { /* 미지원 환경 무시 */ });
    });
  }

  function init() {
    loadState();
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    var dd = $('dataDate');
    if (dd) dd.textContent = D.DATA_DATE;
    buildCatPicker();
    renderTemplates();
    initTheme();
    bind();
    Object.keys(TAB_MAP).forEach(function (k) {
      var on = (k === 'calendar');
      $(TAB_MAP[k][0]).setAttribute('aria-selected', on ? 'true' : 'false');
      $(TAB_MAP[k][0]).setAttribute('tabindex', on ? '0' : '-1');
      $(TAB_MAP[k][1]).hidden = !on;
    });
    state.tab = 'calendar';
    renderAll();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
