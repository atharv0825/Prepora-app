// The soft blurred background on every signed-in page (like the voice examiner's start screen):
// a few large green glows behind the white page that drift very slowly. Purely decorative, behind
// everything, never catches clicks; prefers-reduced-motion stops the drift (globals base layer).

const css = `
@keyframes app-glow-a { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(6vw, 4vh) scale(1.1) } }
@keyframes app-glow-b { 0%,100% { transform: translate(0,0) scale(1.05) } 50% { transform: translate(-5vw, -6vh) scale(.95) } }
`;

const blob = (style: React.CSSProperties): React.CSSProperties => ({
  position: "absolute",
  borderRadius: "9999px",
  filter: "blur(90px)",
  ...style,
});

export function AppGlow() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden dark:opacity-30">
      <style>{css}</style>
      <div
        style={blob({
          left: "-10vw",
          top: "-12vh",
          width: "48vw",
          height: "48vh",
          background: "radial-gradient(circle, rgba(63,196,140,.30), rgba(63,196,140,0) 70%)",
          animation: "app-glow-a 18s ease-in-out infinite",
        })}
      />
      <div
        style={blob({
          right: "-12vw",
          top: "30vh",
          width: "44vw",
          height: "50vh",
          background: "radial-gradient(circle, rgba(55,145,138,.22), rgba(55,145,138,0) 70%)",
          animation: "app-glow-b 22s ease-in-out infinite",
        })}
      />
      <div
        style={blob({
          left: "20vw",
          bottom: "-20vh",
          width: "50vw",
          height: "45vh",
          background: "radial-gradient(circle, rgba(167,230,201,.35), rgba(167,230,201,0) 70%)",
          animation: "app-glow-a 26s ease-in-out infinite reverse",
        })}
      />
    </div>
  );
}
