import type { PlannedPayment, SavingsGoal, UpcomingPayment } from "@arthurzakharov/family-budget-be-client";
import { isSpread, monthlyShare } from "@shared/planned";
import type { Entry } from "@shared/expenses";
import { convertCents, type Convert } from "@shared/currencies";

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
  // Planned income and expenses of the month that no transaction has fulfilled yet, and the
  // month's parts of those spread over months (see `monthlyShare`)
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
  entries: Entry[];
  // Planned payments not fulfilled yet (any group, any time); only the group's income and
  // expenses in the month count, not transfers between its accounts
  upcoming: UpcomingPayment[];
  // All planned payments: expenses and transfers repeating less often than monthly are spread over
  // the months up to each payment instead, unless kept whole (see `isSpread`, `monthlyShare`)
  plans: PlannedPayment[];
  goals: SavingsGoal[];
  // Into the default currency, which goals are in; money without an exchange rate is left out
  convert: Convert;
};

// The month's parts of the group's spread planned payments (see `monthlyShare`): expenses and
// transfers, in the plans' currencies.
export function monthShares(plans: PlannedPayment[], groupId: string, month: string) {
  return plans.flatMap(plan => {
    if (plan.groupId !== groupId || !isSpread(plan)) return [];
    const share = monthlyShare(plan, month);
    return share ? [{ plan, ...share }] : [];
  });
}

// One group's month: what came in and went out, what planned payments will still bring and take,
// and how much may be spent per day and per week to still save the goal. A spread payment (see
// `isSpread`) is set aside: each month up to it counts its part as planned, whether paid yet
// or not, and the payment itself is not counted again when it comes.
export function monthBudget({
  month,
  today,
  groupId,
  entries,
  upcoming,
  plans,
  goals,
  convert,
}: MonthBudgetParams): MonthBudget {
  const spread = new Set(plans.filter(isSpread).map(p => p.id));
  let income = 0;
  let spent = 0;
  for (const e of entries) {
    const cents = convertCents(convert, e.amountCents, e.currency);
    if (e.groupId !== groupId || monthOf(e.date) !== month || cents === null) continue;
    // Paid from the parts the months before it set aside
    if (e.plannedPaymentId !== null && spread.has(e.plannedPaymentId)) continue;
    if (e.kind === "income") income += cents;
    else spent += cents;
  }

  let plannedIncome = 0;
  let plannedSpending = 0;
  for (const u of upcoming) {
    const cents = convertCents(convert, u.amountCents, u.currency);
    if (u.groupId !== groupId || monthOf(u.date) !== month || cents === null) continue;
    if (spread.has(u.plannedPaymentId)) continue; // its part counts below
    if (u.kind === "income") plannedIncome += cents;
    else if (u.kind === "expense") plannedSpending += cents;
  }
  // Money set aside: a transfer too (to savings, a loan...), though transfers are otherwise
  // neither spent nor planned.
  for (const share of monthShares(plans, groupId, month)) {
    const cents = convertCents(convert, share.cents, share.plan.currency);
    if (cents !== null) plannedSpending += cents;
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
