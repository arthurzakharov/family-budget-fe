import { useStore } from "@tanstack/react-form";
import { api, errorCode, request, toCents } from "@client/api";
import { queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useCategoryName, useExpenses } from "@client/context/expenses";
import { todayText, useAppForm } from "@client/components/form";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { BankAccountField, CurrencyField, SourceToggle } from "@client/components/expenses/EntryForm";
import { DEFAULT_CURRENCY } from "@shared/currencies";
import { intervals, kindOf, MAX_NOTE_LENGTH } from "@shared/expenses";
import type { CategoryKind, IntervalMonths, MoneySource, PlannedPayment } from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.expenses.planned.$post>[0]["json"];

type Props = {
  editing: PlannedPayment | null;
  // Called after the server has saved the planned payment
  onSaved: (saved: PlannedPayment) => void;
};

// Sets up a payment that repeats (rent, salary, school lunches...), or changes `editing` when
// given. Shown inside a FormModal, which mounts it afresh each time it opens.
export function PlannedPaymentForm({ editing, onSaved }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, members, categories, banks } = useExpenses();
  const categoryName = useCategoryName();
  const save = useSaveMutation(
    queries.plannedPayments,
    (json: Json) =>
      request(
        editing
          ? api.expenses.planned[":id"].$put({ param: { id: editing.id }, json })
          : api.expenses.planned.$post({ json }),
      ),
    // A payment that has come due makes entries; the upcoming ones change with it.
    { invalidates: [queries.expenseEntries.queryKey, queries.notifications.queryKey, ["expenses", "upcoming"]] },
  );

  const form = useAppForm({
    defaultValues: {
      userId: editing?.userId ?? "",
      groupId: defaultGroup(me, editing?.groupId),
      // Picking expense or income first narrows the category list to that list. Not sent.
      kind: (editing ? kindOf(categories, editing.categoryId) : "expense") as CategoryKind,
      categoryId: editing?.categoryId ?? "",
      amount: editing ? String(editing.amountCents / 100) : "",
      fixedAmount: editing?.fixedAmount ?? true,
      source: (editing?.source ?? "bank") as MoneySource,
      bankAccountId: editing?.bankAccountId ?? banks[0]?.id ?? "",
      // Only cash picks its currency; bank money is in its account's.
      currency: editing?.currency ?? DEFAULT_CURRENCY,
      note: editing?.note ?? "",
      startDate: editing?.startDate ?? todayText(),
      intervalMonths: String(editing?.intervalMonths ?? 1),
      endDate: editing?.endDate ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          categoryId: value.categoryId,
          amountCents: toCents(value.amount),
          fixedAmount: value.fixedAmount,
          source: value.source,
          bankAccountId: value.source === "bank" ? value.bankAccountId || null : null,
          ...(value.source === "cash" && { currency: value.currency }),
          note: value.note,
          startDate: value.startDate,
          // The select only offers allowed intervals.
          intervalMonths: Number(value.intervalMonths) as IntervalMonths,
          endDate: value.endDate || null,
          userId: value.userId || undefined,
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });
  const kind = useStore(form.store, state => state.values.kind);
  const source = useStore(form.store, state => state.values.source);
  // A payment keeps its category even after the admin hides it.
  const options = categories.filter(c => c.kind === kind && (!c.hidden || c.id === editing?.categoryId));

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={editing ? t("common.saveChanges") : t("planned.add")}>
        {/* The category picked from the other list no longer fits, so it is dropped. */}
        <form.AppField name="kind" listeners={{ onChange: () => form.setFieldValue("categoryId", "") }}>
          {field => (
            <field.ToggleField
              label={t("transactions.type")}
              options={[
                { id: "income", label: t("type.income"), tone: "success" },
                { id: "expense", label: t("type.expense"), tone: "danger" },
              ]}
            />
          )}
        </form.AppField>
        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} />}</form.AppField>
        <form.AppField name="categoryId">
          {field => (
            <field.SelectField
              label={t("expenses.category")}
              isRequired
              placeholder={t("expenses.selectCategory")}
              options={options.map(c => ({ id: c.id, label: categoryName(t, c.id) }))}
            />
          )}
        </form.AppField>
        <form.AppField name="amount">
          {field => <field.TextField label={t("transactions.amount")} type="number" required min="0.01" step="0.01" />}
        </form.AppField>
        <form.AppField name="fixedAmount">{field => <field.CheckboxField label={t("planned.fixedAmount")} />}</form.AppField>
        <form.AppField name="source">{field => <SourceToggle field={field} />}</form.AppField>
        {source === "bank" ? (
          <form.AppField name="bankAccountId">{field => <BankAccountField field={field} />}</form.AppField>
        ) : (
          <form.AppField name="currency">{field => <CurrencyField field={field} keep={editing?.currency} />}</form.AppField>
        )}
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
