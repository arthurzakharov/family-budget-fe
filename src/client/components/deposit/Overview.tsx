import { useMemo } from "react";
import { Vault } from "@gravity-ui/icons";
import { OverviewSection, OverviewSections } from "@client/components/OverviewSections";
import { Statistics } from "@client/components/deposit/Statistics";
import { TitledSection } from "@client/components/PeriodFilter";
import { useI18n } from "@client/context/i18n";
import { NoRecords } from "@client/components/NoRecords";
import { useDeposit } from "@client/context/deposit";
import { RateTable } from "@client/components/deposit/RateTable";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { PayoutTable } from "@client/components/deposit/PayoutTable";
import { GroupSummaryTable } from "@client/components/deposit/GroupSummaryTable";
import { Stat, StatGrid } from "@client/components/ui";
import { forGroups } from "@shared/interest";

type Props = {
  // The groups whose money is shown
  groupIds: string[];
  // Rates apply to the whole deposit, so only General lists them.
  showRates?: boolean;
};

// Read-only view of the deposit, narrowed to some groups.
export function Overview({ groupIds, showRates = false }: Props) {
  const { t } = useI18n();
  const { groups, members, transactions, rates, interest, isLoading, formatDeposit } = useDeposit();
  // The pages pass a new list on every render; its content is what counts.
  const groupKey = groupIds.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => transactions.filter(tx => groupIds.includes(tx.groupId)), [transactions, groupKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => forGroups(interest, groupIds), [interest, groupKey]);

  // The deposit's rates, on General only. They are added before the first transaction, so they
  // stay visible above the empty screen too (once there are any); with transactions they are a
  // foldable section below.
  const ratesSection = showRates && (
    <TitledSection title={t("rates.title")}>
      <RateTable rates={rates} members={members} />
    </TitledSection>
  );

  // No transactions for these groups yet (once the data has arrived): say so instead of
  // showing empty tables and zero totals.
  if (!isLoading && shown.length === 0) {
    return (
      <>
        {rates.length > 0 && ratesSection}
        <NoRecords icon={Vault} title="empty.deposit" manage="/deposit/manage" />
      </>
    );
  }

  return (
    <>
      {/* The totals stay in sight above the foldable sections. */}
      <StatGrid>
        <Stat label={t("totals.balance")} value={formatDeposit(view.balance)} tone="accent" />
        <Stat label={t("totals.interestAfterTax")} value={formatDeposit(view.net)} tone="success" />
        <Stat label={t("totals.pending")} value={formatDeposit(view.pending)} />
      </StatGrid>

      <OverviewSections defaultOpen="stats">
      <OverviewSection id="stats" title={t("stats.title")} bare>
        <Statistics transactions={shown} interest={view} formatDeposit={formatDeposit} />
      </OverviewSection>

      {showRates && (
        <OverviewSection id="rates" title={t("rates.title")}>
          <RateTable rates={rates} members={members} />
        </OverviewSection>
      )}

      <OverviewSection id="transactions" title={t("transactions.title")}>
        <TransactionTable transactions={shown} format={formatDeposit} members={members} totals={view} />
      </OverviewSection>

      <OverviewSection id="payouts" title={t("payouts.title")}>
        <PayoutTable interest={view} groups={groups} />
      </OverviewSection>

      {/* With one group the table would only repeat the totals above, as on Crypto and Expenses. */}
      {groupIds.length > 1 && (
        <OverviewSection id="perGroup" title={t("perGroup.title")}>
          <GroupSummaryTable interest={view} groups={groups} />
        </OverviewSection>
      )}
      </OverviewSections>
    </>
  );
}
