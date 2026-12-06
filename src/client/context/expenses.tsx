import { useQuery } from "@tanstack/react-query";
import { none, queries } from "@client/queries";
import { DEFAULT_CURRENCY } from "@shared/currencies";
import type { Account, CurrencyCode, TransferSide } from "@arthurzakharov/family-budget-be-client";

const defaultCurrencies: CurrencyCode[] = [DEFAULT_CURRENCY];

// The expenses page's data, shared by all of its tabs. Each list comes from the query cache, so
// switching tabs (or coming back to the page) needs no new requests.
export function useExpenses() {
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const expenseCategories = useQuery(queries.expenseCategories);
  const expenseEntries = useQuery(queries.expenseEntries);
  const accounts = useQuery(queries.accounts);
  const currencies = useQuery(queries.currencies);
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading:
      groups.isPending ||
      members.isPending ||
      expenseCategories.isPending ||
      expenseEntries.isPending ||
      accounts.isPending ||
      currencies.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    // All categories, hidden ones too, so old records still show their category's name
    categories: expenseCategories.data ?? none,
    // Only the records of groups this user may see; the server leaves out the rest.
    entries: expenseEntries.data ?? none,
    // Bank and cash accounts
    accounts: accounts.data ?? none,
    // The currencies that are on, in list order
    currencies: currencies.data ?? defaultCurrencies,
  };
}

// A category's name: built-in ones are translated, custom ones are shown as the admin typed them.
export function useCategoryName() {
  const { categories } = useExpenses();
  return (t: (key: string) => string, id: string) => {
    const category = categories.find(c => c.id === id);
    if (!category) return "?";
    return category.name ?? t(`category.${category.id}`);
  };
}

// A transfer side's name: its account's, or "Crypto" or "Deposit".
export function useTransferSideName() {
  const accountName = useAccountName();
  return (t: (key: string) => string, side: TransferSide, accountId: string | null) =>
    accountId === null ? t(`transferSide.${side}`) : accountName(accountId);
}

// The name of the account a record's money came from or went to.
export function useAccountName() {
  const { accounts } = useExpenses();
  return (accountId: string) => accounts.find(a => a.id === accountId)?.name ?? "?";
}

// An account's name for pickers and tables, with its currency once there is more than one
// currency around, e.g. "Mono · UAH".
export function useAccountLabel() {
  const { accounts, currencies } = useExpenses();
  const several = currencies.length > 1 || accounts.some(a => a.currency !== DEFAULT_CURRENCY);
  return (account: Account) => (several ? `${account.name} · ${account.currency}` : account.name);
}

// Where a record's money came from or went to: its bank or cash account's name.
export function useSourceName() {
  const accountName = useAccountName();
  return (record: { accountId: string }) => accountName(record.accountId);
}
