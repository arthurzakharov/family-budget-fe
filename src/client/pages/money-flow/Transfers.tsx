import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Button, Chip } from "@heroui/react";
import { ArrowRight, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, TRANSACTION_DEPENDENTS, useDeleteMutation } from "@client/queries";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses, useSideName } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { hasSeveralGroups } from "@client/utils/access";
import { addedBy, formatAmount, formatCents, formatCoins, nameOf } from "@client/utils/format";
import { tradeMoney } from "@client/components/crypto/TradeLinks";
import { closedDialog, FormModal, type RecordDialog } from "@client/components/form";
import { dialogIcon, formKey, TransactionForm } from "@client/components/expenses/TransactionForm";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, matchesName, Message, Money, NameSearch, PendingChip, RowActions, Section } from "@client/components/ui";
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
import { AccountIcon, SideName } from "@client/components/AccountIcon";
import { PlannedIcon } from "@client/components/expenses/Planned";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import type { Account, AccountPurpose, Transaction } from "@arthurzakharov/family-budget-be-client";

type Transfer = Transaction;

const column = recordColumns<Transfer>();

// A side as one filter value: an account's id and purpose, e.g. "<id>|etf".
const sideKey = (accountId: string | null, purpose: AccountPurpose | null) => `${accountId}|${purpose}`;
const parseKey = (key: string) => {
  const [accountId = "", purpose] = key.split("|");
  return { accountId, purpose: (purpose ?? "current") as AccountPurpose };
};
const fromKey = (tr: Transfer) => sideKey(tr.fromAccountId, tr.fromPurpose);
const toKey = (tr: Transfer) => sideKey(tr.toAccountId, tr.toPurpose);

// What the transfers card shows: the days from one to another (all time at first),
// where the money left from and where it arrived (each ALL or one side), what is typed in the
// search box (matched against both sides' names and the note), and the transfers that match,
// newest first (by day, then the last added first).
type TransferFilter = ReturnType<typeof useTransferFilter>;
function useTransferFilter(transfers: Transfer[]) {
  const { t } = useI18n();
  const sideName = useSideName();
  const period = usePeriodFilter(transfers.map(tr => tr.date));
  const [from, setFrom] = useState(ALL);
  const [to, setTo] = useState(ALL);
  const [search, setSearch] = useState("");
  const searchText = (tr: Transfer) =>
    [sideName(t, tr.fromAccountId, tr.fromPurpose), sideName(t, tr.toAccountId, tr.toPurpose), tr.note ?? ""].join(" ");
  const records = transfers
    .filter(
      tr =>
        period.includes(tr.date) &&
        (from === ALL || fromKey(tr) === from) &&
        (to === ALL || toKey(tr) === to) &&
        matchesName(searchText(tr), search),
    )
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    period,
    from,
    setFrom,
    to,
    setTo,
    search,
    setSearch,
    isFiltered: period.isFiltered || from !== ALL || to !== ALL || search.trim() !== "",
    reset: () => {
      period.reset();
      setFrom(ALL);
      setTo(ALL);
      setSearch("");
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

// The name of a side's filter value, e.g. "Trade Republic · ETF" or "Outside the books".
function useSideKeyName() {
  const { t } = useI18n();
  const sideName = useSideName();
  return (key: string) => {
    const { accountId, purpose } = parseKey(key);
    return sideName(t, accountId, purpose);
  };
}

// Money moved between the family's accounts and their purposes (everyday money, the deposit, ETFs).
// It is neither income nor expense, so the cash flow totals leave it out. Only for admins and contributors, within the groups they may see.
export function Transfers() {
  const { t, language } = useI18n();
  const { missing, notice } = useAccountsNeeded();
  const me = useCurrentUser();
  const showGroup = hasSeveralGroups(me);
  const { groups, members, accounts, transfers: all, transactionsError } = useExpenses();
  // Trades linked to transfers into or out of crypto, shown under them
  const trades = useQuery(queries.cryptoTransactions).data ?? none;
  const filter = useTransferFilter(all);
  const title = useTransferTitle(filter);
  const [dialog, setDialog] = useState<RecordDialog<Transfer, Transaction>>(closedDialog);
  const remove = useDeleteMutation(
    queries.transactions,
    id => request(api.transactions[":id"].$delete({ param: { id } })),
    { invalidates: TRANSACTION_DEPENDENTS },
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const sideName = useSideName();
  const fromName = (tr: Transfer) => sideName(t, tr.fromAccountId, tr.fromPurpose);
  const toName = (tr: Transfer) => sideName(t, tr.toAccountId, tr.toPurpose);
  const open = (record: Transfer | null) => setDialog({ open: true, record });
  const describe = (tr: Transfer) =>
    `${fromName(tr)} → ${toName(tr)} · ${formatCents(tr.amountCents, tr.currency)} · ${tr.date}`;

  const onSaved = (tr: Transfer) => {
    // Turned into income or an expense: it shows on the Manage tab now.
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
      column.accessor(tr => `${fromName(tr)} → ${toName(tr)}`, {
        id: "accounts",
        header: `${t("transfers.from")} → ${t("transfers.to")}`,
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        cell: ({ row: { original: tr } }) => (
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <SideName accountId={tr.fromAccountId} purpose={tr.fromPurpose} short />
            <ArrowRight className="size-3.5 shrink-0 text-muted" />
            <SideName accountId={tr.toAccountId} purpose={tr.toPurpose} short />
            {tr.plannedPaymentId !== null && <PlannedIcon />}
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
  // it arrived, who added it, its group, its note when it has one, and the crypto trades it paid
  // for (or took the money of).
  const linkedTrades = (tr: Transfer): [string, ReactNode][] => {
    const paid = trades.filter(tx => tx.transferId === tr.id);
    if (paid.length === 0) return [];
    return [
      [
        t("crypto.trades"),
        <ul className="flex flex-col gap-0.5">
          {paid.map(tx => (
            <li key={tx.id} className="inline-flex items-center gap-2">
              <Chip size="sm" color={tx.type === "buy" ? "success" : "danger"} variant="soft">
                {t(`type.${tx.type}`)}
              </Chip>
              {formatCoins(tx.amount)} {tx.coin} · {formatAmount(tradeMoney(tx), tx.currency)}
            </li>
          ))}
        </ul>,
      ],
    ];
  };

  const details = (tr: Transfer) => {
    const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" }).format(
      toDate(tr.date),
    );
    const items: [string, ReactNode][] = [
      [t("transfers.executedAt"), day],
      [t("transfers.from"), <SideName accountId={tr.fromAccountId} purpose={tr.fromPurpose} />],
      [t("transfers.to"), <SideName accountId={tr.toAccountId} purpose={tr.toPurpose} />],
      [t("common.addedBy"), addedBy(members, tr.userId, t)],
      ...(showGroup ? [[t("transactions.group"), nameOf(groups, tr.groupId)] as [string, ReactNode]] : []),
      ...(tr.note ? [[t("expenses.note"), tr.note] as [string, ReactNode]] : []),
      ...linkedTrades(tr),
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
          <>
            <NameSearch value={filter.search} onChange={filter.setSearch} />
            <Button isDisabled={missing} onPress={() => open(null)}>
              <Plus className="size-4" />
              {t("common.add")}
            </Button>
          </>
        }
      />
      <Section>
        <FilterBar period={filter.period} isFiltered={filter.isFiltered} onReset={filter.reset}>
          <SideFilter label={t("transfers.from")} allLabel={t("transfers.allFrom")} value={filter.from} onChange={filter.setFrom} />
          <SideFilter label={t("transfers.to")} allLabel={t("transfers.allTo")} value={filter.to} onChange={filter.setTo} />
        </FilterBar>
        <Message error={errorCode(remove.error ?? transactionsError)} />
        {/* Other filters start on the first page with every row closed. */}
        <RecordTable
          key={`${range.from}:${range.to}:${filter.from}:${filter.to}:${filter.search.trim()}`}
          label={t("transfers.title")}
          emptyText={
            filter.search.trim()
              ? t("common.noMatches", { query: filter.search.trim() })
              : t(all.length > 0 ? "transfers.emptyPeriod" : "transfers.empty")
          }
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
        title={t(dialog.record ? "common.edit" : dialog.repeat ? "transactions.repeatTitle" : "transfers.add")}
        icon={dialogIcon(dialog)}
      >
        <TransactionForm
          key={formKey(dialog)}
          editing={dialog.record}
          repeating={dialog.repeat}
          onRepeat={record => setDialog({ open: true, record: null, repeat: record })}
          initial={{ from: firstSide(accounts), to: secondSide(accounts) }}
          onSaved={onSaved}
        />
      </FormModal>

      {confirmDialog}
    </>
  );
}

// Where a new transfer starts: from the first account's first purpose to the next side there is.
const firstSide = (accounts: Account[]) => ({ accountId: accounts[0]?.id ?? null, purpose: accounts[0]?.purposes[0] ?? null });
function secondSide(accounts: Account[]) {
  const sides = accounts.flatMap(a => a.purposes.map(purpose => ({ accountId: a.id, purpose })));
  return sides[1] ?? { accountId: null, purpose: null };
}

// Every side, or one of them: an account's purpose.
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
  const sideName = useSideName();
  const options = [
    { id: ALL, label: allLabel },
    ...accounts
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .flatMap(a =>
        a.purposes.map(p => ({ id: sideKey(a.id, p), label: sideName(t, a.id, p), icon: <AccountIcon account={a} /> })),
      ),
  ];
  // An account that has since been deleted shows every side again.
  const selected = options.some(o => o.id === value) ? value : ALL;
  return <SearchPicker label={label} value={selected} options={options} onChange={onChange} />;
}
