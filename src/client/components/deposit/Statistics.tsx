import { useMemo } from "react";
import type { DepositTransaction, InterestSummary } from "@arthurzakharov/family-budget-be-client";
import { useI18n } from "@client/context/i18n";
import { todayText } from "@client/components/form";
import { AreaChart, BarChart, CHART_COLORS, ChartSlide, ChartCarousel, useMonthLabel } from "@client/components/charts";
import { cumulativeByMonth, monthKeys, type ChartRow } from "@shared/charts";
import { signedAmount } from "@shared/transactions";

// Charts of the deposit: how the balance grew from money put in and interest, and what each payout
// brought after tax and what the tax took. Charts work in whole units, the deposit in cents.
export function Statistics({
  transactions,
  interest,
  formatDeposit,
}: {
  transactions: DepositTransaction[];
  interest: InterestSummary;
  formatDeposit: (cents: number) => string;
}) {
  const { t } = useI18n();
  const monthLabel = useMonthLabel();
  const format = useMemo(() => (n: number) => formatDeposit(Math.round(n * 100)), [formatDeposit]);
  const deposited = t("totals.netAdded");
  const afterTax = t("totals.interestAfterTax");
  const tax = t("stats.tax");

  const balance = useMemo(() => {
    const dates = transactions.map(tx => tx.date).toSorted();
    if (dates.length === 0) return [];
    const months = monthKeys(dates[0]!, todayText());
    const added = cumulativeByMonth(transactions.map(tx => ({ date: tx.date, amount: signedAmount(tx) })), months);
    const earned = cumulativeByMonth(interest.payouts.map(p => ({ date: p.date, amount: p.net })), months);
    return months.flatMap((x, i): ChartRow[] => [
      { x, series: deposited, value: added[i]! / 100 },
      { x, series: afterTax, value: earned[i]! / 100 },
    ]);
  }, [transactions, interest, deposited, afterTax]);

  const payouts = useMemo(
    () =>
      interest.payouts.flatMap((p): ChartRow[] => [
        { x: p.date.slice(0, 7), series: afterTax, value: p.net / 100 },
        { x: p.date.slice(0, 7), series: tax, value: p.tax / 100 },
      ]),
    [interest, afterTax, tax],
  );

  const balanceSeries = useMemo(
    () => [
      { label: deposited, color: CHART_COLORS.accent },
      { label: afterTax, color: CHART_COLORS.success },
    ],
    [deposited, afterTax],
  );
  const payoutSeries = useMemo(
    () => [
      { label: afterTax, color: CHART_COLORS.success },
      { label: tax, color: CHART_COLORS.muted },
    ],
    [afterTax, tax],
  );

  return (
    <ChartCarousel>
      <ChartSlide title={t("stats.balanceOverTime")}>
        <AreaChart rows={balance} series={balanceSeries} format={format} xLabel={monthLabel} ariaLabel={t("stats.balanceOverTime")} />
      </ChartSlide>
      <ChartSlide title={t("payouts.title")}>
        {payouts.length > 0 ? (
          <BarChart rows={payouts} series={payoutSeries} format={format} xLabel={monthLabel} ariaLabel={t("payouts.title")} stacked />
        ) : (
          <p className="py-6 text-center text-sm text-muted">{t("payouts.empty")}</p>
        )}
      </ChartSlide>
    </ChartCarousel>
  );
}
