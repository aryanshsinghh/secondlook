import { describe, expect, it } from "vitest";
import { formatInTimeZone, isValidTimeZone, overlapHours, tzOffsetMinutes, zonedTimeToUtc } from "@/lib/time";

describe("time zones", () => {
  it("validates IANA names", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });

  it("computes offsets including half-hour zones and DST", () => {
    expect(tzOffsetMinutes("Asia/Kolkata", new Date("2026-01-15T00:00:00Z"))).toBe(330);
    expect(tzOffsetMinutes("America/New_York", new Date("2026-01-15T00:00:00Z"))).toBe(-300);
    expect(tzOffsetMinutes("America/New_York", new Date("2026-07-15T00:00:00Z"))).toBe(-240);
  });

  it("converts wall-clock time in a zone to UTC", () => {
    expect(zonedTimeToUtc("2026-03-14T15:30", "Asia/Kolkata")?.toISOString()).toBe("2026-03-14T10:00:00.000Z");
    expect(zonedTimeToUtc("2026-01-10T09:00", "America/New_York")?.toISOString()).toBe("2026-01-10T14:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-10T09:00", "America/New_York")?.toISOString()).toBe("2026-07-10T13:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-10T09:00", "UTC")?.toISOString()).toBe("2026-07-10T09:00:00.000Z");
    expect(zonedTimeToUtc("not a date", "UTC")).toBeNull();
  });

  it("handles the hour after a DST change", () => {
    // US clocks spring forward on 2026-03-08 at 02:00 local.
    expect(zonedTimeToUtc("2026-03-08T03:30", "America/New_York")?.toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(zonedTimeToUtc("2026-03-07T23:30", "America/New_York")?.toISOString()).toBe("2026-03-08T04:30:00.000Z");
  });

  it("formats in the viewer's zone", () => {
    expect(formatInTimeZone(new Date("2026-03-14T10:00:00Z"), "Asia/Kolkata")).toMatch(/Sat, Mar 14.*3:30 PM/);
  });

  it("estimates daily overlap between two people", () => {
    const at = new Date("2026-01-15T12:00:00Z");
    expect(overlapHours("UTC", "UTC", at)).toBe(13);
    expect(overlapHours("Europe/London", "Europe/Berlin", at)).toBe(12);
    // New York ↔ Kolkata: 10.5h apart, a narrow window.
    const nyIndia = overlapHours("America/New_York", "Asia/Kolkata", at);
    expect(nyIndia).toBeGreaterThan(0);
    expect(nyIndia).toBeLessThan(4);
    expect(overlapHours("Asia/Kolkata", "America/New_York", at)).toBe(nyIndia);
  });
});
