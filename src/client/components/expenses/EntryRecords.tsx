import { useState, type ReactNode } from "react";
import { Button, ButtonGroup, Calendar, ComboBox, Dropdown, Header, Input, ListBox, Popover, type Key } from "@heroui/react";
import { Calendar as CalendarIcon, ChevronDown, FunnelXmark } from "@gravity-ui/icons";
import { parseDate } from "@internationalized/date";
import { useI18n } from "@client/context/i18n";
import { useAccountLabel, useCategoryName, useExpenses, usePlaceName } from "@client/context/expenses";
import { todayText } from "@client/components/form";
import { Section } from "@client/components/ui";
import { EntryTable } from "@client/components/expenses/EntryTable";
import { dayRange, periodRecords } from "@shared/expenses";
import type { ExpenseEntry } from "@arthurzakharov/family-budget-be-client";

// The account, category and place filters' value for "every one".
const ALL = "all";
// The category and place filters' value for records without one.
const NONE = "none";

// Days from one to another, both in, as "YYYY-MM-DD".
type DayRange = { from: string; to: string };
const sameRange = (a: DayRange, b: DayRange) => a.from === b.from && a.to === b.to;

// The ranges the jump button goes to. All time runs from the oldest record to today (or to the
// newest record, should one be dated later).
type Jump = "today" | "month" | "all";
const jumpLabels: Record<Jump, string> = { today: "period.today", month: "month.this", all: "period.allTime" };
function jumpRanges(entries: ExpenseEntry[]): Record<Jump, DayRange> {
  const today = todayText();
  const dates = entries.map(e => e.date).sort();
  const newest = dates.at(-1);
  return {
    today: { from: today, to: today },
    month: { from: `${today.slice(0, 7)}-01`, to: today },
    all: { from: dates[0] ?? today, to: newest && newest > today ? newest : today },
  };
}

// What the records card shows: the days from one to another (this month up to today at first),
// an account (or ALL), a category and a place (each ALL, NONE or one), and the records that match,
// newest first. Kept by the page when more of it (e.g. the totals above the card) follows the same
// filters.
export type EntryFilter = ReturnType<typeof useEntryFilter>;
export function useEntryFilter(entries: ExpenseEntry[]) {
  const ranges = jumpRanges(entries);
  const [range, setRange] = useState<DayRange>(ranges.month);
  const [account, setAccount] = useState(ALL);
  const [category, setCategory] = useState(ALL);
  const [place, setPlace] = useState(ALL);
  // Where the jump button goes (see JumpButton).
  const [jump, setJump] = useState<Jump>("month");
  const matching = entries.filter(
    e =>
      (account === ALL || e.accountId === account) &&
      (category === ALL || (e.categoryId ?? NONE) === category) &&
      (place === ALL || (e.placeId ?? NONE) === place),
  );
  return {
    range,
    setRange,
    // The ranges of the jump button, and picking one of them (which also goes there).
    ranges,
    jump,
    goTo: (to: Jump) => {
      setJump(to);
      setRange(ranges[to]);
    },
    isAllTime: sameRange(range, ranges.all),
    account,
    setAccount,
    category,
    setCategory,
    place,
    setPlace,
    // Whether any filter differs from how the card opens, and setting them all back.
    isFiltered:
      !sameRange(range, ranges.month) || account !== ALL || category !== ALL || place !== ALL || jump !== "month",
    reset: () => {
      setRange(ranges.month);
      setAccount(ALL);
      setCategory(ALL);
      setPlace(ALL);
      setJump("month");
    },
    records: periodRecords(matching, dayRange(range.from, range.to)),
  };
}

// The filters in words: the days, e.g. "8 May 2026" or "3 – 15 May 2026" (null for all time), and
// the account's, category's and place's names (each null for every one).
function useFilterText({
  range,
  isAllTime,
  account,
  category,
  place,
}: Pick<EntryFilter, "range" | "isAllTime" | "account" | "category" | "place">) {
  const { t, language } = useI18n();
  const { accounts } = useExpenses();
  const label = useAccountLabel();
  const categoryName = useCategoryName();
  const placeName = usePlaceName();
  const days = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" });
  const found = account === ALL ? undefined : accounts.find(a => a.id === account);
  return {
    period: isAllTime ? null : days.formatRange(toDate(range.from), toDate(range.to)),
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
  const title = useFilterTitle(filter);
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const toDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

type Props = Omit<Parameters<typeof EntryTable>[0], "entries"> & {
  entries: ExpenseEntry[];
  // The filters, when the page keeps them; otherwise the card keeps its own.
  filter?: EntryFilter;
  // Shown above the table, e.g. an error
  children?: ReactNode;
};

// The "Income and expenses" card: the records from one day to another, newest first, of one
// account, category and place, or of all. It opens on this month up to today and on every account,
// category and place.
export function EntryRecords({ entries, filter, children, ...table }: Props) {
  const { t } = useI18n();
  const own = useEntryFilter(entries);
  const f = filter ?? own;
  const { range, setRange } = f;
  // Picking one end keeps the other, unless they would cross: then both become the picked day.
  const pickFrom = (from: string) => setRange({ from, to: range.to < from ? from : range.to });
  const pickTo = (to: string) => setRange({ from: range.from > to ? to : range.from, to });
  return (
    <Section>
      {/* The filters stay on one line on the left (scrolling sideways when the card is narrow);
          resetting them is on the right. */}
      <div className="mb-4 flex items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto p-1 [&>*]:shrink-0">
          <AccountFilter value={f.account} onChange={f.setAccount} />
          <CategoryFilter value={f.category} entries={entries} onChange={f.setCategory} />
          <PlaceFilter value={f.place} entries={entries} onChange={f.setPlace} />
          <DayField label={t("period.from")} value={range.from} onChange={pickFrom} />
          <span aria-hidden className="text-muted">
            –
          </span>
          <DayField label={t("period.to")} value={range.to} onChange={pickTo} />
          <JumpButton filter={f} />
        </div>
        <Button
          isIconOnly
          variant="ghost"
          className="shrink-0"
          aria-label={t("filters.reset")}
          isDisabled={!f.isFiltered}
          onPress={f.reset}
        >
          <FunnelXmark className="size-4" />
        </Button>
      </div>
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

// Goes to today, this month (up to today) or all time: the button goes to the one picked last
// (this month at first), the arrow next to it picks another and goes there. Which one it is is
// kept with the filters, so resetting them sets it back to this month.
function JumpButton({ filter: { jump, goTo, ranges, range } }: { filter: EntryFilter }) {
  const { t } = useI18n();
  return (
    <ButtonGroup variant="secondary">
      <Button isDisabled={sameRange(range, ranges[jump])} onPress={() => goTo(jump)}>
        {t(jumpLabels[jump])}
      </Button>
      <Dropdown>
        {/* A Button of the group (not Dropdown.Trigger), so it is drawn as part of it. */}
        <Button isIconOnly aria-label={t("period.jumpTo")}>
          <ChevronDown className="size-4" />
        </Button>
        <Dropdown.Popover placement="bottom end">
          <Dropdown.Menu
            aria-label={t("period.jumpTo")}
            selectionMode="single"
            selectedKeys={[jump]}
            onAction={key => goTo(key as Jump)}
          >
            {(Object.keys(jumpLabels) as Jump[]).map(key => (
              <Dropdown.Item key={key} id={key} textValue={t(jumpLabels[key])}>
                {t(jumpLabels[key])}
                <Dropdown.ItemIndicator />
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    </ButtonGroup>
  );
}

// Every bank and cash account, or one of them.
function AccountFilter({ value, onChange }: { value: string; onChange: (account: string) => void }) {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const label = useAccountLabel();
  const options = [
    { id: ALL, label: t("accounts.all") },
    ...[...accounts].sort((a, b) => a.name.localeCompare(b.name)).map(a => ({ id: a.id, label: label(a) })),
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
  entries: ExpenseEntry[];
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
  entries: ExpenseEntry[];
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

// A day ("YYYY-MM-DD"): a button showing the day that opens a calendar. The label is for screen
// readers; the fields' order (from, then to) says which is which.
function DayField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const { language } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const text = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric" }).format(toDate(value));
  return (
    <Popover isOpen={isOpen} onOpenChange={setOpen}>
      <Button variant="secondary" aria-label={`${label}: ${text}`} className="gap-2">
        <span>{text}</span>
        <CalendarIcon className="size-4 shrink-0 text-muted" />
      </Button>
      <Popover.Content placement="bottom end" className="w-72">
        <Popover.Dialog aria-label={label} className="p-3">
          <Calendar
            aria-label={label}
            value={parseDate(value)}
            onChange={date => {
              onChange(date.toString());
              setOpen(false);
            }}
          >
            <Calendar.Header>
              <Calendar.YearPickerTrigger>
                <Calendar.YearPickerTriggerHeading />
                <Calendar.YearPickerTriggerIndicator />
              </Calendar.YearPickerTrigger>
              <Calendar.NavButton slot="previous" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>{day => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
              <Calendar.GridBody>{date => <Calendar.Cell date={date} />}</Calendar.GridBody>
            </Calendar.Grid>
            <Calendar.YearPickerGrid>
              <Calendar.YearPickerGridBody>{({ year }) => <Calendar.YearPickerCell year={year} />}</Calendar.YearPickerGridBody>
            </Calendar.YearPickerGrid>
          </Calendar>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

type Option = { id: string; label: string };

const optionItem = (o: Option) => (
  <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
    {o.label}
    <ListBox.ItemIndicator />
  </ListBox.Item>
);

// A small select without a visible label, for a card's header, that can be typed in to narrow the
// list down. Focusing it opens the whole list; leaving it without picking one keeps the value it had.
function SearchPicker({
  label,
  value,
  options,
  sections = [],
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  sections?: { title: string; options: Option[] }[];
  onChange: (value: string) => void;
}) {
  return (
    <ComboBox
      aria-label={label}
      className="w-44"
      variant="secondary"
      menuTrigger="focus"
      selectedKey={value}
      onSelectionChange={(key: Key | null) => key != null && onChange(String(key))}
    >
      <ComboBox.InputGroup>
        {/* The current name is selected on focus, so typing replaces it. */}
        <Input variant="secondary" onFocus={e => e.currentTarget.select()} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox>
          {options.map(optionItem)}
          {sections.map(section => (
            <ListBox.Section key={section.title}>
              <Header>{section.title}</Header>
              {section.options.map(optionItem)}
            </ListBox.Section>
          ))}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}
