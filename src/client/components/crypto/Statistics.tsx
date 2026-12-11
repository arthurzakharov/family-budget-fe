import { useMemo } from "react";
import type { CryptoTransaction } from "@arthurzakharov/family-budget-be-client";
import { useI18n } from "@client/context/i18n";
import { useMoney } from "@client/context/currency";
import { todayText } from "@client/components/form";
import { AreaChart, BarChart, CHART_COLORS, ChartSlide, ChartCarousel, useMonthLabel } from "@client/components/charts";
import { cumulativeByMonth, monthKeys, type ChartRow } from "@shared/charts";
import { signedMoney, type CryptoSummary } from "@shared/crypto";

// Charts of the crypto: the money put in over time, and per coin what went in against what it is
// worth now. Amounts are in the default currency.
export function Statistics({ transactions, summary }: { transactions: CryptoTransaction[]; summary: CryptoSummary }) {
  const { t } = useI18n();
  const { convert, formatBase } = useMoney();
  const monthLabel = useMonthLabel();
  const added = t("crypto.added");
  const value = t("crypto.value");

  const overTime = useMemo(() => {
    const dates = transactions.map(tx => tx.date).toSorted();
    if (dates.length === 0) return [];
    const months = monthKeys(dates[0]!, todayText());
    // Trades in a currency without an exchange rate are left out, as in the totals.
    const entries = transactions.flatMap(tx => {
      const amount = convert(signedMoney(tx), tx.currency);
      return amount === null ? [] : [{ date: tx.date, amount }];
    });
    const totals = cumulativeByMonth(entries, months);
    return months.map((x, i): ChartRow => ({ x, series: added, value: totals[i]! }));
  }, [transactions, convert, added]);

  const perCoin = useMemo(
    () =>
      Object.entries(summary.byCoin)
        // Coins all sold or sent, with nothing put in either, would only show empty bars.
        .filter(([, h]) => h.added !== 0 || h.value !== 0)
        .toSorted(([, a], [, b]) => b.value - a.value)
        .flatMap(([coin, h]): ChartRow[] => [
          { x: coin, series: added, value: h.added },
          { x: coin, series: value, value: h.value },
        ]),
    [summary, added, value],
  );

  const addedSeries = useMemo(() => [{ label: added, color: CHART_COLORS.accent }], [added]);
  const coinSeries = useMemo(
    () => [
      { label: added, color: CHART_COLORS.muted },
      { label: value, color: CHART_COLORS.accent },
    ],
    [added, value],
  );

  return (
    <ChartCarousel>
      <ChartSlide title={t("stats.addedOverTime")}>
        <AreaChart rows={overTime} series={addedSeries} format={formatBase} xLabel={monthLabel} ariaLabel={t("stats.addedOverTime")} />
      </ChartSlide>
      <ChartSlide title={t("stats.perCoin")}>
        <BarChart rows={perCoin} series={coinSeries} format={formatBase} ariaLabel={t("stats.perCoin")} />
      </ChartSlide>
    </ChartCarousel>
  );
}
