/*!
 * app.js — 가전 평수·월 전기료 계산기 화면 (90호 /appliance-pyeong/)
 * 계산은 calc.js(AppliancePyeong)가 하고, 여기서는 저장·입력·표시·SVG를 맡습니다.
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

  var CFG = window.APPLIANCE_PYEONG_CONFIG || {};
  var AP = window.AppliancePyeong;
  if (!AP) return;

  var KEY = CFG.storageKey || 'appliancePyeong.v1';
  var VERSION = CFG.version || '1.0.0';
  var TABS = ['calc', 'guide', 'rate', 'backup'];
  var INPUT_IDS = ['area', 'watt', 'hours', 'days', 'baseUsage'];
  var PYEONG_M2 = AP.RULES.PYEONG_M2;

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
  function blankState() { return { v: 1, calc: AP.blankCalc(), savedAt: 0 }; }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var res = AP.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return blankState();
    } catch (e) { return blankState(); }
  }
  var state = load();
  var ui = { tab: 'calc', supplyRate: 75 };
  var lastCalc = null;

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
    var app = c.appliance;

    $$('#applianceChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-appliance') === app)); });
    $$('#areaUnitChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-unit') === c.areaUnit)); });
    $$('#supplyRateChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-rate')) === ui.supplyRate)); });

    $$('#optChips .chip').forEach(function (b) {
      var mine = b.getAttribute('data-for') === app;
      b.hidden = !mine;
      b.setAttribute('aria-pressed', String(!!c.opt[b.getAttribute('data-opt')]));
    });

    var wattNum = AP.toNum(c.watt);
    $$('#presetChips .chip').forEach(function (b) {
      var mine = b.getAttribute('data-for') === app;
      b.hidden = !mine;
      b.setAttribute('aria-pressed', String(mine && wattNum > 0 && Math.round(wattNum) === Number(b.getAttribute('data-watt'))));
    });

    $$('#loadChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-load')) === c.loadPct)); });
    $$('#saveChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-rate')) === c.saveRate)); });
    $$('#contractChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-contract') === c.contract)); });
    $$('#seasonChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-season') === c.season)); });
    $$('#elecModeChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === c.elecMode)); });
    $$('#tierChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-tier')) === c.tier)); });

    /* 계절별 구간 경계를 1·2·3구간 칩에 반영 */
    var se = AP.ELEC.seasons[c.season] || AP.ELEC.seasons.summer;
    var b0 = se.bounds[0], b1 = se.bounds[1];
    var tierSmall = { 1: '0~' + b0 + ' kWh', 2: b0 + '~' + b1 + ' kWh', 3: b1 + ' kWh 초과' };
    $$('#tierChips .chip').forEach(function (b) {
      var sm = b.querySelector('small');
      if (sm) sm.textContent = tierSmall[b.getAttribute('data-tier')] || '';
    });

    var loadBox = $('loadBox');
    if (loadBox) loadBox.hidden = app !== 'aircon';
    var tierBox = $('tierBox'), baseBox = $('baseUsageBox');
    if (tierBox) tierBox.hidden = c.elecMode !== 'tier';
    if (baseBox) baseBox.hidden = c.elecMode !== 'usage';

    var unitLabel = $('areaUnitLabel');
    if (unitLabel) unitLabel.textContent = c.areaUnit === 'm2' ? '㎡' : '평';

    var optSub = $('optSub');
    if (optSub) {
      optSub.innerHTML = app === 'aircon'
        ? '서향·탑층·큰 창, 주방 연결, 천고가 높으면 필요 <b>냉방면적</b>이 10%씩 커집니다. 침실을 따로 켜면 <b>투인원</b>(거실 스탠드 + 침실 벽걸이)으로 나눠 추천합니다.'
        : (app === 'purifier'
          ? '반려동물·요리·새집·흡연이 있으면 필요 <b>사용면적</b>이 커집니다(표시 사용면적 기준).'
          : '장마철·실내 빨래 건조·지하·반지하는 필요한 <b>일일제습량</b>을 키웁니다.');
    }
  }

  /* 공급면적 → 전용(실사용) 면적 환산 */
  function supplyCalc() {
    var el = $('supplyArea');
    var v = el ? AP.toNum(el.value) : 0;
    if (!(v > 0)) return null;
    var pyeong = v * ui.supplyRate / 100;
    return { supply: v, rate: ui.supplyRate, pyeong: Math.round(pyeong * 10) / 10, m2: Math.round(pyeong * PYEONG_M2 * 10) / 10 };
  }
  function paintSupply() {
    var box = $('supplyResult'), btn = $('supplyApplyBtn');
    var sc = supplyCalc();
    if (box) {
      box.innerHTML = sc
        ? '공급 <b>' + fmtNum(sc.supply, 1) + '평</b> × 전용률 <b>' + sc.rate + '%</b> = 실사용 <b>' + fmtNum(sc.pyeong, 1) + '평 (' + fmtNum(sc.m2, 1) + '㎡)</b>'
        : '공급면적을 입력하면 전용(실사용) 면적을 계산합니다. 예: 공급 25평 × 전용률 75% = 18.8평(62.0㎡)';
    }
    if (btn) btn.disabled = !sc;
  }

  /* ── 결과 ─────────────────────────────────────────────────── */
  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
  }
  function showErrors(r) { return r.errors && r.errors.length ? ' ' + r.errors.join(' ') : ''; }

  function renderSummary(r) {
    var c = state.calc;

    /* ① 추천 적정 용량 */
    if (r.sizingOk && r.sizing) {
      var s = r.sizing;
      var fTxt = s.factorPct > 0 ? ' · 보정 +' + s.factorPct + '%' : ' · 보정 0%';
      setText('recLabel', '추천 적정 용량 · 평형 — ' + s.label);
      setText('recName', s.rec.label);
      setText('recSub', s.rec.detail + ' · ' + s.needText + fTxt +
        (s.applied && s.applied.length ? ' (' + s.applied.map(function (a) { return a.label + ' +' + a.pct + '%'; }).join(', ') + ')' : ''));
    } else {
      setText('recLabel', '추천 적정 용량 · 평형');
      setText('recName', '—');
      setText('recSub', '공간 면적을 입력하면 적정 용량/평형이 여기에 나옵니다.' + showErrors(r));
    }

    /* ② 월 예상 전기료 */
    if (r.elecOk && r.elec) {
      var e = r.elec;
      setText('monthCost', fmtKrw(e.monthCost));
      if (e.mode === 'usage') {
        setText('monthLabel', '월 예상 전기료 — 청구서 추가분 (' + e.seasonLabel + ' · ' + e.applied.afterTierLabel + ')');
        setText('monthSub', '기존 ' + fmtNum(e.applied.baseUsage, 1) + 'kWh → ' + fmtNum(e.applied.afterUsage, 1) + 'kWh · ' +
          e.contractLabel + ' · 청구액 ' + fmtInt(e.applied.baseBill) + '원 → ' + fmtInt(e.applied.afterBill) + '원 차이 (기본요금 포함)');
      } else {
        setText('monthLabel', '월 예상 전기료 — ' + e.tierSel + '구간 단가 기준');
        setText('monthSub', fmtNum(e.kwh, 1) + 'kWh × ' + e.tierSel + '구간 단가 ' + e.applied.unitRate.toFixed(1) + '원/kWh (' + e.contractLabel + ' · ' + e.seasonLabel + ' · 기본요금 제외)');
      }
    } else {
      setText('monthLabel', '월 예상 전기료');
      setText('monthCost', '—');
      setText('monthSub', '소비전력·사용 시간을 입력하면 월 예상 전기료가 여기에 나옵니다.' + showErrors(r));
    }

    /* ③ 인버터·고효율 교체 절약 */
    if (r.elecOk && r.elec) {
      var el = r.elec;
      setText('saveLabel', '인버터·고효율 교체 시 연간 절약 — 절약률 ' + el.savingRate + '%');
      setText('saveYear', fmtSigned(el.savingYear));
      setText('saveSub', '연간 전기료 ' + fmtKrw(el.yearCost) + ' × ' + el.savingRate + '% = 연 ' + fmtNum(el.savingKwhYear, 1) + 'kWh 절감 · 이미 인버터·1등급이면 0원');
    } else {
      setText('saveLabel', '인버터·고효율 교체 시 연간 절약');
      setText('saveYear', '—');
      setText('saveSub', '절약률을 고르면 연간 예상 절약액이 여기에 나옵니다.');
    }

    /* KPI */
    if (r.elecOk && r.elec) {
      var e2 = r.elec;
      setText('kpiKwh', fmtNum(e2.kwh, 1) + 'kWh');
      setText('kpiKwhSub', '하루 ' + fmtNum(e2.dailyKwh, 1) + 'kWh' + (c.appliance === 'aircon' ? ' · 부하 ' + e2.loadPct + '%' : ''));
      setText('kpiDay', fmtKrw(e2.dayCost));
      setText('kpiYear', fmtKrw(e2.yearCost));
      setText('kpiUnit', fmtNum(e2.avgRate, 1) + '원');
      setText('kpiUnitSub', e2.mode === 'usage' ? '추가분 평균 단가' : e2.tierSel + '구간 단가');
    } else {
      ['kpiKwh', 'kpiDay', 'kpiYear', 'kpiUnit'].forEach(function (id) { setText(id, '—'); });
      setText('kpiKwhSub', '하루 사용량');
      setText('kpiUnitSub', '추가분 기준');
    }
    if (r.sizingOk && r.sizing) {
      var s2 = r.sizing;
      setText('kpiNeed', fmtNum(s2.need, 1) + (s2.needUnit === 'L' ? 'L' : '㎡'));
      setText('kpiNeedSub', '보정 ' + (s2.factorPct > 0 ? '+' + s2.factorPct + '%' : '0%'));
      setText('kpiNext', s2.nextUp ? s2.nextUp.label : '—', 'is-small');
    } else {
      setText('kpiNeed', '—');
      setText('kpiNeedSub', '보정 0%');
      setText('kpiNext', '—', 'is-small');
    }

    /* 인사이트·경고 */
    var insight = $('summaryInsight');
    if (insight) {
      if (r.notes && r.notes.length) {
        insight.hidden = false;
        insight.innerHTML = r.notes.slice(0, 2).map(function (n) { return esc(n); }).join('<br>');
      } else {
        insight.hidden = true;
        insight.textContent = '';
      }
    }
    var wl = $('summaryWarnings');
    if (wl) {
      if (r.warnings && r.warnings.length) {
        wl.hidden = false;
        wl.innerHTML = r.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      } else {
        wl.hidden = true;
        wl.innerHTML = '';
      }
    }

    /* 계산식 줄 */
    var ff = $('formulaFine');
    if (ff) {
      if (r.elecOk && r.elec) {
        var e3 = r.elec;
        ff.textContent = '계산식: 월 사용량 = ' + fmtInt(e3.watt) + 'W' + (c.appliance === 'aircon' ? ' × 부하율 ' + e3.loadPct + '%' : '') +
          ' × ' + fmtNum(e3.hours, 1) + '시간 × ' + fmtNum(e3.days, 1) + '일 ÷ 1000 = ' + fmtNum(e3.kwh, 1) + 'kWh. ' +
          (e3.mode === 'usage'
            ? '추가분 = 청구액(기존 ' + fmtNum(e3.applied.baseUsage, 1) + ' + ' + fmtNum(e3.kwh, 1) + 'kWh) − 청구액(기존) — 기본요금 점프·구간 분할 포함.'
            : '구간 단가 = (전력량요금 + 기후환경요금 9원 + 연료비조정 5원) × (1 + 부가세 10% + 기금 2.7%) — 기본요금 제외.') +
          ' 1평 = 3.3058㎡.';
      } else {
        ff.textContent = '계산식: 월 사용량(kWh) = 소비전력(W) ÷ 1000 × 인버터 부하율 × 하루 사용 시간 × 월 가동 일수. 1평 = 3.3058㎡. 구간 단가 = (전력량요금 + 기후환경요금 9원 + 연료비조정 5원) × (1 + 부가세 10% + 기금 2.7%).';
      }
    }

    /* 면적 단위 변환 줄 */
    var ac = $('areaConvert');
    if (ac) {
      if (r.area && r.area.ok) {
        ac.textContent = fmtNum(r.area.m2, 2) + '㎡ = ' + fmtNum(r.area.pyeong, 1) + '평' +
          (c.areaUnit === 'pyeong' ? ' (평으로 입력 중)' : ' (㎡로 입력 중)');
      } else {
        ac.textContent = '평이나 ㎡를 입력하면 다른 단위로 바로 바뀝니다. 예: 17평 = 56.2㎡';
      }
    }

    /* 필요 용량 줄 */
    var nl = $('needLine');
    if (nl) {
      if (r.sizingOk && r.sizing) {
        var s3 = r.sizing;
        nl.innerHTML = '실사용 <b>' + fmtNum(s3.areaPyeong, 1) + '평 (' + fmtNum(s3.areaM2, 1) + '㎡)</b>' +
          (s3.factorPct > 0 ? ' × 보정 <b>+' + s3.factorPct + '%</b>' : ' × 보정 0%') +
          ' → <b>' + esc(s3.needText) + '</b> → <b>' + esc(s3.rec.label) + '</b>';
      } else {
        nl.textContent = '면적을 입력하면 보정 후 필요 용량이 여기에 표시됩니다.';
      }
    }
  }

  /* ── 평수별 적정 용량 게이지 (순수 SVG) ───────────────────── */
  function gaugeModel(appliance) {
    var A = AP.APPLIANCES, slots = [];
    if (appliance === 'aircon') {
      A.aircon.wall.forEach(function (c) { slots.push({ m2: c.m2, label: c.label.replace('평형', ''), kind: 'wall' }); });
      A.aircon.stand.forEach(function (c) { slots.push({ m2: c.m2, label: c.label.replace('평형', ''), kind: 'stand' }); });
      slots.push({ m2: 115.7, label: '투인원', kind: 'zone' });
      return { slots: slots, unit: '㎡', unitName: '냉방면적' };
    }
    if (appliance === 'purifier') {
      A.purifier.classes.forEach(function (c) { slots.push({ m2: c.m2, label: String(c.m2), kind: 'single' }); });
      slots.push({ m2: 220, label: '2대+', kind: 'zone' });
      return { slots: slots, unit: '㎡', unitName: '사용면적' };
    }
    A.dehumidifier.classes.forEach(function (c) { slots.push({ m2: c.L, label: String(c.L), kind: 'single' }); });
    slots.push({ m2: 26, label: '24L+', kind: 'zone' });
    return { slots: slots, unit: 'L', unitName: '일일제습량' };
  }
  function locateNeed(need, slots) {
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      if (s.kind === 'zone') {
        var prevZ = slots[i - 1].m2;
        if (need > prevZ) {
          var fr = (need - prevZ) / Math.max(1e-9, s.m2 - prevZ);
          return { idx: i, frac: clamp01(0.08, 0.92, fr) };
        }
      } else if (need <= s.m2 + 1e-9) {
        var prev = i === 0 ? 0 : slots[i - 1].m2;
        var f = (need - prev) / Math.max(1e-9, s.m2 - prev);
        return { idx: i, frac: clamp01(0.08, 0.92, f) };
      }
    }
    return { idx: slots.length - 1, frac: 0.5 };
  }

  function buildGaugeSvg(sizing) {
    var model = gaugeModel(sizing.appliance);
    var slots = model.slots;
    var N = slots.length;
    var W = 340, H = 92, x0 = 6, usable = W - 12, slotW = usable / N;
    var barY = 30, barH = 26;
    var loc = locateNeed(sizing.need, slots);
    var parts = [];
    parts.push('<svg class="chart-svg gauge-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' +
      esc(model.unitName + ' 평수별 적정 용량 게이지 — 필요 ' + fmtNum(sizing.need, 1) + model.unit + ', 추천 ' + sizing.rec.label) + '">');

    for (var i = 0; i < N; i++) {
      var x = x0 + i * slotW;
      var on = i === loc.idx;
      var isZone = slots[i].kind === 'zone';
      parts.push('<rect class="gseg' + (on ? ' is-pick' : '') + '" x="' + (x + 1).toFixed(1) + '" y="' + barY + '" width="' + (slotW - 2).toFixed(1) + '" height="' + barH + '" rx="4"></rect>');
      var fs = isZone ? 6.6 : 8.2;
      if (slots[i].label.length >= 4) fs = Math.min(fs, 7.2);
      parts.push('<text class="gseg-text' + (on ? ' is-pick' : '') + '" x="' + (x + slotW / 2).toFixed(1) + '" y="' + (barY + barH / 2 + 2.9).toFixed(1) + '" text-anchor="middle" font-size="' + fs + '">' + esc(slots[i].label) + '</text>');
    }

    var mx = x0 + (loc.idx + loc.frac) * slotW;
    parts.push('<line class="gneed-line" x1="' + mx.toFixed(1) + '" y1="19" x2="' + mx.toFixed(1) + '" y2="' + (barY - 2) + '"></line>');
    parts.push('<line class="gneed-line" x1="' + mx.toFixed(1) + '" y1="' + (barY + barH + 2) + '" x2="' + mx.toFixed(1) + '" y2="' + (barY + barH + 8) + '"></line>');
    parts.push('<circle class="gneed-dot" cx="' + mx.toFixed(1) + '" cy="19" r="3.4"></circle>');
    var anchor = mx < 62 ? 'start' : (mx > 278 ? 'end' : 'middle');
    var tx = anchor === 'start' ? Math.max(4, mx - 2) : (anchor === 'end' ? Math.min(W - 4, mx + 2) : mx);
    parts.push('<text class="gneed-text" x="' + tx.toFixed(1) + '" y="12" text-anchor="' + anchor + '">필요 ' + fmtNum(sizing.need, 1) + model.unit + '</text>');

    parts.push('<text class="gaxis-text" x="' + x0 + '" y="' + (barY + barH + 18) + '">작은 용량</text>');
    parts.push('<text class="gaxis-text" x="' + (W - x0) + '" y="' + (barY + barH + 18) + '" text-anchor="end">큰 용량 (' + model.unit + ')</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  function renderGauge(r) {
    var box = $('gaugeBox'), note = $('gaugeNote'), sub = $('gaugeSub');
    if (!box) return;
    if (!r.sizingOk || !r.sizing) {
      box.innerHTML = '<p class="bars-empty">공간 면적을 입력하면 적정 용량 게이지가 그려집니다.</p>';
      if (note) note.textContent = '';
      if (sub) sub.textContent = '면적을 입력하면 보정 후 필요 용량의 위치와 추천 구간을 막대로 보여 줍니다.';
      return;
    }
    var s = r.sizing;
    box.innerHTML = buildGaugeSvg(s);
    if (sub) {
      sub.textContent = s.label + ' · ' + (s.appliance === 'aircon'
        ? '왼쪽부터 벽걸이 5.7~10평형, 스탠드 15~25평형, 투인원(82.6㎡ 초과) 순서입니다.'
        : (s.appliance === 'purifier'
          ? '왼쪽부터 표시 사용면적 21.5~150㎡급, 150㎡ 초과(2대 이상) 순서입니다.'
          : '왼쪽부터 일일제습량 10~22L, 22L 초과(24L 이상) 순서입니다.'));
    }
    if (note) {
      note.textContent = s.needText + ' → ' + s.rec.label + ' (' + s.rec.detail + ')' +
        (s.nextUp ? ' · 여유 있게 ' + s.nextUp.label : '');
    }
  }

  /* ── 누진 1·2·3구간 비교 막대 (순수 SVG) ─────────────────── */
  function focusTierOf(e) {
    if (e.mode !== 'usage') return e.tierSel;
    var m = /^([123])구간$/.exec(e.applied.afterTierLabel || '');
    return m ? Number(m[1]) : 0; /* 슈퍼유저 등이면 강조 없음 */
  }

  function buildTierSvg(e) {
    var W = 340, H = 142;
    var costs = e.tierCosts;
    var maxCost = Math.max(costs[0].cost, costs[1].cost, costs[2].cost, 1);
    var actual = e.mode === 'usage' ? e.monthCost : null;
    var focusTier = focusTierOf(e);
    var barX = 64, barW = 172, barH = 18;
    var parts = [];
    parts.push('<svg class="chart-svg tier-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="누진 1·2·3구간 월 전기료 비교 막대 — ' +
      '1구간 ' + fmtKrw(costs[0].cost) + ', 2구간 ' + fmtKrw(costs[1].cost) + ', 3구간 ' + fmtKrw(costs[2].cost) + '">');

    if (e.mode === 'usage') {
      parts.push('<text class="tbar-actual-text" x="6" y="12">실제 청구서 추가분 ' + fmtKrw(e.monthCost) + ' (기존 ' + fmtNum(e.applied.baseUsage, 1) + ' → ' + fmtNum(e.applied.afterUsage, 1) + 'kWh)</text>');
    } else {
      parts.push('<text class="tbar-note" x="6" y="12">선택: ' + e.tierSel + '구간 · 단가 ' + e.applied.unitRate.toFixed(1) + '원/kWh (초록색 막대)</text>');
    }

    for (var i = 0; i < 3; i++) {
      var y = 22 + i * 36;
      var on = focusTier === i + 1;
      var c = costs[i];
      var w = Math.max(2, barW * c.cost / maxCost);
      parts.push('<text class="tbar-label' + (on ? ' is-on' : '') + '" x="6" y="' + (y + 13) + '">' + (i + 1) + '구간</text>');
      parts.push('<text class="tbar-note" x="6" y="' + (y + 25) + '">' + c.unitRate.toFixed(1) + '원/kWh</text>');
      parts.push('<rect class="tbar-bg" x="' + barX + '" y="' + y + '" width="' + barW + '" height="' + barH + '" rx="5"></rect>');
      parts.push('<rect class="tbar-fill' + (on ? ' is-on' : '') + '" x="' + barX + '" y="' + y + '" width="' + w.toFixed(1) + '" height="' + barH + '" rx="5"></rect>');
      parts.push('<text class="tbar-val' + (on ? ' is-on' : '') + '" x="' + (barX + barW + 8) + '" y="' + (y + 13) + '">' + fmtKrw(c.cost) + '</text>');
    }

    if (actual !== null) {
      var ax = barX + barW * Math.max(0, Math.min(1, actual / maxCost));
      parts.push('<line class="tbar-actual" x1="' + ax.toFixed(1) + '" y1="18" x2="' + ax.toFixed(1) + '" y2="128"></line>');
    }
    parts.push('<text class="tbar-note" x="6" y="137">' + fmtNum(e.kwh, 1) + 'kWh · ' + e.seasonLabel + '(' + e.bounds[0] + ' / ' + e.bounds[1] + 'kWh) · ' + e.contractLabel + ' · 기본요금 별도</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  function renderTierChart(r) {
    var box = $('tierBarBox'), note = $('tierChartNote'), table = $('tierTable');
    if (!box) return;
    if (!r.elecOk || !r.elec) {
      box.innerHTML = '<p class="bars-empty">소비전력과 사용 시간을 입력하면 구간별 비교 막대가 그려집니다.</p>';
      if (note) note.textContent = '';
      if (table) table.innerHTML = '';
      return;
    }
    var e = r.elec;
    box.innerHTML = buildTierSvg(e);
    var t1 = e.tierCosts[0].cost, t2 = e.tierCosts[1].cost, t3 = e.tierCosts[2].cost;
    if (note) {
      note.textContent = e.mode === 'usage'
        ? '실제 추가분은 ' + fmtKrw(e.monthCost) + ' — 기존 청구액 ' + fmtInt(e.applied.baseBill) + '원 → ' + fmtInt(e.applied.afterBill) + '원 (' + e.applied.afterTierLabel + '). 막대 3개는 같은 사용량을 각 구간 단가로 얹었을 때의 참고값입니다.'
        : '선택한 ' + e.tierSel + '구간 기준 ' + fmtKrw(e.monthCost) + ' — 1구간 ' + fmtKrw(t1) + ' / 2구간 ' + fmtKrw(t2) + ' / 3구간 ' + fmtKrw(t3) + '. 실제 청구서는 기존 사용량에 따라 구간이 섞입니다.';
    }
    if (table) {
      var focus = focusTierOf(e);
      var rows = e.tierCosts.map(function (c) {
        var cur = focus === c.tier ? ' class="is-current"' : '';
        return '<tr' + cur + '><td>' + c.tier + '구간' + (focus === c.tier ? ' <span class="tip-cur">' + (e.mode === 'usage' ? '추가 후' : '선택') + '</span>' : '') + '</td><td>' + c.unitRate.toFixed(1) + '원</td><td><b>' + fmtInt(c.cost) + '원</b></td><td>' + (c.cost - t1 > 0 ? '+' : '') + fmtInt(c.cost - t1) + '원</td></tr>';
      }).join('');
      table.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">구간별 1kWh 단가와 월 전기료</caption>' +
        '<thead><tr><th scope="col">구간</th><th scope="col">1kWh 단가</th><th scope="col">월 전기료</th><th scope="col">1구간 대비</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="table-note">1kWh 단가 = (전력량요금 + 기후환경요금 9원 + 연료비조정 5원) × (1 + 부가세 10% + 기금 2.7%). ' +
        e.seasonLabel + ' 구간 경계는 ' + e.bounds[0] + ' / ' + e.bounds[1] + 'kWh이고, 기본요금은 별도입니다.' +
        (e.mode === 'usage' ? ' 실제 추가분 ' + fmtInt(e.monthCost) + '원은 기존 사용량을 더해 ' + e.applied.afterTierLabel + '까지 나눠 계산한 값입니다.' : '') + '</p>';
    }
  }

  /* ── 4. 백업·공유 ─────────────────────────────────────────── */
  function buildShareText() {
    var r = lastCalc || AP.calc(state.calc);
    if (!r.sizingOk && !r.elecOk) return '면적과 소비전력을 입력하면 요약이 여기에 표시됩니다.';
    var lines = [];
    lines.push('❄️ 가전 평수·월 전기료 계산 (' + (CFG.verifiedAt || '2026-12-30') + ' 기준)');
    if (r.sizingOk && r.sizing) {
      var s = r.sizing;
      lines.push('· ' + s.label + ' 추천: ' + s.rec.label + ' (' + s.rec.detail + ' · ' + s.needText +
        (s.factorPct > 0 ? ' · 보정 +' + s.factorPct + '%' : '') + ')');
    }
    if (r.elecOk && r.elec) {
      var e = r.elec;
      lines.push('· 월 사용량 ' + fmtNum(e.kwh, 1) + 'kWh (소비전력 ' + fmtInt(e.watt) + 'W' + (r.applied === 'aircon' ? ' × 부하율 ' + e.loadPct + '%' : '') +
        ' × ' + fmtNum(e.hours, 1) + '시간 × ' + fmtNum(e.days, 1) + '일)');
      lines.push('· 월 예상 전기료: ' + fmtKrw(e.monthCost) + ' (' + (e.mode === 'usage'
        ? '기존 ' + fmtNum(e.applied.baseUsage, 1) + '→' + fmtNum(e.applied.afterUsage, 1) + 'kWh · ' + e.applied.afterTierLabel + ' 청구서 추가분'
        : e.tierSel + '구간 단가 ' + e.applied.unitRate.toFixed(1) + '원/kWh') + ')');
      lines.push('· 연간 전기료 ' + fmtKrw(e.yearCost) + ' · 1·2·3구간 비교: ' + fmtInt(e.tierCosts[0].cost) + ' / ' + fmtInt(e.tierCosts[1].cost) + ' / ' + fmtInt(e.tierCosts[2].cost) + '원');
      lines.push('· 교체 절약(절약률 ' + e.savingRate + '%): 연 ' + fmtSigned(e.savingYear) + ' (' + fmtNum(e.savingKwhYear, 1) + 'kWh)');
    }
    lines.push(CFG.siteUrl || 'https://ufssdf987-creator.github.io/appliance-pyeong/');
    return lines.join('\n');
  }

  function renderBackup(r) {
    if (r.sizingOk && r.sizing) {
      setText('shareAmount', r.sizing.rec.label);
      setText('shareRec', r.sizing.rec.label, 'is-brand is-small');
    } else {
      setText('shareAmount', '—');
      setText('shareRec', '—', 'is-brand is-big');
    }
    if (r.elecOk && r.elec) {
      setText('shareSub', fmtNum(r.elec.kwh, 1) + 'kWh · 월 ' + fmtKrw(r.elec.monthCost) + ' · 연 ' + fmtKrw(r.elec.yearCost) + ' · 절약 연 ' + fmtSigned(r.elec.savingYear));
      setText('shareMonth', fmtKrw(r.elec.monthCost));
      setText('shareSave', fmtSigned(r.elec.savingYear));
    } else {
      setText('shareSub', '면적과 소비전력을 입력하면 요약이 여기에 나옵니다.');
      setText('shareMonth', '—');
      setText('shareSave', '—');
    }
    setText('shareText', buildShareText());
    setText('backupSaved', state.savedAt ? fmtDateTime(state.savedAt) : '—');
  }

  /* ── 평수별 가이드 표 ─────────────────────────────────────── */
  function guideTableHtml(appliance) {
    var rows = AP.guideRows(appliance).map(function (x) {
      return '<tr><td>' + x.pyeong + '평</td><td>' + fmtNum(x.m2, 1) + '㎡</td><td><b>' + esc(x.label) + '</b></td><td>' + esc(x.detail) + '</td></tr>';
    }).join('');
    var head = appliance === 'dehumidifier'
      ? '<tr><th scope="col">평수</th><th scope="col">면적</th><th scope="col">추천 제습량</th><th scope="col">기준</th></tr>'
      : '<tr><th scope="col">평수</th><th scope="col">실사용 ㎡</th><th scope="col">추천</th><th scope="col">기준</th></tr>';
    return '<table class="data-table data-table--cmp"><caption class="sr-only">' + appliance + ' 평수별 추천</caption><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';
  }
  function initGuide() {
    var a = $('guideAirconTable'), p = $('guidePurifierTable'), d = $('guideDehumidifierTable'), conv = $('conversionTable');
    if (a) a.innerHTML = guideTableHtml('aircon');
    if (p) p.innerHTML = guideTableHtml('purifier');
    if (d) d.innerHTML = guideTableHtml('dehumidifier');
    if (conv) {
      var rows = [];
      for (var i = 1; i <= 20; i++) {
        var j = i + 20;
        rows.push('<tr><td>' + i + '평</td><td>' + fmtNum(i * PYEONG_M2, 1) + '㎡</td><td>' + j + '평</td><td>' + fmtNum(j * PYEONG_M2, 1) + '㎡</td></tr>');
      }
      conv.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">평과 제곱미터 환산표</caption>' +
        '<thead><tr><th scope="col">평</th><th scope="col">㎡</th><th scope="col">평</th><th scope="col">㎡</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>' +
        '<p class="table-note">1평 = 400/121㎡ = 3.3058㎡, 1㎡ = 0.3025평. 예: 84㎡(공급 25평형) ≈ 25.4평, 59㎡(공급 18평형) ≈ 17.8평.</p>';
    }
  }

  function renderAll() {
    var r = AP.calc(state.calc);
    lastCalc = r;
    paintChips();
    renderSummary(r);
    renderGauge(r);
    renderTierChart(r);
    renderBackup(r);
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || 0;
    paintInputs();
    paintChips();
    paintSupply();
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
    toast('예시: 17평 · 주방 연결 · 스탠드 18평 2,100W · 하루 8시간 · 기존 250kWh(여름)');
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
  function initInputs() {
    var main = $('main');
    if (!main) return;
    main.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.id) return;
      if (t.id === 'supplyArea') { paintSupply(); return; }
      if (INPUT_IDS.indexOf(t.id) < 0) return;
      state.calc[t.id] = pkFormatInput(t);
      save();
      renderAll();
    });

    $$('#applianceChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.appliance = b.getAttribute('data-appliance');
        save();
        renderAll();
      });
    });

    $$('#areaUnitChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var unit = b.getAttribute('data-unit') === 'm2' ? 'm2' : 'pyeong';
        if (unit === state.calc.areaUnit) return;
        var cur = AP.toNum(state.calc.area);
        if (cur > 0) {
          var next = unit === 'm2' ? cur * PYEONG_M2 : cur / PYEONG_M2;
          var rounded = unit === 'm2' ? Math.round(next * 100) / 100 : Math.round(next * 100) / 100;
          state.calc.area = String(rounded);
          var el = $('area');
          if (el) el.value = String(rounded);
        }
        state.calc.areaUnit = unit;
        save();
        renderAll();
      });
    });

    $$('#supplyRateChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.supplyRate = Number(b.getAttribute('data-rate')) || 75;
        paintChips();
        paintSupply();
      });
    });

    var applyBtn = $('supplyApplyBtn');
    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        var sc = supplyCalc();
        if (!sc) { toast('공급면적을 먼저 입력하세요'); return; }
        state.calc.areaUnit = 'pyeong';
        state.calc.area = String(sc.pyeong);
        var el = $('area');
        if (el) el.value = String(sc.pyeong);
        save();
        renderAll();
        toast('공급 ' + fmtNum(sc.supply, 1) + '평 × 전용률 ' + sc.rate + '% = ' + fmtNum(sc.pyeong, 1) + '평을 넣었습니다');
      });
    }

    $$('#optChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.hidden) return;
        var key = b.getAttribute('data-opt');
        state.calc.opt[key] = !state.calc.opt[key];
        save();
        renderAll();
      });
    });

    $$('#presetChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.hidden) return;
        var w = b.getAttribute('data-watt');
        state.calc.watt = w;
        var el = $('watt');
        if (el) el.value = w;
        save();
        renderAll();
        toast('참고 예시 ' + fmtInt(Number(w)) + 'W를 넣었습니다 — 내 제품 소비전력으로 바꿔 보세요');
      });
    });

    $$('#loadChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.loadPct = Number(b.getAttribute('data-load')) || 50;
        save();
        renderAll();
      });
    });
    $$('#saveChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.saveRate = Number(b.getAttribute('data-rate')) || 30;
        save();
        renderAll();
      });
    });
    $$('#contractChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.contract = b.getAttribute('data-contract') === 'high' ? 'high' : 'low';
        save();
        renderAll();
      });
    });
    $$('#seasonChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.season = b.getAttribute('data-season');
        save();
        renderAll();
      });
    });
    $$('#elecModeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.elecMode = b.getAttribute('data-mode') === 'usage' ? 'usage' : 'tier';
        save();
        renderAll();
      });
    });
    $$('#tierChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.calc.tier = Number(b.getAttribute('data-tier')) || 2;
        save();
        renderAll();
      });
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
    downloadFile('appliance-pyeong-backup-' + stamp + '.json', JSON.stringify(AP.toBackup(state), null, 2), 'application/json');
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
    initGuide();
    paintInputs();
    paintChips();
    paintSupply();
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
