/*!
 * app.js — 기타소득세 계산기 화면 (85호 /other-income-tax/)
 * 계산은 calc.js(OtherIncomeTax)가 하고, 여기서는 저장·입력·표시·절세 안내를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 * 화면 흐름: 1단 보수적 기초 결과 → 2단 조건 선택지 → 3단 💡 해결방안 카드.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1: 금액 입력칸 천 단위 콤마 ───────────────────────────── */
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

  var CFG = window.OTHER_INCOME_TAX_CONFIG || {};
  var OC = window.OtherIncomeTax;
  if (!OC) return;

  var KEY = CFG.storageKey || 'otherIncomeTax.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'compare', 'rates', 'backup'];

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtInt(n) { return OC.fmtInt(n); }
  function fmtKrw(n) { return OC.fmtKrw(n); }
  function fmtPct(x, d) { return OC.fmtPct(x, d); }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function blankState() { return { v: 1, calc: OC.blankCalc(), savedAt: 0 }; }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = OC.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return blankState();
    } catch (e) { return blankState(); }
  }
  var state = load();
  var ui = { tab: 'calc' };
  var lastCalc = null;

  function save() {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(OC.toBackup(state))); }
    catch (e) { toast('저장 공간이 부족해 입력값을 저장하지 못했습니다'); }
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }

  function copyText(text, okMsg) {
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast(okMsg || '복사 완료 — 붙여넣기 하세요');
      } catch (e) { toast('복사가 안 되면 내용을 길게 눌러 복사하세요'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '복사 완료 — 붙여넣기 하세요'); }, legacy);
    } else legacy();
  }

  /* ── 탭 ───────────────────────────────────────────────────── */
  function setTab(tab, focus) {
    if (TABS.indexOf(tab) < 0) tab = 'calc';
    ui.tab = tab;
    TABS.forEach(function (key) {
      var btn = $('tab-' + key), panel = $('panel-' + key);
      var on = key === tab;
      if (btn) {
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', String(on));
        btn.tabIndex = on ? 0 : -1;
      }
      if (panel) panel.hidden = !on;
    });
    if (focus) { var b = $('tab-' + tab); if (b) b.focus(); }
    try { history.replaceState(null, '', '#' + tab); } catch (e) { /* file:// 등 */ }
  }
  function initTabs() {
    TABS.forEach(function (key) {
      var btn = $('tab-' + key);
      if (!btn) return;
      btn.addEventListener('click', function () { setTab(key); });
      btn.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(ui.tab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    var hash = (location.hash || '').replace('#', '');
    if (TABS.indexOf(hash) >= 0) setTab(hash);
  }

  /* ── 입력 ↔ 상태 ─────────────────────────────────────────── */
  var INPUT_IDS = ['gross', 'count', 'actualAmount', 'actualPct', 'baseIncome'];

  function paintInputs() {
    INPUT_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.value = state.calc[id] || '';
    });
    var sel = $('incomeType');
    if (sel) sel.value = state.calc.type;
  }

  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
  }
  function setHTML(id, html) {
    var el = $(id);
    if (el) el.innerHTML = html;
  }
  function paintWarn(id, list) {
    var el = $(id);
    if (!el) return;
    if (!list || !list.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = list.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('');
  }
  function paintInsight(id, html) {
    var el = $(id);
    if (!el) return;
    if (!html) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = html;
  }

  function paintChips() {
    var c = state.calc;
    var t = OC.RULES.types[OC.typeOf(c.type)];
    $$('#expenseMethodChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-exp') === c.expenseMethod)); });
    $$('#thresholdChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-th') === 'on') === !!c.thresholdOn)); });
    $$('#withheldChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-wh') === 'yes') === !!c.withheld)); });
    $$('#yearChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-year') === c.year)); });
    $$('#baseChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-base') === c.basePreset)); });
    $$('#choiceChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-choice') === c.choice)); });

    var aaf = $('actualAmountField'), apf = $('actualPctField');
    if (aaf) aaf.hidden = c.expenseMethod !== 'actual_won';
    if (apf) apf.hidden = c.expenseMethod !== 'actual_pct';

    /* 유형별 라벨·설명 동기화 */
    var sub = $('expTypeChipSub');
    if (sub) sub.textContent = t.expenseRate > 0 ? ('법정 ' + t.expenseRate + '%') : '법정 의제 없음 (0%)';
    var thSub = $('thresholdOnChipSub');
    if (thSub) thSub.textContent = t.threshold === 2000000 ? '건별 200만 원 이하 비과세' : '건별 5만 원 이하 비과세';

    var always = t.separate === 'always';
    /* 원천징수: 무조건 분리과세 유형은 고를 수 없음 */
    $$('#withheldChips .chip').forEach(function (b) { b.classList.toggle('is-disabled', always); b.setAttribute('aria-disabled', String(always)); });
    $$('#thresholdChips .chip').forEach(function (b) { b.setAttribute('aria-disabled', 'false'); });
  }

  function paintTypeInfo() {
    var c = state.calc;
    var t = OC.RULES.types[OC.typeOf(c.type)];
    var year = OC.RULES.yearInfo[OC.yearOf(c.year)];
    setText('typeLaw', '근거 조문 — ' + t.law + ' · 필요경비: ' + t.expenseLaw + ' · 과세최저한: ' + t.thresholdLaw + ' · 원천징수: ' + t.rateLaw + ' · ' + t.separateLaw);
    var expTxt = t.expenseRate > 0 ? ('법정 ' + t.expenseRate + '%(' + t.expenseLaw + ')') : ('법정 의제 없음 — 0% (' + t.expenseLaw + ')');
    var thTxt = t.threshold === 2000000 ? '건별 200만 원 이하 비과세(제84조 제2호)' : '건별 5만 원 이하 비과세·초과 시 전액 과세(제84조 제3호)';
    var rateTxt = t.highRate ? '20% (3억 원 초과분 30%) — 지방세 포함 22%·33%' : '20% (지방세 포함 22%)';
    var sepTxt = t.separate === 'always' ? '무조건 분리과세 — 종합과세 합산 불가' : '연 300만 원 이하 + 원천징수 시 선택적 분리과세';
    setText('typeFacts', '이 유형의 법정 기준 — 필요경비 ' + expTxt + ' · 과세최저한: ' + thTxt + ' · 원천징수 ' + rateTxt + ' · ' + sepTxt);
    setText('typeNote', t.note);
    setText('thresholdNote', t.threshold === 2000000
      ? '복권·슬롯머신 등 당첨금품은 건별 200만 원 이하이면 비과세, 넘으면 200만 원을 빼지 않고 기타소득금액 전액에 과세합니다(제84조 제2호).'
      : '건별 기타소득금액(지급액 − 필요경비)이 ' + fmtInt(t.threshold) + '원 이하이면 비과세, 넘으면 ' + fmtInt(t.threshold) + '원을 빼지 않고 전액에 과세합니다(제84조 제3호). ‘적용’이 법정 기준이고, ‘미적용’은 최저한 없이 과세하면 어떻게 되는지 보는 가정입니다.');
    setText('withheldNote', t.separate === 'always'
      ? '복권·슬롯머신 등 당첨금품은 지급할 때 원천징수(분리과세)로 종결되는 소득이라 원천징수 여부를 고를 수 없습니다.'
      : '‘원천징수 됨’(지급기관이 20%를 떼고 지급)이면 연 300만 원 이하일 때 분리과세(원천징수로 종결)를 고를 수 있습니다. ‘원천징수 안 됨’이면 금액과 관계없이 종합과세 합산·5월 신고 대상입니다(계약금이 위약금·배상금으로 대체된 경우는 예외).');
    setText('yearNote', OC.yearOf(c.year) === '2027'
      ? '2027년 지급분 — 원천징수대상 사업소득 2.2%(소득세 2% + 지방소득세 0.2%, 법률 제22151호, 2026-12-22 공포, 2027-01-01 지급분부터). 단 의료보건 용역·보험모집인·방문판매원·음료 계약배달 판매는 3.3% 유지. 기타소득의 20%·필요경비·과세최저한·300만 원 기준은 변동 없습니다.'
      : '2026년 지급분 — 사업소득 원천징수 3.3%(소득세 3% + 지방소득세 0.3%). 기타소득은 20%(지방세 포함 22%) 그대로입니다.');
    if ($('yearNote')) { void year; }
  }

  function calcInput() { return OC.toInput(state); }

  /* ── 1단. 결과 카드 ────────────────────────────────────────── */
  function finalMethodName(r) {
    if (r.finalMethod === 'separate') return r.type.separate === 'always' ? '무조건 분리과세로 종결' : '분리과세(22%)로 종결';
    if (r.finalMethod === 'combined') return '종합과세 합산';
    return '비과세';
  }

  function renderCalc(r) {
    var t = r.type;
    if (r.empty) {
      setText('verdictLabel', '1단 · 기초 결과 — 필요경비 0원(보수적 최대 세금) 기준');
      setText('netOut', '—');
      setText('verdictSub', '1건당 지급 총액과 연간 횟수를 입력하면 세후 실수령액이 여기에 나옵니다. 오른쪽 위 ‘예시 채우기’로 강연료 100만 원 × 5회 예시를 볼 수 있습니다.');
      ['grossOut', 'expenseOut', 'incomeOut', 'withheldOut', 'finalTaxOut', 'addOnOut'].forEach(function (id) { setText(id, '—', ''); });
      setText('grossSub', '1건 × 횟수'); setText('expenseSub', '—'); setText('incomeSub', '총수입 − 필요경비');
      setText('withheldSub', '소득세 + 지방소득세'); setText('finalTaxSub', '선택 반영'); setText('addOnSub', '추가 납부 / 환급');
      paintInsight('calcInsight', '');
      paintWarn('calcWarnings', r.errors);
      return;
    }
    var zeroBase = r.expenseMethod === 'zero';
    setText('verdictLabel', zeroBase
      ? '1단 · 보수적 기초 결과 — 필요경비 0원(최대 세금) 기준'
      : ('결과 — 필요경비: ' + r.expense.tag));
    setText('netOut', r.taxable ? fmtKrw(r.netReceipt) : fmtKrw(r.annualGross));
    setText('verdictSub', r.taxable
      ? ('연간 지급 ' + fmtKrw(r.annualGross) + ' → 기타소득금액 ' + fmtKrw(r.annualIncome) + ' → 원천징수 ' + fmtKrw(r.withheldTotal) + ' → 최종 세부담 ' + fmtKrw(r.finalTax) + ' (' + finalMethodName(r) + ') → 세후 실수령 ' + fmtKrw(r.netReceipt) + '.')
      : ('건별 기타소득금액 ' + fmtKrw(r.itemIncome) + ' ≤ 과세최저한 ' + fmtKrw(r.thresholdAmount) + ' → 비과세(세금 0원). 세후 실수령 = 지급 전액 ' + fmtKrw(r.annualGross) + '.'));
    setText('grossOut', fmtKrw(r.annualGross), '');
    setText('grossSub', fmtInt(r.gross) + '원 × ' + r.count + '회');
    setText('expenseOut', fmtKrw(r.annualExpense), '');
    setText('expenseSub', r.expense.tag + ' · 건별 ' + fmtInt(r.expensePerItem) + '원');
    setText('incomeOut', fmtKrw(r.annualIncome), 'is-brand');
    setText('incomeSub', '건별 ' + fmtInt(r.itemIncome) + '원' + (r.taxable ? '' : ' · 비과세(0원)'));
    setText('withheldOut', fmtKrw(r.withheldTotal), '');
    setText('withheldSub', '소득세 ' + fmtInt(r.incomeTax) + ' + 지방세 ' + fmtInt(r.localTax) + (r.withheld ? '' : ' · 원천징수 안 됨'));
    setText('finalTaxOut', fmtKrw(r.finalTax), r.taxable ? 'is-brand' : 'is-win');
    setText('finalTaxSub', finalMethodName(r));

    if (!r.taxable) {
      setText('addOnOut', '0원', '');
      setText('addOnSub', '비과세 — 정산 없음');
    } else if (r.finalMethod === 'combined') {
      if (r.addOn > 0) { setText('addOnOut', '+' + fmtInt(r.addOn) + '원', 'is-loss'); setText('addOnSub', '5월 추가 납부 예상'); }
      else if (r.addOn < 0) { setText('addOnOut', fmtInt(r.addOn) + '원', 'is-win'); setText('addOnSub', '5월 환급 예상'); }
      else { setText('addOnOut', '0원', ''); setText('addOnSub', '5월 정산 없음'); }
    } else {
      setText('addOnOut', '0원', '');
      setText('addOnSub', '원천징수로 종결 — 5월 정산 없음');
    }

    var ins = [];
    if (!r.taxable) {
      ins.push('과세최저한으로 <strong>비과세</strong> — 건별 기타소득금액 ' + fmtKrw(r.itemIncome) + '이 기준 ' + fmtKrw(r.thresholdAmount) + ' 이하라 세금이 0원입니다(' + r.thresholdLaw + ').');
    } else {
      ins.push('기타소득금액 ' + fmtKrw(r.annualIncome) + '에 원천징수세율을 적용해 <strong>' + fmtKrw(r.withheldTotal) + '</strong>(지급액의 ' + fmtPct(r.effectiveRatePct, 1) + ')을 뗍니다.');
      if (t.separate === 'always') {
        ins.push('복권·슬롯머신 등 당첨금품은 <strong>무조건 분리과세</strong>(제14조 제3항 제8호 라목·마목)라 종합과세에 합산할 수 없습니다.' + (r.annualIncome > OC.RULES.highRateLimit ? ' 3억 원 초과분에는 30%(지방세 포함 33%)가 적용됩니다.' : ''));
      } else if (r.canSeparate) {
        ins.push('연간 기타소득금액이 300만 원 이하이고 원천징수되어 <strong>분리과세(22%)로 종결</strong>하거나 <strong>종합과세로 합산</strong>해 환급받을 수 있습니다. 지금 선택: ' + (r.finalMethod === 'combined' ? '종합과세' : '분리과세') + '.');
      } else if (r.mustReason === 'limit') {
        ins.push('연간 기타소득금액 ' + fmtKrw(r.annualIncome) + '이 300만 원을 넘어 <strong>5월 1~31일 종합소득세 확정신고 의무</strong> 대상입니다(원천징수 ' + fmtKrw(r.withheldTotal) + '는 기납부세액으로 차감).');
      } else if (r.mustReason === 'not_withheld') {
        ins.push('원천징수되지 않은 기타소득이라 <strong>종합과세 합산</strong> 대상입니다(300만 원 이하라도 분리과세 선택 불가 · 계약금 대체 위약금 예외).');
      }
    }
    if (r.taxable && r.combined && r.finalMethod === 'separate' && r.compare && r.compare.better === 'combined') {
      ins.push('참고: 지금 기존 과세표준(' + fmtInt(r.combined.baseIncome) + '원)이면 종합과세로 합산할 때 ' + fmtKrw(r.compare.refundIfCombined) + '을 돌려받는 쪽이 유리합니다 — ‘분리 vs 종합’ 탭에서 확인하세요.');
    }
    if (r.taxable && r.combined && r.finalMethod === 'combined' && r.compare && r.compare.better === 'separate') {
      ins.push('참고: 지금 기존 과세표준(' + fmtInt(r.combined.baseIncome) + '원)에서는 종합과세(' + fmtKrw(r.combined.total) + ')보다 분리과세(' + fmtKrw(r.separateTax.total) + ')가 ' + fmtKrw(-r.compare.diff) + ' 유리합니다.');
    }
    paintInsight('calcInsight', ins.join(' '));
    paintWarn('calcWarnings', r.errors);

    /* 선택지 안내 */
    var cn;
    if (!r.taxable) cn = '비과세(세금 0원) — 분리과세·종합과세를 고를 필요가 없습니다.';
    else if (t.separate === 'always') cn = '무조건 분리과세(제14조 제3항 제8호 라목·마목) — 종합과세에 합산할 수 없습니다. 복권·슬롯머신 등 당첨금품은 이 선택지가 적용되지 않습니다.';
    else if (r.canSeparate) cn = '연간 기타소득금액 ' + fmtKrw(r.annualIncome) + ' ≤ 300만 원이고 원천징수되었습니다 → 분리과세(22% 원천징수로 종결)와 종합과세(5월 합산 신고) 중 유리한 쪽을 고르세요. 지금 선택: ' + (r.finalMethod === 'combined' ? '종합과세' : '분리과세') + ' → 최종 세부담 ' + fmtKrw(r.finalTax) + '.';
    else if (r.mustReason === 'limit') cn = '연간 기타소득금액 ' + fmtKrw(r.annualIncome) + ' > 300만 원 → 분리과세를 고를 수 없고 종합과세 합산·5월 1~31일 확정신고 의무입니다.';
    else cn = '원천징수되지 않은 기타소득 → 300만 원 이하여도 분리과세를 고를 수 없고 종합과세 합산 대상입니다(계약금이 위약금·배상금으로 대체된 경우 예외).';
    setText('choiceNote', cn);
    var canPick = r.taxable && r.canSeparate && t.separate !== 'always';
    $$('#choiceChips .chip').forEach(function (b) {
      b.classList.toggle('is-disabled', !canPick);
      b.setAttribute('aria-disabled', String(!canPick));
    });
  }

  /* ── 3단. 💡 해결방안 카드 ─────────────────────────────────── */
  function taxOfSeparate(v) { return v.taxable ? v.separateTax.total : 0; }

  function renderTips(r) {
    var list = [];
    var t = r.type;
    if (r.empty) {
      setHTML('tipList', '<li>금액을 입력하면 이 유형에 맞는 절세 방법이 여기에 나옵니다.</li>');
      setHTML('tipTable', '');
      return;
    }
    var inp = calcInput();
    var vZero = OC.calc(Object.assign({}, inp, { expenseMethod: 'zero' }));
    var vType = OC.calc(Object.assign({}, inp, { expenseMethod: 'type' }));
    var zeroTax = taxOfSeparate(vZero), typeTax = taxOfSeparate(vType), curTax = taxOfSeparate(r);

    function push(cls, html) { list.push({ cls: cls, html: html }); }

    /* ① 필요경비 법정률 */
    if (t.expenseRate > 0) {
      var save = zeroTax - typeTax;
      if (r.expenseMethod === 'type') {
        push('tip-ok', '<span class="tip-tag">적용 중</span><b>법정 필요경비 ' + t.expenseRate + '%</b>가 적용 중 — 기타소득금액 ' + fmtInt(vType.annualIncome) + '원, 세금(22% 기준) <strong>' + fmtInt(typeTax) + '원</strong>. 필요경비 0원 기준(' + fmtInt(zeroTax) + '원)보다 <strong>' + fmtInt(save) + '원</strong> 줄었습니다. ' +
          '<span class="tip-num">실행:</span> 지급기관에 원천징수영수증(기타소득)을 받아 두고, 5월 신고 때 필요경비 ' + t.expenseRate + '%(' + t.expenseLaw + ') 적용을 확인하세요.' +
          (vType.taxable && vType.annualIncome <= OC.RULES.separateLimit ? ' 적용 후 연간 기타소득금액이 300만 원 이하가 되어 분리과세 선택도 가능해집니다.' : ''));
      } else {
        push('', '<span class="tip-tag">필요경비</span><b>법정 필요경비 ' + t.expenseRate + '%</b>(' + t.expenseLaw + ')를 적용하면 기타소득금액 ' + fmtInt(vZero.annualIncome) + ' → ' + fmtInt(vType.annualIncome) + '원, 세금 ' + fmtInt(zeroTax) + ' → ' + fmtInt(typeTax) + '원으로 <strong>' + fmtInt(save) + '원 절약</strong>됩니다.' +
          (vType.taxable !== vZero.taxable && !vType.taxable ? ' 건별 기타소득금액이 ' + fmtInt(vType.itemIncome) + '원 ≤ ' + fmtInt(vType.thresholdAmount) + '원이라 <strong>비과세(0원)</strong>가 됩니다.' : '') +
          ' <button type="button" class="btn btn-secondary btn-sm tip-apply" data-apply="type">법정 ' + t.expenseRate + '% 적용해 보기</button>');
      }
      /* ② 실제 경비 초과분 */
      var curActual = r.expenseMethod === 'actual_won' ? r.expensePerItem : (r.expenseMethod === 'actual_pct' ? r.expensePerItem : null);
      push('', '<span class="tip-tag">실제 경비</span>실제로 쓴 경비(교통비·자료비·외주비 등)가 법정 ' + t.expenseRate + '%보다 크면 <strong>영수증으로 초과분도 필요경비</strong>로 인정됩니다(' + t.expenseLaw + ' 단서). ' +
        (curActual !== null ? ('지금 입력한 실제 경비 ' + fmtInt(curActual) + '원 — 법정 ' + t.expenseRate + '%(' + fmtInt(vType.expensePerItem) + '원)보다 ' + (curActual > vType.expensePerItem ? '크므로 초과분 ' + fmtInt(curActual - vType.expensePerItem) + '원을 더 인정받을 수 있습니다.' : '작으므로 실제 경비 대신 법정률을 쓰는 것이 유리합니다.')) : '‘실제 경비(원)’에 영수증 합계를 넣으면 법정률과 비교해 더 유리한 쪽을 고를 수 있습니다.'));
    } else {
      push('', '<span class="tip-tag">필요경비</span>이 유형(' + esc(t.short) + ')은 <strong>법정 필요경비 의제가 없습니다</strong>(' + t.expenseLaw + '). 본인이 실제로 낸 비용만 필요경비 — ' +
        (t.key === 'slot' ? '슬롯머신 등은 <b>당첨 당시 기기에 투입한 금액</b>이 필요경비입니다(제37조 제1항 제2호). ' : (t.key === 'prize' ? '응모비·참가비처럼 직접 부담한 금액을 모으세요. ' : '')) +
        '‘실제 경비(원)’을 선택해 영수증 금액을 넣으면 세금이 줄어듭니다.' +
        (r.expenseMethod !== 'actual_won' && r.annualExpense === 0 ? ' <button type="button" class="btn btn-secondary btn-sm tip-apply" data-apply="actual_won">실제 경비 입력으로 바꾸기</button>' : ''));
    }

    /* ③ 과세최저한 */
    if (!r.taxable && r.thresholdOn) {
      push('tip-ok', '<span class="tip-tag">비과세</span>건별 기타소득금액 ' + fmtInt(r.itemIncome) + '원 ≤ 과세최저한 ' + fmtInt(r.thresholdAmount) + '원 → <strong>세금 0원</strong>. 지급기관이 원천징수하지 않았는지 원천징수영수증으로 확인하세요.');
    } else if (r.taxable) {
      push('', '<span class="tip-tag">과세최저한</span>건별 기타소득금액 ' + fmtInt(r.itemIncome) + '원 > ' + fmtInt(r.thresholdAmount) + '원이라 <strong>전액 과세</strong>입니다(' + fmtInt(r.thresholdAmount) + '원을 빼지 않음 · ' + r.thresholdLaw + '). 건별로 나눠 받거나 금액을 조정해도 과세 여부는 건별 소득금액 기준입니다.');
    }

    /* ④ 300만 원 분리과세 */
    if (r.taxable && t.separate !== 'always') {
      if (r.annualIncome <= OC.RULES.separateLimit) {
        if (r.withheld) {
          push('tip-ok', '<span class="tip-tag">300만 원 이하</span>연간 기타소득금액 ' + fmtInt(r.annualIncome) + '원 ≤ 300만 원 + 원천징수 → <strong>분리과세(22% 원천징수로 종결)</strong>로 5월 신고 없이 끝내거나, <strong>종합과세로 합산해 환급</strong>받을 수 있습니다(제14조 제3항 제8호 가목).');
        } else {
          push('tip-warn', '<span class="tip-tag">원천징수 없음</span>연간 기타소득금액 ' + fmtInt(r.annualIncome) + '원 ≤ 300만 원이지만 원천징수되지 않아 <strong>분리과세를 고를 수 없고</strong> 5월 종합소득세 합산 신고 대상입니다.');
        }
      } else {
        var extra = '';
        if (t.expenseRate > 0 && vType.taxable && vType.annualIncome <= OC.RULES.separateLimit) {
          extra = ' <b>법정 필요경비 ' + t.expenseRate + '%를 적용하면 ' + fmtInt(vType.annualIncome) + '원으로 300만 원 이하가 되어</b> 분리과세를 고를 수 있게 됩니다. <button type="button" class="btn btn-secondary btn-sm tip-apply" data-apply="type">법정 ' + t.expenseRate + '% 적용해 보기</button>';
        }
        push('', '<span class="tip-tag">300만 원 초과</span>연간 기타소득금액 ' + fmtInt(r.annualIncome) + '원 > 300만 원 → <strong>5월 1~31일 종합소득세 확정신고 의무</strong>(원천징수 ' + fmtInt(r.withheldTotal) + '원은 기납부세액으로 차감).' + extra);
      }
    }
    if (t.separate === 'always' && r.taxable) {
      push('', '<span class="tip-tag">무조건 분리과세</span>복권·슬롯머신 등 당첨금품은 금액과 관계없이 무조건 분리과세(제14조 제3항 제8호 라목·마목)라 300만 원 기준이나 종합과세 환급을 고를 수 없습니다.' +
        (r.annualIncome > OC.RULES.highRateLimit ? ' 3억 원 초과분 ' + fmtInt(r.annualIncome - OC.RULES.highRateLimit) + '원에는 30%(지방세 포함 33%)가 적용됩니다.' : ' 3억 원까지는 20%(지방세 포함 22%)입니다.'));
    }

    /* ⑤ 종합과세 환급·분리과세 비교 */
    if (r.taxable && r.combined && r.compare) {
      var c = r.combined, cmp = r.compare;
      if (cmp.better === 'combined') {
        push('', '<span class="tip-tag">5월 환급</span>기존 과세표준 ' + fmtInt(c.baseIncome) + '원(한계세율 ' + c.marginalPct + '%) → 종합과세 세부담 <strong>' + fmtInt(c.total) + '원</strong> vs 분리과세 ' + fmtInt(r.separateTax.total) + '원 → <strong>종합과세가 ' + fmtInt(cmp.diff) + '원 유리</strong>(환급 예정). ' +
          '<span class="tip-num">실행:</span> 5월 1~31일 홈택스 종합소득세 신고에서 이 기타소득을 합산해 신고하면 원천징수 기납부액을 빼고 차액을 돌려받습니다.' +
          (r.finalMethod !== 'combined' ? ' <button type="button" class="btn btn-secondary btn-sm tip-apply" data-apply="combined">종합과세로 보기</button>' : ''));
      } else if (cmp.better === 'separate') {
        push('tip-ok', '<span class="tip-tag">분리과세 유리</span>기존 과세표준 ' + fmtInt(c.baseIncome) + '원(한계세율 ' + c.marginalPct + '%, 지방세 포함) → 종합과세 세부담 ' + fmtInt(c.total) + '원 vs 분리과세 ' + fmtInt(r.separateTax.total) + '원 → <strong>분리과세(22%)가 ' + fmtInt(-cmp.diff) + '원 유리</strong>. ' +
          '<span class="tip-num">실행:</span> 300만 원 이하라 분리과세로 두면 원천징수(22%)로 종결되고 5월에 신고할 필요가 없습니다. 종합소득세 신고를 한다면 이 기타소득은 합산하지 말고 분리과세로 남기세요.' +
          (r.finalMethod === 'combined' ? ' <button type="button" class="btn btn-secondary btn-sm tip-apply" data-apply="separate">분리과세로 보기</button>' : ''));
      } else {
        push('', '<span class="tip-tag">같은 세부담</span>종합과세(' + fmtInt(c.total) + '원)와 분리과세(' + fmtInt(r.separateTax.total) + '원)의 세부담이 같습니다.');
      }
    }

    setHTML('tipList', list.map(function (it) {
      return '<li class="' + (it.cls || '') + '">' + it.html + '</li>';
    }).join(''));

    /* 절세 비교표 */
    var rowsDef = [{ key: 'zero', label: '0원 (기본)', v: vZero }];
    if (t.expenseRate > 0) rowsDef.push({ key: 'type', label: '법정 ' + t.expenseRate + '%', v: vType });
    if (r.expenseMethod === 'actual_won' || r.expenseMethod === 'actual_pct') rowsDef.push({ key: r.expenseMethod, label: '실제 경비 (입력)', v: r });
    var rows = rowsDef.map(function (d) {
      var v = d.v;
      var tax = taxOfSeparate(v);
      var cur = r.expenseMethod === d.key;
      var sav = cur ? 0 : zeroTax - tax;
      return '<tr class="' + (cur ? 'is-current' : '') + '"><th scope="row">' + esc(d.label) + (cur ? ' <span class="tip-cur">현재</span>' : '') + '</th><td>' + fmtInt(v.annualIncome) + '원</td><td>' + fmtInt(tax) + '원</td><td class="' + (sav > 0 ? 'is-win' : '') + '">' + (cur ? '—' : (sav > 0 ? '−' + fmtInt(sav) + '원' : (sav < 0 ? '+' + fmtInt(-sav) + '원' : '0원'))) + '</td></tr>';
    }).join('');
    setHTML('tipTable', '<table class="tip-table"><caption class="sr-only">필요경비 방식별 세금 비교</caption><thead><tr><th scope="col">필요경비 방식</th><th scope="col">연간 기타소득금액</th><th scope="col">세금(22% 기준)</th><th scope="col">0원 대비</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (t.expenseRate === 0 ? '<p class="fine">이 유형은 법정 필요경비 의제(60%·80%)가 적용되지 않습니다 — ‘실제 경비(원)’만 비교됩니다.</p>' : '<p class="fine">세금(22% 기준) = 연간 기타소득금액 × 20% 소득세 + 그 10% 지방소득세. 다른 소득과 합산할지(종합과세)는 ‘분리 vs 종합’ 탭에서 비교합니다.</p>'));
  }

  /* ── 2. 분리 vs 종합 탭 ─────────────────────────────────────── */
  function renderCompare(r) {
    if (!r.ok || !r.taxable) {
      setText('compareHead', r.ok ? '비과세 — 비교 없음' : '—');
      setText('compareSub', r.ok ? ('건별 기타소득금액 ' + fmtKrw(r.itemIncome) + '이 과세최저한 ' + fmtKrw(r.thresholdAmount) + ' 이하라 분리과세·종합과세를 비교할 세금이 없습니다.') : '금액을 입력하면 두 방법의 세금을 나란히 비교합니다.');
      setText('cmpSep', '—', ''); setText('cmpComb', '—', ''); setText('cmpDiff', '—', '');
      setHTML('compareTable', '');
      paintInsight('compareInsight', '');
    } else if (r.type.separate === 'always') {
      setText('compareHead', '무조건 분리과세 — 종합과세 합산 불가');
      setText('compareSub', '복권 당첨금(제14조 제3항 제8호 라목)과 슬롯머신 등 당첨금품(같은 호 마목·시행령 제21조 제3호)은 금액과 관계없이 무조건 분리과세입니다. 3억 원까지 20%, 3억 원 초과분 30%(지방세 포함 22%·33%).');
      setText('cmpSep', fmtKrw(r.separateTax.total), 'is-brand');
      setText('cmpComb', '해당 없음', '');
      setText('cmpDiff', '—', '');
      var rowsA = [
        ['연간 기타소득금액', fmtKrw(r.annualIncome), '—'],
        ['소득세 (20% / 3억 초과분 30%)', fmtKrw(r.incomeTax), '—'],
        ['지방소득세 (소득세의 10%)', fmtKrw(r.localTax), '—'],
        ['합계 (무조건 분리과세)', '<b>' + fmtKrw(r.separateTax.total) + '</b>', '—'],
        ['종합과세 합산', '불가 (제14조 제3항 제8호 라·마목)', '—']
      ];
      setHTML('compareTable', '<table class="data-table data-table--left data-table--cmp3"><caption class="sr-only">무조건 분리과세 내역</caption><thead><tr><th scope="col">항목</th><th scope="col">금액</th><th scope="col">비고</th></tr></thead><tbody>' +
        rowsA.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td><td>' + x[2] + '</td></tr>'; }).join('') + '</tbody></table>');
      paintInsight('compareInsight', '무조건 분리과세 소득은 5월 종합소득세 신고에서 다른 소득과 합산하거나 환급을 받을 수 없습니다.' + (r.annualIncome > OC.RULES.highRateLimit ? ' 3억 원 초과분 ' + fmtKrw(r.annualIncome - OC.RULES.highRateLimit) + '에는 30%가 붙어 총부담이 ' + fmtKrw(r.separateTax.total) + '입니다.' : ''));
    } else {
      var sep = r.separateTax, c = r.combined, cmp = r.compare;
      var d = cmp.diff; /* 분리 − 종합. +면 종합 유리 */
      if (cmp.better === 'combined') setText('compareHead', '종합과세가 ' + fmtInt(d) + '원 유리 — 5월 환급 예상', 'is-win');
      else if (cmp.better === 'separate') setText('compareHead', '분리과세가 ' + fmtInt(-d) + '원 유리 — 원천징수로 종결', 'is-brand');
      else setText('compareHead', '두 방법의 세부담이 같습니다', '');
      setText('compareSub', '분리과세(22% 원천징수로 종결) ' + fmtKrw(sep.total) + ' vs 종합과세(기존 과세표준 ' + fmtInt(c.baseIncome) + '원에 합산) ' + fmtKrw(c.total) + ' — ' +
        (r.canSeparate ? '300만 원 이하·원천징수 조건을 충족해 둘 중 고를 수 있습니다.' : (r.mustReason === 'limit' ? '연간 기타소득금액이 300만 원을 넘어 종합과세 합산이 의무입니다.' : '원천징수되지 않아 종합과세 합산이 의무입니다.')));
      setText('cmpSep', fmtKrw(sep.total), '');
      setText('cmpComb', fmtKrw(c.total), '');
      setText('cmpDiff', (d > 0 ? '+' : '') + fmtInt(d) + '원', d > 0 ? 'is-win' : (d < 0 ? 'is-loss' : ''));

      var rows = [
        ['과세표준 / 기준', '연간 기타소득금액 ' + fmtKrw(r.annualIncome), '기존 ' + fmtInt(c.baseIncome) + ' + ' + fmtInt(r.annualIncome) + ' = ' + fmtInt(c.taxBase) + '원'],
        ['적용 세율', '20% + 지방소득세 2% = 22%', c.bracketLabel + ' ' + c.bracketRatePct + '% (지방세 포함 ' + c.marginalPct + '%)'],
        ['소득세 (국세)', fmtKrw(sep.incomeTax), fmtKrw(c.increase)],
        ['지방소득세', fmtKrw(sep.localTax), fmtKrw(c.localTax)],
        ['합계', '<b>' + fmtKrw(sep.total) + '</b>', '<b>' + fmtKrw(c.total) + '</b>'],
        ['기납부 원천징수', fmtKrw(r.withheldTotal), fmtKrw(r.withheldTotal)],
        ['5월 정산', '0원 (원천징수로 종결)', r.addOn > 0 ? ('+' + fmtKrw(r.addOn) + ' 추가 납부') : (r.addOn < 0 ? (fmtKrw(r.addOn) + ' 환급') : '0원')],
        ['선택 가능 조건', '기타소득금액 300만 원 이하 + 원천징수 (제14조 제3항 제8호 가목)', '언제나 가능 · 5월 1~31일 확정신고(제70조)']
      ];
      setHTML('compareTable', '<table class="data-table data-table--left data-table--cmp3"><caption class="sr-only">분리과세와 종합과세 비교</caption><thead><tr><th scope="col">항목</th><th scope="col">분리과세 (22%)</th><th scope="col">종합과세 (합산)</th></tr></thead><tbody>' +
        rows.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td><td>' + x[2] + '</td></tr>'; }).join('') + '</tbody></table>');

      var ins;
      if (cmp.better === 'combined') {
        ins = '기존 과세표준 ' + fmtKrw(c.baseIncome) + ' 구간(' + c.bracketLabel + ', ' + c.bracketRatePct + '%)에 기타소득금액 ' + fmtKrw(r.annualIncome) + '이 얹혀 한계세율이 지방세 포함 ' + c.marginalPct + '%로 22%보다 낮습니다. 그래서 종합과세(' + fmtKrw(c.total) + ')가 원천징수 ' + fmtKrw(sep.total) + '보다 ' + fmtKrw(d) + ' 가볍습니다 → 5월에 합산 신고하면 환급.';
      } else if (cmp.better === 'separate') {
        ins = '기존 과세표준 ' + fmtKrw(c.baseIncome) + ' 구간(' + c.bracketLabel + ')이 이미 22% 이상 구간이라 기타소득을 합산하면 세부담이 ' + fmtKrw(c.total) + '로 늘어납니다. 분리과세(22%) ' + fmtKrw(sep.total) + '로 두는 것이 ' + fmtKrw(-d) + ' 유리합니다.';
      } else {
        ins = '기존 과세표준의 한계세율이 지방세 포함 22%와 같아 두 방법의 세부담이 같습니다.';
      }
      if (!r.canSeparate) ins += (r.mustReason === 'limit' ? ' 다만 기타소득금액이 300만 원을 넘어 분리과세를 고를 수 없고 종합과세가 의무입니다.' : ' 다만 원천징수되지 않아 분리과세를 고를 수 없고 종합과세가 의무입니다.');
      paintInsight('compareInsight', ins);
    }

    /* 구간별 유불리 */
    if (r.ok && r.taxable && r.type.separate !== 'always') {
      var ex = OC.bracketExamples(r.annualIncome);
      var brows = ex.map(function (e) {
        var cls = e.diff > 0 ? 'is-win' : (e.diff < 0 ? 'is-loss' : '');
        var verdict = e.diff > 0 ? ('종합 ' + fmtInt(e.diff) + '원 유리') : (e.diff < 0 ? ('분리 ' + fmtInt(-e.diff) + '원 유리') : '동일');
        return '<tr><td>' + (e.base === 0 ? '없음 (0원)' : fmtInt(e.base) + '원') + '</td><td>' + fmtInt(e.taxBase) + '원</td><td>' + e.bracketRatePct + '% (' + e.marginalPct + '%)</td><td>' + fmtInt(e.combinedTotal) + '원</td><td>' + fmtInt(e.separateTotal) + '원</td><td class="' + cls + '"><b>' + verdict + '</b></td></tr>';
      }).join('');
      setHTML('bracketCompareTable', '<table class="data-table data-table--cmp"><caption class="sr-only">기존 과세표준 구간별 유불리</caption><thead><tr><th scope="col">기존 과세표준</th><th scope="col">합산 과세표준</th><th scope="col">구간 세율(지방세 포함)</th><th scope="col">종합과세</th><th scope="col">분리과세</th><th scope="col">유불리</th></tr></thead><tbody>' + brows + '</tbody></table>');
      setText('bracketCmpSub', '현재 연간 기타소득금액 ' + fmtKrw(r.annualIncome) + ' 기준 — 기존 과세표준이 다를 때 종합과세(합산)와 분리과세(22%) 중 어느 쪽이 유리한지 비교합니다.');
    } else {
      setHTML('bracketCompareTable', '');
      setText('bracketCmpSub', '과세 대상 기타소득금액을 입력하면 기존 과세표준 구간별 유불리를 비교합니다.');
    }
  }

  /* ── 3. 세율·기준 탭 ─────────────────────────────────────────── */
  function renderRates(r) {
    /* 유형별 기준표 */
    var trows = OC.RULES.typeOrder.map(function (k) {
      var t = OC.RULES.types[k];
      var exp = t.expenseRate > 0 ? (t.expenseRate + '%') : '없음 (0%)';
      var th = t.threshold === 2000000 ? '건별 200만 원 이하' : '건별 5만 원 이하';
      var wh = t.highRate ? '20% · 3억 초과분 30%' : '20% (지방세 포함 22%)';
      var sep = t.separate === 'always' ? '무조건 분리과세' : '선택적 (300만 원 이하)';
      return '<tr><td><b>' + esc(t.short) + '</b><span class="cell-sub">' + esc(t.law) + '</span></td><td>' + exp + '</td><td>' + th + '</td><td>' + wh + '<span class="cell-sub">' + sep + '</span></td></tr>';
    }).join('');
    setHTML('typeTable', '<table class="data-table data-table--types"><caption class="sr-only">기타소득 유형별 법정 기준</caption><thead><tr><th scope="col">유형 · 근거 조문</th><th scope="col">필요경비</th><th scope="col">과세최저한</th><th scope="col">원천징수 · 분리과세</th></tr></thead><tbody>' + trows + '</tbody></table>');

    /* 기본세율 8구간 */
    var brows = OC.RULES.brackets.map(function (b) {
      return '<tr><td>' + esc(b.label) + '</td><td><b>' + esc(b.rateText) + '</b></td><td>' + fmtInt(b.progressive) + '원</td></tr>';
    }).join('');
    setHTML('bracketTable', '<table class="data-table"><caption class="sr-only">종합소득세 기본세율 8구간</caption><thead><tr><th scope="col">과세표준</th><th scope="col">세율</th><th scope="col">누진공제액</th></tr></thead><tbody>' + brows + '</tbody></table>');

    /* 금액별 원천징수 예시 */
    var exs = OC.amountExamples();
    var erows = exs.map(function (e) {
      return '<tr><td>' + fmtInt(e.gross) + '원</td><td>' + fmtInt(e.expense) + '원</td><td>' + fmtInt(e.income) + '원</td><td>' + (e.taxable ? '과세' : '<b class="is-win">비과세</b>') + '</td><td><b>' + fmtInt(e.tax.total) + '원</b>' + (e.taxable ? '<span class="cell-sub">소득세 ' + fmtInt(e.tax.incomeTax) + ' + 지방세 ' + fmtInt(e.tax.localTax) + '</span>' : '') + '</td></tr>';
    }).join('');
    setHTML('exampleTable', '<table class="data-table data-table--cmp"><caption class="sr-only">금액별 원천징수 예시</caption><thead><tr><th scope="col">지급액</th><th scope="col">필요경비 60%</th><th scope="col">기타소득금액</th><th scope="col">과세 여부</th><th scope="col">원천징수 (22%)</th></tr></thead><tbody>' + erows + '</tbody></table>');

    /* 기타소득 vs 사업소득 */
    var yk = OC.yearOf(state.calc.year);
    var yi = OC.RULES.yearInfo[yk];
    var bizRate = yk === '2027' ? '2.2% (소득세 2% + 지방세 0.2%) — 의료보건·보험모집·방문판매·음료 계약배달은 3.3% 유지' : '3.3% (소득세 3% + 지방세 0.3%)';
    var vsRows = [
      ['성격', '일시적·우발적 (고용관계 없는 강연·자문, 원고료, 상금·경품·위약금 등)', '계속·반복적 사업 활동 (전업 프리랜서, 정기 출강 등)'],
      ['필요경비', '법정 60%·80% 또는 실제 경비 (제87조)', '장부(실제 경비) 또는 단순·기준경비율'],
      ['원천징수', '기타소득금액의 20% (필요경비 60%면 지급액의 8.8%)', bizRate],
      ['종합과세', '기타소득금액 연 300만 원 이하 + 원천징수 시 분리과세 선택', '금액과 관계없이 전액 종합과세'],
      ['결손 통산', '다른 종합소득과 통산 불가', '다른 종합소득과 통산 가능'],
      ['부가가치세', '일시적 용역 — 과세 문제 없음', '인적용역은 대부분 면세, 요건에 따라 사업자등록·신고']
    ];
    setHTML('vsTable', '<table class="data-table data-table--left data-table--cmp3"><caption class="sr-only">기타소득과 사업소득 비교</caption><thead><tr><th scope="col">구분</th><th scope="col">기타소득 (일시적)</th><th scope="col">사업소득 (계속·반복)</th></tr></thead><tbody>' +
      vsRows.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + x[1] + '</td><td>' + x[2] + '</td></tr>'; }).join('') + '</tbody></table>');
    setText('vsNote', '기준 연도 ' + yk + '년 — ' + yi.bizNote + '. 기타소득의 20% 세율과 8.8%는 2026·2027년 모두 같습니다(법률 제22151호는 사업소득 원천징수세율만 변경).');
    void r;
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || OC.calc(calcInput());
    if (!r.ok) return '1건당 지급 총액을 입력하면 요약이 여기에 표시됩니다.';
    var lines = [];
    lines.push('🧾 기타소득세 계산 (' + (CFG.verifiedAt || '2026-12-29') + ' 기준)');
    lines.push('· 유형: ' + r.type.short + ' — ' + r.type.law);
    lines.push('· ' + fmtInt(r.gross) + '원 × ' + r.count + '회 = 연 ' + fmtKrw(r.annualGross));
    lines.push('· 필요경비(' + r.expense.tag + ') ' + fmtKrw(r.annualExpense) + ' → 기타소득금액 ' + fmtKrw(r.annualIncome));
    if (!r.taxable) lines.push('· 과세최저한(' + fmtKrw(r.thresholdAmount) + ' 이하) → 비과세, 세금 0원');
    else {
      lines.push('· 원천징수 ' + fmtKrw(r.withheldTotal) + ' (소득세 ' + fmtInt(r.incomeTax) + ' + 지방세 ' + fmtInt(r.localTax) + ')');
      lines.push('· 최종 세부담 ' + fmtKrw(r.finalTax) + ' — ' + finalMethodName(r) + (r.addOn !== 0 ? (' · 5월 정산 ' + (r.addOn > 0 ? '+' : '') + fmtKrw(r.addOn)) : ''));
      if (r.combined) lines.push('· 분리과세 ' + fmtKrw(r.separateTax.total) + ' vs 종합과세 ' + fmtKrw(r.combined.total) + ' (기존 과세표준 ' + fmtInt(r.combined.baseIncome) + '원)');
    }
    lines.push('· 세후 실수령 ' + fmtKrw(r.netReceipt));
    lines.push('https://ufssdf987-creator.github.io/other-income-tax/');
    return lines.join('\n');
  }

  function renderBackup(r) {
    if (r.ok) {
      setText('shareAmount', fmtKrw(r.taxable ? r.netReceipt : r.annualGross));
      setText('shareSub', r.type.short + ' · ' + fmtInt(r.gross) + '원 × ' + r.count + '회 · 기타소득금액 ' + fmtKrw(r.annualIncome));
      setText('shareTotal', fmtKrw(r.withheldTotal), 'is-brand');
      setText('shareDays', '소득세 ' + fmtInt(r.incomeTax) + ' + 지방세 ' + fmtInt(r.localTax));
      setText('shareMonth', fmtKrw(r.finalTax), '');
      if (!r.taxable) { setText('shareRoom', '비과세', ''); setText('shareRoomSub', '과세최저한 이하'); }
      else if (r.annualIncome <= OC.RULES.separateLimit) { setText('shareRoom', fmtInt(r.limitRoom) + '원 여유', ''); setText('shareRoomSub', '분리과세 선택 가능 범위'); }
      else { setText('shareRoom', fmtInt(r.limitOver) + '원 초과', ''); setText('shareRoomSub', '300만 원 초과 — 종합과세 의무'); }
    } else {
      setText('shareAmount', '—'); setText('shareSub', '금액을 입력하면 요약이 여기에 나옵니다.');
      setText('shareTotal', '—', 'is-brand'); setText('shareDays', '소득세 + 지방소득세');
      setText('shareMonth', '—', ''); setText('shareRoom', '—', ''); setText('shareRoomSub', '분리과세 선택 가능 범위');
    }
    setText('shareText', buildShareText());
    setText('backupSaved', state.savedAt ? fmtDateTime(state.savedAt) : '—');
  }

  function downloadFile(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast(name + ' 저장했습니다');
    } catch (e) { toast('파일을 만들지 못했습니다'); }
  }
  function exportJSON() {
    var dt = new Date();
    var stamp = dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate());
    downloadFile('other-income-tax-backup-' + stamp + '.json', JSON.stringify(OC.toBackup(state), null, 2), 'application/json');
  }

  function renderAll() {
    paintTypeInfo();
    var r = OC.calc(calcInput());
    lastCalc = r;
    paintChips();
    renderCalc(r);
    renderTips(r);
    renderCompare(r);
    renderRates(r);
    renderBackup(r);
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || 0;
    paintInputs();
    paintChips();
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = OC.parseBackup(String(reader.result || ''));
      if (!res.ok) { toast(res.error || '불러오지 못했습니다'); return; }
      applyState(res.data);
      save();
      renderAll();
      toast('불러왔습니다 — 입력값을 채웠어요');
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file, 'utf-8');
  }

  function fillSample() {
    applyState(OC.sampleState());
    save();
    renderAll();
    toast('예시: 강연·자문·원고료 1,000,000원 × 5회 · 기존 과세표준 3,000만 원');
  }

  function clearAll() {
    if (!window.confirm('저장된 입력값을 모두 지울까요? 이 기기에만 저장된 값이 사라집니다.')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    applyState(blankState());
    state.savedAt = 0;
    renderAll();
    toast('전체 초기화했습니다');
  }

  function shareSummary() {
    var text = buildShareText();
    if (navigator.share) {
      navigator.share({ title: document.title, text: text, url: location.href }).catch(function () { /* 취소 */ });
      return;
    }
    copyText(text);
  }

  /* ── 이벤트 ───────────────────────────────────────────────── */
  function applyTip(what) {
    var c = state.calc;
    if (what === 'type') c.expenseMethod = 'type';
    else if (what === 'actual_won') { c.expenseMethod = 'actual_won'; }
    else if (what === 'combined') { c.choice = 'combined'; c.thresholdOn = true; }
    else if (what === 'separate') c.choice = 'separate';
    save();
    renderAll();
    toast(what === 'type' ? '법정 필요경비를 적용했습니다' : (what === 'combined' ? '종합과세로 비교합니다' : (what === 'separate' ? '분리과세로 비교합니다' : '실제 경비 입력으로 바꿨습니다')));
  }

  function initInputs() {
    var main = $('main');
    if (!main) return;
    main.addEventListener('input', function (e) {
      var id = e.target && e.target.id;
      if (!id || INPUT_IDS.indexOf(id) < 0) return;
      state.calc[id] = pkFormatInput(e.target);
      if (id === 'baseIncome') state.calc.basePreset = 'custom';
      save();
      renderAll();
    });
    var sel = $('incomeType');
    if (sel) sel.addEventListener('change', function () {
      state.calc.type = OC.typeOf(sel.value);
      save();
      renderAll();
    });
    $$('#expenseMethodChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.expenseMethod = OC.expenseMethodOf(b.getAttribute('data-exp')); save(); renderAll(); });
    });
    $$('#thresholdChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.thresholdOn = b.getAttribute('data-th') === 'on'; save(); renderAll(); });
    });
    $$('#withheldChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = OC.RULES.types[OC.typeOf(state.calc.type)];
        if (t.separate === 'always') return;
        state.calc.withheld = b.getAttribute('data-wh') === 'yes';
        save(); renderAll();
      });
    });
    $$('#yearChips .chip').forEach(function (b) {
      b.addEventListener('click', function () { state.calc.year = OC.yearOf(b.getAttribute('data-year')); save(); renderAll(); });
    });
    $$('#baseChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-base');
        if (v === 'custom') { state.calc.basePreset = 'custom'; var el = $('baseIncome'); if (el) el.focus(); }
        else { state.calc.basePreset = v; state.calc.baseIncome = v === '0' ? '' : v; }
        save(); renderAll();
      });
    });
    $$('#choiceChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.classList.contains('is-disabled')) return;
        state.calc.choice = b.getAttribute('data-choice') === 'combined' ? 'combined' : 'separate';
        save(); renderAll();
      });
    });
    var tipList = $('tipList');
    if (tipList) tipList.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.tip-apply') : null;
      if (!btn) return;
      applyTip(btn.getAttribute('data-apply'));
    });
  }

  function initButtons() {
    var ids = {
      sampleBtnTop: fillSample, sampleBtn: fillSample,
      exportJsonBtn: exportJSON, clearAllBtn: clearAll,
      shareCopyBtn: function () { copyText(buildShareText(), '요약을 복사했습니다'); },
      shareBtn: shareSummary
    };
    Object.keys(ids).forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', ids[id]);
    });
    var imp = $('importJsonInput');
    if (imp) imp.addEventListener('change', function () {
      handleImportFile(imp.files && imp.files[0]);
      imp.value = '';
    });
  }

  function initTheme() {
    var btn = $('themeBtn'), icon = $('themeIcon');
    function paint() {
      var light = document.documentElement.getAttribute('data-theme') === 'light';
      if (icon) icon.textContent = light ? '☾' : '☀';
    }
    if (btn) {
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('pickle-theme', next); localStorage.setItem('hub-theme', next); } catch (e) { /* ignore */ }
        paint();
      });
    }
    paint();
  }

  function registerSw() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + VERSION).catch(function () { /* 미지원 환경 무시 */ });
    });
  }

  function init() {
    var av = $('appVersion');
    if (av) av.textContent = VERSION;
    initTheme();
    initTabs();
    paintInputs();
    paintChips();
    initInputs();
    initButtons();
    renderAll();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
