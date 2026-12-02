"use client";

import { useState, useTransition } from "react";
import { toast } from "@prepora/ui/components/sonner";
import { type NotificationPrefs, updateNotificationPref } from "@/lib/account-actions";

// Settings → Notifications (M11-F5): two email preferences, each saved the moment it's switched.

const ITEMS: { key: keyof NotificationPrefs; title: string; text: string }[] = [
  { key: "email_study_reminders", title: "Study reminders", text: "A nudge when you haven't practised for a few days, and as your exam date gets close." },
  { key: "email_product_news", title: "News and offers", text: "New features, new tests and the occasional discount." },
];

export function SettingsNotifications({ initial }: { initial: NotificationPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [pending, start] = useTransition();

  const toggle = (key: keyof NotificationPrefs) => {
    const value = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: value }));
    start(async () => {
      const r = await updateNotificationPref(key, value);
      if (!r.ok) {
        setPrefs((p) => ({ ...p, [key]: !value }));
        toast.error(r.message);
      }
    });
  };

  return (
    <ul className="flex flex-col divide-y divide-foreground/5">
      {ITEMS.map((it) => (
        <li key={it.key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <span className="flex min-w-0 flex-col">
            <span className="font-medium" id={`${it.key}-label`}>
              {it.title}
            </span>
            <span className="text-sm text-muted-foreground">{it.text}</span>
          </span>
          <Switch checked={prefs[it.key]} onChange={() => toggle(it.key)} disabled={pending} labelledBy={`${it.key}-label`} testId={it.key} />
        </li>
      ))}
    </ul>
  );
}

function Switch({ checked, onChange, disabled, labelledBy, testId }: { checked: boolean; onChange: () => void; disabled?: boolean; labelledBy: string; testId: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      onClick={onChange}
      disabled={disabled}
      data-testid={testId}
      className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-70"
      style={{ background: checked ? "var(--primary)" : "var(--muted)" }}
    >
      <span
        aria-hidden
        className="size-6 rounded-full bg-white shadow-sm transition-transform"
        style={{ transform: checked ? "translateX(1.25rem)" : "translateX(0)" }}
      />
    </button>
  );
}
