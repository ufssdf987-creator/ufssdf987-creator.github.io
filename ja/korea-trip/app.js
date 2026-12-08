/*!
 * app.js — 韓国旅行 予算・割り勘・タックスリファンド計算機
 * 計算は calc.js、設定は config.js。
 */
(function () {
  'use strict';

  var C = window.JATripCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js failed to load.');
    return;
  }

  var STORE_KEY = 'jatrip.state.v1';
  var THEME_KEY = 'jatrip.theme';
  var TABS = ['budget', 'split', 'refund'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return '₩' + Math.round(Math.abs(Number(n) || 0)).toLocaleString('ja-JP'); }
  function wonShort(v) {
    var n = Math.abs(Number(v) || 0);
    if (n >= 1000000) return '₩' + (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 10000) return '₩' + Math.round(n / 1000) + 'K';
    return won(n);
  }
  function yen(n) { return '¥' + Math.round(Math.abs(Number(n) || 0)).toLocaleString('ja-JP'); }
  function pct(v, d) { return (Number(v) || 0).toFixed(d == null ? 1 : d) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function unitOf(code) { return code === 'JPY' ? '円' : code === 'USD' ? '$' : 'ウォン'; }

  var TRANSFERS = {
    seoul: [
      { v: 4750, label: 'AREX 各駅停車 — 4,750ウォン' },
      { v: 13000, label: 'AREX 直通 — 13,000ウォン' },
      { v: 70000, label: 'タクシー — 約70,000ウォン' },
      { v: 0, label: '手配済み・不要' }
    ],
    busan: [
      { v: 1600, label: '金海空港 軽電鉄＋地下鉄 — 1,600ウォン' },
      { v: 6000, label: 'リムジン 西面・釜田方面 — 6,000ウォン' },
      { v: 9500, label: 'リムジン 海雲台方面 — 9,500ウォン' },
      { v: 35000, label: 'タクシー — 約35,000ウォン' },
      { v: 0, label: '手配済み・不要' }
    ]
  };

  var state = {
    tab: 'budget',
    city: 'seoul',
    nights: 2,
    people: 2,
    currency: 'JPY',
    fxAuto: true,
    rate: C.RATES.JPY,
    hotel: 14000,
    food: 5000,
    activities: 2000,
    pass: 'climate3',
    rides: 4,
    transferKRW: 13000,
    roundTrip: true,
    shopping: 30000,
    receipts: 3,
    used: 0,
    paid: [0, 0, 0, 0],
    firstCard: true
  };

  function per() {
    var hit = C.CURRENCIES.filter(function (c) { return c.code === state.currency; })[0];
    return hit ? hit.per : 1;
  }

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    if (C.CITIES[raw.city]) state.city = raw.city;
    if (C.RATES[raw.currency]) state.currency = raw.currency;
    ['rate', 'hotel', 'food', 'activities', 'shopping'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    ['nights', 'people', 'receipts', 'rides'].forEach(function (k) {
      var v = parseInt(raw[k], 10);
      if (isFinite(v) && v >= 0) state[k] = v;
    });
    if (raw.pass) state.pass = raw.pass;
    if (raw.transferKRW != null) state.transferKRW = parseFloat(raw.transferKRW) || 0;
    if (typeof raw.roundTrip === 'boolean') state.roundTrip = raw.roundTrip;
    if (Array.isArray(raw.paid)) {
      for (var i = 0; i < 4; i++) {
        var p = parseFloat(raw.paid[i]);
        if (isFinite(p) && p >= 0) state.paid[i] = p;
      }
    }
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
    }, 160);
  }

  var el = {};
  function cacheEls() {
    el.cityButtons = $$('[data-city]');
    el.nights = $('#inNights');
    el.people = $('#inPeople');
    el.currency = $('#inCurrency');
    el.rate = $('#inRate');
    el.hotel = $('#inHotel');
    el.food = $('#inFood');
    el.activities = $('#inActivities');
    el.pass = $('#inPass');
    el.rides = $('#inRides');
    el.transfer = $('#inTransfer');
    el.roundTrip = $('#inRoundTrip');
    el.shopping = $('#inShopping');
    el.receipts = $('#inReceipts');
    el.used = $('#inUsed');
    el.nightsBadge = $('#nightsBadge');
    el.peopleBadge = $('#peopleBadge');
    el.rateBadge = $('#rateBadge');
    el.rateUnit = $('#rateUnit');
    el.hotelBadge = $('#hotelBadge');
    el.foodBadge = $('#foodBadge');
    el.activitiesBadge = $('#activitiesBadge');
    el.ridesBadge = $('#ridesBadge');
    el.shoppingBadge = $('#shoppingBadge');
    el.receiptsBadge = $('#receiptsBadge');
    el.usedBadge = $('#usedBadge');
    el.cityNote = $('#cityNote');
    el.daysNote = $('#daysNote');
    el.transitTotal = $('#transitTotal');
    el.transitNote = $('#transitNote');
    el.qsKRW = $('#qsKRW');
    el.qsJPY = $('#qsJPY');
    el.qsDay = $('#qsDay');
    el.totalKRW = $('#totalKRW');
    el.totalJPY = $('#totalJPY');
    el.totalBadge = $('#totalBadge');
    el.breakRows = $('#breakRows');
    el.statPerson = $('#statPerson');
    el.statDay = $('#statDay');
    el.statRefund = $('#statRefund');
    el.statNet = $('#statNet');
    el.insight = $('#insight');
    el.splitPerPerson = $('#splitPerPerson');
    el.splitPerPersonJPY = $('#splitPerPersonJPY');
    el.splitBadge = $('#splitBadge');
    el.splitRows = $('#splitRows');
    el.splitInsight = $('#splitInsight');
    el.paidFields = $('#paidFields');
    el.settleRows = $('#settleRows');
    el.settleSub = $('#settleSub');
    el.settleNote = $('#settleNote');
    el.refundKRW = $('#refundKRW');
    el.refundJPY = $('#refundJPY');
    el.refundBadge = $('#refundBadge');
    el.refundRows = $('#refundRows');
    el.refundInsight = $('#refundInsight');
    el.routeRows = $('#routeRows');
    el.capValue = $('#capValue');
    el.capUsed = $('#capUsed');
    el.capLeft = $('#capLeft');
    el.capAfter = $('#capAfter');
    el.capBar = $('#capBar');
    el.bandRows = $('#bandRows');
    el.toast = $('#toast');
    el.footerDisclosure = $('#footerDisclosure');
  }

  function input() {
    return {
      rate: state.rate,
      city: state.city,
      nights: state.nights,
      people: state.people,
      hotel: state.hotel,
      food: state.food,
      activities: state.activities,
      shopping: state.shopping,
      receipts: state.receipts,
      rides: state.rides,
      pass: state.pass,
      firstCard: state.firstCard,
      transferKRW: state.transferKRW,
      roundTrip: state.roundTrip,
      usedInstant: state.used
    };
  }

  /* ── 表示 ─────────────────────────────────────────────── */
  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + (it.dim ? ' is-dim' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function bandLabel(band) {
    if (!band) return '15,000ウォン未満';
    if (band.big) return '600万ウォン以上';
    return won(band.lower) + '〜' + won(band.upper);
  }

  function bestPassCost(days) {
    var best = null;
    C.PASSES.forEach(function (p) {
      if (p.days <= 0) return;
      if (p.city !== 'all' && p.city !== state.city) return;
      var passes = Math.ceil(days / p.days);
      var cost = passes * p.price + C.CARD_FEE;
      if (!best || cost < best.cost) best = { id: p.id, name: p.name, cost: cost, passes: passes };
    });
    return best;
  }

  function renderBudget() {
    var b = C.budget(input());
    var t = b.transit;

    el.qsKRW.textContent = wonShort(b.krw.total);
    el.qsJPY.textContent = yen(C.fromKRW(b.krw.total, C.RATES.JPY));
    el.qsDay.textContent = wonShort(b.perPersonDay);

    el.totalKRW.textContent = won(b.krw.total);
    el.totalJPY.textContent = yen(C.fromKRW(b.krw.total, C.RATES.JPY)) + ' · ' + b.days + '日 · ' + b.people + '人';
    el.totalBadge.textContent = b.days + '日';

    el.breakRows.innerHTML = rows([
      { label: 'ホテル', note: state.nights + '泊・1室', value: won(b.krw.hotel) },
      { label: '食費', note: b.people + '人 × ' + b.days + '日', value: won(b.krw.food) },
      { label: '観光・入場料', note: b.people + '人 × ' + b.days + '日', value: won(b.krw.activities) },
      { label: '交通', note: t.passId === 'tmoney' ? 'T-money 都度払い' : t.passName, value: won(b.krw.transport) },
      { label: '空港移動', note: state.roundTrip ? '往復' : '片道', value: won(b.krw.transfer) },
      { label: '買い物', note: '免税は下で計算', value: won(b.krw.shopping) },
      { label: '合計', value: won(b.krw.total), strong: true },
      { label: '円にすると', value: yen(C.fromKRW(b.krw.total, C.RATES.JPY)) }
    ]);

    el.statPerson.textContent = won(b.perPerson);
    el.statDay.textContent = won(b.perPersonDay);
    el.statRefund.textContent = b.refund.refund > 0 ? won(b.refund.refund) : '—';
    el.statNet.textContent = won(b.net);

    var cats = [
      ['hotel', 'ホテル'], ['shopping', '買い物'], ['food', '食費'],
      ['activities', '観光'], ['transport', '交通'], ['transfer', '空港移動']
    ].map(function (c) { return { label: c[1], share: b.shares[c[0]] }; })
      .sort(function (x, y) { return y.share - x.share; });
    el.insight.textContent = b.krw.total > 0
      ? 'いちばん大きいのは' + cats[0].label + 'で、予算の' + pct(cats[0].share * 100, 0) + 'です。1人1日あたり' + won(b.perPersonDay) + '（' + yen(C.fromKRW(b.perPersonDay, C.RATES.JPY)) + '）の計算になります。'
      : '金額を入れると、何にいくら使うかが出ます。';

    el.transitTotal.textContent = won(t.perPerson) + ' / 1人';
    var alt = bestPassCost(t.days);
    var note;
    if (t.passId === 'tmoney') {
      note = 'T-moneyで1日' + t.rides + '回 × ' + t.days + '日 = ' + won(t.payAsYouGo) + '（1人）。';
      if (alt) {
        note += alt.name + 'なら' + won(alt.cost) + (alt.cost < t.payAsYouGo ? 'で' + won(t.payAsYouGo - alt.cost) + '安い' : 'で' + won(alt.cost - t.payAsYouGo) + '高い') + '計算です（カード代3,000ウォン込み）。';
      }
    } else {
      note = t.passName + 'を' + t.passes + '枚（' + won(t.passTotal) + '、カード代込み）。同じ回数をT-moneyで払うと' + won(t.payAsYouGo) + 'なので、' +
        (t.passTotal <= t.payAsYouGo ? won(t.payAsYouGo - t.passTotal) + '安くなります。' : won(t.passTotal - t.payAsYouGo) + '高くなります。回数が少ない日は都度払いのほうが安いです。');
    }
    el.transitNote.textContent = note;
  }

  function renderSplit() {
    var b = C.budget(input());
    var p = b.perPerson;
    el.splitPerPerson.textContent = won(p);
    el.splitPerPersonJPY.textContent = yen(C.fromKRW(p, C.RATES.JPY)) + ' / 1人 · ' + b.people + '人で割り勘';
    el.splitBadge.textContent = b.people + '人';
    el.splitRows.innerHTML = rows([
      { label: 'ホテル', note: '1室 ' + won(b.krw.hotel) + ' ÷ ' + b.people, value: won(b.krw.hotel / b.people) },
      { label: '食費', note: '1人分', value: won(b.krw.food / b.people) },
      { label: '観光・入場料', note: '1人分', value: won(b.krw.activities / b.people) },
      { label: '交通', note: b.transit.passId === 'tmoney' ? 'T-money' : b.transit.passName, value: won(b.krw.transport / b.people) },
      { label: '空港移動', note: state.roundTrip ? '往復' : '片道', value: won(b.krw.transfer / b.people) },
      { label: '買い物', note: '1人分', value: won(b.krw.shopping / b.people) },
      { label: '1人あたり', value: won(p), strong: true }
    ]);
    el.splitInsight.textContent = '1人1日あたり' + won(b.perPersonDay) + '（' + yen(C.fromKRW(b.perPersonDay, C.RATES.JPY)) + '）。ホテル代は人数で割り、食費と交通費はもともと1人分で計算しています。';
  }

  function buildPaidFields() {
    if (!el.paidFields) return;
    var n = Math.min(4, state.people);
    if (state.people > 4) {
      el.paidFields.innerHTML = '';
      el.settleNote.textContent = '5人以上の精算は、上の「1人あたり」の金額をそのまま使ってください。';
      return;
    }
    el.settleNote.textContent = '4人まで計算できます。金額はウォンで入れてください（100ウォン単位で丸めます）。';
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="field paid-field"><span>' + (i + 1) + '人目が払った額</span>' +
        '<div class="input-wrap"><input type="number" inputmode="numeric" min="0" max="100000000" step="1000" data-paid="' + i + '" value="' +
        (state.paid[i] || 0) + '" aria-label="' + (i + 1) + '人目が払った額"><span class="unit">ウォン</span></div></div>';
    }
    el.paidFields.innerHTML = html;
    $$('[data-paid]', el.paidFields).forEach(function (inp) {
      inp.addEventListener('input', function () {
        var idx = parseInt(inp.getAttribute('data-paid'), 10);
        state.paid[idx] = Math.max(0, parseFloat(inp.value) || 0);
        renderSettle();
        saveState();
      });
    });
  }

  function renderSettle() {
    if (!el.settleRows) return;
    var n = Math.min(4, state.people);
    var paid = state.paid.slice(0, n);
    var sum = paid.reduce(function (a, b) { return a + b; }, 0);
    if (!sum) {
      el.settleSub.textContent = '金額を入れると精算方法が出ます';
      el.settleRows.innerHTML = '';
      return;
    }
    var s = C.settle(paid);
    el.settleSub.textContent = '合計 ' + won(s.total) + ' を ' + s.people + '人で ' + won(s.share) + ' ずつ';
    var list = s.rows.map(function (r) {
      var diff = r.balance;
      if (diff > 50) return '受け取る ' + won(diff);
      if (diff < -50) return '払う ' + won(-diff);
      return 'ちょうど';
    });
    var transfers = s.transfers.map(function (t) {
      return (t.from + 1) + '人目 → ' + (t.to + 1) + '人目  ' + won(t.amount);
    });
    el.settleRows.innerHTML = rows(
      s.rows.map(function (r, i) {
        return { label: (i + 1) + '人目', note: list[i], value: won(r.paid) };
      }).concat([
        { label: '精算', note: transfers.length ? transfers.join(' / ') : '差額なし', value: won(s.share), strong: true }
      ])
    );
  }

  function renderRefund() {
    var b = C.budget(input());
    var r = b.refund;
    var route = r.route;
    var band = C.bandOf(r.perReceipt);

    el.refundKRW.textContent = won(r.refund);
    el.refundJPY.textContent = yen(C.fromKRW(r.refund, C.RATES.JPY)) + ' · 買い物の' + pct(r.rate * 100) + ' · ' + r.receipts + '枚';
    el.refundBadge.textContent = route.underMin ? '最低金額に届かない' : route.instant ? '店内で還付' : route.overInstant ? '空港で還付' : '上限に到達';
    el.refundBadge.setAttribute('data-tier', route.underMin ? '3' : route.instant ? '1' : '2');

    el.refundRows.innerHTML = rows([
      { label: 'レシート1枚', note: '税込み', value: won(r.perReceipt) },
      { label: '還付区分', note: bandLabel(band), value: r.perRefund > 0 ? won(r.perRefund) : '対象外' },
      { label: 'レシート', note: '同じ金額のもの', value: r.receipts + '枚' },
      { label: '含まれる付加価値税', note: '10/110', value: won(C.vatInside(r.shopping)) },
      { label: '還付の見込み', value: won(r.refund), strong: true },
      { label: '戻りを引いた実質', value: won(r.shopping - r.refund) }
    ]);

    var msg;
    if (route.underMin) {
      msg = 'レシート1枚が15,000ウォンに届かないので、このままでは対象外です。同じ店の商品をまとめて1枚にすると届きます。';
    } else if (route.overInstant) {
      msg = '100万ウォン以上なので店内では戻せません。空港の還付窓口かキオスクなら上限なしで手続きできます。' +
        (route.downtown ? '市内の窓口なら1枚600万ウォンまで扱えます。' : '');
    } else if (route.overCap) {
      msg = 'この入国の即時還付が合計500万ウォンに達するので、店内では戻せません。空港の窓口で手続きしてください。';
    } else {
      msg = 'パスポートを見せれば、レジで' + won(r.perRefund) + 'が引かれます。買い物全体では' + pct(r.rate * 100) + '戻る計算です。';
      if (band && !band.big) {
        var next = null;
        for (var i = 0; i < C.BANDS.length; i++) {
          if (r.perReceipt < C.BANDS[i][0]) { next = C.BANDS[i]; break; }
        }
        if (next && next[1] > r.perRefund) {
          msg += ' 次の区分は' + won(next[0]) + 'からで' + won(next[1]) + '（+' + won(next[1] - r.perRefund) + '）ですが、買う予定があるときだけ意識すれば十分です。';
        }
      }
    }
    el.refundInsight.textContent = msg;

    var ok = '<span class="route-ok">✓</span>';
    var no = '<span class="route-no">✗</span>';
    el.routeRows.innerHTML = [
      '<tr><th scope="row">店内（即時還付）</th><td>' + (route.refund > 0 ? won(route.refund) : '—') + '</td><td>' +
        (route.instant ? ok + ' その場で' : no + ' 不可') + '</td></tr>',
      '<tr><th scope="row">市内の還付窓口</th><td>' + (route.refund > 0 ? won(route.refund) : '—') + '</td><td>' +
        (route.downtown ? ok + ' 600万まで' : no + ' 600万超') + '</td></tr>',
      '<tr><th scope="row">空港の窓口</th><td>' + (route.refund > 0 ? won(route.refund) : '—') + '</td><td>' +
        (route.airport ? ok + ' 上限なし' : no + ' 最低金額未満') + '</td></tr>'
    ].join('');

    var usedPct = clamp((state.used + (route.instant ? route.amount : 0)) / C.TRIP_CAP * 100, 0, 100);
    el.capValue.textContent = won(state.used + (route.instant ? route.amount : 0)) + ' / ' + won(C.TRIP_CAP);
    el.capUsed.textContent = won(state.used);
    el.capLeft.textContent = won(route.capLeft);
    el.capAfter.textContent = route.instant ? won(route.capAfter) : won(route.capLeft);
    if (el.capBar) {
      el.capBar.style.width = usedPct + '%';
      el.capBar.parentNode.classList.toggle('is-full', usedPct >= 100);
    }

    var keys = [15000, 30000, 50000, 75000, 100000, 150000, 200000, 300000, 500000, 1000000, 2000000, 3000000, 5000000];
    var html = keys.map(function (lower) {
      var bd = C.bandOf(lower);
      var isNow = bd && !bd.big && r.perReceipt >= bd.lower && r.perReceipt <= bd.upper;
      return '<tr' + (isNow ? ' class="band-now"' : '') + '><th scope="row">' + won(lower) + '〜' + won(bd.upper) + '</th><td>' +
        won(bd.refund) + '</td><td>' + pct(bd.refund / lower * 100) + '</td></tr>';
    }).join('');
    html += '<tr' + (r.perReceipt >= C.BIG_RECEIPT ? ' class="band-now"' : '') + '><th scope="row">600万ウォン以上</th><td>付加価値税の90%</td><td>約8.2%</td></tr>';
    el.bandRows.innerHTML = html;
  }

  function renderTransferOptions() {
    if (!el.transfer) return;
    var list = TRANSFERS[state.city] || TRANSFERS.seoul;
    var keep = state.transferKRW;
    el.transfer.innerHTML = list.map(function (o) {
      return '<option value="' + o.v + '">' + o.label + '</option>';
    }).join('');
    var hit = list.filter(function (o) { return o.v === keep; })[0];
    if (!hit) {
      var def = state.city === 'busan' ? 6000 : 13000;
      keep = (list.filter(function (o) { return o.v === def; })[0] || list[0]).v;
      state.transferKRW = keep;
    }
    el.transfer.value = String(keep);
  }

  function renderPassOptions() {
    if (!el.pass) return;
    var opts = C.PASSES.filter(function (p) { return p.city === 'all' || p.city === state.city; });
    var keep = state.pass;
    el.pass.innerHTML = opts.map(function (p) {
      return '<option value="' + p.id + '">' + p.name + (p.price ? ' — ' + won(p.price) : '') + '</option>';
    }).join('');
    if (!opts.filter(function (p) { return p.id === keep; })[0]) {
      state.pass = 'tmoney';
    }
    el.pass.value = state.pass;
  }

  function update() {
    var p = per();
    el.rateBadge.textContent = state.currency === 'KRW'
      ? '₩1 = ₩1'
      : state.currency === 'JPY'
        ? '¥100 = ₩' + Math.round(state.rate * 100).toLocaleString('ja-JP')
        : '$1 = ₩' + Math.round(state.rate).toLocaleString('ja-JP');
    el.rateUnit.textContent = 'ウォン';
    el.nightsBadge.textContent = state.nights + '泊';
    el.peopleBadge.textContent = state.people + '人';
    el.ridesBadge.textContent = state.rides + '回';
    el.receiptsBadge.textContent = String(state.receipts);
    el.usedBadge.textContent = wonShort(state.used);
    el.daysNote.textContent = state.nights + '泊' + (state.nights + 1) + '日 → 食費・交通費は' + (state.nights + 1) + '日分で計算します。';
    el.cityNote.textContent = state.city === 'seoul'
      ? 'ソウルは地下鉄1,550ウォン、市内バス1,500ウォン。気候同行カードの短期券が使えます。'
      : '釜山は地下鉄1,600ウォン（10km超1,800ウォン）、市内バス1,550ウォン。気候同行カードは使えません。';
    el.hotelBadge.textContent = won(C.toKRW(state.hotel, state.rate));
    el.foodBadge.textContent = won(C.toKRW(state.food, state.rate));
    el.activitiesBadge.textContent = won(C.toKRW(state.activities, state.rate));
    el.shoppingBadge.textContent = won(C.toKRW(state.shopping, state.rate));

    renderBudget();
    renderSplit();
    renderSettle();
    renderRefund();
  }

  /* ── 入力 ─────────────────────────────────────────────── */
  function bindNumber(inputEl, key, min, max, isInt) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(inputEl.value);
      if (!isFinite(v)) v = min;
      v = clamp(v, min, max);
      state[key] = isInt ? Math.round(v) : v;
      if (key === 'people') buildPaidFields();
      update();
      saveState();
    });
  }

  function syncInputs() {
    el.nights.value = state.nights;
    el.people.value = state.people;
    el.currency.value = state.currency;
    el.rate.value = state.currency === 'JPY' ? (state.rate * 100).toFixed(2) : state.rate.toFixed(2);
    el.hotel.value = state.hotel;
    el.food.value = state.food;
    el.activities.value = state.activities;
    el.rides.value = state.rides;
    el.shopping.value = state.shopping;
    el.receipts.value = state.receipts;
    el.used.value = state.used;
    el.roundTrip.checked = state.roundTrip;
    renderPassOptions();
    renderTransferOptions();
  }

  function updateUnits() {
    var u = unitOf(state.currency);
    ['hotel', 'food', 'activities', 'shopping'].forEach(function (k) {
      var node = document.getElementById(k + 'Unit');
      if (node) node.textContent = u;
    });
  }

  function initCity() {
    el.cityButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var city = btn.getAttribute('data-city');
        if (!C.CITIES[city] || city === state.city) return;
        state.city = city;
        el.cityButtons.forEach(function (b) {
          var on = b.getAttribute('data-city') === city;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        renderPassOptions();
        renderTransferOptions();
        update();
        saveState();
        toast(city === 'busan' ? '釜山の運賃に切り替えました。' : 'ソウルの運賃に切り替えました。');
      });
    });
  }

  function initCurrency() {
    el.currency.addEventListener('change', function () {
      var code = el.currency.value;
      if (!C.RATES[code]) return;
      var oldRate = state.rate;
      var newRate = (state.fxAuto && liveRate(code)) || C.RATES[code];
      if (oldRate > 0 && newRate > 0) {
        ['hotel', 'food', 'activities', 'shopping'].forEach(function (k) {
          var v = state[k] * oldRate / newRate;
          state[k] = v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v);
        });
      }
      state.currency = code;
      state.rate = newRate;
      syncInputs();
      updateUnits();
      update();
      saveState();
      toast(code === 'KRW' ? 'ウォンで入力します。' : code === 'JPY' ? '円で入力します。' : 'ドルで入力します。');
    });
    el.rate.addEventListener('input', function () {
      var v = parseFloat(el.rate.value);
      if (!isFinite(v) || v <= 0) return;
      state.rate = state.currency === 'JPY' ? v / 100 : v;
      state.fxAuto = false;
      update();
      saveState();
    });
  }

  function initControls() {
    el.pass.addEventListener('change', function () {
      state.pass = el.pass.value;
      update();
      saveState();
    });
    el.transfer.addEventListener('change', function () {
      state.transferKRW = parseFloat(el.transfer.value) || 0;
      update();
      saveState();
    });
    el.roundTrip.addEventListener('change', function () {
      state.roundTrip = el.roundTrip.checked;
      update();
      saveState();
    });
    $$('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-preset');
        state.paid = [0, 0, 0, 0];
        if (key === 'seoul2') {
          state.city = 'seoul'; state.nights = 2; state.people = 2;
          state.pass = 'climate3'; state.transferKRW = 13000;
        } else if (key === 'seoul3') {
          state.city = 'seoul'; state.nights = 3; state.people = 2;
          state.pass = 'climate5'; state.transferKRW = 13000;
        } else {
          state.city = 'busan'; state.nights = 2; state.people = 2;
          state.pass = 'busan1'; state.transferKRW = 1600;
        }
        el.cityButtons.forEach(function (b) {
          var on = b.getAttribute('data-city') === state.city;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        syncInputs();
        buildPaidFields();
        update();
        saveState();
        toast(btn.textContent + 'の条件にしました。');
      });
    });
  }

  /* ── タブ・テーマ・共有 ───────────────────────────────── */
  function switchTab(name) {
    if (TABS.indexOf(name) < 0) name = 'budget';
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
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
    });
  }

  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 2400);
  }

  function shareText() {
    var b = C.budget(input());
    return [
      '韓国旅行（' + b.transit.cityName + '・' + b.nights + '泊' + b.days + '日・' + b.people + '人）',
      '合計 ' + won(b.krw.total) + '（' + yen(C.fromKRW(b.krw.total, C.RATES.JPY)) + '）',
      '1人あたり ' + won(b.perPerson) + '／1人1日 ' + won(b.perPersonDay),
      'ホテル ' + won(b.krw.hotel) + '・食費 ' + won(b.krw.food) + '・交通 ' + won(b.krw.transport) + '・買い物 ' + won(b.krw.shopping),
      '免税の戻り ' + won(b.refund.refund) + ' → 実質 ' + won(b.net),
      CFG.siteUrl || location.href
    ].join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('コピーしました。'); }, function () { legacyCopy(text); });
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
      toast('コピーしました。');
    } catch (e) {
      toast('結果を長押ししてコピーしてください。');
    }
  }

  function initShare() {
    var b = $('#shareResult');
    if (b) b.addEventListener('click', function () {
      copyText(shareText());
      if (window.gtag) window.gtag('event', 'share_result', { app: 'ja-korea-trip' });
    });
    var n = $('#shareNative');
    if (n) n.addEventListener('click', function () {
      var text = shareText();
      if (navigator.share) {
        navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* cancelled */ });
        if (window.gtag) window.gtag('event', 'share_native', { app: 'ja-korea-trip' });
        return;
      }
      copyText(text);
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
      if (!deferred) { toast('ブラウザのメニューから「ホーム画面に追加」を選んでください。'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  function initAds() {
    var ads = CFG.adsense || {};
    var live = [];
    $$('.ad-slot').forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* blocked */ }
      });
    }
  }

  function initServiceWorker() {
    var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if ('serviceWorker' in navigator && secure) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* ignore */ });
      });
    }
  }


  /* ── リアルタイム為替 (fx.js) ───────────────────────── */
  function liveRate(code) {
    try { var r = window.FX && FX.rate(code); return (r && r > 0) ? r : null; } catch (e) { return null; }
  }
  var FX_TXT = {
    loading: 'リアルタイム為替を読み込み中…',
    live: 'リアルタイム為替を自動反映',
    manual: '入力したレート',
    offline: 'リアルタイム為替を取得できないため、2026年12月2日時点の参考レートで計算します',
    spread: '両替所・カード会社の手数料(1〜2%)は別です。',
    useLive: 'リアルタイム値を使う'
  };
  function fxAge() {
    try {
      var d = FX.status().data;
      if (!d || !d.ts) return '';
      var m = Math.round((Date.now() - d.ts) / 60000);
      if (m < 2) return 'たった今';
      if (m < 60) return m + '分前';
      var h = Math.round(m / 60);
      if (h < 24) return h + '時間前';
      return Math.round(h / 24) + '日前';
    } catch (e) { return ''; }
  }
  function paintFx(mode) {
    var node = document.getElementById('fxStatus');
    if (!node) return;
    var badge = document.getElementById('rateBadge');
    var shown = badge ? badge.textContent : '';
    if (mode === 'loading') { node.textContent = FX_TXT.loading; return; }
    var live = liveRate(state.currency);
    if (live && state.fxAuto) {
      node.innerHTML = '● <strong>' + FX_TXT.live + '</strong> · ' + shown + ' · ' +
        fxAge() + ' · ' + (FX.status().data ? FX.status().data.source : '') +
        '<br><span class="fx-sub">' + FX_TXT.spread + '</span>';
    } else if (live) {
      node.innerHTML = FX_TXT.manual + ' <strong>' + shown + '</strong> · <button type="button" class="fx-inline" id="fxInlineApply">' + FX_TXT.useLive + '</button>';
    } else {
      node.innerHTML = FX_TXT.offline + ' · ' + shown;
    }
    var b = document.getElementById('fxInlineApply');
    if (b) b.addEventListener('click', applyLiveRate);
  }
  function applyLiveRate() {
    var live = liveRate(state.currency);
    if (!live) return;
    state.fxAuto = true;
    state.rate = live;
    syncInputs();
    updateUnits();
    update();
    saveState();
  }
  function initFx() {
    if (!window.FX || !document.getElementById('fxRefresh')) return;
    var btn = document.getElementById('fxRefresh');
    paintFx('loading');
    FX.refresh().then(function () {
      if (state.fxAuto) { applyLiveRate(); }
      paintFx('done');
    }).catch(function () { paintFx('done'); });
    btn.addEventListener('click', function () {
      btn.disabled = true;
      paintFx('loading');
      FX.refresh().then(function () {
        btn.disabled = false;
        applyLiveRate();
        paintFx('done');
      }).catch(function () { btn.disabled = false; paintFx('done'); });
    });
  }

  function boot() {
    cacheEls();
    loadState();
    syncInputs();
    updateUnits();
    bindNumber(el.nights, 'nights', 1, 30, true);
    bindNumber(el.people, 'people', 1, 8, true);
    bindNumber(el.hotel, 'hotel', 0, 100000, false);
    bindNumber(el.food, 'food', 0, 10000, false);
    bindNumber(el.activities, 'activities', 0, 10000, false);
    bindNumber(el.rides, 'rides', 0, 20, true);
    bindNumber(el.shopping, 'shopping', 0, 1000000, false);
    bindNumber(el.receipts, 'receipts', 1, 30, true);
    bindNumber(el.used, 'used', 0, 5000000, false);
    initCity();
    initCurrency();
    initFx();
    initControls();
    buildPaidFields();
    initTabs();
    initTheme();
    initShare();
    initAds();
    initInstall();
    initServiceWorker();
    update();
    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
