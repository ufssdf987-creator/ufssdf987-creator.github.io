/*!
 * app.js — 가상자산(코인) 양도소득세 계산기 화면 조립
 * 계산은 calc.js(CoinTax)가 전담하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  'use strict';

  var STORE_KEY = 'coin-tax/v1';

  var DEFAULTS = {
    mode: 'simple',
    simple: { sale: '20000000', expense: '8100000' },
    carryLoss: '',
    coins: [
      { id: 1, name: '비트코인', sale: '60000000', acquisition: '30000000', fees: '100000',
        preHolding: true, marketValue: '50000000', unknownCost: false, unknownRatePct: '50' },
      { id: 2, name: '이더리움', sale: '7000000', acquisition: '4000000', fees: '20000',
        preHolding: false, marketValue: '', unknownCost: false, unknownRatePct: '50' },
      { id: 3, name: '리플', sale: '5000000', acquisition: '', fees: '',
        preHolding: false, marketValue: '', unknownCost: true, unknownRatePct: '50' }
    ],
    exchange: { base: '90000000', rate: '0.0005', qty: '1000' }
  };

  var state = null;
  var el = {};
  var nextId = 4;

  var NF = (typeof Intl !== 'undefined' && Intl.NumberFormat)
    ? new Intl.NumberFormat('ko-KR') : null;

  function num(v) {
    var n = Math.round(Number(v) || 0);
    if (n < 0) return '-' + num(-n);
    return NF ? NF.format(n) : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function won(v) { return num(v) + '원'; }

  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function decClean(v) {
    var s = String(v == null ? '' : v).replace(/,/g, '').replace(/[^0-9.]/g, '');
    var i = s.indexOf('.');
    if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
    return s;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function loadState() {
    var base = clone(DEFAULTS);
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return base;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return base;
      if (saved.mode === 'simple' || saved.mode === 'coins') base.mode = saved.mode;
      if (saved.simple && typeof saved.simple === 'object') {
        base.simple.sale = digits(saved.simple.sale);
        base.simple.expense = digits(saved.simple.expense);
      }
      base.carryLoss = digits(saved.carryLoss);
      if (Array.isArray(saved.coins) && saved.coins.length) {
        base.coins = saved.coins.map(function (c, i) {
          return {
            id: Number(c.id) || (i + 1),
            name: String(c.name == null ? '' : c.name).slice(0, 24),
            sale: digits(c.sale),
            acquisition: digits(c.acquisition),
            fees: digits(c.fees),
            preHolding: c.preHolding === true,
            marketValue: digits(c.marketValue),
            unknownCost: c.unknownCost === true,
            unknownRatePct: digits(c.unknownRatePct) || '50'
          };
        });
      }
      if (saved.exchange && typeof saved.exchange === 'object') {
        base.exchange.base = digits(saved.exchange.base);
        base.exchange.rate = decClean(saved.exchange.rate);
        base.exchange.qty = decClean(saved.exchange.qty);
      }
      return base;
    } catch (e) {
      return base;
    }
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  /* ── 코인 행 DOM ─────────────────────────────────────────── */
  function coinRowHtml(c, index) {
    return '' +
      '<div class="coin-row" data-id="' + c.id + '">' +
        '<div class="coin-row-head">' +
          '<span class="coin-idx">코인 ' + (index + 1) + '</span>' +
          '<button type="button" class="coin-del" data-act="del" aria-label="이 코인 행 삭제">삭제</button>' +
        '</div>' +
        '<div class="fields">' +
          '<div class="field">' +
            '<label>코인명</label>' +
            '<div class="input-wrap"><input type="text" data-f="name" maxlength="24" autocomplete="off" placeholder="예: 비트코인" value="' + esc(c.name) + '"></div>' +
          '</div>' +
          '<div class="field">' +
            '<label>양도금액 <span class="opt">(총수입)</span></label>' +
            '<div class="input-wrap"><input type="text" inputmode="numeric" data-f="sale" autocomplete="off" placeholder="예: 60,000,000" value="' + (c.sale ? num(c.sale) : '') + '"><span class="unit">원</span></div>' +
          '</div>' +
          '<div class="field">' +
            '<label>실제 취득가액</label>' +
            '<div class="input-wrap"><input type="text" inputmode="numeric" data-f="acquisition" autocomplete="off" placeholder="모르면 비움" value="' + (c.acquisition ? num(c.acquisition) : '') + '"><span class="unit">원</span></div>' +
          '</div>' +
          '<div class="field">' +
            '<label>부대비용 <span class="opt">(수수료 등)</span></label>' +
            '<div class="input-wrap"><input type="text" inputmode="numeric" data-f="fees" autocomplete="off" placeholder="없으면 비움" value="' + (c.fees ? num(c.fees) : '') + '"><span class="unit">원</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="coin-opts">' +
          '<label class="ck"><input type="checkbox" data-f="preHolding"' + (c.preHolding ? ' checked' : '') + '> 2029-01-01 전 보유 <span class="opt">(의제취득가액)</span></label>' +
          '<label class="ck"><input type="checkbox" data-f="unknownCost"' + (c.unknownCost ? ' checked' : '') + '> 취득가액 확인 곤란 <span class="opt">(양도가액의 비율 의제)</span></label>' +
        '</div>' +
        '<div class="coin-extra" data-when="pre"' + (c.preHolding ? '' : ' hidden') + '>' +
          '<div class="field">' +
            '<label>2028-12-31 시가</label>' +
            '<div class="input-wrap"><input type="text" inputmode="numeric" data-f="marketValue" autocomplete="off" placeholder="예: 50,000,000" value="' + (c.marketValue ? num(c.marketValue) : '') + '"><span class="unit">원</span></div>' +
          '</div>' +
          '<span class="sub">2029-01-01 0시 현재 거래소 공시가격의 평균입니다(시행령 제88조②). 실제 취득가액과 <b>큰 금액</b>이 취득가액이 됩니다(제37조⑤).</span>' +
        '</div>' +
        '<div class="coin-extra" data-when="unknown"' + (c.unknownCost ? '' : ' hidden') + '>' +
          '<div class="field">' +
            '<label>의제 비율 <span class="opt">(최대 50%)</span></label>' +
            '<div class="input-wrap"><input type="text" inputmode="numeric" data-f="unknownRatePct" autocomplete="off" placeholder="50" value="' + esc(c.unknownRatePct) + '"><span class="unit">%</span></div>' +
          '</div>' +
          '<span class="sub"><b>시행령 확인 필요</b> · 2029-01-01 이후 취득분만 · 부대비용 불인정(제37조⑥).</span>' +
        '</div>' +
        '<p class="coin-sum" data-sum></p>' +
      '</div>';
  }

  function renderCoinRows() {
    el.coinRows.innerHTML = state.coins.map(coinRowHtml).join('');
  }

  function rowById(id) {
    for (var i = 0; i < state.coins.length; i++) {
      if (state.coins[i].id === id) return state.coins[i];
    }
    return null;
  }

  function rowEl(target) {
    return target && target.closest ? target.closest('.coin-row') : null;
  }

  function syncRowVisibility(row) {
    var c = rowById(Number(row.getAttribute('data-id')));
    if (!c) return;
    var pre = row.querySelector('.coin-extra[data-when="pre"]');
    var unk = row.querySelector('.coin-extra[data-when="unknown"]');
    if (pre) pre.hidden = !c.preHolding;
    if (unk) unk.hidden = !c.unknownCost;
  }

  /* ── 결과 표시 ───────────────────────────────────────────── */
  function fillTable(tbody, rows) {
    tbody.innerHTML = rows.map(function (row) {
      var note = row[2] ? '<span class="cell-note">' + row[2] + '</span>' : '';
      return '<tr><th scope="row">' + row[0] + '</th><td><b>' + row[1] + '</b>' + note + '</td></tr>';
    }).join('');
  }

  function renderEmpty(msg) {
    el.taxAmount.textContent = '—';
    el.taxSub.textContent = msg;
    el.resultBadge.textContent = '입력 확인';
    ['statNet', 'statCarryUsed', 'statTaxable', 'statIncome', 'statLocal', 'statAfter'].forEach(function (k) {
      el[k].textContent = '—';
    });
    el.insight.textContent = msg;
    el.warnList.hidden = true;
    el.warnList.innerHTML = '';
    el.calcTable.innerHTML = '';
    renderDeemed(null);
    renderUnknown(null);
  }

  function renderMain(r) {
    if (!r || r.ok === false) {
      renderEmpty((r && r.error) || '양도금액과 필요경비를 넣으면 바로 계산됩니다.');
      return;
    }

    el.taxAmount.textContent = won(r.totalTax);
    el.statNet.textContent = won(r.netIncome);
    el.statCarryUsed.textContent = r.carryLoss > 0 ? '−' + won(r.carryUsed) : '0원';
    el.statTaxable.textContent = won(r.taxable);
    el.statIncome.textContent = won(r.incomeTax);
    el.statLocal.textContent = won(r.localTax);
    el.statAfter.textContent = won(r.afterTax);

    var badge, sub, ins;
    if (r.status === 'loss') {
      badge = '결손금 이월 대상 · 세금 0원';
      sub = '가상자산결손금 ' + won(r.lossThisYear) + ' — 그 해 낼 세금은 0원입니다.';
      ins = '코인별 이익·손실을 합쳐 <strong>' + won(r.lossThisYear) + '</strong> 손실이 났습니다. 손실이 난 해에도 다음 해 5월 확정신고를 하면 이 결손금을 <strong>다음 해부터 3년간</strong> 그 뒤 가상자산소득금액에서 공제받을 수 있습니다(제46조의3). 2029년 손실이면 2030~2032년에 공제합니다. 다른 소득이나 주식 양도소득과는 통산되지 않습니다.';
    } else if (r.status === 'within') {
      badge = '250만원 이하 · 세금 0원';
      sub = '가상자산소득금액 ' + won(r.incomeAfterCarry) + ' — 연 250만원 이하라 과세최저한으로 소득세가 0원입니다.';
      ins = '가상자산소득금액 <strong>' + won(r.incomeAfterCarry) + '</strong>' + (r.carryUsed > 0 ? ' (이월결손금 ' + won(r.carryUsed) + ' 공제 후)' : '') + '은 연 <strong>250만원</strong> 이하라 소득세를 과세하지 않습니다(제84조③). 다만 가상자산소득이 있으면 <strong>다음 해 5월 확정신고</strong> 대상이니 신고하세요. 250만원을 넘는 금액이 생기면 그 초과분에 22%(소득세 20% + 지방소득세 2%)가 붙습니다.';
    } else {
      badge = '소득세 20% + 지방세 2%';
      sub = '가상자산소득금액 ' + won(r.netIncome) + (r.carryUsed > 0 ? ' − 이월결손금 ' + won(r.carryUsed) : '') + ' − 기본공제 ' + won(r.deductionUsed) + ' = 과세표준 ' + won(r.taxable);
      ins = '과세표준 <strong>' + won(r.taxable) + '</strong>에 소득세 20% <strong>' + won(r.incomeTax) + '</strong>, 지방소득세 2% <strong>' + won(r.localTax) + '</strong> — 총 <strong>' + won(r.totalTax) + '</strong>입니다. 차익 ' + won(r.netIncome) + '에서 세금을 빼면 <strong>세후 차익 ' + won(r.afterTax) + '</strong>입니다.' +
        (r.carryRemaining > 0 ? ' 이월결손금 ' + won(r.carryRemaining) + '은 남은 이월기간 안의 다음 가상자산소득에서 공제합니다.' : '') +
        ' 이 소득은 2029년 귀속분이면 2030년 5월 1~31일에 직접 신고합니다.';
    }
    el.resultBadge.textContent = badge;
    el.taxSub.textContent = sub;
    el.insight.innerHTML = ins;

    if (r.warnings && r.warnings.length) {
      el.warnList.hidden = false;
      el.warnList.innerHTML = r.warnings.map(function (w) { return '<li>' + w + '</li>'; }).join('');
    } else {
      el.warnList.hidden = true;
      el.warnList.innerHTML = '';
    }

    fillTable(el.calcTable, r.rows);

    // 코인 행별 요약
    r.coins.forEach(function (c) {
      var row = el.coinRows.querySelector('.coin-row[data-id="' + state.coins[c.index].id + '"]');
      if (!row) return;
      var sum = row.querySelector('[data-sum]');
      if (!sum) return;
      var parts = [];
      if (c.unknownApplied) {
        parts.push('의제 필요경비 ' + won(c.expense) + ' (양도금액의 ' + c.unknownRatePct + '%)');
      } else {
        if (c.preHolding) {
          parts.push('적용 취득가액 ' + won(c.acquisitionApplied) + (c.deemedApplied ? ' (시가 의제 +' + won(c.deemedIncrease) + ')' : ' (실제 취득가액)'));
        } else {
          parts.push('취득가액 ' + won(c.acquisitionApplied));
        }
        if (c.feesApplied > 0) parts.push('부대비용 ' + won(c.feesApplied));
        parts.push('필요경비 ' + won(c.expense));
      }
      parts.push((c.gain >= 0 ? '양도차익 ' : '양도차손 ') + won(Math.abs(c.gain)));
      sum.innerHTML = parts.join(' · ');
      sum.className = 'coin-sum' + (c.gain < 0 ? ' is-loss' : '');
    });
  }

  function renderDeemed(r) {
    var d = r && r.ok !== false ? r.deemed : null;
    if (!d) {
      el.deemedAmount.textContent = '—';
      el.deemedBadge.textContent = '2028-12-31 시가 vs 실제 취득가액';
      el.deemedSub.textContent = '코인별 합산에서 ‘2029-01-01 전 보유’를 선택하고 2028년 12월 31일 시가를 넣으면 큰 금액이 취득가액으로 적용됩니다.';
      el.statDeemedActual.textContent = '—';
      el.statDeemedMarket.textContent = '—';
      el.statDeemedApplied.textContent = '—';
      el.statDeemedSaved.textContent = '—';
      el.deemedInsight.innerHTML = '2029년 1월 1일 전에 이미 보유한 가상자산은 <strong>2028년 12월 31일 당시의 시가</strong>와 실제 취득가액 중 <strong>큰 금액</strong>을 취득가액으로 봅니다(제37조⑤). 2029년 1월 1일 0시 현재 거래소 공시가격의 평균이 시가입니다(시행령 제88조②).';
      el.deemedTableWrap.hidden = true;
      el.deemedTable.innerHTML = '';
      return;
    }
    el.deemedAmount.textContent = d.increase > 0 ? '+' + won(d.increase) : '시가 의제 없음';
    el.deemedBadge.textContent = d.increase > 0 ? '시가 의제 적용' : '실제 취득가액이 더 큼';
    el.deemedSub.textContent = d.increase > 0
      ? '2028-12-31 시가가 실제 취득가액보다 커서 취득가액이 ' + won(d.increase) + ' 늘었고, 세금이 ' + won(d.taxSaved) + ' 줄었습니다.'
      : '2029-01-01 전 보유 코인 모두 실제 취득가액이 더 크거나 같아 실제 취득가액을 그대로 적용했습니다.';
    el.statDeemedActual.textContent = won(d.actualSum);
    el.statDeemedMarket.textContent = won(d.marketSum);
    el.statDeemedApplied.textContent = won(d.appliedSum);
    el.statDeemedSaved.textContent = won(d.taxSaved);
    el.deemedInsight.innerHTML = '2029년 1월 1일 전부터 보유한 가상자산은 <strong>2028년 12월 31일 시가</strong>와 실제 취득가액 중 <strong>큰 금액</strong>을 취득가액으로 봅니다(제37조⑤). 시가를 적용하지 않았다면 세금이 <strong>' + won(d.taxWithoutDeemed) + '</strong>이었을 것이고, 시가 의제로 <strong>' + won(d.taxSaved) + '</strong> 줄었습니다. 2028년 말 시가보다 비싸게 산 코인은 거래내역으로 실제 취득가액을 입증해야 합니다.';
    el.deemedTableWrap.hidden = false;
    el.deemedTable.innerHTML = d.rows.map(function (row) {
      return '<tr><td><b>' + esc(row.name) + '</b></td>' +
        '<td><b>실제 ' + won(row.actual) + '</b><span class="cell-note">2028-12-31 시가 ' + won(row.market) + '</span></td>' +
        '<td><b>' + won(row.applied) + '</b><span class="cell-note">' +
        (row.appliedMarket ? '시가 적용 · +' + won(row.increase) : '실제 취득가액 적용') + '</span></td></tr>';
    }).join('');
  }

  function renderUnknown(r) {
    var u = r && r.ok !== false ? r.unknown : null;
    if (!u) {
      el.unknownAmount.textContent = '—';
      el.unknownBadge.textContent = '최대 50% · 시행령 확인 필요';
      el.unknownSub.textContent = '코인별 합산에서 ‘취득가액 확인 곤란’을 선택하면 양도금액의 일정 비율을 필요경비로 의제해 참고 계산합니다.';
      el.unknownTableWrap.hidden = true;
      el.unknownTable.innerHTML = '';
      el.unknownInsight.innerHTML = '2029년 1월 1일 이후 취득한 가상자산은 대통령령으로 정하는 사유로 실제 취득가액을 확인하기 곤란하면 같은 종류 가상자산 전체 총양도가액의 <strong>50% 이하</strong>(현행 시행령 제88조⑤ 50%)를 필요경비로 할 수 있습니다. 이 경우 <strong>부대비용은 필요경비에 넣지 못합니다</strong>(제37조⑥). 구체적인 비율과 확인 곤란 사유는 시행령·국세청 고시를 확인하세요.';
      return;
    }
    el.unknownAmount.textContent = won(u.expenseSum);
    el.unknownBadge.textContent = '의제 필요경비 · 시행령 확인 필요';
    el.unknownSub.textContent = '양도금액 ' + won(u.saleSum) + '의 의제 필요경비입니다.' +
      (u.feesExcluded > 0 ? ' 입력한 부대비용 ' + won(u.feesExcluded) + '은 인정되지 않습니다.' : '');
    el.unknownInsight.innerHTML = '취득가액 확인 곤란을 선택한 코인의 의제 필요경비 합계는 <strong>' + won(u.expenseSum) + '</strong>입니다. 같은 종류 가상자산 전체 총양도가액에 <strong>50% 이하</strong>의 비율을 곱한 금액이고, 이 경우 부대비용은 필요경비에 산입하지 않습니다(제37조⑥). <strong>구체적인 비율과 확인 곤란 사유는 시행령·국세청 고시 확인이 필요합니다.</strong> 2029년 1월 1일 이후 취득분에만 적용되고, 그 전 보유분은 2028-12-31 시가가 취득가액이 됩니다.';
    el.unknownTableWrap.hidden = false;
    el.unknownTable.innerHTML = u.rows.map(function (row) {
      return '<tr><td><b>' + esc(row.name) + '</b></td>' +
        '<td><b>' + won(row.saleAmount) + ' × ' + row.ratePct + '%</b></td>' +
        '<td><b>' + won(row.expense) + '</b></td></tr>';
    }).join('');
  }

  /* ── 교환거래 도우미 ─────────────────────────────────────── */
  function renderExchange() {
    var ex = state.exchange;
    var res = window.CoinTax.exchangeValue(ex.base, ex.rate, ex.qty);
    state._exOk = res.ok;
    state._exAmount = res.amount;
    if (!res.ok) {
      el.exResult.innerHTML = '값을 넣으면 교환거래 양도금액이 계산됩니다. <span class="opt">' + esc(res.error || '') + '</span>';
      return;
    }
    el.exResult.innerHTML = '양도금액 = 기축가상자산 가액 <b>' + won(res.basePrice) + '</b> × 교환비율 <b>' + esc(ex.rate) + '</b> × <b>' + esc(ex.qty) + '</b>개 = <b>' + won(res.amount) + '</b>';
  }

  /* ── 계산 실행 ───────────────────────────────────────────── */
  function computeNow() {
    var coins;
    if (state.mode === 'simple') {
      coins = [{
        name: '연간 합계',
        saleAmount: state.simple.sale,
        acquisition: state.simple.expense,
        fees: '0',
        preHolding: false,
        marketValue: '',
        unknownCost: false,
        unknownRatePct: '50'
      }];
    } else {
      coins = state.coins.map(function (c) {
        return {
          name: c.name,
          saleAmount: c.sale,
          acquisition: c.acquisition,
          fees: c.fees,
          preHolding: c.preHolding,
          marketValue: c.marketValue,
          unknownCost: c.unknownCost,
          unknownRatePct: c.unknownRatePct
        };
      });
    }
    var r;
    try {
      r = window.CoinTax.compute({ coins: coins, carryLoss: state.carryLoss });
    } catch (e) {
      r = { ok: false, error: '계산 중 문제가 생겼습니다. 입력값을 확인해 주세요.' };
    }
    renderMain(r);
    renderDeemed(r);
    renderUnknown(r);
    save();
  }

  function paintInputs() {
    el.simpleSale.value = state.simple.sale ? num(state.simple.sale) : '';
    el.simpleExpense.value = state.simple.expense ? num(state.simple.expense) : '';
    el.carryLoss.value = state.carryLoss ? num(state.carryLoss) : '';
    el.exBase.value = state.exchange.base ? num(state.exchange.base) : '';
    el.exRate.value = state.exchange.rate || '';
    el.exQty.value = state.exchange.qty || '';
    el.modeSimple.setAttribute('aria-pressed', state.mode === 'simple' ? 'true' : 'false');
    el.modeCoins.setAttribute('aria-pressed', state.mode === 'coins' ? 'true' : 'false');
    el.simplePanel.hidden = state.mode !== 'simple';
    el.coinsPanel.hidden = state.mode !== 'coins';
  }

  function bindMoney(input, apply) {
    if (!input) return;
    input.addEventListener('input', function () {
      var pos = input.selectionStart;
      var before = input.value.length;
      input.value = input.value.replace(/[^0-9]/g, '');
      var after = input.value.length;
      if (pos != null && before !== after) {
        try { input.setSelectionRange(pos - (before - after), pos - (before - after)); } catch (e) { /* noop */ }
      }
      apply(digits(input.value));
      computeNow();
    });
    input.addEventListener('blur', function () {
      var v = digits(input.value);
      input.value = v ? num(v) : '';
      apply(v);
      computeNow();
    });
  }

  function bindDecimal(input, apply) {
    input.addEventListener('input', function () {
      input.value = decClean(input.value);
      apply(input.value);
      renderExchange();
      save();
    });
  }

  function initCoinsEvents() {
    el.coinRows.addEventListener('input', function (ev) {
      var t = ev.target;
      var row = rowEl(t);
      var c = row && rowById(Number(row.getAttribute('data-id')));
      if (!c) return;
      var f = t.getAttribute('data-f');
      if (!f) return;
      if (f === 'name') { c.name = t.value.slice(0, 24); }
      else if (f === 'unknownRatePct') { t.value = digits(t.value).slice(0, 2); c.unknownRatePct = t.value || '50'; }
      else if (f === 'sale' || f === 'acquisition' || f === 'fees' || f === 'marketValue') {
        var pos = t.selectionStart;
        var before = t.value.length;
        t.value = t.value.replace(/[^0-9]/g, '');
        var after = t.value.length;
        if (pos != null && before !== after) {
          try { t.setSelectionRange(pos - (before - after), pos - (before - after)); } catch (e) { /* noop */ }
        }
        c[f] = digits(t.value);
      }
      computeNow();
    });
    el.coinRows.addEventListener('change', function (ev) {
      var t = ev.target;
      var row = rowEl(t);
      var c = row && rowById(Number(row.getAttribute('data-id')));
      if (!c) return;
      var f = t.getAttribute('data-f');
      if (f === 'preHolding') {
        c.preHolding = t.checked;
        if (t.checked && c.unknownCost) {
          c.unknownCost = false;
          var other = row.querySelector('[data-f="unknownCost"]');
          if (other) other.checked = false;
        }
        syncRowVisibility(row);
        computeNow();
      } else if (f === 'unknownCost') {
        c.unknownCost = t.checked;
        if (t.checked && c.preHolding) {
          c.preHolding = false;
          var preBox = row.querySelector('[data-f="preHolding"]');
          if (preBox) preBox.checked = false;
        }
        syncRowVisibility(row);
        computeNow();
      } else if (f === 'sale' || f === 'acquisition' || f === 'fees' || f === 'marketValue') {
        var v = digits(t.value);
        t.value = v ? num(v) : '';
        c[f] = v;
        computeNow();
      } else if (f === 'unknownRatePct') {
        var rv = digits(t.value);
        if (rv === '') rv = '50';
        t.value = rv;
        c.unknownRatePct = rv;
        computeNow();
      }
    });
    el.coinRows.addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('[data-act="del"]') : null;
      if (!btn) return;
      var row = rowEl(btn);
      var id = row ? Number(row.getAttribute('data-id')) : 0;
      if (state.coins.length <= 1) return;
      state.coins = state.coins.filter(function (c) { return c.id !== id; });
      renderCoinRows();
      computeNow();
    });
  }

  function addCoinRow(prefill) {
    var coin = {
      id: nextId++,
      name: prefill && prefill.name ? prefill.name : '',
      sale: prefill && prefill.sale ? digits(prefill.sale) : '',
      acquisition: '', fees: '',
      preHolding: false, marketValue: '', unknownCost: false, unknownRatePct: '50'
    };
    state.coins.push(coin);
    renderCoinRows();
    computeNow();
    return coin;
  }

  function reset() {
    var keep = { mode: state.mode };
    state = clone(DEFAULTS);
    state.mode = keep.mode || 'simple';
    nextId = 4;
    paintInputs();
    renderCoinRows();
    renderExchange();
    computeNow();
  }

  function init() {
    state = loadState();
    state.coins.forEach(function (c) { if (c.id >= nextId) nextId = c.id + 1; });

    el.simpleSale = document.getElementById('simpleSale');
    el.simpleExpense = document.getElementById('simpleExpense');
    el.carryLoss = document.getElementById('carryLoss');
    el.simplePanel = document.getElementById('simplePanel');
    el.coinsPanel = document.getElementById('coinsPanel');
    el.coinRows = document.getElementById('coinRows');
    el.modeSimple = document.getElementById('modeSimple');
    el.modeCoins = document.getElementById('modeCoins');
    el.addCoinBtn = document.getElementById('addCoinBtn');

    el.taxAmount = document.getElementById('taxAmount');
    el.taxSub = document.getElementById('taxSub');
    el.resultBadge = document.getElementById('resultBadge');
    el.statNet = document.getElementById('statNet');
    el.statCarryUsed = document.getElementById('statCarryUsed');
    el.statTaxable = document.getElementById('statTaxable');
    el.statIncome = document.getElementById('statIncome');
    el.statLocal = document.getElementById('statLocal');
    el.statAfter = document.getElementById('statAfter');
    el.insight = document.getElementById('insight');
    el.warnList = document.getElementById('warnList');
    el.calcTable = document.getElementById('calcTable');

    el.deemedAmount = document.getElementById('deemedAmount');
    el.deemedSub = document.getElementById('deemedSub');
    el.deemedBadge = document.getElementById('deemedBadge');
    el.statDeemedActual = document.getElementById('statDeemedActual');
    el.statDeemedMarket = document.getElementById('statDeemedMarket');
    el.statDeemedApplied = document.getElementById('statDeemedApplied');
    el.statDeemedSaved = document.getElementById('statDeemedSaved');
    el.deemedInsight = document.getElementById('deemedInsight');
    el.deemedTableWrap = document.getElementById('deemedTableWrap');
    el.deemedTable = document.getElementById('deemedTable');

    el.unknownAmount = document.getElementById('unknownAmount');
    el.unknownSub = document.getElementById('unknownSub');
    el.unknownBadge = document.getElementById('unknownBadge');
    el.unknownTableWrap = document.getElementById('unknownTableWrap');
    el.unknownTable = document.getElementById('unknownTable');
    el.unknownInsight = document.getElementById('unknownInsight');

    el.exBase = document.getElementById('exBase');
    el.exRate = document.getElementById('exRate');
    el.exQty = document.getElementById('exQty');
    el.exResult = document.getElementById('exResult');
    el.exAddBtn = document.getElementById('exAddBtn');

    paintInputs();
    renderCoinRows();
    renderExchange();

    bindMoney(el.simpleSale, function (v) { state.simple.sale = v; });
    bindMoney(el.simpleExpense, function (v) { state.simple.expense = v; });
    bindMoney(el.carryLoss, function (v) { state.carryLoss = v; });

    el.modeSimple.addEventListener('click', function () { state.mode = 'simple'; paintInputs(); computeNow(); });
    el.modeCoins.addEventListener('click', function () { state.mode = 'coins'; paintInputs(); computeNow(); });
    el.addCoinBtn.addEventListener('click', function () {
      addCoinRow(null);
      var rows = el.coinRows.querySelectorAll('.coin-row');
      if (rows.length) rows[rows.length - 1].scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    initCoinsEvents();

    bindDecimal(el.exRate, function (v) { state.exchange.rate = v; });
    bindDecimal(el.exQty, function (v) { state.exchange.qty = v; });
    bindMoney(el.exBase, function (v) { state.exchange.base = v; renderExchange(); });

    el.exAddBtn.addEventListener('click', function () {
      var res = window.CoinTax.exchangeValue(state.exchange.base, state.exchange.rate, state.exchange.qty);
      if (!res.ok) {
        el.exResult.innerHTML = '값을 넣으면 교환거래 양도금액이 계산됩니다. <span class="opt">' + esc(res.error || '') + '</span>';
        return;
      }
      state.mode = 'coins';
      paintInputs();
      addCoinRow({ name: '교환 양도', sale: String(res.amount) });
      var rows = el.coinRows.querySelectorAll('.coin-row');
      if (rows.length) rows[rows.length - 1].scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    var rb = document.getElementById('resetBtn');
    if (rb) rb.addEventListener('click', reset);

    registerSw();
    computeNow();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    var v = (window.COIN_TAX_CONFIG && window.COIN_TAX_CONFIG.version) || '1.0.0';
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + v).catch(function () { /* 미지원 환경 무시 */ });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
