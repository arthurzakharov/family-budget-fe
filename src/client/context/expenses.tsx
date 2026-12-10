import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { none, queries } from "@client/queries";
import { useI18n, type Language } from "@client/context/i18n";
import { isEntry } from "@shared/expenses";
import type {
  Account,
  AccountPurpose,
  Category,
  CategoryKind,
  Place,
  Transaction,
} from "@arthurzakharov/family-budget-be-client";

// A category's name in `language`: built-in ones are translated; a custom one shows the admin's
// name in that language, or in another one when it has none there.
export function categoryLabel(category: Category, t: (key: string) => string, language: Language) {
  if (category.names === null) return t(`category.${category.id}`);
  return category.names[language] ?? category.names.en ?? category.names.ru ?? "?";
}

// The catch-all categories stay at the end of the alphabetical lists.
const LAST = new Set(["otherExpense", "otherIncome"]);

// Categories in alphabetical order of their names in `language`, the "Other" ones last.
function sortCategories(categories: Category[], t: (key: string) => string, language: Language) {
  return categories
    .map(c => ({ c, label: categoryLabel(c, t, language) }))
    .toSorted(
      (a, b) =>
        Number(LAST.has(a.c.id)) - Number(LAST.has(b.c.id)) ||
        a.label.localeCompare(b.label, language, { sensitivity: "base" }),
    )
    .map(({ c }) => c);
}

// Kept outside the hook, so the query keeps each picked list until the transactions change.
const pickEntries = (list: Transaction[]) => list.filter(isEntry);
const pickTransfers = (list: Transaction[]) => list.filter(t => t.kind === "transfer");

// The expenses page's data, shared by all of its tabs. Each list comes from the query cache, so
// switching tabs (or coming back to the page) needs no new requests.
export function useExpenses() {
  const { t, language } = useI18n();
  const groups = useQuery(queries.groups);
  const members = useQuery(queries.members);
  const expenseCategories = useQuery(queries.expenseCategories);
  const transactions = useQuery(queries.transactions);
  const entries = useQuery({ ...queries.transactions, select: pickEntries });
  const transfers = useQuery({ ...queries.transactions, select: pickTransfers });
  const accounts = useQuery(queries.accounts);
  const currencies = useQuery(queries.currencies);
  const places = useQuery(queries.places);
  // `t` changes every render; the names only change with the language (or hot-reloaded texts).
  const sortedCategories = useMemo(
    () => sortCategories(expenseCategories.data ?? none, t, language),
    [expenseCategories.data, language],
  );
  return {
    // Some of the data has not arrived yet (e.g. while the backend wakes up)
    isLoading:
      groups.isPending ||
      members.isPending ||
      expenseCategories.isPending ||
      transactions.isPending ||
      accounts.isPending ||
      currencies.isPending ||
      places.isPending,
    groups: groups.data ?? none,
    members: members.data ?? none,
    // All categories, hidden ones too, so old records still show their category's name; in
    // alphabetical order of their names in the current language ("Other" last)
    categories: sortedCategories,
    // Only the records of groups this user may see; the server leaves out the rest.
    transactions: transactions.data ?? none,
    // Of them, income and expenses (each between an account and a place)…
    entries: entries.data ?? none,
    // …and transfers between the household's accounts and their purposes.
    transfers: transfers.data ?? none,
    transactionsError: transactions.error,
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

// A category's name in the current language (see `categoryLabel`). A record without a category
// (null, or "" in summaries) shows "No category".
export function useCategoryName() {
  const { categories } = useExpenses();
  const { language } = useI18n();
  return (t: (key: string) => string, id: string | null) => {
    if (id === null || id === "") return t("expenses.uncategorized");
    const category = categories.find(c => c.id === id);
    if (!category) return "?";
    return categoryLabel(category, t, language);
  };
}

// A side's name: the place (or "Outside" without one) for the world outside, or its account's name, with the purpose when it
// says something (anything but everyday money, or an account with several purposes), e.g.
// "Trade Republic · ETF".
export function useSideName() {
  const { accounts, places } = useExpenses();
  return (
    t: (key: string) => string,
    accountId: string | null,
    purpose: AccountPurpose | null,
    // The world outside's side: its place, when it names one
    placeId: string | null = null,
    // The purpose as a letter or two, e.g. "D" for the deposit, for tight table columns
    short = false,
  ) => {
    if (accountId === null) return places.find(p => p.id === placeId)?.name ?? t("transfers.outside");
    const account = accounts.find(a => a.id === accountId);
    if (!account) return "?";
    return purpose && (purpose !== "current" || account.purposes.length > 1)
      ? `${account.name} · ${t(`${short ? "purposeShort" : "purpose"}.${purpose}`)}`
      : account.name;
  };
}

// An account's name for pickers and tables, with its currency once there is more than one
// currency around, e.g. "Mono · UAH".
export function useAccountLabel() {
  const { accounts, currencies } = useExpenses();
  const several = currencies.length > 1 || new Set(accounts.map(a => a.currency)).size > 1;
  return (account: Account) => (several ? `${account.name} · ${account.currency}` : account.name);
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

