import { useQuery } from "@tanstack/react-query";
import { none, queries } from "@client/queries";
import type { Account, AccountPurpose, Category, CategoryKind, Place } from "@arthurzakharov/family-budget-be-client";

// The expenses page's data, shared by all of its tabs. Each list comes from the query cache, so
// switching tabs (or coming back to the page) needs no new requests.
export function useExpenses() {
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const expenseCategories = useQuery(queries.expenseCategories);
  const expenseEntries = useQuery(queries.expenseEntries);
  const accounts = useQuery(queries.accounts);
  const currencies = useQuery(queries.currencies);
  const places = useQuery(queries.places);
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading:
      groups.isPending ||
      members.isPending ||
      expenseCategories.isPending ||
      expenseEntries.isPending ||
      accounts.isPending ||
      currencies.isPending ||
      places.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    // All categories, hidden ones too, so old records still show their category's name
    categories: expenseCategories.data ?? none,
    // Only the records of groups this user may see; the server leaves out the rest.
    entries: expenseEntries.data ?? none,
    // Bank and cash accounts
    accounts: accounts.data ?? none,
    // Where money is spent or comes from, by name
    places: places.data ?? none,
    // The currencies that are on, in list order
    currencies: currencies.data?.enabled ?? none,
    // The default currency; null while none is on
    defaultCurrency: currencies.data?.default ?? null,
  };
}

// A category's name: built-in ones are translated, custom ones are shown as the admin typed them.
// A record without a category (null, or "" in summaries) shows "No category".
export function useCategoryName() {
  const { categories } = useExpenses();
  return (t: (key: string) => string, id: string | null) => {
    if (id === null || id === "") return t("expenses.uncategorized");
    const category = categories.find(c => c.id === id);
    if (!category) return "?";
    return category.name ?? t(`category.${category.id}`);
  };
}

// A transfer side's name: "Outside the books", or its account's name, with the purpose when it
// says something (anything but everyday money, or an account with several purposes), e.g.
// "Trade Republic · ETF".
export function useSideName() {
  const { accounts } = useExpenses();
  return (t: (key: string) => string, accountId: string | null, purpose: AccountPurpose | null) => {
    if (accountId === null) return t("transfers.outside");
    const account = accounts.find(a => a.id === accountId);
    if (!account) return "?";
    return purpose && (purpose !== "current" || account.purposes.length > 1)
      ? `${account.name} · ${t(`purpose.${purpose}`)}`
      : account.name;
  };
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
  const several = currencies.length > 1 || new Set(accounts.map(a => a.currency)).size > 1;
  return (account: Account) => (several ? `${account.name} · ${account.currency}` : account.name);
}

// Where a record's money came from or went to: its bank or cash account's name.
export function useSourceName() {
  const accountName = useAccountName();
  return (record: { accountId: string }) => accountName(record.accountId);
}

// The name of a record's place; "" for none.
export function usePlaceName() {
  const { places } = useExpenses();
  return (placeId: string | null) => places.find(p => p.id === placeId)?.name ?? "";
}

// The place with this name (in any case, ignoring spaces around it), if there is one.
export const findPlace = (places: Place[], name: string) => {
  const wanted = name.trim().toLowerCase();
  return wanted === "" ? undefined : places.find(p => p.name.toLowerCase() === wanted);
};

// The category a place suggests for records of `kind`, if it is still one that can be picked.
export function suggestedCategory(place: Place | undefined, kind: CategoryKind, categories: Category[]) {
  const id = kind === "expense" ? place?.expenseCategoryId : place?.incomeCategoryId;
  return categories.find(c => c.id === id && c.kind === kind && !c.hidden)?.id;
}
