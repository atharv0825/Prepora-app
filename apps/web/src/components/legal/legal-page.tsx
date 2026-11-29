import type { ReactNode } from "react";
import { POLICIES_UPDATED } from "@/lib/business";

/** Shared layout of the policy and contact pages: a narrow column of headings and text. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="container-page pt-28 pb-16 sm:pt-36 sm:pb-24">
      <div className="mx-auto flex max-w-2xl flex-col gap-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-h1">{title}</h1>
          <p className="text-sm text-muted-foreground">Last updated {POLICIES_UPDATED}</p>
        </header>
        {children}
      </div>
    </article>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 leading-relaxed [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
      <h2 className="text-h3">{title}</h2>
      {children}
    </section>
  );
}
