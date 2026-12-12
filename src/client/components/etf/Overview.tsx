import { useMemo, useState } from "react";
import { ChartAreaStacked, ChartPie } from "@gravity-ui/icons";
import { OverviewSection, OverviewSections } from "@client/components/OverviewSections";
import { Statistics } from "@client/components/etf/Statistics";
import { useI18n } from "@client/context/i18n";
import { useEtf, useUpdateEtfPrices } from "@client/context/etf";
import { PricesCard, PricesError } from "@client/components/crypto/PricesUpdater";
import { NoRecords } from "@client/components/NoRecords";
import { AccountIcon } from "@client/components/AccountIcon";
import { TransactionTable } from "@client/components/deposit/TransactionTable";
import { SummaryTable } from "@client/components/etf/SummaryTable";
import { Stat, StatGrid } from "@client/components/ui";
import { FundsTable, SplitForm, useSplitDetails, useSplitTone } from "@client/components/etf/Split";
import { FormModal } from "@client/components/form";
import { SavingsRecords } from "@client/components/savings/SavingsRecords";
import { useCurrentUser } from "@client/context/auth";
import { canEdit } from "@shared/roles";
import { nameOf } from "@client/utils/format";
import { signedAmount } from "@shared/transactions";
import type { SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

const byAccount = (tx: SavingsTransaction) => tx.accountId;
const byGroup = (tx: SavingsTransaction) => tx.groupId;

// ETF savings, narrowed to some groups: how much went in, per account (e.g. Trade Republic and
// WWK), per fund and per group. Admins and contributors add, edit, delete and split transfers
// right in the transactions table; viewers only look.
export function Overview({ groupIds }: { groupIds: string[] }) {
  const { t } = useI18n();
  const { groups, members, accounts, transactions, funds, allocations, isLoading, formatEtf } = useEtf();
  const updatePrices = useUpdateEtfPrices();
  // The latest price any fund has; prices are fetched for all funds at once.
  const pricesFetchedAt = funds.reduce<string | null>(
    (latest, f) => (f.priceFetchedAt && (!latest || f.priceFetchedAt > latest) ? f.priceFetchedAt : latest),
    null,
  );
  const details = useSplitDetails();
  // The pages pass a new list on every render; its content is what counts.
  const groupKey = groupIds.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => transactions.filter(tx => groupIds.includes(tx.groupId)), [transactions, groupKey]);

  const editor = canEdit(useCurrentUser());

  // Money put into and taken out of ETFs: transfers to and from accounts' ETF purpose, so they
  // show under Money flow's transfers too. Editors can split each among the funds the admin lists.
  const transactionsSection = (
    <OverviewSection id="transactions" title={t("transactions.title")} bare={editor}>
      {editor ? (
        <EditableTransactions transactions={shown} />
      ) : (
        <TransactionTable
          transactions={shown}
          format={formatEtf}
          label="transactions.title"
          emptyText="etf.empty"
          members={members}
          renderDetails={details}
        />
      )}
    </OverviewSection>
  );

  // Nothing yet: editors get the table to add the first transfer in.
  if (!isLoading && shown.length === 0) {
    return (
      <>
        <NoRecords icon={ChartAreaStacked} title="empty.etf" />
        {editor && (
          <div className="mt-6">
            <OverviewSections page="etf">{transactionsSection}</OverviewSections>
          </div>
        )}
      </>
    );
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
      <PricesError update={updatePrices} />
      {/* The funds' prices can be updated from beside the totals, once the admin lists funds. */}
      <StatGrid four={funds.length > 0}>
        <Stat label={t("etf.invested")} value={formatEtf(invested)} tone="accent" />
        <Stat label={t("etf.investedThisYear", { year: thisYear })} value={formatEtf(investedThisYear)} />
        <Stat label={t("etf.transfers")} value={shown.length} />
        {funds.length > 0 && <PricesCard update={updatePrices} pricesFetchedAt={pricesFetchedAt} />}
      </StatGrid>

      <OverviewSections page="etf">
        <OverviewSection id="stats" title={t("stats.title")} bare>
          <Statistics transactions={shown} />
        </OverviewSection>

        {holders.size > 1 && (
          <OverviewSection id="byAccount" title={t("etf.byAccount")}>
            <SummaryTable
              label={t("etf.byAccount")}
              nameHeader={t("savings.account")}
              transactions={shown}
              keyOf={byAccount}
              nameOf={accountName}
              iconOf={accountIcon}
              format={formatEtf}
            />
          </OverviewSection>
        )}

        {/* Once some transfer is split among funds. */}
        {allocations.length > 0 && (
          <OverviewSection id="byFund" title={t("etf.byFund")}>
            <FundsTable transactions={shown} />
          </OverviewSection>
        )}

        {transactionsSection}

        {/* With one group the table would only repeat the totals above, as on the other pages. */}
        {groupIds.length > 1 && (
          <OverviewSection id="perGroup" title={t("perGroup.title")}>
            <SummaryTable
              label={t("perGroup.title")}
              nameHeader={t("transactions.group")}
              transactions={shown}
              keyOf={byGroup}
              nameOf={id => nameOf(groups, id)}
              format={formatEtf}
            />
          </OverviewSection>
        )}
      </OverviewSections>
    </>
  );
}

// The transfers with adding, editing and deleting, and a button on each to split it among the
// funds: green once it is, orange while it still needs it.
function EditableTransactions({ transactions }: { transactions: SavingsTransaction[] }) {
  const { t } = useI18n();
  const { formatEtf } = useEtf();
  const details = useSplitDetails();
  const tone = useSplitTone();
  // The transfer being split among funds
  const [splitting, setSplitting] = useState<SavingsTransaction | null>(null);
  return (
    <>
      <SavingsRecords
        purpose="etf"
        transactions={transactions}
        format={formatEtf}
        emptyText="etf.empty"
        onSplit={setSplitting}
        renderDetails={details}
        splitTone={tone}
      />
      <FormModal
        isOpen={splitting !== null}
        onOpenChange={isOpen => !isOpen && setSplitting(null)}
        title={t("etf.split")}
        icon={<ChartPie className="size-5" />}
        size="sm"
      >
        {splitting && <SplitForm transaction={splitting} onDone={() => setSplitting(null)} />}
      </FormModal>
    </>
  );
}
