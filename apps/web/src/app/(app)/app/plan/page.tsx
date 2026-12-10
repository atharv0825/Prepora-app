import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

// The study plan page is gone (2026-12): there's no Plan in the student app any more. Old links
// and bookmarks land on the dashboard.
export default function PlanPage() {
  redirect(routes.app);
}
