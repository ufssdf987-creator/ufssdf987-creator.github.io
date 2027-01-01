/*!
 * app.js — 공항 주차요금 계산기 & 장기주차 vs 택시·버스 비교 화면 (112호 /parking-fee/)
 * 계산은 calc.js(ParkingFeeCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳(키 parkingFee.v1 · 설정값만). 서버 전송 없음.
 */
(function () {
  'use strict';

  var CFG = window.PARKING_FEE_CONFIG || {};
  var PF = window.ParkingFeeCalc;
  if (!PF) return;

  var KEY = CFG.storageKey || 'parkingFee.v1';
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
  function todayKey() { return PF.kstKey(Date.now()); }

  /* ── 상태 ───────────────────────────────────────────────── */
  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return PF.sanitizeState(JSON.parse(raw));
    } catch (e) { /* 저장소를 못 읽으면 기본값 */ }
    return PF.defaultState();
  }

  var state = loadState();
  var ui = { vehicle: state.vehicle || 'small' };
  var last = { parking: null };

  function saveState() {
    try {
      var s = PF.sanitizeState({
        lot: $('lotSel').value,
        vehicle: ui.vehicle,
        discount: $('discSel').value,
        custom: {
          freeMin: $('customFree').value, baseFee: $('customBase').value,
          unitFee: $('customUnit').value, dayMax: $('customMax').value
        },
        people: $('peopleCount').value,
        taxiOneWay: $('taxiFare').value,
        busOneWay: $('busFare').value
      });
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) { /* 저장 실패 무시 */ }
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

  /* ── 공통 그리기 도우미 ─────────────────────────────────── */
  function paintPressed(box, attr, val) {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('[' + attr + ']'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute(attr) === val ? 'true' : 'false');
    });
  }
  function showErr(id, msg) {
    var el = $(id);
    if (!el) return;
    if (msg) { el.textContent = msg; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }
  function clearErrs(ids) { ids.forEach(function (id) { showErr(id, ''); }); }

  var CALC_ERRS = ['lotErr', 'vehicleErr', 'entryDateErr', 'entryTimeErr', 'exitDateErr', 'exitTimeErr',
    'customFreeErr', 'customBaseErr', 'customUnitErr', 'customMaxErr'];
  var CMP_ERRS = ['cmpPeopleErr', 'cmpTaxiErr', 'cmpBusErr'];

  /* ══════════════════════════════════════════════════════════
   * 선택 상자 · 빠른 선택 · 직접 입력
   * ══════════════════════════════════════════════════════════ */
  function renderLotSelect() {
    var sel = $('lotSel');
    if (!sel) return;
    function opts(airport) {
      return PF.LOTS.filter(function (l) { return l.airport === airport; }).map(function (l) {
        return '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>';
      }).join('');
    }
    sel.innerHTML =
      '<optgroup label="인천국제공항">' + opts('icn') + '</optgroup>' +
      '<optgroup label="김포국제공항">' + opts('gmp') + '</optgroup>' +
      '<optgroup label="직접 입력">' + opts('custom') + '</optgroup>';
    sel.value = state.lot;
  }

  function renderDiscSelect() {
    var sel = $('discSel');
    if (!sel) return;
    var list = (CFG.discounts && CFG.discounts.length) ? CFG.discounts : [
      { key: 'none', label: '해당 없음 (감면 없음)', rate: 0 },
      { key: 'compact', label: '경차 (50%)', rate: 50 },
      { key: 'eco12', label: '저공해 자동차 1·2종 (50%)', rate: 50 },
      { key: 'eco3', label: '저공해 자동차 3종 (20%)', rate: 20 },
      { key: 'multi', label: '다자녀 가구 (50%)', rate: 50 },
      { key: 'merit', label: '장애인·국가유공자 등 (50%)', rate: 50 }
    ];
    sel.innerHTML = list.map(function (d) {
      return '<option value="' + esc(d.key) + '">' + esc(d.label) + '</option>';
    }).join('');
    sel.value = PF.DISCOUNT_RATES[state.discount] !== undefined ? state.discount : 'none';
  }

  var QUICK_DAYS = [1, 2, 3, 5, 7];

  function renderDurationQuick() {
    var box = $('durationQuick');
    if (!box) return;
    box.innerHTML = QUICK_DAYS.map(function (d) {
      return '<button type="button" class="chip-btn" data-days="' + d + '" aria-pressed="false" aria-label="' + d + '일 뒤 같은 시각 출차">' + d + '일</button>';
    }).join('');
  }
  function syncDurationQuick() {
    var box = $('durationQuick');
    if (!box) return;
    var entryDate = $('entryDate').value, entryTime = $('entryTime').value;
    var exitDate = $('exitDate').value, exitTime = $('exitTime').value;
    Array.prototype.forEach.call(box.querySelectorAll('[data-days]'), function (b) {
      var d = Number(b.getAttribute('data-days'));
      var want = PF.addDays(entryDate, d);
      var on = !!want && exitDate === want && exitTime === entryTime;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncLotInfo() {
    var lot = PF.lotById($('lotSel').value) || PF.LOTS[0];
    $('lotSub').textContent = lot.sub;
    $('customBox').hidden = lot.id !== 'custom';
    if (lot.id === 'custom') $('customLabel').textContent = '직접 입력 요금표 · ' + lot.sub;
  }

  /* ══════════════════════════════════════════════════════════
   * 1) 주차요금 결과 그리기
   * ══════════════════════════════════════════════════════════ */
  function blockRows(res) {
    var rows = [];
    if (res.freeApplied) {
      rows.push('<li class="break-item is-free"><span class="bi-main">최초 ' + esc(res.freeMin) + '분 무료<small>주차 시간 ' + esc(res.durationText) + ' · 무료 시간 이내</small></span><b>0원</b></li>');
      return rows.join('');
    }
    res.blocks.forEach(function (b) {
      var main, small, fee;
      if (res.gmp) {
        main = b.index + '일차 · ' + esc(b.rateLabel);
        small = (b.isFull ? '24시간' : esc(PF.durationText(b.minutes))) + ' · ' + esc(b.startKey) + ' (' + esc(b.weekday) + ') 시작';
      } else {
        main = b.index + '일차 · ' + (b.isFull ? '24시간' : esc(PF.durationText(b.minutes)));
        small = esc(b.startKey) + ' (' + esc(b.weekday) + ') ' + (b.index === 1 ? '시작 · 기본요금 포함' : '시작 · 남은 시간');
      }
      fee = esc(PF.won(b.fee));
      rows.push('<li class="break-item"><span class="bi-main">' + main + '<small>' + small + '</small></span><b>' + fee + '</b></li>');
    });
    if (res.discountAmount > 0) {
      rows.push('<li class="break-item is-disc"><span class="bi-main">' + esc(res.discountLabel) + ' 감면<small>합계 ' + esc(PF.won(res.baseTotal)) + ' × ' + res.discountRate + '%</small></span><b>−' + esc(PF.won(res.discountAmount)) + '</b></li>');
    }
    return rows.join('');
  }

  function renderAltHint(input, res) {
    var el = $('altHint');
    if (!el) return;
    var alt = PF.incheonAlt(input);
    if (!alt.ok) { el.hidden = true; el.innerHTML = ''; return; }
    var diff = alt.pay - res.pay;
    var text;
    if (diff > 0) {
      text = '같은 조건에서 <b>' + esc(alt.lotName) + '</b>은 ' + esc(PF.won(alt.pay)) + '으로 지금보다 ' + esc(PF.won(diff)) + ' 더 비싸요.';
    } else if (diff < 0) {
      text = '같은 조건에서 <b>' + esc(alt.lotName) + '</b>은 ' + esc(PF.won(alt.pay)) + '으로 지금보다 ' + esc(PF.won(-diff)) + ' 더 저렴해요. 주차장을 바꿔 보세요.';
    } else {
      text = '같은 조건에서 <b>' + esc(alt.lotName) + '</b>도 ' + esc(PF.won(alt.pay)) + '으로 같아요.';
    }
    el.innerHTML = text;
    el.hidden = false;
  }

  function paintParking(res) {
    if (!res.ok) {
      $('payLabel').textContent = '예상 주차요금';
      $('payBig').textContent = '—';
      $('payUnit').textContent = '';
      $('payMeta').textContent = '입력값을 확인해 주세요';
      $('payBreak').innerHTML = '';
      $('payNote').textContent = '';
      $('altHint').hidden = true;
      $('cmpPark').textContent = '내 차 주차 예상 요금: 주차 계산 결과가 아직 없어요';
      return;
    }
    $('payLabel').textContent = '예상 주차요금 · ' + res.lotName + (res.lot === 'custom' ? '' : ' · ' + res.vehicleLabel);
    $('payBig').textContent = PF.comma(res.pay);
    $('payUnit').textContent = '원';
    $('payMeta').textContent = res.lotShort + ' · ' + res.durationText + ' (' + PF.comma(res.totalMin) + '분) · ' +
      (res.discountRate ? res.discountLabel : '감면 없음');
    $('payBreak').innerHTML = blockRows(res);
    var note;
    if (res.freeApplied) {
      note = '주차 시간 ' + res.durationText + ' · 최초 ' + res.freeMin + '분 무료라 <b>0원</b>이에요.';
    } else {
      note = '24시간 구간 합계 <b>' + PF.won(res.baseTotal) + '</b>' +
        (res.discountAmount > 0 ? ' − 감면 <b>' + PF.won(res.discountAmount) + '</b>' : '') +
        ' = 결제 예상 <b>' + PF.won(res.pay) + '</b>';
    }
    $('payNote').innerHTML = note;
    $('cmpPark').textContent = '내 차 주차 예상 요금: ' + PF.won(res.pay) + ' (' + res.lotShort + ' · ' + res.durationText + (res.discountRate ? ' · ' + res.discountLabel : '') + ')';
  }

  /* ══════════════════════════════════════════════════════════
   * 2) 택시·버스 비교 그리기
   * ══════════════════════════════════════════════════════════ */
  function winCardHtml(opts, winnerKeys, diffs, isErr) {
    return opts.map(function (o) {
      var has = o.total !== null && o.total !== undefined;
      var isWin = has && winnerKeys.indexOf(o.key) !== -1;
      var cls = 'win-card' + (isWin ? ' is-win' : '') + (has ? '' : ' is-off');
      var badge = isWin ? (winnerKeys.length > 1 ? '공동 최저' : '최저') : (has ? '차액' : '미입력');
      var amount = has ? esc(PF.comma(o.total)) + '<small>원</small>' : '—';
      var diff;
      if (!has) diff = isErr ? '입력 확인' : '요금 입력';
      else if (isWin) diff = '가장 저렴';
      else diff = '+' + esc(PF.won(diffs[o.key]));
      return '<article class="' + cls + '" data-opt="' + esc(o.key) + '">' +
        '<div class="win-head"><span class="win-name">' + esc(o.label) + '</span><span class="win-badge">' + badge + '</span></div>' +
        '<strong class="win-amount">' + amount + '</strong>' +
        '<span class="win-diff">' + diff + '</span>' +
        '<span class="win-sub">' + esc(o.detail) + '</span>' +
        '</article>';
    }).join('');
  }

  function paintCompare(parkingPay) {
    clearErrs(CMP_ERRS);
    var res = PF.compareTrips({
      parkingPay: parkingPay,
      people: $('peopleCount').value,
      taxiOneWay: $('taxiFare').value,
      busOneWay: $('busFare').value
    });
    if (!res.ok) {
      if (res.field === 'people') showErr('cmpPeopleErr', res.error);
      else if (res.field === 'taxi') showErr('cmpTaxiErr', res.error);
      else if (res.field === 'bus') showErr('cmpBusErr', res.error);
      var peopleN = Number(String($('peopleCount').value).replace(/[^\d]/g, '')) || 1;
      var fallback = [
        { key: 'car', label: PF.COMPARE_LABELS.car, total: (typeof parkingPay === 'number' ? parkingPay : null), detail: '위에서 계산한 주차 예상 요금(감면 반영)' },
        { key: 'taxi', label: PF.COMPARE_LABELS.taxi, total: null, detail: '택시 편도 예상 요금을 넣으면 계산해요' },
        { key: 'bus', label: PF.COMPARE_LABELS.bus, total: null, detail: '1인 편도 ' + peopleN + '명 기준 · 요금을 넣으면 계산해요' }
      ];
      $('winCards').innerHTML = winCardHtml(fallback, parkingPay !== null ? ['car'] : [], {}, true);
      $('winLine').textContent = res.error;
      return;
    }
    $('winCards').innerHTML = winCardHtml(res.options, res.winnerKeys, res.diffs, false);
    $('winLine').textContent = res.line;
  }

  /* ══════════════════════════════════════════════════════════
   * 전체 다시 그리기
   * ══════════════════════════════════════════════════════════ */
  function currentInput() {
    return {
      lot: $('lotSel').value, vehicle: ui.vehicle,
      entryDate: $('entryDate').value, entryTime: $('entryTime').value,
      exitDate: $('exitDate').value, exitTime: $('exitTime').value,
      discount: $('discSel').value,
      custom: {
        freeMin: $('customFree').value, baseFee: $('customBase').value,
        unitFee: $('customUnit').value, dayMax: $('customMax').value
      }
    };
  }

  function render() {
    clearErrs(CALC_ERRS);
    syncLotInfo();
    syncDurationQuick();
    var input = currentInput();
    var res = PF.calcParking(input);
    if (!res.ok) {
      var map = {
        lot: 'lotErr', vehicle: 'vehicleErr', entryDate: 'entryDateErr', entryTime: 'entryTimeErr',
        exitDate: 'exitDateErr', exitTime: 'exitTimeErr', customFree: 'customFreeErr',
        customBase: 'customBaseErr', customUnit: 'customUnitErr', customMax: 'customMaxErr'
      };
      showErr(map[res.field] || 'lotErr', res.error);
      last.parking = null;
      paintParking(res);
      paintCompare(null);
      return;
    }
    last.parking = res;
    paintParking(res);
    renderAltHint(input, res);
    paintCompare(res.pay);
    saveState();
  }

  /* ══════════════════════════════════════════════════════════
   * 이벤트
   * ══════════════════════════════════════════════════════════ */
  function bindEvents() {
    ['lotSel', 'entryDate', 'entryTime', 'exitDate', 'exitTime', 'discSel',
      'customFree', 'customBase', 'customUnit', 'customMax'].forEach(function (id) {
      $(id).addEventListener('input', render);
      $(id).addEventListener('change', render);
    });
    ['peopleCount', 'taxiFare', 'busFare'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        render();
        saveState();
      });
      $(id).addEventListener('change', function () {
        render();
        saveState();
      });
    });
    ['lotSel', 'discSel'].forEach(function (id) {
      $(id).addEventListener('change', saveState);
    });
    $('vehicleSeg').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-vehicle]');
      if (!b) return;
      ui.vehicle = b.getAttribute('data-vehicle') === 'large' ? 'large' : 'small';
      paintPressed($('vehicleSeg'), 'data-vehicle', ui.vehicle);
      render();
      saveState();
    });
    $('durationQuick').addEventListener('click', function (e) {
      var b = closest(e.target, '[data-days]');
      if (!b) return;
      var d = Number(b.getAttribute('data-days'));
      var entryDate = $('entryDate').value;
      if (!PF.isValidKey(entryDate)) { showErr('entryDateErr', '입차 날짜를 먼저 넣어 주세요.'); return; }
      $('exitDate').value = PF.addDays(entryDate, d);
      $('exitTime').value = $('entryTime').value || '08:00';
      render();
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

    renderLotSelect();
    renderDiscSelect();
    renderDurationQuick();

    var today = todayKey();
    $('entryDate').value = today;
    $('entryTime').value = '08:00';
    $('exitDate').value = PF.addDays(today, 2);
    $('exitTime').value = '08:00';

    $('customFree').value = String(state.custom.freeMin);
    $('customBase').value = String(state.custom.baseFee);
    $('customUnit').value = String(state.custom.unitFee);
    $('customMax').value = String(state.custom.dayMax);

    $('peopleCount').value = String(state.people);
    $('taxiFare').value = state.taxiOneWay || '';
    $('busFare').value = state.busOneWay || '';

    paintPressed($('vehicleSeg'), 'data-vehicle', ui.vehicle);
    bindEvents();
    initTheme();
    render();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
