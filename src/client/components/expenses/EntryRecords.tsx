import { useState, type ReactNode } from "react";
import { Button, ListBox, Select, type Key } from "@heroui/react";
import { useI18n } from "@client/context/i18n";
import { todayText } from "@client/components/form";
import { Section } from "@client/components/ui";
import { EntryTable } from "@client/components/expenses/EntryTable";
import { monthRecords, recordYears } from "@shared/expenses";
import type { ExpenseEntry } from "@arthurzakharov/family-budget-be-client";

type Props = Omit<Parameters<typeof EntryTable>[0], "entries"> & {
  entries: ExpenseEntry[];
  // More buttons, right of the month picker (e.g. Import and Add)
  actions?: ReactNode;
  // Shown above the table, e.g. an error
  children?: ReactNode;
};

const thisMonth = () => todayText().slice(0, 7);

// The "Income and expenses" card: the records of one month, newest first. It opens on this month;
// the year and month pickers in its header go back to any month since the oldest record.
export function EntryRecords({ entries, actions, children, ...table }: Props) {
  const { t } = useI18n();
  const [month, setMonth] = useState(thisMonth);
  return (
    <Section
      title={t("expenses.records")}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker month={month} years={recordYears(entries, thisMonth())} onChange={setMonth} />
          {actions}
        </div>
      }
    >
      {children}
      {/* A new month starts on its first page with every row closed. */}
      <EntryTable key={month} entries={monthRecords(entries, month)} emptyText={t("expenses.emptyMonth")} {...table} />
    </Section>
  );
}

// A year, a month of it and a button back to this month. `month` is "YYYY-MM".
function MonthPicker({ month, years, onChange }: { month: string; years: number[]; onChange: (month: string) => void }) {
  const { t, language } = useI18n();
  const [year, monthNumber] = month.split("-");
  const names = new Intl.DateTimeFormat(language, { month: "long" });
  const monthName = (m: number) => {
    const name = names.format(new Date(2000, m - 1, 1));
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));

  return (
    <>
      <Picker
        label={t("month.year")}
        className="w-28"
        value={year!}
        options={years.map(y => ({ id: String(y), label: String(y) }))}
        onChange={y => onChange(`${y}-${monthNumber}`)}
      />
      <Picker
        label={t("month.month")}
        className="w-36"
        value={monthNumber!}
        options={months.map(m => ({ id: m, label: monthName(Number(m)) }))}
        onChange={m => onChange(`${year}-${m}`)}
      />
      <Button variant="secondary" isDisabled={month === thisMonth()} onPress={() => onChange(thisMonth())}>
        {t("month.this")}
      </Button>
    </>
  );
}

// A small select without a visible label, for a card's header.
function Picker({
  label,
  className,
  value,
  options,
  onChange,
}: {
  label: string;
  className: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select
      aria-label={label}
      className={className}
      variant="secondary"
      value={value}
      onChange={(key: Key | Key[] | null) => key != null && onChange(String(key))}
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map(o => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
              {o.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
