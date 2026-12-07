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

// Income adds, expenses take away. A category that is gone counts as an expense.
export function kindOf(categories: Category[], categoryId: string): CategoryKind {
  return categories.find(c => c.id === categoryId)?.kind ?? "expense";
}

// In cents.
export const signedEntry = (categories: Category[], e: ExpenseEntry) =>
  kindOf(categories, e.categoryId) === "income" ? e.amountCents : -e.amountCents;

// All in cents.
export type Totals = { income: number; expenses: number; net: number };

export type EntrySummary = Totals & {
  // Total amount per category id
  byCategory: Record<string, number>;
  byGroup: Record<string, Totals>;
  // Records left out because their currency has no exchange rate yet
  unconverted: number;
};

// Adds up income and expenses in the default currency (other currencies at `convert`'s rates),
// in total, per category and per group. Amounts are whole cents, so the sums are exact.
// `groupIds` lists groups to report even when they have no records yet.
export function summarizeEntries(
  entries: ExpenseEntry[],
  categories: Category[],
  convert: Convert,
  groupIds: string[] = [],
): EntrySummary {
  const zero = (): Totals => ({ income: 0, expenses: 0, net: 0 });
  const total = zero();
  const byCategory: Record<string, number> = {};
  const byGroup: Record<string, Totals> = Object.fromEntries(groupIds.map(id => [id, zero()]));
  let unconverted = 0;

  const add = (t: Totals, categoryId: string, cents: number) => {
    if (kindOf(categories, categoryId) === "income") t.income += cents;
    else t.expenses += cents;
    t.net = t.income - t.expenses;
  };

  for (const e of entries) {
    const cents = convertCents(convert, e.amountCents, e.currency);
    if (cents === null) {
      unconverted += 1;
      continue;
    }
    add(total, e.categoryId, cents);
    add((byGroup[e.groupId] ??= zero()), e.categoryId, cents);
    byCategory[e.categoryId] = (byCategory[e.categoryId] ?? 0) + cents;
  }

  return { ...total, byCategory, byGroup, unconverted };
}
