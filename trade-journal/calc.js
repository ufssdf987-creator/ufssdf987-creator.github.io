/*!
 * calc.js — 주식 매매일지·승률 복기·비중 관리 계산 엔진 (77호 /trade-journal/)
 *   1) 매매 기록 평가(evaluate): 실현손익 · 수익률 · 보유일 · R배수 · 환전(KRW)
 *   2) 비중·손절·리스크 계산기(sizePosition): 권장 수량 · 투입 금액 · 비중 · 손익비 · 최대 손실금
 *   3) 통계·복기 대시보드(summarize): 승률 · 손익비(PF) · 연승/연패 · 최대 낙폭 · 전략·감정별 분석
 *   4) 백업(JSON·CSV) 변환과 복원
 * 2027-01-03 기준.
 *
 * 근거
 *  · 증권거래세법 시행령 제5조(대통령령 제36001호, 2025-12-31 공포, 2026-01-01 시행 — 시행 이후 양도분부터)
 *      - 유가증권시장(코스피): 증권거래세 0.05% + 농어촌특별세 0.15% = 합계 0.20%
 *      - 코스닥시장·K-OTC: 0.20%(농특세 없음)
 *      - 코넥스시장: 0.10%
 *      - 그 밖의 장외거래·비상장주식: 0.35%(법 제8조 제1항 기본세율, 이 앱의 시장 선택에는 없음)
 *    → 2027년에도 같은 세율이 유지된다(2027-01-03 기준 시행령 제5조 개정 없음, 2026년 세제개편에
 *      증권거래세법 개정 없음). 국내 매도 시 거래세는 매도금액 × 세율. 이익이 나도 손실이 나도 매도금액에 붙는다.
 *  · 미국 주식: 매도 시 거래세 없음(수수료만). 해외주식 양도소득세는 연 250만 원 공제 후
 *    22%(지방소득세 포함)를 다음 해 5월 직접 신고한다 → 이 앱의 손익은 세전 기준이며 수수료율은
 *    증권사 해외주식 수수료 기본값 0.25%를 초깃값으로 두고 직접 고칠 수 있다.
 *  · R배수 = 순손익 ÷ 초기 리스크(진입가 − 손절가) × 수량 + 매수 수수료.
 *  · 승률 = 승리 거래 ÷ (승리 + 손실), 본전(손익 0)은 제외.
 *  · 손익비(Profit Factor) = 승리 합계 ÷ |손실 합계|.
 *
 * 금액 원칙 — 모든 계산은 정수로만 한다.
 *  · 국내 가격: 원(정수) / 해외 가격: 센트(USD × 100)
 *  · 수량: 1/10,000주 단위 정수(qtyE4) — 미국 소수점 주식까지
 *  · 요율(%): 0.001% 단위 정수(rateE5) — 0.015% → 15, 0.20% → 200, 0.25% → 250
 *  · 환율: 원/달러 × 100 정수(fxH)
 *  · 수수료·세금은 원(센트) 미만 절사, 손익률·R배수는 반올림
 */
(function (global) {
  'use strict';

  var RULES = {
    verifiedAt: '2027-01-03',
    taxBasis: '증권거래세법 시행령 제5조 (대통령령 제36001호 · 2026-01-01 시행) — 2027년 세율 유지',
    krTaxPresets: [
      { id: 'kospi', label: '코스피', taxPct: 0.20, note: '증권거래세 0.05% + 농어촌특별세 0.15%' },
      { id: 'kosdaq', label: '코스닥·K-OTC', taxPct: 0.20, note: '증권거래세 0.20%' },
      { id: 'konex', label: '코넥스', taxPct: 0.10, note: '증권거래세 0.10%' }
    ],
    markets: {
      kr: { label: '국내(KRW)', short: '국내', currency: 'KRW', defaultFeePct: 0.015, defaultTaxPct: 0.20, defaultFx: 0 },
      us: { label: '해외(USD)', short: '해외', currency: 'USD', defaultFeePct: 0.25, defaultTaxPct: 0, defaultFx: 1450 }
    },
    defaultFeePct: { kr: 0.015, us: 0.25 },
    // 2027년 국내 매도 거래세 합계(증권거래세 + 농어촌특별세): 코스피·코스닥 0.20%, 코넥스 0.10% (2026년과 동일)
    defaultTaxPct: { kr: 0.20, us: 0 },
    defaultFx: 1450,
    maxQtyE4: 100000000000,      // 1,000만 주
    maxPriceMinor: 1000000000000 // 100억 원(국내) / 100억 달러(해외) — 비정상 입력 방지 상한
  };

  var STRATEGIES = ['스윙', '단타', '돌파', '눌림목', '종가매매', '추세추종', '역추세', '장기보유', '기타'];
  var EMOTIONS = ['차분', '확신', '조급', 'FOMO', '공포', '욕심'];

  /* ── 정수 도우미 ─────────────────────────────────────────── */
  function toNum(v) {
    var n = Number(String(v == null ? '' : v).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }
  function toInt(v) {
    var n = Math.round(toNum(v));
    return isFinite(n) ? n : 0;
  }
  function absInt(v) {
    var n = Math.floor(Math.abs(toNum(v)));
    return isFinite(n) ? n : 0;
  }
  // 양의 정수 나눗셈 몫(내림) — 부동소수 오차 없이 정수 % 로 계산한다.
  function divFloor(a, b) {
    if (!b) return 0;
    var r = a % b;
    return (a - r) / b;
  }
  // a × b ÷ d, 반올림(0에서 먼 쪽). a·b 가 안전 정수 범위면 정확하다.
  function mulDivRound(a, b, d) {
    a = toInt(a); b = toInt(b); d = toInt(d);
    if (!d) return 0;
    var prod = a * b;
    var neg = (prod < 0) !== (d < 0);
    var ap = Math.abs(prod), dp = Math.abs(d);
    var r = ap % dp;
    var q = (ap - r) / dp;
    if (r * 2 >= dp) q += 1;
    return neg ? -q : q;
  }
  // a × b ÷ d, 내림(양수 전용 — 수수료·세금 절사)
  function mulDivFloor(a, b, d) {
    a = absInt(a); b = absInt(b); d = absInt(d);
    if (!d) return 0;
    var prod = a * b;
    var r = prod % d;
    return (prod - r) / d;
  }

  /* ── 단위 변환 ───────────────────────────────────────────── */
  function priceMinor(market, v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    var m = market === 'us' ? Math.round(n * 100) : Math.round(n);
    return Math.min(m, RULES.maxPriceMinor);
  }
  function qtyE4(v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    return Math.min(Math.round(n * 10000), RULES.maxQtyE4);
  }
  function rateE5(v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    return Math.round(n * 1000); // 0.001% = 1e-5
  }
  function fxH(v) {
    var n = toNum(v);
    if (n <= 0) return 0;
    return Math.round(n * 100);
  }
  // 원 단위(1/100원 정수)로 환산한 주당 가격 — 국내: 원×100, 해외: 센트 × (원/달러×100) ÷ 100
  function priceKrwH(market, minor, fx) {
    if (market === 'us') return mulDivRound(minor, fx, 100);
    return minor * 100;
  }

  /* ── 날짜 ────────────────────────────────────────────────── */
  var YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  function validYmd(s) {
    var m = YMD_RE.exec(String(s || ''));
    if (!m) return false;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }
  function ymdToUtc(s) {
    var m = YMD_RE.exec(String(s || ''));
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function dayDiff(fromYmd, toYmd) {
    var a = ymdToUtc(fromYmd), b = ymdToUtc(toYmd);
    if (!isFinite(a) || !isFinite(b)) return 0;
    return Math.round((b - a) / 86400000);
  }

  /* ── 매매 기록 정규화 ────────────────────────────────────── */
  function str(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return max && s.length > max ? s.slice(0, max) : s;
  }
  function sanitizeTrade(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var market = raw.market === 'us' ? 'us' : 'kr';
    var feePct = Math.max(0, toNum(raw.feePct));
    var taxPct = Math.max(0, toNum(raw.taxPct));
    var fx = Math.max(0, toNum(raw.fx));
    return {
      id: str(raw.id, 40) || ('t' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
      market: market,
      name: str(raw.name, 60),
      strategy: str(raw.strategy, 20) || '기타',
      emotion: str(raw.emotion, 20) || '차분',
      buyDate: str(raw.buyDate, 10),
      sellDate: str(raw.sellDate, 10),
      entry: Math.max(0, toNum(raw.entry)),
      exit: Math.max(0, toNum(raw.exit)),
      qty: Math.max(0, toNum(raw.qty)),
      stop: Math.max(0, toNum(raw.stop)),
      feePct: feePct,
      taxPct: taxPct,
      fx: fx,
      manual: !!raw.manual,
      feeManual: Math.max(0, toNum(raw.feeManual)),
      taxManual: Math.max(0, toNum(raw.taxManual)),
      why: String(raw.why == null ? '' : raw.why).slice(0, 500),
      good: String(raw.good == null ? '' : raw.good).slice(0, 500),
      bad: String(raw.bad == null ? '' : raw.bad).slice(0, 500)
    };
  }

  /* ── 1) 매매 기록 평가 ───────────────────────────────────── */
  function evaluate(raw) {
    var t = sanitizeTrade(raw);
    var market = t.market;
    var errors = [];

    var entryM = priceMinor(market, t.entry);
    var exitM = priceMinor(market, t.exit);
    var q = qtyE4(t.qty);
    var stopM = priceMinor(market, t.stop);
    var fx = fxH(t.fx);

    if (!t.name) errors.push('종목명(티커)을 입력하세요');
    if (!(entryM > 0)) errors.push('매수가는 0보다 커야 합니다');
    if (!(exitM > 0)) errors.push('매도가는 0보다 커야 합니다');
    if (!(q > 0)) errors.push('수량은 0보다 커야 합니다');
    if (market === 'us' && !(fx > 0)) errors.push('환율(원/달러)을 입력하세요');
    if (market === 'us' && fx > 1000000) errors.push('환율이 너무 큽니다(원/달러)');
    if (!validYmd(t.buyDate)) errors.push('매수일을 정확히 입력하세요(YYYY-MM-DD)');
    if (!validYmd(t.sellDate)) errors.push('매도일을 정확히 입력하세요(YYYY-MM-DD)');
    if (validYmd(t.buyDate) && validYmd(t.sellDate) && t.sellDate < t.buyDate) errors.push('매도일은 매수일보다 빠를 수 없습니다');
    if (stopM > 0 && stopM >= entryM) errors.push('손절가는 매수가보다 낮아야 합니다');
    if (!t.manual) {
      if (rateE5(t.feePct) > 50000) errors.push('수수료율이 너무 큽니다(%)');
      if (rateE5(t.taxPct) > 50000) errors.push('세율이 너무 큽니다(%)');
    } else {
      if (t.feeManual < 0 || t.taxManual < 0) errors.push('직접 입력한 수수료·세금은 0 이상이어야 합니다');
    }

    var buyGross = mulDivRound(entryM, q, 10000);
    var sellGross = mulDivRound(exitM, q, 10000);

    var buyFee, sellFee, taxTotal, feeTotal;
    if (t.manual) {
      buyFee = 0;
      sellFee = 0;
      feeTotal = priceMinor(market, t.feeManual);
      taxTotal = priceMinor(market, t.taxManual);
    } else {
      var feeRate = rateE5(t.feePct);
      var taxRate = rateE5(t.taxPct);
      buyFee = mulDivFloor(buyGross, feeRate, 100000);
      sellFee = mulDivFloor(sellGross, feeRate, 100000);
      feeTotal = buyFee + sellFee;
      taxTotal = mulDivFloor(sellGross, taxRate, 100000);
    }

    var pnlMinor = sellGross - buyGross - feeTotal - taxTotal;
    var costBasis = buyGross + (t.manual ? 0 : buyFee); // 투자원금 = 매수금액 + 매수 수수료
    var returnBp = costBasis > 0 ? mulDivRound(pnlMinor, 10000, costBasis) : 0;
    var holdingDays = (validYmd(t.buyDate) && validYmd(t.sellDate)) ? dayDiff(t.buyDate, t.sellDate) : 0;

    var rHundredths = null; // R배수 × 100
    if (stopM > 0 && stopM < entryM && q > 0) {
      var riskPerShareMinor = entryM - stopM;
      var riskMinor = mulDivRound(riskPerShareMinor, q, 10000) + (t.manual ? 0 : buyFee);
      if (riskMinor > 0) rHundredths = mulDivRound(pnlMinor, 100, riskMinor);
    }

    var pnlKrw = market === 'us'
      ? (fx > 0 ? mulDivRound(pnlMinor, fx, 10000) : 0) // 센트 × (원/달러×100) ÷ 10000 = 원
      : pnlMinor;

    return {
      ok: errors.length === 0,
      errors: errors,
      market: market,
      name: t.name,
      entryMinor: entryM,
      exitMinor: exitM,
      stopMinor: stopM,
      qtyE4: q,
      qty: q / 10000,
      fxH: fx,
      buyGrossMinor: buyGross,
      sellGrossMinor: sellGross,
      buyFeeMinor: buyFee,
      sellFeeMinor: sellFee,
      feeTotalMinor: feeTotal,
      taxMinor: taxTotal,
      costBasisMinor: costBasis,
      pnlMinor: pnlMinor,
      pnlKrw: pnlKrw,
      returnBp: returnBp,
      holdingDays: holdingDays,
      rHundredths: rHundredths,
      win: pnlMinor > 0 ? 'win' : pnlMinor < 0 ? 'loss' : 'even'
    };
  }

  /* ── 2) 비중·손절·리스크 계산기 ──────────────────────────── */
  function sizePosition(input) {
    input = input && typeof input === 'object' ? input : {};
    var market = input.market === 'us' ? 'us' : 'kr';
    var errors = [];

    var seedNum = toNum(input.seed);
    var seed = seedNum > 0 ? Math.floor(seedNum) : 0; // 총 계좌 시드(원) — 음수·0 거부
    var riskBp = Math.round(Math.max(0, toNum(input.riskPct)) * 100); // 0.01% 단위
    var capBp = Math.round(Math.max(0, toNum(input.capPct)) * 100);   // 0 = 상한 없음
    var fx = fxH(input.fx);
    var entryM = priceMinor(market, input.entry);
    var stopM = priceMinor(market, input.stop);
    var targetM = priceMinor(market, input.target);

    if (!(seed > 0)) errors.push('총 계좌 시드(원)를 입력하세요');
    if (!(riskBp > 0)) errors.push('1회 최대 허용 손실(%)을 입력하세요');
    if (riskBp > 10000) errors.push('1회 최대 허용 손실은 100% 이하여야 합니다');
    if (!(entryM > 0)) errors.push('진입가를 입력하세요');
    if (!(stopM > 0)) errors.push('손절가를 입력하세요');
    if (stopM > 0 && entryM > 0 && stopM >= entryM) errors.push('손절가는 진입가보다 낮아야 합니다');
    if (!(targetM > 0)) errors.push('목표가를 입력하세요');
    if (targetM > 0 && entryM > 0 && targetM <= entryM) errors.push('목표가는 진입가보다 높아야 합니다');
    if (market === 'us' && !(fx > 0)) errors.push('환율(원/달러)을 입력하세요');

    var entryKrwH = priceKrwH(market, entryM, fx);
    var stopKrwH = priceKrwH(market, stopM, fx);
    var targetKrwH = priceKrwH(market, targetM, fx);
    var riskPerShareKrwH = entryKrwH - stopKrwH;
    var rewardPerShareKrwH = targetKrwH - entryKrwH;
    var riskKrw = divFloor(seed * riskBp, 10000);   // 허용 손실금(원, 내림)

    var qtyRiskE4 = 0;
    if (riskPerShareKrwH > 0 && riskKrw > 0) {
      // riskKrw(원→1/100원) × 10,000 ÷ 주당 리스크(1/100원)
      qtyRiskE4 = divFloor(riskKrw * 100 * 10000, riskPerShareKrwH);
    }

    var qtyCapE4 = null;
    var capKrw = 0;
    if (capBp > 0 && entryKrwH > 0) {
      capKrw = divFloor(seed * capBp, 10000);
      qtyCapE4 = divFloor(capKrw * 100 * 10000, entryKrwH);
    }

    var qtyE4Final = qtyRiskE4;
    var capped = false;
    if (qtyCapE4 != null && qtyCapE4 < qtyRiskE4) {
      qtyE4Final = qtyCapE4;
      capped = true;
    }

    var amountKrwH = mulDivRound(qtyE4Final, entryKrwH, 10000);
    var amountKrw = divFloor(amountKrwH, 100);
    var weightBp = seed > 0 ? mulDivRound(amountKrw, 10000, seed) : 0; // 0.01% 단위
    var maxLossKrwH = mulDivRound(qtyE4Final, riskPerShareKrwH, 10000);
    var maxLossKrw = divFloor(maxLossKrwH, 100);
    var targetProfitKrwH = rewardPerShareKrwH > 0 ? mulDivRound(qtyE4Final, rewardPerShareKrwH, 10000) : 0;
    var targetProfitKrw = divFloor(targetProfitKrwH, 100);

    var rrHundredths = (rewardPerShareKrwH > 0 && riskPerShareKrwH > 0)
      ? mulDivRound(rewardPerShareKrwH, 100, riskPerShareKrwH) : null;
    var breakEvenWinBp = (rrHundredths != null && (rewardPerShareKrwH + riskPerShareKrwH) > 0)
      ? mulDivRound(riskPerShareKrwH, 10000, rewardPerShareKrwH + riskPerShareKrwH) : null;

    return {
      ok: errors.length === 0,
      errors: errors,
      market: market,
      seed: seed,
      riskKrw: riskKrw,
      riskPerShareKrwH: riskPerShareKrwH,
      rewardPerShareKrwH: rewardPerShareKrwH,
      qtyRiskE4: qtyRiskE4,
      qtyCapE4: qtyCapE4,
      qtyE4: qtyE4Final,
      qty: qtyE4Final / 10000,
      capped: capped,
      capKrw: capKrw,
      entryKrwH: entryKrwH,
      entryKrw: divFloor(entryKrwH, 100),
      stopKrw: divFloor(stopKrwH, 100),
      targetKrw: divFloor(targetKrwH, 100),
      amountKrw: amountKrw,
      weightBp: weightBp,              // 0.01% 단위
      maxLossKrw: maxLossKrw,
      targetProfitKrw: targetProfitKrw,
      rrHundredths: rrHundredths,      // R:R × 100
      breakEvenWinBp: breakEvenWinBp,  // 0.01% 단위
      fxH: fx
    };
  }

  /* ── 3) 통계·복기 대시보드 ───────────────────────────────── */
  function summarize(rawTrades) {
    var rows = [];
    (rawTrades || []).forEach(function (raw, i) {
      var t = sanitizeTrade(raw);
      var ev = evaluate(t);
      if (ev.ok) rows.push({ t: t, ev: ev, idx: i });
    });
    rows.sort(function (a, b) {
      if (a.t.sellDate !== b.t.sellDate) return a.t.sellDate < b.t.sellDate ? -1 : 1;
      if (a.t.buyDate !== b.t.buyDate) return a.t.buyDate < b.t.buyDate ? -1 : 1;
      return a.idx - b.idx;
    });

    var count = rows.length;
    var wins = 0, losses = 0, even = 0;
    var totalPnlKrw = 0, grossWinKrw = 0, grossLossKrw = 0; // grossLossKrw 는 음수
    var rSum = 0, rCount = 0;
    var streakWin = 0, streakLoss = 0, maxWinStreak = 0, maxLossStreak = 0;
    var cum = [], cumKrw = 0, peak = 0, maxDrawdownKrw = 0;
    var months = {}, strategies = {}, emotions = {};

    rows.forEach(function (row) {
      var t = row.t, ev = row.ev;
      var pnl = ev.pnlKrw;
      totalPnlKrw += pnl;
      cumKrw += pnl;
      cum.push({ date: t.sellDate, pnlKrw: pnl, cumKrw: cumKrw, name: t.name });
      if (cumKrw > peak) peak = cumKrw;
      var dd = peak - cumKrw;
      if (dd > maxDrawdownKrw) maxDrawdownKrw = dd;

      if (ev.win === 'win') {
        wins++; grossWinKrw += pnl;
        streakWin++; streakLoss = 0;
        if (streakWin > maxWinStreak) maxWinStreak = streakWin;
      } else if (ev.win === 'loss') {
        losses++; grossLossKrw += pnl;
        streakLoss++; streakWin = 0;
        if (streakLoss > maxLossStreak) maxLossStreak = streakLoss;
      } else {
        even++;
      }
      if (ev.rHundredths != null) { rSum += ev.rHundredths; rCount++; }

      var ym = t.sellDate.slice(0, 7);
      if (!months[ym]) months[ym] = { ym: ym, pnlKrw: 0, count: 0, wins: 0, losses: 0 };
      months[ym].pnlKrw += pnl;
      months[ym].count++;
      if (ev.win === 'win') months[ym].wins++;
      else if (ev.win === 'loss') months[ym].losses++;

      function bucket(map, key) {
        if (!map[key]) map[key] = { key: key, count: 0, wins: 0, losses: 0, even: 0, pnlKrw: 0, rSum: 0, rCount: 0 };
        var b = map[key];
        b.count++;
        if (ev.win === 'win') b.wins++;
        else if (ev.win === 'loss') b.losses++;
        else b.even++;
        b.pnlKrw += pnl;
        if (ev.rHundredths != null) { b.rSum += ev.rHundredths; b.rCount++; }
        return b;
      }
      bucket(strategies, t.strategy || '기타');
      bucket(emotions, t.emotion || '차분');
    });

    function finishBuckets(map) {
      var out = Object.keys(map).map(function (k) {
        var b = map[k];
        var decisive = b.wins + b.losses;
        return {
          key: k,
          count: b.count,
          wins: b.wins,
          losses: b.losses,
          even: b.even,
          pnlKrw: b.pnlKrw,
          winRateBp: decisive > 0 ? mulDivRound(b.wins * 10000, 1, decisive) : null,
          avgR: b.rCount > 0 ? mulDivRound(b.rSum, 1, b.rCount) : null // R × 100
        };
      });
      out.sort(function (a, b) { return b.pnlKrw - a.pnlKrw; });
      return out;
    }

    var monthList = Object.keys(months).sort().map(function (k) { return months[k]; });

    var decisive = wins + losses;
    var winRateBp = decisive > 0 ? mulDivRound(wins * 10000, 1, decisive) : null;
    var profitFactorHundredths = grossLossKrw < 0 ? mulDivRound(grossWinKrw * 100, 1, -grossLossKrw) : null;
    var avgWinKrw = wins > 0 ? mulDivRound(grossWinKrw, 1, wins) : 0;
    var avgLossKrw = losses > 0 ? mulDivRound(grossLossKrw, 1, losses) : 0; // 음수
    var avgRHundredths = rCount > 0 ? mulDivRound(rSum, 1, rCount) : null;

    return {
      empty: count === 0,
      count: count,
      wins: wins,
      losses: losses,
      even: even,
      totalPnlKrw: totalPnlKrw,
      grossWinKrw: grossWinKrw,
      grossLossKrw: grossLossKrw,
      profitFactorHundredths: profitFactorHundredths,
      winRateBp: winRateBp,
      avgWinKrw: avgWinKrw,
      avgLossKrw: avgLossKrw,
      avgRHundredths: avgRHundredths,
      maxWinStreak: maxWinStreak,
      maxLossStreak: maxLossStreak,
      maxDrawdownKrw: maxDrawdownKrw,
      cumulative: cum,
      months: monthList,
      byStrategy: finishBuckets(strategies),
      byEmotion: finishBuckets(emotions)
    };
  }

  // 오늘·이번 달 성과 요약 (매도일 기준)
  function periodSummary(rawTrades, todayYmd) {
    var today = validYmd(todayYmd) ? todayYmd : '';
    var ym = today.slice(0, 7);
    var todayList = [], monthList = [];
    (rawTrades || []).forEach(function (t) {
      if (!t || !validYmd(t.sellDate)) return;
      if (t.sellDate === today) todayList.push(t);
      if (t.sellDate.slice(0, 7) === ym) monthList.push(t);
    });
    function brief(s) {
      return {
        count: s.count, wins: s.wins, losses: s.losses, pnlKrw: s.totalPnlKrw,
        winRateBp: s.winRateBp,
        best: s.cumulative.length ? s.cumulative.reduce(function (m, c) { return c.pnlKrw > m.pnlKrw ? c : m; }, s.cumulative[0]) : null,
        worst: s.cumulative.length ? s.cumulative.reduce(function (m, c) { return c.pnlKrw < m.pnlKrw ? c : m; }, s.cumulative[0]) : null
      };
    }
    return { today: brief(summarize(todayList)), month: brief(summarize(monthList)), ym: ym };
  }

  /* ── 4) CSV · JSON 백업 ─────────────────────────────────── */
  var CSV_HEADERS = [
    'id', '시장', '종목명', '전략', '감정', '매수일', '매도일', '매수가', '매도가', '수량', '손절가',
    '수수료율(%)', '세율(%)', '환율(원/달러)', '수수료직접입력', '수수료(직접)', '세금(직접)',
    '진입근거', '잘한점', '아쉬운점', '실현손익(KRW)', '수익률(%)', '보유일', 'R배수'
  ];

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function numStr(n) {
    if (!isFinite(n)) return '';
    return String(Math.round(n * 1000000) / 1000000);
  }
  function toCSV(rawTrades) {
    var lines = [CSV_HEADERS.map(csvCell).join(',')];
    (rawTrades || []).forEach(function (raw) {
      var t = sanitizeTrade(raw);
      var ev = evaluate(t);
      var row = [
        t.id,
        t.market === 'us' ? '해외' : '국내',
        t.name, t.strategy, t.emotion, t.buyDate, t.sellDate,
        numStr(t.entry), numStr(t.exit), numStr(t.qty), t.stop > 0 ? numStr(t.stop) : '',
        numStr(t.feePct), numStr(t.taxPct), t.market === 'us' ? numStr(t.fx) : '',
        t.manual ? 'Y' : 'N', t.manual ? numStr(t.feeManual) : '', t.manual ? numStr(t.taxManual) : '',
        t.why, t.good, t.bad,
        ev.ok ? String(ev.pnlKrw) : '',
        ev.ok ? numStr(ev.returnBp / 100) : '',
        ev.ok ? String(ev.holdingDays) : '',
        ev.ok && ev.rHundredths != null ? numStr(ev.rHundredths / 100) : ''
      ];
      lines.push(row.map(csvCell).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }

  // RFC4180 스타일 CSV 파서 — 따옴표·줄바꿈·쉼표를 처리한다.
  function parseCSV(text) {
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var rows = [], row = [], cell = '', inQ = false, i = 0, n = s.length;
    while (i < n) {
      var c = s[i];
      if (inQ) {
        if (c === '"') {
          if (s[i + 1] === '"') { cell += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        cell += c; i++; continue;
      }
      if (c === '"' && cell === '') { inQ = true; i++; continue; }
      if (c === ',') { row.push(cell); cell = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; continue; }
      cell += c; i++;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    // 빈 줄 제거
    return rows.filter(function (r) { return !(r.length === 1 && String(r[0]).trim() === ''); });
  }

  function cleanNum(v) {
    var s = String(v == null ? '' : v).replace(/[,\s원%]/g, '').replace(/^\+/, '');
    if (s === '' || s === '-') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function fromCSV(text) {
    var rows = parseCSV(text);
    if (!rows.length) return { ok: false, error: 'CSV가 비어 있습니다', trades: [], skipped: 0 };
    var header = rows[0].map(function (h) { return String(h).trim(); });
    var idx = {};
    header.forEach(function (h, i) { idx[h] = i; });
    if (idx['종목명'] == null || idx['매수가'] == null || idx['매도가'] == null) {
      return { ok: false, error: '이 앱에서 내보낸 CSV 형식이 아닙니다(종목명·매수가·매도가 열이 필요합니다)', trades: [], skipped: 0 };
    }
    function cell(r, name) {
      var i = idx[name];
      return i == null ? '' : String(r[i] == null ? '' : r[i]);
    }
    var trades = [], skipped = 0;
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      if (!row || row.every(function (c) { return String(c).trim() === ''; })) continue;
      var market = /해외|us|USD|미국/i.test(cell(row, '시장')) ? 'us' : 'kr';
      var manual = /^(y|yes|1|true|예)$/i.test(cell(row, '수수료직접입력').trim());
      var t = sanitizeTrade({
        id: cell(row, 'id').trim(),
        market: market,
        name: cell(row, '종목명'),
        strategy: cell(row, '전략') || '기타',
        emotion: cell(row, '감정') || '차분',
        buyDate: cell(row, '매수일').trim(),
        sellDate: cell(row, '매도일').trim(),
        entry: cleanNum(cell(row, '매수가')),
        exit: cleanNum(cell(row, '매도가')),
        qty: cleanNum(cell(row, '수량')),
        stop: cleanNum(cell(row, '손절가')),
        feePct: cleanNum(cell(row, '수수료율(%)')),
        taxPct: cleanNum(cell(row, '세율(%)')),
        fx: cleanNum(cell(row, '환율(원/달러)')),
        manual: manual,
        feeManual: cleanNum(cell(row, '수수료(직접)')),
        taxManual: cleanNum(cell(row, '세금(직접)')),
        why: cell(row, '진입근거'),
        good: cell(row, '잘한점'),
        bad: cell(row, '아쉬운점')
      });
      if (!t.name || !validYmd(t.buyDate) || !validYmd(t.sellDate) || t.entry <= 0 || t.exit <= 0 || t.qty <= 0) {
        skipped++;
        continue;
      }
      trades.push(t);
    }
    if (!trades.length) return { ok: false, error: '읽을 수 있는 매매 기록이 없습니다', trades: [], skipped: skipped };
    return { ok: true, error: '', trades: trades, skipped: skipped };
  }

  function toBackup(state) {
    state = state && typeof state === 'object' ? state : {};
    return {
      app: 'trade-journal',
      v: 1,
      exportedAt: new Date().toISOString(),
      settings: state.settings && typeof state.settings === 'object' ? state.settings : {},
      trades: (state.trades || []).map(sanitizeTrade)
    };
  }

  function parseBackup(text) {
    var data;
    try { data = JSON.parse(String(text == null ? '' : text)); }
    catch (e) { return { ok: false, error: 'JSON 파일을 읽지 못했습니다', trades: [], settings: null, skipped: 0 }; }
    if (Array.isArray(data)) data = { trades: data };
    if (!data || typeof data !== 'object' || !Array.isArray(data.trades)) {
      return { ok: false, error: '매매일지 백업 파일이 아닙니다(trades 배열 없음)', trades: [], settings: null, skipped: 0 };
    }
    var skipped = 0, trades = [];
    data.trades.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') { skipped++; return; }
      var t = sanitizeTrade(raw);
      if (!t.name || !validYmd(t.buyDate) || !validYmd(t.sellDate)) { skipped++; return; }
      trades.push(t);
    });
    if (!trades.length) return { ok: false, error: '읽을 수 있는 매매 기록이 없습니다', trades: [], settings: null, skipped: skipped };
    return { ok: true, error: '', trades: trades, settings: (data.settings && typeof data.settings === 'object') ? data.settings : null, skipped: skipped };
  }

  /* ── 예시 데이터 (빈 화면 안내용) ─────────────────────────── */
  function sampleTrades() {
    return [
      { id: 'sample-1', market: 'kr', name: '삼성전자', strategy: '스윙', emotion: '차분', buyDate: '2026-11-03', sellDate: '2026-11-12', entry: 68200, exit: 71800, qty: 40, stop: 66500, feePct: 0.015, taxPct: 0.20, fx: 0, manual: false, feeManual: 0, taxManual: 0, why: '실적 공시 후 거래대금이 20일 평균을 넘었고 20일선 위에서 눌림을 줬다.', good: '손절가를 미리 정하고 진입했다.', bad: '2차 익절 시점을 늦춰 일부를 이틀 더 들고 있었다.' },
      { id: 'sample-2', market: 'kr', name: '카카오', strategy: '눌림목', emotion: '조급', buyDate: '2026-11-17', sellDate: '2026-11-20', entry: 48200, exit: 45900, qty: 60, stop: 46500, feePct: 0.015, taxPct: 0.20, fx: 0, manual: false, feeManual: 0, taxManual: 0, why: '장 초반 하락을 보고 서둘러 진입했다.', good: '손절가에서 미련 없이 정리했다.', bad: '근거 없이 조급하게 진입했고 손절가도 늦게 정했다.' },
      { id: 'sample-3', market: 'us', name: 'NVDA', strategy: '돌파', emotion: '확신', buyDate: '2026-11-24', sellDate: '2026-12-02', entry: 181.40, exit: 195.20, qty: 12, stop: 172.00, feePct: 0.25, taxPct: 0, fx: 1452.5, manual: false, feeManual: 0, taxManual: 0, why: '전고점 돌파 시 거래량이 평균의 2배였다.', good: '계획한 목표가 근처에서 분할 매도했다.', bad: '환율 변동은 따로 메모하지 않았다.' },
      { id: 'sample-4', market: 'kr', name: 'SK하이닉스', strategy: '돌파', emotion: '차분', buyDate: '2026-12-08', sellDate: '2026-12-15', entry: 198000, exit: 212500, qty: 10, stop: 190000, feePct: 0.015, taxPct: 0.20, fx: 0, manual: false, feeManual: 0, taxManual: 0, why: '반도체 업황 기대와 외국인 순매수 3일 연속.', good: '진입 전 R배수 1.7 이상 확인.', bad: '수량을 조금 더 늘릴 수 있었다.' },
      { id: 'sample-5', market: 'us', name: 'TSLA', strategy: '단타', emotion: 'FOMO', buyDate: '2026-12-10', sellDate: '2026-12-11', entry: 248.30, exit: 236.80, qty: 8, stop: 238.00, feePct: 0.25, taxPct: 0, fx: 1460.0, manual: false, feeManual: 0, taxManual: 0, why: '급등 뉴스를 보고 늦게 따라 들어갔다.', good: '손절 기준을 지켜 빠르게 정리했다.', bad: 'FOMO 진입이었고 계획에 없던 매매였다.' },
      { id: 'sample-6', market: 'kr', name: 'NAVER', strategy: '눌림목', emotion: '욕심', buyDate: '2026-12-16', sellDate: '2026-12-23', entry: 215500, exit: 221000, qty: 8, stop: 208000, feePct: 0.015, taxPct: 0.20, fx: 0, manual: false, feeManual: 0, taxManual: 0, why: '20일선 지지 확인 후 반등 매수.', good: '목표가에 맞춰 정리했다.', bad: '욕심이 앞서 목표가를 조금 넘겨 보려다 체결이 늦었다.' },
      { id: 'sample-7', market: 'kr', name: 'KODEX 200', strategy: '장기보유', emotion: '차분', buyDate: '2026-11-05', sellDate: '2026-12-18', entry: 38250, exit: 39400, qty: 50, stop: 0, feePct: 0.015, taxPct: 0.20, fx: 0, manual: false, feeManual: 0, taxManual: 0, why: '적립식 ETF 분할 매수.', good: '흔들림에 팔지 않았다.', bad: '손절가를 정하지 않는 전략이라 R배수는 기록하지 않는다.' }
    ];
  }

  /* ── 표시 도우미 ─────────────────────────────────────────── */
  function fmtInt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }
  function fmtKrw(n) {
    return fmtInt(n) + '원';
  }
  function fmtSignedKrw(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + fmtInt(v) + '원';
  }
  function fmtBp(bp, digits) {
    if (bp == null) return '—';
    var d = digits == null ? 2 : digits;
    return (Math.round(bp) / 100).toFixed(d) + '%';
  }
  function fmtR(hundredths) {
    if (hundredths == null) return '—';
    return (Math.round(hundredths) / 100).toFixed(2) + 'R';
  }
  function fmtQty(q) {
    if (!isFinite(q)) return '0';
    return String(Math.round(q * 10000) / 10000);
  }
  function fmtPx(market, v) {
    if (!isFinite(v)) return '0';
    if (market === 'us') {
      var c = Math.round(v * 100) / 100;
      return '$' + c.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return fmtInt(Math.round(v)) + '원';
  }

  var api = {
    RULES: RULES,
    STRATEGIES: STRATEGIES,
    EMOTIONS: EMOTIONS,
    CSV_HEADERS: CSV_HEADERS,
    toNum: toNum,
    toInt: toInt,
    divFloor: divFloor,
    mulDivRound: mulDivRound,
    mulDivFloor: mulDivFloor,
    priceMinor: priceMinor,
    qtyE4: qtyE4,
    rateE5: rateE5,
    fxH: fxH,
    priceKrwH: priceKrwH,
    validYmd: validYmd,
    dayDiff: dayDiff,
    sanitizeTrade: sanitizeTrade,
    evaluate: evaluate,
    sizePosition: sizePosition,
    summarize: summarize,
    periodSummary: periodSummary,
    toCSV: toCSV,
    parseCSV: parseCSV,
    fromCSV: fromCSV,
    toBackup: toBackup,
    parseBackup: parseBackup,
    sampleTrades: sampleTrades,
    fmtInt: fmtInt,
    fmtKrw: fmtKrw,
    fmtSignedKrw: fmtSignedKrw,
    fmtBp: fmtBp,
    fmtR: fmtR,
    fmtQty: fmtQty,
    fmtPx: fmtPx
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TradeJournal = api;
})(typeof window !== 'undefined' ? window : globalThis);
