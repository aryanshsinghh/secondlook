import { getConfig } from "@/lib/config";
import type { EmailAttachment } from "@/lib/db/schema";

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers: Record<string, string>;
  attachments: EmailAttachment[];
}

export interface EmailProvider {
  name: string;
  send(email: OutgoingEmail): Promise<{ messageId?: string }>;
}

/** Development default: nothing leaves the machine. Read emails at /dev/emails. */
const consoleProvider: EmailProvider = {
  name: "console",
  async send(email) {
    if (getConfig().env !== "test") {
      const firstLink = email.text.match(/https?:\/\/\S+/)?.[0];
      console.log(`[email] → ${email.to} · ${email.subject}${firstLink ? `\n        ${firstLink}` : ""}`);
    }
    return { messageId: `console-${Date.now()}` };
  },
};

/** https://resend.com/docs/api-reference/emails/send-email */
const resendProvider: EmailProvider = {
  name: "resend",
  async send(email) {
    const { email: cfg } = getConfig();
    if (!cfg.resendApiKey) throw new Error("RESEND_API_KEY is not set");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: cfg.from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        reply_to: email.replyTo ?? cfg.replyTo,
        headers: email.headers,
        attachments: email.attachments.map((a) => ({ filename: a.filename, content: a.content, content_type: a.contentType })),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Resend responded ${response.status}: ${detail.slice(0, 300)}`);
    }
    const body = (await response.json().catch(() => ({}))) as { id?: string };
    return { messageId: body.id };
  },
};

let smtpTransport: import("nodemailer").Transporter | undefined;

const smtpProvider: EmailProvider = {
  name: "smtp",
  async send(email) {
    const { email: cfg } = getConfig();
    if (!cfg.smtp.host) throw new Error("SMTP_HOST is not set");
    if (!smtpTransport) {
      const nodemailer = await import("nodemailer");
      smtpTransport = nodemailer.createTransport({
        host: cfg.smtp.host,
        port: cfg.smtp.port,
        secure: cfg.smtp.secure,
        auth: cfg.smtp.user ? { user: cfg.smtp.user, pass: cfg.smtp.pass } : undefined,
      });
    }
    const info = await smtpTransport.sendMail({
      from: cfg.from,
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      replyTo: email.replyTo ?? cfg.replyTo,
      headers: email.headers,
      attachments: email.attachments.map((a) => ({
        filename: a.filename,
        content: Buffer.from(a.content, "base64"),
        contentType: a.contentType,
      })),
    });
    return { messageId: info.messageId };
  },
};

let override: EmailProvider | undefined;

/** Test helper. */
export function setEmailProviderForTests(provider: EmailProvider | undefined): void {
  override = provider;
}

export function getEmailProvider(): EmailProvider {
  if (override) return override;
  switch (getConfig().email.provider) {
    case "resend":
      return resendProvider;
    case "smtp":
      return smtpProvider;
    default:
      return consoleProvider;
  }
}
