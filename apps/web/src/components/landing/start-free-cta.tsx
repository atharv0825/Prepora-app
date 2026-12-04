import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@prepora/ui/components/button";
import { cn } from "@prepora/ui/lib/utils";
import { routes } from "@/lib/routes";

// The landing page's main call to action: "Start free" → /signup. Which countries may sign up is
// set in admin (Countries); /signup sends visitors from a country that isn't open yet to the
// waitlist page (middleware country gate), so this one static button works for everyone.

export function StartFreeCta({ className, align = "start" }: { className?: string; align?: "start" | "center" }) {
  return (
    <div className={cn("flex flex-col gap-3", align === "center" ? "items-center" : "items-start", className)}>
      <Link href={routes.signup} className={buttonVariants({ size: "lg" })}>
        Start free <ArrowRight aria-hidden />
      </Link>
    </div>
  );
}
