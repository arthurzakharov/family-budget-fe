import { AccountName } from "@client/components/AccountIcon";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { hasSeveralGroups } from "@client/utils/access";
import { useCategoryName, useExpenses, useSourceName } from "@client/context/expenses";
import { closedDialog, FormModal, todayText, type RecordDialog } from "@client/components/form";
import { PlannedPaymentForm } from "@client/components/expenses/PlannedPaymentForm";
import { ListTitle } from "@client/components/PeriodFilter";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, Money, RowActions, Section } from "@client/components/ui";
import { useAccountsNeeded } from "@client/components/expenses/AccountsNeeded";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { formatCents, nameOf } from "@client/utils/format";
import { kindOf } from "@shared/expenses";
import { addMonths, lastDay, monthOf } from "@shared/budget";
import type { PlannedPayment } from "@arthurzakharov/family-budget-be-client";

type Row = PlannedPayment & { next: string | null };

const column = recordColumns<Row>();

// Payments that repeat (rent, salary, school lunches...). Each one becomes a record on its day.
// Only for admins and contributors, and only within the groups they may see.
export function Planned() {
  const { t } = useI18n();
  const { missing, notice } = useAccountsNeeded();
  const me = useCurrentUser();
  const showGroup = hasSeveralGroups(me);
  const { groups, categories, accounts } = useExpenses();
  const categoryName = useCategoryName();
  const sourceName = useSourceName();
  const payments = useQuery(queries.plannedPayments);
  // The next date of each payment: a yearly one comes within 13 months.
  const today = todayText();
  const upcoming = useQuery(queries.upcomingPayments(today, lastDay(addMonths(monthOf(today), 13))));
  const [dialog, setDialog] = useState<RecordDialog<PlannedPayment>>(closedDialog);
  const remove = useDeleteMutation(
    queries.plannedPayments,
    id => request(api.expenses.planned[":id"].$delete({ param: { id } })),
    { invalidates: [["expenses", "upcoming"]] },
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const open = (record: PlannedPayment | null) => setDialog({ open: true, record });
  const describe = (p: PlannedPayment) => `${categoryName(t, p.categoryId)} · ${formatCents(p.amountCents, p.currency)}`;
  const name = (p: PlannedPayment) => (p.note ? `«${p.note}»` : `«${categoryName(t, p.categoryId)}»`);

  const onSaved = (p: PlannedPayment) => {
    if (dialog.record) notify.updated(t("planned.updated"), describe(p));
    else notify.created(t("planned.added"), describe(p));
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (p: PlannedPayment) => {
    if (!(await confirmDelete(t("planned.confirmDelete", { name: name(p) })))) return;
    try {
      await deleting.track(p.id, () => remove.mutateAsync(p.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("planned.deleted"), describe(p));
  };

  const rows = useMemo(() => {
    const next = new Map<string, string>();
    for (const u of upcoming.data ?? none) if (!next.has(u.plannedPaymentId)) next.set(u.plannedPaymentId, u.date);
    return (payments.data ?? none).map((p): Row => ({ ...p, next: next.get(p.id) ?? null }));
  }, [payments.data, upcoming.data]);

  const columns = useMemo(
    () => [
      ...(showGroup
        ? [column.accessor(p => nameOf(groups, p.groupId), { id: "group", header: t("transactions.group"), enableSorting: true, sortFn: "text" })]
        : []),
      column.accessor(p => categoryName(t, p.categoryId), {
        id: "category",
        header: t("expenses.category"),
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        cell: ({ row, getValue }) => {
          const income = kindOf(categories, row.original.categoryId) === "income";
          return (
            <div className="flex flex-col gap-0.5">
              <span className="font-medium">{getValue()}</span>
              <span className={`text-xs ${income ? "text-success" : "text-danger"}`}>
                {t(income ? "type.income" : "type.expense")}
              </span>
            </div>
          );
        },
      }),
      column.accessor(p => (kindOf(categories, p.categoryId) === "income" ? p.amountCents : -p.amountCents), {
        id: "amount",
        header: t("transactions.amount"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ row, getValue }) => (
          <div className="flex flex-col items-start gap-0.5">
            <Money cents={getValue()} format={c => formatCents(c, row.original.currency)} signed />
            <Chip size="sm" variant="soft" color={row.original.fixedAmount ? "default" : "warning"}>
              {t(row.original.fixedAmount ? "planned.fixed" : "planned.estimate")}
            </Chip>
          </div>
        ),
      }),
      column.accessor(p => sourceName(p), {
        id: "source",
        header: t("source.label"),
        cell: ({ row }) => <AccountName accountId={row.original.accountId} />,
      }),
      column.accessor(p => t(`planned.interval.${p.intervalMonths}`), { id: "repeats", header: t("planned.repeats") }),
      column.accessor("startDate", {
        header: t("planned.startDate"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
      }),
      column.accessor(p => p.endDate ?? "", {
        id: "endDate",
        header: t("planned.endDate"),
        meta: { className: "whitespace-nowrap" },
        cell: ({ getValue }) => getValue() || "–",
      }),
      column.accessor(p => p.next ?? "", {
        id: "next",
        header: t("planned.next"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
        cell: ({ getValue }) => getValue() || <span className="text-muted">{t("planned.ended")}</span>,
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
    // categoryName and sourceName are rebuilt on every render, so `categories` and `accounts` stand in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, groups, categories, accounts, showGroup, deleting.isPending],
  );

  return (
    <>
      {notice}
      <ListTitle
        title={t("planned.title")}
        actions={
          <Button isDisabled={missing} onPress={() => open(null)}>
            <Plus className="size-4" />
            {t("common.add")}
          </Button>
        }
      />
      <Section>
        <Message error={errorCode(remove.error ?? payments.error)} />
        <RecordTable
          label={t("planned.title")}
          emptyText={t("planned.empty")}
          data={rows}
          columns={columns}
          getRowId={p => p.id}
          rowClassName={p => editingRow(dialog.open && p.id === dialog.record?.id)}
        />
      </Section>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t("planned.add")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
      >
        <PlannedPaymentForm editing={dialog.record} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}
