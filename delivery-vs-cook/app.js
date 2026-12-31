/*!
 * app.js — 배달 vs 집밥 한 달 식비 비교·절약 계산기 화면 (105호 /delivery-vs-cook/)
 * 계산은 calc.js(DeliveryVsCook)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.DELIVERY_VS_COOK_CONFIG || {};
  var DVC = window.DeliveryVsCook;
  if (!DVC) return;

  var KEY = CFG.storageKey || 'deliveryVsCook.v1';
  var $ = function (id) { return document.getElementById(id); };

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var COOK_UNIT_HINT = {
    cook: '장보기 식재료 가격을 1인 1끼로 나눈 값이에요. 식재료 단가 × 먹는 인원이 집밥 1끼 재료비입니다.',
    kit: '밀키트 1인분 가격이에요. 밀키트 단가 × 먹는 인원이 밀키트 1끼 비용입니다.'
  };

  function closest(el, sel) {
    while (el && el !== document) {
      if (el.matches && el.matches(sel)) return el;
      el = el.parentElement;
    }
    return null;
  }

  function todayKey() { return DVC.toKey(new Date()); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        var st = DVC.sanitizeState(obj);
        /* 저장된 적이 없으면(빈 객체 등) 기본값으로 */
        if (obj && typeof obj === 'object') return st;
      }
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return DVC.defaultState();
  }

  var state = loadState();
  var viewYear = 0;
  var viewMonth = 0;

  function setViewToToday() {
    var d = new Date();
    viewYear = d.getFullYear();
    viewMonth = d.getMonth() + 1;
  }
  setViewToToday();

  var dayDialogDate = null;

  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
    var st = $('saveState');
    if (st) {
      var d = new Date();
      var hh = (d.getHours() < 10 ? '0' : '') + d.getHours();
      var mm = (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
      st.textContent = '저장됨 ' + hh + ':' + mm;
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

  /* ── 복사 ────────────────────────────────────────────────── */
  function copyText(text, okMsg) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        toast(okMsg);
      } catch (e) { toast('복사가 안 되면 길게 눌러 복사하세요'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    } else fallback();
  }

  /* ── 입력값 읽기 / 쓰기 ─────────────────────────────────── */
  function numOf(id) {
    var el = $(id);
    if (!el) return 0;
    var v = DVC.parseNum(el.value);
    return isFinite(v) ? v : 0;
  }

  function checkedOf(id) {
    var el = $(id);
    return !!(el && el.checked);
  }

  function settingsFromInputs() {
    return {
      headcount: Number(state.settings.headcount) || 1,
      mode: state.settings.mode === 'kit' ? 'kit' : 'cook',
      delivery: numOf('inDelivery'),
      cook: numOf('inCook'),
      kit: numOf('inKit'),
      deliveryKcal: numOf('inDeliveryKcal'),
      cookKcal: numOf('inCookKcal'),
      tip: numOf('inTip'),
      coupon: numOf('inCoupon'),
      membership: checkedOf('tgMembership'),
      memberFee: numOf('inMemberFee'),
      memberDiscount: numOf('inMemberDiscount'),
      gasOn: checkedOf('tgGas'),
      gas: numOf('inGas'),
      timeOn: checkedOf('tgTime'),
      wage: numOf('inWage'),
      minutes: numOf('inMinutes'),
      startupOn: checkedOf('tgStartup'),
      startup: numOf('inStartup'),
      weekly: numOf('inWeekly')
    };
  }

  function writeInputs(s) {
    var set = function (id, v) { var el = $(id); if (el) el.value = String(v); };
    set('inDelivery', s.delivery);
    set('inTip', s.tip);
    set('inCoupon', s.coupon);
    set('inWeekly', s.weekly);
    set('inDeliveryKcal', s.deliveryKcal);
    set('inMemberFee', s.memberFee);
    set('inMemberDiscount', s.memberDiscount);
    set('inCook', s.cook);
    set('inKit', s.kit);
    set('inCookKcal', s.cookKcal);
    set('inGas', s.gas);
    set('inWage', s.wage);
    set('inMinutes', s.minutes);
    set('inStartup', s.startup);
    var chk = function (id, v) { var el = $(id); if (el) el.checked = !!v; };
    chk('tgMembership', s.membership);
    chk('tgGas', s.gasOn);
    chk('tgTime', s.timeOn);
    chk('tgStartup', s.startupOn);
    paintModeAndToggles();
  }

  function paintModeAndToggles() {
    var s = state.settings;
    var seg = $('modeSeg');
    if (seg) {
      var btns = seg.querySelectorAll('button[data-mode]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-mode') === s.mode ? 'true' : 'false');
      }
    }
    var fc = $('fieldCook'), fk = $('fieldKit');
    if (fc) fc.hidden = s.mode !== 'cook';
    if (fk) fk.hidden = s.mode !== 'kit';
    var hint = $('cookUnitHint');
    if (hint) hint.textContent = COOK_UNIT_HINT[s.mode === 'kit' ? 'kit' : 'cook'];
    var hide = function (id, on) { var el = $(id); if (el) el.hidden = !on; };
    hide('memberFields', s.membership);
    hide('gasField', s.gasOn);
    hide('timeFields', s.timeOn);
    hide('startupField', s.startupOn);
  }

  /* ── 상단 요약 3숫자 ─────────────────────────────────────── */
  function renderSummary(r) {
    $('sumMealDiff').textContent = DVC.fmtSignedInt(r.mealDiff);
    $('sumMealSub').textContent = r.mealDiff > 0 ? '집밥이 한 끼에 더 저렴' : (r.mealDiff < 0 ? '배달이 한 끼에 더 저렴' : '한 끼 비용 같음');
    $('sumMonthly').textContent = DVC.fmtSignedInt(r.monthlySavings);
    $('sumMonthlySub').textContent = '주 ' + r.weekly + '회 기준' + (r.memberFeeMonthly ? ' · 구독료 차감' : '');
    $('sumAnnual').textContent = DVC.fmtSignedInt(r.annualSavings);
    $('sumAnnualSub').textContent = '한 달 × 12';
  }

  /* ── 선택 그리드 ─────────────────────────────────────────── */
  function buildChoices() {
    var h = '';
    for (var i = 0; i < DVC.HEADCOUNTS.length; i++) {
      var n = DVC.HEADCOUNTS[i];
      h += '<button type="button" class="choice-btn choice-btn--house" data-house="' + n + '" aria-pressed="false"><span class="choice-name">' + n + '인</span></button>';
    }
    $('houseGrid').innerHTML = h;

    var ph = '';
    for (var j = 0; j < DVC.PRESETS.length; j++) {
      var p = DVC.PRESETS[j];
      ph += '<button type="button" class="choice-btn choice-btn--preset" data-preset="' + p.key + '" aria-pressed="false" title="' + esc(p.note) + '">' +
        '<span class="choice-emoji" aria-hidden="true">' + p.emoji + '</span>' +
        '<span class="choice-name">' + esc(p.name) + '</span>' +
        '<span class="choice-price">' + DVC.fmtInt(p.delivery) + '원</span></button>';
    }
    $('presetGrid').innerHTML = ph;

    var th = '<table class="ptable"><thead><tr><th scope="col">메뉴</th><th scope="col">배달</th><th scope="col">직접 조리</th><th scope="col">밀키트</th><th scope="col">배달 kcal</th><th scope="col">집밥 kcal</th></tr></thead><tbody>';
    for (var k = 0; k < DVC.PRESETS.length; k++) {
      var q = DVC.PRESETS[k];
      th += '<tr data-preset-row="' + q.key + '"><td class="ptable-name">' + q.emoji + ' ' + esc(q.name) + '</td><td>' + DVC.fmtInt(q.delivery) + '</td><td>' + DVC.fmtInt(q.cook) + '</td><td>' + DVC.fmtInt(q.kit) + '</td><td>' + DVC.fmtInt(q.deliveryKcal) + '</td><td>' + DVC.fmtInt(q.cookKcal) + '</td></tr>';
    }
    th += '</tbody></table>';
    $('presetTable').innerHTML = th;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function paintChoices() {
    var s = state.settings;
    var hb = $('houseGrid').querySelectorAll('button[data-house]');
    for (var i = 0; i < hb.length; i++) {
      hb[i].setAttribute('aria-pressed', Number(hb[i].getAttribute('data-house')) === s.headcount ? 'true' : 'false');
    }
    var key = DVC.matchPreset(s);
    var pb = $('presetGrid').querySelectorAll('button[data-preset]');
    for (var j = 0; j < pb.length; j++) {
      pb[j].setAttribute('aria-pressed', pb[j].getAttribute('data-preset') === key ? 'true' : 'false');
    }
    var rows = $('presetTable').querySelectorAll('tr[data-preset-row]');
    for (var k = 0; k < rows.length; k++) {
      if (rows[k].getAttribute('data-preset-row') === key) rows[k].classList.add('is-on');
      else rows[k].classList.remove('is-on');
    }
    var note = $('presetNote');
    if (key) {
      var p = DVC.findPreset(key);
      note.textContent = '선택: ' + p.emoji + ' ' + p.name + ' — ' + p.note + '. 추정 평균 단가예요.';
    } else {
      note.textContent = '직접 입력한 값이에요. 프리셋 버튼을 누르면 추정 평균 단가로 되돌아갑니다.';
    }
    var wb = $('weeklyChips').querySelectorAll('button[data-weekly]');
    for (var m = 0; m < wb.length; m++) {
      wb[m].setAttribute('aria-pressed', Number(wb[m].getAttribute('data-weekly')) === s.weekly ? 'true' : 'false');
    }
  }

  /* ── 비교 결과 패널 ──────────────────────────────────────── */
  function signedKcal(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + DVC.fmtKcal(v);
  }

  function renderCompare(r) {
    $('cmpAmount').textContent = DVC.fmtSignedWon(r.mealDiff);
    $('cmpSentence').textContent = r.sentence;

    $('cmpMonthly').textContent = DVC.fmtSignedWon(r.monthlySavings);
    $('cmpMonthlySub').textContent = '월 약 ' + r.mealsPerMonth + '끼 기준 · ' + (r.memberFeeMonthly ? '구독료 ' + DVC.fmtWon(r.memberFeeMonthly) + ' 차감' : '구독료 0원');
    $('cmpAnnual').textContent = DVC.fmtSignedWon(r.annualSavings);
    $('cmpAnnualSub').textContent = '한 달 × 12';

    var be = r.breakEven;
    if (be.status === 'ok') {
      $('cmpBreakEven').textContent = DVC.fmtInt(be.meals) + '끼' + (be.days !== null ? ' · 약 ' + DVC.fmtInt(be.days) + '일' : '');
      $('cmpBreakEvenSub').textContent = '초기 비용 ' + DVC.fmtWon(be.cost) + ' ÷ 한 끼 차액 ' + DVC.fmtWon(r.mealDiff) + ' (올림)' + (be.days !== null ? ' · 주 ' + r.weekly + '회 기준' : ' · 주 배달 횟수를 1회 이상 넣으면 일수도 계산');
    } else if (be.status === 'zero') {
      $('cmpBreakEven').textContent = '초기 비용 0원';
      $('cmpBreakEvenSub').textContent = '초기 비용이 0원이라 본전 계산이 필요 없어요';
    } else if (be.status === 'none') {
      $('cmpBreakEven').textContent = '본전 없음';
      $('cmpBreakEvenSub').textContent = '집밥 한 끼가 배달보다 비싸거나 같아 초기 비용을 본전 뽑기 어려워요';
    } else {
      $('cmpBreakEven').textContent = '초기 비용 없음';
      $('cmpBreakEvenSub').textContent = '초기 조리도구·용기 비용을 켜면 본전 끼니·일수를 계산해 드려요';
    }

    $('cmpPerPerson').textContent = DVC.fmtSignedWon(r.perPersonDiff);
    $('cmpPerPersonSub').textContent = '배달 ' + DVC.fmtWon(r.delivery.perPerson) + ' · ' + r.modeLabel + ' ' + DVC.fmtWon(r.cook.perPerson);

    if (r.membership.on) {
      $('cmpMembership').textContent = DVC.fmtSignedWon(r.membership.netMonthly) + '/월';
      $('cmpMembershipSub').textContent = '월 할인 ' + DVC.fmtWon(r.membership.discountMonthly) + ' − 구독료 ' + DVC.fmtWon(r.membership.feeMonthly) +
        (r.membership.ordersNeeded !== null ? ' · 본전 월 ' + r.membership.ordersNeeded + '회' : '');
    } else {
      $('cmpMembership').textContent = '구독 안 씀';
      $('cmpMembershipSub').textContent = '구독을 켜면 할인과 구독료를 비교해요';
    }

    $('cmpContext').textContent = r.contextText;
    $('cmpTime').textContent = '⏱ 연간 조리 시간 참고: ' + DVC.fmtDuration(r.time.annualMinutes) +
      ' (주 ' + r.weekly + '회 × 1끼 ' + r.time.minutesPerMeal + '분)' +
      (r.settings.timeOn ? ' · 시간 가치 연 ' + DVC.fmtWon(r.time.annualValue) : ' · 시간 가치 옵션 꺼짐');
    $('cmpKcal').textContent = '연간 열량 차이(간이 참고): ' + signedKcal(r.kcal.annualDiff) +
      ' (1끼 차이 ' + signedKcal(r.kcal.diffPerMeal) + ' · 배달 ' + DVC.fmtKcal(r.kcal.deliveryPerMeal) + ' vs 집밥 ' + DVC.fmtKcal(r.kcal.cookPerMeal) + ')';
    $('cmpTip').textContent = '💡 ' + r.tip;
    $('cmpFormula').textContent = '계산: ' + r.formulaText;

    renderSummary(r);
    paintChoices();
  }

  /* ── 절약 챌린지 ─────────────────────────────────────────── */
  function todayLabelText(key) {
    var d = DVC.parseKey(key);
    if (!d) return key;
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }

  function shortDateText(key) {
    var d = DVC.parseKey(key);
    if (!d) return key;
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }

  function renderToday(r) {
    var today = todayKey();
    var cur = DVC.entryFor(state.entries, today);
    var type = cur ? cur.type : null;
    $('todayLabel').textContent = todayLabelText(today);
    var stateText = '아직 기록 전이에요 — 해 먹었으면 직접 조리·밀키트, 시켰으면 배달을 눌러 주세요.';
    if (type === 'cook') stateText = '오늘은 직접 조리로 기록했어요 · 절약 ' + DVC.fmtSignedWon(cur.saved);
    else if (type === 'kit') stateText = '오늘은 밀키트로 기록했어요 · 절약 ' + DVC.fmtSignedWon(cur.saved);
    else if (type === 'delivery') stateText = '오늘은 배달로 기록했어요';
    $('todayState').textContent = stateText;

    $('todayCook').setAttribute('aria-pressed', type === 'cook' ? 'true' : 'false');
    $('todayKit').setAttribute('aria-pressed', type === 'kit' ? 'true' : 'false');
    $('todayDelivery').setAttribute('aria-pressed', type === 'delivery' ? 'true' : 'false');
    $('todayCookSave').textContent = '절약 ' + DVC.fmtSignedWon(DVC.savedForType(r.settings, 'cook'));
    $('todayKitSave').textContent = '절약 ' + DVC.fmtSignedWon(DVC.savedForType(r.settings, 'kit'));
  }

  function toggleToday(type) {
    var today = todayKey();
    var cur = DVC.entryFor(state.entries, today);
    if (cur && cur.type === type) {
      state.entries = DVC.removeEntry(state.entries, today).list;
      toast('오늘 기록을 지웠어요');
    } else {
      var saved = DVC.savedForType(state.settings, type);
      var res = DVC.setEntry(state.entries, today, type, saved, today);
      if (!res.ok) { toast(res.error); return; }
      state.entries = res.list;
      if (type === 'delivery') toast('오늘은 배달로 기록했어요');
      else toast('오늘 ' + (type === 'cook' ? '직접 조리' : '밀키트') + ' 기록 · 절약 ' + DVC.fmtSignedWon(saved));
    }
    saveState();
    renderChallenge();
    renderPreview();
  }

  function renderChallenge() {
    var today = todayKey();
    var r = DVC.compare(state.settings);
    var ch = DVC.calcChallenge(state.entries, today);
    $('chSaved').textContent = DVC.fmtSignedWon(ch.totalSaved);
    $('chSaved').classList.toggle('is-neg', ch.totalSaved < 0);
    $('chSavedSub').textContent = '직접 조리 ' + ch.cookDays + '일 · 밀키트 ' + ch.kitDays + '일';
    $('chStreak').textContent = ch.streak + '일';
    $('chStreakSub').textContent = '최고 ' + ch.bestStreak + '일';
    $('chRecorded').textContent = ch.recordedDays + '일';
    $('chRecordedSub').textContent = '배달 ' + ch.deliveryDays + '일';
    renderToday(r);
    renderCalendar();
  }

  function renderCalendar() {
    var today = todayKey();
    var y = viewYear, m = viewMonth;
    $('monthLabel').textContent = y + '년 ' + m + '월';
    var ms = DVC.monthStats(state.entries, y, m);
    var weeks = DVC.calendarCells(state.entries, y, m);
    var html = '';
    for (var w = 0; w < weeks.length; w++) {
      for (var d = 0; d < 7; d++) {
        var c = weeks[w][d];
        if (!c) { html += '<span class="cal-cell is-empty" aria-hidden="true"></span>'; continue; }
        var cls = 'cal-cell';
        if (c.type === 'cook') cls += ' is-cook';
        else if (c.type === 'kit') cls += ' is-kit';
        else if (c.type === 'delivery') cls += ' is-delivery';
        if (c.date === today) cls += ' is-today';
        if (c.date > today) cls += ' is-future';
        var mark = '';
        if (c.type === 'cook') mark = '<span class="cal-mark cal-mark--cook">집밥</span>';
        else if (c.type === 'kit') mark = '<span class="cal-mark cal-mark--kit">밀키트</span>';
        else if (c.type === 'delivery') mark = '<span class="cal-mark cal-mark--delivery">배달</span>';
        var aria = (m) + '월 ' + c.day + '일';
        if (c.type === 'cook') aria += ' · 직접 조리 · 절약 ' + DVC.fmtSignedWon(c.saved);
        else if (c.type === 'kit') aria += ' · 밀키트 · 절약 ' + DVC.fmtSignedWon(c.saved);
        else if (c.type === 'delivery') aria += ' · 배달';
        else aria += ' · 기록 없음';
        html += '<button type="button" class="' + cls + '" data-date="' + c.date + '"' + (c.date > today ? ' disabled aria-disabled="true"' : '') +
          ' aria-label="' + esc(aria) + '"><span class="cal-day">' + c.day + '</span>' + mark + '</button>';
      }
    }
    $('calGrid').innerHTML = html;

    /* 월간 요약 */
    if (ms.recordedDays === 0) {
      $('monthSummary').textContent = y + '년 ' + m + '월 · 아직 기록이 없어요. 날짜를 눌러 기록을 남겨 보세요.';
    } else {
      $('monthSummary').textContent = y + '년 ' + m + '월 · 직접 조리 ' + ms.cookDays + '일 · 밀키트 ' + ms.kitDays + '일 · 배달 ' + ms.deliveryDays + '일 · 절약 ' + DVC.fmtSignedWon(ms.savedTotal) +
        (ms.bestDay ? ' (최고 ' + ms.bestDay + '일 ' + DVC.fmtSignedWon(ms.bestSaved) + ')' : '');
    }
    renderChart(y, m, today);
  }

  /* SVG 바 차트 — 340×150 viewBox, 100% 폭 */
  function renderChart(y, m, today) {
    var data = DVC.chartBars(state.entries, y, m);
    var bars = data.bars;
    var n = data.daysInMonth;
    var W = 340, H = 150;
    var padL = 4, padR = 4, top = 10, bottom = 20;
    var base = H - bottom;
    var plotH = base - top;
    var plotW = W - padL - padR;
    var slot = plotW / n;
    var barW = Math.max(2, Math.min(9, slot - 3));
    var maxSaved = data.maxSaved;

    var parts = [];
    parts.push('<line class="bar-grid" x1="' + padL + '" y1="' + top + '" x2="' + (W - padR) + '" y2="' + top + '"/>');
    parts.push('<line class="bar-grid" x1="' + padL + '" y1="' + Math.round(top + plotH / 2) + '" x2="' + (W - padR) + '" y2="' + Math.round(top + plotH / 2) + '"/>');
    parts.push('<rect class="bar-base" x="' + padL + '" y="' + base + '" width="' + plotW + '" height="1"/>');

    for (var i = 0; i < n; i++) {
      var b = bars[i];
      var cx = padL + slot * i + slot / 2;
      var x = cx - barW / 2;
      var tip = (m) + '월 ' + b.day + '일';
      if (b.type === 'cook') tip += ' · 직접 조리 · 절약 ' + DVC.fmtSignedWon(b.saved);
      else if (b.type === 'kit') tip += ' · 밀키트 · 절약 ' + DVC.fmtSignedWon(b.saved);
      else if (b.type === 'delivery') tip += ' · 배달 (절약 0원)';
      else tip += ' · 기록 없음';

      parts.push('<g><title>' + esc(tip) + '</title>');
      if (b.type === 'delivery') {
        parts.push('<rect class="bar-delivery" x="' + x.toFixed(1) + '" y="' + (base - 4) + '" width="' + barW.toFixed(1) + '" height="4" rx="1.5"/>');
      } else if (b.type === 'cook' || b.type === 'kit') {
        if (b.negative) {
          parts.push('<rect class="bar-neg" x="' + x.toFixed(1) + '" y="' + (base - 4) + '" width="' + barW.toFixed(1) + '" height="4" rx="1.5"/>');
        } else if (b.h > 0) {
          var bh = Math.max(4, Math.round(b.h * plotH));
          parts.push('<rect class="' + (b.type === 'cook' ? 'bar-cook' : 'bar-kit') + '" x="' + x.toFixed(1) + '" y="' + (base - bh) + '" width="' + barW.toFixed(1) + '" height="' + bh + '" rx="1.5"/>');
        } else {
          parts.push('<rect class="bar-base" x="' + x.toFixed(1) + '" y="' + (base - 2) + '" width="' + barW.toFixed(1) + '" height="2" rx="1"/>');
        }
      } else {
        parts.push('<rect class="bar-base" x="' + x.toFixed(1) + '" y="' + (base - 1) + '" width="' + barW.toFixed(1) + '" height="1"/>');
      }
      parts.push('</g>');

      if (b.day === 1 || b.day % 5 === 0 || b.day === n) {
        parts.push('<text class="bar-day' + (b.date === today ? ' is-today' : '') + '" x="' + cx.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + b.day + '</text>');
      }
    }

    var svg = $('chartSvg');
    svg.setAttribute('aria-label', y + '년 ' + m + '월 절약액 바 차트' + (maxSaved > 0 ? ' — 최고 ' + DVC.fmtWon(maxSaved) : ' — 아직 기록 없음'));
    svg.innerHTML = parts.join('');
    $('chartUnit').textContent = maxSaved > 0 ? '최고 ' + DVC.fmtWon(maxSaved) + ' · 단위 원' : '기록 없음 · 단위 원';
  }

  /* ── 날짜 대화상자 ───────────────────────────────────────── */
  function openDayDialog(date) {
    var today = todayKey();
    if (date > today) { toast('오늘 이후 날짜는 기록할 수 없어요'); return; }
    var dlg = $('dayDialog');
    if (!dlg) return;
    dayDialogDate = date;
    var cur = DVC.entryFor(state.entries, date);
    var r = DVC.compare(state.settings);
    $('dayDialogTitle').textContent = shortDateText(date) + ' 기록';
    $('dayDialogHint').textContent = (date === today ? '오늘 ' : '') + '그날 해 먹었으면 직접 조리·밀키트, 시켰으면 배달을 골라 주세요. 지금 계산 조건으로 절약액을 계산해 저장해요.';
    $('dayPickCookSave').textContent = '절약 ' + DVC.fmtSignedWon(DVC.savedForType(r.settings, 'cook'));
    $('dayPickKitSave').textContent = '절약 ' + DVC.fmtSignedWon(DVC.savedForType(r.settings, 'kit'));
    $('dayPickCook').classList.toggle('is-on', !!cur && cur.type === 'cook');
    $('dayPickKit').classList.toggle('is-on', !!cur && cur.type === 'kit');
    $('dayPickDelivery').classList.toggle('is-on', !!cur && cur.type === 'delivery');
    $('dayClear').disabled = !cur;
    try { dlg.showModal(); } catch (e) { /* ignore */ }
  }

  function closeDayDialog() {
    var dlg = $('dayDialog');
    if (dlg) { try { dlg.close(); } catch (e) { /* ignore */ } }
    dayDialogDate = null;
  }

  function pickDayType(type) {
    if (!dayDialogDate) return;
    var date = dayDialogDate;
    var saved = DVC.savedForType(state.settings, type);
    var res = DVC.setEntry(state.entries, date, type, saved, todayKey());
    if (!res.ok) { toast(res.error); return; }
    state.entries = res.list;
    closeDayDialog();
    saveState();
    renderChallenge();
    renderPreview();
    if (type === 'delivery') toast(shortDateText(date) + ' 배달로 기록했어요');
    else toast(shortDateText(date) + ' ' + (type === 'cook' ? '직접 조리' : '밀키트') + ' 기록 · 절약 ' + DVC.fmtSignedWon(saved));
  }

  function clearDayEntry() {
    if (!dayDialogDate) return;
    var date = dayDialogDate;
    state.entries = DVC.removeEntry(state.entries, date).list;
    closeDayDialog();
    saveState();
    renderChallenge();
    renderPreview();
    toast(shortDateText(date) + ' 기록을 지웠어요');
  }

  /* ── 데이터 관리 ─────────────────────────────────────────── */
  function renderPreview() {
    $('summaryPreview').textContent = DVC.summaryText(state, CFG.siteUrl || '');
  }

  function onCopySummary() {
    copyText(DVC.summaryText(state, CFG.siteUrl || ''), '요약을 복사했어요 — 붙여넣기 하세요');
  }

  function onExport() {
    var bk = DVC.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'delivery-vs-cook-backup-' + todayKey() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('백업 파일을 내려받았어요');
    } catch (e) {
      toast('내보내기에 실패했어요');
    }
  }

  function onImportFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = DVC.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 챌린지 기록과 계산 조건으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state.entries = res.entries;
        state.settings = res.settings;
        writeInputs(state.settings);
        setViewToToday();
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onResetAll() {
    askConfirm('전체 초기화', '저장한 챌린지 기록과 계산 조건을 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = DVC.defaultState();
      writeInputs(state.settings);
      setViewToToday();
      saveState();
      renderAll();
      toast('모든 기록을 지우고 처음 상태로 돌아갔어요');
    });
  }

  /* ── 이벤트 ──────────────────────────────────────────────── */
  var CALC_INPUTS = ['inDelivery', 'inTip', 'inCoupon', 'inWeekly', 'inDeliveryKcal', 'inMemberFee', 'inMemberDiscount',
    'inCook', 'inKit', 'inCookKcal', 'inGas', 'inWage', 'inMinutes', 'inStartup'];
  var CALC_TOGGLES = ['tgMembership', 'tgGas', 'tgTime', 'tgStartup'];

  function onInputsChanged() {
    state.settings = DVC.sanitizeSettings(settingsFromInputs());
    paintModeAndToggles();
    saveState();
    var r = DVC.compare(state.settings);
    renderCompare(r);
    renderToday(r);
    renderPreview();
  }

  function bindEvents() {
    $('houseGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-house]');
      if (!b) return;
      state.settings.headcount = Number(b.getAttribute('data-house'));
      onInputsChanged();
    });
    $('presetGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-preset]');
      if (!b) return;
      var p = DVC.findPreset(b.getAttribute('data-preset'));
      if (!p) return;
      state.settings = DVC.sanitizeSettings({
        headcount: state.settings.headcount, mode: state.settings.mode,
        delivery: p.delivery, cook: p.cook, kit: p.kit, deliveryKcal: p.deliveryKcal, cookKcal: p.cookKcal,
        tip: numOf('inTip'), coupon: numOf('inCoupon'), membership: checkedOf('tgMembership'),
        memberFee: numOf('inMemberFee'), memberDiscount: numOf('inMemberDiscount'),
        gasOn: checkedOf('tgGas'), gas: numOf('inGas'), timeOn: checkedOf('tgTime'), wage: numOf('inWage'), minutes: numOf('inMinutes'),
        startupOn: checkedOf('tgStartup'), startup: numOf('inStartup'), weekly: numOf('inWeekly')
      });
      writeInputs(state.settings);
      onInputsChanged();
      toast(p.emoji + ' ' + p.name + ' 추정 단가로 바꿨어요');
    });
    $('weeklyChips').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-weekly]');
      if (!b) return;
      $('inWeekly').value = b.getAttribute('data-weekly');
      onInputsChanged();
    });
    $('modeSeg').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-mode]');
      if (!b) return;
      state.settings.mode = b.getAttribute('data-mode') === 'kit' ? 'kit' : 'cook';
      paintModeAndToggles();
      onInputsChanged();
    });
    for (var i = 0; i < CALC_INPUTS.length; i++) {
      (function (id) {
        var el = $(id);
        if (el) el.addEventListener('input', onInputsChanged);
        if (el) el.addEventListener('change', onInputsChanged);
      })(CALC_INPUTS[i]);
    }
    for (var j = 0; j < CALC_TOGGLES.length; j++) {
      (function (id) {
        var el = $(id);
        if (el) el.addEventListener('change', function () { onInputsChanged(); paintModeAndToggles(); });
      })(CALC_TOGGLES[j]);
    }

    $('copyCompareBtn').addEventListener('click', function () {
      copyText(DVC.summaryText(state, CFG.siteUrl || ''), '계산 요약을 복사했어요 — 붙여넣기 하세요');
    });

    $('todayCook').addEventListener('click', function () { toggleToday('cook'); });
    $('todayKit').addEventListener('click', function () { toggleToday('kit'); });
    $('todayDelivery').addEventListener('click', function () { toggleToday('delivery'); });

    $('calGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-date]');
      if (!b || b.disabled) return;
      openDayDialog(b.getAttribute('data-date'));
    });
    $('monthPrev').addEventListener('click', function () {
      var n = DVC.monthShift(viewYear, viewMonth, -1);
      viewYear = n.year; viewMonth = n.month;
      renderCalendar();
    });
    $('monthNext').addEventListener('click', function () {
      var n = DVC.monthShift(viewYear, viewMonth, 1);
      viewYear = n.year; viewMonth = n.month;
      renderCalendar();
    });
    $('monthToday').addEventListener('click', function () { setViewToToday(); renderCalendar(); });

    $('dayPickCook').addEventListener('click', function () { pickDayType('cook'); });
    $('dayPickKit').addEventListener('click', function () { pickDayType('kit'); });
    $('dayPickDelivery').addEventListener('click', function () { pickDayType('delivery'); });
    $('dayClear').addEventListener('click', clearDayEntry);
    $('dayClose').addEventListener('click', closeDayDialog);
    var dlg = $('dayDialog');
    if (dlg) dlg.addEventListener('close', function () { dayDialogDate = null; });

    $('copySummaryBtn').addEventListener('click', onCopySummary);
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('resetBtn').addEventListener('click', onResetAll);
  }

  /* ── 테마 · 서비스워커 · 초기화 ──────────────────────────── */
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

  function renderAll() {
    var r = DVC.compare(state.settings);
    renderCompare(r);
    renderChallenge();
    renderPreview();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    buildChoices();
    bindConfirm();
    bindEvents();
    initTheme();
    writeInputs(state.settings);
    renderAll();
    saveState();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
