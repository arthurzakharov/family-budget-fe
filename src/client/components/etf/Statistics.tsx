import { useMemo } from "react";
import type { SavingsTransaction } from "@arthurzakharov/family-budget-be-client";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { todayText } from "@client/components/form";
import { useFundTotals } from "@client/components/etf/Split";
import { AreaChart, BarChart, CHART_COLORS, ChartSlide, ChartCarousel, RankChart, useMonthLabel } from "@client/components/charts";
import { cumulativeByMonth, monthKeys, type ChartRow } from "@shared/charts";
import { signedAmount } from "@shared/transactions";

// Charts of the ETF savings: what is invested over time, what went in each year and, once transfers
// are split among funds, how much is in each. Charts work in whole units, the savings in cents.
export function Statistics({ transactions }: { transactions: SavingsTransaction[] }) {
  const { t } = useI18n();
  const { allocations, formatEtf } = useEtf();
  const monthLabel = useMonthLabel();
  const funds = useFundTotals(transactions);
  const format = useMemo(() => (n: number) => formatEtf(Math.round(n * 100)), [formatEtf]);
  const invested = t("etf.invested");

  const overTime = useMemo(() => {
    const dates = transactions.map(tx => tx.date).toSorted();
    if (dates.length === 0) return [];
    const months = monthKeys(dates[0]!, todayText());
    const totals = cumulativeByMonth(transactions.map(tx => ({ date: tx.date, amount: signedAmount(tx) })), months);
    return months.map((x, i): ChartRow => ({ x, series: invested, value: totals[i]! / 100 }));
  }, [transactions, invested]);

  const perYear = useMemo(() => {
    const byYear = new Map<string, number>();
    for (const tx of transactions) byYear.set(tx.date.slice(0, 4), (byYear.get(tx.date.slice(0, 4)) ?? 0) + signedAmount(tx));
    return [...byYear.keys()].toSorted().map((x): ChartRow => ({ x, series: invested, value: byYear.get(x)! / 100 }));
  }, [transactions, invested]);

  const byFund = useMemo(
    () => funds.map(f => ({ name: f.name, value: f.cents / 100 })).toSorted((a, b) => b.value - a.value),
    [funds],
  );

  const series = useMemo(() => [{ label: invested, color: CHART_COLORS.accent }], [invested]);

  return (
    <ChartCarousel>
      <ChartSlide title={t("stats.investedOverTime")}>
        <AreaChart rows={overTime} series={series} format={format} xLabel={monthLabel} ariaLabel={t("stats.investedOverTime")} />
      </ChartSlide>
      <ChartSlide title={t("stats.investedPerYear")}>
        <BarChart rows={perYear} series={series} format={format} ariaLabel={t("stats.investedPerYear")} />
      </ChartSlide>
      {/* Once some transfer is split among funds, as the table. */}
      {allocations.length > 0 && byFund.length > 0 && (
        <ChartSlide title={t("etf.byFund")}>
          <RankChart rows={byFund} color={CHART_COLORS.accent} format={format} ariaLabel={t("etf.byFund")} />
        </ChartSlide>
      )}
    </ChartCarousel>
  );
}
