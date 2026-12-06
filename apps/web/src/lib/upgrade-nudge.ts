"use client";

import { useEffect, useSyncExternalStore } from "react";

// "Upgrade" nudges for Free students: the strip under the header and the card on the dashboard.
// Closing either hides both. The choice lives in memory only, so the nudges come back after
// HIDE_MS, or at once on a full page refresh (moving between pages keeps them closed).

export const UPGRADE_NUDGE_HIDE_MS = 30 * 60 * 1000;

let hiddenUntil = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hide both nudges for a while. */
export function dismissUpgradeNudge() {
  hiddenUntil = Date.now() + UPGRADE_NUDGE_HIDE_MS;
  notify();
}

/** Whether the nudges show now; re-renders when they're closed and when the pause ends. */
export function useUpgradeNudge(): boolean {
  const hidden = useSyncExternalStore(
    subscribe,
    () => hiddenUntil > Date.now(),
    () => false, // on the server: shown (the first render of a fresh page)
  );
  useEffect(() => {
    if (!hidden) return;
    const t = setTimeout(notify, Math.max(0, hiddenUntil - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [hidden]);
  return !hidden;
}
