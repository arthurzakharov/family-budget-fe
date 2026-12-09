import { ChartAreaStacked } from "@gravity-ui/icons";
import { TitledSection } from "@client/components/PeriodFilter";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { NoRecords } from "@client/components/NoRecords";
import { AccountIcon } from "@client/components/AccountIcon";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { SummaryTable } from "@client/components/etf/SummaryTable";
import { Stat, StatGrid } from "@client/components/ui";
import { FundsTable, useSplitDetails } from "@client/components/etf/Split";
import { nameOf } from "@client/utils/format";
import { signedAmount } from "@shared/transactions";
import type { SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

const byAccount = (tx: SavingsTransaction) => tx.accountId;
const byGroup = (tx: SavingsTransaction) => tx.groupId;

// Read-only view of ETF savings, narrowed to some groups: how much went in, per account (e.g.
// Trade Republic and WWK), per fund and per group.
export function Overview({ groupIds }: { groupIds: string[] }) {
  const { t } = useI18n();
  const { groups, members, accounts, transactions, allocations, isLoading, formatEtf } = useEtf();
  const details = useSplitDetails();
  const shown = transactions.filter(tx => groupIds.includes(tx.groupId));

  if (!isLoading && shown.length === 0) {
    return <NoRecords icon={ChartAreaStacked} title="empty.etf" manage="/etf/manage" />;
  }

  const sum = (pick: (tx: SavingsTransaction) => number) => shown.reduce((total, tx) => total + pick(tx), 0);
  const invested = sum(signedAmount);
  const thisYear = String(new Date().getFullYear());
  const investedThisYear = sum(tx => (tx.date.startsWith(thisYear) ? signedAmount(tx) : 0));
  const accountName = (id: string) => accounts.find(a => a.id === id)?.name ?? "?";
  const accountIcon = (id: string) => {
    const account = accounts.find(a => a.id === id);
    return account && <AccountIcon account={account} />;
  };
  const holders = new Set(shown.map(byAccount));

  return (
    <>
      <StatGrid>
        <Stat label={t("etf.invested")} value={formatEtf(invested)} tone="accent" />
        <Stat label={t("etf.investedThisYear", { year: thisYear })} value={formatEtf(investedThisYear)} />
        <Stat label={t("etf.transfers")} value={shown.length} />
      </StatGrid>

      {holders.size > 1 && (
        <TitledSection title={t("etf.byAccount")}>
          <SummaryTable
            label={t("etf.byAccount")}
            nameHeader={t("savings.account")}
            transactions={shown}
            keyOf={byAccount}
            nameOf={accountName}
            iconOf={accountIcon}
            format={formatEtf}
          />
        </TitledSection>
      )}

      {/* Once some transfer is split among funds. */}
      {allocations.length > 0 && (
        <TitledSection title={t("etf.byFund")}>
          <FundsTable transactions={shown} />
        </TitledSection>
      )}

      <TitledSection title={t("transactions.title")}>
        <TransactionTable
          transactions={shown}
          format={formatEtf}
          label="transactions.title"
          emptyText="etf.empty"
          members={members}
          renderDetails={details}
        />
      </TitledSection>

      {/* With one group the table would only repeat the totals above, as on the other pages. */}
      {groupIds.length > 1 && (
        <TitledSection title={t("perGroup.title")}>
          <SummaryTable
            label={t("perGroup.title")}
            nameHeader={t("transactions.group")}
            transactions={shown}
            keyOf={byGroup}
            nameOf={id => nameOf(groups, id)}
            format={formatEtf}
          />
        </TitledSection>
      )}
    </>
  );
}
