// Turns records into the rows the overview charts draw: one value per month and series.

// One point of a chart: its month (or other x), which series it belongs to, and its value.
export type ChartRow = { x: string; series: string; value: number };

// Every month from the one of `from` to the one of `to`, both in, as "YYYY-MM". Days ("YYYY-MM-DD")
// and months are both accepted. Empty when `to` is before `from`.
export function monthKeys(from: string, to: string): string[] {
  let [year, month] = from.split("-").map(Number) as [number, number];
  const [toYear, toMonth] = to.split("-").map(Number) as [number, number];
  const months: string[] = [];
  while (year < toYear || (year === toYear && month <= toMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

// The running total at the end of each month: everything dated in or before it. Amounts dated
// after the last month are left out; ones before the first count in the first.
export function cumulativeByMonth(entries: { date: string; amount: number }[], months: string[]): number[] {
  const perMonth = new Map<string, number>();
  const first = months[0];
  for (const { date, amount } of entries) {
    const month = first && date.slice(0, 7) < first ? first : date.slice(0, 7);
    perMonth.set(month, (perMonth.get(month) ?? 0) + amount);
  }
  let total = 0;
  return months.map(month => (total += perMonth.get(month) ?? 0));
}
