// M10-B2: Reading and Listening are graded with no AI. Every 40-question score maps exactly to
// the official conversion tables (plan.md M10), in the shared code and in grade-test's copy.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readingBand as sharedReading } from "../packages/shared/src/ielts/bands";
import { listeningBand as sharedListening } from "../packages/shared/src/ielts/listening";
import { listeningBand as edgeListening, readingBand as edgeReading } from "../supabase/functions/_shared/reading";

/** [band, lowest correct, highest correct], as published. */
type Table = readonly (readonly [number, number, number])[];

const LISTENING: Table = [
  [9, 39, 40], [8.5, 37, 38], [8, 35, 36], [7.5, 32, 34], [7, 30, 31], [6.5, 26, 29],
  [6, 23, 25], [5.5, 18, 22], [5, 16, 17], [4.5, 13, 15], [4, 10, 12],
];
const READING_ACADEMIC: Table = [
  [9, 39, 40], [8.5, 37, 38], [8, 35, 36], [7.5, 33, 34], [7, 30, 32], [6.5, 27, 29],
  [6, 23, 26], [5.5, 19, 22], [5, 15, 18], [4.5, 13, 14], [4, 10, 12],
];
const READING_GENERAL: Table = [
  [9, 40, 40], [8.5, 39, 39], [8, 37, 38], [7.5, 36, 36], [7, 34, 35], [6.5, 32, 33],
  [6, 30, 31], [5.5, 27, 29], [5, 23, 26], [4.5, 19, 22], [4, 15, 18],
];

/** Every score the table covers, with its band. */
function rows(table: Table): [number, number][] {
  return table.flatMap(([band, lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, band] as [number, number]));
}

describe("official band tables (M10-B2)", () => {
  it("cover every score with no gaps or overlaps", () => {
    expect(rows(LISTENING).map(([s]) => s).sort((a, b) => a - b)).toEqual(Array.from({ length: 31 }, (_, i) => 10 + i));
    expect(rows(READING_ACADEMIC).map(([s]) => s).sort((a, b) => a - b)).toEqual(Array.from({ length: 31 }, (_, i) => 10 + i));
    expect(rows(READING_GENERAL).map(([s]) => s).sort((a, b) => a - b)).toEqual(Array.from({ length: 26 }, (_, i) => 15 + i));
  });

  it.each(rows(LISTENING))("Listening %i correct → %d", (score, band) => {
    expect(sharedListening(score, 40)).toBe(band);
    expect(edgeListening(score, 40)).toBe(band);
  });

  it.each(rows(READING_ACADEMIC))("Reading Academic %i correct → %d", (score, band) => {
    expect(sharedReading("academic", score, 40)).toBe(band);
    expect(edgeReading("academic", score, 40)).toBe(band);
  });

  it.each(rows(READING_GENERAL))("Reading General Training %i correct → %d", (score, band) => {
    expect(sharedReading("general", score, 40)).toBe(band);
    expect(edgeReading("general", score, 40)).toBe(band);
  });

  it("grade-test makes no AI calls", () => {
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    const imports = (src: string) => [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    const used = [...imports(read("supabase/functions/grade-test/index.ts")), ...imports(read("supabase/functions/_shared/reading.ts"))];
    expect(used.length).toBeGreaterThan(0);
    for (const path of used) expect(path).not.toMatch(/\/(ai|ai_gemini|ai_deepseek|stt|live)\.ts$|prompts\//);
  });
});
