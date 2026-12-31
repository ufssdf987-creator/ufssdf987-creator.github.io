/*!
 * app.js — 혈압·혈당 기록장 화면 (106호 /bp-log/)
 * 계산은 calc.js(BpLog)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.BP_LOG_CONFIG || {};
  var BL = window.BpLog;
  if (!BL) return;

  var KEY = CFG.storageKey || 'bpLog.v1';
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

  function todayKey() { return BL.toKey(new Date()); }
  function nowTimeStr() {
    var d = new Date();
    return BL.pad2(d.getHours()) + ':' + BL.pad2(d.getMinutes());
  }
  function tenthsDiff(a, b) { return (Math.round(a * 10) - Math.round(b * 10)) / 10; }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return BL.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return BL.defaultState();
  }

  var state = loadState();
  var ui = {
    period: 'am',
    glucoseTag: 'before',
    range: 7,
    filter: 'all',
    editingId: null
  };

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
    var st = $('saveState');
    if (st) {
      var d = new Date();
      st.textContent = '저장됨 ' + BL.pad2(d.getHours()) + ':' + BL.pad2(d.getMinutes());
    }
  }

  /* ── 토스트 ──────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 1900);
  }

  /* ── 확인 대화상자 ───────────────────────────────────────── */
  var dlgResolve = null;
  function askConfirm(title, msg, okLabel) {
    return new Promise(function (resolve) {
      var dlg = $('confirmDialog');
      if (!dlg || typeof dlg.showModal !== 'function') { resolve(window.confirm(msg)); return; }
      $('confirmTitle').textContent = title;
      $('confirmMsg').textContent = msg;
      $('confirmOk').textContent = okLabel || '확인';
      dlgResolve = resolve;
      try { dlg.showModal(); } catch (e) { dlgResolve = null; resolve(window.confirm(msg)); }
    });
  }
  function bindConfirm() {
    var dlg = $('confirmDialog');
    if (!dlg) return;
    $('confirmOk').addEventListener('click', function () { dlg.close('ok'); });
    $('confirmCancel').addEventListener('click', function () { dlg.close('cancel'); });
    dlg.addEventListener('close', function () {
      var ok = dlg.returnValue === 'ok';
      if (dlgResolve) { var r = dlgResolve; dlgResolve = null; r(ok); }
    });
  }

  /* ── 세그먼트 상태 그리기 ────────────────────────────────── */
  function paintPressed(container, attr, value) {
    if (!container) return;
    var btns = container.querySelectorAll('button[' + attr + ']');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].getAttribute(attr) === String(value) ? 'true' : 'false');
    }
  }

  /* ══════════════════════════════════════════════════════════
     상단 요약 3숫자
     ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var tk = todayKey();
    var s7 = BL.statsFor(state.records, tk, 7);
    var s30 = BL.statsFor(state.records, tk, 30);
    var d = BL.deltaFor(state.records, tk, 7);
    var todayCnt = state.records.filter(function (r) { return r.date === tk; }).length;

    $('sumBp').textContent = s7.bpCount ? BL.bpText(s7.sysAvg, s7.diaAvg) : '—';
    $('sumBpSub').textContent = s7.bpCount
      ? ('혈압 ' + s7.bpCount + '회 · 30일 ' + (s30.bpCount ? BL.bpText(s30.sysAvg, s30.diaAvg) : '—'))
      : '혈압을 기록해 보세요';

    $('sumPulse').textContent = s7.pulseCount ? BL.fmtAvg(s7.pulseAvg) : '—';
    if (s7.pulseCount && d.pulse.delta !== null) $('sumPulseSub').textContent = '직전 7일 대비 ' + BL.fmtSigned(d.pulse.delta);
    else if (s7.pulseCount) $('sumPulseSub').textContent = '맥박 기록 ' + s7.pulseCount + '회';
    else $('sumPulseSub').textContent = '맥박 기록 0회';

    $('sumCount').textContent = String(s7.count);
    $('sumCountSub').textContent = '오늘 ' + todayCnt + '회 · 전체 ' + state.records.length + '회';
  }

  /* ══════════════════════════════════════════════════════════
     통계
     ══════════════════════════════════════════════════════════ */
  function renderStats() {
    var tk = todayKey();
    var s = BL.statsFor(state.records, tk, ui.range);
    var d = BL.deltaFor(state.records, tk, 7);

    $('statsRange').textContent = s.fromKey + ' ~ ' + s.toKey + ' · ' + s.days + '일';

    $('statBpAvg').textContent = s.bpCount ? BL.bpText(s.sysAvg, s.diaAvg) : '—';
    $('statBpSub').textContent = '혈압 ' + s.bpCount + '회' + (s.pulseCount ? ' · 맥박 ' + s.pulseCount + '회' : '');

    $('statBpMaxMin').textContent = s.bpCount ? (s.sysMax + '/' + s.diaMax) : '—';
    $('statBpMinMaxSub').textContent = s.bpCount ? ('최저 ' + s.sysMin + '/' + s.diaMin) : '수축 0/0 · 이완 0/0';

    $('statPulseAvg').textContent = s.pulseCount ? BL.fmtAvg(s.pulseAvg) : '—';
    $('statPulseSub').textContent = s.pulseCount
      ? ('최저 ' + s.pulseMin + ' · 최고 ' + s.pulseMax + ' · ' + s.pulseCount + '회')
      : '맥박 기록 0회';

    $('statCount').textContent = String(s.count);
    $('statCountSub').textContent = '혈압 ' + s.bpCount + ' · 혈당 ' + s.gluCount;

    $('statAmBp').textContent = s.am.count ? BL.bpText(s.am.sysAvg, s.am.diaAvg) : '—';
    $('statAmSub').textContent = s.am.count
      ? (s.am.count + '회' + (s.am.pulseAvg !== null ? ' · 맥박 ' + BL.fmtAvg(s.am.pulseAvg) : ''))
      : '기록 없음';
    $('statPmBp').textContent = s.pm.count ? BL.bpText(s.pm.sysAvg, s.pm.diaAvg) : '—';
    $('statPmSub').textContent = s.pm.count
      ? (s.pm.count + '회' + (s.pm.pulseAvg !== null ? ' · 맥박 ' + BL.fmtAvg(s.pm.pulseAvg) : ''))
      : '기록 없음';

    var diffLine = $('ampmDiff');
    if (s.am.count && s.pm.count) {
      var ds = tenthsDiff(s.am.sysAvg, s.pm.sysAvg);
      var dd = tenthsDiff(s.am.diaAvg, s.pm.diaAvg);
      var who = ds > 0 ? '아침이 더 높음' : (ds < 0 ? '저녁이 더 높음' : '수축기 같음');
      diffLine.innerHTML = '아침 − 저녁: 수축기 <b>' + esc(BL.fmtSigned(ds)) + ' mmHg</b> · 이완기 <b>'
        + esc(BL.fmtSigned(dd)) + ' mmHg</b> (' + esc(who) + ')';
    } else if (s.am.count || s.pm.count) {
      diffLine.textContent = '아침·저녁 혈압 기록이 모두 있으면 차이를 보여 드려요.';
    } else {
      diffLine.textContent = '이 기간에 혈압 기록이 없어요.';
    }

    $('statGluAvg').textContent = s.gluCount ? BL.fmtAvg(s.gluAvg) : '—';
    $('statGluSub').textContent = s.gluCount
      ? ('혈당 ' + s.gluCount + '회 · ' + BL.fmt1(BL.mgdlToMmol(s.gluAvg)) + ' mmol/L')
      : '혈당 기록 0회';
    $('statGluTags').textContent = (s.gluBeforeCount || s.gluAfterCount)
      ? (BL.fmtAvg(s.gluBeforeAvg) + ' / ' + BL.fmtAvg(s.gluAfterAvg))
      : '—';
    $('statGluTagSub').textContent = '식전 ' + s.gluBeforeCount + '회 · 식후 ' + s.gluAfterCount + '회';

    var dl = $('deltaLine');
    if (d.hasCur && d.hasPrev && d.sys.delta !== null) {
      var parts = [];
      function part(label, cmp) {
        if (cmp.delta === null) return '';
        var cls = cmp.delta > 0 ? 'delta-up' : (cmp.delta < 0 ? 'delta-down' : 'delta-flat');
        return label + ' <span class="' + cls + '">' + esc(BL.fmtSigned(cmp.delta)) + ' mmHg'
          + (cmp.pct !== null ? ' (' + esc(BL.fmtSigned(cmp.pct)) + '%)' : '') + '</span>';
      }
      parts.push(part('수축기', d.sys));
      parts.push(part('이완기', d.dia));
      if (d.pulse.delta !== null) parts.push('맥박 <b>' + esc(BL.fmtSigned(d.pulse.delta)) + '</b>');
      dl.innerHTML = '<b>직전 7일 대비</b> — ' + parts.filter(Boolean).join(' · ');
    } else if (!d.hasCur && !d.hasPrev) {
      dl.textContent = '직전 7일 대비 변화: 혈압 기록이 쌓이면 보여 드려요.';
    } else if (d.hasCur && !d.hasPrev) {
      dl.textContent = '직전 7일 대비 변화: 그 앞 7일 기록이 없어 아직 비교할 수 없어요.';
    } else {
      dl.textContent = '직전 7일 대비 변화: 이번 7일 혈압 기록이 없어요.';
    }
  }

  /* ══════════════════════════════════════════════════════════
     14일 추이 그래프 (SVG)
     ══════════════════════════════════════════════════════════ */
  function buildChartSvg(m) {
    var g = m.geom;
    var right = g.w - g.padR, bottom = g.h - g.padB;
    var s = '<svg viewBox="0 0 ' + g.w + ' ' + g.h + '" role="img" aria-label="최근 ' + m.days + '일 수축기·이완기 혈압 추이 그래프">';

    m.ticks.forEach(function (t) {
      s += '<line class="chart-grid-line" x1="' + g.padL + '" y1="' + t.y + '" x2="' + right + '" y2="' + t.y + '"></line>';
      s += '<text class="chart-tick" x="' + (g.padL - 5) + '" y="' + (t.y + 3) + '" text-anchor="end">' + t.v + '</text>';
    });

    var lastTick = m.dayTicks[m.dayTicks.length - 1];
    if (lastTick) s += '<line class="chart-today" x1="' + lastTick.x + '" y1="' + g.padT + '" x2="' + lastTick.x + '" y2="' + bottom + '"></line>';

    m.refs.forEach(function (r) {
      s += '<line class="chart-ref" x1="' + g.padL + '" y1="' + r.y + '" x2="' + right + '" y2="' + r.y + '"></line>';
      s += '<text class="chart-ref-label" x="' + (right + 4) + '" y="' + (r.y + 3) + '" text-anchor="start">' + r.v + '</text>';
    });

    if (m.points.length >= 2) {
      var topStr = [], diaStr = [];
      m.points.forEach(function (p) { topStr.push(p.x + ',' + p.ySys); diaStr.push(p.x + ',' + p.yDia); });
      var band = topStr.join(' ') + ' ' + diaStr.slice().reverse().join(' ');
      s += '<polygon class="chart-band" points="' + band + '"></polygon>';
      s += '<polyline class="chart-line chart-line--sys" points="' + topStr.join(' ') + '"></polyline>';
      s += '<polyline class="chart-line chart-line--dia" points="' + diaStr.join(' ') + '"></polyline>';
    }

    m.points.forEach(function (p) {
      var tip = BL.fmtDateShort(p.date) + ' ' + p.time + ' · ' + p.sys + '/' + p.dia + ' mmHg';
      s += '<circle class="chart-dot--sys" cx="' + p.x + '" cy="' + p.ySys + '" r="3"><title>' + esc(tip) + '</title></circle>';
      s += '<circle class="chart-dot--dia" cx="' + p.x + '" cy="' + p.yDia + '" r="2.8"><title>' + esc(tip) + '</title></circle>';
    });

    m.dayTicks.forEach(function (t) {
      if (t.showLabel) s += '<text class="chart-x" x="' + t.x + '" y="' + (g.h - 8) + '" text-anchor="middle">' + esc(t.label) + '</text>';
    });

    s += '</svg>';
    return s;
  }

  function renderChart() {
    var tk = todayKey();
    var m = BL.chartModel(state.records, tk, BL.CHART_DAYS);
    var box = $('chartSvg'), empty = $('chartEmpty'), note = $('chartNote');
    if (m.empty) {
      box.innerHTML = '';
      box.hidden = true;
      empty.hidden = false;
      note.textContent = '';
      return;
    }
    box.hidden = false;
    empty.hidden = true;
    box.innerHTML = buildChartSvg(m);

    var s14 = BL.statsFor(state.records, tk, BL.CHART_DAYS);
    note.innerHTML = '14일간 혈압 <b>' + s14.bpCount + '회</b> · 평균 <b>' + esc(BL.bpText(s14.sysAvg, s14.diaAvg))
      + '</b> mmHg · 세로축 ' + m.yMin + '~' + m.yMax + ' mmHg. 점선은 흔히 쓰는 참고선 120/80이며 진단 기준이 아닙니다.';
  }

  /* ══════════════════════════════════════════════════════════
     기록 목록
     ══════════════════════════════════════════════════════════ */
  function recItemHtml(r) {
    var isBp = BL.hasBp(r);
    var cls = 'record-item ' + (isBp ? 'is-bp' : 'is-glu');
    var pcls = 'rec-period' + (r.period === 'pm' ? ' is-pm' : '');
    var when = BL.fmtDateShort(r.date) + ' ' + r.time;
    var h = '<li class="' + cls + '" data-id="' + esc(r.id) + '">' +
      '<div class="rec-top">' +
        '<span class="rec-date">' + esc(BL.fmtDateShort(r.date)) +
          '<span class="' + pcls + '">' + esc(BL.periodEmoji(r.period) + ' ' + BL.periodLabel(r.period)) + '</span></span>' +
        '<span class="rec-time">' + esc(r.time) + '</span>' +
      '</div>' +
      '<div class="rec-main">';
    if (isBp) h += '<span class="rec-bp">' + r.sys + '/' + r.dia + '<small>mmHg</small></span>';
    if (BL.hasPulse(r)) h += '<span class="rec-meta">맥박 ' + r.pulse + '회/분</span>';
    if (BL.hasGlucose(r)) {
      h += '<span class="rec-glu">혈당 ' + r.glucose + '<small>mg/dL</small> · '
        + esc(BL.glucoseTagLabel(r.glucoseTag, true)) + ' ' + esc(BL.fmt1(BL.mgdlToMmol(r.glucose))) + ' mmol/L</span>';
    }
    h += '</div>';
    if (r.memo) h += '<p class="rec-memo">' + esc(r.memo) + '</p>';
    h += '<div class="rec-bottom">' +
      '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(when + ' 기록 수정') + '">✎ 수정</button>' +
      '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(when + ' 기록 삭제') + '">✕ 삭제</button>' +
      '</div></li>';
    return h;
  }

  function renderList() {
    var list = BL.filterRecords(state.records, ui.filter);
    $('recordList').innerHTML = list.map(recItemHtml).join('');

    var label = ui.filter === 'bp' ? '혈압' : (ui.filter === 'glu' ? '혈당' : '전체');
    $('listSummary').textContent = label + ' ' + list.length + '건'
      + (ui.filter === 'all' ? ' (혈압 ' + state.records.filter(BL.hasBp).length + ' · 혈당 ' + state.records.filter(BL.hasGlucose).length + ')' : '');

    var empty = $('listEmpty');
    if (list.length) {
      empty.hidden = true;
    } else {
      empty.hidden = false;
      if (state.records.length) {
        $('listEmptyTitle').textContent = '조건에 맞는 기록이 없어요';
        $('listEmptyDesc').innerHTML = '필터를 <b>전체</b>로 바꾸거나 위 입력 폼에서 새 기록을 저장해 보세요.';
      } else {
        $('listEmptyTitle').textContent = '아직 기록이 없어요';
        $('listEmptyDesc').innerHTML = '위 <b>1. 측정 기록</b>에 오늘 잰 혈압이나 혈당을 적어 저장해 보세요. 저장하면 이 목록과 통계·그래프가 바로 바뀝니다.';
      }
    }
  }

  function renderPreview() {
    $('summaryPreview').textContent = BL.summaryText(state.records, todayKey(), CFG.siteUrl || '');
  }

  function renderAll() {
    renderSummary();
    renderStats();
    renderChart();
    renderList();
    renderPreview();
  }

  /* ══════════════════════════════════════════════════════════
     입력 폼
     ══════════════════════════════════════════════════════════ */
  var ERR_IDS = ['entryDateErr', 'entryTimeErr', 'entryBpErr', 'entryPulseErr', 'entryGluErr', 'entryMemoErr', 'entryFormErr'];

  function clearErrors() {
    ERR_IDS.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.textContent = '';
      el.hidden = true;
    });
  }

  function showErrors(errors) {
    var map = {
      date: 'entryDateErr', time: 'entryTimeErr',
      sys: 'entryBpErr', dia: 'entryBpErr', period: 'entryFormErr', form: 'entryFormErr',
      pulse: 'entryPulseErr', glucose: 'entryGluErr', glucoseTag: 'entryGluErr', memo: 'entryMemoErr'
    };
    var order = ['date', 'time', 'period', 'form', 'sys', 'dia', 'pulse', 'glucose', 'glucoseTag', 'memo'];
    var acc = {};
    order.forEach(function (k) {
      if (!errors || !errors[k]) return;
      var id = map[k];
      if (!id) return;
      acc[id] = acc[id] ? (acc[id] + ' ' + errors[k]) : errors[k];
    });
    var firstId = null;
    order.forEach(function (k) { if (!firstId && errors && errors[k] && map[k]) firstId = map[k]; });
    ERR_IDS.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (acc[id]) { el.textContent = acc[id]; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
    });
    var focusMap = {
      entryDateErr: 'entryDate', entryTimeErr: 'entryTime', entryPulseErr: 'entryPulse',
      entryGluErr: 'entryGlucose', entryMemoErr: 'entryMemo', entryBpErr: 'entrySys', entryFormErr: 'entrySys'
    };
    var fid = focusMap[firstId];
    if (fid && $(fid)) { try { $(fid).focus(); } catch (e) { /* ignore */ } }
  }

  function setFormMode() {
    var editing = !!ui.editingId;
    $('entryTitle').textContent = editing ? '1. 측정 기록 — 기록 수정' : '1. 측정 기록 — 오늘 빠른 입력';
    $('entrySave').textContent = editing ? '수정 저장' : '＋ 기록 저장';
    $('entryCancelEdit').hidden = !editing;
    $('entryCard').classList.toggle('is-editing', editing);
  }

  function clearNumericFields() {
    ['entrySys', 'entryDia', 'entryPulse', 'entryGlucose', 'entryMemo'].forEach(function (id) { $(id).value = ''; });
  }

  function exitEditMode(clearFields) {
    ui.editingId = null;
    setFormMode();
    if (clearFields) clearNumericFields();
    clearErrors();
  }

  function setDefaultDateTime() {
    $('entryDate').value = todayKey();
    $('entryTime').value = nowTimeStr();
    ui.period = BL.periodFromHour(new Date().getHours());
    paintPressed($('periodSeg'), 'data-period', ui.period);
    paintPressed($('glucoseSeg'), 'data-tag', ui.glucoseTag);
  }

  function startEdit(id) {
    var r = BL.findRecord(state.records, id);
    if (!r) return;
    ui.editingId = id;
    $('entryDate').value = r.date;
    $('entryTime').value = r.time;
    ui.period = r.period;
    paintPressed($('periodSeg'), 'data-period', ui.period);
    $('entrySys').value = r.sys === null || r.sys === undefined ? '' : String(r.sys);
    $('entryDia').value = r.dia === null || r.dia === undefined ? '' : String(r.dia);
    $('entryPulse').value = r.pulse === null || r.pulse === undefined ? '' : String(r.pulse);
    $('entryGlucose').value = r.glucose === null || r.glucose === undefined ? '' : String(r.glucose);
    ui.glucoseTag = r.glucoseTag === 'after' ? 'after' : 'before';
    paintPressed($('glucoseSeg'), 'data-tag', ui.glucoseTag);
    $('entryMemo').value = r.memo || '';
    setFormMode();
    clearErrors();
    var card = $('entryCard');
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try { $('entrySys').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  function onSubmit(e) {
    if (e) e.preventDefault();
    clearErrors();
    var input = {
      date: $('entryDate').value,
      time: $('entryTime').value,
      period: ui.period,
      sys: $('entrySys').value,
      dia: $('entryDia').value,
      pulse: $('entryPulse').value,
      glucose: $('entryGlucose').value,
      glucoseTag: ui.glucoseTag,
      memo: $('entryMemo').value
    };
    var wasEdit = !!ui.editingId;
    var res = BL.saveRecord(state.records, ui.editingId, input, Date.now());
    if (!res.ok) {
      showErrors(res.errors);
      toast('입력값을 확인해 주세요');
      return;
    }
    state.records = res.records;
    saveState();
    exitEditMode(true);
    $('entryDate').value = res.record.date;
    $('entryTime').value = res.record.time;
    ui.period = res.record.period;
    paintPressed($('periodSeg'), 'data-period', ui.period);
    renderAll();
    var bits = [];
    if (BL.hasBp(res.record)) bits.push(res.record.sys + '/' + res.record.dia);
    if (BL.hasGlucose(res.record) && !BL.hasBp(res.record)) bits.push('혈당 ' + res.record.glucose);
    toast((wasEdit ? '기록을 수정했어요' : '기록을 저장했어요') + (bits.length ? ' · ' + bits.join(' · ') : ''));
  }

  function onDelete(id) {
    askConfirm('기록 삭제', '이 기록을 지울까요? 되돌릴 수 없어요.', '삭제').then(function (ok) {
      if (!ok) return;
      var res = BL.deleteRecord(state.records, id);
      if (!res.removed) { toast('지울 기록을 찾지 못했어요'); return; }
      state.records = res.records;
      if (ui.editingId === id) exitEditMode(true);
      saveState();
      renderAll();
      toast('기록을 삭제했어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     복사 · 내보내기 · 가져오기
     ══════════════════════════════════════════════════════════ */
  function copyText(text, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        toast(ok ? okMsg : '복사에 실패했어요');
      } catch (e) { toast('복사에 실패했어요'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    } else {
      fallback();
    }
  }

  function downloadBlob(text, type, filename) {
    try {
      var blob = new Blob([text], { type: type });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch (e) { return false; }
  }

  function onCopySummary() {
    copyText($('summaryPreview').textContent || '', '요약을 복사했어요 — 붙여넣기 하세요');
  }

  function onCsv() {
    var text = BL.toCsv(state.records);
    if (downloadBlob(text, 'text/csv;charset=utf-8', 'bp-log-' + todayKey() + '.csv')) toast('CSV 파일을 내려받았어요');
    else toast('내보내기에 실패했어요');
  }

  function onExport() {
    var text = JSON.stringify(BL.toBackup(state), null, 2);
    if (downloadBlob(text, 'application/json', 'bp-log-backup-' + todayKey() + '.json')) toast('백업 파일을 내려받았어요');
    else toast('내보내기에 실패했어요');
  }

  function onImportFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = BL.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 기록으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        ui.filter = 'all';
        paintPressed($('filterSeg'), 'data-filter', ui.filter);
        exitEditMode(true);
        saveState();
        renderAll();
        toast('백업을 가져왔어요 · ' + state.records.length + '건');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onResetAll() {
    askConfirm('전체 초기화', '저장한 혈압·혈당 기록을 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = BL.defaultState();
      ui.filter = 'all';
      paintPressed($('filterSeg'), 'data-filter', ui.filter);
      exitEditMode(true);
      saveState();
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    $('periodSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-period]');
      if (!b) return;
      ui.period = b.getAttribute('data-period');
      paintPressed($('periodSeg'), 'data-period', ui.period);
    });
    $('glucoseSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-tag]');
      if (!b) return;
      ui.glucoseTag = b.getAttribute('data-tag');
      paintPressed($('glucoseSeg'), 'data-tag', ui.glucoseTag);
    });
    $('rangeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-range]');
      if (!b) return;
      ui.range = Number(b.getAttribute('data-range')) || 7;
      paintPressed($('rangeSeg'), 'data-range', ui.range);
      renderStats();
    });
    $('filterSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-filter]');
      if (!b) return;
      ui.filter = b.getAttribute('data-filter');
      paintPressed($('filterSeg'), 'data-filter', ui.filter);
      renderList();
    });
    $('recordList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'edit') startEdit(id);
      else if (act === 'del') onDelete(id);
    });
    $('entryForm').addEventListener('submit', onSubmit);
    $('entryCancelEdit').addEventListener('click', function () {
      exitEditMode(true);
      setDefaultDateTime();
      renderAll();
      toast('수정을 취소했어요');
    });
    $('copySummaryBtn').addEventListener('click', onCopySummary);
    $('csvBtn').addEventListener('click', onCsv);
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('resetBtn').addEventListener('click', onResetAll);
  }

  /* ══════════════════════════════════════════════════════════
     테마 · 서비스워커 · 초기화
     ══════════════════════════════════════════════════════════ */
  function initTheme() {
    var btn = $('themeBtn'), icon = $('themeIcon');
    if (!btn) return;
    function cur() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
    function paint() {
      if (icon) icon.textContent = cur() === 'light' ? '☾' : '☀';
      btn.setAttribute('aria-label', cur() === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환');
    }
    btn.addEventListener('click', function () {
      var next = cur() === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pickle-theme', next); localStorage.setItem('hub-theme', next); } catch (e) { /* ignore */ }
      paint();
    });
    paint();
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
    bindConfirm();
    setDefaultDateTime();
    paintPressed($('rangeSeg'), 'data-range', ui.range);
    paintPressed($('filterSeg'), 'data-filter', ui.filter);
    bindEvents();
    initTheme();
    setFormMode();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
