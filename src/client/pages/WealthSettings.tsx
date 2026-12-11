import { useQuery } from "@tanstack/react-query";
import { Spinner, Switch } from "@heroui/react";
import { api, errorCode, request } from "@client/api";
import { none, queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useMoney } from "@client/context/currency";
import { useWealth, WEALTH_PARTS } from "@client/context/wealth";
import { toDate } from "@client/components/PeriodFilter";
import { RecordTable, recordColumns, TablesLoading } from "@client/components/RecordTable";
import { Message, Section } from "@client/components/ui";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import type { WealthPart } from "@arthurzakharov/family-budget-be-client";

type Row = { part: WealthPart };

const column = recordColumns<Row>();

// Table rows are objects.
const rows: Row[] = WEALTH_PARTS.map(part => ({ part }));

// Admin only, in the settings: what the home screen's total wealth adds up by default, a switch
// per part, with what each part holds now (all groups together) and how many records it has. Each
// user can still add or leave out parts on their own screen.
export function WealthSettings() {
  const { t, language } = useI18n();
  const { formatBaseCents } = useMoney();
  const settings = useQuery(queries.wealth);
  const groups = useQuery(queries.groups).data ?? none;
  const { isLoading, partsOf, records } = useWealth();
  const values = partsOf(groups.map(g => g.id));
  const included = settings.data?.parts ?? [];
  const save = useReplaceMutation(queries.wealth, (parts: WealthPart[]) =>
    request(api.wealth.$put({ json: { parts } })),
  );
  const switching = usePendingIds<boolean>();

  const toggle = (part: WealthPart, turnOn: boolean) => {
    const parts = WEALTH_PARTS.filter(p => (p === part ? turnOn : included.includes(p)));
    return switching.track(part, () => save.mutateAsync(parts), turnOn).then(
      () => notify.updated(t("wealth.saved"), parts.map(p => t(`wealth.part.${p}`)).join(", ") || t("wealth.nothing")),
      () => {}, // shown from save.error
    );
  };

  const formatDay = (day: string) =>
    new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric" }).format(toDate(day));
  const muted = <span className="text-muted">—</span>;

  const columns = [
    column.accessor(r => t(`wealth.part.${r.part}`), {
      id: "part",
      header: t("wealth.partName"),
      meta: { isRowHeader: true, className: "font-medium" },
    }),
    column.display({
      id: "value",
      header: t("wealth.value"),
      meta: { headerClassName: "w-44", className: "tabular-nums" },
      cell: ({ row: { original: r } }) => {
        const value = values[r.part];
        return value === null ? muted : formatBaseCents(value);
      },
    }),
    column.display({
      id: "records",
      header: t("wealth.records"),
      meta: { headerClassName: "w-28", className: "tabular-nums" },
      cell: ({ row: { original: r } }) => {
        const { count } = records[r.part];
        return <span className={count === 0 ? "text-muted" : ""}>{count}</span>;
      },
    }),
    column.display({
      id: "last",
      header: t("wealth.lastRecord"),
      meta: { headerClassName: "w-40", className: "whitespace-nowrap" },
      cell: ({ row: { original: r } }) => {
        const { last } = records[r.part];
        return last === null ? muted : formatDay(last);
      },
    }),
    column.display({
      id: "included",
      header: t("wealth.included"),
      meta: { headerClassName: "w-32" },
      cell: ({ row: { original: r } }) => {
        const busy = switching.isPending(r.part);
        return (
          <div className="flex items-center gap-2">
            <Switch
              aria-label={t(`wealth.part.${r.part}`)}
              isSelected={busy ? switching.pendingValue(r.part) : included.includes(r.part)}
              isDisabled={busy || settings.isPending}
              onChange={turnOn => toggle(r.part, turnOn)}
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
    <>
      <p className="mb-4 text-sm text-muted">{t("wealth.hint")}</p>
      <Message error={errorCode(save.error ?? settings.error)} />
      <TablesLoading isLoading={isLoading}>
        <Section>
          <RecordTable label={t("settings.wealth")} data={rows} columns={columns} getRowId={r => r.part} paged={false} />
        </Section>
      </TablesLoading>
    </>
  );
}
