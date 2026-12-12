import { useMemo } from "react";
import { Vault } from "@gravity-ui/icons";
import { OverviewSection, OverviewSections } from "@client/components/OverviewSections";
import { Statistics } from "@client/components/deposit/Statistics";
import { useI18n } from "@client/context/i18n";
import { NoRecords } from "@client/components/NoRecords";
import { useDeposit } from "@client/context/deposit";
import { useCurrentUser } from "@client/context/auth";
import { RateRecords } from "@client/components/deposit/RateRecords";
import { SavingsRecords } from "@client/components/savings/SavingsRecords";
import { RateTable } from "@client/components/deposit/RateTable";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { PayoutTable } from "@client/components/deposit/PayoutTable";
import { GroupSummaryTable } from "@client/components/deposit/GroupSummaryTable";
import { Stat, StatGrid } from "@client/components/ui";
import { forGroups } from "@shared/interest";
import { canEdit } from "@shared/roles";

type Props = {
  // The groups whose money is shown
  groupIds: string[];
  // Rates apply to the whole deposit, so only General lists them.
  showRates?: boolean;
};

// The deposit, narrowed to some groups. Admins and contributors add, edit and delete rates and
// transactions right in their tables; viewers only look.
export function Overview({ groupIds, showRates = false }: Props) {
  const { t } = useI18n();
  const { groups, members, transactions, rates, interest, isLoading, formatDeposit } = useDeposit();
  // The pages pass a new list on every render; its content is what counts.
  const groupKey = groupIds.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => transactions.filter(tx => groupIds.includes(tx.groupId)), [transactions, groupKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => forGroups(interest, groupIds), [interest, groupKey]);

  const editor = canEdit(useCurrentUser());

  // The deposit's rates, on General only. Editors change them there: their buttons sit above the
  // card, as everywhere (the editable parts bring their own card).
  const ratesSection = showRates && (
    <OverviewSection id="rates" title={t("rates.title")} bare={editor}>
      {editor ? <RateRecords /> : <RateTable rates={rates} members={members} />}
    </OverviewSection>
  );

  // Transactions are transfers to and from accounts' deposit, so they show under Money flow's transfers too.
  const transactionsSection = (
    <OverviewSection id="transactions" title={t("transactions.title")} bare={editor}>
      {editor ? (
        <SavingsRecords
          purpose="deposit"
          transactions={shown}
          format={formatDeposit}
          emptyText="transactions.empty"
          totals={view}
        />
      ) : (
        <TransactionTable transactions={shown} format={formatDeposit} members={members} totals={view} />
      )}
    </OverviewSection>
  );

  // No transactions for these groups yet (once the data has arrived): say so instead of
  // showing empty tables and zero totals. Rates are added before the first transaction, so they
  // stay in sight (once there are any); editors get the tables to add the first records in.
  if (!isLoading && shown.length === 0) {
    return (
      <>
        <NoRecords icon={Vault} title="empty.deposit" />
        {(editor || rates.length > 0) && (
          <div className="mt-6">
            <OverviewSections page="deposit">
              {ratesSection}
              {editor && transactionsSection}
            </OverviewSections>
          </div>
        )}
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

      <OverviewSections page="deposit">
      <OverviewSection id="stats" title={t("stats.title")} bare>
        <Statistics transactions={shown} interest={view} formatDeposit={formatDeposit} />
      </OverviewSection>

      {ratesSection}

      {transactionsSection}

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
