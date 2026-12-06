import { useQuery } from "@tanstack/react-query";
import { Spinner, Switch } from "@heroui/react";
import { api, errorCode, request } from "@client/api";
import { none, queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { Message, Section } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { CURRENCIES, DEFAULT_CURRENCY } from "@shared/currencies";
import type { CurrencyCode } from "@arthurzakharov/family-budget-be-client";

type Row = { code: CurrencyCode };

const column = recordColumns<Row>();

// Table rows are objects.
const rows: Row[] = CURRENCIES.map(code => ({ code }));

const languageTags = { en: "en", ru: "ru" } as const;

// Admin only: which currencies new bank accounts and cash records can be in. The euro is always
// on; records keep their currency when it is turned off.
export function Currencies() {
  const { t, language } = useI18n();
  const enabled = useQuery(queries.currencies);
  const on = enabled.data ?? none;
  // The server answers with the full, updated list.
  const save = useReplaceMutation(queries.currencies, (list: CurrencyCode[]) =>
    request(api.currencies.$put({ json: { enabled: list } })),
  );
  const switching = usePendingIds<boolean>();
  const names = new Intl.DisplayNames([languageTags[language]], { type: "currency" });

  const toggle = (code: CurrencyCode, turnOn: boolean) =>
    switching
      .track(code, () => save.mutateAsync(turnOn ? [...on, code] : on.filter(c => c !== code)), turnOn)
      .then(
        () => notify.updated(t(turnOn ? "currency.turnedOn" : "currency.turnedOff"), code),
        () => {}, // shown from save.error
      );

  const columns = [
    column.accessor("code", {
      header: t("currency.code"),
      meta: { isRowHeader: true, className: "font-medium" },
    }),
    column.accessor(c => names.of(c.code) ?? c.code, { id: "name", header: t("currency.name") }),
    column.display({
      id: "on",
      header: t("currency.on"),
      meta: { headerClassName: "w-24" },
      cell: ({
        row: {
          original: { code },
        },
      }) => {
        const busy = switching.isPending(code);
        return (
          <div className="flex items-center gap-2">
            <Switch
              aria-label={code}
              isSelected={busy ? switching.pendingValue(code) : on.includes(code)}
              // The euro is the default currency and stays on.
              isDisabled={busy || code === DEFAULT_CURRENCY || enabled.isPending}
              onChange={turnOn => toggle(code, turnOn)}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
            {busy && <Spinner size="sm" aria-label={t("common.loading")} />}
          </div>
        );
      },
    }),
  ];

  return (
    <Section title={t("currency.title")} description={t("currency.hint")}>
      <Message error={errorCode(save.error ?? enabled.error)} />
      <RecordTable label={t("currency.title")} data={rows} columns={columns} getRowId={c => c.code} paged={false} />
    </Section>
  );
}
