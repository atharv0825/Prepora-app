"use client";

import { useTransition } from "react";
import { Button } from "@prepora/ui/components/button";
import { toast } from "@prepora/ui/components/sonner";
import { publishCardWithDiscussions, setSpeakingTopicStatus } from "@/lib/speaking-actions";

/**
 * "Publish" straight from the Speaking list, for a draft or in-review topic. The server runs the
 * publish checklist again (setSpeakingTopicStatus); `blocked` is its first blocking problem, shown
 * on the disabled button so the list says why without opening the topic. On a cue card with draft
 * Part 3 discussions (`part3`), it publishes those too ("Publish + Part 3").
 */
export function QuickPublish({ topicId, title, blocked, part3 = 0 }: { topicId: string; title: string; blocked: string | null; part3?: number }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      disabled={pending || Boolean(blocked)}
      title={blocked ?? undefined}
      aria-label={`Publish ${title}`}
      onClick={() =>
        start(async () => {
          const result = part3 ? await publishCardWithDiscussions(topicId) : await setSpeakingTopicStatus(topicId, "published");
          if (result.ok) toast.success(part3 ? `${title}: ${result.message}` : `Published: ${title}`);
          else toast.error(result.message);
        })
      }
    >
      {pending ? "Publishing…" : part3 ? "Publish + Part 3" : "Publish"}
    </Button>
  );
}
