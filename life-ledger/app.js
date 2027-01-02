/*!
 * 생활 가계부 — app.js
 * 공개용 체험 앱: 방문자의 기록은 브라우저 localStorage 에만 저장됩니다.
 * 민석 님의 실제 수입·지출 데이터는 들어 있지 않으며, '예시 데이터'는 체험용으로 만든 값입니다.
 *
 * 핵심 계산
 *  · 기간: 시작일 1~28일 기준. 시작일 25일이면 11/25~12/24가 12월 장부.
 *  · 소비: 그 기간에 쓴 돈(카드 사용일 기준). 무지출 Day 는 변동 지출 0원인 날.
 *  · 출금: 현금·체크·계좌이체는 즉시, 신용카드는 카드사 결제일에 다음 달 청구.
 *    다음 달 화면에서 전월 카드 사용액이 카드사별 결제일의 통장 출금으로 자동 계산됩니다(이중 집계 없음).
 */
(function () {
  'use strict';

  var VERSION = '1.2.5';
  var KEY = 'lifeLedger.v1';
  var SIDE_KEY = 'sideLedger.v1';   // 같은 사이트의 /side-ledger/ 저장 키 (읽기 전용)
  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var TYPES = { expense: '지출', income: '수입', saving: '저축' };
  var TYPE_LABEL = { variable: '비고정비', fixed: '고정비', saving: '저축', income: '수입' };

  var DEFAULT_METHODS = [
    { id: 'cash', name: '현금', bucket: 'cash' },
    { id: 'debit', name: '체크카드', bucket: 'check' },
    { id: 'bank', name: '계좌이체', bucket: 'cash' }
  ];
  // 카드사별 신용카드. 결제일이 다르면 다음 달 출금일도 카드사별로 달라집니다.
  var DEFAULT_CARDS = [
    { id: 'card_kb', name: '국민카드', payDay: 14, required: 300000, memo: '' },
    { id: 'card_samsung', name: '삼성카드', payDay: 25, required: 500000, memo: '' }
  ];
  var DEFAULT_TAGS = ['#소비', '#투자', '#반성'];
  var DEFAULT_CATEGORIES = [
    { id: 'f_home', name: '주거·대출', type: 'fixed', budget: 0, subs: ['대출 이자', '월세', '관리비'] },
    { id: 'f_bill', name: '보험·공과금', type: 'fixed', budget: 0, subs: ['보험', '통신', '구독', '전기·가스', '세금'] },
    { id: 'f_edu', name: '교육·보육', type: 'fixed', budget: 0, subs: ['어린이집', '학원', '학습지'] },
    { id: 'v_food', name: '식비', type: 'variable', budget: 600000, subs: ['마트·장보기', '외식', '배달', '카페'] },
    { id: 'v_living', name: '생활용품', type: 'variable', budget: 150000, subs: ['생필품', '주방', '청소'] },
    { id: 'v_kid', name: '육아·교육', type: 'variable', budget: 250000, subs: ['장난감', '책', '옷', '학원'] },
    { id: 'v_move', name: '교통·차량', type: 'variable', budget: 200000, subs: ['주유', '대중교통', '주차'] },
    { id: 'v_health', name: '의료·건강', type: 'variable', budget: 80000, subs: ['병원', '약국', '영양제'] },
    { id: 'v_fun', name: '여가·문화', type: 'variable', budget: 100000, subs: ['영화', '여행', '취미'] },
    { id: 'v_etc', name: '기타 지출', type: 'variable', budget: 100000, subs: ['경조사', '선물', '기타'] },
    { id: 's_save', name: '저축', type: 'saving', budget: 500000, subs: ['적금', '청약', '투자', '비상금'] },
    { id: 'i_etc', name: '기타 수입', type: 'income', budget: 0, subs: ['이자', '환급', '중고판매'] }
  ];

  var state = null;
  var ui = { month: '', tab: 'home', sub: { home: 'entries', plan: 'calendar', money: 'cards', year: 'annual' }, day: '', addType: 'expense', ftype: 'all', fcat: 'all', fbucket: 'all', q: '', sort: 'date-desc', year: 0, reportDetail: false };
  var deleteArmId = null;
  var sheetSubmit = null;
  var installPrompt = null;

  /* ── 기본값·저장 ───────────────────────────────────── */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function todayDate() { return new Date(); }

  function defaults() {
    var t = todayDate();
    return {
      v: 1,
      settings: { startDay: 1, salary: 0, sideAuto: true, sideStatus: 'paid', lastType: 'expense', lastMethod: 'cash', carryOver: true, openingBalance: 0, carryStartMonth: '' },
      methods: clone(DEFAULT_METHODS),
      cards: clone(DEFAULT_CARDS),
      tags: clone(DEFAULT_TAGS),
      categories: clone(DEFAULT_CATEGORIES),
      tx: [],
      fixedMaster: [],
      fixedOverrides: {},
      fixedPaid: {},
      budgets: {},
      reserve: {},
      assets: [],
      cardPaid: {},
      cardAdjust: {},
      ui: { month: monthKeyOf(t), year: t.getFullYear(), tab: 'home', sub: { home: 'entries', plan: 'calendar', money: 'cards', year: 'annual' } }
    };
  }

  function validMonth(mk) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mk || '')); }

  function validDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    var p = String(s).split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }

  function load() {
    var base = defaults();
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (!raw) { state = base; ui = state.ui; return; }
    var data;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data || typeof data !== 'object') { state = base; ui = state.ui; return; }

    var s = Object.assign({}, base.settings, data.settings || {});
    s.startDay = clampInt(s.startDay, 1, 28, 1);
    s.salary = Math.max(0, Math.round(Number(s.salary) || 0));
    s.sideAuto = s.sideAuto !== false;
    /* 2027-01-02: 전월 남은 현금 자동 이월 — 예전 저장 데이터에는 값이 없으므로 기본 켜짐으로 안전하게 채웁니다. */
    s.carryOver = s.carryOver !== false;
    var ob = Math.round(Number(s.openingBalance) || 0);
    if (!isFinite(ob) || ob < 0) ob = 0;
    s.openingBalance = Math.min(1000000000000, ob);
    s.carryStartMonth = validMonth(s.carryStartMonth) ? String(s.carryStartMonth) : '';
    if (!TYPES[s.lastType]) s.lastType = 'expense';
    s.lastMethod = String(s.lastMethod || 'cash');
    if (['paid', 'confirmed_paid', 'all'].indexOf(s.sideStatus) < 0) s.sideStatus = 'paid';
    /* 2026-12-09: 기본을 '입금완료만(실제 입금일 기준)'으로 바꾸면서, 예전에 저장된 값도 한 번만 옮깁니다.
       (이후 사용자가 설정에서 고른 값은 sideStatusV2 표시가 남아 그대로 유지됩니다.) */
    if (!s.sideStatusV2) { s.sideStatus = 'paid'; s.sideStatusV2 = 1; }

    var methods = [];
    if (Array.isArray(data.methods)) {
      data.methods.forEach(function (m) {
        if (!m || !m.id) return;
        var id = String(m.id).slice(0, 24);
        if (id === 'credit') return; // 예전 초안의 뭉뚱그린 신용카드는 카드로 대체
        if (methods.some(function (x) { return x.id === id; })) return;
        var nm = String(m.name || '결제수단').slice(0, 12);
        var bucket = m.bucket === 'check' ? 'check' : m.bucket === 'cash' ? 'cash' : (id === 'debit' || nm.indexOf('체크') >= 0 ? 'check' : 'cash');
        methods.push({ id: id, name: nm, bucket: bucket });
      });
    }
    if (!methods.length) methods = clone(DEFAULT_METHODS);
    if (!methods.some(function (m) { return m.id === 'cash'; })) methods.unshift({ id: 'cash', name: '현금', bucket: 'cash' });

    var cards = [];
    if (Array.isArray(data.cards)) {
      data.cards.forEach(function (c) {
        if (!c || !c.id) return;
        var id = String(c.id).slice(0, 24);
        if (cards.some(function (x) { return x.id === id; })) return;
        cards.push({
          id: id,
          name: String(c.name || '신용카드').slice(0, 16),
          payDay: clampInt(c.payDay, 1, 31, 14),
          required: Math.max(0, Math.round(Number(c.required) || 0)),
          memo: String(c.memo || '').slice(0, 40)
        });
      });
    }
    if (!Array.isArray(data.cards)) cards = clone(DEFAULT_CARDS);

    var tags = [];
    if (Array.isArray(data.tags)) {
      data.tags.forEach(function (t) {
        var v = String(t || '').trim().slice(0, 10);
        if (!v) return;
        if (v.charAt(0) !== '#') v = '#' + v;
        if (tags.indexOf(v) < 0) tags.push(v);
      });
    }
    if (!tags.length) tags = clone(DEFAULT_TAGS);

    var cats = [];
    if (Array.isArray(data.categories)) {
      data.categories.forEach(function (c) {
        if (!c || !c.id || !c.name) return;
        var type = TYPE_LABEL[c.type] ? c.type : 'variable';
        var id = String(c.id).slice(0, 24);
        if (cats.some(function (x) { return x.id === id; })) return;
        var subs = [];
        if (Array.isArray(c.subs)) {
          c.subs.forEach(function (x) {
            var v = String(x || '').trim().slice(0, 20);
            if (v && subs.indexOf(v) < 0) subs.push(v);
          });
        }
        cats.push({ id: id, name: String(c.name).slice(0, 12), type: type, budget: Math.max(0, Math.round(Number(c.budget) || 0)), subs: subs });
      });
    }
    if (!cats.length) cats = clone(DEFAULT_CATEGORIES);

    var tx = [];
    if (Array.isArray(data.tx)) {
      data.tx.forEach(function (t) {
        if (!t || !validDate(t.date)) return;
        var amount = Math.round(Number(t.amount));
        if (!isFinite(amount) || amount <= 0) return;
        var type = TYPES[t.type] ? t.type : 'expense';
        var cat = findIn(cats, t.catId) || cats.filter(function (c) { return c.type === type; })[0] || cats[0];
        var mid = String(t.methodId || 'cash');
        var row = {
          id: String(t.id || ('t_' + Math.random().toString(36).slice(2, 10))),
          date: t.date,
          type: type,
          catId: cat ? cat.id : '',
          sub: String(t.sub || '').slice(0, 20),
          methodId: mid,
          amount: amount,
          tag: String(t.tag || '').slice(0, 10),
          memo: String(t.memo || '').slice(0, 60),
          ex: !!t.ex
        };
        /* 신용카드 할부 회차 정보(예전 백업·불러오기 포함). 2개월 이상일 때만 살립니다. */
        var ins = t.installment;
        if (ins && typeof ins === 'object') {
          var insTotal = Math.round(Number(ins.total));
          var insIndex = Math.round(Number(ins.index));
          var insAmount = Math.round(Number(ins.totalAmount));
          if (isFinite(insTotal) && insTotal >= 2 && insTotal <= 120 && isFinite(insIndex) && insIndex >= 1 && insIndex <= insTotal) {
            row.installment = {
              groupId: String(ins.groupId || ('ig_' + row.id)).slice(0, 24),
              index: insIndex,
              total: insTotal,
              totalAmount: isFinite(insAmount) && insAmount > 0 ? insAmount : amount
            };
          }
        }
        tx.push(row);
      });
    }

    var fixedMaster = [];
    function addFixedMaster(f) {
      if (!f || !f.name) return;
      var amount = Math.round(Number(f.amount));
      if (!isFinite(amount) || amount < 0) return;
      var id = String(f.id || ('f_' + Math.random().toString(36).slice(2, 10))).slice(0, 24);
      if (fixedMaster.some(function (x) { return x.id === id; })) return;
      var cat = findIn(cats, f.catId) || cats[0];
      fixedMaster.push({
        id: id,
        name: String(f.name).slice(0, 20),
        amount: amount,
        day: clampInt(f.day, 1, 31, 1),
        catId: cat ? cat.id : '',
        sub: String(f.sub || '').slice(0, 20),
        methodId: String(f.methodId || 'cash'),
        active: f.active !== false,
        ex: !!f.ex
      });
    }
    if (Array.isArray(data.fixedMaster)) {
      data.fixedMaster.forEach(addFixedMaster);
    } else if (data.fixed && typeof data.fixed === 'object') {
      // 예전 버전(달마다 복사본) → 고정지출 마스터로 합칩니다(이름·금액·출금일·수단 기준 중복 제거).
      Object.keys(data.fixed).sort().forEach(function (mk) {
        if (!Array.isArray(data.fixed[mk])) return;
        data.fixed[mk].forEach(function (f) {
          if (!f || !f.name) return;
          var key = [f.name, Math.round(Number(f.amount) || 0), f.day || 1, f.methodId || 'cash'].join('|');
          if (fixedMaster.some(function (x) { return [x.name, x.amount, x.day, x.methodId].join('|') === key; })) return;
          addFixedMaster(f);
        });
      });
    }

    var fixedOverrides = {};
    if (data.fixedOverrides && typeof data.fixedOverrides === 'object') {
      Object.keys(data.fixedOverrides).forEach(function (mk) {
        if (!validMonth(mk) || !data.fixedOverrides[mk] || typeof data.fixedOverrides[mk] !== 'object') return;
        var row = {};
        Object.keys(data.fixedOverrides[mk]).forEach(function (fid) {
          var o = data.fixedOverrides[mk][fid];
          if (!o || typeof o !== 'object') return;
          var rec = {};
          if (o.skip) rec.skip = true;
          var amt = Math.round(Number(o.amount));
          if (isFinite(amt) && amt >= 0) rec.amount = amt;
          if (rec.skip || rec.amount !== undefined) row[fid] = rec;
        });
        fixedOverrides[mk] = row;
      });
    }

    var fixedPaid = {};
    if (data.fixedPaid && typeof data.fixedPaid === 'object') {
      Object.keys(data.fixedPaid).forEach(function (mk) {
        if (!validMonth(mk) || !data.fixedPaid[mk] || typeof data.fixedPaid[mk] !== 'object') return;
        var row = {};
        Object.keys(data.fixedPaid[mk]).forEach(function (fid) { if (data.fixedPaid[mk][fid]) row[fid] = true; });
        fixedPaid[mk] = row;
      });
    }

    var budgets = {};
    if (data.budgets && typeof data.budgets === 'object') {
      Object.keys(data.budgets).forEach(function (mk) {
        if (!validMonth(mk) || !data.budgets[mk] || typeof data.budgets[mk] !== 'object') return;
        var row = {};
        Object.keys(data.budgets[mk]).forEach(function (cid) {
          var v = Math.round(Number(data.budgets[mk][cid]));
          if (isFinite(v) && v >= 0) row[cid] = v;
        });
        budgets[mk] = row;
      });
    }

    var reserve = {};
    if (data.reserve && typeof data.reserve === 'object') {
      Object.keys(data.reserve).forEach(function (y) {
        if (!/^\d{4}$/.test(y) || !Array.isArray(data.reserve[y])) return;
        var arr = [];
        data.reserve[y].forEach(function (p) {
          if (!p || !p.name) return;
          var logs = [];
          if (Array.isArray(p.logs)) {
            p.logs.forEach(function (l) {
              if (!l || !validDate(l.date)) return;
              var a = Math.round(Number(l.amount));
              if (!isFinite(a) || a <= 0) return;
              logs.push({ id: String(l.id || ('rl_' + Math.random().toString(36).slice(2, 8))), date: l.date, amount: a, memo: String(l.memo || '').slice(0, 40) });
            });
          }
          arr.push({
            id: String(p.id || ('rp_' + Math.random().toString(36).slice(2, 10))),
            name: String(p.name).slice(0, 16),
            budget: Math.max(0, Math.round(Number(p.budget) || 0)),
            logs: logs,
            ex: !!p.ex
          });
        });
        reserve[y] = arr;
      });
    }

    var assets = [];
    if (Array.isArray(data.assets)) {
      data.assets.forEach(function (a) {
        if (!a || !validMonth(a.month)) return;
        var amount = Math.round(Number(a.amount));
        if (!isFinite(amount) || amount <= 0) return;
        assets.push({
          id: String(a.id || ('as_' + Math.random().toString(36).slice(2, 10))),
          month: a.month,
          name: String(a.name || '자산').slice(0, 16),
          kind: a.kind === 'debt' ? 'debt' : 'asset',
          amount: amount,
          ex: !!a.ex
        });
      });
    }

    var cardPaid = {};
    if (data.cardPaid && typeof data.cardPaid === 'object') {
      Object.keys(data.cardPaid).forEach(function (mk) {
        if (!validMonth(mk) || !data.cardPaid[mk] || typeof data.cardPaid[mk] !== 'object') return;
        var row = {};
        Object.keys(data.cardPaid[mk]).forEach(function (cid) { if (data.cardPaid[mk][cid]) row[cid] = true; });
        cardPaid[mk] = row;
      });
    }

    /* 전월 신용카드 대금 직접 보정액(달·카드별). 없으면 지금까지처럼 가계부 집계를 씁니다. */
    var cardAdjust = {};
    if (data.cardAdjust && typeof data.cardAdjust === 'object') {
      Object.keys(data.cardAdjust).forEach(function (mk) {
        if (!validMonth(mk) || !data.cardAdjust[mk] || typeof data.cardAdjust[mk] !== 'object') return;
        var row = {};
        Object.keys(data.cardAdjust[mk]).forEach(function (cid) {
          var v = Math.round(Number(data.cardAdjust[mk][cid]));
          if (isFinite(v) && v > 0) row[cid] = v;
        });
        cardAdjust[mk] = row;
      });
    }

    var u = Object.assign({}, base.ui, data.ui || {});
    if (!validMonth(u.month)) u.month = base.ui.month;
    var LEGACY_TABS = { summary: ['home', 'summary'], calendar: ['plan', 'calendar'], entries: ['home', 'entries'], fixed: ['plan', 'fixed'], reserve: ['money', 'reserve'], cards: ['money', 'cards'], annual: ['year', 'annual'], report: ['year', 'report'], settings: ['year', 'settings'] };
    if (LEGACY_TABS[u.tab]) {
      var mapped = LEGACY_TABS[u.tab];
      u.tab = mapped[0];
      if (!u.sub || typeof u.sub !== 'object') u.sub = {};
      u.sub[mapped[0]] = mapped[1];
    }
    if (['home', 'plan', 'money', 'year'].indexOf(u.tab) < 0) u.tab = 'home';
    if (!u.sub || typeof u.sub !== 'object') u.sub = {};
    if (['entries', 'summary'].indexOf(u.sub.home) < 0) u.sub.home = 'entries';
    if (['calendar', 'fixed'].indexOf(u.sub.plan) < 0) u.sub.plan = 'calendar';
    if (['cards', 'reserve'].indexOf(u.sub.money) < 0) u.sub.money = 'cards';
    if (['annual', 'report', 'settings'].indexOf(u.sub.year) < 0) u.sub.year = 'annual';
    if (['all', 'cash', 'check', 'credit'].indexOf(u.fbucket) < 0) u.fbucket = 'all';
    u.year = Number(u.year) || base.ui.year;
    if (u.year < 2000 || u.year > 2100) u.year = base.ui.year;

    state = {
      v: 1, settings: s, methods: methods, cards: cards, tags: tags, categories: cats,
      tx: tx, fixedMaster: fixedMaster, fixedOverrides: fixedOverrides, fixedPaid: fixedPaid, budgets: budgets, reserve: reserve, assets: assets, cardPaid: cardPaid, cardAdjust: cardAdjust, ui: u
    };
    ui = state.ui;
  }

  function save() {
    state.ui.month = ui.month;
    state.ui.tab = ui.tab;
    state.ui.year = ui.year;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 불가 */ }
  }

  /* ── 유틸 ─────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function findIn(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function clampInt(v, min, max, fallback) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function monthKeyOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function parseMK(mk) { var p = String(mk).split('-'); return { y: Number(p[0]), m: Number(p[1]) }; }
  function dimOf(y, m) { return new Date(y, m, 0).getDate(); }
  function addMonths(mk, delta) {
    var p = parseMK(mk);
    var d = new Date(p.y, p.m - 1 + delta, 1);
    return monthKeyOf(d);
  }
  function prevMonthKey(mk) { return addMonths(mk, -1); }
  function nextMonthKey(mk) { return addMonths(mk, 1); }
  function todayISO() { return isoOf(todayDate()); }

  function won(n) {
    n = Math.round(Number(n) || 0);
    return n.toLocaleString('ko-KR') + '원';
  }
  /* 부호를 붙인 금액 — 이월 현금(+/−)처럼 방향이 중요한 곳에 씁니다. */
  function signedWon(n) {
    n = Math.round(Number(n) || 0);
    return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n).toLocaleString('ko-KR') + '원';
  }
  /* 보고 있는 기간 기준 ‘12월’ 같은 짧은 달 이름(해가 다르면 ‘2026년 12월’) */
  function monthLabel(mk) {
    var p = parseMK(mk), q = parseMK(ui.month || mk);
    return (p.y !== q.y ? p.y + '년 ' : '') + p.m + '월';
  }
  function compact(n) {
    n = Math.round(Number(n) || 0);
    if (n <= 0) return '0';
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace('.0', '') + '억';
    if (n >= 10000) return (n / 10000).toFixed(n % 10000 ? 1 : 0) + '만';
    return n.toLocaleString('ko-KR');
  }
  /* 1원 단위까지 그대로 쓰는 표기 — 달력 칸·표에서 축약(26.7만) 대신 266,510 처럼 표시합니다. */
  function numText(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  function amtSizeClass(n) {
    var len = numText(n).length;
    return len >= 9 ? ' is-xlong' : len >= 7 ? ' is-long' : '';
  }
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function parseAmount(v) { var d = digitsOf(v).slice(0, 12); return d ? Number(d) : 0; }
  function formatAmount(v) { var d = digitsOf(v).slice(0, 12); return d ? Number(d).toLocaleString('ko-KR') : ''; }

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
        var pos = 0, seen = 0;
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

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-open');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('is-open'); }, 2400);
  }

  /* ── 기간·주차 ─────────────────────────────────────── */
  function periodRange(mk) {
    var p = parseMK(mk);
    var start = new Date(p.y, p.m - 1, state.settings.startDay);
    // 다음 달 (시작일 - 1)일 = 이번 기간의 마지막 날. 시작일이 1일이면 이번 달 말일.
    var end = new Date(p.y, p.m, state.settings.startDay - 1);
    return { start: start, end: end };
  }
  function periodDays(mk) { var r = periodRange(mk); return Math.round((r.end - r.start) / 86400000) + 1; }
  function dateInPeriod(iso, mk) {
    if (!validDate(iso)) return false;
    var r = periodRange(mk);
    return iso >= isoOf(r.start) && iso <= isoOf(r.end);
  }
  function periodMkOf(iso) {
    var d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
    if (!isFinite(d.getTime())) return ui.month;
    var y = d.getFullYear(), m = d.getMonth() + 1, s = state.settings.startDay;
    if (d.getDate() >= s) return y + '-' + pad2(m);
    return addMonths(y + '-' + pad2(m), -1);
  }
  function periodWeeks(mk) {
    var r = periodRange(mk), weeks = [], cur = new Date(r.start), guard = 0;
    while (cur <= r.end && guard < 8) {
      var wEnd = new Date(cur);
      wEnd.setDate(wEnd.getDate() + (6 - wEnd.getDay()));
      if (wEnd > r.end) wEnd = new Date(r.end);
      weeks.push({ no: weeks.length + 1, start: new Date(cur), end: new Date(wEnd) });
      cur = new Date(wEnd);
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return weeks;
  }
  function fixedDate(mk, day) {
    var r = periodRange(mk);
    var p = parseMK(mk);
    var cands = [new Date(p.y, p.m - 1, Math.min(day, dimOf(p.y, p.m)))];
    var nextM = new Date(p.y, p.m, 1);
    cands.push(new Date(nextM.getFullYear(), nextM.getMonth(), Math.min(day, dimOf(nextM.getFullYear(), nextM.getMonth() + 1))));
    for (var i = 0; i < cands.length; i++) {
      if (cands[i] >= r.start && cands[i] <= r.end) return cands[i];
    }
    return new Date(r.start);
  }
  function billDateFor(mk, payDay) {
    var r = periodRange(mk);
    var ey = r.end.getFullYear(), em = r.end.getMonth() + 1;
    var by = em === 12 ? ey + 1 : ey;
    var bm = em === 12 ? 1 : em + 1;
    var day = clampInt(payDay, 1, 31, 14);
    return new Date(by, bm - 1, Math.min(day, dimOf(by, bm)));
  }
  function dday(iso) {
    var a = new Date(todayISO() + 'T00:00:00');
    var b = new Date(iso + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  /* ── 결제수단·카드 ─────────────────────────────────── */
  function findMethod(id) { return findIn(state.methods, id); }
  function findCard(id) { return findIn(state.cards, id); }

  function instrument(id) {
    var c = findCard(id);
    if (c) return { id: c.id, name: c.name, timing: 'deferred', bucket: 'credit', payDay: c.payDay, card: c };
    var m = findMethod(id);
    if (m) return { id: m.id, name: m.name, timing: 'instant', bucket: m.bucket === 'check' ? 'check' : 'cash', payDay: 0, method: m };
    return { id: 'cash', name: '현금', timing: 'instant', bucket: 'cash', payDay: 0, method: findMethod('cash') };
  }
  function isDeferred(id) { return instrument(id).timing === 'deferred'; }
  function instName(id) { return instrument(id).name; }
  function bucketOf(id) { return instrument(id).bucket; }

  /* ── 체크 항목 자동 정산(매칭) ───────────────────────
     왼쪽 ‘이번 달 통장 출금’에서 체크박스로 관리하는 고정지출·고정저축·전월 신용카드 대금과
     같은 돈을 일반 내역으로도 적는 경우가 많습니다(예: ‘엄마 생활비 100만’ 고정지출 + 같은 날 지출 입력).
     그러면 같은 돈이 ‘변동 지출’과 체크 항목에 두 번 잡혀 통장 잔액이 두 번 빠집니다.
     그래서 일반 내역이 체크 항목과 같은 이름·같은 카드로 들어오면
       · 그 체크 항목은 자동으로 ‘출금 완료’가 되고(금액은 실제 적은 금액으로),
       · 그 내역은 변동 지출·통장 출금에서 빼서 체크 항목 자리에서 딱 한 번만 셉니다. */
  function squeeze(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
  }

  /* 대분류·소분류 이름이 ‘신용카드 대금’인지 (띄어쓰기·‘신용’ 생략 모두 인정) */
  var CARD_BILL_WORDS = ['신용카드대금', '카드대금', '카드청구대금', '카드결제대금'];
  function isCardBillName(v) {
    var s = squeeze(v);
    if (!s) return false;
    for (var i = 0; i < CARD_BILL_WORDS.length; i++) {
      if (s.indexOf(CARD_BILL_WORDS[i]) >= 0) return true;
    }
    return false;
  }
  function isCardBillCat(catId) {
    var c = findCat(catId);
    return !!(c && isCardBillName(c.name));
  }
  function isCardBillTx(t) {
    return !!(t && t.type === 'expense' && (isCardBillCat(t.catId) || isCardBillName(t.sub)));
  }
  /* 카드 목록에 없는(카드사 이름을 못 찾은) 대금 내역의 표시 이름 */
  function cardBillLabel(t) {
    var sub = String(t.sub || '').trim();
    var memo = String(t.memo || '').trim();
    var label = sub || memo || '카드 대금';
    if (memo && memo !== sub && isCardBillName(sub) && !isCardBillName(memo)) label = sub + ' · ' + memo;
    return label.slice(0, 24);
  }

  /* 카드사 이름에서 매칭 낱말을 뽑습니다(‘국민카드’ → 국민카드·국민). */
  var CARD_BRANDS = ['국민', 'KB', '현대', '신한', '삼성', '롯데', '우리', '하나', '농협', 'NH', 'BC', '카카오뱅크', '카카오', '토스', '씨티', '시티', '수협', '광주', '전북', '제주', 'IBK', '기업', 'MG'];
  function cardTokens(card) {
    var nm = squeeze(card.name);
    var toks = [];
    function add(v) { if (v && v.length >= 2 && toks.indexOf(v) < 0) toks.push(v); }
    add(nm);
    add(nm.replace(/신용카드/g, '').replace(/체크카드/g, '').replace(/카드/g, ''));
    CARD_BRANDS.forEach(function (b) {
      var k = squeeze(b);
      if (k && nm.indexOf(k) >= 0) add(k);
    });
    return toks;
  }

  /* 이름 매칭 점수 — 같으면 가장 높고, 한쪽이 다른 쪽에 들어 있으면 다음입니다. */
  function nameScore(name, text) {
    var x = squeeze(name), y = squeeze(text);
    if (!x || !y) return 0;
    if (x === y) return 200 + x.length;
    if (x.length >= 2 && y.indexOf(x) >= 0) return 100 + x.length;
    if (y.length >= 3 && x.indexOf(y) >= 0) return 60 + y.length;
    return 0;
  }

  function matchCardForTx(t) {
    var texts = [t.sub, t.memo].map(squeeze).filter(function (v) { return !!v; });
    var best = null, bestScore = 0;
    state.cards.forEach(function (card) {
      cardTokens(card).forEach(function (tok) {
        texts.forEach(function (txt) {
          var s = 0;
          if (txt === tok) s = 300 + tok.length;
          else if (tok.length >= 2 && txt.indexOf(tok) >= 0) s = 100 + tok.length;
          else if (txt.length >= 3 && tok.indexOf(txt) >= 0) s = 60 + txt.length;
          if (s > bestScore) { bestScore = s; best = card; }
        });
      });
    });
    return best;
  }

  /* 이번 기간에 결제일이 오는 ‘전월 사용분’ 칸을 찾습니다. */
  function billSlot(mk, card) {
    var candidates = [addMonths(mk, -1), addMonths(mk, -2)];
    for (var i = 0; i < candidates.length; i++) {
      var d = billDateFor(candidates[i], card.payDay);
      if (dateInPeriod(isoOf(d), mk)) return { useMk: candidates[i], date: isoOf(d) };
    }
    return null;
  }

  /* 한 기간의 자동 정산 결과
     used   : { txId: 'card' | 'fixed' | 'saving' } — 변동 지출에서 빼야 하는 내역
     card   : { cardId: { amount, date, methodId, txIds } } — 입력된 카드 대금
     extra  : 카드 목록에 없는 이름으로 적은 카드 대금
     fixed  : { fixedId: { amount, date, methodId, txIds } } — 입력으로 대체된 고정지출·고정저축 */
  function buildSettlements(mk) {
    var out = { used: {}, card: {}, extra: [], fixed: {} };
    var list = txIn(mk);

    /* 1) 대분류·소분류가 ‘신용카드 대금’인 지출 — 소분류·메모의 카드사 이름으로 카드를 찾습니다.
       계좌이체·현금·체크카드로 낸 대금만 ‘통장에서 나간 돈’입니다.
       (결제수단이 신용카드인 줄은 카드 대금을 카드로 넘긴 기록이라 그 카드 사용액으로 그대로 둡니다.) */
    list.forEach(function (t) {
      if (!isCardBillTx(t)) return;
      if (bucketOf(t.methodId) === 'credit') return;
      out.used[t.id] = 'card';
      var card = matchCardForTx(t);
      var key = card ? card.id : ('x_' + squeeze(t.sub) + '_' + squeeze(t.memo));
      if (!out.card[key]) {
        out.card[key] = {
          cardId: card ? card.id : '', name: card ? card.name : cardBillLabel(t),
          amount: 0, date: t.date, methodId: t.methodId, txIds: [], mainAmount: 0, extra: !card
        };
      }
      var rec = out.card[key];
      rec.amount += t.amount;
      rec.txIds.push(t.id);
      if (t.date > rec.date) rec.date = t.date;
      if (t.amount > rec.mainAmount) { rec.mainAmount = t.amount; rec.methodId = t.methodId; }
    });
    Object.keys(out.card).forEach(function (k) { if (out.card[k].extra) out.extra.push(out.card[k]); });

    /* 2) 고정지출·고정저축과 같은 이름으로 적은 내역 — 이름이 가장 잘 맞는 짝부터 하나씩 연결합니다. */
    var raw = fixedRawItems(mk);
    var pairs = [];
    raw.forEach(function (f) {
      var want = f.kind === 'saving' ? 'saving' : 'expense';
      var names = [f.name];
      if (f.sub) names.push(f.sub);
      list.forEach(function (t) {
        if (out.used[t.id] || t.type !== want) return;
        var best = 0, bestText = '';
        names.forEach(function (nm) {
          [t.sub, t.memo, t.tag].forEach(function (tx) {
            var s = nameScore(nm, tx);
            if (s > best) { best = s; bestText = tx || ''; }
          });
        });
        if (best > 0) pairs.push({ id: f.id, kind: want, txId: t.id, score: best });
      });
    });
    pairs.sort(function (a, b) { return b.score - a.score; });
    pairs.forEach(function (p) {
      if (out.used[p.txId]) return;
      var t = txById(p.txId);
      if (!t) return;
      out.used[p.txId] = p.kind === 'saving' ? 'saving' : 'fixed';
      if (!out.fixed[p.id]) {
        out.fixed[p.id] = { amount: 0, date: t.date, methodId: t.methodId, txIds: [], mainAmount: 0, kind: p.kind };
      }
      var rec = out.fixed[p.id];
      rec.amount += t.amount;
      rec.txIds.push(t.id);
      if (t.date > rec.date) rec.date = t.date;
      if (t.amount > rec.mainAmount) { rec.mainAmount = t.amount; rec.methodId = t.methodId; }
    });
    return out;
  }

  var settleMemo = {};
  function settleStamp() {
    var a = 0;
    for (var i = 0; i < state.tx.length; i++) a += state.tx[i].amount;
    return state.tx.length + '|' + a + '|' + state.fixedMaster.length + '|' + state.cards.length
      + '|' + state.categories.length + '|' + state.settings.startDay;
  }
  function settleInfo(mk) {
    var stamp = settleStamp();
    var hit = settleMemo[mk];
    if (hit && hit.stamp === stamp) return hit.val;
    var val = buildSettlements(mk);
    settleMemo[mk] = { stamp: stamp, val: val };
    return val;
  }
  function resetSettleMemo() { settleMemo = {}; resetCarryMemo(); }
  /* 이 내역이 체크 항목(카드 대금·고정지출·고정저축)으로 이미 잡혔는지 */
  function settleTx(t) {
    if (!t) return '';
    return settleInfo(periodMkOf(t.date)).used[t.id] || '';
  }

  /* ── 신용카드 할부 ───────────────────────────────────
     할부는 ‘회차별 거래’로 나눠 저장합니다(예: 300,000원 3개월 → 12월·1월·2월에 100,000원씩).
     각 회차가 그 달의 지출이라 카드 월별 사용액·익월 카드사별 대금·달력·무지출 Day 에 저절로 정확히 잡히고,
     같은 groupId 로 묶어 ‘할부 전체 삭제’도 할 수 있습니다. */
  var INSTALLMENT_MAX = 120;
  function isInstallment(t) { return !!(t && t.installment && Number(t.installment.total) >= 2); }
  function insLabel(t) { return '할부 ' + t.installment.index + '/' + t.installment.total; }
  /* 시작일에서 delta 개월 뒤 날짜 — 말일 보정(1/31 + 1개월 = 2/28, 윤년 2/29) */
  function shiftMonths(iso, delta) {
    var p = String(iso).split('-').map(Number);
    var total = (p[1] - 1) + delta;
    var y = p[0] + Math.floor(total / 12);
    var m = ((total % 12) + 12) % 12 + 1;
    return y + '-' + pad2(m) + '-' + pad2(Math.min(p[2], dimOf(y, m)));
  }
  /* 나머지는 1회차에 더해 총합이 1원도 틀리지 않게 */
  function installmentSplit(amount, months) {
    var monthly = Math.floor(amount / months);
    return { monthly: monthly, rest: amount - monthly * months };
  }
  function txById(id) {
    return state.tx.filter(function (t) { return t.id === id; })[0] || null;
  }
  function removeInstallmentGroup(groupId) {
    var n = state.tx.filter(function (t) { return isInstallment(t) && t.installment.groupId === groupId; }).length;
    state.tx = state.tx.filter(function (t) { return !(isInstallment(t) && t.installment.groupId === groupId); });
    deleteArmId = null;
    render();
    toast('할부 ' + n + '건을 함께 삭제했습니다.');
  }
  /* 진행 중(이번 기간 이후 회차가 남은) 할부 요약 — 카드 탭·요약의 대금 안내 아래에 붙입니다. */
  function installmentsHtml() {
    var map = {}, order = [];
    state.tx.forEach(function (t) {
      if (!isInstallment(t)) return;
      var g = t.installment.groupId;
      if (!map[g]) {
        map[g] = { total: t.installment.total, totalAmount: t.installment.totalAmount, methodId: t.methodId, name: t.memo || t.sub || catName(t.catId), rows: [] };
        order.push(g);
      }
      map[g].rows.push(t);
    });
    var periodStart = isoOf(periodRange(ui.month).start);
    var lines = [], left = 0;
    order.forEach(function (g) {
      var ins = map[g];
      var future = ins.rows.filter(function (t) { return t.date >= periodStart; });
      if (!future.length) return;
      var rest = future.reduce(function (a, t) { return a + t.amount; }, 0);
      left += rest;
      var detail = '총 ' + won(ins.totalAmount) + ' ÷ ' + ins.total + '개월'
        + (future.length < ins.total ? ' · 남은 ' + future.length + '회' : '')
        + ' · ' + future[0].date.slice(0, 4) + '.' + future[0].date.slice(5, 7) + '~'
        + future[future.length - 1].date.slice(0, 4) + '.' + future[future.length - 1].date.slice(5, 7);
      lines.push('<span class="ins-line">' + escapeHtml(instName(ins.methodId)) + ' · ' + escapeHtml(ins.name) + ' — <em>' + won(rest) + '</em> ' + detail + '</span>');
    });
    if (!lines.length) return '';
    return '<div class="bill-box is-ins"><b>진행 중 할부 ' + lines.length + '건 · 앞으로 카드 대금 ' + won(left) + '</b>' + lines.join('') + '</div>';
  }
  function splitByBucket(mk) {
    var out = { cash: 0, check: 0, credit: 0 };
    expensesIn(mk).forEach(function (e) { out[bucketOf(e.methodId)] += e.amount; });
    return out;
  }

  function instrumentOptions(selected) {
    var html = '<optgroup label="즉시 출금">';
    state.methods.forEach(function (m) {
      html += '<option value="' + escapeHtml(m.id) + '"' + (m.id === selected ? ' selected' : '') + '>' + escapeHtml(m.name) + ' · 즉시 출금</option>';
    });
    html += '</optgroup>';
    if (state.cards.length) {
      html += '<optgroup label="신용카드 (다음 달 결제)">';
      state.cards.forEach(function (c) {
        html += '<option value="' + escapeHtml(c.id) + '"' + (c.id === selected ? ' selected' : '') + '>' + escapeHtml(c.name) + ' · 매월 ' + c.payDay + '일 결제</option>';
      });
      html += '</optgroup>';
    }
    return html;
  }

  /* ── 분류 ─────────────────────────────────────────── */
  function findCat(id) { return findIn(state.categories, id); }
  function catName(id) { var c = findCat(id); return c ? c.name : '기타'; }
  function catType(id) { var c = findCat(id); return c ? c.type : 'variable'; }
  function catsByType(type) { return state.categories.filter(function (c) { return c.type === type; }); }

  function budgetFor(mk, catId) {
    var row = state.budgets[mk];
    if (row && Object.prototype.hasOwnProperty.call(row, catId)) return Number(row[catId]) || 0;
    var c = findCat(catId);
    return c ? Number(c.budget) || 0 : 0;
  }
  function variableBudget(mk) {
    return catsByType('variable').reduce(function (a, c) { return a + budgetFor(mk, c.id); }, 0);
  }

  /* ── 기록 조회 ─────────────────────────────────────── */
  function txIn(mk) {
    return state.tx.filter(function (t) { return dateInPeriod(t.date, mk); });
  }
  /* 고정지출·고정저축 이번 기간 목록 — 자동 정산(입력 대체) 전의 기준 금액만 만듭니다. */
  function fixedRawItems(mk) {
    var overrides = state.fixedOverrides[mk] || {};
    var out = [];
    state.fixedMaster.forEach(function (f) {
      if (f.active === false) return;
      var ov = overrides[f.id] || {};
      if (ov.skip) return;
      var amount = Object.prototype.hasOwnProperty.call(ov, 'amount') ? ov.amount : f.amount;
      var d = fixedDate(mk, f.day);
      out.push({
        id: f.id, name: f.name, amount: amount, base: amount, day: f.day, catId: f.catId, sub: f.sub || '',
        methodId: f.methodId, date: isoOf(d), kind: catType(f.catId) === 'saving' ? 'saving' : 'expense',
        paid: false, overridden: Object.prototype.hasOwnProperty.call(ov, 'amount'),
        ex: !!f.ex
      });
    });
    out.sort(function (a, b) { return a.date.localeCompare(b.date); });
    return out;
  }

  /* 이번 기간 고정지출·고정저축 — 일반 내역으로 같은 항목을 적었으면 그 내역(실제 날짜·금액·수단)이
     체크 항목을 대신합니다(자동 ‘출금 완료’). 그래서 변동 지출과 두 번 합산되지 않습니다. */
  function fixedItems(mk) {
    var paid = state.fixedPaid[mk] || {};
    var S = settleInfo(mk);
    var out = fixedRawItems(mk);
    out.forEach(function (f) {
      var m = S.fixed[f.id];
      if (m) {
        f.base = f.amount;
        f.amount = m.amount;
        f.methodId = m.methodId;
        f.date = m.date;
        f.paid = true;
        f.auto = true;
        f.txIds = m.txIds;
      } else {
        f.paid = !!paid[f.id];
      }
    });
    return out;
  }
  function fixedIn(mk) {
    return fixedItems(mk).filter(function (f) { return f.kind === 'expense'; });
  }
  function fixedSavingsIn(mk) {
    return fixedItems(mk).filter(function (f) { return f.kind === 'saving'; });
  }
  function isFixedPaid(mk, id) { return !!(state.fixedPaid[mk] && state.fixedPaid[mk][id]); }
  function setFixedPaid(mk, id, paid) {
    if (!state.fixedPaid[mk]) state.fixedPaid[mk] = {};
    if (paid) state.fixedPaid[mk][id] = true;
    else delete state.fixedPaid[mk][id];
  }
  function skippedFixed(mk) {
    var ov = state.fixedOverrides[mk] || {};
    return state.fixedMaster.filter(function (f) { return ov[f.id] && ov[f.id].skip; });
  }

  function expensesIn(mk) {
    var out = [];
    var S = settleInfo(mk);
    fixedIn(mk).forEach(function (f) {
      out.push({ kind: 'fixed', row: f, date: isoOf(fixedDate(mk, f.day)), amount: f.amount, catId: f.catId, methodId: f.methodId, deferred: isDeferred(f.methodId) });
    });
    txIn(mk).forEach(function (t) {
      if (t.type !== 'expense') return;
      /* 체크 항목(고정지출·전월 카드 대금)으로 이미 잡힌 내역은 변동 지출로 또 세지 않습니다. */
      if (S.used[t.id]) return;
      out.push({ kind: 'tx', row: t, date: t.date, amount: t.amount, catId: t.catId, methodId: t.methodId, deferred: isDeferred(t.methodId) });
    });
    return out;
  }

  function spendByInstrument(mk, instId) {
    return expensesIn(mk).reduce(function (a, e) { return e.methodId === instId ? a + e.amount : a; }, 0);
  }

  function splitExpense(mk) {
    var immediate = 0, deferred = 0, byMethod = {}, byCat = {};
    expensesIn(mk).forEach(function (e) {
      if (e.deferred) { deferred += e.amount; byCat[e.catId] = (byCat[e.catId] || 0) + e.amount; }
      else immediate += e.amount;
      byMethod[e.methodId] = (byMethod[e.methodId] || 0) + e.amount;
    });
    return { immediate: immediate, deferred: deferred, total: immediate + deferred, byMethod: byMethod, byCat: byCat };
  }

  /* 전월 카드 사용액 → 이번 기간 카드사별 출금 예정
     · 실제 청구액을 ‘신용카드 대금’ 내역으로 적었으면 그 금액이 가계부 집계를 대신합니다(자동 완료).
     · 적지 않았으면 [청구액 보정]으로 저장한 금액, 그것도 없으면 가계부 집계를 씁니다. */
  function cardBills(mk) {
    var S = settleInfo(mk);
    var items = [], total = 0, paidTotal = 0;
    var adjRow = state.cardAdjust[mk] || {};
    var paidRow = state.cardPaid[mk] || {};

    state.cards.forEach(function (card) {
      var slot = billSlot(mk, card);
      var auto = slot ? spendByInstrument(slot.useMk, card.id) : 0;
      var pay = (card.id && S.card[card.id]) ? S.card[card.id] : null;
      var adj = Object.prototype.hasOwnProperty.call(adjRow, card.id) ? Number(adjRow[card.id]) || 0 : 0;
      var rec = null;
      if (pay && pay.amount > 0) {
        rec = {
          cardId: card.id, name: card.name, payDay: card.payDay, date: pay.date,
          amount: pay.amount, auto: auto, usageMk: slot ? slot.useMk : '',
          source: 'entry', paid: true, methodId: pay.methodId, txIds: pay.txIds
        };
      } else if (adj > 0) {
        rec = {
          cardId: card.id, name: card.name, payDay: card.payDay,
          date: slot ? slot.date : isoOf(periodRange(mk).end),
          amount: adj, auto: auto, usageMk: slot ? slot.useMk : '',
          source: 'manual', paid: !!paidRow[card.id]
        };
      } else if (auto > 0 && slot) {
        rec = {
          cardId: card.id, name: card.name, payDay: card.payDay, date: slot.date,
          amount: auto, auto: auto, usageMk: slot.useMk,
          source: 'auto', paid: !!paidRow[card.id]
        };
      }
      if (!rec || !(rec.amount > 0)) return;
      if (rec.paid) paidTotal += rec.amount;
      total += rec.amount;
      items.push(rec);
    });

    /* 카드 목록에 없는 이름으로 적은 카드 대금도 출금으로 한 번은 잡아야 잔액이 맞습니다. */
    S.extra.forEach(function (x) {
      if (!(x.amount > 0)) return;
      var isPaid = true;
      if (isPaid) paidTotal += x.amount;
      total += x.amount;
      items.push({
        cardId: x.cardId || ('x_' + squeeze(x.name)), extra: true, name: x.name || '카드 대금',
        payDay: 0, date: x.date, amount: x.amount, auto: 0, usageMk: '',
        source: 'entry', paid: isPaid, methodId: x.methodId, txIds: x.txIds
      });
    });

    items.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    return { items: items, total: total, paidTotal: paidTotal };
  }

  function setBillPaid(mk, cardId, paid) {
    if (!state.cardPaid[mk]) state.cardPaid[mk] = {};
    if (paid) state.cardPaid[mk][cardId] = true;
    else delete state.cardPaid[mk][cardId];
  }

  /* 전월 카드 대금 줄 아래 보조 문구 — 왜 이 금액인지, 가계부 집계와 얼마나 다른지 */
  function billNoteHtml(b) {
    if (b.source === 'entry') {
      if (!(b.auto > 0)) return '<li class="bill-note">입력한 실제 대금 기준 · 내역에서 수정</li>';
      var d = b.amount - b.auto;
      return '<li class="bill-note">실제 대금 반영 (가계부 집계 ' + won(b.auto) + (d ? ' · 차액 ' + (d > 0 ? '+' : '') + won(d) : '') + ') · 내역에서 수정</li>';
    }
    if (b.source === 'manual') {
      var m = b.amount - b.auto;
      return '<li class="bill-note">직접 보정' + (b.auto > 0 ? ' (가계부 집계 ' + won(b.auto) + (m ? ' · 차액 ' + (m > 0 ? '+' : '') + won(m) : '') + ')' : '') + '</li>';
    }
    if (b.auto > 0) return '<li class="bill-note">가계부 집계 (지난달 카드 사용분)</li>';
    return '';
  }

  /* /side-ledger/ 실수령 수입 읽기 (같은 출처의 localStorage) — 이월 계산에서 달마다 다시 부르므로 원문이 같으면 파싱 결과를 재사용합니다. */
  var sideRawMemo = { raw: null, data: null };
  function readSide() {
    var raw = null;
    try { raw = localStorage.getItem(SIDE_KEY); } catch (e) { return null; }
    if (!raw) return null;
    if (sideRawMemo.raw === raw) return sideRawMemo.data;
    var parsed = null;
    try {
      var d = JSON.parse(raw);
      if (d && Array.isArray(d.entries)) parsed = d;
    } catch (e) { parsed = null; }
    sideRawMemo = { raw: raw, data: parsed };
    return parsed;
  }
  function normRate(v) {
    var n = Number(v);
    if (n === 0 || n === 2.2 || n === 3.3 || n === 8.8) return n;
    return 3.3;
  }
  /* 부업 가계부의 채널 이름 — 저장값의 ch/chName·직접 추가한 채널까지 살펴봅니다. */
  var SIDE_CH_LABEL = {
    adpost: '애드포스트', connect: '네이버커넥트', campaign: '네이버캠페인',
    coupang: '쿠팡파트너스', ctest: '쿠팡체험단', kmong: '크몽', etc: '기타'
  };
  function sideChannelLabel(data, ch, chName) {
    var nm = String(chName || '').trim();
    if (nm) return nm;
    if (data && Array.isArray(data.customChannels)) {
      for (var i = 0; i < data.customChannels.length; i++) {
        var c = data.customChannels[i];
        if (c && c.id === ch && c.label) return String(c.label);
      }
    }
    return SIDE_CH_LABEL[ch] || '부업';
  }

  /* 이번 기간에 통장으로 실제 들어온 부업 입금 건을 날짜별로 모읍니다.
     sideIncome() 의 합계와 달력·‘이 날 기록’이 같은 값을 쓰도록 이 한 곳에서 만듭니다. */
  function sideItems(mk) {
    if (!state.settings.sideAuto) return { off: true, hasData: false, list: [] };
    var data = readSide();
    if (!data) return { off: false, hasData: false, list: [] };
    var mode = state.settings.sideStatus;
    var list = [];
    data.entries.forEach(function (e) {
      if (!e || !validDate(e.date)) return;
      /* 실제 통장 입금일(paidDate)이 있으면 그 날짜로 그달에 잡습니다.
         출금 신청·익월 15일 입금처럼 발생일과 입금일이 다를 때 통장 잔고와 맞추기 위함입니다. */
      var effDate = (e.paidDate && validDate(e.paidDate)) ? e.paidDate : e.date;
      if (!dateInPeriod(effDate, mk)) return;
      if (e.kind === 'gift' || e.refunded) return;
      if (mode === 'paid' && e.status !== 'paid') return;
      if (mode === 'confirmed_paid' && e.status === 'planned') return;
      var amt = Number(e.amount) || 0;
      var r = normRate(e.taxRate) / 100;
      /* 실제 입금액(paidAmount)을 적었으면 통장에 들어온 그 금액을 그대로 씁니다. */
      var paidAmt = Number(e.paidAmount) || 0;
      var value = paidAmt > 0 ? Math.round(paidAmt) : (e.tax === 'net' ? amt : Math.round(amt * (1 - r)));
      if (!(value > 0)) return;
      list.push({
        date: effDate, amount: value, label: sideChannelLabel(data, e.ch, e.chName),
        memo: String(e.memo || ''), src: 'entry'
      });
    });

    /* 부업 가계부의 채널별 '입금 처리'(payouts)도 그 입금일의 통장 현금입니다.
       (입금완료만 모드에서만 — 다른 모드는 발생일 기준 금액을 이미 포함하므로 두 번 더하지 않습니다.)
       통장에 찍힌 건 실제 입금 금액(net)입니다. 출금 신청액(amount)에서 원천징수·수수료를 뺀 금액이라
       예전 기록처럼 net 이 없으면 출금액을 그대로 씁니다. */
    if (mode === 'paid' && Array.isArray(data.payouts)) {
      data.payouts.forEach(function (p) {
        if (!p || !validDate(p.date) || !dateInPeriod(p.date, mk)) return;
        var cut = Math.round(Number(p.amount) || 0);
        if (!(cut > 0)) return;
        var net = Math.round(Number(p.net) || 0);
        var a = net > 0 ? net : cut;
        list.push({
          date: p.date, amount: a, cut: cut, label: sideChannelLabel(data, p.ch, p.chName),
          memo: String(p.memo || ''), src: 'payout'
        });
      });
    }
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return b.amount - a.amount;
    });
    return { off: false, hasData: true, list: list };
  }

  function sideIncome(mk) {
    var res = sideItems(mk);
    if (res.off) return { amount: 0, count: 0, state: 'off' };
    if (!res.hasData) return { amount: 0, count: 0, state: 'empty' };
    var sum = res.list.reduce(function (a, it) { return a + it.amount; }, 0);
    return { amount: sum, count: res.list.length, state: res.list.length ? 'ok' : 'none' };
  }

  /* 달력·‘이 날 기록’용: 날짜(ISO) → { amount, items } */
  function sideDayMap(mk) {
    var map = {};
    sideItems(mk).list.forEach(function (it) {
      if (!map[it.date]) map[it.date] = { amount: 0, items: [] };
      map[it.date].amount += it.amount;
      map[it.date].items.push(it);
    });
    return map;
  }

  /* 소분류·대분류 이름이 월급/급여인지 — 본업 급여로 묶을지 판단합니다. */
  function isSalaryLabel(v) {
    var s = String(v == null ? '' : v).replace(/\s+/g, '');
    if (!s) return false;
    return s.indexOf('월급') >= 0 || s.indexOf('급여') >= 0;
  }

  /* 기간 하나의 현금 계산(이월 전). 전월 이월은 아래 totals()에서 더합니다. */
  function baseTotals(mk) {
    var fixedItemsList = fixedIn(mk);
    var fixed = fixedItemsList.reduce(function (a, f) { return a + f.amount; }, 0);
    var fixedSavingItems = fixedSavingsIn(mk);
    var fixedSaving = fixedSavingItems.reduce(function (a, f) { return a + f.amount; }, 0);
    var tx = txIn(mk);
    var S = settleInfo(mk);
    /* 체크 항목(고정지출·고정저축·전월 카드 대금)과 같은 돈을 일반 내역으로 적었으면
       그 내역은 변동 지출·변동 저축에서 뺍니다(체크 항목 자리에서 한 번만 셉). */
    var txExpense = tx.filter(function (t) { return t.type === 'expense' && !S.used[t.id]; });
    var variable = txExpense.reduce(function (a, t) { return a + t.amount; }, 0);
    var txSaving = tx.filter(function (t) { return t.type === 'saving' && !S.used[t.id]; }).reduce(function (a, t) { return a + t.amount; }, 0);
    var saving = txSaving + fixedSaving;
    var otherIncomeAll = tx.filter(function (t) { return t.type === 'income'; }).reduce(function (a, t) { return a + t.amount; }, 0);
    /* 수입 기록 중 소분류가 월급·급여인 건은 ‘기타 수입’이 아니라 본업 급여로 모읍니다.
       (백업에서 불러온 예전 기록처럼 월급을 수입으로 직접 적어 둔 경우도 급여 칸에 보이게) */
    var txSalary = tx.filter(function (t) {
      if (t.type !== 'income') return false;
      return isSalaryLabel(t.sub) || isSalaryLabel(catName(t.catId));
    }).reduce(function (a, t) { return a + t.amount; }, 0);
    var otherIncome = otherIncomeAll - txSalary;
    var salaryBase = Number(state.settings.salary) || 0;
    var salary = salaryBase + txSalary;
    var side = sideIncome(mk);
    var income = salary + side.amount + otherIncome;
    var savingGoal = catsByType('saving').reduce(function (a, c) { return a + budgetFor(mk, c.id); }, 0);

    // 변동 지출을 출금 시점별로
    var varCash = 0, varCheck = 0, varCredit = 0;
    txExpense.forEach(function (t) {
      var b = bucketOf(t.methodId);
      if (b === 'cash') varCash += t.amount;
      else if (b === 'check') varCheck += t.amount;
      else varCredit += t.amount;
    });
    // 고정지출: 즉시 출금 수단은 ‘출금 완료’ 체크한 것만 지금 빠진 것으로 봅니다.
    var fixedInstantPaid = 0, fixedInstantUnpaid = 0, fixedCredit = 0, fixedCreditPaid = 0;
    fixedItemsList.forEach(function (f) {
      if (bucketOf(f.methodId) === 'credit') {
        fixedCredit += f.amount;
        if (f.paid) fixedCreditPaid += f.amount;
      } else if (f.paid) fixedInstantPaid += f.amount;
      else fixedInstantUnpaid += f.amount;
    });
    var savingPaidFixed = 0, savingUnpaidFixed = 0;
    fixedSavingItems.forEach(function (f) {
      if (f.paid) savingPaidFixed += f.amount;
      else savingUnpaidFixed += f.amount;
    });
    var savingNow = txSaving + savingPaidFixed;
    var savingPlanned = savingUnpaidFixed;

    var bills = cardBills(mk);
    var billsUnpaid = bills.total - bills.paidTotal;
    var cashOutNow = varCash + varCheck + fixedInstantPaid + bills.paidTotal;
    var cashOutPlanned = fixedInstantUnpaid + billsUnpaid + savingPlanned;
    var remaining = income - cashOutNow - savingNow;
    var remainingAfter = remaining - cashOutPlanned;

    return {
      fixed: fixed, fixedSaving: fixedSaving, variable: variable, expense: fixed + variable,
      saving: saving, savingNow: savingNow, savingPlanned: savingPlanned,
      salary: salary, salaryBase: salaryBase, txSalary: txSalary, side: side, otherIncome: otherIncome, income: income,
      byBucket: splitByBucket(mk),
      varCash: varCash, varCheck: varCheck, varCredit: varCredit,
      fixedInstantPaid: fixedInstantPaid, fixedInstantUnpaid: fixedInstantUnpaid,
      fixedCredit: fixedCredit, fixedCreditPaid: fixedCreditPaid,
      bills: bills, billsUnpaid: billsUnpaid,
      cashOut: cashOutNow, cashOutNow: cashOutNow, cashOutPlanned: cashOutPlanned,
      cashOutAll: cashOutNow + cashOutPlanned,
      remaining: remaining, remainingAfter: remainingAfter,
      savingRate: income > 0 ? (saving / income) * 100 : 0,
      savingGoal: savingGoal,
      savingGoalPct: savingGoal > 0 ? (saving / savingGoal) * 100 : 0,
      budget: variableBudget(mk)
    };
  }

  /* ── 전월 남은 현금 자동 이월 ──────────────────────────
     이번 기간의 ‘실제 남은 현금’ = 전월 이월(carryIn) + 수입 − 즉시 출금 − 저축.
     carryIn은 재귀 호출 없이, 가장 이른 ‘현금 기록이 있는 달’부터 직전 기간까지
     for 문으로 한 달씩 ‘그 달의 최종 예상 잔액’(remainingAfter)을 누적해 구합니다.
     · 최종 예상 잔액 = 수입 − 변동 현금/체크 지출 − 고정지출 전체(완료+예정)
       − 전월 카드 대금 전체(완료+예정) − 저축 전체(완료+예정).
       출금 완료 체크를 하지 않은 고정지출·카드 대금·고정저축도 그 달에 나간 돈으로 보고 빼므로,
       체크하지 않은 금액이 ‘남은 현금’으로 쌓여 실제 잔액이 부풀지 않습니다(v1.2.4).
     · 신용카드 사용만 있는 달은 통장에서 돈이 아직 나가지 않았으므로 이월 사슬에 넣지 않습니다.
       그 사용액은 다음 달 ‘전월 카드 대금’에서 한 번만 빠지므로 이중 집계도 없습니다.
     · 기록이 전혀 없는 빈 달은 건너뜁니다 — 설정 월급이 빈 과거 달까지 가짜로 쌓이지 않게.
     · 설정의 carryOver=false면 이월 0, carryStartMonth·openingBalance로 시작점을 직접 정할 수 있습니다. */
  var carryMemo = null;
  function resetCarryMemo() { carryMemo = null; }
  function carryCache() {
    if (!carryMemo) carryMemo = { active: {}, base: {}, carry: {}, autoStartReady: false, autoStart: '' };
    return carryMemo;
  }

  /* 이 기간에 통장이 실제로 움직인(즉시 출금·입금·저축·체크 완료) 기록이 있는지 */
  function hasCashActivity(mk) {
    for (var i = 0; i < state.tx.length; i++) {
      var t = state.tx[i];
      if (!t || !dateInPeriod(t.date, mk)) continue;
      if (t.type === 'income' || t.type === 'saving') return true;
      if (t.type === 'expense' && !isDeferred(t.methodId)) return true;   // 현금·체크카드·계좌이체는 바로 출금
    }
    function anyTrue(row) {
      if (!row || typeof row !== 'object') return false;
      for (var k in row) { if (row[k]) return true; }
      return false;
    }
    function anyAmt(row) {
      if (!row || typeof row !== 'object') return false;
      for (var k in row) { if (Number(row[k]) > 0) return true; }
      return false;
    }
    function anyOv(row) {
      if (!row || typeof row !== 'object') return false;
      for (var k in row) {
        var o = row[k];
        if (o && (o.skip || Object.prototype.hasOwnProperty.call(o, 'amount'))) return true;
      }
      return false;
    }
    if (anyTrue(state.fixedPaid[mk])) return true;
    if (anyTrue(state.cardPaid[mk])) return true;
    if (anyAmt(state.cardAdjust[mk])) return true;
    if (anyOv(state.fixedOverrides[mk])) return true;
    if (sideIncome(mk).amount > 0) return true;
    return false;
  }

  /* 자동 시작월 — 현금 기록이 있는 가장 이른 기간 */
  function autoCarryStart() {
    var c = carryCache();
    if (c.autoStartReady) return c.autoStart;
    var cand = {};
    state.tx.forEach(function (t) { if (t && validDate(t.date)) cand[periodMkOf(t.date)] = 1; });
    [state.fixedPaid, state.cardPaid, state.cardAdjust, state.fixedOverrides].forEach(function (map) {
      Object.keys(map || {}).forEach(function (mk) { if (validMonth(mk)) cand[mk] = 1; });
    });
    if (state.settings.sideAuto) {
      var side = readSide();
      if (side) {
        (side.entries || []).forEach(function (e) {
          if (!e) return;
          var d = (e.paidDate && validDate(e.paidDate)) ? e.paidDate : e.date;
          if (validDate(d)) cand[periodMkOf(d)] = 1;
        });
        (side.payouts || []).forEach(function (p) { if (p && validDate(p.date)) cand[periodMkOf(p.date)] = 1; });
      }
    }
    var keys = Object.keys(cand).sort();
    var start = '';
    for (var i = 0; i < keys.length; i++) {
      if (hasCashActivity(keys[i])) { start = keys[i]; break; }
    }
    c.autoStart = start;
    c.autoStartReady = true;
    return start;
  }

  /* mk 기간으로 넘어오는 전월 이월액 */
  function carryInfo(mk) {
    var c = carryCache();
    if (c.carry[mk]) return c.carry[mk];
    var s = state.settings;
    var open = Math.round(Number(s.openingBalance) || 0);
    if (!isFinite(open) || open < 0) open = 0;
    var res;
    if (!s.carryOver) {
      res = { on: false, amount: 0, start: '', open: 0, first: false, before: false, months: 0, fromMk: '' };
    } else {
      var start = validMonth(s.carryStartMonth) ? s.carryStartMonth : autoCarryStart();
      if (!start) {
        /* 기록이 하나도 없는 첫 사용 — 이번 달이 시작 달입니다. */
        res = { on: true, amount: open, start: mk, open: open, first: true, before: false, months: 0, fromMk: '' };
      } else if (mk < start) {
        res = { on: true, amount: 0, start: start, open: 0, first: false, before: true, months: 0, fromMk: '' };
      } else if (mk === start) {
        res = { on: true, amount: open, start: start, open: open, first: true, before: false, months: 0, fromMk: '' };
      } else {
        var total = open, months = 0, cur = start, guard = 0, fromMk = '';
        while (cur < mk && guard < 600) {
          if (c.active[cur] === undefined) c.active[cur] = hasCashActivity(cur);
          if (c.active[cur]) {
            /* 지나간 달은 ‘출금 완료 체크 여부와 무관하게’ 고정지출·카드 대금·저축까지 반영한
               최종 예상 잔액(remainingAfter)을 넘깁니다. 체크하지 않은 예정 출금을 빼지 않은
               remaining을 쓰면 그 금액이 매달 ‘남은 현금’으로 쌓여 잔액이 부풀었습니다. */
            var curBase = c.base[cur] || (c.base[cur] = baseTotals(cur));
            total += curBase.remainingAfter; months++; fromMk = cur;
          }
          cur = nextMonthKey(cur);
          guard++;
        }
        res = { on: true, amount: total, start: start, open: open, first: false, before: false, months: months, fromMk: fromMk };
      }
    }
    c.carry[mk] = res;
    return res;
  }

  /* 이번 기간 합계 — 여기에 전월 이월을 더해 ‘실제 남은 현금’을 만듭니다. */
  function totals(mk) {
    var c = carryCache();
    var base = c.base[mk] || (c.base[mk] = baseTotals(mk));
    var carry = carryInfo(mk);
    var out = Object.assign({}, base);
    out.baseRemaining = base.remaining;
    out.carryIn = carry.amount;
    out.carry = carry;
    if (carry.amount) {
      out.remaining = base.remaining + carry.amount;
      out.remainingAfter = base.remainingAfter + carry.amount;
    }
    return out;
  }

  /* ── 금액 행 HTML ─────────────────────────────────── */
  function incomeRowsHtml(T) {
    var sideMeta = '';
    if (T.side.state === 'ok') sideMeta = '부업 가계부 ' + T.side.count + '건';
    else if (T.side.state === 'empty') sideMeta = '부업 가계부 기록 없음';
    else if (T.side.state === 'none') sideMeta = '이 기간 합산 0건';
    else sideMeta = '자동 연동 꺼짐';

    var html = '';
    var salaryMeta;
    if (T.txSalary > 0 && T.salaryBase > 0) salaryMeta = '설정 월급 ' + won(T.salaryBase) + ' + 월급 기록 ' + won(T.txSalary);
    else if (T.txSalary > 0) salaryMeta = '수입 기록의 월급·급여 합계';
    else salaryMeta = '설정에서 입력한 세후 월급';
    html += '<li class="money-row is-income"><div class="mr-label">본업 급여<small>' + escapeHtml(salaryMeta) + '</small></div><div class="mr-amt">' + won(T.salary) + '</div></li>';
    html += '<li class="money-row is-side"><div class="mr-label">부업 (자동 연동)<small>' + escapeHtml(sideMeta) + '</small></div><div class="mr-amt">' + won(T.side.amount) + '</div></li>';
    html += '<li class="money-row is-income"><div class="mr-label">기타 수입<small>이자·환급·중고판매 등 직접 기록</small></div><div class="mr-amt">' + won(T.otherIncome) + '</div></li>';
    html += '<li class="money-row is-total"><div class="mr-label">합계</div><div class="mr-amt">' + won(T.income) + '</div></li>';
    return html;
  }

  function budgetRowsHtml(mk) {
    var list = state.categories.filter(function (c) { return c.type !== 'income'; });
    var rows = [];
    list.forEach(function (c) {
      var budget = budgetFor(mk, c.id);
      if (budget <= 0) return;
      var actual = 0;
      if (c.type === 'fixed') actual = fixedIn(mk).filter(function (f) { return f.catId === c.id; }).reduce(function (a, f) { return a + f.amount; }, 0);
      else if (c.type === 'saving') actual = txIn(mk).filter(function (t) { return t.type === 'saving' && t.catId === c.id; }).reduce(function (a, t) { return a + t.amount; }, 0)
        + fixedSavingsIn(mk).filter(function (f) { return f.catId === c.id; }).reduce(function (a, f) { return a + f.amount; }, 0);
      else actual = txIn(mk).filter(function (t) { return t.type === 'expense' && t.catId === c.id && !settleTx(t); }).reduce(function (a, t) { return a + t.amount; }, 0);
      rows.push({ cat: c, budget: budget, actual: actual });
    });
    rows.sort(function (a, b) { return (b.actual / (b.budget || 1)) - (a.actual / (a.budget || 1)); });
    return rows.map(function (r) {
      var pct = r.budget > 0 ? (r.actual / r.budget) * 100 : 0;
      var over = r.actual > r.budget;
      var remain = r.budget - r.actual;
      var cls = r.cat.type === 'saving' ? 'is-saving' : (over ? 'is-over' : '');
      return '<li class="budget-row">'
        + '<div class="budget-top"><span class="budget-name">' + escapeHtml(r.cat.name) + '<small>' + TYPE_LABEL[r.cat.type] + '</small></span>'
        + '<span class="budget-amt"><b>' + Math.round(pct) + '%</b> · ' + won(r.actual) + ' / ' + won(r.budget) + '</span></div>'
        + '<div class="budget-bar"><i class="' + cls + '" style="width:' + Math.min(100, Math.max(0, pct)).toFixed(1) + '%"></i></div>'
        + '<div class="budget-foot"><span>' + (over ? '<span class="over">' + won(-remain) + ' 초과</span>' : '<span class="ok">' + won(remain) + ' 남음</span>') + '</span>'
        + '<span>' + (r.cat.type === 'saving' ? '저축 목표' : '지출 목표') + '</span></div>'
        + '</li>';
    }).join('');
  }

  function methodGroupsHtml(mk) {
    var T = totals(mk);
    var groups = {
      instant: { total: 0, rows: {} },
      deferred: { total: 0, rows: {} }
    };
    expensesIn(mk).forEach(function (e) {
      var g = e.deferred ? groups.deferred : groups.instant;
      g.total += e.amount;
      g.rows[e.methodId] = (g.rows[e.methodId] || 0) + e.amount;
    });
    function groupHtml(key, label, note) {
      var g = groups[key];
      var rows = Object.keys(g.rows).map(function (id) { return { id: id, sum: g.rows[id] }; })
        .sort(function (a, b) { return b.sum - a.sum; });
      var inner = rows.length ? rows.map(function (r) {
        var pct = T.expense ? (r.sum / T.expense) * 100 : 0;
        var inst = instrument(r.id);
        return '<div class="ch-row">'
          + '<div class="ch-top"><span class="ch-name"><i class="ch-dot" style="background:' + (inst.timing === 'deferred' ? 'var(--coral)' : 'var(--mint)') + '"></i>' + escapeHtml(inst.name) + '</span>'
          + '<span class="ch-amt">' + won(r.sum) + '<small>' + pct.toFixed(1) + '%</small></span></div>'
          + '<div class="ch-bar"><i style="width:' + Math.max(2, pct).toFixed(1) + '%;background:' + (inst.timing === 'deferred' ? 'var(--coral)' : 'var(--mint)') + '"></i></div>'
          + '</div>';
      }).join('') : '<p class="method-empty-note">기록이 없습니다.</p>';
      return '<div class="method-group ' + (key === 'deferred' ? 'is-deferred' : 'is-instant') + '">'
        + '<p class="method-group-head">' + label + ' <b>' + won(g.total) + '</b> <small>' + note + '</small></p>'
        + '<ul class="ch-list">' + inner + '</ul></div>';
    }
    return groupHtml('instant', '즉시 출금', '현금·체크카드·계좌이체')
      + groupHtml('deferred', '신용카드 (다음 달 청구)', '카드사별 합계');
  }

  function tagRowsHtml(mk) {
    var map = {};
    txIn(mk).forEach(function (t) {
      if (t.type !== 'expense' || !t.tag) return;
      if (!map[t.tag]) map[t.tag] = { sum: 0, count: 0 };
      map[t.tag].sum += t.amount;
      map[t.tag].count += 1;
    });
    var keys = state.tags.slice();
    Object.keys(map).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    if (!keys.length) return '<p class="empty">태그가 없습니다. 설정에서 추가할 수 있습니다.</p>';
    return keys.map(function (k) {
      var v = map[k] || { sum: 0, count: 0 };
      return '<span class="tag-chip"><b>' + escapeHtml(k) + '</b>' + won(v.sum) + '<small>' + v.count + '건</small></span>';
    }).join('');
  }

  /* ── 요약 ─────────────────────────────────────────── */
  function renderSummary() {
    resetCarryMemo();   /* 화면을 그릴 때마다 이월·기본 합계를 새로 계산합니다. */
    var mk = ui.month;
    var T = totals(mk);

    $('periodTag').textContent = periodDays(mk) + '일';
    var neg = T.remaining < 0;
    $('sumRemain').textContent = (neg ? '-' : '') + Math.abs(Math.round(T.remaining)).toLocaleString('ko-KR');
    $('sumRemain').parentNode.classList.toggle('is-neg', neg);
    $('sumSub').textContent = (T.income > 0 || T.expense > 0 || T.carryIn !== 0)
      ? (T.carryIn !== 0 ? '전월 이월 ' + signedWon(T.carryIn) + ' + ' : '')
        + '수입 ' + won(T.income) + ' − 현금·체크 지출 ' + won(T.varCash + T.varCheck) + ' − 출금 완료 ' + won(T.fixedInstantPaid + T.bills.paidTotal) + ' − 저축 ' + won(T.savingNow)
      : '본업 월급이나 수입을 넣으면 이번 기간에 실제로 남는 현금이 나옵니다.';
    var planBits = [];
    if (T.fixedInstantUnpaid > 0) planBits.push('고정지출 ' + won(T.fixedInstantUnpaid));
    if (T.billsUnpaid > 0) planBits.push('카드 대금 ' + won(T.billsUnpaid));
    if (T.savingPlanned > 0) planBits.push('고정저축 ' + won(T.savingPlanned));
    $('heroAfter').innerHTML = planBits.length
      ? '예정 출금 ' + planBits.join(' · ') + '까지 내면 예상 잔액 <b>' + won(T.remainingAfter) + '</b>'
      : '미체크된 예정 출금이 없습니다. 지금 잔액이 이번 기간 최종 잔액입니다.';
    $('heroAfter').classList.toggle('is-neg', T.remainingAfter < 0);
    $('splitCash').textContent = won(T.byBucket.cash);
    $('splitCheck').textContent = won(T.byBucket.check);
    $('splitCredit').textContent = won(T.byBucket.credit);
    $('sumIncome').textContent = won(T.income);
    $('sumSaving').textContent = won(T.saving);
    $('sumFixed').textContent = won(T.fixed);
    $('sumVariable').textContent = won(T.variable);

    $('flowNote').innerHTML = T.expense
      ? '이번 기간 총지출(소비 기준)은 <b>' + won(T.expense) + '</b>입니다. 현금·이체와 체크카드는 바로 출금되고, 신용카드 <b>' + won(T.byBucket.credit) + '</b>은 다음 달 결제일에 청구됩니다.'
      : '지출을 기록하면 현금·체크·신용카드로 나뉘어 바로 보입니다.';

    var pct = Math.max(0, Math.min(999, T.savingRate));
    $('savingPct').textContent = (pct >= 100 ? Math.round(pct) : pct.toFixed(1)) + '%';
    $('savingBar').style.width = Math.min(100, pct).toFixed(1) + '%';
    $('savingTrack').setAttribute('aria-valuenow', String(Math.round(Math.min(100, pct))));
    $('savingNote').textContent = T.income > 0
      ? '수입 ' + won(T.income) + ' 중 ' + won(T.saving) + '을 저축했습니다.'
      : '수입을 넣으면 저축률이 계산됩니다. 설정에서 월급을 입력하세요.';
    $('savingLeft').textContent = '';

    // 월 저축 목표 달성률 (저축 대분류 목표의 합)
    var saveGoal = catsByType('saving').reduce(function (a, c) { return a + budgetFor(mk, c.id); }, 0);
    var savePct = saveGoal > 0 ? (T.saving / saveGoal) * 100 : 0;
    $('saveGoalText').textContent = saveGoal > 0
      ? won(T.saving) + ' / ' + won(saveGoal) + ' (' + Math.round(savePct) + '%)'
      : '목표 없음 · ' + won(T.saving) + ' 저축';
    $('saveGoalLabel').textContent = '';
    $('saveGoalBar').style.width = Math.min(100, Math.max(0, savePct)).toFixed(1) + '%';
    $('saveGoalTrack').setAttribute('aria-valuenow', String(Math.round(Math.min(100, savePct))));
    $('saveGoalBox').classList.toggle('is-done', saveGoal > 0 && T.saving >= saveGoal);

    // 통장 출금(현금 흐름)
    $('sumCashOut').textContent = won(T.cashOutNow);
    $('sumCashOutSub').textContent = '지금까지 실제로 나간 돈 · 예정 ' + won(T.cashOutPlanned) + '은 아직 통장에 있습니다';
    var cash = '';
    if (T.carry && T.carry.on) {
      var cy = T.carry;
      var fromLabel = monthLabel(cy.fromMk || prevMonthKey(mk));
      var carrySub;
      if (T.carryIn > 0) carrySub = fromLabel + ' 최종 예상 잔액에서 넘어옴' + (cy.open ? ' · 시작 잔액 포함' : '');
      else if (T.carryIn < 0) carrySub = fromLabel + ' 최종 예상 잔액 마이너스 이월' + (cy.open ? ' · 시작 잔액 포함' : '');
      else if (cy.before) carrySub = '이월 시작월 ' + cy.start + ' 이전';
      else if (cy.first) carrySub = cy.open ? '시작 잔액 0원' : '첫 달이라 이월 없음';
      else carrySub = '전월 남은 현금 0원';
      cash += '<li class="cash-row is-carry' + (T.carryIn < 0 ? ' is-neg' : '') + (T.carryIn === 0 ? ' is-zero' : '') + '"><div>전월 이월 현금<small>' + escapeHtml(carrySub) + '</small></div><b>' + signedWon(T.carryIn) + '</b></li>';
    }
    cash += '<li class="cash-row"><div>현금·계좌이체 변동 지출<small>바로 나가는 돈</small></div><b>' + won(T.varCash) + '</b></li>';
    cash += '<li class="cash-row"><div>체크카드 변동 지출<small>바로 나가는 돈</small></div><b>' + won(T.varCheck) + '</b></li>';
    if (T.fixedInstantPaid || T.fixedInstantUnpaid) {
      var autoFixedN = fixedItems(mk).filter(function (f) { return f.auto; }).length;
      cash += '<li class="cash-row"><div>고정지출<small>출금 완료 ' + won(T.fixedInstantPaid) + ' · 예정 ' + won(T.fixedInstantUnpaid) + (autoFixedN ? ' · 입력 자동 ' + autoFixedN + '건' : '') + '</small></div><b>' + won(T.fixedInstantPaid) + '</b></li>';
    }
    var billEntryN = T.bills.items.filter(function (b) { return b.source === 'entry'; }).length;
    cash += '<li class="cash-row"><div>전월 신용카드 대금<small>' + (T.bills.items.length ? T.bills.items.length + '장 · 완료 ' + won(T.bills.paidTotal) + ' · 예정 ' + won(T.billsUnpaid) + (billEntryN ? ' · 입력 ' + billEntryN + '건' : '') : '이번 기간에 청구되는 전월 사용 없음') + '</small></div><b>' + won(T.bills.paidTotal) + '</b></li>';
    if (T.bills.items.length) {
      T.bills.items.forEach(function (b) {
        var isEntry = b.source === 'entry';
        cash += '<li class="cash-bill' + (b.paid ? ' is-paid' : '') + (isEntry ? ' is-auto' : '') + '">'
          + '<label>' + (isEntry
            ? '<input type="checkbox" checked disabled aria-label="입력한 대금으로 자동 출금 완료">'
            : '<input type="checkbox" data-bill-paid="' + escapeHtml(b.cardId) + '"' + (b.paid ? ' checked' : '') + '>')
          + '<span><span class="cb-name">' + escapeHtml(b.name) + '</span> <span class="cb-date">'
          + escapeHtml(String(b.date || '').slice(5).replace('-', '.')) + (isEntry ? ' 입력' : ' 결제') + '</span></span></label>'
          + '<b>' + won(b.amount) + '</b>'
          + (b.extra || isEntry ? '' : '<button type="button" class="bill-adj" data-bill-adjust="' + escapeHtml(b.cardId) + '" title="' + escapeHtml(b.name) + ' 청구액 보정">보정</button>')
          + '</li>'
          + billNoteHtml(b);
      });
    }
    if (T.savingNow || T.savingPlanned) {
      cash += '<li class="cash-row"><div>저축 이체<small>완료 ' + won(T.savingNow) + ' · 예정 ' + won(T.savingPlanned) + '</small></div><b>' + won(T.savingNow) + '</b></li>';
    }
    if (T.cashOutPlanned > 0) {
      cash += '<li class="cash-row is-planned"><div>아직 안 나간 예정 출금<small>고정지출·카드 대금·고정저축</small></div><b>' + won(T.cashOutPlanned) + '</b></li>';
    }
    $('cashList').innerHTML = cash;
    $('cashLeft').textContent = won(T.remaining);
    $('cashLeft').className = 'mono' + (T.remaining < 0 ? ' is-neg' : '');
    var afterEl = $('cashAfter');
    if (afterEl) {
      afterEl.textContent = won(T.remainingAfter);
      afterEl.className = 'mono' + (T.remainingAfter < 0 ? ' is-neg' : '');
    }

    $('incomeRows').innerHTML = incomeRowsHtml(T);
    $('sideAutoToggle').checked = !!state.settings.sideAuto;
    var sideNote;
    if (!state.settings.sideAuto) sideNote = '부업 자동 연동이 꺼져 있습니다. 켜면 /side-ledger/의 세후 순수익이 수입에 더해집니다.';
    else if (T.side.state === 'empty') sideNote = '부업 가계부에 아직 기록이 없습니다. /side-ledger/에서 수입을 적으면 여기에 자동으로 더해집니다.';
    else if (T.side.state === 'none') sideNote = '이번 기간에 합산할 부업 수입이 없습니다. 환불·제품협찬(현물)은 빠집니다.';
    else sideNote = '부업 가계부에서 ' + T.side.count + '건 · 세후 ' + won(T.side.amount) + '을 더했습니다. (' + sideStatusLabel() + ')';
    $('sideNote').textContent = sideNote;
    $('sideBadge').textContent = state.settings.sideAuto ? '부업 자동' : '부업 수동';

    var budgetHtml = budgetRowsHtml(mk);
    $('budgetRows').innerHTML = budgetHtml;
    $('budgetEmpty').hidden = !!budgetHtml;
    $('budgetNote').textContent = '목표는 달(' + mk + ')마다 따로 저장됩니다. 0원을 넣으면 그 달 목표를 지웁니다.';

    var methodHtml = methodGroupsHtml(mk);
    $('methodRows').innerHTML = methodHtml;
    $('methodEmpty').hidden = T.expense > 0;
    $('methodBadge').textContent = (state.methods.length + state.cards.length) + '개 수단';

    $('tagRows').innerHTML = tagRowsHtml(mk);
    $('tagBadge').textContent = state.tags.length + '개 태그';
  }

  function sideStatusLabel() {
    return state.settings.sideStatus === 'paid' ? '입금완료만 · 실제 입금일 기준'
      : state.settings.sideStatus === 'all' ? '예정 포함' : '확정+입금완료';
  }

  /* ── 달력 ─────────────────────────────────────────── */
  function variableOn(iso) {
    return state.tx.filter(function (t) { return t.type === 'expense' && t.date === iso && !settleTx(t); }).reduce(function (a, t) { return a + t.amount; }, 0);
  }
  function fixedOn(iso) {
    var mk = ui.month;
    return fixedIn(mk).filter(function (f) { return isoOf(fixedDate(mk, f.day)) === iso; }).reduce(function (a, f) { return a + f.amount; }, 0);
  }
  function calendarCells(mk) {
    var p = parseMK(mk);
    var first = new Date(p.y, p.m - 1, 1);
    var len = dimOf(p.y, p.m);
    var cells = [];
    for (var i = 0; i < first.getDay(); i++) cells.push(null);
    for (var d = 1; d <= len; d++) cells.push(new Date(p.y, p.m - 1, d));
    while (cells.length % 7) cells.push(null);
    return cells;
  }

  function noSpendStats(mk) {
    var currentMk = monthKeyOf(todayDate());
    var limit = mk < currentMk ? isoOf(periodRange(mk).end) : mk === currentMk ? todayISO() : '';
    var count = 0, elapsed = 0, spendDays = 0, varSum = 0;
    var r = periodRange(mk);
    var days = periodDays(mk);
    for (var i = 0; i < days; i++) {
      var d = new Date(r.start);
      d.setDate(d.getDate() + i);
      var iso = isoOf(d);
      var v = variableOn(iso);
      // 지난 날짜만 집계합니다. 앞으로의 날짜에 미리 적어 둔 기록은 ‘지출한 날’·합계·하루 평균에서 뺍니다.
      if (!limit || iso <= limit) {
        varSum += v;
        if (v > 0) spendDays++;
      }
      if (limit && iso <= limit) {
        elapsed++;
        if (v === 0) count++;
      }
    }
    return { count: count, elapsed: elapsed, spendDays: spendDays, varSum: varSum };
  }

  function renderCalendar() {
    var mk = ui.month;
    var cells = calendarCells(mk);
    var currentMk = monthKeyOf(todayDate());
    var limit = mk < currentMk ? isoOf(periodRange(mk).end) : mk === currentMk ? todayISO() : '';
    var sideMap = sideDayMap(mk);
    var html = '';
    var noSpend = 0, spendDays = 0, varSum = 0, elapsed = 0;

    cells.forEach(function (d) {
      if (!d) { html += '<span class="cal-cell is-out" aria-hidden="true"></span>'; return; }
      var iso = isoOf(d), inP = dateInPeriod(iso, mk);
      var v = inP ? variableOn(iso) : 0;
      var f = inP ? fixedOn(iso) : 0;
      var sideDay = inP ? sideMap[iso] : null;
      var inc = sideDay ? sideDay.amount : 0;
      var counted = inP && limit && iso <= limit;
      /* 무지출 Day 판정은 그대로 변동 지출 0원 기준 — 부업 입금이 있어도 무지출 배지는 유지합니다. */
      var none = counted && v === 0;
      if (counted) elapsed++;
      if (inP) varSum += v;
      if ($(('x') )) { /* noop */ }
      if (none) noSpend++;
      if (inP && v > 0) spendDays++;
      var cls = 'cal-cell' + (inP ? '' : ' is-out') + (none ? ' no-spend' : '') + (inP && v > 0 ? ' has-spend' : '') + (inP && inc > 0 ? ' has-side' : '') + (iso === todayISO() ? ' is-today' : '') + (ui.day === iso ? ' is-selected' : '');
      if (!inP) {
        html += '<span class="' + cls + '"><span class="cal-d">' + d.getDate() + '</span></span>';
        return;
      }
      var label = (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
      html += '<button type="button" class="' + cls + '" data-day="' + iso + '" aria-label="' + label
        + (v ? ' · 지출 ' + won(v) : '') + (inc ? ' · 부업 입금 ' + won(inc) : '') + (v ? '' : ' · 무지출') + '">'
        + '<span class="cal-d">' + d.getDate() + '</span>'
        + (v > 0 ? '<span class="cal-amt' + amtSizeClass(v) + '">' + numText(v) + '</span>' : '')
        + (inc > 0 ? '<span class="cal-income' + amtSizeClass(inc) + '">+' + numText(inc) + '</span>' : '')
        + (f > 0 ? '<span class="cal-fixed" aria-hidden="true"></span>' : '')
        + (none ? '<span class="cal-mark">무지출</span>' : '')
        + '</button>';
    });

    $('calGrid').innerHTML = html;
    var ns = noSpendStats(mk);
    $('calBadge').textContent = '무지출 ' + ns.count + '일';
    $('calStats').innerHTML = ''
      + '<div class="cal-stat is-none"><span>무지출 Day</span><strong>' + ns.count + '일</strong></div>'
      + '<div class="cal-stat"><span>지출한 날</span><strong>' + ns.spendDays + '일</strong></div>'
      + '<div class="cal-stat"><span>변동 지출 합계</span><strong>' + won(ns.varSum) + '</strong></div>'
      + '<div class="cal-stat"><span>지난 하루 평균</span><strong>' + (ns.elapsed > 0 ? won(Math.round(ns.varSum / ns.elapsed)) : '—') + '</strong></div>';

    renderDay();
  }

  function renderDay() {
    var mk = ui.month;
    var card = $('dayCard');
    if (!ui.day || !dateInPeriod(ui.day, mk)) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    var d = new Date(ui.day + 'T00:00:00');
    $('dayTitle').textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
    var rows = '';
    fixedIn(mk).forEach(function (f) {
      if (isoOf(fixedDate(mk, f.day)) === ui.day) rows += fixedRowHtml(f, mk);
    });
    state.tx.filter(function (t) { return t.date === ui.day; })
      .sort(function (a, b) { return a.amount - b.amount; })
      .forEach(function (t) { rows += txRowHtml(t); });
    /* 부업 가계부에서 통장으로 들어온 입금도 이 날 기록에 읽기 전용으로 보여 줍니다. */
    var sideMap = sideDayMap(mk);
    var sideDay = sideMap[ui.day];
    if (sideDay) sideDay.items.forEach(function (it) { rows += sideRowHtml(it); });
    $('dayList').innerHTML = rows;
    $('dayEmpty').hidden = !!rows;
  }

  /* ‘이 날 기록’의 부업 입금 줄 — 고치고 지우는 일은 부업 가계부에서 합니다. */
  function sideRowHtml(it) {
    return '<li class="entry-item is-side-income">'
      + '<div class="entry-main"><div class="entry-left">'
      + '<div class="entry-top"><span class="entry-date">' + escapeHtml(it.date.slice(5).replace('-', '.')) + '</span>'
      + '<span class="pill income">부업 입금</span>'
      + '<span class="pill tag">' + (it.src === 'payout' ? '입금 처리' : '입금완료') + '</span></div>'
      + '<div class="entry-ch">' + escapeHtml(it.label) + '</div>'
      + (it.memo ? '<p class="entry-memo">' + escapeHtml(it.memo) + '</p>' : '')
      + (it.cut && it.cut > it.amount ? '<p class="entry-memo">출금 신청 ' + won(it.cut) + ' · 실입금 기준</p>' : '')
      + '</div><div class="entry-right">'
      + '<div class="entry-amt income">+' + won(it.amount) + '</div>'
      + '<span class="entry-basis">부업 가계부 자동</span>'
      + '</div></div>'
      + '<div class="fixed-foot"><span class="fixed-tag over">읽기 전용 · 수정·삭제는 부업 가계부에서</span>'
      + '<a class="mini-btn" href="../side-ledger/">부업 가계부</a></div></li>';
  }

  /* ── 내역 ─────────────────────────────────────────── */
  function txRowHtml(t) {
    var inst = instrument(t.methodId);
    var tag = t.tag ? '<span class="pill tag">' + escapeHtml(t.tag) + '</span>' : '';
    var ex = t.ex ? '<span class="pill" style="background:var(--card-3);color:var(--muted)">예시</span>' : '';
    var ins = isInstallment(t);
    var insPill = ins ? '<span class="pill ins">' + insLabel(t) + '</span>' : '';
    /* 같은 돈이 체크 항목(고정지출·고정저축·카드 대금)으로도 잡혔으면 그 사실을 표시합니다. */
    var st = settleTx(t);
    var settlePill = st === 'card' ? '<span class="pill auto">카드 대금 연결</span>'
      : st === 'saving' ? '<span class="pill auto">고정저축 연결</span>'
        : st === 'fixed' ? '<span class="pill auto">고정지출 연결</span>' : '';
    var gid = ins ? t.installment.groupId : '';
    var delBtn = '<button type="button" class="mini-btn del" data-del="' + escapeHtml(t.id) + '"'
      + (ins ? ' title="이 회차만 삭제합니다. 할부 전체를 지우려면 ‘할부 전체 삭제’를 누르세요."' : '') + '>'
      + (deleteArmId === t.id ? '정말 삭제' : (ins ? '이 회차' : '삭제')) + '</button>';
    var actions = '<div class="entry-actions">'
      + '<button type="button" class="mini-btn" data-edit="' + escapeHtml(t.id) + '">수정</button>'
      + '<button type="button" class="mini-btn" data-dup="' + escapeHtml(t.id) + '">복제</button>'
      + '<button type="button" class="mini-btn copy" data-copy="' + escapeHtml(t.id) + '">복사</button>'
      + delBtn
      + '<button type="button" class="mini-btn del" data-del-group="' + escapeHtml(gid) + '"' + (ins ? '' : ' hidden') + '>'
      + (deleteArmId === 'g:' + gid ? '할부 전체 ' + (ins ? t.installment.total : 0) + '건 삭제' : '할부 전체 삭제') + '</button>'
      + '</div>';
    /* 할부 회차는 버튼이 다섯 개라 오른쪽 칸에 넣으면 390px 에서 분류·메모가 짜부됩니니다.
       그래서 할부 줄만 아래 줄에 회차 안내와 함께 버튼을 둡니다. */
    var insFoot = ins
      ? '<div class="fixed-foot ins-foot"><span class="fixed-tag over">' + t.installment.total + '개월 · 총 '
        + won(t.installment.totalAmount) + '</span><span class="ins-note">‘이 회차’는 1건만 삭제</span>'
        + actions + '</div>'
      : '';
    return '<li class="entry-item is-' + t.type + (ins ? ' is-installment' : '') + '" data-tx="' + escapeHtml(t.id) + '">'
      + '<div class="entry-main"><div class="entry-left">'
      + '<div class="entry-top"><span class="entry-date">' + escapeHtml(t.date.slice(5).replace('-', '.')) + '</span>'
      + '<span class="pill ' + t.type + '">' + TYPES[t.type] + '</span>'
      + '<span class="pill timing ' + (inst.timing === 'deferred' ? 'next' : 'now') + '">' + (inst.timing === 'deferred' ? '익월 출금' : '즉시') + '</span>'
      + insPill + tag + ex + settlePill + '</div>'
      + '<div class="entry-ch">' + escapeHtml(catName(t.catId)) + (t.sub ? ' · ' + escapeHtml(t.sub) : '') + '</div>'
      + (t.memo ? '<p class="entry-memo">' + escapeHtml(t.memo) + '</p>' : '')
      + '</div><div class="entry-right">'
      + '<div class="entry-amt ' + t.type + '">' + won(t.amount) + '</div>'
      + '<span class="entry-basis">' + escapeHtml(inst.name)
      + (ins ? ' · 할부' : (inst.timing === 'deferred' ? ' · 다음 달 청구' : ''))
      + '</span>'
      + (ins ? '' : actions)
      + '</div></div>' + insFoot + '</li>';
  }

  function fixedRowHtml(f, mk) {
    var inst = instrument(f.methodId);
    var parts = String(f.date).split('-');
    var isSaving = f.kind === 'saving';
    return '<li class="entry-item is-fixed' + (f.paid ? ' is-paid' : '') + '" data-fixed="' + escapeHtml(f.id) + '">'
      + '<div class="entry-main"><div class="entry-left">'
      + '<div class="entry-top"><span class="entry-date">' + parts[1] + '.' + parts[2] + '</span>'
      + '<span class="pill ' + (isSaving ? 'saving' : 'fixed') + '">' + (isSaving ? '고정저축' : '고정지출') + '</span>'
      + '<span class="pill timing ' + (inst.timing === 'deferred' ? 'next' : 'now') + '">' + (inst.timing === 'deferred' ? '익월 출금' : '즉시') + '</span>'
      + (inst.timing === 'deferred' ? '<span class="pill timing next">익월 카드 청구</span>' : (f.paid ? '<span class="pill paid">출금 완료</span>' : '<span class="pill planned">출금 예정</span>'))
      + (f.auto ? '<span class="pill auto">입력 자동</span>' : '')
      + (f.overridden ? '<span class="fixed-tag over">이번 달 금액</span>' : '')
      + (f.ex ? '<span class="pill" style="background:var(--card-3);color:var(--muted)">예시</span>' : '') + '</div>'
      + '<div class="entry-ch">' + escapeHtml(f.name) + '</div>'
      + '<p class="entry-memo">' + escapeHtml(catName(f.catId)) + (f.sub ? ' · ' + escapeHtml(f.sub) : '') + ' · 매월 ' + f.day + '일</p>'
      + '</div><div class="entry-right">'
      + '<div class="entry-amt fixed">' + won(f.amount) + '</div>'
      + '<span class="entry-basis">' + escapeHtml(inst.name) + (inst.timing === 'deferred' ? ' · 다음 달 청구' : '') + '</span>'
      + '</div></div>'
      + '<div class="fixed-foot">'
      + (inst.timing === 'deferred'
        ? '<span class="fixed-tag over">카드로 결제 → 다음 달 대금에 포함</span>'
        : (f.auto
          ? '<label class="fixed-check is-paid is-auto"><input type="checkbox" checked disabled> 입력 내역 자동 연결</label>'
          : '<label class="fixed-check' + (f.paid ? ' is-paid' : '') + '"><input type="checkbox" data-fixed-paid="' + escapeHtml(f.id) + '"' + (f.paid ? ' checked' : '') + '> 출금 완료</label>'))
      + '<button type="button" class="mini-btn" data-fixed-month="' + escapeHtml(f.id) + '">이번 달</button>'
      + '<button type="button" class="mini-btn" data-fixed-edit="' + escapeHtml(f.id) + '">수정</button>'
      + '<button type="button" class="mini-btn del" data-fixed-del="' + escapeHtml(f.id) + '">' + (deleteArmId === f.id ? '정말 삭제' : '삭제') + '</button>'
      + '</div></li>';
  }

  function combinedEntries(mk) {
    var out = [];
    fixedIn(mk).forEach(function (f) {
      out.push({ key: 'f:' + f.id, kind: 'fixed', date: f.date, amount: f.amount, catId: f.catId, fixed: f });
    });
    txIn(mk).forEach(function (t) {
      out.push({ key: 't:' + t.id, kind: t.type, date: t.date, amount: t.amount, catId: t.catId, tx: t });
    });
    return out;
  }

  function renderEntries() {
    var mk = ui.month;
    var all = combinedEntries(mk);
    var txCount = txIn(mk).length;
    $('entryCount').textContent = all.length + '건' + (txCount ? ' · 기록 ' + txCount : '');

    var hasEx = state.tx.some(function (t) { return t.ex; })
      || state.fixedMaster.some(function (f) { return f.ex; })
      || state.assets.some(function (a) { return a.ex; })
      || Object.keys(state.reserve).some(function (y) { return (state.reserve[y] || []).some(function (p) { return p.ex; }); });
    $('exampleBanner').hidden = !hasEx;
    $('exampleStrip').hidden = !hasEx;
    $('entryEmpty').hidden = all.length > 0;

    var keys = [];
    all.forEach(function (e) { if (keys.indexOf(e.catId) < 0) keys.push(e.catId); });
    if (ui.fcat !== 'all' && keys.indexOf(ui.fcat) < 0) ui.fcat = 'all';
    var catHtml = '<button type="button" data-fcat="all" class="' + (ui.fcat === 'all' ? 'is-active' : '') + '">분류 전체</button>';
    keys.forEach(function (id) {
      catHtml += '<button type="button" data-fcat="' + escapeHtml(id) + '" class="' + (ui.fcat === id ? 'is-active' : '') + '">' + escapeHtml(catName(id)) + '</button>';
    });
    $('catFilter').innerHTML = catHtml;
    $$('#typeFilter button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-ftype') === ui.ftype);
    });

    // 결제수단 3분리 필터 — 이번 기간 지출(고정+변동) 합계를 칩에 같이 보여 줍니다.
    var bsum = { cash: 0, check: 0, credit: 0 };
    all.forEach(function (e) {
      if (e.kind === 'income' || e.kind === 'saving') return;
      var row = e.tx || e.fixed;
      bsum[bucketOf(row.methodId)] += e.amount;
    });
    var buckets = [['all', '전체 수단', bsum.cash + bsum.check + bsum.credit], ['cash', '현금·이체', bsum.cash], ['check', '체크카드', bsum.check], ['credit', '신용카드', bsum.credit]];
    $('methodFilter').innerHTML = buckets.map(function (b) {
      return '<button type="button" data-fbucket="' + b[0] + '" class="' + (ui.fbucket === b[0] ? 'is-active' : '') + '">'
        + escapeHtml(b[1]) + ' <b>' + numText(b[2]) + '</b></button>';
    }).join('');

    var q = ui.q.trim().toLowerCase();
    var list = all.filter(function (e) {
      if (ui.ftype !== 'all') {
        if (ui.ftype === 'fixed' && e.kind !== 'fixed') return false;
        if (ui.ftype === 'expense' && e.kind !== 'expense') return false;
        if (ui.ftype === 'income' && e.kind !== 'income') return false;
        if (ui.ftype === 'saving' && e.kind !== 'saving') return false;
      }
      if (ui.fcat !== 'all' && e.catId !== ui.fcat) return false;
      if (ui.fbucket !== 'all') {
        if (e.kind === 'income' || e.kind === 'saving') return false;
        var brow = e.tx || e.fixed;
        if (bucketOf(brow.methodId) !== ui.fbucket) return false;
      }
      if (q) {
        var t = e.tx || e.fixed;
        var hay = ((e.tx ? (t.sub + ' ' + t.memo + ' ' + t.tag + ' ' + instName(t.methodId)) : (t.name + ' ' + instName(t.methodId))) + ' ' + catName(e.catId)).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      if (ui.sort === 'amount-desc') return b.amount - a.amount;
      if (ui.sort === 'date-asc') return a.date.localeCompare(b.date);
      return b.date.localeCompare(a.date);
    });

    $('entryList').innerHTML = list.map(function (e) {
      return e.kind === 'fixed' ? fixedRowHtml(e.fixed, mk) : txRowHtml(e.tx);
    }).join('');

    var sum = list.reduce(function (a, e) { return a + e.amount; }, 0);
    $('filterSum').innerHTML = '표시 <b>' + list.length + '건</b> · 합계 <b>' + won(sum) + '</b>'
      + (ui.fbucket !== 'all' ? ' · ' + (ui.fbucket === 'cash' ? '현금·이체' : ui.fbucket === 'check' ? '체크카드' : '신용카드') + ' 지출만' : '');
  }

  function syncAddForm() {
    if (!TYPES[ui.addType]) ui.addType = TYPES[state.settings.lastType] ? state.settings.lastType : 'expense';
    var type = ui.addType;
    /* 지출을 적을 때는 고정비 대분류도 함께 보여 줍니다.
       (월세·관리비·통신비처럼 고정비로 등록해 둔 분류도 일반 지출로 낼 때가 있습니다.)
       고정비·비고정비는 optgroup 으로 나눠 어느 쪽 분류인지 한눈에 보이게 합니다. */
    var cats, catHtml;
    if (type === 'expense') {
      cats = catsByType('variable').concat(catsByType('fixed'));
      catHtml = [['variable', '비고정비'], ['fixed', '고정비']].map(function (grp) {
        var list = catsByType(grp[0]);
        if (!list.length) return '';
        return '<optgroup label="' + grp[1] + '">' + list.map(function (c) {
          return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>';
        }).join('') + '</optgroup>';
      }).join('');
    } else {
      cats = catsByType(type);
      catHtml = cats.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>';
      }).join('');
    }
    var prevCat = $('inCat').value;
    $('inCat').innerHTML = catHtml;
    if (findIn(cats, prevCat)) $('inCat').value = prevCat;

    /* 소분류 후보는 지금 고른 대분류의 소분류만 — 다른 대분류의 소분류가 섞이지 않게 합니다. */
    /* 소분류 후보는 지금 고른 대분류의 소분류만 — 다른 대분류의 소분류가 섞이지 않게 select 로 받습니다. */
    var cat = findCat($('inCat').value);
    var subSel = $('inSub');
    var prevSub = subSel.value;
    subSel.innerHTML = subOptionsHtml(cat, prevSub, false);
    subSel.value = (cat && prevSub && cat.subs.indexOf(prevSub) >= 0) ? prevSub : '';
    var subNewInput = $('inSubNew');
    if (subNewInput) { subNewInput.hidden = true; subNewInput.value = ''; }

    var prevMethod = $('inMethod').value || state.settings.lastMethod || 'cash';
    $('inMethod').innerHTML = instrumentOptions(prevMethod);
    if (!$('inMethod').value) $('inMethod').value = 'cash';

    var prevTag = $('inTag').value;
    $('inTag').innerHTML = '<option value="">태그 없음</option>' + state.tags.map(function (t) {
      return '<option value="' + escapeHtml(t) + '">' + escapeHtml(t) + '</option>';
    }).join('');
    if (prevTag && state.tags.indexOf(prevTag) >= 0) $('inTag').value = prevTag;

    $$('[data-addtype]').forEach(function (b) {
      var on = b.getAttribute('data-addtype') === type;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderQuickMethods();
    syncInstallment();
    syncCatTriggers();
  }

  /* 할부 칸 — 지출 + 신용카드일 때만 보입니다(현금·체크·계좌이체·수입·저축은 숨김).
     개월 수를 고르면 회차별 금액과 마지막 회차 달을 미리 보여 줍니다. */
  function installmentMonths() {
    var sel = $('inInstallment');
    if (!sel) return 1;
    if (sel.value === 'custom') {
      var n = Math.round(Number($('inInstallmentCustom').value));
      return isFinite(n) && n >= 2 ? Math.min(INSTALLMENT_MAX, n) : 0;
    }
    return clampInt(sel.value, 1, INSTALLMENT_MAX, 1);
  }

  function syncInstallment() {
    var field = $('installmentField');
    if (!field) return;
    var show = ui.addType === 'expense' && bucketOf($('inMethod').value || 'cash') === 'credit';
    field.hidden = !show;
    var sel = $('inInstallment');
    var custom = $('inInstallmentCustom');
    if (!show) {
      if (sel) sel.value = '1';
      if (custom) { custom.hidden = true; custom.value = ''; }
      return;
    }
    if (custom) custom.hidden = sel.value !== 'custom';
    var prev = $('installmentPreview');
    if (!prev) return;
    var months = installmentMonths();
    prev.className = 'installment-preview';
    if (months === 0) {
      prev.className = 'installment-preview is-warn';
      prev.innerHTML = '개월 수를 <b>2~120</b> 사이 숫자로 입력해 주세요.';
      return;
    }
    if (months === 1) {
      prev.innerHTML = '일시불 — 이번 달 카드 대금에 한 번에 잡힙니다.';
      return;
    }
    var amount = parseAmount($('inAmount').value);
    var start = validDate($('inDate').value) ? $('inDate').value : todayISO();
    var last = shiftMonths(start, months - 1);
    var ym = function (iso) { return iso.slice(0, 4) + '.' + iso.slice(5, 7); };
    if (!amount) {
      prev.innerHTML = '<b>' + months + '개월 할부</b> · ' + ym(start) + ' ~ ' + ym(last) + ' · 금액을 넣으면 매월 낼 돈을 계산해 드립니다.';
      return;
    }
    if (amount < months) {
      prev.className = 'installment-preview is-warn';
      prev.innerHTML = '금액이 ' + months + '개월보다 적어 나눌 수 없습니다.';
      return;
    }
    var sp = installmentSplit(amount, months);
    prev.innerHTML = '<b>' + months + '개월 할부</b> · 매월 ' + won(sp.monthly)
      + (sp.rest ? ' (1회차 ' + won(sp.monthly + sp.rest) + ')' : '')
      + ' · ' + ym(start) + ' ~ ' + ym(last) + ' 카드 대금으로 나눠 잡힙니다.';
  }

  function renderQuickMethods() {
    var host = $('quickMethods');
    if (!host) return;
    var cur = $('inMethod').value;
    var items = state.methods.map(function (m) { return { id: m.id, name: m.name }; })
      .concat(state.cards.map(function (c) { return { id: c.id, name: c.name }; }));
    host.innerHTML = items.map(function (it) {
      return '<button type="button" data-quick-method="' + escapeHtml(it.id) + '" class="' + (it.id === cur ? 'is-active' : '') + '">' + escapeHtml(it.name) + '</button>';
    }).join('');
  }

  /* ── 고정비·주간 ───────────────────────────────────── */
  function renderFixed() {
    var mk = ui.month;
    var items = fixedItems(mk);
    $('fixedList').innerHTML = items.map(function (f) { return fixedRowHtml(f, mk); }).join('');
    $('fixedEmpty').hidden = items.length > 0;
    renderFixedCheck(items);
  }

  function renderFixedCheck(items) {
    $('fixedCheckList').innerHTML = items.map(function (f) {
      var isCard = bucketOf(f.methodId) === 'credit';
      return '<li class="fixed-check-item' + (f.paid && !isCard ? ' is-paid' : '') + (f.auto ? ' is-auto' : '') + '">'
        + (isCard
          ? '<span class="fixed-tag over">카드</span><span class="fc-name">' + escapeHtml(f.name) + (f.overridden ? ' *' : '') + '</span>'
          : (f.auto
            ? '<label><input type="checkbox" checked disabled><span class="fc-name">' + escapeHtml(f.name) + (f.overridden ? ' *' : '') + '</span><em class="fc-auto">자동</em></label>'
            : '<label><input type="checkbox" data-fixed-paid="' + escapeHtml(f.id) + '"' + (f.paid ? ' checked' : '') + '><span class="fc-name">' + escapeHtml(f.name) + (f.overridden ? ' *' : '') + '</span></label>'))
        + '<span class="fc-date">' + escapeHtml(f.date.slice(5).replace('-', '.')) + '</span>'
        + '<span class="fc-amt">' + won(f.amount) + '</span></li>';
    }).join('');
    updateFixedNumbers();
  }

  function updateFixedNumbers() {
    var mk = ui.month;
    var items = fixedItems(mk);
    var exp = items.filter(function (x) { return x.kind === 'expense'; });
    var sav = items.filter(function (x) { return x.kind === 'saving'; });
    var total = exp.reduce(function (a, f) { return a + f.amount; }, 0);
    var savingTotal = sav.reduce(function (a, f) { return a + f.amount; }, 0);
    var cashItems = items.filter(function (x) { return bucketOf(x.methodId) !== 'credit'; });
    var cardItems = items.filter(function (x) { return bucketOf(x.methodId) === 'credit'; });
    var cashTotal = cashItems.reduce(function (a, x) { return a + x.amount; }, 0);
    var cardTotal = cardItems.reduce(function (a, x) { return a + x.amount; }, 0);
    var paidAll = cashItems.filter(function (x) { return x.paid; }).reduce(function (a, f) { return a + f.amount; }, 0);
    var allTotal = total + savingTotal;

    $('fixedBadge').textContent = items.length + '건 · ' + won(allTotal);
    $('fixedSummary').innerHTML = '이번 기간 자동 적용 <b>' + items.length + '건 · ' + won(allTotal) + '</b>'
      + '<br>고정지출 <b>' + won(total) + '</b>' + (savingTotal ? ' · 고정저축 <b>' + won(savingTotal) + '</b>' : '')
      + '<br>출금 완료 <span class="ok">' + cashItems.filter(function (x) { return x.paid; }).length + '건' + (paidAll ? ' · ' + won(paidAll) : '') + '</span>'
      + '<br>남은 출금 예정 <span class="wait">' + won(cashTotal - paidAll) + '</span>'
      + (cardItems.length ? '<br>카드로 낸 고정지출 <b>' + cardItems.length + '건 · ' + won(cardTotal) + '</b>은 다음 달 카드 대금에 들어갑니다.' : '');

    var skipped = skippedFixed(mk);
    var ovRow = state.fixedOverrides[mk] || {};
    var overridden = Object.keys(ovRow).length;
    $('fixedHint').textContent = skipped.length
      ? '이번 달 건너뛴 항목: ' + skipped.map(function (f) { return f.name; }).join(', ') + '. ‘이번 달 예외 초기화’로 되돌릴 수 있습니다.'
      : '금액이 바뀌거나 한 달만 건너뛰려면 항목의 ‘이번 달’을 누르세요. 다른 달에는 영향을 주지 않습니다.';
    $('resetOverrides').disabled = !overridden;
    $('resetOverrides').textContent = overridden ? '이번 달 예외 초기화 (' + overridden + ')' : '이번 달 예외 없음';

    $('fixedCheckBadge').textContent = items.length + '건';
    if (!items.length) {
      $('fixedCheckSum').innerHTML = '이번 기간에 자동 적용된 고정지출이 없습니다. 한 번 등록하면 매달 자동으로 잡힙니다.';
      $('fixedPaidBar').style.width = '0%';
      return;
    }
    $('fixedCheckSum').innerHTML = '이번 기간 <b>' + won(allTotal) + '</b>'
      + (cardTotal ? ' (카드분 ' + won(cardTotal) + ' 제외한 출금 ' + won(cashTotal) + ')' : '')
      + '<br>출금 완료 <span class="ok">' + cashItems.filter(function (x) { return x.paid; }).length + '건 · ' + won(paidAll) + '</span>'
      + ' · 남은 출금 예정 <span class="wait">' + won(cashTotal - paidAll) + '</span>';
    $('fixedPaidBar').style.width = (cashTotal > 0 ? Math.round((paidAll / cashTotal) * 100) : 0) + '%';
  }

  function syncFixedPaidUI(id, paid) {
    $$('[data-fixed-paid="' + id + '"]').forEach(function (cb) {
      cb.checked = paid;
      var row = cb.closest('.fixed-check-item') || cb.closest('.entry-item');
      if (row) row.classList.toggle('is-paid', paid);
      var lab = cb.closest('.fixed-check');
      if (lab) lab.classList.toggle('is-paid', paid);
    });
    $$('.entry-item[data-fixed="' + id + '"]').forEach(function (row) {
      var pill = row.querySelector('.pill.paid, .pill.planned');
      if (pill) {
        pill.className = 'pill ' + (paid ? 'paid' : 'planned');
        pill.textContent = paid ? '출금 완료' : '출금 예정';
      }
    });
    renderSummary();
    updateFixedNumbers();
  }

  function renderWeeks() {
    var mk = ui.month;
    var weeks = periodWeeks(mk);
    var budget = variableBudget(mk);
    var perWeek = budget > 0 ? budget / weeks.length : 0;
    var T = totals(mk);

    $('weekBadge').textContent = weeks.length + '주';
    $('weekHead').innerHTML = '이번 기간은 <b>' + weeks.length + '주</b>입니다. 비고정비 목표 <b>' + won(budget) + '</b>'
      + (perWeek ? ' ÷ ' + weeks.length + '주 = 주당 <b>' + won(Math.round(perWeek)) + '</b>' : '')
      + ' · 이번 기간 비고정비 <b>' + won(T.variable) + '</b>';

    var html = weeks.map(function (w) {
      var spent = 0;
      state.tx.forEach(function (t) {
        if (t.type !== 'expense') return;
        if (settleTx(t)) return;   // 고정지출·카드 대금으로 이미 잡힌 내역
        if (t.date >= isoOf(w.start) && t.date <= isoOf(w.end)) spent += t.amount;
      });
      var remain = perWeek - spent;
      var pct = perWeek > 0 ? (spent / perWeek) * 100 : 0;
      var over = perWeek > 0 && spent > perWeek;
      var label = (w.start.getMonth() + 1) + '/' + w.start.getDate() + '~' + (w.end.getMonth() + 1) + '/' + w.end.getDate();
      var isNow = todayISO() >= isoOf(w.start) && todayISO() <= isoOf(w.end);
      return '<li class="week-row' + (isNow ? ' is-now' : '') + '">'
        + '<div class="week-top"><span class="week-name">' + w.no + '주<small>' + label + '</small></span>'
        + '<span class="week-amt"><b>' + won(spent) + '</b>' + (perWeek ? ' / ' + won(Math.round(perWeek)) : '') + '</span></div>'
        + (perWeek ? '<div class="week-bar"><i class="' + (over ? 'is-over' : '') + '" style="width:' + Math.min(100, Math.max(0, pct)).toFixed(1) + '%"></i></div>' : '')
        + '<div class="week-foot"><span>' + (perWeek ? (over ? '<span class="over">' + won(-remain) + ' 초과</span>' : '<span class="ok">' + won(remain) + ' 남음</span>') : '주간 예산 없음 · 목표를 설정하세요') + '</span>'
        + '<span>' + (isNow ? '이번 주' : '') + '</span></div>'
        + '</li>';
    }).join('');
    $('weekList').innerHTML = html;
  }

  /* ── 예비비 ───────────────────────────────────────── */
  function reserveList() {
    var y = ui.month.slice(0, 4);
    if (!state.reserve[y]) state.reserve[y] = [];
    return state.reserve[y];
  }

  function renderReserve() {
    var y = ui.month.slice(0, 4);
    var list = reserveList();
    var totalBudget = list.reduce(function (a, p) { return a + p.budget; }, 0);
    var totalUsed = list.reduce(function (a, p) { return a + p.logs.reduce(function (b, l) { return b + l.amount; }, 0); }, 0);
    $('reserveBadge').textContent = won(totalBudget) + ' 중 ' + won(totalUsed) + ' 사용';
    $('reserveEmpty').hidden = list.length > 0;
    $('reserveList').innerHTML = list.map(function (p) {
      var used = p.logs.reduce(function (a, l) { return a + l.amount; }, 0);
      var pct = p.budget > 0 ? (used / p.budget) * 100 : 0;
      var over = p.budget > 0 && used > p.budget;
      var logs = p.logs.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 4).map(function (l) {
        return '<li><span>' + escapeHtml(l.date.slice(5).replace('-', '.')) + ' · ' + escapeHtml(l.memo || '지출') + '</span><b>' + won(l.amount) + '</b>'
          + '<button type="button" class="log-del" data-reserve-log-del="' + escapeHtml(p.id) + '|' + escapeHtml(l.id) + '" aria-label="이 지출 삭제">×</button></li>';
      }).join('');
      return '<li class="reserve-item">'
        + '<div class="rec-top"><span class="rec-name">' + escapeHtml(p.name) + '<small>연간 예산 ' + won(p.budget) + ' · ' + y + '년</small></span>'
        + '<span class="rec-amt">' + won(Math.max(0, p.budget - used)) + '<small>' + (over ? '초과 ' + won(used - p.budget) : '남음') + '</small></span></div>'
        + '<div class="budget-bar"><i class="' + (over ? 'is-over' : '') + '" style="width:' + Math.min(100, Math.max(0, pct)).toFixed(1) + '%"></i></div>'
        + '<div class="budget-foot"><span>' + Math.round(pct) + '% 사용 · ' + won(used) + ' / ' + won(p.budget) + '</span><span>잔액 ' + won(Math.max(0, p.budget - used)) + '</span></div>'
        + (logs ? '<ul class="reserve-logs">' + logs + '</ul>' : '')
        + '<div class="rec-actions">'
        + '<button type="button" class="mini-btn" data-reserve-edit="' + escapeHtml(p.id) + '">예산 수정</button>'
        + '<button type="button" class="mini-btn" data-reserve-spend="' + escapeHtml(p.id) + '">지출 기록</button>'
        + '<button type="button" class="mini-btn del" data-reserve-del="' + escapeHtml(p.id) + '">삭제</button>'
        + '</div></li>';
    }).join('');
  }

  /* ── 카드 ─────────────────────────────────────────── */
  function renderCards() {
    var mk = ui.month;
    var bills = cardBills(mk);
    $('cardBadge').textContent = state.cards.length + '장';

    var nextMk = addMonths(mk, 1);
    var entryN = bills.items.filter(function (b) { return b.source === 'entry'; }).length;
    $('billSummary').innerHTML = (bills.total
      ? '<div class="bill-box"><b>이번 기간 전월 카드대금 ' + won(bills.total) + '</b>'
        + '출금 완료 ' + bills.items.filter(function (b) { return b.paid; }).length + '건 · ' + won(bills.paidTotal)
        + ' · 남은 출금 예정 ' + won(bills.total - bills.paidTotal) + ' (카드사별 결제일 기준)'
        + (entryN ? '<br>‘신용카드 대금’으로 입력한 실제 대금 <b>' + entryN + '건</b>을 그대로 반영했습니다. 변동 지출과는 중복 합산하지 않습니다.' : '')
        + '</div>'
      : '<div class="bill-box is-empty"><b>이번 기간에 청구되는 전월 카드대금이 없습니다.</b>이번 기간에 카드로 쓴 금액은 다음 기간(' + nextMk + ') 결제일에 출금 예정으로 넘어갑니다.</div>')
      + installmentsHtml();

    $('cardList').innerHTML = state.cards.map(function (c) {
      var spent = spendByInstrument(mk, c.id);
      var pct = c.required > 0 ? (spent / c.required) * 100 : 0;
      var over = c.required > 0 && spent >= c.required;
      var nb = billDateFor(mk, c.payDay);
      var bill = spendByInstrument(mk, c.id);
      var due = bills.items.filter(function (b) { return b.cardId === c.id; })[0];
      return '<li class="card-live">'
        + '<div class="rec-top"><span class="rec-name">' + escapeHtml(c.name) + '<small>매월 ' + c.payDay + '일 결제</small></span>'
        + '<span class="rec-amt">' + (c.required ? Math.round(pct) + '%' : '실적 미설정') + '<small>' + (c.required ? won(c.required) + ' 필요' : '') + '</small></span></div>'
        + (c.required ? '<div class="budget-bar"><i class="' + (over ? 'is-saving' : '') + '" style="width:' + Math.min(100, Math.max(0, pct)).toFixed(1) + '%"></i></div>' : '')
        + '<div class="card-foot"><span>' + (over ? '<span class="ok">실적 달성 · ' + won(spent) + '</span>' : won(spent) + ' / ' + won(c.required)) + '</span><span>' + (c.required ? won(Math.max(0, c.required - spent)) + ' 남음' : '') + '</span></div>'
        + '<div class="card-bill">이번 달 사용 <b>' + won(spent) + '</b> → <span class="next">' + nb.getFullYear() + '.' + pad2(nb.getMonth() + 1) + '.' + pad2(nb.getDate()) + ' ' + won(bill) + ' 출금 예정</span>'
        + (due ? '<div class="paid-line' + (due.paid ? ' is-paid' : '') + (due.source === 'entry' ? ' is-auto' : '') + '"><input type="checkbox"' + (due.source === 'entry' ? ' checked disabled' : ' data-bill-paid="' + escapeHtml(c.id) + '"' + (due.paid ? ' checked' : '')) + '><span>'
          + (due.source === 'entry' ? '입력한 실제 대금 ' + won(due.amount) + ' · ' + due.date.slice(5).replace('-', '.') + ' 출금' : '전월 사용 ' + won(due.amount) + ' · ' + due.date.slice(5).replace('-', '.') + ' 출금' + (due.paid ? ' 완료' : ' 예정'))
          + '</span>' + (due.extra || due.source === 'entry' ? '' : '<button type="button" class="bill-adj" data-bill-adjust="' + escapeHtml(c.id) + '">보정</button>') + '</div>' : '')
        + '</div>'
        + '<div class="rec-actions">'
        + '<button type="button" class="mini-btn" data-card-edit="' + escapeHtml(c.id) + '">수정</button>'
        + '<button type="button" class="mini-btn del" data-card-del="' + escapeHtml(c.id) + '">삭제</button>'
        + '</div></li>';
    }).join('');
    $('cardEmpty').hidden = state.cards.length > 0;

    var items = bills.items;
    $('paydayBadge').textContent = items.length ? items.length + '건 · ' + won(bills.total) : '이번 기간';
    $('paydayList').innerHTML = items.map(function (b) {
      var dd = dday(b.date);
      var cls = dd < 0 ? 'is-past' : dd <= 3 ? 'is-soon' : '';
      var ddText = dd === 0 ? '오늘' : dd > 0 ? 'D-' + dd : '지남';
      return '<li class="payday-item' + (b.source === 'entry' ? ' is-auto' : '') + '">'
        + '<span class="pd-name">' + escapeHtml(b.name) + '<span class="pd-day"> · ' + escapeHtml(String(b.date).slice(5).replace('-', '.')) + (b.source === 'entry' ? ' 입력 · 실제 대금' : ' 결제 · 전월 사용') + '</span></span>'
        + '<span class="pd-dday ' + cls + '">' + ddText + '</span>'
        + '<b class="mono">' + won(b.amount) + '</b>'
        + '</li>';
    }).join('');
    $('paydayEmpty').hidden = items.length > 0;
  }

  /* ── 연간·순자산 ───────────────────────────────────── */
  function renderAnnual() {
    var y = ui.year;
    if (!y) { y = Number(ui.month.slice(0, 4)); ui.year = y; }
    $('annualYear').textContent = y + '년';
    var rowsHtml = '', sumIncome = 0, sumExpense = 0, sumSaving = 0, sumCash = 0;
    for (var m = 1; m <= 12; m++) {
      var mk = y + '-' + pad2(m);
      var T = totals(mk);
      sumIncome += T.income; sumExpense += T.expense; sumSaving += T.saving; sumCash += T.cashOut;
      var rate = T.income > 0 ? (T.saving / T.income) * 100 : 0;
      rowsHtml += '<tr class="is-goto' + (mk === ui.month ? ' is-current' : '') + '" data-goto-mk="' + mk + '">'
        + '<td>' + m + '월</td>'
        + '<td class="num">' + numText(T.income) + '</td>'
        + '<td class="num">' + numText(T.expense) + '</td>'
        + '<td class="num cf-cell' + (T.cashOut ? '' : ' is-zero') + '">' + numText(T.cashOut) + '</td>'
        + '<td class="num">' + numText(T.saving) + '</td>'
        + '<td class="num rate-cell' + (rate > 0 ? '' : ' is-zero') + '">' + Math.round(rate) + '%</td>'
        + '</tr>';
    }
    $('annualRows').innerHTML = rowsHtml;
    $('annualIncome').textContent = won(sumIncome);
    var saveGoalYear = 0;
    for (var gm = 1; gm <= 12; gm++) {
      var gmk = y + '-' + pad2(gm);
      catsByType('saving').forEach(function (c) { saveGoalYear += budgetFor(gmk, c.id); });
    }
    $('annualSub').textContent = '지출(소비) ' + won(sumExpense) + ' · 통장 출금 ' + won(sumCash)
      + ' · 저축 ' + won(sumSaving) + (saveGoalYear ? ' (목표 ' + won(saveGoalYear) + ' · ' + Math.round((sumSaving / saveGoalYear) * 100) + '%)' : '');
    $('annualRate').textContent = (sumIncome > 0 ? Math.round((sumSaving / sumIncome) * 100) : 0) + '%';
  }

  function netMonths(y) {
    var map = {};
    state.assets.forEach(function (a) {
      if (a.month.slice(0, 4) !== String(y)) return;
      if (!map[a.month]) map[a.month] = { month: a.month, asset: 0, debt: 0 };
      if (a.kind === 'debt') map[a.month].debt += a.amount;
      else map[a.month].asset += a.amount;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.month.localeCompare(b.month); });
  }

  function renderNet() {
    var y = ui.year;
    var months = netMonths(y);
    if (!months.length) {
      $('netBadge').textContent = '기록 전';
      $('netSummary').innerHTML = '<div><span>자산</span><strong>0원</strong></div><div><span>부채</span><strong>0원</strong></div><div class="net-total"><span>순자산</span><strong>0원</strong></div>';
      $('netRows').innerHTML = '<tr class="rank-none"><td colspan="4">이 해에 기록한 순자산이 없습니다.</td></tr>';
    } else {
      var last = months[months.length - 1];
      var prev = months.length > 1 ? months[months.length - 2] : null;
      var net = last.asset - last.debt;
      var delta = prev ? net - (prev.asset - prev.debt) : 0;
      $('netBadge').textContent = last.month + (prev ? (delta >= 0 ? ' · +' + numText(delta) + '원' : ' · -' + numText(-delta) + '원') : '');
      $('netSummary').innerHTML = '<div><span>자산</span><strong>' + numText(last.asset) + '</strong></div>'
        + '<div><span>부채</span><strong>' + numText(last.debt) + '</strong></div>'
        + '<div class="net-total"><span>순자산</span><strong>' + numText(net) + '</strong></div>';
      $('netRows').innerHTML = months.map(function (m) {
        var n = m.asset - m.debt;
        return '<tr><td>' + m.month.slice(2) + '</td><td class="num">' + numText(m.asset) + '</td><td class="num">' + numText(m.debt) + '</td><td class="num">' + numText(n) + '</td></tr>';
      }).join('');
    }

    var list = state.assets.filter(function (a) { return a.month.slice(0, 4) === String(y); })
      .sort(function (a, b) { return b.month.localeCompare(a.month) || a.name.localeCompare(b.name); });
    $('assetList').innerHTML = list.map(function (a) {
      return '<li class="asset-item' + (a.kind === 'debt' ? ' is-debt' : '') + '">'
        + '<div class="rec-top"><span class="rec-name">' + escapeHtml(a.name) + '<small>' + a.month + ' · ' + (a.kind === 'debt' ? '부채' : '자산') + '</small></span>'
        + '<span class="rec-amt">' + won(a.amount) + '</span></div>'
        + '<div class="rec-actions"><button type="button" class="mini-btn del" data-asset-del="' + escapeHtml(a.id) + '">삭제</button></div></li>';
    }).join('');
  }

  /* ── 설정 ─────────────────────────────────────────── */
  function renderSettings() {
    var s = state.settings;
    var sd = $('setStartDay');
    if (!sd.options.length) {
      var opt = '';
      for (var i = 1; i <= 28; i++) opt += '<option value="' + i + '">매월 ' + i + '일</option>';
      sd.innerHTML = opt;
    }
    sd.value = String(s.startDay);
    if ($('setSalary').value !== formatAmount(s.salary)) $('setSalary').value = formatAmount(s.salary);
    $('setSideAuto').checked = !!s.sideAuto;
    $('setSideStatus').value = s.sideStatus;
    if ($('setCarryOver')) $('setCarryOver').checked = s.carryOver !== false;
    if ($('setCarryStartMonth')) $('setCarryStartMonth').value = s.carryStartMonth || '';
    if ($('setOpeningBalance')) {
      var obText = s.openingBalance > 0 ? formatAmount(s.openingBalance) : '';
      if ($('setOpeningBalance').value !== obText) $('setOpeningBalance').value = obText;
    }

    $('methodCount').textContent = state.methods.length + '개';
    $('methodList').innerHTML = state.methods.map(function (m) {
      return '<li class="chip-item">' + escapeHtml(m.name)
        + '<span class="fixed-tag' + (m.bucket === 'check' ? ' over' : '') + '">' + (m.bucket === 'check' ? '체크카드' : '현금·이체') + '</span>'
        + (m.id === 'cash' ? '' : '<button type="button" data-method-del="' + escapeHtml(m.id) + '" aria-label="' + escapeHtml(m.name) + ' 삭제">×</button>')
        + '</li>';
    }).join('');

    $('catCount').textContent = state.categories.length + '개';
    $('catManage').innerHTML = state.categories.map(function (c) {
      var subs = c.subs.map(function (sub) {
        return '<span class="cat-sub">' + escapeHtml(sub) + '<button type="button" data-sub-del="' + escapeHtml(c.id) + '|' + escapeHtml(sub) + '" aria-label="' + escapeHtml(sub) + ' 삭제">×</button></span>';
      }).join('');
      return '<details class="cat-block"><summary>' + escapeHtml(c.name) + '<span class="cat-type">' + TYPE_LABEL[c.type] + '</span></summary>'
        + '<div class="cat-body">'
        + '<div class="cat-subs">' + (subs || '<span class="cat-sub">소분류 없음</span>') + '</div>'
        + '<div class="cat-actions"><input type="text" maxlength="20" data-sub-input="' + escapeHtml(c.id) + '" placeholder="소분류 추가" aria-label="' + escapeHtml(c.name) + ' 소분류"><button type="button" class="ghost-btn" data-sub-add="' + escapeHtml(c.id) + '">추가</button>'
        + '<button type="button" class="ghost-btn cat-del" data-cat-del="' + escapeHtml(c.id) + '">대분류 삭제</button></div>'
        + '</div></details>';
    }).join('');

    $('tagCount').textContent = state.tags.length + '개';
    $('tagList').innerHTML = state.tags.map(function (t) {
      return '<li class="chip-item">' + escapeHtml(t) + '<button type="button" data-tag-del="' + escapeHtml(t) + '" aria-label="' + escapeHtml(t) + ' 삭제">×</button></li>';
    }).join('');

    $('appVersion').textContent = VERSION;
  }

  /* ── 헤더 ─────────────────────────────────────────── */
  function renderHeader() {
    var mk = ui.month;
    var r = periodRange(mk);
    var weeks = periodWeeks(mk).length;
    $('monthLabel').textContent = mk;
    $('periodNote').textContent = (r.start.getMonth() + 1) + '/' + pad2(r.start.getDate()) + ' ~ ' + (r.end.getMonth() + 1) + '/' + pad2(r.end.getDate())
      + ' · ' + periodDays(mk) + '일 · ' + weeks + '주'
      + (state.settings.startDay !== 1 ? ' (시작일 ' + state.settings.startDay + '일)' : '');
    $$('#tabBar button').forEach(function (b) {
      var on = b.getAttribute('data-tab') === ui.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('section.panel').forEach(function (p) {
      var on = p.id === 'panel-' + ui.tab;
      p.hidden = !on;
      p.classList.toggle('is-active', on);
    });
    $$('.subpanel').forEach(function (sp) {
      var on = sp.getAttribute('data-group') === ui.tab && sp.getAttribute('data-sub') === ui.sub[ui.tab];
      sp.hidden = !on;
      sp.classList.toggle('is-active', on);
    });
    $$('.subtabs button').forEach(function (b) {
      var on = b.getAttribute('data-group') === ui.tab && b.getAttribute('data-sub') === ui.sub[ui.tab];
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function render() {
    resetSettleMemo();
    renderHeader();
    renderSummary();
    renderCalendar();
    renderEntries();
    renderFixed();
    renderWeeks();
    renderReserve();
    renderCards();
    renderAnnual();
    renderNet();
    renderReport();
    renderSettings();
    refreshPasteBtn();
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
    var sheetOpen = $('editSheet') && !$('editSheet').hidden;
    document.body.style.overflow = sheetOpen ? 'hidden' : '';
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

  /* ── 시트(모달) ────────────────────────────────────── */
  function field(label, name, type, value, full, attrs) {
    return '<label class="sheet-field' + (full ? ' full' : '') + '"><span>' + escapeHtml(label) + '</span>'
      + '<input type="' + type + '" name="' + name + '" value="' + escapeHtml(value == null ? '' : value) + '" ' + (attrs || '') + '></label>';
  }
  function moneyField(label, name, value, full, attrs) {
    return '<label class="sheet-field' + (full ? ' full' : '') + '"><span class="field-head"><span>' + escapeHtml(label) + '</span>'
      + '<button type="button" class="calc-btn" data-calc-btn aria-label="' + escapeHtml(label) + ' 계산기">계산</button></span>'
      + '<span class="money-field"><input type="text" name="' + name + '" data-money="1" inputmode="numeric" autocomplete="off" value="' + escapeHtml(formatAmount(value)) + '" ' + (attrs || '') + '>'
      + '<span class="money-unit" aria-hidden="true">원</span></span></label>';
  }
  function selectField(label, name, optionsHtml, full, attrs) {
    return '<label class="sheet-field' + (full ? ' full' : '') + '"><span>' + escapeHtml(label) + '</span><select name="' + name + '" autocomplete="off" ' + (attrs || '') + '>' + optionsHtml + '</select></label>';
  }

  /* 소분류 선택칸 — 고른 대분류(catId)의 소분류만 넣습니다.
     다른 대분류의 소분류나 브라우저가 기억한 입력 기록이 섞이지 않도록 자유 입력(input) 대신 select 로 받습니다.
     예전 기록의 소분류가 지금 그 대분류 목록에 없으면 맨 위에 그 값 하나만 남겨 저장할 때 값이 사라지지 않게 합니다.
     마지막에 ‘＋ 새 소분류’를 두어 목록에 없는 소분류도 직접 적을 수 있게 합니다. */
  var SUB_NEW = '__new__';
  function subOptionsHtml(cat, current, keepLegacy) {
    var subs = (cat && cat.subs) ? cat.subs.slice() : [];
    var cur = String(current == null ? '' : current);
    var html = '<option value="">(소분류 없음)</option>';
    if (keepLegacy && cur && subs.indexOf(cur) < 0) {
      html += '<option value="' + escapeHtml(cur) + '" selected>' + escapeHtml(cur) + ' (이전 값)</option>';
    }
    subs.forEach(function (s) {
      html += '<option value="' + escapeHtml(s) + '"' + (s === cur ? ' selected' : '') + '>' + escapeHtml(s) + '</option>';
    });
    html += '<option value="' + SUB_NEW + '">＋ 새 소분류 직접 입력</option>';
    return html;
  }
  /* 대분류·소분류 칸은 버튼(트리거)으로 보여 주고, 실제 값은 숨긴 <select> 에 그대로 담아
     저장·검증 코드와 기존 데이터 구조를 바꾸지 않습니다. 누르면 2단계 카테고리 선택 시트가 열립니다. */
  function catPickTriggerHtml(name, valueText, empty) {
    return '<button type="button" class="cat-pick-trigger" data-cat-pick="' + name + '" aria-haspopup="dialog">'
      + '<span class="cat-pick-value' + (empty ? ' is-empty' : '') + '" data-cat-pick-value="' + name + '">' + escapeHtml(valueText) + '</span>'
      + '<span class="cat-pick-arrow" aria-hidden="true">›</span></button>';
  }
  function catSelectField(label, name, optionsHtml, currentCatId, full, attrs) {
    var cat = findCat(currentCatId);
    return '<div class="sheet-field' + (full === false ? '' : ' full') + '">'
      + '<span>' + escapeHtml(label) + '</span>'
      + catPickTriggerHtml(name, cat ? cat.name : '대분류 선택', !cat)
      + '<select name="' + name + '" autocomplete="off" hidden ' + (attrs || '') + '>' + optionsHtml + '</select></div>';
  }
  function subSelectField(cat, current) {
    var cur = String(current == null ? '' : current);
    return '<div class="sheet-field full"><span>소분류</span>'
      + catPickTriggerHtml('sub', cur || '(소분류 없음)', !cur)
      + '<select name="sub" autocomplete="off" hidden data-sub-select>' + subOptionsHtml(cat, current, true) + '</select></div>'
      + '<label class="sheet-field full" data-sub-new hidden><span>' + (cat ? escapeHtml(cat.name) + ' · ' : '') + '새 소분류</span>'
      + '<input type="text" name="subNew" maxlength="20" autocomplete="off" placeholder="예: 피클"></label>';
  }
  /* 대분류를 바꿀 때 소분류 목록을 그 대분류의 소분류들로 다시 채웁니다. */
  function syncSubSelect(catSel) {
    if (!catSel) return;
    var subSel = $('sheetFields').querySelector('select[name="sub"]');
    var newField = $('sheetFields').querySelector('[data-sub-new]');
    if (!subSel) return;
    var cat = findCat(catSel.value);
    subSel.innerHTML = subOptionsHtml(cat, '', false);
    subSel.value = '';
    syncSubNewField(subSel, newField);
    if (newField) {
      var span = newField.querySelector('span');
      if (span) span.textContent = (cat ? cat.name + ' · ' : '') + '새 소분류';
    }
  }
  function syncSubNewField(subSel, newField) {
    if (!subSel || !newField) return;
    var on = subSel.value === SUB_NEW;
    newField.hidden = !on;
    var input = newField.querySelector('input');
    if (!on && input) input.value = '';
  }
  /* 열린 시트(#sheetFields)의 대분류·소분류를 연결합니다 — 대분류를 바꾸면 소분류 목록이 바로 갱신됩니다. */
  function wireSubSelectInSheet() {
    var catSel = $('sheetFields').querySelector('select[name="catId"]');
    var subSel = $('sheetFields').querySelector('select[name="sub"]');
    var newField = $('sheetFields').querySelector('[data-sub-new]');
    if (catSel) catSel.addEventListener('change', function () { syncSubSelect(catSel); });
    if (subSel) subSel.addEventListener('change', function () {
      syncSubNewField(subSel, newField);
      if (subSel.value === SUB_NEW) {
        var input = newField && newField.querySelector('input');
        if (input) setTimeout(function () { try { input.focus(); } catch (e) { /* 무시 */ } }, 30);
      }
    });
  }
  function pickSubValue(v) {
    return String(v.sub === SUB_NEW ? (v.subNew || '') : (v.sub || '')).trim().slice(0, 20);
  }

  function openSheet(title, html, onSubmit) {
    $('sheetTitle').textContent = title;
    $('sheetFields').innerHTML = html;
    $$('#sheetFields input[data-money]').forEach(function (i) { attachMoneyFormat(i); });
    $$('#sheetFields [data-cat-pick]').forEach(function (b) {
      b.addEventListener('click', function () { openSheetCatPicker(b.getAttribute('data-cat-pick')); });
    });
    $('editSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    sheetSubmit = onSubmit;
    var first = $('sheetFields').querySelector('input,select');
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { /* 무시 */ } }, 60);
  }
  function closeSheet() {
    $('editSheet').hidden = true;
    document.body.style.overflow = '';
    sheetSubmit = null;
    editInsCtx = null;
    editInsDefault = 1;
  }
  function sheetData() {
    var form = $('sheetForm');
    var data = {};
    $$('input,select', form).forEach(function (el) {
      if (!el.name) return;
      data[el.name] = el.value;
    });
    return data;
  }

  /* ── 2단계 카테고리 선택 시트 ──────────────────────────
     대분류를 한 번 누르면 그 대분류에 맞는 소분류 목록으로 바로 넘어갑니다.
     · 1단계: 지금 구분(지출/수입/저축)에 맞는 대분류 목록
     · 2단계: ‘← 대분류 다시 고르기’ + 고른 대분류 이름 + 그 대분류의 소분류 목록
     소분류를 누르면 값이 반영되고 닫힙니다. ‘＋ 새 소분류 직접 입력’은 그 자리에서 추가·선택합니다. */
  var catPick = null;

  function catPickGroupsForAdd(type) {
    if (type === 'expense') {
      return [{ label: '비고정비', cats: catsByType('variable') }, { label: '고정비', cats: catsByType('fixed') }];
    }
    return [{ label: null, cats: catsByType(type) }];
  }
  function catPickGroupsForSheet(fixedOnly) {
    var order = fixedOnly ? ['fixed', 'saving'] : ['variable', 'fixed', 'saving', 'income'];
    var labels = { variable: '비고정비', fixed: '고정비', saving: fixedOnly ? '고정저축' : '저축', income: '수입' };
    return order.map(function (t) { return { label: labels[t], cats: catsByType(t) }; })
      .filter(function (g) { return g.cats.length; });
  }

  function openCatPicker(cfg) {
    var root = $('catPicker');
    if (!root) return;
    catPick = {
      groups: cfg.groups || [],
      catId: cfg.catId || '',
      sub: String(cfg.sub == null ? '' : cfg.sub),
      keepLegacy: !!cfg.keepLegacy,
      onCommit: cfg.onCommit,
      restoreFocus: document.activeElement
    };
    var step = (cfg.startStep === 2 && findCat(catPick.catId)) ? 2 : 1;
    pickNewHide();
    root.hidden = false;
    document.body.style.overflow = 'hidden';
    renderCatPick(step, 0);
  }

  function closeCatPicker() {
    var root = $('catPicker');
    if (!root || root.hidden) return;
    root.hidden = true;
    pickNewHide();
    var restore = catPick && catPick.restoreFocus;
    catPick = null;
    /* 편집 시트 위에 겹쳐 열렸을 때는 시트가 아직 열려 있으므로 본문 스크롤 잠금을 풀지 않습니다. */
    if ($('editSheet').hidden) document.body.style.overflow = '';
    if (restore && restore.focus) { try { restore.focus(); } catch (e) { /* 무시 */ } }
  }

  function pickNewHide() {
    var box = $('catPickNew');
    if (box) box.hidden = true;
    var inp = $('catPickNewInput');
    if (inp) inp.value = '';
  }
  function pickNewOpen() {
    var box = $('catPickNew');
    if (!box) return;
    box.hidden = false;
    var inp = $('catPickNewInput');
    if (inp) {
      inp.value = '';
      setTimeout(function () { try { inp.focus(); } catch (e) { /* 무시 */ } }, 30);
    }
    try { box.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 무시 */ }
  }

  function renderCatPick(step, dir) {
    if (!catPick) return;
    var title = $('catPickTitle');
    var crumb = $('catPickCrumb');
    var back = $('catPickBack');
    var list = $('catPickList');
    if (!list) return;
    pickNewHide();
    var html = '';
    if (step === 2) {
      var cat = findCat(catPick.catId);
      if (!cat) { renderCatPick(1, -1); return; }
      var cur = catPick.sub;
      var legacy = catPick.keepLegacy && cur && cat.subs.indexOf(cur) < 0;
      title.textContent = cat.name;
      crumb.hidden = false;
      crumb.textContent = '소분류 선택 · ' + (TYPE_LABEL[cat.type] || '');
      back.hidden = false;
      html += '<button type="button" class="catpick__item catpick__item--none' + (cur === '' ? ' is-current' : '') + '" data-cat-sub="">'
        + '<span class="catpick__name">(소분류 없음)</span>'
        + (cur === '' ? '<span class="catpick__check" aria-hidden="true">✓</span>' : '') + '</button>';
      if (legacy) {
        html += '<button type="button" class="catpick__item is-current" data-cat-sub="' + escapeHtml(cur) + '">'
          + '<span class="catpick__name">' + escapeHtml(cur) + '</span>'
          + '<span class="catpick__meta">이전 값</span>'
          + '<span class="catpick__check" aria-hidden="true">✓</span></button>';
      }
      cat.subs.forEach(function (s) {
        var on = s === cur;
        html += '<button type="button" class="catpick__item' + (on ? ' is-current' : '') + '" data-cat-sub="' + escapeHtml(s) + '">'
          + '<span class="catpick__name">' + escapeHtml(s) + '</span>'
          + (on ? '<span class="catpick__check" aria-hidden="true">✓</span>' : '') + '</button>';
      });
      html += '<button type="button" class="catpick__item catpick__item--new" data-cat-sub-new="1">'
        + '<span class="catpick__name">＋ 새 소분류 직접 입력</span></button>';
    } else {
      title.textContent = '대분류 선택';
      crumb.hidden = true;
      back.hidden = true;
      var firstGroup = true;
      catPick.groups.forEach(function (g) {
        if (!g.cats || !g.cats.length) return;
        if (g.label) html += '<div class="catpick__group' + (firstGroup ? ' is-first' : '') + '">' + escapeHtml(g.label) + '</div>';
        firstGroup = false;
        g.cats.forEach(function (c) {
          var on = c.id === catPick.catId;
          html += '<button type="button" class="catpick__item' + (on ? ' is-current' : '') + '" data-cat-id="' + escapeHtml(c.id) + '">'
            + '<span class="catpick__name">' + escapeHtml(c.name) + '</span>'
            + '<span class="catpick__meta">' + ((c.subs && c.subs.length) ? '소분류 ' + c.subs.length : '소분류 없음') + '</span>'
            + (on ? '<span class="catpick__check" aria-hidden="true">✓</span>' : '<span class="catpick__chev" aria-hidden="true">›</span>')
            + '</button>';
        });
      });
      if (!html) html = '<p class="catpick__empty">고를 수 있는 대분류가 없습니다. ‘+ 추가’로 먼저 만들어 주세요.</p>';
    }
    list.innerHTML = html;
    list.classList.remove('anim-fwd', 'anim-back');
    if (dir) {
      void list.offsetWidth;
      list.classList.add(dir > 0 ? 'anim-fwd' : 'anim-back');
    }
    var panel = list.parentNode;
    if (panel && panel.scrollTop) panel.scrollTop = 0;
    var focusEl = list.querySelector('.catpick__item.is-current') || list.querySelector('.catpick__item');
    if (focusEl) setTimeout(function () { try { focusEl.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }, 30);
  }

  function pickCat(catId) {
    if (!catPick) return;
    if (catPick.catId !== catId) catPick.sub = '';
    catPick.catId = catId;
    renderCatPick(2, 1);
  }

  function commitCatPick(sub) {
    if (!catPick) return;
    var cat = findCat(catPick.catId);
    if (!cat) return;
    var onCommit = catPick.onCommit;
    var val = String(sub == null ? '' : sub).trim().slice(0, 20);
    closeCatPicker();
    if (onCommit) onCommit(cat, val);
  }

  function addCatPickSub() {
    if (!catPick) return;
    var cat = findCat(catPick.catId);
    if (!cat) return;
    var inp = $('catPickNewInput');
    var name = inp ? inp.value.trim().slice(0, 20) : '';
    if (!name) { toast('새 소분류 이름을 입력해 주세요.'); if (inp) inp.focus(); return; }
    var isNew = cat.subs.indexOf(name) < 0;
    var catLabel = cat.name;
    if (isNew) cat.subs.push(name);
    commitCatPick(name);
    if (isNew) {
      toast('‘' + catLabel + '’에 소분류 ‘' + name + '’을(를) 추가했습니다.');
      render();
    }
  }

  /* 입력 폼(+추가 폼)의 대분류·소분류 트리거를 엽니다. */
  function openAddCatPicker(startStep) {
    var type = ui.addType === 'income' ? 'income' : ui.addType === 'saving' ? 'saving' : 'expense';
    openCatPicker({
      groups: catPickGroupsForAdd(type),
      catId: $('inCat').value,
      sub: $('inSub').value === SUB_NEW ? '' : $('inSub').value,
      keepLegacy: false,
      startStep: startStep || 1,
      onCommit: function (cat, sub) {
        $('inCat').value = cat.id;
        syncAddForm();
        var subSel = $('inSub');
        subSel.innerHTML = subOptionsHtml(cat, sub, false);
        subSel.value = sub || '';
        var subNew = $('inSubNew');
        if (subNew) { subNew.hidden = true; subNew.value = ''; }
        syncCatTriggers();
      }
    });
  }

  /* 입력 폼의 대분류·소분류 버튼 글자를 숨긴 <select> 값과 맞춥니다. */
  function syncCatTriggers() {
    var catVal = $('inCatValue');
    if (catVal) {
      var cat = findCat($('inCat').value);
      catVal.textContent = cat ? cat.name : '대분류 선택';
      catVal.classList.toggle('is-empty', !cat);
    }
    var subVal = $('inSubValue');
    if (subVal) {
      var v = $('inSub').value;
      var txt;
      if (v === SUB_NEW) {
        var typed = (($('inSubNew') && $('inSubNew').value) || '').trim();
        txt = typed ? typed + ' (새 소분류)' : '새 소분류 직접 입력';
      } else {
        txt = v || '(소분류 없음)';
      }
      subVal.textContent = txt;
      subVal.classList.toggle('is-empty', !v || v === SUB_NEW);
    }
  }

  /* 편집 시트(#sheetFields)의 대분류·소분류 트리거 — 2단계 선택 시트를 엽니다. */
  function openSheetCatPicker(name) {
    var fields = $('sheetFields');
    if (!fields) return;
    var catSel = fields.querySelector('select[name="catId"]');
    var subSel = fields.querySelector('select[name="sub"]');
    if (!catSel || !subSel) return;
    var fixedOnly = catSel.getAttribute('data-cat-scope') === 'fixed';
    openCatPicker({
      groups: catPickGroupsForSheet(fixedOnly),
      catId: catSel.value,
      sub: subSel.value === SUB_NEW ? '' : subSel.value,
      keepLegacy: true,
      startStep: name === 'sub' ? 2 : 1,
      onCommit: function (cat, sub) {
        catSel.value = cat.id;
        subSel.innerHTML = subOptionsHtml(cat, sub, true);
        subSel.value = sub || '';
        syncSubNewField(subSel, fields.querySelector('[data-sub-new]'));
        updateSheetPickLabels();
      }
    });
  }
  function updateSheetPickLabels() {
    var fields = $('sheetFields');
    if (!fields) return;
    var catSel = fields.querySelector('select[name="catId"]');
    var subSel = fields.querySelector('select[name="sub"]');
    if (!catSel || !subSel) return;
    var cat = findCat(catSel.value);
    var catVal = fields.querySelector('[data-cat-pick-value="catId"]');
    if (catVal) {
      catVal.textContent = cat ? cat.name : '대분류 선택';
      catVal.classList.toggle('is-empty', !cat);
    }
    var subVal = fields.querySelector('[data-cat-pick-value="sub"]');
    if (subVal) {
      var sv = subSel.value;
      subVal.textContent = sv === SUB_NEW ? '새 소분류 직접 입력' : (sv || '(소분류 없음)');
      subVal.classList.toggle('is-empty', !sv || sv === SUB_NEW);
    }
    var newField = fields.querySelector('[data-sub-new]');
    if (newField) {
      var span = newField.querySelector('span');
      if (span) span.textContent = (cat ? cat.name + ' · ' : '') + '새 소분류';
    }
  }

  /* ── 시트: 입력 폼에서 바로 추가 ─────────────────────
     연간·설정 탭까지 가지 않고 결제수단·대분류·소분류를 그 자리에서 만들고 바로 고릅니다.
     저장 구조는 설정 탭에서 만드는 것과 같습니다(state.methods·state.cards·state.categories). */
  function quickAddMethodSheet() {
    var dayOpts = '';
    for (var i = 1; i <= 31; i++) dayOpts += '<option value="' + i + '"' + (i === 14 ? ' selected' : '') + '>' + i + '일</option>';
    openSheet('결제수단 추가',
      field('이름', 'name', 'text', '', true, 'maxlength="12" placeholder="예: 카카오뱅크"')
      + selectField('구분', 'kind', '<option value="cash">현금·계좌이체</option><option value="check">체크카드</option><option value="credit">신용카드 (다음 달 결제)</option>', true)
      + '<label class="sheet-field full" data-payday-field hidden><span>카드 결제일</span><select name="payDay">' + dayOpts + '</select></label>'
      + '<p class="sheet-hint">신용카드를 고르면 카드사별 결제일로 다음 달 출금이 잡힙니다. 현금·체크카드는 쓴 날 바로 출금됩니다. 추가한 결제수단은 설정 탭 목록에도 그대로 남습니다.</p>',
      function (v) {
        var name = String(v.name || '').trim().slice(0, 12);
        if (!name) { toast('이름을 입력해 주세요.'); return; }
        var kind = v.kind === 'credit' ? 'credit' : v.kind === 'check' ? 'check' : 'cash';
        var newId;
        if (kind === 'credit') {
          newId = 'card_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          state.cards.push({ id: newId, name: name.slice(0, 16), payDay: clampInt(v.payDay, 1, 31, 14), required: 0, memo: '' });
        } else {
          newId = 'm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
          state.methods.push({ id: newId, name: name, bucket: kind });
        }
        closeSheet();
        syncAddForm();
        state.settings.lastMethod = newId;
        render();
        $('inMethod').value = newId;
        renderQuickMethods();
        toast((kind === 'credit' ? '카드' : '결제수단') + ' ‘' + name + '’을(를) 추가하고 선택했습니다.');
      });
    var kindSel = $('sheetFields').querySelector('select[name="kind"]');
    var pdField = $('sheetFields').querySelector('[data-payday-field]');
    if (kindSel && pdField) {
      var syncPd = function () { pdField.hidden = kindSel.value !== 'credit'; };
      kindSel.addEventListener('change', syncPd);
      syncPd();
    }
  }

  function quickAddCatSheet() {
    var type = ui.addType === 'income' ? 'income' : ui.addType === 'saving' ? 'saving' : 'variable';
    openSheet('대분류 추가 · ' + TYPE_LABEL[type],
      field('대분류 이름', 'name', 'text', '', true, 'maxlength="12" placeholder="예: 반려견"')
      + '<p class="sheet-hint">지금 고른 구분(' + TYPE_LABEL[type] + ')의 대분류로 추가되고 바로 선택됩니다. 목표 금액은 설정 탭에서 정할 수 있습니다.</p>',
      function (v) {
        var name = String(v.name || '').trim().slice(0, 12);
        if (!name) { toast('이름을 입력해 주세요.'); return; }
        if (state.categories.some(function (c) { return c.name === name && c.type === type; })) { toast('같은 이름의 대분류가 있습니다.'); return; }
        var id = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
        state.categories.push({ id: id, name: name, type: type, budget: 0, subs: [] });
        closeSheet();
        syncAddForm();
        render();
        $('inCat').value = id;
        syncCatTriggers();
        toast('‘' + name + '’ 대분류를 추가하고 선택했습니다. 소분류도 바로 더할 수 있습니다.');
      });
  }

  function quickAddSubSheet() {
    var cat = findCat($('inCat').value);
    if (!cat) { toast('대분류를 먼저 골라 주세요.'); return; }
    openSheet('소분류 추가 · ' + cat.name,
      field('소분류 이름', 'name', 'text', '', true, 'maxlength="20" placeholder="예: 반려견 간식"')
      + '<p class="sheet-hint">‘' + cat.name + '’ 아래에 추가되고 소분류 칸에 바로 들어갑니다.</p>',
      function (v) {
        var name = String(v.name || '').trim().slice(0, 20);
        if (!name) { toast('이름을 입력해 주세요.'); return; }
        if (cat.subs.indexOf(name) < 0) cat.subs.push(name);
        closeSheet();
        syncAddForm();
        render();
        $('inSub').value = name;
        syncCatTriggers();
        toast('‘' + cat.name + '’에 소분류 ‘' + name + '’을(를) 추가했습니다.');
      });
  }

  /* ── 시트: 기록 ───────────────────────────────────── */
  /* 기록 수정 시트의 할부 칸 — 지출 + 신용카드일 때만 보입니다.
     · 일시불 기록에서 개월 수를 고르면 원래 1건을 지우고 N건으로 교체합니다(중복 없음).
     · 할부 회차를 수정하면 그 회차만이 아니라 같은 groupId 의 할부 전체를
       시작일·총액·개월 수·카드 기준으로 다시 계산해 교체합니다.
     · 개월 수를 ‘일시불(1개월)’로 두거나 결제수단을 현금·체크로 바꾸면 할부를 해제하고 1건으로 합칩니다. */
  var EDIT_INS_PRESETS = [1, 2, 3, 4, 5, 6, 10, 12, 24, 36];
  var editInsCtx = null;   // { total, index, rows } — 할부 회차를 수정할 때만 값이 있습니다.
  var editInsDefault = 1;  // 시트를 열었을 때의 개월 수(결제수단을 바꿨다 되돌리면 이 값으로 돌아갑니다).

  function editInsOptionsHtml(current) {
    var html = '';
    EDIT_INS_PRESETS.forEach(function (n) {
      html += '<option value="' + n + '"' + (n === current ? ' selected' : '') + '>'
        + (n === 1 ? '일시불 (1개월)' : n + '개월') + '</option>';
    });
    if (current > 1 && EDIT_INS_PRESETS.indexOf(current) < 0) {
      html += '<option value="' + current + '" selected>' + current + '개월</option>';
    }
    html += '<option value="custom">직접 입력 (개월)</option>';
    return html;
  }
  function editInsFieldHtml(current) {
    return '<div class="sheet-field full installment-field" id="editInstallmentField">'
      + '<span class="field-head"><label for="editInstallment">할부</label><span class="field-note">신용카드 지출만</span></span>'
      + '<div class="installment-row">'
      + '<select id="editInstallment" name="installmentMonths" autocomplete="off">' + editInsOptionsHtml(current) + '</select>'
      + '<input type="number" id="editInstallmentCustom" name="installmentCustom" class="installment-custom" step="1" inputmode="numeric" autocomplete="off" placeholder="개월 수" hidden>'
      + '</div>'
      + '<p class="installment-preview" id="editInstallmentPreview"></p>'
      + '</div>';
  }
  function editInsRawMonths() {
    var sel = $('editInstallment');
    if (!sel) return 1;
    if (sel.value === 'custom') {
      var n = Math.round(Number($('editInstallmentCustom').value));
      return isFinite(n) && n >= 2 ? Math.min(INSTALLMENT_MAX, n) : 0;
    }
    return clampInt(sel.value, 1, INSTALLMENT_MAX, 1);
  }
  function editInsShown() {
    var fields = $('sheetFields');
    if (!fields) return false;
    var typeSel = fields.querySelector('select[name="type"]');
    var methodSel = fields.querySelector('select[name="methodId"]');
    if (!typeSel || !methodSel) return false;
    return typeSel.value === 'expense' && bucketOf(methodSel.value) === 'credit';
  }
  function syncEditInstallment() {
    var box = $('editInstallmentField');
    if (!box) return;
    var show = editInsShown();
    box.hidden = !show;
    var sel = $('editInstallment');
    var custom = $('editInstallmentCustom');
    if (custom) custom.hidden = !show || !sel || sel.value !== 'custom';
    if (!show) {
      /* 숨긴 칸에 잘못된 값이 남지 않게 원래 개월 수로 되돌립니다. */
      if (sel) sel.value = String(editInsDefault);
      if (custom) custom.value = '';
      return;
    }
    var prev = $('editInstallmentPreview');
    if (!prev) return;
    var months = editInsRawMonths();
    prev.className = 'installment-preview';
    var head = editInsCtx ? '할부 전체 ' + editInsCtx.total + '회차 · 총액 기준 · ' : '';
    if (months === 0) {
      prev.className = 'installment-preview is-warn';
      prev.innerHTML = '개월 수를 <b>2~' + INSTALLMENT_MAX + '</b> 사이 숫자로 입력해 주세요.';
      return;
    }
    if (months === 1) {
      prev.innerHTML = editInsCtx
        ? '할부 ' + editInsCtx.total + '개월을 <b>일시불</b>로 되돌립니다 — 저장하면 ' + editInsCtx.total + '건을 지우고 총액 1건으로 합칩니다.'
        : '일시불 — 이번 달 카드 대금에 한 번에 잡힙니다.';
      return;
    }
    var fields = $('sheetFields');
    var amtInp = fields.querySelector('input[name="amount"]');
    var dateInp = fields.querySelector('input[name="date"]');
    var amount = parseAmount(amtInp ? amtInp.value : '');
    var start = validDate(dateInp ? dateInp.value : '') ? dateInp.value : todayISO();
    var last = shiftMonths(start, months - 1);
    var ym = function (iso) { return iso.slice(0, 4) + '.' + iso.slice(5, 7); };
    if (!amount) {
      prev.innerHTML = head + '<b>' + months + '개월 할부</b> · ' + ym(start) + ' ~ ' + ym(last) + ' · 금액을 넣으면 매월 낼 돈을 계산해 드립니다.';
      return;
    }
    if (amount < months) {
      prev.className = 'installment-preview is-warn';
      prev.innerHTML = '금액이 ' + months + '개월보다 적어 나눌 수 없습니다.';
      return;
    }
    var sp = installmentSplit(amount, months);
    prev.innerHTML = head + '<b>' + months + '개월 할부</b> · ' + months + '개월 × 월 약 ' + won(sp.monthly)
      + (sp.rest ? ' (1회차 ' + won(sp.monthly + sp.rest) + ')' : '')
      + ' · ' + ym(start) + ' ~ ' + ym(last) + ' 카드 대금으로 나눠 잡힙니다.';
  }
  function wireEditInstallment() {
    var fields = $('sheetFields');
    if (!fields) return;
    var typeSel = fields.querySelector('select[name="type"]');
    var methodSel = fields.querySelector('select[name="methodId"]');
    var insSel = $('editInstallment');
    var custom = $('editInstallmentCustom');
    if (typeSel) typeSel.addEventListener('change', syncEditInstallment);
    if (methodSel) methodSel.addEventListener('change', syncEditInstallment);
    if (insSel) insSel.addEventListener('change', function () {
      syncEditInstallment();
      if (this.value === 'custom' && custom) {
        custom.hidden = false;
        try { custom.focus(); } catch (e) { /* 무시 */ }
      }
    });
    if (custom) {
      custom.addEventListener('input', syncEditInstallment);
      custom.addEventListener('change', syncEditInstallment);
    }
    var amtInp = fields.querySelector('input[name="amount"]');
    if (amtInp) amtInp.addEventListener('input', syncEditInstallment);
    var dateInp = fields.querySelector('input[name="date"]');
    if (dateInp) {
      dateInp.addEventListener('input', syncEditInstallment);
      dateInp.addEventListener('change', syncEditInstallment);
    }
    syncEditInstallment();
  }

  function txSheet(id) {
    var t = state.tx.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    var wasGroup = isInstallment(t);
    var groupRows = wasGroup
      ? state.tx.filter(function (x) { return isInstallment(x) && x.installment.groupId === t.installment.groupId; })
      : [];
    groupRows.sort(function (a, b) { return a.installment.index - b.installment.index; });
    /* 할부 회차를 고치면 같은 groupId 의 할부 전체가 기준 — 1회차(시작일)의 값으로 폼을 채웁니다. */
    var src = wasGroup ? (groupRows[0] || t) : t;
    var initDate = src.date;
    var initAmount = wasGroup ? src.installment.totalAmount : t.amount;
    var initMonths = wasGroup ? src.installment.total : 1;
    editInsCtx = wasGroup ? { total: src.installment.total, index: t.installment.index, rows: groupRows.length } : null;
    editInsDefault = initMonths;
    var typeOpts = Object.keys(TYPES).map(function (k) {
      return '<option value="' + k + '"' + (src.type === k ? ' selected' : '') + '>' + TYPES[k] + '</option>';
    }).join('');
    var catOpts = state.categories.map(function (c) {
      return '<option value="' + escapeHtml(c.id) + '"' + (src.catId === c.id ? ' selected' : '') + '>' + escapeHtml(c.name) + ' (' + TYPE_LABEL[c.type] + ')</option>';
    }).join('');
    var tagOpts = '<option value="">태그 없음</option>' + state.tags.map(function (g) {
      return '<option value="' + escapeHtml(g) + '"' + (src.tag === g ? ' selected' : '') + '>' + escapeHtml(g) + '</option>';
    }).join('');
    var insHint = wasGroup
      ? '<p class="sheet-hint" id="editInsHint">할부 ' + src.installment.total + '개월 중 <b>' + t.installment.index
        + '회차</b>를 보고 있습니다. 여기서 저장하면 이 회차만이 아니라 <b>할부 전체(' + src.installment.total
        + '회차 · 총액 ' + won(src.installment.totalAmount) + ')</b>가 위 시작일·총액·개월 수·카드 기준으로 다시 계산되어 교체됩니다. 할부 전체를 지우려면 목록의 <b>할부 전체 삭제</b>를 누르세요.</p>'
      : '';
    openSheet('기록 수정',
      field(wasGroup ? '시작일 (1회차)' : '날짜', 'date', 'date', initDate)
      + selectField('구분', 'type', typeOpts)
      + catSelectField('대분류', 'catId', catOpts, src.catId)
      + subSelectField(findCat(src.catId), src.sub)
      + moneyField(wasGroup ? '할부 총액' : '금액', 'amount', initAmount)
      + selectField('결제수단', 'methodId', instrumentOptions(src.methodId))
      + editInsFieldHtml(initMonths)
      + selectField('태그', 'tag', tagOpts)
      + field('메모', 'memo', 'text', src.memo, true, 'maxlength="60"')
      + insHint,
      function (v) {
        if (!validDate(v.date)) { toast('날짜를 확인해 주세요.'); return; }
        var amount = parseAmount(v.amount);
        if (!amount) { toast('금액을 1원 이상 입력해 주세요.'); return; }
        var newType = TYPES[v.type] ? v.type : t.type;
        var methodId = v.methodId;
        var catId = findCat(v.catId) ? v.catId : t.catId;
        var sub = pickSubValue(v);
        var tag = String(v.tag || '').slice(0, 10);
        var memo = String(v.memo || '').trim().slice(0, 60);
        var credit = newType === 'expense' && bucketOf(methodId) === 'credit';
        var months = 1;
        if (credit) {
          months = editInsRawMonths();
          if (months === 0) { toast('할부 개월 수를 2~' + INSTALLMENT_MAX + ' 사이로 입력해 주세요.'); return; }
          if (months > 1 && amount < months) { toast('금액이 할부 개월 수보다 적습니다. 금액이나 개월 수를 확인해 주세요.'); return; }
        }
        var wasIns = isInstallment(t);
        var oldGroupId = wasIns ? t.installment.groupId : '';

        /* 할부와 상관없는 평범한 한 건 수정 — 예전처럼 그 기록만 고칩니다. */
        if (!wasIns && months === 1) {
          t.date = v.date;
          t.type = newType;
          t.catId = catId;
          t.sub = sub;
          t.amount = amount;
          t.methodId = methodId;
          t.tag = tag;
          t.memo = memo;
          t.ex = false;
          if (t.installment) delete t.installment;
          ui.month = periodMkOf(t.date);
          closeSheet();
          render();
          toast('수정했습니다.');
          return;
        }

        /* 할부 생성(일시불→할부) · 할부 전체 재계산(개월 수 변경) · 일시불 복원 · 할부 해제 */
        var prevTotal = wasIns ? (Number(t.installment.total) || 0) : 1;
        var groupId = (wasIns && months > 1) ? oldGroupId : ('ig_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
        var sp = months > 1 ? installmentSplit(amount, months) : null;
        /* 원래 1건과 같은 할부 그룹 회차 전부를 지운 뒤 새로 채웁니다 — 중복 0. */
        state.tx = state.tx.filter(function (x) {
          if (x.id === t.id) return false;
          if (wasIns && isInstallment(x) && x.installment.groupId === oldGroupId) return false;
          return true;
        });
        for (var mi = 0; mi < months; mi++) {
          var row = {
            id: 't_' + Date.now().toString(36) + mi + Math.random().toString(36).slice(2, 6),
            date: months > 1 ? shiftMonths(v.date, mi) : v.date,
            type: newType,
            catId: catId,
            sub: sub,
            methodId: methodId,
            amount: sp ? (mi === 0 ? sp.monthly + sp.rest : sp.monthly) : amount,
            tag: tag,
            memo: memo,
            ex: false
          };
          if (sp) row.installment = { groupId: groupId, index: mi + 1, total: months, totalAmount: amount };
          state.tx.push(row);
        }
        ui.month = periodMkOf(v.date);
        ui.year = Number(v.date.slice(0, 4));
        closeSheet();
        render();
        var span = months > 1 ? v.date.slice(0, 7) + ' ~ ' + shiftMonths(v.date, months - 1).slice(0, 7) : '';
        if (months === 1) {
          if (wasIns) {
            toast(!credit
              ? '결제수단·구분이 바뀌어 할부를 해제했습니다. 총액 ' + won(amount) + ' 1건으로 합쳤습니다.'
              : '할부를 일시불로 되돌렸습니다. 총액 ' + won(amount) + ' 1건으로 합쳤습니다.');
          } else {
            toast('수정했습니다.');
          }
        } else if (!wasIns) {
          toast(months + '개월 할부로 바꿨습니다. 총액 ' + won(amount) + '을 ' + months + '건(매월 ' + won(sp.monthly)
            + (sp.rest ? ', 1회차 ' + won(sp.monthly + sp.rest) : '') + ')으로 나눠 ' + span + ' 카드 대금에 잡았습니다.');
        } else if (prevTotal !== months) {
          toast('할부를 ' + prevTotal + '개월 → ' + months + '개월로 다시 계산했습니다. 총액 ' + won(amount) + ' · ' + months + '건(' + span + ')으로 교체했습니다.');
        } else {
          toast('할부 ' + months + '개월 전체를 다시 계산했습니다. 총액 ' + won(amount) + ' · ' + months + '건(' + span + ')으로 교체했습니다.');
        }
      });
    wireSubSelectInSheet();
    wireEditInstallment();
  }

  function duplicateTx(id) {
    var src = state.tx.filter(function (x) { return x.id === id; })[0];
    if (!src) return;
    state.tx.push({
      id: 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: todayISO(), type: src.type, catId: src.catId, sub: src.sub,
      methodId: src.methodId, amount: src.amount, tag: src.tag, memo: src.memo, ex: false
    });
    ui.month = periodMkOf(todayISO());
    ui.ftype = 'all'; ui.fcat = 'all'; ui.q = '';
    render();
    toast('오늘 날짜로 복제했습니다.');
  }

  /* ── 복사 / 붙여넣기 ──────────────────────────────────
     내역 카드의 ‘복사’는 결제수단·구분·대분류·소분류·금액·태그·메모를 이 브라우저의 임시 버퍼(localStorage)에 담고,
     입력 폼 위 ‘붙여넣기’가 그 값을 폼에 그대로 채웁니다. 날짜는 이 폼에 있던 날짜를 그대로 두어
     다른 달에서 복사해 와도 지금 보는 달 날짜로 바로 기록할 수 있습니다. */
  var COPY_KEY = 'lifeLedger.copiedTx';
  function readCopied() {
    var raw = null;
    try { raw = localStorage.getItem(COPY_KEY); } catch (e) { raw = null; }
    if (!raw) return null;
    var c;
    try { c = JSON.parse(raw); } catch (e) { return null; }
    if (!c || typeof c !== 'object') return null;
    if (!c.type && !c.amount) return null;
    return c;
  }
  function writeCopied(c) {
    try { localStorage.setItem(COPY_KEY, JSON.stringify(c)); return true; } catch (e) { return false; }
  }
  function copiedSummary(c) {
    if (!c) return '';
    return catName(c.catId) + (c.sub ? ' · ' + c.sub : '') + ' ' + won(c.amount);
  }
  /* 입력 폼의 ‘붙여넣기’ 버튼 — 담아 둔 내역이 있으면 브랜드 색으로 강조합니다. */
  function refreshPasteBtn() {
    var btn = $('pasteTx');
    if (!btn) return;
    var c = readCopied();
    btn.classList.toggle('is-ready', !!c);
    btn.textContent = c ? '붙여넣기' : '붙여넣기';
    btn.title = c
      ? '복사해 둔 내역: ' + copiedSummary(c) + ' — 누르면 이 폼에 채웁니다(날짜는 그대로)'
      : '내역 카드의 ‘복사’로 담아 둔 내용을 이 폼에 채웁니다';
  }
  function copyTx(id) {
    var t = txById(id);
    if (!t) return;
    var okCopy = writeCopied({
      type: t.type, methodId: t.methodId, catId: t.catId, sub: t.sub,
      amount: t.amount, tag: t.tag, memo: t.memo, copiedAt: new Date().toISOString()
    });
    refreshPasteBtn();
    toast(okCopy
      ? '복사했습니다. 입력 폼에서 ‘붙여넣기’를 누르세요.'
      : '복사하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.');
  }
  function pasteTx() {
    var c = readCopied();
    if (!c) {
      toast('복사해 둔 내역이 없습니다. 내역 카드의 ‘복사’를 먼저 누르세요.');
      return;
    }
    ui.addType = TYPES[c.type] ? c.type : 'expense';
    syncAddForm();
    var cat = findCat(c.catId) || (ui.addType === 'expense' ? catsByType('variable')[0] : catsByType(ui.addType)[0]) || state.categories[0];
    if (cat) {
      $('inCat').value = cat.id;
      syncAddForm();
    }
    var mid = String(c.methodId || 'cash');
    $('inMethod').value = (findMethod(mid) || findCard(mid)) ? mid : 'cash';
    state.settings.lastMethod = $('inMethod').value;
    renderQuickMethods();
    if (c.amount > 0) $('inAmount').value = formatAmount(c.amount);
    var catNow = findCat($('inCat').value);
    var sub = String(c.sub || '');
    $('inSub').value = '';
    if ($('inSubNew')) { $('inSubNew').hidden = true; $('inSubNew').value = ''; }
    if (sub) {
      if (catNow && catNow.subs.indexOf(sub) >= 0) {
        $('inSub').value = sub;
      } else {
        $('inSub').value = SUB_NEW;
        if ($('inSubNew')) { $('inSubNew').hidden = false; $('inSubNew').value = sub; }
      }
    }
    var tag = String(c.tag || '');
    $('inTag').value = (tag && state.tags.indexOf(tag) >= 0) ? tag : '';
    $('inMemo').value = String(c.memo || '').slice(0, 60);
    syncAddForm();
    /* syncAddForm 이 소분류를 다시 채우므로, 붙여넣은 값이 지워지지 않게 한 번 더 맞춥니다. */
    if (sub) {
      if ($('inSub').value !== sub && catNow && catNow.subs.indexOf(sub) >= 0) $('inSub').value = sub;
      if ($('inSub').value !== sub && $('inSubNew')) { $('inSub').value = SUB_NEW; $('inSubNew').hidden = false; $('inSubNew').value = sub; }
    }
    syncCatTriggers();
    toast('복사한 내역을 채웠습니다. 날짜·금액을 확인하고 ‘기록 추가하기’를 누르세요.');
    var card = $('addCard');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ── 시트: 고정지출(마스터) ──────────────────────── */
  function fixedSheet(id) {
    var f = id ? findIn(state.fixedMaster, id) : null;
    var isNew = !f;
    f = f || { id: '', name: '', amount: 0, methodId: 'bank', day: 25, catId: (catsByType('fixed')[0] || {}).id || 'f_home', sub: '', active: true };
    var dayOpts = '';
    for (var i = 1; i <= 31; i++) dayOpts += '<option value="' + i + '"' + (f.day === i ? ' selected' : '') + '>' + i + '일</option>';
    var catOpts = '';
    ['fixed', 'saving'].forEach(function (type) {
      var list = catsByType(type);
      if (!list.length) return;
      catOpts += '<optgroup label="' + (type === 'saving' ? '고정저축' : '고정비') + '">';
      list.forEach(function (c) {
        catOpts += '<option value="' + escapeHtml(c.id) + '"' + (f.catId === c.id ? ' selected' : '') + '>' + escapeHtml(c.name) + '</option>';
      });
      catOpts += '</optgroup>';
    });
    openSheet(isNew ? '고정지출 추가' : '고정지출 수정',
      field('이름', 'name', 'text', f.name, true, 'maxlength="20" placeholder="예: 자동차 보험"')
      + moneyField('금액', 'amount', f.amount)
      + selectField('출금일', 'day', dayOpts)
      + selectField('결제수단', 'methodId', instrumentOptions(f.methodId))
      + catSelectField('대분류', 'catId', catOpts, f.catId, true, 'data-cat-scope="fixed"')
      + subSelectField(findCat(f.catId), f.sub || '')
      + '<p class="sheet-hint">한 번 등록하면 어느 달을 열어도 그 달 출금일에 자동 적용됩니다. 29~31일은 그달 마지막 날로 보정되고, 이번 달만 금액을 바꾸거나 건너뛰려면 목록의 ‘이번 달’을 누르세요. 저축 대분류를 고르면 고정저축으로 잡힙니다.</p>',
      function (v) {
        var name = String(v.name || '').trim().slice(0, 20);
        var amount = parseAmount(v.amount);
        if (!name) { toast('이름을 입력해 주세요.'); return; }
        if (!amount) { toast('금액을 1원 이상 입력해 주세요.'); return; }
        var cat = findCat(v.catId);
        if (!cat || (cat.type !== 'fixed' && cat.type !== 'saving')) { toast('대분류를 골라 주세요.'); return; }
        if (isNew) {
          state.fixedMaster.push({
            id: 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            name: name, amount: amount, methodId: v.methodId, day: clampInt(v.day, 1, 31, 1),
            catId: cat.id, sub: pickSubValue(v), active: true, ex: false
          });
        } else {
          f.name = name; f.amount = amount; f.methodId = v.methodId; f.day = clampInt(v.day, 1, 31, 1); f.catId = cat.id;
          f.sub = pickSubValue(v); f.ex = false;
        }
        closeSheet();
        render();
        toast(isNew ? '고정지출을 등록했습니다. 매달 자동으로 적용됩니다.' : '고정지출을 수정했습니다. 모든 달에 적용됩니다.');
      });
    wireSubSelectInSheet();
  }

  /* 이번 달만 금액 변경·건너뛰기 */
  function monthOverrideSheet(id) {
    var mk = ui.month;
    var master = findIn(state.fixedMaster, id);
    if (!master) return;
    var ov = (state.fixedOverrides[mk] || {})[id] || {};
    var current = Object.prototype.hasOwnProperty.call(ov, 'amount') ? ov.amount : master.amount;
    openSheet('‘' + master.name + '’ 이번 달만 바꾸기',
      moneyField('이번 달 금액', 'amount', current)
      + selectField('이번 달 처리', 'mode', '<option value="apply">금액 적용</option><option value="skip"' + (ov.skip ? ' selected' : '') + '>건너뛰기 (이번 달 제외)</option>', true)
      + '<p class="sheet-hint">' + mk + ' 기간에만 적용됩니다. 다른 달에는 원래 금액(' + won(master.amount) + ')이 그대로 자동 적용됩니다.</p>',
      function (v) {
        if (!state.fixedOverrides[mk]) state.fixedOverrides[mk] = {};
        if (v.mode === 'skip') {
          state.fixedOverrides[mk][id] = { skip: true };
        } else {
          var amount = parseAmount(v.amount);
          if (!amount) { toast('금액을 1원 이상 입력해 주세요.'); return; }
          if (amount === master.amount) delete state.fixedOverrides[mk][id];
          else state.fixedOverrides[mk][id] = { amount: amount };
        }
        if (!Object.keys(state.fixedOverrides[mk]).length) delete state.fixedOverrides[mk];
        closeSheet();
        render();
        toast('이번 달 고정지출에만 적용했습니다.');
      });
  }

  function resetOverrides() {
    var mk = ui.month;
    if (!state.fixedOverrides[mk] || !Object.keys(state.fixedOverrides[mk]).length) {
      toast('이번 달에 바꾼 예외가 없습니다.');
      return;
    }
    delete state.fixedOverrides[mk];
    render();
    toast('이번 달 예외를 모두 지웠습니다. 등록한 금액 그대로 적용됩니다.');
  }

  function removeFixed(id) {
    state.fixedMaster = state.fixedMaster.filter(function (x) { return x.id !== id; });
    Object.keys(state.fixedOverrides).forEach(function (mk) {
      if (state.fixedOverrides[mk]) delete state.fixedOverrides[mk][id];
      if (state.fixedOverrides[mk] && !Object.keys(state.fixedOverrides[mk]).length) delete state.fixedOverrides[mk];
    });
    Object.keys(state.fixedPaid).forEach(function (mk) {
      if (state.fixedPaid[mk]) delete state.fixedPaid[mk][id];
    });
    deleteArmId = null;
    render();
    toast('고정지출을 삭제했습니다.');
  }

  function deleteFixed(id) {
    var f = findIn(state.fixedMaster, id);
    if (!f) return;
    if (!window.confirm('‘' + f.name + '’ 고정지출을 삭제할까요? 모든 달에서 빠집니다.')) return;
    removeFixed(id);
  }

  /* ── 시트: 카드 ───────────────────────────────────── */
  function cardSheet(id) {
    var c = id ? findCard(id) : null;
    var isNew = !c;
    c = c || { id: '', name: '', payDay: 14, required: 0, memo: '' };
    var dayOpts = '';
    for (var i = 1; i <= 31; i++) dayOpts += '<option value="' + i + '"' + (c.payDay === i ? ' selected' : '') + '>' + i + '일</option>';
    openSheet(isNew ? '카드 추가' : '카드 수정',
      field('카드사 이름', 'name', 'text', c.name, true, 'maxlength="16" placeholder="예: 현대카드"')
      + selectField('결제일', 'payDay', dayOpts)
      + moneyField('월 필요 실적', 'required', c.required)
      + field('메모', 'memo', 'text', c.memo, true, 'maxlength="40" placeholder="예: 생활비 전용"')
      + '<p class="sheet-hint">이 카드로 기록한 지출은 이번 달 실적에 바로 반영되고, 다음 달 결제일에 전월 대금으로 출금됩니다.</p>',
      function (v) {
        var name = String(v.name || '').trim().slice(0, 16);
        if (!name) { toast('카드사 이름을 입력해 주세요.'); return; }
        var required = parseAmount(v.required);
        if (isNew) {
          state.cards.push({
            id: 'card_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
            name: name, payDay: clampInt(v.payDay, 1, 31, 14), required: required, memo: String(v.memo || '').slice(0, 40)
          });
        } else {
          c.name = name; c.payDay = clampInt(v.payDay, 1, 31, 14); c.required = required; c.memo = String(v.memo || '').slice(0, 40);
        }
        closeSheet();
        syncAddForm();
        render();
        toast(isNew ? '카드를 추가했습니다.' : '카드를 수정했습니다.');
      });
  }

  function deleteCard(id) {
    var used = state.tx.some(function (t) { return t.methodId === id; })
      || state.fixedMaster.some(function (f) { return f.methodId === id; });
    var others = state.cards.filter(function (c) { return c.id !== id; });
    if (used && !others.length) { toast('이 카드로 기록한 지출이 있어 지울 수 없습니다. 다른 카드를 먼저 추가하세요.'); return; }
    var msg = used ? '이 카드로 기록한 지출은 ' + others[0].name + '로 옮깁니다. 카드를 삭제할까요?' : '이 카드를 삭제할까요?';
    if (!window.confirm(msg)) return;
    state.tx.forEach(function (t) { if (t.methodId === id) t.methodId = others[0].id; });
    state.fixedMaster.forEach(function (f) { if (f.methodId === id) f.methodId = others[0].id; });
    Object.keys(state.cardPaid).forEach(function (mk) { delete state.cardPaid[mk][id]; });
    state.cards = others;
    render();
    toast('카드를 삭제했습니다.');
  }

  /* ── 시트: 전월 카드 대금 청구액 보정 ─────────────────
     카드사 청구서의 실제 금액을 달·카드별로 저장합니다(localStorage).
     같은 카드로 ‘신용카드 대금’ 지출을 입력하면 그 실제 내역이 이 보정보다 우선합니다. */
  function billAdjustSheet(cardId) {
    var mk = ui.month;
    var card = findCard(cardId);
    var name = card ? card.name : '카드';
    var cur = (state.cardAdjust[mk] && state.cardAdjust[mk][cardId]) || 0;
    var bills = cardBills(mk);
    var auto = 0, entered = 0;
    bills.items.forEach(function (b) { if (b.cardId === cardId) { auto = b.auto || 0; if (b.source === 'entry') entered = b.amount; } });
    openSheet(name + ' 청구액 보정',
      moneyField('실제 청구액', 'amount', cur || auto)
      + '<p class="sheet-hint">카드사 청구서의 실제 금액을 넣으면 이번 기간 <b>전월 신용카드 대금</b>이 그 금액으로 바뀝니다. 가계부 집계는 ' + won(auto) + '입니다. 0을 넣으면 보정을 지우고 가계부 집계로 돌아갑니다.'
      + (entered > 0 ? ' <b>이번 기간에는 ‘신용카드 대금’으로 입력한 ' + won(entered) + '이 먼저 반영됩니다.</b> 입력한 금액을 고치려면 내역에서 그 기록을 수정하세요.' : ' 같은 카드로 <b>신용카드 대금</b> 지출을 입력하면 그 내역이 가장 먼저 반영됩니다.')
      + '</p>',
      function (v) {
        var amt = parseAmount(v.amount);
        if (!state.cardAdjust[mk]) state.cardAdjust[mk] = {};
        if (amt > 0) state.cardAdjust[mk][cardId] = amt;
        else delete state.cardAdjust[mk][cardId];
        closeSheet();
        render();
        toast(amt > 0 ? name + ' 청구액을 ' + won(amt) + '으로 보정했습니다.' : name + ' 청구액 보정을 지웠습니다.');
      });
  }

  /* ── 시트: 예비비 ─────────────────────────────────── */
  function reserveSheet(id) {
    var list = reserveList();
    var p = id ? list.filter(function (x) { return x.id === id; })[0] : null;
    var isNew = !p;
    p = p || { name: '', budget: 0 };
    openSheet(isNew ? '예비비 항목 추가' : '예비비 예산 수정',
      field('이름', 'name', 'text', p.name, true, 'maxlength="16" placeholder="예: 경조사"')
      + moneyField('연간 예산', 'budget', p.budget),
      function (v) {
        var name = String(v.name || '').trim().slice(0, 16);
        var budget = parseAmount(v.budget);
        if (!name) { toast('이름을 입력해 주세요.'); return; }
        if (isNew) {
          list.push({ id: 'rp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, budget: budget, logs: [], ex: false });
        } else {
          p.name = name; p.budget = budget; p.ex = false;
        }
        closeSheet();
        render();
        toast(isNew ? '예비비 항목을 추가했습니다.' : '예비비 예산을 고쳤습니다.');
      });
  }

  function reserveSpendSheet(id) {
    var p = reserveList().filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    openSheet('‘' + p.name + '’ 지출 기록',
      field('날짜', 'date', 'date', todayISO())
      + moneyField('금액', 'amount', 0, false)
      + field('메모', 'memo', 'text', '', true, 'maxlength="40" placeholder="예: 결혼식 축의금"'),
      function (v) {
        if (!validDate(v.date)) { toast('날짜를 확인해 주세요.'); return; }
        var amount = parseAmount(v.amount);
        if (!amount) { toast('금액을 1원 이상 입력해 주세요.'); return; }
        p.logs.push({ id: 'rl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: v.date, amount: amount, memo: String(v.memo || '').slice(0, 40) });
        closeSheet();
        render();
        toast('예비비 지출을 기록했습니다.');
      });
  }

  /* ── 시트: 자산·부채 ──────────────────────────────── */
  function assetSheet() {
    openSheet('자산·부채 기록 추가',
      field('기록 월', 'month', 'month', ui.month)
      + selectField('구분', 'kind', '<option value="asset">자산</option><option value="debt">부채</option>')
      + field('이름', 'name', 'text', '', true, 'maxlength="16" placeholder="예: 예금"')
      + moneyField('금액', 'amount', 0),
      function (v) {
        if (!validMonth(v.month)) { toast('월을 확인해 주세요.'); return; }
        var amount = parseAmount(v.amount);
        var name = String(v.name || '').trim().slice(0, 16);
        if (!name) { toast('이름을 입력해 주세요.'); return; }
        if (!amount) { toast('금액을 1원 이상 입력해 주세요.'); return; }
        state.assets.push({
          id: 'as_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          month: v.month, name: name, kind: v.kind === 'debt' ? 'debt' : 'asset', amount: amount, ex: false
        });
        ui.year = Number(v.month.slice(0, 4));
        closeSheet();
        render();
        toast('순자산 기록을 추가했습니다.');
      });
  }

  /* ── 예시 데이터 ──────────────────────────────────── */
  function exampleData() {
    var now = ui.month;
    var todayIso = isoOf(todayDate());
    var months = [addMonths(now, -2), addMonths(now, -1), now];
    var tx = [];
    var fixedMaster = [
      { id: 'ex-fm-1', name: '대출 이자', amount: 350000, methodId: 'bank', day: 25, catId: 'f_home', sub: '대출 이자' },
      { id: 'ex-fm-2', name: '아파트 관리비', amount: 120000, methodId: 'card_kb', day: 5, catId: 'f_home', sub: '관리비' },
      { id: 'ex-fm-3', name: '휴대폰 요금', amount: 55000, methodId: 'card_samsung', day: 12, catId: 'f_bill', sub: '통신' },
      { id: 'ex-fm-4', name: '자동차 보험', amount: 62000, methodId: 'bank', day: 20, catId: 'f_bill', sub: '보험' },
      { id: 'ex-fm-5', name: '구독 서비스', amount: 17900, methodId: 'card_samsung', day: 8, catId: 'f_bill', sub: '구독' },
      { id: 'ex-fm-6', name: '어린이집', amount: 280000, methodId: 'bank', day: 10, catId: 'f_edu', sub: '어린이집' },
      { id: 'ex-fm-7', name: '적금', amount: 300000, methodId: 'bank', day: 26, catId: 's_save', sub: '적금' }
    ].map(function (f) {
      f.active = true; f.ex = true; return f;
    });
    var varBase = [
      { catId: 'v_food', sub: '마트·장보기', amount: 84500, methodId: 'card_kb', day: 3, memo: '주말 장보기', tag: '#소비' },
      { catId: 'v_food', sub: '외식', amount: 32000, methodId: 'card_samsung', day: 6, memo: '가족 외식', tag: '#소비' },
      { catId: 'v_food', sub: '카페', amount: 5600, methodId: 'cash', day: 7, memo: '', tag: '#소비' },
      { catId: 'v_living', sub: '생필품', amount: 23900, methodId: 'card_kb', day: 9, memo: '세제·휴지', tag: '#소비' },
      { catId: 'v_kid', sub: '장난감', amount: 19800, methodId: 'card_samsung', day: 11, memo: '', tag: '#소비' },
      { catId: 'v_kid', sub: '책', amount: 15000, methodId: 'debit', day: 12, memo: '그림책 2권', tag: '#투자' },
      { catId: 'v_move', sub: '주유', amount: 60000, methodId: 'card_kb', day: 14, memo: '', tag: '#소비' },
      { catId: 'v_move', sub: '대중교통', amount: 12500, methodId: 'debit', day: 15, memo: '', tag: '#소비' },
      { catId: 'v_health', sub: '약국', amount: 8900, methodId: 'cash', day: 18, memo: '', tag: '#소비' },
      { catId: 'v_fun', sub: '영화', amount: 24000, methodId: 'card_samsung', day: 21, memo: '주말 영화', tag: '#소비' },
      { catId: 'v_etc', sub: '경조사', amount: 50000, methodId: 'bank', day: 23, memo: '', tag: '#소비' },
      { catId: 'v_food', sub: '배달', amount: 21000, methodId: 'card_kb', day: 24, memo: '늦은 저녁', tag: '#반성' }
    ];

    months.forEach(function (mk, mi) {
      var scale = mi === 0 ? 1 : mi === 1 ? 0.94 : 1.06;
      varBase.forEach(function (t, i) {
        if (mi === 2 && i > 8) return;
        var d = mk + '-' + pad2(Math.min(t.day, dimOf(parseMK(mk).y, parseMK(mk).m)));
        if (mi === 2 && d > todayIso) return;   // 이번 달 예시는 오늘까지만
        tx.push({
          id: 'ex-t-' + mk + '-' + i,
          date: d,
          type: 'expense', catId: t.catId, sub: t.sub, methodId: t.methodId,
          amount: Math.round(t.amount * scale / 100) * 100,
          tag: t.tag, memo: t.memo, ex: true
        });
      });
      var saveDate = mk + '-' + pad2(Math.min(26, dimOf(parseMK(mk).y, parseMK(mk).m)));
      if (!(mi === 2 && saveDate > todayIso)) {
        tx.push({ id: 'ex-s-' + mk + '-2', date: saveDate, type: 'saving', catId: 's_save', sub: '청약', methodId: 'bank', amount: 100000, tag: '', memo: '', ex: true });
      }
      if (mi === 1) {
        tx.push({ id: 'ex-i-' + mk + '-1', date: mk + '-20', type: 'income', catId: 'i_etc', sub: '중고판매', methodId: 'cash', amount: 45000, tag: '', memo: '안 쓰는 유아용품', ex: true });
      }
    });

    // 이번 달만 관리비가 올랐고, 구독은 이번 달 건너뛰는 예시
    var overrides = {};
    overrides[now] = { 'ex-fm-2': { amount: 132000 }, 'ex-fm-5': { skip: true } };
    // 출금 완료 체크 예시 (이번 달은 앞의 3건 완료, 지난 달은 전부 완료)
    var paid = {};
    paid[now] = { 'ex-fm-2': true, 'ex-fm-3': true, 'ex-fm-4': true };
    months.forEach(function (mk, mi) {
      if (mi === 2) return;
      paid[mk] = {};
      fixedMaster.forEach(function (f) { paid[mk][f.id] = true; });
    });

    var y = now.slice(0, 4);
    var reserve = {};
    reserve[y] = [
      { id: 'ex-rp-1', name: '경조사', budget: 300000, ex: true, logs: [{ id: 'ex-rl-1', date: now + '-23', amount: 100000, memo: '결혼식 축의금' }] },
      { id: 'ex-rp-2', name: '여행', budget: 600000, ex: true, logs: [] },
      { id: 'ex-rp-3', name: '건강', budget: 400000, ex: true, logs: [{ id: 'ex-rl-2', date: now + '-18', amount: 32000, memo: '치과 진료' }] }
    ];
    var assets = [
      { id: 'ex-as-1', month: now, name: '예금', kind: 'asset', amount: 5600000, ex: true },
      { id: 'ex-as-2', month: now, name: '신용대출', kind: 'debt', amount: 2700000, ex: true },
      { id: 'ex-as-3', month: addMonths(now, -1), name: '예금', kind: 'asset', amount: 5000000, ex: true },
      { id: 'ex-as-4', month: addMonths(now, -1), name: '신용대출', kind: 'debt', amount: 3000000, ex: true }
    ];
    var cardPaid = {};
    cardPaid[now] = { card_kb: true };
    return { tx: tx, fixedMaster: fixedMaster, overrides: overrides, paid: paid, reserve: reserve, assets: assets, cardPaid: cardPaid };
  }

  function hasExamples() {
    return state.tx.some(function (t) { return t.ex; });
  }

  function fillExample() {
    var ex = exampleData();
    var have = {};
    state.tx.forEach(function (t) { have[t.id] = true; });
    var added = 0;
    ex.tx.forEach(function (t) {
      if (have[t.id]) return;
      have[t.id] = true;
      state.tx.push(t);
      added++;
    });
    ex.fixedMaster.forEach(function (f) {
      if (state.fixedMaster.some(function (x) { return x.id === f.id || x.name === f.name; })) return;
      state.fixedMaster.push(f);
    });
    Object.keys(ex.overrides).forEach(function (mk) {
      if (!state.fixedOverrides[mk]) state.fixedOverrides[mk] = {};
      Object.keys(ex.overrides[mk]).forEach(function (fid) { state.fixedOverrides[mk][fid] = ex.overrides[mk][fid]; });
    });
    Object.keys(ex.paid).forEach(function (mk) {
      if (!state.fixedPaid[mk]) state.fixedPaid[mk] = {};
      Object.keys(ex.paid[mk]).forEach(function (fid) { state.fixedPaid[mk][fid] = true; });
    });
    Object.keys(ex.cardPaid).forEach(function (mk) {
      if (!validMonth(mk)) return;
      if (!state.cardPaid[mk]) state.cardPaid[mk] = {};
      Object.keys(ex.cardPaid[mk]).forEach(function (cid) { state.cardPaid[mk][cid] = true; });
    });
    Object.keys(ex.reserve).forEach(function (y) {
      if (!state.reserve[y]) state.reserve[y] = [];
      var names = {};
      state.reserve[y].forEach(function (p) { names[p.name] = true; });
      ex.reserve[y].forEach(function (p) { if (!names[p.name]) state.reserve[y].push(p); });
    });
    var assetIds = {};
    state.assets.forEach(function (a) { assetIds[a.id] = true; });
    ex.assets.forEach(function (a) { if (!assetIds[a.id]) state.assets.push(a); });
    if (!state.settings.salary) state.settings.salary = 3200000;
    render();
    toast(added ? '체험용 예시 데이터를 채웠습니다. 월급은 예시로 3,200,000원을 넣었으니 설정에서 바꾸세요.' : '예시 데이터가 이미 들어 있습니다.');
  }

  function clearExamples() {
    var before = state.tx.length;
    state.tx = state.tx.filter(function (t) { return !t.ex; });
    state.fixedMaster = state.fixedMaster.filter(function (f) { return !f.ex; });
    var exIds = {};
    state.fixedMaster.forEach(function (f) { exIds[f.id] = true; });
    Object.keys(state.fixedOverrides).forEach(function (mk) {
      var row = state.fixedOverrides[mk] || {};
      Object.keys(row).forEach(function (fid) { if (!exIds[fid]) delete row[fid]; });
      if (!Object.keys(row).length) delete state.fixedOverrides[mk];
    });
    Object.keys(state.fixedPaid).forEach(function (mk) {
      var row = state.fixedPaid[mk] || {};
      Object.keys(row).forEach(function (fid) { if (!exIds[fid]) delete row[fid]; });
      if (!Object.keys(row).length) delete state.fixedPaid[mk];
    });
    Object.keys(state.cardPaid).forEach(function (mk) {
      var row = state.cardPaid[mk] || {};
      Object.keys(row).forEach(function (cid) { if (!findCard(cid)) delete row[cid]; });
      if (!Object.keys(row).length) delete state.cardPaid[mk];
    });
    Object.keys(state.reserve).forEach(function (y) {
      state.reserve[y] = (state.reserve[y] || []).filter(function (p) { return !p.ex; });
    });
    state.assets = state.assets.filter(function (a) { return !a.ex; });
    render();
    toast(before === state.tx.length ? '지울 예시 데이터가 없습니다.' : '예시 데이터를 지웠습니다.');
  }

  /* ── 백업 ─────────────────────────────────────────── */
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
  function csvCell(v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }

  function exportCsv() {
    var mk = ui.month;
    var rows = [['날짜', '구분', '대분류', '소분류', '결제수단', '금액', '태그', '메모', '할부']];
    txIn(mk).slice().sort(function (a, b) { return a.date.localeCompare(b.date); }).forEach(function (t) {
      rows.push([t.date, TYPES[t.type], catName(t.catId), t.sub || '', instName(t.methodId), t.amount, t.tag || '', t.memo || '',
        isInstallment(t) ? t.installment.index + '/' + t.installment.total : '']);
    });
    if (rows.length === 1) { toast('내보낼 내역이 없습니다.'); return; }
    var csv = '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    download('생활가계부-' + mk + '.csv', csv, 'text/csv;charset=utf-8');
    toast(mk + ' 기간 기록 ' + (rows.length - 1) + '건을 CSV로 저장했습니다.');
  }

  function exportJson() {
    var payload = {
      app: 'life-ledger', version: 1, exportedAt: new Date().toISOString(),
      settings: state.settings, methods: state.methods, cards: state.cards, tags: state.tags,
      categories: state.categories, tx: state.tx, fixedMaster: state.fixedMaster,
      fixedOverrides: state.fixedOverrides, fixedPaid: state.fixedPaid, budgets: state.budgets,
      reserve: state.reserve, assets: state.assets, cardPaid: state.cardPaid, cardAdjust: state.cardAdjust
    };
    download('생활가계부-백업.json', JSON.stringify(payload, null, 2), 'application/json');
    toast('전체 기록 ' + state.tx.length + '건을 JSON으로 백업했습니다.');
  }

  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c === '\r') { /* skip */ }
      else cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }

  function importCsv(text) {
    var rows = parseCsv(text);
    if (!rows.length) return 0;
    var head = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {
      date: head.indexOf('날짜'), type: head.indexOf('구분'), cat: head.indexOf('대분류'),
      sub: head.indexOf('소분류'), method: head.indexOf('결제수단'), amount: head.indexOf('금액'),
      tag: head.indexOf('태그'), memo: head.indexOf('메모')
    };
    if (idx.date < 0 || idx.amount < 0) { idx = { date: 0, type: 1, cat: 2, sub: 3, method: 4, amount: 5, tag: 6, memo: 7 }; rows = [null].concat(rows); }
    var added = 0;
    rows.slice(1).forEach(function (r) {
      var date = String(r[idx.date] || '').trim();
      if (!validDate(date)) return;
      var amount = Number(String(r[idx.amount] || '').replace(/[^0-9]/g, ''));
      if (!amount) return;
      var typeLabel = idx.type >= 0 ? String(r[idx.type] || '').trim() : '지출';
      var type = typeLabel === '수입' ? 'income' : typeLabel === '저축' ? 'saving' : 'expense';
      var cat = null;
      if (idx.cat >= 0) {
        var cname = String(r[idx.cat] || '').trim();
        cat = state.categories.filter(function (c) { return c.name === cname; })[0] || null;
      }
      if (!cat) cat = catsByType(type === 'expense' ? 'variable' : type)[0] || state.categories[0];
      var mid = 'cash';
      if (idx.method >= 0) {
        var mname = String(r[idx.method] || '').trim();
        var found = state.methods.filter(function (m) { return m.name === mname; })[0] || state.cards.filter(function (c) { return c.name === mname; })[0];
        if (found) mid = found.id;
      }
      state.tx.push({
        id: 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        date: date, type: type, catId: cat ? cat.id : '',
        sub: idx.sub >= 0 ? String(r[idx.sub] || '').slice(0, 20) : '',
        methodId: mid, amount: amount,
        tag: idx.tag >= 0 ? String(r[idx.tag] || '').slice(0, 10) : '',
        memo: idx.memo >= 0 ? String(r[idx.memo] || '').slice(0, 60) : '',
        ex: false
      });
      added++;
    });
    return added;
  }

  /* ── 불러오기(백업 복원) ─────────────────────────────
   * 안드로이드·인앱 웹뷰에서는 window.confirm 이 막히거나, 파일 선택기의 accept 필터가
   * .json 을 비활성화하는 경우가 있습니다. 그래서 accept 없이 모든 파일을 받고,
   * 덮어쓰기 확인은 window.confirm 대신 화면 안 2단계 확인(#importConfirm)으로 처리합니다. */
  var pendingImport = null;
  var IMPORT_KEYS = ['settings', 'methods', 'cards', 'tags', 'categories', 'tx', 'fixedMaster',
    'fixedOverrides', 'fixedPaid', 'budgets', 'reserve', 'assets', 'cardPaid', 'cardAdjust'];

  function importErrorText(code) {
    if (code === 'json-broken') return 'JSON 형식이 깨져 있습니다. 백업 파일이 온전한지 다시 확인해 주세요.';
    if (code === 'not-life-ledger') return '이 앱에서 내보낸 백업 파일이 아닙니다. 「JSON 백업」으로 저장한 파일인지 확인해 주세요.';
    if (code === 'no-tx') return '백업 파일에 거래 내역(tx)이 없습니다.';
    if (code === 'storage') return '브라우저 저장 공간이 부족하거나 저장이 막혔습니다. 시크릿 모드를 끄고 다시 시도해 주세요.';
    return '파일을 읽지 못했습니다. 이 앱에서 내보낸 CSV·JSON인지 확인하세요.';
  }

  function parseImportJson(text) {
    var data;
    try { data = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF+/, '')); }
    catch (e) { throw new Error('json-broken'); }
    if (!data || typeof data !== 'object') throw new Error('json-broken');
    if (data.app !== 'life-ledger') {
      if (Array.isArray(data)) data = { app: 'life-ledger', version: 1, tx: data };
      else if (Array.isArray(data.tx)) data = Object.assign({ app: 'life-ledger', version: 1 }, data);
      else throw new Error('not-life-ledger');
    }
    if (!Array.isArray(data.tx)) throw new Error('no-tx');
    return data;
  }

  function realTxCount() {
    return state.tx.filter(function (t) { return t && !t.ex; }).length;
  }

  function hideImportConfirm() {
    pendingImport = null;
    var box = $('importConfirm');
    if (box) box.hidden = true;
  }

  function applyBackup(data) {
    var payload = { v: 1 };
    IMPORT_KEYS.forEach(function (k) { if (data[k] !== undefined) payload[k] = data[k]; });
    try { localStorage.setItem(KEY, JSON.stringify(payload)); }
    catch (e) { throw new Error('storage'); }
    load();
    ui = state.ui;
    normalizeUi();
    deleteArmId = null;
    refreshAll();
    try { syncAddForm(); } catch (e) { /* 무시 */ }
    return state.tx.length;
  }

  function finishImport(data) {
    try {
      var n = applyBackup(data);
      hideImportConfirm();
      toast('백업에서 기록 ' + n + '건을 불러왔습니다.');
    } catch (e) {
      toast(importErrorText(e && e.message));
    }
  }

  function requestImport(data, fileName) {
    var n = data.tx.length;
    if (!n) { toast('백업 파일에 거래 내역이 없습니다.'); return; }
    /* 예시 데이터만 있거나 기록이 없으면 확인 없이 바로 복원합니다(인앱 웹뷰 confirm 차단 회피). */
    if (realTxCount() === 0) { finishImport(data); return; }
    pendingImport = data;
    var box = $('importConfirm');
    var label = $('importConfirmText');
    if (!box || !label) { finishImport(data); return; }
    label.textContent = '이 기기에 이미 기록 ' + realTxCount() + '건이 있습니다. 「' + fileName + '」의 ' + n + '건으로 덮어쓸까요? 지금 기록은 사라집니다.';
    box.hidden = false;
    /* 토스트가 확인 칸을 가리지 않도록, 안내는 확인 칸 안 문구로만 합니다. */
    try { box.scrollIntoView({ block: 'center' }); } catch (e) { /* 무시 */ }
  }

  function handleImport(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onerror = function () {
      toast('파일을 열 수 없습니다. 파일 관리자(내 파일)에서 다시 골라 주세요.');
    };
    reader.onload = function () {
      var text = String(reader.result || '');
      try {
        if (/\.json$/i.test(file.name || '') || /^\s*\{/.test(text.replace(/^\uFEFF+/, ''))) {
          requestImport(parseImportJson(text), file.name || '백업 파일');
        } else {
          var n = importCsv(text);
          render();
          toast(n ? 'CSV에서 ' + n + '건을 불러왔습니다.' : '불러올 수 있는 행이 없습니다. 날짜·금액 열을 확인하세요.');
        }
      } catch (e) {
        toast(importErrorText(e && e.message));
      }
    };
    try { reader.readAsText(file, 'utf-8'); }
    catch (e) { toast('이 파일은 읽을 수 없습니다. 다른 파일을 골라 주세요.'); }
  }

  /* ── 이벤트 ───────────────────────────────────────── */
  function switchTab(tab, sub) {
    if (['home', 'plan', 'money', 'year'].indexOf(tab) < 0) return;
    ui.tab = tab;
    if (sub) ui.sub[tab] = sub;
    deleteArmId = null;
    renderHeader();
    if (tab === 'year' && ui.sub.year === 'report') renderReport();
    save();
    var bar = $('tabBar');
    var btn = bar.querySelector('[data-tab="' + tab + '"]');
    if (btn && bar.scrollWidth > bar.clientWidth) {
      try { btn.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* 무시 */ }
    }
  }

  function setSub(group, sub) {
    if (!ui.sub) ui.sub = {};
    ui.sub[group] = sub;
    deleteArmId = null;
    renderHeader();
    if (group === 'year' && sub === 'report') renderReport();
    save();
  }

  function openInput(iso) {
    ui.tab = 'home';
    ui.sub.home = 'entries';
    var dateEl = $('inDate');
    if (iso && validDate(iso)) dateEl.value = iso;
    else if (!dateEl.value) dateEl.value = todayISO();
    syncAddForm();
    renderHeader();
    save();
    var amt = $('inAmount');
    if (amt) { try { amt.focus({ preventScroll: true }); } catch (e) { amt.focus(); } }
    setTimeout(function () {
      var card = $('addCard');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  function bind() {
    $('prevMonth').addEventListener('click', function () {
      ui.month = addMonths(ui.month, -1);
      ui.year = Number(ui.month.slice(0, 4));
      ui.day = ''; deleteArmId = null;
      syncAddForm(); refreshAll();
    });
    $('nextMonth').addEventListener('click', function () {
      ui.month = addMonths(ui.month, 1);
      ui.year = Number(ui.month.slice(0, 4));
      ui.day = ''; deleteArmId = null;
      syncAddForm(); refreshAll();
    });
    $('thisMonth').addEventListener('click', function () {
      ui.month = monthKeyOf(todayDate());
      ui.year = Number(ui.month.slice(0, 4));
      ui.day = ''; deleteArmId = null;
      syncAddForm(); refreshAll();
    });
    $('quickReport').addEventListener('click', function () {
      switchTab('year', 'report');
      ensureReportImage();
      var card = $('reportPreview');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('copyReport').addEventListener('click', function () { copyText(reportText(ui.month, ui.reportDetail)); });
    $('downloadReport').addEventListener('click', downloadReportImage);
    $('shareReport').addEventListener('click', shareReport);
    $$('[data-report]').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.reportDetail = b.getAttribute('data-report') === 'detail';
        renderReport();
        save();
      });
    });

    $('quickAdd').addEventListener('click', function () {
      openInput();
    });

    $('tabBar').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-tab]');
      if (b) switchTab(b.getAttribute('data-tab'));
    });
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.subtabs [data-sub]') : null;
      if (b) setSub(b.getAttribute('data-group'), b.getAttribute('data-sub'));
    });

    // 달력
    $('calGrid').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-day]');
      if (!b) return;
      var day = b.getAttribute('data-day');
      ui.day = ui.day === day ? '' : day;
      renderCalendar();
      if (ui.day && $('dayCard')) $('dayCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('dayAddBtn').addEventListener('click', function () {
      if (ui.day) $('inDate').value = ui.day;
      openInput(ui.day);
    });

    // 요약: 부업 토글
    $('sideAutoToggle').addEventListener('change', function () {
      state.settings.sideAuto = this.checked;
      render();
      toast(this.checked ? '부업 가계부 자동 연동을 켰습니다.' : '부업 자동 연동을 껐습니다.');
    });

    // 목표
    $('budgetEdit').addEventListener('click', function () {
      var panel = $('budgetPanel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) {
        var cats = state.categories.filter(function (c) { return c.type !== 'income'; });
        $('budgetCat').innerHTML = cats.map(function (c) {
          return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + ' (' + TYPE_LABEL[c.type] + ')</option>';
        }).join('');
        var first = cats[0];
        $('budgetInput').value = formatAmount(budgetFor(ui.month, first ? first.id : ''));
        $('budgetInput').focus();
      }
    });
    $('budgetCat').addEventListener('change', function () {
      $('budgetInput').value = formatAmount(budgetFor(ui.month, this.value));
    });
    $('budgetSave').addEventListener('click', function () {
      var catId = $('budgetCat').value;
      var cat = findCat(catId);
      if (!cat) return;
      var v = parseAmount($('budgetInput').value);
      if (!state.budgets[ui.month]) state.budgets[ui.month] = {};
      if (v > 0) state.budgets[ui.month][catId] = v;
      else delete state.budgets[ui.month][catId];
      $('budgetPanel').hidden = true;
      render();
      toast(v > 0 ? cat.name + ' 목표를 ' + won(v) + '으로 저장했습니다.' : cat.name + ' 목표를 지웠습니다.');
    });

    // 내역: 추가 폼
    $$('[data-addtype]').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.addType = b.getAttribute('data-addtype');
        syncAddForm();
      });
    });
    $('inCat').addEventListener('change', syncAddForm);
    $('inSub').addEventListener('change', function () {
      var on = this.value === SUB_NEW;
      var inp = $('inSubNew');
      if (inp) {
        inp.hidden = !on;
        if (on) { try { inp.focus(); } catch (e) { /* 무시 */ } } else { inp.value = ''; }
      }
      syncCatTriggers();
    });
    if ($('inSubNew')) $('inSubNew').addEventListener('input', syncCatTriggers);

    /* 2단계 카테고리 선택 시트 — 대분류를 누르면 소분류 목록으로 바로 전환됩니다. */
    if ($('catPicker')) {
      $('inCatPick').addEventListener('click', function () { openAddCatPicker(1); });
      $('inSubPick').addEventListener('click', function () { openAddCatPicker(2); });
      $('catPickClose').addEventListener('click', closeCatPicker);
      $('catPickBack').addEventListener('click', function () { renderCatPick(1, -1); });
      $('catPicker').addEventListener('click', function (ev) { if (ev.target === $('catPicker')) closeCatPicker(); });
      $('catPickList').addEventListener('click', function (ev) {
        if (!catPick || !ev.target.closest) return;
        var newBtn = ev.target.closest('[data-cat-sub-new]');
        if (newBtn) { pickNewOpen(); return; }
        var subBtn = ev.target.closest('[data-cat-sub]');
        if (subBtn) { commitCatPick(subBtn.getAttribute('data-cat-sub')); return; }
        var catBtn = ev.target.closest('[data-cat-id]');
        if (catBtn) { pickCat(catBtn.getAttribute('data-cat-id')); }
      });
      $('catPickNewAdd').addEventListener('click', addCatPickSub);
      $('catPickNewInput').addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); addCatPickSub(); }
      });
    }
    $('addForm').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-quick-add]');
      if (!b) return;
      ev.preventDefault();
      var kind = b.getAttribute('data-quick-add');
      if (kind === 'method') quickAddMethodSheet();
      else if (kind === 'cat') quickAddCatSheet();
      else if (kind === 'sub') quickAddSubSheet();
    });
    $('inMethod').addEventListener('change', function () {
      state.settings.lastMethod = this.value;
      renderQuickMethods();
      syncInstallment();
    });
    $('quickMethods').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-quick-method]');
      if (!b) return;
      $('inMethod').value = b.getAttribute('data-quick-method');
      state.settings.lastMethod = $('inMethod').value;
      renderQuickMethods();
      syncInstallment();
    });
    /* 할부 — 개월 수·금액·날짜가 바뀔 때마다 회차별 금액을 미리 계산합니다. */
    if ($('inInstallment')) {
      $('inInstallment').addEventListener('change', function () {
        syncInstallment();
        if (this.value === 'custom') {
          var inp = $('inInstallmentCustom');
          if (inp) { inp.hidden = false; try { inp.focus(); } catch (e) { /* 무시 */ } }
        }
      });
    }
    if ($('inInstallmentCustom')) {
      $('inInstallmentCustom').addEventListener('input', syncInstallment);
      $('inInstallmentCustom').addEventListener('change', syncInstallment);
    }
    $('inAmount').addEventListener('input', syncInstallment);
    $('inDate').addEventListener('change', syncInstallment);
    $('addForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var date = $('inDate').value;
      var amount = parseAmount($('inAmount').value);
      if (!validDate(date)) { toast('날짜를 확인해 주세요.'); $('inDate').focus(); return; }
      if (!amount) { toast('금액을 1원 이상 입력해 주세요.'); $('inAmount').focus(); return; }
      if (amount > 1000000000) { toast('금액은 10억원 이하로 입력해 주세요.'); return; }
      var cat = findCat($('inCat').value);
      if (!cat) { toast('대분류를 골라 주세요.'); return; }
      var subPick = $('inSub').value;
      var subText = String(subPick === SUB_NEW ? $('inSubNew').value : subPick).trim().slice(0, 20);
      var methodId = $('inMethod').value;
      var months = (ui.addType === 'expense' && bucketOf(methodId) === 'credit') ? installmentMonths() : 1;
      if (months === 0) { toast('할부 개월 수를 2~120 사이로 입력해 주세요.'); $('inInstallmentCustom').focus(); return; }
      if (months > 1 && amount < months) { toast('금액이 할부 개월 수보다 적습니다. 금액이나 개월 수를 확인해 주세요.'); return; }
      var tagPick = $('inTag').value || '';
      var memoText = $('inMemo').value.trim().slice(0, 60);
      var groupId = months > 1 ? 'ig_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : '';
      var sp = months > 1 ? installmentSplit(amount, months) : null;
      for (var mi = 0; mi < months; mi++) {
        var row = {
          id: 't_' + Date.now().toString(36) + mi + Math.random().toString(36).slice(2, 6),
          date: months > 1 ? shiftMonths(date, mi) : date,
          type: ui.addType,
          catId: cat.id,
          sub: subText,
          methodId: methodId,
          amount: sp ? (mi === 0 ? sp.monthly + sp.rest : sp.monthly) : amount,
          tag: tagPick,
          memo: memoText,
          ex: false
        };
        if (sp) row.installment = { groupId: groupId, index: mi + 1, total: months, totalAmount: amount };
        state.tx.push(row);
      }
      state.settings.lastType = ui.addType;
      state.settings.lastMethod = methodId;
      ui.month = periodMkOf(date);
      ui.year = Number(date.slice(0, 4));
      ui.ftype = 'all'; ui.fcat = 'all'; ui.q = '';
      $('inAmount').value = '';
      $('inSub').value = '';
      $('inMemo').value = '';
      $('inDate').value = date;
      if ($('inInstallment')) $('inInstallment').value = '1';
      if ($('inInstallmentCustom')) { $('inInstallmentCustom').value = ''; $('inInstallmentCustom').hidden = true; }
      refreshAll();
      syncAddForm();
      var T2 = totals(ui.month);
      var res = $('saveResult');
      res.innerHTML = '✅ <b>' + escapeHtml(cat.name) + (subText ? ' · ' + escapeHtml(subText) : '') + ' ' + won(amount) + '</b>'
        + (months > 1
          ? ' <b>' + months + '개월 할부</b> · 매월 ' + won(sp.monthly) + (sp.rest ? ' (1회차 ' + won(sp.monthly + sp.rest) + ')' : '')
            + ' · ' + date.slice(0, 7) + ' ~ ' + shiftMonths(date, months - 1).slice(0, 7) + ' 카드 대금으로 나눠 기록했습니다.'
          : ' 기록')
        + ' · 이번 기간 남은 현금 <b>' + won(T2.remaining) + '</b>';
      res.hidden = false;
      toast(months > 1
        ? months + '개월 할부로 나눠 ' + months + '건을 기록했습니다. ' + date.slice(0, 7) + '부터 ' + shiftMonths(date, months - 1).slice(0, 7) + '까지 매달 1회차씩 잡힙니다.'
        : '기록했습니다. ' + ui.month + ' 장부에 반영했습니다.');
    });
    $('searchInput').addEventListener('input', function () {
      ui.q = this.value;
      renderEntries();
      save();
    });
    $('sortSelect').addEventListener('change', function () {
      ui.sort = this.value;
      renderEntries();
      save();
    });
    $('typeFilter').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ftype]');
      if (!b) return;
      ui.ftype = b.getAttribute('data-ftype');
      deleteArmId = null;
      renderEntries();
      save();
    });
    $('catFilter').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-fcat]');
      if (!b) return;
      ui.fcat = b.getAttribute('data-fcat');
      deleteArmId = null;
      renderEntries();
      save();
    });
    $('methodFilter').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-fbucket]');
      if (!b) return;
      ui.fbucket = b.getAttribute('data-fbucket');
      deleteArmId = null;
      renderEntries();
      save();
    });
    $$('[data-bucket-jump]').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.fbucket = b.getAttribute('data-bucket-jump');
        ui.ftype = 'all';
        ui.fcat = 'all';
        switchTab('home', 'entries');
        renderEntries();
        save();
      });
    });

    $('entryList').addEventListener('click', function (ev) {
      var t = ev.target;
      var edit = t.closest('[data-edit]');
      var dup = t.closest('[data-dup]');
      var copy = t.closest('[data-copy]');
      var del = t.closest('[data-del]');
      var delGrp = t.closest('[data-del-group]');
      var fEdit = t.closest('[data-fixed-edit]');
      var fDel = t.closest('[data-fixed-del]');
      var fMonth = t.closest('[data-fixed-month]');
      if (copy) { copyTx(copy.getAttribute('data-copy')); return; }
      if (delGrp) {
        var gidE = delGrp.getAttribute('data-del-group');
        if (deleteArmId !== 'g:' + gidE) { deleteArmId = 'g:' + gidE; renderEntries(); return; }
        removeInstallmentGroup(gidE);
        return;
      }
      if (edit) { txSheet(edit.getAttribute('data-edit')); return; }
      if (dup) { duplicateTx(dup.getAttribute('data-dup')); return; }
      if (fEdit) { fixedSheet(fEdit.getAttribute('data-fixed-edit')); return; }
      if (fMonth) { monthOverrideSheet(fMonth.getAttribute('data-fixed-month')); return; }
      if (fDel) {
        var fid = fDel.getAttribute('data-fixed-del');
        if (deleteArmId !== fid) { deleteArmId = fid; renderEntries(); return; }
        removeFixed(fid);
        return;
      }
      if (del) {
        var id = del.getAttribute('data-del');
        if (deleteArmId !== id) { deleteArmId = id; renderEntries(); return; }
        var wasIns = isInstallment(txById(id));
        state.tx = state.tx.filter(function (x) { return x.id !== id; });
        deleteArmId = null;
        render();
        toast(wasIns ? '이 회차만 삭제했습니다. 나머지 할부 회차는 그대로 유지됩니다.' : '삭제했습니다.');
      }
    });
    $('dayList').addEventListener('click', function (ev) {
      var t = ev.target;
      var edit = t.closest('[data-edit]');
      var dup = t.closest('[data-dup]');
      var copy = t.closest('[data-copy]');
      var del = t.closest('[data-del]');
      var delGrp = t.closest('[data-del-group]');
      var fEdit = t.closest('[data-fixed-edit]');
      var fDel = t.closest('[data-fixed-del]');
      var fMonth = t.closest('[data-fixed-month]');
      if (copy) { copyTx(copy.getAttribute('data-copy')); return; }
      if (delGrp) {
        var gidD = delGrp.getAttribute('data-del-group');
        if (deleteArmId !== 'g:' + gidD) { deleteArmId = 'g:' + gidD; render(); return; }
        removeInstallmentGroup(gidD);
        return;
      }
      if (edit) { txSheet(edit.getAttribute('data-edit')); return; }
      if (dup) { duplicateTx(dup.getAttribute('data-dup')); return; }
      if (fEdit) { fixedSheet(fEdit.getAttribute('data-fixed-edit')); return; }
      if (fMonth) { monthOverrideSheet(fMonth.getAttribute('data-fixed-month')); return; }
      if (fDel) {
        var fid = fDel.getAttribute('data-fixed-del');
        if (deleteArmId !== fid) { deleteArmId = fid; render(); return; }
        removeFixed(fid);
        return;
      }
      if (del) {
        var id = del.getAttribute('data-del');
        if (deleteArmId !== id) { deleteArmId = id; render(); return; }
        var wasIns2 = isInstallment(txById(id));
        state.tx = state.tx.filter(function (x) { return x.id !== id; });
        deleteArmId = null;
        render();
        toast(wasIns2 ? '이 회차만 삭제했습니다. 나머지 할부 회차는 그대로 유지됩니다.' : '삭제했습니다.');
      }
    });

    /* 고정지출 목록(‘달력·고정 → 고정·주간’ 카드) — 수정·이번 달·삭제 버튼.
       목록을 innerHTML 로 다시 그리므로 카드에 한 번만 위임해 두면 항목이 바뀌어도 계속 동작합니다. */
    if ($('fixedList')) {
      $('fixedList').addEventListener('click', function (ev) {
        var t = ev.target;
        var fEdit = t.closest('[data-fixed-edit]');
        var fDel = t.closest('[data-fixed-del]');
        var fMonth = t.closest('[data-fixed-month]');
        if (fEdit) { fixedSheet(fEdit.getAttribute('data-fixed-edit')); return; }
        if (fMonth) { monthOverrideSheet(fMonth.getAttribute('data-fixed-month')); return; }
        if (fDel) {
          var fid = fDel.getAttribute('data-fixed-del');
          if (deleteArmId !== fid) { deleteArmId = fid; renderFixed(); return; }
          removeFixed(fid);
        }
      });
    }
    if ($('fixedCheckList')) {
      $('fixedCheckList').addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-fixed-edit]');
        if (b) fixedSheet(b.getAttribute('data-fixed-edit'));
      });
    }

    $('dupRecent').addEventListener('click', function () {
      var list = txIn(ui.month).filter(function (t) { return t.type === 'expense'; })
        .sort(function (a, b) { return b.date.localeCompare(a.date); });
      if (!list.length) { toast('복제할 지출이 없습니다. 먼저 하나 기록해 주세요.'); return; }
      duplicateTx(list[0].id);
    });
    $('emptyAdd').addEventListener('click', function () { $('inAmount').focus(); });
    $('fillExample').addEventListener('click', fillExample);
    $('fillExample2').addEventListener('click', fillExample);
    $('clearExample').addEventListener('click', clearExamples);
    $('clearExample2').addEventListener('click', clearExamples);
    $('clearExamples2').addEventListener('click', clearExamples);
    $('csvExport').addEventListener('click', exportCsv);
    $('jsonExport').addEventListener('click', exportJson);
    var importFile = $('importFile');
    var importBtn = $('importBtn');
    // label 대신 버튼 + input.click() 으로 열어, 안드로이드·인앱 웹뷰에서도 파일 선택기가 뜨게 합니다.
    if (importBtn) importBtn.addEventListener('click', function () {
      if (!importFile) return;
      try { importFile.click(); }
      catch (e) { toast('파일 선택기를 열 수 없습니다. 브라우저에서 다시 열어 주세요.'); }
    });
    if (importFile) importFile.addEventListener('change', function (ev) {
      handleImport(ev.target.files && ev.target.files[0]);
      ev.target.value = '';
    });
    var importCancel = $('importCancel');
    if (importCancel) importCancel.addEventListener('click', hideImportConfirm);
    var importReplace = $('importReplace');
    if (importReplace) importReplace.addEventListener('click', function () {
      if (pendingImport) finishImport(pendingImport);
      else hideImportConfirm();
    });
    $('resetAll').addEventListener('click', function () {
      if (!window.confirm('이 기기에 저장된 설정·기록·예시를 모두 지울까요? 되돌릴 수 없습니다.')) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
      state = defaults();
      ui = state.ui;
      normalizeUi();
      deleteArmId = null;
      refreshAll();
      syncAddForm();
      toast('모두 초기화했습니다.');
    });

    // 고정비
    $('addFixed').addEventListener('click', function () { fixedSheet(''); });
    $('resetOverrides').addEventListener('click', resetOverrides);
    $('gotoFixed').addEventListener('click', function () { switchTab('plan', 'fixed'); });
    // 복사해 둔 내역 → 입력 폼에 붙여넣기
    if ($('pasteTx')) $('pasteTx').addEventListener('click', pasteTx);

    // 예비비
    $('addReserve').addEventListener('click', function () { reserveSheet(''); });
    $('reserveList').addEventListener('click', function (ev) {
      var t = ev.target;
      var edit = t.closest('[data-reserve-edit]');
      var spend = t.closest('[data-reserve-spend]');
      var del = t.closest('[data-reserve-del]');
      var logDel = t.closest('[data-reserve-log-del]');
      if (edit) { reserveSheet(edit.getAttribute('data-reserve-edit')); return; }
      if (spend) { reserveSpendSheet(spend.getAttribute('data-reserve-spend')); return; }
      if (del) {
        var id = del.getAttribute('data-reserve-del');
        var p = reserveList().filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        if (!window.confirm('‘' + p.name + '’ 예비비를 삭제할까요?')) return;
        var y = ui.month.slice(0, 4);
        state.reserve[y] = reserveList().filter(function (x) { return x.id !== id; });
        render();
        toast('예비비 항목을 삭제했습니다.');
        return;
      }
      if (logDel) {
        var parts = logDel.getAttribute('data-reserve-log-del').split('|');
        var y2 = ui.month.slice(0, 4);
        reserveList().forEach(function (pool) {
          if (pool.id === parts[0]) pool.logs = pool.logs.filter(function (l) { return l.id !== parts[1]; });
        });
        render();
        toast('예비비 지출을 삭제했습니다.');
      }
    });

    // 카드
    $('addCardBtn').addEventListener('click', function () { cardSheet(''); });
    $('cardList').addEventListener('click', function (ev) {
      var edit = ev.target.closest('[data-card-edit]');
      var del = ev.target.closest('[data-card-del]');
      if (edit) { cardSheet(edit.getAttribute('data-card-edit')); return; }
      if (del) deleteCard(del.getAttribute('data-card-del'));
    });

    // 카드 대금 출금 완료 체크 (요약·카드 탭 공통)
    document.addEventListener('click', function (ev) {
      var adj = ev.target.closest ? ev.target.closest('[data-bill-adjust]') : null;
      if (!adj) return;
      billAdjustSheet(adj.getAttribute('data-bill-adjust'));
    });
    document.addEventListener('change', function (ev) {
      var fc = ev.target.closest ? ev.target.closest('[data-fixed-paid]') : null;
      if (fc) {
        var fid = fc.getAttribute('data-fixed-paid');
        setFixedPaid(ui.month, fid, fc.checked);
        syncFixedPaidUI(fid, fc.checked);
        toast(fc.checked ? '출금 완료 — 남은 현금에서 바로 빠졌습니다.' : '출금 완료를 해제했습니다. 예정 출금으로 돌아갑니다.');
        return;
      }
      var cb = ev.target.closest ? ev.target.closest('[data-bill-paid]') : null;
      if (!cb) return;
      setBillPaid(ui.month, cb.getAttribute('data-bill-paid'), cb.checked);
      renderSummary();
      renderCards();
      renderReport();
      toast(cb.checked ? '카드 대금 출금 완료 — 남은 현금에서 바로 빠졌습니다.' : '출금 완료를 해제했습니다. 예정으로 돌아갑니다.');
    });

    // 연간·순자산
    $('prevYear').addEventListener('click', function () { ui.year = Math.max(2000, ui.year - 1); renderAnnual(); renderNet(); save(); });
    $('nextYear').addEventListener('click', function () { ui.year = Math.min(2100, ui.year + 1); renderAnnual(); renderNet(); save(); });
    $('annualRows').addEventListener('click', function (ev) {
      var tr = ev.target.closest('[data-goto-mk]');
      if (!tr) return;
      ui.month = tr.getAttribute('data-goto-mk');
      ui.year = Number(ui.month.slice(0, 4));
      ui.day = '';
      switchTab('home', 'entries');
      refreshAll();
    });
    $('addAsset').addEventListener('click', assetSheet);
    $('assetList').addEventListener('click', function (ev) {
      var del = ev.target.closest('[data-asset-del]');
      if (!del) return;
      var id = del.getAttribute('data-asset-del');
      var a = state.assets.filter(function (x) { return x.id === id; })[0];
      if (!a) return;
      if (!window.confirm('‘' + a.name + '’ ' + won(a.amount) + ' 기록을 삭제할까요?')) return;
      state.assets = state.assets.filter(function (x) { return x.id !== id; });
      render();
      toast('순자산 기록을 삭제했습니다.');
    });

    // 설정
    $('setStartDay').addEventListener('change', function () {
      state.settings.startDay = clampInt(this.value, 1, 28, 1);
      ui.day = '';
      refreshAll();
      syncAddForm();
      toast('가계부 시작일을 ' + state.settings.startDay + '일로 바꿨습니다. 기간과 달력이 다시 계산됐습니다.');
    });
    $('setSalary').addEventListener('change', function () {
      var v = parseAmount(this.value);
      state.settings.salary = Math.min(1000000000, v);
      this.value = formatAmount(state.settings.salary);
      renderSummary();
      save();
      toast('본업 월급을 ' + won(state.settings.salary) + '으로 저장했습니다.');
    });
    $('setSideAuto').addEventListener('change', function () {
      state.settings.sideAuto = this.checked;
      render();
    });
    $('setSideStatus').addEventListener('change', function () {
      state.settings.sideStatus = this.value;
      render();
    });
    $('setCarryOver').addEventListener('change', function () {
      state.settings.carryOver = this.checked;
      render();
      toast(state.settings.carryOver ? '전월 남은 현금 이월을 켰습니다. 지난달 남은 현금이 이번 달로 넘어옵니다.' : '전월 남은 현금 이월을 껐습니다. 이번 달 수입·지출만으로 계산합니다.');
    });
    $('setCarryStartMonth').addEventListener('change', function () {
      var v = String(this.value || '').trim();
      state.settings.carryStartMonth = validMonth(v) ? v : '';
      if (v && !validMonth(v)) this.value = '';
      render();
      toast(state.settings.carryStartMonth ? '이월 시작월을 ' + state.settings.carryStartMonth + '(으)로 정했습니다.' : '이월 시작월을 자동(첫 현금 기록 달)으로 되돌렸습니다.');
    });
    $('setOpeningBalance').addEventListener('change', function () {
      var v = Math.min(1000000000000, parseAmount(this.value));
      state.settings.openingBalance = v;
      this.value = v > 0 ? formatAmount(v) : '';
      render();
      toast(v > 0 ? '이월 시작 잔액을 ' + won(v) + '으로 저장했습니다.' : '이월 시작 잔액을 비웠습니다(0원부터).');
    });

    $('methodForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = $('methodName').value.trim().slice(0, 12);
      if (!name) return;
      if (state.methods.some(function (m) { return m.name === name; }) || state.cards.some(function (c) { return c.name === name; })) {
        toast('같은 이름의 결제수단이 이미 있습니다.');
        return;
      }
      state.methods.push({ id: 'm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), name: name, bucket: $('methodBucket').value === 'check' ? 'check' : 'cash' });
      $('methodName').value = '';
      syncAddForm();
      render();
      toast('결제수단을 추가했습니다.');
    });
    $('methodList').addEventListener('click', function (ev) {
      var del = ev.target.closest('[data-method-del]');
      if (!del) return;
      var id = del.getAttribute('data-method-del');
      var m = findMethod(id);
      if (!m) return;
      if (!window.confirm('‘' + m.name + '’ 결제수단을 삭제할까요? 이 수단의 기록은 현금으로 옮깁니다.')) return;
      state.tx.forEach(function (t) { if (t.methodId === id) t.methodId = 'cash'; });
      state.fixedMaster.forEach(function (f) { if (f.methodId === id) f.methodId = 'cash'; });
      state.methods = state.methods.filter(function (x) { return x.id !== id; });
      syncAddForm();
      render();
      toast('결제수단을 삭제했습니다.');
    });

    $('catForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = $('catName').value.trim().slice(0, 12);
      if (!name) return;
      if (state.categories.some(function (c) { return c.name === name; })) { toast('같은 이름의 대분류가 있습니다.'); return; }
      state.categories.push({ id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), name: name, type: $('catType').value, budget: 0, subs: [] });
      $('catName').value = '';
      syncAddForm();
      render();
      toast('대분류를 추가했습니다.');
    });
    $('catManage').addEventListener('click', function (ev) {
      var subAdd = ev.target.closest('[data-sub-add]');
      var subDel = ev.target.closest('[data-sub-del]');
      var catDel = ev.target.closest('[data-cat-del]');
      if (subAdd) {
        var cid = subAdd.getAttribute('data-sub-add');
        var input = $('catManage').querySelector('[data-sub-input="' + cid + '"]');
        var val = input ? input.value.trim().slice(0, 20) : '';
        var c = findCat(cid);
        if (!c || !val) return;
        if (c.subs.indexOf(val) < 0) c.subs.push(val);
        if (input) input.value = '';
        syncAddForm();
        render();
        return;
      }
      if (subDel) {
        var parts = subDel.getAttribute('data-sub-del').split('|');
        var c2 = findCat(parts[0]);
        if (!c2) return;
        c2.subs = c2.subs.filter(function (s) { return s !== parts[1]; });
        render();
        return;
      }
      if (catDel) {
        var id = catDel.getAttribute('data-cat-del');
        var cat = findCat(id);
        if (!cat) return;
        if (state.categories.filter(function (c) { return c.type === cat.type; }).length <= 1) {
          toast('이 구분의 마지막 대분류는 지울 수 없습니다.');
          return;
        }
        if (!window.confirm('‘' + cat.name + '’ 대분류를 삭제할까요? 이 분류의 기록은 같은 구분의 다른 대분류로 옮깁니다.')) return;
        var repl = state.categories.filter(function (c) { return c.type === cat.type && c.id !== id; })[0];
        state.tx.forEach(function (t) { if (t.catId === id) t.catId = repl.id; });
        state.fixedMaster.forEach(function (f) { if (f.catId === id) f.catId = repl.id; });
        Object.keys(state.budgets).forEach(function (mk) {
          if (state.budgets[mk] && Object.prototype.hasOwnProperty.call(state.budgets[mk], id)) delete state.budgets[mk][id];
        });
        state.categories = state.categories.filter(function (c) { return c.id !== id; });
        syncAddForm();
        render();
        toast('대분류를 삭제했습니다.');
      }
    });

    $('tagForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = $('tagName').value.trim().replace(/^#/, '').slice(0, 9);
      if (!v) return;
      var tag = '#' + v;
      if (state.tags.indexOf(tag) >= 0) { toast('같은 태그가 있습니다.'); return; }
      state.tags.push(tag);
      $('tagName').value = '';
      syncAddForm();
      render();
      toast('태그를 추가했습니다.');
    });
    $('tagList').addEventListener('click', function (ev) {
      var del = ev.target.closest('[data-tag-del]');
      if (!del) return;
      var tag = del.getAttribute('data-tag-del');
      state.tags = state.tags.filter(function (t) { return t !== tag; });
      state.tx.forEach(function (t) { if (t.tag === tag) t.tag = ''; });
      syncAddForm();
      render();
      toast('태그를 삭제했습니다.');
    });

    // 시트
    $('sheetCancel').addEventListener('click', closeSheet);
    $('editSheet').addEventListener('click', function (ev) { if (ev.target === $('editSheet')) closeSheet(); });
    $('sheetForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (sheetSubmit) sheetSubmit(sheetData());
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if ($('catPicker') && !$('catPicker').hidden) { closeCatPicker(); return; }
        if ($('calcSheet') && !$('calcSheet').hidden) { calcClose(); return; }
        if (!$('editSheet').hidden) closeSheet();
        if (!$('installSheet').hidden) closeInstallSheet();
      }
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

    // 테마
    $('themeBtn').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('pickle-theme', next);
        localStorage.setItem('hub-theme', next);
      } catch (e) { /* 무시 */ }
      paintThemeIcon();
    });

    // 홈 화면 설치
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
    $('installBtn').addEventListener('click', startInstall);
    $('installCta').addEventListener('click', startInstall);
    $('resetFab').addEventListener('click', resetFab);
    $('installDismiss').addEventListener('click', function () {
      setInstallDismissed();
      refreshInstall();
      toast('나중에 브라우저 메뉴에서도 설치할 수 있습니다.');
    });
    $('installSheetClose').addEventListener('click', closeInstallSheet);
    $('installSheet').addEventListener('click', function (ev) {
      if (ev.target === $('installSheet')) closeInstallSheet();
    });

    // 다른 탭에서 바뀐 기록·부업 가계부
    window.addEventListener('storage', function (ev) {
      if (ev.key === KEY) { load(); ui = state.ui; normalizeUi(); refreshAll(); syncAddForm(); }
      else if (ev.key === SIDE_KEY) { renderSummary(); }
    });
  }

  function normalizeUi() {
    if (typeof ui.q !== 'string') ui.q = '';
    if (['date-desc', 'date-asc', 'amount-desc'].indexOf(ui.sort) < 0) ui.sort = 'date-desc';
    if (['all', 'expense', 'fixed', 'saving', 'income'].indexOf(ui.ftype) < 0) ui.ftype = 'all';
    if (['all', 'cash', 'check', 'credit'].indexOf(ui.fbucket) < 0) ui.fbucket = 'all';
    if (!ui.fcat) ui.fcat = 'all';
    if (!TYPES[ui.addType]) ui.addType = TYPES[state.settings.lastType] ? state.settings.lastType : 'expense';
    if (typeof ui.day !== 'string') ui.day = '';
    if (typeof ui.reportDetail !== 'boolean') ui.reportDetail = false;
    if (!ui.sub || typeof ui.sub !== 'object') ui.sub = { home: 'entries', plan: 'calendar', money: 'cards', year: 'annual' };
  }

  function refreshAll() { render(); }

  function paintThemeIcon() {
    $('themeIcon').textContent = document.documentElement.getAttribute('data-theme') === 'light' ? '☾' : '☀';
  }

  /* ── 플로팅 ‘바로 입력’ (드래그로 위치 이동) ───────── */
  var FAB_KEY = 'lifeLedger.fabPos.v1';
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

  /* ── 홈 화면 설치 안내 ─────────────────────────────── */
  function installKey() { return 'lifeLedger.installDismissed.v1'; }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function isInstallDismissed() { try { return localStorage.getItem(installKey()) === '1'; } catch (e) { return false; } }
  function setInstallDismissed() { try { localStorage.setItem(installKey(), '1'); } catch (e) { /* 무시 */ } }
  function refreshInstall() {
    var hide = isStandalone() || isInstallDismissed();
    $('installBanner').hidden = hide;
    $('installBtn').hidden = hide || !installPrompt;
  }
  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function startInstall() {
    if (installPrompt) {
      var prompt = installPrompt;
      installPrompt = null;
      try {
        prompt.prompt();
        if (prompt.userChoice && prompt.userChoice.then) {
          prompt.userChoice.then(function () { refreshInstall(); });
        } else refreshInstall();
      } catch (e) { openInstallSheet(); }
      return;
    }
    openInstallSheet();
  }
  function openInstallSheet() {
    var steps, sub;
    if (isIOS()) {
      sub = '아이폰·아이패드는 Safari에서만 홈 화면에 추가할 수 있습니다.';
      steps = ['Safari 하단의 <b>공유 버튼(□↑)</b>을 누르세요.', '목록을 내려 <b>‘홈 화면에 추가’</b>를 선택하세요.', '오른쪽 위 <b>‘추가’</b>를 누르면 홈 화면에 아이콘이 생깁니다.'];
    } else if (/Android/i.test(navigator.userAgent || '')) {
      sub = 'Chrome은 주소창 오른쪽 메뉴에서 바로 설치할 수 있습니다.';
      steps = ['오른쪽 위 <b>⋮ 메뉴</b>를 누르세요.', '<b>‘앱 설치’</b> 또는 <b>‘홈 화면에 추가’</b>를 선택하세요.', '<b>‘설치’</b>를 누르면 주소창 없이 앱처럼 열립니다.'];
    } else {
      sub = '브라우저 메뉴에서 홈 화면에 추가를 선택하면 앱처럼 열립니다.';
      steps = ['브라우저 오른쪽 위 <b>메뉴</b>를 여세요.', '<b>‘앱 설치’</b> 또는 <b>‘홈 화면에 추가’</b>를 선택하세요.', '이름을 확인하고 <b>‘추가’</b>를 누르세요.'];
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

  /* ── 월간 결산 리포트 ─────────────────────────────── */
  var reportImageUrl = '';

  function reportData(mk) {
    var T = totals(mk);
    var ns = noSpendStats(mk);
    var byCat = {};
    expensesIn(mk).forEach(function (e) { byCat[e.catId] = (byCat[e.catId] || 0) + e.amount; });
    var top = Object.keys(byCat).map(function (id) { return { id: id, sum: byCat[id] }; })
      .sort(function (a, b) { return b.sum - a.sum; }).slice(0, 5);
    var items = expensesIn(mk).slice().sort(function (a, b) { return b.amount - a.amount; }).slice(0, 6);
    return { mk: mk, T: T, ns: ns, top: top, items: items };
  }

  function reportText(mk, detail) {
    var d = reportData(mk);
    var T = d.T;
    var p = parseMK(mk);
    var r = periodRange(mk);
    var rangeLabel = (r.start.getMonth() + 1) + '/' + pad2(r.start.getDate()) + '~' + (r.end.getMonth() + 1) + '/' + pad2(r.end.getDate());
    var lines = [];
    lines.push('📒 ' + p.y + '년 ' + p.m + '월 생활 가계부 결산');
    lines.push('(' + rangeLabel + ' · ' + periodDays(mk) + '일)');
    lines.push('');
    if (!T.income && !T.expense && !T.saving && !T.carryIn) {
      lines.push('▪ 아직 이번 기간 기록이 없습니다.');
    } else {
      if (T.carryIn) lines.push('▪ 전월 이월 현금 ' + signedWon(T.carryIn));
      lines.push('▪ 실제 남은 현금 ' + won(T.remaining)
        + (T.cashOutPlanned > 0 ? ' (예정 출금 반영 후 ' + won(T.remainingAfter) + ')' : ''));
      lines.push('▪ 수입 ' + won(T.income) + ' / 지출 ' + won(T.expense));
      lines.push('▪ 현금·이체 ' + won(T.byBucket.cash) + ' · 체크 ' + won(T.byBucket.check));
      lines.push('▪ 신용카드 ' + won(T.byBucket.credit) + ' (다음 달 청구)');
      lines.push('▪ 전월 카드 대금 ' + won(T.bills.total));
      var saveGoalR = catsByType('saving').reduce(function (a, c) { return a + budgetFor(mk, c.id); }, 0);
      lines.push('▪ 저축 ' + won(T.saving) + ' · 저축률 ' + Math.round(T.savingRate) + '%'
        + (saveGoalR ? ' · 목표 ' + Math.round((T.saving / saveGoalR) * 100) + '%' : ''));
      lines.push('▪ 무지출 Day ' + d.ns.count + '일 / ' + d.ns.elapsed + '일');
      if (d.top.length) {
        lines.push('▪ 많이 쓴 곳: ' + d.top.slice(0, 3).map(function (x) { return catName(x.id) + ' ' + won(x.sum); }).join(' · '));
      }
    }
    if (detail) {
      lines.push('');
      lines.push('▪ 주요 지출');
      if (!d.items.length) lines.push('  · 기록 없음');
      d.items.forEach(function (e) {
        var row = e.row || {};
        var name = e.kind === 'fixed' ? row.name : (catName(e.catId) + (row.sub ? ' · ' + row.sub : ''));
        lines.push('  · ' + e.date.slice(5).replace('-', '.') + ' ' + name + ' ' + won(e.amount) + ' (' + instName(e.methodId) + ')');
      });
    }
    lines.push('');
    lines.push('생활 가계부 · ufssdf987-creator.github.io/life-ledger');
    return lines.join('\n');
  }

  function roundRect(g, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  function fitFont(g, text, max, size, weight, family) {
    var s = size;
    do {
      g.font = weight + ' ' + s + 'px ' + family;
      s -= 2;
    } while (s > 14 && g.measureText(text).width > max);
  }

  function drawReportCard(mk) {
    var d = reportData(mk);
    var T = d.T;
    var p = parseMK(mk);
    var r = periodRange(mk);
    var detail = !!ui.reportDetail;
    var W = 1080;
    var H = detail ? 1650 : 1350;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var g = c.getContext('2d');
    var SANS = '"Noto Sans KR", "Pretendard", sans-serif';
    var SERIF = '"Noto Serif KR", serif';

    var grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#141311');
    grad.addColorStop(.55, '#181613');
    grad.addColorStop(1, '#1C1A17');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#3A352E';
    g.lineWidth = 2;
    roundRect(g, 34, 34, W - 68, H - 68, 26);
    g.stroke();

    var X = 84;
    g.fillStyle = '#C5A46D';
    g.font = '600 34px ' + SERIF;
    g.fillText('생활 가계부', X, 112);
    g.textAlign = 'right';
    g.fillStyle = '#8B8175';
    g.font = '24px ' + SANS;
    g.fillText('월간 결산', W - X, 110);
    g.textAlign = 'left';

    g.fillStyle = '#F2EDE4';
    g.font = 'bold 64px ' + SANS;
    g.fillText(p.y + '년 ' + p.m + '월 결산', X, 198);
    g.fillStyle = '#A39A8E';
    g.font = '28px ' + SANS;
    g.fillText((r.start.getMonth() + 1) + '월 ' + r.start.getDate() + '일 ~ ' + (r.end.getMonth() + 1) + '월 ' + r.end.getDate() + '일 · ' + periodDays(mk) + '일', X, 246);
    g.strokeStyle = '#2E2A25';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X, 284);
    g.lineTo(W - 84, 284);
    g.stroke();

    g.fillStyle = '#A39A8E';
    g.font = '28px ' + SANS;
    g.fillText('실제 남은 현금 (통장 가용액)', X, 348);
    var remainText = won(T.remaining);
    fitFont(g, remainText, W - X * 2, 92, 'bold', SANS);
    g.fillStyle = T.remaining < 0 ? '#D97757' : '#E4CDA0';
    g.fillText(remainText, X, 452);
    if (T.carryIn) {
      g.fillStyle = '#A39A8E';
      g.font = '24px ' + SANS;
      g.fillText('전월 이월 ' + signedWon(T.carryIn) + ' 포함', X, 498);
    }

    var cols = [
      { label: '수입', value: won(T.income), color: '#F2EDE4' },
      { label: '지출(소비)', value: won(T.expense), color: '#F2EDE4' },
      { label: '저축', value: won(T.saving), color: '#8FBF9F' }
    ];
    var colW = (W - X * 2) / 3;
    cols.forEach(function (col, i) {
      var cx = X + colW * i;
      g.fillStyle = '#8B8175';
      g.font = '24px ' + SANS;
      g.fillText(col.label, cx, 534);
      fitFont(g, col.value, colW - 24, 36, 'bold', SANS);
      g.fillStyle = col.color;
      g.fillText(col.value, cx, 582);
    });

    var chips = [
      { label: '현금·계좌이체', value: won(T.byBucket.cash), color: '#8FBF9F' },
      { label: '체크카드', value: won(T.byBucket.check), color: '#A9C3CF' },
      { label: '신용카드 (다음 달)', value: won(T.byBucket.credit), color: '#D97757' }
    ];
    var cw = (W - X * 2 - 24) / 3;
    chips.forEach(function (ch, i) {
      var cx = X + i * (cw + 12);
      g.fillStyle = '#211E1A';
      roundRect(g, cx, 626, cw, 110, 16);
      g.fill();
      g.strokeStyle = '#2E2A25';
      g.lineWidth = 2;
      roundRect(g, cx, 626, cw, 110, 16);
      g.stroke();
      g.fillStyle = '#A39A8E';
      g.font = '22px ' + SANS;
      g.fillText(ch.label, cx + 18, 664);
      fitFont(g, ch.value, cw - 32, 32, 'bold', SANS);
      g.fillStyle = ch.color;
      g.fillText(ch.value, cx + 18, 710);
    });

    g.fillStyle = '#F2EDE4';
    g.font = 'bold 34px ' + SANS;
    g.fillText('무지출 Day ' + d.ns.count + '일', X, 796);
    g.fillStyle = '#8B8175';
    g.font = '24px ' + SANS;
    g.fillText('저축률 ' + Math.round(T.savingRate) + '% · 저축 목표 ' + Math.round(T.savingGoalPct) + '% · 카드 대금 ' + won(T.bills.total), X, 838);

    g.strokeStyle = '#2E2A25';
    g.beginPath();
    g.moveTo(X, 874);
    g.lineTo(W - 84, 874);
    g.stroke();

    g.fillStyle = '#C5A46D';
    g.font = '600 30px ' + SERIF;
    g.fillText('많이 쓴 분류', X, 924);

    var topN = detail ? 3 : Math.min(4, d.top.length);
    var maxSum = d.top.length ? d.top[0].sum : 1;
    d.top.slice(0, topN).forEach(function (t, i) {
      var y = 974 + i * 62;
      g.fillStyle = '#D6CFC2';
      g.font = '28px ' + SANS;
      fitFont(g, catName(t.id), W - X * 2 - 260, 28, 'normal', SANS);
      g.fillText(catName(t.id), X, y);
      g.textAlign = 'right';
      g.fillStyle = '#F2EDE4';
      g.font = 'bold 28px ' + SANS;
      g.fillText(won(t.sum), W - 84, y);
      g.textAlign = 'left';
      g.fillStyle = '#2E2A25';
      roundRect(g, X, y + 12, W - 168, 8, 4);
      g.fill();
      g.fillStyle = '#C5A46D';
      roundRect(g, X, y + 12, Math.max(8, (W - 168) * (t.sum / maxSum)), 8, 4);
      g.fill();
    });

    if (detail) {
      g.strokeStyle = '#2E2A25';
      g.beginPath();
      g.moveTo(X, 1146);
      g.lineTo(W - 84, 1146);
      g.stroke();
      g.fillStyle = '#C5A46D';
      g.font = '600 28px ' + SERIF;
      g.fillText('주요 지출', X, 1196);
      d.items.forEach(function (e, i) {
        if (i > 5) return;
        var row = e.row || {};
        var name = e.kind === 'fixed' ? row.name : (catName(e.catId) + (row.sub ? ' · ' + row.sub : ''));
        var y = 1244 + i * 56;
        g.fillStyle = '#A39A8E';
        g.font = '24px ' + SANS;
        g.fillText(e.date.slice(5).replace('-', '.') + '  ' + instName(e.methodId), X, y);
        fitFont(g, name, 460, 24, 'normal', SANS);
        g.fillStyle = '#F2EDE4';
        g.fillText(name, X + 210, y);
        g.textAlign = 'right';
        g.font = 'bold 26px ' + SANS;
        g.fillText(won(e.amount), W - 84, y);
        g.textAlign = 'left';
      });
    }

    g.fillStyle = '#8B8175';
    g.font = '22px ' + SANS;
    g.fillText('ufssdf987-creator.github.io/life-ledger', X, H - 86);
    g.textAlign = 'right';
    g.fillText('입력값은 기기에만 저장됩니다', W - X, H - 86);
    g.textAlign = 'left';

    return c.toDataURL('image/png');
  }

  function ensureReportImage() {
    try {
      reportImageUrl = drawReportCard(ui.month);
      var img = $('reportCardImg');
      if (img) {
        img.src = reportImageUrl;
        img.hidden = false;
      }
      $('reportCardEmpty').hidden = true;
    } catch (e) {
      reportImageUrl = '';
      var empty = $('reportCardEmpty');
      if (empty) {
        empty.hidden = false;
        empty.textContent = '이미지를 만들지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.';
      }
    }
  }

  function renderReport() {
    var mk = ui.month;
    $('reportBadge').textContent = mk;
    if ($('reportSize')) $('reportSize').textContent = ui.reportDetail ? 'PNG 1080×1650' : 'PNG 1080×1350';
    $('reportPreview').textContent = reportText(mk, ui.reportDetail);
    $$('[data-report]').forEach(function (b) {
      var on = (b.getAttribute('data-report') === 'detail') === !!ui.reportDetail;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (ui.tab === 'year' && ui.sub.year === 'report') ensureReportImage();
  }

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand('copy');
        toast('결산 텍스트를 복사했습니다. 카톡·문자에 붙여넣으세요.');
      } catch (e) {
        toast('복사가 막혔습니다. 미리보기를 길게 눌러 복사해 주세요.');
      }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('결산 텍스트를 복사했습니다. 카톡·문자에 붙여넣으세요.');
      }, fallback);
    } else fallback();
  }

  function downloadReportImage() {
    if (!reportImageUrl) ensureReportImage();
    if (!reportImageUrl) { toast('이미지를 만들지 못했습니다.'); return; }
    var a = document.createElement('a');
    a.href = reportImageUrl;
    a.download = '생활가계부-' + ui.month + '-결산.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast('결산 카드 이미지를 저장했습니다.');
  }

  function shareReport() {
    var text = reportText(ui.month, ui.reportDetail);
    if (!reportImageUrl) ensureReportImage();
    if (!navigator.share) {
      copyText(text);
      downloadReportImage();
      return;
    }
    var finish = function () { toast('공유 창을 열었습니다.'); };
    if (reportImageUrl && navigator.canShare && window.File && window.FileList && window.DataTransfer) {
      fetch(reportImageUrl).then(function (r) { return r.blob(); }).then(function (blob) {
        var file = new File([blob], '생활가계부-' + ui.month + '-결산.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: '생활 가계부 결산', text: text });
        }
        return navigator.share({ title: '생활 가계부 결산', text: text });
      }).then(finish).catch(function () { /* 사용자가 취소했거나 공유 미지원 */ });
    } else {
      navigator.share({ title: '생활 가계부 결산', text: text }).then(finish).catch(function () { /* 취소 */ });
    }
  }

  /* ── 쿠팡 파트너스 오늘의 특가 (조용한 참고 카드) ─── */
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
        if (!best || d > best.discount) best = { discount: d, name: it.short || it.name || '오늘의 특가', url: String(it.url) };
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
  var UPDATE_KEY = 'lifeLedger.updateNote.2026-12-10';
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
    ui = state.ui;
    normalizeUi();
    if (!ui.month) ui.month = monthKeyOf(todayDate());
    if (!ui.year) ui.year = Number(ui.month.slice(0, 4));

    // 해시로 탭 열기 (#entries 등)
    var hash = (location.hash || '').replace('#', '');
    var LEGACY_HASH = { summary: ['home', 'summary'], entries: ['home', 'entries'], calendar: ['plan', 'calendar'], fixed: ['plan', 'fixed'], cards: ['money', 'cards'], reserve: ['money', 'reserve'], annual: ['year', 'annual'], report: ['year', 'report'], settings: ['year', 'settings'] };
    if (LEGACY_HASH[hash]) { ui.tab = LEGACY_HASH[hash][0]; ui.sub[ui.tab] = LEGACY_HASH[hash][1]; }

    attachMoneyFormat($('inAmount'));
    attachMoneyFormat($('setSalary'));
    attachMoneyFormat($('setOpeningBalance'));
    attachMoneyFormat($('budgetInput'));
    $('inDate').value = todayISO();
    syncAddForm();
    paintThemeIcon();
    bind();
    render();
    refreshInstall();
    initFab();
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
