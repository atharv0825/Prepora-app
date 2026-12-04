import type { CSSProperties } from "react";
import { AppGlow } from "@/components/layout/app-glow";
import "./loading-screen.css";

// Full-screen loading screen (route loading.tsx files): "Prepora" in green in the middle, its
// letters growing one after another, over the app's blurred green glow. Fixed over everything,
// so it also covers the header while a page loads.

const WORD = "Prepora";

export function LoadingScreen() {
  return (
    <div
      role="status"
      aria-label="Loading Prepora"
      className="fixed inset-0 isolate z-[60] flex flex-col overflow-hidden bg-background"
    >
      {/* isolate: the glow sits behind the word but above this screen's own background. */}
      <AppGlow strength={2.2} wander />
      <div className="flex flex-1 items-center justify-center px-4">
        <p
          aria-hidden
          className="loading-word font-heading text-4xl font-semibold tracking-[0.12em] select-none sm:text-5xl"
        >
          {WORD.split("").map((letter, i) => (
            <span key={i} className="loading-letter" style={{ "--i": i } as CSSProperties}>
              {letter}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
