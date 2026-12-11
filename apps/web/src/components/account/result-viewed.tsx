"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";

/**
 * Renders nothing. On a Writing or Speaking result page (server-rendered), sends ai_result_viewed
 * once per page view: the activation funnel's "first AI result" step (M12-F4).
 */
export function ResultViewed({ module, band }: { module: "writing" | "speaking"; band: number | null }) {
  useEffect(() => {
    track("ai_result_viewed", { module, band });
  }, [module, band]);
  return null;
}
