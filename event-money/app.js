/*!
 * app.js — 경조사비 계산기·장부 화면 (104호 /event-money/)
 * 계산은 calc.js(EventMoney)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.EVENT_MONEY_CONFIG || {};
  var EM = window.EventMoney;
  if (!EM) return;

  var KEY = CFG.storageKey || 'eventMoney.v1';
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

  function todayKey() { return EM.toKey(new Date()); }

  function fmtDateDot(key) {
    return String(key == null ? '' : key).replace(/-/g, '.');
  }

  function balanceSentence(t) {
    if (t.net > 0) return '앞으로 ' + EM.fmtWon(t.net) + '을 더 챙길 참고';
    if (t.net < 0) return '보낸 금액이 ' + EM.fmtWon(-t.net) + ' 더 많아요 — 받을 차례';
    return '받은 금액과 보낸 금액이 같아요';
  }

  function balanceShort(t) {
    if (t.count === 0) return '받은 − 보낸';
    if (t.net > 0) return '앞으로 ' + EM.fmtWon(t.net) + ' 챙길 참고';
    if (t.net < 0) return '받을 차례 ' + EM.fmtWon(-t.net);
    return '받은 = 보낸';
  }

  function personBalanceText(p) {
    if (p.net > 0) return '챙길 참고 ' + EM.fmtWon(p.net);
    if (p.net < 0) return '받을 차례 ' + EM.fmtWon(-p.net);
    return '균형';
  }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return EM.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return EM.defaultState();
  }

  var state = loadState();
  var recInput = { event: 'wedding', relation: 'coworker_norm', attendance: 'attend' };
  var currentRec = null;

  var filterState = { direction: 'all', query: '', event: 'all', relation: 'all' };

  var entryDialog = null;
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

  function newRecordId() {
    var r = Math.random().toString(36).slice(2, 6);
    return 'r' + Date.now().toString(36) + r;
  }

  function catColorForPerson(p) {
    if (p.net > 0) return 'var(--brand)';
    if (p.net < 0) return 'var(--mint)';
    return 'var(--muted)';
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

  /* ══════════════════════════════════════════════════════════
     상단 요약 3숫자 · 장부 합계
     ══════════════════════════════════════════════════════════ */
  function renderSummary(t) {
    if (currentRec) {
      $('sumRecAmount').textContent = EM.fmtInt(currentRec.recommended);
      $('sumRecRange').textContent = '참고 범위 ' + currentRec.rangeText;
    }
    $('sumRecv').textContent = EM.fmtInt(t.receivedTotal);
    $('sumRecvSub').textContent = '받은 내역 ' + t.receivedCount + '건';
    $('sumNet').textContent = EM.fmtSignedInt(t.net);
    $('sumNetSub').textContent = balanceShort(t);

    $('ledgerRecv').textContent = EM.fmtWon(t.receivedTotal);
    $('ledgerRecvSub').textContent = '받은 내역 ' + t.receivedCount + '건';
    $('ledgerSent').textContent = EM.fmtWon(t.sentTotal);
    $('ledgerSentSub').textContent = '보낸 내역 ' + t.sentCount + '건';
    $('ledgerNet').textContent = EM.fmtSignedWon(t.net);
    $('ledgerNetSub').textContent = t.count === 0 ? '받은 − 보낸' : balanceSentence(t);
  }

  /* ══════════════════════════════════════════════════════════
     1. 경조사비 추천 계산기
     ══════════════════════════════════════════════════════════ */
  function buildChoices() {
    var h = '', i;
    for (i = 0; i < EM.EVENTS.length; i++) {
      var e = EM.EVENTS[i];
      h += '<button type="button" class="choice-btn choice-btn--event" data-event="' + esc(e.key) + '" aria-pressed="false">'
        + '<span class="choice-emoji" aria-hidden="true">' + esc(e.emoji) + '</span>'
        + '<span class="choice-text">' + esc(e.short) + '</span></button>';
    }
    $('eventGrid').innerHTML = h;

    h = '';
    for (i = 0; i < EM.RELATIONS.length; i++) {
      var r = EM.RELATIONS[i];
      h += '<button type="button" class="choice-btn choice-btn--relation" data-relation="' + esc(r.key) + '" aria-pressed="false">'
        + '<span class="choice-emoji" aria-hidden="true">' + esc(r.emoji) + '</span>'
        + '<span class="choice-text">' + esc(r.label) + '</span></button>';
    }
    $('relationGrid').innerHTML = h;

    h = '';
    for (i = 0; i < EM.ATTENDANCES.length; i++) {
      var a = EM.ATTENDANCES[i];
      h += '<button type="button" class="choice-btn choice-btn--attend" data-attend="' + esc(a.key) + '" aria-pressed="false">'
        + '<span class="choice-emoji" aria-hidden="true">' + esc(a.emoji) + '</span>'
        + '<span class="choice-text">' + esc(a.label) + '</span></button>';
    }
    $('attendGrid').innerHTML = h;
  }

  function paintChoices() {
    var i, btns;
    btns = document.querySelectorAll('#eventGrid .choice-btn');
    for (i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-event') === recInput.event ? 'true' : 'false');
    btns = document.querySelectorAll('#relationGrid .choice-btn');
    for (i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-relation') === recInput.relation ? 'true' : 'false');
    btns = document.querySelectorAll('#attendGrid .choice-btn');
    for (i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-attend') === recInput.attendance ? 'true' : 'false');
  }

  function renderRecommendation() {
    var rec = EM.recommend(recInput);
    currentRec = rec;
    paintChoices();

    $('recAmount').textContent = EM.fmtWon(rec.recommended);
    $('recRange').textContent = '참고 범위 ' + rec.rangeText;
    $('recContext').textContent = rec.contextText;
    $('recMeal').textContent = '📌 ' + rec.mealNote;
    $('recTip').textContent = '💡 ' + rec.tip;
    $('recFormula').textContent = '계산: ' + rec.formulaText + ' · 공식 기준 없음 · 참고 범위';

    var gift = $('recGift');
    if (rec.isGift) {
      gift.hidden = false;
      gift.textContent = '💐 별도 화환·선물 참고 ' + rec.giftRangeText + ' · 합계 참고 ' + rec.totalRangeText;
    } else {
      gift.hidden = true;
      gift.textContent = '';
    }

    /* 봉투 문구 */
    $('envMainLabel').textContent = rec.envelope.mainLabel;
    $('envMainHanja').textContent = rec.envelope.mainHanja;
    $('envMainHangul').textContent = rec.envelope.mainHangul;
    $('envAltLabel').textContent = rec.envelope.altLabel;
    $('envAltHanja').textContent = rec.envelope.altHanja;
    $('envAltHangul').textContent = rec.envelope.altHangul;
    $('envVisualHanja').textContent = rec.envelope.mainHanja;
    $('envVisualHangul').textContent = rec.envelope.mainHangul;
    $('envGuide').textContent = rec.envelope.note;

    /* 문자 템플릿 */
    var mh = '';
    for (var i = 0; i < rec.messages.length; i++) {
      var m = rec.messages[i];
      mh += '<li class="msg-item">'
        + '<div class="msg-text-wrap"><p class="msg-label">' + esc(m.label) + '</p>'
        + '<p class="msg-text">' + esc(m.text) + '</p></div>'
        + '<button type="button" class="btn btn-sm btn-secondary msg-copy" data-msg="' + i + '" aria-label="' + esc(m.label + ' 문자 복사') + '">복사</button>'
        + '</li>';
    }
    $('msgList').innerHTML = mh;

    if (currentRec) {
      $('sumRecAmount').textContent = EM.fmtInt(rec.recommended);
      $('sumRecRange').textContent = '참고 범위 ' + rec.rangeText;
    }
  }

  /* ══════════════════════════════════════════════════════════
     장부 필터 · 내역 목록
     ══════════════════════════════════════════════════════════ */
  function buildFilters() {
    var h = '<option value="all">전체 행사</option>';
    for (var i = 0; i < EM.LEDGER_EVENTS.length; i++) {
      var e = EM.LEDGER_EVENTS[i];
      h += '<option value="' + esc(e.key) + '">' + esc(e.emoji + ' ' + e.short) + '</option>';
    }
    $('filterEvent').innerHTML = h;

    h = '<option value="all">전체 관계</option>';
    for (var j = 0; j < EM.LEDGER_RELATIONS.length; j++) {
      var r = EM.LEDGER_RELATIONS[j];
      h += '<option value="' + esc(r.key) + '">' + esc(r.emoji + ' ' + r.short) + '</option>';
    }
    $('filterRelation').innerHTML = h;
  }

  function paintFilterControls() {
    var btns = document.querySelectorAll('#filterDir .dir-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-dir') === filterState.direction ? 'true' : 'false');
    }
    if ($('filterEvent').value !== filterState.event) $('filterEvent').value = filterState.event;
    if ($('filterRelation').value !== filterState.relation) $('filterRelation').value = filterState.relation;
    if ($('filterQuery').value !== filterState.query) $('filterQuery').value = filterState.query;
  }

  function filterActive() {
    return filterState.direction !== 'all' || filterState.event !== 'all' || filterState.relation !== 'all' || filterState.query.trim() !== '';
  }

  function renderRecords() {
    var filtered = EM.filterRecords(state.records, filterState);
    var ft = EM.calcLedger(filtered);
    var prefix = filterActive() ? '조건에 맞는 ' : '전체 ';
    $('filterSummary').textContent = prefix + filtered.length + '건 · 받은 ' + EM.fmtWon(ft.receivedTotal) + ' · 보낸 ' + EM.fmtWon(ft.sentTotal);

    $('recordEmpty').hidden = filtered.length > 0;
    $('recordList').hidden = filtered.length === 0;

    if (filtered.length === 0) {
      if (state.records.length === 0) {
        $('recordEmptyTitle').textContent = '아직 기록이 없어요';
        $('recordEmptyDesc').innerHTML = '‘＋ 내역 추가’를 눌러 받은 경조사비나 보낸 경조사비를 적어 보세요. 이름·관계·행사·날짜·금액만 넣으면 총액과 사람별 합산이 바로 계산됩니다.';
      } else {
        $('recordEmptyTitle').textContent = '조건에 맞는 기록이 없어요';
        $('recordEmptyDesc').innerHTML = '검색어나 필터를 바꾸거나 모두 ‘전체’로 되돌려 보세요. ‘＋ 내역 추가’로 새 기록을 넣을 수도 있어요.';
      }
      $('recordList').innerHTML = '';
      return;
    }

    var h = '';
    for (var i = 0; i < filtered.length; i++) {
      var r = filtered[i];
      var isIn = r.direction === 'in';
      var ev = EM.findLedgerEvent(r.event) || { label: r.event, emoji: '📌' };
      var rel = EM.findLedgerRelation(r.relation) || { label: r.relation, emoji: '📌' };
      var dirWord = isIn ? '받음' : '보냄';
      var amountText = (isIn ? '+' : '-') + EM.fmtWon(r.amount);
      h += '<li class="record-item ' + (isIn ? 'is-in' : 'is-out') + '" data-id="' + esc(r.id) + '" data-direction="' + esc(r.direction) + '">'
        + '<div class="record-top">'
        + '<div class="record-main">'
        + '<div class="record-name-row"><span class="record-dir ' + (isIn ? 'is-in' : 'is-out') + '">' + dirWord + '</span>'
        + '<p class="record-name">' + esc(r.name) + '</p></div>'
        + '<p class="record-meta">' + esc(fmtDateDot(r.date)) + ' · ' + esc(rel.label) + ' · ' + esc(ev.label) + '</p>'
        + (r.memo ? '<p class="record-memo">' + esc(r.memo) + '</p>' : '')
        + '</div>'
        + '<div class="record-side">'
        + '<strong class="record-amount ' + (isIn ? 'is-in' : 'is-out') + '">' + esc(amountText) + '</strong>'
        + '<div class="record-acts">'
        + '<button type="button" class="icon-btn" data-act="edit" aria-label="' + esc(r.name) + ' 내역 수정">수정</button>'
        + '<button type="button" class="icon-btn icon-btn--del" data-act="del" aria-label="' + esc(r.name) + ' 내역 삭제">✕</button>'
        + '</div></div></div></li>';
    }
    $('recordList').innerHTML = h;
  }

  function renderPeople(t) {
    var people = t.people;
    $('peopleCount').textContent = people.length + '명';
    $('peopleEmpty').hidden = people.length > 0;
    $('peopleList').hidden = people.length === 0;

    var h = '';
    for (var i = 0; i < people.length; i++) {
      var p = people[i];
      var badgeClass = p.net > 0 ? 'is-give' : (p.net < 0 ? 'is-ahead' : 'is-even');
      h += '<li class="person-item"><button type="button" class="person-btn" data-person="' + esc(p.name) + '" style="--pc:' + catColorForPerson(p) + '" aria-label="' + esc(p.name + ' 내역만 보기') + '">'
        + '<span class="person-top"><span class="person-name">' + esc(p.name) + '</span>'
        + '<span class="person-badge ' + badgeClass + '">' + esc(personBalanceText(p)) + '</span></span>'
        + '<span class="person-amounts"><span>받은 <b>' + esc(EM.fmtWon(p.received)) + '</b></span><span>보낸 <b>' + esc(EM.fmtWon(p.sent)) + '</b></span></span>'
        + '<span class="person-meta">기록 ' + p.count + '건 · 최근 ' + esc(fmtDateDot(p.lastDate)) + ' · 눌러서 내역 보기</span>'
        + '</button></li>';
    }
    $('peopleList').innerHTML = h;
  }

  /* ══════════════════════════════════════════════════════════
     장부 내역 추가·수정 대화상자
     ══════════════════════════════════════════════════════════ */
  function buildEntrySelects() {
    var h = '';
    for (var i = 0; i < EM.LEDGER_RELATIONS.length; i++) {
      var r = EM.LEDGER_RELATIONS[i];
      h += '<option value="' + esc(r.key) + '">' + esc(r.emoji + ' ' + r.short) + '</option>';
    }
    $('entryRelation').innerHTML = h;

    h = '';
    for (var j = 0; j < EM.LEDGER_EVENTS.length; j++) {
      var e = EM.LEDGER_EVENTS[j];
      h += '<option value="' + esc(e.key) + '">' + esc(e.emoji + ' ' + e.short) + '</option>';
    }
    $('entryEvent').innerHTML = h;
  }

  function updateCountHint() {
    $('entryCountHint').textContent = '기록 ' + state.records.length + '/' + EM.MAX_RECORDS + '건 · 이름 1~' + EM.NAME_MAX + '자 · 금액 1~' + EM.fmtInt(EM.AMOUNT_MAX) + '원';
  }

  function clearEntryErrors() {
    $('entryNameErr').hidden = true;
    $('entryDateErr').hidden = true;
    $('entryAmountErr').hidden = true;
    $('entryMemoErr').hidden = true;
  }

  function openAddDialog() {
    if (!entryDialog) return;
    editingId = null;
    $('entryDialogTitle').textContent = '내역 추가';
    $('entryDialogHint').textContent = '받은 내역은 상대가 나에게 준 경조사비, 보낸 내역은 내가 상대에게 낸 경조사비예요.';
    $('entryDirection').value = 'in';
    $('entryName').value = '';
    $('entryDate').value = todayKey();
    $('entryAmount').value = '';
    $('entryRelation').value = 'acquaintance';
    $('entryEvent').value = 'wedding';
    $('entryMemo').value = '';
    $('entrySave').textContent = '추가';
    clearEntryErrors();
    updateCountHint();
    try { entryDialog.showModal(); } catch (e) { /* ignore */ }
    try { $('entryName').focus(); } catch (e2) { /* ignore */ }
  }

  function openEditDialog(id) {
    if (!entryDialog) return;
    var r = EM.findRecord(state.records, id);
    if (!r) return;
    editingId = id;
    $('entryDialogTitle').textContent = '내역 수정';
    $('entryDialogHint').textContent = '구분·이름·날짜·금액·관계·행사·메모를 고쳐 저장하세요.';
    $('entryDirection').value = r.direction;
    $('entryName').value = r.name;
    $('entryDate').value = r.date;
    $('entryAmount').value = String(r.amount);
    $('entryRelation').value = r.relation;
    $('entryEvent').value = r.event;
    $('entryMemo').value = r.memo;
    $('entrySave').textContent = '저장';
    clearEntryErrors();
    updateCountHint();
    try { entryDialog.showModal(); } catch (e) { /* ignore */ }
    try { $('entryName').focus(); } catch (e2) { /* ignore */ }
  }

  function closeEntryDialog() {
    if (entryDialog) { try { entryDialog.close(); } catch (e) { /* ignore */ } }
  }

  function showEntryError(field, message) {
    if (field === 'name') {
      $('entryNameErr').textContent = message || EM.ERROR_TEXT.nameEmpty;
      $('entryNameErr').hidden = false;
      try { $('entryName').focus(); } catch (e1) { /* ignore */ }
    } else if (field === 'date') {
      $('entryDateErr').textContent = message || EM.ERROR_TEXT.date;
      $('entryDateErr').hidden = false;
      try { $('entryDate').focus(); } catch (e2) { /* ignore */ }
    } else if (field === 'amount') {
      $('entryAmountErr').textContent = message || EM.ERROR_TEXT.amount;
      $('entryAmountErr').hidden = false;
      try { $('entryAmount').focus(); } catch (e3) { /* ignore */ }
    } else if (field === 'memo') {
      $('entryMemoErr').textContent = message || EM.ERROR_TEXT.memoLong;
      $('entryMemoErr').hidden = false;
      try { $('entryMemo').focus(); } catch (e4) { /* ignore */ }
    } else {
      toast(message || '저장하지 못했어요');
    }
  }

  function saveEntryForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    clearEntryErrors();
    var fields = {
      direction: $('entryDirection').value,
      name: $('entryName').value,
      date: $('entryDate').value || '',
      amount: $('entryAmount').value,
      relation: $('entryRelation').value,
      event: $('entryEvent').value,
      memo: $('entryMemo').value
    };
    var r;
    if (editingId) r = EM.updateRecord(state.records, editingId, fields);
    else r = EM.addRecord(state.records, fields, newRecordId());
    if (!r.ok) {
      showEntryError(r.field, r.error);
      return;
    }
    var wasEdit = !!editingId;
    state.records = r.list;
    saveState();
    closeEntryDialog();
    renderAll();
    toast(wasEdit ? '내역을 수정했어요' : '내역을 추가했어요');
  }

  function bindEntryDialog() {
    entryDialog = $('entryDialog');
    if (!entryDialog) return;
    $('entryForm').addEventListener('submit', saveEntryForm);
    $('entryCancel').addEventListener('click', closeEntryDialog);
    $('entryName').addEventListener('input', function () { $('entryNameErr').hidden = true; });
    $('entryDate').addEventListener('input', function () { $('entryDateErr').hidden = true; });
    $('entryAmount').addEventListener('input', function () { $('entryAmountErr').hidden = true; });
    $('entryMemo').addEventListener('input', function () { $('entryMemoErr').hidden = true; });
  }

  function onDeleteRecord(id) {
    var r = EM.findRecord(state.records, id);
    if (!r) return;
    var dirWord = r.direction === 'in' ? '받은' : '보낸';
    askConfirm('내역 삭제', '“' + r.name + '” ' + dirWord + ' 내역(' + EM.fmtWon(r.amount) + ')을 지울까요?', '삭제').then(function (ok) {
      if (!ok) return;
      state.records = EM.removeRecord(state.records, id);
      saveState();
      renderAll();
      toast('내역을 지웠어요');
    });
  }

  function onPersonClick(name) {
    filterState.direction = 'all';
    filterState.event = 'all';
    filterState.relation = 'all';
    filterState.query = name;
    paintFilterControls();
    renderRecords();
    toast(name + ' 내역만 골라 봤어요');
    var card = $('ledgerCard');
    if (card && card.scrollIntoView) {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* ignore */ }
    }
  }

  /* ══════════════════════════════════════════════════════════
     공유 요약 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function currentSummaryText() {
    return EM.summaryText(state, CFG.siteUrl || '');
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

  function copyText(text, okMsg) {
    var done = function () { toast(okMsg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  function onCopySummary() {
    copyText(currentSummaryText(), '요약 텍스트를 복사했어요 — 붙여넣기 하세요');
  }

  function onCopyRecommendation() {
    if (!currentRec) return;
    copyText(EM.recSummaryText(recInput, CFG.siteUrl || ''), '추천 결과를 복사했어요 — 붙여넣기 하세요');
  }

  function onCopyEnvelope(kind) {
    if (!currentRec) return;
    var env = currentRec.envelope;
    if (kind === 'mainHanja') copyText(env.mainHanja, '한자 문구 ‘' + env.mainHanja + '’를 복사했어요');
    else if (kind === 'mainHangul') copyText(env.mainHangul, '한글 문구 ‘' + env.mainHangul + '’를 복사했어요');
    else if (kind === 'altHanja') copyText(env.altHanja, '한자 문구 ‘' + env.altHanja + '’를 복사했어요');
    else if (kind === 'altHangul') copyText(env.altHangul, '한글 문구 ‘' + env.altHangul + '’를 복사했어요');
  }

  function onCopyMessage(idx) {
    if (!currentRec || !currentRec.messages[idx]) return;
    var m = currentRec.messages[idx];
    copyText(m.text, '문자 템플릿을 복사했어요 — 붙여넣기 하세요');
  }

  function onExport() {
    var bk = EM.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'event-money-backup-' + todayKey() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('백업 파일을 내려받았어요');
    } catch (e) {
      toast('내보내기에 실패했어요');
    }
  }

  function resetFilters() {
    filterState.direction = 'all';
    filterState.query = '';
    filterState.event = 'all';
    filterState.relation = 'all';
    paintFilterControls();
  }

  function onImportFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res = EM.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 경조사 장부 기록으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        saveState();
        resetFilters();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onResetAll() {
    askConfirm('전체 초기화', '저장한 경조사 장부 기록을 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = EM.defaultState();
      saveState();
      resetFilters();
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    $('eventGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-event]');
      if (!b) return;
      recInput.event = b.getAttribute('data-event');
      renderRecommendation();
    });
    $('relationGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-relation]');
      if (!b) return;
      recInput.relation = b.getAttribute('data-relation');
      renderRecommendation();
    });
    $('attendGrid').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-attend]');
      if (!b) return;
      recInput.attendance = b.getAttribute('data-attend');
      renderRecommendation();
    });

    $('copyRecBtn').addEventListener('click', onCopyRecommendation);
    $('copyHanjaBtn').addEventListener('click', function () { onCopyEnvelope('mainHanja'); });
    $('copyHangulBtn').addEventListener('click', function () { onCopyEnvelope('mainHangul'); });
    $('copyAltHanjaBtn').addEventListener('click', function () { onCopyEnvelope('altHanja'); });
    $('copyAltHangulBtn').addEventListener('click', function () { onCopyEnvelope('altHangul'); });
    $('msgList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-msg]');
      if (!b) return;
      onCopyMessage(Number(b.getAttribute('data-msg')));
    });

    $('addRecordBtn').addEventListener('click', openAddDialog);
    $('recordList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.record-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'edit') openEditDialog(id);
      else if (act === 'del') onDeleteRecord(id);
    });

    $('filterDir').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-dir]');
      if (!b) return;
      filterState.direction = b.getAttribute('data-dir');
      paintFilterControls();
      renderRecords();
    });
    $('filterQuery').addEventListener('input', function (e) {
      filterState.query = e.target.value;
      renderRecords();
    });
    $('filterEvent').addEventListener('change', function (e) {
      filterState.event = e.target.value;
      renderRecords();
    });
    $('filterRelation').addEventListener('change', function (e) {
      filterState.relation = e.target.value;
      renderRecords();
    });

    $('peopleList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-person]');
      if (!b) return;
      onPersonClick(b.getAttribute('data-person'));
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
    var t = EM.calcLedger(state.records);
    renderSummary(t);
    renderRecords();
    renderPeople(t);
    renderSummaryPreview();
    updateCountHint();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    buildChoices();
    buildFilters();
    buildEntrySelects();
    bindConfirm();
    bindEntryDialog();
    bindEvents();
    initTheme();
    paintFilterControls();
    renderRecommendation();
    renderAll();
    saveState();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
