import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { none, queries } from "@client/queries";
import { useMoney } from "@client/context/currency";
import { formatCents } from "@client/utils/format";
import type { InterestSummary } from "@arthurzakharov/family-budget-be-client";

const noInterest: InterestSummary = { balance: 0, payouts: [], gross: 0, tax: 0, net: 0, pending: 0, byGroup: {} };

// The deposit's data, shared by all of its tabs. Each list comes from the query cache, so
// switching tabs (or coming back to the page) needs no new requests.
export function useDeposit() {
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const depositTransactions = useQuery(queries.depositTransactions);
  const depositRates = useQuery(queries.depositRates);
  const depositInterest = useQuery(queries.depositInterest);
  const { base } = useMoney();
  const transactions = depositTransactions.data ?? none;
  // The whole deposit is in one currency: the default one when it got its first transaction.
  const currency = transactions[0]?.currency ?? base ?? "EUR";
  const formatDeposit = useCallback((cents: number) => formatCents(cents, currency), [currency]);
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading: groups.isPending || members.isPending || depositTransactions.isPending || depositRates.isPending || depositInterest.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    // Only the transactions of groups this user may see; the server leaves out the rest.
    transactions,
    currency,
    formatDeposit,
    rates: depositRates.data ?? none,
    // Worked out by the server on the whole deposit, narrowed to the user's groups
    interest: depositInterest.data ?? noInterest,
  };
}
