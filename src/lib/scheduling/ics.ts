import { randomToken } from "@/lib/auth/tokens";
import { getConfig } from "@/lib/config";

/**
 * Minimal RFC 5545 calendar file. We publish an event (METHOD:PUBLISH) rather
 * than send a meeting request, so calendar apps offer "Add to calendar" without
 * RSVP mail flying around from an address neither person recognises.
 */

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function utcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/** Lines must be folded at 75 octets. */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

export interface IcsEvent {
  uid: string;
  startsAt: Date;
  durationMinutes: number;
  summary: string;
  description: string;
  url: string;
  now?: Date;
}

export function buildIcs(event: IcsEvent): string {
  const { appName, appUrl } = getConfig();
  const host = new URL(appUrl).hostname;
  const end = new Date(event.startsAt.getTime() + event.durationMinutes * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${escapeText(appName)}//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.uid}@${host}`,
    `DTSTAMP:${utcStamp(event.now ?? new Date())}`,
    `DTSTART:${utcStamp(event.startsAt)}`,
    `DTEND:${utcStamp(end)}`,
    `SUMMARY:${escapeText(event.summary)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    `LOCATION:${escapeText(event.url)}`,
    `URL:${event.url}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** The expert's own room if they have one, otherwise a fresh unguessable Jitsi room. */
export function meetingUrlFor(expertMeetingUrl: string | null | undefined): string {
  if (expertMeetingUrl) return expertMeetingUrl;
  const { meetingBaseUrl, appName } = getConfig();
  const slug = appName.replace(/[^A-Za-z0-9]/g, "") || "Call";
  return `${meetingBaseUrl}/${slug}-${randomToken(9)}`;
}
