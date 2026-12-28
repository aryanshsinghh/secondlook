import { describe, expect, it } from "vitest";
import { explainMatch, reasonsForRequester } from "@/lib/matching/explain";
import { applyLlmAssessments, rerankWithLlm, type LlmAssessment } from "@/lib/matching/llm";
import { ineligibleReason, scoreCandidates, skillSimilarity } from "@/lib/matching/score";
import { domainAffinity, domainPhrase, inferDomains, normalizeSkill, normalizeSkills, skillLabel } from "@/lib/matching/taxonomy";
import { cosine, buildCorpus, stem, terms, tokenize, vectorize } from "@/lib/matching/text";
import { banker, designRequest, designer, expert, frontendDev, lawyer, lboRequest, network, request, securityEngineer, securityRequest } from "./fixtures";

const NOW = new Date("2026-06-01T12:00:00Z");

describe("text utilities", () => {
  it("stems plurals and verb forms conservatively", () => {
    expect(stem("models")).toBe("model");
    expect(stem("modelling")).toBe("model");
    expect(stem("modeling")).toBe("model");
    expect(stem("policies")).toBe("policy");
    expect(stem("business")).toBe("business");
    expect(stem("analysis")).toBe("analysis");
  });

  it("keeps technical tokens intact and drops stop words", () => {
    expect(tokenize("I am trying to fix the M&A model in C++ and Next.js")).toEqual(["fix", "mergersacquisitions", "model", "cplusplus", "nextjs"]);
  });

  it("produces bigrams for phrase matching", () => {
    expect(terms("cash flow statement")).toContain("cash_flow");
  });

  it("gives higher cosine similarity to related documents", () => {
    const docs = [
      terms("leveraged buyout model with debt schedule and cash sweep"),
      terms("landing page typography and spacing"),
      terms("my LBO debt schedule does not balance"),
    ];
    const corpus = buildCorpus(docs);
    const [finance, design, query] = docs.map((d) => vectorize(d, corpus));
    expect(cosine(query, finance)).toBeGreaterThan(cosine(query, design));
  });
});

describe("taxonomy", () => {
  it("folds skill aliases onto a canonical tag", () => {
    expect(normalizeSkill("Discounted Cash Flow")).toBe("dcf");
    expect(normalizeSkill("  NextJS ")).toBe("next.js");
    expect(normalizeSkill("k8s")).toBe("kubernetes");
    expect(normalizeSkills(["DCF", "dcf model", "LBO", ""])).toEqual(["dcf", "lbo"]);
  });

  it("scores domain affinity: same > related > same area > unrelated", () => {
    expect(domainAffinity("financial-modeling", "financial-modeling")).toBe(1);
    expect(domainAffinity("financial-modeling", "spreadsheets")).toBe(0.55);
    expect(domainAffinity("financial-modeling", "accounting-tax")).toBe(0.3);
    expect(domainAffinity("financial-modeling", "ui-design")).toBe(0);
  });

  it("infers domains from free text", () => {
    expect(inferDomains("My DCF valuation has the wrong terminal value and WACC")[0]).toBe("financial-modeling");
    expect(inferDomains("Is there an XSS vulnerability or SQL injection in my login?")[0]).toBe("security");
    expect(inferDomains("nothing recognisable here")).toEqual([]);
  });

  it("matches skills by containment", () => {
    expect(skillSimilarity("lbo", "lbo")).toBe(1);
    expect(skillSimilarity("lbo", "lbo modeling")).toBe(0.7);
    expect(skillSimilarity("lbo", "figma")).toBe(0);
  });
});

describe("scoreCandidates", () => {
  it("ranks the investment banker first for an LBO model", () => {
    const ranked = scoreCandidates(lboRequest, network, { now: NOW });
    expect(ranked[0].expert.id).toBe("banker");
    expect(ranked[0].score).toBeGreaterThan(0.6);
    expect(ranked[0].breakdown.matchedSkills).toContain("lbo");
    // Nobody from an unrelated field should receive this email.
    expect(ranked.map((r) => r.expert.id)).not.toContain("designer");
    expect(ranked.map((r) => r.expert.id)).not.toContain("lawyer");
  });

  it("ranks the security engineer first for an app security review", () => {
    const ranked = scoreCandidates(securityRequest, network, { now: NOW });
    expect(ranked[0].expert.id).toBe("security");
    // The frontend engineer is a reasonable second opinion, but clearly behind.
    const frontend = ranked.find((r) => r.expert.id === "frontend");
    if (frontend) expect(frontend.score).toBeLessThan(ranked[0].score);
  });

  it("ranks the designer first for a UI polish request with no skill tags", () => {
    const ranked = scoreCandidates(designRequest, network, { now: NOW });
    expect(ranked[0].expert.id).toBe("designer");
    expect(ranked.map((r) => r.expert.id)).not.toContain("banker");
  });

  it("returns nothing when nobody is relevant", () => {
    const ranked = scoreCandidates(
      request({
        title: "Sourdough starter keeps dying",
        goal: "Bake bread at home",
        problem: "My starter collapses overnight and smells of acetone.",
        domains: ["other"],
      }),
      network,
      { now: NOW },
    );
    expect(ranked).toEqual([]);
  });

  it("still finds the right person when the requester picked no domain or skills", () => {
    const ranked = scoreCandidates(
      request({
        title: "Leveraged buyout model questions",
        goal: "Value a company for an acquisition with a DCF and LBO",
        problem: "The debt schedule and the returns waterfall in my LBO look wrong and the terminal value dominates the DCF.",
      }),
      network,
      { now: NOW },
    );
    expect(ranked[0]?.expert.id).toBe("banker");
  });

  it("never matches people with themselves, twice, or beyond their capacity", () => {
    expect(ineligibleReason({ ...lboRequest, requesterId: "banker" }, banker)).toBe("self");
    expect(ineligibleReason(lboRequest, banker, { excludeExpertIds: new Set(["banker"]) })).toBe("already_introduced");
    const busy = { ...banker, stats: { ...banker.stats, introsLast7Days: 2 } };
    expect(ineligibleReason(lboRequest, busy)).toBe("at_capacity");
    expect(scoreCandidates(lboRequest, [busy, ...network.slice(1)], { now: NOW }).map((r) => r.expert.id)).not.toContain("banker");
  });

  it("only sends mentorship requests to people open to mentoring", () => {
    const mentorship = { ...securityRequest, kind: "mentorship" as const };
    expect(ineligibleReason(mentorship, securityEngineer)).toBe("not_mentoring");
    expect(ineligibleReason(mentorship, { ...securityEngineer, openToMentoring: true })).toBeNull();
  });

  it("prefers the better-rated of two otherwise identical experts", () => {
    const twin = expert({
      ...banker,
      id: "banker-2",
      stats: { ...banker.stats, ratingCount: 6, ratingSum: 30, introsAccepted: 6, totalIntros: 6 },
    });
    const poor = expert({
      ...banker,
      id: "banker-3",
      stats: { ...banker.stats, ratingCount: 6, ratingSum: 12, introsExpired: 6, totalIntros: 12 },
    });
    const ranked = scoreCandidates(lboRequest, [poor, twin, designer], { now: NOW });
    expect(ranked.map((r) => r.expert.id)).toEqual(["banker-2", "banker-3"]);
  });

  it("spreads load: a busier expert ranks below an equally good free one", () => {
    const free = expert({ ...banker, id: "free", weeklyCapacity: 4 });
    const loaded = expert({ ...banker, id: "loaded", weeklyCapacity: 4, stats: { ...banker.stats, introsLast7Days: 3, totalIntros: 3 } });
    const ranked = scoreCandidates(lboRequest, [loaded, free], { now: NOW });
    expect(ranked[0].expert.id).toBe("free");
  });

  it("is deterministic", () => {
    const a = scoreCandidates(securityRequest, network, { now: NOW });
    const b = scoreCandidates(securityRequest, [...network].reverse(), { now: NOW });
    expect(a.map((r) => [r.expert.id, r.score])).toEqual(b.map((r) => [r.expert.id, r.score]));
  });
});

describe("explainMatch", () => {
  it("writes specific, second-person reasons from the breakdown", () => {
    const [top] = scoreCandidates(lboRequest, network, { now: NOW });
    const reasons = explainMatch(lboRequest, top);
    expect(reasons.source).toBe("heuristic");
    expect(reasons.bullets.length).toBeGreaterThanOrEqual(2);
    expect(reasons.bullets.join(" ")).toMatch(/lbo/i);
    expect(reasons.bullets.join(" ")).toMatch(/9\+ years/);
    expect(reasons.helpWith).toMatch(/balance sheet does not balance/);
    expect(reasons.headline).toMatch(/Claude/);
  });
});

describe("explanation copy", () => {
  it("tells the requester why this expert, with the pronouns the right way round", () => {
    const [match] = scoreCandidates(lboRequest, [banker], { minScore: 0, now: NOW });
    const reasons = explainMatch(lboRequest, match);
    expect(reasons.forRequester).toHaveLength(reasons.bullets.length);

    // To the expert: "you" is the expert, "they" the requester.
    expect(reasons.bullets.join(" ")).toMatch(/\byou(r)?\b/i);
    expect(reasons.bullets.join(" ")).not.toContain("{expert}");

    // To the requester: the expert is named, and "you" never means the expert.
    const lines = reasonsForRequester(reasons, "Priya");
    expect(lines).toHaveLength(reasons.bullets.length);
    const text = lines.join(" ");
    expect(text).toContain("Priya");
    expect(text).not.toContain("{expert}");
    expect(text).not.toMatch(/\byou listed\b|\byour lane\b|\bYou know\b|\btheir write-up\b|\bthis request\b/);
  });

  it("turns older, expert-only reasons around for the requester", () => {
    const legacy = {
      headline: "",
      helpWith: "",
      source: "heuristic" as const,
      bullets: [
        "This is squarely in your lane: you listed “LBO models” under Financial modeling & valuation.",
        "You know LBO and Excel – which comes up in their write-up.",
        "They're looking for ongoing guidance, and you've said you're open to mentoring.",
        "People you've helped here rated those conversations 4.8/5.",
      ],
    };
    expect(reasonsForRequester(legacy, "Dana")).toEqual([
      "This is squarely in Dana's lane: Dana listed “LBO models” under Financial modeling & valuation.",
      "Dana knows LBO and Excel – which comes up in your write-up.",
      "You're looking for ongoing guidance, and Dana has said Dana is open to mentoring.",
      "People Dana has helped here rated those conversations 4.8/5.",
    ]);
    // Reasons written for the requester win only when they line up one-to-one with the originals.
    expect(reasonsForRequester({ ...legacy, forRequester: ["{expert} is great."] }, "Dana")[0]).toContain("Dana's lane");
  });

  it("writes field and skill names the way a person would", () => {
    expect(domainPhrase("financial-modeling")).toBe("financial modeling & valuation");
    expect(domainPhrase("llm-apps")).toBe("LLM apps, prompts & agents");
    expect(domainPhrase("devops-cloud")).toBe("DevOps, cloud & infrastructure");
    expect(domainPhrase("other")).toBeNull();
    expect(skillLabel("lbo")).toBe("LBO");
    expect(skillLabel("next.js")).toBe("Next.js");
    expect(skillLabel("typography")).toBe("typography");
    expect(skillLabel("typography", { capitalize: true })).toBe("Typography");
  });

  it("names the expert's own field and never understates their experience for an adjacent match", () => {
    const analyst = expert({
      id: "analyst",
      expertise: [
        {
          domain: "data-analysis",
          title: "Sanity-checking analyses and experiments",
          skills: ["statistics", "a/b testing", "python"],
          years: 6,
          description: "Churn analyses, regressions that may be overfit, significance testing and evaluation design.",
          proof: "",
        },
      ],
    });
    const ragRequest = request({
      id: "rag",
      title: "Support chatbot built on our docs keeps making things up",
      goal: "A chatbot that answers customer questions from our manuals.",
      aiOutputSummary: "A Python app that chunks PDFs, stores embeddings and answers with retrieval.",
      problem: "It answers with terms that are in no document. I don't know how to test or evaluate it before customers see it.",
      domains: ["llm-apps"],
    });
    const [match] = scoreCandidates(ragRequest, [analyst], { minScore: 0, now: NOW });
    const reasons = explainMatch(ragRequest, match);
    expect(reasons.area).toBe("data-analysis");
    // The score may discount years in a neighbouring field, but the copy must not print a made-up number.
    for (const line of [reasons.headline, ...reasons.bullets]) {
      const years = line.match(/(\d+)\+ years/);
      if (years) expect(Number(years[1])).toBe(6);
    }
  });
});

describe("LLM re-ranking", () => {
  const shortlist = scoreCandidates(securityRequest, network, { now: NOW });

  function fakeClient(result: unknown, stopReason = "end_turn") {
    const calls: unknown[] = [];
    return {
      calls,
      client: {
        beta: {
          messages: {
            parse: async (params: unknown) => {
              calls.push(params);
              return { stop_reason: stopReason, parsed_output: result };
            },
          },
        },
      } as never,
    };
  }

  it("maps candidate keys back to experts and never sends names or emails", async () => {
    const { client, calls } = fakeClient({
      assessments: shortlist.map((c, i) => ({
        candidate: `c${i + 1}`,
        fit: i === 0 ? 92 : 35,
        verdict: i === 0 ? "strong" : "not_a_fit",
        headline: "You review auth flows for a living.",
        reasons: ["You have led appsec reviews of Next.js apps.", "They cannot tell if users can read each other's data."],
        reasons_for_requester: ["{expert} has led appsec reviews of Next.js apps.", "You cannot tell if users can read each other's data."],
        help_with: "Walk through their auth and API routes and list what to fix before launch.",
      })),
    });
    const out = await rerankWithLlm(securityRequest, shortlist, { model: "claude-opus-5-6", effort: "medium", client });
    expect(out).not.toBeNull();
    expect(reasonsForRequester(out!.get(shortlist[0].expert.id)!.reasons, "Wei")).toEqual([
      "Wei has led appsec reviews of Next.js apps.",
      "You cannot tell if users can read each other's data.",
    ]);
    expect(out!.get(shortlist[0].expert.id)?.fit).toBe(92);
    expect(out!.get(shortlist[0].expert.id)?.reasons.source).toBe("llm");

    const sent = JSON.stringify(calls[0]);
    for (const c of shortlist) expect(sent).not.toContain(c.expert.name);
    expect(sent).toContain("claude-opus-5-6");

    const merged = applyLlmAssessments(shortlist, out as Map<string, LlmAssessment>);
    expect(merged).toHaveLength(1);
    expect(merged[0].candidate.expert.id).toBe("security");
    expect(merged[0].candidate.breakdown.llmFit).toBe(92);
  });

  it("falls back cleanly on refusals, schema failures and thrown errors", async () => {
    const refused = fakeClient(null, "refusal");
    expect(await rerankWithLlm(securityRequest, shortlist, { model: "m", effort: "low", client: refused.client })).toBeNull();

    const schemaFailed = fakeClient(null, "schema_enforcement_failed");
    expect(await rerankWithLlm(securityRequest, shortlist, { model: "m", effort: "low", client: schemaFailed.client })).toBeNull();

    const throwing = {
      beta: {
        messages: {
          parse: async () => {
            throw new Error("network down");
          },
        },
      },
    } as never;
    expect(await rerankWithLlm(securityRequest, shortlist, { model: "m", effort: "low", client: throwing })).toBeNull();
  });

  it("keeps heuristic candidates the model skipped", () => {
    const merged = applyLlmAssessments(shortlist, new Map());
    expect(merged.map((m) => m.candidate.expert.id)).toEqual(shortlist.map((c) => c.expert.id));
    expect(merged.every((m) => m.reasons === undefined)).toBe(true);
  });
});

// Keep unused fixtures referenced so the network stays honest if someone edits it.
void [frontendDev, lawyer];
