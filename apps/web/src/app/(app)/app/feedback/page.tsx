import type { Metadata } from "next";
import { FeedbackForm } from "@/components/feedback/feedback-form";
import { getAccount } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "Send feedback" };

// M12-F3: "Send feedback" from the account menu. ?from= is the page the student came from.
export default async function FeedbackPage({ searchParams }: PageProps<"/app/feedback">) {
  const account = await getAccount();
  if (!account) return null; // the layout redirects first
  const from = (await searchParams).from;
  const page = typeof from === "string" && from.startsWith("/") ? from.slice(0, 300) : null;

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6 pb-16">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">Send feedback</h1>
        <p className="text-muted-foreground">Found a bug, or something felt off? Tell us. It goes straight to the Prepora team.</p>
      </div>
      <FeedbackForm userId={account.user.id} from={page} />
    </div>
  );
}
