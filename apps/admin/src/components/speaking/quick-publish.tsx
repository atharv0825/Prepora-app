"use client";

import { useTransition } from "react";
import { Button } from "@prepora/ui/components/button";
import { toast } from "@prepora/ui/components/sonner";
import { setSpeakingTopicStatus } from "@/lib/speaking-actions";

/**
 * "Publish" straight from the Speaking list, for a draft or in-review topic. The server runs the
 * publish checklist again (setSpeakingTopicStatus); `blocked` is its first blocking problem, shown
 * on the disabled button so the list says why without opening the topic.
 */
export function QuickPublish({ topicId, title, blocked }: { topicId: string; title: string; blocked: string | null }) {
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
          const result = await setSpeakingTopicStatus(topicId, "published");
          if (result.ok) toast.success(`Published: ${title}`);
          else toast.error(result.message);
        })
      }
    >
      {pending ? "Publishing…" : "Publish"}
    </Button>
  );
}
