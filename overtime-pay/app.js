/*!
 * app.js — 주휴·야간·연장수당 계산기
 * 계산은 calc.js, 수익화 설정은 config.js 로 분리되어 있습니다.
 */
(function () {
  'use strict';

  var D = window.OTCalc;
  var CFG = window.APP_CONFIG || {};
  if (!D) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'otp.state.v1';
  var THEME_KEY = 'otp.theme';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function wonUnit(n) { return nf.format(Math.round(n || 0)) + '원'; }

  /** 결과 카드의 큰 숫자: {main, unit} */
  function amountParts(v) {
    var n = Math.round(Math.abs(v));
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      if (man === 0) return { main: eok + '억', unit: '원' };
      return { main: eok + '억 ' + nf.format(man), unit: '만원' };
    }
    if (n >= 10000) {
      var m = Math.floor(n / 10000);
      var rest = n % 10000;
      if (rest === 0) return { main: nf.format(m), unit: '만원' };
      return { main: nf.format(n), unit: '원' };
    }
    return { main: nf.format(n), unit: '원' };
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function digitsOf(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function moneyValue(v) {
    var d = digitsOf(v);
    if (!d) return 0;
    return parseInt(d, 10) || 0;
  }
  function moneyText(n) { return nf.format(Math.round(n || 0)); }
  function hoursText(v) {
    var n = Math.round(v * 10) / 10;
    return nf.format(n) + '시간';
  }
  function pct1(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return (Math.round(v * 1000) / 10).toFixed(1) + '%';
  }
  function multText(v) {
    if (v === null || v === undefined) return '—';
    return (Math.round(v * 100) / 100).toString() + '배';
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    year: 2027,                       // 2027-01-01: 기본 기준 연도 2027년(최저임금 10,700원)
    wage: D.wageCfg(2027).minWage,
    hoursPerDay: 8,
    daysPerWeek: 5,
    businessSize: 'over5',
    overtimeHours: 0,
    nightHours: 0,
    holidayHours: 0,
    attended: true,
    deduction: 'social',
    dependents: 1,
    children: 0,
    withholdingException: false
  };

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;
    var v;
    v = parseFloat(raw.wage);
    if (isFinite(v) && v >= 0) state.wage = clamp(v, D.LIMITS.wage.min, D.LIMITS.wage.max);
    v = parseFloat(raw.hoursPerDay);
    if (isFinite(v) && v >= 0) state.hoursPerDay = clamp(v, 0, 24);
    v = parseInt(raw.daysPerWeek, 10);
    if (isFinite(v) && v >= 0) state.daysPerWeek = clamp(v, 1, 7);
    if (raw.businessSize === 'under5' || raw.businessSize === 'over5') state.businessSize = raw.businessSize;
    ['overtimeHours', 'nightHours', 'holidayHours'].forEach(function (k) {
      var n = parseFloat(raw[k]);
      if (isFinite(n) && n >= 0) state[k] = clamp(n, 0, 100);
    });
    if (typeof raw.attended === 'boolean') state.attended = raw.attended;
    if (D.DEDUCTION_LABEL[raw.deduction]) state.deduction = raw.deduction;
    v = parseInt(raw.dependents, 10);
    if (isFinite(v) && v >= 0) state.dependents = clamp(v, 0, 10);
    v = parseInt(raw.children, 10);
    if (isFinite(v) && v >= 0) state.children = clamp(v, 0, 10);
    state.withholdingException = !!raw.withholdingException;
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
    el.wage = $('#wage');
    el.minWageBadge = $('#minWageBadge');
    el.hoursPerDay = $('#hoursPerDay');
    el.daysPerWeek = $('#daysPerWeek');
    el.attended = $('#attended');
    el.overtimeHours = $('#overtimeHours');
    el.nightHours = $('#nightHours');
    el.holidayHours = $('#holidayHours');
    el.scheduledText = $('#scheduledText');
    el.holidayHoursText = $('#holidayHoursText');
    el.holidayPayText = $('#holidayPayText');
    el.holidayHelp = $('#holidayHelp');
    el.sizeHelp = $('#sizeHelp');
    el.deductHelp = $('#deductHelp');
    el.socialBox = $('#socialBox');
    el.socialBadge = $('#socialBadge');
    el.dependentsOut = $('#dependentsOut');
    el.childrenOut = $('#childrenOut');

    el.payMain = $('#payMain');
    el.payUnit = $('#payUnit');
    el.paySub = $('#paySub');
    el.payBadge = $('#payBadge');
    el.resultLabel = $('#resultLabel');
    el.eligList = $('#eligList');
    el.statWeekly = $('#statWeekly');
    el.statHoliday = $('#statHoliday');
    el.statNet = $('#statNet');
    el.statHourly = $('#statHourly');
    el.breakTable = $('#breakTable');
    el.breakHint = $('#breakHint');
    el.breakNote = $('#breakNote');
    el.deductBox = $('#deductBox');
    el.deductTitle = $('#deductTitle');
    el.deductTotal = $('#deductTotal');
    el.deductRows = $('#deductRows');
    el.deductNet = $('#deductNet');
    el.insight = $('#insight');
    el.holidayTable = $('#holidayTable');
    el.shareBtn = $('#shareBtn');
    el.sticky = $('#stickyResult');
    el.stickyGross = $('#stickyGross');
    el.stickyNet = $('#stickyNet');
    el.toast = $('#toast');
    el.themeBtn = $('#themeBtn');
    el.themeIcon = $('#themeIcon');
    el.installBtn = $('#installBtn');
    el.promoSection = $('#promoSection');
    el.promoHeading = $('#promoHeading');
    el.promoSub = $('#promoSub');
    el.promoList = $('#promoList');
    el.promoDisclosure = $('#promoDisclosure');
    el.footerDisclosure = $('#footerDisclosure');
    el.appVersion = $('#appVersion');
    el.excInput = $('#inWithholdingException');
    el.excRow = $('#withholdingExceptionRow');
    el.freelanceBtnLabel = $('#freelanceBtnLabel');
    el.headerSub = $('#headerSub');
    el.ruleStrip = $('#ruleStrip');
    el.ruleYear = $('#ruleYear');
    el.ruleMinWage = $('#ruleMinWage');
    el.minWageChip = $('#minWageChip');
    el.wageHelp = $('#wageHelp');
    el.holidayTableHint = $('#holidayTableHint');
    el.holidayTableCaption = $('#holidayTableCaption');
    el.minWageCardTitle = $('#minWageCardTitle');
    el.minWageCardSub = $('#minWageCardSub');
    el.minWageCardCaption = $('#minWageCardCaption');
    el.mwHourly = $('#mwHourly');
    el.mwDaily = $('#mwDaily');
    el.mwMonthly = $('#mwMonthly');
    el.mwProbation = $('#mwProbation');
    el.minWageTip1 = $('#minWageTip1');
  }

  function inputs() {
    return {
      year: state.year,
      hourlyWage: state.wage,
      hoursPerDay: state.hoursPerDay,
      daysPerWeek: state.daysPerWeek,
      businessSize: state.businessSize,
      overtimeHours: state.overtimeHours,
      nightHours: state.nightHours,
      holidayHours: state.holidayHours,
      attended: state.attended,
      deduction: state.deduction,
      dependents: state.dependents,
      children: state.children,
      withholdingException: state.withholdingException
    };
  }

  /* ── 폼 동기화 ───────────────────────────────────────── */
  function dayOptions() {
    var opts = '';
    for (var d = 1; d <= 7; d++) opts += '<option value="' + d + '">주 ' + d + '일</option>';
    return opts;
  }

  function segmentValue(name) {
    var seg = $('.segmented[data-segment="' + name + '"]');
    if (!seg) return null;
    var active = $('button.is-active', seg);
    return active ? active.getAttribute('data-value') : null;
  }

  function setSegment(name, value) {
    var seg = $('.segmented[data-segment="' + name + '"]');
    if (!seg) return;
    $$('button', seg).forEach(function (b) {
      var on = b.getAttribute('data-value') === value;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncWithholdingUi() {
    var y27 = state.year === 2027;
    if (el.freelanceBtnLabel) el.freelanceBtnLabel.textContent = y27 ? '2.2%' : '3.3%';
    var showExc = y27 && state.deduction === 'freelance';
    if (el.excRow) el.excRow.hidden = !showExc;
    if (el.excInput) el.excInput.checked = showExc && !!state.withholdingException;
  }

  function syncForm() {
    if (document.activeElement !== el.wage) el.wage.value = moneyText(state.wage);
    if (document.activeElement !== el.hoursPerDay) el.hoursPerDay.value = state.hoursPerDay;
    el.daysPerWeek.value = String(state.daysPerWeek);
    el.attended.checked = state.attended;
    if (document.activeElement !== el.overtimeHours) el.overtimeHours.value = state.overtimeHours;
    if (document.activeElement !== el.nightHours) el.nightHours.value = state.nightHours;
    if (document.activeElement !== el.holidayHours) el.holidayHours.value = state.holidayHours;

    setSegment('size', state.businessSize);
    setSegment('deduction', state.deduction);
    syncWithholdingUi();

    el.dependentsOut.textContent = state.dependents;
    el.childrenOut.textContent = state.children;
    el.socialBadge.textContent = '본인+' + state.dependents;
    el.socialBadge.classList.toggle('is-on', state.deduction === 'social');
    el.socialBox.hidden = state.deduction !== 'social';

    var weekly = state.hoursPerDay * state.daysPerWeek;
    el.scheduledText.textContent = hoursText(weekly);

    var elig = D.holidayEligibility(weekly, state.attended);
    var hHours = elig.eligible ? D.holidayHoursOf(weekly) : 0;
    el.holidayHoursText.textContent = hoursText(hHours);
    el.holidayPayText.textContent = wonUnit(hHours * state.wage);

    if (elig.enoughHours && elig.attended) {
      el.holidayHelp.innerHTML = '주 <strong>' + hoursText(weekly) + '</strong> · 개근 조건을 채웠습니다. 주휴수당 <strong>' +
        wonUnit(hHours * state.wage) + '</strong>이 주급에 들어갑니다.';
    } else if (!elig.enoughHours) {
      el.holidayHelp.innerHTML = '주 <strong>' + hoursText(weekly) + '</strong>은 15시간 미만이라 <strong>주휴수당이 없습니다</strong>. 하루 더 일하면 조건이 채워집니다.';
    } else {
      el.holidayHelp.innerHTML = '결근이 있는 주는 <strong>주휴수당이 없습니다</strong>. 다음 주를 개근하면 그 주 몫은 받습니다.';
    }

    el.sizeHelp.textContent = state.businessSize === 'under5'
      ? '5인 미만은 법정 가산 의무가 없어 연장·야간·휴일 시간을 1배로 계산합니다.'
      : '5인 이상 사업장은 연장·야간·휴일 가산이 법으로 정해져 있습니다.';

    el.deductHelp.textContent = state.deduction === 'social'
      ? '직장 근로소득: 4대보험 근로자 부담분과 근로소득세를 뺍니다.'
      : (state.deduction === 'freelance'
        ? (state.year === 2027
          ? (state.withholdingException
            ? '2027년 3.3% 예외 업종: 소득세 3% + 지방소득세 0.3% 원천징수(의료보건·보험모집인·방문판매·음료배달).'
            : '2027년 인적용역 원천징수 2.2%(소득세 2% + 지방소득세 0.2%)를 뺍니다. 의료보건·보험모집인·방문판매·음료배달은 3.3% 예외입니다.')
          : '프리랜서·사업소득 3.3% 원천징수(소득세 3% + 지방소득세 0.3%)를 뺍니다.')
        : '세전 금액 그대로 받는 경우입니다. 일용·단기·현금 지급에 씁니다.');

    $$('.chips [data-wage]').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-wage')) === state.wage);
    });

    var belowMin = state.wage < D.wageCfg(state.year).minWage;
    var W = D.wageCfg(state.year);
    el.minWageBadge.textContent = belowMin
      ? '최저임금보다 ' + wonUnit(W.minWage - state.wage) + ' 낮음'
      : state.year + ' 최저임금 ' + won(W.minWage) + '원';
    el.minWageBadge.classList.toggle('is-warn', belowMin);
  }

  /* ── 결과 렌더 ───────────────────────────────────────── */
  function renderEligibility(dt) {
    var items = [];
    var e = dt.eligibility;
    items.push({
      state: e.enoughHours ? 'pass' : 'fail',
      name: '주 15시간 이상',
      note: '주 소정근로 ' + hoursText(dt.weeklyScheduled) + ' (4주 평균)'
    });
    items.push({
      state: e.attended ? 'pass' : 'fail',
      name: '소정근로일 개근',
      note: e.attended ? '이번 주 결근 없음' : '결근이 있어 이번 주는 없음'
    });
    if (dt.input.overtimeHours || dt.input.nightHours || dt.input.holidayHours) {
      items.push({
        state: dt.input.over5 ? 'pass' : 'neutral',
        name: '가산수당 ' + (dt.input.over5 ? '적용' : '없음'),
        note: dt.input.over5 ? '5인 이상 · 연장·야간·휴일 가산' : '5인 미만 · 법정 가산 의무 없음'
      });
    }
    el.eligList.innerHTML = items.map(function (it) {
      var mark = it.state === 'pass' ? '✓' : (it.state === 'fail' ? '✕' : '–');
      return '<li class="elig-item is-' + it.state + '">' +
        '<span class="elig-mark" aria-hidden="true">' + mark + '</span>' +
        '<span class="elig-body"><span class="elig-name">' + it.name + '</span>' +
        '<span class="elig-note">' + it.note + '</span></span></li>';
    }).join('');
  }

  function renderBreakdown(dt) {
    var rows = [];
    var r = dt.rows;
    function row(label, hours, mult, amount, opts) {
      opts = opts || {};
      rows.push('<tr class="' + (opts.cls || '') + '">' +
        '<th scope="row">' + label + (opts.sub ? '<small>' + opts.sub + '</small>' : '') + '</th>' +
        '<td>' + (hours === null ? '—' : (hours ? hoursText(hours) : '—')) + '</td>' +
        '<td>' + (mult === null ? '—' : multText(mult)) + '</td>' +
        '<td><b>' + won(amount) + '</b></td></tr>');
    }

    row('기본급', r.base.hours, 1, r.base.amount, { sub: '소정근로 ' + hoursText(dt.weeklyScheduled) });
    row('주휴수당', r.holiday.hours, 1, r.holiday.amount, {
      sub: dt.eligibility.eligible ? '주 40시간 비례' : '지급 조건 미충족'
    });
    if (dt.input.overtimeHours) {
      row('연장근로', r.overtime.hours, r.overtime.multiplier, r.overtime.amount, {
        sub: dt.input.over5 ? '가산 50%' : '가산 없음(5인 미만)'
      });
    }
    if (dt.input.nightHours) {
      row('야간근로', r.night.hours, r.night.multiplier, r.night.amount, {
        sub: dt.input.over5 ? '가산 50%만' : '가산 없음(5인 미만)'
      });
    }
    if (dt.input.holidayHours) {
      row('휴일근로', r.holidayWork.hours, null, r.holidayWork.amount, {
        sub: dt.input.holidayHours > 8 ? '8시간 초과분은 2배' : '8시간 이내 1.5배'
      });
    }
    rows.push('<tr class="is-total"><th scope="row">주급 합계</th><td>' + hoursText(dt.weeklyHours) +
      '</td><td>—</td><td><b>' + won(dt.weekly.total) + '</b></td></tr>');
    rows.push('<tr><th scope="row">월 환산<small>× 4.3452주</small></th><td>—</td><td>—</td><td><b>' +
      won(dt.monthlyGross) + '</b></td></tr>');
    el.breakTable.tBodies[0].innerHTML = rows.join('');
    el.breakHint.textContent = '시급 ' + won(dt.input.hourlyWage) + '원';
  }

  function renderDeduction(dt) {
    var ded = dt.deduction;
    el.deductTitle.textContent = ded.mode === 'none' ? '공제 없음 (세전 그대로)'
      : (ded.mode === 'freelance' ? (ded.label || '3.3%') + ' 원천징수' : '4대보험·소득세 공제');

    if (ded.mode === 'none') {
      el.deductTotal.textContent = '0원';
      el.deductRows.innerHTML = '<p class="deduct-row is-zero"><span>떼는 금액이 없습니다</span><b>세전 = 세후</b></p>';
      el.deductNet.textContent = wonUnit(dt.monthlyGross);
      return;
    }

    el.deductTotal.textContent = '-' + wonUnit(ded.total);
    el.deductRows.innerHTML = (ded.detail || []).map(function (d) {
      return '<div class="deduct-row' + (d.amount ? '' : ' is-zero') + '"><span>' + d.label +
        '</span><b>' + wonUnit(d.amount) + '</b></div>';
    }).join('');
    el.deductNet.textContent = wonUnit(dt.net.monthly);
  }

  function insightFor(dt) {
    var out = [];
    var f = dt.flags;

    if (f.belowMinimumWage) {
      out.push({ cls: 'is-warn', html: '시급이 ' + dt.year + '년 최저임금 <strong>' + won(dt.minWage.base) + '원</strong>보다 <strong>' +
        won(dt.minWage.base - dt.input.hourlyWage) + '원</strong> 낮습니다. 수습 3개월 이내(' + won(dt.minWage.probation) + '원)가 아니라면 최저임금법 위반입니다.' });
    }
    if (f.noHolidayShortHours) {
      out.push({ cls: 'is-warn', html: '주 소정근로 <strong>' + hoursText(dt.weeklyScheduled) + '</strong>은 15시간 미만이라 주휴수당이 없습니다. 주휴 포함 시급이 ' +
        won(dt.input.hourlyWage) + '원 그대로입니다.' });
    } else if (f.noHolidayAbsent) {
      out.push({ cls: 'is-warn', html: '결근이 있는 주라 이번 주 <strong>주휴수당 ' + wonUnit(D.holidayHoursOf(dt.weeklyScheduled) * dt.input.hourlyWage) +
        '</strong>이 빠졌습니다. 다음 주 개근하면 다시 생깁니다.' });
    }
    if (f.noPremiumSmallBusiness) {
      var w = dt.input.hourlyWage;
      var gain = (dt.input.overtimeHours + dt.input.nightHours) * w * 0.5 +
        Math.min(dt.input.holidayHours, 8) * w * 0.5 +
        Math.max(0, dt.input.holidayHours - 8) * w;
      out.push({ cls: 'is-warn', html: '5인 미만 사업장이라 연장·야간·휴일 <strong>가산수당이 붙지 않습니다</strong>. 같은 시간을 5인 이상에서 일하면 주 ' +
        wonUnit(Math.round(gain)) + '을 더 받습니다.' });
    }
    if (f.shortHoursNoInsurance) {
      out.push({ cls: 'is-warn', html: '월 근로시간이 <strong>' + hoursText(Math.round(dt.monthlyHours)) + '</strong>으로 60시간 미만입니다. 이런 초단시간 근로자는 4대보험 가입 대상이 아닐 수 있어 3.3%로 처리되는 경우가 많습니다.' });
    }
    if (f.over52Hours) {
      out.push({ cls: 'is-warn', html: '주 근로시간이 <strong>' + hoursText(dt.weeklyHours) + '</strong>입니다. 5인 이상 사업장은 연장근로가 주 12시간을 넘을 수 없으니 근로계약을 확인하세요.' });
    }
    if (!out.length) {
      if (dt.input.deduction === 'social' && dt.deduction.tax) {
        out.push({ cls: 'is-ok', html: '월 <strong>' + wonUnit(dt.monthlyGross) + '</strong>에서 공제 <strong>' + wonUnit(dt.net.monthlyDeduction) +
          '</strong>(' + pct1(dt.net.rate) + ')을 빼면 <strong>' + wonUnit(dt.net.monthly) + '</strong>입니다. 세후 실질 시급은 ' +
          wonUnit(dt.effectiveHourly) + '입니다.' });
      } else {
        out.push({ cls: '', html: '주휴 포함 환산시급은 <strong>' + wonUnit(dt.equivalentHourly) + '</strong>입니다. 시급 ' +
          won(dt.input.hourlyWage) + '원에 주휴 ' + won(dt.equivalentHourly - dt.input.hourlyWage) + '원이 더해진 값입니다.' });
      }
    }
    return out[0];
  }

  function syncYearUi() {
    $$('[data-year-btn]').forEach(function (btn) {
      var on = Number(btn.getAttribute('data-year-btn')) === state.year;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var W = D.wageCfg(state.year);
    var Y = state.year;
    var note = $('#yearNote');
    if (note) {
      note.innerHTML = Y === 2027
        ? '2027년 적용 최저임금 <strong>' + nf.format(W.minWage) + '원</strong>(월 209시간 ' + nf.format(W.monthly) + '원) · 수습 감액 ' + nf.format(W.probation) + '원. 1월분부터 국민연금 10%·장기요양 0.9994%, 인적용역 원천징수 2.2%(예외 3.3%)도 함께 반영됩니다.'
        : '2026년 적용 최저임금 <strong>' + nf.format(W.minWage) + '원</strong>(월 209시간 ' + nf.format(W.monthly) + '원) 기준입니다. 2027년은 <strong>10,700원</strong>으로, 위 연도를 2027로 바꾸면 바로 계산됩니다.';
    }
    // 헤더 부제 · 상단 요약 스트립
    if (el.headerSub) el.headerSub.textContent = Y + ' 최저시급 ' + nf.format(W.minWage) + '원 · 주휴·야간·휴일';
    if (el.ruleStrip) el.ruleStrip.setAttribute('aria-label', Y + '년 기준 요약');
    if (el.ruleYear) el.ruleYear.textContent = String(Y);
    if (el.ruleMinWage) el.ruleMinWage.textContent = nf.format(W.minWage) + '원';
    // 시급 입력칸 아래 도움말
    if (el.wageHelp) {
      el.wageHelp.innerHTML = Y + '년 법정 최저임금 <strong>' + nf.format(W.minWage) + '원</strong> · 월 209시간 기준 ' +
        nf.format(W.monthly) + '원. 수습 3개월 이내는 10% 감액(' + nf.format(W.probation) + '원)도 가능합니다.';
    }
    // 빠른 선택 첫 칩
    if (el.minWageChip) {
      el.minWageChip.setAttribute('data-wage', String(W.minWage));
      el.minWageChip.textContent = '최저 ' + nf.format(W.minWage);
    }
    // 최저임금 기준표 카드
    if (el.minWageCardTitle) el.minWageCardTitle.textContent = Y + '년 최저임금과 주휴수당';
    if (el.minWageCardSub) {
      el.minWageCardSub.textContent = Y === 2027
        ? '고용노동부 고시 제2026-60호 · 2027년 1월 1일~12월 31일 적용'
        : '고용노동부 고시 제2025-47호 · 2026년 1월 1일~12월 31일 적용';
    }
    if (el.minWageCardCaption) el.minWageCardCaption.textContent = Y + '년 최저임금';
    if (el.mwHourly) el.mwHourly.textContent = nf.format(W.minWage) + '원';
    if (el.mwDaily) el.mwDaily.textContent = nf.format(W.daily8) + '원';
    if (el.mwMonthly) el.mwMonthly.textContent = nf.format(W.monthly) + '원';
    if (el.mwProbation) el.mwProbation.textContent = nf.format(W.probation) + '원';
    if (el.minWageTip1) {
      var incl = Math.round(W.minWage * 1.2);
      var minTxt = nf.format(W.minWage);
      el.minWageTip1.innerHTML = '<strong>주휴수당은 최저임금 비교에서 빠집니다.</strong> 유급휴일에 대한 임금이라 소정근로 시급과 따로 봅니다. 시급이 ' +
        minTxt + '원이면 주휴수당은 더 받아야 하고, ‘주휴 포함 시급 ' + nf.format(incl) + '원’처럼 적은 계약은 ' +
        nf.format(incl) + '원을 1.2로 나눈 기본시급이 ' + minTxt + '원 이상이면 적법합니다.';
    }
    renderHolidayTable();
  }

  function renderResult() {
    var dt = D.calc(inputs());
    syncYearUi();

    var parts = amountParts(dt.monthlyGross);
    el.payMain.textContent = parts.main;
    el.payUnit.textContent = parts.unit;
    var amountNode = el.payMain.parentNode;
    if (amountNode) amountNode.classList.toggle('is-long', parts.main.length >= 7);
    el.resultLabel.textContent = '월 예상 급여 (세전)';
    el.paySub.textContent = '주 ' + hoursText(dt.weeklyScheduled) + ' · 시급 ' + won(dt.input.hourlyWage) + '원 · 월 4.3452주';
    el.payBadge.textContent = dt.eligibility.eligible ? '주휴 포함' : '주휴 없음';
    el.payBadge.setAttribute('data-tier', dt.eligibility.eligible ? '1' : '3');

    renderEligibility(dt);
    el.statWeekly.textContent = wonUnit(dt.weekly.total);
    el.statHoliday.textContent = wonUnit(dt.weekly.holidayPay);
    el.statNet.textContent = wonUnit(dt.net.monthly);
    el.statHourly.textContent = wonUnit(dt.equivalentHourly);

    renderBreakdown(dt);
    renderDeduction(dt);

    var ins = insightFor(dt);
    el.insight.className = 'insight' + (ins.cls ? ' ' + ins.cls : '');
    el.insight.innerHTML = ins.html;

    el.stickyGross.textContent = wonUnit(dt.monthlyGross);
    el.stickyNet.textContent = wonUnit(dt.net.monthly);
    el.sticky.hidden = false;
    document.body.classList.add('has-sticky');

    syncForm();
    saveState();
  }

  function renderHolidayTable() {
    var W = D.wageCfg(state.year);
    var wage = state.wage || W.minWage;
    var list = [15, 20, 25, 30, 35, 40];
    var body = list.map(function (h) {
      var hh = D.holidayHoursOf(h);
      var pay = Math.round(hh * wage);
      return '<tr><th scope="row">' + h + '시간</th><td>' + (Math.round(hh * 10) / 10) + '시간</td><td>' + won(pay) +
        '</td><td>' + won(Math.round(pay * D.RULES.weekly.weeksPerMonth)) + '</td></tr>';
    }).join('');
    el.holidayTable.tBodies[0].innerHTML = body;
    var isMin = wage === W.minWage;
    if (el.holidayTableHint) el.holidayTableHint.textContent = isMin ? state.year + ' 최저시급' : '시급 ' + nf.format(wage) + '원';
    if (el.holidayTableCaption) {
      el.holidayTableCaption.textContent = isMin
        ? state.year + '년 최저시급 ' + nf.format(W.minWage) + '원 기준 주휴수당'
        : '시급 ' + nf.format(wage) + '원 기준 주휴수당';
    }
  }

  /* ── 공유 ─────────────────────────────────────────────── */
  function shareUrl() {
    var url = ((CFG && CFG.siteUrl) || '').trim();
    if (url && /^https?:\/\//.test(url)) return url.replace(/\/?$/, '/');
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return location.origin + location.pathname;
    }
    return '';
  }

  function shareText() {
    var dt = D.calc(inputs());
    var lines = [
      '⏰ 주휴·연장수당 정리 (' + dt.year + ' 최저시급 ' + nf.format(dt.minWage.base) + '원)',
      '· 시급 ' + won(dt.input.hourlyWage) + '원 · 주 ' + hoursText(dt.weeklyScheduled) + ' (' + dt.input.daysPerWeek + '일 × ' + dt.input.hoursPerDay + '시간)' +
        ' · ' + dt.input.businessSizeLabel,
      '· 주휴수당 ' + won(dt.weekly.holidayPay) + '원 (주휴 ' + hoursText(dt.holidayHours) + ')',
      '· 주급 세전 ' + won(dt.weekly.total) + '원 → 월 세전 ' + won(dt.monthlyGross) + '원',
      '· ' + dt.deduction.label + ' 공제 ' + won(dt.net.monthlyDeduction) + '원 → 월 실수령 ' + won(dt.net.monthly) + '원',
      '· 주휴 포함 환산시급 ' + won(dt.equivalentHourly) + '원'
    ];
    if (dt.input.overtimeHours || dt.input.nightHours || dt.input.holidayHours) {
      lines.push('· 추가근로 연장 ' + dt.input.overtimeHours + 'h · 야간 ' + dt.input.nightHours + 'h · 휴일 ' + dt.input.holidayHours + 'h');
    }
    var url = shareUrl();
    if (url) lines.push('', '주휴·연장수당 계산기 → ' + url);
    return lines.join('\n');
  }

  function copyText(text) {
    if (!text) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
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

  var toastTimer = null;
  function toast(message) {
    clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  function doShare() {
    copyText(shareText()).then(function () {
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
    var ads = (CFG && CFG.adsense) || {};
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
    var coupang = (CFG && CFG.coupang) || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '야근하는 날, 라면과 생수';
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

  /* ── 이벤트 ───────────────────────────────────────────── */
  function bindEvents() {
    (function () {
      var btns = $$('[data-year-btn]');
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var nextYear = Number(btn.getAttribute('data-year-btn')) === 2027 ? 2027 : 2026;
          if (nextYear === state.year) return;
          // 시급이 지금 연도의 최저임금이면 새 연도 최저임금으로 함께 옮긴다(직접 넣은 시급은 유지)
          if (state.wage === D.wageCfg(state.year).minWage) state.wage = D.wageCfg(nextYear).minWage;
          state.year = nextYear;
          renderResult();
          saveState();
        });
      });
    })();

    if (el.excInput) {
      el.excInput.addEventListener('change', function () {
        state.withholdingException = !!el.excInput.checked;
        renderResult();
      });
    }

    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button') : null;
        if (!btn || !seg.contains(btn)) return;
        var name = seg.getAttribute('data-segment');
        var value = btn.getAttribute('data-value');

        if (name === 'size') {
          state.businessSize = value === 'under5' ? 'under5' : 'over5';
        } else if (name === 'deduction') {
          if (D.DEDUCTION_LABEL[value]) state.deduction = value;
        } else {
          return;
        }
        renderResult();
      });
    });

    el.wage.addEventListener('input', function () {
      state.wage = clamp(moneyValue(el.wage.value), D.LIMITS.wage.min, D.LIMITS.wage.max);
      renderResult();
    });
    el.wage.addEventListener('focus', function () {
      el.wage.value = state.wage ? digitsOf(state.wage) : '';
      // 탭해서 바로 덮어쓸 수 있게 전체 선택(금액 입력칸의 일반적인 동작)
      try { el.wage.select(); } catch (e) { /* 무시 */ }
    });
    el.wage.addEventListener('blur', function () {
      if (!state.wage) state.wage = D.wageCfg(state.year).minWage;
      el.wage.value = moneyText(state.wage);
    });

    $$('.chips [data-wage]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.wage = Number(b.getAttribute('data-wage'));
        el.wage.value = moneyText(state.wage);
        renderResult();
      });
    });

    el.hoursPerDay.addEventListener('input', function () {
      var v = parseFloat(String(el.hoursPerDay.value).replace(/[^0-9.]/g, ''));
      if (!isFinite(v)) v = 0;
      state.hoursPerDay = clamp(Math.round(v * 10) / 10, 0, 24);
      renderResult();
    });
    el.hoursPerDay.addEventListener('blur', function () {
      if (!state.hoursPerDay) state.hoursPerDay = 8;
      el.hoursPerDay.value = state.hoursPerDay;
    });

    el.daysPerWeek.addEventListener('change', function () {
      state.daysPerWeek = clamp(parseInt(el.daysPerWeek.value, 10) || 5, 1, 7);
      renderResult();
    });

    el.attended.addEventListener('change', function () {
      state.attended = el.attended.checked;
      renderResult();
    });

    [['overtimeHours', 'overtimeHours'], ['nightHours', 'nightHours'], ['holidayHours', 'holidayHours']]
      .forEach(function (pair) {
        var node = el[pair[0]];
        var key = pair[1];
        node.addEventListener('input', function () {
          var v = parseFloat(String(node.value).replace(/[^0-9.]/g, ''));
          if (!isFinite(v)) v = 0;
          state[key] = clamp(Math.round(v * 10) / 10, 0, 100);
          renderResult();
        });
        node.addEventListener('blur', function () {
          node.value = state[key];
        });
      });

    $$('.stepper [data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-step');
        var delta = Number(b.getAttribute('data-delta')) || 0;
        var max = key === 'dependents' ? 10 : 10;
        state[key] = clamp((state[key] || 0) + delta, 0, max);
        renderResult();
      });
    });

    el.shareBtn.addEventListener('click', doShare);
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function boot() {
    cacheEls();
    loadState();
    el.daysPerWeek.innerHTML = dayOptions();
    if (CFG.version && el.appVersion) el.appVersion.textContent = CFG.version;
    el.daysPerWeek.value = String(state.daysPerWeek);
    renderHolidayTable();
    bindEvents();
    syncForm();
    renderResult();
    initTheme();
    initAds();
    initPromo();
    initInstall();
    initSW();

    // 시급을 바꾸면 주휴수당 표도 같이 갱신
    var tableTimer = null;
    var refreshTable = function () {
      clearTimeout(tableTimer);
      tableTimer = setTimeout(renderHolidayTable, 220);
    };
    el.wage.addEventListener('input', refreshTable);
    $$('.chips [data-wage]').forEach(function (b) { b.addEventListener('click', refreshTable); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
