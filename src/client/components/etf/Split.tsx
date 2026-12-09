import { Fragment, useMemo, useState } from "react";
import { Plus } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { useStore } from "@tanstack/react-form";
import { api, errorCode, request } from "@client/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { notify } from "@client/utils/notify";
import { useAppForm } from "@client/components/form";
import { Money, RowActions } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { signedAmount } from "@shared/transactions";
import { parsePositive, percentOf, splitCents, type SplitMode } from "@shared/etf-split";
import type { EtfAllocation, SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

// A share for display, e.g. "12,5 %".
const formatPercent = (percent: number, language: string) =>
  (percent / 100).toLocaleString(language === "ru" ? "ru-RU" : "en-GB", { style: "percent", maximumFractionDigits: 2 });

// The symbol of a currency, e.g. "€".
const currencySymbol = (currency: string, language: string) =>
  new Intl.NumberFormat(language, { style: "currency", currency }).formatToParts(0).find(p => p.type === "currency")
    ?.value ?? currency;

// A transfer's split: its parts, by fund.
const partsOf = (allocations: EtfAllocation[], transferId: string) =>
  allocations.filter(a => a.transferId === transferId);

// One part as typed: a fund and its amount or share (see SplitMode); `key` keeps React's rows apart.
type PartRow = { key: string; etfId: string; mode: SplitMode; value: string };

const newRow = (over: Partial<PartRow> = {}): PartRow => ({
  key: crypto.randomUUID(),
  etfId: "",
  mode: "amount",
  value: "",
  ...over,
});

// The part being added or edited.
type Draft = { etfId: string; mode: SplitMode; value: string };
const emptyDraft: Draft = { etfId: "", mode: "amount", value: "" };

// Splits a transfer to or from ETFs among the funds, one fund at a time. "Add fund" opens a part
// to fill in: a fund, € or %, and the amount or share. Done, it is listed as a fund with its
// amount and share, to edit or delete. Together the parts are at most the transfer's amount;
// what is left stays not split. Shown inside a FormModal.
export function SplitForm({ transaction, onDone }: { transaction: SavingsTransaction; onDone: () => void }) {
  const { t, language } = useI18n();
  const { funds, allocations, formatEtf } = useEtf();
  const total = transaction.amountCents;
  // Which part is open: a new one, the row at that index, or none.
  const [editing, setEditing] = useState<"new" | number | null>(null);
  // The server answers with the transfer's new parts; the other transfers' stay as cached.
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (json: {
      parts: { etfId: string; amountCents: number; percent: number | null }[];
    }) =>
      request(
        api.etf.transactions[":transferId"].allocations.$put({ param: { transferId: transaction.transferId }, json }),
      ),
    onSuccess: saved => {
      qc.setQueryData<EtfAllocation[]>(queries.etfAllocations.queryKey, cached => [
        ...(cached ?? []).filter(a => a.transferId !== transaction.transferId),
        ...saved,
      ]);
      // Whether a fund is in use may have changed.
      qc.invalidateQueries({ queryKey: queries.etfFunds.queryKey });
    },
  });
  const form = useAppForm({
    defaultValues: {
      // The saved parts, as they were typed: a share or an amount.
      rows: partsOf(allocations, transaction.transferId).map(p =>
        newRow({
          etfId: p.etfId,
          ...(p.percent == null
            ? { mode: "amount", value: String(p.amountCents / 100) }
            : { mode: "percent", value: String(p.percent) }),
        }),
      ),
      draft: emptyDraft,
    },
    onSubmit: async ({ value }) => {
      const cents = splitCents(value.rows, total);
      const parts = value.rows.map((r, i) => ({
        etfId: r.etfId,
        amountCents: cents[i]!,
        // Kept so the part opens as a share again.
        percent: r.mode === "percent" ? parsePositive(r.value) : null,
      }));
      try {
        await save.mutateAsync({ parts });
      } catch {
        return; // shown from save.error
      }
      notify.updated(t("etf.splitSaved"), `${formatEtf(total)} · ${transaction.date}`);
      onDone();
    },
  });
  const rows = useStore(form.store, state => state.values.rows);
  const draft = useStore(form.store, state => state.values.draft);
  // The parts as they would be with the open one in its place.
  const shown: Draft[] =
    editing === null ? rows : editing === "new" ? [...rows, draft] : rows.map((r, i) => (i === editing ? draft : r));
  const cents = splitCents(shown, total);
  const left = total - cents.reduce((sum, c) => sum + c, 0);
  const draftValue = parsePositive(draft.value);
  const draftReady = draft.etfId !== "" && draftValue !== null && (draft.mode === "amount" || draftValue <= 100);
  const both = (c: number) => `${formatEtf(c)} · ${formatPercent(percentOf(c, total), language)}`;
  const fundName = (id: string) => funds.find(f => f.id === id)?.name ?? "?";

  const open = (at: "new" | number) => {
    const row = at === "new" ? emptyDraft : rows[at]!;
    form.setFieldValue("draft", { etfId: row.etfId, mode: row.mode, value: row.value });
    setEditing(at);
  };
  const done = () => {
    if (editing === "new") form.pushFieldValue("rows", newRow(draft));
    else if (editing !== null) {
      form.replaceFieldValue("rows", editing, { ...rows[editing]!, ...draft });
    }
    setEditing(null);
  };
  const remove = (i: number) => {
    void form.removeFieldValue("rows", i);
    if (editing === i) setEditing(null);
    else if (typeof editing === "number" && editing > i) setEditing(editing - 1);
  };

  // The open part: its fund (each fund once), € or %, and the amount or share.
  const editor = (at: number) => {
    const taken = new Set(rows.filter((_, j) => j !== editing).map(r => r.etfId));
    const options = funds
      .filter(f => !taken.has(f.id))
      .map(f => ({ id: f.id, label: `${f.name} · ${f.isin}`, text: f.name }));
    return (
      <fieldset key="editor" className="flex flex-col gap-3 rounded-xl border border-border p-3">
        <legend className="sr-only">{t(editing === "new" ? "etf.addPart" : "etf.editPart")}</legend>
        <form.AppField name="draft.etfId">
          {field => <field.SelectField label={t("etf.fund")} options={options} placeholder={t("etf.pickFund")} />}
        </form.AppField>
        <div className="grid grid-cols-2 items-end gap-3">
          <form.AppField name="draft.mode">
            {field => (
              <field.ToggleField
                label={t("etf.splitBy")}
                options={[
                  { id: "amount", label: currencySymbol(transaction.currency, language), tone: "accent" },
                  { id: "percent", label: "%", tone: "accent" },
                ]}
              />
            )}
          </form.AppField>
          <form.AppField name="draft.value">
            {field => (
              <field.TextField
                label={draft.mode === "percent" ? t("etf.share") : t("etf.amount")}
                type="number"
                min="0"
                max={draft.mode === "percent" ? "100" : undefined}
                step={draft.mode === "percent" ? "any" : "0.01"}
                placeholder="0"
              />
            )}
          </form.AppField>
        </div>
        {cents[at]! > 0 && <p className="text-sm text-muted tabular-nums">= {both(cents[at]!)}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onPress={() => setEditing(null)}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" isDisabled={!draftReady} onPress={done}>
            {t("etf.partDone")}
          </Button>
        </div>
      </fieldset>
    );
  };

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={t("common.saveChanges")}
        isDisabled={left < 0 || editing !== null}
      >
        <p className="text-sm">
          {transaction.date} · {formatEtf(total)}
        </p>
        {funds.length === 0 && <p className="text-sm text-muted">{t("etf.noFunds")}</p>}
        {rows.length > 0 && (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row, i) =>
              editing === i ? (
                <li key={row.key} className="py-2">
                  {editor(i)}
                </li>
              ) : (
                <li key={row.key} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{fundName(row.etfId)}</span>
                  <span className="tabular-nums">{formatEtf(cents[i]!)}</span>
                  <span className="w-16 text-right text-muted tabular-nums">
                    {formatPercent(percentOf(cents[i]!, total), language)}
                  </span>
                  <RowActions
                    onEdit={editing === null ? () => open(i) : undefined}
                    onDelete={() => remove(i)}
                  />
                </li>
              ),
            )}
          </ul>
        )}
        {editing === "new" && editor(rows.length)}
        {editing === null && (
          <Button
            variant="secondary"
            className="self-start"
            isDisabled={rows.length >= funds.length}
            onPress={() => open("new")}
          >
            <Plus />
            {t("etf.addPart")}
          </Button>
        )}
        <p className={`text-sm tabular-nums ${left < 0 ? "text-danger" : "text-muted"}`}>
          {left < 0 ? t("etf.splitTooMuch", { amount: both(-left) }) : t("etf.notSplit", { amount: both(left) })}
        </p>
        {editing !== null && <p className="text-sm text-muted">{t("etf.finishPart")}</p>}
      </form.ModalForm>
    </form.AppForm>
  );
}

// The colour of a transfer's split button: light green once it is split among the funds in full,
// light orange while some of it is not split yet.
export function useSplitTone() {
  const { allocations } = useEtf();
  return (tx: SavingsTransaction) => {
    const split = partsOf(allocations, tx.transferId).reduce((sum, p) => sum + p.amountCents, 0);
    return split >= tx.amountCents
      ? "bg-success-soft text-success-soft-foreground"
      : "bg-warning-soft text-warning-soft-foreground";
  };
}

// What opens under a transfer's row: how much of it went into (or came out of) each fund, as an
// amount and a share, and what is not split yet.
export function useSplitDetails() {
  const { t, language } = useI18n();
  const { funds, allocations, formatEtf } = useEtf();
  return (tx: SavingsTransaction) => {
    const parts = partsOf(allocations, tx.transferId);
    const left = tx.amountCents - parts.reduce((sum, p) => sum + p.amountCents, 0);
    const rows: [string, number][] = [
      ...parts.map((p): [string, number] => [funds.find(f => f.id === p.etfId)?.name ?? "?", p.amountCents]),
      ...(left > 0 ? [[t("etf.notSplitLabel"), left] as [string, number]] : []),
    ];
    return (
      <dl className="grid grid-cols-[max-content_max-content_1fr] gap-x-6 gap-y-1 py-1 text-sm whitespace-normal">
        {rows.map(([name, cents]) => (
          <Fragment key={name}>
            <dt className={name === t("etf.notSplitLabel") ? "text-muted" : undefined}>{name}</dt>
            <dd className="tabular-nums">{formatEtf(cents)}</dd>
            <dd className="text-muted tabular-nums">{formatPercent(percentOf(cents, tx.amountCents), language)}</dd>
          </Fragment>
        ))}
      </dl>
    );
  };
}

type FundRow = { id: string; name: string; isin: string; cents: number };

const column = recordColumns<FundRow>();

// How much went into each fund across the transfers shown (money taken out counts against it),
// and how much is not split yet.
export function useFundTotals(transactions: SavingsTransaction[]) {
  const { t } = useI18n();
  const { funds, allocations } = useEtf();
  return useMemo(() => {
    const byFund = new Map<string, number>();
    let left = 0;
    for (const tx of transactions) {
      const sign = signedAmount(tx) < 0 ? -1 : 1;
      const parts = partsOf(allocations, tx.transferId);
      for (const p of parts) byFund.set(p.etfId, (byFund.get(p.etfId) ?? 0) + sign * p.amountCents);
      left += sign * (tx.amountCents - parts.reduce((sum, p) => sum + p.amountCents, 0));
    }
    const named: FundRow[] = funds
      .filter(f => byFund.has(f.id))
      .map(f => ({ id: f.id, name: f.name, isin: f.isin, cents: byFund.get(f.id)! }));
    return left !== 0 ? [...named, { id: "left", name: t("etf.notSplitLabel"), isin: "", cents: left }] : named;
  }, [transactions, allocations, funds, t]);
}

export function FundsTable({ transactions }: { transactions: SavingsTransaction[] }) {
  const { t } = useI18n();
  const { formatEtf } = useEtf();
  const rows = useFundTotals(transactions);

  const columns = [
    column.accessor("name", {
      header: t("etf.fundName"),
      enableSorting: true,
      sortFn: "text",
      meta: { isRowHeader: true },
      cell: ({ row, getValue }) => (
        <span className={row.original.id === "left" ? "text-muted" : "font-medium"}>{getValue()}</span>
      ),
    }),
    column.accessor("isin", { header: t("etf.isin"), meta: { className: "font-mono" } }),
    column.accessor("cents", {
      header: t("etf.invested"),
      enableSorting: true,
      sortFn: "basic",
      cell: ({ getValue }) => <Money cents={getValue()} format={formatEtf} />,
    }),
  ];

  return <RecordTable label={t("etf.byFund")} data={rows} columns={columns} getRowId={r => r.id} paged={false} />;
}
