import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Chip, Spinner, Switch } from "@heroui/react";
import { api, errorCode, request } from "@client/api";
import { queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { Message, Section } from "@client/components/ui";
import { ListTitle } from "@client/components/PeriodFilter";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { CURRENCIES } from "@shared/currencies";
import type { CurrencyCode } from "@arthurzakharov/family-budget-be-client";

type Row = { code: CurrencyCode };

const column = recordColumns<Row>();

// Table rows are objects.
const rows: Row[] = CURRENCIES.map(code => ({ code }));

const languageTags = { en: "en", ru: "ru" } as const;

type Change = { enabled: CurrencyCode[]; default?: CurrencyCode };

// Admin only: which currencies accounts can be in, and which one is the default that totals,
// crypto prices and savings goals are counted in. A new workspace starts with none turned on;
// the first one turned on becomes the default. A currency some account or record uses stays on.
export function Currencies() {
  const { t, language } = useI18n();
  // Whether a currency is in use changes with every account and record, so it is fetched afresh.
  const settings = useQuery({ ...queries.currencies, refetchOnMount: "always" });
  const current = settings.data;
  const on = current?.enabled ?? [];
  const inUse = current?.inUse ?? [];
  const byDefault = current?.default ?? null;
  // The server answers with the full, updated settings.
  const save = useReplaceMutation(queries.currencies, (json: Change) => request(api.currencies.$put({ json })));
  const switching = usePendingIds<boolean>();
  const defaulting = usePendingIds();
  const names = new Intl.DisplayNames([languageTags[language]], { type: "currency" });

  const toggle = (code: CurrencyCode, turnOn: boolean) =>
    switching
      .track(code, () => save.mutateAsync({ enabled: turnOn ? [...on, code] : on.filter(c => c !== code) }), turnOn)
      .then(
        () => notify.updated(t(turnOn ? "currency.turnedOn" : "currency.turnedOff"), code),
        () => {}, // shown from save.error
      );

  const makeDefault = (code: CurrencyCode) =>
    defaulting.track(code, () => save.mutateAsync({ enabled: on, default: code })).then(
      () => notify.updated(t("currency.defaultChanged"), code),
      () => {}, // shown from save.error
    );

  const columns = [
    column.accessor("code", {
      header: t("currency.code"),
      meta: { isRowHeader: true, className: "font-medium" },
    }),
    column.accessor(c => names.of(c.code) ?? c.code, { id: "name", header: t("currency.name") }),
    column.display({
      id: "status",
      header: t("currency.status"),
      cell: ({
        row: {
          original: { code },
        },
      }) =>
        on.includes(code) && (
          <div className="flex flex-wrap gap-1">
            {code === byDefault && (
              <Chip size="sm" color="accent" variant="soft">
                {t("currency.default")}
              </Chip>
            )}
            <Chip size="sm" color={inUse.includes(code) ? "success" : "default"} variant="soft">
              {t(inUse.includes(code) ? "common.inUse" : "common.notInUse")}
            </Chip>
          </div>
        ),
    }),
    column.display({
      id: "on",
      header: t("currency.on"),
      meta: { headerClassName: "w-64" },
      cell: ({
        row: {
          original: { code },
        },
      }) => {
        const busy = switching.isPending(code) || defaulting.isPending(code);
        const isOn = on.includes(code);
        // Records and accounts keep their currency, so one in use stays on; the default goes
        // off only as the last one, once another has been made the default.
        const locked = inUse.includes(code) || (code === byDefault && on.length > 1);
        return (
          <div className="flex items-center gap-2">
            <Switch
              aria-label={code}
              isSelected={switching.isPending(code) ? switching.pendingValue(code) : isOn}
              isDisabled={busy || locked || settings.isPending}
              onChange={turnOn => toggle(code, turnOn)}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
            {isOn && on.length > 1 && code !== byDefault && (
              <Button size="sm" variant="ghost" isDisabled={busy} onPress={() => makeDefault(code)}>
                {t("currency.makeDefault")}
              </Button>
            )}
            {busy && <Spinner size="sm" aria-label={t("common.loading")} />}
          </div>
        );
      },
    }),
  ];

  return (
    <>
      <ListTitle title={t("currency.title")} />
      <Section>
      {current && on.length === 0 && (
        <Alert status="warning" className="mb-4">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{t("currency.noneOn")}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      <Message error={errorCode(save.error ?? settings.error)} />
      <RecordTable label={t("currency.title")} data={rows} columns={columns} getRowId={c => c.code} paged={false} />
      </Section>
    </>
  );
}
