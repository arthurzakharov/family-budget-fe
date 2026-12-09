import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, request } from "@client/api";
import { none, queries, useReplaceMutation } from "@client/queries";
import { converter } from "@shared/currencies";
import { useMoney } from "@client/context/currency";
import { formatCents } from "@client/utils/format";

// ETF savings' data, shared by all of the page's tabs: money put in and taken out (transfers to
// and from accounts' ETF purpose), and how they split among the funds the admin lists.
export function useEtf() {
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const accounts = useQuery(queries.accounts);
  const etfTransactions = useQuery(queries.etfTransactions);
  const etfFunds = useQuery(queries.etfFunds);
  const etfAllocations = useQuery(queries.etfAllocations);
  const { base, rates } = useMoney();
  const transactions = etfTransactions.data ?? none;
  // Transfers are in their accounts' currency; ETF accounts share one in practice.
  const currency = transactions[0]?.currency ?? base ?? "EUR";
  const formatEtf = useCallback((cents: number) => formatCents(cents, currency), [currency]);
  // Fund prices may be quoted in another currency (e.g. a London listing in dollars).
  const toEtf = useMemo(() => converter(currency, rates?.rates ?? {}), [currency, rates]);
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading:
      groups.isPending ||
      members.isPending ||
      accounts.isPending ||
      etfTransactions.isPending ||
      etfFunds.isPending ||
      etfAllocations.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    accounts: accounts.data ?? none,
    // Only the transactions of groups this user may see; the server leaves out the rest.
    transactions,
    // The funds the admin lists, and how transfers split among them
    funds: etfFunds.data ?? none,
    allocations: etfAllocations.data ?? none,
    formatEtf,
    // An amount in some currency, in the ETF transfers' currency; null without a rate
    toEtf,
  };
}

// "Update prices": fetches the funds' current prices (the server asks Yahoo Finance at most once
// a minute) and puts the funds it answers with in place.
export function useUpdateEtfPrices() {
  return useReplaceMutation(queries.etfFunds, () => request(api.etf.prices.$post()));
}
