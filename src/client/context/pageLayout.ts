// How each money page lays out its foldable sections (their order, which ones are hidden, whether
// several can be open at once, and whether the first one starts open), and the pages' own order
// and which of them are hidden. Kept on the server per user, so it follows them to every device.
// Anyone can change theirs, viewers too.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorCode, request } from "@client/api";
import { queries } from "@client/queries";
import { notify } from "@client/utils/notify";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import type { LayoutPage, PageLayout as SavedLayout, PageLayouts } from "@arthurzakharov/family-budget-be-client";

// Each page's sections, in their default order, with their titles. A page shows only those that
// apply (e.g. rates on the deposit's General tab, the per-group table with several groups).
export const PAGE_SECTIONS = {
  crypto: [
    { id: "stats", label: "stats.title" },
    { id: "holdings", label: "crypto.holdings" },
    { id: "perGroup", label: "perGroup.title" },
    { id: "transactions", label: "transactions.title" },
    { id: "exchange", label: "crypto.exchange" },
  ],
  deposit: [
    { id: "stats", label: "stats.title" },
    { id: "rates", label: "rates.title" },
    { id: "transactions", label: "transactions.title" },
    { id: "payouts", label: "payouts.title" },
    { id: "perGroup", label: "perGroup.title" },
  ],
  etf: [
    { id: "stats", label: "stats.title" },
    { id: "byAccount", label: "etf.byAccount" },
    { id: "byFund", label: "etf.byFund" },
    { id: "transactions", label: "transactions.title" },
    { id: "perGroup", label: "perGroup.title" },
  ],
  moneyFlow: [
    { id: "stats", label: "stats.title" },
    { id: "perGroup", label: "perGroup.title" },
    { id: "records", label: "transactions.title" },
    { id: "transfers", label: "transfers.title" },
  ],
  budget: [
    { id: "free", label: "budget.free" },
    { id: "upcoming", label: "budget.upcoming" },
    { id: "setAside", label: "budget.setAside" },
  ],
} as const satisfies Record<LayoutPage, readonly { id: string; label: TranslationKey }[]>;

export type PageId = keyof typeof PAGE_SECTIONS;
// The pages in their default order (as in the menu)
export const PAGES = Object.keys(PAGE_SECTIONS) as PageId[];

// The pages' order and the hidden ones
export type PagesLayout = { order: PageId[]; hidden: PageId[] };

// Saved, completed with the defaults: pages it leaves out go after it, in the default order.
function completePages(saved: Partial<PagesLayout> | undefined): PagesLayout {
  const order = Array.isArray(saved?.order) ? saved.order.filter(page => PAGES.includes(page)) : [];
  const hidden = Array.isArray(saved?.hidden) ? saved.hidden.filter(page => PAGES.includes(page)) : [];
  return { order: [...new Set([...order, ...PAGES])], hidden: [...new Set(hidden)] };
}

// As saved, with `hidden` always there (layouts saved before sections could be hidden lack it).
export type PageLayout = SavedLayout & { hidden: string[] };

const defaultLayout = (page: PageId): PageLayout => ({
  order: PAGE_SECTIONS[page].map(s => s.id),
  multiple: false,
  firstOpen: true,
  hidden: [],
});

// A saved layout, completed with the defaults: sections added since it was saved go at the end,
// ones that no longer exist are dropped.
function complete(page: PageId, saved: Partial<PageLayout> | undefined): PageLayout {
  const base = defaultLayout(page);
  const known = base.order;
  const order = Array.isArray(saved?.order) ? saved.order.filter(id => known.includes(id)) : [];
  const hidden = Array.isArray(saved?.hidden) ? saved.hidden.filter(id => known.includes(id)) : [];
  return {
    order: [...new Set([...order, ...known])],
    hidden: [...new Set(hidden)],
    multiple: typeof saved?.multiple === "boolean" ? saved.multiple : base.multiple,
    firstOpen: typeof saved?.firstOpen === "boolean" ? saved.firstOpen : base.firstOpen,
  };
}

// Every change is sent at once (the whole set replaces the saved one), and the cache has it at
// once too, so moving a section feels instant. Saves run one after another, in the order made.
function useSaveLayouts() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { queryKey } = queries.pageLayouts;
  return useMutation({
    scope: { id: "pageLayouts" },
    mutationFn: (layouts: PageLayouts) => request(api.preferences["page-layouts"].$put({ json: layouts })),
    onMutate: (layouts: PageLayouts) => {
      qc.setQueryData<PageLayouts>(queryKey, layouts);
    },
    // Back to what the server has.
    onError: error => {
      notify.failed(t("pageSettings.saveFailed"), t(errorCode(error) ?? "errors.unknown"));
      return qc.invalidateQueries({ queryKey });
    },
  });
}

// The current user's layouts, whether they have arrived,
// and a way to change one page's or put it back to the defaults.
export function usePageLayouts() {
  const qc = useQueryClient();
  const query = useQuery(queries.pageLayouts);
  const save = useSaveLayouts();
  const layouts: PageLayouts = query.data ?? {};
  // The latest layouts, including changes still on their way to the server
  const current = () => qc.getQueryData<PageLayouts>(queries.pageLayouts.queryKey) ?? {};
  return {
    // A failed fetch leaves the defaults.
    isReady: query.isFetched,
    layoutOf: (page: PageId) => complete(page, layouts[page]),
    update: (page: PageId, change: Partial<PageLayout>) =>
      save.mutate({
        ...current(),
        [page]: { ...complete(page, current()[page]), ...change },
      }),
    reset: (page: PageId) => {
      const { [page]: _, ...rest } = current();
      save.mutate(rest);
    },
    isDefault: (page: PageId) => JSON.stringify(complete(page, layouts[page])) === JSON.stringify(defaultLayout(page)),
    pages: completePages(layouts.pages),
    updatePages: (change: Partial<PagesLayout>) =>
      save.mutate({ ...current(), pages: { ...completePages(current().pages), ...change } }),
  };
}

// Whether the user hid the page (left out of the menu and the home page, and not reachable).
export const isPageHidden = (layouts: PageLayouts, page: PageId) => completePages(layouts.pages).hidden.includes(page);

// The pages in the current user's order, without those they hid.
export function useShownPages(): PageId[] {
  const { pages } = usePageLayouts();
  return pages.order.filter(page => !pages.hidden.includes(page));
}

// One page's layout as the current user set it, and whether theirs has arrived.
export function usePageLayout(page: PageId): {
  layout: PageLayout;
  isReady: boolean;
} {
  const { layoutOf, isReady } = usePageLayouts();
  return { layout: layoutOf(page), isReady };
}
