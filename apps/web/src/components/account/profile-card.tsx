import { initials } from "@/lib/account";
import { EditableName } from "./editable-name";

/** The profile page's first card: photo, name (editable) and email. */
export function ProfileCard({
  name,
  email,
  avatarUrl,
  canEdit,
}: {
  name: string;
  email: string | null;
  avatarUrl?: string | null;
  /** False until the profile row exists. */
  canEdit: boolean;
}) {
  return (
    <section aria-label="Your account" className="pf-card pf-account">
      <span className="pf-avatar">
        <span aria-hidden>{initials(name)}</span>
        {/* The Google photo covers the initials; if it fails to load, they show. */}
        {avatarUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- a remote Google avatar; images are unoptimized here anyway
          <img src={avatarUrl} alt="" referrerPolicy="no-referrer" />
        )}
      </span>

      <div className="flex w-full flex-col gap-1">
        <EditableName name={name} defaultValue={name === email ? "" : name} disabled={!canEdit} />
        {email && email !== name && <p className="text-sm break-all text-muted-foreground">{email}</p>}
        <p className="text-xs text-muted-foreground">Email from your Google account. It can&apos;t be changed here.</p>
      </div>
    </section>
  );
}
