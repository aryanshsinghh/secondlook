import { EMPTY_STATS, type ExpertCandidate, type RequestProfile } from "@/lib/matching/score";

/** A small, realistic network used by the matching tests and the seed script. */

export function expert(partial: Partial<ExpertCandidate> & Pick<ExpertCandidate, "id" | "expertise">): ExpertCandidate {
  return {
    name: partial.id,
    headline: "",
    bio: "",
    timezone: "UTC",
    openToMentoring: false,
    weeklyCapacity: 2,
    stats: { ...EMPTY_STATS },
    ...partial,
  };
}

export const banker = expert({
  id: "banker",
  name: "Priya Raman",
  headline: "VP, Investment Banking – leveraged finance and M&A",
  bio: "Nine years building LBO and merger models for mid-market private equity deals. I review models for a living and can usually spot a broken debt schedule in five minutes.",
  timezone: "America/New_York",
  openToMentoring: true,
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
      proof: "",
    },
  ],
});

export const securityEngineer = expert({
  id: "security",
  name: "Tomás Okafor",
  headline: "Staff security engineer – application security for SaaS",
  bio: "I break web apps before attackers do. Threat modeling, auth flows, OWASP top ten, cloud misconfigurations.",
  timezone: "Europe/London",
  expertise: [
    {
      domain: "security",
      title: "Web application security reviews",
      skills: ["application security", "threat modeling", "owasp", "authentication", "penetration testing"],
      years: 11,
      description: "Reviewing Next.js, Node and Python apps for auth bypass, injection, XSS, CSRF, secrets handling and rate limiting gaps.",
      proof: "Led appsec at two B2B SaaS companies through SOC 2.",
    },
  ],
});

export const designer = expert({
  id: "designer",
  name: "Mei Tanaka",
  headline: "Product designer – interfaces that look intentional",
  bio: "I turn generic, template-looking screens into products with clear hierarchy, typography and spacing.",
  timezone: "Asia/Tokyo",
  openToMentoring: true,
  expertise: [
    {
      domain: "ui-design",
      title: "UI polish and design systems for early-stage products",
      skills: ["ui design", "figma", "typography", "design systems", "visual hierarchy"],
      years: 7,
      description: "Layout, spacing scales, color, type ramps, component consistency, landing pages.",
      proof: "Design lead at a fintech startup; previously agency work.",
    },
  ],
});

export const frontendDev = expert({
  id: "frontend",
  name: "Arjun Mehta",
  headline: "Senior frontend engineer – React and Next.js",
  bio: "Performance, accessibility and maintainable component architecture.",
  timezone: "Asia/Kolkata",
  expertise: [
    {
      domain: "web-frontend",
      title: "React and Next.js apps that stay fast",
      skills: ["react", "next.js", "typescript", "css", "accessibility", "performance"],
      years: 8,
      description: "App Router, server components, state management, bundle size and Core Web Vitals.",
      proof: "",
    },
  ],
});

export const lawyer = expert({
  id: "lawyer",
  name: "Hannah Weiss",
  headline: "Commercial lawyer for startups",
  bio: "SaaS agreements, NDAs, terms of service and founder paperwork.",
  timezone: "Europe/Berlin",
  expertise: [
    {
      domain: "legal-contracts",
      title: "SaaS contracts and terms of service",
      skills: ["contract review", "nda", "terms of service", "saas agreements"],
      years: 12,
      description: "Liability caps, indemnities, data processing terms, auto-renewal clauses.",
      proof: "",
    },
  ],
});

export const network: ExpertCandidate[] = [banker, securityEngineer, designer, frontendDev, lawyer];

export function request(partial: Partial<RequestProfile>): RequestProfile {
  return {
    id: "req",
    requesterId: "requester",
    requesterTimezone: "UTC",
    title: "",
    goal: "",
    aiTool: "Claude",
    aiOutputSummary: "",
    problem: "",
    desiredOutcome: "",
    domains: [],
    skills: [],
    kind: "review",
    urgency: "normal",
    ...partial,
  };
}

export const lboRequest = request({
  id: "lbo",
  title: "LBO model for a small manufacturing acquisition does not balance",
  goal: "I am evaluating buying a small manufacturing business and wanted a leveraged buyout model to see what returns look like.",
  aiOutputSummary: "Claude built an Excel workbook with an income statement, balance sheet, cash flow statement, a debt schedule and an IRR calculation.",
  problem:
    "The balance sheet does not balance after year two and the IRR looks far too high. I think the debt schedule and cash sweep are wrong but I have never built one of these and cannot tell.",
  desiredOutcome: "A model I can show a lender without embarrassing myself.",
  domains: ["financial-modeling"],
  skills: ["lbo", "excel"],
});

export const securityRequest = request({
  id: "sec",
  title: "Is my AI-built SaaS app safe to launch?",
  goal: "I built a small SaaS product with Cursor and Claude using Next.js and Supabase and I want to launch it to paying customers.",
  aiOutputSummary: "A working web app with login, a dashboard, Stripe checkout and an admin page.",
  problem:
    "I have no idea whether the authentication is secure, whether users can see each other's data, or whether my API routes can be abused. I do not know what a security review even covers.",
  desiredOutcome: "A list of what to fix before launch.",
  domains: ["security", "web-frontend"],
  skills: ["authentication"],
});

export const designRequest = request({
  id: "design",
  title: "My landing page looks generic and amateur",
  goal: "I generated a landing page and dashboard for my product.",
  aiOutputSummary: "A Tailwind page with a hero, three feature cards and a pricing table.",
  problem: "It works but it looks like every other AI-generated site. The spacing and typography feel off and I cannot say why. I am not a designer.",
  desiredOutcome: "Concrete changes that make it look intentional.",
  domains: ["ui-design"],
  skills: [],
});
