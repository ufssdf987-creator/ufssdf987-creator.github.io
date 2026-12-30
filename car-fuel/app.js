/*!
 * app.js — 주유·연비·유지비 계산기 화면 (100호 /car-fuel/)
 * 계산은 calc.js(CarFuel)가 하고, 여기서는 저장·입력·표시·SVG를 맡습니다.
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

  var CFG = window.CAR_FUEL_CONFIG || {};
  var AP = window.CarFuel;
  if (!AP) return;

  var KEY = CFG.storageKey || 'carFuel.v1';
  var VERSION = CFG.version || '1.0.0';
  var RULES = AP.RULES;
  var TABS = ['trip', 'log', 'care', 'backup'];
  var TRIP_IDS = ['distance', 'efficiency', 'price', 'toll', 'riders'];
  var LOG_MONEY_IDS = ['logAmount', 'logPrice', 'logOdo'];

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDateTime(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtInt(n) { return AP.fmtInt(n); }
  function fmtKrw(n) { return AP.fmtKrw(n); }
  function fmtNum(v, d) { return AP.fmtNum(v, d); }
  function fmtFixed(v, d) {
    var n = Number(v);
    if (!isFinite(n)) return '—';
    var fixed = n.toFixed(d === undefined ? 2 : d);
    var parts = fixed.split('.');
    return fmtInt(parts[0]) + (parts.length > 1 ? '.' + parts[1] : '');
  }
  function fmtFixed2(v) { return fmtFixed(v, 2); }

  /* ── 상태 ─────────────────────────────────────────────────── */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return AP.defaultState();
      var res = AP.parseBackup(raw);
      if (res.ok && res.data) return res.data;
      return AP.defaultState();
    } catch (e) { return AP.defaultState(); }
  }
  var state = load();
  var ui = { tab: 'trip', logEditId: null, logMetric: 'kmPerL' };
  var lastTrip = null;
  var lastLog = null;
  var lastCare = null;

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
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2400);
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
    if (TABS.indexOf(tab) < 0) tab = 'trip';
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

  /* ── 공용 표시 도우미 ─────────────────────────────────────── */
  function setText(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    if (cls !== undefined) el.className = cls;
  }
  function showInsight(id, lines) {
    var el = $(id);
    if (!el) return;
    if (lines && lines.length) {
      el.hidden = false;
      el.innerHTML = lines.slice(0, 4).map(function (n) { return esc(n); }).join('<br>');
    } else {
      el.hidden = true;
      el.textContent = '';
    }
  }
  function showWarnings(id, arr) {
    var el = $(id);
    if (!el) return;
    if (arr && arr.length) {
      el.hidden = false;
      el.innerHTML = arr.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
    } else {
      el.hidden = true;
      el.innerHTML = '';
    }
  }

  /* ══════════════════ 1. 주유비 계산 ══════════════════ */
  function paintTripInputs() {
    TRIP_IDS.forEach(function (id) {
      var el = $(id);
      if (el) el.value = state.trip[id] || '';
    });
  }
  function paintTripChips() {
    var tr = state.trip;
    var fuel = AP.fuelOf(tr.fuel);
    $$('#fuelChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-fuel') === tr.fuel));
    });
    $$('#modeChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-mode') === 'round') === !!tr.roundTrip));
    });
    $$('#splitChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String((b.getAttribute('data-split') === '1') === !!tr.split));
    });
    var box = $('ridersBox');
    if (box) box.hidden = !tr.split;

    var effLabel = $('effLabel'), effUnit = $('effUnit');
    if (effLabel) effLabel.innerHTML = '연비 <span class="opt">(' + fuel.effUnit + ')</span>';
    if (effUnit) effUnit.textContent = fuel.effUnit;
    var priceLabel = $('priceLabel'), priceUnit = $('priceUnit');
    if (priceLabel) priceLabel.innerHTML = '유종 단가 <span class="opt">(원/' + fuel.volUnit + ')</span>';
    if (priceUnit) priceUnit.textContent = '원/' + fuel.volUnit;
    var effEl = $('efficiency'), priceEl = $('price');
    if (effEl) effEl.placeholder = String(fuel.eff);
    if (priceEl) priceEl.placeholder = String(fuel.price);
  }

  function renderTrip() {
    paintTripChips();
    var r = AP.tripCalc(state.trip);
    lastTrip = r;

    setText('tripMainLabel', '총 주유비 (' + (r.roundTrip ? '왕복' : '편도') + ')');
    setText('tripQtyLabel', '필요 ' + (r.isEv ? '충전량' : '연료량'));
    setText('tripShareLabel', r.split ? 'N빵 1인당 (' + r.riders + '명)' : 'N빵 1인당');

    if (r.ok) {
      setText('tripMainValue', fmtKrw(r.total), 'triple-value');
      setText('tripMainSub', '연료비 ' + fmtInt(r.fuelCost) + '원 + 통행료 ' + fmtInt(r.tollTotal) + '원 · ' +
        (r.roundTrip ? '왕복' : '편도') + ' ' + fmtNum(r.km, 2) + 'km');
      setText('tripQtyValue', fmtFixed2(r.fuelQty) + ' ' + r.volUnit, 'triple-value triple-value--money');
      setText('tripQtySub', (r.roundTrip ? '왕복 ' : '') + fmtNum(r.km, 2) + 'km ÷ ' + fmtNum(r.efficiency, 2) + ' ' + r.effUnit +
        ' × ' + fmtInt(r.price) + '원/' + r.volUnit);

      if (r.split) {
        setText('tripShareValue', fmtKrw(r.perPerson), 'triple-value triple-value--save');
        setText('tripShareSub', r.riders + '명 기준 · 1인당 ' + fmtInt(r.perPerson) + '원' +
          (r.remainder > 0 ? ' · 나머지 ' + fmtInt(r.remainder) + '원은 운전자 부담(운전자 ' + fmtInt(r.driverShare) + '원)' : ' · 나머지 0원(딱 나눠짐)'));
      } else {
        setText('tripShareValue', '—', 'triple-value triple-value--save');
        setText('tripShareSub', '‘동승자와 N빵’을 켜면 1인당 부담이 여기에 나옵니다. (4명이면 1인당 ' + fmtInt(Math.floor(r.total / 4)) + '원)');
      }

      setText('kpiOneWay', fmtKrw(r.totalOne));
      setText('kpiRound', fmtKrw(r.totalRound));
      setText('kpiPerKm', fmtInt(Math.round(r.costPerKm)) + '원');
      setText('kpiPer100', fmtInt(Math.round(r.per100km)) + '원');
      setText('kpiToll', fmtKrw(r.tollTotal));
      setText('kpiTollSub', r.roundTrip ? '편도 1회 ' + fmtInt(r.tollOne) + '원 × 2' : '편도 1회 기준');
      setText('kpiPerPerson', r.split ? fmtKrw(r.perPerson) : '혼자 전액');
      setText('kpiPerPersonSub', r.split ? (r.riders + '명 기준 · 나머지 ' + fmtInt(r.remainder) + '원 운전자') : 'N빵을 켜면 표시');

      $('tripLine').innerHTML = '연료비 = ' + (r.roundTrip ? '왕복 ' : '') + fmtNum(r.km, 2) + 'km ÷ ' + fmtNum(r.efficiency, 2) + ' ' +
        r.effUnit + ' × ' + fmtInt(r.price) + '원/' + r.volUnit + ' = <strong>' + fmtInt(r.fuelCost) + '원</strong>' +
        (r.tollTotal > 0 ? ' · 통행료 <strong>' + fmtInt(r.tollTotal) + '원</strong>' : ' · 통행료 없음') +
        ' → 총 <strong>' + fmtInt(r.total) + '원</strong> (' + (r.roundTrip ? '왕복' : '편도') + ')';

      var notes = [];
      notes.push('편도 ' + fmtNum(r.distance, 2) + 'km: 연료 ' + fmtInt(r.fuelCostOne) + '원' + (r.tollOneTotal > 0 ? ' + 통행료 ' + fmtInt(r.tollOneTotal) + '원' : '') +
        ' = ' + fmtInt(r.totalOne) + '원 · 왕복 ' + fmtNum(r.distance * 2, 2) + 'km: 연료 ' + fmtInt(r.fuelCostRound) + '원' +
        (r.tollRoundTotal > 0 ? ' + 통행료 ' + fmtInt(r.tollRoundTotal) + '원' : '') + ' = ' + fmtInt(r.totalRound) + '원');
      notes = notes.concat(r.notes);
      showInsight('tripInsight', notes);
      showWarnings('tripWarnings', r.warnings);

      var ff = $('tripFormulaFine');
      if (ff) {
        ff.textContent = '계산식: 필요 연료량 ' + fmtFixed2(r.fuelQty) + r.volUnit + ' = ' + (r.roundTrip ? '왕복 ' : '') + fmtNum(r.km, 2) +
          'km ÷ ' + fmtNum(r.efficiency, 2) + r.effUnit + ' · 연료비 ' + fmtInt(r.fuelCost) + '원 = ' + fmtFixed2(r.fuelQty) + r.volUnit + ' × ' +
          fmtInt(r.price) + '원 · 총 주유비 ' + fmtInt(r.total) + '원 = 연료비 ' + fmtInt(r.fuelCost) + '원 + 통행료 ' + fmtInt(r.tollTotal) + '원.';
      }
    } else {
      var msg = r.empty ? '거리·연비·단가를 입력하면 총 주유비가 여기에 나옵니다.' : ('입력값을 확인하세요. ' + (r.errors || []).join(' '));
      setText('tripMainValue', '—', 'triple-value');
      setText('tripMainSub', msg);
      setText('tripQtyValue', '—', 'triple-value triple-value--money');
      setText('tripQtySub', '주행거리 ÷ 연비로 계산한 필요 연료량입니다.');
      setText('tripShareValue', '—', 'triple-value triple-value--save');
      setText('tripShareSub', '‘동승자와 N빵’을 켜면 1인당 부담이 여기에 나옵니다.');
      ['kpiOneWay', 'kpiRound', 'kpiPerKm', 'kpiPer100', 'kpiToll', 'kpiPerPerson'].forEach(function (id) { setText(id, '—'); });
      setText('kpiTollSub', '선택 모드 기준');
      setText('kpiPerPersonSub', '혼자 부담');
      $('tripLine').textContent = r.empty ? '거리·연비·단가를 입력하면 주유비 계산 근거가 여기에 표시됩니다.' : msg;
      showInsight('tripInsight', []);
      showWarnings('tripWarnings', r.warnings);
      var ff2 = $('tripFormulaFine');
      if (ff2) ff2.textContent = '계산식: 필요 연료량 = 주행거리 ÷ 연비, 연료비 = 주행거리 ÷ 연비 × 단가(원 단위 반올림), 총 주유비 = 연료비 + 통행료. 왕복이면 주행거리·통행료를 2배로 계산합니다.';
    }
  }

  /* ══════════════════ 2. 실연비 기록 ══════════════════ */
  function logUnitWords() {
    var kwh = state.log.unit === 'kWh';
    return {
      vol: kwh ? 'kWh' : 'L',
      qty: kwh ? '충전량' : '주유량',
      eff: kwh ? '전비' : '실연비',
      effUnit: kwh ? 'km/kWh' : 'km/L'
    };
  }

  function paintLogUnitLabels() {
    var w = logUnitWords();
    var count = state.log.records.length;
    setText('logCount', count + '건');
    setText('logAvgLabel', '평균 ' + w.eff + ' (풀투풀)');
    setText('kpiLogVolumeLabel', '누적 ' + w.qty);
    var lp = $('logPriceLabel'), lpu = $('logPriceUnit');
    if (lp) lp.innerHTML = '단가 <span class="opt">(원/' + w.vol + ')</span>';
    if (lpu) lpu.textContent = '원/' + w.vol;
    var lpIn = $('logPrice');
    if (lpIn) lpIn.placeholder = String(state.trip.price || AP.RULES.fuels.gasoline.price);
  }

  function renderLogSummary(lg) {
    var w = logUnitWords();
    paintLogUnitLabels();

    if (lg.avgKmPerL !== null) {
      setText('logAvgValue', fmtNum(lg.avgKmPerL, 1) + ' ' + w.effUnit, 'triple-value');
      setText('logAvgSub', '총 ' + fmtInt(lg.totalDistance) + 'km ÷ ' + fmtFixed2(lg.intervalLiters) + w.vol + ' · 구간 ' + lg.validCount + '회');
    } else {
      setText('logAvgValue', '—', 'triple-value');
      setText('logAvgSub', lg.count === 1
        ? '기록 1건은 기준점입니다 — 한 번 더 기록하면 실연비가 계산됩니다.'
        : '주유 기록을 2번 이상 넣으면 실연비가 계산됩니다.');
    }
    if (lg.latest && lg.latest.valid) {
      setText('logLatestValue', fmtNum(lg.latest.kmPerL, 1) + ' ' + w.effUnit, 'triple-value triple-value--money');
      setText('logLatestSub', lg.latest.date + ' · ' + fmtInt(lg.latest.dist) + 'km ÷ ' + fmtFixed2(lg.latest.liters) + w.vol +
        ' · ' + fmtInt(Math.round(lg.latest.kmCost)) + '원/km');
    } else {
      setText('logLatestValue', '—', 'triple-value triple-value--money');
      setText('logLatestSub', '가장 최근 두 기록 사이의 ' + w.eff + '입니다.');
    }
    setText('logMonthLabel', '최근 달 주유비 (월간 유지비)');
    if (lg.latestMonth) {
      setText('logMonthValue', fmtKrw(lg.latestMonthAmount), 'triple-value triple-value--save');
      setText('logMonthSub', lg.latestMonth + ' · ' + lg.monthly[0].count + '회 · 월평균 ' + fmtKrw(Math.round(lg.monthlyAvg)) + ' (' + lg.monthly.length + '개월)');
    } else {
      setText('logMonthValue', '—', 'triple-value triple-value--save');
      setText('logMonthSub', '기록이 있는 가장 최근 달의 주유 금액 합계입니다.');
    }

    setText('kpiLogKmCost', lg.avgKmCost !== null ? fmtNum(lg.avgKmCost, 1) + '원/km' : '—');
    setText('kpiLogDistance', lg.totalDistance > 0 ? fmtInt(lg.totalDistance) + 'km' : '—');
    setText('kpiLogSpend', lg.totalAmountAll > 0 ? fmtKrw(lg.totalAmountAll) : '—');
    setText('kpiLogSpendSub', lg.count ? '기록 전체 ' + lg.count + '건' : '기록 전체');
    setText('kpiLogVolume', lg.totalLitersAll > 0 ? fmtFixed2(lg.totalLitersAll) + ' ' + w.vol : '—');
    setText('kpiLogVolumeSub', lg.count ? '기록 전체 ' + lg.count + '건' : '기록 전체');
    setText('kpiLogPrice', lg.avgPrice !== null ? fmtInt(Math.round(lg.avgPrice)) + '원/' + w.vol : '—');
    setText('kpiLogPriceSub', lg.validCount ? '구간 가중 평균' : '구간 가중 평균');
    setText('kpiLogMonthAvg', lg.monthly.length ? fmtKrw(Math.round(lg.monthlyAvg)) : '—');
    setText('kpiLogMonthAvgSub', lg.monthly.length ? lg.monthly.length + '개월 기록 기준' : '기록 있는 달 기준');

    var notes = [], warns = [];
    if (lg.validCount >= 1) {
      notes.push('평균 ' + fmtNum(lg.avgKmPerL, 1) + w.effUnit + ' · 최고 ' + fmtNum(lg.best.kmPerL, 1) + ' (' + lg.best.date + ') · 최저 ' +
        fmtNum(lg.worst.kmPerL, 1) + ' (' + lg.worst.date + ')');
      if (lg.validCount >= 2 && lg.latest && lg.latest.valid) {
        var d = lg.latest.kmPerL - lg.avgKmPerL;
        notes.push('최근 구간(' + lg.latest.date + ')은 평균보다 ' + fmtNum(Math.abs(d), 1) + w.effUnit + (d >= 0 ? ' 높습니다' : ' 낮습니다') + '.');
      }
    } else if (lg.count === 1) {
      notes.push('기록 1건은 기준점입니다. 다음 주유를 기록하면 첫 구간 실연비가 계산됩니다.');
    }
    if (lg.count >= 2 && lg.validCount < lg.intervals.length) {
      warns.push('같은 누적 주행거리의 기록이 있어 일부 구간을 실연비 계산에서 뺐습니다.');
    }
    showInsight('logInsight', notes);
    showWarnings('logWarnings', warns);
  }

  /* ── 추세 그래프 (순수 SVG) ─────────────────────────────────── */
  function chartValueText(v, metric) {
    return metric === 'kmPerL' ? fmtNum(v, 1) : fmtInt(Math.round(v)) + '원';
  }
  function buildLogChartSvg(lg, metric, unitEff) {
    var pts = [];
    for (var i = 0; i < lg.intervals.length; i++) {
      var iv = lg.intervals[i];
      if (!iv.valid) continue;
      pts.push({ date: iv.date, value: metric === 'kmPerL' ? iv.kmPerL : iv.kmCost });
    }
    if (!pts.length) return null;
    var avg = metric === 'kmPerL' ? lg.avgKmPerL : lg.avgKmCost;

    var W = 340, H = 210, padL = 48, padR = 20, padT = 28, padB = 30;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var vals = pts.map(function (p) { return p.value; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (avg !== null) { min = Math.min(min, avg); max = Math.max(max, avg); }
    var span = max - min;
    var padVal = span === 0 ? Math.max(max * 0.08, metric === 'kmPerL' ? 1 : 10) : span * 0.22;
    var yMin = Math.max(0, min - padVal);
    var yMax = max + padVal;
    var yOf = function (v) { return padT + plotH * (1 - (v - yMin) / (yMax - yMin)); };
    var xOf = function (idx) { return pts.length === 1 ? padL + plotW / 2 : padL + plotW * idx / (pts.length - 1); };
    var parts = [];
    var aria = '실연비 추세 그래프 — 구간 ' + pts.length + '개, 평균 ' + (avg !== null ? chartValueText(avg, metric) : '—') +
      (metric === 'kmPerL' ? unitEff : '원/km');
    parts.push('<svg class="chart-svg mpg-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(aria) + '">');

    for (var g = 0; g <= 2; g++) {
      var gv = yMin + (yMax - yMin) * g / 2;
      var gy = yOf(gv);
      parts.push('<line class="grid-line" x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '"></line>');
      parts.push('<text class="axis-text" x="' + (padL - 6) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end">' + esc(chartValueText(gv, metric)) + '</text>');
    }

    if (avg !== null) {
      var ay = yOf(avg);
      parts.push('<line class="avg-line" x1="' + padL + '" y1="' + ay.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + ay.toFixed(1) + '"></line>');
      parts.push('<text class="avg-text" x="' + (W - padR) + '" y="' + (ay - 5).toFixed(1) + '" text-anchor="end">평균 ' + esc(chartValueText(avg, metric)) + '</text>');
    }

    if (pts.length >= 2) {
      var poly = pts.map(function (p, idx) { return xOf(idx).toFixed(1) + ',' + yOf(p.value).toFixed(1); }).join(' ');
      parts.push('<polyline class="line-mpg" points="' + poly + '"></polyline>');
    }
    for (var j = 0; j < pts.length; j++) {
      var cx = xOf(j), cy = yOf(pts[j].value);
      parts.push('<circle class="dot-mpg' + (j === pts.length - 1 ? ' dot-last' : '') + '" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (j === pts.length - 1 ? 4.2 : 3.2) + '"></circle>');
    }

    /* 마지막 점 값 라벨 */
    var lx = xOf(pts.length - 1), ly = yOf(pts[pts.length - 1].value);
    var anchor = pts.length === 1 ? 'middle' : 'end';
    var tx = pts.length === 1 ? lx : Math.min(W - padR, lx + 4);
    var ty;
    if (pts.length === 1) ty = ly - 10 < 12 ? ly + 16 : ly - 10;
    else ty = (ly + 18 <= H - padB) ? ly + 16 : ly - 10;
    parts.push('<text class="point-text" x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(chartValueText(pts[pts.length - 1].value, metric)) + '</text>');

    /* x축 날짜 라벨: 처음·끝(2개 이상일 때 가운데도) */
    function dateLabel(d) { return d ? d.slice(5).replace('-', '/') : ''; }
    if (pts.length === 1) {
      parts.push('<text class="axis-text" x="' + xOf(0).toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle">' + esc(dateLabel(pts[0].date)) + '</text>');
    } else {
      parts.push('<text class="axis-text" x="' + padL + '" y="' + (H - padB + 16) + '" text-anchor="start">' + esc(dateLabel(pts[0].date)) + '</text>');
      parts.push('<text class="axis-text" x="' + (W - padR) + '" y="' + (H - padB + 16) + '" text-anchor="end">' + esc(dateLabel(pts[pts.length - 1].date)) + '</text>');
      if (pts.length >= 5) {
        var mid = Math.floor((pts.length - 1) / 2);
        parts.push('<text class="axis-text" x="' + xOf(mid).toFixed(1) + '" y="' + (H - padB + 16) + '" text-anchor="middle">' + esc(dateLabel(pts[mid].date)) + '</text>');
      }
    }
    parts.push('</svg>');
    return parts.join('');
  }

  function paintMetricChips() {
    $$('#metricChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-metric') === ui.logMetric));
    });
  }

  function renderLogChart(lg) {
    var w = logUnitWords();
    paintMetricChips();
    var metric = ui.logMetric;
    var box = $('logChartBox'), note = $('logChartNote'), table = $('logChartTable');
    if (!box) return;

    var seriesTxt = metric === 'kmPerL' ? ('구간 ' + w.eff) : '구간 km당 비용';
    setText('chartLegendSeries', seriesTxt);
    setText('chartLegendAvg', metric === 'kmPerL' ? '평균선 (' + fmtNum(lg.avgKmPerL !== null ? lg.avgKmPerL : 0, 1) + ')' : ('평균선 (' + (lg.avgKmCost !== null ? fmtInt(Math.round(lg.avgKmCost)) : '—') + '원/km)'));
    setText('logChartTitle', w.eff + ' 추세 그래프');
    setText('logChartSub', metric === 'kmPerL'
      ? '주유 구간별 ' + w.eff + '(' + w.effUnit + ')와 평균선입니다. 점이 평균선 위면 평소보다 연료가 적게 들었던 구간입니다.'
      : '주유 구간별 km당 비용(원/km)과 평균선입니다. 점이 평균선 아래면 연료비가 적게 든 구간입니다.');

    var svg = buildLogChartSvg(lg, metric, w.effUnit);
    if (!svg) {
      box.innerHTML = '<p class="bars-empty">주유 기록을 2번 이상 넣으면 ' + w.eff + ' 추세 그래프가 그려집니다.</p>';
      setText('logChartNote', '');
      if (table) table.innerHTML = '<p class="bars-empty">기록이 2건 이상이면 구간별 표가 표시됩니다.</p>';
      return;
    }
    box.innerHTML = svg;
    var nt = '구간 ' + lg.validCount + '회 · 평균 ' + fmtNum(lg.avgKmPerL, 1) + w.effUnit + ' · 최고 ' + fmtNum(lg.best.kmPerL, 1) + ' (' + lg.best.date + ') · 최저 ' + fmtNum(lg.worst.kmPerL, 1) + ' (' + lg.worst.date + ')';
    setText('logChartNote', nt);

    if (table) {
      var rows = lg.intervals.map(function (iv) {
        var isBase = false; // intervals only start at 2nd record
        var kp = iv.valid ? fmtNum(iv.kmPerL, 1) + ' ' + w.effUnit : '—';
        var kc = iv.valid ? fmtInt(Math.round(iv.kmCost)) + '원' : '—';
        return '<tr' + (iv.valid ? '' : ' class="is-loss"') + '><td>' + esc(iv.date) + '</td><td>' + fmtInt(iv.dist) + 'km</td><td>' +
          fmtFixed2(iv.liters) + w.vol + '</td><td>' + fmtInt(iv.amount) + '원</td><td>' + kp + '</td><td>' + kc + '</td></tr>';
      }).join('');
      var base = lg.records[0];
      var baseRow = '<tr><td>' + esc(base.date) + '</td><td>기준점</td><td>' + fmtFixed2(base.amount / base.price) + w.vol + '</td><td>' +
        fmtInt(base.amount) + '원</td><td>—</td><td>—</td></tr>';
      table.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">주유 구간별 주행거리·주유량·주유비·실연비·km당 비용</caption>' +
        '<thead><tr><th scope="col">날짜</th><th scope="col">구간 거리</th><th scope="col">' + w.qty + '</th><th scope="col">주유 금액</th><th scope="col">' + w.eff + '</th><th scope="col">km당</th></tr></thead><tbody>' +
        baseRow + rows + '</tbody></table>' +
        '<p class="table-note">첫 기록은 기준점입니다. 구간 실연비 = (이번 누적 km − 직전 누적 km) ÷ (이번 주유 금액 ÷ 이번 단가).</p>';
    }
  }

  function renderLogList(lg) {
    var box = $('logList');
    if (!box) return;
    var w = logUnitWords();
    if (!lg.count) {
      box.innerHTML = '<li class="record-empty">아직 주유 기록이 없습니다. 위 ‘주유 기록 추가’에 첫 기록(주유 금액·단가·누적 주행거리)을 넣어 보세요. ‘예시 채우기’로 5건을 채워 볼 수도 있습니다.</li>';
      setText('logListMeta', '');
      return;
    }
    var byId = {};
    for (var i = 0; i < lg.intervals.length; i++) byId[lg.intervals[i].id] = lg.intervals[i];
    var desc = lg.records.slice().sort(function (a, b) {
      if (b.odo !== a.odo) return b.odo - a.odo;
      return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0);
    });
    var rows = desc.map(function (rec) {
      var iv = byId[rec.id];
      var liters = rec.amount / rec.price;
      var isBase = !iv;
      var mpgTxt, mpgCls;
      if (isBase) { mpgTxt = '기준점(첫 기록)'; mpgCls = 'record-mpg is-base'; }
      else if (iv.valid) { mpgTxt = fmtNum(iv.kmPerL, 1) + ' ' + w.effUnit; mpgCls = 'record-mpg'; }
      else { mpgTxt = '구간 계산 불가'; mpgCls = 'record-mpg is-low'; }
      var meta = '누적 ' + fmtInt(rec.odo) + 'km';
      if (iv) meta += ' · 구간 ' + fmtInt(iv.dist) + 'km · ' + fmtInt(Math.round(iv.kmCost)) + '원/km';
      else meta += ' · ' + w.qty + ' ' + fmtFixed2(liters) + w.vol;
      return '<li class="record-item">' +
        '<div class="record-top"><span class="record-date">' + esc(rec.date) + '</span><span class="' + mpgCls + '">' + esc(mpgTxt) + '</span></div>' +
        '<p class="record-main"><b>' + fmtInt(rec.amount) + '원</b> · ' + fmtFixed2(liters) + w.vol + ' · ' + fmtInt(rec.price) + '원/' + w.vol + '</p>' +
        '<p class="record-meta">' + meta + '</p>' +
        '<div class="record-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-log-edit="' + esc(rec.id) + '">수정</button>' +
          '<button type="button" class="btn btn-secondary btn-sm btn-danger" data-log-del="' + esc(rec.id) + '">삭제</button>' +
        '</div></li>';
    });
    box.innerHTML = rows.join('');
    setText('logListMeta', lg.count + '건 · 주행거리순');
  }

  function renderLogMonthly(lg) {
    var box = $('logMonthlyTable');
    if (!box) return;
    var w = logUnitWords();
    if (!lg.monthly.length) {
      box.innerHTML = '<p class="bars-empty">기록이 쌓이면 달별 주유비가 표시됩니다.</p>';
      return;
    }
    var rows = lg.monthly.map(function (m) {
      return '<tr><td><b>' + esc(m.month) + '</b></td><td>' + m.count + '회</td><td>' + fmtFixed2(m.liters) + w.vol + '</td><td>' + fmtInt(m.amount) + '원</td></tr>';
    }).join('');
    box.innerHTML = '<table class="data-table data-table--cmp"><caption class="sr-only">월별 주유비(월간 유지비) 표</caption>' +
      '<thead><tr><th scope="col">월</th><th scope="col">주유</th><th scope="col">' + w.qty + '</th><th scope="col">주유비</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function renderLog() {
    var lg = AP.calcLog(state.log.records, state.log.unit);
    lastLog = lg;
    $$('#unitChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-unit') === state.log.unit));
    });
    renderLogSummary(lg);
    renderLogChart(lg);
    renderLogList(lg);
    renderLogMonthly(lg);
  }

  /* ── 기록 폼 ──────────────────────────────────────────────── */
  function updateLitersHint() {
    var el = $('logLitersHint');
    if (!el) return;
    var w = logUnitWords();
    var amtEl = $('logAmount'), prEl = $('logPrice');
    var amt = AP.toInt(pkRawNum(amtEl ? amtEl.value : ''));
    var pr = AP.toInt(pkRawNum(prEl ? prEl.value : ''));
    if (amt > 0 && pr > 0) {
      el.innerHTML = w.qty + ' 자동 계산: <strong>' + fmtInt(amt) + '원 ÷ ' + fmtInt(pr) + '원/' + w.vol + ' = ' + fmtFixed2(amt / pr) + ' ' + w.vol + '</strong>';
    } else {
      el.textContent = '금액과 단가를 넣으면 ' + w.qty + '(' + w.vol + ')이 자동으로 역산됩니다.';
    }
  }
  function hideLogFormError() {
    var eb = $('logFormError');
    if (eb) { eb.hidden = true; eb.innerHTML = ''; }
  }
  function showLogFormError(msg) {
    var eb = $('logFormError');
    if (eb) { eb.hidden = false; eb.innerHTML = '<li>' + esc(msg) + '</li>'; }
  }
  function resetLogForm() {
    ui.logEditId = null;
    var d = $('logDate');
    if (d) d.value = todayStr();
    ['logAmount', 'logOdo'].forEach(function (id) { var el = $(id); if (el) el.value = ''; });
    var p = $('logPrice');
    if (p) p.value = state.trip.price || '';
    setText('logSubmit', '기록 추가');
    var cancel = $('logCancel');
    if (cancel) cancel.hidden = true;
    setText('logEditMeta', '');
    hideLogFormError();
    updateLitersHint();
  }
  function resetLogFormSoft() {
    /* 예시·가져오기 뒤: 수정 상태만 풀고 날짜는 오늘로 */
    ui.logEditId = null;
    var p = $('logPrice');
    if (p) p.value = state.trip.price || '';
    setText('logSubmit', '기록 추가');
    var cancel = $('logCancel');
    if (cancel) cancel.hidden = true;
    setText('logEditMeta', '');
    hideLogFormError();
    updateLitersHint();
  }

  function submitLog(e) {
    if (e) e.preventDefault();
    var dateEl = $('logDate'), amtEl = $('logAmount'), prEl = $('logPrice'), odoEl = $('logOdo');
    var cand = {
      date: dateEl ? dateEl.value : '',
      amount: pkRawNum(amtEl ? amtEl.value : ''),
      price: pkRawNum(prEl ? prEl.value : ''),
      odo: pkRawNum(odoEl ? odoEl.value : '')
    };
    var res = AP.validateRecord(state.log.records, cand, ui.logEditId);
    if (!res.ok) { showLogFormError(res.error || '입력값을 확인하세요.'); return; }
    hideLogFormError();
    var editing = ui.logEditId;
    if (editing) {
      var list = state.log.records.map(function (r) {
        if (r.id !== editing) return r;
        return { id: r.id, date: res.record.date, amount: String(res.record.amount), price: String(res.record.price), odo: String(res.record.odo) };
      });
      state.log.records = AP.sanitizeLog({ unit: state.log.unit, records: list }).records;
      toast('주유 기록을 수정했습니다');
    } else {
      var id = 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
      state.log.records.push({ id: id, date: res.record.date, amount: String(res.record.amount), price: String(res.record.price), odo: String(res.record.odo) });
      state.log.records = AP.sanitizeLog({ unit: state.log.unit, records: state.log.records }).records;
      toast('주유 기록을 추가했습니다 — ' + logUnitWords().eff + '가 갱신됐어요');
    }
    resetLogForm();
    save();
    renderAll();
  }

  function startEditLog(id) {
    var rec = null;
    for (var i = 0; i < state.log.records.length; i++) if (state.log.records[i].id === id) rec = state.log.records[i];
    if (!rec) return;
    ui.logEditId = id;
    if ($('logDate')) $('logDate').value = rec.date;
    if ($('logAmount')) $('logAmount').value = rec.amount;
    if ($('logPrice')) $('logPrice').value = rec.price;
    if ($('logOdo')) $('logOdo').value = rec.odo;
    setText('logSubmit', '수정 저장');
    var cancel = $('logCancel');
    if (cancel) cancel.hidden = false;
    setText('logEditMeta', '수정 중: ' + rec.date + ' · ' + fmtInt(rec.amount) + '원');
    hideLogFormError();
    updateLitersHint();
    var form = $('logForm');
    if (form && form.scrollIntoView) {
      try { form.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e2) { form.scrollIntoView(); }
    }
  }

  function deleteLog(id) {
    var rec = null;
    for (var i = 0; i < state.log.records.length; i++) if (state.log.records[i].id === id) rec = state.log.records[i];
    if (!rec) return;
    if (!window.confirm(rec.date + ' · ' + fmtInt(rec.amount) + '원 기록을 삭제할까요?')) return;
    state.log.records = state.log.records.filter(function (r) { return r.id !== id; });
    if (ui.logEditId === id) resetLogForm();
    save();
    renderAll();
    toast('주유 기록을 삭제했습니다');
  }

  /* ══════════════════ 3. 소모품 체크 ══════════════════ */
  function careItemHtml(cat) {
    var k = cat.key;
    return '<details class="care-item" data-key="' + k + '" data-status="none">' +
      '<summary>' +
        '<span class="care-emoji" aria-hidden="true">' + cat.emoji + '</span>' +
        '<span class="care-title"><b>' + esc(cat.name) + '</b><small class="care-next">마지막 교체를 입력해 주세요</small></span>' +
        '<span class="badge care-badge">미입력</span>' +
      '</summary>' +
      '<div class="care-body">' +
        '<ul class="care-facts">' +
          '<li class="care-kmline">다음 교체 거리: <b>—</b></li>' +
          '<li class="care-dateline">다음 교체일: <b>—</b></li>' +
          '<li class="care-bar"><i></i></li>' +
        '</ul>' +
        '<div class="fields care-fields">' +
          '<div class="field"><label>마지막 교체 km<span class="opt"> (계기판)</span><input type="text" inputmode="numeric" data-pk-money="int" data-care-key="' + k + '" data-care-field="lastKm" placeholder="예: 36000" autocomplete="off"></label></div>' +
          '<div class="field"><label>마지막 교체일<input type="date" data-care-key="' + k + '" data-care-field="lastDate"></label></div>' +
          '<div class="field"><label>권장 주기 km<span class="opt"> (0이면 km 기준 없음)</span><input type="text" inputmode="numeric" data-pk-money="int" data-care-key="' + k + '" data-care-field="intervalKm" placeholder="' + cat.intervalKm + '" autocomplete="off"></label></div>' +
          '<div class="field"><label>권장 주기 개월<span class="opt"> (0이면 날짜 기준 없음)</span><input type="text" inputmode="numeric" data-pk-money="int" data-care-key="' + k + '" data-care-field="intervalMonths" placeholder="' + cat.intervalMonths + '" autocomplete="off"></label></div>' +
        '</div>' +
        '<div class="care-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-care-done="' + k + '">오늘 교체함 (현재 km·오늘 날짜)</button>' +
        '</div>' +
        '<p class="care-hint">' + esc(cat.hint) + '</p>' +
      '</div>' +
    '</details>';
  }
  function buildCareList() {
    var box = $('careList');
    if (!box) return;
    box.innerHTML = RULES.careItems.map(careItemHtml).join('');
  }
  function paintCareInputs() {
    var odoEl = $('careOdo');
    if (odoEl) odoEl.value = state.care.odo || '';
    RULES.careItems.forEach(function (cat) {
      var item = state.care.items[cat.key] || {};
      $$('[data-care-key="' + cat.key + '"]').forEach(function (inp) {
        var f = inp.getAttribute('data-care-field');
        if (f === 'lastDate') inp.value = item.lastDate || '';
        else inp.value = item[f] || '';
      });
    });
  }
  function statusLabel(s) {
    return s === 'urgent' ? '급함' : (s === 'soon' ? '임박' : (s === 'ok' ? '여유' : '미입력'));
  }
  function ddayText(days) {
    if (days === null || days === undefined) return '—';
    if (days > 0) return 'D-' + days;
    if (days === 0) return 'D-Day';
    return 'D+' + Math.abs(days);
  }
  function kmLeftText(km) {
    if (km === null || km === undefined) return '—';
    if (km > 0) return fmtInt(km) + 'km 남음';
    if (km === 0) return '0km (오늘 도달)';
    return fmtInt(Math.abs(km)) + 'km 초과';
  }
  function kmLeftHtml(km) {
    var cls = km <= 0 ? 'is-urgent' : (km <= RULES.soonKm ? 'is-soon' : 'is-ok');
    return '<span class="' + cls + '">' + esc(kmLeftText(km)) + '</span>';
  }
  function ddayHtml(days) {
    var cls = days <= 0 ? 'is-urgent' : (days <= RULES.soonDays ? 'is-soon' : 'is-ok');
    return '<span class="' + cls + '">' + esc(ddayText(days)) + '</span>';
  }
  function careTopBits(it) {
    var bits = [];
    if (it.daysLeft !== null) bits.push(ddayText(it.daysLeft) + ' (' + it.nextDate + ')');
    if (it.kmLeft !== null) bits.push(fmtInt(it.kmLeft) + 'km 남음 (' + fmtInt(it.nextKm) + 'km)');
    return bits.join(' · ');
  }
  function careTopBitsShare(it) {
    var bits = [];
    if (it.daysLeft !== null) bits.push(ddayText(it.daysLeft) + ' · ' + it.nextDate);
    if (it.kmLeft !== null) bits.push(fmtInt(it.kmLeft) + 'km 남음');
    if (it.status !== 'ok' && it.status !== 'soon' && it.status !== 'urgent') bits.push(statusLabel(it.status));
    return bits.join(' · ');
  }

  function renderCare() {
    var c = AP.calcCare({ odo: state.care.odo, today: todayStr(), items: state.care.items });
    lastCare = c;
    setText('careTodayMeta', '오늘 ' + (c.today || todayStr()) + ' 기준');

    var sm = $('careSummary');
    if (sm) {
      sm.innerHTML = '급함 <strong class="is-urgent">' + c.counts.urgent + '</strong> · 임박 <strong class="is-soon">' + c.counts.soon +
        '</strong> · 여유 <strong class="is-ok">' + c.counts.ok + '</strong> · 미입력 <strong>' + c.counts.none + '</strong>' +
        (c.odoGiven ? ' · 현재 <strong>' + fmtInt(c.odo) + 'km</strong>' : ' · 현재 누적 주행거리를 입력하면 km 기준도 함께 봅니다');
    }
    if (c.top) {
      showInsight('careTop', ['가장 먼저 챙길 항목: ' + c.top.name + ' — ' + careTopBits(c.top) + ' [' + statusLabel(c.top.status) + ']']);
    } else {
      showInsight('careTop', []);
    }

    c.items.forEach(function (it) {
      var el = document.querySelector('.care-item[data-key="' + it.key + '"]');
      if (!el) return;
      el.setAttribute('data-status', it.status);
      var badge = el.querySelector('.care-badge');
      if (badge) badge.textContent = statusLabel(it.status);

      var parts = [];
      if (it.nextKm !== null) parts.push('다음 ' + fmtInt(it.nextKm) + 'km');
      if (it.nextDate !== null) parts.push(it.nextDate + ' (' + ddayText(it.daysLeft) + ')');
      var nextEl = el.querySelector('.care-next');
      if (nextEl) nextEl.textContent = parts.length ? parts.join(' · ') : '마지막 교체를 입력해 주세요';

      var kmLine = el.querySelector('.care-kmline');
      if (kmLine) {
        if (it.nextKm !== null) {
          kmLine.innerHTML = '다음 교체 거리: <b>' + fmtInt(it.nextKm) + 'km</b>' + (it.kmLeft !== null ? ' — ' + kmLeftHtml(it.kmLeft) : ' — 현재 km를 입력하면 남은 거리가 표시됩니다');
        } else {
          kmLine.innerHTML = '다음 교체 거리: <b>—</b> <span class="opt">(마지막 교체 km를 입력하면 계산)</span>';
        }
      }
      var dateLine = el.querySelector('.care-dateline');
      if (dateLine) {
        if (it.nextDate !== null) {
          dateLine.innerHTML = '다음 교체일: <b>' + it.nextDate + '</b>' + (it.daysLeft !== null ? ' — ' + ddayHtml(it.daysLeft) : '');
        } else {
          dateLine.innerHTML = '다음 교체일: <b>—</b> <span class="opt">(마지막 교체일을 입력하면 계산)</span>';
        }
      }
      var bar = el.querySelector('.care-bar i');
      var wrap = el.querySelector('.care-bar');
      if (wrap && bar) {
        if (it.usagePct === null) { wrap.hidden = true; bar.style.width = '0%'; }
        else {
          wrap.hidden = false;
          var pct = Math.max(0, Math.min(100, Math.round(it.usagePct * 100)));
          bar.style.width = pct + '%';
        }
      }
    });
  }

  function careDone(key) {
    var cat = null;
    for (var i = 0; i < RULES.careItems.length; i++) if (RULES.careItems[i].key === key) cat = RULES.careItems[i];
    if (!cat) return;
    var item = state.care.items[key];
    if (!item) return;
    var odo = AP.nonNegInt(state.care.odo);
    if (state.care.odo && odo >= 0) item.lastKm = String(odo);
    else item.lastKm = '';
    item.lastDate = todayStr();
    paintCareInputs();
    save();
    renderCare();
    renderBackup();
    toast(cat.name + ': 오늘 교체로 기록했습니다' + (state.care.odo ? ' (현재 ' + fmtInt(odo) + 'km)' : ' — 현재 주행거리를 먼저 입력하면 km도 함께 저장됩니다'));
  }

  function careOdoSync() {
    var lg = AP.calcLog(state.log.records, state.log.unit);
    if (!lg.count) { toast('주유 기록이 없습니다. ‘실연비 기록’ 탭에서 먼저 기록하세요'); return; }
    var maxOdo = lg.records[lg.records.length - 1].odo;
    state.care.odo = String(maxOdo);
    paintCareInputs();
    save();
    renderCare();
    renderBackup();
    toast('주유 기록의 최신 누적 주행거리 ' + fmtInt(maxOdo) + 'km를 넣었습니다');
  }

  /* ══════════════════ 4. 백업·공유 ══════════════════ */
  function currentCare() {
    return lastCare || AP.calcCare({ odo: state.care.odo, today: todayStr(), items: state.care.items });
  }
  function buildShareText() {
    var w = logUnitWords();
    var t = lastTrip || AP.tripCalc(state.trip);
    var lg = lastLog || AP.calcLog(state.log.records, state.log.unit);
    var c = currentCare();
    var lines = [];
    lines.push('🚗 주유·연비·유지비 요약 (' + (CFG.verifiedAt || '2026-12-30') + ' 기준)');
    if (t.ok) {
      lines.push('· 주행: ' + (t.roundTrip ? '왕복' : '편도') + ' ' + fmtNum(t.km, 2) + 'km · ' + t.fuelLabel + ' ' + fmtInt(t.price) + '원/' + t.volUnit + ' · 연비 ' + fmtNum(t.efficiency, 2) + t.effUnit);
      lines.push('· 주유비: 연료 ' + fmtInt(t.fuelCost) + '원 + 통행료 ' + fmtInt(t.tollTotal) + '원 = ' + fmtInt(t.total) + '원 (편도 ' + fmtInt(t.totalOne) + '원 · 왕복 ' + fmtInt(t.totalRound) + '원)');
      lines.push('· 필요 ' + (t.isEv ? '충전량' : '연료량') + ' ' + fmtFixed2(t.fuelQty) + t.volUnit + ' · 100km당 연료비 ' + fmtInt(Math.round(t.per100km)) + '원 · km당 ' + fmtInt(Math.round(t.costPerKm)) + '원');
      if (t.split) lines.push('· N빵: ' + t.riders + '명 → 1인당 ' + fmtInt(t.perPerson) + '원' + (t.remainder > 0 ? ' (나머지 ' + fmtInt(t.remainder) + '원은 운전자 부담 → 운전자 ' + fmtInt(t.driverShare) + '원)' : ' (나머지 0원)'));
      else lines.push('· N빵: 혼자 부담');
    } else {
      lines.push('· 주유비: 거리·연비·단가를 입력하면 계산됩니다');
    }
    if (lg.avgKmPerL !== null) {
      lines.push('· ' + w.eff + ': 평균 ' + fmtNum(lg.avgKmPerL, 1) + w.effUnit + ' (최근 ' + fmtNum(lg.latest.kmPerL, 1) + w.effUnit + ') · 평균 ' + fmtNum(lg.avgKmCost, 1) + '원/km');
      lines.push('· 주유 기록 ' + lg.count + '건 · 누적 ' + fmtInt(lg.totalDistance) + 'km · 누적 주유비 ' + fmtInt(lg.totalAmountAll) + '원 · 최근 달(' + lg.latestMonth + ') ' + fmtInt(lg.latestMonthAmount) + '원');
    } else if (lg.count === 1) {
      lines.push('· 주유 기록 1건(기준점) — 한 번 더 기록하면 ' + w.eff + '가 계산됩니다');
    } else {
      lines.push('· 주유 기록 없음');
    }
    if (c.top) {
      lines.push('· 소모품: 급함 ' + c.counts.urgent + ' · 임박 ' + c.counts.soon + ' · 여유 ' + c.counts.ok + ' — 가장 급한 항목: ' + c.top.name + ' — ' + careTopBitsShare(c.top));
    } else if (c.counts.ok > 0) {
      lines.push('· 소모품: 급함 0 · 임박 0 · 여유 ' + c.counts.ok + ' — 모두 여유');
    } else {
      lines.push('· 소모품: 교체 기록을 입력하면 D-Day가 계산됩니다');
    }
    lines.push(CFG.siteUrl || 'https://ufssdf987-creator.github.io/car-fuel/');
    return lines.join('\n');
  }

  function renderBackup() {
    var w = logUnitWords();
    var t = lastTrip || AP.tripCalc(state.trip);
    var lg = lastLog || AP.calcLog(state.log.records, state.log.unit);
    var c = currentCare();

    if (t.ok) {
      setText('shareHeadline', (t.roundTrip ? '왕복 ' : '편도 ') + fmtNum(t.km, 2) + 'km · ' + fmtKrw(t.total), 'triple-value');
      setText('shareSub', '연료 ' + fmtInt(t.fuelCost) + '원 + 통행료 ' + fmtInt(t.tollTotal) + '원 · 필요 ' + fmtFixed2(t.fuelQty) + t.volUnit +
        ' · N빵 ' + (t.split ? t.riders + '명 1인당 ' + fmtInt(t.perPerson) + '원' : '혼자 부담'));
      setText('shareTrip', fmtKrw(t.total));
    } else {
      setText('shareHeadline', '—', 'triple-value');
      setText('shareSub', '값을 입력하면 요약이 여기에 나옵니다.');
      setText('shareTrip', '—');
    }
    setText('shareMpg', lg.avgKmPerL !== null ? fmtNum(lg.avgKmPerL, 1) + ' ' + w.effUnit : '—');

    if (c.top) {
      var topVal = c.top.daysLeft !== null ? ddayText(c.top.daysLeft) : (c.top.kmLeft !== null ? fmtInt(c.top.kmLeft) + 'km' : statusLabel(c.top.status));
      var topCls = c.top.status === 'urgent' ? ' is-loss' : (c.top.status === 'soon' ? '' : '');
      setText('shareCare', topVal, '');
      if ($('shareCare')) $('shareCare').className = c.top.status === 'urgent' ? 'is-loss' : (c.top.status === 'soon' ? 'is-brand' : '');
      setText('shareCareSub', c.top.name);
    } else if (c.counts.ok > 0) {
      setText('shareCare', '여유'); if ($('shareCare')) $('shareCare').className = ''; setText('shareCareSub', '급함·임박 없음');
    } else {
      setText('shareCare', '—'); if ($('shareCare')) $('shareCare').className = ''; setText('shareCareSub', '급함·임박');
    }

    setText('shareText', buildShareText());
    setText('backupSaved', state.savedAt ? fmtDateTime(state.savedAt) : '—');
  }

  /* ── 렌더 전체 ────────────────────────────────────────────── */
  function renderAll() {
    renderTrip();
    renderLog();
    renderCare();
    renderBackup();
  }

  function applyState(next) {
    state = next;
    state.savedAt = state.savedAt || 0;
    paintTripInputs();
    paintTripChips();
    paintCareInputs();
    resetLogFormSoft();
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
      toast('불러왔습니다 — 주유비 조건·주유 기록·소모품 기록을 채웠어요');
    };
    reader.onerror = function () { toast('파일을 읽지 못했습니다'); };
    reader.readAsText(file, 'utf-8');
  }

  function fillSample() {
    if (state.log.records.length > 0) {
      if (!window.confirm('예시 데이터로 바꾸면 지금 주유 기록 ' + state.log.records.length + '건과 입력값이 예시로 바뀝니다. 계속할까요?')) return;
    }
    applyState(AP.sampleState());
    save();
    renderAll();
    toast('예시: 편도 30km 왕복·N빵 4명 · 주유 5건 · 소모품 6종 (2026-12-30 기준)');
  }

  function clearAll() {
    if (!window.confirm('저장된 입력값과 주유·소모품 기록을 모두 지우고 기본값(편도 25km 왕복·휘발유)으로 되돌릴까요?')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    applyState(AP.defaultState());
    state.savedAt = 0;
    renderAll();
    toast('기본값으로 되돌렸습니다');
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
      if (TRIP_IDS.indexOf(t.id) >= 0) {
        state.trip[t.id] = pkFormatInput(t);
        save();
        renderAll();
        return;
      }
      if (t.id === 'logAmount' || t.id === 'logPrice') { updateLitersHint(); return; }
    });

    $$('#fuelChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-fuel');
        var f = RULES.fuels[key];
        if (!f) return;
        var wasEv = state.trip.fuel === 'ev';
        state.trip.fuel = key;
        state.trip.price = String(f.price);
        if (wasEv !== (key === 'ev')) state.trip.efficiency = String(f.eff);
        paintTripInputs();
        save();
        renderAll();
        toast(f.label + ' 기본가 ' + fmtInt(f.price) + '원/' + f.volUnit + '을 넣었습니다 — 직접 바꿀 수 있어요');
      });
    });
    $$('#modeChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.trip.roundTrip = b.getAttribute('data-mode') === 'round';
        save();
        renderAll();
      });
    });
    $$('#splitChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.trip.split = b.getAttribute('data-split') === '1';
        if (state.trip.split && !state.trip.riders) state.trip.riders = '4';
        paintTripInputs();
        save();
        renderAll();
      });
    });

    $$('#unitChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = b.getAttribute('data-unit') === 'kWh' ? 'kWh' : 'L';
        if (u === state.log.unit) return;
        state.log.unit = u;
        save();
        renderAll();
        toast(u === 'kWh' ? '단위를 kWh(전기차)로 바꿨습니다 — 충전량·전비(km/kWh)로 표시됩니다' : '단위를 L(휘발유·경유·LPG)로 바꿨습니다');
      });
    });
    $$('#metricChips .chip').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.logMetric = b.getAttribute('data-metric') === 'kmCost' ? 'kmCost' : 'kmPerL';
        renderLogChart(lastLog || AP.calcLog(state.log.records, state.log.unit));
      });
    });

    var logForm = $('logForm');
    if (logForm) logForm.addEventListener('submit', submitLog);
    var logCancel = $('logCancel');
    if (logCancel) logCancel.addEventListener('click', function () { resetLogForm(); });

    var logList = $('logList');
    if (logList) {
      logList.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var ed = t.closest('[data-log-edit]');
        if (ed) { startEditLog(ed.getAttribute('data-log-edit')); return; }
        var dl = t.closest('[data-log-del]');
        if (dl) { deleteLog(dl.getAttribute('data-log-del')); }
      });
    }

    var careOdo = $('careOdo');
    if (careOdo) {
      careOdo.addEventListener('input', function () {
        state.care.odo = pkFormatInput(careOdo);
        save();
        renderCare();
        renderBackup();
      });
    }
    var syncBtn = $('careOdoSync');
    if (syncBtn) syncBtn.addEventListener('click', careOdoSync);

    var careList = $('careList');
    if (careList) {
      var onCareField = function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var key = t.getAttribute('data-care-key');
        var field = t.getAttribute('data-care-field');
        if (!key || !field) return;
        if (!state.care.items[key]) return;
        if (field === 'lastDate') {
          state.care.items[key].lastDate = AP.validDateStr(t.value) ? t.value : '';
        } else {
          if (t.getAttribute('data-pk-money')) pkFormatInput(t);
          state.care.items[key][field] = AP.digits(pkRawNum(t.value), field === 'intervalMonths' ? 3 : 7);
        }
        save();
        renderCare();
        renderBackup();
      };
      careList.addEventListener('input', onCareField);
      careList.addEventListener('change', onCareField);
      careList.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var btn = t.closest('[data-care-done]');
        if (btn) careDone(btn.getAttribute('data-care-done'));
      });
    }
  }

  function initButtons() {
    var map = {
      sampleBtnTop: fillSample, sampleBtn: fillSample,
      exportJsonBtn: exportJSON, clearAllBtn: clearAll,
      shareCopyBtn: function () { copyText(buildShareText(), '요약을 복사했습니다'); },
      shareBtn: shareSummary
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', map[id]);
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
    downloadFile('car-fuel-backup-' + stamp + '.json', JSON.stringify(AP.toBackup(state), null, 2), 'application/json');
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
    buildCareList();
    paintTripInputs();
    paintCareInputs();
    resetLogFormSoft();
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
