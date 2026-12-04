import type { CSSProperties } from "react";
import { JourneyScene } from "@/components/landing/journey-scene";
import "./loading-screen.css";

// Full-screen loading screen (route loading.tsx files): "Prepora" in 3D green in the middle, its
// letters growing one after another, and the plane-to-campus cartoon across the full width at the
// bottom. Fixed over everything, so it also covers the header while a page loads.

const WORD = "Prepora";

export function LoadingScreen() {
  return (
    <div
      role="status"
      aria-label="Loading Prepora"
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-background"
    >
      <div className="flex flex-1 items-center justify-center px-4">
        <p
          aria-hidden
          className="loading-word font-heading text-6xl font-semibold tracking-tight select-none sm:text-8xl lg:text-9xl"
        >
          {WORD.split("").map((letter, i) => (
            <span key={i} className="loading-letter" style={{ "--i": i } as CSSProperties}>
              {letter}
            </span>
          ))}
        </p>
      </div>
      {/* The cartoon starts as the plane begins its descent, so it is in view at once; the strip
          below is its ground. On phones the empty sky on the left is cropped so the scene is
          a third bigger. */}
      <div className="w-full overflow-hidden">
        <JourneyScene
          decorative
          startMs={2600}
          className="-ml-[33%] block h-auto w-[133%] max-w-none sm:ml-0 sm:w-full"
        />
        <div className="min-h-3 bg-muted pb-[env(safe-area-inset-bottom)] sm:min-h-5" />
      </div>
    </div>
  );
}
