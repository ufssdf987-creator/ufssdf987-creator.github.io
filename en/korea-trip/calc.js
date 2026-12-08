/*!
 * calc.js — Korea trip budget & VAT tax refund estimate
 * Pure functions shared by the page and the tests (QuickJS).
 *
 * Reference rates: KRW per 1 unit of currency, 2026-12-08 (USD base 1,327.18).
 * Refund model: linear interpolation between published refund-operator bands,
 * capped at 90% of the VAT inside the price (10/110).
 */
(function (global) {
  'use strict';

  var RATE_DATE = '2026-12-08';

  // KRW per 1 unit. JPY is shown per 100 yen in the UI (rate × 100).
  var RATES = {
    USD: 1312.34,
    JPY: 8.1859,
    EUR: 1426.53,
    CNY: 197.51,
    KRW: 1
  };

  var CURRENCIES = [
    { code: 'USD', label: 'US dollar', symbol: '$', per: 1 },
    { code: 'JPY', label: 'Japanese yen', symbol: '¥', per: 100 },
    { code: 'EUR', label: 'Euro', symbol: '€', per: 1 },
    { code: 'CNY', label: 'Chinese yuan', symbol: 'CN¥', per: 1 },
    { code: 'KRW', label: 'Korean won', symbol: '₩', per: 1 }
  ];

  var MIN_RECEIPT = 15000;
  var IMMEDIATE_MAX = 1000000;
  var IMMEDIATE_TOTAL_MAX = 5000000;
  var DOWNTOWN_MAX = 6000000;

  // (receipt KRW, typical refund KRW) from a published refund-operator band table
  var ANCHORS = [
    [15000, 1000],
    [30000, 2000],
    [50000, 3000],
    [100000, 7000],
    [300000, 19000],
    [500000, 35000],
    [1000000, 75000],
    [2000000, 150000],
    [5000000, 390000]
  ];

  function vatInside(priceKRW) {
    var p = Math.max(0, Number(priceKRW) || 0);
    return p * 10 / 110;
  }

  /** Estimate the refund on one receipt (KRW). */
  function refundOf(priceKRW) {
    var p = Math.max(0, Number(priceKRW) || 0);
    if (p < MIN_RECEIPT) return 0;
    var cap = vatInside(p) * 0.9;
    var out;
    if (p >= 6000000) {
      out = cap;
    } else if (p >= 5000000) {
      var top = vatInside(6000000) * 0.9; // about 490,900
      out = 390000 + (top - 390000) * (p - 5000000) / 1000000;
    } else {
      out = null;
      for (var i = 1; i < ANCHORS.length; i++) {
        if (p <= ANCHORS[i][0]) {
          var a = ANCHORS[i - 1];
          var b = ANCHORS[i];
          out = a[1] + (b[1] - a[1]) * (p - a[0]) / (b[0] - a[0]);
          break;
        }
      }
      if (out == null) out = cap;
    }
    out = Math.min(out, cap);
    return Math.max(0, Math.round(out / 100) * 100);
  }

  /** Refund for a shopping total split across receipts. */
  function refundSummary(shoppingKRW, receipts) {
    var total = Math.max(0, Number(shoppingKRW) || 0);
    var n = Math.max(1, Math.round(Number(receipts) || 1));
    var per = total / n;
    var perRefund = refundOf(per);
    var refund = perRefund * n;
    var eligible = per >= MIN_RECEIPT;
    var note;
    if (!eligible) {
      note = 'Each receipt is under ₩15,000, so no refund applies. Combine items into one receipt.';
    } else if (per >= IMMEDIATE_MAX) {
      note = 'Each receipt is ₩1,000,000 or more, so the immediate refund at the counter is not available. Claim at the airport (no upper limit) or a downtown desk (up to ₩6,000,000).';
    } else if (refund > 0) {
      note = 'Each receipt of ' + Math.round(per).toLocaleString('en-US') + ' KRW is eligible for an immediate refund at the shop.';
    } else {
      note = 'Add a shopping amount to estimate the refund.';
    }
    return {
      perReceipt: per,
      perRefund: perRefund,
      refund: refund,
      receipts: n,
      eligible: eligible,
      immediate: per >= MIN_RECEIPT && per < IMMEDIATE_MAX,
      pct: total > 0 ? refund / total : 0,
      vat: vatInside(total),
      note: note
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
   * input: {rate, nights, people, hotel, food, transport, activities,
   *         shopping, receipts, transferKRW, roundTrip}
   * hotel is per room per night; food/transport/activities are per person per day;
   * shopping is a trip total. All amounts are in the currency whose `rate` is given.
   */
  function budget(input) {
    var rate = Math.max(0, Number(input.rate) || 0);
    var nights = Math.max(1, Math.round(Number(input.nights) || 1));
    var people = Math.max(1, Math.round(Number(input.people) || 1));
    var days = nights + 1;
    var roundTrip = !!input.roundTrip;

    var hotel = toKRW(input.hotel, rate) * nights;
    var food = toKRW(input.food, rate) * people * days;
    var transport = toKRW(input.transport, rate) * people * days;
    var activities = toKRW(input.activities, rate) * people * days;
    var shopping = toKRW(input.shopping, rate);
    var transfer = (Number(input.transferKRW) || 0) * people * (roundTrip ? 2 : 1);

    var total = hotel + food + transport + activities + shopping + transfer;
    var refund = refundSummary(shopping, input.receipts);

    return {
      days: days,
      nights: nights,
      people: people,
      rate: rate,
      krw: {
        hotel: hotel,
        food: food,
        transport: transport,
        activities: activities,
        shopping: shopping,
        transfer: transfer,
        total: total
      },
      fx: {
        hotel: fromKRW(hotel, rate),
        food: fromKRW(food, rate),
        transport: fromKRW(transport, rate),
        activities: fromKRW(activities, rate),
        shopping: fromKRW(shopping, rate),
        transfer: fromKRW(transfer, rate),
        total: fromKRW(total, rate)
      },
      perPerson: total / people,
      perDay: total / days,
      perPersonDay: total / days / people,
      refund: refund,
      net: total - refund.refund,
      netFX: fromKRW(total - refund.refund, rate),
      shares: {
        hotel: total > 0 ? hotel / total : 0,
        food: total > 0 ? food / total : 0,
        transport: total > 0 ? transport / total : 0,
        activities: total > 0 ? activities / total : 0,
        shopping: total > 0 ? shopping / total : 0,
        transfer: total > 0 ? transfer / total : 0
      }
    };
  }

  global.KoreaTripCalc = {
    RATES: RATES,
    RATE_DATE: RATE_DATE,
    CURRENCIES: CURRENCIES,
    MIN_RECEIPT: MIN_RECEIPT,
    IMMEDIATE_MAX: IMMEDIATE_MAX,
    IMMEDIATE_TOTAL_MAX: IMMEDIATE_TOTAL_MAX,
    DOWNTOWN_MAX: DOWNTOWN_MAX,
    vatInside: vatInside,
    refundOf: refundOf,
    refundSummary: refundSummary,
    toKRW: toKRW,
    fromKRW: fromKRW,
    budget: budget
  };
})(this);
