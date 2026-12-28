import Link from "next/link";
import { Container } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

const EXAMPLES = [
  {
    field: "Financial modeling",
    title: "My LBO model doesn't balance after year two",
    built: "A three-statement model with a debt schedule, built in Excel with Claude.",
    expert: "An investment banking associate who builds these weekly",
  },
  {
    field: "Application security",
    title: "Is my booking app safe to put real customers on?",
    built: "A Next.js app with auth and payments, mostly written by an AI coding agent.",
    expert: "A security engineer who reviews auth flows for a living",
  },
  {
    field: "Brand & visual design",
    title: "My landing page looks like every other AI-made site",
    built: "A full marketing site, generated from a prompt and a logo.",
    expert: "A brand designer with ten years of identity work",
  },
  {
    field: "Contracts",
    title: "Can I send this services agreement to my first client?",
    built: "A contract drafted from a few paragraphs of what I wanted.",
    expert: "A commercial lawyer who can say which clauses will bite",
  },
  {
    field: "Data analysis",
    title: "I can't tell if this churn analysis is right",
    built: "A notebook with cohort charts and a regression I don't fully follow.",
    expert: "A data scientist who knows where these analyses go wrong",
  },
  {
    field: "Go-to-market",
    title: "Does my pricing page make sense for B2B buyers?",
    built: "Three tiers, a comparison table and copy, written in an afternoon.",
    expert: "A product marketer who has priced software before",
  },
];

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="border-line overflow-hidden border-b">
        <Container className="grid items-center gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
          <div>
            <p className="eyebrow">Peer expertise for the AI era</p>
            <h1 className="display mt-4 text-[44px] leading-[1.05] sm:text-6xl">
              AI got you 80% of the way. <em className="text-accent">An expert</em> gets you the rest.
            </h1>
            <p className="text-body mt-6 max-w-xl text-lg leading-relaxed">
              You built a financial model, an app or a contract with AI, and now you&apos;re stuck on something you can&apos;t judge yourself. Describe it once.
              We find the person in the network who does that for a living, tell them why they&apos;re the right fit, and set up a call.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/requests/new" className="btn btn-primary btn-lg">
                Ask for a second look
              </Link>
              <Link href="/join?intent=help" className="btn btn-secondary btn-lg">
                Offer your expertise
              </Link>
            </div>
            <p className="text-muted mt-5 text-sm">Free. No pitch decks, no cold outreach. Open source.</p>
          </div>

          <IntroEmailPreview />
        </Container>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 py-20">
        <Container>
          <p className="eyebrow">How it works</p>
          <h2 className="display mt-3 max-w-2xl text-4xl leading-tight">Three steps from “I&apos;m stuck” to a calendar invite</h2>
          <ol className="mt-12 grid gap-8 md:grid-cols-3">
            {[
              {
                title: "Say what you built and where it breaks",
                body: "What you were trying to do, what the AI gave you, the repo or file, and the exact thing you can't fix. Five minutes, and it's the brief an expert actually wants.",
              },
              {
                title: "We match, and explain the match",
                body: "Every expert is ranked on field, skills, track record and time zone. The three best fits get an email with your problem and the specific reason they're the right person.",
              },
              {
                title: "Pick a time and talk",
                body: "The first to say yes offers a few times. You choose one, and you both get a calendar invite and a video link. Afterwards, tell us how it went.",
              },
            ].map((step, index) => (
              <li key={step.title} className="relative">
                <span className="display text-accent-line text-6xl leading-none" aria-hidden>
                  {index + 1}
                </span>
                <h3 className="text-ink mt-3 text-lg font-semibold">{step.title}</h3>
                <p className="text-body mt-2 leading-relaxed">{step.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Examples */}
      <section className="bg-sunken border-line border-y py-20">
        <Container>
          <p className="eyebrow">What people bring</p>
          <h2 className="display mt-3 max-w-2xl text-4xl leading-tight">Good enough to exist. Not yet good enough to trust.</h2>
          <p className="text-body mt-4 max-w-2xl text-lg leading-relaxed">
            AI lets you work far outside your own expertise. The last stretch, knowing whether it&apos;s <em>right</em>, still takes someone who has done it
            many times.
          </p>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {EXAMPLES.map((example) => (
              <li key={example.title} className="card card-pad flex flex-col">
                <span className="chip chip-accent self-start">{example.field}</span>
                <h3 className="text-ink mt-3 text-[17px] leading-snug font-semibold">“{example.title}”</h3>
                <p className="text-muted mt-2 text-sm leading-relaxed">{example.built}</p>
                <p className="border-line text-body mt-auto border-t pt-3 text-sm">
                  <span className="text-faint">Matched with:</span> {example.expert}
                </p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* For experts */}
      <section className="py-20">
        <Container className="grid gap-12 lg:grid-cols-2">
          <div>
            <p className="eyebrow">For experts</p>
            <h2 className="display mt-3 text-4xl leading-tight">Thirty minutes, spent where it counts</h2>
            <p className="text-body mt-4 text-lg leading-relaxed">
              You already answer “quick questions” from friends of friends. Here they arrive with context, in your actual field, at a pace you set. And when
              you&apos;re the one out of your depth, the network is there for you too.
            </p>
            <Link href="/join?intent=help" className="btn btn-primary btn-lg mt-8">
              Join as an expert
            </Link>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2">
            {[
              ["Only what fits", "You hear about a request when your fields and skills match it, with the reason spelled out."],
              ["You set the ceiling", "One introduction a week, or five. Pause any time. We never send more than you asked for."],
              ["A real brief", "What they tried, what the AI produced, the files, the precise problem. No “can I pick your brain?”"],
              ["One click to pass", "Not your thing, or no time? Say so and we ask someone else. It never counts against you."],
              ["Mentorship, if you want", "Some people want a guide for a few months. Opt in and we'll consider you for those."],
              ["A record of help given", "Thank-you notes and ratings build a reputation that makes your future matches better."],
            ].map(([title, body]) => (
              <li key={title}>
                <h3 className="text-ink font-semibold">{title}</h3>
                <p className="text-muted mt-1 text-[15px] leading-relaxed">{body}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* Trust */}
      <section className="border-line border-t py-20">
        <Container>
          <p className="eyebrow">Built to be trusted</p>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                title: "Private by default",
                body: "Experts see your write-up and first name. Your files and links are shown only to people we introduce, and your email only once a call is set up.",
              },
              {
                title: "No spam, by design",
                body: "Emails are capped by the limit each expert sets, every one has a one-click unsubscribe, and links in them can only do the one thing they say.",
              },
              {
                title: "Open source",
                body: "The matching logic is in the open: no black box deciding who gets help. Run your own instance for a company, a university or a community.",
              },
            ].map((item) => (
              <div key={item.title} className="card card-pad">
                <h3 className="text-ink text-lg font-semibold">{item.title}</h3>
                <p className="text-body mt-2 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>

          <div className="bg-accent mt-16 rounded-3xl px-8 py-14 text-center text-white sm:px-16">
            <h2 className="font-display text-4xl leading-tight font-medium tracking-tight">Stuck on the last 20%?</h2>
            <p className="mx-auto mt-3 max-w-xl text-lg text-white/85">Post what you built and where it breaks. Someone who knows will take a look.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/requests/new" className="btn btn-lg text-accent-strong bg-white hover:bg-white/90">
                Ask for a second look
              </Link>
              <Link href="/join" className="btn btn-lg border border-white/40 text-white hover:bg-white/10">
                Join {APP_NAME}
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}

/** A faithful miniature of the email an expert receives. */
function IntroEmailPreview() {
  return (
    <div className="relative" aria-label="Example of the email an expert receives">
      <div className="bg-accent-soft absolute -inset-4 -z-10 rotate-2 rounded-[28px]" aria-hidden />
      <div className="card overflow-hidden shadow-(--shadow-card)">
        <div className="border-line bg-sunken flex items-center gap-2 border-b px-5 py-3 text-xs">
          <span className="text-faint">To:</span>
          <span className="text-body font-medium">Priya, investment banking associate</span>
        </div>
        <div className="space-y-4 p-6">
          <p className="display text-2xl leading-snug">Sam could use your financial modeling expertise</p>
          <div>
            <p className="text-faint text-xs font-semibold tracking-[0.12em] uppercase">Why you</p>
            <ul className="text-body mt-2 space-y-1.5 text-[15px] leading-relaxed">
              <li className="flex gap-2">
                <span className="text-accent">●</span>You build LBO and three-statement models that have to survive diligence.
              </li>
              <li className="flex gap-2">
                <span className="text-accent">●</span>The problem is a debt schedule and cash sweep, which is exactly where these break.
              </li>
              <li className="flex gap-2">
                <span className="text-accent">●</span>Your working days overlap by six hours.
              </li>
            </ul>
          </div>
          <div className="border-accent-line bg-paper rounded-xl border-l-4 px-4 py-3">
            <p className="text-faint text-xs font-semibold tracking-[0.12em] uppercase">Where they&apos;re stuck</p>
            <p className="text-body mt-1.5 text-[15px] leading-relaxed">
              “The balance sheet stops balancing after year two and the IRR looks far too high. I&apos;ve never built one of these and can&apos;t tell
              what&apos;s wrong.”
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="btn btn-primary">I can help</span>
            <span className="text-muted text-sm">Not this time</span>
          </div>
        </div>
      </div>
    </div>
  );
}
