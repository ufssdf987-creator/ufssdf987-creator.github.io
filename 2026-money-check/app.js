/*!
 * app.js — 2027 달라지는 내 돈 10초 체크 (2026 → 2027 변화)
 * 계산은 calc.js, 수치·출처는 config.js. 이 파일은 화면·저장·공유만 담당합니다.
 */
(function () {
  'use strict';

  /* ── PK-COMMA v1 (2026-12-28): 금액 입력칸 천 단위 콤마 ─────────────
     · HTML: input[data-pk-money="int|dec"] — int는 정수만, dec는 소수점 보존
     · 화면 표시만 콤마(1,234,567) · 상태·계산에는 콤마 없는 숫자만 넘긴다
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

  var C = window.MoneyCheckCalc;
  var D = window.APP_DATA;
  var CFG = window.APP_CONFIG || {};
  if (!C || !D) {
    console.error('config.js / calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'mck.state.v1';
  var THEME_KEY = 'mck.theme';
  var MAX_INCOME = 30000000;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(Math.abs(n || 0))) + '원'; }
  function signed(n) {
    var v = Math.round(n || 0);
    if (v === 0) return '0원';
    return (v > 0 ? '+' : '−') + nf.format(Math.abs(v)) + '원';
  }
  function manwon(v) {
    var n = Math.round(Math.abs(v || 0));
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace('.0', '') + '억원';
    if (n >= 10000) return (n / 10000).toFixed(1).replace('.0', '') + '만원';
    return nf.format(n) + '원';
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  var state = { age: '35', job: 'employee', income: 3500000, housing: 'wolse', kids: 1 };
  var explicit = false;   // 내가 직접 고른 조건인지(첫 방문 예시와 구분)

  /* ── 상태 저장·주소 ─────────────────────────────────────── */
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }
  function loadState() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (raw && typeof raw === 'object') { state = C.normalize(raw); explicit = true; }
    // 공유 링크의 조건이 저장값보다 우선
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { q = null; }
    if (q && (q.get('a') || q.get('j') || q.get('i'))) {
      explicit = true;
      state = C.normalize({
        age: q.get('a') || state.age,
        job: q.get('j') || state.job,
        income: q.get('i') ? parseInt(q.get('i'), 10) * 10000 : state.income,
        housing: q.get('h') || state.housing,
        kids: q.get('k') !== null ? parseInt(q.get('k'), 10) : state.kids
      });
    }
  }
  function syncUrl() {
    try {
      var q = new URLSearchParams();
      q.set('a', state.age);
      q.set('j', state.job);
      q.set('i', Math.round(state.income / 10000));
      q.set('h', state.housing);
      q.set('k', String(state.kids));
      history.replaceState(null, '', location.pathname + '?' + q.toString());
    } catch (e) { /* 무시 */ }
  }
  function shareUrl() {
    try {
      var q = new URLSearchParams();
      q.set('a', state.age);
      q.set('j', state.job);
      q.set('i', Math.round(state.income / 10000));
      q.set('h', state.housing);
      q.set('k', String(state.kids));
      return (CFG.siteUrl || location.origin + location.pathname) + '?' + q.toString();
    } catch (e) { return CFG.siteUrl || location.href; }
  }

  /* ── 선택 칩 ────────────────────────────────────────────── */
  function chip(label, value, pressed, note) {
    return '<button type="button" data-value="' + value + '" class="' + (pressed ? 'is-active' : '') +
      '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' + label +
      (note ? '<small style="display:block;font-size:9.5px;font-weight:600;opacity:.68;margin-top:1px">' + note + '</small>' : '') +
      '</button>';
  }

  function renderChips() {
    $('#chipsAge').innerHTML = C.AGES.map(function (o) {
      return chip(o.label, o.key, state.age === o.key, o.note);
    }).join('');
    $('#chipsJob').innerHTML = C.JOBS.map(function (o) {
      return chip(o.label, o.key, state.job === o.key, o.note);
    }).join('');
    $('#chipsIncome').innerHTML = C.INCOMES.map(function (o) {
      return chip(o.label, o.key, state.income === o.key, '');
    }).join('');
    $('#chipsHousing').innerHTML = C.HOUSES.map(function (o) {
      return chip(o.label, o.key, state.housing === o.key, o.note);
    }).join('');
    $('#chipsKids').innerHTML = C.KIDS.map(function (o) {
      return chip(o.label, o.key, state.kids === parseInt(o.key, 10), '');
    }).join('');
    $('#incomeBadge').textContent = manwon(state.income);
    var inp = $('#inIncome');
    if (inp) inp.value = state.income || '';
  }

  function bindGroups() {
    var map = [
      ['#chipsAge', 'age', function (v) { state.age = v; }],
      ['#chipsJob', 'job', function (v) { state.job = v; }],
      ['#chipsIncome', 'income', function (v) { state.income = clamp(parseInt(v, 10) || 0, 0, MAX_INCOME); }],
      ['#chipsHousing', 'housing', function (v) { state.housing = v; }],
      ['#chipsKids', 'kids', function (v) { state.kids = clamp(parseInt(v, 10) || 0, 0, 5); }]
    ];
    map.forEach(function (m) {
      var host = $(m[0]);
      if (!host) return;
      host.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-value]');
        if (!b) return;
        explicit = true;
        m[2](b.getAttribute('data-value'));
        if (window.gtag) window.gtag('event', 'chip_select', { group: m[1], value: b.getAttribute('data-value'), app: '2026-money-check' });
        renderChips();
        update(true);
      });
    });
  }

  /* ── 결과 렌더 ──────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.qsNet = $('#qsNet');
    el.qsAnnual = $('#qsAnnual');
    el.qsCount = $('#qsCount');
    el.netLabel = $('#netLabel');
    el.netAmount = $('#netAmount');
    el.netSub = $('#netSub');
    el.netBadge = $('#netBadge');
    el.outRows = $('#outRows');
    el.inRows = $('#inRows');
    el.statOut = $('#statOut');
    el.statIn = $('#statIn');
    el.statAnnual = $('#statAnnual');
    el.statMinimum = $('#statMinimum');
    el.insight = $('#insight');
    el.outList = $('#outList');
    el.inList = $('#inList');
    el.applyList = $('#applyList');
    el.noteList = $('#noteList');
    el.unchangedList = $('#unchangedList');
    el.nextList = $('#nextList');
  }

  function bdRow(label, note, value, strong, tone) {
    return '<div class="bd-row' + (strong ? ' total' : '') + '">' +
      '<span class="bd-label">' + label + (note ? '<small>' + note + '</small>' : '') + '</span>' +
      '<span class="bd-value' + (tone ? ' is-' + tone : '') + '">' + value + '</span></div>';
  }

  function changeItem(it, tone) {
    var amount = '';
    if (it.monthly) {
      amount = '<span class="ci-amount ' + (tone === 'out' ? 'is-minus' : 'is-plus') + '">' + signed(it.monthly) + '</span>';
    } else {
      amount = '<span class="ci-amount" style="color:var(--muted)">조건부</span>';
    }
    var src = D.sources[it.source];
    var srcLine = src
      ? '<span class="ci-src">' + src.label + '</span><span>' + src.date + '</span>'
      : '';
    return '<div class="change-item">' +
      '<span class="ci-icon" aria-hidden="true">' + it.emoji + '</span>' +
      '<div class="ci-body"><div class="ci-top"><span class="ci-title">' + it.title + '</span>' + amount + '</div>' +
      '<p class="ci-desc">' + it.desc + '</p>' +
      '<div class="ci-meta">' + (it.basis ? '<span>🗓 ' + it.basis + '</span>' : '') + srcLine + '</div>' +
      '</div></div>';
  }

  function plainItem(it) {
    var src = it.source ? D.sources[it.source] : null;
    var srcDate = src && it.source !== 'assembly' ? '<span>' + src.date + '</span>' : '';
    return '<div class="change-item">' +
      '<span class="ci-icon" aria-hidden="true">' + it.emoji + '</span>' +
      '<div class="ci-body"><div class="ci-top"><span class="ci-title">' + it.title + '</span></div>' +
      '<p class="ci-desc">' + it.desc + '</p>' +
      '<div class="ci-meta">' +
      (it.status ? '<span class="ci-status">' + it.status + '</span>' : '') +
      (src ? '<span class="ci-src">' + src.label + '</span>' + srcDate : '') +
      '</div>' +
      '</div></div>';
  }

  var lastResult = null;

  function render(r) {
    lastResult = r;
    var net = r.netMonthly;

    el.qsNet.textContent = signed(net);
    el.qsNet.className = net < 0 ? 'is-minus' : '';
    el.qsAnnual.textContent = signed(r.netAnnual);
    el.qsAnnual.className = r.netAnnual < 0 ? 'is-minus' : '';
    el.qsCount.textContent = (r.out.length + r.in.length + r.apply.length + r.notes.length) + '개';

    el.netLabel.textContent = '2027년 내 통장의 월 변화';
    el.netAmount.textContent = signed(net).replace('원', '');
    el.netAmount.className = net < 0 ? 'is-minus' : '';
    el.netSub.textContent = '보험료 ' + signed(r.outTotal) + ' · 세금 ' + signed(r.inTotal) + ' · 연 ' + signed(r.netAnnual);
    if (!explicit) {
      el.netBadge.textContent = '예시 조건';
      el.netBadge.removeAttribute('data-tier');
      el.netSub.textContent = '아래 5개를 내 조건으로 바꾸면 바로 다시 계산됩니다.';
    } else if (net < 0) {
      el.netBadge.textContent = '월 마이너스';
      el.netBadge.setAttribute('data-tier', '3');
    } else if (net > 0) {
      el.netBadge.textContent = '월 플러스';
      el.netBadge.setAttribute('data-tier', '1');
    } else {
      el.netBadge.textContent = '변화 없음';
      el.netBadge.removeAttribute('data-tier');
    }

    el.outRows.innerHTML = r.out.map(function (it) {
      return bdRow(it.title, it.basis, signed(it.monthly), false, 'minus');
    }).join('') + bdRow('보험료 합계', '', signed(r.outTotal), true, 'minus');

    var inRows = r.in.map(function (it) {
      return bdRow(it.title, it.basis, signed(it.monthly), false, 'plus');
    }).join('');
    if (!r.in.length) {
      inRows = '<div class="bd-row is-dim"><span class="bd-label">월세 세액공제<small>주거형태 ‘월세’ 선택 시</small></span><span class="bd-value">0원</span></div>';
    }
    el.inRows.innerHTML = inRows + bdRow('세금 감소 합계', '', signed(r.inTotal), true, 'plus');

    el.statOut.textContent = signed(r.outTotal);
    el.statIn.textContent = signed(r.inTotal);
    el.statAnnual.textContent = signed(r.netAnnual);
    el.statMinimum.textContent = won(D.minimumWage.monthly);

    if (net < 0) {
      el.insight.textContent = '2027년엔 보험료가 월 ' + won(r.outTotal) + ' 더 빠져나갑니다. ' +
        (r.inTotal > 0 ? '대신 월세 세액공제 한도 확대로 연 ' + won(r.inTotal * 12) + '을 연말정산에서 돌려받습니다(월 평균 ' + won(r.inTotal) + ').' : '월세로 산다면 월세 세액공제 한도가 연 1,400만원으로 늘어납니다.');
      el.insight.className = 'insight is-warn';
    } else if (net > 0) {
      el.insight.textContent = '보험료 증가분보다 세금 감소분이 커서 월 ' + won(net) + '이 남습니다(월세 세액공제는 연말정산 환급분을 12로 나눈 월 평균).';
      el.insight.className = 'insight is-ok';
    } else {
      el.insight.textContent = '보험료 변화와 세금 감소분이 같습니다. 조건을 바꾸면 달라집니다.';
      el.insight.className = 'insight is-ok';
    }

    el.outList.innerHTML = r.out.map(function (it) { return changeItem(it, 'out'); }).join('');
    el.inList.innerHTML = r.in.length
      ? r.in.map(function (it) { return changeItem(it, 'in'); }).join('')
      : '<p class="change-empty">선택한 조건에 해당하는 세금 감소 항목이 없습니다. 월세로 산다면 주거형태를 ‘월세’로 골라 보세요.</p>';
    el.applyList.innerHTML = r.apply.length
      ? r.apply.map(function (it) { return changeItem(it, 'in'); }).join('')
      : '<p class="change-empty">지금 조건에 해당하는 신청형 혜택이 없습니다. 청년(만 19~34세)·65세 이상이면 받을 수 있는 지원이 있습니다.</p>';
    el.noteList.innerHTML = r.notes.length
      ? r.notes.map(plainItem).join('')
      : '<p class="change-empty">선택한 조건에서 한도가 달라진 항목은 없습니다.</p>';
    el.unchangedList.innerHTML = r.unchanged.map(plainItem).join('');
    el.nextList.innerHTML = r.next.map(plainItem).join('');
  }

  var saveTimer = null;
  function update(shouldSave) {
    var r = C.compute(state);
    render(r);
    if (shouldSave) {
      saveState();
      syncUrl();
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 300);
  }

  /* ── 결과 문구·공유 ─────────────────────────────────────── */
  function summaryText() {
    var r = lastResult || C.compute(state);
    var lines = [];
    lines.push('2027년 내 돈 10초 체크');
    lines.push(r.labels.age + ' · ' + r.labels.job + ' · 월 ' + manwon(r.input.income) + ' · ' + r.labels.housing + ' · ' + r.labels.kids);
    lines.push('→ 월 ' + signed(r.netMonthly) + ' (연 ' + signed(r.netAnnual) + ')');
    r.out.forEach(function (it) { lines.push('· ' + it.title + ' ' + signed(it.monthly)); });
    r.in.forEach(function (it) { lines.push('· ' + it.title + ' ' + signed(it.monthly)); });
    if (r.apply.length) lines.push('+ 신청하면: ' + r.apply.map(function (it) { return it.title; }).join(' / '));
    lines.push(shareUrl());
    lines.push((CFG.share && CFG.share.hashtag) || '');
    return lines.filter(Boolean).join('\n');
  }

  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-show'); }, 2400);
  }

  function copyText(text) {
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
        toast('결과를 복사했어요. 카톡에 붙여넣기 하세요.');
      } catch (e) {
        toast('복사가 안 되면 결과를 길게 눌러 복사하세요.');
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('결과를 복사했어요. 카톡에 붙여넣기 하세요.');
      }, legacy);
      return;
    }
    legacy();
  }

  /* ── 결과 카드(Canvas → PNG) ───────────────────────────── */
  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawCard(r) {
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext('2d');
    var FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    function f(weight, size) { ctx.font = weight + ' ' + size + 'px ' + FONT; }

    // 배경
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#062a26');
    g.addColorStop(0.55, '#0a3d36');
    g.addColorStop(1, '#0b1f2a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#5eead4';
    ctx.beginPath(); ctx.arc(950, 110, 200, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(50, 1290, 170, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    var pad = 76;
    ctx.textBaseline = 'alphabetic';

    // 상단 라벨·조건
    f('700', 30);
    ctx.fillStyle = '#5eead4';
    ctx.fillText('2027 달라지는 내 돈 10초 체크', pad, 100);
    f('600', 27);
    ctx.fillStyle = 'rgba(255,255,255,.80)';
    ctx.fillText(r.labels.age + ' · ' + r.labels.job + ' · 월 ' + manwon(r.input.income), pad, 148);
    ctx.fillText(r.labels.housing + ' · ' + r.labels.kids, pad, 184);

    // 큰 금액 박스
    var boxY = 224, boxH = 310;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(94,234,212,.38)';
    ctx.lineWidth = 2;
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.stroke();

    f('700', 27);
    ctx.fillStyle = 'rgba(255,255,255,.70)';
    ctx.fillText('2027년 내 통장의 월 변화', pad + 40, boxY + 60);

    var net = r.netMonthly;
    ctx.fillStyle = net < 0 ? '#ff9f9f' : (net > 0 ? '#7ef2c8' : '#ffffff');
    var big = (net > 0 ? '+' : net < 0 ? '−' : '') + nf.format(Math.abs(Math.round(net))) + '원';
    f('800', 112);
    if (ctx.measureText(big).width > W - pad * 2 - 80) f('800', 86);
    ctx.fillText(big, pad + 40, boxY + 176);

    f('600', 26);
    ctx.fillStyle = 'rgba(255,255,255,.64)';
    ctx.fillText('연 환산 ' + signed(r.netAnnual) + ' · 2027년 시행 기준', pad + 40, boxY + 226);
    f('700', 23);
    ctx.fillStyle = net < 0 ? '#ffd0d0' : '#c9fbe8';
    ctx.fillText(net < 0 ? '보험료가 오르고, 월세 세액공제는 연말정산에서 돌려받습니다' : (net > 0 ? '세금 감소분이 보험료 인상분보다 큽니다' : '보험료 변화와 세금 감소분이 같습니다'), pad + 40, boxY + 268);

    // 항목
    var y = boxY + boxH + 54;
    f('700', 23);
    ctx.fillStyle = 'rgba(255,255,255,.52)';
    ctx.fillText('내 조건에서 달라진 항목', pad, y);

    var rows = [];
    r.out.forEach(function (it) { rows.push({ label: it.title, value: signed(it.monthly), minus: true }); });
    r.in.forEach(function (it) { rows.push({ label: it.title, value: signed(it.monthly), minus: false }); });
    if (!rows.length) rows.push({ label: '보험료·세금 변화 없음', value: '0원', minus: false });
    rows = rows.slice(0, 4);
    rows.forEach(function (row) {
      y += 62;
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      roundRect(ctx, pad, y - 38, W - pad * 2, 54, 15);
      ctx.fill();
      f('600', 25);
      ctx.fillStyle = 'rgba(255,255,255,.90)';
      var label = row.label;
      while (ctx.measureText(label).width > W - pad * 2 - 250 && label.length > 6) label = label.slice(0, -2);
      if (label !== row.label) label += '…';
      ctx.fillText(label, pad + 22, y);
      f('800', 26);
      ctx.fillStyle = row.minus ? '#ffb3b3' : '#8ff0cf';
      var vw = ctx.measureText(row.value).width;
      ctx.fillText(row.value, W - pad - 22 - vw, y);
    });

    // 합계 줄
    y += 52;
    f('700', 22);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.fillText('보험료 ' + signed(r.outTotal) + '   ·   세금 ' + signed(r.inTotal) + '   ·   연 ' + signed(r.netAnnual), pad + 4, y);

    // 챙길 것
    var picks = r.apply.map(function (it) { return it.title; });
    if (!picks.length) picks = r.notes.map(function (it) { return it.title; });
    picks = picks.slice(0, 2);
    y += 58;
    if (picks.length) {
      f('700', 23);
      ctx.fillStyle = 'rgba(94,234,212,.92)';
      ctx.fillText('신청하면 더 받는 돈', pad, y);
      picks.forEach(function (t, i) {
        y += 44;
        ctx.fillStyle = 'rgba(94,234,212,.85)';
        ctx.beginPath(); ctx.arc(pad + 8, y - 8, 5, 0, Math.PI * 2); ctx.fill();
        f('600', 23);
        ctx.fillStyle = 'rgba(255,255,255,.80)';
        var line = t;
        while (ctx.measureText(line).width > W - pad * 2 - 40 && line.length > 8) line = line.slice(0, -2);
        if (line !== t) line += '…';
        ctx.fillText(line, pad + 26, y);
      });
    }

    // 2027 기준선 (빈 공간 채우기 + 정보)
    var facts = [
      ['최저임금', '시급 10,700원'],
      ['국민연금', '9.5% → 10%'],
      ['장기요양', '13.14% → 13.90%'],
      ['고용보험', '1.8% → 2.0%']
    ];
    var fy = Math.max(y + 84, H - 336);
    f('700', 21);
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    ctx.fillText('2027년 기준선', pad, fy);
    facts.forEach(function (it, i) {
      var col = i % 2, row = Math.floor(i / 2);
      var fx = pad + col * ((W - pad * 2) / 2);
      var yy = fy + 46 + row * 74;
      f('600', 21);
      ctx.fillStyle = 'rgba(255,255,255,.50)';
      ctx.fillText(it[0], fx, yy);
      f('800', 25);
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.fillText(it[1], fx, yy + 30);
    });

    // 푸터
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(pad, H - 168, W - pad * 2, 2);
    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.74)';
    ctx.fillText('ufssdf987-creator.github.io/2026-money-check', pad, H - 108);
    f('600', 20);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.fillText('2027.1.1 기준 · 고용노동부·보건복지부·국세청·금융위원회·국토교통부', pad, H - 68);
    ctx.fillText('참고용 추정치입니다 · 이안이아빠 생활 계산기', pad, H - 36);

    return cv;
  }

  function cardFileName() {
    var d = new Date();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return '2027-내돈체크-' + mm + dd + '.png';
  }

  function saveCard() {
    var r = lastResult || C.compute(state);
    var cv;
    try { cv = drawCard(r); } catch (e) { toast('카드를 만들지 못했어요. 화면을 캡처해 주세요.'); return; }
    if (window.gtag) window.gtag('event', 'card_download', { app: '2026-money-check' });
    cv.toBlob(function (blob) {
      if (!blob) { toast('저장이 안 되면 화면을 길게 눌러 캡처해 주세요.'); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = cardFileName();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('결과 카드를 저장했어요. 단톡방에 올려 보세요!');
    }, 'image/png');
    return cv;
  }

  function shareResult() {
    if (window.gtag) window.gtag('event', 'share_click', { app: '2026-money-check' });
    var text = summaryText();
    if (navigator.share) {
      navigator.share({ title: '2027 달라지는 내 돈 10초 체크', text: text }).catch(function () { /* 취소 */ });
      return;
    }
    copyText(text);
  }

  function initActions() {
    var save = $('#saveCard');
    if (save) save.addEventListener('click', function () { saveCard(); });
    var copy = $('#copyResult');
    if (copy) copy.addEventListener('click', function () { copyText(summaryText()); });
    var share = $('#shareResult');
    if (share) share.addEventListener('click', shareResult);

    var reset = $('#resetStored');
    if (reset) reset.addEventListener('click', function () {
      if (!window.confirm('이 기기에 저장된 조건을 지우고 처음 상태로 돌아갈까요?')) return;
      try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(THEME_KEY); } catch (e) { /* 무시 */ }
      location.href = location.pathname;
    });

    var ex = $('#fillExample');
    if (ex) ex.addEventListener('click', function () {
      explicit = true;
      state = { age: '35', job: 'employee', income: 3500000, housing: 'wolse', kids: 1 };
      renderChips();
      update(true);
      toast('예시 조건을 넣었어요. 내 조건으로 바꿔 보세요.');
    });

    var manual = $('#inIncome');
    if (manual) {
      manual.addEventListener('input', function () {
        var v = parseInt(pkRawNum(manual.value), 10);
        if (!isFinite(v)) return;
        explicit = true;
        state.income = clamp(v, 0, MAX_INCOME);
        $('#incomeBadge').textContent = manwon(state.income);
        $$('#chipsIncome button').forEach(function (b) {
          var on = parseInt(b.getAttribute('data-value'), 10) === state.income;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        update(true);
      });
    }
  }

  /* ── 테마·광고·제휴·설치·SW ─────────────────────────────── */
  function initTheme() {
    var btn = $('#themeBtn');
    var icon = $('#themeIcon');
    function paint() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (icon) icon.textContent = dark ? '☀️' : '🌙';
    }
    paint();
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 무시 */ }
      paint();
    });
  }

  function initAds() {
    var conf = (CFG.adsense || {});
    if (!conf.client) return;
    $$('.ad-slot').forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = conf.slots && conf.slots[key];
      if (!id) { if (conf.showPlaceholders) slot.hidden = false; return; }
      slot.hidden = false;
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', conf.client);
      ins.setAttribute('data-ad-slot', id);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      slot.appendChild(ins);
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 무시 */ }
    });
  }

  function initPromo() {
    var conf = CFG.coupang || {};
    var items = (conf.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) return;
    var sec = $('#promoSection');
    var list = $('#promoList');
    var head = $('#promoHeading');
    var sub = $('#promoSub');
    var disc = $('#promoDisclosure');
    var foot = $('#footerDisclosure');
    if (head && conf.heading) head.textContent = conf.heading;
    if (sub && conf.subheading) sub.textContent = conf.subheading;
    if (disc && conf.disclosure) disc.textContent = conf.disclosure;
    if (foot && conf.disclosure) { foot.textContent = conf.disclosure; foot.hidden = false; }
    list.innerHTML = items.map(function (it) {
      return '<a class="promo-item" href="' + it.url + '" target="_blank" rel="sponsored noopener noreferrer">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🛍️') + '</span>' +
        '<span class="promo-body"><span class="promo-name">' + it.name + '</span><span class="promo-meta">' + (it.tag || '') + '</span></span>' +
        '<span class="promo-cta">' + (it.cta || '보기') + '</span></a>';
    }).join('');
    list.addEventListener('click', function () {
      if (window.gtag) window.gtag('event', 'coupang_click', { app: '2026-money-check' });
    });
    sec.hidden = false;
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (!btn) return;
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return;
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    btn.addEventListener('click', function () {
      if (!deferred) { toast('브라우저 메뉴에서 "홈 화면에 추가"를 눌러 주세요.'); return; }
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; btn.hidden = true; });
    });
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js?v=' + (CFG.version || '1.0.0')).catch(function () { /* 무시 */ });
      });
    }
  }

  function boot() {
    cacheEls();
    loadState();
    renderChips();
    bindGroups();
    initActions();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initServiceWorker();
    update(true);
    var ver = $('#appVersion');
    if (ver) ver.textContent = CFG.version || '1.0.0';
    var d = $('#dataDate');
    if (d && D.baseDate) d.textContent = D.baseDate;
    if (window.gtag) window.gtag('event', 'result_view', { app: '2026-money-check' });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
