import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { OverviewSection, OverviewSections } from "@client/components/OverviewSections";
import { Statistics } from "@client/components/expenses/Statistics";
import { Receipt } from "@gravity-ui/icons";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { NoRecords } from "@client/components/NoRecords";
import { useExpenses } from "@client/context/expenses";
import { GroupTotalsTable } from "@client/components/expenses/GroupTotalsTable";
import { EntryRecords, FilterTitle, useEntryFilter } from "@client/components/expenses/EntryRecords";
import { CurrencyNote, Stat, StatGrid } from "@client/components/ui";
import { summarizeEntries } from "@shared/expenses";
import { convertCents } from "@shared/currencies";
import { ALL } from "@client/components/PeriodFilter";
import { formatCents } from "@client/utils/format";
import { useMoney } from "@client/context/currency";
import { useCurrentUser } from "@client/context/auth";
import { canEdit } from "@shared/roles";
import { EditableEntryRecords } from "@client/components/expenses/EditableEntryRecords";
import { TransferRecords } from "@client/components/expenses/TransferRecords";

// Income and expenses, narrowed to some groups. Admins and contributors add, import, edit and
// delete records right in the records card, and have the transfers between accounts below it;
// viewers only look at the records. A title says which period,
// account, category and place the records card is filtered to, and the totals above it follow the same filters.
export function Overview({ groupIds }: { groupIds: string[] }) {
  const { t } = useI18n();
  const { groups, categories, entries, transfers, accounts, isLoading } = useExpenses();
  const { base, convert, formatBaseCents } = useMoney();
  // The pages pass a new list on every render; its content is what counts.
  const groupKey = groupIds.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => entries.filter(e => groupIds.includes(e.groupId)), [entries, groupKey]);
  const filter = useEntryFilter(shown);
  // Balances change with every record, so the accounts are fetched afresh here.
  useQuery({ ...queries.accounts, refetchOnMount: "always" });
  const editor = canEdit(useCurrentUser());

  // The records card brings its own card and filters.
  const recordsSection = (
    <OverviewSection id="records" title={t("transactions.title")} bare>
      {editor ? <EditableEntryRecords entries={shown} filter={filter} /> : <EntryRecords entries={shown} filter={filter} />}
    </OverviewSection>
  );
  // Transfers are neither income nor expense; editors change them here, viewers only look.
  const moved = transfers.filter(tr => groupIds.includes(tr.groupId));
  const transfersSection = (
    <OverviewSection id="transfers" title={t("transfers.title")}>
      <TransferRecords transfers={moved} />
    </OverviewSection>
  );

  // Nothing recorded for these groups yet (once the data has arrived): say so instead of
  // showing empty tables and zero totals. Editors get the tables to add the first records in;
  // viewers still see any transfers there are.
  if (!isLoading && shown.length === 0) {
    return (
      <>
        <NoRecords icon={Receipt} title="empty.expenses" />
        {(editor || moved.length > 0) && (
          <div className="mt-6">
            <OverviewSections defaultOpen={editor ? "records" : "transfers"}>
              {editor && recordsSection}
              {transfersSection}
            </OverviewSections>
          </div>
        )}
      </>
    );
  }
  const summary = summarizeEntries(filter.records, convert, groupIds);
  // Totals are in the default currency; other currencies count at the current exchange rate.
  const otherCurrencies = filter.records.some(e => e.currency !== base);
  // With one account picked and all time shown, what it holds today: its opening balance plus every
  // record and transfer (see Account.balanceCents). It takes the net's place: next to each other
  // the two would look like they should match, but the net leaves out both. A shorter period would
  // suggest a balance of that period, so then it is not shown.
  const account = filter.period.isAllTime ? accounts.find(a => a.id === filter.account) : undefined;
  // With all time shown and every account, what all of them hold today as everyday money (cash,
  // banks…) together, in the default currency; null while a currency has no exchange rate.
  const everyday = accounts.filter(a => a.purposes.includes("current"));
  const converted = everyday.map(a => convertCents(convert, a.balanceCents, a.currency));
  const allBalances =
    filter.period.isAllTime && filter.account === ALL && !converted.includes(null)
      ? converted.reduce<number>((sum, c) => sum + (c ?? 0), 0)
      : null;

  return (
    <>
      <FilterTitle filter={filter} />
      {otherCurrencies && base && <CurrencyNote base={base} unconverted={summary.unconverted} />}
      <StatGrid>
        <Stat label={t("expenses.income")} value={formatBaseCents(summary.income)} tone="success" />
        <Stat label={t("expenses.expenses")} value={formatBaseCents(summary.expenses)} tone="danger" />
        {allBalances !== null ? (
          <Stat
            label={t("overview.accountsBalance")}
            value={formatBaseCents(allBalances)}
            tone={allBalances < 0 ? "danger" : undefined}
          />
        ) : account ? (
          <Stat
            label={t("overview.accountBalance")}
            value={formatCents(account.balanceCents, account.currency)}
            tone={account.balanceCents < 0 ? "danger" : undefined}
          />
        ) : (
          <Stat label={t("expenses.net")} value={formatBaseCents(summary.net)} tone={summary.net < 0 ? "danger" : "accent"} />
        )}
      </StatGrid>

      <OverviewSections defaultOpen="stats">
        <OverviewSection id="stats" title={t("stats.title")} bare>
          <Statistics records={filter.records} summary={summary} />
        </OverviewSection>

        {groupIds.length > 1 && (
          <OverviewSection id="perGroup" title={t("perGroup.title")}>
            <GroupTotalsTable summary={summary} groupIds={groupIds} groups={groups} />
          </OverviewSection>
        )}

        {recordsSection}

        {transfersSection}
      </OverviewSections>
    </>
  );
}
