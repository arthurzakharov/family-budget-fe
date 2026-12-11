import { expect, test } from "bun:test";
import type { PlannedPayment, UpcomingPayment } from "@arthurzakharov/family-budget-be-client";
import type { Entry } from "@shared/expenses";
import { addMonths, goalFor, goalSaved, lastDay, monthBudget, monthShares } from "@shared/budget";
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
  plannedPaymentId: "rent",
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

test("a month keeps the latest earlier goal until it gets its own; only its own is saved", () => {
  const goals = [
    { groupId: "g1", month: "2026-01", amountCents: 100, saved: true },
    { groupId: "g2", month: "2026-02", amountCents: 999, saved: false },
    { groupId: "g1", month: "2026-03", amountCents: 300, saved: false },
  ];
  expect(goalFor(goals, "g1", "2025-12")).toBe(0);
  expect(goalFor(goals, "g1", "2026-02")).toBe(100);
  expect(goalFor(goals, "g1", "2026-05")).toBe(300);
  expect(goalSaved(goals, "g1", "2026-01")).toBe(true);
  expect(goalSaved(goals, "g1", "2026-02")).toBe(false);
  expect(goalSaved(goals, "g1", "2026-03")).toBe(false);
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

const rent: PlannedPayment = {
  ...swimming,
  id: "rent",
  categoryId: "housing",
  amountCents: 90000,
  note: "",
  anchorDate: "2026-01-31",
  startDate: null,
  intervalMonths: 1,
};
const salary: PlannedPayment = {
  ...rent,
  id: "salary",
  kind: "income",
  fromAccountId: null,
  fromPurpose: null,
  toAccountId: "b1",
  toPurpose: "current",
  categoryId: "salary",
  amountCents: 300000,
  anchorDate: "2026-01-25",
};
const toSavings: PlannedPayment = {
  ...rent,
  id: "savings",
  kind: "transfer",
  toAccountId: "b2",
  toPurpose: "deposit",
  categoryId: null,
  amountCents: 20000,
};

test("free money is planned income less planned payments, other spending and the goal", () => {
  const budget = monthBudget({
    month: "2026-03",
    today: "2026-03-15",
    groupId: "g1",
    entries: [
      entry({ amountCents: 50000 }),
      // A planned payment's transaction counts as its plan does, whatever it came to.
      entry({ amountCents: 95000, plannedPaymentId: "rent" }),
      // Income no plan expects is left out.
      entry({ kind: "income", categoryId: "gift", amountCents: 10000 }),
      // Other months and groups do not count.
      entry({ date: "2026-02-28", amountCents: 7777 }),
      entry({ groupId: "g2", amountCents: 7777 }),
      // Nor does money in a currency without an exchange rate.
      entry({ currency: "UAH", amountCents: 7777 }),
    ],
    upcoming: [
      // Rent is paid; the transfer to savings is still due, the salary still to come.
      upcoming({
        plannedPaymentId: "savings",
        kind: "transfer",
        amountCents: 20000,
      }),
      upcoming({
        plannedPaymentId: "salary",
        kind: "income",
        amountCents: 300000,
      }),
      upcoming({ plannedPaymentId: "savings", date: "2026-04-30" }),
      upcoming({ plannedPaymentId: "other", groupId: "g2" }),
    ],
    plans: [
      salary,
      rent,
      toSavings,
      // Half-yearly, kept whole: due in February and August, so not in March.
      {
        ...swimming,
        id: "whole",
        spreadMonthly: false,
        anchorDate: "2026-02-01",
        startDate: null,
      },
      { ...rent, id: "other group", groupId: "g2" },
      { ...rent, id: "hryvnia", currency: "UAH" },
    ],
    goals: [{ groupId: "g1", month: "2026-01", amountCents: 50000, saved: true }],
    convert: converter("EUR", {}),
  });

  // 3000 - 900 - 200 - 500 - 500 = 900 € over the 17 days from the 15th to the 31st
  expect(budget).toEqual({
    plannedIncome: 300000,
    plannedExpenses: 90000,
    plannedTransfers: 20000,
    otherSpent: 50000,
    stillToPay: 20000,
    goal: 50000,
    saved: false,
    free: 90000,
    daysLeft: 17,
    perDay: 5294,
    perWeek: 37058,
  });
});

test("a past month has no days left; a future one has all of them", () => {
  const base = {
    groupId: "g1",
    entries: [],
    upcoming: [],
    plans: [],
    goals: [],
    convert: converter("EUR", {}),
  };
  expect(monthBudget({ ...base, month: "2026-02", today: "2026-03-15" })).toMatchObject({ daysLeft: 0, perDay: null });
  expect(monthBudget({ ...base, month: "2026-04", today: "2026-03-15" })).toMatchObject({ daysLeft: 30, perDay: 0 });
});

test("a spread payment counts its part every month, and its payment not again", () => {
  const base = {
    today: "2026-12-10",
    groupId: "g1",
    upcoming: [],
    goals: [],
    convert: converter("EUR", {}),
  };
  const paid = entry({
    date: "2027-02-15",
    amountCents: 12000,
    plannedPaymentId: "swim",
  });
  // Its part waits as still to pay until the month is over; the payment's phantom is not counted.
  const due = upcoming({ plannedPaymentId: "swim", date: "2027-02-15", amountCents: 12000 });
  expect(monthBudget({ ...base, plans: [swimming], month: "2026-12", entries: [] })).toMatchObject({
    plannedExpenses: 2000,
    stillToPay: 2000,
  });
  expect(monthBudget({ ...base, plans: [swimming], month: "2027-02", entries: [], upcoming: [due] })).toMatchObject({
    stillToPay: 2000,
  });
  expect(monthBudget({ ...base, plans: [swimming], month: "2026-11", entries: [] })).toMatchObject({
    plannedExpenses: 2000,
    stillToPay: 0,
  });
  // Kept whole, it is still to pay in its month until paid.
  const kept = [{ ...swimming, spreadMonthly: false }];
  expect(monthBudget({ ...base, plans: kept, month: "2027-02", entries: [], upcoming: [due] })).toMatchObject({
    stillToPay: 12000,
  });
  expect(
    monthBudget({
      ...base,
      plans: [swimming],
      month: "2027-02",
      entries: [paid],
    }),
  ).toMatchObject({
    plannedExpenses: 2000,
    otherSpent: 0,
  });
  // Kept whole, it counts in its own month only.
  const whole = [{ ...swimming, spreadMonthly: false }];
  expect(monthBudget({ ...base, plans: whole, month: "2026-12", entries: [] })).toMatchObject({ plannedExpenses: 0 });
  expect(monthBudget({ ...base, plans: whole, month: "2027-02", entries: [paid] })).toMatchObject({
    plannedExpenses: 12000,
    otherSpent: 0,
  });
  // A spread transfer sets its part aside as a planned transfer.
  const saving = [{ ...swimming, kind: "transfer" as const, categoryId: null }];
  expect(monthBudget({ ...base, plans: saving, month: "2026-12", entries: [] })).toMatchObject({
    plannedTransfers: 2000,
  });
  // The month's own goal marked as saved.
  const goals = [{ groupId: "g1", month: "2026-12", amountCents: 100000, saved: true }];
  expect(monthBudget({ ...base, plans: [], goals, month: "2026-12", entries: [] })).toMatchObject({
    goal: 100000,
    saved: true,
    free: -100000,
  });
});
