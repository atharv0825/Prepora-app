// Writing rubric, version 2 (2026-12-06): v1's band descriptors, scored like a fair human examiner.
//
// Why: students said good essays came back around 6.5. v1 told the AI to be "strict", "do not
// inflate" and that "most candidates score 5 to 7", which pulled every criterion down to that range
// whatever the evidence. v2 gives the band the descriptors support and rewards clear, natural
// English over showy vocabulary. Never edit in place once released: copy to v3.
export { COHERENCE_COHESION, FEEDBACK_RULES, GRAMMAR, LEXICAL_RESOURCE, SAFETY_RULES } from "./writing-rubric.v1.ts";

export const SCORING_RULES = `How to score
- Score each criterion separately in whole or half bands (0 to 9, steps of 0.5). Do NOT compute an overall band: the app does that.
- Score like an experienced, fair human examiner reading the answer: ask how well it does the task and communicates in clear, natural English, and give each criterion the band its description supports. Don't hold scores in a "typical" range: if the evidence meets band 7 or 8, give 7 or 8. A criterion's band is the highest band whose description the writing meets; use a half band when it clearly sits between two.
- Reward natural, precise English: clear ideas in well-chosen everyday words are as good as rare ones. Don't mark down for not using "advanced" vocabulary, and don't reward stiff, over-formal or memorised-sounding phrasing over clear writing.
- A few small slips in otherwise good writing are normal at bands 7 and 8; don't let them pull a criterion down a whole band.
- Under length: if the answer is under the minimum word count, lower Task Achievement / Task Response in proportion to the shortfall. An answer under two thirds of the minimum cannot score above 5 for it.
- Off topic, largely memorised, or copied from the task: score Task Achievement / Task Response at 3 or below, and do not reward copied wording in the other criteria.
- Notes or bullet points instead of continuous prose: lower Coherence and Cohesion and Task Achievement / Task Response.
- American or British spelling are both correct; only inconsistency within one answer is an error.`;
