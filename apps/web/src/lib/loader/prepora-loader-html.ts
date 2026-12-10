// The Prepora loading / splash animation, web version: one self-contained HTML document (CSS and
// vanilla JS, no build step), shown as the landing page intro
// (components/landing/intro-splash.tsx, in an iframe). ?demo=1 on the document shows test controls.
// Font: Hanken Grotesk, the project font (800 for the wordmark, 500 for the caption). The React Native twin is apps/mobile/src/components/PreporaLoader.tsx; both share
// the same timeline (see CONFIG below).
//
//   1. 0–0.9 s   each letter is cut into horizontal strips: fixed windows over the letter's cap box
//                that never move. Inside each, the glyph is shifted up or down (clipped by the window),
//                then slides back into place. The word stays one clean block the whole time.
//   2. 0.9–2.3 s the "O" becomes a 2px outline pill that stretches (pushing "RA" right), fills
//                green left → right, then shrinks back into the "O"
//   3. from 1 s  a caption reveals word by word (transparent → muted → full), rotating each loop
//   4. 2.4–3 s   the strips slide out to a new scrambled state, and it loops
//
// API (window.PreporaLoader): setProgress(0–1 | null), finish(), setTheme("dark" | "light" |
// null), setReducedMotion(true | false | null). With a progress the pill stays open, filled to the
// real progress, until 1; finish() plays the exit (letters slice apart and fade, the green "P" icon
// appears, grows slightly and fades) and fires a "prepora-loader:finish" event on window.
// ?demo=1 shows controls to try all of it.
//
// Kept free of backticks and dollar-brace so it can live in this template string.

export const preporaLoaderHtml = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Prepora · Loading</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@500;800&display=swap">
<style>
  /* Light (white) by default; data-theme="dark" for the monochrome dark version. */
  :root { --bg: #FFFFFF; --fg: #0A0A0A; --muted: #525252; --accent: #12A66A; color-scheme: light; }
  /* In the app (data-transparent on the iframe): no background of its own, the page shows through. */
  :root.transparent, :root.transparent body { background: transparent; }
  :root[data-theme="dark"] { --bg: #0A0A0A; --fg: #FFFFFF; --muted: #A3A3A3; color-scheme: dark; }
  :root[data-theme="light"] { --bg: #FFFFFF; --fg: #0A0A0A; --muted: #525252; color-scheme: light; }

  html, body { margin: 0; height: 100%; }
  body {
    background: var(--bg); color: var(--fg);
    display: grid; place-items: center; overflow: hidden;
    font-family: "Hanken Grotesk", system-ui, -apple-system, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .pl { display: flex; flex-direction: column; align-items: center; gap: 0.5em; font-size: clamp(56px, 10vw, 120px); }
  .pl-word {
    display: flex; position: relative;
    font-family: "Hanken Grotesk", system-ui, -apple-system, "Segoe UI", sans-serif;
    font-weight: 800; line-height: 1; letter-spacing: -0.01em; text-transform: uppercase;
  }
  .pl-letter { position: relative; display: block; will-change: transform; }
  /* The whole glyph: shown when the letter is at rest (no seams), hidden while the strips move. */
  .pl-spacer { display: block; visibility: hidden; }
  .pl-strip { position: absolute; left: 0; right: 0; overflow: hidden; will-change: opacity; }
  .pl-strip > span { position: absolute; left: 0; display: block; will-change: transform; }
  /* The "O" as a pill: a crisp 2px outline, the green fill inside. Sized to the cap height. */
  .pl-pill {
    position: absolute; left: 0; box-sizing: border-box; opacity: 0;
    top: var(--pill-top, 0.14em); height: var(--pill-h, 0.72em);
    border: 2px solid var(--fg); border-radius: 999px; overflow: hidden;
  }
  .pl-fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: var(--accent); }
  .pl-caption {
    font: 500 13px/1.4 "Hanken Grotesk", system-ui, sans-serif; min-height: 1.4em; margin: 0;
    display: flex; gap: 0.3em; white-space: nowrap;
  }
  .pl-caption span { color: var(--fg); opacity: 0; }
  /* Reduced motion: the static wordmark over a plain pill progress bar. */
  .pl-bar { display: none; width: 3.2em; height: 0.12em; min-height: 6px; border: 2px solid var(--fg); border-radius: 999px; box-sizing: border-box; overflow: hidden; position: relative; }
  .pl-bar > .pl-fill { border-radius: 0; }
  .reduced .pl-bar { display: block; }
  .reduced .pl-pill { display: none; }
  /* The exit: the app icon, a green rounded square with a white "P". */
  .pl-icon {
    position: fixed; left: 50%; top: 50%; width: 96px; height: 96px; margin: -48px 0 0 -48px;
    border-radius: 24px; background: var(--accent); color: #FFFFFF; opacity: 0; transform: scale(0.6);
    display: grid; place-items: center; pointer-events: none;
    font: 800 64px/1 "Hanken Grotesk", system-ui, sans-serif;
  }
  .demo {
    position: fixed; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); transform: translateX(-50%);
    display: none; flex-wrap: wrap; justify-content: center; gap: 8px; width: min(92vw, 640px);
    font: 500 13px/1 "Hanken Grotesk", system-ui, sans-serif;
  }
  .demo.on { display: flex; }
  .demo button {
    font: inherit; color: var(--fg); background: transparent; cursor: pointer;
    border: 1px solid var(--muted); border-radius: 999px; padding: 8px 14px;
  }
  .demo button[aria-pressed="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .demo output { align-self: center; color: var(--muted); min-width: 7em; text-align: center; }
</style>
</head>
<body>
<div class="pl" id="pl" role="status" aria-live="polite" aria-label="Loading Prepora">
  <div class="pl-word" id="pl-word" aria-hidden="true"></div>
  <div class="pl-bar" id="pl-bar" aria-hidden="true"><div class="pl-fill" id="pl-bar-fill"></div></div>
  <p class="pl-caption" id="pl-caption"></p>
</div>
<div class="pl-icon" id="pl-icon" aria-hidden="true">P</div>

<div class="demo" id="demo" aria-label="Loader demo controls">
  <button type="button" data-act="loop" aria-pressed="true">Loop</button>
  <button type="button" data-act="load">Simulate loading</button>
  <button type="button" data-act="finish">Finish</button>
  <button type="button" data-act="theme">Light / dark</button>
  <button type="button" data-act="reduced" aria-pressed="false">Reduced motion</button>
  <output id="demo-out">Looping</output>
</div>

<script>
(function () {
  "use strict";

  // ── Settings ─────────────────────────────────────────────────────────────────────────────
  var CONFIG = {
    word: "PREPORA",
    pillLetter: 4,            // index of the "O"
    strips: 4,                // horizontal strips per letter (3–4 reads best)
    loopMs: 3000,
    staggerMs: 40,            // per letter
    ease: [0.65, 0, 0.35, 1], // cubic-bezier
    scrambleMin: 0,           // the glyph's offset inside a strip, as a share of the cap height
    scrambleMax: 1.0,
    swapChance: 0.25,         // chance a strip shows a neighbouring letter's glyph while scrambled
    // Timeline, ms into each loop.
    assembleEnd: 900,
    pillInStart: 900, pillInEnd: 1100,
    stretchStart: 1100, stretchEnd: 1500,
    fillStart: 1100, fillEnd: 2000,
    shrinkStart: 2000, shrinkEnd: 2300,
    pillOutStart: 2200, pillOutEnd: 2300,
    captionStart: 1000, captionWordMs: 100, captionStepMs: 120,
    captionOutStart: 2400, captionOutEnd: 2600,
    scrambleStart: 2400, scrambleEnd: 3000,
    pillStretch: 2.6,         // the pill's widest, in "O" widths
    exitSliceMs: 400, exitIconInMs: 250, exitIconOutMs: 350,
    captions: ["Preparing your practice test", "Loading listening audio", "Scoring your answer", "Almost ready"]
  };

  // ── Easing: cubic-bezier(x1, y1, x2, y2) ────────────────────────────────────────────────
  function bezier(x1, y1, x2, y2) {
    function a(p1, p2) { return 1 - 3 * p2 + 3 * p1; }
    function b(p1, p2) { return 3 * p2 - 6 * p1; }
    function c(p1) { return 3 * p1; }
    function at(t, p1, p2) { return ((a(p1, p2) * t + b(p1, p2)) * t + c(p1)) * t; }
    function slope(t, p1, p2) { return 3 * a(p1, p2) * t * t + 2 * b(p1, p2) * t + c(p1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) {
        var s = slope(t, x1, x2);
        if (Math.abs(s) < 1e-6) break;
        t -= (at(t, x1, x2) - x) / s;
      }
      return at(Math.min(1, Math.max(0, t)), y1, y2);
    };
  }
  var ease = bezier(CONFIG.ease[0], CONFIG.ease[1], CONFIG.ease[2], CONFIG.ease[3]);
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function span(t, from, to) { return clamp01((t - from) / (to - from)); }

  // ── Elements ─────────────────────────────────────────────────────────────────────────────
  var root = document.getElementById("pl");
  var word = document.getElementById("pl-word");
  var caption = document.getElementById("pl-caption");
  var bar = document.getElementById("pl-bar");
  var barFill = document.getElementById("pl-bar-fill");
  var icon = document.getElementById("pl-icon");
  var N = CONFIG.strips;
  var letters = CONFIG.word.split("").map(function (ch, i) {
    var el = document.createElement("span");
    el.className = "pl-letter";
    var spacer = document.createElement("span");
    spacer.className = "pl-spacer";
    spacer.textContent = ch;
    el.appendChild(spacer);
    var strips = [];
    for (var k = 0; k < N; k++) {
      var s = document.createElement("span");
      s.className = "pl-strip";
      var g = document.createElement("span");
      g.textContent = ch;
      s.appendChild(g);
      el.appendChild(s);
      strips.push(s);
    }
    var pill = null, fill = null;
    if (i === CONFIG.pillLetter) {
      pill = document.createElement("span");
      pill.className = "pl-pill";
      fill = document.createElement("span");
      fill.className = "pl-fill";
      pill.appendChild(fill);
      el.appendChild(pill);
    }
    word.appendChild(el);
    return { el: el, spacer: spacer, strips: strips, pill: pill, fill: fill, w: 0, h: 0, x: 0 };
  });

  // ── Scrambled states: per strip, a vertical offset of the glyph inside its window (± 0–100 %
  // of the cap height) and sometimes a neighbouring letter's glyph in place of its own. ─────────
  function scramble() {
    return letters.map(function (_, i) {
      var out = [];
      for (var k = 0; k < N; k++) {
        var dy = (CONFIG.scrambleMin + Math.random() * (CONFIG.scrambleMax - CONFIG.scrambleMin)) * (Math.random() < 0.5 ? -1 : 1);
        var dx = 0;
        if (Math.random() < CONFIG.swapChance) {
          var j = i === 0 ? 1 : i === letters.length - 1 ? i - 1 : (Math.random() < 0.5 ? i - 1 : i + 1);
          dx = j - i; // which neighbour's glyph shows (the strip itself never moves sideways)
        }
        out.push({ dx: dx, dy: dy });
      }
      return out;
    });
  }

  // The pill sits exactly over the "O": its ink box, measured from the font itself.
  var ruler = document.createElement("canvas").getContext("2d");
  // The "O"'s ink box is also the letters' cap box: the strips are cut from it.
  var cap = { top: 0, h: 0 };
  function fitPill() {
    var o = letters[CONFIG.pillLetter];
    var cs = getComputedStyle(o.spacer);
    var line = o.spacer.offsetHeight || parseFloat(cs.fontSize);
    cap = { top: line * 0.17, h: line * 0.72 }; // fallback when the font can't be measured
    if (!ruler) return;
    ruler.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
    var m = ruler.measureText("O");
    if (!m.fontBoundingBoxAscent) return;
    var baseline = (line - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    cap = { top: baseline - m.actualBoundingBoxAscent, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent };
    o.pill.style.top = cap.top.toFixed(2) + "px";
    o.pill.style.height = cap.h.toFixed(2) + "px";
  }

  function measure() {
    fitPill();
    letters.forEach(function (l) {
      l.w = l.spacer.offsetWidth;
      l.h = l.spacer.offsetHeight;
      l.x = l.el.offsetLeft;
      // Fixed windows over the cap box (1px spare above and below for the round letters), in
      // whole pixels that overlap by 1px so no hairline shows between them.
      var boxTop = Math.floor(cap.top) - 1;
      var boxBottom = Math.ceil(cap.top + cap.h) + 1;
      l.strips.forEach(function (s, k) {
        var top = Math.round(boxTop + k * (boxBottom - boxTop) / N);
        var bottom = Math.round(boxTop + (k + 1) * (boxBottom - boxTop) / N);
        s.style.top = top + "px";
        s.style.height = (bottom - top + (k < N - 1 ? 1 : 0)) + "px";
        s.firstChild.style.top = (-top) + "px";
      });
    });
  }

  // ── State ────────────────────────────────────────────────────────────────────────────────
  var from = scramble();
  var to = scramble();
  var loop = 0;
  var t = 0;               // ms into the current loop
  var last = 0;
  var progress = null;     // null: the timed loop; 0–1: real progress
  var exitAt = -1;         // ms timestamp the exit started
  var reducedForced = null;
  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function reduced() { return reducedForced !== null ? reducedForced : !!(mq && mq.matches); }

  function setCaption(text) {
    caption.textContent = "";
    text.split(" ").forEach(function (w) {
      var s = document.createElement("span");
      s.textContent = w;
      caption.appendChild(s);
    });
  }
  setCaption(CONFIG.captions[0]);

  // ── One frame ────────────────────────────────────────────────────────────────────────────
  // Moves only the glyph inside its window; the window (the strip) stays put.
  function setGlyph(l, i, k, y, swap) {
    var g = l.strips[k].firstChild;
    var ch = swap ? CONFIG.word.charAt(i + swap) : CONFIG.word.charAt(i);
    if (g.textContent !== ch) g.textContent = ch;
    g.style.transform = "translate3d(0," + y.toFixed(2) + "px,0)";
  }

  function renderLoop() {
    var C = CONFIG, i, k, l;
    // The pill: in, stretch, fill, shrink, out.
    var pillIn = ease(span(t, C.pillInStart, C.pillInEnd)) * (1 - ease(span(t, C.pillOutStart, C.pillOutEnd)));
    var stretch = ease(span(t, C.stretchStart, C.stretchEnd)) * (1 - ease(span(t, C.shrinkStart, C.shrinkEnd)));
    var fillShare = progress === null ? ease(span(t, C.fillStart, C.fillEnd)) : progress;
    var o = letters[C.pillLetter];
    var extra = stretch * (C.pillStretch - 1) * o.w;

    for (i = 0; i < letters.length; i++) {
      l = letters[i];
      var delay = i * C.staggerMs;
      var assemble = ease(clamp01((t - delay) / (C.assembleEnd - (letters.length - 1) * C.staggerMs)));
      var out = ease(clamp01((t - C.scrambleStart - delay) / (C.scrambleEnd - C.scrambleStart - (letters.length - 1) * C.staggerMs)));
      var glyphOpacity = i === C.pillLetter ? 1 - pillIn : 1;
      // At rest the whole glyph shows instead of the strips, so the letter is one clean piece.
      var rest = assemble >= 1 && out <= 0;
      l.spacer.style.visibility = rest ? "visible" : "hidden";
      l.spacer.style.opacity = glyphOpacity;
      for (k = 0; k < N; k++) {
        var a = from[i][k], b = to[i][k];
        var y = (a.dy * (1 - assemble) + b.dy * out) * cap.h;
        // A swapped strip shows the neighbour's glyph while it is mostly scrambled.
        var swap = out > 0 ? (out > 0.5 ? b.dx : 0) : (assemble < 0.5 ? a.dx : 0);
        setGlyph(l, i, k, y, swap);
        l.strips[k].style.opacity = rest ? 0 : glyphOpacity;
      }
      l.el.style.transform = i > C.pillLetter ? "translate3d(" + extra.toFixed(2) + "px,0,0)" : "";
    }
    o.pill.style.opacity = pillIn;
    o.pill.style.width = (o.w + extra).toFixed(2) + "px";
    o.fill.style.width = (fillShare * 100).toFixed(2) + "%";

    // The caption, word by word: transparent → muted → full.
    var words = caption.children;
    var gone = 1 - span(t, C.captionOutStart, C.captionOutEnd);
    for (i = 0; i < words.length; i++) {
      var start = C.captionStart + i * C.captionWordMs;
      var seen = span(t, start, start + C.captionStepMs);
      var full = t >= start + C.captionStepMs * 2;
      words[i].style.opacity = (seen * gone).toFixed(3);
      words[i].style.color = full ? "var(--fg)" : "var(--muted)";
    }
  }

  function renderReduced(now) {
    letters.forEach(function (l) {
      l.el.style.transform = "";
      l.spacer.style.visibility = "visible";
      l.spacer.style.opacity = 1;
      l.strips.forEach(function (s) { s.style.opacity = 0; });
      if (l.pill) l.pill.style.opacity = 0;
    });
    var share = progress === null ? ((now % 3000) / 3000) : progress;
    barFill.style.width = (share * 100).toFixed(2) + "%";
    var words = caption.children;
    for (var i = 0; i < words.length; i++) { words[i].style.opacity = 1; words[i].style.color = "var(--fg)"; }
  }

  function renderExit(now) {
    var C = CONFIG;
    var e = now - exitAt;
    var slice = ease(clamp01(e / C.exitSliceMs));
    letters.forEach(function (l) {
      l.spacer.style.visibility = "hidden";
      l.strips.forEach(function (s, k) {
        var dir = k % 2 === 0 ? -1 : 1;
        setGlyph(l, letters.indexOf(l), k, dir * slice * 0.6 * cap.h, 0);
        s.style.opacity = (1 - slice).toFixed(3);
      });
      if (l.pill) l.pill.style.opacity = Math.min(parseFloat(l.pill.style.opacity || "0"), 1 - slice);
    });
    caption.style.opacity = (1 - slice).toFixed(3);
    bar.style.opacity = (1 - slice).toFixed(3);
    var iconIn = ease(clamp01((e - C.exitSliceMs) / C.exitIconInMs));
    var iconOut = ease(clamp01((e - C.exitSliceMs - C.exitIconInMs) / C.exitIconOutMs));
    icon.style.opacity = (iconIn * (1 - iconOut)).toFixed(3);
    icon.style.transform = "scale(" + (0.6 + 0.4 * iconIn + 0.12 * iconOut).toFixed(4) + ")";
    if (e >= C.exitSliceMs + C.exitIconInMs + C.exitIconOutMs) {
      exitAt = -1;
      window.dispatchEvent(new CustomEvent("prepora-loader:finish"));
      return false;
    }
    return true;
  }

  function frame(now) {
    var dt = last ? Math.min(now - last, 64) : 0;
    last = now;
    var isReduced = reduced();
    root.classList.toggle("reduced", isReduced);
    if (exitAt >= 0) {
      if (!renderExit(now)) return; // finished: stop until reset()
    } else if (isReduced) {
      renderReduced(now);
    } else {
      // With real progress below 1, hold at the open pill until it's done.
      var hold = progress !== null && progress < 1 && t >= CONFIG.stretchEnd && t < CONFIG.shrinkStart;
      if (!hold) t += dt;
      if (progress !== null && progress < 1 && t > CONFIG.stretchEnd && t < CONFIG.shrinkStart) t = CONFIG.stretchEnd;
      if (t >= CONFIG.loopMs) {
        t -= CONFIG.loopMs;
        loop++;
        from = to;
        to = scramble();
        setCaption(CONFIG.captions[loop % CONFIG.captions.length]);
      }
      renderLoop();
    }
    requestAnimationFrame(frame);
  }

  function reset() {
    exitAt = -1; t = 0; last = 0; loop = 0;
    from = scramble(); to = scramble();
    caption.style.opacity = 1; bar.style.opacity = 1;
    icon.style.opacity = 0; icon.style.transform = "scale(0.6)";
    setCaption(CONFIG.captions[0]);
    requestAnimationFrame(frame);
  }

  window.PreporaLoader = {
    config: CONFIG,
    setProgress: function (p) { progress = p === null || p === undefined ? null : clamp01(Number(p)); },
    finish: function () { if (exitAt < 0) exitAt = performance.now(); },
    reset: reset,
    setTheme: function (theme) { if (theme) document.documentElement.setAttribute("data-theme", theme); else document.documentElement.removeAttribute("data-theme"); },
    setReducedMotion: function (v) { reducedForced = v === null || v === undefined ? null : !!v; }
  };

  // Embedded (an iframe in the app): the iframe's data-theme="app" follows the app's light or
  // dark mode (the html "dark" class, or the stored choice before the app has set it), and
  // data-transparent drops the background so the page shows through.
  try {
    var host = window.frameElement;
    if (host) {
      if (host.hasAttribute("data-transparent")) document.documentElement.classList.add("transparent");
      var want = host.getAttribute("data-theme");
      if (want === "app") {
        var stored = null;
        try { stored = localStorage.getItem("prepora:theme"); } catch (e) {}
        var dark = parent.document.documentElement.classList.contains("dark") || stored === "dark" ||
          (stored === "system" && !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches));
        want = dark ? "dark" : "light";
      }
      if (want === "dark" || want === "light") window.PreporaLoader.setTheme(want);
    }
  } catch (e) {}

  // Start once the fonts are in, so the strips are measured on the real glyphs.
  var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  ready.then(function () { measure(); requestAnimationFrame(frame); });
  window.addEventListener("resize", measure);

  // ── ?demo=1: controls ────────────────────────────────────────────────────────────────────
  if (/[?&]demo=1\b/.test(location.search)) {
    var demo = document.getElementById("demo");
    var out = document.getElementById("demo-out");
    demo.classList.add("on");
    var timer = null;
    function press(act) {
      Array.prototype.forEach.call(demo.querySelectorAll("[data-act=loop],[data-act=load]"), function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-act") === act));
      });
    }
    window.addEventListener("prepora-loader:finish", function () {
      out.textContent = "Finished: into the app";
      setTimeout(function () { PreporaLoader.setProgress(null); PreporaLoader.reset(); press("loop"); out.textContent = "Looping"; }, 1200);
    });
    demo.addEventListener("click", function (ev) {
      var btn = ev.target.closest("button");
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      if (act === "loop") {
        clearInterval(timer); PreporaLoader.setProgress(null); press("loop"); out.textContent = "Looping";
      } else if (act === "load") {
        clearInterval(timer); press("load");
        var p = 0;
        PreporaLoader.setProgress(0);
        timer = setInterval(function () {
          p = Math.min(1, p + Math.random() * 0.08);
          PreporaLoader.setProgress(p);
          out.textContent = "Loading " + Math.round(p * 100) + "%";
          if (p >= 1) { clearInterval(timer); setTimeout(PreporaLoader.finish, 500); }
        }, 180);
      } else if (act === "finish") {
        clearInterval(timer); PreporaLoader.setProgress(1); PreporaLoader.finish();
      } else if (act === "theme") {
        var dark = document.documentElement.getAttribute("data-theme") === "dark";
        PreporaLoader.setTheme(dark ? "light" : "dark");
      } else if (act === "reduced") {
        var on = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", String(on));
        PreporaLoader.setReducedMotion(on);
      }
    });
  }
})();
</script>
</body>
</html>
`;
