import { describe, expect, it } from "vitest";
import { clock, previewStop, recordingOutline, ssmlText, stopsBefore } from "./listening-outline";

const SPLIT = `Man: Good morning, Riverside Hotel.
Woman: Hi, it's Sarah Jones. (Q1)
Man: For how many nights? (Q3)
[PAUSE]
Woman: Two nights, from June the 14th. (Q7)
Man: Lovely.`;

describe("recording outline (section builder)", () => {
  it("lists announcer lines, speech and the reading pauses in playing order", () => {
    const o = recordingOutline(SPLIT, 1)!;
    expect(o.split).toBe(true);
    expect(o.warnings).toEqual([]);
    expect(o.steps.map((s) => s.kind)).toEqual(["announcer", "pause", "announcer", "speech", "announcer", "pause", "announcer", "speech", "announcer"]);
    expect(o.steps[0]).toEqual({
      kind: "announcer",
      text: "Part 1. You will hear a conversation between two people. First, you have 30 seconds to look at questions 1 to 3.",
    });
    expect(o.steps[1]).toEqual({ kind: "pause", seconds: 30, pause: "preview", from_q: 1, to_q: 3 });
    expect(o.steps[3]).toEqual({ kind: "speech", turns: 3 });
    expect(o.steps[5]).toEqual({ kind: "pause", seconds: 30, pause: "mid", from_q: 4, to_q: 10 });
    expect(o.steps[8]).toEqual({ kind: "announcer", text: "That is the end of Part 1. You now have 30 seconds to check your answers." });
  });

  it("warns when there's no [PAUSE], more than one, or one with nothing after it", () => {
    expect(recordingOutline("Today we look at bees.\nThen honey.", 2)!.warnings[0]).toMatch(/^No \[PAUSE\] line/);
    expect(recordingOutline("Today we look at bees. (Q12)\n[PAUSE]\nHoney.\n[pause]\nWax.", 2)!.warnings).toEqual([
      "2 [PAUSE] lines: only the first is used. A part stops once halfway.",
    ]);
    expect(recordingOutline("Today we look at bees.\n[PAUSE]", 2)!.warnings[0]).toMatch(/needs speech before and after/);
  });

  it("explains the default split when no question is marked before [PAUSE]", () => {
    const o = recordingOutline("Today we look at bees.\n[PAUSE]\nHoney.", 4)!;
    expect(o.warnings).toEqual([expect.stringContaining("the split is after question 35")]);
    expect(o.steps.find((s) => s.kind === "pause" && s.pause === "mid")).toMatchObject({ from_q: 36, to_q: 40 });
  });

  it("nothing to outline without a usable transcript", () => {
    expect(recordingOutline("", 1)).toBeNull();
    expect(recordingOutline("Hello and welcome.", 1)).toBeNull(); // part 1 needs speaker labels
  });

  it("helpers", () => {
    expect(ssmlText('<speak>It&apos;s &quot;A&quot; &amp; B<break time="800ms"/></speak>')).toBe('It\'s "A" & B');
    expect(clock(12.4)).toBe("0:12");
    expect(clock(75)).toBe("1:15");
  });
});

describe("builder preview stops like the student's player", () => {
  const pauses = [{ at_sec: 8.2 }, { at_sec: 109.4 }];

  it("stops once at each point as playback reaches it", () => {
    const done = new Set<number>();
    expect(previewStop(pauses, done, 8.0)).toBeNull();
    expect(previewStop(pauses, done, 8.4)).toBe(0);
    done.add(0);
    expect(previewStop(pauses, done, 8.6)).toBeNull();
    expect(previewStop(pauses, done, 109.5)).toBe(1);
  });

  it("a drag past a stop doesn't trigger it; seeking back re-arms it", () => {
    expect(previewStop(pauses, new Set(), 116)).toBeNull();
    expect(stopsBefore(pauses, 116)).toEqual(new Set([0, 1]));
    const back = stopsBefore(pauses, 105.4); // "Hear it": 4 s before the second stop
    expect(back).toEqual(new Set([0]));
    expect(previewStop(pauses, back, 109.6)).toBe(1);
  });
});
