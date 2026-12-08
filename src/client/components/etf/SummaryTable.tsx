import { useMemo, type ReactNode } from "react";
import { useI18n } from "@client/context/i18n";
import { moneyColumn, RecordTable, recordColumns } from "@client/components/RecordTable";
import type { SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

type Props = {
  label: string;
  // The first column's header, e.g. "Account"
  nameHeader: string;
  transactions: SavingsTransaction[];
  // What a transaction is counted under (an account's or a group's id), and that key's name
  keyOf: (tx: SavingsTransaction) => string;
  nameOf: (key: string) => string;
  // Shown before the name, e.g. the account's icon
  iconOf?: (key: string) => ReactNode;
  format: (cents: number) => string;
};

type Row = { id: string; name: string; deposited: number; withdrawn: number; net: number };

const column = recordColumns<Row>();

// Money put in, taken out and what stays, per account or per group.
export function SummaryTable({ label, nameHeader, transactions, keyOf, nameOf, iconOf, format }: Props) {
  const { t } = useI18n();
  const rows = useMemo(() => {
    const byKey = new Map<string, Row>();
    for (const tx of transactions) {
      const id = keyOf(tx);
      const row = byKey.get(id) ?? { id, name: nameOf(id), deposited: 0, withdrawn: 0, net: 0 };
      if (tx.type === "withdrawal") row.withdrawn += tx.amountCents;
      else row.deposited += tx.amountCents;
      row.net = row.deposited - row.withdrawn;
      byKey.set(id, row);
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [transactions, keyOf, nameOf]);

  const columns = useMemo(
    () => [
      column.accessor("name", {
        header: nameHeader,
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5">
            {iconOf?.(row.original.id)}
            {row.original.name}
          </span>
        ),
      }),
      column.accessor("deposited", moneyColumn(t("totals.deposited"), format)),
      column.accessor("withdrawn", moneyColumn(t("totals.withdrawn"), format)),
      column.accessor("net", moneyColumn(t("etf.invested"), format)),
    ],
    [t, nameHeader, iconOf, format],
  );

  return <RecordTable label={label} data={rows} columns={columns} getRowId={row => row.id} paged={false} />;
}
