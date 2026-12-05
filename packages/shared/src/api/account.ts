// Account deletion and data export contract (M11-B1).
//
//   POST /functions/v1/delete-account   DeleteAccountRequest → DeleteAccountResponse
//     Deletes the signed-in student's account for good: ends any plan (and stops one from
//     before that renewed by itself at Razorpay / Paddle), removes their recordings and photos, then the account and everything in it.
//     Payment records are kept, anonymised. Admin accounts can't delete themselves (403).
//   rpc export_my_data()                → ExportMyData
//     Everything stored about the signed-in student, as one JSON document to download.
import { z } from "zod";

/** The student types this to confirm (the app's delete dialog). */
export const DELETE_ACCOUNT_CONFIRM = "DELETE";

export const DeleteAccountRequest = z.object({ confirm: z.literal(DELETE_ACCOUNT_CONFIRM) }).strict();
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequest>;

export const DeleteAccountResponse = z.object({
  deleted: z.literal(true),
  /** Provider subscriptions (and booked plan changes) stopped so nothing charges again. */
  plans_cancelled: z.number().int().min(0),
  /** Recordings and photos removed. */
  files_removed: z.number().int().min(0),
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponse>;

/** export_my_data(): the top level of the document; each section holds the stored rows as they are. */
export const ExportMyData = z.object({
  format: z.literal("prepora-export-v1"),
  exported_at: z.string(),
  account: z.object({ id: z.uuid(), email: z.string().nullable(), created_at: z.string(), last_sign_in_at: z.string().nullable() }),
  profile: z.record(z.string(), z.unknown()).nullable(),
  reading_and_listening_attempts: z.array(z.record(z.string(), z.unknown())),
  writing_submissions: z.array(z.record(z.string(), z.unknown())),
  speaking_sessions: z.array(z.record(z.string(), z.unknown())),
  speaking_responses: z.array(z.record(z.string(), z.unknown())),
  mock_tests: z.array(z.record(z.string(), z.unknown())),
  study_plans: z.array(z.record(z.string(), z.unknown())),
  credits: z.object({ balance: z.number(), grants: z.array(z.unknown()), history: z.array(z.unknown()) }),
  usage: z.object({ monthly_tests: z.array(z.unknown()), daily_tests: z.array(z.unknown()) }),
  payments: z.object({ plans: z.array(z.unknown()), purchases: z.array(z.unknown()) }),
  files: z.object({ speaking_audio: z.array(z.string()), writing_photos: z.array(z.string()) }),
});
export type ExportMyData = z.infer<typeof ExportMyData>;

/** File name for the download: prepora-data-2026-12-02.json. */
export const exportFileName = (at: Date) => `prepora-data-${at.toISOString().slice(0, 10)}.json`;
