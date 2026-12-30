/*!
 * calc.js — N빵 정산기 (94호 /split-bill/)
 * ─────────────────────────────────────────────────────────────────
 * 화면(app.js)과 분리된 순수 계산 함수 모음입니다. window.SplitBillCalc 로 노출합니다.
 *
 * 계산 규칙 (모든 금액은 '원' 정수)
 *  · 항목 분담: 항목 금액 A 를 참여자 members 에게 나눕니다.
 *      - 고정액(fixed > 0)이 있는 사람은 그 금액만 부담 (가중치보다 우선)
 *      - 나머지 금액(A − 고정액 합계)은 가중치(weight) 비율대로 나눔
 *          가중치 0 = 면제(0원), 1 = 기본, 2 = 2배 …
 *      - 1원 단위는 '최대 나머지 배분법': 각자 몫의 내림값을 주고,
 *        남은 1원들을 (나머지 큰 사람 → 배열 순서 빠른 사람) 순으로 1원씩 더함
 *          예) 10,000원 / 3명 → 3,334 · 3,333 · 3,333 (합계 = 10,000 정확)
 *      - 고정액 합계가 항목 금액 이상이면 고정액 비율대로 A 를 나눠 합계 = A
 *      - 참여자가 없거나, 남은 금액을 나눌 가중치가 없으면(전원 면제·고정액)
 *        남은 금액은 결제자(payerId)가 부담 → 합계는 항상 A
 *  · 사람별 잔액 = 낸 돈(paid) − 나눠 낼 몫(owed)
 *      Σpaid = Σowed = Σ항목 금액 이므로 Σ잔액 = 0 (정확히)
 *  · 잔돈 반올림: 사람별 잔액을 단위(1·10·100원)로 반올림
 *      roundToUnit(w, u) = sign(w) × floor(|w| ÷ u + 0.5) × u   (0.5 는 0에서 먼 쪽)
 *      반올림 뒤 합계 drift = Σrounded 가 0 이 아니면,
 *        차액 부담자(결제자 = 가장 많이 결제한 사람 / 대표자 = 지정한 사람)의
 *        잔액에서 drift 를 뺌 → Σfinal = 0 정확히 복원
 *      drift > 0 이면 부담자가 drift 만큼 '더 부담'(덜 받거나 더 냄)
 *  · 최소 이체(greedy): 잔액 −(낼 사람)과 +(받을 사람)을
 *      '금액 큰 사람 우선, 같으면 참가자 순서' 로 맞붙여 min(낼 돈, 받을 돈) 만큼 이체
 *      → 거래 건수는 최대 (0이 아닌 잔액 인원 − 1) 건, 대부분 최소에 가까움
 *  · 1인당 평균 = 반올림(총액 ÷ 참가자 수)
 *
 * 주의: 실제 송금 전 금액을 한 번 더 확인하세요. 이 앱은 송금·결제를 대신하지 않습니다.
 */
(function (root) {
  'use strict';

  var DATA_DATE = '2026-12-30';
  var SITE_URL = 'https://ufssdf987-creator.github.io/split-bill/';

  /* ── 상수 ─────────────────────────────────────────────────── */
  var MAX_PEOPLE = 12;
  var MIN_PEOPLE_RECOMMENDED = 2;
  var MAX_ITEMS = 40;
  var MAX_AMOUNT = 9999999;          // 항목 1개 상한 약 1천만 원 (곱셈 정밀도 안전)
  var MAX_NAME = 20;
  var MAX_ACCOUNT = 40;
  var MAX_ITEM_NAME = 24;
  var MAX_EVENT = 40;
  var MAX_WEIGHT = 9;
  var ROUND_UNITS = [1, 10, 100];
  var DEFAULT_UNIT = 1;
  var DEFAULT_BEARER = 'payer';

  /* ── 숫자·문자 도우미 ─────────────────────────────────────── */
  function toNum(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback === undefined ? 0 : fallback;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }
  function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n); }
  function rInt(x) { return Math.round(x); }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function cleanStr(v, maxLen) {
    var s = String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
    return s.slice(0, maxLen);
  }
  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    if (v === 0) v = 0;
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtWon(n) { return fmtNum(n) + '원'; }

  /* 원 단위 반올림 — 0.5 는 0에서 먼 쪽으로. 1원 이하면 그대로. */
  function roundToUnit(won, unit) {
    var u = rInt(toNum(unit, 1));
    var w = rInt(toNum(won, 0));
    if (!(u > 1)) return w;
    var sign = w < 0 ? -1 : 1;
    var q = Math.floor(Math.abs(w) / u + 0.5);
    var res = sign * q * u;
    return res === 0 ? 0 : res;
  }

  /* ── 이름·ID ──────────────────────────────────────────────── */
  /* 자동 이름: 기존 이름과 겹치지 않는 가장 작은 '참가자 k' */
  function autoPersonName(people) {
    var used = Object.create(null);
    var arr = Array.isArray(people) ? people : [];
    for (var i = 0; i < arr.length; i++) {
      var nm = cleanStr(arr[i] && arr[i].name, MAX_NAME);
      if (nm) used[nm] = true;
    }
    var k = 1;
    while (used['참가자 ' + k]) k++;
    return '참가자 ' + k;
  }

  /* 사용 중인 id 들과 겹치지 않는 새 id (p1, p2 … / i1, i2 …) */
  function nextId(prefix, list) {
    var used = Object.create(null);
    var arr = Array.isArray(list) ? list : [];
    for (var i = 0; i < arr.length; i++) {
      var id = arr[i] && arr[i].id !== undefined && arr[i].id !== null ? String(arr[i].id) : '';
      if (id) used[id] = true;
    }
    return freshId(prefix, used, '');
  }
  function freshId(prefix, used, hint) {
    var h = (hint === null || hint === undefined) ? '' : String(hint).trim();
    if (h && /^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(h) && !hasOwn(used, h)) {
      used[h] = true;
      return h;
    }
    var re = new RegExp('^' + prefix + '(\\d+)$');
    var max = 0;
    Object.keys(used).forEach(function (id) {
      var m = re.exec(id);
      if (m) { var n = parseInt(m[1], 10); if (n > max) max = n; }
    });
    var k = max + 1;
    while (hasOwn(used, prefix + k)) k++;
    used[prefix + k] = true;
    return prefix + k;
  }

  /* ── 정리(normalize) ──────────────────────────────────────── */
  function normalizePeople(arr) {
    var src = Array.isArray(arr) ? arr : [];
    var out = [];
    var usedIds = Object.create(null);
    var usedNames = Object.create(null);
    for (var i = 0; i < src.length && out.length < MAX_PEOPLE; i++) {
      var it = (src[i] && typeof src[i] === 'object') ? src[i] : {};
      var name = cleanStr(it.name, MAX_NAME);
      if (!name) {
        var k = 1;
        while (usedNames['참가자 ' + k]) k++;
        name = '참가자 ' + k;
      }
      usedNames[name] = true;
      out.push({
        id: freshId('p', usedIds, it.id),
        name: name,
        account: cleanStr(it.account, MAX_ACCOUNT)
      });
    }
    return out;
  }

  function normalizeMembers(arr, people) {
    var ppl = Array.isArray(people) ? people : [];
    var valid = Object.create(null);
    for (var i = 0; i < ppl.length; i++) valid[ppl[i].id] = true;
    var seen = Object.create(null);
    var out = [];
    var src = Array.isArray(arr) ? arr : [];
    for (var j = 0; j < src.length; j++) {
      var it = (src[j] && typeof src[j] === 'object') ? src[j] : {};
      var id = (it.id === null || it.id === undefined) ? '' : String(it.id);
      if (!id || !hasOwn(valid, id) || seen[id]) continue;
      seen[id] = true;
      var w = rInt(toNum(it.weight, 1));
      w = clamp(isFinite(w) ? w : 1, 0, MAX_WEIGHT);
      var f = rInt(toNum(it.fixed, 0));
      f = clamp(isFinite(f) ? f : 0, 0, MAX_AMOUNT);
      out.push({ id: id, weight: w, fixed: f });
    }
    return out;
  }

  function normalizeItems(arr, people) {
    var ppl = Array.isArray(people) ? people : [];
    var src = Array.isArray(arr) ? arr : [];
    if (!ppl.length) return [];          // 참가자가 없으면 항목도 성립하지 않음
    var valid = Object.create(null);
    for (var p = 0; p < ppl.length; p++) valid[ppl[p].id] = true;
    var usedIds = Object.create(null);
    var out = [];
    for (var i = 0; i < src.length && out.length < MAX_ITEMS; i++) {
      var it = (src[i] && typeof src[i] === 'object') ? src[i] : {};
      var amount = rInt(toNum(it.amount, 0));
      amount = clamp(isFinite(amount) ? amount : 0, 0, MAX_AMOUNT);
      if (!(amount > 0)) continue;
      var name = cleanStr(it.name, MAX_ITEM_NAME);
      if (!name) name = '항목 ' + (out.length + 1);
      var pid = (it.payerId === null || it.payerId === undefined) ? '' : String(it.payerId);
      if (!hasOwn(valid, pid)) pid = ppl[0].id;
      out.push({
        id: freshId('i', usedIds, it.id),
        name: name,
        amount: amount,
        payerId: pid,
        members: normalizeMembers(it.members, ppl)
      });
    }
    return out;
  }

  function normalizeSettings(s, people) {
    var ppl = Array.isArray(people) ? people : [];
    var src = (s && typeof s === 'object') ? s : {};
    var unit = rInt(toNum(src.roundUnit, DEFAULT_UNIT));
    if (ROUND_UNITS.indexOf(unit) === -1) unit = DEFAULT_UNIT;
    var bearer = src.bearer === 'rep' ? 'rep' : DEFAULT_BEARER;
    var repId = '';
    if (ppl.length) {
      var okRep = false;
      for (var i = 0; i < ppl.length; i++) if (ppl[i].id === src.repId) okRep = true;
      repId = okRep ? String(src.repId) : ppl[0].id;
    }
    return { roundUnit: unit, bearer: bearer, repId: repId };
  }

  function defaultState() {
    return {
      v: 1,
      eventName: '',
      people: [],
      items: [],
      settings: { roundUnit: DEFAULT_UNIT, bearer: DEFAULT_BEARER, repId: '' }
    };
  }

  function sanitizeState(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var people = normalizePeople(src.people);
    return {
      v: 1,
      eventName: cleanStr(src.eventName, MAX_EVENT),
      people: people,
      items: normalizeItems(src.items, people),
      settings: normalizeSettings(src.settings, people)
    };
  }

  function toBackup(state) {
    var clean = sanitizeState(state);
    return { app: 'split-bill', v: 1, exportedAt: new Date().toISOString(), data: clean };
  }

  function parseBackup(text) {
    var obj;
    try { obj = JSON.parse(String(text)); }
    catch (e) { return { ok: false, error: '백업 파일을 읽지 못했습니다(JSON 형식이 아닙니다).' }; }
    if (!obj || typeof obj !== 'object') return { ok: false, error: '백업 파일 형식이 올바르지 않습니다.' };
    var payload = null;
    if (obj.app === 'split-bill') payload = obj.data;
    else if (obj.app === undefined && (obj.people || obj.items || obj.settings)) payload = obj;
    if (!payload || typeof payload !== 'object') return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
    return { ok: true, data: sanitizeState(payload) };
  }

  /* ── 1. 항목 배분 ─────────────────────────────────────────── */
  /* amount 를 entries[{id, w, order}] 가중치 비율로 '최대 나머지 배분법'으로 나눈 몫 map */
  function distributeByWeight(amount, entries) {
    var out = Object.create(null);
    var list = Array.isArray(entries) ? entries : [];
    var W = 0, i;
    for (i = 0; i < list.length; i++) W += list[i].w;
    if (!(amount > 0) || !(W > 0)) return out;
    var totalBase = 0;
    var rows = [];
    for (i = 0; i < list.length; i++) {
      var e = list[i];
      var prod = amount * e.w;
      var base = Math.floor(prod / W);
      out[e.id] = base;
      totalBase += base;
      rows.push({ id: e.id, rem: prod % W, order: e.order });
    }
    var left = amount - totalBase;
    rows.sort(function (a, b) { return (b.rem - a.rem) || (a.order - b.order); });
    for (i = 0; i < left && i < rows.length; i++) out[rows[i].id] += 1;
    return out;
  }

  /* 항목 하나의 사람별 몫. 반환 {shares: {id: 원}, payerExtra: 결제자가 떠안은 나머지} */
  function allocateItem(item, people) {
    var it = (item && typeof item === 'object') ? item : {};
    var ppl = Array.isArray(people) ? people : [];
    var A = clamp(rInt(toNum(it.amount, 0)), 0, MAX_AMOUNT);
    var shares = Object.create(null);
    var i;
    for (i = 0; i < ppl.length; i++) shares[ppl[i].id] = 0;
    var res = { shares: shares, payerExtra: 0 };
    if (!(A > 0) || !ppl.length) return res;

    var members = normalizeMembers(it.members, ppl);
    var fixedTotal = 0, W = 0;
    var fixedRows = [], weightRows = [];
    for (i = 0; i < members.length; i++) {
      var m = members[i];
      if (m.fixed > 0) {
        fixedTotal += m.fixed;
        fixedRows.push({ id: m.id, w: m.fixed, order: i });
      } else if (m.weight > 0) {
        W += m.weight;
        weightRows.push({ id: m.id, w: m.weight, order: i });
      }
    }

    if (fixedTotal >= A) {
      /* 고정액 합계가 항목 금액 이상 → 고정액 비율대로 A 를 정확히 나눔 (합계 = A) */
      var scaled = distributeByWeight(A, fixedRows);
      for (var sid in scaled) {
        if (hasOwn(shares, sid)) shares[sid] = scaled[sid];
      }
      return res;
    }

    for (i = 0; i < fixedRows.length; i++) {
      if (hasOwn(shares, fixedRows[i].id)) shares[fixedRows[i].id] = fixedRows[i].w;
    }
    var remaining = A - fixedTotal;
    if (remaining > 0) {
      if (W > 0) {
        var part = distributeByWeight(remaining, weightRows);
        for (var pid in part) {
          if (hasOwn(shares, pid)) shares[pid] += part[pid];
        }
      } else {
        /* 나눌 사람이 없으면(참여자 0명·전원 면제·전원 고정액) 남은 금액은 결제자 부담 */
        res.payerExtra = remaining;
      }
    }
    return res;
  }

  /* ── 2. 최소 이체 (greedy) ────────────────────────────────── */
  /* people 과 같은 순서의 잔액 배열 finals(원 정수, +받을/−낼) → 이체 목록 */
  function greedyTransfers(people, finals) {
    var ppl = Array.isArray(people) ? people : [];
    var bal = Array.isArray(finals) ? finals : [];
    var debt = [], cred = [];
    var i;
    for (i = 0; i < ppl.length; i++) {
      var v = rInt(toNum(bal[i], 0));
      if (v < 0) debt.push({ i: i, amt: -v });
      else if (v > 0) cred.push({ i: i, amt: v });
    }
    var out = [];
    var guard = 0;
    while (debt.length && cred.length && guard < 1000) {
      guard++;
      var di = 0, ci = 0, a, b;
      for (a = 1; a < debt.length; a++) {
        if (debt[a].amt > debt[di].amt || (debt[a].amt === debt[di].amt && debt[a].i < debt[di].i)) di = a;
      }
      for (b = 1; b < cred.length; b++) {
        if (cred[b].amt > cred[ci].amt || (cred[b].amt === cred[ci].amt && cred[b].i < cred[ci].i)) ci = b;
      }
      var d = debt[di], c = cred[ci];
      var amt = Math.min(d.amt, c.amt);
      out.push({ fromIdx: d.i, toIdx: c.i, fromId: ppl[d.i].id, toId: ppl[c.i].id, amount: amt });
      d.amt -= amt;
      c.amt -= amt;
      if (d.amt <= 0) debt.splice(di, 1);
      if (c.amt <= 0) cred.splice(ci, 1);
    }
    return out;
  }

  /* ── 3. 전체 정산 ─────────────────────────────────────────── */
  function settle(state) {
    var st = sanitizeState(state);
    var people = st.people, n = people.length;
    var paid = [], owed = [], raw = [], rounded = [], fin = [];
    var i;
    for (i = 0; i < n; i++) { paid.push(0); owed.push(0); raw.push(0); rounded.push(0); fin.push(0); }
    var idxById = Object.create(null);
    for (i = 0; i < n; i++) idxById[people[i].id] = i;

    var totalAmount = 0;
    var itemCount = st.items.length;
    for (i = 0; i < itemCount; i++) {
      var it = st.items[i];
      var A = it.amount;
      totalAmount += A;
      var pi = hasOwn(idxById, it.payerId) ? idxById[it.payerId] : (n ? 0 : -1);
      if (pi >= 0) paid[pi] += A;
      var alloc = allocateItem(it, people);
      for (var id in alloc.shares) {
        if (hasOwn(alloc.shares, id) && hasOwn(idxById, id)) owed[idxById[id]] += alloc.shares[id];
      }
      if (alloc.payerExtra > 0 && pi >= 0) owed[pi] += alloc.payerExtra;
    }

    var sumPaid = 0, sumOwed = 0, sumRaw = 0;
    for (i = 0; i < n; i++) {
      raw[i] = paid[i] - owed[i];
      sumPaid += paid[i];
      sumOwed += owed[i];
      sumRaw += raw[i];
    }

    var unit = st.settings.roundUnit;
    var sumRounded = 0;
    for (i = 0; i < n; i++) {
      rounded[i] = roundToUnit(raw[i], unit);
      sumRounded += rounded[i];
    }
    var drift = sumRounded;               // 반올림으로 생긴 합계 불균형 (단위의 배수)
    var adjust = -drift;                  // 차액 부담자 잔액에 더할 값

    /* 차액 부담자: 'payer' = 가장 많이 결제한 사람 (동률이면 앞 사람) / 'rep' = 대표자 */
    var topPayerIdx = n ? 0 : -1;
    for (i = 1; i < n; i++) {
      if (paid[i] > paid[topPayerIdx]) topPayerIdx = i;
    }
    var bearerIdx = 0;
    if (n) {
      if (st.settings.bearer === 'rep' && hasOwn(idxById, st.settings.repId)) bearerIdx = idxById[st.settings.repId];
      else bearerIdx = topPayerIdx;
    }
    var sumFinal = 0;
    for (i = 0; i < n; i++) fin[i] = rounded[i];
    if (n && drift !== 0) fin[bearerIdx] += adjust;
    for (i = 0; i < n; i++) sumFinal += fin[i];

    var tr = greedyTransfers(people, fin);
    var transfers = [];
    var sumTransfer = 0;
    for (i = 0; i < tr.length; i++) {
      var t = tr[i];
      transfers.push({
        fromIdx: t.fromIdx, toIdx: t.toIdx,
        fromId: t.fromId, toId: t.toId,
        fromName: people[t.fromIdx].name,
        toName: people[t.toIdx].name,
        toAccount: people[t.toIdx].account || '',
        amount: t.amount
      });
      sumTransfer += t.amount;
    }
    var sumPos = 0, sumNeg = 0;
    for (i = 0; i < n; i++) {
      if (fin[i] > 0) sumPos += fin[i];
      else if (fin[i] < 0) sumNeg += -fin[i];
    }

    var outPeople = [];
    for (i = 0; i < n; i++) {
      outPeople.push({
        id: people[i].id, idx: i,
        name: people[i].name, account: people[i].account,
        paid: paid[i], owed: owed[i],
        raw: raw[i], rounded: rounded[i], final: fin[i],
        absorb: (n && i === bearerIdx) ? adjust : 0
      });
    }

    var bearerMode = st.settings.bearer === 'rep' ? 'rep' : 'payer';
    var out = {
      ok: n > 0 && itemCount > 0,
      peopleCount: n,
      itemCount: itemCount,
      totalAmount: totalAmount,
      avgPerPerson: n ? rInt(totalAmount / n) : 0,
      unit: unit,
      bearerMode: bearerMode,
      bearerIdx: n ? bearerIdx : -1,
      bearerName: n ? people[bearerIdx].name : '',
      bearerLabel: bearerMode === 'rep' ? '대표자' : '결제자',
      drift: drift,
      adjust: adjust,
      people: outPeople,
      transfers: transfers,
      transferCount: transfers.length,
      sumPaid: sumPaid,
      sumOwed: sumOwed,
      sumRaw: sumRaw,
      sumRounded: sumRounded,
      sumFinal: sumFinal,
      sumTransfer: sumTransfer,
      sumPos: sumPos,
      sumNeg: sumNeg,
      invariantOk: (sumPaid === sumOwed) && (sumRaw === 0) && (sumFinal === 0) &&
        (sumTransfer === sumPos) && (sumPos === sumNeg),
      eventName: st.eventName
    };
    return out;
  }

  /* ── 4. 카톡용 정산 텍스트 ────────────────────────────────── */
  function buildShareText(res, opts) {
    var o = opts || {};
    var r = res || {};
    var title = cleanStr(o.eventName !== undefined ? o.eventName : r.eventName, MAX_EVENT) || '모임 정산';
    var lines = [];
    lines.push('💸 ' + title + ' (' + (r.peopleCount || 0) + '명 · 총 ' + fmtWon(r.totalAmount || 0) + ')');

    var people = Array.isArray(r.people) ? r.people : [];
    var transfers = Array.isArray(r.transfers) ? r.transfers : [];
    var payers = people.filter(function (p) { return p.paid > 0; });
    if (payers.length) {
      lines.push('');
      lines.push('[결제한 사람]');
      payers.forEach(function (p) { lines.push('· ' + p.name + ' ' + fmtWon(p.paid)); });
    }

    lines.push('');
    if (transfers.length) {
      lines.push('[보낼 돈 · ' + transfers.length + '건]');
      transfers.forEach(function (t, i) {
        lines.push((i + 1) + '. ' + t.fromName + ' → ' + t.toName + ' ' + fmtWon(t.amount));
      });
      var recv = people.filter(function (p) {
        for (var k = 0; k < transfers.length; k++) if (transfers[k].toId === p.id) return true;
        return false;
      });
      if (recv.length) {
        lines.push('');
        lines.push('[받는 계좌]');
        recv.forEach(function (p) {
          lines.push('· ' + p.name + ': ' + (p.account ? p.account : '계좌 미입력'));
        });
      }
    } else if ((r.totalAmount || 0) > 0) {
      lines.push('이동할 돈 없음 — 각자 낸 금액 그대로예요.');
    } else {
      lines.push('정산할 항목이 아직 없어요.');
    }

    if ((r.unit || 1) > 1) {
      lines.push('');
      if (!r.drift) {
        lines.push('※ ' + r.unit + '원 단위 반올림 · 잔돈 차액 없음');
      } else {
        lines.push('※ ' + r.unit + '원 단위 반올림 · 잔돈 차액 ' + fmtWon(Math.abs(r.drift)) + '은 ' +
          r.bearerLabel + '(' + r.bearerName + ') ' + (r.drift > 0 ? '더 부담' : '덜 부담'));
      }
    }

    lines.push('');
    lines.push('계산 · 이안이아빠 생활 계산기 ' + SITE_URL);
    return lines.join('\n');
  }

  /* ── 5. 예시 데이터 (처음 써 보기) ─────────────────────────── */
  function sampleState() {
    var all5 = function () {
      return [
        { id: 'p1', weight: 1, fixed: 0 }, { id: 'p2', weight: 1, fixed: 0 },
        { id: 'p3', weight: 1, fixed: 0 }, { id: 'p4', weight: 1, fixed: 0 },
        { id: 'p5', weight: 1, fixed: 0 }
      ];
    };
    var four = function () {
      return [
        { id: 'p1', weight: 1, fixed: 0 }, { id: 'p2', weight: 1, fixed: 0 },
        { id: 'p3', weight: 1, fixed: 0 }, { id: 'p4', weight: 1, fixed: 0 }
      ];
    };
    var grocery = four();
    grocery.push({ id: 'p5', weight: 0, fixed: 0 });   // 정하늘 = 운전자 면제(0)
    return {
      v: 1,
      eventName: '12월 팀 회식',
      people: [
        { id: 'p1', name: '김민수', account: '국민 123456-01-789012' },
        { id: 'p2', name: '이영희', account: '카카오뱅크 3333-01-1234567' },
        { id: 'p3', name: '박지훈', account: '토스뱅크 1000-1234-5678' },
        { id: 'p4', name: '최수아', account: '' },
        { id: 'p5', name: '정하늘', account: '' }
      ],
      items: [
        { id: 'i1', name: '1차 고기', amount: 150000, payerId: 'p1', members: all5() },
        { id: 'i2', name: '2차 노래방', amount: 80000, payerId: 'p2', members: four() },
        { id: 'i3', name: '장보기', amount: 45000, payerId: 'p4', members: grocery },
        { id: 'i4', name: '택시', amount: 24000, payerId: 'p3', members: four() }
      ],
      settings: { roundUnit: 1, bearer: 'payer', repId: 'p1' }
    };
  }

  var api = {
    DATA_DATE: DATA_DATE,
    SITE_URL: SITE_URL,
    MAX_PEOPLE: MAX_PEOPLE,
    MIN_PEOPLE_RECOMMENDED: MIN_PEOPLE_RECOMMENDED,
    MAX_ITEMS: MAX_ITEMS,
    MAX_AMOUNT: MAX_AMOUNT,
    MAX_NAME: MAX_NAME,
    MAX_ACCOUNT: MAX_ACCOUNT,
    MAX_ITEM_NAME: MAX_ITEM_NAME,
    MAX_EVENT: MAX_EVENT,
    MAX_WEIGHT: MAX_WEIGHT,
    ROUND_UNITS: ROUND_UNITS,
    DEFAULT_UNIT: DEFAULT_UNIT,
    DEFAULT_BEARER: DEFAULT_BEARER,

    toNum: toNum, clamp: clamp, rInt: rInt, cleanStr: cleanStr,
    fmtNum: fmtNum, fmtWon: fmtWon, roundToUnit: roundToUnit,

    autoPersonName: autoPersonName, nextId: nextId,
    normalizePeople: normalizePeople, normalizeMembers: normalizeMembers,
    normalizeItems: normalizeItems, normalizeSettings: normalizeSettings,
    defaultState: defaultState, sanitizeState: sanitizeState,
    toBackup: toBackup, parseBackup: parseBackup,

    distributeByWeight: distributeByWeight, allocateItem: allocateItem,
    greedyTransfers: greedyTransfers, settle: settle, buildShareText: buildShareText,
    sampleState: sampleState
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SplitBillCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
