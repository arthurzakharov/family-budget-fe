import { Outlet } from "@tanstack/react-router";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { SectionTabs } from "@client/components/SectionTabs";
import { PageHeader } from "@client/components/ui";
import { TablesLoading } from "@client/components/RecordTable";

// The ETF page: tabs (General, one per group, Manage records, and the admin's fund list) above the open tab.
export function Etf() {
  const { t } = useI18n();
  const { isLoading, groups } = useEtf();
  return (
    <>
      <PageHeader title={t("nav.etf")} />
      <SectionTabs section="etf" groups={groups} adminTabs={[{ to: "/etf/funds", label: "etf.funds" }]} />
      {/* Every tab's tables show a spinner until the page's data has arrived. */}
      <TablesLoading isLoading={isLoading}>
        <Outlet />
      </TablesLoading>
    </>
  );
}
