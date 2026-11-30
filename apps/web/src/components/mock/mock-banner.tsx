import Link from "next/link";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

// M10-F3: while a mock test is in progress, every app page shows the way back to it (the
// sections are taken on their usual pages). Server component; one small query through RLS.
export async function MockBanner() {
  const supabase = await createClient();
  const { data } = await supabase.from("mock_tests").select("id").eq("status", "in_progress").maybeSingle();
  if (!data) return null;
  return (
    <div className="border-b border-foreground/5 bg-secondary/60" data-testid="mock-banner">
      <p className="container-page flex h-10 items-center justify-between gap-3 text-sm">
        <span>You have a mock test in progress.</span>
        <Link href={routes.mock} className="font-medium underline underline-offset-4">
          Back to the mock test
        </Link>
      </p>
    </div>
  );
}
