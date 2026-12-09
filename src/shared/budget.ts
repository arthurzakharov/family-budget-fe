import type { Category, SavingsGoal, UpcomingPayment } from "@arthurzakharov/family-budget-be-client";
import type { Entry } from "@shared/expenses";
import { convertCents, type Convert } from "@shared/currencies";
import { kindOf } from "@shared/expenses";

// Months are "YYYY-MM", days "YYYY-MM-DD"; both compare and sort as text.

export const monthOf = (day: string) => day.slice(0, 7);

// The month `delta` months after `month` (before it when negative).
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  // Day 0 of the next month is the last day of this one.
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export const firstDay = (month: string) => `${month}-01`;
export const lastDay = (month: string) => `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;

// The group's savings goal for a month: the month's own, or else the latest earlier one.
// Goals come sorted by month.
export function goalFor(goals: SavingsGoal[], groupId: string, month: string): number {
  let amount = 0;
  for (const goal of goals) {
    if (goal.groupId === groupId && goal.month <= month) amount = goal.amountCents;
  }
  return amount;
}

// All in cents.
export type MonthBudget = {
  // Money that has come in and gone out this month
  income: number;
  spent: number;
  // Planned payments still to come this month
  plannedIncome: number;
  plannedSpending: number;
  goal: number;
  // What is left to spend freely once planned payments and the goal are covered
  free: number;
  // Days the free money has to last: from today to the month's end (all of a future month,
  // none of a past one)
  daysLeft: number;
  // `free` spread over the days left; null when no days are left
  perDay: number | null;
  perWeek: number | null;
};

type MonthBudgetParams = {
  month: string;
  today: string;
  groupId: string;
  categories: Category[];
  entries: Entry[];
  // Planned payments still to come (any group, any time); only the group's in the month count
  upcoming: UpcomingPayment[];
  goals: SavingsGoal[];
  // Into the default currency, which goals are in; money without an exchange rate is left out
  convert: Convert;
};

// One group's month: what came in and went out, what planned payments will still bring and take,
// and how much may be spent per day and per week to still save the goal.
export function monthBudget({
  month,
  today,
  groupId,
  categories,
  entries,
  upcoming,
  goals,
  convert,
}: MonthBudgetParams): MonthBudget {
  const isIncome = (categoryId: string) => kindOf(categories, categoryId) === "income";
  let income = 0;
  let spent = 0;
  for (const e of entries) {
    const cents = convertCents(convert, e.amountCents, e.currency);
    if (e.groupId !== groupId || monthOf(e.date) !== month || cents === null) continue;
    if (e.kind === "income") income += cents;
    else spent += cents;
  }

  let plannedIncome = 0;
  let plannedSpending = 0;
  for (const u of upcoming) {
    const cents = convertCents(convert, u.amountCents, u.currency);
    if (u.groupId !== groupId || monthOf(u.date) !== month || cents === null) continue;
    if (isIncome(u.categoryId)) plannedIncome += cents;
    else plannedSpending += cents;
  }

  const goal = goalFor(goals, groupId, month);
  const free = income + plannedIncome - spent - plannedSpending - goal;
  const thisMonth = monthOf(today);
  const daysLeft =
    month < thisMonth ? 0 : month > thisMonth ? daysInMonth(month) : daysInMonth(month) - Number(today.slice(8)) + 1;
  // Whole cents, rounded down so following the advice never overspends.
  const perDay = daysLeft > 0 ? Math.floor(free / daysLeft) : null;
  const perWeek = perDay === null ? null : Math.floor((free * Math.min(7, daysLeft)) / daysLeft);

  return { income, spent, plannedIncome, plannedSpending, goal, free, daysLeft, perDay, perWeek };
}
