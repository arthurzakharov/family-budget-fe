import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useDeleteMutation, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { FormModal, useAppForm } from "@client/components/form";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { editingRow, Message, RowActions, Section, SetupNeeded } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { moneySources } from "@shared/expenses";
import { useMoney } from "@client/context/currency";
import type { Account, CurrencyCode, MoneySource } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Account>();

// The account being added (of `kind`) or edited (`record`).
type Dialog = { open: boolean; kind: MoneySource; record: Account | null };

// Admin only: the bank and cash accounts records can name, one list for each. An account some
// record uses cannot be deleted. Accounts are in one of the turned-on currencies, so while
// there are none the page sends the admin to the currencies first.
export function Accounts() {
  const { t } = useI18n();
  // Whether an account is in use changes with every record, so the list is fetched afresh here.
  const accounts = useQuery({ ...queries.accounts, refetchOnMount: "always" });
  const [dialog, setDialog] = useState<Dialog>({ open: false, kind: "bank", record: null });
  const remove = useDeleteMutation(queries.accounts, id =>
    request(api.expenses.accounts[":id"].$delete({ param: { id } })),
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();
  const navigate = useNavigate();
  const { settings, isLoading: currenciesLoading } = useMoney();
  const noCurrency = !currenciesLoading && settings.enabled.length === 0;

  const open = (kind: MoneySource, record: Account | null) => setDialog({ open: true, kind, record });

  const onSaved = (account: Account) => {
    if (dialog.record) notify.updated(t("accounts.renamed"), account.name);
    else notify.created(t("accounts.added"), account.name);
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (account: Account) => {
    if (!(await confirmDelete(t("accounts.confirmDelete", { name: `«${account.name}»` })))) return;
    try {
      await deleting.track(account.id, () => remove.mutateAsync(account.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("accounts.deleted"), account.name);
  };

  const columns = [
    column.accessor("name", {
      header: t("accounts.name"),
      enableSorting: true,
      sortFn: "text",
      meta: { isRowHeader: true },
      cell: ({ row, getValue }) => (
        <>
          {getValue()}
          <Chip size="sm" color={row.original.inUse ? "success" : "default"} variant="soft" className="ml-2">
            {t(row.original.inUse ? "common.inUse" : "common.notInUse")}
          </Chip>
        </>
      ),
    }),
    column.accessor("currency", { header: t("currency.label"), enableSorting: true, sortFn: "text" }),
    column.accessor("iban", {
      header: t("accounts.iban"),
      cell: ({ getValue }) => formatIban(getValue()) || "—",
    }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("common.edit") },
      cell: ({ row: { original: account } }) => (
        <RowActions
          onEdit={() => open(account.kind, account)}
          // An account with records stays; the server would refuse anyway.
          {...(!account.inUse && { onDelete: () => onDelete(account) })}
          isDeleting={deleting.isPending(account.id)}
        />
      ),
    }),
  ];

  const all = accounts.data ?? none;

  return (
    <>
      {noCurrency && (
        <SetupNeeded
          isAdmin
          text={t("setup.needCurrency")}
          action={{ label: t("setup.toCurrencies"), onPress: () => navigate({ to: "/money-flow/currencies" }) }}
        />
      )}
      <Message error={errorCode(remove.error ?? accounts.error)} />
      {moneySources.map(kind => (
        <Section
          key={kind}
          title={t(`accounts.title.${kind}`)}
          description={t(`accounts.hint.${kind}`)}
          actions={
            <Button isDisabled={noCurrency} onPress={() => open(kind, null)}>
              <Plus className="size-4" />
              {t("common.add")}
            </Button>
          }
        >
          <RecordTable
            label={t(`accounts.title.${kind}`)}
            emptyText={t(`accounts.empty.${kind}`)}
            data={all.filter(a => a.kind === kind)}
            columns={columns}
            getRowId={a => a.id}
            paged={false}
            rowClassName={a => editingRow(dialog.open && a.id === dialog.record?.id)}
          />
        </Section>
      ))}

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t(`accounts.add.${dialog.kind}`)}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
        size="sm"
      >
        <AccountForm kind={dialog.kind} editing={dialog.record} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}

type AccountJson = { name: string; currency?: CurrencyCode; iban: string };

// An IBAN in groups of four, as people read it: DE89 3704 0044 …; "" for none.
const formatIban = (iban: string | null) => iban?.replace(/(.{4})(?=.)/g, "$1 ") ?? "";

// Adds an account of `kind`, or edits `editing` when given.
// Its currency is picked once, when it is added; editing keeps it. A bank account may keep its
// IBAN, so statement rows to or from it are imported as transfers with it.
function AccountForm({
  kind,
  editing,
  onSaved,
}: {
  kind: MoneySource;
  editing: Account | null;
  onSaved: (saved: Account) => void;
}) {
  const { t } = useI18n();
  const { settings } = useMoney();
  const currencies = settings.enabled;
  const save = useSaveMutation(queries.accounts, (json: AccountJson) =>
    request(
      editing
        ? api.expenses.accounts[":id"].$put({ param: { id: editing.id }, json: { name: json.name, iban: json.iban } })
        : api.expenses.accounts.$post({ json: { name: json.name, kind, currency: json.currency, iban: json.iban } }),
    ),
  );
  const form = useAppForm({
    defaultValues: {
      name: editing?.name ?? "",
      currency: editing?.currency ?? settings.default ?? currencies[0],
      iban: formatIban(editing?.iban ?? null),
    },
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
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={editing ? t("common.saveChanges") : t("common.add")}
      >
        <form.AppField name="name">
          {field => <field.TextField label={t("accounts.name")} type="text" required autoFocus maxLength={100} />}
        </form.AppField>
        {editing ? (
          <p className="text-sm text-muted">{t("accounts.currencyFixed", { currency: editing.currency })}</p>
        ) : (
          <form.AppField name="currency">
            {field => (
              <field.SelectField
                label={t("currency.label")}
                isRequired
                options={currencies.map(c => ({ id: c, label: c }))}
              />
            )}
          </form.AppField>
        )}
        {kind === "bank" && (
          <>
            <form.AppField name="iban">
              {field => (
                <field.TextField
                  label={t("accounts.iban")}
                  type="text"
                  maxLength={42}
                  autoComplete="off"
                  placeholder="DE00 0000 0000 0000 0000 00"
                />
              )}
            </form.AppField>
            <p className="text-sm text-muted">{t("accounts.ibanHint")}</p>
          </>
        )}
      </form.ModalForm>
    </form.AppForm>
  );
}
