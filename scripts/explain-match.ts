/**
 * Print how the matching engine scores a small, fixed network against a few
 * sample requests. Use it when tuning weights in src/lib/matching/score.ts:
 * change a number, run this, and see who moves.
 *
 *   npm run match:explain
 */
import { explainMatch } from "@/lib/matching/explain";
import { scoreCandidates } from "@/lib/matching/score";
import { designRequest, lboRequest, network, securityRequest } from "../tests/fixtures";

const now = new Date("2026-06-01T12:00:00Z");
const pad = (value: string | number, width: number) => String(value).padEnd(width);

for (const request of [lboRequest, securityRequest, designRequest]) {
  console.log(`\n${request.title}`);
  console.log(
    `  ${pad("expert", 12)}${pad("final", 8)}${pad("domain", 8)}${pad("skills", 8)}${pad("text", 8)}${pad("senior", 8)}${pad("adjust", 8)}matched skills`,
  );
  const ranked = scoreCandidates(request, network, { minScore: 0, now });
  for (const candidate of ranked) {
    const b = candidate.breakdown;
    console.log(
      `  ${pad(candidate.expert.id, 12)}${pad(candidate.score.toFixed(3), 8)}${pad(b.domain.toFixed(2), 8)}${pad(b.skills.toFixed(2), 8)}${pad(b.text.toFixed(2), 8)}${pad(b.seniority.toFixed(2), 8)}${pad(b.adjustment.toFixed(2), 8)}${b.matchedSkills.join(", ")}`,
    );
  }
  const best = ranked[0];
  if (best) {
    const reasons = explainMatch(request, best);
    console.log(`\n  Why ${best.expert.name}: ${reasons.headline}`);
    for (const bullet of reasons.bullets) console.log(`    - ${bullet}`);
  }
}
