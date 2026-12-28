/**
 * Time-zone helpers built on `Intl` only (no date library).
 */

export function isValidTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Browsers still report some retired IANA names. Store and show the current ones. */
const RETIRED_ZONE_NAMES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Godthab": "America/Nuuk",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
};

export function canonicalTimeZone(tz: string): string {
  const current = RETIRED_ZONE_NAMES[tz];
  return current && isValidTimeZone(current) ? current : tz;
}

export function safeTimeZone(tz: string | null | undefined): string {
  return tz && isValidTimeZone(tz) ? canonicalTimeZone(tz) : "UTC";
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(tz, f);
  }
  return f;
}

/** Offset of `tz` from UTC at `instant`, in minutes (east is positive). */
export function tzOffsetMinutes(tz: string, instant: Date): number {
  const parts: Record<string, number> = {};
  for (const p of partsFormatter(safeTimeZone(tz)).formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
}

/**
 * Interpret a wall-clock time ("2026-03-14T15:30", as produced by
 * `<input type="datetime-local">`) in `tz` and return the UTC instant.
 * Returns null for malformed input.
 */
export function zonedTimeToUtc(local: string, tz: string): Date | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const wallAsUtc = Date.UTC(y, mo - 1, d, h, mi, 0);
  if (Number.isNaN(wallAsUtc)) return null;
  const zone = safeTimeZone(tz);
  // Two passes handle DST transitions where the first guess lands on the other side.
  let utc = wallAsUtc - tzOffsetMinutes(zone, new Date(wallAsUtc)) * 60000;
  utc = wallAsUtc - tzOffsetMinutes(zone, new Date(utc)) * 60000;
  return new Date(utc);
}

/** "Tue, Mar 14, 3:30 PM GMT+5:30" */
export function formatInTimeZone(instant: Date, tz: string, opts: { withZone?: boolean; dateOnly?: boolean } = {}): string {
  const zone = safeTimeZone(tz);
  const base: Intl.DateTimeFormatOptions = {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
  };
  if (!opts.dateOnly) {
    base.hour = "numeric";
    base.minute = "2-digit";
    if (opts.withZone !== false) base.timeZoneName = "short";
  }
  return new Intl.DateTimeFormat("en-US", base).format(instant);
}

/**
 * Hours per day in which both people are plausibly available for a call
 * (08:00–21:00 local time for each).
 */
export function overlapHours(tzA: string, tzB: string, at: Date = new Date()): number {
  const start = 8 * 60;
  const end = 21 * 60;
  const diff = tzOffsetMinutes(tzB, at) - tzOffsetMinutes(tzA, at); // B is `diff` minutes ahead of A
  let best = 0;
  // B's window expressed in A's local clock, on the previous / same / next day.
  for (const dayShift of [-1440, 0, 1440]) {
    const bStart = start - diff + dayShift;
    const bEnd = end - diff + dayShift;
    best += Math.max(0, Math.min(end, bEnd) - Math.max(start, bStart));
  }
  return Math.round((best / 60) * 10) / 10;
}

export function hoursFromNow(hours: number, from: Date = new Date()): Date {
  return new Date(from.getTime() + hours * 3_600_000);
}

export function daysFromNow(days: number, from: Date = new Date()): Date {
  return hoursFromNow(days * 24, from);
}
