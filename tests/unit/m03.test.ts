import { describe, expect, it } from "vitest";
import {
  addLocalDays,
  applyDstChoice,
  formatLessonCode,
  instantToLocal,
  isValidTimeZone,
  lessonTimeLabel,
  localDaysBetween,
  localToInstants,
  m03ErrorCodes,
  membershipChangeSources,
  recurrenceRuleSchema,
  resolveLocal,
  startOfLocalDay,
  weekdayOf,
} from "@qllh/domain";
import {
  episodeWindow,
  isInEpisode,
  rosterEligibility,
  statusAt,
  type MembershipChangeFact,
} from "@qllh/services";
import { messages } from "@qllh/i18n";
import { ELIGIBILITY_CASES } from "../support/m03-eligibility-cases";

const iso = (value: Date | null) => value?.toISOString() ?? null;

describe("M03 time zone conversion (M03-D02/D03)", () => {
  it("converts a normal local time to exactly one instant", () => {
    expect(
      localToInstants("2026-12-12", "19:00", "Asia/Ho_Chi_Minh").map(iso),
    ).toEqual(["2026-12-12T12:00:00.000Z"]);
  });

  it("returns no instant for a skipped time and two for a repeated time", () => {
    expect(localToInstants("2026-03-08", "02:30", "America/New_York")).toEqual(
      [],
    );
    expect(
      localToInstants("2026-11-01", "01:30", "America/New_York").map(iso),
    ).toEqual(["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z"]);
    expect(resolveLocal("2026-03-29", "01:30", "Europe/London").kind).toBe(
      "GAP",
    );
    expect(resolveLocal("2026-04-05", "02:30", "Australia/Sydney").kind).toBe(
      "OVERLAP",
    );
  });

  it("never guesses: DST times need an explicit choice", () => {
    expect(
      applyDstChoice("2026-03-08", "02:30", "America/New_York"),
    ).toBeNull();
    expect(
      iso(
        applyDstChoice(
          "2026-03-08",
          "02:30",
          "America/New_York",
          "SHIFT_FORWARD",
        ),
      ),
    ).toBe("2026-03-08T07:30:00.000Z");
    expect(
      applyDstChoice("2026-03-08", "02:30", "America/New_York", "SKIP"),
    ).toBeNull();
    expect(
      iso(applyDstChoice("2026-11-01", "01:30", "America/New_York", "LATER")),
    ).toBe("2026-11-01T06:30:00.000Z");
    expect(
      applyDstChoice(
        "2026-11-01",
        "01:30",
        "America/New_York",
        "SHIFT_FORWARD",
      ),
    ).toBeNull();
  });

  it("keeps the local wall time across a DST change (no 7 × 24h)", () => {
    const before = applyDstChoice("2026-03-01", "19:00", "America/New_York")!;
    const after = applyDstChoice(
      addLocalDays("2026-03-01", 14),
      "19:00",
      "America/New_York",
    )!;
    expect(instantToLocal(after, "America/New_York").time).toBe("19:00");
    expect(after.getTime() - before.getTime()).toBe(
      14 * 86_400_000 - 3_600_000,
    );
  });

  it("starts the local day at 00:00 or the first valid minute (Q05)", () => {
    expect(iso(startOfLocalDay("2026-12-12", "Asia/Ho_Chi_Minh"))).toBe(
      "2026-12-11T17:00:00.000Z",
    );
    // Chile nhảy giờ lúc nửa đêm: 00:00 không tồn tại → 01:00 (-03).
    expect(iso(startOfLocalDay("2026-09-06", "America/Santiago"))).toBe(
      "2026-09-06T04:00:00.000Z",
    );
  });

  it("handles calendar helpers and rejects bad input", () => {
    expect(weekdayOf("2026-12-13")).toBe(0);
    expect(addLocalDays("2026-12-31", 7)).toBe("2027-01-07");
    expect(localDaysBetween("2026-12-01", "2026-12-31")).toBe(30);
    expect(() => localToInstants("2026-02-30", "10:00", "UTC")).toThrow();
    expect(() => localToInstants("2026-02-10", "24:00", "UTC")).toThrow();
    expect(isValidTimeZone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("+07:00")).toBe(false);
  });
});

describe("M03 domain rules", () => {
  it("formats lesson codes with at least three digits", () => {
    expect(formatLessonCode(1)).toBe("B001");
    expect(formatLessonCode(1000)).toBe("B1000");
  });

  it("labels lesson time at read time (SCHEDULE-024)", () => {
    const lesson = {
      startsAt: new Date("2026-12-12T12:00:00Z"),
      endsAt: new Date("2026-12-12T13:30:00Z"),
    };
    expect(lessonTimeLabel(lesson, new Date("2026-12-12T11:59:00Z"))).toBe(
      "UPCOMING",
    );
    expect(lessonTimeLabel(lesson, new Date("2026-12-12T12:00:00Z"))).toBe(
      "ONGOING",
    );
    expect(lessonTimeLabel(lesson, new Date("2026-12-12T13:30:00Z"))).toBe(
      "PAST",
    );
  });

  it("requires a finite recurrence with distinct slots (SCHEDULE-005)", () => {
    const base = {
      schemaVersion: 1,
      intervalWeeks: 1,
      slots: [{ weekday: 2, startLocal: "19:00", durationMin: 90 }],
      skipHolidays: true,
      exclusions: [],
      dstChoices: {},
    };
    expect(
      recurrenceRuleSchema.safeParse({ ...base, end: { count: 12 } }).success,
    ).toBe(true);
    expect(recurrenceRuleSchema.safeParse({ ...base, end: {} }).success).toBe(
      false,
    );
    expect(
      recurrenceRuleSchema.safeParse({
        ...base,
        end: { untilDate: "2027-01-31" },
        slots: [base.slots[0], base.slots[0]],
      }).success,
    ).toBe(false);
  });

  it("has a translated message for every M03 error code", () => {
    for (const code of m03ErrorCodes)
      expect(Object.keys(messages.vi)).toContain(`err_${code}`);
  });

  it("keeps M02 membership change sources in the allowlist (F-03)", () => {
    for (const source of [
      "INVITATION_ACCEPTED",
      "TEACHER_ADDED",
      "CLASS_COMPLETION",
      "CLASS_REOPEN",
    ])
      expect(membershipChangeSources).toContain(source);
  });
});

describe("M03 eligibility (mục 8.1, 8.6)", () => {
  it.each(ELIGIBILITY_CASES)("$name", (testCase) => {
    const changes: MembershipChangeFact[] = testCase.changes.map(
      (change, index) => ({
        id: `c${index}`,
        membershipId: "m",
        toStatus: change.toStatus,
        effectiveAt: new Date(change.at),
        recordedAt: new Date(change.recordedAt ?? change.at),
        voidedAt: change.voided ? new Date(change.at) : null,
      }),
    );
    for (const probe of testCase.probes) {
      expect(statusAt(changes, new Date(probe.at)), probe.at).toBe(
        probe.status,
      );
      expect(
        isInEpisode(episodeWindow(changes), new Date(probe.at)),
        `visible ${probe.at}`,
      ).toBe(probe.visible);
    }
  });

  it("classifies roster eligibility at lesson start", () => {
    const changes: MembershipChangeFact[] = [
      {
        id: "a",
        membershipId: "m",
        toStatus: "ACTIVE",
        effectiveAt: new Date("2026-12-01T00:00:00Z"),
        recordedAt: new Date("2026-12-01T00:00:00Z"),
        voidedAt: null,
      },
      {
        id: "b",
        membershipId: "m",
        toStatus: "PAUSED",
        effectiveAt: new Date("2026-12-10T00:00:00Z"),
        recordedAt: new Date("2026-12-10T00:00:00Z"),
        voidedAt: null,
      },
    ];
    expect(
      rosterEligibility(changes, new Date("2026-11-30T12:00:00Z"))
        .ineligibleReason,
    ).toBe("JOINED_AFTER_START");
    expect(
      rosterEligibility(changes, new Date("2026-12-05T12:00:00Z")).eligible,
    ).toBe(true);
    expect(
      rosterEligibility(changes, new Date("2026-12-10T00:00:00Z"))
        .ineligibleReason,
    ).toBe("PAUSED_AT_START");
  });
});
