import {
  BookOpen,
  Boxes,
  CalendarRange,
  CircleDollarSign,
  ClipboardCheck,
  ClipboardList,
  Coins,
  FileClock,
  Gauge,
  Globe,
  Headphones,
  ListChecks,
  type LucideIcon,
  Mic,
  PenLine,
  Receipt,
  ScrollText,
  Settings,
  Ticket,
  UserPlus,
  Users,
} from "lucide-react";

// Admin modules from Prepora_Implementation_Plan.md §6, with the milestone (plan.md) that
// builds each one. The sidebar, the module pages and the dashboard all read from here.

export type AdminModule = {
  slug: string;
  label: string;
  icon: LucideIcon;
  milestone: string;
  summary: string;
  features: string[];
  /** True once the module has its own page; the placeholder route ([section]) skips it. */
  built?: boolean;
};

export type NavGroup = { title: string; items: AdminModule[] };

export const dashboard: AdminModule = {
  slug: "dashboard",
  label: "Dashboard",
  icon: Gauge,
  milestone: "M11",
  built: true, // M11-A1: sign-ups by country, active students, conversions, MRR, AI cost
  summary: "Key numbers for the business at a glance.",
  features: [
    "Students and active students (did a scored practice)",
    "New sign-ups by country",
    "Paid conversions, MRR and money in this month by currency",
    "AI cost this month",
  ],
};

export const betaReview: AdminModule = {
  slug: "beta-review",
  label: "Beta review",
  icon: ClipboardCheck,
  milestone: "M12",
  built: true, // M12-A2: the weekly beta review's numbers on one page
  summary: "The weekly beta review: funnel, band accuracy, feedback, AI cost and revenue.",
  features: [
    "Invited → signed up → onboarded → first test → first AI result → paid",
    "Band accuracy per kind, with the thumbs-down answers",
    "Feedback notes with screenshots",
    "AI cost per active student and per credit, revenue and refunds",
  ],
};

export const navGroups: NavGroup[] = [
  { title: "Overview", items: [dashboard, betaReview] },
  {
    title: "Content",
    items: [
      {
        slug: "speaking",
        label: "Speaking",
        icon: Mic,
        milestone: "M7–M8",
        built: true, // M7-A1: Part 2 cue cards and linked Part 3 discussions; M8-A1: Part 1 question sets
        summary: "Part 1 question sets, Part 2 cue cards and linked Part 3 discussions.",
        features: [
          "Part 1 question sets",
          "Part 2 cue cards with bullet points",
          "Part 3 discussions linked to a Part 2 topic",
          "Draft → review → published workflow",
        ],
      },
      {
        slug: "writing",
        label: "Writing",
        icon: PenLine,
        milestone: "M6",
        built: true, // M6-A1: task manager (Task 1 Academic with image, Task 1 General, Task 2), publish
        summary: "Task 1 reports and letters, Task 2 essay prompts.",
        features: [
          "Academic Task 1 with chart image upload",
          "General Training Task 1 letters",
          "Task 2 essay prompts",
        ],
      },
      {
        slug: "reading",
        label: "Reading",
        icon: BookOpen,
        milestone: "M4",
        built: true, // M4-A1: builder (3 passages, 11 question types), preview, publish
        summary: "Build tests: 3 passages and all 11 question types.",
        features: [
          "Create a test → 3 passages → questions",
          "A form for each of the 11 question types",
          "Answer keys and explanations",
          "Minimum plan per test",
        ],
      },
      {
        slug: "listening",
        label: "Listening",
        icon: Headphones,
        milestone: "M5",
        built: true, // M5-A1: builder (4 sections, R2 audio, transcripts, labelling images)
        summary: "Build tests: 4 sections, audio upload, 40 questions.",
        features: [
          "4 sections with audio uploaded to R2",
          "40 questions incl. map/diagram labelling images",
          "Transcripts and accents",
          "Minimum plan per test",
        ],
      },
      {
        slug: "mock-tests",
        label: "Mock tests",
        icon: ListChecks,
        milestone: "M10",
        built: true, // 2026-12: staff-built mock tests (fixed content, Gold or Platinum)
        summary: "Full mock tests: a fixed Listening, Reading, Writing and Speaking, and which plan gets each.",
        features: [
          "Choose the Listening and Reading tests, Writing Task 1 and 2 and a Speaking cue card",
          "Gold (Gold and Platinum) or Platinum only",
          "Order on the student's page; publish when every part is published",
        ],
      },
      {
        slug: "study-plans",
        label: "Study plans",
        icon: CalendarRange,
        milestone: "M8.7",
        built: true, // M8.7-A1: templates, days and items, coverage, activate / deactivate
        summary: "The templates students' study plans are made from.",
        features: [
          "Create or edit a template: its days and each day's practice",
          "Coverage: every module and kind at least once",
          "Activate or deactivate; students keep the plan they started",
        ],
      },
      {
        slug: "content-stock",
        built: true, // M10-A1: days of new tests per section at 4 a day; warns under 30
        label: "Content stock",
        icon: Boxes,
        milestone: "M10",
        summary: "How many days of new full tests the published content gives a Platinum student (4 a day).",
        features: [
          "Published tests per section and test type",
          "Days of new tests left at 4 a day",
          "Warning when a section drops below 30 days",
        ],
      },
    ],
  },
  {
    title: "People",
    items: [
      {
        slug: "users",
        label: "Users",
        icon: Users,
        milestone: "M2",
        built: true, // M2-A1: list, search, filters, profile view
        summary: "Search users, view progress, change plans for support cases.",
        features: [
          "Search by email or name, filter by country and plan",
          "Profile and progress",
          "Manual plan change, suspend",
        ],
      },
      {
        slug: "waitlist",
        label: "Waitlist",
        icon: ClipboardList,
        milestone: "M2",
        built: true, // M2-A2: list by country and status, CSV export
        summary: "Beta waitlist by country, CSV export and invites.",
        features: [
          "Sign-ups by country and source",
          "CSV export",
          "Send beta invites (M12)",
        ],
      },
    ],
  },
  {
    title: "Business",
    items: [
      {
        slug: "countries",
        label: "Countries",
        icon: Globe,
        milestone: "M2",
        built: true, // M2-A2: launch waves, one switch per country
        summary: "Launch waves: switch sign-up on or off per country.",
        features: [
          "Countries grouped by launch wave",
          "Enable or disable sign-up per country",
          "People waiting per country",
        ],
      },
      {
        slug: "plans",
        label: "Plans & pricing",
        icon: ScrollText,
        milestone: "M3",
        built: true, // M3-A1: limits per plan, credit cost per action (prices come with M9)
        summary: "Credits, allowances and caps per plan; regional prices.",
        features: [
          "Monthly credits, allowances and daily caps per plan",
          "Credit cost per action",
          "Regional prices, exam packs, top-ups",
        ],
      },
      {
        slug: "credits",
        label: "Credits",
        icon: Coins,
        milestone: "M3",
        built: true, // M3-A2: recent grants and refunds; per-user tools on the user page
        summary: "User balances and ledger; grants and refunds; real AI cost per credit.",
        features: [
          "Balance and full ledger per user",
          "Grant or refund credits (support)",
          "Real AI cost per credit from ai_usage (M11)",
        ],
      },
      {
        slug: "subscriptions",
        label: "Subscriptions",
        icon: Receipt,
        milestone: "M9",
        built: true, // M9-A1: list, revenue by currency, manual plan change on the user page
        summary: "Paid plans, revenue by currency and support plan changes.",
        features: [
          "Subscriptions and exam packs with status and period",
          "Revenue by currency (net, refunded, last 30 days)",
          "Manual plan change for support cases",
        ],
      },
      {
        slug: "promo-codes",
        label: "Promo codes",
        icon: Ticket,
        milestone: "M11.5",
        built: true, // M11.5-A1: create, edit, pause; uses, credits given, money saved
        summary: "Codes for credits or a discount at checkout, with their limits and usage.",
        features: ["Credits, percent or amount off", "Products, plans, countries, dates and use limits", "Pause and resume; uses and impact per code"],
      },
      {
        slug: "referrals",
        label: "Referrals",
        icon: UserPlus,
        milestone: "M11.5",
        built: true, // M11.5-A1: rules, latest referrals with flags, audited reversal
        summary: "The referral rules and who invited whom, with abuse flags.",
        features: ["Credits for each side, how long they last, monthly cap", "Latest referrals with both emails", "Reverse a reward (audited)"],
      },
      {
        slug: "ai-costs",
        label: "AI costs",
        icon: CircleDollarSign,
        milestone: "M11",
        built: true, // M11-B5: weekly cost report, real cost per credit vs the $0.01 budget
        summary: "What AI really costs per credit, week by week, against the $0.01 budget.",
        features: [
          "Cost, credits kept and cost per credit for each action",
          "Last 8 weeks, flagged when over $0.01 a credit",
          "Voice examiner cost estimated from session length",
        ],
      },
    ],
  },
  {
    title: "System",
    items: [
      {
        slug: "config",
        label: "Config",
        icon: Settings,
        milestone: "M11",
        built: true, // M11-A1: maintenance mode, announcement banner, beta mode
        summary: "Maintenance mode, announcement banner, beta mode.",
        features: ["Maintenance mode", "Announcement banner", "Beta mode"],
      },
      {
        slug: "audit-log",
        label: "Audit log",
        icon: FileClock,
        milestone: "M11",
        built: true, // M11-A1: every admin change, filter by area and admin
        summary: "Who changed what, and when.",
        features: ["Every admin change with who, what and when", "Filter by admin and entity"],
      },
    ],
  },
];

/** All modules except the dashboard (it has its own page). */
export const sectionModules = navGroups.flatMap((g) => g.items).filter((m) => m.slug !== "dashboard");

/** Modules still shown as "what you'll do here" placeholders. */
export const placeholderModules = sectionModules.filter((m) => !m.built);

export function findModule(slug: string): AdminModule | undefined {
  return navGroups.flatMap((g) => g.items).find((m) => m.slug === slug);
}

export function isActive(pathname: string, slug: string): boolean {
  return pathname === `/${slug}` || pathname.startsWith(`/${slug}/`);
}
