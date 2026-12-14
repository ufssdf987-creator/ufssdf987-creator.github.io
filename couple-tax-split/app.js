/*!
 * app.js — 맞벌이 부부 연말정산 몰아주기 화면
 * 계산은 calc.js(CTCalc)가 하고, 여기서는 입력·표시만 다룹니다.
 */
(function () {
  "use strict";

  var STORE_KEY = "cts.state.v1";
  var calc = window.CTCalc;
  if (!calc) return;

  var FIELDS = ["grossA", "grossB", "children", "creditChildren", "dependents", "elderly",
    "collegeChildren", "medical", "medicalExempt", "education", "cardCreditA", "cardCheckA", "cardCreditB",
    "cardCheckB", "paidA", "paidB"];

  var DEFAULTS = {
    grossA: 60000000, grossB: 30000000,
    children: 2, creditChildren: 2, dependents: 2, elderly: 1, collegeChildren: 0,
    medical: 3000000, medicalExempt: 0, education: 6000000,
    cardCreditA: 15000000, cardCheckA: 4000000,
    cardCreditB: 6000000, cardCheckB: 3000000,
    paidA: 2700000, paidB: 550000
  };

  var $ = function (id) { return document.getElementById(id); };
  var wonFmt = new Intl.NumberFormat("ko-KR");

  function won(n) {
    var v = Math.round(Number(n) || 0);
    return wonFmt.format(v) + "원";
  }
  function man(n) {
    var v = Math.round(Number(n) || 0);
    if (Math.abs(v) < 10000) return wonFmt.format(v) + "원";
    var m = Math.round(v / 10000);
    return wonFmt.format(m) + "만원";
  }
  function negativeWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v === 0) return "0원";
    return (v < 0 ? "−" : "") + wonFmt.format(Math.abs(v)) + "원";
  }

  function formatLive(el) {
    var pos = el.selectionStart == null ? el.value.length : el.selectionStart;
    var digitsBefore = el.value.slice(0, pos).replace(/[^0-9]/g, "").length;
    var digits = el.value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
    if (digits.length > 12) digits = digits.slice(0, 12);
    var out = digits ? wonFmt.format(parseInt(digits, 10)) : "";
    if (out === el.value) return;
    el.value = out;
    var idx = 0, seen = 0;
    while (idx < out.length && seen < digitsBefore) {
      if (/[0-9]/.test(out.charAt(idx))) seen++;
      idx++;
    }
    try { el.setSelectionRange(idx, idx); } catch (e) { /* ignore */ }
  }

  function readNumber(el) {
    var v = parseFloat(String(el.value).replace(/[^0-9.\-]/g, ""));
    if (!isFinite(v) || v < 0) v = 0;
    return v;
  }

  function readInput() {
    var out = {};
    for (var i = 0; i < FIELDS.length; i++) {
      var el = $(FIELDS[i]);
      out[FIELDS[i]] = el ? readNumber(el) : 0;
    }
    return out;
  }

  function clampFields() {
    var kids = Math.round(readNumber($("children")));
    var deps = Math.round(readNumber($("dependents")));
    var cc = $("creditChildren");
    var el = $("elderly");
    var col = $("collegeChildren");
    cc.max = String(kids);
    if (Math.round(readNumber(cc)) > kids) cc.value = String(kids);
    el.max = String(deps);
    if (Math.round(readNumber(el)) > deps) el.value = String(deps);
    col.max = String(kids);
    if (Math.round(readNumber(col)) > kids) col.value = String(kids);
  }

  function render() {
    var input = readInput();
    var r = calc.run(input);

    var best = r.best;
    var a = best.a, b = best.b;
    var alloc = best.alloc;
    var hasIncome = input.grossA + input.grossB > 0;

    /* ── 결과 카드 ── */
    $("bestTotal").textContent = hasIncome ? won(best.decided) : "—";
    $("bestBadge").textContent = hasIncome ? "최적 배분" : "대기";

    var sub;
    if (!hasIncome) {
      sub = "두 사람의 총급여를 넣으면 바로 계산됩니다.";
    } else {
      sub = "A " + man(a.decided) + " + B " + man(b.decided) + " · 지방소득세 포함 " + man(best.local) + " · " +
        (r.savings.max > 0 ? "한쪽 몰아주기보다 최대 " + man(r.savings.max) + " 절세" : "이미 최적 배분입니다");
    }
    $("bestSub").textContent = sub;

    var banner = $("savingBanner");
    banner.className = "saving-banner" + (r.savings.max <= 0 ? " is-zero" : "");
    if (!hasIncome) {
      $("savingMain").textContent = "입력을 기다리는 중";
      $("savingDetail").textContent = "총급여와 가족·지출을 넣으면 최적 배분과 절세액이 나옵니다.";
    } else if (r.savings.max > 0) {
      $("savingMain").textContent = "최적 배분으로 " + man(r.savings.max) + " 더 돌려받습니다";
      var parts = [];
      parts.push("A 몰아주기 대비 " + (r.savings.vsA > 0 ? man(r.savings.vsA) : "0원"));
      parts.push("B 몰아주기 대비 " + (r.savings.vsB > 0 ? man(r.savings.vsB) : "0원"));
      $("savingDetail").textContent = parts.join(" · ") + " (소득세 기준, 지방소득세는 별도)";
    } else {
      $("savingMain").textContent = "어느 쪽에 몰아도 결과가 같습니다";
      $("savingDetail").textContent = "두 사람 모두 세액공제를 다 받을 수 있는 구간입니다. 아래 항목별 안내만 확인하세요.";
    }

    $("statTotal").textContent = hasIncome ? won(best.total) : "—";
    $("statA").textContent = hasIncome ? won(a.decided) : "—";
    $("statB").textContent = hasIncome ? won(b.decided) : "—";
    var refundSum = (a.paid > 0 ? a.refund : 0) + (b.paid > 0 ? b.refund : 0);
    if ((a.paid + b.paid) <= 0) {
      $("statRefund").textContent = "—";
    } else if (refundSum >= 0) {
      $("statRefund").textContent = "환급 " + man(refundSum);
    } else {
      $("statRefund").textContent = "추납 " + man(Math.abs(refundSum));
    }

    /* ── 시나리오 표 ── */
    fillScenario("rowAllA", r.allA, best.decided);
    fillScenario("rowAllB", r.allB, best.decided);
    fillScenario("rowBest", best, best.decided, true);

    /* ── 항목별 배분 ── */
    var list = $("allocList");
    list.innerHTML = "";
    if (!r.advice.length) {
      var empty = document.createElement("p");
      empty.className = "field-help";
      empty.textContent = "자녀·부양가족·의료비·교육비를 넣으면 항목별 추천이 표시됩니다.";
      list.appendChild(empty);
    } else {
      r.advice.forEach(function (row) {
        var div = document.createElement("div");
        div.className = "alloc-row";
        var badge = document.createElement("span");
        badge.className = "badge " + badgeClass(row.who);
        badge.textContent = badgeText(row.who);
        var head = document.createElement("div");
        var h3 = document.createElement("h3");
        h3.textContent = row.label;
        head.appendChild(h3);
        var cnt = document.createElement("p");
        cnt.className = "alloc-count";
        cnt.textContent = row.count;
        head.appendChild(cnt);
        var reason = document.createElement("p");
        reason.textContent = row.reason;
        div.appendChild(head);
        div.appendChild(badge);
        div.appendChild(reason);
        list.appendChild(div);
      });
    }

    var reasonList = $("reasonList");
    reasonList.innerHTML = "";
    r.reasons.forEach(function (line) {
      var li = document.createElement("li");
      li.textContent = line;
      reasonList.appendChild(li);
    });

    /* ── 사람별 계산서 ── */
    renderPersonTable(a, b);
    var wasted = a.creditWasted + b.creditWasted;
    $("wastedNote").textContent = wasted > 0
      ? "산출세액을 넘어 사라지는 세액공제가 " + won(wasted) + " 있습니다. 해당 항목을 세금이 남는 쪽으로 옮기면 그만큼 돌려받습니다."
      : "산출세액을 넘어 사라지는 세액공제가 없습니다 — 지금 배분은 공제를 하나도 버리지 않습니다.";

    /* ── 교육비 한도 안내 ── */
    $("eduCapNote").textContent = "교육비 한도: " + won(r.educationCap) +
      " (초·중·고·보육 1인 300만원, 대학 1인 900만원 기준)" +
      (input.education > r.educationCap ? " · 입력한 " + won(input.education) + " 중 " + won(r.educationCap) + "만 공제됩니다." : "");

    /* ── 의료비 한도 안내 — 700만원 한도는 일반 의료비에만 붙습니다 ── */
    var medNote = $("medCapNote");
    if (medNote) {
      var generalCredit = a.medicalGeneralCredit + b.medicalGeneralCredit;
      var exemptCredit = a.medicalExemptCredit + b.medicalExemptCredit;
      medNote.textContent = "의료비 세액공제: 일반 " + won(generalCredit) + " (700만원 한도 · 총급여 3% 문턱)" +
        " · 한도 없음 " + won(exemptCredit);
    }

    return r;
  }

  function badgeClass(who) {
    if (who === "A" || who === "A 우선") return "is-a";
    if (who === "B" || who === "B 우선") return "is-b";
    if (who === "명의자") return "is-owner";
    return "is-both";
  }
  function badgeText(who) {
    if (who === "A" || who === "A 우선") return "A 추천";
    if (who === "B" || who === "B 우선") return "B 추천";
    if (who === "명의자") return "배분 불가";
    if (who === "무관") return "어느 쪽이든";
    return "나눠서";
  }

  function fillScenario(rowId, res, bestDecided, isBest) {
    var tr = $(rowId);
    if (!tr) return;
    var cells = tr.querySelectorAll("td");
    cells[0].textContent = won(res.a.decided);
    cells[1].textContent = won(res.b.decided);
    cells[2].textContent = won(res.decided);
    var diff = res.decided - bestDecided;
    cells[3].textContent = diff <= 0 ? "최적" : "+" + man(diff);
    cells[3].className = diff <= 0 ? "win" : "lose";
    if (isBest) tr.classList.add("is-best");
  }

  function renderPersonTable(a, b) {
    var rows = [
      ["총급여", a.gross, b.gross, false],
      ["근로소득공제", -a.laborDeduction, -b.laborDeduction, false],
      ["근로소득금액", a.laborIncome, b.laborIncome, false],
      ["기본공제", -a.basicDeduction, -b.basicDeduction, false],
      ["경로우대", -a.elderlyDeduction, -b.elderlyDeduction, false],
      ["카드 소득공제", -a.cardDeduction, -b.cardDeduction, false],
      ["소득공제 계", -a.deductionTotal, -b.deductionTotal, false],
      ["과세표준", a.taxBase, b.taxBase, true],
      ["산출세액 (한계 " + a.marginalPercent + "% / " + b.marginalPercent + "%)", a.calculatedTax, b.calculatedTax, false],
      ["근로소득세액공제", -a.laborCredit, -b.laborCredit, false],
      ["자녀세액공제", -a.childCredit, -b.childCredit, false],
      ["의료비 세액공제", -a.medicalCredit, -b.medicalCredit, false],
      ["교육비 세액공제", -a.educationCredit, -b.educationCredit, false],
      ["표준세액공제", -a.standardCredit, -b.standardCredit, false],
      ["세액공제 적용", -a.creditApplied, -b.creditApplied, false],
      ["결정세액", a.decided, b.decided, true],
      ["지방소득세 (10%)", a.local, b.local, false],
      ["기납부세액", a.paid, b.paid, false]
    ];

    var tbody = $("personRows");
    tbody.innerHTML = "";
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      if (row[3]) tr.className = "is-best";
      var th = document.createElement("th");
      th.scope = "row";
      th.textContent = row[0];
      tr.appendChild(th);
      [row[1], row[2]].forEach(function (v) {
        var td = document.createElement("td");
        var n = Math.round(v);
        td.textContent = n === 0 ? "0원" : (n < 0 ? "−" : "") + wonFmt.format(Math.abs(n)) + "원";
        if (row[3]) td.className = "num-strong";
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    /* 환급/추납 줄 */
    var tr = document.createElement("tr");
    var th = document.createElement("th");
    th.scope = "row";
    th.textContent = "예상 환급 / 추납";
    tr.appendChild(th);
    [[a.refund, a.paid], [b.refund, b.paid]].forEach(function (pair) {
      var td = document.createElement("td");
      if (!pair[1]) {
        td.textContent = "—";
        td.className = "lose";
      } else if (pair[0] >= 0) {
        td.textContent = "환급 " + won(pair[0]);
        td.className = "win";
      } else {
        td.textContent = "추납 " + won(Math.abs(pair[0]));
        td.className = "lose";
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }

  /* ── 저장·복원 ── */
  function save() {
    try {
      var state = {};
      for (var i = 0; i < FIELDS.length; i++) state[FIELDS[i]] = $(FIELDS[i]).value;
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) { /* 저장 실패는 무시 */ }
  }

  function restore() {
    var raw;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return; }
    if (!raw) return;
    var state;
    try { state = JSON.parse(raw); } catch (e) { return; }
    for (var i = 0; i < FIELDS.length; i++) {
      var key = FIELDS[i];
      if (state && state[key] !== undefined && state[key] !== null && state[key] !== "") {
        $(key).value = state[key];
      }
    }
  }

  function reset() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    for (var i = 0; i < FIELDS.length; i++) {
      $(FIELDS[i]).value = wonFmt.format(DEFAULTS[FIELDS[i]]);
    }
    render();
  }

  /* ── 이벤트 ── */
  var timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      clampFields();
      save();
      render();
    }, 90);
  }

  function initTheme() {
    var btn = $("themeBtn");
    var icon = $("themeIcon");
    if (!btn) return;
    function paint() {
      var dark = document.documentElement.getAttribute("data-theme") !== "light";
      icon.textContent = dark ? "☀" : "☾";
    }
    paint();
    btn.addEventListener("click", function () {
      var dark = document.documentElement.getAttribute("data-theme") !== "light";
      var next = dark ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("pickle-theme", next); } catch (e) { /* ignore */ }
      paint();
    });
  }

  function initServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", function () {
      var v = (window.APP_CONFIG && window.APP_CONFIG.version) || "1.0.0";
      navigator.serviceWorker.register("sw.js?v=" + v).catch(function () { /* 미지원 */ });
    });
  }

  function init() {
    restore();
    var moneyIds = ["grossA", "grossB", "medical", "medicalExempt", "education", "cardCreditA", "cardCheckA",
      "cardCreditB", "cardCheckB", "paidA", "paidB"];
    for (var m = 0; m < moneyIds.length; m++) {
      var field = $(moneyIds[m]);
      if (field) formatLive(field);
    }
    clampFields();
    render();
    initTheme();

    for (var i = 0; i < FIELDS.length; i++) {
      (function (el) {
        if (!el) return;
        el.addEventListener("input", function () { formatLive(el); schedule(); });
        el.addEventListener("change", function () { clampFields(); save(); render(); });
        el.addEventListener("blur", function () { clampFields(); });
      })($(FIELDS[i]));
    }
    var versionEl = $("appVersion");
    if (versionEl && window.APP_CONFIG) versionEl.textContent = window.APP_CONFIG.version || "1.0.0";
    initServiceWorker();

    var resetBtn = $("resetBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (window.confirm("입력을 예시 값으로 되돌릴까요?")) reset();
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
