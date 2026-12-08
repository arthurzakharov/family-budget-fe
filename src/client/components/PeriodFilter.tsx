import { useState, type ReactNode } from "react";
import { Button, ButtonGroup, Calendar, ComboBox, Dropdown, Header, Input, ListBox, Popover, type Key } from "@heroui/react";
import { Calendar as CalendarIcon, ChevronDown, FunnelXmark } from "@gravity-ui/icons";
import { parseDate } from "@internationalized/date";
import { useI18n } from "@client/context/i18n";
import { todayText } from "@client/components/form";
import { Section } from "@client/components/ui";

// Filters shared by the record lists (income and expenses, transfers): the days from one to
// another with a button that jumps to today, this month or all time, and small searchable selects.

// A select filter's value for "every one".
export const ALL = "all";

// Days from one to another, both in, as "YYYY-MM-DD".
type DayRange = { from: string; to: string };
const sameRange = (a: DayRange, b: DayRange) => a.from === b.from && a.to === b.to;

// The ranges the jump button goes to. All time runs from the oldest record to today (or to the
// newest record, should one be dated later).
type Jump = "today" | "month" | "all";
const jumpLabels: Record<Jump, string> = { today: "period.today", month: "month.this", all: "period.allTime" };
function jumpRanges(dates: string[]): Record<Jump, DayRange> {
  const today = todayText();
  const sorted = dates.toSorted();
  const newest = sorted.at(-1);
  return {
    today: { from: today, to: today },
    month: { from: `${today.slice(0, 7)}-01`, to: today },
    all: { from: sorted[0] ?? today, to: newest && newest > today ? newest : today },
  };
}

// The days a list shows, of records dated `dates`: all time at first. Kept by the page when more
// of it (e.g. the title) follows the same days. Until days are picked by hand, the range follows
// the jump button's choice, so all time grows as records arrive (they load after the page opens).
export type PeriodFilter = ReturnType<typeof usePeriodFilter>;
const DEFAULT_JUMP: Jump = "all";
export function usePeriodFilter(dates: string[]) {
  const ranges = jumpRanges(dates);
  // Days picked by hand; null while the range is the jump's.
  const [picked, setPicked] = useState<DayRange | null>(null);
  // Where the jump button goes (see JumpButton).
  const [jump, setJump] = useState<Jump>(DEFAULT_JUMP);
  const range = picked ?? ranges[jump];
  return {
    range,
    setRange: setPicked,
    // The ranges of the jump button, and picking one of them (which also goes there).
    ranges,
    jump,
    goTo: (to: Jump) => {
      setJump(to);
      setPicked(null);
    },
    isAllTime: sameRange(range, ranges.all),
    // Whether a day is in the range.
    includes: (date: string) => range.from <= date && date <= range.to,
    // Whether the days differ from how the list opens (all time), and setting them back.
    isFiltered: picked !== null || jump !== DEFAULT_JUMP,
    reset: () => {
      setPicked(null);
      setJump(DEFAULT_JUMP);
    },
  };
}

// The days in words, e.g. "8 May 2026" or "3 – 15 May 2026"; null for all time.
export function usePeriodText({ range, isAllTime }: Pick<PeriodFilter, "range" | "isAllTime">): string | null {
  const { language } = useI18n();
  const days = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" });
  return isAllTime ? null : days.formatRange(toDate(range.from), toDate(range.to));
}

// A page's title over a records card, with buttons (e.g. Import and Add) on its right.
export function ListTitle({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// A card with its title (and any buttons) above it rather than inside, as on every list.
export function TitledSection({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <ListTitle title={title} actions={actions} />
      <Section>{children}</Section>
    </>
  );
}

// A card's filter bar: `children` (the selects), then the days and the jump button, on one line on
// the left (scrolling sideways when the card is narrow); resetting them all is on the right.
export function FilterBar({
  period,
  isFiltered,
  onReset,
  children,
}: {
  period: PeriodFilter;
  isFiltered: boolean;
  onReset: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const { range, setRange } = period;
  // Picking one end keeps the other, unless they would cross: then both become the picked day.
  const pickFrom = (from: string) => setRange({ from, to: range.to < from ? from : range.to });
  const pickTo = (to: string) => setRange({ from: range.from > to ? to : range.from, to });
  return (
    <div className="mb-4 flex items-center gap-4">
      <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto p-1 [&>*]:shrink-0">
        {children}
        <DayField label={t("period.from")} value={range.from} onChange={pickFrom} />
        <span aria-hidden className="text-muted">
          –
        </span>
        <DayField label={t("period.to")} value={range.to} onChange={pickTo} />
        <JumpButton period={period} />
      </div>
      <Button
        isIconOnly
        variant="ghost"
        className="shrink-0"
        aria-label={t("filters.reset")}
        isDisabled={!isFiltered}
        onPress={onReset}
      >
        <FunnelXmark className="size-4" />
      </Button>
    </div>
  );
}

export const toDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

// Goes to today, this month (up to today) or all time: the button goes to the one picked last
// (all time at first), the arrow next to it picks another and goes there. Which one it is is
// kept with the filters, so resetting them sets it back to all time.
function JumpButton({ period: { jump, goTo, ranges, range } }: { period: PeriodFilter }) {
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

// `icon` (e.g. an account's) goes before the label in the list; the field itself shows the label.
export type Option = { id: string; label: string; icon?: ReactNode };

const optionItem = (o: Option) => (
  <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
    {o.icon ? (
      <span className="inline-flex items-center gap-1.5">
        {o.icon}
        {o.label}
      </span>
    ) : (
      o.label
    )}
    <ListBox.ItemIndicator />
  </ListBox.Item>
);

// A small select without a visible label, for a card's header, that can be typed in to narrow the
// list down. Focusing it opens the whole list; leaving it without picking one keeps the value it had.
export function SearchPicker({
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
