/*!
 * app.js — 운동 칼로리·만보 걷기 계산기 화면 (107호 /exercise-burn/)
 * 계산은 calc.js(ExerciseBurn)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.EXERCISE_BURN_CONFIG || {};
  var EB = window.ExerciseBurn;
  if (!EB) return;

  var KEY = CFG.storageKey || 'exerciseBurn.v1';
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

  function todayKey() { return EB.toKey(new Date()); }
  function round1Num(x) { return Math.floor(Number(x) * 10 + 0.5) / 10; }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return EB.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return EB.defaultState();
  }

  var state = loadState();
  var ui = {
    mode: 'burn',
    revMode: 'steps',
    unit: 'steps',
    range: 7,
    editingId: null
  };

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
    var st = $('saveState');
    if (st) {
      var d = new Date();
      st.textContent = '저장됨 ' + EB.pad2(d.getHours()) + ':' + EB.pad2(d.getMinutes());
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

  /* ── 운동 종목 선택지 채우기 ─────────────────────────────── */
  function fillActivitySelect() {
    var sel = $('calcActivity');
    if (!sel) return;
    var html = '';
    EB.GROUPS.forEach(function (g) {
      var opts = EB.ACTIVITIES.filter(function (a) { return a.group === g.key; });
      if (!opts.length) return;
      html += '<optgroup label="' + esc(g.label) + '">';
      opts.forEach(function (a) {
        html += '<option value="' + esc(a.id) + '">' + esc(a.emoji + ' ' + a.name + ' — ' + a.met + ' MET') + '</option>';
      });
      html += '</optgroup>';
    });
    sel.innerHTML = html;
    sel.value = 'walk_mod';
  }

  /* ══════════════════════════════════════════════════════════
     상단 요약 3숫자
     ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var tk = todayKey();
    var today = EB.statsFor(state.records, tk, 1);
    var s7 = EB.statsFor(state.records, tk, 7);
    var s30 = EB.statsFor(state.records, tk, 30);

    $('sumToday').textContent = EB.fmtInt(today.sumKcal);
    $('sumTodaySub').textContent = today.count
      ? ('기록 ' + today.count + '회 · ' + today.totalMinutes + '분')
      : '오늘 운동을 기록해 보세요';

    $('sumWeek').textContent = EB.fmtInt(s7.sumKcal);
    $('sumWeekSub').textContent = s7.count
      ? ('하루 평균 ' + EB.fmtInt(s7.avgPerDay) + ' kcal')
      : '아직 7일 기록이 없어요';

    $('sumMonth').textContent = EB.fmtInt(s30.sumKcal);
    $('sumMonthSub').textContent = s30.count
      ? ('기록 ' + s30.count + '회 · ' + s30.totalMinutes + '분')
      : '아직 30일 기록이 없어요';
  }

  /* ══════════════════════════════════════════════════════════
     탭 1 — 운동 소모 칼로리 (실시간 계산)
     ══════════════════════════════════════════════════════════ */
  function readWeight() {
    var raw = $('calcWeight').value;
    var w = EB.parseNum(raw);
    if (!EB.hasVal(raw) || isNaN(w) || w < EB.LIMITS.weightMin || w > EB.LIMITS.weightMax) return null;
    if (Math.abs(w * 10 - Math.round(w * 10)) > 1e-9) return null;
    return Math.round(w * 10) / 10;
  }

  function readMinutes() {
    var raw = $('calcMinutes').value;
    var m = EB.parseNum(raw);
    if (!EB.hasVal(raw) || isNaN(m) || Math.floor(m) !== m || m < EB.LIMITS.minMin || m > EB.LIMITS.minMax) return null;
    return m;
  }

  function renderBurn() {
    var w = readWeight();
    var min = readMinutes();
    var act = EB.findActivity($('calcActivity').value);
    var big = $('kcalBig'), meta = $('kcalMeta'), formula = $('kcalFormula'),
      foodUl = $('foodList'), tenk = $('tenkLine'), fat = $('fatLine');

    if (!w || !min || !act) {
      big.textContent = '—';
      meta.textContent = !w ? '체중을 30~250kg 사이로 넣어 주세요'
        : (!min ? '운동 시간을 1~600분 사이 정수로 넣어 주세요' : '운동 종목을 골라 주세요');
      formula.textContent = '';
      foodUl.innerHTML = '';
      tenk.textContent = '';
      fat.textContent = '';
      return;
    }

    var b = EB.burnFor(act.id, w, min);
    big.textContent = EB.fmtInt(b.kcal);
    meta.textContent = b.emoji + ' ' + b.name + ' · ' + b.met + ' MET · ' + b.minutes + '분 · 체중 ' + EB.fmtWeight(w) + 'kg';
    formula.textContent = 'MET × 3.5 × 체중 ÷ 200 × 시간 = ' + b.met + ' × 3.5 × ' + EB.fmtWeight(w)
      + ' ÷ 200 × ' + b.minutes + ' = ' + b.raw + ' → ' + b.kcal + ' kcal (MET × 체중 × 시간(h) × 1.05 와 같은 식)';

    foodUl.innerHTML = EB.foodsFor(b.kcal).map(function (f) {
      return '<li class="food-item"><span class="food-emoji" aria-hidden="true">' + esc(f.emoji) + '</span>' +
        '<span class="food-body"><span class="food-name">' + esc(f.name) + '</span>' +
        '<span class="food-val">' + esc(f.text) + '<small>' + esc(f.unit) + '</small></span></span></li>';
    }).join('');

    var info10 = EB.stepsInfo(EB.STEPS_10K, w);
    var tenkT = info10.kcal10k > 0 ? Math.floor((b.kcal * 20 + info10.kcal10k) / (2 * info10.kcal10k)) : 0;
    tenk.innerHTML = '만보(10,000걸음)로 바꾸면 <b>' + esc(EB.fmtCount(tenkT / 10)) + '회분</b> — 만보 1회 ≈ <b>'
      + esc(EB.fmtInt(info10.kcal10k)) + ' kcal</b> (체중 ' + esc(EB.fmtWeight(w)) + 'kg · 7.0 km · 약 '
      + esc(EB.fmtDuration(info10.minutesRounded)) + ').';

    if (b.kcal > 0) {
      var need = Math.ceil(EB.KCAL_PER_KG_FAT / b.kcal);
      var weeks = (Math.round(need / 7 * 10) / 10).toFixed(1);
      fat.innerHTML = '체지방 1kg(7,700 kcal)까지: 이 운동 <b>' + esc(EB.fmtInt(need)) + '회</b> · 매일 1회면 <b>'
        + esc(EB.fmtInt(need)) + '일</b> (약 ' + esc(weeks) + '주).';
    } else {
      fat.textContent = '체지방 1kg(7,700 kcal)까지 필요한 횟수는 운동 시간이 1분 이상일 때 계산돼요.';
    }
  }

  /* ══════════════════════════════════════════════════════════
     탭 2 — 만보·목표 칼로리 역산
     ══════════════════════════════════════════════════════════ */
  function revTableHtml(list, topId) {
    return list.map(function (a) {
      return '<li class="rev-item' + (a.id === topId ? ' is-top' : '') + '">' +
        '<span class="rev-emoji" aria-hidden="true">' + esc(a.emoji) + '</span>' +
        '<span class="rev-name">' + esc(a.name) + ' <small>' + esc(a.met) + ' MET</small></span>' +
        '<span class="rev-min">' + esc(EB.fmtDuration(a.minutes)) + '</span></li>';
    }).join('');
  }

  function clearRevOutput(msg) {
    $('revBig').textContent = '—';
    $('revBigUnit').textContent = '';
    $('revMeta').textContent = msg || '';
    $('revNote').textContent = '';
    $('revTableTitle').textContent = '종목별 필요 시간';
    $('revTable').innerHTML = '';
  }

  function renderReverse() {
    var w = readWeight();
    if (!w) { clearRevOutput('체중을 30~250kg 사이로 넣어 주세요'); return; }
    var wTxt = EB.fmtWeight(w);

    if (ui.revMode === 'steps') {
      var raw = $('revInput').value;
      var v = EB.parseNum(raw);
      var errEl = $('revInputErr');
      var bad = '';
      var steps = null;
      if (ui.unit === 'steps') {
        if (!EB.hasVal(raw) || isNaN(v)) bad = '걸음 수를 적어 주세요.';
        else if (Math.floor(v) !== v) bad = '걸음 수는 정수로 적어 주세요.';
        else if (v < EB.LIMITS.stepsMin || v > EB.LIMITS.stepsMax) bad = '걸음 수는 1~200,000 사이로 적어 주세요.';
        else steps = v;
      } else {
        if (!EB.hasVal(raw) || isNaN(v)) bad = '거리(km)를 적어 주세요.';
        else if (v < EB.LIMITS.kmMin || v > EB.LIMITS.kmMax) bad = '거리는 0.1~140 km 사이로 적어 주세요.';
        else steps = EB.kmToSteps(v);
      }
      if (bad) {
        errEl.textContent = bad; errEl.hidden = false;
        clearRevOutput('입력값을 확인해 주세요');
        return;
      }
      errEl.textContent = ''; errEl.hidden = true;
      var info = EB.stepsInfo(steps, w);
      $('revBigLabel').textContent = '걸음으로 계산한 칼로리';
      $('revBig').textContent = EB.fmtInt(info.kcal);
      $('revBigUnit').textContent = 'kcal';
      $('revMeta').textContent = EB.fmtInt(info.steps) + '걸음 · ' + info.km.toFixed(1) + ' km · 보통 걷기(4.8 km/h)로 약 '
        + EB.fmtDuration(info.minutesRounded);
      var perStep = info.steps > 0 ? (info.kcal / info.steps) : 0;
      $('revNote').innerHTML = '만보(10,000걸음) <b>' + esc(EB.fmtCount(info.tenkCount)) + '회분</b> · 걸음당 약 <b>'
        + esc(perStep.toFixed(2)) + ' kcal</b> (체중 ' + esc(wTxt) + 'kg 기준)';
      $('revTableTitle').textContent = '같은 ' + EB.fmtInt(info.kcal) + ' kcal를 태우는 종목별 시간 (빠른 순)';
      var list = EB.reverseFor(info.kcal, w);
      $('revTable').innerHTML = revTableHtml(list, list.length ? list[0].id : null);
      return;
    }

    /* 목표 kcal 모드 */
    var rawG = $('revGoal').value;
    var g = EB.parseNum(rawG);
    var errG = $('revGoalErr');
    var badG = '';
    if (!EB.hasVal(rawG) || isNaN(g)) badG = '목표 칼로리를 적어 주세요.';
    else if (Math.floor(g) !== g) badG = '목표 칼로리는 정수로 적어 주세요.';
    else if (g < EB.LIMITS.goalMin || g > EB.LIMITS.goalMax) badG = '목표 칼로리는 10~20,000 kcal 사이로 적어 주세요.';
    if (badG) {
      errG.textContent = badG; errG.hidden = false;
      clearRevOutput('입력값을 확인해 주세요');
      return;
    }
    errG.textContent = ''; errG.hidden = true;
    var gInfo = EB.stepsForKcal(g, w);
    $('revBigLabel').textContent = '목표 소모 칼로리';
    $('revBig').textContent = EB.fmtInt(g);
    $('revBigUnit').textContent = 'kcal';
    $('revMeta').textContent = '보통 걷기(4.8 km/h)로 약 ' + EB.fmtDuration(gInfo.minutesRounded) + ' · 약 '
      + EB.fmtInt(gInfo.steps) + '걸음 · ' + gInfo.km.toFixed(1) + ' km';
    $('revNote').innerHTML = '만보(10,000걸음) <b>' + esc(EB.fmtCount(gInfo.tenkCount)) + '회분</b> · 만보 1회 ≈ <b>'
      + esc(EB.fmtInt(gInfo.kcal10k)) + ' kcal</b> (체중 ' + esc(wTxt) + 'kg 기준)';
    $('revTableTitle').textContent = '목표 ' + EB.fmtInt(g) + ' kcal를 태우는 종목별 시간 (빠른 순)';
    var list2 = EB.reverseFor(g, w);
    $('revTable').innerHTML = revTableHtml(list2, list2.length ? list2[0].id : null);
  }

  /* ══════════════════════════════════════════════════════════
     기록 통계
     ══════════════════════════════════════════════════════════ */
  function renderStats() {
    var tk = todayKey();
    var s = EB.statsFor(state.records, tk, ui.range);
    var d = EB.deltaFor(state.records, tk, ui.range);

    $('statsRange').textContent = s.fromKey + ' ~ ' + s.toKey + ' · ' + s.days + '일';

    $('statSum').textContent = EB.fmtInt(s.sumKcal);
    $('statSumSub').textContent = '기록 ' + s.count + '회 · ' + s.totalMinutes + '분';

    $('statAvg').textContent = EB.fmtInt(s.avgPerDay);
    $('statAvgSub').textContent = '최근 ' + s.days + '일 ÷ ' + s.days + '일';

    $('statMinutes').textContent = EB.fmtInt(s.totalMinutes);
    $('statMinutesSub').textContent = '1회 평균 ' + s.avgMinutes + '분';

    $('statCount').textContent = String(s.count);
    $('statCountSub').textContent = '기록한 날 ' + s.activeDays + '일';

    var ul = $('topActivityList'), empty = $('topEmpty');
    if (s.byActivity.length) {
      ul.hidden = false;
      empty.hidden = true;
      ul.innerHTML = s.byActivity.slice(0, 5).map(function (a) {
        return '<li class="top-item"><span class="top-emoji" aria-hidden="true">' + esc(a.emoji) + '</span>' +
          '<span class="top-name">' + esc(a.name) + ' <small>' + a.count + '회 · ' + a.minutes + '분</small></span>' +
          '<span class="top-kcal">' + esc(EB.fmtInt(a.kcal)) + ' kcal</span></li>';
      }).join('');
    } else {
      ul.hidden = true;
      ul.innerHTML = '';
      empty.hidden = false;
    }

    var dl = $('deltaLine');
    if (d.hasCur && d.hasPrev) {
      var cls = d.delta > 0 ? 'delta-up' : (d.delta < 0 ? 'delta-down' : 'delta-flat');
      var sign = d.delta > 0 ? '+' : (d.delta < 0 ? '-' : '');
      dl.innerHTML = '<b>직전 ' + d.span + '일 대비</b> — <span class="' + cls + '">' + sign + esc(EB.fmtInt(Math.abs(d.delta)))
        + ' kcal' + (d.pct !== null ? ' (' + esc(EB.fmtSigned(d.pct)) + '%)' : '') + '</span>';
    } else if (!d.hasCur && !d.hasPrev) {
      dl.textContent = '직전 기간 대비 변화: 운동 기록이 쌓이면 보여 드려요.';
    } else if (d.hasCur && !d.hasPrev) {
      dl.textContent = '직전 기간 대비 변화: 그 앞 기간 기록이 없어 아직 비교할 수 없어요.';
    } else {
      dl.textContent = '직전 기간 대비 변화: 이번 기간 운동 기록이 없어요.';
    }
  }

  /* ══════════════════════════════════════════════════════════
     최근 7일 바 차트 (SVG)
     ══════════════════════════════════════════════════════════ */
  function buildChartSvg(m) {
    var g = m.geom;
    var right = g.w - g.padR, bottom = g.h - g.padB;
    var s = '<svg viewBox="0 0 ' + g.w + ' ' + g.h + '" role="img" aria-label="최근 ' + m.days + '일 소모 칼로리 막대 그래프">';

    m.ticks.forEach(function (t) {
      s += '<line class="chart-grid-line" x1="' + g.padL + '" y1="' + t.y + '" x2="' + right + '" y2="' + t.y + '"></line>';
      s += '<text class="chart-tick" x="' + (g.padL - 5) + '" y="' + (t.y + 3) + '" text-anchor="end">' + t.v + '</text>';
    });
    s += '<line class="chart-axis" x1="' + g.padL + '" y1="' + bottom + '" x2="' + right + '" y2="' + bottom + '"></line>';

    m.bars.forEach(function (b) {
      var tip = b.label + ' (' + b.weekday + ') · ' + EB.fmtInt(b.kcal) + ' kcal' + (b.count ? ' · ' + b.count + '회' : '');
      if (b.h > 0) {
        s += '<rect class="chart-bar' + (b.isToday ? ' is-today' : '') + '" x="' + b.x + '" y="' + b.y + '" width="' + b.w
          + '" height="' + b.h + '" rx="3"><title>' + esc(tip) + '</title></rect>';
      }
      if (b.showValue) {
        s += '<text class="chart-bar-val" x="' + (b.x + b.w / 2) + '" y="' + (b.y - 4) + '" text-anchor="middle">'
          + esc(EB.fmtInt(b.kcal)) + '</text>';
      }
      s += '<text class="chart-x' + (b.isToday ? ' is-today' : '') + '" x="' + (b.x + b.w / 2) + '" y="' + (g.h - 8)
        + '" text-anchor="middle">' + esc(b.label) + '</text>';
    });

    s += '</svg>';
    return s;
  }

  function renderChart() {
    var tk = todayKey();
    var m = EB.chartModel(state.records, tk);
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

    var s7 = EB.statsFor(state.records, tk, 7);
    var maxTxt = '';
    if (m.maxDate && m.maxKcal > 0) maxTxt = ' · 가장 많이 태운 날 <b>' + esc(EB.fmtDateShort(m.maxDate)) + ' ' + esc(EB.fmtInt(m.maxKcal)) + ' kcal</b>';
    note.innerHTML = '최근 7일 합계 <b>' + esc(EB.fmtInt(s7.sumKcal)) + ' kcal</b> · 하루 평균 <b>' + esc(EB.fmtInt(s7.avgPerDay))
      + ' kcal</b>' + maxTxt + '. 세로축은 0~' + m.yMax + ' kcal입니다.';
  }

  /* ══════════════════════════════════════════════════════════
     기록 목록
     ══════════════════════════════════════════════════════════ */
  function recItemHtml(r) {
    var act = EB.findActivity(r.activityId);
    var grp = act ? act.group : 'walk';
    var name = act ? act.name : r.activityId;
    var emoji = act ? act.emoji : '🏃';
    var when = EB.fmtDateShort(r.date);
    var h = '<li class="record-item is-' + esc(grp) + '" data-id="' + esc(r.id) + '">' +
      '<div class="rec-top">' +
        '<span class="rec-date">' + esc(when) + '<span class="rec-tag">' + esc(EB.groupLabel(grp)) + '</span></span>' +
        '<span class="rec-kcal">' + esc(EB.fmtInt(r.kcal)) + '<small>kcal</small></span>' +
      '</div>' +
      '<div class="rec-main">' +
        '<span class="rec-name">' + esc(emoji + ' ' + name) + '</span>' +
        '<span class="rec-meta">' + r.minutes + '분 · ' + esc(EB.fmtWeight(r.weightKg)) + 'kg · ' + (act ? act.met : '') + ' MET</span>' +
      '</div>';
    if (r.memo) h += '<p class="rec-memo">' + esc(r.memo) + '</p>';
    h += '<div class="rec-bottom">' +
      '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(when + ' ' + name + ' 기록 수정') + '">✎ 수정</button>' +
      '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(when + ' ' + name + ' 기록 삭제') + '">✕ 삭제</button>' +
      '</div></li>';
    return h;
  }

  function renderList() {
    var list = EB.sortRecords(state.records);
    $('recordList').innerHTML = list.map(recItemHtml).join('');

    var total = 0;
    list.forEach(function (r) { total += Number(r.kcal) || 0; });
    $('listSummary').textContent = '전체 ' + list.length + '건 · 합계 ' + EB.fmtInt(total) + ' kcal';

    var empty = $('listEmpty');
    if (list.length) {
      empty.hidden = true;
    } else {
      empty.hidden = false;
      $('listEmptyTitle').textContent = '아직 운동 기록이 없어요';
      $('listEmptyDesc').innerHTML = '위 <b>1. 운동 칼로리 계산기</b>에서 오늘 한 운동을 골라 <b>＋ 오늘 기록에 저장</b>을 눌러 보세요. 저장하면 통계와 7일 바 차트가 바로 바뀝니다.';
    }
  }

  function renderPreview() {
    $('summaryPreview').textContent = EB.summaryText(state.records, todayKey(), CFG.siteUrl || '');
  }

  function renderAll() {
    renderSummary();
    renderBurn();
    renderReverse();
    renderStats();
    renderChart();
    renderList();
    renderPreview();
  }

  /* ══════════════════════════════════════════════════════════
     입력 폼
     ══════════════════════════════════════════════════════════ */
  var ERR_IDS = ['calcWeightErr', 'calcActivityErr', 'calcMinutesErr', 'calcDateErr', 'calcMemoErr', 'calcFormErr'];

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
      weight: 'calcWeightErr', activity: 'calcActivityErr', minutes: 'calcMinutesErr',
      date: 'calcDateErr', memo: 'calcMemoErr', form: 'calcFormErr'
    };
    var order = ['date', 'activity', 'minutes', 'weight', 'memo', 'form'];
    var firstId = null;
    ERR_IDS.forEach(function (id) {
      var el = $(id);
      if (el) { el.textContent = ''; el.hidden = true; }
    });
    order.forEach(function (k) {
      if (!errors || !errors[k]) return;
      var id = map[k];
      if (!id) return;
      var el = $(id);
      if (el) { el.textContent = errors[k]; el.hidden = false; }
      if (!firstId) firstId = id;
    });
    var focusMap = {
      calcDateErr: 'calcDate', calcActivityErr: 'calcActivity', calcMinutesErr: 'calcMinutes',
      calcWeightErr: 'calcWeight', calcMemoErr: 'calcMemo', calcFormErr: 'calcMinutes'
    };
    var fid = focusMap[firstId];
    if (fid && $(fid)) { try { $(fid).focus(); } catch (e) { /* ignore */ } }
  }

  function setFormMode() {
    var editing = !!ui.editingId;
    $('calcTitle').textContent = editing ? '1. 운동 칼로리 계산기 — 기록 수정' : '1. 운동 칼로리 · 만보 역산 계산기';
    $('calcSave').textContent = editing ? '수정 저장' : '＋ 오늘 기록에 저장';
    $('calcCancelEdit').hidden = !editing;
    $('calcCard').classList.toggle('is-editing', editing);
  }

  function setDefaultForm() {
    var d = new Date();
    $('calcDate').value = EB.toKey(d);
    $('calcActivity').value = 'walk_mod';
    $('calcMinutes').value = '30';
    $('calcWeight').value = '70';
    $('calcMemo').value = '';
  }

  function exitEditMode(clearMemo) {
    ui.editingId = null;
    setFormMode();
    if (clearMemo) $('calcMemo').value = '';
    clearErrors();
  }

  function startEdit(id) {
    var r = EB.findRecord(state.records, id);
    if (!r) return;
    ui.editingId = id;
    ui.mode = 'burn';
    paintPressed($('calcModeSeg'), 'data-mode', ui.mode);
    $('burnPanel').hidden = false;
    $('revPanel').hidden = true;
    $('calcDate').value = r.date;
    $('calcActivity').value = r.activityId;
    $('calcMinutes').value = String(r.minutes);
    $('calcWeight').value = EB.fmtWeight(r.weightKg);
    $('calcMemo').value = r.memo || '';
    setFormMode();
    clearErrors();
    renderAll();
    var card = $('calcCard');
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try { $('calcMinutes').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  function onSubmit(e) {
    if (e) e.preventDefault();
    clearErrors();
    var input = {
      date: $('calcDate').value,
      activityId: $('calcActivity').value,
      minutes: $('calcMinutes').value,
      weightKg: $('calcWeight').value,
      memo: $('calcMemo').value
    };
    var wasEdit = !!ui.editingId;
    var res = EB.saveRecord(state.records, ui.editingId, input, Date.now());
    if (!res.ok) {
      showErrors(res.errors);
      toast('입력값을 확인해 주세요');
      return;
    }
    state.records = res.records;
    saveState();
    exitEditMode(true);
    $('calcDate').value = res.record.date;
    $('calcActivity').value = res.record.activityId;
    $('calcMinutes').value = String(res.record.minutes);
    $('calcWeight').value = EB.fmtWeight(res.record.weightKg);
    renderAll();
    var act = EB.findActivity(res.record.activityId);
    toast((wasEdit ? '기록을 수정했어요' : '기록을 저장했어요') + ' · ' + (act ? act.name : '') + ' ' + res.record.minutes + '분 · ' + EB.fmtInt(res.record.kcal) + ' kcal');
  }

  function onDelete(id) {
    askConfirm('기록 삭제', '이 운동 기록을 지울까요? 되돌릴 수 없어요.', '삭제').then(function (ok) {
      if (!ok) return;
      var res = EB.deleteRecord(state.records, id);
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
    var text = EB.toCsv(state.records);
    if (downloadBlob(text, 'text/csv;charset=utf-8', 'exercise-burn-' + todayKey() + '.csv')) toast('CSV 파일을 내려받았어요');
    else toast('내보내기에 실패했어요');
  }

  function onExport() {
    var text = JSON.stringify(EB.toBackup(state), null, 2);
    if (downloadBlob(text, 'application/json', 'exercise-burn-backup-' + todayKey() + '.json')) toast('백업 파일을 내려받았어요');
    else toast('내보내기에 실패했어요');
  }

  function onImportFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = EB.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 기록으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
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
    askConfirm('전체 초기화', '저장한 운동 기록을 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = EB.defaultState();
      exitEditMode(true);
      setDefaultForm();
      saveState();
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    $('calcWeight').addEventListener('input', function () { renderBurn(); renderReverse(); });

    $('calcModeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-mode]');
      if (!b) return;
      ui.mode = b.getAttribute('data-mode');
      paintPressed($('calcModeSeg'), 'data-mode', ui.mode);
      $('burnPanel').hidden = ui.mode !== 'burn';
      $('revPanel').hidden = ui.mode !== 'reverse';
      if (ui.mode === 'reverse') renderReverse(); else renderBurn();
    });

    $('calcActivity').addEventListener('change', renderBurn);
    $('calcMinutes').addEventListener('input', renderBurn);

    $('quickMin').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-min]');
      if (!b) return;
      $('calcMinutes').value = b.getAttribute('data-min');
      renderBurn();
    });

    $('revSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-rev]');
      if (!b) return;
      ui.revMode = b.getAttribute('data-rev');
      paintPressed($('revSeg'), 'data-rev', ui.revMode);
      $('revStepsBlock').hidden = ui.revMode !== 'steps';
      $('revGoalBlock').hidden = ui.revMode !== 'kcal';
      renderReverse();
    });

    $('revUnitSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-unit]');
      if (!b) return;
      ui.unit = b.getAttribute('data-unit');
      paintPressed($('revUnitSeg'), 'data-unit', ui.unit);
      var inp = $('revInput');
      if (ui.unit === 'steps') {
        $('revInputLabel').textContent = '걸음 수 (걸음)';
        inp.min = '1'; inp.max = '200000'; inp.step = '1'; inp.value = '10000';
      } else {
        $('revInputLabel').textContent = '거리 (km)';
        inp.min = '0.1'; inp.max = '140'; inp.step = '0.1'; inp.value = '7';
      }
      $('revInputErr').hidden = true;
      renderReverse();
    });

    $('revInput').addEventListener('input', renderReverse);
    $('revGoal').addEventListener('input', renderReverse);

    $('revQuick').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-val]');
      if (!b) return;
      $('revInput').value = b.getAttribute('data-val');
      renderReverse();
    });
    $('revGoalQuick').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-val]');
      if (!b) return;
      $('revGoal').value = b.getAttribute('data-val');
      renderReverse();
    });

    $('rangeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-range]');
      if (!b) return;
      ui.range = Number(b.getAttribute('data-range')) || 7;
      paintPressed($('rangeSeg'), 'data-range', ui.range);
      renderStats();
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

    $('calcForm').addEventListener('submit', onSubmit);
    $('calcCancelEdit').addEventListener('click', function () {
      exitEditMode(true);
      $('calcDate').value = todayKey();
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
    fillActivitySelect();
    setDefaultForm();
    bindConfirm();
    paintPressed($('calcModeSeg'), 'data-mode', ui.mode);
    paintPressed($('revSeg'), 'data-rev', ui.revMode);
    paintPressed($('revUnitSeg'), 'data-unit', ui.unit);
    paintPressed($('rangeSeg'), 'data-range', ui.range);
    bindEvents();
    initTheme();
    setFormMode();
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
