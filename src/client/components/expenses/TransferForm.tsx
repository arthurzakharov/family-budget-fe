import { api, errorCode, request, toCents } from "@client/api";
import { queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { useAccountOptions } from "@client/components/AccountIcon";
import { useStore } from "@tanstack/react-form";
import { CurrencyField, firstAccount } from "@client/components/expenses/EntryForm";
import { todayText, useAppForm } from "@client/components/form";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { MAX_NOTE_LENGTH } from "@shared/expenses";
import type { Account, Transfer, TransferSide } from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.expenses.transfers.$post>[0]["json"];

// A side as one select value: a bank or cash account's id, or "crypto" or "deposit".
const others: TransferSide[] = ["crypto", "deposit"];
const toField = (side: TransferSide, accountId: string | null) => accountId ?? side;
const fromField = (accounts: Account[], value: string) => {
  if (others.includes(value as TransferSide)) return { side: value as TransferSide, accountId: null };
  // An account that has gone missing reads as a bank account; the server then says so.
  return { side: accounts.find(a => a.id === value)?.kind ?? ("bank" as const), accountId: value };
};
// Whether a side is an account, which then fixes the currency.
const hasAccount = (value: { from: string; to: string }) =>
  !others.includes(value.from as TransferSide) || !others.includes(value.to as TransferSide);

type Props = {
  editing: Transfer | null;
  // Called after the server has saved the transfer
  onSaved: (saved: Transfer) => void;
};

// Records money moved between bank and cash accounts, crypto and the deposit in any direction (a
// withdrawal, money sent to crypto, put into the deposit...), or edits `editing` when given.
export function TransferForm({ editing, onSaved }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, members, accounts, defaultCurrency } = useExpenses();
  const save = useSaveMutation(queries.transfers, (json: Json) =>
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
      // A new transfer starts as money sent from the first bank to crypto.
      from: editing ? toField(editing.fromSide, editing.fromAccountId) : firstAccount(accounts, "bank"),
      to: editing ? toField(editing.toSide, editing.toAccountId) : "crypto",
      amount: editing ? String(editing.amountCents / 100) : "",
      // Only picked when no side is an account; otherwise the account's currency. The form is
      // only offered once there are accounts, so some currency is on.
      currency: editing?.currency ?? defaultCurrency ?? accounts[0]?.currency ?? "EUR",
      note: editing?.note ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          date: value.date,
          fromSide: fromField(accounts, value.from).side,
          fromAccountId: fromField(accounts, value.from).accountId,
          toSide: fromField(accounts, value.to).side,
          toAccountId: fromField(accounts, value.to).accountId,
          ...(!hasAccount(value) && { currency: value.currency }),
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
  // Who the record goes under ("Added by"); its groups are the ones to pick from.
  const ownerId = useStore(form.store, state => state.values.userId);
  const accountOptions = useAccountOptions();
  const withAccount = useStore(form.store, state => hasAccount(state.values));
  // Banks first, then cash, then crypto and the deposit.
  const options = [
    ...accountOptions(accounts.filter(a => a.kind === "bank")),
    ...accountOptions(
      accounts.filter(a => a.kind === "cash"),
      `${t("source.cash")}: `,
    ),
    ...others.map(side => ({ id: side, label: t(`transferSide.${side}`) })),
  ];

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={editing ? t("common.saveChanges") : t("common.add")}>
        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} userId={ownerId} />}</form.AppField>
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
        {!withAccount && (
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
