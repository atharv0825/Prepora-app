import "server-only";
import { cache } from "react";
import { AppAccess, AppConfig } from "@prepora/shared/api/app-config";
import { createClient } from "@/lib/supabase/server";

// M11-A1: the app config (maintenance, banner, beta mode) and the signed-in student's access.
// Cached per request; on any error the app stays open (null), so a config hiccup never locks
// students out.

export const getAppConfig = cache(async (): Promise<AppConfig | null> => {
  try {
    const { data, error } = await (await createClient()).rpc("get_app_config");
    if (error) throw error;
    return AppConfig.parse(data);
  } catch (err) {
    console.warn("get_app_config failed", err);
    return null;
  }
});

export const getMyAppAccess = cache(async (): Promise<AppAccess | null> => {
  try {
    const { data, error } = await (await createClient()).rpc("get_my_app_access");
    if (error) throw error;
    return AppAccess.parse(data);
  } catch (err) {
    console.warn("get_my_app_access failed", err);
    return null;
  }
});
