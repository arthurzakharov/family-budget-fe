import type { PlannedPayment } from "@arthurzakharov/family-budget-be-client";

// Dates are "YYYY-MM-DD"; they compare as text.

// The planned payment's amount on `date`: its latest change by then, or its own amount before any.
export const amountOn = (plan: Pick<PlannedPayment, "amountCents" | "amountChanges">, date: string) =>
  plan.amountChanges.findLast(c => c.fromDate <= date)?.amountCents ?? plan.amountCents;

// Months since year 0 of a date.
const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

// The planned payment's period `date` falls in: intervals of calendar months from its anchor's month.
export const periodOf = (plan: Pick<PlannedPayment, "anchorDate" | "intervalMonths">, date: string) =>
  Math.floor((monthIndex(date) - monthIndex(plan.anchorDate)) / plan.intervalMonths);

// Whether `date`'s period is one of the planned payment's: from its start's to its end's.
export const covers = (plan: PlannedPayment, date: string) =>
  (plan.startDate === null || periodOf(plan, date) >= periodOf(plan, plan.startDate)) &&
  (plan.endDate === null || periodOf(plan, date) <= periodOf(plan, plan.endDate));

type Sides = Pick<PlannedPayment, "fromAccountId" | "fromPurpose" | "toAccountId" | "toPurpose" | "placeId">;

// Whether a record moves money the way the planned payment does: same sides and place.
export const sameSides = (plan: Sides, record: Sides) =>
  plan.fromAccountId === record.fromAccountId &&
  plan.fromPurpose === record.fromPurpose &&
  plan.toAccountId === record.toAccountId &&
  plan.toPurpose === record.toPurpose &&
  plan.placeId === record.placeId;
