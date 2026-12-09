import { ChartLine } from "@gravity-ui/icons";
import { TitledSection } from "@client/components/PeriodFilter";
import { useI18n } from "@client/context/i18n";
import { NoRecords } from "@client/components/NoRecords";
import { useCrypto, useUpdatePrices } from "@client/context/crypto";
import { HoldingsTable } from "@client/components/crypto/HoldingsTable";
import { PricesError, PricesUpdater } from "@client/components/crypto/PricesUpdater";
import { GroupHoldingsTable } from "@client/components/crypto/GroupHoldingsTable";
import { CryptoTransactionTable } from "@client/components/crypto/CryptoTransactionTable";
import { CurrencyNote, Stat, StatGrid } from "@client/components/ui";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { useMoney } from "@client/context/currency";
import { summarizeCrypto } from "@shared/crypto";

type Props = {
  // The groups whose coins are shown
  groupIds: string[];
};

// Read-only view of the crypto holdings, narrowed to some groups.
export function Overview({ groupIds }: Props) {
  const { t } = useI18n();
  // "Update prices" in the holdings' header; its error shows in the holdings' body.
  const updatePrices = useUpdatePrices();
  const { groups, members, transactions, transfers, formatTransfer, prices, pricesFetchedAt, isLoading } = useCrypto();
  const { base, convert, formatBase } = useMoney();
  const shown = transactions.filter(tx => groupIds.includes(tx.groupId));
  const moved = transfers.filter(tx => groupIds.includes(tx.groupId));
  // Nothing recorded for these groups yet (once the data has arrived): say so instead of
  // showing empty tables and zero totals.
  if (!isLoading && shown.length === 0) {
    return <NoRecords icon={ChartLine} title="empty.crypto" manage="/crypto/manage" />;
  }
  const summary = summarizeCrypto(shown, prices, convert, groupIds);
  const gain = summary.value - summary.added;

  return (
    <>
      {base && shown.some(tx => tx.currency !== base) && <CurrencyNote base={base} unconverted={summary.unconverted} />}
      <StatGrid>
        <Stat label={t("crypto.added")} value={formatBase(summary.added)} />
        <Stat label={t("crypto.value")} value={formatBase(summary.value)} tone="accent" />
        <Stat
          label={t("crypto.gain")}
          value={formatBase(gain)}
          tone={gain < 0 ? "danger" : gain > 0 ? "success" : undefined}
        />
      </StatGrid>

      <TitledSection
        title={t("crypto.holdings")}
        actions={<PricesUpdater update={updatePrices} pricesFetchedAt={pricesFetchedAt} />}
      >
        <PricesError update={updatePrices} />
        <HoldingsTable summary={summary} prices={prices} />
      </TitledSection>

      {groupIds.length > 1 && (
        <TitledSection title={t("perGroup.title")}>
          <GroupHoldingsTable summary={summary} groupIds={groupIds} groups={groups} />
        </TitledSection>
      )}

      <TitledSection title={t("transactions.title")}>
        <CryptoTransactionTable transactions={shown} members={members} transfers={transfers} />
      </TitledSection>

      <TitledSection title={t("crypto.exchange")}>
        <TransactionTable
          transactions={moved}
          format={formatTransfer}
          label="crypto.exchange"
          emptyText="crypto.exchangeEmpty"
          members={members}
        />
      </TitledSection>
    </>
  );
}
