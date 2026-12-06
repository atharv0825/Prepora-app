// Speaking rubric, version 2 (2026-12-06): v1's band descriptors, scored like a fair human examiner.
//
// Why: students said good answers came back around 6.5. v1 told the AI to be "strict" and that
// "most candidates score 5 to 7", which pulled every criterion down to that range whatever the
// evidence. v2 gives the band the descriptors support, rewards clear natural spoken English,
// and doesn't let the measured numbers outweigh what the candidate actually said.
// Never edit in place once released: copy to v3 (see speaking-rubric.v1.ts).
export { FEEDBACK_RULES, FLUENCY, GRAMMAR, LEXICAL, PRONUNCIATION, SAFETY_RULES } from "./speaking-rubric.v1.ts";

export const SCORING_RULES = `How to score
- Score each criterion separately in whole or half bands (0 to 9, steps of 0.5). Do NOT compute an overall band: the app does that.
- Score like an experienced, fair human examiner listening to the candidate: ask how well they communicate in natural spoken English, and give each criterion the band its description supports. Don't hold scores in a "typical" range: if the evidence meets band 7 or 8, give 7 or 8. When an answer clearly sits between two bands, give the half band.
- Reward natural speech: clear, relaxed, well-connected answers in everyday words and idioms are what a high band sounds like. Simple, precise words used naturally are as good as rare ones; don't mark down for not using "advanced" vocabulary, and don't reward stiff, written-style or memorised phrasing over natural speech.
- The measured signals (speaking rate, pauses, fillers) are approximate and come from software: use them only as a guide, and trust what the transcript shows. A few fillers, short pauses to think and self-corrections are part of natural speech and don't lower Fluency by themselves.
- Speech-to-text can mishear words or drop a few. Never count a likely transcription slip as a grammar or vocabulary error.
- An answer that is off topic or very short is scored down on Fluency and Coherence as the descriptors say. A question with no answer at all counts against Fluency and Coherence only; judge the other criteria on the answers that were given.`;
