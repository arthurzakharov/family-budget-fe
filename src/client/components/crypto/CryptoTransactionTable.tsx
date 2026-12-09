import { useMemo } from "react";
import { Chip } from "@heroui/react";
import { useI18n } from "@client/context/i18n";
import { addedBy, formatAmount, formatCoins } from "@client/utils/format";
import { Link as LinkIcon } from "@gravity-ui/icons";
import { editingRow, IconAction, IconActionGap, Money, RowActions } from "@client/components/ui";
import { isTrade, LinkedTransfer } from "@client/components/crypto/TradeLinks";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { isIncoming, signedCoins, signedMoney } from "@shared/crypto";
import type { CryptoTransaction, Member, SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

type Props = {
  transactions: CryptoTransaction[];
  members: Member[];
  // Crypto's transfers: the column of the one each trade is linked to
  transfers: SavingsTransaction[];
  // Show a button on each trade to link it to a transfer when given
  onLink?: (transaction: CryptoTransaction) => void;
  // Show Edit and Delete buttons on each row when given
  onEdit?: (transaction: CryptoTransaction) => void;
  onDelete?: (transaction: CryptoTransaction) => void;
  editingId?: string | null;
  // Whether a record's delete request is running
  isDeleting?: (id: string) => boolean;
};

const column = recordColumns<CryptoTransaction>();

// Sortable, paged list of crypto transactions.
export function CryptoTransactionTable({
  transactions,
  members,
  transfers,
  onLink,
  onEdit,
  onDelete,
  editingId,
  isDeleting,
}: Props) {
  const { t } = useI18n();
  const editable = onEdit !== undefined && onDelete !== undefined;

  const columns = useMemo(
    () => [
      column.display({
        id: "addedBy",
        header: t("common.addedBy"),
        cell: ({ row }) => addedBy(members, row.original.userId, t),
      }),
      column.accessor("coin", {
        header: t("crypto.coin"),
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true, className: "font-medium" },
      }),
      column.display({
        id: "type",
        header: t("transactions.type"),
        cell: ({ row }) => {
          const { type } = row.original;
          return (
            <Chip size="sm" color={isIncoming(type) ? "success" : "danger"} variant="soft">
              {t(`type.${type}`)}
            </Chip>
          );
        },
      }),
      column.accessor("date", {
        header: t("common.date"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
      }),
      column.accessor(tx => signedCoins(tx), {
        id: "amount",
        header: t("crypto.amount"),
        cell: ({ getValue }) => formatCoins(getValue()),
        meta: { className: "tabular-nums" },
      }),
      column.accessor("price", {
        header: t("crypto.rate"),
        cell: ({ getValue, row }) => <Money cents={getValue()} format={n => formatAmount(n, row.original.currency)} />,
      }),
      column.accessor("fee", {
        id: "fee",
        header: t("crypto.fee"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ getValue, row }) => <Money cents={getValue()} format={n => formatAmount(n, row.original.currency)} />,
      }),
      column.accessor(tx => signedMoney(tx), {
        id: "money",
        header: t("crypto.money"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ getValue, row }) => (
          <Money cents={getValue()} format={n => formatAmount(n, row.original.currency)} signed />
        ),
      }),
      // The transfer that paid for a buy or took in a sell's money
      column.display({
        id: "paidBy",
        header: t("crypto.paidBy"),
        cell: ({ row }) => <LinkedTransfer trade={row.original} transfers={transfers} />,
      }),
      ...(editable
        ? [
            column.display({
              id: "actions",
              header: " ",
              meta: { ariaLabel: t("common.edit") },
              cell: ({ row }) => (
                <div className="flex justify-end gap-1">
                  {onLink &&
                    (isTrade(row.original) ? (
                      <IconAction
                        label={t("crypto.link")}
                        icon={<LinkIcon className="size-4" />}
                        onPress={() => onLink(row.original)}
                      />
                    ) : (
                      <IconActionGap />
                    ))}
                  <RowActions
                    onEdit={() => onEdit(row.original)}
                    onDelete={() => onDelete(row.original)}
                    isDeleting={isDeleting?.(row.original.id)}
                  />
                </div>
              ),
            }),
          ]
        : []),
    ],
    [t, members, transfers, editable, onLink, onEdit, onDelete, isDeleting],
  );

  return (
    <RecordTable
      label={t("transactions.title")}
      emptyText={t("transactions.empty")}
      data={transactions}
      columns={columns}
      getRowId={tx => tx.id}
      rowClassName={tx => editingRow(tx.id === editingId)}
    />
  );
}
