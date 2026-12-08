/*!
 * calc.js — Korea tax refund: refund table, instant-refund eligibility, hotel VAT.
 * Pure functions shared by the page and the tests (QuickJS).
 *
 * Sources (checked 5 December 2026):
 *  · Foreign Tourist VAT/ICT Special Regulation (in force 2 Jan 2026), Art. 6(2):
 *    instant refund needs a single transaction under ₩1,000,000 and a trip total of
 *    ₩5,000,000 or less; the ₩15,000 minimum comes from Enforcement Rule Art. 2
 *    (purchases from 1 Jan 2024).
 *  · Korea Tourism Organization, "Comprehensive Tax Refund Guide": downtown counters
 *    up to ₩6,000,000 per transaction, airport counters with no upper limit.
 *  · Global Tax Free published refund rate table (version of 24 Aug 2026): fixed
 *    refund per band up to ₩5,999,999, then 90% of the VAT, floored to ₩100.
 *
 * Reference rates: KRW per 1 unit of currency, 2026-12-08 (USD base 1,327.18).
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
  var INSTANT_MAX = 1000000;      // must be UNDER this amount
  var TRIP_CAP = 5000000;         // or less, per entry
  var DOWNTOWN_MAX = 6000000;     // or less, per transaction
  var BIG_RECEIPT = 6000000;      // from here: 90% of the VAT

  // Global Tax Free table: [lower bound of the band, refund in KRW].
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

  function round100(v) {
    return Math.floor(Math.max(0, v) / 100) * 100;
  }

  /** VAT inside a tax-inclusive price: 10/110 of it. */
  function vatInside(amountKRW) {
    var p = Math.max(0, Number(amountKRW) || 0);
    return p * 10 / 110;
  }

  /** The band that applies to a single receipt, or null under the ₩15,000 minimum. */
  function bandOf(amountKRW) {
    var p = Math.max(0, Number(amountKRW) || 0);
    if (p < MIN_RECEIPT) return null;
    if (p >= BIG_RECEIPT) {
      return {
        lower: BIG_RECEIPT,
        upper: Infinity,
        refund: round100(vatInside(p) * 0.9),
        big: true
      };
    }
    var hit = BANDS[0];
    for (var i = 0; i < BANDS.length; i++) {
      if (p >= BANDS[i][0]) hit = BANDS[i];
      else break;
    }
    return { lower: hit[0], upper: hit[0] + (bandStep(hit[0]) - 1), refund: hit[1], big: false };
  }

  /** Width of the band starting at `lower` (₩1,000 bands are wider). */
  function bandStep(lower) {
    var idx = -1;
    for (var i = 0; i < BANDS.length; i++) {
      if (BANDS[i][0] === lower) { idx = i; break; }
    }
    if (idx < 0 || idx === BANDS.length - 1) return 100000;
    return BANDS[idx + 1][0] - BANDS[idx][0];
  }

  /** Refund printed on one receipt. */
  function refundOf(amountKRW) {
    var band = bandOf(amountKRW);
    if (!band) return 0;
    var cap = round100(vatInside(amountKRW) * 0.9);
    return Math.min(band.refund, cap);
  }

  /**
   * Which counter can handle a receipt of this size?
   * usedInstant is what the traveller has already taken as instant refunds this entry.
   */
  function routeInfo(amountKRW, usedInstant) {
    var amount = Math.max(0, Number(amountKRW) || 0);
    var used = Math.max(0, Number(usedInstant) || 0);
    var refund = refundOf(amount);
    var underMin = amount < MIN_RECEIPT;
    var overInstant = amount >= INSTANT_MAX;
    var overCap = used + amount > TRIP_CAP;
    var instant = !underMin && !overInstant && !overCap;
    var reason;
    if (underMin) {
      reason = 'Below the ₩15,000 minimum for a single receipt, so nothing can be refunded.';
    } else if (overInstant) {
      reason = 'A single transaction of ₩1,000,000 or more cannot use the instant refund — claim at the airport (no upper limit) or a downtown counter (up to ₩6,000,000).';
    } else if (overCap) {
      reason = 'Instant refunds this trip would pass the ₩5,000,000 cap. Pay in full and claim at the airport counter instead.';
    } else {
      reason = 'Keep this receipt under ₩1,000,000 and the trip total at ₩5,000,000 or less, and the shop can take the tax off at the till.';
    }
    return {
      amount: amount,
      refund: refund,
      rate: amount > 0 ? refund / amount : 0,
      vat: vatInside(amount),
      instant: instant,
      underMin: underMin,
      overInstant: overInstant,
      overCap: overCap,
      downtown: !underMin && amount <= DOWNTOWN_MAX,
      airport: !underMin,
      capLeft: Math.max(0, TRIP_CAP - used),
      capAfter: Math.max(0, TRIP_CAP - used - (instant ? amount : 0)),
      reason: reason
    };
  }

  /** Whole-trip summary: several receipts of the same size. */
  function summary(amountKRW, receipts, usedInstant) {
    var n = Math.max(1, Math.round(Number(receipts) || 1));
    var one = routeInfo(amountKRW, usedInstant);
    var total = one.refund * n;
    var shopping = one.amount * n;
    var note;
    if (one.underMin) {
      note = 'Each receipt is under ₩15,000. Ask the shop to ring everything up together so one receipt clears the minimum.';
    } else if (one.overInstant) {
      note = 'These receipts are too large for the till. Claim them at the airport kiosk — there is no upper limit there.';
    } else if (one.overCap) {
      note = 'The trip cap is already used up, or this purchase would pass it. Claim at the airport counter instead.';
    } else {
      note = 'Instant refund works on all ' + n + ' receipt' + (n > 1 ? 's' : '') + '. Show your passport at each till.';
    }
    return {
      perReceipt: one.amount,
      perRefund: one.refund,
      receipts: n,
      refund: total,
      shopping: shopping,
      vat: vatInside(shopping),
      rate: shopping > 0 ? total / shopping : 0,
      instant: one.instant,
      route: one,
      note: note
    };
  }

  /**
   * Hotel VAT refund on the room bill (designated hotels, up to 30 nights).
   * The operator fee is not published, so this returns a range around 72%.
   */
  function hotelRefund(roomTotalKRW) {
    var total = Math.max(0, Number(roomTotalKRW) || 0);
    var vat = vatInside(total);
    return {
      total: total,
      vat: vat,
      low: round100(vat * 0.65),
      mid: round100(vat * 0.72),
      high: round100(vat * 0.78),
      pct: total > 0 ? (vat * 0.72) / total : 0
    };
  }

  function toKRW(amount, rate) {
    return Math.max(0, Number(amount) || 0) * (Number(rate) || 0);
  }

  function fromKRW(krw, rate) {
    var r = Number(rate) || 0;
    return r > 0 ? (Number(krw) || 0) / r : 0;
  }

  global.TaxRefundCalc = {
    RATES: RATES,
    RATE_DATE: RATE_DATE,
    CURRENCIES: CURRENCIES,
    BANDS: BANDS,
    MIN_RECEIPT: MIN_RECEIPT,
    INSTANT_MAX: INSTANT_MAX,
    TRIP_CAP: TRIP_CAP,
    DOWNTOWN_MAX: DOWNTOWN_MAX,
    BIG_RECEIPT: BIG_RECEIPT,
    vatInside: vatInside,
    bandOf: bandOf,
    refundOf: refundOf,
    routeInfo: routeInfo,
    summary: summary,
    hotelRefund: hotelRefund,
    toKRW: toKRW,
    fromKRW: fromKRW
  };
})(this);
