/*!
 * pk-theme/v1 — 허브·앱 공통 테마 동기화
 * 저장 키: pickle-theme (읽을 때 hub-theme 도 함께 봄). 기본 = 다크.
 *  · 앱이 자기 키로 라이트를 기억하고 있어도, 첫 화면은 공통 키를 따릅니다.
 *  · 사용자가 어느 페이지에서 토글해도 두 키에 같이 저장돼 허브와 앱이 같은 톤을 유지합니다.
 *  · 자체 토글이 없는 앱에는 오른쪽 아래 작은 토글을 붙입니다.
 */
(function () {
  'use strict';
  var KEY = 'pickle-theme';
  var LEGACY = 'hub-theme';
  var boot = Date.now();

  function read() {
    try {
      var v = localStorage.getItem(KEY) || localStorage.getItem(LEGACY);
      return v === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  }

  function paint(theme) {
    var d = document.documentElement;
    if (d.getAttribute('data-theme') !== theme) d.setAttribute('data-theme', theme);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) {
      metas[i].setAttribute('content', theme === 'light' ? '#F6F3EC' : '#141311');
    }
    var btn = document.getElementById('pkThemeFab');
    if (btn) {
      btn.textContent = theme === 'light' ? '☾' : '☀';
      btn.setAttribute('aria-label', theme === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환');
      btn.setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false');
    }
  }

  function save(theme) {
    try {
      localStorage.setItem(KEY, theme);
      localStorage.setItem(LEGACY, theme);
    } catch (e) { /* 저장 불가 */ }
  }

  function current() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  // 1) 첫 페인트 전에 이미 <head> 인라인 스크립트가 공통 키를 적용합니다.
  //    앱 스크립트가 자기 키로 다시 칠할 수 있어, 초기화가 끝날 즈음 한 번 더 맞춥니다.
  function assert() { paint(read()); }

  assert();
  document.addEventListener('DOMContentLoaded', function () {
    assert();
    tagBrandMarks();
    installFab();
    recordRecent();
    setTimeout(assert, 0);
    setTimeout(assert, 120);
    setTimeout(assert, 420);
  });

  // 5) 🕒 최근 사용한 계산기 — 허브와 같은 키(pk.recent.v1)에 기록합니다(서버 전송 없음)
  //    허브의 "최근 사용" 퀵 바가 이 기록을 그대로 읽어 보여 줍니다.
  function recordRecent() {
    try {
      var slug = document.documentElement.getAttribute('data-pk-app');
      if (!slug) return;
      var path = location.pathname || '';
      if (!path || path === '/') return;
      var title = cleanTitle(document.title);
      if (!title) return;
      var KEY = 'pk.recent.v1';
      var list = [];
      try {
        var raw = localStorage.getItem(KEY);
        var parsed = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed)) list = parsed;
      } catch (e) { list = []; }
      var href = path.replace(/index\.html$/, '');
      list = list.filter(function (e) {
        if (!e || typeof e.s !== 'string') return false;
        if (e.s === slug) return false;
        if (e.h && e.h === href) return false;
        return true;
      });
      list.unshift({ s: slug, t: title, h: href, ts: Date.now() });
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, 6)));
    } catch (e) { /* 저장 불가·구형 브라우저 */ }
  }

  function cleanTitle(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    t = t.split(/\s[|｜]\s|\s·\s|\s—\s|\s-\s/)[0].trim();
    return t.slice(0, 46);
  }
  window.addEventListener('load', function () {
    setTimeout(assert, 60);
  });

  // 2) 앱 자체 토글 → 공통 키로 저장 (초기화 중의 변동은 저장하지 않음)
  try {
    new MutationObserver(function () {
      if (Date.now() - boot < 1200) return;
      var t = current();
      save(t);
      paint(t);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) { /* 구형 브라우저 */ }

  // 3) 브랜드 씰 — 글자 씰은 브라스 그대로, 이모지·이미지 씰만 채도를 죽입니다
  function tagBrandMarks() {
    var marks = document.querySelectorAll('.brand-mark, .brand__mark');
    for (var i = 0; i < marks.length; i++) {
      var el = marks[i];
      if (el.tagName === 'IMG') { el.classList.add('pk-mark-img'); continue; }
      var txt = (el.textContent || '').trim();
      if (!txt) continue;
      try {
        if (/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(txt)) el.classList.add('pk-mark-emoji');
      } catch (e) { /* 유니코드 미지원 */ }
    }
  }

  // 4) 토글이 없는 앱에는 상단 브랜드 줄에 작은 토글
  function installFab() {
    if (document.getElementById('pkThemeFab')) return;
    if (document.getElementById('themeBtn') ||
        document.querySelector('[data-theme-toggle], .theme-toggle, #themeToggle, #themeIcon')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'pkThemeFab';
    btn.className = 'pk-theme-fab';
    btn.textContent = current() === 'light' ? '☾' : '☀';
    btn.setAttribute('aria-label', '테마 전환');
    btn.addEventListener('click', function () {
      var next = current() === 'light' ? 'dark' : 'light';
      save(next);
      paint(next);
    });

    var host = document.querySelector('.app-header .brand, .topbar .brand');
    if (host && (host.tagName === 'A' || host.closest('a'))) {
      host = host.closest('.topbar, .app-header') || host.parentElement;
    }
    if (!host) host = document.querySelector('.app-header, .topbar, header');
    if (host) {
      btn.classList.add('pk-theme-fab--inline');
      host.appendChild(btn);
    } else {
      document.body.appendChild(btn);
    }
    paint(current());
  }
})();
