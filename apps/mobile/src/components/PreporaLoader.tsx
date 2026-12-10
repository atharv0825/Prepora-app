// The Prepora loading / splash animation (Expo + React Native, react-native-reanimated v3). The web
// twin is apps/web/src/lib/loader/prepora-loader-html.ts (the landing page intro); both run the same
// timeline, set in CONFIG below.
//
//   1. 0–0.9 s   each letter is cut into horizontal strips: fixed windows over its cap box that never
//                move. Inside each, the glyph is shifted up or down (clipped), then slides back into place.
//   2. 0.9–2.3 s the "O" becomes a 2px outline pill that stretches (pushing "RA" right), fills
//                green left → right, then shrinks back into the "O"
//   3. from 1 s  a caption reveals word by word (transparent → muted → full), rotating each loop
//   4. 2.4–3 s   the strips slide out to a new scrambled state, and it loops
//
// <PreporaLoader progress={0.4} onFinish={() => …} />
//   progress  0–1: the pill holds open, filled to it, until 1. Leave it out for the timed loop.
//   onFinish  called after the exit, which starts when progress reaches 1: the letters slice apart
//             and fade (400 ms), the green rounded-square "P" icon appears, grows slightly and fades.
// Reduced motion (system setting): the static wordmark over a simple green pill progress bar.
//
// Everything runs on the UI thread: one frame callback advances the clock, and each strip, the
// pill and the caption words derive their styles from it. Scrambles are a deterministic hash of
// (loop, letter, strip), so every loop has a new one without crossing to JS.
//
// Fonts: Hanken Grotesk, the project font. Load 800 and 500 in the app (@expo-google-fonts/hanken-grotesk
// HankenGrotesk_800ExtraBold, HankenGrotesk_500Medium) before showing this.

import { useEffect, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

// ── Settings ─────────────────────────────────────────────────────────────────────────────────
export const CONFIG = {
  word: "PREPORA",
  pillLetter: 4, // index of the "O"
  strips: 4, // horizontal strips per letter (3–4 reads best)
  loopMs: 3000,
  staggerMs: 40, // per letter
  ease: [0.65, 0, 0.35, 1] as const, // cubic-bezier
  scrambleMin: 0, // the glyph's offset inside a strip (± 0–100 %), as a share of the cap height
  scrambleMax: 1.0,
  // Timeline, ms into each loop.
  assembleEnd: 900,
  pillInStart: 900,
  pillInEnd: 1100,
  stretchStart: 1100,
  stretchEnd: 1500,
  fillStart: 1100,
  fillEnd: 2000,
  shrinkStart: 2000,
  shrinkEnd: 2300,
  pillOutStart: 2200,
  pillOutEnd: 2300,
  captionStart: 1000,
  captionWordMs: 100,
  captionStepMs: 120,
  captionOutStart: 2400,
  captionOutEnd: 2600,
  scrambleStart: 2400,
  scrambleEnd: 3000,
  pillStretch: 2.6, // the pill's widest, in "O" widths
  pillTop: 0.17, // the pill against the letter box (the "O" of Hanken Grotesk 800)
  pillHeight: 0.72,
  exitSliceMs: 400,
  exitIconInMs: 250,
  exitIconOutMs: 350,
  fontSize: 56,
  captions: ["Preparing your practice test", "Loading listening audio", "Scoring your answer", "Almost ready"],
  colors: {
    dark: { bg: "#0A0A0A", fg: "#FFFFFF", muted: "#A3A3A3" },
    light: { bg: "#FFFFFF", fg: "#0A0A0A", muted: "#525252" },
    accent: "#12A66A",
  },
  fonts: { word: "HankenGrotesk_800ExtraBold", caption: "HankenGrotesk_500Medium" }, // the project font
};

type Theme = "dark" | "light";
type Metric = { x: number; w: number; h: number };

export type PreporaLoaderProps = {
  /** 0–1: real progress (the pill holds open until 1). Omit for the timed loop. */
  progress?: number;
  /** Called once the exit has played (it starts when progress reaches 1). */
  onFinish?: () => void;
  theme?: Theme;
  captions?: string[];
  strips?: number;
  fontSize?: number;
  wordFont?: string;
  captionFont?: string;
};

const ease = Easing.bezierFn(CONFIG.ease[0], CONFIG.ease[1], CONFIG.ease[2], CONFIG.ease[3]);
const EXIT_TOTAL = CONFIG.exitSliceMs + CONFIG.exitIconInMs + CONFIG.exitIconOutMs;

function clamp01(v: number) {
  "worklet";
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function span(t: number, from: number, to: number) {
  "worklet";
  return clamp01((t - from) / (to - from));
}
/** A stable pseudo-random number in [0, 1) for (loop, letter, strip, salt). */
function hash(loop: number, i: number, k: number, salt: number) {
  "worklet";
  const s = Math.sin(loop * 127.1 + i * 311.7 + k * 74.7 + salt * 19.19) * 43758.5453;
  return s - Math.floor(s);
}
/** A strip's scrambled offset in loop `loop`: how far its glyph sits from place, in cap heights. */
function scrambled(loop: number, i: number, k: number) {
  "worklet";
  return (CONFIG.scrambleMin + hash(loop, i, k, 1) * (CONFIG.scrambleMax - CONFIG.scrambleMin)) * (hash(loop, i, k, 2) < 0.5 ? -1 : 1);
}

export function PreporaLoader({
  progress,
  onFinish,
  theme = "light",
  captions = CONFIG.captions,
  strips = CONFIG.strips,
  fontSize = CONFIG.fontSize,
  wordFont = CONFIG.fonts.word,
  captionFont = CONFIG.fonts.caption,
}: PreporaLoaderProps) {
  const reduced = useReducedMotion();
  const colors = CONFIG.colors[theme];
  const letters = useMemo(() => CONFIG.word.split(""), []);
  const [metrics, setMetrics] = useState<Metric[]>(() => letters.map(() => ({ x: 0, w: 0, h: 0 })));
  const [captionIndex, setCaptionIndex] = useState(0);
  const [finished, setFinished] = useState(false);

  const t = useSharedValue(0);
  const loop = useSharedValue(0);
  const exitT = useSharedValue(-1);
  const prog = useSharedValue(progress ?? -1);

  useEffect(() => {
    prog.value = progress ?? -1;
    if (progress !== undefined && progress >= 1 && exitT.value < 0) exitT.value = 0;
  }, [progress, prog, exitT]);

  const finish = () => {
    setFinished(true);
    onFinish?.();
  };

  useFrameCallback((frame) => {
    "worklet";
    const dt = Math.min(frame.timeSincePreviousFrame ?? 16, 64);
    if (exitT.value >= 0) {
      if (exitT.value < EXIT_TOTAL) {
        exitT.value = Math.min(EXIT_TOTAL, exitT.value + dt);
        if (exitT.value >= EXIT_TOTAL) runOnJS(finish)();
      }
      return;
    }
    const p = prog.value;
    const waiting = p >= 0 && p < 1;
    // With real progress below 1, hold at the open pill.
    if (!(waiting && t.value >= CONFIG.stretchEnd && t.value < CONFIG.shrinkStart)) t.value += dt;
    if (waiting && t.value > CONFIG.stretchEnd && t.value < CONFIG.shrinkStart) t.value = CONFIG.stretchEnd;
    if (t.value >= CONFIG.loopMs) {
      t.value -= CONFIG.loopMs;
      loop.value += 1;
    }
  }, !reduced);

  useAnimatedReaction(
    () => loop.value,
    (now, before) => {
      if (before !== null && now !== before) runOnJS(setCaptionIndex)(now % captions.length);
    },
  );

  const onLetterLayout = (i: number) => (e: LayoutChangeEvent) => {
    const { x, width, height } = e.nativeEvent.layout;
    setMetrics((m) => {
      if (m[i].x === x && m[i].w === width && m[i].h === height) return m;
      const next = m.slice();
      next[i] = { x, w: width, h: height };
      return next;
    });
  };

  const wordText = { fontFamily: wordFont, fontSize, lineHeight: fontSize, color: colors.fg, letterSpacing: -0.01 * fontSize };

  if (finished) return <View style={[styles.root, { backgroundColor: colors.bg }]} />;

  if (reduced) {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg }]} accessibilityRole="progressbar" accessibilityLabel="Loading Prepora">
        <Text style={wordText}>{CONFIG.word}</Text>
        <ReducedBar progress={progress} fontSize={fontSize} fg={colors.fg} onDone={progress !== undefined && progress >= 1 ? finish : undefined} />
        <Text style={[styles.caption, { fontFamily: captionFont, color: colors.fg }]}>{captions[0]}</Text>
      </View>
    );
  }

  const o = metrics[CONFIG.pillLetter];
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} accessibilityRole="progressbar" accessibilityLabel="Loading Prepora">
      <View style={styles.word}>
        {letters.map((ch, i) => (
          <Letter
            key={i}
            i={i}
            ch={ch}
            strips={strips}
            metrics={metrics}
            pillW={o.w}
            t={t}
            loop={loop}
            exitT={exitT}
            prog={prog}
            textStyle={wordText}
            fg={colors.fg}
            onLayout={onLetterLayout(i)}
          />
        ))}
      </View>
      <Caption key={captionIndex} text={captions[captionIndex]} t={t} exitT={exitT} font={captionFont} fg={colors.fg} muted={colors.muted} />
      <ExitIcon exitT={exitT} font={wordFont} />
    </View>
  );
}

// ── A letter: N strips over an invisible spacer; the "O" also holds the pill ─────────────────
function Letter(props: {
  i: number;
  ch: string;
  strips: number;
  metrics: Metric[];
  pillW: number;
  t: SharedValue<number>;
  loop: SharedValue<number>;
  exitT: SharedValue<number>;
  prog: SharedValue<number>;
  textStyle: object;
  fg: string;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const { i, ch, strips, metrics, pillW, t, exitT, textStyle, onLayout } = props;
  const isPill = i === CONFIG.pillLetter;
  const after = i > CONFIG.pillLetter;

  const shift = useAnimatedStyle(() => {
    if (!after) return {};
    const stretch = ease(span(t.value, CONFIG.stretchStart, CONFIG.stretchEnd)) * (1 - ease(span(t.value, CONFIG.shrinkStart, CONFIG.shrinkEnd)));
    return { transform: [{ translateX: exitT.value >= 0 ? 0 : stretch * (CONFIG.pillStretch - 1) * pillW }] };
  });

  return (
    <Animated.View style={shift} onLayout={onLayout}>
      <Text style={[textStyle, { opacity: 0 }]}>{ch}</Text>
      {Array.from({ length: strips }, (_, k) => (
        <Strip key={k} {...props} k={k} />
      ))}
      {isPill && <Pill {...props} />}
    </Animated.View>
  );
}

// A fixed window over one slice of the letter's cap box. It never moves: only the glyph inside it
// shifts up or down, clipped by the window, so the word stays one clean block.
function Strip({
  i,
  k,
  ch,
  strips,
  metrics,
  t,
  loop,
  exitT,
  textStyle,
}: {
  i: number;
  k: number;
  ch: string;
  strips: number;
  metrics: Metric[];
  t: SharedValue<number>;
  loop: SharedValue<number>;
  exitT: SharedValue<number>;
  textStyle: object;
}) {
  const m = metrics[i];
  const count = metrics.length;
  const capTop = Math.floor(m.h * CONFIG.pillTop) - 1;
  const capBottom = Math.ceil(m.h * (CONFIG.pillTop + CONFIG.pillHeight)) + 1;
  const top = Math.round(capTop + (k * (capBottom - capTop)) / strips);
  const bottom = Math.round(capTop + ((k + 1) * (capBottom - capTop)) / strips);
  const capH = m.h * CONFIG.pillHeight;

  const windowStyle = useAnimatedStyle(() => {
    if (exitT.value >= 0) return { opacity: 1 - ease(clamp01(exitT.value / CONFIG.exitSliceMs)) };
    const pillIn = ease(span(t.value, CONFIG.pillInStart, CONFIG.pillInEnd)) * (1 - ease(span(t.value, CONFIG.pillOutStart, CONFIG.pillOutEnd)));
    return { opacity: i === CONFIG.pillLetter ? 1 - pillIn : 1 };
  });

  const glyphStyle = useAnimatedStyle(() => {
    if (exitT.value >= 0) {
      const slice = ease(clamp01(exitT.value / CONFIG.exitSliceMs));
      return { transform: [{ translateY: (k % 2 === 0 ? -1 : 1) * slice * 0.6 * capH }] };
    }
    const time = t.value;
    const delay = i * CONFIG.staggerMs;
    const assemble = ease(clamp01((time - delay) / (CONFIG.assembleEnd - (count - 1) * CONFIG.staggerMs)));
    const out = ease(clamp01((time - CONFIG.scrambleStart - delay) / (CONFIG.scrambleEnd - CONFIG.scrambleStart - (count - 1) * CONFIG.staggerMs)));
    const a = scrambled(loop.value, i, k);
    const b = scrambled(loop.value + 1, i, k);
    return { transform: [{ translateY: (a * (1 - assemble) + b * out) * capH }] };
  });

  return (
    <Animated.View style={[styles.strip, { top, height: bottom - top + (k < strips - 1 ? 1 : 0) }, windowStyle]}>
      <Animated.Text style={[textStyle, { position: "absolute", left: 0, top: -top }, glyphStyle]}>{ch}</Animated.Text>
    </Animated.View>
  );
}

function Pill({ metrics, t, exitT, prog, fg }: { metrics: Metric[]; t: SharedValue<number>; exitT: SharedValue<number>; prog: SharedValue<number>; fg: string }) {
  const m = metrics[CONFIG.pillLetter];
  const box = useAnimatedStyle(() => {
    const time = t.value;
    const pillIn = ease(span(time, CONFIG.pillInStart, CONFIG.pillInEnd)) * (1 - ease(span(time, CONFIG.pillOutStart, CONFIG.pillOutEnd)));
    const stretch = ease(span(time, CONFIG.stretchStart, CONFIG.stretchEnd)) * (1 - ease(span(time, CONFIG.shrinkStart, CONFIG.shrinkEnd)));
    const fadeOut = exitT.value >= 0 ? 1 - clamp01(exitT.value / CONFIG.exitSliceMs) : 1;
    return { opacity: pillIn * fadeOut, width: m.w + stretch * (CONFIG.pillStretch - 1) * m.w };
  });
  const fill = useAnimatedStyle(() => {
    const share = prog.value >= 0 ? prog.value : ease(span(t.value, CONFIG.fillStart, CONFIG.fillEnd));
    return { width: `${share * 100}%` };
  });
  return (
    <Animated.View style={[styles.pill, { top: m.h * CONFIG.pillTop, height: m.h * CONFIG.pillHeight, borderColor: fg }, box]}>
      <Animated.View style={[styles.fill, fill]} />
    </Animated.View>
  );
}

// ── The caption: word by word, transparent → muted → full ───────────────────────────────────
function Caption({ text, t, exitT, font, fg, muted }: { text: string; t: SharedValue<number>; exitT: SharedValue<number>; font: string; fg: string; muted: string }) {
  const words = text.split(" ");
  return (
    <View style={styles.captionRow}>
      {words.map((w, i) => (
        <CaptionWord key={i} i={i} word={w} t={t} exitT={exitT} font={font} fg={fg} muted={muted} />
      ))}
    </View>
  );
}

function CaptionWord({ i, word, t, exitT, font, fg, muted }: { i: number; word: string; t: SharedValue<number>; exitT: SharedValue<number>; font: string; fg: string; muted: string }) {
  const style = useAnimatedStyle(() => {
    const start = CONFIG.captionStart + i * CONFIG.captionWordMs;
    const seen = span(t.value, start, start + CONFIG.captionStepMs);
    const full = span(t.value, start + CONFIG.captionStepMs, start + CONFIG.captionStepMs * 2);
    const gone = exitT.value >= 0 ? 1 - clamp01(exitT.value / CONFIG.exitSliceMs) : 1 - span(t.value, CONFIG.captionOutStart, CONFIG.captionOutEnd);
    return { opacity: seen * gone, color: interpolateColor(full, [0, 1], [muted, fg]) };
  });
  return <Animated.Text style={[styles.caption, { fontFamily: font }, style]}>{word}</Animated.Text>;
}

// ── The exit: the app icon appears, grows slightly and fades ─────────────────────────────────
function ExitIcon({ exitT, font }: { exitT: SharedValue<number>; font: string }) {
  const style = useAnimatedStyle(() => {
    const e = exitT.value;
    if (e < 0) return { opacity: 0, transform: [{ scale: 0.6 }] };
    const inP = ease(clamp01((e - CONFIG.exitSliceMs) / CONFIG.exitIconInMs));
    const outP = ease(clamp01((e - CONFIG.exitSliceMs - CONFIG.exitIconInMs) / CONFIG.exitIconOutMs));
    return { opacity: inP * (1 - outP), transform: [{ scale: 0.6 + 0.4 * inP + 0.12 * outP }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.icon, style]}>
      <Text style={[styles.iconP, { fontFamily: font }]}>P</Text>
    </Animated.View>
  );
}

// ── Reduced motion: a plain pill progress bar ────────────────────────────────────────────────
function ReducedBar({ progress, fontSize, fg, onDone }: { progress?: number; fontSize: number; fg: string; onDone?: () => void }) {
  const share = useSharedValue(progress ?? 0);
  useEffect(() => {
    if (progress === undefined) share.value = withRepeat(withTiming(1, { duration: CONFIG.loopMs, easing: Easing.linear }), -1, false);
    else share.value = progress;
  }, [progress, share]);
  useEffect(() => {
    if (!onDone) return;
    const id = setTimeout(onDone, 200);
    return () => clearTimeout(id);
  }, [onDone]);
  const fill = useAnimatedStyle(() => ({ width: `${share.value * 100}%` }));
  return (
    <View style={[styles.bar, { width: fontSize * 3.2, borderColor: fg }]}>
      <Animated.View style={[styles.fill, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 18 },
  word: { flexDirection: "row" },
  strip: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  pill: { position: "absolute", left: 0, borderWidth: 2, borderRadius: 999, overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: CONFIG.colors.accent },
  captionRow: { flexDirection: "row", gap: 4, minHeight: 18 },
  caption: { fontSize: 13, lineHeight: 18 },
  bar: { height: 8, borderWidth: 2, borderRadius: 999, overflow: "hidden" },
  icon: { position: "absolute", width: 96, height: 96, borderRadius: 24, backgroundColor: CONFIG.colors.accent, alignItems: "center", justifyContent: "center" },
  iconP: { color: "#FFFFFF", fontSize: 72, lineHeight: 80 },
});
