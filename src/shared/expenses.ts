import { convertCents, type Convert } from "@shared/currencies";
import type {
  AccountPurpose,
  Category,
  CategoryKind,
  IntervalMonths,
  MoneySource,
  Transaction,
} from "@arthurzakharov/family-budget-be-client";

// Income or an expense: a transaction between one of the household's accounts and the world
// outside (a place). Transfers between the household's accounts are neither.
export type Entry = Transaction & { kind: CategoryKind };
export const isEntry = (t: Transaction): t is Entry => t.kind !== "transfer";

// The household's side of income or an expense: the account the money reached or left, and its purpose.
export const entryAccount = (e: Entry): { accountId: string; purpose: AccountPurpose } =>
  e.kind === "income"
    ? { accountId: e.toAccountId ?? "", purpose: e.toPurpose ?? "current" }
    : { accountId: e.fromAccountId ?? "", purpose: e.fromPurpose ?? "current" };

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
export const signedEntry = (e: Entry) => (e.kind === "income" ? e.amountCents : -e.amountCents);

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
  entries: Entry[],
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

// The period that takes in every record.
export const ALL_TIME = "all";

// A period of days from one to another, both in: "YYYY-MM-DD..YYYY-MM-DD".
export const dayRange = (from: string, to: string) => `${from}..${to}`;
export const parseDayRange = (period: string): { from: string; to: string } | null => {
  const [from, to] = period.split("..");
  return from && to ? { from, to } : null;
};

// The records of one month ("YYYY-MM"), one day ("YYYY-MM-DD"), a range of days (see dayRange) or
// of all time (ALL_TIME), newest first: by day, then by when they were completed, then the last
// added first.
export function periodRecords(entries: Entry[], period: string): Entry[] {
  const moment = (e: Entry) => e.completedAt;
  const range = parseDayRange(period);
  const inPeriod = (date: string) =>
    period === ALL_TIME ||
    (range ? range.from <= date && date <= range.to : date === period || date.startsWith(`${period}-`));
  return entries
    .filter(e => inPeriod(e.date))
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date) || moment(b).localeCompare(moment(a)));
}
