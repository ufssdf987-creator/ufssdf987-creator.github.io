/*!
 * app.js — 아이 키·몸무게 성장 백분위수 계산기 화면 (110호 /baby-growth/)
 * 계산은 calc.js(BabyGrowthCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳(babyGrowth.v1). 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.BABY_GROWTH_CONFIG || {};
  var BG = window.BabyGrowthCalc;
  if (!BG) return;

  var KEY = CFG.storageKey || 'babyGrowth.v1';
  var $ = function (id) { return document.getElementById(id); };

  function closest(el, sel) {
    while (el && el !== document) {
      if (el.matches && el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function todayKey() { return BG.kstKey(Date.now()); }
  function f1(v) { return BG.fmtNum(v, 1); }
  function sgn(v, d) { return BG.signed(v, d === undefined ? 1 : d); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return BG.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return BG.defaultState();
  }

  var state = loadState();
  var ui = { sex: 'm', mode: 'birth', mpSex: 'm', chartField: 'height' };
  if (state.profile && state.profile.sex) { ui.sex = state.profile.sex; ui.mpSex = state.profile.sex; }

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
  }

  /* ── 토스트 ──────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
  }

  /* ── 확인 대화상자 ───────────────────────────────────────── */
  var pendingOk = null;
  function askConfirm(msg, okLabel, onOk) {
    var d = $('confirmDialog');
    if (!d || typeof d.showModal !== 'function') { if (window.confirm(msg)) onOk(); return; }
    $('confirmMsg').textContent = msg;
    $('confirmOk').textContent = okLabel || '확인';
    pendingOk = onOk;
    if (!d.open) d.showModal();
  }
  function bindConfirm() {
    var d = $('confirmDialog');
    if (!d) return;
    $('confirmCancel').addEventListener('click', function () { pendingOk = null; d.close(); });
    $('confirmOk').addEventListener('click', function () {
      var fn = pendingOk; pendingOk = null; d.close();
      if (fn) fn();
    });
    d.addEventListener('cancel', function () { pendingOk = null; });
  }

  /* ── 공통 그리기 도우미 ─────────────────────────────────── */
  function paintPressed(box, attr, val) {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('[' + attr + ']'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute(attr) === val ? 'true' : 'false');
    });
  }
  function kvHtml(lines, mainIdx) {
    return lines.map(function (l, i) {
      return '<li class="kv-item' + (i === mainIdx ? ' is-main' : '') + '"><span class="kv-label">' + esc(l.label) +
        '</span><span class="kv-value">' + esc(l.value) + '</span></li>';
    }).join('');
  }
  function showErr(id, msg) {
    var el = $(id);
    if (!el) return;
    if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }
  function clearErrs(ids) { ids.forEach(function (id) { showErr(id, ''); }); }

  /* ══════════════════════════════════════════════════════════
   * 1) 성장 백분위수 계산기
   * ══════════════════════════════════════════════════════════ */
  var MONTH_QUICK = [0, 6, 12, 24, 36, 48, 60, 71];
  function renderMonthQuick() {
    var box = $('monthQuick');
    if (!box) return;
    box.innerHTML = MONTH_QUICK.map(function (m) {
      var label = m === 0 ? '0개월(신생아)' : (m === 71 ? '71개월(최대)' : m + '개월');
      return '<button type="button" class="chip-btn" data-month="' + m + '">' + esc(label) + '</button>';
    }).join('');
  }

  function clearCalcOut() {
    $('calcBig').textContent = '—';
    $('calcBigUnit').textContent = '';
    $('calcMeta').textContent = '';
    $('calcGrid').innerHTML = '';
    $('calcNote').textContent = '';
    $('pctTable').innerHTML = '';
  }

  function pctNumText(p) {
    if (p < 0.1) return '<0.1';
    if (p > 99.9) return '>99.9';
    return Number(p).toFixed(1);
  }
  function ordinalText(p) {
    if (p < 0.1) return '1번째 미만';
    if (p > 99.9) return '100번째 가까이';
    var n = Math.round(p);
    if (n < 1) n = 1;
    if (n > 100) n = 100;
    return n + '번째';
  }
  function diffWord(d) { return d > 0 ? '커요' : (d < 0 ? '작아요' : '같아요'); }

  function renderPctTable(res) {
    var tbl = $('pctTable');
    if (!tbl) return;
    var head = '<thead><tr><th>구분</th>' + BG.P_LABELS.map(function (p) {
      return '<th' + (p === 50 ? ' class="is-key"' : '') + '>' + p + '</th>';
    }).join('') + '</tr></thead>';
    var rows = '';
    var kinds = [
      { key: 'h', name: '신장(cm)' },
      { key: 'w', name: '체중(kg)' },
      { key: 'b', name: 'BMI(kg/m²)' }
    ];
    kinds.forEach(function (k) {
      var r = res.ref[k.key];
      if (!r) {
        rows += '<tr><td>' + esc(k.name) + '</td><td colspan="7">24개월 미만은 제공하지 않아요</td></tr>';
        return;
      }
      rows += '<tr><td>' + esc(k.name) + '</td>' + BG.P_LABELS.map(function (p) {
        return '<td' + (p === 50 ? ' class="is-key"' : '') + '>' + f1(r['p' + p]) + '</td>';
      }).join('') + '</tr>';
    });
    tbl.innerHTML = head + '<tbody>' + rows + '</tbody>';
  }

  function renderCalc() {
    clearErrs(['birthDateErr', 'onDateErr', 'monthsInputErr', 'heightErr', 'weightErr']);
    var res = BG.growthCalc({
      sex: ui.sex, mode: ui.mode,
      birth: $('birthDate').value, on: $('onDate').value, months: $('monthsInput').value,
      height: $('heightInput').value, weight: $('weightInput').value
    });
    if (!res.ok) {
      var map = { birth: 'birthDateErr', on: 'onDateErr', months: 'monthsInputErr', height: 'heightErr', weight: 'weightErr' };
      if (map[res.field]) showErr(map[res.field], res.error);
      clearCalcOut();
      return;
    }
    /* 생년월일 모드로 계산되면 성별·생년월일을 기록장 설정으로 저장 */
    if (res.ageSource === 'birth') {
      var birthVal = $('birthDate').value;
      if (state.profile.sex !== res.sex || state.profile.birth !== birthVal) {
        state.profile = { sex: res.sex, birth: birthVal };
        saveState();
        renderRecords();
      }
    }

    var head = res.head;
    var isH = head.kind === 'h';
    $('calcBigLabel').textContent = isH ? '키 백분위수 (신장-연령)' : '몸무게 백분위수 (체중-연령)';
    $('calcBig').textContent = pctNumText(head.pct);
    $('calcBigUnit').textContent = '백분위';
    $('calcMeta').textContent = res.sexLabel + ' · ' + res.ageText + ' (' + res.ageMonthsText + ')' +
      ' · ' + (isH ? '키 ' + f1(head.value) + 'cm' : '몸무게 ' + f1(head.value) + 'kg') +
      ' · Z ' + head.zText + ' · ' + head.band;

    var hm = res.height, wm = res.weight, bmi = res.bmi;
    var lines = [
      { label: '키 Z점수', value: hm ? hm.zText : '키 입력 안 함' },
      { label: '또래 중앙값 키 대비', value: hm ? f1(hm.median) + 'cm (' + sgn(hm.diff) + 'cm)' : '—' },
      { label: '몸무게 백분위수', value: wm ? wm.pctText + ' · ' + wm.band : '몸무게 입력 안 함' },
      { label: '몸무게 Z점수', value: wm ? wm.zText : '—' },
      { label: '또래 중앙값 몸무게 대비', value: wm ? f1(wm.median) + 'kg (' + sgn(wm.diff) + 'kg)' : '—' },
      { label: 'BMI (체질량지수)', value: bmi ? f1(bmi.value) + ' kg/m²' : '키·몸무게 둘 다 필요' },
      { label: 'BMI 백분위수 (24개월부터)', value: bmi ? (bmi.hasPct ? bmi.pctText + ' · ' + bmi.band : '24개월 미만은 제공 안 함') : '—' },
      { label: '키 구간 (또래 내 위치)', value: hm ? hm.band : '—' }
    ];
    $('calcGrid').innerHTML = kvHtml(lines, isH ? 0 : 0);

    var parts = [];
    if (hm) {
      parts.push('키 ' + f1(hm.value) + 'cm는 같은 성별·같은 개월 수 또래 100명 중 약 ' + ordinalText(hm.pct) +
        '(' + hm.pctText + ')에 해당해요. 또래 중앙값(50백분위수) ' + f1(hm.median) + 'cm보다 ' + sgn(hm.diff) + 'cm ' + diffWord(hm.diff) + '.');
    }
    if (wm) {
      parts.push('몸무게 ' + f1(wm.value) + 'kg은 ' + wm.pctText + '로 또래 중앙값 ' + f1(wm.median) + 'kg보다 ' + sgn(wm.diff) + 'kg ' + diffWord(wm.diff) + '.');
    }
    if (bmi) {
      if (bmi.hasPct) parts.push('BMI(체질량지수) ' + f1(bmi.value) + ' 기준 ' + bmi.pctText + ' (' + bmi.band + ')예요.');
      else parts.push('BMI(체질량지수)는 ' + f1(bmi.value) + '. 24개월 미만은 2017 성장도표에 BMI 백분위수가 없어 값만 보여 줘요.');
    }
    parts.push('백분위수는 참고용이고 성장도표는 소아청소년과 전문의 진료를 대체하지 않아요.');
    $('calcNote').textContent = parts.join(' ');

    renderPctTable(res);
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 예상 키 간이 참고
   * ══════════════════════════════════════════════════════════ */
  function renderMp() {
    clearErrs(['mpFatherErr', 'mpMotherErr']);
    var res = BG.midParental({ sex: ui.mpSex, father: $('mpFather').value, mother: $('mpMother').value });
    if (!res.ok) {
      if (res.field === 'father') showErr('mpFatherErr', res.error);
      if (res.field === 'mother') showErr('mpMotherErr', res.error);
      $('mpBig').textContent = '—';
      $('mpMeta').textContent = '';
      $('mpFormula').textContent = '';
      $('mpGrid').innerHTML = '';
      $('mpNote').textContent = '';
      return;
    }
    $('mpBig').textContent = f1(res.mid);
    $('mpBigUnit').textContent = 'cm';
    $('mpMeta').textContent = res.sexLabel + ' · 참고 범위 ' + f1(res.low) + '~' + f1(res.high) + 'cm (±5cm)';
    $('mpFormula').textContent = '계산식: ' + res.formula + ' · 참고 범위 ' + f1(res.low) + '~' + f1(res.high) + 'cm';
    $('mpGrid').innerHTML = kvHtml([
      { label: '아빠 키', value: f1(res.father) + 'cm' },
      { label: '엄마 키', value: f1(res.mother) + 'cm' },
      { label: res.sexLabel + ' 보정값', value: (res.delta > 0 ? '+13' : '−13') + 'cm' },
      { label: '참고 범위 (±5cm)', value: f1(res.low) + '~' + f1(res.high) + 'cm' }
    ], -1);
    $('mpNote').textContent = res.sexLabel + ' 기준 예상 키 간이 참고는 ' + f1(res.mid) + 'cm, 참고 범위는 ' +
      f1(res.low) + '~' + f1(res.high) + 'cm예요. 유전적으로 가능한 키 범위를 어림한 통계적 참고값일 뿐 실제 키를 예측하지 않아요.';
  }

  /* ══════════════════════════════════════════════════════════
   * 3) 성장 기록장 · 요약 · 추이 차트
   * ══════════════════════════════════════════════════════════ */
  function svgChart(series, field) {
    var W = 320, H = 150, padL = 36, padR = 14, padT = 18, padB = 24;
    var n = series.length;
    var vals = series.map(function (p) { return Number(p.value); });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var span = max - min;
    if (span === 0) { span = Math.max(1, Math.abs(max) * 0.04); min -= span / 2; max += span / 2; span = max - min; }
    var pad = span * 0.14;
    min -= pad; max += pad; span = max - min;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    function xAt(i) { return n === 1 ? padL + plotW / 2 : padL + (plotW * i) / (n - 1); }
    function yAt(v) { return padT + ((max - v) / span) * plotH; }

    var out = '';
    var g, gv;
    for (g = 0; g < 3; g++) {
      gv = min + (span * g) / 2;
      var gy = yAt(gv);
      out += '<line class="chart-grid" x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '"></line>';
      out += '<text class="chart-axis" x="' + (padL - 5) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end">' + gv.toFixed(1) + '</text>';
    }
    var pts = series.map(function (p, i) { return xAt(i).toFixed(1) + ',' + yAt(Number(p.value)).toFixed(1); });
    if (n > 1) {
      out += '<polygon class="chart-area" points="' + xAt(0).toFixed(1) + ',' + (H - padB) + ' ' + pts.join(' ') + ' ' + xAt(n - 1).toFixed(1) + ',' + (H - padB) + '"></polygon>';
      out += '<polyline class="chart-line" points="' + pts.join(' ') + '"></polyline>';
    }
    series.forEach(function (p, i) {
      var cx = xAt(i), cy = yAt(Number(p.value));
      out += '<circle class="chart-dot" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (n > 12 ? 2.4 : 3.2) + '"></circle>';
      if (i === 0 || i === n - 1) {
        var anchor = (n === 1) ? 'middle' : (i === 0 ? 'start' : 'end');
        var tx = (n === 1) ? cx : (i === 0 ? cx : cx);
        out += '<text class="chart-val" x="' + tx.toFixed(1) + '" y="' + (cy - 7).toFixed(1) + '" text-anchor="' + anchor + '">' + Number(p.value).toFixed(1) + '</text>';
      }
    });
    function shortDate(d) { return d.slice(2).replace(/-/g, '.'); }
    out += '<text class="chart-axis" x="' + padL + '" y="' + (H - 7) + '" text-anchor="start">' + shortDate(series[0].date) + '</text>';
    if (n > 1) out += '<text class="chart-axis" x="' + (W - padR) + '" y="' + (H - 7) + '" text-anchor="end">' + shortDate(series[n - 1].date) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (field === 'weight' ? '몸무게' : '키') + ' 추이 차트">' + out + '</svg>';
  }

  function renderChart() {
    var box = $('chartBox');
    if (!box) return;
    var series = BG.chartSeries(state.records, ui.chartField);
    var unit = ui.chartField === 'weight' ? 'kg' : 'cm';
    var word = ui.chartField === 'weight' ? '몸무게' : '키';
    if (!series.length) {
      box.innerHTML = '<p class="chart-empty">아직 기록이 없어요. 위에서 기록을 추가하면 ' + word + ' 추이 차트가 그려져요.</p>';
      $('chartNote').textContent = '기록이 2개 이상이면 ' + word + '(' + unit + ')가 선으로 이어져요.';
      return;
    }
    box.innerHTML = svgChart(series, ui.chartField);
    if (series.length === 1) {
      $('chartNote').textContent = '기록이 1개라 점 하나로 보여 줘요. 2개 이상 쌓이면 ' + word + '(' + unit + ') 추이 선이 그려져요.';
    } else {
      $('chartNote').textContent = '기록한 날짜 순으로 ' + word + '(' + unit + ')를 이은 차트예요. 점 옆 숫자는 첫·마지막 기록의 ' + word + '예요.';
    }
  }

  function renderRecords() {
    var t = todayKey();
    var st = BG.recordStats(state.records);
    $('sumLatestH').textContent = st.latestHeight === null ? '—' : f1(st.latestHeight);
    $('sumLatestW').textContent = st.latestWeight === null ? '—' : f1(st.latestWeight);
    $('sumCount').textContent = String(st.total);
    $('sumLatestHSub').textContent = st.latestH
      ? (st.latestH.date + (st.hChange !== null && st.hChange !== 0 ? ' · ' + sgn(st.hChange) + 'cm' : ''))
      : '기록 없음';
    $('sumLatestWSub').textContent = st.latestW
      ? (st.latestW.date + (st.wChange !== null && st.wChange !== 0 ? ' · ' + sgn(st.wChange) + 'kg' : ''))
      : '기록 없음';
    $('sumCountSub').textContent = '오늘 ' + t + ' 기준';

    var recs = BG.sortRecordsDesc(state.records);
    $('recSummary').textContent = '전체 ' + recs.length + '개' + (recs.length ? ' · 최근 ' + recs[0].date : '');
    var empty = recs.length === 0;
    $('recEmpty').hidden = !empty;
    $('recList').hidden = empty;
    if (empty) {
      $('recList').innerHTML = '';
      renderChart();
      renderPreview();
      return;
    }

    $('recList').innerHTML = recs.map(function (r, idx) {
      var m = BG.recordMetrics(r, state.profile);
      var ageTxt = '';
      if (state.profile && state.profile.birth && r.date >= state.profile.birth) {
        var am = BG.ageMonths(state.profile.birth, r.date);
        if (am !== null && am >= 0) ageTxt = ' · ' + BG.ageLabel(am) + ' (' + am + '개월)';
      }
      var parts = [];
      if (r.height !== null) parts.push('키 ' + f1(r.height) + 'cm');
      if (r.weight !== null) parts.push('몸무게 ' + f1(r.weight) + 'kg');
      var metrics = '';
      if (m) {
        var mm = [];
        if (m.height) mm.push('<span class="rec-metric">키 <b>' + esc(m.height.pctText) + '</b> (' + esc(m.height.band) + ')</span>');
        if (m.weight) mm.push('<span class="rec-metric">몸무게 <b>' + esc(m.weight.pctText) + '</b> (' + esc(m.weight.band) + ')</span>');
        if (m.bmi) mm.push('<span class="rec-metric">BMI <b>' + f1(m.bmi.value) + '</b>' + (m.bmi.hasPct ? ' · ' + esc(m.bmi.pctText) : '') + '</span>');
        metrics = '<div class="rec-metrics">' + mm.join('') + '</div>';
      }
      return '<li class="record-item ' + (idx === 0 ? 'is-latest' : 'is-older') + '" data-id="' + esc(r.id) + '">' +
        '<div class="rec-top">' +
          '<span class="rec-date">' + esc(r.date) + ' (' + esc(BG.weekdayOf(r.date)) + ')' + esc(ageTxt) + '</span>' +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(r.date) + ' 기록 삭제">✕ 삭제</button>' +
        '</div>' +
        '<p class="rec-line"><span class="rec-main">' + esc(parts.join(' · ')) + '</span></p>' +
        metrics +
        '</li>';
    }).join('');
    renderChart();
    renderPreview();
  }

  function renderPreview() {
    var pre = $('summaryPreview');
    if (pre) pre.textContent = BG.summaryText(state, todayKey());
  }

  /* ── 기록 추가 · 삭제 ───────────────────────────────────── */
  function addFromForm() {
    clearErrs(['recDateErr', 'recHeightErr', 'recWeightErr']);
    var built = BG.buildRecord($('recDate').value, $('recHeight').value, $('recWeight').value, Date.now(), state.records);
    if (!built.ok) {
      var map = { date: 'recDateErr', height: 'recHeightErr', weight: 'recWeightErr' };
      if (map[built.field]) showErr(map[built.field], built.error);
      toast(built.error);
      return;
    }
    state.records = BG.upsertRecord(state.records, built.item);
    saveState();
    $('recHeight').value = '';
    $('recWeight').value = '';
    renderRecords();
    toast(built.replaced ? ('같은 날짜 기록을 바꿨어요 · ' + built.item.date) : ('성장 기록을 추가했어요 · ' + built.item.date));
  }

  function deleteRecordById(id) {
    var r = BG.findRecord(state.records, id);
    if (!r) return;
    var parts = [];
    if (r.height !== null) parts.push('키 ' + f1(r.height) + 'cm');
    if (r.weight !== null) parts.push('몸무게 ' + f1(r.weight) + 'kg');
    askConfirm('이 성장 기록을 지울까요?\n' + r.date + ' · ' + parts.join(' / '), '삭제', function () {
      state.records = BG.deleteRecord(state.records, id);
      saveState();
      renderRecords();
      toast('성장 기록을 지웠어요');
    });
  }

  function setMode(mode) {
    ui.mode = mode;
    $('birthPanel').hidden = mode !== 'birth';
    $('monthsPanel').hidden = mode !== 'months';
    paintPressed($('modeSeg'), 'data-mode', mode);
    if (mode === 'months' && !String($('monthsInput').value).trim()) {
      var am = BG.ageMonths($('birthDate').value, $('onDate').value);
      $('monthsInput').value = String((am !== null && am >= 0 && am <= 71) ? am : 36);
    }
    renderCalc();
  }
  function setSex(sex) {
    ui.sex = sex; ui.mpSex = sex;
    paintPressed($('sexSeg'), 'data-sex', sex);
    paintPressed($('mpSexSeg'), 'data-sex', sex);
    renderCalc();
    renderMp();
  }

  /* ── 내보내기 · 가져오기 ────────────────────────────────── */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
  }
  function copyText(text, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(ok ? okMsg : '복사가 안 되면 요약을 길게 눌러 복사하세요.');
      } catch (e) { toast('복사가 안 되면 요약을 길게 눌러 복사하세요.'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
      return;
    }
    fallback();
  }

  /* ── 이벤트 ─────────────────────────────────────────────── */
  function bindEvents() {
    /* 계산기 성별·모드 */
    $('sexSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-sex]');
      if (b) setSex(b.getAttribute('data-sex'));
    });
    $('modeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-mode]');
      if (b) setMode(b.getAttribute('data-mode'));
    });
    ['birthDate', 'onDate', 'monthsInput', 'heightInput', 'weightInput'].forEach(function (id) {
      $(id).addEventListener('input', renderCalc);
      $(id).addEventListener('change', renderCalc);
    });
    $('monthQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-month]');
      if (!b) return;
      $('monthsInput').value = b.getAttribute('data-month');
      renderCalc();
    });

    /* 예상 키 */
    $('mpSexSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-sex]');
      if (!b) return;
      ui.mpSex = b.getAttribute('data-sex');
      paintPressed($('mpSexSeg'), 'data-sex', ui.mpSex);
      renderMp();
    });
    ['mpFather', 'mpMother'].forEach(function (id) {
      $(id).addEventListener('input', renderMp);
      $(id).addEventListener('change', renderMp);
    });

    /* 기록장 */
    $('recAdd').addEventListener('click', addFromForm);
    ['recDate', 'recHeight', 'recWeight'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        showErr(id + 'Err', '');
      });
      $(id).addEventListener('change', function () {
        showErr(id + 'Err', '');
      });
    });
    $('recHeight').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addFromForm(); } });
    $('recWeight').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addFromForm(); } });
    $('chartSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-field]');
      if (!b) return;
      ui.chartField = b.getAttribute('data-field');
      paintPressed($('chartSeg'), 'data-field', ui.chartField);
      renderChart();
    });
    $('recList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (li) deleteRecordById(li.getAttribute('data-id'));
    });

    /* 데이터 관리 */
    $('copySummaryBtn').addEventListener('click', function () {
      copyText(BG.summaryText(state, todayKey()), '요약을 복사했어요');
    });
    $('csvBtn').addEventListener('click', function () {
      download('baby-growth-record-' + todayKey() + '.csv', BG.toCsv(state.records, state.profile), 'text/csv;charset=utf-8');
      toast('CSV 파일을 내려받았어요');
    });
    $('exportBtn').addEventListener('click', function () {
      download('baby-growth-backup-' + todayKey() + '.json', JSON.stringify(BG.toBackup(state), null, 2), 'application/json');
      toast('JSON 백업을 내려받았어요');
    });
    $('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = BG.parseBackup(reader.result);
        if (!res.ok) { toast(res.error); return; }
        state = res.data;
        saveState();
        if (state.profile.sex) { ui.sex = state.profile.sex; ui.mpSex = state.profile.sex; paintPressed($('sexSeg'), 'data-sex', ui.sex); paintPressed($('mpSexSeg'), 'data-sex', ui.mpSex); }
        if (state.profile.birth) $('birthDate').value = state.profile.birth;
        renderCalc();
        renderMp();
        renderRecords();
        toast('성장 기록 ' + state.records.length + '개를 가져왔어요');
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('resetBtn').addEventListener('click', function () {
      askConfirm('저장한 성장 기록 ' + state.records.length + '개와 성별·생년월일 설정을 모두 지울까요? 되돌릴 수 없어요.', '전체 초기화', function () {
        state = BG.defaultState();
        saveState();
        renderRecords();
        toast('모든 성장 기록을 지웠어요');
      });
    });
  }

  /* ── 테마 ──────────────────────────────────────────────── */
  function applyThemeIcon() {
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    $('themeIcon').textContent = dark ? '☀' : '☾';
  }
  function initTheme() {
    applyThemeIcon();
    $('themeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      var next = cur === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pickle-theme', next); } catch (e) { /* 무시 */ }
      applyThemeIcon();
    });
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 셸 등록 실패는 무시 */ });
      });
    }
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    var t = todayKey();
    $('onDate').value = t;
    $('recDate').value = t;
    $('birthDate').value = state.profile.birth || '2021-05-15';
    $('mpFather').value = $('mpFather').value || '175';
    $('mpMother').value = $('mpMother').value || '162';

    renderMonthQuick();
    paintPressed($('sexSeg'), 'data-sex', ui.sex);
    paintPressed($('mpSexSeg'), 'data-sex', ui.mpSex);
    paintPressed($('modeSeg'), 'data-mode', ui.mode);
    paintPressed($('chartSeg'), 'data-field', ui.chartField);
    bindConfirm();
    bindEvents();
    initTheme();
    renderCalc();
    renderMp();
    renderRecords();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
