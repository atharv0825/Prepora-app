import type { Metadata } from "next";
import { Settings } from "lucide-react";
import { ConfigForm } from "@/components/config-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Config" };

// M11-A1: maintenance mode, the announcement banner and beta mode. The whole row comes from
// admin_get_app_config() (admins only), so the banner text is there even while the banner is off.
export default async function ConfigPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_get_app_config");
  if (error) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Config</h1>
        <p className="text-muted-foreground">{error.code === "42501" ? "Only admins can change the config." : "The config couldn't be loaded just now."}</p>
      </div>
    );
  }
  const v = data as {
    maintenance_mode: boolean;
    maintenance_message: string;
    banner_active: boolean;
    banner_text: string;
    banner_tone: "info" | "warning";
    beta_mode: boolean;
  };

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <Settings className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Config</h1>
          <p className="mt-1 text-muted-foreground">Switches that change the student app for everyone. Every change is in the audit log.</p>
        </div>
      </div>
      <ConfigForm values={v} />
    </div>
  );
}
