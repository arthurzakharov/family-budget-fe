import { useMemo } from "react";
import { Chip } from "@heroui/react";
import { useI18n } from "@client/context/i18n";
import { useCategoryName, useExpenses, usePlaceName, useSourceName } from "@client/context/expenses";
import { useCurrentUser } from "@client/context/auth";
import { hasSeveralGroups } from "@client/utils/access";
import { addedBy, formatCents, nameOf } from "@client/utils/format";
import { editingRow, Money, RowActions } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { signedEntry } from "@shared/expenses";
import type { ExpenseEntry } from "@arthurzakharov/family-budget-be-client";

type Props = {
  entries: ExpenseEntry[];
  // Show Edit and Delete buttons on each row when given
  onEdit?: (entry: ExpenseEntry) => void;
  onDelete?: (entry: ExpenseEntry) => void;
  editingId?: string | null;
  // Whether a record's delete request is running
  isDeleting?: (id: string) => boolean;
};

const column = recordColumns<ExpenseEntry>();

// Sortable, paged list of income and expense records. Expenses show as negative amounts.
export function EntryTable({ entries, onEdit, onDelete, editingId, isDeleting }: Props) {
  const { t } = useI18n();
  // A user in one group always sees that group, so the column would say nothing.
  const showGroup = hasSeveralGroups(useCurrentUser());
  const { groups, members, categories } = useExpenses();
  const categoryName = useCategoryName();
  const sourceName = useSourceName();
  const placeName = usePlaceName();
  const { accounts, places } = useExpenses();
  const editable = onEdit !== undefined && onDelete !== undefined;

  const columns = useMemo(
    () => [
      ...(showGroup
        ? [column.accessor(e => nameOf(groups, e.groupId), { id: "group", header: t("transactions.group"), enableSorting: true, sortFn: "text" })]
        : []),
      column.display({ id: "addedBy", header: t("common.addedBy"), cell: ({ row }) => addedBy(members, row.original.userId, t) }),
      column.display({
        id: "type",
        header: t("transactions.type"),
        cell: ({ row }) => {
          const income = row.original.kind === "income";
          return (
            <Chip size="sm" color={income ? "success" : "danger"} variant="soft">
              {t(income ? "type.income" : "type.expense")}
            </Chip>
          );
        },
      }),
      column.accessor(e => categoryName(t, e.categoryId), {
        id: "category",
        header: t("expenses.category"),
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        // Imported records wait for the admin to give their place a category.
        cell: ({ row, getValue }) =>
          row.original.categoryId === null ? (
            <Chip size="sm" color="warning" variant="soft">
              {getValue()}
            </Chip>
          ) : (
            getValue()
          ),
      }),
      column.accessor(e => placeName(e.placeId), {
        id: "place",
        header: t("places.label"),
        enableSorting: true,
        sortFn: "text",
      }),
      column.accessor("date", { header: t("common.date"), enableSorting: true, sortFn: "basic", meta: { className: "whitespace-nowrap" } }),
      column.accessor(e => signedEntry(e), {
        id: "amount",
        header: t("transactions.amount"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ row, getValue }) => (
          <Money cents={getValue()} format={c => formatCents(c, row.original.currency)} signed />
        ),
      }),
      column.accessor(e => sourceName(e), {
        id: "source",
        header: t("source.label"),
        enableSorting: true,
        sortFn: "text",
      }),
      column.display({
        id: "note",
        header: t("expenses.note"),
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1 text-muted">
            {row.original.needsConfirmation ? (
              <Chip size="sm" color="warning" variant="soft">
                {t("expenses.unconfirmed")}
              </Chip>
            ) : (
              row.original.plannedPaymentId !== null && (
                <Chip size="sm" variant="soft">
                  {t("expenses.planned")}
                </Chip>
              )
            )}
            {row.original.note}
          </div>
        ),
      }),
      ...(editable
        ? [
            column.display({
              id: "actions",
              header: " ",
              meta: { ariaLabel: t("common.edit") },
              cell: ({ row }) => (
                <RowActions
                  onEdit={() => onEdit(row.original)}
                  onDelete={() => onDelete(row.original)}
                  isDeleting={isDeleting?.(row.original.id)}
                />
              ),
            }),
          ]
        : []),
    ],
    // categoryName, sourceName and placeName are rebuilt on every render, so `categories`, `accounts` and
    // `places` stand in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, groups, members, categories, accounts, places, showGroup, editable, onEdit, onDelete, isDeleting],
  );

  return (
    <RecordTable
      label={t("expenses.records")}
      emptyText={t("expenses.empty")}
      data={entries}
      columns={columns}
      getRowId={e => e.id}
      rowClassName={e => editingRow(e.id === editingId)}
    />
  );
}
