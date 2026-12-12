// How each money page lays out its foldable sections: their order, which ones are hidden, whether
// several can be open at once, and whether the first one starts open. Kept on the server per user, so it follows them to
// every device. Viewers can't change it and get the defaults.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorCode, request } from "@client/api";
import { queries } from "@client/queries";
import { notify } from "@client/utils/notify";
import { useCurrentUser } from "@client/context/auth";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import { canEdit } from "@shared/roles";
import type {
  LayoutPage,
  PageLayout as SavedLayout,
  PageLayouts,
} from "@arthurzakharov/family-budget-be-client";

// Each page's sections, in their default order, with their titles. A page shows only those that
// apply (e.g. rates on the deposit's General tab, the per-group table with several groups).
export const PAGE_SECTIONS = {
  moneyFlow: [
    { id: "stats", label: "stats.title" },
    { id: "perGroup", label: "perGroup.title" },
    { id: "records", label: "transactions.title" },
    { id: "transfers", label: "transfers.title" },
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
  crypto: [
    { id: "stats", label: "stats.title" },
    { id: "holdings", label: "crypto.holdings" },
    { id: "perGroup", label: "perGroup.title" },
    { id: "transactions", label: "transactions.title" },
    { id: "exchange", label: "crypto.exchange" },
  ],
} as const satisfies Record<
  LayoutPage,
  readonly { id: string; label: TranslationKey }[]
>;

export type PageId = keyof typeof PAGE_SECTIONS;
export const PAGES = Object.keys(PAGE_SECTIONS) as PageId[];

// As saved, with `hidden` always there (layouts saved before sections could be hidden lack it).
export type PageLayout = SavedLayout & { hidden: string[] };

const defaultLayout = (page: PageId): PageLayout => ({
  order: PAGE_SECTIONS[page].map((s) => s.id),
  multiple: false,
  firstOpen: true,
  hidden: [],
});

// A saved layout, completed with the defaults: sections added since it was saved go at the end,
// ones that no longer exist are dropped.
function complete(
  page: PageId,
  saved: Partial<PageLayout> | undefined,
): PageLayout {
  const base = defaultLayout(page);
  const known = base.order;
  const order = Array.isArray(saved?.order)
    ? saved.order.filter((id) => known.includes(id))
    : [];
  const hidden = Array.isArray(saved?.hidden)
    ? saved.hidden.filter((id) => known.includes(id))
    : [];
  return {
    order: [...new Set([...order, ...known])],
    hidden: [...new Set(hidden)],
    multiple:
      typeof saved?.multiple === "boolean" ? saved.multiple : base.multiple,
    firstOpen:
      typeof saved?.firstOpen === "boolean" ? saved.firstOpen : base.firstOpen,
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
    mutationFn: (layouts: PageLayouts) =>
      request(api.preferences["page-layouts"].$put({ json: layouts })),
    onMutate: (layouts: PageLayouts) => {
      qc.setQueryData<PageLayouts>(queryKey, layouts);
    },
    // Back to what the server has.
    onError: (error) => {
      notify.failed(
        t("pageSettings.saveFailed"),
        t(errorCode(error) ?? "errors.unknown"),
      );
      return qc.invalidateQueries({ queryKey });
    },
  });
}

// The current user's layouts (none for viewers, who don't fetch them), whether they have arrived,
// and a way to change one page's or put it back to the defaults.
export function usePageLayouts() {
  const editor = canEdit(useCurrentUser());
  const qc = useQueryClient();
  const query = useQuery({ ...queries.pageLayouts, enabled: editor });
  const save = useSaveLayouts();
  const layouts: PageLayouts = query.data ?? {};
  // The latest layouts, including changes still on their way to the server
  const current = () =>
    qc.getQueryData<PageLayouts>(queries.pageLayouts.queryKey) ?? {};
  return {
    // Viewers have nothing to wait for; a failed fetch leaves the defaults.
    isReady: !editor || query.isFetched,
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
    isDefault: (page: PageId) =>
      JSON.stringify(complete(page, layouts[page])) ===
      JSON.stringify(defaultLayout(page)),
  };
}

// One page's layout as it applies to the current user (viewers always get the defaults), and
// whether the user's own has arrived.
export function usePageLayout(page: PageId): {
  layout: PageLayout;
  isReady: boolean;
} {
  const editor = canEdit(useCurrentUser());
  const { layoutOf, isReady } = usePageLayouts();
  return { layout: editor ? layoutOf(page) : defaultLayout(page), isReady };
}
