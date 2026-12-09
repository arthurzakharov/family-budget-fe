import { useQuery } from "@tanstack/react-query";
import { api, errorCode, request } from "@client/api";
import { queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { notify } from "@client/utils/notify";
import { Message, MultiSelectField } from "@client/components/ui";
import type { WealthPart } from "@arthurzakharov/family-budget-be-client";

// Every part of the household's wealth, in the order totals list them.
export const WEALTH_PARTS: WealthPart[] = ["moneyFlow", "deposit", "etf", "crypto"];

// Admin only, in the settings: what the home screen's total wealth adds up by default. Each user
// can still add or leave out parts on their own screen.
export function WealthSettings() {
  const { t } = useI18n();
  const settings = useQuery(queries.wealth);
  const save = useReplaceMutation(queries.wealth, (parts: WealthPart[]) =>
    request(api.wealth.$put({ json: { parts } })),
  );
  const onChange = async (picked: string[]) => {
    try {
      await save.mutateAsync(picked as WealthPart[]);
    } catch {
      return; // shown from save.error
    }
    notify.updated(t("wealth.saved"), picked.map(p => t(`wealth.part.${p}`)).join(", ") || t("wealth.nothing"));
  };
  return (
    <div className="flex max-w-md flex-col gap-4">
      <p className="text-sm text-muted">{t("wealth.hint")}</p>
      <Message error={errorCode(save.error ?? settings.error)} />
      <MultiSelectField
        label={t("wealth.parts")}
        placeholder={t("wealth.nothing")}
        isDisabled={settings.isPending || save.isPending}
        value={settings.data?.parts ?? []}
        onChange={onChange}
        options={WEALTH_PARTS.map(p => ({ id: p, label: t(`wealth.part.${p}`) }))}
      />
    </div>
  );
}
