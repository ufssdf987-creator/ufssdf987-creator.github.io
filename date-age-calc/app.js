/*!
 * app.js — 만 나이·날짜 차이·영업일·D-Day 계산기 화면 (109호 /date-age-calc/)
 * 계산은 calc.js(DateAgeCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.DATE_AGE_CONFIG || {};
  var DA = window.DateAgeCalc;
  if (!DA) return;

  var KEY = CFG.storageKey || 'dateAgeCalc.v1';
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
  function todayKey() { return DA.kstKey(Date.now()); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return DA.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return DA.defaultState();
  }

  var state = loadState();
  var ui = { tab: 'age', diffInc: true, bizMode: 'biz', bizDir: 'after' };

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
   * 1) 만 나이
   * ══════════════════════════════════════════════════════════ */
  var AGE_QUICK = [
    { act: 'today', label: '오늘 기준일로' },
    { birth: '2000-02-29', label: '2000-02-29 윤년생' },
    { birth: '1995-05-15', label: '1995-05-15' },
    { birth: '2024-01-01', label: '2024-01-01 아이' }
  ];
  function renderAgeQuick() {
    var box = $('ageQuick');
    if (!box) return;
    box.innerHTML = AGE_QUICK.map(function (q) {
      if (q.act === 'today') return '<button type="button" class="chip-btn" data-act="today">' + esc(q.label) + '</button>';
      return '<button type="button" class="chip-btn" data-birth="' + esc(q.birth) + '">' + esc(q.label) + '</button>';
    }).join('');
  }

  function renderAge() {
    clearErrs(['birthDateErr', 'baseDateErr']);
    var res = DA.ageCalc($('birthDate').value, $('baseDate').value);
    if (!res.ok) {
      showErr(res.field === 'birth' ? 'birthDateErr' : 'baseDateErr', res.error);
      $('ageBig').textContent = '—';
      $('ageBigUnit').textContent = '';
      $('ageMeta').textContent = '';
      $('ageGrid').innerHTML = '';
      $('ageNote').textContent = '';
      return;
    }
    $('ageBig').textContent = String(res.age);
    $('ageBigUnit').textContent = '세';
    $('ageMeta').textContent = res.meta + ' · ' + res.zodiac.label + ' ' + res.zodiac.emoji + ' · 생일 ' +
      (res.isBirthdayToday ? '오늘 🎂' : res.nextBirthdayText + ' (' + res.birthdayDdayText + ')');
    $('ageGrid').innerHTML = kvHtml(res.lines, 0);
    $('ageNote').textContent = '법적 나이는 만 나이예요(2023. 6. 28. 만 나이 통일법 시행). 연 나이는 기준 연도에서 출생 연도를 뺀 값, 세는 나이는 태어난 해를 1살로 세는 예전 방식이라 참고용이에요.' +
      (res.isLeapBirth ? ' 윤년 2월 29일생이라 평년에는 2월 28일을 생일로 계산했어요.' : '');
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 날짜 차이
   * ══════════════════════════════════════════════════════════ */
  function renderDiffQuick() {
    var box = $('diffQuick');
    if (!box) return;
    var t = todayKey();
    box.innerHTML = [
      { id: 'ytd', label: '올해 1/1 ~ 오늘' },
      { id: 'month', label: '최근 30일' },
      { id: 'p100', label: '오늘 ~ 100일 뒤' },
      { id: 'plus1y', label: '오늘 ~ 1년 뒤' }
    ].map(function (q) {
      return '<button type="button" class="chip-btn" data-preset="' + q.id + '">' + esc(q.label) + '</button>';
    }).join('');
    $('diffQuick').setAttribute('data-today', t);
  }
  function applyDiffPreset(id) {
    var t = todayKey();
    var y = t.slice(0, 4);
    if (id === 'ytd') { $('diffStart').value = y + '-01-01'; $('diffEnd').value = t; }
    else if (id === 'month') { $('diffStart').value = DA.addDays(t, -29); $('diffEnd').value = t; }
    else if (id === 'p100') { $('diffStart').value = t; $('diffEnd').value = DA.addDays(t, 100); }
    else if (id === 'plus1y') { $('diffStart').value = t; $('diffEnd').value = DA.addYearsClamped(t, 1); }
    renderDiff();
  }

  function renderDiff() {
    clearErrs(['diffStartErr', 'diffEndErr']);
    var res = DA.dateDiff($('diffStart').value, $('diffEnd').value, ui.diffInc);
    if (!res.ok) {
      showErr(res.field === 'start' ? 'diffStartErr' : 'diffEndErr', res.error);
      $('diffBigLabel').textContent = '총 일수 (시작일 ' + (ui.diffInc ? '포함' : '미포함') + ')';
      $('diffBig').textContent = '—';
      $('diffBigUnit').textContent = '';
      $('diffMeta').textContent = '';
      $('diffGrid').innerHTML = '';
      $('diffNote').textContent = '';
      return;
    }
    $('diffBigLabel').textContent = '총 일수 (시작일 ' + (res.inclusive ? '포함' : '미포함') + ')';
    $('diffBig').textContent = DA.fmtInt(res.count);
    $('diffBigUnit').textContent = '일';
    $('diffMeta').textContent = DA.fmtDateLong(res.startKey) + ' → ' + DA.fmtDateLong(res.endKey) + ' · ' + res.weeks + '주 ' + res.rem + '일';
    $('diffGrid').innerHTML = kvHtml(res.lines, 0);
    $('diffNote').textContent = (res.inclusive
      ? '시작일을 첫째 날(1일)로 세서 ' + DA.fmtInt(res.count) + '일이에요.'
      : '시작일 다음 날부터 세서 ' + DA.fmtInt(res.count) + '일이에요.') +
      ' 개월·연 계산은 달력 기준(1월 31일 + 1개월 = 2월 말일)이에요.';
  }

  /* ══════════════════════════════════════════════════════════
   * 3) N일 전/후 · 영업일
   * ══════════════════════════════════════════════════════════ */
  var BIZ_QUICK = [1, 3, 5, 10, 20];
  function renderBizQuick() {
    var box = $('bizQuick');
    if (!box) return;
    box.innerHTML = BIZ_QUICK.map(function (n) {
      return '<button type="button" class="chip-btn" data-n="' + n + '">' + n + '영업일</button>';
    }).join('');
  }
  function renderHolidayTable() {
    var tbl = $('holidayTable');
    if (!tbl) return;
    var rows = DA.holidayTable();
    var head = '<thead><tr><th>날짜</th><th>요일</th><th>공휴일</th></tr></thead>';
    var body = rows.map(function (h) {
      var wk = (h.weekday === '토' || h.weekday === '일');
      return '<tr><td>' + esc(h.key) + '</td><td>' + esc(h.weekday) + '</td><td' + (wk ? ' class="is-key"' : '') + '>' + esc(h.name) + '</td></tr>';
    }).join('');
    tbl.innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  function renderBiz() {
    clearErrs(['bizBaseErr', 'bizNErr']);
    var res = DA.bizDayCalc({ mode: ui.bizMode, base: $('bizBase').value, dir: ui.bizDir, n: $('bizN').value });
    if (!res.ok) {
      showErr(res.field === 'base' ? 'bizBaseErr' : 'bizNErr', res.error);
      $('bizBig').textContent = '—';
      $('bizBigUnit').textContent = '';
      $('bizMeta').textContent = '';
      $('bizFormula').textContent = '';
      $('bizGrid').innerHTML = '';
      $('bizNote').textContent = '';
      return;
    }
    var dirWord = res.dir === 'after' ? '이후' : '이전';
    $('bizBig').textContent = res.resultKey;
    $('bizBigUnit').textContent = '(' + res.resultWeekday + ')';
    $('bizMeta').textContent = '기준일 ' + DA.fmtDateLong(res.baseKey) + ' · ' + dirWord + ' ' +
      (res.mode === 'biz' ? '영업일 ' + DA.fmtInt(res.n) + '일' : '달력일 ' + DA.fmtInt(res.n) + '일');
    $('bizFormula').textContent = res.formula;
    $('bizGrid').innerHTML = kvHtml(res.lines, -1);
    $('bizNote').textContent = res.note;
  }

  /* ══════════════════════════════════════════════════════════
   * 4) D-Day 보관함 · 요약
   * ══════════════════════════════════════════════════════════ */
  function renderDdayPresets() {
    var box = $('ddayPresets');
    if (!box) return;
    var t = todayKey();
    var list = DA.presetsFor(t);
    box.innerHTML = list.map(function (p, i) {
      return '<button type="button" class="chip-btn" data-preset="' + i + '">' + esc(p.label) + '</button>';
    }).join('');
    box.setAttribute('data-list', JSON.stringify(list.map(function (p) { return { id: p.id, label: p.label, name: p.name, date: p.date }; })));
  }

  function renderDdays() {
    var t = todayKey();
    var s = DA.ddayStats(state.ddays, t);
    $('sumUpcoming').textContent = String(s.upcomingCount);
    $('sumPast').textContent = String(s.pastCount);
    $('sumAll').textContent = String(s.total);
    $('sumUpcomingSub').textContent = s.nearest
      ? (s.nearest.name + ' ' + DA.ddayInfo(s.nearest.date, t).text)
      : '아직 없어요';
    $('sumPastSub').textContent = s.recentPast
      ? (s.recentPast.name + ' ' + DA.ddayInfo(s.recentPast.date, t).text)
      : '지난 D-Day 없음';
    $('sumAllSub').textContent = '오늘 ' + t + ' 기준';

    var recs = DA.sortDdays(state.ddays, t);
    $('ddaySummary').textContent = '전체 ' + recs.length + '개 · 다가오는 ' + s.upcomingCount + '개' + (s.todayCount ? ' · 오늘 ' + s.todayCount + '개' : '');
    var empty = recs.length === 0;
    $('ddayEmpty').hidden = !empty;
    $('ddayList').hidden = empty;
    if (empty) { $('ddayList').innerHTML = ''; renderPreview(); return; }

    $('ddayList').innerHTML = recs.map(function (d) {
      var info = DA.ddayInfo(d.date, t);
      var rel = info.kind === 'today' ? '오늘!' : (info.kind === 'upcoming' ? info.absDays + '일 남음' : info.absDays + '일 지남');
      return '<li class="record-item is-' + info.kind + '" data-id="' + esc(d.id) + '">' +
        '<div class="dday-top">' +
          '<span class="dday-badge">' + esc(info.text) + '</span>' +
          '<span class="dday-name">' + esc(d.name) + '</span>' +
          '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(d.name) + ' 삭제">✕ 삭제</button>' +
        '</div>' +
        '<p class="rec-line dday-line"><span class="rec-date">' + esc(d.date) + ' (' + esc(info.weekday) + ')</span>' +
          '<span class="rec-arrow"> · </span><span class="rec-result">' + esc(rel) + '</span></p>' +
        '</li>';
    }).join('');
    renderPreview();
  }

  function renderPreview() {
    var pre = $('summaryPreview');
    if (pre) pre.textContent = DA.summaryText(state.ddays, todayKey());
  }

  function renderAll() {
    renderAge();
    renderDiff();
    renderBiz();
    renderDdays();
  }

  /* ── D-Day 추가 · 삭제 ──────────────────────────────────── */
  function addDdayItem(name, dateKey, okMsg) {
    clearErrs(['ddayNameErr', 'ddayDateErr']);
    var now = Date.now();
    var built = DA.buildDday(name, dateKey, now, state.ddays);
    if (!built.ok) {
      showErr(built.field === 'date' ? 'ddayDateErr' : 'ddayNameErr', built.error);
      toast(built.error);
      return false;
    }
    state.ddays = DA.addDday(state.ddays, built.item);
    saveState();
    renderDdays();
    var info = DA.ddayInfo(built.item.date, todayKey());
    toast(okMsg || ('‘' + built.item.name + '’ D-Day를 추가했어요 · ' + info.text));
    return true;
  }

  function addFromForm() {
    var ok = addDdayItem($('ddayName').value, $('ddayDate').value);
    if (ok) $('ddayName').value = '';
  }

  function addPreset(idx) {
    var box = $('ddayPresets');
    var list = [];
    try { list = JSON.parse(box.getAttribute('data-list') || '[]'); } catch (e) { list = []; }
    var p = list[idx];
    if (!p) return;
    addDdayItem(p.name, p.date, '‘' + p.label + '’ D-Day를 추가했어요 · ' + DA.ddayInfo(p.date, todayKey()).text);
  }

  function deleteDdayById(id) {
    var d = DA.findDday(state.ddays, id);
    if (!d) return;
    var info = DA.ddayInfo(d.date, todayKey());
    askConfirm('이 D-Day를 지울까요?\n' + d.name + ' · ' + d.date + ' (' + info.text + ')', '삭제', function () {
      state.ddays = DA.deleteDday(state.ddays, id);
      saveState();
      renderDdays();
      toast('D-Day를 지웠어요');
    });
  }

  function setTab(tab) {
    ui.tab = tab;
    ['age', 'diff', 'biz'].forEach(function (t) {
      var panel = $(t + 'Panel');
      if (panel) panel.hidden = t !== tab;
    });
    paintPressed($('tabSeg'), 'data-tab', tab);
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
    /* 탭 */
    $('tabSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-tab]');
      if (b) setTab(b.getAttribute('data-tab'));
    });

    /* 만 나이 */
    $('birthDate').addEventListener('input', renderAge);
    $('birthDate').addEventListener('change', renderAge);
    $('baseDate').addEventListener('input', renderAge);
    $('baseDate').addEventListener('change', renderAge);
    $('ageQuick').addEventListener('click', function (e) {
      var b = closest(e.target, 'button');
      if (!b) return;
      if (b.getAttribute('data-act') === 'today') {
        $('baseDate').value = todayKey();
      } else if (b.getAttribute('data-birth')) {
        $('birthDate').value = b.getAttribute('data-birth');
      }
      renderAge();
    });

    /* 날짜 차이 */
    $('diffStart').addEventListener('input', renderDiff);
    $('diffStart').addEventListener('change', renderDiff);
    $('diffEnd').addEventListener('input', renderDiff);
    $('diffEnd').addEventListener('change', renderDiff);
    $('diffIncSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-inc]');
      if (!b) return;
      ui.diffInc = b.getAttribute('data-inc') === 'true';
      paintPressed($('diffIncSeg'), 'data-inc', ui.diffInc ? 'true' : 'false');
      renderDiff();
    });
    $('diffQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-preset]');
      if (b) applyDiffPreset(b.getAttribute('data-preset'));
    });

    /* 영업일 */
    $('bizModeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-mode]');
      if (!b) return;
      ui.bizMode = b.getAttribute('data-mode');
      paintPressed($('bizModeSeg'), 'data-mode', ui.bizMode);
      renderBiz();
    });
    $('bizDirSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-dir]');
      if (!b) return;
      ui.bizDir = b.getAttribute('data-dir');
      paintPressed($('bizDirSeg'), 'data-dir', ui.bizDir);
      renderBiz();
    });
    $('bizBase').addEventListener('input', renderBiz);
    $('bizBase').addEventListener('change', renderBiz);
    $('bizN').addEventListener('input', renderBiz);
    $('bizQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-n]');
      if (!b) return;
      ui.bizMode = 'biz';
      ui.bizDir = 'after';
      paintPressed($('bizModeSeg'), 'data-mode', 'biz');
      paintPressed($('bizDirSeg'), 'data-dir', 'after');
      $('bizN').value = b.getAttribute('data-n');
      renderBiz();
    });

    /* D-Day 보관함 */
    $('ddayAdd').addEventListener('click', addFromForm);
    $('ddayName').addEventListener('input', function () { showErr('ddayNameErr', ''); });
    $('ddayDate').addEventListener('input', function () { showErr('ddayDateErr', ''); });
    $('ddayName').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addFromForm(); }
    });
    $('ddayPresets').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-preset]');
      if (b) addPreset(Number(b.getAttribute('data-preset')));
    });
    $('ddayList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (li) deleteDdayById(li.getAttribute('data-id'));
    });

    /* 데이터 관리 */
    $('copySummaryBtn').addEventListener('click', function () {
      copyText(DA.summaryText(state.ddays, todayKey()), '요약을 복사했어요');
    });
    $('csvBtn').addEventListener('click', function () {
      download('date-age-dday-' + todayKey() + '.csv', DA.toCsv(state.ddays, todayKey()), 'text/csv;charset=utf-8');
      toast('CSV 파일을 내려받았어요');
    });
    $('exportBtn').addEventListener('click', function () {
      download('date-age-calc-backup-' + todayKey() + '.json', JSON.stringify(DA.toBackup(state), null, 2), 'application/json');
      toast('JSON 백업을 내려받았어요');
    });
    $('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = DA.parseBackup(reader.result);
        if (!res.ok) { toast(res.error); return; }
        state = res.data;
        saveState();
        renderDdays();
        toast('D-Day ' + state.ddays.length + '개를 가져왔어요');
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('resetBtn').addEventListener('click', function () {
      askConfirm('저장한 D-Day ' + state.ddays.length + '개를 모두 지울까요? 되돌릴 수 없어요.', '전체 초기화', function () {
        state = DA.defaultState();
        saveState();
        renderDdays();
        toast('모든 D-Day를 지웠어요');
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
    /* 기본값 — 기준일은 오늘, 날짜 차이는 올해 1/1 ~ 오늘(시작일 포함) */
    $('birthDate').value = '1995-05-15';
    $('baseDate').value = t;
    $('diffStart').value = t.slice(0, 4) + '-01-01';
    $('diffEnd').value = t;
    $('bizBase').value = t;
    $('bizN').value = '5';

    renderAgeQuick();
    renderDiffQuick();
    renderBizQuick();
    renderHolidayTable();
    renderDdayPresets();
    paintPressed($('diffIncSeg'), 'data-inc', 'true');
    paintPressed($('bizModeSeg'), 'data-mode', ui.bizMode);
    paintPressed($('bizDirSeg'), 'data-dir', ui.bizDir);
    bindConfirm();
    bindEvents();
    initTheme();
    setTab(ui.tab);
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
