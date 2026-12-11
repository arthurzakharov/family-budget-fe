import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, request } from "@client/api";
import { none, queries, useReplaceMutation } from "@client/queries";
import { latestPrices } from "@shared/crypto";
import { useMoney } from "@client/context/currency";
import { formatCents } from "@client/utils/format";

// The crypto page's data, shared by all of its tabs. Each list comes from the query cache, so
// switching tabs (or coming back to the page) needs no new requests.
export function useCrypto() {
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const cryptoCoins = useQuery(queries.cryptoCoins);
  const cryptoTransactions = useQuery(queries.cryptoTransactions);
  const cryptoPrices = useQuery(queries.cryptoPrices);
  const cryptoTransfers = useQuery(queries.cryptoTransfers);
  const { base, convert } = useMoney();
  const transfers = cryptoTransfers.data ?? none;
  // Transfers are in their accounts' currency; crypto accounts share one in practice.
  const currency = transfers[0]?.currency ?? base ?? "EUR";
  const formatTransfer = useCallback((cents: number) => formatCents(cents, currency), [currency]);
  // Fetched prices are in the default currency of the day they were fetched; once the admin
  // picks another default, they count at the exchange rate until fetched again.
  const fetched = cryptoPrices.data;
  // Only the records of groups this user may see; the server leaves out the rest.
  const transactions = cryptoTransactions.data ?? none;
  // Kept while its inputs stay the same, so the totals and charts built from it are not redone.
  const prices = useMemo(() => {
    const fetchedPrices: Record<string, number> = {};
    for (const [coin, price] of Object.entries(fetched?.prices ?? {})) {
      const converted = fetched?.currency ? convert(price, fetched.currency) : null;
      if (converted !== null) fetchedPrices[coin] = converted;
    }
    return { ...latestPrices(transactions, convert), ...fetchedPrices };
  }, [fetched, transactions, convert]);
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading:
      groups.isPending ||
      members.isPending ||
      cryptoCoins.isPending ||
      cryptoTransactions.isPending ||
      cryptoPrices.isPending ||
      cryptoTransfers.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    // Coins the admin has made available for new records
    coins: cryptoCoins.data ?? none,
    transactions,
    // Money moved to and from accounts' crypto (e.g. Revolut to Revolut X), seen from crypto's side
    transfers,
    formatTransfer,
    // What each coin is worth now in the default currency: its last fetched price, or else the
    // price it was last traded at.
    prices,
    // When the prices were last fetched (ISO 8601); null if never
    pricesFetchedAt: cryptoPrices.data?.fetchedAt ?? null,
  };
}

// Fetches current prices for the coins the admin made available. The backend asks the price API
// at most once a minute and keeps the answer for everyone in the workspace.
export function useUpdatePrices() {
  return useReplaceMutation(queries.cryptoPrices, () => request(api.crypto.prices.$post()));
}
