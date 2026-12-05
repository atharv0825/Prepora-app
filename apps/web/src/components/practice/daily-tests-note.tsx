import Link from "next/link";
import { DailyTests, PLATINUM_DAILY_TESTS, type PracticeModule, dailyTestsLeft } from "@prepora/shared/api/daily-tests";
import { resetTimeText } from "@/lib/credits";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

const NOUN: Record<PracticeModule, string> = {
  reading: "Reading tests",
  listening: "Listening tests",
  writing: "Writing tests",
  speaking: "Speaking tests",
};

// M10-F1: paid plans' new full tests left today in this section (get_my_daily_tests, M10-B1).
// Nothing on Free (monthly allowances apply). At the limit: when more come back, and for Gold
// that Platinum gets 4 a day. Server component.
export async function DailyTestsNote({ module }: { module: PracticeModule }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_my_daily_tests");
  const parsed = DailyTests.safeParse(data);
  if (!parsed.success || !parsed.data.applies) return null;
  const today = parsed.data;
  const usage = today.modules.find((m) => m.module === module)!;
  // No daily limit outside Speaking (limit 0).
  if (usage.limit === 0) return null;
  const left = dailyTestsLeft(usage);
  const resets = resetTimeText(today.resets_at, today.timezone);
  const gold = usage.limit < PLATINUM_DAILY_TESTS;

  if (left > 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="daily-tests" data-left={left}>
        <span className="font-medium text-foreground tabular-nums">
          {left} of {usage.limit}
        </span>{" "}
        new full {usage.limit === 1 ? "test" : "tests"} left today · back to {usage.limit} at {resets}
      </p>
    );
  }
  return (
    <div role="status" className="flex flex-col gap-1 rounded-2xl border border-foreground/10 bg-secondary/60 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between" data-testid="daily-tests" data-left={0}>
      <p>
        <span className="font-medium">That&apos;s today&apos;s new {NOUN[module]}.</span> Tests you&apos;ve done before are still open. More from {resets}.
      </p>
      {gold && (
        <Link href={routes.upgrade} className="shrink-0 font-medium underline underline-offset-4">
          Platinum gets {PLATINUM_DAILY_TESTS} a day
        </Link>
      )}
    </div>
  );
}
