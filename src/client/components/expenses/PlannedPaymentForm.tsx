import { api, errorCode, request, toCents } from "@client/api";
import { queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useExpenses } from "@client/context/expenses";
import { useAppForm } from "@client/components/form";
import { GroupSelect } from "@client/components/GroupSelect";
import { PlannedSides, PlannedTitle } from "@client/components/expenses/Planned";
import { intervals, MAX_NOTE_LENGTH } from "@shared/expenses";
import type { IntervalMonths, PlannedPayment } from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<(typeof api.expenses.planned)[":id"]["$put"]>[0]["json"];

type Props = {
  editing: PlannedPayment;
  // Called after the server has saved the planned payment
  onSaved: (saved: PlannedPayment) => void;
};

// Changes a planned payment: its group, amount, schedule and note. What it is and where its money
// goes come from the transaction marked planned, so they are only shown. Shown inside a FormModal,
// which mounts it afresh each time it opens.
export function PlannedPaymentForm({ editing, onSaved }: Props) {
  const { t } = useI18n();
  const { groups } = useExpenses();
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
      startDate: editing.startDate,
      intervalMonths: String(editing.intervalMonths),
      endDate: editing.endDate ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          amountCents: toCents(value.amount),
          note: value.note,
          startDate: value.startDate,
          // The select only offers allowed intervals.
          intervalMonths: Number(value.intervalMonths) as IntervalMonths,
          endDate: value.endDate || null,
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={t("common.saveChanges")}>
        <div className="flex flex-col gap-1 text-sm sm:col-span-2 lg:col-span-3">
          <PlannedTitle record={{ ...editing, note: "" }} />
          <span className="text-muted">
            {t(`type.${editing.kind}`)} · <PlannedSides record={editing} />
          </span>
        </div>
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} userId={editing.userId ?? ""} />}</form.AppField>
        <form.AppField name="amount">
          {field => <field.TextField label={t("transactions.amount")} type="number" required min="0.01" step="0.01" />}
        </form.AppField>
        <form.AppField name="intervalMonths">
          {field => (
            <field.SelectField
              label={t("planned.repeats")}
              isRequired
              options={intervals.map(months => ({ id: String(months), label: t(`planned.interval.${months}`) }))}
            />
          )}
        </form.AppField>
        <form.AppField name="startDate">
          {field => <field.DatePickerField label={t("planned.startDate")} isRequired />}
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
