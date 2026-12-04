/*!
 * calc.js — 韓国旅行の予算・割り勘・タックスリファンド
 * 画面とテスト（QuickJS）で共有する純粋関数。
 *
 * 参照レート：1単位あたりのウォン、2026-12-02（USD 1,327.18基準）。
 * 運賃：ソウル地下鉄1,550ウォン（10km以内・交通カード）、市内バス1,500ウォン（2025-06-28改定）。
 *       釜山地下鉄1,600ウォン（10km以内）/1,800ウォン、市内バス1,550ウォン。
 * 気候同行カード短期券：1日5,000／2日8,000／3日10,000／5日15,000／7日20,000ウォン
 *       （実物カード代3,000ウォンは別、2026-10-01からソウル市内のみ）。
 * 免税：外国人観光客の付加価値税等特例規定（2026-01-02施行）と
 *       グローバルタックスフリー公開の還付率表（2026-08-24版）。
 */
(function (global) {
  'use strict';

  var RATE_DATE = '2026-12-02';

  var RATES = {
    JPY: 8.2762,   // 1円 = 8.2762ウォン
    KRW: 1,
    USD: 1327.18
  };

  var CURRENCIES = [
    { code: 'JPY', label: '日本円', symbol: '¥', per: 1 },
    { code: 'KRW', label: '韓国ウォン', symbol: '₩', per: 1 },
    { code: 'USD', label: '米ドル', symbol: '$', per: 1 }
  ];

  var CITIES = {
    seoul: { name: 'ソウル', subway: 1550, bus: 1500, climate: true },
    busan: { name: '釜山', subway: 1600, bus: 1550, climate: false }
  };

  // 交通パス（1人分）
  var PASSES = [
    { id: 'tmoney', name: 'T-money（都度払い）', days: 0, price: 0, city: 'all' },
    { id: 'climate3', name: '気候同行カード 3日券', days: 3, price: 10000, city: 'seoul' },
    { id: 'climate5', name: '気候同行カード 5日券', days: 5, price: 15000, city: 'seoul' },
    { id: 'climate7', name: '気候同行カード 7日券', days: 7, price: 20000, city: 'seoul' },
    { id: 'busan1', name: '釜山 地下鉄1日券', days: 1, price: 6000, city: 'busan', cardFee: 0 }
  ];

  var CARD_FEE = 3000;            // 気候同行カード実物カード代（初回のみ）
  var MIN_RECEIPT = 15000;
  var INSTANT_MAX = 1000000;
  var TRIP_CAP = 5000000;
  var DOWNTOWN_MAX = 6000000;
  var BIG_RECEIPT = 6000000;

  // グローバルタックスフリー還付率表：[区分の下限, 還付額]
  var BANDS = [
    [15000, 1000], [30000, 2000], [50000, 3000], [75000, 5000],
    [100000, 7000], [125000, 8000], [150000, 9000], [175000, 10000],
    [200000, 12000], [225000, 13000], [250000, 15000], [275000, 17000],
    [300000, 19000], [325000, 21000], [350000, 23000], [375000, 25000],
    [400000, 27000], [425000, 28000], [450000, 30000], [475000, 32000],
    [500000, 35000], [550000, 37000], [600000, 41000], [650000, 45000],
    [700000, 50000], [750000, 53000], [800000, 57000], [850000, 60000],
    [900000, 65000], [950000, 68000], [1000000, 75000], [1100000, 80000],
    [1200000, 90000], [1300000, 95000], [1400000, 105000], [1500000, 110000],
    [1600000, 115000], [1700000, 127000], [1800000, 135000], [1900000, 140000],
    [2000000, 150000], [2100000, 155000], [2200000, 160000], [2300000, 170000],
    [2400000, 177000], [2500000, 185000], [2600000, 190000], [2700000, 200000],
    [2800000, 210000], [2900000, 215000], [3000000, 225000], [3100000, 230000],
    [3200000, 235000], [3300000, 240000], [3400000, 250000], [3500000, 260000],
    [3600000, 270000], [3700000, 280000], [3800000, 285000], [3900000, 290000],
    [4000000, 300000], [4100000, 310000], [4200000, 315000], [4300000, 320000],
    [4400000, 333000], [4500000, 340000], [4600000, 350000], [4700000, 360000],
    [4800000, 370000], [4900000, 380000], [5000000, 390000], [5100000, 400000],
    [5200000, 410000], [5300000, 420000], [5400000, 430000], [5500000, 440000],
    [5600000, 450000], [5700000, 460000], [5800000, 470000], [5900000, 480000]
  ];

  function round100(v) { return Math.floor(Math.max(0, v) / 100) * 100; }

  function vatInside(amount) { return Math.max(0, Number(amount) || 0) * 10 / 110; }

  function bandStep(lower) {
    for (var i = 0; i < BANDS.length; i++) {
      if (BANDS[i][0] === lower) {
        return i === BANDS.length - 1 ? 100000 : BANDS[i + 1][0] - BANDS[i][0];
      }
    }
    return 100000;
  }

  function bandOf(amount) {
    var p = Math.max(0, Number(amount) || 0);
    if (p < MIN_RECEIPT) return null;
    if (p >= BIG_RECEIPT) {
      return { lower: BIG_RECEIPT, upper: Infinity, refund: round100(vatInside(p) * 0.9), big: true };
    }
    var hit = BANDS[0];
    for (var i = 0; i < BANDS.length; i++) {
      if (p >= BANDS[i][0]) hit = BANDS[i];
      else break;
    }
    return { lower: hit[0], upper: hit[0] + bandStep(hit[0]) - 1, refund: hit[1], big: false };
  }

  function refundOf(amount) {
    var band = bandOf(amount);
    if (!band) return 0;
    return Math.min(band.refund, round100(vatInside(amount) * 0.9));
  }

  /** 1枚のレシートをどこで還付できるか */
  function routeInfo(amount, usedInstant) {
    var a = Math.max(0, Number(amount) || 0);
    var used = Math.max(0, Number(usedInstant) || 0);
    var refund = refundOf(a);
    var underMin = a < MIN_RECEIPT;
    var overInstant = a >= INSTANT_MAX;
    var overCap = used + a > TRIP_CAP;
    var instant = !underMin && !overInstant && !overCap;
    return {
      amount: a,
      refund: refund,
      vat: vatInside(a),
      instant: instant,
      underMin: underMin,
      overInstant: overInstant,
      overCap: overCap,
      downtown: !underMin && a <= DOWNTOWN_MAX,
      airport: !underMin,
      capLeft: Math.max(0, TRIP_CAP - used),
      capAfter: Math.max(0, TRIP_CAP - used - (instant ? a : 0))
    };
  }

  /** 買い物合計とレシート枚数から免税の戻りをまとめる */
  function refundSummary(amountPerReceipt, receipts, usedInstant) {
    var n = Math.max(1, Math.round(Number(receipts) || 1));
    var one = routeInfo(amountPerReceipt, usedInstant);
    var shopping = one.amount * n;
    var refund = one.refund * n;
    return {
      perReceipt: one.amount,
      perRefund: one.refund,
      receipts: n,
      shopping: shopping,
      refund: refund,
      rate: shopping > 0 ? refund / shopping : 0,
      instant: one.instant,
      route: one
    };
  }

  function fareOf(city, kind) {
    var c = CITIES[city] || CITIES.seoul;
    return kind === 'bus' ? c.bus : c.subway;
  }

  /**
   * 交通費（1人分）。乗車回数×運賃とパス料金を比べる。
   * input: {city, days, rides, pass, firstCard}
   */
  function transit(input) {
    var city = CITIES[input.city] ? input.city : 'seoul';
    var days = Math.max(1, Math.round(Number(input.days) || 1));
    var rides = Math.max(0, Number(input.rides) || 0);
    var passId = input.pass || 'tmoney';
    var pass = PASSES.filter(function (p) { return p.id === passId; })[0] || PASSES[0];
    var fare = fareOf(city, 'subway');

    var payAsYouGo = rides * days * fare;
    var passTotal = 0;
    var passes = 0;
    if (pass.days > 0) {
      passes = Math.ceil(days / pass.days);
      var fee = pass.cardFee === 0 ? 0 : (input.firstCard === false ? 0 : CARD_FEE);
      passTotal = passes * pass.price + fee;
    }
    var chosen = pass.days > 0 ? passTotal : payAsYouGo;
    var cheapest = Math.min(payAsYouGo, passTotal > 0 ? passTotal : payAsYouGo);

    return {
      city: city,
      cityName: CITIES[city].name,
      days: days,
      rides: rides,
      fare: fare,
      passId: pass.id,
      passName: pass.name,
      passDays: pass.days,
      passes: passes,
      payAsYouGo: payAsYouGo,
      passTotal: passTotal,
      chosen: chosen,
      perPerson: chosen,
      perDay: chosen / days,
      saving: pass.days > 0 ? payAsYouGo - passTotal : 0,
      bestId: passTotal > 0 && passTotal < payAsYouGo ? pass.id : 'tmoney',
      bestCost: cheapest
    };
  }

  function toKRW(amount, rate) {
    return Math.max(0, Number(amount) || 0) * (Number(rate) || 0);
  }

  function fromKRW(krw, rate) {
    var r = Number(rate) || 0;
    return r > 0 ? (Number(krw) || 0) / r : 0;
  }

  /**
   * input: {rate, city, nights, people, hotel, food, activities, shopping,
   *         receipts, rides, pass, firstCard, transferKRW, roundTrip}
   * hotel は1室1泊、food/activities は1人1日、shopping は旅行中の合計。
   * 金額は rate の通貨単位で渡す（ウォンなら rate=1）。
   */
  function budget(input) {
    var rate = Math.max(0, Number(input.rate) || 0);
    var nights = Math.max(1, Math.round(Number(input.nights) || 1));
    var people = Math.max(1, Math.round(Number(input.people) || 1));
    var days = nights + 1;
    var roundTrip = input.roundTrip !== false;

    var hotel = toKRW(input.hotel, rate) * nights;
    var food = toKRW(input.food, rate) * people * days;
    var activities = toKRW(input.activities, rate) * people * days;
    var shopping = toKRW(input.shopping, rate);
    var t = transit({
      city: input.city,
      days: days,
      rides: input.rides,
      pass: input.pass,
      firstCard: input.firstCard
    });
    var transport = t.chosen * people;
    var transfer = (Number(input.transferKRW) || 0) * people * (roundTrip ? 2 : 1);

    var total = hotel + food + activities + shopping + transport + transfer;
    var receiptCount = Math.max(1, Math.round(Number(input.receipts) || 1));
    var refund = refundSummary(shopping / receiptCount, receiptCount, input.usedInstant);

    return {
      days: days,
      nights: nights,
      people: people,
      rate: rate,
      krw: {
        hotel: hotel,
        food: food,
        activities: activities,
        shopping: shopping,
        transport: transport,
        transfer: transfer,
        total: total
      },
      perPerson: total / people,
      perDay: total / days,
      perPersonDay: total / days / people,
      transit: t,
      refund: refund,
      net: total - refund.refund,
      shares: {
        hotel: total > 0 ? hotel / total : 0,
        food: total > 0 ? food / total : 0,
        activities: total > 0 ? activities / total : 0,
        shopping: total > 0 ? shopping / total : 0,
        transport: total > 0 ? transport / total : 0,
        transfer: total > 0 ? transfer / total : 0
      }
    };
  }

  /**
   * 割り勘：各自が立て替えた金額から精算方法を出す。
   * paid = [Aさんが払った額, Bさんが払った額, ...]（ウォン）
   */
  function settle(paid) {
    var amounts = (paid || []).map(function (v) { return Math.max(0, Number(v) || 0); });
    var n = amounts.length || 1;
    var total = amounts.reduce(function (a, b) { return a + b; }, 0);
    var share = total / n;
    var rows = amounts.map(function (v, i) {
      return { index: i, paid: v, balance: v - share };
    });
    var debtors = rows.filter(function (r) { return r.balance < -50; })
      .map(function (r) { return { index: r.index, left: -r.balance }; })
      .sort(function (a, b) { return b.left - a.left; });
    var creditors = rows.filter(function (r) { return r.balance > 50; })
      .map(function (r) { return { index: r.index, left: r.balance }; })
      .sort(function (a, b) { return b.left - a.left; });

    var transfers = [];
    var di = 0, ci = 0;
    var guard = 0;
    while (di < debtors.length && ci < creditors.length && guard < 50) {
      guard++;
      var pay = Math.min(debtors[di].left, creditors[ci].left);
      if (pay > 0) {
        transfers.push({ from: debtors[di].index, to: creditors[ci].index, amount: round100(pay + 50) });
      }
      debtors[di].left -= pay;
      creditors[ci].left -= pay;
      if (debtors[di].left <= 50) di++;
      if (creditors[ci].left <= 50) ci++;
    }

    return {
      total: total,
      people: n,
      share: share,
      rows: rows,
      transfers: transfers
    };
  }

  global.JATripCalc = {
    RATES: RATES,
    RATE_DATE: RATE_DATE,
    CURRENCIES: CURRENCIES,
    CITIES: CITIES,
    PASSES: PASSES,
    CARD_FEE: CARD_FEE,
    MIN_RECEIPT: MIN_RECEIPT,
    INSTANT_MAX: INSTANT_MAX,
    TRIP_CAP: TRIP_CAP,
    DOWNTOWN_MAX: DOWNTOWN_MAX,
    BIG_RECEIPT: BIG_RECEIPT,
    BANDS: BANDS,
    vatInside: vatInside,
    bandOf: bandOf,
    refundOf: refundOf,
    routeInfo: routeInfo,
    refundSummary: refundSummary,
    transit: transit,
    toKRW: toKRW,
    fromKRW: fromKRW,
    budget: budget,
    settle: settle
  };
})(this);
