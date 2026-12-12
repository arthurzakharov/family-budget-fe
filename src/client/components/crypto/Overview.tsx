import { useMemo } from "react";
import { ChartLine } from "@gravity-ui/icons";
import { OverviewSection, OverviewSections } from "@client/components/OverviewSections";
import { Statistics } from "@client/components/crypto/Statistics";
import { useI18n } from "@client/context/i18n";
import { NoRecords } from "@client/components/NoRecords";
import { useCrypto, useUpdatePrices } from "@client/context/crypto";
import { HoldingsTable } from "@client/components/crypto/HoldingsTable";
import { PricesError, PricesUpdater } from "@client/components/crypto/PricesUpdater";
import { GroupHoldingsTable } from "@client/components/crypto/GroupHoldingsTable";
import { CryptoTransactionTable } from "@client/components/crypto/CryptoTransactionTable";
import { CurrencyNote, PanelActions, Stat, StatGrid } from "@client/components/ui";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { useMoney } from "@client/context/currency";
import { summarizeCrypto } from "@shared/crypto";
import { canEdit } from "@shared/roles";
import { useCurrentUser } from "@client/context/auth";
import { TradeRecords } from "@client/components/crypto/TradeRecords";
import { SavingsRecords } from "@client/components/savings/SavingsRecords";

type Props = {
  // The groups whose coins are shown
  groupIds: string[];
};

// The crypto holdings, narrowed to some groups. Admins and contributors add, edit and delete buys,
// sells and exchange transfers right in their tables; viewers only look.
export function Overview({ groupIds }: Props) {
  const { t } = useI18n();
  // "Update prices" at the top of the holdings; its error shows under it.
  const updatePrices = useUpdatePrices();
  const { groups, members, transactions, transfers, formatTransfer, prices, pricesFetchedAt, isLoading } = useCrypto();
  const { base, convert, formatBase } = useMoney();
  // The pages pass a new list on every render; its content is what counts.
  const groupKey = groupIds.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => transactions.filter(tx => groupIds.includes(tx.groupId)), [transactions, groupKey]);
  const moved = transfers.filter(tx => groupIds.includes(tx.groupId));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const summary = useMemo(() => summarizeCrypto(shown, prices, convert, groupIds), [shown, prices, convert, groupKey]);
  const editor = canEdit(useCurrentUser());

  const transactionsSection = (
    <OverviewSection id="transactions" title={t("transactions.title")} bare={editor}>
      {editor ? (
        <TradeRecords transactions={shown} transfers={moved} />
      ) : (
        <CryptoTransactionTable transactions={shown} members={members} transfers={transfers} />
      )}
    </OverviewSection>
  );

  // Money moved to and from the exchange: transfers to and from accounts' crypto purpose.
  const exchangeSection = (
    <OverviewSection id="exchange" title={t("crypto.exchange")} bare={editor}>
      {editor ? (
        <SavingsRecords
          purpose="crypto"
          transactions={moved}
          format={formatTransfer}
          title="crypto.exchange"
          emptyText="crypto.exchangeEmpty"
        />
      ) : (
        <TransactionTable
          transactions={moved}
          format={formatTransfer}
          label="crypto.exchange"
          emptyText="crypto.exchangeEmpty"
          members={members}
        />
      )}
    </OverviewSection>
  );

  // Nothing recorded for these groups yet (once the data has arrived): say so instead of
  // showing empty tables and zero totals. Editors get the tables to add the first records in.
  if (!isLoading && shown.length === 0) {
    return (
      <>
        <NoRecords icon={ChartLine} title="empty.crypto" />
        {editor && (
          <div className="mt-6">
            <OverviewSections page="crypto">
              {transactionsSection}
              {exchangeSection}
            </OverviewSections>
          </div>
        )}
      </>
    );
  }
  const gain = summary.value - summary.added;

  return (
    <>
      {base && shown.some(tx => tx.currency !== base) && <CurrencyNote base={base} unconverted={summary.unconverted} />}
      {/* The totals stay in sight above the foldable sections. */}
      <StatGrid>
        <Stat label={t("crypto.added")} value={formatBase(summary.added)} />
        <Stat label={t("crypto.value")} value={formatBase(summary.value)} tone="accent" />
        <Stat
          label={t("crypto.gain")}
          value={formatBase(gain)}
          tone={gain < 0 ? "danger" : gain > 0 ? "success" : undefined}
        />
      </StatGrid>

      <OverviewSections page="crypto">
        <OverviewSection id="stats" title={t("stats.title")} bare>
          <Statistics transactions={shown} summary={summary} />
        </OverviewSection>

        <OverviewSection id="holdings" title={t("crypto.holdings")}>
          <PanelActions>
            <PricesUpdater update={updatePrices} pricesFetchedAt={pricesFetchedAt} />
          </PanelActions>
          <PricesError update={updatePrices} />
          <HoldingsTable summary={summary} prices={prices} />
        </OverviewSection>

        {groupIds.length > 1 && (
          <OverviewSection id="perGroup" title={t("perGroup.title")}>
            <GroupHoldingsTable summary={summary} groupIds={groupIds} groups={groups} />
          </OverviewSection>
        )}

        {transactionsSection}

        {exchangeSection}
      </OverviewSections>
    </>
  );
}
