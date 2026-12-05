/* ────────────────────────────────────────────────────────────────
   영상 편집 스튜디오 — 브라우저 안에서만 동작하는 편집기
   · 외부 라이브러리 없음 (Canvas · Web Audio · MediaRecorder)
   · 예외: 자막 글씨체 24종만 Google Fonts 에서 받아옵니다 (그 외 파일은 기기 안에서만 처리)
   · 파일은 기기 안에서만 처리되고 서버로 전송되지 않습니다.
   ──────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  /* ── 작은 도구들 ─────────────────────────────────────────── */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fmt = (t) => {
    t = Math.max(0, Number(t) || 0);
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
  };
  const fmtShort = (t) => {
    const m = Math.floor(t / 60), s = Math.round(t - m * 60);
    return m + ':' + String(s).padStart(2, '0');
  };

  /* ── 상태 ────────────────────────────────────────────────── */
  const RATIOS = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5] };
  const RATIO_LABEL = { '9:16': '9:16 쇼츠', '16:9': '16:9 유튜브', '1:1': '1:1 정사각', '4:5': '4:5 인스타' };

  const S = {
    ratio: '9:16',
    quality: 720,
    clips: [],
    texts: [],
    boxes: [],
    stickers: [],
    sfx: [],
    bgm: null,
    selClip: null,
    selText: null,
    selBox: null,
    selSticker: null,
    tab: 'media'
  };

  const TRANS_LABEL = {
    none: '없음', fade: '페이드', dissolve: '크로스 디졸브', slide: '왼쪽 슬라이드',
    slideRight: '오른쪽 슬라이드', up: '위로 밀기', down: '아래로 밀기',
    zoom: '줌 인', zoomOut: '줌 아웃', spin: '회전 줌', blur: '흐림 전환', wipe: '가로 와이프',
    flash: '화이트 플래시'
  };
  const TRANS_ICON = {
    fade: '◑', dissolve: '⧉', slide: '⇥', slideRight: '⇤', up: '⤒', down: '⤓',
    zoom: '⊕', zoomOut: '⊖', spin: '⟳', blur: '◌', wipe: '◧', flash: '✳'
  };
  const SFX_LABEL = {
    ding: '띠링', click: '찰칵', pop: '뽕', whoosh: '쉭',
    fanfare: '짠!', dun: '두둥', wrong: '땡', dingdong: '딩동댕',
    sparkle: '반짝', swoosh: '휘익', tok: '톡', type: '타닥'
  };
  const SFX_ICON = {
    ding: '🔔', click: '📸', pop: '💥', whoosh: '💨',
    fanfare: '🎺', dun: '🥁', wrong: '❌', dingdong: '🛎️',
    sparkle: '✨', swoosh: '🌀', tok: '💬', type: '⌨️'
  };

  let uid = 1;
  let time = 0;
  let playing = false;
  let clockOrigin = 0;
  let raf = 0;
  let scrubbing = false;
  let seekTimer = 0;
  let lastSfxT = -1;
  const mediaCache = new Map();     // blob url -> {type, el, dur, thumb, wired, gain}
  const undos = [];

  const canvas = $('#canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const stageEl = $('#stage');

  /* ── 오디오 그래프 ───────────────────────────────────────── */
  let ac = null, master = null, previewGain = null, exportDest = null;
  let bgmAudio = null, bgmGain = null;

  function ensureAudio() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ac = new AC();
        master = ac.createGain();
        previewGain = ac.createGain();
        master.connect(previewGain);
        previewGain.connect(ac.destination);
      } catch (e) { ac = null; return null; }
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  function wireVideoAudio(clip) {
    const md = mediaCache.get(clip.url);
    if (!md || md.wired || md.type !== 'video') return;
    if (!ensureAudio()) return;
    try {
      const src = ac.createMediaElementSource(md.el);
      const g = ac.createGain();
      src.connect(g);
      g.connect(master);
      md.gain = g;
      md.wired = true;
      md.el.volume = 1;
      md.el.muted = false;
    } catch (e) { md.wired = true; }
  }

  function setClipGain(clip, active) {
    const md = mediaCache.get(clip.url);
    if (!md) return;
    const v = active ? (clip.muted ? 0 : clamp(clip.volume / 100, 0, 1)) : 0;
    if (md.gain) md.gain.gain.value = v;
    else if (md.type === 'video') { try { md.el.volume = v; } catch (e) {} }
  }

  function setBgmGain(v) {
    if (!S.bgm) return;
    const val = clamp(v / 100, 0, 1) * 0.9;
    if (bgmGain) bgmGain.gain.value = val;
    else if (bgmAudio) bgmAudio.volume = val;
  }

  /* ── 내장 효과음 (Web Audio 로 직접 합성) ────────────────── */
  let sfxBuffers = null;
  function sfxBuffer(type) {
    const a = ensureAudio();
    if (!a) return null;
    if (!sfxBuffers) sfxBuffers = {};
    if (sfxBuffers[type]) return sfxBuffers[type];
    const sr = a.sampleRate;
    const SECS = {
      whoosh: 0.65, ding: 0.9, pop: 0.3, click: 0.22,
      fanfare: 1.05, dun: 1.1, wrong: 0.65, dingdong: 1.0,
      sparkle: 0.85, swoosh: 0.7, tok: 0.16, type: 0.62
    };
    const secs = SECS[type] || 0.5;
    const TAU = Math.PI * 2;
    const len = Math.max(1, Math.floor(sr * secs));
    const buf = a.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let v = 0;
      if (type === 'ding') {
        v = Math.sin(2 * Math.PI * 1318.5 * t) * 0.34 * Math.exp(-3.1 * t)
          + Math.sin(2 * Math.PI * 1975.5 * t) * 0.16 * Math.exp(-4.6 * t)
          + Math.sin(2 * Math.PI * 2637 * t) * 0.06 * Math.exp(-6 * t);
      } else if (type === 'click') {
        const burst = (t < 0.045 ? 1 : 0) + (t > 0.07 && t < 0.115 ? 0.75 : 0);
        v = (Math.random() * 2 - 1) * burst * Math.exp(-18 * t) * 0.55;
      } else if (type === 'pop') {
        const f = 300 + 1500 * t;
        v = Math.sin(2 * Math.PI * f * t) * Math.exp(-16 * t) * 0.55;
      } else if (type === 'whoosh') {
        const env = Math.sin(Math.PI * Math.min(1, t / 0.62));
        v = (Math.random() * 2 - 1) * env * env * 0.3;
      } else if (type === 'fanfare') {
        /* 짠! — 네 음 도미솔도 아르페지오 */
        const notes = [523.25, 659.25, 783.99, 1046.5];
        const stepT = 0.12;
        const idx = Math.min(3, Math.floor(t / stepT));
        const local = t - idx * stepT;
        const env = (1 - Math.exp(-140 * local)) * Math.exp(-(idx === 3 ? 2.1 : 6.4) * local);
        let s = 0;
        for (let k = 1; k <= 4; k++) s += Math.sin(TAU * notes[idx] * k * t) / (k * 1.9);
        v = s * env * 0.4;
      } else if (type === 'dun') {
        /* 두둥 — 낮은 타격 두 번 */
        const f = t < 0.16 ? 116 : 87;
        const env = Math.exp(-1.9 * t);
        v = (Math.sin(TAU * f * t) * 0.5 + Math.sin(TAU * f * 2 * t) * 0.14 + Math.sin(TAU * f * 3 * t) * 0.05) * env;
        if (t < 0.05) v += (Math.random() * 2 - 1) * 0.22 * (1 - t / 0.05);
      } else if (type === 'wrong') {
        /* 땡 — 삐이 하는 오답 버저 */
        const trem = 0.62 + 0.38 * Math.cos(TAU * 11 * t);
        v = (Math.sign(Math.sin(TAU * 196 * t)) * 0.2 + Math.sign(Math.sin(TAU * 147 * t)) * 0.16) * trem * Math.exp(-1.15 * t);
      } else if (type === 'dingdong') {
        /* 딩동댕 — 종소리 두 번 */
        const local = t % 0.5;
        const f = t < 0.5 ? 1318.5 : 1046.5;
        v = (Math.sin(TAU * f * local) * 0.32 + Math.sin(TAU * f * 2.01 * local) * 0.1 + Math.sin(TAU * f * 3.02 * local) * 0.04) * Math.exp(-6.2 * local);
      } else if (type === 'sparkle') {
        /* 반짝 — 높은 종소리 여러 개 */
        const stepT = 0.055;
        const idx = Math.floor(t / stepT);
        const local = t - idx * stepT;
        const f = 2100 + ((idx * 7919) % 2200);
        v = (Math.sin(TAU * f * local) * 0.2 + Math.sin(TAU * f * 1.5 * local) * 0.06) * Math.exp(-26 * local);
      } else if (type === 'swoosh') {
        /* 휘익 — 위로 솟는 바람 소리 */
        const p = Math.min(1, t / 0.7);
        const f = 260 + 2600 * p * p;
        const env = Math.sin(Math.PI * Math.min(1, t / 0.7));
        v = Math.sin(TAU * f * t) * 0.2 * env + (Math.random() * 2 - 1) * 0.16 * env * env;
      } else if (type === 'tok') {
        /* 톡 — 말풍선 톡 */
        v = Math.sin(TAU * 780 * t) * 0.42 * Math.exp(-42 * t) + (Math.random() * 2 - 1) * 0.18 * Math.exp(-95 * t);
      } else {
        /* 타닥 — 타자기 소리 */
        const stepT = 0.055;
        const local = t % stepT;
        const idx = Math.floor(t / stepT);
        const gain = 0.5 + 0.5 * (((idx * 104729) % 7) / 7);
        v = (Math.random() * 2 - 1) * Math.exp(-70 * local) * 0.34 * gain;
        if (local < 0.004) v += Math.sin(TAU * 1800 * local) * 0.12;
      }
      d[i] = Math.max(-1, Math.min(1, v));
    }
    sfxBuffers[type] = buf;
    return buf;
  }

  function playSfx(type) {
    const a = ensureAudio();
    if (!a) return;
    const buf = sfxBuffer(type);
    if (!buf) return;
    try {
      const src = a.createBufferSource();
      src.buffer = buf;
      src.connect(master);
      src.start();
    } catch (e) {}
  }

  function setBgm(bgm) {
    if (bgmAudio) { try { bgmAudio.pause(); } catch (e) {} }
    bgmAudio = null; bgmGain = null;
    S.bgm = null;
    if (!bgm || !bgm.url) return;
    S.bgm = { url: bgm.url, name: bgm.name || '배경음악', volume: bgm.volume == null ? 40 : bgm.volume };
    bgmAudio = new Audio(bgm.url);
    bgmAudio.loop = true;
    bgmAudio.preload = 'auto';
    bgmAudio.volume = 1;
    if (ensureAudio()) {
      try {
        const src = ac.createMediaElementSource(bgmAudio);
        bgmGain = ac.createGain();
        src.connect(bgmGain);
        bgmGain.connect(master);
      } catch (e) { bgmGain = null; }
    }
    setBgmGain(S.bgm.volume);
  }

  /* ── 캔버스 크기 ─────────────────────────────────────────── */
  function dims() {
    const r = RATIOS[S.ratio] || RATIOS['9:16'];
    const short = S.quality;
    let W, H;
    if (r[1] > r[0]) { W = short; H = Math.round(short * r[1] / r[0]); }
    else if (r[0] > r[1]) { H = short; W = Math.round(short * r[0] / r[1]); }
    else { W = short; H = short; }
    return { W, H };
  }

  function applyCanvasSize() {
    const { W, H } = dims();
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  }

  function fitCanvas() {
    const { W, H } = dims();
    const box = stageEl.getBoundingClientRect();
    const pad = 12;
    const availW = Math.max(80, box.width - pad * 2);
    const availH = Math.max(80, box.height - pad * 2);
    const s = Math.min(availW / W, availH / H);
    canvas.style.width = Math.round(W * s) + 'px';
    canvas.style.height = Math.round(H * s) + 'px';
  }

  /* ── 타임라인 계산 ───────────────────────────────────────── */
  function clipDur(c) {
    return Math.max(0.15, (c.outS - c.inS) / Math.max(0.05, c.speed));
  }
  function totalDur() {
    let t = 0;
    for (const c of S.clips) t += clipDur(c);
    return t;
  }
  function starts() {
    const out = [];
    let acc = 0;
    for (const c of S.clips) { out.push(acc); acc += clipDur(c); }
    return out;
  }
  function clipIndexAt(t) {
    if (!S.clips.length) return -1;
    const ss = starts();
    for (let i = 0; i < S.clips.length; i++) {
      if (t < ss[i] + clipDur(S.clips[i]) - 1e-6) return i;
    }
    return S.clips.length - 1;
  }
  function clipById(id) {
    return S.clips.find((c) => c.id === id) || null;
  }
  function textById(id) {
    return S.texts.find((t) => t.id === id) || null;
  }
  function boxById(id) {
    return S.boxes.find((b) => b.id === id) || null;
  }
  function stickerById(id) {
    return S.stickers.find((s) => s.id === id) || null;
  }
  function selClip() { return clipById(S.selClip); }
  function selText() { return textById(S.selText); }

  /* ── 그리기 ──────────────────────────────────────────────── */
  function filterCss(c) {
    if (c.preset === 'mono') return 'grayscale(1) brightness(' + c.brightness + '%) contrast(' + c.contrast + '%)';
    let s = 'brightness(' + c.brightness + '%) contrast(' + c.contrast + '%) saturate(' + c.saturate + '%)';
    if (c.preset === 'warm') s += ' sepia(0.18)';
    if (c.preset === 'cinema') s += ' hue-rotate(-6deg)';
    return s;
  }

  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function wrapLines(g, text, maxW) {
    const out = [];
    for (const para of String(text).split('\n')) {
      if (!para) { out.push(''); continue; }
      let line = '';
      for (const ch of para) {
        const test = line + ch;
        if (line && g.measureText(test).width > maxW) { out.push(line); line = ch; }
        else line = test;
      }
      out.push(line);
    }
    return out;
  }

  /* ── 그리기 도우미 ──────────────────────────────────────── */
  const scratch = document.createElement('canvas');
  const sctx = scratch.getContext('2d');

  function hexToRgba(hex, a) {
    let h = String(hex || '#000000').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    if (isNaN(n)) return 'rgba(0,0,0,' + a + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function clipReady(c, md) {
    if (!md) return null;
    const el = md.el;
    const vw = c.type === 'image' ? el.naturalWidth : el.videoWidth;
    const vh = c.type === 'image' ? el.naturalHeight : el.videoHeight;
    const ready = c.type === 'image' ? el.complete : (el.readyState >= 2);
    return (vw && vh && ready) ? { el: el, vw: vw, vh: vh } : null;
  }

  /* 화면이 까맣게 깜빡이지 않도록, 마지막으로 정상 디코딩된 프레임을 보관합니다 */
  function captureClipFrame(md) {
    if (!md || md.type !== 'video') return;
    const el = md.el;
    if (!el || !el.videoWidth || el.readyState < 2 || el.seeking) return;
    if (md.bufT != null && Math.abs(md.bufT - el.currentTime) < 0.02) return;
    if (!md.buf) md.buf = document.createElement('canvas');
    const bw = Math.min(1280, el.videoWidth);
    const bh = Math.max(1, Math.round(el.videoHeight * (bw / el.videoWidth)));
    if (md.buf.width !== bw || md.buf.height !== bh) { md.buf.width = bw; md.buf.height = bh; }
    try {
      md.buf.getContext('2d').drawImage(el, 0, 0, bw, bh);
      md.bufT = el.currentTime;
    } catch (e) {}
  }

  /* 한 클립을 캔버스에 그립니다. 회전·반전·확대·흐린 배경까지 포함. */
  function drawClipLayer(i, t, opt) {
    opt = opt || {};
    const c = S.clips[i];
    if (!c) return;
    const md = mediaCache.get(c.url);
    const info = clipReady(c, md);
    let src = null, vw = 0, vh = 0;
    if (info) {
      if (!playing) captureClipFrame(md);
      src = info.el; vw = info.vw; vh = info.vh;
    } else if (md && md.buf) {
      // 디코딩 중(seeking) — 직전에 그려둔 유효 프레임을 그대로 사용
      src = md.buf; vw = md.buf.width; vh = md.buf.height;
    }
    if (!src || !vw || !vh) return;
    const { W, H } = dims();
    const rot = (((c.rot || 0) % 360) + 360) % 360;
    const swapped = rot === 90 || rot === 270;
    const sw = swapped ? vh : vw;
    const sh = swapped ? vw : vh;
    const base = c.fit === 'contain' ? Math.min(W / sw, H / sh) : Math.max(W / sw, H / sh);
    const sc = base * ((c.zoom || 100) / 100) * (opt.scale || 1);
    const dw = vw * sc, dh = vh * sc;
    const cx = W / 2 + ((c.x || 0) / 100) * W + (opt.dx || 0);
    const cy = H / 2 + ((c.y || 0) / 100) * H + (opt.dy || 0);

    if (c.blurBg) {
      const bs = Math.max(W / sw, H / sh) * 1.18;
      const bw = vw * bs, bh = vh * bs;
      ctx.save();
      if (opt.alpha != null) ctx.globalAlpha = Math.max(0, Math.min(1, opt.alpha));
      ctx.translate(cx, cy);
      if (rot) ctx.rotate(rot * Math.PI / 180);
      if (c.flipH) ctx.scale(-1, 1);
      ctx.filter = filterCss(c) + ' blur(' + Math.round(24 * (W / 720)) + 'px) brightness(72%)';
      try { ctx.drawImage(src, -bw / 2, -bh / 2, bw, bh); } catch (e) {}
      ctx.restore();
    }

    ctx.save();
    if (opt.alpha != null) ctx.globalAlpha = Math.max(0, Math.min(1, opt.alpha));
    ctx.translate(cx, cy);
    if (opt.rot) ctx.rotate(opt.rot);
    if (rot) ctx.rotate(rot * Math.PI / 180);
    if (c.flipH) ctx.scale(-1, 1);
    ctx.filter = filterCss(c) + (opt.blur ? ' blur(' + Math.max(0, opt.blur).toFixed(1) + 'px)' : '');
    try { ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh); } catch (e) {}
    ctx.restore();
  }

  /* ── 클립 전환 ──────────────────────────────────────────── */
  function transDurAt(i) {
    const c = S.clips[i], n = S.clips[i + 1];
    if (!c || !n || !c.trans || !c.trans.type || c.trans.type === 'none') return 0;
    return Math.max(0.12, Math.min(c.trans.dur || 0.5, clipDur(c) * 0.6, clipDur(n) * 0.6));
  }
  function outTransAt(t) {
    const ss = starts();
    for (let i = 0; i < S.clips.length - 1; i++) {
      const d = transDurAt(i);
      if (!d) continue;
      const end = ss[i] + clipDur(S.clips[i]);
      if (t >= end - d && t <= end) return { i: i, p: clamp((t - (end - d)) / d, 0, 1), type: S.clips[i].trans.type };
    }
    return null;
  }
  function inTransAt(t) {
    const ss = starts();
    for (let i = 0; i < S.clips.length - 1; i++) {
      const d = transDurAt(i);
      if (!d) continue;
      const type = S.clips[i].trans.type;
      if (type !== 'fade' && type !== 'flash') continue;
      const end = ss[i] + clipDur(S.clips[i]);
      if (t >= end && t < end + d) return { i: i, p: clamp((t - end) / d, 0, 1), type: type };
    }
    return null;
  }
  /* 전환이 시작되기 전에 다음 클립의 첫 프레임을 미리 준비합니다. */
  function prerollNext(t) {
    const ss = starts();
    for (let i = 0; i < S.clips.length - 1; i++) {
      const c = S.clips[i];
      if (!c.trans || c.trans.type === 'none' || c.trans.type === 'fade' || c.trans.type === 'flash') continue;
      const d = transDurAt(i);
      if (!d) continue;
      const end = ss[i] + clipDur(c);
      if (t < end - d - 1.5 || t > end) continue;
      const n = S.clips[i + 1];
      if (n.type !== 'video') continue;
      const md = mediaCache.get(n.url);
      if (!md || md.el.seeking) continue;
      if (Math.abs(md.el.currentTime - n.inS) > 0.12) { try { md.el.currentTime = n.inS; } catch (e) {} }
    }
  }

  /* ── 가리기 박스 · 스티커 ───────────────────────────────── */
  function drawBoxes(t) {
    const { W, H } = dims();
    S.boxes.forEach(function (b) {
      if (t < b.start - 0.001 || t > b.end + 0.001) return;
      const x = b.x * W, y = b.y * H, w = b.w * W, h = b.h * H;
      if (w < 4 || h < 4) return;
      const strength = b.strength || (b.mode === 'mosaic' ? 14 : 18);
      if (b.mode === 'mosaic') {
        const cell = Math.max(3, Math.round(Math.min(w, h) / Math.max(3, strength)));
        const tw = Math.max(1, Math.round(w / cell)), th = Math.max(1, Math.round(h / cell));
        scratch.width = tw; scratch.height = th;
        sctx.imageSmoothingEnabled = true;
        sctx.clearRect(0, 0, tw, th);
        try { sctx.drawImage(canvas, x, y, w, h, 0, 0, tw, th); } catch (e) {}
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        try { ctx.drawImage(scratch, 0, 0, tw, th, x, y, w, h); } catch (e) {}
        ctx.restore();
      } else {
        const tw = Math.max(8, Math.round(w / 3)), th = Math.max(8, Math.round(h / 3));
        const pad = Math.max(4, strength * (W / 720));
        scratch.width = tw; scratch.height = th;
        sctx.clearRect(0, 0, tw, th);
        try { sctx.drawImage(canvas, x, y, w, h, 0, 0, tw, th); } catch (e) {}
        ctx.save();
        ctx.filter = 'blur(' + Math.round(strength * 0.55 * (W / 720)) + 'px)';
        try { ctx.drawImage(scratch, 0, 0, tw, th, x - pad, y - pad, w + pad * 2, h + pad * 2); } catch (e) {}
        ctx.restore();
      }
    });
  }

  function drawStickers(t) {
    const { W, H } = dims();
    const base = Math.min(W, H) / 720;
    S.stickers.forEach(function (s) {
      if (t < s.start - 0.001 || t > s.end + 0.001) return;
      const px = Math.max(10, s.size * base);
      ctx.save();
      ctx.font = px.toFixed(1) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      try { ctx.fillText(s.emoji, s.x * W, s.y * H); } catch (e) {}
      ctx.restore();
    });
  }

  /* 편집 중에만 보이는 선택 테두리 (저장 영상에는 안 들어감) */
  function drawGuides(t) {
    if (exporting) return;
    if (t == null) t = time;
    const { W, H } = dims();
    const lw = Math.max(2, W / 360);
    ctx.save();
    ctx.setLineDash([lw * 4, lw * 3]);
    ctx.lineWidth = lw;
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = lw * 3;
    const b = boxById(S.selBox);
    if (b && t >= b.start - 0.001 && t <= b.end + 0.001) {
      ctx.strokeRect(b.x * W, b.y * H, b.w * W, b.h * H);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(123,108,255,.95)';
      [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].forEach(function (pt) {
        ctx.beginPath();
        ctx.arc(pt[0] * W, pt[1] * H, lw * 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    const s = stickerById(S.selSticker);
    if (s && t >= s.start - 0.001 && t <= s.end + 0.001) {
      const half = (s.size * (Math.min(W, H) / 720)) / 2;
      ctx.setLineDash([lw * 4, lw * 3]);
      ctx.strokeRect(s.x * W - half, s.y * H - half, half * 2, half * 2);
    }
    // 선택된 자막: 잡기 쉬운 점선 테두리 (미리보기 전용)
    const tx = textById(S.selText);
    if (tx && tx.text && t >= tx.start - 0.001 && t <= tx.end + 0.001) {
      const L = textLayout(tx, W, H);
      const padX = tx.box ? L.padX : 0;
      const padY = tx.box ? L.padY : 0;
      const bx = L.cx - L.maxw / 2 - padX - lw * 5;
      const by = L.top - padY - lw * 5;
      const bw = L.maxw + padX * 2 + lw * 10;
      const bh = L.blockH + padY * 2 + lw * 10;
      ctx.setLineDash([lw * 4, lw * 3]);
      ctx.strokeStyle = 'rgba(123,108,255,.98)';
      ctx.lineWidth = lw * 1.6;
      ctx.shadowColor = 'rgba(0,0,0,.7)';
      ctx.shadowBlur = lw * 4;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);
      ctx.fillStyle = '#b7adff';
      ctx.beginPath();
      ctx.arc(L.cx, L.cy, lw * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ── 자막 ────────────────────────────────────────────────── */
  /* 자막 글씨체 24종 — Google Fonts 한국어 폰트.
     w = 굵게일 때 굵기, wn = 보통일 때 굵기 (한 가지 굵기뿐인 폰트는 둘 다 400). */
  const TEXT_FONTS = {
    gothic:    { name: '노토 산스',  fam: 'Noto Sans KR',       w: 900, wn: 400 },
    nanum:     { name: '나눔 고딕',  fam: 'Nanum Gothic',       w: 800, wn: 400 },
    black:     { name: '블랙한산스', fam: 'Black Han Sans',     w: 400, wn: 400 },
    gasoek:    { name: '가속',       fam: 'Gasoek One',         w: 400, wn: 400 },
    dohyeon:   { name: '도현',       fam: 'Do Hyeon',           w: 400, wn: 400 },
    jua:       { name: '주아',       fam: 'Jua',                w: 400, wn: 400 },
    bagel:     { name: '베이글',     fam: 'Bagel Fat One',      w: 400, wn: 400 },
    dongle:    { name: '동글',       fam: 'Dongle',             w: 700, wn: 400 },
    gowun:     { name: '고운돋움',   fam: 'Gowun Dodum',        w: 400, wn: 400 },
    gamja:     { name: '감자꽃',     fam: 'Gamja Flower',       w: 400, wn: 400 },
    pen:       { name: '나눔펜',     fam: 'Nanum Pen Script',   w: 400, wn: 400 },
    brush:     { name: '나눔붓',     fam: 'Nanum Brush Script', w: 400, wn: 400 },
    yeon:      { name: '연성',       fam: 'Yeon Sung',          w: 400, wn: 400 },
    gaegu:     { name: '개구',       fam: 'Gaegu',              w: 700, wn: 400 },
    poor:      { name: '푸어스토리', fam: 'Poor Story',         w: 400, wn: 400 },
    melody:    { name: '하이멜로디', fam: 'Hi Melody',          w: 400, wn: 400 },
    cute:      { name: '큐트',       fam: 'Cute Font',          w: 400, wn: 400 },
    gugi:      { name: '구기',       fam: 'Gugi',               w: 400, wn: 400 },
    kirang:    { name: '기랑해랑',   fam: 'Kirang Haerang',     w: 400, wn: 400 },
    serif:     { name: '노토 명조',  fam: 'Noto Serif KR',      w: 900, wn: 400 },
    myeong:    { name: '나눔 명조',  fam: 'Nanum Myeongjo',     w: 800, wn: 400 },
    batang:    { name: '고운 바탕',  fam: 'Gowun Batang',       w: 700, wn: 400 },
    hahmlet:   { name: '함렛',       fam: 'Hahmlet',            w: 800, wn: 400 },
    sunflower: { name: '해바라기',   fam: 'Sunflower',          w: 700, wn: 500 }
  };
  const FONT_KEYS = ['gothic', 'nanum', 'black', 'gasoek', 'dohyeon', 'jua', 'bagel', 'dongle',
    'gowun', 'gamja', 'pen', 'brush', 'yeon', 'gaegu', 'poor', 'melody', 'cute', 'gugi',
    'kirang', 'serif', 'myeong', 'batang', 'hahmlet', 'sunflower'];
  const FONT_SAMPLE = '가나다라 이안이 오늘 123';
  const fontPromises = {};

  /* Google Fonts CSS 가 도착했는지 기다리는 약속 (화면을 막지 않도록 비동기로 받습니다) */
  const gfCssReady = new Promise(function (resolve) {
    const el = document.getElementById('gfLink');
    if (!el || el.sheet) return resolve();
    let done = false;
    const fin = function () { if (!done) { done = true; resolve(); } };
    el.addEventListener('load', fin);
    el.addEventListener('error', fin);
    setTimeout(fin, 9000);
  });

  function fontOf(tx) { return (tx && TEXT_FONTS[tx.font]) || TEXT_FONTS.gothic; }

  function fontCss(fs, tx) {
    const f = fontOf(tx);
    const weight = (tx && tx.bold === false) ? f.wn : f.w;
    return weight + ' ' + fs.toFixed(1) + 'px "' + f.fam + '","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
  }

  /* 고른 글씨체를 실제로 내려받아 캔버스에 쓸 수 있게 만듭니다 (한글 글리프 샘플을 넘겨 한글 서브셋까지). */
  function ensureFont(key) {
    const f = TEXT_FONTS[key] || TEXT_FONTS.gothic;
    if (fontPromises[f.fam]) return fontPromises[f.fam];
    const p = gfCssReady.then(function () {
      if (!document.fonts || !document.fonts.load) return null;
      const specs = [f.w + ' 48px "' + f.fam + '"'];
      if (f.wn !== f.w) specs.push(f.wn + ' 48px "' + f.fam + '"');
      return Promise.all(specs.map(function (s) {
        try { return document.fonts.load(s, FONT_SAMPLE); } catch (e) { return null; }
      })).then(function () { return document.fonts.ready; });
    }).catch(function () { return null; });
    fontPromises[f.fam] = p;
    return p;
  }

  /* 화면에 쓰인 글씨체가 아직 안 받아졌으면 한 번만 불러오고, 도착하면 다시 그립니다 */
  function wantFont(key) {
    const f = TEXT_FONTS[key] || TEXT_FONTS.gothic;
    if (f.want) return;
    f.want = true;
    ensureFont(key).then(function () { draw(time); });
  }
  const POS_Y = { top: 14, mid: 50, bottom: 84 };
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');

  /* 자막의 중심 좌표(%) — 예전 자막(pos)은 기본 y 로 자동 변환 */
  function textXY(tx) {
    const x = tx.x == null ? 50 : tx.x;
    const y = tx.y == null ? (POS_Y[tx.pos] == null ? 84 : POS_Y[tx.pos]) : tx.y;
    return { x: x, y: y };
  }

  /* 미리보기·저장 양쪽이 똑같이 쓰는 자막 배치 계산 */
  function textLayout(tx, W, H) {
    const base = Math.min(W, H) / 720;
    const fs = Math.max(8, (tx.size || 44) * base);
    mctx.font = fontCss(fs, tx);
    const lines = wrapLines(mctx, tx.text || '', W * 0.86);
    const lh = fs * 1.3;
    const blockH = Math.max(lh, lines.length * lh);
    const p = textXY(tx);
    const cx = (p.x / 100) * W;
    const cy = (p.y / 100) * H;
    const top = cy - blockH / 2;
    const widths = lines.map(function (l) { return mctx.measureText(l).width; });
    let maxw = 0;
    widths.forEach(function (w) { maxw = Math.max(maxw, w); });
    const padMul = tx.box ? (tx.boxPad || 1) : 1;
    const padX = Math.max(10, W * 0.034) * padMul, padY = fs * 0.46 * padMul;
    return { base: base, fs: fs, lh: lh, blockH: blockH, cx: cx, cy: cy, top: top, lines: lines, widths: widths, maxw: maxw, padX: padX, padY: padY };
  }

  /* 자막이 화면 밖으로 잘려 나가지 않도록 중심 좌표를 제한합니다 */
  function clampTextPos(tx, x, y) {
    const { W, H } = dims();
    const L = textLayout(tx, W, H);
    const padX = tx.box ? L.padX : 0, padY = tx.box ? L.padY : 0;
    const lw = Math.max(2, W / 360) * 5;
    const hw = Math.min(50, ((L.maxw / 2 + padX + lw) / W) * 100);
    const hh = Math.min(50, ((L.blockH / 2 + padY + lw) / H) * 100);
    const limX = Math.max(5, hw), limY = Math.max(5, hh);
    return {
      x: clamp(x, limX, 100 - limX),
      y: clamp(y, limY, 100 - limY)
    };
  }

  /* 자막 한 덩어리 그리기 — 미리보기·저장 영상·디자인 칩 미리보기가 모두 이 함수 하나를 씁니다 */
  function paintText(g, tx, L, W, H, alpha) {
    const fs = L.fs, lh = L.lh, top = L.top, cx = L.cx;
    const lines = L.lines, widths = L.widths || [];
    g.save();
    if (alpha != null) g.globalAlpha = alpha;
    g.font = fontCss(fs, tx);

    /* 1) 배경 박스 (+ 말풍선 꼬리) */
    if (tx.box && tx.boxOpacity > 0) {
      const bx = cx - L.maxw / 2 - L.padX;
      const by = top - L.padY;
      const bw = L.maxw + L.padX * 2;
      const bh = L.blockH + L.padY * 2;
      const rad = Math.max(4, Math.min(W * 0.035, L.blockH * 0.42) * (tx.boxRound || 1));
      g.fillStyle = hexToRgba(tx.boxColor || '#000000', (tx.boxOpacity / 100).toFixed(2));
      roundRect(g, bx, by, bw, bh, rad);
      g.fill();
      if (tx.tail) {
        const tw = Math.min(bw * 0.42, fs * 1.1), th = fs * 0.62;
        g.beginPath();
        g.moveTo(cx - tw / 2, by + bh - rad * 0.5);
        g.lineTo(cx + tw * 0.04, by + bh + th);
        g.lineTo(cx + tw / 2, by + bh - rad * 0.5);
        g.closePath();
        g.fill();
      }
      if (tx.border) {
        g.lineWidth = Math.max(1, (tx.border.w || 2) * L.base);
        g.strokeStyle = tx.border.color || 'rgba(255,255,255,.28)';
        roundRect(g, bx, by, bw, bh, rad);
        g.stroke();
      }
    }

    /* 2) 형광펜 밑줄 */
    if (tx.highlight) {
      const hl = tx.highlight;
      g.fillStyle = hexToRgba(hl.color || '#ffe94a', hl.alpha == null ? 0.92 : hl.alpha);
      for (let i = 0; i < lines.length; i++) {
        const w = widths[i] || 0;
        if (!lines[i] || !w) continue;
        const ly = top + lh * (i + 0.5);
        roundRect(g, cx - w / 2 - fs * 0.13, ly + fs * 0.06, w + fs * 0.26, fs * 0.46, Math.max(2, fs * 0.08));
        g.fill();
      }
    }

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.miterLimit = 2;

    /* 3) 입체 그림자 (뒤에 한 겹 더) */
    if (tx.depth) {
      g.fillStyle = tx.depth.color || '#ff4d8d';
      const dx = (tx.depth.dx == null ? 0.055 : tx.depth.dx) * fs;
      const dy = (tx.depth.dy == null ? 0.07 : tx.depth.dy) * fs;
      lines.forEach(function (l, i) { if (l) g.fillText(l, cx + dx, top + lh * (i + 0.5) + dy); });
    }

    /* 4) 네온 글로우 — 색 두 겹을 뒤에 깔아 빛이 번지게 */
    const glows = [];
    if (tx.glow2) glows.push(tx.glow2);
    if (tx.glow) glows.push(tx.glow);
    glows.forEach(function (gl) {
      g.save();
      g.shadowColor = gl.color || 'rgba(34,211,238,.95)';
      g.shadowBlur = Math.max(2, (gl.blur || 26) * L.base);
      g.fillStyle = gl.color || '#22d3ee';
      g.strokeStyle = gl.color || '#22d3ee';
      g.lineWidth = Math.max(1, (tx.strokeW || 6) * L.base);
      lines.forEach(function (l, i) {
        if (!l) return;
        const ly = top + lh * (i + 0.5);
        g.strokeText(l, cx, ly);
        g.fillText(l, cx, ly);
      });
      g.restore();
    });

    /* 5) 글자 그림자 */
    if (tx.shadow && !tx.box) {
      g.shadowColor = 'rgba(0,0,0,.62)';
      g.shadowBlur = fs * 0.32;
      g.shadowOffsetY = fs * 0.06;
    }

    /* 6) 외곽선 — 겹 테두리 → 본 테두리(단색 또는 무지개) */
    const strokeW = Math.max(1, (tx.strokeW || 6) * L.base);
    if (tx.stroke2) {
      g.lineWidth = strokeW + Math.max(2, 6 * L.base);
      g.strokeStyle = tx.stroke2.color || '#ffffff';
      lines.forEach(function (l, i) { if (l) g.strokeText(l, cx, top + lh * (i + 0.5)); });
    }
    if (tx.stroke) {
      g.lineWidth = strokeW;
      g.strokeStyle = tx.strokeGrad ? textGradient(g, tx.strokeGrad, L, true) : (tx.strokeColor || '#000000');
      lines.forEach(function (l, i) { if (l) g.strokeText(l, cx, top + lh * (i + 0.5)); });
    }

    /* 7) 글자 채우기 (단색 / 세로 그라데이션) */
    g.fillStyle = (tx.grad && tx.grad.length > 1) ? textGradient(g, tx.grad, L, false) : (tx.color || '#ffffff');
    lines.forEach(function (l, i) { if (l) g.fillText(l, cx, top + lh * (i + 0.5)); });

    g.restore();
  }

  /* 무지개·금빛처럼 여러 색이 섞인 테두리/글자색 */
  function textGradient(g, colors, L, horizontal) {
    const w = Math.max(4, L.maxw);
    const gr = horizontal
      ? g.createLinearGradient(L.cx - w / 2, 0, L.cx + w / 2, 0)
      : g.createLinearGradient(0, L.top, 0, L.top + L.blockH);
    colors.forEach(function (c, i) { gr.addColorStop(colors.length === 1 ? 0 : i / (colors.length - 1), c); });
    return gr;
  }

  function drawTextItem(g, tx, t, W, H) {
    if (!tx.text) return;
    wantFont(tx.font);
    if (t < tx.start - 0.001 || t > tx.end + 0.001) return;
    const L = textLayout(tx, W, H);

    // 등장 효과 (멈춰서 편집할 때는 자막이 보이도록 효과를 건너뜁니다)
    let animA = 1, animS = 1;
    if (tx.anim && tx.anim !== 'none' && (playing || exporting)) {
      const dur = tx.anim === 'pop' ? 0.34 : 0.3;
      const el = t - tx.start;
      if (el < dur) {
        const p = clamp(el / dur, 0, 1);
        if (tx.anim === 'fade') animA = p;
        else { animA = Math.min(1, p * 1.6); animS = 0.62 + 0.38 * p + 0.1 * Math.sin(p * Math.PI); }
      }
    }

    g.save();
    if (animS !== 1) {
      g.translate(L.cx, L.cy);
      g.scale(animS, animS);
      g.translate(-L.cx, -L.cy);
    }
    paintText(g, tx, L, W, H, animA);
    g.restore();
  }

  /* ── 전체 그리기 ─────────────────────────────────────────── */
  function draw(t) {
    const { W, H } = dims();
    applyCanvasSize();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    const tr = outTransAt(t);
    const blend = tr && tr.type !== 'fade' && tr.type !== 'flash';
    if (blend) {
      const n = tr.i + 1;
      const p = tr.p;
      if (tr.type === 'slide') {
        drawClipLayer(n, t, { dx: (1 - p) * W });
        drawClipLayer(tr.i, t, { dx: -p * W });
      } else if (tr.type === 'slideRight') {
        drawClipLayer(n, t, { dx: -(1 - p) * W });
        drawClipLayer(tr.i, t, { dx: p * W });
      } else if (tr.type === 'up') {
        drawClipLayer(n, t, { dy: (1 - p) * H });
        drawClipLayer(tr.i, t, { dy: -p * H });
      } else if (tr.type === 'down') {
        drawClipLayer(n, t, { dy: -(1 - p) * H });
        drawClipLayer(tr.i, t, { dy: p * H });
      } else if (tr.type === 'zoom') {
        drawClipLayer(n, t, { scale: 1.18 - 0.18 * p });
        drawClipLayer(tr.i, t, { scale: 1 + 0.3 * p, alpha: 1 - p });
      } else if (tr.type === 'zoomOut') {
        drawClipLayer(n, t, {});
        drawClipLayer(tr.i, t, { scale: 1 - 0.45 * p, alpha: 1 - p });
      } else if (tr.type === 'spin') {
        drawClipLayer(n, t, { scale: 0.55 + 0.45 * p, rot: -(1 - p) * 0.75 });
        drawClipLayer(tr.i, t, { scale: 1 + 0.5 * p, rot: p * 0.95, alpha: 1 - p });
      } else if (tr.type === 'blur') {
        const maxB = Math.max(6, W * 0.035);
        drawClipLayer(n, t, { blur: maxB * (1 - p) });
        drawClipLayer(tr.i, t, { blur: maxB * p, alpha: 1 - p });
      } else if (tr.type === 'wipe') {
        drawClipLayer(tr.i, t, {});
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W * p, H);
        ctx.clip();
        drawClipLayer(n, t, {});
        ctx.restore();
        const ew = Math.max(2, W * 0.004);
        ctx.fillStyle = 'rgba(255,255,255,.16)';
        ctx.fillRect(W * p - ew, 0, ew, H);
      } else {
        drawClipLayer(n, t, {});
        drawClipLayer(tr.i, t, { alpha: 1 - p });
      }
    } else {
      const i = clipIndexAt(t);
      if (i >= 0) {
        drawClipLayer(i, t, {});
        const c = S.clips[i];
        if (c.fade > 0) {
          const ss = starts();
          const left = (ss[i] + clipDur(c)) - t;
          if (left >= 0 && left < c.fade) {
            ctx.fillStyle = 'rgba(0,0,0,' + (1 - left / c.fade).toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
          }
        }
      }
    }

    // 페이드 · 화이트 플래시 (경계 양쪽에서 색이 차오르고 사라짐)
    let ov = null;
    if (tr && (tr.type === 'fade' || tr.type === 'flash')) ov = { a: tr.p, type: tr.type };
    const it = inTransAt(t);
    if (it) ov = { a: 1 - it.p, type: it.type };
    if (ov && ov.a > 0.001) {
      ctx.fillStyle = ov.type === 'flash'
        ? 'rgba(255,255,255,' + ov.a.toFixed(3) + ')'
        : 'rgba(0,0,0,' + ov.a.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    drawBoxes(t);
    drawStickers(t);
    for (const tx of S.texts) drawTextItem(ctx, tx, t, W, H);
    drawGuides(t);
  }

  /* ── 시간 표시 · 타임라인 좌표 ───────────────────────────── */
  const ZOOM_LEVELS = [0, 40, 80, 160, 320];
  let zoomIdx = 0;
  let tlScrollLeft = 0;

  function tlViewportW() {
    const sc = $('#tlScroll');
    return Math.max(80, (sc ? sc.clientWidth : 300) - 2);
  }
  function currentPps() {
    const T = totalDur();
    const z = ZOOM_LEVELS[zoomIdx] || 0;
    if (!z) return T > 0 ? tlViewportW() / T : tlViewportW();
    return z;
  }
  function tlX(t) { return Math.max(0, (t || 0) * currentPps()); }
  function setPlayheadX() {
    const ph = $('#playhead');
    if (!ph) return;
    const x = tlX(time);
    ph.style.transform = 'translateX(' + x.toFixed(1) + 'px)';
    ph.style.setProperty('--knob-shift', x < 13 ? (13 - x).toFixed(1) + 'px' : '0px');
  }
  function followPlayhead(center) {
    const sc = $('#tlScroll');
    if (!sc) return;
    if (!ZOOM_LEVELS[zoomIdx]) { if (sc.scrollLeft) sc.scrollLeft = 0; return; }
    const x = tlX(time), view = sc.clientWidth;
    const maxS = Math.max(0, sc.scrollWidth - view);
    if (center) sc.scrollLeft = clamp(x - view / 2, 0, maxS);
    else {
      const pad = 40;
      if (x < sc.scrollLeft + pad) sc.scrollLeft = Math.max(0, x - pad);
      else if (x > sc.scrollLeft + view - pad) sc.scrollLeft = clamp(x - view + pad, 0, maxS);
    }
  }

  function setTime(t) {
    const T = totalDur();
    time = clamp(t, 0, T);
    $('#tCur').textContent = fmt(time);
    $('#tTotal').textContent = fmt(T);
    setPlayheadX();
    if (!playing) schedulePreviewSeek();
  }

  function schedulePreviewSeek() {
    clearTimeout(seekTimer);
    const snapshot = time;
    seekTimer = setTimeout(function () {
      if (playing) return;
      const ss = starts();
      const i = clipIndexAt(snapshot);
      if (i >= 0) {
        const c = S.clips[i], md = mediaCache.get(c.url);
        if (md && c.type === 'video') {
          const want = c.inS + clamp((snapshot - ss[i]) * c.speed, 0, Math.max(0, (c.outS - c.inS) - 0.03));
          queueSeek(md, want);
        }
      }
      draw(snapshot);
    }, 40);
  }

  /* 비디오 seek 는 한 번에 하나만: 디코더가 밀리지 않게 하고, 끝나면 최신 목표로 다시 */
  function queueSeek(md, want) {
    if (!md || md.type !== 'video') return;
    md.want = want;
    pumpSeek(md);
  }

  function pumpSeek(md) {
    const el = md.el;
    if (!el || md.want == null) return;
    if (el.seeking) return;                 // 'seeked' 이벤트가 이어서 처리
    const want = md.want;
    md.want = null;
    if (Math.abs(el.currentTime - want) <= 0.03) {
      if (!playing) draw(time);
      return;
    }
    const now = performance.now();
    const gap = md.lastSeekAt ? now - md.lastSeekAt : 999;
    if (gap < 55) {                          // 너무 잦은 seek 는 디코더를 멈추게 함
      md.want = want;
      clearTimeout(md.seekTimer);
      md.seekTimer = setTimeout(function () { pumpSeek(md); }, 58 - gap);
      return;
    }
    md.lastSeekAt = now;
    try { el.currentTime = want; } catch (e) {}
  }

  function seekVideo(el, t, timeout) {
    return new Promise(function (res) {
      let done = false;
      const fin = function () { if (done) return; done = true; el.removeEventListener('seeked', fin); res(); };
      el.addEventListener('seeked', fin);
      try { el.currentTime = t; } catch (e) { fin(); }
      setTimeout(fin, timeout || 1400);
    });
  }

  async function prepareFrame(t) {
    const ss = starts();
    const i = clipIndexAt(t);
    if (i >= 0) {
      const c = S.clips[i], md = mediaCache.get(c.url);
      if (md && c.type === 'video') {
        const want = c.inS + clamp((t - ss[i]) * c.speed, 0, Math.max(0, (c.outS - c.inS) - 0.03));
        if (Math.abs(md.el.currentTime - want) > 0.03) await seekVideo(md.el, want);
        else if (md.el.readyState < 2) {
          await new Promise(function (r) { md.el.addEventListener('loadeddata', r, { once: true }); setTimeout(r, 900); });
        }
      }
    }
    draw(t);
  }

  /* ── 재생 ───────────────────────────────────────────────── */
  function updatePlayBtn() {
    const b = $('#btnPlay');
    b.textContent = playing ? '⏸' : '▶';
    b.setAttribute('aria-label', playing ? '일시정지' : '재생');
  }

  function syncMedia(t) {
    const ss = starts();
    S.clips.forEach(function (c, i) {
      const md = mediaCache.get(c.url);
      if (!md) return;
      const st = ss[i], en = st + clipDur(c);
      const active = t >= st - 0.02 && t < en;
      if (c.type === 'video') {
        const el = md.el;
        if (active && playing) {
          wireVideoAudio(c);
          const want = c.inS + clamp((t - st) * c.speed, 0, Math.max(0, (c.outS - c.inS) - 0.03));
          const rate = clamp(c.speed, 0.25, 4);
          if (Math.abs(el.playbackRate - rate) > 0.01) { try { el.playbackRate = rate; } catch (e) {} }
          if (el.paused) {
            try { el.currentTime = want; } catch (e) {}
            el.play().catch(function () {});
          } else if (!el.seeking && Math.abs(el.currentTime - want) > 0.28) {
            try { el.currentTime = want; } catch (e) {}
          }
        } else if (!el.paused) {
          try { el.pause(); } catch (e) {}
        }
      }
      setClipGain(c, active);
    });

    if (S.bgm && bgmAudio) {
      if (playing) {
        if (bgmAudio.paused) {
          const d = bgmAudio.duration || 0;
          try { bgmAudio.currentTime = d ? t % d : 0; } catch (e) {}
          bgmAudio.play().catch(function () {});
        }
      } else if (!bgmAudio.paused) {
        bgmAudio.pause();
      }
      setBgmGain(S.bgm.volume);
    }
  }

  function startPlayback(from) {
    const T = totalDur();
    if (T <= 0) { toast('먼저 영상이나 사진을 올려 주세요'); return false; }
    ensureAudio();
    if (from >= T - 0.04) from = 0;
    time = from;
    playing = true;
    lastSfxT = from;
    clockOrigin = performance.now() - from * 1000;
    updatePlayBtn();
    syncMedia(time);
    if (S.bgm && bgmAudio) {
      const d = bgmAudio.duration || 0;
      try { bgmAudio.currentTime = d ? from % d : 0; } catch (e) {}
      setBgmGain(S.bgm.volume);
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
    return true;
  }

  function stopPlayback() {
    playing = false;
    cancelAnimationFrame(raf);
    raf = 0;
    S.clips.forEach(function (c) {
      const md = mediaCache.get(c.url);
      if (md && md.type === 'video') { try { md.el.pause(); } catch (e) {} }
    });
    if (bgmAudio) { try { bgmAudio.pause(); } catch (e) {} }
    updatePlayBtn();
  }

  function tick() {
    if (!playing) return;
    const T = totalDur();
    const nt = (performance.now() - clockOrigin) / 1000;
    if (nt >= T) {
      setTime(T);
      draw(T);
      stopPlayback();
      if (exporting) finishExport();
      return;
    }
    setTime(nt);
    if (ZOOM_LEVELS[zoomIdx]) followPlayhead(false);
    syncMedia(nt);
    if (S.sfx.length) {
      for (const s of S.sfx) if (s.at > lastSfxT + 0.0001 && s.at <= nt) playSfx(s.type);
      lastSfxT = nt;
    }
    prerollNext(nt);
    draw(nt);
    if (exporting) setProgress(nt / T);
    raf = requestAnimationFrame(tick);
  }

  /* ── 타임라인 그리기 ─────────────────────────────────────── */
  function fmtTick(t, step) {
    const m = Math.floor(t / 60);
    const sec = t - m * 60;
    if (step < 1) return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
    return fmtShort(t);
  }
  function tlStepFor(pps) {
    if (pps >= 220) return 0.25;
    if (pps >= 110) return 0.5;
    if (pps >= 55) return 1;
    if (pps >= 28) return 2;
    if (pps >= 14) return 5;
    if (pps >= 7) return 10;
    if (pps >= 3) return 30;
    return 60;
  }

  function renderTimeline() {
    const T = totalDur();
    const pps = currentPps();
    const contentW = Math.max(tlViewportW(), T * pps);
    $('#tl').style.width = contentW + 'px';

    const rl = $('#ruler');
    rl.innerHTML = '';
    if (T > 0) {
      const step = tlStepFor(pps);
      const minor = step / 5;
      const count = Math.floor(T / minor + 1e-6);
      for (let k = 0; k <= count; k++) {
        const s = k * minor;
        const x = tlX(s);
        const major = k % 5 === 0;
        if (pps * minor >= 5) {
          const tk = document.createElement('i');
          if (major) tk.className = 'mj';
          tk.style.left = x.toFixed(1) + 'px';
          rl.appendChild(tk);
        }
        if (major) {
          const sp = document.createElement('span');
          if (x < 8) { sp.style.left = '2px'; sp.style.transform = 'none'; }
          else sp.style.left = x.toFixed(1) + 'px';
          sp.textContent = fmtTick(s, step);
          rl.appendChild(sp);
        }
      }
    }

    const clipLane = $('#clipLane');
    clipLane.innerHTML = '';
    if (!S.clips.length) {
      clipLane.innerHTML = '<div class="lane-hint">영상을 올리면 여기에 클립이 놓여요</div>';
    } else {
      const ss = starts();
      S.clips.forEach(function (c, i) {
        const el = document.createElement('div');
        el.className = 'clip' + (c.type === 'image' ? ' img' : '') + (S.selClip === c.id ? ' sel' : '');
        el.style.left = tlX(ss[i]).toFixed(1) + 'px';
        el.style.width = Math.max(18, clipDur(c) * pps) + 'px';
        if (c.thumb) el.style.backgroundImage = 'url("' + c.thumb + '")';
        el.dataset.id = c.id;
        el.innerHTML = '<span class="cname">' + esc(c.name) + '</span><span class="cdur">' + clipDur(c).toFixed(1) + 's</span>';
        clipLane.appendChild(el);
      });
      // 클립 사이 전환 표시 (보라색 동그라미)
      S.clips.forEach(function (c, i) {
        if (i >= S.clips.length - 1) return;
        if (!c.trans || c.trans.type === 'none') return;
        const d = transDurAt(i);
        if (!d) return;
        const end = ss[i] + clipDur(c);
        const mk = document.createElement('div');
        mk.className = 'tmark';
        mk.style.left = tlX(end).toFixed(1) + 'px';
        mk.dataset.id = c.id;
        mk.textContent = TRANS_ICON[c.trans.type] || '✦';
        mk.title = TRANS_LABEL[c.trans.type] + ' 전환 (눌러서 바꾸기)';
        clipLane.appendChild(mk);
      });
    }

    const textLane = $('#textLane');
    textLane.innerHTML = '';
    if (!S.texts.length) {
      textLane.innerHTML = '<div class="lane-hint">자막은 여기에 표시돼요</div>';
    } else {
      S.texts.forEach(function (tx) {
        const el = document.createElement('div');
        el.className = 'tblock' + (S.selText === tx.id ? ' sel' : '');
        const st = clamp(tx.start, 0, T), en = clamp(tx.end, 0, T);
        el.style.left = tlX(st).toFixed(1) + 'px';
        el.style.width = Math.max(12, (en - st) * pps) + 'px';
        el.dataset.id = tx.id;
        el.textContent = tx.text || '자막';
        textLane.appendChild(el);
      });
    }

    const audioLane = $('#audioLane');
    audioLane.innerHTML = '';
    if (S.bgm) {
      const el = document.createElement('div');
      el.className = 'ablk';
      el.style.width = '100%';
      el.innerHTML = '<span>🎵 ' + esc(S.bgm.name) + '</span>';
      audioLane.appendChild(el);
    } else if (!S.sfx.length) {
      audioLane.innerHTML = '<div class="lane-hint">배경음악·효과음을 넣어 보세요</div>';
    }
    S.sfx.forEach(function (s) {
      const mk = document.createElement('div');
      mk.className = 'sfxmark';
      mk.style.left = tlX(s.at).toFixed(1) + 'px';
      mk.title = SFX_LABEL[s.type] + ' 효과음';
      mk.textContent = SFX_ICON[s.type] || '🔊';
      audioLane.appendChild(mk);
    });

    const sc = $('#tlScroll');
    if (sc) sc.scrollLeft = clamp(tlScrollLeft, 0, Math.max(0, sc.scrollWidth - sc.clientWidth));
    setPlayheadX();
    $('#tTotal').textContent = fmt(T);
    $('#tCur').textContent = fmt(time);
    const zl = $('#zoomLevel');
    if (zl) zl.textContent = zoomIdx === 0 ? '전체' : ZOOM_LEVELS[zoomIdx] + 'px/초';
    updateProjInfo();
  }

  function updateProjInfo() {
    const T = totalDur();
    const info = $('#projInfo');
    if (!info) return;
    const compact = window.innerWidth < 430;
    info.textContent = compact
      ? S.ratio + ' · ' + S.quality + 'p · ' + T.toFixed(1) + '초'
      : RATIO_LABEL[S.ratio] + ' · ' + S.quality + 'p · ' + T.toFixed(1) + '초';
  }

  /* ── 패널: 미디어 ────────────────────────────────────────── */
  function refreshMediaList() {
    const list = $('#mediaList');
    list.innerHTML = '';
    $('#mediaCount').textContent = S.clips.length + '개';
    if (!S.clips.length) {
      list.innerHTML = '<div class="hint">아직 올린 미디어가 없어요. 위 버튼으로 올리거나 <b>샘플로 체험</b>해 보세요.</div>';
    }
    S.clips.forEach(function (c, i) {
      const b = document.createElement('button');
      b.className = 'mitem' + (S.selClip === c.id ? ' act' : '');
      b.innerHTML =
        '<span class="mthumb" style="background-image:url(\'' + (c.thumb || '') + '\')">' + (c.thumb ? '' : (c.type === 'image' ? '🖼' : '🎞')) + '</span>' +
        '<span class="mname">' + (i + 1) + '. ' + esc(c.name) + '</span>' +
        '<span class="mmeta">' + clipDur(c).toFixed(1) + '초</span>';
      b.addEventListener('click', function () {
        selectClip(c.id, true);
      });
      list.appendChild(b);
    });

    const info = $('#bgmInfo');
    info.innerHTML = '';
    if (S.bgm) {
      const d = document.createElement('div');
      d.className = 'mitem';
      d.style.marginTop = '8px';
      d.innerHTML = '<span class="mthumb">🎵</span><span class="mname">' + esc(S.bgm.name) + '</span><span class="mmeta">배경음악</span>';
      info.appendChild(d);
    }
  }

  /* ── 패널: 클립 ──────────────────────────────────────────── */
  function refreshClipUI() {
    const c = selClip();
    $('#clipNone').hidden = !!c;
    $('#clipBody').hidden = !c;
    if (!c) return;

    const md = mediaCache.get(c.url);
    const srcDur = c.type === 'video' ? ((md && md.dur) || Math.max(c.outS, 1)) : 10;

    $('#clipName').textContent = c.name || '클립';
    $('#clipType').textContent = c.type === 'video' ? '영상' : '사진';
    $('#trimVal').textContent = c.inS.toFixed(1) + '초 ~ ' + c.outS.toFixed(1) + '초';

    const ts = $('#trimStart'), te = $('#trimEnd');
    ts.max = srcDur.toFixed(2); te.max = srcDur.toFixed(2);
    ts.value = c.inS; te.value = c.outS;
    $('#trimStartV').textContent = c.inS.toFixed(1) + '초';
    $('#trimEndV').textContent = c.outS.toFixed(1) + '초';

    $('#fitCover').classList.toggle('act', c.fit !== 'contain');
    $('#fitContain').classList.toggle('act', c.fit === 'contain');

    $('#zoom').value = c.zoom; $('#zoomV').textContent = c.zoom + '%'; $('#zoomVal').textContent = c.zoom + '%';
    $('#posX').value = c.x; $('#posXV').textContent = c.x;
    $('#posY').value = c.y; $('#posYV').textContent = c.y;
    $('#fade').value = c.fade; $('#fadeV').textContent = c.fade.toFixed(1) + '초';
    $('#fadeVal').textContent = c.fade.toFixed(1) + '초';

    const mid = Math.floor(S.clips.findIndex((k) => k.id === c.id));
    $('#btnLeft').style.opacity = mid <= 0 ? .45 : 1;
    $('#btnRight').style.opacity = mid >= S.clips.length - 1 ? .45 : 1;

    // 배경 · 돌리기 · 뒤집기
    $('#bgBlack').classList.toggle('act', !c.blurBg);
    $('#bgBlur').classList.toggle('act', !!c.blurBg);
    $('#btnFlip').classList.toggle('act', !!c.flipH);

    // 전환 효과
    const isLast = S.clips.length > 0 && S.clips[S.clips.length - 1].id === c.id;
    const tr = c.trans || { type: 'none', dur: 0.5 };
    $$('#transChips .chip').forEach(function (b) {
      b.classList.toggle('act', b.dataset.trans === tr.type);
      b.disabled = isLast;
      b.style.opacity = isLast ? .4 : 1;
    });
    $$('#transDurChips .chip').forEach(function (b) {
      b.classList.toggle('act', Math.abs(parseFloat(b.dataset.tdur) - (tr.dur || 0.5)) < 0.03);
      b.disabled = isLast || tr.type === 'none';
      b.style.opacity = (isLast || tr.type === 'none') ? .45 : 1;
    });
    $('#transDur').value = tr.dur || 0.5;
    $('#transDur').disabled = isLast || tr.type === 'none';
    $('#transDurV').textContent = (tr.dur || 0.5).toFixed(1) + '초';
    $('#transVal').textContent = isLast ? '마지막 클립' : (TRANS_LABEL[tr.type] || '없음');
    $('#transHint').innerHTML = isLast
      ? '마지막 클립 뒤에는 이어질 클립이 없어서 전환을 쓸 수 없어요.'
      : '클립과 클립이 바뀌는 순간에 효과가 들어가요. 타임라인의 <b>보라색 동그라미</b>를 눌러도 열려요.';
  }

  function selectClip(id, seekToStart) {
    const c = clipById(id);
    if (!c) return;
    S.selClip = id;
    if (S.selText && !seekToStart) { /* keep */ }
    showPane('clip');
    refreshClipUI();
    refreshMediaList();
    refreshAudioUI();
    refreshFilterUI();
    renderTimeline();
    if (seekToStart) {
      const ss = starts();
      const i = S.clips.findIndex((k) => k.id === id);
      stopPlayback();
      setTime(ss[i] + 0.001);
      draw(time);
    }
  }

  /* ── 패널: 자막 ──────────────────────────────────────────── */
  function refreshTextList() {
    const list = $('#textList');
    list.innerHTML = '';
    if (!S.texts.length) {
      list.innerHTML = '<div class="pane-empty" style="padding:14px 10px">아직 자막이 없어요.<br><b>＋ 자막 넣기</b>를 눌러 보세요.</div>';
    }
    S.texts
      .slice()
      .sort(function (a, b) { return a.start - b.start; })
      .forEach(function (tx) {
        const b = document.createElement('button');
        b.className = 'titem' + (S.selText === tx.id ? ' act' : '');
        b.innerHTML = '<span class="tt">' + tx.start.toFixed(1) + '초</span><span class="tx">' + esc(tx.text || '(빈 자막)') + '</span>';
        b.addEventListener('click', function () { selectText(tx.id); });
        list.appendChild(b);
      });
  }

  /* 자막 위치(가로·세로 %) 표시와 상/중/하 칩 상태를 맞춥니다 */
  function syncTextPosUI(tx) {
    tx = tx || selText();
    if (!tx) return;
    const p = textXY(tx);
    const xs = $('#txX'), ys = $('#txY');
    if (!xs || !ys) return;
    xs.value = Math.round(p.x);
    ys.value = Math.round(p.y);
    $('#txXV').textContent = (Math.round(p.x * 10) / 10) + '%';
    $('#txYV').textContent = (Math.round(p.y * 10) / 10) + '%';
    const line = $('#txPosLine');
    if (line) {
      const v = line.querySelector('span');
      if (v) v.textContent = '가로 ' + (Math.round(p.x * 10) / 10) + '% · 세로 ' + (Math.round(p.y * 10) / 10) + '%';
    }
    $$('#txPos .chip').forEach(function (b) {
      const py = POS_Y[b.dataset.pos];
      b.classList.toggle('act', Math.abs(p.x - 50) < 0.6 && Math.abs(p.y - py) < 0.6);
    });
  }

  function refreshTextForm(fill) {
    const tx = selText();
    $('#textForm').hidden = !tx;
    $('#textHint').hidden = !!tx;
    const paneEl = $('.pane[data-pane="text"]');
    if (paneEl) paneEl.classList.toggle('has-sel', !!tx);
    if (!tx) return;
    const T = Math.max(totalDur(), 1);
    const st = $('#txStart'), en = $('#txEnd');
    st.max = T.toFixed(1); en.max = T.toFixed(1);
    st.value = tx.start; en.value = tx.end;
    $('#txStartV').textContent = tx.start.toFixed(1) + '초';
    $('#txEndV').textContent = tx.end.toFixed(1) + '초';
    $('#txTimeVal').textContent = tx.start.toFixed(1) + '초 ~ ' + tx.end.toFixed(1) + '초';
    $('#txSize').value = tx.size;
    $('#txSizeVal').textContent = tx.size;
    if (fill) $('#txContent').value = tx.text || '';
    $('#txBox').checked = !!tx.box;
    $('#txBoxOp').value = tx.boxOpacity;
    $('#txBoxOpV').textContent = tx.boxOpacity + '%';
    $('#txBold').checked = !!tx.bold;
    $('#txStroke').checked = !!tx.stroke;
    $('#txStrokeW').value = tx.strokeW || 6;
    $('#txStrokeWV').textContent = tx.strokeW || 6;
    $('#txStrokeColor').value = /^#[0-9a-f]{6}$/i.test(tx.strokeColor || '') ? tx.strokeColor : '#000000';
    $('#txShadow').checked = tx.shadow !== false;
    $$('#txAnim .chip').forEach(function (b) { b.classList.toggle('act', (tx.anim || 'none') === b.dataset.anim); });
    $$('#txBoxColors .sw').forEach(function (b) {
      b.classList.toggle('act', String(tx.boxColor || '#000000').toLowerCase() === b.dataset.bcolor);
    });
    $('#txColorPick').value = /^#[0-9a-f]{6}$/i.test(tx.color) ? tx.color : '#ffffff';
    $$('#txColors .sw').forEach(function (sw) { sw.classList.toggle('act', sw.dataset.color.toLowerCase() === String(tx.color).toLowerCase()); });
    syncTextPosUI(tx);
    /* 글씨체·디자인 칩 상태 */
    const fInfo = fontOf(tx);
    const fName = $('#fontVal');
    if (fName) fName.textContent = fInfo.name;
    $$('#fontChips .fchip').forEach(function (b) {
      b.classList.toggle('act', b.dataset.font === (TEXT_FONTS[tx.font] ? tx.font : 'gothic'));
    });
    const sInfo = tx.style && TEXT_STYLES[tx.style];
    const sName = $('#styleVal');
    if (sName) sName.textContent = sInfo ? sInfo.label : '직접 꾸밈';
    $$('#styleChips .schip').forEach(function (b) { b.classList.toggle('act', b.dataset.style === tx.style); });
    if (fill) {
      flashChip($('#fontChips'), $('#fontChips .fchip.act'));
      flashChip($('#styleChips'), $('#styleChips .schip.act'));
    }
  }

  function selectText(id) {
    const tx = textById(id);
    if (!tx) return;
    S.selText = id;
    showPane('text');
    refreshTextList();
    refreshTextForm(true);
    renderTimeline();
    stopPlayback();
    setTime(clamp(tx.start + 0.02, 0, Math.max(totalDur(), 0)));
    draw(time);
    const ta = $('#txContent');
    try { ta.focus({ preventScroll: true }); } catch (e) {}
  }

  /* 미리보기에서 자막을 톡 눌렀을 때: 키보드 안 띄우고 편집 패널만 엽니다 */
  function editText(id) {
    const tx = textById(id);
    if (!tx) return;
    S.selText = id;
    showPane('text');
    refreshTextList();
    refreshTextForm(true);
    renderTimeline();
    if (time < tx.start - 0.001 || time > tx.end + 0.001) {
      stopPlayback();
      setTime(clamp(tx.start + 0.02, 0, Math.max(totalDur(), 0)));
    }
    draw(time);
  }

  /* 자막 디자인 19종 — 미리보기·저장 영상 모두 paintText 하나로 그립니다 */
  const TEXT_STYLES = {
    basic: {
      label: '기본 흰색',
      fields: { size: 44, color: '#ffffff', bold: true, box: false, boxOpacity: 0, boxColor: '#000000', stroke: false, strokeW: 6, strokeColor: '#000000', shadow: true, anim: 'fade', pos: 'bottom' }
    },
    youtube: {
      label: '유튜브 노랑',
      fields: { size: 50, color: '#ffe600', bold: true, box: false, boxOpacity: 0, boxColor: '#000000', stroke: true, strokeW: 8, strokeColor: '#000000', shadow: false, anim: 'pop', pos: 'bottom' }
    },
    variety: {
      label: '예능 노랑',
      fields: { size: 52, color: '#ffec00', bold: true, box: false, boxOpacity: 0, boxColor: '#000000', stroke: true, strokeW: 14, strokeColor: '#000000', shadow: false, anim: 'pop', pos: 'bottom' }
    },
    outline: {
      label: '흰색 외곽선',
      fields: { size: 46, color: '#ffffff', bold: true, box: false, boxOpacity: 0, boxColor: '#000000', stroke: true, strokeW: 9, strokeColor: '#000000', shadow: false, anim: 'fade', pos: 'bottom' }
    },
    box: {
      label: '검정 박스',
      fields: { size: 42, color: '#ffffff', bold: true, box: true, boxOpacity: 70, boxColor: '#000000', stroke: false, shadow: false, anim: 'none', pos: 'bottom' }
    },
    darkcard: {
      label: '다크 카드',
      fields: { size: 44, color: '#ffffff', bold: true, box: true, boxOpacity: 62, boxColor: '#0a1220', boxRound: 1, border: { color: 'rgba(255,255,255,.22)', w: 2 }, stroke: false, shadow: false, anim: 'fade', pos: 'bottom' }
    },
    glass: {
      label: '유리 카드',
      fields: { size: 44, color: '#ffffff', bold: true, box: true, boxOpacity: 24, boxColor: '#ffffff', boxRound: 1.3, border: { color: 'rgba(255,255,255,.62)', w: 2.5 }, stroke: false, shadow: true, anim: 'fade', pos: 'bottom' }
    },
    pastel: {
      label: '파스텔',
      fields: { size: 40, color: '#3b2b5a', bold: true, box: true, boxOpacity: 92, boxColor: '#ffd9e8', boxRound: 1, stroke: false, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    mint: {
      label: '민트 배지',
      fields: { size: 40, color: '#04463a', bold: true, box: true, boxOpacity: 96, boxColor: '#8ef5d6', boxRound: 0.5, stroke: false, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    coral: {
      label: '코랄 배지',
      fields: { size: 40, color: '#ffffff', bold: true, box: true, boxOpacity: 96, boxColor: '#ff6f61', boxRound: 0.5, stroke: false, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    neon: {
      label: '네온 글로우',
      fields: { size: 50, color: '#f2ffff', bold: true, box: false, stroke: false, glow: { color: 'rgba(0,232,255,.95)', blur: 30 }, glow2: { color: 'rgba(255,60,175,.9)', blur: 16 }, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    marker: {
      label: '형광펜',
      fields: { size: 46, color: '#141414', bold: true, box: false, stroke: false, highlight: { color: '#ffe94a', alpha: 0.95 }, shadow: false, anim: 'fade', pos: 'bottom' }
    },
    rededge: {
      label: '빨강 테두리',
      fields: { size: 54, color: '#ffffff', bold: true, box: false, stroke: true, strokeW: 16, strokeColor: '#ff2d55', stroke2: { color: '#ffffff', w: 2 }, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    purpleedge: {
      label: '보라 테두리',
      fields: { size: 54, color: '#ffffff', bold: true, box: false, stroke: true, strokeW: 16, strokeColor: '#8b5cf6', shadow: false, anim: 'pop', pos: 'bottom' }
    },
    rainbow: {
      label: '무지개 테두리',
      fields: { size: 50, color: '#ffffff', bold: true, box: false, stroke: true, strokeW: 14, strokeGrad: ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#af52de'], shadow: false, anim: 'pop', pos: 'bottom' }
    },
    gold: {
      label: '금빛',
      fields: { size: 54, color: '#ffffff', bold: true, grad: ['#fff7cc', '#ffd24a', '#e08c00'], stroke: true, strokeW: 8, strokeColor: '#3d2200', shadow: false, anim: 'pop', pos: 'bottom' }
    },
    bubble: {
      label: '말풍선',
      fields: { size: 40, color: '#3b2b5a', bold: true, box: true, boxOpacity: 97, boxColor: '#ffffff', boxRound: 1.6, tail: true, stroke: false, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    depth: {
      label: '입체 그림자',
      fields: { size: 54, color: '#ffffff', bold: true, box: false, depth: { color: '#ff4d8d', dx: 0.06, dy: 0.075 }, stroke: false, shadow: false, anim: 'pop', pos: 'bottom' }
    },
    title: {
      label: '큰 제목',
      fields: { size: 72, color: '#ffffff', bold: true, box: false, stroke: false, shadow: true, anim: 'pop', pos: 'mid' }
    }
  };
  const STYLE_KEYS = ['basic', 'youtube', 'variety', 'outline', 'box', 'darkcard', 'glass',
    'pastel', 'mint', 'coral', 'neon', 'marker', 'rededge', 'purpleedge', 'rainbow', 'gold',
    'bubble', 'depth', 'title'];

  /* 디자인을 바꿀 때 지워야 하는 꾸밈 필드 (이전 디자인의 효과가 남지 않도록) */
  const PRESET_CLEAR = ['glow', 'glow2', 'highlight', 'grad', 'depth', 'border', 'tail', 'strokeGrad',
    'stroke2', 'boxRound', 'boxPad', 'box', 'boxOpacity', 'boxColor', 'stroke', 'strokeW',
    'strokeColor', 'shadow', 'color', 'size', 'bold', 'anim'];

  function applyTextStyle(tx, key) {
    const st = TEXT_STYLES[key];
    if (!st) return;
    PRESET_CLEAR.forEach(function (k) { delete tx[k]; });
    Object.assign(tx, st.fields);
    tx.style = key;
    const pos = st.fields.pos || 'bottom';
    tx.pos = pos;
    const c = clampTextPos(tx, 50, POS_Y[pos]);
    tx.x = c.x; tx.y = c.y;
  }

  /* 글씨체·디자인 칩 한 줄 만들기 (모바일에서는 두 줄 가로 스크롤) */
  function buildPickChips() {
    const fh = $('#fontChips');
    if (fh && !fh.childElementCount) {
      fh.innerHTML = FONT_KEYS.map(function (k) {
        const f = TEXT_FONTS[k];
        return '<button type="button" class="fchip" data-font="' + k + '" aria-label="' + f.name + ' 글씨체">' +
          '<b style="font-family:\'' + f.fam + '\',sans-serif">가나다</b><span>' + f.name + '</span></button>';
      }).join('');
    }
    const sh = $('#styleChips');
    if (sh && !sh.childElementCount) {
      sh.innerHTML = STYLE_KEYS.map(function (k) {
        return '<button type="button" class="schip" data-style="' + k + '" aria-label="' + TEXT_STYLES[k].label + ' 디자인">' +
          '<canvas width="168" height="56"></canvas><span>' + TEXT_STYLES[k].label + '</span></button>';
      }).join('');
    }
    paintStyleChips();
  }

  /* 칩 미리보기도 실제 그리기 함수(paintText)로 그려서 본 화면과 똑같이 보이게 합니다 */
  function previewLayout(tx, W, H, fs) {
    const base = fs / 44;
    mctx.font = fontCss(fs, tx);
    const text = tx.text || '';
    const w = Math.max(fs * 0.7, mctx.measureText(text).width);
    const lh = fs * 1.3;
    const padMul = tx.box ? (tx.boxPad || 1) : 1;
    return {
      base: base, fs: fs, lh: lh, blockH: lh, cx: W / 2, cy: H / 2, top: H / 2 - lh / 2,
      lines: [text], widths: [w], maxw: w,
      padX: Math.max(6, fs * 0.34) * padMul, padY: fs * 0.34 * padMul
    };
  }

  function paintStyleChips() {
    const host = $('#styleChips');
    if (!host) return;
    $$('#styleChips .schip').forEach(function (b) {
      const cv = b.querySelector('canvas');
      if (!cv) return;
      const g = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      const bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#465072');
      bg.addColorStop(1, '#242c3d');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      const st = TEXT_STYLES[b.dataset.style];
      if (!st) return;
      const tx = Object.assign({ font: 'gothic', bold: true, anim: 'none' }, st.fields);
      tx.text = '가나';
      paintText(g, tx, previewLayout(tx, W, H, 30), W, H);
    });
  }

  function flashChip(row, chip) {
    if (!row || !chip) return;
    const left = chip.offsetLeft, right = left + chip.offsetWidth;
    if (left < row.scrollLeft) row.scrollLeft = Math.max(0, left - 8);
    else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth + 8;
  }

  function addTextAt(t) {
    const T = totalDur();
    if (T <= 0) { toast('먼저 영상이나 사진을 올려 주세요'); showPane('media'); return null; }
    pushUndo();
    const start = clamp(t, 0, Math.max(0, T - 0.5));
    const end = clamp(start + 3, start + 0.5, T);
    const tx = {
      id: uid++, text: '자막을 입력하세요', start: start, end: end,
      size: 44, color: '#ffffff', box: false, boxOpacity: 60, boxColor: '#000000', pos: 'bottom', bold: true,
      x: 50, y: POS_Y.bottom,
      stroke: false, strokeColor: '#000000', strokeW: 6, shadow: true, anim: 'fade',
      font: 'gothic', style: 'basic'
    };
    S.texts.push(tx);
    S.selText = tx.id;
    showPane('text');
    refreshTextList();
    refreshTextForm(true);
    renderTimeline();
    draw(time);
    const ta = $('#txContent');
    try { ta.focus({ preventScroll: true }); ta.select(); } catch (e) {}
    return tx;
  }

  /* ── 패널: 소리 ──────────────────────────────────────────── */
  function refreshAudioUI() {
    const c = selClip();
    const label = c ? c.name : '클립을 고르세요';
    $('#audioClipName').textContent = label;
    const on = !!c;
    ['speed', 'vol', 'muteChk'].forEach(function (id) { $('#' + id).disabled = !on; });
    $$('#speedChips .chip').forEach(function (b) { b.disabled = !on; b.style.opacity = on ? 1 : .45; });
    if (c) {
      $('#speed').value = c.speed;
      $('#speedV').textContent = c.speed.toFixed(2) + '배';
      $('#speedVal').textContent = c.speed.toFixed(2) + '배';
      $('#vol').value = c.volume; $('#volV').textContent = c.volume + '%';
      $('#muteChk').checked = !!c.muted;
      $$('#speedChips .chip').forEach(function (b) { b.classList.toggle('act', Math.abs(parseFloat(b.dataset.speed) - c.speed) < 0.001); });
    }
    $('#bgmName').textContent = S.bgm ? S.bgm.name : '없음';
    $('#bgmVol').value = S.bgm ? S.bgm.volume : 40;
    $('#bgmVolV').textContent = (S.bgm ? S.bgm.volume : 40) + '%';
    $('#bgmVol').disabled = !S.bgm;
    $('#btnBgmRemove').style.opacity = S.bgm ? 1 : .45;

    const list = $('#sfxList');
    if (list) {
      $('#sfxCount').textContent = S.sfx.length + '개';
      list.innerHTML = '';
      S.sfx.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (s) {
        const row = document.createElement('div');
        row.className = 'titem';
        row.innerHTML = '<span class="tt">' + s.at.toFixed(1) + '초</span><span class="tx">' +
          (SFX_ICON[s.type] || '🔊') + ' ' + (SFX_LABEL[s.type] || '효과음') + '</span>';
        const del = document.createElement('button');
        del.textContent = '✕';
        del.style.cssText = 'width:34px;height:34px;flex:0 0 auto;border-radius:9px;background:rgba(255,93,108,.14);color:#ffa3ac;font-weight:900;';
        del.addEventListener('click', function (e) {
          e.stopPropagation();
          pushUndo();
          S.sfx = S.sfx.filter(function (k) { return k.id !== s.id; });
          refreshAudioUI(); renderTimeline();
        });
        row.appendChild(del);
        list.appendChild(row);
      });
    }
  }

  /* ── 패널: 필터 ──────────────────────────────────────────── */
  function refreshFilterUI() {
    const c = selClip();
    $('#filterClipName').textContent = c ? c.name : '클립을 고르세요';
    const on = !!c;
    ['bright', 'contrast', 'saturate'].forEach(function (id) { $('#' + id).disabled = !on; });
    $$('#presetChips .chip').forEach(function (b) { b.disabled = !on; b.style.opacity = on ? 1 : .45; });
    if (!c) return;
    $('#bright').value = c.brightness; $('#brightV').textContent = c.brightness + '%';
    $('#contrast').value = c.contrast; $('#contrastV').textContent = c.contrast + '%';
    $('#saturate').value = c.saturate; $('#saturateV').textContent = c.saturate + '%';
    $$('#presetChips .chip').forEach(function (b) { b.classList.toggle('act', b.dataset.preset === c.preset); });
  }

  /* ── 패널: 요소(스티커·가리기) ──────────────────────── */
  function setFxSub(sub) {
    $$('#fxSeg .seg-btn').forEach(function (b) { b.classList.toggle('act', b.dataset.fx === sub); });
    $('#fxSticker').hidden = sub !== 'sticker';
    $('#fxBox').hidden = sub !== 'box';
  }

  function refreshFxUI() {
    const sl = $('#stickerList');
    if (sl) {
      $('#stickerCount').textContent = S.stickers.length + '개';
      sl.innerHTML = '';
      S.stickers.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (s) {
        const b = document.createElement('button');
        b.className = 'titem' + (S.selSticker === s.id ? ' act' : '');
        b.innerHTML = '<span class="tt">' + s.start.toFixed(1) + '초</span><span class="tx">' + esc(s.emoji) + ' 스티커</span>';
        b.addEventListener('click', function () { selectSticker(s.id); });
        sl.appendChild(b);
      });
      const st = stickerById(S.selSticker);
      $('#stickerBody').hidden = !st;
      $('#stickerHint').hidden = !!st;
      if (st) {
        $('#stX').value = Math.round(st.x * 100); $('#stXV').textContent = Math.round(st.x * 100);
        $('#stY').value = Math.round(st.y * 100); $('#stYV').textContent = Math.round(st.y * 100);
        $('#stSize').value = st.size; $('#stSizeV').textContent = st.size;
        $('#stickerTime').textContent = st.start.toFixed(1) + ' ~ ' + st.end.toFixed(1) + '초';
      }
    }

    const bl = $('#boxList');
    if (bl) {
      $('#boxCount').textContent = S.boxes.length + '개';
      bl.innerHTML = '';
      S.boxes.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (bx) {
        const b = document.createElement('button');
        b.className = 'titem' + (S.selBox === bx.id ? ' act' : '');
        b.innerHTML = '<span class="tt">' + bx.start.toFixed(1) + '초</span><span class="tx">' +
          (bx.mode === 'mosaic' ? '▦ 모자이크' : '💧 블러') + '</span>';
        b.addEventListener('click', function () { selectBox(bx.id); });
        bl.appendChild(b);
      });
      const bx = boxById(S.selBox);
      $('#boxBody').hidden = !bx;
      $('#boxHint').hidden = !!bx;
      if (bx) {
        $('#bxX').value = Math.round(bx.x * 100); $('#bxXV').textContent = Math.round(bx.x * 100);
        $('#bxY').value = Math.round(bx.y * 100); $('#bxYV').textContent = Math.round(bx.y * 100);
        $('#bxW').value = Math.round(bx.w * 100); $('#bxWV').textContent = Math.round(bx.w * 100) + '%';
        $('#bxH').value = Math.round(bx.h * 100); $('#bxHV').textContent = Math.round(bx.h * 100) + '%';
        $('#bxS').value = bx.strength; $('#bxSV').textContent = bx.strength;
        $('#boxTime').textContent = bx.start.toFixed(1) + ' ~ ' + bx.end.toFixed(1) + '초';
      }
    }
  }

  function selectSticker(id) {
    const s = stickerById(id);
    if (!s) return;
    S.selSticker = id;
    S.selBox = null;
    showPane('fx');
    setFxSub('sticker');
    refreshFxUI();
    stopPlayback();
    setTime(clamp(s.start + 0.02, 0, Math.max(totalDur(), 0)));
    draw(time);
  }

  function selectBox(id) {
    const b = boxById(id);
    if (!b) return;
    S.selBox = id;
    S.selSticker = null;
    showPane('fx');
    setFxSub('box');
    refreshFxUI();
    stopPlayback();
    setTime(clamp(b.start + 0.02, 0, Math.max(totalDur(), 0)));
    draw(time);
  }

  function hitTest(nx, ny) {
    const { W, H } = dims();
    // 자막이 가장 위에 그려지므로 먼저 확인합니다 (손가락 여유 10px)
    const slack = Math.max(10, W * 0.02);
    for (let i = S.texts.length - 1; i >= 0; i--) {
      const tx = S.texts[i];
      if (!tx.text) continue;
      if (time < tx.start - 0.001 || time > tx.end + 0.001) continue;
      const L = textLayout(tx, W, H);
      const padX = tx.box ? L.padX : 0, padY = tx.box ? L.padY : 0;
      const halfW = L.maxw / 2 + padX + slack;
      const halfH = L.blockH / 2 + padY + slack;
      if (Math.abs(nx * W - L.cx) <= halfW && Math.abs(ny * H - L.cy) <= halfH) return { kind: 'text', id: tx.id };
    }
    for (let i = S.boxes.length - 1; i >= 0; i--) {
      const b = S.boxes[i];
      if (time < b.start - 0.001 || time > b.end + 0.001) continue;
      if (nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.h) return { kind: 'box', id: b.id };
    }
    const base = Math.min(W, H) / 720;
    for (let i = S.stickers.length - 1; i >= 0; i--) {
      const s = S.stickers[i];
      if (time < s.start - 0.001 || time > s.end + 0.001) continue;
      const half = (s.size * base / 2) / Math.min(W, H);
      if (Math.abs(nx - s.x) <= half * 1.1 && Math.abs(ny - s.y) <= half * 1.1) return { kind: 'sticker', id: s.id };
    }
    return null;
  }

  function addSticker(emoji) {
    const T = totalDur();
    if (T <= 0) { toast('먼저 영상이나 사진을 올려 주세요'); showPane('media'); return; }
    pushUndo();
    const start = clamp(time, 0, Math.max(0, T - 0.3));
    const end = clamp(start + 3, start + 0.5, T);
    const s = { id: uid++, emoji: emoji, x: 0.5, y: 0.5, size: 120, start: start, end: end };
    S.stickers.push(s);
    S.selSticker = s.id;
    S.selBox = null;
    showPane('fx');
    setFxSub('sticker');
    refreshFxUI();
    renderTimeline(); draw(time);
    toast(emoji + ' 스티커를 넣었어요. 미리보기에서 끌어서 옮겨 보세요');
  }

  function addBox(mode) {
    const T = totalDur();
    if (T <= 0) { toast('먼저 영상이나 사진을 올려 주세요'); showPane('media'); return; }
    pushUndo();
    const start = clamp(time, 0, Math.max(0, T - 0.3));
    const end = clamp(start + 5, start + 0.5, T);
    const b = {
      id: uid++, mode: mode, x: 0.35, y: 0.35, w: 0.3, h: 0.3,
      strength: mode === 'mosaic' ? 14 : 20, start: start, end: end
    };
    S.boxes.push(b);
    S.selBox = b.id;
    S.selSticker = null;
    showPane('fx');
    setFxSub('box');
    refreshFxUI();
    renderTimeline(); draw(time);
    toast(mode === 'mosaic' ? '모자이크 박스를 넣었어요. 미리보기에서 끌어서 옮겨요' : '블러 박스를 넣었어요. 미리보기에서 끌어서 옮겨요');
  }

  /* ── 전체 새로고침 ───────────────────────────────────────── */
  function refreshAll() {
    if (time > totalDur()) time = totalDur();
    $('#emptyState').hidden = S.clips.length > 0;
    applyCanvasSize();
    fitCanvas();
    renderTimeline();
    refreshMediaList();
    refreshClipUI();
    refreshTextList();
    refreshTextForm(true);
    refreshAudioUI();
    refreshFilterUI();
    refreshFxUI();
    updateUndoBtn();
    updatePlayBtn();
  }

  function updateEmpty() {
    $('#emptyState').hidden = S.clips.length > 0;
  }

  /* ── 실행 취소 ───────────────────────────────────────────── */
  function snapshot() {
    return JSON.stringify({
      ratio: S.ratio, quality: S.quality,
      clips: S.clips, texts: S.texts, boxes: S.boxes, stickers: S.stickers, sfx: S.sfx,
      bgm: S.bgm ? { url: S.bgm.url, name: S.bgm.name, volume: S.bgm.volume } : null,
      selClip: S.selClip, selText: S.selText, selBox: S.selBox, selSticker: S.selSticker
    });
  }

  function pushUndo() {
    try {
      undos.push(snapshot());
      if (undos.length > 60) undos.shift();
    } catch (e) {}
    updateUndoBtn();
  }

  function updateUndoBtn() {
    const b = $('#btnUndo');
    b.disabled = undos.length === 0;
    b.style.opacity = undos.length === 0 ? .45 : 1;
    const compact = window.innerWidth < 430;
    const base = compact ? '취소' : '실행 취소';
    b.querySelector('.undo-txt').textContent = undos.length ? base + '(' + undos.length + ')' : base;
  }

  function undo() {
    const raw = undos.pop();
    if (!raw) return;
    stopPlayback();
    let o;
    try { o = JSON.parse(raw); } catch (e) { return; }
    S.ratio = o.ratio; S.quality = o.quality;
    S.clips = o.clips || [];
    S.texts = o.texts || [];
    S.boxes = o.boxes || [];
    S.stickers = o.stickers || [];
    S.sfx = o.sfx || [];
    S.selClip = o.selClip; S.selText = o.selText;
    S.selBox = o.selBox == null ? null : o.selBox;
    S.selSticker = o.selSticker == null ? null : o.selSticker;
    setBgm(o.bgm);
    $$('#ratioChips .chip').forEach(function (b) { b.classList.toggle('act', b.dataset.ratio === S.ratio); });
    $$('#qualityChips .chip').forEach(function (b) { b.classList.toggle('act', +b.dataset.q === S.quality); });
    refreshAll();
    draw(time);
    updateUndoBtn();
    toast('되돌렸어요');
  }

  /* ── 토스트·모달 ─────────────────────────────────────────── */
  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2300);
  }

  function openModal(html) {
    $('#modalHost').innerHTML = '<div class="modal" id="modal">' + html + '</div>';
    const m = $('#modal');
    m.addEventListener('click', function (e) { if (e.target === m) closeModal(); });
    return m;
  }
  function closeModal() { $('#modalHost').innerHTML = ''; }

  /* ── 저장(내보내기) ──────────────────────────────────────── */
  let exporting = false;
  let activeRec = null;
  let chunks = [];
  let exportPick = null;
  let recDone = null;
  let forceWebm = false;

  function pickMime() {
    if (!window.MediaRecorder) return null;
    const list = [
      ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'],
      ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'mp4'],
      ['video/mp4;codecs=h264,aac', 'mp4'],
      ['video/mp4', 'mp4'],
      ['video/webm;codecs=vp9,opus', 'webm'],
      ['video/webm;codecs=vp8,opus', 'webm'],
      ['video/webm', 'webm']
    ].filter(function (item) { return !forceWebm || item[1] !== 'mp4'; });
    for (const item of list) {
      try { if (MediaRecorder.isTypeSupported(item[0])) return { mime: item[0], ext: item[1] }; } catch (e) {}
    }
    return null;
  }

  /* 저장된 파일이 실제로 어떤 코덱인지 확인합니다.
     브라우저가 MP4를 지원한다고 해도 H.264가 없으면 VP9로 담길 수 있어서,
     아이폰에서 열리는지 여부를 정확히 안내하기 위해 씁니다. */
  async function sniffCodecs(blob) {
    const fallback = { container: 'webm', video: 'other', audio: 'other' };
    try {
      const buf = await blob.slice(0, Math.min(blob.size, 262144)).arrayBuffer();
      const bytes = new Uint8Array(buf);
      const s = new TextDecoder('latin1').decode(bytes);
      const container = (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) ? 'mp4' : 'webm';
      let video = 'other', audio = 'other';
      if (container === 'mp4') {
        const at = s.indexOf('stsd');
        const region = at >= 0 ? s.slice(at, at + 4000) : s.slice(0, 8000);
        video = /avc1|avc3|hvc1|hev1/.test(region) ? 'h264' : /vp09|vp08/.test(region) ? 'vp9' : /av01/.test(region) ? 'av1' : 'other';
        audio = /mp4a/.test(region) ? 'aac' : /Opus|opus/.test(region) ? 'opus' : 'none';
      } else {
        video = /V_VP9/.test(s) ? 'vp9' : /V_VP8/.test(s) ? 'vp8' : /V_AV1/.test(s) ? 'av1' : 'other';
        audio = /A_OPUS/.test(s) ? 'opus' : /A_VORBIS/.test(s) ? 'vorbis' : 'none';
      }
      return { container: container, video: video, audio: audio };
    } catch (e) { return fallback; }
  }

  function setProgress(p) {
    const pct = Math.round(clamp(p, 0, 1) * 100);
    $('#pctNum').textContent = pct + '%';
    $('#pbarFill').style.width = pct + '%';
  }

  function restorePreviewAudio() {
    if (previewGain) previewGain.gain.value = 1;
  }

  function releaseExportDest() {
    if (exportDest && master) { try { master.disconnect(exportDest); } catch (e) {} }
    exportDest = null;
  }

  function openExportSheet() {
    const T = totalDur();
    if (T <= 0) { toast('먼저 영상이나 사진을 올려 주세요'); showPane('media'); return; }
    const pick = pickMime();
    const { W, H } = dims();
    const fmtLine = pick
      ? (pick.ext === 'mp4'
        ? '<b>MP4</b> 파일로 저장돼요. 저장이 끝나면 아이폰에서도 열리는 파일인지 알려 드릴게요.'
        : '<b>WebM</b> 파일로 저장돼요. 이 브라우저는 MP4 녹화를 지원하지 않아요. 유튜브·카카오톡 업로드는 그대로 됩니다.')
      : '이 브라우저에서는 영상 저장(녹화)을 지원하지 않아요. 크롬 최신 버전에서 열어 주세요.';

    const m = openModal(
      '<div class="modal-card">' +
      '<h3>영상 저장</h3>' +
      '<p class="sheet-sub">' + RATIO_LABEL[S.ratio] + ' · ' + W + '×' + H + ' · ' + fmt(T) + ' · 클립 ' + S.clips.length + '개</p>' +
      '<ul class="tips">' +
      '<li>' + fmtLine + '</li>' +
      '<li>저장하는 동안 <b>화면을 끄거나 다른 앱으로 나가지 마세요.</b></li>' +
      '<li>휴대폰은 <b>1~3분 · 720p</b>가 안전해요. 길면 메모리가 부족해 멈출 수 있어요.</li>' +
      '<li>걸리는 시간은 영상 길이와 비슷해요 (약 ' + fmt(T) + ').</li>' +
      '</ul>' +
      '<div class="sheet-btns">' +
      '<button class="btn-ghost" id="mCancel">취소</button>' +
      '<button class="btn-primary" id="mGo"' + (pick ? '' : ' disabled style="opacity:.5"') + '>저장 시작</button>' +
      '</div></div>'
    );
    $('#mCancel').addEventListener('click', closeModal);
    const go = $('#mGo');
    if (pick) go.addEventListener('click', function () { closeModal(); startExport(); });
  }

  async function startExport() {
    const pick = pickMime();
    if (!pick) { toast('이 브라우저에서는 영상 저장을 지원하지 않아요'); return; }
    exportPick = pick;
    /* 저장 영상에도 미리보기와 똑같은 글씨체가 나오도록, 쓰인 폰트를 모두 불러온 뒤 녹화를 시작합니다 */
    try {
      await Promise.all(S.texts.map(function (tx) { return ensureFont(tx.font); }));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
    } catch (e) {}
    S.selBox = null;
    S.selSticker = null;
    stopPlayback();
    ensureAudio();
    if (previewGain) previewGain.gain.value = 0;
    time = 0;
    setTime(0);
    await prepareFrame(0);
    applyCanvasSize();

    let stream;
    try { stream = canvas.captureStream(30); } catch (e) { toast('화면을 녹화할 수 없어요: ' + e.message); restorePreviewAudio(); return; }
    let audioTrack = null;
    if (ac) {
      try {
        exportDest = ac.createMediaStreamDestination();
        master.connect(exportDest);
        audioTrack = exportDest.stream.getAudioTracks()[0] || null;
      } catch (e) { audioTrack = null; }
    }
    const tracks = stream.getVideoTracks().slice();
    if (audioTrack) tracks.push(audioTrack);
    const mixed = new MediaStream(tracks);

    chunks = [];
    try {
      activeRec = new MediaRecorder(mixed, {
        mimeType: pick.mime,
        videoBitsPerSecond: S.quality === 1080 ? 9000000 : 5000000,
        audioBitsPerSecond: 128000
      });
    } catch (e) {
      try { activeRec = new MediaRecorder(mixed, { mimeType: pick.mime }); }
      catch (e2) { toast('녹화를 시작할 수 없어요: ' + e2.message); restorePreviewAudio(); return; }
    }
    activeRec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    activeRec.onerror = function () { toast('저장 중 문제가 생겼어요'); };
    recDone = new Promise(function (res) { activeRec.onstop = res; });

    exporting = true;
    $('#progress').hidden = false;
    setProgress(0);
    activeRec.start();
    await new Promise(function (r) { setTimeout(r, 220); });
    if (!startPlayback(0)) { cancelExport(); return; }
  }

  async function finishExport() {
    const rec = activeRec;
    if (!rec) return;
    setProgress(1);
    await new Promise(function (r) { setTimeout(r, 650); });
    try { rec.stop(); } catch (e) {}
    try { await recDone; } catch (e) {}
    const mime = rec.mimeType || (exportPick && exportPick.mime) || 'video/webm';
    let blob = new Blob(chunks, { type: mime });
    activeRec = null;
    exporting = false;
    $('#progress').hidden = true;
    restorePreviewAudio();
    releaseExportDest();
    time = 0;
    setTime(0);

    if (!blob.size) { toast('저장된 내용이 없어요. 다시 시도해 주세요.'); return; }

    const info = await sniffCodecs(blob);

    // MP4를 "지원한다"고 하지만 H.264 없이 VP9로 담는 브라우저가 있습니다.
    // 그런 파일은 아이폰·일부 앱에서 안 열리므로, WebM으로 한 번 더 저장해 쓸 수 있는 파일을 건넵니다.
    if (info.container === 'mp4' && info.video !== 'h264' && !forceWebm) {
      forceWebm = true;
      toast('이 브라우저에서는 MP4가 제대로 만들어지지 않아 WebM으로 다시 저장할게요');
      setTimeout(function () { startExport(); }, 800);
      return;
    }

    const ext = info.container === 'mp4' ? 'mp4' : 'webm';
    const iphoneOk = info.container === 'mp4' && info.video === 'h264';

    const d = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    const name = '우리영상_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + '.' + ext;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 120000);

    const mb = (blob.size / 1048576).toFixed(1);
    const note = iphoneOk
      ? 'MP4(H.264) 파일이에요. 아이폰 사진 앱·카카오톡·유튜브에 바로 쓸 수 있어요.'
      : 'WebM 파일이에요. 유튜브·네이버 블로그·카카오톡 파일 전송에는 그대로 쓸 수 있어요. (인스타그램·아이폰 사진 앱은 MP4가 필요해요.)';
    openModal(
      '<div class="modal-card">' +
      '<h3>✅ 저장 완료!</h3>' +
      '<p class="sheet-sub">' + esc(name) + ' · ' + mb + 'MB · ' + fmt(totalDur()) + '</p>' +
      '<ul class="tips">' +
      '<li>' + note + '</li>' +
      '<li>내려받기 폴더에서 파일을 확인해 보세요. (아이폰은 파일 앱 → 다운로드)</li>' +
      '<li>새 화면으로 영상이 열리면 <b>길게 눌러 "사진에 저장"</b>을 골라 주세요.</li>' +
      '</ul>' +
      '<div class="sheet-btns">' +
      '<button class="btn-ghost" id="mClose">계속 편집</button>' +
      '<button class="btn-primary" id="mAgain">한 번 더 저장</button>' +
      '</div></div>'
    );
    $('#mClose').addEventListener('click', closeModal);
    $('#mAgain').addEventListener('click', function () { closeModal(); openExportSheet(); });
  }

  function cancelExport() {
    exporting = false;
    stopPlayback();
    if (activeRec) { try { activeRec.stop(); } catch (e) {} }
    activeRec = null;
    chunks = [];
    $('#progress').hidden = true;
    restorePreviewAudio();
    releaseExportDest();
    setTime(0);
    draw(0);
    toast('저장을 취소했어요');
  }

  /* ── 미디어 불러오기 ─────────────────────────────────────── */
  function newClip(o) {
    const c = Object.assign({
      id: uid++, type: 'video', name: '클립', url: '', inS: 0, outS: 3,
      speed: 1, volume: 100, muted: false, fit: 'contain', zoom: 100, x: 0, y: 0,
      preset: 'none', brightness: 100, contrast: 100, saturate: 100, fade: 0, thumb: '',
      rot: 0, flipH: false, blurBg: false
    }, o);
    c.trans = Object.assign({ type: 'none', dur: 0.5 }, o && o.trans);
    return c;
  }

  function grabThumb(v, dur) {
    return new Promise(function (res) {
      const c = document.createElement('canvas');
      c.width = 160; c.height = 90;
      const g = c.getContext('2d');
      let sent = false;
      const paint = function () {
        if (sent) return;
        sent = true;
        try { g.drawImage(v, 0, 0, 160, 90); res(c.toDataURL('image/jpeg', 0.6)); }
        catch (e) { res(''); }
      };
      const target = Math.min(0.2, Math.max(0.02, dur / 2));
      if (v.readyState >= 2 && Math.abs(v.currentTime - target) < 0.05) { paint(); return; }
      const onSeek = function () { v.removeEventListener('seeked', onSeek); setTimeout(paint, 40); };
      v.addEventListener('seeked', onSeek);
      try { v.currentTime = target; } catch (e) { paint(); }
      setTimeout(function () { v.removeEventListener('seeked', onSeek); paint(); }, 1800);
    });
  }

  function thumbFromImage(img) {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 90;
    const g = c.getContext('2d');
    const s = Math.max(160 / img.naturalWidth, 90 / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    try { g.drawImage(img, (160 - w) / 2, (90 - h) / 2, w, h); } catch (e) {}
    return c.toDataURL('image/jpeg', 0.6);
  }

  async function addVideoFiles(files) {
    let added = 0;
    for (const f of files) {
      if (!/^video\//.test(f.type || '')) continue;
      const url = URL.createObjectURL(f);
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.muted = false;
      const onFrame = function () {
        const m = mediaCache.get(url);
        if (m) {
          m.bufT = null;
          if (!playing) captureClipFrame(m);
        }
        if (!playing) draw(time);
        if (m) pumpSeek(m);
      };
      v.addEventListener('seeked', onFrame);
      v.addEventListener('loadeddata', onFrame);
      const okMeta = await new Promise(function (res) {
        let done = false;
        const fin = function (val) { if (done) return; done = true; res(val); };
        v.onloadedmetadata = function () { fin(true); };
        v.onerror = function () { fin(false); };
        v.src = url;
        setTimeout(function () { fin(v.videoWidth > 0); }, 9000);
      });
      if (!okMeta || !v.videoWidth) {
        toast('"' + f.name + '" 은(는) 이 브라우저에서 열 수 없는 형식이에요');
        URL.revokeObjectURL(url);
        continue;
      }
      const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 10;
      const thumb = await grabThumb(v, dur);
      mediaCache.set(url, { type: 'video', el: v, dur: dur });
      S.clips.push(newClip({
        type: 'video', name: f.name.replace(/\.[^.]+$/, ''), url: url,
        inS: 0, outS: dur, thumb: thumb
      }));
      added++;
    }
    if (added) {
      afterMediaChange();
      if (isMobileUI()) setPanelOpen(false);
      toast(added + '개 영상을 넣었어요. ▶ 를 눌러 확인해 보세요');
    }
  }

  async function addImageFiles(files) {
    let added = 0;
    for (const f of files) {
      if (!/^image\//.test(f.type || '')) continue;
      const url = URL.createObjectURL(f);
      const img = new Image();
      const ok = await new Promise(function (res) {
        let done = false;
        const fin = function (v) { if (done) return; done = true; res(v); };
        img.onload = function () { fin(true); };
        img.onerror = function () { fin(false); };
        img.src = url;
        setTimeout(function () { fin(img.naturalWidth > 0); }, 8000);
      });
      if (!ok) { toast('"' + f.name + '" 사진을 열 수 없어요'); URL.revokeObjectURL(url); continue; }
      const thumb = thumbFromImage(img);
      mediaCache.set(url, { type: 'image', el: img, dur: 3 });
      S.clips.push(newClip({ type: 'image', name: f.name.replace(/\.[^.]+$/, ''), url: url, outS: 3, thumb: thumb }));
      added++;
    }
    if (added) {
      afterMediaChange();
      if (isMobileUI()) setPanelOpen(false);
      toast(added + '개 사진을 넣었어요 (사진은 기본 3초)');
    }
  }

  function addBgmFile(file) {
    if (!file) return;
    if (!/^audio\//.test(file.type || '') && !/\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name || '')) {
      toast('음악 파일이 아니에요');
      return;
    }
    pushUndo();
    setBgm({ url: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, ''), volume: 40 });
    refreshMediaList();
    refreshAudioUI();
    renderTimeline();
    toast('배경음악을 넣었어요 (볼륨은 소리 탭에서)');
  }

  function afterMediaChange() {
    if (time > totalDur()) time = totalDur();
    for (const tx of S.texts) {
      tx.start = clamp(tx.start, 0, Math.max(0, totalDur()));
      tx.end = clamp(tx.end, tx.start + 0.2, Math.max(0.2, totalDur()));
    }
    refreshAll();
    draw(time);
    if (!playing) schedulePreviewSeek();
  }

  /* ── 샘플 체험 ───────────────────────────────────────────── */
  function makeScene(W, H, kind) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, W * 0.4, H);
    if (kind === 'sunset') { grad.addColorStop(0, '#ffb26b'); grad.addColorStop(.55, '#ff6f91'); grad.addColorStop(1, '#5b2a86'); }
    else if (kind === 'night') { grad.addColorStop(0, '#123b63'); grad.addColorStop(.6, '#0b2440'); grad.addColorStop(1, '#050d18'); }
    else { grad.addColorStop(0, '#3fae7d'); grad.addColorStop(.55, '#1c7a58'); grad.addColorStop(1, '#0a2c22'); }
    g.fillStyle = grad; g.fillRect(0, 0, W, H);

    if (kind === 'sunset') {
      g.fillStyle = 'rgba(255,240,180,.95)';
      g.beginPath(); g.arc(W * 0.5, H * 0.42, Math.min(W, H) * 0.16, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,150,120,.35)';
      g.beginPath(); g.arc(W * 0.5, H * 0.42, Math.min(W, H) * 0.26, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(60,20,60,.55)';
      g.beginPath(); g.moveTo(0, H * 0.78); g.lineTo(W * 0.3, H * 0.62); g.lineTo(W * 0.55, H * 0.75);
      g.lineTo(W * 0.75, H * 0.66); g.lineTo(W, H * 0.8); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
    } else if (kind === 'night') {
      g.fillStyle = 'rgba(255,255,255,.85)';
      for (let i = 0; i < 60; i++) {
        const x = Math.random() * W, y = Math.random() * H * 0.6;
        const r = Math.random() * 2.2 + 0.6;
        g.globalAlpha = 0.35 + Math.random() * 0.6;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(120,200,255,.18)';
      for (let i = 0; i < 7; i++) {
        g.beginPath();
        g.moveTo(0, H * (0.7 + i * 0.04));
        g.quadraticCurveTo(W * 0.5, H * (0.66 + i * 0.04), W, H * (0.7 + i * 0.04));
        g.lineTo(W, H * (0.72 + i * 0.04));
        g.quadraticCurveTo(W * 0.5, H * (0.68 + i * 0.04), 0, H * (0.72 + i * 0.04));
        g.closePath(); g.fill();
      }
    } else {
      g.fillStyle = 'rgba(220,255,220,.14)';
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.moveTo(W * (0.1 + i * 0.18), 0);
        g.lineTo(W * (0.24 + i * 0.18), 0);
        g.lineTo(W * (0.5 + i * 0.12), H);
        g.lineTo(W * (0.32 + i * 0.12), H);
        g.closePath(); g.fill();
      }
      g.fillStyle = 'rgba(8,40,30,.75)';
      g.beginPath(); g.moveTo(0, H * 0.82); g.quadraticCurveTo(W * 0.5, H * 0.72, W, H * 0.85);
      g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
    }
    return c;
  }

  function canvasToUrl(c) {
    return new Promise(function (res) {
      c.toBlob(function (b) { res(URL.createObjectURL(b)); }, 'image/jpeg', 0.9);
    });
  }

  function makeWav(seconds) {
    const sr = 22050;
    const n = Math.floor(sr * seconds);
    const buf = new ArrayBuffer(44 + n * 2);
    const dv = new DataView(buf);
    const ws = function (o, s) { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    ws(36, 'data'); dv.setUint32(40, n * 2, true);
    const notes = [392.0, 523.25, 659.25, 523.25, 440.0, 523.25, 587.33, 783.99];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const beat = Math.floor(t * 1.6) % notes.length;
      const f = notes[beat];
      const local = (t * 1.6) % 1;
      const env = Math.exp(-3.0 * local) * Math.min(1, local * 45);
      let s = Math.sin(2 * Math.PI * f * t) * 0.22 + Math.sin(2 * Math.PI * f * 2 * t) * 0.055;
      s *= env;
      const pad = Math.sin(2 * Math.PI * 130.81 * t) * 0.045 + Math.sin(2 * Math.PI * 196.0 * t) * 0.03;
      const v = Math.max(-1, Math.min(1, s + pad));
      dv.setInt16(44 + i * 2, v * 32767, true);
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  async function loadSample(force) {
    if (!force && S.clips.length) {
      const m = openModal(
        '<div class="modal-card">' +
        '<h3>샘플로 새로 시작할까요?</h3>' +
        '<p class="sheet-sub">지금 작업 중인 클립이 샘플로 바뀌어요. 실행 취소로 되돌릴 수 있어요.</p>' +
        '<div class="sheet-btns"><button class="btn-ghost" id="sCancel">취소</button><button class="btn-primary" id="sGo">샘플 시작</button></div>' +
        '</div>'
      );
      $('#sCancel').addEventListener('click', closeModal);
      $('#sGo').addEventListener('click', function () { closeModal(); loadSample(true); });
      return;
    }
    pushUndo();
    stopPlayback();
    S.clips = [];
    S.texts = [];
    S.boxes = [];
    S.stickers = [];
    S.sfx = [];
    S.selClip = null;
    S.selText = null;
    S.selBox = null;
    S.selSticker = null;
    time = 0;

    const { W, H } = dims();
    const scenes = [
      { kind: 'sunset', name: '노을 하늘' },
      { kind: 'night', name: '밤바다' },
      { kind: 'forest', name: '초록 숲' }
    ];
    for (const sc of scenes) {
      const cnv = makeScene(W, H, sc.kind);
      const url = await canvasToUrl(cnv);
      const img = new Image();
      await new Promise(function (r) {
        img.onload = r;
        img.onerror = r;
        img.src = url;
        setTimeout(r, 900);
      });
      mediaCache.set(url, { type: 'image', el: img, dur: 3 });
      S.clips.push(newClip({
        type: 'image', name: sc.name, url: url, outS: 3,
        thumb: thumbFromImage(img), fade: sc.kind === 'forest' ? 0.6 : 0
      }));
    }

    S.texts.push({
      id: uid++, text: '우리 이안이와 함께한 오늘 🌊', start: 0.4, end: 3.4,
      size: 46, color: '#ffffff', box: false, boxOpacity: 60, boxColor: '#000000', pos: 'bottom', bold: true,
      x: 50, y: POS_Y.bottom,
      stroke: false, strokeColor: '#000000', strokeW: 6, shadow: true, anim: 'pop',
      font: 'bagel', style: 'neon'
    });
    S.texts.push({
      id: uid++, text: '샘플이에요 — 자막을 눌러 고쳐 보세요', start: 3.6, end: 6.4,
      size: 34, color: '#3b2b5a', box: true, boxOpacity: 92, boxColor: '#ffd9e8', pos: 'bottom', bold: true,
      x: 50, y: POS_Y.bottom,
      stroke: false, strokeColor: '#000000', strokeW: 6, shadow: false, anim: 'fade',
      font: 'jua', style: 'pastel'
    });

    // 클립 사이 전환 효과도 미리 넣어 둡니다
    if (S.clips[0]) S.clips[0].trans = { type: 'dissolve', dur: 0.6 };
    if (S.clips[1]) S.clips[1].trans = { type: 'slide', dur: 0.5 };

    setBgm({ url: URL.createObjectURL(makeWav(10)), name: '샘플 음악 (잔잔한 멜로디)', volume: 35 });

    S.selClip = S.clips[0].id;
    refreshAll();
    draw(time);
    toast('샘플을 불러왔어요. ▶ 를 눌러 보세요!');
    showPane('clip');
    if (isMobileUI()) setPanelOpen(false);
  }

  /* ── 탭 ─────────────────────────────────────────────────── */
  function isMobileUI() { return window.innerWidth < 900; }

  function setPanelOpen(open) {
    const panel = $('.panel');
    panel.classList.toggle('collapsed', !open);
    $('#app').classList.toggle('panel-open', !!open && isMobileUI());
    const grip = $('#btnPanelGrip');
    if (grip) grip.setAttribute('aria-expanded', open ? 'true' : 'false');
    requestAnimationFrame(function () { fitCanvas(); renderTimeline(); });
  }

  function setBigView(on) {
    const app = $('#app');
    app.classList.toggle('big-preview', !!on);
    app.classList.toggle('panel-open', !on && isMobileUI() && !$('.panel').classList.contains('collapsed'));
    const b = $('#btnBigView');
    if (b) {
      b.textContent = on ? '↩ 원래대로' : '🔍 크게';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    requestAnimationFrame(function () { fitCanvas(); renderTimeline(); });
    setTimeout(function () { fitCanvas(); renderTimeline(); }, 200);
  }

  function showPane(name) {
    S.tab = name;
    setPanelOpen(true);
    $('.panel').dataset.pane = name;
    $$('.tab').forEach(function (b) { b.classList.toggle('act', b.dataset.tab === name); });
    $$('.pane').forEach(function (p) { p.hidden = p.dataset.pane !== name; });
    if (name === 'clip') refreshClipUI();
    if (name === 'text') { refreshTextList(); refreshTextForm(true); }
    if (name === 'audio') refreshAudioUI();
    if (name === 'filter') refreshFilterUI();
    if (name === 'fx') refreshFxUI();
    if (name === 'media') refreshMediaList();
  }

  /* ── 이벤트 연결 ─────────────────────────────────────────── */
  function bindRange(el, fn) {
    el.addEventListener('pointerdown', function () { pushUndo(); });
    el.addEventListener('input', function () { fn(parseFloat(el.value)); });
  }

  function bindUI() {
    /* 상단 */
    $('#btnUndo').addEventListener('click', undo);
    $('#btnExport').addEventListener('click', openExportSheet);
    $('#btnHelp').addEventListener('click', function () {
      openModal(
        '<div class="modal-card">' +
        '<h3>이렇게 쓰면 돼요</h3>' +
        '<p class="sheet-sub">설명서 없이 3분이면 충분해요.</p>' +
        '<ol class="help-list">' +
        '<li><b>영상·사진 올리기</b> — 첫 화면의 큰 버튼을 누르거나, 미디어 탭에서 올려요.</li>' +
        '<li><b>클립 탭</b> — 타임라인에서 클립을 탭하면 앞뒤 자르기·나누기·확대가 나와요. 클립 사이 <b>전환 효과 12종</b>·<b>돌리기</b>·<b>흐린 배경</b>도 여기 있어요. 기본은 <b>전체 보이게(안 잘림)</b>예요.</li>' +
        '<li><b>자막 탭</b> — 재생 위치에 자막을 넣고, <b>글씨체 24종</b>과 <b>디자인 19종</b>(예능 노랑·네온·형광펜·말풍선·무지개 테두리…) 칩을 한 번 누르면 바로 바뀌어요. <b>외곽선·등장 효과</b>도 여기 있어요. 미리보기의 자막을 <b>손가락으로 끌어서</b> 원하는 곳에 놓을 수 있어요.</li>' +
        '<li><b>요소 탭</b> — 이모지 스티커와 <b>가리기(모자이크·블러)</b> 박스를 넣어요. 미리보기에서 <b>끌어서 옮길 수 있어요.</b></li>' +
        '<li><b>🔍 크게</b> — 미리보기 아래 오른쪽 버튼을 누르면 타임라인·패널을 접고 미리보기만 크게 봐요. 위치 맞추기 편해요.</li>' +
        '<li><b>소리 탭</b> — 배속(0.5·1·1.5·2배), 원본 음량, 배경음악, <b>효과음 12종</b>(띠링·찰칵·짠!·두둥·땡·딩동댕·반짝… )을 넣어요.</li>' +
        '<li><b>필터 탭</b> — 원본·선명·따뜻·시네마·흑백 프리셋으로 분위기를 바꿔요.</li>' +
        '<li><b>저장</b> — 오른쪽 위 저장을 누르면 영상 파일로 내려받아요.</li>' +
        '</ol>' +
        '<p class="sheet-sub" style="margin:12px 0 14px">실수하면 위쪽 <b>실행 취소</b>를 누르세요.</p>' +
        '<div class="sheet-btns"><button class="btn-primary" id="hClose">알겠어요</button></div>' +
        '</div>'
      );
      $('#hClose').addEventListener('click', closeModal);
    });

    /* 비율·화질 */
    $('#ratioChips').addEventListener('click', function (e) {
      const b = e.target.closest('.chip');
      if (!b) return;
      if (S.ratio === b.dataset.ratio) return;
      pushUndo();
      S.ratio = b.dataset.ratio;
      $$('#ratioChips .chip').forEach(function (x) { x.classList.toggle('act', x === b); });
      applyCanvasSize();
      fitCanvas();
      renderTimeline();
      draw(time);
      toast(RATIO_LABEL[S.ratio] + ' 비율로 바꿨어요');
    });
    $('#qualityChips').addEventListener('click', function (e) {
      const b = e.target.closest('.chip');
      if (!b) return;
      if (+b.dataset.q === S.quality) return;
      pushUndo();
      S.quality = +b.dataset.q;
      $$('#qualityChips .chip').forEach(function (x) { x.classList.toggle('act', x === b); });
      applyCanvasSize();
      fitCanvas();
      draw(time);
      updateProjInfo();
      toast(S.quality + 'p로 바꿨어요');
    });

    /* 재생 */
    $('#btnPlay').addEventListener('click', function () {
      if (playing) { stopPlayback(); draw(time); }
      else startPlayback(time);
    });
    $('#btnStart').addEventListener('click', function () {
      stopPlayback();
      setTime(0);
      draw(0);
    });
    $('#btnQuickText').addEventListener('click', function () { addTextAt(time); });

    /* 탭 */
    $('#tabs').addEventListener('click', function (e) {
      const b = e.target.closest('.tab');
      if (!b) return;
      const panel = $('.panel');
      if (b.dataset.tab === S.tab && isMobileUI()) {
        // 같은 탭을 한 번 더 누르면 패널을 접었다 편다 (미리보기 크게)
        setPanelOpen(panel.classList.contains('collapsed'));
        return;
      }
      showPane(b.dataset.tab);
    });
    $('#btnPanelGrip').addEventListener('click', function () { setPanelOpen(false); });
    $('#btnBigView').addEventListener('click', function () {
      setBigView(!$('#app').classList.contains('big-preview'));
    });

    /* 미디어 */
    const fv = $('#fileVideo'), fp = $('#filePhoto'), fb = $('#fileBgm'), fa = $('#fileAll');
    $('#btnAddVideo').addEventListener('click', function () { fv.click(); });
    $('#btnAddPhoto').addEventListener('click', function () { fp.click(); });
    $('#btnAddBgm').addEventListener('click', function () { fb.click(); });
    $('#btnEmptyAdd').addEventListener('click', function () { fa.click(); });
    $('#btnEmptySample').addEventListener('click', function () { loadSample(false); });
    $('#btnSample').addEventListener('click', function () { loadSample(false); });
    fv.addEventListener('change', function () { if (fv.files && fv.files.length) addVideoFiles(Array.from(fv.files)); fv.value = ''; });
    fp.addEventListener('change', function () { if (fp.files && fp.files.length) addImageFiles(Array.from(fp.files)); fp.value = ''; });
    fa.addEventListener('change', function () {
      if (!fa.files || !fa.files.length) return;
      const files = Array.from(fa.files);
      const vids = files.filter(function (f) { return /^video\//.test(f.type); });
      const imgs = files.filter(function (f) { return /^image\//.test(f.type); });
      if (vids.length) addVideoFiles(vids);
      if (imgs.length) addImageFiles(imgs);
      fa.value = '';
    });
    fb.addEventListener('change', function () { if (fb.files && fb.files[0]) addBgmFile(fb.files[0]); fb.value = ''; });

    /* 클립 편집 */
    $('#btnTrimHead').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      const i = S.clips.findIndex(function (k) { return k.id === c.id; });
      const ss = starts();
      const offset = (time - ss[i]) * c.speed;
      if (time <= ss[i] + 0.01 || offset >= (c.outS - c.inS) - 0.2) { toast('재생 위치를 클립 안쪽으로 옮겨 주세요'); return; }
      pushUndo();
      c.inS = clamp(c.inS + offset, 0, c.outS - 0.2);
      afterMediaChange();
      setTime(ss[i]);
      toast('앞쪽을 잘라냈어요');
    });
    $('#btnTrimTail').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      const i = S.clips.findIndex(function (k) { return k.id === c.id; });
      const ss = starts();
      const offset = (time - ss[i]) * c.speed;
      if (time <= ss[i] + 0.01 || offset >= (c.outS - c.inS) - 0.2) { toast('재생 위치를 클립 안쪽으로 옮겨 주세요'); return; }
      pushUndo();
      c.outS = clamp(c.inS + offset, c.inS + 0.2, c.outS);
      afterMediaChange();
      toast('뒤쪽을 잘라냈어요');
    });
    bindRange($('#trimStart'), function (v) {
      const c = selClip(); if (!c) return;
      c.inS = clamp(v, 0, c.outS - 0.2);
      $('#trimStartV').textContent = c.inS.toFixed(1) + '초';
      $('#trimVal').textContent = c.inS.toFixed(1) + '초 ~ ' + c.outS.toFixed(1) + '초';
      afterMediaChange();
    });
    bindRange($('#trimEnd'), function (v) {
      const c = selClip(); if (!c) return;
      c.outS = clamp(v, c.inS + 0.2, c.type === 'video' ? ((mediaCache.get(c.url) || {}).dur || v) : 10);
      $('#trimEndV').textContent = c.outS.toFixed(1) + '초';
      $('#trimVal').textContent = c.inS.toFixed(1) + '초 ~ ' + c.outS.toFixed(1) + '초';
      afterMediaChange();
    });

    $('#btnSplit').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      const i = S.clips.findIndex(function (k) { return k.id === c.id; });
      const ss = starts();
      const offset = (time - ss[i]) * c.speed;
      if (offset < 0.2 || offset > (c.outS - c.inS) - 0.2) { toast('재생 위치를 클립 가운데로 옮긴 뒤 눌러 주세요'); return; }
      pushUndo();
      const cut = c.inS + offset;
      const tail = newClip(Object.assign({}, c, {
        id: uid++, inS: cut, outS: c.outS, name: c.name
      }));
      c.outS = cut;
      S.clips.splice(i + 1, 0, tail);
      S.selClip = tail.id;
      afterMediaChange();
      setTime(starts()[i + 1] + 0.001);
      draw(time);
      toast('클립을 둘로 나눴어요');
    });
    $('#btnLeft').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      const i = S.clips.findIndex(function (k) { return k.id === c.id; });
      if (i <= 0) { toast('이미 맨 앞이에요'); return; }
      pushUndo();
      const tmp = S.clips[i - 1]; S.clips[i - 1] = S.clips[i]; S.clips[i] = tmp;
      afterMediaChange();
      setTime(starts()[i - 1] + 0.001);
      draw(time);
    });
    $('#btnRight').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      const i = S.clips.findIndex(function (k) { return k.id === c.id; });
      if (i < 0 || i >= S.clips.length - 1) { toast('이미 맨 뒤에요'); return; }
      pushUndo();
      const tmp = S.clips[i + 1]; S.clips[i + 1] = S.clips[i]; S.clips[i] = tmp;
      afterMediaChange();
      setTime(starts()[i + 1] + 0.001);
      draw(time);
    });
    $('#btnDup').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo();
      const i = S.clips.findIndex(function (k) { return k.id === c.id; });
      const copy = newClip(Object.assign({}, c, { id: uid++ }));
      S.clips.splice(i + 1, 0, copy);
      S.selClip = copy.id;
      afterMediaChange();
      toast('클립을 복제했어요');
    });
    $('#btnDel').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo();
      S.clips = S.clips.filter(function (k) { return k.id !== c.id; });
      S.selClip = null;
      if (time > totalDur()) time = totalDur();
      afterMediaChange();
      draw(time);
      toast('클립을 지웠어요 (실행 취소로 되돌릴 수 있어요)');
    });

    $('#fitCover').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.fit = 'cover'; refreshClipUI(); draw(time);
    });
    $('#fitContain').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.fit = 'contain'; refreshClipUI(); draw(time);
    });
    bindRange($('#zoom'), function (v) {
      const c = selClip(); if (!c) return;
      c.zoom = v;
      $('#zoomV').textContent = v + '%'; $('#zoomVal').textContent = v + '%';
      draw(time);
    });
    bindRange($('#posX'), function (v) {
      const c = selClip(); if (!c) return;
      c.x = v; $('#posXV').textContent = v; draw(time);
    });
    bindRange($('#posY'), function (v) {
      const c = selClip(); if (!c) return;
      c.y = v; $('#posYV').textContent = v; draw(time);
    });
    $('#btnResetPos').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.zoom = 100; c.x = 0; c.y = 0; refreshClipUI(); draw(time);
    });
    bindRange($('#fade'), function (v) {
      const c = selClip(); if (!c) return;
      c.fade = v;
      $('#fadeV').textContent = v.toFixed(1) + '초';
      $('#fadeVal').textContent = v.toFixed(1) + '초';
      draw(time);
    });

    /* 자막 */
    $('#btnAddText').addEventListener('click', function () { addTextAt(time); });
    $('#txContent').addEventListener('focus', function () { pushUndoOnce(); });
    let contentUndoPushed = false;
    function pushUndoOnce() { if (!contentUndoPushed) { pushUndo(); contentUndoPushed = true; } }
    $('#txContent').addEventListener('blur', function () { contentUndoPushed = false; });
    $('#txContent').addEventListener('input', function () {
      const tx = selText(); if (!tx) return;
      tx.text = $('#txContent').value;
      renderTimeline();
      draw(time);
      refreshTextList();
    });
    $('#fontChips').addEventListener('click', function (e) {
      const b = e.target.closest('.fchip'); if (!b) return;
      const tx = selText(); if (!tx) return;
      pushUndo();
      tx.font = b.dataset.font;
      refreshTextForm(false);
      flashChip($('#fontChips'), b);
      draw(time);
      ensureFont(tx.font).then(function () {
        draw(time);
        if (selText() === tx) refreshTextForm(false);
      });
      toast(fontOf(tx).name + ' 글씨체');
    });
    $('#styleChips').addEventListener('click', function (e) {
      const b = e.target.closest('.schip'); if (!b) return;
      const tx = selText(); if (!tx) return;
      pushUndo();
      applyTextStyle(tx, b.dataset.style);
      refreshTextForm(true);
      flashChip($('#styleChips'), b);
      draw(time);
      toast(TEXT_STYLES[b.dataset.style].label + ' 디자인');
    });
    bindRange($('#txStart'), function (v) {
      const tx = selText(); if (!tx) return;
      tx.start = clamp(v, 0, tx.end - 0.2);
      $('#txStartV').textContent = tx.start.toFixed(1) + '초';
      $('#txTimeVal').textContent = tx.start.toFixed(1) + '초 ~ ' + tx.end.toFixed(1) + '초';
      renderTimeline(); draw(time);
    });
    bindRange($('#txEnd'), function (v) {
      const tx = selText(); if (!tx) return;
      tx.end = clamp(v, tx.start + 0.2, totalDur());
      $('#txEndV').textContent = tx.end.toFixed(1) + '초';
      $('#txTimeVal').textContent = tx.start.toFixed(1) + '초 ~ ' + tx.end.toFixed(1) + '초';
      renderTimeline(); draw(time);
    });
    $('#btnTxNow').addEventListener('click', function () {
      const tx = selText(); if (!tx) return;
      pushUndo();
      tx.start = clamp(time, 0, Math.max(0, totalDur() - 0.5));
      tx.end = clamp(tx.start + 3, tx.start + 0.2, Math.max(0.2, totalDur()));
      refreshTextForm(false);
      renderTimeline(); draw(time);
    });
    bindRange($('#txSize'), function (v) {
      const tx = selText(); if (!tx) return;
      tx.size = v; $('#txSizeVal').textContent = v; draw(time);
    });
    $('#txColors').addEventListener('click', function (e) {
      const b = e.target.closest('.sw'); if (!b) return;
      const tx = selText(); if (!tx) return;
      pushUndo();
      tx.color = b.dataset.color;
      refreshTextForm(false);
      draw(time);
    });
    $('#txColorPick').addEventListener('input', function () {
      const tx = selText(); if (!tx) return;
      tx.color = $('#txColorPick').value;
      $$('#txColors .sw').forEach(function (s) { s.classList.remove('act'); });
      draw(time);
    });
    $('#txPos').addEventListener('click', function (e) {
      const b = e.target.closest('.chip'); if (!b) return;
      const tx = selText(); if (!tx) return;
      pushUndo();
      tx.pos = b.dataset.pos;
      const c = clampTextPos(tx, 50, POS_Y[b.dataset.pos]);
      tx.x = c.x; tx.y = c.y;
      syncTextPosUI(tx);
      draw(time);
    });
    bindRange($('#txX'), function (v) {
      const tx = selText(); if (!tx) return;
      const c = clampTextPos(tx, v, textXY(tx).y);
      tx.x = c.x; tx.y = c.y;
      syncTextPosUI(tx);
      draw(time);
    });
    bindRange($('#txY'), function (v) {
      const tx = selText(); if (!tx) return;
      const c = clampTextPos(tx, textXY(tx).x, v);
      tx.x = c.x; tx.y = c.y;
      syncTextPosUI(tx);
      draw(time);
    });
    $('#txBox').addEventListener('change', function () {
      const tx = selText(); if (!tx) return;
      pushUndo();
      tx.box = $('#txBox').checked;
      draw(time);
    });
    bindRange($('#txBoxOp'), function (v) {
      const tx = selText(); if (!tx) return;
      tx.boxOpacity = v; $('#txBoxOpV').textContent = v + '%'; draw(time);
    });
    $('#txBold').addEventListener('change', function () {
      const tx = selText(); if (!tx) return;
      pushUndo();
      tx.bold = $('#txBold').checked;
      draw(time);
    });
    $('#btnTxDelete').addEventListener('click', function () {
      const tx = selText(); if (!tx) return;
      pushUndo();
      S.texts = S.texts.filter(function (k) { return k.id !== tx.id; });
      S.selText = null;
      refreshTextList(); refreshTextForm(false); renderTimeline(); draw(time);
      toast('자막을 지웠어요');
    });

    /* 소리 */
    $('#speedChips').addEventListener('click', function (e) {
      const b = e.target.closest('.chip'); if (!b) return;
      const c = selClip(); if (!c) return;
      pushUndo();
      c.speed = parseFloat(b.dataset.speed);
      afterMediaChange();
      toast('배속 ' + c.speed + '배');
    });
    bindRange($('#speed'), function (v) {
      const c = selClip(); if (!c) return;
      c.speed = clamp(v, 0.25, 4);
      $('#speedV').textContent = c.speed.toFixed(2) + '배';
      $('#speedVal').textContent = c.speed.toFixed(2) + '배';
      $$('#speedChips .chip').forEach(function (b) { b.classList.toggle('act', Math.abs(parseFloat(b.dataset.speed) - c.speed) < 0.06); });
      afterMediaChange();
    });
    $('#muteChk').addEventListener('change', function () {
      const c = selClip(); if (!c) return;
      pushUndo();
      c.muted = $('#muteChk').checked;
      setClipGain(c, true);
      toast(c.muted ? '원본 소리를 껐어요' : '원본 소리를 켰어요');
    });
    bindRange($('#vol'), function (v) {
      const c = selClip(); if (!c) return;
      c.volume = v; $('#volV').textContent = v + '%';
      setClipGain(c, true);
    });
    bindRange($('#bgmVol'), function (v) {
      if (!S.bgm) return;
      S.bgm.volume = v;
      $('#bgmVolV').textContent = v + '%';
      setBgmGain(v);
    });
    $('#btnBgmAdd').addEventListener('click', function () { $('#fileBgm').click(); });
    $('#btnBgmRemove').addEventListener('click', function () {
      if (!S.bgm) { toast('배경음악이 없어요'); return; }
      pushUndo();
      setBgm(null);
      refreshMediaList(); refreshAudioUI(); renderTimeline();
      toast('배경음악을 뺐어요');
    });

    /* 필터 */
    $('#presetChips').addEventListener('click', function (e) {
      const b = e.target.closest('.chip'); if (!b) return;
      const c = selClip(); if (!c) return;
      pushUndo();
      const p = b.dataset.preset;
      c.preset = p;
      if (p === 'clear') { c.brightness = 104; c.contrast = 112; c.saturate = 118; }
      else if (p === 'warm') { c.brightness = 106; c.contrast = 104; c.saturate = 116; }
      else if (p === 'cinema') { c.brightness = 96; c.contrast = 116; c.saturate = 88; }
      else if (p === 'mono') { c.brightness = 102; c.contrast = 112; c.saturate = 0; }
      else { c.brightness = 100; c.contrast = 100; c.saturate = 100; }
      refreshFilterUI();
      draw(time);
    });
    bindRange($('#bright'), function (v) {
      const c = selClip(); if (!c) return;
      c.brightness = v; $('#brightV').textContent = v + '%'; draw(time);
    });
    bindRange($('#contrast'), function (v) {
      const c = selClip(); if (!c) return;
      c.contrast = v; $('#contrastV').textContent = v + '%'; draw(time);
    });
    bindRange($('#saturate'), function (v) {
      const c = selClip(); if (!c) return;
      c.saturate = v; $('#saturateV').textContent = v + '%'; draw(time);
    });
    $('#btnFilterReset').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo();
      c.preset = 'none'; c.brightness = 100; c.contrast = 100; c.saturate = 100;
      refreshFilterUI(); draw(time);
    });

    /* 전환 효과 */
    $('#transChips').addEventListener('click', function (e) {
      const b = e.target.closest('.chip');
      const c = selClip();
      if (!b || !c) return;
      if (S.clips.length > 0 && S.clips[S.clips.length - 1].id === c.id) { toast('마지막 클립에는 전환을 쓸 수 없어요'); return; }
      pushUndo();
      c.trans = { type: b.dataset.trans, dur: (c.trans && c.trans.dur) || 0.5 };
      refreshClipUI(); renderTimeline(); draw(time);
      toast(b.dataset.trans === 'none' ? '전환을 없앴어요' : TRANS_LABEL[b.dataset.trans] + ' 전환을 넣었어요');
    });
    $('#transDurChips').addEventListener('click', function (e) {
      const b = e.target.closest('.chip');
      const c = selClip();
      if (!b || !c) return;
      pushUndo();
      if (!c.trans) c.trans = { type: 'fade', dur: 0.5 };
      if (c.trans.type === 'none') c.trans.type = 'fade';
      c.trans.dur = parseFloat(b.dataset.tdur);
      refreshClipUI(); renderTimeline(); draw(time);
    });
    bindRange($('#transDur'), function (v) {
      const c = selClip();
      if (!c || !c.trans || c.trans.type === 'none') return;
      c.trans.dur = v;
      $('#transDurV').textContent = v.toFixed(1) + '초';
      $$('#transDurChips .chip').forEach(function (b) { b.classList.toggle('act', Math.abs(parseFloat(b.dataset.tdur) - v) < 0.03); });
      renderTimeline(); draw(time);
    });

    /* 돌리기 · 뒤집기 · 배경 */
    $('#btnRotL').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.rot = (((c.rot || 0) + 270) % 360); draw(time); refreshClipUI();
      toast('왼쪽으로 90° 돌렸어요 (' + c.rot + '°)');
    });
    $('#btnRotR').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.rot = (((c.rot || 0) + 90) % 360); draw(time); refreshClipUI();
      toast('오른쪽으로 90° 돌렸어요 (' + c.rot + '°)');
    });
    $('#btnFlip').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.flipH = !c.flipH; refreshClipUI(); draw(time);
      toast(c.flipH ? '좌우를 뒤집었어요' : '뒤집기를 껐어요');
    });
    $('#btnRotReset').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.rot = 0; c.flipH = false; refreshClipUI(); draw(time);
    });
    $('#bgBlack').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.blurBg = false; refreshClipUI(); draw(time);
    });
    $('#bgBlur').addEventListener('click', function () {
      const c = selClip(); if (!c) return;
      pushUndo(); c.blurBg = true; refreshClipUI(); draw(time);
      toast('여백을 흐린 원본으로 채웠어요');
    });

    /* 스티커 */
    $('#fxSeg').addEventListener('click', function (e) {
      const b = e.target.closest('.seg-btn');
      if (b) setFxSub(b.dataset.fx);
    });
    $('#emojiGrid').addEventListener('click', function (e) {
      const b = e.target.closest('.emoji-btn');
      if (!b) return;
      addSticker(b.dataset.emoji);
    });
    bindRange($('#stX'), function (v) {
      const s = stickerById(S.selSticker); if (!s) return;
      s.x = v / 100; $('#stXV').textContent = v; draw(time);
    });
    bindRange($('#stY'), function (v) {
      const s = stickerById(S.selSticker); if (!s) return;
      s.y = v / 100; $('#stYV').textContent = v; draw(time);
    });
    bindRange($('#stSize'), function (v) {
      const s = stickerById(S.selSticker); if (!s) return;
      s.size = v; $('#stSizeV').textContent = v; draw(time);
    });
    $('#btnSticker5').addEventListener('click', function () {
      const s = stickerById(S.selSticker); if (!s) return;
      pushUndo();
      s.start = clamp(time, 0, Math.max(0, totalDur() - 0.5));
      s.end = clamp(s.start + 3, s.start + 0.5, Math.max(0.5, totalDur()));
      refreshFxUI(); renderTimeline(); draw(time);
    });
    $('#btnStickerDel').addEventListener('click', function () {
      const s = stickerById(S.selSticker); if (!s) return;
      pushUndo();
      S.stickers = S.stickers.filter(function (k) { return k.id !== s.id; });
      S.selSticker = null;
      refreshFxUI(); renderTimeline(); draw(time);
      toast('스티커를 지웠어요');
    });

    /* 가리기 박스 */
    $('#btnAddBlur').addEventListener('click', function () { addBox('blur'); });
    $('#btnAddMosaic').addEventListener('click', function () { addBox('mosaic'); });
    bindRange($('#bxX'), function (v) {
      const b = boxById(S.selBox); if (!b) return;
      b.x = clamp(v / 100, 0, 1 - b.w); $('#bxXV').textContent = Math.round(b.x * 100); draw(time);
    });
    bindRange($('#bxY'), function (v) {
      const b = boxById(S.selBox); if (!b) return;
      b.y = clamp(v / 100, 0, 1 - b.h); $('#bxYV').textContent = Math.round(b.y * 100); draw(time);
    });
    bindRange($('#bxW'), function (v) {
      const b = boxById(S.selBox); if (!b) return;
      b.w = clamp(v / 100, 0.05, 1 - b.x); $('#bxWV').textContent = Math.round(b.w * 100) + '%'; draw(time);
    });
    bindRange($('#bxH'), function (v) {
      const b = boxById(S.selBox); if (!b) return;
      b.h = clamp(v / 100, 0.05, 1 - b.y); $('#bxHV').textContent = Math.round(b.h * 100) + '%'; draw(time);
    });
    bindRange($('#bxS'), function (v) {
      const b = boxById(S.selBox); if (!b) return;
      b.strength = v; $('#bxSV').textContent = v; draw(time);
    });
    $('#btnBoxNow').addEventListener('click', function () {
      const b = boxById(S.selBox); if (!b) return;
      pushUndo();
      b.start = clamp(time, 0, Math.max(0, totalDur() - 0.5));
      b.end = clamp(b.start + 5, b.start + 0.5, Math.max(0.5, totalDur()));
      refreshFxUI(); renderTimeline(); draw(time);
    });
    $('#btnBoxDel').addEventListener('click', function () {
      const b = boxById(S.selBox); if (!b) return;
      pushUndo();
      S.boxes = S.boxes.filter(function (k) { return k.id !== b.id; });
      S.selBox = null;
      refreshFxUI(); renderTimeline(); draw(time);
      toast('가리기 박스를 지웠어요');
    });

    /* 효과음 */
    $('#sfxChips').addEventListener('click', function (e) {
      const b = e.target.closest('[data-sfx]');
      if (!b) return;
      if (totalDur() <= 0) { toast('먼저 영상을 올려 주세요'); return; }
      pushUndo();
      const at = clamp(time, 0, Math.max(0, totalDur() - 0.05));
      S.sfx.push({ id: uid++, type: b.dataset.sfx, at: at });
      refreshAudioUI(); renderTimeline();
      ensureAudio();
      playSfx(b.dataset.sfx);
      toast(SFX_LABEL[b.dataset.sfx] + ' 효과음을 ' + at.toFixed(1) + '초에 넣었어요');
    });

    /* 자막 꾸미기 */
    $('#txStroke').addEventListener('change', function () {
      const tx = selText(); if (!tx) return;
      pushUndo(); tx.stroke = $('#txStroke').checked; draw(time);
    });
    bindRange($('#txStrokeW'), function (v) {
      const tx = selText(); if (!tx) return;
      tx.strokeW = v; $('#txStrokeWV').textContent = v; draw(time);
    });
    $('#txStrokeColor').addEventListener('input', function () {
      const tx = selText(); if (!tx) return;
      tx.strokeColor = $('#txStrokeColor').value; draw(time);
    });
    $('#txShadow').addEventListener('change', function () {
      const tx = selText(); if (!tx) return;
      pushUndo(); tx.shadow = $('#txShadow').checked; draw(time);
    });
    $('#txAnim').addEventListener('click', function (e) {
      const b = e.target.closest('.chip');
      const tx = selText();
      if (!b || !tx) return;
      pushUndo();
      tx.anim = b.dataset.anim;
      $$('#txAnim .chip').forEach(function (x) { x.classList.toggle('act', x === b); });
      draw(Math.max(time, tx.start + 0.01));
      toast(b.dataset.anim === 'none' ? '등장 효과를 끄었어요' : (b.dataset.anim === 'fade' ? '페이드로 나타나요' : '팝업으로 튀어나와요'));
    });
    $('#txBoxColors').addEventListener('click', function (e) {
      const b = e.target.closest('.sw');
      const tx = selText();
      if (!b || !tx) return;
      pushUndo();
      tx.boxColor = b.dataset.bcolor;
      if (!tx.box) { tx.box = true; $('#txBox').checked = true; }
      refreshTextForm(false); draw(time);
    });

    /* 미리보기에서 자막·스티커·가리기 박스 끌어 옮기기 (손가락 60fps) */
    let dragItem = null;
    let dragRaf = 0;
    function canvasPos(e) {
      const r = canvas.getBoundingClientRect();
      return {
        nx: clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1),
        ny: clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1)
      };
    }
    function dragTarget(kind, id) {
      if (kind === 'box') return boxById(id);
      if (kind === 'sticker') return stickerById(id);
      return textById(id);
    }
    /* 드래그 중에는 캔버스만 다시 그립니다 (DOM 재렌더·Undo 저장 없음) */
    function scheduleDragDraw() {
      if (dragRaf) return;
      dragRaf = requestAnimationFrame(function () {
        dragRaf = 0;
        if (dragItem) draw(time);
      });
    }
    canvas.addEventListener('pointerdown', function (e) {
      if (!S.boxes.length && !S.stickers.length && !S.texts.length) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = canvasPos(e);
      const hit = hitTest(p.nx, p.ny);
      if (!hit) return;
      const item = dragTarget(hit.kind, hit.id);
      if (!item) return;
      if (hit.kind === 'box') { S.selBox = hit.id; S.selSticker = null; }
      else if (hit.kind === 'sticker') { S.selSticker = hit.id; S.selBox = null; }
      else { S.selText = hit.id; S.selBox = null; S.selSticker = null; }
      const pxy = hit.kind === 'text' ? textXY(item) : { x: item.x * 100, y: item.y * 100 };
      dragItem = {
        kind: hit.kind, id: hit.id,
        dx: p.nx - pxy.x / 100, dy: p.ny - pxy.y / 100,
        moved: false, undoPushed: false, x0: e.clientX, y0: e.clientY
      };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      canvas.classList.add('dragging');
      e.preventDefault();
      draw(time);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragItem) return;
      e.preventDefault();
      if (!dragItem.moved && (Math.abs(e.clientX - dragItem.x0) > 2 || Math.abs(e.clientY - dragItem.y0) > 2)) dragItem.moved = true;
      // 실제로 움직이기 시작한 순간 Undo 를 한 번만 쌓습니다 (톡 누르기는 기록 안 함)
      if (dragItem.moved && !dragItem.undoPushed) { pushUndo(); dragItem.undoPushed = true; }
      const p = canvasPos(e);
      const it = dragTarget(dragItem.kind, dragItem.id);
      if (!it) return;
      if (dragItem.kind === 'box') {
        it.x = clamp(p.nx - dragItem.dx, 0, 1 - it.w);
        it.y = clamp(p.ny - dragItem.dy, 0, 1 - it.h);
      } else if (dragItem.kind === 'sticker') {
        it.x = clamp(p.nx - dragItem.dx, 0.02, 0.98);
        it.y = clamp(p.ny - dragItem.dy, 0.02, 0.98);
      } else {
        const c = clampTextPos(it, (p.nx - dragItem.dx) * 100, (p.ny - dragItem.dy) * 100);
        it.x = c.x;
        it.y = c.y;
      }
      scheduleDragDraw();
    });
    function endDrag() {
      if (!dragItem) return;
      const d = dragItem;
      dragItem = null;
      if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
      canvas.classList.remove('dragging');
      if (d.kind === 'text') {
        if (!d.moved) editText(d.id);
        else { syncTextPosUI(textById(d.id)); renderTimeline(); draw(time); }
      } else {
        if (!d.moved) {
          showPane('fx');
          setFxSub(d.kind === 'box' ? 'box' : 'sticker');
        }
        refreshFxUI();
        draw(time);
      }
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', function () {
      if (!dragItem) return;
      dragItem = null;
      if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
      canvas.classList.remove('dragging');
      draw(time);
    });

    /* 타임라인 조작 — 정밀 스크럽 + 줌 + 0.1초 이동 */
    const trackArea = $('#tl');
    function timeFromClientX(cx) {
      const r = trackArea.getBoundingClientRect();
      return clamp((cx - r.left) / Math.max(0.001, currentPps()), 0, totalDur());
    }
    let scrubState = null, scrubRafId = 0;
    function scrubLoop() {
      scrubRafId = 0;
      if (!scrubState) return;
      const sc = $('#tlScroll');
      const r = sc.getBoundingClientRect();
      let pan = 0;
      if (scrubState.x > r.right - 30) pan = 9;
      else if (scrubState.x < r.left + 30) pan = -9;
      if (pan) sc.scrollLeft = clamp(sc.scrollLeft + pan, 0, Math.max(0, sc.scrollWidth - sc.clientWidth));
      const t = timeFromClientX(scrubState.x);
      if (Math.abs(t - time) > 0.0015) setTime(t);
      scrubRafId = requestAnimationFrame(scrubLoop);
    }
    trackArea.addEventListener('pointerdown', function (e) {
      if (totalDur() <= 0) return;
      const t = timeFromClientX(e.clientX);
      if (playing) stopPlayback();
      setTime(t);
      draw(t);
      const clipEl = e.target.closest('.clip');
      const textEl = e.target.closest('.tblock');
      const markEl = e.target.closest('.tmark');
      if (markEl) selectClip(parseInt(markEl.dataset.id, 10), false);
      else if (clipEl) selectClip(parseInt(clipEl.dataset.id, 10), false);
      else if (textEl) selectText(parseInt(textEl.dataset.id, 10));
      scrubbing = true;
      scrubState = { x: e.clientX };
      try { trackArea.setPointerCapture(e.pointerId); } catch (err) {}
      if (!scrubRafId) scrubRafId = requestAnimationFrame(scrubLoop);
      e.preventDefault();
    });
    trackArea.addEventListener('pointermove', function (e) {
      if (!scrubbing || !scrubState) return;
      scrubState.x = e.clientX;
      e.preventDefault();
    });
    function endScrub() {
      scrubbing = false;
      scrubState = null;
      if (scrubRafId) { cancelAnimationFrame(scrubRafId); scrubRafId = 0; }
    }
    trackArea.addEventListener('pointerup', endScrub);
    trackArea.addEventListener('pointercancel', endScrub);

    /* 타임라인 가로 스크롤 위치 기억 */
    const scroller = $('#tlScroll');
    scroller.addEventListener('scroll', function () { tlScrollLeft = this.scrollLeft; }, { passive: true });
    scroller.addEventListener('wheel', function (e) {
      if (!ZOOM_LEVELS[zoomIdx]) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this.scrollLeft = clamp(this.scrollLeft + d, 0, Math.max(0, this.scrollWidth - this.clientWidth));
      e.preventDefault();
    }, { passive: false });

    /* 줌 */
    function setZoom(i) {
      const next = clamp(i, 0, ZOOM_LEVELS.length - 1);
      if (next === zoomIdx) return;
      zoomIdx = next;
      renderTimeline();
      followPlayhead(true);
      tlScrollLeft = scroller.scrollLeft;
      draw(time);
    }
    $('#btnZoomIn').addEventListener('click', function () { setZoom(zoomIdx + 1); });
    $('#btnZoomOut').addEventListener('click', function () { setZoom(zoomIdx - 1); });
    $('#zoomLevel').addEventListener('click', function () { setZoom(0); });

    /* 0.1초 / 1초 정밀 이동 */
    function stepBy(dt) {
      if (totalDur() <= 0) return;
      stopPlayback();
      const t = clamp(Math.round((time + dt) * 10) / 10, 0, totalDur());
      setTime(t);
      draw(t);
      followPlayhead(false);
    }
    $('#btnStepBack').addEventListener('click', function () { stepBy(-0.1); });
    $('#btnStepFwd').addEventListener('click', function () { stepBy(0.1); });
    $('#btnStepBack1').addEventListener('click', function () { stepBy(-1); });
    $('#btnStepFwd1').addEventListener('click', function () { stepBy(1); });

    /* 저장 취소 */
    $('#btnCancelExport').addEventListener('click', cancelExport);

    /* 키보드 */
    window.addEventListener('keydown', function (e) {
      const tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (e.code === 'Space') { e.preventDefault(); if (playing) { stopPlayback(); draw(time); } else startPlayback(time); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepBy(e.shiftKey ? -1 : -0.1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepBy(e.shiftKey ? 1 : 0.1); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (S.selText) { e.preventDefault(); $('#btnTxDelete').click(); }
        else if (S.selClip) { e.preventDefault(); $('#btnDel').click(); }
      }
    });

    window.addEventListener('beforeunload', function (e) {
      if (exporting) { e.preventDefault(); e.returnValue = ''; }
    });

    /* 키보드가 올라오면 실제 보이는 높이에 맞춰 앱을 줄임 (입력칸이 가려지지 않게) */
    let baseH = window.innerHeight || 0, baseW = window.innerWidth || 0;
    function syncAppHeight() {
      const vv = window.visualViewport;
      const ih = window.innerHeight;
      if (window.innerWidth !== baseW) { baseW = window.innerWidth; baseH = ih; }
      if (ih > baseH + 40) baseH = ih;
      const h = vv && vv.scale <= 1.05 ? Math.min(vv.height, ih) : ih;
      document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
      // 키보드로 화면이 크게 줄어든 경우에만 군살을 뺍니다 (가로 모드 오작동 방지)
      $('#app').classList.toggle('kb-open', h < 480 && baseH - h > 140);
      requestAnimationFrame(fitCanvas);
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncAppHeight);
      window.visualViewport.addEventListener('scroll', syncAppHeight);
    }
    syncAppHeight();
    $('#txContent').addEventListener('focus', function () {
      setTimeout(function () {
        try { $('#txContent').scrollIntoView({ block: 'center' }); } catch (e) {}
        syncAppHeight();
      }, 280);
    });

    window.addEventListener('resize', function () {
      fitCanvas();
      renderTimeline();
      draw(time);
      updateProjInfo();
      updateUndoBtn();
      if (isMobileUI()) $('#app').classList.toggle('panel-open', !$('.panel').classList.contains('collapsed'));
    });
    if (window.ResizeObserver) {
      new ResizeObserver(function () { fitCanvas(); draw(time); }).observe(stageEl);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && playing && !exporting) { stopPlayback(); draw(time); }
    });
  }

  /* ── 시작 ───────────────────────────────────────────────── */
  function init() {
    bindUI();
    buildPickChips();
    applyCanvasSize();
    fitCanvas();
    refreshAll();
    setTime(0);
    draw(0);
    showPane('media');
    // 휴대폰은 처음에 패널을 접어 미리보기를 크게 보여 줌
    if (isMobileUI()) setPanelOpen(false);
    updateProjInfo();
    requestAnimationFrame(function () { renderTimeline(); draw(time); });
    $('#emptyState').hidden = S.clips.length > 0;

    /* 자막 글씨체: 기본 폰트를 먼저 받아 두고, 준비되면 칩 미리보기·캔버스를 다시 그림 */
    ensureFont('gothic').then(function () { paintStyleChips(); draw(time); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { paintStyleChips(); draw(time); });
    }
  }

  init();
})();
