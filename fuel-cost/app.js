/*!
 * app.js — 출퇴근 유류비·주행 절약 계산기
 * 계산은 calc.js, 수익화·차덕 설정은 config.js 로 분리되어 있습니다.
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

  var S = window.FuelCalc;
  var CFG = window.APP_CONFIG || {};
  if (!S) {
    console.error('calc.js 를 불러오지 못했습니다.');
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');
  var STORE_KEY = 'fcx.state.v1';
  var THEME_KEY = 'fcx.theme';
  var DEFAULT_FUEL = 'gasoline';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function won(n) { return nf.format(Math.round(n || 0)); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /** 660km · 7,920km · 0.5km 처럼 소수는 필요할 때만 */
  function km(v) {
    var n = Number(v) || 0;
    var rounded = Math.round(n * 10) / 10;
    return nf.format(rounded) + 'km';
  }

  /** 55L · 55.3L */
  function liter(v) {
    var n = Number(v) || 0;
    if (n > 0 && n < 10) return (Math.round(n * 100) / 100) + 'L';
    return nf.format(Math.round(n * 10) / 10) + 'L';
  }

  function readNum(input, fallback, min, max) {
    var v = parseFloat(pkRawNum(input.value));
    if (!isFinite(v)) return fallback;
    return clamp(v, min, max);
  }

  function fuelLabel(key) {
    var f = S.fuelDef(key);
    return f ? f.label : '휘발유';
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var state = {
    mode: 'oneway',
    km: 15,
    days: 22,
    mileage: 12,
    fuel: DEFAULT_FUEL,
    price: 1853
  };

  var L = S.LIMITS;

  function loadState() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return;

    if (raw.mode === 'round' || raw.mode === 'oneway') state.mode = raw.mode;
    if (raw.fuel === 'gasoline' || raw.fuel === 'diesel' || raw.fuel === 'lpg') state.fuel = raw.fuel;

    [['km', L.km], ['days', L.days], ['mileage', L.mileage], ['price', L.price]].forEach(function (k) {
      var v = parseFloat(raw[k[0]]);
      if (isFinite(v) && v >= 0) state[k[0]] = clamp(v, k[1].min, k[1].max);
    });
    state.days = Math.round(state.days);
  }

  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 저장소 차단 */ }
  }

  /* ── 요소 ─────────────────────────────────────────────── */
  var el = {};

  function cacheEls() {
    [
      'themeBtn', 'themeIcon', 'installBtn', 'toast',
      'fcModeGroup', 'fcModeHelp', 'fcKm', 'fcKmLabel', 'fcKmBadge',
      'fcDays', 'fcDaysBadge', 'fcMileage', 'fcMileageBadge',
      'fcFuelGroup', 'fcPrice', 'fcPriceBadge',
      'fcResultCard', 'fcTotal', 'fcSub', 'fcBadge', 'fcRows',
      'fcMonthKm', 'fcDailyCost', 'fcPerKm', 'fcYearCost',
      'fcSaveBox', 'fcSaveText', 'fcInsight', 'fcShare', 'fcSaveCard', 'fcCopy',
      'chaduckCode', 'copyCodeBtn', 'copyCodeLabel', 'copyCodeStatus', 'chaduckInstall',
      'promoSection', 'promoHeading', 'promoSub', 'promoList', 'promoDisclosure',
      'footerDisclosure', 'resetStored',
      'dataDate', 'appVersion'
    ].forEach(function (id) { el[id] = document.getElementById(id); });
  }

  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 2000);
  }

  /* ── 입력 → 화면 동기화 ──────────────────────────────── */
  function syncForm() {
    $$('#fcModeGroup [data-fc-mode]').forEach(function (b) {
      var on = b.getAttribute('data-fc-mode') === state.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('#fcFuelGroup [data-fc-fuel]').forEach(function (b) {
      var on = b.getAttribute('data-fc-fuel') === state.fuel;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });

    el.fcKm.value = state.km;
    el.fcDays.value = state.days;
    el.fcMileage.value = state.mileage;
    el.fcPrice.value = state.price;

    el.fcKmLabel.textContent = state.mode === 'oneway' ? '편도 거리' : '왕복 거리';
    el.fcModeHelp.textContent = state.mode === 'oneway'
      ? '집에서 회사까지 편도 ' + km(state.km) + '면, 하루 ' + km(state.km * 2) + '를 다니는 것으로 계산합니다.'
      : '집에서 회사까지 왕복 ' + km(state.km) + '를 그대로 하루 거리로 계산합니다.';

    el.fcKmBadge.textContent = km(state.km);
    el.fcDaysBadge.textContent = state.days + '일';
    el.fcMileageBadge.textContent = state.mileage + 'km/L';
    el.fcPriceBadge.textContent = won(state.price) + '원';

    syncChips('[data-fc-km]', 'data-fc-km', state.km);
    syncChips('[data-fc-days]', 'data-fc-days', state.days);
    syncChips('[data-fc-mileage]', 'data-fc-mileage', state.mileage);
    syncChips('[data-fc-price]', 'data-fc-price', state.price);
  }

  function syncChips(sel, attr, value) {
    $$(sel).forEach(function (b) {
      var on = Number(b.getAttribute(attr)) === Number(value);
      b.classList.toggle('is-active', on);
    });
  }

  /* ── 결과 렌더 ───────────────────────────────────────── */
  function row(label, value, extra, cls) {
    return '<div class="bd-row' + (cls ? ' ' + cls : '') + '">' +
      '<span class="bd-label">' + label + (extra ? ' <small>' + extra + '</small>' : '') + '</span>' +
      '<span class="bd-value">' + value + '</span></div>';
  }

  function render() {
    var r = S.calc(state);

    el.fcTotal.textContent = won(r.monthCost);
    el.fcSub.textContent = (state.mode === 'oneway' ? '편도 ' + km(r.onewayKm) + ' · 왕복 ' : '왕복 ') +
      km(r.dailyKm) + ' × ' + r.days + '일 · ' + r.fuelLabel + ' ' + liter(r.liters);

    el.fcMonthKm.textContent = km(r.monthKm);
    el.fcDailyCost.textContent = won(r.dailyCost) + '원';
    el.fcPerKm.textContent = won(r.perKm) + '원';
    el.fcYearCost.textContent = won(r.yearCost) + '원';

    /* 금액대 배지 */
    var tier = r.monthCost >= 150000 ? 3 : (r.monthCost >= 60000 ? 2 : 1);
    el.fcBadge.setAttribute('data-tier', String(tier));
    el.fcBadge.textContent = r.monthCost >= 150000 ? '무거운 편' : (r.monthCost >= 60000 ? '보통' : '가벼운 편');

    el.fcRows.innerHTML = [
      row('하루 왕복 거리', km(r.dailyKm), '출근 1회', ''),
      row('월 사용 연료', liter(r.liters), r.fuelLabel + ' ' + won(r.price) + '원/L'),
      row('월 주유 횟수', (Math.round(r.refills * 10) / 10) + '회', r.tank + 'L 탱크 기준'),
      row('연간 주행거리', km(r.yearKm), '월 × 12'),
      row('연간 사용 연료', liter(r.yearLiters), ''),
      row('연간 유류비', won(r.yearCost) + '원', '', 'total')
    ].join('');

    /* 연비 10% 개선 */
    var p10 = r.plans[0], p20 = r.plans[1];
    if (p10) {
      el.fcSaveText.innerHTML = '연비가 ' + r.mileage + 'km/L에서 <strong>' +
        (Math.round(p10.mileage * 10) / 10) + 'km/L</strong>로 오르면 한 달 <strong>' +
        won(p10.monthSave) + '원</strong>, 1년 <strong>' + won(p10.yearSave) + '원</strong>을 아낍니다.' +
        (p20 ? ' 20%면 1년 ' + won(p20.yearSave) + '원입니다.' : '');
    } else {
      el.fcSaveText.textContent = '연비를 넣으면 절약액이 계산됩니다.';
    }

    /* 인사이트: 지하철 왕복과 비교 */
    var transitDaily = 3100; // 서울 지하철 1,550원 × 왕복 2회
    var diff = Math.round(r.dailyCost) - transitDaily;
    var parts = [];
    if (r.monthCost > 0) {
      parts.push(diff > 0
        ? '하루 출퇴근 유류비 <strong>' + won(r.dailyCost) + '원</strong>은 서울 지하철 왕복 3,100원보다 <strong>' + won(diff) + '원 더</strong> 듭니다.'
        : '하루 출퇴근 유류비 <strong>' + won(r.dailyCost) + '원</strong>은 서울 지하철 왕복 3,100원보다 <strong>' + won(-diff) + '원 적습니다</strong>.');
      parts.push('주차비·통행료를 더하면 차가 불리해질 수 있으니 <a href="../kpass-transit/">K-패스 계산기</a>와 함께 보세요.');
    } else {
      parts.push('거리와 출근 일수를 넣으면 하루·한 달 유류비가 계산됩니다.');
    }
    el.fcInsight.innerHTML = parts.join(' ');
    el.fcInsight.className = 'insight' + (diff > 0 && r.monthCost > 0 ? ' is-warn' : ' is-ok');
  }

  function refresh() {
    syncForm();
    render();
    saveState();
  }

  /* ── 복사·공유 ───────────────────────────────────────── */
  function legacyCopy(text) {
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
      return true;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(legacyCopy(text)); });
        return;
      }
      resolve(legacyCopy(text));
    });
  }

  function resultText() {
    var r = S.calc(state);
    return [
      '출퇴근 유류비 — ' + (state.mode === 'oneway' ? '편도 ' + km(r.onewayKm) : '왕복 ' + km(r.dailyKm)) +
        ' × ' + r.days + '일 · ' + r.fuelLabel + ' ' + won(r.price) + '원/L',
      '한 달 ' + won(r.monthCost) + '원 · 하루 ' + won(r.dailyCost) + '원 · 1km당 ' + won(r.perKm) + '원',
      '1년 ' + won(r.yearCost) + '원',
      '출퇴근 유류비 계산기 — ' + (CFG.siteUrl || location.href)
    ].join('\n');
  }

  /* ── 결과 카드(Canvas → PNG) ─────────────────────────── */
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

  function drawCard() {
    var r = S.calc(state);
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext('2d');
    var FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    function f(weight, size) { ctx.font = weight + ' ' + size + 'px ' + FONT; }

    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0b1f3a');
    g.addColorStop(0.55, '#123a70');
    g.addColorStop(1, '#081426');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = '#7fb2ff';
    ctx.beginPath(); ctx.arc(950, 100, 200, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(40, 1290, 170, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    var pad = 76;
    ctx.textBaseline = 'alphabetic';

    f('700', 30);
    ctx.fillStyle = '#8fc0ff';
    ctx.fillText('출퇴근 유류비', pad, 100);
    f('600', 25);
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.fillText((state.mode === 'oneway' ? '편도 ' + km(r.onewayKm) : '왕복 ' + km(r.dailyKm)) +
      ' · ' + r.days + '일 · ' + r.fuelLabel + ' ' + won(r.price) + '원/L', pad, 146);

    var boxY = 196, boxH = 300;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,192,255,.36)';
    ctx.lineWidth = 2;
    roundRect(ctx, pad, boxY, W - pad * 2, boxH, 32);
    ctx.stroke();

    f('700', 27);
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillText('한 달 출퇴근 유류비', pad + 40, boxY + 62);

    var amount = won(r.monthCost);
    var amountSize = amount.length >= 10 ? 78 : (amount.length >= 8 ? 90 : 104);
    f('800', amountSize);
    ctx.fillStyle = '#8ff0cf';
    ctx.fillText(amount, pad + 40, boxY + 186);
    var amountW = ctx.measureText(amount).width;
    f('700', 46);
    ctx.fillText('원', pad + 40 + amountW + 14, boxY + 186);

    f('600', 25);
    ctx.fillStyle = 'rgba(255,255,255,.64)';
    ctx.fillText('하루 ' + won(r.dailyCost) + '원 · 1km당 ' + won(r.perKm) + '원', pad + 40, boxY + 240);

    var badge = r.monthCost >= 150000 ? '무거운 편' : (r.monthCost >= 60000 ? '보통' : '가벼운 편');
    f('700', 24);
    var bw = ctx.measureText(badge).width + 52;
    var bx = W - pad - 40 - bw, by = boxY + 34;
    ctx.fillStyle = 'rgba(143,240,207,.16)';
    roundRect(ctx, bx, by, bw, 48, 24);
    ctx.fill();
    ctx.fillStyle = '#8ff0cf';
    ctx.fillText(badge, bx + 26, by + 33);

    var rows = [
      ['월 총 주행거리', km(r.monthKm)],
      ['월 사용 연료', liter(r.liters)],
      ['하루 출퇴근 유류비', won(r.dailyCost) + '원'],
      ['연간 유류비', won(r.yearCost) + '원']
    ];
    var y = boxY + boxH + 62;
    f('700', 23);
    ctx.fillStyle = 'rgba(255,255,255,.52)';
    ctx.fillText('내 출퇴근 기준', pad, y);
    rows.forEach(function (row, i) {
      var ry = y + 34 + i * 104;
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      roundRect(ctx, pad, ry, W - pad * 2, 84, 18);
      ctx.fill();
      f('600', 26);
      ctx.fillStyle = 'rgba(255,255,255,.90)';
      ctx.fillText(row[0], pad + 28, ry + 52);
      f('800', 27);
      ctx.fillStyle = 'rgba(255,255,255,.94)';
      ctx.fillText(row[1], W - pad - 28 - ctx.measureText(row[1]).width, ry + 52);
    });

    var p10 = r.plans[0];
    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.fillText(p10
      ? '연비를 10% 올리면 한 달 ' + won(p10.monthSave) + '원, 1년 ' + won(p10.yearSave) + '원 절약'
      : '연비를 넣으면 절약액까지 계산합니다', pad + 4, H - 252);

    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(pad, H - 200, W - pad * 2, 2);
    f('700', 24);
    ctx.fillStyle = 'rgba(255,255,255,.74)';
    ctx.fillText('ufssdf987-creator.github.io/fuel-cost', pad, H - 148);
    f('600', 20);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.fillText('2026.12.4 기준 · 유가 ' + won(r.price) + '원/L · 연비 ' + r.mileage + 'km/L', pad, H - 106);
    ctx.fillText('주차비·통행료 제외 · 이안이아빠 생활 계산기', pad, H - 68);

    return cv;
  }

  function cardFileName() {
    var d = new Date();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return '출퇴근-유류비-' + mm + dd + '.png';
  }

  function saveCard() {
    var cv;
    try { cv = drawCard(); } catch (e) { toast('카드를 만들지 못했어요. 화면을 캡처해 주세요.'); return; }
    if (window.gtag) window.gtag('event', 'card_download', { app: 'fuel-cost' });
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
  }

  function bindCopyCode() {
    if (!el.copyCodeBtn) return;
    var code = (CFG.chaduck && CFG.chaduck.code) || (el.chaduckCode ? el.chaduckCode.textContent.trim() : '');
    if (el.chaduckCode && code) {
      el.chaduckCode.textContent = code;
      el.copyCodeBtn.setAttribute('aria-label', '추천인 코드 ' + code + ' 복사');
    }
    if (el.chaduckInstall && CFG.chaduck && CFG.chaduck.url) el.chaduckInstall.href = CFG.chaduck.url;

    el.copyCodeBtn.addEventListener('click', function () {
      copyText(code).then(function (ok) {
        if (el.copyCodeLabel) el.copyCodeLabel.textContent = ok ? '복사됨!' : '다시 시도';
        if (el.copyCodeStatus) el.copyCodeStatus.textContent = ok ? '추천인 코드 ' + code + '를 복사했습니다.' : '복사하지 못했습니다. 코드를 길게 눌러 직접 복사해 주세요.';
        el.copyCodeBtn.classList.toggle('is-copied', ok);
        if (ok) toast('추천인 코드 ' + code + ' 복사됨!');
        setTimeout(function () {
          if (el.copyCodeLabel) el.copyCodeLabel.textContent = '코드 복사';
          el.copyCodeBtn.classList.remove('is-copied');
        }, 1800);
      });
    });
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  function bindEvents() {
    $$('#fcModeGroup [data-fc-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.mode = b.getAttribute('data-fc-mode') === 'round' ? 'round' : 'oneway';
        refresh();
      });
    });

    $$('#fcFuelGroup [data-fc-fuel]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-fc-fuel');
        if (key === state.fuel) return;
        state.fuel = key;
        state.mileage = S.defaultMileage(key);
        state.price = S.defaultPrice(key);
        refresh();
      });
    });

    el.fcKm.addEventListener('input', function () {
      state.km = readNum(el.fcKm, state.km, L.km.min, L.km.max);
      refresh();
    });
    el.fcDays.addEventListener('input', function () {
      state.days = Math.round(readNum(el.fcDays, state.days, L.days.min, L.days.max));
      refresh();
    });
    el.fcMileage.addEventListener('input', function () {
      state.mileage = readNum(el.fcMileage, state.mileage, L.mileage.min, L.mileage.max);
      refresh();
    });
    el.fcPrice.addEventListener('input', function () {
      state.price = Math.round(readNum(el.fcPrice, state.price, L.price.min, L.price.max));
      refresh();
    });

    [['[data-fc-km]', 'data-fc-km', 'km'], ['[data-fc-days]', 'data-fc-days', 'days'],
     ['[data-fc-mileage]', 'data-fc-mileage', 'mileage'], ['[data-fc-price]', 'data-fc-price', 'price']].forEach(function (cfg) {
      $$(cfg[0]).forEach(function (b) {
        b.addEventListener('click', function () {
          state[cfg[2]] = Number(b.getAttribute(cfg[1]));
          refresh();
        });
      });
    });

    el.fcShare.addEventListener('click', function () {
      var text = resultText();
      if (window.gtag) window.gtag('event', 'share_action', { app: 'fuel-cost' });
      if (navigator.share) {
        navigator.share({ title: document.title, text: text, url: CFG.siteUrl || location.href }).catch(function () {});
        return;
      }
      copyText(text).then(function (ok) {
        toast(ok ? '결과를 복사했어요. 카톡에 붙여넣기 하세요.' : '복사가 안 되면 결과를 길게 눌러 복사하세요.');
      });
    });

    if (el.fcSaveCard) el.fcSaveCard.addEventListener('click', saveCard);

    if (el.fcCopy) el.fcCopy.addEventListener('click', function () {
      copyText(resultText()).then(function (ok) {
        toast(ok ? '결과를 복사했어요. 카톡에 붙여넣기 하세요.' : '복사가 안 되면 결과를 길게 눌러 복사하세요.');
      });
    });

    if (el.resetStored) {
      el.resetStored.addEventListener('click', function () {
        if (!window.confirm('이 기기에 저장된 입력값을 지우고 처음 상태로 돌아갈까요?')) return;
        try {
          localStorage.removeItem(STORE_KEY);
          localStorage.removeItem(THEME_KEY);
        } catch (e) { /* 저장소를 쓸 수 없으면 새로 고침만 */ }
        location.reload();
      });
    }
  }

  /* ── 테마 ─────────────────────────────────────────────── */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (el.themeIcon) el.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 무시 */ }
  }

  function initTheme() {
    var current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current);
    el.themeBtn.addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });
  }

  /* ── 광고 ─────────────────────────────────────────────── */
  function initAds() {
    var ads = CFG.adsense || {};
    var slots = ads.slots || {};
    var boxes = $$('.ad-slot');
    if (!boxes.length) return;
    if (ads.showPlaceholders) boxes.forEach(function (b) { b.hidden = false; });
    if (!ads.client) return;

    var live = boxes.filter(function (b) {
      var slot = slots[b.getAttribute('data-ad-slot')];
      if (!slot) return false;
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', ads.client);
      ins.setAttribute('data-ad-slot', slot);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      b.appendChild(ins);
      b.hidden = false;
      return true;
    });
    if (!live.length) return;

    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ads.client);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      live.forEach(function () {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 등 */ }
      });
    };
    document.head.appendChild(script);
  }

  /* ── 제휴 카드 ────────────────────────────────────────── */
  function initPromo() {
    var coupang = CFG.coupang || {};
    var items = (coupang.items || []).filter(function (it) { return it && it.url; });
    if (!items.length) {
      if (el.promoSection) el.promoSection.hidden = true;
      return;
    }
    el.promoSection.hidden = false;
    el.promoHeading.textContent = coupang.heading || '한 달 기름값 아끼면 생수 한 박스';
    el.promoSub.textContent = coupang.subheading || '';
    var disclosure = coupang.disclosure || '쿠팡파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    el.promoDisclosure.textContent = disclosure;
    el.footerDisclosure.textContent = disclosure;
    el.footerDisclosure.hidden = false;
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

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    cacheEls();
    loadState();
    if (el.appVersion) el.appVersion.textContent = CFG.version || '1.0.0';
    if (el.dataDate) {
      el.dataDate.textContent = S.DATA_DATE;
      el.dataDate.setAttribute('datetime', S.DATA_DATE);
    }

    bindEvents();
    bindCopyCode();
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
