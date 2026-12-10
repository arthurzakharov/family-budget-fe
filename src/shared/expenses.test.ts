import { expect, test } from "bun:test";
import type { Category } from "@arthurzakharov/family-budget-be-client";
import type { Entry } from "@shared/expenses";
import { converter } from "@shared/currencies";
import { ALL_TIME, dayRange, kindOf, periodRecords, summarizeEntries } from "@shared/expenses";

const categories: Category[] = [
  { id: "groceries", kind: "expense", names: null, hidden: false, count: 0, plannedCount: 0 },
  { id: "salary", kind: "income", names: null, hidden: false, count: 0, plannedCount: 0 },
  { id: "c1", kind: "income", names: { en: "Pocket money", ru: null }, hidden: true, count: 0, plannedCount: 0 },
];

const entry = (over: Partial<Entry>): Entry => ({
  id: crypto.randomUUID(),
  userId: "u",
  groupId: "g1",
  kind: "expense",
  categoryId: "groceries",
  date: "2026-01-01",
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
  startedAt: `${over.date ?? "2026-01-01"} 12:00:00`,
  completedAt: `${over.date ?? "2026-01-01"} 12:00:00`,
  hasTime: false,
  pending: false,
  ...over,
});

test("summary splits income and expenses per category and group, in cents", () => {
  const s = summarizeEntries(
    [
      entry({ amountCents: 3010 }),
      entry({ amountCents: 20 }),
      entry({ kind: "income", categoryId: "salary", amountCents: 100000, groupId: "g2" }),
      entry({ kind: "income", categoryId: "c1", amountCents: 500 }),
      // Other currencies count at the exchange rate: 4400 ₴ are 100 €.
      entry({ amountCents: 440000, currency: "UAH" }),
      // Without a rate, a record is left out.
      entry({ amountCents: 99999, currency: "USD" }),
      // Imported records without a category yet sum up apart.
      entry({ categoryId: null, amountCents: 70 }),
    ],
    converter("EUR", { EUR: 100_000, UAH: 4_400_000 }),
    ["g1", "g2", "g3"],
  );
  expect(s).toMatchObject({ income: 100500, expenses: 13100, net: 87400, unconverted: 1 });
  expect(s.byCategory).toEqual({ expense: { groceries: 13030, "": 70 }, income: { salary: 100000, c1: 500 } });
  expect(s.byGroup.g1).toEqual({ income: 500, expenses: 13100, net: -12600 });
  expect(s.byGroup.g3).toEqual({ income: 0, expenses: 0, net: 0 });
});

test("a category that is gone counts as an expense", () => {
  expect(kindOf(categories, "salary")).toBe("income");
  expect(kindOf(categories, "deleted")).toBe("expense");
});

test("a month's records come newest first", () => {
  const entries = [
    entry({ id: "a", date: "2026-11-02" }),
    entry({ id: "b", date: "2026-11-02" }),
    entry({ id: "c", date: "2026-11-05", completedAt: "2026-11-05 08:00:00" }),
    entry({ id: "d", date: "2026-11-05", completedAt: "2026-11-05 09:00:00" }),
    entry({ id: "other", date: "2026-10-31" }),
    entry({ id: "year before", date: "2025-11-01" }),
  ];
  expect(periodRecords(entries, "2026-11").map(e => e.id)).toEqual(["d", "c", "b", "a"]);
  expect(periodRecords(entries, "2026-11-02").map(e => e.id)).toEqual(["b", "a"]);
  expect(periodRecords(entries, dayRange("2026-10-31", "2026-11-02")).map(e => e.id)).toEqual(["b", "a", "other"]);
  expect(periodRecords(entries, ALL_TIME).map(e => e.id)).toEqual(["d", "c", "b", "a", "other", "year before"]);
});
