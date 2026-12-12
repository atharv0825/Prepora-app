import { describe, expect, it } from "vitest";
import { checkDraftTopic, parseSpeakingDraft } from "./speaking-import";

describe("Speaking import: parseSpeakingDraft", () => {
  it("reads Part 1 sets, cue cards and the Part 3 discussions under them", () => {
    const { topics, warnings } = parseSpeakingDraft(`Part 1: Hometown
1. Where is your hometown?
2) What do you like most about it?
- Has it changed much?
• Would you like to live there?

Part 2: Describe a place you like to visit
You should say:
- where it is
- what you do there
- and explain why you like it

Part 3: Tourism
1. Why do people travel abroad?
2. Is tourism always good?`);
    expect(warnings).toEqual([]);
    expect(topics.map((t) => [t.kind, t.title, t.items.length, t.line])).toEqual([
      ["part1", "Hometown", 4, 1],
      ["card", "Describe a place you like to visit", 3, 7],
      ["part3", "Tourism", 2, 13],
    ]);
    expect(topics[0]!.items).toEqual(["Where is your hometown?", "What do you like most about it?", "Has it changed much?", "Would you like to live there?"]);
    expect(topics[2]!.parentRef).toBe(topics[1]!.ref);
  });

  it("takes the theme or task from the next line, and knows headings in other words", () => {
    const { topics } = parseSpeakingDraft(`## **Part 1 – Introduction and interview**
Work or studies
Do you work or study?
What do you study?

PART 2
Cue card
Describe a teacher who helped you. You should say: who they were; what they taught

Section 3 - Discussion topics: Education
What makes a good teacher?`);
    expect(topics.map((t) => [t.kind, t.title, t.items])).toEqual([
      ["part1", "Work or studies", ["Do you work or study?", "What do you study?"]],
      ["card", "Describe a teacher who helped you", ["who they were", "what they taught"]],
      ["part3", "Education", ["What makes a good teacher?"]],
    ]);
  });

  it('a line starting "Describe" is a new cue card; each Part 3 follows the card above it', () => {
    const { topics } = parseSpeakingDraft(`Describe a book you read
- what it was
- and explain why you liked it
Part 3: Reading
- Do people read less now?
Describe a trip you enjoyed
- where you went
- and explain why
Part 3: Travel
- Why do people travel?`);
    expect(topics.map((t) => t.kind)).toEqual(["card", "part3", "card", "part3"]);
    expect(topics[1]!.parentRef).toBe(topics[0]!.ref);
    expect(topics[3]!.parentRef).toBe(topics[2]!.ref);
  });

  it("a Part 3 with no card above it has no parent; text before any heading is skipped with a warning", () => {
    const { topics, warnings } = parseSpeakingDraft("Some notes\nmore notes\nPart 3: Work\n- Is work changing?");
    expect(topics[0]).toMatchObject({ kind: "part3", title: "Work", parentRef: null });
    expect(warnings[0]).toMatch(/^2 lines before the first/);
    expect(parseSpeakingDraft("just text").warnings.at(-1)).toMatch(/^No topics found/);
  });
});

describe("Speaking import: checkDraftTopic", () => {
  it("uses the forms' rules: a card needs 2–5 points, a set a theme and questions", () => {
    expect(checkDraftTopic({ kind: "card", title: "Describe a song", items: ["what it is"] }, true).error).toMatch(/at least 2/);
    expect(checkDraftTopic({ kind: "card", title: "Describe a song", items: ["what it is", "and explain why"] }, true).error).toBeNull();
    expect(checkDraftTopic({ kind: "part1", title: "", items: ["Where?"] }, true).error).toBe("Write the theme");
    expect(checkDraftTopic({ kind: "part1", title: "Music", items: [] }, true).error).toMatch(/at least 1 question/);
  });

  it("a Part 3 needs its cue card; the publish checklist's notes come along", () => {
    expect(checkDraftTopic({ kind: "part3", title: "Music", items: ["Why?"] }, false).error).toBe("Choose the cue card it follows.");
    const ok = checkDraftTopic({ kind: "part3", title: "Music", items: ["Why?"] }, true);
    expect(ok.error).toBeNull();
    expect(ok.warnings).toContain("Part 3 usually has 4 to 6 questions.");
    expect(checkDraftTopic({ kind: "part1", title: "Music", items: ["Do you like music?"] }, true).warnings[0]).toMatch(/at least 4 questions/);
  });
});

describe("Speaking import: difficulty and topic lines (2026-12)", () => {
  it("per topic, with draft-wide defaults from before the first heading", () => {
    const d = parseSpeakingDraft(
      ["Difficulty: Medium", "", "Part 1: Hometown", "Topic: Hometown & Places", "1. Where is your hometown?", "", "Part 2: Describe a trip you enjoyed", "Difficulty: Hard", "Topic: Travel", "You should say:", "- where you went"].join("\n"),
    );
    expect(d.topics.map((t) => [t.title, t.difficulty, t.topic, t.items.length])).toEqual([
      ["Hometown", "medium", "Hometown & Places", 1],
      ["Describe a trip you enjoyed", "hard", "Travel", 1],
    ]);
  });

  it("a 'Topic:' line right under a bare heading is still the title", () => {
    const d = parseSpeakingDraft(["Part 1", "Topic: Hometown", "1. Where is your hometown?"].join("\n"));
    expect(d.topics[0]).toMatchObject({ title: "Hometown" });
    expect(d.topics[0]!.topic).toBeUndefined();
  });
});
