/*!
 * app.js — 2026 연말정산 환급액 10초 진단기 (49호)
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1 (2026-12-28): 금액 입력칸 천 단위 콤마 ─────────────
     · HTML: input[data-pk-money="int|dec"] — int는 정수만, dec는 소수점 보존
     · 화면 표시만 콤마(1,234,567) · 상태·계산에는 콤마 없는 숫자만 넘긴다
     · .value 대입(초기·예시·복원·초기화)은 자동으로 콤마 표시
     · 캐럿은 '앞의 숫자(소수점 포함) 개수' 기준으로 유지한다 */
  function pkCommaFormat(v, allowDec) {
    var s = String(v == null ? '' : v);
    if (allowDec) {
      s = s.replace(/[^0-9.]/g, '');
      var dot = s.indexOf('.');
      var head = (dot < 0 ? s : s.slice(0, dot)).replace(/^0+(?=\d)/, '');
      var frac = dot < 0 ? null : s.slice(dot + 1).replace(/\./g, '');
      if (head) head = head.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (frac != null) return (head || '0') + '.' + frac;
      return head;
    }
    var d = s.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '');
    return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  }
  function pkRawNum(v) { return String(v == null ? '' : v).replace(/,/g, ''); }
  function pkFormatInput(el) {
    var mode = el && el.getAttribute ? el.getAttribute('data-pk-money') : null;
    if (!mode) return el ? String(el.value == null ? '' : el.value) : '';
    var allowDec = mode === 'dec';
    var oldVal = String(el.value == null ? '' : el.value);
    var caret = null;
    try { if (typeof el.selectionStart === 'number' && document.activeElement === el) caret = el.selectionStart; } catch (e) { /* ignore */ }
    var sigOf = function (t) { return allowDec ? String(t).replace(/[^0-9.]/g, '').length : String(t).replace(/[^0-9]/g, '').length; };
    var sigBefore = caret == null ? null : sigOf(oldVal.slice(0, caret));
    var formatted = pkCommaFormat(oldVal, allowDec);
    if (formatted !== oldVal) {
      el.value = formatted;
      if (caret != null) {
        var pos = 0, seen = 0;
        while (pos < formatted.length && seen < sigBefore) {
          var ch = formatted.charAt(pos);
          if (allowDec ? ((ch >= '0' && ch <= '9') || ch === '.') : (ch >= '0' && ch <= '9')) seen++;
          pos++;
        }
        try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      }
    }
    return pkRawNum(formatted);
  }
  (function pkInstallCommaInputs() {
    if (typeof HTMLInputElement === 'undefined' || typeof document === 'undefined') return;
    try {
      var desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (!desc || !desc.set || !desc.get || desc.set.__pkComma) return;
      var pkSetter = function (v) {
        var mode = this.getAttribute && this.getAttribute('data-pk-money');
        if (mode) v = pkCommaFormat(v, mode === 'dec');
        desc.set.call(this, v);
      };
      pkSetter.__pkComma = true;
      Object.defineProperty(HTMLInputElement.prototype, 'value', {
        configurable: true, enumerable: desc.enumerable, get: desc.get, set: pkSetter
      });
      document.addEventListener('input', function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute('data-pk-money')) pkFormatInput(t);
      }, true);
    } catch (e) { /* 구형 브라우저는 콤마 없이 동작 */ }
  })();

  var C = window.YearEndQuickCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'yeq.state.v1';
  var THEME_KEY = 'yeq.theme';
  var TABS = ['diag', 'save'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(Math.abs(n || 0))); }
  function wonSign(n) { return (n < 0 ? '-' : '') + nf.format(Math.round(Math.abs(n || 0))); }
  function pct(v, digits) { return (v * 100).toFixed(digits == null ? 1 : digits) + '%'; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 1억 2,345만원 · 660만원 · 90.2만원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v || 0));
    var sign = (v || 0) < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man ? ' ' + nf.format(man) + '만' : '') + '원';
    }
    if (n >= 10000000) return sign + nf.format(Math.round(n / 10000)) + '만원';
    if (n >= 100000) {
      var m = (n / 10000).toFixed(1);
      if (m.slice(-2) === '.0') m = m.slice(0, -2);
      return sign + m + '만원';
    }
    return sign + nf.format(n) + '원';
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'diag',
    gross: 0,
    withheld: 0,
    dependents: 0,
    children: 0,
    creditChildren: 0,
    cardCredit: 0,
    cardCheck: 0,
    rent: 0,
    pension: 0,
    donation: 0,
    insurance: 0,
    useAutoInsurance: true,
    simPension: 0,
    simDonation: 0
  };

  var MAX = { gross: 200000000, withheld: 100000000, cardCredit: 100000000, cardCheck: 100000000, rent: 20000000, pension: 9000000, donation: 20000000, insurance: 20000000, simPension: 9000000, simDonation: 20000000 };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    Object.keys(MAX).forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = clamp(v, 0, MAX[k]);
    });
    ['dependents', 'children', 'creditChildren'].forEach(function (k) {
      var v = parseFloat(raw[k]);
      if (isFinite(v) && v >= 0) state[k] = Math.round(clamp(v, 0, 10));
    });
    /* 1.1.3 이전 저장값은 children 이 곧 '9세 이상' 수였습니다 — 세액공제 대상을 그대로 이어받습니다. */
    if (raw.creditChildren === undefined || raw.creditChildren === null) {
      state.creditChildren = state.children;
    }
    if (typeof raw.useAutoInsurance === 'boolean') state.useAutoInsurance = raw.useAutoInsurance;
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 계산 ─────────────────────────────────────────────── */
  function input() {
    return {
      gross: state.gross,
      withheld: state.withheld,
      dependents: state.dependents,
      children: state.children,
      creditChildren: state.creditChildren,
      cardCredit: state.cardCredit,
      cardCheck: state.cardCheck,
      rent: state.rent,
      pension: state.pension,
      donation: state.donation,
      insurance: state.insurance,
      useAutoInsurance: state.useAutoInsurance
    };
  }

  var result = null;

  function compute() {
    result = C.calc(input());
    return result;
  }

  /* ── 화면 ─────────────────────────────────────────────── */
  var el = {};

  function cacheEls() {
    el.gross = $('#inGross');
    el.withheld = $('#inWithheld');
    el.dependentsValue = $('#dependentsValue');
    el.childrenValue = $('#childrenValue');
    el.creditChildrenValue = $('#creditChildrenValue');
    el.cardCredit = $('#inCardCredit');
    el.cardCheck = $('#inCardCheck');
    el.rent = $('#inRent');
    el.pension = $('#inPension');
    el.donation = $('#inDonation');
    el.insurance = $('#inInsurance');
    el.autoInsurance = $('#autoInsurance');
    el.insuranceWrap = $('#insuranceWrap');
    el.qsGross = $('#qsGross');
    el.qsRefund = $('#qsRefund');
    el.qsTax = $('#qsTax');
    el.totalLabel = $('#totalLabel');
    el.totalAmount = $('#totalAmount');
    el.totalSub = $('#totalSub');
    el.verdictBadge = $('#verdictBadge');
    el.breakRows = $('#breakRows');
    el.statRate = $('#statRate');
    el.statTax = $('#statTax');
    el.statDed = $('#statDed');
    el.statCredit = $('#statCredit');
    el.insight = $('#calcInsight');
    el.savePoints = $('#savePoints');
    el.simPension = $('#inSimPension');
    el.simDonation = $('#inSimDonation');
    el.simResult = $('#simResult');
    el.simList = $('#simList');
    el.simInsight = $('#simInsight');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.welloSection = $('#welloSection');
    el.welloHeading = $('#welloHeading');
    el.welloSub = $('#welloSub');
    el.welloList = $('#welloList');
    el.welloDisclosure = $('#welloDisclosure');
    el.toast = $('#toast');
  }

  function updateBadges(r) {
    var map = [
      ['grossBadge', state.gross], ['cardCreditBadge', state.cardCredit], ['cardCheckBadge', state.cardCheck],
      ['rentBadge', state.rent], ['pensionBadge', state.pension], ['donationBadge', state.donation],
      ['simPensionBadge', state.simPension], ['simDonationBadge', state.simDonation]
    ];
    map.forEach(function (m) {
      var node = document.getElementById(m[0]);
      if (node) node.textContent = m[1] > 0 ? wonShort(m[1]) : '0원';
    });
    var hint = document.getElementById('insuranceHint');
    if (hint) hint.textContent = state.useAutoInsurance ? (r && r.insurance ? wonShort(r.insurance) + ' 자동' : '자동') : '직접 입력';
  }

  function fillInputs() {
    el.gross.value = state.gross || '';
    el.withheld.value = state.withheld || '';
    el.cardCredit.value = state.cardCredit || '';
    el.cardCheck.value = state.cardCheck || '';
    el.rent.value = state.rent || '';
    el.pension.value = state.pension || '';
    el.donation.value = state.donation || '';
    el.insurance.value = state.insurance || '';
    el.dependentsValue.textContent = state.dependents;
    el.childrenValue.textContent = state.children;
    el.creditChildrenValue.textContent = state.creditChildren;
    el.autoInsurance.checked = state.useAutoInsurance;
    el.insuranceWrap.hidden = state.useAutoInsurance;
    el.simPension.value = state.simPension || '';
    el.simDonation.value = state.simDonation || '';
  }

  function rows(items) {
    return items.map(function (it) {
      return '<div class="bd-row' + (it.strong ? ' total' : '') + '">' +
        '<span class="bd-label">' + it.label + (it.note ? '<small>' + it.note + '</small>' : '') + '</span>' +
        '<span class="bd-value">' + it.value + '</span></div>';
    }).join('');
  }

  function renderResult(r) {
    var v = C.verdict(r.refund);
    el.qsGross.textContent = state.gross > 0 ? wonShort(state.gross) : '—';
    el.qsRefund.textContent = r.hasWithheld ? wonShort(r.refund) : '—';
    el.qsRefund.className = r.hasWithheld && r.refund < 0 ? 'is-minus' : '';
    el.qsTax.textContent = state.gross > 0 ? wonShort(r.totalTax) : '—';

    if (!(state.gross > 0)) {
      el.totalLabel.textContent = '예상 환급액';
      el.totalAmount.textContent = '0';
      el.totalSub.textContent = '총급여를 넣으면 바로 진단됩니다.';
      el.verdictBadge.textContent = '입력 대기';
      el.verdictBadge.removeAttribute('data-tier');
      el.breakRows.innerHTML = rows([
        { label: '근로소득공제', value: '0원' },
        { label: '소득공제 합계', value: '0원' },
        { label: '과세표준', value: '0원' },
        { label: '산출세액', value: '0원' }
      ]);
      el.statRate.textContent = '—';
      el.statTax.textContent = '—';
      el.statDed.textContent = '—';
      el.statCredit.textContent = '—';
      el.insight.textContent = '총급여와 기납부세액만 넣어도 환급인지 추납인지 10초 안에 나옵니다.';
      renderSavePoints(r);
      renderSim(r);
      return;
    }

    if (r.hasWithheld) {
      el.totalLabel.textContent = r.refund >= 0 ? '2027년 2월 예상 환급액' : '2027년 2월 추가 납부액';
      el.totalAmount.textContent = won(r.refund);
      el.totalSub.textContent = '결정세액 ' + won(r.totalTax) + '원 · 기납부 ' + won(r.withheld) + '원';
      el.verdictBadge.textContent = v.label;
      el.verdictBadge.setAttribute('data-tier', v.key === 'big' ? '1' : v.key === 'refund' ? '2' : '3');
    } else {
      el.totalLabel.textContent = '2026년 결정세액 (예상)';
      el.totalAmount.textContent = won(r.totalTax);
      el.totalSub.textContent = '기납부세액을 넣으면 환급·추납액까지 계산합니다.';
      el.verdictBadge.textContent = '기납부 미입력';
      el.verdictBadge.removeAttribute('data-tier');
    }

    el.breakRows.innerHTML = rows([
      { label: '총급여', value: won(r.input.gross) + '원' },
      { label: '근로소득공제', note: '총급여 기준 자동', value: '-' + won(r.earned) + '원', negative: true },
      { label: '기본공제', note: '본인 + 부양가족 ' + r.input.dependents + '명', value: '-' + won(r.basic) + '원', negative: true },
      { label: '4대보험료 소득공제', note: r.input.useAutoInsurance ? '총급여로 자동 추정' : '직접 입력', value: '-' + won(r.insurance) + '원', negative: true },
      { label: '신용카드 소득공제', note: '총급여 25% 초과분 15% · 한도 ' + wonShort(r.card.limit) + (r.card.childAdd > 0 ? ' (자녀 가산 +' + wonShort(r.card.childAdd) + ')' : ''), value: '-' + won(r.card.deduction) + '원', negative: true },
      { label: '과세표준', note: '세율 ' + r.bracket.ratePercent + '% 구간', value: won(r.bracket.taxBase) + '원', strong: true },
      { label: '산출세액', value: won(r.calculatedTax) + '원', strong: true },
      { label: '근로소득세액공제', value: '-' + won(r.credits.labor) + '원', negative: true },
      { label: '자녀세액공제', note: r.input.creditChildren + '명 (9세 이상)', value: '-' + won(r.credits.child) + '원', negative: true },
      { label: '연금계좌 세액공제', note: pct(r.credits.pension.rate, 1) + ' · 납입 ' + won(r.credits.pension.used) + '원', value: '-' + won(r.credits.pension.credit) + '원', negative: true },
      { label: r.credits.standardApplied ? '표준세액공제' : '월세·기부금 세액공제', note: r.credits.standardApplied ? '특별세액공제 대신' : '월세 ' + won(r.credits.rent.credit) + '원 · 기부 ' + won(r.credits.donation.credit) + '원', value: '-' + won(r.credits.standardApplied ? r.credits.standard : r.credits.special) + '원', negative: true },
      { label: '결정세액 (소득세)', value: won(r.determined) + '원', strong: true },
      { label: '지방소득세 10%', value: won(r.localTax) + '원' },
      { label: '총 낼 세금', value: won(r.totalTax) + '원', strong: true }
    ]);

    el.statRate.textContent = pct(r.effectiveRate);
    el.statTax.textContent = wonShort(r.totalTax);
    el.statDed.textContent = wonShort(r.incomeDeduction);
    el.statCredit.textContent = wonShort(r.credits.total);

    el.insight.textContent = insightText(r);
    renderSavePoints(r);
    renderSim(r);
  }

  function insightText(r) {
    if (r.credits.total >= r.calculatedTax) {
      return '세액공제(' + wonShort(r.credits.total) + ')가 산출세액(' + wonShort(r.calculatedTax) + ')을 넘어 결정세액이 0원입니다. 이 경우 더 넣어도 환급은 늘지 않고, 13월의 월급은 원천징수한 만큼만 돌아옵니다.';
    }
    if (r.hasWithheld && r.refund > 0) {
      return '회사가 ' + wonShort(r.withheld) + '을 미리 뗐고 실제 낼 세금은 ' + wonShort(r.totalTax) + '이라 ' + wonShort(r.refund) + '을 돌려받습니다. 2월 급여명세서의 ‘소득세’ 차감액이 이 금액입니다.';
    }
    if (r.hasWithheld && r.refund < 0) {
      return '미리 뗀 세금보다 실제 세금이 ' + wonShort(-r.refund) + ' 많습니다. 2월 급여에서 추가로 차감되니 미리 준비하세요.';
    }
    if (!r.hasWithheld) {
      return '결정세액은 ' + wonShort(r.totalTax) + '입니다. 급여명세서의 소득세·지방소득세를 12개월 합해 기납부세액에 넣으면 환급액이 정확해집니다.';
    }
    return '환급도 추납도 거의 없는 상태입니다. 소득공제·세액공제를 거의 다 채운 경우입니다.';
  }

  /* ── 절세 포인트 ──────────────────────────────────────── */
  function renderSavePoints(r) {
    if (!el.savePoints) return;
    if (!(r.input.gross > 0)) {
      el.savePoints.innerHTML = '<p class="field-help">총급여를 넣으면 지금 비어 있는 공제 한도와 채웠을 때 늘어나는 환급액을 짚어 드립니다.</p>';
      return;
    }
    var items = [];
    var pensionLeft = r.credits.pension.remaining;
    if (pensionLeft > 0 && r.credits.total < r.calculatedTax) {
      var add = Math.min(pensionLeft, 3000000);
      var gain = C.withExtra(input(), { pension: r.input.pension + add });
      items.push({
        icon: '💰', title: '연금저축·IRP ' + wonShort(add) + ' 더 넣기',
        body: '한도 ' + wonShort(pensionLeft) + '이 남았습니다. ' + pct(r.credits.pension.rate, 1) + ' 세액공제로 환급이 ' + wonShort(Math.max(0, gain.totalTax <= r.totalTax ? r.totalTax - gain.totalTax : 0)) + ' 늘어납니다.',
        tag: '세액공제 ' + pct(r.credits.pension.rate, 1)
      });
    }
    if (r.credits.rent.eligible && r.credits.rent.remaining > 0 && r.input.rent > 0) {
      items.push({
        icon: '🏠', title: '월세 ' + wonShort(r.credits.rent.remaining) + ' 더 챙기기',
        body: '연 1,000만원까지 공제됩니다. 내가 낸 월세 합계가 입력값보다 많다면 계좌이체·현금영수증 내역으로 확인해 채우세요.',
        tag: '월세 ' + pct(r.credits.rent.rate, 0)
      });
    }
    if (r.input.donation < 100000) {
      items.push({
        icon: '🎁', title: '고향사랑기부 10만원 채우기',
        body: '10만원까지는 낸 금액 전액이 세액공제되고 답례품 3만원이 붙습니다. 지금 ' + wonShort(r.input.donation) + '을 넣었으니 ' + wonShort(100000 - r.input.donation) + '이 남았습니다.',
        tag: '전액 공제'
      });
    }
    if (r.card.deduction <= 0 && r.card.spend > 0) {
      items.push({
        icon: '💳', title: '카드 공제 문턱 ' + wonShort(Math.max(0, r.card.threshold - r.card.spend)) + ' 남음',
        body: '총급여의 25%(' + wonShort(r.card.threshold) + ')를 넘겨야 공제가 시작됩니다. 남은 12월에 체크카드·현금영수증으로 채우면 30% 공제가 적용됩니다.',
        tag: '문턱 미달'
      });
    }
    if (r.card.capped) {
      items.push({
        icon: '📉', title: '카드 공제 한도 초과',
        body: '총급여·자녀 수 기준 한도(' + wonShort(r.card.limit) + ')를 넘어 더 써도 공제가 늘지 않습니다. 남은 지출은 부양가족 카드로 돌리는 편이 낫습니다.',
        tag: '한도 초과'
      });
    }
    if (r.credits.standardApplied && (r.credits.rent.credit + r.credits.donation.credit) > 0) {
      items.push({
        icon: '⚖️', title: '표준세액공제 적용 중',
        body: '월세·기부금 공제(' + wonShort(r.credits.rent.credit + r.credits.donation.credit) + ')가 13만원보다 적어 표준세액공제 13만원을 적용했습니다. 공제 항목이 늘면 유리한 쪽이 바뀝니다.',
        tag: '13만원'
      });
    }
    if (!items.length) {
      items.push({ icon: '✅', title: '지금 조건에서는 공제를 거의 다 채웠습니다', body: '결정세액이 0원이거나 한도에 닿아 추가 공제 효과가 작습니다. 내년에는 연금저축·월세를 1년 내내 나눠 넣는 편이 유리합니다.', tag: '완료' });
    }
    el.savePoints.innerHTML = items.map(function (it) {
      return '<div class="save-point"><span class="sp-icon" aria-hidden="true">' + it.icon + '</span>' +
        '<div class="sp-body"><p class="sp-title">' + it.title + '</p><p class="sp-text">' + it.body + '</p></div>' +
        '<span class="sp-tag">' + it.tag + '</span></div>';
    }).join('');
  }

  /* ── 절세 시뮬레이터 ──────────────────────────────────── */
  function renderSim(r) {
    if (!el.simResult) return;
    if (!(r.input.gross > 0)) {
      el.simResult.textContent = '—';
      el.simList.innerHTML = '';
      el.simInsight.textContent = '총급여를 먼저 넣어 주세요.';
      return;
    }
    var after = C.withExtra(input(), {
      pension: clamp(r.input.pension + state.simPension, 0, C.RULES.pension.limit),
      donation: clamp(r.input.donation + state.simDonation, 0, C.RULES.donation.limit)
    });
    var beforeTax = r.totalTax;
    var afterBase = C.withExtra(input(), { pension: r.input.pension + state.simPension });
    var gain = Math.max(0, beforeTax - after.totalTax);
    el.simResult.textContent = gain > 0 ? '+' + won(gain) + '원' : '0원';

    var items = [
      { label: '지금 결정세액', value: won(r.totalTax) + '원' },
      { label: '연금 추가 납입', value: '+' + won(Math.min(state.simPension, Math.max(0, C.RULES.pension.limit - r.input.pension))) + '원' },
      { label: '고향사랑 추가 기부', value: '+' + won(state.simDonation) + '원' },
      { label: '바꾼 뒤 결정세액', value: won(after.totalTax) + '원', strong: true },
      { label: '줄어드는 세금', value: won(gain) + '원', strong: true }
    ];
    el.simList.innerHTML = rows(items);

    var pensionGain = Math.max(0, beforeTax - afterBase.totalTax);
    var donGain = Math.max(0, gain - pensionGain);
    if (gain <= 0) {
      el.simInsight.textContent = '이미 결정세액이 0원이거나 한도에 닿아 추가 납입·기부로 줄일 세금이 없습니다.';
    } else {
      el.simInsight.textContent = '연금계좌로 ' + wonShort(pensionGain) + ', 고향사랑기부로 ' + wonShort(donGain) + ' 만큼 세금이 줄어듭니다. 연금은 납입한 해의 세금을 바로 깎아 주고, 기부는 답례품까지 붙습니다.';
    }
  }

  /* ── 수익화 카드 ──────────────────────────────────────── */
  function promoItem(it, rel) {
    return '<div class="promo-item">' +
      '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🛍️') + '</span>' +
      '<div class="promo-body"><p class="promo-name">' + it.name + '</p>' +
      '<p class="promo-meta">' + (it.tag || '') + '</p></div>' +
      '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="' + rel + '">' + (it.cta || '쿠팡에서 보기') + '</a></div>';
  }

  function initPromo() {
    var c = CFG.coupang || {};
    var items = (c.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
    } else {
      el.promoSection.hidden = false;
      el.promoHeading.textContent = c.heading || '환급액 확인하고 장바구니';
      el.promoSub.textContent = c.subheading || '';
      el.promoDisclosure.textContent = c.disclosure || '';
      el.promoList.innerHTML = items.map(function (it) { return promoItem(it, 'sponsored nofollow noopener'); }).join('');
    }

    var w = CFG.wello || {};
    var wi = w.item || {};
    if (!wi.url) {
      el.welloSection.hidden = true;
    } else {
      el.welloSection.hidden = false;
      el.welloHeading.textContent = w.heading || '고향사랑기부로 10만원 돌려받기';
      el.welloSub.textContent = w.subheading || '';
      el.welloDisclosure.textContent = w.disclosure || '';
      el.welloList.innerHTML = promoItem(wi, 'sponsored nofollow noopener');
    }

    var dis = $('#footerDisclosure');
    if (dis) {
      if (items.length || wi.url) {
        dis.hidden = false;
        dis.textContent = [c.disclosure, w.disclosure].filter(Boolean).join(' ');
      }
    }
  }

  /* ── 토스트 ───────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 2400);
  }

  /* ── 복사 ─────────────────────────────────────────────── */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했습니다.'); },
        function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('결과를 복사했습니다.'); } catch (e) { toast('복사가 막혔습니다. 길게 눌러 복사해 주세요.'); }
    document.body.removeChild(ta);
  }

  function shareText() {
    var r = result;
    if (!r) return '';
    var lines = ['[2026 연말정산 10초 진단]'];
    lines.push('총급여 ' + won(r.input.gross) + '원 · 부양가족 ' + r.input.dependents + '명 · 자녀 ' + r.input.children + '명' +
      (r.input.creditChildren !== r.input.children ? ' (자녀세액공제 대상 ' + r.input.creditChildren + '명)' : ''));
    lines.push('산출세액 ' + won(r.calculatedTax) + '원 → 결정세액 ' + won(r.totalTax) + '원');
    if (r.hasWithheld) lines.push((r.refund >= 0 ? '예상 환급 ' : '추가 납부 ') + won(Math.abs(r.refund)) + '원');
    lines.push('카드공제 ' + won(r.card.deduction) + '원 · 세액공제 ' + won(r.credits.total) + '원');
    lines.push(CFG.siteUrl || 'https://ufssdf987-creator.github.io/year-end-quick/');
    return lines.join('\n');
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  function bindNumber(inputEl, key, onChange) {
    if (!inputEl) return;
    inputEl.addEventListener('input', function () {
      var v = parseFloat(pkRawNum(inputEl.value));
      state[key] = isFinite(v) ? clamp(v, 0, MAX[key] || 1e12) : 0;
      if (onChange) onChange();
      update();
    });
    inputEl.addEventListener('blur', function () {
      inputEl.value = state[key] ? Math.round(state[key]) : '';
    });
  }

  function setField(field, value, opts) {
    var map = {
      gross: ['gross', el.gross],
      withheld: ['withheld', el.withheld],
      cardCredit: ['cardCredit', el.cardCredit],
      cardCheck: ['cardCheck', el.cardCheck],
      rent: ['rent', el.rent],
      pension: ['pension', el.pension],
      donation: ['donation', el.donation],
      simPension: ['simPension', el.simPension],
      simDonation: ['simDonation', el.simDonation]
    };
    var m = map[field];
    if (!m) return;
    state[m[0]] = clamp(value, 0, MAX[m[0]] || 1e12);
    if (m[1]) m[1].value = state[m[0]] || '';
    if (opts && opts.silent) return;
    update();
  }

  function update() {
    compute();
    renderResult(result);
    updateBadges(result);
    saveState();
  }

  function initTabs() {
    var tabs = $$('.tab');
    var panels = { diag: $('#panelDiag'), save: $('#panelSave') };
    function show(id) {
      state.tab = id;
      tabs.forEach(function (t) {
        var on = t.getAttribute('data-tab') === id;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      Object.keys(panels).forEach(function (k) {
        if (!panels[k]) return;
        var on = k === id;
        panels[k].classList.toggle('is-active', on);
        panels[k].hidden = !on;
      });
      if (window.gtag) window.gtag('event', 'tab_switch', { tab: id });
      saveState();
    }
    tabs.forEach(function (t) {
      t.addEventListener('click', function () { show(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var i = TABS.indexOf(t.getAttribute('data-tab'));
        var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        show(next);
        var nt = $('.tab[data-tab="' + next + '"]');
        if (nt) nt.focus();
      });
    });
    show(TABS.indexOf(state.tab) >= 0 ? state.tab : 'diag');
  }

  function initTheme() {
    var btn = $('#themeBtn');
    var icon = $('#themeIcon');
    function apply(mode) {
      document.documentElement.setAttribute('data-theme', mode);
      if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
    }
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
    if (saved !== 'dark' && saved !== 'light') {
      saved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    apply(saved);
    if (btn) btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 무시 */ }
    });
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (!btn) return;
    var deferred = null;
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (standalone) return;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) { toast('브라우저 메뉴에서 "홈 화면에 추가"를 눌러 주세요.'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  /* ── 결과 카드(Canvas → PNG) ─────────────────────────── */
  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCard() {
    var r = result || compute();
    var refundMode = r.hasWithheld;
    var headline = refundMode ? (r.refund >= 0 ? '2027년 2월 예상 환급액' : '2027년 2월 추가 납부액')
      : '2026년 결정세액 (예상)';
    var headlineValue = refundMode ? Math.abs(r.refund) : r.totalTax;

    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext('2d');
    var FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    function f(weight, size) { ctx.font = weight + ' ' + size + 'px ' + FONT; }

    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0b1f3a');
    g.addColorStop(0.55, '#123a70');
    g.addColorStop(1, '#081426');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = '#7fb2ff';
    ctx.beginPath(); ctx.arc(950, 100, 200, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(40, 1290, 170, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    var pad = 76;
    ctx.textBaseline = 'alphabetic';

    f('700', 30);
    ctx.fillStyle = '#8fc0ff';
    ctx.fillText('2026 연말정산 10초 진단', pad, 100);
    f('600', 25);
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.fillText('총급여 ' + wonShort(r.input.gross) + ' · 부양가족 ' + r.input.dependents + '명 · 자녀 ' + r.input.children + '명' +
      (r.input.creditChildren !== r.input.children ? ' (세액공제 ' + r.input.creditChildren + '명)' : ''), pad, 146);

    var boxY = 196, boxH = 300;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,192,255,.36)';
    ctx.lineWidth = 2;
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.stroke();

    f('700', 27);
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillText(headline, pad + 40, boxY + 62);

    var amount = won(headlineValue);
    var amountSize = amount.length >= 10 ? 78 : (amount.length >= 8 ? 90 : 104);
    f('800', amountSize);
    ctx.fillStyle = !refundMode ? '#ffffff' : (r.refund >= 0 ? '#8ff0cf' : '#ffb3b3');
    ctx.fillText(amount, pad + 40, boxY + 186);
    var amountW = ctx.measureText(amount).width;
    f('700', 46);
    ctx.fillText('원', pad + 40 + amountW + 14, boxY + 186);

    f('600', 25);
    ctx.fillStyle = 'rgba(255,255,255,.64)';
    ctx.fillText(refundMode
      ? '결정세액 ' + won(r.totalTax) + '원 · 기납부 ' + won(r.withheld) + '원'
      : '기납부세액을 넣으면 환급·추납액까지 계산합니다', pad + 40, boxY + 240);

    var badge = C.verdict(r.refund).label;
    f('700', 24);
    var bw = ctx.measureText(badge).width + 52;
    var bx = W - pad - 40 - bw, by = boxY + 34;
    ctx.fillStyle = 'rgba(143,240,207,.16)';
    roundRect(ctx, bx, by, bw, 48, 24);
    ctx.fill();
    ctx.fillStyle = '#8ff0cf';
    ctx.fillText(badge, bx + 26, by + 33);

    var rows = [
      ['산출세액', won(r.calculatedTax) + '원'],
      ['세액공제 합계', '-' + won(r.credits.total) + '원'],
      ['신용카드 소득공제', '-' + won(r.card.deduction) + '원'],
      ['실효세율', pct(r.effectiveRate)]
    ];
    var y = boxY + boxH + 62;
    f('700', 23);
    ctx.fillStyle = 'rgba(255,255,255,.52)';
    ctx.fillText('내 조건의 계산 결과', pad, y);
    rows.forEach(function (row, i) {
      var ry = y + 34 + i * 104;
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      roundRect(ctx, pad, ry, W - pad * 2, 84, 18);
      ctx.fill();
      f('600', 26);
      ctx.fillStyle = 'rgba(255,255,255,.90)';
      ctx.fillText(row[0], pad + 28, ry + 52);
      f('800', 27);
      ctx.fillStyle = 'rgba(255,255,255,.94)';
      ctx.fillText(row[1], W - pad - 28 - ctx.measureText(row[1]).width, ry + 52);
    });

    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.fillText('연금저축·고향사랑기부로 더 줄일 수 있는 금액은 앱에서 확인하세요', pad + 4, H - 252);

    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(pad, H - 200, W - pad * 2, 2);
    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.74)';
    ctx.fillText('ufssdf987-creator.github.io/year-end-quick', pad, H - 148);
    f('600', 20);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.fillText('2026년 귀속 소득세법 기준 · 국세청·기획재정부', pad, H - 106);
    ctx.fillText('참고용 추정치입니다 · 이안이아빠 생활 계산기', pad, H - 68);

    return cv;
  }

  function cardFileName() {
    var d = new Date();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return '연말정산-진단-' + mm + dd + '.png';
  }

  function saveCard() {
    if (!(state.gross > 0)) { toast('총급여를 먼저 넣어 주세요.'); return; }
    var cv;
    try { cv = drawCard(); } catch (e) { toast('카드를 만들지 못했어요. 화면을 캡처해 주세요.'); return; }
    if (window.gtag) window.gtag('event', 'card_download', { app: 'year-end-quick' });
    cv.toBlob(function (blob) {
      if (!blob) { toast('저장이 안 되면 화면을 길게 눌러 캡처해 주세요.'); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = cardFileName();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('결과 카드를 저장했어요. 단톡방에 올려 보세요!');
    }, 'image/png');
  }

  function shareAction() {
    if (window.gtag) window.gtag('event', 'share_action', { app: 'year-end-quick' });
    var text = shareText();
    if (!text) { toast('총급여를 먼저 넣어 주세요.'); return; }
    if (navigator.share) {
      navigator.share({ title: '2026 연말정산 10초 진단', text: text }).catch(function () { /* 취소 */ });
      return;
    }
    copyText(text);
  }

  function initShare() {
    var b1 = $('#shareResult');
    if (b1) b1.addEventListener('click', function () {
      copyText(shareText());
      if (window.gtag) window.gtag('event', 'share_result', { app: 'year-end-quick' });
    });
    var b2 = $('#shareSim');
    if (b2) b2.addEventListener('click', function () { copyText(shareText()); });
    var save = $('#saveCard');
    if (save) save.addEventListener('click', saveCard);
    var share = $('#shareAction');
    if (share) share.addEventListener('click', shareAction);
  }

  function initChips() {
    $$('.chips button[data-field]').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-field');
        var v = parseFloat(b.getAttribute('data-value'));
        setField(f, isFinite(v) ? v : 0);
        var group = b.parentNode;
        if (group) $$('button', group).forEach(function (o) { o.classList.toggle('is-active', o === b); });
      });
    });
  }

  function initSteppers() {
    var pairs = [
      ['dependents', 'dependentsMinus', 'dependentsPlus', 0, 10],
      ['children', 'childrenMinus', 'childrenPlus', 0, 10],
      ['creditChildren', 'creditChildrenMinus', 'creditChildrenPlus', 0, function () { return state.children; }]
    ];
    pairs.forEach(function (p) {
      var key = p[0], minus = $('#' + p[1]), plus = $('#' + p[2]);
      function upper() { return typeof p[4] === 'function' ? p[4]() : p[4]; }
      function set(v) {
        state[key] = clamp(v, p[3], upper());
        $( '#' + key + 'Value').textContent = state[key];
        if (key === 'children' && state.creditChildren > state.children) {
          state.creditChildren = state.children;
          $('#creditChildrenValue').textContent = state.creditChildren;
        }
        update();
      }
      if (minus) minus.addEventListener('click', function () { set(state[key] - 1); });
      if (plus) plus.addEventListener('click', function () { set(state[key] + 1); });
    });
  }

  function initInsurance() {
    if (!el.autoInsurance) return;
    el.autoInsurance.addEventListener('change', function () {
      state.useAutoInsurance = el.autoInsurance.checked;
      el.insuranceWrap.hidden = state.useAutoInsurance;
      update();
    });
  }

  function initEstimate() {
    var b = $('#estimateWithheld');
    if (!b) return;
    b.addEventListener('click', function () {
      if (!(state.gross > 0)) { toast('총급여를 먼저 넣어 주세요.'); return; }
      var est = C.estimateWithheld(input());
      state.withheld = Math.round(est);
      el.withheld.value = state.withheld;
      update();
      toast('추정 기납부세액 ' + won(est) + '원을 넣었습니다. 급여명세서와 비교해 보세요.');
    });
  }

  function initExample() {
    var b = $('#fillExample');
    if (!b) return;
    b.addEventListener('click', function () {
      state.gross = 50000000;
      state.dependents = 1;
      state.children = 1;
      state.creditChildren = 1;
      state.cardCredit = 12000000;
      state.cardCheck = 3000000;
      state.rent = 6000000;
      state.pension = 3000000;
      state.donation = 100000;
      state.useAutoInsurance = true;
      state.simPension = 3000000;
      state.simDonation = 100000;
      state.withheld = Math.round(C.estimateWithheld(input()));
      fillInputs();
      update();
      toast('예시(총급여 5,000만원)로 채웠습니다. 내 숫자로 바꿔 보세요.');
    });
  }

  function initSim() {
    if (el.simPension) {
      el.simPension.addEventListener('input', function () {
        var v = parseFloat(pkRawNum(el.simPension.value));
        state.simPension = isFinite(v) ? clamp(v, 0, MAX.simPension) : 0;
        renderSim(result || compute());
        saveState();
      });
    }
    if (el.simDonation) {
      el.simDonation.addEventListener('input', function () {
        var v = parseFloat(pkRawNum(el.simDonation.value));
        state.simDonation = isFinite(v) ? clamp(v, 0, MAX.simDonation) : 0;
        renderSim(result || compute());
        saveState();
      });
    }
    $$('.chips button[data-sim]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-sim');
        var v = parseFloat(b.getAttribute('data-value'));
        if (key === 'pension') { state.simPension = v; if (el.simPension) el.simPension.value = v || ''; }
        if (key === 'donation') { state.simDonation = v; if (el.simDonation) el.simDonation.value = v || ''; }
        renderSim(result || compute());
      });
    });
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* 무시 */ });
      });
    }
  }

  function boot() {
    cacheEls();
    loadState();
    fillInputs();
    bindNumber(el.gross, 'gross');
    bindNumber(el.withheld, 'withheld');
    bindNumber(el.cardCredit, 'cardCredit');
    bindNumber(el.cardCheck, 'cardCheck');
    bindNumber(el.rent, 'rent');
    bindNumber(el.pension, 'pension');
    bindNumber(el.donation, 'donation');
    bindNumber(el.insurance, 'insurance');
    initSteppers();
    initChips();
    initInsurance();
    initEstimate();
    initExample();
    initSim();
    initTabs();
    initTheme();
    initInstall();
    initShare();
    initPromo();
    initServiceWorker();
    update();

    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
    var date = $('#dataDate');
    if (date) date.textContent = (C && C.RULES && C.RULES.verifiedAt) || '2026-12-07';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
