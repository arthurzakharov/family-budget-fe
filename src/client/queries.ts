// Everything the app reads from family-budget-be goes through TanStack Query, so each list is
// fetched once and shared by every page that shows it. Changes made here put the server's
// answer straight into the cache instead of loading the whole list again.
import { QueryClient, queryOptions, useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { api, ApiError, request } from "@client/api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Other family members change data too, so it is refreshed now and then, but not on
      // every page visit: within 5 minutes switching pages needs no requests.
      staleTime: 5 * 60_000,
      // The backend's own answers (e.g. "not allowed") will not change on a retry; only an
      // unreachable backend (Render waking up) is worth trying again.
      retry: (failureCount, error) =>
        failureCount < 3 && (!(error instanceof ApiError) || error.code === "errors.unavailable"),
    },
  },
});

export const queries = {
  groups: queryOptions({ queryKey: ["groups"], queryFn: () => request(api.groups.$get()) }),
  members: queryOptions({ queryKey: ["members"], queryFn: () => request(api.members.$get()) }),
  // The workspace's login email
  workspace: queryOptions({ queryKey: ["workspace"], queryFn: () => request(api.auth.workspace.$get()) }),
  // Admin only
  users: queryOptions({ queryKey: ["users"], queryFn: () => request(api.users.$get()) }),

  cryptoCoins: queryOptions({ queryKey: ["crypto", "coins"], queryFn: () => request(api.crypto.coins.$get()) }),
  // Admin only: the coins some record is of. It changes with every record, so fetch it afresh where shown.
  cryptoCoinsInUse: queryOptions({
    queryKey: ["crypto", "coins", "inUse"],
    queryFn: () => request(api.crypto.coins["in-use"].$get()),
  }),
  // The workspace's last fetched coin prices. Fetching new ones costs a call to the price API,
  // so it only happens when someone presses "Update prices" (see useUpdatePrices).
  cryptoPrices: queryOptions({ queryKey: ["crypto", "prices"], queryFn: () => request(api.crypto.prices.$get()) }),
  cryptoTransactions: queryOptions({
    queryKey: ["crypto", "transactions"],
    queryFn: () => request(api.crypto.transactions.$get()),
  }),

  expenseCategories: queryOptions({
    queryKey: ["expenses", "categories"],
    queryFn: () => request(api.expenses.categories.$get()),
  }),
  // Every transaction: income and expenses (an account and the world outside) and transfers
  // between the household's accounts and their purposes.
  transactions: queryOptions({ queryKey: ["transactions"], queryFn: () => request(api.transactions.$get()) }),
  // Where money is spent or comes from, with the categories they suggest. Saving a record can add
  // a place or teach it a category, so the list is fetched again after records change.
  places: queryOptions({ queryKey: ["expenses", "places"], queryFn: () => request(api.expenses.places.$get()) }),
  plannedPayments: queryOptions({ queryKey: ["expenses", "planned"], queryFn: () => request(api.expenses.planned.$get()) }),
  // Planned payments still to come between two days; the server works them out from the
  // planned payments, so it is fetched again when they change.
  upcomingPayments: (from: string, to: string) =>
    queryOptions({
      queryKey: ["expenses", "upcoming", from, to],
      queryFn: () => request(api.expenses.planned.upcoming.$get({ query: { from, to } })),
    }),
  // The currencies the admin turned on, the default one and those in use. Whether a currency is
  // in use changes with accounts and records, so pages that show it fetch it afresh.
  currencies: queryOptions({ queryKey: ["currencies"], queryFn: () => request(api.currencies.$get()) }),
  // The workspace's last fetched exchange rates (see RatesUpdater for fetching new ones).
  exchangeRates: queryOptions({ queryKey: ["currencies", "rates"], queryFn: () => request(api.currencies.rates.$get()) }),
  // The workspace's bank and cash accounts, each saying whether a record uses it (then it cannot
  // be deleted).
  accounts: queryOptions({ queryKey: ["expenses", "accounts"], queryFn: () => request(api.expenses.accounts.$get()) }),
  // What the home screen's total wealth adds up by default; the admin sets it.
  wealth: queryOptions({ queryKey: ["wealth"], queryFn: () => request(api.wealth.$get()) }),
  // The user's own page layouts (see context/pageLayout); not for viewers. Only this user
  // changes them, so they never go stale.
  pageLayouts: queryOptions({
    queryKey: ["pageLayouts"],
    queryFn: () => request(api.preferences["page-layouts"].$get()),
    staleTime: Infinity,
  }),
  savingsGoals: queryOptions({ queryKey: ["budget", "goals"], queryFn: () => request(api.budget.goals.$get()) }),

  depositTransactions: queryOptions({
    queryKey: ["deposit", "transactions"],
    queryFn: () => request(api.deposit.transactions.$get()),
  }),
  depositRates: queryOptions({ queryKey: ["deposit", "rates"], queryFn: () => request(api.deposit.rates.$get()) }),
  // Worked out by the server from the transactions and rates, so it is fetched again when they change.
  depositInterest: queryOptions({ queryKey: ["deposit", "interest"], queryFn: () => request(api.deposit.interest.$get()) }),
  // Money put into and taken out of ETF savings: transfers to and from accounts' "etf" purpose.
  etfTransactions: queryOptions({ queryKey: ["etf", "transactions"], queryFn: () => request(api.etf.transactions.$get()) }),
  // The funds the admin lists (ISIN and name), and how transfers split among them.
  etfFunds: queryOptions({ queryKey: ["etf", "funds"], queryFn: () => request(api.etf.funds.$get()) }),
  etfAllocations: queryOptions({ queryKey: ["etf", "allocations"], queryFn: () => request(api.etf.allocations.$get()) }),
  // Money moved to and from accounts' "crypto" purpose (e.g. Revolut to Revolut X).
  cryptoTransfers: queryOptions({ queryKey: ["crypto", "transfers"], queryFn: () => request(api.crypto.transfers.$get()) }),
  // Unlinked trades and transfers of the same day and money, offered for linking.
  cryptoMatches: queryOptions({ queryKey: ["crypto", "matches"], queryFn: () => request(api.crypto.matches.$get()) }),
};

type Record = { id: string };

// `list` with `item` added, or replacing the item with the same id.
const upsert = <T extends Record>(list: T[] | undefined, item: T) =>
  list?.some(x => x.id === item.id) ? list.map(x => (x.id === item.id ? item : x)) : [...(list ?? []), item];

type Options = {
  // Other queries the server works out from this list; they are fetched again after a change.
  invalidates?: QueryKey[];
};

// What changes with a transaction besides the list: balances, the deposit and ETF savings made of
// transactions, crypto's money, its matches, trades' links (a deleted transfer unlinks them), the
// places (saving one may add a place or teach it a category) and the planned payments (marking one
// planned makes or links one; a new one like a planned payment links to it).
export const TRANSACTION_DEPENDENTS: QueryKey[] = [
  ["expenses", "accounts"],
  ["expenses", "places"],
  ["expenses", "planned"],
  ["expenses", "upcoming"],
  ["deposit"],
  ["etf"],
  ["crypto", "transfers"],
  ["crypto", "matches"],
  ["crypto", "transactions"],
];

// What changes with a crypto trade besides the list: the matches offered for linking.
export const TRADE_DEPENDENTS: QueryKey[] = [["crypto", "matches"]];

// Adds or changes one record of a cached list; the saved record replaces the cached one.
export function useSaveMutation<T extends Record, V>(
  list: { queryKey: QueryKey },
  mutationFn: (vars: V) => Promise<T>,
  { invalidates = [] }: Options = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: saved => {
      qc.setQueryData<T[]>(list.queryKey, cached => upsert(cached, saved));
      for (const queryKey of invalidates) qc.invalidateQueries({ queryKey });
    },
  });
}

// Deletes one record (by id) of a cached list.
export function useDeleteMutation<T extends Record>(
  list: { queryKey: QueryKey },
  mutationFn: (id: string) => Promise<unknown>,
  { invalidates = [] }: Options = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (_, id) => {
      qc.setQueryData<T[]>(list.queryKey, cached => cached?.filter(x => x.id !== id));
      for (const queryKey of invalidates) qc.invalidateQueries({ queryKey });
    },
  });
}

// For endpoints that answer with the whole, updated list (coins, categories, places).
export function useReplaceMutation<T, V>(
  list: { queryKey: QueryKey },
  mutationFn: (vars: V) => Promise<T>,
  { invalidates = [] }: Options = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: data => {
      qc.setQueryData<T>(list.queryKey, data);
      for (const queryKey of invalidates) qc.invalidateQueries({ queryKey });
    },
  });
}

// Shared empty list, so components that get no data yet do not re-render for a new [] each time.
export const none: never[] = [];
