// The live AI voice examiner as a small animated character (M10-F2 UI): a green examiner with a
// headset that bobs, blinks, waves and talks, with sound waves. Pure SVG + CSS;
// prefers-reduced-motion stops it (globals base layer).

const INK = "#08222b";
const GREEN = "#3fc48c";

const css = `
@keyframes lem-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-4px) } }
@keyframes lem-shadow { 0%,100% { transform: scaleX(1); opacity: .18 } 50% { transform: scaleX(.85); opacity: .1 } }
@keyframes lem-blink { 0%,92%,100% { transform: scaleY(1) } 95% { transform: scaleY(.1) } }
@keyframes lem-wave { 0%,100% { transform: rotate(-14deg) } 50% { transform: rotate(16deg) } }
@keyframes lem-talk { 0%,100% { transform: scaleY(.45) } 30% { transform: scaleY(1) } 60% { transform: scaleY(.6) } }
@keyframes lem-ring { 0% { opacity: 0; transform: scale(.7) } 40% { opacity: 1 } 100% { opacity: 0; transform: scale(1.15) } }
@keyframes lem-halo { 0%,100% { transform: scale(.92); opacity: .5 } 50% { transform: scale(1.04); opacity: .9 } }
.lem-fill { transform-box: fill-box; transform-origin: center }
.lem-bob { animation: lem-bob 2.4s ease-in-out infinite }
.lem-shadow { animation: lem-shadow 2.4s ease-in-out infinite }
.lem-blink { animation: lem-blink 4s ease-in-out infinite }
.lem-arm { transform-box: view-box; transform-origin: 32px 86px; animation: lem-wave 1.2s ease-in-out infinite }
.lem-talk { animation: lem-talk .6s ease-in-out infinite }
.lem-ring { transform-box: view-box; transform-origin: 98px 66px; animation: lem-ring 1.8s ease-out infinite }
.lem-halo { animation: lem-halo 2.4s ease-in-out infinite }
.group:hover .lem-arm { animation-duration: .5s }
`;

export function LiveExaminerMascot({ className }: { className?: string }) {
  return (
    <span className={`relative inline-block ${className ?? ""}`} aria-hidden>
      <style>{css}</style>
      <svg viewBox="0 0 128 128" className="size-full overflow-visible">
        <defs>
          <linearGradient id="lem-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#66d9a8" />
            <stop offset="1" stopColor="#2fae79" />
          </linearGradient>
        </defs>
        <circle className="lem-fill lem-halo" cx="62" cy="66" r="54" fill={GREEN} opacity=".12" />
        <ellipse className="lem-fill lem-shadow" cx="62" cy="118" rx="26" ry="4" fill={INK} />

        {/* sound waves from the examiner's mic */}
        {[0, 0.6, 1.2].map((d, i) => (
          <path
            key={i}
            className="lem-ring"
            style={{ animationDelay: `${d}s` }}
            d={`M${100 + i * 7} ${56 - i * 4}q${6 + i * 2} ${10 + i * 4} 0 ${20 + i * 8}`}
            stroke={GREEN}
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
          />
        ))}

        <g className="lem-bob">
          {/* waving arm (behind the body) */}
          <g className="lem-arm">
            <path d="M32 86 C18 82 9 70 8 54" stroke="#2fae79" strokeWidth="9" strokeLinecap="round" fill="none" />
            <circle cx="8" cy="48" r="7.5" fill="#66d9a8" stroke={INK} strokeOpacity=".15" strokeWidth="1.5" />
          </g>

          {/* body */}
          <path d="M62 24c23 0 36 16 36 40v20c0 13-8 22-21 22H47c-13 0-21-9-21-22V64c0-24 13-40 36-40z" fill="url(#lem-body)" stroke={INK} strokeOpacity=".12" strokeWidth="1.5" />
          <ellipse cx="50" cy="42" rx="11" ry="6" fill="#fff" opacity=".3" transform="rotate(-20 50 42)" />

          {/* headset */}
          <path d="M31 62c0-23 13-35 31-35s31 12 31 35" stroke={INK} strokeWidth="4" strokeLinecap="round" fill="none" />
          <rect x="24" y="55" width="11" height="17" rx="5.5" fill={INK} />
          <rect x="89" y="55" width="11" height="17" rx="5.5" fill={INK} />
          <path d="M94 70c0 13-7 18-17 18" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
          <circle cx="75" cy="88" r="4" fill={INK} />

          {/* face */}
          <g className="lem-fill lem-blink">
            <ellipse cx="52" cy="62" rx="4.5" ry="6" fill={INK} />
            <ellipse cx="72" cy="62" rx="4.5" ry="6" fill={INK} />
          </g>
          <circle cx="53.5" cy="59.5" r="1.6" fill="#fff" />
          <circle cx="73.5" cy="59.5" r="1.6" fill="#fff" />
          <ellipse cx="43" cy="72" rx="5" ry="3" fill="#ff7f98" opacity=".75" />
          <ellipse cx="81" cy="72" rx="5" ry="3" fill="#ff7f98" opacity=".75" />
          <ellipse className="lem-fill lem-talk" cx="62" cy="76" rx="5.5" ry="3.5" fill={INK} />
        </g>
      </svg>
    </span>
  );
}
