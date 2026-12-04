"use server";

import { revalidatePath } from "next/cache";
import { AppConfigUpdate } from "@prepora/shared/api/app-config";
import { createClient } from "@/lib/supabase/server";

// M11-A1: saving the app config. Validates, then calls the admin-only RPC with the admin's own
// session (is_admin(), change and audit in one transaction).

export type ConfigState = { ok: boolean; message: string; fieldErrors?: Record<string, string> };

export async function saveAppConfig(_prev: ConfigState, form: FormData): Promise<ConfigState> {
  const parsed = AppConfigUpdate.safeParse({
    maintenance_mode: form.get("maintenance_mode") === "on",
    maintenance_message: String(form.get("maintenance_message") ?? ""),
    banner_active: form.get("banner_active") === "on",
    banner_text: String(form.get("banner_text") ?? ""),
    banner_tone: String(form.get("banner_tone") ?? "info"),
    beta_mode: form.get("beta_mode") === "on",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, message: "Check the highlighted fields.", fieldErrors };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_app_config", { p: parsed.data });
  if (error) {
    console.error("admin_update_app_config failed", error.code, error.message);
    return { ok: false, message: error.code === "42501" ? "Only admins can do this." : "Couldn't save. Please try again." };
  }
  revalidatePath("/config");
  return { ok: true, message: "Config saved. Students see it on their next page." };
}
