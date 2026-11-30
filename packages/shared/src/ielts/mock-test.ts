// The full mock test state machine (M10-C1). Pure, unit-tested; the mock test function (M10-B4)
// and the mock test screens (M10-F3) use it.
//
// A mock test runs the four modules in the exam's order: Listening → Reading → Writing →
// Speaking. As for Speaking sessions, the stage is DERIVED from which module bands are already
// in (mock_tests.<module>_band), so there's no stage column to keep in sync, and a module can be
// taken only at its stage: no skipping ahead, no going back.
//
// Each module counts as one of the day's full tests in that section (daily-tests.ts). The
// overall band is the IELTS-rounded average of the four module bands. The Writing band weights
// Task 2 twice as much as Task 1, as IELTS does.
import { ieltsRound, overallBand } from "./bands";

export const mockModules = ["listening", "reading", "writing", "speaking"] as const;
export type MockModule = (typeof mockModules)[number];
export type MockStage = MockModule | "finished";
export type MockBands = Partial<Record<MockModule, number>>;

/** Minutes per module (the exam's timings; Speaking is about 11–14 minutes). */
export const MOCK_MINUTES: Record<MockModule, number> = { listening: 30, reading: 60, writing: 60, speaking: 14 };

/** Where a mock test is: the first module without a band, or finished. */
export function mockStage(bands: MockBands): MockStage {
  return mockModules.find((m) => bands[m] === undefined || bands[m] === null) ?? "finished";
}

/** Can this module be taken now? Only the test's current module. */
export function canTakeMockModule(bands: MockBands, module: MockModule): boolean {
  return mockStage(bands) === module;
}

/** The stage after `module` is scored (it must be the current one). */
export function mockStageAfter(bands: MockBands, module: MockModule, band: number): MockStage {
  if (!canTakeMockModule(bands, module)) throw new Error(`${module} can't be taken now (stage ${mockStage(bands)})`);
  return mockStage({ ...bands, [module]: band });
}

/** The Writing band from its two tasks: Task 2 counts twice (IELTS-rounded). */
export function mockWritingBand(task1: number, task2: number): number {
  return ieltsRound((task1 + 2 * task2) / 3);
}

/** The overall band once all four modules are in; null before. */
export function mockOverallBand(bands: MockBands): number | null {
  if (mockStage(bands) !== "finished") return null;
  return overallBand(mockModules.map((m) => bands[m]!));
}
