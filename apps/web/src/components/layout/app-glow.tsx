// The soft blurred background on every signed-in page (like the voice examiner's start screen):
// several green glows behind the white page that drift very slowly. Purely decorative, behind
// everything, never catches clicks; prefers-reduced-motion stops the drift (globals base layer).

const css = `
@keyframes app-glow-a { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(10vw, 8vh) scale(1.15) } }
@keyframes app-glow-b { 0%,100% { transform: translate(0,0) scale(1.05) } 50% { transform: translate(-9vw, -10vh) scale(.9) } }
@keyframes app-glow-c { 0%,100% { transform: translate(0,0) scale(.95) } 50% { transform: translate(8vw, -9vh) scale(1.12) } }
@keyframes app-glow-w1 { 0%,100% { transform: translate(0,0) scale(1) } 20% { transform: translate(14vw,-10vh) scale(1.2) } 45% { transform: translate(-6vw,12vh) scale(.85) } 70% { transform: translate(10vw,16vh) scale(1.1) } 85% { transform: translate(-12vw,-4vh) scale(.95) } }
@keyframes app-glow-w2 { 0%,100% { transform: translate(0,0) scale(1.05) } 25% { transform: translate(-15vw,8vh) scale(.9) } 50% { transform: translate(8vw,-14vh) scale(1.2) } 75% { transform: translate(12vw,10vh) scale(.95) } }
@keyframes app-glow-w3 { 0%,100% { transform: translate(0,0) scale(.95) } 15% { transform: translate(9vw,13vh) scale(1.15) } 40% { transform: translate(-13vw,-8vh) scale(1) } 60% { transform: translate(5vw,-15vh) scale(.85) } 80% { transform: translate(-8vw,9vh) scale(1.2) } }
`;

const GREEN = "63,196,140";
const TEAL = "55,145,138";
const MINT = "167,230,201";

// Position, size (vw × vh), colour, strength, drift.
const BLOBS: { at: React.CSSProperties; w: number; h: number; rgb: string; a: number; anim: string }[] = [
  { at: { left: "-10vw", top: "-12vh" }, w: 44, h: 46, rgb: GREEN, a: 0.3, anim: "app-glow-a 12s" },
  { at: { right: "-8vw", top: "-6vh" }, w: 32, h: 36, rgb: MINT, a: 0.35, anim: "app-glow-c 14s" },
  { at: { left: "38vw", top: "12vh" }, w: 26, h: 30, rgb: TEAL, a: 0.14, anim: "app-glow-b 16s" },
  { at: { right: "-12vw", top: "34vh" }, w: 40, h: 46, rgb: TEAL, a: 0.22, anim: "app-glow-b 14s" },
  { at: { left: "-8vw", top: "48vh" }, w: 34, h: 40, rgb: MINT, a: 0.32, anim: "app-glow-c 12s" },
  { at: { left: "26vw", bottom: "-18vh" }, w: 46, h: 42, rgb: MINT, a: 0.35, anim: "app-glow-a 17s reverse" },
  { at: { right: "8vw", bottom: "-10vh" }, w: 28, h: 32, rgb: GREEN, a: 0.24, anim: "app-glow-a 15s" },
];

// Wander mode: per glow, the seconds for one path and a negative delay so each starts mid-path
// (fixed values, so the server and browser draw the same thing).
const WANDER = [
  { s: 7.5, d: -1.6 },
  { s: 9, d: -4.6 },
  { s: 6.5, d: -0.8 },
  { s: 9.5, d: -5.6 },
  { s: 7, d: -3.4 },
  { s: 8.5, d: -6.8 },
  { s: 6, d: -2.4 },
];

/**
 * `strength` multiplies how strong each glow is (1 = the app pages; the loading screen uses more).
 * `wander` gives each glow a faster, irregular path with its own starting point instead of the
 * slow, even drift (the loading screen).
 */
export function AppGlow({ strength = 1, wander = false }: { strength?: number; wander?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden dark:opacity-30">
      <style>{css}</style>
      {BLOBS.map((b, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            ...b.at,
            width: `${b.w}vw`,
            height: `${b.h}vh`,
            borderRadius: "9999px",
            filter: "blur(80px)",
            background: `radial-gradient(circle, rgba(${b.rgb},${Math.min(1, b.a * strength)}), rgba(${b.rgb},0) 70%)`,
            animation: wander
              ? `app-glow-w${(i % 3) + 1} ${WANDER[i]!.s}s ease-in-out ${WANDER[i]!.d}s infinite`
              : `${b.anim} ease-in-out infinite`,
          }}
        />
      ))}
    </div>
  );
}
