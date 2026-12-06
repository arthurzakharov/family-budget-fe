import { api, errorCode, request, toCents } from "@client/api";
import { queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useBankLabel, useExpenses } from "@client/context/expenses";
import { useStore } from "@tanstack/react-form";
import { CurrencyField } from "@client/components/expenses/EntryForm";
import { DEFAULT_CURRENCY } from "@shared/currencies";
import { todayText, useAppForm } from "@client/components/form";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { MAX_NOTE_LENGTH } from "@shared/expenses";
import type { BankTransfer, TransferSide } from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.expenses.transfers.$post>[0]["json"];

// A side as one select value: a bank account's id, or "cash", "crypto" or "deposit".
const others: TransferSide[] = ["cash", "crypto", "deposit"];
const toField = (side: TransferSide, accountId: string | null) => (side === "bank" ? (accountId ?? "") : side);
const fromField = (value: string) =>
  others.includes(value as TransferSide)
    ? { side: value as TransferSide, accountId: null }
    : { side: "bank" as const, accountId: value };
// Whether a side is a bank account, which then fixes the currency.
const hasBank = (value: { from: string; to: string }) =>
  fromField(value.from).side === "bank" || fromField(value.to).side === "bank";

type Props = {
  editing: BankTransfer | null;
  // Called after the server has saved the transfer
  onSaved: (saved: BankTransfer) => void;
};

// Records money moved between bank accounts, cash, crypto and the deposit in any direction (a
// withdrawal, money sent to crypto, put into the deposit...), or edits `editing` when given.
export function TransferForm({ editing, onSaved }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, members, banks } = useExpenses();
  const save = useSaveMutation(queries.bankTransfers, (json: Json) =>
    request(
      editing
        ? api.expenses.transfers[":id"].$put({ param: { id: editing.id }, json })
        : api.expenses.transfers.$post({ json }),
    ),
  );

  const form = useAppForm({
    defaultValues: {
      userId: editing?.userId ?? "",
      groupId: defaultGroup(me, editing?.groupId),
      date: editing?.date ?? todayText(),
      // A new transfer starts as a cash withdrawal from the first bank.
      // A new transfer starts as money sent from the first bank to crypto.
      from: editing ? toField(editing.fromSide, editing.fromAccountId) : (banks[0]?.id ?? ""),
      to: editing ? toField(editing.toSide, editing.toAccountId) : "crypto",
      amount: editing ? String(editing.amountCents / 100) : "",
      // Only picked when no side is a bank account; otherwise the account's currency.
      currency: editing?.currency ?? DEFAULT_CURRENCY,
      note: editing?.note ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          date: value.date,
          fromSide: fromField(value.from).side,
          fromAccountId: fromField(value.from).accountId,
          toSide: fromField(value.to).side,
          toAccountId: fromField(value.to).accountId,
          ...(!hasBank(value) && { currency: value.currency }),
          amountCents: toCents(value.amount),
          note: value.note,
          userId: value.userId || undefined,
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });
  const bankLabel = useBankLabel();
  const withBank = useStore(form.store, state => hasBank(state.values));
  const options = [
    ...banks.map(b => ({ id: b.id, label: bankLabel(b) })),
    ...others.map(side => ({ id: side, label: t(`transferSide.${side}`) })),
  ];

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={editing ? t("common.saveChanges") : t("transfers.add")}>
        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} />}</form.AppField>
        <form.AppField name="from">
          {field => (
            <field.SelectField label={t("transfers.from")} isRequired placeholder={t("transfers.select")} options={options} />
          )}
        </form.AppField>
        <form.AppField name="to">
          {field => (
            <field.SelectField label={t("transfers.to")} isRequired placeholder={t("transfers.select")} options={options} />
          )}
        </form.AppField>
        <form.AppField name="date">
          {field => <field.DatePickerField label={t("common.date")} isRequired quickPicks />}
        </form.AppField>
        {!withBank && (
          <form.AppField name="currency">{field => <CurrencyField field={field} keep={editing?.currency} />}</form.AppField>
        )}
        <form.AppField name="amount">
          {field => <field.TextField label={t("transactions.amount")} type="number" required min="0.01" step="0.01" />}
        </form.AppField>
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
