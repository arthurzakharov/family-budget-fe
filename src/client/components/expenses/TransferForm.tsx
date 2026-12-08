import { api, errorCode, request, toCents } from "@client/api";
import { queries, TRANSFER_DEPENDENTS, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { useAccountOptions } from "@client/components/AccountIcon";
import { useStore } from "@tanstack/react-form";
import { everyday } from "@client/components/expenses/EntryForm";
import { todayText, useAppForm } from "@client/components/form";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { MAX_NOTE_LENGTH } from "@shared/expenses";
import type { Account, AccountPurpose, Transfer } from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.expenses.transfers.$post>[0]["json"];

// A side's select value for "outside the books": money from before the records, or gone out of them.
export const OUTSIDE = "outside";

// What a side is: an account and one of its purposes, or outside the books (both null).
export type SideValue = { accountId: string | null; purpose: AccountPurpose | null };

// The side a pick makes: the picked purpose when the account has it, else the account's first
// (its only one, when the form offered no choice). No purpose outside the books.
function toSide(accounts: Account[], accountId: string, picked: string): SideValue {
  if (accountId === OUTSIDE) return { accountId: null, purpose: null };
  const purposes = accounts.find(a => a.id === accountId)?.purposes ?? [];
  const purpose = purposes.find(p => p === picked) ?? purposes[0] ?? "current";
  return { accountId, purpose };
}

type Props = {
  editing: Transfer | null;
  // Where a new transfer starts (e.g. into the deposit, on the deposit page); left out, from the
  // first everyday account to the next account.
  initial?: { from?: SideValue; to?: SideValue };
  // Called after the server has saved the transfer
  onSaved: (saved: Transfer) => void;
};

// Records money moved between accounts and their purposes (a withdrawal, money put into the
// deposit or ETFs...), or from outside the books into them or out of them; or edits `editing`.
export function TransferForm({ editing, initial, onSaved }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, members, accounts } = useExpenses();
  const save = useSaveMutation(
    queries.transfers,
    (json: Json) =>
      request(
        editing
          ? api.expenses.transfers[":id"].$put({ param: { id: editing.id }, json })
          : api.expenses.transfers.$post({ json }),
      ),
    { invalidates: TRANSFER_DEPENDENTS },
  );

  const firstFrom = everyday(accounts)[0]?.id ?? accounts[0]?.id ?? null;
  const from: SideValue = editing
    ? { accountId: editing.fromAccountId, purpose: editing.fromPurpose }
    : (initial?.from ?? { accountId: firstFrom, purpose: null });
  const to: SideValue = editing
    ? { accountId: editing.toAccountId, purpose: editing.toPurpose }
    : (initial?.to ?? { accountId: accounts.find(a => a.id !== from.accountId)?.id ?? null, purpose: null });

  const form = useAppForm({
    defaultValues: {
      userId: editing?.userId ?? "",
      groupId: defaultGroup(me, editing?.groupId),
      date: editing?.date ?? todayText(),
      from: from.accountId ?? OUTSIDE,
      fromPurpose: from.purpose ?? "",
      to: to.accountId ?? OUTSIDE,
      toPurpose: to.purpose ?? "",
      amount: editing ? String(editing.amountCents / 100) : "",
      note: editing?.note ?? "",
    },
    onSubmit: async ({ value }) => {
      const source = toSide(accounts, value.from, value.fromPurpose);
      const target = toSide(accounts, value.to, value.toPurpose);
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          date: value.date,
          fromAccountId: source.accountId,
          fromPurpose: source.purpose,
          toAccountId: target.accountId,
          toPurpose: target.purpose,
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
  const fromId = useStore(form.store, state => state.values.from);
  const toId = useStore(form.store, state => state.values.to);
  const accountOptions = useAccountOptions();
  // Banks first, then cash, then outside the books.
  const options = [
    ...accountOptions(accounts.filter(a => a.kind === "bank")),
    ...accountOptions(
      accounts.filter(a => a.kind === "cash"),
      `${t("source.cash")}: `,
    ),
    { id: OUTSIDE, label: t("transfers.outside") },
  ];
  // An account with several purposes asks which one; with one, it is that one.
  const purposeOptions = (accountId: string) => {
    const purposes = accounts.find(a => a.id === accountId)?.purposes ?? [];
    return purposes.length > 1 ? purposes.map(p => ({ id: p, label: t(`purpose.${p}`) })) : null;
  };
  const fromPurposes = purposeOptions(fromId);
  const toPurposes = purposeOptions(toId);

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
        {fromPurposes && (
          <form.AppField name="fromPurpose">
            {field => (
              <field.SelectField
                label={t("transfers.fromPurpose")}
                isRequired
                placeholder={t("transfers.selectPurpose")}
                options={fromPurposes}
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="to">
          {field => (
            <field.SelectField label={t("transfers.to")} isRequired placeholder={t("transfers.select")} options={options} />
          )}
        </form.AppField>
        {toPurposes && (
          <form.AppField name="toPurpose">
            {field => (
              <field.SelectField
                label={t("transfers.toPurpose")}
                isRequired
                placeholder={t("transfers.selectPurpose")}
                options={toPurposes}
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="date">
          {field => <field.DatePickerField label={t("common.date")} isRequired quickPicks />}
        </form.AppField>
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
