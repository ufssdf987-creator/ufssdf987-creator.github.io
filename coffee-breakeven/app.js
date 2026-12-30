/*!
 * app.js — 카페 vs 홈카페 본전 계산기 화면 (98호 /coffee-breakeven/)
 * 계산은 calc.js(CoffeeBreakeven)가 하고, 여기서는 저장·입력·표시·SVG를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1: 금액·숫자 입력칸 천 단위 콤마 ─────────────────────────
     · HTML: input[data-pk-money="int|dec"] — int는 정수만, dec는 소수점 보존
     · 화면 표시만 콤마(1,234.5) · 상태·계산에는 콤마 없는 숫자만 넘긴다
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

  var CFG = window.COFFEE_BREAKEVEN_CONFIG || {};
  var AP = window.CoffeeBreakeven;
  if (!AP) return;

  var KEY = CFG.storageKey || 'coffeeBreakeven.v1';
  var VERSION = CFG.version || '1.0.0';
  var RULES = AP.RULES;
  var TABS = ['calc', 'guide', 'compare', 'backup'];
  var INPUT_IDS = ['cafePrice', 'passMonthly', 'passPerCup', 'machine', 'grinder', 'extras',
    'beanPerCup', 'milkPerCup', 'cupPerCup', 'utilityPerCup', 'days', 'cupsPerDay'];
  var HELPER_IDS = ['bagPrice', 'bagAmount', 'bagDose'];
  var HOME_FIELDS = ['machine', 'grinder', 'extras', 'beanPerCup', 'milkPerCup', 'cupPerCup', 'utilityPerCup'];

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
  function fmtInt(n) { return AP.fmtInt(n); }
  function fmtKrw(n) { return AP.fmtKrw(n); }
  function fmtSigned(n) { return AP.fmtSignedKrw(n); }
  function fmtNum(v, d) { return AP.fmtNum(v, d); }
  function clamp01(lo, hi, v) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return AP.defaultState();
      var res = AP.parseBackup(raw);
      if (res.ok && res.data) {
        /* 저장된 값이 전부 비었으면(사용자가 초기화한 상태) 그대로 빈 상태 유지 */
        return res.data;
      }
      return AP.defaultState();
    } catch (e) { return AP.defaultState(); }
  }
  var state = load();
  var ui = { tab: 'calc' };
  var lastCalc = null;
  var lastHelper = null;

  function save() {
    state.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(AP.toBackup(state))); }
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
  function paintInputs() {
    INPUT_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.value = state.calc[id] || '';
    });
  }

  function paintChips() {
    var c = state.calc;
    var hp = RULES.homePresets[c.homeType];
    var isPass = c.cafeType === 'pass';

    $$('#cafeChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-cafe') === c.cafeType));
    });
    $$('#homeChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-home') === c.homeType));
    });
    $$('#basisChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-basis') === c.basis));
    });

    var cupBox = $('cupBox'), passBox = $('passBox');
    if (cupBox) cupBox.hidden = isPass;
    if (passBox) passBox.hidden = !isPass;

    var priceEl = $('cafePrice');
    if (priceEl) priceEl.placeholder = String(RULES.cafePresets.franchise.price);
    var pmEl = $('passMonthly'), ppEl = $('passPerCup');
    if (pmEl) pmEl.placeholder = String(RULES.cafePresets.pass.monthly);
    if (ppEl) ppEl.placeholder = String(RULES.cafePresets.pass.perCup);

    var ph = {
      machine: String(hp.machine), grinder: String(hp.grinder), extras: String(hp.extras),
      beanPerCup: String(hp.bean), milkPerCup: String(hp.milk), cupPerCup: String(hp.cup), utilityPerCup: String(hp.utility)
    };
    Object.keys(ph).forEach(function (id) { var el = $(id); if (el) el.placeholder = ph[id]; });

    var daysEl = $('days');
    if (daysEl) daysEl.placeholder = c.basis === 'month' ? '22' : '5';
    var monthMode = c.basis === 'month';
    var daysLabel = $('daysLabel');
    if (daysLabel) {
      daysLabel.innerHTML = monthMode
        ? '마시는 날 <span class="opt">(일/월 · 한 달에 며칠 마시나요)</span>'
        : '마시는 날 <span class="opt">(일/주 · 일주일에 며칠 마시나요)</span>';
    }
    var daysUnit = $('daysUnit');
    if (daysUnit) daysUnit.textContent = monthMode ? '일/월' : '일/주';
  }

  /* ── 결과 (큰 숫자 3개 + KPI + 안내) ──────────────────────── */
  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
  }
  function showErrors(r) { return r.errors && r.errors.length ? ' ' + r.errors.join(' ') : ''; }

  function renderSummary(r) {
    var beLabel = $('beLabel');
    var s12Label = $('save12Label');
    var s36Label = $('save36Label');

    if (beLabel) beLabel.textContent = '본전까지 (손익분기)';
    if (s12Label) s12Label.textContent = '1년 누적 절약액 (초기비 포함)';
    if (s36Label) s36Label.textContent = '3년 누적 절약액 (초기비 포함)';

    if (r.ok) {
      /* ① 본전 */
      if (r.verdict === 'fast' || r.verdict === 'mid' || r.verdict === 'slow') {
        setText('beValue', fmtNum(r.breakEvenMonths, 1) + '개월', 'triple-value' + (r.verdict === 'slow' ? ' is-loss' : ''));
        if (r.upfront <= 0) {
          setText('beSub', '초기 투자비 0원 — 첫 잔부터 카페보다 쌉니다.');
        } else {
          setText('beSub', r.breakEvenMonth + '개월차부터 누적 이득 · ' + fmtNum(r.breakEvenCups, 1) + '잔째(' + r.breakEvenCupIndex +
            '잔부터) · 초기 투자비 ' + fmtKrw(r.upfront) + ' 회수' + (r.verdict === 'slow' ? ' — 36개월 안에는 회수 전' : ''));
        }
      } else if (r.verdict === 'never') {
        setText('beValue', '본전 불가', 'triple-value is-loss');
        setText('beSub', '홈카페 1잔 변동비 ' + fmtInt(r.homeVarPerCup) + '원이 카페 실효 단가 ' + fmtInt(Math.round(r.cafePerCup)) +
          '원보다 비싸요 — 아무리 오래 써도 본전이 없습니다.');
      } else if (r.verdict === 'tie') {
        setText('beValue', '본전 없음', 'triple-value');
        setText('beSub', '카페와 홈카페 1잔 비용이 같아요(' + fmtInt(r.homeVarPerCup) + '원) — 어느 쪽도 더 싸지 않습니다.');
      }

      /* ② 1년 누적 */
      setText('save12Value', fmtSigned(r.save12), 'triple-value triple-value--money' + (r.save12 < 0 ? ' is-loss' : ' is-win'));
      setText('save12Sub', '카페 연 ' + fmtKrw(r.cafeYear) + ' vs 홈카페 연 변동비 ' + fmtKrw(r.homeVarYear) + ' + 초기비 ' + fmtKrw(r.upfront) +
        ' = ' + fmtSigned(r.save12));

      /* ③ 3년 누적 */
      setText('save36Value', fmtSigned(r.save36), 'triple-value triple-value--save' + (r.save36 < 0 ? ' is-loss' : ''));
      setText('save36Sub', '카페 3년 ' + fmtKrw(r.cafeTotal36) + ' vs 홈카페 3년 ' + fmtKrw(r.homeTotal36) + '(초기비 포함) = ' + fmtSigned(r.save36));

      /* KPI 6 */
      setText('kpiCafeCup', fmtInt(Math.round(r.cafePerCup)) + '원');
      setText('kpiCafeCupSub', r.isPass
        ? '월 ' + fmtInt(r.passMonthly) + '원 + 잔당 ' + fmtInt(r.passPerCup) + '원 기준'
        : '한 잔 가격 기준');
      setText('kpiHomeCup', fmtInt(r.homeVarPerCup) + '원');
      setText('kpiHomeCupSub', '원두 ' + fmtInt(r.perCup.bean) + ' · 우유 ' + fmtInt(r.perCup.milk) + ' · 컵 ' + fmtInt(r.perCup.cup) + ' · 세척 ' + fmtInt(r.perCup.utility));
      setText('kpiSaveCup', fmtSigned(Math.round(r.savingsPerCup)), r.savingsPerCup >= 0 ? 'is-win' : 'is-loss');
      setText('kpiMonthlyCups', fmtNum(r.monthlyCups, 1) + '잔');
      setText('kpiMonthlyCupsSub', '연 ' + fmtInt(r.yearlyCups) + '잔');
      setText('kpiMonthlySave', fmtSigned(r.monthlySavings), r.monthlySavings >= 0 ? 'is-win' : 'is-loss');
      setText('kpiUpfront', fmtInt(r.upfront) + '원');

      /* 계산식 줄 */
      var ff = $('formulaFine');
      if (ff) {
        ff.textContent = '계산식: 초기 투자비 ' + fmtInt(r.upfront) + '원 × 12 ÷ 연간 절약액 ' + fmtInt(r.savingsYear) + '원' +
          (r.breakEvenMonthsExact !== null && r.upfront > 0 ? ' = ' + fmtNum(r.breakEvenMonthsExact, 2) + '개월 → 본전 ' + fmtNum(r.breakEvenMonths, 1) + '개월(' + r.breakEvenMonth + '개월차)' : '') +
          '. 연간 절약액 = 카페 연 ' + fmtInt(r.cafeYear) + '원 − 홈카페 연 변동비 ' + fmtInt(r.homeVarYear) + '원. 1년 누적 = 연간 절약액 − 초기 투자비, 3년 누적 = 3 × 연간 절약액 − 초기 투자비.';
      }
    } else {
      setText('beValue', '—', 'triple-value');
      setText('beSub', (r.empty ? '카페 가격·마시는 양을 입력하면 본전 기간이 여기에 나옵니다.' : '입력값을 확인하세요.') + showErrors(r));
      setText('save12Value', '—', 'triple-value triple-value--money');
      setText('save12Sub', '1년 동안 카페 대신 홈카페로 아낀 돈(또는 더 쓴 돈)이 여기에 나옵니다.');
      setText('save36Value', '—', 'triple-value triple-value--save');
      setText('save36Sub', '3년 동안 카페 대신 홈카페로 아낀 돈(또는 더 쓴 돈)이 여기에 나옵니다.');
      ['kpiCafeCup', 'kpiHomeCup', 'kpiSaveCup', 'kpiMonthlyCups', 'kpiMonthlySave', 'kpiUpfront'].forEach(function (id) { setText(id, '—'); });
      setText('kpiCafeCupSub', '카페 가격 기준');
      setText('kpiHomeCupSub', '4항목 합계');
      setText('kpiMonthlyCupsSub', '연간 잔 수');
      var ff2 = $('formulaFine');
      if (ff2) ff2.textContent = '계산식: 한 잔당 변동비 = 원두·캡슐 + 우유·시럽 + 종이컵·필터 + 전기·세척제. 초기 투자비 = 머신 + 그라인더 + 소품. 본전 개월 = 초기 투자비 × 12 ÷ 연간 절약액.';
    }

    /* 입력값 안내 줄 (빈 입력이어도 숫자 부분은 보여 줌) */
    var cl = $('cafeLine');
    if (cl) {
      if (r.ok && r.isPass) {
        cl.innerHTML = '구독·패스권: 월 <strong>' + fmtInt(r.passMonthly) + '원</strong> + 잔당 <strong>' + fmtInt(r.passPerCup) + '원</strong> × 월 ' +
          fmtNum(r.monthlyCups, 1) + '잔 → 월 <strong>' + fmtInt(Math.round(r.cafeMonthly)) + '원</strong> · 실효 잔당 <strong>' + fmtNum(r.cafePerCup, 1) +
          '원</strong> (연 ' + fmtKrw(r.cafeYear) + ')';
      } else if (r.ok) {
        cl.innerHTML = '카페 1잔 <strong>' + fmtInt(r.cafePrice) + '원</strong> × 연 <strong>' + fmtInt(r.yearlyCups) + '잔</strong> = 연 <strong>' +
          fmtKrw(r.cafeYear) + '</strong> (월 ' + fmtKrw(r.cafeMonthly) + ')';
      } else if (r.isPass) {
        cl.textContent = '구독·패스권의 월 정액(과 잔당 추가금)을 입력하면 월·연간 카페 비용이 여기에 표시됩니다.';
      } else {
        cl.textContent = '카페 한 잔 값을 입력하면 월·연간 카페 비용이 여기에 표시됩니다.';
      }
    }
    var ul = $('upfrontLine');
    if (ul) {
      ul.innerHTML = '초기 투자비 합계 = 머신 <strong>' + fmtInt(r.machine) + '원</strong> + 그라인더 <strong>' + fmtInt(r.grinder) + '원</strong> + 소품 <strong>' +
        fmtInt(r.extras) + '원</strong> = <strong>' + fmtKrw(r.upfront) + '</strong>';
    }
    var vl = $('varLine');
    if (vl) {
      vl.innerHTML = '한 잔당 변동비 <strong>' + fmtInt(r.homeVarPerCup) + '원</strong> = 원두·캡슐 ' + fmtInt(r.perCup.bean) + ' + 우유·시럽 ' +
        fmtInt(r.perCup.milk) + ' + 종이컵·필터 ' + fmtInt(r.perCup.cup) + ' + 전기·세척 ' + fmtInt(r.perCup.utility);
    }
    var cupsLine = $('cupsLine');
    if (cupsLine) {
      if (r.ok) {
        cupsLine.innerHTML = '연 <strong>' + fmtInt(r.yearlyCups) + '잔</strong> = 월평균 <strong>' + fmtNum(r.monthlyCups, 1) + '잔</strong> (' +
          (r.basis === 'month' ? '월 ' + r.days + '일 × 하루 ' + r.cupsPerDay + '잔 × 12개월' : '주 ' + r.days + '일 × 하루 ' + r.cupsPerDay + '잔 × 52주') + ')';
      } else {
        cupsLine.textContent = '마시는 양을 입력하면 연간·월평균 잔 수가 여기에 표시됩니다.';
      }
    }

    /* 인사이트·경고 */
    var insight = $('briefInsight');
    if (insight) {
      if (r.notes && r.notes.length) {
        insight.hidden = false;
        insight.innerHTML = r.notes.slice(0, 2).map(function (n) { return esc(n); }).join('<br>');
      } else {
        insight.hidden = true;
        insight.textContent = '';
      }
    }
    var wl = $('briefWarnings');
    if (wl) {
      if (r.warnings && r.warnings.length) {
        wl.hidden = false;
        wl.innerHTML = r.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      } else {
        wl.hidden = true;
        wl.innerHTML = '';
      }
    }
  }

  /* ── 0~36개월 누적 비용 교차 그래프 (순수 SVG) ─────────────── */
  function fmtMan(v) {
    var n = Number(v) || 0;
    if (Math.abs(n) >= 10000) {
      var man = n / 10000;
      return (Math.abs(man) >= 100 ? fmtInt(Math.round(man)) : fmtNum(man, 1)) + '만';
    }
    return fmtInt(n);
  }

  function buildChartSvg(r) {
    var W = 340, H = 210, padL = 46, padR = 12, padT = 20, padB = 28;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var last = r.series[RULES.horizon];
    var maxV = Math.max(last.cafe, last.home, 1);
    var yMax = maxV;
    var xOf = function (m) { return padL + plotW * m / RULES.horizon; };
    var yOf = function (v) { return padT + plotH * (1 - v / yMax); };
    var parts = [];
    parts.push('<svg class="chart-svg cross-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(
      '0~36개월 누적 비용 교차 그래프 — 카페 36개월 ' + fmtKrw(r.cafeTotal36) + ', 홈카페 36개월 ' + fmtKrw(r.homeTotal36) +
      (r.crossoverMonth !== null ? ', 손익분기 ' + fmtNum(r.breakEvenMonths, 1) + '개월' : ', 36개월 안에 교차 없음')) + '">');

    /* 가로 격자 + Y축 라벨 (0 / 1/3 / 2/3 / 최대) */
    for (var i = 0; i <= 3; i++) {
      var gv = yMax * i / 3;
      var gy = yOf(gv);
      parts.push('<line class="grid-line" x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '"></line>');
      parts.push('<text class="axis-text" x="' + (padL - 5) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end">' + esc(fmtMan(gv)) + '</text>');
    }
    /* X축 눈금 (0·6·12·18·24·30·36개월) */
    for (var m = 0; m <= RULES.horizon; m += 6) {
      var gx = xOf(m);
      parts.push('<line class="grid-line" x1="' + gx.toFixed(1) + '" y1="' + padT + '" x2="' + gx.toFixed(1) + '" y2="' + (H - padB) + '"></line>');
      parts.push('<text class="axis-text" x="' + gx.toFixed(1) + '" y="' + (H - padB + 15) + '" text-anchor="' + (m === 0 ? 'start' : (m === RULES.horizon ? 'end' : 'middle')) + '">' + (m === RULES.horizon ? '36개월' : String(m)) + '</text>');
    }

    /* 카페 선 · 홈카페 선 */
    var cafePts = [], homePts = [];
    for (var j = 0; j <= RULES.horizon; j++) {
      cafePts.push(xOf(r.series[j].m).toFixed(1) + ',' + yOf(r.series[j].cafe).toFixed(1));
      homePts.push(xOf(r.series[j].m).toFixed(1) + ',' + yOf(r.series[j].home).toFixed(1));
    }
    parts.push('<polyline class="line-stay" points="' + cafePts.join(' ') + '"></polyline>');
    parts.push('<polyline class="line-switch' + (r.verdict === 'never' ? ' is-loss' : '') + '" points="' + homePts.join(' ') + '"></polyline>');

    /* 손익분기점 마커 */
    if (r.crossoverMonth !== null && r.breakEvenMonthsExact !== null) {
      var cx = xOf(Math.min(r.crossoverMonth, RULES.horizon));
      var cv = r.cafeYear * r.crossoverMonth / RULES.monthsPerYear;
      var cy = yOf(cv);
      parts.push('<line class="cross-line" x1="' + cx.toFixed(1) + '" y1="' + padT + '" x2="' + cx.toFixed(1) + '" y2="' + (H - padB) + '"></line>');
      parts.push('<circle class="cross-dot" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3.6"></circle>');
      var label = '손익분기 ' + fmtNum(r.breakEvenMonths, 1) + '개월';
      var anchor = cx > W * 0.68 ? 'end' : (cx < padL + 46 ? 'start' : 'middle');
      var tx = anchor === 'end' ? Math.min(W - padR, cx + 4) : (anchor === 'start' ? Math.max(padL + 2, cx + 2) : cx);
      var ty = padT - 6 < 12 ? padT + 8 : padT - 5;
      parts.push('<text class="cross-text" x="' + tx.toFixed(1) + '" y="' + ty + '" text-anchor="' + anchor + '">' + esc(label) + '</text>');
    } else if (r.verdict === 'never' || r.verdict === 'tie') {
      parts.push('<text class="chart-empty-text" x="' + (W / 2) + '" y="' + (padT + 12) + '" text-anchor="middle">' + (r.verdict === 'never' ? '본전 없음 — 매달 카페보다 더 지출' : '본전 없음 — 1잔 비용 동일') + '</text>');
    } else if (r.crossoverMonth === null && r.breakEvenMonthsExact !== null) {
      parts.push('<text class="chart-empty-text" x="' + (W / 2) + '" y="' + (padT + 12) + '" text-anchor="middle">36개월 안에 교차 없음 (본전 ' + fmtNum(r.breakEvenMonths, 1) + '개월)</text>');
    }
    parts.push('</svg>');
    return parts.join('');
  }

  function renderChart(r) {
    var box = $('chartBox'), note = $('chartNote'), table = $('chartTable');
    if (!box) return;
    if (!r.ok) {
      box.innerHTML = '<p class="bars-empty">카페 가격·마시는 양을 입력하면 0~36개월 누적 비용 그래프가 그려집니다.</p>';
      if (note) note.textContent = '';
      if (table) table.innerHTML = '';
      return;
    }
    box.innerHTML = buildChartSvg(r);
    if (note) {
      var txt = '36개월 누적: 카페 ' + fmtKrw(r.cafeTotal36) + ' vs 홈카페 ' + fmtKrw(r.homeTotal36) + ' (초기 투자비 ' + fmtKrw(r.upfront) + ' 포함)';
      if (r.crossoverMonth !== null) {
        txt += ' · 두 선은 ' + fmtNum(r.breakEvenMonths, 1) + '개월(' + r.breakEvenMonth + '개월차)에 교차합니다.';
      } else if (r.verdict === 'never') {
        txt += ' · 홈카페 선이 더 가파르게 올라가 교차하지 않습니다.';
      } else if (r.verdict === 'tie') {
        txt += ' · 두 선이 나란히 올라가 교차하지 않습니다.';
      } else {
        txt += ' · 36개월 안에는 교차하지 않습니다(본전 ' + fmtNum(r.breakEvenMonths, 1) + '개월).';
      }
      note.textContent = txt;
    }
    if (table) {
      var rows = [0, 6, 12, 18, 24, 30, 36].map(function (m) {
        var s = r.series[m];
        var cls = s.diff > 0 ? ' class="is-win"' : (s.diff < 0 ? ' class="is-loss"' : '');
        return '<tr><td>' + m + '개월</td><td>' + fmtInt(Math.round(s.cafe)) + '원</td><td>' + fmtInt(Math.round(s.home)) + '원</td><td' + cls + '>' +
          fmtSigned(Math.round(s.diff)) + '</td></tr>';
      }).join('');
      table.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">6개월 간격 누적 지출 — 카페 vs 홈카페</caption>' +
        '<thead><tr><th scope="col">개월</th><th scope="col">카페 누적</th><th scope="col">홈카페 누적</th><th scope="col">차이(절약)</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="table-note">홈카페 누적 = 초기 투자비 + 홈카페 연 변동비 × 개월 ÷ 12. 차이 = 카페 누적 − 홈카페 누적(양수면 절약).</p>';
    }
  }

  /* ── 내 조건 × 카페 4종 비교 (카페·구독 비교 탭) ─────────── */
  function renderCompare(r) {
    var box = $('compareTable'), note = $('compareNote');
    if (!box) return;
    var rows = AP.comparePresets(state.calc);
    var body = rows.map(function (row) {
      var cur = row.key === state.calc.cafeType ? ' class="is-current-row"' : '';
      var priceTxt = row.mode === 'pass'
        ? '월 ' + fmtInt(row.passMonthly) + ' + 잔당 ' + fmtInt(row.passPerCup)
        : fmtInt(row.price) + '원';
      var beTxt = !row.ok ? '—' : (row.breakEvenMonths === null
        ? (row.verdict === 'tie' ? '동일' : '불가')
        : fmtNum(row.breakEvenMonths, 1) + '개월');
      var s12 = !row.ok ? '—' : fmtSigned(row.save12);
      var s36 = !row.ok ? '—' : fmtSigned(row.save36);
      var c12 = !row.ok ? '' : (row.save12 > 0 ? ' class="is-win"' : (row.save12 < 0 ? ' class="is-loss"' : ''));
      var c36 = !row.ok ? '' : (row.save36 > 0 ? ' class="is-win"' : (row.save36 < 0 ? ' class="is-loss"' : ''));
      return '<tr' + cur + '><td><b>' + esc(row.label) + '</b><span class="cell-sub">' + esc(priceTxt) + '</span></td>' +
        '<td>' + (!row.ok ? '—' : fmtInt(Math.round(row.cafePerCup)) + '원') + '</td>' +
        '<td>' + (!row.ok ? '—' : fmtInt(Math.round(row.cafeMonthly)) + '원') + '</td>' +
        '<td>' + (!row.ok ? '—' : fmtInt(row.cafeYear) + '원') + '</td>' +
        '<td>' + beTxt + '</td>' +
        '<td' + c12 + '>' + s12 + '</td>' +
        '<td' + c36 + '>' + s36 + '</td></tr>';
    }).join('');
    box.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">내 홈카페 조건과 카페 프리셋 4종 비교</caption>' +
      '<thead><tr><th scope="col">카페 유형</th><th scope="col">1잔 실효</th><th scope="col">월 카페</th><th scope="col">1년 카페</th><th scope="col">본전</th><th scope="col">1년 누적</th><th scope="col">3년 누적</th></tr></thead><tbody>' +
      body + '</tbody></table>';
    if (note) {
      if (r && r.ok) {
        var hp = RULES.homePresets[r.homeType];
        note.textContent = '내 조건: ' + hp.label + ' · 초기 투자비 ' + fmtKrw(r.upfront) + ' · 1잔 변동비 ' + fmtInt(r.homeVarPerCup) + '원 · 연 ' +
          fmtInt(r.yearlyCups) + '잔(' + (r.basis === 'month' ? '월 ' + r.days + '일' : '주 ' + r.days + '일') + ' × 하루 ' + r.cupsPerDay + '잔) 기준. 카페 4종은 프리셋 예시 가격입니다.';
      } else {
        note.textContent = '홈카페 조건·마시는 양을 입력하면 비교표가 나옵니다.';
      }
    }
  }

  /* ── 프리셋 예시 조건 비교표 (홈카페 가이드 탭, 고정) ────── */
  function renderGuideExample() {
    var box = $('guideExampleTable');
    if (!box) return;
    var rows = AP.homePresetRows('franchise');
    var body = rows.map(function (row) {
      var c12 = row.save12 > 0 ? ' class="is-win"' : (row.save12 < 0 ? ' class="is-loss"' : '');
      var c36 = row.save36 > 0 ? ' class="is-win"' : (row.save36 < 0 ? ' class="is-loss"' : '');
      return '<tr><td><b>' + esc(row.label) + '</b></td><td>' + fmtInt(row.upfront) + '원</td><td>' + fmtInt(row.homeVarPerCup) + '원</td>' +
        '<td>' + fmtNum(row.breakEvenMonths, 1) + '개월<span class="cell-sub">' + row.breakEvenMonth + '개월차 · ' + fmtNum(row.breakEvenCups, 1) + '잔째</span></td>' +
        '<td' + c12 + '>' + fmtSigned(row.save12) + '</td><td' + c36 + '>' + fmtSigned(row.save36) + '</td></tr>';
    }).join('');
    box.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">프리셋 예시 조건에서 홈카페 유형 4종 본전 비교</caption>' +
      '<thead><tr><th scope="col">유형</th><th scope="col">초기비</th><th scope="col">1잔 변동비</th><th scope="col">본전</th><th scope="col">1년 누적</th><th scope="col">3년 누적</th></tr></thead><tbody>' +
      body + '</tbody></table>';
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || AP.calc(state.calc);
    if (!r.ok) return '카페 가격·마시는 양을 입력하면 요약이 여기에 표시됩니다.';
    var cp = RULES.cafePresets[r.cafeType];
    var hp = RULES.homePresets[r.homeType];
    var lines = [];
    lines.push('☕ 카페 vs 홈카페 본전 계산 (' + (CFG.verifiedAt || '2026-12-30') + ' 기준)');
    if (r.isPass) {
      lines.push('· 카페: ' + cp.label + ' (월 ' + fmtInt(r.passMonthly) + '원 + 잔당 ' + fmtInt(r.passPerCup) + '원 → 실효 잔당 ' + fmtNum(r.cafePerCup, 1) + '원)');
    } else {
      lines.push('· 카페: ' + cp.label + ' 한 잔 ' + fmtInt(r.cafePrice) + '원');
    }
    lines.push('· 홈카페: ' + hp.label + ' (초기 ' + fmtInt(r.upfront) + '원 · 1잔 변동비 ' + fmtInt(r.homeVarPerCup) + '원)');
    lines.push('· 마시는 양: ' + (r.basis === 'month' ? '월 ' + r.days + '일' : '주 ' + r.days + '일') + ' × 하루 ' + r.cupsPerDay + '잔 = 연 ' +
      fmtInt(r.yearlyCups) + '잔 (월 ' + fmtNum(r.monthlyCups, 1) + '잔)');
    if (r.verdict === 'fast' || r.verdict === 'mid' || r.verdict === 'slow') {
      lines.push('· 본전: ' + fmtNum(r.breakEvenMonths, 1) + '개월 (' + r.breakEvenMonth + '개월차) · ' + fmtNum(r.breakEvenCups, 1) + '잔째 — 초기 투자비 ' + fmtInt(r.upfront) + '원 회수');
    } else if (r.verdict === 'never') {
      lines.push('· 본전: 없음 — 홈카페 1잔 변동비가 카페 실효 단가보다 비쌉니다');
    } else {
      lines.push('· 본전: 없음 — 카페와 홈카페 1잔 비용이 같습니다');
    }
    lines.push('· 1잔당 절약: ' + fmtSigned(Math.round(r.savingsPerCup)) + ' (카페 ' + fmtInt(Math.round(r.cafePerCup)) + '원 − 홈카페 ' + fmtInt(r.homeVarPerCup) + '원)');
    lines.push('· 1년 누적: ' + fmtSigned(r.save12) + ' (카페 ' + fmtInt(r.cafeYear) + '원 vs 홈카페 ' + fmtInt(r.yearlyCups * r.homeVarPerCup + r.upfront) + '원)');
    lines.push('· 3년 누적: ' + fmtSigned(r.save36) + ' (카페 ' + fmtInt(r.cafeTotal36) + '원 vs 홈카페 ' + fmtInt(r.homeTotal36) + '원)');
    lines.push(CFG.siteUrl || 'https://ufssdf987-creator.github.io/coffee-breakeven/');
    return lines.join('\n');
  }

  function renderBackup(r) {
    if (r.ok) {
      var head = (r.verdict === 'fast' || r.verdict === 'mid' || r.verdict === 'slow')
        ? '본전 ' + fmtNum(r.breakEvenMonths, 1) + '개월'
        : (r.verdict === 'never' ? '본전 불가' : '본전 없음 (동일)');
      setText('shareHeadline', head, 'triple-value' + (r.verdict === 'never' || r.verdict === 'slow' ? ' is-loss' : ''));
      setText('shareSub', '카페 1잔 ' + fmtInt(Math.round(r.cafePerCup)) + '원 vs 홈카페 1잔 ' + fmtInt(r.homeVarPerCup) + '원 · 초기 투자비 ' + fmtKrw(r.upfront) +
        ' · 1년 ' + fmtSigned(r.save12) + ' · 3년 ' + fmtSigned(r.save36));
      setText('shareCafe', fmtInt(Math.round(r.cafePerCup)) + '원');
      setText('shareHome', fmtInt(r.homeVarPerCup) + '원');
      setText('share36', fmtSigned(r.save36));
    } else {
      setText('shareHeadline', '—', 'triple-value');
      setText('shareSub', '값을 입력하면 요약이 여기에 나옵니다.');
      setText('shareCafe', '—');
      setText('shareHome', '—');
      setText('share36', '—');
    }
    setText('shareText', buildShareText());
    setText('backupSaved', state.savedAt ? fmtDateTime(state.savedAt) : '—');
  }

  /* ── 잔당 단가 도우미 ─────────────────────────────────────── */
  function paintHelper() {
    var priceEl = $('bagPrice'), amtEl = $('bagAmount'), doseEl = $('bagDose');
    var h = AP.cupUnitCalc(priceEl ? priceEl.value : '', amtEl ? amtEl.value : '', doseEl ? doseEl.value : '');
    lastHelper = h;
    var out = $('helperOut'), btn = $('helperApplyBtn');
    if (out) {
      if (h.ok) {
        out.innerHTML = '<strong>' + fmtInt(h.price) + '원</strong> ÷ ' + fmtInt(h.total) + ' × ' + fmtInt(h.dose) + ' = <strong>잔당 ' +
          fmtInt(h.perCup) + '원</strong> (약 ' + fmtInt(h.cups) + '잔분)';
      } else if (h.error) {
        out.textContent = h.error;
      } else {
        out.textContent = '가격과 총량, 1잔 사용량을 넣으면 잔당 단가를 계산합니다. 예: 25,400원 ÷ 1,000g × 18g = 457원';
      }
    }
    if (btn) btn.disabled = !h.ok;
  }

  /* ── 렌더 전체 ────────────────────────────────────────────── */
  function renderAll() {
    var r = AP.calc(state.calc);
    lastCalc = r;
    paintChips();
    renderSummary(r);
    renderChart(r);
    renderCompare(r);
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
      var res = AP.parseBackup(String(reader.result || ''));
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
    applyState(AP.sampleState());
    save();
    renderAll();
    toast('예시: 프랜차이즈 4,700원 · 반자동 에스프레소(초기 403,000원 · 잔당 490원) · 주 5일 · 하루 1잔');
  }

  function clearAll() {
    if (!window.confirm('저장된 입력값을 모두 지우고 기본 프리셋(프랜차이즈 4,700원 · 캡슐 머신)으로 되돌릴까요?')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    applyState(AP.defaultState());
    state.savedAt = 0;
    renderAll();
    toast('기본 프리셋으로 되돌렸습니다');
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
  function initInputs() {
    var main = $('main');
    if (!main) return;
    main.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.id) return;
      if (HELPER_IDS.indexOf(t.id) >= 0) { paintHelper(); return; }
      if (INPUT_IDS.indexOf(t.id) < 0) return;
      state.calc[t.id] = pkFormatInput(t);
      save();
      renderAll();
    });

    $$('#cafeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-cafe');
        var p = RULES.cafePresets[key];
        if (!p) return;
        state.calc.cafeType = p.key;
        if (p.mode === 'pass') {
          state.calc.cafePrice = '';
          state.calc.passMonthly = String(p.monthly);
          state.calc.passPerCup = String(p.perCup);
        } else {
          state.calc.cafePrice = String(p.price);
          state.calc.passMonthly = '';
          state.calc.passPerCup = '';
        }
        paintInputs();
        save();
        renderAll();
        toast('프리셋 "' + p.label + '" 예시값을 넣었습니다 — 숫자는 직접 바꿔 보세요');
      });
    });

    $$('#homeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-home');
        var p = RULES.homePresets[key];
        if (!p) return;
        state.calc.homeType = p.key;
        state.calc.machine = String(p.machine);
        state.calc.grinder = String(p.grinder);
        state.calc.extras = String(p.extras);
        state.calc.beanPerCup = String(p.bean);
        state.calc.milkPerCup = String(p.milk);
        state.calc.cupPerCup = String(p.cup);
        state.calc.utilityPerCup = String(p.utility);
        paintInputs();
        save();
        renderAll();
        toast('프리셋 "' + p.label + '" 예시값을 넣었습니다 — 내 제품 가격으로 바꿔 보세요');
      });
    });

    $$('#basisChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = b.getAttribute('data-basis') === 'month' ? 'month' : 'week';
        if (next === state.calc.basis) return;
        var cur = AP.toNum(state.calc.days);
        if (cur > 0) {
          var conv = next === 'month' ? Math.round(cur * 52 / 12) : Math.round(cur * 12 / 52);
          var hi = next === 'month' ? RULES.maxDaysMonth : RULES.maxDaysWeek;
          conv = Math.max(1, Math.min(hi, conv));
          state.calc.days = String(conv);
          var el = $('days');
          if (el) el.value = String(conv);
        }
        state.calc.basis = next;
        save();
        renderAll();
        if (cur > 0) toast((next === 'month' ? '월 ' : '주 ') + state.calc.days + '일 기준으로 바꿨습니다 — 연간 잔 수는 거의 같아요');
      });
    });

    var applyBtn = $('helperApplyBtn');
    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        if (!lastHelper || !lastHelper.ok) { toast('가격·총량·1잔 사용량을 먼저 입력하세요'); return; }
        state.calc.beanPerCup = String(lastHelper.perCup);
        var el = $('beanPerCup');
        if (el) el.value = String(lastHelper.perCup);
        save();
        renderAll();
        toast('원두·캡슐 단가를 ' + fmtInt(lastHelper.perCup) + '원으로 넣었습니다');
      });
    }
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
    downloadFile('coffee-breakeven-backup-' + stamp + '.json', JSON.stringify(AP.toBackup(state), null, 2), 'application/json');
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
    try {
      if (window.MutationObserver) {
        new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
    } catch (e) { /* ignore */ }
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
    paintHelper();
    initInputs();
    initButtons();
    renderGuideExample();
    renderAll();
    registerSw();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
