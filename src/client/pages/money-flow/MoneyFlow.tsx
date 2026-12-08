import { Outlet } from "@tanstack/react-router";
import { useI18n } from "@client/context/i18n";
import { useExpenses } from "@client/context/expenses";
import { PageHeader } from "@client/components/ui";
import { SectionTabs } from "@client/components/SectionTabs";
import { TablesLoading } from "@client/components/RecordTable";

// The money flow page (income and expenses): the same tabs as the deposit, plus planned payments,
// transfers between accounts, and the admin's category, place, account and currency lists.
export function MoneyFlow() {
  const { t } = useI18n();
  const { isLoading } = useExpenses();
  return (
    <>
      <PageHeader title={t("nav.moneyFlow")} />
      <Tabs />
      {/* Every tab's tables show a spinner until the page's data has arrived. */}
      <TablesLoading isLoading={isLoading}>
        <Outlet />
      </TablesLoading>
    </>
  );
}

function Tabs() {
  const { groups } = useExpenses();
  return (
    <SectionTabs
      section="moneyFlow"
      groups={groups}
      editorTabs={[
        { to: "/money-flow/planned", label: "planned.tab" },
        { to: "/money-flow/transfers", label: "transfers.tab" },
      ]}
      adminTabs={[
        { to: "/money-flow/categories", label: "expenses.categories" },
        { to: "/money-flow/places", label: "places.tab" },
        { to: "/money-flow/accounts", label: "accounts.tab" },
        { to: "/money-flow/currencies", label: "currency.tab" },
      ]}
    />
  );
}
