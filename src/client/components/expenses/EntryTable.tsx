import { Fragment, useMemo, type ReactNode } from "react";
import { Chip } from "@heroui/react";
import { useI18n } from "@client/context/i18n";
import { useCategoryName, useExpenses, usePlaceName, useSideName } from "@client/context/expenses";
import { useCurrentUser } from "@client/context/auth";
import { hasSeveralGroups } from "@client/utils/access";
import { addedBy, formatCents, nameOf } from "@client/utils/format";
import { editingRow, Money, PendingChip, RowActions } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { SideName } from "@client/components/AccountIcon";
import { entryAccount, signedEntry, type Entry } from "@shared/expenses";

type Props = {
  entries: Entry[];
  // Shown when there are no records
  emptyText?: string;
  // Show Edit and Delete buttons on each row when given
  onEdit?: (entry: Entry) => void;
  onDelete?: (entry: Entry) => void;
  editingId?: string | null;
  // Whether a record's delete request is running
  isDeleting?: (id: string) => boolean;
};

const column = recordColumns<Entry>();

// Sortable, paged list of income and expense records, in the order given until a header is
// clicked. Expenses show as negative amounts. Each row opens to show the rest: the bank's times,
// the kind, who added it, its group and note.
export function EntryTable({ entries, emptyText, onEdit, onDelete, editingId, isDeleting }: Props) {
  const { t, language } = useI18n();
  // A user in one group always sees that group, so it would say nothing.
  const showGroup = hasSeveralGroups(useCurrentUser());
  const { groups, members, categories } = useExpenses();
  const categoryName = useCategoryName();
  const sideName = useSideName();
  const placeName = usePlaceName();
  const { accounts, places } = useExpenses();
  const editable = onEdit !== undefined && onDelete !== undefined;

  const columns = useMemo(
    () => [
      column.accessor(e => categoryName(t, e.categoryId), {
        id: "category",
        header: t("expenses.category"),
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        // Imported records wait for the admin to give their place a category; estimated amounts
        // wait for a confirmation.
        cell: ({ row, getValue }) => (
          <div className="flex flex-wrap items-center gap-1">
            {row.original.categoryId === null ? (
              <Chip size="sm" color="warning" variant="soft" className="whitespace-nowrap">
                {getValue()}
              </Chip>
            ) : (
              getValue()
            )}
            {row.original.needsConfirmation && (
              <Chip size="sm" color="warning" variant="soft" className="whitespace-nowrap">
                {t("expenses.unconfirmed")}
              </Chip>
            )}
          </div>
        ),
      }),
      column.accessor(e => placeName(e.placeId), {
        id: "place",
        header: t("places.label"),
        enableSorting: true,
        sortFn: "text",
      }),
      // Imported before the bank completed it: a later statement fills it in.
      column.accessor("date", {
        header: t("common.date"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
        cell: ({ row, getValue }) => (
          <span className="inline-flex items-center gap-2">
            {getValue()}
            {row.original.pending && <PendingChip />}
          </span>
        ),
      }),
      column.accessor(e => signedEntry(e), {
        id: "amount",
        header: t("transactions.amount"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ row, getValue }) => (
          <Money cents={getValue()} format={c => formatCents(c, row.original.currency)} signed />
        ),
      }),
      // The household's side: the account (and its purpose, when it says something) the money reached or left.
      column.accessor(e => sideName(t, entryAccount(e).accountId, entryAccount(e).purpose), {
        id: "source",
        header: t("source.label"),
        enableSorting: true,
        sortFn: "text",
        cell: ({ row }) => <SideName {...entryAccount(row.original)} short />,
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
    // categoryName, sideName and placeName are rebuilt on every render, so `categories`, `accounts` and
    // `places` stand in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, categories, accounts, places, editable, onEdit, onDelete, isDeleting],
  );

  // The rest of a record, under its row. Only what it has: one moment when the payment started
  // and was completed at once (or both, when the bank took the money later), no note when there
  // is none.
  const details = (e: Entry) => {
    const income = e.kind === "income";
    const started = formatMoment(e.startedAt, e.hasTime, language);
    const completed = formatMoment(e.completedAt, e.hasTime, language);
    const items: [string, ReactNode][] = [
      ...(started === completed
        ? [[t("expenses.moment"), completed] as [string, ReactNode]]
        : [
            [t("expenses.startedAt"), started] as [string, ReactNode],
            [t("expenses.completedAt"), completed] as [string, ReactNode],
          ]),
      [
        t("transactions.type"),
        <Chip size="sm" color={income ? "success" : "danger"} variant="soft">
          {t(income ? "type.income" : "type.expense")}
        </Chip>,
      ],
      [t("common.addedBy"), addedBy(members, e.userId, t)],
      ...(showGroup ? [[t("transactions.group"), nameOf(groups, e.groupId)] as [string, ReactNode]] : []),
      ...(e.plannedPaymentId !== null
        ? [
            [
              t("expenses.planned"),
              <Chip size="sm" variant="soft">
                {t(e.needsConfirmation ? "expenses.unconfirmed" : "expenses.planned")}
              </Chip>,
            ] as [string, ReactNode],
          ]
        : []),
      ...(e.note ? [[t("expenses.note"), e.note] as [string, ReactNode]] : []),
    ];
    return (
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 py-1 text-sm whitespace-normal">
        {items.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    );
  };

  return (
    <RecordTable
      label={t("expenses.records")}
      emptyText={emptyText ?? t("expenses.empty")}
      data={entries}
      columns={columns}
      getRowId={e => e.id}
      rowClassName={e => editingRow(e.id === editingId)}
      renderDetails={details}
    />
  );
}

// A stored moment ("YYYY-MM-DD HH:MM:SS") in words: its day, and its time only when it is exact,
// e.g. "2 November 2026, 09:30" or "2 November 2026".
function formatMoment(moment: string, hasTime: boolean, language: string): string {
  const [y, m, d] = moment.slice(0, 10).split("-").map(Number) as [number, number, number];
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" }).format(
    new Date(y, m - 1, d),
  );
  return hasTime ? `${day}, ${moment.slice(11, 16)}` : day;
}
