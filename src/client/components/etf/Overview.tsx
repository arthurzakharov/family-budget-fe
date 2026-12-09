import { ChartAreaStacked } from "@gravity-ui/icons";
import { TitledSection } from "@client/components/PeriodFilter";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { NoRecords } from "@client/components/NoRecords";
import { AccountIcon } from "@client/components/AccountIcon";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { SummaryTable } from "@client/components/etf/SummaryTable";
import { Stat, StatGrid } from "@client/components/ui";
import { FundsTable, useFundValues, useSplitDetails } from "@client/components/etf/Split";
import { PricesError, PricesUpdater } from "@client/components/crypto/PricesUpdater";
import { useUpdateEtfPrices } from "@client/context/etf";
import { nameOf } from "@client/utils/format";
import { signedAmount } from "@shared/transactions";
import type { SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

const byAccount = (tx: SavingsTransaction) => tx.accountId;
const byGroup = (tx: SavingsTransaction) => tx.groupId;

// Read-only view of ETF savings, narrowed to some groups: how much went in, per account (e.g.
// Trade Republic and WWK), per fund and per group.
export function Overview({ groupIds }: { groupIds: string[] }) {
  const { t } = useI18n();
  const { groups, members, accounts, transactions, funds, allocations, isLoading, formatEtf } = useEtf();
  const details = useSplitDetails();
  // "Update prices" in the funds' header; its error shows in the funds' body.
  const updatePrices = useUpdateEtfPrices();
  const shown = transactions.filter(tx => groupIds.includes(tx.groupId));
  const values = useFundValues(shown);
  // The latest price any fund has; prices are fetched for all funds at once.
  const pricesFetchedAt = funds.reduce<string | null>(
    (latest, f) => (f.priceFetchedAt && (!latest || f.priceFetchedAt > latest) ? f.priceFetchedAt : latest),
    null,
  );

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
      {values.valued > 0 ? (
        // Value and gain over the funds with units and a price; the rest is not counted.
        <StatGrid four>
          <Stat label={t("etf.invested")} value={formatEtf(invested)} />
          <Stat label={t("etf.value")} value={formatEtf(values.valueCents)} tone="accent" />
          <Stat
            label={t("etf.gain")}
            value={formatEtf(values.valueCents - values.investedValued)}
            tone={values.valueCents >= values.investedValued ? "success" : "danger"}
          />
          <Stat label={t("etf.investedThisYear", { year: thisYear })} value={formatEtf(investedThisYear)} />
        </StatGrid>
      ) : (
        <StatGrid>
          <Stat label={t("etf.invested")} value={formatEtf(invested)} tone="accent" />
          <Stat label={t("etf.investedThisYear", { year: thisYear })} value={formatEtf(investedThisYear)} />
          <Stat label={t("etf.transfers")} value={shown.length} />
        </StatGrid>
      )}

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
        <TitledSection
          title={t("etf.byFund")}
          actions={<PricesUpdater update={updatePrices} pricesFetchedAt={pricesFetchedAt} />}
        >
          <PricesError update={updatePrices} />
          {values.rows.some(r => r.id !== "left" && r.units === null) && (
            <p className="mb-3 text-sm text-muted">{t("etf.unitsMissing")}</p>
          )}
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
