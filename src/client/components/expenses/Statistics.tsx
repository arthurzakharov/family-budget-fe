import { useMemo } from "react";
import { useI18n } from "@client/context/i18n";
import { useMoney } from "@client/context/currency";
import { useCategoryName } from "@client/context/expenses";
import { BarChart, CHART_COLORS, ChartSlide, ChartCarousel, RankChart, useMonthLabel } from "@client/components/charts";
import { monthKeys, type ChartRow } from "@shared/charts";
import { convertCents } from "@shared/currencies";
import type { Entry, EntrySummary } from "@shared/expenses";

// The categories the expenses chart names; the rest are added up as "Other".
const TOP_CATEGORIES = 8;

// Charts of income and expenses, of the records the page's filters show (as the totals above):
// both per month, and where the money went by category. In the default currency.
export function Statistics({ records, summary }: { records: Entry[]; summary: EntrySummary }) {
  const { t } = useI18n();
  const { convert, formatBase } = useMoney();
  const categoryName = useCategoryName();
  const monthLabel = useMonthLabel();
  const income = t("expenses.income");
  const expenses = t("expenses.expenses");

  const perMonth = useMemo(() => {
    const dates = records.map(e => e.date).toSorted();
    if (dates.length === 0) return [];
    const totals = new Map<string, { income: number; expenses: number }>();
    for (const e of records) {
      // Records in a currency without an exchange rate are left out, as in the totals.
      const cents = convertCents(convert, e.amountCents, e.currency);
      if (cents === null) continue;
      const month = totals.get(e.date.slice(0, 7)) ?? { income: 0, expenses: 0 };
      if (e.kind === "income") month.income += cents;
      else month.expenses += cents;
      totals.set(e.date.slice(0, 7), month);
    }
    return monthKeys(dates[0]!, dates.at(-1)!).flatMap((x): ChartRow[] => [
      { x, series: income, value: (totals.get(x)?.income ?? 0) / 100 },
      { x, series: expenses, value: (totals.get(x)?.expenses ?? 0) / 100 },
    ]);
  }, [records, convert, income, expenses]);

  // categoryName is a new function on every render; the category names only change with the language.
  const ranked = Object.entries(summary.byCategory.expense)
    .map(([id, cents]) => ({ name: categoryName(t, id), value: cents / 100 }))
    .toSorted((a, b) => b.value - a.value);
  const rankedKey = JSON.stringify(ranked);
  const byCategory = useMemo(() => {
    const top = ranked.slice(0, TOP_CATEGORIES);
    const rest = ranked.slice(TOP_CATEGORIES).reduce((sum, c) => sum + c.value, 0);
    return rest > 0 ? [...top, { name: t("stats.other"), value: rest }] : top;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankedKey]);

  const series = useMemo(
    () => [
      { label: income, color: CHART_COLORS.success },
      { label: expenses, color: CHART_COLORS.danger },
    ],
    [income, expenses],
  );

  return (
    <ChartCarousel>
      <ChartSlide title={t("stats.perMonth")}>
        <BarChart rows={perMonth} series={series} format={formatBase} xLabel={monthLabel} ariaLabel={t("stats.perMonth")} />
      </ChartSlide>
      <ChartSlide title={t("stats.expensesByCategory")}>
        {byCategory.length > 0 ? (
          <RankChart rows={byCategory} color={CHART_COLORS.danger} format={formatBase} ariaLabel={t("stats.expensesByCategory")} />
        ) : (
          <p className="py-6 text-center text-sm text-muted">{t("stats.noExpenses")}</p>
        )}
      </ChartSlide>
    </ChartCarousel>
  );
}
