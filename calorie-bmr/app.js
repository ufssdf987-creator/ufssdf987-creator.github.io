/*!
 * app.js — 2026 기초대사량(BMR)·활동대사량(TDEE)·탄단지 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var S = window.CalorieCalc;
  var CFG = window.APP_CONFIG || {};
  if (!S) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'cbm.state.v1';
  var THEME_KEY = 'cbm.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function num(n) { return nf.format(Math.round(n || 0)); }
  function dec(n, digits) {
    var d = digits || 1;
    var v = Math.round((n || 0) * Math.pow(10, d)) / Math.pow(10, d);
    return nf.format(v);
  }
  function kcal(n) { return num(n) + ' kcal'; }
  function kg(n) { return dec(n) + ' kg'; }
  function pct(n) { return (Math.round((n || 0) * 10) / 10) + '%'; }
  function ratioText(r) {
    function one(n) { return String(Math.round((n || 0) * 10) / 10); }
    return one(r.carb) + ':' + one(r.protein) + ':' + one(r.fat);
  }
  function signed(n) {
    var v = Math.round(n || 0);
    return (v > 0 ? '+' : (v < 0 ? '−' : '')) + nf.format(Math.abs(v));
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(input.value);
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  function dateAfter(days) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + Math.max(0, Math.round(days || 0)));
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    if (m.length < 2) m = '0' + m;
    if (day.length < 2) day = '0' + day;
    return d.getFullYear() + '-' + m + '-' + day;
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    tab: 'bmr',
    body: {
      sex: 'male',
      age: 32,
      height: 175,
      weight: 72,
      target: 68,
      activity: 'moderate',
      goal: 'lose'
    },
    preset: 'balanced',
    ratio: { carb: 50, protein: 20, fat: 30 },
    pace: 0.5
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    var b = raw.body;
    if (b && typeof b === 'object') {
      if (b.sex === 'male' || b.sex === 'female') state.body.sex = b.sex;
      ['age', 'height', 'weight', 'target'].forEach(function (k) {
        var v = parseFloat(b[k]);
        if (isFinite(v) && v > 0) state.body[k] = v;
      });
      if (S.ACTIVITY[b.activity]) state.body.activity = b.activity;
      if (S.GOAL[b.goal]) state.body.goal = b.goal;
    }

    if (S.PRESET[raw.preset]) state.preset = raw.preset;
    var r = raw.ratio;
    if (r && typeof r === 'object') {
      ['carb', 'protein', 'fat'].forEach(function (k) {
        var v = parseFloat(r[k]);
        if (isFinite(v) && v >= 0) state.ratio[k] = v;
      });
    }
    var pace = parseFloat(raw.pace);
    if (isFinite(pace) && pace > 0) state.pace = pace;

    if (raw.tab === 'bmr' || raw.tab === 'macro' || raw.tab === 'goal') state.tab = raw.tab;
  }

  var saveTimer = null;
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    }, 180);
  }

  /* ── 엘리먼트 ─────────────────────────────────────────── */
  var el = {};
  function cacheEls() {
    el.tabBmr = $('#tabBmr');
    el.tabMacro = $('#tabMacro');
    el.tabGoal = $('#tabGoal');
    el.panelBmr = $('#panelBmr');
    el.panelMacro = $('#panelMacro');
    el.panelGoal = $('#panelGoal');

    el.bmrQuickBmr = $('#bmrQuickBmr');
    el.bmrQuickTdee = $('#bmrQuickTdee');
    el.bmrQuickGoal = $('#bmrQuickGoal');
    el.inAge = $('#inAge');
    el.ageBadge = $('#ageBadge');
    el.inHeight = $('#inHeight');
    el.heightBadge = $('#heightBadge');
    el.inWeight = $('#inWeight');
    el.weightBadge = $('#weightBadge');
    el.inTarget = $('#inTarget');
    el.targetBadge = $('#targetBadge');
    el.targetField = $('#targetField');
    el.activityHelp = $('#activityHelp');
    el.goalHelp = $('#goalHelp');

    el.goalKcalLabel = $('#goalKcalLabel');
    el.goalKcalValue = $('#goalKcalValue');
    el.goalKcalSub = $('#goalKcalSub');
    el.goalTier = $('#goalTier');
    el.bmrRows = $('#bmrRows');
    el.statBmr = $('#statBmr');
    el.statTdee = $('#statTdee');
    el.statWater = $('#statWater');
    el.statWeekly = $('#statWeekly');
    el.bmrInsight = $('#bmrInsight');
    el.periodTarget = $('#periodTarget');
    el.periodNote = $('#periodNote');
    el.periodWeeks = $('#periodWeeks');
    el.periodDate = $('#periodDate');
    el.waterMl = $('#waterMl');
    el.waterCups = $('#waterCups');
    el.waterBottles = $('#waterBottles');
    el.waterRange = $('#waterRange');
    el.shareBmr = $('#shareBmr');
    el.activityTable = $('#activityTable');
    el.goalCompareTable = $('#goalCompareTable');

    el.macroKcalReadout = $('#macroKcalReadout');
    el.macroGoalReadout = $('#macroGoalReadout');
    el.presetHelp = $('#presetHelp');
    el.customRatioBox = $('#customRatioBox');
    el.inCarb = $('#inCarb');
    el.inProtein = $('#inProtein');
    el.inFat = $('#inFat');
    el.ratioSumNote = $('#ratioSumNote');
    el.ratioCarbBar = $('#ratioCarbBar');
    el.ratioProteinBar = $('#ratioProteinBar');
    el.ratioFatBar = $('#ratioFatBar');
    el.ratioCarbText = $('#ratioCarbText');
    el.ratioProteinText = $('#ratioProteinText');
    el.ratioFatText = $('#ratioFatText');
    el.macroResultLabel = $('#macroResultLabel');
    el.macroProteinValue = $('#macroProteinValue');
    el.macroSub = $('#macroSub');
    el.macroTier = $('#macroTier');
    el.macroRows = $('#macroRows');
    el.statCarb = $('#statCarb');
    el.statProtein = $('#statProtein');
    el.statFat = $('#statFat');
    el.statProteinPerKg = $('#statProteinPerKg');
    el.macroInsight = $('#macroInsight');
    el.mealTable = $('#mealTable');
    el.shareMacro = $('#shareMacro');
    el.presetTable = $('#presetTable');

    el.goalPlanReadout = $('#goalPlanReadout');
    el.goalTdeeReadout = $('#goalTdeeReadout');
    el.inGoalTarget = $('#inGoalTarget');
    el.goalTargetBadge = $('#goalTargetBadge');
    el.goalTargetHelp = $('#goalTargetHelp');
    el.goalWeeks = $('#goalWeeks');
    el.goalWeeksSub = $('#goalWeeksSub');
    el.goalPlanTier = $('#goalPlanTier');
    el.goalRows = $('#goalRows');
    el.statGoalKcal = $('#statGoalKcal');
    el.statDelta = $('#statDelta');
    el.statDays = $('#statDays');
    el.statGoalProtein = $('#statGoalProtein');
    el.goalInsight = $('#goalInsight');
    el.goalReachDate = $('#goalReachDate');
    el.goalReachNote = $('#goalReachNote');
    el.goalFloor = $('#goalFloor');
    el.goalFloorNote = $('#goalFloorNote');
    el.shareGoal = $('#shareGoal');
    el.paceTable = $('#paceTable');

    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.toast = $('#toast');
    el.appVersion = $('#appVersion');
    el.dataDate = $('#dataDate');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
  }

  /* ── 탭 ───────────────────────────────────────────────── */
  var TABS = ['bmr', 'macro', 'goal'];
  function setTab(tab, focus) {
    state.tab = TABS.indexOf(tab) >= 0 ? tab : 'bmr';
    var map = {
      bmr: [el.tabBmr, el.panelBmr],
      macro: [el.tabMacro, el.panelMacro],
      goal: [el.tabGoal, el.panelGoal]
    };
    TABS.forEach(function (key) {
      var pair = map[key];
      var on = key === state.tab;
      pair[0].classList.toggle('is-active', on);
      pair[0].setAttribute('aria-selected', String(on));
      pair[0].tabIndex = on ? 0 : -1;
      pair[1].hidden = !on;
      pair[1].classList.toggle('is-active', on);
    });
    if (focus) map[state.tab][0].focus();
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + state.tab);
    } catch (e) { /* file:// 등 */ }
    saveState();
  }

  function initTabs() {
    el.tabBmr.addEventListener('click', function () { setTab('bmr'); });
    el.tabMacro.addEventListener('click', function () { setTab('macro'); });
    el.tabGoal.addEventListener('click', function () { setTab('goal'); });
    $$('.tabs .tab').forEach(function (tab) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var i = TABS.indexOf(state.tab);
        var next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : (i + TABS.length - 1) % TABS.length;
        setTab(TABS[next], true);
      });
    });
    var hash = (location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'bmr');
  }

  /* ── 공통 UI ─────────────────────────────────────────── */
  function row(label, value, small, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function syncSegments(segment, active) {
    $$('.segmented[data-segment="' + segment + '"] button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-value') === String(active));
    });
  }

  function syncChips(attr, value) {
    $$('.chips [data-' + attr + ']').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-' + attr)) === Number(value));
    });
  }

  function planInput() {
    var b = state.body;
    return {
      sex: b.sex, age: b.age, height: b.height, weight: b.weight,
      target: b.target, activity: b.activity, goal: b.goal,
      preset: state.preset, ratio: state.ratio
    };
  }

  /* ── 탭 1: 기초대사량 ────────────────────────────────── */
  function syncBodyForm() {
    var b = state.body;
    el.inAge.value = String(Math.round(b.age));
    el.inHeight.value = String(b.height);
    el.inWeight.value = String(b.weight);
    el.inTarget.value = String(b.target);
    el.ageBadge.textContent = b.age + '세';
    el.heightBadge.textContent = dec(b.height) + 'cm';
    el.weightBadge.textContent = dec(b.weight) + 'kg';
    el.targetBadge.textContent = dec(b.target) + 'kg';
    el.activityHelp.textContent = S.ACTIVITY[b.activity].note;
    el.goalHelp.textContent = S.GOAL[b.goal].note;
    el.targetField.hidden = b.goal === 'keep';
    syncSegments('sex', b.sex);
    syncSegments('activity', b.activity);
    syncSegments('goal', b.goal);
    syncChips('age', b.age);
    syncChips('height', b.height);
    syncChips('weight', b.weight);
  }

  function bmrTier(goal) {
    if (goal === 'lose') return { text: '감량 −20%', tier: '2' };
    if (goal === 'gain') return { text: '증량 +10%', tier: '3' };
    return { text: '유지 ±0', tier: '1' };
  }

  function renderBmr() {
    var p = S.plan(planInput());
    var b = state.body;
    var g = p.goalKcal;
    var m = p.macro;
    var w = p.water;
    var tier = bmrTier(b.goal);

    el.bmrQuickBmr.textContent = num(p.bmr.mifflin);
    el.bmrQuickTdee.textContent = num(p.tdee);
    el.bmrQuickGoal.textContent = num(g.kcal);

    el.goalKcalLabel.textContent = b.goal === 'keep' ? '하루 유지 칼로리' : '하루 목표 칼로리 (' + tier.text + ')';
    el.goalKcalValue.textContent = num(g.kcal);
    el.goalKcalSub.textContent = (b.sex === 'female' ? '여성' : '남성') + ' · ' + Math.round(b.age) + '세 · ' +
      dec(b.height) + 'cm · ' + dec(b.weight) + 'kg · ' + S.ACTIVITY[b.activity].label;
    el.goalTier.textContent = tier.text;
    el.goalTier.setAttribute('data-tier', tier.tier);

    var rows = '';
    rows += row('기초대사량 (미플린)', kcal(p.bmr.mifflin), '가장 널리 쓰는 공식');
    rows += row('기초대사량 (해리스)', kcal(p.bmr.harris),
      '비교용 · 미플린보다 ' + num(p.bmr.diff) + 'kcal ' + (p.bmr.harris > p.bmr.mifflin ? '높음' : '낮음'));
    rows += row('활동대사량 (TDEE)', kcal(p.tdee), S.ACTIVITY[b.activity].label + ' · ×' + p.factor);
    rows += row(b.goal === 'keep' ? '목표 조정' : (b.goal === 'lose' ? '감량 조정' : '증량 조정'),
      signed(g.delta) + ' kcal',
      g.clamped ? '안전 하한 ' + num(g.floor) + 'kcal 적용' : '활동대사량의 ' + pct(Math.abs(g.ratio) * 100));
    rows += row('탄단지 (탄·단·지)', num(m.carb) + 'g · ' + num(m.protein) + 'g · ' + num(m.fat) + 'g',
      S.PRESET[state.preset].short + ' ' + ratioText(m.ratio));
    rows += row('하루 목표 칼로리', kcal(g.kcal), '세 끼로 나누면 한 끼 ' + num(Math.round(g.kcal / 3)) + ' kcal', 'total');
    el.bmrRows.innerHTML = rows;

    el.statBmr.textContent = kcal(p.bmr.mifflin);
    el.statTdee.textContent = kcal(p.tdee);
    el.statWater.textContent = num(w.ml) + ' ml';
    el.statWeekly.textContent = b.goal === 'keep' ? '변화 없음'
      : (b.goal === 'lose' ? '−' : '+') + dec(p.weekly, 2) + ' kg';

    var lines = [];
    if (b.goal === 'keep') {
      lines.push('지금 체중을 유지하려면 하루 <strong>' + kcal(p.tdee) + '</strong> 근처에서 먹으면 됩니다. ' +
        '탄단지는 ' + m.carb + 'g / ' + m.protein + 'g / ' + m.fat + 'g입니다.');
    } else if (p.mismatch) {
      lines.push('목표 체중 <strong>' + dec(b.target) + 'kg</strong>이 현재 ' + dec(b.weight) + 'kg와 ' +
        (b.goal === 'lose' ? '같거나 무거워' : '같거나 가벼워') + ' ' + S.GOAL[b.goal].label +
        ' 방향과 맞지 않습니다. 목표를 바꾸거나 목표 체중을 조정하면 기간이 계산됩니다.');
    } else if (p.sameWeight) {
      lines.push('목표 체중이 현재와 같습니다. 감량·증량 기간을 보려면 목표 체중을 바꿔 주세요.');
    } else if (p.possible) {
      lines.push('목표 칼로리 <strong>' + kcal(g.kcal) + '</strong>는 활동대사량 ' + kcal(p.tdee) +
        '에서 ' + num(Math.abs(p.gap)) + 'kcal ' + (p.gap < 0 ? '적자' : '흑자') + '입니다. ' +
        '주 ' + dec(p.weekly, 2) + 'kg씩 ' + (b.goal === 'lose' ? '줄어' : '늘어') + ' ' +
        dec(b.target) + 'kg까지 <strong>' + dec(p.weeks) + '주</strong>(약 ' + dec(p.months) + '개월) 걸립니다.');
    } else {
      lines.push('목표 칼로리가 안전 하한 <strong>' + num(g.floor) + 'kcal</strong>에 걸려 ' +
        (b.goal === 'lose' ? '감량' : '증량') + '이 진행되지 않습니다. 활동량을 한 단계 올리거나 목표 체중을 조정하세요.');
    }
    if (g.clamped) {
      lines.push('하한 아래로 내려가지 않게 막았습니다. 더 줄이면 근손실과 영양 부족이 먼저 옵니다.');
    }
    lines.push('기초대사량은 미플린 <strong>' + num(p.bmr.mifflin) + 'kcal</strong>, 해리스 <strong>' +
      num(p.bmr.harris) + 'kcal</strong>입니다. 성별·키·몸무게·나이가 같아도 체지방률에 따라 실제 값은 다릅니다.');
    el.bmrInsight.innerHTML = lines.join(' ');

    el.periodTarget.textContent = dec(b.target) + ' kg';
    var diff = Math.abs(b.weight - b.target);
    el.periodNote.textContent = diff < 0.05 ? '현재와 같은 체중' : '현재보다 ' + dec(diff) + 'kg ' + (b.target < b.weight ? '적게' : '많게');
    var noPeriod = b.goal === 'keep' || p.mismatch || p.sameWeight || !p.possible;
    el.periodWeeks.textContent = noPeriod ? '—' : dec(p.weeks) + '주';
    el.periodDate.textContent = b.goal === 'keep' ? '유지 목표'
      : (noPeriod ? '목표 체중을 확인하세요' : '약 ' + dec(p.months) + '개월 · ' + dateAfter(p.days) + '쯤');

    el.waterMl.textContent = num(w.ml) + ' ml';
    el.waterCups.textContent = num(w.cups) + '잔';
    el.waterBottles.textContent = dec(w.bottles) + '병';
    el.waterRange.textContent = num(w.lo) + '~' + num(w.hi) + ' ml';

    var table = S.activityTable(planInput());
    el.activityTable.tBodies[0].innerHTML = table.map(function (t) {
      var now = t.activity === b.activity;
      return '<tr' + (now ? ' class="is-now"' : '') + '><th scope="row">' + t.label +
        (now ? ' <small>현재</small>' : '') + '</th>' +
        '<td>×' + t.factor + '</td>' +
        '<td>' + kcal(t.tdee) + '</td>' +
        '<td>' + kcal(t.goalKcal) + '</td></tr>';
    }).join('');

    el.goalCompareTable.tBodies[0].innerHTML = S.GOAL_ORDER.map(function (key) {
      var gi = S.goalKcal({ sex: b.sex, age: b.age, height: b.height, weight: b.weight, activity: b.activity, goal: key });
      var gap = gi.kcal - p.tdee;
      var wk = gi.kcal === p.tdee ? 0 : S.weeklyChange(gap);
      var now = key === b.goal;
      return '<tr' + (now ? ' class="is-now"' : '') + '><th scope="row">' + S.GOAL[key].label +
        (now ? ' <small>현재</small>' : '') + '</th>' +
        '<td>' + kcal(gi.kcal) + '</td>' +
        '<td>' + signed(gap) + ' kcal</td>' +
        '<td>' + (KeyDiff(key, wk)) + '</td></tr>';
    }).join('');
  }

  function KeyDiff(goal, weekly) {
    if (goal === 'keep' || weekly < 0.005) return '0 kg';
    return (goal === 'lose' ? '−' : '+') + dec(weekly, 2) + ' kg';
  }

  function bmrShareText() {
    var p = S.plan(planInput());
    var b = state.body;
    var lines = [
      '2026 기초대사량·목표 칼로리 계산 (모의 계산)',
      '· ' + (b.sex === 'female' ? '여성' : '남성') + ' ' + Math.round(b.age) + '세 · ' +
        dec(b.height) + 'cm · ' + dec(b.weight) + 'kg · ' + S.ACTIVITY[b.activity].label,
      '· 기초대사량 미플린 ' + kcal(p.bmr.mifflin) + ' / 해리스 ' + kcal(p.bmr.harris),
      '· 활동대사량 ' + kcal(p.tdee) + ' · 목표 ' + S.GOAL[b.goal].label + ' ' + kcal(p.goalKcal.kcal),
      '· 탄수화물 ' + p.macro.carb + 'g · 단백질 ' + p.macro.protein + 'g · 지방 ' + p.macro.fat + 'g',
      '· 물 ' + num(p.water.ml) + 'ml'
    ];
    if (p.possible) {
      lines.push('· ' + dec(p.target) + 'kg까지 약 ' + dec(p.weeks) + '주 (주 ' + dec(p.weekly, 2) + 'kg)');
    }
    var url = shareUrl();
    if (url) lines.push('', '기초대사량·탄단지 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 탭 2: 탄단지 ────────────────────────────────────── */
  function syncMacroForm() {
    var r = state.ratio;
    el.inCarb.value = String(r.carb);
    el.inProtein.value = String(r.protein);
    el.inFat.value = String(r.fat);
    el.customRatioBox.hidden = state.preset !== 'custom';
    el.presetHelp.textContent = S.PRESET[state.preset].note;
    syncSegments('preset', state.preset);
  }

  function renderMacro() {
    var p = S.plan(planInput());
    var b = state.body;
    var m = p.macro;
    var r = m.ratio;

    el.macroKcalReadout.textContent = kcal(p.goalKcal.kcal);
    el.macroGoalReadout.textContent = S.GOAL[b.goal].label + ' · ' +
      (b.sex === 'female' ? '여성' : '남성') + ' ' + dec(b.weight) + 'kg';

    el.ratioCarbBar.style.width = r.carb + '%';
    el.ratioProteinBar.style.width = r.protein + '%';
    el.ratioFatBar.style.width = r.fat + '%';
    el.ratioCarbText.textContent = pct(r.carb);
    el.ratioProteinText.textContent = pct(r.protein);
    el.ratioFatText.textContent = pct(r.fat);
    el.ratioSumNote.textContent = '합계 ' + pct(r.carb + r.protein + r.fat) +
      ' · 나머지 두 값은 자동으로 맞춰집니다.';

    el.macroResultLabel.textContent = '하루 단백질';
    el.macroProteinValue.textContent = num(m.protein);
    el.macroSub.textContent = kcal(m.kcal) + ' · ' + S.PRESET[state.preset].short + ' ' +
      ratioText(r) + ' · 몸무게 1kg당 ' + dec(p.proteinPerKg) + 'g';
    el.macroTier.textContent = '단백질 ' + pct(r.protein);
    el.macroTier.setAttribute('data-tier', r.protein >= 30 ? '1' : (r.protein >= 20 ? '2' : '3'));

    var rows = '';
    rows += row('탄수화물', num(m.carb) + ' g', kcal(m.carbKcal) + ' · ' + pct(r.carb) + ' (4kcal/g)');
    rows += row('단백질', num(m.protein) + ' g', kcal(m.proteinKcal) + ' · ' + pct(r.protein) + ' (4kcal/g)');
    rows += row('지방', num(m.fat) + ' g', kcal(m.fatKcal) + ' · ' + pct(r.fat) + ' (9kcal/g)');
    rows += row('합계', kcal(m.carbKcal + m.proteinKcal + m.fatKcal), '목표 칼로리 ' + kcal(m.kcal), 'total');
    el.macroRows.innerHTML = rows;

    el.statCarb.textContent = num(m.carb) + ' g';
    el.statProtein.textContent = num(m.protein) + ' g';
    el.statFat.textContent = num(m.fat) + ' g';
    el.statProteinPerKg.textContent = dec(p.proteinPerKg) + ' g';

    var lines = [];
    var rangeLow = p.proteinRange.low;
    var rangeHigh = p.proteinRange.high;
    if (p.proteinPerKg < 1.2) {
      lines.push('단백질이 몸무게 1kg당 <strong>' + dec(p.proteinPerKg) + 'g</strong>으로 감량 권장(1.2~1.6g/kg, ' +
        num(rangeLow) + '~' + rangeHigh + 'g)보다 적습니다. 단백질 비율을 올리면 근손실을 줄일 수 있습니다.');
    } else if (p.proteinPerKg <= 2.2) {
      lines.push('단백질 <strong>' + num(m.protein) + 'g</strong>은 몸무게 1kg당 ' + dec(p.proteinPerKg) +
        'g으로 권장 범위(1.2~2.2g/kg) 안에 있습니다.');
    } else {
      lines.push('단백질이 몸무게 1kg당 <strong>' + dec(p.proteinPerKg) + 'g</strong>으로 높은 편입니다. ' +
        '신장 질환이 있다면 전문가와 상의하세요.');
    }
    if (r.fat < 15) {
      lines.push('지방이 총칼로리의 ' + pct(r.fat) + '로 너무 낮습니다. 호르몬·비타민 흡수를 위해 20% 안팎을 권합니다.');
    }
    if (r.carb <= 10) {
      lines.push('저탄고지에 가까운 배분입니다. 1~2주 적응 기간과 수분·전해질 보충이 필요합니다.');
    }
    el.macroInsight.innerHTML = lines.join(' ');

    var meals = S.mealSplit(m.kcal, r, S.MEALS);
    el.mealTable.tBodies[0].innerHTML = meals.map(function (x) {
      return '<tr><th scope="row">' + x.name + '</th><td>' + kcal(x.kcal) + '</td>' +
        '<td>' + x.carb + 'g</td><td>' + x.protein + 'g</td><td>' + x.fat + 'g</td></tr>';
    }).join('');

    var table = S.presetTable(m.kcal, b.weight);
    el.presetTable.tBodies[0].innerHTML = table.map(function (t) {
      var now = t.preset === state.preset;
      return '<tr' + (now ? ' class="is-now"' : '') + '><th scope="row">' + t.short +
        (now ? ' <small>현재</small>' : '') + '</th>' +
        '<td>' + t.carb + 'g</td><td>' + t.protein + 'g</td><td>' + t.fat + 'g</td>' +
        '<td>' + dec(t.proteinPerKg) + '</td></tr>';
    }).join('');
  }

  function macroShareText() {
    var p = S.plan(planInput());
    var m = p.macro;
    var lines = [
      '2026 하루 탄단지 계산 (모의 계산)',
      '· 목표 칼로리 ' + kcal(m.kcal) + ' · ' + S.PRESET[state.preset].label + ' ' + ratioText(m.ratio),
      '· 탄수화물 ' + m.carb + 'g · 단백질 ' + m.protein + 'g · 지방 ' + m.fat + 'g',
      '· 단백질 몸무게 1kg당 ' + dec(p.proteinPerKg) + 'g · 물 ' + num(p.water.ml) + 'ml'
    ];
    var url = shareUrl();
    if (url) lines.push('', '기초대사량·탄단지 계산기 → ' + url);
    return lines.join('\n');
  }

  /* ── 탭 3: 목표 기간 ─────────────────────────────────── */
  function syncGoalForm() {
    var b = state.body;
    el.inGoalTarget.value = String(b.target);
    el.goalTargetBadge.textContent = dec(b.target) + 'kg';
    var diff = b.target - b.weight;
    el.goalTargetHelp.textContent = Math.abs(diff) < 0.05 ? '현재 체중과 같은 목표입니다.' :
      '현재 ' + dec(b.weight) + 'kg보다 ' + dec(Math.abs(diff)) + 'kg ' + (diff < 0 ? '적은' : '많은') + ' 목표입니다.';
    syncSegments('pace', state.pace);
    syncChips('goal-target', diff === 0 ? 0 : diff);
  }

  function paceTier(pace) {
    if (pace <= 0.5) return { text: pace <= 0.25 ? '완만한 속도' : '표준 속도', tier: '1' };
    if (pace <= 0.75) return { text: '빠른 속도', tier: '2' };
    return { text: '매우 빠른 속도', tier: '3' };
  }

  function renderGoal() {
    var b = state.body;
    var g = S.goalPlan({
      sex: b.sex, age: b.age, height: b.height, weight: b.weight,
      target: b.target, activity: b.activity, goal: b.goal, pace: state.pace
    });
    var tier = paceTier(state.pace);

    el.goalPlanReadout.textContent = dec(b.weight) + 'kg → ' + dec(b.target) + 'kg';
    el.goalTdeeReadout.textContent = '활동대사량 ' + kcal(g.tdee);

    el.goalWeeks.textContent = g.atGoal ? '0' : dec(g.weeks);
    el.goalWeeksSub.textContent = (g.atGoal ? '이미 목표 체중' : dec(g.diff) + 'kg · 주 ' + dec(g.pace) + 'kg') +
      ' · 하루 ' + kcal(g.kcal);
    el.goalPlanTier.textContent = g.atGoal ? '목표 도달' : tier.text;
    el.goalPlanTier.setAttribute('data-tier', g.clamped ? '3' : tier.tier);

    var rows = '';
    rows += row('목표까지 남은 체중', dec(g.diff) + ' kg', (g.direction === 'lose' ? '감량' : (g.direction === 'gain' ? '증량' : '유지')));
    rows += row('주당 변화 속도', dec(g.pace) + ' kg', '한 달 약 ' + dec(g.pace * 4.345) + 'kg');
    rows += row('필요한 하루 적자', num(g.dailyDelta) + ' kcal', '지방 1kg 7,700kcal 기준');
    rows += row('활동대사량', kcal(g.tdee), S.ACTIVITY[b.activity].label);
    rows += row('그때 하루 칼로리', kcal(g.kcal),
      g.clamped ? '안전 하한 ' + num(g.floor) + 'kcal 적용' : '활동대사량 ' + (g.dailyDelta > 0 ? '−' : '') + num(g.dailyDelta) + 'kcal');
    rows += row('예상 기간', g.atGoal ? '0주' : dec(g.weeks) + '주', '약 ' + dec(g.months) + '개월 · ' + num(g.days) + '일', 'total');
    el.goalRows.innerHTML = rows;

    el.statGoalKcal.textContent = kcal(g.kcal);
    el.statDelta.textContent = num(g.dailyDelta) + ' kcal';
    el.statDays.textContent = num(g.days) + ' 일';
    el.statGoalProtein.textContent = num(g.protein) + ' g';

    var lines = [];
    if (g.atGoal) {
      lines.push('이미 목표 체중입니다. 유지 칼로리 <strong>' + kcal(g.tdee) + '</strong> 근처에서 먹으면 됩니다.');
    } else if (!g.possible) {
      lines.push('안전 하한 <strong>' + num(g.floor) + 'kcal</strong> 때문에 이 속도로는 ' +
        (g.direction === 'lose' ? '감량' : '증량') + '이 어렵습니다. 활동량을 올리거나 속도를 낮추세요.');
    } else {
      lines.push('<strong>' + dec(g.diff) + 'kg</strong>을 주 ' + dec(g.pace) + 'kg 속도로 줄이면 <strong>' +
        dec(g.weeks) + '주</strong>(약 ' + dec(g.months) + '개월) 걸립니다. 하루 ' + kcal(g.kcal) +
        '를 먹으면 됩니다.');
    }
    if (g.clamped) {
      lines.push('계산된 칼로리가 하한보다 낮아 <strong>' + num(g.floor) + 'kcal</strong>로 올려 잡았습니다. 실제 기간은 더 길어집니다(' +
        '약 ' + dec(g.weeks) + '주).');
    }
    if (g.pace >= 1) {
      lines.push('주 1kg은 체중의 1%를 넘는 경우가 많아 근손실·요요 위험이 큽니다. 단백질과 근력 운동을 함께 두세요.');
    }
    if (g.weeks > 0 && g.weeks < 4) {
      lines.push('4주 미만은 수분 변화가 지방 감량보다 크게 보일 수 있습니다. 2주 단위로 다시 계산해 보세요.');
    }
    el.goalInsight.innerHTML = lines.join(' ');

    el.goalReachDate.textContent = g.atGoal ? '지금' : dateAfter(g.days);
    el.goalReachNote.textContent = g.atGoal ? '유지 구간' : '오늘부터 ' + dec(g.weeks) + '주';
    el.goalFloor.textContent = kcal(S.MIN_KCAL[b.sex]);
    el.goalFloorNote.textContent = '이 아래로는 내려가지 않습니다';

    var table = S.paceTable({
      sex: b.sex, age: b.age, height: b.height, weight: b.weight,
      target: b.target, activity: b.activity, goal: b.goal, pace: state.pace
    });
    el.paceTable.tBodies[0].innerHTML = table.map(function (t) {
      var now = Math.abs(t.pace - state.pace) < 0.001;
      var label = '주 ' + dec(t.pace) + 'kg';
      return '<tr' + (now ? ' class="is-now"' : '') + '><th scope="row">' + label +
        (now ? ' <small>현재</small>' : '') + '</th>' +
        '<td>' + dec(t.weeks) + '주</td>' +
        '<td>' + num(t.dailyDelta) + ' kcal</td>' +
        '<td>' + (t.clamped ? kcal(t.kcal) + ' ⚠' : kcal(t.kcal)) + '</td></tr>';
    }).join('');
  }

  function goalShareText() {
    var b = state.body;
    var g = S.goalPlan({
      sex: b.sex, age: b.age, height: b.height, weight: b.weight,
      target: b.target, activity: b.activity, goal: b.goal, pace: state.pace
    });
    var lines = [
      '2026 목표 체중 기간 계산 (모의 계산)',
      '· ' + dec(b.weight) + 'kg → ' + dec(b.target) + 'kg · 주 ' + dec(g.pace) + 'kg 속도',
      '· 하루 적자 ' + num(g.dailyDelta) + 'kcal · 하루 ' + kcal(g.kcal),
      g.atGoal ? '· 이미 목표 체중' : '· 예상 ' + dec(g.weeks) + '주 (' + num(g.days) + '일, ' + dateAfter(g.days) + '쯤)'
    ];
    var url = shareUrl();
    if (url) lines.push('', '기초대사량·탄단지 계산기 → ' + url);
    return lines.join('\n');
  }

  function shareUrl() {
    return (CFG.siteUrl || '').replace(/\/$/, '') + '/';
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }

  function copyText(text) {
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      // 권한이 막힌 브라우저에서는 예전 방식으로 한 번 더 시도합니다.
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }

  var toastTimer = null;
  function toast(message) {
    clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  function doShare(text) {
    copyText(text).then(function () {
      toast('결과를 복사했어요. 붙여넣기 해 보세요.');
    }).catch(function () {
      toast('복사가 막혔어요. 화면을 길게 눌러 복사해 주세요.');
    });
  }

  /* ── 테마 ─────────────────────────────────────────────── */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    el.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    el.themeBtn.setAttribute('aria-label', theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환');
    var meta = $('meta[name="theme-color"]:not([media])');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070c16' : '#eef2f7');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'dark' : 'light');
    el.themeBtn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = $$('.ad-slot');
    var live = [];
    slots.forEach(function (slot) {
      var key = slot.getAttribute('data-ad-slot');
      var id = ads.slots && ads.slots[key];
      if (ads.client && id) {
        slot.hidden = false;
        slot.classList.add('ad-slot--live');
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
    if (document.querySelector('script[src*="adsbygoogle.js"]')) {
      live.forEach(function (ins) {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
      return;
    }
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' +
      encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      live.forEach(function (ins) {
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (e) { /* 광고 차단 등 */ }
      });
    };
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '먹는 양부터 재보면 계산이 맞습니다';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
    el.promoList.innerHTML = items.map(function (it) {
      return '<div class="promo-item">' +
        '<span class="promo-thumb" aria-hidden="true">' + (it.emoji || '🧾') + '</span>' +
        '<div class="promo-body">' +
        '<p class="promo-name">' + it.name + '</p>' +
        '<p class="promo-meta">' + (it.tag || '') + '</p>' +
        '</div>' +
        '<a class="promo-cta" href="' + it.url + '" target="_blank" rel="sponsored nofollow noopener">' +
        (it.cta || '쿠팡에서 보기') + '</a></div>';
    }).join('');
  }

  /* ── PWA ──────────────────────────────────────────────── */
  function initInstall() {
    var deferred = null;
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS && !standalone) {
      el.installBtn.hidden = false;
      el.installBtn.addEventListener('click', function () {
        toast('Safari 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 열려요.');
      });
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      el.installBtn.hidden = false;
    });
    el.installBtn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () {
        deferred = null;
        el.installBtn.hidden = true;
      });
    });
    window.addEventListener('appinstalled', function () {
      el.installBtn.hidden = true;
      toast('홈 화면에 추가했어요. 앱처럼 열 수 있습니다.');
    });
    if (standalone) el.installBtn.hidden = true;
  }

  function initSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var hadController = !!navigator.serviceWorker.controller;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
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

  /* ── 이벤트: 몸 정보 ─────────────────────────────────── */
  function bindBodyEvents() {
    $$('.segmented[data-segment="sex"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.body.sex = b.getAttribute('data-value') === 'female' ? 'female' : 'male';
        syncSegments('sex', state.body.sex);
        refresh();
      });
    });
    $$('.segmented[data-segment="activity"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-value');
        if (!S.ACTIVITY[v]) return;
        state.body.activity = v;
        el.activityHelp.textContent = S.ACTIVITY[v].note;
        syncSegments('activity', v);
        refresh();
      });
    });
    $$('.segmented[data-segment="goal"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-value');
        if (!S.GOAL[v]) return;
        state.body.goal = v;
        el.goalHelp.textContent = S.GOAL[v].note;
        el.targetField.hidden = v === 'keep';
        // 목표와 목표 체중 방향이 어긋나면 기본값으로 맞춰 줍니다.
        var w = state.body.weight;
        var t = state.body.target;
        if (v === 'gain' && t < w - 0.05) state.body.target = clamp(w + 3, 25, 250);
        if (v === 'lose' && t > w + 0.05) state.body.target = clamp(w - 5, 25, 250);
        if (state.body.target !== t) {
          el.inTarget.value = String(state.body.target);
          el.targetBadge.textContent = dec(state.body.target) + 'kg';
          el.inGoalTarget.value = String(state.body.target);
          el.goalTargetBadge.textContent = dec(state.body.target) + 'kg';
        }
        syncSegments('goal', v);
        syncGoalForm();
        refresh();
      });
    });

    el.inAge.addEventListener('input', function () {
      state.body.age = readNum(el.inAge, 32, 10, 100);
      el.ageBadge.textContent = Math.round(state.body.age) + '세';
      syncChips('age', state.body.age);
      refresh();
    });
    $$('.chips [data-age]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.body.age = Number(b.getAttribute('data-age'));
        el.inAge.value = String(state.body.age);
        el.ageBadge.textContent = state.body.age + '세';
        syncChips('age', state.body.age);
        refresh();
      });
    });

    el.inHeight.addEventListener('input', function () {
      state.body.height = readNum(el.inHeight, 170, 100, 250);
      el.heightBadge.textContent = dec(state.body.height) + 'cm';
      syncChips('height', state.body.height);
      refresh();
    });
    $$('.chips [data-height]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.body.height = Number(b.getAttribute('data-height'));
        el.inHeight.value = String(state.body.height);
        el.heightBadge.textContent = dec(state.body.height) + 'cm';
        syncChips('height', state.body.height);
        refresh();
      });
    });

    el.inWeight.addEventListener('input', function () {
      state.body.weight = readNum(el.inWeight, 65, 25, 250);
      el.weightBadge.textContent = dec(state.body.weight) + 'kg';
      syncChips('weight', state.body.weight);
      refresh();
    });
    $$('.chips [data-weight]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.body.weight = Number(b.getAttribute('data-weight'));
        el.inWeight.value = String(state.body.weight);
        el.weightBadge.textContent = dec(state.body.weight) + 'kg';
        syncChips('weight', state.body.weight);
        refresh();
      });
    });

    el.inTarget.addEventListener('input', function () {
      state.body.target = readNum(el.inTarget, state.body.weight, 25, 250);
      el.targetBadge.textContent = dec(state.body.target) + 'kg';
      refresh();
    });
    $$('.chips [data-target]').forEach(function (b) {
      b.addEventListener('click', function () {
        var delta = Number(b.getAttribute('data-target'));
        state.body.target = clamp(state.body.weight + delta, 25, 250);
        el.inTarget.value = String(Math.round(state.body.target * 10) / 10);
        el.targetBadge.textContent = dec(state.body.target) + 'kg';
        if (state.tab === 'goal') {
          el.inGoalTarget.value = String(state.body.target);
          el.goalTargetBadge.textContent = dec(state.body.target) + 'kg';
          syncGoalForm();
        }
        refresh();
      });
    });
    el.shareBmr.addEventListener('click', function () { doShare(bmrShareText()); });
  }

  /* ── 이벤트: 탄단지 ──────────────────────────────────── */
  function setPreset(key) {
    if (!S.PRESET[key]) return;
    state.preset = key;
    if (key !== 'custom') {
      state.ratio = {
        carb: S.PRESET[key].carb,
        protein: S.PRESET[key].protein,
        fat: S.PRESET[key].fat
      };
    }
    el.customRatioBox.hidden = key !== 'custom';
    el.presetHelp.textContent = S.PRESET[key].note;
    syncSegments('preset', key);
    syncMacroForm();
    refresh();
  }

  function bindMacroEvents() {
    $$('.segmented[data-segment="preset"] button').forEach(function (b) {
      b.addEventListener('click', function () { setPreset(b.getAttribute('data-value')); });
    });

    function updateRatio(changed) {
      var vals = {
        carb: readNum(el.inCarb, state.ratio.carb, 0, 100),
        protein: readNum(el.inProtein, state.ratio.protein, 0, 100),
        fat: readNum(el.inFat, state.ratio.fat, 0, 100)
      };
      var others = ['carb', 'protein', 'fat'].filter(function (k) { return k !== changed; });
      var rest = 100 - vals[changed];
      var sumOthers = vals[others[0]] + vals[others[1]];
      if (rest < 0) rest = 0;
      var a, b2;
      if (sumOthers <= 0) {
        a = Math.round(rest / 2);
        b2 = rest - a;
      } else {
        a = Math.round(rest * vals[others[0]] / sumOthers);
        b2 = rest - a;
      }
      var next = {};
      next[changed] = vals[changed];
      next[others[0]] = a;
      next[others[1]] = b2;
      state.ratio = next;
      state.preset = 'custom';
      syncSegments('preset', 'custom');
      el.presetHelp.textContent = S.PRESET.custom.note;
      el.customRatioBox.hidden = false;
      el.inCarb.value = String(next.carb);
      el.inProtein.value = String(next.protein);
      el.inFat.value = String(next.fat);
      refresh();
    }

    el.inCarb.addEventListener('input', function () { updateRatio('carb'); });
    el.inProtein.addEventListener('input', function () { updateRatio('protein'); });
    el.inFat.addEventListener('input', function () { updateRatio('fat'); });
    el.shareMacro.addEventListener('click', function () { doShare(macroShareText()); });
  }

  /* ── 이벤트: 목표 기간 ───────────────────────────────── */
  function bindGoalEvents() {
    el.inGoalTarget.addEventListener('input', function () {
      state.body.target = readNum(el.inGoalTarget, state.body.weight, 25, 250);
      el.goalTargetBadge.textContent = dec(state.body.target) + 'kg';
      el.inTarget.value = String(state.body.target);
      el.targetBadge.textContent = dec(state.body.target) + 'kg';
      refresh();
    });
    $$('.chips [data-goal-target]').forEach(function (b) {
      b.addEventListener('click', function () {
        var delta = Number(b.getAttribute('data-goal-target'));
        state.body.target = clamp(state.body.weight + delta, 25, 250);
        el.inGoalTarget.value = String(Math.round(state.body.target * 10) / 10);
        el.inTarget.value = String(state.body.target);
        el.targetBadge.textContent = dec(state.body.target) + 'kg';
        syncGoalForm();
        refresh();
      });
    });
    $$('.segmented[data-segment="pace"] button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.pace = Number(b.getAttribute('data-value')) || 0.5;
        syncSegments('pace', state.pace);
        refresh();
      });
    });
    el.shareGoal.addEventListener('click', function () { doShare(goalShareText()); });
  }

  function refresh() {
    renderBmr();
    renderMacro();
    renderGoal();
    saveState();
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    el.appVersion.textContent = CFG.version || '1.0.0';
    el.dataDate.textContent = S.DATA_DATE;
    el.dataDate.setAttribute('datetime', S.DATA_DATE);

    syncBodyForm();
    syncMacroForm();
    syncGoalForm();
    bindBodyEvents();
    bindMacroEvents();
    bindGoalEvents();
    initTabs();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();
    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
