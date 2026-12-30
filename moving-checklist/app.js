/*!
 * app.js — 이사·입주 D-Day 체크리스트 & 이사 총비용 계산기 화면 (102호 /moving-checklist/)
 * 계산은 calc.js(MovingChecklist)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.MOVING_CHECKLIST_CONFIG || {};
  var MC = window.MovingChecklist;
  if (!MC) return;

  var KEY = CFG.storageKey || 'movingChecklist.v1';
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

  function todayKey() { return MC.toKey(new Date()); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return MC.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return MC.defaultState();
  }

  var state = loadState();
  var itemDialog = null;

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

  function newCustomId() {
    var r = Math.random().toString(36).slice(2, 5);
    return 'c' + Date.now().toString(36) + r;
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
     상단 요약 3숫자
     ══════════════════════════════════════════════════════════ */
  function renderSummary() {
    var c = MC.calcCost(state.cost);
    $('sumCost').textContent = MC.fmtInt(c.total);
    $('sumCostSub').textContent = c.filled > 0
      ? '항목 ' + c.filled + '/' + c.count + ' · ' + c.top.label + ' ' + c.top.pctText
      : '항목 0/' + c.count + ' 입력';
    $('sumReserve').textContent = MC.fmtInt(c.reserve);
    $('sumReserveSub').textContent = '권장 총예산 ' + MC.fmtWon(c.grand);

    var p = MC.listProgress(state.items);
    $('sumPct').textContent = String(p.pct);
    $('sumPctSub').textContent = p.done + '/' + p.total + ' 항목 완료';
  }

  /* ══════════════════════════════════════════════════════════
     1. 이사 총비용 계산기
     ══════════════════════════════════════════════════════════ */
  function buildSelects() {
    var html = '', i;
    for (i = 0; i < MC.MOVE_TYPES.length; i++) {
      html += '<option value="' + esc(MC.MOVE_TYPES[i].key) + '">' + esc(MC.MOVE_TYPES[i].label) + '</option>';
    }
    $('typeSelect').innerHTML = html;

    html = '';
    for (i = 0; i < MC.SIZES.length; i++) {
      var s = MC.SIZES[i];
      html += '<option value="' + esc(s.key) + '">' + esc(s.label) + '</option>';
    }
    $('sizeSelect').innerHTML = html;

    html = '';
    for (i = 0; i < MC.DISTANCES.length; i++) {
      var d = MC.DISTANCES[i];
      html += '<option value="' + esc(d.key) + '">' + esc(d.label + (d.factorPct !== 100 ? ' ×' + (d.factorPct / 100) : '')) + '</option>';
    }
    $('distSelect').innerHTML = html;

    html = '';
    for (i = 0; i < MC.PHASES.length; i++) {
      html += '<option value="' + esc(MC.PHASES[i].key) + '">' + esc(MC.PHASES[i].label) + '</option>';
    }
    $('itemPhase').innerHTML = html;
  }

  function setCostDom(cost) {
    var c = cost || state.cost;
    $('typeSelect').value = c.type;
    $('sizeSelect').value = c.size;
    $('distSelect').value = c.distance;
    for (var i = 0; i < MC.AMT_KEYS.length; i++) {
      var k = MC.AMT_KEYS[i];
      var el = $('amt_' + k);
      if (el) el.value = c.amt[k] > 0 ? String(c.amt[k]) : '';
    }
    paintLadderChips();
    renderEstimate();
  }

  function paintLadderChips() {
    var cur = MC.clampAmt($('amt_ladder').value);
    var btns = document.querySelectorAll('.ladder-chip');
    for (var i = 0; i < btns.length; i++) {
      var v = Number(btns[i].getAttribute('data-ladder'));
      btns[i].setAttribute('aria-pressed', (cur === v) ? 'true' : 'false');
    }
  }

  function renderEstimate() {
    var est = MC.estimateFor($('typeSelect').value, $('sizeSelect').value, $('distSelect').value);
    $('estText').innerHTML = esc(est.typeLabel) + ' · ' + esc(est.sizeLabel) + ' · ' + esc(est.distanceLabel)
      + ' → 참고 시작값 <b>' + esc(MC.fmtWon(est.amount)) + '</b>';
    $('estSub').textContent = '5호 박스 약 ' + est.boxes + '개 · 2026년 공개 시세 범위의 가운데값 · 수도권·비수기 평일·양쪽 엘리베이터 기준'
      + (est.factorPct !== 100 ? ' · 거리 배율 ×' + (est.factorPct / 100) : '');
  }

  function readCostFromDom() {
    var cost = {
      type: $('typeSelect').value,
      size: $('sizeSelect').value,
      distance: $('distSelect').value,
      amt: {}
    };
    var errors = [];
    for (var i = 0; i < MC.AMT_KEYS.length; i++) {
      var k = MC.AMT_KEYS[i];
      var item = MC.findCostItem(k);
      var el = $('amt_' + k);
      var s = el ? String(el.value).trim() : '';
      if (s === '') { cost.amt[k] = 0; continue; }
      var n = MC.parseNum(s);
      if (!isFinite(n)) {
        errors.push(item.label + ' 금액을 숫자로 입력해 주세요.');
        cost.amt[k] = 0;
      } else if (n < 0 || n > MC.AMT_MAX) {
        errors.push(item.label + ' 금액은 0~' + MC.fmtInt(MC.AMT_MAX) + '원 사이로 입력해 주세요.');
        cost.amt[k] = MC.clampAmt(n);
      } else {
        cost.amt[k] = Math.round(n);
      }
    }
    return { cost: cost, errors: errors };
  }

  function renderCost(res) {
    $('outCost').textContent = MC.fmtWon(res.total);
    $('outCostSub').textContent = res.filled > 0
      ? '항목 ' + res.filled + '/' + res.count + ' 입력 · 가장 큰 비중 ' + res.top.label + ' ' + res.top.pctText
      : '항목 0/' + res.count + ' 입력 · 금액을 넣으면 바로 계산됩니다';
    $('outReserve').textContent = MC.fmtWon(res.reserve);
    $('outReserveSub').textContent = '총 이사비 × 10% (반올림)';
    $('outGrand').textContent = MC.fmtWon(res.grand);
    $('outGrandSub').textContent = '총 이사비 + 예비비';
    if (res.top) {
      $('outTop').textContent = res.top.label;
      $('outTopSub').textContent = MC.fmtWon(res.top.amount) + ' · ' + res.top.pctText;
    } else {
      $('outTop').textContent = '—';
      $('outTopSub').textContent = '금액을 넣으면 비중을 보여 줘요';
    }

    /* 비중 막대 + 목록 (금액이 있는 항목만, 금액 내림차순) */
    var segHtml = '';
    var listHtml = '';
    var ariaParts = [];
    for (var i = 0; i < res.ranked.length; i++) {
      var r = res.ranked[i];
      segHtml += '<span class="share-seg" style="width:' + (r.permille / 10) + '%;background:' + esc(r.color) + '"></span>';
      ariaParts.push(r.label + ' ' + r.pctText);
      listHtml += '<li class="share-row" data-key="' + esc(r.key) + '" style="--sc:' + esc(r.color) + '">'
        + '<span class="share-dot" aria-hidden="true"></span>'
        + '<span class="share-name" title="' + esc(r.sub) + '">' + esc(r.label) + '<span>' + esc(r.sub) + '</span></span>'
        + '<span class="share-amt">' + esc(MC.fmtWon(r.amount)) + '</span>'
        + '<span class="share-pct">' + esc(r.pctText) + '</span>'
        + '</li>';
    }
    $('shareBar').innerHTML = segHtml;
    $('shareBar').setAttribute('aria-label', res.ranked.length ? ('항목별 비중 막대 — ' + ariaParts.join(', ')) : '항목별 비중 막대 (입력된 금액 없음)');
    $('shareList').innerHTML = listHtml;
    $('shareEmpty').hidden = res.ranked.length > 0;
    $('shareBar').style.display = res.ranked.length ? '' : 'none';

    if (res.total === 0) {
      $('outTip').textContent = '💡 예비비 10%는 사다리차·추가 인건비·자재비처럼 견적 뒤에 붙는 비용에 대비하는 몫이에요. 총 이사비를 넣으면 권장액을 계산해 드려요.';
    } else if (res.filled === 1) {
      $('outTip').textContent = '💡 지금은 ' + res.top.label + ' 하나만 입력돼 있어요. 사다리차·입주청소·중개보수 등 나머지 항목도 넣어야 총비용이 정확해집니다.';
    } else {
      $('outTip').textContent = '💡 예비비 10% ' + MC.fmtWon(res.reserve) + '을 더한 ' + MC.fmtWon(res.grand)
        + '을 총예산으로 잡아 두세요. 가장 큰 항목은 ' + res.top.label + '(' + res.top.pctText + ')입니다.';
    }
    $('outFormula').textContent = '총 이사비 = ' + res.filled + '개 항목 합계 ' + MC.fmtInt(res.total) + '원 · 예비비 = '
      + MC.fmtInt(res.total) + ' × 10% = ' + MC.fmtInt(res.reserve) + '원 · 권장 총예산 = ' + MC.fmtInt(res.grand) + '원';
  }

  function onCostInput() {
    var read = readCostFromDom();
    var errBox = $('costError');
    if (read.errors.length) {
      errBox.textContent = read.errors.join(' ');
      errBox.hidden = false;
    } else {
      errBox.hidden = true;
      errBox.textContent = '';
    }
    state.cost = MC.sanitizeCost(read.cost);
    saveState();
    renderCost(MC.calcCost(state.cost));
    renderSummary();
    paintLadderChips();
    renderSummaryPreview();
  }

  function onPresetChange() {
    state.cost = MC.sanitizeCost({
      type: $('typeSelect').value,
      size: $('sizeSelect').value,
      distance: $('distSelect').value,
      amt: state.cost.amt
    });
    saveState();
    renderEstimate();
    renderCost(MC.calcCost(state.cost));
    renderSummaryPreview();
  }

  function onEstApply() {
    var est = MC.estimateFor($('typeSelect').value, $('sizeSelect').value, $('distSelect').value);
    $('amt_move').value = String(est.amount);
    state.cost = MC.sanitizeCost({
      type: state.cost.type, size: state.cost.size, distance: state.cost.distance,
      amt: (function () { var a = {}; for (var i = 0; i < MC.AMT_KEYS.length; i++) a[MC.AMT_KEYS[i]] = state.cost.amt[MC.AMT_KEYS[i]]; a.move = est.amount; return a; })()
    });
    saveState();
    onCostInput();
    toast('이사비 칸에 ' + MC.fmtWon(est.amount) + ' 참고값을 넣었어요 — 실제 견적으로 바꿔 주세요');
  }

  /* ══════════════════════════════════════════════════════════
     2. 이사·입주 D-Day 체크리스트
     ══════════════════════════════════════════════════════════ */
  function renderChecklist() {
    var tk = todayKey();
    var dd = MC.ddayCalc(state.moveDate, tk);
    var p = MC.listProgress(state.items);

    $('checkPct').textContent = p.pct + '%';
    $('checkCount').textContent = p.done + '/' + p.total;
    $('checkBar').style.width = p.pct + '%';

    var chip = $('ddayChip');
    chip.textContent = dd.set ? dd.label : '날짜 미입력';
    chip.className = 'dday-chip' + (dd.set ? ' is-' + dd.status : '');

    var banner = $('ddayBanner');
    if (!dd.set) {
      banner.className = 'care-banner is-none';
      banner.innerHTML = '<span class="cb-title">📝 이사 날짜를 넣어 보세요</span>'
        + '<span class="cb-list">날짜를 넣으면 D-Day와 지금 챙길 단계(D-30 → D-7 → D-1 → D-DAY → 전입 후)를 알려 드려요.</span>';
    } else {
      var nowBucket = null;
      for (var b = 0; b < p.byPhase.length; b++) if (p.byPhase[b].key === dd.phase) nowBucket = p.byPhase[b];
      var remain = nowBucket ? (nowBucket.total - nowBucket.done) : 0;
      banner.className = 'care-banner ' + (dd.status === 'today' ? 'is-due' : (dd.status === 'past' ? 'is-ok' : 'is-ok'));
      banner.innerHTML = '<span class="cb-title">📅 ' + esc(dd.dateText) + ' · ' + esc(dd.label) + '</span>'
        + '<span class="cb-list">지금은 <b>' + esc(dd.phaseLabel) + '</b> 단계 · 이 단계 남은 항목 ' + remain + '개'
        + (remain === 0 ? ' — 다 했어요!' : '') + '</span>';
    }

    var html = '';
    for (var i = 0; i < MC.PHASES.length; i++) {
      var ph = MC.PHASES[i];
      var bucket = p.byPhase[i];
      var isNow = dd.set && dd.phase === ph.key;
      html += '<section class="chk-phase' + (isNow ? ' is-now' : '') + '" data-phase="' + esc(ph.key) + '" aria-label="' + esc(ph.label) + '">';
      html += '<div class="chk-head">'
        + '<h3 class="chk-title">' + esc(ph.title) + '</h3>'
        + (isNow ? '<span class="chk-now-tag">지금 단계</span>' : '')
        + '<span class="chk-count">' + bucket.done + '/' + bucket.total + '</span>'
        + '</div>';
      html += '<p class="chk-desc">' + esc(ph.desc) + '</p>';
      html += '<div class="chk-bar"><i style="width:' + bucket.pct + '%"></i></div>';
      html += '<ul class="chk-list">';
      var shown = 0;
      for (var j = 0; j < state.items.length; j++) {
        var it = state.items[j];
        if (it.phase !== ph.key) continue;
        shown++;
        html += '<li class="chk-item' + (it.done ? ' is-done' : '') + '" data-id="' + esc(it.id) + '">'
          + '<button type="button" class="chk-btn" role="checkbox" aria-checked="' + (it.done ? 'true' : 'false') + '" data-act="toggle" aria-label="' + esc(it.text) + '">✓</button>'
          + '<span class="chk-text">' + esc(it.text) + (it.custom ? '<span class="chk-custom-tag">직접 추가</span>' : '') + '</span>'
          + (it.custom ? '<button type="button" class="chk-del" data-act="del" aria-label="' + esc(it.text) + ' 삭제">✕</button>' : '')
          + '</li>';
      }
      if (!shown) html += '<li class="chk-empty-item">이 단계에 등록된 항목이 없어요. ＋ 항목 추가로 만들어 보세요.</li>';
      html += '</ul></section>';
    }
    $('checkList').innerHTML = html;
  }

  function onMoveDateChange() {
    var v = $('moveDate').value;
    state.moveDate = MC.isValidKey(v) ? v : null;
    saveState();
    renderChecklist();
    renderSummaryPreview();
  }

  function onToggleItem(id) {
    var r = MC.toggleDone(state.items, id);
    if (!r.ok) return;
    state.items = r.list;
    saveState();
    renderChecklist();
    renderSummary();
    renderSummaryPreview();
  }

  function onDeleteCustom(id) {
    var it = MC.findItem(state.items, id);
    if (!it || !it.custom) return;
    askConfirm('항목 삭제', '“' + it.text + '” 항목을 지울까요?', '삭제').then(function (ok) {
      if (!ok) return;
      var r = MC.removeCustom(state.items, id);
      if (!r.ok) return;
      state.items = r.list;
      saveState();
      renderChecklist();
      renderSummary();
      renderSummaryPreview();
      toast('항목을 지웠어요');
    });
  }

  function onResetChecks() {
    askConfirm('체크 초기화', '완료 표시만 모두 풀어요. 직접 추가한 항목은 그대로 남습니다.', '초기화').then(function (ok) {
      if (!ok) return;
      state.items = MC.resetChecks(state.items);
      saveState();
      renderChecklist();
      renderSummary();
      renderSummaryPreview();
      toast('체크를 초기화했어요');
    });
  }

  function customCountNow() {
    var n = 0;
    for (var i = 0; i < state.items.length; i++) if (state.items[i].custom) n++;
    return n;
  }

  function updateItemCount() {
    var len = $('itemText').value.length;
    $('itemCount').textContent = len + '/' + MC.TEXT_MAX + '자 · 직접 추가 항목 ' + customCountNow() + '/' + MC.MAX_CUSTOM + '개';
  }

  function openItemDialog() {
    if (!itemDialog) return;
    $('itemDialogTitle').textContent = '체크 항목 추가';
    var dd = MC.ddayCalc(state.moveDate, todayKey());
    $('itemPhase').value = dd.set ? dd.phase : 'd30';
    $('itemText').value = '';
    $('itemTextErr').hidden = true;
    $('itemTextErr').textContent = '할 일을 1~60자로 적어 주세요.';
    updateItemCount();
    try { itemDialog.showModal(); } catch (e) { /* ignore */ }
    try { $('itemText').focus(); } catch (e2) { /* ignore */ }
  }

  function closeItemDialog() {
    if (itemDialog) { try { itemDialog.close(); } catch (e) { /* ignore */ } }
  }

  function saveItemForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    var res = MC.addCustom(state.items, $('itemPhase').value, $('itemText').value, newCustomId());
    if (!res.ok) {
      $('itemTextErr').textContent = res.error || MC.ERROR_TEXT.empty;
      $('itemTextErr').hidden = false;
      return;
    }
    state.items = res.list;
    saveState();
    closeItemDialog();
    renderChecklist();
    renderSummary();
    renderSummaryPreview();
    toast('항목을 추가했어요');
  }

  function bindItemDialog() {
    itemDialog = $('itemDialog');
    if (!itemDialog) return;
    $('itemForm').addEventListener('submit', saveItemForm);
    $('itemCancel').addEventListener('click', closeItemDialog);
    $('itemText').addEventListener('input', function () {
      $('itemTextErr').hidden = true;
      updateItemCount();
    });
  }

  /* ══════════════════════════════════════════════════════════
     공유 요약 · 데이터 관리
     ══════════════════════════════════════════════════════════ */
  function currentSummaryText() {
    return MC.summaryText(state, todayKey(), CFG.siteUrl || '');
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
    var bk = MC.toBackup(state);
    var text = JSON.stringify(bk, null, 2);
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'moving-checklist-backup-' + todayKey() + '.json';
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
      var res = MC.parseBackup(String(reader.result || ''));
      input.value = '';
      if (!res.ok) { toast(res.error || '가져오지 못했어요'); return; }
      askConfirm('가져오기', '백업 파일의 비용 입력값·체크리스트·이사 날짜로 지금 내용을 덮어씁니다. 계속할까요?', '가져오기').then(function (ok) {
        if (!ok) return;
        state = res.data;
        saveState();
        setCostDom(state.cost);
        $('moveDate').value = state.moveDate || '';
        renderAll();
        toast('백업을 가져왔어요');
      });
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요'); input.value = ''; };
    reader.readAsText(file);
  }

  function onResetAll() {
    askConfirm('전체 초기화', '비용 입력값·체크리스트·직접 추가한 항목·이사 날짜를 모두 지우고 처음 상태로 되돌립니다. 되돌릴 수 없어요.', '초기화').then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = MC.defaultState();
      saveState();
      setCostDom(state.cost);
      $('moveDate').value = '';
      renderAll();
      toast('모든 기록을 지웠어요');
    });
  }

  /* ══════════════════════════════════════════════════════════
     이벤트 연결
     ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    /* 견적 프리셋 */
    $('typeSelect').addEventListener('change', onPresetChange);
    $('sizeSelect').addEventListener('change', onPresetChange);
    $('distSelect').addEventListener('change', onPresetChange);
    $('estApply').addEventListener('click', onEstApply);

    /* 금액 입력 */
    for (var i = 0; i < MC.AMT_KEYS.length; i++) {
      $('amt_' + MC.AMT_KEYS[i]).addEventListener('input', onCostInput);
    }
    $('ladderChips').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-ladder]');
      if (!b) return;
      $('amt_ladder').value = b.getAttribute('data-ladder') === '0' ? '' : b.getAttribute('data-ladder');
      onCostInput();
    });

    /* 체크리스트 */
    $('moveDate').addEventListener('input', onMoveDateChange);
    $('moveDate').addEventListener('change', onMoveDateChange);
    $('addItemBtn').addEventListener('click', openItemDialog);
    $('resetChecksBtn').addEventListener('click', onResetChecks);
    $('checkList').addEventListener('click', function (e) {
      var b = closest(e.target, 'button[data-act]');
      if (!b) return;
      var li = closest(b, '.chk-item');
      if (!li) return;
      var id = li.getAttribute('data-id');
      var act = b.getAttribute('data-act');
      if (act === 'toggle') onToggleItem(id);
      else if (act === 'del') onDeleteCustom(id);
    });

    /* 데이터 관리 */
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
    renderCost(MC.calcCost(state.cost));
    renderChecklist();
    renderSummary();
    renderSummaryPreview();
  }

  function init() {
    if ($('appVersion') && CFG.version) $('appVersion').textContent = CFG.version;
    if ($('dataDate') && CFG.verifiedAt) {
      $('dataDate').textContent = CFG.verifiedAt;
      $('dataDate').setAttribute('datetime', CFG.verifiedAt);
    }
    buildSelects();
    bindConfirm();
    bindItemDialog();
    bindEvents();
    initTheme();
    setCostDom(state.cost);
    $('moveDate').value = state.moveDate || '';
    renderAll();
    saveState();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
