import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@heroui/react";
import { TrashBin } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { useI18n } from "@client/context/i18n";
import { notify } from "@client/utils/notify";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { CheckboxField, Field, Message } from "@client/components/ui";
import type { RecordKind } from "@arthurzakharov/family-budget-be-client";

const KINDS: RecordKind[] = ["moneyFlow", "deposit", "etf", "crypto"];

// Admin only, in the settings: deletes the workspace's records of the picked kinds, within a
// period or of all days, e.g. to import the bank statements again. Lists (accounts, places,
// categories, funds, coins), deposit rates and planned payments stay. Asks before deleting.
export function DeleteRecords() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [kinds, setKinds] = useState<RecordKind[]>([]);
  const [from, setFrom] = useState("");
  const [till, setTill] = useState("");
  const { confirmDelete, dialog } = useConfirmDelete();
  const remove = useMutation({
    mutationFn: () =>
      request(api.records.delete.$post({ json: { kinds, from: from || null, till: till || null } })),
    // Every page's records may have changed.
    onSuccess: () => qc.invalidateQueries(),
  });

  const ordered = !from || !till || from <= till;
  const period =
    from && till
      ? t("deleteRecords.periodBetween", { from, till })
      : from
        ? t("deleteRecords.periodFrom", { from })
        : till
          ? t("deleteRecords.periodTill", { till })
          : t("deleteRecords.periodAll");

  const onDelete = async () => {
    const names = kinds.map(k => t(`deleteRecords.kind.${k}`)).join(", ");
    if (!(await confirmDelete(t("deleteRecords.confirm", { kinds: names, period })))) return;
    let deleted;
    try {
      deleted = await remove.mutateAsync();
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(
      t("deleteRecords.done"),
      t("deleteRecords.counts", {
        entries: deleted.entries,
        transfers: deleted.transfers,
        trades: deleted.cryptoTransactions,
      }),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t("deleteRecords.hint")}</p>
      <Message error={errorCode(remove.error)} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("deleteRecords.kinds")}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {KINDS.map(k => (
            <CheckboxField
              key={k}
              label={t(`deleteRecords.kind.${k}`)}
              isSelected={kinds.includes(k)}
              onChange={on => setKinds(KINDS.filter(q => (q === k ? on : kinds.includes(q))))}
            />
          ))}
        </div>
      </fieldset>
      <div className="grid max-w-md grid-cols-2 gap-3">
        <Field label={t("period.from")} type="date" value={from} max={till || undefined} onChange={e => setFrom(e.target.value)} />
        <Field label={t("rates.till")} type="date" value={till} min={from || undefined} onChange={e => setTill(e.target.value)} />
      </div>
      <p className="text-sm text-muted">{t("deleteRecords.periodHint")}</p>
      <div>
        <Button
          variant="danger"
          isDisabled={kinds.length === 0 || !ordered}
          isPending={remove.isPending}
          onPress={onDelete}
        >
          <TrashBin className="size-4" />
          {t("deleteRecords.button")}
        </Button>
      </div>
      {dialog}
    </div>
  );
}
