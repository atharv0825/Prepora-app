import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { MOCK_BANNER_COOKIE } from "@/lib/mock-banner";
import { MockBannerView } from "./mock-banner-view";

// M10-F3: while a mock test is in progress, every app page shows the way back to it (the
// sections are taken on their usual pages). Server component; one small query through RLS.
// Its ✕ hides it for that mock test (a cookie with the test's id), so there's no flash on the next page.
export async function MockBanner() {
  const supabase = await createClient();
  const { data } = await supabase.from("mock_tests").select("id").eq("status", "in_progress").maybeSingle();
  if (!data) return null;
  if ((await cookies()).get(MOCK_BANNER_COOKIE)?.value === data.id) return null;
  return <MockBannerView id={data.id} />;
}
