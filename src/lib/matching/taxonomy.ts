/**
 * The expertise taxonomy.
 *
 * Two levels: an *area* groups several *domains*. Experts tag each piece of
 * expertise with one domain; requests are tagged with one to three.
 *
 * To add a domain, append it here – there is no database migration. Keep slugs
 * stable: they are stored in `expertise.domain` and `help_requests.domains`.
 */

export interface Domain {
  slug: string;
  label: string;
  area: AreaSlug;
  /** Short helper shown in pickers. */
  hint: string;
  /** Lower-case phrases used to infer the domain from free text. */
  keywords: string[];
  /** Domains outside this area that frequently solve the same problem. */
  related?: string[];
}

export type AreaSlug = "finance" | "engineering" | "data-ai" | "design" | "product-growth" | "legal-ops" | "specialist";

export const AREAS: { slug: AreaSlug; label: string }[] = [
  { slug: "finance", label: "Finance & business" },
  { slug: "engineering", label: "Engineering" },
  { slug: "data-ai", label: "Data & AI" },
  { slug: "design", label: "Design" },
  { slug: "product-growth", label: "Product & growth" },
  { slug: "legal-ops", label: "Legal & operations" },
  { slug: "specialist", label: "Specialist fields" },
];

export const DOMAINS: Domain[] = [
  /* ---------------- Finance & business ---------------- */
  {
    slug: "financial-modeling",
    label: "Financial modeling & valuation",
    area: "finance",
    hint: "DCF, LBO, three-statement models, comps",
    keywords: [
      "financial model",
      "dcf",
      "discounted cash flow",
      "lbo",
      "valuation",
      "three statement",
      "3-statement",
      "wacc",
      "irr",
      "terminal value",
      "comps",
      "sensitivity analysis",
      "cash flow forecast",
      "balance sheet",
      "income statement",
    ],
    related: ["spreadsheets"],
  },
  {
    slug: "investment-banking",
    label: "Investment banking & M&A",
    area: "finance",
    hint: "Deal models, pitch books, due diligence",
    keywords: [
      "investment bank",
      "m&a",
      "merger",
      "acquisition",
      "pitch book",
      "due diligence",
      "accretion",
      "dilution",
      "private equity",
      "buyout",
      "deal",
      "cim",
    ],
  },
  {
    slug: "fundraising",
    label: "Fundraising & venture capital",
    area: "finance",
    hint: "Pitch decks, cap tables, term sheets",
    keywords: [
      "fundraising",
      "raise",
      "seed round",
      "series a",
      "pitch deck",
      "cap table",
      "term sheet",
      "venture capital",
      "investor",
      "safe note",
      "convertible note",
      "data room",
    ],
    related: ["presentation-design"],
  },
  {
    slug: "startup-finance",
    label: "Startup finance & unit economics",
    area: "finance",
    hint: "Runway, budgets, SaaS metrics, FP&A",
    keywords: ["unit economics", "runway", "burn rate", "budget", "fp&a", "cac", "ltv", "mrr", "arr", "churn", "saas metrics", "cohort", "forecast", "p&l"],
    related: ["spreadsheets", "pricing"],
  },
  {
    slug: "accounting-tax",
    label: "Accounting, audit & tax",
    area: "finance",
    hint: "Bookkeeping, GAAP/IFRS, tax structuring",
    keywords: ["accounting", "bookkeeping", "gaap", "ifrs", "audit", "tax", "gst", "vat", "revenue recognition", "reconciliation", "ledger", "invoice"],
  },
  {
    slug: "strategy-consulting",
    label: "Strategy & market sizing",
    area: "finance",
    hint: "TAM/SAM/SOM, competitive analysis, business cases",
    keywords: [
      "market sizing",
      "tam",
      "business plan",
      "business case",
      "competitive analysis",
      "strategy",
      "go to market strategy",
      "consulting",
      "market research",
      "swot",
    ],
    related: ["product-management"],
  },

  /* ---------------- Engineering ---------------- */
  {
    slug: "web-frontend",
    label: "Frontend engineering",
    area: "engineering",
    hint: "React, Next.js, accessibility, performance",
    keywords: [
      "frontend",
      "front-end",
      "react",
      "next.js",
      "nextjs",
      "vue",
      "svelte",
      "css",
      "tailwind",
      "typescript",
      "javascript",
      "accessibility",
      "responsive",
      "web app",
      "website",
      "landing page",
    ],
    related: ["ui-design"],
  },
  {
    slug: "backend-apis",
    label: "Backend & APIs",
    area: "engineering",
    hint: "API design, auth, queues, integrations",
    keywords: [
      "backend",
      "back-end",
      "api",
      "rest",
      "graphql",
      "node",
      "python",
      "django",
      "fastapi",
      "rails",
      "golang",
      "java",
      "microservice",
      "webhook",
      "authentication",
      "oauth",
      "queue",
    ],
  },
  {
    slug: "mobile",
    label: "Mobile apps",
    area: "engineering",
    hint: "iOS, Android, React Native, Flutter",
    keywords: ["mobile app", "ios", "android", "swift", "swiftui", "kotlin", "react native", "flutter", "app store", "play store", "expo"],
  },
  {
    slug: "devops-cloud",
    label: "DevOps, cloud & infrastructure",
    area: "engineering",
    hint: "AWS/GCP/Azure, CI/CD, Kubernetes, cost",
    keywords: [
      "devops",
      "deploy",
      "deployment",
      "aws",
      "gcp",
      "azure",
      "kubernetes",
      "docker",
      "terraform",
      "ci/cd",
      "pipeline",
      "infrastructure",
      "hosting",
      "vercel",
      "monitoring",
      "scaling",
    ],
  },
  {
    slug: "databases",
    label: "Databases & data modeling",
    area: "engineering",
    hint: "Schema design, Postgres, query performance",
    keywords: [
      "database",
      "postgres",
      "postgresql",
      "mysql",
      "mongodb",
      "sql",
      "schema",
      "migration",
      "index",
      "query performance",
      "orm",
      "redis",
      "supabase",
    ],
    related: ["data-engineering"],
  },
  {
    slug: "security",
    label: "Application & cloud security",
    area: "engineering",
    hint: "Threat modeling, auth, OWASP, pen-test prep",
    keywords: [
      "security",
      "cybersecurity",
      "vulnerability",
      "owasp",
      "xss",
      "sql injection",
      "csrf",
      "penetration test",
      "pentest",
      "threat model",
      "encryption",
      "secrets",
      "hardening",
      "soc 2",
      "auth bypass",
      "rate limiting",
    ],
    related: ["privacy-compliance"],
  },
  {
    slug: "architecture",
    label: "Software architecture & code review",
    area: "engineering",
    hint: "System design, refactoring, maintainability",
    keywords: [
      "architecture",
      "system design",
      "code review",
      "refactor",
      "technical debt",
      "scalability",
      "design pattern",
      "monolith",
      "performance",
      "maintainable",
      "codebase",
    ],
  },
  {
    slug: "testing-qa",
    label: "Testing & QA",
    area: "engineering",
    hint: "Test strategy, e2e, CI reliability",
    keywords: ["testing", "unit test", "integration test", "e2e", "playwright", "cypress", "jest", "qa", "test coverage", "flaky"],
  },

  /* ---------------- Data & AI ---------------- */
  {
    slug: "data-analysis",
    label: "Data analysis & statistics",
    area: "data-ai",
    hint: "Experiment design, dashboards, causal inference",
    keywords: [
      "data analysis",
      "statistics",
      "regression",
      "a/b test",
      "hypothesis",
      "dashboard",
      "pandas",
      "tableau",
      "power bi",
      "looker",
      "analytics",
      "significance",
      "survey analysis",
    ],
    related: ["academic-research"],
  },
  {
    slug: "data-engineering",
    label: "Data engineering & pipelines",
    area: "data-ai",
    hint: "ETL, warehouses, dbt, orchestration",
    keywords: ["etl", "data pipeline", "warehouse", "dbt", "airflow", "snowflake", "bigquery", "spark", "kafka", "data lake", "ingestion"],
    related: ["databases"],
  },
  {
    slug: "machine-learning",
    label: "Machine learning & MLOps",
    area: "data-ai",
    hint: "Model training, evaluation, deployment",
    keywords: [
      "machine learning",
      "deep learning",
      "model training",
      "pytorch",
      "tensorflow",
      "scikit",
      "fine-tuning",
      "fine tune",
      "computer vision",
      "nlp",
      "mlops",
      "overfitting",
      "feature engineering",
      "forecasting model",
    ],
  },
  {
    slug: "llm-apps",
    label: "LLM apps, prompts & agents",
    area: "data-ai",
    hint: "RAG, evals, agent design, prompt engineering",
    keywords: [
      "llm",
      "prompt",
      "rag",
      "retrieval",
      "embedding",
      "agent",
      "chatbot",
      "claude",
      "gpt",
      "openai",
      "anthropic",
      "evals",
      "hallucination",
      "vector database",
      "langchain",
      "mcp",
    ],
    related: ["backend-apis"],
  },
  {
    slug: "spreadsheets",
    label: "Spreadsheets & Excel automation",
    area: "data-ai",
    hint: "Formulas, Power Query, Apps Script, VBA",
    keywords: ["excel", "spreadsheet", "google sheets", "formula", "vlookup", "xlookup", "pivot table", "macro", "vba", "apps script", "power query"],
    related: ["financial-modeling", "startup-finance"],
  },

  /* ---------------- Design ---------------- */
  {
    slug: "ui-design",
    label: "UI & visual design",
    area: "design",
    hint: "Layout, typography, design systems, polish",
    keywords: [
      "ui design",
      "user interface",
      "visual design",
      "typography",
      "layout",
      "design system",
      "figma",
      "color palette",
      "spacing",
      "looks generic",
      "looks amateur",
      "polish",
      "mockup",
      "component library",
    ],
    related: ["web-frontend"],
  },
  {
    slug: "ux-research",
    label: "UX & product research",
    area: "design",
    hint: "User flows, usability testing, onboarding",
    keywords: [
      "ux",
      "user experience",
      "user flow",
      "usability",
      "user research",
      "onboarding flow",
      "wireframe",
      "information architecture",
      "user interview",
      "conversion flow",
    ],
    related: ["product-management"],
  },
  {
    slug: "brand-identity",
    label: "Brand & identity",
    area: "design",
    hint: "Logos, naming, visual identity, guidelines",
    keywords: ["brand", "branding", "logo", "identity", "naming", "brand guidelines", "visual identity", "packaging"],
    related: ["copywriting"],
  },
  {
    slug: "presentation-design",
    label: "Presentations & pitch decks",
    area: "design",
    hint: "Narrative, slide design, data storytelling",
    keywords: ["presentation", "slides", "slide deck", "powerpoint", "keynote", "storytelling", "pitch deck design", "data visualization", "chart design"],
    related: ["fundraising"],
  },
  {
    slug: "motion-video",
    label: "Video, motion & 3D",
    area: "design",
    hint: "Editing, motion graphics, rendering",
    keywords: ["video editing", "motion graphics", "animation", "after effects", "premiere", "blender", "3d", "render", "storyboard"],
  },

  /* ---------------- Product & growth ---------------- */
  {
    slug: "product-management",
    label: "Product management",
    area: "product-growth",
    hint: "Roadmaps, PRDs, prioritisation, discovery",
    keywords: [
      "product management",
      "roadmap",
      "prd",
      "product requirements",
      "prioritization",
      "user stories",
      "mvp",
      "product strategy",
      "feature scoping",
      "product market fit",
    ],
  },
  {
    slug: "growth-marketing",
    label: "Growth & performance marketing",
    area: "product-growth",
    hint: "Paid acquisition, funnels, lifecycle",
    keywords: [
      "growth",
      "marketing",
      "paid ads",
      "google ads",
      "meta ads",
      "funnel",
      "conversion rate",
      "email marketing",
      "lifecycle",
      "retention",
      "attribution",
      "campaign",
    ],
  },
  {
    slug: "seo-content",
    label: "SEO & content",
    area: "product-growth",
    hint: "Technical SEO, content strategy, editorial",
    keywords: ["seo", "search engine", "keyword research", "backlink", "content strategy", "blog", "organic traffic", "content marketing", "editorial"],
  },
  {
    slug: "copywriting",
    label: "Copywriting & messaging",
    area: "product-growth",
    hint: "Positioning, landing-page copy, voice",
    keywords: ["copywriting", "copy", "messaging", "positioning", "tagline", "value proposition", "landing page copy", "tone of voice", "headline"],
  },
  {
    slug: "sales",
    label: "Sales & partnerships",
    area: "product-growth",
    hint: "Outbound, discovery calls, proposals",
    keywords: [
      "sales",
      "outbound",
      "cold email",
      "crm",
      "pipeline review",
      "proposal",
      "partnership",
      "enterprise sales",
      "b2b",
      "discovery call",
      "negotiation",
    ],
  },
  {
    slug: "pricing",
    label: "Pricing & monetisation",
    area: "product-growth",
    hint: "Packaging, willingness-to-pay, pricing pages",
    keywords: ["pricing", "monetization", "monetisation", "packaging", "willingness to pay", "subscription tiers", "freemium"],
    related: ["startup-finance"],
  },

  /* ---------------- Legal & operations ---------------- */
  {
    slug: "legal-contracts",
    label: "Contracts & commercial law",
    area: "legal-ops",
    hint: "MSAs, NDAs, terms of service, founder agreements",
    keywords: [
      "contract",
      "agreement",
      "nda",
      "msa",
      "terms of service",
      "terms and conditions",
      "liability",
      "indemnity",
      "clause",
      "legal review",
      "founder agreement",
      "employment agreement",
    ],
  },
  {
    slug: "privacy-compliance",
    label: "Privacy, compliance & regulatory",
    area: "legal-ops",
    hint: "GDPR, HIPAA, SOC 2, privacy policies",
    keywords: ["gdpr", "privacy policy", "compliance", "hipaa", "soc 2", "iso 27001", "data protection", "regulatory", "ccpa", "dpdp", "kyc"],
    related: ["security"],
  },
  {
    slug: "ip-law",
    label: "IP, trademarks & licensing",
    area: "legal-ops",
    hint: "Patents, trademarks, open-source licences",
    keywords: ["patent", "trademark", "copyright", "intellectual property", "licensing", "open source license", "licence"],
  },
  {
    slug: "hr-people",
    label: "Hiring & people ops",
    area: "legal-ops",
    hint: "Interview loops, comp, performance",
    keywords: ["hiring", "recruiting", "interview", "job description", "compensation", "performance review", "onboarding plan", "hr policy", "esop"],
  },
  {
    slug: "operations",
    label: "Operations & supply chain",
    area: "legal-ops",
    hint: "Process design, logistics, vendor management",
    keywords: ["operations", "supply chain", "logistics", "inventory", "process", "sop", "vendor", "procurement", "fulfilment", "fulfillment"],
  },

  /* ---------------- Specialist ---------------- */
  {
    slug: "academic-research",
    label: "Academic research & papers",
    area: "specialist",
    hint: "Methodology, literature review, peer review",
    keywords: [
      "research paper",
      "thesis",
      "dissertation",
      "literature review",
      "methodology",
      "peer review",
      "citation",
      "journal",
      "study design",
      "academic",
    ],
    related: ["data-analysis"],
  },
  {
    slug: "technical-writing",
    label: "Technical writing & docs",
    area: "specialist",
    hint: "API docs, guides, READMEs, whitepapers",
    keywords: ["documentation", "technical writing", "api docs", "readme", "user guide", "whitepaper", "tutorial", "docs"],
  },
  {
    slug: "healthcare",
    label: "Healthcare & life sciences",
    area: "specialist",
    hint: "Clinical workflows, medical devices, biotech",
    keywords: ["healthcare", "clinical", "medical", "patient", "biotech", "pharma", "fda", "ehr", "diagnosis"],
    related: ["privacy-compliance"],
  },
  {
    slug: "hardware-iot",
    label: "Hardware, electronics & IoT",
    area: "specialist",
    hint: "PCB design, firmware, embedded systems",
    keywords: ["hardware", "pcb", "firmware", "embedded", "arduino", "raspberry pi", "iot", "sensor", "microcontroller", "cad"],
  },
  {
    slug: "education",
    label: "Teaching & curriculum",
    area: "specialist",
    hint: "Course design, assessments, learning science",
    keywords: ["curriculum", "course", "lesson plan", "teaching", "assessment", "syllabus", "learning objectives", "edtech"],
  },
  {
    slug: "other",
    label: "Something else",
    area: "specialist",
    hint: "Describe it in your own words",
    keywords: [],
  },
];

const BY_SLUG = new Map(DOMAINS.map((d) => [d.slug, d]));

export const DOMAIN_SLUGS = DOMAINS.map((d) => d.slug);

export function isDomain(slug: string): boolean {
  return BY_SLUG.has(slug);
}

export function getDomain(slug: string): Domain | undefined {
  return BY_SLUG.get(slug);
}

export function domainLabel(slug: string): string {
  return BY_SLUG.get(slug)?.label ?? slug;
}

/**
 * A domain label for use mid-sentence: "financial modeling & valuation", but
 * "LLM apps, prompts & agents" and "DevOps, cloud & infrastructure" keep their capitals.
 * Returns null for the catch-all domain, which doesn't read as a field.
 */
export function domainPhrase(slug: string | undefined): string | null {
  if (!slug || slug === "other") return null;
  const label = BY_SLUG.get(slug)?.label;
  if (!label) return null;
  return /^[A-Z][a-z]+\b/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

export function areaLabel(slug: AreaSlug): string {
  return AREAS.find((a) => a.slug === slug)?.label ?? slug;
}

export function domainsByArea(): { area: { slug: AreaSlug; label: string }; domains: Domain[] }[] {
  return AREAS.map((area) => ({ area, domains: DOMAINS.filter((d) => d.area === area.slug) }));
}

/**
 * How transferable is expertise in domain `a` to a request in domain `b`?
 * 1 = same domain, 0.55 = explicitly related, 0.3 = same area, 0 = unrelated.
 */
export function domainAffinity(a: string, b: string): number {
  if (a === b) return a === "other" ? 0.2 : 1;
  const da = BY_SLUG.get(a);
  const db = BY_SLUG.get(b);
  if (!da || !db) return 0;
  if (da.related?.includes(b) || db.related?.includes(a)) return 0.55;
  if (da.area === db.area && a !== "other" && b !== "other") return 0.3;
  return 0;
}

/** Suggest up to `limit` domains for a piece of free text (best first). */
export function inferDomains(text: string, limit = 3): string[] {
  const haystack = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  const scored: { slug: string; hits: number }[] = [];
  for (const d of DOMAINS) {
    let hits = 0;
    for (const kw of d.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack)) hits += kw.includes(" ") ? 2 : 1;
    }
    if (hits > 0) scored.push({ slug: d.slug, hits });
  }
  return scored
    .sort((x, y) => y.hits - x.hits)
    .slice(0, limit)
    .map((s) => s.slug);
}

/* ------------------------------------------------------------------ */
/* Skill tag normalisation                                             */
/* ------------------------------------------------------------------ */

/** canonical → alternative spellings. All lower-case. */
const SKILL_ALIASES: Record<string, string[]> = {
  dcf: ["discounted cash flow", "dcf model", "dcf modeling", "dcf modelling", "dcf valuation"],
  lbo: ["leveraged buyout", "lbo model", "lbo modeling", "lbo modelling"],
  "three-statement model": ["3-statement model", "3 statement model", "three statement model", "three-statement modeling"],
  "m&a": ["mergers and acquisitions", "mergers & acquisitions", "m and a"],
  "unit economics": ["unit-economics"],
  excel: ["ms excel", "microsoft excel"],
  "google sheets": ["gsheets", "sheets"],
  react: ["reactjs", "react.js"],
  "next.js": ["nextjs", "next js", "next"],
  "node.js": ["nodejs", "node js", "node"],
  typescript: ["ts"],
  javascript: ["js"],
  python: ["py"],
  postgres: ["postgresql", "psql"],
  kubernetes: ["k8s"],
  aws: ["amazon web services"],
  gcp: ["google cloud", "google cloud platform"],
  "ci/cd": ["cicd", "ci cd", "continuous integration"],
  "application security": ["appsec", "app security", "web security", "web application security"],
  "penetration testing": ["pentest", "pentesting", "pen testing", "pen test"],
  authentication: ["auth", "authn"],
  "threat modeling": ["threat modelling", "threat model"],
  owasp: ["owasp top 10", "owasp top ten"],
  "ui design": ["ui", "user interface design", "interface design"],
  "ux design": ["ux", "user experience", "user experience design"],
  "design systems": ["design system"],
  figma: ["figma design"],
  "machine learning": ["ml"],
  llm: ["llms", "large language models", "large language model"],
  rag: ["retrieval augmented generation", "retrieval-augmented generation"],
  "prompt engineering": ["prompting", "prompt design"],
  seo: ["search engine optimization", "search engine optimisation"],
  "a/b testing": ["ab testing", "a/b test", "split testing", "experimentation"],
  gdpr: ["general data protection regulation"],
  "soc 2": ["soc2", "soc-2"],
  "financial modeling": ["financial modelling", "financial model", "financial models"],
  valuation: ["valuations", "company valuation"],
  "pitch deck": ["pitch decks", "investor deck"],
  "cap table": ["cap tables", "capitalization table"],
  accessibility: ["a11y", "wcag"],
  "system design": ["systems design"],
  sql: ["structured query language"],
};

const ALIAS_TO_CANONICAL = new Map<string, string>();
for (const [canonical, aliases] of Object.entries(SKILL_ALIASES)) {
  ALIAS_TO_CANONICAL.set(canonical, canonical);
  for (const alias of aliases) ALIAS_TO_CANONICAL.set(alias, canonical);
}

/** Lower-case, trim, collapse whitespace, and fold known aliases. */
export function normalizeSkill(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9+#./&\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
  return ALIAS_TO_CANONICAL.get(cleaned) ?? cleaned;
}

export function normalizeSkills(raw: string[], max = 15): string[] {
  const seen = new Set<string>();
  for (const r of raw) {
    const n = normalizeSkill(r);
    if (n.length >= 2) seen.add(n);
    if (seen.size >= max) break;
  }
  return [...seen];
}

const SKILL_LABELS: Record<string, string> = {
  "next.js": "Next.js",
  "node.js": "Node.js",
  react: "React",
  typescript: "TypeScript",
  javascript: "JavaScript",
  python: "Python",
  postgres: "Postgres",
  kubernetes: "Kubernetes",
  docker: "Docker",
  terraform: "Terraform",
  figma: "Figma",
  excel: "Excel",
  supabase: "Supabase",
  stripe: "Stripe",
  tailwind: "Tailwind",
  "google sheets": "Google Sheets",
  powerpoint: "PowerPoint",
  "ci/cd": "CI/CD",
  "soc 2": "SOC 2",
  "m&a": "M&A",
  "a/b testing": "A/B testing",
  "ui design": "UI design",
  "ux design": "UX design",
  "api design": "API design",
  "saas metrics": "SaaS metrics",
  "saas agreements": "SaaS agreements",
};

const ACRONYMS = new Set([
  "ai",
  "api",
  "aws",
  "bi",
  "crm",
  "css",
  "dcf",
  "erp",
  "etl",
  "gcp",
  "gdpr",
  "hipaa",
  "html",
  "ipo",
  "kpi",
  "lbo",
  "llm",
  "ml",
  "nda",
  "nlp",
  "ocr",
  "okr",
  "owasp",
  "ppc",
  "qa",
  "rag",
  "sdk",
  "sem",
  "seo",
  "sql",
  "ui",
  "ux",
  "vc",
]);

/**
 * How a stored (lower-case) skill should be written for people: "lbo" → "LBO",
 * "next.js" → "Next.js". Ordinary words stay lower-case so they read naturally
 * mid-sentence; pass `capitalize` for standalone labels such as chips.
 */
export function skillLabel(skill: string, opts: { capitalize?: boolean } = {}): string {
  const known = SKILL_LABELS[skill];
  if (known) return known;
  if (ACRONYMS.has(skill)) return skill.toUpperCase();
  return opts.capitalize && skill ? skill[0].toUpperCase() + skill.slice(1) : skill;
}

/** Popular tags per domain, used for autocomplete suggestions in forms. */
export const SUGGESTED_SKILLS: Record<string, string[]> = {
  "financial-modeling": ["dcf", "lbo", "three-statement model", "valuation", "sensitivity analysis", "excel"],
  "investment-banking": ["m&a", "lbo", "pitch books", "due diligence", "accretion/dilution"],
  fundraising: ["pitch deck", "cap table", "term sheets", "investor updates", "data room"],
  "startup-finance": ["unit economics", "saas metrics", "budgeting", "runway", "cohort analysis"],
  "web-frontend": ["react", "next.js", "typescript", "css", "accessibility", "performance"],
  "backend-apis": ["api design", "node.js", "python", "authentication", "postgres"],
  security: ["application security", "threat modeling", "owasp", "authentication", "penetration testing"],
  "devops-cloud": ["aws", "docker", "kubernetes", "ci/cd", "terraform"],
  "llm-apps": ["prompt engineering", "rag", "evals", "agents", "llm"],
  "ui-design": ["ui design", "figma", "typography", "design systems", "visual hierarchy"],
  "ux-research": ["ux design", "user flows", "usability testing", "onboarding"],
  "data-analysis": ["statistics", "a/b testing", "sql", "python", "dashboards"],
  "legal-contracts": ["contract review", "nda", "terms of service", "saas agreements"],
  "privacy-compliance": ["gdpr", "soc 2", "privacy policy", "hipaa"],
};
