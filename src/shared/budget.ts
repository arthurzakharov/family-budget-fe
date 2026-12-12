import type { PlannedPayment, SavingsGoal, UpcomingPayment } from "@arthurzakharov/family-budget-be-client";
import { isSpread, monthAmount, monthlyShare } from "@shared/planned";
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

// Whether the group's own goal of the month is marked as already moved to savings; a month keeping
// an earlier goal is not.
export const goalSaved = (goals: SavingsGoal[], groupId: string, month: string) =>
  goals.some(g => g.groupId === groupId && g.month === month && g.saved);

// All in cents.
export type MonthBudget = {
  // What the group's planned payments bring and take this month, each as the month counts it (see
  // `monthAmount`): spread ones their part, others whole in the months they are due, paid or not.
  // Planned transfers (e.g. to savings) count as expenses: for the budget they are money to hand
  // over this month all the same.
  plannedIncome: number;
  plannedExpenses: number;
  // Expenses of the month no planned payment covers
  otherSpent: number;
  // Planned expenses and transfers of the month not paid yet: those due this month that no
  // transaction has fulfilled, and the parts set aside for spread ones until the month is over
  stillToPay: number;
  goal: number;
  // The goal is already moved to savings
  saved: boolean;
  // What is left to spend freely: planned income less planned expenses, other spending and the
  // goal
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
  // Planned payments not fulfilled yet (any group, any time)
  upcoming: UpcomingPayment[];
  // All planned payments (any group)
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

// One group's month, planned: what its planned payments bring and take, what else was spent, and
// how much may still be spent per day and per week to save the goal. Income that no planned
// payment expects is left out, and so is the actual amount of planned payments: the plan counts.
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
  const planned = { income: 0, expense: 0, transfer: 0 };
  for (const plan of plans) {
    if (plan.groupId !== groupId) continue;
    const cents = convertCents(convert, monthAmount(plan, month), plan.currency);
    if (cents !== null) planned[plan.kind] += cents;
  }

  let otherSpent = 0;
  for (const e of entries) {
    if (e.groupId !== groupId || monthOf(e.date) !== month || e.kind !== "expense") continue;
    if (e.plannedPaymentId !== null) continue; // counted by its plan
    otherSpent += convertCents(convert, e.amountCents, e.currency) ?? 0;
  }

  const thisMonth = monthOf(today);
  const spread = new Set(plans.filter(isSpread).map(p => p.id));
  let stillToPay = 0;
  for (const u of upcoming) {
    if (u.groupId !== groupId || monthOf(u.date) !== month || u.kind === "income") continue;
    if (spread.has(u.plannedPaymentId)) continue; // its part counts below
    stillToPay += convertCents(convert, u.amountCents, u.currency) ?? 0;
  }
  // A spread payment's part is set aside, not paid: it waits until the month's last day.
  if (month >= thisMonth) {
    for (const share of monthShares(plans, groupId, month)) {
      stillToPay += convertCents(convert, share.cents, share.plan.currency) ?? 0;
    }
  }

  const goal = goalFor(goals, groupId, month);
  const free = planned.income - planned.expense - planned.transfer - otherSpent - goal;
  const daysLeft =
    month < thisMonth ? 0 : month > thisMonth ? daysInMonth(month) : daysInMonth(month) - Number(today.slice(8)) + 1;
  // Whole cents, rounded down so following the advice never overspends.
  const perDay = daysLeft > 0 ? Math.floor(free / daysLeft) : null;
  const perWeek = perDay === null ? null : Math.floor((free * Math.min(7, daysLeft)) / daysLeft);

  return {
    plannedIncome: planned.income,
    plannedExpenses: planned.expense + planned.transfer,
    otherSpent,
    stillToPay,
    goal,
    saved: goalSaved(goals, groupId, month),
    free,
    daysLeft,
    perDay,
    perWeek,
  };
}
