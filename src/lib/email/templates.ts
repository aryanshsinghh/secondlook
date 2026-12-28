import { getConfig } from "@/lib/config";
import type { EmailAttachment, EmailCategory, FitReasons, RequestKind } from "@/lib/db/schema";
import { reasonsForRequester } from "@/lib/matching/explain";
import { domainLabel, domainPhrase } from "@/lib/matching/taxonomy";
import { joinList, truncate } from "@/lib/matching/text";
import { formatInTimeZone } from "@/lib/time";
import { absoluteUrl, emailPrefsUrl } from "@/lib/urls";
import { type Block, bullets, button, buttons, divider, esc, heading, keyValues, link, p, pHtml, quote, renderEmail, small, subheading } from "./layout";

/**
 * Every email the product sends, as pure functions from data to
 * `{ subject, html, text }`. Preview them all at /dev/emails in development.
 */

export interface BuiltEmail {
  template: string;
  category: EmailCategory;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
}

export interface Person {
  id: string;
  name: string;
  email: string;
  timezone: string;
}

export interface RequestSummary {
  id: string;
  title: string;
  goal: string;
  aiTool: string;
  aiOutputSummary: string;
  problem: string;
  desiredOutcome: string;
  domains: string[];
  kind: RequestKind;
  linkCount: number;
  attachmentCount: number;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

const KIND_ASK: Record<RequestKind, string> = {
  review: "a 30-minute call to look over what they have",
  working_session: "a working session (about 45 minutes) to fix it together",
  mentorship: "an intro call, with the hope of ongoing mentorship if it's a fit",
};

function prefsFooter(userId: string, category: EmailCategory, why: string): Block[] {
  const manage = link("Choose what we send you", emailPrefsUrl(userId));
  const stop = link("stop these emails", emailPrefsUrl(userId, category));
  return [
    {
      html: `<p style="margin:0 0 8px;font:12px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#6B675E;">${esc(why)} ${manage.html} or ${stop.html}.</p>`,
      text: `${why} ${manage.text} or ${stop.text}.\n`,
    },
  ];
}

function artifactLine(r: RequestSummary): string {
  const parts: string[] = [];
  if (r.linkCount > 0) parts.push(`${r.linkCount} link${r.linkCount === 1 ? "" : "s"}`);
  if (r.attachmentCount > 0) parts.push(`${r.attachmentCount} file${r.attachmentCount === 1 ? "" : "s"}`);
  return parts.length ? `They've shared ${joinList(parts)} – you'll see them when you open the request.` : "";
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export function magicLinkEmail(input: { name: string; url: string; isNewAccount: boolean; minutes: number }): BuiltEmail {
  const { appName } = getConfig();
  const blocks = input.isNewAccount
    ? [
        heading(`Confirm your email to join ${appName}`),
        p(`Hi ${firstName(input.name)}, thanks for filling in the form. One click and you're in the network.`),
        button("Confirm and continue", input.url),
        small(`This link works once and expires in ${Math.round(input.minutes / 60)} hours. If you didn't sign up, ignore this email and nothing happens.`),
      ]
    : [
        heading(`Your sign-in link`),
        p(`Hi ${firstName(input.name)}, here's your link to sign in to ${appName}.`),
        button("Sign in", input.url),
        small(`This link works once and expires in ${input.minutes} minutes. If you didn't ask for it, you can ignore this email.`),
      ];
  return {
    template: input.isNewAccount ? "verify-email" : "sign-in",
    category: "auth",
    subject: input.isNewAccount ? `Confirm your email to join ${appName}` : `Your ${appName} sign-in link`,
    ...renderEmail({ preheader: input.isNewAccount ? "One click to join the network." : "Your one-time sign-in link.", blocks }),
  };
}

export function welcomeEmail(input: { user: Person; canHelp: boolean; expertiseCount: number }): BuiltEmail {
  const { appName } = getConfig();
  const blocks: Block[] = [
    heading(`You're in, ${firstName(input.user.name)}`),
    p(
      `${appName} exists for the moment after an AI tool hands you something that looks right, in a field you don't work in. Somebody here does that work for a living, and thirty minutes with them is usually enough.`,
    ),
    subheading("When you're stuck"),
    p(
      "Tell us what you were trying to do, what the AI gave you and where it falls apart. We'll introduce you to the member best placed to help, and tell you why we picked them.",
    ),
    button("Ask for a second look", absoluteUrl("/requests/new")),
  ];
  if (input.canHelp) {
    blocks.push(
      subheading("When someone needs you"),
      p(
        input.expertiseCount > 0
          ? "We'll email you only when a request genuinely matches what you listed, with the context and the reason we thought of you. Say yes or no in one click. You set the limit on how often."
          : "You haven't listed any expertise yet, so we can't match anyone to you. It takes two minutes.",
      ),
      button(input.expertiseCount > 0 ? "Review your profile" : "Add your expertise", absoluteUrl("/profile")),
    );
  }
  return {
    template: "welcome",
    category: "transactional",
    subject: `Welcome to ${appName}`,
    ...renderEmail({ preheader: "How the network works, in one minute.", blocks }),
  };
}

/* ------------------------------------------------------------------ */
/* The intro: "someone could use your expertise"                       */
/* ------------------------------------------------------------------ */

export function introEmail(input: {
  expert: Person;
  requesterFirstName: string;
  request: RequestSummary;
  reasons: FitReasons;
  acceptUrl: string;
  declineUrl: string;
  expiresAt: Date;
  reminder?: boolean;
}): BuiltEmail {
  const { request: r, reasons } = input;
  // Name the expert's own field, not the request's: an adjacent match should still read as true.
  const field = domainPhrase(reasons.area) ?? domainPhrase(r.domains[0]);
  const yourExpertise = field ? `your ${field} expertise` : "your expertise";
  const tool = r.aiTool || "an AI tool";
  const deadline = formatInTimeZone(input.expiresAt, input.expert.timezone, { dateOnly: true });

  const blocks: Block[] = [
    heading(input.reminder ? `Still open: ${input.requesterFirstName} could use your help` : `${input.requesterFirstName} could use ${yourExpertise}`),
    p(
      `Hi ${firstName(input.expert.name)}, ${input.requesterFirstName} built something with ${tool} and has hit the limit of what they can judge on their own. We think you're the right person to look at it.`,
    ),
    subheading("Why you"),
    p(reasons.headline),
    bullets(reasons.bullets),
    subheading("The request"),
    pHtml(`<strong>${esc(r.title)}</strong>`, r.title),
    quote("What they were trying to do", truncate(r.goal, 700)),
    quote(`What ${tool} gave them`, truncate(r.aiOutputSummary, 700)),
    quote("Where they're stuck", truncate(r.problem, 900)),
    quote("What good looks like", truncate(r.desiredOutcome, 500)),
  ];
  const artifacts = artifactLine(r);
  if (artifacts) blocks.push(small(artifacts));
  blocks.push(
    subheading("The ask"),
    p(`${KIND_ASK[r.kind].charAt(0).toUpperCase()}${KIND_ASK[r.kind].slice(1)}. No prep expected, and you choose the time.`),
    buttons({ label: "I can help", url: input.acceptUrl }, { label: "Not this time", url: input.declineUrl }),
    small(`We'll hold this for you until ${deadline}. If it's not for you, saying so lets us ask someone else straight away.`),
  );

  return {
    template: input.reminder ? "intro-reminder" : "intro",
    category: "intros",
    subject: input.reminder ? `Reminder: ${r.title}` : `${input.requesterFirstName} could use ${yourExpertise}: ${truncate(r.title, 70)}`,
    ...renderEmail({
      preheader: reasons.helpWith || truncate(r.problem, 120),
      blocks,
      footer: prefsFooter(input.expert.id, "intros", "You're getting this because you offered your expertise to the network."),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Requester-side status                                               */
/* ------------------------------------------------------------------ */

export function requestMatchedEmail(input: {
  requester: Person;
  request: { id: string; title: string };
  experts: { headline: string; reason: string }[];
}): BuiltEmail {
  const n = input.experts.length;
  const blocks: Block[] = [
    heading(n === 1 ? "We've found someone for your request" : `We've found ${n} people for your request`),
    p(
      `Hi ${firstName(input.requester.name)}, we read “${input.request.title}” and have asked ${n === 1 ? "the member" : "the members"} we think can help best. We don't share your name or email until one of them says yes.`,
    ),
    subheading(n === 1 ? "Who we asked" : "Who we asked, and why"),
    ...input.experts.map((e) => quote(e.headline || "A member of the network", e.reason)),
    p(
      "Most people answer within two days. The moment someone accepts, you'll get an email to pick a time. If nobody can, we move on to the next best match without you doing anything.",
    ),
    button("See your request", absoluteUrl(`/requests/${input.request.id}`)),
  ];
  return {
    template: "request-matched",
    category: "transactional",
    subject: `Your request is with ${n === 1 ? "an expert" : `${n} experts`}: ${truncate(input.request.title, 70)}`,
    ...renderEmail({ preheader: "Here's who we asked and why.", blocks }),
  };
}

export function requestSearchingEmail(input: { requester: Person; request: { id: string; title: string }; onBoard: boolean }): BuiltEmail {
  const blocks: Block[] = [
    heading("No strong match yet. We're still looking"),
    p(
      `Hi ${firstName(input.requester.name)}, nobody in the network is a confident fit for “${input.request.title}” right now, and we would rather tell you that than introduce you to the wrong person.`,
    ),
    p(
      input.onBoard
        ? "Your request is listed on the members' board, where anyone who knows the area can offer to help, and we re-run matching every time new experts join."
        : "We re-run matching every time new experts join. If you make the request visible on the members' board, anyone who knows the area can also offer to help.",
    ),
    p("Two things make a match more likely: naming the specific skills you think it needs, and saying exactly where the output breaks."),
    button("Sharpen your request", absoluteUrl(`/requests/${input.request.id}`)),
  ];
  return {
    template: "request-searching",
    category: "transactional",
    subject: `Still looking for the right person: ${truncate(input.request.title, 70)}`,
    ...renderEmail({ preheader: "We'd rather wait than introduce you to the wrong person.", blocks }),
  };
}

export function expertAcceptedEmail(input: {
  requester: Person;
  expert: { name: string; headline: string; email: string };
  request: { id: string; title: string };
  reasons: FitReasons | null;
  note: string;
  volunteered: boolean;
  mode: "slots" | "link";
  slots: Date[];
  durationMinutes: number;
  schedulingUrl?: string;
  scheduleUrl: string;
}): BuiltEmail {
  const expertFirst = firstName(input.expert.name);
  const blocks: Block[] = [
    heading(input.volunteered ? `${expertFirst} offered to help` : `${expertFirst} said yes`),
    p(
      `Hi ${firstName(input.requester.name)}, ${input.expert.name}${input.expert.headline ? ` (${input.expert.headline})` : ""} ${
        input.volunteered ? "saw your request on the board and offered to help" : "has agreed to help"
      } with “${input.request.title}”.`,
    ),
  ];
  if (input.note.trim()) blocks.push(quote(`A note from ${expertFirst}`, input.note));
  if (input.reasons && input.reasons.bullets.length > 0) {
    blocks.push(subheading("Why they're a good fit"), bullets(reasonsForRequester(input.reasons, expertFirst)));
  }
  if (input.mode === "link" && input.schedulingUrl) {
    blocks.push(
      subheading("Next step"),
      p(`${expertFirst} uses a booking page. Pick any time that suits you there.`),
      button(`Book a time with ${expertFirst}`, input.schedulingUrl),
      small(`You can also reply to this email to reach ${expertFirst} directly.`),
    );
  } else {
    blocks.push(
      subheading(`${expertFirst} can do`),
      bullets(input.slots.map((s) => `${formatInTimeZone(s, input.requester.timezone)} (${input.durationMinutes} min)`)),
      button("Pick a time", input.scheduleUrl),
      small("None of these work? You can suggest other times on the same page."),
    );
  }
  return {
    template: input.volunteered ? "volunteer-offer" : "expert-accepted",
    category: "transactional",
    subject: `${expertFirst} can help with “${truncate(input.request.title, 60)}”`,
    replyTo: input.mode === "link" ? input.expert.email : undefined,
    ...renderEmail({ preheader: input.mode === "link" ? "Book a time on their calendar." : "Pick one of the times they offered.", blocks }),
  };
}

export function slotsProposedEmail(input: {
  to: Person;
  fromName: string;
  request: { title: string };
  slots: Date[];
  durationMinutes: number;
  scheduleUrl: string;
}): BuiltEmail {
  const from = firstName(input.fromName);
  const blocks: Block[] = [
    heading(`${from} suggested other times`),
    p(`Hi ${firstName(input.to.name)}, the earlier times didn't work for ${from}. For “${input.request.title}”, they can do:`),
    bullets(input.slots.map((s) => `${formatInTimeZone(s, input.to.timezone)} (${input.durationMinutes} min)`)),
    button("Pick a time", input.scheduleUrl),
    small("If none of these work either, you can suggest new ones on the same page."),
  ];
  return {
    template: "slots-proposed",
    category: "transactional",
    subject: `New times from ${from}: ${truncate(input.request.title, 60)}`,
    ...renderEmail({ preheader: "Pick one, or suggest others.", blocks }),
  };
}

/* ------------------------------------------------------------------ */
/* Calls                                                               */
/* ------------------------------------------------------------------ */

export function callConfirmedEmail(input: {
  to: Person;
  other: { name: string; email: string; headline: string };
  role: "expert" | "requester";
  request: { id: string; title: string };
  startsAt: Date;
  durationMinutes: number;
  meetingUrl: string;
  introUrl: string;
  ics: string;
}): BuiltEmail {
  const other = firstName(input.other.name);
  const when = formatInTimeZone(input.startsAt, input.to.timezone);
  const blocks: Block[] = [
    heading(`You're booked with ${other}`),
    keyValues([
      ["When", `${when} (${input.durationMinutes} min)`],
      ["With", `${input.other.name}${input.other.headline ? `, ${input.other.headline}` : ""}`],
      ["About", input.request.title],
      ["Their email", input.other.email],
    ]),
    button("Join the call", input.meetingUrl),
    p(
      input.role === "requester"
        ? `To get the most from ${other}'s time: have the file or repo open and ready to share, and write down the two or three questions you most need answered.`
        : `${other} has shared their files and context on the request page. A two-minute skim beforehand is plenty.`,
    ),
    button(input.role === "requester" ? "Open your request" : "Review the request", input.introUrl),
    small("The calendar invite is attached. Need to move it? Reply to this email and you'll reach them directly, or cancel from the request page."),
  ];
  return {
    template: "call-confirmed",
    category: "transactional",
    subject: `Confirmed: ${when} with ${other}`,
    replyTo: input.other.email,
    attachments: [{ filename: "invite.ics", contentType: "text/calendar; charset=utf-8; method=PUBLISH", content: Buffer.from(input.ics).toString("base64") }],
    ...renderEmail({ preheader: `${when}. Calendar invite attached.`, blocks }),
  };
}

export function callReminderEmail(input: {
  to: Person;
  otherName: string;
  request: { title: string };
  startsAt: Date;
  meetingUrl: string;
  introUrl: string;
  window: "day" | "hour";
}): BuiltEmail {
  const other = firstName(input.otherName);
  const when = formatInTimeZone(input.startsAt, input.to.timezone);
  const blocks: Block[] = [
    heading(input.window === "hour" ? `Starting soon: your call with ${other}` : `Tomorrow: your call with ${other}`),
    keyValues([
      ["When", when],
      ["About", input.request.title],
    ]),
    button("Join the call", input.meetingUrl),
    small(`Can't make it? Please let ${other} know from the request page so they get the time back.`),
    button("Open the request", input.introUrl),
  ];
  return {
    template: `call-reminder-${input.window}`,
    category: "reminders",
    subject: input.window === "hour" ? `In about an hour: call with ${other}` : `Tomorrow: call with ${other}`,
    ...renderEmail({
      preheader: when,
      blocks,
      footer: prefsFooter(input.to.id, "reminders", "You're getting this because you have a call booked."),
    }),
  };
}

export function introCancelledEmail(input: {
  to: Person;
  byName: string;
  request: { id: string; title: string };
  reason: string;
  toRole: "expert" | "requester";
}): BuiltEmail {
  const by = firstName(input.byName);
  const blocks: Block[] = [
    heading(`${by} had to cancel`),
    p(`Hi ${firstName(input.to.name)}, ${by} has cancelled the conversation about “${input.request.title}”.`),
  ];
  if (input.reason.trim()) blocks.push(quote(`From ${by}`, input.reason));
  blocks.push(
    input.toRole === "requester"
      ? p("Your request is open again and we've started looking for someone else. You don't need to do anything.")
      : p("Nothing more is needed from you. Thank you for offering your time."),
  );
  if (input.toRole === "requester") blocks.push(button("See your request", absoluteUrl(`/requests/${input.request.id}`)));
  return {
    template: "intro-cancelled",
    category: "transactional",
    subject: `Cancelled: ${truncate(input.request.title, 70)}`,
    ...renderEmail({ preheader: `${by} cancelled.`, blocks }),
  };
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

export function feedbackRequestEmail(input: {
  to: Person;
  otherName: string;
  role: "expert" | "requester";
  request: { title: string };
  feedbackUrl: string;
}): BuiltEmail {
  const other = firstName(input.otherName);
  const blocks: Block[] = [
    heading(`How did it go with ${other}?`),
    p(
      input.role === "requester"
        ? `Hi ${firstName(input.to.name)}, did ${other} get you unstuck on “${input.request.title}”? One rating and a sentence is all it takes. It tells ${other} their time mattered, and it's how we learn who to send people to.`
        : `Hi ${firstName(input.to.name)}, thanks for giving your time on “${input.request.title}”. Was it a good use of it? Your answer helps us send you better-prepared, better-matched requests.`,
    ),
    button("Leave quick feedback", input.feedbackUrl),
    small("If the call didn't happen, you can tell us that too."),
  ];
  return {
    template: "feedback-request",
    category: "reminders",
    subject: `How did it go with ${other}?`,
    ...renderEmail({
      preheader: "One rating, one sentence.",
      blocks,
      footer: prefsFooter(input.to.id, "reminders", "You're getting this because you had a conversation through the network."),
    }),
  };
}

export function feedbackReceivedEmail(input: {
  expert: Person;
  requesterFirstName: string;
  request: { title: string };
  rating: number;
  comment: string;
}): BuiltEmail {
  const blocks: Block[] = [
    heading(`${input.requesterFirstName} left you a note`),
    p(`Hi ${firstName(input.expert.name)}, about “${input.request.title}”:`),
    keyValues([["Rating", `${"★".repeat(input.rating)}${"☆".repeat(5 - input.rating)} (${input.rating}/5)`]]),
  ];
  if (input.comment.trim()) blocks.push(quote(`From ${input.requesterFirstName}`, input.comment));
  blocks.push(p("Thank you. This is what the network runs on."));
  return {
    template: "feedback-received",
    category: "transactional",
    subject: `${input.requesterFirstName} rated your help ${input.rating}/5`,
    ...renderEmail({ preheader: input.comment ? truncate(input.comment, 100) : "Thank you for helping.", blocks }),
  };
}

/* ------------------------------------------------------------------ */
/* Digest: "people who could use your expertise"                       */
/* ------------------------------------------------------------------ */

export function digestEmail(input: {
  expert: Person;
  items: { title: string; problem: string; domains: string[]; reason: string; url: string }[];
}): BuiltEmail {
  const n = input.items.length;
  const blocks: Block[] = [
    heading(n === 1 ? "Someone could use your expertise this week" : `${n} people could use your expertise this week`),
    p(
      `Hi ${firstName(input.expert.name)}, these open requests on the members' board line up with what you know. Nobody is waiting on you specifically; take one only if it interests you.`,
    ),
  ];
  for (const item of input.items) {
    blocks.push(
      divider(),
      pHtml(`<strong>${esc(item.title)}</strong>`, item.title),
      small(item.domains.map(domainLabel).join(" · ")),
      quote("Where they're stuck", truncate(item.problem, 420)),
      p(item.reason),
      button("Read it and offer to help", item.url),
    );
  }
  return {
    template: "digest",
    category: "digest",
    subject: n === 1 ? `Someone could use your expertise: ${truncate(input.items[0].title, 60)}` : `${n} people could use your expertise this week`,
    ...renderEmail({
      preheader: truncate(input.items.map((i) => i.title).join(" · "), 140),
      blocks,
      footer: prefsFooter(input.expert.id, "digest", "You're getting this weekly digest because you offered your expertise to the network."),
    }),
  };
}
