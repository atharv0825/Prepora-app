"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button, buttonVariants } from "@prepora/ui/components/button";

// M11.5-F1: the student's referral link with Copy, WhatsApp and (where the phone has one) the
// system share sheet.

export function ShareLink({ link, message }: { link: string; message: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is selectable in the box.
    }
  };
  // Known only in the browser: checked after hydration so the server and first render agree.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setCanShare("share" in navigator), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-w-0 items-center gap-2 rounded-full border border-border bg-background py-1.5 pr-1.5 pl-4">
        <span className="min-w-0 flex-1 truncate font-mono text-sm select-all" data-testid="referral-link">
          {link}
        </span>
        <Button size="sm" onClick={() => void copy()} aria-live="polite">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <WhatsAppLogo /> Share on WhatsApp
        </a>
        {canShare && (
          <Button variant="outline" size="sm" onClick={() => void navigator.share({ text: message }).catch(() => {})}>
            <Share2 aria-hidden /> Share…
          </Button>
        )}
      </div>
    </div>
  );
}

/** The WhatsApp glyph in its brand green (lucide has no brand icons). */
function WhatsAppLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4" style={{ color: "#25D366" }} fill="currentColor">
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.65-2.05-.17-.3-.02-.46.13-.6.14-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.48.71.31 1.27.49 1.7.63.71.23 1.36.2 1.88.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.43-9.43 2.52 0 4.89.98 6.67 2.77a9.36 9.36 0 0 1 2.76 6.67c0 5.2-4.23 9.42-9.43 9.42m8.02-17.45A11.27 11.27 0 0 0 12.04.75C5.8.75.72 5.83.72 12.07c0 2 .52 3.94 1.51 5.65L.62 23.6l6.02-1.58a11.3 11.3 0 0 0 5.4 1.38h.01c6.24 0 11.32-5.08 11.32-11.32 0-3.03-1.18-5.87-3.32-8.01" />
    </svg>
  );
}
