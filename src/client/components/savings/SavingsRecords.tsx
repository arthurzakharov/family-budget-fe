import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@heroui/react";
import { ArrowDown, ArrowUp } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { queries, TRANSACTION_DEPENDENTS, useDeleteMutation } from "@client/queries";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { FormModal } from "@client/components/form";
import { dialogIcon, formKey, TransactionForm, type SideValue } from "@client/components/expenses/TransactionForm";
import { everyday } from "@client/components/expenses/fields";
import { Message, PanelActions, Section, SetupNeeded } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { TransactionTable, type Totals } from "@client/components/deposit/TransactionTable";
import type { SavingsTransaction, Transaction } from "@arthurzakharov/family-budget-be-client";

type SavingsPurpose = "deposit" | "etf" | "crypto";

type Props = {
  purpose: SavingsPurpose;
  transactions: SavingsTransaction[];
  format: (cents: number) => string;
  // What the table says without rows
  emptyText: TranslationKey;
  // The table's accessible label; "Transactions" by default
  title?: TranslationKey;
  // A button on each row to split it (e.g. among ETFs) and its colour, and what opens under a row
  onSplit?: (transaction: SavingsTransaction) => void;
  renderDetails?: (transaction: SavingsTransaction) => ReactNode;
  splitTone?: (transaction: SavingsTransaction) => string | undefined;
  // Totals under the table (the deposit's balance and interest)
  totals?: Totals;
};

// The dialog: whether it is open, the transaction it edits (null: adding), and where added money starts.
// `repeat`: adding a new transaction like this one (see `TransactionForm`'s `repeating`).
type Dialog = {
  open: boolean;
  record: Transaction | null;
  repeat?: Transaction | null;
  initial?: { from: SideValue; to: SideValue };
};

// The list of a savings' transactions (the deposit's, ETFs' or the crypto exchange's) with adding,
// editing and deleting, inside an overview's foldable section (which has the title and the card).
// Each is a transaction to or from an account's purpose, so the transaction form records it: money
// put in starts as a transfer from everyday money, money taken out goes back to it; either side can
// be changed, e.g. to the world everydaySide (interest paid in). Only for admins and contributors.
export function SavingsRecords({
  purpose,
  transactions,
  format,
  emptyText,
  title = "transactions.title",
  onSplit,
  renderDetails,
  splitTone,
  totals,
}: Props) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const me = useCurrentUser();
  const { groups, members, accounts, transactions: all, transactionsError, isLoading } = useExpenses();
  const [dialog, setDialog] = useState<Dialog>({ open: false, record: null });
  const remove = useDeleteMutation(
    queries.transactions,
    id => request(api.transactions[":id"].$delete({ param: { id } })),
    { invalidates: TRANSACTION_DEPENDENTS },
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  // The account money goes to by default: the first one used for these savings.
  const holder = accounts.find(a => a.purposes.includes(purpose));
  const missing = !isLoading && holder === undefined;
  const savings: SideValue = { accountId: holder?.id ?? null, purpose };
  // Everyday money the savings come from and go back to: the holder's own, else the first account with it.
  const current = holder?.purposes.includes("current") ? holder : everyday(accounts)[0];
  const everydaySide: SideValue = { accountId: current?.id ?? null, purpose: current ? "current" : null };

  const describe = (tx: SavingsTransaction) => `${format(tx.amountCents)} · ${tx.date}`;
  const transferOf = (tx: SavingsTransaction) => all.find(tr => tr.id === tx.transferId) ?? null;

  const onEdit = (tx: SavingsTransaction) => {
    const record = transferOf(tx);
    if (record) setDialog({ open: true, record });
  };
  const onSaved = (tr: Transaction) => {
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
          action={{ label: t("setup.toAccounts"), onPress: () => navigate({ to: "/settings", search: { section: "lists", tab: "accounts" } }) }}
        />
      )}
      <PanelActions>
        <Button
          variant="secondary"
          isDisabled={holder === undefined}
          onPress={() => setDialog({ open: true, record: null, initial: { from: savings, to: everydaySide } })}
        >
          <ArrowUp className="size-4" />
          {t("savings.withdraw")}
        </Button>
        <Button
          isDisabled={holder === undefined}
          onPress={() => setDialog({ open: true, record: null, initial: { from: everydaySide, to: savings } })}
        >
          <ArrowDown className="size-4" />
          {t("savings.putIn")}
        </Button>
      </PanelActions>
      <Section>
        <Message error={errorCode(remove.error ?? transactionsError)} />
        <TransactionTable
          transactions={transactions}
          format={format}
          label={title}
          emptyText={emptyText}
          members={members}
          onSplit={onSplit}
          renderDetails={renderDetails}
          splitTone={splitTone}
          totals={totals}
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
        title={t(dialog.record ? "common.edit" : dialog.repeat ? "transactions.repeatTitle" : "transactions.add")}
        icon={dialogIcon(dialog)}
      >
        <TransactionForm
          key={formKey(dialog)}
          editing={dialog.record}
          repeating={dialog.repeat}
          onRepeat={record => setDialog({ open: true, record: null, repeat: record })}
          initial={dialog.initial}
          onSaved={onSaved}
        />
      </FormModal>

      {confirmDialog}
    </>
  );
}
