/*!
 * 부업·N잡 수입 가계부 — app.js
 * 공개용 체험 앱: 방문자의 기록은 브라우저 localStorage 에만 저장됩니다.
 * 민석 님의 실제 수익 데이터는 들어 있지 않으며, '예시 데이터'는 체험용으로 만든 값입니다.
 */
(function () {
  'use strict';

  var VERSION = '1.0.0';
  var KEY = 'sideLedger.v1';
  var TAX_RATE = 0.033;
  var DEFAULT_GOAL = 1000000;

  var CHANNELS = [
    { id: 'blog', label: '블로그·애드포스트', color: '#C5A46D' },
    { id: 'affiliate', label: '제휴·쿠팡파트너스', color: '#8FBF9F' },
    { id: 'ebook', label: '전자책·디지털상품', color: '#BBA8D6' },
    { id: 'outsource', label: '외주·제작대행', color: '#D3A15F' },
    { id: 'video', label: '유튜브·숏폼', color: '#D97757' },
    { id: 'apptech', label: '앱테크·체험단', color: '#A9C3CF' },
    { id: 'delivery', label: '배달·알바', color: '#B4BECC' },
    { id: 'etc', label: '기타', color: '#A39A8E' }
  ];
  var CH_BY_ID = {};
  CHANNELS.forEach(function (c) { CH_BY_ID[c.id] = c; });

  var STATUS = {
    planned: { label: '예정', cls: 'planned' },
    confirmed: { label: '확정', cls: 'confirmed' },
    paid: { label: '입금완료', cls: 'paid' }
  };

  var state = {
    v: 1,
    goals: {},
    entries: [],
    ui: { month: '', basis: 'gross', status: 'all', channel: 'all', sort: 'date-desc', q: '' }
  };

  var editingId = null;
  var deleteArmId = null;
  var inputTax = 'gross';
  var inputStatus = 'confirmed';
  var installPrompt = null;

  /* ── 유틸 ─────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }

  function won(n) {
    return Number(n || 0).toLocaleString('ko-KR') + '원';
  }

  function compact(n) {
    n = Math.round(Number(n) || 0);
    if (n <= 0) return '0';
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace('.0', '') + '억';
    if (n >= 10000) return (n / 10000).toFixed(n % 10000 ? 1 : 0) + '만';
    return n.toLocaleString('ko-KR');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function isoDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function monthKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }

  function today() { return new Date(); }

  function addMonths(mk, delta) {
    var p = mk.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1 + delta, 1);
    return monthKey(d);
  }

  function daysInMonth(mk) {
    var p = mk.split('-');
    return new Date(Number(p[0]), Number(p[1]), 0).getDate();
  }

  function validMonth(mk) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mk || ''));
  }

  function validDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    var p = s.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function chLabel(id) {
    return CH_BY_ID[id] ? CH_BY_ID[id].label : '기타';
  }

  function chColor(id) {
    return CH_BY_ID[id] ? CH_BY_ID[id].color : '#A39A8E';
  }

  function grossOf(e) {
    var a = Number(e.amount) || 0;
    return e.tax === 'net' ? Math.round(a / (1 - TAX_RATE)) : a;
  }

  function netOf(e) {
    var a = Number(e.amount) || 0;
    return e.tax === 'net' ? a : Math.round(a * (1 - TAX_RATE));
  }

  function amountOf(e) { return state.ui.basis === 'net' ? netOf(e) : grossOf(e); }

  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-open');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('is-open'); }, 2200);
  }

  /* ── 저장 ─────────────────────────────────────────── */
  function defaults() {
    var mk = monthKey(today());
    return {
      v: 1,
      goals: {},
      entries: [],
      ui: { month: mk, basis: 'gross', status: 'all', channel: 'all', sort: 'date-desc', q: '' }
    };
  }

  function load() {
    var base = defaults();
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var data = JSON.parse(raw);
        if (data && typeof data === 'object') {
          var goals = {};
          if (data.goals && typeof data.goals === 'object') {
            Object.keys(data.goals).forEach(function (k) {
              var v = Number(data.goals[k]);
              if (validMonth(k) && v > 0) goals[k] = Math.round(v);
            });
          }
          var entries = [];
          if (Array.isArray(data.entries)) {
            data.entries.forEach(function (e) {
              if (!e || !validDate(e.date)) return;
              var amount = Number(e.amount);
              if (!isFinite(amount) || amount < 0) return;
              entries.push({
                id: String(e.id || ('e_' + Math.random().toString(36).slice(2, 10))),
                date: e.date,
                ch: CH_BY_ID[e.ch] ? e.ch : 'etc',
                amount: Math.round(amount),
                tax: e.tax === 'net' ? 'net' : 'gross',
                status: STATUS[e.status] ? e.status : 'confirmed',
                memo: String(e.memo || '').slice(0, 80),
                created: Number(e.created) || 0,
                ex: !!e.ex
              });
            });
          }
          var ui = Object.assign({}, base.ui, data.ui || {});
          if (!validMonth(ui.month)) ui.month = base.ui.month;
          if (['gross', 'net'].indexOf(ui.basis) < 0) ui.basis = 'gross';
          if (['all', 'planned', 'confirmed', 'paid'].indexOf(ui.status) < 0) ui.status = 'all';
          if (['date-desc', 'date-asc', 'amount-desc'].indexOf(ui.sort) < 0) ui.sort = 'date-desc';
          if (!CH_BY_ID[ui.channel]) ui.channel = 'all';
          state = { v: 1, goals: goals, entries: entries, ui: ui };
          return;
        }
      } catch (e) { /* 깨진 저장값은 무시하고 새로 시작 */ }
    }
    state = base;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  /* ── 목표 ─────────────────────────────────────────── */
  function goalFor(mk) {
    if (state.goals[mk]) return { value: state.goals[mk], origin: '이 달 설정', custom: true };
    for (var i = 1; i <= 12; i++) {
      var prev = addMonths(mk, -i);
      if (state.goals[prev]) return { value: state.goals[prev], origin: '직전 달 목표', custom: false };
    }
    return { value: DEFAULT_GOAL, origin: '기본 제안값', custom: false };
  }

  function monthEntries(mk) {
    return state.entries.filter(function (e) { return e.date.slice(0, 7) === mk; });
  }

  function sumBasis(list) {
    return list.reduce(function (a, e) { return a + amountOf(e); }, 0);
  }

  /* ── 예시 데이터 ──────────────────────────────────── */
  function exampleEntries() {
    var now = monthKey(today());
    var months = [addMonths(now, -2), addMonths(now, -1), now];
    var dim = function (mk) { return daysInMonth(mk); };
    var day = function (mk, d) { return mk + '-' + pad2(Math.min(d, dim(mk))); };
    var plan = [
      // [수입원, 금액(세전), 상태, 메모], 앞에서부터 2개월 전 → 이번 달
      [
        ['blog', 96500, 'paid', '10월 블로그 광고 정산'],
        ['affiliate', 41200, 'paid', '10월 제휴 수익 정산'],
        ['ebook', 19800, 'paid', '전자책 2권 판매'],
        ['outsource', 220000, 'paid', '숏폼 편집 외주 2건'],
        ['video', 21400, 'paid', '숏폼 조회수 수익'],
        ['apptech', 8000, 'paid', '앱테크·체험단 리워드']
      ],
      [
        ['blog', 132000, 'paid', '11월 블로그 광고 정산'],
        ['affiliate', 64300, 'paid', '11월 제휴 수익 정산'],
        ['ebook', 29700, 'paid', '전자책 3권 판매'],
        ['outsource', 300000, 'paid', '영상 편집 외주 3건'],
        ['video', 38900, 'paid', '숏폼 조회수 수익'],
        ['apptech', 12000, 'paid', '앱테크·체험단 리워드']
      ],
      [
        ['blog', 48000, 'paid', '이번 달 1주 광고 정산'],
        ['affiliate', 26500, 'confirmed', '쿠팡 파트너스 1주 정산 확정'],
        ['ebook', 9900, 'confirmed', '전자책 1권 판매'],
        ['outsource', 180000, 'planned', '영상 편집 외주 (월말 입금 예정)'],
        ['video', 15200, 'paid', '숏폼 조회수 수익'],
        ['apptech', 5000, 'confirmed', '체험단 리워드']
      ]
    ];
    var days = [[3, 8, 12, 18, 24, 27], [2, 6, 11, 16, 22, 26], [2, 4, 5, 6, 7, 8]];
    var out = [];
    months.forEach(function (mk, mi) {
      plan[mi].forEach(function (row, ri) {
        out.push({
          id: 'ex-' + mk + '-' + row[0],
          date: day(mk, days[mi][ri]),
          ch: row[0],
          amount: row[1],
          tax: 'gross',
          status: row[2],
          memo: row[3],
          created: 1,
          ex: true
        });
      });
    });
    return out;
  }

  function hasExamples(mk) {
    return monthEntries(mk).some(function (e) { return e.ex; });
  }

  function fillExample() {
    var ex = exampleEntries();
    var have = {};
    state.entries.forEach(function (e) { have[e.id] = true; });
    var added = 0;
    ex.forEach(function (e) {
      if (have[e.id]) return;
      have[e.id] = true;
      state.entries.push(e);
      added++;
    });
    save();
    render();
    toast(added ? '체험용 예시 데이터를 채웠습니다. 실제 숫자는 지우고 넣으세요.' : '예시 데이터가 이미 들어 있습니다.');
  }

  function clearExamples() {
    var before = state.entries.length;
    state.entries = state.entries.filter(function (e) { return !e.ex; });
    save();
    render();
    toast(before === state.entries.length ? '지울 예시 데이터가 없습니다.' : '예시 데이터를 지웠습니다.');
  }

  /* ── 렌더: 월·요약 ────────────────────────────────── */
  function renderMonthNote(mk) {
    var nowMk = monthKey(today());
    var note = $('monthNote');
    if (mk === nowMk) {
      note.textContent = '이번 달 기록 중 · 오늘 ' + today().getDate() + '일';
    } else if (mk > nowMk) {
      note.textContent = '아직 오지 않은 달 · 미리 계획을 세워 보세요';
    } else {
      note.textContent = '지난달 기록';
    }
  }

  function renderSummary(mk) {
    var list = monthEntries(mk);
    var basisLabel = state.ui.basis === 'net' ? '실수령' : '세전';
    $('basisTag').textContent = state.ui.basis === 'net' ? '실수령 3.3%' : '세전';
    $('sumAmount').textContent = sumBasis(list).toLocaleString('ko-KR');

    var grossSum = list.reduce(function (a, e) { return a + grossOf(e); }, 0);
    var netSum = list.reduce(function (a, e) { return a + netOf(e); }, 0);
    var sub = $('sumSub');
    if (!list.length) {
      sub.textContent = '아직 기록이 없습니다. 아래에서 첫 수입을 기록해 보세요.';
    } else if (state.ui.basis === 'net') {
      sub.textContent = list.length + '건 · 세전 ' + won(grossSum) + '에서 3.3% ' + won(grossSum - netSum) + '을 뺀 금액입니다.';
    } else {
      sub.textContent = list.length + '건 · 3.3% 원천징수 후 실수령 ' + won(netSum) + '입니다.';
    }

    var paid = 0, planned = 0, confirmed = 0;
    list.forEach(function (e) {
      var a = amountOf(e);
      if (e.status === 'paid') paid += a;
      else if (e.status === 'planned') planned += a;
      else confirmed += a;
    });
    $('statPaid').textContent = won(paid);
    $('statPending').textContent = won(planned + confirmed);
    $('statSplit').textContent = won(planned) + ' / ' + won(confirmed);
    $('statPaid').setAttribute('title', '통장에 들어온 금액 (' + basisLabel + ')');
  }

  function renderGoal(mk) {
    var goal = goalFor(mk);
    var sum = sumBasis(monthEntries(mk));
    var pct = goal.value > 0 ? (sum / goal.value) * 100 : 0;
    var remain = Math.max(0, goal.value - sum);
    var dim = daysInMonth(mk);
    var nowMk = monthKey(today());
    var remainDays = 0;
    if (mk === nowMk) remainDays = Math.max(0, dim - today().getDate() + 1);
    else if (mk > nowMk) remainDays = dim;

    $('goalMonthLabel').textContent = mk;
    $('goalValue').textContent = won(goal.value);
    $('goalPct').textContent = (pct >= 1000 ? Math.round(pct) : pct.toFixed(1)) + '%';
    $('goalBar').style.width = Math.min(100, Math.max(0, pct)).toFixed(1) + '%';
    $('goalBarTrack').setAttribute('aria-valuenow', String(Math.round(Math.min(100, pct))));
    $('goalRemain').textContent = remain === 0
      ? '목표 달성 · ' + won(sum - goal.value) + ' 초과'
      : '남은 금액 ' + won(remain);

    var dailyEl = $('goalDaily');
    if (remain === 0) {
      dailyEl.textContent = '이번 달 목표를 채웠습니다 🎉';
    } else if (remainDays > 0) {
      dailyEl.textContent = '남은 ' + remainDays + '일 · 하루 ' + won(Math.ceil(remain / remainDays));
    } else {
      dailyEl.textContent = remainDays === 0 && mk < nowMk ? '지난달 마감 · ' + Math.round(pct) + '% 달성' : '남은 기간 없음';
    }

    var origin = $('goalHint');
    if (origin) {
      origin.innerHTML = '저장하면 <b>' + mk + '</b> 목표만 바뀝니다. '
        + (goal.custom ? '이 달은 직접 설정한 목표입니다.' : '지금은 ' + goal.origin + ' ' + won(goal.value) + '을 제안하고 있습니다.');
    }
    $('goalInput').placeholder = '예: ' + goal.value;
  }

  /* ── 렌더: 채널 ───────────────────────────────────── */
  function renderChannels(mk) {
    var list = monthEntries(mk);
    var total = sumBasis(list);
    var map = {};
    list.forEach(function (e) {
      var key = e.ch;
      if (!map[key]) map[key] = { id: key, sum: 0, count: 0 };
      map[key].sum += amountOf(e);
      map[key].count += 1;
    });
    var rows = Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.sum - a.sum; });

    $('channelCount').textContent = rows.length + '개 채널';
    $('channelEmpty').hidden = rows.length > 0;
    $('donutTotal').textContent = won(total);
    $('donut').setAttribute('aria-label', rows.length
      ? '이번 달 ' + won(total) + ' 중 ' + rows.map(function (r) { return chLabel(r.id) + ' ' + Math.round(r.sum / total * 100) + '%'; }).join(', ')
      : '이번 달 채널 비중 데이터 없음');

    var donut = $('donut');
    if (!total) {
      donut.style.background = 'conic-gradient(var(--card-3) 0deg 360deg)';
    } else {
      var acc = 0;
      var stops = [];
      rows.forEach(function (r) {
        var deg = (r.sum / total) * 360;
        stops.push(chColor(r.id) + ' ' + acc.toFixed(2) + 'deg ' + (acc + deg).toFixed(2) + 'deg');
        acc += deg;
      });
      donut.style.background = 'conic-gradient(' + stops.join(', ') + ')';
    }

    var host = $('channelList');
    host.innerHTML = rows.map(function (r) {
      var pct = total ? (r.sum / total) * 100 : 0;
      return '<li class="ch-row">'
        + '<div class="ch-top">'
        + '<span class="ch-name"><i class="ch-dot" style="background:' + chColor(r.id) + '"></i>' + escapeHtml(chLabel(r.id)) + '</span>'
        + '<span class="ch-amt">' + won(r.sum) + '<small>' + pct.toFixed(1) + '% · ' + r.count + '건</small></span>'
        + '</div>'
        + '<div class="ch-bar"><i style="width:' + Math.max(2, pct).toFixed(1) + '%;background:' + chColor(r.id) + '"></i></div>'
        + '</li>';
    }).join('');
  }

  /* ── 렌더: 분석 ───────────────────────────────────── */
  function renderAnalysis(mk) {
    var nowSum = sumBasis(monthEntries(mk));
    var prevMk = addMonths(mk, -1);
    var prevSum = sumBasis(monthEntries(prevMk));
    $('deltaNow').textContent = won(nowSum);
    $('deltaPrev').textContent = won(prevSum);

    var diff = nowSum - prevSum;
    var diffEl = $('deltaDiff');
    diffEl.classList.remove('up', 'down');
    var badge = $('deltaBadge');
    badge.classList.remove('neg');

    if (!prevSum && !nowSum) {
      diffEl.textContent = '—';
      badge.textContent = '비교 전';
    } else if (!prevSum) {
      diffEl.textContent = '+' + won(diff);
      diffEl.classList.add('up');
      badge.textContent = '지난달 0원 → 신규';
    } else {
      var rate = (diff / prevSum) * 100;
      diffEl.textContent = (diff > 0 ? '+' : diff < 0 ? '−' : '±') + won(Math.abs(diff)).replace('원', '') + '원';
      var rateText = (rate > 0 ? '+' : '') + rate.toFixed(1) + '%';
      if (diff > 0) diffEl.classList.add('up');
      if (diff < 0) { diffEl.classList.add('down'); badge.classList.add('neg'); }
      badge.textContent = rateText + ' vs 지난달';
    }

    var months = [];
    for (var i = 5; i >= 0; i--) months.push(addMonths(mk, -i));
    var vals = months.map(function (m) { return sumBasis(monthEntries(m)); });
    var max = Math.max.apply(null, vals.concat([1]));
    $('trend').innerHTML = months.map(function (m, idx) {
      var v = vals[idx];
      var h = v > 0 ? Math.max(5, Math.round((v / max) * 96)) : 3;
      var isNow = m === mk;
      return '<div class="trend-col' + (isNow ? ' is-now' : '') + '">'
        + '<span class="trend-val">' + compact(v) + '</span>'
        + '<span class="trend-bar" style="height:' + h + 'px"></span>'
        + '<span class="trend-month">' + Number(m.slice(5, 7)) + '월</span>'
        + '</div>';
    }).join('');
    $('trendNote').textContent = '막대는 ' + (state.ui.basis === 'net' ? '실수령' : '세전') + ' 기준 월 합계입니다. 최근 6개월을 보여 줍니다.';
  }

  /* ── 렌더: 내역 ───────────────────────────────────── */
  function filteredEntries(mk) {
    var q = state.ui.q.trim().toLowerCase();
    var list = monthEntries(mk).filter(function (e) {
      if (state.ui.status !== 'all' && e.status !== state.ui.status) return false;
      if (state.ui.channel !== 'all' && e.ch !== state.ui.channel) return false;
      if (q) {
        var hay = (e.memo + ' ' + chLabel(e.ch) + ' ' + e.amount).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      if (state.ui.sort === 'amount-desc') return amountOf(b) - amountOf(a);
      if (state.ui.sort === 'date-asc') return a.date.localeCompare(b.date) || a.created - b.created;
      return b.date.localeCompare(a.date) || b.created - a.created;
    });
    return list;
  }

  function renderChannelFilter(mk) {
    var present = {};
    monthEntries(mk).forEach(function (e) { present[e.ch] = true; });
    var ids = CHANNELS.filter(function (c) { return present[c.id]; }).map(function (c) { return c.id; });
    if (state.ui.channel !== 'all' && ids.indexOf(state.ui.channel) < 0) state.ui.channel = 'all';
    var host = $('channelFilter');
    var html = '<button type="button" data-ch="all" class="' + (state.ui.channel === 'all' ? 'is-active' : '') + '">수입원 전체</button>';
    ids.forEach(function (id) {
      html += '<button type="button" data-ch="' + id + '" class="' + (state.ui.channel === id ? 'is-active' : '') + '">' + escapeHtml(chLabel(id)) + '</button>';
    });
    host.innerHTML = html;
  }

  function entryRow(e) {
    var st = STATUS[e.status];
    var amt = amountOf(e);
    var basisNote = state.ui.basis === 'net' ? '실수령' : '세전';
    var inputNote = (state.ui.basis === 'gross' && e.tax === 'net') || (state.ui.basis === 'net' && e.tax === 'gross')
      ? ' · 입력 ' + (e.tax === 'net' ? '세후' : '세전') : '';
    return '<li class="entry-item" data-id="' + escapeHtml(e.id) + '">'
      + '<div class="entry-main">'
      + '<div class="entry-left">'
      + '<div class="entry-top">'
      + '<span class="entry-date">' + e.date + '</span>'
      + '<span class="pill ' + st.cls + '">' + st.label + '</span>'
      + (e.ex ? '<span class="pill" style="background:var(--card-3);color:var(--muted)">예시</span>' : '')
      + '</div>'
      + '<div class="entry-ch">' + escapeHtml(chLabel(e.ch)) + '</div>'
      + (e.memo ? '<p class="entry-memo">' + escapeHtml(e.memo) + '</p>' : '')
      + '</div>'
      + '<div class="entry-right">'
      + '<div class="entry-amt mono">' + won(amt) + '</div>'
      + '<span class="entry-basis">' + basisNote + inputNote + '</span>'
      + '<div class="entry-actions">'
      + '<button type="button" class="mini-btn" data-edit="' + escapeHtml(e.id) + '">수정</button>'
      + '<button type="button" class="mini-btn" data-dup="' + escapeHtml(e.id) + '">복제</button>'
      + '<button type="button" class="mini-btn del" data-del="' + escapeHtml(e.id) + '">' + (deleteArmId === e.id ? '정말 삭제' : '삭제') + '</button>'
      + '</div>'
      + '</div>'
      + '</div>'
      + '</li>';
  }

  function editRow(e) {
    var chOptions = CHANNELS.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === e.ch ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>';
    }).join('');
    var stOptions = Object.keys(STATUS).map(function (k) {
      return '<option value="' + k + '"' + (k === e.status ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
    }).join('');
    return '<li class="entry-item" data-id="' + escapeHtml(e.id) + '">'
      + '<form class="edit-form" data-edit-form="' + escapeHtml(e.id) + '">'
      + '<label class="field"><span>날짜</span><input type="date" name="date" value="' + e.date + '" required></label>'
      + '<label class="field"><span>수입원</span><select name="ch">' + chOptions + '</select></label>'
      + '<label class="field"><span>금액 (원)</span><input type="number" name="amount" min="0" step="1" value="' + e.amount + '" required></label>'
      + '<label class="field"><span>금액 기준</span><select name="tax">'
      + '<option value="gross"' + (e.tax === 'gross' ? ' selected' : '') + '>세전</option>'
      + '<option value="net"' + (e.tax === 'net' ? ' selected' : '') + '>세후(3.3%)</option></select></label>'
      + '<label class="field"><span>정산 상태</span><select name="status">' + stOptions + '</select></label>'
      + '<label class="field"><span>메모</span><input type="text" name="memo" maxlength="80" value="' + escapeHtml(e.memo) + '"></label>'
      + '<div class="full edit-actions">'
      + '<button type="button" class="ghost-btn" data-cancel-edit="1">취소</button>'
      + '<button type="submit" class="btn-primary">저장</button>'
      + '</div>'
      + '</form>'
      + '</li>';
  }

  function renderEntries(mk) {
    var all = monthEntries(mk);
    var list = filteredEntries(mk);
    $('entryCount').textContent = all.length + '건';
    $('exampleBanner').hidden = !hasExamples(mk);
    $('entryEmpty').hidden = all.length > 0;

    var host = $('entryList');
    if (!list.length) {
      host.innerHTML = all.length
        ? '<li class="empty">조건에 맞는 내역이 없습니다. 검색어나 필터를 바꿔 보세요.</li>'
        : '';
      return;
    }
    host.innerHTML = list.map(function (e) {
      return editingId === e.id ? editRow(e) : entryRow(e);
    }).join('');
  }

  /* ── 렌더: 세금 ───────────────────────────────────── */
  function renderTax(mk) {
    var list = monthEntries(mk);
    var gross = list.reduce(function (a, e) { return a + grossOf(e); }, 0);
    var net = list.reduce(function (a, e) { return a + netOf(e); }, 0);
    $('taxGross').textContent = won(gross);
    $('taxWithheld').textContent = won(gross - net);
    $('taxNet').textContent = won(net);
  }

  function render() {
    var mk = state.ui.month;
    $('monthLabel').textContent = mk;
    document.querySelectorAll('.basis-toggle button').forEach(function (b) {
      var on = b.getAttribute('data-basis') === state.ui.basis;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.querySelectorAll('#statusFilter button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-status') === state.ui.status);
    });
    $('sortSelect').value = state.ui.sort;
    if ($('searchInput').value !== state.ui.q) $('searchInput').value = state.ui.q;

    renderMonthNote(mk);
    renderSummary(mk);
    renderGoal(mk);
    renderChannels(mk);
    renderAnalysis(mk);
    renderChannelFilter(mk);
    renderEntries(mk);
    renderTax(mk);
    save();
  }

  /* ── 폼 ───────────────────────────────────────────── */
  function fillChannelSelect() {
    $('inChannel').innerHTML = CHANNELS.map(function (c) {
      return '<option value="' + c.id + '">' + escapeHtml(c.label) + '</option>';
    }).join('');
  }

  function syncInputDate() {
    var mk = state.ui.month;
    var now = today();
    var dim = daysInMonth(mk);
    var day = Math.min(now.getDate(), dim);
    $('inDate').value = mk + '-' + pad2(day);
  }

  function previewAmount() {
    var v = Number($('inAmount').value);
    var el = $('amountPreview');
    if (!v || v < 0) { el.textContent = ''; return; }
    if (inputTax === 'gross') {
      el.textContent = '실수령 ' + won(Math.round(v * (1 - TAX_RATE))) + ' (3.3% ' + won(Math.round(v * TAX_RATE)) + ')';
    } else {
      el.textContent = '세전 ' + won(Math.round(v / (1 - TAX_RATE))) + ' (3.3% ' + won(Math.round(v / (1 - TAX_RATE) * TAX_RATE)) + ')';
    }
  }

  function setInputTax(tax) {
    inputTax = tax;
    document.querySelectorAll('[data-inbasis]').forEach(function (b) {
      var on = b.getAttribute('data-inbasis') === tax;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    previewAmount();
  }

  function setInputStatus(st) {
    inputStatus = st;
    document.querySelectorAll('[data-inst]').forEach(function (b) {
      var on = b.getAttribute('data-inst') === st;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ── 다운로드·불러오기 ────────────────────────────── */
  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function csvCell(v) {
    return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    var mk = state.ui.month;
    var rows = [['날짜', '수입원', '금액', '금액기준', '정산상태', '메모']];
    monthEntries(mk).slice().sort(function (a, b) { return a.date.localeCompare(b.date); }).forEach(function (e) {
      rows.push([e.date, chLabel(e.ch), e.amount, e.tax === 'net' ? '세후' : '세전', STATUS[e.status].label, e.memo || '']);
    });
    if (rows.length === 1) { toast('내보낼 내역이 없습니다.'); return; }
    var csv = '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    download('부업수입가계부-' + mk + '.csv', csv, 'text/csv;charset=utf-8');
    toast(mk + ' 내역 ' + (rows.length - 1) + '건을 CSV로 저장했습니다.');
  }

  function exportJson() {
    var payload = {
      app: 'side-ledger',
      version: 1,
      exportedAt: new Date().toISOString(),
      goals: state.goals,
      entries: state.entries.map(function (e) {
        return { id: e.id, date: e.date, ch: e.ch, amount: e.amount, tax: e.tax, status: e.status, memo: e.memo, created: e.created, ex: e.ex };
      })
    };
    if (!payload.entries.length) { toast('백업할 기록이 없습니다.'); return; }
    download('부업수입가계부-백업.json', JSON.stringify(payload, null, 2), 'application/json');
    toast('전체 기록 ' + payload.entries.length + '건을 JSON으로 백업했습니다.');
  }

  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    var rows = [];
    var row = [];
    var cell = '';
    var quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else quoted = false;
        } else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c === '\r') { /* skip */ }
      else cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }

  function statusFromLabel(s) {
    s = String(s || '').trim();
    if (s === '예정' || s === 'planned') return 'planned';
    if (s === '입금완료' || s === 'paid') return 'paid';
    return 'confirmed';
  }

  function channelFromLabel(s) {
    s = String(s || '').trim();
    if (CH_BY_ID[s]) return s;
    for (var i = 0; i < CHANNELS.length; i++) {
      if (CHANNELS[i].label === s) return CHANNELS[i].id;
    }
    return 'etc';
  }

  function importCsv(text) {
    var rows = parseCsv(text);
    if (!rows.length) return 0;
    var head = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {
      date: head.indexOf('날짜'),
      ch: head.indexOf('수입원'),
      amount: head.indexOf('금액'),
      tax: head.indexOf('금액기준'),
      status: head.indexOf('정산상태'),
      memo: head.indexOf('메모')
    };
    if (idx.date < 0 || idx.amount < 0) {
      // 헤더가 없는 파일도 받아 준다: 날짜, 수입원, 금액, 메모 순
      idx = { date: 0, ch: 1, amount: 2, tax: -1, status: -1, memo: 3 };
      rows = [null].concat(rows);
    }
    var have = {};
    state.entries.forEach(function (e) { have[e.id] = true; });
    var added = 0;
    rows.slice(1).forEach(function (r) {
      var date = String((r[idx.date] || '')).trim();
      if (!validDate(date)) return;
      var amount = Number(String(r[idx.amount] || '').replace(/[^0-9.-]/g, ''));
      if (!isFinite(amount) || amount <= 0) return;
      var id = 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (have[id]) return;
      have[id] = true;
      state.entries.push({
        id: id,
        date: date,
        ch: idx.ch >= 0 ? channelFromLabel(r[idx.ch]) : 'etc',
        amount: Math.round(amount),
        tax: idx.tax >= 0 && String(r[idx.tax]).trim() === '세후' ? 'net' : 'gross',
        status: idx.status >= 0 ? statusFromLabel(r[idx.status]) : 'confirmed',
        memo: idx.memo >= 0 ? String(r[idx.memo] || '').slice(0, 80) : '',
        created: Date.now(),
        ex: false
      });
      added++;
    });
    return added;
  }

  function importJson(text) {
    var data = JSON.parse(text);
    var added = 0, goalsAdded = 0;
    if (data && data.goals && typeof data.goals === 'object') {
      Object.keys(data.goals).forEach(function (k) {
        var v = Number(data.goals[k]);
        if (validMonth(k) && v > 0) { state.goals[k] = Math.round(v); goalsAdded++; }
      });
    }
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.entries) ? data.entries : []);
    var have = {};
    state.entries.forEach(function (e) { have[e.id] = true; });
    list.forEach(function (e) {
      if (!e || !validDate(e.date)) return;
      var amount = Number(e.amount);
      if (!isFinite(amount) || amount <= 0) return;
      var id = String(e.id || ('e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)));
      if (have[id]) return;
      have[id] = true;
      state.entries.push({
        id: id,
        date: e.date,
        ch: CH_BY_ID[e.ch] ? e.ch : channelFromLabel(e.ch),
        amount: Math.round(amount),
        tax: e.tax === 'net' ? 'net' : 'gross',
        status: STATUS[e.status] ? e.status : 'confirmed',
        memo: String(e.memo || '').slice(0, 80),
        created: Number(e.created) || Date.now(),
        ex: !!e.ex
      });
      added++;
    });
    return { added: added, goals: goalsAdded };
  }

  function handleImport(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      try {
        var result;
        if (/\.json$/i.test(file.name) || /^\s*[{[]/.test(text)) {
          result = importJson(text);
          save();
          render();
          toast('불러왔습니다 · 내역 ' + result.added + '건, 월 목표 ' + result.goals + '개');
        } else {
          var n = importCsv(text);
          save();
          render();
          toast(n ? 'CSV에서 ' + n + '건을 불러왔습니다.' : '불러올 수 있는 행이 없습니다. 날짜·금액 열을 확인하세요.');
        }
      } catch (err) {
        toast('파일을 읽지 못했습니다. 이 앱에서 내보낸 CSV·JSON인지 확인하세요.');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ── 이벤트 ───────────────────────────────────────── */
  function bind() {
    $('prevMonth').addEventListener('click', function () {
      state.ui.month = addMonths(state.ui.month, -1);
      state.ui.channel = 'all';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
    });
    $('nextMonth').addEventListener('click', function () {
      state.ui.month = addMonths(state.ui.month, 1);
      state.ui.channel = 'all';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
    });
    $('thisMonth').addEventListener('click', function () {
      state.ui.month = monthKey(today());
      state.ui.channel = 'all';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
    });

    document.querySelectorAll('.basis-toggle button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.ui.basis = b.getAttribute('data-basis');
        render();
      });
    });

    document.querySelectorAll('[data-goal]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = Number(b.getAttribute('data-goal'));
        if (v > 0) {
          state.goals[state.ui.month] = v;
          $('goalPanel').hidden = true;
          render();
          toast(state.ui.month + ' 목표를 ' + won(v) + '으로 저장했습니다. 다른 달 목표는 그대로입니다.');
        }
      });
    });
    $('goalEditToggle').addEventListener('click', function () {
      var panel = $('goalPanel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) {
        $('goalInput').value = state.goals[state.ui.month] || goalFor(state.ui.month).value;
        $('goalInput').focus();
      }
    });
    $('goalSave').addEventListener('click', saveGoal);
    $('goalInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); saveGoal(); }
    });

    function saveGoal() {
      var v = Math.round(Number($('goalInput').value));
      if (!isFinite(v) || v <= 0) { toast('목표 금액을 1원 이상으로 입력해 주세요.'); return; }
      if (v > 1000000000) { toast('목표는 10억원 이하로 입력해 주세요.'); return; }
      state.goals[state.ui.month] = v;
      $('goalPanel').hidden = true;
      render();
      toast(state.ui.month + ' 목표를 ' + won(v) + '으로 저장했습니다.');
    }

    document.querySelectorAll('[data-inbasis]').forEach(function (b) {
      b.addEventListener('click', function () { setInputTax(b.getAttribute('data-inbasis')); });
    });
    document.querySelectorAll('[data-inst]').forEach(function (b) {
      b.addEventListener('click', function () { setInputStatus(b.getAttribute('data-inst')); });
    });
    document.querySelectorAll('.quick-amts [data-add]').forEach(function (b) {
      b.addEventListener('click', function () {
        var inp = $('inAmount');
        inp.value = String((Number(inp.value) || 0) + Number(b.getAttribute('data-add')));
        previewAmount();
      });
    });
    $('quickClear').addEventListener('click', function () {
      $('inAmount').value = '';
      previewAmount();
      $('inAmount').focus();
    });
    $('inAmount').addEventListener('input', previewAmount);

    $('addForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var date = $('inDate').value;
      var amount = Number($('inAmount').value);
      if (!validDate(date)) { toast('날짜를 확인해 주세요.'); $('inDate').focus(); return; }
      if (!isFinite(amount) || amount <= 0) { toast('금액을 1원 이상 입력해 주세요.'); $('inAmount').focus(); return; }
      if (amount > 1000000000) { toast('금액은 10억원 이하로 입력해 주세요.'); return; }
      var memo = $('inMemo').value.trim().slice(0, 80);
      state.entries.push({
        id: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: date,
        ch: $('inChannel').value,
        amount: Math.round(amount),
        tax: inputTax,
        status: inputStatus,
        memo: memo,
        created: Date.now(),
        ex: false
      });
      state.ui.month = date.slice(0, 7);
      state.ui.status = 'all';
      state.ui.channel = 'all';
      state.ui.q = '';
      $('inAmount').value = '';
      $('inMemo').value = '';
      $('amountPreview').textContent = '';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
      toast('기록했습니다. ' + date.slice(0, 7) + ' 장부에 반영했습니다.');
    });

    $('searchInput').addEventListener('input', function () {
      state.ui.q = $('searchInput').value;
      render();
    });
    $('sortSelect').addEventListener('change', function () {
      state.ui.sort = $('sortSelect').value;
      render();
    });
    $('statusFilter').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-status]');
      if (!b) return;
      state.ui.status = b.getAttribute('data-status');
      deleteArmId = null;
      render();
    });
    $('channelFilter').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ch]');
      if (!b) return;
      state.ui.channel = b.getAttribute('data-ch');
      deleteArmId = null;
      render();
    });

    $('entryList').addEventListener('click', function (ev) {
      var t = ev.target;
      var edit = t.closest('[data-edit]');
      var dup = t.closest('[data-dup]');
      var del = t.closest('[data-del]');
      var cancel = t.closest('[data-cancel-edit]');
      if (edit) {
        editingId = edit.getAttribute('data-edit');
        deleteArmId = null;
        render();
        var form = document.querySelector('.edit-form');
        if (form) form.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (cancel) { editingId = null; render(); return; }
      if (dup) {
        var src = state.entries.filter(function (e) { return e.id === dup.getAttribute('data-dup'); })[0];
        if (src) duplicate(src);
        return;
      }
      if (del) {
        var id = del.getAttribute('data-del');
        if (deleteArmId !== id) {
          deleteArmId = id;
          render();
          return;
        }
        state.entries = state.entries.filter(function (e) { return e.id !== id; });
        deleteArmId = null;
        if (editingId === id) editingId = null;
        render();
        toast('삭제했습니다.');
      }
    });

    $('entryList').addEventListener('submit', function (ev) {
      var form = ev.target.closest('[data-edit-form]');
      if (!form) return;
      ev.preventDefault();
      var id = form.getAttribute('data-edit-form');
      var e = state.entries.filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      var date = form.elements.date.value;
      var amount = Number(form.elements.amount.value);
      if (!validDate(date)) { toast('날짜를 확인해 주세요.'); return; }
      if (!isFinite(amount) || amount <= 0) { toast('금액을 1원 이상 입력해 주세요.'); return; }
      e.date = date;
      e.ch = form.elements.ch.value;
      e.amount = Math.round(amount);
      e.tax = form.elements.tax.value === 'net' ? 'net' : 'gross';
      e.status = STATUS[form.elements.status.value] ? form.elements.status.value : 'confirmed';
      e.memo = String(form.elements.memo.value || '').trim().slice(0, 80);
      if (date.slice(0, 7) !== state.ui.month) state.ui.month = date.slice(0, 7);
      editingId = null;
      syncInputDate();
      render();
      toast('수정했습니다.');
    });

    $('dupRecent').addEventListener('click', function () {
      var list = monthEntries(state.ui.month).slice().sort(function (a, b) {
        return b.date.localeCompare(a.date) || b.created - a.created;
      });
      if (!list.length) { toast('복제할 항목이 없습니다. 먼저 하나 기록해 주세요.'); return; }
      duplicate(list[0]);
    });

    function duplicate(src) {
      var d = isoDate(today());
      state.entries.push({
        id: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: d,
        ch: src.ch,
        amount: src.amount,
        tax: src.tax,
        status: 'planned',
        memo: src.memo,
        created: Date.now(),
        ex: false
      });
      state.ui.month = d.slice(0, 7);
      state.ui.q = ''; state.ui.channel = 'all'; state.ui.status = 'all';
      syncInputDate();
      render();
      toast('오늘 날짜로 복제했습니다. 상태는 예정으로 두었습니다.');
    }

    $('csvExport').addEventListener('click', exportCsv);
    $('jsonExport').addEventListener('click', exportJson);
    $('importFile').addEventListener('change', function (ev) {
      handleImport(ev.target.files && ev.target.files[0]);
      ev.target.value = '';
    });

    $('emptyAdd').addEventListener('click', focusAdd);
    $('fillExample').addEventListener('click', fillExample);
    $('clearExample').addEventListener('click', clearExamples);

    function focusAdd() {
      var card = $('addCard');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(function () { $('inAmount').focus(); }, 320);
    }

    $('resetAll').addEventListener('click', function () {
      var ok = window.confirm('이 기기에 저장된 목표와 수입 내역을 모두 지울까요? 되돌릴 수 없습니다.');
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
      state = defaults();
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
      toast('모두 초기화했습니다.');
    });

    $('themeBtn').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('pickle-theme', next);
        localStorage.setItem('hub-theme', next);
      } catch (e) { /* 무시 */ }
      paintThemeIcon();
    });

    window.addEventListener('beforeinstallprompt', function (ev) {
      ev.preventDefault();
      installPrompt = ev;
      $('installBtn').hidden = false;
    });
    $('installBtn').addEventListener('click', function () {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt = null;
      $('installBtn').hidden = true;
    });
    window.addEventListener('appinstalled', function () { $('installBtn').hidden = true; });

    // 다른 탭에서 기록을 바꾼 경우
    window.addEventListener('storage', function (ev) {
      if (ev.key === KEY) { load(); render(); }
    });
  }

  function paintThemeIcon() {
    $('themeIcon').textContent = document.documentElement.getAttribute('data-theme') === 'light' ? '☾' : '☀';
  }

  /* ── 시작 ─────────────────────────────────────────── */
  function boot() {
    load();
    fillChannelSelect();
    setInputStatus(inputStatus);
    setInputTax(inputTax);
    syncInputDate();
    paintThemeIcon();
    bind();
    render();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시 실패는 무시 */ });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
