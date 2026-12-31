/*!
 * 부업·N잡 수입 가계부 — app.js
 * 공개용 체험 앱: 방문자의 기록은 브라우저 localStorage 에만 저장됩니다.
 * 민석 님의 실제 수익 데이터는 들어 있지 않으며, '예시 데이터'는 체험용으로 만든 값입니다.
 */
(function () {
  'use strict';

  var VERSION = '1.1.3';
  var KEY = 'sideLedger.v1';
  // 원천징수 세율 네 가지 — 0%(비공제) · 2.2%(2027년~ 인적용역) · 3.3%(사업소득) · 8.8%(기타소득)
  var RATES = [0, 2.2, 3.3, 8.8];
  var KINDS = { cash: '현금', gift: '제품협찬' };
  var DEFAULT_RATE = 3.3;      // 예전 기록(taxRate 없음)은 3.3%로 계산해 왔으므로 그대로 이어 갑니다.
  var RATE_2027_START = '2027-01-01'; // 2027년 1월 1일 지급분부터 인적용역 사업소득 원천징수 2.2%가 기본(법률 제22151호)
  var ADPOST_LIMIT = 125000;   // 애드포스트 연 지급 합계 12.5만 원
  var DEFAULT_GOAL = 1000000;

  var CHANNELS = [
    { id: 'adpost', label: '애드포스트', color: '#C5A46D', rate: 0 },
    { id: 'connect', label: '네이버커넥트', color: '#8FBF9F', rate: 3.3 },
    { id: 'campaign', label: '네이버캠페인', color: '#BBA8D6', rate: 0 },
    { id: 'coupang', label: '쿠팡파트너스', color: '#D97757', rate: 3.3 },
    { id: 'ctest', label: '쿠팡체험단', color: '#A9C3CF', rate: 0 },
    { id: 'kmong', label: '크몽', color: '#D3A15F', rate: 0 },
    { id: 'etc', label: '기타(직접 입력)', color: '#A39A8E', rate: 3.3 }
  ];
  var CH_BY_ID = {};
  CHANNELS.forEach(function (c) { CH_BY_ID[c.id] = c; });

  /* 내가 추가한 부업(state.customChannels)까지 포함한 조회용 목록 */
  function customChannels() { return (state && Array.isArray(state.customChannels)) ? state.customChannels : []; }
  function allChannels() { return CHANNELS.concat(customChannels()); }
  function rebuildChannelMap() {
    var map = {};
    CHANNELS.forEach(function (c) { map[c.id] = c; });
    customChannels().forEach(function (c) { map[c.id] = c; });
    CH_BY_ID = map;
  }

  // 예전 저장값(공개 전 초안)을 새 채널로 옮깁니다.
  var LEGACY_CH = {
    blog: 'adpost', affiliate: 'coupang', ebook: 'kmong', outsource: 'kmong',
    video: 'etc', apptech: 'ctest', delivery: 'etc', other: 'etc'
  };
  var CUSTOM_COLORS = ['#A9C3CF', '#B4BECC', '#BBA8D6', '#8FBF9F', '#D3A15F', '#D97757'];

  function colorForName(name) {
    var h = 0;
    var s = String(name || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
    return CUSTOM_COLORS[h % CUSTOM_COLORS.length];
  }

  /* ── 세율 (0 · 2.2 · 3.3 · 8.8%) ─────────────────── */
  function normRate(v) {
    var n = Number(v);
    if (!isFinite(n)) return DEFAULT_RATE;
    for (var i = 0; i < RATES.length; i++) {
      if (Math.abs(n - RATES[i]) < 1e-9) return RATES[i];
    }
    return DEFAULT_RATE;
  }

  function rateOf(e) { return normRate(e && e.taxRate); }

  function rateText(e) {
    var r = rateOf(e);
    return r ? String(r) + '%' : '비공제';
  }

  function rateChipLabel(r) {
    if (r === 0) return '0% 비공제';
    if (r === 2.2) return '2.2% (2027~)';
    if (r === 8.8) return '8.8% 기타';
    return '3.3% (2026·예외)';
  }

  function rateChipsHtml(attr, selected, disabled) {
    return RATES.map(function (r) {
      var on = r === normRate(selected);
      return '<button type="button" ' + attr + '="' + r + '" class="' + (on ? 'is-active' : '') + '"' + (disabled ? ' disabled' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + rateChipLabel(r) + '</button>';
    }).join('');
  }

  function is2027RateDate(dateStr) {
    var d = validDate(dateStr) ? dateStr : isoDate(today());
    return d >= RATE_2027_START;
  }

  function defaultRateForDate(dateStr) {
    return is2027RateDate(dateStr) ? 2.2 : 3.3;
  }

  function channelRate(id, dateStr) {
    var c = CH_BY_ID[id];
    var base = c && typeof c.rate === 'number' ? c.rate : DEFAULT_RATE;
    // 인적용역 사업소득(2.2%·3.3%)은 지급일 기준 — 2027년 1월 1일 이후 지급분은 2.2%가 기본입니다.
    if (base === 3.3 || base === 2.2) return defaultRateForDate(dateStr);
    return base;
  }

  function kindOf(e) { return e && e.kind === 'gift' ? 'gift' : 'cash'; }
  function isGift(e) { return kindOf(e) === 'gift'; }
  function channelKind(id) { return id === 'ctest' ? 'gift' : 'cash'; }

  function kindChipLabel(k) {
    return k === 'gift' ? '제품협찬(현물)' : '현금';
  }

  function kindChipsHtml(attr, selected) {
    return ['cash', 'gift'].map(function (k) {
      var on = k === (selected === 'gift' ? 'gift' : 'cash');
      return '<button type="button" ' + attr + '="' + k + '" class="' + (on ? 'is-active' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + kindChipLabel(k) + '</button>';
    }).join('');
  }

  function rateMixText(list) {
    var map = {};
    list.forEach(function (e) { var r = rateOf(e); map[r] = (map[r] || 0) + 1; });
    return RATES.filter(function (r) { return map[r]; }).map(function (r) {
      return (r ? String(r) + '%' : '비공제') + ' ' + map[r] + '건';
    }).join(' · ');
  }

  var STATUS = {
    planned: { label: '예정', cls: 'planned' },
    confirmed: { label: '확정', cls: 'confirmed' },
    paid: { label: '입금완료', cls: 'paid' }
  };

  var state = {
    v: 1,
    goals: {},
    entries: [],
    ui: { month: '', basis: 'gross', status: 'all', channel: 'all', sort: 'date-desc', q: '', refundScope: 'month', year: 0 }
  };

  var editingId = null;
  var deleteArmId = null;
  var payoutKey = null;      // 지금 펼쳐 둔 채널(입금 처리 중)
  var payoutDraft = null;    // { date, amount, net, memo } — 다시 그려져도 입력값 유지
  var payoutEditId = null;   // 실제 입금 내역에서 수정 중인 입금 기록 id
  var payoutLogScope = 'month';  // 실제 입금 내역: 이번 달 / 전체
  var inputTax = 'gross';
  var inputRate = DEFAULT_RATE;
  var inputRateManual = false;   // 세율 칩을 직접 눌렀는지(날짜를 바꿔도 그대로 둡니다)
  var inputKind = 'cash';
  var inputStatus = 'confirmed';
  var installPrompt = null;

  /* ── 유틸 ─────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function won(n) {
    return Number(n || 0).toLocaleString('ko-KR') + '원';
  }

  /* 금액 입력 — 천 단위 콤마 표시·파싱 */
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function parseAmount(v) {
    var d = digitsOf(v).slice(0, 12);
    return d ? Number(d) : 0;
  }

  function formatAmount(v) {
    var d = digitsOf(v).slice(0, 12);
    return d ? Number(d).toLocaleString('ko-KR') : '';
  }

  function attachMoneyFormat(input, onChange) {
    if (!input || input._moneyBound) return;
    input._moneyBound = true;
    input.setAttribute('inputmode', 'numeric');
    input.addEventListener('input', function () {
      var caret = input.selectionStart == null ? input.value.length : input.selectionStart;
      var digitsBefore = digitsOf(input.value.slice(0, caret)).length;
      var formatted = formatAmount(input.value);
      if (input.value !== formatted) {
        input.value = formatted;
        var pos = 0;
        var seen = 0;
        while (pos < formatted.length && seen < digitsBefore) {
          var c = formatted.charAt(pos);
          if (c >= '0' && c <= '9') seen++;
          pos++;
        }
        try { input.setSelectionRange(pos, pos); } catch (e) { /* 구형 브라우저 */ }
      }
      if (onChange) onChange();
    });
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

  function chKeyOf(e) {
    return e.ch === 'etc' ? 'etc:' + (e.chName || '기타') : e.ch;
  }

  function chLabelOf(e) {
    return e.ch === 'etc' ? (e.chName || '기타') : chLabel(e.ch);
  }

  function keyLabel(key) {
    return key.indexOf('etc:') === 0 ? key.slice(4) : chLabel(key);
  }

  function keyColor(key) {
    return key.indexOf('etc:') === 0 ? colorForName(key.slice(4)) : chColor(key);
  }

  function grossOf(e) {
    var a = Number(e.amount) || 0;
    var r = rateOf(e) / 100;
    return e.tax === 'net' ? Math.round(a / (1 - r)) : a;
  }
  function netOf(e) {
    var a = Number(e.amount) || 0;
    var r = rateOf(e) / 100;
    return e.tax === 'net' ? a : Math.round(a * (1 - r));
  }

  function amountOf(e) { return state.ui.basis === 'net' ? netOf(e) : grossOf(e); }

  /* 세후 기준 예상 입금액 (폼 값으로도 계산) */
  function netExpected(amount, tax, rate, kind) {
    var a = Math.round(Number(amount) || 0);
    if (kind === 'gift') return 0;
    var r = normRate(rate) / 100;
    return tax === 'net' ? a : Math.round(a * (1 - r));
  }

  /* 다음 달 1일 — 이월 항목이 들어갈 날짜 */
  function nextMonthFirst(dateStr) {
    var src = validDate(dateStr) ? dateStr : isoDate(today());
    var p = src.split('-').map(Number);
    var d = new Date(p[0], p[1], 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01';
  }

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
      payouts: [],
      customChannels: [],
      ui: { month: mk, basis: 'gross', status: 'all', channel: 'all', sort: 'date-desc', q: '', refundScope: 'month', year: today().getFullYear() }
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
          var custom = [];
          if (Array.isArray(data.customChannels)) {
            var seenCh = {};
            data.customChannels.forEach(function (c) {
              if (!c) return;
              var id = String(c.id || ('c_' + Math.random().toString(36).slice(2, 8)));
              if (seenCh[id] || CHANNELS.some(function (b) { return b.id === id; })) return;
              var label = String(c.label || c.name || '').trim().slice(0, 16);
              if (!label) return;
              seenCh[id] = true;
              custom.push({
                id: id,
                label: label,
                rate: normRate(c.rate),
                color: String(c.color || colorForName(label)),
                custom: true,
                archived: !!c.archived
              });
            });
          }
          var payouts = [];
          if (Array.isArray(data.payouts)) {
            /* 내가 추가한 부업(customChannels)도 입금 처리의 채널로 바로 알아봅니다.
               (불러올 때 채널 맵이 아직 만들어지기 전이라, 모르면 ‘기타’로 떨어지던 문제) */
            var custMap = {};
            custom.forEach(function (c) { custMap[c.id] = c; custMap[c.label] = c; });
            data.payouts.forEach(function (p) {
              if (!p || !validDate(p.date)) return;
              var amt = Math.round(Number(p.amount) || 0);
              if (!isFinite(amt) || amt <= 0) return;
              var pch = p.ch;
              var pname = String(p.chName || '').slice(0, 20);
              if (!CH_BY_ID[pch]) {
                if (custMap[pch]) { pch = custMap[pch].id; pname = ''; }
                else if (custMap[pname]) { pch = custMap[pname].id; pname = ''; }
                else { if (!pname && pch) pname = String(pch).slice(0, 20); pch = 'etc'; }
              }
              payouts.push({
                id: String(p.id || ('p_' + Math.random().toString(36).slice(2, 10))),
                ch: pch,
                chName: pch === 'etc' ? pname : '',
                date: p.date,
                amount: amt,
                /* 예전 기록에는 net 이 없습니다 — 0으로 두면 화면에서 출금액과 같은 금액으로 읽습니다. */
                net: Math.max(0, Math.round(Number(p.net) || 0)),
                memo: String(p.memo || '').slice(0, 80),
                created: Number(p.created) || 0
              });
            });
          }
          state = { v: 1, goals: goals || {}, entries: [], payouts: payouts, customChannels: custom, ui: base.ui };
          rebuildChannelMap();

          var entries = [];
          if (Array.isArray(data.entries)) {
            data.entries.forEach(function (e) {
              if (!e || !validDate(e.date)) return;
              var amount = Number(e.amount);
              if (!isFinite(amount) || amount < 0) return;
              var ch = e.ch;
              var chName = String(e.chName || '').slice(0, 20);
              if (!CH_BY_ID[ch]) {
                if (LEGACY_CH[ch]) ch = LEGACY_CH[ch];
                else { if (!chName && ch) chName = String(ch).slice(0, 20); ch = 'etc'; }
              }
              entries.push({
                id: String(e.id || ('e_' + Math.random().toString(36).slice(2, 10))),
                date: e.date,
                ch: ch,
                chName: ch === 'etc' ? chName : '',
                amount: Math.round(amount),
                tax: e.tax === 'net' ? 'net' : 'gross',
                taxRate: normRate(e.taxRate),
                kind: e.kind === 'gift' ? 'gift' : 'cash',
                status: STATUS[e.status] ? e.status : 'confirmed',
                paidDate: validDate(e.paidDate) ? e.paidDate : '',
                paidAmount: Math.max(0, Math.round(Number(e.paidAmount) || 0)),
                carryDone: !!e.carryDone,
                memo: String(e.memo || '').slice(0, 80),
                created: Number(e.created) || 0,
                ex: !!e.ex,
                refunded: !!e.refunded
              });
            });
          }
          var ui = Object.assign({}, base.ui, data.ui || {});
          if (!validMonth(ui.month)) ui.month = base.ui.month;
          if (['gross', 'net'].indexOf(ui.basis) < 0) ui.basis = 'gross';
          if (['all', 'planned', 'confirmed', 'paid'].indexOf(ui.status) < 0) ui.status = 'all';
          if (['date-desc', 'date-asc', 'amount-desc'].indexOf(ui.sort) < 0) ui.sort = 'date-desc';
          if (!CH_BY_ID[ui.channel]) ui.channel = 'all';
          if (['month', 'all'].indexOf(ui.refundScope) < 0) ui.refundScope = 'month';
          ui.year = Number(ui.year) || today().getFullYear();
          if (ui.year < 2000 || ui.year > 2100) ui.year = today().getFullYear();
          state = { v: 1, goals: goals, entries: entries, payouts: payouts, customChannels: custom, ui: ui };
          rebuildChannelMap();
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

  function yearEntries(y) {
    return state.entries.filter(function (e) { return e.date.slice(0, 4) === String(y); });
  }

  function activeOnly(list) {
    return list.filter(function (e) { return !e.refunded; });
  }

  function cashActive(list) {
    return activeOnly(list).filter(function (e) { return !isGift(e); });
  }

  function giftActive(list) {
    return activeOnly(list).filter(function (e) { return isGift(e); });
  }

  function refundedOnly(list) {
    return list.filter(function (e) { return !!e.refunded; });
  }

  function sumBasis(list) {
    return cashActive(list).reduce(function (a, e) { return a + amountOf(e); }, 0);
  }

  function sumGross(list) {
    return cashActive(list).reduce(function (a, e) { return a + grossOf(e); }, 0);
  }

  function sumNet(list) {
    return cashActive(list).reduce(function (a, e) { return a + netOf(e); }, 0);
  }

  function sumRefunded(list) {
    return refundedOnly(list).reduce(function (a, e) { return a + amountOf(e); }, 0);
  }

  /* ── 예시 데이터 ──────────────────────────────────── */
  function exampleEntries() {
    var now = monthKey(today());
    var months = [addMonths(now, -2), addMonths(now, -1), now];
    var dim = function (mk) { return daysInMonth(mk); };
    var day = function (mk, d) { return mk + '-' + pad2(Math.min(d, dim(mk))); };
    var plan = [
      // [수입원, 금액(세전), 상태, 메모, 환불여부, 세율%] — 2개월 전 → 이번 달
      [
        ['adpost', 96500, 'paid', '10월 애드포스트 정산', false, 0],
        ['connect', 41200, 'paid', '10월 커넥트 정산', false, 3.3],
        ['kmong', 19800, 'paid', '전자책 2권 판매', false, 0],
        ['campaign', 220000, 'paid', '네이버캠페인 원고 2건', false, 0],
        ['ctest', 21400, 'paid', '쿠팡체험단 제품', false, 0],
        ['coupang', 8000, 'paid', '쿠팡파트너스 10월 정산', false, 3.3]
      ],
      [
        ['adpost', 132000, 'paid', '11월 애드포스트 정산 (연 12.5만 원 초과)', false, 8.8],
        ['connect', 64300, 'paid', '11월 커넥트 정산', false, 3.3],
        ['coupang', 21000, 'paid', '블루투스 스피커 (쿠팡파트너스)', true, 3.3],
        ['kmong', 29700, 'paid', '전자책 3권 판매', false, 0],
        ['campaign', 300000, 'paid', '네이버캠페인 원고 3건', false, 0],
        ['ctest', 38900, 'paid', '쿠팡체험단 제품', false, 0],
        ['coupang', 12000, 'paid', '쿠팡파트너스 11월 정산', false, 3.3]
      ],
      [
        ['adpost', 48000, 'paid', '12월 애드포스트 정산 (기타소득)', false, 8.8],
        ['coupang', 26500, 'confirmed', '무선 이어폰 A (쿠팡파트너스)', true, 3.3],
        ['coupang', 39800, 'confirmed', '무선 이어폰 A (쿠팡파트너스)', false, 3.3],
        ['kmong', 9900, 'confirmed', '전자책 1권 판매', false, 0],
        ['campaign', 180000, 'planned', '네이버캠페인 원고 (월말 입금 예정)', false, 0],
        ['ctest', 12900, 'confirmed', '주방 정리함 (쿠팡체험단)', true, 0],
        ['ctest', 15200, 'paid', '쿠팡체험단 제품', false, 0],
        ['coupang', 5000, 'confirmed', '쿠팡파트너스 12월 정산', false, 3.3]
      ]
    ];
    var days = [[3, 8, 12, 18, 24, 27], [2, 6, 9, 11, 16, 22, 26], [2, 3, 4, 5, 6, 6, 7, 8]];
    var out = [];
    months.forEach(function (mk, mi) {
      var mNum = Number(mk.slice(5, 7)) + '월';
      plan[mi].forEach(function (row, ri) {
        var dt = day(mk, days[mi][ri]);
        out.push({
          id: 'ex-' + mk + '-' + row[0] + '-' + ri,
          date: dt,
          ch: row[0],
          amount: row[1],
          tax: 'gross',
          taxRate: row[5] === 3.3 ? defaultRateForDate(dt) : row[5],
          kind: row[0] === 'ctest' ? 'gift' : 'cash',
          status: row[2],
          memo: row[3].replace(/^(10|11|12)월 /, mNum + ' '),
          created: 1,
          ex: true,
          refunded: !!row[4]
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
    var active = cashActive(list);
    var gifts = giftActive(list);
    var refunds = refundedOnly(list);
    var basisLabel = state.ui.basis === 'net' ? '실수령' : '세전';
    $('basisTag').textContent = state.ui.basis === 'net' ? '실수령' : '세전';
    $('sumAmount').textContent = sumBasis(list).toLocaleString('ko-KR');

    var grossSum = sumGross(list);
    var netSum = sumNet(list);
    var sub = $('sumSub');
    if (!active.length) {
      sub.textContent = refunds.length
        ? '유효한 수입이 없습니다(환불 ' + refunds.length + '건은 합계에서 제외).'
        : '아직 기록이 없습니다. 아래에서 첫 수입을 기록해 보세요.';
    } else if (state.ui.basis === 'net') {
      sub.textContent = active.length + '건 · 세전 ' + won(grossSum) + '에서 원천징수 ' + won(grossSum - netSum) + '을 뺀 금액입니다. 세율 ' + rateMixText(active);
    } else {
      sub.textContent = active.length + '건 · 원천징수 후 실수령 ' + won(netSum) + '입니다. 세율 ' + rateMixText(active);
    }

    var paid = 0, planned = 0, confirmed = 0;
    active.forEach(function (e) {
      var a = amountOf(e);
      if (e.status === 'paid') paid += a;
      else if (e.status === 'planned') planned += a;
      else confirmed += a;
    });
    /* 채널별 '입금 처리'(payouts)도 이번 달 통장에 들어온 돈이라 입금완료에 함께 표시합니다.
       입금 처리분은 통장에 찍힌 실제 입금 금액(실입금)으로 더합니다. */
    var paidOut = monthPayouts(mk).reduce(function (a, p2) { return a + payoutNet(p2); }, 0);
    $('statPaid').textContent = won(paid + paidOut);
    $('statPending').textContent = won(planned + confirmed);
    $('statPlanned').textContent = won(planned);
    $('statConfirmed').textContent = won(confirmed);
    $('statPaid').setAttribute('title', '통장에 들어온 금액 (' + basisLabel + ' 기준, 환불 제외, 입금 처리분은 실입금)');

    var note = $('refundNote');
    if (refunds.length) {
      note.hidden = false;
      note.innerHTML = '↩ 환불 <b>' + refunds.length + '건 · ' + won(sumRefunded(list)) + '</b>은 위 합계와 목표 달성률에서 빠졌습니다.';
    } else {
      note.hidden = true;
      note.textContent = '';
    }

    var giftNote = $('giftNote');
    if (giftNote) {
      var giftSum = gifts.reduce(function (a, e) { return a + amountOf(e); }, 0);
      giftNote.hidden = !gifts.length;
      giftNote.innerHTML = gifts.length
        ? '🎁 제품협찬(현물) 가치 <b>' + won(giftSum) + '</b>은 수입 합계·목표 달성률에서 빼고 따로 표시합니다.'
        : '';
    }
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
  /* ── 입금 처리(payouts) ───────────────────────────── */
  /* 채널 키('etc:이름' 포함) → payouts 저장용 ch/chName */
  function chFromKey(key) {
    if (key.indexOf('etc:') === 0) return { ch: 'etc', chName: key.slice(4) };
    return { ch: key, chName: '' };
  }
  function payoutKeyOf(p) {
    return p.ch === 'etc' ? 'etc:' + (p.chName || '기타') : p.ch;
  }
  function monthPayouts(mk) {
    return state.payouts.filter(function (p) { return String(p.date).slice(0, 7) === mk; });
  }
  /* 입금 기록은 숫자가 두 개입니다.
     cut(출금 금액) = 플랫폼이 정산한다고 알려 준 금액 → 채널 미수령에서 차감
     net(실제 입금 금액) = 원천징수·수수료를 뺀 뒤 통장에 들어온 금액 → 실제 입금 내역·생활 가계부
     예전 기록(net 없음)은 출금액과 같은 금액으로 봅니다. */
  function payoutCut(p) {
    return Math.max(0, Math.round(Number(p && p.amount) || 0));
  }
  function payoutNet(p) {
    var n = Math.round(Number(p && p.net) || 0);
    var c = payoutCut(p);
    return n > 0 ? n : c;
  }
  function payoutTaxOff(p) { return Math.max(0, payoutCut(p) - payoutNet(p)); }

  /* 출금 금액을 적으면 실제 입금 금액이 비어 있을 때 같은 금액이 따라오게 합니다.
     사용자가 직접 고친 값(자동으로 넣은 값과 다른 값)은 건드리지 않습니다. */
  function syncNetMirror(form, src) {
    var amtEl = form.elements.amount;
    var netEl = form.elements.net;
    if (!amtEl || !netEl) return;
    if (src === netEl) { netEl._mirror = 'user'; return; }
    if (src !== amtEl) return;   // 출금 금액을 고쳤을 때만 따라오게 합니다(메모·날짜 입력은 건드리지 않음)
    var cur = digitsOf(netEl.value);
    if (cur && cur !== (netEl._mirror || '')) return;
    var next = digitsOf(amtEl.value);
    netEl.value = next ? formatAmount(next) : '';
    netEl._mirror = next;
  }

  /* 출금 금액과 실제 입금 금액의 차이(원천징수·수수료)를 그 자리에서 보여 줍니다. */
  function paintNetDiff(form) {
    var el = form.querySelector('[data-net-diff]');
    if (!el) return;
    var cut = parseAmount(form.elements.amount ? form.elements.amount.value : '');
    var netIn = parseAmount(form.elements.net ? form.elements.net.value : '');
    var net = netIn > 0 ? netIn : cut;
    el.classList.remove('is-off');
    if (!cut) { el.textContent = ''; return; }
    var off = cut - net;
    if (off > 0) {
      el.textContent = '원천징수·수수료 ' + won(off) + ' 빠짐';
      el.classList.add('is-off');
    } else if (off < 0) {
      el.textContent = '실입금이 출금보다 ' + won(-off) + ' 많음';
    } else {
      el.textContent = '출금 = 실입금';
    }
  }

  /* ‘출금액 그대로 / 2.2% 공제 / 3.3% 공제 / 8.8% 공제’ 빠른 버튼 */
  function fillNetFromChip(btn) {
    var form = btn.closest('form');
    if (!form || !form.elements.net) return;
    var cut = parseAmount(form.elements.amount.value);
    if (!(cut > 0)) {
      toast('출금 금액을 먼저 입력해 주세요.');
      try { form.elements.amount.focus(); } catch (e) { /* 무시 */ }
      return;
    }
    var mode = btn.getAttribute('data-net-fill');
    var net = cut;
    if (mode === '2.2' || mode === '3.3' || mode === '8.8') net = cut - Math.round(cut * Number(mode) / 100);
    form.elements.net.value = formatAmount(net);
    try { form.elements.net.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* 무시 */ }
    paintNetDiff(form);
    if (form.hasAttribute('data-payout-form')) {
      payoutDraft = {
        date: form.elements.date.value,
        amount: form.elements.amount.value,
        net: form.elements.net.value,
        memo: form.elements.memo.value
      };
    }
  }
  function entryPaidOf(e) {
    var paid = Math.round(Number(e.paidAmount) || 0);
    return paid > 0 ? paid : netOf(e);
  }
  function defaultPayoutDate(mk) {
    var t = today();
    if (monthKey(t) === mk) return isoDate(t);
    return mk + '-' + pad2(daysInMonth(mk));
  }

  function renderChannels(mk) {
    var list = cashActive(monthEntries(mk));
    var total = sumBasis(list);
    var map = {};
    list.forEach(function (e) {
      var key = chKeyOf(e);
      if (!map[key]) map[key] = { id: key, sum: 0, count: 0 };
      map[key].sum += amountOf(e);
      map[key].count += 1;
    });
    var rows = Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.sum - a.sum; });

    /* 누적 정산: 선택한 달 말일까지의 현금성 수익 − 누적 입금(payouts) */
    var endIso = mk + '-31';
    var cumCash = {}, cumPaid = {};
    state.entries.forEach(function (e) {
      if (isGift(e) || e.refunded) return;
      if (!validDate(e.date) || e.date > endIso) return;
      var k = chKeyOf(e);
      cumCash[k] = (cumCash[k] || 0) + amountOf(e);
    });
    state.payouts.forEach(function (p2) {
      if (!validDate(p2.date) || p2.date > endIso) return;
      var k2 = payoutKeyOf(p2);
      cumPaid[k2] = (cumPaid[k2] || 0) + (Number(p2.amount) || 0);
    });
    /* 건별로 ‘입금완료’로 적은 수입도 실제 입금입니다 — + 버튼 입금 처리와 똑같이 차감합니다.
       (그래야 위 입력 폼에서 입금완료를 누르든 + 로 입금 처리하든 남은 미수령이 같은 숫자가 됩니다.) */
    state.entries.forEach(function (e2) {
      if (e2.status !== 'paid' || isGift(e2) || e2.refunded) return;
      var d2 = validDate(e2.paidDate) ? e2.paidDate : e2.date;
      if (!validDate(d2) || d2 > endIso) return;
      var a2 = Math.round(entryPaidOf(e2));
      if (!(a2 > 0)) return;
      var k3 = chKeyOf(e2);
      cumPaid[k3] = (cumPaid[k3] || 0) + a2;
    });
    function cumLeft(key) { return Math.max(0, (cumCash[key] || 0) - (cumPaid[key] || 0)); }

    /* 이번 달 수익이 0원이어도 지난달까지 미수령 잔액이 남은 부업은 계속 보여 줍니다. */
    var inRows = {};
    rows.forEach(function (r) { inRows[r.id] = true; });
    Object.keys(cumCash).forEach(function (k) {
      if (inRows[k] || cumLeft(k) <= 0) return;
      rows.push({ id: k, sum: 0, count: 0, carryOnly: true });
      inRows[k] = true;
    });
    var carryRows = rows.filter(function (r) { return r.carryOnly; })
      .sort(function (a, b) { return cumLeft(b.id) - cumLeft(a.id); });
    rows = rows.filter(function (r) { return !r.carryOnly; }).concat(carryRows);

    $('channelCount').textContent = rows.length + '개 채널';
    $('channelEmpty').hidden = rows.length > 0;
    $('donutSum').textContent = won(total);
    $('donut').setAttribute('aria-label', rows.length
      ? '이번 달 ' + won(total) + ' 중 ' + rows.filter(function (r) { return r.sum > 0; }).map(function (r) { return keyLabel(r.id) + ' ' + Math.round(r.sum / total * 100) + '%'; }).join(', ')
      + ' · 괄호 입금·남음은 전체 누적 기준'
      : '이번 달 채널 비중 데이터 없음');

    var donut = $('donut');
    if (!total) {
      donut.style.background = 'conic-gradient(var(--card-3) 0deg 360deg)';
    } else {
      var acc = 0;
      var stops = [];
      rows.filter(function (r) { return r.sum > 0; }).forEach(function (r) {
        var deg = (r.sum / total) * 360;
        stops.push(keyColor(r.id) + ' ' + acc.toFixed(2) + 'deg ' + (acc + deg).toFixed(2) + 'deg');
        acc += deg;
      });
      donut.style.background = 'conic-gradient(' + stops.join(', ') + ')';
    }

    var host = $('channelList');
    host.innerHTML = rows.map(function (r) {
      var pct = total ? (r.sum / total) * 100 : 0;
      var paid = cumPaid[r.id] || 0;
      var left = cumLeft(r.id);
      var payInfo = '';
      if (left > 0) {
        payInfo = paid > 0
          ? '(누적 출금 ' + won(paid) + ' · 남음 ' + won(left) + ')'
          : (r.sum > 0 ? '(미수령 ' + won(left) + ')' : '(지난달 미수령 ' + won(left) + ')');
      } else if (paid > 0) {
        payInfo = '(누적 출금 ' + won(paid) + ' · 미수령 없음)';
      }
      var open = payoutKey === r.id;
      var draft = (open && payoutDraft) ? payoutDraft : null;
      var metaBits = [];
      if (payInfo) metaBits.push(payInfo.replace(/^\(/, '').replace(/\)$/, ''));
      metaBits.push(r.carryOnly ? '이번 달 0원' : '이번 달 ' + pct.toFixed(1) + '% · ' + r.count + '건');
      var metaText = '(' + metaBits.join(' · ') + ')';
      var formHtml = '';
      if (open) {
        var dDate = draft ? draft.date : defaultPayoutDate(mk);
        var dAmt = draft ? draft.amount : (left > 0 ? formatAmount(left) : '');
        var dNet = draft ? draft.net : '';
        var dMemo = draft ? draft.memo : '';
        /* 입금 내역 = + 로 넣은 입금 처리(payouts) + 건별 ‘입금완료’ 기록을 한 줄기로 모읍니다. */
        var payRows = [];
        state.payouts.forEach(function (p2) {
          if (payoutKeyOf(p2) !== r.id || !validDate(p2.date) || p2.date > endIso) return;
          var a2 = payoutCut(p2);
          if (!(a2 > 0)) return;
          payRows.push({ kind: 'payout', id: p2.id, date: p2.date, amount: payoutNet(p2), cut: a2, memo: p2.memo || '' });
        });
        state.entries.forEach(function (e2) {
          if (chKeyOf(e2) !== r.id || e2.status !== 'paid' || isGift(e2) || e2.refunded) return;
          var d2 = validDate(e2.paidDate) ? e2.paidDate : e2.date;
          if (!validDate(d2) || d2 > endIso) return;
          var a3 = Math.round(entryPaidOf(e2));
          if (!(a3 > 0)) return;
          payRows.push({ kind: 'entry', id: e2.id, date: d2, amount: a3, cut: a3, memo: e2.memo || '' });
        });
        payRows.sort(function (a, b) { return b.date.localeCompare(a.date) || b.amount - a.amount; });
        payRows = payRows.slice(0, 8);
        formHtml = '<form class="ch-payout-form" data-payout-form="' + escapeHtml(r.id) + '">'
          + '<div class="ch-pf-grid">'
          + '<label class="ch-pf-field"><span>입금일</span><input type="date" name="date" value="' + dDate + '" required></label>'
          + '<label class="ch-pf-field"><span class="field-head"><span>출금 금액 <em class="ch-pf-em">채널에서 차감</em></span><button type="button" class="calc-btn" data-calc-btn aria-label="출금 금액 계산기">계산</button></span><span class="money-field"><input type="text" name="amount" inputmode="numeric" autocomplete="off" value="' + dAmt + '" placeholder="예: 31,424" required><span class="money-unit" aria-hidden="true">원</span></span></label>'
          + '<label class="ch-pf-field full"><span class="field-head"><span>실제 입금 금액 <em class="ch-pf-em">통장·생활 가계부</em></span><button type="button" class="calc-btn" data-calc-btn aria-label="실제 입금 금액 계산기">계산</button></span><span class="money-field"><input type="text" name="net" inputmode="numeric" autocomplete="off" value="' + dNet + '" placeholder="비우면 출금 금액과 같음"><span class="money-unit" aria-hidden="true">원</span></span></label>'
          + '</div>'
          + '<div class="ch-pf-quick">'
          + '<button type="button" class="ch-pf-chip" data-net-fill="same">출금액 그대로</button>'
          + '<button type="button" class="ch-pf-chip" data-net-fill="2.2">2.2% 공제</button>'
          + '<button type="button" class="ch-pf-chip" data-net-fill="3.3">3.3% 공제</button>'
          + '<button type="button" class="ch-pf-chip" data-net-fill="8.8">8.8% 공제</button>'
          + '<span class="ch-pf-diff" data-net-diff aria-live="polite"></span>'
          + '</div>'
          + '<label class="ch-pf-field full"><span>메모 (선택)</span><input type="text" name="memo" maxlength="80" value="' + escapeHtml(dMemo) + '" placeholder="예: 파이업 12월 1차 출금"></label>'
          + '<p class="ch-pf-note"><b>출금 금액</b>은 이 부업의 미수령 잔액에서 빼고(남은 미수령 ' + won(left) + '), <b>실제 입금 금액</b>은 실제 입금 내역과 생활 가계부 통장에 더합니다. 원천징수·수수료로 통장에 덜 들어왔으면 그 금액을 적어 주세요.</p>'
          + '<div class="ch-pf-actions"><button type="button" class="ghost-btn" data-payout-cancel="1">취소</button><button type="submit" class="btn-primary">저장</button></div>'
          + '</form>'
          + (payRows.length ? '<ul class="ch-pay-list">' + payRows.map(function (p2) {
            return '<li class="ch-pay-item' + (p2.kind === 'entry' ? ' is-entry' : '') + '"><span class="ch-pay-date">' + p2.date.slice(5).replace('-', '.') + '</span>'
              + '<b>' + won(p2.amount) + '</b>'
              + (p2.cut > p2.amount ? '<small class="ch-pay-cut">출금 ' + won(p2.cut) + '</small>' : '')
              + (p2.memo ? '<small>' + escapeHtml(p2.memo) + '</small>' : '')
              + (p2.kind === 'entry'
                ? '<span class="ch-pay-tag">건별 입금완료</span>'
                : '<button type="button" class="ch-pay-del" data-del-payout="' + escapeHtml(p2.id) + '" aria-label="입금 기록 삭제">×</button>')
              + '</li>';
          }).join('') + '</ul>' : '');
      }
      return '<li class="ch-row' + (open ? ' is-open' : '') + (r.carryOnly ? ' is-carry' : '') + '">'
        + '<div class="ch-top">'
        + '<span class="ch-name"><i class="ch-dot" style="background:' + keyColor(r.id) + '"></i>' + escapeHtml(keyLabel(r.id)) + '</span>'
        + '<span class="ch-amt">' + won(r.sum) + '</span>'
        + '<button type="button" class="ch-plus' + (open ? ' is-open' : '') + '" data-payout="' + escapeHtml(r.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-label="' + escapeHtml(keyLabel(r.id)) + ' 입금 처리">' + (open ? '×' : '+') + '</button>'
        + '</div>'
        /* 둘째 줄: (미수령 · 이번 달 비중 · 건수) — 390px 폭에서도 잘리지 않게 이름·금액과 분리합니다. */
        + '<div class="ch-meta">' + metaText + '</div>'
        + (r.sum > 0 ? '<div class="ch-bar"><i style="width:' + Math.max(2, pct).toFixed(1) + '%;background:' + keyColor(r.id) + '"></i></div>' : '')
        + formHtml
        + '</li>';
    }).join('');

    var giftSum = giftActive(monthEntries(mk)).reduce(function (a, e) { return a + amountOf(e); }, 0);
    var cg = $('channelGiftNote');
    if (cg) {
      cg.hidden = giftSum <= 0;
      cg.textContent = giftSum > 0 ? '제품협찬(현물) ' + won(giftSum) + '은 수입 비중 계산에서 제외했습니다.' : '';
    }

    renderPayoutLog(mk);
  }

  /* ── 실제 입금 내역 ───────────────────────────────────
   * 채널별 ‘입금 처리’(payouts)와 입금완료로 적은 수입 기록을 날짜순으로 모아 보여 줍니다.
   * + 버튼을 하나하나 열지 않아도 지금까지 받은 돈을 한눈에 확인하고, 잘못 적은 입금 기록은 지울 수 있습니다. */
  function payoutLogRows(mk) {
    var rows = [];
    state.payouts.forEach(function (p) {
      if (!validDate(p.date)) return;
      if (payoutLogScope === 'month' && String(p.date).slice(0, 7) !== mk) return;
      var cut = payoutCut(p);
      if (!(cut > 0)) return;
      rows.push({
        kind: 'payout', id: p.id, date: p.date, chKey: payoutKeyOf(p),
        label: keyLabel(payoutKeyOf(p)), amount: payoutNet(p), cut: cut, memo: p.memo || ''
      });
    });
    state.entries.forEach(function (e) {
      if (e.status !== 'paid' || isGift(e) || e.refunded) return;
      var d = validDate(e.paidDate) ? e.paidDate : e.date;
      if (!validDate(d)) return;
      if (payoutLogScope === 'month' && String(d).slice(0, 7) !== mk) return;
      var amt = Math.round(entryPaidOf(e));
      if (!(amt > 0)) return;
      rows.push({
        kind: 'entry', id: e.id, date: d, chKey: chKeyOf(e),
        label: chLabelOf(e), amount: amt, cut: amt, memo: e.memo || ''
      });
    });
    rows.sort(function (a, b) {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.amount - a.amount;
    });
    return rows;
  }

  function renderPayoutLog(mk) {
    var host = $('payoutLog');
    if (!host) return;
    var rows = payoutLogRows(mk);
    var total = rows.reduce(function (a, r) { return a + r.amount; }, 0);
    var sumEl = $('payoutLogSum');
    if (sumEl) sumEl.textContent = rows.length ? rows.length + '건 · ' + won(total) : '0건';
    var tabs = document.querySelectorAll('#payoutScopeTabs button');
    Array.prototype.forEach.call(tabs, function (b) {
      var on = b.getAttribute('data-payout-scope') === payoutLogScope;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var noteEl = $('payoutLogNote');
    if (noteEl) {
      noteEl.textContent = payoutLogScope === 'month'
        ? '이번 달(' + mk + ')에 통장으로 들어온 날짜·금액만 모았습니다. 큰 금액은 실제 입금 금액이고, 출금 금액과 다르면 옆에 함께 적었습니다. ‘수정’으로 금액을 고치거나 ‘삭제’로 지우면 생활 가계부 달력에서도 그 금액이 빠집니다.'
        : '지금까지 입금 처리한 내역 전체입니다. 큰 금액은 실제 입금 금액이고, 출금 금액과 다르면 옆에 함께 적었습니다. ‘수정’으로 금액을 고치거나 ‘삭제’로 지우면 생활 가계부 달력에서도 그 금액이 빠집니다.';
    }
    var emptyEl = $('payoutLogEmpty');
    if (emptyEl) emptyEl.hidden = rows.length > 0;
    var thisYear = String(today().getFullYear());
    host.innerHTML = rows.map(function (r) {
      var d = String(r.date).slice(0, 4) === thisYear ? r.date.slice(5).replace('-', '.') : r.date.slice(2).replace(/-/g, '.');
      var p = r.kind === 'payout' ? state.payouts.filter(function (x) { return x.id === r.id; })[0] : null;
      var editing = !!p && payoutEditId === r.id;
      var editHtml = '';
      if (editing) {
        editHtml = '<form class="plog-form" data-payout-edit="' + escapeHtml(r.id) + '">'
          + '<div class="ch-pf-grid">'
          + '<label class="ch-pf-field"><span>입금일</span><input type="date" name="date" value="' + p.date + '" required></label>'
          + '<label class="ch-pf-field"><span>출금 금액 <em class="ch-pf-em">채널 차감</em></span><span class="money-field"><input type="text" name="amount" inputmode="numeric" autocomplete="off" value="' + formatAmount(payoutCut(p)) + '" required><span class="money-unit" aria-hidden="true">원</span></span></label>'
          + '<label class="ch-pf-field full"><span>실제 입금 금액 <em class="ch-pf-em">통장·생활 가계부</em></span><span class="money-field"><input type="text" name="net" inputmode="numeric" autocomplete="off" value="' + formatAmount(payoutNet(p)) + '" placeholder="비우면 출금 금액과 같음"><span class="money-unit" aria-hidden="true">원</span></span></label>'
          + '</div>'
          + '<div class="ch-pf-quick">'
          + '<button type="button" class="ch-pf-chip" data-net-fill="same">출금액 그대로</button>'
          + '<button type="button" class="ch-pf-chip" data-net-fill="2.2">2.2% 공제</button>'
          + '<button type="button" class="ch-pf-chip" data-net-fill="3.3">3.3% 공제</button>'
          + '<button type="button" class="ch-pf-chip" data-net-fill="8.8">8.8% 공제</button>'
          + '<span class="ch-pf-diff" data-net-diff aria-live="polite"></span>'
          + '</div>'
          + '<label class="ch-pf-field full"><span>메모 (선택)</span><input type="text" name="memo" maxlength="80" value="' + escapeHtml(p.memo || '') + '"></label>'
          + '<div class="ch-pf-actions"><button type="button" class="ghost-btn" data-edit-cancel="1">취소</button><button type="submit" class="btn-primary">저장</button></div>'
          + '</form>';
      }
      return '<li class="plog-item' + (r.kind === 'entry' ? ' is-entry' : '') + (editing ? ' is-editing' : '') + '">'
        + '<div class="plog-top">'
        + '<span class="plog-date">' + escapeHtml(d) + '</span>'
        + '<span class="plog-ch"><i class="ch-dot" style="background:' + (r.chKey ? keyColor(r.chKey) : '#A39A8E') + '"></i>' + escapeHtml(r.label) + '</span>'
        + '<b class="plog-amt">' + won(r.amount) + '</b>'
        + '</div>'
        + (r.cut > r.amount ? '<p class="plog-cut">출금 ' + won(r.cut) + ' · 원천징수·수수료 ' + won(r.cut - r.amount) + '</p>' : '')
        + '<div class="plog-foot">'
        + '<span class="plog-tag' + (r.kind === 'entry' ? ' is-entry' : '') + '">' + (r.kind === 'entry' ? '입금완료 기록' : '입금 처리') + '</span>'
        + (r.memo ? '<small class="plog-memo">' + escapeHtml(r.memo) + '</small>' : '')
        + (r.kind === 'payout'
          ? '<button type="button" class="plog-edit" data-edit-payout="' + escapeHtml(r.id) + '" aria-label="이 입금 기록 수정">' + (editing ? '닫기' : '수정') + '</button>'
            + '<button type="button" class="plog-del" data-del-payout="' + escapeHtml(r.id) + '" aria-label="이 입금 기록 삭제">삭제</button>'
          : '<span class="plog-hint">수입 기록에서 관리</span>')
        + '</div>'
        + editHtml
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
    var st = state.ui.status;
    var list = monthEntries(mk).filter(function (e) {
      if (st === 'refunded') {
        if (!e.refunded) return false;
      } else if (st !== 'all') {
        if (e.refunded || e.status !== st) return false;
      }
      if (state.ui.channel !== 'all' && chKeyOf(e) !== state.ui.channel) return false;
      if (q) {
        var hay = (e.memo + ' ' + chLabelOf(e) + ' ' + e.amount).toLowerCase();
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
    var keys = [];
    var seen = {};
    monthEntries(mk).forEach(function (e) {
      var k = chKeyOf(e);
      if (!seen[k]) { seen[k] = true; keys.push(k); }
    });
    if (state.ui.channel !== 'all' && keys.indexOf(state.ui.channel) < 0) state.ui.channel = 'all';
    var host = $('channelFilter');
    var html = '<button type="button" data-ch="all" class="' + (state.ui.channel === 'all' ? 'is-active' : '') + '">수입원 전체</button>';
    keys.forEach(function (key) {
      html += '<button type="button" data-ch="' + escapeHtml(key) + '" class="' + (state.ui.channel === key ? 'is-active' : '') + '">' + escapeHtml(keyLabel(key)) + '</button>';
    });
    host.innerHTML = html;
  }

  /* 입금완료 건의 실제 입금액 — 세후 계산액과 다르면 차액까지 보여 줍니다. */
  function paidLineHtml(e) {
    if (e.status !== 'paid') return '';
    var paid = Math.round(Number(e.paidAmount) || 0);
    if (paid <= 0) return '';
    var expect = netOf(e);
    var diff = paid - expect;
    var diffHtml = '';
    if (diff !== 0) {
      diffHtml = ' <span class="' + (diff < 0 ? 'is-down' : 'is-up') + '">(차액 ' + (diff > 0 ? '+' : '-') + won(Math.abs(diff)) + ')</span>';
    }
    return '<p class="entry-paid-amt">실입금 ' + won(paid) + diffHtml + '</p>';
  }

  function entryRow(e) {
    var st = STATUS[e.status];
    var amt = amountOf(e);
    var basisNote, inputNote = '';
    if (isGift(e)) {
      basisNote = '제품 가치';
    } else {
      basisNote = state.ui.basis === 'net' ? '실수령' : '세전';
      if (state.ui.basis === 'gross' && e.tax === 'net') inputNote = ' · 실수령 ' + won(e.amount) + ' 입력';
      else if (state.ui.basis === 'net' && e.tax === 'gross') inputNote = ' · 세전 ' + won(e.amount) + ' 입력';
    }
    return '<li class="entry-item' + (e.refunded ? ' is-refunded' : '') + '" data-id="' + escapeHtml(e.id) + '">'
      + '<div class="entry-main">'
      + '<div class="entry-left">'
      + '<div class="entry-top">'
      + '<span class="entry-date">' + e.date + '</span>'
      + (e.refunded
        ? '<span class="pill refunded">환불</span>'
        : '<span class="pill ' + st.cls + '">' + st.label + '</span>')
      + (e.ex ? '<span class="pill" style="background:var(--card-3);color:var(--muted)">예시</span>' : '')
      + (isGift(e) ? '<span class="pill gift">현물</span>' : '')
      + (e.paidDate ? '<span class="pill paid-date" title="실제 통장 입금일 ' + e.paidDate + '">입금 ' + e.paidDate.slice(5).replace('-', '/') + '</span>' : '')
      + '</div>'
      + '<div class="entry-ch">' + escapeHtml(chLabelOf(e)) + '</div>'
      + (e.status === 'paid' && !e.paidDate ? '<p class="entry-paid">입금일 미입력 · 발생일 기준</p>' : '')
      + paidLineHtml(e)
      + (e.memo ? '<p class="entry-memo">' + escapeHtml(e.memo) + '</p>' : '')
      + '</div>'
      + '<div class="entry-right">'
      + '<div class="entry-amt mono">' + won(amt) + '</div>'
      + '<span class="rate-badge' + (rateOf(e) ? '' : ' is-zero') + '">' + rateText(e) + '</span>'
      + '<span class="entry-basis">' + basisNote + inputNote + (e.refunded ? ' · 합계 제외' : '') + '</span>'
      + '<div class="entry-actions">'
      + '<button type="button" class="mini-btn" data-edit="' + escapeHtml(e.id) + '">수정</button>'
      + '<button type="button" class="mini-btn" data-dup="' + escapeHtml(e.id) + '">복제</button>'
      + '<button type="button" class="mini-btn ' + (e.refunded ? 'undo' : 'refund') + '" data-refund="' + escapeHtml(e.id) + '">' + (e.refunded ? '환불 취소' : '환불') + '</button>'
      + '<button type="button" class="mini-btn del" data-del="' + escapeHtml(e.id) + '">' + (deleteArmId === e.id ? '정말 삭제' : '삭제') + '</button>'
      + '</div>'
      + '</div>'
      + '</div>'
      + '</li>';
  }

  function editRow(e) {
    var chOptions = allChannels().map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === e.ch ? ' selected' : '') + '>' + escapeHtml(c.label) + (c.archived ? ' (중단)' : '') + '</option>';
    }).join('');
    var stOptions = Object.keys(STATUS).map(function (k) {
      return '<option value="' + k + '"' + (k === e.status ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
    }).join('');
    return '<li class="entry-item" data-id="' + escapeHtml(e.id) + '">'
      + '<form class="edit-form" data-edit-form="' + escapeHtml(e.id) + '">'
      + '<label class="field"><span>날짜</span><input type="date" name="date" value="' + e.date + '" required></label>'
      + '<label class="field"><span>수입원</span><select name="ch">' + chOptions + '</select></label>'
      + '<label class="field full" data-ch-name-wrap' + (e.ch === 'etc' ? '' : ' hidden') + '><span>수입원 이름 (기타)</span><input type="text" name="chName" maxlength="20" value="' + escapeHtml(e.chName || '') + '" placeholder="예: 리틀리, 작가와"></label>'
      + '<div class="full basis-mini kind-mini" role="group" aria-label="수익 형태">'
      + '<span class="basis-mini-label">수익 형태</span>'
      + kindChipsHtml('data-ekind', kindOf(e))
      + '<input type="hidden" name="kind" value="' + kindOf(e) + '">'
      + '</div>'
      + '<label class="field"><span class="field-head"><span>금액</span><button type="button" class="calc-btn" data-calc-btn aria-label="금액 계산기">계산</button></span><span class="money-field"><input type="text" name="amount" inputmode="numeric" autocomplete="off" value="' + formatAmount(e.amount) + '" required><span class="money-unit" aria-hidden="true">원</span></span></label>'
      + '<label class="field"><span>금액 기준</span><select name="tax">'
      + '<option value="gross"' + (e.tax === 'gross' ? ' selected' : '') + '>세전</option>'
      + '<option value="net"' + (e.tax === 'net' ? ' selected' : '') + '>실수령(세후)</option></select></label>'
      + '<div class="full basis-mini rate-mini" role="group" aria-label="원천징수 세율">'
      + '<span class="basis-mini-label">세율</span>'
      + rateChipsHtml('data-er-rate', kindOf(e) === 'gift' ? 0 : rateOf(e), kindOf(e) === 'gift')
      + '<input type="hidden" name="rate" value="' + (kindOf(e) === 'gift' ? 0 : rateOf(e)) + '">'
      + '</div>'
      + '<p class="full rate-guide">예) 2027년 1월 1일 이후 지급분 인적용역 2.2% 기본(소득세 2%+지방소득세 0.2%, 법률 제22151호) · 2026년 지급분·의료보건·보험모집인·방문판매·음료배달 예외 업종은 3.3% · 애드포스트(연 12.5만 원 초과 시) 8.8% · 크몽·체험단 0%</p>'
      + '<label class="field"><span>정산 상태</span><select name="status">' + stOptions + '</select></label>'
      + '<label class="field"><span>실제 입금일 (선택)</span><input type="date" name="paidDate" value="' + (e.paidDate || '') + '"></label>'
      + '<label class="field"><span class="field-head"><span>실제 입금액 (선택)</span><button type="button" class="calc-btn" data-calc-btn aria-label="실제 입금액 계산기">계산</button></span><span class="money-field"><input type="text" name="paidAmount" inputmode="numeric" autocomplete="off" value="' + (Number(e.paidAmount) > 0 ? formatAmount(e.paidAmount) : '') + '" placeholder="비우면 세후 계산액"><span class="money-unit" aria-hidden="true">원</span></span></label>'
      + '<div class="full carry-wrap" data-carry-wrap hidden><label class="carry-check"><input type="checkbox" name="carry" checked> <span data-carry-text></span></label></div>'
      + '<p class="full rate-guide">비워두면 발생일 기준입니다. 출금 신청·익월 15일 입금 건은 실제 통장 입금일을 적으면 생활 가계부 통장 잔고가 그날 기준으로 맞춰집니다.</p>'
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
    var refundCount = refundedOnly(all).length;
    var list = filteredEntries(mk);
    $('entryCount').textContent = all.length + '건' + (refundCount ? ' · 환불 ' + refundCount : '');
    $('exampleBanner').hidden = !hasExamples(mk);
    var strip = $('startOwnStrip');
    if (strip) strip.hidden = !hasExamples(mk);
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
    var list = cashActive(monthEntries(mk));
    var gross = list.reduce(function (a, e) { return a + grossOf(e); }, 0);
    var net = list.reduce(function (a, e) { return a + netOf(e); }, 0);
    $('taxGross').textContent = won(gross);
    $('taxWithheld').textContent = won(gross - net);
    $('taxNet').textContent = won(net);
    var rows = RATES.map(function (r) {
      var sub = list.filter(function (e) { return rateOf(e) === r; });
      if (!sub.length) return '';
      var g = sub.reduce(function (a, e) { return a + grossOf(e); }, 0);
      var n = sub.reduce(function (a, e) { return a + netOf(e); }, 0);
      return '<div class="tax-break-row">'
        + '<span class="tax-break-rate' + (r ? '' : ' is-zero') + '">' + (r ? String(r) + '%' : '비공제') + '</span>'
        + '<span class="tax-break-body">' + sub.length + '건 · 세전 ' + won(g) + '</span>'
        + '<span class="tax-break-cut mono">' + (g - n ? '−' + won(g - n) : '0원') + '</span>'
        + '</div>';
    }).join('');
    $('taxBreakdown').innerHTML = rows;
  }

  /* ── 렌더: 환불 분석 ──────────────────────────────── */
  function memoKey(e) {
    var m = String(e.memo || '').trim();
    return m || '메모 없음';
  }

  function rankBadge(i) {
    return '<span class="rank-badge' + (i < 3 ? ' top' : '') + '">' + (i + 1) + '</span>';
  }

  function rankEmpty(cols, msg) {
    return '<tr class="rank-none"><td colspan="' + cols + '">' + msg + '</td></tr>';
  }

  function scopeEntries() {
    return state.ui.refundScope === 'all' ? state.entries : monthEntries(state.ui.month);
  }

  function renderRefundAnalysis() {
    var scope = scopeEntries();
    var refunds = refundedOnly(scope);
    var total = scope.length;
    $('refundCount').textContent = refunds.length + '건';
    $('refundAmount').textContent = won(sumRefunded(scope));
    $('refundRate').textContent = total ? ((refunds.length / total) * 100).toFixed(1) + '%' : '0%';
    $('refundEmpty').hidden = refunds.length > 0;
    $('refundBody').hidden = refunds.length === 0;
    document.querySelectorAll('#refundScope button').forEach(function (b) {
      var on = b.getAttribute('data-scope') === state.ui.refundScope;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    if (!refunds.length) {
      $('refundProductRows').innerHTML = '';
      $('refundChannelRows').innerHTML = '';
      $('topProductRows').innerHTML = '';
      return;
    }

    // 1) 많이 환불된 품목 (메모 기준) — 건수 → 금액 순
    var prodMap = {};
    refunds.forEach(function (e) {
      var k = memoKey(e);
      if (!prodMap[k]) prodMap[k] = { memo: k, count: 0, sum: 0, ch: {} };
      prodMap[k].count += 1;
      prodMap[k].sum += amountOf(e);
      var ck = chKeyOf(e);
      prodMap[k].ch[ck] = (prodMap[k].ch[ck] || 0) + 1;
    });
    var prodRows = Object.keys(prodMap).map(function (k) { return prodMap[k]; })
      .sort(function (a, b) { return b.count - a.count || b.sum - a.sum; })
      .slice(0, 5);
    $('refundProductRows').innerHTML = prodRows.map(function (r, i) {
      var chs = Object.keys(r.ch).sort(function (a, b) { return r.ch[b] - r.ch[a]; });
      var chText = keyLabel(chs[0]) + (chs.length > 1 ? ' 외 ' + (chs.length - 1) : '');
      // 좁은 화면에서는 '환불 건수·채널' 열을 숨기고 이름 아래 한 줄로 접어 보여 줍니다(rk-fold).
      return '<tr>'
        + '<td class="rk-rank">' + rankBadge(i) + '</td>'
        + '<td class="rk-name"><span class="rank-memo" title="' + escapeHtml(r.memo) + '">' + escapeHtml(r.memo) + '</span>'
        + '<span class="rank-sub"><i class="ch-dot" style="background:' + keyColor(chs[0]) + '"></i>환불 ' + r.count + '건 · ' + escapeHtml(chText) + '</span></td>'
        + '<td class="num rk-count rk-fold">' + r.count + '건</td>'
        + '<td class="num rk-money">' + won(r.sum) + '</td>'
        + '<td class="rk-chan rk-fold">' + escapeHtml(chText) + '</td>'
        + '</tr>';
    }).join('');

    // 2) 채널별 환불률
    var chMap = {};
    scope.forEach(function (e) {
      var k = chKeyOf(e);
      if (!chMap[k]) chMap[k] = { id: k, total: 0, ref: 0 };
      chMap[k].total += 1;
      if (e.refunded) chMap[k].ref += 1;
    });
    var chRows = Object.keys(chMap).map(function (k) { return chMap[k]; })
      .filter(function (r) { return r.total > 0; })
      .sort(function (a, b) { return (b.ref / b.total) - (a.ref / a.total) || b.ref - a.ref; })
      .slice(0, 6);
    $('refundChannelRows').innerHTML = chRows.map(function (r) {
      var rate = (r.ref / r.total) * 100;
      return '<tr>'
        + '<td class="rk-name"><span class="ch-name"><i class="ch-dot" style="background:' + keyColor(r.id) + '"></i>' + escapeHtml(keyLabel(r.id)) + '</span>'
        + '<span class="rank-sub">전체 ' + r.total + '건</span></td>'
        + '<td class="num rk-count">' + r.ref + '건</td>'
        + '<td class="num rk-total rk-fold">' + r.total + '건</td>'
        + '<td class="num rk-rate"><b class="' + (rate >= 50 ? 'rate-high' : '') + '">' + rate.toFixed(0) + '%</b></td>'
        + '</tr>';
    }).join('');

    // 3) 가장 많이 팔린 효자 품목 (환불 제외)
    var act = activeOnly(scope);
    var actTotal = act.reduce(function (a, e) { return a + amountOf(e); }, 0);
    var sellMap = {};
    act.forEach(function (e) {
      var k = memoKey(e);
      if (!sellMap[k]) sellMap[k] = { memo: k, count: 0, sum: 0 };
      sellMap[k].count += 1;
      sellMap[k].sum += amountOf(e);
    });
    var sellRows = Object.keys(sellMap).map(function (k) { return sellMap[k]; })
      .sort(function (a, b) { return b.count - a.count || b.sum - a.sum; })
      .slice(0, 5);
    $('topProductRows').innerHTML = sellRows.length ? sellRows.map(function (r, i) {
      var share = actTotal ? (r.sum / actTotal) * 100 : 0;
      return '<tr>'
        + '<td class="rk-rank">' + rankBadge(i) + '</td>'
        + '<td class="rk-name"><span class="rank-memo" title="' + escapeHtml(r.memo) + '">' + escapeHtml(r.memo) + '</span>'
        + '<span class="rank-sub">판매 ' + r.count + '건</span></td>'
        + '<td class="num rk-count rk-fold">' + r.count + '건</td>'
        + '<td class="num rk-money">' + won(r.sum) + '</td>'
        + '<td class="num rk-share">' + share.toFixed(1) + '%</td>'
        + '</tr>';
    }).join('') : rankEmpty(5, '환불을 제외한 유효한 내역이 없습니다.');
  }

  /* ── 렌더: 연간 누적·세금 기준선 ─────────────────── */
  var TAX_LINES = [
    { label: '기타소득 300만원', limit: 3000000, note: '분리과세·종합과세 판단 참고선' },
    { label: '보수외 소득 2,000만원', limit: 20000000, note: '직장가입자 건강보험료 추가 부과 참고선' }
  ];

  function renderAnnual() {
    var y = state.ui.year;
    var list = yearEntries(y);
    var active = cashActive(list);
    var refunds = refundedOnly(list);
    var gross = sumGross(list);
    var giftSum = giftActive(list).reduce(function (a, e) { return a + amountOf(e); }, 0);
    $('annualYear').textContent = y + '년';
    $('annualTotal').textContent = won(sumNet(list));
    $('annualSub').textContent = '세전 ' + won(gross) + ' · 기록 ' + active.length + '건'
      + (giftSum ? ' · 제품협찬 ' + won(giftSum) + ' 별도' : '')
      + (refunds.length ? ' · 환불 ' + refunds.length + '건 제외' : '');

    $('annualGauges').innerHTML = TAX_LINES.map(function (line) {
      var pct = (gross / line.limit) * 100;
      var over = gross > line.limit;
      var remain = Math.abs(line.limit - gross);
      return '<div class="gauge">'
        + '<div class="gauge-head"><span><b>' + line.label + '</b> <em>' + line.note + '</em></span>'
        + '<span class="mono' + (over ? ' over' : '') + '">' + pct.toFixed(1) + '%</span></div>'
        + '<div class="gauge-track"><div class="gauge-fill' + (over ? ' over' : '') + '" style="width:' + Math.min(100, pct).toFixed(1) + '%"></div></div>'
        + '<p class="gauge-foot">' + (over
          ? '기준을 ' + won(remain) + ' 넘었습니다 · 세금·건보료 계산으로 확인하세요'
          : '기준까지 ' + won(remain) + ' 남았습니다') + '</p>'
        + '</div>';
    }).join('');

    var adpostGross = active.filter(function (e) { return e.ch === 'adpost'; })
      .reduce(function (a, e) { return a + grossOf(e); }, 0);
    var adEl = $('adpostAnnual');
    if (adEl) {
      adEl.hidden = adpostGross <= 0;
      adEl.innerHTML = '애드포스트 연 지급 합계 <b class="mono">' + won(adpostGross) + '</b> · '
        + (adpostGross > ADPOST_LIMIT
          ? '기준 125,000원을 ' + won(adpostGross - ADPOST_LIMIT) + ' 넘었습니다. 넘는 금액은 보통 8.8% 기타소득으로 원천징수됩니다.'
          : '기준 125,000원까지 ' + won(ADPOST_LIMIT - adpostGross) + ' 남았습니다. 넘으면 초과분부터 보통 8.8%가 적용됩니다.');
    }

    var agEl = $('annualGift');
    if (agEl) {
      agEl.hidden = giftSum <= 0;
      agEl.textContent = giftSum > 0
        ? '제품협찬(현물) 가치 ' + won(giftSum) + '은 세금 기준선 계산에서 뺐습니다. 받은 제품은 소득으로 잡히지 않습니다.'
        : '';
    }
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
    renderMyChannels();
    renderEntries(mk);
    var editAmount = document.querySelector('.edit-form input[name="amount"]');
    if (editAmount) attachMoneyFormat(editAmount);
    var editPaid = document.querySelector('.edit-form input[name="paidAmount"]');
    if (editPaid) attachMoneyFormat(editPaid);
    var payoutAmt = document.querySelector('.ch-payout-form input[name="amount"]');
    if (payoutAmt) attachMoneyFormat(payoutAmt);
    var payoutNetEl = document.querySelector('.ch-payout-form input[name="net"]');
    if (payoutNetEl) attachMoneyFormat(payoutNetEl);
    var payEditAmt = document.querySelector('.plog-form input[name="amount"]');
    if (payEditAmt) attachMoneyFormat(payEditAmt);
    var payEditNet = document.querySelector('.plog-form input[name="net"]');
    if (payEditNet) attachMoneyFormat(payEditNet);
    document.querySelectorAll('.ch-payout-form, .plog-form').forEach(paintNetDiff);
    var editForm = document.querySelector('.edit-form');
    if (editForm) {
      if (!editForm._carryBound) {
        editForm._carryBound = true;
        editForm.addEventListener('input', function () { syncEditCarry(editForm); });
        editForm.addEventListener('change', function () { syncEditCarry(editForm); });
        /* 세율·수익형태 칩은 문서 위임 핸들러가 처리하므로 한 박자 뒤에 계산합니다. */
        editForm.addEventListener('click', function () { setTimeout(function () { syncEditCarry(editForm); }, 0); });
      }
      syncEditCarry(editForm);
    }
    renderRefundAnalysis();
    renderAnnual();
    renderTax(mk);
    paintTabs();
    renderCalendar(mk);
    save();
  }

  /* ── 금액 계산기 (사칙연산 미니 계산기) ────────────────
     금액 칸 옆 ‘계산’ 버튼을 누르면 그 자리에서 계산해 반올림한 정수를 쉼표 포맷으로 채웁니다. */
  var calcTarget = null;
  var calcExpr = '0';

  function calcInit() {
    if ($('calcSheet')) return;
    document.body.insertAdjacentHTML('beforeend',
      '<div class="calc-sheet" id="calcSheet" hidden>'
      + '<div class="calc-panel" role="dialog" aria-modal="true" aria-label="금액 계산기">'
      + '<div class="calc-head"><b>금액 계산기</b><button type="button" class="calc-x" data-calc-act="close" aria-label="닫기">×</button></div>'
      + '<div class="calc-display" id="calcDisplay">0</div>'
      + '<div class="calc-keys">'
      + '<button type="button" class="ck fn" data-calc-act="clear">C</button>'
      + '<button type="button" class="ck fn" data-calc-act="back" aria-label="한 글자 지우기">←</button>'
      + '<button type="button" class="ck op" data-calc-key="÷">÷</button>'
      + '<button type="button" class="ck op" data-calc-key="×">×</button>'
      + '<button type="button" class="ck" data-calc-key="7">7</button>'
      + '<button type="button" class="ck" data-calc-key="8">8</button>'
      + '<button type="button" class="ck" data-calc-key="9">9</button>'
      + '<button type="button" class="ck op" data-calc-key="-">−</button>'
      + '<button type="button" class="ck" data-calc-key="4">4</button>'
      + '<button type="button" class="ck" data-calc-key="5">5</button>'
      + '<button type="button" class="ck" data-calc-key="6">6</button>'
      + '<button type="button" class="ck op" data-calc-key="+">+</button>'
      + '<button type="button" class="ck" data-calc-key="1">1</button>'
      + '<button type="button" class="ck" data-calc-key="2">2</button>'
      + '<button type="button" class="ck" data-calc-key="3">3</button>'
      + '<button type="button" class="ck op" data-calc-act="eq" aria-label="계산하기">=</button>'
      + '<button type="button" class="ck zero" data-calc-key="0">0</button>'
      + '<button type="button" class="ck apply" data-calc-act="apply">적용</button>'
      + '</div></div></div>');
  }

  function calcFmt(s) {
    return String(s).split(/([+×÷−-])/).map(function (p) {
      return /^\d+$/.test(p) ? Number(p).toLocaleString('ko-KR') : p;
    }).join('');
  }
  function calcRender() {
    var el = $('calcDisplay');
    if (el) el.textContent = calcFmt(calcExpr);
  }
  function calcValueOf(expr) {
    var s = String(expr).replace(/[^0-9+×÷-]/g, '');
    if (!s) return 0;
    var nums = s.split(/[+×÷-]/).map(function (n) { return Number(n) || 0; });
    var ops = s.match(/[+×÷-]/g) || [];
    var n2 = [nums[0]], o2 = [];
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i], v = nums[i + 1];
      if (op === '×' || op === '÷') {
        var last = n2.pop();
        n2.push(op === '×' ? last * v : (v ? last / v : 0));
      } else { n2.push(v); o2.push(op); }
    }
    var total = n2[0];
    for (var j = 0; j < o2.length; j++) total = o2[j] === '+' ? total + n2[j + 1] : total - n2[j + 1];
    return isFinite(total) ? total : 0;
  }
  function calcOpen(target) {
    if (!target) return;
    calcInit();
    calcTarget = target;
    var d = digitsOf(target.value).slice(0, 12);
    calcExpr = d ? String(Number(d)) : '0';
    calcRender();
    $('calcSheet').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function calcClose() {
    var el = $('calcSheet');
    if (el) el.hidden = true;
    calcTarget = null;
    document.body.style.overflow = '';
  }
  function calcKey(k) {
    var isOp = k === '+' || k === '-' || k === '×' || k === '÷';
    if (isOp) {
      if (calcExpr === '0' || calcExpr === '') calcExpr = '0' + k;
      else if (/[+×÷-]$/.test(calcExpr)) calcExpr = calcExpr.slice(0, -1) + k;
      else calcExpr += k;
    } else if (/^\d$/.test(k)) {
      if (calcExpr === '0') calcExpr = k;
      else if (calcExpr.replace(/[^0-9]/g, '').length < 12) calcExpr += k;
    }
    calcRender();
  }
  function calcAction(act) {
    if (act === 'close') { calcClose(); return; }
    if (act === 'clear') { calcExpr = '0'; calcRender(); return; }
    if (act === 'back') {
      calcExpr = calcExpr.slice(0, -1);
      if (!calcExpr) calcExpr = '0';
      calcRender();
      return;
    }
    if (act === 'eq') {
      calcExpr = String(Math.round(calcValueOf(calcExpr)));
      calcRender();
      return;
    }
    if (act === 'apply') {
      var val = Math.max(0, Math.round(calcValueOf(calcExpr)));
      if (calcTarget) {
        calcTarget.value = val ? val.toLocaleString('ko-KR') : '';
        try { calcTarget.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* 무시 */ }
      }
      calcClose();
      toast('계산한 ' + won(val) + '을 금액에 넣었습니다.');
    }
  }

  /* ── 폼 ───────────────────────────────────────────── */
  function fillChannelSelect() {
    var html = CHANNELS.map(function (c) {
      return '<option value="' + c.id + '">' + escapeHtml(c.label) + '</option>';
    }).join('');
    var mine = customChannels().filter(function (c) { return !c.archived; });
    if (mine.length) {
      html += '<optgroup label="내 부업">' + mine.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.label) + '</option>';
      }).join('') + '</optgroup>';
    }
    $('inChannel').innerHTML = html;
  }

  function renderMyChannels() {
    var host = $('myChannelList');
    if (!host) return;
    var mine = customChannels();
    host.innerHTML = mine.length ? mine.map(function (c) {
      if (c.archived) {
        return '<span class="my-ch-chip is-archived"><b>' + escapeHtml(c.label) + '</b><small>중단</small>'
          + '<button type="button" class="my-ch-restore" data-restore-ch="' + escapeHtml(c.id) + '" aria-label="' + escapeHtml(c.label) + ' 다시 쓰기">복구</button></span>';
      }
      return '<span class="my-ch-chip"><b>' + escapeHtml(c.label) + '</b><small>' + (c.rate ? String(c.rate) + '%' : '0%') + '</small>'
        + '<button type="button" class="my-ch-del" data-del-ch="' + escapeHtml(c.id) + '" aria-label="' + escapeHtml(c.label) + ' 삭제">×</button></span>';
    }).join('') : '<span class="my-ch-empty">아직 추가한 부업이 없습니다. ‘+ 부업 추가’로 파이업·애드센스·티스토리 등을 등록해 두세요.</span>';
  }

  function addCustomChannel(label, rate) {
    var name = String(label || '').trim().slice(0, 16);
    if (!name) { toast('부업 이름을 입력해 주세요.'); return null; }
    if (allChannels().some(function (c) { return c.label === name; })) {
      toast('이미 같은 이름의 수입원이 있습니다.');
      return null;
    }
    var ch = {
      id: 'c_' + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5),
      label: name,
      rate: normRate(rate),
      color: colorForName(name),
      custom: true,
      archived: false
    };
    state.customChannels.push(ch);
    rebuildChannelMap();
    /* 예전에 ‘기타(직접 입력)’으로 적어 둔 같은 이름의 내역은 새 부업으로 옮겨 줍니다. */
    var moved = 0;
    state.entries.forEach(function (e) {
      if (e.ch === 'etc' && String(e.chName || '').trim() === name) {
        e.ch = ch.id;
        e.chName = '';
        moved++;
      }
    });
    /* 입금 기록도 같은 부업으로 옮겨 (입금·남음)이 끊기지 않게 합니다. */
    state.payouts.forEach(function (p) {
      if (p.ch === 'etc' && String(p.chName || '').trim() === name) { p.ch = ch.id; p.chName = ''; }
    });
    return { ch: ch, moved: moved };
  }

  /* 기타(직접 입력)에 새 이름을 적어 저장한 순간에도 그 부업을 영구 목록에 등록합니다. */
  function ensureChannelForName(name, rate) {
    var label = String(name || '').trim().slice(0, 16);
    if (!label || label === '기타') return { ch: null, created: false, moved: 0 };
    var exist = allChannels().filter(function (c) { return c.label === label; })[0];
    if (exist) {
      /* 중단해 둔 부업을 다시 적으면 자동으로 되살립니다. */
      if (exist.custom && exist.archived) { exist.archived = false; fillChannelSelect(); }
      return { ch: exist, created: false, moved: 0 };
    }
    var res = addCustomChannel(label, rate);
    if (!res) return { ch: null, created: false, moved: 0 };
    fillChannelSelect();
    return { ch: res.ch, created: true, moved: res.moved };
  }

  function syncInputDate() {
    var mk = state.ui.month;
    var now = today();
    var dim = daysInMonth(mk);
    var day = Math.min(now.getDate(), dim);
    $('inDate').value = mk + '-' + pad2(day);
    syncAutoInputRate();
  }

  function syncAutoInputRate() {
    if (inputKind === 'gift' || inputRateManual) return;
    var d = $('inDate') ? $('inDate').value : '';
    setInputRate(channelRate($('inChannel').value, d));
  }

  function previewAmount() {
    var v = parseAmount($('inAmount').value);
    var el = $('amountPreview');
    if (!v || v < 0) { el.textContent = ''; return; }
    var r = inputRate / 100;
    if (inputTax === 'gross') {
      var net = Math.round(v * (1 - r));
      el.textContent = r
        ? '세전 ' + won(v) + ' · 실수령 ' + won(net) + ' (' + inputRate + '% ' + won(v - net) + ' 공제)'
        : '세전 ' + won(v) + ' · 실수령 동일 (비공제)';
    } else {
      var gross = r ? Math.round(v / (1 - r)) : v;
      el.textContent = r
        ? '실수령 ' + won(v) + ' · 세전 환산 ' + won(gross) + ' (' + inputRate + '% 역산)'
        : '실수령 ' + won(v) + ' · 세전 동일 (비공제)';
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

  function renderRateHint() {
    var hint = $('rateHint');
    if (!hint) return;
    var ch = $('inChannel').value;
    var msgs = [];
    if (inputKind === 'gift') {
      msgs.push('제품협찬(현물)은 현금 지급이 없어 세율 0%(비공제)로 기록합니다. 받은 제품 가치를 금액에 적으세요.');
    } else if (ch === 'adpost') {
      msgs.push('애드포스트는 연 지급 합계 125,000원까지 0%, 넘으면 초과분부터 8.8%(기타소득)로 원천징수됩니다.');
    } else if (ch === 'kmong') {
      msgs.push('크몽은 원천징수 없이 수수료·부가세만 떼고 지급되어 기본 0%입니다. 소득세는 5월 종합소득세 때 신고합니다.');
    } else if (ch === 'ctest' || ch === 'campaign') {
      msgs.push('체험단·물품협찬 캠페인은 현금 원천징수가 없는 경우가 많아 0%(비공제)로 두고, 받은 제품가·원고료를 그대로 기록합니다.');
    }
    if (inputKind !== 'gift' && inputRate === 8.8 && ch !== 'adpost') {
      msgs.push('8.8%는 기타소득(소득세 8% + 지방소득세 0.8%) 원천징수입니다.');
    }
    if (inputKind !== 'gift' && inputRate === 2.2) {
      msgs.push('2.2%는 2027년 1월 1일 이후 지급분 인적용역 사업소득 원천징수(소득세 2% + 지방소득세 0.2%, 법률 제22151호)입니다. 의료보건·보험모집인·방문판매·음료배달 예외 업종은 3.3%입니다.');
    }
    hint.hidden = msgs.length === 0;
    hint.textContent = msgs.join(' ');
  }

  function setInputRate(rate) {
    inputRate = normRate(rate);
    document.querySelectorAll('[data-inrate]').forEach(function (b) {
      var on = normRate(b.getAttribute('data-inrate')) === inputRate;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = inputKind === 'gift';
    });
    renderRateHint();
    previewAmount();
  }

  function setInputKind(kind) {
    inputKind = kind === 'gift' ? 'gift' : 'cash';
    document.querySelectorAll('[data-inkind]').forEach(function (b) {
      var on = b.getAttribute('data-inkind') === inputKind;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    inputRateManual = false;
    setInputRate(inputKind === 'gift' ? 0 : channelRate($('inChannel').value, $('inDate') ? $('inDate').value : ''));
    renderRateHint();
  }

  function setInputStatus(st) {
    inputStatus = st;
    document.querySelectorAll('[data-inst]').forEach(function (b) {
      var on = b.getAttribute('data-inst') === st;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ── 남은 차액 다음 달 이월 ─────────────────────────
   * 예: 확정 40,000원인데 실제 35,000원만 입금 → 이번 달은 실입금 35,000원만,
   * 남은 5,000원은 다음 달 1일 '[이월]' 확정 항목으로 자동 생성합니다. */
  function carryDateFor(dateStr, paidDate) {
    return nextMonthFirst(validDate(paidDate) ? paidDate : dateStr);
  }

  function carryLineText(diff, dateStr) {
    return '남은 차액 ' + won(diff) + '을 다음 달(' + dateStr + ')로 이월 · 확정 항목으로 자동 기록';
  }

  function syncAddCarry() {
    var wrap = $('inCarryWrap');
    if (!wrap) return;
    var amount = parseAmount($('inAmount').value);
    var paid = parseAmount($('inPaidAmount') ? $('inPaidAmount').value : '');
    var diff = netExpected(amount, inputTax, inputRate, inputKind) - paid;
    var on = inputStatus === 'paid' && paid > 0 && diff > 0;
    if (!on) {
      if (!wrap.hidden) { wrap.hidden = true; $('inCarry').checked = false; }
      return;
    }
    var dateStr = carryDateFor($('inDate').value, $('inPaidDate') ? $('inPaidDate').value : '');
    $('inCarryText').textContent = carryLineText(diff, dateStr);
    if (wrap.hidden) { wrap.hidden = false; $('inCarry').checked = true; }
  }

  function syncEditCarry(form) {
    if (!form) return;
    var wrap = form.querySelector('[data-carry-wrap]');
    if (!wrap) return;
    var box = wrap.querySelector('[name="carry"]');
    var label = wrap.querySelector('[data-carry-text]');
    var amount = parseAmount(form.elements.amount.value);
    var paid = parseAmount(form.elements.paidAmount ? form.elements.paidAmount.value : '');
    var kind = form.elements.kind && form.elements.kind.value === 'gift' ? 'gift' : 'cash';
    var rate = normRate(form.elements.rate ? form.elements.rate.value : 0);
    var tax = form.elements.tax.value === 'net' ? 'net' : 'gross';
    var diff = netExpected(amount, tax, rate, kind) - paid;
    var st = form.elements.status ? form.elements.status.value : 'confirmed';
    var on = st === 'paid' && paid > 0 && diff > 0;
    if (!on) {
      if (!wrap.hidden) { wrap.hidden = true; box.checked = false; }
      return;
    }
    label.textContent = carryLineText(diff, carryDateFor(form.elements.date.value, form.elements.paidDate ? form.elements.paidDate.value : ''));
    if (wrap.hidden) { wrap.hidden = false; box.checked = true; }
  }

  function pushCarryEntry(src, diff) {
    var date = carryDateFor(src.date, src.paidDate);
    var memo = '[이월]' + (src.memo ? ' ' + src.memo : '');
    var carry = {
      id: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: date,
      ch: src.ch,
      chName: src.chName || '',
      amount: Math.round(diff),
      tax: 'net',
      taxRate: isGift(src) ? 0 : rateOf(src),
      kind: kindOf(src),
      status: 'confirmed',
      paidDate: '',
      paidAmount: 0,
      carryDone: false,
      carryFrom: src.id,
      memo: memo.slice(0, 80),
      created: Date.now(),
      ex: false,
      refunded: false
    };
    state.entries.push(carry);
    return carry;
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
    var rows = [['날짜', '실제입금일', '실입금액', '수입원', '금액', '금액기준', '세율', '수익형태', '정산상태', '메모', '환불']];
    monthEntries(mk).slice().sort(function (a, b) { return a.date.localeCompare(b.date); }).forEach(function (e) {
      rows.push([e.date, e.paidDate || '', Number(e.paidAmount) > 0 ? e.paidAmount : '', chLabelOf(e), e.amount, e.tax === 'net' ? '세후' : '세전', rateOf(e) + '%', isGift(e) ? '제품협찬' : '현금', STATUS[e.status].label, e.memo || '', e.refunded ? '환불' : '']);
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
      customChannels: customChannels().map(function (c) { return { id: c.id, label: c.label, rate: c.rate, color: c.color, archived: !!c.archived }; }),
      payouts: state.payouts.map(function (p) { return { id: p.id, ch: p.ch, chName: p.chName || '', date: p.date, amount: p.amount, net: payoutNet(p), memo: p.memo || '', created: p.created || 0 }; }),
      entries: state.entries.map(function (e) {
        return { id: e.id, date: e.date, paidDate: e.paidDate || '', paidAmount: Number(e.paidAmount) || 0, carryDone: !!e.carryDone, ch: e.ch, chName: e.chName || '', amount: e.amount, tax: e.tax, taxRate: rateOf(e), kind: kindOf(e), status: e.status, memo: e.memo, created: e.created, ex: e.ex, refunded: !!e.refunded };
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
    if (CH_BY_ID[s]) return { ch: s, chName: '' };
    var list = allChannels();
    for (var i = 0; i < list.length; i++) {
      if (list[i].label === s) return { ch: list[i].id, chName: '' };
    }
    return { ch: 'etc', chName: s.slice(0, 20) };
  }

  function importCsv(text) {
    var rows = parseCsv(text);
    if (!rows.length) return 0;
    var head = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {
      date: head.indexOf('날짜'),
      paidDate: head.indexOf('실제입금일'),
      paidAmount: head.indexOf('실입금액'),
      ch: head.indexOf('수입원'),
      amount: head.indexOf('금액'),
      tax: head.indexOf('금액기준'),
      rate: head.indexOf('세율'),
      kind: head.indexOf('수익형태'),
      status: head.indexOf('정산상태'),
      memo: head.indexOf('메모'),
      refund: head.indexOf('환불')
    };
    if (idx.date < 0 || idx.amount < 0) {
      // 헤더가 없는 파일도 받아 준다: 날짜, 수입원, 금액, 메모 순
      idx = { date: 0, paidDate: -1, paidAmount: -1, ch: 1, amount: 2, tax: -1, rate: -1, kind: -1, status: -1, memo: 3 };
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
      var parsedCh = idx.ch >= 0 ? channelFromLabel(r[idx.ch]) : { ch: 'etc', chName: '' };
      var rate = DEFAULT_RATE;
      if (idx.rate >= 0) {
        var rateCell = String(r[idx.rate] == null ? '' : r[idx.rate]).replace(/[^0-9.]/g, '');
        if (rateCell !== '') rate = normRate(rateCell);
      }
      var kind = idx.kind >= 0 && String(r[idx.kind] || '').trim() === '제품협찬' ? 'gift' : 'cash';
      if (kind === 'gift') rate = 0;
      state.entries.push({
        id: id,
        date: date,
        ch: parsedCh.ch,
        chName: parsedCh.chName,
        amount: Math.round(amount),
        tax: idx.tax >= 0 && String(r[idx.tax]).trim() === '세후' ? 'net' : 'gross',
        taxRate: rate,
        kind: kind,
        status: idx.status >= 0 ? statusFromLabel(r[idx.status]) : 'confirmed',
        paidDate: idx.paidDate >= 0 && validDate(String(r[idx.paidDate] || '').trim()) ? String(r[idx.paidDate]).trim() : '',
        paidAmount: idx.paidAmount >= 0 ? Math.max(0, Math.round(Number(String(r[idx.paidAmount] || '').replace(/[^0-9]/g, '')) || 0)) : 0,
        memo: idx.memo >= 0 ? String(r[idx.memo] || '').slice(0, 80) : '',
        created: Date.now(),
        ex: false,
        refunded: idx.refund >= 0 && String(r[idx.refund]).trim() === '환불'
      });
      added++;
    });
    return added;
  }

  function importJson(text) {
    var data = JSON.parse(String(text || '').replace(/^\uFEFF+/, ''));
    var added = 0, goalsAdded = 0;
    if (data && data.goals && typeof data.goals === 'object') {
      Object.keys(data.goals).forEach(function (k) {
        var v = Number(data.goals[k]);
        if (validMonth(k) && v > 0) { state.goals[k] = Math.round(v); goalsAdded++; }
      });
    }
    var customAdded = 0;
    if (data && Array.isArray(data.customChannels)) {
      data.customChannels.forEach(function (c) {
        if (!c) return;
        var label = String(c.label || '').trim().slice(0, 16);
        if (!label) return;
        var dup = allChannels().some(function (x) { return x.label === label; });
        if (dup) return;
        state.customChannels.push({
          id: String(c.id || ('c_' + Math.random().toString(36).slice(2, 8))),
          label: label,
          rate: normRate(c.rate),
          color: String(c.color || colorForName(label)),
          custom: true,
          archived: !!c.archived
        });
        customAdded++;
      });
      rebuildChannelMap();
      fillChannelSelect();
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
      var parsed = CH_BY_ID[e.ch] ? { ch: e.ch, chName: String(e.chName || '').slice(0, 20) } : channelFromLabel(e.ch || '');
      state.entries.push({
        id: id,
        date: e.date,
        ch: parsed.ch,
        chName: parsed.ch === 'etc' ? (String(e.chName || '').slice(0, 20) || parsed.chName) : '',
        amount: Math.round(amount),
        tax: e.tax === 'net' ? 'net' : 'gross',
        taxRate: normRate(e.taxRate),
        kind: e.kind === 'gift' ? 'gift' : 'cash',
        status: STATUS[e.status] ? e.status : 'confirmed',
        paidDate: validDate(e.paidDate) ? e.paidDate : '',
        paidAmount: Math.max(0, Math.round(Number(e.paidAmount) || 0)),
        carryDone: !!e.carryDone,
        memo: String(e.memo || '').slice(0, 80),
        created: Number(e.created) || Date.now(),
        ex: !!e.ex,
        refunded: !!e.refunded
      });
      added++;
    });
    var payoutsAdded = 0;
    if (Array.isArray(data.payouts)) {
      var haveP = {};
      state.payouts.forEach(function (p) { haveP[p.id] = true; });
      data.payouts.forEach(function (p) {
        if (!p || !validDate(p.date)) return;
        var amt = Math.round(Number(p.amount) || 0);
        if (!isFinite(amt) || amt <= 0) return;
        var pid = String(p.id || ('p_' + Math.random().toString(36).slice(2, 10)));
        if (haveP[pid]) return;
        haveP[pid] = true;
        var pch = CH_BY_ID[p.ch] ? p.ch : 'etc';
        state.payouts.push({
          id: pid,
          ch: pch,
          chName: pch === 'etc' ? String(p.chName || '').slice(0, 20) : '',
          date: p.date,
          amount: amt,
          net: Math.max(0, Math.round(Number(p.net) || 0)),
          memo: String(p.memo || '').slice(0, 80),
          created: Number(p.created) || Date.now()
        });
        payoutsAdded++;
      });
    }
    return { added: added, goals: goalsAdded, payouts: payoutsAdded };
  }

  function handleImport(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      try {
        var result;
        if (/\.json$/i.test(file.name || '') || /^\s*[{[]/.test(text.replace(/^\uFEFF+/, ''))) {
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
    bindTabsAndCalendar();
    $('prevMonth').addEventListener('click', function () {
      state.ui.month = addMonths(state.ui.month, -1);
      state.ui.year = Number(state.ui.month.slice(0, 4));
      state.ui.channel = 'all';
      calDay = '';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
    });
    $('nextMonth').addEventListener('click', function () {
      state.ui.month = addMonths(state.ui.month, 1);
      state.ui.year = Number(state.ui.month.slice(0, 4));
      state.ui.channel = 'all';
      calDay = '';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
    });
    $('thisMonth').addEventListener('click', function () {
      state.ui.month = monthKey(today());
      state.ui.year = Number(state.ui.month.slice(0, 4));
      state.ui.channel = 'all';
      calDay = '';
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
        $('goalInput').value = formatAmount(state.goals[state.ui.month] || goalFor(state.ui.month).value);
        $('goalInput').focus();
      }
    });
    $('goalSave').addEventListener('click', saveGoal);
    $('goalInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); saveGoal(); }
    });

    function saveGoal() {
      var v = Math.round(parseAmount($('goalInput').value));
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
    document.querySelectorAll('[data-inrate]').forEach(function (b) {
      b.addEventListener('click', function () { inputRateManual = true; setInputRate(b.getAttribute('data-inrate')); });
    });
    document.querySelectorAll('[data-inkind]').forEach(function (b) {
      b.addEventListener('click', function () { setInputKind(b.getAttribute('data-inkind')); });
    });
    document.querySelectorAll('[data-inst]').forEach(function (b) {
      b.addEventListener('click', function () { setInputStatus(b.getAttribute('data-inst')); });
    });
    document.querySelectorAll('.quick-amts [data-add]').forEach(function (b) {
      b.addEventListener('click', function () {
        var inp = $('inAmount');
        inp.value = formatAmount(parseAmount(inp.value) + Number(b.getAttribute('data-add')));
        previewAmount();
      });
    });
    $('quickClear').addEventListener('click', function () {
      $('inAmount').value = '';
      previewAmount();
      $('inAmount').focus();
    });
    var newChannelRate = 0;
    var delChArm = null;
    if ($('addChannelBtn')) {
      $('addChannelBtn').addEventListener('click', function () {
        $('myChannelForm').hidden = false;
        $('newChannelName').value = '';
        $('newChannelName').focus();
      });
      $('newChannelCancel').addEventListener('click', function () {
        $('myChannelForm').hidden = true;
        $('newChannelName').value = '';
      });
      $('myChannelForm').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-chrate]');
        if (!b) return;
        newChannelRate = normRate(b.getAttribute('data-chrate'));
        $('myChannelForm').querySelectorAll('[data-chrate]').forEach(function (x) {
          var on = normRate(x.getAttribute('data-chrate')) === newChannelRate;
          x.classList.toggle('is-active', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
      $('newChannelSave').addEventListener('click', function () {
        var res = addCustomChannel($('newChannelName').value, newChannelRate);
        if (!res) return;
        fillChannelSelect();
        $('inChannel').value = res.ch.id;
        setInputKind('cash');
        inputRateManual = false;
        setInputRate(channelRate(res.ch.id, $('inDate') ? $('inDate').value : ''));
        $('myChannelForm').hidden = true;
        $('newChannelName').value = '';
        render();
        toast('‘' + res.ch.label + '’ 부업을 내 목록에 추가했습니다.' + (res.moved ? ' 기타로 적어 둔 ' + res.moved + '건도 옮겼습니다.' : ''));
      });
      $('myChannelList').addEventListener('click', function (ev) {
        var restore = ev.target.closest('[data-restore-ch]');
        if (restore) {
          var rid = restore.getAttribute('data-restore-ch');
          var rc = CH_BY_ID[rid];
          if (!rc) return;
          rc.archived = false;
          fillChannelSelect();
          render();
          toast('‘' + rc.label + '’ 부업을 다시 쓸 수 있게 했습니다.');
          return;
        }
        var b = ev.target.closest('[data-del-ch]');
        if (!b) return;
        var id = b.getAttribute('data-del-ch');
        var ch = CH_BY_ID[id];
        if (!ch) return;
        if (delChArm !== id) {
          delChArm = id;
          b.textContent = '삭제?';
          b.classList.add('is-arm');
          return;
        }
        delChArm = null;
        /* 삭제(중단): 과거 거래·입금 기록은 그대로 두고, 새 입력 목록에서만 뺍니다. */
        ch.archived = true;
        if (state.ui.channel === id) state.ui.channel = 'all';
        if ($('inChannel').value === id) $('inChannel').value = 'adpost';
        fillChannelSelect();
        render();
        toast('‘' + ch.label + '’ 부업을 중단했습니다. 과거 기록·입금 내역은 그대로 남아 있고, 새 입력 목록에서만 빠집니다.');
      });
    }

    $('inChannel').addEventListener('change', function () {
      var ch = $('inChannel').value;
      var isEtc = ch === 'etc';
      $('inChannelCustomWrap').hidden = !isEtc;
      if (isEtc) $('inChannelCustom').focus();
      setInputKind(channelKind(ch));
    });
    if ($('inDate')) {
      $('inDate').addEventListener('change', syncAutoInputRate);
    }
    $('inAmount').addEventListener('input', previewAmount);
    ['input', 'change'].forEach(function (t) {
      $('addForm').addEventListener(t, function () { syncAddCarry(); });
    });
    $('addForm').addEventListener('click', function () { setTimeout(syncAddCarry, 0); });

    $('addForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var date = $('inDate').value;
      var amount = parseAmount($('inAmount').value);
      if (!validDate(date)) { toast('날짜를 확인해 주세요.'); $('inDate').focus(); return; }
      if (!isFinite(amount) || amount <= 0) { toast('금액을 1원 이상 입력해 주세요.'); $('inAmount').focus(); return; }
      if (amount > 1000000000) { toast('금액은 10억원 이하로 입력해 주세요.'); return; }
      var memo = $('inMemo').value.trim().slice(0, 80);
      var ch = $('inChannel').value;
      var chName = ch === 'etc' ? ($('inChannelCustom').value.trim().slice(0, 20) || '기타') : '';
      var autoChannel = null;
      if (ch === 'etc' && chName && chName !== '기타') {
        autoChannel = ensureChannelForName(chName, inputRate);
        if (autoChannel.ch) { ch = autoChannel.ch.id; chName = ''; }
      }
      var entry = {
        id: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: date,
        ch: ch,
        chName: chName,
        amount: Math.round(amount),
        tax: inputTax,
        taxRate: inputKind === 'gift' ? 0 : inputRate,
        kind: inputKind,
        status: inputStatus,
        paidDate: ($('inPaidDate') && validDate($('inPaidDate').value)) ? $('inPaidDate').value : '',
        paidAmount: Math.max(0, Math.round(parseAmount($('inPaidAmount') ? $('inPaidAmount').value : ''))),
        carryDone: false,
        memo: memo,
        created: Date.now(),
        ex: false,
        refunded: false
      };
      state.entries.push(entry);
      var carried = null;
      var carryBox = $('inCarryWrap');
      if (carryBox && !carryBox.hidden && $('inCarry').checked) {
        var carryDiff = netExpected(amount, inputTax, inputRate, inputKind) - entry.paidAmount;
        if (carryDiff > 0) {
          carried = pushCarryEntry(entry, carryDiff);
          entry.carryDone = true;
        }
      }
      state.ui.month = date.slice(0, 7);
      state.ui.year = Number(date.slice(0, 4));
      state.ui.status = 'all';
      state.ui.channel = 'all';
      state.ui.q = '';
      $('inAmount').value = '';
      $('inMemo').value = '';
      if ($('inPaidDate')) $('inPaidDate').value = '';
      if ($('inPaidAmount')) $('inPaidAmount').value = '';
      if ($('inCarryWrap')) { $('inCarryWrap').hidden = true; $('inCarry').checked = false; }
      $('inChannelCustom').value = '';
      $('inChannelCustomWrap').hidden = true;
      $('inChannel').value = 'adpost';
      setInputKind(channelKind('adpost'));
      $('amountPreview').textContent = '';
      editingId = null; deleteArmId = null;
      syncInputDate();
      render();
      var autoNote = autoChannel && autoChannel.ch
        ? ' ‘' + autoChannel.ch.label + '’ 부업을 내 목록에 추가해 두었습니다.'
        : '';
      toast(carried
        ? '입금완료 ' + won(entry.paidAmount) + '으로 기록하고, 남은 ' + won(carried.amount) + '은 ' + carried.date + ' [이월] 항목으로 만들었습니다.' + autoNote
        : '기록했습니다. ' + date.slice(0, 7) + ' 장부에 반영했습니다.' + autoNote);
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
    if ($('payoutScopeTabs')) {
      $('payoutScopeTabs').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-payout-scope]');
        if (!b) return;
        payoutLogScope = b.getAttribute('data-payout-scope') === 'all' ? 'all' : 'month';
        render();
      });
    }
    if ($('payoutLog')) {
      $('payoutLog').addEventListener('click', function (ev) {
        var editP = ev.target.closest('[data-edit-payout]');
        var cancelE = ev.target.closest('[data-edit-cancel]');
        if (cancelE) { payoutEditId = null; render(); return; }
        if (editP) {
          var eid = editP.getAttribute('data-edit-payout');
          payoutEditId = payoutEditId === eid ? null : eid;
          render();
          return;
        }
        var netFill = ev.target.closest('[data-net-fill]');
        if (netFill) { fillNetFromChip(netFill); return; }
        var delP = ev.target.closest('[data-del-payout]');
        if (!delP) return;
        var pid = delP.getAttribute('data-del-payout');
        state.payouts = state.payouts.filter(function (p) { return p.id !== pid; });
        payoutDraft = null;
        if (payoutEditId === pid) payoutEditId = null;
        render();
        toast('입금 기록을 지웠습니다. 생활 가계부에서도 그 금액이 빠집니다.');
      });
      $('payoutLog').addEventListener('input', function (ev) {
        var f = ev.target.closest('[data-payout-edit]');
        if (!f) return;
        syncNetMirror(f, ev.target);
        paintNetDiff(f);
      });
      $('payoutLog').addEventListener('submit', function (ev) {
        var f = ev.target.closest('[data-payout-edit]');
        if (!f) return;
        ev.preventDefault();
        var p = state.payouts.filter(function (x) { return x.id === f.getAttribute('data-payout-edit'); })[0];
        if (!p) { payoutEditId = null; render(); return; }
        var date = f.elements.date.value;
        var cut = parseAmount(f.elements.amount.value);
        var netIn = parseAmount(f.elements.net ? f.elements.net.value : '');
        if (!validDate(date)) { toast('입금일을 확인해 주세요.'); return; }
        if (!isFinite(cut) || cut <= 0) { toast('출금 금액을 1원 이상 입력해 주세요.'); return; }
        p.date = date;
        p.amount = Math.round(cut);
        p.net = netIn > 0 ? Math.round(netIn) : Math.round(cut);
        p.memo = String(f.elements.memo ? f.elements.memo.value : '').trim().slice(0, 80);
        state.ui.month = date.slice(0, 7);
        payoutEditId = null;
        payoutDraft = null;
        render();
        toast('입금 기록을 고쳤습니다. 출금 ' + won(p.amount) + ' · 실입금 ' + won(p.net) + '으로 채널 잔액과 생활 가계부를 다시 맞혔습니다.');
      });
    }
    if ($('channelList')) {
      $('channelList').addEventListener('click', function (ev) {
        var cancel = ev.target.closest('[data-payout-cancel]');
        if (cancel) { payoutKey = null; payoutDraft = null; render(); return; }
        var delP = ev.target.closest('[data-del-payout]');
        if (delP) {
          var pid = delP.getAttribute('data-del-payout');
          state.payouts = state.payouts.filter(function (p) { return p.id !== pid; });
          payoutDraft = null;
          render();
          toast('입금 기록을 지웠습니다. 생활 가계부에서도 그 금액이 빠집니다.');
          return;
        }
        var plus = ev.target.closest('[data-payout]');
        if (plus) {
          var key = plus.getAttribute('data-payout');
          if (payoutKey === key) { payoutKey = null; payoutDraft = null; }
          else { payoutKey = key; payoutDraft = null; }
          render();
          if (payoutKey) {
            var input = document.querySelector('.ch-payout-form input[name="amount"]');
            if (input) setTimeout(function () { try { input.focus(); } catch (e) { /* 무시 */ } }, 40);
          }
          return;
        }
        var netFill = ev.target.closest('[data-net-fill]');
        if (netFill) { fillNetFromChip(netFill); return; }
      });
      $('channelList').addEventListener('input', function (ev) {
        var f = ev.target.closest('[data-payout-form]');
        if (!f) return;
        syncNetMirror(f, ev.target);
        paintNetDiff(f);
        payoutDraft = { date: f.elements.date.value, amount: f.elements.amount.value, net: f.elements.net ? f.elements.net.value : '', memo: f.elements.memo.value };
      });
      $('channelList').addEventListener('change', function (ev) {
        var f = ev.target.closest('[data-payout-form]');
        if (!f) return;
        paintNetDiff(f);
        payoutDraft = { date: f.elements.date.value, amount: f.elements.amount.value, net: f.elements.net ? f.elements.net.value : '', memo: f.elements.memo.value };
      });
      $('channelList').addEventListener('submit', function (ev) {
        var form = ev.target.closest('[data-payout-form]');
        if (!form) return;
        ev.preventDefault();
        var key = form.getAttribute('data-payout-form');
        var date = form.elements.date.value;
        var amount = parseAmount(form.elements.amount.value);
        var netIn = parseAmount(form.elements.net ? form.elements.net.value : '');
        var memo = String(form.elements.memo.value || '').trim().slice(0, 80);
        if (!validDate(date)) { toast('입금일을 확인해 주세요.'); return; }
        if (!isFinite(amount) || amount <= 0) { toast('출금 금액을 1원 이상 입력해 주세요.'); return; }
        var target = chFromKey(key);
        var rec = {
          id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          ch: target.ch,
          chName: target.chName,
          date: date,
          amount: Math.round(amount),
          net: netIn > 0 ? Math.round(netIn) : Math.round(amount),
          memo: memo,
          created: Date.now()
        };
        state.payouts.push(rec);
        payoutKey = null;
        payoutDraft = null;
        render();
        toast('‘' + keyLabel(key) + '’ 출금 ' + won(rec.amount) + ' · 실입금 ' + won(rec.net) + ' — 채널 잔액은 출금액에서, 생활 가계부 ' + date + ' 통장에는 실입금이 반영됩니다.');
      });
    }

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
      var refundBtn = t.closest('[data-refund]');
      var del = t.closest('[data-del]');
      var cancel = t.closest('[data-cancel-edit]');
      var erRate = t.closest('[data-er-rate]');
      var eKind = t.closest('[data-ekind]');
      if (eKind) {
        var kform = eKind.closest('.edit-form');
        if (kform) {
          var kv = eKind.getAttribute('data-ekind') === 'gift' ? 'gift' : 'cash';
          if (kform.elements.kind) kform.elements.kind.value = kv;
          kform.querySelectorAll('[data-ekind]').forEach(function (b) {
            var on = b.getAttribute('data-ekind') === kv;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          var kr = kv === 'gift' ? 0 : channelRate(kform.elements.ch.value, kform.elements.date ? kform.elements.date.value : '');
          if (kform.elements.rate) kform.elements.rate.value = String(kr);
          kform.querySelectorAll('[data-er-rate]').forEach(function (b) {
            var on = normRate(b.getAttribute('data-er-rate')) === kr;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            b.disabled = kv === 'gift';
          });
        }
        return;
      }
      if (erRate) {
        var rform = erRate.closest('.edit-form');
        if (rform) {
          var rv = normRate(erRate.getAttribute('data-er-rate'));
          if (rform.elements.rate) rform.elements.rate.value = String(rv);
          rform.querySelectorAll('[data-er-rate]').forEach(function (b) {
            var on = normRate(b.getAttribute('data-er-rate')) === rv;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
        return;
      }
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
      if (refundBtn) {
        var rid = refundBtn.getAttribute('data-refund');
        var target = state.entries.filter(function (e) { return e.id === rid; })[0];
        if (!target) return;
        target.refunded = !target.refunded;
        deleteArmId = null;
        render();
        toast(target.refunded
          ? '환불 처리했습니다. 합계·목표 달성률에서 빠지고 환불 분석에 쌓입니다.'
          : '환불을 취소했습니다. 다시 합계에 포함됩니다.');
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

    $('entryList').addEventListener('change', function (ev) {
      var sel = ev.target.closest('.edit-form select[name="ch"]');
      if (!sel) return;
      var form = sel.closest('.edit-form');
      var wrap = form.querySelector('[data-ch-name-wrap]');
      if (wrap) wrap.hidden = sel.value !== 'etc';
      var def = channelRate(sel.value, form.elements.date ? form.elements.date.value : '');
      var deft = channelKind(sel.value);
      if (form.elements.kind) form.elements.kind.value = deft;
      form.querySelectorAll('[data-ekind]').forEach(function (b) {
        var on = b.getAttribute('data-ekind') === deft;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (form.elements.rate) form.elements.rate.value = String(deft === 'gift' ? 0 : def);
      form.querySelectorAll('[data-er-rate]').forEach(function (b) {
        var on = normRate(b.getAttribute('data-er-rate')) === (deft === 'gift' ? 0 : def);
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = deft === 'gift';
      });
    });

    $('entryList').addEventListener('submit', function (ev) {
      var form = ev.target.closest('[data-edit-form]');
      if (!form) return;
      ev.preventDefault();
      var id = form.getAttribute('data-edit-form');
      var e = state.entries.filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      var date = form.elements.date.value;
      var amount = parseAmount(form.elements.amount.value);
      if (!validDate(date)) { toast('날짜를 확인해 주세요.'); return; }
      if (!isFinite(amount) || amount <= 0) { toast('금액을 1원 이상 입력해 주세요.'); return; }
      e.date = date;
      e.ch = form.elements.ch.value;
      e.chName = e.ch === 'etc' ? String((form.elements.chName && form.elements.chName.value) || '').trim().slice(0, 20) || '기타' : '';
      if (e.ch === 'etc' && e.chName && e.chName !== '기타') {
        var autoCh = ensureChannelForName(e.chName, form.elements.rate ? form.elements.rate.value : e.taxRate);
        if (autoCh.ch) { e.ch = autoCh.ch.id; e.chName = ''; }
      }
      e.amount = Math.round(amount);
      e.tax = form.elements.tax.value === 'net' ? 'net' : 'gross';
      e.kind = form.elements.kind && form.elements.kind.value === 'gift' ? 'gift' : 'cash';
      e.taxRate = e.kind === 'gift' ? 0 : normRate(form.elements.rate ? form.elements.rate.value : rateOf(e));
      e.status = STATUS[form.elements.status.value] ? form.elements.status.value : 'confirmed';
      e.paidDate = validDate(form.elements.paidDate && form.elements.paidDate.value) ? form.elements.paidDate.value : '';
      e.paidAmount = Math.max(0, Math.round(parseAmount(form.elements.paidAmount ? form.elements.paidAmount.value : '')));
      e.memo = String(form.elements.memo.value || '').trim().slice(0, 80);
      var carryWrap = form.querySelector('[data-carry-wrap]');
      var carryOn = carryWrap && !carryWrap.hidden && carryWrap.querySelector('[name="carry"]').checked;
      var carryDiff = netExpected(e.amount, e.tax, e.taxRate, e.kind) - (Number(e.paidAmount) || 0);
      var carried = null;
      if (carryOn && carryDiff > 0 && !e.carryDone) {
        carried = pushCarryEntry(e, carryDiff);
        e.carryDone = true;
      }
      if (date.slice(0, 7) !== state.ui.month) state.ui.month = date.slice(0, 7);
      state.ui.year = Number(date.slice(0, 4));
      editingId = null;
      syncInputDate();
      render();
      toast(carried
        ? '수정했습니다. 남은 ' + won(carried.amount) + '은 ' + carried.date + ' [이월] 항목으로 만들었습니다.'
        : '수정했습니다.');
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
        chName: src.chName || '',
        amount: src.amount,
        tax: src.tax,
        taxRate: isGift(src) ? 0 : ((rateOf(src) === 0 || rateOf(src) === 8.8) ? rateOf(src) : defaultRateForDate(d)),
        kind: kindOf(src),
        status: 'planned',
        paidDate: '',
        paidAmount: 0,
        memo: src.memo,
        created: Date.now(),
        ex: false,
        refunded: false
      });
      state.ui.month = d.slice(0, 7);
      state.ui.q = ''; state.ui.channel = 'all'; state.ui.status = 'all';
      syncInputDate();
      render();
      toast('오늘 날짜로 복제했습니다. 상태는 예정으로 두었습니다.');
    }

    $('refundScope').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-scope]');
      if (!b) return;
      state.ui.refundScope = b.getAttribute('data-scope') === 'all' ? 'all' : 'month';
      render();
    });
    $('prevYear').addEventListener('click', function () {
      state.ui.year = Math.max(2000, state.ui.year - 1);
      render();
    });
    $('nextYear').addEventListener('click', function () {
      state.ui.year = Math.min(2100, state.ui.year + 1);
      render();
    });

    $('csvExport').addEventListener('click', exportCsv);
    $('jsonExport').addEventListener('click', exportJson);
    $('importBtn').addEventListener('click', function () { try { $('importFile').click(); } catch (e) { toast('파일 선택기를 열 수 없습니다.'); } });
    $('importFile').addEventListener('change', function (ev) {
      handleImport(ev.target.files && ev.target.files[0]);
      ev.target.value = '';
    });

    $('emptyAdd').addEventListener('click', focusAdd);
    document.querySelectorAll('[data-start-own]').forEach(function (b) {
      b.addEventListener('click', startOwn);
    });
    $('fillExample').addEventListener('click', fillExample);
    $('clearExample').addEventListener('click', clearExamples);

    function startOwn() {
      var before = state.entries.length;
      state.entries = state.entries.filter(function (e) { return !e.ex; });
      if (before !== state.entries.length) save();
      editingId = null; deleteArmId = null;
      render();
      toast('예시를 비웠습니다. 이제 내 기록을 넣어 보세요.');
      focusAdd();
    }

    function focusAdd() {
      openInput();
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
      refreshInstall();
    });
    window.addEventListener('appinstalled', function () {
      installPrompt = null;
      setInstallDismissed();
      refreshInstall();
      toast('홈 화면에 추가했습니다. 이제 앱처럼 열립니다.');
    });
    $('installBtn').addEventListener('click', function () { startInstall(); });
    $('installCta').addEventListener('click', function () { startInstall(); });
    $('installDismiss').addEventListener('click', function () {
      setInstallDismissed();
      refreshInstall();
      toast('나중에 브라우저 메뉴에서도 설치할 수 있습니다.');
    });
    $('installSheetClose').addEventListener('click', closeInstallSheet);
    $('installSheet').addEventListener('click', function (ev) {
      if (ev.target === $('installSheet')) closeInstallSheet();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('installSheet').hidden) closeInstallSheet();
      if (ev.key === 'Escape' && $('calcSheet') && !$('calcSheet').hidden) calcClose();
    });

    /* 금액 계산기: 금액 칸의 ‘계산’ 버튼 → 키 → 적용 */
    document.addEventListener('click', function (ev) {
      var openBtn = ev.target.closest('[data-calc-btn]');
      if (openBtn) {
        ev.preventDefault();
        var host = openBtn.closest('.field, .sheet-field, .ch-pf-field');
        var inp = host ? host.querySelector('input[inputmode="numeric"], input[data-money]') : null;
        calcOpen(inp);
        return;
      }
      var keyBtn = ev.target.closest('[data-calc-key]');
      if (keyBtn) { calcKey(keyBtn.getAttribute('data-calc-key')); return; }
      var actBtn = ev.target.closest('[data-calc-act]');
      if (actBtn) { calcAction(actBtn.getAttribute('data-calc-act')); return; }
      var sheet = $('calcSheet');
      if (sheet && !sheet.hidden && ev.target === sheet) calcClose();
    });
    if (window.matchMedia) {
      try {
        window.matchMedia('(display-mode: standalone)').addEventListener('change', refreshInstall);
      } catch (e) { /* 구형 브라우저 */ }
    }

    // 다른 탭에서 기록을 바꾼 경우
    window.addEventListener('storage', function (ev) {
      if (ev.key === KEY) { load(); render(); }
    });
  }

  /* ── 4탭 (입력·요약 / 달력·정산 / 내역·백업 / 연간·분석) ── */
  var TAB_KEY = 'sideLedger.tab.v1';
  var TABS = ['add', 'cal', 'list', 'year'];
  var uiTab = 'add';
  var calDay = '';      // 달력에서 고른 날짜 (YYYY-MM-DD)
  var quickCh = '';     // 달력 빠른 입력에서 고른 부업
  var quickMerge = false;

  function loadTab() {
    var saved = null;
    try { saved = localStorage.getItem(TAB_KEY); } catch (e) { saved = null; }
    uiTab = TABS.indexOf(saved) >= 0 ? saved : 'add';
  }

  function saveTab() {
    try { localStorage.setItem(TAB_KEY, uiTab); } catch (e) { /* 무시 */ }
  }

  function paintTabs() {
    var bar = $('tabBar');
    if (bar) {
      $$('[data-tab]', bar).forEach(function (b) {
        var on = b.getAttribute('data-tab') === uiTab;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
    }
    $$('main section.panel').forEach(function (p) {
      var on = p.id === 'panel-' + uiTab;
      p.hidden = !on;
      p.classList.toggle('is-active', on);
    });
    paintFabVisibility();
  }

  /* 날짜를 눌러 빠른 입력이 열려 있을 때는 플로팅 버튼이 ‘추가’ 버튼을 가리지 않도록 숨깁니다. */
  function paintFabVisibility() {
    var fab = $('fabAdd');
    if (!fab) return;
    var quick = $('calQuick');
    fab.hidden = uiTab === 'cal' && quick && !quick.hidden;
  }

  function switchTab(tab, noScroll) {
    if (TABS.indexOf(tab) < 0) return;
    uiTab = tab;
    deleteArmId = null;
    saveTab();
    paintTabs();
    if (!noScroll) {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
    }
    if (tab === 'cal') renderCalendar(state.ui.month);
  }

  function openInput() {
    switchTab('add', true);
    var amt = $('inAmount');
    if (amt) { try { amt.focus({ preventScroll: true }); } catch (e) { amt.focus(); } }
    setTimeout(function () {
      var card = $('addCard');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  function goMonth(delta) {
    state.ui.month = addMonths(state.ui.month, delta);
    state.ui.year = Number(state.ui.month.slice(0, 4));
    state.ui.channel = 'all';
    calDay = '';
    editingId = null; deleteArmId = null;
    syncInputDate();
    render();
  }

  /* ── 부업 수익 달력 ───────────────────────────────── */
  function dayEntriesOf(iso) {
    return state.entries.filter(function (e) { return e.date === iso; });
  }

  function daySumOf(iso) {
    return cashActive(dayEntriesOf(iso)).reduce(function (a, e) { return a + amountOf(e); }, 0);
  }

  /* 그날 통장에 실제로 들어온 입금 기록 수 (입금 처리 + 건별 입금완료) */
  function dayPayCount(iso) {
    var n = 0;
    state.payouts.forEach(function (p) { if (p.date === iso) n++; });
    state.entries.forEach(function (e) {
      if (e.status !== 'paid' || isGift(e) || e.refunded) return;
      var d = validDate(e.paidDate) ? e.paidDate : e.date;
      if (d === iso) n++;
    });
    return n;
  }

  /* 채널별 누적 미수령(남음) 잔액의 합 — 채널 카드 괄호(남음)와 같은 기준·같은 숫자 */
  function carryLeftTotal(mk) {
    var endIso = mk + '-31';
    var cash = {}, paid = {};
    state.entries.forEach(function (e) {
      if (isGift(e) || e.refunded) return;
      if (!validDate(e.date) || e.date > endIso) return;
      var k = chKeyOf(e);
      cash[k] = (cash[k] || 0) + amountOf(e);
    });
    state.payouts.forEach(function (p) {
      if (!validDate(p.date) || p.date > endIso) return;
      var k = payoutKeyOf(p);
      paid[k] = (paid[k] || 0) + (Number(p.amount) || 0);
    });
    state.entries.forEach(function (e) {
      if (e.status !== 'paid' || isGift(e) || e.refunded) return;
      var d = validDate(e.paidDate) ? e.paidDate : e.date;
      if (!validDate(d) || d > endIso) return;
      var a = Math.round(entryPaidOf(e));
      if (!(a > 0)) return;
      var k = chKeyOf(e);
      paid[k] = (paid[k] || 0) + a;
    });
    return Object.keys(cash).reduce(function (a, k) {
      return a + Math.max(0, (cash[k] || 0) - (paid[k] || 0));
    }, 0);
  }

  function renderCalendar(mk) {
    var grid = $('calGrid');
    if (!grid) return;
    if ($('calMonthLabel')) $('calMonthLabel').textContent = mk;
    var first = new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1, 1);
    var start = first.getDay();
    var dim = daysInMonth(mk);
    var todayIso = isoDate(today());
    var cells = [];
    for (var i = 0; i < start; i++) cells.push('');
    for (var d = 1; d <= dim; d++) cells.push(mk + '-' + pad2(d));
    while (cells.length % 7 !== 0) cells.push('');

    grid.innerHTML = cells.map(function (iso) {
      if (!iso) return '<span class="cal-cell is-empty" aria-hidden="true"></span>';
      var sum = daySumOf(iso);
      var pays = dayPayCount(iso);
      var isSel = iso === calDay;
      var cls = 'cal-cell'
        + (iso === todayIso ? ' is-today' : '')
        + (isSel ? ' is-selected' : '')
        + (sum > 0 ? ' has-sum' : '');
      var label = Number(iso.slice(5, 7)) + '월 ' + Number(iso.slice(8, 10)) + '일 · ' + (sum > 0 ? '수익 ' + won(sum) : '수익 없음') + (pays ? ' · 입금 ' + pays + '건' : '');
      return '<button type="button" class="' + cls + '" data-day="' + iso + '" role="gridcell"'
        + ' aria-pressed="' + (isSel ? 'true' : 'false') + '" aria-label="' + escapeHtml(label) + '">'
        + '<span class="cal-num">' + Number(iso.slice(8, 10)) + '</span>'
        + (sum > 0
          ? '<span class="cal-amt mono">' + sum.toLocaleString('ko-KR') + '</span>'
          : (pays ? '<span class="cal-amt is-pay mono">입금</span>' : ''))
        + (pays ? '<i class="cal-pay" aria-hidden="true"></i>' : '')
        + '</button>';
    }).join('');

    if ($('calMonthSum')) $('calMonthSum').textContent = won(sumBasis(monthEntries(mk)));
    if ($('calLeftSum')) $('calLeftSum').textContent = won(carryLeftTotal(mk));
    renderQuickPanel(mk);
    if (uiTab === 'cal') paintFabVisibility();
  }

  function renderQuickPanel(mk) {
    var box = $('calQuick');
    if (!box) return;
    if (!calDay || calDay.slice(0, 7) !== mk) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    var p = calDay.split('-').map(Number);
    var wd = ['일', '월', '화', '수', '목', '금', '토'][new Date(p[0], p[1] - 1, p[2]).getDay()];
    var list = dayEntriesOf(calDay).sort(function (a, b) { return (a.created || 0) - (b.created || 0); });
    var sum = cashActive(list).reduce(function (a, e) { return a + amountOf(e); }, 0);

    $('calQuickDate').textContent = p[1] + '월 ' + p[2] + '일 (' + wd + ')';
    $('calQuickSum').textContent = list.length ? won(sum) + ' · ' + list.length + '건' : '기록 없음';
    $('calDayList').innerHTML = list.map(function (e) {
      var st = STATUS[e.status] || STATUS.confirmed;
      return '<li class="cal-day-item">'
        + '<span class="cal-day-ch"><i class="ch-dot" style="background:' + keyColor(chKeyOf(e)) + '"></i>' + escapeHtml(chLabelOf(e)) + '</span>'
        + '<b class="cal-day-amt mono">' + won(amountOf(e)) + '</b>'
        + '<span class="pill ' + st.cls + '">' + st.label + '</span>'
        + (isGift(e) ? '<span class="pill gift">현물</span>' : '')
        + '<button type="button" class="cal-day-del" data-cal-del="' + escapeHtml(e.id) + '" aria-label="' + escapeHtml(chLabelOf(e)) + ' 기록 삭제">'
        + (deleteArmId === e.id ? '정말' : '×') + '</button>'
        + '</li>';
    }).join('');
    if ($('calDayEmpty')) $('calDayEmpty').hidden = list.length > 0;

    var chips = allChannels().filter(function (c) { return !c.archived; });
    if (!chips.some(function (c) { return c.id === quickCh; }) && chips.length) quickCh = chips[0].id;
    if ($('calChChips')) {
      $('calChChips').innerHTML = chips.map(function (c) {
        var on = c.id === quickCh;
        return '<button type="button" class="cal-ch' + (on ? ' is-active' : '') + '" data-quick-ch="' + escapeHtml(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
          + '<i class="ch-dot" style="background:' + (c.color || colorForName(c.label)) + '"></i>' + escapeHtml(c.label) + '</button>';
      }).join('');
    }
    if ($('calMerge')) $('calMerge').checked = quickMerge;
  }

  function quickAddSubmit() {
    if (!calDay) { toast('달력에서 날짜를 먼저 골라 주세요.'); return; }
    var amt = Math.round(parseAmount($('calAmount').value));
    if (!isFinite(amt) || amt <= 0) { toast('금액을 1원 이상 입력해 주세요.'); $('calAmount').focus(); return; }
    if (amt > 1000000000) { toast('금액은 10억원 이하로 입력해 주세요.'); return; }
    var chId = quickCh;
    if (!CH_BY_ID[chId]) { toast('부업을 먼저 골라 주세요.'); return; }
    var label = keyLabel(chId);
    var existing = quickMerge ? state.entries.filter(function (e) {
      return e.date === calDay && e.ch === chId && !e.refunded;
    })[0] : null;
    if (existing) {
      var prevAmt = Math.round(Number(existing.amount) || 0);
      existing.amount = prevAmt + amt;
      existing.ex = false;
      if (!existing.id) existing.id = 'e_' + Date.now().toString(36);
    } else {
      var kind = channelKind(chId);
      state.entries.push({
        id: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: calDay,
        ch: chId,
        chName: '',
        amount: amt,
        tax: 'gross',
        taxRate: kind === 'gift' ? 0 : channelRate(chId, calDay),
        kind: kind,
        status: 'confirmed',
        paidDate: '',
        paidAmount: 0,
        carryDone: false,
        memo: '',
        created: Date.now(),
        ex: false,
        refunded: false
      });
    }
    state.ui.month = calDay.slice(0, 7);
    state.ui.year = Number(calDay.slice(0, 4));
    $('calAmount').value = '';
    editingId = null; deleteArmId = null;
    render();
    toast((existing ? '‘' + label + '’ ' + won(amt) + '을 그날 기록에 더했습니다. 이번 달 ' : '‘' + label + '’ ' + won(amt) + ' 기록 — 이번 달 ')
      + won(sumBasis(monthEntries(state.ui.month))) + ' · 미수령 ' + won(carryLeftTotal(state.ui.month)));
  }

  function bindTabsAndCalendar() {
    var bar = $('tabBar');
    if (bar) {
      bar.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-tab]');
        if (b) switchTab(b.getAttribute('data-tab'));
      });
      bar.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        var idx = TABS.indexOf(uiTab);
        var next = TABS[(idx + (ev.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        switchTab(next);
        var btn = bar.querySelector('[data-tab="' + next + '"]');
        if (btn) btn.focus();
      });
    }
    if ($('calPrevMonth')) $('calPrevMonth').addEventListener('click', function () { goMonth(-1); });
    if ($('calNextMonth')) $('calNextMonth').addEventListener('click', function () { goMonth(1); });
    if ($('calGrid')) {
      $('calGrid').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-day]');
        if (!b) return;
        var iso = b.getAttribute('data-day');
        calDay = calDay === iso ? '' : iso;
        renderCalendar(state.ui.month);
        if (calDay && $('calQuick')) {
          setTimeout(function () { try { $('calQuick').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* 무시 */ } }, 40);
        }
      });
    }
    if ($('calChChips')) {
      $('calChChips').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-quick-ch]');
        if (!b) return;
        quickCh = b.getAttribute('data-quick-ch');
        renderQuickPanel(state.ui.month);
      });
    }
    if ($('calMerge')) {
      $('calMerge').addEventListener('change', function () { quickMerge = $('calMerge').checked; });
    }
    if ($('calDayList')) {
      $('calDayList').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-cal-del]');
        if (!b) return;
        var id = b.getAttribute('data-cal-del');
        if (deleteArmId !== id) { deleteArmId = id; renderCalendar(state.ui.month); return; }
        state.entries = state.entries.filter(function (e) { return e.id !== id; });
        deleteArmId = null;
        render();
        toast('그날 기록을 지웠습니다. 합계에서도 빠졌습니다.');
      });
    }
    if ($('calQuickForm')) {
      $('calQuickForm').addEventListener('submit', function (ev) { ev.preventDefault(); quickAddSubmit(); });
    }
  }

  /* ── 플로팅 ‘바로 입력’ (드래그로 위치 이동) ───────── */
  var FAB_KEY = 'sideLedger.fabPos.v1';
  var fabPos = null;
  var fabDrag = null;
  var fabLastTap = 0;

  function fabDefault() {
    var el = $('fabAdd');
    var w = el ? el.offsetWidth : 120;
    var h = el ? el.offsetHeight : 46;
    return { x: Math.max(10, window.innerWidth - w - 18), y: Math.max(10, window.innerHeight - h - 24) };
  }
  function clampFab(p) {
    var el = $('fabAdd');
    var w = el ? el.offsetWidth : 120;
    var h = el ? el.offsetHeight : 46;
    return {
      x: Math.max(8, Math.min(Math.max(8, window.innerWidth - w - 8), p.x)),
      y: Math.max(8, Math.min(Math.max(8, window.innerHeight - h - 8), p.y))
    };
  }
  function paintFab(p) {
    var el = $('fabAdd');
    if (!el) return;
    el.style.left = Math.round(p.x) + 'px';
    el.style.top = Math.round(p.y) + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }
  function loadFab() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(FAB_KEY) || 'null'); } catch (e) { saved = null; }
    fabPos = saved && isFinite(saved.x) && isFinite(saved.y)
      ? clampFab({ x: Number(saved.x), y: Number(saved.y) })
      : fabDefault();
    paintFab(fabPos);
  }
  function saveFab() {
    try { localStorage.setItem(FAB_KEY, JSON.stringify({ x: Math.round(fabPos.x), y: Math.round(fabPos.y) })); } catch (e) { /* 무시 */ }
  }
  function resetFab() {
    try { localStorage.removeItem(FAB_KEY); } catch (e) { /* 무시 */ }
    fabPos = fabDefault();
    paintFab(fabPos);
    toast('플로팅 버튼을 처음 자리로 되돌렸습니다.');
  }
  function initFab() {
    loadFab();
    var el = $('fabAdd');
    if (!el) return;

    function onMove(ev) {
      if (!fabDrag || ev.pointerId !== fabDrag.id) return;
      var dx = ev.clientX - fabDrag.sx;
      var dy = ev.clientY - fabDrag.sy;
      if (!fabDrag.moved && Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      fabDrag.moved = true;
      if (ev.cancelable) ev.preventDefault();
      fabPos = clampFab({ x: fabDrag.bx + dx, y: fabDrag.by + dy });
      paintFab(fabPos);
    }
    function cleanup() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      el.classList.remove('is-dragging');
    }
    function onUp(ev) {
      if (!fabDrag || ev.pointerId !== fabDrag.id) return;
      var moved = fabDrag.moved;
      fabDrag = null;
      cleanup();
      if (moved) {
        saveFab();
        toast('버튼 위치를 저장했습니다. 두 번 누르면 처음 자리로 돌아갑니다.');
        return;
      }
      var now = Date.now();
      if (now - fabLastTap < 340) {
        fabLastTap = 0;
        resetFab();
        return;
      }
      fabLastTap = now;
      openInput();
    }
    function onCancel() {
      fabDrag = null;
      cleanup();
    }

    el.addEventListener('pointerdown', function (ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      var r = el.getBoundingClientRect();
      var base = fabPos || { x: r.left, y: r.top };
      fabDrag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, bx: base.x, by: base.y, moved: false };
      el.classList.add('is-dragging');
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      if (ev.cancelable) ev.preventDefault();
    });
    el.addEventListener('click', function (ev) { ev.preventDefault(); });
    el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    window.addEventListener('resize', function () {
      if (!fabPos) return;
      fabPos = clampFab(fabPos);
      paintFab(fabPos);
      saveFab();
    });
  }

  function paintThemeIcon() {
    $('themeIcon').textContent = document.documentElement.getAttribute('data-theme') === 'light' ? '☾' : '☀';
  }

  /* ── 홈 화면 설치 안내 ───────────────────────────── */
  function installKey() { return 'sideLedger.installDismissed.v1'; }

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
  }

  function isInstallDismissed() {
    try { return localStorage.getItem(installKey()) === '1'; } catch (e) { return false; }
  }

  function setInstallDismissed() {
    try { localStorage.setItem(installKey(), '1'); } catch (e) { /* 무시 */ }
  }

  function refreshInstall() {
    var hide = isStandalone() || isInstallDismissed();
    $('installBanner').hidden = hide;
    $('installBtn').hidden = hide || !installPrompt;
  }

  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function startInstall() {
    if (installPrompt) {
      var prompt = installPrompt;
      installPrompt = null;
      try {
        prompt.prompt();
        if (prompt.userChoice && prompt.userChoice.then) {
          prompt.userChoice.then(function (choice) {
            if (choice && choice.outcome === 'accepted') {
              setInstallDismissed();
              refreshInstall();
            } else {
              refreshInstall();
            }
          });
        } else {
          refreshInstall();
        }
      } catch (e) {
        openInstallSheet();
      }
      return;
    }
    openInstallSheet();
  }

  function openInstallSheet() {
    var steps;
    var sub;
    if (isIOS()) {
      sub = '아이폰·아이패드는 Safari에서만 홈 화면에 추가할 수 있습니다. Chrome 등 다른 브라우저는 공유 메뉴에 항목이 없습니다.';
      steps = [
        'Safari 하단의 <b>공유 버튼(□↑)</b>을 누르세요.',
        '목록을 내려 <b>‘홈 화면에 추가’</b>를 선택하세요.',
        '오른쪽 위 <b>‘추가’</b>를 누르면 홈 화면에 아이콘이 생깁니다.'
      ];
    } else if (/Android/i.test(navigator.userAgent || '')) {
      sub = 'Chrome은 주소창 오른쪽 메뉴에서 바로 설치할 수 있습니다.';
      steps = [
        '오른쪽 위 <b>⋮ 메뉴</b>를 누르세요.',
        '<b>‘앱 설치’</b> 또는 <b>‘홈 화면에 추가’</b>를 선택하세요.',
        '<b>‘설치’</b>를 누르면 주소창 없이 앱처럼 열립니다.'
      ];
    } else {
      sub = '브라우저 메뉴에서 홈 화면에 추가를 선택하면 앱처럼 열립니다.';
      steps = [
        '브라우저 오른쪽 위 <b>메뉴</b>를 여세요.',
        '<b>‘앱 설치’</b> 또는 <b>‘홈 화면에 추가’</b>를 선택하세요.',
        '이름을 확인하고 <b>‘추가’</b>를 누르세요.'
      ];
    }
    $('installSheetSub').textContent = sub;
    $('installSteps').innerHTML = steps.map(function (s) { return '<li>' + s + '</li>'; }).join('');
    $('installSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    $('installSheetClose').focus();
  }

  function closeInstallSheet() {
    $('installSheet').hidden = true;
    document.body.style.overflow = '';
  }

  /* ── 쿠팡 파트너스 배너 (deals.json 갱신) ───────────── */
  function withPartnerTag(url) {
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'lptag=AF2135897';
  }

  function loadCoupangDeal() {
    if (typeof fetch !== 'function') return;
    fetch('../deals/deals.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function (data) {
      var items = (data && data.items) || [];
      var best = null;
      items.forEach(function (it) {
        if (!it || !it.url || String(it.url).indexOf('link.coupang.com') < 0) return;
        var d = Number(it.discount);
        if (!isFinite(d)) return;
        if (!best || d > best.discount) {
          best = { discount: d, name: it.short || it.name || '오늘의 특가', url: String(it.url) };
        }
      });
      if (!best) return;
      var link = $('coupangDealLink');
      if (!link) return;
      link.href = withPartnerTag(best.url);
      $('coupangDealText').textContent = '오늘 쿠팡 최대 ' + Math.round(best.discount) + '% 특가: ' + best.name + ' →';
      if (data.endsLabel) $('coupangDealMeta').textContent = data.endsLabel;
    }).catch(function () { /* 오프라인·파일 없음 → 기본 링크 유지 */ });
  }

  /* ── 시작 ─────────────────────────────────────────── */
  /* ── 업데이트 안내 (다시는 안 보기 = localStorage 저장) ── */
  var UPDATE_KEY = 'sideLedger.updateNote.2026-12-09b';
  function hideUpdate(never) {
    if (never) { try { localStorage.setItem(UPDATE_KEY, '1'); } catch (e) { /* 무시 */ } }
    var el = $('updateNote');
    if (el) el.hidden = true;
    document.body.style.overflow = '';
  }
  function maybeShowUpdate() {
    var el = $('updateNote');
    if (!el) return;
    var seen = null;
    try { seen = localStorage.getItem(UPDATE_KEY); } catch (e) { seen = null; }
    if (seen === '1') return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
    var never = $('updateNoteNever');
    if (never) never.addEventListener('click', function () { hideUpdate(true); });
    var close = $('updateNoteClose');
    if (close) close.addEventListener('click', function () { hideUpdate(false); });
  }

  function boot() {
    load();
    loadTab();
    fillChannelSelect();
    setInputStatus(inputStatus);
    setInputTax(inputTax);
    setInputKind(channelKind($('inChannel').value));
    attachMoneyFormat($('inAmount'), previewAmount);
    attachMoneyFormat($('inPaidAmount'));
    attachMoneyFormat($('goalInput'));
    attachMoneyFormat($('calAmount'));
    syncInputDate();
    paintThemeIcon();
    bind();
    render();
    paintTabs();
    initFab();
    refreshInstall();
    loadCoupangDeal();
    maybeShowUpdate();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시 실패는 무시 */ });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
