/*!
 * calc.js — 세탁 기호 해독 · 얼룩 제거 처방 가이드 (96호 /laundry-care/)
 * 순수 함수만 둡니다(DOM·localStorage 접근 없음).
 * 브라우저에서는 window.LaundryCalc, 검산 스크립트에서는 quickjs 로 같은 파일을 불러 씁니다.
 *
 * 규칙 요약
 *  · 기호 검색: 소문자·공백 제거 후 이름·뜻·주의·코스·키워드·분류명에 부분 문자열 포함
 *  · 기호 조합: 사전 순서(물세탁→표백→건조→다림질→드라이→기타)로 정렬, 중복 제거
 *  · 조합 충돌: 서로 모순되는 기호(예: 물세탁 금지 + 물세탁 가능)를 문장으로 알림
 *  · 세제량: 통돌이 7mL/kg · 드럼 4mL/kg × 오염도 배수(보통 1.0·심함 1.3·매우 심함 1.6)
 *           유연제 통돌이 3.5mL/kg · 드럼 2.5mL/kg, 예상 세탁수 통돌이 10L/kg · 드럼 6L/kg
 *           캡슐세제 4kg당 1개(매우 심함 +1, 최대 3개) — 모두 참고 기준치
 *  · 즐겨찾기 id: 처방 'stain:{얼룩}:{소재}' / 조합 'combo:{기호+기호...}'
 */
(function (root) {
  'use strict';

  var SYMBOL_CATS = ['wash', 'bleach', 'dry', 'iron', 'dryclean', 'other'];
  var CAT_LABEL = { wash: '물세탁', bleach: '표백', dry: '건조', iron: '다림질', dryclean: '드라이클리닝', other: '기타' };
  var CAT_EMOJI = { wash: '🪣', bleach: '🔺', dry: '🌬️', iron: '♨️', dryclean: '🧼', other: '🌀' };

  var STAIN_GROUPS = ['all', 'food', 'oil', 'ink', 'beauty', 'living'];
  var GROUP_LABEL = { all: '전체', food: '음식·음료', oil: '기름·지방', ink: '필기·접착', beauty: '화장품', living: '땀·생활오염' };

  var FABRICS = ['cotton', 'wool', 'denim', 'color'];
  var FABRIC_LABEL = { cotton: '면·폴리', wool: '울·실크', denim: '데님', color: '색깔옷' };

  var MAX_FAVS = 100;
  var MAX_LABEL = 80;

  var SAFETY_LINE = '염소계 표백제(락스)와 산성 세제(식초·구연산)는 절대 섞지 마세요.';

  /* 세제량 계산 참고 기준치 (단위: mL/kg, L/kg) */
  var DOSE = {
    soilFactor: { 1: 1.0, 2: 1.3, 3: 1.6 },
    soilLabel: { 1: '보통', 2: '심함', 3: '매우 심함' },
    detergentPerKg: { top: 7.0, drum: 4.0 },
    softenerPerKg: { top: 3.5, drum: 2.5 },
    waterPerKg: { top: 10, drum: 6 },
    capsulePer: 4,
    capsuleMax: 3
  };

  var WASH_OK = ['w30', 'w40', 'w60', 'w95', 'w30-weak', 'w30-vweak', 'w-hand'];
  var DC_OK = ['dc-p', 'dc-p-weak', 'dc-f', 'dc-w'];
  var IRON_OK = ['i-high', 'i-mid', 'i-low'];
  var BLEACH_OK = ['b-any', 'b-ox'];
  var TUMBLE_OK = ['d-tumble', 'd-tumble-low'];
  var NATURAL_ORDER = ['d-line', 'd-line-shade', 'd-flat', 'd-flat-shade', 'd-drip'];
  var NATURAL_TEXT = {
    'd-line': '줄에 걸어 자연건조',
    'd-line-shade': '그늘에 줄에 걸어 자연건조',
    'd-flat': '뉘어서 자연건조',
    'd-flat-shade': '그늘에 뉘어서 자연건조',
    'd-drip': '짜지 않고 줄에 걸어 건조'
  };
  var WASH_TEXT_ORDER = ['w95', 'w60', 'w40', 'w30', 'w30-weak', 'w30-vweak', 'w-hand'];
  var WASH_TEXT = {
    w95: '끓는 물 95℃ 이하',
    w60: '뜨거운 물 60℃ 이하',
    w40: '미지근한 물 40℃ 이하',
    w30: '찬물 30℃ 이하',
    'w30-weak': '찬물 30℃ 이하 · 약한 코스',
    'w30-vweak': '찬물 30℃ 이하 · 매우 약한 코스',
    'w-hand': '손세탁 · 40℃ 이하'
  };
  var IRON_TEXT_ORDER = ['i-high', 'i-mid', 'i-low'];
  var IRON_TEXT = {
    'i-high': '고온 다림질(약 200℃ 이하)',
    'i-mid': '중온 다림질(약 150℃ 이하)',
    'i-low': '저온 다림질(약 110℃ 이하)'
  };
  var DC_TEXT_ORDER = ['dc-p', 'dc-p-weak', 'dc-f', 'dc-w'];
  var DC_TEXT = {
    'dc-p': '드라이클리닝 가능(P)',
    'dc-p-weak': '드라이클리닝 약하게(P)',
    'dc-f': '석유계 드라이(F)',
    'dc-w': '전문 습세탁(W)'
  };

  /* ── 작은 도우미 ─────────────────────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function cleanStr(s, max) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function isISO(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    if (y < 1900 || y > 2200) return false;
    var t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }

  function indexOfStr(arr, v) {
    return (arr || []).indexOf(v);
  }

  function hasAny(set, ids) {
    for (var i = 0; i < ids.length; i++) if (set[ids[i]]) return true;
    return false;
  }

  /* ── 세탁 기호 ───────────────────────────────────────────── */
  function symbolCatLabel(cat) { return CAT_LABEL[cat] || CAT_LABEL.other; }
  function symbolCatEmoji(cat) { return CAT_EMOJI[cat] || CAT_EMOJI.other; }

  function searchSymbols(symbols, query, cat) {
    var list = symbols || [];
    var q = norm(query);
    var c = cat || 'all';
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (c !== 'all' && s.cat !== c) continue;
      if (q) {
        var hay = norm([s.name, s.meaning, s.caution, s.course, s.keywords, s.id, CAT_LABEL[s.cat]].join(' '));
        if (hay.indexOf(q) < 0) continue;
      }
      out.push(s);
    }
    return out;
  }

  function symbolCounts(symbols) {
    var out = { all: 0, wash: 0, bleach: 0, dry: 0, iron: 0, dryclean: 0, other: 0 };
    var list = symbols || [];
    out.all = list.length;
    for (var i = 0; i < list.length; i++) {
      var c = list[i].cat;
      if (out[c] !== undefined && c !== 'all') out[c]++;
    }
    return out;
  }

  function findSymbol(symbols, id) {
    var list = symbols || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* 사전 순서(물세탁→표백→건조→다림질→드라이→기타)대로 정리, 중복·모르는 id는 버림 */
  function orderSymbolIds(symbolIds, ids) {
    var order = symbolIds || [];
    var want = {};
    var src = ids || [];
    for (var i = 0; i < src.length; i++) {
      if (indexOfStr(order, src[i]) >= 0) want[src[i]] = true;
    }
    var out = [];
    for (var j = 0; j < order.length; j++) {
      if (want[order[j]]) out.push(order[j]);
    }
    return out;
  }

  function toggleSymbol(symbolIds, ids, id) {
    var cur = orderSymbolIds(symbolIds, ids);
    if (indexOfStr(symbolIds, id) < 0) return cur;
    var idx = cur.indexOf(id);
    if (idx >= 0) cur.splice(idx, 1);
    else cur.push(id);
    return orderSymbolIds(symbolIds, cur);
  }

  function comboItems(symbols, ids) {
    var order = [];
    var list = symbols || [];
    for (var i = 0; i < list.length; i++) order.push(list[i].id);
    var ordered = orderSymbolIds(order, ids);
    var out = [];
    for (var j = 0; j < ordered.length; j++) {
      var s = findSymbol(list, ordered[j]);
      if (s) out.push(s);
    }
    return out;
  }

  function comboSummary(symbols, ids) {
    var items = comboItems(symbols, ids);
    var out = [];
    for (var i = 0; i < items.length; i++) {
      out.push({
        id: items[i].id,
        cat: items[i].cat,
        catLabel: symbolCatLabel(items[i].cat),
        name: items[i].name,
        meaning: items[i].meaning
      });
    }
    return out;
  }

  function comboConflicts(symbols, ids) {
    var items = comboItems(symbols, ids);
    var set = {};
    for (var i = 0; i < items.length; i++) set[items[i].id] = true;
    var out = [];
    if (set['w-ban'] && hasAny(set, WASH_OK)) {
      out.push('물세탁 금지와 물세탁 기호가 함께 있어요. 라벨의 다른 줄을 뜻할 수 있으니 세탁소에 확인하세요.');
    }
    if (set['dc-ban'] && hasAny(set, DC_OK)) {
      out.push('드라이 금지와 드라이 기호가 함께 있어요. 라벨을 다시 확인하세요.');
    }
    if (set['i-ban'] && hasAny(set, IRON_OK)) {
      out.push('다림질 금지와 다림질 기호가 함께 있어요. 라벨을 다시 확인하세요.');
    }
    if (set['b-ban'] && hasAny(set, BLEACH_OK)) {
      out.push('표백 금지와 표백 기호가 함께 있어요. 라벨을 다시 확인하세요.');
    }
    if (set['d-tumble-ban'] && hasAny(set, TUMBLE_OK)) {
      out.push('건조기 금지와 건조기 기호가 함께 있어요. 라벨을 다시 확인하세요.');
    }
    if (set['b-any'] && set['b-ox']) {
      out.push('염소계 표백 가능과 산소계만 가능이 함께 있어요 — 안전하게 산소계 표백제만 쓰세요.');
    }
    if (set['w-ban'] && set['dc-ban']) {
      out.push('물세탁도 드라이클리닝도 금지된 조합이에요. 라벨의 전문 세탁 안내를 확인하거나 세탁소에 상담하세요.');
    }
    if (set['o-wring-ban'] && set['w-hand']) {
      out.push('손세탁과 짜기 금지 — 물기를 비틀지 말고 수건으로 눌러 빼세요.');
    }
    return out;
  }

  /* 분류별 종합 추천 코스 (선택된 분류만) */
  function comboCourseRows(symbols, ids) {
    var items = comboItems(symbols, ids);
    var set = {};
    for (var i = 0; i < items.length; i++) set[items[i].id] = true;
    var rows = [];

    /* 물세탁 */
    if (hasAny(set, ['w-ban'].concat(WASH_OK))) {
      var wtext = '';
      if (set['w-ban']) wtext = '물세탁 금지';
      else {
        for (var wi = 0; wi < WASH_TEXT_ORDER.length; wi++) {
          if (set[WASH_TEXT_ORDER[wi]]) { wtext = WASH_TEXT[WASH_TEXT_ORDER[wi]]; break; }
        }
      }
      if (wtext) rows.push({ cat: 'wash', label: CAT_LABEL.wash, text: wtext });
    }

    /* 표백 */
    if (hasAny(set, ['b-ban', 'b-ox', 'b-any'])) {
      var btext = set['b-ban'] ? '표백 금지' : (set['b-ox'] ? '산소계 표백제만' : '염소계 표백 가능(흰 면만)');
      rows.push({ cat: 'bleach', label: CAT_LABEL.bleach, text: btext });
    }

    /* 건조 */
    if (hasAny(set, NATURAL_ORDER.concat(['d-tumble', 'd-tumble-low', 'd-tumble-ban']))) {
      var parts = [];
      for (var ni = 0; ni < NATURAL_ORDER.length; ni++) {
        if (set[NATURAL_ORDER[ni]]) parts.push(NATURAL_TEXT[NATURAL_ORDER[ni]]);
      }
      if (set['d-tumble-ban']) parts.push('건조기 금지');
      else if (set['d-tumble-low']) parts.push('건조기 저온(60℃ 이하)');
      else if (set['d-tumble']) parts.push('건조기 가능(80℃ 이하)');
      if (parts.length) rows.push({ cat: 'dry', label: CAT_LABEL.dry, text: parts.join(' · ') });
    }

    /* 다림질 */
    if (hasAny(set, ['i-ban', 'i-steam-ban'].concat(IRON_OK))) {
      var itext = '';
      if (set['i-ban']) itext = '다림질 금지';
      else {
        for (var ii = 0; ii < IRON_TEXT_ORDER.length; ii++) {
          if (set[IRON_TEXT_ORDER[ii]]) { itext = IRON_TEXT[IRON_TEXT_ORDER[ii]]; break; }
        }
      }
      if (set['i-steam-ban']) itext = itext ? (itext + ' · 스팀 금지') : '스팀 금지';
      if (itext) rows.push({ cat: 'iron', label: CAT_LABEL.iron, text: itext });
    }

    /* 드라이클리닝 */
    if (hasAny(set, ['dc-ban'].concat(DC_TEXT_ORDER))) {
      var dtext = '';
      if (set['dc-ban']) dtext = '드라이클리닝 금지';
      else {
        var dparts = [];
        for (var di = 0; di < DC_TEXT_ORDER.length; di++) {
          if (set[DC_TEXT_ORDER[di]]) dparts.push(DC_TEXT[DC_TEXT_ORDER[di]]);
        }
        dtext = dparts.join(' · ');
      }
      if (dtext) rows.push({ cat: 'dryclean', label: CAT_LABEL.dryclean, text: dtext });
    }

    /* 기타 */
    if (set['o-wring-ban']) rows.push({ cat: 'other', label: CAT_LABEL.other, text: '짜기 금지' });

    return rows;
  }

  function comboLabel(symbols, ids) {
    var items = comboItems(symbols, ids);
    var names = [];
    for (var i = 0; i < items.length; i++) names.push(items[i].name);
    var label = names.join(' · ');
    if (label.length > MAX_LABEL) label = label.slice(0, MAX_LABEL - 1) + '…';
    return label;
  }

  function comboText(symbols, ids) {
    var items = comboItems(symbols, ids);
    var lines = ['🧺 내 옷 택 조합 요약'];
    if (!items.length) {
      lines.push('선택한 기호가 없어요.');
      return lines.join('\n');
    }
    var rows = comboCourseRows(symbols, ids);
    for (var i = 0; i < rows.length; i++) lines.push('· ' + rows[i].label + ': ' + rows[i].text);
    var conflicts = comboConflicts(symbols, ids);
    for (var j = 0; j < conflicts.length; j++) lines.push('⚠ ' + conflicts[j]);
    lines.push('※ ' + SAFETY_LINE);
    return lines.join('\n');
  }

  /* ── 얼룩 처방 ───────────────────────────────────────────── */
  function stainGroupLabel(g) { return GROUP_LABEL[g] || GROUP_LABEL.all; }
  function fabricLabel(f) { return FABRIC_LABEL[f] || FABRIC_LABEL.cotton; }

  function searchStains(stains, query, group) {
    var list = stains || [];
    var q = norm(query);
    var g = group || 'all';
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (g !== 'all' && s.group !== g) continue;
      if (q) {
        var hay = norm([s.name, s.keywords, s.group, GROUP_LABEL[s.group]].join(' '));
        if (hay.indexOf(q) < 0) continue;
      }
      out.push(s);
    }
    return out;
  }

  function stainCounts(stains) {
    var out = { all: 0, food: 0, oil: 0, ink: 0, beauty: 0, living: 0 };
    var list = stains || [];
    out.all = list.length;
    for (var i = 0; i < list.length; i++) {
      var g = list[i].group;
      if (out[g] !== undefined && g !== 'all') out[g]++;
    }
    return out;
  }

  function findStain(stains, id) {
    var list = stains || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* 얼룩 × 소재 → 처방 객체. 잘못된 소재는 면·폴리로 보정, 얼룩이 없으면 null */
  function getRx(stain, fabricId) {
    if (!stain || !stain.fabric) return null;
    var f = FABRICS.indexOf(fabricId) >= 0 ? fabricId : 'cotton';
    var fb = stain.fabric[f];
    if (!fb) return null;
    return {
      ok: true,
      stainId: stain.id,
      name: stain.name,
      emoji: stain.emoji || '',
      group: stain.group || 'living',
      fabric: f,
      fabricLabel: FABRIC_LABEL[f],
      golden: stain.golden || '',
      never: (stain.never || []).concat(fb.neverPlus || []),
      steps: (fb.steps || []).slice(),
      temp: fb.temp || '',
      safety: SAFETY_LINE
    };
  }

  function rxKey(stainId, fabricId) {
    var f = FABRICS.indexOf(fabricId) >= 0 ? fabricId : 'cotton';
    return 'stain:' + String(stainId == null ? '' : stainId) + ':' + f;
  }

  function rxText(rx) {
    if (!rx) return '';
    var lines = ['🧺 얼룩 처방 · ' + rx.name + ' (' + rx.fabricLabel + ')'];
    lines.push('⏱ 골든타임: ' + rx.golden);
    lines.push('🚫 절대 금지: ' + rx.never.join(' / '));
    var steps = rx.steps || [];
    for (var i = 0; i < steps.length; i++) lines.push((i + 1) + '. ' + steps[i]);
    lines.push('🌡 권장 물 온도: ' + rx.temp);
    lines.push('※ ' + SAFETY_LINE);
    return lines.join('\n');
  }

  /* ── 세탁량 · 세제 투입량 계산 ───────────────────────────── */
  function clampNum(v, min, max, def) {
    var n = Number(v);
    if (!isFinite(n)) n = def;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function sanitizeCalc(raw) {
    var r = raw || {};
    var loadKg = Math.round(clampNum(r.loadKg, 0, 40, 5) * 10) / 10;
    var capKg = Math.round(clampNum(r.capKg, 4, 30, 10) * 10) / 10;
    var machine = r.machine === 'drum' ? 'drum' : 'top';
    var soil = Math.round(clampNum(r.soil, 1, 3, 1));
    return { loadKg: loadKg, capKg: capKg, machine: machine, soil: soil };
  }

  function calcDose(raw) {
    var c = sanitizeCalc(raw);
    var sf = DOSE.soilFactor[c.soil];
    var fillPct = Math.round(c.loadKg / c.capKg * 100);
    var detergentMl = Math.round(c.loadKg * DOSE.detergentPerKg[c.machine] * sf);
    var softenerMl = Math.round(c.loadKg * DOSE.softenerPerKg[c.machine]);
    var waterL = Math.round(c.loadKg * DOSE.waterPerKg[c.machine]);
    var capsuleCount = c.loadKg <= 0 ? 0 : Math.min(DOSE.capsuleMax, Math.ceil(c.loadKg / DOSE.capsulePer) + (c.soil >= 3 ? 1 : 0));
    var fillLabel = fillPct > 100 ? '용량 초과' : (fillPct >= 86 ? '가득 참' : (fillPct >= 50 ? '적정' : (fillPct > 0 ? '여유' : '빈 통')));
    var warnings = [];
    if (c.loadKg <= 0) warnings.push('빨랫감 양을 입력하면 세제량을 계산해요.');
    else if (c.loadKg > c.capKg) warnings.push('빨랫감이 세탁기 용량보다 많아요. 나눠서 세탁하세요.');
    else if (fillPct > 85) warnings.push('빨랫감이 용량의 85%를 넘어요. 물살이 닿지 않아 덜 빠져요.');
    var tips = [];
    if (c.soil >= 3) tips.push('오염도가 매우 심하면 세제를 더 넣기보다 30분 불리거나 헹굼을 한 번 더 하세요.');
    tips.push('세제를 2배 넣어도 2배로 깨끗해지지 않아요. 남은 세제는 옷에 눌어붙고 피부를 자극해요.');
    return {
      loadKg: c.loadKg, capKg: c.capKg, machine: c.machine, soil: c.soil, soilFactor: sf,
      fillPct: fillPct, fillLabel: fillLabel,
      detergentMl: detergentMl, softenerMl: softenerMl, waterL: waterL, capsuleCount: capsuleCount,
      overload: c.loadKg > c.capKg,
      warnings: warnings, tips: tips
    };
  }

  function fmtNum(n) {
    var v = Math.round(Number(n) * 10) / 10;
    if (!isFinite(v)) return '0';
    if (Math.floor(v) === v) return String(v);
    return String(v);
  }

  function doseText(d) {
    if (!d) return '';
    var ml = d.machine === 'drum' ? '드럼' : '통돌이';
    var soilLabel = DOSE.soilLabel[d.soil] || DOSE.soilLabel[1];
    var lines = ['🧺 세제량 계산 · ' + ml + ' ' + fmtNum(d.capKg) + 'kg · 빨랫감 ' + fmtNum(d.loadKg) + 'kg (' + d.fillPct + '%)'];
    lines.push('· 권장 세제: ' + d.detergentMl + 'mL (액체세제 기준 · 오염도 ' + soilLabel + ')');
    lines.push('· 섬유유연제: ' + d.softenerMl + 'mL');
    lines.push('· 예상 세탁수: ' + d.waterL + 'L');
    lines.push('· 캡슐세제: ' + d.capsuleCount + '개 (1개 = 4kg 기준)');
    var w = d.warnings || [];
    for (var i = 0; i < w.length; i++) lines.push('⚠ ' + w[i]);
    lines.push('※ 참고 기준치예요. 세제 뚜껑 눈금과 제조사 권장량을 우선하세요.');
    return lines.join('\n');
  }

  /* ── 상태 · 즐겨찾기 · 백업 ───────────────────────────────── */
  function emptyCalc() { return { loadKg: 5, capKg: 10, machine: 'top', soil: 1 }; }

  function emptyState() { return { v: 1, favs: [], calc: emptyCalc() }; }

  function makeValid(cfg) {
    var c = cfg || {};
    return {
      stainIds: (c.stains || []).map(function (s) { return s.id; }),
      symbolIds: (c.symbols || []).map(function (s) { return s.id; }),
      fabricIds: (c.fabrics || []).map(function (f) { return f.id; })
    };
  }

  function copyState(state) {
    var st = state || emptyState();
    var favs = (st.favs || []).map(function (f) {
      return {
        id: f.id, type: f.type, stain: f.stain || '', fabric: f.fabric || '',
        symbols: (f.symbols || []).slice(), label: f.label || '', added: f.added || ''
      };
    });
    return { v: 1, favs: favs, calc: sanitizeCalc(st.calc || emptyCalc()) };
  }

  function sanitizeFav(raw, valid) {
    if (!raw || typeof raw !== 'object') return null;
    var v = valid || { stainIds: [], symbolIds: [], fabricIds: [] };
    var type = raw.type === 'combo' ? 'combo' : (raw.type === 'stain' ? 'stain' : '');
    if (!type) return null;
    if (type === 'stain') {
      var sid = cleanStr(raw.stain, 30);
      var fid = FABRICS.indexOf(raw.fabric) >= 0 ? raw.fabric : 'cotton';
      if (!sid || (v.stainIds || []).indexOf(sid) < 0) return null;
      return {
        id: 'stain:' + sid + ':' + fid, type: 'stain', stain: sid, fabric: fid, symbols: [],
        label: cleanStr(raw.label, MAX_LABEL) || ('stain:' + sid + ':' + fid),
        added: isISO(raw.added) ? raw.added : ''
      };
    }
    var syms = orderSymbolIds(v.symbolIds || [], Array.isArray(raw.symbols) ? raw.symbols : []);
    if (!syms.length) return null;
    return {
      id: 'combo:' + syms.join('+'), type: 'combo', stain: '', fabric: '', symbols: syms,
      label: cleanStr(raw.label, MAX_LABEL) || ('combo:' + syms.join('+')),
      added: isISO(raw.added) ? raw.added : ''
    };
  }

  function sanitizeState(raw, valid) {
    var state = emptyState();
    if (!raw || typeof raw !== 'object') return state;
    state.calc = sanitizeCalc(raw.calc);
    var arr = Array.isArray(raw.favs) ? raw.favs : [];
    var seen = {};
    for (var i = 0; i < arr.length && state.favs.length < MAX_FAVS; i++) {
      var f = sanitizeFav(arr[i], valid);
      if (!f) continue;
      if (seen[f.id]) continue;
      seen[f.id] = true;
      state.favs.push(f);
    }
    return state;
  }

  function exportPayload(state, nowISO) {
    var st = copyState(state);
    return {
      app: 'laundry-care',
      version: 1,
      exportedAt: nowISO || new Date().toISOString(),
      favs: st.favs,
      calc: st.calc
    };
  }

  /* 백업 문자열/객체 → 정리된 상태. 다른 앱 백업이거나 형식이 아니면 null */
  function importPayload(raw, valid) {
    var obj = raw;
    if (typeof obj === 'string') {
      try { obj = JSON.parse(obj); } catch (e) { return null; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.app && obj.app !== 'laundry-care') return null;
    if (!Array.isArray(obj.favs) && !obj.calc) return null;
    return sanitizeState(obj, valid);
  }

  function makeStainFav(stain, fabricId, todayISO) {
    if (!stain || !stain.id) return null;
    var f = FABRICS.indexOf(fabricId) >= 0 ? fabricId : 'cotton';
    return {
      id: 'stain:' + stain.id + ':' + f, type: 'stain', stain: stain.id, fabric: f, symbols: [],
      label: cleanStr(stain.name + ' · ' + FABRIC_LABEL[f], MAX_LABEL),
      added: isISO(todayISO) ? todayISO : ''
    };
  }

  function makeComboFav(symbols, ids, todayISO) {
    var order = [];
    var list = symbols || [];
    for (var i = 0; i < list.length; i++) order.push(list[i].id);
    var ordered = orderSymbolIds(order, ids);
    if (!ordered.length) return null;
    return {
      id: 'combo:' + ordered.join('+'), type: 'combo', stain: '', fabric: '', symbols: ordered,
      label: comboLabel(list, ordered),
      added: isISO(todayISO) ? todayISO : ''
    };
  }

  function findFav(state, id) {
    var favs = (state && state.favs) || [];
    for (var i = 0; i < favs.length; i++) if (favs[i].id === id) return favs[i];
    return null;
  }

  function hasFav(state, id) { return !!findFav(state, id); }

  function toggleFav(state, fav) {
    var st = copyState(state);
    if (!fav || !fav.id) return { state: state, added: false, fav: null };
    var idx = -1;
    for (var i = 0; i < st.favs.length; i++) if (st.favs[i].id === fav.id) { idx = i; break; }
    if (idx >= 0) {
      st.favs.splice(idx, 1);
      return { state: st, added: false, fav: fav };
    }
    st.favs.unshift({
      id: fav.id, type: fav.type, stain: fav.stain || '', fabric: fav.fabric || '',
      symbols: (fav.symbols || []).slice(), label: fav.label || fav.id, added: fav.added || ''
    });
    if (st.favs.length > MAX_FAVS) st.favs = st.favs.slice(0, MAX_FAVS);
    return { state: st, added: true, fav: fav };
  }

  function removeFav(state, id) {
    var st = copyState(state);
    var before = st.favs.length;
    st.favs = st.favs.filter(function (f) { return f.id !== id; });
    return { state: st, ok: st.favs.length !== before };
  }

  function setCalc(state, input) {
    var st = copyState(state);
    st.calc = sanitizeCalc(input);
    return st;
  }

  root.LaundryCalc = {
    SYMBOL_CATS: SYMBOL_CATS,
    CAT_LABEL: CAT_LABEL,
    CAT_EMOJI: CAT_EMOJI,
    STAIN_GROUPS: STAIN_GROUPS,
    GROUP_LABEL: GROUP_LABEL,
    FABRICS: FABRICS,
    FABRIC_LABEL: FABRIC_LABEL,
    MAX_FAVS: MAX_FAVS,
    MAX_LABEL: MAX_LABEL,
    SAFETY_LINE: SAFETY_LINE,
    DOSE: DOSE,

    pad2: pad2,
    cleanStr: cleanStr,
    norm: norm,
    isISO: isISO,

    symbolCatLabel: symbolCatLabel,
    symbolCatEmoji: symbolCatEmoji,
    searchSymbols: searchSymbols,
    symbolCounts: symbolCounts,
    findSymbol: findSymbol,
    orderSymbolIds: orderSymbolIds,
    toggleSymbol: toggleSymbol,
    comboItems: comboItems,
    comboSummary: comboSummary,
    comboConflicts: comboConflicts,
    comboCourseRows: comboCourseRows,
    comboLabel: comboLabel,
    comboText: comboText,

    stainGroupLabel: stainGroupLabel,
    fabricLabel: fabricLabel,
    searchStains: searchStains,
    stainCounts: stainCounts,
    findStain: findStain,
    getRx: getRx,
    rxKey: rxKey,
    rxText: rxText,

    sanitizeCalc: sanitizeCalc,
    calcDose: calcDose,
    fmtNum: fmtNum,
    doseText: doseText,

    emptyCalc: emptyCalc,
    emptyState: emptyState,
    makeValid: makeValid,
    copyState: copyState,
    sanitizeFav: sanitizeFav,
    sanitizeState: sanitizeState,
    exportPayload: exportPayload,
    importPayload: importPayload,
    makeStainFav: makeStainFav,
    makeComboFav: makeComboFav,
    findFav: findFav,
    hasFav: hasFav,
    toggleFav: toggleFav,
    removeFav: removeFav,
    setCalc: setCalc
  };
})(typeof window !== 'undefined' ? window : this);
