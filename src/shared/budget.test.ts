import { expect, test } from "bun:test";
import type { PlannedPayment, UpcomingPayment } from "@arthurzakharov/family-budget-be-client";
import type { Entry } from "@shared/expenses";
import { addMonths, goalFor, lastDay, monthBudget, monthShares } from "@shared/budget";
import { converter } from "@shared/currencies";

const entry = (over: Partial<Entry>): Entry => ({
  id: crypto.randomUUID(),
  userId: "u",
  groupId: "g1",
  kind: "expense",
  categoryId: "groceries",
  date: "2026-03-05",
  amountCents: 1000,
  currency: "EUR",
  fromAccountId: "b1",
  fromPurpose: "current",
  toAccountId: null,
  toPurpose: null,
  note: "",
  placeId: null,
  plannedPaymentId: null,
  mandateReference: null,
  // Noon of its day, not an exact time, as for an entry added by hand.
  startedAt: `${over.date ?? "2026-03-05"} 12:00:00`,
  completedAt: `${over.date ?? "2026-03-05"} 12:00:00`,
  hasTime: false,
  pending: false,
  ...over,
});

const upcoming = (over: Partial<UpcomingPayment>): UpcomingPayment => ({
  plannedPaymentId: "p",
  groupId: "g1",
  kind: "expense",
  fromAccountId: "b1",
  fromPurpose: "current",
  toAccountId: null,
  toPurpose: null,
  placeId: null,
  categoryId: "housing",
  amountCents: 90000,
  currency: "EUR",
  note: "",
  date: "2026-03-31",
  ...over,
});

test("months move across years and know their last day", () => {
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2026-01", -1)).toBe("2025-12");
  expect(lastDay("2028-02")).toBe("2028-02-29");
});

test("a month keeps the latest earlier goal until it gets its own", () => {
  const goals = [
    { groupId: "g1", month: "2026-01", amountCents: 100 },
    { groupId: "g2", month: "2026-02", amountCents: 999 },
    { groupId: "g1", month: "2026-03", amountCents: 300 },
  ];
  expect(goalFor(goals, "g1", "2025-12")).toBe(0);
  expect(goalFor(goals, "g1", "2026-02")).toBe(100);
  expect(goalFor(goals, "g1", "2026-05")).toBe(300);
});

test("free money is spread over the days left in the month", () => {
  const budget = monthBudget({
    month: "2026-03",
    today: "2026-03-15",
    groupId: "g1",
    entries: [
      entry({ kind: "income", categoryId: "salary", amountCents: 300000 }),
      entry({ amountCents: 50000 }),
      // Other months and groups do not count.
      entry({ date: "2026-02-28", amountCents: 7777 }),
      entry({ groupId: "g2", amountCents: 7777 }),
      // Nor does money in a currency without an exchange rate.
      entry({ currency: "UAH", amountCents: 7777 }),
    ],
    upcoming: [
      upcoming({}),
      upcoming({ kind: "income", categoryId: "salary", amountCents: 20000, date: "2026-03-20" }),
      // Transfers between the group's accounts are neither.
      upcoming({ kind: "transfer", categoryId: null, toAccountId: "b2", toPurpose: "deposit" }),
      upcoming({ date: "2026-04-30" }),
      upcoming({ currency: "UAH" }),
    ],
    plans: [],
    goals: [{ groupId: "g1", month: "2026-01", amountCents: 50000 }],
    convert: converter("EUR", {}),
  });

  // 3000 + 200 - 500 - 900 - 500 = 1300 € over the 17 days from the 15th to the 31st
  expect(budget).toEqual({
    income: 300000,
    spent: 50000,
    plannedIncome: 20000,
    plannedSpending: 90000,
    goal: 50000,
    free: 130000,
    daysLeft: 17,
    perDay: 7647,
    perWeek: 53529,
  });
});

test("a past month has no days left; a future one has all of them", () => {
  const base = { groupId: "g1", entries: [], upcoming: [], plans: [], goals: [], convert: converter("EUR", {}) };
  expect(monthBudget({ ...base, month: "2026-02", today: "2026-03-15" })).toMatchObject({ daysLeft: 0, perDay: null });
  expect(monthBudget({ ...base, month: "2026-04", today: "2026-03-15" })).toMatchObject({ daysLeft: 30, perDay: 0 });
});

// A half-yearly swimming course, first paid on 15 February 2027: 120 € every half year.
const swimming: PlannedPayment = {
  id: "swim",
  userId: "u",
  groupId: "g1",
  kind: "expense",
  fromAccountId: "b1",
  fromPurpose: "current",
  toAccountId: null,
  toPurpose: null,
  placeId: null,
  categoryId: "kids",
  mandateReference: null,
  amountCents: 12000,
  amountChanges: [],
  currency: "EUR",
  note: "Swimming",
  anchorDate: "2027-02-15",
  startDate: "2027-02-15",
  intervalMonths: 6,
  spreadMonthly: true,
  endDate: null,
  lastDate: null,
  count: 0,
};

test("a payment repeating less often than monthly is spread over the months up to it", () => {
  const share = (month: string) => monthShares([swimming], "g1", month).map(s => [s.date, s.totalCents, s.cents]);
  // September to February save for February's payment, March to August for August's.
  expect(share("2026-08")).toEqual([]);
  expect(share("2026-09")).toEqual([["2027-02-15", 12000, 2000]]);
  expect(share("2027-02")).toEqual([["2027-02-15", 12000, 2000]]);
  expect(share("2027-03")).toEqual([["2027-08-15", 12000, 2000]]);
  // Other groups' do not count; nor does a monthly one (its payment counts in its month).
  expect(monthShares([swimming], "g2", "2027-01")).toEqual([]);
  expect(monthShares([{ ...swimming, intervalMonths: 1 }], "g1", "2027-01")).toEqual([]);
  // Nor one kept whole, nor income: those count in the payment's own month.
  expect(monthShares([{ ...swimming, spreadMonthly: false }], "g1", "2027-01")).toEqual([]);
  expect(monthShares([{ ...swimming, kind: "income" }], "g1", "2027-01")).toEqual([]);
  // A transfer (to savings, say) is set aside too.
  expect(monthShares([{ ...swimming, kind: "transfer", categoryId: null }], "g1", "2027-01")).toHaveLength(1);
});

test("each month counts its part, and the payment itself not again", () => {
  const base = {
    today: "2026-12-10",
    groupId: "g1",
    plans: [swimming],
    goals: [],
    convert: converter("EUR", {}),
  };
  // Months before the payment plan their part...
  expect(monthBudget({ ...base, month: "2026-12", entries: [], upcoming: [] })).toMatchObject({
    plannedSpending: 2000,
  });
  // ...and so does the month of the payment: the payment, paid or still expected, is not counted.
  const paid = entry({ date: "2027-02-15", amountCents: 12000, plannedPaymentId: "swim" });
  const expected = upcoming({ plannedPaymentId: "swim", date: "2027-02-15", amountCents: 12000 });
  expect(monthBudget({ ...base, month: "2027-02", entries: [paid], upcoming: [] })).toMatchObject({
    spent: 0,
    plannedSpending: 2000,
  });
  expect(monthBudget({ ...base, month: "2027-02", entries: [], upcoming: [expected] })).toMatchObject({
    spent: 0,
    plannedSpending: 2000,
  });
  // Kept whole, it counts in its own month only.
  const whole = { ...base, plans: [{ ...swimming, spreadMonthly: false }] };
  expect(monthBudget({ ...whole, month: "2026-12", entries: [], upcoming: [] })).toMatchObject({ plannedSpending: 0 });
  expect(monthBudget({ ...whole, month: "2027-02", entries: [], upcoming: [expected] })).toMatchObject({
    plannedSpending: 12000,
  });
  expect(monthBudget({ ...whole, month: "2027-02", entries: [paid], upcoming: [] })).toMatchObject({ spent: 12000 });
  // A spread transfer plans its part as spending, though transfers are otherwise not counted.
  const saving = { ...swimming, id: "save", kind: "transfer" as const, categoryId: null };
  expect(monthBudget({ ...base, plans: [saving], month: "2026-12", entries: [], upcoming: [] })).toMatchObject({
    plannedSpending: 2000,
  });
  // Income is never spread: a yearly bonus is planned in its month.
  const bonus = { ...swimming, id: "bonus", kind: "income" as const, intervalMonths: 12 as const };
  expect(monthBudget({ ...base, plans: [bonus], month: "2026-12", entries: [], upcoming: [] })).toMatchObject({
    plannedIncome: 0,
  });
});
