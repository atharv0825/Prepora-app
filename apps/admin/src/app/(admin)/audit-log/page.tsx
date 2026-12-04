import type { Metadata } from "next";
import Link from "next/link";
import { FileClock } from "lucide-react";
import { AuditLogPage as AuditLogPageSchema } from "@prepora/shared/api/app-config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log" };

// M11-A1: every admin change (audit_log, written by the admin_* functions), newest first. Filter by
// area and by admin; "Older" pages back. The filters live in the URL, so a view can be shared.

const PAGE = 50;
const UUID = /^[0-9a-f-]{36}$/i;
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

/** The details as short "key: value" lines (before → after for changes). */
function detailLines(details: Record<string, unknown>): string[] {
  return Object.entries(details)
    .slice(0, 8)
    .map(([k, v]) => {
      if (v && typeof v === "object" && "from" in (v as object) && "to" in (v as object)) {
        const c = v as { from: unknown; to: unknown };
        return `${k}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}`;
      }
      const text = typeof v === "string" ? v : JSON.stringify(v);
      return `${k}: ${text.length > 120 ? `${text.slice(0, 120)}…` : text}`;
    });
}

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const entity = typeof sp.entity === "string" && /^[a-z_]{1,40}$/.test(sp.entity) ? sp.entity : null;
  const admin = typeof sp.admin === "string" && UUID.test(sp.admin) ? sp.admin : null;
  const before = typeof sp.before === "string" && /^\d{1,18}$/.test(sp.before) ? Number(sp.before) : null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_audit_log", {
    p_entity: entity ?? (null as unknown as string),
    p_admin_id: admin ?? (null as unknown as string),
    p_before: before ?? (null as unknown as number),
    p_limit: PAGE,
  });
  const parsed = error ? null : AuditLogPageSchema.safeParse(data);
  if (!parsed?.success) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Audit log</h1>
        <p className="text-muted-foreground">{error?.code === "42501" ? "Only admins can read the audit log." : "The audit log couldn't be loaded just now."}</p>
      </div>
    );
  }
  const { entries, entities, admins } = parsed.data;
  const link = (p: { entity?: string | null; admin?: string | null; before?: number | null }) => {
    const q = new URLSearchParams();
    if (p.entity) q.set("entity", p.entity);
    if (p.admin) q.set("admin", p.admin);
    if (p.before) q.set("before", String(p.before));
    const s = q.toString();
    return s ? `/audit-log?${s}` : "/audit-log";
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <FileClock className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Audit log</h1>
          <p className="mt-1 text-muted-foreground">Who changed what, and when. Entries can&apos;t be edited or deleted.</p>
        </div>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3" data-testid="audit-filters">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Area</span>
          <select name="entity" defaultValue={entity ?? ""} className="h-9 rounded-md border border-input bg-background px-3">
            <option value="">Everything</option>
            {entities.map((e) => (
              <option key={e} value={e}>
                {e.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Admin</span>
          <select name="admin" defaultValue={admin ?? ""} className="h-9 rounded-md border border-input bg-background px-3">
            <option value="">Anyone</option>
            {admins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name ?? a.id}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-9 cursor-pointer rounded-full border border-border px-4 text-sm font-medium hover:bg-muted">
          Filter
        </button>
        {(entity || admin) && (
          <Link href="/audit-log" className="h-9 content-center text-sm underline underline-offset-4">
            Clear
          </Link>
        )}
      </form>

      {entries.length === 0 ? (
        <p className="text-muted-foreground">Nothing here.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-border rounded-2xl border border-border" data-testid="audit-entries">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 p-4 text-sm sm:flex-row sm:gap-6">
              <div className="flex shrink-0 flex-col sm:w-56">
                <span className="font-medium">{e.action.replace(".", " · ").replaceAll("_", " ")}</span>
                <span className="text-xs text-muted-foreground">{when(e.at)}</span>
                <span className="text-xs text-muted-foreground">by {e.admin_name ?? "a deleted admin"}</span>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                {e.entity_id && (
                  <span className="truncate text-xs text-muted-foreground">
                    {e.entity} {e.entity_id}
                  </span>
                )}
                {detailLines(e.details).map((l) => (
                  <code key={l} className="truncate text-xs">
                    {l}
                  </code>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="flex gap-3">
        {before && (
          <Link href={link({ entity, admin })} className="text-sm underline underline-offset-4">
            Newest
          </Link>
        )}
        {entries.length === PAGE && (
          <Link href={link({ entity, admin, before: entries[entries.length - 1]!.id })} className="text-sm underline underline-offset-4">
            Older
          </Link>
        )}
      </div>
    </div>
  );
}
