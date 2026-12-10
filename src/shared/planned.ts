import type { PlannedPayment } from "@arthurzakharov/family-budget-be-client";

// Dates are "YYYY-MM-DD"; they compare as text.

// The planned payment's amount on `date`: its latest change by then, or its own amount before any.
export const amountOn = (
  plan: Pick<PlannedPayment, "amountCents" | "amountChanges">,
  date: string,
) =>
  plan.amountChanges.findLast((c) => c.fromDate <= date)?.amountCents ??
  plan.amountCents;

// Months since year 0 of a date.
const monthIndex = (date: string) =>
  Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

// The planned payment's period `date` falls in: intervals of calendar months from its anchor's month.
export const periodOf = (
  plan: Pick<PlannedPayment, "anchorDate" | "intervalMonths">,
  date: string,
) =>
  Math.floor(
    (monthIndex(date) - monthIndex(plan.anchorDate)) / plan.intervalMonths,
  );

// Whether `date`'s period is one of the planned payment's: from its start's to its end's.
export const covers = (plan: PlannedPayment, date: string) =>
  (plan.startDate === null ||
    periodOf(plan, date) >= periodOf(plan, plan.startDate)) &&
  (plan.endDate === null ||
    periodOf(plan, date) <= periodOf(plan, plan.endDate));

type Sides = Pick<
  PlannedPayment,
  "fromAccountId" | "fromPurpose" | "toAccountId" | "toPurpose" | "placeId"
>;

// Whether a record moves money the way the planned payment does: same sides and place.
export const sameSides = (plan: Sides, record: Sides) =>
  plan.fromAccountId === record.fromAccountId &&
  plan.fromPurpose === record.fromPurpose &&
  plan.toAccountId === record.toAccountId &&
  plan.toPurpose === record.toPurpose &&
  plan.placeId === record.placeId;

// The `n`-th date of the planned payment, counting its anchor as 0 (negative before it): on the
// anchor's day of the month, or the month's last day when that month is shorter.
export function occurrence(
  plan: Pick<PlannedPayment, "anchorDate" | "intervalMonths">,
  n: number,
): string {
  const [year, month, day] = plan.anchorDate.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const months = year * 12 + (month - 1) + n * plan.intervalMonths;
  const y = Math.floor(months / 12);
  const m = (months % 12) + 1;
  // Day 0 of the next month is the last day of this one.
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

// Whether the budget spreads the planned payment over the months up to each payment: an expense
// or transfer that repeats less often than monthly (quarterly, half-yearly, yearly...), unless the
// admin chose to count it whole in its own month. Income is never spread.
export const canSpread = (
  plan: Pick<PlannedPayment, "intervalMonths" | "kind">,
) => plan.intervalMonths > 1 && plan.kind !== "income";
export const isSpread = (
  plan: Pick<PlannedPayment, "intervalMonths" | "kind" | "spreadMonthly">,
) => canSpread(plan) && plan.spreadMonthly;

// A spread planned payment's part of a month (`YYYY-MM`): every payment is shared by the months
// up to it, one `intervalMonths`-th each, e.g. a half-yearly one in February by September to
// February. `date` and `totalCents` are of the payment the month saves for; null when that one is
// not expected (before its start, after its end).
export function monthlyShare(
  plan: PlannedPayment,
  month: string,
): { date: string; totalCents: number; cents: number } | null {
  // The first payment in the month or after it: no later than intervalMonths - 1 months on.
  const n = Math.ceil(
    (monthIndex(`${month}-01`) - monthIndex(plan.anchorDate)) /
      plan.intervalMonths,
  );
  const date = occurrence(plan, n);
  if (!covers(plan, date)) return null;
  const totalCents = amountOn(plan, date);
  return {
    date,
    totalCents,
    cents: Math.round(totalCents / plan.intervalMonths),
  };
}

// What the planned payment takes or brings in a month (`YYYY-MM`): a spread one its part (see
// `monthlyShare`); any other its whole amount, but only in a month it is due in, e.g. a
// half-yearly one kept whole in February and August only. 0 in months it is not expected.
export function monthAmount(plan: PlannedPayment, month: string): number {
  if (isSpread(plan)) return monthlyShare(plan, month)?.cents ?? 0;
  const months = monthIndex(`${month}-01`) - monthIndex(plan.anchorDate);
  if (months % plan.intervalMonths !== 0) return 0;
  const date = occurrence(plan, months / plan.intervalMonths);
  return covers(plan, date) ? amountOn(plan, date) : 0;
}
