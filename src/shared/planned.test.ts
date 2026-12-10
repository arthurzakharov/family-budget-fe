import { expect, test } from "bun:test";
import type { PlannedPayment } from "@arthurzakharov/family-budget-be-client";
import { amountOn, covers, periodOf, sameSides } from "@shared/planned";

const plan: PlannedPayment = {
  id: "p",
  userId: "u",
  groupId: "g1",
  kind: "expense",
  fromAccountId: "b1",
  fromPurpose: "current",
  toAccountId: null,
  toPurpose: null,
  placeId: "phone",
  categoryId: "utilities",
  mandateReference: null,
  amountCents: 4000,
  amountChanges: [
    { fromDate: "2026-04-10", amountCents: 5000 },
    { fromDate: "2026-09-01", amountCents: 5500 },
  ],
  currency: "EUR",
  note: "",
  anchorDate: "2026-02-15",
  startDate: null,
  intervalMonths: 3,
  spreadMonthly: true,
  endDate: "2026-08-01",
  lastDate: null,
  count: 0,
};

test("the amount on a day is the latest change by then", () => {
  expect(amountOn(plan, "2026-04-09")).toBe(4000);
  expect(amountOn(plan, "2026-04-10")).toBe(5000);
  expect(amountOn(plan, "2027-01-01")).toBe(5500);
});

test("periods count from the anchor's month; the end's is the last", () => {
  expect(periodOf(plan, "2026-01-31")).toBe(-1);
  expect(periodOf(plan, "2026-04-30")).toBe(0);
  expect(covers(plan, "2025-01-01")).toBe(true);
  expect(covers(plan, "2026-10-31")).toBe(true);
  expect(covers(plan, "2026-11-01")).toBe(false);
  expect(covers({ ...plan, startDate: "2026-05-01" }, "2026-04-30")).toBe(false);
});

test("a record moves its money when its sides and place are the same", () => {
  expect(sameSides(plan, { ...plan })).toBe(true);
  expect(sameSides(plan, { ...plan, placeId: null })).toBe(false);
});
