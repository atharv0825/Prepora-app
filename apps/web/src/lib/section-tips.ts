import type { DashboardModuleKey } from "@prepora/shared/api/dashboard";

/** Short IELTS tips, one shown at random beside each section's history (components/practice/section-band.tsx). */
export const SECTION_TIPS: Record<DashboardModuleKey, readonly string[]> = {
  reading: [
    "Read the questions before the passage, so you know what you're looking for.",
    "Skim each paragraph's first and last sentence to find where an answer is likely to be.",
    "For True / False / Not Given, \"Not Given\" means the passage doesn't say either way. Don't use your own knowledge.",
    "For many question types the answers come in passage order, so use the last answer as your starting point.",
    "Watch the word limit: \"NO MORE THAN TWO WORDS\" means three words is wrong, even if the meaning is right.",
    "Spend about 20 minutes per passage. If a question takes too long, guess and come back later.",
    "Look for synonyms: the passage rarely uses the exact words from the question.",
    "Spelling counts. Copy words from the passage carefully when you write them in.",
  ],
  listening: [
    "Use the time before each recording to read the questions and guess what kind of answer fits (a number, a name, a place).",
    "Speakers often correct themselves (\"No, sorry, it's Thursday\"). The last version is the answer.",
    "Answers follow the order of the recording, so if you miss one, move on to the next.",
    "Write numbers as digits and check plurals: \"book\" and \"books\" are marked differently.",
    "Listen for signpost words like \"however\", \"but\" and \"actually\": the answer often comes after them.",
    "Spelling of names and addresses is often read out letter by letter. Practise the alphabet sounds.",
    "In multiple choice, all the options are usually mentioned. Listen for which one the speaker actually chooses.",
    "Keep your eyes one question ahead, so you're ready when the recording moves on.",
  ],
  writing: [
    "Spend about 20 minutes on Task 1 and 40 on Task 2. Task 2 counts twice as much.",
    "In Task 1, write an overview of the main trends. It's the most important part for Task Achievement.",
    "In Task 2, answer every part of the question, and make your position clear from the introduction.",
    "One main idea per paragraph, then explain it and give an example.",
    "Leave 2–3 minutes to check for small mistakes: articles, plurals and verb agreement.",
    "Vary your sentences: mix simple, compound and complex sentences, but stay accurate.",
    "Don't copy the question word for word. Paraphrase it in your introduction.",
    "Linking words help, but too many sound forced. Use them where they show a real connection.",
  ],
  speaking: [
    "Extend your Part 1 answers with a reason or an example. Two or three sentences is enough.",
    "In Part 2, use your minute to note keywords for each point on the card, not full sentences.",
    "Keep talking for the full two minutes in Part 2. Add a short story or detail if you run out.",
    "It's fine to pause briefly to think. Fillers like \"That's an interesting question\" buy time naturally.",
    "In Part 3, give your opinion, explain why, and consider another point of view.",
    "If you don't understand a question, you can ask the examiner to repeat it.",
    "Use a range of tenses: talk about the past, present and future where it fits.",
    "Speak at a natural pace. Fluency matters more than using rare words.",
  ],
};

export function randomTip(module: DashboardModuleKey): string {
  const tips = SECTION_TIPS[module];
  return tips[Math.floor(Math.random() * tips.length)];
}
