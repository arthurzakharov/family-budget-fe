import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request, toCents } from "@client/api";
import { none, queries, useDeleteMutation, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { FormModal, useAppForm, useFieldContext } from "@client/components/form";
import { AccountIcon } from "@client/components/AccountIcon";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { CheckboxField, editingRow, Field, Message, Money, RowActions, Section, SetupNeeded } from "@client/components/ui";
import { ListTitle, toDate } from "@client/components/PeriodFilter";
import { formatCents } from "@client/utils/format";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { moneySources } from "@shared/expenses";
import { useMoney } from "@client/context/currency";
import type { Account, AccountPurpose, CurrencyCode, MoneySource } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Account>();

// The account being added (of `kind`) or edited (`record`).
type Dialog = { open: boolean; kind: MoneySource; record: Account | null };

// Admin only: the bank and cash accounts records can name, one list for each. An account some
// record uses cannot be deleted. Accounts are in one of the turned-on currencies, so while
// there are none the page sends the admin to the currencies first.
export function Accounts() {
  const { t, language } = useI18n();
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
        <span className="inline-flex items-center gap-2">
          <AccountIcon account={row.original} />
          {getValue()}
          <Chip size="sm" color={row.original.inUse ? "success" : "default"} variant="soft" className="ml-2">
            {t(row.original.inUse ? "common.inUse" : "common.notInUse")}
          </Chip>
        </span>
      ),
    }),
    column.accessor("currency", { header: t("currency.label"), enableSorting: true, sortFn: "text" }),
    // What it holds today
    column.accessor("balanceCents", {
      id: "balance",
      header: t("accounts.balance"),
      enableSorting: true,
      sortFn: "basic",
      // Only everyday money has a balance; savings show on their own pages.
      cell: ({ row }) => balance(row.original),
    }),
    column.accessor(a => a.purposes.map(p => t(`purpose.${p}`)).join(", "), {
      id: "purposes",
      header: t("accounts.purposes"),
    }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("common.edit") },
      cell: ({ row: { original: account } }) => (
        <RowActions
          onEdit={() => open(account.kind, account)}
          onDelete={() => onDelete(account)}
          // An account with records stays; the server would refuse anyway.
          {...(account.inUse && { deleteBlocked: t("errors.accountInUse") })}
          isDeleting={deleting.isPending(account.id)}
        />
      ),
    }),
  ];

  // Only everyday money has a balance; savings show on their own pages.
  const balance = (a: Account) =>
    a.purposes.includes("current") ? (
      <Money cents={a.balanceCents} format={c => formatCents(c, a.currency)} signed />
    ) : (
      "—"
    );

  // What opens under an account's row: its IBANs, what it is used for, balance, currency, and the
  // opening balance the balance counts from.
  const details = (a: Account) => {
    const items: [string, ReactNode][] = [
      ...(a.kind === "bank" ? [[t("accounts.iban"), formatIban(a.iban) || "—"] as [string, ReactNode]] : []),
      ...(a.debitIban ? [[t("accounts.debitIban"), formatIban(a.debitIban)] as [string, ReactNode]] : []),
      [t("accounts.purposes"), a.purposes.map(p => t(`purpose.${p}`)).join(", ")],
      [t("accounts.balance"), balance(a)],
      [t("currency.label"), a.currency],
      [
        t("accounts.opening"),
        a.openingDate === null && a.openingBalanceCents === 0
          ? "—"
          : t(a.openingDate === null ? "accounts.openingAlways" : "accounts.openingOn", {
              amount: formatCents(a.openingBalanceCents, a.currency),
              date: a.openingDate === null ? "" : formatDay(a.openingDate, language),
            }),
      ],
    ];
    return (
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 py-1 text-sm whitespace-normal">
        {items.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    );
  };

  const all = accounts.data ?? none;

  return (
    <>
      {noCurrency && (
        <SetupNeeded
          isAdmin
          text={t("setup.needCurrency")}
          action={{ label: t("setup.toCurrencies"), onPress: () => navigate({ to: "/settings", search: { section: "moneyFlow", tab: "currencies" } }) }}
        />
      )}
      <Message error={errorCode(remove.error ?? accounts.error)} />
      {moneySources.map(kind => (
        <Fragment key={kind}>
          <ListTitle
            title={t(`accounts.title.${kind}`)}
            actions={
              <Button isDisabled={noCurrency} onPress={() => open(kind, null)}>
                <Plus className="size-4" />
                {t("common.add")}
              </Button>
            }
          />
          <Section>
          <RecordTable
            label={t(`accounts.title.${kind}`)}
            emptyText={t(`accounts.empty.${kind}`)}
            data={all.filter(a => a.kind === kind)}
            columns={columns}
            getRowId={a => a.id}
            paged={false}
            rowClassName={a => editingRow(dialog.open && a.id === dialog.record?.id)}
            renderDetails={details}
          />
          </Section>
        </Fragment>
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

type AccountJson = {
  name: string;
  currency?: CurrencyCode;
  iban: string;
  debitIban: string;
  purposes: AccountPurpose[];
  // In euros (or the account's currency) as typed; "" for 0.
  openingBalance: string;
  // "YYYY-MM-DD", or "" for before every record.
  openingDate: string;
};

// A day ("YYYY-MM-DD") in words, e.g. "2 November 2026".
const formatDay = (day: string, language: string) =>
  new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" }).format(toDate(day));

// An IBAN in groups of four, as people read it: DE89 3704 0044 …; "" for none.
const formatIban = (iban: string | null) => iban?.replace(/(.{4})(?=.)/g, "$1 ") ?? "";

// Icons the server takes (it checks the bytes as well), and how much they may weigh.
const ICON_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/svg+xml"];
const MAX_ICON_BYTES = 256 * 1024;

// A URL showing a picked file while the form is open; null without one.
function useFileUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url;
}

// What adding and editing both send besides the name.
const shared = (json: AccountJson) => ({
  iban: json.iban,
  debitIban: json.debitIban,
  purposes: json.purposes,
  openingBalanceCents: json.openingBalance === "" ? 0 : toCents(json.openingBalance),
  openingDate: json.openingDate || null,
});

const PURPOSES: AccountPurpose[] = ["current", "deposit", "etf", "crypto"];

// What a bank account is used for, at least one: everyday money (its balance and records), the
// deposit, ETFs. Transfers then go to one of them. Use inside <form.AppField name="purposes">.
function PurposeCheckboxes() {
  const { t } = useI18n();
  const field = useFieldContext<AccountPurpose[]>();
  const picked = field.state.value;
  return (
    <fieldset className="flex flex-col gap-2 sm:col-span-2 lg:col-span-3">
      <legend className="mb-2 text-sm font-medium">{t("accounts.purposes")}</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {PURPOSES.map(p => (
          <CheckboxField
            key={p}
            label={t(`purpose.${p}`)}
            isSelected={picked.includes(p)}
            // The last one stays: an account is for something.
            isDisabled={picked.length === 1 && picked[0] === p}
            onChange={on => field.handleChange(PURPOSES.filter(q => (q === p ? on : picked.includes(q))))}
          />
        ))}
      </div>
    </fieldset>
  );
}

// Adds an account of `kind`, or edits `editing` when given.
// Its currency is picked once, when it is added; editing keeps it. A bank account may keep its
// IBAN, so statement rows to or from it are imported as transfers with it, and a second IBAN the
// money also arrives through (e.g. a broker's savings-plan direct debits). Every account may start
// from an opening balance on a day, e.g. read from the banking app: its balance is that plus the
// records after that day.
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
  const qc = useQueryClient();
  const { settings } = useMoney();
  const currencies = settings.enabled;
  // A new icon to upload once the account is saved, or taking the current one away.
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [removeIcon, setRemoveIcon] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);
  const iconUrl = useFileUrl(iconFile);
  const save = useSaveMutation(queries.accounts, (json: AccountJson) =>
    request(
      editing
        ? api.expenses.accounts[":id"].$put({ param: { id: editing.id }, json: { name: json.name, ...shared(json) } })
        : api.expenses.accounts.$post({ json: { name: json.name, kind, currency: json.currency, ...shared(json) } }),
    ),
  );
  const form = useAppForm({
    defaultValues: {
      name: editing?.name ?? "",
      currency: editing?.currency ?? settings.default ?? currencies[0],
      iban: formatIban(editing?.iban ?? null),
      debitIban: formatIban(editing?.debitIban ?? null),
      purposes: editing?.purposes ?? (["current"] as AccountPurpose[]),
      openingBalance: editing && editing.openingBalanceCents !== 0 ? String(editing.openingBalanceCents / 100) : "",
      openingDate: editing?.openingDate ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync(value);
      } catch {
        return; // shown from save.error
      }
      // The icon goes once the account exists. Should the server refuse it, the account stays
      // saved (the dialog closes, so it is not added twice) and a toast says why.
      try {
        const icon = { param: { id: saved.id } };
        if (iconFile) saved = await request(api.expenses.accounts[":id"].icon.$put({ ...icon, form: { file: iconFile } }));
        else if (removeIcon && saved.iconVersion) saved = await request(api.expenses.accounts[":id"].icon.$delete(icon));
      } catch (error) {
        notify.failed(t("accounts.iconFailed"), t(errorCode(error) ?? "errors.unknown"));
      }
      qc.setQueryData<Account[]>(queries.accounts.queryKey, cached => cached?.map(a => (a.id === saved.id ? saved : a)));
      onSaved(saved);
    },
  });
  const name = useStore(form.store, state => state.values.name);
  // The icon as it will be: the picked file, none once taken away, or else the current one.
  const preview = { id: editing?.id ?? "", name: name || "?", kind, iconVersion: editing?.iconVersion ?? null };
  const previewSrc = iconFile ? iconUrl : removeIcon ? null : undefined;
  const pickIcon = (file: File | null) => {
    const fits = !file || (ICON_TYPES.includes(file.type) && file.size <= MAX_ICON_BYTES);
    setIconError(fits ? null : "errors.iconFile");
    setIconFile(fits ? file : null);
    if (file && fits) setRemoveIcon(false);
  };

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={editing ? t("common.saveChanges") : t("common.add")}
      >
        <form.AppField name="name">
          {field => <field.TextField label={t("accounts.name")} type="text" required autoFocus maxLength={100} />}
        </form.AppField>
        <div className="flex items-end gap-3">
          <AccountIcon account={preview} src={previewSrc} large />
          <Field
            className="min-w-0 flex-1"
            label={t("accounts.icon")}
            type="file"
            accept={ICON_TYPES.join(",")}
            onChange={e => pickIcon(e.target.files?.[0] ?? null)}
          />
          {(iconFile || (editing?.iconVersion && !removeIcon)) && (
            <Button
              variant="ghost"
              onPress={() => {
                setIconFile(null);
                setRemoveIcon(true);
              }}
            >
              {t("accounts.removeIcon")}
            </Button>
          )}
        </div>
        {iconError ? <Message error={iconError} /> : <p className="text-sm text-muted">{t("accounts.iconHint")}</p>}
        {!editing && (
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
        <form.AppField name="openingBalance">
          {field => <field.TextField label={t("accounts.openingBalance")} type="number" step="0.01" placeholder="0" />}
        </form.AppField>
        <form.AppField name="openingDate">{field => <field.DatePickerField label={t("accounts.openingDate")} />}</form.AppField>
        {kind === "bank" && (
          <>
            <form.AppField name="purposes">{() => <PurposeCheckboxes />}</form.AppField>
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
            <form.AppField name="debitIban">
              {field => (
                <field.TextField
                  label={t("accounts.debitIban")}
                  type="text"
                  maxLength={42}
                  autoComplete="off"
                  placeholder="DE00 0000 0000 0000 0000 00"
                />
              )}
            </form.AppField>
          </>
        )}
      </form.ModalForm>
    </form.AppForm>
  );
}
