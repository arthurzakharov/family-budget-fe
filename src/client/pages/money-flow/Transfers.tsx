import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { ArrowRight, Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useAccountLabel, useExpenses, useTransferSideName } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { hasSeveralGroups } from "@client/utils/access";
import { addedBy, formatCents, nameOf } from "@client/utils/format";
import { closedDialog, FormModal, type RecordDialog } from "@client/components/form";
import { TransferForm } from "@client/components/expenses/TransferForm";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, Money, RowActions, Section } from "@client/components/ui";
import {
  ALL,
  FilterBar,
  ListTitle,
  SearchPicker,
  toDate,
  usePeriodFilter,
  usePeriodText,
  type PeriodFilter,
} from "@client/components/PeriodFilter";
import { useAccountsNeeded } from "@client/components/expenses/AccountsNeeded";
import { AccountIcon, AccountName } from "@client/components/AccountIcon";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import type { Transfer, TransferSide } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Transfer>();

// A side as one filter value, as in the transfer form: a bank or cash account's id, or "crypto" or "deposit".
const sideKey = (side: TransferSide, accountId: string | null) => accountId ?? side;
const fromKey = (tr: Transfer) => sideKey(tr.fromSide, tr.fromAccountId);
const toKey = (tr: Transfer) => sideKey(tr.toSide, tr.toAccountId);

// What the transfers card shows: the days from one to another (this month up to today at first),
// where the money left from and where it arrived (each ALL or one side), and the transfers that
// match, newest first (by day, then the last added first).
type TransferFilter = ReturnType<typeof useTransferFilter>;
function useTransferFilter(transfers: Transfer[]) {
  const period = usePeriodFilter(transfers.map(tr => tr.date));
  const [from, setFrom] = useState(ALL);
  const [to, setTo] = useState(ALL);
  const records = transfers
    .filter(
      tr => period.includes(tr.date) && (from === ALL || fromKey(tr) === from) && (to === ALL || toKey(tr) === to),
    )
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    period,
    from,
    setFrom,
    to,
    setTo,
    isFiltered: period.isFiltered || from !== ALL || to !== ALL,
    reset: () => {
      period.reset();
      setFrom(ALL);
      setTo(ALL);
    },
    records,
  };
}

// The page's title for what the filters show, e.g. "Transfers for 1 – 8 December 2026 · From: Mono · To: Crypto".
function useTransferTitle({ period, from, to }: { period: PeriodFilter; from: string; to: string }) {
  const { t } = useI18n();
  const days = usePeriodText(period);
  const sideName = useSideKeyName();
  return [
    days === null ? t("transfers.titleAllTime") : t("transfers.titlePeriod", { period: days }),
    from === ALL ? null : t("transfers.fromSide", { name: sideName(from) }),
    to === ALL ? null : t("transfers.toSide", { name: sideName(to) }),
  ]
    .filter(Boolean)
    .join(" · ");
}

// The name of a side's filter value: an account's name, "Crypto" or "Deposit".
function useSideKeyName() {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const sideName = useTransferSideName();
  return (key: string) =>
    accounts.some(a => a.id === key) ? sideName(t, "bank", key) : t(`transferSide.${key}`);
}

// Money moved between the family's bank accounts, cash, crypto and the deposit, in any direction. It is neither income nor expense, so the cash
// flow totals leave it out. Only for admins and contributors, within the groups they may see.
export function Transfers() {
  const { t, language } = useI18n();
  const { missing, notice } = useAccountsNeeded();
  const me = useCurrentUser();
  const showGroup = hasSeveralGroups(me);
  const { groups, members, accounts } = useExpenses();
  const transfers = useQuery(queries.transfers);
  const all = transfers.data ?? none;
  const filter = useTransferFilter(all);
  const title = useTransferTitle(filter);
  const [dialog, setDialog] = useState<RecordDialog<Transfer>>(closedDialog);
  const remove = useDeleteMutation(queries.transfers, id =>
    request(api.expenses.transfers[":id"].$delete({ param: { id } })),
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const sideName = useTransferSideName();
  const fromName = (tr: Transfer) => sideName(t, tr.fromSide, tr.fromAccountId);
  const toName = (tr: Transfer) => sideName(t, tr.toSide, tr.toAccountId);
  const open = (record: Transfer | null) => setDialog({ open: true, record });
  const describe = (tr: Transfer) =>
    `${fromName(tr)} → ${toName(tr)} · ${formatCents(tr.amountCents, tr.currency)} · ${tr.date}`;

  const onSaved = (tr: Transfer) => {
    if (dialog.record) notify.updated(t("transfers.updated"), describe(tr));
    else notify.created(t("transfers.added"), describe(tr));
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (tr: Transfer) => {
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
      column.accessor("date", { header: t("common.date"), enableSorting: true, sortFn: "basic", meta: { className: "whitespace-nowrap" } }),
      column.accessor(tr => `${fromName(tr)} → ${toName(tr)}`, {
        id: "accounts",
        header: `${t("transfers.from")} → ${t("transfers.to")}`,
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        cell: ({ row: { original: tr } }) => (
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <SideName side={tr.fromSide} accountId={tr.fromAccountId} />
            <ArrowRight className="size-3.5 shrink-0 text-muted" />
            <SideName side={tr.toSide} accountId={tr.toAccountId} />
          </span>
        ),
      }),
      column.accessor("amountCents", {
        header: t("transactions.amount"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ row, getValue }) => <Money cents={getValue()} format={c => formatCents(c, row.original.currency)} />,
      }),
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
    // fromName, toName and onDelete are rebuilt from `accounts` on every render, so `accounts` stands in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, accounts, deleting.isPending],
  );

  // The rest of a transfer, under its row: when it was made, where the money left from and where
  // it arrived, who added it, its group, and its note when it has one.
  const details = (tr: Transfer) => {
    const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" }).format(
      toDate(tr.date),
    );
    const items: [string, ReactNode][] = [
      [t("transfers.executedAt"), day],
      [t("transfers.from"), <SideName side={tr.fromSide} accountId={tr.fromAccountId} />],
      [t("transfers.to"), <SideName side={tr.toSide} accountId={tr.toAccountId} />],
      [t("common.addedBy"), addedBy(members, tr.userId, t)],
      ...(showGroup ? [[t("transactions.group"), nameOf(groups, tr.groupId)] as [string, ReactNode]] : []),
      ...(tr.note ? [[t("expenses.note"), tr.note] as [string, ReactNode]] : []),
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

  const { range } = filter.period;
  return (
    <>
      {notice}
      <ListTitle
        title={title}
        actions={
          <Button isDisabled={missing} onPress={() => open(null)}>
            <Plus className="size-4" />
            {t("common.add")}
          </Button>
        }
      />
      <Section>
        <FilterBar period={filter.period} isFiltered={filter.isFiltered} onReset={filter.reset}>
          <SideFilter label={t("transfers.from")} allLabel={t("transfers.allFrom")} value={filter.from} onChange={filter.setFrom} />
          <SideFilter label={t("transfers.to")} allLabel={t("transfers.allTo")} value={filter.to} onChange={filter.setTo} />
        </FilterBar>
        <Message error={errorCode(remove.error ?? transfers.error)} />
        {/* Other filters start on the first page with every row closed. */}
        <RecordTable
          key={`${range.from}:${range.to}:${filter.from}:${filter.to}`}
          label={t("transfers.title")}
          emptyText={t(all.length > 0 ? "transfers.emptyPeriod" : "transfers.empty")}
          data={filter.records}
          columns={columns}
          getRowId={tr => tr.id}
          rowClassName={tr => editingRow(dialog.open && tr.id === dialog.record?.id)}
          renderDetails={details}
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

// Every side, or one of them: a bank or cash account, crypto or the deposit.
function SideFilter({
  label,
  allLabel,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  onChange: (side: string) => void;
}) {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const accountLabel = useAccountLabel();
  const options = [
    { id: ALL, label: allLabel },
    ...accounts
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map(a => ({ id: a.id, label: accountLabel(a), icon: <AccountIcon account={a} /> })),
    ...(["crypto", "deposit"] as const).map(side => ({ id: side, label: t(`transferSide.${side}`) })),
  ];
  // An account that has since been deleted shows every side again.
  const selected = options.some(o => o.id === value) ? value : ALL;
  return <SearchPicker label={label} value={selected} options={options} onChange={onChange} />;
}

// One side of a transfer: a bank or cash account (icon, then name), crypto or the deposit.
function SideName({ side, accountId }: { side: TransferSide; accountId: string | null }) {
  const { t } = useI18n();
  return accountId === null ? <>{t(`transferSide.${side}`)}</> : <AccountName accountId={accountId} />;
}
