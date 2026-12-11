import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, request } from "@client/api";
import { queries, useReplaceMutation } from "@client/queries";
import { converter } from "@shared/currencies";
import { formatAmount } from "@client/utils/format";
import type { CurrencySettings } from "@arthurzakharov/family-budget-be-client";

const noCurrencies: CurrencySettings = { enabled: [], default: null, inUse: [] };

// The workspace's currencies and how money turns into the default one, which totals, crypto
// prices and savings goals are in.
export function useMoney() {
  const settings = useQuery(queries.currencies);
  const rates = useQuery(queries.exchangeRates);
  const current = settings.data ?? noCurrencies;
  const base = current.default;
  // Kept while the currency and rates stay the same, so charts built from them are not rebuilt.
  const convert = useMemo(() => converter(base, rates.data?.rates ?? {}), [base, rates.data]);
  const formatters = useMemo(
    () => ({
      formatBase: (amount: number) => formatAmount(amount, base ?? "EUR"),
      formatBaseCents: (cents: number) => formatAmount(cents / 100, base ?? "EUR"),
    }),
    [base],
  );
  return {
    isLoading: settings.isPending,
    settings: current,
    // The default currency; null while the admin has turned none on
    base,
    rates: rates.data,
    convert,
    // An amount in the default currency (cents: see formatBaseCents)
    ...formatters,
  };
}

// Rates older than this are fetched again when the app opens; the backend keeps them for an hour.
const RATES_STALE_MS = 60 * 60_000;

// Fetches exchange rates once the workspace has more than one currency and its rates are old or
// missing, so totals can turn other currencies into the default one. Renders nothing.
export function RatesUpdater() {
  const { settings, rates } = useMoney();
  const update = useReplaceMutation(queries.exchangeRates, () => request(api.currencies.rates.$post()));
  const fetchedAt = rates?.fetchedAt;
  const stale =
    rates !== undefined && (fetchedAt === null || Date.now() - new Date(fetchedAt ?? 0).getTime() > RATES_STALE_MS);
  const needed = settings.enabled.length > 1 && stale;
  const { mutate, isIdle } = update;
  useEffect(() => {
    // Once per app start; a failure simply leaves the old rates.
    if (needed && isIdle) mutate(undefined);
  }, [needed, isIdle, mutate]);
  return null;
}
