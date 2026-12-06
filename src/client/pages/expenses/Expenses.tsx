import { Outlet } from "@tanstack/react-router";
import { useI18n } from "@client/context/i18n";
import { useExpenses } from "@client/context/expenses";
import { SectionTabs } from "@client/components/SectionTabs";
import { PageHeader } from "@client/components/ui";
import { TablesLoading } from "@client/components/RecordTable";

// The cash flow page (income and expenses): the same tabs as the deposit, plus planned payments,
// transfers between bank accounts, and the admin's category, bank and currency lists.
export function Expenses() {
  const { t } = useI18n();
  const { isLoading } = useExpenses();
  return (
    <>
      <PageHeader title={t("nav.expenses")} />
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
      section="expenses"
      groups={groups}
      editorTabs={[
        { to: "/expenses/planned", label: "planned.tab" },
        { to: "/expenses/transfers", label: "transfers.tab" },
      ]}
      adminTabs={[
        { to: "/expenses/categories", label: "expenses.categories" },
        { to: "/expenses/accounts", label: "accounts.tab" },
        { to: "/expenses/currencies", label: "currency.tab" },
      ]}
    />
  );
}
