import {
  describeReminderSchedule,
  leadDaysPhrase,
  reminderBody,
  reminderDateFor,
} from "./reminders";

const schedule = { reminderLeadDays: 3, reminderTime: { hour: 9, minute: 0 } };

/** A fixed "now": 2026-06-10 at the given local time. */
function june10(hour: number, minute = 0) {
  return new Date(2026, 5, 10, hour, minute);
}

describe("reminderDateFor", () => {
  it("fires the lead time before expiry at the reminder time", () => {
    expect(reminderDateFor("2026-06-20", schedule, june10(12))).toEqual(
      new Date(2026, 5, 17, 9, 0),
    );
  });

  it("uses the configured time of day", () => {
    expect(
      reminderDateFor(
        "2026-06-20",
        { ...schedule, reminderTime: { hour: 18, minute: 30 } },
        june10(12),
      ),
    ).toEqual(new Date(2026, 5, 17, 18, 30));
  });

  it("falls back to the next reminder time when the lead time has passed", () => {
    // Expires tomorrow with a 3-day lead: the ideal time is already gone.
    expect(reminderDateFor("2026-06-11", schedule, june10(12))).toEqual(
      new Date(2026, 5, 11, 9, 0),
    );
  });

  it("falls back to later today when today's reminder time is still ahead", () => {
    expect(reminderDateFor("2026-06-11", schedule, june10(7))).toEqual(
      new Date(2026, 5, 10, 9, 0),
    );
  });

  it("fires today when the item expires today and the time is still ahead", () => {
    expect(reminderDateFor("2026-06-10", schedule, june10(8))).toEqual(
      new Date(2026, 5, 10, 9, 0),
    );
  });

  it("returns null when the item expires today and the time has passed", () => {
    expect(reminderDateFor("2026-06-10", schedule, june10(10))).toBeNull();
  });

  it("returns null for an item that has already expired", () => {
    expect(reminderDateFor("2026-06-09", schedule, june10(8))).toBeNull();
  });

  it("fires on the expiry day itself with a lead of 0", () => {
    expect(
      reminderDateFor(
        "2026-06-20",
        { ...schedule, reminderLeadDays: 0 },
        june10(12),
      ),
    ).toEqual(new Date(2026, 5, 20, 9, 0));
  });
});

describe("reminderBody", () => {
  it("says today when firing on the expiry day", () => {
    expect(
      reminderBody("Milk", new Date(2026, 5, 10, 9), "2026-06-10"),
    ).toBe("Milk expires today.");
  });

  it("says tomorrow when firing the day before", () => {
    expect(
      reminderBody("Milk", new Date(2026, 5, 9, 9), "2026-06-10"),
    ).toBe("Milk expires tomorrow.");
  });

  it("counts the days when firing earlier", () => {
    expect(
      reminderBody("Milk", new Date(2026, 5, 7, 9), "2026-06-10"),
    ).toBe("Milk expires in 3 days.");
  });

  it("counts from the fallback time, not the ideal one", () => {
    const fireAt = reminderDateFor("2026-06-11", schedule, june10(12));
    expect(reminderBody("Milk", fireAt!, "2026-06-11")).toBe(
      "Milk expires today.",
    );
  });
});

describe("schedule wording", () => {
  it("phrases each lead time", () => {
    expect(leadDaysPhrase(0)).toBe("on the day");
    expect(leadDaysPhrase(1)).toBe("1 day before");
    expect(leadDaysPhrase(5)).toBe("5 days before");
  });

  it("summarises the schedule", () => {
    expect(describeReminderSchedule(schedule)).toMatch(
      /^You'll get a reminder 3 days before an item expires, at 9:00/,
    );
    expect(
      describeReminderSchedule({ ...schedule, reminderLeadDays: 0 }),
    ).toMatch(/^You'll get a reminder on the day an item expires, at /);
  });
});
