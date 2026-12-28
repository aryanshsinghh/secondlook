import type { FitReasons } from "@/lib/db/schema";
import type { RequestProfile, ScoredCandidate } from "./score";
import { domainLabel, domainPhrase, skillLabel } from "./taxonomy";
import { firstSentence, joinList, truncate } from "./text";

/**
 * Turn a score breakdown into the "why you're an ideal fit" copy that goes in
 * the intro email. This is the fallback used when the LLM re-ranker is off or
 * fails, so it must always produce something specific and true.
 *
 * Written in the second person, addressed to the expert.
 */
/** Placeholder for the expert's first name in copy written for the requester. */
export const EXPERT_TOKEN = "{expert}";

export function explainMatch(request: RequestProfile, candidate: ScoredCandidate): FitReasons {
  const { breakdown, bestExpertise, expert } = candidate;
  // Each reason is written twice: to the expert, and to the requester about the expert.
  const reasons: { toExpert: string; toRequester: string }[] = [];
  const E = EXPERT_TOKEN;

  const primaryDomain = breakdown.matchedDomains[0] ?? bestExpertise?.domain ?? request.domains[0];
  const area = domainPhrase(primaryDomain) ?? "this area";
  // Close enough that the expert's years in that field are a fair thing to cite.
  const inField = breakdown.domain >= 0.55;

  if (bestExpertise && inField) {
    const field = domainLabel(bestExpertise.domain);
    if (breakdown.matchedDomains.length > 0) {
      const title = truncate(bestExpertise.title, 90);
      reasons.push({
        toExpert: `This is squarely in your lane: you listed “${title}” under ${field}.`,
        toRequester: `This is squarely in ${E}'s lane: they listed “${title}” under ${field}.`,
      });
    } else {
      const title = truncate(bestExpertise.title, 80);
      reasons.push({
        toExpert: `Your work in ${field} (“${title}”) is closely related to what they need.`,
        toRequester: `${E}'s work in ${field} (“${title}”) is closely related to what you need.`,
      });
    }
  } else if (bestExpertise) {
    const title = truncate(bestExpertise.title, 90);
    reasons.push({
      toExpert: `Your profile (“${title}”) reads close to what they're describing.`,
      toRequester: `${E}'s profile (“${title}”) reads close to what you're describing.`,
    });
  }

  if (breakdown.matchedSkills.length > 0) {
    const shown = breakdown.matchedSkills.slice(0, 4).map((skill) => skillLabel(skill));
    const extra = breakdown.matchedSkills.length - shown.length;
    const skills = `${joinList(shown)}${extra > 0 ? ` and ${extra} more` : ""}`;
    const named = request.skills.length > 0;
    reasons.push({
      toExpert: `You know ${skills} – ${named ? "exactly what this request calls for" : "which comes up in their write-up"}.`,
      toRequester: `${E} knows ${skills} – ${named ? "exactly what your request calls for" : "which comes up in your write-up"}.`,
    });
  }

  // The score discounts years in an adjacent field; the copy must only ever state the real number.
  if (bestExpertise && inField && bestExpertise.years >= 3) {
    const years = `${bestExpertise.years}+ years of hands-on experience`;
    reasons.push({
      toExpert: `${years} is what turns an AI first draft into something a professional would sign off on.`,
      toRequester: `${E} has ${years}: what it takes to turn an AI first draft into something a professional would sign off on.`,
    });
  }

  const s = expert.stats;
  if (s.ratingCount >= 2) {
    const avg = (s.ratingSum / s.ratingCount).toFixed(1);
    reasons.push({
      toExpert: `People you've helped here rated those conversations ${avg}/5.`,
      toRequester: `People ${E} has helped here rated those conversations ${avg}/5.`,
    });
  }

  if (request.kind === "mentorship" && expert.openToMentoring) {
    reasons.push({
      toExpert: "They're looking for ongoing guidance, and you've said you're open to mentoring.",
      toRequester: `You're looking for ongoing guidance, and ${E} is open to mentoring.`,
    });
  }

  if (reasons.length === 0) {
    reasons.push({
      toExpert: "Your background overlaps with the problem they describe more than anyone else's in the network right now.",
      toRequester: `${E}'s background overlaps with the problem you describe more than anyone else's in the network right now.`,
    });
  }

  const tool = request.aiTool ? request.aiTool : "an AI tool";
  const headline =
    inField || breakdown.skills >= 0.5
      ? `They got a first version out of ${tool}; getting it right takes someone who does ${area} for real.`
      : `They got a first version out of ${tool} and are stuck on something close to your experience.`;

  const kept = reasons.slice(0, 4);
  return {
    headline,
    bullets: kept.map((r) => r.toExpert),
    forRequester: kept.map((r) => r.toRequester),
    helpWith: firstSentence(request.problem, 220),
    source: "heuristic",
    area: matchArea(candidate),
  };
}

/**
 * The fit reasons as the requester should read them: about the expert, with
 * the requester as "you". Uses the copy written for that reader when there is
 * one, and otherwise turns the expert-facing sentences around.
 */
export function reasonsForRequester(reasons: FitReasons, expertFirstName: string): string[] {
  const written = (reasons.forRequester ?? []).filter((r) => r.trim().length > 0);
  if (written.length > 0 && written.length === reasons.bullets.length) {
    return written.map((r) => r.replaceAll(EXPERT_TOKEN, expertFirstName));
  }
  return reasons.bullets.map((b) => swapPerspective(b, expertFirstName));
}

/**
 * Best-effort rewrite of a sentence addressed to the expert ("you" is the
 * expert, "they" the requester) for the requester. Only a fallback for rows
 * without `forRequester`: it knows a handful of verb forms, not English.
 */
function swapPerspective(reason: string, name: string): string {
  // Park the requester's pronouns first so the expert's "you" can't collide with them.
  const parked: [RegExp, string, string][] = [
    [/\bThey're\b/g, "\u0001A", "You're"],
    [/\bthey're\b/g, "\u0001B", "you're"],
    [/\bThey\b/g, "\u0001C", "You"],
    [/\bthey\b/g, "\u0001D", "you"],
    [/\bTheir\b/g, "\u0001E", "Your"],
    [/\btheir\b/g, "\u0001F", "your"],
    [/\bthem\b/g, "\u0001G", "you"],
  ];
  let out = reason;
  for (const [pattern, token] of parked) out = out.replace(pattern, token);
  out = out
    .replace(/\b[Yy]ou've\b/g, `${name} has`)
    .replace(/\b[Yy]ou're\b/g, `${name} is`)
    .replace(/\b[Yy]ou know\b/g, `${name} knows`)
    .replace(/\b[Yy]ou have\b/g, `${name} has`)
    .replace(/\b[Yy]our\b/g, `${name}'s`)
    .replace(/\b[Yy]ou\b/g, name);
  for (const [, token, replacement] of parked) out = out.replaceAll(token, replacement);
  return out;
}

/** The expert's own field that best explains this match, for "could use your … expertise". */
export function matchArea(candidate: ScoredCandidate): string | undefined {
  return candidate.bestExpertise?.domain ?? candidate.breakdown.matchedDomains[0];
}
