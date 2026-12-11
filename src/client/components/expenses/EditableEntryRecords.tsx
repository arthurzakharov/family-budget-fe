import { useState } from "react";
import { Button } from "@heroui/react";
import { FileArrowUp, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { queries, TRANSACTION_DEPENDENTS, useDeleteMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { useCategoryName } from "@client/context/expenses";
import { closedDialog, FormModal, type RecordDialog } from "@client/components/form";
import { dialogIcon, formKey, TransactionForm } from "@client/components/expenses/TransactionForm";
import { ImportForm } from "@client/components/expenses/ImportForm";
import { EntryRecords, type EntryFilter } from "@client/components/expenses/EntryRecords";
import { formatCents } from "@client/utils/format";
import { Message, PanelActions } from "@client/components/ui";
import { useAccountsNeeded } from "@client/components/expenses/AccountsNeeded";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import type { Entry } from "@shared/expenses";
import type { Transaction } from "@arthurzakharov/family-budget-be-client";

type Props = {
  // The income and expenses shown, and the filters the overview's totals follow too
  entries: Entry[];
  filter: EntryFilter;
};

// Income and expenses with adding, importing, editing and deleting, in the money flow overview.
// Only for admins and contributors, and only within the groups they may see. Adding and editing
// happen in a dialog.
export function EditableEntryRecords({ entries, filter }: Props) {
  const { t } = useI18n();
  const { missing, notice } = useAccountsNeeded();
  const categoryName = useCategoryName();
  const [dialog, setDialog] = useState<RecordDialog<Entry, Transaction>>(closedDialog);
  // Whether the "Import statement" dialog is open
  const [importing, setImporting] = useState(false);
  const remove = useDeleteMutation(
    queries.transactions,
    id => request(api.transactions[":id"].$delete({ param: { id } })),
    { invalidates: TRANSACTION_DEPENDENTS },
  );
  // Rows whose delete request is running; their buttons show a spinner meanwhile.
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const open = (record: Entry | null) => setDialog({ open: true, record });

  // A record's category, amount and date, naming it in toasts
  const describe = (entry: Transaction) =>
    `${categoryName(t, entry.categoryId)} · ${formatCents(entry.amountCents, entry.currency)} · ${entry.date}`;

  // The form has already put the saved record in the list (a transfer shows under Transfers).
  const onSaved = (saved: Transaction) => {
    const text = saved.kind === "transfer" ? `${formatCents(saved.amountCents, saved.currency)} · ${saved.date}` : describe(saved);
    if (dialog.record) notify.updated(t(saved.kind === "transfer" ? "transfers.updated" : "expenses.updated"), text);
    else notify.created(t(saved.kind === "transfer" ? "transfers.added" : "expenses.added"), text);
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (entry: Entry) => {
    const params = { category: categoryName(t, entry.categoryId), amount: formatCents(entry.amountCents, entry.currency), date: entry.date };
    if (!(await confirmDelete(t("expenses.confirmDelete", params)))) return;
    try {
      await deleting.track(entry.id, () => remove.mutateAsync(entry.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("expenses.deleted"), describe(entry));
  };

  return (
    <>
      {notice}
      <PanelActions>
        <Button variant="secondary" isDisabled={missing} onPress={() => setImporting(true)}>
          <FileArrowUp className="size-4" />
          {t("common.import")}
        </Button>
        <Button isDisabled={missing} onPress={() => open(null)}>
          <Plus className="size-4" />
          {t("common.add")}
        </Button>
      </PanelActions>
      <EntryRecords
        entries={entries}
        filter={filter}
        onEdit={open}
        onDelete={onDelete}
        isDeleting={deleting.isPending}
        editingId={dialog.open ? dialog.record?.id : undefined}
      >
        <Message error={errorCode(remove.error)} />
      </EntryRecords>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={t(dialog.record ? "common.edit" : dialog.repeat ? "transactions.repeatTitle" : "expenses.add")}
        icon={dialogIcon(dialog)}
      >
        <TransactionForm
          key={formKey(dialog)}
          editing={dialog.record}
          repeating={dialog.repeat}
          onRepeat={record => setDialog({ open: true, record: null, repeat: record })}
          onSaved={onSaved}
        />
      </FormModal>

      <FormModal
        isOpen={importing}
        onOpenChange={setImporting}
        title={t("import.title")}
        description={t("import.description")}
        size="xl"
        icon={<FileArrowUp className="size-5" />}
      >
        <ImportForm
          onImported={result => {
            setImporting(false);
            notify.created(
              t("import.done"),
              [
                t(result.transfers > 0 ? "import.resultWithTransfers" : "import.result", result),
                result.updated > 0 ? t("import.resultUpdated", { count: result.updated }) : null,
                result.planned > 0 ? t("import.resultPlanned", { count: result.planned }) : null,
              ]
                .filter(Boolean)
                .join(". "),
            );
          }}
        />
      </FormModal>

      {confirmDialog}
    </>
  );
}
