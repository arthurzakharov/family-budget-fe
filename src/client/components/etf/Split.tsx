import { Fragment, useMemo } from "react";
import { useStore } from "@tanstack/react-form";
import { api, errorCode, request, toCents } from "@client/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useEtf } from "@client/context/etf";
import { notify } from "@client/utils/notify";
import { useAppForm } from "@client/components/form";
import { Money } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { signedAmount } from "@shared/transactions";
import type { EtfAllocation, SavingsTransaction } from "@arthurzakharov/family-budget-be-client";

// Units as typed ("0,5486" or "0.5486"); null when left empty or not a positive number.
const parseUnits = (text: string) => {
  const units = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(units) && units > 0 ? units : null;
};

// Units for display: up to six decimals, as brokers show them.
export const formatUnits = (units: number, language: string) =>
  units.toLocaleString(language === "ru" ? "ru-RU" : "en-GB", { maximumFractionDigits: 6 });

// A transfer's split: its parts, by fund.
const partsOf = (allocations: EtfAllocation[], transferId: string) =>
  allocations.filter(a => a.transferId === transferId);

// Splits a transfer to or from ETFs among the funds: one amount per fund, at most the transfer's
// amount; what is left stays not split. Shown inside a FormModal.
export function SplitForm({ transaction, onDone }: { transaction: SavingsTransaction; onDone: () => void }) {
  const { t } = useI18n();
  const { funds, allocations, formatEtf } = useEtf();
  const parts = partsOf(allocations, transaction.transferId);
  // The server answers with the transfer's new parts; the other transfers' stay as cached.
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (json: { parts: { etfId: string; amountCents: number; units: number | null }[] }) =>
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
      amounts: Object.fromEntries(
        funds.map(f => {
          const part = parts.find(p => p.etfId === f.id);
          return [f.id, part ? String(part.amountCents / 100) : ""];
        }),
      ) as Record<string, string>,
      units: Object.fromEntries(
        funds.map(f => {
          const units = parts.find(p => p.etfId === f.id)?.units;
          return [f.id, units == null ? "" : String(units)];
        }),
      ) as Record<string, string>,
    },
    onSubmit: async ({ value }) => {
      const picked = Object.entries(value.amounts)
        .map(([etfId, amount]) => ({
          etfId,
          amountCents: toCents(amount || "0"),
          units: parseUnits(value.units[etfId] ?? ""),
        }))
        .filter(p => p.amountCents > 0);
      try {
        await save.mutateAsync({ parts: picked });
      } catch {
        return; // shown from save.error
      }
      notify.updated(t("etf.splitSaved"), `${formatEtf(transaction.amountCents)} · ${transaction.date}`);
      onDone();
    },
  });
  const amounts = useStore(form.store, state => state.values.amounts);
  const split = Object.values(amounts).reduce((sum, amount) => sum + toCents(amount || "0"), 0);
  const left = transaction.amountCents - split;

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={t("common.saveChanges")} isDisabled={left < 0}>
        <p className="text-sm">
          {transaction.date} · {formatEtf(transaction.amountCents)}
        </p>
        {funds.length === 0 && <p className="text-sm text-muted">{t("etf.noFunds")}</p>}
        {funds.length > 0 && <p className="text-sm text-muted">{t("etf.unitsHint")}</p>}
        {funds.map(f => (
          <fieldset key={f.id} className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">
              {f.name} · <span className="font-mono text-muted">{f.isin}</span>
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <form.AppField name={`amounts.${f.id}`}>
                {field => <field.TextField label={t("etf.amount")} type="number" min="0" step="0.01" placeholder="0" />}
              </form.AppField>
              <form.AppField name={`units.${f.id}`}>
                {field => <field.TextField label={t("etf.units")} type="number" min="0" step="any" placeholder="—" />}
              </form.AppField>
            </div>
          </fieldset>
        ))}
        <p className={`text-sm ${left < 0 ? "text-danger" : "text-muted"}`}>
          {left < 0
            ? t("etf.splitTooMuch", { amount: formatEtf(-left) })
            : t("etf.notSplit", { amount: formatEtf(left) })}
        </p>
      </form.ModalForm>
    </form.AppForm>
  );
}

// What opens under a transfer's row: how much of it went into (or came out of) each fund, and
// what is not split yet.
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
      <dl className="grid grid-cols-[max-content_max-content_1fr] gap-x-6 gap-y-1 py-1 text-sm whitespace-normal">
        {rows.map(([name, cents, units]) => (
          <Fragment key={name}>
            <dt className={name === t("etf.notSplitLabel") ? "text-muted" : undefined}>{name}</dt>
            <dd className="tabular-nums">{formatEtf(cents)}</dd>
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
