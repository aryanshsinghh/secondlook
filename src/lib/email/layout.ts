import { getConfig } from "@/lib/config";

/**
 * Hand-rolled, table-based email layout with inline styles. No build step, no
 * dependencies, renders the same in Gmail, Outlook and Apple Mail.
 *
 * Every helper returns `{ html, text }` so the plain-text alternative is always
 * in step with the HTML.
 */

export interface Block {
  html: string;
  text: string;
}

const COLORS = {
  page: "#F4F1EA",
  card: "#FFFFFF",
  ink: "#1C1B18",
  muted: "#6B675E",
  line: "#E5E0D5",
  accent: "#1F5F4A",
  accentInk: "#FFFFFF",
  soft: "#F7F5EF",
};

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

export function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Escape and keep the author's line breaks. */
function escMultiline(value: string): string {
  return esc(value.trim()).replace(/\r?\n/g, "<br>");
}

export function p(text: string): Block {
  return {
    html: `<p style="margin:0 0 16px;font:16px/1.6 ${FONT};color:${COLORS.ink};">${escMultiline(text)}</p>`,
    text: `${text.trim()}\n`,
  };
}

/** Paragraph with trusted inline HTML (callers must escape interpolations). */
export function pHtml(html: string, text: string): Block {
  return { html: `<p style="margin:0 0 16px;font:16px/1.6 ${FONT};color:${COLORS.ink};">${html}</p>`, text: `${text}\n` };
}

export function small(text: string): Block {
  return {
    html: `<p style="margin:0 0 12px;font:13px/1.55 ${FONT};color:${COLORS.muted};">${escMultiline(text)}</p>`,
    text: `${text.trim()}\n`,
  };
}

export function heading(text: string): Block {
  return {
    html: `<h1 style="margin:0 0 18px;font:400 26px/1.25 ${SERIF};color:${COLORS.ink};letter-spacing:-0.01em;">${esc(text)}</h1>`,
    text: `${text}\n${"=".repeat(Math.min(text.length, 60))}\n`,
  };
}

export function subheading(text: string): Block {
  return {
    html: `<p style="margin:24px 0 8px;font:600 12px/1.4 ${FONT};color:${COLORS.muted};letter-spacing:0.08em;text-transform:uppercase;">${esc(text)}</p>`,
    text: `\n${text.toUpperCase()}\n`,
  };
}

export function button(label: string, url: string): Block {
  return {
    html: `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 20px;"><tr><td style="border-radius:8px;background:${COLORS.accent};"><a href="${esc(url)}" style="display:inline-block;padding:13px 22px;font:600 15px/1 ${FONT};color:${COLORS.accentInk};text-decoration:none;border-radius:8px;">${esc(label)}</a></td></tr></table>`,
    text: `${label}: ${url}\n`,
  };
}

export function buttons(primary: { label: string; url: string }, secondary?: { label: string; url: string }): Block {
  const second = secondary
    ? `<td style="padding-left:14px;"><a href="${esc(secondary.url)}" style="font:500 14px/1 ${FONT};color:${COLORS.muted};text-decoration:underline;">${esc(secondary.label)}</a></td>`
    : "";
  return {
    html: `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 20px;"><tr><td style="border-radius:8px;background:${COLORS.accent};"><a href="${esc(primary.url)}" style="display:inline-block;padding:13px 22px;font:600 15px/1 ${FONT};color:${COLORS.accentInk};text-decoration:none;border-radius:8px;">${esc(primary.label)}</a></td>${second}</tr></table>`,
    text: `${primary.label}: ${primary.url}\n${secondary ? `${secondary.label}: ${secondary.url}\n` : ""}`,
  };
}

/** A labelled, quoted block for the requester's own words. */
export function quote(label: string, body: string): Block {
  if (!body.trim()) return { html: "", text: "" };
  return {
    html: `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 14px;"><tr><td style="padding:14px 16px;background:${COLORS.soft};border-left:3px solid ${COLORS.line};border-radius:4px;"><p style="margin:0 0 6px;font:600 12px/1.4 ${FONT};color:${COLORS.muted};letter-spacing:0.06em;text-transform:uppercase;">${esc(label)}</p><p style="margin:0;font:15px/1.6 ${FONT};color:${COLORS.ink};">${escMultiline(body)}</p></td></tr></table>`,
    text: `${label}:\n${body
      .trim()
      .split(/\r?\n/)
      .map((l) => `  ${l}`)
      .join("\n")}\n`,
  };
}

export function bullets(items: string[]): Block {
  if (items.length === 0) return { html: "", text: "" };
  return {
    html: `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">${items
      .map(
        (item) =>
          `<tr><td valign="top" style="padding:0 10px 8px 0;font:16px/1.6 ${FONT};color:${COLORS.accent};">&#10003;</td><td style="padding:0 0 8px;font:16px/1.6 ${FONT};color:${COLORS.ink};">${esc(item)}</td></tr>`,
      )
      .join("")}</table>`,
    text: `${items.map((i) => `  - ${i}`).join("\n")}\n`,
  };
}

export function keyValues(rows: [string, string][]): Block {
  const kept = rows.filter(([, v]) => v.trim().length > 0);
  if (kept.length === 0) return { html: "", text: "" };
  return {
    html: `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">${kept
      .map(
        ([k, v]) =>
          `<tr><td valign="top" style="padding:0 16px 6px 0;font:14px/1.5 ${FONT};color:${COLORS.muted};white-space:nowrap;">${esc(k)}</td><td style="padding:0 0 6px;font:14px/1.5 ${FONT};color:${COLORS.ink};">${esc(v)}</td></tr>`,
      )
      .join("")}</table>`,
    text: `${kept.map(([k, v]) => `${k}: ${v}`).join("\n")}\n`,
  };
}

export function divider(): Block {
  return {
    html: `<div style="height:1px;background:${COLORS.line};margin:22px 0;line-height:1px;font-size:1px;">&nbsp;</div>`,
    text: "\n----\n",
  };
}

export function link(label: string, url: string): { html: string; text: string } {
  return {
    html: `<a href="${esc(url)}" style="color:${COLORS.accent};text-decoration:underline;">${esc(label)}</a>`,
    text: `${label} (${url})`,
  };
}

export interface RenderedEmail {
  html: string;
  text: string;
}

export function renderEmail(opts: { preheader: string; blocks: Block[]; footer?: Block[] }): RenderedEmail {
  const { appName, appUrl } = getConfig();
  const body = opts.blocks.map((b) => b.html).join("\n");
  const footer = (opts.footer ?? []).map((b) => b.html).join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${esc(appName)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${COLORS.page};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;">
<tr><td style="padding:0 4px 18px;font:400 20px/1 ${SERIF};color:${COLORS.ink};"><a href="${esc(appUrl)}" style="color:${COLORS.ink};text-decoration:none;">${esc(appName)}</a></td></tr>
<tr><td style="background:${COLORS.card};border:1px solid ${COLORS.line};border-radius:12px;padding:32px 30px 20px;">
${body}
</td></tr>
<tr><td style="padding:18px 6px 0;">
${footer}
<p style="margin:0;font:12px/1.5 ${FONT};color:${COLORS.muted};">${esc(appName)} is a peer-to-peer network: members help each other for free.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [...opts.blocks.map((b) => b.text), "", "--", ...(opts.footer ?? []).map((b) => b.text), `${appName} – ${appUrl}`]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { html, text: `${text}\n` };
}
