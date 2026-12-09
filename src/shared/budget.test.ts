import { expect, test } from "bun:test";
import type { Category, UpcomingPayment } from "@arthurzakharov/family-budget-be-client";
import type { Entry } from "@shared/expenses";
import { addMonths, goalFor, lastDay, monthBudget } from "@shared/budget";
import { converter } from "@shared/currencies";

const categories: Category[] = [
  { id: "groceries", kind: "expense", name: null, hidden: false },
  { id: "housing", kind: "expense", name: null, hidden: false },
  { id: "salary", kind: "income", name: null, hidden: false },
];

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
  needsConfirmation: false,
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
  categoryId: "housing",
  amountCents: 90000,
  currency: "EUR",
  fixedAmount: true,
  source: "bank",
  accountId: "b1",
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
    categories,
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
      upcoming({ categoryId: "salary", amountCents: 20000, date: "2026-03-20" }),
      upcoming({ date: "2026-04-30" }),
      upcoming({ currency: "UAH" }),
    ],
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
  const base = { groupId: "g1", categories, entries: [], upcoming: [], goals: [], convert: converter("EUR", {}) };
  expect(monthBudget({ ...base, month: "2026-02", today: "2026-03-15" })).toMatchObject({ daysLeft: 0, perDay: null });
  expect(monthBudget({ ...base, month: "2026-04", today: "2026-03-15" })).toMatchObject({ daysLeft: 30, perDay: 0 });
});
