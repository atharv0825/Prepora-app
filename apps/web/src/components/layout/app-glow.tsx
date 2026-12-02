// The soft blurred background on every signed-in page (like the voice examiner's start screen):
// several green glows behind the white page that drift very slowly. Purely decorative, behind
// everything, never catches clicks; prefers-reduced-motion stops the drift (globals base layer).

const css = `
@keyframes app-glow-a { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(6vw, 4vh) scale(1.1) } }
@keyframes app-glow-b { 0%,100% { transform: translate(0,0) scale(1.05) } 50% { transform: translate(-5vw, -6vh) scale(.95) } }
@keyframes app-glow-c { 0%,100% { transform: translate(0,0) scale(.95) } 50% { transform: translate(4vw, -5vh) scale(1.08) } }
`;

const GREEN = "63,196,140";
const TEAL = "55,145,138";
const MINT = "167,230,201";

// Position, size (vw × vh), colour, strength, drift.
const BLOBS: { at: React.CSSProperties; w: number; h: number; rgb: string; a: number; anim: string }[] = [
  { at: { left: "-10vw", top: "-12vh" }, w: 44, h: 46, rgb: GREEN, a: 0.3, anim: "app-glow-a 18s" },
  { at: { right: "-8vw", top: "-6vh" }, w: 32, h: 36, rgb: MINT, a: 0.35, anim: "app-glow-c 21s" },
  { at: { left: "38vw", top: "12vh" }, w: 26, h: 30, rgb: TEAL, a: 0.14, anim: "app-glow-b 24s" },
  { at: { right: "-12vw", top: "34vh" }, w: 40, h: 46, rgb: TEAL, a: 0.22, anim: "app-glow-b 22s" },
  { at: { left: "-8vw", top: "48vh" }, w: 34, h: 40, rgb: MINT, a: 0.32, anim: "app-glow-c 19s" },
  { at: { left: "26vw", bottom: "-18vh" }, w: 46, h: 42, rgb: MINT, a: 0.35, anim: "app-glow-a 26s reverse" },
  { at: { right: "8vw", bottom: "-10vh" }, w: 28, h: 32, rgb: GREEN, a: 0.24, anim: "app-glow-a 23s" },
];

export function AppGlow() {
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
            background: `radial-gradient(circle, rgba(${b.rgb},${b.a}), rgba(${b.rgb},0) 70%)`,
            animation: `${b.anim} ease-in-out infinite`,
          }}
        />
      ))}
    </div>
  );
}
