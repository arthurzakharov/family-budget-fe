import { Fragment, useMemo } from "react";
import { Plus, TrashBin } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { useStore } from "@tanstack/react-form";
import { api, errorCode, request } from "@client/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { notify } from "@client/utils/notify";
import { useAppForm } from "@client/components/form";
import { Money } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { signedAmount } from "@shared/transactions";
import { parsePositive, percentOf, splitCents, type SplitMode } from "@shared/etf-split";
import type { EtfAllocation, SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

// Units for display: up to six decimals, as brokers show them.
export const formatUnits = (units: number, language: string) =>
  units.toLocaleString(language === "ru" ? "ru-RU" : "en-GB", { maximumFractionDigits: 6 });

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

// One part as typed: a fund, its amount or share (see SplitMode) and the units, if known. `key`
// keeps React's rows apart while parts are added and taken away.
type PartRow = { key: string; etfId: string; mode: SplitMode; value: string; units: string };

const newRow = (over: Partial<PartRow> = {}): PartRow => ({
  key: crypto.randomUUID(),
  etfId: "",
  mode: "amount",
  value: "",
  units: "",
  ...over,
});

// Splits a transfer to or from ETFs among the funds, one fund at a time: "+" adds a part, which
// takes a fund, an amount or a share of the transfer, and the units. Together the parts are at
// most the transfer's amount; what is left stays not split, shown as an amount and a share.
// Shown inside a FormModal.
export function SplitForm({ transaction, onDone }: { transaction: SavingsTransaction; onDone: () => void }) {
  const { t, language } = useI18n();
  const { funds, allocations, formatEtf } = useEtf();
  const total = transaction.amountCents;
  // The server answers with the transfer's new parts; the other transfers' stay as cached.
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (json: {
      parts: { etfId: string; amountCents: number; units: number | null; percent: number | null }[];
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
          units: p.units == null ? "" : String(p.units),
        }),
      ),
    },
    onSubmit: async ({ value }) => {
      const cents = splitCents(value.rows, total);
      const parts = value.rows
        .map((r, i) => ({
          etfId: r.etfId,
          amountCents: cents[i]!,
          units: parsePositive(r.units),
          // Kept so the part opens as a share again.
          percent: r.mode === "percent" ? parsePositive(r.value) : null,
        }))
        .filter(p => p.etfId !== "" && p.amountCents > 0);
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
  const cents = splitCents(rows, total);
  const left = total - cents.reduce((sum, c) => sum + c, 0);
  // A part with an amount needs its fund.
  const incomplete = rows.some((r, i) => r.etfId === "" && cents[i]! > 0);
  const symbol = currencySymbol(transaction.currency, language);
  const modes = [
    { id: "amount", label: symbol },
    { id: "percent", label: "%" },
  ];
  const both = (c: number) => `${formatEtf(c)} · ${formatPercent(percentOf(c, total), language)}`;

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={t("common.saveChanges")}
        isDisabled={left < 0 || incomplete}
      >
        <p className="text-sm">
          {transaction.date} · {formatEtf(total)}
        </p>
        {funds.length === 0 ? (
          <p className="text-sm text-muted">{t("etf.noFunds")}</p>
        ) : (
          <p className="text-sm text-muted">{t("etf.unitsHint")}</p>
        )}
        {rows.map((row, i) => {
          // Each fund once: the others' funds are not offered.
          const taken = new Set(rows.filter((_, j) => j !== i).map(r => r.etfId));
          const options = funds
            .filter(f => !taken.has(f.id))
            .map(f => ({ id: f.id, label: `${f.name} · ${f.isin}`, text: f.name }));
          return (
            <fieldset key={row.key} className="flex flex-col gap-3 rounded-xl border border-border p-3">
              <legend className="sr-only">{t("etf.part", { n: i + 1 })}</legend>
              <div className="flex items-end gap-2">
                <form.AppField name={`rows[${i}].etfId`}>
                  {field => <field.SelectField label={t("etf.fund")} options={options} placeholder={t("etf.pickFund")} />}
                </form.AppField>
                <Button
                  isIconOnly
                  variant="ghost"
                  aria-label={t("etf.removePart")}
                  onPress={() => form.removeFieldValue("rows", i)}
                >
                  <TrashBin />
                </Button>
              </div>
              <div className="grid grid-cols-[5rem_1fr_1fr] gap-3">
                <form.AppField name={`rows[${i}].mode`}>
                  {field => <field.SelectField label={`${symbol} / %`} options={modes} />}
                </form.AppField>
                <form.AppField name={`rows[${i}].value`}>
                  {field => (
                    <field.TextField
                      label={row.mode === "percent" ? t("etf.share") : t("etf.amount")}
                      type="number"
                      min="0"
                      max={row.mode === "percent" ? "100" : undefined}
                      step={row.mode === "percent" ? "any" : "0.01"}
                      placeholder="0"
                    />
                  )}
                </form.AppField>
                <form.AppField name={`rows[${i}].units`}>
                  {field => <field.TextField label={t("etf.units")} type="number" min="0" step="any" placeholder="—" />}
                </form.AppField>
              </div>
              {cents[i]! > 0 && <p className="text-sm text-muted tabular-nums">= {both(cents[i]!)}</p>}
            </fieldset>
          );
        })}
        <Button
          variant="secondary"
          className="self-start"
          isDisabled={rows.length >= funds.length}
          onPress={() => form.pushFieldValue("rows", newRow())}
        >
          <Plus />
          {t("etf.addPart")}
        </Button>
        <p className={`text-sm tabular-nums ${left < 0 ? "text-danger" : "text-muted"}`}>
          {left < 0 ? t("etf.splitTooMuch", { amount: both(-left) }) : t("etf.notSplit", { amount: both(left) })}
        </p>
      </form.ModalForm>
    </form.AppForm>
  );
}

// What opens under a transfer's row: how much of it went into (or came out of) each fund, as an
// amount and a share, and what is not split yet.
export function useSplitDetails() {
  const { t, language } = useI18n();
  const { funds, allocations, formatEtf } = useEtf();
  return (tx: SavingsTransaction) => {
    const parts = partsOf(allocations, tx.transferId);
    const left = tx.amountCents - parts.reduce((sum, p) => sum + p.amountCents, 0);
    const rows: [string, number, number | null][] = [
      ...parts.map((p): [string, number, number | null] => [
        funds.find(f => f.id === p.etfId)?.name ?? "?",
        p.amountCents,
        p.units,
      ]),
      ...(left > 0 ? [[t("etf.notSplitLabel"), left, null] as [string, number, null]] : []),
    ];
    return (
      <dl className="grid grid-cols-[max-content_max-content_max-content_1fr] gap-x-6 gap-y-1 py-1 text-sm whitespace-normal">
        {rows.map(([name, cents, units]) => (
          <Fragment key={name}>
            <dt className={name === t("etf.notSplitLabel") ? "text-muted" : undefined}>{name}</dt>
            <dd className="tabular-nums">{formatEtf(cents)}</dd>
            <dd className="text-muted tabular-nums">{formatPercent(percentOf(cents, tx.amountCents), language)}</dd>
            <dd className="text-muted tabular-nums">
              {units !== null && t("etf.unitsCount", { units: formatUnits(units, language) })}
            </dd>
          </Fragment>
        ))}
      </dl>
    );
  };
}

type FundRow = {
  id: string;
  name: string;
  isin: string;
  cents: number;
  // Units held: bought minus sold; null when some part has none entered
  units: number | null;
  // Units at the fund's current price, in the transfers' currency; null when not known
  valueCents: number | null;
};

const column = recordColumns<FundRow>();

// How much went into each fund across the transfers shown (money taken out counts against it),
// the units held and what they are worth at the last fetched price, and how much is not split
// yet. The totals add up the funds whose value is known, so gain compares like with like.
export function useFundValues(transactions: SavingsTransaction[]) {
  const { t } = useI18n();
  const { funds, allocations, toEtf } = useEtf();
  return useMemo(() => {
    const byFund = new Map<string, { cents: number; units: number | null }>();
    let left = 0;
    for (const tx of transactions) {
      const sign = signedAmount(tx) < 0 ? -1 : 1;
      const parts = partsOf(allocations, tx.transferId);
      for (const p of parts) {
        const held = byFund.get(p.etfId) ?? { cents: 0, units: 0 };
        byFund.set(p.etfId, {
          cents: held.cents + sign * p.amountCents,
          units: held.units === null || p.units === null ? null : held.units + sign * p.units,
        });
      }
      left += sign * (tx.amountCents - parts.reduce((sum, p) => sum + p.amountCents, 0));
    }
    const named: FundRow[] = funds
      .filter(f => byFund.has(f.id))
      .map(f => {
        const { cents, units } = byFund.get(f.id)!;
        const value =
          units === null || f.price === null || f.priceCurrency === null
            ? null
            : toEtf(units * f.price * 100, f.priceCurrency);
        return {
          id: f.id,
          name: f.name,
          isin: f.isin,
          cents,
          units,
          valueCents: value === null ? null : Math.round(value),
        };
      });
    const valued = named.filter(r => r.valueCents !== null);
    const rows =
      left !== 0
        ? [...named, { id: "left", name: t("etf.notSplitLabel"), isin: "", cents: left, units: null, valueCents: null }]
        : named;
    return {
      rows,
      // Over the funds with a known value only
      valued: valued.length,
      investedValued: valued.reduce((sum, r) => sum + r.cents, 0),
      valueCents: valued.reduce((sum, r) => sum + r.valueCents!, 0),
    };
  }, [transactions, allocations, funds, toEtf, t]);
}

export function FundsTable({ transactions }: { transactions: SavingsTransaction[] }) {
  const { t, language } = useI18n();
  const { formatEtf } = useEtf();
  const { rows } = useFundValues(transactions);
  const dash = <span className="text-muted">—</span>;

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
    column.accessor("units", {
      header: t("etf.units"),
      meta: { className: "tabular-nums" },
      cell: ({ getValue }) => {
        const units = getValue();
        return units === null ? dash : formatUnits(units, language);
      },
    }),
    column.accessor("valueCents", {
      header: t("etf.value"),
      cell: ({ getValue }) => {
        const value = getValue();
        return value === null ? dash : <Money cents={value} format={formatEtf} />;
      },
    }),
    column.display({
      id: "gain",
      header: t("etf.gain"),
      cell: ({ row: { original: r } }) =>
        r.valueCents === null ? dash : <Money cents={r.valueCents - r.cents} format={formatEtf} signed />,
    }),
  ];

  return <RecordTable label={t("etf.byFund")} data={rows} columns={columns} getRowId={r => r.id} paged={false} />;
}
