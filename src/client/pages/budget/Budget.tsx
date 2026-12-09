import { AccountName } from "@client/components/AccountIcon";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Spinner } from "@heroui/react";
import { ChevronLeft, ChevronRight } from "@gravity-ui/icons";
import { api, errorCode, request, toCents } from "@client/api";
import { none, queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useCategoryName, useExpenses } from "@client/context/expenses";
import { todayText } from "@client/components/form";
import { visibleGroups } from "@client/utils/access";
import { formatCents } from "@client/utils/format";
import { useMoney } from "@client/context/currency";
import { notify } from "@client/utils/notify";
import { Field, Message, Money, PageHeader, SelectField, Stat, StatGrid } from "@client/components/ui";
import { TitledSection } from "@client/components/PeriodFilter";
import { addMonths, firstDay, goalFor, lastDay, monthBudget, monthOf } from "@shared/budget";
import { kindOf } from "@shared/expenses";
import { canEdit } from "@shared/roles";
import type { SavingsGoal } from "@arthurzakharov/family-budget-be-client";

const monthLocales = { en: "en-GB", ru: "ru-RU" } as const;

// One group's month at a glance: money in and out so far, planned payments still to come, the
// savings goal, and how much can still be spent per day and per week to reach it.
export function Budget() {
  const { t, language } = useI18n();
  const me = useCurrentUser();
  const today = todayText();
  const { groups, categories, entries, isLoading } = useExpenses();
  const shownGroups = visibleGroups(me, groups);
  const [pickedGroup, setGroup] = useState("");
  const groupId = pickedGroup || shownGroups[0]?.id || "";
  const [month, setMonth] = useState(monthOf(today));
  const upcoming = useQuery(queries.upcomingPayments(firstDay(month), lastDay(month)));
  const goals = useQuery(queries.savingsGoals);
  const { convert, formatBaseCents } = useMoney();

  const budget = monthBudget({
    month,
    today,
    groupId,
    categories,
    entries,
    upcoming: upcoming.data ?? none,
    goals: goals.data ?? none,
    convert,
  });
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString(monthLocales[language], {
    month: "long",
    year: "numeric",
  });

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
              options={shownGroups.map(g => ({ id: g.id, label: g.name }))}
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
          <span className="min-w-36 text-center font-medium capitalize">{monthName}</span>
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

      {isLoading || upcoming.isPending || goals.isPending ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <>
          <Message error={errorCode(upcoming.error ?? goals.error)} />
          <StatGrid>
            <Stat label={t("budget.income")} value={formatBaseCents(budget.income)} tone="success" />
            <Stat label={t("budget.spent")} value={formatBaseCents(budget.spent)} tone="danger" />
            <Stat label={t("budget.goal")} value={formatBaseCents(budget.goal)} />
            <Stat label={t("budget.plannedIncome")} value={formatBaseCents(budget.plannedIncome)} />
            <Stat label={t("budget.plannedSpending")} value={formatBaseCents(budget.plannedSpending)} />
            <Stat
              label={t("budget.free")}
              value={formatBaseCents(budget.free)}
              tone={budget.free < 0 ? "danger" : "accent"}
            />
          </StatGrid>

          <TitledSection title={t("budget.free")}>
            <p className="mb-4 text-sm text-muted">
              {budget.daysLeft > 0 ? t("budget.daysLeft", { days: budget.daysLeft }) : t("budget.monthOver")}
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
              <GoalForm key={`${groupId}-${month}`} groupId={groupId} month={month} goals={goals.data ?? none} />
            )}
          </TitledSection>

          <UpcomingList month={month} groupId={groupId} />
        </>
      )}
    </>
  );
}

// Sets the group's savings goal for the month.
function GoalForm({ groupId, month, goals }: { groupId: string; month: string; goals: SavingsGoal[] }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { formatBaseCents } = useMoney();
  const [amount, setAmount] = useState(String(goalFor(goals, groupId, month) / 100));
  const save = useMutation({
    mutationFn: (amountCents: number) => request(api.budget.goals.$put({ json: { groupId, month, amountCents } })),
    onSuccess: saved =>
      qc.setQueryData<SavingsGoal[]>(queries.savingsGoals.queryKey, cached =>
        [...(cached ?? []).filter(g => !(g.groupId === saved.groupId && g.month === saved.month)), saved].sort((a, b) =>
          a.month.localeCompare(b.month),
        ),
      ),
  });

  const onSave = async () => {
    const amountCents = toCents(amount || "0");
    try {
      await save.mutateAsync(amountCents);
    } catch {
      return; // shown from save.error
    }
    notify.updated(t("budget.goalSaved"), formatBaseCents(amountCents));
  };

  return (
    <div className="flex flex-col gap-2">
      <Message error={errorCode(save.error)} />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={e => {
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
          onChange={e => setAmount(e.target.value)}
          className="w-48"
        />
        <Button type="submit" isPending={save.isPending}>
          {t("budget.saveGoal")}
        </Button>
      </form>
      <p className="text-sm text-muted">{t("budget.goalHint")}</p>
    </div>
  );
}

// The group's planned payments still to come in the month.
function UpcomingList({ month, groupId }: { month: string; groupId: string }) {
  const { t } = useI18n();
  const { categories } = useExpenses();
  const categoryName = useCategoryName();
  const upcoming = useQuery(queries.upcomingPayments(firstDay(month), lastDay(month)));
  const list = (upcoming.data ?? none).filter(u => u.groupId === groupId);

  return (
    <TitledSection title={t("budget.upcoming")}>
      {list.length === 0 ? (
        <p className="text-muted">{t("budget.noUpcoming")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {list.map(u => {
            const income = kindOf(categories, u.categoryId) === "income";
            return (
              <li
                key={`${u.plannedPaymentId}-${u.date}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div>
                  <span className="font-medium">{categoryName(t, u.categoryId)}</span>
                  {u.note && <span className="text-muted"> · {u.note}</span>}
                  <div className="text-sm text-muted">
                    {u.date} · <AccountName accountId={u.accountId} /> ·{" "}
                    {t(u.fixedAmount ? "planned.fixed" : "planned.estimate")}
                  </div>
                </div>
                <Money
                  cents={income ? u.amountCents : -u.amountCents}
                  format={c => formatCents(c, u.currency)}
                  signed
                />
              </li>
            );
          })}
        </ul>
      )}
    </TitledSection>
  );
}
