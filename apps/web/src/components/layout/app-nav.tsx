"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@prepora/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@prepora/ui/components/dialog";
import { cn } from "@prepora/ui/lib/utils";
import { routes } from "@/lib/routes";

// Signed-in header navigation (M8.6): pill links, the current section in a dark pill, on wide
// screens. Below that, AppMobileNav: a menu button (top right) opening a sheet with the same links.

const items = [
  { label: "Plan", href: routes.plan },
  { label: "Dashboard", href: routes.app, exact: true },
  { label: "Reading", href: routes.reading },
  { label: "Listening", href: routes.listening },
  { label: "Writing", href: routes.writing },
  { label: "Speaking", href: routes.speaking },
  { label: "Mock test", href: routes.mock },
] as const;

function useIsActive() {
  const pathname = usePathname();
  return (item: (typeof items)[number]) =>
    "exact" in item ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppNav() {
  const isActive = useIsActive();
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center gap-1.5 rounded-full bg-muted p-1">
        {items.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-full px-4 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  active ? "bg-foreground font-medium text-background" : "text-foreground/75 hover:bg-card hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phones and tablets (below lg): the ☰ button at the top right opens a sheet with every section. */
export function AppMobileNav() {
  const [open, setOpen] = useState(false);
  const isActive = useIsActive();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" />}>
        <Menu />
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="sr-only">Menu</DialogTitle>
        <nav aria-label="Main" className="grid gap-1 pt-6">
          {items.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-xl px-3 py-3 font-heading text-2xl tracking-tight transition-colors hover:bg-accent",
                  active ? "bg-brand-foam text-foreground dark:bg-muted" : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </DialogContent>
    </Dialog>
  );
}
