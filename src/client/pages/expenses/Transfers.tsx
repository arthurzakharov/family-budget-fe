import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { ArrowRight, Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useAccountName, useExpenses } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { hasSeveralGroups } from "@client/utils/access";
import { addedBy, formatCents, nameOf } from "@client/utils/format";
import { closedDialog, FormModal, type RecordDialog } from "@client/components/form";
import { TransferForm } from "@client/components/expenses/TransferForm";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, Money, RowActions, Section } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import type { BankTransfer } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<BankTransfer>();

// Money moved between the family's bank accounts and cash (withdrawals, cash deposits). It is neither income nor expense, so the cash
// flow totals leave it out. Only for admins and contributors, within the groups they may see.
export function Transfers() {
  const { t } = useI18n();
  const me = useCurrentUser();
  const showGroup = hasSeveralGroups(me);
  const { groups, members, banks } = useExpenses();
  const transfers = useQuery(queries.bankTransfers);
  const [dialog, setDialog] = useState<RecordDialog<BankTransfer>>(closedDialog);
  const remove = useDeleteMutation(queries.bankTransfers, id =>
    request(api.expenses.transfers[":id"].$delete({ param: { id } })),
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const accountName = useAccountName();
  const bankName = (id: string | null) => accountName(t, id);
  const open = (record: BankTransfer | null) => setDialog({ open: true, record });
  const describe = (tr: BankTransfer) =>
    `${bankName(tr.fromAccountId)} → ${bankName(tr.toAccountId)} · ${formatCents(tr.amountCents)} · ${tr.date}`;

  const onSaved = (tr: BankTransfer) => {
    if (dialog.record) notify.updated(t("transfers.updated"), describe(tr));
    else notify.created(t("transfers.added"), describe(tr));
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (tr: BankTransfer) => {
    if (!(await confirmDelete(t("transfers.confirmDelete", { transfer: describe(tr) })))) return;
    try {
      await deleting.track(tr.id, () => remove.mutateAsync(tr.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("transfers.deleted"), describe(tr));
  };

  const columns = useMemo(
    () => [
      ...(showGroup
        ? [column.accessor(tr => nameOf(groups, tr.groupId), { id: "group", header: t("transactions.group"), enableSorting: true, sortFn: "text" })]
        : []),
      column.display({ id: "addedBy", header: t("common.addedBy"), cell: ({ row }) => addedBy(members, row.original.userId, t) }),
      column.accessor("date", { header: t("common.date"), enableSorting: true, sortFn: "basic", meta: { className: "whitespace-nowrap" } }),
      column.accessor(tr => `${bankName(tr.fromAccountId)} → ${bankName(tr.toAccountId)}`, {
        id: "accounts",
        header: `${t("transfers.from")} → ${t("transfers.to")}`,
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        cell: ({ row }) => (
          <span className="flex items-center gap-1 whitespace-nowrap">
            {bankName(row.original.fromAccountId)}
            <ArrowRight className="size-3.5 text-muted" />
            {bankName(row.original.toAccountId)}
          </span>
        ),
      }),
      column.accessor("amountCents", {
        header: t("transactions.amount"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ getValue }) => <Money cents={getValue()} format={formatCents} />,
      }),
      column.accessor("note", { header: t("expenses.note"), meta: { className: "text-muted" } }),
      column.display({
        id: "actions",
        header: " ",
        meta: { ariaLabel: t("common.edit") },
        cell: ({ row }) => (
          <RowActions
            onEdit={() => open(row.original)}
            onDelete={() => onDelete(row.original)}
            isDeleting={deleting.isPending(row.original.id)}
          />
        ),
      }),
    ],
    // bankName and onDelete are rebuilt from `banks` on every render, so `banks` stands in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, groups, members, banks, showGroup, deleting.isPending],
  );

  return (
    <>
      <Section
        title={t("transfers.title")}
        description={t("transfers.description")}
        actions={
          <Button onPress={() => open(null)} isDisabled={banks.length === 0}>
            <Plus className="size-4" />
            {t("transfers.add")}
          </Button>
        }
      >
        {banks.length === 0 && <p className="text-sm text-muted">{t("transfers.needBank")}</p>}
        <Message error={errorCode(remove.error ?? transfers.error)} />
        <RecordTable
          label={t("transfers.title")}
          emptyText={t("transfers.empty")}
          data={transfers.data ?? none}
          columns={columns}
          getRowId={tr => tr.id}
          rowClassName={tr => editingRow(dialog.open && tr.id === dialog.record?.id)}
        />
      </Section>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t("transfers.add")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
      >
        <TransferForm editing={dialog.record} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}
