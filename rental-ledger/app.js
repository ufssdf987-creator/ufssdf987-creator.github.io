/*!
 * app.js — 임대사업자 월세 장부 화면
 * 계산은 calc.js(RLCalc)가 하고, 여기서는 저장·입력·표시를 맡습니다.
 * 저장: localStorage 한 곳. 서버 전송 없음.
 */
(function () {
  "use strict";

  var VERSION = "1.0.1";
  var KEY = "rentalLedger.v1";
  var calc = window.RLCalc;
  if (!calc) return;

  var $ = function (id) { return document.getElementById(id); };
  var wonFmt = new Intl.NumberFormat("ko-KR");
  var TYPES = {
    house_reg: { label: "주택 임대 (등록)", short: "등록", badge: "badge--reg" },
    house_unreg: { label: "주택 임대 (미등록)", short: "미등록", badge: "badge--unreg" },
    shop: { label: "상가·오피스텔", short: "상가", badge: "badge--shop" },
    short: { label: "단기임대 (숙박)", short: "단기", badge: "badge--short" }
  };
  var EXP_CATS = ["관리비", "수리비", "중개수수료", "세금·공과금", "대출이자", "기타"];
  var WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  function won(n) {
    var v = Math.round(Number(n) || 0);
    return wonFmt.format(v) + "원";
  }
  function smallWon(n) {
    var v = Math.round(Number(n) || 0);
    if (Math.abs(v) >= 100000000) return (v / 100000000).toFixed(v % 100000000 === 0 ? 0 : 1) + "억";
    if (Math.abs(v) >= 10000) return wonFmt.format(Math.round(v / 10000)) + "만";
    return wonFmt.format(v);
  }
  function pct(v, digits) {
    return (Math.round((Number(v) || 0) * 1000) / 10).toFixed(digits == null ? 0 : digits) + "%";
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function ymNow() { return todayISO().slice(0, 7); }
  function ymOfOffset(ym, delta) {
    var y = Number(ym.slice(0, 4));
    var m = Number(ym.slice(5, 7)) - 1 + delta;
    var d = new Date(y, m, 1);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1);
  }
  function ymLabel(ym) { return ym.slice(0, 4) + "년 " + Number(ym.slice(5, 7)) + "월"; }
  function daysIn(ym) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    return new Date(y, m, 0).getDate();
  }
  function firstDow(ym) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    return new Date(y, m - 1, 1).getDay();
  }
  function uid() {
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ── 상태 ─────────────────────────────────────────────────── */
  var state = load();
  var ui = {
    tab: "collect",
    cm: ymNow(),
    sm: ymNow(),
    year: Number(ymNow().slice(0, 4)),
    shortProp: null
  };

  function blankState() {
    return {
      v: 1,
      props: [],
      months: {},
      short: {},
      settings: {
        taxMode: "auto",
        includeMaint: false,
        otherIncome: 0,
        otherDeduction: 1500000,
        includeDeemed: true,
        deemedRate: 3.1,
        luxuryTwo: false,
        vatMode: "none",
        vatInput: 0,
        manual: null,
        bizReg: null
      }
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      var s = JSON.parse(raw);
      if (!s || typeof s !== "object") return blankState();
      s.props = Array.isArray(s.props) ? s.props : [];
      s.months = s.months && typeof s.months === "object" ? s.months : {};
      s.short = s.short && typeof s.short === "object" ? s.short : {};
      var base = blankState().settings;
      s.settings = Object.assign(base, s.settings || {});
      return s;
    } catch (e) {
      return blankState();
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast("저장 공간이 가득 찼습니다. 백업 후 오래된 기록을 지워 주세요."); }
  }

  function propsOf(kind) {
    var out = [];
    for (var i = 0; i < state.props.length; i++) {
      var p = state.props[i];
      if (kind === "short" ? p.type === "short" : p.type !== "short") out.push(p);
    }
    return out;
  }
  function byId(id) {
    for (var i = 0; i < state.props.length; i++) if (state.props[i].id === id) return state.props[i];
    return null;
  }
  function propName(p) {
    if (!p) return "공통";
    var unit = p.unit ? " " + p.unit : "";
    return (p.label || "이름 없는 물건") + unit;
  }
  function monthData(ym) {
    if (!state.months[ym]) state.months[ym] = { pays: {}, exps: [] };
    var m = state.months[ym];
    if (!m.pays) m.pays = {};
    if (!Array.isArray(m.exps)) m.exps = [];
    return m;
  }
  function shortMonth(ym, propId, create) {
    if (!state.short[ym]) {
      if (!create) return {};
      state.short[ym] = {};
    }
    if (!propId) return {};
    if (!state.short[ym][propId]) {
      if (!create) return {};
      state.short[ym][propId] = {};
    }
    return state.short[ym][propId];
  }

  /* ── 토스트 ───────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("is-on"); }, 1800);
  }

  /* ── 탭 ───────────────────────────────────────────────────── */
  function setTab(name) {
    ui.tab = name;
    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute("data-tab") === name;
      tabs[i].classList.toggle("is-on", on);
      tabs[i].setAttribute("aria-selected", on ? "true" : "false");
    }
    var panels = document.querySelectorAll(".panel");
    for (var j = 0; j < panels.length; j++) panels[j].hidden = panels[j].id !== "panel-" + name;
    if (name === "collect") renderCollect();
    if (name === "short") renderShort();
    if (name === "props") renderProps();
    if (name === "year") renderYear();
    if (name === "tax") renderTax();
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (e) { /* ignore */ }
  }

  /* ── 수납 ─────────────────────────────────────────────────── */
  function renderCollect() {
    var ym = ui.cm;
    $("collectMonthLabel").textContent = ymLabel(ym);
    var isNow = ym === ymNow();
    $("collectMonthSub").textContent = isNow ? "이번 달 · 입금일 기준" : "입금일 기준";
    var props = propsOf("rent");
    var sum = calc.monthSummary(props, state.months[ym] || {}, isNow ? todayISO() : null);

    $("collectReceived").textContent = won(sum.received);
    $("collectRate").textContent = "예정 " + won(sum.expected) + " · 수납률 " + pct(sum.rate);
    $("collectDone").textContent = "완료 " + sum.doneCount;
    $("collectDue").textContent = "미납 " + sum.dueCount;
    $("collectDue").classList.toggle("pill--due", sum.dueCount > 0);
    $("collectDue").classList.toggle("pill--muted", sum.dueCount === 0);
    var meter = $("collectMeter");
    meter.style.width = Math.min(100, Math.round(sum.rate * 100)) + "%";
    meter.classList.toggle("is-low", sum.rate < 0.5);
    $("collectExpense").textContent = won(sum.expenses);
    $("collectNet").textContent = won(sum.net);

    var list = $("collectList");
    if (!props.length) {
      list.innerHTML = '<div class="card"><p class="empty-line">등록된 임대 물건이 없습니다. <b>물건</b> 탭에서 첫 물건을 등록하거나 <b>예시로 채워보기</b>를 눌러 보세요.</p></div>';
    } else {
      var html = "";
      for (var i = 0; i < props.length; i++) {
        html += payCard(props[i], state.months[ym] || {}, isNow);
      }
      list.innerHTML = html;
    }

    renderExpenses(ym);
    bindCollectEvents();
  }

  function payCard(p, mon, isNow) {
    var pay = (mon.pays || {})[p.id];
    var done = !!(pay && pay.done);
    var expected = (Number(p.rent) || 0) + (Number(p.maint) || 0);
    var day = Number(p.dueDay) || 0;
    var overdue = false;
    if (isNow && !done && day) overdue = Number(todayISO().slice(8, 10)) > day;
    var cls = "pay-card" + (done ? " is-done" : "") + (overdue ? " is-overdue" : "");
    var type = TYPES[p.type] || TYPES.house_unreg;
    var amount = done ? ((pay.rent == null ? Number(p.rent) || 0 : Number(pay.rent) || 0) + (pay.maint == null ? Number(p.maint) || 0 : Number(pay.maint) || 0)) : expected;
    var stateText = done ? "입금 완료" : (overdue ? "미납 " + (Number(todayISO().slice(8, 10)) - day) + "일" : "입금 대기");
    var dateText = done && pay.date ? pay.date.slice(5).replace("-", "/") : "";
    var sub = [];
    if (day) sub.push("입금일 " + day + "일");
    sub.push("월세 " + smallWon(p.rent));
    if (Number(p.maint)) sub.push("관리비 " + smallWon(p.maint));

    var btnText = done
      ? "입금 완료 " + (dateText ? "· " + dateText : "") + " · " + won(amount)
      : "입금 대기 · 눌러서 완료";
    var btnSub = done
      ? "눌러서 금액·날짜를 고치거나 취소"
      : (overdue ? "입금일이 지났습니다. 받았으면 눌러 완료하세요." : "월세 " + won(expected) + " 입금되면 누르세요");

    return ''
      + '<article class="' + cls + '" data-prop="' + esc(p.id) + '">'
      + '  <div class="pay-head">'
      + '    <div class="pay-title">'
      + '      <b><span class="badge ' + type.badge + '">' + type.short + '</span>' + esc(propName(p)) + '</b>'
      + '      <small>' + sub.join(" · ") + '</small>'
      + '    </div>'
      + '    <div class="pay-amount">' + won(amount) + '<small>' + esc(stateText) + '</small></div>'
      + '  </div>'
      + '  <button type="button" class="pay-btn" data-pay="' + esc(p.id) + '" aria-pressed="' + (done ? "true" : "false") + '">'
      + '    <span class="pay-btn__mark" aria-hidden="true">' + (done ? "✓" : "·") + '</span>'
      + '    <span class="pay-btn__text">' + esc(btnText) + '<small>' + esc(btnSub) + '</small></span>'
      + '  </button>'
      + '</article>';
  }

  function bindCollectEvents() {
    var btns = document.querySelectorAll("[data-pay]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        openPaySheet(this.getAttribute("data-pay"));
      });
    }
  }

  function openPaySheet(propId) {
    var p = byId(propId);
    if (!p) return;
    var mon = monthData(ui.cm);
    var pay = mon.pays[propId];
    var done = !!(pay && pay.done);
    var isNow = ui.cm === ymNow();
    var date = pay && pay.date ? pay.date : (isNow ? todayISO() : ui.cm + "-" + pad(Math.min(Number(p.dueDay) || 1, daysIn(ui.cm))));
    openSheet({
      title: propName(p) + " · 입금 " + (done ? "수정" : "완료"),
      fields: [
        { name: "date", label: "입금일", type: "date", value: date },
        { name: "rent", label: "월세 실수령", type: "money", value: pay && pay.rent != null ? pay.rent : p.rent },
        { name: "maint", label: "관리비 실수령", type: "money", value: pay && pay.maint != null ? pay.maint : p.maint }
      ],
      submitLabel: done ? "수정 저장" : "입금 완료로 표시",
      deleteLabel: done ? "입금 취소" : null,
      onSubmit: function (v) {
        mon.pays[propId] = { done: true, date: v.date || todayISO(), rent: v.rent, maint: v.maint };
        save();
        renderCollect();
        toast(propName(p) + " 입금 완료 " + won(v.rent + v.maint));
      },
      onDelete: function () {
        delete mon.pays[propId];
        save();
        renderCollect();
        toast("입금 대기로 되돌렸습니다.");
      }
    });
  }

  function renderExpenses(ym) {
    var mon = state.months[ym] || {};
    var list = mon.exps || [];
    var box = $("expenseList");
    if (!list.length) {
      box.innerHTML = "";
      $("expenseEmpty").hidden = false;
      return;
    }
    $("expenseEmpty").hidden = true;
    list.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    var html = "";
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var p = byId(e.propId);
      html += ''
        + '<li class="exp-item">'
        + '  <span class="exp-item__cat">' + esc(e.cat || "기타") + '</span>'
        + '  <span class="exp-item__text">' + esc(p ? propName(p) : "공통") + (e.memo ? ' · ' + esc(e.memo) : '')
        + '    <small>' + esc(e.date || "") + '</small></span>'
        + '  <span class="exp-item__amt">' + won(e.amount) + '</span>'
        + '  <button type="button" class="exp-item__del" data-del-exp="' + esc(e.id) + '" aria-label="경비 삭제">✕</button>'
        + '</li>';
    }
    box.innerHTML = html;
    var dels = box.querySelectorAll("[data-del-exp]");
    for (var j = 0; j < dels.length; j++) {
      dels[j].addEventListener("click", function () {
        var id = this.getAttribute("data-del-exp");
        var list2 = monthData(ui.cm).exps;
        state.months[ui.cm].exps = list2.filter(function (x) { return x.id !== id; });
        save();
        renderCollect();
        toast("경비를 삭제했습니다.");
      });
    }
  }

  function openExpenseSheet() {
    var props = propsOf("rent");
    var opts = [{ value: "", label: "공통(물건 구분 없음)" }];
    for (var i = 0; i < props.length; i++) opts.push({ value: props[i].id, label: propName(props[i]) });
    openSheet({
      title: "경비 추가 · " + ymLabel(ui.cm),
      fields: [
        { name: "propId", label: "물건", type: "select", options: opts, value: props.length ? props[0].id : "" },
        { name: "cat", label: "항목", type: "select", options: EXP_CATS.map(function (c) { return { value: c, label: c }; }), value: "수리비" },
        { name: "amount", label: "금액", type: "money", value: 0, required: true },
        { name: "date", label: "지출일", type: "date", value: ui.cm === ymNow() ? todayISO() : ui.cm + "-15" },
        { name: "memo", label: "메모 (선택)", type: "text", value: "", placeholder: "예: 보일러 수리" }
      ],
      submitLabel: "경비 저장",
      onSubmit: function (v) {
        if (!v.amount) { toast("금액을 넣어 주세요."); return false; }
        var mon = monthData(ui.cm);
        mon.exps.push({ id: uid(), propId: v.propId || "", cat: v.cat, amount: v.amount, date: v.date, memo: v.memo || "" });
        save();
        renderCollect();
        toast("경비 " + won(v.amount) + "을 기록했습니다.");
      }
    });
  }

  function payAll() {
    var ym = ui.cm;
    var mon = monthData(ym);
    var props = propsOf("rent");
    var isNow = ym === ymNow();
    var n = 0;
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var pay = mon.pays[p.id];
      if (pay && pay.done) continue;
      var date = isNow ? todayISO() : ym + "-" + pad(Math.min(Number(p.dueDay) || 5, daysIn(ym)));
      mon.pays[p.id] = { done: true, date: date, rent: Number(p.rent) || 0, maint: Number(p.maint) || 0 };
      n++;
    }
    if (!n) { toast("이미 모든 물건이 입금 완료입니다."); return; }
    save();
    renderCollect();
    toast(n + "건을 입금 완료로 표시했습니다.");
  }

  /* ── 단기임대 달력 ────────────────────────────────────────── */
  function shortEntries(ym, propId) {
    return shortMonth(ym, propId, false);
  }
  function shortTotals(ym) {
    var sum = { revenue: 0, cost: 0, booked: 0, cleaned: 0 };
    var sp = propsOf("short");
    for (var i = 0; i < sp.length; i++) {
      var s = calc.shortSummary(shortEntries(ym, sp[i].id), daysIn(ym));
      sum.revenue += s.revenue; sum.cost += s.cost; sum.booked += s.booked; sum.cleaned += s.cleaned;
    }
    return sum;
  }
  function renderShort() {
    var ym = ui.sm;
    $("shortMonthLabel").textContent = ymLabel(ym);
    var props = propsOf("short");
    var sel = $("shortProp");
    var keep = ui.shortProp;
    if (!keep || !props.some(function (p) { return p.id === keep; })) {
      ui.shortProp = props.length ? props[0].id : null;
    }
    sel.innerHTML = props.length
      ? props.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === ui.shortProp ? " selected" : "") + '>' + esc(propName(p)) + '</option>'; }).join("")
      : '<option value="">숙박 물건 없음</option>';
    $("shortPropHelp").hidden = props.length > 0;

    renderCalendar(ym, ui.shortProp);
    renderShortSummary(ym);
    renderShortList(ym, ui.shortProp);
  }

  function renderCalendar(ym, propId) {
    var grid = $("calGrid");
    var total = daysIn(ym);
    var pad0 = firstDow(ym);
    var entries = propId ? shortEntries(ym, propId) : {};
    var today = todayISO();
    var html = '<div class="cal-week" aria-hidden="true">' + WEEK.map(function (w) { return "<span>" + w + "</span>"; }).join("") + '</div><div class="cal-grid">';
    for (var b = 0; b < pad0; b++) html += '<span class="cal-cell is-out" aria-hidden="true"></span>';
    for (var d = 1; d <= total; d++) {
      var key = String(d);
      var e = entries[key] || {};
      var dateStr = ym + "-" + pad(d);
      var cls = "cal-cell";
      if (e.booked) cls += " is-book";
      if (dateStr === today) cls += " is-today";
      var marks = "";
      if (e.booked) marks += '<i class="dot dot--book"></i>';
      if (e.clean) marks += '<i class="dot dot--clean"></i>';
      if (Number(e.paid) > 0) marks += '<i class="dot dot--pay"></i>';
      var amt = Number(e.paid) > 0 ? '<span class="cal-amt">' + smallWon(e.paid) + '</span>' : "";
      if (amt) cls += " has-amt";
      var label = d + "일" + (e.booked ? " 예약" : "") + (e.clean ? " 청소" : "") + (Number(e.paid) > 0 ? " 정산 " + won(e.paid) : "");
      html += '<button type="button" class="' + cls + '" data-day="' + d + '" aria-label="' + esc(label) + '">'
        + '<span class="cal-day">' + d + '</span>'
        + '<span class="cal-mark">' + marks + '</span>' + amt + '</button>';
    }
    var tail = (7 - ((pad0 + total) % 7)) % 7;
    for (var t = 0; t < tail; t++) html += '<span class="cal-cell is-out" aria-hidden="true"></span>';
    html += "</div>";
    grid.innerHTML = html;
    var cells = grid.querySelectorAll("[data-day]");
    for (var i = 0; i < cells.length; i++) {
      cells[i].addEventListener("click", function () {
        openDaySheet(Number(this.getAttribute("data-day")));
      });
    }
  }

  function renderShortSummary(ym) {
    var propId = ui.shortProp;
    if (!propId) {
      $("shortRevenue").textContent = "0원";
      $("shortSub").textContent = "숙박 물건을 먼저 등록하세요.";
      $("shortOccupancy").textContent = "가동률 0%";
      $("shortMeter").style.width = "0%";
      $("shortBooked").textContent = "0일";
      $("shortCost").textContent = "0원";
      $("shortAdr").textContent = "0원";
      return;
    }
    var s = calc.shortSummary(shortEntries(ym, propId), daysIn(ym));
    $("shortRevenue").textContent = won(s.revenue);
    $("shortSub").textContent = "순수익 " + won(s.net) + " · 예약 " + s.booked + "일";
    $("shortOccupancy").textContent = "가동률 " + pct(s.occupancy);
    var meter = $("shortMeter");
    meter.style.width = Math.min(100, Math.round(s.occupancy * 100)) + "%";
    meter.classList.toggle("is-low", s.occupancy < 0.4);
    $("shortBooked").textContent = s.booked + "일 / 청소 " + s.cleaned + "일";
    $("shortCost").textContent = won(s.cost);
    $("shortAdr").textContent = won(s.adr);
  }

  function renderShortList(ym, propId) {
    var box = $("shortList");
    var entries = propId ? shortEntries(ym, propId) : {};
    var days = Object.keys(entries).map(Number).filter(function (d) { return !!entries[String(d)] && (entries[String(d)].booked || entries[String(d)].clean || Number(entries[String(d)].paid) > 0 || Number(entries[String(d)].cost) > 0 || entries[String(d)].memo); }).sort(function (a, b) { return a - b; });
    if (!days.length) {
      box.innerHTML = "";
      $("shortEmpty").hidden = false;
      return;
    }
    $("shortEmpty").hidden = true;
    var html = "";
    for (var i = 0; i < days.length; i++) {
      var d = days[i];
      var e = entries[String(d)];
      var tags = [];
      if (e.booked) tags.push("예약");
      if (e.clean) tags.push("청소 완료");
      html += ''
        + '<li class="exp-item">'
        + '  <button type="button" class="mini-btn" data-short-day="' + d + '">' + d + '일</button>'
        + '  <span class="exp-item__text">' + (tags.length ? tags.join(" · ") : "기록") + (e.memo ? ' · ' + esc(e.memo) : '')
        + '    <small>' + ym + "-" + pad(d) + '</small></span>'
        + '  <span class="exp-item__amt">' + (Number(e.paid) > 0 ? won(e.paid) : "—") + '</span>'
        + '</li>';
    }
    box.innerHTML = html;
    var btns = box.querySelectorAll("[data-short-day]");
    for (var j = 0; j < btns.length; j++) {
      btns[j].addEventListener("click", function () {
        openDaySheet(Number(this.getAttribute("data-short-day")));
      });
    }
  }

  function openDaySheet(day) {
    if (!ui.shortProp) { toast("숙박 물건을 먼저 등록하세요."); setTab("props"); return; }
    var ym = ui.sm;
    var entries = shortMonth(ym, ui.shortProp, true);
    var key = String(day);
    var e = entries[key] || {};
    var msg = openSheet({
      title: ymLabel(ym) + " " + day + "일 · 단기임대 기록",
      fields: [
        { name: "booked", label: "예약 완료(숙박)", type: "check", value: !!e.booked },
        { name: "paid", label: "당일 정산 금액", type: "money", value: e.paid || 0 },
        { name: "clean", label: "체크아웃·청소 완료", type: "check", value: !!e.clean },
        { name: "cost", label: "청소·관리비", type: "money", value: e.cost || 0 },
        { name: "memo", label: "메모 (선택)", type: "text", value: e.memo || "", placeholder: "예: 2박, 조식 포함" }
      ],
      submitLabel: "저장",
      deleteLabel: (e.booked || e.clean || e.paid || e.cost) ? "이 날 기록 지우기" : null,
      onSubmit: function (v) {
        if (!v.booked && !v.clean && !v.paid && !v.cost && !v.memo) {
          delete entries[key];
        } else {
          entries[key] = { booked: !!v.booked, paid: v.paid, clean: !!v.clean, cost: v.cost, memo: v.memo || "" };
        }
        save();
        renderShort();
        toast(day + "일 기록을 저장했습니다.");
      },
      onDelete: function () {
        delete entries[key];
        save();
        renderShort();
        toast("기록을 지웠습니다.");
      }
    });
    return msg;
  }

  /* ── 물건 ─────────────────────────────────────────────────── */
  function renderProps() {
    var box = $("propList");
    var props = state.props;
    if (!props.length) {
      box.innerHTML = "";
      $("propEmpty").hidden = false;
      return;
    }
    $("propEmpty").hidden = true;
    var html = "";
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var type = TYPES[p.type] || TYPES.house_unreg;
      var meta = [];
      if (p.type === "short") {
        meta.push("단기임대 · 달력에서 기록");
      } else {
        if (Number(p.rent)) meta.push("월세 <b>" + smallWon(p.rent) + "</b>");
        if (Number(p.maint)) meta.push("관리비 <b>" + smallWon(p.maint) + "</b>");
        if (Number(p.dueDay)) meta.push("입금일 <b>" + p.dueDay + "일</b>");
      }
      if (Number(p.deposit)) meta.push("보증금 <b>" + smallWon(p.deposit) + "</b>");
      if (p.small) meta.push("소형주택");
      if (p.start) meta.push(String(p.start).slice(0, 7).replace("-", ".") + (p.end ? "~" + String(p.end).slice(0, 7).replace("-", ".") : "~"));
      html += ''
        + '<div class="prop-card">'
        + '  <div class="prop-card__top">'
        + '    <div><div class="prop-card__name"><span class="badge ' + type.badge + '">' + type.short + '</span>' + esc(propName(p)) + '</div>'
        + '      <div class="prop-card__meta">' + meta.join(" · ") + (p.note ? '<br>' + esc(p.note) : '') + '</div></div>'
        + '    <div class="prop-card__acts">'
        + '      <button type="button" class="mini-btn" data-edit-prop="' + esc(p.id) + '">수정</button>'
        + '      <button type="button" class="mini-btn mini-btn--danger" data-del-prop="' + esc(p.id) + '">삭제</button>'
        + '    </div>'
        + '  </div>'
        + '</div>';
    }
    box.innerHTML = html;
    var edits = box.querySelectorAll("[data-edit-prop]");
    for (var j = 0; j < edits.length; j++) {
      edits[j].addEventListener("click", function () { openPropSheet(this.getAttribute("data-edit-prop")); });
    }
    var dels = box.querySelectorAll("[data-del-prop]");
    for (var k = 0; k < dels.length; k++) {
      dels[k].addEventListener("click", function () {
        var id = this.getAttribute("data-del-prop");
        var p = byId(id);
        if (!p) return;
        if (!window.confirm(propName(p) + "을(를) 삭제할까요? 이 물건의 수납·단기 기록도 함께 지워집니다.")) return;
        state.props = state.props.filter(function (x) { return x.id !== id; });
        Object.keys(state.months).forEach(function (ym) {
          var m = state.months[ym];
          if (m && m.pays) delete m.pays[id];
        });
        Object.keys(state.short).forEach(function (ym) {
          if (state.short[ym]) delete state.short[ym][id];
        });
        if (ui.shortProp === id) ui.shortProp = null;
        save();
        renderProps();
        toast("물건을 삭제했습니다.");
      });
    }
  }

  function openPropSheet(id) {
    var p = id ? byId(id) : null;
    var v = p || { type: "house_unreg", rent: 0, maint: 0, deposit: 0, dueDay: 5 };
    openSheet({
      title: p ? "물건 수정" : "물건 추가",
      fields: [
        { name: "label", label: "건물명·주소", type: "text", value: v.label || "", placeholder: "예: 한빛빌라", required: true },
        { name: "unit", label: "호수", type: "text", value: v.unit || "", placeholder: "예: 201호" },
        { name: "type", label: "임대 유형", type: "select", value: v.type || "house_unreg", options: Object.keys(TYPES).map(function (t) { return { value: t, label: TYPES[t].label }; }), help: "유형에 따라 필요경비율·부가세·계산 위치가 달라집니다." },
        { name: "deposit", label: "보증금", type: "money", value: v.deposit || 0, help: "간주임대료 계산에 쓰입니다." },
        { name: "rent", label: "월세", type: "money", value: v.rent || 0 },
        { name: "maint", label: "월 관리비", type: "money", value: v.maint || 0 },
        { name: "dueDay", label: "약정 입금일", type: "number", value: v.dueDay || 5, min: 1, max: 31, help: "매월 N일. 29~31일은 그달 마지막 날로 봅니다." },
        { name: "start", label: "계약 시작", type: "date", value: v.start || "" },
        { name: "end", label: "계약 종료 (선택)", type: "date", value: v.end || "" },
        { name: "small", label: "소형주택 (전용 40㎡ 이하·기준시가 2억 이하) — 간주임대료 주택 수에서 제외", type: "check", value: !!v.small },
        { name: "note", label: "비고 (선택)", type: "text", value: v.note || "" }
      ],
      submitLabel: p ? "수정 저장" : "물건 추가",
      onSubmit: function (val) {
        if (!val.label) { toast("건물명이나 주소를 넣어 주세요."); return false; }
        if (p) {
          Object.assign(p, {
            label: val.label, unit: val.unit, type: val.type, deposit: val.deposit,
            rent: val.rent, maint: val.maint, dueDay: val.dueDay, start: val.start,
            end: val.end, small: !!val.small, note: val.note
          });
        } else {
          state.props.push({
            id: uid(), label: val.label, unit: val.unit, type: val.type, deposit: val.deposit,
            rent: val.rent, maint: val.maint, dueDay: val.dueDay, start: val.start,
            end: val.end, small: !!val.small, note: val.note, active: true
          });
        }
        if (val.type === "house_reg" || val.type === "shop") state.settings.bizReg = true;
        save();
        renderProps();
        if (ui.tab === "collect") renderCollect();
        toast(p ? "물건을 수정했습니다." : "물건을 추가했습니다.");
      }
    });
  }

  function seedDemo() {
    if (state.props.length && !window.confirm("예시 물건을 추가할까요? 지금 등록된 물건은 그대로 둡니다.")) return;
    var base = [
      { label: "한빛빌라", unit: "201호", type: "house_unreg", deposit: 50000000, rent: 600000, maint: 50000, dueDay: 5 },
      { label: "한빛빌라", unit: "202호", type: "house_unreg", deposit: 70000000, rent: 650000, maint: 50000, dueDay: 5 },
      { label: "중앙상가", unit: "1층 101호", type: "shop", deposit: 30000000, rent: 1200000, maint: 0, dueDay: 1 },
      { label: "바다뷰 펜션", unit: "A동", type: "short", deposit: 0, rent: 0, maint: 0, dueDay: 0 }
    ];
    var now = ymNow();
    var yearStart = now.slice(0, 4) + "-01";
    base.forEach(function (b) {
      state.props.push(Object.assign({ id: uid(), active: true, start: yearStart, note: "" }, b));
    });
    var rentProps = propsOf("rent");
    if (rentProps.length) {
      var mon = monthData(now);
      mon.pays[rentProps[0].id] = { done: true, date: now + "-05", rent: rentProps[0].rent, maint: rentProps[0].maint };
      mon.exps.push({ id: uid(), propId: rentProps[0].id, cat: "수리비", amount: 85000, date: now + "-08", memo: "보일러 밸브 교체" });
    }
    var shortId = (propsOf("short")[0] || {}).id;
    if (shortId) {
      var sm = shortMonth(now, shortId, true);
      var total = daysIn(now);
      [3, 4, 10, 11, 17, 18, 24, 25].forEach(function (d, i) {
        if (d > total) return;
        sm[String(d)] = { booked: true, paid: 120000 + (i % 2) * 30000, clean: true, cost: 25000, memo: i % 3 === 0 ? "2박" : "" };
      });
    }
    state.settings.bizReg = true;
    save();
    renderProps();
    renderCollect();
    renderShort();
    renderYear();
    renderTax();
    toast("예시 물건 4개와 기록을 넣었습니다. 실제 값으로 고쳐 쓰세요.");
  }

  /* ── 연간 ─────────────────────────────────────────────────── */
  function yearData(year) {
    var out = {
      reg: 0, unreg: 0, shop: 0,
      maintReg: 0, maintUnreg: 0, maintShop: 0,
      expHouse: 0, expShop: 0, expCommon: 0,
      shortRev: 0, shortCost: 0,
      months: [], perProp: {}, totalRent: 0, totalExp: 0
    };
    var y = String(year);
    for (var m = 1; m <= 12; m++) {
      var ym = y + "-" + pad(m);
      var mon = state.months[ym] || {};
      var row = { ym: ym, month: m, rent: 0, short: 0, exp: 0, net: 0 };
      for (var i = 0; i < state.props.length; i++) {
        var p = state.props[i];
        if (p.type === "short") continue;
        var pay = (mon.pays || {})[p.id];
        if (!pay || !pay.done) continue;
        var r = pay.rent == null ? Number(p.rent) || 0 : Number(pay.rent) || 0;
        var mt = pay.maint == null ? Number(p.maint) || 0 : Number(pay.maint) || 0;
        row.rent += r + mt;
        out.totalRent += r + mt;
        if (p.type === "house_reg") { out.reg += r; out.maintReg += mt; }
        else if (p.type === "shop") { out.shop += r; out.maintShop += mt; }
        else { out.unreg += r; out.maintUnreg += mt; }
        if (!out.perProp[p.id]) out.perProp[p.id] = { rent: 0, short: 0 };
        out.perProp[p.id].rent += r + mt;
      }
      var exps = mon.exps || [];
      for (var j = 0; j < exps.length; j++) {
        var e = exps[j];
        var ep = byId(e.propId);
        row.exp += Number(e.amount) || 0;
        out.totalExp += Number(e.amount) || 0;
        if (ep && ep.type === "shop") out.expShop += Number(e.amount) || 0;
        else if (ep && ep.type === "short") { /* 달력 비용으로 집계 */ }
        else if (ep) out.expHouse += Number(e.amount) || 0;
        else out.expCommon += Number(e.amount) || 0;
      }
      var sm = state.short[ym] || {};
      Object.keys(sm).forEach(function (pid) {
        var s = calc.shortSummary(sm[pid], daysIn(ym));
        row.short += s.revenue;
        row.exp += s.cost;
        out.shortRev += s.revenue;
        out.shortCost += s.cost;
        out.totalExp += s.cost;
        if (!out.perProp[pid]) out.perProp[pid] = { rent: 0, short: 0 };
        out.perProp[pid].short += s.revenue;
      });
      row.net = row.rent + row.short - row.exp;
      out.months.push(row);
    }
    out.totalIncome = out.totalRent + out.shortRev;
    out.net = out.totalIncome - out.totalExp;
    return out;
  }

  function renderYear() {
    var year = ui.year;
    $("yearLabel").textContent = year + "년";
    var d = yearData(year);
    $("yearRent").textContent = won(d.totalRent);
    $("yearShort").textContent = won(d.shortRev);
    $("yearExpense").textContent = won(d.totalExp);
    $("yearNet").textContent = won(d.net);

    var rows = "";
    for (var i = 0; i < d.months.length; i++) {
      var r = d.months[i];
      var isNow = r.ym === ymNow();
      rows += '<tr' + (isNow ? ' class="is-best"' : '') + '>'
        + '<th scope="row"><button type="button" class="row-btn" data-goto-month="' + r.ym + '">' + r.month + '월</button></th>'
        + '<td>' + (r.rent ? smallWon(r.rent) : "—") + '</td>'
        + '<td>' + (r.short ? smallWon(r.short) : "—") + '</td>'
        + '<td>' + (r.exp ? smallWon(r.exp) : "—") + '</td>'
        + '<td>' + (r.rent + r.short || r.exp ? smallWon(r.net) : "—") + '</td>'
        + '</tr>';
    }
    $("yearRows").innerHTML = rows;
    var gos = $("yearRows").querySelectorAll("[data-goto-month]");
    for (var j = 0; j < gos.length; j++) {
      gos[j].addEventListener("click", function () {
        ui.cm = this.getAttribute("data-goto-month");
        setTab("collect");
      });
    }

    var items = [];
    var total = 0;
    Object.keys(d.perProp).forEach(function (pid) {
      var amount = d.perProp[pid].rent + d.perProp[pid].short;
      if (amount > 0) { items.push({ name: propName(byId(pid)), amount: amount }); total += amount; }
    });
    items.sort(function (a, b) { return b.amount - a.amount; });
    if (!items.length) {
      $("yearShare").innerHTML = "";
      $("yearShareEmpty").hidden = false;
    } else {
      $("yearShareEmpty").hidden = true;
      $("yearShare").innerHTML = items.map(function (it) {
        var p = total > 0 ? it.amount / total : 0;
        return '<li class="share-item">'
          + '<span class="share-item__name">' + esc(it.name) + '</span>'
          + '<span class="share-item__amt">' + won(it.amount) + ' · ' + pct(p) + '</span>'
          + '<span class="share-item__bar"><span style="width:' + Math.max(2, Math.round(p * 100)) + '%"></span></span>'
          + '</li>';
      }).join("");
    }

    renderUnpaid(year);
  }

  function renderUnpaid(year) {
    var nowY = Number(ymNow().slice(0, 4));
    var nowM = Number(ymNow().slice(5, 7));
    var lastMonth = year < nowY ? 12 : (year > nowY ? 0 : nowM);
    var rows = [];
    for (var m = 1; m <= lastMonth; m++) {
      var ym = year + "-" + pad(m);
      var mon = state.months[ym] || {};
      var props = propsOf("rent");
      for (var i = 0; i < props.length; i++) {
        var p = props[i];
        if (p.start && ym < String(p.start).slice(0, 7)) continue;
        if (p.end && ym > String(p.end).slice(0, 7)) continue;
        var pay = (mon.pays || {})[p.id];
        if (pay && pay.done) continue;
        rows.push({
          ym: ym, name: propName(p),
          amount: (Number(p.rent) || 0) + (Number(p.maint) || 0)
        });
      }
    }
    var box = $("yearUnpaid");
    if (!rows.length) {
      box.innerHTML = "";
      $("yearUnpaidEmpty").hidden = false;
      return;
    }
    $("yearUnpaidEmpty").hidden = true;
    box.innerHTML = rows.slice(0, 24).map(function (r) {
      return '<li class="unpaid-item"><span>' + r.ym.slice(5) + '월 · ' + esc(r.name) + '</span>'
        + '<b>' + won(r.amount) + '</b>'
        + '<button type="button" class="link-btn" data-goto-month="' + r.ym + '">확인</button></li>';
    }).join("") + (rows.length > 24 ? '<li class="unpaid-item"><span>외 ' + (rows.length - 24) + '건</span><b>—</b></li>' : "");
    var gos = box.querySelectorAll("[data-goto-month]");
    for (var j = 0; j < gos.length; j++) {
      gos[j].addEventListener("click", function () {
        ui.cm = this.getAttribute("data-goto-month");
        setTab("collect");
      });
    }
  }

  /* ── 세금 ─────────────────────────────────────────────────── */
  function readMoney(el) {
    if (!el) return 0;
    var v = parseFloat(String(el.value).replace(/[^0-9.\-]/g, ""));
    return isFinite(v) && v > 0 ? v : 0;
  }
  function setMoney(el, v) {
    if (!el) return;
    el.value = wonFmt.format(Math.round(Number(v) || 0));
  }
  function formatMoneyInput(el) {
    var digits = String(el.value).replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
    if (digits.length > 12) digits = digits.slice(0, 12);
    el.value = digits ? wonFmt.format(Number(digits)) : "";
  }

  function bizProps() {
    return state.props.filter(function (p) { return p.type === "house_reg" || p.type === "shop"; });
  }
  function bizRegistered() {
    if (state.settings.bizReg === true || state.settings.bizReg === false) return state.settings.bizReg;
    return bizProps().length > 0;
  }

  function syncTaxInputs() {
    var s = state.settings;
    var radios = document.querySelectorAll('input[name="taxMode"]');
    for (var i = 0; i < radios.length; i++) radios[i].checked = radios[i].value === (s.taxMode || "auto");
    $("taxManualBox").hidden = (s.taxMode || "auto") !== "manual";
    $("taxAutoBox").hidden = (s.taxMode || "auto") === "manual";
    $("taxIncludeMaint").checked = !!s.includeMaint;
    setMoney($("taxOtherIncome"), s.otherIncome);
    setMoney($("taxOtherDed"), s.otherDeduction);
    $("taxIncludeDeemed").checked = !!s.includeDeemed;
    $("taxDeemedRate").value = Number(s.deemedRate) || 3.1;
    $("taxLuxury").checked = !!s.luxuryTwo;
    $("taxVatMode").value = s.vatMode || "none";
    setMoney($("taxVatInput"), s.vatInput);
    $("taxBizReg").checked = bizRegistered();
    var m = state.settings.manual || {};
    setMoney($("taxRentReg"), m.rentReg || 0);
    setMoney($("taxRentUnreg"), m.rentUnreg || 0);
    setMoney($("taxRentShop"), m.rentShop || 0);
    setMoney($("taxExp"), m.exp || 0);
    if ((s.taxMode || "auto") === "manual" && !s.manual) seedManualFromLedger();
  }

  function collectTaxInput() {
    var s = state.settings;
    var d = yearData(ui.year);
    var mode = s.taxMode || "auto";
    var useMaint = !!s.includeMaint;
    var reg = d.reg + (useMaint ? d.maintReg : 0);
    var unreg = d.unreg + (useMaint ? d.maintUnreg : 0);
    var shop = d.shop + (useMaint ? d.maintShop : 0);
    if (mode === "manual") {
      reg = readMoney($("taxRentReg"));
      unreg = readMoney($("taxRentUnreg"));
      shop = readMoney($("taxRentShop"));
    }
    var expTotal = mode === "manual" ? readMoney($("taxExp")) : (d.expHouse + d.expShop + d.expCommon);
    var other = readMoney($("taxOtherIncome"));
    var ded = readMoney($("taxOtherDed"));
    var houses = Math.round(Number($("taxHouseCount").value) || 0);
    var deposits = readMoney($("taxDeposit"));
    var rate = (Number($("taxDeemedRate").value) || 3.1) / 100;
    var deemed = calc.deemedRent({
      houseCount: houses, depositSum: deposits, rate: rate,
      luxuryTwo: $("taxLuxury").checked
    });
    var houseTotalCount = reg + unreg;
    var incTotal = houseTotalCount + shop;
    var houseWeight = incTotal > 0 ? houseTotalCount / incTotal : 1;
    var expHouseShare;
    var expShopShare;
    if (mode === "manual") {
      expHouseShare = expTotal * houseWeight;
      expShopShare = expTotal - expHouseShare;
    } else {
      expHouseShare = d.expHouse + d.expCommon * houseWeight;
      expShopShare = d.expShop + d.expCommon * (1 - houseWeight);
    }
    var includeDeemed = $("taxIncludeDeemed").checked;
    var res = calc.rentalTax({
      rentReg: reg, rentUnreg: unreg, rentShop: shop,
      shortRevenue: d.shortRev, shortExpense: d.shortCost,
      expHouse: expHouseShare, expShop: expShopShare,
      otherIncome: other, otherDeduction: ded,
      includeDeemed: includeDeemed, deemed: deemed.amount
    });
    var vatMode = s.vatMode || "none";
    if (vatMode === "none" && !s.vatTouched && shop > 0) {
      vatMode = "general";
      $("taxVatMode").value = "general";
    }
    var vat = calc.shopVat({ mode: vatMode, supply: shop, inputVat: readMoney($("taxVatInput")) });
    var health = calc.dependentCheck({
      rentalIncome: (mode === "manual" ? Math.max(0, reg + unreg - expHouseShare) : res.houseNet),
      bizIncome: res.shopNet + res.shortNet,
      otherIncome: other,
      bizRegistered: $("taxBizReg").checked
    });
    return {
      data: d, mode: mode, reg: reg, unreg: unreg, shop: shop, expTotal: expTotal,
      other: other, ded: ded, houses: houses, deposits: deposits, deemed: deemed,
      includeDeemed: includeDeemed, res: res, vat: vat, health: health, useMaint: useMaint
    };
  }

  function renderTax() {
    var s = state.settings;
    var d = yearData(ui.year);
    if (typeof s.bizReg === "boolean") $("taxBizReg").checked = s.bizReg;
    $("autoReg").textContent = won(d.reg + (s.includeMaint ? d.maintReg : 0));
    $("autoUnreg").textContent = won(d.unreg + (s.includeMaint ? d.maintUnreg : 0));
    $("autoShop").textContent = won(d.shop + (s.includeMaint ? d.maintShop : 0));
    $("autoShort").textContent = won(d.shortRev);

    var autoHouses = state.props.filter(function (p) { return (p.type === "house_reg" || p.type === "house_unreg") && !p.small; }).length;
    var autoDeposits = state.props.reduce(function (sum, p) {
      if (p.type !== "house_reg" && p.type !== "house_unreg") return sum;
      if (p.small) return sum;
      return sum + (Number(p.deposit) || 0);
    }, 0);
    if (!document.activeElement || document.activeElement.id !== "taxHouseCount") {
      if (!ui.houseCountTouched) $("taxHouseCount").value = autoHouses;
    }
    if (!ui.depositTouched && (!document.activeElement || document.activeElement.id !== "taxDeposit")) {
      setMoney($("taxDeposit"), autoDeposits);
    }

    var tax = collectTaxInput();
    var res = tax.res;
    $("taxAutoNote").textContent = (state.settings.taxMode || "auto") === "manual"
      ? "직접 입력 중입니다. 참고로 장부에는 등록 " + won(d.reg) + " · 미등록 " + won(d.unreg) + " · 상가 " + won(d.shop) + " · 단기 " + won(d.shortRev) + "이 쌓여 있습니다."
      : (d.totalIncome > 0
        ? "장부에서 " + ui.year + "년 수입 " + won(d.totalRent) + (d.shortRev ? " + 단기 " + won(d.shortRev) : "") + ", 경비 " + won(d.totalExp) + "을 읽었습니다."
        : "장부 기록이 없어 0원입니다. 직접 입력으로 바꿔 숫자만 넣어도 됩니다.");

    var hasAny = res.houseIncome > 0 || res.shortNet > 0 || res.shopNet > 0;
    $("taxBig").textContent = won(res.chosenTotal);
    var badge = $("taxBadge");
    badge.className = "result-badge";
    if (!hasAny) {
      badge.textContent = "입력 대기";
      badge.classList.add("is-none");
      $("taxSub").textContent = "임대수입을 넣으면 세액이 계산됩니다.";
    } else if (res.recommended === "separate") {
      badge.textContent = "분리과세 유리";
      $("taxSub").textContent = "종합과세보다 " + won(res.savingVsOther) + " 적습니다.";
    } else if (res.recommended === "comprehensive") {
      badge.textContent = "종합과세 유리";
      badge.classList.add("is-comp");
      $("taxSub").textContent = res.sepAvailable
        ? "분리과세보다 " + won(res.savingVsOther) + " 적습니다."
        : (res.houseIncome === 0 ? "주택임대소득이 없어 종합과세로만 계산했습니다." : "총수입이 2,000만원을 넘어 종합과세로 계산했습니다.");
    } else {
      badge.textContent = "해당 없음";
      badge.classList.add("is-none");
      $("taxSub").textContent = "과세 대상 임대수입이 없습니다.";
    }

    $("statBase").textContent = won(res.recommended === "separate" ? res.sepBase : res.compBase);
    $("statTax").textContent = won(res.chosenTax);
    $("statSaving").textContent = res.savingVsOther ? won(res.savingVsOther) : "—";

    $("taxRoute").textContent = !hasAny
      ? "분리과세와 종합과세를 비교해 유리한 쪽을 보여 줍니다."
      : res.recommended === "separate"
        ? "총수입 " + won(res.houseIncome) + "이 2,000만원 이하라 분리과세를 고를 수 있습니다. 14% 단일세율이 더 낮습니다."
        : res.recommended === "comprehensive"
          ? (res.houseIncome === 0
            ? "주택임대 없이 상가·단기 수입만 있으면 종합과세로 계산합니다. 다른 소득의 한계세율 " + pct(res.marginalRate) + "이 적용됩니다."
            : "종합과세 누진세율로 계산했습니다. 다른 소득의 한계세율 " + pct(res.marginalRate) + "이 적용됩니다.")
          : "과세 대상 임대수입이 없습니다.";

    var sepCell = $("cmpSep").children;
    sepCell[1].textContent = res.sepAvailable || res.houseIncome > 0 ? won(res.sepBase) : "—";
    sepCell[2].textContent = res.houseIncome > 0 ? won(res.sepTotal) : "—";
    sepCell[3].textContent = res.houseIncome > 0 && res.sepAvailable ? (Math.abs(res.sepTotal - res.compTotal) < 1 ? "동일" : (res.sepTotal < res.compTotal ? "유리" : "불리")) : "선택 불가";
    var compCell = $("cmpComp").children;
    compCell[1].textContent = res.compHasRental ? won(res.compBase) : "—";
    compCell[2].textContent = res.compHasRental ? won(res.compTotal) : "—";
    compCell[3].textContent = res.compHasRental ? (Math.abs(res.sepTotal - res.compTotal) < 1 ? "동일" : (res.compTotal < res.sepTotal || !res.sepAvailable ? "유리" : "불리")) : "—";
    $("cmpSep").classList.toggle("is-best", res.recommended === "separate");
    $("cmpComp").classList.toggle("is-best", res.recommended === "comprehensive");

    var rows = [];
    var entitle = res.deductAllowed && res.houseIncome > 0
      ? calc.RATE.baseReg * (res.regIncome / res.houseIncome) + calc.RATE.baseUnreg * (res.unregIncome / res.houseIncome)
      : 0;
    var capped = entitle > 0 && res.baseDeduct < entitle - 1;
    var deductLabel = "기본공제";
    if (!res.deductAllowed) deductLabel += " (다른 소득 2,000만원 초과로 0원)";
    else if (capped) deductLabel += " (" + won(entitle) + " 중 수입 한도 적용)";
    rows.push(["주택임대 총수입", won(res.houseIncome) + (res.deemed ? " (간주 " + won(res.deemed) + " 포함)" : "")]);
    rows.push(["필요경비 (등록 " + pct(0.6) + " · 미등록 " + pct(0.5) + ")", "−" + won(res.statutoryExp)]);
    rows.push([deductLabel, res.baseDeduct > 0 ? "−" + won(res.baseDeduct) : "0원"]);
    rows.push(["분리과세 과세표준", won(res.sepBase)]);
    rows.push(["14% 산출세액 + 지방소득세", won(res.sepTax) + " + " + won(res.sepLocal)]);
    if (res.compHasRental) {
      rows.push(["종합과세 임대소득금액", won(res.houseNet + res.shopNet + res.shortNet)]);
      rows.push(["다른 소득 포함 과세표준", won(res.allBase)]);
      rows.push(["종합소득세 증가분 + 지방소득세", won(res.compTax) + " + " + won(res.compLocal)]);
    }
    $("taxBreakdown").innerHTML = rows.map(function (r, i) {
      var total = i === rows.length - 1;
      return '<li' + (total ? ' class="is-total"' : '') + '><span>' + r[0] + '</span><b>' + r[1] + '</b></li>';
    }).join("");

    var deemedBox = $("taxDeemedInfo");
    deemedBox.classList.toggle("is-on", tax.deemed.subject);
    if (tax.deemed.subject) {
      deemedBox.innerHTML = "간주임대료 <b>" + won(tax.deemed.amount) + "</b> — 주택 " + tax.deemed.houses + "채, 보증금 " + won(tax.deemed.deposits)
        + " 중 3억원 초과분 " + won(tax.deemed.base) + " × 60% × " + tax.deemed.rate * 100 + "%"
        + (tax.includeDeemed ? "" : " (지금은 수입에 넣지 않았습니다)");
    } else {
      deemedBox.innerHTML = tax.houses > 0
        ? "간주임대료 대상이 아닙니다. (3주택 이상 + 보증금 3억원 초과일 때 발생" + (tax.deposits ? ", 현재 보증금 " + won(tax.deposits) : "") + ")"
        : "주택 수를 넣으면 간주임대료 대상인지 바로 판정합니다.";
    }

    var vatBox = $("vatBox");
    var v = tax.vat;
    if (!tax.shop && v.mode === "none") {
      vatBox.innerHTML = "상가 임대가 없으면 계산하지 않습니다.";
    } else if (v.mode === "general") {
      vatBox.innerHTML = ''
        + '<div class="vat-row"><span>공급가액</span><b>' + won(v.supply) + '</b></div>'
        + '<div class="vat-row"><span>매출세액 10%</span><b>' + won(v.outVat) + '</b></div>'
        + '<div class="vat-row"><span>매입세액</span><b>−' + won(v.inputVat) + '</b></div>'
        + '<div class="vat-row"><span>예상 납부세액</span><b>' + won(v.payable) + '</b></div>';
    } else if (v.mode === "simple") {
      vatBox.innerHTML = v.simpleExempt
        ? '<div class="vat-row"><span>공급대가</span><b>' + won(v.gross) + '</b></div>'
          + '<div class="vat-row"><span>납부세액</span><b>0원 (4,800만원 미만 납부면제)</b></div>'
          + '<div class="vat-row"><span>신고</span><b>2027년 1월 25일까지</b></div>'
        : '<div class="vat-row"><span>공급대가</span><b>' + won(v.gross) + '</b></div>'
          + '<div class="vat-row"><span>공급대가 × 40% × 10%</span><b>' + won(v.payable) + '</b></div>'
          + '<div class="vat-row"><span>매입 공제</span><b>공급대가의 0.5%</b></div>';
    } else {
      vatBox.innerHTML = '상가 임대가 없으면 계산하지 않습니다. <span class="field-help">상가가 있으면 과세 유형을 고르세요.</span>';
    }

    var h = tax.health;
    var hb = $("healthBox");
    hb.className = "health-box" + (h.meets ? " is-ok" : " is-warn");
    hb.innerHTML = '<b>' + (h.meets ? "소득요건 충족 가능" : "피부양자 위험") + '</b> · 소득 합계 ' + won(h.total) + ' / 기준 ' + won(h.limit) + '<br>' + h.reason;

    var warns = [];
    if (res.houseIncome > 0 && !res.sepAvailable) {
      warns.push("<b>총수입 " + won(res.houseIncome) + " — 2,000만원 초과.</b> 분리과세를 고를 수 없어 종합과세로 신고합니다. 보증금 간주임대료가 더해져 기준을 넘는 경우도 있으니 확인하세요.");
    }
    if (res.houseIncome > 0 && !res.deductAllowed) {
      warns.push("<b>기본공제 0원.</b> 다른 종합소득금액이 " + won(res.otherIncome) + "으로 2,000만원을 넘습니다. 등록 400만·미등록 200만원 공제를 받지 못합니다.");
    }
    if (res.houseIncome > 16000000 && res.houseIncome <= 22000000) {
      warns.push("<b>2,000만원 경계선.</b> 총수입 " + won(res.houseIncome) + "입니다. 관리비 포함 여부·연말 추가 입금으로 기준이 갈리니 12월 전에 집계해 두세요.");
    }
    if (tax.data && (tax.data.reg > 0)) {
      warns.push("<b>등록임대 60%·400만원은 조건부.</b> 지자체 등록과 세무서 사업자등록을 모두 하고 임대료 증가율 5% 이내를 지켜야 유지됩니다. 2020년 7월 11일 이후 등록한 아파트 매입임대·단기임대는 등록임대주택이 아닙니다.");
    }
    if (res.deemed > 0 && tax.includeDeemed) {
      warns.push("<b>간주임대료 " + won(res.deemed) + "을 수입에 포함했습니다.</b> 보증금이 바뀌면 적수(금액×일수)로 다시 계산해야 합니다.");
    }
    if (tax.shop > 0) {
      warns.push("<b>상가 부가세는 별도 신고.</b> 일반과세 1월·7월, 간이과세 다음 해 1월 25일입니다. 이 계산은 소득세와 별개입니다.");
    }
    if (tax.data.shortRev > 0) {
      warns.push("<b>단기임대 " + won(tax.data.shortRev) + "은 사업소득으로 합산했습니다.</b> 숙박업은 부가세 과세 대상일 수 있고, 분리과세 14% 대상이 아닙니다.");
    }
    warns.push("<b>신고 기간은 5월 1~31일.</b> 분리과세를 골라도 종합소득세 신고서 안에서 선택합니다. 홈택스 미리보기로 최종 확인하세요.");
    $("taxWarnList").innerHTML = warns.map(function (w) { return "<li>" + w + "</li>"; }).join("");
  }

  function bindTaxEvents() {
    var inputs = $("panel-tax").querySelectorAll("input, select");
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      if (el.type === "radio") {
        el.addEventListener("change", function () {
          state.settings.taxMode = this.value;
          if (this.value === "manual") seedManualFromLedger();
          $("taxManualBox").hidden = this.value !== "manual";
          $("taxAutoBox").hidden = this.value === "manual";
          save();
          renderTax();
        });
      } else if (el.hasAttribute("data-money")) {
        el.addEventListener("input", function () { formatMoneyInput(this); });
        el.addEventListener("change", function () {
          applyTaxSetting(this);
          var key = settingKeyFor(this.id);
          if (key) state.settings[key] = readMoney(this);
          var manualKey = { taxRentReg: "rentReg", taxRentUnreg: "rentUnreg", taxRentShop: "rentShop", taxExp: "exp" }[this.id];
          if (manualKey) {
            state.settings.manual = Object.assign({}, state.settings.manual || {}, { [manualKey]: readMoney(this) });
          }
          save();
          renderTax();
        });
      } else if (el.type === "checkbox" || el.tagName === "SELECT") {
        el.addEventListener("change", function () {
          applyTaxSetting(this);
          save();
          renderTax();
        });
      } else {
        el.addEventListener("change", function () {
          applyTaxSetting(this);
          save();
          renderTax();
        });
      }
    }
  }

  function seedManualFromLedger() {
    if (state.settings.manual) return;
    var d = yearData(ui.year);
    var includeMaint = !!state.settings.includeMaint;
    var manual = {
      rentReg: d.reg + (includeMaint ? d.maintReg : 0),
      rentUnreg: d.unreg + (includeMaint ? d.maintUnreg : 0),
      rentShop: d.shop + (includeMaint ? d.maintShop : 0),
      exp: d.expHouse + d.expShop + d.expCommon
    };
    state.settings.manual = manual;
    setMoney($("taxRentReg"), manual.rentReg);
    setMoney($("taxRentUnreg"), manual.rentUnreg);
    setMoney($("taxRentShop"), manual.rentShop);
    setMoney($("taxExp"), manual.exp);
  }

  function settingKeyFor(id) {
    return {
      taxOtherIncome: "otherIncome",
      taxOtherDed: "otherDeduction",
      taxVatInput: "vatInput"
    }[id] || null;
  }

  function applyTaxSetting(el) {
    var s = state.settings;
    if (el.id === "taxIncludeMaint") s.includeMaint = el.checked;
    else if (el.id === "taxIncludeDeemed") s.includeDeemed = el.checked;
    else if (el.id === "taxLuxury") s.luxuryTwo = el.checked;
    else if (el.id === "taxDeemedRate") s.deemedRate = Number(el.value) || 3.1;
    else if (el.id === "taxVatMode") { s.vatMode = el.value; s.vatTouched = true; }
    else if (el.id === "taxBizReg") s.bizReg = el.checked;
    else if (el.id === "taxHouseCount") ui.houseCountTouched = true;
    else if (el.id === "taxDeposit") ui.depositTouched = true;
  }

  /* ── 시트 ─────────────────────────────────────────────────── */
  var sheetState = null;

  function fieldHTML(f) {
    var id = "sf-" + f.name;
    var head = '<label class="field-label" for="' + id + '">' + esc(f.label) + '</label>';
    var help = f.help ? '<p class="field-help">' + esc(f.help) + '</p>' : "";
    if (f.type === "check") {
      return '<label class="check"><input type="checkbox" id="' + id + '" name="' + f.name + '"' + (f.value ? " checked" : "") + '><span>' + esc(f.label) + '</span></label>' + help;
    }
    if (f.type === "select") {
      var opts = (f.options || []).map(function (o) {
        return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(f.value) ? " selected" : "") + '>' + esc(o.label) + '</option>';
      }).join("");
      return '<div class="field">' + head + '<select class="input" id="' + id + '" name="' + f.name + '">' + opts + '</select>' + help + '</div>';
    }
    if (f.type === "money") {
      return '<div class="field">' + head + '<div class="input-wrap"><input type="text" inputmode="numeric" data-money id="' + id + '" name="' + f.name + '" value="' + wonFmt.format(Math.round(Number(f.value) || 0)) + '" autocomplete="off"><span class="unit">원</span></div>' + help + '</div>';
    }
    if (f.type === "number") {
      return '<div class="field">' + head + '<div class="input-wrap"><input type="number" inputmode="numeric" id="' + id + '" name="' + f.name + '" value="' + (f.value == null ? "" : f.value) + '"'
        + (f.min != null ? ' min="' + f.min + '"' : "") + (f.max != null ? ' max="' + f.max + '"' : "") + ' step="1" autocomplete="off"><span class="unit">' + (f.unit || "") + '</span></div>' + help + '</div>';
    }
    if (f.type === "date") {
      return '<div class="field">' + head + '<input class="input" type="date" id="' + id + '" name="' + f.name + '" value="' + (f.value || "") + '">' + help + '</div>';
    }
    return '<div class="field">' + head + '<input class="input" type="text" id="' + id + '" name="' + f.name + '" value="' + esc(f.value || "") + '" placeholder="' + esc(f.placeholder || "") + '" autocomplete="off">' + help + '</div>';
  }

  function openSheet(opts) {
    sheetState = opts;
    $("sheetTitle").textContent = opts.title || "입력";
    $("sheetFields").innerHTML = (opts.fields || []).map(fieldHTML).join("");
    $("sheetSubmit").textContent = opts.submitLabel || "저장";
    var extra = $("sheetExtra");
    if (extra) extra.parentNode.removeChild(extra);
    if (opts.deleteLabel) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.id = "sheetExtra";
      btn.className = "btn-danger btn-block";
      btn.textContent = opts.deleteLabel;
      btn.addEventListener("click", function () {
        if (opts.onDelete) opts.onDelete();
        closeSheet();
      });
      $("sheetForm").insertBefore(btn, $("sheetForm").querySelector(".sheet-actions"));
    }
    var money = $("sheetFields").querySelectorAll("[data-money]");
    for (var i = 0; i < money.length; i++) {
      money[i].addEventListener("input", function () { formatMoneyInput(this); });
    }
    $("sheet").hidden = false;
    var first = $("sheetFields").querySelector("input:not([type=checkbox]), select");
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { /* ignore */ } }, 60);
  }

  function closeSheet() {
    $("sheet").hidden = true;
    sheetState = null;
    $("sheetForm").reset();
  }

  function submitSheet(ev) {
    if (ev) ev.preventDefault();
    if (!sheetState) return;
    var values = {};
    var fields = sheetState.fields || [];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var el = $("sf-" + f.name);
      if (!el) continue;
      if (f.type === "check") values[f.name] = el.checked;
      else if (f.type === "money") values[f.name] = readMoney(el);
      else if (f.type === "number") values[f.name] = el.value === "" ? 0 : Number(el.value);
      else values[f.name] = el.value.trim();
    }
    if (sheetState.onSubmit && sheetState.onSubmit(values) === false) return;
    closeSheet();
  }

  /* ── 백업 ─────────────────────────────────────────────────── */
  function download(filename, text, type) {
    var blob = new Blob([text], { type: type || "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.parentNode.removeChild(a); }, 400);
  }
  function backup() {
    var payload = { app: "rental-ledger", version: VERSION, exportedAt: new Date().toISOString(), state: state };
    download("임대장부-백업-" + todayISO() + ".json", JSON.stringify(payload, null, 2));
    toast("백업 파일을 내려받았습니다.");
  }
  function restore(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        var s = parsed && parsed.state ? parsed.state : parsed;
        if (!s || !Array.isArray(s.props)) throw new Error("bad");
        if (!window.confirm("지금 기록을 백업 파일 내용으로 바꿀까요? (" + s.props.length + "개 물건)")) return;
        state = s;
        state.months = state.months || {};
        state.short = state.short || {};
        state.settings = Object.assign(blankState().settings, state.settings || {});
        save();
        renderAll();
        toast("백업을 불러왔습니다. 물건 " + state.props.length + "개.");
      } catch (e) {
        toast("백업 파일을 읽지 못했습니다. 이 앱에서 내려받은 JSON인지 확인하세요.");
      }
    };
    reader.readAsText(file);
  }
  function clearAll() {
    if (!window.confirm("등록한 물건과 모든 수납·단기 기록을 지웁니다. 되돌릴 수 없습니다. 계속할까요?")) return;
    state = blankState();
    save();
    ui.shortProp = null;
    ui.houseCountTouched = false;
    ui.depositTouched = false;
    renderAll();
    toast("모든 기록을 지웠습니다.");
  }

  /* ── 렌더 전체 · 초기화 ───────────────────────────────────── */
  function renderAll() {
    renderCollect();
    renderShort();
    renderProps();
    renderYear();
    syncTaxInputs();
    renderTax();
  }

  function initTheme() {
    var btn = $("themeBtn");
    var icon = $("themeIcon");
    function paint() {
      var dark = document.documentElement.getAttribute("data-theme") !== "light";
      if (icon) icon.textContent = dark ? "☀" : "☾";
    }
    paint();
    if (btn) {
      btn.addEventListener("click", function () {
        var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", next);
        try { localStorage.setItem("pickle-theme", next); } catch (e) { /* ignore */ }
        paint();
      });
    }
  }

  function init() {
    initTheme();
    $("appVersion").textContent = VERSION;

    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () { setTab(this.getAttribute("data-tab")); });
    }

    $("collectPrev").addEventListener("click", function () { ui.cm = ymOfOffset(ui.cm, -1); renderCollect(); });
    $("collectNext").addEventListener("click", function () { ui.cm = ymOfOffset(ui.cm, 1); renderCollect(); });
    $("collectPayAll").addEventListener("click", payAll);
    $("addExpense").addEventListener("click", openExpenseSheet);

    $("shortPrev").addEventListener("click", function () { ui.sm = ymOfOffset(ui.sm, -1); renderShort(); });
    $("shortNext").addEventListener("click", function () { ui.sm = ymOfOffset(ui.sm, 1); renderShort(); });
    $("shortProp").addEventListener("change", function () { ui.shortProp = this.value || null; renderShort(); });

    $("yearPrev").addEventListener("click", function () { ui.year -= 1; renderYear(); renderTax(); });
    $("yearNext").addEventListener("click", function () { ui.year += 1; renderYear(); renderTax(); });

    $("addProp").addEventListener("click", function () { openPropSheet(null); });
    $("seedDemo").addEventListener("click", seedDemo);
    $("backupBtn").addEventListener("click", backup);
    $("restoreBtn").addEventListener("click", function () { $("restoreFile").click(); });
    $("restoreFile").addEventListener("change", function () {
      if (this.files && this.files[0]) restore(this.files[0]);
      this.value = "";
    });
    $("clearBtn").addEventListener("click", clearAll);

    $("sheetForm").addEventListener("submit", submitSheet);
    $("sheetCancel").addEventListener("click", closeSheet);
    $("sheet").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !$("sheet").hidden) closeSheet();
    });

    bindTaxEvents();
    syncTaxInputs();
    renderAll();

    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("./sw.js").catch(function () { /* 오프라인 캐시 실패는 무시 */ });
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
