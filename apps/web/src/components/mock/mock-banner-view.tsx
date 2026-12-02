"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { routes } from "@/lib/routes";

import { MOCK_BANNER_COOKIE } from "@/lib/mock-banner";

/** The "mock test in progress" strip with its close button (hides it for this mock test). */
export function MockBannerView({ id }: { id: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const close = () => {
    document.cookie = `${MOCK_BANNER_COOKIE}=${id}; path=/app; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    setOpen(false);
  };
  return (
    <div className="border-b border-foreground/5 bg-secondary/60" data-testid="mock-banner">
      <div className="container-page flex h-10 items-center justify-between gap-3 text-sm">
        <span>You have a mock test in progress.</span>
        <span className="flex items-center gap-2">
          <Link href={routes.mock} className="font-medium underline underline-offset-4">
            Back to the mock test
          </Link>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="grid size-7 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="size-4" aria-hidden />
          </button>
        </span>
      </div>
    </div>
  );
}
