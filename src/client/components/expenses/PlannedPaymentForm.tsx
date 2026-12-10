import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import { Button } from "@heroui/react";
import { Plus, TrashBin } from "@gravity-ui/icons";
import { api, errorCode, request, toCents } from "@client/api";
import { queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useExpenses } from "@client/context/expenses";
import { todayText, useAppForm } from "@client/components/form";
import { Field, IconAction } from "@client/components/ui";
import { PlannedSides, PlannedTitle } from "@client/components/expenses/Planned";
import { intervals, MAX_NOTE_LENGTH } from "@shared/expenses";
import { canSpread } from "@shared/planned";
import type { IntervalMonths, PlannedPayment } from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<(typeof api.expenses.planned)[":id"]["$put"]>[0]["json"];

type Props = {
  editing: PlannedPayment;
  // Called after the server has saved the planned payment
  onSaved: (saved: PlannedPayment) => void;
};

// Changes a planned payment: its group, amount and how it changed over time, schedule and note.
// What it is and where its money goes come from the transaction marked planned, so they are only
// shown. Without a start it is expected since the first transaction; without an end, for ever.
// Shown inside a FormModal, which mounts it afresh each time it opens.
export function PlannedPaymentForm({ editing, onSaved }: Props) {
  const { t } = useI18n();
  const { groups } = useExpenses();
  // Later amounts, each from a day on; amounts as typed.
  const [changes, setChanges] = useState(() =>
    editing.amountChanges.map(c => ({ fromDate: c.fromDate, amount: String(c.amountCents / 100) })),
  );
  const setChange = (index: number, change: Partial<(typeof changes)[number]>) =>
    setChanges(list => list.map((c, i) => (i === index ? { ...c, ...change } : c)));
  const save = useSaveMutation(
    queries.plannedPayments,
    (json: Json) => request(api.expenses.planned[":id"].$put({ param: { id: editing.id }, json })),
    // What is still to come, and which transactions it links, change with it.
    { invalidates: [["expenses", "upcoming"], queries.transactions.queryKey] },
  );

  const form = useAppForm({
    defaultValues: {
      groupId: editing.groupId,
      amount: String(editing.amountCents / 100),
      note: editing.note,
      startDate: editing.startDate ?? "",
      intervalMonths: String(editing.intervalMonths),
      spreadMonthly: editing.spreadMonthly,
      endDate: editing.endDate ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          amountCents: toCents(value.amount),
          amountChanges: changes
            .map(c => ({ fromDate: c.fromDate, amountCents: toCents(c.amount) }))
            .sort((a, b) => a.fromDate.localeCompare(b.fromDate)),
          note: value.note,
          startDate: value.startDate || null,
          // The select only offers allowed intervals.
          intervalMonths: Number(value.intervalMonths) as IntervalMonths,
          spreadMonthly: value.spreadMonthly,
          endDate: value.endDate || null,
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });

  const interval = useStore(form.store, state => state.values.intervalMonths);
  const spreadMonthly = useStore(form.store, state => state.values.spreadMonthly);

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={t("common.saveChanges")}>
        <div className="flex flex-col gap-1 text-sm sm:col-span-2 lg:col-span-3">
          <PlannedTitle record={{ ...editing, note: "" }} />
          <span className="text-muted">
            {t(`type.${editing.kind}`)} · <PlannedSides record={editing} />
          </span>
        </div>
        {/* Any of the workspace's groups: planned payments are the admin's, whoever's transaction
            made them (and one the admin added belongs to no user's groups). */}
        {groups.length > 1 && (
          <form.AppField name="groupId">
            {field => (
              <field.SelectField
                label={t("transactions.group")}
                isRequired
                placeholder={t("transactions.selectGroup")}
                options={groups.map(g => ({ id: g.id, label: g.name }))}
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="amount">
          {field => (
            <field.TextField
              label={changes.length > 0 ? t("planned.firstAmount") : t("transactions.amount")}
              type="number"
              required
              min="0.01"
              step="0.01"
            />
          )}
        </form.AppField>
        <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-3">
          {changes.map((change, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <Field
                label={t("planned.changeFrom")}
                type="date"
                required
                value={change.fromDate}
                onChange={e => setChange(i, { fromDate: e.target.value })}
                className="w-44"
              />
              <Field
                label={t("planned.newAmount")}
                type="number"
                required
                min="0.01"
                step="0.01"
                value={change.amount}
                onChange={e => setChange(i, { amount: e.target.value })}
                className="w-36"
              />
              <IconAction
                label={t("common.delete")}
                icon={<TrashBin className="size-4" />}
                danger
                onPress={() => setChanges(list => list.filter((_, j) => j !== i))}
              />
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => setChanges(list => [...list, { fromDate: todayText(), amount: "" }])}
            >
              <Plus className="size-4" />
              {t("planned.addChange")}
            </Button>
          </div>
        </div>
        <form.AppField name="intervalMonths">
          {field => (
            <field.SelectField
              label={t("planned.repeats")}
              isRequired
              options={intervals.map(months => ({ id: String(months), label: t(`planned.interval.${months}`) }))}
            />
          )}
        </form.AppField>
        {canSpread({ kind: editing.kind, intervalMonths: Number(interval) as IntervalMonths }) && (
          <form.AppField name="spreadMonthly">
            {field => (
              <field.SwitchField
                label={t("planned.spreadMonthly")}
                description={t(spreadMonthly ? "planned.spreadMonthlyOn" : "planned.spreadMonthlyOff", {
                  months: interval,
                })}
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="startDate">
          {field => <field.DatePickerField label={t("planned.startDate")} />}
        </form.AppField>
        <form.AppField name="endDate">{field => <field.DatePickerField label={t("planned.endDate")} />}</form.AppField>
        <form.AppField name="note">
          {field => (
            <field.TextField
              label={t("expenses.note")}
              type="text"
              maxLength={MAX_NOTE_LENGTH}
              className="sm:col-span-2 lg:col-span-3"
            />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}
