import type { ReactNode } from "react";
import { Tabs } from "@heroui/react";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import type { CategoryKind } from "@arthurzakharov/family-budget-be-client";

// A list split by kind: expenses, income, and those that are both.
export type KindTab = CategoryKind | "both";

const TABS: KindTab[] = ["expense", "income", "both"];

const labels: Record<KindTab, TranslationKey> = {
  expense: "expenses.tabExpenses",
  income: "expenses.tabIncome",
  both: "expenses.tabBoth",
};

// The tab shown: "Both" falls back to expenses once nothing is in both, as its tab is gone then.
export function shownKindTab(selected: KindTab, counts: Record<KindTab, number>): KindTab {
  return selected === "both" && counts.both === 0 ? "expense" : selected;
}

// Tabs for the expense, income and "both" parts of a list, each with how many it holds; the "Both"
// tab is there only while something is in both. `header` goes between the tabs and the list
// (its title, search and buttons); `panel` draws a tab's list.
export function KindTabs({
  label,
  selected,
  onChange,
  counts,
  header,
  panel,
}: {
  label: string;
  selected: KindTab;
  onChange: (tab: KindTab) => void;
  counts: Record<KindTab, number>;
  header: ReactNode;
  panel: (tab: KindTab) => ReactNode;
}) {
  const { t } = useI18n();
  const tabs = TABS.filter(k => k !== "both" || counts.both > 0);
  return (
    <Tabs selectedKey={shownKindTab(selected, counts)} onSelectionChange={key => onChange(key as KindTab)}>
      <Tabs.ListContainer className="mb-4">
        <Tabs.List aria-label={label}>
          {tabs.map(k => (
            <Tabs.Tab key={k} id={k} className="h-auto flex-col gap-0 py-1.5 whitespace-nowrap">
              <span>{t(labels[k])}</span>
              <span className="text-xs font-normal tabular-nums opacity-80">{counts[k]}</span>
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
      {header}
      {tabs.map(k => (
        <Tabs.Panel key={k} id={k}>
          {panel(k)}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}
