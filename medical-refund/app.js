/*!
 * app.js — 본인부담상한제 환급 & 실손보험 최종 부담 계산기 (2026년 진료분 확정 상한액 + 2027년 진료분 안내)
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

  var S = window.MRCalc;
  var CFG = window.APP_CONFIG || {};
  if (!S) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'mrf.state.v1';
  var THEME_KEY = 'mrf.theme';
  var TABS = ['calc', 'cap', 'ins', 'guide'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }

  /** 5,000만원 · 172만 5,000원처럼 읽기 쉽게 */
  function wonShort(v) {
    var n = Math.round(Math.abs(v));
    var sign = v < 0 ? '-' : '';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return sign + eok + '억' + (man ? ' ' + nf.format(man) + '만' : '') + '원';
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = Math.round(n % 10000);
      if (rest === 0) return sign + nf.format(m) + '만원';
      return sign + nf.format(m) + '만 ' + nf.format(rest) + '원';
    }
    return sign + nf.format(n) + '원';
  }

  function manwon(v) {
    var man = Math.round(v / 10000);
    return nf.format(man) + '만원';
  }

  function pct(v, digits) {
    var d = digits == null ? 1 : digits;
    return (Number(v) * 100).toFixed(d).replace(/\.0+$/, '') + '%';
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'calc',
    band: 'b5',
    nursingDays: 0,
    benefitInpatient: 5200000,
    benefitOutpatient: 800000,
    nbInpatient: 1200000,
    nbOutpatient: 600000,
    excluded: 0,
    prepaid: 0,
    generation: 'g4',
    severe: false,
    hospital: 'clinic',
    refType: 'work',
    refPremium: 142000,
    checks: {}
  };

  var L = S.LIMITS;

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.band && S.bandOf(raw.band).key === raw.band) state.band = raw.band;
    var d = parseFloat(raw.nursingDays);
    if (isFinite(d) && d >= 0) state.nursingDays = clamp(Math.floor(d), L.days.min, L.days.max);
    ['benefitInpatient', 'benefitOutpatient', 'nbInpatient', 'nbOutpatient', 'excluded', 'prepaid'].forEach(function (key) {
      var v = parseFloat(raw[key]);
      if (isFinite(v) && v >= 0) state[key] = clamp(v, L.money.min, L.money.max);
    });
    if (raw.generation && S.genOf(raw.generation).key === raw.generation) state.generation = raw.generation;
    state.severe = !!raw.severe;
    if (raw.hospital === 'general' || raw.hospital === 'clinic') state.hospital = raw.hospital;
    if (raw.refType === 'region' || raw.refType === 'work') state.refType = raw.refType;
    var rp = parseFloat(raw.refPremium);
    if (isFinite(rp) && rp >= 0) state.refPremium = clamp(rp, L.premium.min, L.premium.max);

    if (raw.checks && typeof raw.checks === 'object') {
      Object.keys(raw.checks).forEach(function (key) {
        if (raw.checks[key]) state.checks[key] = true;
      });
    }
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
  }

  function persist() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 180);
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabCalc = $('#tabCalc');
    el.tabCap = $('#tabCap');
    el.tabIns = $('#tabIns');
    el.tabGuide = $('#tabGuide');
    el.panelCalc = $('#panelCalc');
    el.panelCap = $('#panelCap');
    el.panelIns = $('#panelIns');
    el.panelGuide = $('#panelGuide');

    /* 탭 1 */
    el.bandSelect = $('#bandSelect');
    el.bandCapBadge = $('#bandCapBadge');
    el.nursingDays = $('#nursingDays');
    el.nursingBadge = $('#nursingBadge');
    el.benefitInpatient = $('#benefitInpatient');
    el.benefitOutpatient = $('#benefitOutpatient');
    el.nbInpatient = $('#nbInpatient');
    el.nbOutpatient = $('#nbOutpatient');
    el.excluded = $('#excluded');
    el.excludedBadge = $('#excludedBadge');
    el.genGroup = $('#genGroup');
    el.genHelp = $('#genHelp');
    el.genNote = $('#genNote');
    el.hospitalGroup = $('#hospitalGroup');
    el.severeRow = $('#severeRow');
    el.severe = $('#severe');
    el.prepaid = $('#prepaid');
    el.prepaidBadge = $('#prepaidBadge');
    el.finalPay = $('#finalPay');
    el.calcSub = $('#calcSub');
    el.calcBadge = $('#calcBadge');
    el.calcRows = $('#calcRows');
    el.calcStatCeiling = $('#calcStatCeiling');
    el.calcStatRefund = $('#calcStatRefund');
    el.calcStatInsurance = $('#calcStatInsurance');
    el.calcStatHospital = $('#calcStatHospital');
    el.calcBar = $('#calcBar');
    el.calcBarText = $('#calcBarText');
    el.calcInsight = $('#calcInsight');
    el.calcTable = $('#calcTable');
    el.shareCalc = $('#shareCalc');
    el.miniSummary = $('#miniSummary');
    el.miniPay = $('#miniPay');
    el.miniBadge = $('#miniBadge');
    el.miniLabel = $('#miniLabel');

    /* 탭 2 */
    el.refTypeGroup = document.querySelector('[data-segment="refType"]');
    el.refPremium = $('#refPremium');
    el.refPremiumBadge = $('#refPremiumBadge');
    el.findCap = $('#findCap');
    el.findCapUnit = $('#findCapUnit');
    el.findSub = $('#findSub');
    el.findBadge = $('#findBadge');
    el.findRange = $('#findRange');
    el.findNext = $('#findNext');
    el.findNursing = $('#findNursing');
    el.findPrev = $('#findPrev');
    el.findInsight = $('#findInsight');
    el.capTable = $('#capTable');
    el.est2027Table = $('#est2027Table');
    el.est2027Note = $('#est2027Note');
    el.refTable = $('#refTable');
    el.excludeTable = $('#excludeTable');
    el.applyBand = $('#applyBand');

    /* 탭 3 */
    el.cmpRows = $('#cmpRows');
    el.cmpInsight = $('#cmpInsight');

    /* 탭 4 */
    el.ckBar = $('#ckBar');
    el.ckCount = $('#ckCount');
    el.ckReset = $('#ckReset');
    el.ckList = $('#ckList');

    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.toast = $('#toast');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
    el.dataDate = $('#dataDate');
    el.appVersion = $('#appVersion');
  }

  /* ── 탭 ───────────────────────────────────────────────── */
  function setTab(name, focus) {
    if (TABS.indexOf(name) < 0) name = 'calc';
    state.tab = name;
    var map = {
      calc: [el.tabCalc, el.panelCalc],
      cap: [el.tabCap, el.panelCap],
      ins: [el.tabIns, el.panelIns],
      guide: [el.tabGuide, el.panelGuide]
    };
    TABS.forEach(function (key) {
      var tab = map[key][0];
      var panel = map[key][1];
      var active = key === name;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.setAttribute('tabindex', active ? '0' : '-1');
      panel.classList.toggle('is-active', active);
      if (active) panel.removeAttribute('hidden');
      else panel.setAttribute('hidden', '');
    });
    if (focus) map[name][0].focus();
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + name);
    } catch (e) { /* file:// 등 */ }
    saveState();
  }

  function initTabs() {
    el.tabCalc.addEventListener('click', function () { setTab('calc'); });
    el.tabCap.addEventListener('click', function () { setTab('cap'); });
    el.tabIns.addEventListener('click', function () { setTab('ins'); });
    el.tabGuide.addEventListener('click', function () { setTab('guide'); });
    $$('.tabs .tab').forEach(function (tab) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(state.tab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    $$('[data-goto]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        setTab(link.getAttribute('data-goto'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    var hash = (location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : (state.tab || 'calc'));
    window.addEventListener('hashchange', function () {
      var next = (location.hash || '').replace('#', '');
      if (TABS.indexOf(next) >= 0 && next !== state.tab) setTab(next);
    });
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function setInsight(node, html, tone) {
    node.className = 'insight' + (tone ? ' ' + tone : '');
    node.innerHTML = html;
  }

  function setBadge(node, text, tier) {
    node.textContent = text;
    node.setAttribute('data-tier', String(tier));
  }

  function syncGroup(group, attr, value) {
    if (!group) return;
    $$('[data-' + attr + ']', group).forEach(function (btn) {
      var on = btn.getAttribute('data-' + attr) === String(value);
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  function bindGroup(group, attr, onPick) {
    if (!group) return;
    $$('[data-' + attr + ']', group).forEach(function (btn) {
      btn.addEventListener('click', function () {
        onPick(btn.getAttribute('data-' + attr));
      });
      btn.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var items = $$('[data-' + attr + ']', group);
        var i = items.indexOf(btn);
        var next = e.key === 'ArrowRight' ? (i + 1) % items.length : (i + items.length - 1) % items.length;
        e.preventDefault();
        items[next].focus();
        items[next].click();
      });
    });
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-' + attr)) === Number(value));
    });
  }

  /* ── 계산 입력 ───────────────────────────────────────── */
  function calcInput() {
    return {
      band: state.band,
      nursingDays: state.nursingDays,
      benefitInpatient: state.benefitInpatient,
      benefitOutpatient: state.benefitOutpatient,
      excluded: state.excluded,
      prepaid: state.prepaid,
      nbInpatient: state.nbInpatient,
      nbOutpatient: state.nbOutpatient,
      generation: state.generation,
      severe: state.severe,
      hospital: state.hospital
    };
  }

  function syncCalcForm() {
    el.bandSelect.value = state.band;
    el.nursingDays.value = state.nursingDays;
    el.benefitInpatient.value = state.benefitInpatient;
    el.benefitOutpatient.value = state.benefitOutpatient;
    el.nbInpatient.value = state.nbInpatient;
    el.nbOutpatient.value = state.nbOutpatient;
    el.excluded.value = state.excluded;
    el.prepaid.value = state.prepaid;
    el.severe.checked = !!state.severe;
    el.severeRow.hidden = state.generation !== 'g5';
    syncGroup(el.genGroup, 'gen', state.generation);
    syncGroup(el.hospitalGroup, 'hospital', state.hospital);
    syncChips('nursing', state.nursingDays);
  }

  function renderCalc() {
    var input = calcInput();
    var p = S.totalPlan(input);
    var gen = S.genOf(state.generation);
    var genNotes = {
      g1: '1세대 구실손 — 손해보험사 계약은 자기부담 0%(전액 보상), 생명보험사는 급여·비급여 20%가 일반적입니다.',
      g2: '2세대 표준화 — 급여 10%(90% 보장)·비급여 20%(80% 보장). 통원은 1만~2만원과 20% 중 큰 금액을 뺍니다.',
      g3: '3세대 착한실손 — 급여 20%(80% 보장)·비급여 30%(70% 보장). 3대 특약(도수·주사·MRI)도 30%입니다.',
      g4: '4세대 — 급여 20%(80% 보장)·비급여 30%(70% 보장). 급여 입원 자기부담은 연 200만원까지입니다.',
      g5: '5세대 — 급여 20%(80% 보장)·비급여 중증 30%·비중증 50%. 2026.5.6 이후 신규 가입 계약입니다.',
      g0: '실손 미가입 — 상한제 환급 뒤 남은 금액을 모두 부담합니다.'
    };
    el.genNote.textContent = genNotes[gen.key] || '';

    el.bandCapBadge.textContent = '상한 ' + manwon(p.ceiling);
    el.nursingBadge.textContent = p.nursingOver ? '120일 초과 · 상한 ' + manwon(p.ceiling) : '120일 이하';
    el.excludedBadge.textContent = wonShort(p.cap.excluded);
    el.prepaidBadge.textContent = wonShort(p.cap.prepaid);

    el.finalPay.textContent = won(p.finalPay);
    el.calcSub.textContent = '병원비 ' + wonShort(p.totalMedical) + ' · ' + p.bandLabel +
      (p.nursingOver ? ' · 요양병원 120일 초과' : '') + ' · ' + gen.short;

    if (p.clawback > 0) {
      setBadge(el.calcBadge, '사전급여 환수 가능', 3);
    } else if (p.refundPost > 0) {
      setBadge(el.calcBadge, '상한제 환급 대상', 1);
    } else if (p.overCap > 0) {
      setBadge(el.calcBadge, '사전급여로 감면', 2);
    } else {
      setBadge(el.calcBadge, '상한액 이내', 2);
    }

    el.miniPay.textContent = won(p.finalPay) + '원';
    el.miniLabel.textContent = '최종 부담 · 병원비 ' + wonShort(p.totalMedical);
    if (p.clawback > 0) {
      el.miniBadge.textContent = '환수 ' + manwon(p.clawback);
      el.miniBadge.setAttribute('data-tier', '3');
    } else if (p.refundPost > 0) {
      el.miniBadge.textContent = '환급 ' + manwon(p.refundPost);
      el.miniBadge.setAttribute('data-tier', '1');
    } else if (p.overCap > 0) {
      el.miniBadge.textContent = '사전급여 감면';
      el.miniBadge.setAttribute('data-tier', '2');
    } else {
      el.miniBadge.textContent = '상한액 이내';
      el.miniBadge.setAttribute('data-tier', '2');
    }

    var html = '';
    html += row('올해 병원비', won(p.totalMedical) + '원',
      '급여 ' + wonShort(p.benefit) + ' · 비급여 ' + wonShort(p.nonBenefit), 'is-dim');
    html += row('상한제 산정 대상', won(p.cap.eligible) + '원',
      p.cap.excluded > 0 ? '급여 중 ' + wonShort(p.cap.excluded) + ' 제외' : '급여 본인부담금 합계');
    html += row('적용 상한액', won(p.ceiling) + '원',
      p.bandLabel + (p.nursingOver ? ' · 요양병원 120일 초과' : ''));
    html += row('상한 초과액', won(p.overCap) + '원',
      p.overCap > 0 ? '공단이 부담하는 몫' : '상한액을 넘지 않았습니다');
    if (p.refundPrepaid > 0) {
      html += row('사전급여 감면', '-' + won(p.refundPrepaid) + '원', '병원 창구에서 이미 감면');
    }
    if (p.clawback > 0) {
      html += row('사전급여 환수', '-' + won(p.clawback) + '원', '요양병원 120일 초과로 상한액 상승', 'is-dim');
    }
    html += row('실손 급여 보상', won(p.ins.paidBenefit) + '원',
      '상한제 환급을 뺀 급여 ' + wonShort(p.ins.baseBenefit) + ' 기준');
    html += row('실손 비급여 보상', won(p.ins.paidNonBenefit) + '원',
      '비급여 ' + wonShort(p.nonBenefit) + ' 기준');
    html += row('최종 내 부담', won(p.finalPay) + '원',
      '병원비의 ' + pct(p.outOfPocketRate, 1), 'total');
    el.calcRows.innerHTML = html;

    el.calcStatCeiling.textContent = won(p.ceiling) + '원';
    el.calcStatRefund.textContent = won(p.refundPost) + '원';
    el.calcStatInsurance.textContent = won(p.insurancePaid) + '원';
    el.calcStatHospital.textContent = won(p.paidAtHospital) + '원';

    var ratio = p.totalMedical > 0 ? p.finalPay / p.totalMedical : 0;
    el.calcBar.style.width = (ratio * 100).toFixed(1) + '%';
    el.calcBarText.textContent = '병원비 중 내 부담 ' + pct(ratio, 1);

    /* 인사이트 */
    var ins;
    if (p.clawback > 0) {
      ins = '요양병원에 120일을 넘게 입원해 상한액이 ' + manwon(p.ceiling) + '으로 올라갔습니다. ' +
        '사전급여로 이미 감면받은 ' + won(p.refundPrepaid) + '원 가운데 <strong>' + won(p.clawback) +
        '원</strong>은 공단이 환수할 수 있습니다. 실제 부담은 ' + won(p.finalPay) + '원입니다.';
      setInsight(el.calcInsight, ins, 'is-warn');
    } else if (p.overCap > 0) {
      ins = '상한액 ' + manwon(p.ceiling) + '을 넘은 <strong>' + won(p.overCap) + '원</strong>은 공단이 부담합니다. ' +
        (p.insurancePaid > 0
          ? '실손보험금 ' + won(p.insurancePaid) + '원까지 받으면 ' + won(p.totalMedical) + '원 병원비 중 '
          : won(p.totalMedical) + '원 병원비 중 ') +
        '<strong>' + won(p.finalPay) + '원</strong>만 내면 됩니다.' +
        (p.insurancePaid > 0 ? ' 실손은 상한제 환급금을 빼고 계산했으므로 두 돈이 겹치지 않습니다.' : ' 실손보험에 가입하지 않았다면 남은 금액은 모두 본인 부담입니다.');
      setInsight(el.calcInsight, ins, 'is-ok');
    } else if (p.ins.enrolled) {
      ins = '아직 상한액 ' + manwon(p.ceiling) + '을 넘지 않아 공단 환급은 없습니다. ' +
        '상한액까지 ' + won(p.ceiling - p.cap.eligible) + '원 남았습니다. 실손보험금은 ' +
        won(p.insurancePaid) + '원, 최종 부담은 ' + won(p.finalPay) + '원입니다.';
      setInsight(el.calcInsight, ins, '');
    } else {
      ins = '실손보험에 가입하지 않았다면 상한제 환급금 ' + won(p.overCap) + '원을 뺀 ' +
        '<strong>' + won(p.finalPay) + '원</strong>을 모두 부담합니다. 실손에 가입되어 있다면 위 입력에서 세대를 골라 보세요.';
      setInsight(el.calcInsight, ins, 'is-warn');
    }

    /* 계산 과정 표 */
    var rows = [
      ['급여 본인부담금 합계', won(p.benefit) + '원', '입원 + 외래'],
      ['상한제 산정 제외', '-' + won(p.cap.excluded) + '원', '상급병실료·선별급여·추나 등'],
      ['상한제 산정 대상', won(p.cap.eligible) + '원', '공단이 합산하는 금액'],
      ['적용 상한액', won(p.ceiling) + '원', p.bandLabel + (p.nursingOver ? ' 요양병원 120일 초과' : '')],
      ['상한 초과액', won(p.overCap) + '원', '공단 부담분'],
      ['사전급여 감면', '-' + won(p.refundPrepaid) + '원', '병원에서 이미 감면'],
      ['사후 환급 예상', won(p.refundPost) + '원', '다음 해 8월경 지급'],
      ['상한제 후 급여 부담', won(p.cap.afterCapBenefit) + '원', '실손 보상 대상'],
      ['실손 급여 보상', won(p.ins.paidBenefit) + '원', '자기부담 ' + pct(p.ins.benefitSelfRate, 0)],
      ['실손 비급여 보상', won(p.ins.paidNonBenefit) + '원', '자기부담 ' + pct(p.ins.nonBenefitSelfRate, 0)],
      ['비급여 진료비', won(p.nonBenefit) + '원', '상한제 대상 아님'],
      ['최종 내 부담', won(p.finalPay) + '원', '병원비 − 상한제 − 실손']
    ];
    var tbody = '';
    rows.forEach(function (r, i) {
      tbody += '<tr' + (i === rows.length - 1 ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + r[0] + '</th><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>';
    });
    $('tbody', el.calcTable).innerHTML = tbody;
  }

  function calcShareText() {
    var p = S.totalPlan(calcInput());
    var gen = S.genOf(state.generation);
    return '[본인부담상한제 2026년 진료분]\n' +
      p.bandLabel + ' · 상한액 ' + won(p.ceiling) + '원' + (p.nursingOver ? ' (요양병원 120일 초과)' : '') + '\n' +
      '급여 본인부담 ' + won(p.cap.eligible) + '원 · 병원비 합계 ' + won(p.totalMedical) + '원\n' +
      '공단 환급 예상 ' + won(p.refundPost) + '원\n' +
      gen.name + ' 실손 청구 예상 ' + won(p.insurancePaid) + '원\n' +
      '최종 내 부담 ' + won(p.finalPay) + '원 (' + pct(p.outOfPocketRate, 1) + ')\n' +
      '계산: ' + (CFG.siteUrl || 'https://ufssdf987-creator.github.io/medical-refund/');
  }

  /* ── 탭 2: 상한액·분위 ───────────────────────────────── */
  function renderCap() {
    var found = S.findBand(state.refPremium, state.refType);
    el.refPremiumBadge.textContent = won(state.refPremium) + '원';
    el.findCap.textContent = won(found.normal);
    el.findSub.textContent = '월 보험료 ' + won(found.monthlyPremium) + '원 · ' +
      (found.type === 'region' ? '지역가입자 세대' : '직장가입자·피부양자') + ' (2025년 진료분 기준)';
    setBadge(el.findBadge, found.label, found.index <= 1 ? 3 : (found.index <= 3 ? 2 : 1));

    el.findRange.textContent = found.upper === null
      ? won(found.lower + 1) + '원 초과'
      : won(found.lower + (found.lower > 0 ? 1 : 0)) + '~' + won(found.upper) + '원';
    el.findNext.textContent = found.upper === null ? '최상위 구간' : won(found.upper - found.monthlyPremium + 1) + '원';
    el.findNursing.textContent = manwon(found.nursing);
    el.findPrev.textContent = manwon(S.bandOf(found.band).prevNormal);

    var ins;
    if (found.type === 'region') {
      ins = '지역가입자는 <strong>세대</strong>가 낸 보험료로 분위를 정합니다. 최저보험료만 내는 세대는 1구간으로 봅니다.';
    } else {
      ins = '직장가입자는 <strong>회사 부담분을 뺀 본인 몫</strong>과 소득월액보험료를 더해 분위를 정합니다. 피부양자는 직장가입자의 보험료를 씁니다.';
    }
    ins += ' 2026년 진료분 기준보험료는 2027년에 확정되므로, 이 값은 짐작용입니다.';
    setInsight(el.findInsight, ins, '');

    /* 상한액 표 */
    var current = state.band;
    var tbody = '';
    function man(v) { return nf.format(Math.round(v / 10000)); }
    S.BANDS.forEach(function (b) {
      tbody += '<tr' + (b.key === current ? ' class="is-now"' : '') + '>' +
        '<th scope="row">' + b.label + '</th>' +
        '<td>' + man(b.normal) + '</td>' +
        '<td>' + man(b.nursing) + '</td>' +
        '<td>' + man(b.prevNormal) + '</td></tr>';
    });
    $('tbody', el.capTable).innerHTML = tbody;

    /* 기준보험료 표 */
    var refBody = '';
    var edges = S.RULES.baseRef;
    S.BANDS.forEach(function (b, i) {
      var up = i < edges.work.length ? edges.work[i] : null;
      var upR = i < edges.region.length ? edges.region[i] : null;
      var cell = up === null ? won(edges.work[i - 1] + 1) + '원 초과'
        : (i === 0 ? won(up) + '원 이하' : won(edges.work[i - 1] + 1) + '~' + won(up) + '원');
      var cellR = upR === null ? won(edges.region[i - 1] + 1) + '원 초과'
        : (i === 0 ? won(upR) + '원 이하' : won(edges.region[i - 1] + 1) + '~' + won(upR) + '원');
      refBody += '<tr><th scope="row">' + b.label + '</th><td>' + cell + '</td><td>' + cellR + '</td></tr>';
    });
    $('tbody', el.refTable).innerHTML = refBody;

    /* 제외 항목 표 */
    var exBody = '';
    S.RULES.excludedFromCap.forEach(function (item) {
      exBody += '<tr><th scope="row">' + item.name + '</th><td>' + item.note + '</td></tr>';
    });
    $('tbody', el.excludeTable).innerHTML = exBody;

    /* 2027년 진료분 상한액 — 고시 전 산식 계산값 (계산 엔진에는 쓰지 않음) */
    if (el.est2027Table) {
      var p27 = S.RULES.pending2027;
      var estBody = '';
      S.BANDS.forEach(function (b) {
        var row = null;
        p27.bands.forEach(function (r) { if (r.key === b.key) row = r; });
        if (!row) return;
        estBody += '<tr><th scope="row">' + b.label + '</th>' +
          '<td>' + man(b.normal) + '</td>' +
          '<td><strong>' + man(row.normal) + '</strong></td>' +
          '<td>' + man(b.nursing) + '</td>' +
          '<td>' + man(row.nursing) + '</td></tr>';
      });
      $('tbody', el.est2027Table).innerHTML = estBody;
      if (el.est2027Note) {
        el.est2027Note.innerHTML = '2027년 진료분 상한액은 <strong>' + p27.status + '</strong>입니다. 위 2027년 칸은 ' +
          '전년도 금액 × (1 + 2026년 전국소비자물가변동률 ' + pct(p27.cpi, 1) + ') 산식에 ' +
          pct(p27.cpi, 1) + '를 넣어 1만원 미만을 버린 <strong>계산값</strong>이며 확정 금액이 아닙니다. ' +
          p27.note;
      }
    }
  }

  function syncCapForm() {
    el.refPremium.value = state.refPremium;
    el.refPremiumBadge.textContent = won(state.refPremium) + '원';
    syncGroup(el.refTypeGroup, 'ref-type', state.refType);
    syncChips('ref', state.refPremium);
  }

  /* ── 탭 3: 실손 세대 비교 ─────────────────────────────── */
  function renderIns() {
    var list = S.compareGenerations(calcInput());
    var best = list.reduce(function (a, b) { return b.finalPay < a.finalPay ? b : a; }, list[0]);
    var current = list.filter(function (g) { return g.key === state.generation; })[0] || list[0];
    var worst = list.reduce(function (a, b) { return b.finalPay > a.finalPay ? b : a; }, list[0]);
    var maxPay = Math.max.apply(null, list.map(function (g) { return g.finalPay; })) || 1;

    var html = '';
    list.forEach(function (g) {
      var cls = [];
      if (g.key === state.generation) cls.push('is-current');
      if (g.key === best.key) cls.push('is-lowest');
      var width = Math.max(2, g.finalPay / maxPay * 100);
      var plan = g.plan;
      html += '<div class="compare-row' + (cls.length ? ' ' + cls.join(' ') : '') + '">' +
        '<div class="compare-top"><span class="compare-name">' + g.name + ' <small>' + g.era + '</small></span>' +
        '<strong>' + won(g.finalPay) + '원</strong></div>' +
        '<div class="compare-bar"><i style="width:' + width.toFixed(1) + '%"></i></div>' +
        '<p class="compare-note">실손 ' + won(g.paid) + '원 · 급여 ' + pct(plan.ins.benefitSelfRate, 0) +
        '· 비급여 ' + pct(plan.ins.nonBenefitSelfRate, 0) + ' 자기부담</p></div>';
    });
    el.cmpRows.innerHTML = html;

    var diff = current.finalPay - best.finalPay;
    var ins;
    if (state.generation === 'g0') {
      ins = '실손에 가입하지 않은 상태입니다. 4세대에 가입했다면 최종 부담이 <strong>' +
        won(best.finalPay) + '원</strong>으로 ' + won(current.finalPay - best.finalPay) + '원 줄어듭니다.';
      setInsight(el.cmpInsight, ins, 'is-warn');
    } else if (diff <= 0) {
      ins = '지금 세대(' + current.name + ')가 가장 유리합니다. 최종 부담 <strong>' + won(current.finalPay) +
        '원</strong>으로, 가장 불리한 ' + worst.name + '보다 ' + won(worst.finalPay - current.finalPay) + '원 적습니다.';
      setInsight(el.cmpInsight, ins, 'is-ok');
    } else {
      ins = '같은 병원비라면 ' + best.name + ' 기준 최종 부담이 <strong>' + won(best.finalPay) + '원</strong>으로, 지금 세대(' +
        current.name + ')보다 ' + won(diff) + '원 적습니다. 세대는 최초 가입일로 정해져 바꿀 수 없지만, ' +
        '보험료 차이까지 감안해 갈아탈지 판단하세요.';
      setInsight(el.cmpInsight, ins, '');
    }
  }

  /* ── 체크리스트 ───────────────────────────────────────── */
  function bindCheckGroup(listSelector, barEl, countEl, resetEl, onEmpty) {
    var list = $(listSelector);
    if (!list) return;
    var boxes = $$('input[type="checkbox"]', list);

    function sync() {
      var done = boxes.filter(function (b) { return b.checked; }).length;
      if (barEl) barEl.style.width = (boxes.length ? done / boxes.length * 100 : 0) + '%';
      if (countEl) countEl.textContent = done + ' / ' + boxes.length;
    }

    boxes.forEach(function (box) {
      var key = box.getAttribute('data-check');
      box.checked = !!state.checks[key];
      box.addEventListener('change', function () {
        if (box.checked) state.checks[key] = true;
        else delete state.checks[key];
        sync();
        persist();
      });
    });
    if (resetEl) {
      resetEl.addEventListener('click', function () {
        boxes.forEach(function (b) {
          b.checked = false;
          delete state.checks[b.getAttribute('data-check')];
        });
        sync();
        persist();
        if (onEmpty) onEmpty();
      });
    }
    sync();
    return sync;
  }

  /* ── 복사·토스트 ─────────────────────────────────────── */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }

  var toastTimer = null;
  function toast(message) {
    clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  function doShare(text) {
    copyText(text).then(function () {
      toast('결과를 복사했어요. 붙여넣기 해 보세요.');
    }).catch(function () {
      toast('복사가 막혔어요. 화면을 길게 눌러 복사해 주세요.');
    });
  }

  /* ── 테마 ─────────────────────────────────────────────── */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    el.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    el.themeBtn.setAttribute('aria-label', theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    var meta = $('meta[name="theme-color"]:not([media])');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070c16' : '#eef2f8');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'dark' : 'light');
    el.themeBtn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = $$('.ad-slot');
    var live = [];
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else if (ads.showPlaceholders) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<span>AD · 광고 영역</span>';
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
      encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      live.forEach(function (ins) {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (e) { /* 광고 차단 등 */ }
      });
    };
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '병원 다녀온 날, 집에서 챙기는 것';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '📦') + '</span>' +
        '<div class="promo-body">' +
        '<p class="promo-name">' + it.name + '</p>' +
        '<p class="promo-meta">' + (it.tag || '') + '</p>' +
        '</div>' +
        '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
        (it.cta || '쿠팡에서 보기') + '</a></div>';
    }).join('');
  }

  /* ── PWA ──────────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS && !standalone) {
      el.installBtn.hidden = false;
      el.installBtn.addEventListener('click', function () {
        toast('Safari 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 열려요.');
      });
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      el.installBtn.hidden = false;
    });
    el.installBtn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () {
        deferred = null;
        el.installBtn.hidden = true;
      });
    });
    window.addEventListener('appinstalled', function () {
      el.installBtn.hidden = true;
      toast('홈 화면에 추가했어요. 앱처럼 열 수 있습니다.');
    });
    if (standalone) el.installBtn.hidden = true;
  }

  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var hadController = !!navigator.serviceWorker.controller;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              toast('새 버전이 준비됐어요. 새로고침하면 적용됩니다.');
            }
          });
        });
      }).catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController) location.reload();
      });
    });
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  function bindCalcEvents() {
    el.bandSelect.addEventListener('change', function () {
      state.band = S.bandOf(el.bandSelect.value).key;
      renderCalc();
      renderCap();
      renderIns();
      saveState();
    });

    el.nursingDays.addEventListener('input', function () {
      state.nursingDays = Math.floor(readNum(el.nursingDays, state.nursingDays, L.days.min, L.days.max));
      syncChips('nursing', state.nursingDays);
      renderCalc();
      renderIns();
      saveState();
    });

    var moneyInputs = ['benefitInpatient', 'benefitOutpatient', 'nbInpatient', 'nbOutpatient', 'excluded', 'prepaid'];
    moneyInputs.forEach(function (key) {
      var input = el[key];
      input.addEventListener('input', function () {
        state[key] = readNum(input, state[key], L.money.min, L.money.max);
        if (key === 'excluded') el.excludedBadge.textContent = wonShort(state.excluded);
        if (key === 'prepaid') el.prepaidBadge.textContent = wonShort(state.prepaid);
        renderCalc();
        renderIns();
        saveState();
      });
    });

    bindGroup(el.genGroup, 'gen', function (v) {
      state.generation = S.genOf(v).key;
      syncCalcForm();
      renderCalc();
      renderIns();
      saveState();
    });
    bindGroup(el.hospitalGroup, 'hospital', function (v) {
      state.hospital = v === 'general' ? 'general' : 'clinic';
      syncCalcForm();
      renderCalc();
      renderIns();
      saveState();
    });
    el.severe.addEventListener('change', function () {
      state.severe = el.severe.checked;
      renderCalc();
      renderIns();
      saveState();
    });

    $$('.chips [data-nursing]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.nursingDays = Number(b.getAttribute('data-nursing'));
        syncCalcForm();
        renderCalc();
        renderIns();
        saveState();
      });
    });

    el.shareCalc.addEventListener('click', function () { doShare(calcShareText()); });

    function goResult() {
      setTab('calc');
      var card = $('#calcResult');
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    el.miniSummary.addEventListener('click', goResult);
    el.miniSummary.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goResult(); }
    });
  }

  function bindCapEvents() {
    el.refPremium.addEventListener('input', function () {
      state.refPremium = readNum(el.refPremium, state.refPremium, L.premium.min, L.premium.max);
      syncChips('ref', state.refPremium);
      renderCap();
      saveState();
    });
    bindGroup(el.refTypeGroup, 'ref-type', function (v) {
      state.refType = v === 'region' ? 'region' : 'work';
      syncCapForm();
      renderCap();
      saveState();
    });
    $$('.chips [data-ref]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.refPremium = Number(b.getAttribute('data-ref'));
        syncCapForm();
        renderCap();
        saveState();
      });
    });
    el.applyBand.addEventListener('click', function () {
      var found = S.findBand(state.refPremium, state.refType);
      state.band = found.band;
      syncCalcForm();
      renderCalc();
      renderCap();
      renderIns();
      saveState();
      setTab('calc');
      toast(found.label + ' 기준으로 계산했어요.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function refresh() {
    syncCalcForm();
    syncCapForm();
    renderCalc();
    renderCap();
    renderIns();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    if (el.dataDate && S.RULES.verifiedAt) el.dataDate.textContent = S.RULES.verifiedAt;
    if (el.appVersion && CFG.version) el.appVersion.textContent = CFG.version;
    initTabs();
    refresh();
    bindCalcEvents();
    bindCapEvents();
    bindCheckGroup('#ckList', el.ckBar, el.ckCount, el.ckReset, function () { toast('체크를 모두 지웠습니다.'); });
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
