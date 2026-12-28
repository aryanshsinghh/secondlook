/**
 * Fill a development database with a small, believable network so every
 * screen has something on it: experts across fields, people asking for help,
 * and introductions at each stage of their life.
 *
 *   npm run seed
 *
 * Everything goes through the same services the app uses, so the seed is also
 * a smoke test. All addresses are @example.com, and the script refuses to run
 * against production or a real email provider (pass --force to override).
 */
import { eq } from "drizzle-orm";
import { loadEnv } from "./_env";

loadEnv();

interface SeedExpert {
  name: string;
  email: string;
  headline: string;
  bio: string;
  timezone: string;
  openToMentoring?: boolean;
  listedInDirectory?: boolean;
  schedulingUrl?: string;
  expertise: { domain: string; title: string; skills: string[]; years: number; description: string; proof?: string }[];
}

const EXPERTS: SeedExpert[] = [
  {
    name: "Priya Raman",
    email: "priya@example.com",
    headline: "VP, investment banking: leveraged finance and M&A",
    bio: "Nine years building LBO and merger models for mid-market private equity deals. I can usually spot a broken debt schedule in five minutes.",
    timezone: "America/New_York",
    openToMentoring: true,
    listedInDirectory: true,
    expertise: [
      {
        domain: "financial-modeling",
        title: "LBO, DCF and three-statement models that survive diligence",
        skills: ["lbo", "dcf", "three-statement model", "valuation", "sensitivity analysis", "excel"],
        years: 9,
        description: "Debt schedules, cash sweeps, circular references, returns waterfalls, WACC and terminal value sanity checks.",
        proof: "Bulge-bracket leveraged finance, then a mid-market PE fund.",
      },
      {
        domain: "investment-banking",
        title: "M&A deal models and pitch books",
        skills: ["m&a", "accretion/dilution", "pitch books", "due diligence"],
        years: 9,
        description: "Merger models, synergy cases and the story that goes with them.",
      },
    ],
  },
  {
    name: "Tomás Okafor",
    email: "tomas@example.com",
    headline: "Staff security engineer: application security for SaaS",
    bio: "I break web apps before attackers do. Threat modeling, auth flows, the OWASP top ten, cloud misconfigurations.",
    timezone: "Europe/London",
    listedInDirectory: true,
    schedulingUrl: "https://cal.com/tomas-okafor/30min",
    expertise: [
      {
        domain: "security",
        title: "Web application security reviews",
        skills: ["application security", "threat modeling", "owasp", "authentication", "penetration testing"],
        years: 11,
        description: "Reviewing Next.js, Node and Python apps for auth bypass, injection, XSS, CSRF, secrets handling and missing rate limits.",
        proof: "Led appsec at two B2B SaaS companies through SOC 2.",
      },
    ],
  },
  {
    name: "Mei Tanaka",
    email: "mei@example.com",
    headline: "Product designer: UI polish and design systems",
    bio: "Seven years making early-stage products look like someone cared. Typography, spacing, hierarchy, and the ten small things that make a page feel finished.",
    timezone: "Asia/Tokyo",
    openToMentoring: true,
    listedInDirectory: true,
    expertise: [
      {
        domain: "ui-design",
        title: "UI polish and design systems for early-stage products",
        skills: ["ui design", "figma", "typography", "design systems", "visual hierarchy"],
        years: 7,
        description: "Landing pages and app screens that look generic or AI-generated: fixing type scale, colour, spacing, contrast and hierarchy.",
        proof: "Design lead at two seed-stage startups; freelance brand and product work.",
      },
      {
        domain: "brand-identity",
        title: "Brand identity for small companies",
        skills: ["logo design", "brand guidelines", "typography"],
        years: 5,
        description: "Turning a vague idea of a brand into a logo, palette and type system you can actually use.",
      },
    ],
  },
  {
    name: "Daniel Novak",
    email: "daniel@example.com",
    headline: "Senior full-stack engineer: Next.js, Postgres, payments",
    bio: "I build and review production web apps. Happy to look at architecture, data models, and the parts of an AI-written codebase that will hurt later.",
    timezone: "Europe/Berlin",
    listedInDirectory: true,
    expertise: [
      {
        domain: "web-frontend",
        title: "Production Next.js and React apps",
        skills: ["next.js", "react", "typescript", "performance", "accessibility"],
        years: 8,
        description: "App Router, server components, data fetching, state, forms, and getting an AI-generated frontend into a shape a team can maintain.",
      },
      {
        domain: "backend-apis",
        title: "APIs, auth and Postgres data models",
        skills: ["api design", "node.js", "postgres", "authentication", "stripe"],
        years: 8,
        description: "Schema design, migrations, row-level security, webhooks, background jobs and payment integrations.",
        proof: "Staff engineer at a fintech; two apps taken from prototype to paying customers.",
      },
    ],
  },
  {
    name: "Aisha Bello",
    email: "aisha@example.com",
    headline: "Commercial lawyer: SaaS contracts and privacy",
    bio: "In-house counsel for software companies. I read the contract an AI drafted and tell you which three clauses will cause trouble.",
    timezone: "Africa/Lagos",
    listedInDirectory: true,
    expertise: [
      {
        domain: "legal-contracts",
        title: "Services agreements, SaaS terms and NDAs",
        skills: ["contract review", "saas agreements", "nda", "terms of service"],
        years: 10,
        description: "Liability caps, IP assignment, payment terms, termination, and what a first-time founder should never sign.",
        proof: "General counsel at a Series B SaaS company.",
      },
      {
        domain: "privacy-compliance",
        title: "GDPR and privacy policies for small products",
        skills: ["gdpr", "privacy policy", "soc 2"],
        years: 6,
        description: "Privacy notices, data processing agreements and what you actually have to do before launch.",
      },
    ],
  },
  {
    name: "Lucas Ferreira",
    email: "lucas@example.com",
    headline: "Data scientist: experimentation and product analytics",
    bio: "I check whether the analysis says what you think it says. Cohorts, regressions, A/B tests, and honest uncertainty.",
    timezone: "America/Sao_Paulo",
    openToMentoring: true,
    expertise: [
      {
        domain: "data-analysis",
        title: "Sanity-checking analyses and experiments",
        skills: ["statistics", "a/b testing", "sql", "python", "cohort analysis"],
        years: 6,
        description: "Churn and retention analyses, regression that may be overfit, significance testing, and dashboards that mislead.",
        proof: "Analytics lead at a consumer subscription company.",
      },
    ],
  },
  {
    name: "Hannah Weiss",
    email: "hannah@example.com",
    headline: "Product marketer: positioning and pricing for B2B SaaS",
    bio: "I help founders say what their product is and charge for it properly.",
    timezone: "America/Los_Angeles",
    listedInDirectory: true,
    expertise: [
      {
        domain: "pricing",
        title: "Pricing pages and packaging for B2B software",
        skills: ["pricing strategy", "packaging", "saas metrics", "positioning"],
        years: 8,
        description: "Tiers, value metrics, discounting, and whether your pricing page answers the buyer's actual question.",
        proof: "Led pricing at two B2B SaaS companies from $1M to $20M ARR.",
      },
      {
        domain: "copywriting",
        title: "Landing page copy that converts",
        skills: ["landing pages", "messaging", "positioning"],
        years: 8,
        description: "Headlines, value propositions and rewriting AI copy so it sounds like a company with a point of view.",
      },
    ],
  },
  {
    name: "Arjun Mehta",
    email: "arjun@example.com",
    headline: "ML engineer: LLM applications, RAG and evals",
    bio: "I build retrieval pipelines and the evals that tell you whether they work.",
    timezone: "Asia/Kolkata",
    openToMentoring: true,
    listedInDirectory: true,
    expertise: [
      {
        domain: "llm-apps",
        title: "RAG pipelines, agents and evaluation",
        skills: ["rag", "prompt engineering", "evals", "agents", "llm", "python"],
        years: 4,
        description:
          "Chunking and retrieval quality, hallucination checks, tool use, cost and latency, and building a small eval set that catches regressions.",
        proof: "Shipped LLM features used by 200k people.",
      },
    ],
  },
  {
    name: "Sofia Lindqvist",
    email: "sofia@example.com",
    headline: "Startup CFO: fundraising and financial planning",
    bio: "Fractional CFO for seed and Series A companies. Models, decks, cap tables and awkward investor questions.",
    timezone: "Europe/Stockholm",
    listedInDirectory: true,
    expertise: [
      {
        domain: "fundraising",
        title: "Pitch decks, cap tables and investor readiness",
        skills: ["pitch deck", "cap table", "term sheets", "data room"],
        years: 12,
        description: "What investors look for in a seed deck, cap table mistakes, dilution maths and term sheet red flags.",
        proof: "Raised over $60M across eight companies.",
      },
      {
        domain: "startup-finance",
        title: "Operating models and unit economics",
        skills: ["unit economics", "saas metrics", "budgeting", "runway", "excel"],
        years: 12,
        description: "Revenue forecasts, burn, runway, CAC and LTV that hold up when someone pushes on the assumptions.",
      },
    ],
  },
  {
    name: "Kwame Asante",
    email: "kwame@example.com",
    headline: "Platform engineer: AWS, Docker and CI/CD",
    bio: "I get apps deployed and keep them up without a platform team.",
    timezone: "Africa/Accra",
    expertise: [
      {
        domain: "devops-cloud",
        title: "Deploying and operating small production systems",
        skills: ["aws", "docker", "ci/cd", "terraform", "kubernetes"],
        years: 9,
        description: "Getting an AI-built app off a laptop: containers, environments, secrets, backups, monitoring and cost.",
        proof: "Ran infrastructure for a 40-engineer company.",
      },
    ],
  },
];

const ASKERS = [
  { name: "Sam Rivera", email: "sam@example.com", headline: "Buying a small manufacturing business", timezone: "America/Chicago" },
  { name: "Nora Haddad", email: "nora@example.com", headline: "Founder building a booking app for salons", timezone: "Europe/Paris" },
  { name: "Ben Carter", email: "ben@example.com", headline: "Freelance consultant", timezone: "America/Toronto" },
];

async function main() {
  const { getConfig } = await import("@/lib/config");
  const config = getConfig();
  const force = process.argv.includes("--force");

  if ((config.isProduction || config.email.provider !== "console") && !force) {
    console.error("Refusing to seed: this looks like a real deployment (production mode or a real email provider).");
    console.error("The seed creates @example.com members and queues emails to them. Pass --force if you are sure.");
    process.exit(1);
  }
  if (!config.database.url) {
    // The embedded database can only be opened by one process at a time.
    const running = await fetch(`${config.appUrl}/api/health`, { signal: AbortSignal.timeout(1500) }).then(
      (response) => response.ok,
      () => false,
    );
    if (running) {
      console.error(`The app is running at ${config.appUrl}. Stop it first: the embedded database allows one process at a time.`);
      process.exit(1);
    }
  }

  const { closeDb, getDb } = await import("@/lib/db");
  const { emails, helpRequests, intros, users } = await import("@/lib/db/schema");
  const { registerMember } = await import("@/lib/services/members");
  const { createRequest, getRequestBundle } = await import("@/lib/services/requests");
  const { runMatching } = await import("@/lib/services/matching");
  const { acceptIntro, completeIntro, confirmSlot, submitFeedback } = await import("@/lib/services/intros");
  const { joinSchema, requestSchema, respondSchema } = await import("@/lib/validation");
  const { hoursFromNow } = await import("@/lib/time");

  const db = await getDb();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, EXPERTS[0].email)).limit(1);
  if (existing) {
    console.log("Already seeded (priya@example.com exists). Delete .data/ to start over.");
    await closeDb();
    return;
  }

  /** Join through the real form handler, then confirm the address directly. */
  const join = async (input: Record<string, unknown>) => {
    const parsed = joinSchema.parse({ acceptTerms: true, ...input });
    await registerMember(parsed);
    const [user] = await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.email, parsed.email)).returning();
    return user;
  };

  console.log("Creating members…");
  const experts = new Map<string, Awaited<ReturnType<typeof join>>>();
  for (const expert of EXPERTS) {
    experts.set(expert.email, await join({ ...expert, canHelp: true, weeklyCapacity: 3 }));
  }
  const [sam, nora, ben] = await Promise.all(ASKERS.map((asker) => join({ ...asker, canHelp: false, expertise: [] })));

  console.log("Posting requests and running the matching engine…");
  const post = async (user: typeof sam, input: Record<string, unknown>) => {
    const request = await createRequest(user, requestSchema.parse(input));
    const outcome = await runMatching(request.id);
    console.log(`  “${request.title}” → ${outcome.status}${outcome.status === "sent" ? ` (${outcome.introIds.length} asked)` : ""}`);
    return request;
  };
  const introsFor = async (requestId: string) => (await getRequestBundle(requestId))!.intros;

  // 1. A finished conversation, with feedback both ways.
  const lbo = await post(sam, {
    title: "LBO model for a small manufacturing acquisition doesn't balance",
    goal: "I'm evaluating buying a small manufacturing business and wanted a leveraged buyout model to see what the returns look like at different purchase prices.",
    aiTool: "Claude",
    aiOutputSummary: "An Excel workbook with an income statement, balance sheet, cash flow statement, a debt schedule and an IRR calculation.",
    problem:
      "The balance sheet stops balancing after year two and the IRR looks far too high. I think the debt schedule and the cash sweep are wrong, but I've never built one of these and can't tell.",
    desiredOutcome: "A model I can show a lender without embarrassing myself.",
    domains: ["financial-modeling"],
    skills: ["lbo", "excel"],
    links: [{ label: "Model (view only)", url: "https://docs.example.com/lbo-model-v3" }],
  });
  {
    const [intro] = (await introsFor(lbo.id)).filter((i) => i.expert.name === "Priya Raman");
    if (intro) {
      const slot = hoursFromNow(30);
      await acceptIntro(
        intro.id,
        intro.expertId,
        respondSchema.parse({
          mode: "slots",
          slots: [slot.toISOString()],
          note: "Send me the file beforehand if you can. I suspect the sweep is hitting cash before the revolver.",
        }),
      );
      await confirmSlot(intro.id, sam.id, slot.toISOString());
      await completeIntro(intro.id, null);
      await submitFeedback(intro.id, sam.id, {
        rating: 5,
        happened: true,
        comment: "Priya found the broken cash sweep in ten minutes and showed me how to check a model like this myself.",
      });
      await submitFeedback(intro.id, intro.expertId, { rating: 5, happened: true, comment: "Sam came prepared, with the file open and specific questions." });
    }
  }

  // 2. A call on the calendar.
  const security = await post(nora, {
    title: "Is my AI-built booking app safe to put real customers on?",
    goal: "I built a booking and payments app for hair salons. It's a Next.js app with Supabase auth and Stripe, and three salons are waiting to use it.",
    aiTool: "Claude Code",
    aiOutputSummary: "The whole codebase: about 60 files, login, a dashboard for salon owners, public booking pages and Stripe checkout.",
    problem:
      "I have no security background. I don't know whether one salon can see another's customers, whether the login can be bypassed, or what I've left exposed. I need someone to tell me what would get me in trouble.",
    desiredOutcome: "A short list of what to fix before launch, in order.",
    domains: ["security", "web-frontend"],
    skills: ["next.js", "authentication", "supabase"],
    urgency: "high",
    links: [{ label: "Repository", url: "https://github.com/example/salon-booking" }],
  });
  {
    const [intro] = (await introsFor(security.id)).filter((i) => i.expert.name === "Daniel Novak");
    if (intro) {
      const slot = hoursFromNow(52);
      await acceptIntro(
        intro.id,
        intro.expertId,
        respondSchema.parse({
          mode: "slots",
          slots: [slot.toISOString(), hoursFromNow(76).toISOString()],
          durationMinutes: 45,
          note: "Row-level security is where I'd start.",
        }),
      );
      await confirmSlot(intro.id, nora.id, slot.toISOString());
    }
  }

  // 3. An expert has said yes; the requester needs to pick a time.
  const design = await post(ben, {
    title: "My landing page looks like every other AI-made site",
    goal: "I'm launching a consulting practice and built the site with an AI site builder from a prompt and my logo.",
    aiTool: "v0",
    aiOutputSummary: "A one-page site: hero, services, testimonials and a contact form, in a purple gradient I didn't ask for.",
    problem: "It looks generic and a bit amateur, and I can't say why. The typography and spacing feel off, but when I change things it gets worse.",
    desiredOutcome: "Three or four specific changes that make it look deliberate.",
    domains: ["ui-design"],
    skills: ["typography", "figma"],
    links: [{ label: "Live site", url: "https://carter-consulting.example.com" }],
  });
  {
    const [intro] = (await introsFor(design.id)).filter((i) => i.expert.name === "Mei Tanaka");
    if (intro) {
      await acceptIntro(
        intro.id,
        intro.expertId,
        respondSchema.parse({
          mode: "slots",
          slots: [hoursFromNow(40).toISOString(), hoursFromNow(64).toISOString(), hoursFromNow(88).toISOString()],
          note: "Happy to. Bring the Figma file or the live URL.",
        }),
      );
    }
  }

  // 4. Waiting on experts (shows up as "could use your help" for them).
  await post(sam, {
    title: "Can I send this services agreement to my first client?",
    goal: "After the acquisition I'll be selling maintenance contracts. I had an AI draft a services agreement from a few paragraphs describing what I wanted.",
    aiTool: "ChatGPT",
    aiOutputSummary: "A nine-page agreement covering scope, fees, liability, IP and termination.",
    problem:
      "It reads well, but I can't tell which clauses are standard and which would hurt me. The limitation of liability and the termination terms worry me most.",
    desiredOutcome: "To know what to change before I send it, and what needs a lawyer in my state.",
    domains: ["legal-contracts"],
    skills: ["contract review"],
  });
  await post(nora, {
    title: "Does my pricing make sense for salons?",
    goal: "I need to charge for the booking app. I asked an AI for a pricing page and it gave me three tiers.",
    aiTool: "Claude",
    aiOutputSummary: "Starter, Pro and Business tiers at $19, $49 and $99 a month, with a feature comparison table.",
    problem: "I have no idea whether per-location or per-stylist pricing is right, or whether three tiers is too many for a tiny product.",
    domains: ["pricing"],
    kind: "working_session",
  });

  // 5. Nobody fits yet: stays on the members' board.
  await post(ben, {
    title: "Editing a client testimonial video made with AI tools",
    goal: "I recorded three client testimonials and used an AI video editor to cut them into a 90-second reel for the site.",
    aiTool: "Descript",
    aiOutputSummary: "A 90-second cut with captions and background music.",
    problem: "The pacing drags, the cuts feel abrupt and the music fights the voices. I don't know the conventions well enough to fix it.",
    domains: ["motion-video"],
  });

  // Make the timeline look lived-in: the finished request happened a couple of weeks ago.
  await db
    .update(helpRequests)
    .set({ createdAt: hoursFromNow(-24 * 16) })
    .where(eq(helpRequests.id, lbo.id));
  // Nothing in the seed should be delivered if someone later switches on a real email provider.
  await db.update(emails).set({ status: "sent", sentAt: new Date() }).where(eq(emails.status, "queued"));

  const introCount = (await db.select({ id: intros.id }).from(intros)).length;
  console.log(`\nDone: ${EXPERTS.length} experts, ${ASKERS.length} people asking, 6 requests, ${introCount} introductions.`);
  console.log("\nTry it:");
  console.log("  npm run dev");
  console.log("  → sign in at /login as  sam@example.com  (asked for help)  or  priya@example.com  (expert)");
  console.log("  → the sign-in link appears at /dev/emails");
  console.log("  → add your own address to ADMIN_EMAILS in .env.local to see /admin");
  await closeDb();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
