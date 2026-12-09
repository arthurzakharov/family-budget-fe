import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { ArrowRight, Link as LinkIcon } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, TRADE_DEPENDENTS, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useSideName } from "@client/context/expenses";
import { notify } from "@client/utils/notify";
import { formatAmount, formatCents, formatCoins } from "@client/utils/format";
import { useAppForm } from "@client/components/form";
import { SideName } from "@client/components/AccountIcon";
import { Message, Money } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { TitledSection, toDate } from "@client/components/PeriodFilter";
import { isIncoming, signedMoney } from "@shared/crypto";
import type { CryptoTransaction, SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

// Trades paid with money: only buys and sells can be linked to a transfer.
export const isTrade = (tx: CryptoTransaction) => tx.type === "buy" || tx.type === "sell";

// A trade's money: its coins times the price, plus a buy's fee, less a sell's.
export const tradeMoney = (tx: CryptoTransaction) => Math.abs(signedMoney(tx));

// A trade as the transfer side that goes its way: money into crypto for a buy, out of it for a sell.
const sideOf = (trade: CryptoTransaction) => (trade.type === "buy" ? "deposit" : "withdrawal");

// The transfer a trade is linked to, seen from crypto's side; undefined when not linked (or not visible).
export const linkedTransfer = (trade: CryptoTransaction, transfers: SavingsTransaction[]) =>
  trade.transferId === null
    ? undefined
    : transfers.find(t => t.transferId === trade.transferId && t.type === sideOf(trade));

// The crypto transfers going a trade's way, the closest day first.
function fittingTransfers(trade: CryptoTransaction, transfers: SavingsTransaction[]) {
  const day = toDate(trade.date).getTime();
  const distance = (t: SavingsTransaction) => Math.abs(toDate(t.date).getTime() - day);
  return transfers.filter(t => t.type === sideOf(trade)).toSorted((a, b) => distance(a) - distance(b));
}

// A trade in words, e.g. "Buy 0.01 BTC · 2026-11-30".
export function useDescribeTrade() {
  const { t } = useI18n();
  return (tx: CryptoTransaction) => `${t(`type.${tx.type}`)} ${tx.amount} ${tx.coin} · ${tx.date}`;
}

// Links a trade to a transfer, or unlinks it (`transferId` null); the saved trade replaces the cached one.
export function useLinkTrade() {
  return useSaveMutation(
    queries.cryptoTransactions,
    ({ id, transferId }: { id: string; transferId: string | null }) =>
      request(api.crypto.transactions[":id"].transfer.$put({ param: { id }, json: { transferId } })),
    { invalidates: TRADE_DEPENDENTS },
  );
}

// The transfer a trade is linked to, in a table cell: where the money came from (or went to) and its day.
export function LinkedTransfer({ trade, transfers }: { trade: CryptoTransaction; transfers: SavingsTransaction[] }) {
  const { t } = useI18n();
  if (!isTrade(trade)) return "—";
  const linked = linkedTransfer(trade, transfers);
  if (!linked) return <span className="text-muted">{t("crypto.notLinked")}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <LinkIcon className="size-3.5 shrink-0 text-success" />
      <SideName accountId={linked.otherAccountId} purpose={linked.otherPurpose} />
      <span className="text-muted">· {linked.date}</span>
    </span>
  );
}

// Means "not linked" in the select, which keeps "" for nothing picked.
const NONE = "none";

// Picks the transfer a trade is linked to, or none. Shown inside a FormModal.
export function LinkTradeForm({ trade, onDone }: { trade: CryptoTransaction; onDone: () => void }) {
  const { t } = useI18n();
  const sideName = useSideName();
  const describe = useDescribeTrade();
  const transfers = useQuery(queries.cryptoTransfers);
  const link = useLinkTrade();
  const options = fittingTransfers(trade, transfers.data ?? none).map(tr => ({
    id: tr.transferId,
    label: `${tr.date} · ${formatCents(tr.amountCents, tr.currency)} · ${sideName(t, tr.otherAccountId, tr.otherPurpose)}`,
  }));
  const form = useAppForm({
    defaultValues: { transferId: trade.transferId ?? NONE },
    onSubmit: async ({ value }) => {
      const transferId = value.transferId === NONE ? null : value.transferId;
      try {
        await link.mutateAsync({ id: trade.id, transferId });
      } catch {
        return; // shown from link.error
      }
      notify.updated(t(transferId ? "crypto.linked" : "crypto.unlinked"), describe(trade));
      onDone();
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(link.error ?? transfers.error)}
        submitLabel={t("common.saveChanges")}
        requireChange
      >
        <p className="text-sm text-muted">{t("crypto.linkHint")}</p>
        <p className="text-sm">
          {describe(trade)} · {formatAmount(tradeMoney(trade), trade.currency)}
        </p>
        <form.AppField name="transferId">
          {field => (
            <field.SelectField
              label={t("crypto.paidBy")}
              placeholder={options.length === 0 ? t("crypto.linkNone") : undefined}
              options={[{ id: NONE, label: t("crypto.notLinked") }, ...options]}
            />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}

type Match = { id: string; trade: CryptoTransaction; transfer: SavingsTransaction };

const column = recordColumns<Match>();

// Trades and transfers of the same day and money that are not linked yet, each with a button
// to link them. Nothing when there are none.
export function TradeMatches({ trades, transfers }: { trades: CryptoTransaction[]; transfers: SavingsTransaction[] }) {
  const { t } = useI18n();
  const describe = useDescribeTrade();
  const found = useQuery(queries.cryptoMatches);
  const link = useLinkTrade();

  const matches = useMemo(
    () =>
      (found.data ?? none).flatMap((m): Match[] => {
        const trade = trades.find(tx => tx.id === m.cryptoTransactionId);
        const transfer = trade && transfers.find(tr => tr.transferId === m.transferId && tr.type === sideOf(trade));
        return trade && transfer ? [{ id: `${trade.id}:${transfer.transferId}`, trade, transfer }] : [];
      }),
    [found.data, trades, transfers],
  );

  const onLink = async ({ trade, transfer }: Match) => {
    try {
      await link.mutateAsync({ id: trade.id, transferId: transfer.transferId });
    } catch {
      return; // shown from link.error
    }
    notify.updated(t("crypto.linked"), describe(trade));
  };

  const columns = [
    column.accessor(m => m.trade.date, {
      id: "date",
      header: t("common.date"),
      meta: { className: "whitespace-nowrap" },
    }),
    column.display({
      id: "trade",
      header: t("crypto.trade"),
      meta: { isRowHeader: true },
      cell: ({ row: { original: m } }) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <Chip size="sm" color={isIncoming(m.trade.type) ? "success" : "danger"} variant="soft">
            {t(`type.${m.trade.type}`)}
          </Chip>
          {formatCoins(m.trade.amount)} {m.trade.coin}
        </span>
      ),
    }),
    column.display({
      id: "transfer",
      header: t("crypto.paidBy"),
      cell: ({ row: { original: m } }) => {
        const crypto = <SideName accountId={m.transfer.accountId} purpose="crypto" />;
        const other = <SideName accountId={m.transfer.otherAccountId} purpose={m.transfer.otherPurpose} />;
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            {m.transfer.type === "deposit" ? other : crypto}
            <ArrowRight className="size-3.5 shrink-0 text-muted" />
            {m.transfer.type === "deposit" ? crypto : other}
          </span>
        );
      },
    }),
    column.display({
      id: "money",
      header: t("crypto.money"),
      cell: ({ row: { original: m } }) => (
        <Money cents={m.transfer.amountCents} format={c => formatCents(c, m.transfer.currency)} />
      ),
    }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("crypto.confirmLink") },
      cell: ({ row: { original: m } }) => (
        <div className="flex justify-end">
          <Button size="sm" variant="secondary" isDisabled={link.isPending} onPress={() => onLink(m)}>
            <LinkIcon className="size-4" />
            {t("crypto.confirmLink")}
          </Button>
        </div>
      ),
    }),
  ];

  if (matches.length === 0) return null;
  return (
    <TitledSection title={t("crypto.matches")}>
      <p className="mb-3 text-sm text-muted">{t("crypto.matchesHint")}</p>
      <Message error={errorCode(link.error)} />
      <RecordTable label={t("crypto.matches")} data={matches} columns={columns} getRowId={m => m.id} paged={false} />
    </TitledSection>
  );
}
