import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { ArrowDown, ArrowUp, Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, TRANSFER_DEPENDENTS, useDeleteMutation } from "@client/queries";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { FormModal } from "@client/components/form";
import { TransferForm, type SideValue } from "@client/components/expenses/TransferForm";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { Message, Section, SetupNeeded } from "@client/components/ui";
import { ListTitle } from "@client/components/PeriodFilter";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import type { SavingsTransaction, Transfer } from "@arthurzakharov/family-budget-be-client";

type SavingsPurpose = "deposit" | "etf" | "crypto";

type Props = {
  purpose: SavingsPurpose;
  transactions: SavingsTransaction[];
  format: (cents: number) => string;
  // What the table says without rows
  emptyText: TranslationKey;
  // The list's title; "Transactions" by default
  title?: TranslationKey;
  // A button on each row to split it (e.g. among ETFs) and its colour, and what opens under a row
  onSplit?: (transaction: SavingsTransaction) => void;
  renderDetails?: (transaction: SavingsTransaction) => ReactNode;
  splitTone?: (transaction: SavingsTransaction) => string | undefined;
};

// The dialog: whether it is open, the transfer it edits (null: adding), and where added money starts.
type Dialog = { open: boolean; record: Transfer | null; initial?: { from: SideValue; to: SideValue } };

// The list of a savings' transactions (the deposit's or ETFs') with adding, editing and deleting.
// Each is a transfer to or from an account's purpose, so the transfer form records it: money put in
// starts from outside the books (e.g. before the bank statements start), money taken out goes
// out of them; either side can be changed to an account. Only for admins and contributors.
export function SavingsRecords({
  purpose,
  transactions,
  format,
  emptyText,
  title = "transactions.title",
  onSplit,
  renderDetails,
  splitTone,
}: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const me = useCurrentUser();
  const { groups, members, accounts, isLoading } = useExpenses();
  const transfers = useQuery(queries.transfers);
  const [dialog, setDialog] = useState<Dialog>({ open: false, record: null });
  const remove = useDeleteMutation(
    queries.transfers,
    id => request(api.expenses.transfers[":id"].$delete({ param: { id } })),
    { invalidates: TRANSFER_DEPENDENTS },
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  // The account money goes to by default: the first one used for these savings.
  const holder = accounts.find(a => a.purposes.includes(purpose));
  const missing = !isLoading && holder === undefined;
  const savings: SideValue = { accountId: holder?.id ?? null, purpose };
  const outside: SideValue = { accountId: null, purpose: null };

  const describe = (tx: SavingsTransaction) => `${format(tx.amountCents)} · ${tx.date}`;
  const transferOf = (tx: SavingsTransaction) => (transfers.data ?? none).find(tr => tr.id === tx.transferId) ?? null;

  const onEdit = (tx: SavingsTransaction) => {
    const record = transferOf(tx);
    if (record) setDialog({ open: true, record });
  };
  const onSaved = (tr: Transfer) => {
    const text = `${format(tr.amountCents)} · ${tr.date}`;
    if (dialog.record) notify.updated(t("transactions.updated"), text);
    else notify.created(t("transactions.added"), text);
    setDialog(d => ({ ...d, open: false }));
  };
  const onDelete = async (tx: SavingsTransaction) => {
    const message = tx.type === "withdrawal" ? "transactions.confirmDeleteWithdrawal" : "transactions.confirmDeleteDeposit";
    if (!(await confirmDelete(t(message, { amount: format(tx.amountCents), date: tx.date })))) return;
    try {
      await deleting.track(tx.id, () => remove.mutateAsync(tx.transferId));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("transactions.deleted"), describe(tx));
  };

  return (
    <>
      {missing && (
        <SetupNeeded
          isAdmin={me.role === "admin"}
          text={t(`savings.needAccount.${purpose}`)}
          action={{ label: t("setup.toAccounts"), onPress: () => navigate({ to: "/settings", search: { section: "moneyFlow", tab: "accounts" } }) }}
        />
      )}
      <ListTitle
        title={t(title)}
        actions={
          <>
            <Button
              variant="secondary"
              isDisabled={holder === undefined}
              onPress={() => setDialog({ open: true, record: null, initial: { from: savings, to: outside } })}
            >
              <ArrowUp className="size-4" />
              {t("savings.withdraw")}
            </Button>
            <Button
              isDisabled={holder === undefined}
              onPress={() => setDialog({ open: true, record: null, initial: { from: outside, to: savings } })}
            >
              <ArrowDown className="size-4" />
              {t("savings.putIn")}
            </Button>
          </>
        }
      />
      <Section>
        <Message error={errorCode(remove.error ?? transfers.error)} />
        <TransactionTable
          transactions={transactions}
          format={format}
          label={title}
          emptyText={emptyText}
          members={members}
          onSplit={onSplit}
          renderDetails={renderDetails}
          splitTone={splitTone}
          onEdit={onEdit}
          onDelete={onDelete}
          isDeleting={deleting.isPending}
          editingId={
            dialog.open && dialog.record ? transactions.find(tx => tx.transferId === dialog.record?.id)?.id : undefined
          }
        />
      </Section>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={open => setDialog(d => ({ ...d, open }))}
        title={dialog.record ? t("common.edit") : t("transactions.add")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
      >
        <TransferForm editing={dialog.record} initial={dialog.initial} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}
