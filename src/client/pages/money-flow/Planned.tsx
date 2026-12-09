import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Accordion, Chip, Tabs } from "@heroui/react";
import { Pencil } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCategoryName, useExpenses, usePlaceName } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { closedDialog, FormModal, todayText, type RecordDialog } from "@client/components/form";
import { PlannedPaymentForm } from "@client/components/expenses/PlannedPaymentForm";
import { PlannedSides, PlannedTitle } from "@client/components/expenses/Planned";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, Money, RowActions, Section } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { formatCents, nameOf } from "@client/utils/format";
import { addMonths, lastDay, monthOf } from "@shared/budget";
import { amountOn, covers, periodOf } from "@shared/planned";
import type { PlannedPayment, TransactionKind } from "@arthurzakharov/family-budget-be-client";

type Row = PlannedPayment & { next: string | null; active: boolean };

// Income and spending; transfers get a tab only when there are planned ones.
const KINDS: TransactionKind[] = ["income", "expense", "transfer"];

// The sum of amounts by currency, e.g. "1 200,00 € · 50,00 $".
const totals = (rows: Row[], today: string) => {
  const sums = new Map<Row["currency"], number>();
  for (const p of rows) sums.set(p.currency, (sums.get(p.currency) ?? 0) + amountOn(p, today));
  return [...sums].map(([currency, cents]) => formatCents(cents, currency)).join(" · ");
};

const column = recordColumns<Row>();

// Payments that repeat (rent, salary, school lunches...), for the admin. A transaction marked
// planned makes one; it never makes transactions itself, it only tells what is still to come.
// Transactions like it link to it, one per period.
export function Planned() {
  const { t } = useI18n();
  const { groups, categories, places, accounts } = useExpenses();
  const categoryName = useCategoryName();
  const placeName = usePlaceName();
  const payments = useQuery(queries.plannedPayments);
  // The next date still to come of each payment: a yearly one comes within 13 months.
  const today = todayText();
  const upcoming = useQuery(queries.upcomingPayments(today, lastDay(addMonths(monthOf(today), 13))));
  const [dialog, setDialog] = useState<RecordDialog<PlannedPayment>>(closedDialog);
  const remove = useDeleteMutation(
    queries.plannedPayments,
    id => request(api.expenses.planned[":id"].$delete({ param: { id } })),
    { invalidates: [["expenses", "upcoming"], queries.transactions.queryKey] },
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const title = (p: PlannedPayment) =>
    [p.kind === "transfer" ? t("type.transfer") : categoryName(t, p.categoryId), placeName(p.placeId), p.note]
      .filter(Boolean)
      .join(" · ");
  const describe = (p: PlannedPayment) => `${title(p)} · ${formatCents(amountOn(p, today), p.currency)}`;

  const onSaved = (p: PlannedPayment) => {
    notify.updated(t("planned.updated"), describe(p));
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (p: PlannedPayment) => {
    if (!(await confirmDelete(t("planned.confirmDelete", { name: `«${title(p)}»` })))) return;
    try {
      await deleting.track(p.id, () => remove.mutateAsync(p.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("planned.deleted"), describe(p));
  };

  const [kind, setKind] = useState<TransactionKind>("income");
  const rows = useMemo(() => {
    const next = new Map<string, string>();
    for (const u of upcoming.data ?? none) if (!next.has(u.plannedPaymentId)) next.set(u.plannedPaymentId, u.date);
    return (payments.data ?? none).map((p): Row => ({ ...p, next: next.get(p.id) ?? null, active: covers(p, today) }));
  }, [payments.data, upcoming.data, today]);

  const kinds = KINDS.filter(k => k !== "transfer" || rows.some(p => p.kind === k));

  const columns = useMemo(
    () => [
      ...(groups.length > 1
        ? [column.accessor(p => nameOf(groups, p.groupId), { id: "group", header: t("transactions.group"), enableSorting: true, sortFn: "text" })]
        : []),
      column.accessor(p => title(p), {
        id: "title",
        header: t("expenses.category"),
        enableSorting: true,
        sortFn: "text",
        meta: { isRowHeader: true },
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex flex-col items-start gap-0.5">
              <PlannedTitle record={p} />
              {!p.active && (
                <Chip size="sm" variant="soft">
                  {p.endDate !== null && periodOf(p, p.endDate) < periodOf(p, today)
                    ? t("planned.ended")
                    : t("planned.notStarted")}
                </Chip>
              )}
            </div>
          );
        },
      }),
      // Today's amount; earlier ones below it, newest first.
      column.accessor(p => (p.kind === "expense" ? -1 : 1) * amountOn(p, today), {
        id: "amount",
        header: t("transactions.amount"),
        enableSorting: true,
        sortFn: "basic",
        cell: ({ row, getValue }) => {
          const p = row.original;
          const history = [
            { fromDate: null, amountCents: p.amountCents },
            ...p.amountChanges.map(c => ({ fromDate: c.fromDate as string | null, amountCents: c.amountCents })),
          ];
          return (
            <div className="flex flex-col gap-0.5">
              <Money cents={getValue()} format={c => formatCents(c, p.currency)} signed={p.kind !== "transfer"} />
              {history.length > 1 &&
                history.toReversed().map(h => (
                  <span key={h.fromDate ?? ""} className="text-xs whitespace-nowrap text-muted">
                    {h.fromDate ? t("planned.since", { date: h.fromDate }) : t("planned.before")}:{" "}
                    {formatCents(h.amountCents, p.currency)}
                  </span>
                ))}
            </div>
          );
        },
      }),
      column.display({
        id: "sides",
        header: `${t("transfers.from")} → ${t("transfers.to")}`,
        cell: ({ row }) => <PlannedSides record={row.original} />,
      }),
      column.accessor(p => t(`planned.interval.${p.intervalMonths}`), { id: "repeats", header: t("planned.repeats") }),
      column.accessor(p => p.startDate ?? "", {
        id: "startDate",
        header: t("planned.startDate"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
        cell: ({ getValue }) => getValue() || <span className="text-muted">{t("planned.fromStart")}</span>,
      }),
      column.accessor(p => p.endDate ?? "", {
        id: "endDate",
        header: t("planned.endDate"),
        meta: { className: "whitespace-nowrap" },
        cell: ({ getValue }) => getValue() || <span className="text-muted">{t("planned.noEnd")}</span>,
      }),
      column.accessor(p => p.lastDate ?? "", {
        id: "last",
        header: t("planned.last"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
        cell: ({ row, getValue }) =>
          getValue() ? (
            <span>
              {getValue()} <span className="text-muted">({t("planned.count", { count: row.original.count })})</span>
            </span>
          ) : (
            "–"
          ),
      }),
      column.accessor(p => p.next ?? "", {
        id: "next",
        header: t("planned.next"),
        enableSorting: true,
        sortFn: "basic",
        meta: { className: "whitespace-nowrap" },
        cell: ({ getValue }) => getValue() || <span className="text-muted">{t("planned.ended")}</span>,
      }),
      column.display({
        id: "actions",
        header: " ",
        meta: { ariaLabel: t("common.edit") },
        cell: ({ row }) => (
          <RowActions
            onEdit={() => setDialog({ open: true, record: row.original })}
            onDelete={() => onDelete(row.original)}
            isDeleting={deleting.isPending(row.original.id)}
          />
        ),
      }),
    ],
    // title and describe are rebuilt on every render, so `categories`, `places` and `accounts` stand in for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, today, groups, categories, places, accounts, deleting.isPending],
  );

  return (
    <>
      <p className="mb-4 text-sm text-muted">{t("planned.hint")}</p>
      <Message error={errorCode(remove.error ?? payments.error)} />
      <Tabs selectedKey={kind} onSelectionChange={key => setKind(key as TransactionKind)}>
        <Tabs.ListContainer className="mb-4">
          <Tabs.List aria-label={t("planned.title")}>
            {kinds.map(k => {
              const active = rows.filter(p => p.kind === k && p.active);
              return (
                <Tabs.Tab key={k} id={k} className="h-auto flex-col gap-0 py-1.5 whitespace-nowrap">
                  <span>{t(`planned.kind.${k}`)}</span>
                  <span className="text-xs font-normal tabular-nums opacity-80">
                    {active.length}
                    {active.length > 0 && ` · ${totals(active, today)}`}
                  </span>
                  <Tabs.Indicator />
                </Tabs.Tab>
              );
            })}
          </Tabs.List>
        </Tabs.ListContainer>
        {kinds.map(k => {
          const ofKind = rows.filter(p => p.kind === k);
          const inactive = ofKind.filter(p => !p.active);
          return (
            <Tabs.Panel key={k} id={k} className="flex flex-col gap-4">
              <Section>
                <RecordTable
                  label={t(`planned.kind.${k}`)}
                  emptyText={t("planned.empty")}
                  data={ofKind.filter(p => p.active)}
                  columns={columns}
                  getRowId={p => p.id}
                  rowClassName={p => editingRow(dialog.open && p.id === dialog.record?.id)}
                />
              </Section>
              {inactive.length > 0 && (
                <Accordion hideSeparator>
                  <Accordion.Item id="inactive">
                    <Accordion.Heading>
                      <Accordion.Trigger className="text-base font-semibold text-muted">
                        {t("planned.inactive", { count: inactive.length })}
                        <Accordion.Indicator />
                      </Accordion.Trigger>
                    </Accordion.Heading>
                    <Accordion.Panel>
                      <Accordion.Body>
                        <Section>
                          <RecordTable
                            label={t("planned.inactive", { count: inactive.length })}
                            emptyText={t("planned.empty")}
                            data={inactive}
                            columns={columns}
                            getRowId={p => p.id}
                            rowClassName={p =>
                              `opacity-60 ${editingRow(dialog.open && p.id === dialog.record?.id) ?? ""}`
                            }
                          />
                        </Section>
                      </Accordion.Body>
                    </Accordion.Panel>
                  </Accordion.Item>
                </Accordion>
              )}
            </Tabs.Panel>
          );
        })}
      </Tabs>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={t("common.edit")}
        icon={<Pencil className="size-5" />}
      >
        {dialog.record && <PlannedPaymentForm editing={dialog.record} onSaved={onSaved} />}
      </FormModal>

      {confirmDialog}
    </>
  );
}
