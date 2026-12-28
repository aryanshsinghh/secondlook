import type { RequestKind, ScoreBreakdown } from "@/lib/db/schema";
import { overlapHours } from "@/lib/time";
import { domainAffinity, normalizeSkill } from "./taxonomy";
import { buildCorpus, cosine, stem, terms, vectorize } from "./text";

/**
 * Stage 1 of matching: a transparent, deterministic score for every eligible
 * expert. No network calls, no randomness – the same inputs always produce the
 * same ranking, and every number is explainable (see ./explain.ts).
 */

export interface CandidateExpertise {
  domain: string;
  title: string;
  skills: string[];
  years: number;
  description: string;
  proof: string;
}

export interface ExpertStats {
  /** Feedback received as an expert. */
  ratingCount: number;
  ratingSum: number;
  /** Intro outcomes, for responsiveness. */
  introsAccepted: number;
  introsDeclined: number;
  introsExpired: number;
  /** Engine intros sent in the last 7 days (capacity). */
  introsLast7Days: number;
  /** Intros currently awaiting this expert's response. */
  pendingIntros: number;
  totalIntros: number;
}

export const EMPTY_STATS: ExpertStats = {
  ratingCount: 0,
  ratingSum: 0,
  introsAccepted: 0,
  introsDeclined: 0,
  introsExpired: 0,
  introsLast7Days: 0,
  pendingIntros: 0,
  totalIntros: 0,
};

export interface ExpertCandidate {
  id: string;
  name: string;
  headline: string;
  bio: string;
  timezone: string;
  openToMentoring: boolean;
  weeklyCapacity: number;
  expertise: CandidateExpertise[];
  stats: ExpertStats;
}

export interface RequestProfile {
  id: string;
  requesterId: string;
  requesterTimezone: string;
  title: string;
  goal: string;
  aiTool: string;
  aiOutputSummary: string;
  problem: string;
  desiredOutcome: string;
  domains: string[];
  skills: string[];
  kind: RequestKind;
  urgency: "low" | "normal" | "high";
}

export interface ScoredCandidate {
  expert: ExpertCandidate;
  score: number;
  breakdown: ScoreBreakdown;
  /** The expertise entry that best explains the match. */
  bestExpertise: CandidateExpertise | undefined;
  yearsInArea: number;
  overlapHours: number;
}

export type IneligibleReason = "self" | "already_introduced" | "at_capacity" | "not_mentoring" | "no_expertise";

export interface ScoreOptions {
  /** Experts who already have an intro for this request. */
  excludeExpertIds?: Set<string>;
  /** Minimum final score to be considered a match. */
  minScore?: number;
  now?: Date;
}

const BASE_WEIGHTS = {
  domain: 0.28,
  skills: 0.26,
  text: 0.24,
  seniority: 0.08,
  reputation: 0.08,
  responsiveness: 0.06,
} as const;

type Component = keyof typeof BASE_WEIGHTS;

/** Cosine similarity at which lexical overlap is considered "as good as it gets". */
const TEXT_SATURATION = 0.3;

export function requestDocument(r: RequestProfile): string {
  // The problem statement is what the expert must actually solve: weight it up.
  return [r.title, r.title, r.goal, r.aiOutputSummary, r.problem, r.problem, r.desiredOutcome, r.skills.join(" ")].join("\n");
}

export function expertDocument(e: ExpertCandidate): string {
  const parts = [e.headline, e.bio];
  for (const x of e.expertise) parts.push(x.title, x.title, x.description, x.proof, x.skills.join(" "), x.skills.join(" "));
  return parts.join("\n");
}

export function ineligibleReason(request: RequestProfile, expert: ExpertCandidate, opts: ScoreOptions = {}): IneligibleReason | null {
  if (expert.id === request.requesterId) return "self";
  if (opts.excludeExpertIds?.has(expert.id)) return "already_introduced";
  if (expert.expertise.length === 0) return "no_expertise";
  if (expert.stats.introsLast7Days >= expert.weeklyCapacity) return "at_capacity";
  if (request.kind === "mentorship" && !expert.openToMentoring) return "not_mentoring";
  return null;
}

function skillTokens(skill: string): string[] {
  return skill
    .split(/[^a-z0-9+#]+/)
    .filter((t) => t.length > 1)
    .map(stem);
}

/** 1 = same tag, 0.7 = one tag contains the other ("lbo" ⊂ "lbo modeling"), 0 = unrelated. */
export function skillSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const ta = skillTokens(a);
  const tb = skillTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const [small, large] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const largeSet = new Set(large);
  return small.every((t) => largeSet.has(t)) ? 0.7 : 0;
}

function phraseAppears(haystack: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack);
}

interface WeightedSkill {
  skill: string;
  weight: number;
}

/**
 * What the request needs: the tags the requester chose, plus any skill from the
 * network's vocabulary that literally appears in their write-up (at a discount).
 */
function requestedSkills(request: RequestProfile, vocabulary: Map<string, number>, expertCount: number): WeightedSkill[] {
  const explicit = new Set(request.skills.map(normalizeSkill).filter(Boolean));
  const text = ` ${[request.title, request.goal, request.problem, request.desiredOutcome, request.aiOutputSummary].join(" ").toLowerCase()} `;
  const out: WeightedSkill[] = [];
  const rarity = (skill: string) => Math.log((expertCount + 1) / ((vocabulary.get(skill) ?? 0) + 1)) + 1;
  for (const skill of explicit) out.push({ skill, weight: rarity(skill) });
  for (const skill of vocabulary.keys()) {
    if (explicit.has(skill) || skill.length < 3) continue;
    if (phraseAppears(text, skill)) out.push({ skill, weight: rarity(skill) * 0.6 });
  }
  return out;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Score every eligible expert against a request. Returns matches sorted best
 * first, already filtered by the relevance gate and `minScore`.
 */
export function scoreCandidates(request: RequestProfile, experts: ExpertCandidate[], opts: ScoreOptions = {}): ScoredCandidate[] {
  const minScore = opts.minScore ?? 0.3;
  const now = opts.now ?? new Date();
  const eligible = experts.filter((e) => ineligibleReason(request, e, opts) === null);
  if (eligible.length === 0) return [];

  // --- corpus statistics over the whole (unfiltered) expert pool -------------
  const expertTerms = new Map<string, string[]>();
  for (const e of experts) expertTerms.set(e.id, terms(expertDocument(e)));
  const requestTerms = terms(requestDocument(request));
  const corpus = buildCorpus([...expertTerms.values(), requestTerms]);
  const requestVector = vectorize(requestTerms, corpus);

  const vocabulary = new Map<string, number>(); // skill → number of experts listing it
  for (const e of experts) {
    const mine = new Set(e.expertise.flatMap((x) => x.skills.map(normalizeSkill)));
    for (const s of mine) vocabulary.set(s, (vocabulary.get(s) ?? 0) + 1);
  }
  const wanted = requestedSkills(request, vocabulary, experts.length);
  const wantedTotal = wanted.reduce((sum, w) => sum + w.weight, 0);

  const hasDomains = request.domains.length > 0;
  const hasSkills = wantedTotal > 0;

  // Mentorship leans on experience; a quick review leans on precise skill fit.
  const weights: Record<Component, number> = { ...BASE_WEIGHTS };
  if (request.kind === "mentorship") {
    weights.seniority += 0.06;
    weights.reputation += 0.02;
    weights.text -= 0.05;
    weights.skills -= 0.03;
  }
  if (request.urgency === "high") {
    weights.responsiveness += 0.04;
    weights.text -= 0.04;
  }
  if (!hasDomains) weights.domain = 0;
  if (!hasSkills) weights.skills = 0;
  const weightSum = Object.values(weights).reduce((a, b) => a + b, 0);

  const results: ScoredCandidate[] = [];

  for (const expert of eligible) {
    // --- domain ---------------------------------------------------------------
    let domain = 0;
    const matchedDomains = new Set<string>();
    let bestExpertise: CandidateExpertise | undefined;
    let bestExpertiseAffinity = 0;
    let yearsInArea = 0;
    if (hasDomains) {
      const perRequestDomain: number[] = [];
      request.domains.forEach((rd, i) => {
        let best = 0;
        for (const x of expert.expertise) {
          const a = domainAffinity(x.domain, rd);
          if (a > best) best = a;
          // Earlier request domains are the primary ones.
          const ranked = a - i * 0.01 + Math.min(x.years, 20) * 0.001;
          if (a > 0 && ranked > bestExpertiseAffinity) {
            bestExpertiseAffinity = ranked;
            bestExpertise = x;
          }
          if (a >= 0.55) yearsInArea = Math.max(yearsInArea, x.years);
          if (a === 1) matchedDomains.add(rd);
        }
        perRequestDomain.push(best);
      });
      const max = Math.max(...perRequestDomain);
      const mean = perRequestDomain.reduce((a, b) => a + b, 0) / perRequestDomain.length;
      domain = 0.8 * max + 0.2 * mean;
    }

    // --- skills ---------------------------------------------------------------
    const expertSkills = [...new Set(expert.expertise.flatMap((x) => x.skills.map(normalizeSkill)))];
    let skills = 0;
    const matchedSkills: string[] = [];
    if (hasSkills) {
      let covered = 0;
      for (const w of wanted) {
        let best = 0;
        for (const s of expertSkills) {
          const sim = skillSimilarity(w.skill, s);
          if (sim > best) best = sim;
          if (best === 1) break;
        }
        if (best > 0) {
          covered += w.weight * best;
          matchedSkills.push(w.skill);
        }
      }
      skills = covered / wantedTotal;
    }

    // --- free text --------------------------------------------------------------
    const expertVector = vectorize(expertTerms.get(expert.id) ?? [], corpus);
    const text = clamp01(cosine(requestVector, expertVector) / TEXT_SATURATION);

    // If no expertise entry matched by domain, fall back to the one that reads closest.
    if (!bestExpertise) {
      let bestSim = -1;
      for (const x of expert.expertise) {
        const v = vectorize(terms([x.title, x.description, x.skills.join(" ")].join(" ")), corpus);
        const sim = cosine(requestVector, v);
        if (sim > bestSim) {
          bestSim = sim;
          bestExpertise = x;
        }
      }
    }
    if (yearsInArea === 0 && bestExpertise) yearsInArea = Math.round(bestExpertise.years * (hasDomains ? 0.5 : 1));

    // --- seniority, reputation, responsiveness --------------------------------
    const seniority = clamp01(Math.pow(Math.min(yearsInArea, 12) / 12, 0.6));

    const s = expert.stats;
    const bayesRating = (4.0 * 3 + s.ratingSum) / (3 + s.ratingCount); // prior: three 4-star ratings
    const reputation = clamp01((bayesRating - 1) / 4);

    const resolved = s.introsAccepted + s.introsDeclined + s.introsExpired;
    const responsiveness = clamp01((s.introsAccepted + 0.5 * s.introsDeclined + 0.6 * 2.5) / (resolved + 2.5));

    // --- combine ---------------------------------------------------------------
    const parts: Record<Component, number> = { domain, skills, text, seniority, reputation, responsiveness };
    let heuristic = 0;
    for (const key of Object.keys(weights) as Component[]) heuristic += weights[key] * parts[key];
    heuristic /= weightSum;

    // Soft adjustments: spread load, prefer workable time zones, give newcomers a turn.
    const load = expert.weeklyCapacity > 0 ? Math.min(1, (s.introsLast7Days + s.pendingIntros) / expert.weeklyCapacity) : 1;
    const overlap = overlapHours(request.requesterTimezone, expert.timezone, now);
    const tzFactor = 0.92 + 0.08 * Math.min(1, overlap / 3);
    const newcomer = s.totalIntros === 0 ? 1.03 : 1;
    const adjustment = (1 - 0.15 * load) * tzFactor * newcomer;

    const final = clamp01(heuristic * adjustment);

    // Relevance gate: never email someone on the strength of soft signals alone.
    // A merely *related* field needs some lexical evidence to back it up.
    const relevant = domain >= 0.9 || skills >= 0.34 || text >= 0.3 || (domain >= 0.55 && (skills > 0 || text >= 0.12));
    if (!relevant || final < minScore) continue;

    results.push({
      expert,
      score: round(final),
      bestExpertise,
      yearsInArea,
      overlapHours: overlap,
      breakdown: {
        domain: round(domain),
        skills: round(skills),
        text: round(text),
        seniority: round(seniority),
        reputation: round(reputation),
        responsiveness: round(responsiveness),
        adjustment: round(adjustment),
        heuristic: round(heuristic),
        final: round(final),
        matchedSkills: matchedSkills.slice(0, 8),
        matchedDomains: [...matchedDomains],
      },
    });
  }

  return results.sort((a, b) => b.score - a.score || a.expert.id.localeCompare(b.expert.id));
}
