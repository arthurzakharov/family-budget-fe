import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { closedDialog, FormModal, useAppForm, type RecordDialog } from "@client/components/form";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, RowActions, Section } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { DEFAULT_CURRENCY } from "@shared/currencies";
import type { BankAccount, CurrencyCode } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<BankAccount>();

// Admin only: the bank accounts records can name. An account some record uses cannot be deleted.
export function Banks() {
  const { t } = useI18n();
  // Whether an account is in use changes with every record, so the list is fetched afresh here.
  const accounts = useQuery({ ...queries.bankAccounts, refetchOnMount: "always" });
  const [dialog, setDialog] = useState<RecordDialog<BankAccount>>(closedDialog);
  const remove = useDeleteMutation(queries.bankAccounts, id =>
    request(api.expenses.banks[":id"].$delete({ param: { id } })),
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const open = (record: BankAccount | null) => setDialog({ open: true, record });

  const onSaved = (account: BankAccount) => {
    if (dialog.record) notify.updated(t("banks.renamed"), account.name);
    else notify.created(t("banks.added"), account.name);
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (account: BankAccount) => {
    if (!(await confirmDelete(t("banks.confirmDelete", { name: `«${account.name}»` })))) return;
    try {
      await deleting.track(account.id, () => remove.mutateAsync(account.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("banks.deleted"), account.name);
  };

  const columns = [
    column.accessor("name", {
      header: t("banks.name"),
      enableSorting: true,
      sortFn: "text",
      meta: { isRowHeader: true },
      cell: ({ row, getValue }) => (
        <>
          {getValue()}
          {row.original.inUse && (
            <Chip size="sm" variant="soft" className="ml-2">
              {t("banks.inUse")}
            </Chip>
          )}
        </>
      ),
    }),
    column.accessor("currency", { header: t("currency.label"), enableSorting: true, sortFn: "text" }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("common.edit") },
      cell: ({ row: { original: account } }) => (
        <RowActions
          onEdit={() => open(account)}
          // An account with records stays; the server would refuse anyway.
          {...(!account.inUse && { onDelete: () => onDelete(account) })}
          isDeleting={deleting.isPending(account.id)}
        />
      ),
    }),
  ];

  return (
    <>
      <Section
        title={t("banks.title")}
        description={t("banks.hint")}
        actions={
          <Button onPress={() => open(null)}>
            <Plus className="size-4" />
            {t("banks.add")}
          </Button>
        }
      >
        <Message error={errorCode(remove.error ?? accounts.error)} />
        <RecordTable
          label={t("banks.title")}
          emptyText={t("banks.empty")}
          data={accounts.data ?? none}
          columns={columns}
          getRowId={a => a.id}
          paged={false}
          rowClassName={a => editingRow(dialog.open && a.id === dialog.record?.id)}
        />
      </Section>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t("banks.add")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
        size="sm"
      >
        <BankForm editing={dialog.record} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}

// Adds a bank account, or renames `editing` when given.
// Its currency is picked once, when it is added; renaming keeps it.
function BankForm({ editing, onSaved }: { editing: BankAccount | null; onSaved: (saved: BankAccount) => void }) {
  const { t } = useI18n();
  const currencies = useQuery(queries.currencies).data ?? [DEFAULT_CURRENCY];
  const save = useSaveMutation(queries.bankAccounts, (json: { name: string; currency?: CurrencyCode }) =>
    request(
      editing ? api.expenses.banks[":id"].$put({ param: { id: editing.id }, json }) : api.expenses.banks.$post({ json }),
    ),
  );
  const form = useAppForm({
    defaultValues: { name: editing?.name ?? "", currency: editing?.currency ?? DEFAULT_CURRENCY },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync(editing ? { name: value.name } : value);
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={editing ? t("common.saveChanges") : t("banks.add")}>
        <form.AppField name="name">
          {field => <field.TextField label={t("banks.name")} type="text" required autoFocus maxLength={100} />}
        </form.AppField>
        {editing ? (
          <p className="text-sm text-muted">{t("banks.currencyFixed", { currency: editing.currency })}</p>
        ) : (
          <form.AppField name="currency">
            {field => (
              <field.SelectField
                label={t("currency.label")}
                isRequired
                options={currencies.map(c => ({ id: c, label: c }))}
              />
            )}
          </form.AppField>
        )}
      </form.ModalForm>
    </form.AppForm>
  );
}
