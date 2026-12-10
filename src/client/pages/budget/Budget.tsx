import {
  PlannedTitle,
  PlannedSides,
} from "@client/components/expenses/Planned";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip, Spinner } from "@heroui/react";
import { ChevronLeft, ChevronRight } from "@gravity-ui/icons";
import { api, errorCode, request, toCents } from "@client/api";
import { none, queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { todayText } from "@client/components/form";
import { visibleGroups } from "@client/utils/access";
import { formatCents } from "@client/utils/format";
import { useMoney } from "@client/context/currency";
import { notify } from "@client/utils/notify";
import {
  CheckboxField,
  Field,
  Message,
  Money,
  PageHeader,
  SelectField,
  Stat,
  StatGrid,
} from "@client/components/ui";
import { TitledSection } from "@client/components/PeriodFilter";
import {
  addMonths,
  firstDay,
  goalFor,
  goalSaved,
  lastDay,
  monthBudget,
  monthOf,
  monthShares,
} from "@shared/budget";
import { isSpread } from "@shared/planned";
import { canEdit } from "@shared/roles";
import type { SavingsGoal } from "@arthurzakharov/family-budget-be-client";

const monthLocales = { en: "en-GB", ru: "ru-RU" } as const;

// One group's month, planned: what its planned payments bring and take, what else was spent, the
// savings goal, and how much can still be spent per day and per week to reach it.
export function Budget() {
  const { t, language } = useI18n();
  const me = useCurrentUser();
  const today = todayText();
  const { groups, entries, isLoading } = useExpenses();
  const shownGroups = visibleGroups(me, groups);
  const [pickedGroup, setGroup] = useState("");
  const groupId = pickedGroup || shownGroups[0]?.id || "";
  const [month, setMonth] = useState(monthOf(today));
  const upcoming = useQuery(
    queries.upcomingPayments(firstDay(month), lastDay(month)),
  );
  const goals = useQuery(queries.savingsGoals);
  const plans = useQuery(queries.plannedPayments);
  const { convert, formatBaseCents } = useMoney();

  const budget = monthBudget({
    month,
    today,
    groupId,
    entries,
    plans: plans.data ?? none,
    goals: goals.data ?? none,
    convert,
  });
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString(
    monthLocales[language],
    {
      month: "long",
      year: "numeric",
    },
  );

  return (
    <>
      <PageHeader title={t("nav.budget")} />
      {/* The group on the left, the month on the right, on one row. */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          {shownGroups.length > 1 && (
            <SelectField
              label={t("transactions.group")}
              hideLabel
              className="w-48"
              value={groupId}
              onChange={setGroup}
              options={shownGroups.map((g) => ({ id: g.id, label: g.name }))}
            />
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            isIconOnly
            variant="ghost"
            aria-label={t("budget.previousMonth")}
            onPress={() => setMonth(addMonths(month, -1))}
          >
            <ChevronLeft className="size-5" />
          </Button>
          <span className="min-w-36 text-center font-medium capitalize">
            {monthName}
          </span>
          <Button
            isIconOnly
            variant="ghost"
            aria-label={t("budget.nextMonth")}
            onPress={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRight className="size-5" />
          </Button>
        </div>
      </div>

      {isLoading || upcoming.isPending || goals.isPending || plans.isPending ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <>
          <Message
            error={errorCode(upcoming.error ?? goals.error ?? plans.error)}
          />
          <StatGrid>
            <Stat
              label={t("budget.plannedIncome")}
              value={formatBaseCents(budget.plannedIncome)}
              tone="success"
            />
            <Stat
              label={t("budget.plannedExpenses")}
              value={formatBaseCents(budget.plannedExpenses)}
              tone="danger"
            />
            <Stat
              label={t("budget.plannedTransfers")}
              value={formatBaseCents(budget.plannedTransfers)}
            />
            <Stat
              label={t("budget.otherSpent")}
              value={formatBaseCents(budget.otherSpent)}
              tone="danger"
            />
            <Stat
              label={t("budget.goal")}
              value={
                <span className="flex flex-wrap items-center gap-2">
                  {formatBaseCents(budget.goal)}
                  {budget.saved && (
                    <Chip size="sm" color="success" variant="soft">
                      {t("budget.saved")}
                    </Chip>
                  )}
                </span>
              }
            />
            <Stat
              label={t("budget.free")}
              value={formatBaseCents(budget.free)}
              tone={budget.free < 0 ? "danger" : "accent"}
            />
          </StatGrid>
          <p className="-mt-3 mb-6 text-sm text-muted">
            {t("budget.freeHint")}
          </p>

          <TitledSection title={t("budget.free")}>
            <p className="mb-4 text-sm text-muted">
              {budget.daysLeft > 0
                ? t("budget.daysLeft", { days: budget.daysLeft })
                : t("budget.monthOver")}
            </p>
            {budget.free < 0 && <Message error="budget.overGoal" />}
            {budget.perDay !== null && (
              <StatGrid>
                <Stat
                  label={t("budget.perDay")}
                  value={formatBaseCents(budget.perDay)}
                  tone={budget.perDay < 0 ? "danger" : "accent"}
                />
                <Stat
                  label={t("budget.perWeek")}
                  value={formatBaseCents(budget.perWeek!)}
                  tone={budget.perWeek! < 0 ? "danger" : "accent"}
                />
              </StatGrid>
            )}
            {canEdit(me) && groupId && (
              <GoalForm
                key={`${groupId}-${month}`}
                groupId={groupId}
                month={month}
                goals={goals.data ?? none}
              />
            )}
          </TitledSection>

          <UpcomingList month={month} groupId={groupId} />
          <SetAsideList month={month} groupId={groupId} />
        </>
      )}
    </>
  );
}

// Sets the group's savings goal for the month, and marks it as already moved to savings.
function GoalForm({
  groupId,
  month,
  goals,
}: {
  groupId: string;
  month: string;
  goals: SavingsGoal[];
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { formatBaseCents } = useMoney();
  const [amount, setAmount] = useState(
    String(goalFor(goals, groupId, month) / 100),
  );
  const goal = goalFor(goals, groupId, month);
  const saved = goalSaved(goals, groupId, month);
  const save = useMutation({
    mutationFn: (json: { amountCents: number; saved?: boolean }) =>
      request(api.budget.goals.$put({ json: { groupId, month, ...json } })),
    onSuccess: (saved) =>
      qc.setQueryData<SavingsGoal[]>(queries.savingsGoals.queryKey, (cached) =>
        [
          ...(cached ?? []).filter(
            (g) => !(g.groupId === saved.groupId && g.month === saved.month),
          ),
          saved,
        ].sort((a, b) => a.month.localeCompare(b.month)),
      ),
  });

  const onSave = async () => {
    const amountCents = toCents(amount || "0");
    try {
      await save.mutateAsync({ amountCents });
    } catch {
      return; // shown from save.error
    }
    notify.updated(t("budget.goalSaved"), formatBaseCents(amountCents));
  };

  // Marks the month's goal (its own, or the one it keeps from an earlier month) as moved.
  const onMark = async (isSaved: boolean) => {
    try {
      await save.mutateAsync({ amountCents: goal, saved: isSaved });
    } catch {
      return; // shown from save.error
    }
    notify.updated(
      t(isSaved ? "budget.markedSaved" : "budget.markedNotSaved"),
      formatBaseCents(goal),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <Message error={errorCode(save.error)} />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void onSave();
        }}
      >
        <Field
          label={t("budget.goal")}
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-48"
        />
        <Button type="submit" isPending={save.isPending}>
          {t("budget.saveGoal")}
        </Button>
      </form>
      {goal > 0 && (
        <CheckboxField
          label={t("budget.markSaved")}
          isSelected={saved}
          isDisabled={save.isPending}
          onChange={(isSaved) => void onMark(isSaved)}
        />
      )}
      <p className="text-sm text-muted">{t("budget.goalHint")}</p>
    </div>
  );
}

// The group's planned expenses and transfers of the month that no transaction has fulfilled yet;
// those spread over months are in `SetAsideList` instead. Income still to come is not listed.
function UpcomingList({ month, groupId }: { month: string; groupId: string }) {
  const { t } = useI18n();
  const upcoming = useQuery(
    queries.upcomingPayments(firstDay(month), lastDay(month)),
  );
  const plans = useQuery(queries.plannedPayments);
  const spread = new Set(
    (plans.data ?? none).filter(isSpread).map((p) => p.id),
  );
  const list = (upcoming.data ?? none).filter(
    (u) =>
      u.groupId === groupId &&
      u.kind !== "income" &&
      !spread.has(u.plannedPaymentId),
  );

  return (
    <TitledSection title={t("budget.upcoming")}>
      {list.length === 0 ? (
        <p className="text-muted">{t("budget.noUpcoming")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {list.map((u) => (
            <li
              key={`${u.plannedPaymentId}-${u.date}`}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div>
                <PlannedTitle record={u} />
                <div className="text-sm text-muted">
                  {u.date} · <PlannedSides record={u} />
                </div>
              </div>
              <Money
                cents={u.kind === "expense" ? -u.amountCents : u.amountCents}
                format={(c) => formatCents(c, u.currency)}
                signed={u.kind !== "transfer"}
              />
            </li>
          ))}
        </ul>
      )}
    </TitledSection>
  );
}

// The month's parts of the group's payments that repeat less often than monthly (see
// `monthlyShare`): each with its whole amount, how often it comes and when the next one is due.
function SetAsideList({ month, groupId }: { month: string; groupId: string }) {
  const { t } = useI18n();
  const plans = useQuery(queries.plannedPayments);
  const shares = monthShares(plans.data ?? none, groupId, month);
  if (shares.length === 0) return null;

  return (
    <TitledSection title={t("budget.setAside")}>
      <p className="mb-2 text-sm text-muted">{t("budget.setAsideHint")}</p>
      <ul className="flex flex-col divide-y divide-separator">
        {shares.map(({ plan, date, totalCents, cents }) => (
          <li
            key={plan.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <div>
              <PlannedTitle record={plan} />
              <div className="text-sm text-muted">
                {t("budget.setAsideFor", {
                  amount: formatCents(totalCents, plan.currency),
                  interval: t(
                    `planned.interval.${plan.intervalMonths}`,
                  ).toLowerCase(),
                  date,
                })}{" "}
                · <PlannedSides record={plan} />
              </div>
            </div>
            <div className="text-right">
              <Money
                cents={plan.kind === "expense" ? -cents : cents}
                format={(c) => formatCents(c, plan.currency)}
                signed
              />
              <div className="text-xs text-muted">{t("budget.perMonth")}</div>
            </div>
          </li>
        ))}
      </ul>
    </TitledSection>
  );
}
