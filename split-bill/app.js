/*!
 * app.js — N빵 정산기 (94호 /split-bill/) 화면
 * 계산은 calc.js(SplitBillCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.SPLIT_BILL_CONFIG || {};
  var DC = window.SplitBillCalc;
  if (!DC) return;

  var KEY = CFG.storageKey || 'splitBill.v1';
  var $ = function (id) { return document.getElementById(id); };

  /* ── 도우미 ──────────────────────────────────────────────── */
  function todayIso() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return DC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return DC.defaultState();
  }

  var state = loadState();

  /* 항목 편집기 임시 상태 (저장 전 입력 중인 값) */
  var editor = newEditor();
  function newEditor() {
    return { id: null, payerId: '', checked: {}, weight: {}, fixed: {} };
  }
  function edChecked(id) { return editor.checked[id] !== false; }

  var saveTimer = null;
  function saveState() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패 무시 */ }
  }
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveState(); }, 250);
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
  function bindDialog() {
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
     상단 요약
     ══════════════════════════════════════════════════════════ */
  function renderSummary(res) {
    res = res || DC.settle(state);
    $('sumPaid').textContent = DC.fmtNum(res.totalAmount);
    $('sumPaidSub').textContent = res.peopleCount
      ? ('항목 ' + res.itemCount + '개 · 참가자 ' + res.peopleCount + '명')
      : '참가자를 추가해 보세요';
    $('sumTransfers').textContent = DC.fmtNum(res.transferCount);
    $('sumTransfersSub').textContent = res.transferCount
      ? ('최대 ' + Math.max(0, res.peopleCount - 1) + '건 안에 정리')
      : '보낼 돈이 생기면 표시';
    $('sumAvg').textContent = DC.fmtNum(res.avgPerPerson);
    $('sumAvgSub').textContent = res.peopleCount ? ('총액 ÷ ' + res.peopleCount + '명') : '총액 ÷ 참가자 수';
  }

  /* ══════════════════════════════════════════════════════════
     참가자
     ══════════════════════════════════════════════════════════ */
  function renderPeople() {
    var n = state.people.length;
    $('peopleMeta').textContent = n + '명 · 최대 ' + DC.MAX_PEOPLE + '명';

    var counts = CFG.quickAddCounts || [2, 3, 4, 5, 6, 8];
    $('quickAdd').innerHTML = counts.map(function (c) {
      return '<button type="button" class="chip" data-quick="' + c + '" aria-pressed="false"' +
        (n >= c ? ' disabled' : '') + '>' + c + '명</button>';
    }).join('');

    if (!n) {
      $('peopleList').innerHTML = '<li class="empty-note">아직 참가자가 없어요 — 이름을 넣고 추가하거나 위 ‘빠른 추가’를 눌러 주세요. 2명부터 정산할 수 있어요.</li>';
    } else {
      var html = '';
      state.people.forEach(function (p, i) {
        html += '<li class="person-item">' +
          '<span class="person-no" aria-hidden="true">' + (i + 1) + '</span>' +
          '<input class="person-name" type="text" maxlength="' + DC.MAX_NAME + '" value="' + esc(p.name) + '" aria-label="참가자 ' + (i + 1) + ' 이름" data-pname="' + esc(p.id) + '">' +
          '<input class="person-account" type="text" maxlength="' + DC.MAX_ACCOUNT + '" value="' + esc(p.account) + '" placeholder="계좌 (선택)" aria-label="' + esc(p.name) + ' 계좌번호" data-pacct="' + esc(p.id) + '">' +
          '<button type="button" class="entry-del" data-del-person="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 삭제">×</button>' +
          '</li>';
      });
      $('peopleList').innerHTML = html;
    }
    $('personAddBtn').disabled = n >= DC.MAX_PEOPLE;
    $('personName').disabled = n >= DC.MAX_PEOPLE;
    if (n >= DC.MAX_PEOPLE) $('personName').placeholder = '최대 12명';
    else $('personName').placeholder = '이름 (비우면 참가자 1)';
  }

  function addPerson(rawName) {
    if (state.people.length >= DC.MAX_PEOPLE) {
      toast('참가자는 최대 ' + DC.MAX_PEOPLE + '명까지 넣을 수 있어요');
      return false;
    }
    var name = DC.cleanStr(rawName, DC.MAX_NAME);
    if (!name) name = DC.autoPersonName(state.people);
    state.people.push({ id: DC.nextId('p', state.people), name: name, account: '' });
    if (!state.settings.repId) state.settings.repId = state.people[0].id;
    saveState();
    renderAll();
    toast('참가자 ' + state.people.length + '명 · ' + name + ' 추가');
    return true;
  }

  function fillPeopleTo(target) {
    var t = Math.min(DC.MAX_PEOPLE, Math.max(1, DC.rInt(DC.toNum(target, 0))));
    if (state.people.length >= t) return;
    while (state.people.length < t && state.people.length < DC.MAX_PEOPLE) {
      state.people.push({ id: DC.nextId('p', state.people), name: DC.autoPersonName(state.people), account: '' });
    }
    if (!state.settings.repId) state.settings.repId = state.people[0].id;
    saveState();
    renderAll();
    toast('참가자 ' + state.people.length + '명으로 채웠어요');
  }

  function deletePerson(id) {
    var person = state.people.filter(function (p) { return p.id === id; })[0];
    if (!person) return;
    if (state.people.length <= 1) { toast('참가자는 최소 1명은 남겨야 해요'); return; }
    var payerItems = state.items.filter(function (it) { return it.payerId === id; });
    var doDelete = function () {
      state.people = state.people.filter(function (p) { return p.id !== id; });
      state.items.forEach(function (it) {
        it.members = (it.members || []).filter(function (m) { return m.id !== id; });
        if (it.payerId === id) it.payerId = state.people[0].id;
      });
      if (state.settings.repId === id) state.settings.repId = state.people[0].id;
      if (editor.id && !state.items.some(function (x) { return x.id === editor.id; })) resetEditor(true);
      delete editor.checked[id];
      delete editor.weight[id];
      delete editor.fixed[id];
      saveState();
      renderAll();
      toast(person.name + ' 님을 삭제했어요');
    };
    if (payerItems.length) {
      var nextName = state.people.filter(function (p) { return p.id !== id; })[0].name;
      askConfirm('참가자 삭제',
        person.name + ' 님은 결제자로 기록된 항목이 ' + payerItems.length + '개 있어요. 삭제하면 그 항목의 결제자가 첫 번째 참가자(' + nextName + ')로 바뀝니다. 삭제할까요?',
        '삭제').then(function (ok) { if (ok) doDelete(); });
    } else {
      doDelete();
    }
  }

  /* ══════════════════════════════════════════════════════════
     정산 항목 — 편집기
     ══════════════════════════════════════════════════════════ */
  function buildNameQuick() {
    var list = CFG.itemNamePresets || [];
    $('nameQuick').innerHTML = list.map(function (nm) {
      return '<button type="button" class="chip" data-qname="' + esc(nm) + '">' + esc(nm) + '</button>';
    }).join('');
  }

  function ensureEditorMaps() {
    state.people.forEach(function (p) {
      if (editor.checked[p.id] === undefined) editor.checked[p.id] = true;
      if (editor.weight[p.id] === undefined) editor.weight[p.id] = 1;
      if (editor.fixed[p.id] === undefined) editor.fixed[p.id] = '';
    });
  }

  function weightOptionsHtml(sel) {
    var base = [['0', '면제 (0)'], ['1', '기본 (1)'], ['2', '2배 (2)'], ['3', '3배 (3)']];
    var html = '';
    base.forEach(function (o) {
      html += '<option value="' + o[0] + '"' + (Number(o[0]) === sel ? ' selected' : '') + '>' + o[1] + '</option>';
    });
    if (sel > 3) html += '<option value="' + sel + '" selected>' + sel + '배 (' + sel + ')</option>';
    return html;
  }

  function renderEditor() {
    var ppl = state.people;
    ensureEditorMaps();

    /* 결제자 select */
    var sel = $('itemPayer');
    var cur = editor.payerId;
    var valid = ppl.some(function (p) { return p.id === cur; });
    if (!valid) cur = ppl.length ? ppl[0].id : '';
    editor.payerId = cur;
    sel.innerHTML = ppl.length
      ? ppl.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('')
      : '<option value="">참가자 없음</option>';
    sel.value = cur;
    sel.disabled = !ppl.length;

    /* 참여자 칩 + 가중치/고정액 */
    if (!ppl.length) {
      $('itemMembers').innerHTML = '<span class="hint">참가자를 먼저 추가하세요.</span>';
      $('advList').innerHTML = '<p class="adv-empty">참가자를 추가하면 여기에서 면제(0)·2배·고정액을 정할 수 있어요.</p>';
    } else {
      $('itemMembers').innerHTML = ppl.map(function (p) {
        var on = edChecked(p.id);
        return '<button type="button" class="chip' + (on ? '' : ' is-off') + '" data-member="' + esc(p.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(p.name) + '</button>';
      }).join('');

      var adv = '';
      ppl.forEach(function (p) {
        if (!edChecked(p.id)) return;
        var w = Number(editor.weight[p.id]);
        if (!(w >= 0 && w <= 9)) w = 1;
        var fv = editor.fixed[p.id] === undefined ? '' : String(editor.fixed[p.id]);
        var fnum = DC.rInt(DC.toNum(fv, 0));
        adv += '<div class="adv-row" data-adv="' + esc(p.id) + '">' +
          '<span class="adv-name">' + esc(p.name) + '</span>' +
          '<select class="adv-weight" data-adv-weight="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 가중치"' + (fnum > 0 ? ' disabled' : '') + '>' + weightOptionsHtml(w) + '</select>' +
          '<span class="input-wrap adv-fixed"><input type="number" inputmode="numeric" min="0" max="' + DC.MAX_AMOUNT + '" placeholder="고정액" value="' + esc(fv) + '" data-adv-fixed="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 고정액"><span class="unit">원</span></span>' +
          '</div>';
      });
      $('advList').innerHTML = adv || '<p class="adv-empty">참여자를 모두 해제했어요 — 이 항목은 결제자가 전액 부담합니다.</p>';
    }

    var editing = !!editor.id;
    $('editorTitle').textContent = editing ? '항목 수정' : '항목 추가';
    $('itemSubmit').textContent = editing ? '수정 저장' : '항목 추가';
    $('itemCancel').hidden = !editing;

    if (!ppl.length) $('itemFormHint').textContent = '참가자를 먼저 추가하면 결제자와 참여자를 고를 수 있어요.';
    else if (ppl.length === 1) $('itemFormHint').textContent = '참가자가 1명뿐이면 나눌 사람이 없어요 — 2명 이상 추가해 보세요.';
    else if (editing) $('itemFormHint').textContent = '고친 뒤 ‘수정 저장’을 누르면 목록과 정산 결과에 바로 반영됩니다.';
    else $('itemFormHint').textContent = '금액은 원 단위 숫자만. 항목을 추가하면 아래 목록과 정산 결과에 바로 반영됩니다.';
  }

  function resetEditor(clearFields) {
    editor = newEditor();
    if (clearFields !== false) {
      $('itemName').value = '';
      $('itemAmount').value = '';
    }
    $('advBox').open = false;
    renderEditor();
  }

  function startEditItem(id) {
    var it = state.items.filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    editor = newEditor();
    editor.id = it.id;
    editor.payerId = it.payerId;
    var memById = {};
    (it.members || []).forEach(function (m) { memById[m.id] = m; });
    state.people.forEach(function (p) {
      var m = memById[p.id];
      if (m) {
        editor.checked[p.id] = true;
        editor.weight[p.id] = m.weight;
        editor.fixed[p.id] = m.fixed > 0 ? String(m.fixed) : '';
      } else {
        editor.checked[p.id] = false;
        editor.weight[p.id] = 1;
        editor.fixed[p.id] = '';
      }
    });
    $('itemName').value = it.name;
    $('itemAmount').value = it.amount;
    $('advBox').open = (it.members || []).some(function (m) { return m.weight !== 1 || m.fixed > 0; });
    renderEditor();
    try { $('itemEditor').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { $('itemEditor').scrollIntoView(); }
    toast('‘' + it.name + '’ 항목을 수정 모드로 불러왔어요');
  }

  function submitItem() {
    if (!state.people.length) {
      toast('먼저 참가자를 추가해 주세요');
      $('personName').focus();
      return;
    }
    var name = DC.cleanStr($('itemName').value, DC.MAX_ITEM_NAME);
    if (!name) name = '항목 ' + (state.items.length + 1);
    var amount = DC.rInt(DC.toNum($('itemAmount').value, 0));
    if (!(amount > 0)) { toast('금액을 1원 이상 넣어 주세요'); $('itemAmount').focus(); return; }
    if (amount > DC.MAX_AMOUNT) { toast('금액은 ' + DC.fmtWon(DC.MAX_AMOUNT) + '까지 넣을 수 있어요'); $('itemAmount').focus(); return; }
    var payerId = $('itemPayer').value;
    if (!state.people.some(function (p) { return p.id === payerId; })) payerId = state.people[0].id;
    var members = [];
    state.people.forEach(function (p) {
      if (!edChecked(p.id)) return;
      var w = DC.rInt(DC.toNum(editor.weight[p.id], 1));
      w = DC.clamp(isFinite(w) ? w : 1, 0, 3);
      var f = DC.rInt(DC.toNum(editor.fixed[p.id], 0));
      f = DC.clamp(isFinite(f) ? f : 0, 0, DC.MAX_AMOUNT);
      members.push({ id: p.id, weight: w, fixed: f });
    });

    if (editor.id) {
      var cur = state.items.filter(function (x) { return x.id === editor.id; })[0];
      if (cur) {
        cur.name = name;
        cur.amount = amount;
        cur.payerId = payerId;
        cur.members = members;
        saveState();
        resetEditor(true);
        renderAll();
        toast('‘' + name + '’ 항목을 수정했어요');
        return;
      }
    }
    if (state.items.length >= DC.MAX_ITEMS) {
      toast('항목은 최대 ' + DC.MAX_ITEMS + '개까지 넣을 수 있어요');
      return;
    }
    state.items.push({ id: DC.nextId('i', state.items), name: name, amount: amount, payerId: payerId, members: members });
    saveState();
    resetEditor(true);
    renderAll();
    toast('‘' + name + '’ ' + DC.fmtWon(amount) + ' 추가 · 항목 ' + state.items.length + '개');
  }

  function deleteItem(id) {
    var it = state.items.filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    state.items = state.items.filter(function (x) { return x.id !== id; });
    if (editor.id === id) resetEditor(true);
    saveState();
    renderAll();
    toast('‘' + it.name + '’ 항목을 삭제했어요');
  }

  /* ══════════════════════════════════════════════════════════
     정산 항목 — 목록
     ══════════════════════════════════════════════════════════ */
  function renderItems() {
    var items = state.items;
    $('itemsMeta').textContent = items.length + '개 · 최대 ' + DC.MAX_ITEMS + '개';
    if (!items.length) {
      $('itemList').innerHTML = '<li class="empty-note">아직 항목이 없어요 — 위에서 항목명·금액·결제자를 넣고 ‘항목 추가’를 누르세요.</li>';
      return;
    }
    var nameById = {};
    state.people.forEach(function (p) { nameById[p.id] = p.name; });
    var html = '';
    items.forEach(function (it) {
      var payerName = nameById[it.payerId] || '—';
      var mem = it.members || [];
      var exempt = 0, fixed = 0, extra = 0;
      mem.forEach(function (m) {
        if (m.fixed > 0) fixed++;
        else if (m.weight === 0) exempt++;
        else if (m.weight >= 2) extra++;
      });
      var sub = '<span class="badge badge--payer">결제 ' + esc(payerName) + '</span>';
      if (!mem.length) {
        sub += '<span class="badge badge--warn">참여자 없음 · 결제자 부담</span>';
      } else {
        sub += '<span class="badge">' + mem.length + '명 참여</span>';
        if (exempt) sub += '<span class="badge">면제 ' + exempt + '</span>';
        if (extra) sub += '<span class="badge">가중치 ' + extra + '</span>';
        if (fixed) sub += '<span class="badge">고정액 ' + fixed + '</span>';
      }
      html += '<li class="item-row">' +
        '<div class="item-main">' +
          '<div class="item-top"><b class="item-name">' + esc(it.name) + '</b><b class="item-amt">' + DC.fmtWon(it.amount) + '</b></div>' +
          '<div class="item-sub">' + sub + '</div>' +
        '</div>' +
        '<button type="button" class="mini-btn" data-edit-item="' + esc(it.id) + '">수정</button>' +
        '<button type="button" class="entry-del" data-del-item="' + esc(it.id) + '" aria-label="' + esc(it.name) + ' 삭제">×</button>' +
        '</li>';
    });
    $('itemList').innerHTML = html;
  }

  /* ══════════════════════════════════════════════════════════
     정산 결과
     ══════════════════════════════════════════════════════════ */
  function unitHintHtml(res) {
    if (!res.peopleCount) return '참가자를 추가하면 반올림 차액을 어떻게 나눌지 여기에 표시됩니다.';
    if (res.unit === 1) {
      return '1원 단위 — 반올림 없이 <b>정확하게</b> 나눕니다. <b>차액 없음</b>. (차액 부담 선택은 10원·100원 반올림에서만 적용됩니다)';
    }
    if (res.drift === 0) return res.unit + '원 단위로 반올림했지만 <b>차액이 없습니다</b>.';
    return res.unit + '원 단위 반올림으로 생긴 잔돈 차액 <b>' + DC.fmtWon(Math.abs(res.drift)) + '</b>은 <b>' +
      esc(res.bearerLabel) + '(' + esc(res.bearerName) + ')</b> 님이 ' + (res.drift > 0 ? '<b>더 부담</b>' : '덜 부담') + '합니다.';
  }

  function renderSettle(res) {
    res = res || DC.settle(state);
    $('settleMeta').textContent = res.peopleCount
      ? (res.peopleCount + '명 · 항목 ' + res.itemCount + '개 · 거래 ' + res.transferCount + '건')
      : '참가자를 추가해 주세요';

    var uBtns = $('unitChips').querySelectorAll('button[data-unit]');
    for (var i = 0; i < uBtns.length; i++) {
      uBtns[i].setAttribute('aria-pressed', Number(uBtns[i].getAttribute('data-unit')) === res.unit ? 'true' : 'false');
    }
    var bBtns = $('bearerChips').querySelectorAll('button[data-bearer]');
    for (var j = 0; j < bBtns.length; j++) {
      bBtns[j].setAttribute('aria-pressed', bBtns[j].getAttribute('data-bearer') === res.bearerMode ? 'true' : 'false');
    }

    var repSel = $('repSelect');
    repSel.innerHTML = state.people.length
      ? state.people.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('')
      : '<option value="">대표자 없음</option>';
    if (state.settings.repId) repSel.value = state.settings.repId;
    repSel.disabled = !state.people.length;
    $('repWrap').hidden = res.bearerMode !== 'rep';

    $('unitHint').innerHTML = unitHintHtml(res);

    /* 사람별 정산표 */
    if (!res.peopleCount) {
      $('splitList').innerHTML = '<li class="empty-note">참가자를 추가하면 사람별 부담과 받을·낼 돈이 여기에 나옵니다.</li>';
    } else {
      var sh = '';
      res.people.forEach(function (p) {
        var cls = p.final > 0 ? 'split-bal--plus' : (p.final < 0 ? 'split-bal--minus' : 'split-bal--zero');
        var badge = p.final > 0 ? ('받을 ' + DC.fmtWon(p.final)) : (p.final < 0 ? ('낼 ' + DC.fmtWon(-p.final)) : '정산 없음');
        var adj = '';
        if (p.absorb) {
          adj = '<span class="split-adj">잔돈 차액 ' + (p.absorb > 0 ? '+' : '−') + DC.fmtNum(Math.abs(p.absorb)) + '원</span>';
        }
        sh += '<li class="split-item">' +
          '<div class="split-who"><b>' + esc(p.name) + '</b><span class="split-sub">냈음 ' + DC.fmtWon(p.paid) + ' · 몫 ' + DC.fmtWon(p.owed) + '</span></div>' +
          '<div class="split-right"><span class="split-bal ' + cls + '">' + badge + '</span>' + adj + '</div>' +
          '</li>';
      });
      $('splitList').innerHTML = sh;
    }

    /* 보낼 돈 */
    $('transferMeta').textContent = res.transfers.length
      ? ('거래 ' + res.transfers.length + '건 · ' + DC.fmtWon(res.sumTransfer) + ' 이동')
      : '';
    if (!res.transfers.length) {
      var msg = res.totalAmount > 0
        ? '이동할 돈이 없어요 — 각자 낸 금액 그대로입니다.'
        : '참가자와 항목을 넣으면 누가 누구에게 얼마 보낼지 여기에 나옵니다.';
      $('transferList').innerHTML = '<li class="empty-note">' + msg + '</li>';
    } else {
      var th = '';
      res.transfers.forEach(function (t, k) {
        th += '<li class="transfer-item">' +
          '<span class="transfer-no" aria-hidden="true">' + (k + 1) + '</span>' +
          '<span class="transfer-flow"><b>' + esc(t.fromName) + '</b> <span class="transfer-arrow">→</span> <b>' + esc(t.toName) + '</b>' +
            (t.toAccount ? '<span class="transfer-acct">' + esc(t.toName) + ' 계좌 ' + esc(t.toAccount) + '</span>' : '') +
          '</span>' +
          '<b class="transfer-amt">' + DC.fmtWon(t.amount) + '</b>' +
          '</li>';
      });
      $('transferList').innerHTML = th;
    }

    /* 카톡용 복사 텍스트 */
    var text = (res.peopleCount === 0 && res.itemCount === 0) ? '' : DC.buildShareText(res, { eventName: state.eventName });
    var ta = $('shareText');
    if (ta.value !== text) ta.value = text;
    ta.rows = Math.max(5, Math.min(10, text ? text.split('\n').length : 5));
    $('copyBtn').disabled = !(res.itemCount > 0);
  }

  /* ══════════════════════════════════════════════════════════
     복사 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function copyShare() {
    var ta = $('shareText');
    var text = ta.value || '';
    if (!text) { toast('복사할 정산 결과가 없어요 — 참가자와 항목을 먼저 넣어 주세요'); return; }
    var ok = function () { toast('복사했어요 — 카톡에 붙여넣기'); };
    var fallback = function () {
      try {
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var done = document.execCommand('copy');
        if (done) ok();
        else toast('복사가 안 되면 내용을 길게 눌러 직접 복사하세요');
      } catch (e) {
        toast('복사가 안 되면 내용을 길게 눌러 직접 복사하세요');
      }
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, fallback);
    } else {
      fallback();
    }
  }

  function onExport() {
    var bk = DC.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'split-bill-backup-' + todayIso() + '.json';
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
      var res = DC.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 참가자·항목·설정으로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        editor = newEditor();
        $('itemName').value = '';
        $('itemAmount').value = '';
        $('eventName').value = state.eventName;
        saveState();
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onSample() {
    askConfirm('예시 채우기', '지금 입력한 참가자·항목을 예시(5명 · 4개 항목: 1차 고기·2차 노래방·장보기·택시)로 바꿉니다. 계속할까요?', '예시 채우기').then(function (ok) {
      if (!ok) return;
      state = DC.sanitizeState(DC.sampleState());
      editor = newEditor();
      $('itemName').value = '';
      $('itemAmount').value = '';
      $('eventName').value = state.eventName;
      saveState();
      renderAll();
      toast('예시를 채웠어요 — 정산 결과를 확인해 보세요');
    });
  }

  function onReset() {
    askConfirm('전체 초기화', '모든 참가자·계좌번호·항목·설정을 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = DC.defaultState();
      editor = newEditor();
      $('itemName').value = '';
      $('itemAmount').value = '';
      $('eventName').value = '';
      saveState();
      renderAll();
      toast('모든 내용을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 모임 이름 */
    $('eventName').addEventListener('input', function () {
      state.eventName = String($('eventName').value || '').slice(0, DC.MAX_EVENT);
      saveSoon();
      renderSettle();
    });
    $('eventName').addEventListener('change', function () {
      state.eventName = DC.cleanStr($('eventName').value, DC.MAX_EVENT);
      $('eventName').value = state.eventName;
      saveState();
      renderSettle();
    });

    /* 참가자 추가 */
    $('personForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('personName');
      if (addPerson(input.value)) {
        input.value = '';
        input.focus();
      }
    });
    $('quickAdd').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-quick]') : null;
      if (!b || b.disabled) return;
      fillPeopleTo(Number(b.getAttribute('data-quick')));
    });
    $('peopleList').addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var pid = t.getAttribute('data-pname');
      if (pid) {
        var p = state.people.filter(function (x) { return x.id === pid; })[0];
        if (p) {
          p.name = String(t.value || '').slice(0, DC.MAX_NAME);
          saveSoon();
          renderEditor();
          renderItems();
          renderSummary();
          renderSettle();
        }
        return;
      }
      var aid = t.getAttribute('data-pacct');
      if (aid) {
        var q = state.people.filter(function (x) { return x.id === aid; })[0];
        if (q) {
          q.account = String(t.value || '').slice(0, DC.MAX_ACCOUNT);
          saveSoon();
          renderSettle();
        }
      }
    });
    $('peopleList').addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var pid = t.getAttribute('data-pname');
      if (pid) {
        var p = state.people.filter(function (x) { return x.id === pid; })[0];
        if (!p) return;
        var nm = DC.cleanStr(t.value, DC.MAX_NAME);
        if (!nm) {
          p.name = '';
          nm = DC.autoPersonName(state.people);
        }
        p.name = nm;
        saveState();
        renderAll();
        return;
      }
      var aid = t.getAttribute('data-pacct');
      if (aid) {
        var q = state.people.filter(function (x) { return x.id === aid; })[0];
        if (!q) return;
        q.account = DC.cleanStr(t.value, DC.MAX_ACCOUNT);
        t.value = q.account;
        saveState();
        renderSettle();
      }
    });
    $('peopleList').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-del-person]') : null;
      if (!b) return;
      deletePerson(b.getAttribute('data-del-person'));
    });

    /* 항목명 빠른 입력 */
    $('nameQuick').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-qname]') : null;
      if (!b) return;
      $('itemName').value = b.getAttribute('data-qname');
      $('itemName').focus();
    });

    /* 결제자 select — 칩 토글 등으로 편집기를 다시 그려도 고른 값이 유지되게 editor 에도 기록 */
    $('itemPayer').addEventListener('change', function () {
      editor.payerId = $('itemPayer').value;
    });

    /* 참여자 칩 토글 */
    $('itemMembers').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-member]') : null;
      if (!b) return;
      var id = b.getAttribute('data-member');
      editor.checked[id] = !edChecked(id);
      renderEditor();
    });

    /* 가중치·고정액 */
    $('advList').addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var wid = t.getAttribute('data-adv-weight');
      if (wid) {
        editor.weight[wid] = Number(t.value);
        return;
      }
      var fid = t.getAttribute('data-adv-fixed');
      if (fid) {
        editor.fixed[fid] = String(t.value || '');
        var row = t.closest ? t.closest('.adv-row') : null;
        if (row) {
          var sel = row.querySelector('select[data-adv-weight]');
          if (sel) sel.disabled = DC.rInt(DC.toNum(t.value, 0)) > 0;
        }
      }
    });
    $('advList').addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var fid = t.getAttribute('data-adv-fixed');
      if (fid) {
        editor.fixed[fid] = String(t.value || '');
        var row = t.closest ? t.closest('.adv-row') : null;
        if (row) {
          var sel = row.querySelector('select[data-adv-weight]');
          if (sel) sel.disabled = DC.rInt(DC.toNum(t.value, 0)) > 0;
        }
      }
    });

    /* 항목 추가 · 수정 */
    $('itemEditorForm').addEventListener('submit', function (e) {
      e.preventDefault();
      submitItem();
    });
    $('itemCancel').addEventListener('click', function () {
      resetEditor(true);
      toast('수정을 취소했어요');
    });
    $('itemList').addEventListener('click', function (e) {
      var eb = e.target.closest ? e.target.closest('button[data-edit-item]') : null;
      if (eb) { startEditItem(eb.getAttribute('data-edit-item')); return; }
      var db = e.target.closest ? e.target.closest('button[data-del-item]') : null;
      if (db) { deleteItem(db.getAttribute('data-del-item')); }
    });

    /* 반올림 단위 · 차액 부담자 */
    $('unitChips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-unit]') : null;
      if (!b) return;
      var u = Number(b.getAttribute('data-unit'));
      if (u === state.settings.roundUnit) return;
      state.settings.roundUnit = u;
      saveState();
      renderSummary();
      renderSettle();
      toast(u === 1 ? '1원 단위 — 정확 계산으로 바꿨어요' : u + '원 단위 반올림으로 바꿨어요');
    });
    $('bearerChips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-bearer]') : null;
      if (!b) return;
      var m = b.getAttribute('data-bearer') === 'rep' ? 'rep' : 'payer';
      if (m === state.settings.bearer) return;
      state.settings.bearer = m;
      saveState();
      renderSettle();
      toast(m === 'rep' ? '잔돈 차액은 대표자가 부담합니다' : '잔돈 차액은 결제자(최다 결제)가 부담합니다');
    });
    $('repSelect').addEventListener('change', function () {
      state.settings.repId = $('repSelect').value;
      saveState();
      renderSettle();
    });

    /* 복사 */
    $('copyBtn').addEventListener('click', copyShare);
    $('shareText').addEventListener('click', function () {
      var ta = $('shareText');
      try { ta.select(); } catch (e) { /* ignore */ }
    });

    /* 데이터 관리 */
    $('exportBtn').addEventListener('click', onExport);
    $('importFile').addEventListener('change', onImportFile);
    $('sampleBtn').addEventListener('click', onSample);
    $('resetBtn').addEventListener('click', onReset);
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
    renderPeople();
    renderEditor();
    renderItems();
    var res = DC.settle(state);
    renderSummary(res);
    renderSettle(res);
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    buildNameQuick();
    bindDialog();
    bindEvents();
    initTheme();
    $('eventName').value = state.eventName || '';
    renderAll();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
