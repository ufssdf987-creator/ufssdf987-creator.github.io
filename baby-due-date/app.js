/*!
 * app.js — 2026 임신 주수·출산 예정일·출산 혜택 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 * 입력값은 이 기기의 localStorage 에만 저장합니다(서버 전송 없음).
 */
(function () {
  'use strict';

  var C = window.BabyDueCalc;
  var CFG = window.APP_CONFIG || {};
  if (!C) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'bdd.state.v1';
  var THEME_KEY = 'bdd.theme';
  var TABS = ['due', 'money', 'plan'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function short(n) { return C.wonShort(n); }
  function man(n) { return C.manNum(n); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* ── 기본 날짜(오늘 기준 11주) ────────────────────────────── */
  function defaults() {
    var today = C.todayISO();
    var lmp = C.addDays(today, -77);          // 11주 0일
    var edd = C.addDays(lmp, 280);
    var conception = C.addDays(lmp, 14);
    return { today: today, lmp: lmp, edd: edd, conception: conception };
  }

  var D = defaults();

  var state = {
    tab: 'due',
    mode: 'lmp',
    lmp: D.lmp,
    conception: D.conception,
    edd: D.edd,
    cycle: 28,
    rank: 'first',
    region: 'chungnam',
    declining: 'none',
    multiple: false,
    weakArea: false,
    plan: '2026',
    preferRegion: false,
    homeCare: true,
    checks: {},
    example: true
  };

  var last = { pregnancy: null, benefits: null };

  /* ── 저장·복원 ───────────────────────────────────────────── */
  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.mode === 'lmp' || raw.mode === 'conception' || raw.mode === 'edd') state.mode = raw.mode;
    ['lmp', 'conception', 'edd'].forEach(function (key) {
      if (C.parseDate(raw[key]) !== null) state[key] = raw[key];
    });
    var cy = parseInt(raw.cycle, 10);
    if (isFinite(cy)) state.cycle = clamp(cy, C.RULES.cycle.min, C.RULES.cycle.max);
    if (raw.rank && C.RANKS[raw.rank]) state.rank = raw.rank;
    if (raw.region && C.provinceOf(raw.region)) state.region = C.provinceOf(raw.region).key;
    if (raw.declining && C.DECLINING[raw.declining]) state.declining = raw.declining;
    state.multiple = !!raw.multiple;
    state.weakArea = !!raw.weakArea;
    state.plan = raw.plan === '2027' ? '2027' : '2026';
    state.preferRegion = !!raw.preferRegion;
    state.homeCare = raw.homeCare !== false;
    if (raw.checks && typeof raw.checks === 'object') {
      Object.keys(raw.checks).forEach(function (key) {
        if (raw.checks[key]) state.checks[key] = true;
      });
    }
    if (TABS.indexOf(raw.tab) >= 0) state.tab = raw.tab;
    state.example = raw.example !== false && !(raw.lmp && raw.lmp !== D.lmp);
  }

  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  /* ── 엘리먼트 ────────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabDue = $('#tabDue');
    el.tabMoney = $('#tabMoney');
    el.tabPlan = $('#tabPlan');
    el.panelDue = $('#panelDue');
    el.panelMoney = $('#panelMoney');
    el.panelPlan = $('#panelPlan');

    /* 탭 1 */
    el.modeGroup = $('#modeGroup');
    el.dateInput = $('#dateInput');
    el.dateLabel = $('#dateLabel');
    el.dateHelp = $('#dateHelp');
    el.exampleHint = $('#exampleHint');
    el.eddBadge = $('#eddBadge');
    el.cycleField = $('#cycleField');
    el.cycleInput = $('#cycleInput');
    el.cycleBadge = $('#cycleBadge');
    el.rankGroup = $('#rankGroup');
    el.regionSelect = $('#regionSelect');
    el.decliningSelect = $('#decliningSelect');
    el.multiple = $('#multiple');
    el.weakArea = $('#weakArea');
    el.planGroup = $('#planGroup');
    el.preferRegion = $('#preferRegion');
    el.homeCare = $('#homeCare');
    el.plan2027Opts = $('#plan2027Opts');
    el.moneyLabel = $('#moneyLabel');

    el.dueResult = $('#dueResult');
    el.gaNow = $('#gaNow');
    el.dueSub = $('#dueSub');
    el.dueBadge = $('#dueBadge');
    el.dueRows = $('#dueRows');
    el.statDday = $('#statDday');
    el.statDays = $('#statDays');
    el.statTrimester = $('#statTrimester');
    el.statTotal = $('#statTotal');
    el.dueBar = $('#dueBar');
    el.dueBarText = $('#dueBarText');
    el.dueInsight = $('#dueInsight');
    el.leaveNote = $('#leaveNote');
    el.timelineBody = $('#timelineBody');
    el.shareDue = $('#shareDue');
    el.toMoney = $('#toMoney');

    /* 탭 2 */
    el.moneyTotal = $('#moneyTotal');
    el.moneySub = $('#moneySub');
    el.moneyBadge = $('#moneyBadge');
    el.moneyRows = $('#moneyRows');
    el.statTo24 = $('#statTo24');
    el.statFirstYear = $('#statFirstYear');
    el.statSecondYear = $('#statSecondYear');
    el.statAfterTwo = $('#statAfterTwo');
    el.moneyInsight = $('#moneyInsight');
    el.monthlyBody = $('#monthlyBody');
    el.moneyTable = $('#moneyTable tbody');
    el.shareMoney = $('#shareMoney');
    el.toDue = $('#toDue');

    /* 탭 3 */
    el.planRows = $('#planRows');
    el.ckList = $('#ckList');
    el.ckBar = $('#ckBar');
    el.ckCount = $('#ckCount');
    el.ckReset = $('#ckReset');

    /* 공통 */
    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.miniSummary = $('#miniSummary');
    el.miniGa = $('#miniGa');
    el.miniBadge = $('#miniBadge');
    el.miniLabel = $('#miniLabel');
    el.toast = $('#toast');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
  }

  /* ── 입력 ↔ 상태 ─────────────────────────────────────────── */
  var LABELS = {
    lmp: {
      label: '마지막 생리 시작일',
      help: '생리 시작일을 모르면 병원 초음파에 적힌 출산예정일을 ‘초음파 예정일’로 넣으세요. 기준 날짜를 바꾸면 아래 결과와 검사 일정이 함께 바뀝니다.'
    },
    conception: {
      label: '수정일(배란일)',
      help: '배란일이나 수정일을 아는 경우(예: 시험관·인공수정)에 씁니다. 수정일 + 266일(38주)이 출산예정일입니다.'
    },
    edd: {
      label: '출산예정일(초음파)',
      help: '병원에서 초음파로 정한 출산예정일을 넣으세요. 병원 기록과 가장 가까운 주수가 나옵니다.'
    }
  };

  function syncInputs() {
    $$('#modeGroup button').forEach(function (b) {
      var on = b.getAttribute('data-value') === state.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#rankGroup button').forEach(function (b) {
      var on = b.getAttribute('data-value') === state.rank;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#planGroup button').forEach(function (b) {
      var on = b.getAttribute('data-value') === state.plan;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (el.plan2027Opts) el.plan2027Opts.hidden = state.plan !== '2027';
    if (el.preferRegion) el.preferRegion.checked = !!state.preferRegion;
    if (el.homeCare) el.homeCare.checked = state.homeCare !== false;

    var info = LABELS[state.mode] || LABELS.lmp;
    if (el.dateLabel) el.dateLabel.textContent = info.label;
    if (el.dateHelp) el.dateHelp.textContent = info.help;

    if (el.exampleHint) el.exampleHint.hidden = !state.example;

    var anchor = state[state.mode];
    if (el.dateInput) {
      if (document.activeElement !== el.dateInput) el.dateInput.value = anchor;
      el.dateInput.setAttribute('aria-label', info.label);
    }
    if (el.cycleField) el.cycleField.hidden = state.mode !== 'lmp';
    if (el.cycleInput && document.activeElement !== el.cycleInput) el.cycleInput.value = String(state.cycle);
    if (el.cycleBadge) el.cycleBadge.textContent = state.cycle + '일';
    $$('[data-cycle]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-cycle')) === state.cycle);
    });
    $$('[data-shift]').forEach(function (b) {
      b.parentNode.hidden = state.mode === 'edd';
    });
    if (el.regionSelect) el.regionSelect.value = state.region;
    if (el.decliningSelect) el.decliningSelect.value = state.declining;
    if (el.multiple) el.multiple.checked = state.multiple;
    if (el.weakArea) el.weakArea.checked = state.weakArea;

    var dates = C.computeDates(state);
    if (el.eddBadge) el.eddBadge.textContent = dates.ok ? '예정일 ' + C.formatDateShort(dates.edd) : '날짜 확인';
  }

  /* ── 렌더: 탭 1 ──────────────────────────────────────────── */
  var STATUS_TEXT = { past: '지남', now: '지금', upcoming: '예정' };

  function compactRange(a, b) {
    var pa = C.formatDateShort(a);
    var pb = C.formatDateShort(b);
    var sa = pa.slice(5).replace('.', '.');
    var sb = pb.slice(5).replace('.', '.');
    if (pa.slice(0, 4) === pb.slice(0, 4)) return sa + '~' + sb;
    return sa + '~' + pb;
  }

  function renderDue(p) {
    var b = last.benefits;

    if (!p.ok) {
      el.gaNow.textContent = '날짜 확인';
      el.dueSub.textContent = '기준 날짜를 넣으면 주수와 검사 일정이 계산됩니다.';
      el.dueBadge.textContent = '입력 필요';
      el.dueBadge.setAttribute('data-tier', '2');
      el.dueRows.innerHTML = '';
      el.statDday.textContent = '—';
      el.statDays.textContent = '—';
      el.statTrimester.textContent = '—';
      el.timelineBody.innerHTML = '<tr><td colspan="3">날짜를 넣어 주세요.</td></tr>';
      el.dueBar.style.width = '0%';
      el.dueBarText.textContent = '날짜를 기다리는 중';
      el.dueInsight.textContent = '';
      return;
    }

    el.gaNow.textContent = p.gaText;
    el.dueSub.textContent = '출산예정일 ' + p.eddText + ' · ' +
      (p.dday >= 0 ? 'D-' + p.dday : 'D+' + Math.abs(p.dday));
    el.dueBadge.textContent = p.trimesterLabel;
    el.dueBadge.setAttribute('data-tier', p.trimester === 'third' ? '3' : (p.trimester === 'second' ? '2' : '1'));

    el.statDday.textContent = p.dday >= 0 ? 'D-' + p.dday : 'D+' + Math.abs(p.dday);
    el.statDays.textContent = p.gaDays + '일';
    el.statTrimester.textContent = p.trimesterLabel + ' ' + p.trimesterRange;
    el.statTotal.textContent = short(b.total);

    el.dueBar.style.width = (p.progress * 100).toFixed(1) + '%';
    el.dueBarText.textContent = '40주 중 ' + p.gaText + ' · ' + C.percent(p.progress, 1);

    var rows = [];
    rows.push(bd('오늘', C.formatDateShort(p.today) + ' (' + C.weekdayLabel(p.today) + ')', p.weeks + '주 ' + p.days + '일째'));
    rows.push(bd('생리 시작일', C.formatDateShort(p.lmp), '주기 ' + p.cycle + '일'));
    rows.push(bd('출산예정일', C.formatDateShort(p.edd) + ' (' + C.weekdayLabel(p.edd) + ')', p.dday >= 0 ? 'D-' + p.dday : 'D+' + Math.abs(p.dday)));
    rows.push(bd('수정일(추정)', C.formatDateShort(p.conception), '예정일 − 266일'));
    rows.push(bd('분기', p.trimesterLabel, p.trimesterRange));
    el.dueRows.innerHTML = rows.join('');

    /* 안내 문구 */
    var ins = [];
    if (p.beforeStart) {
      ins = ['기준 날짜가 오늘보다 뒤예요. 날짜를 다시 확인해 주세요.', 'is-warn'];
    } else if (p.isOverdue) {
      ins = ['출산예정일이 ' + Math.abs(p.dday) + '일 지났습니다. 37~42주는 만삭이지만, 진료 지시에 따라 분만 시점을 정하니 병원 안내를 따르세요.', 'is-warn'];
    } else if (p.weeks < 6) {
      ins = ['아직 6주 전이에요. 이 시기에는 초음파로 확인이 어려울 수 있어 보통 6~8주에 첫 진료를 봅니다.', ''];
    } else if (p.nextTest) {
      ins = ['지금은 ' + p.gaText + ' ' + p.trimesterLabel + '입니다. ' + p.nextTest.name +
        ' 시기(' + p.nextTest.window + ')에 해당해요. 병원 예약을 확인하세요.', 'is-ok'];
    } else {
      ins = ['모든 주요 산전검사 시기가 지났습니다. 36주 이후에는 주 1회 진찰과 태동검사를 받습니다.', ''];
    }
    if (!p.beforeStart && p.isFullTerm && !p.isOverdue) {
      ins = ['임신 37주~42주는 만삭입니다. 태동이 줄거나 양수가 새면 바로 병원에 연락하세요.', 'is-ok'];
    }
    el.dueInsight.textContent = ins[0];
    el.dueInsight.className = 'insight' + (ins[1] ? ' ' + ins[1] : '');

    el.leaveNote.textContent = '출산전후휴가는 출산 후 45일을 확보해야 해서 ' +
      C.formatDate(p.leaveStart) + '부터 쓸 수 있습니다. 배우자 출산휴가는 20일이고 출산일부터 120일 안에 씁니다.';

    el.timelineBody.innerHTML = p.milestones.map(function (m) {
      return '<tr class="' + (m.status === 'now' ? 'is-now' : '') + '">' +
        '<td>' + m.name +
        '<span class="tl-status" data-state="' + m.status + '">' + STATUS_TEXT[m.status] + '</span></td>' +
        '<td>' + m.window + '</td>' +
        '<td>' + compactRange(m.start, m.end) + '</td>' +
        '</tr>';
    }).join('');

    renderMini(p);
    renderPlan(p);
  }

  function bd(label, value, note) {
    return '<div class="bd-row">' +
      '<span class="bd-label">' + label + (note ? '<small>' + note + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span>' +
      '</div>';
  }

  /* ── 렌더: 탭 2 ──────────────────────────────────────────── */
  function renderMoney(b) {
    if (b.plan === '2027') return renderMoney2027(b);
    el.moneyTotal.textContent = short(b.total);
    el.moneySub.textContent = b.rankLabel + ' · ' + b.regionName + ' · ' +
      (b.multiple ? '쌍둥이' : '단태아') + ' · ' + (b.declining === 'none' ? '인구감소지역 해당 없음' : b.decliningLabel);
    el.moneyBadge.textContent = '2026 기준';
    if (el.moneyLabel) el.moneyLabel.textContent = '출산 전부터 만 9세까지 받는 돈';

    el.moneyRows.innerHTML = [
      bd('국민행복카드', short(b.happyCard), b.multiple ? '다태아 ' + man(b.happyCardBase / 10000) + '만' + (b.happyCardArea ? ' + 취약지 20만' : '') : (b.weakArea ? '단태아 100만 + 취약지 20만' : '임신·출산 진료비 100만')),
      bd('첫만남이용권', short(b.firstMeeting), b.multiple ? '아이 2명 · 출생 1회' : b.rankLabel + ' · 출생 1회'),
      bd('부모급여', short(b.parentBenefit), (b.multiple ? '아이 2명 · ' : '') + '0세 월 100만·1세 월 50만 × 24개월'),
      bd('아동수당', short(b.childAllowance), (b.multiple ? '아이 2명 · ' : '') + man(b.childMonthly) + '만 × 108개월')
    ].join('');

    el.statTo24.textContent = short(b.to24);
    el.statFirstYear.textContent = C.wonShort(b.firstYearMonthly);
    el.statSecondYear.textContent = C.wonShort(b.secondYearMonthly);
    el.statAfterTwo.textContent = C.wonShort(b.afterTwoMonthly);

    var gap = b.childMonthly >= 120000
      ? '같은 조건에서 수도권(월 10만원)보다 아동수당을 ' + short((b.childMonthly - 100000) * 108 * b.children) + ' 더 받습니다.'
      : (b.childMonthly === 105000
        ? '비수도권 가산으로 아동수당을 수도권보다 ' + short(5000 * 108 * b.children) + ' 더 받습니다.'
        : '수도권 기준 아동수당입니다. 비수도권·인구감소지역이면 더 받습니다.');
    el.moneyInsight.textContent = '만 2세까지 ' + short(b.to24) + ', 만 9세까지 ' + short(b.total) + '. ' + gap;
    el.moneyInsight.className = 'insight is-ok';

    var rows = [];
    rows.push(monthRow('0~11개월', b.firstYearMonthly, '부모급여 100만 + 아동수당 ' + man(b.childMonthly) + '만', b.firstYearMonthly * 12, b.multiple));
    rows.push(monthRow('12~23개월', b.secondYearMonthly, '부모급여 50만 + 아동수당 ' + man(b.childMonthly) + '만', b.secondYearMonthly * 12, b.multiple));
    rows.push(monthRow('24~107개월', b.afterTwoMonthly, '아동수당 ' + man(b.childMonthly) + '만', b.afterTwoMonthly * 84, b.multiple));
    el.monthlyBody.innerHTML = rows.join('');

    var t = [];
    t.push(row3('국민행복카드', b.happyCard, (b.multiple ? '다태아 기본 140만 → 태아 1명당 100만' : '단태아 100만') + (b.weakArea ? ' + 분만취약지 20만' : '')));
    t.push(row3('첫만남이용권', b.firstMeeting, b.multiple
      ? (b.rank === 'first' ? '첫째 200만 + 둘째 300만' : '300만 × 2명')
      : (b.rank === 'first' ? '첫째 200만' : '둘째 이상 300만')));
    t.push(row3('부모급여', b.parentBenefit, '1,800만 × ' + b.children + '명 = 0세 12개월 + 1세 12개월'));
    t.push(row3('아동수당', b.childAllowance, won(b.childMonthly) + ' × 108개월 × ' + b.children + '명'));
    t.push(row3('합계', b.total, '만 9세까지 · 지자체 출산축하금 제외', 'final'));
    el.moneyTable.innerHTML = t.join('');
  }

  function renderMoney2027(b) {
    el.moneyTotal.textContent = short(b.total);
    el.moneySub.textContent = b.rankLabel + ' · ' + b.regionName + ' · ' +
      (b.multiple ? '쌍둥이' : '단태아') + ' · ' + (b.preferRegion ? '우대지역' : '기본지역') + ' · ' + (b.homeCare ? '0~1세 가정양육' : '어린이집 이용');
    el.moneyBadge.textContent = '2027 개편 기준';
    if (el.moneyLabel) el.moneyLabel.textContent = '출산 전부터 만 13세까지 받는 돈 (2027 개편)';

    var s = b.settlement;
    var rowsHtml = [
      bd('국민행복카드', short(b.happyCard), b.multiple ? '다태아 ' + man(b.happyCardBase / 10000) + '만' + (b.happyCardArea ? ' + 취약지 20만' : '') : (b.weakArea ? '단태아 100만 + 취약지 20만' : '임신·출산 진료비 100만')),
      bd('아이맞이지원금', short(b.childGift), (b.multiple ? '아이 2명 · ' : '') + (b.preferRegion ? '우대지역 +500만 · ' : '') + '분기 4회'),
      bd('아동기본수당', short(b.childAllowance), (b.multiple ? '아이 2명 · ' : '') + man(b.childMonthly) + '만 × 156개월' + (b.homeCare ? ' + 가정양육 30만 × 24개월' : ''))
    ];
    if (s) rowsHtml.push(bd('7월 소급 정산', short(s.total), '2027년 ' + s.birthMonth + '월 출생 · 1~6월 기존 지급액 차감'));
    el.moneyRows.innerHTML = rowsHtml.join('');

    el.statTo24.textContent = short(b.to24);
    el.statFirstYear.textContent = C.wonShort(b.firstYearMonthly);
    el.statSecondYear.textContent = C.wonShort(b.secondYearMonthly);
    el.statAfterTwo.textContent = C.wonShort(b.afterTwoMonthly);

    el.moneyInsight.textContent = '만 2세까지 ' + short(b.to24) + ', 만 13세까지 ' + short(b.total) + '. ' +
      (b.preferRegion ? '우대지역 기준 아동기본수당 월 30만 원·아이맞이지원금 +500만 원을 반영했습니다.' : '기본지역 기준입니다. 우대지역이면 아동기본수당 월 30만 원·아이맞이지원금 +500만 원이 됩니다.') +
      (s ? ' 2027년 ' + s.birthMonth + '월 출생아는 7월에 차액 ' + short(s.total) + '을 일괄 정산받습니다.' : '');
    el.moneyInsight.className = 'insight is-ok';

    var rows = [];
    rows.push(monthRow('0~11개월', b.allowanceMonthly, '아동기본수당 ' + man(b.childMonthly) + '만' + (b.homeCare ? ' + 가정양육 30만' : ''), b.allowanceMonthly * 12 * b.children, b.multiple));
    rows.push(monthRow('12~23개월', b.allowanceMonthly, '아동기본수당 ' + man(b.childMonthly) + '만' + (b.homeCare ? ' + 가정양육 30만' : ''), b.allowanceMonthly * 12 * b.children, b.multiple));
    rows.push(monthRow('24~155개월', b.afterTwoMonthly, '아동기본수당 ' + man(b.childMonthly) + '만', b.afterTwoMonthly * 132, b.multiple));
    el.monthlyBody.innerHTML = rows.join('');

    var t = [];
    t.push(row3('국민행복카드', b.happyCard, (b.multiple ? '다태아 기본 140만 → 태아 1명당 100만' : '단태아 100만') + (b.weakArea ? ' + 분만취약지 20만' : '')));
    t.push(row3('아이맞이지원금', b.childGift, b.multiple ? '출생 순위별 합계' + (b.preferRegion ? ' + 우대 500만×2' : '') : b.rankLabel + ' ' + man(b.giftPerChild / 10000) + '만' + (b.preferRegion ? ' + 우대 500만' : '')));
    t.push(row3('아동기본수당', b.childAllowance, won(b.childMonthly) + ' × 156개월 × ' + b.children + '명' + (b.homeCare ? ' + 30만×24개월×' + b.children + '명' : '')));
    if (s) t.push(row3('2027.1~6월 출생 7월 정산', s.total, '아동기본수당 ' + won(s.allowanceRefund) + ' + 아이맞이 ' + won(s.giftRefund)));
    t.push(row3('합계', b.total, '만 13세까지 · 지자체 출산축하금 제외', 'final'));
    el.moneyTable.innerHTML = t.join('');
  }

  function monthRow(period, monthly, detail, total, multiple) {
    return '<tr>' +
      '<td>' + period + '</td>' +
      '<td>' + man(monthly) + '만' + (multiple ? '<br><span class="fine">2명 합계</span>' : '') + '</td>' +
      '<td>' + detail + '</td>' +
      '<td>' + man(total) + '만</td>' +
      '</tr>';
  }

  function row3(label, value, note, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' +
      '<th scope="row">' + label + '</th>' +
      '<td>' + short(value) + '</td>' +
      '<td><span class="fine">' + note + '</span></td>' +
      '</tr>';
  }

  /* ── 렌더: 탭 3 ──────────────────────────────────────────── */
  function renderPlan(p) {
    if (!p || !p.ok) {
      el.planRows.innerHTML = '<p class="fine">기준 날짜를 넣으면 날짜가 채워집니다.</p>';
      return;
    }
    var applyEnd = C.addDays(p.edd, 60);
    var rows = [];
    rows.push(bd('출산예정일', C.formatDateShort(p.edd), p.dday >= 0 ? 'D-' + p.dday : 'D+' + Math.abs(p.dday)));
    rows.push(bd('출산전후휴가 시작 가능일', C.formatDateShort(p.leaveStart), '출산 후 45일 확보'));
    rows.push(bd('배우자 출산휴가 사용 마감', C.formatDateShort(p.paternityDeadline), '출산일부터 120일'));
    rows.push(bd('부모급여·아동수당 신청 기한', C.formatDateShort(applyEnd), '출생일 포함 60일 · 예정일 기준'));
    rows.push(bd('국민행복카드 사용 기한', C.formatDateShort(C.addDays(p.edd, 730)), '출산일부터 2년'));
    el.planRows.innerHTML = rows.join('');
  }

  /* ── 렌더: 하단 요약 ─────────────────────────────────────── */
  function renderMini(p) {
    if (!el.miniSummary) return;
    if (!p || !p.ok) {
      el.miniGa.textContent = '날짜 확인';
      el.miniBadge.textContent = '—';
      return;
    }
    el.miniLabel.textContent = '임신 주수 · ' + p.trimesterLabel;
    el.miniGa.textContent = p.gaText;
    el.miniBadge.textContent = p.dday >= 0 ? 'D-' + p.dday : 'D+' + Math.abs(p.dday);
    el.miniBadge.setAttribute('data-tier', p.dday >= 0 && p.dday <= 30 ? '2' : '1');
  }

  function renderAll() {
    syncInputs();
    var input = {
      mode: state.mode,
      lmp: state.lmp,
      conception: state.conception,
      edd: state.edd,
      cycle: state.cycle,
      today: C.todayISO(),
      rank: state.rank,
      region: state.region,
      declining: state.declining,
      multiple: state.multiple,
      weakArea: state.weakArea,
      plan: state.plan,
      preferRegion: state.preferRegion,
      homeCare: state.homeCare
    };
    last.pregnancy = C.calcPregnancy(input);
    last.benefits = C.calcBenefits(input);
    renderDue(last.pregnancy);
    renderMoney(last.benefits);
  }

  /* 기준 날짜를 바꾸면 나머지 두 날짜를 다시 계산해 상태에 반영 */
  function resyncDates() {
    var dates = C.computeDates(state);
    if (!dates.ok) return;
    state.lmp = dates.lmp;
    state.conception = dates.conception;
    state.edd = dates.edd;
  }

  /* ── 탭 ──────────────────────────────────────────────────── */
  function setTab(tab) {
    var target = TABS.indexOf(tab) >= 0 ? tab : 'due';
    state.tab = target;
    [[el.tabDue, 'due'], [el.tabMoney, 'money'], [el.tabPlan, 'plan']].forEach(function (pair) {
      var btn = pair[0];
      var on = pair[1] === target;
      if (!btn) return;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    [[el.panelDue, 'due'], [el.panelMoney, 'money'], [el.panelPlan, 'plan']].forEach(function (pair) {
      var panel = pair[0];
      if (!panel) return;
      var on = pair[1] === target;
      panel.classList.toggle('is-active', on);
      panel.hidden = !on;
    });
    if (el.miniSummary) el.miniSummary.hidden = target !== 'due';
    if (window.history && window.history.replaceState) {
      try { window.history.replaceState(null, '', '#' + target); } catch (e) { /* 무시 */ }
    }
    saveState();
  }

  /* ── 공유 ────────────────────────────────────────────────── */
  function shareDueText() {
    var p = last.pregnancy;
    if (!p || !p.ok) return '';
    var b = last.benefits;
    var lines = [
      '임신 주수 계산',
      '· 지금 ' + p.gaText + ' (' + p.trimesterLabel + ' ' + p.trimesterRange + ')',
      '· 출산예정일 ' + p.eddText + ' · ' + (p.dday >= 0 ? 'D-' + p.dday : 'D+' + Math.abs(p.dday)),
      '· 수정일(추정) ' + C.formatDate(p.conception)
    ];
    if (p.nextTest) lines.push('· 이번 시기 검사 ' + p.nextTest.name + ' (' + p.nextTest.window + ')');
    if (b) lines.push('· 출산 지원금 합계 ' + short(b.total) + ' (만 9세까지)');
    lines.push('· 계산: ' + (CFG.siteUrl || 'https://ufssdf987-creator.github.io/baby-due-date/'));
    return lines.join('\n');
  }

  function shareMoneyText() {
    var b = last.benefits;
    var p = last.pregnancy;
    if (!b) return '';
    var lines;
    if (b.plan === '2027') {
      lines = [
        '2027 출산 지원금 계산 (아동기본수당·아이맞이지원금)',
        '· ' + b.rankLabel + ' · ' + b.regionName + ' · ' + (b.multiple ? '쌍둥이' : '단태아') + ' · ' + (b.preferRegion ? '우대지역' : '기본지역'),
        '· 국민행복카드 ' + short(b.happyCard),
        '· 아이맞이지원금 ' + short(b.childGift),
        '· 아동기본수당 ' + short(b.childAllowance) + ' (' + won(b.childMonthly) + ' × 156개월' + (b.homeCare ? ' + 가정양육 30만 × 24개월' : '') + ')',
        '· 만 2세까지 ' + short(b.to24) + ' / 만 13세까지 ' + short(b.total)
      ];
      if (b.settlement) lines.push('· 2027년 7월 소급 정산 ' + short(b.settlement.total));
    } else {
      lines = [
        '2026 출산 지원금 계산',
        '· ' + b.rankLabel + ' · ' + b.regionName + ' · ' + (b.multiple ? '쌍둥이' : '단태아') +
          (b.declining === 'none' ? '' : ' · ' + b.decliningLabel),
        '· 국민행복카드 ' + short(b.happyCard),
        '· 첫만남이용권 ' + short(b.firstMeeting),
        '· 부모급여 ' + short(b.parentBenefit),
        '· 아동수당 ' + short(b.childAllowance) + ' (' + won(b.childMonthly) + ' × 108개월)',
        '· 만 2세까지 ' + short(b.to24) + ' / 만 9세까지 ' + short(b.total)
      ];
    }
    if (p && p.ok) lines.push('· 출산예정일 ' + C.formatDateShort(p.edd));
    lines.push('· 계산: ' + (CFG.siteUrl || 'https://ufssdf987-creator.github.io/baby-due-date/'));
    return lines.join('\n');
  }

  function copyText(text) {
    if (!text) return;
    var done = function () { toast('요약을 복사했어요.'); };
    var fail = function () { toast('복사가 안 되면 길게 눌러 직접 복사해 주세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text) ? done() : fail(); });
    } else {
      legacyCopy(text) ? done() : fail();
    }
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  var toastTimer = null;
  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2400);
  }

  /* ── 테마 ────────────────────────────────────────────────── */
  function applyTheme(theme) {
    var t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    if (el.themeIcon) el.themeIcon.textContent = t === 'dark' ? '☀️' : '🌙';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#070c16' : '#eef2f8');
    try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
    var dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    applyTheme(saved || (dark ? 'dark' : 'light'));
    if (el.themeBtn) {
      el.themeBtn.addEventListener('click', function () {
        var now = document.documentElement.getAttribute('data-theme');
        applyTheme(now === 'dark' ? 'light' : 'dark');
      });
    }
  }

  /* ── 체크리스트 ──────────────────────────────────────────── */
  function renderChecks() {
    if (!el.ckList) return;
    var boxes = $$('input[data-ck]', el.ckList);
    var done = 0;
    boxes.forEach(function (box) {
      box.checked = !!state.checks[box.getAttribute('data-ck')];
      if (box.checked) done += 1;
    });
    var total = boxes.length || 1;
    if (el.ckBar) el.ckBar.style.width = ((done / total) * 100).toFixed(1) + '%';
    if (el.ckCount) el.ckCount.textContent = done + ' / ' + boxes.length + ' 완료';
  }

  function bindChecks() {
    if (!el.ckList) return;
    $$('input[data-ck]', el.ckList).forEach(function (box) {
      box.addEventListener('change', function () {
        state.checks[box.getAttribute('data-ck')] = box.checked;
        renderChecks();
        saveState();
      });
    });
    if (el.ckReset) {
      el.ckReset.addEventListener('click', function () {
        state.checks = {};
        renderChecks();
        saveState();
        toast('체크를 모두 지웠습니다.');
      });
    }
    renderChecks();
  }

  /* ── 광고 ────────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var live = [];
    $$('.ad-slot').forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.client +
          '" data-ad-slot="' + id + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        live.push(slot.querySelector('ins'));
      } else if (ads.showPlaceholders) {
        slot.hidden = false;
        slot.removeAttribute('aria-hidden');
        slot.innerHTML = '<span>AD · 광고 영역</span>';
      } else {
        slot.hidden = true;
      }
    });
    if (!ads.client || !live.length) return;
    var push = function () {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
    };
    if (document.querySelector('script[src*="adsbygoogle.js"]')) { push(); return; }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = push;
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ───────────────────────────────────────────── */
  function initPromo() {
    if (!el.promoSection) return;
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    if (el.promoHeading) el.promoHeading.textContent = coupang.heading || '출산 전날 로켓배송으로도 늦지 않는 것';
    if (el.promoSub) el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    if (el.promoDisclosure) el.promoDisclosure.textContent = disclosure;
    if (el.footerDisclosure) {
      el.footerDisclosure.textContent = disclosure;
      el.footerDisclosure.hidden = false;
    }
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '📦') + '</span>' +
        '<div class="promo-body">' +
        '<p class="promo-name">' + it.name + '</p>' +
        '<p class="promo-meta">' + (it.tag || '') + '</p>' +
        '</div>' +
        '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
        (it.cta || '쿠팡에서 보기') + '</a></div>';
    }).join('');
  }

  /* ── PWA ─────────────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS && !standalone && el.installBtn) {
      el.installBtn.hidden = false;
      el.installBtn.addEventListener('click', function () {
        toast('Safari 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 열려요.');
      });
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      if (el.installBtn) el.installBtn.hidden = false;
    });
    if (el.installBtn) {
      el.installBtn.addEventListener('click', function () {
        if (!deferred) return;
        deferred.prompt();
        deferred.userChoice.then(function () {
          deferred = null;
          el.installBtn.hidden = true;
        });
      });
    }
    window.addEventListener('appinstalled', function () {
      if (el.installBtn) el.installBtn.hidden = true;
      toast('홈 화면에 추가했어요. 앱처럼 열 수 있습니다.');
    });
    if (standalone && el.installBtn) el.installBtn.hidden = true;
  }

  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var hadController = !!navigator.serviceWorker.controller;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent((CFG.version || '1.0.0'))).then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', function () {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              toast('새 버전이 준비됐어요. 새로고침하면 적용됩니다.');
            }
          });
        });
      }).catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController) location.reload();
      });
    });
  }

  /* ── 이벤트 ──────────────────────────────────────────────── */
  function bindGroup(groupEl, key) {
    if (!groupEl) return;
    $$('button', groupEl).forEach(function (b) {
      b.addEventListener('click', function () {
        state[key] = b.getAttribute('data-value');
        renderAll();
        saveState();
      });
    });
  }

  function bindEvents() {
    /* 탭 */
    [[el.tabDue, 'due'], [el.tabMoney, 'money'], [el.tabPlan, 'plan']].forEach(function (pair) {
      if (!pair[0]) return;
      pair[0].addEventListener('click', function () { setTab(pair[1]); });
      pair[0].addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(state.tab);
        var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        setTab(next);
        var btn = next === 'due' ? el.tabDue : (next === 'money' ? el.tabMoney : el.tabPlan);
        if (btn) btn.focus();
      });
    });

    bindGroup(el.modeGroup, 'mode');
    bindGroup(el.rankGroup, 'rank');

    if (el.dateInput) {
      el.dateInput.addEventListener('change', function () {
        var v = C.parseDate(el.dateInput.value);
        if (v === null) return;
        state[state.mode] = el.dateInput.value;
        state.example = false;
        resyncDates();
        renderAll();
        saveState();
      });
    }

    $$('[data-shift]').forEach(function (b) {
      b.addEventListener('click', function () {
        var shift = Number(b.getAttribute('data-shift'));
        var anchor = state[state.mode];
        state[state.mode] = C.addDays(anchor, shift);
        state.example = false;
        resyncDates();
        renderAll();
        saveState();
      });
    });

    if (el.cycleInput) {
      el.cycleInput.addEventListener('input', function () {
        var v = parseInt(el.cycleInput.value, 10);
        if (!isFinite(v)) return;
        state.cycle = clamp(v, C.RULES.cycle.min, C.RULES.cycle.max);
        renderAll();
        saveState();
      });
      el.cycleInput.addEventListener('blur', function () {
        el.cycleInput.value = String(state.cycle);
      });
    }
    $$('[data-cycle]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cycle = Number(b.getAttribute('data-cycle'));
        renderAll();
        saveState();
      });
    });

    if (el.regionSelect) {
      el.regionSelect.addEventListener('change', function () {
        state.region = el.regionSelect.value;
        renderAll();
        saveState();
      });
    }
    if (el.decliningSelect) {
      el.decliningSelect.addEventListener('change', function () {
        state.declining = el.decliningSelect.value;
        renderAll();
        saveState();
      });
    }
    $$('#planGroup button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.plan = b.getAttribute('data-value') === '2027' ? '2027' : '2026';
        renderAll();
        saveState();
      });
    });
    if (el.preferRegion) {
      el.preferRegion.addEventListener('change', function () {
        state.preferRegion = el.preferRegion.checked;
        renderAll();
        saveState();
      });
    }
    if (el.homeCare) {
      el.homeCare.addEventListener('change', function () {
        state.homeCare = el.homeCare.checked;
        renderAll();
        saveState();
      });
    }
    if (el.multiple) {
      el.multiple.addEventListener('change', function () {
        state.multiple = el.multiple.checked;
        renderAll();
        saveState();
      });
    }
    if (el.weakArea) {
      el.weakArea.addEventListener('change', function () {
        state.weakArea = el.weakArea.checked;
        renderAll();
        saveState();
      });
    }

    if (el.shareDue) el.shareDue.addEventListener('click', function () { copyText(shareDueText()); });
    if (el.shareMoney) el.shareMoney.addEventListener('click', function () { copyText(shareMoneyText()); });
    if (el.toMoney) {
      el.toMoney.addEventListener('click', function () {
        setTab('money');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
    if (el.toDue) {
      el.toDue.addEventListener('click', function () {
        setTab('due');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    if (el.miniSummary) {
      var goResult = function () {
        setTab('due');
        if (el.dueResult && el.dueResult.scrollIntoView) {
          el.dueResult.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };
      el.miniSummary.addEventListener('click', goResult);
      el.miniSummary.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          goResult();
        }
      });
    }
  }

  /* ── 시작 ────────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();

    var select = el.regionSelect;
    if (select) {
      select.innerHTML = C.PROVINCES.map(function (p) {
        return '<option value="' + p.key + '">' + p.name + (p.metro ? ' (수도권)' : '') + '</option>';
      }).join('');
      select.value = state.region;
    }

    var dateEl = $('#dataDate');
    if (dateEl && C.RULES.verifiedAt) dateEl.textContent = C.RULES.verifiedAt;

    resyncDates();
    renderAll();
    bindEvents();
    bindChecks();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();

    var hash = String(location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'due');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* 테스트·디버그용 */
  window.BDDApp = {
    state: state,
    get results() { return last; },
    render: renderAll,
    setTab: setTab,
    share: function (which) { return which === 'money' ? shareMoneyText() : shareDueText(); },
    config: CFG
  };
})();
