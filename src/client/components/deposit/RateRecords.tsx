import { useState } from "react";
import { Button } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import { notify } from "@client/utils/notify";
import { useDeposit } from "@client/context/deposit";
import { closedDialog, FormModal, type RecordDialog } from "@client/components/form";
import { RateForm } from "@client/components/deposit/RateForm";
import { RateTable } from "@client/components/deposit/RateTable";
import { PanelActions, Section } from "@client/components/ui";
import type { DepositRate } from "@arthurzakharov/family-budget-be-client";

// The deposit's rates with adding and editing, inside an overview's foldable section (which has
// the title and the card). Only for admins and contributors; adding and editing happen in a dialog.
export function RateRecords() {
  const { t } = useI18n();
  const { members, rates } = useDeposit();
  const [dialog, setDialog] = useState<RecordDialog<DepositRate>>(closedDialog);

  const open = (record: DepositRate | null) => setDialog({ open: true, record });

  // The form has already put the saved rate in the list.
  const onSaved = (rate: DepositRate) => {
    if (dialog.record) notify.updated(t("rates.updated"), `${rate.ratePercent}%`);
    else notify.created(t("rates.added"), `${rate.ratePercent}%`);
    setDialog(d => ({ ...d, open: false }));
  };

  return (
    <>
      <PanelActions>
        <Button onPress={() => open(null)}>
          <Plus className="size-4" />
          {t("common.add")}
        </Button>
      </PanelActions>
      <Section>
        <RateTable
          rates={rates}
          members={members}
          onEdit={open}
          editingId={dialog.open ? dialog.record?.id : undefined}
        />
      </Section>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t("rates.add")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
      >
        <RateForm editing={dialog.record} members={members} onSaved={onSaved} />
      </FormModal>
    </>
  );
}
