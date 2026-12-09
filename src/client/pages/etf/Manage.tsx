import { useState } from "react";
import { ChartPie } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { FormModal } from "@client/components/form";
import { SavingsRecords } from "@client/components/savings/SavingsRecords";
import { SplitForm, useSplitDetails, useSplitTone } from "@client/components/etf/Split";
import type { SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

// Adding, editing and deleting money put into and taken out of ETFs: transfers to and from
// accounts' ETF purpose, so they show on the Transfers tab too. Each can be split among the
// funds the admin lists; the split button shows whether they are (green) or still need it
// (orange). Only for admins and contributors.
export function EtfManage() {
  const { t } = useI18n();
  const { transactions, formatEtf } = useEtf();
  const details = useSplitDetails();
  const tone = useSplitTone();
  // The transfer being split among funds
  const [splitting, setSplitting] = useState<SavingsTransaction | null>(null);
  return (
    <>
      <SavingsRecords
        purpose="etf"
        transactions={transactions}
        format={formatEtf}
        emptyText="etf.empty"
        onSplit={setSplitting}
        renderDetails={details}
        splitTone={tone}
      />
      <FormModal
        isOpen={splitting !== null}
        onOpenChange={isOpen => !isOpen && setSplitting(null)}
        title={t("etf.split")}
        icon={<ChartPie className="size-5" />}
        size="sm"
      >
        {splitting && <SplitForm transaction={splitting} onDone={() => setSplitting(null)} />}
      </FormModal>
    </>
  );
}
