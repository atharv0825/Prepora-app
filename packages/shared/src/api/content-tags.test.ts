import { describe, expect, it } from "vitest";
import { ContentTags, filterByTags, parseTagLine, topicsOf } from "./content-tags";

describe("parseTagLine", () => {
  it.each([
    ["Difficulty: Hard", { difficulty: "hard" }],
    ["difficulty - easy", { difficulty: "normal" }],
    ["Level: Medium", { difficulty: "medium" }],
    ["**Difficulty:** Advanced", { difficulty: "hard" }],
    ["Topic: Environment", { topic: "Environment" }],
    ["Theme – Travel   & Tourism", { topic: "Travel & Tourism" }],
    ["- Topic: Education", { topic: "Education" }],
  ])("%s", (line, expected) => {
    expect(parseTagLine(line)).toEqual(expected);
  });

  it("an unknown difficulty is reported, not guessed", () => {
    expect(parseTagLine("Difficulty: tricky")).toEqual({ invalid: expect.stringContaining("Normal, Medium or Hard") });
  });

  it("ordinary lines are not tags", () => {
    expect(parseTagLine("1. What is the topic of the passage?")).toBeNull();
    expect(parseTagLine("Passage 1: The topic of bees")).toBeNull();
    expect(parseTagLine("A. Level of the sea rose")).toBeNull();
  });
});

describe("ContentTags", () => {
  it("trims the topic and turns an empty one into null", () => {
    expect(ContentTags.parse({ difficulty: "hard", topic: "  Science  " })).toEqual({ difficulty: "hard", topic: "Science" });
    expect(ContentTags.parse({ difficulty: "normal", topic: "" })).toEqual({ difficulty: "normal", topic: null });
    expect(ContentTags.safeParse({ difficulty: "easy", topic: null }).success).toBe(false);
  });
});

describe("filters", () => {
  const items = [
    { id: 1, difficulty: "hard" as const, topic: "Science" },
    { id: 2, difficulty: "normal" as const, topic: "Education" },
    { id: 3, difficulty: "hard" as const, topic: null },
  ];
  it("topicsOf: distinct, sorted, no empty", () => {
    expect(topicsOf(items)).toEqual(["Education", "Science"]);
  });
  it("filterByTags: by level, by topic, both, or none", () => {
    expect(filterByTags(items, "hard", "all").map((i) => i.id)).toEqual([1, 3]);
    expect(filterByTags(items, "all", "Education").map((i) => i.id)).toEqual([2]);
    expect(filterByTags(items, "hard", "Science").map((i) => i.id)).toEqual([1]);
    expect(filterByTags(items, "all", "all")).toHaveLength(3);
  });

  it("filterByTags: Normal first, then Medium, then Hard; same level keeps its order", () => {
    const mixed = [
      { id: "h1", difficulty: "hard", topic: null },
      { id: "n1", difficulty: "normal", topic: null },
      { id: "m1", difficulty: "medium", topic: null },
      { id: "n2", difficulty: "normal", topic: null },
      { id: "h2", difficulty: "hard", topic: null },
    ] as const;
    expect(filterByTags(mixed, "all", "all").map((i) => i.id)).toEqual(["n1", "n2", "m1", "h1", "h2"]);
  });

  it("filterByTags: what Free opens comes first, then Gold, then Platinum, each easiest first", () => {
    const planned = [
      { id: "gold-normal", difficulty: "normal", topic: null, min_plan: "gold" },
      { id: "plat-hard", difficulty: "hard", topic: null, min_plan: "platinum" },
      { id: "gold-medium", difficulty: "medium", topic: null, min_plan: "gold" },
      { id: "free-1", difficulty: "normal", topic: null, min_plan: "free" },
      { id: "gold-normal-2", difficulty: "normal", topic: null, min_plan: "gold" },
      { id: "free-2", difficulty: "normal", topic: null, min_plan: "free" },
    ] as const;
    expect(filterByTags(planned, "all", "all").map((i) => i.id)).toEqual(["free-1", "free-2", "gold-normal", "gold-normal-2", "gold-medium", "plat-hard"]);
  });
});
