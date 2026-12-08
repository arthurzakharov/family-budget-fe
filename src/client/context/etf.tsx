import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { none, queries } from "@client/queries";
import { useMoney } from "@client/context/currency";
import { formatCents } from "@client/utils/format";

// ETF savings' data, shared by all of the page's tabs: money put in and taken out (transfers to
// and from accounts' ETF purpose). Which funds it bought is not followed.
export function useEtf() {
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const accounts = useQuery(queries.accounts);
  const etfTransactions = useQuery(queries.etfTransactions);
  const { base } = useMoney();
  const transactions = etfTransactions.data ?? none;
  // Transfers are in their accounts' currency; ETF accounts share one in practice.
  const currency = transactions[0]?.currency ?? base ?? "EUR";
  const formatEtf = useCallback((cents: number) => formatCents(cents, currency), [currency]);
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading: groups.isPending || members.isPending || accounts.isPending || etfTransactions.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    accounts: accounts.data ?? none,
    // Only the transactions of groups this user may see; the server leaves out the rest.
    transactions,
    formatEtf,
  };
}
