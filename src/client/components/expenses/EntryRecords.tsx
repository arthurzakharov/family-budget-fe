import { useMemo, useState, type ReactNode } from "react";
import { useI18n } from "@client/context/i18n";
import { useAccountLabel, useCategoryName, useExpenses, usePlaceName } from "@client/context/expenses";
import { Section } from "@client/components/ui";
import { ALL, FilterBar, ListTitle, SearchPicker, usePeriodFilter, usePeriodText } from "@client/components/PeriodFilter";
import { EntryTable } from "@client/components/expenses/EntryTable";
import { AccountIcon } from "@client/components/AccountIcon";
import { dayRange, entryAccount, periodRecords, type Entry } from "@shared/expenses";

// The category and place filters' value for records without one.
const NONE = "none";

// What the records card shows: the days from one to another (all time at first),
// an account (or ALL), a category and a place (each ALL, NONE or one), and the records that match,
// newest first. Kept by the page when more of it (e.g. the totals above the card) follows the same
// filters.
export type EntryFilter = ReturnType<typeof useEntryFilter>;
export function useEntryFilter(entries: Entry[]) {
  const period = usePeriodFilter(entries.map(e => e.date));
  const [account, setAccount] = useState(ALL);
  const [category, setCategory] = useState(ALL);
  const [place, setPlace] = useState(ALL);
  const { from, to } = period.range;
  // Kept while the records and filters stay the same, so the charts built from it are not redone.
  const records = useMemo(() => {
    const matching = entries.filter(
      e =>
        (account === ALL || entryAccount(e).accountId === account) &&
        (category === ALL || (e.categoryId ?? NONE) === category) &&
        (place === ALL || (e.placeId ?? NONE) === place),
    );
    return periodRecords(matching, dayRange(from, to));
  }, [entries, account, category, place, from, to]);
  return {
    period,
    account,
    setAccount,
    category,
    setCategory,
    place,
    setPlace,
    // Whether any filter differs from how the card opens, and setting them all back.
    isFiltered: period.isFiltered || account !== ALL || category !== ALL || place !== ALL,
    reset: () => {
      period.reset();
      setAccount(ALL);
      setCategory(ALL);
      setPlace(ALL);
    },
    records,
  };
}

// The filters in words: the days (null for all time), and the account's, category's and place's
// names (each null for every one).
function useFilterText({ period, account, category, place }: Pick<EntryFilter, "period" | "account" | "category" | "place">) {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const label = useAccountLabel();
  const categoryName = useCategoryName();
  const placeName = usePlaceName();
  const found = account === ALL ? undefined : accounts.find(a => a.id === account);
  return {
    period: usePeriodText(period),
    account: found ? label(found) : null,
    category: category === ALL ? null : categoryName(t, category === NONE ? null : category),
    place: place === ALL ? null : place === NONE ? t("places.noPlace") : placeName(place),
  };
}

// The page's title for what the filters show, e.g. "Money flow for 1 – 8 December 2026 · Mono".
export function useFilterTitle(filter: EntryFilter) {
  const { t } = useI18n();
  const words = useFilterText(filter);
  return [
    words.period === null ? t("overview.titleAllTime") : t("overview.title", { period: words.period }),
    words.account,
    words.category,
    words.place,
  ]
    .filter(Boolean)
    .join(" · ");
}

// A page's title over the records card, with buttons (e.g. Import and Add) on its right.
export function FilterTitle({ filter, actions }: { filter: EntryFilter; actions?: ReactNode }) {
  return <ListTitle title={useFilterTitle(filter)} actions={actions} />;
}

type Props = Omit<Parameters<typeof EntryTable>[0], "entries"> & {
  entries: Entry[];
  // The filters, when the page keeps them; otherwise the card keeps its own.
  filter?: EntryFilter;
  // Shown above the table, e.g. an error
  children?: ReactNode;
};

// The "Income and expenses" card: the records from one day to another, newest first, of one
// account, category and place, or of all. It opens on all time and on every account,
// category and place.
export function EntryRecords({ entries, filter, children, ...table }: Props) {
  const { t } = useI18n();
  const own = useEntryFilter(entries);
  const f = filter ?? own;
  const { range } = f.period;
  return (
    <Section>
      <FilterBar period={f.period} isFiltered={f.isFiltered} onReset={f.reset}>
        <AccountFilter value={f.account} onChange={f.setAccount} />
        <CategoryFilter value={f.category} entries={entries} onChange={f.setCategory} />
        <PlaceFilter value={f.place} entries={entries} onChange={f.setPlace} />
      </FilterBar>
      {children}
      {/* Other filters start on the first page with every row closed. */}
      <EntryTable
        key={`${range.from}:${range.to}:${f.account}:${f.category}:${f.place}`}
        entries={f.records}
        emptyText={t("expenses.emptyPeriod")}
        {...table}
      />
    </Section>
  );
}

// Every bank and cash account, or one of them.
function AccountFilter({ value, onChange }: { value: string; onChange: (account: string) => void }) {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const label = useAccountLabel();
  const options = [
    { id: ALL, label: t("accounts.all") },
    ...[...accounts]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(a => ({ id: a.id, label: label(a), icon: <AccountIcon account={a} /> })),
  ];
  // An account that has since been deleted shows every account again.
  const selected = options.some(o => o.id === value) ? value : ALL;
  return <SearchPicker label={t("source.label")} value={selected} options={options} onChange={onChange} />;
}

// Every category, or one of them, or the records without one. Lists the categories that can be
// picked for records, and hidden ones only while some record still has them.
function CategoryFilter({
  value,
  entries,
  onChange,
}: {
  value: string;
  entries: Entry[];
  onChange: (category: string) => void;
}) {
  const { t } = useI18n();
  const { categories } = useExpenses();
  const categoryName = useCategoryName();
  const used = new Set(entries.map(e => e.categoryId ?? NONE));
  const ofKind = (kind: "income" | "expense") =>
    categories
      .filter(c => c.kind === kind && (!c.hidden || used.has(c.id)))
      .map(c => ({ id: c.id, label: categoryName(t, c.id) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  const options = [
    { id: ALL, label: t("expenses.allCategories") },
    ...(used.has(NONE) ? [{ id: NONE, label: t("expenses.uncategorized") }] : []),
  ];
  const sections = [
    { title: t("expenses.expenses"), options: ofKind("expense") },
    { title: t("expenses.income"), options: ofKind("income") },
  ].filter(s => s.options.length > 0);
  // A category that is no longer listed shows every category again.
  const listed = [...options, ...sections.flatMap(s => s.options)];
  const selected = listed.some(o => o.id === value) ? value : ALL;
  return (
    <SearchPicker
      label={t("expenses.category")}
      value={selected}
      options={options}
      sections={sections}
      onChange={onChange}
    />
  );
}

// Every place, or one of them, or the records without one. Lists the places the records name.
function PlaceFilter({
  value,
  entries,
  onChange,
}: {
  value: string;
  entries: Entry[];
  onChange: (place: string) => void;
}) {
  const { t } = useI18n();
  const placeName = usePlaceName();
  const used = new Set(entries.map(e => e.placeId ?? NONE));
  const options = [
    { id: ALL, label: t("places.all") },
    ...(used.has(NONE) ? [{ id: NONE, label: t("places.noPlace") }] : []),
    ...[...used]
      .filter(id => id !== NONE)
      .map(id => ({ id, label: placeName(id) }))
      .filter(o => o.label !== "")
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
  // A place that is no longer listed shows every place again.
  const selected = options.some(o => o.id === value) ? value : ALL;
  return <SearchPicker label={t("places.label")} value={selected} options={options} onChange={onChange} />;
}
