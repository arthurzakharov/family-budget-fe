import { useState } from "react";
import { Button } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import { notify } from "@client/utils/notify";
import { useDeposit } from "@client/context/deposit";
import { closedDialog, FormModal, type RecordDialog } from "@client/components/form";
import { RateForm } from "@client/components/deposit/RateForm";
import { RateTable } from "@client/components/deposit/RateTable";
import { SavingsRecords } from "@client/components/savings/SavingsRecords";
import { Section } from "@client/components/ui";
import { ListTitle } from "@client/components/PeriodFilter";
import type { DepositRate } from "@arthurzakharov/family-budget-be-client";

// Adding, editing and deleting rates and transactions. Only for admins and contributors.
// Adding and editing happen in dialogs; the tab shows the lists. Transactions are transfers to and
// from accounts' deposit, so they show on the Transfers tab too.
export function Manage() {
  const { t } = useI18n();
  const { members, transactions, rates, formatDeposit } = useDeposit();
  const [rateDialog, setRateDialog] = useState<RecordDialog<DepositRate>>(closedDialog);

  const openRate = (record: DepositRate | null) => setRateDialog({ open: true, record });

  // The form has already put the saved rate in the list.
  const onRateSaved = (rate: DepositRate) => {
    if (rateDialog.record) notify.updated(t("rates.updated"), `${rate.ratePercent}%`);
    else notify.created(t("rates.added"), `${rate.ratePercent}%`);
    setRateDialog(d => ({ ...d, open: false }));
  };

  return (
    <>
      <ListTitle
        title={t("rates.title")}
        actions={
          <Button onPress={() => openRate(null)}>
            <Plus className="size-4" />
            {t("common.add")}
          </Button>
        }
      />
      <Section>
        <RateTable
          rates={rates}
          members={members}
          onEdit={openRate}
          editingId={rateDialog.open ? rateDialog.record?.id : undefined}
        />
      </Section>

      <SavingsRecords purpose="deposit" transactions={transactions} format={formatDeposit} emptyText="transactions.empty" />

      <FormModal
        isOpen={rateDialog.open}
        onOpenChange={open => setRateDialog(d => ({ ...d, open }))}
        title={rateDialog.record ? t("common.edit") : t("rates.add")}
        icon={rateDialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
      >
        <RateForm editing={rateDialog.record} members={members} onSaved={onRateSaved} />
      </FormModal>
    </>
  );
}
