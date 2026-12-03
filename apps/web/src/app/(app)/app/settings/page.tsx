import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount, ExportData } from "@/components/account/settings-data";
import { SettingsNotifications } from "@/components/account/settings-notifications";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { getAccount } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "Settings · Prepora", robots: { index: false } };

// Settings (M11-F5): email preferences, a copy of your data, and deleting the account (M11-B1).
// Name, photo and plan stay on the Profile page.

const card = "flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card/40 p-6 backdrop-blur-md sm:p-8";

export default async function SettingsPage() {
  const account = await getAccount();
  if (!account) return null;
  const supabase = await createClient();
  const [{ data: prefs }, { data: plans }] = await Promise.all([
    supabase.from("profiles").select("email_study_reminders, email_product_news").eq("id", account.user.id).maybeSingle(),
    supabase.from("subscriptions").select("id").eq("user_id", account.user.id).in("status", ["active", "past_due"]).limit(1),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-12">
      <h1 className="text-h2">Settings</h1>

      <section aria-labelledby="notifications-heading" className={card}>
        <div className="flex flex-col gap-1">
          <h2 id="notifications-heading" className="text-h3">
            Email notifications
          </h2>
          <p className="text-sm text-muted-foreground">Sent to {account.email}. You can change these any time.</p>
        </div>
        <SettingsNotifications
          initial={{ email_study_reminders: prefs?.email_study_reminders ?? true, email_product_news: prefs?.email_product_news ?? false }}
        />
      </section>

      <section aria-labelledby="export-heading" className={card}>
        <div className="flex flex-col gap-1">
          <h2 id="export-heading" className="text-h3">
            Your data
          </h2>
          <p className="text-sm text-muted-foreground">
            Download a copy of everything we store about you (profile, results, essays, transcripts, credits and payments) as a JSON file.
            See the{" "}
            <Link href={routes.privacy} className="underline underline-offset-4">
              privacy policy
            </Link>{" "}
            for how we use it.
          </p>
        </div>
        <ExportData />
      </section>

      <section aria-labelledby="delete-heading" className={card}>
        <div className="flex flex-col gap-1">
          <h2 id="delete-heading" className="text-h3">
            Delete your account
          </h2>
          <p className="text-sm text-muted-foreground">
            Removes your account and everything in it for good. Download your data first if you want to keep a copy.
          </p>
        </div>
        <DeleteAccount hasPlan={(plans?.length ?? 0) > 0} isAdmin={account.profile?.role === "admin"} />
      </section>
    </div>
  );
}
