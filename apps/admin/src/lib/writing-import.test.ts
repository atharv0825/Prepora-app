import { describe, expect, it } from "vitest";
import { checkDraftTask, parseWritingDraft } from "./writing-import";

describe("Writing import: parseWritingDraft", () => {
  it("reads the three kinds with their tags, test, alt text and prompt", () => {
    const { tasks, warnings } = parseWritingDraft(`Difficulty: Normal

## **Task 1 Academic:** Coffee exports
Difficulty: Medium
Topic: Business & Work
Alt text: A bar chart of coffee exports.
The chart below shows coffee exports from three countries between 2000 and 2020.
Summarise the information. Write at least 150 words.

Task 1 General Training – A letter to your neighbour
Topic: Family & Relationships
Your neighbour plays loud music late at night. Write a letter to your neighbour. In your letter
- introduce yourself
- explain the problem
- suggest a solution

Task 2: Working from home
Test: Academic
Some people believe that working from home benefits everyone.

Discuss both views and give your own opinion.`);
    expect(warnings).toEqual([]);
    expect(tasks.map((t) => [t.kind, t.title, t.difficulty, t.topic, t.test, t.line])).toEqual([
      ["t1_academic", "Coffee exports", "medium", "Business & Work", "both", 3],
      ["t1_general", "A letter to your neighbour", "normal", "Family & Relationships", "both", 10],
      ["t2", "Working from home", "normal", undefined, "academic", 17],
    ]);
    expect(tasks[0]!.imageAlt).toBe("A bar chart of coffee exports.");
    expect(tasks[1]!.prompt).toContain("\n- introduce yourself\n- explain the problem");
    expect(tasks[2]!.prompt).toBe("Some people believe that working from home benefits everyone.\n\nDiscuss both views and give your own opinion.");
  });

  it("tells a letter from a report when Task 1 doesn't say, and titles a task from its prompt", () => {
    const { tasks } = parseWritingDraft(`Task 1
You recently stayed at a hotel. Write a letter to the manager about your stay.

Task 1
The graph below shows the number of visitors to a museum.

Writing Task 2 (essay)
Title: Cities
Prompt: More people live in cities than ever. Is this a positive or negative development?`);
    expect(tasks.map((t) => [t.kind, t.title])).toEqual([
      ["t1_general", "You recently stayed at a hotel."],
      ["t1_academic", "The graph below shows the number of visitors to a museum."],
      ["t2", "Cities"],
    ]);
    expect(tasks[2]!.prompt).toBe("More people live in cities than ever. Is this a positive or negative development?");
  });

  it("keeps a picture brief out of the prompt, up to a blank line", () => {
    const { tasks } = parseWritingDraft(`Task 1 Academic: Rainfall
Picture brief: a line graph, three cities, 12 months
London 50–60 mm all year

The graph below shows monthly rainfall in three cities. Summarise the information.`);
    expect(tasks[0]!.notes).toEqual(["a line graph, three cities, 12 months", "London 50–60 mm all year"]);
    expect(tasks[0]!.prompt).toBe("The graph below shows monthly rainfall in three cities. Summarise the information.");
  });

  it("ends a picture brief at the next field line", () => {
    const { tasks } = parseWritingDraft(`Task 1 Academic: Rainfall
Picture brief: a line graph
Prompt: The graph below shows monthly rainfall in three cities. Summarise the information.`);
    expect(tasks[0]!.prompt).toBe("The graph below shows monthly rainfall in three cities. Summarise the information.");
  });

  it("warns about lines before the first heading, a bad Test line and a draft with no tasks", () => {
    expect(parseWritingDraft("Some intro\nTask 2: X\nTest: maybe\nA long enough essay question for the form?").warnings).toEqual([
      'Line 3: "Test:" should say Academic (or leave it out).',
      "1 line before the first \"Task 1\" or \"Task 2\" heading was skipped.",
    ]);
    expect(parseWritingDraft("Hello").warnings.at(-1)).toMatch(/^No tasks found/);
  });
});

describe("Writing import: checkDraftTask", () => {
  it("uses the New task form's rules, and notes the chart to upload", () => {
    expect(checkDraftTask({ kind: "t2", title: "X", prompt: "Too short", test: "both" }).error).toMatch(/20 characters/);
    const academic = checkDraftTask({ kind: "t1_academic", title: "Rain", prompt: "The graph below shows monthly rainfall in three cities. Summarise the information.", test: "both" });
    expect(academic.error).toBeNull();
    expect(academic.warnings[0]).toMatch(/upload the chart/);
  });
  it("won't import General Training (Prepora is Academic only)", () => {
    const prompt = "Write a letter to your neighbour about the noise. In your letter explain the problem.";
    expect(checkDraftTask({ kind: "t1_general", title: "Noise", prompt, test: "both" }).error).toMatch(/General Training letters aren't offered/);
    expect(checkDraftTask({ kind: "t2", title: "Cities", prompt: "More people live in cities than ever. Discuss.", test: "general" }).error).toMatch(/General Training essays/);
    expect(checkDraftTask({ kind: "t2", title: "Cities", prompt: "More people live in cities than ever. Discuss.", test: "academic" }).error).toBeNull();
  });
});
