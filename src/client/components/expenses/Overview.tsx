import { Receipt } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import { NoRecords } from "@client/components/NoRecords";
import { useExpenses } from "@client/context/expenses";
import { CategoryTotalsTable } from "@client/components/expenses/CategoryTotalsTable";
import { GroupTotalsTable } from "@client/components/expenses/GroupTotalsTable";
import { EntryRecords, FilterTitle, useEntryFilter } from "@client/components/expenses/EntryRecords";
import { CurrencyNote, Section, Stat, StatGrid } from "@client/components/ui";
import { summarizeEntries } from "@shared/expenses";
import { useMoney } from "@client/context/currency";

// Read-only view of income and expenses, narrowed to some groups. A title says which period,
// account, category and place the records card is filtered to, and the totals above it follow the same filters. The
// general view leaves out the totals by category.
export function Overview({ groupIds, byCategory = true }: { groupIds: string[]; byCategory?: boolean }) {
  const { t } = useI18n();
  const { groups, categories, entries, isLoading } = useExpenses();
  const { base, convert, formatBaseCents } = useMoney();
  const shown = entries.filter(e => groupIds.includes(e.groupId));
  const filter = useEntryFilter(shown);
  // Nothing recorded for these groups yet (once the data has arrived): say so instead of
  // showing empty tables and zero totals.
  if (!isLoading && shown.length === 0) {
    return <NoRecords icon={Receipt} title="empty.expenses" manage="/money-flow/manage" />;
  }
  const summary = summarizeEntries(filter.records, convert, groupIds);
  // Totals are in the default currency; other currencies count at the current exchange rate.
  const otherCurrencies = filter.records.some(e => e.currency !== base);
  const perGroup = groupIds.length > 1 && (
    <Section title={t("perGroup.title")}>
      <GroupTotalsTable summary={summary} groupIds={groupIds} groups={groups} />
    </Section>
  );

  return (
    <>
      <FilterTitle filter={filter} />
      {otherCurrencies && base && <CurrencyNote base={base} unconverted={summary.unconverted} />}
      <StatGrid>
        <Stat label={t("expenses.income")} value={formatBaseCents(summary.income)} tone="success" />
        <Stat label={t("expenses.expenses")} value={formatBaseCents(summary.expenses)} tone="danger" />
        <Stat label={t("expenses.net")} value={formatBaseCents(summary.net)} tone={summary.net < 0 ? "danger" : "accent"} />
      </StatGrid>

      {byCategory ? (
        <div className="grid items-start gap-x-6 lg:grid-cols-2 [&>*]:min-w-0">
          <Section title={t("expenses.byCategory")}>
            <CategoryTotalsTable summary={summary} />
          </Section>
          {perGroup}
        </div>
      ) : (
        perGroup
      )}

      <EntryRecords entries={shown} filter={filter} />
    </>
  );
}
