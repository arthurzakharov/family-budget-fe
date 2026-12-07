import { convertCents, type Convert } from "@shared/currencies";
import type { Category, CategoryKind, ExpenseEntry, IntervalMonths, MoneySource } from "@arthurzakharov/family-budget-be-client";

// How often a planned payment can repeat, in months.
export const intervals: IntervalMonths[] = [1, 3, 4, 6, 12];

// Where money came from or went to.
export const moneySources: MoneySource[] = ["bank", "cash"];

// Every category is in one of two lists.
export const categoryKinds: CategoryKind[] = ["expense", "income"];

// The backend's limit on a note's length.
export const MAX_NOTE_LENGTH = 200;
// A place's name, as the backend allows.
export const MAX_PLACE_LENGTH = 100;

// The list a category is in. A category that is gone counts as an expense.
export function kindOf(categories: Category[], categoryId: string): CategoryKind {
  return categories.find(c => c.id === categoryId)?.kind ?? "expense";
}

// Income adds, expenses take away. In cents.
export const signedEntry = (e: ExpenseEntry) => (e.kind === "income" ? e.amountCents : -e.amountCents);

// The byCategory key of records without a category (imported ones whose place has none yet).
export const UNCATEGORIZED = "";

// All in cents.
export type Totals = { income: number; expenses: number; net: number };

export type EntrySummary = Totals & {
  // Total amount per kind and category id; UNCATEGORIZED for records without a category
  byCategory: Record<CategoryKind, Record<string, number>>;
  byGroup: Record<string, Totals>;
  // Records left out because their currency has no exchange rate yet
  unconverted: number;
};

// Adds up income and expenses in the default currency (other currencies at `convert`'s rates),
// in total, per category and per group. Amounts are whole cents, so the sums are exact.
// `groupIds` lists groups to report even when they have no records yet.
export function summarizeEntries(
  entries: ExpenseEntry[],
  convert: Convert,
  groupIds: string[] = [],
): EntrySummary {
  const zero = (): Totals => ({ income: 0, expenses: 0, net: 0 });
  const total = zero();
  const byCategory: EntrySummary["byCategory"] = { expense: {}, income: {} };
  const byGroup: Record<string, Totals> = Object.fromEntries(groupIds.map(id => [id, zero()]));
  let unconverted = 0;

  const add = (t: Totals, kind: CategoryKind, cents: number) => {
    if (kind === "income") t.income += cents;
    else t.expenses += cents;
    t.net = t.income - t.expenses;
  };

  for (const e of entries) {
    const cents = convertCents(convert, e.amountCents, e.currency);
    if (cents === null) {
      unconverted += 1;
      continue;
    }
    add(total, e.kind, cents);
    add((byGroup[e.groupId] ??= zero()), e.kind, cents);
    const perCategory = byCategory[e.kind];
    const id = e.categoryId ?? UNCATEGORIZED;
    perCategory[id] = (perCategory[id] ?? 0) + cents;
  }

  return { ...total, byCategory, byGroup, unconverted };
}

// Years to pick records from, newest first: this year (or a later one a record is dated in) down to
// the year of the oldest record. `month` is "YYYY-MM".
export function recordYears(entries: { date: string }[], month: string): number[] {
  const thisYear = Number(month.slice(0, 4));
  const years = entries.map(e => Number(e.date.slice(0, 4)));
  const newest = Math.max(thisYear, ...years);
  const oldest = Math.min(thisYear, ...years);
  return Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
}

// The records of one month ("YYYY-MM"), newest first: by day, then by when the bank completed (or
// started) them, then the last added first.
export function monthRecords(entries: ExpenseEntry[], month: string): ExpenseEntry[] {
  const moment = (e: ExpenseEntry) => e.completedAt ?? e.startedAt ?? "";
  return entries
    .filter(e => e.date.startsWith(`${month}-`))
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date) || moment(b).localeCompare(moment(a)));
}
