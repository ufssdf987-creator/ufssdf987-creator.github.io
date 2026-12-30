/*!
 * app.js — 구독료 총지출 계산기 · 해지 D-Day 트래커 화면 (103호 /subscription-tracker/)
 * 계산은 calc.js(SubscriptionTracker)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.SUBSCRIPTION_TRACKER_CONFIG || {};
  var ST = window.SubscriptionTracker;
  if (!ST) return;

  var KEY = CFG.storageKey || 'subscriptionTracker.v1';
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

  function todayKey() { return ST.toKey(new Date()); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return ST.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return ST.defaultState();
  }

  var state = loadState();
  var subDialog = null;
  var editingId = null;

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

  function newSubId() {
    var r = Math.random().toString(36).slice(2, 6);
    return 's' + Date.now().toString(36) + r;
  }

  function catOf(key) { return ST.findCategory(key) || ST.CATEGORIES[ST.CATEGORIES.length - 1]; }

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

  /* ══════════════════════════════════════════════════════════
     상단 요약 3숫자
     ══════════════════════════════════════════════════════════ */
  function renderSummary(t) {
    $('sumMonth').textContent = ST.fmtInt(t.month);
    $('sumMonthSub').textContent = t.count > 0
      ? ('구독 ' + t.count + '개 · 유지 ' + t.keepCount + ' · 해지 검토 ' + t.reviewCount)
      : '구독 0개';
    $('sumYear').textContent = ST.fmtInt(t.totalYear);
    $('sumYearSub').textContent = '월간 결제 ' + ST.fmtWon(t.monthlyPay) + ' · 연간 결제 ' + ST.fmtWon(t.yearlyPay);
    $('sumFive').textContent = ST.fmtInt(t.fiveYear);
    $('sumFiveSub').textContent = t.reviewCount > 0
      ? ('해지 검토 시 5년 ' + ST.fmtWon(t.reviewFiveYear) + ' 절약')
      : '연 총지출 × 5년';
  }

  /* ══════════════════════════════════════════════════════════
     1. 구독 프리셋
     ══════════════════════════════════════════════════════════ */
  function buildPresets() {
    var html = '';
    for (var g = 0; g < ST.PRESET_GROUPS.length; g++) {
      var grp = ST.PRESET_GROUPS[g];
      var cat = catOf(grp.category);
      html += '<div class="preset-group" data-cat="' + esc(grp.category) + '" style="--pc:' + esc(cat.color) + '">';
      html += '<div class="preset-service"><span class="preset-emoji" aria-hidden="true">' + esc(grp.emoji) + '</span><span class="preset-svc">' + esc(grp.service) + '</span></div>';
      html += '<div class="preset-chips">';
      for (var i = 0; i < grp.items.length; i++) {
        var p = grp.items[i];
        var priceText = (p.cycle === 'yearly' ? '연 ' : '월 ') + ST.fmtInt(p.price) + '원';
        html += '<button type="button" class="preset-chip" data-preset="' + esc(p.id) + '" aria-label="' + esc(p.name + ' ' + priceText + ' 담기') + '">'
          + '<span class="preset-plan">' + esc(p.plan) + '</span>'
          + '<span class="preset-days">' + esc(priceText) + '</span>'
          + '<span class="preset-plus" aria-hidden="true">＋</span>'
          + '</button>';
      }
      html += '</div></div>';
    }
    $('presetList').innerHTML = html;
  }

  function paintPresets() {
    var added = ST.addedPresetIds(state.subs);
    var btns = document.querySelectorAll('#presetList .preset-chip');
    for (var i = 0; i < btns.length; i++) {
      var id = btns[i].getAttribute('data-preset');
      var on = !!added[id];
      btns[i].classList.toggle('is-added', on);
      btns[i].disabled = on;
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      var plus = btns[i].querySelector('.preset-plus');
      if (plus) plus.textContent = on ? '✓' : '＋';
    }
  }

  function onAddPreset(presetId) {
    var r = ST.addPreset(state.subs, presetId, newSubId());
    if (!r.ok) { toast(r.error || '담지 못했어요'); return; }
    state.subs = r.list;
    saveState();
    renderAll();
    toast(r.sub.name + ' 담았어요 — 결제일은 ‘수정’에서 넣을 수 있어요');
  }

  /* ══════════════════════════════════════════════════════════
     2. 내 구독 목록
     ══════════════════════════════════════════════════════════ */
  function priceLine(sub) {
    if (sub.cycle === 'yearly') {
      return '연 ' + ST.fmtWon(sub.price) + ' · 월 환산 ' + ST.fmtWon(ST.monthEqOf(sub));
    }
    return '월 ' + ST.fmtWon(sub.price);
  }

  function renderSubs() {
    var tk = todayKey();
    $('subCount').textContent = state.subs.length + '개';
    $('subEmpty').hidden = state.subs.length > 0;
    $('subList').hidden = state.subs.length === 0;
    var html = '';
    for (var i = 0; i < state.subs.length; i++) {
      var s = state.subs[i];
      var cat = catOf(s.category);
      var pc = ST.payCalc(s, tk);
      var tc = ST.trialCalc(s, tk);
      var review = s.status === 'review';
      var badges = '';
      if (pc.set) badges += '<span class="dbadge is-' + pc.status + '">결제 ' + esc(pc.label) + '</span>';
      if (tc.set) badges += '<span class="dbadge is-' + (tc.status === 'ended' ? 'ended' : (tc.alert ? 'today' : 'upcoming')) + '">무료체험 ' + esc(tc.label) + '</span>';
      html += '<li class="sub-item' + (review ? ' is-review' : '') + '" data-id="' + esc(s.id) + '" data-status="' + (review ? 'review' : 'keep') + '" style="--sc:' + esc(cat.color) + '">'
        + '<div class="sub-head">'
        + '<span class="sub-emoji" aria-hidden="true">' + esc(cat.emoji) + '</span>'
        + '<div class="sub-main">'
        + '<p class="sub-name">' + esc(s.name) + '</p>'
        + '<p class="sub-meta">' + esc(cat.title) + ' · ' + (s.cycle === 'yearly' ? '매년 결제' : '매달 결제') + (review ? ' · <b class="review-tag">해지 검토</b>' : '') + '</p>'
        + '</div>'
        + '<div class="sub-acts">'
        + '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(s.name) + ' 수정">수정</button>'
        + '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(s.name) + ' 삭제">✕</button>'
        + '</div>'
        + '</div>'
        + '<div class="sub-price-row">'
        + '<p class="sub-price">' + esc(priceLine(s)) + '</p>'
        + (badges ? '<div class="sub-badges">' + badges + '</div>' : '')
        + '</div>'
        + '<div class="status-seg" role="group" aria-label="' + esc(s.name) + ' 유지 또는 해지 검토">'
        + '<button type="button" class="status-btn" data-act="status" data-val="keep" aria-pressed="' + (review ? 'false' : 'true') + '">유지</button>'
        + '<button type="button" class="status-btn" data-act="status" data-val="review" aria-pressed="' + (review ? 'true' : 'false') + '">해지 검토</button>'
        + '</div>'
        + '</li>';
    }
    $('subList').innerHTML = html;
  }

  function onDeleteSub(id) {
    var s = ST.findSub(state.subs, id);
    if (!s) return;
    askConfirm('구독 삭제', '“' + s.name + '” 구독을 목록에서 지울까요?', '삭제').then(function (ok) {
      if (!ok) return;
      state.subs = ST.removeSub(state.subs, id);
      saveState();
      renderAll();
      toast('구독을 지웠어요');
    });
  }

  function onToggleStatus(id, val) {
    var s = ST.findSub(state.subs, id);
    if (!s) return;
    var next = val === 'review' ? 'review' : 'keep';
    if (s.status === next) return;
    state.subs = ST.toggleStatus(state.subs, id, next);
    saveState();
    renderAll();
    toast(next === 'review' ? s.name + '을 해지 검토로 표시했어요' : s.name + '을 유지로 되돌렸어요');
  }

  /* ══════════════════════════════════════════════════════════
     3. 총지출 계산 결과
     ══════════════════════════════════════════════════════════ */
  function renderCalc(t) {
    $('outMonth').textContent = ST.fmtWon(t.month);
    $('outMonthSub').textContent = '구독 ' + t.count + '개 · 매달 결제 ' + t.monthlyCount + ' · 매년 결제 ' + t.yearlyCount;
    $('outYear').textContent = ST.fmtWon(t.totalYear);
    $('outYearSub').textContent = '월간 결제 × 12 + 연간 결제';
    $('outFive').textContent = ST.fmtWon(t.fiveYear);
    $('outFiveSub').textContent = '연간 총지출 × 5년';

    if (t.topCategory) {
      $('outTopCat').textContent = t.topCategory.title;
      $('outTopCatSub').textContent = ST.fmtWon(t.topCategory.month) + ' · ' + t.topCategory.pctText + ' · ' + t.topCategory.count + '개';
    } else {
      $('outTopCat').textContent = '—';
      $('outTopCatSub').textContent = '구독을 담으면 비중을 보여 줘요';
    }

    $('outMix').textContent = '월간 결제 ' + ST.fmtWon(t.monthlyPay) + ' · 연간 결제 ' + ST.fmtWon(t.yearlyPay)
      + ' (월 환산 ' + ST.fmtWon(ST.rdiv(t.yearlyPay, 12)) + ')';

    var banner = $('saveBanner');
    if (t.reviewCount > 0) {
      banner.className = 'save-banner is-on';
      banner.innerHTML = '<span class="sb-icon" aria-hidden="true">✂️</span><span class="sb-text">해지 검토 중인 <b>' + t.reviewCount + '개</b>만 꺼도 <b>월 '
        + esc(ST.fmtWon(t.reviewMonth)) + ' · 연 ' + esc(ST.fmtWon(t.reviewYear)) + '</b> 절약 <span class="sb-five">(5년 ' + esc(ST.fmtWon(t.reviewFiveYear)) + ')</span></span>';
    } else {
      banner.className = 'save-banner is-off';
      banner.innerHTML = '<span class="sb-icon" aria-hidden="true">💡</span><span class="sb-text">해지 검토 중인 구독이 없어요 — 유지 ↔ 해지 검토를 누르면 끄는 순간 월·연·5년 절약액을 바로 보여 드려요.</span>';
    }

    var segHtml = '', listHtml = '', ariaParts = [];
    for (var i = 0; i < t.ranked.length; i++) {
      var c = t.ranked[i];
      segHtml += '<span class="share-seg" style="width:' + (c.permille / 10) + '%;background:' + esc(c.color) + '"></span>';
      ariaParts.push(c.label + ' ' + c.pctText);
      listHtml += '<li class="share-row" data-cat="' + esc(c.key) + '" style="--sc:' + esc(c.color) + '">'
        + '<span class="share-dot" aria-hidden="true"></span>'
        + '<span class="share-name" title="' + esc(c.title) + '">' + esc(c.label) + '<span>' + c.count + '개</span></span>'
        + '<span class="share-amt">' + esc(ST.fmtWon(c.month)) + '</span>'
        + '<span class="share-pct">' + esc(c.pctText) + '</span>'
        + '</li>';
    }
    $('shareBar').innerHTML = segHtml;
    $('shareBar').setAttribute('aria-label', t.ranked.length ? ('카테고리별 비중 막대 — ' + ariaParts.join(', ')) : '카테고리별 비중 막대 (담은 구독 없음)');
    $('shareList').innerHTML = listHtml;
    $('shareEmpty').hidden = t.ranked.length > 0;
    $('shareBar').style.display = t.ranked.length ? '' : 'none';

    if (t.count === 0) {
      $('outTip').textContent = '💡 구독을 2~3개만 담아도 ‘해지 검토’로 표시해 두면, 끄는 순간 월·연·5년에 얼마를 아끼는지 바로 보여 드려요.';
    } else if (t.reviewCount === 0) {
      $('outTip').textContent = '💡 ' + t.topCategory.title + '(' + t.topCategory.pctText + ') 비중이 가장 커요. 안 쓰거나 거의 안 보는 구독은 ‘해지 검토’로 표시해 보세요.';
    } else {
      $('outTip').textContent = '✂️ 해지 검토 ' + t.reviewCount + '개를 정리하면 월 ' + ST.fmtWon(t.reviewMonth) + ' · 연 ' + ST.fmtWon(t.reviewYear)
        + ' · 5년 ' + ST.fmtWon(t.reviewFiveYear) + '을 아낄 수 있어요. 해지한 뒤에는 ‘✕’로 목록에서 지워 주세요.';
    }
    $('outFormula').textContent = '연 총지출 = 월간 결제 ' + ST.fmtInt(t.monthlyPay) + ' + 연간 결제 ' + ST.fmtInt(t.yearlyPay) + ' = ' + ST.fmtInt(t.totalYear)
      + '원 · 월 총지출 = round(' + ST.fmtInt(t.totalYear) + ' ÷ 12) = ' + ST.fmtInt(t.month) + '원 · 5년 누적 = ' + ST.fmtInt(t.fiveYear) + '원';
  }

  /* ══════════════════════════════════════════════════════════
     4. 결제일 D-Day · 무료체험 종료 알림
     ══════════════════════════════════════════════════════════ */
  function dateWithWeekday(key) {
    var w = ST.weekdayOf(key);
    return key + (w == null ? '' : ' (' + ST.WEEKDAYS[w] + ')');
  }

  function renderSchedule() {
    var tk = todayKey();
    var sch = ST.paymentSchedule(state.subs, tk);
    var ta = ST.trialAlerts(state.subs, tk);

    var banner = $('trialBanner');
    if (ta.count > 0) {
      var parts = [];
      for (var a = 0; a < ta.rows.length; a++) {
        parts.push(ta.rows[a].name + ' ' + (ta.rows[a].daysLeft === 0 ? '오늘 종료' : 'D-' + ta.rows[a].daysLeft));
      }
      banner.className = 'care-banner is-due';
      banner.innerHTML = '<span class="cb-title">⏰ 무료체험 종료 임박 ' + ta.count + '개</span>'
        + '<span class="cb-list">' + esc(parts.join(' · ')) + ' — 체험이 끝나면 유료로 결제되기 전에 해지 여부를 정하세요.</span>';
    } else {
      banner.className = 'care-banner is-none';
      banner.innerHTML = '<span class="cb-title">⏰ 무료체험 종료 알림</span>'
        + '<span class="cb-list">무료체험 종료일까지 <b>3일 이내</b>(오늘 포함)인 구독만 여기에 알려 드려요. 종료일은 ‘수정’에서 넣을 수 있어요.</span>';
    }

    var tHtml = '';
    for (var i = 0; i < ta.rows.length; i++) {
      var r = ta.rows[i];
      tHtml += '<li class="trial-item is-alert" data-id="' + esc(r.id) + '">'
        + '<span class="dbadge is-today">' + esc(r.daysLeft === 0 ? '오늘 종료' : 'D-' + r.daysLeft) + '</span>'
        + '<div class="trial-main"><p class="trial-name">' + esc(r.name) + '</p>'
        + '<p class="trial-meta">무료체험 종료 ' + esc(dateWithWeekday(r.date)) + ' · 계속 쓰면 ' + (r.cycle === 'yearly' ? '연 ' : '월 ') + esc(ST.fmtWon(r.price)) + ' 결제</p></div>'
        + '</li>';
    }
    $('trialList').innerHTML = tHtml;
    $('trialList').hidden = ta.count === 0;

    $('schedSummary').textContent = sch.count === 0
      ? '결제일을 넣은 구독 0개'
      : ('결제일 있는 구독 ' + sch.count + '개 · 이번 달 ' + sch.thisMonthCount + '건 ' + ST.fmtWon(sch.thisMonthAmount)
        + ' · 7일 내 ' + sch.next7Count + '건 ' + ST.fmtWon(sch.next7Amount));

    var sHtml = '';
    for (var j = 0; j < sch.rows.length; j++) {
      var p = sch.rows[j];
      sHtml += '<li class="sched-row is-' + p.statusPay + '" data-id="' + esc(p.id) + '">'
        + '<span class="dbadge is-' + p.statusPay + '">' + esc(p.label) + '</span>'
        + '<div class="sched-main"><p class="sched-name">' + esc(p.name)
        + (p.status === 'review' ? ' <span class="sched-tag">해지 검토</span>' : '')
        + (p.statusPay === 'soon' ? ' <span class="sched-tag sched-tag--soon">곧 결제</span>' : '') + '</p>'
        + '<p class="sched-meta">' + esc(dateWithWeekday(p.nextDate)) + ' · ' + (p.cycle === 'yearly' ? '연 ' : '월 ') + esc(ST.fmtWon(p.price)) + '</p></div>'
        + '</li>';
    }
    $('schedList').innerHTML = sHtml;
    $('schedList').hidden = sch.count === 0;
    $('schedEmpty').hidden = sch.count > 0;
  }

  /* ══════════════════════════════════════════════════════════
     구독 추가·수정 대화상자
     ══════════════════════════════════════════════════════════ */
  function buildCategorySelect() {
    var html = '';
    for (var i = 0; i < ST.CATEGORIES.length; i++) {
      var c = ST.CATEGORIES[i];
      html += '<option value="' + esc(c.key) + '">' + esc(c.emoji + ' ' + c.title) + '</option>';
    }
    $('subCategory').innerHTML = html;
  }

  function updateCountHint() {
    $('subCountHint').textContent = '구독 ' + state.subs.length + '/' + ST.MAX_SUBS + '개 · 이름 1~' + ST.NAME_MAX + '자 · 요금 0~' + ST.fmtInt(ST.PRICE_MAX) + '원';
  }

  function clearErrors() {
    $('subNameErr').hidden = true;
    $('subPriceErr').hidden = true;
  }

  function openAddDialog() {
    if (!subDialog) return;
    editingId = null;
    $('subDialogTitle').textContent = '구독 추가';
    $('subDialogHint').textContent = '목록에 없는 구독도 이름과 요금만 넣으면 바로 담깁니다. 결제일·무료체험 종료일은 나중에 ‘수정’에서 넣어도 돼요.';
    $('subName').value = '';
    $('subCategory').value = 'etc';
    $('subPrice').value = '';
    $('subCycle').value = 'monthly';
    $('subPayDate').value = '';
    $('subTrialEnd').value = '';
    $('subStatus').value = 'keep';
    $('subSave').textContent = '담기';
    clearErrors();
    updateCountHint();
    try { subDialog.showModal(); } catch (e) { /* ignore */ }
    try { $('subName').focus(); } catch (e2) { /* ignore */ }
  }

  function openEditDialog(id) {
    if (!subDialog) return;
    var s = ST.findSub(state.subs, id);
    if (!s) return;
    editingId = id;
    $('subDialogTitle').textContent = '구독 수정';
    $('subDialogHint').textContent = '요금·결제 주기·다음 결제일·무료체험 종료일을 고쳐 저장하세요. 프리셋으로 담은 구독도 요금을 바꿀 수 있어요.';
    $('subName').value = s.name;
    $('subCategory').value = s.category;
    $('subPrice').value = String(s.price);
    $('subCycle').value = s.cycle;
    $('subPayDate').value = s.payDate || '';
    $('subTrialEnd').value = s.trialEnd || '';
    $('subStatus').value = s.status;
    $('subSave').textContent = '저장';
    clearErrors();
    updateCountHint();
    try { subDialog.showModal(); } catch (e) { /* ignore */ }
    try { $('subName').focus(); } catch (e2) { /* ignore */ }
  }

  function closeSubDialog() {
    if (subDialog) { try { subDialog.close(); } catch (e) { /* ignore */ } }
  }

  function saveSubForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    clearErrors();
    var fields = {
      name: $('subName').value,
      category: $('subCategory').value,
      price: $('subPrice').value,
      cycle: $('subCycle').value,
      payDate: $('subPayDate').value || null,
      trialEnd: $('subTrialEnd').value || null,
      status: $('subStatus').value
    };
    var r;
    if (editingId) r = ST.updateSub(state.subs, editingId, fields);
    else r = ST.addCustom(state.subs, fields, newSubId());
    if (!r.ok) {
      if (r.field === 'name') {
        $('subNameErr').textContent = r.error || ST.ERROR_TEXT.nameEmpty;
        $('subNameErr').hidden = false;
        try { $('subName').focus(); } catch (e1) { /* ignore */ }
      } else if (r.field === 'price') {
        $('subPriceErr').textContent = r.error || ST.ERROR_TEXT.price;
        $('subPriceErr').hidden = false;
        try { $('subPrice').focus(); } catch (e2) { /* ignore */ }
      } else {
        toast(r.error || '저장하지 못했어요');
      }
      return;
    }
    var wasEdit = !!editingId;
    state.subs = r.list;
    saveState();
    closeSubDialog();
    renderAll();
    toast(wasEdit ? '구독을 수정했어요' : '구독을 추가했어요');
  }

  function bindSubDialog() {
    subDialog = $('subDialog');
    if (!subDialog) return;
    $('subForm').addEventListener('submit', saveSubForm);
    $('subCancel').addEventListener('click', closeSubDialog);
    $('subName').addEventListener('input', function () { $('subNameErr').hidden = true; });
    $('subPrice').addEventListener('input', function () { $('subPriceErr').hidden = true; });
  }

  /* ══════════════════════════════════════════════════════════
     공유 요약 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function currentSummaryText() {
    return ST.summaryText(state, todayKey(), CFG.siteUrl || '');
  }
  function renderSummaryPreview() {
    var pre = $('summaryPreview');
    if (pre) pre.textContent = currentSummaryText();
  }

  function legacyCopy(text, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) done(); else toast('복사가 안 되면 미리보기를 길게 눌러 복사하세요');
    } catch (e) {
      toast('복사가 안 되면 미리보기를 길게 눌러 복사하세요');
    }
  }

  function onCopySummary() {
    var text = currentSummaryText();
    var done = function () { toast('요약 텍스트를 복사했어요 — 붙여넣기 하세요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  function onExport() {
    var bk = ST.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'subscription-tracker-backup-' + todayKey() + '.json';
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
      var res = ST.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 구독 목록·결제일·무료체험 종료일·상태로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onResetAll() {
    askConfirm('전체 초기화', '담은 구독·결제일·무료체험 종료일·유지/해지 검토 상태를 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = ST.defaultState();
      saveState();
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    $('presetList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-preset]');
      if (!b || b.disabled) return;
      onAddPreset(b.getAttribute('data-preset'));
    });
    $('addCustomBtn').addEventListener('click', openAddDialog);

    $('subList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.sub-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'edit') openEditDialog(id);
      else if (act === 'del') onDeleteSub(id);
      else if (act === 'status') onToggleStatus(id, b.getAttribute('data-val'));
    });

    $('copySummaryBtn').addEventListener('click', onCopySummary);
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

  function renderAll() {
    var t = ST.calcTotals(state.subs);
    paintPresets();
    renderSummary(t);
    renderSubs();
    renderCalc(t);
    renderSchedule();
    renderSummaryPreview();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    buildCategorySelect();
    buildPresets();
    bindConfirm();
    bindSubDialog();
    bindEvents();
    initTheme();
    renderAll();
    saveState();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
