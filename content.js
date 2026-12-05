// Weld Shield - content script
// Watches every <video> on the page, finds very bright spots (like a welding arc)
// and covers just those spots with a dark, welding-glass-style patch.
// It also dims the whole video for a moment when there is a sudden big flash.

(() => {
  "use strict";

  const SAMPLE_W = 64;          // tiny copy of the frame we analyze (fast)
  const SAMPLE_H = 36;
  const FPS = 15;               // how often we check each video
  const MAX_PATCHES = 3;        // max bright spots covered at once
  const MIN_BLOB = 3;           // ignore bright areas smaller than this (in sample pixels)
  const FLASH_JUMP = 45;        // brightness jump that counts as a sudden flash
  const FLASH_HOLD_MS = 350;

  let settings = { enabled: true, sensitivity: 70, darkness: 85 };

  const shields = new Map(); // video -> shield state
  let layer = null;

  // ---------- settings ----------
  function loadSettings() {
    try {
      chrome.storage.sync.get(settings, (s) => {
        settings = { ...settings, ...s };
        applyVisibility();
      });
      chrome.storage.onChanged.addListener((changes) => {
        for (const k in changes) settings[k] = changes[k].newValue;
        applyVisibility();
      });
    } catch (e) { /* storage not available in some frames */ }
  }

  // Brightness above this value counts as "glare". Higher sensitivity = lower threshold.
  function brightThreshold() {
    return 250 - settings.sensitivity * 0.45; // 0 -> 250, 100 -> 205
  }

  // ---------- overlay layer ----------
  function getLayer() {
    const host = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "weld-shield-layer";
      Object.assign(layer.style, {
        position: "fixed", left: "0", top: "0", width: "0", height: "0",
        zIndex: "2147483647", pointerEvents: "none"
      });
    }
    if (host && layer.parentNode !== host) host.appendChild(layer);
    return layer;
  }

  function makePatch() {
    const p = document.createElement("div");
    Object.assign(p.style, {
      position: "fixed", pointerEvents: "none", borderRadius: "50%",
      opacity: "0", transition: "opacity 120ms linear",
      left: "0px", top: "0px", width: "0px", height: "0px"
    });
    getLayer().appendChild(p);
    return p;
  }

  function patchColor() {
    const a = settings.darkness / 100;
    // dark green, like real welding glass
    return `rgba(12, 38, 18, ${a})`;
  }

  function applyVisibility() {
    if (!settings.enabled) {
      for (const s of shields.values()) hideAll(s);
    }
  }

  function hideAll(s) {
    s.patches.forEach((p) => (p.style.opacity = "0"));
    s.flashCover.style.opacity = "0";
  }

  // ---------- attach to videos ----------
  function attach(video) {
    if (shields.has(video)) return;
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const flashCover = makePatch();
    flashCover.style.borderRadius = "0";
    shields.set(video, {
      canvas, ctx, flashCover,
      patches: Array.from({ length: MAX_PATCHES }, makePatch),
      lastAvg: null, flashUntil: 0, blocked: false, lastRun: 0
    });
  }

  function scan() {
    document.querySelectorAll("video").forEach(attach);
    for (const [video, s] of shields) {
      if (!video.isConnected) {
        s.patches.forEach((p) => p.remove());
        s.flashCover.remove();
        shields.delete(video);
      }
    }
  }

  // ---------- analysis ----------
  function analyze(video, s) {
    const rect = video.getBoundingClientRect();
    const visible = rect.width > 40 && rect.height > 40 &&
      rect.bottom > 0 && rect.right > 0 &&
      rect.top < innerHeight && rect.left < innerWidth;

    if (!settings.enabled || s.blocked || !visible || video.readyState < 2) {
      hideAll(s);
      return;
    }

    let data;
    try {
      s.ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
      data = s.ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
    } catch (e) {
      // Some sites protect their video (cross-origin). We can't read it, so skip.
      s.blocked = true;
      hideAll(s);
      return;
    }

    // Work out where the picture really is inside the element (black bars / object-fit)
    const vw = video.videoWidth || SAMPLE_W, vh = video.videoHeight || SAMPLE_H;
    const scale = Math.min(rect.width / vw, rect.height / vh);
    const dispW = vw * scale, dispH = vh * scale;
    const offX = rect.left + (rect.width - dispW) / 2;
    const offY = rect.top + (rect.height - dispH) / 2;
    const cellW = dispW / SAMPLE_W, cellH = dispH / SAMPLE_H;

    // Brightness map
    const n = SAMPLE_W * SAMPLE_H;
    const bright = new Uint8Array(n);
    const thr = brightThreshold();
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += lum;
      if (lum >= thr) bright[i] = 1;
    }
    const avg = sum / n;

    // Sudden whole-screen flash -> dim the whole picture briefly
    const now = performance.now();
    if (s.lastAvg !== null && avg - s.lastAvg > FLASH_JUMP) s.flashUntil = now + FLASH_HOLD_MS;
    s.lastAvg = avg;
    const fc = s.flashCover;
    if (now < s.flashUntil) {
      Object.assign(fc.style, {
        left: offX + "px", top: offY + "px", width: dispW + "px", height: dispH + "px",
        background: patchColor(), opacity: "1"
      });
    } else {
      fc.style.opacity = "0";
    }

    // Find bright blobs (connected areas)
    const seen = new Uint8Array(n);
    const blobs = [];
    const stack = [];
    for (let i = 0; i < n; i++) {
      if (!bright[i] || seen[i]) continue;
      let minX = SAMPLE_W, minY = SAMPLE_H, maxX = 0, maxY = 0, size = 0;
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        const j = stack.pop();
        const x = j % SAMPLE_W, y = (j / SAMPLE_W) | 0;
        size++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        const nb = [j - 1, j + 1, j - SAMPLE_W, j + SAMPLE_W];
        for (let k = 0; k < 4; k++) {
          const q = nb[k];
          if (q < 0 || q >= n || seen[q] || !bright[q]) continue;
          if ((k === 0 && x === 0) || (k === 1 && x === SAMPLE_W - 1)) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      if (size >= MIN_BLOB) blobs.push({ minX, minY, maxX, maxY, size });
    }

    // If more than half the picture is bright, it's a bright scene (snow, sky), not glare
    const brightCount = bright.reduce((a, b) => a + b, 0);
    const isBrightScene = brightCount > n * 0.5;

    blobs.sort((a, b) => b.size - a.size);
    s.patches.forEach((p, idx) => {
      const b = blobs[idx];
      if (!b || isBrightScene) { p.style.opacity = "0"; return; }
      const pad = 1.5; // grow the patch a little around the glare
      const x = offX + (b.minX - pad) * cellW;
      const y = offY + (b.minY - pad) * cellH;
      const w = (b.maxX - b.minX + 1 + pad * 2) * cellW;
      const h = (b.maxY - b.minY + 1 + pad * 2) * cellH;
      const c = patchColor();
      Object.assign(p.style, {
        left: x + "px", top: y + "px", width: w + "px", height: h + "px",
        background: c,
        boxShadow: `0 0 ${Math.max(w, h) * 0.35}px ${Math.max(w, h) * 0.15}px ${c}`,
        opacity: "1"
      });
    });
  }

  function loop(t) {
    getLayer();
    for (const [video, s] of shields) {
      const interval = video.paused ? 500 : 1000 / FPS;
      if (t - s.lastRun >= interval) {
        s.lastRun = t;
        analyze(video, s);
      }
    }
    requestAnimationFrame(loop);
  }

  // ---------- start ----------
  loadSettings();
  scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("fullscreenchange", getLayer);
  document.addEventListener("webkitfullscreenchange", getLayer);
  requestAnimationFrame(loop);
})();
