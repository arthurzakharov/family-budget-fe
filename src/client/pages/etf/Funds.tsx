import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useUpdateEtfPrices } from "@client/context/etf";
import { PricesError, PricesUpdater } from "@client/components/crypto/PricesUpdater";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { closedDialog, FormModal, useAppForm, type RecordDialog } from "@client/components/form";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, PanelActions, RowActions, Section } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { formatAmount } from "@client/utils/format";
import type { Etf } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Etf>();

// Admin only, a tab of the settings' lists: the funds the family saves in, by ISIN and name, with their last
// fetched price. Money put into ETFs is split among them in the ETF page's transactions table. A fund some
// split names cannot be deleted.
export function Funds() {
  const { t } = useI18n();
  // Whether a fund is in use changes with every split, so the list is fetched afresh here.
  const funds = useQuery({ ...queries.etfFunds, refetchOnMount: "always" });
  const [dialog, setDialog] = useState<RecordDialog<Etf>>(closedDialog);
  const remove = useDeleteMutation(queries.etfFunds, id => request(api.etf.funds[":id"].$delete({ param: { id } })));
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();
  const updatePrices = useUpdateEtfPrices();
  // The latest price any fund has; prices are fetched for all funds at once.
  const pricesFetchedAt = (funds.data ?? none).reduce<string | null>(
    (latest, f) => (f.priceFetchedAt && (!latest || f.priceFetchedAt > latest) ? f.priceFetchedAt : latest),
    null,
  );

  const open = (record: Etf | null) => setDialog({ open: true, record });

  const onSaved = (fund: Etf) => {
    if (dialog.record) notify.updated(t("etf.fundUpdated"), fund.name);
    else notify.created(t("etf.fundAdded"), fund.name);
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (fund: Etf) => {
    if (!(await confirmDelete(t("etf.confirmDeleteFund", { name: `«${fund.name}»` })))) return;
    try {
      await deleting.track(fund.id, () => remove.mutateAsync(fund.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("etf.fundDeleted"), fund.name);
  };

  const columns = [
    column.accessor("name", {
      header: t("etf.fundName"),
      enableSorting: true,
      sortFn: "text",
      meta: { isRowHeader: true, className: "font-medium" },
      cell: ({ row, getValue }) => (
        <span className="inline-flex items-center gap-2">
          {getValue()}
          <Chip size="sm" color={row.original.inUse ? "success" : "default"} variant="soft">
            {t(row.original.inUse ? "common.inUse" : "common.notInUse")}
          </Chip>
        </span>
      ),
    }),
    column.accessor("isin", {
      header: t("etf.isin"),
      enableSorting: true,
      sortFn: "text",
      meta: { className: "font-mono" },
    }),
    column.accessor("symbol", {
      header: t("etf.symbol"),
      meta: { className: "font-mono" },
      cell: ({ getValue }) => getValue() ?? <span className="text-muted">—</span>,
    }),
    column.accessor("price", {
      header: t("etf.price"),
      cell: ({ row: { original: fund } }) =>
        fund.price === null || fund.priceCurrency === null ? (
          <span className="text-muted">—</span>
        ) : (
          <span className="tabular-nums">{formatAmount(fund.price, fund.priceCurrency)}</span>
        ),
    }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("common.edit") },
      cell: ({ row: { original: fund } }) => (
        <RowActions
          onEdit={() => open(fund)}
          onDelete={() => onDelete(fund)}
          // A fund some split names stays; the server would refuse anyway.
          {...(fund.inUse && { deleteBlocked: t("errors.etfInUse") })}
          isDeleting={deleting.isPending(fund.id)}
        />
      ),
    }),
  ];

  return (
    <>
      <PanelActions>
        <PricesUpdater update={updatePrices} pricesFetchedAt={pricesFetchedAt} />
        {/* Add stays at the right edge, as on the other settings tabs. */}
        <Button onPress={() => open(null)}>
          <Plus className="size-4" />
          {t("common.add")}
        </Button>
      </PanelActions>
      <Section>
        <Message error={errorCode(remove.error ?? funds.error)} />
        <PricesError update={updatePrices} />
        <RecordTable
          label={t("etf.funds")}
          emptyText={t("etf.noFunds")}
          data={funds.data ?? none}
          columns={columns}
          getRowId={f => f.id}
          rowClassName={f => editingRow(dialog.open && f.id === dialog.record?.id)}
          paged={false}
        />
      </Section>

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t("etf.addFund")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
        size="sm"
      >
        <FundForm editing={dialog.record} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}

// Adds a fund, or changes `editing` when given: its ISIN and name.
function FundForm({ editing, onSaved }: { editing: Etf | null; onSaved: (fund: Etf) => void }) {
  const { t } = useI18n();
  const save = useSaveMutation(queries.etfFunds, (json: { isin: string; name: string; symbol: string }) =>
    request(editing ? api.etf.funds[":id"].$put({ param: { id: editing.id }, json }) : api.etf.funds.$post({ json })),
  );
  const form = useAppForm({
    defaultValues: { isin: editing?.isin ?? "", name: editing?.name ?? "", symbol: editing?.symbol ?? "" },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync(value);
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={editing ? t("common.saveChanges") : t("common.add")}>
        <form.AppField name="isin">
          {field => (
            <field.TextField
              label={t("etf.isin")}
              type="text"
              required
              autoFocus
              maxLength={20}
              placeholder="IE00B4L5Y983"
            />
          )}
        </form.AppField>
        <form.AppField name="name">
          {field => <field.TextField label={t("etf.fundName")} type="text" required maxLength={100} />}
        </form.AppField>
        <form.AppField name="symbol">
          {field => <field.TextField label={t("etf.symbol")} type="text" maxLength={20} placeholder="EUNL.DE" />}
        </form.AppField>
        <p className="text-sm text-muted">{t("etf.symbolHint")}</p>
      </form.ModalForm>
    </form.AppForm>
  );
}
