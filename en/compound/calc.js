/*!
 * calc.js — Compound interest & FIRE projections
 * Pure functions shared by the page and the tests (QuickJS).
 * Monthly compounding, contributions at the end of each month.
 */
(function (global) {
  'use strict';

  var MAX_MONTHS = 12 * 80;

  function monthlyRate(annualPct) {
    var r = Number(annualPct) / 100;
    if (!isFinite(r)) r = 0;
    if (r <= -1) return -1;
    return Math.pow(1 + r, 1 / 12) - 1;
  }

  /**
   * input: {start, monthly, annualPct, inflationPct, years}
   * returns year rows and totals.
   */
  function project(input) {
    var start = Math.max(0, Number(input.start) || 0);
    var monthly = Math.max(0, Number(input.monthly) || 0);
    var years = Math.max(0, Math.min(80, Math.round(Number(input.years) || 0)));
    var infl = Math.max(0, Number(input.inflationPct) || 0) / 100;
    var rm = monthlyRate(input.annualPct);

    var balance = start;
    var contributed = start;
    var rows = [];
    var year = 0;

    for (var m = 1; m <= years * 12; m++) {
      balance = balance * (1 + rm) + monthly;
      contributed += monthly;
      if (m % 12 === 0) {
        year += 1;
        var deflator = Math.pow(1 + infl, year);
        rows.push({
          year: year,
          contributed: contributed,
          balance: balance,
          real: balance / deflator,
          growth: balance - contributed
        });
      }
    }

    var final = rows.length ? rows[rows.length - 1] : { contributed: contributed, balance: balance, real: balance, growth: balance - contributed };
    var realRate = ((1 + (Number(input.annualPct) || 0) / 100) / (1 + infl) - 1) * 100;

    return {
      rows: rows,
      contributed: final.contributed,
      final: final.balance,
      real: final.real,
      growth: final.growth,
      growthShare: final.balance > 0 ? (final.growth / final.balance) : 0,
      realRatePct: realRate,
      years: years
    };
  }

  /** FIRE number = annual spending / withdrawal rate */
  function fireNumber(annualSpending, withdrawPct) {
    var w = Number(withdrawPct) / 100;
    if (!(w > 0)) return 0;
    return Math.max(0, Number(annualSpending) || 0) / w;
  }

  /** Months until the portfolio reaches target, or null if it does not within maxYears. */
  function monthsToTarget(input, target, maxYears) {
    var start = Math.max(0, Number(input.start) || 0);
    var monthly = Math.max(0, Number(input.monthly) || 0);
    var rm = monthlyRate(input.annualPct);
    var t = Math.max(0, Number(target) || 0);
    var limit = Math.min(MAX_MONTHS, Math.round((maxYears || 70) * 12));
    if (start >= t) return 0;
    if (monthly <= 0 && rm <= 0) return null;
    var balance = start;
    for (var m = 1; m <= limit; m++) {
      balance = balance * (1 + rm) + monthly;
      if (balance >= t) return m;
    }
    return null;
  }

  /** Withdrawal-rate table rows for a given annual spending. */
  function rateTable(annualSpending) {
    return [3, 3.5, 4, 4.5, 5].map(function (w) {
      var num = fireNumber(annualSpending, w);
      return {
        rate: w,
        multiple: num / (Number(annualSpending) || 1),
        number: num,
        monthly: (Number(annualSpending) || 0) / 12
      };
    });
  }

  global.CompoundCalc = {
    monthlyRate: monthlyRate,
    project: project,
    fireNumber: fireNumber,
    monthsToTarget: monthsToTarget,
    rateTable: rateTable
  };
})(this);
