"use client";

import { useEffect, useState } from "react";
import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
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
          <MessageCircle aria-hidden /> Share on WhatsApp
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
